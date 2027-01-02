// NO_AUTO_TRANSPILE
// OrderRouter live execution against Binance USDS-M futures testnet.
// Skipped unless ORDER_ROUTER_LIVE_VENUE=1 and BINANCE_TESTNET_APIKEY/SECRET are set. Enforces <$25 notional & closes in finally.

import assert from 'assert';
import { test } from 'node:test';
import ccxt from '../../../ccxt.js';
import OrderRouter from '../../base/OrderRouter.js';
import { BadRequest } from '../../base/errors.js';

const apiKey = process.env['BINANCE_TESTNET_APIKEY'];
const secret = process.env['BINANCE_TESTNET_SECRET'];
const enabled = process.env['ORDER_ROUTER_LIVE_VENUE'] === '1';
let skip: string | false = false;
if (!enabled) {
    skip = 'ORDER_ROUTER_LIVE_VENUE is not 1';
} else if (apiKey === undefined || secret === undefined || apiKey === '' || secret === '') {
    skip = 'BINANCE_TESTNET_APIKEY / BINANCE_TESTNET_SECRET are not set';
}
const SYMBOL = 'XRP/USDT:USDT';
const TARGET_USD = 12;
const CAP_USD = 25;

function venue (): any {
    const exchange = new (ccxt as any).binance ({
        'apiKey': apiKey, 'secret': secret, 'enableRateLimit': true,
        'options': { 'defaultType': 'swap', 'fetchMarkets': { 'types': [ 'linear' ] }, 'fetchCurrencies': false, 'fetchMargins': false, 'disableFuturesSandboxWarning': true },
    });
    exchange.setSandboxMode (true);
    return exchange;
}

async function netPosition (exchange: any): Promise<number> {
    const positions = await exchange.fetchPositions ([ SYMBOL ]);
    for (let i = 0; i < positions.length; i++) {
        if (positions[i]['symbol'] === SYMBOL) {
            const size = positions[i]['contracts'];
            return (positions[i]['side'] === 'short') ? -size : size;
        }
    }
    return 0;
}

function routeAt (price: number, amount: number, tag: string): any {
    return {
        'requestId': 'live-' + tag + '-' + Date.now ().toString (), 'calculatedAt': Date.now (),
        'from': 'USDT', 'to': 'XRP', 'strategy': 'best_price', 'exactSide': 'in',
        'amountIn': amount * price, 'amountOut': amount, 'fullyFillable': true, 'fillRatio': 1,
        'hops': [ { 'pair': SYMBOL, 'side': 'buy', 'base': 'XRP', 'quote': 'USDT', 'legs': [ { 'exchangeId': 'binance', 'amount': amount, 'averagePrice': price, 'effectivePrice': price } ] } ],
    };
}

function assertUnderCap (amount: number, price: number, what: string) {
    const notional = amount * price;
    assert.ok (notional < CAP_USD, what + ' notional ' + notional.toFixed (2) + ' USD must stay under the ' + CAP_USD.toString () + ' USD cap');
}

async function flatten (exchange: any, opened: number) {
    if (opened === 0) {
        return;
    }
    const side = (opened > 0) ? 'sell' : 'buy';
    const quantity = Math.abs (opened);
    const price = (await exchange.fetchTicker (SYMBOL))['last'];
    assertUnderCap (quantity, price, 'the cleanup order');
    await exchange.createOrder (SYMBOL, 'market', side, quantity, undefined, { 'reduceOnly': true });
}

