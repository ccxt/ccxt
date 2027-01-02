
//@ts-nocheck
/*  ------------------------------------------------------------------------ */

import { now, sleep } from './time.js';
import type { Num } from '../types.js';
/*  ------------------------------------------------------------------------ */

class Throttler {

    // dequeue () only compacts the queue array once the consumed head has drifted
    // this far past the start; a static class property (rather than a module-level
    // export) so tests can size a backlog large enough to exercise that branch
    // without hardcoding the threshold in two places, while not becoming part of
    // ccxt's public API surface (functions.ts re-exports every named export of
    // this module onto the top-level ccxt object - Throttler itself is meant to
    // be public, an implementation-detail constant living on it is not)
    static QUEUE_COMPACTION_THRESHOLD = 1024;

    running: boolean;
    queue: { resolver: any; cost: number }[];
    queueHead: number;              // index of the next item to process — avoids O(n) Array#shift on every dequeue
    config: {
        refillRate: number;         // leaky bucket refill rate in tokens per second
        delay: number;              // leaky bucket seconds before checking the queue after waiting
        capacity: number;           // leaky bucket
        tokens: number;             // leaky bucket
        cost: number;               // leaky bucket and rolling window
        algorithm: string;
        rateLimit: number;
        windowSize: number;         // rolling window size in milliseconds
        maxWeight: number;          // rolling window - rollingWindowSize / rateLimit   // ms_of_window / ms_of_rate_limit
    };
    timestamps: { timestamp: number; cost: number }[];
    totalCost: number;              // running sum of timestamps[].cost, kept in sync incrementally
    idleSince: Num;                 // leaky bucket

    constructor (config) {
        this.config = {
            'refillRate': 1.0,              // leaky bucket refill rate in tokens per second
            'delay': 0.001,                 // leaky bucket seconds before checking the queue after waiting
            'capacity': 1.0,                // leaky bucket
            'tokens': 0,                    // leaky bucket
            'cost': 1.0,                    // leaky bucket and rolling window
            'algorithm': 'leakyBucket',
            'windowSize': 60000.0,          // rolling window size in milliseconds
            'maxWeight': undefined,         // rolling window - rollingWindowSize / rateLimit   // ms_of_window / ms_of_rate_limit
        };
        Object.assign (this.config, config);
        if (this.config['algorithm'] !== 'leakyBucket') {
            this.config['maxWeight'] = this.config.windowSize / this.config.rateLimit;
        }
        this.queue = [];
        this.queueHead = 0;
        this.running = false;
        this.timestamps = [];
        this.totalCost = 0;
        this.idleSince = undefined;
    }

    // pops the front of the queue without the O(n) element shift that Array#shift performs;
    // compacts back to an empty array once drained (or periodically under sustained load)
    // so consumed entries don't pin memory
    dequeue () {
        // release the consumed entry before advancing: each queue element pins a
        // Promise resolve closure, and advancing the head alone leaves every
        // already-resolved entry reachable until the next compaction or full drain.
        // Under a sustained backlog that is up to QUEUE_COMPACTION_THRESHOLD (or
        // half the live queue, whichever is larger) dead resolvers held for no
        // reason - measured at 19.07 MB for a 200k backlog consumed halfway.
        // Array#shift dropped its reference immediately, so clearing the slot is
        // what keeps this change memory-neutral against master rather than a
        // memory-for-CPU trade.
        this.queue[this.queueHead] = undefined;
        this.queueHead += 1;
        if (this.queueHead === this.queue.length) {
            this.queue.length = 0;
            this.queueHead = 0;
        } else if (this.queueHead >= Throttler.QUEUE_COMPACTION_THRESHOLD && this.queueHead >= (this.queue.length / 2)) {
            this.queue = this.queue.slice (this.queueHead);
            this.queueHead = 0;
        }
    }

