using System.Diagnostics;
using ccxt;

namespace Tests;

public partial class BaseTest
{
    public static async Task testThrottlerLifecycle()
    {
        await testThrottlerHoldsNoThreadWhileIdle();
        await testThrottlerRestartLosesNoRequest();
        await testThrottlerIdleExitLosesNoRequest();
        await testThrottlerLeakyBucketStateSurvivesRestart();
        await testThrottlerRollingWindowStateSurvivesRestart();
        await testThrottlerLeakyBucketRateAcrossThreads();
        await testThrottlerRollingWindowRateAcrossThreads();
        await testThrottlerRateThroughExchangeAcrossThreads();
        Helper.Green(" [C#] Throttler lifecycle and rate tests passed");
    }

    private static int throttlerTestThreadCount()
    {
        var p = Process.GetCurrentProcess();
        p.Refresh();
        return p.Threads.Count;
    }

    private static async Task throttlerTestWithin(Task task, int timeoutMs, string message)
    {
        Assert(await Task.WhenAny(task, Task.Delay(timeoutMs)) == task, message);
        await task;
    }

    private static async Task testThrottlerHoldsNoThreadWhileIdle()
    {
        const int instances = 200, allowedGrowth = 50;
        var before = throttlerTestThreadCount();
        var throttlers = new List<Throttler>();
        for (var i = 0; i < instances; i++)
        {
            var t = new Throttler(Dict());
            throttlers.Add(t);
            await throttlerTestWithin(await t.throttle(0), 10000, "throttler: a request to a new throttler was never granted");
        }
        for (var i = 0; i < 20; i++) { var ex = new ccxt.pro.binance(Dict()); await ex.Close(); }
        var after = throttlerTestThreadCount();
        var deadline = DateTime.UtcNow.AddSeconds(5);
        while (after - before >= allowedGrowth && DateTime.UtcNow < deadline) { await Task.Delay(100); after = throttlerTestThreadCount(); }
        Assert(after - before < allowedGrowth, $"throttler: {instances} idle throttlers grew the process from {before} to {after} threads");
        GC.KeepAlive(throttlers);
    }

    private static async Task testThrottlerRestartLosesNoRequest()
    {
        var throttler = new Throttler(Dict());
        for (var i = 0; i < 2000; i++)
            await throttlerTestWithin(await throttler.throttle(0), 10000, $"throttler: sequential request {i} was never granted");
        var workers = Enumerable.Range(0, 8).Select(_ => Task.Run(async () =>
        {
            for (var i = 0; i < 2000; i++) { await (await throttler.throttle(0)); if (i % 50 == 0) await Task.Yield(); }
        })).ToArray();
        await throttlerTestWithin(Task.WhenAll(workers), 30000, "throttler: a request posted while the loop was going idle was never granted");
        var burst = new List<Task>();
        for (var i = 0; i < 1000; i++) burst.Add(await throttler.throttle(0));
        await throttlerTestWithin(Task.WhenAll(burst), 30000, "throttler: a burst of requests was not fully granted");
    }

    private static async Task testThrottlerIdleExitLosesNoRequest()
    {
        const int workers = 4, trials = 100000;
        var batches = await Task.WhenAll(Enumerable.Range(0, workers).Select(worker => Task.Run(async () =>
        {
            var posted = new List<Task>(trials * 2);
            for (var i = 0; i < trials; i++)
            {
                var t = new Throttler(Dict());
                posted.Add(await t.throttle(0));
                Thread.SpinWait((i * 7 + worker * 13) % 400);
                posted.Add(await t.throttle(0));
            }
            return posted;
        })));
        var granted = batches.SelectMany(b => b).ToList();
        var all = Task.WhenAll(granted);
        var finished = await Task.WhenAny(all, Task.Delay(10000));
        Assert(finished == all, $"throttler: {granted.Count(t => !t.IsCompleted)} of {granted.Count} requests posted while going idle were never granted");
    }

    private static async Task assertThrottlerStateSurvivesRestart(Throttler throttler, int count, long minMs, string label)
    {
        var watch = Stopwatch.StartNew();
        for (var i = 0; i < count; i++)
            await throttlerTestWithin(await throttler.throttle(null), 10000, $"throttler: {label} request {i} was never granted");
        Assert(watch.ElapsedMilliseconds >= minMs, $"throttler: {label} forgot state across restart, {count} requests took {watch.ElapsedMilliseconds} ms");
    }

    private static Task testThrottlerLeakyBucketStateSurvivesRestart() => assertThrottlerStateSurvivesRestart(
        new Throttler(Dict("refillRate", 1.0 / 50.0, "cost", 1.0, "capacity", 1.0, "delay", 0.001)), 5, 150, "leaky bucket");

