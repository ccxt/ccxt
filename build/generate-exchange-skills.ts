// Generates the reference half of the exchange-specific AI skills
// (.claude/skills/ccxt-<exchange>/SKILL.md) from the TypeScript sources, so the capability
// tables, order features and exchange-specific params cannot drift from ts/src.
//
// Each skill has two parts:
//   - hand-written notes above the BEGIN marker (credentials, symbols, testnet, gotchas)
//   - a generated block between the markers, rewritten by this script
//
// Usage:
//   npm run generate-exchange-skills            rewrite the generated block of every skill
//   npm run check-exchange-skills               exit 1 if a generated block is out of date
//   tsx build/generate-exchange-skills.ts okx   only the listed exchanges
// To add an exchange: add its id to EXCHANGES, run the generator (it scaffolds the file),
// then write the notes above the marker.
import * as fs from 'fs';
import * as path from 'path';
import ccxt from '../ts/ccxt.js';

const ROOT = path.join (path.dirname (new URL (import.meta.url).pathname), '..');
const EXCHANGES = [ 'binance', 'bybit', 'okx', 'kucoin', 'bitget', 'hyperliquid', 'gate' ];
const BEGIN = '<!-- BEGIN GENERATED REFERENCE: do not edit below this line, run `npm run generate-exchange-skills` -->';
const END = '<!-- END GENERATED REFERENCE -->';
const DOCS = 'https://docs.ccxt.com/docs/exchanges';

// methods whose exchange-specific params are worth listing in full
const PARAM_METHODS = [
    'fetchTicker', 'fetchTickers', 'fetchOrderBook', 'fetchTrades', 'fetchOHLCV', 'fetchFundingRate', 'fetchFundingRates', 'fetchFundingRateHistory',
    'fetchBalance', 'createOrder', 'createOrders', 'createMarketBuyOrderWithCost', 'editOrder', 'cancelOrder', 'cancelAllOrders',
    'fetchOrder', 'fetchOpenOrders', 'fetchClosedOrders', 'fetchCanceledOrders', 'fetchCanceledAndClosedOrders', 'fetchOrders', 'fetchMyTrades',
    'fetchPositions', 'fetchPosition', 'setLeverage', 'setMarginMode', 'setPositionMode', 'transfer', 'withdraw', 'fetchDeposits', 'fetchWithdrawals',
    'watchTicker', 'watchTickers', 'watchOrderBook', 'watchTrades', 'watchOHLCV', 'watchBalance', 'watchOrders', 'watchMyTrades', 'watchPositions',
];
// commonly used unified methods: reported when an exchange does not support them
const CORE_METHODS = [
    'fetchTickers', 'fetchOHLCV', 'fetchOrder', 'fetchOrders', 'fetchOpenOrders', 'fetchClosedOrders', 'fetchCanceledOrders', 'fetchMyTrades',
    'createOrders', 'editOrder', 'cancelAllOrders', 'createMarketBuyOrderWithCost', 'fetchPosition', 'fetchPositions', 'setLeverage', 'setMarginMode',
    'setPositionMode', 'fetchFundingRate', 'fetchFundingRates', 'fetchFundingRateHistory', 'fetchFundingHistory', 'fetchOpenInterest',
    'fetchDeposits', 'fetchWithdrawals', 'fetchLedger', 'transfer', 'fetchTradingFee', 'fetchTradingFees', 'fetchDepositAddress',
    'watchTickers', 'watchOHLCV', 'watchOrderBookForSymbols', 'watchTradesForSymbols', 'watchPositions', 'watchMyTrades',
];
// `has` keys that are capability flags, not methods
const NOT_METHODS = new Set ([ 'CORS', 'spot', 'margin', 'swap', 'future', 'option', 'publicAPI', 'privateAPI', 'sandbox', 'ws', 'index' ]);
const GROUPS: [ string, RegExp ][] = [
    [ 'WebSocket (CCXT Pro)', /^(watch|unWatch)|Ws$/ ],
    [ 'Orders and trades', /^(create|edit|cancel)\w*Orders?\w*$|^fetch\w*Orders?$|^fetch(My|Order)Trades$|^fetchOrder\w*$/ ],
    [ 'Derivatives', /Funding|Position|Leverage|MarginMode|OpenInterest|Liquidation|LongShort|Option|Greeks|Settlement|Volatility|MarkPrice|MarkOHLCV|IndexOHLCV|PremiumIndex|ADL|^(add|reduce|set)Margin$|Underlying/ ],
    [ 'Margin and borrowing', /Borrow|[rR]epay|Isolated|CrossMargin|MarginAdjustment/ ],
    [ 'Account and funds', /Deposit|[wW]ithdraw|[tT]ransfer|Ledger|Balance|Account|TradingFee|Convert|Transaction|TransactionFee|signIn/ ],
    [ 'Market data', /^fetch/ ],
];