test ('live: a resting limit is polled, cancelled, and leaves nothing behind', { 'skip': skip }, async () => {
    const exchange = venue ();
    await exchange.loadMarkets ();
    const before = await netPosition (exchange);
    const bestBid = (await exchange.fetchOrderBook (SYMBOL, 5))['bids'][0][0];
    const amount = Number ((TARGET_USD / bestBid).toFixed (1));
    assertUnderCap (amount, bestBid, 'the resting order');
    const router = new OrderRouter ({ 'apiKey': 'not-used-on-this-path', 'maxNotionalUsd': CAP_USD });
    const plan = router.buildExecutionPlan (routeAt (bestBid * 0.7, amount, 'resting'), { 'slippageBps': 20 });
    const events: any[] = [];
    let opened = 0;
    try {
        const report = await router.execute (plan, { 'binance': exchange }, {
            'strategy': 'limit_protected', 'live': true, 'usdRates': { 'USDT': 1, 'XRP': bestBid },
            'maxNotionalUsd': CAP_USD, 'orderTimeoutMs': 4000, 'pollIntervalMs': 1000,
            'onStep': (event: any) => { events.push (event); return 'continue'; },
        });
        const step = report['steps'][0];
        assert.strictEqual (step['status'], 'unfilled', 'a limit 30% away does not fill');
        assert.strictEqual (step['filledAmount'], 0);
        assert.ok (step['orderId'] !== '', 'the venue accepted the order and the report names it');
        assert.strictEqual (report['halted'], true, 'nothing filled, so the route halts');
        assert.strictEqual (report['haltReason'], 'nothing_filled');
        assert.deepStrictEqual (report['openOrders'], [], 'the cancel succeeded, so nothing is recorded as left open');
        assert.deepStrictEqual (report['errors'], []);
        assert.strictEqual (events.length, 1, 'onStep fired once, after the step reconciled');
        opened = (await netPosition (exchange)) - before;
    } finally {
        await flatten (exchange, opened);
        assert.strictEqual ((await exchange.fetchOpenOrders (SYMBOL)).length, 0, 'no order is left resting on the venue');
        assert.strictEqual (await netPosition (exchange), before, 'the position is back where it started');
    }
});

test ('live: a crossing IOC fills, reconciles, and cannot be replayed', { 'skip': skip }, async () => {
    const exchange = venue ();
    await exchange.loadMarkets ();
    const before = await netPosition (exchange);
    const bestAsk = (await exchange.fetchOrderBook (SYMBOL, 5))['asks'][0][0];
    const amount = Number ((TARGET_USD / bestAsk).toFixed (1));
    assertUnderCap (amount, bestAsk, 'the taking order');
    const router = new OrderRouter ({ 'apiKey': 'not-used-on-this-path', 'maxNotionalUsd': CAP_USD });
    const plan = router.buildExecutionPlan (routeAt (bestAsk, amount, 'fill'), { 'slippageBps': 50 });
    const options = { 'strategy': 'sequential', 'live': true, 'usdRates': { 'USDT': 1, 'XRP': bestAsk }, 'maxNotionalUsd': CAP_USD, 'maxPlanAgeMs': 120000 };
    let opened = 0;
    try {
        const report = await router.execute (plan, { 'binance': exchange }, options);
        const step = report['steps'][0];
        assert.strictEqual (step['status'], 'filled');
        assert.ok (step['filledAmount'] > 0, 'a crossing IOC fills');
        assert.ok (step['averagePrice'] > 0, 'and the fill price is observed, not assumed');
        assert.strictEqual (step['filledKnown'], true, 'the venue told us the fill, it was not inferred');
        assert.strictEqual (report['halted'], false);
        assert.deepStrictEqual (report['openOrders'], []);
        assert.deepStrictEqual (report['errors'], []);
        assert.ok (report['planAgeMs'] >= 0, 'a plan carrying calculatedAt reports a real age');
        const unwind = router.buildUnwindPlan (report);
        assert.strictEqual (unwind['steps'].length, 1);
        assert.strictEqual (unwind['steps'][0]['side'], 'sell', 'unwinding a buy is a sell');
        assert.strictEqual (unwind['steps'][0]['amount'], step['filledAmount'], 'of exactly what filled');
        await assert.rejects (async () => { await router.execute (plan, { 'binance': exchange }, options); }, BadRequest, 'the same plan is refused on a second live execution');
        opened = (await netPosition (exchange)) - before;
        assert.ok (Math.abs (opened) > 0, 'the fill really moved the position');
    } finally {
        await flatten (exchange, opened);
        assert.strictEqual ((await exchange.fetchOpenOrders (SYMBOL)).length, 0, 'an IOC leaves nothing resting');
        assert.strictEqual (await netPosition (exchange), before, 'the position is flat again');
    }
});
