using System.Globalization;
using System.IO.Compression;
using System.Xml;

namespace X4Research;

// A save is a snapshot, not a trade tape. Keep order book, cargo and activity separate.
internal sealed record Offer(string Ware, string Side, long? PriceRaw, long? Amount, string Flags);
internal sealed record ModuleRef(string Macro, string State);
internal sealed record ActiveOrder(string Ware,string Side,long? PriceRaw,long? Amount,long? Transferred,
    long? Desired,string Flags)
{
    public bool VirtualMoney => Flags.Contains("moneyvirtual",StringComparison.Ordinal);
}
internal sealed record Observation(string Kind, double Time, long? V, double? T2, long? V2, long? PriceRaw, long? Price2Raw)
{
    public double EndTime => T2 ?? Time;
    // Missing attributes stay null. A compressed interval is not a list of trades.
    public long? EndValue => T2.HasValue ? V2 : V;
    public long? EndPriceRaw => T2.HasValue ? Price2Raw : PriceRaw;
}

internal sealed class Station(string id, string code, string owner, string sector, string state)
{
    public string Id { get; } = id;
    public string Code { get; } = code;
    public string Owner { get; } = owner;
    public string Sector { get; } = sector;
    public string State { get; } = state;
    public string? Host { get; init; }
    public bool Contested { get; init; }
    public double? SpawnTime { get; init; }
    public double? AttackTime { get; init; }
    public string? Product { get; set; }
    public int Modules { get; set; }
    public List<string> ProductionStates { get; } = [];
    public List<ModuleRef> Structure { get; } = [];
    public Dictionary<string, long> Storage { get; } = new(StringComparer.Ordinal);
    public List<Offer> Offers { get; } = [];
    public bool HasOwnAccountNode { get; set; }
    public bool HasBook { get; set; }
    public List<ActiveOrder> Active { get; } = [];
    public int InProgress => Active.Count;
    public int VirtualMoneyFlags => Active.Count(o=>o.VirtualMoney);
    public bool IsProducer => Modules > 0 && !string.IsNullOrWhiteSpace(Product);
    public bool IsCandidate => IsProducer && (State is "" or "operational") && Owner is not ("" or "player" or "ownerless")
        && Product != null && Code.Length > 0 && ProductionStates.Count > 0;

    public Offer? PrimaryAsk()
    {
        // Require a single priced sell offer with positive unreserved amount.
        var asks = Offers.Where(o => o.Side == "sell" && o.Ware == Product && o.PriceRaw > 0 && o.Amount > 0).Take(2).ToArray();
        return asks.Length == 1 ? asks[0] : null;
    }
}

internal sealed class World
{
    public int Version { get; private set; }
    public int Build { get; private set; }
    public bool Modified { get; private set; }
    public double Time { get; private set; }
    private string? Session { get; set; }
    private string? Seed { get; set; }
    public int Sectors { get; private set; }
    public int MoneyLogs { get; private set; }
    public int MissingStationId { get; private set; }
    public Dictionary<string, Station> Stations { get; } = new(StringComparer.Ordinal);
    public Dictionary<(string Owner, string Ware), List<Observation>> Cargo { get; } = [];
    public Dictionary<(string Owner, string Ware), List<Observation>> Asks { get; } = [];
    public Dictionary<string,int> Rows { get; } = new(StringComparer.Ordinal);
    public SortedSet<string> CargoTradeAttributes { get; } = new(StringComparer.Ordinal);
    public IEnumerable<Station> Candidates => Stations.Values.Where(s => s.IsCandidate);

    public void CheckBaseline(World before)
    {
        if (string.IsNullOrWhiteSpace(Session) || string.IsNullOrWhiteSpace(Seed) ||
            Session != before.Session || Seed != before.Seed)
            throw new InvalidDataException("两份存档的开局标识或种子不同，或缺少校验字段，拒绝拼接。");
        if (Version != before.Version || Build != before.Build)
            throw new InvalidDataException("两份存档的版本或构建号不同，拒绝混算。");
        if (Time <= before.Time) throw new InvalidDataException("基期必须早于报告期。");
    }

    public static World Read(string filename, MarketContext? context = null)
    {
        using var fs = new FileStream(filename, FileMode.Open, FileAccess.Read, FileShare.Read);
        using Stream xml = filename.EndsWith(".gz", StringComparison.OrdinalIgnoreCase)
            ? new GZipStream(fs, CompressionMode.Decompress) : fs;
        return Parse(xml, context);
    }