function code (names: string[]): string {
    return names.map ((n) => '`' + n + '`').join (', ');
}

function yesNo (value: any): string {
    if (value === true) {
        return 'yes';
    }
    if (value === false || value === undefined || value === null) {
        return 'no';
    }
    if (typeof value === 'object') {
        const on = Object.keys (value).filter ((k) => value[k] === true);
        if (on.length) {
            return on.join (', ');
        }
        const nested = Object.keys (value).filter ((k) => value[k] !== false && value[k] !== undefined && value[k] !== null);
        return nested.length ? 'yes' : 'no';
    }
    return String (value);
}

function capitalize (s: string): string {
    return s.charAt (0).toUpperCase () + s.slice (1);
}

// ---- JSDoc: exchange-specific params and upstream doc links per method --------------------------
interface MethodDoc { params: string[], see: string[] }
function parseJsdoc (file: string, id: string): Map<string, MethodDoc> {
    const out = new Map<string, MethodDoc> ();
    if (!fs.existsSync (file)) {
        return out;
    }
    const source = fs.readFileSync (file, 'utf8');
    for (const block of source.matchAll (/\/\*\*([\s\S]*?)\*\//g)) {
        const body = block[1];
        const name = body.match (new RegExp ('@name ' + id + '#(\\w+)'));
        if (!name || /@ignore/.test (body)) {
            continue;
        }
        const doc: MethodDoc = out.get (name[1]) ?? { 'params': [], 'see': [] };
        for (const line of body.split ('\n')) {
            const param = line.match (/@param\s+\{([^}]+)\}\s+\[?params\.([\w.]+)\]?\s*(.*)$/);
            if (param) {
                const description = param[3].trim ().replace (/\s+/g, ' ');
                doc.params.push ('- `' + param[2] + '` (' + param[1].replace (/\|undefined/g, '') + ')' + (description ? ': ' + description : ''));
            }
            const see = line.match (/@see\s+(https?:\/\/\S+)/);
            if (see) {
                doc.see.push (see[1]);
            }
        }
        out.set (name[1], doc);
    }
    return out;
}

// ---- order features -----------------------------------------------------------------------------
// one column per market type the exchange has; columns with identical features are merged
function featureColumns (features: any, has: Record<string, any>): [ string, any ][] {
    const columns: [ string, any ][] = [];
    const add = (label: string, value: any) => {
        const same = columns.find (([ , other ]) => JSON.stringify (other) === JSON.stringify (value));
        if (same) {
            same[0] += ', ' + label;
        } else {
            columns.push ([ label, value ]);
        }
    };
    if (features?.spot && has['spot']) {
        add ('spot', features.spot);
    }
    for (const type of [ 'swap', 'future' ]) {
        for (const subType of [ 'linear', 'inverse' ]) {
            const value = features?.[type]?.[subType];
            if (value && has[type]) {
                add (subType + ' ' + type, value);
            }
        }
    }
    return columns;
}

