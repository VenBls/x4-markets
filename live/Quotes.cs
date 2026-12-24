using System.Text.Json;

namespace X4Markets.Live;

// One immutable MD revision. A separate cache holds histories requested by ID,
// so selecting a stock never changes another window's active chart.
internal sealed class QuoteSet
{
    internal sealed record NewsChannel(int Id, string? Name, string? Hint);
    public readonly NewsChannel[] Channels;
    public readonly int Rev, Minute, Selected, ReceiptId, MaxLev;
    public readonly bool Busy, Applied;
    public readonly string Answer, Session;
    public readonly JsonElement[] Items, Positions, News, Regions, Fills;
    public readonly object Account, Snapshot;
    private readonly Dictionary<int, JsonElement> index;

    public static bool Flag(JsonElement obj,string name) =>
        obj.TryGetProperty(name,out var v) && (v.ValueKind==JsonValueKind.True ||
            v.ValueKind==JsonValueKind.Number && v.GetDouble()==1);

    public JsonElement Item(int id) => index.TryGetValue(id,out var value) ? value : throw new Error(404,"查无此标的。");

    public QuoteSet(ReadOnlyMemory<byte> input,int channel,string session)
    {
        Session=session;
        using var doc=JsonDocument.Parse(input,new JsonDocumentOptions{MaxDepth=14});
        var root=doc.RootElement.Clone();
        int Num(string name)=>root.GetProperty(name).GetInt32();
        JsonElement[] ArrayOf(string name)=>root.GetProperty(name).EnumerateArray().ToArray();
        if (Num("channel")!=channel || root.TryGetProperty("wallet",out _) || root.TryGetProperty("bank",out _))
            throw new InvalidDataException("Wrong live packet");
        Rev=Num("rev");Minute=Num("minute");Selected=Num("selected");ReceiptId=Num("receipt");
        Busy=Flag(root,"busy");Applied=Flag(root,"applied");
        Answer=root.TryGetProperty("answer",out var reply) && reply.ValueKind==JsonValueKind.String ? reply.GetString()??"" : "";
        Items=ArrayOf("items");Positions=ArrayOf("positions");Fills=ArrayOf("fills");
        Regions=ArrayOf("regions");News=ArrayOf("news");
        if (Rev<0 || Minute<0 || Items.Length==0 || Items.Length>4096 || News.Length>90 || Fills.Length>60)
            throw new InvalidDataException("Invalid market size");
        index=Items.ToDictionary(i=>i.GetProperty("id").GetInt32());
        if (!index.ContainsKey(Selected)) throw new InvalidDataException("Invalid chart");
        long Money(string k)=>root.GetProperty(k).GetInt64();
        MaxLev=root.TryGetProperty("maxlev",out var cap)?Math.Clamp(cap.GetInt32(),2,1000):5;
        var rank=root.TryGetProperty("rank",out var info)?new {
            tier=info.GetProperty("tier").GetInt32(), name=info.GetProperty("name").GetString(),
            owned=info.GetProperty("owned").GetInt32(), xp=info.GetProperty("xp").GetInt32(),
            target=info.GetProperty("target").GetInt32(), next=info.GetProperty("next").GetInt32()
        }:null;
        Account=new {maxlev=MaxLev,rank,cash=Money("cash"),nav=Money("nav"),floating=Money("float"),invested=Money("invested"),
            locked=Money("locked"),holding=Num("holding"),orders=Num("orders")};
        Channels=root.TryGetProperty("channels",out var feed) && feed.ValueKind==JsonValueKind.Array
            ? feed.EnumerateArray().Take(11).Select((c,i)=>new NewsChannel(i,c.GetProperty("name").GetString(),c.GetProperty("hint").GetString())).ToArray() : [];
        Snapshot=new {session,rev=Rev,minute=Minute,red=Flag(root,"red"),account=Account,selected=Selected,channels=Channels,
            items=Items,regions=Regions,positions=Positions,fills=Fills,news=News};
    }
    // A thematic channel can include several confidence categories. Keep
    // these identifiers stable across languages and dated follow-up stories.
    public static bool MatchesFeed(JsonElement story, int feed)
    {
        if (feed==0) return true;
        var category=story.GetProperty("category").GetInt32();
        if (feed==2) return category==2 && !Flag(story,"rumour");
        if (feed==9) return Flag(story,"rumour");
        return category==feed || (feed==4 && Flag(story,"personal")) ||
               (story.TryGetProperty("beat",out var beat) && beat.GetInt32()==feed);
    }
    public object Portfolio()=>new {Session,Rev,Minute,account=Account,positions=Positions,
        symbols=Positions.Select(p=>p.GetProperty("symbol").GetInt32()).Distinct().Select(id=>Summary(Item(id))),
        orders=Items.Where(i=>i.GetProperty("order").GetInt32()!=0).Select(Summary),fills=Fills};
    public static int Scale(JsonElement row)=>row.GetProperty("kind").GetInt32()==3 ? 10000 : 100;
    public object Summary(JsonElement row)
    {
        // Same denominator as the game menu. A suspension is not a zero return.
        int region=row.GetProperty("region").GetInt32();
        long price=row.GetProperty("price").GetInt64(),change=row.GetProperty("delta").GetInt64();
        int scale=Scale(row);
        var d=new Dictionary<string,object?> {
            ["regionCode"]=region>0 && region<=Regions.Length ? Regions[region-1].GetProperty("code").GetString() : null,
            ["priceScale"]=scale,["priceValue"]=price>0?(decimal)price/scale:null,
            ["changePct"]=Flag(row,"valid") && price!=change ? Math.Round(100m*change/(price-change),4) : null
        };
        foreach(var e in row.EnumerateObject())
            if(e.Name is "id" or "name" or "code" or "kind" or "region" or "price" or "delta" or "ref"
                or "open" or "valid" or "unpriced" or "retired" or "band" or "ceiling" or "bottom" or "industry" or "good"
                or "samples" or "plants" or "shares" or "ready" or "qty" or "lots" or "pnl" or "expiry" or "order"
                or "bookDepth" or "spreadBP" or "swept"
                or "orderlev" or "legacyhold" or "autocap" or "limit" or "trigger" or "locked" or "size") d[e.Name]=e.Value;
        return d;
    }
    public IEnumerable<JsonElement> Find(string? term, int kind,string? region)
    {
        int venue=0;
        if (!string.IsNullOrWhiteSpace(region))
        {
            venue=Array.FindIndex(Regions,r=>string.Equals(r.GetProperty("code").GetString(),region,StringComparison.OrdinalIgnoreCase))+1;
            if (venue==0) return [];
        }
        return Items.Where(row=>(kind==0 || row.GetProperty("kind").GetInt32()==kind) &&
            (venue==0 || row.GetProperty("region").GetInt32()==venue) &&
            (string.IsNullOrWhiteSpace(term) || new[]{"name","code","good","industry","origCode","hq","analogy"}
                .Any(key=>row.TryGetProperty(key,out var value) && value.ToString().Contains(term,StringComparison.OrdinalIgnoreCase))));
    }
    public static JsonElement? Series(JsonElement item,int period)
    {
        if (period is 1 or 3)
            return item.TryGetProperty(period==1?"tape":"bars",out var field)?field:null;
        if (item.TryGetProperty("periods",out var periods))
            foreach (var p in periods.EnumerateArray())
                if(p.GetProperty("minutes").GetInt32()==period)return p.GetProperty("history");
        return null;
    }
}
