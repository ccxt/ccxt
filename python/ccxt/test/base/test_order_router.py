# -*- coding: utf-8 -*-
# OrderRouter offline tests (hand-written, not transpiled): fixture parity + safety invariants.

import json
import math
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
python_root = os.path.dirname(os.path.dirname(os.path.dirname(here)))
repo_root = os.path.dirname(python_root)
sys.path.insert(0, python_root)

from ccxt.base.errors import (  # noqa: E402
    ArgumentsRequired, BadRequest, ExchangeError, ExchangeNotAvailable,
    NotSupported, RateLimitExceeded, RequestTimeout,
)
from ccxt.base.order_router import OrderRouter  # noqa: E402

with open(os.path.join(repo_root, 'ts', 'src', 'test', 'base', 'fixtures', 'orderRouter.json')) as handle:
    fixture = json.load(handle)

router = OrderRouter({'apiKey': 'test-key'})
TOLERANCE = 1e-9
USD_OPTS = {'usdRates': {'USDT': 1}}
SEQ_OPTS = {'strategy': 'sequential', 'usdRates': {'USDT': 1}}
API_CFG = {'apiKey': 'k', 'baseUrl': 'https://example.test/api'}

def numbers_match(a, b):
    if a == b:
        return True
    if math.isinf(a) or math.isinf(b) or math.isnan(a) or math.isnan(b):
        return False
    return abs(a - b) <= TOLERANCE * max(1, abs(a), abs(b))

def assert_matches(actual, expected, where):
    if isinstance(expected, list):
        assert isinstance(actual, list), f'{where}: expected a list, got {type(actual).__name__}'
        assert len(actual) == len(expected), f'{where}: list length {len(actual)} != {len(expected)}'
        for i, item in enumerate(expected):
            assert_matches(actual[i], item, f'{where}[{i}]')
        return
    if isinstance(expected, dict):
        assert isinstance(actual, dict), f'{where}: expected a dict, got {type(actual).__name__}'
        assert sorted(actual.keys()) == sorted(expected.keys()), f'{where}: key set {sorted(actual.keys())!r} != {sorted(expected.keys())!r}'
        for key in sorted(expected.keys()):
            assert_matches(actual[key], expected[key], f'{where}.{key}')
        return
    if isinstance(expected, bool) or isinstance(actual, bool):
        assert actual is expected, f'{where}: {actual!r} != {expected!r}'
        return
    if isinstance(expected, (int, float)):
        assert isinstance(actual, (int, float)) and numbers_match(actual, expected), f'{where}: {actual!r} != {expected!r}'
        return
    assert actual == expected, f'{where}: {actual!r} != {expected!r}'

def assert_raises(exception_class, callback, message, contains=None, excludes=None):
    try:
        callback()
    except exception_class as e:
        msg = str(e)
        if contains is not None:
            for frag in ((contains,) if isinstance(contains, str) else contains):
                assert frag in msg, f'{message}: raised "{msg}", expected "{frag}"'
        if excludes is not None:
            for frag in ((excludes,) if isinstance(excludes, str) else excludes):
                assert frag not in msg, f'{message}: raised "{msg}", unexpected "{frag}"'
        return e
    except Exception as e:
        raise AssertionError(f'{message}: raised {type(e).__name__} instead of {exception_class.__name__}')
    raise AssertionError(f'{message}: nothing was raised, expected {exception_class.__name__}')

TESTS = []

def test(name):
    def register(function):
        TESTS.append((name, function))
        function.__test__ = False
        return function
    return register

test.__test__ = False

TEST_REQUEST_ID_COUNTER = [0]

def next_test_request_id():
    TEST_REQUEST_ID_COUNTER[0] += 1
    return f'test-req-{TEST_REQUEST_ID_COUNTER[0]}'

def one_leg_route(side, base, quote, amount, price, **extra):
    in_amt, out_amt = (amount * price, amount) if side == 'buy' else (amount, amount * price)
    route = {
        'requestId': next_test_request_id(),
        'from': quote if side == 'buy' else base, 'to': base if side == 'buy' else quote,
        'strategy': 'best_single', 'exactSide': 'in', 'amountIn': in_amt, 'amountOut': out_amt,
        'fullyFillable': True, 'fillRatio': 1, 'unroutableReason': None,
        'hops': [{
            'pair': f'{base}/{quote}', 'side': side, 'base': base, 'quote': quote,
            'amountIn': in_amt, 'amountOut': out_amt, 'fullyFillable': True,
            'legs': [{'exchangeId': 'stub', 'amount': amount, 'averagePrice': price, 'takerFeeRate': 0, 'feeCost': 0, 'effectivePrice': price}],
        }],
    }
    route.update(extra)
    return route

def plan_one(amount=0.2, price=100, side='buy', base='BTC', quote='USDT', plan_opts=None, client=None, **route_extra):
    return (client or router).build_execution_plan(one_leg_route(side, base, quote, amount, price, **route_extra), plan_opts or {})

def two_hop_route(**extra):
    route = {
        'requestId': next_test_request_id(), 'from': 'USDT', 'to': 'SOL',
        'strategy': 'best_single', 'exactSide': 'in', 'amountIn': 20, 'amountOut': 0.2,
        'fullyFillable': True, 'fillRatio': 1, 'unroutableReason': None,
        'hops': [
            {'pair': 'BTC/USDT', 'side': 'buy', 'base': 'BTC', 'quote': 'USDT', 'amountIn': 20, 'amountOut': 0.2, 'legs': [{'exchangeId': 'stub', 'amount': 0.2, 'averagePrice': 100, 'effectivePrice': 100}]},
            {'pair': 'BTC/USDT', 'side': 'sell', 'base': 'BTC', 'quote': 'USDT', 'amountIn': 0.2, 'amountOut': 20, 'legs': [{'exchangeId': 'stub', 'amount': 0.2, 'averagePrice': 100, 'effectivePrice': 100}]},
        ],
    }
    route.update(extra)
    return route

PERMISSIVE_STUB_MARKETS = {
    'stub': {'BTC/USDT': {
        'symbol': 'BTC/USDT', 'base': 'BTC', 'quote': 'USDT',
        'precision': {'amount': 0, 'price': 0},
        'limits': {'amount': {'min': 0, 'max': 0}, 'price': {'min': 0, 'max': 0}, 'cost': {'min': 0, 'max': 0}},
    }},
}

# ---------------------------------------------------------------------------
# 1. shared fixture — cross-language contract
# ---------------------------------------------------------------------------

@test('fixture: build_execution_plan')
def test_fixture_build_execution_plan():
    cases = fixture['planCases']
    assert len(cases) > 0, 'the fixture has plan cases'
    for case in cases:
        plan = router.build_execution_plan(fixture['routes'][case['route']], case['options'])
        assert_matches(plan, case['expected'], 'planCase ' + case['id'])

@test('fixture: build_execution_plan is deterministic and does not mutate its input')
def test_fixture_build_execution_plan_is_pure():
    for case in fixture['planCases']:
        route = fixture['routes'][case['route']]
        before = json.dumps(route, sort_keys=True)
        first = router.build_execution_plan(route, case['options'])
        second = router.build_execution_plan(route, case['options'])
        assert_matches(second, first, 'planCase ' + case['id'] + ' repeated')
        assert json.dumps(route, sort_keys=True) == before, 'planCase ' + case['id'] + ': the route was mutated'

@test('fixture: check_execution_plan_safety')
def test_fixture_check_execution_plan_safety():
    cases = fixture['safetyCases']
    assert len(cases) > 0, 'the fixture has safety cases'
    for case in cases:
        plan = router.build_execution_plan(fixture['routes'][case['route']], case['planOptions'])
        violations = router.check_execution_plan_safety(plan, fixture['marketSets'][case['markets']], case['options'])
        assert_matches(violations, case['expected'], 'safetyCase ' + case['id'])

@test('fixture: reconcile_execution_step')
def test_fixture_reconcile_execution_step():
    cases = fixture['reconcileCases']
    assert len(cases) > 0, 'the fixture has reconcile cases'
    for case in cases:
        plan = fixture['plans'][case['plan']] if 'plan' in case else router.build_execution_plan(fixture['routes'][case['route']], case['planOptions'])
        verdict = router.reconcile_execution_step(plan, case['stepIndex'], case['realisedOut'])
        assert_matches(verdict, case['expected'], 'reconcileCase ' + case['id'])

def refuses_plan(route, fragment, message):
    assert_raises(ExchangeError, lambda: router.build_execution_plan(route, {}), message, contains=fragment)

@test('a route that does not run from the requested asset to the requested asset is refused')
def test_route_produces_mismatch():
    refuses_plan(one_leg_route('buy', 'BTC', 'USDT', 0.1, 100, clientRequestedFrom='USDT', clientRequestedTo='ETH'), 'produces BTC, not the requested ETH', 'a produces mismatch')

@test('a route that spends an asset the caller never offered is refused')
def test_route_spends_mismatch():
    refuses_plan(one_leg_route('buy', 'BTC', 'USDT', 0.1, 100, clientRequestedFrom='EUR', clientRequestedTo='BTC'), 'spends USDT, not the requested EUR', 'a spends mismatch')

@test('a bridged route whose hops do not connect is refused')
def test_route_chain_break():
    route = two_hop_route()
    route['hops'][1].update({'base': 'DOGE', 'quote': 'EUR'})
    refuses_plan(route, 'spends DOGE but the previous hop produced BTC', 'a broken chain')

