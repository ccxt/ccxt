// NO_AUTO_TRANSPILE
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { test } from 'node:test';
import OrderRouter from '../../base/OrderRouter.js';
import { BadRequest, ExchangeError, NotSupported, ArgumentsRequired, RequestTimeout, OperationFailed, BadResponse } from '../../base/errors.js';
import type { Dict } from '../../base/types.js';
const here = path.dirname (fileURLToPath (import.meta.url));
const repoRoot = path.resolve (here, '..', '..', '..', '..');
const fixturePath = path.join (repoRoot, 'ts', 'src', 'test', 'base', 'fixtures', 'orderRouter.json');
const fixture = JSON.parse (fs.readFileSync (fixturePath, 'utf8'));
const router = new OrderRouter ({ 'apiKey': 'test-key' });
const TOLERANCE = 1e-9;
function numbersMatch (a: number, b: number): boolean {
    if (a === b) {
        return true;
    }
    if (!isFinite (a) || !isFinite (b)) {
        return false;
    }
    let scale = 1;
    if (Math.abs (a) > scale) {
        scale = Math.abs (a);
    }
    if (Math.abs (b) > scale) {
        scale = Math.abs (b);
    }
    return Math.abs (a - b) <= TOLERANCE * scale;
}
function assertMatches (actual: any, expected: any, where: string) {
    if (Array.isArray (expected)) {
        assert.ok (Array.isArray (actual), where + ': expected an array, got ' + typeof actual);
        assert.strictEqual (actual.length, expected.length, where + ': array length');
        for (let i = 0; i < expected.length; i++) {
            assertMatches (actual[i], expected[i], where + '[' + i.toString () + ']');
        }
        return;
    }
    if (expected !== null && typeof expected === 'object') {
        assert.ok (actual !== null && typeof actual === 'object' && !Array.isArray (actual), where + ': expected an object');
        const expectedKeys = Object.keys (expected).sort ();
        const actualKeys = Object.keys (actual).sort ();
        assert.deepStrictEqual (actualKeys, expectedKeys, where + ': key set');
        for (let i = 0; i < expectedKeys.length; i++) {
            const key = expectedKeys[i];
            assertMatches (actual[key], expected[key], where + '.' + key);
        }
        return;
    }
    if (typeof expected === 'number') {
        assert.ok (typeof actual === 'number' && numbersMatch (actual, expected), where + ': expected ' + expected.toString () + ', got ' + String (actual));
        return;
    }
    assert.strictEqual (actual, expected, where);
}
test ('fixture: buildExecutionPlan', () => {
    const cases = fixture['planCases'];
    assert.ok (cases.length > 0, 'the fixture has plan cases');
    for (let i = 0; i < cases.length; i++) {
        const testCase = cases[i];
        const route = fixture['routes'][testCase['route']];
        const plan = router.buildExecutionPlan (route, testCase['options']);
        assertMatches (plan, testCase['expected'], 'planCase ' + testCase['id']);
    }
});
test ('fixture: buildExecutionPlan is deterministic and does not mutate its input', () => {
    const cases = fixture['planCases'];
    for (let i = 0; i < cases.length; i++) {
        const testCase = cases[i];
        const route = fixture['routes'][testCase['route']];
        const before = JSON.stringify (route);
        const first = router.buildExecutionPlan (route, testCase['options']);
        const second = router.buildExecutionPlan (route, testCase['options']);
        assertMatches (second, first, 'planCase ' + testCase['id'] + ' repeated');
        assert.strictEqual (JSON.stringify (route), before, 'planCase ' + testCase['id'] + ': the route was mutated');
    }
});
test ('fixture: checkExecutionPlanSafety', () => {
    const cases = fixture['safetyCases'];
    assert.ok (cases.length > 0, 'the fixture has safety cases');
    for (let i = 0; i < cases.length; i++) {
        const testCase = cases[i];
        const route = fixture['routes'][testCase['route']];
        const markets = fixture['marketSets'][testCase['markets']];
        const plan = router.buildExecutionPlan (route, testCase['planOptions']);
        const violations = router.checkExecutionPlanSafety (plan, markets, testCase['options']);
        assertMatches (violations, testCase['expected'], 'safetyCase ' + testCase['id']);
    }
});
test ('fixture: reconcileExecutionStep', () => {
    const cases = fixture['reconcileCases'];
    assert.ok (cases.length > 0, 'the fixture has reconcile cases');
    for (let i = 0; i < cases.length; i++) {
        const testCase = cases[i];
        const plan = (testCase['plan'] !== undefined) ? fixture['plans'][testCase['plan']] : router.buildExecutionPlan (fixture['routes'][testCase['route']], testCase['planOptions']);
        const verdict = router.reconcileExecutionStep (plan, testCase['stepIndex'], testCase['realisedOut']);
        assertMatches (verdict, testCase['expected'], 'reconcileCase ' + testCase['id']);
    }
});
test ('fixture: a sequence of reconciliations on one hop', () => {
    const cases = fixture['reconcileSequenceCases'];
    assert.ok (cases.length > 0, 'the fixture has reconcile sequence cases');
    for (let i = 0; i < cases.length; i++) {
        const testCase = cases[i];
        const steps = JSON.parse (JSON.stringify (testCase['steps']));
        const calls = testCase['calls'];
        for (let c = 0; c < calls.length; c++) {
            const plan = { 'steps': steps, 'reconcileToleranceRatio': testCase['reconcileToleranceRatio'] };
            const reconciliation = router.reconcileExecutionStep (plan, calls[c]['stepIndex'], calls[c]['realisedOut']);
            assert.ok (numbersMatch (reconciliation['scale'], testCase['expectedScales'][c]), 'reconcileSequenceCase ' + testCase['id'] + ' call ' + c.toString () + ': scale ' + String (reconciliation['scale']));
            router.applyResize (steps, reconciliation);
        }
        for (let s = 0; s < steps.length; s++) {
            assert.ok (numbersMatch (steps[s]['amount'], testCase['expectedAmounts'][s]), 'reconcileSequenceCase ' + testCase['id'] + ' step ' + s.toString () + ': amount ' + String (steps[s]['amount']) + ', expected ' + String (testCase['expectedAmounts'][s]));
        }
    }
});
test ('fixture: numberAt reads one number grammar in all six languages', () => {
    const cases = fixture['numberCases'];
    assert.ok (cases.length > 0, 'the fixture has number cases');
    for (let i = 0; i < cases.length; i++) {
        const testCase = cases[i];
        const actual = router.numberAt (testCase['container'], testCase['key'], testCase['default']);
        assert.ok (typeof actual === 'number', 'numberCase ' + testCase['id'] + ': not a number');
        assert.ok (numbersMatch (actual, testCase['expected']), 'numberCase ' + testCase['id'] + ': expected ' + String (testCase['expected']) + ', got ' + String (actual));
    }
});
test ('fixture: formatNumber spells one number one way in all six languages', () => {
    const cases = fixture['formatNumberCases'];
    assert.ok (cases.length > 0, 'the fixture has formatNumber cases');
    for (let i = 0; i < cases.length; i++) {
        const testCase = cases[i];
        assert.strictEqual (router.formatNumber (testCase['value']), testCase['expected'], 'formatNumberCase ' + testCase['id']);
    }
});
test ('fixture: buildUnwindPlan', () => {
    const cases = fixture['unwindCases'];
    assert.ok (cases.length > 0, 'the fixture has unwind cases');
    for (let i = 0; i < cases.length; i++) {
        const testCase = cases[i];
        const report = fixture['reports'][testCase['report']];
        const unwind = router.buildUnwindPlan (report);
        assertMatches (unwind, testCase['expected'], 'unwindCase ' + testCase['id']);
    }
});
let testRequestIdCounter = 0;
function nextTestRequestId (): string {
    testRequestIdCounter = testRequestIdCounter + 1;
    return 'test-req-' + testRequestIdCounter.toString ();
}
function oneLegRoute (side: string, base: string, quote: string, amount: number, price: number): any {
    return {
        'requestId': nextTestRequestId (),
        'from': (side === 'buy') ? quote : base,
        'to': (side === 'buy') ? base : quote,
        'strategy': 'best_single',
        'exactSide': 'in',
        'amountIn': (side === 'buy') ? amount * price : amount,
        'amountOut': (side === 'buy') ? amount : amount * price,
        'fullyFillable': true,
        'fillRatio': 1,
        'unroutableReason': null,
        'hops': [
            {
                'pair': base + '/' + quote,
                'side': side,
                'base': base,
                'quote': quote,
                'amountIn': (side === 'buy') ? amount * price : amount,
                'amountOut': (side === 'buy') ? amount : amount * price,
                'legs': [ { 'exchangeId': 'stub', 'amount': amount, 'averagePrice': price, 'takerFeeRate': 0, 'feeCost': 0, 'effectivePrice': price } ],
                'fullyFillable': true,
            },
        ],
    };
}
const permissiveStubMarkets: any = {
    'stub': { 'BTC/USDT': { 'symbol': 'BTC/USDT', 'base': 'BTC', 'quote': 'USDT', 'precision': { 'amount': 0, 'price': 0 }, 'limits': { 'amount': { 'min': 0, 'max': 0 }, 'price': { 'min': 0, 'max': 0 }, 'cost': { 'min': 0, 'max': 0 } } } },
};
test ('constructor: the service is public, and maxNotionalUsd is an opt-in guardrail at any size', () => {
    const keyless = new OrderRouter ({});
    assert.strictEqual (keyless.apiKey, '', 'no key is the normal case now');
    const keyed = new OrderRouter ({ 'apiKey': 'still-works' });
    assert.strictEqual (keyed.apiKey, 'still-works', 'a supplied key is kept and sent');
    const large = new OrderRouter ({ 'apiKey': 'k', 'maxNotionalUsd': 250000 });
    assert.strictEqual (large.maxNotionalUsd, 250000, 'honoured exactly, not clamped');
    const small = new OrderRouter ({ 'apiKey': 'k', 'maxNotionalUsd': 0.05 });
    assert.strictEqual (small.maxNotionalUsd, 0.05, 'cents are a legitimate trade size');
    const standard = new OrderRouter ({ 'apiKey': 'k' });
    assert.strictEqual (standard.maxNotionalUsd, OrderRouter.NO_CAP);
    assert.strictEqual (OrderRouter.NO_CAP, 0);
    assert.strictEqual (new OrderRouter ({ 'apiKey': 'k', 'maxNotionalUsd': 0 }).maxNotionalUsd, 0);
    assert.throws (() => new OrderRouter ({ 'apiKey': 'k', 'maxNotionalUsd': -1 }), BadRequest);
});
const boundedStubMarkets: any = {
    'stub': { 'BTC/USDT': { 'symbol': 'BTC/USDT', 'base': 'BTC', 'quote': 'USDT', 'precision': { 'amount': 0, 'price': 0 }, 'limits': { 'amount': { 'min': 0.0001, 'max': 0 }, 'price': { 'min': 1, 'max': 1000000 }, 'cost': { 'min': 10, 'max': 0 } } } },
};
test ('a hand-built plan carrying only the required fields is executable', () => {
    const plan = { 'requestId': 'hand-built-0001', 'calculatedAt': 1700000000000, 'steps': [ { 'exchangeId': 'stub', 'symbol': 'BTC/USDT', 'side': 'buy', 'amount': 1, 'base': 'BTC', 'quote': 'USDT', 'hopIndex': 0, 'expectedPrice': 100 } ] };
    const violations = router.checkExecutionPlanSafety (plan, boundedStubMarkets, { 'usdRates': { 'USDT': 1 } });
    const blocking = [];
    for (let i = 0; i < violations.length; i++) {
        if (violations[i]['blocking']) {
            blocking.push (violations[i]['code']);
        }
    }
    assert.deepStrictEqual (blocking, [], 'the manual\'s own minimal plan must not be refused: ' + blocking.join (', '));
});
test ('the derived limit price and notional follow amount and expectedPrice', () => {
    const step = { 'amount': 2, 'expectedPrice': 100 };
    assert.strictEqual (router.stepLimitPrice (step), 100, 'no limitPrice falls back to expectedPrice');
    assert.strictEqual (router.stepNotionalQuote (step), 200, 'no notionalQuote is amount * expectedPrice');
    const explicit = { 'amount': 2, 'expectedPrice': 100, 'limitPrice': 99, 'notionalQuote': 1 };
    assert.strictEqual (router.stepLimitPrice (explicit), 99);
    assert.strictEqual (router.stepNotionalQuote (explicit), 1);
});
test ('the limit price sits on the side that costs you, and only there', () => {
    const buy = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 1, 100), { 'slippageBps': 100 });
    assert.strictEqual (buy['steps'][0]['limitPrice'], 101, 'a buy pays up to 1% more');
    const sell = router.buildExecutionPlan (oneLegRoute ('sell', 'BTC', 'USDT', 1, 100), { 'slippageBps': 100 });
    assert.strictEqual (sell['steps'][0]['limitPrice'], 99, 'a sell accepts down to 1% less');
    const none = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 1, 100), { 'slippageBps': 0 });
    assert.strictEqual (none['steps'][0]['limitPrice'], 100, 'zero slippage means the expected price');
});
test ('a cap that IS set binds exactly, at whatever size, and includes the slippage', () => {
    const capped = { 'usdRates': { 'USDT': 1 }, 'maxNotionalUsd': 25 };
    const under = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.24, 100), { 'slippageBps': 0 });
    assert.deepStrictEqual (router.checkExecutionPlanSafety (under, permissiveStubMarkets, capped), [], '24 USD passes a 25 USD cap');
    const at = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.25, 100), { 'slippageBps': 0 });
    assert.deepStrictEqual (router.checkExecutionPlanSafety (at, permissiveStubMarkets, capped), [], 'exactly at the cap passes');
    const over = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2501, 100), { 'slippageBps': 0 });
    const overViolations = router.checkExecutionPlanSafety (over, permissiveStubMarkets, capped);
    assert.strictEqual (overViolations.length, 1);
    assert.strictEqual (overViolations[0]['code'], 'notional_exceeds_cap');
    assert.strictEqual (overViolations[0]['blocking'], true);
    const slipped = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.249, 100), { 'slippageBps': 100 });
    const slippedViolations = router.checkExecutionPlanSafety (slipped, permissiveStubMarkets, capped);
    assert.strictEqual (slippedViolations.length, 1, '24.90 USD at 1% slippage is 25.15 USD of risk');
    assert.strictEqual (slippedViolations[0]['code'], 'notional_exceeds_cap');
    const large = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 20, 100), { 'slippageBps': 0 });
    assert.deepStrictEqual (router.checkExecutionPlanSafety (large, permissiveStubMarkets, { 'usdRates': { 'USDT': 1 }, 'maxNotionalUsd': 5000 }), [], '2,000 USD under a 5,000 USD cap');
    const overLarge = router.checkExecutionPlanSafety (large, permissiveStubMarkets, { 'usdRates': { 'USDT': 1 }, 'maxNotionalUsd': 1000 });
    assert.strictEqual (overLarge[0]['code'], 'notional_exceeds_cap', 'and the same 2,000 USD trips a 1,000 USD cap');
});
test ('with no cap set, no notional check runs at all', () => {
    const large = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 1000, 100), { 'slippageBps': 0 });
    assert.deepStrictEqual (router.checkExecutionPlanSafety (large, permissiveStubMarkets, { 'usdRates': { 'USDT': 1 } }), [], '100,000 USD passes when no cap is set');
    assert.deepStrictEqual (router.checkExecutionPlanSafety (large, permissiveStubMarkets, {}), [], 'and needs no usdRates at all');
});
test ('a step that cannot be valued in USD BLOCKS when a cap is in force — it is never skipped', () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.0001, 100), { 'slippageBps': 0 });
    const violations = router.checkExecutionPlanSafety (plan, permissiveStubMarkets, { 'usdRates': {}, 'maxNotionalUsd': 25 });
    assert.strictEqual (violations.length, 1);
    assert.strictEqual (violations[0]['code'], 'notional_unvaluable');
    assert.strictEqual (violations[0]['blocking'], true, 'an unvaluable step must block, or the cap is decorative');
    const stillBlocked = router.checkExecutionPlanSafety (plan, permissiveStubMarkets, { 'usdRates': { 'ETH': 3000, 'DOGE': 0.09 }, 'maxNotionalUsd': 25 });
    assert.strictEqual (stillBlocked[0]['code'], 'notional_unvaluable');
    assert.deepStrictEqual (router.checkExecutionPlanSafety (plan, permissiveStubMarkets, { 'usdRates': { 'USDT': 1 }, 'maxNotionalUsd': 25 }), []);
    assert.deepStrictEqual (router.checkExecutionPlanSafety (plan, permissiveStubMarkets, { 'usdRates': { 'BTC': 100 }, 'maxNotionalUsd': 25 }), []);
});
test ('USDT is not assumed to be one dollar; USD is', () => {
    const usdtPlan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100), { 'slippageBps': 0 });
    const usdtViolations = router.checkExecutionPlanSafety (usdtPlan, permissiveStubMarkets, { 'usdRates': { 'USD': 1 }, 'maxNotionalUsd': 25 });
    assert.strictEqual (usdtViolations.length, 1);
    assert.strictEqual (usdtViolations[0]['code'], 'notional_unvaluable', 'a stablecoin peg is an observation, not a definition');
    const depegged = router.checkExecutionPlanSafety (usdtPlan, permissiveStubMarkets, { 'usdRates': { 'USDT': 0.4 }, 'maxNotionalUsd': 25 });
    assert.deepStrictEqual (depegged, []);
});
test ('an empty plan is not a safe plan', () => {
    const plan = router.buildExecutionPlan (fixture['routes']['unroutable'], {});
    assert.strictEqual (plan['steps'].length, 0);
    const violations = router.checkExecutionPlanSafety (plan, permissiveStubMarkets, { 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (violations.length, 1);
    assert.strictEqual (violations[0]['code'], 'empty_plan');
    assert.strictEqual (violations[0]['blocking'], true, 'zero violations on zero steps would read as approval');
});
test ('reconcileExecutionStep never scales a downstream order UP', () => {
    const route = fixture['routes']['multiHop'];
    const plan = router.buildExecutionPlan (route, {});
    const overfilled = router.reconcileExecutionStep (plan, 0, 1000000);
    assert.strictEqual (overfilled['scale'], 1, 'an overfill must not grow an order the safety check never saw');
    assert.strictEqual (overfilled['verdict'], 'proceed');
    const downstream = overfilled['resizedSteps'][0];
    assert.strictEqual (downstream['amount'], downstream['previousAmount']);
});
test ('reconcileExecutionStep halts on a total miss and on an over-tolerance shortfall', () => {
    const plan = router.buildExecutionPlan (fixture['routes']['multiHop'], {});
    assert.strictEqual (router.reconcileExecutionStep (plan, 0, 0)['verdict'], 'halt');
    assert.strictEqual (router.reconcileExecutionStep (plan, 0, 0)['reason'], 'nothing_filled');
    const expectedOut = 44.47482324238088;
    assert.strictEqual (router.reconcileExecutionStep (plan, 0, expectedOut - 0.88)['verdict'], 'proceed');
    assert.strictEqual (router.reconcileExecutionStep (plan, 0, expectedOut - 0.9)['verdict'], 'halt');
    assert.strictEqual (router.reconcileExecutionStep (plan, 0, expectedOut - 0.9)['reason'], 'shortfall_exceeds_tolerance');
    assert.throws (() => router.reconcileExecutionStep (plan, 7, 1), BadRequest);
});
test ('a fee the router already subtracted is not subtracted a second time', () => {
    const route = fixture['routes']['multiHop'];
    const hopZero = route['hops'][0];
    const hopOne = route['hops'][1];
    const plan = router.buildExecutionPlan (route, {});
    assert.strictEqual (hopZero['amountOut'], 500 * 0.089 - hopZero['feeCost']);
    assert.strictEqual (hopOne['amountIn'], hopZero['amountOut'], 'hop 1 was sized from the NET proceeds of hop 0');
    assert.strictEqual (plan['steps'][0]['expectedFeeCost'], hopZero['legs'][0]['feeCost']);
    const verdict = router.reconcileExecutionStep (plan, 0, hopZero['amountOut']);
    assert.strictEqual (verdict['expectedOut'], hopZero['amountOut'], 'expected equals what the router said the hop produces');
    assert.strictEqual (verdict['shortfall'], 0, 'a perfect fill is not a shortfall');
    assert.strictEqual (verdict['scale'], 1, 'and does not resize anything');
    assert.strictEqual (verdict['verdict'], 'proceed');
    for (let i = 0; i < verdict['resizedSteps'].length; i++) {
        assert.strictEqual (verdict['resizedSteps'][i]['amount'], verdict['resizedSteps'][i]['previousAmount'], 'hop 1 keeps the size the router gave it');
    }
    assert.strictEqual (plan['steps'][0]['notionalQuote'], 44.5);
    assert.strictEqual (router.stepExpectedOut (plan['steps'][1]), hopOne['amountOut']);
    const handBuilt = { 'side': 'sell', 'amount': 10, 'expectedPrice': 2 };
    assert.strictEqual (router.stepExpectedOut (handBuilt), 20);
});
test ('buildUnwindPlan is never automatic and never nets across venues', () => {
    const unwind = router.buildUnwindPlan (fixture['reports']['haltedCrossVenue']);
    assert.strictEqual (unwind['requiresConfirmation'], true);
    assert.strictEqual (unwind['automatic'], false);
    assert.strictEqual (unwind['residualCount'], 2, 'the mexc USDT and the binance SOL are separate positions');
    const venues = [ unwind['steps'][0]['exchangeId'], unwind['steps'][1]['exchangeId'] ];
    assert.deepStrictEqual (venues, [ 'binance', 'mexc' ], 'unwound in reverse execution order');
    assert.strictEqual (unwind['steps'][1]['side'], 'buy', 'leftover quote is spent buying the asset back');
    assert.strictEqual (unwind['steps'][1]['reachesFrom'], true);
    assert.strictEqual (unwind['steps'][0]['side'], 'sell', 'leftover base is sold back');
    assert.strictEqual (unwind['steps'][0]['reachesFrom'], false, 'selling SOL for USDT is not yet DOGE');
});
test ('a buy-side unwind order never spends more quote than the residual actually holds', () => {
    const unwind = router.buildUnwindPlan (fixture['reports']['haltedCrossVenue']);
    const buy = unwind['steps'][1];
    assert.strictEqual (buy['side'], 'buy');
    const residual = 44.5;
    const spend = buy['amount'] * buy['limitPrice'];
    assert.ok (spend <= residual + 1e-9, 'buy spends ' + String (spend) + ' of a ' + String (residual) + ' residual');
    assert.ok (spend >= residual - 1e-9, 'buy spends ' + String (spend) + ', short of the ' + String (residual) + ' residual');
    assert.ok (numbersMatch (buy['notionalQuote'], spend), 'notionalQuote is priced at the limit the order is placed at');
    const sell = unwind['steps'][0];
    assert.strictEqual (sell['side'], 'sell');
    assert.strictEqual (sell['amount'], 0.2, 'the whole 0.2 SOL residual is sold');
    assert.ok (numbersMatch (sell['notionalQuote'], 0.2 * sell['limitPrice']));
});
class StubVenue {
    id: string;
    markets: any;
    features: any;
    calls: string[];
    fillRatio: number;
    failCreate: boolean;
    fetchOrderResults: any[];
    fetchOrderThrows: boolean;
    cancelThrows: boolean;
    createdStatus: string;
    timeoutCreate: boolean;
    createErrorToThrow: any;
    omitFillFields: boolean;
    feeToCharge: any;
    tradeFeesToCharge: any[];
    inFlight: number;
    peakInFlight: number;
    paramsSeen: any[];
    failCreateTimes: number;
    constructor (id: string, fillRatio: number = 1, failCreate: boolean = false) {
        this.id = id;
        this.fillRatio = fillRatio;
        this.failCreate = failCreate;
        this.calls = [];
        this.failCreateTimes = 0;
        this.markets = permissiveStubMarkets['stub'];
        this.features = { 'spot': { 'createOrder': { 'timeInForce': [ 'GTC', 'IOC' ] } } };
        this.fetchOrderResults = [];
        this.fetchOrderThrows = false;
        this.cancelThrows = false;
        this.createdStatus = '';
        this.timeoutCreate = false;
        this.createErrorToThrow = undefined;
        this.omitFillFields = false;
        this.feeToCharge = undefined;
        this.tradeFeesToCharge = [];
        this.inFlight = 0;
        this.peakInFlight = 0;
        this.paramsSeen = [];
    }
    async fetchOrder (id: string, symbol: string) {
        this.calls.push ('fetchOrder:' + id);
        if (this.fetchOrderThrows) {
            throw new ExchangeError ('stub cannot read the order back');
        }
        if (this.fetchOrderResults.length > 0) {
            return this.fetchOrderResults.shift ();
        }
        return { 'id': id, 'status': 'closed', 'filled': 0, 'average': 0, 'cost': 0 };
    }
    async cancelOrder (id: string, symbol: string) {
        this.calls.push ('cancelOrder:' + id);
        if (this.cancelThrows) {
            throw new ExchangeError ('stub refuses to cancel');
        }
        return { 'id': id, 'status': 'canceled' };
    }
    async loadMarkets () {
        this.calls.push ('loadMarkets');
        return this.markets;
    }
    amountToPrecision (symbol: string, amount: number): string {
        return amount.toString ();
    }
    priceToPrecision (symbol: string, price: number): string {
        return price.toString ();
    }
    async fetchBalance () {
        this.calls.push ('fetchBalance');
        return { 'free': { 'USDT': 1000, 'BTC': 1, 'ZERO': 0 }, 'total': { 'USDT': 1000, 'BTC': 1 } };
    }
    async createOrder (symbol: string, type: string, side: string, amount: number, price: any = undefined, params: any = {}) {
        this.calls.push ('createOrder:' + type + ':' + side + ':' + amount.toString ());
        this.paramsSeen.push (params);
        this.inFlight = this.inFlight + 1;
        if (this.inFlight > this.peakInFlight) {
            this.peakInFlight = this.inFlight;
        }
        await new Promise ((resolve) => setTimeout (resolve, 1));
        this.inFlight = this.inFlight - 1;
        if (this.timeoutCreate) {
            throw new RequestTimeout ('stub timed out');
        }
        if (this.createErrorToThrow !== undefined) {
            throw this.createErrorToThrow;
        }
        if (this.failCreateTimes > 0) {
            this.failCreateTimes = this.failCreateTimes - 1;
            throw new ExchangeError ('stub refuses, for now');
        }
        if (this.failCreate) {
            throw new ExchangeError ('stub refuses');
        }
        const filled = amount * this.fillRatio;
        const average = (price === undefined) ? 100 : price;
        const status = (this.createdStatus === '') ? 'closed' : this.createdStatus;
        if (this.omitFillFields) {
            return { 'id': 'stub-order', 'status': status };
        }
        const body: any = { 'id': 'stub-order', 'status': status, 'filled': filled, 'average': average, 'cost': filled * average };
        if (params['clientOrderId'] !== undefined) {
            body['clientOrderId'] = params['clientOrderId'];
        }
        if (this.feeToCharge !== undefined) {
            body['fee'] = this.feeToCharge;
        }
        if (this.tradeFeesToCharge.length > 0) {
            const trades = [];
            for (let i = 0; i < this.tradeFeesToCharge.length; i++) {
                trades.push ({ 'fee': this.tradeFeesToCharge[i] });
            }
            body['trades'] = trades;
        }
        return body;
    }
}
function twoHopRoute (): any {
    return {
        'requestId': nextTestRequestId (),
        'from': 'USDT',
        'to': 'SOL',
        'strategy': 'best_single',
        'exactSide': 'in',
        'amountIn': 20,
        'amountOut': 0.2,
        'fullyFillable': true,
        'fillRatio': 1,
        'unroutableReason': null,
        'hops': [
            { 'pair': 'BTC/USDT', 'side': 'buy', 'base': 'BTC', 'quote': 'USDT', 'amountIn': 20, 'amountOut': 0.2, 'legs': [ { 'exchangeId': 'stub', 'amount': 0.2, 'averagePrice': 100, 'effectivePrice': 100 } ] },
            { 'pair': 'BTC/USDT', 'side': 'sell', 'base': 'BTC', 'quote': 'USDT', 'amountIn': 0.2, 'amountOut': 20, 'legs': [ { 'exchangeId': 'stub', 'amount': 0.2, 'averagePrice': 100, 'effectivePrice': 100 } ] },
        ],
    };
}
test ('balances accept the shape a caller actually writes, and refuse what cannot be rendered', () => {
    const nested = router.routeQuery ('USDT', 'BTC', { 'balances': { 'mexc': { 'USDT': 100, 'BTC': 0.5 } } });
    assert.ok (nested.indexOf ('object%20Object') < 0, 'never ships [object Object]: ' + nested);
    assert.ok (nested.indexOf (encodeURIComponent ('mexc.BTC:0.5')) >= 0, nested);
    assert.ok (nested.indexOf (encodeURIComponent ('mexc.USDT:100')) >= 0, nested);
    const flat = router.routeQuery ('USDT', 'BTC', { 'balances': { 'USDT': 100 } });
    assert.strictEqual (router.joinBalances ([ { 'asset': 'USDT', 'amount': 100 } ]), 'USDT:100');
    assert.strictEqual (router.joinBalances ([ { 'exchangeId': 'mexc', 'asset': 'USDT', 'amount': 100 } ]), 'mexc.USDT:100');
    assert.ok (flat.indexOf (encodeURIComponent ('.USDT:100')) < 0, 'no leading dot on an unqualified holding: ' + flat);
    assert.ok (flat.indexOf (encodeURIComponent ('USDT:100')) >= 0, flat);
    const already = router.routeQuery ('USDT', 'BTC', { 'balances': 'mexc.USDT:100' });
    assert.ok (already.indexOf (encodeURIComponent ('mexc.USDT:100')) >= 0, already);
    assert.throws (() => { router.routeBody ('USDT', 'BTC', { 'balances': 12345 as any }); }, /ASSET:amount/);
    const body = router.routeBody ('USDT', 'BTC', { 'balances': { 'mexc': { 'USDT': 100 } }, 'amountIn': 20 });
    assert.strictEqual (body['balances'], 'mexc.USDT:100', 'rendered in the body too, not only the query');
    assert.strictEqual (body['amountIn'], 20, 'and numbers still travel as numbers');
    assert.throws (() => { router.routeQuery ('USDT', 'BTC', { 'balances': 12345 as any }); }, (e: any) => {
        assert.strictEqual (e.constructor.name, 'BadRequest');
        assert.ok (e.message.indexOf ('ASSET:amount') >= 0, e.message);
        return true;
    });
});
test ('a route param that cannot be rendered is refused rather than stringified', () => {
    assert.throws (() => { router.routeQuery ('USDT', 'BTC', { 'bridges': { 'nope': true } as any }); }, /BadRequest|cannot be rendered/);
    const ok = router.routeQuery ('USDT', 'BTC', { 'bridges': [ 'USDT', 'BTC' ], 'maxVenues': 3, 'certified': true });
    assert.ok (ok.indexOf (encodeURIComponent ('USDT,BTC')) >= 0, ok);
    assert.ok (ok.indexOf ('maxVenues=3') >= 0, ok);
    assert.ok (ok.indexOf ('certified=true') >= 0, ok);
});
test ('execute takes options as its second argument, with no placeholder for venues', async () => {
    const venue = new StubVenue ('stub');
    const held = new OrderRouter ({ 'venues': { 'stub': venue } });
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100);
    const short = await held.execute (route, { 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'two-arg' });
    assert.strictEqual (short['steps'][0]['status'], 'filled');
    assert.strictEqual (short['dryRun'], false);
    const other = new StubVenue ('stub');
    const long = await held.execute (route, { 'stub': other }, { 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'three-arg' });
    assert.strictEqual (long['steps'][0]['status'], 'filled');
    assert.ok (other.calls.length > 0, 'the venues argument won');
});
test ('marketsOf builds the dict checkExecutionPlanSafety wants, so callers stop hand-rolling it', async () => {
    const venue = new StubVenue ('stub');
    const markets = await router.marketsOf ({ 'stub': venue });
    assert.ok ('stub' in markets, 'keyed by exchange id');
    assert.ok ('BTC/USDT' in markets['stub'], 'and holds that venue markets');
    assert.strictEqual (venue.calls.indexOf ('loadMarkets'), -1, 'loaded markets are reused');
    const cold = new StubVenue ('stub');
    cold.markets = {};
    await router.marketsOf ({ 'stub': cold });
    assert.ok (cold.calls.indexOf ('loadMarkets') >= 0, 'empty markets are loaded');
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const violations = router.checkExecutionPlanSafety (plan, markets, {});
    assert.ok (Array.isArray (violations), 'and feeds straight into the safety check');
});
test ('plan-shaping options passed with an already-built plan are refused, not ignored', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    await assert.rejects (async () => { await router.execute (plan, { 'stub': new StubVenue ('stub') }, { 'slippageBps': 1000, 'usdRates': { 'USDT': 1 } }); }, (e: any) => {
        assert.strictEqual (e.constructor.name, 'BadRequest');
        assert.ok (e.message.indexOf ('slippageBps') >= 0, e.message);
        return true;
    });
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100);
    const shaped = await router.execute (route, { 'stub': new StubVenue ('stub') }, { 'slippageBps': 1000, 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'shaping-ok' });
    assert.strictEqual (shaped['slippageBps'], 1000);
});
test ('a cap with no way to value the trade says which half is missing', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    await assert.rejects (async () => { await router.execute (plan, { 'stub': new StubVenue ('stub') }, { 'maxNotionalUsd': 25 }); }, (e: any) => {
        assert.ok (e.message.indexOf ('usdRates') >= 0, 'it names the missing half: ' + e.message);
        return true;
    });
});
test ('venues alone filter but never read a wallet: balance tracking is a mode you ask for', async () => {
    const venue = new StubVenue ('stub');
    const filtering = new OrderRouter ({ 'venues': { 'stub': venue } });
    const stub = stubRouteFetch ();
    let sent = '';
    try {
        await filtering.fetchRoute ('USDT', 'BTC', { 'amountIn': 20 });
        sent = stub.lastUrl ();
    } finally {
        stub.restore ();
    }
    assert.ok (sent.indexOf ('exchanges=stub') >= 0, 'the filter is always applied: ' + sent);
    assert.ok (sent.indexOf ('balances') < 0, 'and no holdings were sent: ' + sent);
    assert.deepStrictEqual (venue.calls, [], 'not one wallet was read');
    const loaded = await filtering.loadBalances ();
    assert.strictEqual (loaded, '', 'loadBalances is a no-op when the router is not tracking');
    assert.deepStrictEqual (venue.calls, [], 'still no wallet read');
});
test ('the balances behind a route are read once and cached, so a quote is one call', async () => {
    const venue = new StubVenue ('stub');
    const held = new OrderRouter ({ 'venues': { 'stub': venue }, 'trackBalances': true });
    const stub = stubRouteFetch ();
    try {
        await held.fetchRoute ('USDT', 'BTC', { 'amountIn': 20 });
        await held.fetchRoute ('USDT', 'BTC', { 'amountIn': 30 });
        await held.fetchRoute ('USDT', 'BTC', { 'amountIn': 40 });
    } finally {
        stub.restore ();
    }
    const reads = venue.calls.filter ((call: string) => call === 'fetchBalance');
    assert.strictEqual (reads.length, 1, 'three quotes, one wallet read: ' + JSON.stringify (venue.calls));
    assert.strictEqual (stub.count (), 3, 'and still one HTTP request per quote');
});
test ('loadBalances refreshes on demand, and a live execute invalidates the cache', async () => {
    const venue = new StubVenue ('stub');
    const held = new OrderRouter ({ 'venues': { 'stub': venue }, 'trackBalances': true });
    const stub = stubRouteFetch ();
    let route: Dict = {};
    try {
        route = await held.fetchRoute ('USDT', 'BTC', { 'amountIn': 20 });
    } finally {
        stub.restore ();
    }
    const countReads = () => venue.calls.filter ((call: string) => call === 'fetchBalance').length;
    assert.strictEqual (countReads (), 1);
    await held.loadBalances (true);
    assert.strictEqual (countReads (), 2, 'reload re-reads');
    await held.execute (route, undefined as any, { 'dryRun': true, 'usdRates': { 'USDT': 1 } });
    const afterRehearsal = stubRouteFetch ();
    try {
        await held.fetchRoute ('USDT', 'BTC', { 'amountIn': 20 });
    } finally {
        afterRehearsal.restore ();
    }
    assert.strictEqual (countReads (), 2, 'a rehearsal places nothing, so the cache still holds');
    await held.execute (route, undefined as any, { 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'invalidates' });
    const afterLive = stubRouteFetch ();
    try {
        await held.fetchRoute ('USDT', 'BTC', { 'amountIn': 20 });
    } finally {
        afterLive.restore ();
    }
    assert.strictEqual (countReads (), 3, 'a live run makes the cached balances wrong, so they are re-read');
});
test ('venues given to the constructor filter the route and fund it, and execute defaults to them', async () => {
    const venue = new StubVenue ('stub');
    const held = new OrderRouter ({ 'venues': { 'stub': venue }, 'trackBalances': true });
    const sent: Dict[] = [];
    const realFetch = globalThis.fetch;
    (globalThis as any).fetch = async (url: any, init: any) => {
        sent.push ({ 'url': url.toString (), 'body': (init && init.body) ? init.body.toString () : '' });
        return { 'ok': true, 'status': 200, 'headers': { 'get': () => null }, 'text': async () => {
            const answer = oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100);
            answer['balancesApplied'] = 'stub.BTC:1,stub.USDT:1000';
            return JSON.stringify (answer);
        } } as any;
    };
    let route: Dict = {};
    try {
        route = await held.fetchRoute ('USDT', 'BTC', { 'amountIn': 20 });
    } finally {
        globalThis.fetch = realFetch;
    }
    const wire = sent[0]['url'] + sent[0]['body'];
    assert.ok (wire.indexOf ('stub') >= 0, 'the venue filter and the holdings reached the router: ' + wire);
    assert.ok (venue.calls.indexOf ('fetchBalance') >= 0, 'the wallet was actually read');
    const report = await held.execute (route, undefined as any, { 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'held-venues' });
    assert.strictEqual (report['dryRun'], false);
    assert.strictEqual (report['steps'][0]['status'], 'filled');
});
test ('execute places orders: calling it is the instruction, not a flag beside it', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const venue = new StubVenue ('stub');
    const report = await router.execute (plan, { 'stub': venue }, { 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'default-is-live' });
    assert.strictEqual (report['dryRun'], false, 'execute places by default');
    assert.strictEqual (report['strategy'], 'sequential', 'sequential is the default strategy');
    assert.strictEqual (report['ordersPlaced'], 1);
    assert.strictEqual (report['steps'][0]['status'], 'filled');
    assert.ok (venue.calls.length > 0, 'the venue was actually called');
});
test ('a rehearsal is asked for once, by dryRun, and places nothing', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const rehearsed = new StubVenue ('stub');
    const report = await router.execute (plan, { 'stub': rehearsed }, { 'strategy': 'limit_protected', 'dryRun': true, 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['dryRun'], true);
    assert.strictEqual (report['strategy'], 'limit_protected', 'the strategy survives the rehearsal: how is not what');
    assert.strictEqual (report['ordersPlaced'], 0);
    assert.strictEqual (report['wouldPlaceOrders'], 1);
    assert.strictEqual (report['steps'][0]['status'], 'planned');
    assert.deepStrictEqual (rehearsed.calls, [], 'not one call reached the venue — not even a read');
    const loose = new StubVenue ('stub');
    const ran = await router.execute (plan, { 'stub': loose }, { 'dryRun': 'true' as any, 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'loose-dryrun' });
    assert.strictEqual (ran['dryRun'], false, 'dryRun must be exactly true to rehearse');
    assert.ok (loose.calls.length > 0);
});
test ('dry_run is no longer a strategy: how and whether are separate fields', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    await assert.rejects (async () => { await router.execute (plan, { 'stub': new StubVenue ('stub') }, { 'strategy': 'dry_run', 'usdRates': { 'USDT': 1 } }); }, /unknown execution strategy/);
});
test ('execute takes a route directly, so the simple path is fetchRoute then execute', async () => {
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100);
    const viaRoute = new StubVenue ('stub');
    const fromRoute = await router.execute (route, { 'stub': viaRoute }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'via-route' });
    const viaPlan = new StubVenue ('stub');
    const plan = router.buildExecutionPlan (route, {});
    const fromPlan = await router.execute (plan, { 'stub': viaPlan }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'via-plan' });
    assert.strictEqual (fromRoute['steps'].length, fromPlan['steps'].length);
    assert.strictEqual (fromRoute['steps'][0]['status'], fromPlan['steps'][0]['status']);
    assert.strictEqual (fromRoute['steps'][0]['status'], 'filled');
    assert.deepStrictEqual (viaRoute.calls, viaPlan.calls, 'the same orders reach the venue either way');
    const tight = new StubVenue ('stub');
    await router.execute (route, { 'stub': tight }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'slippageBps': 1000, 'idempotencyKey': 'shaped' });
    const shaped = router.buildExecutionPlan (route, { 'slippageBps': 1000 });
    const expectedPrice = shaped['steps'][0]['limitPrice'];
    assert.ok (tight.calls[0].indexOf ('createOrder') === 0, tight.calls[0]);
    assert.ok (expectedPrice > 100, 'a buy limit sits above the expected price');
});
test ('execute refuses to go live without a way to value the trade in USD — when a cap is set', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const venue = new StubVenue ('stub');
    await assert.rejects (async () => { await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'maxNotionalUsd': 25 }); }, ExchangeError);
    assert.ok (venue.calls.indexOf ('createOrder:limit:buy:0.2') < 0, 'no order was placed');
    const uncapped = new StubVenue ('stub');
    const report = await router.execute (plan, { 'stub': uncapped }, { 'strategy': 'sequential' });
    assert.strictEqual (report['steps'][0]['status'], 'filled');
});
test ('execute refuses to go live above a cap the caller set', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 5, 100), {});
    const venue = new StubVenue ('stub');
    await assert.rejects (async () => { await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'maxNotionalUsd': 25 }); }, ExchangeError);
    for (let i = 0; i < venue.calls.length; i++) {
        assert.ok (venue.calls[i].indexOf ('createOrder') < 0, 'no order was placed');
    }
    const uncapped = new StubVenue ('stub');
    const report = await router.execute (plan, { 'stub': uncapped }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['steps'][0]['status'], 'filled', '500 USD is a normal trade when nobody asked for a cap');
});
test ('sequential places IOC limit orders in plan order', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), { 'slippageBps': 100 });
    const venue = new StubVenue ('stub');
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['dryRun'], false);
    assert.strictEqual (report['ordersPlaced'], 1);
    assert.strictEqual (report['steps'][0]['status'], 'filled');
    assert.strictEqual (report['steps'][0]['outAsset'], 'BTC');
    assert.strictEqual (report['steps'][0]['outAmount'], 0.2);
    assert.strictEqual (report['steps'][0]['inAsset'], 'USDT');
    assert.deepStrictEqual (venue.calls, [ 'createOrder:limit:buy:0.2' ]);
    assert.strictEqual (report['halted'], false);
});
test ('sequential obeys the halt verdict and never starts the next hop', async () => {
    const plan = router.buildExecutionPlan (twoHopRoute (), {});
    const venue = new StubVenue ('stub', 0.5);
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['halted'], true);
    assert.strictEqual (report['haltReason'], 'shortfall_exceeds_tolerance');
    assert.strictEqual (report['haltStepIndex'], 0);
    assert.strictEqual (report['ordersPlaced'], 1, 'the second hop was never attempted');
    assert.strictEqual (report['steps'][1]['status'], 'skipped');
    assert.strictEqual (venue.calls.length, 1);
    const unwind = router.buildUnwindPlan (report);
    assert.strictEqual (unwind['residualCount'], 1);
    assert.strictEqual (unwind['steps'][0]['side'], 'sell', 'the BTC bought on hop 0 goes back to USDT');
    assert.strictEqual (unwind['steps'][0]['reachesFrom'], true);
});
test ('a market order needs BOTH a venue that cannot do IOC and an explicit opt-in', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const noIoc = new StubVenue ('stub');
    noIoc.features = { 'spot': { 'createOrder': { 'timeInForce': [ 'GTC' ] } } };
    const refused = await router.execute (plan, { 'stub': noIoc }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (refused['steps'][0]['status'], 'failed');
    assert.strictEqual (refused['steps'][0]['errorCode'], 'NotSupported');
    assert.deepStrictEqual (noIoc.calls, [], 'defaulting to a market order is the decision the caller did not delegate');
    const allowed = new StubVenue ('stub');
    allowed.features = { 'spot': { 'createOrder': { 'timeInForce': [ 'GTC' ] } } };
    const placed = await router.execute (plan, { 'stub': allowed }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'allowMarketOrders': true, 'allowReexecution': true });
    assert.strictEqual (placed['steps'][0]['status'], 'filled');
    assert.deepStrictEqual (allowed.calls, [ 'createOrder:market:buy:0.2' ]);
    const capped = new StubVenue ('stub');
    capped.features = { 'spot': { 'createOrder': { 'timeInForce': [ 'GTC' ] } } };
    const underCap = await router.execute (plan, { 'stub': capped }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'allowMarketOrders': true, 'maxNotionalUsd': 1000, 'allowReexecution': true });
    assert.strictEqual (underCap['steps'][0]['status'], 'failed');
    assert.strictEqual (underCap['steps'][0]['errorCode'], 'NotSupported');
    assert.deepStrictEqual (capped.calls, [], 'refused BEFORE dispatch: a cap checked against a price that is then discarded is worse than no cap');
    const unknown = new StubVenue ('stub');
    unknown.features = {};
    const assumed = await router.execute (plan, { 'stub': unknown }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'allowReexecution': true });
    assert.strictEqual (assumed['steps'][0]['status'], 'filled');
    assert.deepStrictEqual (unknown.calls, [ 'createOrder:limit:buy:0.2' ]);
});
test ('parallel_within_hop contains a failing leg instead of abandoning its siblings', async () => {
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100);
    route['hops'][0]['legs'] = [
        { 'exchangeId': 'good', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 },
        { 'exchangeId': 'bad', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 },
        { 'exchangeId': 'good2', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 },
    ];
    const plan = router.buildExecutionPlan (route, {});
    const good = new StubVenue ('good');
    const bad = new StubVenue ('bad', 1, true);
    const good2 = new StubVenue ('good2');
    const report = await router.execute (plan, { 'good': good, 'bad': bad, 'good2': good2 }, { 'strategy': 'parallel_within_hop', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['steps'][0]['status'], 'filled');
    assert.strictEqual (report['steps'][1]['status'], 'failed');
    assert.strictEqual (report['steps'][2]['status'], 'filled', 'the sibling behind the failure still ran');
    assert.strictEqual (report['errors'].length, 1);
    assert.strictEqual (report['errors'][0]['exchangeId'], 'bad');
    assert.strictEqual (report['halted'], true, 'a failed leg still halts the route after the hop settles');
    assert.strictEqual (report['haltReason'], 'order_failed');
});
test ('best_effort refuses multi-hop and demands both of its acknowledgements', async () => {
    const multiHop = router.buildExecutionPlan (twoHopRoute (), {});
    const venue = new StubVenue ('stub');
    await assert.rejects (async () => { await router.execute (multiHop, { 'stub': venue }, { 'strategy': 'best_effort', 'usdRates': { 'USDT': 1 }, 'acknowledgeDispersion': true, 'maxOrders': 5 }); }, NotSupported);
    const singleHop = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    await assert.rejects (async () => { await router.execute (singleHop, { 'stub': venue }, { 'strategy': 'best_effort', 'usdRates': { 'USDT': 1 }, 'maxOrders': 5 }); }, BadRequest);
    await assert.rejects (async () => { await router.execute (singleHop, { 'stub': venue }, { 'strategy': 'best_effort', 'usdRates': { 'USDT': 1 }, 'acknowledgeDispersion': true }); }, BadRequest);
    assert.deepStrictEqual (venue.calls, []);
});
test ('best_effort stops at maxOrders and never halts', async () => {
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100);
    route['hops'][0]['legs'] = [
        { 'exchangeId': 'a', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 },
        { 'exchangeId': 'b', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 },
        { 'exchangeId': 'c', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 },
    ];
    const plan = router.buildExecutionPlan (route, {});
    const venues = { 'a': new StubVenue ('a'), 'b': new StubVenue ('b', 0.01), 'c': new StubVenue ('c') };
    const report = await router.execute (plan, venues, { 'strategy': 'best_effort', 'usdRates': { 'USDT': 1 }, 'acknowledgeDispersion': true, 'maxOrders': 2 });
    assert.strictEqual (report['ordersPlaced'], 2);
    assert.strictEqual (report['steps'][2]['status'], 'skipped');
    assert.strictEqual (report['steps'][2]['errorCode'], 'max_orders_reached');
    assert.strictEqual (report['halted'], false, 'a 1% fill on leg b does not stop best_effort — that is the whole strategy');
    assert.deepStrictEqual (venues['c'].calls, []);
});
test ('a per-call cap overrides the client-level one, in both directions', () => {
    const client: any = new OrderRouter ({ 'apiKey': 'k', 'maxNotionalUsd': 100 });
    const plan = client.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.005, 100000), { 'slippageBps': 0 });
    const underClientCap = client.checkExecutionPlanSafety (plan, permissiveStubMarkets, { 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (underClientCap[0]['code'], 'notional_exceeds_cap', '500 USD trips the client cap of 100');
    assert.strictEqual (underClientCap[0]['limit'], 100);
    assert.deepStrictEqual (client.checkExecutionPlanSafety (plan, permissiveStubMarkets, { 'usdRates': { 'USDT': 1 }, 'maxNotionalUsd': 1000 }), [], 'a per-call cap of 1000 lets it through');
    const tightened = client.checkExecutionPlanSafety (plan, permissiveStubMarkets, { 'usdRates': { 'USDT': 1 }, 'maxNotionalUsd': 10 });
    assert.strictEqual (tightened[0]['limit'], 10);
    assert.throws (() => client.assertUnderCap (plan['steps'][0], 0.005, 100000, { 'USDT': 1 }, { 'maxNotionalUsd': 100 }), ExchangeError);
    client.assertUnderCap (plan['steps'][0], 0.005, 100000, { 'USDT': 1 }, { 'maxNotionalUsd': 1000 });
});
test ('best_effort derives the hop count from the steps, not from a key the plan may not carry', async () => {
    const complete = router.buildExecutionPlan (twoHopRoute (), {});
    const withoutHopCount: any = {};
    const keys = Object.keys (complete);
    for (let i = 0; i < keys.length; i++) {
        if (keys[i] !== 'hopCount') {
            withoutHopCount[keys[i]] = complete[keys[i]];
        }
    }
    assert.strictEqual (withoutHopCount['hopCount'], undefined, 'the plan really has no hopCount');
    assert.strictEqual (withoutHopCount['steps'].length, 2);
    const venue = new StubVenue ('stub', 0.1);
    await assert.rejects (async () => {
        await router.execute (withoutHopCount, { 'stub': venue }, { 'strategy': 'best_effort', 'usdRates': { 'USDT': 1 }, 'acknowledgeDispersion': true, 'maxOrders': 5 });
    }, NotSupported, 'best_effort across a bridge is refused however the plan reached us');
    assert.deepStrictEqual (venue.calls, [], 'not one order was placed');
});
test ('venueSupportsIoc reads the dictionary of booleans every real exchange declares', async () => {
    const noIoc = new StubVenue ('stub');
    noIoc.features = { 'spot': { 'createOrder': { 'timeInForce': { 'IOC': false, 'FOK': false, 'PO': false, 'GTD': false, 'GTC': true } } } };
    assert.strictEqual (router.venueSupportsIoc (noIoc), false);
    const withIoc = new StubVenue ('stub');
    withIoc.features = { 'spot': { 'createOrder': { 'timeInForce': { 'IOC': true, 'FOK': true, 'PO': true, 'GTD': false, 'GTC': true } } } };
    assert.strictEqual (router.venueSupportsIoc (withIoc), true);
    const silentAboutIoc = new StubVenue ('stub');
    silentAboutIoc.features = { 'spot': { 'createOrder': { 'timeInForce': { 'GTC': true } } } };
    assert.strictEqual (router.venueSupportsIoc (silentAboutIoc), false);
    const silent = new StubVenue ('stub');
    silent.features = {};
    assert.strictEqual (router.venueSupportsIoc (silent), true);
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const refused = await router.execute (plan, { 'stub': noIoc }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (refused['steps'][0]['errorCode'], 'NotSupported');
    assert.deepStrictEqual (noIoc.calls, [], 'an IOC was never sent to a venue that cannot do one');
    const allowed = new StubVenue ('stub');
    allowed.features = noIoc.features;
    const placed = await router.execute (plan, { 'stub': allowed }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'allowMarketOrders': true, 'allowReexecution': true });
    assert.strictEqual (placed['steps'][0]['status'], 'filled');
    assert.deepStrictEqual (allowed.calls, [ 'createOrder:market:buy:0.2' ]);
});
test ('limit_protected keeps the fill from an order the venue canceled on the last poll', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.0002, 100000), { 'slippageBps': 0 });
    const venue = new StubVenue ('stub');
    venue.createdStatus = 'open';
    venue.fetchOrderResults = [ { 'id': 'stub-order', 'status': 'open', 'filled': 0, 'average': 0, 'cost': 0 }, { 'id': 'stub-order', 'status': 'canceled', 'filled': 0.0001, 'average': 100000, 'cost': 10 } ];
    venue.cancelThrows = true;
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'limit_protected', 'usdRates': { 'USDT': 1 }, 'orderTimeoutMs': 2, 'pollIntervalMs': 1 });
    assert.ok (venue.calls.indexOf ('cancelOrder:stub-order') < 0, 'an order the venue already closed is not cancelled again');
    assert.strictEqual (report['steps'][0]['status'], 'partial');
    assert.strictEqual (report['steps'][0]['filledAmount'], 0.0001);
    assert.strictEqual (report['steps'][0]['outAmount'], 0.0001);
    assert.strictEqual (report['steps'][0]['orderId'], 'stub-order');
    assert.deepStrictEqual (report['openOrders'], [], 'nothing is open: the venue closed it');
    const unwind = router.buildUnwindPlan (report);
    assert.strictEqual (unwind['residualCount'], 1, 'a real position must never be invisible to the unwind path');
    assert.strictEqual (unwind['steps'][0]['amount'], 0.0001);
});
test ('limit_protected refuses a non-positive pollIntervalMs before placing anything', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.0002, 100000), { 'slippageBps': 0 });
    for (let i = 0; i < 2; i++) {
        const interval = (i === 0) ? 0 : -1;
        const venue = new StubVenue ('stub');
        venue.createdStatus = 'open';
        let threw = false;
        try {
            await router.execute (plan, { 'stub': venue }, { 'strategy': 'limit_protected', 'usdRates': { 'USDT': 1 }, 'orderTimeoutMs': 4, 'pollIntervalMs': interval });
        } catch (e) {
            threw = true;
        }
        assert.strictEqual (threw, true, 'pollIntervalMs ' + interval.toString () + ' must be refused');
        assert.deepStrictEqual (venue.calls, [], 'and nothing may reach the venue');
    }
    const ok = new StubVenue ('stub');
    ok.createdStatus = 'open';
    ok.fetchOrderResults = [ { 'id': 'stub-order', 'status': 'closed', 'filled': 0.0002, 'average': 100000, 'cost': 20 } ];
    const report = await router.execute (plan, { 'stub': ok }, { 'strategy': 'limit_protected', 'usdRates': { 'USDT': 1 }, 'orderTimeoutMs': 4, 'pollIntervalMs': 1 });
    assert.strictEqual (report['steps'][0]['status'], 'filled');
});
test ('a failure after createOrder still reports the order id and an open order', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.0002, 100000), { 'slippageBps': 0 });
    const venue = new StubVenue ('stub');
    venue.createdStatus = 'open';
    venue.fetchOrderThrows = true;
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'limit_protected', 'usdRates': { 'USDT': 1 }, 'orderTimeoutMs': 4, 'pollIntervalMs': 1 });
    assert.strictEqual (report['steps'][0]['status'], 'outcome_unknown');
    assert.strictEqual (report['haltReason'], 'outcome_unknown', 'and the halt names the ambiguity rather than claiming an outright failure');
    assert.strictEqual (report['steps'][0]['orderId'], 'stub-order', 'the id is captured the instant createOrder returns, not after the read');
    assert.strictEqual (report['openOrders'].length, 1, 'a live order the caller cannot see is the worst outcome there is');
    assert.strictEqual (report['openOrders'][0]['orderId'], 'stub-order');
    assert.strictEqual (report['openOrders'][0]['exchangeId'], 'stub');
    assert.strictEqual (report['openOrders'][0]['reason'], 'outcome_unknown');
    const other = new StubVenue ('stub');
    other.createdStatus = 'open';
    const overCap = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.0002, 100000), { 'slippageBps': 0 });
    const okReport = await router.execute (overCap, { 'stub': other }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (okReport['steps'][0]['orderId'], 'stub-order');
    assert.ok (other.calls.indexOf ('cancelOrder:stub-order') !== -1, 'a resting order is cancelled, not merely noted');
    assert.strictEqual (okReport['openOrders'].length, 0, 'the cancel and the re-read settled it');
});
test ('a resting order on an immediate path is cancelled, and a cancel that fails halts the route', async () => {
    const strategies = [ 'sequential', 'parallel_within_hop', 'best_effort' ];
    for (let i = 0; i < strategies.length; i++) {
        const strategy = strategies[i];
        const options: any = { 'strategy': strategy, 'usdRates': { 'USDT': 1 } };
        if (strategy === 'best_effort') {
            options['acknowledgeDispersion'] = true;
            options['maxOrders'] = 4;
        }
        const venue = new StubVenue ('stub');
        venue.createdStatus = 'open';
        venue.fetchOrderResults = [ { 'id': 'stub-order', 'status': 'canceled', 'filled': 0.0001, 'average': 100000, 'cost': 10 } ];
        const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.0002, 100000), { 'slippageBps': 0 });
        const report = await router.execute (plan, { 'stub': venue }, options);
        assert.ok (venue.calls.indexOf ('cancelOrder:stub-order') !== -1, strategy + ': the resting order is cancelled');
        assert.strictEqual (report['openOrders'].length, 0, strategy + ': nothing is left resting');
        assert.strictEqual (report['steps'][0]['filledAmount'], 0.0001, strategy + ': the fill observed AFTER the cancel is the one reported');
        assert.strictEqual (report['steps'][0]['status'], 'partial', strategy + ': a real partial fill, not an unknown');
        const stubborn = new StubVenue ('stub');
        stubborn.createdStatus = 'open';
        stubborn.cancelThrows = true;
        const plan2 = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.0002, 100000), { 'slippageBps': 0 });
        const failed = await router.execute (plan2, { 'stub': stubborn }, options);
        assert.strictEqual (failed['steps'][0]['status'], 'outcome_unknown', strategy + ': an uncancellable resting order is never a settled step');
        assert.strictEqual (failed['openOrders'].length, 1, strategy + ': the operator is told what is still live');
        assert.strictEqual (failed['openOrders'][0]['orderId'], 'stub-order');
        assert.strictEqual (failed['openOrders'][0]['reason'], 'cancel_failed');
        const ghost = new StubVenue ('stub');
        ghost.createdStatus = 'open';
        ghost.fetchOrderResults = [ { 'id': 'stub-order', 'status': 'open', 'filled': 0, 'average': 0, 'cost': 0 } ];
        const plan3 = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.0002, 100000), { 'slippageBps': 0 });
        const stillOpen = await router.execute (plan3, { 'stub': ghost }, options);
        assert.strictEqual (stillOpen['steps'][0]['status'], 'outcome_unknown', strategy + ': a cancel the venue ignored leaves the outcome unknown');
        assert.strictEqual (stillOpen['openOrders'].length, 1);
        assert.strictEqual (stillOpen['openOrders'][0]['reason'], 'still_open');
    }
});
test ('a plan carries its age, and a stale one is refused only when asked', async () => {
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100);
    route['calculatedAt'] = 1000000;
    const plan = router.buildExecutionPlan (route, {});
    const pinned = new OrderRouter ({ 'apiKey': 'k' });
    (pinned as any).nowMs = () => 1060000;
    const opts = { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'allowReexecution': true };
    const venue = new StubVenue ('stub');
    const report = await pinned.execute (plan, { 'stub': venue }, opts);
    assert.strictEqual (report['planAgeMs'], 60000, 'the age is on the report whether or not it is checked');
    assert.strictEqual (report['steps'][0]['status'], 'filled', 'and nothing is refused by default');
    const strict = new StubVenue ('stub');
    await assert.rejects (async () => await pinned.execute (plan, { 'stub': strict }, { ...opts, 'maxPlanAgeMs': 30000 }), /older than maxPlanAgeMs/);
    assert.deepStrictEqual (strict.calls, [], 'refused before anything reached the venue');
    const ok = new StubVenue ('stub');
    const passed = await pinned.execute (plan, { 'stub': ok }, { ...opts, 'maxPlanAgeMs': 120000 });
    assert.strictEqual (passed['steps'][0]['status'], 'filled');
    const undated = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const undatedReport = await pinned.execute (undated, { 'stub': new StubVenue ('stub') }, opts);
    assert.strictEqual (undatedReport['planAgeMs'], -1, 'unknown is -1, never 0: 0 would read as fresh');
    await assert.rejects (async () => await pinned.execute (undated, { 'stub': new StubVenue ('stub') }, { ...opts, 'maxPlanAgeMs': 30000 }), /carries no calculatedAt/);
});
test ('an unknown strategy is refused even in dry run', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    await assert.rejects (async () => { await router.execute (plan, {}, { 'strategy': 'yolo' }); }, BadRequest);
});
test ('atomic_ish demands the whole route pre-funded', async () => {
    const plan = router.buildExecutionPlan (twoHopRoute (), {});
    const poor = new StubVenue ('stub');
    const rich = await router.execute (plan, { 'stub': poor }, { 'strategy': 'atomic_ish', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (rich['ordersPlaced'], 2, 'a pre-funded route runs end to end');
    const broke = new StubVenue ('stub');
    broke.fetchBalance = (async () => ({ 'free': { 'USDT': 1, 'BTC': 0 } })) as any;
    await assert.rejects (async () => { await router.execute (plan, { 'stub': broke }, { 'strategy': 'atomic_ish', 'usdRates': { 'USDT': 1 } }); }, ExchangeError);
});
function recordingRouter (config: any, body: any): any {
    const r: any = new OrderRouter (config);
    r.lastUrl = '';
    r.lastMethod = '';
    r.lastBody = {};
    r.request = async (url: string, method: string = 'GET', requestBody: any = {}): Promise<any> => {
        r.lastUrl = url;
        r.lastMethod = method;
        r.lastBody = requestBody;
        return body;
    };
    return r;
}
test ('fetchRoute refuses neither-or-both amounts before touching the network', async () => {
    const recorder = recordingRouter ({ 'apiKey': 'k' }, {});
    await assert.rejects (async () => { await recorder.fetchRoute ('USDT', 'BTC', {}); }, BadRequest);
    await assert.rejects (async () => { await recorder.fetchRoute ('USDT', 'BTC', { 'amountIn': 1, 'amountOut': 1 }); }, BadRequest);
    assert.strictEqual (recorder.lastUrl, '', 'neither reached the wire');
});
test ('fetchRoute builds a deterministic query', async () => {
    const recorder = recordingRouter ({ 'apiKey': 'k', 'baseUrl': 'https://example.test/api/' }, { 'hops': [] });
    await recorder.fetchRoute ('usdt', 'btc', { 'amountIn': 0.001, 'strategy': 'split_capped', 'maxVenues': 3, 'exchanges': [ 'binance', 'kraken' ], 'certified': true });
    assert.strictEqual (recorder.lastUrl, 'https://example.test/api/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true');
    assert.strictEqual (recorder.lastMethod, 'GET', 'a request carrying no holdings stays a cacheable, linkable GET');
});
test ('a route carrying balances is POSTed, and the holdings never appear in the url', async () => {
    const recorder = recordingRouter ({ 'apiKey': 'k', 'baseUrl': 'https://example.test/api' }, { 'hops': [], 'balancesApplied': 'binance.BTC:1,binance.USDT:1000' });
    await recorder.fetchRoute ('usdt', 'btc', { 'amountIn': 10, 'balances': 'binance.USDT:1000,binance.BTC:1', 'certified': true, 'maxVenues': 2 });
    assert.strictEqual (recorder.lastMethod, 'POST');
    assert.strictEqual (recorder.lastUrl, 'https://example.test/api/route', 'no query string at all');
    assert.strictEqual (recorder.lastUrl.indexOf ('balances'), -1, 'the holdings are not in the url');
    assert.strictEqual (recorder.lastUrl.indexOf ('1000'), -1, 'nor is any amount from them');
    assert.strictEqual (recorder.lastBody['from'], 'USDT');
    assert.strictEqual (recorder.lastBody['to'], 'BTC');
    assert.strictEqual (recorder.lastBody['balances'], 'binance.USDT:1000,binance.BTC:1');
    assert.strictEqual (recorder.lastBody['amountIn'], 10);
    assert.strictEqual (recorder.lastBody['certified'], true);
    assert.strictEqual (recorder.lastBody['maxVenues'], 2);
});
test ('an empty-string balances value is still holdings, and still goes by POST', async () => {
    const recorder = recordingRouter ({ 'apiKey': 'k', 'baseUrl': 'https://example.test/api' }, { 'hops': [], 'balanceEntryCount': 0 });
    await recorder.fetchRoute ('usdt', 'btc', { 'amountIn': 10, 'balances': '' });
    assert.strictEqual (recorder.lastMethod, 'POST');
    assert.strictEqual (recorder.lastBody['balances'], '');
});
test ('a router that ignored the balances is caught, including when the wallet is empty', async () => {
    const legacyNonEmpty = recordingRouter ({ 'apiKey': 'k' }, { 'hops': [] });
    await assert.rejects (async () => { await legacyNonEmpty.fetchRoute ('USDT', 'BTC', { 'amountIn': 10, 'balances': 'binance.USDT:1000' }); }, ExchangeError, 'a non-empty wallet the server ignored');
    const legacyEmpty = recordingRouter ({ 'apiKey': 'k' }, { 'hops': [] });
    await assert.rejects (async () => { await legacyEmpty.fetchRoute ('USDT', 'BTC', { 'amountIn': 10, 'balances': '' }); }, ExchangeError, 'an EMPTY wallet the server ignored — the case that used to be skipped');
    const current = recordingRouter ({ 'apiKey': 'k' }, { 'hops': [], 'balanceEntryCount': 0 });
    const route = await current.fetchRoute ('USDT', 'BTC', { 'amountIn': 10, 'balances': '' });
    assert.strictEqual (route['clientRequestedTo'], 'BTC');
    const opted = recordingRouter ({ 'apiKey': 'k' }, { 'hops': [] });
    await opted.fetchRoute ('USDT', 'BTC', { 'amountIn': 10, 'balances': '', 'requireBalancesApplied': false });
    const noBalances = recordingRouter ({ 'apiKey': 'k' }, { 'hops': [] });
    await noBalances.fetchRoute ('USDT', 'BTC', { 'amountIn': 10 });
    assert.strictEqual (noBalances.lastMethod, 'GET');
});
test ('a caller-chosen audit id travels as x-request-id', async () => {
    const stub = stubFetch (200, JSON.stringify ({ 'hops': [] }), {});
    try {
        const r1 = new OrderRouter ({ 'apiKey': 'k', 'baseUrl': 'https://example.test/api' });
        await r1.fetchRoute ('USDT', 'BTC', { 'amountIn': 10, 'requestId': 'caller-chosen-id' });
        assert.strictEqual (stub.calls[0]['options']['headers']['x-request-id'], 'caller-chosen-id');
        assert.strictEqual (stub.calls[0]['url'].indexOf ('requestId'), -1);
    } finally {
        stub.restore ();
    }
    const tooLong = stubFetch (200, JSON.stringify ({ 'hops': [] }), {});
    try {
        const r = new OrderRouter ({ 'apiKey': 'k', 'baseUrl': 'https://example.test/api' });
        let id = '';
        for (let i = 0; i < 201; i++) { id = id + 'x'; }
        await r.fetchRoute ('USDT', 'BTC', { 'amountIn': 10, 'requestId': id });
        assert.strictEqual (tooLong.calls[0]['options']['headers']['x-request-id'], undefined);
    } finally {
        tooLong.restore ();
    }
});
test ('fetchRouteWithBalances skips zeros, sorts largest first and reports what it dropped', async () => {
    const recorder = recordingRouter ({ 'apiKey': 'k' }, { 'hops': [], 'balancesApplied': 'stub.BTC:1,stub.USDT:1000' });
    const route = await recorder.fetchRouteWithBalances ('USDT', 'BTC', { 'stub': new StubVenue ('stub') }, { 'amountIn': 10 });
    assert.strictEqual (route['balancesUsed'], 'stub.USDT:1000,stub.BTC:1', 'largest first, and the ZERO holding is gone');
    assert.deepStrictEqual (route['balancesDropped'], []);
    assert.strictEqual (recorder.lastMethod, 'POST');
    assert.strictEqual (recorder.lastBody['balances'], 'stub.USDT:1000,stub.BTC:1');
    assert.strictEqual (recorder.lastUrl.indexOf ('balances'), -1);
});
test ('fetchRouteWithBalances refuses a route computed against balances the router ignored', async () => {
    const silent = recordingRouter ({ 'apiKey': 'k' }, { 'hops': [] });
    await assert.rejects (async () => { await silent.fetchRouteWithBalances ('USDT', 'BTC', { 'stub': new StubVenue ('stub') }, { 'amountIn': 10 }); }, ExchangeError);
    const opted = recordingRouter ({ 'apiKey': 'k' }, { 'hops': [] });
    const route = await opted.fetchRouteWithBalances ('USDT', 'BTC', { 'stub': new StubVenue ('stub') }, { 'amountIn': 10, 'requireBalancesApplied': false });
    assert.strictEqual (route['balancesUsed'], 'stub.USDT:1000,stub.BTC:1');
});
test ('fetchRouteWithBalances trims to the router 64-entry cap, dropping the smallest', async () => {
    const recorder = recordingRouter ({ 'apiKey': 'k' }, { 'hops': [], 'balancesApplied': 'x' });
    const many = new StubVenue ('stub');
    const free: any = {};
    for (let i = 0; i < 70; i++) {
        free['C' + i.toString ()] = i + 1;
    }
    many.fetchBalance = (async () => ({ 'free': free })) as any;
    const route = await recorder.fetchRouteWithBalances ('USDT', 'BTC', { 'stub': many }, { 'amountIn': 10 });
    assert.strictEqual (route['balancesDropped'].length, 6);
    assert.strictEqual (route['balancesUsed'].split (',').length, 64);
    for (let i = 0; i < route['balancesDropped'].length; i++) {
        assert.strictEqual (route['balancesDropped'][i]['reason'], 'entry_cap');
        assert.ok (route['balancesDropped'][i]['amount'] <= 6, 'the six smallest holdings are the ones that went');
    }
});
function stubRouteFetch () {
    const realFetch = globalThis.fetch;
    let count = 0;
    let lastUrl = '';
    (globalThis as any).fetch = async (url: any) => {
        count = count + 1;
        lastUrl = (url === undefined) ? '' : url.toString ();
        const answer = oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100);
        answer['balancesApplied'] = 'stub.BTC:1,stub.USDT:1000';
        return { 'ok': true, 'status': 200, 'headers': { 'get': () => null }, 'text': async () => JSON.stringify (answer) } as any;
    };
    return { 'restore': () => { globalThis.fetch = realFetch; }, 'count': () => count, 'lastUrl': () => lastUrl };
}
function stubFetch (status: number, bodyText: string, headers: any = {}) {
    const realFetch = globalThis.fetch;
    const calls: any[] = [];
    (globalThis as any).fetch = async (url: any, options: any) => {
        calls.push ({ 'url': url, 'options': options });
        return {
            'status': status,
            'headers': { 'get': (name: string) => {
                const value = headers[name];
                return (value === undefined) ? null : value;
            } },
            'text': async () => bodyText,
        };
    };
    return { calls, 'restore': () => { (globalThis as any).fetch = realFetch; } };
}
const COLD = JSON.stringify ({ 'error': 'cache is cold', 'reason': 'cache_cold', 'bookCount': 12, 'freshCount': 0, 'staleCount': 12, 'minFreshBooksForReady': 1 });
test ('a cold cache is ExchangeNotAvailable, carrying the counts and the retry interval', async () => {
    const stub = stubFetch (503, COLD, { 'retry-after': '5' });
    try {
        const r = new OrderRouter ({ 'apiKey': 'k' });
        await assert.rejects (async () => { await r.fetchRoute ('USDT', 'BTC', { 'amountIn': 10 }); }, (e: any) => {
            assert.strictEqual (e.constructor.name, 'ExchangeNotAvailable');
            assert.ok (e.message.indexOf ('0 of 12 books fresh') >= 0, e.message);
            assert.ok (e.message.indexOf ('retry after 5s') >= 0, e.message);
            return true;
        });
    } finally {
        stub.restore ();
    }
});
test ('a cold cache never borrows the rate-limit window as its retry interval', async () => {
    const stub = stubFetch (503, COLD, { 'x-ratelimit-reset': '59' });
    try {
        const r = new OrderRouter ({ 'apiKey': 'k' });
        await assert.rejects (async () => { await r.fetchRoute ('USDT', 'BTC', { 'amountIn': 10 }); }, (e: any) => {
            assert.strictEqual (e.constructor.name, 'ExchangeNotAvailable');
            assert.ok (e.message.indexOf ('0 of 12 books fresh') >= 0, e.message);
            assert.strictEqual (e.message.indexOf ('retry after'), -1, e.message);
            return true;
        });
    } finally {
        stub.restore ();
    }
});
test ('the stream handshake maps 403 the same way the REST path does', async () => {
    const r = new OrderRouter ({});
    const forbidden = r.streamHandshakeError ('Unexpected server response: 403');
    assert.strictEqual (forbidden.constructor.name, 'PermissionDenied');
    assert.ok (forbidden.message.indexOf ('IPv4') >= 0, forbidden.message);
    const unauthorized = r.streamHandshakeError ('Unexpected server response: 401');
    assert.strictEqual (unauthorized.constructor.name, 'AuthenticationError');
    const throttled = r.streamHandshakeError ('Unexpected server response: 429');
    assert.strictEqual (throttled.constructor.name, 'RateLimitExceeded');
});
test ('a 403 is the ipv4-only refusal, not an authentication failure', async () => {
    const stub = stubFetch (403, JSON.stringify ({ 'error': 'ipv4_only' }), {});
    try {
        const r = new OrderRouter ({});
        await assert.rejects (async () => { await r.fetchRoute ('USDT', 'BTC', { 'amountIn': 10 }); }, (e: any) => {
            assert.strictEqual (e.constructor.name, 'PermissionDenied');
            assert.ok (e.message.indexOf ('IPv4') >= 0, e.message);
            return true;
        });
    } finally {
        stub.restore ();
    }
});
test ('a 429 names how long to wait, falling back to the window rollover', async () => {
    const stub = stubFetch (429, JSON.stringify ({ 'error': 'rate limit exceeded' }), { 'retry-after': '30' });
    try {
        const r1 = new OrderRouter ({ 'apiKey': 'k' });
        await assert.rejects (async () => { await r1.fetchRoute ('USDT', 'BTC', { 'amountIn': 10 }); }, (e: any) => {
            assert.strictEqual (e.constructor.name, 'RateLimitExceeded');
            assert.ok (e.message.indexOf ('retry after 30s') >= 0, e.message);
            return true;
        });
    } finally {
        stub.restore ();
    }
    const fallback = stubFetch (429, JSON.stringify ({ 'error': 'rate limit exceeded' }), { 'x-ratelimit-reset': '59' });
    try {
        const r = new OrderRouter ({ 'apiKey': 'k' });
        await assert.rejects (async () => { await r.fetchRoute ('USDT', 'BTC', { 'amountIn': 10 }); }, (e: any) => {
            assert.ok (e.message.indexOf ('retry after 59s') >= 0, e.message);
            return true;
        });
    } finally {
        fallback.restore ();
    }
});
test ('a not_ready readiness probe is an ANSWER, not an exception', async () => {
    const body = JSON.stringify ({ 'status': 'not_ready', 'bookCount': 12, 'freshCount': 0, 'staleCount': 12, 'minFreshBooksForReady': 1 });
    const stub = stubFetch (503, body, {});
    try {
        const r = new OrderRouter ({ 'apiKey': 'k' });
        const readiness = await r.fetchReadiness ();
        assert.strictEqual (readiness['status'], 'not_ready');
        assert.strictEqual (readiness['freshCount'], 0);
        assert.strictEqual (stub.calls[0]['url'], OrderRouter.DEFAULT_BASE_URL + '/ready');
    } finally {
        stub.restore ();
    }
});
test ('the read-only endpoints each hit their own path and unwrap their own envelope', async () => {
    const r = new OrderRouter ({ 'apiKey': 'k', 'baseUrl': 'https://example.test/api' });
    let stub = stubFetch (200, JSON.stringify ({ 'status': 'ok', 'uptimeSec': 12.5 }), {});
    try {
        const health = await r.fetchHealth ();
        assert.strictEqual (health['status'], 'ok');
        assert.strictEqual (stub.calls[0]['url'], 'https://example.test/api/health');
    } finally {
        stub.restore ();
    }
    stub = stubFetch (200, JSON.stringify ({ 'version': '2.0.0', 'commit': 'abc' }), {});
    try {
        const version = await r.fetchVersion ();
        assert.strictEqual (version['commit'], 'abc');
        assert.strictEqual (stub.calls[0]['url'], 'https://example.test/api/version');
    } finally {
        stub.restore ();
    }
    stub = stubFetch (200, JSON.stringify ({ 'symbols': [ 'BTC/USDT', 'ETH/USDT' ] }), {});
    try {
        const symbols = await r.fetchSymbols ();
        assert.deepStrictEqual (symbols, [ 'BTC/USDT', 'ETH/USDT' ], 'the envelope is unwrapped');
        assert.strictEqual (stub.calls[0]['url'], 'https://example.test/api/symbols');
    } finally {
        stub.restore ();
    }
    stub = stubFetch (200, JSON.stringify ({ 'exchanges': [ { 'exchangeId': 'binance', 'connected': true } ] }), {});
    try {
        const venues = await r.fetchExchangesStatus ();
        assert.strictEqual (venues.length, 1);
        assert.strictEqual (venues[0]['exchangeId'], 'binance');
        assert.strictEqual (stub.calls[0]['url'], 'https://example.test/api/exchanges/status');
    } finally {
        stub.restore ();
    }
});
test ('a cached book encodes the symbol as ONE path segment', async () => {
    const stub = stubFetch (200, JSON.stringify ({ 'bids': [], 'asks': [] }), {});
    try {
        const r1 = new OrderRouter ({ 'apiKey': 'k', 'baseUrl': 'https://example.test/api' });
        await r1.fetchCachedOrderBook ('binance', 'BTC/USDT');
        assert.strictEqual (stub.calls[0]['url'], 'https://example.test/api/orderbook/binance/BTC%2FUSDT');
    } finally {
        stub.restore ();
    }
    const r = new OrderRouter ({ 'apiKey': 'k' });
    await assert.rejects (async () => { await r.fetchCachedOrderBook ('binance', ''); }, ArgumentsRequired);
});
test ('a keyless client sends no x-api-key header at all, rather than an empty one', async () => {
    const stub = stubFetch (200, JSON.stringify ({ 'hops': [] }), {});
    try {
        const r = new OrderRouter ({ 'baseUrl': 'https://example.test/api' });
        await r.fetchRoute ('USDT', 'BTC', { 'amountIn': 10 });
        const headers = stub.calls[0]['options']['headers'];
        assert.strictEqual ('x-api-key' in headers, false, 'the header is omitted entirely');
        assert.strictEqual (headers['Accept'], 'application/json', 'the rest of the headers are untouched');
    } finally {
        stub.restore ();
    }
});
test ('userAgent is sent as User-Agent only when configured', async () => {
    const stub = stubFetch (200, JSON.stringify ({ 'hops': [] }), {});
    try {
        const r1 = new OrderRouter ({ 'baseUrl': 'https://example.test/api' });
        assert.strictEqual (r1.userAgent, '');
        await r1.fetchRoute ('USDT', 'BTC', { 'amountIn': 10 });
        const headers = stub.calls[0]['options']['headers'];
        assert.strictEqual ('User-Agent' in headers, false, 'no User-Agent override by default');
    } finally {
        stub.restore ();
    }
    const uaStub = stubFetch (200, JSON.stringify ({ 'hops': [] }), {});
    try {
        const r = new OrderRouter ({ 'baseUrl': 'https://example.test/api', 'userAgent': 'ccxt-mcp/1.0.0 (ccxt 4.0.0)' });
        assert.strictEqual (r.userAgent, 'ccxt-mcp/1.0.0 (ccxt 4.0.0)');
        await r.fetchRoute ('USDT', 'BTC', { 'amountIn': 10 });
        const headers = uaStub.calls[0]['options']['headers'];
        assert.strictEqual (headers['User-Agent'], 'ccxt-mcp/1.0.0 (ccxt 4.0.0)');
    } finally {
        uaStub.restore ();
    }
});
test ('a POST carries a JSON body and the key, a GET carries no body at all', async () => {
    const stub = stubFetch (200, JSON.stringify ({ 'hops': [] }), {});
    try {
        const r1 = new OrderRouter ({ 'apiKey': 'secret-key', 'baseUrl': 'https://example.test/api' });
        await r1.fetchRoute ('USDT', 'BTC', { 'amountIn': 10, 'balances': 'binance.USDT:1000', 'requireBalancesApplied': false });
        const options = stub.calls[0]['options'];
        assert.strictEqual (options['method'], 'POST');
        assert.strictEqual (options['headers']['Content-Type'], 'application/json');
        assert.strictEqual (options['headers']['x-api-key'], 'secret-key');
        const sent = JSON.parse (options['body']);
        assert.strictEqual (sent['balances'], 'binance.USDT:1000');
        assert.strictEqual (stub.calls[0]['url'].indexOf ('balances'), -1, 'and never in the url');
    } finally {
        stub.restore ();
    }
    const getStub = stubFetch (200, JSON.stringify ({ 'hops': [] }), {});
    try {
        const r = new OrderRouter ({ 'apiKey': 'secret-key', 'baseUrl': 'https://example.test/api' });
        await r.fetchRoute ('USDT', 'BTC', { 'amountIn': 10 });
        const options = getStub.calls[0]['options'];
        assert.strictEqual (options['method'], 'GET');
        assert.strictEqual (options['body'], undefined);
    } finally {
        getStub.restore ();
    }
});
class FakeSocket {
    url: string;
    options: any;
    closedWith: any[];
    onopen: any;
    onmessage: any;
    onerror: any;
    onclose: any;
    constructor (url: string, options: any) {
        this.url = url;
        this.options = options;
        this.closedWith = [];
        FakeSocket.last = this;
    }
    static last: FakeSocket;
    close (code: any = undefined) {
        this.closedWith.push (code);
    }
    deliver (payload: any) {
        this.onmessage ({ 'data': JSON.stringify (payload) });
    }
    shut (code: number) {
        this.onclose ({ 'code': code });
    }
}
async function socketOpened (): Promise<FakeSocket> {
    await new Promise ((resolve) => setTimeout (resolve, 0));
    return FakeSocket.last;
}
function streamingRouter (config: any = {}) {
    const merged: any = { 'apiKey': 'k', 'baseUrl': 'https://example.test/api' };
    const keys = Object.keys (config);
    for (let i = 0; i < keys.length; i++) {
        merged[keys[i]] = config[keys[i]];
    }
    const streamer = new OrderRouter (merged);
    streamer.webSocketImpl = FakeSocket;
    return streamer;
}
test ('streamUrl upgrades the scheme and carries the route grammar unchanged', () => {
    const streamer = streamingRouter ();
    const url = streamer.streamUrl ('usdt', 'btc', { 'amountIn': 0.001, 'strategy': 'split_capped', 'maxVenues': 3, 'exchanges': [ 'binance', 'kraken' ], 'certified': true });
    assert.strictEqual (url, 'wss://example.test/api/stream/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true');
    const insecure = streamingRouter ({ 'baseUrl': 'http://localhost:8080' });
    assert.strictEqual (insecure.streamUrl ('USDT', 'BTC', { 'amountIn': 1 }).indexOf ('ws://localhost:8080/stream/route?'), 0);
    assert.strictEqual (url.indexOf ('includeQuotes'), -1);
});
test ('the stream handshake carries userAgent only when configured', async () => {
    const plain = streamingRouter ();
    const watchingPlain = plain.watchRoute ('USDT', 'BTC', { 'amountIn': 10 }, () => 'stop');
    const plainSocket = await socketOpened ();
    assert.strictEqual ('User-Agent' in plainSocket.options['headers'], false, 'no User-Agent override by default');
    plainSocket.onopen ();
    plainSocket.deliver ({ 'hops': [] });
    await watchingPlain;
    const configured = streamingRouter ({ 'userAgent': 'ccxt-mcp/1.0.0 (ccxt 4.0.0)' });
    const watching = configured.watchRoute ('USDT', 'BTC', { 'amountIn': 10 }, () => 'stop');
    const socket = await socketOpened ();
    assert.strictEqual (socket.options['headers']['User-Agent'], 'ccxt-mcp/1.0.0 (ccxt 4.0.0)');
    socket.onopen ();
    socket.deliver ({ 'hops': [] });
    await watching;
});
test ('the stream refuses what the endpoint refuses, before opening a socket', () => {
    const streamer = streamingRouter ();
    assert.throws (() => streamer.streamUrl ('USDT', 'BTC', { 'amountIn': 1, 'balances': 'binance.USDT:1000' }), BadRequest);
    assert.throws (() => streamer.streamUrl ('USDT', 'BTC', { 'amountIn': 1, 'balanceMode': 'require' }), BadRequest);
    assert.throws (() => streamer.streamUrl ('USDT', 'BTC', {}), BadRequest);
    assert.throws (() => streamer.streamUrl ('USDT', 'BTC', { 'amountIn': 1, 'amountOut': 1 }), BadRequest);
    assert.throws (() => streamer.streamUrl ('', 'BTC', { 'amountIn': 1 }), ArgumentsRequired);
});
test ('every pushed frame is stamped and handed to the hook, and stop closes cleanly', async () => {
    const streamer = streamingRouter ();
    const seen: any[] = [];
    const watching = streamer.watchRoute ('usdt', 'btc', { 'amountIn': 10, 'requireFullFill': true }, (route: any) => {
        seen.push (route);
        return (seen.length === 2) ? 'stop' : 'continue';
    });
    const socket = await socketOpened ();
    assert.strictEqual (socket.options['headers']['x-api-key'], 'k');
    socket.onopen ();
    socket.deliver ({ 'hops': [], 'fillRatio': 1 });
    socket.deliver ({ 'hops': [], 'fillRatio': 0.5 });
    const last = await watching;
    assert.strictEqual (seen.length, 2, 'the hook stopped the stream and was not called again');
    assert.strictEqual (seen[0]['clientRequestedFrom'], 'USDT');
    assert.strictEqual (seen[0]['clientRequestedTo'], 'BTC');
    assert.strictEqual (seen[0]['clientRequestedRequireFullFill'], true);
    assert.strictEqual (last['fillRatio'], 0.5, 'the last route seen is returned');
    assert.deepStrictEqual (socket.closedWith, [ 1000 ], 'a caller-requested stop is a clean close');
});
test ('a 1008 close is the same refusal a 400 is over REST', async () => {
    const streamer = streamingRouter ();
    const watching = streamer.watchRoute ('USDT', 'BTC', { 'amountOut': 1 }, () => 'continue');
    const socket = await socketOpened ();
    socket.onopen ();
    socket.deliver ({ 'error': 'exact_out_multi_hop_unsupported' });
    socket.shut (1008);
    await assert.rejects (async () => { await watching; }, (e: any) => {
        assert.strictEqual (e.constructor.name, 'BadRequest');
        assert.ok (e.message.indexOf ('exact_out_multi_hop_unsupported') >= 0, e.message);
        return true;
    });
});
test ('a 1013 close is a cold cache, and says so the same way a 503 does', async () => {
    const streamer = streamingRouter ();
    const watching = streamer.watchRoute ('USDT', 'BTC', { 'amountIn': 10 }, () => 'continue');
    const socket = await socketOpened ();
    socket.onopen ();
    socket.deliver ({ 'error': 'cache is cold', 'reason': 'cache_cold', 'bookCount': 12, 'freshCount': 0, 'minFreshBooksForReady': 1 });
    socket.shut (1013);
    await assert.rejects (async () => { await watching; }, (e: any) => {
        assert.strictEqual (e.constructor.name, 'ExchangeNotAvailable');
        assert.ok (e.message.indexOf ('0 of 12 books fresh') >= 0, e.message);
        return true;
    });
});
test ('an ordinary close ends the watch, an unexpected one raises', async () => {
    const streamer = streamingRouter ();
    const watching = streamer.watchRoute ('USDT', 'BTC', { 'amountIn': 10 }, () => 'continue');
    let socket = await socketOpened ();
    socket.onopen ();
    socket.deliver ({ 'hops': [], 'fillRatio': 1 });
    socket.shut (1000);
    const last = await watching;
    assert.strictEqual (last['fillRatio'], 1, 'the last route survives a clean close');
    const abrupt = streamingRouter ();
    const failing = abrupt.watchRoute ('USDT', 'BTC', { 'amountIn': 10 }, () => 'continue');
    socket = await socketOpened ();
    socket.onopen ();
    socket.shut (1011);
    await assert.rejects (async () => { await failing; }, (e: any) => {
        assert.strictEqual (e.constructor.name, 'ExchangeNotAvailable');
        assert.ok (e.message.indexOf ('1011') >= 0, e.message);
        return true;
    });
});
test ('a hook that throws stops the stream instead of being swallowed', async () => {
    const streamer = streamingRouter ();
    const watching = streamer.watchRoute ('USDT', 'BTC', { 'amountIn': 10 }, () => { throw new Error ('the caller has a bug'); });
    const socket = await socketOpened ();
    socket.onopen ();
    socket.deliver ({ 'hops': [] });
    await assert.rejects (async () => { await watching; }, /the caller has a bug/);
    assert.strictEqual (socket.closedWith.length, 1, 'and the socket is not left open');
});
test ('watchRoute refuses to open a socket with nowhere to put the frames', async () => {
    const streamer = streamingRouter ();
    await assert.rejects (async () => { await streamer.watchRoute ('USDT', 'BTC', { 'amountIn': 10 }); }, ArgumentsRequired);
});
test ('formatNumber never emits exponent notation', () => {
    assert.strictEqual (router.formatNumber (0.0000001), '0.0000001');
    assert.throws (() => router.formatNumber (1e21), BadRequest, 'refused rather than rendered as 1e+21 in one language and not the others');
    assert.strictEqual (router.formatNumber (0), '0');
    assert.strictEqual (router.formatNumber (1000000), '1000000');
    assert.strictEqual (router.formatNumber (0.5), '0.5');
    assert.strictEqual (router.formatNumber (1e-15), '0');
});
test ('a createOrder that times out is outcome-unknown, not a plain failure', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100), {});
    const venue = new StubVenue ('stub');
    venue.timeoutCreate = true;
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['steps'][0]['status'], 'outcome_unknown');
    assert.strictEqual (report['steps'][0]['errorCode'], 'RequestTimeout');
    assert.strictEqual (report['openOrders'].length, 1, 'an operator must be told an order may be live');
    assert.strictEqual (report['openOrders'][0]['reason'], 'placement_unconfirmed');
    assert.strictEqual (report['openOrders'][0]['orderId'], '');
    assert.strictEqual (report['openOrders'][0]['exchangeId'], 'stub');
    assert.strictEqual (report['halted'], true);
});
test ('a definite rejection stays a plain failure and reports no open order', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100), {});
    const venue = new StubVenue ('stub', 1, true);
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['steps'][0]['status'], 'failed');
    assert.strictEqual (report['openOrders'].length, 0);
});
test ('a failure BEFORE dispatch records no open order', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100), {});
    const venue = new StubVenue ('stub');
    venue.amountToPrecision = () => '0';
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['steps'][0]['errorCode'], 'rounded_to_zero');
    assert.strictEqual (report['openOrders'].length, 0);
    assert.deepStrictEqual (venue.calls, [], 'nothing was dispatched');
});
test ('a venue that omits filled is re-read, not guessed at', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100), {});
    const venue = new StubVenue ('stub');
    venue.omitFillFields = true;
    venue.fetchOrderResults = [ { 'id': 'stub-order', 'status': 'closed', 'filled': 0.1, 'average': 100, 'cost': 10 } ];
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.ok (venue.calls.indexOf ('fetchOrder:stub-order') !== -1, 'the immediate path must confirm the fill');
    assert.strictEqual (report['steps'][0]['status'], 'filled');
    assert.strictEqual (report['steps'][0]['filledAmount'], 0.1);
    assert.strictEqual (report['steps'][0]['filledKnown'], true);
});
test ('a fill that stays unknown after the re-read halts instead of reconciling on a guess', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100), {});
    const venue = new StubVenue ('stub');
    venue.omitFillFields = true;
    venue.fetchOrderResults = [ { 'id': 'stub-order', 'status': 'closed' } ];
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['steps'][0]['status'], 'outcome_unknown');
    assert.strictEqual (report['steps'][0]['filledKnown'], false);
    assert.strictEqual (report['halted'], true);
    assert.strictEqual (report['haltReason'], 'outcome_unknown', 'never nothing_filled: that is the one thing we do not know');
    assert.strictEqual (report['openOrders'][0]['reason'], 'fill_unconfirmed');
});
test ('a spend the venue DID report survives an unknown fill, and reaches the unwind plan', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100), {});
    const venue = new StubVenue ('stub');
    venue.omitFillFields = true;
    venue.fetchOrderResults = [ { 'id': 'stub-order', 'status': 'closed', 'cost': 10.5, 'average': 105 } ];
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    const step = report['steps'][0];
    assert.strictEqual (step['status'], 'outcome_unknown', 'the fill is still unknown');
    assert.strictEqual (step['filledKnown'], false);
    assert.strictEqual (step['inAsset'], 'USDT', 'the asset actually spent is named');
    assert.strictEqual (step['inAmount'], 10.5, 'and the amount the venue reported spending');
    assert.strictEqual (step['costKnown'], true, 'because the venue really did report it');
    assert.strictEqual (step['outAsset'], 'BTC');
    assert.strictEqual (step['outAmount'], 0, 'an unknown fill is never turned into a number');
    assert.strictEqual (report['halted'], true);
    assert.strictEqual (report['haltReason'], 'outcome_unknown');
});
test ('a venue that reports a genuine zero fill is still nothing_filled', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100), {});
    const venue = new StubVenue ('stub', 0);
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['steps'][0]['filledKnown'], true);
    assert.strictEqual (report['steps'][0]['status'], 'unfilled');
    assert.strictEqual (report['haltReason'], 'nothing_filled');
});
test ('two legs of one hop combine their shortfalls instead of compounding them', async () => {
    const steps = [
        { 'stepIndex': 0, 'hopIndex': 0, 'legIndex': 0, 'amount': 1, 'expectedPrice': 100, 'side': 'sell', 'base': 'BTC', 'quote': 'USDT' },
        { 'stepIndex': 1, 'hopIndex': 0, 'legIndex': 1, 'amount': 1, 'expectedPrice': 100, 'side': 'sell', 'base': 'BTC', 'quote': 'USDT' },
        { 'stepIndex': 2, 'hopIndex': 1, 'legIndex': 0, 'amount': 200, 'expectedPrice': 1, 'side': 'buy', 'base': 'ETH', 'quote': 'USDT' },
    ];
    const plan = { 'steps': steps, 'reconcileToleranceRatio': 1 };
    const expectedPerLeg = router.stepExpectedOut (steps[0]);
    const first = router.reconcileExecutionStep (plan, 0, expectedPerLeg * 0.8);
    router.applyResize (steps, first);
    const second = router.reconcileExecutionStep (plan, 1, expectedPerLeg * 0.6);
    router.applyResize (steps, second);
    const realised = expectedPerLeg * 0.8 + expectedPerLeg * 0.6;
    const truth = 200 * (realised / (expectedPerLeg * 2));
    assert.ok (Math.abs (steps[2]['amount'] - truth) < 1e-9, 'next hop sized to ' + steps[2]['amount'].toString () + ', should be ' + truth.toString ());
});
test ('a limit buy reserves more than the plan says it costs, by exactly the slippage', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 1, 100), {});
    const step = plan['steps'][0];
    const declared = step['notionalQuote'];
    const reserved = step['amount'] * step['limitPrice'];
    assert.ok (Math.abs (declared - 100) < 1e-9, 'the plan declares the expected cost: ' + declared.toString ());
    assert.ok (Math.abs (reserved - 100.25) < 1e-9, 'a venue reserving at the limit price holds 100.25 for a 100 order; got ' + reserved.toString ());
    assert.ok (reserved > declared, 'the gap is the slippage, and nothing in the plan funds it');
    const wider = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 1, 100), { 'slippageBps': 100 });
    const widerStep = wider['steps'][0];
    assert.ok (Math.abs (widerStep['amount'] * widerStep['limitPrice'] - 101) < 1e-9, '100 bps reserves 101 against a declared 100');
    const sellPlan = router.buildExecutionPlan (oneLegRoute ('sell', 'BTC', 'USDT', 1, 100), {});
    const sellStep = sellPlan['steps'][0];
    assert.ok (sellStep['limitPrice'] < sellStep['expectedPrice'], 'a sell limit sits below expected');
});
test ('a split hop pools its venues: reconciliation scales on the HOP total, not per wallet', async () => {
    const steps = [
        { 'stepIndex': 0, 'hopIndex': 0, 'legIndex': 0, 'exchangeId': 'venueA', 'amount': 1, 'expectedPrice': 100, 'side': 'sell', 'base': 'BTC', 'quote': 'USDT' },
        { 'stepIndex': 1, 'hopIndex': 0, 'legIndex': 1, 'exchangeId': 'venueB', 'amount': 1, 'expectedPrice': 100, 'side': 'sell', 'base': 'BTC', 'quote': 'USDT' },
        { 'stepIndex': 2, 'hopIndex': 1, 'legIndex': 0, 'exchangeId': 'venueA', 'amount': 100, 'expectedPrice': 1, 'side': 'buy', 'base': 'ETH', 'quote': 'USDT' },
    ];
    const plan = { 'steps': steps };
    const first = router.reconcileExecutionStep (plan, 0, 98);
    router.applyResize (steps, first);
    const second = router.reconcileExecutionStep (plan, 1, 100);
    router.applyResize (steps, second);
    assert.ok (Math.abs (steps[2]['amount'] - 99) < 1e-9, 'today the downstream order is sized at the hop mean of 99, not venueA\'s own 98; ' + 'if this number changes, the pooling assumption changed with it — got ' + steps[2]['amount'].toString ());
    assert.strictEqual (first['verdict'], 'proceed', 'the route is waved onward');
    assert.strictEqual (second['verdict'], 'proceed');
});
test ('a single-leg hop reconciles exactly as it did before', async () => {
    const steps = [
        { 'stepIndex': 0, 'hopIndex': 0, 'legIndex': 0, 'amount': 1, 'expectedPrice': 100, 'side': 'sell', 'base': 'BTC', 'quote': 'USDT' },
        { 'stepIndex': 1, 'hopIndex': 1, 'legIndex': 0, 'amount': 100, 'expectedPrice': 1, 'side': 'buy', 'base': 'ETH', 'quote': 'USDT' },
    ];
    const plan = { 'steps': steps, 'reconcileToleranceRatio': 1 };
    const reconciliation = router.reconcileExecutionStep (plan, 0, router.stepExpectedOut (steps[0]) * 0.5);
    assert.strictEqual (reconciliation['scale'], 0.5);
    router.applyResize (steps, reconciliation);
    assert.strictEqual (steps[1]['amount'], 50);
});
test ('a route that does not run from the requested asset to the requested asset is refused', async () => {
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100);
    route['clientRequestedFrom'] = 'USDT';
    route['clientRequestedTo'] = 'ETH';   //  the caller wanted ETH; the route delivers BTC
    assert.throws (() => router.buildExecutionPlan (route, {}), /produces BTC, not the requested ETH/);
});
test ('a route that spends an asset the caller never offered is refused', async () => {
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100);
    route['clientRequestedFrom'] = 'EUR';
    route['clientRequestedTo'] = 'BTC';
    assert.throws (() => router.buildExecutionPlan (route, {}), /spends USDT, not the requested EUR/);
});
test ('a bridged route whose hops do not connect is refused', async () => {
    const route = twoHopRoute ();
    route['hops'][1]['base'] = 'DOGE';
    route['hops'][1]['quote'] = 'EUR';
    assert.throws (() => router.buildExecutionPlan (route, {}), /spends DOGE but the previous hop produced BTC/);
});
test ('a well-formed route still plans normally', async () => {
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100);
    route['clientRequestedFrom'] = 'USDT';
    route['clientRequestedTo'] = 'BTC';
    const plan = router.buildExecutionPlan (route, {});
    assert.strictEqual (plan['steps'].length, 1);
});
test ('fixture: a fee in the acquired asset resizes what the next hop is sized on', async () => {
    const cases = fixture['feeNettingCases'];
    assert.ok (cases.length > 0, 'the fixture has fee netting cases');
    for (let i = 0; i < cases.length; i++) {
        const testCase = cases[i];
        const plan = router.buildExecutionPlan (oneLegRoute (testCase['side'], testCase['base'], testCase['quote'], testCase['amount'], testCase['price']), testCase['planOptions']);
        const venue = new StubVenue ('stub');
        if (Object.keys (testCase['fee']).length > 0) {
            venue.feeToCharge = testCase['fee'];
        }
        venue.tradeFeesToCharge = testCase['tradeFees'];
        const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
        const step = report['steps'][0];
        const expected = testCase['expected'];
        const where = 'feeNettingCase ' + testCase['id'];
        assert.ok (numbersMatch (step['filledAmount'], expected['filledAmount']), where + ': filledAmount ' + String (step['filledAmount']));
        assert.ok (numbersMatch (router.numberAt (step, 'grossOutAmount', 0), expected['grossOutAmount']), where + ': grossOutAmount ' + String (step['grossOutAmount']));
        assert.ok (numbersMatch (step['outAmount'], expected['outAmount']), where + ': outAmount ' + String (step['outAmount']));
        assert.ok (numbersMatch (step['feeCost'], expected['feeCost']), where + ': feeCost ' + String (step['feeCost']));
    }
});
test ('the fee fix reaches the LIVE path, not just a direct reconcile call', async () => {
    const route = oneLegRoute ('sell', 'BTC', 'USDT', 100, 100);
    route['hops'][0]['legs'][0]['feeCost'] = 5;
    route['hops'][0]['amountOut'] = 9995;
    const plan = router.buildExecutionPlan (route, { 'slippageBps': 0 });
    assert.strictEqual (plan['steps'][0]['expectedFeeCost'], 5);
    const cloned = router.cloneSteps (plan);
    assert.strictEqual (cloned[0]['expectedFeeCost'], 5, 'the clone carries the predicted fee');
    const venue = new StubVenue ('stub');
    venue.feeToCharge = { 'cost': 5, 'currency': 'USDT' };
    const events: any[] = [];
    const report = await router.execute (plan, { 'stub': venue }, {
        'strategy': 'sequential',
        'usdRates': { 'USDT': 1 },
        'onStep': (event: any) => { events.push (event); return 'continue'; },
    });
    const step = report['steps'][0];
    assert.strictEqual (step['outAmount'], 9995, 'the wallet received the net amount');
    assert.strictEqual (step['grossOutAmount'], 10000, 'and the gross is still reported');
    const reconciliation = events[0]['reconciliation'];
    assert.strictEqual (reconciliation['expectedOut'], 9995, 'the expectation is the router\'s own net promise');
    assert.strictEqual (reconciliation['shortfall'], 0, 'a complete fill charged exactly the predicted fee is not a shortfall');
    assert.strictEqual (reconciliation['scale'], 1);
    assert.strictEqual (report['halted'], false);
});
test ('a fee charged in the acquired asset is netted out of what the next hop is sized on', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100), {});
    const venue = new StubVenue ('stub');
    venue.feeToCharge = { 'cost': 0.001, 'currency': 'BTC' };   //  fee in the ACQUIRED asset
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    const step = report['steps'][0];
    assert.strictEqual (step['filledAmount'], 0.1, 'the fill itself is still reported gross');
    assert.strictEqual (step['grossOutAmount'], 0.1);
    assert.ok (Math.abs (step['outAmount'] - 0.099) < 1e-12, 'carried forward net of the fee');
    assert.strictEqual (step['feeCost'], 0.001);
});
test ('a fee charged in the asset spent does not reduce what is carried forward', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100), {});
    const venue = new StubVenue ('stub');
    venue.feeToCharge = { 'cost': 0.01, 'currency': 'USDT' };
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['steps'][0]['outAmount'], 0.1);
    assert.strictEqual (report['steps'][0]['feeCost'], 0);
});
test ('parallel_within_hop never has two orders in flight on one venue', async () => {
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100);
    route['hops'][0]['legs'] = [
        { 'exchangeId': 'same', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 },
        { 'exchangeId': 'same', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 },
        { 'exchangeId': 'other', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 },
    ];
    const plan = router.buildExecutionPlan (route, {});
    const same = new StubVenue ('same');
    const other = new StubVenue ('other');
    await router.execute (plan, { 'same': same, 'other': other }, { 'strategy': 'parallel_within_hop', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (same.peakInFlight, 1, 'two legs on ONE venue must never overlap');
    const ordersOnSame = same.calls.filter ((c: string) => c.indexOf ('createOrder') === 0).length;
    const ordersOnOther = other.calls.filter ((c: string) => c.indexOf ('createOrder') === 0).length;
    assert.strictEqual (ordersOnSame, 2, 'both legs on that venue still ran, one after the other');
    assert.strictEqual (ordersOnOther, 1);
});
test ('parallel_within_hop still runs different venues at the same time', async () => {
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.1, 100);
    route['hops'][0]['legs'] = [ { 'exchangeId': 'a', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 }, { 'exchangeId': 'b', 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100 } ];
    const plan = router.buildExecutionPlan (route, {});
    const a = new StubVenue ('a');
    const b = new StubVenue ('b');
    let live = 0;
    let peak = 0;
    for (const venue of [ a, b ]) {
        const inner = venue.createOrder.bind (venue);
        venue.createOrder = async (...args: any[]) => {
            live = live + 1;
            if (live > peak) {
                peak = live;
            }
            const out = await (inner as any) (...args);
            live = live - 1;
            return out;
        };
    }
    await router.execute (plan, { 'a': a, 'b': b }, { 'strategy': 'parallel_within_hop', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (peak, 2, 'different venues must still overlap');
});
test ('a live plan with no requestId is refused: without an identity there is no idempotency', async () => {
    const route = oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100);
    route['requestId'] = '';
    const plan = router.buildExecutionPlan (route, {});
    const venue = new StubVenue ('stub');
    await assert.rejects (async () => await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } }), /carries no requestId/);
    assert.deepStrictEqual (venue.calls, [], 'refused before a single call reached the venue');
    const supplied = new StubVenue ('stub');
    const keyed = await router.execute (plan, { 'stub': supplied }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'hand-built-1' });
    assert.strictEqual (keyed['planId'], 'hand-built-1');
    assert.strictEqual (keyed['steps'][0]['status'], 'filled');
    assert.strictEqual ('clientOrderId' in supplied.paramsSeen[0], false, 'and no client order id is injected');
    await assert.rejects (async () => await router.execute (plan, { 'stub': new StubVenue ('stub') }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'hand-built-1' }), /already executed/);
    const routed = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const overridden = new StubVenue ('stub');
    const report = await router.execute (routed, { 'stub': overridden }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'override-1' });
    assert.strictEqual (report['planId'], 'override-1');
    assert.strictEqual ('clientOrderId' in overridden.paramsSeen[0], false, 'and no client order id is injected');
    const dry = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'dryRun': true, 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (dry['dryRun'], true);
});
test ('execute never sets a clientOrderId: the venue keeps its own, and a caller-supplied one travels untouched', async () => {
    const route = twoHopRoute ();
    route['requestId'] = 'fixed-req';
    const plan = router.buildExecutionPlan (route, {});
    const bare = new StubVenue ('stub');
    const report = await router.execute (plan, { 'stub': bare }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['planId'], 'fixed-req');
    assert.strictEqual (bare.paramsSeen.length, 2);
    assert.strictEqual ('clientOrderId' in bare.paramsSeen[0], false, 'no client order id is forced onto the order');
    assert.strictEqual ('clientOrderId' in bare.paramsSeen[1], false);
    assert.strictEqual (report['steps'][0]['clientOrderId'], '', 'and the report carries what the venue reported, which is nothing');
    const second = new OrderRouter ({ 'apiKey': 'k' });
    const venue = new StubVenue ('stub');
    const supplied = await second.execute (router.buildExecutionPlan (route, {}), { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'orderParams': { 'clientOrderId': 'caller-supplied', 'reduceOnly': true } });
    assert.strictEqual (venue.paramsSeen[0]['clientOrderId'], 'caller-supplied');
    assert.strictEqual (venue.paramsSeen[1]['clientOrderId'], 'caller-supplied', 'orderParams apply to every step alike');
    assert.strictEqual (venue.paramsSeen[0]['reduceOnly'], true, 'the caller\'s other params still travel');
    assert.strictEqual (supplied['steps'][0]['clientOrderId'], 'caller-supplied', 'and the report says what the venue recorded');
});
test ('the same plan is refused on a second live execution, and only an explicit opt-in overrides it', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const opts = { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } };
    const first = new StubVenue ('stub');
    const report = await router.execute (plan, { 'stub': first }, opts);
    assert.strictEqual (report['steps'][0]['status'], 'filled');
    const again = new StubVenue ('stub');
    await assert.rejects (async () => await router.execute (plan, { 'stub': again }, opts), BadRequest);
    assert.deepStrictEqual (again.calls, [], 'not one order was re-placed');
    const rebuilt = router.buildExecutionPlan ({ ...oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), 'requestId': plan['requestId'] }, {});
    const third = new StubVenue ('stub');
    await assert.rejects (async () => await router.execute (rebuilt, { 'stub': third }, opts), /already executed/);
    assert.deepStrictEqual (third.calls, []);
    const allowed = new StubVenue ('stub');
    const retry = await router.execute (plan, { 'stub': allowed }, { ...opts, 'allowReexecution': true });
    assert.strictEqual (retry['steps'][0]['status'], 'filled');
    assert.strictEqual (allowed.calls.length > 0, true);
});
test ('a dry run never consumes a plan, and a halted live run always does', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const rehearsal = new StubVenue ('stub');
    await router.execute (plan, { 'stub': rehearsal }, { 'strategy': 'sequential', 'dryRun': true, 'usdRates': { 'USDT': 1 } });
    const real = new StubVenue ('stub');
    const report = await router.execute (plan, { 'stub': real }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (report['steps'][0]['status'], 'filled', 'the rehearsal did not burn the plan');
    const failedPlan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const broken = new StubVenue ('stub');
    broken.failCreate = true;
    const failedReport = await router.execute (failedPlan, { 'stub': broken }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } });
    assert.strictEqual (failedReport['halted'], true);
    const retry = new StubVenue ('stub');
    await assert.rejects (async () => await router.execute (failedPlan, { 'stub': retry }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } }), /already executed/);
    assert.deepStrictEqual (retry.calls, []);
});
test ('the re-execution ledger is bounded, evicts oldest-first, and says so by re-allowing an evicted plan', async () => {
    const bounded = new OrderRouter ({ 'apiKey': 'k' });
    const cap = OrderRouter.MAX_EXECUTED_PLAN_IDS;
    for (let i = 0; i < cap; i++) {
        bounded.recordExecutedPlan ('plan-' + i);
    }
    assert.strictEqual (bounded.executedPlanIds.length, cap, 'the ledger fills to exactly the cap');
    assert.strictEqual (bounded.hasExecutedPlan ('plan-0'), true, 'and nothing is evicted before it is full');
    for (let i = cap; i < cap + 100; i++) {
        bounded.recordExecutedPlan ('plan-' + i);
    }
    assert.strictEqual (bounded.executedPlanIds.length, cap, 'the ledger never grows past the cap');
    for (let i = 0; i < 100; i++) {
        assert.strictEqual (bounded.hasExecutedPlan ('plan-' + i), false, 'the oldest entries are evicted first');
    }
    assert.strictEqual (bounded.hasExecutedPlan ('plan-100'), true, 'and nothing newer than the evicted window went with them');
    assert.strictEqual (bounded.hasExecutedPlan ('plan-' + (cap + 99)), true, 'the newest entry is present');
    assert.strictEqual (bounded.executedPlanIds[0], 'plan-100', 'the list is still in insertion order');
    bounded.recordExecutedPlan ('plan-100');
    assert.strictEqual (bounded.executedPlanIds.length, cap, 'a duplicate record adds nothing');
    assert.strictEqual (bounded.executedPlanIds[0], 'plan-100', 'and does not move the entry in the queue');
    const opts = { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 } };
    const plan = bounded.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const first = new StubVenue ('stub');
    await bounded.execute (plan, { 'stub': first }, opts);
    const refused = new StubVenue ('stub');
    await assert.rejects (async () => await bounded.execute (plan, { 'stub': refused }, opts), /already executed/);
    assert.deepStrictEqual (refused.calls, [], 'while remembered, the duplicate is refused');
    for (let i = 0; i < cap; i++) {
        bounded.recordExecutedPlan ('flush-' + i);
    }
    assert.strictEqual (bounded.hasExecutedPlan (plan['requestId']), false, 'the plan has aged out of the ledger');
    const reexecuted = new StubVenue ('stub');
    const report = await bounded.execute (plan, { 'stub': reexecuted }, opts);
    assert.strictEqual (report['steps'][0]['status'], 'filled', 'and an aged-out plan re-executes without the opt-in');
    assert.strictEqual (reexecuted.calls.length > 0, true, 'which means real orders — the bound costs a guarantee');
});
test ('onStep sees every step and can stop the route', async () => {
    const plan = router.buildExecutionPlan (twoHopRoute (), {});
    const venue = new StubVenue ('stub');
    const seen: any[] = [];
    const report = await router.execute (plan, { 'stub': venue }, {
        'strategy': 'sequential', 'usdRates': { 'USDT': 1 },
        'onStep': (event: any) => {
            seen.push (event);
            return (event['stepIndex'] === 0) ? 'halt' : '';
        },
    });
    assert.strictEqual (seen.length, 1, 'the hook is not called for steps that never ran');
    assert.strictEqual (seen[0]['stepIndex'], 0);
    assert.strictEqual (seen[0]['status'], 'filled');
    assert.strictEqual (seen[0]['stepsRemaining'], plan['steps'].length - 1);
    assert.ok (seen[0]['reconciliation'] !== undefined, 'the verdict it is judging is in the event');
    assert.strictEqual (report['halted'], true);
    assert.strictEqual (report['haltReason'], 'halted_by_on_step');
    assert.strictEqual (report['haltStepIndex'], 0);
    assert.strictEqual (report['steps'][1]['status'], 'skipped');
    assert.strictEqual (report['ordersPlaced'], 1, 'the step after the halt was never placed');
    assert.strictEqual (venue.calls.length, 1);
});
test ('an onStep that throws is recorded, and does not take the run down with it', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const venue = new StubVenue ('stub');
    const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'onStep': () => { throw new Error ('hook is broken'); }, });
    assert.strictEqual (report['halted'], false, 'the route finished');
    assert.strictEqual (report['steps'][0]['status'], 'filled');
    const codes = report['errors'].map ((e: any) => e['code']);
    assert.ok (codes.some ((c: string) => c.indexOf ('on_step_hook_failed') === 0), 'the broken hook is reported rather than swallowed, got ' + JSON.stringify (codes));
});
test ('onStep can only narrow: it cannot resume a route the reconciliation already halted', async () => {
    const plan = router.buildExecutionPlan (twoHopRoute (), {});
    const starved = new StubVenue ('stub', 0.1);
    const report = await router.execute (plan, { 'stub': starved }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'onStep': () => 'continue' });
    assert.strictEqual (report['halted'], true);
    assert.strictEqual (report['haltReason'], 'shortfall_exceeds_tolerance', 'the reconciliation reason survives, it is not replaced by the hook');
    assert.strictEqual (report['ordersPlaced'], 1, 'the hook did not wave the route onward');
    assert.strictEqual (report['steps'][1]['status'], 'skipped');
});
test ('retryFailedSteps re-places a rejected step as a fresh order, and never retries an unknown outcome', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const relents = new StubVenue ('stub');
    relents.failCreateTimes = 1;
    const report = await router.execute (plan, { 'stub': relents }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'retryFailedSteps': 2, 'retryDelayMs': 0 });
    assert.strictEqual (report['steps'][0]['status'], 'filled', 'the retry succeeded');
    assert.strictEqual (report['steps'][0]['attempt'], 1, 'the report says which attempt won');
    assert.strictEqual (relents.paramsSeen.length, 2, 'two placements went out');
    assert.strictEqual ('clientOrderId' in relents.paramsSeen[0], false, 'no client order id is injected on the first try');
    assert.strictEqual ('clientOrderId' in relents.paramsSeen[1], false, 'nor on the retry');
    const unknown = new StubVenue ('stub');
    unknown.timeoutCreate = true;
    const plan2 = router.buildExecutionPlan ({ ...oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), 'requestId': 'unknown-1' }, {});
    const second = await router.execute (plan2, { 'stub': unknown }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'retryFailedSteps': 5, 'retryDelayMs': 0 });
    assert.strictEqual (second['steps'][0]['status'], 'outcome_unknown');
    assert.strictEqual (unknown.calls.length, 1, 'an order whose outcome is unknown may already be live; it is never re-placed');
});
test ('an ambiguous venue error is never retried, whatever its ccxt class', async () => {
    const ambiguous = [ new OperationFailed ('binance -1006: execution status unknown'), new BadResponse ('binance -1006: unexpected response from the message bus'), new BadResponse ('null response') ];
    for (let i = 0; i < ambiguous.length; i++) {
        const err = ambiguous[i];
        const name = err.constructor.name;
        const venue = new StubVenue ('stub');
        venue.createErrorToThrow = err;
        const plan = router.buildExecutionPlan ({ ...oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), 'requestId': 'ambiguous-' + i.toString () }, {});
        const report = await router.execute (plan, { 'stub': venue }, { 'strategy': 'sequential', 'usdRates': { 'USDT': 1 }, 'retryFailedSteps': 5, 'retryDelayMs': 0 });
        assert.strictEqual (venue.calls.length, 1, name + ' may already be a live position: it must be placed exactly once, never retried');
        assert.strictEqual (report['steps'][0]['status'], 'outcome_unknown', name + ' leaves the outcome unknown, not definitively failed');
        assert.strictEqual (report['haltReason'], 'outcome_unknown', name + ' halts the route naming the ambiguity');
        assert.ok (report['openOrders'].length >= 1, name + ' must leave an openOrders entry for an operator to reconcile');
    }
});
test ('options.live is refused, not ignored: the old knob cannot silently place orders', async () => {
    const plan = router.buildExecutionPlan (oneLegRoute ('buy', 'BTC', 'USDT', 0.2, 100), {});
    const venue = new StubVenue ('stub');
    await assert.rejects (async () => { await router.execute (plan, { 'stub': venue }, { 'live': false, 'usdRates': { 'USDT': 1 } }); }, BadRequest, 'live: false is refused rather than trading behind the caller');
    await assert.rejects (async () => { await router.execute (plan, { 'stub': venue }, { 'live': true, 'usdRates': { 'USDT': 1 } }); }, BadRequest, 'and so is live: true — the option is gone, not redundant');
    assert.deepStrictEqual (venue.calls, [], 'refused before a single call reached the venue');
});
test ('a quote in flight during a run cannot restore the pre-trade balances', async () => {
    const venue = new StubVenue ('stub');
    const held = new OrderRouter ({ 'venues': { 'stub': venue }, 'trackBalances': true });
    const stub = stubRouteFetch ();
    let route: Dict = {};
    try {
        route = await held.fetchRoute ('USDT', 'BTC', { 'amountIn': 20 });
    } finally {
        stub.restore ();
    }
    const countReads = () => venue.calls.filter ((call: string) => call === 'fetchBalance').length;
    assert.strictEqual (countReads (), 1, 'the quote primed the cache');
    const straddling = held.loadBalances (true);
    held.invalidateBalances ();
    await straddling;
    assert.strictEqual (held.balancesLoaded, false, 'the in-flight read did not resurrect a snapshot the invalidation retired');
    await held.loadBalances (true);
    assert.strictEqual (held.balancesLoaded, true);
    const broken = new StubVenue ('stub');
    broken.failCreate = true;
    await held.execute (route, { 'stub': broken }, { 'usdRates': { 'USDT': 1 }, 'idempotencyKey': 'straddle-failed' });
    assert.strictEqual (held.balancesLoaded, false, 'a halted run moved money too, so the cache goes with it');
});
test ('watchRoute applies the same venue filter fetchRoute does', async () => {
    const venue = new StubVenue ('stub');
    const held = new OrderRouter ({ 'venues': { 'stub': venue, 'other': new StubVenue ('other') } });
    const url = held.streamUrl ('USDT', 'BTC', { 'amountIn': 1 });
    assert.ok (url.indexOf ('exchanges=' + encodeURIComponent ('other,stub')) >= 0, 'the held venues are the default filter: ' + url);
    const explicit = held.streamUrl ('USDT', 'BTC', { 'amountIn': 1, 'exchanges': [ 'kraken' ] });
    assert.ok (explicit.indexOf ('kraken') >= 0, explicit);
    assert.ok (explicit.indexOf ('stub') < 0, 'an explicit exchanges parameter overrides the held venues: ' + explicit);
    const bare = new OrderRouter ({});
    assert.ok (bare.streamUrl ('USDT', 'BTC', { 'amountIn': 1 }).indexOf ('exchanges=') < 0);
});
