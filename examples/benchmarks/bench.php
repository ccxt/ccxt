<?php
// CCXT cross-language benchmark — PHP (ReactPHP async)
//
// Mirrors bench.mjs: same workload, same metrics, same ##RESULT## output.
//   latency / CPU (getrusage) / peak RSS (/proc/self/status VmHWM) / bandwidth
// Every mode has a warm-up that is not part of the measurement, see README.md.
//
// Usage:  php bench.php rest   |   php bench.php ws   |   php bench.php load
// Config via env: see README.md. BENCH_CHECKOUT is the ccxt checkout to measure
// (default: this one), BENCH_REST_URL, BENCH_WS_URL and BENCH_WS_T0 point at the
// offline server (see offline/).

error_reporting(E_ALL & ~E_DEPRECATED);
date_default_timezone_set('UTC');
require (getenv('BENCH_CHECKOUT') ?: dirname(__DIR__, 2)) . '/ccxt.php';

use React\Async;

// `getenv (..) ?: default` would turn a 0 into the default
function env_int($key, $default) {
    $value = getenv($key);
    return ($value === false || $value === '') ? $default : (int)$value;
}

$EXCHANGE = getenv('BENCH_EXCHANGE') ?: 'coinbase';
$SYMBOL = getenv('BENCH_SYMBOL') ?: 'BTC/USD';
$REST_ITERS = env_int('BENCH_REST_ITERS', 60);
$REST_WARMUP = env_int('BENCH_REST_WARMUP', 2000);
$WS_UPDATES = env_int('BENCH_WS_UPDATES', 200);
$WS_WARMUP_SNAPSHOTS = env_int('BENCH_WS_WARMUP_SNAPSHOTS', 5);
$WS_SNAPSHOTS = env_int('BENCH_WS_SNAPSHOTS', 3);
$WS_WARMUP_UPDATES = env_int('BENCH_WS_WARMUP_UPDATES', 2000);
$SLEEP_MS = env_int('BENCH_SLEEP_MS', 250);
$LOAD_WARMUP = env_int('BENCH_LOAD_WARMUP', 2000);
$LOAD_SECONDS = env_int('BENCH_LOAD_SECONDS', 8);
$LOAD_LEVELS = env_int('BENCH_LOAD_LEVELS', 1000);
$LOAD_RETAIN = env_int('BENCH_LOAD_RETAIN', 2000);
// the library's rate limiter is off, only the control run of the `throttle` check sets this
define('RATE_LIMIT', getenv('BENCH_RATE_LIMIT') === '1');
// set when the offline server is used: the exchange time of its ws snapshot, l2 update
// number k is stamped WS_T0 + k ms
define('WS_T0', getenv('BENCH_WS_T0') ? (int)getenv('BENCH_WS_T0') : null);
$OFFLINE = getenv('BENCH_REST_URL') ? array(
    'urls' => array('api' => array('rest' => getenv('BENCH_REST_URL'), 'ws' => getenv('BENCH_WS_URL'))),
) : array();

// not a constructor option: C# and Java ignore it there, so every language sets the property
function without_rate_limit($ex) {
    $ex->enableRateLimit = RATE_LIMIT;
    return $ex;
}

// php-cli runs without opcache and its JIT unless they are enabled, so say which it was
function runtime_fields() {
    $status = function_exists('opcache_get_status') ? opcache_get_status(false) : false;
    return array(
        'language' => 'PHP',
        'runtime' => PHP_VERSION,
        'opcache' => (bool)($status['opcache_enabled'] ?? false),
        'jit' => (bool)($status['jit']['on'] ?? false),
        'ccxt' => \ccxt\Exchange::VERSION,
    );
}

function now_ms() {
    return microtime(true) * 1000.0;
}

function status_kb($field) {
    foreach (file('/proc/self/status') as $line) {
        if (strpos($line, $field . ':') === 0) {
            preg_match('/(\d+)/', $line, $m);
            return (int)$m[1];
        }
    }
    return 0;
}

function peak_rss_kb() {
    return status_kb('VmHWM');
}

function current_rss_kb() {
    return status_kb('VmRSS');
}

function build_raw_book($levels) {
    $bids = array();
    $asks = array();
    for ($i = 0; $i < $levels; $i++) {
        $bids[] = array(1000000 - $i, 500 + $i);
        $asks[] = array(1000000 + $i, 500 + $i);
    }
    return json_encode(array('bids' => $bids, 'asks' => $asks, 'timestamp' => 1700000000000));
}

