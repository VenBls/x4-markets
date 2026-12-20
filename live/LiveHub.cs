using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;

namespace X4Markets.Live;

internal sealed class LiveHub(string analystKey, Func<bool> gameRunning, Action<string> openBrowser)
{
    // Secrets never enter the game, URL query strings, command log or a snapshot.
    public static string NewKey()=>Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    private static bool Same(string? a,string? b)=>a is {Length:64} && b is {Length:64} &&
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));

    private readonly object gate=new();
    private readonly Dictionary<int,JsonElement> details=[];
    private readonly SemaphoreSlim exchange=new(1);
    private static long Now=>Environment.TickCount64;
    private long beat, deadline, luaTime, gameAge;
    private int channel, nextOrder, remaining;
    private bool paused, seta, busy;
    private string? browserKey, invitation, session;
    private Review? review;
    private QuoteSet? book;
    private ChannelWriter<string>? output;
    private TaskCompletionSource<Receipt>? pending;
    private TaskCompletionSource<JsonElement>? requested;
    private int requestedSymbol;
    public (int Channel,string Session) Attach(ChannelWriter<string> writer)
    {
        lock (gate)
        {
            if (output!=null) throw new InvalidOperationException("Another pipe is active");
            output=writer;
            // This routing number must also round-trip through single-precision
            // UI event fields. Browser access uses separate full-length keys.
            channel=RandomNumberGenerator.GetInt32(1,1<<24);
            session=Guid.NewGuid().ToString("N");
            nextOrder=remaining=0;paused=seta=busy=false;beat=luaTime=gameAge=0;
            return (channel,session);
        }
    }
    public void Detach(int id)
    {
        lock (gate)
        {
            if (id!=channel) return;
            output=null;channel=0;session=invitation=browserKey=null;
            book=null;review=null;details.Clear();beat=0;
            pending?.TrySetException(new Error(503,"已断开。结果未确认，请回游戏核对记录。"));
            requested?.TrySetException(new Error(503,"游戏连接已断开。"));
            pending=null;requested=null;
        }
    }
    public void Heartbeat(int id,long age,bool isPaused,bool accelerated,int seconds,bool hasDraft,long realTime)
    {
        lock (gate)
        {
            if (channel!=id || (beat!=0 && age<gameAge) || realTime<luaTime || seconds<0 || seconds>86400)
                throw new InvalidDataException("Unexpected game clock");
            beat=Now;luaTime=realTime;gameAge=age;remaining=seconds;paused=isPaused;seta=accelerated;busy=hasDraft;
            if (paused || busy)review=null;
        }
    }
    private bool Fresh=>output!=null && beat!=0 && Now-beat<4000;
    public object Status()
    {
        lock(gate)
        {
            bool fresh=Fresh, connected=fresh && book!=null;
            var state=output==null?(gameRunning()?"waiting":"offline"):
                beat!=0&&!fresh?"stale":!connected?"connecting":paused?"paused":seta?"seta":"running";
            return new {state, connected, session, busy=busy||pending!=null,
                canTrade=connected&&!paused&&!busy&&pending==null, rev=connected?book!.Rev:-1, minute=connected?book!.Minute:-1,
                gameSeconds=connected?gameAge:-1, nextSeconds=connected?remaining:-1,
                heartbeatMs=beat==0?-1:Now-beat,version=Program.Release.ToString(2)};
        }
    }
    public void Show(int id)
    {
        string token;
        lock(gate)
        {
            if (id!=channel || book==null) return;
            invitation=token=NewKey();deadline=Now+60000;browserKey=null;review=null;
        }
        openBrowser(token);
    }
    public object Pair(string? key)
    {
        lock(gate)
        {
            if (!Same(invitation,key) || Now>deadline || output==null || book==null)
                throw new Error(401,"授权已用过或已过期，请在游戏里点「重开网页」。");
            invitation=null;browserKey=NewKey();
            return new {token=browserKey, session};
        }
    }
    public bool IsBrowser(string? key){lock(gate)return Same(key,browserKey);}
    private QuoteSet Require(string? key,bool write=false)
    {
        if (!Same(key,browserKey) && (write||!Same(key,analystKey)))
            throw new Error(403,write?"此凭据没有网页交易权限。":"请在游戏中连接网页，或使用本机只读密钥。");
        if (!Fresh || book==null)throw new Error(503,"没有新鲜的游戏连接，暂不提供缓存行情。");
        if (write && (paused||busy||pending!=null))
            throw new Error(409,paused?"游戏已暂停。":"游戏有待确认操作或交易正在处理中。");
        return book;
    }
    public QuoteSet Read(string? key){lock(gate)return Require(key);}

    public void Publish(int id,QuoteSet data)
    {
        bool launch;
        lock (gate)
        {
            if (channel!=id || data.Session!=session || (book!=null && (data.Rev<book.Rev || data.Minute<book.Minute)))
                throw new InvalidDataException("Unexpected revision");
            launch=book==null;
            if (book?.Rev!=data.Rev)
            {
                review=null;
                details.Clear();
                if (requested!=null)requested.TrySetException(new Error(409,"行情已更新，请重新获取。"));
            }
            book=data;
            busy=data.Busy;
            var chosen=data.Item(data.Selected);
            details[data.Selected]=chosen;
            if (data.Selected==requestedSymbol) requested?.TrySetResult(chosen);
            if (data.ReceiptId!=0 && data.ReceiptId==nextOrder)
                pending?.TrySetResult(new Receipt(data.Applied,data.Answer,data.Rev));
        }
        if (launch)Show(id);
    }
    public void Refuse(int id,int order)
    {
        lock (gate)
        {
            if (id==channel && order==nextOrder)
                pending?.TrySetException(new Error(409,"游戏已暂停、价格变化或授权超时，未提交本次委托。"));
        }
    }
    private void Send(string line)
    {
        if (output==null || !output.TryWrite(line))throw new Error(503,"连接繁忙，请稍后重试。");
    }
    public async Task<(QuoteSet Book,JsonElement Row)> DescribeAsync(string? key,int symbol)
    {
        lock(gate)
        {
            var quotes=Require(key);
            if (details.TryGetValue(symbol,out var hit))return (quotes,hit);
            quotes.Item(symbol);
        }
        if (!await exchange.WaitAsync(1200))throw new Error(429,"请稍后逐个查询标的。");
        try
        {
            Task<JsonElement> task;
            QuoteSet current;
            lock(gate)
            {
                current=Require(key);
                current.Item(symbol);
                if (details.TryGetValue(symbol,out var hit))return (current,hit);
                if (paused)throw new Error(409,"游戏暂停中，恢复后可加载其他标的详情。");
                requestedSymbol=symbol;
                requested=new(TaskCreationOptions.RunContinuationsAsynchronously);
                task=requested.Task;
                Send($"QUERY|{channel}|{symbol}");
            }
            var row=await task.WaitAsync(TimeSpan.FromSeconds(4));
            lock(gate)
            {
                if (Require(key).Rev!=current.Rev || current.Session!=session)throw new Error(409,"行情已更新，请重新查询。");
            }
            return (current,row);
        }
        catch (TimeoutException){throw new Error(504,"游戏未及时返回详情，稍后重试。");}
        finally
        {
            lock(gate){requested=null;requestedSymbol=0;}
            exchange.Release();
        }
    }

    public object Preview(string? key,Order order)
    {
        lock(gate)
        {
            order.Check(Require(key,true));
            review=new(order,NewKey(),Now+20000);
            return new {id=review.Id, seconds=20, order};
        }
    }
    public async Task<Receipt> ConfirmAsync(string? key,Confirmation confirm)
    {
        if (!exchange.Wait(0))throw new Error(409,"正在接收游戏数据，请稍后核对。");
        try
        {
            Task<Receipt> task;
            lock(gate)
            {
                var quotes=Require(key,true);
                if (review==null || !Same(confirm.Id,review.Id) || Now>review.Deadline)
                    throw new Error(409,"预览已过期、已使用或被更新，请重新核对。");
                var order=review.Order;
                review=null;
                order.Check(quotes);
                if (Now-beat>=1800)throw new Error(409,"游戏心跳延迟，未发送交易。");
                pending=new(TaskCreationOptions.RunContinuationsAsynchronously);
                task=pending.Task;
                Send(order.Encode(channel,++nextOrder,luaTime+3000));
            }
            return await task.WaitAsync(TimeSpan.FromSeconds(6));
        }
        catch(TimeoutException)
        {
            // A missing acknowledgement is not a cancellation. Lock writes until
            // the player reconnects and inspects the game's own fills.
            lock(gate){browserKey=null;review=null;}
            throw new Error(504,"未收到游戏回执，勿重复下单。请在游戏核对持仓及委托后重开网页。");
        }
        finally
        {
            lock(gate)pending=null;
            exchange.Release();
        }
    }
}