function featureTable (features: any, has: Record<string, any>): string[] {
    const columns = featureColumns (features, has);
    if (!columns.length) {
        return [ 'No `features` block is declared for this exchange.' ];
    }
    const rows: [ string, (f: any) => string ][] = [
        [ 'trigger orders (`triggerPrice`)', (f) => yesNo (f.createOrder?.triggerPrice) ],
        [ '`stopLossPrice` / `takeProfitPrice`', (f) => yesNo (f.createOrder?.stopLossPrice) + ' / ' + yesNo (f.createOrder?.takeProfitPrice) ],
        [ 'attached `stopLoss` / `takeProfit`', (f) => yesNo (f.createOrder?.attachedStopLossTakeProfit) ],
        [ '`timeInForce`', (f) => yesNo (f.createOrder?.timeInForce) ],
        [ 'trailing orders', (f) => yesNo (f.createOrder?.trailing) ],
        [ 'hedged mode (`hedged`)', (f) => yesNo (f.createOrder?.hedged) ],
        [ '`marginMode` on the order', (f) => yesNo (f.createOrder?.marginMode) ],
        [ 'self-trade prevention', (f) => yesNo (f.createOrder?.selfTradePrevention) ],
        [ 'iceberg', (f) => yesNo (f.createOrder?.iceberg ?? f.createOrder?.icebergAmount) ],
        [ 'market buy by cost', (f) => yesNo (f.createOrder?.marketBuyByCost) ],
        [ 'market buy needs a price', (f) => yesNo (f.createOrder?.marketBuyRequiresPrice) ],
        [ 'batch orders, max per call', (f) => (f.createOrders ? String (f.createOrders.max ?? 'yes') : 'no') ],
        [ '`fetchOHLCV` max candles', (f) => String (f.fetchOHLCV?.limit ?? '-') ],
        [ '`fetchMyTrades` max rows', (f) => String (f.fetchMyTrades?.limit ?? '-') ],
        [ '`fetchOpenOrders` max rows', (f) => String (f.fetchOpenOrders?.limit ?? '-') ],
        [ '`fetchClosedOrders` max rows', (f) => String (f.fetchClosedOrders?.limit ?? '-') ],
    ];
    const lines = [
        '| | ' + columns.map (([ label ]) => label).join (' | ') + ' |',
        '|---|' + columns.map (() => '---').join ('|') + '|',
    ];
    for (const [ label, read ] of rows) {
        lines.push ('| ' + label + ' | ' + columns.map (([ , f ]) => read (f)).join (' | ') + ' |');
    }
    return lines;
}

