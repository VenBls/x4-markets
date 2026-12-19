namespace X4Research;

internal static class Comparison
{
    internal sealed record Matched(Station Start, Station End);
    internal sealed record Flow(long Opening, long Produced, long TradeOut, long Closing);
    internal sealed record Window(long Produced, long TradeOut)
    {
        public long MinVolume => Math.Min(Produced,TradeOut);
    }
    internal sealed record Activity(string Code,string Owner,Window First,Window Second)
    {
        public decimal? Relative => First.MinVolume>0 ? Round(100m*Second.MinVolume/First.MinVolume) : null;
    }
    internal sealed record Quote(string Code, long Start, long End);
    internal sealed record Item(string Ware, int Pairs, decimal StartMedianRaw, decimal EndMedianRaw, Quote[] Quotes);

    // An offline match is only an audit heuristic. Never treat the XML numeric id as a permanent ticker.
    private static Dictionary<string, Station> ByCode(World w)
    {
        var unique = w.Stations.Values.Where(s=>s.Code!="").GroupBy(s=>s.Code).Where(g=>g.Count()==1)
            .Select(g=>g.Single()).Where(s=>s.IsCandidate && s.Sector!="");
        return unique.ToDictionary(s=>s.Code,StringComparer.Ordinal);
    }

    public static Matched[] Match(World a,World b)
    {
        b.CheckBaseline(a);
        var left = ByCode(a);
        var right = ByCode(b);
        return left.Values.Where(x=>right.TryGetValue(x.Code,out var y) && x.Owner==y.Owner &&
                    x.Product==y.Product && x.Sector==y.Sector)
            .OrderBy(x=>x.Code,StringComparer.Ordinal).Select(x=>new Matched(x, right[x.Code])).ToArray();
    }

    // A narrow diagnostic: replay only unambiguous product balance changes.
    // No inference of trade price, partner, cash flow, or number of completed deals.
    public static Flow? Replay(World a, World b, Matched m)
    {
        var product = m.Start.Product!;
        if (!m.Start.Storage.TryGetValue(product, out var opening) || !m.End.Storage.TryGetValue(product,out var closing)
            || !b.Cargo.TryGetValue((m.End.Id,product),out var log)) return null;
        var history = log.OrderBy(x=>x.Time).ToArray();
        if (!a.Cargo.TryGetValue((m.Start.Id,product),out var earlier) ||
            !earlier.OrderBy(x=>x.Time).SequenceEqual(history.TakeWhile(x=>x.Time<=a.Time))) return null;
        var prior = history.LastOrDefault(x=>x.Time<=a.Time);
        if (prior == null || prior.EndTime>a.Time || prior.EndValue!=opening) return null;
        return Balance(history,a.Time,b.Time,opening,closing);
    }

    internal static Flow? Balance(Observation[] history,double start,double end,long opening,long closing)
    {
        if (opening<0 || closing<0 || start>=end) return null;
        long balance=opening, produced=0, tradeOut=0;
        var last = start;
        foreach (var obs in history)
        {
            if (obs.Time<=start)
            {
                if (obs.EndTime>start) return null;
                continue;
            }
            if (obs.Time<=last || obs.EndTime<obs.Time || obs.EndTime>end || obs.V is not long first ||
                obs.EndValue is not long next || first<0 || next<0) return null;
            last=obs.EndTime;
            // Contiguous "produce" records may be compressed into a single t..t2 interval.
            if (obs.Kind=="produce" && first>=balance && next>=first)
                produced=checked(produced+next-balance);
            else if (obs.Kind=="trade" && obs.T2==null && next<=balance)
                tradeOut=checked(tradeOut+balance-next);
            else return null; // consumption, drops, increases on trade, ambiguous intervals, etc.
            balance=next;
        }
        return balance==closing ? new Flow(opening,produced,tradeOut,closing) : null;
    }

    // Two complete, equal 900-second windows. The older save supplies an independent balance check.
    // No temporal interpolation within a compressed log row. Incomplete coverage => no observation.
    internal static Activity? Measure(World a,World b,Matched m)
    {
        if (a.Time>900 || b.Time<2700 || m.Start.Product!="hullparts" || Replay(a,b,m)==null) return null;
        var rows=b.Cargo[(m.End.Id,m.End.Product!)].OrderBy(o=>o.Time).ToArray();
        return Windows(m.Start,rows,m.Start.Storage[m.Start.Product!],a.Time,900,900);
    }

