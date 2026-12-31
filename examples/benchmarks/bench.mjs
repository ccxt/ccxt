// CCXT cross-language benchmark — JavaScript (Node.js)
//
// Measures, for a fixed workload against a real exchange:
//   - latency     (per-call wall time, REST; inter-update gap, WS)
//   - CPU          (user + system CPU seconds via process.cpuUsage)
//   - memory       (peak resident set size, read from /proc/self/status VmHWM)
//   - bandwidth    (bytes of HTTP response body, REST only)
// Every mode has a warm-up that is not part of the measurement, see README.md.
//
// Usage:  node bench.mjs rest   |   node bench.mjs ws   |   node bench.mjs load
// Config via env: see README.md. BENCH_CHECKOUT is the ccxt checkout to measure
// (default: this one), BENCH_REST_URL, BENCH_WS_URL and BENCH_WS_T0 point at the
// offline server (see offline/).

import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const CHECKOUT = path.resolve (process.env.BENCH_CHECKOUT || path.join (path.dirname (fileURLToPath (import.meta.url)), '..', '..'));
const { default: ccxt, version } = await import (pathToFileURL (path.join (CHECKOUT, 'js', 'ccxt.js')).href);

const EXCHANGE = process.env.BENCH_EXCHANGE || 'coinbase';
const SYMBOL = process.env.BENCH_SYMBOL || 'BTC/USD';
const REST_ITERS = parseInt (process.env.BENCH_REST_ITERS || '60');
const REST_WARMUP = parseInt (process.env.BENCH_REST_WARMUP || '2000');
const WS_UPDATES = parseInt (process.env.BENCH_WS_UPDATES || '200');
const WS_WARMUP_SNAPSHOTS = parseInt (process.env.BENCH_WS_WARMUP_SNAPSHOTS || '5');
const WS_SNAPSHOTS = parseInt (process.env.BENCH_WS_SNAPSHOTS || '3');
const WS_WARMUP_UPDATES = parseInt (process.env.BENCH_WS_WARMUP_UPDATES || '2000');
const LOAD_WARMUP = parseInt (process.env.BENCH_LOAD_WARMUP || '2000');
const SLEEP_MS = parseInt (process.env.BENCH_SLEEP_MS || '250');
const LOAD_SECONDS = parseInt (process.env.BENCH_LOAD_SECONDS || '8');
const LOAD_LEVELS = parseInt (process.env.BENCH_LOAD_LEVELS || '1000');
const LOAD_RETAIN = parseInt (process.env.BENCH_LOAD_RETAIN || '2000');

// the library's rate limiter is off, only the control run of the `throttle` check sets this
const RATE_LIMIT = process.env.BENCH_RATE_LIMIT === '1';

// set when the offline server is used: the exchange time of its ws snapshot, l2 update
// number k is stamped WS_T0 + k ms
const WS_T0 = process.env.BENCH_WS_T0 ? parseInt (process.env.BENCH_WS_T0) : undefined;
const OFFLINE = process.env.BENCH_REST_URL ? {
    'urls': { 'api': { 'rest': process.env.BENCH_REST_URL, 'ws': process.env.BENCH_WS_URL } },
} : {};

// not a constructor option: C# and Java ignore it there, so every language sets the property
function withoutRateLimit (ex) {
    ex.enableRateLimit = RATE_LIMIT;
    return ex;
}

const now = () => Number (process.hrtime.bigint ()) / 1e6; // ms, sub-ms precision
const sleep = (ms) => new Promise ((r) => setTimeout (r, ms));

function statusKb (field) {
    try {
        const s = fs.readFileSync ('/proc/self/status', 'utf8');
        const m = s.match (new RegExp (field + ':\\s+(\\d+)\\s+kB'));
        return m ? parseInt (m[1]) : 0;
    } catch (e) {
        return 0;
    }
}
const peakRssKb = () => statusKb ('VmHWM');   // high-water mark
const currentRssKb = () => statusKb ('VmRSS'); // current resident

