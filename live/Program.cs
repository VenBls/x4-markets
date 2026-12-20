using System.Diagnostics;
using System.Text;

namespace X4Markets.Live;

internal static class Program
{
    internal const int Port=47641;
    internal static readonly Version Release=typeof(Program).Assembly.GetName().Version!;
    internal static string Origin=>$"http://127.0.0.1:{Port}";
    internal static string KeyFile=>Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "X4Markets","analysis.key");

    private static void ShowBrowser(string invitation,string secret)
    {
        try
        {
            // Only write a read credential when the player opts in from X4.
            // Storage errors should not make the browser or the base game unusable.
            Directory.CreateDirectory(Path.GetDirectoryName(KeyFile)!);
            File.WriteAllText(KeyFile,secret,new UTF8Encoding(false));
            Console.WriteLine("本局只读分析已授权。");
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.Error.WriteLine("无法写入本机只读凭据，AI 分析不可用。请检查当前用户目录写入权限。");
        }
        try
        {
            // Only the fixed loopback document may be opened. The fragment is
            // consumed once by the page and is never sent in the HTTP URL.
            using var browser=Process.Start(new ProcessStartInfo(Origin+"/#pair="+invitation){UseShellExecute=true});
            Console.WriteLine("已请求打开本局交易台。请勿分享网页授权地址。");
        }
        catch(Exception)
        {
            Console.Error.WriteLine("无法打开默认浏览器。请检查系统默认应用后在游戏中点「重开网页」。");
        }
    }
    private static async Task<int> Main(string[] args)
    {
        Console.OutputEncoding=new UTF8Encoding(false);
        Console.InputEncoding=new UTF8Encoding(false);
        if (args is ["--mcp"])
        {
            await AnalysisMcp.RunAsync(Origin,KeyFile,Console.In,Console.Out);
            return 0;
        }
        if (args.Length!=0) {Console.Error.WriteLine("支持参数 --mcp 或不带参数启动网页助手。");return 2;}
        var secret=LiveHub.NewKey();
        var hub=new LiveHub(secret,PipeServer.Running,invitation=>ShowBrowser(invitation,secret));
        await using var app=Dashboard.Build(hub,Port);
        try
        {
            await app.StartAsync();
            Console.WriteLine($"星海交易助手  {Release.ToString(2)}     仅本机  {Origin}");
            Console.WriteLine("请保留此窗口。进入存档 → 星海交易所 → 网页交易。授权后会自动打开网页。");
            Console.WriteLine("直接打开上方地址可检查状态。若游戏提示受限，请点「网页交易 · 受限」查看原因。");
            Console.WriteLine("网页需要 SirNukes Mod Support APIs。主菜单 → 设置 → 扩展中的界面保护会禁用管道，助手不会修改此选项。");
            Console.WriteLine("助手不启动游戏。断开请点游戏里的「断开网页」。退出助手请输入 q 并回车，或按 Ctrl+C。");
            var stop=app.Lifetime.ApplicationStopping;
            var pipe=PipeServer.ListenAsync(hub,stop);
            _=Task.Run(()=>
            {
                try
                {
                    while (!stop.IsCancellationRequested && Console.ReadLine() is {} text)
                        if (string.Equals(text.Trim(),"q",StringComparison.OrdinalIgnoreCase))
                        {
                            app.Lifetime.StopApplication();
                            break;
                        }
                }
                catch (IOException) { /* Console may close before the process. */ }
            });
            await app.WaitForShutdownAsync();
            try {await pipe;}catch(OperationCanceledException) when(stop.IsCancellationRequested){}
            return 0;
        }
        catch(IOException)
        {
            Console.Error.WriteLine("启动失败。请检查是否已有助手运行或端口 47641 被占用。");
            return 1;
        }
    }
}