    // Called after Balance. Only whole log entries can be assigned to a window.
    internal static Activity? Windows(Station s,Observation[] rows,long balance,double start,decimal left,decimal width)
    {
        double boundary=(double)left,split=(double)(left+width),end=(double)(left+2*width);
        if (start>boundary || width<=0) return null;
        long[] produced=[0,0],tradeOut=[0,0];
        foreach (var o in rows.Where(o=>o.Time>start && o.Time<=end))
        {
            int bin=o.Time<=boundary ? -1 : o.Time<=split ? 0 : 1;
            if (o.EndTime>(bin<0?boundary:bin==0?split:end)) return null;
            long next=o.EndValue!.Value;
            if (bin>=0)
            {
                if (o.Kind=="produce") produced[bin]=checked(produced[bin]+next-balance);
                else tradeOut[bin]=checked(tradeOut[bin]+balance-next);
            }
            balance=next;
        }
        return new Activity(s.Code,s.Owner,new Window(produced[0],tradeOut[0]),new Window(produced[1],tradeOut[1]));
    }

    private static Quote[] Priced(IEnumerable<Matched> pairs) =>
        (from p in pairs
         let start = p.Start.PrimaryAsk()?.PriceRaw
         let end = p.End.PrimaryAsk()?.PriceRaw
         where start>0 && end>0
         select new Quote(p.Start.Code, start.Value, end.Value)).ToArray();

    private static decimal Median(IEnumerable<long> input)
    {
        var a = input.Order().ToArray();
        return ((decimal)a[(a.Length-1)/2]+a[a.Length/2])/2m;
    }

    // Research basket, not legal tender. Only sellers observed at BOTH endpoints.
    internal static Item[] Items(Matched[] matched, string owner) =>
        (from ware in new[]{"energycells","hullparts","medicalsupplies","microchips"}
         let priced = Priced(matched.Where(p=>p.Start.Owner==owner && p.Start.Product==ware))
         where priced.Length>0
         select new Item(ware,priced.Length,Median(priced.Select(x=>x.Start)),Median(priced.Select(x=>x.End)),priced)).ToArray();

    internal static decimal? CostIndex(Item[] items) => items.Length==4 && items.All(i=>i.Pairs>=3)
        ? 100m*items.Average(i=>i.EndMedianRaw/i.StartMedianRaw) : null;
    private static decimal? Round(decimal? v) => v.HasValue ? decimal.Round(v.Value,6,MidpointRounding.AwayFromZero) : null;

    public static object Run(World a, World b, string[]? codes = null)
    {
        var matched = Match(a,b);
        if (codes is { Length: >0 })
            return codes.Distinct(StringComparer.Ordinal).Select(code=>
        {
            var pair=matched.SingleOrDefault(m=>m.Start.Code==code)
                ?? throw new InvalidDataException("未找到两期身份一致的候选站。");
            var flow=Replay(a,b,pair);
            return new
            {
                a.Version, start=a.Time, end=b.Time, pair.Start.Owner, pair.Start.Code, pair.Start.Product, pair.Start.Sector,
                oldId=pair.Start.Id, newId=pair.End.Id, oldAskRaw=pair.Start.PrimaryAsk()?.PriceRaw,
                newAskRaw=pair.End.PrimaryAsk()?.PriceRaw, flowAvailable=flow!=null, flow, activity=Measure(a,b,pair),
                cargoHistory=b.Cargo.GetValueOrDefault((pair.End.Id,pair.End.Product!))?.OrderBy(x=>x.Time)
            };
        }).ToArray();
        var hull=matched.Where(p=>p.Start.Product=="hullparts").ToArray();
        var prices=Priced(hull);
        var flows=hull.Select(p=>new { p.Start.Code,p.Start.Owner,flow=Replay(a,b,p) }).Where(s=>s.flow!=null).ToArray();
        var activity=hull.Select(p=>Measure(a,b,p)).OfType<Activity>().ToArray();
        long first=activity.Sum(r=>r.First.MinVolume), second=activity.Sum(r=>r.Second.MinVolume);
        var x=Items(matched,"argon");
        var y=Items(matched,"teladi");
        var ix=CostIndex(x);
        var iy=CostIndex(y);
        return new
        {
            a.Version,a.Build,start=a.Time,end=b.Time,startCandidates=a.Candidates.Count(),endCandidates=b.Candidates.Count(),
            matched=matched.Length,changedNumericIds=matched.Count(p=>p.Start.Id!=p.End.Id),
            hullParts=new
            {
                matched=hull.Length,
                pairedAsks=prices.Length,
                // Matched-sample diagnostic, NOT a tradable stock return.
                equalWeightAskIndex=prices.Length==0 ? null : Round(100m*prices.Average(q=>(decimal)q.End/q.Start)),
                prices, validFlowCount=flows.Length, flows,
                activityComparison=new
                {
                    windows="(900,1800] vs (1800,2700] in game seconds",
                    matched=activity.Length, available=first>0,
                    firstMinVolume=activity.Length>0 ? (long?)first : null, secondMinVolume=activity.Length>0 ? (long?)second : null,
                    relative=first>0 ? Round(100m*second/first) : null, stations=activity
                }
            },
            relativeBasket=new
            {
                available=ix!=null && iy!=null,
                argon=new{costIndex=Round(ix),items=x},
                teladi=new{costIndex=Round(iy),items=y},
                argonOverTeladi=Round(ix/iy)
            }
        };
    }
}