// deterministic synthetic order book (integer values → identical JSON bytes in every language)
function buildRawBook (levels) {
    const bids = [];
    const asks = [];
    for (let i = 0; i < levels; i++) {
        bids.push ([ 1000000 - i, 500 + i ]);
        asks.push ([ 1000000 + i, 500 + i ]);
    }
    return JSON.stringify ({ 'bids': bids, 'asks': asks, 'timestamp': 1700000000000 });
}

function stats (arr) {
    if (!arr.length) return { 'min': 0, 'p50': 0, 'p90': 0, 'p95': 0, 'p99': 0, 'max': 0, 'avg': 0 };
    const s = [ ...arr ].sort ((a, b) => a - b);
    const n = s.length;
    const sum = s.reduce ((a, b) => a + b, 0);
    const q = (p) => s[Math.min (n - 1, Math.floor (p * n))];
    return {
        'min': +s[0].toFixed (2),
        'p50': +q (0.5).toFixed (2),
        'p90': +q (0.9).toFixed (2),
        'p95': +q (0.95).toFixed (2),
        'p99': +q (0.99).toFixed (2),
        'max': +s[n - 1].toFixed (2),
        'avg': +(sum / n).toFixed (2),
    };
}

// FNV-1a over every level of the book, see offline/data.mjs
function bookDigest (book) {
    let h = 0x811c9dc5;
    for (const [ name, side ] of [ [ 'b', book['bids'] ], [ 'a', book['asks'] ] ]) {
        for (let i = 0; i < side.length; i++) {
            const text = name + Math.round (side[i][0] * 100) + ',' + Math.round (side[i][1] * 1e8) + ';';
            for (let j = 0; j < text.length; j++) {
                h = Math.imul (h ^ text.charCodeAt (j), 0x01000193);
            }
        }
    }
    return (h >>> 0).toString (16).padStart (8, '0');
}

// what the caller ended up with, only comparable when every language gets the same data
function bookFields (book) {
    if (WS_T0 === undefined) {
        return {};
    }
    return { 'bookLevels': book['bids'].length + book['asks'].length, 'bookDigest': bookDigest (book) };
}

// Follows a warm-up of n items. The CPU per item in its first and in its last tenth shows
// whether the runtime had settled before the measurement started.
class Warmup {
    constructor (n) {
        this.n = n;
        this.tenth = Math.max (1, Math.floor (n / 10));
        this.start = now ();
        this.cpuStart = this.cpuLast = process.cpuUsage ().user;
        this.first = undefined;
        this.lastFrom = 0;
    }

    done (items) {
        if (this.first === undefined && items >= this.tenth) {
            this.first = (process.cpuUsage ().user - this.cpuStart) / items;
        }
        if (this.lastFrom === 0 && items >= this.n - this.tenth && items < this.n) {
            this.lastFrom = items;
            this.cpuLast = process.cpuUsage ().user;
        }
    }

    result () {
        const last = this.n ? (process.cpuUsage ().user - this.cpuLast) / (this.n - this.lastFrom) : 0;
        return { 'count': this.n, 'ms': +(now () - this.start).toFixed (1), 'cpuFirstMs': +((this.first ?? 0) / 1e3).toFixed (3), 'cpuLastMs': +(last / 1e3).toFixed (3) };
    }
}

function emit (obj) {
    console.log ('##RESULT## ' + JSON.stringify (obj));
}

