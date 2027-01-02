using ccxt;

namespace Tests;

public partial class BaseTest
{
    private const string RetirementUrl = "ws://localhost:1234/retirement-race";

    private static BaseExchange.WebSocketClient makeRetirementClient() => new(RetirementUrl, null, (c, m) => { }) { keepAlive = null };

    async public Task testWsRetirementReplacementSurvivesRace()
    {
        var exchange = new BaseExchange();
        var caller = makeRetirementClient();
        var replacement = makeRetirementClient();
        var callerFuture = caller.future("caller-pending");
        caller.subscriptions["caller-subscription"] = new object();
        var replacementFuture = replacement.future("replacement-pending");
        replacement.subscriptions["replacement-subscription"] = new object();
        exchange.clients[RetirementUrl] = replacement;
        caller.onErrorCallback = exchange.onError;
        caller.onError(new NetworkError("transport failed"));
        Assert(callerFuture.task.IsCompleted && caller.error != null && caller.futures.Count == 0 && caller.subscriptions.Count == 0, "erroring client must be retired and drained");
        Assert(!replacementFuture.task.IsCompleted && replacement.error == null && replacement.subscriptions.Count == 1, "replacement client must remain active");
        Assert(exchange.clients.ContainsKey(RetirementUrl) && ReferenceEquals(exchange.clients[RetirementUrl], replacement), "registry must keep replacement");
        await Task.CompletedTask;
    }

    async public Task testWsRetirementSameReferenceLeavesNothingBehind()
    {
        var exchange = new BaseExchange();
        var client = makeRetirementClient();
        var pending = client.future("pending");
        client.subscriptions["sub"] = new object();
        exchange.clients[RetirementUrl] = client;
        client.onErrorCallback = exchange.onError;
        client.onError(new NetworkError("transport failed"));
        Assert(pending.task.IsCompleted && client.futures.Count == 0 && client.subscriptions.Count == 0 && !exchange.clients.ContainsKey(RetirementUrl), "retired client must be drained and removed from registry");
        await Task.CompletedTask;
    }

    async public Task testWsRetirementIsIdempotent()
    {
        var client = makeRetirementClient();
        await client.Close();
        var firstError = client.error;
        Assert(firstError != null, "Close must mark the client retired");
        client.onError(new NetworkError("late close"));
        Assert(ReferenceEquals(client.error, firstError), "retirement must happen at most once");
    }

    async public Task testWsRetirementConcurrentClosersElectOneWinner()
    {
        for (var attempt = 0; attempt < 64; attempt++)
        {
            var client = makeRetirementClient();
            var pending = client.future("pending");
            var start = new ManualResetEventSlim(false);
            var racers = Enumerable.Range(0, 4).Select(_ => { var mine = new NetworkError("racer"); return Task.Run(() => { start.Wait(); client.onError(mine); }); }).ToArray();
            start.Set();
            await Task.WhenAll(racers);
            Assert(client.error != null && pending.task.IsCompleted && client.futures.Count == 0, "concurrent race must retire client and drain futures");
        }
    }

    async public Task testWsRetirementRejectsLateFutures()
    {
        var client = makeRetirementClient();
        var failure = new NetworkError("connection closed by remote server");
        client.onError(failure);
        var late = client.future("orderbook:BTC/USDT");
        Assert(late.task.IsFaulted && ReferenceEquals(late.task.Exception?.InnerException, failure), "late future on retired client must reject with client's error");
        await Task.CompletedTask;
    }

    async public Task testWsExchangeCloseRetiresReplacement()
    {
        var exchange = new BaseExchange();
        var original = makeRetirementClient();
        var replacement = makeRetirementClient();
        var replacementFuture = replacement.future("replacement-pending");
        original.onErrorCallback = (c, e) => exchange.clients[RetirementUrl] = replacement;
        exchange.clients[RetirementUrl] = original;
        await exchange.Close();
        Assert(original.error != null && replacement.error != null && replacementFuture.task.IsCompleted && !exchange.clients.ContainsKey(RetirementUrl), "exchange Close must retire replacement and empty registry");
    }

    async public Task testWsClientRetirementRace()
    {
        await testWsRetirementReplacementSurvivesRace();
        await testWsExchangeCloseRetiresReplacement();
        await testWsRetirementSameReferenceLeavesNothingBehind();
        await testWsRetirementIsIdempotent();
        await testWsRetirementConcurrentClosersElectOneWinner();
        await testWsRetirementRejectsLateFutures();
    }
}
