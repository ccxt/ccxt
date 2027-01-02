// CCXT cross-language benchmark runner / orchestrator.
//
// Builds the harness of each compiled language, runs every language round-robin (so they
// all share the same minutes of the machine and of the network), parses the ##RESULT##
// JSON line every child prints, aggregates (median across repetitions), writes the results
// file and prints Markdown tables.
//
//   node run.mjs [options]
//
//   --offline          REST and WebSocket against the local server in offline/ instead of
//                      the exchange; every language must end with the expected order book
//   --checkout <dir>   measure another ccxt checkout with this harness (default: the
//                      checkout this file is in)
//   --out <file>       where to write the results (default: .build/results.json)
//   --langs <list>     js,python,pythonorjson,php,go,csharp,java,rust
//                      (default: js,python,php,go,csharp,java,rust)
//   --modes <list>     rest,ws,wsmax,load  (default: rest,ws,load). `wsmax` is offline
//                      only: the updates come as fast as the client takes them.
//                      `throttle` (offline only) measures nothing: it proves that the
//                      library's rate limiter is off, and fails when it is not
//   --reps <n>         repetitions of every mode
//   --slim             C# and Java: build a copy of the checkout with only coinbase in it
//                      instead of all exchanges (minutes and gigabytes less)
//   --no-build         use the harness binaries of the previous run
//   --build-only       build and stop
//
// Every option also has an environment variable, and the harnesses have more: README.md.

import { execFileSync, spawn } from 'child_process';
import { createHash } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseArgs } from 'util';

const __dirname = path.dirname (fileURLToPath (import.meta.url));
const env = process.env;

const { 'values': args } = parseArgs ({ 'options': {
    'offline': { 'type': 'boolean', 'default': env.BENCH_OFFLINE === '1' },
    'checkout': { 'type': 'string', 'default': env.BENCH_CHECKOUT || path.join (__dirname, '..', '..') },
    'out': { 'type': 'string', 'default': env.BENCH_OUT || path.join (__dirname, '.build', 'results.json') },
    'langs': { 'type': 'string', 'default': env.BENCH_LANGS || 'js,python,php,go,csharp,java,rust' },
    'modes': { 'type': 'string', 'default': env.BENCH_MODES || 'rest,ws,load' },
    'reps': { 'type': 'string' },
    'slim': { 'type': 'boolean', 'default': env.BENCH_SLIM === '1' },
    'no-build': { 'type': 'boolean', 'default': false },
    'build-only': { 'type': 'boolean', 'default': false },
} });

const CHECKOUT = path.resolve (args.checkout);
const OUT = path.resolve (args.out);
const LANGS = args.langs.split (',');
const MODES = args.modes.split (',');
const REPS = {
    'rest': parseInt (args.reps || env.REPS_REST || '3'),
    'ws': parseInt (args.reps || env.REPS_WS || '2'),
    'wsmax': parseInt (args.reps || env.REPS_WS || '2'),
    'load': parseInt (args.reps || env.REPS_LOAD || '3'),
    'throttle': 1,
};
// The throttle check sends requests back to back to a server without network delay. With the
// limiter on they are 102 ms apart on average: coinbase allows a request every 34 ms and
// product_book counts as 3.
const THROTTLE_ENV = { 'BENCH_SLEEP_MS': '0', 'BENCH_REST_WARMUP': '30', 'BENCH_REST_ITERS': '60' };
const THROTTLED_MS = 102;
const RTT_MS = parseFloat (env.BENCH_RTT_MS || '50');
const TIMEOUT_MS = 1000 * parseInt (env.BENCH_TIMEOUT || '600');

const BUILD = path.join (__dirname, '.build');
// one directory per measured checkout, so two versions can be built side by side
const TARGET = path.join (BUILD, path.basename (CHECKOUT) + '-' + createHash ('sha1').update (CHECKOUT).digest ('hex').slice (0, 8));

const git = (...params) => {
    try {
        return execFileSync ('git', [ '-C', CHECKOUT, ...params ], { 'encoding': 'utf8', 'stdio': [ 'ignore', 'pipe', 'ignore' ] }).trim ();
    } catch (e) {
        return '';
    }
};
const COMMIT = (git ('rev-parse', '--short=10', 'HEAD') || 'unknown') + (git ('status', '--porcelain', '--untracked-files=no') ? '-dirty' : '');

function exec (cmd, params, options = {}) {
    process.stderr.write (`$ ${cmd} ${params.join (' ')}\n`);
    execFileSync (cmd, params, { 'stdio': [ 'ignore', 2, 2 ], ...options, 'env': { ...env, ...(options.env || {}) } });
}

