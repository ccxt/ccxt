// Offline coinbase for the benchmark: the REST endpoints and the level2 websocket channel
// the harness needs, served over TLS on 127.0.0.1 from deterministic data (data.mjs).
//
//   client --TLS--> delay proxy --> REST server      (BENCH_RTT_MS per round trip)
//   client --TLS--> websocket server                 (no added delay)
//
// The delay proxy forwards the encrypted bytes and holds each chunk for half a round trip
// per direction. The first bytes of a connection wait one more round trip, the one the tcp
// handshake would have taken. So a new connection costs its handshakes and a reused one
// does not, as on a real network. (Bandwidth and tcp slow start are not modelled.)
//
// run.mjs starts this by itself. To run one harness by hand:
//
//   node examples/benchmarks/offline/server.mjs &     # prints `export ...` lines, use them
//   node examples/benchmarks/bench.mjs ws
//
// Websocket url: wss://127.0.0.1:<port>/?levels=<per side>&changes=<per update>
//     &warmup=<n>&warmupRate=<updates/s>&updates=<n>&rate=<updates/s>
// A rate of 0 sends as fast as the client reads. A client gets the snapshot when it
// subscribes. Its next request for the server time (fetchTime) starts the warm-up updates,
// 250 ms after the answer, and the one after that starts the measured updates. The server
// serves one benchmark client: a new websocket connection ends the previous one.

import { execFileSync } from 'child_process';
import fs from 'fs';
import https from 'https';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { WebSocketServer } from 'ws';
import { WS_T0, SYMBOL_ID, level2Stream, restBodies } from './data.mjs';

const HOST = '127.0.0.1';
const START_DELAY_MS = 250;
const IDLE_MS = 50;
const HIGH_WATER_BYTES = 1 << 20;

// a throwaway certificate authority and a server certificate signed by it, so that the
// clients validate the connection exactly as they do in production
function certificates (dir) {
    fs.mkdirSync (dir, { 'recursive': true });
    const file = (name) => path.join (dir, name);
    const openssl = (...args) => execFileSync ('openssl', args, { 'stdio': [ 'ignore', 'ignore', 'pipe' ] });
    fs.writeFileSync (file ('ca.cnf'), [
        '[req]', 'distinguished_name=dn', 'x509_extensions=ext', 'prompt=no',
        '[dn]', 'CN=ccxt benchmark offline CA',
        '[ext]', 'basicConstraints=critical,CA:TRUE', 'keyUsage=critical,keyCertSign,cRLSign',
        'subjectKeyIdentifier=hash', '',
    ].join ('\n'));
    fs.writeFileSync (file ('server.ext'), [
        'basicConstraints=critical,CA:FALSE', 'keyUsage=critical,digitalSignature', 'extendedKeyUsage=serverAuth',
        'subjectKeyIdentifier=hash', 'authorityKeyIdentifier=keyid', 'subjectAltName=IP:127.0.0.1,DNS:localhost', '',
    ].join ('\n'));
    const key = [ '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes' ];
    openssl ('req', '-x509', ...key, '-config', file ('ca.cnf'), '-days', '30', '-keyout', file ('ca.key'), '-out', file ('ca.pem'));
    openssl ('req', ...key, '-config', file ('ca.cnf'), '-subj', '/CN=localhost', '-keyout', file ('server.key'), '-out', file ('server.csr'));
    openssl ('x509', '-req', '-in', file ('server.csr'), '-CA', file ('ca.pem'), '-CAkey', file ('ca.key'), '-CAcreateserial', '-days', '30', '-extfile', file ('server.ext'), '-out', file ('server.pem'));
    fs.unlinkSync (file ('ca.key')); // nothing else is ever signed with it
    return { 'caFile': file ('ca.pem'), 'key': fs.readFileSync (file ('server.key')), 'cert': fs.readFileSync (file ('server.pem')) };
}

function listen (server) {
    return new Promise ((resolve, reject) => {
        server.on ('error', reject);
        server.listen (0, HOST, () => resolve (server.address ().port));
    });
}

function delayedPipe (from, to, roundTrips, firstRoundTrips, getRttMs) {
    const queue = [];
    let timer = undefined;
    let first = true;
    const flush = () => {
        timer = undefined;
        while (queue.length && queue[0].due <= performance.now ()) {
            const item = queue.shift ();
            if (item.chunk === undefined) {
                to.end ();
            } else if (!to.destroyed) {
                to.write (item.chunk);
            }
        }
        schedule ();
    };
    const schedule = () => {
        if (queue.length && timer === undefined) {
            timer = setTimeout (flush, Math.max (0, queue[0].due - performance.now ()));
        }
    };
    const push = (chunk) => {
        let due = performance.now () + (first ? firstRoundTrips : roundTrips) * getRttMs ();
        if (queue.length) {
            due = Math.max (due, queue[queue.length - 1].due); // keep the order
        }
        first = false;
        queue.push ({ chunk, due });
        schedule ();
    };
    from.on ('data', push);
    from.on ('end', () => push (undefined));
}

