using System.Xml;

namespace X4Research;

// Aggregate only. A ship node or a work order is neither a kill nor a completed sale.
internal sealed class MarketContext
{
    private readonly string[] path = new string[256];
    private string faction="", stationOwner="";
    private int sectorDepth=-1,stationDepth=-1;
    private readonly Dictionary<string,(string Owner,bool Contested)> sectors=new(StringComparer.Ordinal);
    private readonly Dictionary<(string From,string To),double> relations=[];
    private readonly Dictionary<(string Id,string Type),string> moods=[];
    private readonly List<(string Owner,string Class)> ships=[];
    private readonly List<(string Owner,string Stage,string Type)> jobs=[];

    public void Visit(XmlReader r)
    {
        int d=r.Depth;
        string tag=r.LocalName;
        path[d]=tag;
        if(d<=sectorDepth)sectorDepth=-1;
        if(d<=stationDepth)stationDepth=-1;
        if(d==3 && path[2]=="factions" && tag=="faction")faction=r["id"]??"";
        if(d==5 && path[2]=="factions" && path[3]=="faction" && path[4]=="moods"
            && tag=="mood" && faction!="" && r["type"] is string kind && r["level"] is string level)
            moods[(faction,kind)]=level;
        if(d==5 && path[2]=="factions" && path[3]=="faction" && path[4]=="relations"
            && tag=="relation" && faction!="" && r["faction"] is string other && r["relation"] is string raw)
            relations[(faction,other)]=XmlConvert.ToDouble(raw);
        if(tag=="component")
        {
            string owner=r["owner"]??"(absent)";
            string type=r["class"]??"";
            if(type=="sector" && r["macro"] is string macro)
            {
                sectorDepth=d;
                sectors.Add(macro,(owner,r["contested"] is "1" or "true"));
            }
            else if(sectorDepth>=0 && type=="station")
            {
                stationDepth=d;
                stationOwner=owner;
            }
            else if(sectorDepth>=0 && (type is "ship_s" or "ship_m" or "ship_l" or "ship_xl"))
                ships.Add((owner,type));
        }
        if(stationDepth>=0 && d==stationDepth+3 && path[d-2]=="buildtasks"
            && (path[d-1] is "queue" or "inprogress") && tag=="build")
            jobs.Add((stationOwner,path[d-1],r["type"]??"(absent)"));
    }

    private static Dictionary<string,int> Counts(IEnumerable<string> s) =>
        s.GroupBy(x=>x).OrderBy(g=>g.Key,StringComparer.Ordinal).ToDictionary(g=>g.Key,g=>g.Count());

    private object Summary(World w)
    {
        string[] core=["argon","teladi","paranid"];
        return new {
            w.Time,w.Modified,sectorCount=sectors.Count,contested=sectors.Values.Count(s=>s.Contested),
            explicitRelations=relations.Count,shipNodes=Counts(ships.Select(x=>x.Class)),
            stationTasks=Counts(jobs.Select(j=>j.Stage+"/"+j.Type)),
            byFaction=core.Select(id=>{
                var sites=w.Stations.Values.Where(s=>s.Owner==id).ToArray();
                return new {
                    id,sectors=sectors.Values.Count(s=>s.Owner==id),
                    contested=sectors.Values.Count(s=>s.Owner==id&&s.Contested),
                    stations=sites.Length,production=Counts(sites.SelectMany(s=>s.ProductionStates)),
                    activeTrades=sites.Sum(s=>s.InProgress),
                    shipNodes=Counts(ships.Where(x=>x.Owner==id).Select(x=>x.Class)),
                    stationTasks=Counts(jobs.Where(j=>j.Owner==id).Select(j=>j.Stage+"/"+j.Type))
                };
            }).ToArray()
        };
    }

    // Counts of observed records, without inferring completed sales, financial values or routes.
    public static object Footprint(string file)
    {
        MarketContext m=new();
        var w=World.Read(file,m);
        if(w.Sectors!=m.sectors.Count)throw new InvalidDataException("星区统计不完整。");
        var byOwner=w.Cargo.Where(p=>w.Stations.ContainsKey(p.Key.Owner))
            .GroupBy(p=>w.Stations[p.Key.Owner].Owner)
            .ToDictionary(g=>g.Key,g=>g.Sum(p=>p.Value.Count(v=>v.Kind=="trade")));
        var ids=w.Candidates.Select(s=>s.Owner).Where(id=>id!="").Distinct().Order(StringComparer.Ordinal);
        return new {w.Version,w.Time,w.Modified,byFaction=ids.Select(id=>{
            var sites=w.Stations.Values.Where(s=>s.Owner==id).ToArray();
            return new {id,
                savedAggression=m.moods.GetValueOrDefault((id,"aggression")),
                savedAvarice=m.moods.GetValueOrDefault((id,"avarice")),
                sectors=m.sectors.Values.Count(v=>v.Owner==id),
                contested=m.sectors.Values.Count(v=>v.Owner==id&&v.Contested),
                stationNodes=sites.Length,
                tradeLogRows=byOwner.GetValueOrDefault(id),
                activeTrades=sites.Sum(s=>s.InProgress),
                building=m.jobs.Count(j=>j.Owner==id&&j.Type=="buildship"&&j.Stage=="inprogress"),
                queued=m.jobs.Count(j=>j.Owner==id&&j.Type=="buildship"&&j.Stage=="queue")
            };
        }).ToArray()};
    }

    public static object Compare(string before,string after)
    {
        MarketContext early=new(),late=new();
        var a=World.Read(before,early);
        var b=World.Read(after,late);
        b.CheckBaseline(a);
        if(early.sectors.Count!=a.Sectors||late.sectors.Count!=b.Sectors)
            throw new InvalidDataException("星区节点缺失，不能直接比较。");
        var areas=early.sectors.Keys.Intersect(late.sectors.Keys).ToArray();
        var pairs=early.relations.Keys.Intersect(late.relations.Keys)
            .Where(k=>k.From!="player" && k.To!="player").ToArray();
        return new {
            a.Version,a.Build,early=early.Summary(a),late=late.Summary(b),
            commonSectors=areas.Length,
            changedSectorOwners=areas.Count(k=>early.sectors[k].Owner!=late.sectors[k].Owner),
            changedContested=areas.Count(k=>early.sectors[k].Contested!=late.sectors[k].Contested),
            commonExplicitNonPlayerDirectedRelations=pairs.Length,
            changedExplicitNonPlayerDirectedRelations=pairs.Count(k=>early.relations[k]!=late.relations[k])
        };
    }
}
