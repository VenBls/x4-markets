using System.Xml;
using System.Xml.Linq;

namespace X4Research;

// A transparent sensitivity calculation. Neither market prices nor actual accounting statements.
// The CURRENT set of modules is held constant in both windows; no claim about earlier assets.
internal static class ReferenceModel
{
    internal sealed record Price(string Source, int Line, string Ware, string? Macro, long Cr, bool IsModule);
    internal sealed record Part(Price Definition, int Count)
    {
        public long SubtotalCr => checked(Count*Definition.Cr);
    }
    internal sealed record Row(string Code,string Owner,string Product,string Status,Part[]? Parts=null,
        Price? Unit=null,Comparison.Activity? Activity=null)
    {
        public long? StructureCr => Parts?.Sum(p=>p.SubtotalCr);
        public long? FirstActivityCr => checked(Activity?.First.MinVolume*Unit?.Cr);
        public long? SecondActivityCr => checked(Activity?.Second.MinVolume*Unit?.Cr);
        public decimal? FirstPerShareCr => checked(StructureCr+FirstActivityCr)/(decimal)Shares;
        public decimal? SecondPerShareCr => checked(StructureCr+SecondActivityCr)/(decimal)Shares;
    }
    internal const long Shares=100000;
    private const int Width=300;

    private static IEnumerable<Price> Definitions(string game)
    {
        foreach(var (source,doc) in GameFiles.WareCatalogues(game))
        {
            var defs = source=="base" ? doc.Root!.Elements("ware")
                : doc.Root!.Elements("add").Where(e=>(string?)e.Attribute("sel")=="/wares").Elements("ware");
            foreach(var w in defs)
            {
                if((string?)w.Attribute("id") is not string id ||
                    (long?)w.Element("price")?.Attribute("average") is not long avg || avg<=0) continue;
                string[] tags=((string?)w.Attribute("tags")??"").Split(' ');
                yield return new(source,((IXmlLineInfo)w).LineNumber,id,(string?)w.Element("component")?.Attribute("ref"),
                    avg,tags.Contains("module"));
            }
        }
    }

    internal static Row Evaluate(World world, Station s, ILookup<string,Price> byMacro, ILookup<string,Price> byWare)
    {
        Row Skip(string reason) => new(s.Code,s.Owner,s.Product??"",reason);
        if(!s.IsCandidate || s.Structure.Count==0 || s.Structure.Any(p=>p.State is not ("" or "operational")))
            return Skip("unconfirmedStructure");
        var parts=new List<Part>();
        foreach(var group in s.Structure.GroupBy(p=>p.Macro).OrderBy(g=>g.Key,StringComparer.Ordinal))
        {
            var prices=byMacro[group.Key].ToArray();
            if(group.Key=="" || prices.Length!=1 || !prices[0].IsModule) return Skip("missingOrAmbiguousModule");
            parts.Add(new(prices[0],group.Count()));
        }
        var product=s.Product!;
        var p=byWare[product].ToArray();
        Row Asset(string reason) => new(s.Code,s.Owner,product,reason,parts.ToArray(),p.Length==1?p[0]:null);
        if(p.Length!=1) return Asset("missingOrAmbiguousProduct");
        if(world.Time<2*Width) return Asset("tooEarly");
        if(!s.Storage.TryGetValue(product,out var closing) || !world.Cargo.TryGetValue((s.Id,product),out var log))
            return Asset("missingStationStock");
        var rows=log.OrderBy(o=>o.Time).ToArray();
        if(rows.Length==0 || rows[0] is not { Kind:"init", Time:0, V:long opening, T2:null }
            || rows.Skip(1).Any(o=>o.Time<=0)) return Asset("missingOrAmbiguousOpening");
        if(Comparison.Balance(rows,0,world.Time,opening,closing)==null) return Asset("ambiguousBalance");
        decimal left=(decimal)world.Time-2*Width;
        var activity=Comparison.Windows(s,rows,opening,0,left,Width);
        return activity==null ? Asset("compressedAcrossBoundary")
            : new(s.Code,s.Owner,product,"observed",parts.ToArray(),p[0],activity);
    }

    internal static object Run(string game, World world, string[] codes)
    {
        if(world.Version!=900) throw new InvalidDataException("仅限 9.00 存档搭配 9.00 参考目录。");
        var definitions=Definitions(game).ToArray();
        var byMacro=definitions.Where(p=>p.Macro!=null).ToLookup(p=>p.Macro!,StringComparer.Ordinal);
        var byWare=definitions.ToLookup(p=>p.Ware,StringComparer.Ordinal);
        var all=world.Candidates.GroupBy(s=>s.Code).Where(g=>g.Count()==1)
            .Select(g=>Evaluate(world,g.Single(),byMacro,byWare)).OrderBy(x=>x.Code,StringComparer.Ordinal).ToArray();
        Row[] selected=codes.Length==0 ? all : codes.Distinct(StringComparer.Ordinal)
            .Select(code=>all.SingleOrDefault(r=>r.Code==code) ?? throw new InvalidDataException("未找到唯一的候选站号。")).ToArray();
        return new
        {
            world.Version,world.Build,world.Modified,world.Time,
            interpretation="Fixed current structure plus min(production, trade-tagged outflow) at catalogue average. No securities or cash flow.",
            hypotheticalShares=Shares,windowSeconds=Width,left=(decimal)world.Time-2*Width,split=(decimal)world.Time-Width,
            uniqueCandidates=all.Length,withStructure=all.Count(r=>r.StructureCr!=null),
            counts=all.GroupBy(r=>r.Status).OrderBy(g=>g.Key,StringComparer.Ordinal).ToDictionary(g=>g.Key,g=>g.Count()),
            nonZeroEitherWindow=all.Count(r=>r.FirstActivityCr>0 || r.SecondActivityCr>0),
            changedActivity=all.Count(r=>r.FirstActivityCr!=r.SecondActivityCr),selected
        };
    }
}
