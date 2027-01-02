namespace Tests;

public partial class BaseTest
{
    // offline: throttler lock under concurrent callers with mocked fetch
    public static async Task MultithreadTest()
    {
        var startDate = DateTime.UtcNow;
        var exchange = MakeMockOkxExchange();
        var symbol = "BTC/USDT";
        await exchange.loadMarkets();
        await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => Task.Run(async () =>
        {
            var ticker = await exchange.FetchTicker(symbol);
            Assert(ticker.symbol == symbol, "multithread: ticker symbol mismatch: " + ticker.symbol);
            Assert(ticker.last == 73384.8, "multithread: ticker last mismatch: " + ticker.last);
        })));
        Helper.Green(" [C#] Multithreaded test completed successfully. Total time: " + (DateTime.UtcNow - startDate).TotalSeconds + " seconds");
    }
}
