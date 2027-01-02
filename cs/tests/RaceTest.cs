using ccxt;
using ccxt.pro;
using Newtonsoft.Json;

namespace Tests;

public partial class BaseTest
{
    private static async Task RepeatAsync(int count, int delayMs, Action step)
    {
        for (var i = 0; i < count; i++) { step(); await Task.Delay(delayMs); }
    }

    public Task ReadList(IList<object> list) => RepeatAsync(150, 115, () => JsonConvert.SerializeObject(list));
    public Task UpdateList(IList<object> list) => RepeatAsync(150, 120, () => list.Add("test"));
    public Task ReadAsks(Asks asks) => RepeatAsync(150, 130, () => Exchange.Json(asks));
    public Task ReadArrayCache(ArrayCache arrayCache) => RepeatAsync(150, 101, () => Exchange.Json(arrayCache));
    Task UpdateArrayCache(ArrayCache arrayCache) => RepeatAsync(150, 102, () => arrayCache.append(Dict("symbol", "BTC/USDT", "data", 1)));

    public Task UpdateAsks(Asks asks)
    {
        var rnd = new Random();
        return RepeatAsync(150, 123, () => asks.store(Convert.ToDecimal(rnd.Next()), Convert.ToDecimal(rnd.Next())));
    }

    public Task ReadOrderBook(ccxt.pro.OrderBook ob) => Task.Run(async () =>
    {
        await Task.Delay(500);
        Console.WriteLine("Thread Read: " + Thread.CurrentThread.ManagedThreadId);
        await RepeatAsync(150, 49, () =>
        {
            foreach (var x in new object[] { ob["nonce"], ob["datetime"], ob["timestamp"], ob["symbol"], ob["asks"], ob["bids"], ob.asks, ob.bids, ob.cache, ob })
                Exchange.Json(x);
        });
    });

    public Task UpdateOrderBook(ccxt.pro.OrderBook ob) => Task.Run(async () =>
    {
        await Task.Delay(500);
        Console.WriteLine("Thread Update: " + Thread.CurrentThread.ManagedThreadId);
        var rnd = new Random();
        await RepeatAsync(150, 50, () =>
        {
            ob["nonce"] = Convert.ToInt64(ob["nonce"]) + 1;
            ob["datetime"] = Exchange.Iso8601(ob["nonce"]);
            ob["timestamp"] = Convert.ToInt64(ob["timestamp"]) + 1;
            var amount = rnd.Next();
            var price = rnd.Next();
            ob.bids.store(Convert.ToDecimal(price), Convert.ToDecimal(amount));
            ob.asks.store(Convert.ToDecimal(price), Convert.ToDecimal(amount));
            ob.bids.storeArray(Row(price, amount));
            ob.limit();
        });
    });

    public async Task RaceTest()
    {
        var bids = Row(Row(10, 10), Row(9.1, 11), Row(8.2, 12), Row(7.3, 13), Row(6.4, 14), Row(4.5, 13), Row(4.5, 0));
        var asks = Row(Row(16.6, 10), Row(15.5, 11), Row(14.4, 12), Row(13.3, 13), Row(12.2, 14), Row(11.1, 13));
        var orderBook = new ccxt.pro.OrderBook(Dict("bids", bids, "asks", asks, "timestamp", 1574827239000, "nonce", 69, "symbol", null));
        await Task.Run(() => Task.WhenAll(ReadOrderBook(orderBook), UpdateOrderBook(orderBook)));
    }
}
