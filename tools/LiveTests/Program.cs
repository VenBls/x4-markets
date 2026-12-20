// Separate executable for offline tests. No game process, real API key, real
// pipe name, installed extension or user's default browser is used here.
using System.IO.Pipes;
using System.Net;
using System.Net.Sockets;
using System.Text;
using X4Markets.Live;

Console.InputEncoding=Console.OutputEncoding=new UTF8Encoding(false);
var dir=Path.GetFullPath("local/live-tests");
Directory.CreateDirectory(dir);
if(args is ["mcp",var endpoint] && int.TryParse(endpoint,out int mcpPort) && mcpPort>1024)
{
    await AnalysisMcp.RunAsync("http://127.0.0.1:"+mcpPort,Path.Combine(dir,mcpPort+".test"),Console.In,Console.Out);
    return;
}
var listener=new TcpListener(IPAddress.Loopback,0);
listener.Start();
int port=((IPEndPoint)listener.LocalEndpoint).Port;
listener.Stop();
var key=LiveHub.NewKey();
var keyFile=Path.Combine(dir,port+".test");
await File.WriteAllTextAsync(keyFile,key);
bool running=false;
var hub=new LiveHub(key,()=>running,code=>Console.WriteLine("WINDOW "+code));
await using var app=Dashboard.Build(hub,port);
await app.StartAsync();
Console.WriteLine("SERVER "+port+" "+key);
var name="X4Markets.Offline."+Guid.NewGuid().ToString("N");
using var cts=new CancellationTokenSource(TimeSpan.FromMinutes(4));
var token=cts.Token;
try
{
    await using var host=PipeServer.Create(name);
    await using var peer=new NamedPipeClientStream(".",name,PipeDirection.InOut,PipeOptions.Asynchronous|PipeOptions.CurrentUserOnly);
    var accepting=host.WaitForConnectionAsync(token);
    await peer.ConnectAsync(3000,token);await accepting;
    if (PipeServer.IsGameClient(host))throw new Exception("This test must not impersonate the X4 executable.");
    peer.ReadMode=PipeTransmissionMode.Message;
    var serve=PipeServer.ServeAsync(host,hub,token);
    var pump=Task.Run(async ()=>{
        var buffer=new byte[4096];
        while(!token.IsCancellationRequested){
            var n=await peer.ReadAsync(buffer,token);
            if(n==0)return;
            if(!peer.IsMessageComplete || n>280)throw new Exception("Frames to the game must be small");
            Console.WriteLine("PIPE "+Encoding.ASCII.GetString(buffer,0,n));
        }
    },token);
    Console.WriteLine("READY");
    while(await Console.In.ReadLineAsync(token) is {} command){
        if(command=="QUIT")break;
        if(command=="RUNNING"){running=true;Console.WriteLine("WAITING");continue;}
        if(command=="EXIT"){running=false;Console.WriteLine("OFFLINE");continue;}
        if(command=="CHECK"){if(serve.IsFaulted)await serve;Console.WriteLine("OK");continue;}
        await peer.WriteAsync(Convert.FromBase64String(command),token);
        if (serve.IsFaulted)await serve;
    }
    await cts.CancelAsync();
    try{await serve;}catch(OperationCanceledException){}
    try{await pump;}catch(OperationCanceledException){}
}
finally{
    await app.StopAsync();
    File.Delete(keyFile);
}
