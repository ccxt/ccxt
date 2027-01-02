<?php
// NO_AUTO_TRANSPILE
// OrderRouter — offline tests, PHP port. Run: php php/test/base/test_order_router.php

namespace ccxt\async;

// Declared here rather than in a fixture file so the suite stays one file.
class OrderRouterFakeAsyncVenue {
    public $id = 'stub';
    public function amountToPrecision($symbol, $amount) { return (string) $amount; }
    public function priceToPrecision($symbol, $price) { return (string) $price; }
    public function loadMarkets($reload = false, $params = []) { return []; }
    public function createOrder($symbol, $type, $side, $amount, $price = null, $params = []) {
        throw new \Exception('the guard must fire before any order is dispatched');
    }
}

namespace ccxt;

if (!defined('PATH_TO_CCXT')) {
    define('PATH_TO_CCXT', dirname(__DIR__, 2) . DIRECTORY_SEPARATOR);
}
foreach (['ArgumentsRequired', 'BadRequest', 'NotSupported', 'InsufficientFunds', 'AuthenticationError', 'RateLimitExceeded', 'RequestTimeout', 'ExchangeNotAvailable', 'OrderRouter'] as $file) {
    require_once PATH_TO_CCXT . $file . '.php';
}

class OrderRouterTestFailure extends \Exception {}
const ORDER_ROUTER_TEST_TOLERANCE = 1e-9;

function or_assert($cond, $msg) {
    if (!$cond) {
        throw new OrderRouterTestFailure($msg);
    }
}

function or_throws($fn, $cls, $msg) {
    try {
        $fn();
    } catch (\Throwable $e) {
        or_assert($e instanceof $cls, "$msg: expected $cls, got " . get_class($e) . ' (' . $e->getMessage() . ')');
        return;
    }
    or_assert(false, "$msg: expected $cls, nothing was thrown");
}

function or_text($v) {
    return is_bool($v) ? ($v ? 'true' : 'false') : ($v === null ? 'null' : (is_array($v) ? json_encode($v) : strval($v)));
}

function or_num_match($a, $b) {
    if ($a === $b) {
        return true;
    }
    // Infinity only matches itself; avoids INF <= INF matching any expectation.
    if (!is_finite($a) || !is_finite($b)) {
        return false;
    }
    return abs($a - $b) <= ORDER_ROUTER_TEST_TOLERANCE * max(1, abs($a), abs($b));
}

function or_near($a, $b, $msg) {
    or_assert(or_num_match(floatval($a), floatval($b)), $msg);
}

function or_matches($actual, $expected, $where) {
    if (is_array($expected) && array_is_list($expected)) {
        or_assert(is_array($actual) && array_is_list($actual), "$where: expected a list, got " . or_text($actual));
        or_assert(count($actual) === count($expected), "$where: array length, expected " . count($expected) . ', got ' . count($actual));
        foreach ($expected as $i => $item) {
            or_matches($actual[$i], $item, "{$where}[{$i}]");
        }
        return;
    }
    if (is_array($expected)) {
        or_assert(is_array($actual), "$where: expected a dictionary, got " . or_text($actual));
        $ek = array_keys($expected);
        $ak = array_keys($actual);
        sort($ek, SORT_STRING);
        sort($ak, SORT_STRING);
        or_assert($ek === $ak, "$where: key set, expected [" . implode(',', $ek) . '], got [' . implode(',', $ak) . ']');
        foreach ($ek as $k) {
            or_matches($actual[$k], $expected[$k], "$where.$k");
        }
        return;
    }
    if (is_int($expected) || is_float($expected)) {
        or_assert(is_int($actual) || is_float($actual), "$where: expected a number, got " . or_text($actual));
        or_assert(or_num_match(floatval($actual), floatval($expected)), "$where: expected " . or_text($expected) . ', got ' . or_text($actual));
        return;
    }
    or_assert($actual === $expected, "$where: expected " . or_text($expected) . ', got ' . or_text($actual));
}

function or_fixture($key = null) {
    static $fixture = null;
    if ($fixture === null) {
        $path = dirname(__DIR__, 3) . '/ts/src/test/base/fixtures/orderRouter.json';
        $fixture = json_decode(file_get_contents($path), true);
        or_assert(is_array($fixture), 'the shared fixture could not be read from ' . $path);
    }
    if ($key === null) {
        return $fixture;
    }
    or_assert(count($fixture[$key]) > 0, "the fixture has $key");
    return $fixture[$key];
}

function or_markets($limits = null) {
    $limits = $limits ?? ['amount' => ['min' => 0, 'max' => 0], 'price' => ['min' => 0, 'max' => 0], 'cost' => ['min' => 0, 'max' => 0]];
    return ['stub' => ['BTC/USDT' => ['symbol' => 'BTC/USDT', 'base' => 'BTC', 'quote' => 'USDT', 'precision' => ['amount' => 0, 'price' => 0], 'limits' => $limits]]];
}

function or_next_req_id() {
    static $n = 0;
    return 'test-req-' . (++$n);
}

function or_route($side = 'buy', $base = 'BTC', $quote = 'USDT', $amount = 0.2, $price = 100, $extra = []) {
    $in = ($side === 'buy') ? $amount * $price : $amount;
    $out = ($side === 'buy') ? $amount : $amount * $price;
    return array_merge([
        'requestId' => or_next_req_id(), 'from' => ($side === 'buy') ? $quote : $base, 'to' => ($side === 'buy') ? $base : $quote,
        'strategy' => 'best_single', 'exactSide' => 'in', 'amountIn' => $in, 'amountOut' => $out,
        'fullyFillable' => true, 'fillRatio' => 1, 'unroutableReason' => null,
        'hops' => [[
            'pair' => "$base/$quote", 'side' => $side, 'base' => $base, 'quote' => $quote,
            'amountIn' => $in, 'amountOut' => $out, 'fullyFillable' => true,
            'legs' => [['exchangeId' => 'stub', 'amount' => $amount, 'averagePrice' => $price, 'takerFeeRate' => 0, 'feeCost' => 0, 'effectivePrice' => $price]],
        ]],
    ], $extra);
}

function or_plan($router, $amount = 0.2, $price = 100, $opts = [], $side = 'buy', $extra = []) {
    return $router->buildExecutionPlan(or_route($side, 'BTC', 'USDT', $amount, $price, $extra), $opts);
}

function or_two_hop_route() {
    $leg = [['exchangeId' => 'stub', 'amount' => 0.2, 'averagePrice' => 100, 'effectivePrice' => 100]];
    return [
        'requestId' => or_next_req_id(), 'from' => 'USDT', 'to' => 'SOL', 'strategy' => 'best_single', 'exactSide' => 'in',
        'amountIn' => 20, 'amountOut' => 0.2, 'fullyFillable' => true, 'fillRatio' => 1, 'unroutableReason' => null,
        'hops' => [
            ['pair' => 'BTC/USDT', 'side' => 'buy', 'base' => 'BTC', 'quote' => 'USDT', 'amountIn' => 20, 'amountOut' => 0.2, 'legs' => $leg],
            ['pair' => 'BTC/USDT', 'side' => 'sell', 'base' => 'BTC', 'quote' => 'USDT', 'amountIn' => 0.2, 'amountOut' => 20, 'legs' => $leg],
        ],
    ];
}

function or_seq($extra = []) {
    return array_merge(['strategy' => 'sequential', 'usdRates' => ['USDT' => 1]], $extra);
}

function or_venue($id = 'stub', $props = []) {
    $v = new OrderRouterStubVenue($id);
    foreach ($props as $k => $val) {
        $v->$k = $val;
    }
    return $v;
}

function or_create_calls($venue) {
    return count(array_filter($venue->calls, fn($c) => str_starts_with($c, 'createOrder')));
}

function or_refuses_plan($router, $route, $fragment, $msg) {
    try {
        $router->buildExecutionPlan($route, []);
    } catch (\Throwable $e) {
        or_assert(str_contains($e->getMessage(), $fragment), "$msg: threw \"{$e->getMessage()}\", expected \"$fragment\"");
        return;
    }
    or_assert(false, "$msg: nothing was thrown");
}

class OrderRouterStubVenue {
    public $id, $markets, $fillRatio, $failCreate, $feeToCharge = null, $invalidateDuringRead = null;
    public $calls = [], $fetchOrderResults = [], $tradeFeesToCharge = [], $paramsSeen = [];
    public $fetchOrderThrows = false, $cancelThrows = false, $timeoutCreate = false;
    public $createdStatus = '', $failCreateTimes = 0;
    public $features = ['spot' => ['createOrder' => ['timeInForce' => ['GTC', 'IOC']]]];
    public $balance = ['free' => ['USDT' => 1000, 'BTC' => 1, 'ZERO' => 0], 'total' => ['USDT' => 1000, 'BTC' => 1]];

