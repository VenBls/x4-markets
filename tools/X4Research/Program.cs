using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using X4Research;

Console.OutputEncoding = new UTF8Encoding(false);
try
{
    object result = args switch
    {
        ["selftest"] => Checks.Run(),
        ["snapshot", var f] => Report.Summary(World.Read(f)),
        ["sample", var f, ..var codes] => Report.Sample(World.Read(f),codes),
        ["detail", var f, var code] => Report.Detail(World.Read(f), code),
        ["candidates", var f] => Report.Candidates(World.Read(f)),
        ["stations", var f] => Report.Footprints(World.Read(f)),
        ["unlabelled", var f] => Report.Unlabelled(World.Read(f)),
        ["orders", var f, ..var codes] => Report.Orders(World.Read(f),codes),
        ["compare", var a, var b, ..var codes] => Comparison.Run(World.Read(a), World.Read(b), codes),
        ["context", var a, var b] => MarketContext.Compare(a,b),
        ["value", var game, var f, ..var codes] => ReferenceModel.Run(game, World.Read(f), codes),
        ["inspect", var game] => GameFiles.Inspect(game),
        ["inspect", var game, var xml] => GameFiles.Inspect(game,xml),
        ["exchange", var game, var extension] => GameFiles.Exchange(game,extension),
        ["queues", var game] => GameFiles.PilotQueues(game),
        ["products", var game] => GameFiles.ProductLinks(game),
        ["factions", var game] => GameFiles.FactionDefaults(game),
        ["footprint", var f] => MarketContext.Footprint(f),
        _ => throw new ArgumentException("用法: selftest | inspect <游戏目录> [探针XML] | exchange <游戏目录> <扩展目录> | queues <游戏目录> | products <游戏目录> | factions <游戏目录> | footprint <存档> | snapshot <存档> | sample <存档> [站号...] | orders <存档> [站号...] | candidates <存档> | stations <存档> | unlabelled <存档> | detail <存档> <站号> | compare <早期存档> <晚期存档> [站号...] | context <早期存档> <晚期存档> | value <游戏目录> <9.00存档> [站号...]")
    };
    Console.WriteLine(JsonSerializer.Serialize(result, new JsonSerializerOptions
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    }));
    return 0;
}
catch (Exception ex)
{
    Console.Error.WriteLine(ex.Message);
    return 1;
}