@test('a well-formed route still plans normally')
def test_route_well_formed_still_plans():
    plan = plan_one(0.1, 100, clientRequestedFrom='USDT', clientRequestedTo='BTC')
    assert len(plan['steps']) == 1, 'a coherent route still plans'

@test('fixture: a sequence of reconciliations on one hop')
def test_fixture_reconcile_sequence():
    cases = fixture['reconcileSequenceCases']
    assert len(cases) > 0, 'the fixture has reconcile sequence cases'
    for case in cases:
        steps = json.loads(json.dumps(case['steps']))
        for i, call in enumerate(case['calls']):
            plan = {'steps': steps, 'reconcileToleranceRatio': case['reconcileToleranceRatio']}
            reconciliation = router.reconcile_execution_step(plan, call['stepIndex'], call['realisedOut'])
            assert numbers_match(reconciliation['scale'], case['expectedScales'][i]), f"reconcileSequenceCase {case['id']} call {i}: scale {reconciliation['scale']}"
            router.apply_resize(steps, reconciliation)
        for i, step in enumerate(steps):
            assert numbers_match(step['amount'], case['expectedAmounts'][i]), f"reconcileSequenceCase {case['id']} step {i}: amount {step['amount']}"

@test('fixture: number_at reads one number grammar in all six languages')
def test_fixture_number_at():
    cases = fixture['numberCases']
    assert len(cases) > 0, 'the fixture has number cases'
    for case in cases:
        actual = router.number_at(case['container'], case['key'], case['default'])
        assert isinstance(actual, (int, float)) and not isinstance(actual, bool), f"numberCase {case['id']}: not a number"
        assert numbers_match(actual, case['expected']), f"numberCase {case['id']}: expected {case['expected']}, got {actual}"

@test('fixture: format_number spells one number one way in all six languages')
def test_fixture_format_number():
    cases = fixture['formatNumberCases']
    assert len(cases) > 0, 'the fixture has formatNumber cases'
    for case in cases:
        actual = router.format_number(case['value'])
        assert actual == case['expected'], f"formatNumberCase {case['id']}: expected {case['expected']}, got {actual}"

@test('fixture: build_unwind_plan')
def test_fixture_build_unwind_plan():
    cases = fixture['unwindCases']
    assert len(cases) > 0, 'the fixture has unwind cases'
    for case in cases:
        assert_matches(router.build_unwind_plan(fixture['reports'][case['report']]), case['expected'], 'unwindCase ' + case['id'])

# ---------------------------------------------------------------------------
# 2. invariants
# ---------------------------------------------------------------------------

@test('constructor: the service is public, and maxNotionalUsd is an opt-in guardrail at any size')
def test_constructor():
    assert_matches(OrderRouter({}).api_key, '', 'no key is the normal case now')
    assert_matches(OrderRouter({'apiKey': 'still-works'}).api_key, 'still-works', 'a supplied key is kept and sent')
    assert OrderRouter({'apiKey': 'k', 'maxNotionalUsd': 250000}).max_notional_usd == 250000
    assert OrderRouter({'apiKey': 'k', 'maxNotionalUsd': 0.05}).max_notional_usd == 0.05
    assert OrderRouter({'apiKey': 'k'}).max_notional_usd == OrderRouter.NO_CAP == 0
    assert OrderRouter({'apiKey': 'k', 'maxNotionalUsd': 0}).max_notional_usd == 0
    assert_raises(BadRequest, lambda: OrderRouter({'apiKey': 'k', 'maxNotionalUsd': -1}), 'a negative cap is a typo, not a policy')

@test('the limit price sits on the side that costs you, and only there')
def test_limit_price_side():
    assert plan_one(1, 100, 'buy', plan_opts={'slippageBps': 100})['steps'][0]['limitPrice'] == 101
    assert plan_one(1, 100, 'sell', plan_opts={'slippageBps': 100})['steps'][0]['limitPrice'] == 99
    assert plan_one(1, 100, 'buy', plan_opts={'slippageBps': 0})['steps'][0]['limitPrice'] == 100

@test('a cap that IS set binds exactly, at whatever size, and includes the slippage')
def test_notional_cap():
    capped = {**USD_OPTS, 'maxNotionalUsd': 25}
    assert router.check_execution_plan_safety(plan_one(0.24, 100, plan_opts={'slippageBps': 0}), PERMISSIVE_STUB_MARKETS, capped) == []
    assert router.check_execution_plan_safety(plan_one(0.25, 100, plan_opts={'slippageBps': 0}), PERMISSIVE_STUB_MARKETS, capped) == []
    over_v = router.check_execution_plan_safety(plan_one(0.2501, 100, plan_opts={'slippageBps': 0}), PERMISSIVE_STUB_MARKETS, capped)
    assert len(over_v) == 1 and over_v[0]['code'] == 'notional_exceeds_cap' and over_v[0]['blocking'] is True
    slipped_v = router.check_execution_plan_safety(plan_one(0.249, 100, plan_opts={'slippageBps': 100}), PERMISSIVE_STUB_MARKETS, capped)
    assert len(slipped_v) == 1 and slipped_v[0]['code'] == 'notional_exceeds_cap'
    large = plan_one(20, 100, plan_opts={'slippageBps': 0})
    assert router.check_execution_plan_safety(large, PERMISSIVE_STUB_MARKETS, {**USD_OPTS, 'maxNotionalUsd': 5000}) == []
    assert router.check_execution_plan_safety(large, PERMISSIVE_STUB_MARKETS, {**USD_OPTS, 'maxNotionalUsd': 1000})[0]['code'] == 'notional_exceeds_cap'

@test('with no cap set, no notional check runs at all')
def test_no_cap_runs_no_notional_check():
    large = plan_one(1000, 100, plan_opts={'slippageBps': 0})
    assert router.check_execution_plan_safety(large, PERMISSIVE_STUB_MARKETS, USD_OPTS) == []
    assert router.check_execution_plan_safety(large, PERMISSIVE_STUB_MARKETS, {}) == []

@test('a step that cannot be valued in USD BLOCKS when a cap is in force — it is never skipped')
def test_unvaluable_blocks():
    plan = plan_one(0.0001, 100, plan_opts={'slippageBps': 0})
    v = router.check_execution_plan_safety(plan, PERMISSIVE_STUB_MARKETS, {'usdRates': {}, 'maxNotionalUsd': 25})
    assert len(v) == 1 and v[0]['code'] == 'notional_unvaluable' and v[0]['blocking'] is True
    assert router.check_execution_plan_safety(plan, PERMISSIVE_STUB_MARKETS, {'usdRates': {'ETH': 3000, 'DOGE': 0.09}, 'maxNotionalUsd': 25})[0]['code'] == 'notional_unvaluable'
    assert router.check_execution_plan_safety(plan, PERMISSIVE_STUB_MARKETS, {**USD_OPTS, 'maxNotionalUsd': 25}) == []
    assert router.check_execution_plan_safety(plan, PERMISSIVE_STUB_MARKETS, {'usdRates': {'BTC': 100}, 'maxNotionalUsd': 25}) == []

@test('USDT is not assumed to be one dollar; USD is')
def test_usdt_is_not_usd():
    plan = plan_one(0.1, 100, plan_opts={'slippageBps': 0})
    v = router.check_execution_plan_safety(plan, PERMISSIVE_STUB_MARKETS, {'usdRates': {'USD': 1}, 'maxNotionalUsd': 25})
    assert len(v) == 1 and v[0]['code'] == 'notional_unvaluable'
    assert router.check_execution_plan_safety(plan, PERMISSIVE_STUB_MARKETS, {'usdRates': {'USDT': 0.4}, 'maxNotionalUsd': 25}) == []

@test('an empty plan is not a safe plan')
def test_empty_plan():
    plan = router.build_execution_plan(fixture['routes']['unroutable'], {})
    assert len(plan['steps']) == 0
    v = router.check_execution_plan_safety(plan, PERMISSIVE_STUB_MARKETS, USD_OPTS)
    assert len(v) == 1 and v[0]['code'] == 'empty_plan' and v[0]['blocking'] is True

@test('reconcile_execution_step never scales a downstream order UP')
def test_never_scales_up():
    plan = router.build_execution_plan(fixture['routes']['multiHop'], {})
    overfilled = router.reconcile_execution_step(plan, 0, 1000000)
    assert overfilled['scale'] == 1 and overfilled['verdict'] == 'proceed'
    downstream = overfilled['resizedSteps'][0]
    assert downstream['amount'] == downstream['previousAmount']

@test('reconcile_execution_step halts on a total miss and on an over-tolerance shortfall')
def test_reconcile_halts():
    plan = router.build_execution_plan(fixture['routes']['multiHop'], {})
    zero = router.reconcile_execution_step(plan, 0, 0)
    assert zero['verdict'] == 'halt' and zero['reason'] == 'nothing_filled'
    expected_out = 44.47482324238088
    assert router.reconcile_execution_step(plan, 0, expected_out - 0.88)['verdict'] == 'proceed'
    over = router.reconcile_execution_step(plan, 0, expected_out - 0.9)
    assert over['verdict'] == 'halt' and over['reason'] == 'shortfall_exceeds_tolerance'
    assert_raises(BadRequest, lambda: router.reconcile_execution_step(plan, 7, 1), 'an out-of-range stepIndex')