function cpu_secs() {
    $r = getrusage();
    return array(
        'user' => $r['ru_utime.tv_sec'] + $r['ru_utime.tv_usec'] / 1e6,
        'system' => $r['ru_stime.tv_sec'] + $r['ru_stime.tv_usec'] / 1e6,
    );
}

function bstats($arr) {
    if (count($arr) === 0) {
        return array('min' => 0, 'p50' => 0, 'p90' => 0, 'p95' => 0, 'p99' => 0, 'max' => 0, 'avg' => 0);
    }
    sort($arr);
    $n = count($arr);
    $q = function($p) use ($arr, $n) { return $arr[min($n - 1, (int)($p * $n))]; };
    return array(
        'min' => round($arr[0], 2),
        'p50' => round($q(0.5), 2),
        'p90' => round($q(0.9), 2),
        'p95' => round($q(0.95), 2),
        'p99' => round($q(0.99), 2),
        'max' => round($arr[$n - 1], 2),
        'avg' => round(array_sum($arr) / $n, 2),
    );
}

// what the caller ended up with, only comparable when every language gets the same data;
// the digest is FNV-1a over every level of the book, see offline/data.mjs
function book_fields($book) {
    if (WS_T0 === null) {
        return array();
    }
    $text = '';
    foreach (array('b' => $book['bids'], 'a' => $book['asks']) as $name => $side) {
        foreach ($side as $level) {
            $text .= $name . (int)round($level[0] * 100) . ',' . (int)round($level[1] * 1e8) . ';';
        }
    }
    return array(
        'bookLevels' => count($book['bids']) + count($book['asks']),
        'bookDigest' => hash('fnv1a32', $text),
    );
}

// Follows a warm-up of n items. The CPU per item in its first and in its last tenth shows
// whether the runtime had settled before the measurement started.
class Warmup {
    private $n;
    private $tenth;
    private $start;
    private $cpu_start;
    private $cpu_last;
    private $first = null;
    private $last_from = 0;

    public function __construct($n) {
        $this->n = $n;
        $this->tenth = max(1, intdiv($n, 10));
        $this->start = now_ms();
        $this->cpu_start = $this->cpu_last = cpu_secs()['user'];
    }

    public function done($items) {
        if ($this->first === null && $items >= $this->tenth) {
            $this->first = (cpu_secs()['user'] - $this->cpu_start) / $items;
        }
        if ($this->last_from === 0 && $items >= $this->n - $this->tenth && $items < $this->n) {
            $this->last_from = $items;
            $this->cpu_last = cpu_secs()['user'];
        }
    }

    public function result() {
        $last = $this->n ? (cpu_secs()['user'] - $this->cpu_last) / ($this->n - $this->last_from) : 0;
        return array('count' => $this->n, 'ms' => round(now_ms() - $this->start, 1), 'cpuFirstMs' => round(($this->first ?? 0) * 1000, 3), 'cpuLastMs' => round($last * 1000, 3));
    }
}

function emit($obj) {
    echo '##RESULT## ' . json_encode($obj) . "\n";
}