async function benchRest () {
    const ex = withoutRateLimit (new ccxt[EXCHANGE] ({ ...OFFLINE }));
    const w0 = now ();
    await ex.loadMarkets ();
    const loadMarketsMs = now () - w0;
    const c0 = now ();
    await ex.fetchOrderBook (SYMBOL);
    const coldCallMs = now () - c0;
    // the warm-up calls follow each other without a pause, except on a real exchange;
    // offline the first fetchTime takes the network delay away and the second brings it back
    await ex.fetchTime ();
    const warmup = new Warmup (REST_WARMUP);
    for (let w = 1; w <= REST_WARMUP; w++) {
        await ex.fetchOrderBook (SYMBOL);
        if (WS_T0 === undefined) { await sleep (SLEEP_MS); }
        warmup.done (w);
    }
    const warmupResult = warmup.result ();
    await ex.fetchTime ();
    const cpu0 = process.cpuUsage ();
    const latency = [];
    let bytes = 0;
    let book = undefined;
    for (let i = 0; i < REST_ITERS; i++) {
        const t0 = now ();
        book = await ex.fetchOrderBook (SYMBOL);
        latency.push (now () - t0);
        bytes += (ex.last_http_response || '').length;
        await sleep (SLEEP_MS);
    }
    const cpu = process.cpuUsage (cpu0);
    emit ({
        'language': 'JavaScript',
        'runtime': process.version,
        'ccxt': version,
        'mode': 'rest',
        'exchange': EXCHANGE,
        'symbol': SYMBOL,
        'iterations': REST_ITERS,
        'enableRateLimit': ex.enableRateLimit,
        'warmup': warmupResult,
        'coldCallMs': +coldCallMs.toFixed (2),
        'loadMarketsMs': +loadMarketsMs.toFixed (2),
        'latencyMs': stats (latency),
        // raw per-call samples so any percentile can be recomputed from the data
        'latencySamplesMs': latency.map ((x) => Math.round (x * 100) / 100),
        'cpuUserSec': +(cpu.user / 1e6).toFixed (3),
        'cpuSystemSec': +(cpu.system / 1e6).toFixed (3),
        'peakRssMb': +(peakRssKb () / 1024).toFixed (1),
        'bytesTotal': bytes,
        'bytesPerCall': Math.round (bytes / REST_ITERS),
        ...bookFields (book),
    });
    process.exit (0);
}

// connection number i: a new exchange instance and its first book, which is the snapshot.
// The url differs because the Rust crates share one connection per url in a process.
async function firstBook (i) {
    const config = OFFLINE.urls ? { 'urls': { 'api': { ...OFFLINE.urls.api, 'ws': OFFLINE.urls.api.ws + '&n=' + i } } } : {};
    const ex = withoutRateLimit (new ccxt.pro[EXCHANGE] (config));
    await ex.loadMarkets ();
    const t0 = now ();
    await ex.watchOrderBook (SYMBOL);
    return [ ex, now () - t0 ];
}

async function benchWs () {
    // the snapshot is a large one-time cost and measured on its own: the first one of the
    // process is the cold figure, then some to warm up, then the timed ones
    let [ ex, coldMs ] = await firstBook (0);
    const coldPeakKb = peakRssKb ();
    const snapshots = [];
    for (let i = 1; i <= WS_WARMUP_SNAPSHOTS + WS_SNAPSHOTS; i++) {
        await ex.close ();
        const [ next, ms ] = await firstBook (i);
        ex = next;
        snapshots.push (ms);
    }
    const steady = WS_UPDATES - 1;
    let applied = 0; // updates the book contains
    let book = undefined;
    const nextBook = async () => {
        book = await ex.watchOrderBook (SYMBOL);
        // a call can return after several updates: offline the book tells how many
        applied = (WS_T0 === undefined) ? applied + 1 : book['timestamp'] - WS_T0;
    };
    // fetchTime tells the offline server to send the next part of the updates: the warm-up
    // ones, and then the measured ones
    const warmup = new Warmup (WS_WARMUP_UPDATES);
    if (WS_WARMUP_UPDATES > 0) {
        await ex.fetchTime ();
        while (applied < WS_WARMUP_UPDATES) {
            await nextBook ();
            warmup.done (applied);
        }
    }
    const warmupResult = warmup.result ();
    await ex.fetchTime ();
    const cpu0 = process.cpuUsage ();
    const gaps = [];
    let watchCalls = 0;
    let firstApplied = 0;  // updates the book contained when the first call brought new ones,
    let firstAt = 0;       // and that time: the clock starts there, not with the request
    let last = 0;
    while (applied < WS_WARMUP_UPDATES + steady) {
        const before = applied;
        await nextBook ();
        if (applied === before) {
            continue; // a message without changes, sent while the server was waiting
        }
        const t = now ();
        watchCalls++;
        if (watchCalls === 1) {
            firstApplied = applied;
            firstAt = t;
        } else {
            gaps.push (t - last);
        }
        last = t;
    }
    const cpu = process.cpuUsage (cpu0);
    const rate = (applied > firstApplied) ? (applied - firstApplied) / ((last - firstAt) / 1000) : 0;
    emit ({
        'language': 'JavaScript',
        'runtime': process.version,
        'ccxt': version,
        'mode': 'ws',
        'exchange': EXCHANGE,
        'symbol': SYMBOL,
        'updates': steady,
        'enableRateLimit': ex.enableRateLimit,
        'warmupSnapshots': WS_WARMUP_SNAPSHOTS,
        'warmup': warmupResult,
        'coldSnapshotMs': +coldMs.toFixed (2),
        'coldPeakRssMb': +(coldPeakKb / 1024).toFixed (1),
        'snapshotMs': stats (snapshots.slice (WS_WARMUP_SNAPSHOTS)).p50,
        // the warm-up ones first
        'snapshotSamplesMs': snapshots.map ((x) => Math.round (x * 100) / 100),
        'gapMs': stats (gaps),
        'updatesPerSec': +rate.toFixed (2),
        'watchCalls': watchCalls,
        'cpuPerUpdateMs': +(cpu.user / 1e3 / steady).toFixed (3),
        'cpuUserSec': +(cpu.user / 1e6).toFixed (3),
        'cpuSystemSec': +(cpu.system / 1e6).toFixed (3),
        'peakRssMb': +(peakRssKb () / 1024).toFixed (1),
        ...bookFields (book),
    });
    await ex.close ();
    process.exit (0);
}