@test('a fee the router already subtracted is not subtracted a second time')
def test_fee_is_not_double_subtracted():
    route = fixture['routes']['multiHop']
    hop_zero, hop_one = route['hops'][0], route['hops'][1]
    plan = router.build_execution_plan(route, {})
    assert hop_zero['amountOut'] == 500 * 0.089 - hop_zero['feeCost']
    assert hop_one['amountIn'] == hop_zero['amountOut']
    assert plan['steps'][0]['expectedFeeCost'] == hop_zero['legs'][0]['feeCost']
    verdict = router.reconcile_execution_step(plan, 0, hop_zero['amountOut'])
    assert verdict['expectedOut'] == hop_zero['amountOut'] and verdict['shortfall'] == 0 and verdict['scale'] == 1 and verdict['verdict'] == 'proceed'
    for resized in verdict['resizedSteps']:
        assert resized['amount'] == resized['previousAmount']
    assert plan['steps'][0]['notionalQuote'] == 44.5
    assert router.step_expected_out(plan['steps'][1]) == hop_one['amountOut']
    assert router.step_expected_out({'side': 'sell', 'amount': 10, 'expectedPrice': 2}) == 20

@test('build_unwind_plan is never automatic and never nets across venues')
def test_unwind_never_automatic():
    unwind = router.build_unwind_plan(fixture['reports']['haltedCrossVenue'])
    assert unwind['requiresConfirmation'] is True and unwind['automatic'] is False and unwind['residualCount'] == 2
    assert [s['exchangeId'] for s in unwind['steps']] == ['binance', 'mexc']
    assert unwind['steps'][1]['side'] == 'buy' and unwind['steps'][1]['reachesFrom'] is True
    assert unwind['steps'][0]['side'] == 'sell' and unwind['steps'][0]['reachesFrom'] is False

@test('a buy-side unwind order never spends more quote than the residual actually holds')
def test_unwind_buy_is_fundable():
    unwind = router.build_unwind_plan(fixture['reports']['haltedCrossVenue'])
    buy, sell = unwind['steps'][1], unwind['steps'][0]
    assert buy['side'] == 'buy'
    spend = buy['amount'] * buy['limitPrice']
    assert abs(spend - 44.5) <= 1e-9 and numbers_match(buy['notionalQuote'], spend)
    assert sell['side'] == 'sell' and sell['amount'] == 0.2 and numbers_match(sell['notionalQuote'], 0.2 * sell['limitPrice'])

@test('build_unwind_plan reverses the step that PRODUCED a residual, never one that consumed it')
def test_unwind_sources_the_producing_step():
    report = {
        'from': 'DOGE', 'to': 'SOL', 'halted': True, 'haltReason': 'order_failed', 'slippageBps': 25,
        'steps': [
            {'exchangeId': 'mexc', 'symbol': 'DOGE/USDT', 'side': 'sell', 'averagePrice': 0.089, 'inAsset': 'DOGE', 'inAmount': 500, 'outAsset': 'USDT', 'outAmount': 44.5},
            {'exchangeId': 'mexc', 'symbol': 'SOL/USDT', 'side': 'buy', 'averagePrice': 200, 'inAsset': 'USDT', 'inAmount': 20, 'outAsset': 'SOL', 'outAmount': 0.1},
        ],
    }
    unwind = router.build_unwind_plan(report)
    assert unwind['residualCount'] == 2
    leftover = unwind['steps'][1]
    assert leftover['asset'] == 'USDT' and numbers_match(leftover['amount'], 24.5 / (0.089 * 1.0025))
    assert leftover['symbol'] == 'DOGE/USDT' and leftover['side'] == 'buy'
    assert leftover['base'] == 'DOGE' and leftover['quote'] == 'USDT' and leftover['counterAsset'] == 'DOGE' and leftover['reachesFrom'] is True

# ---------------------------------------------------------------------------
# 3. execute — stub venues only
# ---------------------------------------------------------------------------

class StubVenue:
    def __init__(self, id='stub', fill_ratio=1, fail_create=False, **attrs):
        self.id = id
        self.fill_ratio = fill_ratio
        self.fail_create = fail_create
        self.calls = []
        self.markets = PERMISSIVE_STUB_MARKETS['stub']
        self.features = {'spot': {'createOrder': {'timeInForce': ['GTC', 'IOC']}}}
        self.fetch_order_results = []
        self.fetch_order_throws = False
        self.cancel_throws = False
        self.created_status = ''
        self.fee_to_charge = None
        self.trade_fees_to_charge = []
        self.params_seen = []
        self.timeout_create = False
        self.fail_create_times = 0
        for k, v in attrs.items():
            setattr(self, k, v)

    def fetch_order(self, id, symbol):
        self.calls.append('fetchOrder:' + id)
        if self.fetch_order_throws:
            raise ExchangeError('stub cannot read the order back')
        return self.fetch_order_results.pop(0) if self.fetch_order_results else {'id': id, 'status': 'closed', 'filled': 0, 'average': 0, 'cost': 0}

    def cancel_order(self, id, symbol):
        self.calls.append('cancelOrder:' + id)
        if self.cancel_throws:
            raise ExchangeError('stub refuses to cancel')
        return {'id': id, 'status': 'canceled'}

    def load_markets(self):
        self.calls.append('loadMarkets')
        return self.markets

    def amount_to_precision(self, symbol, amount):
        return str(amount)

    def price_to_precision(self, symbol, price):
        return str(price)

    def fetch_balance(self):
        self.calls.append('fetchBalance')
        return {'free': {'USDT': 1000, 'BTC': 1, 'ZERO': 0}, 'total': {'USDT': 1000, 'BTC': 1}}

    def create_order(self, symbol, type, side, amount, price=None, params={}):
        self.calls.append(f'createOrder:{type}:{side}:{amount}')
        self.params_seen.append(params)
        if self.timeout_create:
            raise RequestTimeout('stub timed out')
        if self.fail_create_times > 0:
            self.fail_create_times -= 1
            raise ExchangeError('stub refuses, for now')
        if self.fail_create:
            raise ExchangeError('stub refuses')
        filled = amount * self.fill_ratio
        average = 100 if price is None else price
        body = {'id': 'stub-order', 'status': self.created_status or 'closed', 'filled': filled, 'average': average, 'cost': filled * average}
        if 'clientOrderId' in params:
            body['clientOrderId'] = params['clientOrderId']
        if self.fee_to_charge is not None:
            body['fee'] = self.fee_to_charge
        if self.trade_fees_to_charge:
            body['trades'] = [{'fee': fee} for fee in self.trade_fees_to_charge]
        return body

def count_create_calls(venue):
    return sum(entry.startswith('createOrder') for entry in venue.calls)

@test('balances accept the shape a caller actually writes, and refuse what cannot be rendered')
def test_balances_shapes():
    nested = router.route_query('USDT', 'BTC', {'balances': {'mexc': {'USDT': 100, 'BTC': 0.5}}})
    assert 'mexc.BTC%3A0.5' in nested and 'mexc.USDT%3A100' in nested, nested
    assert 'USDT%3A100' in router.route_query('USDT', 'BTC', {'balances': {'USDT': 100}})
    assert 'mexc.USDT%3A100' in router.route_query('USDT', 'BTC', {'balances': 'mexc.USDT:100'})
    body = router.route_body('USDT', 'BTC', {'balances': {'mexc': {'USDT': 100}}, 'amountIn': 20})
    assert body['balances'] == 'mexc.USDT:100' and body['amountIn'] == 20
    assert_raises(BadRequest, lambda: router.route_body('USDT', 'BTC', {'balances': 12345}), 'a number is not a wallet')
    assert_raises(BadRequest, lambda: router.route_query('USDT', 'BTC', {'bridges': {'nope': True}}), 'an unrenderable param is refused')

@test('execute takes options as its second argument, with no placeholder for venues')
def test_execute_two_arg():
    held = OrderRouter({'venues': {'stub': StubVenue()}})
    route = one_leg_route('buy', 'BTC', 'USDT', 0.2, 100)
    short = held.execute(route, {**USD_OPTS, 'idempotencyKey': 'two-arg'})
    assert short['steps'][0]['status'] == 'filled' and short['dryRun'] is False
    other = StubVenue()
    long = held.execute(route, {'stub': other}, {**USD_OPTS, 'idempotencyKey': 'three-arg'})
    assert long['steps'][0]['status'] == 'filled' and len(other.calls) > 0

@test('plan-shaping options passed with an already-built plan are refused, not ignored')
def test_plan_shaping_refused():
    assert_raises(BadRequest, lambda: router.execute(plan_one(), {'stub': StubVenue()}, {**USD_OPTS, 'slippageBps': 1000}), 'shaping a built plan is refused')

@test('a cap with no way to value the trade says which half is missing')
def test_cap_names_missing_half():
    assert_raises(Exception, lambda: router.execute(plan_one(), {'stub': StubVenue()}, {'maxNotionalUsd': 25}), 'should have refused', contains='usdRates')

@test('marketsOf builds the dict check_execution_plan_safety wants')
def test_markets_of():
    markets = router.markets_of({'stub': StubVenue()})
    assert 'stub' in markets and 'BTC/USDT' in markets['stub']