    internal static World Parse(Stream xml, MarketContext? context = null)
    {
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, IgnoreWhitespace = true };
        using var r = XmlReader.Create(xml, settings);
        var save = new World();
        int sd = -1, sectorDepth = -1;
        string sector = "", entryType = "";
        string? host = null;
        bool contested = false;
        Station? st = null;
        var path = new string[256];
        while (r.Read())
        {
            if (r.NodeType != XmlNodeType.Element) continue;
            var d = r.Depth;
            if (d >= path.Length) throw new InvalidDataException("XML 层级超出预期。");
            var tag = r.LocalName;
            path[d] = tag;
            if (d == 0 && tag != "savegame") throw new InvalidDataException("需要 X4 存档 XML。");
            if (d < 2) continue;
            if (path[1] == "info" && d == 2 && tag == "game")
            {
                if (r["id"] != "X4") throw new InvalidDataException("存档缺少 X4 标记。");
                save.Version = XmlConvert.ToInt32(Required(r, "version"));
                save.Build = XmlConvert.ToInt32(Required(r, "build"));
                save.Modified = r["modified"] is "1" or "true";
                save.Time = Number(r,"time") ?? throw new InvalidDataException("缺少存档时间。");
                save.Session = r["guid"];
                save.Seed = r["seed"];
                continue;
            }
            if (path[1] == "economylog")
            {
                if (d == 2 && tag == "entries") entryType = r["type"] ?? "";
                if (d == 3 && path[2] == "entries" && tag == "log") save.AddRecord(r, entryType);
                continue;
            }
            if (path[1] != "universe") continue;
            context?.Visit(r);
            if (d <= sd) { sd = -1; st = null; }
            if (d <= sectorDepth) { sectorDepth = -1; sector = ""; host = null; contested = false; }
            if (tag == "component")
            {
                var cls = r["class"];
                path[d] = cls switch { "storage" => "#storage", "production" => "#production", _ => "#component" };
                if (cls == "sector")
                {
                    sector = r["macro"] ?? "";
                    host = r["owner"];
                    contested = r["contested"] is "1" or "true";
                    sectorDepth = d;
                    save.Sectors++;
                }
                else if (cls == "station")
                {
                    if (r["id"] is not string id || id == "") { save.MissingStationId++; continue; }
                    st = new Station(id, r["code"] ?? "", r["owner"] ?? "", sector, r["state"] ?? "") {
                        Host = host, Contested = contested, SpawnTime = Number(r,"spawntime"),
                        AttackTime = Number(r,"attacktime")
                    };
                    save.Stations.Add(id, st);
                    sd = d;
                }
                else if (st != null && d == sd + 3 &&
                    path[sd + 1] == "connections" && path[sd + 2] == "connection")
                {
                    if (cls=="production") st.Modules++;
                    if (r["construction"]!=null)
                        st.Structure.Add(new ModuleRef(r["macro"] ?? "",r["state"] ?? ""));
                }
                continue;
            }
            if (st == null) continue;
            switch (d - sd)
            {
                case 1 when tag == "production":
                    st.Product = r["originalproduct"];
                    break;
                case 1 when tag == "account" && r["own"] == "1":
                    st.HasOwnAccountNode = true;
                    break;
                case 2 when path[sd + 1] == "trade" && tag == "offers":
                    st.HasBook = true;
                    break;
                case 3 when path[sd + 1] == "trade" && path[sd + 2] == "active" && tag == "trade":
                    st.Active.Add(new(r["ware"]??"",Side(r,st),Integer(r,"price"),Integer(r,"amount"),
                        Integer(r,"transferred"),Integer(r,"desired"),r["flags"]??""));
                    break;
                case 4 when tag == "production" && path[sd + 1] == "connections" &&
                    path[sd + 2] == "connection" && path[sd + 3] == "#production":
                    st.ProductionStates.Add(r["state"] ?? "(missing)");
                    break;
                case 4 when tag == "trade" && path[sd + 1] == "trade" && path[sd + 2] == "offers" && path[sd + 3] == "production":
                    st.Offers.Add(new Offer(r["ware"] ?? "", Side(r,st),
                        Integer(r, "price"), Integer(r, "amount"), r["flags"] ?? ""));
                    break;
                case 5 when tag == "ware" && path[sd + 1] == "connections" && path[sd + 2] == "connection"
                    && path[sd + 3] == "#storage" && path[sd + 4] == "cargo":
                    // Excludes build storage, parked ships, drones, and construction material lists.
                    if (r["ware"] is string ware && Integer(r, "amount") is long amount)
                        st.Storage[ware] = checked(st.Storage.GetValueOrDefault(ware) + amount);
                    break;
            }
        }
        if (save.Version <= 0 || save.Build <= 0 || save.Time < 0 || save.Stations.Count == 0)
            throw new InvalidDataException("未识别出可分析的 X4 宇宙与空间站。");
        return save;
    }

    private void AddRecord(XmlReader r, string entryType)
    {
        var kind = r["type"] ?? "unknown";
        string tag = entryType + "/" + kind;
        Rows[tag] = Rows.GetValueOrDefault(tag) + 1;
        if (entryType == "money") { MoneyLogs++; return; }
        if (entryType != "cargo" && !(entryType == "tradeoffer" && kind == "selloffer")) return;
        if (entryType=="cargo" && kind=="trade")
        {
            // Record field names, never extra field values, to audit available evidence.
            for (var i=0; i<r.AttributeCount; ++i)
            {
                r.MoveToAttribute(i);
                CargoTradeAttributes.Add(r.Name);
            }
            r.MoveToElement();
        }
        if (r["owner"] is not string owner || r["ware"] is not string ware || Number(r,"time") is not double t) return;
        var observations = entryType == "cargo" ? Cargo : Asks;
        if (!observations.TryGetValue((owner, ware), out var list)) observations[(owner, ware)] = list = [];
        list.Add(new(kind, t, Integer(r, "v"), Number(r, "t2"), Integer(r, "v2"), Integer(r, "price"), Integer(r,"price2")));
    }

    private static string Required(XmlReader r, string attr) =>
        r[attr] ?? throw new InvalidDataException("缺少属性 " + attr);
    private static string Side(XmlReader r,Station station)
    {
        bool sell=r["seller"]==station.Id, buy=r["buyer"]==station.Id;
        return sell==buy ? "unknown" : sell ? "sell" : "buy";
    }
    private static long? Integer(XmlReader r, string attr) =>
        r[attr] is string text ? long.Parse(text, CultureInfo.InvariantCulture) : null;
    private static double? Number(XmlReader r, string attr)
    {
        if (r[attr] is not string text) return null;
        var n = double.Parse(text, CultureInfo.InvariantCulture);
        return double.IsFinite(n) ? n : throw new InvalidDataException("无效时间 " + attr);
    }
}
