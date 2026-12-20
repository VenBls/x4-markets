using System.Diagnostics;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Channels;
using Microsoft.Win32.SafeHandles;

namespace X4Markets.Live;

internal static class PipeServer
{
    private const string Name="X4Markets.Live.v1";
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern bool GetNamedPipeClientProcessId(SafePipeHandle pipe, out uint pid);

    public static bool Running()
    {
        var list=Process.GetProcessesByName("X4");
        foreach (var process in list)process.Dispose();
        return list.Length!=0;
    }

    internal static NamedPipeServerStream Create(string name)=>new(name, PipeDirection.InOut,1,
        PipeTransmissionMode.Message,PipeOptions.Asynchronous|PipeOptions.CurrentUserOnly,1048576,65536);

    internal static bool IsGameClient(NamedPipeServerStream pipe)
    {
        if (!GetNamedPipeClientProcessId(pipe.SafePipeHandle,out var pid))return false;
        try
        {
            using var process=Process.GetProcessById(checked((int)pid));
            return !process.HasExited && string.Equals(process.ProcessName,"X4",StringComparison.OrdinalIgnoreCase);
        }
        catch (ArgumentException){return false;}
    }
    public static async Task ListenAsync(LiveHub hub,CancellationToken stop)
    {
        while(!stop.IsCancellationRequested)
        {
            try
            {
                await using var pipe=Create(Name);
                await pipe.WaitForConnectionAsync(stop);
                if (!IsGameClient(pipe))continue;
                await ServeAsync(pipe,hub,stop);
            }
            catch(OperationCanceledException) when(stop.IsCancellationRequested){return;}
            catch(Exception ex)
            {
                if (ex is not (IOException or EndOfStreamException or OperationCanceledException))
                    Console.Error.WriteLine("连接中断，等待重新打开网页。"+ex.GetType().Name);
                await Task.Delay(400,stop);
            }
        }
    }
    private static async Task WriteAsync(NamedPipeServerStream pipe,ChannelReader<string> queue,CancellationTokenSource lifetime)
    {
        try
        {
            await foreach (var line in queue.ReadAllAsync(lifetime.Token))
                await pipe.WriteAsync(Encoding.ASCII.GetBytes(line),lifetime.Token);
        }
        finally {await lifetime.CancelAsync();}
    }
    // The installed SirNukes pipe client reads one short message at a time.
    // The reverse direction sends UTF-8 fragments, including split CJK code points.
    internal static async Task ServeAsync(NamedPipeServerStream pipe,LiveHub hub,CancellationToken stop)
    {
        using var lifetime=CancellationTokenSource.CreateLinkedTokenSource(stop);
        var queue=Channel.CreateBounded<string>(8);
        var buffer=new byte[32768];
        using var spool=new MemoryStream();
        int channel=0;
        string session="";
        var task=WriteAsync(pipe,queue.Reader,lifetime);
        try
        {
            while(!lifetime.IsCancellationRequested)
            {
                lifetime.CancelAfter(TimeSpan.FromSeconds(channel==0?5:14));
                int count=await pipe.ReadAsync(buffer,lifetime.Token);
                if (count==0)break;
                if (!pipe.IsMessageComplete)throw new InvalidDataException("Invalid pipe frame");
                if (channel!=0 && buffer[0] is (byte)'+' or (byte)'=')
                {
                    if (spool.Length+count-1>2097152)throw new InvalidDataException("Oversized packet");
                    spool.Write(buffer,1,count-1);
                    if (buffer[0]=='=')
                    {
                        var quotes=new QuoteSet(spool.GetBuffer().AsMemory(0,(int)spool.Length),channel,session);
                        spool.SetLength(0);
                        hub.Publish(channel,quotes);
                    }
                    continue;
                }
                var line=Encoding.ASCII.GetString(buffer,0,count).TrimEnd('\0');
                if (channel==0)
                {
                    // Wire 112 also accepts optional 1.16 rank, ceiling, news links and product fields.
                    if (line!="OPEN|112")return;
                    (channel,session)=hub.Attach(queue.Writer);
                    await queue.Writer.WriteAsync($"READY|{channel}",lifetime.Token);
                    continue;
                }
                string[] fields=line.Split('|');
                if (fields.Length<2 || fields[1]!=channel.ToString())return;
                switch (fields[0])
                {
                    case "SHOW":hub.Show(channel);break;
                    case "BYE":return;
                    case "REFUSED" when fields.Length==3:hub.Refuse(channel,int.Parse(fields[2]));break;
                    case "TIME" when fields.Length==8:
                        hub.Heartbeat(channel,long.Parse(fields[2]),fields[3]=="1",fields[4]=="1",
                            int.Parse(fields[5]),fields[6]=="1",long.Parse(fields[7]));
                        break;
                    default:throw new InvalidDataException("Unexpected live message");
                }
            }
        }
        finally
        {
            if(channel!=0)hub.Detach(channel);
            queue.Writer.TryComplete();
            await lifetime.CancelAsync();
            try {await task;} catch(OperationCanceledException){}
        }
    }
}