@test('execute places orders: calling it is the instruction, not a flag beside it')
def test_execute_places_by_default():
    venue = StubVenue()
    report = router.execute(plan_one(), {'stub': venue}, {**USD_OPTS, 'idempotencyKey': 'default-is-live'})
    assert report['dryRun'] is False and report['strategy'] == 'sequential' and report['ordersPlaced'] == 1
    assert report['steps'][0]['status'] == 'filled' and len(venue.calls) > 0

@test('a rehearsal is asked for once, by dryRun, and places nothing')
def test_rehearsal_is_dry_run():
    plan = plan_one()
    rehearsed = StubVenue()
    report = router.execute(plan, {'stub': rehearsed}, {**USD_OPTS, 'strategy': 'limit_protected', 'dryRun': True})
    assert report['dryRun'] is True and report['strategy'] == 'limit_protected' and report['ordersPlaced'] == 0
    assert report['wouldPlaceOrders'] == 1 and report['steps'][0]['status'] == 'planned' and rehearsed.calls == []
    loose = StubVenue()
    ran = router.execute(plan, {'stub': loose}, {**USD_OPTS, 'dryRun': 'true', 'idempotencyKey': 'loose-dryrun'})
    assert ran['dryRun'] is False and len(loose.calls) > 0

@test('dry_run is no longer a strategy: how and whether are separate fields')
def test_dry_run_is_not_a_strategy():
    assert_raises(BadRequest, lambda: router.execute(plan_one(), {'stub': StubVenue()}, {**USD_OPTS, 'strategy': 'dry_run'}), 'dry_run is not a strategy')

@test('execute takes a route directly, so the simple path is fetch_route then execute')
def test_execute_takes_a_route_directly():
    route = one_leg_route('buy', 'BTC', 'USDT', 0.2, 100)
    via_route, via_plan = StubVenue(), StubVenue()
    from_route = router.execute(route, {'stub': via_route}, {**SEQ_OPTS, 'idempotencyKey': 'via-route'})
    from_plan = router.execute(router.build_execution_plan(route, {}), {'stub': via_plan}, {**SEQ_OPTS, 'idempotencyKey': 'via-plan'})
    assert len(from_route['steps']) == len(from_plan['steps'])
    assert from_route['steps'][0]['status'] == 'filled' and from_plan['steps'][0]['status'] == 'filled'
    assert via_route.calls == via_plan.calls

@test('execute refuses to go live without a way to value the trade in USD — when a cap is set')
def test_live_needs_usd_rates():
    plan, venue = plan_one(), StubVenue()
    assert_raises(ExchangeError, lambda: router.execute(plan, {'stub': venue}, {'strategy': 'sequential', 'maxNotionalUsd': 25}), 'an unvaluable plan')
    assert 'createOrder:limit:buy:0.2' not in venue.calls
    assert router.execute(plan, {'stub': StubVenue()}, {'strategy': 'sequential'})['steps'][0]['status'] == 'filled'

@test('execute refuses to go live above a cap the caller set')
def test_live_refuses_above_the_cap():
    plan, venue = plan_one(5, 100), StubVenue()
    assert_raises(ExchangeError, lambda: router.execute(plan, {'stub': venue}, {**SEQ_OPTS, 'maxNotionalUsd': 25}), 'a 500 USD step')
    assert count_create_calls(venue) == 0
    assert router.execute(plan, {'stub': StubVenue()}, SEQ_OPTS)['steps'][0]['status'] == 'filled'

@test('sequential places IOC limit orders in plan order')
def test_sequential_places_ioc():
    venue = StubVenue()
    report = router.execute(plan_one(plan_opts={'slippageBps': 100}), {'stub': venue}, SEQ_OPTS)
    step = report['steps'][0]
    assert report['dryRun'] is False and report['ordersPlaced'] == 1 and report['halted'] is False
    assert step['status'] == 'filled' and step['outAsset'] == 'BTC' and step['outAmount'] == 0.2 and step['inAsset'] == 'USDT'
    assert venue.calls == ['createOrder:limit:buy:0.2']

@test('sequential obeys the halt verdict and never starts the next hop')
def test_sequential_halts():
    venue = StubVenue('stub', 0.5)
    report = router.execute(router.build_execution_plan(two_hop_route(), {}), {'stub': venue}, SEQ_OPTS)
    assert report['halted'] is True and report['haltReason'] == 'shortfall_exceeds_tolerance' and report['haltStepIndex'] == 0
    assert report['ordersPlaced'] == 1 and report['steps'][1]['status'] == 'skipped' and len(venue.calls) == 1
    unwind = router.build_unwind_plan(report)
    assert unwind['residualCount'] == 1 and unwind['steps'][0]['side'] == 'sell' and unwind['steps'][0]['reachesFrom'] is True

@test('a market order needs BOTH a venue that cannot do IOC and an explicit opt-in')
def test_market_orders_need_two_keys():
    plan = plan_one()
    gtc_only = {'spot': {'createOrder': {'timeInForce': ['GTC']}}}
    no_ioc = StubVenue(features=gtc_only)
    refused = router.execute(plan, {'stub': no_ioc}, SEQ_OPTS)
    assert refused['steps'][0]['status'] == 'failed' and refused['steps'][0]['errorCode'] == 'NotSupported' and no_ioc.calls == []
    allowed = StubVenue(features=gtc_only)
    placed = router.execute(plan, {'stub': allowed}, {**SEQ_OPTS, 'allowMarketOrders': True, 'allowReexecution': True})
    assert placed['steps'][0]['status'] == 'filled' and allowed.calls == ['createOrder:market:buy:0.2']
    capped = StubVenue(features=gtc_only)
    under_cap = router.execute(plan, {'stub': capped}, {**SEQ_OPTS, 'allowMarketOrders': True, 'maxNotionalUsd': 1000, 'allowReexecution': True})
    assert under_cap['steps'][0]['status'] == 'failed' and under_cap['steps'][0]['errorCode'] == 'NotSupported' and capped.calls == []
    unknown = StubVenue(features={})
    assumed = router.execute(plan, {'stub': unknown}, {**SEQ_OPTS, 'allowReexecution': True})
    assert assumed['steps'][0]['status'] == 'filled' and unknown.calls == ['createOrder:limit:buy:0.2']

@test('parallel_within_hop contains a failing leg instead of abandoning its siblings')
def test_parallel_contains_failures():
    route = one_leg_route('buy', 'BTC', 'USDT', 0.1, 100)
    route['hops'][0]['legs'] = [{'exchangeId': eid, 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100} for eid in ('good', 'bad', 'good2')]
    venues = {'good': StubVenue('good'), 'bad': StubVenue('bad', 1, True), 'good2': StubVenue('good2')}
    report = router.execute(router.build_execution_plan(route, {}), venues, {**USD_OPTS, 'strategy': 'parallel_within_hop'})
    assert [s['status'] for s in report['steps']] == ['filled', 'failed', 'filled']
    assert len(report['errors']) == 1 and report['errors'][0]['exchangeId'] == 'bad'
    assert report['halted'] is True and report['haltReason'] == 'order_failed'

@test('best_effort refuses multi-hop and demands both of its acknowledgements')
def test_best_effort_refusals():
    venue = StubVenue()
    multi = router.build_execution_plan(two_hop_route(), {})
    single = plan_one()
    assert_raises(NotSupported, lambda: router.execute(multi, {'stub': venue}, {**USD_OPTS, 'strategy': 'best_effort', 'acknowledgeDispersion': True, 'maxOrders': 5}), 'best_effort multi-hop')
    assert_raises(BadRequest, lambda: router.execute(single, {'stub': venue}, {**USD_OPTS, 'strategy': 'best_effort', 'maxOrders': 5}), 'without acknowledgeDispersion')
    assert_raises(BadRequest, lambda: router.execute(single, {'stub': venue}, {**USD_OPTS, 'strategy': 'best_effort', 'acknowledgeDispersion': True}), 'without maxOrders')
    assert venue.calls == []

@test('best_effort stops at maxOrders and never halts')
def test_best_effort_max_orders():
    route = one_leg_route('buy', 'BTC', 'USDT', 0.1, 100)
    route['hops'][0]['legs'] = [{'exchangeId': eid, 'amount': 0.1, 'averagePrice': 100, 'effectivePrice': 100} for eid in ('a', 'b', 'c')]
    venues = {'a': StubVenue('a'), 'b': StubVenue('b', 0.01), 'c': StubVenue('c')}
    report = router.execute(router.build_execution_plan(route, {}), venues, {**USD_OPTS, 'strategy': 'best_effort', 'acknowledgeDispersion': True, 'maxOrders': 2})
    assert report['ordersPlaced'] == 2 and report['halted'] is False and venues['c'].calls == []
    assert report['steps'][2]['status'] == 'skipped' and report['steps'][2]['errorCode'] == 'max_orders_reached'