$bench_rest = function() use ($EXCHANGE, $SYMBOL, $REST_ITERS, $SLEEP_MS, $REST_WARMUP, $OFFLINE) {
    $cls = "\\ccxt\\async\\$EXCHANGE";
    $ex = without_rate_limit(new $cls($OFFLINE));
    $w0 = now_ms();
    Async\await($ex->load_markets());
    $load_markets_ms = now_ms() - $w0;
    $cold0 = now_ms();
    Async\await($ex->fetch_order_book($SYMBOL));
    $cold_call_ms = now_ms() - $cold0;
    // the warm-up calls follow each other without a pause, except on a real exchange;
    // offline the first fetch_time takes the network delay away and the second brings it back
    Async\await($ex->fetch_time());
    $warmup = new Warmup($REST_WARMUP);
    for ($w = 1; $w <= $REST_WARMUP; $w++) {
        Async\await($ex->fetch_order_book($SYMBOL));
        if (WS_T0 === null) {
            Async\delay($SLEEP_MS / 1000);
        }
        $warmup->done($w);
    }
    $warmup_result = $warmup->result();
    Async\await($ex->fetch_time());
    $c0 = cpu_secs();
    $latency = array();
    $total_bytes = 0;
    $book = null;
    for ($i = 0; $i < $REST_ITERS; $i++) {
        $t0 = now_ms();
        $book = Async\await($ex->fetch_order_book($SYMBOL));
        $latency[] = now_ms() - $t0;
        $total_bytes += strlen($ex->last_http_response ?? '');
        // not usleep: the event loop keeps running in the pause, as in the other languages
        Async\delay($SLEEP_MS / 1000);
    }
    $c1 = cpu_secs();
    $closed = $ex->close();
    if ($closed instanceof \React\Promise\PromiseInterface) {
        Async\await($closed);
    }
    emit(array_merge(runtime_fields(), array(
        'mode' => 'rest',
        'exchange' => $EXCHANGE,
        'symbol' => $SYMBOL,
        'iterations' => $REST_ITERS,
        'enableRateLimit' => $ex->enableRateLimit,
        'warmup' => $warmup_result,
        'coldCallMs' => round($cold_call_ms, 2),
        'loadMarketsMs' => round($load_markets_ms, 2),
        'latencyMs' => bstats($latency),
        // raw per-call samples so any percentile can be recomputed from the data
        'latencySamplesMs' => array_map(function ($x) { return round($x, 2); }, $latency),
        'cpuUserSec' => round($c1['user'] - $c0['user'], 3),
        'cpuSystemSec' => round($c1['system'] - $c0['system'], 3),
        'peakRssMb' => round(peak_rss_kb() / 1024.0, 1),
        'bytesTotal' => $total_bytes,
        'bytesPerCall' => (int)round($total_bytes / $REST_ITERS),
    ), book_fields($book)));
};

// connection number i: a new exchange instance and its first book, which is the snapshot.
// The url differs because the Rust crates share one connection per url in a process.
$first_book = function($i) use ($EXCHANGE, $SYMBOL, $OFFLINE) {
    $config = $OFFLINE;
    if ($config) {
        $config['urls']['api']['ws'] .= '&n=' . $i;
    }
    $cls = "\\ccxt\\pro\\$EXCHANGE";
    $ex = without_rate_limit(new $cls($config));
    Async\await($ex->load_markets());
    $t0 = now_ms();
    Async\await($ex->watch_order_book($SYMBOL));
    return array($ex, now_ms() - $t0);
};

$close = function($ex) {
    $closed = $ex->close();
    if ($closed instanceof \React\Promise\PromiseInterface) {
        Async\await($closed);
    }
};

$bench_ws = function() use ($EXCHANGE, $SYMBOL, $WS_UPDATES, $WS_WARMUP_SNAPSHOTS, $WS_SNAPSHOTS, $WS_WARMUP_UPDATES, $first_book, $close) {
    // the snapshot is a large one-time cost and measured on its own: the first one of the
    // process is the cold figure, then some to warm up, then the timed ones
    list($ex, $cold_ms) = $first_book(0);
    $cold_peak_kb = peak_rss_kb();
    $snapshots = array();
    for ($i = 1; $i <= $WS_WARMUP_SNAPSHOTS + $WS_SNAPSHOTS; $i++) {
        $close($ex);
        list($ex, $ms) = $first_book($i);
        $snapshots[] = $ms;
    }
    $steady = $WS_UPDATES - 1;
    $applied = 0; // updates the book contains
    $book = null;
    $next_book = function() use (&$applied, &$book, $ex, $SYMBOL) {
        $book = Async\await($ex->watch_order_book($SYMBOL));
        // a call can return after several updates: offline the book tells how many
        $applied = (WS_T0 === null) ? $applied + 1 : $book['timestamp'] - WS_T0;
    };
    // fetch_time tells the offline server to send the next part of the updates: the warm-up
    // ones, and then the measured ones
    $warmup = new Warmup($WS_WARMUP_UPDATES);
    if ($WS_WARMUP_UPDATES > 0) {
        Async\await($ex->fetch_time());
        while ($applied < $WS_WARMUP_UPDATES) {
            $next_book();
            $warmup->done($applied);
        }
    }
    $warmup_result = $warmup->result();
    Async\await($ex->fetch_time());
    $c0 = cpu_secs();
    $gaps = array();
    $watch_calls = 0;
    $first_applied = 0; // updates the book contained when the first call brought new ones,
    $first_at = 0;      // and that time: the clock starts there, not with the request
    $last = 0;
    while ($applied < $WS_WARMUP_UPDATES + $steady) {
        $before = $applied;
        $next_book();
        if ($applied === $before) {
            continue; // a message without changes, sent while the server was waiting
        }
        $t = now_ms();
        $watch_calls++;
        if ($watch_calls === 1) {
            $first_applied = $applied;
            $first_at = $t;
        } else {
            $gaps[] = $t - $last;
        }
        $last = $t;
    }
    $c1 = cpu_secs();
    $rate = ($applied > $first_applied) ? ($applied - $first_applied) / (($last - $first_at) / 1000.0) : 0;
    $peak_rss_mb = round(peak_rss_kb() / 1024.0, 1);
    $book_fields = book_fields($book);
    $close($ex);
    $cpu_user = $c1['user'] - $c0['user'];
    emit(array_merge(runtime_fields(), array(
        'mode' => 'ws',
        'exchange' => $EXCHANGE,
        'symbol' => $SYMBOL,
        'updates' => $steady,
        'enableRateLimit' => $ex->enableRateLimit,
        'warmupSnapshots' => $WS_WARMUP_SNAPSHOTS,
        'warmup' => $warmup_result,
        'coldSnapshotMs' => round($cold_ms, 2),
        'coldPeakRssMb' => round($cold_peak_kb / 1024.0, 1),
        'snapshotMs' => bstats(array_slice($snapshots, $WS_WARMUP_SNAPSHOTS))['p50'],
        // the warm-up ones first
        'snapshotSamplesMs' => array_map(function ($x) { return round($x, 2); }, $snapshots),
        'gapMs' => bstats($gaps),
        'updatesPerSec' => round($rate, 2),
        'watchCalls' => $watch_calls,
        'cpuPerUpdateMs' => round($cpu_user * 1000.0 / $steady, 3),
        'cpuUserSec' => round($cpu_user, 3),
        'cpuSystemSec' => round($c1['system'] - $c0['system'], 3),
        'peakRssMb' => $peak_rss_mb,
    ), $book_fields));
};