    public function __construct($id, $fillRatio = 1, $failCreate = false) {
        $this->id = $id;
        $this->fillRatio = $fillRatio;
        $this->failCreate = $failCreate;
        $this->markets = or_markets()['stub'];
    }
    public function fetchOrder($id, $symbol) {
        $this->calls[] = 'fetchOrder:' . $id;
        if ($this->fetchOrderThrows) {
            throw new ExchangeError('stub cannot read the order back');
        }
        return count($this->fetchOrderResults) ? array_shift($this->fetchOrderResults) : ['id' => $id, 'status' => 'closed', 'filled' => 0, 'average' => 0, 'cost' => 0];
    }
    public function cancelOrder($id, $symbol) {
        $this->calls[] = 'cancelOrder:' . $id;
        if ($this->cancelThrows) {
            throw new ExchangeError('stub refuses to cancel');
        }
        return ['id' => $id, 'status' => 'canceled'];
    }
    public function loadMarkets() { $this->calls[] = 'loadMarkets'; return $this->markets; }
    public function amountToPrecision($symbol, $amount) { return json_encode($amount); }
    public function priceToPrecision($symbol, $price) { return json_encode($price); }
    public function fetchBalance() {
        $this->calls[] = 'fetchBalance';
        if ($this->invalidateDuringRead !== null) {
            $this->invalidateDuringRead->invalidateBalances();
        }
        return $this->balance;
    }
    public function createOrder($symbol, $type, $side, $amount, $price = null, $params = []) {
        $this->calls[] = "createOrder:$type:$side:" . json_encode($amount);
        $this->paramsSeen[] = $params;
        if ($this->timeoutCreate) {
            throw new RequestTimeout('stub timed out');
        }
        if ($this->failCreateTimes > 0) {
            $this->failCreateTimes--;
            throw new ExchangeError('stub refuses, for now');
        }
        if ($this->failCreate) {
            throw new ExchangeError('stub refuses');
        }
        $filled = $amount * $this->fillRatio;
        $avg = $price ?? 100;
        $body = ['id' => 'stub-order', 'status' => $this->createdStatus ?: 'closed', 'filled' => $filled, 'average' => $avg, 'cost' => $filled * $avg];
        if (array_key_exists('clientOrderId', $params)) {
            $body['clientOrderId'] = $params['clientOrderId'];
        }
        if ($this->feeToCharge !== null) {
            $body['fee'] = $this->feeToCharge;
        }
        if ($this->tradeFeesToCharge) {
            $body['trades'] = array_map(fn($f) => ['fee' => $f], $this->tradeFeesToCharge);
        }
        return $body;
    }
}

class OrderRouterRecorder extends OrderRouter {
    public $lastUrl = '', $lastMethod = '', $lastBody = [], $lastRequestId = '', $body;
    public function __construct($config, $body) { parent::__construct($config); $this->body = $body; }
    public function request($url, $method = 'GET', $requestBody = [], $requestId = '') {
        $this->lastUrl = $url; $this->lastMethod = $method; $this->lastBody = $requestBody; $this->lastRequestId = $requestId;
        return $this->body;
    }
}

class OrderRouterPinnedClock extends OrderRouter {
    public $pinnedNowMs = 0;
    public function nowMs() { return $this->pinnedNowMs; }
}

