import assert from 'assert';
import { Throttler } from '../../../base/functions/throttle.js';
import { sleep } from '../../../base/functions/time.js';
import type { Dict } from '../../../base/types.js';

async function testThrottle () {
    const delta = 10;
    const testCases: Dict[] = [
        { 'tokens': 0, 'refillRate': 1 / 50, 'cost': 1, 'runs': 100 }, { 'tokens': 20, 'refillRate': 1 / 50, 'cost': 1, 'runs': 100 },
        { 'tokens': 40, 'refillRate': 1 / 50, 'cost': 1, 'runs': 100 }, { 'tokens': 0, 'refillRate': 1 / 20, 'cost': 1, 'runs': 100 },
        { 'tokens': 100, 'refillRate': 1 / 20, 'cost': 5, 'runs': 50 }, { 'tokens': 0, 'refillRate': 1 / 40, 'cost': 2, 'runs': 50 },
        { 'tokens': 1, 'refillRate': 1 / 100, 'cost': 1, 'runs': 10 }, { 'tokens': 5, 'refillRate': 1 / 100, 'cost': 1, 'runs': 10 },
        { 'tokens': 0, 'refillRate': 1 / 500, 'cost': 1, 'runs': 10 }, { 'tokens': 0, 'refillRate': 1 / 10, 'cost': 1, 'runs': 500 },
    ];
    let number = 0;
    for (const test of testCases) {
        test['number'] = number++;
        const remaining = test['runs'] - (test['tokens'] / test['cost']) - 1;
        test['expected'] = remaining * test['cost'] / test['refillRate'];
    }
    async function runner (test: Dict) {
        const throttler = new Throttler ({ 'refillRate': test['refillRate'], 'tokens': test['tokens'] });
        const start = performance.now ();
        for (let i = 0; i < test['runs']; i++) {
            await throttler.throttle (test['cost']);
        }
        const elapsed = performance.now () - start;
        const result = Math.abs (elapsed - test['expected']) < delta;
        console.log (`case ${test['number']} ${result ? 'suceeded' : 'failed'} in ${elapsed}ms expected ${test['expected']}ms`);
    }
    await Promise.all (testCases.map ((test) => runner (test)));
    await testThrottleQueueCompaction ();
    await testThrottleRollingWindowInvariant ();
    return testThrottleRollingWindowDrainExactness ();
}

async function testThrottleQueueCompaction () {
    const total = Throttler.QUEUE_COMPACTION_THRESHOLD * 3;
    const throttler = new Throttler ({ 'tokens': total + 10, 'cost': 1 });
    const order: number[] = [];
    const promises: Promise<void>[] = [];
    for (let i = 0; i < total; i++) {
        promises.push (throttler.throttle (1).then (() => { order.push (i); }));
    }
    await Promise.all (promises);
    assert (order.length === total, `testThrottleQueueCompaction: expected ${total} resolutions, got ${order.length}`);
    for (let i = 0; i < total; i++) {
        assert (order[i] === i, `testThrottleQueueCompaction: resolution order broken at index ${i}, got ${order[i]}`);
    }
    assert (throttler.queueHead === 0 && throttler.queue.length === 0, `testThrottleQueueCompaction: queue did not fully drain (queueHead=${throttler.queueHead}, queue.length=${throttler.queue.length})`);
    console.log (`testThrottleQueueCompaction succeeded for ${total} queued items`);
}

async function testThrottleRollingWindowInvariant () {
    const throttler = new Throttler ({ 'algorithm': 'rollingWindow', 'windowSize': 1000, 'rateLimit': 10, 'cost': 1 });
    const promises: Promise<void>[] = [];
    for (let i = 0; i < 50; i++) {
        promises.push (throttler.throttle (1).then (() => {
            const sum = throttler.timestamps.reduce ((acc, t) => acc + t.cost, 0);
            assert (Math.abs (throttler.totalCost - sum) < 1e-9, `testThrottleRollingWindowInvariant: totalCost (${throttler.totalCost}) desynced from timestamps[] (${sum}) after resolution ${i}`);
        }));
    }
    await Promise.all (promises);
    console.log ('testThrottleRollingWindowInvariant succeeded');
}

async function testThrottleRollingWindowDrainExactness () {
    const windowSize = 20;
    const throttler = new Throttler ({ 'algorithm': 'rollingWindow', 'windowSize': windowSize, 'rateLimit': 0.02, 'cost': 1 });
    const costs = [ 0.1, 0.2, 0.3, 0.7, 0.01, 0.07, 0.123456789, 0.9999999 ];
    const cycles = 12;
    for (let cycle = 0; cycle < cycles; cycle++) {
        for (let i = 0; i < costs.length; i++) {
            await throttler.throttle (costs[i]);
        }
        await sleep (windowSize * 2);
        await throttler.throttle (0.000001);
        const exactSum = throttler.timestamps.reduce ((acc, t) => acc + t.cost, 0);
        assert (throttler.totalCost === exactSum, `testThrottleRollingWindowDrainExactness: totalCost (${throttler.totalCost}) is not exactly sum(timestamps[].cost) (${exactSum}) after drain cycle ${cycle}, residual ${throttler.totalCost - exactSum} - the empty-window reset in rollingWindowLoop () is missing`);
    }
    console.log (`testThrottleRollingWindowDrainExactness succeeded over ${cycles} drain cycles`);
}

export default testThrottle;
