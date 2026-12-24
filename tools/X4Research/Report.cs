namespace X4Research;

internal static class Report
{
    private static Dictionary<string, int> Count(IEnumerable<string> keys) =>
        keys.GroupBy(k=>k).OrderBy(k=>k.Key,StringComparer.Ordinal).ToDictionary(k=>k.Key,k=>k.Count());

    public static object Summary(World world)
    {
        var all = world.Stations.Values;
        var matches = from kv in world.Cargo
                      where world.Stations.ContainsKey(kv.Key.Owner)
                      let s = world.Stations[kv.Key.Owner]
                      let last = kv.Value.OrderBy(x=>x.EndTime).Last()
                      where last.EndValue.HasValue && last.EndTime <= world.Time && s.Storage.ContainsKey(kv.Key.Ware)
                      select s.Storage[kv.Key.Ware] == last.EndValue;
        var cargoChecks = matches.ToArray();
        var primary = world.Candidates.Select(s=>new
        {
            Station=s,
            Stored=s.Storage.TryGetValue(s.Product!,out var v) ? (long?)v : null,
            LastStock=world.Cargo.GetValueOrDefault((s.Id,s.Product!))?.OrderBy(x=>x.EndTime).LastOrDefault(),
            Ask=s.PrimaryAsk(),
            LastQuote=world.Asks.GetValueOrDefault((s.Id,s.Product!))?.OrderBy(x=>x.EndTime).LastOrDefault()
        }).ToArray();
        var stock = primary.Where(p=>p.Stored != null && p.LastStock?.EndValue != null && p.LastStock.EndTime <= world.Time).ToArray();
        var quotes = primary.Where(p=>p.Ask != null && p.LastQuote?.EndPriceRaw != null && p.LastQuote.EndTime <= world.Time).ToArray();
        return new
        {
            world.Version, world.Build, world.Modified, world.Time, world.Sectors,
            stations = all.Count, world.MissingStationId,
            stationStates = Count(all.Select(s => s.State == "" ? "(default)" : s.State)),
            stationWithOfferSection = all.Count(s=>s.HasBook),
            offers = Count(all.SelectMany(s=>s.Offers).Select(o=>o.Side)),
            tradeInProgress = all.Sum(s=>s.InProgress), virtualMoneyFlags = all.Sum(s=>s.VirtualMoneyFlags),
            ownAccountNode = all.Count(s=>s.HasOwnAccountNode),
            productionModules = all.Sum(s=>s.Modules),
            productionStates = Count(all.SelectMany(s=>s.ProductionStates)),
            originalProduct = all.Count(s=>s.Product != null),
            producers = all.Count(s=>s.IsProducer),
            candidates = world.Candidates.Count(),
            candidatesWithPrimaryAsk = world.Candidates.Count(s=>s.PrimaryAsk() != null),
            primaryCargoChecked = stock.Length,
            primaryCargoMatched = stock.Count(p=>p.Stored==p.LastStock!.EndValue),
            primaryAskChecked = quotes.Length,
            primaryAskMatched = quotes.Count(p=>p.Ask!.PriceRaw==p.LastQuote!.EndPriceRaw),
            primaryStoredAndOffered = primary.Count(p=>p.Stored!=null && p.Ask!=null),
            primaryStoredDiffersFromOffered = primary.Count(p=>p.Stored!=null && p.Ask!=null && p.Stored!=p.Ask.Amount),
            primaryInitOnlyWithChangedAsk = quotes.Count(p=>p.LastStock is { Kind: "init", Time: 0 }
                && world.Cargo[(p.Station.Id,p.Station.Product!)].Count == 1
                && world.Asks[(p.Station.Id,p.Station.Product!)].Any(o=>o.Time==0 && o.PriceRaw>0 && o.PriceRaw!=p.Ask!.PriceRaw)),
            candidatesByOwner = Count(world.Candidates.Select(s=>s.Owner)),
            candidatesByProduct = Count(world.Candidates.Select(s=>s.Product!)),
            rows = world.Rows.OrderBy(kv=>kv.Key, StringComparer.Ordinal).ToDictionary(),
            cargoRowsWithStationOwner = world.Cargo.Where(pair=>world.Stations.ContainsKey(pair.Key.Owner)).Sum(p=>p.Value.Count),
            cargoRowsTradeWithStationOwner = world.Cargo.Where(pair=>world.Stations.ContainsKey(pair.Key.Owner)).Sum(p=>p.Value.Count(x=>x.Kind=="trade")),
            cargoRowsTradeWithPrice = world.Cargo.Sum(p=>p.Value.Count(x=>x.Kind=="trade" && x.PriceRaw != null)),
            world.CargoTradeAttributes,
            cargoEndChecked = cargoChecks.Length,
            cargoEndMatched = cargoChecks.Count(m=>m),
            world.MoneyLogs
        };
    }