$bench_load = function() use ($EXCHANGE, $SYMBOL, $LOAD_SECONDS, $LOAD_LEVELS, $LOAD_RETAIN, $LOAD_WARMUP) {
    $cls = "\\ccxt\\$EXCHANGE";
    $ex = new $cls(array());
    $raw = build_raw_book($LOAD_LEVELS);
    $warmup = new Warmup($LOAD_WARMUP);
    for ($i = 1; $i <= $LOAD_WARMUP; $i++) {
        $ob = $ex->parse_order_book($ex->parse_json($raw), $SYMBOL); // kept, as below
        $warmup->done($i);
    }
    $warmup_result = $warmup->result();
    // Part A — CPU throughput, time-boxed
    $c0 = cpu_secs();
    $t0 = now_ms();
    $deadline = $t0 + $LOAD_SECONDS * 1000;
    $ops = 0;
    $sink = 0;
    while (now_ms() < $deadline) {
        $ob = $ex->parse_order_book($ex->parse_json($raw), $SYMBOL);
        $sink += count($ob['bids']);
        $ops++;
    }
    $wall_a = now_ms() - $t0;
    $c1 = cpu_secs();
    $cpu = ($c1['user'] - $c0['user']) + ($c1['system'] - $c0['system']);
    // Part B — memory footprint of retained structures
    $rss_before = current_rss_kb();
    $kept = array();
    for ($i = 0; $i < $LOAD_RETAIN; $i++) {
        $kept[] = $ex->parse_order_book($ex->parse_json($raw), $SYMBOL);
    }
    $rss_after = current_rss_kb();
    $per_book_kb = round(($rss_after - $rss_before) / $LOAD_RETAIN, 2);
    emit(array_merge(runtime_fields(), array(
        'mode' => 'load',
        'levels' => $LOAD_LEVELS,
        'seconds' => $LOAD_SECONDS,
        'warmup' => $warmup_result,
        'ops' => $ops,
        'opsPerSec' => round($ops / ($wall_a / 1000.0), 1),
        'cpuUserSec' => round($c1['user'] - $c0['user'], 3),
        'cpuSystemSec' => round($c1['system'] - $c0['system'], 3),
        'cpuPerOpUs' => round($cpu * 1e6 / $ops, 2),
        'peakRssMb' => round(peak_rss_kb() / 1024.0, 1),
        'retainBooks' => $LOAD_RETAIN,
        'perBookKb' => $per_book_kb,
        'keptLen' => count($kept) + ($sink > -1 ? 0 : 1),
    )));
};

$mode = isset($argv[1]) ? $argv[1] : 'rest';
if ($mode === 'rest') {
    $bench_rest();
} elseif ($mode === 'ws') {
    $bench_ws();
} else {
    $bench_load();
}