function delayProxy (targetPort, getRttMs, stats) {
    return net.createServer ({ 'allowHalfOpen': true, 'noDelay': true }, (client) => {
        stats.connections += 1;
        const upstream = net.connect ({ 'port': targetPort, 'host': HOST, 'allowHalfOpen': true, 'noDelay': true });
        delayedPipe (client, upstream, 0.5, 1.5, getRttMs);
        delayedPipe (upstream, client, 0.5, 0.5, getRttMs);
        const close = () => { client.destroy (); upstream.destroy (); };
        client.on ('error', close);
        upstream.on ('error', close);
        client.on ('close', () => upstream.destroy ());
        upstream.on ('close', () => client.destroy ());
    });
}

function restServer (tls, bodies, onMarkets, onTime, stats) {
    const variants = new Map ();
    const variant = (body, gzip) => {
        if (!variants.has (body)) {
            variants.set (body, [ Buffer.from (body), zlib.gzipSync (body) ]);
        }
        return variants.get (body)[gzip ? 1 : 0];
    };
    const server = https.createServer (tls, (req, res) => {
        stats.requests += 1;
        const url = new URL (req.url, 'https://' + HOST);
        const reply = (status, body) => {
            const gzip = (req.headers['accept-encoding'] || '').includes ('gzip');
            const bytes = variant (body, gzip);
            const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': bytes.length };
            if (gzip) {
                headers['Content-Encoding'] = 'gzip';
            }
            res.writeHead (status, headers);
            res.end (bytes);
        };
        const routes = {
            '/api/v3/brokerage/market/products': () => {
                onMarkets ();
                return (url.searchParams.get ('product_type') === 'FUTURE') ? bodies.futures : bodies.spot;
            },
            '/api/v3/brokerage/market/product_book': () => ((url.searchParams.get ('product_id') === SYMBOL_ID) ? bodies.book.body : undefined),
            '/v2/currencies': () => bodies.fiat,
            '/v2/currencies/crypto': () => bodies.crypto,
            '/v2/exchange-rates': () => bodies.rates,
            '/v2/time': () => {
                onTime ();
                return JSON.stringify ({ 'data': { 'iso': new Date (WS_T0).toISOString (), 'epoch': WS_T0 / 1000 } });
            },
        };
        const route = routes[url.pathname];
        const body = (req.method === 'GET' && route !== undefined) ? route () : undefined;
        if (body === undefined) {
            process.stderr.write (`offline server: no answer for ${req.method} ${req.url}\n`);
            reply (404, JSON.stringify ({ 'error': 'NOT_FOUND', 'message': 'not served offline: ' + req.url }));
            return;
        }
        reply (200, body);
    });
    server.keepAliveTimeout = 120000;
    return server;
}

// sends the updates `from` + 1 to `to` to one subscriber; returns a function that stops it
function streamTo (ws, stream, from, to, rate) {
    let next = from;
    let timer = undefined;
    const started = performance.now ();
    const idle = () => {
        const message = stream.idle (to);
        timer = setInterval (() => ws.send (message), IDLE_MS);
    };
    const paced = () => {
        while (next < to && performance.now () - started >= (next - from) * 1000 / rate) {
            ws.send (stream.messages[next++]);
        }
        if (next === to) {
            idle ();
        } else {
            timer = setTimeout (paced, started + (next - from) * 1000 / rate - performance.now ());
        }
    };
    const flood = () => {
        // `bufferedAmount` only grows when the client reads slower than we write
        while (next < to && ws.bufferedAmount < HIGH_WATER_BYTES) {
            ws.send (stream.messages[next++]);
        }
        if (next === to) {
            idle ();
        } else {
            timer = setTimeout (flood, 1);
        }
    };
    const stop = () => { clearTimeout (timer); clearInterval (timer); };
    ws.on ('close', stop);
    if (rate > 0) {
        paced ();
    } else {
        flood ();
    }
    return stop;
}

