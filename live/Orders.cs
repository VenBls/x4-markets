using System.Text.Json;
using System.Text.Json.Serialization;

namespace X4Markets.Live;

internal sealed class Error(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed record Order(string Op, int Symbol, int Price, int Rev, int Qty = 1, int Lev = 2,
    int Ticket = 0, int Limit = 0, int Trigger = 0, int Amount = 0, int Autocap = 0)
{
    public bool HasTicket => Op is "increase" or "reduce" or "close" or "fund" or "guard" or "autofund" or "stopfund" or "atexit" or "noexit";
    public bool HasLimit => Op is "bid" or "ask" or "limitlong" or "limitshort" or "atexit";
    public bool OpensContract => Op is "long" or "short" or "limitlong" or "limitshort";
    public void Check(QuoteSet quotes)
    {
        if (Op is not ("buy" or "sell" or "long" or "short" or "bid" or "ask" or "limitlong" or "limitshort"
            or "cancel" or "increase" or "reduce" or "close" or "fund" or "guard" or "autofund" or "stopfund" or "atexit" or "noexit"))
            throw new Error(403, "仅接受证券交易。出入金、借贷与上市请在游戏内办理。");
        if (Lev>quotes.MaxLev) throw new Error(400, $"当前上限 {quotes.MaxLev}×，请在游戏银行调整。");
        if (Qty is <1 or >1000000 || Lev is <2 or >1000 || Symbol is <1 or >100000 || Price is <1 or >2000000000 ||
            Ticket is <0 or >2000000000 || Limit is <0 or >10000000 || Trigger is <-1 or >1 ||
            Amount is <0 or >1000000000 || Autocap is <0 or >1000000000 || HasTicket != (Ticket!=0) ||
            HasLimit != (Limit!=0) || (Trigger!=0 && !HasLimit) || (Op=="atexit" && Trigger==0) ||
            (Op=="fund")!=(Amount!=0) || (Op=="autofund" && Autocap==0) || (Autocap>0 && !OpensContract && Op!="autofund"))
            throw new Error(400, "数量、价格、杠杆或仓位参数无效。");
        var item=quotes.Item(Symbol);
        if (quotes.Rev!=Rev || item.GetProperty("price").GetInt32()!=Price)
            throw new Error(409, "行情或账户已更新，请重新核对。");
        if (Op=="cancel" && item.GetProperty("order").GetInt32()==0)
            throw new Error(409, "该委托已经结束。");
        if (HasLimit && Op!="atexit" && item.GetProperty("order").GetInt32()!=0)
            throw new Error(409, "此标的已有委托，请先撤单。");
        if (item.GetProperty("kind").GetInt32()==4 && Op is "buy" or "sell" or "bid" or "ask")
            throw new Error(400, "商品期货仅支持多空合约。");
        if (Op is "buy" or "sell" or "long" or "short" or "close" or "increase" or "reduce" && !QuoteSet.Flag(item,"open"))
            throw new Error(409, "暂时没有可成交的报价，请检查休市和停牌状态。");
        if (HasTicket)
        {
            var p=quotes.Positions.FirstOrDefault(p=>p.GetProperty("ticket").GetInt32()==Ticket &&
                p.GetProperty("symbol").GetInt32()==Symbol);
            if (p.ValueKind!=JsonValueKind.Object) throw new Error(409, "未找到这笔持仓，请刷新。");
            if (Op=="increase" && p.GetProperty("lev").GetInt32()>quotes.MaxLev)
                throw new Error(400, $"本笔超出当前 {quotes.MaxLev}× 上限，可以追保、减仓或平仓。");
            if (Op is "fund" or "guard" or "autofund" or "stopfund" or "atexit" or "noexit" && p.GetProperty("side").GetInt32()==0)
                throw new Error(400, "请先选中合约仓位。");
            if (Op=="reduce" && Qty>p.GetProperty("qty").GetInt32()) throw new Error(400, "减仓数量超过现有持仓。");
        }
    }

    public string Encode(int channel, int receipt, long expires) =>
        FormattableString.Invariant($"ORDER|{channel}|{Symbol}|{Op}|{receipt}|{Rev}|{Price}|{Qty}|{Lev}|{Ticket}|{Limit}|{Trigger}|{Amount}|{Autocap}|{expires}");
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed record Confirmation(string Id);
internal sealed record Review(Order Order,string Id,long Deadline);
internal sealed record Receipt(bool Applied,string Answer,int Rev);
