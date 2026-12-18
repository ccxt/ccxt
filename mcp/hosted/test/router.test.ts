import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RouterGuard, type RouterGuardOptions } from '../src/guard/router.js';
import { createRouterGuard } from '../src/runtime.js';
import { loadConfig } from '../src/config.js';
import { runInCallScope, type CallScope } from '../src/scope.js';
import { ToolError } from '../../ts/errors.js';
import { routerErrorEnvelope } from '../../ts/tools/route.js';

// fetch_route's guard: every hosted call reaches the order router from one machine, so one
// user must not be able to spend the router's per-IP budget for everyone

class RateLimitExceeded extends Error {}

function fakeRouter (answer: (from: string, to: string, params: any) => Promise<any> = async (from, to, params) => ({ from, to, params, 'fillRatio': 1 })) {
    const calls: any[] = [];
    return {
        calls,
        'router': { 'fetchRoute': async (from: string, to: string, params: any) => { calls.push ([ from, to, params ]); return answer (from, to, params); } },
    };
}

function clock (start = 1_000_000) {
    let now = start;
    return { 'now': () => now, 'advance': (ms: number) => { now += ms; } };
}

const OPTIONS: Omit<RouterGuardOptions, 'now'> = {
    'client': { 'perMinute': 12, 'burst': 2 },
    'host': { 'perMinute': 120, 'burst': 5 },
    'global': { 'perMinute': 240, 'burst': 4 },
    'maxConcurrent': 4,
    'cacheMs': 5000,
    'cacheMaxEntries': 100,
    'maxKeys': 1000,
};

function as<T> (clientKey: string, fn: () => Promise<T>, clientBudget: 'client' | 'host' = 'client'): Promise<T> {
    const scope: CallScope = { 'requestId': 'r', clientKey, clientBudget, 'deadlineAt': Date.now () + 20000, 'signal': new AbortController ().signal, 'upstreamCalls': 0, 'cache': new Set () };
    return runInCallScope (scope, fn);
}

async function refusal (promise: Promise<any>): Promise<ToolError> {
    try {
        await promise;
    } catch (error) {
        assert.ok (error instanceof ToolError, String (error));
        return error as ToolError;
    }
    assert.fail ('expected RATE_LIMITED');
}

test ('router guard: one user gets a small budget and RATE_LIMITED with retryAfterSeconds beyond it', async () => {
    const t = clock ();
    const { router, calls } = fakeRouter ();
    const guard = new RouterGuard (router, { ...OPTIONS, 'now': t.now });
    await as ('ip:1.1.1.1', () => guard.fetchRoute ('USDT', 'BTC', { 'amountOut': 1 }));
    await as ('ip:1.1.1.1', () => guard.fetchRoute ('USDT', 'ETH', { 'amountOut': 1 }));
    const error = await refusal (as ('ip:1.1.1.1', () => guard.fetchRoute ('USDT', 'SOL', { 'amountOut': 1 })));
    assert.equal (error.code, 'RATE_LIMITED');
    assert.ok ((error.retryAfterSeconds ?? 0) >= 1);
    assert.match (error.message, /12 route quotes a minute for one user/);
    assert.equal (calls.length, 2);
    // another user is unaffected
    await as ('ip:2.2.2.2', () => guard.fetchRoute ('USDT', 'SOL', { 'amountOut': 1 }));
    assert.equal (calls.length, 3);
    // the bucket refills: 12 a minute is one every 5 s
    t.advance (5000);
    await as ('ip:1.1.1.1', () => guard.fetchRoute ('USDT', 'SOL', { 'amountOut': 1 }));
    assert.equal (calls.length, 4);
});