    private static Task testThrottlerRollingWindowStateSurvivesRestart() => assertThrottlerStateSurvivesRestart(
        new Throttler(Dict("algorithm", "rollingWindow", "windowSize", 300.0, "rateLimit", 150.0, "cost", 1.0)), 3, 200, "rolling window");

    private static async Task<List<long>> throttlerTestRunOnThreads(int threads, int perThread, Func<Task> throttledCall, Stopwatch watch = null)
    {
        watch ??= new Stopwatch();
        var grants = new List<long>();
        var errors = new List<Exception>();
        var start = new ManualResetEventSlim(false);
        var done = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var remaining = threads;
        for (var t = 0; t < threads; t++)
            new Thread(() =>
            {
                try
                {
                    start.Wait();
                    for (var i = 0; i < perThread; i++) { throttledCall().GetAwaiter().GetResult(); lock (grants) grants.Add(watch.ElapsedMilliseconds); }
                }
                catch (Exception e) { lock (errors) errors.Add(e); }
                finally { if (Interlocked.Decrement(ref remaining) == 0) done.TrySetResult(true); }
            }) { IsBackground = true }.Start();
        watch.Start();
        start.Set();
        await throttlerTestWithin(done.Task, 60000, $"throttler: {threads} threads did not finish their throttled calls");
        Assert(errors.Count == 0, "throttler: a throttled call failed on a thread: " + (errors.Count > 0 ? errors[0].ToString() : ""));
        Assert(grants.Count == threads * perThread, $"throttler: expected {threads * perThread} grants, got {grants.Count}");
        grants.Sort();
        return grants;
    }

    private static async Task testThrottlerLeakyBucketRateAcrossThreads()
    {
        const int interval = 25;
        var watch = Stopwatch.StartNew();
        var throttler = new Throttler(Dict("refillRate", 1.0 / interval, "cost", 1.0, "capacity", 1.0, "delay", 0.001));
        var grants = await throttlerTestRunOnThreads(8, 5, async () => await (await throttler.throttle(null)), watch);
        var expected = (grants.Count - 1) * interval;
        var elapsed = grants[grants.Count - 1];
        Assert(elapsed >= expected * 0.9 && elapsed <= expected * 2.5, $"throttler: leaky bucket took {elapsed} ms for {grants.Count} requests, expected about {expected}");
        for (var k = 0; k < grants.Count; k++)
            Assert(grants[k] >= k * interval * 0.9 - 5, $"throttler: leaky bucket grant {k} came at {grants[k]} ms, before {k} refills");
    }

    private static async Task testThrottlerRollingWindowRateAcrossThreads()
    {
        const int windowSize = 300, maxWeight = 5;
        var throttler = new Throttler(Dict("algorithm", "rollingWindow", "windowSize", (double)windowSize, "rateLimit", (double)windowSize / maxWeight, "cost", 1.0));
        var grants = await throttlerTestRunOnThreads(5, 3, async () => await (await throttler.throttle(null)));
        var elapsed = grants[grants.Count - 1];
        Assert(elapsed >= 2 * windowSize * 0.9 && elapsed <= 2 * windowSize * 2.5, $"throttler: rolling window took {elapsed} ms for 15 requests from 5 threads");
        for (var k = 0; k < grants.Count; k++)
        {
            var opens = (k / maxWeight) * windowSize;
            Assert(grants[k] >= opens * 0.9 - 5, $"throttler: rolling window grant {k} came at {grants[k]} ms, before window opened at {opens}");
        }
    }

    private static async Task testThrottlerRateThroughExchangeAcrossThreads()
    {
        var exchange = MakeMockOkxExchange();
        await exchange.loadMarkets();
        var single = Stopwatch.StartNew();
        await exchange.FetchTicker("BTC/USDT"); await exchange.FetchTicker("BTC/USDT"); await exchange.FetchTicker("BTC/USDT");
        var spacing = single.ElapsedMilliseconds / 2.0;
        Assert(spacing >= 20, $"throttler: sequential fetchTicker calls were not rate limited, spacing {spacing} ms");
        var grants = await throttlerTestRunOnThreads(6, 4, async () =>
        {
            var ticker = await exchange.FetchTicker("BTC/USDT");
            Assert(ticker.last == 73384.8, "throttler: ticker last mismatch on a thread: " + ticker.last);
        });
        var expected = (grants.Count - 1) * spacing;
        var elapsed = grants[grants.Count - 1];
        Assert(elapsed >= expected * 0.7 && elapsed <= expected * 2.5, $"throttler: 24 fetchTicker calls took {elapsed} ms, expected about {expected}");
        await exchange.Close();
    }
}