@test('a per-call cap overrides the client-level one, in both directions')
def test_per_call_cap_overrides():
    client = OrderRouter({'apiKey': 'k', 'maxNotionalUsd': 100})
    plan = plan_one(0.005, 100000, plan_opts={'slippageBps': 0}, client=client)
    v = client.check_execution_plan_safety(plan, PERMISSIVE_STUB_MARKETS, USD_OPTS)
    assert v[0]['code'] == 'notional_exceeds_cap' and v[0]['limit'] == 100
    assert client.check_execution_plan_safety(plan, PERMISSIVE_STUB_MARKETS, {**USD_OPTS, 'maxNotionalUsd': 1000}) == []
    assert client.check_execution_plan_safety(plan, PERMISSIVE_STUB_MARKETS, {**USD_OPTS, 'maxNotionalUsd': 10})[0]['limit'] == 10
    assert_raises(ExchangeError, lambda: client.assert_under_cap(plan['steps'][0], 0.005, 100000, {'USDT': 1}, {'maxNotionalUsd': 100}), 'last check refuses')
    client.assert_under_cap(plan['steps'][0], 0.005, 100000, {'USDT': 1}, {'maxNotionalUsd': 1000})

@test('best_effort derives the hop count from the steps, not from a key the plan may not carry')
def test_best_effort_derives_hop_count():
    without_hop_count = {k: v for k, v in router.build_execution_plan(two_hop_route(), {}).items() if k != 'hopCount'}
    assert 'hopCount' not in without_hop_count and len(without_hop_count['steps']) == 2
    venue = StubVenue('stub', 0.1)
    assert_raises(NotSupported, lambda: router.execute(without_hop_count, {'stub': venue}, {**USD_OPTS, 'strategy': 'best_effort', 'acknowledgeDispersion': True, 'maxOrders': 5}), 'best_effort across a bridge')
    assert venue.calls == []

@test('venue_supports_ioc reads the dictionary of booleans every real exchange declares')
def test_venue_supports_ioc_dictionary():
    no_ioc = StubVenue(features={'spot': {'createOrder': {'timeInForce': {'IOC': False, 'FOK': False, 'PO': False, 'GTD': False, 'GTC': True}}}})
    with_ioc = StubVenue(features={'spot': {'createOrder': {'timeInForce': {'IOC': True, 'FOK': True, 'PO': True, 'GTD': False, 'GTC': True}}}})
    silent_ioc = StubVenue(features={'spot': {'createOrder': {'timeInForce': {'GTC': True}}}})
    assert router.venue_supports_ioc(no_ioc) is False and router.venue_supports_ioc(with_ioc) is True
    assert router.venue_supports_ioc(silent_ioc) is False and router.venue_supports_ioc(StubVenue(features={})) is True
    plan = plan_one()
    assert router.execute(plan, {'stub': no_ioc}, SEQ_OPTS)['steps'][0]['errorCode'] == 'NotSupported' and no_ioc.calls == []
    allowed = StubVenue(features=no_ioc.features)
    assert router.execute(plan, {'stub': allowed}, {**SEQ_OPTS, 'allowMarketOrders': True, 'allowReexecution': True})['steps'][0]['status'] == 'filled'
    assert allowed.calls == ['createOrder:market:buy:0.2']

@test('limit_protected refuses a non-positive pollIntervalMs before placing anything')
def test_limit_protected_refuses_a_zero_poll_interval():
    plan = plan_one(0.0002, 100000, plan_opts={'slippageBps': 0})
    for interval in (0, -1):
        venue = StubVenue(created_status='open')
        assert_raises(BadRequest, lambda: router.execute(plan, {'stub': venue}, {**USD_OPTS, 'strategy': 'limit_protected', 'orderTimeoutMs': 4, 'pollIntervalMs': interval}), f'pollIntervalMs {interval}')
        assert venue.calls == []
    ok = StubVenue(created_status='open', fetch_order_results=[{'id': 'stub-order', 'status': 'closed', 'filled': 0.0002, 'average': 100000, 'cost': 20}])
    assert router.execute(plan, {'stub': ok}, {**USD_OPTS, 'strategy': 'limit_protected', 'orderTimeoutMs': 4, 'pollIntervalMs': 1})['steps'][0]['status'] == 'filled'

@test('limit_protected keeps the fill from an order the venue canceled on the last poll')
def test_limit_protected_keeps_a_venue_side_cancel_fill():
    venue = StubVenue(created_status='open', cancel_throws=True, fetch_order_results=[
        {'id': 'stub-order', 'status': 'open', 'filled': 0, 'average': 0, 'cost': 0},
        {'id': 'stub-order', 'status': 'canceled', 'filled': 0.0001, 'average': 100000, 'cost': 10},
    ])
    report = router.execute(plan_one(0.0002, 100000, plan_opts={'slippageBps': 0}), {'stub': venue}, {**USD_OPTS, 'strategy': 'limit_protected', 'orderTimeoutMs': 2, 'pollIntervalMs': 1})
    step = report['steps'][0]
    assert 'cancelOrder:stub-order' not in venue.calls and report['openOrders'] == []
    assert step['status'] == 'partial' and step['filledAmount'] == 0.0001 and step['outAmount'] == 0.0001 and step['orderId'] == 'stub-order'
    unwind = router.build_unwind_plan(report)
    assert unwind['residualCount'] == 1 and unwind['steps'][0]['amount'] == 0.0001

@test('a failure after create_order still reports the order id and an open order')
def test_order_id_survives_a_failure_after_create():
    plan = plan_one(0.0002, 100000, plan_opts={'slippageBps': 0})
    report = router.execute(plan, {'stub': StubVenue(created_status='open', fetch_order_throws=True)}, {**USD_OPTS, 'strategy': 'limit_protected', 'orderTimeoutMs': 4, 'pollIntervalMs': 1})
    assert report['steps'][0]['status'] == 'outcome_unknown' and report['haltReason'] == 'outcome_unknown' and report['steps'][0]['orderId'] == 'stub-order'
    assert len(report['openOrders']) == 1 and report['openOrders'][0]['orderId'] == 'stub-order'
    assert report['openOrders'][0]['exchangeId'] == 'stub' and report['openOrders'][0]['reason'] == 'outcome_unknown'
    other = StubVenue(created_status='open')
    ok_report = router.execute(plan, {'stub': other}, {**SEQ_OPTS, 'allowReexecution': True})
    assert ok_report['steps'][0]['orderId'] == 'stub-order' and 'cancelOrder:stub-order' in other.calls and len(ok_report['openOrders']) == 0

@test('a resting order on an immediate path is cancelled, and a cancel that fails halts the route')
def test_resting_order_immediate_path():
    for strategy in ('sequential', 'parallel_within_hop', 'best_effort'):
        opts = {**USD_OPTS, 'strategy': strategy, **({'acknowledgeDispersion': True, 'maxOrders': 4} if strategy == 'best_effort' else {})}
        venue = StubVenue(created_status='open', fetch_order_results=[{'id': 'stub-order', 'status': 'canceled', 'filled': 0.0001, 'average': 100000, 'cost': 10}])
        report = router.execute(plan_one(0.0002, 100000, plan_opts={'slippageBps': 0}), {'stub': venue}, opts)
        assert 'cancelOrder:stub-order' in venue.calls and len(report['openOrders']) == 0
        assert report['steps'][0]['filledAmount'] == 0.0001 and report['steps'][0]['status'] == 'partial'
        failed = router.execute(plan_one(0.0002, 100000, plan_opts={'slippageBps': 0}), {'stub': StubVenue(created_status='open', cancel_throws=True)}, opts)
        assert failed['steps'][0]['status'] == 'outcome_unknown' and len(failed['openOrders']) == 1
        assert failed['openOrders'][0]['orderId'] == 'stub-order' and failed['openOrders'][0]['reason'] == 'cancel_failed'
        ghost = StubVenue(created_status='open', fetch_order_results=[{'id': 'stub-order', 'status': 'open', 'filled': 0, 'average': 0, 'cost': 0}])
        still_open = router.execute(plan_one(0.0002, 100000, plan_opts={'slippageBps': 0}), {'stub': ghost}, opts)
        assert still_open['steps'][0]['status'] == 'outcome_unknown' and len(still_open['openOrders']) == 1 and still_open['openOrders'][0]['reason'] == 'still_open'

@test('a plan carries its age, and a stale one is refused only when asked')
def test_plan_age():
    plan = plan_one(calculatedAt=1000000)
    pinned = OrderRouter({'apiKey': 'k'})
    pinned.now_ms = lambda: 1060000
    opts = {**SEQ_OPTS, 'allowReexecution': True}
    report = pinned.execute(plan, {'stub': StubVenue()}, opts)
    assert report['planAgeMs'] == 60000 and report['steps'][0]['status'] == 'filled'
    strict = StubVenue()
    assert_raises(ExchangeError, lambda: pinned.execute(plan, {'stub': strict}, {**opts, 'maxPlanAgeMs': 30000}), 'stale plan', contains='older than maxPlanAgeMs')
    assert strict.calls == []
    assert pinned.execute(plan, {'stub': StubVenue()}, {**opts, 'maxPlanAgeMs': 120000})['steps'][0]['status'] == 'filled'
    undated = plan_one()
    assert pinned.execute(undated, {'stub': StubVenue()}, opts)['planAgeMs'] == -1
    assert_raises(ExchangeError, lambda: pinned.execute(undated, {'stub': StubVenue()}, {**opts, 'maxPlanAgeMs': 30000}), 'undated plan', contains='carries no calculatedAt')

@test('an unknown strategy is refused even in dry run')
def test_unknown_strategy():
    assert_raises(BadRequest, lambda: router.execute(plan_one(), {}, {'strategy': 'yolo'}), 'an unknown strategy')