// ---- one exchange -------------------------------------------------------------------------------
function reference (id: string): string {
    const exchange = new (ccxt as any).pro[id] ();
    const has = exchange.has as Record<string, any>;
    const methods = Object.keys (has).filter ((k) => !NOT_METHODS.has (k)).sort ();
    const supported = methods.filter ((k) => has[k] === true);
    const emulated = methods.filter ((k) => has[k] === 'emulated');
    const docs = new Map<string, MethodDoc> ([
        ...parseJsdoc (path.join (ROOT, 'ts/src', id + '.ts'), id),
        ...parseJsdoc (path.join (ROOT, 'ts/src/pro', id + '.ts'), id),
    ]);
    const credentials = Object.keys (exchange.requiredCredentials).filter ((k) => exchange.requiredCredentials[k]);
    const marketTypes = [ 'spot', 'margin', 'swap', 'future', 'option' ].filter ((t) => has[t] === true);
    const restSource = fs.readFileSync (path.join (ROOT, 'ts/src', id + '.ts'), 'utf8');
    const ownDemo = /override enableDemoTrading \(/.test (restSource);
    const upstream = ([] as string[]).concat (exchange.urls['doc'] ?? []);
    const out: string[] = [];
    out.push (BEGIN, '');
    out.push ('## Reference', '');
    out.push ('Generated from `ts/src/' + id + '.ts` and `ts/src/pro/' + id + '.ts`. Check `exchange.has[\'<method>\']` at runtime when in doubt: it is the same data.', '');
    out.push ('### At a glance', '');
    out.push ('| | |', '|---|---|');
    out.push ('| Exchange id | `' + id + '` |');
    out.push ('| Constructors | JS/TS `new ccxt.' + id + '()`, Python `ccxt.' + id + '()`, PHP `new \\ccxt\\' + id + '()`, Go `ccxt.New' + capitalize (id) + '(config)`, Java `new ' + capitalize (id) + '()` |');
    out.push ('| WebSocket class | `ccxt.pro.' + id + '` (Go: `ccxtpro.New' + capitalize (id) + '`) |');
    out.push ('| Credentials | ' + code (credentials) + ' |');
    out.push ('| Market types | ' + marketTypes.join (', ') + ' |');
    out.push ('| `options.defaultType` | ' + (exchange.options['defaultType'] ? '`' + exchange.options['defaultType'] + '`' : 'not set') + (exchange.options['defaultSubType'] ? ' (`defaultSubType`: `' + exchange.options['defaultSubType'] + '`)' : '') + ' |');
    // the `features` block is the declared source of truth; `urls.test` can exist with no value
    const sandbox = [ exchange.features?.spot, exchange.features?.swap?.linear, exchange.features?.swap?.inverse ].some ((f) => f?.sandbox === true);
    out.push ('| Sandbox via `setSandboxMode(true)` | ' + (sandbox ? 'yes' : 'no (`features.<type>.sandbox` is false)') + ' |');
    // without `urls.demo` or an override, the base method sets `urls.api` to undefined instead of throwing
    out.push ('| Demo trading via `enableDemoTrading(true)` | ' + (ownDemo || exchange.urls['demo'] ? 'yes' : 'no (do not call it: it does not throw, it leaves the instance without API URLs)') + ' |');
    out.push ('| Built-in rate limit | one request per ' + exchange.rateLimit + ' ms, weighted per endpoint |');
    out.push ('| CCXT docs (Markdown) | [unified API](' + DOCS + '/' + id + '.md), [implicit API](' + DOCS + '/' + id + '/implicit-api.md) |');
    out.push ('| Exchange API docs | ' + upstream.join (', ') + ' |');
    out.push ('');
    out.push ('### Supported unified methods', '');
    out.push ('`has` is `true` for ' + supported.length + ' methods' + (emulated.length ? ' and `\'emulated\'` for ' + emulated.length : '') + '.', '');
    const remaining = new Set (supported);
    for (const [ label, pattern ] of GROUPS) {
        const group = [ ...remaining ].filter ((m) => pattern.test (m));
        group.forEach ((m) => remaining.delete (m));
        if (group.length) {
            out.push ('**' + label + ':** ' + code (group), '');
        }
    }
    if (remaining.size) {
        out.push ('**Other:** ' + code ([ ...remaining ]), '');
    }
    if (emulated.length) {
        out.push ('**Emulated** (built by CCXT from other endpoints, so it may cost extra requests or return less): ' + code (emulated), '');
    }
    const missing = CORE_METHODS.filter ((m) => has[m] !== true && has[m] !== 'emulated');
    if (missing.length) {
        out.push ('**Not supported** (common methods that throw `NotSupported` here): ' + code (missing), '');
    }
    if (exchange.timeframes) {
        out.push ('### Timeframes', '', code (Object.keys (exchange.timeframes)), '');
    }
    out.push ('### Order features', '');
    out.push ('From the `features` block; read `exchange.features` for the full structure. A column describes what the adapter accepts for that market type, not which markets are listed.', '');
    out.push (...featureTable (exchange.features, has), '');
    out.push ('### Exchange-specific params', '');
    out.push ('Keys accepted in the trailing `params` argument, as documented in the source. Methods without extra params are omitted.', '');
    for (const method of PARAM_METHODS) {
        const doc = docs.get (method);
        if (!doc || !doc.params.length || (has[method] !== true && has[method] !== 'emulated')) {
            continue;
        }
        out.push ('#### ' + method, '');
        out.push (...doc.params, '');
    }
    // ts/src/abstract/<id>.ts is emitted from the `api` block by `npm run emitAPI`
    const abstractSource = fs.readFileSync (path.join (ROOT, 'ts/src/abstract', id + '.ts'), 'utf8');
    const implicit = [ ...abstractSource.matchAll (/^\s{4}([a-z][A-Za-z0-9]*(?:Get|Post|Put|Delete|Patch)[A-Z0-9]\w*) \(/gm) ].map ((m) => m[1]).sort ();
    const examples = [
        implicit.find ((k) => /^public\w*Get/.test (k)) ?? implicit.find ((k) => /Get/.test (k)),
        implicit.find ((k) => /^private\w*Post/.test (k)) ?? implicit.find ((k) => /Post/.test (k)),
    ].filter ((k) => k) as string[];
    out.push ('### Implicit API', '');
    out.push ('Every raw endpoint is also a method named `<api><Verb><Path>` (' + implicit.length + ' here), for example ' + code (examples) + '. They take one `params` object and return the exchange\'s raw response. Use them only when no unified method covers the endpoint; the full list is in the [implicit API page](' + DOCS + '/' + id + '/implicit-api.md).', '');
    out.push (END);
    return out.join ('\n');
}

function scaffold (id: string, name: string): string {
    return [
        '---',
        'name: ccxt-' + id,
        'description: ' + name + ' through CCXT. Covers credentials, market types and symbols, testnet, supported unified methods, order features and exchange-specific params. Use when the user works with ' + name + ' through CCXT in any language.',
        '---',
        '',
        '# ' + name + ' with CCXT',
        '',
        'Write the hand-written notes here: connecting, symbols and market types, testnet, gotchas.',
        '',
        BEGIN,
        END,
        '',
    ].join ('\n');
}

const args = process.argv.slice (2);
const check = args.includes ('--check');
const selected = args.filter ((a) => !a.startsWith ('--'));
const ids = selected.length ? selected : EXCHANGES;
const stale: string[] = [];
for (const id of ids) {
    if (!EXCHANGES.includes (id)) {
        console.error (id + ' is not in EXCHANGES (build/generate-exchange-skills.ts)');
        process.exit (1);
    }
    const file = path.join (ROOT, '.claude/skills/ccxt-' + id, 'SKILL.md');
    let current = fs.existsSync (file) ? fs.readFileSync (file, 'utf8') : undefined;
    if (current === undefined) {
        if (check) {
            stale.push (id + ' (missing ' + path.relative (ROOT, file) + ')');
            continue;
        }
        current = scaffold (id, new (ccxt as any)[id] ().name);
        fs.mkdirSync (path.dirname (file), { 'recursive': true });
    }
    const begin = current.indexOf (BEGIN);
    const end = current.indexOf (END);
    if (begin === -1 || end === -1 || end < begin) {
        console.error (path.relative (ROOT, file) + ' has no generated-reference markers');
        process.exit (1);
    }
    const next = current.slice (0, begin) + reference (id) + current.slice (end + END.length);
    if (next !== current) {
        if (check) {
            stale.push (id);
        } else {
            fs.writeFileSync (file, next);
            console.log ('updated ' + path.relative (ROOT, file));
        }
    }
}
if (check) {
    if (stale.length) {
        console.error ('Exchange skills out of date: ' + stale.join (', ') + '. Run `npm run generate-exchange-skills`.');
        process.exit (1);
    }
    console.log ('Exchange skills OK (' + ids.length + ' files)');
}
// importing ccxt leaves throttler timers alive
process.exit (0);