function test_order_router() {
    $router = new OrderRouter(['apiKey' => 'test-key']);
    $f = or_fixture();
    $tests = [
        'fixture: buildExecutionPlan' => function ($router) use ($f) {
            foreach (or_fixture('planCases') as $tc) {
                or_matches($router->buildExecutionPlan($f['routes'][$tc['route']], $tc['options']), $tc['expected'], 'planCase ' . $tc['id']);
            }
        },
        'fixture: buildExecutionPlan is deterministic and does not mutate its input' => function ($router) use ($f) {
            foreach ($f['planCases'] as $tc) {
                $route = $f['routes'][$tc['route']];
                $before = json_encode($route);
                $first = $router->buildExecutionPlan($route, $tc['options']);
                $second = $router->buildExecutionPlan($route, $tc['options']);
                or_matches($second, $first, 'planCase ' . $tc['id'] . ' repeated');
                or_assert(json_encode($route) === $before, 'planCase ' . $tc['id'] . ': the route was mutated');
            }
        },
        'fixture: checkExecutionPlanSafety' => function ($router) use ($f) {
            foreach (or_fixture('safetyCases') as $tc) {
                $plan = $router->buildExecutionPlan($f['routes'][$tc['route']], $tc['planOptions']);
                or_matches($router->checkExecutionPlanSafety($plan, $f['marketSets'][$tc['markets']], $tc['options']), $tc['expected'], 'safetyCase ' . $tc['id']);
            }
        },
        'fixture: reconcileExecutionStep' => function ($router) use ($f) {
            foreach (or_fixture('reconcileCases') as $tc) {
                $plan = isset($tc['plan']) ? $f['plans'][$tc['plan']] : $router->buildExecutionPlan($f['routes'][$tc['route']], $tc['planOptions']);
                or_matches($router->reconcileExecutionStep($plan, $tc['stepIndex'], $tc['realisedOut']), $tc['expected'], 'reconcileCase ' . $tc['id']);
            }
        },
        'fixture: a sequence of reconciliations on one hop' => function ($router) {
            foreach (or_fixture('reconcileSequenceCases') as $tc) {
                $steps = json_decode(json_encode($tc['steps']), true);
                foreach ($tc['calls'] as $c => $call) {
                    // Rebuild plan from working steps each call (PHP copies arrays on assignment).
                    $plan = ['steps' => $steps, 'reconcileToleranceRatio' => $tc['reconcileToleranceRatio']];
                    $rec = $router->reconcileExecutionStep($plan, $call['stepIndex'], $call['realisedOut']);
                    or_near($rec['scale'], $tc['expectedScales'][$c], "reconcileSequenceCase {$tc['id']} call $c: scale {$rec['scale']}");
                    $router->applyResize($steps, $rec);
                }
                foreach ($steps as $si => $step) {
                    or_near($step['amount'], $tc['expectedAmounts'][$si], "reconcileSequenceCase {$tc['id']} step $si: amount {$step['amount']}");
                }
            }
        },
        'a route that does not run from the requested asset to the requested asset is refused' => function ($router) {
            or_refuses_plan($router, or_route('buy', 'BTC', 'USDT', 0.1, 100, ['clientRequestedFrom' => 'USDT', 'clientRequestedTo' => 'ETH']), 'produces BTC, not the requested ETH', 'a produces mismatch');
        },
        'a route that spends an asset the caller never offered is refused' => function ($router) {
            or_refuses_plan($router, or_route('buy', 'BTC', 'USDT', 0.1, 100, ['clientRequestedFrom' => 'EUR', 'clientRequestedTo' => 'BTC']), 'spends USDT, not the requested EUR', 'a spends mismatch');
        },
        'a bridged route whose hops do not connect is refused' => function ($router) {
            $route = or_two_hop_route();
            $route['hops'][1]['base'] = 'DOGE';
            $route['hops'][1]['quote'] = 'EUR';
            or_refuses_plan($router, $route, 'spends DOGE but the previous hop produced BTC', 'a broken chain');
        },
        'a well-formed route still plans normally' => function ($router) {
            $plan = or_plan($router, 0.1, 100, [], 'buy', ['clientRequestedFrom' => 'USDT', 'clientRequestedTo' => 'BTC']);
            or_assert(count($plan['steps']) === 1, 'a coherent route still plans');
        },
        'fixture: buildUnwindPlan' => function ($router) use ($f) {
            foreach (or_fixture('unwindCases') as $tc) {
                or_matches($router->buildUnwindPlan($f['reports'][$tc['report']]), $tc['expected'], 'unwindCase ' . $tc['id']);
            }
        },
        'fixture: formatNumber spells one number one way in all six languages' => function ($router) {
            foreach (or_fixture('formatNumberCases') as $tc) {
                $actual = $router->formatNumber($tc['value']);
                or_assert($actual === $tc['expected'], "formatNumberCase {$tc['id']}: expected {$tc['expected']}, got $actual");
            }
        },
        'fixture: a fee in the acquired asset resizes what the next hop is sized on' => function ($router) {
            foreach (or_fixture('feeNettingCases') as $tc) {
                $plan = $router->buildExecutionPlan(or_route($tc['side'], $tc['base'], $tc['quote'], $tc['amount'], $tc['price']), $tc['planOptions']);
                $v = or_venue('stub', ['tradeFeesToCharge' => $tc['tradeFees']] + (count($tc['fee']) ? ['feeToCharge' => $tc['fee']] : []));
                $step = $router->execute($plan, ['stub' => $v], or_seq())['steps'][0];
                $exp = $tc['expected'];
                $w = 'feeNettingCase ' . $tc['id'];
                or_near($step['filledAmount'], $exp['filledAmount'], "$w: filledAmount " . json_encode($step['filledAmount']));
                or_near($router->numberAt($step, 'grossOutAmount', 0), $exp['grossOutAmount'], "$w: grossOutAmount " . json_encode($router->numberAt($step, 'grossOutAmount', 0)));
                or_near($step['outAmount'], $exp['outAmount'], "$w: outAmount " . json_encode($step['outAmount']));
                or_near($step['feeCost'], $exp['feeCost'], "$w: feeCost " . json_encode($step['feeCost']));
            }
        },
        'fixture: numberAt reads one number grammar in all six languages' => function ($router) {
            foreach (or_fixture('numberCases') as $tc) {
                $actual = $router->numberAt($tc['container'], $tc['key'], $tc['default']);
                or_assert(is_int($actual) || is_float($actual), "numberCase {$tc['id']}: not a number");
                or_near($actual, $tc['expected'], "numberCase {$tc['id']}: expected " . or_text($tc['expected']) . ', got ' . or_text($actual));
            }
        },
        'constructor: the service is public, and maxNotionalUsd is an opt-in guardrail at any size' => function ($router) {
            or_assert((new OrderRouter([]))->apiKey === '', 'no key is the normal case now');
            or_assert((new OrderRouter(['apiKey' => 'still-works']))->apiKey === 'still-works', 'a supplied key is kept and sent');
            foreach ([[250000, 'honoured exactly'], [0.05, 'cents legitimate'], [0, '0 is explicit no cap']] as [$cap, $msg]) {
                or_assert((new OrderRouter(['apiKey' => 'k', 'maxNotionalUsd' => $cap]))->maxNotionalUsd === $cap, $msg);
            }
            or_assert((new OrderRouter(['apiKey' => 'k']))->maxNotionalUsd === OrderRouter::NO_CAP && OrderRouter::NO_CAP === 0, 'default is NO_CAP (0)');
            or_throws(fn() => new OrderRouter(['apiKey' => 'k', 'maxNotionalUsd' => -1]), BadRequest::class, 'a negative cap is a typo, not a policy');
        },
        'a hand-built plan carrying only the required fields is executable' => function ($router) {
            $plan = ['requestId' => 'hand-built-0001', 'calculatedAt' => 1700000000000, 'steps' => [['exchangeId' => 'stub', 'symbol' => 'BTC/USDT', 'side' => 'buy', 'amount' => 1, 'base' => 'BTC', 'quote' => 'USDT', 'hopIndex' => 0, 'expectedPrice' => 100]]];
            $bounded = or_markets(['amount' => ['min' => 0.0001, 'max' => 0], 'price' => ['min' => 1, 'max' => 1000000], 'cost' => ['min' => 10, 'max' => 0]]);
            $blocking = array_column(array_filter($router->checkExecutionPlanSafety($plan, $bounded, ['usdRates' => ['USDT' => 1]]), fn($v) => $v['blocking']), 'code');
            or_assert(count($blocking) === 0, "the manual's own minimal plan must not be refused: " . implode(', ', $blocking));
        },
        'the derived limit price and notional follow amount and expectedPrice' => function ($router) {
            $step = ['amount' => 2, 'expectedPrice' => 100];
            or_near($router->stepLimitPrice($step), 100, 'no limitPrice falls back to expectedPrice');
            or_near($router->stepNotionalQuote($step), 200, 'no notionalQuote is amount * expectedPrice');
            $exp = $step + ['limitPrice' => 99, 'notionalQuote' => 1];
            or_near($router->stepLimitPrice($exp), 99, 'an explicit limitPrice wins');
            or_near($router->stepNotionalQuote($exp), 1, 'an explicit notionalQuote wins');
        },
        'the limit price sits on the side that costs you, and only there' => function ($router) {
            or_assert(or_plan($router, 1, 100, ['slippageBps' => 100], 'buy')['steps'][0]['limitPrice'] === 101.0, 'a buy pays up to 1% more');
            or_assert(or_plan($router, 1, 100, ['slippageBps' => 100], 'sell')['steps'][0]['limitPrice'] === 99.0, 'a sell accepts down to 1% less');
            or_near(or_plan($router, 1, 100, ['slippageBps' => 0], 'buy')['steps'][0]['limitPrice'], 100, 'zero slippage means the expected price');
        },
        'a cap that IS set binds exactly, at whatever size, and includes the slippage' => function ($router) {
            $m = or_markets();
            $capped = ['usdRates' => ['USDT' => 1], 'maxNotionalUsd' => 25];
            foreach ([0.24, 0.25] as $amt) {
                or_assert(count($router->checkExecutionPlanSafety(or_plan($router, $amt, 100, ['slippageBps' => 0]), $m, $capped)) === 0, "$amt passes 25 USD cap");
            }
            foreach ([[0.2501, 0, 'above cap'], [0.249, 100, 'slipped above cap']] as [$amt, $bps, $msg]) {
                $v = $router->checkExecutionPlanSafety(or_plan($router, $amt, 100, ['slippageBps' => $bps]), $m, $capped);
                or_assert(count($v) === 1 && $v[0]['code'] === 'notional_exceeds_cap' && $v[0]['blocking'] === true, $msg);
            }
            $large = or_plan($router, 20, 100, ['slippageBps' => 0]);
            or_assert(count($router->checkExecutionPlanSafety($large, $m, ['usdRates' => ['USDT' => 1], 'maxNotionalUsd' => 5000])) === 0, '2,000 USD under 5,000 cap');
            or_assert($router->checkExecutionPlanSafety($large, $m, ['usdRates' => ['USDT' => 1], 'maxNotionalUsd' => 1000])[0]['code'] === 'notional_exceeds_cap', '2,000 USD trips 1,000 cap');
        },
        'with no cap set, no notional check runs at all' => function ($router) {
            $m = or_markets();
            $large = or_plan($router, 1000, 100, ['slippageBps' => 0]);
            or_assert(count($router->checkExecutionPlanSafety($large, $m, ['usdRates' => ['USDT' => 1]])) === 0, '100,000 USD passes when no cap is set');
            or_assert(count($router->checkExecutionPlanSafety($large, $m, [])) === 0, 'and needs no usdRates at all');
        },
        'a step that cannot be valued in USD BLOCKS when a cap is in force — it is never skipped' => function ($router) {
            $m = or_markets();
            $plan = or_plan($router, 0.0001, 100, ['slippageBps' => 0]);
            foreach ([[], ['ETH' => 3000, 'DOGE' => 0.09]] as $rates) {
                $v = $router->checkExecutionPlanSafety($plan, $m, ['usdRates' => $rates, 'maxNotionalUsd' => 25]);
                or_assert(count($v) === 1 && $v[0]['code'] === 'notional_unvaluable' && $v[0]['blocking'] === true, 'unvaluable blocks');
            }
            foreach ([['USDT' => 1], ['BTC' => 100]] as $rates) {
                or_assert(count($router->checkExecutionPlanSafety($plan, $m, ['usdRates' => $rates, 'maxNotionalUsd' => 25])) === 0, 'either side rate values it');
            }
        },
        'USDT is not assumed to be one dollar; USD is' => function ($router) {
            $m = or_markets();
            $plan = or_plan($router, 0.1, 100, ['slippageBps' => 0]);
            $v = $router->checkExecutionPlanSafety($plan, $m, ['usdRates' => ['USD' => 1], 'maxNotionalUsd' => 25]);
            or_assert(count($v) === 1 && $v[0]['code'] === 'notional_unvaluable', 'USDT is not USD');
            or_assert(count($router->checkExecutionPlanSafety($plan, $m, ['usdRates' => ['USDT' => 0.4], 'maxNotionalUsd' => 25])) === 0, 'depegged rate respected');
        },
        'an empty plan is not a safe plan' => function ($router) use ($f) {
            $plan = $router->buildExecutionPlan($f['routes']['unroutable'], []);
            or_assert(count($plan['steps']) === 0, 'an unroutable route has no steps');
            $v = $router->checkExecutionPlanSafety($plan, or_markets(), ['usdRates' => ['USDT' => 1]]);
            or_assert(count($v) === 1 && $v[0]['code'] === 'empty_plan' && $v[0]['blocking'] === true, 'empty plan blocks');
        },
        'reconcileExecutionStep never scales a downstream order UP' => function ($router) use ($f) {
            $plan = $router->buildExecutionPlan($f['routes']['multiHop'], []);
            $over = $router->reconcileExecutionStep($plan, 0, 1000000);
            or_near($over['scale'], 1, 'an overfill must not grow an order');
            or_assert($over['verdict'] === 'proceed', 'an overfill proceeds');
            $ds = $over['resizedSteps'][0];
            or_near($ds['amount'], $ds['previousAmount'], 'the downstream order is untouched');
        },
        'reconcileExecutionStep halts on a total miss and on an over-tolerance shortfall' => function ($router) use ($f) {
            $plan = $router->buildExecutionPlan($f['routes']['multiHop'], []);
            $nothing = $router->reconcileExecutionStep($plan, 0, 0);
            or_assert($nothing['verdict'] === 'halt' && $nothing['reason'] === 'nothing_filled', 'total miss halts');
            $exp = 44.47482324238088;
            or_assert($router->reconcileExecutionStep($plan, 0, $exp - 0.88)['verdict'] === 'proceed', 'within tolerance proceeds');
            $over = $router->reconcileExecutionStep($plan, 0, $exp - 0.9);
            or_assert($over['verdict'] === 'halt' && $over['reason'] === 'shortfall_exceeds_tolerance', 'past tolerance halts');
            or_throws(fn() => $router->reconcileExecutionStep($plan, 7, 1), BadRequest::class, 'out-of-range stepIndex refused');
        },
        'a fee the router already subtracted is not subtracted a second time' => function ($router) use ($f) {
            $route = $f['routes']['multiHop'];
            [$hop0, $hop1] = $route['hops'];
            $plan = $router->buildExecutionPlan($route, []);
            or_assert($hop0['amountOut'] === 500 * 0.089 - $hop0['feeCost'], 'hop amountOut is net of fee');
            or_assert($hop1['amountIn'] === $hop0['amountOut'], 'hop 1 sized from net proceeds of hop 0');
            or_assert($plan['steps'][0]['expectedFeeCost'] === $hop0['legs'][0]['feeCost'], 'step carries predicted fee');
            $v = $router->reconcileExecutionStep($plan, 0, $hop0['amountOut']);
            or_assert($v['expectedOut'] === $hop0['amountOut'] && ($v['shortfall'] === 0.0 || $v['shortfall'] === 0) && ($v['scale'] === 1.0 || $v['scale'] === 1) && $v['verdict'] === 'proceed', 'perfect fill has zero shortfall');
            foreach ($v['resizedSteps'] as $rs) {
                or_assert($rs['amount'] === $rs['previousAmount'], 'hop 1 keeps router size');
            }
            or_assert($plan['steps'][0]['notionalQuote'] === 44.5, 'order notional stays gross');
            or_assert($router->stepExpectedOut($plan['steps'][1]) === $hop1['amountOut'], 'buy is unaffected');
            or_assert(abs($router->stepExpectedOut(['side' => 'sell', 'amount' => 10, 'expectedPrice' => 2]) - 20) < 1e-9, 'hand-built plan unchanged');
        },
        'a router that ignored the balances is caught, including when the wallet is empty' => function ($router) {
            foreach (['binance.USDT:1000', ''] as $bal) {
                $legacy = new OrderRouterRecorder(['apiKey' => 'k'], ['hops' => []]);
                or_throws(fn() => $legacy->fetchRoute('USDT', 'BTC', ['amountIn' => 10, 'balances' => $bal]), ExchangeError::class, 'ignored wallet refused');
            }
            $cur = new OrderRouterRecorder(['apiKey' => 'k'], ['hops' => [], 'balanceEntryCount' => 0]);
            or_assert($cur->fetchRoute('USDT', 'BTC', ['amountIn' => 10, 'balances' => ''])['clientRequestedTo'] === 'BTC', 'empty wallet routes');
            (new OrderRouterRecorder(['apiKey' => 'k'], ['hops' => []]))->fetchRoute('USDT', 'BTC', ['amountIn' => 10, 'balances' => '', 'requireBalancesApplied' => false]);
            $noBal = new OrderRouterRecorder(['apiKey' => 'k'], ['hops' => []]);
            $noBal->fetchRoute('USDT', 'BTC', ['amountIn' => 10]);
            or_assert($noBal->lastMethod === 'GET', 'route with no holdings stays GET');
        },
        'a caller-chosen audit id travels as x-request-id' => function ($router) {
            $rec = new OrderRouterRecorder(['apiKey' => 'k'], ['hops' => []]);
            $rec->fetchRoute('USDT', 'BTC', ['amountIn' => 10, 'requestId' => 'caller-chosen-id']);
            or_assert($rec->lastRequestId === 'caller-chosen-id' && !str_contains($rec->lastUrl, 'requestId'), 'audit id reaches request() only');
        },
        'userAgent is parsed from config, empty by default' => function ($router) {
            or_assert((new OrderRouter([]))->userAgent === '', 'no User-Agent override by default');
            or_assert((new OrderRouter(['userAgent' => 'ccxt-mcp/1.0.0 (ccxt 4.0.0)']))->userAgent === 'ccxt-mcp/1.0.0 (ccxt 4.0.0)', 'configured userAgent stored');
        },
        'streamUrl upgrades the scheme and refuses what /stream/route refuses' => function ($router) {
            $s = new OrderRouter(['apiKey' => 'k', 'baseUrl' => 'https://example.test/api']);
            $url = $s->streamUrl('usdt', 'btc', ['amountIn' => 0.001, 'strategy' => 'split_capped', 'maxVenues' => 3, 'exchanges' => ['binance', 'kraken'], 'certified' => true]);
            or_assert($url === 'wss://example.test/api/stream/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true', 'stream url deterministic, got ' . $url);
            or_assert(!str_contains($url, 'includeQuotes'), 'includeQuotes left to endpoint default');
            $ins = new OrderRouter(['apiKey' => 'k', 'baseUrl' => 'http://localhost:8080']);
            or_assert(str_starts_with($ins->streamUrl('USDT', 'BTC', ['amountIn' => 1]), 'ws://localhost:8080/stream/route?'), 'http becomes ws');
            foreach ([['amountIn' => 1, 'balances' => 'binance.USDT:1000'], ['amountIn' => 1, 'balanceMode' => 'require'], []] as $bad) {
                or_throws(fn() => $s->streamUrl('USDT', 'BTC', $bad), BadRequest::class, 'refused on stream');
            }
            or_throws(fn() => $s->streamUrl('', 'BTC', ['amountIn' => 1]), ArgumentsRequired::class, 'empty fromAsset refused');
            or_throws(fn() => $s->watchRoute('USDT', 'BTC', ['amountIn' => 1], fn($r) => 'continue'), NotSupported::class, 'no websocket in sync php');
        },
        'buildUnwindPlan is never automatic and never nets across venues' => function ($router) use ($f) {
            $u = $router->buildUnwindPlan($f['reports']['haltedCrossVenue']);
            or_assert($u['requiresConfirmation'] === true && $u['automatic'] === false && $u['residualCount'] === 2, 'manual, 2 residuals');
            or_assert($u['steps'][0]['exchangeId'] === 'binance' && $u['steps'][0]['side'] === 'sell' && $u['steps'][0]['reachesFrom'] === false, 'step 0 binance sell');
            or_assert($u['steps'][1]['exchangeId'] === 'mexc' && $u['steps'][1]['side'] === 'buy' && $u['steps'][1]['reachesFrom'] === true, 'step 1 mexc buy');
        },
        'a buy-side unwind order never spends more quote than the residual actually holds' => function ($router) use ($f) {
            $u = $router->buildUnwindPlan($f['reports']['haltedCrossVenue']);
            [$sell, $buy] = $u['steps'];
            or_assert($buy['side'] === 'buy' && $sell['side'] === 'sell', 'buy and sell legs');
            $spend = $buy['amount'] * $buy['limitPrice'];
            or_assert($spend <= 44.5 + 1e-9 && $spend >= 44.5 - 1e-9, 'buy spends exact residual');
            or_near($buy['notionalQuote'], $spend, 'buy notionalQuote matches limit spend');
            or_near($sell['amount'], 0.2, 'whole 0.2 SOL residual sold');
            or_near($sell['notionalQuote'], 0.2 * $sell['limitPrice'], 'sell notional priced at limit');
        },
        'execute takes a route directly, so the simple path is fetchRoute then execute' => function ($router) {
            $route = or_route();
            $vr = or_venue(); $vp = or_venue();
            $fr = $router->execute($route, ['stub' => $vr], or_seq(['idempotencyKey' => 'via-route']));
            $fp = $router->execute($router->buildExecutionPlan($route, []), ['stub' => $vp], or_seq(['idempotencyKey' => 'via-plan']));
            or_assert(count($fr['steps']) === count($fp['steps']) && $fr['steps'][0]['status'] === 'filled' && $fp['steps'][0]['status'] === 'filled' && $vr->calls === $vp->calls, 'route and plan execute identically');
        },
        'balances accept the shape a caller actually writes' => function ($router) {
            $nested = $router->routeQuery('USDT', 'BTC', ['balances' => ['mexc' => ['USDT' => 100, 'BTC' => 0.5]]]);
            or_assert(str_contains($nested, 'mexc.BTC%3A0.5') && str_contains($nested, 'mexc.USDT%3A100'), 'nested wallet renders: ' . $nested);
            or_assert($router->joinBalances([['asset' => 'USDT', 'amount' => 100]]) === 'USDT:100', 'unqualified holding has no leading dot');
            or_assert($router->joinBalances([['exchangeId' => 'mexc', 'asset' => 'USDT', 'amount' => 100]]) === 'mexc.USDT:100', 'qualified holding has dot');
            $flat = $router->routeQuery('USDT', 'BTC', ['balances' => ['USDT' => 100]]);
            or_assert(!str_contains($flat, '.USDT%3A100') && str_contains($flat, 'USDT%3A100'), 'flat wallet renders: ' . $flat);
            or_assert(str_contains($router->routeQuery('USDT', 'BTC', ['balances' => 'mexc.USDT:100']), 'mexc.USDT%3A100'), 'rendered string passes through');
            $body = $router->routeBody('USDT', 'BTC', ['balances' => ['mexc' => ['USDT' => 100]], 'amountIn' => 20]);
            or_assert($body['balances'] === 'mexc.USDT:100' && $body['amountIn'] === 20, 'body renders balances and keeps numbers');
            or_throws(fn() => $router->routeBody('USDT', 'BTC', ['balances' => 12345]), BadRequest::class, 'a number is not a wallet');
            or_throws(fn() => $router->routeQuery('USDT', 'BTC', ['bridges' => ['nope' => true]]), BadRequest::class, 'an unrenderable param is refused');
        },
        'execute takes options as its second argument' => function ($router) {
            $held = new OrderRouter(['venues' => ['stub' => or_venue()]]);
            $route = or_route();
            $short = $held->execute($route, ['usdRates' => ['USDT' => 1], 'idempotencyKey' => 'two-arg']);
            or_assert($short['steps'][0]['status'] === 'filled' && $short['dryRun'] === false, 'two-arg form executed');
            $other = or_venue();
            $long = $held->execute($route, ['stub' => $other], ['usdRates' => ['USDT' => 1], 'idempotencyKey' => 'three-arg']);
            or_assert($long['steps'][0]['status'] === 'filled' && count($other->calls) > 0, 'three-arg venues override won');
        },
        'plan-shaping options with a built plan are refused, not ignored' => function ($router) {
            $plan = or_plan($router);
            or_throws(fn() => $router->execute($plan, ['stub' => or_venue()], ['slippageBps' => 1000, 'usdRates' => ['USDT' => 1]]), BadRequest::class, 'shaping a built plan refused');
        },
        'a cap with no way to value the trade says which half is missing' => function ($router) {
            $named = false;
            try {
                $router->execute(or_plan($router), ['stub' => or_venue()], ['maxNotionalUsd' => 25]);
            } catch (\Throwable $e) {
                $named = str_contains($e->getMessage(), 'usdRates');
            }
            or_assert($named, 'the refusal names the missing half');
        },
        'marketsOf builds the dict checkExecutionPlanSafety wants' => function ($router) {
            $markets = $router->marketsOf(['stub' => or_venue()]);
            or_assert(isset($markets['stub']['BTC/USDT']), 'keyed by exchange id and symbol');
        },
        'execute places orders: calling it is the instruction, not a flag beside it' => function ($router) {
            $v = or_venue();
            $r = $router->execute(or_plan($router), ['stub' => $v], ['usdRates' => ['USDT' => 1], 'idempotencyKey' => 'default-is-live']);
            or_assert($r['dryRun'] === false && $r['strategy'] === 'sequential' && $r['ordersPlaced'] === 1 && $r['steps'][0]['status'] === 'filled' && count($v->calls) > 0, 'execute places by default');
        },
        'a rehearsal is asked for once, by dryRun, and places nothing' => function ($router) {
            $plan = or_plan($router);
            $reh = or_venue();
            $r = $router->execute($plan, ['stub' => $reh], ['strategy' => 'limit_protected', 'dryRun' => true, 'usdRates' => ['USDT' => 1]]);
            or_assert($r['dryRun'] === true && $r['strategy'] === 'limit_protected' && $r['ordersPlaced'] === 0 && $r['wouldPlaceOrders'] === 1 && $r['steps'][0]['status'] === 'planned' && count($reh->calls) === 0, 'rehearsal places nothing');
            $loose = or_venue();
            $ran = $router->execute($plan, ['stub' => $loose], ['dryRun' => 'true', 'usdRates' => ['USDT' => 1], 'idempotencyKey' => 'loose-dryrun']);
            or_assert($ran['dryRun'] === false && count($loose->calls) > 0, 'dryRun must be strictly true');
        },
        'dry_run is no longer a strategy: how and whether are separate fields' => function ($router) {
            or_throws(fn() => $router->execute(or_plan($router), ['stub' => or_venue()], ['strategy' => 'dry_run', 'usdRates' => ['USDT' => 1]]), BadRequest::class, 'dry_run is not a strategy');
        },
        'execute refuses to go live without a way to value the trade in USD — when a cap is set' => function ($router) {
            $plan = or_plan($router);
            $v = or_venue();
            or_throws(fn() => $router->execute($plan, ['stub' => $v], ['strategy' => 'sequential', 'maxNotionalUsd' => 25]), ExchangeError::class, 'unvaluable live run refused');
            or_assert(or_create_calls($v) === 0, 'no order was placed');
            or_assert($router->execute($plan, ['stub' => or_venue()], ['strategy' => 'sequential'])['steps'][0]['status'] === 'filled', 'uncapped needs no usdRates');
        },
        'execute refuses to go live above a cap the caller set' => function ($router) {
            $plan = or_plan($router, 5, 100);
            $v = or_venue();
            or_throws(fn() => $router->execute($plan, ['stub' => $v], or_seq(['maxNotionalUsd' => 25])), ExchangeError::class, '500 USD step refused');
            or_assert(or_create_calls($v) === 0, 'no order was placed');
            or_assert($router->execute($plan, ['stub' => or_venue()], or_seq())['steps'][0]['status'] === 'filled', '500 USD passes when uncapped');
        },
        'sequential places IOC limit orders in plan order' => function ($router) {
            $v = or_venue();
            $r = $router->execute(or_plan($router, 0.2, 100, ['slippageBps' => 100]), ['stub' => $v], or_seq());
            or_assert($r['dryRun'] === false && $r['ordersPlaced'] === 1 && $r['halted'] === false && $r['steps'][0]['status'] === 'filled' && $r['steps'][0]['outAsset'] === 'BTC' && $r['steps'][0]['inAsset'] === 'USDT' && $v->calls === ['createOrder:limit:buy:0.2'], 'sequential IOC order');
            or_near($r['steps'][0]['outAmount'], 0.2, 'produced whole amount');
        },
        'sequential obeys the halt verdict and never starts the next hop' => function ($router) {
            $v = new OrderRouterStubVenue('stub', 0.5);
            $r = $router->execute($router->buildExecutionPlan(or_two_hop_route(), []), ['stub' => $v], or_seq());
            or_assert($r['halted'] === true && $r['haltReason'] === 'shortfall_exceeds_tolerance' && $r['haltStepIndex'] === 0 && $r['ordersPlaced'] === 1 && $r['steps'][1]['status'] === 'skipped' && count($v->calls) === 1, 'halted on hop 0');
            $u = $router->buildUnwindPlan($r);
            or_assert($u['residualCount'] === 1 && $u['steps'][0]['side'] === 'sell' && $u['steps'][0]['reachesFrom'] === true, 'unwind returns BTC to USDT');
        },
        'a market order needs BOTH a venue that cannot do IOC and an explicit opt-in' => function ($router) {
            $plan = or_plan($router);
            $gtcOnly = ['spot' => ['createOrder' => ['timeInForce' => ['GTC']]]];
            $v1 = or_venue('stub', ['features' => $gtcOnly]);
            $r1 = $router->execute($plan, ['stub' => $v1], or_seq());
            or_assert($r1['steps'][0]['status'] === 'failed' && $r1['steps'][0]['errorCode'] === 'NotSupported' && count($v1->calls) === 0, 'no opt-in refuses');
            $v2 = or_venue('stub', ['features' => $gtcOnly]);
            $r2 = $router->execute($plan, ['stub' => $v2], or_seq(['allowReexecution' => true, 'allowMarketOrders' => true]));
            or_assert($r2['steps'][0]['status'] === 'filled' && $v2->calls === ['createOrder:market:buy:0.2'], 'opt-in sends market order');
            $v3 = or_venue('stub', ['features' => $gtcOnly]);
            $r3 = $router->execute($plan, ['stub' => $v3], or_seq(['allowReexecution' => true, 'allowMarketOrders' => true, 'maxNotionalUsd' => 1000]));
            or_assert($r3['steps'][0]['status'] === 'failed' && $r3['steps'][0]['errorCode'] === 'NotSupported' && count($v3->calls) === 0, 'market order under cap refused');
            $v4 = or_venue('stub', ['features' => []]);
            $r4 = $router->execute($plan, ['stub' => $v4], or_seq(['allowReexecution' => true]));
            or_assert($r4['steps'][0]['status'] === 'filled' && $v4->calls === ['createOrder:limit:buy:0.2'], 'unknown venue assumed IOC');
        },
        'parallel_within_hop contains a failing leg instead of abandoning its siblings' => function ($router) {
            $route = or_route('buy', 'BTC', 'USDT', 0.1, 100);
            $route['hops'][0]['legs'] = array_map(fn($id) => ['exchangeId' => $id, 'amount' => 0.1, 'averagePrice' => 100, 'effectivePrice' => 100], ['good', 'bad', 'good2']);
            $r = $router->execute($router->buildExecutionPlan($route, []), ['good' => or_venue('good'), 'bad' => new OrderRouterStubVenue('bad', 1, true), 'good2' => or_venue('good2')], ['strategy' => 'parallel_within_hop', 'usdRates' => ['USDT' => 1]]);
            or_assert($r['steps'][0]['status'] === 'filled' && $r['steps'][1]['status'] === 'failed' && $r['steps'][2]['status'] === 'filled', 'siblings survive failing leg');
            or_assert(count($r['errors']) === 1 && $r['errors'][0]['exchangeId'] === 'bad' && $r['halted'] === true && $r['haltReason'] === 'order_failed', 'error recorded and route halted');
        },
        'best_effort refuses multi-hop and demands both of its acknowledgements' => function ($router) {
            $v = or_venue();
            $be = ['strategy' => 'best_effort', 'usdRates' => ['USDT' => 1]];
            or_throws(fn() => $router->execute($router->buildExecutionPlan(or_two_hop_route(), []), ['stub' => $v], $be + ['acknowledgeDispersion' => true, 'maxOrders' => 5]), NotSupported::class, 'refuses multi-hop');
            $one = or_plan($router);
            or_throws(fn() => $router->execute($one, ['stub' => $v], $be + ['maxOrders' => 5]), BadRequest::class, 'demands acknowledgeDispersion');
            or_throws(fn() => $router->execute($one, ['stub' => $v], $be + ['acknowledgeDispersion' => true]), BadRequest::class, 'demands maxOrders');
            or_assert(count($v->calls) === 0, 'nothing reached the venue');
        },
        'best_effort stops at maxOrders and never halts' => function ($router) {
            $route = or_route('buy', 'BTC', 'USDT', 0.1, 100);
            $route['hops'][0]['legs'] = array_map(fn($id) => ['exchangeId' => $id, 'amount' => 0.1, 'averagePrice' => 100, 'effectivePrice' => 100], ['a', 'b', 'c']);
            $venues = ['a' => or_venue('a'), 'b' => new OrderRouterStubVenue('b', 0.01), 'c' => or_venue('c')];
            $r = $router->execute($router->buildExecutionPlan($route, []), $venues, ['strategy' => 'best_effort', 'usdRates' => ['USDT' => 1], 'acknowledgeDispersion' => true, 'maxOrders' => 2]);
            or_assert($r['ordersPlaced'] === 2 && $r['steps'][2]['status'] === 'skipped' && $r['steps'][2]['errorCode'] === 'max_orders_reached' && $r['halted'] === false && count($venues['c']->calls) === 0, 'stopped at maxOrders');
        },
        'a per-call cap overrides the client-level one, in both directions' => function ($router) {
            $client = new OrderRouter(['apiKey' => 'k', 'maxNotionalUsd' => 100]);
            $m = or_markets();
            $plan = or_plan($client, 0.005, 100000, ['slippageBps' => 0]);
            $v1 = $client->checkExecutionPlanSafety($plan, $m, ['usdRates' => ['USDT' => 1]]);
            or_assert(count($v1) === 1 && $v1[0]['code'] === 'notional_exceeds_cap', '500 USD trips client cap 100');
            or_near($v1[0]['limit'], 100, 'reported limit is client cap');
            or_assert(count($client->checkExecutionPlanSafety($plan, $m, ['usdRates' => ['USDT' => 1], 'maxNotionalUsd' => 1000])) === 0, 'raised cap 1000 passes');
            or_near($client->checkExecutionPlanSafety($plan, $m, ['usdRates' => ['USDT' => 1], 'maxNotionalUsd' => 10])[0]['limit'], 10, 'tightened cap 10 reported');
            or_throws(fn() => $client->assertUnderCap($plan['steps'][0], 0.005, 100000, ['USDT' => 1], ['maxNotionalUsd' => 100]), ExchangeError::class, 'assertUnderCap refuses 500 against 100');
            $client->assertUnderCap($plan['steps'][0], 0.005, 100000, ['USDT' => 1], ['maxNotionalUsd' => 1000]);
        },
        'best_effort derives the hop count from the steps, not from a key the plan may not carry' => function ($router) {
            $plan = $router->buildExecutionPlan(or_two_hop_route(), []);
            unset($plan['hopCount']);
            or_assert(!isset($plan['hopCount']) && count($plan['steps']) === 2, 'two steps without hopCount');
            $v = new OrderRouterStubVenue('stub', 0.1);
            or_throws(fn() => $router->execute($plan, ['stub' => $v], ['strategy' => 'best_effort', 'usdRates' => ['USDT' => 1], 'acknowledgeDispersion' => true, 'maxOrders' => 5]), NotSupported::class, 'multi-hop refused without hopCount');
            or_assert(count($v->calls) === 0, 'not one order was placed');
        },
        'venueSupportsIoc reads the dictionary of booleans every real exchange declares' => function ($router) {
            $tif = fn($map) => ['spot' => ['createOrder' => ['timeInForce' => $map]]];
            $noIoc = or_venue('stub', ['features' => $tif(['IOC' => false, 'FOK' => false, 'PO' => false, 'GTD' => false, 'GTC' => true])]);
            or_assert($router->venueSupportsIoc($noIoc) === false, 'IOC => false means no');
            or_assert($router->venueSupportsIoc(or_venue('stub', ['features' => $tif(['IOC' => true, 'FOK' => true, 'PO' => true, 'GTD' => false, 'GTC' => true])])) === true, 'IOC => true means yes');
            or_assert($router->venueSupportsIoc(or_venue('stub', ['features' => $tif(['GTC' => true])])) === false, 'omitted IOC means no');
            or_assert($router->venueSupportsIoc(or_venue('stub', ['features' => []])) === true, 'silence assumed yes');
            $plan = or_plan($router);
            $ref = $router->execute($plan, ['stub' => $noIoc], or_seq());
            or_assert($ref['steps'][0]['errorCode'] === 'NotSupported' && count($noIoc->calls) === 0, 'refuses rather than sending IOC');
            $allowed = or_venue('stub', ['features' => $noIoc->features]);
            $placed = $router->execute($plan, ['stub' => $allowed], or_seq(['allowReexecution' => true, 'allowMarketOrders' => true]));
            or_assert($placed['steps'][0]['status'] === 'filled' && $allowed->calls === ['createOrder:market:buy:0.2'], 'opt-in reaches market order');
        },
        'limit_protected refuses a non-positive pollIntervalMs before placing anything' => function ($router) {
            $plan = or_plan($router, 0.0002, 100000, ['slippageBps' => 0]);
            foreach ([0, -1] as $interval) {
                $v = or_venue('stub', ['createdStatus' => 'open']);
                or_throws(fn() => $router->execute($plan, ['stub' => $v], ['strategy' => 'limit_protected', 'usdRates' => ['USDT' => 1], 'orderTimeoutMs' => 4, 'pollIntervalMs' => $interval]), BadRequest::class, "pollIntervalMs $interval refused");
                or_assert(count($v->calls) === 0, 'nothing reached venue');
            }
            $ok = or_venue('stub', ['createdStatus' => 'open', 'fetchOrderResults' => [['id' => 'stub-order', 'status' => 'closed', 'filled' => 0.0002, 'average' => 100000, 'cost' => 20]]]);
            or_assert($router->execute($plan, ['stub' => $ok], ['strategy' => 'limit_protected', 'usdRates' => ['USDT' => 1], 'orderTimeoutMs' => 4, 'pollIntervalMs' => 1])['steps'][0]['status'] === 'filled', 'positive interval works');
        },
        'limit_protected keeps the fill from an order the venue canceled on the last poll' => function ($router) {
            $v = or_venue('stub', ['createdStatus' => 'open', 'cancelThrows' => true, 'fetchOrderResults' => [
                ['id' => 'stub-order', 'status' => 'open', 'filled' => 0, 'average' => 0, 'cost' => 0],
                ['id' => 'stub-order', 'status' => 'canceled', 'filled' => 0.0001, 'average' => 100000, 'cost' => 10],
            ]]);
            $r = $router->execute(or_plan($router, 0.0002, 100000, ['slippageBps' => 0]), ['stub' => $v], ['strategy' => 'limit_protected', 'usdRates' => ['USDT' => 1], 'orderTimeoutMs' => 2, 'pollIntervalMs' => 1]);
            or_assert(!in_array('cancelOrder:stub-order', $v->calls, true) && $r['steps'][0]['status'] === 'partial' && $r['steps'][0]['orderId'] === 'stub-order' && count($r['openOrders']) === 0, 'kept venue-side cancel fill');
            or_near($r['steps'][0]['filledAmount'], 0.0001, 'filledAmount right');
            or_near($r['steps'][0]['outAmount'], 0.0001, 'outAmount right');
            $u = $router->buildUnwindPlan($r);
            or_assert($u['residualCount'] === 1, 'visible to unwind');
            or_near($u['steps'][0]['amount'], 0.0001, 'unwind sells exact fill');
        },
        'a failure after createOrder still reports the order id and an open order' => function ($router) {
            $plan = or_plan($router, 0.0002, 100000, ['slippageBps' => 0]);
            $v = or_venue('stub', ['createdStatus' => 'open', 'fetchOrderThrows' => true]);
            $r = $router->execute($plan, ['stub' => $v], ['strategy' => 'limit_protected', 'usdRates' => ['USDT' => 1], 'orderTimeoutMs' => 4, 'pollIntervalMs' => 1]);
            or_assert($r['steps'][0]['status'] === 'outcome_unknown' && $r['haltReason'] === 'outcome_unknown' && $r['steps'][0]['orderId'] === 'stub-order', 'unknown outcome preserves orderId');
            or_assert(count($r['openOrders']) === 1 && $r['openOrders'][0]['orderId'] === 'stub-order' && $r['openOrders'][0]['exchangeId'] === 'stub' && $r['openOrders'][0]['reason'] === 'outcome_unknown', 'openOrder recorded');
            $other = or_venue('stub', ['createdStatus' => 'open']);
            $ok = $router->execute($plan, ['stub' => $other], or_seq(['allowReexecution' => true]));
            or_assert($ok['steps'][0]['orderId'] === 'stub-order' && in_array('cancelOrder:stub-order', $other->calls, true) && count($ok['openOrders']) === 0, 'immediate resting order cancelled and settled');
        },
        'a resting order on an immediate path is cancelled, and a cancel that fails halts the route' => function ($router) {
            foreach (['sequential', 'parallel_within_hop', 'best_effort'] as $st) {
                $opts = ['strategy' => $st, 'usdRates' => ['USDT' => 1]] + ($st === 'best_effort' ? ['acknowledgeDispersion' => true, 'maxOrders' => 4] : []);
                $v = or_venue('stub', ['createdStatus' => 'open', 'fetchOrderResults' => [['id' => 'stub-order', 'status' => 'canceled', 'filled' => 0.0001, 'average' => 100000, 'cost' => 10]]]);
                $r = $router->execute(or_plan($router, 0.0002, 100000, ['slippageBps' => 0]), ['stub' => $v], $opts);
                or_assert(in_array('cancelOrder:stub-order', $v->calls, true) && count($r['openOrders']) === 0 && $r['steps'][0]['status'] === 'partial', "$st: cancelled resting order");
                or_near($r['steps'][0]['filledAmount'], 0.0001, "$st: post-cancel fill reported");
                foreach ([['cancel_failed', ['cancelThrows' => true]], ['still_open', ['fetchOrderResults' => [['id' => 'stub-order', 'status' => 'open', 'filled' => 0, 'average' => 0, 'cost' => 0]]]]] as [$reason, $props]) {
                    $r2 = $router->execute(or_plan($router, 0.0002, 100000, ['slippageBps' => 0]), ['stub' => or_venue('stub', ['createdStatus' => 'open'] + $props)], $opts);
                    or_assert($r2['steps'][0]['status'] === 'outcome_unknown' && count($r2['openOrders']) === 1 && $r2['openOrders'][0]['orderId'] === 'stub-order' && $r2['openOrders'][0]['reason'] === $reason, "$st: $reason");
                }
            }
        },
        'an unknown strategy is refused even in dry run' => function ($router) {
            or_throws(fn() => $router->execute(or_plan($router), [], ['strategy' => 'yolo']), BadRequest::class, 'unknown strategy refused');
        },
        'a plan carries its age, and a stale one is refused only when asked' => function ($router) {
            $plan = or_plan($router, 0.2, 100, [], 'buy', ['calculatedAt' => 1000000]);
            $pinned = new OrderRouterPinnedClock(['apiKey' => 'k']);
            $pinned->pinnedNowMs = 1060000;
            $opts = or_seq(['allowReexecution' => true]);
            $r = $pinned->execute($plan, ['stub' => or_venue()], $opts);
            or_assert(($r['planAgeMs'] === 60000.0 || $r['planAgeMs'] === 60000) && $r['steps'][0]['status'] === 'filled', 'age reported, not refused by default');
            $strict = or_venue();
            or_throws(fn() => $pinned->execute($plan, ['stub' => $strict], $opts + ['maxPlanAgeMs' => 30000]), ExchangeError::class, 'stale plan refused');
            or_assert(count($strict->calls) === 0, 'refused before reaching venue');
            or_assert($pinned->execute($plan, ['stub' => or_venue()], $opts + ['maxPlanAgeMs' => 120000])['steps'][0]['status'] === 'filled', 'fresh within limit passes');
            $undated = or_plan($router);
            $ur = $pinned->execute($undated, ['stub' => or_venue()], $opts);
            or_assert($ur['planAgeMs'] === -1 || $ur['planAgeMs'] === -1.0, 'unknown age is -1');
            or_throws(fn() => $pinned->execute($undated, ['stub' => or_venue()], $opts + ['maxPlanAgeMs' => 30000]), ExchangeError::class, 'undatable plan refused under limit');
        },
        'atomic_ish demands the whole route pre-funded' => function ($router) {
            $plan = $router->buildExecutionPlan(or_two_hop_route(), []);
            $opts = ['strategy' => 'atomic_ish', 'usdRates' => ['USDT' => 1]];
            or_assert($router->execute($plan, ['stub' => or_venue()], $opts)['ordersPlaced'] === 2, 'pre-funded runs end to end');
            $broke = or_venue('stub', ['balance' => ['free' => ['USDT' => 1, 'BTC' => 0]]]);
            or_throws(fn() => $router->execute($plan, ['stub' => $broke], $opts), ExchangeError::class, 'underfunded route refused');
        },
        'fetchRoute refuses neither-or-both amounts before touching the network' => function ($router) {
            $rec = new OrderRouterRecorder(['apiKey' => 'k'], []);
            or_throws(fn() => $rec->fetchRoute('USDT', 'BTC', []), BadRequest::class, 'neither amount refused');
            or_throws(fn() => $rec->fetchRoute('USDT', 'BTC', ['amountIn' => 1, 'amountOut' => 1]), BadRequest::class, 'both amounts refused');
            or_assert($rec->lastUrl === '', 'neither reached wire');
        },
        'fetchRoute builds a deterministic query' => function ($router) {
            $rec = new OrderRouterRecorder(['apiKey' => 'k', 'baseUrl' => 'https://example.test/api/'], ['hops' => []]);
            $rec->fetchRoute('usdt', 'btc', ['amountIn' => 0.001, 'strategy' => 'split_capped', 'maxVenues' => 3, 'exchanges' => ['binance', 'kraken'], 'certified' => true]);
            or_assert($rec->lastUrl === 'https://example.test/api/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true' && $rec->lastMethod === 'GET', 'deterministic GET query: ' . $rec->lastUrl);
        },
        'a route carrying balances is POSTed, and the holdings never appear in the url' => function ($router) {
            $rec = new OrderRouterRecorder(['apiKey' => 'k', 'baseUrl' => 'https://example.test/api'], ['hops' => [], 'balancesApplied' => 'binance.BTC:1,binance.USDT:1000']);
            $rec->fetchRoute('usdt', 'btc', ['amountIn' => 10, 'balances' => 'binance.USDT:1000,binance.BTC:1', 'certified' => true, 'maxVenues' => 2]);
            or_assert($rec->lastMethod === 'POST' && $rec->lastUrl === 'https://example.test/api/route' && !str_contains($rec->lastUrl, 'balances') && !str_contains($rec->lastUrl, '1000'), 'POSTed without balances in url');
            or_assert($rec->lastBody['from'] === 'USDT' && $rec->lastBody['to'] === 'BTC' && $rec->lastBody['balances'] === 'binance.USDT:1000,binance.BTC:1' && $rec->lastBody['amountIn'] === 10 && $rec->lastBody['certified'] === true && $rec->lastBody['maxVenues'] === 2, 'typed JSON body fields');
        },
        'an empty-string balances value is still holdings, and still goes by POST' => function ($router) {
            $rec = new OrderRouterRecorder(['apiKey' => 'k', 'baseUrl' => 'https://example.test/api'], ['hops' => [], 'balanceEntryCount' => 0]);
            $rec->fetchRoute('usdt', 'btc', ['amountIn' => 10, 'balances' => '']);
            or_assert($rec->lastMethod === 'POST' && $rec->lastBody['balances'] === '', 'empty balances POSTed');
        },
        'fetchRouteWithBalances skips zeros, sorts largest first and reports what it dropped' => function ($router) {
            $rec = new OrderRouterRecorder(['apiKey' => 'k'], ['hops' => [], 'balancesApplied' => 'stub.BTC:1,stub.USDT:1000']);
            $r = $rec->fetchRouteWithBalances('USDT', 'BTC', ['stub' => or_venue()], ['amountIn' => 10]);
            or_assert($r['balancesUsed'] === 'stub.USDT:1000,stub.BTC:1' && count($r['balancesDropped']) === 0 && $rec->lastMethod === 'POST' && $rec->lastBody['balances'] === 'stub.USDT:1000,stub.BTC:1' && !str_contains($rec->lastUrl, 'balances'), 'sorted balances POSTed');
        },
        'fetchRouteWithBalances refuses a route computed against balances the router ignored' => function ($router) {
            $silent = new OrderRouterRecorder(['apiKey' => 'k'], ['hops' => []]);
            or_throws(fn() => $silent->fetchRouteWithBalances('USDT', 'BTC', ['stub' => or_venue()], ['amountIn' => 10]), ExchangeError::class, 'ignored balances refused');
            $opted = new OrderRouterRecorder(['apiKey' => 'k'], ['hops' => []]);
            or_assert($opted->fetchRouteWithBalances('USDT', 'BTC', ['stub' => or_venue()], ['amountIn' => 10, 'requireBalancesApplied' => false])['balancesUsed'] === 'stub.USDT:1000,stub.BTC:1', 'opt-out reports balancesUsed');
        },
        'fetchRouteWithBalances trims to the router 64-entry cap, dropping the smallest' => function ($router) {
            $rec = new OrderRouterRecorder(['apiKey' => 'k'], ['hops' => [], 'balancesApplied' => 'x']);
            $free = [];
            for ($i = 0; $i < 70; $i++) {
                $free['C' . $i] = $i + 1;
            }
            $r = $rec->fetchRouteWithBalances('USDT', 'BTC', ['stub' => or_venue('stub', ['balance' => ['free' => $free]])], ['amountIn' => 10]);
            or_assert(count($r['balancesDropped']) === 6 && count(explode(',', $r['balancesUsed'])) === 64, '6 dropped, 64 kept');
            foreach ($r['balancesDropped'] as $d) {
                or_assert($d['reason'] === 'entry_cap' && $d['amount'] <= 6, 'smallest 6 dropped for entry_cap');
            }
        },
        'formatNumber never emits exponent notation' => function ($router) {
            foreach ([[0.0000001, '0.0000001'], [0, '0'], [1000000, '1000000'], [0.5, '0.5'], [1e-15, '0']] as [$in, $out]) {
                or_assert($router->formatNumber($in) === $out, "formatNumber($in) === $out");
            }
            or_throws(fn() => $router->formatNumber(1e21), BadRequest::class, '1e21 refused');
        },
        'an async venue is refused instead of silently mis-read' => function ($router) {
            or_throws(fn() => $router->execute(or_plan($router, 0.1, 100), ['stub' => new \ccxt\async\OrderRouterFakeAsyncVenue()], or_seq()), NotSupported::class, 'an async venue must be refused, not silently mis-read');
        },
        'a live plan with no identity is refused, and an idempotencyKey supplies one' => function ($router) {
            $plan = or_plan($router, 0.2, 100, [], 'buy', ['requestId' => '']);
            $v = or_venue();
            or_throws(fn() => $router->execute($plan, ['stub' => $v], or_seq()), BadRequest::class, 'live plan without identity refused');
            or_assert(count($v->calls) === 0, 'refused before calling venue');
            or_assert($router->execute($plan, ['stub' => $v], or_seq(['dryRun' => true]))['dryRun'] === true, 'dry run needs no identity');
            $sup = or_venue();
            $keyed = $router->execute($plan, ['stub' => $sup], or_seq(['idempotencyKey' => 'hand-built-1']));
            or_assert($keyed['planId'] === 'hand-built-1' && $keyed['steps'][0]['status'] === 'filled' && !array_key_exists('clientOrderId', $sup->paramsSeen[0]), 'idempotencyKey executes without injecting clientOrderId');
            or_throws(fn() => $router->execute($plan, ['stub' => or_venue()], or_seq(['idempotencyKey' => 'hand-built-1'])), BadRequest::class, 'duplicate idempotencyKey refused');
            $ovr = or_venue();
            $r = $router->execute(or_plan($router), ['stub' => $ovr], or_seq(['idempotencyKey' => 'override-1']));
            or_assert($r['planId'] === 'override-1' && !array_key_exists('clientOrderId', $ovr->paramsSeen[0]), 'idempotencyKey overrides requestId');
        },
        'execute never sets a clientOrderId: the venue keeps its own, and a caller-supplied one travels untouched' => function ($router) {
            $route = or_two_hop_route();
            $route['requestId'] = 'fixed-req';
            $bare = or_venue();
            $r = $router->execute($router->buildExecutionPlan($route, []), ['stub' => $bare], or_seq());
            or_assert($r['planId'] === 'fixed-req' && count($bare->paramsSeen) === 2 && !array_key_exists('clientOrderId', $bare->paramsSeen[0]) && !array_key_exists('clientOrderId', $bare->paramsSeen[1]) && $r['steps'][0]['clientOrderId'] === '', 'no clientOrderId injected');
            $v = or_venue();
            $sup = (new OrderRouter(['apiKey' => 'test-key']))->execute($router->buildExecutionPlan($route, []), ['stub' => $v], or_seq(['orderParams' => ['clientOrderId' => 'caller-supplied', 'reduceOnly' => true]]));
            or_assert($v->paramsSeen[0]['clientOrderId'] === 'caller-supplied' && $v->paramsSeen[1]['clientOrderId'] === 'caller-supplied' && $v->paramsSeen[0]['reduceOnly'] === true && $sup['steps'][0]['clientOrderId'] === 'caller-supplied', 'caller orderParams forwarded');
        },
        'the same plan is refused on a second live execution, and only an explicit opt-in overrides it' => function ($router) {
            $plan = or_plan($router);
            or_assert($router->execute($plan, ['stub' => or_venue()], or_seq())['steps'][0]['status'] === 'filled', 'first run places order');
            $again = or_venue();
            or_throws(fn() => $router->execute($plan, ['stub' => $again], or_seq()), BadRequest::class, 'second run refused');
            or_assert(count($again->calls) === 0, 'not re-placed');
            $rebuilt = or_plan($router, 0.2, 100, [], 'buy', ['requestId' => $plan['requestId']]);
            $third = or_venue();
            or_throws(fn() => $router->execute($rebuilt, ['stub' => $third], or_seq()), BadRequest::class, 'rebuilt plan same id refused');
            or_assert(count($third->calls) === 0, 'places nothing');
            $allowed = or_venue();
            or_assert($router->execute($plan, ['stub' => $allowed], or_seq(['allowReexecution' => true]))['steps'][0]['status'] === 'filled' && count($allowed->calls) > 0, 'explicit opt-in runs again');
        },
        'a dry run never consumes a plan, and a halted live run always does' => function ($router) {
            $plan = or_plan($router);
            $router->execute($plan, ['stub' => or_venue()], or_seq(['dryRun' => true]));
            or_assert($router->execute($plan, ['stub' => or_venue()], or_seq())['steps'][0]['status'] === 'filled', 'rehearsal did not burn plan');
            $failedPlan = or_plan($router);
            or_assert($router->execute($failedPlan, ['stub' => new OrderRouterStubVenue('stub', 1, true)], or_seq())['halted'] === true, 'failed run halted');
            $retry = or_venue();
            or_throws(fn() => $router->execute($failedPlan, ['stub' => $retry], or_seq()), BadRequest::class, 'failed run consumed plan');
            or_assert(count($retry->calls) === 0, 'retry placed nothing');
        },
        'the re-execution ledger is bounded, evicts oldest-first, and says so by re-allowing an evicted plan' => function ($router) {
            $b = new OrderRouter(['apiKey' => 'k']);
            $cap = OrderRouter::MAX_EXECUTED_PLAN_IDS;
            for ($i = 0; $i < $cap; $i++) { $b->recordExecutedPlan('plan-' . $i); }
            or_assert(count($b->executedPlanIds) === $cap && $b->hasExecutedPlan('plan-0'), 'filled to cap');
            for ($i = $cap; $i < $cap + 100; $i++) { $b->recordExecutedPlan('plan-' . $i); }
            or_assert(count($b->executedPlanIds) === $cap && count($b->executedPlanIdSet) === $cap, 'bounded at cap');
            for ($i = 0; $i < 100; $i++) { or_assert(!$b->hasExecutedPlan('plan-' . $i), 'oldest evicted'); }
            or_assert($b->hasExecutedPlan('plan-100') && $b->hasExecutedPlan('plan-' . ($cap + 99)) && $b->executedPlanIds[0] === 'plan-100', 'FIFO preserved');
            $b->recordExecutedPlan('plan-100');
            or_assert(count($b->executedPlanIds) === $cap && $b->executedPlanIds[0] === 'plan-100', 'duplicate does not shuffle queue');
            $plan = or_plan($b);
            $b->execute($plan, ['stub' => or_venue()], or_seq());
            $ref = or_venue();
            or_throws(fn() => $b->execute($plan, ['stub' => $ref], or_seq()), BadRequest::class, 'remembered duplicate refused');
            or_assert(count($ref->calls) === 0, 'placed nothing');
            for ($i = 0; $i < $cap; $i++) { $b->recordExecutedPlan('flush-' . $i); }
            or_assert(!$b->hasExecutedPlan($plan['requestId']), 'plan aged out');
            $re = or_venue();
            or_assert($b->execute($plan, ['stub' => $re], or_seq())['steps'][0]['status'] === 'filled' && count($re->calls) > 0, 'aged-out plan re-executes');
        },
        'onStep sees every step and can stop the route' => function ($router) {
            $plan = $router->buildExecutionPlan(or_two_hop_route(), []);
            $v = or_venue();
            $seen = [];
            $r = $router->execute($plan, ['stub' => $v], or_seq(['onStep' => function ($ev) use (&$seen) { $seen[] = $ev; return $ev['stepIndex'] === 0 ? 'halt' : ''; }]));
            or_assert(count($seen) === 1 && $seen[0]['stepIndex'] === 0 && $seen[0]['status'] === 'filled' && $seen[0]['stepsRemaining'] === count($plan['steps']) - 1 && is_array($seen[0]['reconciliation']), 'hook saw step 0 event');
            or_assert($r['halted'] === true && $r['haltReason'] === 'halted_by_on_step' && $r['haltStepIndex'] === 0 && $r['steps'][1]['status'] === 'skipped' && $r['ordersPlaced'] === 1 && or_create_calls($v) === 1, 'route halted by onStep');
        },
        'an onStep that throws is recorded, and does not take the run down with it' => function ($router) {
            $r = $router->execute(or_plan($router), ['stub' => or_venue()], or_seq(['onStep' => function ($ev) { throw new \RuntimeException('hook is broken'); }]));
            or_assert($r['halted'] === false && $r['steps'][0]['status'] === 'filled', 'route finished despite broken hook');
            $codes = array_column($r['errors'], 'code');
            or_assert(count(array_filter($codes, fn($c) => str_starts_with($c, 'on_step_hook_failed'))) > 0, 'broken hook reported, got ' . json_encode($codes));
        },
        'onStep can only narrow: it cannot resume a route the reconciliation already halted' => function ($router) {
            $r = $router->execute($router->buildExecutionPlan(or_two_hop_route(), []), ['stub' => new OrderRouterStubVenue('stub', 0.1)], or_seq(['onStep' => fn($ev) => 'continue']));
            or_assert($r['halted'] === true && $r['haltReason'] === 'shortfall_exceeds_tolerance' && $r['ordersPlaced'] === 1 && $r['steps'][1]['status'] === 'skipped', 'reconciliation halt survives continue');
        },
        'retryFailedSteps re-places a rejected step as a fresh order, and never retries an unknown outcome' => function ($router) {
            $rel = or_venue('stub', ['failCreateTimes' => 1]);
            $r = $router->execute(or_plan($router), ['stub' => $rel], or_seq(['retryFailedSteps' => 2, 'retryDelayMs' => 0]));
            or_assert($r['steps'][0]['status'] === 'filled' && $r['steps'][0]['attempt'] === 1 && count($rel->paramsSeen) === 2 && !array_key_exists('clientOrderId', $rel->paramsSeen[0]) && !array_key_exists('clientOrderId', $rel->paramsSeen[1]), 'retry succeeded cleanly');
            $unk = or_venue('stub', ['timeoutCreate' => true]);
            $r2 = $router->execute(or_plan($router), ['stub' => $unk], or_seq(['retryFailedSteps' => 5, 'retryDelayMs' => 0]));
            or_assert($r2['steps'][0]['status'] === 'outcome_unknown' && or_create_calls($unk) === 1, 'unknown outcome never retried');
        },
        'options.live is refused, not ignored: the old knob cannot silently place orders' => function ($router) {
            $plan = or_plan($router);
            $v = or_venue();
            foreach ([false, true] as $live) {
                or_throws(fn() => $router->execute($plan, ['stub' => $v], ['live' => $live, 'usdRates' => ['USDT' => 1]]), BadRequest::class, 'options.live refused');
            }
            or_assert(count($v->calls) === 0, 'refused before calling venue');
        },
        'a wallet read that straddles an invalidation never becomes the cache' => function ($router) {
            $v = or_venue();
            $held = new OrderRouter(['venues' => ['stub' => $v], 'trackBalances' => true]);
            $v->invalidateDuringRead = $held;
            or_assert($held->loadBalances(true) !== '' && $held->balancesLoaded === false, 'straddling read not cached');
            $v->invalidateDuringRead = null;
            $held->loadBalances(true);
            or_assert($held->balancesLoaded === true, 'undisturbed read caches');
            $held->execute(or_plan($held), ['stub' => new OrderRouterStubVenue('stub', 1, true)], ['usdRates' => ['USDT' => 1], 'idempotencyKey' => 'halted-drops-cache']);
            or_assert($held->balancesLoaded === false, 'halted run drops cache');
        },
        'watchRoute applies the same venue filter fetchRoute does' => function ($router) {
            $held = new OrderRouter(['venues' => ['stub' => or_venue('stub'), 'other' => or_venue('other')], 'baseUrl' => 'https://example.test/api']);
            $url = $held->streamUrl('USDT', 'BTC', ['amountIn' => 1]);
            or_assert(str_contains($url, 'exchanges=other%2Cstub'), 'held venues are default filter: ' . $url);
            $exp = $held->streamUrl('USDT', 'BTC', ['amountIn' => 1, 'exchanges' => ['kraken']]);
            or_assert(str_contains($exp, 'kraken') && !str_contains($exp, 'stub'), 'explicit exchanges wins: ' . $exp);
            $bare = new OrderRouter(['baseUrl' => 'https://example.test/api']);
            or_assert(!str_contains($bare->streamUrl('USDT', 'BTC', ['amountIn' => 1]), 'exchanges='), 'bare router adds nothing');
        },
    ];
    $passed = 0;
    $failures = [];
    foreach ($tests as $name => $callable) {
        try {
            $callable($router);
            $passed++;
            echo 'ok   ' . $name . "\n";
        } catch (\Throwable $e) {
            $failures[] = $name . ' — ' . $e->getMessage();
            echo 'FAIL ' . $name . ' — ' . $e->getMessage() . "\n";
        }
    }
    echo "\n" . $passed . ' passed, ' . count($failures) . ' failed, ' . count($tests) . " total\n";
    if (count($failures) > 0) {
        throw new OrderRouterTestFailure(implode("\n", $failures));
    }
    if (str_contains(file_get_contents(PATH_TO_CCXT . 'OrderRouter.php'), 'withdraw')) {
        throw new OrderRouterTestFailure('OrderRouter.php mentions withdraw');
    }
    echo "withdraw appears nowhere in php/OrderRouter.php\n";
}

if (isset($_SERVER['SCRIPT_FILENAME']) && (realpath($_SERVER['SCRIPT_FILENAME']) === realpath(__FILE__))) {
    try {
        test_order_router();
    } catch (\Throwable $e) {
        exit(1);
    }
    exit(0);
}