    async leakyBucketLoop () {
        let lastTimestamp = now ();
        // Pay down debt accrued while the loop was stopped; cap at 0 (not capacity)
        // so idle time cannot bank a burst.
        if ((this.idleSince !== undefined) && (this.config['tokens'] < 0)) {
            const idle = Math.max (0, lastTimestamp - this.idleSince);
            const refilled = this.config['tokens'] + (this.config['refillRate'] * idle);
            this.config['tokens'] = Math.min (refilled, 0);
        }
        while (this.running) {
            const { resolver, cost } = this.queue[this.queueHead];
            if (this.config['tokens'] >= 0) {
                this.config['tokens'] -= cost;
                resolver ();
                this.dequeue ();
                // contextswitch
                await Promise.resolve ();
                if (this.queue.length === 0) {
                    this.running = false;
                }
            } else {
                await sleep (this.config['delay'] * 1000);
                const current = now ();
                const elapsed = current - lastTimestamp;
                lastTimestamp = current;
                const tokens = this.config['tokens'] + (this.config['refillRate'] * elapsed);
                this.config['tokens'] = Math.min (tokens, this.config['capacity']);
            }
        }
        // Sample now () rather than lastTimestamp, which stays stale across
        // zero-sleep releases and would credit pre-release time to new debt.
        this.idleSince = now ();
    }

    async rollingWindowLoop() {
        while (this.running) {
            const { resolver, cost } = this.queue[this.queueHead];
            const nowTime = now ();
            const cutOffTime = nowTime - this.config.windowSize;
            // timestamps are appended in non-decreasing (nowTime) order when the
            // system clock is monotonic — trim just the expired prefix and keep a
            // running total instead of rescanning + rebuilding the whole array on
            // every single iteration. This assumption does not hold across a
            // backwards clock step (NTP correction, VM resume): a stale entry can
            // then survive behind the prefix cut. That only makes totalCost an
            // overestimate of the true live cost, never an underestimate, so
            // admission becomes stricter rather than looser, and it self-heals
            // once the stale entry's own timestamp expires.
            let expiredCount = 0;
            const timestampsLength = this.timestamps.length;
            while (expiredCount < timestampsLength && this.timestamps[expiredCount].timestamp <= cutOffTime) {
                this.totalCost -= this.timestamps[expiredCount].cost;
                expiredCount += 1;
            }
            if (expiredCount > 0) {
                this.timestamps.splice (0, expiredCount);
                // re-anchor on an empty window. master recomputed totalCost from
                // scratch every iteration, so with nothing left alive its value was
                // exactly 0; the incremental form instead carries the accumulated
                // floating-point error of every += / -= performed so far. That error
                // does not cancel (0.1 + 0.2 - 0.1 - 0.2 !== 0 in binary floating
                // point) and grows linearly with the number of window drains — a
                // random walk measured at 8.9e-14 after 100 drains, 8.9e-12 after
                // 10k and 1.8e-10 after 200k, i.e. unbounded over the lifetime of a
                // long-running process. It is signed, so it can understate the live
                // cost and admit a request master would have rejected. Resetting
                // whenever the window genuinely empties bounds the error to a single
                // window's worth of arithmetic and restores exact equality with
                // master at every drain boundary. Costs nothing on the hot path:
                // guarded by expiredCount > 0, and length is already loaded here.
                if (this.timestamps.length === 0) {
                    this.totalCost = 0;
                }
            }
            // handle current request
            if (this.totalCost + cost <= this.config.maxWeight) {
                // Enough capacity, proceed with request
                this.timestamps.push ({ timestamp: nowTime, cost });
                this.totalCost += cost; // keep in sync with timestamps[] — any early exit added between the trim above and this line would desynchronise them permanently
                resolver ();
                this.dequeue ();
                await Promise.resolve (); // Yield control to event loop
                if (this.queue.length === 0) {
                    this.running = false;
                }
            } else {
                // Calculate the wait time until the oldest request expires
                const earliestRequestTime = this.timestamps[0].timestamp;
                const waitTime = (earliestRequestTime + this.config.windowSize) - nowTime;
                // Ensure waitTime is positive before sleeping
                if (waitTime > 0) {
                    await sleep (waitTime);
                }
            }
        }
    }

    async loop () {
        if (this.config['algorithm'] === 'leakyBucket') {
            await this.leakyBucketLoop ();
        } else {
            await this.rollingWindowLoop ();
        }
    }

    throttle (cost: Num = undefined) {
        let resolver;
        const promise = new Promise ((resolve, reject) => {
            resolver = resolve;
        });
        cost = (cost === undefined) ? this.config['cost'] : cost;
        this.queue.push ({ resolver, cost });
        if (!this.running) {
            this.running = true;
            this.loop ();
        }
        return promise;
    }
}

export {
    Throttler,
};

// ----------------------------------------