// A copy of the C# or Java library that holds coinbase and no other exchange. Both look
// exchanges up by name at run time, so the rest of the library compiles without them.
function slimCheckout (lang) {
    const copy = path.join (TARGET, 'slim-' + COMMIT);
    const isCoinbase = (file) => path.basename (file).toLowerCase ().replace (/(api)?\.(cs|java)$/, '') === 'coinbase';
    const generated = (lang === 'csharp')
        ? /^cs\/ccxt\/(api|exchanges)(\/|$)/
        : /^java\/lib\/src\/main\/java\/io\/github\/ccxt\/(api|exchanges)(\/|$)/;
    const root = (lang === 'csharp') ? 'cs/ccxt' : 'java';
    fs.cpSync (path.join (CHECKOUT, root), path.join (copy, root), {
        'recursive': true,
        'filter': (source) => {
            const file = path.relative (CHECKOUT, source).split (path.sep).join ('/');
            if (/(^|\/)(bin|obj|build|\.gradle)$/.test (file)) {
                return false;
            }
            return !generated.test (file) || fs.statSync (source).isDirectory () || isCoinbase (file);
        },
    });
    if (lang === 'csharp') {
        fs.copyFileSync (path.join (CHECKOUT, 'README.md'), path.join (copy, 'README.md')); // packed by ccxt.csproj
        // one `public class Id : id { ... }` line per exchange
        for (const name of [ 'base/Exchange.Wrappers.cs', 'base/Exchange.PredictionAliases.cs', 'ws/Exchange.WsAliases.cs' ]) {
            const file = path.join (copy, root, name);
            if (fs.existsSync (file)) {
                const lines = fs.readFileSync (file, 'utf8').split ('\n');
                fs.writeFileSync (file, lines.filter ((line) => !/^\s*public (partial )?class/.test (line) || /class\s+coinbase\b/i.test (line)).join ('\n'));
            }
        }
    }
    return copy;
}

const libraryCheckout = (lang) => (args.slim ? slimCheckout (lang) : CHECKOUT);

const builders = {
    // The manifests in go/ and rust/ point at this checkout with relative paths. A copy with
    // absolute paths makes them build any checkout, with the dependency versions it locks.
    'go': () => {
        const modfile = path.join (TARGET, 'go.mod');
        fs.writeFileSync (modfile, fs.readFileSync (path.join (__dirname, 'go', 'go.mod'), 'utf8').replace ('../../../go/v4', path.join (CHECKOUT, 'go', 'v4')));
        const sums = [ path.join (__dirname, 'go', 'go.sum'), path.join (CHECKOUT, 'go', 'v4', 'go.sum') ];
        fs.writeFileSync (path.join (TARGET, 'go.sum'), sums.map ((file) => fs.readFileSync (file, 'utf8')).join (''));
        exec ('go', [ 'build', '-C', path.join (__dirname, 'go'), '-mod=mod', '-modfile=' + modfile, '-o', path.join (TARGET, 'gobench'), '.' ]);
    },
    'rust': () => {
        const crate = path.join (TARGET, 'rust');
        fs.mkdirSync (path.join (crate, 'src'), { 'recursive': true });
        const manifest = fs.readFileSync (path.join (__dirname, 'rust', 'Cargo.toml'), 'utf8');
        fs.writeFileSync (path.join (crate, 'Cargo.toml'), manifest.replaceAll ('../../../rust', path.join (CHECKOUT, 'rust')));
        fs.copyFileSync (path.join (__dirname, 'rust', 'src', 'main.rs'), path.join (crate, 'src', 'main.rs'));
        if (fs.existsSync (path.join (CHECKOUT, 'rust', 'Cargo.lock'))) {
            fs.copyFileSync (path.join (CHECKOUT, 'rust', 'Cargo.lock'), path.join (crate, 'Cargo.lock'));
        }
        const version = fs.readFileSync (path.join (CHECKOUT, 'rust', 'ccxt', 'Cargo.toml'), 'utf8').match (/^version = "(.+)"/m)[1];
        const rustc = execFileSync ('rustc', [ '--version' ], { 'encoding': 'utf8' }).split (' ').slice (0, 2).join (' ');
        exec ('cargo', [ 'build', '--release', '--manifest-path', path.join (crate, 'Cargo.toml') ], { 'env': { 'BENCH_CCXT_VERSION': version, 'BENCH_RUSTC': rustc } });
    },
    'csharp': () => {
        exec ('dotnet', [ 'build', path.join (__dirname, 'cs', 'bench.csproj'), '-c', 'Release', '-v', 'quiet', '-nologo', '-clp:ErrorsOnly',
            '-p:CcxtCheckout=' + libraryCheckout ('csharp'), '--artifacts-path', path.join (TARGET, 'cs') ]);
    },
    'java': () => {
        exec (env.BENCH_GRADLE || 'gradle', [ '-p', path.join (__dirname, 'java'), '--project-cache-dir', path.join (TARGET, 'gradle'), '--console=plain', '-q', 'installDist' ], {
            'env': { 'BENCH_CHECKOUT': libraryCheckout ('java'), 'BENCH_JAVA_BUILD_DIR': path.join (TARGET, 'java') },
        });
    },
};