    private static object Primary(World w, Station s) => new
    {
        s.Code, s.Id, s.Owner, s.Sector, s.Product, s.Modules,
        s.ProductionStates, stored = s.Product != null && s.Storage.TryGetValue(s.Product, out var v) ? (long?)v : null,
        ask = s.PrimaryAsk(),
        cargoHistory = w.Cargo.GetValueOrDefault((s.Id, s.Product ?? ""))?.OrderBy(o=>o.Time),
        askHistory = w.Asks.GetValueOrDefault((s.Id, s.Product ?? ""))?.OrderBy(o=>o.Time)
    };

    public static object Detail(World w, string code)
    {
        var s = w.Stations.Values.SingleOrDefault(s=>s.Code == code) ?? throw new InvalidDataException("该存档没有此站号。");
        return new { w.Time, w.Version, primary = Primary(w,s), s.Storage, s.Offers, s.InProgress, s.HasOwnAccountNode };
    }
    public static object Sample(World w, string[] codes) =>
        new { summary=Summary(w), examples=codes.Distinct(StringComparer.Ordinal).Select(c=>Detail(w,c)).ToArray() };
    public static object Orders(World world,string[] codes)
    {
        var all=world.Stations.Values.SelectMany(s=>s.Active).ToArray();
        var examples=codes.Distinct(StringComparer.Ordinal).Select(code=>
        {
            var s=world.Stations.Values.SingleOrDefault(s=>s.Code==code)
                ?? throw new InvalidDataException("找不到指定站号。");
            return new { primary=Primary(world,s), s.Active };
        }).ToArray();
        var withAmounts=all.Where(o=>o is { Desired:>=0,Amount:>=0,Transferred:>=0 }).ToArray();
        return new
        {
            world.Version,world.Build,world.Time,world.Modified,active=all.Length,
            sides=Count(all.Select(o=>o.Side)),virtualMoney=all.Count(o=>o.VirtualMoney),
            missingTransferred=all.Count(o=>o.Transferred==null),
            partlyTransferred=all.Count(o=>o is {Transferred:>0,Amount:>0}),
            zeroRemaining=all.Count(o=>o.Amount==0),comparable=withAmounts.Length,
            desiredReconciled=withAmounts.Count(o=>checked(o.Amount+o.Transferred)==o.Desired),examples
        };
    }
    public static object Candidates(World w) => w.Candidates.OrderBy(s=>s.Code, StringComparer.Ordinal).Select(s=>Primary(w,s));

    // End-state attributes only. They do not prove a prior owner or annexation.
    public static object Footprints(World w) => w.Stations.Values
        .Where(s=>s.Owner is not ("" or "player" or "ownerless"))
        .Select(s=>new {s.Code,s.Owner,s.Sector,s.Host,s.Contested,s.SpawnTime,
            s.AttackTime,s.State,s.Product,s.IsCandidate,s.Modules});

    // Sensitivity analysis only. Do not override vanilla originalproduct.
    // Restrict inferred products to single-output producers with recorded asks.
    public static IEnumerable<object> Unlabelled(World w)
    {
        var production = w.Cargo.Where(pair=>pair.Value.Any(o=>o.Kind=="produce" && o.Time<=w.Time))
            .ToLookup(pair=>pair.Key.Owner,pair=>pair.Key.Ware);
        foreach(var s in w.Stations.Values.OrderBy(s=>s.Code,StringComparer.Ordinal))
        {
            if(s.Product is not null || s.Owner is "" or "player" or "ownerless" ||
               s.State is not ("" or "operational") || s.Modules==0 || s.ProductionStates.Count==0 ||
               s.Code.Length==0 || !(s.SpawnTime>0)) continue;
            var products=production[s.Id].ToArray();
            if(products.Length!=1)continue;
            var product=products[0];
            if(!w.Asks.TryGetValue((s.Id,product),out var asks) ||
               !asks.Any(o=>o.PriceRaw>0 && o.Time<=w.Time))continue;
            var cargo=w.Cargo[(s.Id,product)];
            yield return new {s.Code,s.Owner,s.SpawnTime,product,s.Modules,s.ProductionStates,
                cargoHistory=cargo.OrderBy(o=>o.Time).Select(o=>new {o.Time,o.T2,o.V,o.V2,o.Kind}),
                askHistory=asks.OrderBy(o=>o.Time).Select(o=>new {o.Time,o.T2,o.PriceRaw,o.Price2Raw})};
        }
    }
}