@test('atomic_ish demands the whole route pre-funded')
def test_atomic_ish_prefunding():
    plan = router.build_execution_plan(two_hop_route(), {})
    assert router.execute(plan, {'stub': StubVenue()}, {**USD_OPTS, 'strategy': 'atomic_ish'})['ordersPlaced'] == 2
    broke = StubVenue(fetch_balance=lambda: {'free': {'USDT': 1, 'BTC': 0}})
    assert_raises(ExchangeError, lambda: router.execute(plan, {'stub': broke}, {**USD_OPTS, 'strategy': 'atomic_ish'}), 'an underfunded route')

# ---------------------------------------------------------------------------
# 4. fetch_route, HTTP layer, and balances — no network
# ---------------------------------------------------------------------------

class RecordingRouter(OrderRouter):
    def __init__(self, config, body):
        super().__init__(config)
        self.body = body
        self.last_url = self.last_method = self.last_request_id = ''
        self.last_body = {}

    def request(self, url, method='GET', request_body={}, request_id=''):
        self.last_url, self.last_method, self.last_body, self.last_request_id = url, method, request_body, request_id
        return self.body

@test('fetch_route refuses neither-or-both amounts before touching the network')
def test_fetch_route_amount_exclusivity():
    recorder = RecordingRouter({'apiKey': 'k'}, {})
    assert_raises(BadRequest, lambda: recorder.fetch_route('USDT', 'BTC', {}), 'neither amount')
    assert_raises(BadRequest, lambda: recorder.fetch_route('USDT', 'BTC', {'amountIn': 1, 'amountOut': 1}), 'both amounts')
    assert recorder.last_url == ''

@test('fetch_route builds a deterministic query')
def test_fetch_route_query():
    recorder = RecordingRouter({'apiKey': 'k', 'baseUrl': 'https://example.test/api/'}, {'hops': []})
    recorder.fetch_route('usdt', 'btc', {'amountIn': 0.001, 'strategy': 'split_capped', 'maxVenues': 3, 'exchanges': ['binance', 'kraken'], 'certified': True})
    assert recorder.last_url == 'https://example.test/api/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true'
    assert recorder.last_method == 'GET'

@test('a route carrying balances is POSTed, and the holdings never appear in the url')
def test_fetch_route_balances_are_posted():
    recorder = RecordingRouter(API_CFG, {'hops': [], 'balancesApplied': 'binance.BTC:1,binance.USDT:1000'})
    recorder.fetch_route('usdt', 'btc', {'amountIn': 10, 'balances': 'binance.USDT:1000,binance.BTC:1', 'certified': True, 'maxVenues': 2})
    assert recorder.last_method == 'POST' and recorder.last_url == 'https://example.test/api/route'
    assert 'balances' not in recorder.last_url and '1000' not in recorder.last_url
    b = recorder.last_body
    assert b['from'] == 'USDT' and b['to'] == 'BTC' and b['balances'] == 'binance.USDT:1000,binance.BTC:1'
    assert b['amountIn'] == 10 and b['certified'] is True and b['maxVenues'] == 2

@test('an empty-string balances value is still holdings, and still goes by POST')
def test_fetch_route_empty_balances_still_posted():
    recorder = RecordingRouter(API_CFG, {'hops': [], 'balanceEntryCount': 0})
    recorder.fetch_route('usdt', 'btc', {'amountIn': 10, 'balances': ''})
    assert recorder.last_method == 'POST' and recorder.last_body['balances'] == ''

@test('a router that ignored the balances is caught, including when the wallet is empty')
def test_balances_echo_is_verified():
    for bal, label in (('binance.USDT:1000', 'non-empty wallet'), ('', 'empty wallet')):
        assert_raises(ExchangeError, lambda b=bal: RecordingRouter({'apiKey': 'k'}, {'hops': []}).fetch_route('USDT', 'BTC', {'amountIn': 10, 'balances': b}), label)
    assert RecordingRouter({'apiKey': 'k'}, {'hops': [], 'balanceEntryCount': 0}).fetch_route('USDT', 'BTC', {'amountIn': 10, 'balances': ''})['clientRequestedTo'] == 'BTC'
    RecordingRouter({'apiKey': 'k'}, {'hops': []}).fetch_route('USDT', 'BTC', {'amountIn': 10, 'balances': '', 'requireBalancesApplied': False})
    no_bal = RecordingRouter({'apiKey': 'k'}, {'hops': []})
    no_bal.fetch_route('USDT', 'BTC', {'amountIn': 10})
    assert no_bal.last_method == 'GET'

@test('stream_url upgrades the scheme and refuses what /stream/route refuses')
def test_stream_url():
    streamer = OrderRouter(API_CFG)
    url = streamer.stream_url('usdt', 'btc', {'amountIn': 0.001, 'strategy': 'split_capped', 'maxVenues': 3, 'exchanges': ['binance', 'kraken'], 'certified': True})
    assert url == 'wss://example.test/api/stream/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true'
    assert 'includeQuotes' not in url
    assert OrderRouter({'apiKey': 'k', 'baseUrl': 'http://localhost:8080'}).stream_url('USDT', 'BTC', {'amountIn': 1}).startswith('ws://localhost:8080/stream/route?')
    for params, label in (({'amountIn': 1, 'balances': 'binance.USDT:1000'}, 'balances'), ({'amountIn': 1, 'balanceMode': 'require'}, 'balanceMode'), ({}, 'neither'), ({'amountIn': 1, 'amountOut': 1}, 'both')):
        assert_raises(BadRequest, lambda p=params: streamer.stream_url('USDT', 'BTC', p), label)
    assert_raises(ArgumentsRequired, lambda: streamer.stream_url('', 'BTC', {'amountIn': 1}), 'empty from_asset')
    assert_raises(NotSupported, lambda: streamer.watch_route('USDT', 'BTC', {'amountIn': 1}, lambda r: 'continue'), 'no ws in sync python')

@test('a caller-chosen audit id travels as x-request-id')
def test_request_id_header():
    r, s = stubbed(200, json.dumps({'hops': []}), {}, API_CFG)
    r.fetch_route('USDT', 'BTC', {'amountIn': 10, 'requestId': 'caller-chosen-id'})
    assert s.calls[0]['headers']['x-request-id'] == 'caller-chosen-id' and 'requestId' not in s.calls[0]['url']
    r, s = stubbed(200, json.dumps({'hops': []}), {}, API_CFG)
    r.fetch_route('USDT', 'BTC', {'amountIn': 10, 'requestId': 'x' * 201})
    assert 'x-request-id' not in s.calls[0]['headers']

@test('userAgent is sent as User-Agent only when configured')
def test_user_agent_header():
    r, s = stubbed(200, json.dumps({'hops': []}), {}, {'baseUrl': 'https://example.test/api'})
    assert r.user_agent == ''
    r.fetch_route('USDT', 'BTC', {'amountIn': 10})
    assert 'User-Agent' not in s.calls[0]['headers']
    ua = 'ccxt-mcp/1.0.0 (ccxt 4.0.0)'
    r, s = stubbed(200, json.dumps({'hops': []}), {}, {'baseUrl': 'https://example.test/api', 'userAgent': ua})
    assert r.user_agent == ua
    r.fetch_route('USDT', 'BTC', {'amountIn': 10})
    assert s.calls[0]['headers']['User-Agent'] == ua

class StubResponse:
    def __init__(self, status, text, headers):
        self.status_code, self.text, self.headers = status, text, headers

class StubSession:
    def __init__(self, status, text, headers):
        self.status, self.text, self.response_headers, self.calls = status, text, headers, []

    def get(self, url, headers=None, timeout=None):
        self.calls.append({'method': 'GET', 'url': url, 'headers': headers, 'data': None})
        return StubResponse(self.status, self.text, self.response_headers)

    def post(self, url, headers=None, data=None, timeout=None):
        self.calls.append({'method': 'POST', 'url': url, 'headers': headers, 'data': data})
        return StubResponse(self.status, self.text, self.response_headers)

COLD_BODY = json.dumps({'error': 'cache is cold', 'reason': 'cache_cold', 'bookCount': 12, 'freshCount': 0, 'staleCount': 12, 'minFreshBooksForReady': 1})

def stubbed(status, text, headers, config=None):
    r = OrderRouter(config if config is not None else {'apiKey': 'k'})
    r.session = StubSession(status, text, headers)
    return r, r.session

@test('a cold cache is ExchangeNotAvailable, carrying the counts and the retry interval')
def test_cold_cache_is_unavailable():
    r, _ = stubbed(503, COLD_BODY, {'retry-after': '5'})
    assert_raises(ExchangeNotAvailable, lambda: r.fetch_route('USDT', 'BTC', {'amountIn': 10}), 'cold cache', contains=('0 of 12 books fresh', 'retry after 5s'))

@test('a cold cache never borrows the rate-limit window as its retry interval')
def test_cold_cache_ignores_reset_header():
    r, _ = stubbed(503, COLD_BODY, {'x-ratelimit-reset': '59'})
    assert_raises(ExchangeNotAvailable, lambda: r.fetch_route('USDT', 'BTC', {'amountIn': 10}), 'cold cache', contains='0 of 12 books fresh', excludes='retry after')

