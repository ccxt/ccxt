using System.Diagnostics;
using ccxt;

namespace Tests;

public partial class BaseTest
{
    //  offline regression tests for https://github.com/ccxt/ccxt/issues/31429: an idle
    //  throttler must hold no thread, and stopping/restarting its drain loop must neither
    //  lose a request nor forget the rate-limit state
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
        var process = Process.GetCurrentProcess();
        process.Refresh();
        return process.Threads.Count;
    }

    private static async Task throttlerTestWithin(Task task, int timeoutMs, string message)
    {
        var finished = await Task.WhenAny(task, Task.Delay(timeoutMs));
        Assert(finished == task, message);
        await task;
    }

    private static async Task testThrottlerHoldsNoThreadWhileIdle()
    {
        var instances = 200;
        var allowedGrowth = 50;
        var before = throttlerTestThreadCount();
        var throttlers = new List<Throttler>();
        for (var i = 0; i < instances; i++)
        {
            var throttler = new Throttler(new Dictionary<string, object>());
            throttlers.Add(throttler);
            await throttlerTestWithin(await throttler.throttle(0), 10000, "throttler: a request to a new throttler was never granted");
        }
        //  exchange instances build their throttler in the constructor, used or not
        for (var i = 0; i < 20; i++)
        {
            var exchange = new ccxt.pro.binance(new Dictionary<string, object>());
            await exchange.Close();
        }
        var after = throttlerTestThreadCount();
        var deadline = DateTime.UtcNow.AddSeconds(5);
        while (after - before >= allowedGrowth && DateTime.UtcNow < deadline)
        {
            await Task.Delay(100);
            after = throttlerTestThreadCount();
        }
        Assert(after - before < allowedGrowth, "throttler: " + instances + " idle throttlers grew the process from " + before + " to " + after + " threads");
        GC.KeepAlive(throttlers);
    }

    private static async Task testThrottlerRestartLosesNoRequest()
    {
        var throttler = new Throttler(new Dictionary<string, object>());
        //  one request at a time: the loop goes idle and restarts on every call
        for (var i = 0; i < 2000; i++)
        {
            await throttlerTestWithin(await throttler.throttle(0), 10000, "throttler: sequential request " + i + " was never granted");
        }
        //  callers racing the loop's idle exit
        var workers = Enumerable.Range(0, 8).Select(worker => Task.Run(async () =>
        {
            for (var i = 0; i < 2000; i++)
            {
                await (await throttler.throttle(0));
                if (i % 50 == 0)
                {
                    await Task.Yield();
                }
            }
        })).ToArray();
        await throttlerTestWithin(Task.WhenAll(workers), 30000, "throttler: a request posted while the loop was going idle was never granted");
        //  a burst posted at once is granted completely
        var burst = new List<Task>();
        for (var i = 0; i < 1000; i++)
        {
            burst.Add(await throttler.throttle(0));
        }
        await throttlerTestWithin(Task.WhenAll(burst), 30000, "throttler: a burst of requests was not fully granted");
    }

    //  the lost wake-up: a request posted between the loop finding its queue empty and the
    //  loop giving up ownership starts no new loop, so the loop must look at the queue again.
    //  Nothing else is ever posted to these throttlers, so a request stranded that way is
    //  never granted. Each trial posts its second request around the moment the loop goes idle.
    private static async Task testThrottlerIdleExitLosesNoRequest()
    {
        var workers = 4;
        var trials = 100000;
        var batches = await Task.WhenAll(Enumerable.Range(0, workers).Select(worker => Task.Run(async () =>
        {
            var posted = new List<Task>(trials * 2);
            for (var i = 0; i < trials; i++)
            {
                var throttler = new Throttler(new Dictionary<string, object>());
                var first = await throttler.throttle(0);
                Thread.SpinWait((i * 7 + worker * 13) % 400);
                var second = await throttler.throttle(0);
                posted.Add(first);
                posted.Add(second);
            }
            return posted;
        })));
        var granted = batches.SelectMany(batch => batch).ToList();
        var all = Task.WhenAll(granted);
        var finished = await Task.WhenAny(all, Task.Delay(10000));
        var stranded = granted.Count(task => !task.IsCompleted);
        Assert(finished == all, "throttler: " + stranded + " of " + granted.Count + " requests posted while the loop was going idle were never granted");
    }

    private static async Task testThrottlerLeakyBucketStateSurvivesRestart()
    {
        //  one token every 50 ms: five requests awaited one by one need four refills
        var throttler = new Throttler(new Dictionary<string, object>() {
            { "refillRate", 1.0 / 50.0 },
            { "cost", 1.0 },
            { "capacity", 1.0 },
            { "delay", 0.001 },
        });
        var watch = Stopwatch.StartNew();
        for (var i = 0; i < 5; i++)
        {
            await throttlerTestWithin(await throttler.throttle(null), 10000, "throttler: leaky bucket request " + i + " was never granted");
        }
        var elapsed = watch.ElapsedMilliseconds;
        Assert(elapsed >= 150, "throttler: leaky bucket forgot its tokens across a restart, 5 requests took " + elapsed + " ms");
    }

    private static async Task testThrottlerRollingWindowStateSurvivesRestart()
    {
        //  weight 2 per 300 ms window: the third request waits for the window to move
        var throttler = new Throttler(new Dictionary<string, object>() {
            { "algorithm", "rollingWindow" },
            { "windowSize", 300.0 },
            { "rateLimit", 150.0 },
            { "cost", 1.0 },
        });
        var watch = Stopwatch.StartNew();
        for (var i = 0; i < 3; i++)
        {
            await throttlerTestWithin(await throttler.throttle(null), 10000, "throttler: rolling window request " + i + " was never granted");
        }
        var elapsed = watch.ElapsedMilliseconds;
        Assert(elapsed >= 200, "throttler: rolling window forgot its timestamps across a restart, 3 requests took " + elapsed + " ms");
    }

    //  runs `perThread` throttled calls on each of `threads` dedicated OS threads, all released
    //  together, and returns when each grant was observed (ms on `watch`, which is started
    //  at the release unless the caller already started it)
    private static async Task<List<long>> throttlerTestRunOnThreads(int threads, int perThread, Func<Task> throttledCall, Stopwatch watch = null)
    {
        watch = watch ?? new Stopwatch();
        var grants = new List<long>();
        var errors = new List<Exception>();
        var start = new ManualResetEventSlim(false);
        var done = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var remaining = threads;
        for (var t = 0; t < threads; t++)
        {
            var thread = new Thread(() =>
            {
                try
                {
                    start.Wait();
                    for (var i = 0; i < perThread; i++)
                    {
                        throttledCall().GetAwaiter().GetResult();
                        lock (grants)
                        {
                            grants.Add(watch.ElapsedMilliseconds);
                        }
                    }
                }
                catch (Exception e)
                {
                    lock (errors)
                    {
                        errors.Add(e);
                    }
                }
                finally
                {
                    if (Interlocked.Decrement(ref remaining) == 0)
                    {
                        done.TrySetResult(true);
                    }
                }
            });
            thread.IsBackground = true;
            thread.Start();
        }
        watch.Start();
        start.Set();
        await throttlerTestWithin(done.Task, 60000, "throttler: " + threads + " threads did not finish their throttled calls");
        Assert(errors.Count == 0, "throttler: a throttled call failed on a thread: " + ((errors.Count > 0) ? errors[0].ToString() : ""));
        Assert(grants.Count == threads * perThread, "throttler: expected " + (threads * perThread) + " grants, got " + grants.Count);
        grants.Sort();
        return grants;
    }

    private static async Task testThrottlerLeakyBucketRateAcrossThreads()
    {
        //  one token every 25 ms, 8 threads x 5 requests: the 40 grants need 39 refills
        var interval = 25;
        //  the bucket refills from the moment it is built, so the clock starts there: the time
        //  spent creating the threads is credit the bucket is right to hand out
        var watch = Stopwatch.StartNew();
        var throttler = new Throttler(new Dictionary<string, object>() {
            { "refillRate", 1.0 / interval },
            { "cost", 1.0 },
            { "capacity", 1.0 },
            { "delay", 0.001 },
        });
        var grants = await throttlerTestRunOnThreads(8, 5, async () => await (await throttler.throttle(null)), watch);
        var expected = (grants.Count - 1) * interval;
        var elapsed = grants[grants.Count - 1];
        Assert(elapsed >= expected * 0.9, "throttler: leaky bucket let " + grants.Count + " requests from 8 threads through in " + elapsed + " ms, expected about " + expected);
        Assert(elapsed <= expected * 2.5, "throttler: leaky bucket took " + elapsed + " ms for " + grants.Count + " requests from 8 threads, expected about " + expected);
        //  no burst at any point: counted from construction, the k-th grant cannot come before k refills
        for (var k = 0; k < grants.Count; k++)
        {
            Assert(grants[k] >= k * interval * 0.9 - 5, "throttler: leaky bucket grant " + k + " came at " + grants[k] + " ms, before " + k + " refills");
        }
    }

    private static async Task testThrottlerRollingWindowRateAcrossThreads()
    {
        //  weight 5 per 300 ms window, 5 threads x 3 requests: 15 grants span three windows
        var windowSize = 300;
        var maxWeight = 5;
        var throttler = new Throttler(new Dictionary<string, object>() {
            { "algorithm", "rollingWindow" },
            { "windowSize", (double)windowSize },
            { "rateLimit", (double)windowSize / maxWeight },
            { "cost", 1.0 },
        });
        var grants = await throttlerTestRunOnThreads(5, 3, async () => await (await throttler.throttle(null)));
        var elapsed = grants[grants.Count - 1];
        Assert(elapsed >= 2 * windowSize * 0.9, "throttler: rolling window let 15 requests from 5 threads through in " + elapsed + " ms");
        Assert(elapsed <= 2 * windowSize * 2.5, "throttler: rolling window took " + elapsed + " ms for 15 requests from 5 threads");
        //  the k-th grant belongs to window k / maxWeight and cannot come before it opens
        for (var k = 0; k < grants.Count; k++)
        {
            var opens = (k / maxWeight) * windowSize;
            Assert(grants[k] >= opens * 0.9 - 5, "throttler: rolling window grant " + k + " came at " + grants[k] + " ms, before its window opened at " + opens);
        }
    }

    private static async Task testThrottlerRateThroughExchangeAcrossThreads()
    {
        //  the whole request path with a mocked fetch: 6 threads x 4 fetchTicker calls on one
        //  instance are spaced by the exchange's own rate limit
        var fixtures = testMainClass.ROOT_DIR + "ts/src/test/static/";
        var exchange = new ccxt.pro.okx(new Dictionary<string, object>() {
            { "markets", testMainClass.ioFileRead(fixtures + "markets/okx.json") },
            { "currencies", testMainClass.ioFileRead(fixtures + "currencies/okx.json") },
        });
        exchange.fetchResponse = new Dictionary<string, object>() {
            { "code", "0" },
            { "msg", "" },
            { "data", new List<object>() {
                new Dictionary<string, object>() {
                    { "instType", "SPOT" },
                    { "instId", "BTC-USDT" },
                    { "last", "73384.8" },
                    { "askPx", "73384.8" },
                    { "bidPx", "73384.7" },
                    { "ts", "1710328243709" },
                },
            } },
        };
        await exchange.loadMarkets();
        //  measure one spacing first, so the assertion follows okx's configured limit and cost
        var single = Stopwatch.StartNew();
        await exchange.FetchTicker("BTC/USDT");
        await exchange.FetchTicker("BTC/USDT");
        await exchange.FetchTicker("BTC/USDT");
        var spacing = single.ElapsedMilliseconds / 2.0;
        Assert(spacing >= 20, "throttler: sequential fetchTicker calls were not rate limited, spacing " + spacing + " ms");
        var grants = await throttlerTestRunOnThreads(6, 4, async () =>
        {
            var ticker = await exchange.FetchTicker("BTC/USDT");
            Assert(ticker.last == 73384.8, "throttler: ticker last mismatch on a thread: " + ticker.last);
        });
        var expected = (grants.Count - 1) * spacing;
        var elapsed = grants[grants.Count - 1];
        Assert(elapsed >= expected * 0.7, "throttler: 24 fetchTicker calls from 6 threads took " + elapsed + " ms, expected about " + expected);
        Assert(elapsed <= expected * 2.5, "throttler: 24 fetchTicker calls from 6 threads took " + elapsed + " ms, expected about " + expected);
        await exchange.Close();
    }
}