function command (lang, mode) {
    switch (lang) {
    case 'js': return [ 'node', path.join (__dirname, 'bench.mjs'), mode ];
    // 'pythonorjson' is the same script with BENCH_ORJSON=1 (see runOnce)
    case 'python':
    case 'pythonorjson': return [ env.BENCH_PY || 'python3', path.join (__dirname, 'bench.py'), mode ];
    case 'php': return [ env.BENCH_PHP || 'php', path.join (__dirname, 'bench.php'), mode ];
    case 'go': return [ env.BENCH_GO || path.join (TARGET, 'gobench'), mode ];
    case 'csharp': return [ 'dotnet', 'exec', env.BENCH_CS || path.join (TARGET, 'cs', 'bin', 'bench', 'release', 'ccxtbench.dll'), mode ];
    case 'java': return [ 'java', '-cp', path.join (TARGET, 'java', 'install', 'ccxt-benchmark', 'lib', '*'), 'bench.Main', mode ];
    case 'rust': return [ env.BENCH_RUST || path.join (TARGET, 'rust', 'target', 'release', 'ccxtbench'), mode ];
    default: throw new Error ('unknown lang ' + lang);
    }
}

let offline = undefined; // { server, streamOptions, clientEnv }

// what the offline server serves in this mode
function streamFor (mode) {
    const updates = parseInt ((mode === 'wsmax') ? (env.BENCH_WSMAX_UPDATES || '2000') : (env.BENCH_WS_UPDATES || '200'));
    const rate = (mode === 'wsmax') ? 0 : parseFloat (env.BENCH_WS_RATE || '20');
    return offline.streamOptions (env, updates - 1, rate);
}

function childEnv (lang, mode) {
    const result = { ...env, 'BENCH_CHECKOUT': CHECKOUT };
    if (lang === 'pythonorjson') {
        result['BENCH_ORJSON'] = '1';
    }
    if (!args.offline) {
        // a real exchange sets the pace of these, and a pause follows every REST call
        result['BENCH_REST_WARMUP'] = env.BENCH_REST_WARMUP || '300';
        result['BENCH_WS_WARMUP_UPDATES'] = env.BENCH_WS_WARMUP_UPDATES || '300';
    }
    if (mode === 'throttle') {
        Object.assign (result, THROTTLE_ENV);
    }
    if (offline !== undefined && mode !== 'load') {
        const options = streamFor (mode);
        offline.server.setRttMs ((mode === 'throttle') ? 0 : RTT_MS);
        Object.assign (result, offline.clientEnv (offline.server, offline.server.wsUrl (options)));
        result['BENCH_WS_UPDATES'] = String (options.updates + 1);
        if (lang === 'java') {
            result['JAVA_TOOL_OPTIONS'] = `-Djavax.net.ssl.trustStore=${offline.trustStore} -Djavax.net.ssl.trustStoreType=PKCS12 -Djavax.net.ssl.trustStorePassword=changeit`;
        }
    }
    return result;
}