@test('a 429 names how long to wait, falling back to the window rollover')
def test_rate_limit_names_interval():
    body = json.dumps({'error': 'rate limit exceeded'})
    for headers, expected in (({'retry-after': '30'}, 'retry after 30s'), ({'x-ratelimit-reset': '59'}, 'retry after 59s')):
        r, _ = stubbed(429, body, headers)
        assert_raises(RateLimitExceeded, lambda r=r: r.fetch_route('USDT', 'BTC', {'amountIn': 10}), '429', contains=expected)

@test('a not_ready readiness probe is an ANSWER, not an exception')
def test_readiness_not_ready_returns():
    body = json.dumps({'status': 'not_ready', 'bookCount': 12, 'freshCount': 0, 'staleCount': 12, 'minFreshBooksForReady': 1})
    r, s = stubbed(503, body, {})
    readiness = r.fetch_readiness()
    assert readiness['status'] == 'not_ready' and readiness['freshCount'] == 0 and s.calls[0]['url'] == OrderRouter.DEFAULT_BASE_URL + '/ready'

@test('the read-only endpoints each hit their own path and unwrap their own envelope')
def test_read_only_endpoints():
    checks = (
        ('fetch_health', '/health', {'status': 'ok', 'uptimeSec': 12.5}, lambda res: res['status'] == 'ok'),
        ('fetch_version', '/version', {'version': '2.0.0', 'commit': 'abc'}, lambda res: res['commit'] == 'abc'),
        ('fetch_symbols', '/symbols', {'symbols': ['BTC/USDT', 'ETH/USDT']}, lambda res: res == ['BTC/USDT', 'ETH/USDT']),
        ('fetch_exchanges_status', '/exchanges/status', {'exchanges': [{'exchangeId': 'binance', 'connected': True}]}, lambda res: len(res) == 1 and res[0]['exchangeId'] == 'binance'),
    )
    for method, path, payload, pred in checks:
        r, s = stubbed(200, json.dumps(payload), {}, API_CFG)
        assert pred(getattr(r, method)()) and s.calls[0]['url'] == 'https://example.test/api' + path

@test('a cached book encodes the symbol as ONE path segment')
def test_cached_order_book_path():
    r, s = stubbed(200, json.dumps({'bids': [], 'asks': []}), {}, API_CFG)
    r.fetch_cached_order_book('binance', 'BTC/USDT')
    assert s.calls[0]['url'] == 'https://example.test/api/orderbook/binance/BTC%2FUSDT'
    assert_raises(ArgumentsRequired, lambda: r.fetch_cached_order_book('binance', ''), 'an empty symbol')

@test('a POST carries a JSON body and the key, a GET carries no body at all')
def test_post_body_and_headers():
    cfg = {'apiKey': 'secret-key', 'baseUrl': 'https://example.test/api'}
    r, s = stubbed(200, json.dumps({'hops': []}), {}, cfg)
    r.fetch_route('USDT', 'BTC', {'amountIn': 10, 'balances': 'binance.USDT:1000', 'requireBalancesApplied': False})
    call = s.calls[0]
    assert call['method'] == 'POST' and call['headers']['Content-Type'] == 'application/json' and call['headers']['x-api-key'] == 'secret-key'
    assert json.loads(call['data'])['balances'] == 'binance.USDT:1000' and 'balances' not in call['url']
    r, s = stubbed(200, json.dumps({'hops': []}), {}, cfg)
    r.fetch_route('USDT', 'BTC', {'amountIn': 10})
    assert s.calls[0]['method'] == 'GET' and s.calls[0]['data'] is None

@test('fetch_route_with_balances skips zeros, sorts largest first and reports what it dropped')
def test_fetch_route_with_balances():
    recorder = RecordingRouter({'apiKey': 'k'}, {'hops': [], 'balancesApplied': 'stub.BTC:1,stub.USDT:1000'})
    route = recorder.fetch_route_with_balances('USDT', 'BTC', {'stub': StubVenue()}, {'amountIn': 10})
    assert route['balancesUsed'] == 'stub.USDT:1000,stub.BTC:1' and route['balancesDropped'] == []
    assert recorder.last_method == 'POST' and recorder.last_body['balances'] == 'stub.USDT:1000,stub.BTC:1' and 'balances' not in recorder.last_url

@test('fetch_route_with_balances refuses a route computed against balances the router ignored')
def test_fetch_route_with_balances_requires_echo():
    assert_raises(ExchangeError, lambda: RecordingRouter({'apiKey': 'k'}, {'hops': []}).fetch_route_with_balances('USDT', 'BTC', {'stub': StubVenue()}, {'amountIn': 10}), 'ignored balances')
    route = RecordingRouter({'apiKey': 'k'}, {'hops': []}).fetch_route_with_balances('USDT', 'BTC', {'stub': StubVenue()}, {'amountIn': 10, 'requireBalancesApplied': False})
    assert route['balancesUsed'] == 'stub.USDT:1000,stub.BTC:1'

@test('fetch_route_with_balances trims to the router 64-entry cap, dropping the smallest')
def test_fetch_route_with_balances_entry_cap():
    recorder = RecordingRouter({'apiKey': 'k'}, {'hops': [], 'balancesApplied': 'x'})
    many = StubVenue(fetch_balance=lambda: {'free': {f'C{i}': i + 1 for i in range(70)}})
    route = recorder.fetch_route_with_balances('USDT', 'BTC', {'stub': many}, {'amountIn': 10})
    assert len(route['balancesDropped']) == 6 and len(route['balancesUsed'].split(',')) == 64
    assert all(e['reason'] == 'entry_cap' and e['amount'] <= 6 for e in route['balancesDropped'])

@test('format_number never emits exponent notation')
def test_format_number():
    for val, expected in ((0.0000001, '0.0000001'), (0, '0'), (1000000, '1000000'), (0.5, '0.5'), (1e-15, '0')):
        assert router.format_number(val) == expected
    assert_raises(BadRequest, lambda: router.format_number(1e21), '1e+21 refused')

@test('fixture: a fee in the acquired asset resizes what the next hop is sized on')
def test_fixture_fee_netting():
    cases = fixture['feeNettingCases']
    assert len(cases) > 0, 'the fixture has fee netting cases'
    for case in cases:
        plan = plan_one(case['amount'], case['price'], case['side'], case['base'], case['quote'], plan_opts=case['planOptions'])
        venue = StubVenue(fee_to_charge=case['fee'] or None, trade_fees_to_charge=case['tradeFees'])
        step = router.execute(plan, {'stub': venue}, SEQ_OPTS)['steps'][0]
        exp, where = case['expected'], 'feeNettingCase ' + case['id']
        assert numbers_match(step['filledAmount'], exp['filledAmount']), f"{where}: filledAmount {step['filledAmount']}"
        assert numbers_match(router.number_at(step, 'grossOutAmount', 0), exp['grossOutAmount']), f"{where}: grossOutAmount"
        assert numbers_match(step['outAmount'], exp['outAmount']), f"{where}: outAmount {step['outAmount']}"
        assert numbers_match(step['feeCost'], exp['feeCost']), f"{where}: feeCost {step['feeCost']}"

# ---------------------------------------------------------------------------
# 5. idempotency, hooks, retries, and guards
# ---------------------------------------------------------------------------

@test('a live plan with no requestId is refused: without an identity there is no idempotency')
def test_live_requires_a_plan_identity():
    plan, venue = plan_one(requestId=''), StubVenue()
    assert_raises(BadRequest, lambda: router.execute(plan, {'stub': venue}, SEQ_OPTS), 'no requestId', contains='carries no requestId')
    assert venue.calls == []
    supplied = StubVenue()
    keyed = router.execute(plan, {'stub': supplied}, {**SEQ_OPTS, 'idempotencyKey': 'hand-built-1'})
    assert keyed['planId'] == 'hand-built-1' and keyed['steps'][0]['status'] == 'filled' and 'clientOrderId' not in supplied.params_seen[0]
    assert_raises(BadRequest, lambda: router.execute(plan, {'stub': StubVenue()}, {**SEQ_OPTS, 'idempotencyKey': 'hand-built-1'}), 'duplicate key', contains='already executed')
    overridden = StubVenue()
    report = router.execute(plan_one(), {'stub': overridden}, {**SEQ_OPTS, 'idempotencyKey': 'override-1'})
    assert report['planId'] == 'override-1' and 'clientOrderId' not in overridden.params_seen[0]
    assert router.execute(plan, {'stub': venue}, {**SEQ_OPTS, 'dryRun': True})['dryRun'] is True

@test('execute never sets a clientOrderId: the venue keeps its own, and a caller-supplied one travels untouched')
def test_client_order_id_is_never_injected():
    route = two_hop_route(requestId='fixed-req')
    bare = StubVenue()
    report = router.execute(router.build_execution_plan(route, {}), {'stub': bare}, SEQ_OPTS)
    assert report['planId'] == 'fixed-req' and len(bare.params_seen) == 2
    assert all('clientOrderId' not in p for p in bare.params_seen) and report['steps'][0]['clientOrderId'] == ''
    venue = StubVenue()
    supplied = OrderRouter({'apiKey': 'k'}).execute(router.build_execution_plan(route, {}), {'stub': venue}, {**SEQ_OPTS, 'orderParams': {'clientOrderId': 'caller-supplied', 'reduceOnly': True}})
    assert all(p['clientOrderId'] == 'caller-supplied' for p in venue.params_seen)
    assert venue.params_seen[0]['reduceOnly'] is True and supplied['steps'][0]['clientOrderId'] == 'caller-supplied'

