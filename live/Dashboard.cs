using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Server.Kestrel.Core;

namespace X4Markets.Live;

internal static class Dashboard
{
    private static readonly JsonSerializerOptions Json=new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive=false,
        NumberHandling=System.Text.Json.Serialization.JsonNumberHandling.Strict
    };
    private static async Task<T> Body<T>(HttpContext c) where T:class
    {
        if(!c.Request.HasJsonContentType())throw new Error(415,"需要 JSON 请求。");
        return await JsonSerializer.DeserializeAsync<T>(c.Request.Body,Json,c.RequestAborted)
            ?? throw new Error(400,"缺少请求参数。");
    }
    private static string? Key(HttpContext c)
    {
        var auth=c.Request.Headers.Authorization.ToString();
        return auth.StartsWith("Bearer ",StringComparison.Ordinal) ? auth[7..] : null;
    }
    private static int Num(HttpContext ctx,string key,int fallback,int min,int max)
    {
        if (!ctx.Request.Query.TryGetValue(key,out var v))return fallback;
        if (!int.TryParse(v,out int n)||n<min||n>max)throw new Error(400,"查询参数无效。");
        return n;
    }
    private static byte[] Asset(string path)
    {
        using var stream=typeof(Dashboard).Assembly.GetManifestResourceStream("web/"+path)
            ?? throw new InvalidOperationException("Missing asset: "+path);
        using var memory=new MemoryStream();
        stream.CopyTo(memory);return memory.ToArray();
    }
    public static WebApplication Build(LiveHub hub,int port)
    {
        var builder=WebApplication.CreateSlimBuilder();
        builder.Configuration.Sources.Clear();
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k=>
        {
            k.AddServerHeader=false;
            k.Limits.MaxRequestBodySize=4096;
            k.Limits.MaxConcurrentConnections=64;
            k.Listen(IPAddress.Loopback,port,opt=>opt.Protocols=HttpProtocols.Http1);
        });
        var app=builder.Build();
        string host=$"127.0.0.1:{port}";
        app.Use(async (context,next)=>
        {
            var res=context.Response;var req=context.Request;
            res.Headers["Content-Security-Policy"]="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
            res.Headers["X-Content-Type-Options"]="nosniff";
            res.Headers["Referrer-Policy"]="no-referrer";
            res.Headers["Cross-Origin-Resource-Policy"]="same-origin";
            res.Headers.CacheControl="no-store";
            try
            {
                var origin=req.Headers.Origin.ToString();
                if (req.Host.Value!=host || ((origin!="" || HttpMethods.IsPost(req.Method)) && origin!="http://"+host) ||
                    (req.Headers["Sec-Fetch-Site"].ToString() is "cross-site" or "same-site"))
                    throw new Error(403,"请从本机游戏入口打开网页。");
                await next(context);
            }
            catch (Exception ex) when (!res.HasStarted && !context.RequestAborted.IsCancellationRequested)
            {
                var error=ex switch
                {
                    Error e=>e,
                    JsonException or Microsoft.AspNetCore.Http.BadHttpRequestException=>new Error(400,"请求格式不正确。"),
                    _=>new Error(500,"助手未能完成请求。交易结果请回游戏确认。")
                };
                res.StatusCode=error.Status;await res.WriteAsJsonAsync(new {error=error.Message});
            }
        });
        foreach(var (path,mime) in new[]{("index.html","text/html"),("app.js","text/javascript"),("live.css","text/css"),("chart.js","text/javascript")})
        {
            var bytes=Asset(path);
            app.MapGet(path=="index.html"?"/":"/"+path,()=>Results.Bytes(bytes,mime+"; charset=utf-8"));
        }
        app.MapGet("/favicon.ico",()=>Results.NoContent());
        app.MapGet("/api/v1/status",(HttpContext c)=>Results.Json(new {status=hub.Status(),authorized=hub.IsBrowser(Key(c))}));
        app.MapPost("/session",(HttpContext c)=>Results.Json(hub.Pair(Key(c))));
        app.MapPost("/trade/review",async (HttpContext c)=>
        {
            if (!hub.IsBrowser(Key(c)))throw new Error(403,"只读凭据没有交易权限。");
            return Results.Json(hub.Preview(Key(c),await Body<Order>(c)));
        });
        app.MapPost("/trade/confirm",async (HttpContext c)=>
        {
            if (!hub.IsBrowser(Key(c)))throw new Error(403,"只读凭据没有交易权限。");
            return Results.Json(await hub.ConfirmAsync(Key(c),await Body<Confirmation>(c)));
        });
        app.MapGet("/api/v1/snapshot",(HttpContext c)=>Results.Json(hub.Read(Key(c)).Snapshot));
        app.MapGet("/api/v1/portfolio",(HttpContext c)=>Results.Json(hub.Read(Key(c)).Portfolio()));
        app.MapGet("/api/v1/regions",(HttpContext c)=>
        {
            var b=hub.Read(Key(c));
            return Results.Json(new {b.Session,b.Rev,b.Minute,regions=b.Regions});
        });
        app.MapGet("/api/v1/quotes",(HttpContext c)=>
        {
            var b=hub.Read(Key(c));
            int kind=Num(c,"kind",0,0,4),offset=Num(c,"offset",0,0,4096),limit=Num(c,"limit",30,1,200);
            var filtered=b.Find(c.Request.Query["q"],kind,c.Request.Query["region"]).ToArray();
            return Results.Json(new {b.Session,b.Rev,b.Minute,total=filtered.Length,offset,
                items=filtered.Skip(offset).Take(limit).Select(b.Summary)});
        });
        app.MapGet("/api/v1/news",(HttpContext c)=>
        {
            var b=hub.Read(Key(c));
            int id=Num(c,"id",0,0,100000),limit=Num(c,"limit",20,1,90);
            int feed=Num(c,"feed",0,0,10);
            bool related=Num(c,"related",0,0,1)==1;
            if (related && id==0) throw new Error(400,"查询关联消息需要标的编号。");
            if (id!=0) b.Item(id);
            bool Match(JsonElement n)
            {
                if(!QuoteSet.MatchesFeed(n,feed))return false;
                if(id==0)return true;
                if(!related)return n.GetProperty("id").GetInt32()==id;
                if(n.TryGetProperty("links",out var links) && links.ValueKind==JsonValueKind.Object)
                    return links.TryGetProperty("s"+id,out _);
                return n.GetProperty("id").GetInt32()==id && n.GetProperty("category").GetInt32()!=4 && !QuoteSet.Flag(n,"personal");
            }
            return Results.Json(new {b.Session,b.Rev,b.Minute,feed,b.Channels,
                news=b.News.Reverse().Where(Match).Take(limit)});
        });
        app.MapGet("/api/v1/instruments/{id:int}",async (HttpContext c,int id)=>
        {
            var (b,item)=await hub.DescribeAsync(Key(c),id);
            return Results.Json(new {b.Session,b.Rev,b.Minute,quote=b.Summary(item),item});
        });
        app.MapGet("/api/v1/bars/{id:int}",async (HttpContext c,int id)=>
        {
            int minutes=Num(c,"minutes",3,1,30);
            if (minutes is not (1 or 3 or 6 or 15 or 30))throw new Error(400,"仅支持 1、3、6、15、30 分钟。");
            var (b,item)=await hub.DescribeAsync(Key(c),id);
            var series=QuoteSet.Series(item,minutes);
            return Results.Json(new {b.Session,b.Rev,b.Minute,id,minutes,priceScale=QuoteSet.Scale(item),
                kind=item.GetProperty("kind"),code=item.GetProperty("code"),
                bars=series is null?Array.Empty<JsonElement>():series.Value.EnumerateArray().ToArray()});
        });
        return app;
    }
}