function runOnce (lang, mode) {
    const [ cmd, ...params ] = command (lang, { 'wsmax': 'ws', 'throttle': 'rest' }[mode] ?? mode);
    return new Promise ((resolve, reject) => {
        const child = spawn (cmd, params, { 'env': childEnv (lang, mode), 'timeout': TIMEOUT_MS, 'killSignal': 'SIGKILL' });
        let out = '';
        let err = '';
        child.stdout.on ('data', (d) => { out += d.toString (); });
        child.stderr.on ('data', (d) => { err += d.toString (); });
        child.on ('close', (code, signal) => {
            const line = out.split ('\n').find ((l) => l.startsWith ('##RESULT##'));
            if (!line) {
                reject (new Error (`${lang}/${mode}: no result (exit ${code ?? signal}). output tail: ${(out + err).slice (-3000)}`));
                return;
            }
            const result = JSON.parse (line.slice (10));
            if (offline !== undefined && mode !== 'load') {
                const expected = offline.server.expected ((mode === 'throttle') ? 'rest' : mode, streamFor (mode));
                if (result['bookDigest'] !== expected.digest || result['bookLevels'] !== expected.levels) {
                    reject (new Error (`${lang}/${mode}: wrong order book ${result['bookDigest']} (${result['bookLevels']} levels), expected ${expected.digest} (${expected.levels} levels)`));
                    return;
                }
            }
            if (mode !== 'load' && result['enableRateLimit'] !== false) {
                reject (new Error (`${lang}/${mode}: the rate limiter is on, avg ${result['latencyMs']?.avg} ms per call`));
                return;
            }
            if (mode === 'throttle' && result['latencyMs'].avg >= THROTTLED_MS / 2) {
                reject (new Error (`${lang}/${mode}: ${result['latencyMs'].avg} ms per back-to-back call without network delay, a throttled call takes ${THROTTLED_MS} ms`));
                return;
            }
            resolve ({ ...result, 'mode': mode, 'commit': COMMIT, 'cpu': os.cpus ()[0].model, 'offline': offline !== undefined });
        });
        child.on ('error', reject);
    });
}

