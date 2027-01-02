# CCXT cross-language benchmark — Python (asyncio)
#
# Mirrors bench.mjs: same workload, same metrics, same ##RESULT## output.
#   latency / CPU (getrusage) / peak RSS (/proc/self/status VmHWM) / bandwidth
# Every mode has a warm-up that is not part of the measurement, see README.md.
#
# Usage:  python bench.py rest   |   python bench.py ws   |   python bench.py load
# Config via env: see README.md. BENCH_CHECKOUT is the ccxt checkout to measure
# (default: this one), BENCH_REST_URL, BENCH_WS_URL, BENCH_CA_FILE and BENCH_WS_T0
# point at the offline server (see offline/).

import os
import sys
import json
import time
import asyncio
import resource

CHECKOUT = os.environ.get('BENCH_CHECKOUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
sys.path.insert(0, os.path.join(CHECKOUT, 'python'))
import ccxt  # noqa: E402
import ccxt.async_support as ccxta  # noqa: E402
import ccxt.pro as ccxtpro  # noqa: E402

EXCHANGE = os.environ.get('BENCH_EXCHANGE', 'coinbase')
SYMBOL = os.environ.get('BENCH_SYMBOL', 'BTC/USD')
REST_ITERS = int(os.environ.get('BENCH_REST_ITERS', '60'))
REST_WARMUP = int(os.environ.get('BENCH_REST_WARMUP', '2000'))
WS_UPDATES = int(os.environ.get('BENCH_WS_UPDATES', '200'))
WS_WARMUP_SNAPSHOTS = int(os.environ.get('BENCH_WS_WARMUP_SNAPSHOTS', '5'))
WS_SNAPSHOTS = int(os.environ.get('BENCH_WS_SNAPSHOTS', '3'))
WS_WARMUP_UPDATES = int(os.environ.get('BENCH_WS_WARMUP_UPDATES', '2000'))
LOAD_WARMUP = int(os.environ.get('BENCH_LOAD_WARMUP', '2000'))
SLEEP_MS = int(os.environ.get('BENCH_SLEEP_MS', '250'))
LOAD_SECONDS = int(os.environ.get('BENCH_LOAD_SECONDS', '8'))
LOAD_LEVELS = int(os.environ.get('BENCH_LOAD_LEVELS', '1000'))
LOAD_RETAIN = int(os.environ.get('BENCH_LOAD_RETAIN', '2000'))
# the library's rate limiter is off, only the control run of the `throttle` check sets this
RATE_LIMIT = os.environ.get('BENCH_RATE_LIMIT') == '1'
# set when the offline server is used: the exchange time of its ws snapshot, l2 update
# number k is stamped WS_T0 + k ms
WS_T0 = int(os.environ['BENCH_WS_T0']) if os.environ.get('BENCH_WS_T0') else None
OFFLINE = {
    'urls': {'api': {'rest': os.environ['BENCH_REST_URL'], 'ws': os.environ['BENCH_WS_URL']}},
    'cafile': os.environ['BENCH_CA_FILE'],
    # the ws warm-up lasts longer than the default of 10 s, and aiohttp can raise that timeout
    # on the next REST request when a kept connection was idle for so long
    'timeout': 60000,
} if os.environ.get('BENCH_REST_URL') else {}


def without_rate_limit(ex):
    # not a constructor option: C# and Java ignore it there, so every language sets the property
    ex.enableRateLimit = RATE_LIMIT
    return ex


def now_ms():
    return time.perf_counter() * 1000.0


def status_kb(field):
    try:
        with open('/proc/self/status') as f:
            for line in f:
                if line.startswith(field + ':'):
                    return int(line.split()[1])
    except Exception:
        pass
    return 0


def peak_rss_kb():
    return status_kb('VmHWM')


def current_rss_kb():
    return status_kb('VmRSS')


def build_raw_book(levels):
    bids = [[1000000 - i, 500 + i] for i in range(levels)]
    asks = [[1000000 + i, 500 + i] for i in range(levels)]
    return json.dumps({'bids': bids, 'asks': asks, 'timestamp': 1700000000000}, separators=(',', ':'))


def stats(arr):
    if not arr:
        return {'min': 0, 'p50': 0, 'p90': 0, 'p95': 0, 'p99': 0, 'max': 0, 'avg': 0}
    s = sorted(arr)
    n = len(s)

    def q(p):
        return s[min(n - 1, int(p * n))]
    return {
        'min': round(s[0], 2),
        'p50': round(q(0.5), 2),
        'p90': round(q(0.9), 2),
        'p95': round(q(0.95), 2),
        'p99': round(q(0.99), 2),
        'max': round(s[-1], 2),
        'avg': round(sum(s) / n, 2),
    }


def book_digest(book):
    # FNV-1a over every level of the book, see offline/data.mjs
    h = 0x811c9dc5
    for name, side in (('b', book['bids']), ('a', book['asks'])):
        for level in side:
            for byte in f'{name}{round(level[0] * 100)},{round(level[1] * 1e8)};'.encode():
                h = ((h ^ byte) * 0x01000193) & 0xffffffff
    return f'{h:08x}'


def book_fields(book):
    # what the caller ended up with, only comparable when every language gets the same data
    if WS_T0 is None:
        return {}
    return {'bookLevels': len(book['bids']) + len(book['asks']), 'bookDigest': book_digest(book)}


def cpu_user_ms():
    return resource.getrusage(resource.RUSAGE_SELF).ru_utime * 1000.0


class Warmup:
    # Follows a warm-up of n items. The CPU per item in its first and in its last tenth shows
    # whether the runtime had settled before the measurement started.
    def __init__(self, n):
        self.n = n
        self.tenth = max(1, n // 10)
        self.start = now_ms()
        self.cpu_start = self.cpu_last = cpu_user_ms()
        self.first = None
        self.last_from = 0

    def done(self, items):
        if self.first is None and items >= self.tenth:
            self.first = (cpu_user_ms() - self.cpu_start) / items
        if self.last_from == 0 and self.n - self.tenth <= items < self.n:
            self.last_from = items
            self.cpu_last = cpu_user_ms()

    def result(self):
        last = (cpu_user_ms() - self.cpu_last) / (self.n - self.last_from) if self.n else 0
        return {'count': self.n, 'ms': round(now_ms() - self.start, 1), 'cpuFirstMs': round(self.first or 0, 3), 'cpuLastMs': round(last, 3)}


def emit(obj):
    print('##RESULT## ' + json.dumps(obj))


async def bench_rest():
    ex = without_rate_limit(getattr(ccxta, EXCHANGE)({**OFFLINE}))
    w0 = now_ms()
    await ex.load_markets()
    load_markets_ms = now_ms() - w0
    c0 = now_ms()
    await ex.fetch_order_book(SYMBOL)
    cold_call_ms = now_ms() - c0
    # the warm-up calls follow each other without a pause, except on a real exchange;
    # offline the first fetch_time takes the network delay away and the second brings it back
    await ex.fetch_time()
    warmup = Warmup(REST_WARMUP)
    for w in range(1, REST_WARMUP + 1):
        await ex.fetch_order_book(SYMBOL)
        if WS_T0 is None:
            await asyncio.sleep(SLEEP_MS / 1000.0)
        warmup.done(w)
    warmup_result = warmup.result()
    await ex.fetch_time()
    r0 = resource.getrusage(resource.RUSAGE_SELF)
    latency = []
    total_bytes = 0
    book = None
    for _ in range(REST_ITERS):
        t0 = now_ms()
        book = await ex.fetch_order_book(SYMBOL)
        latency.append(now_ms() - t0)
        total_bytes += len(ex.last_http_response or '')
        await asyncio.sleep(SLEEP_MS / 1000.0)
    r1 = resource.getrusage(resource.RUSAGE_SELF)
    await ex.close()
    emit({
        'language': 'Python',
        'runtime': sys.version.split()[0],
        'ccxt': ccxt.__version__,
        'mode': 'rest',
        'exchange': EXCHANGE,
        'symbol': SYMBOL,
        'iterations': REST_ITERS,
        'enableRateLimit': ex.enableRateLimit,
        'warmup': warmup_result,
        'coldCallMs': round(cold_call_ms, 2),
        'loadMarketsMs': round(load_markets_ms, 2),
        'latencyMs': stats(latency),
        # raw per-call samples so any percentile can be recomputed from the data
        'latencySamplesMs': [round(x, 2) for x in latency],
        'cpuUserSec': round(r1.ru_utime - r0.ru_utime, 3),
        'cpuSystemSec': round(r1.ru_stime - r0.ru_stime, 3),
        'peakRssMb': round(peak_rss_kb() / 1024.0, 1),
        'bytesTotal': total_bytes,
        'bytesPerCall': round(total_bytes / REST_ITERS),
        **book_fields(book),
    })


async def first_book(i):
    # connection number i: a new exchange instance and its first book, which is the snapshot.
    # The url differs because the Rust crates share one connection per url in a process.
    config = {}
    if OFFLINE:
        api = OFFLINE['urls']['api']
        config = {**OFFLINE, 'urls': {'api': {**api, 'ws': api['ws'] + '&n=' + str(i)}}}
    ex = without_rate_limit(getattr(ccxtpro, EXCHANGE)(config))
    await ex.load_markets()
    t0 = now_ms()
    await ex.watch_order_book(SYMBOL)
    return ex, now_ms() - t0


async def bench_ws():
    # the snapshot is a large one-time cost and measured on its own: the first one of the
    # process is the cold figure, then some to warm up, then the timed ones
    ex, cold_ms = await first_book(0)
    cold_peak_kb = peak_rss_kb()
    snapshots = []
    for i in range(1, WS_WARMUP_SNAPSHOTS + WS_SNAPSHOTS + 1):
        await ex.close()
        ex, ms = await first_book(i)
        snapshots.append(ms)
    steady = WS_UPDATES - 1

    async def next_book(applied):
        book = await ex.watch_order_book(SYMBOL)
        # a call can return after several updates: offline the book tells how many it contains
        return book, applied + 1 if WS_T0 is None else book['timestamp'] - WS_T0
    # fetch_time tells the offline server to send the next part of the updates: the warm-up
    # ones, and then the measured ones
    applied = 0
    warmup = Warmup(WS_WARMUP_UPDATES)
    if WS_WARMUP_UPDATES > 0:
        await ex.fetch_time()
        while applied < WS_WARMUP_UPDATES:
            _, applied = await next_book(applied)
            warmup.done(applied)
    warmup_result = warmup.result()
    await ex.fetch_time()
    r0 = resource.getrusage(resource.RUSAGE_SELF)
    gaps = []
    watch_calls = 0
    first_applied = 0  # updates the book contained when the first call brought new ones,
    first_at = 0       # and that time: the clock starts there, not with the request
    last = 0
    book = None
    while applied < WS_WARMUP_UPDATES + steady:
        before = applied
        book, applied = await next_book(applied)
        if applied == before:
            continue  # a message without changes, sent while the server was waiting
        t = now_ms()
        watch_calls += 1
        if watch_calls == 1:
            first_applied = applied
            first_at = t
        else:
            gaps.append(t - last)
        last = t
    r1 = resource.getrusage(resource.RUSAGE_SELF)
    rate = (applied - first_applied) / ((last - first_at) / 1000.0) if applied > first_applied else 0
    await ex.close()
    cpu_user = r1.ru_utime - r0.ru_utime
    emit({
        'language': 'Python',
        'runtime': sys.version.split()[0],
        'ccxt': ccxt.__version__,
        'mode': 'ws',
        'exchange': EXCHANGE,
        'symbol': SYMBOL,
        'updates': steady,
        'enableRateLimit': ex.enableRateLimit,
        'warmupSnapshots': WS_WARMUP_SNAPSHOTS,
        'warmup': warmup_result,
        'coldSnapshotMs': round(cold_ms, 2),
        'coldPeakRssMb': round(cold_peak_kb / 1024.0, 1),
        'snapshotMs': stats(snapshots[WS_WARMUP_SNAPSHOTS:])['p50'],
        # the warm-up ones first
        'snapshotSamplesMs': [round(x, 2) for x in snapshots],
        'gapMs': stats(gaps),
        'updatesPerSec': round(rate, 2),
        'watchCalls': watch_calls,
        'cpuPerUpdateMs': round(cpu_user * 1000.0 / steady, 3),
        'cpuUserSec': round(cpu_user, 3),
        'cpuSystemSec': round(r1.ru_stime - r0.ru_stime, 3),
        'peakRssMb': round(peak_rss_kb() / 1024.0, 1),
        **book_fields(book),
    })


def bench_load():
    base = getattr(ccxt, EXCHANGE)
    label = 'Python'
    if os.environ.get('BENCH_ORJSON'):
        import orjson
        # CCXT decodes JSON via `on_json_response = staticmethod(json.loads)`;
        # swap in orjson.loads to measure whether a faster C parser helps.
        class OrjsonExchange(base):
            def on_json_response(self, http_response):
                return orjson.loads(http_response)
        ex = OrjsonExchange({})
        label = 'Python (orjson)'
    else:
        ex = base({})
    raw = build_raw_book(LOAD_LEVELS)
    warmup = Warmup(LOAD_WARMUP)
    for i in range(1, LOAD_WARMUP + 1):
        # keeping the last book, as below, is a quarter of the cost: the gc sees more objects
        ob = ex.parse_order_book(ex.parse_json(raw), SYMBOL)
        warmup.done(i)
    warmup_result = warmup.result()
    # Part A — CPU throughput, time-boxed
    r0 = resource.getrusage(resource.RUSAGE_SELF)
    t0 = now_ms()
    deadline = t0 + LOAD_SECONDS * 1000
    ops = 0
    sink = 0
    while now_ms() < deadline:
        ob = ex.parse_order_book(ex.parse_json(raw), SYMBOL)
        sink += len(ob['bids'])
        ops += 1
    wall_a = now_ms() - t0
    r1 = resource.getrusage(resource.RUSAGE_SELF)
    cpu = (r1.ru_utime - r0.ru_utime) + (r1.ru_stime - r0.ru_stime)
    # Part B — memory footprint of retained structures
    rss_before = current_rss_kb()
    kept = []
    for _ in range(LOAD_RETAIN):
        kept.append(ex.parse_order_book(ex.parse_json(raw), SYMBOL))
    rss_after = current_rss_kb()
    per_book_kb = round((rss_after - rss_before) / LOAD_RETAIN, 2)
    emit({
        'language': label,
        'runtime': sys.version.split()[0],
        'ccxt': ccxt.__version__,
        'mode': 'load',
        'levels': LOAD_LEVELS,
        'seconds': LOAD_SECONDS,
        'warmup': warmup_result,
        'ops': ops,
        'opsPerSec': round(ops / (wall_a / 1000.0), 1),
        'cpuUserSec': round(r1.ru_utime - r0.ru_utime, 3),
        'cpuSystemSec': round(r1.ru_stime - r0.ru_stime, 3),
        'cpuPerOpUs': round(cpu * 1e6 / ops, 2),
        'peakRssMb': round(peak_rss_kb() / 1024.0, 1),
        'retainBooks': LOAD_RETAIN,
        'perBookKb': per_book_kb,
        'keptLen': len(kept) + (0 if sink > -1 else 1),
    })


mode = sys.argv[1] if len(sys.argv) > 1 else 'rest'
if mode == 'load':
    bench_load()
else:
    asyncio.run(bench_rest() if mode == 'rest' else bench_ws())