export async function startOfflineServer ({ rttMs = 50, restLevels = 1000, tlsDir }) {
    const { caFile, key, cert } = certificates (tlsDir);
    const tls = { key, cert };
    const bodies = restBodies (restLevels);
    const stats = { 'connections': 0, 'requests': 0 };
    let delayed = true; // the network delay is on, except in the warm-up calls of rest
    let subscriber = undefined; // the client that has the snapshot, and its remaining parts
    const onTime = () => {
        const current = subscriber;
        if (current === undefined) {
            delayed = !delayed; // the REST harnesses enclose their warm-up calls in two fetchTime
            return;
        }
        if (current.parts.length === 0) {
            return;
        }
        const part = current.parts.shift ();
        current.stop ();
        setTimeout (() => { current.stop = streamTo (current.ws, current.stream, ...part); }, START_DELAY_MS + rttMs);
    };
    const rest = restServer (tls, bodies, () => { delayed = true; }, onTime, stats);
    const proxy = delayProxy (await listen (rest), () => (delayed ? rttMs : 0), stats);
    const restUrl = `https://${HOST}:${await listen (proxy)}`;

    const streams = new Map ();
    const stream = ({ levels, warmup, updates, changes }) => {
        const id = [ levels, warmup + updates, changes ].join (':');
        if (!streams.has (id)) {
            streams.set (id, level2Stream ({ levels, 'updates': warmup + updates, changes }));
        }
        return streams.get (id);
    };
    const wsHttp = https.createServer (tls);
    const wss = new WebSocketServer ({ 'server': wsHttp, 'perMessageDeflate': false });
    wss.on ('connection', (ws, req) => {
        wss.clients.forEach ((other) => { if (other !== ws) { other.terminate (); } });
        const query = new URL (req.url, 'https://' + HOST).searchParams;
        const number = (name) => Number (query.get (name));
        ws.on ('error', () => ws.terminate ());
        ws.on ('message', (data) => {
            const message = JSON.parse (data.toString ());
            if (message['type'] !== 'subscribe' || message['channel'] !== 'level2') {
                return;
            }
            const [ warmup, updates ] = [ number ('warmup'), number ('updates') ];
            const level2 = stream ({ 'levels': number ('levels'), warmup, updates, 'changes': number ('changes') });
            ws.send (JSON.stringify ({ 'channel': 'subscriptions', 'client_id': '', 'timestamp': new Date (WS_T0).toISOString (), 'sequence_num': 0, 'events': [ { 'subscriptions': { 'level2': [ SYMBOL_ID ] } } ] }));
            ws.send (level2.snapshot);
            const parts = [ [ 0, warmup, number ('warmupRate') ], [ warmup, warmup + updates, number ('rate') ] ];
            subscriber = { ws, 'stream': level2, 'parts': parts.filter ((part) => part[1] > part[0]), 'stop': () => {} };
            ws.on ('close', () => { if (subscriber?.ws === ws) { subscriber = undefined; } });
        });
    });
    const wsPort = await listen (wsHttp);
    return {
        'caFile': caFile,
        'restUrl': restUrl,
        'stats': stats,
        'setRttMs': (value) => { rttMs = value; }, // of the network delay
        'wsUrl': (options) => {
            stream (options); // built here, not while a client waits for it
            return `wss://${HOST}:${wsPort}/?` + new URLSearchParams (options).toString ();
        },
        'expected': (mode, options) => ((mode === 'rest') ? bodies.book : stream (options)),
        'close': () => {
            wss.clients.forEach ((ws) => ws.terminate ());
            for (const server of [ wsHttp, proxy, rest ]) {
                server.close ();
            }
            rest.closeAllConnections ();
        },
    };
}

// `updates` counts the measured l2 updates, they come after the snapshot and the warm-up ones
export function streamOptions (env, updates, rate) {
    return {
        'levels': parseInt (env.BENCH_WS_LEVELS || '22750'),
        'changes': parseInt (env.BENCH_WS_CHANGES || '20'),
        'warmup': parseInt (env.BENCH_WS_WARMUP_UPDATES || '2000'),
        'warmupRate': parseFloat (env.BENCH_WS_WARMUP_RATE || '200'),
        'updates': updates,
        'rate': rate,
    };
}

// the environment that points a harness, and the runtime under it, at the offline server
export function clientEnv (server, wsUrl) {
    return {
        'BENCH_REST_URL': server.restUrl,
        'BENCH_WS_URL': wsUrl,
        'BENCH_WS_T0': String (WS_T0),
        'BENCH_CA_FILE': server.caFile,
        'NODE_EXTRA_CA_CERTS': server.caFile, // Node
        'SSL_CERT_FILE': server.caFile,       // Go, .NET, PHP
        'NO_PROXY': '127.0.0.1',
        'no_proxy': '127.0.0.1',
    };
}

if (process.argv[1] === fileURLToPath (import.meta.url)) {
    const env = process.env;
    const updates = parseInt (env.BENCH_WS_UPDATES || '200') - 1;
    const server = await startOfflineServer ({
        'rttMs': parseFloat (env.BENCH_RTT_MS || '50'),
        'restLevels': parseInt (env.BENCH_REST_LEVELS || '1000'),
        'tlsDir': path.join (path.dirname (fileURLToPath (import.meta.url)), '..', '.build', 'tls'),
    });
    const options = streamOptions (env, updates, parseFloat (env.BENCH_WS_RATE || '20'));
    for (const [ key, value ] of Object.entries (clientEnv (server, server.wsUrl (options)))) {
        console.log (`export ${key}='${value}'`);
    }
    console.log (`# Java: keytool -importcert -noprompt -storepass changeit -alias ccxt -file ${server.caFile} -keystore bench.p12,`);
    console.log ('#       then -Djavax.net.ssl.trustStore=bench.p12 -Djavax.net.ssl.trustStorePassword=changeit');
    console.log (`# expected book digest: rest ${server.expected ('rest').digest}, ws ${server.expected ('ws', options).digest}`);
}