test ('router guard: a host egress address gets the larger shared budget', async () => {
    const t = clock ();
    const { router, calls } = fakeRouter ();
    const guard = new RouterGuard (router, { ...OPTIONS, 'global': { 'perMinute': 6000, 'burst': 100 }, 'now': t.now });
    for (let i = 0; i < 5; i++) {
        await as ('ip:160.79.104.1', () => guard.fetchRoute ('USDT', 'C' + i, { 'amountOut': 1 }), 'host');
    }
    assert.equal (calls.length, 5);
    const error = await refusal (as ('ip:160.79.104.1', () => guard.fetchRoute ('USDT', 'X', { 'amountOut': 1 }), 'host'));
    assert.match (error.message, /this assistant's users together/);
});

test ('router guard: the server-wide budget caps every user together, and a refused user spends none of it', async () => {
    const t = clock ();
    const { router, calls } = fakeRouter ();
    const guard = new RouterGuard (router, { ...OPTIONS, 'client': { 'perMinute': 60, 'burst': 1 }, 'now': t.now });
    // user A spends its one token; its next calls are refused per user and leave the global budget alone
    await as ('ip:a', () => guard.fetchRoute ('USDT', 'BTC', { 'amountOut': 1 }));
    for (let i = 0; i < 5; i++) {
        await refusal (as ('ip:a', () => guard.fetchRoute ('USDT', 'A' + i, { 'amountOut': 1 })));
    }
    // three more users fill the global burst of 4; the fifth user is refused server-wide
    for (const user of [ 'ip:b', 'ip:c', 'ip:d' ]) {
        await as (user, () => guard.fetchRoute ('USDT', user, { 'amountOut': 1 }));
    }
    const error = await refusal (as ('ip:e', () => guard.fetchRoute ('USDT', 'E', { 'amountOut': 1 })));
    assert.match (error.message, /busy on this shared server/);
    assert.equal (calls.length, 4);
    assert.equal (guard.stats.refusedClient, 5);
    assert.equal (guard.stats.refusedGlobal, 1);
    // user e was refused server-wide, so it kept its own token: once the server's budget
    // refills (4 a second), its next call goes through
    t.advance (250);
    await as ('ip:e', () => guard.fetchRoute ('USDT', 'E', { 'amountOut': 1 }));
    assert.equal (calls.length, 5);
});

test ('router guard: identical requests are answered from the cache or coalesced, spending no budget', async () => {
    const t = clock ();
    let release: (value: any) => void = () => {};
    const { router, calls } = fakeRouter (() => new Promise ((resolve) => { release = resolve; }));
    const guard = new RouterGuard (router, { ...OPTIONS, 'client': { 'perMinute': 1, 'burst': 1 }, 'now': t.now });
    const first = as ('ip:a', () => guard.fetchRoute ('usdt', 'btc', { 'amountOut': 1, 'strategy': 'best_single' }));
    // same request in flight (different case, different key order): joins it, no budget needed
    const second = as ('ip:a', () => guard.fetchRoute ('USDT', 'BTC', { 'strategy': 'best_single', 'amountOut': 1 }));
    release ({ 'fillRatio': 1, 'route': 'x' });
    assert.deepEqual (await first, await second);
    // and within the cache window, again without budget
    t.advance (4000);
    assert.deepEqual (await as ('ip:a', () => guard.fetchRoute ('USDT', 'BTC', { 'amountOut': 1, 'strategy': 'best_single' })), { 'fillRatio': 1, 'route': 'x' });
    assert.equal (calls.length, 1);
    assert.equal (guard.stats.coalesced, 1);
    assert.equal (guard.stats.cacheHits, 1);
    // a different size is a different request
    await refusal (as ('ip:a', () => guard.fetchRoute ('USDT', 'BTC', { 'amountOut': 2, 'strategy': 'best_single' })));
});

test ('router guard: a cap on requests in flight', async () => {
    const t = clock ();
    const releases: ((value: any) => void)[] = [];
    const { router } = fakeRouter (() => new Promise ((resolve) => { releases.push (resolve); }));
    const guard = new RouterGuard (router, { ...OPTIONS, 'maxConcurrent': 2, 'now': t.now });
    const a = as ('ip:a', () => guard.fetchRoute ('USDT', 'A', { 'amountOut': 1 }));
    const b = as ('ip:b', () => guard.fetchRoute ('USDT', 'B', { 'amountOut': 1 }));
    const error = await refusal (as ('ip:c', () => guard.fetchRoute ('USDT', 'C', { 'amountOut': 1 })));
    assert.match (error.message, /already in progress/);
    releases.forEach ((resolve) => resolve ({}));
    await Promise.all ([ a, b ]);
    const c = as ('ip:c', () => guard.fetchRoute ('USDT', 'C', { 'amountOut': 1 }));
    releases[2] ({});
    await c;
});

test ('router guard: a 429 from the router pauses the whole server for as long as it asks', async () => {
    const t = clock ();
    let limited = true;
    const { router, calls } = fakeRouter (async () => {
        if (limited) {
            throw new RateLimitExceeded ('OrderRouter: rate limit exceeded (retry after 3s)');
        }
        return { 'fillRatio': 1 };
    });
    const guard = new RouterGuard (router, { ...OPTIONS, 'now': t.now });
    const first = await refusal (as ('ip:a', () => guard.fetchRoute ('USDT', 'A', { 'amountOut': 1 })));
    assert.equal (first.retryAfterSeconds, 3);
    // other users are held back without reaching the router
    const held = await refusal (as ('ip:b', () => guard.fetchRoute ('USDT', 'B', { 'amountOut': 1 })));
    assert.match (held.message, /asked this server to slow down/);
    assert.equal (calls.length, 1);
    limited = false;
    t.advance (3000);
    await as ('ip:b', () => guard.fetchRoute ('USDT', 'B', { 'amountOut': 1 }));
    assert.equal (calls.length, 2);
});

test ('router guard: other router errors pass through unchanged and are not cached', async () => {
    const t = clock ();
    let fail = true;
    const { router, calls } = fakeRouter (async () => {
        if (fail) {
            throw new Error ('OrderRouter: service unavailable');
        }
        return { 'fillRatio': 1 };
    });
    const guard = new RouterGuard (router, { ...OPTIONS, 'now': t.now });
    await assert.rejects (as ('ip:a', () => guard.fetchRoute ('USDT', 'A', { 'amountOut': 1 })), /service unavailable/);
    fail = false;
    await as ('ip:a', () => guard.fetchRoute ('USDT', 'A', { 'amountOut': 1 }));
    assert.equal (calls.length, 2);
});

test ('router guard: the tool reports a guard refusal as the guard wrote it', () => {
    const envelope: any = routerErrorEnvelope (new ToolError ('RATE_LIMITED', 'fetch_route allows 12 route quotes a minute for one user on this shared server', { 'retryable': true, 'retryAfterSeconds': 4, 'hint': 'wait 4s' }), 'fetch_route');
    assert.equal (envelope.error.code, 'RATE_LIMITED');
    assert.equal (envelope.error.retryAfterSeconds, 4);
    assert.equal (envelope.error.hint, 'wait 4s');
});

test ('router guard: built from the config with the OrderRouter client, absent without one', () => {
    const config = loadConfig ({ 'ROUTER_API_KEY': 'k', 'ROUTER_BASE_URL': 'http://127.0.0.1:8080' });
    assert.equal (config.router.globalPerMinute, 240);
    assert.equal (config.router.perMinute, 12);
    let seen: any;
    class OrderRouter {
        constructor (options: any) {
            seen = options;
        }
    }
    const guard = createRouterGuard (config, { OrderRouter, 'version': '9.9.9' });
    assert.ok (guard instanceof RouterGuard);
    assert.equal (seen.baseUrl, 'http://127.0.0.1:8080');
    assert.equal (seen.apiKey, 'k');
    assert.match (seen.userAgent, /ccxt-mcp\/.* hosted$/);
    assert.equal (createRouterGuard (config, { 'version': '9.9.9' }), undefined);
});