function median (nums) {
    const s = [ ...nums ].sort ((a, b) => a - b);
    const n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

// aggregate an array of result objects -> one object with median of every numeric leaf;
// lists (raw samples) are pooled
function aggregate (runs) {
    const base = runs[0];
    const out = {};
    for (const k of Object.keys (base)) {
        const v = base[k];
        if (typeof v === 'number') {
            out[k] = +median (runs.map ((r) => r[k])).toFixed (3);
        } else if (Array.isArray (v)) {
            out[k] = runs.flatMap ((r) => r[k]);
        } else if (v && typeof v === 'object') {
            out[k] = {};
            for (const sk of Object.keys (v)) {
                out[k][sk] = +median (runs.map ((r) => r[k][sk])).toFixed (3);
            }
        } else {
            out[k] = v;
        }
    }
    out['reps'] = runs.length;
    return out;
}

async function startOffline () {
    const module = await import ('./offline/server.mjs');
    const tlsDir = path.join (BUILD, 'tls');
    const server = await module.startOfflineServer ({
        'rttMs': RTT_MS,
        'restLevels': parseInt (env.BENCH_REST_LEVELS || '1000'),
        'tlsDir': tlsDir,
    });
    offline = { server, 'streamOptions': module.streamOptions, 'clientEnv': module.clientEnv };
    if (LANGS.includes ('java')) {
        // the certificate authority is new in every run, and so is its java trust store
        offline.trustStore = path.join (tlsDir, `trust-${process.pid}.p12`);
        execFileSync ('keytool', [ '-importcert', '-noprompt', '-storetype', 'PKCS12', '-storepass', 'changeit', '-alias', 'ccxt-benchmark',
            '-file', server.caFile, '-keystore', offline.trustStore ], { 'stdio': [ 'ignore', 'ignore', 'pipe' ] });
    }
}

async function main () {
    for (const mode of MODES) {
        if (REPS[mode] === undefined) {
            throw new Error ('unknown mode ' + mode);
        }
        if ([ 'wsmax', 'throttle' ].includes (mode) && !args.offline) {
            throw new Error (`the ${mode} mode needs --offline`);
        }
    }
    LANGS.forEach ((lang) => command (lang, 'rest')); // fail on a typo before building
    fs.mkdirSync (TARGET, { 'recursive': true });
    process.stderr.write (`measuring ${CHECKOUT} (${COMMIT})\n`);
    const broken = new Set ();
    if (!args['no-build']) {
        for (const lang of LANGS.filter ((l) => builders[l] !== undefined)) {
            try {
                builders[lang] ();
            } catch (e) {
                process.stderr.write (`  BUILD FAILED: ${lang}: ${e.message}\n`);
                broken.add (lang);
            }
        }
    }
    let failures = broken.size;
    if (args['build-only']) {
        process.exit (failures ? 1 : 0);
    }
    if (args.offline) {
        await startOffline ();
    }
    const version = JSON.parse (fs.readFileSync (path.join (CHECKOUT, 'package.json'), 'utf8')).version;
    const results = {};
    for (const mode of MODES) {
        const runs = {};
        for (let i = 0; i < REPS[mode]; i++) {
            for (const lang of LANGS.filter ((l) => !broken.has (l))) {
                process.stderr.write (`running ${lang} ${mode} (${i + 1}/${REPS[mode]})...\n`);
                try {
                    const result = await runOnce (lang, mode);
                    if (result['ccxt'] !== version) {
                        process.stderr.write (`  WARNING: ${lang} measured ccxt ${result['ccxt']}, the checkout is ${version}: its build output may be out of date\n`);
                    }
                    (runs[lang] ??= []).push (result);
                } catch (e) {
                    process.stderr.write (`  FAILED: ${e.message}\n`);
                    failures += 1;
                }
            }
        }
        for (const lang of Object.keys (runs)) {
            results[`${lang}:${mode}`] = aggregate (runs[lang]);
        }
    }
    if (offline !== undefined) {
        offline.server.close ();
    }
    // merge into any existing results so a scoped run (e.g. --modes load) does
    // not clobber the other modes' numbers
    let existing = {};
    if (fs.existsSync (OUT)) {
        existing = JSON.parse (fs.readFileSync (OUT, 'utf8'));
    }
    fs.writeFileSync (OUT, JSON.stringify ({ ...existing, ...results }, null, 2) + '\n');
    process.stderr.write (`\nwrote ${OUT}\n\n`);
    printTables (results);
    process.exit (failures ? 1 : 0);
}

function printTables (results) {
    const table = (mode, title, columns) => {
        const rows = LANGS.map ((lang) => results[`${lang}:${mode}`]).filter ((r) => r !== undefined);
        if (rows.length === 0) {
            return;
        }
        console.log (`### ${title}\n`);
        console.log ('| Language | ' + columns.map ((c) => c[0]).join (' | ') + ' |');
        console.log ('|---'.repeat (columns.length + 1) + '|');
        for (const r of rows) {
            console.log (`| ${r.language} | ` + columns.map ((c) => c[1] (r)).join (' | ') + ' |');
        }
        console.log ('');
    };
    const settling = [ 'Warm-up (CPU per item, first → last tenth)', (r) => `${r.warmup.count} (${r.warmup.cpuFirstMs} → ${r.warmup.cpuLastMs} ms)` ];
    table ('throttle', 'Rate limiter check — back-to-back fetchOrderBook without network delay', [
        [ 'Rate limiter', (r) => (r.enableRateLimit ? 'on' : 'off') ],
        [ 'Average per call', (r) => `${r.latencyMs.avg} ms` ],
        [ 'Average if throttled', () => `${THROTTLED_MS} ms` ],
    ]);
    table ('load', 'Load — offline order-book parsing (compute-bound, median of reps)', [
        [ 'Throughput (ops/s)', (r) => r.opsPerSec ],
        [ 'CPU per op (µs)', (r) => r.cpuPerOpUs ],
        [ 'Peak RSS (MB)', (r) => r.peakRssMb ],
        [ 'Memory per book (KB)', (r) => r.perBookKb ],
        settling,
    ]);
    table ('rest', 'REST — fetchOrderBook (median of reps)', [
        [ 'Latency p50', (r) => `${r.latencyMs.p50} ms` ],
        [ 'Latency p95', (r) => `${r.latencyMs.p95} ms` ],
        [ 'CPU/call', (r) => `${(r.cpuUserSec / r.iterations * 1000).toFixed (1)} ms` ],
        [ 'Peak RSS', (r) => `${r.peakRssMb} MB` ],
        [ 'Cold loadMarkets', (r) => `${r.loadMarketsMs} ms` ],
        [ 'Cold first call', (r) => `${r.coldCallMs} ms` ],
        settling,
    ]);
    const ws = [
        [ 'Snapshot, warm (ms)', (r) => r.snapshotMs ],
        [ 'Snapshot, first of the process (ms)', (r) => r.coldSnapshotMs ],
        [ 'Steady gap p50', (r) => `${r.gapMs.p50} ms` ],
        [ 'Updates/s', (r) => r.updatesPerSec ],
        [ 'CPU/update', (r) => `${r.cpuPerUpdateMs.toFixed (2)} ms` ],
        [ 'Peak RSS', (r) => `${r.peakRssMb} MB` ],
        [ 'Peak RSS after the first snapshot', (r) => `${r.coldPeakRssMb} MB` ],
        [ 'Warm-up snapshots', (r) => r.warmupSnapshots ],
        settling,
    ];
    table ('ws', 'WebSocket — watchOrderBook (median of reps)', ws);
    table ('wsmax', 'WebSocket — watchOrderBook, updates as fast as the client takes them (median of reps)', ws);
}

await main ();