// offline compute-bound load: parse a large order book in a tight loop (no network)
// to make CPU and memory differences measurable. Part A = CPU throughput; Part B =
// memory footprint of holding LOAD_RETAIN parsed books.
function benchLoad () {
    const ex = new ccxt[EXCHANGE] ({});
    const raw = buildRawBook (LOAD_LEVELS);
    const warmup = new Warmup (LOAD_WARMUP);
    for (let i = 1; i <= LOAD_WARMUP; i++) {
        ex.parseOrderBook (ex.parseJson (raw), SYMBOL);
        warmup.done (i);
    }
    const warmupResult = warmup.result ();
    // Part A — CPU throughput, time-boxed
    const cpu0 = process.cpuUsage ();
    const t0 = now ();
    const deadline = t0 + LOAD_SECONDS * 1000;
    let ops = 0;
    let sink = 0;
    while (now () < deadline) {
        const ob = ex.parseOrderBook (ex.parseJson (raw), SYMBOL);
        sink += ob['bids'].length;
        ops++;
    }
    const wallA = now () - t0;
    const cpu = process.cpuUsage (cpu0);
    // Part B — memory footprint of retained structures
    const rssBefore = currentRssKb ();
    const kept = [];
    for (let i = 0; i < LOAD_RETAIN; i++) { kept.push (ex.parseOrderBook (ex.parseJson (raw), SYMBOL)); }
    const rssAfter = currentRssKb ();
    const perBookKb = +((rssAfter - rssBefore) / LOAD_RETAIN).toFixed (2);
    emit ({
        'language': 'JavaScript',
        'runtime': process.version,
        'ccxt': version,
        'mode': 'load',
        'levels': LOAD_LEVELS,
        'seconds': LOAD_SECONDS,
        'warmup': warmupResult,
        'ops': ops,
        'opsPerSec': +(ops / (wallA / 1000)).toFixed (1),
        'cpuUserSec': +(cpu.user / 1e6).toFixed (3),
        'cpuSystemSec': +(cpu.system / 1e6).toFixed (3),
        'cpuPerOpUs': +((cpu.user + cpu.system) / ops).toFixed (2),
        'peakRssMb': +(peakRssKb () / 1024).toFixed (1),
        'retainBooks': LOAD_RETAIN,
        'perBookKb': perBookKb,
        'keptLen': kept.length + (sink > -1 ? 0 : 1),
    });
    process.exit (0);
}

const mode = process.argv[2] || 'rest';
if (mode === 'rest') {
    await benchRest ();
} else if (mode === 'ws') {
    await benchWs ();
} else {
    benchLoad ();
}
