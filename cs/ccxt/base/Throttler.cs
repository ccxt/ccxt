using System.Collections.Concurrent;
using System.Globalization;

namespace ccxt;

using dict = Dictionary<string, object>;

public class ThrottlerConfig
{
    public double RefillRate { get; set; } = 1.0;
    public double Delay { get; set; } = 0.001;
    public double Cost { get; set; } = 1.0;
    public double Tokens { get; set; } = 0.0;
    public int MaxLimiterRequests { get; set; } = 2000;
    public double Capacity { get; set; } = 1.0;
    public string Algorithm { get; set; } = "leakyBucket";
    public double RateLimit { get; set; } = 0.0;
    public double WindowSize { get; set; } = 60000.0;
    public double MaxWeight { get; set; }
}

public class Throttler
{
    private ThrottlerConfig config = new ThrottlerConfig();

    //  Callers post a request and await its completion; one drain loop at a time (the
    //  owner) grants requests in arrival order and is the only reader or writer of the
    //  tokens and the timestamps. The owner is started by the first request that finds
    //  none running and ends when the queue is empty, so an idle throttler holds no
    //  thread and nothing keeps an unused instance alive.
    private readonly ConcurrentQueue<ThrottleRequest> arrivals = new ConcurrentQueue<ThrottleRequest>();

    //  1 while an owner is draining, 0 otherwise; only changed through Interlocked
    private int running = 0;

    //  rate-limit state, kept on the instance so it outlives each owner
    private double tokens;
    private long lastTimestamp;
    private readonly List<(long timestamp, double cost)> timestamps = new List<(long timestamp, double cost)>();

    private sealed class ThrottleRequest
    {
        public double cost;
        public readonly TaskCompletionSource<bool> completion = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    public Throttler(Dictionary<string, object> configInput)
    {
        // Convert the dictionary input to our typed config
        if (configInput != null)
        {
            config.RefillRate = configInput.TryGetValue("refillRate", out var refillRate) ? Convert.ToDouble(refillRate) : config.RefillRate;       // leaky bucket refill rate in tokens per second
            config.Delay = configInput.TryGetValue("delay", out var delay) ? Convert.ToDouble(delay) : config.Delay;                                // leaky bucket seconds before checking the queue after waiting
            config.Cost = configInput.TryGetValue("cost", out var cost) ? Convert.ToDouble(cost) : config.Cost;                                     // leaky bucket and rolling window
            config.Tokens = configInput.TryGetValue("tokens", out var tokens) ? Convert.ToDouble(tokens) : config.Tokens;                           // leaky bucket
            config.Capacity = configInput.TryGetValue("capacity", out var capacity) ? Convert.ToDouble(capacity) : config.Capacity;                 // leaky bucket
            config.Algorithm = configInput.TryGetValue("algorithm", out var algorithm) ? Convert.ToString(algorithm) : config.Algorithm;
            config.RateLimit = configInput.TryGetValue("rateLimit", out var rateLimit) ? Convert.ToDouble(rateLimit) : config.RateLimit;
            config.WindowSize = configInput.TryGetValue("windowSize", out var windowSize) ? Convert.ToDouble(windowSize) : config.WindowSize;       // rolling window size in milliseconds
            if (this.config.Algorithm != "leakyBucket"){
                this.config.MaxWeight = this.config.WindowSize / this.config.RateLimit;
            }
        }
        this.tokens = this.config.Tokens;
        this.lastTimestamp = milliseconds();
    }

    /// <summary>
    /// Gives the owner the request at the head of the queue, or ends its ownership when
    /// the queue is empty. Returns false when the calling loop must stop.
    /// </summary>
    private bool nextRequest(out ThrottleRequest first)
    {
        while (true)
        {
            if (this.arrivals.TryPeek(out first))
            {
                return true;
            }
            //  Interlocked, not Volatile.Write: the release must be visible to callers before
            //  the queue is read again below. A plain store can still sit in the CPU's store
            //  buffer (x86/x64) while that read runs, and a caller posting in between would
            //  see an owner, start none, and have its request stranded.
            Interlocked.Exchange(ref this.running, 0);
            //  a request posted after the peek above and before the release saw an owner
            //  and started none, so look again; whoever wins the flag drains it
            if (this.arrivals.IsEmpty || Interlocked.CompareExchange(ref this.running, 1, 0) != 0)
            {
                return false;
            }
        }
    }

    private void grant(ThrottleRequest request)
    {
        ThrottleRequest granted;
        this.arrivals.TryDequeue(out granted);
        request.completion.TrySetResult(true);
    }

    private async Task leakyBucketLoop()
    {
        ThrottleRequest first;
        while (this.nextRequest(out first))
        {
            if (this.tokens >= 0)
            {
                this.tokens = this.tokens - first.cost;
                this.grant(first);
            }
            else
            {
                await Task.Delay((int)(this.config.Delay * 1000)).ConfigureAwait(false);
                var current = milliseconds();
                var elapsed = current - this.lastTimestamp;
                this.lastTimestamp = current;
                this.tokens = Math.Min(this.tokens + ((double)this.config.RefillRate * elapsed), (double)this.config.Capacity);
            }
        }
    }

    private async Task rollingWindowLoop()
    {
        ThrottleRequest first;
        while (this.nextRequest(out first))
        {
            var cost = first.cost;
            var now = milliseconds();
            var windowSize = this.config.WindowSize;
            this.timestamps.RemoveAll(t => now - t.timestamp >= windowSize);
            var totalCost = this.timestamps.Sum(t => t.cost);
            if (totalCost + cost <= this.config.MaxWeight)
            {
                this.timestamps.Add((now, cost));
                this.grant(first);
            }
            else if (this.timestamps.Count == 0)
            {
                //  a single cost above the whole window can never fit: grant it rather
                //  than leave the owner and every caller behind it waiting forever
                this.grant(first);
            }
            else
            {
                var earliest = this.timestamps[0].timestamp;
                var waitTime = (earliest + windowSize) - now;
                if (waitTime > 0)
                {
                    await Task.Delay((int)waitTime).ConfigureAwait(false);
                }
            }
        }
    }

    private Task loop()
    {
        if (this.config.Algorithm == "leakyBucket")
        {
            return this.leakyBucketLoop();
        }
        return this.rollingWindowLoop();
    }

    /// <summary>
    /// Queues one request, starts an owner if none is running, and returns the task that
    /// completes when the slot is granted.
    /// </summary>
    public Task<Task> throttle(object cost2)
    {
        var cost = (cost2 != null) ? Convert.ToDouble(cost2) : Convert.ToDouble(this.config.Cost);
        var request = new ThrottleRequest { cost = cost };
        this.arrivals.Enqueue(request);
        if (Interlocked.CompareExchange(ref this.running, 1, 0) == 0)
        {
            Task.Run(this.loop);
        }
        return Task.FromResult<Task>(request.completion.Task);
    }


    // move this elsewhere later
    private Dictionary<string, object> extend(object aa, object bb)
    {

        var a = (dict)aa;
        var b = (dict)bb;
        var keys = new List<string>(b.Keys);
        foreach (string key in keys)
        {
            a[(string)key] = b[key];
        }
        return a;
    }

    public long milliseconds()
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;
        long unixTimeMilliseconds = now.ToUnixTimeMilliseconds();
        return unixTimeMilliseconds;
    }

}