@test('the same plan is refused on a second live execution, and only an explicit opt-in overrides it')
def test_reexecution_is_refused():
    plan = plan_one()
    assert router.execute(plan, {'stub': StubVenue()}, SEQ_OPTS)['steps'][0]['status'] == 'filled'
    again = StubVenue()
    assert_raises(BadRequest, lambda: router.execute(plan, {'stub': again}, SEQ_OPTS), 'reexec', contains='already executed')
    assert again.calls == []
    rebuilt = plan_one(requestId=plan['requestId'])
    third = StubVenue()
    assert_raises(BadRequest, lambda: router.execute(rebuilt, {'stub': third}, SEQ_OPTS), 'rebuilt reexec', contains='already executed')
    assert third.calls == []
    allowed = StubVenue()
    assert router.execute(plan, {'stub': allowed}, {**SEQ_OPTS, 'allowReexecution': True})['steps'][0]['status'] == 'filled' and len(allowed.calls) > 0

@test('a dry run never consumes a plan, and a halted live run always does')
def test_dry_run_does_not_consume_a_plan():
    plan = plan_one()
    router.execute(plan, {'stub': StubVenue()}, {**SEQ_OPTS, 'dryRun': True})
    assert router.execute(plan, {'stub': StubVenue()}, SEQ_OPTS)['steps'][0]['status'] == 'filled'
    failed_plan = plan_one()
    assert router.execute(failed_plan, {'stub': StubVenue(fail_create=True)}, SEQ_OPTS)['halted'] is True
    retry = StubVenue()
    assert_raises(BadRequest, lambda: router.execute(failed_plan, {'stub': retry}, SEQ_OPTS), 'halted plan consumed', contains='already executed')
    assert retry.calls == []

@test('the re-execution ledger is bounded, evicts oldest-first, and says so by re-allowing an evicted plan')
def test_re_execution_ledger_is_bounded():
    bounded, cap = OrderRouter({'apiKey': 'k'}), OrderRouter.MAX_EXECUTED_PLAN_IDS
    for i in range(cap):
        bounded.record_executed_plan(f'plan-{i}')
    assert len(bounded.executed_plan_ids) == cap and bounded.has_executed_plan('plan-0') is True
    for i in range(cap, cap + 100):
        bounded.record_executed_plan(f'plan-{i}')
    assert len(bounded.executed_plan_ids) == cap and len(bounded.executed_plan_id_set) == cap
    assert all(bounded.has_executed_plan(f'plan-{i}') is False for i in range(100))
    assert bounded.has_executed_plan('plan-100') is True and bounded.has_executed_plan(f'plan-{cap + 99}') is True
    assert bounded.executed_plan_ids[0] == 'plan-100'
    bounded.record_executed_plan('plan-100')
    assert len(bounded.executed_plan_ids) == cap and bounded.executed_plan_ids[0] == 'plan-100'
    plan = plan_one(client=bounded)
    bounded.execute(plan, {'stub': StubVenue()}, SEQ_OPTS)
    refused = StubVenue()
    assert_raises(BadRequest, lambda: bounded.execute(plan, {'stub': refused}, SEQ_OPTS), 'remembered', contains='already executed')
    assert refused.calls == []
    for i in range(cap):
        bounded.record_executed_plan(f'flush-{i}')
    assert bounded.has_executed_plan(plan['requestId']) is False
    reexec = StubVenue()
    assert bounded.execute(plan, {'stub': reexec}, SEQ_OPTS)['steps'][0]['status'] == 'filled' and len(reexec.calls) > 0

@test('onStep sees every step and can stop the route')
def test_on_step_sees_every_step_and_can_stop_the_route():
    plan, venue, seen = router.build_execution_plan(two_hop_route(), {}), StubVenue(), []

    def on_step(event):
        seen.append(event)
        return 'halt' if event['stepIndex'] == 0 else ''

    report = router.execute(plan, {'stub': venue}, {**SEQ_OPTS, 'onStep': on_step})
    assert len(seen) == 1 and seen[0]['stepIndex'] == 0 and seen[0]['status'] == 'filled'
    assert seen[0]['stepsRemaining'] == len(plan['steps']) - 1 and seen[0]['reconciliation'] is not None
    assert report['halted'] is True and report['haltReason'] == 'halted_by_on_step' and report['haltStepIndex'] == 0
    assert report['steps'][1]['status'] == 'skipped' and report['ordersPlaced'] == 1 and count_create_calls(venue) == 1

@test('an onStep that throws is recorded, and does not take the run down with it')
def test_an_on_step_that_throws_is_recorded():
    def on_step(event):
        raise ExchangeError('hook is broken')

    report = router.execute(plan_one(), {'stub': StubVenue()}, {**SEQ_OPTS, 'onStep': on_step})
    assert report['halted'] is False and report['steps'][0]['status'] == 'filled'
    codes = [entry['code'] for entry in report['errors']]
    assert any(code.startswith('on_step_hook_failed') for code in codes), f'got {json.dumps(codes)}'

@test('onStep can only narrow: it cannot resume a route the reconciliation already halted')
def test_on_step_can_only_narrow():
    plan = router.build_execution_plan(two_hop_route(), {})
    report = router.execute(plan, {'stub': StubVenue('stub', 0.1)}, {**SEQ_OPTS, 'onStep': lambda e: 'continue'})
    assert report['halted'] is True and report['haltReason'] == 'shortfall_exceeds_tolerance'
    assert report['ordersPlaced'] == 1 and report['steps'][1]['status'] == 'skipped'

@test('retryFailedSteps re-places a rejected step as a fresh order, and never retries an unknown outcome')
def test_retry_failed_steps():
    relents = StubVenue(fail_create_times=1)
    report = router.execute(plan_one(), {'stub': relents}, {**SEQ_OPTS, 'retryFailedSteps': 2, 'retryDelayMs': 0})
    assert report['steps'][0]['status'] == 'filled' and report['steps'][0]['attempt'] == 1
    assert len(relents.params_seen) == 2 and all('clientOrderId' not in p for p in relents.params_seen)
    unknown = StubVenue(timeout_create=True)
    second = router.execute(plan_one(), {'stub': unknown}, {**SEQ_OPTS, 'retryFailedSteps': 5, 'retryDelayMs': 0})
    assert second['steps'][0]['status'] == 'outcome_unknown' and count_create_calls(unknown) == 1

@test('options.live is refused, not ignored: the old knob cannot silently place orders')
def test_live_option_is_refused():
    plan, venue = plan_one(), StubVenue()
    for live_val in (False, True):
        assert_raises(BadRequest, lambda v=live_val: router.execute(plan, {'stub': venue}, {**USD_OPTS, 'live': v}), f'live={live_val}')
    assert venue.calls == []

@test('a wallet read that straddles an invalidation never becomes the cache')
def test_balance_generation_guard():
    venue = StubVenue()
    held = OrderRouter({'venues': {'stub': venue}, 'trackBalances': True})
    original = venue.fetch_balance

    def invalidating_read():
        held.invalidate_balances()
        return original()

    venue.fetch_balance = invalidating_read
    assert held.load_balances(True) != '' and not held.balances_loaded
    venue.fetch_balance = original
    held.load_balances(True)
    assert held.balances_loaded
    held.execute(plan_one(client=held), {'stub': StubVenue('stub', 1, True)}, {**USD_OPTS, 'idempotencyKey': 'halted-drops-cache'})
    assert not held.balances_loaded

@test('watch_route applies the same venue filter fetch_route does')
def test_stream_url_applies_the_venue_filter():
    held = OrderRouter({'venues': {'stub': StubVenue(), 'other': StubVenue('other')}, 'baseUrl': 'https://example.test/api'})
    assert 'exchanges=other%2Cstub' in held.stream_url('USDT', 'BTC', {'amountIn': 1})
    explicit = held.stream_url('USDT', 'BTC', {'amountIn': 1, 'exchanges': ['kraken']})
    assert 'kraken' in explicit and 'stub' not in explicit
    assert 'exchanges=' not in OrderRouter({'baseUrl': 'https://example.test/api'}).stream_url('USDT', 'BTC', {'amountIn': 1})

@test('join_balances spells an unqualified holding without a leading dot')
def test_join_balances_separator():
    assert router.join_balances([{'asset': 'USDT', 'amount': 100}]) == 'USDT:100'
    assert router.join_balances([{'exchangeId': 'mexc', 'asset': 'USDT', 'amount': 100}]) == 'mexc.USDT:100'
    assert router.join_balances([{'asset': 'USDT', 'amount': 100}, {'exchangeId': 'mexc', 'asset': 'BTC', 'amount': 0.5}]) == 'USDT:100,mexc.BTC:0.5'

def test_order_router():
    failures = 0
    for i, (name, function) in enumerate(TESTS, 1):
        try:
            function()
            print(f'ok {i} - {name}')
        except Exception as e:
            failures += 1
            print(f'not ok {i} - {name}')
            print(f'  {type(e).__name__}: {e}')
    print(f'1..{len(TESTS)}')
    if failures > 0:
        raise AssertionError(f'{failures} of {len(TESTS)} OrderRouter tests failed')
    print('OrderRouter tests passed!')

if __name__ == '__main__':
    try:
        test_order_router()
    except AssertionError as error:
        print(str(error))
        sys.exit(1)
