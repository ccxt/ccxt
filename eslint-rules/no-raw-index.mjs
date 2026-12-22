// no-raw-index: element reads `x['k']` / `x[i]` on values the generators cannot type.
//
// Go, Java, C# and Rust print a native index only when the receiver is a local (or parameter) whose type is
// known to be a dict or a list. Every other element read prints a GetValue / getValue / get_value helper.
//
// Safe (not reported):
//  - writes: `x[k] = v`, `delete x[k]`, `x[k]++` targets (only READS are checked);
//  - receiver is an identifier declared with a dict type (`Dict`, `Dictionary<T>`, `Record<..>`, `{ .. }`, `Market`,
//    `MarketInterface`, `Currency`, `CurrencyInterface`) or initialised from a dict shape (`{}`, `this.safeDict (..)`,
//    `this.extend (..)`, `this.indexBy (..)`, `x as Dict`); any key;
//  - receiver is an identifier declared with a list type (`List`, `T[]`, `Array<T>`) or initialised from a list shape
//    (`[]`, `this.safeList (..)`, `s.split (..)`, `Object.keys (..)`, `x as List`), and the index is either a numeric
//    literal or the counter of an enclosing `for (let i = 0; i < xs.length; i++)` over the same list
//    (also `i < n` where `const n = xs.length`);
//  - the operands of a native safeBool / safeList spelling (see _native-shape.mjs).
// Everything else is reported: untyped locals (`const response = await this.publicGet..`), `this.options['k']`,
// chained reads `a['b']['c']` (the outer read), calls `f ()[0]`, a list indexed by an unproven expression.
//
// Ratchet: findings are counted per file; a file reports only when it has MORE findings than its baseline
// (eslint-rules/baseline/no-raw-index.json, or the `baseline` option).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isNativeList, isNativeShapeRead } from './_native-shape.mjs';

const RULE_NAME = 'no-raw-index';
const here = path.dirname (fileURLToPath (import.meta.url));
let defaultBaseline;

function loadBaseline () {
    if (defaultBaseline === undefined) {
        try {
            defaultBaseline = JSON.parse (fs.readFileSync (path.join (here, 'baseline', RULE_NAME + '.json'), 'utf8'));
        } catch {
            defaultBaseline = {};
        }
    }
    return defaultBaseline;
}

const DICT_TYPES = new Set ([
    'Dict', 'NullableDict', 'Dictionary', 'Record', 'NestedDictionary', 'ExchangeOptions',
    'Market', 'MarketInterface', 'Currency', 'CurrencyInterface', 'Currencies',
    'WsOrderBook', 'IndexedOrderBook', 'CountedOrderBook', 'OrderBook', 'OrderBookL3', 'OrderBooks',
    'Balances', 'Balance', 'BalanceAccount', 'Account', 'PartialBalances',
    'Order', 'Trade', 'Ticker', 'Tickers', 'Position', 'Transaction', 'TransferEntry', 'LedgerEntry',
    'FundingRate', 'FundingRates', 'FundingRateHistory', 'FundingHistory',
    'DepositAddress', 'DepositAddresses', 'DepositWithdrawFee', 'DepositWithdrawFees',
    'Liquidation', 'Fee', 'FeeInterface', 'FeeString', 'FeeStringInterface', 'TradingFeeInterface', 'TradingFees',
    'Status', 'MarginModification', 'MarginMode', 'MarginModes', 'MarginLoan',
    'Leverage', 'Leverages', 'LeverageTier', 'LeverageTiers', 'OpenInterest', 'OpenInterests',
    'BorrowInterest', 'CrossBorrowRate', 'CrossBorrowRates', 'IsolatedBorrowRate', 'IsolatedBorrowRates',
    'Greeks', 'AllGreeks', 'Option', 'OptionChain', 'Conversion', 'LastPrice', 'LastPrices',
    'LongShortRatio', 'PositionModeInfo', 'OrderRequest', 'WithdrawalResponse',
    'PredictionEvent', 'PredictionMarket', 'PredictionOutcome', 'PredictionOutcomeHandle', 'PredictionOutcomeMarket',
    'PredictionOrder', 'PredictionTrade', 'PredictionPosition', 'PredictionTicker', 'PredictionTickers',
    'PredictionOrderBook', 'PredictionTradingFee', 'PredictionOpenInterest', 'PredictionSettlement', 'PredictionOrderRequest',
]);
const LIST_TYPES = new Set ([ 'List', 'NullableList', 'Array', 'Strings', 'ReadonlyArray' ]);
const DICT_CALLS = new Set ([
    'safeDict', 'safeDict2', 'safeDictN', 'extend', 'deepExtend', 'indexBy', 'groupBy', 'omit',
    'market', 'currency', 'safeMarket', 'safeCurrency', 'outcome', 'safeOutcome',
    'orderBook', 'indexedOrderBook', 'countedOrderBook', 'account',
    'safeMarketStructure', 'depositWithdrawFee', 'safeOrder', 'safeTrade', 'safeBalance',
    'safeTicker', 'safePosition', 'safeFundingRate', 'safeTransaction', 'safeTransfer', 'safeLedgerEntry',
]);
const LIST_CALLS = new Set ([ 'safeList', 'safeList2', 'safeListN', 'toArray', 'arrayConcat', 'sortBy', 'filterBy' ]);
// typed Exchange fields: Go/Java/C#/Rust declare them as typed dicts/SyncMaps/BookMaps/CacheShelves
const THIS_DICT_FIELDS = new Set ([
    'options', 'urls', 'exceptions', 'fees', 'userAgents', 'has', 'api', 'timeframes',
    'precision', 'requiredCredentials', 'headers', 'commonCurrencies', 'features',
    'httpExceptions', 'networkAliases', 'markets_by_id', 'currencies', 'currencies_by_id',
    'orderbooks', 'ohlcvs', 'trades', 'tickers', 'balance', 'bidsasks', 'positionsByType', 'fundingRates', 'clients',
    'outcomes', 'outcomes_by_id', 'events', 'events_by_slug',
]);
const CLIENT_DICT_FIELDS = new Set ([ 'subscriptions', 'futures', 'rejections' ]);
const THIS_LIST_FIELDS = new Set ([ 'symbols', 'ids', 'codes' ]);
const LIST_RETURNING = new Set ([ 'marketSymbols', 'marketIds', 'marketCodes', 'getListFromObjectValues' ]);
const SKIP_PATH = /(^|\/)(test|tests|abstract|static_dependencies)\//;

function kindOfType (t) {
    if (!t) {
        return undefined;
    }
    switch (t.type) {
        case 'TSTypeAnnotation': return kindOfType (t.typeAnnotation);
        case 'TSArrayType': case 'TSTupleType': return 'list';
        case 'TSTypeLiteral': return 'dict';
        case 'TSTypeReference': {
            const name = t.typeName.type === 'Identifier' ? t.typeName.name : undefined;
            if (DICT_TYPES.has (name)) {
                return 'dict';
            }
            if (LIST_TYPES.has (name)) {
                return 'list';
            }
            return undefined;
        }
        case 'TSUnionType': {
            // `Dict | undefined` keeps the dict kind; mixed containers do not
            const kinds = new Set (t.types.filter ((x) => x.type !== 'TSUndefinedKeyword' && x.type !== 'TSNullKeyword').map (kindOfType));
            return kinds.size === 1 ? [ ...kinds ][0] : undefined;
        }
        default: return undefined;
    }
}

function unwrapNode (n) {
    while (n && (n.type === 'TSAsExpression' || n.type === 'TSNonNullExpression' || n.type === 'ChainExpression')) {
        n = n.expression;
    }
    return n;
}

function isThisProp (n, name) {
    return n && n.type === 'MemberExpression' && !n.computed && n.object.type === 'ThisExpression' && n.property.type === 'Identifier' && n.property.name === name;
}

function isStringLit (n, value) {
    return n && n.type === 'Literal' && n.value === value;
}

function isClientProp (n) {
    return n && n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && n.object.name === 'client'
        && n.property.type === 'Identifier' && CLIENT_DICT_FIELDS.has (n.property.name);
}

// Go UrlsApiSectionStrings / C# urlsApiSections lower this.urls['api'][...] directly
function isUrlsApiChain (obj) {
    const inner = unwrapNode (obj);
    if (!inner || inner.type !== 'MemberExpression' || !inner.computed) {
        return false;
    }
    if (isThisProp (inner.object, 'urls') && isStringLit (inner.property, 'api')) {
        return true;
    }
    return isUrlsApiChain (inner.object);
}

function sameClassMethodReturnKind (node, methodName, awaited) {
    let p = node.parent;
    while (p && p.type !== 'ClassBody') {
        p = p.parent;
    }
    if (!p) {
        return undefined;
    }
    for (const member of p.body) {
        if (member.type === 'MethodDefinition' && !member.computed && member.key.type === 'Identifier' && member.key.name === methodName && member.value) {
            if (member.value.async && !awaited) {
                return undefined;
            }
            let rt = member.value.returnType;
            if (rt && rt.type === 'TSTypeAnnotation') {
                rt = rt.typeAnnotation;
            }
            if (awaited && rt && rt.type === 'TSTypeReference' && rt.typeName.type === 'Identifier' && rt.typeName.name === 'Promise' && rt.typeArguments && rt.typeArguments.params.length === 1) {
                rt = rt.typeArguments.params[0];
            }
            if (rt && rt.type === 'TSTupleType') {
                return 'tuple';
            }
            return kindOfType (rt);
        }
    }
    return undefined;
}

function kindOfInit (e, awaited = false) {
    if (!e) {
        return undefined;
    }
    switch (e.type) {
        case 'ObjectExpression': return 'dict';
        case 'ArrayExpression': return 'list';
        case 'ConditionalExpression': return isNativeList (e) ? 'list' : undefined;
        case 'TSAsExpression': case 'TSTypeAssertion': return kindOfType (e.typeAnnotation);
        case 'AwaitExpression': return kindOfInit (e.argument, true);
        case 'MemberExpression':
            if (!e.computed && e.object.type === 'ThisExpression' && THIS_LIST_FIELDS.has (e.property.name)) {
                return 'list';
            }
            if (e.computed && (isThisProp (e.object, 'orderbooks') || isThisProp (e.object, 'ohlcvs')
                || (isThisProp (e.object, 'urls') && isStringLit (e.property, 'api'))
                || (isThisProp (e.object, 'fees') && isStringLit (e.property, 'trading')))) {
                return 'dict';
            }
            return undefined;
        case 'CallExpression': {
            const c = e.callee;
            if (c.type !== 'MemberExpression' || c.computed || c.property.type !== 'Identifier') {
                return undefined;
            }
            const m = c.property.name;
            if (c.object.type === 'ThisExpression' || c.object.type === 'Super') {
                if (DICT_CALLS.has (m)) {
                    return 'dict';
                }
                // `const [ a, rest ] = this.handleOptionAndParams (..)` family: the ports destructure the tuple natively
                if (/^handle[A-Z]\w*AndParams\d*$|^handleParam\w+$|^handleUntilOption$/.test (m)) {
                    return 'tuple';
                }
                if (LIST_CALLS.has (m) || LIST_RETURNING.has (m)) {
                    return 'list';
                }
                // typed parsers: parseOrder/parseTradingFee return a structure, parseOrders/parseTrades a list
                if (/^parse[A-Z]\w*$/.test (m) && !/^parse(Number|ToInt|ToNumeric|Json|Date|Timeframe|Precision)/.test (m)) {
                    return m.endsWith ('s') ? 'list' : 'dict';
                }
                if (c.object.type === 'ThisExpression') {
                    return sameClassMethodReturnKind (e, m, awaited);
                }
                return undefined;
            }
            if (m === 'split') {
                return 'list';
            }
            if (c.object.type === 'Identifier' && c.object.name === 'Object' && (m === 'keys' || m === 'values')) {
                return 'list';
            }
            return undefined;
        }
        default: return undefined;
    }
}

function findVariable (scope, name) {
    for (let s = scope; s; s = s.upper) {
        const v = s.set.get (name);
        if (v) {
            return v;
        }
    }
    return undefined;
}

function declaredKind (variable) {
    if (!variable || variable.defs.length !== 1) {
        return undefined;
    }
    const def = variable.defs[0];
    if (def.type === 'Parameter') {
        // def.name is the identifier; its typeAnnotation covers `p: Dict` and `p: Dict = {}`
        return kindOfType (def.name.typeAnnotation);
    }
    if (def.type === 'Variable' && def.node.id === def.name) {
        const typed = kindOfType (def.name.typeAnnotation);
        if (typed) {
            return typed;
        }
        // `let market = undefined; if (..) { market = this.market (symbol); }`: every write must give the same kind
        const kinds = new Set ();
        const init = def.node.init;
        if (init && !isUndefined (init)) {
            kinds.add (kindOfInit (init));
        }
        for (const ref of variable.references) {
            if (ref.isWrite () && ref.writeExpr && ref.writeExpr !== init) {
                if (ref.identifier.parent.type !== 'AssignmentExpression' || ref.identifier.parent.operator !== '=') {
                    return undefined;
                }
                if (!isUndefined (ref.writeExpr)) {
                    kinds.add (kindOfInit (ref.writeExpr));
                }
            }
        }
        return kinds.size === 1 ? [ ...kinds ][0] : undefined;
    }
    return undefined;
}

function isUndefined (e) {
    return (e.type === 'Identifier' && e.name === 'undefined') || (e.type === 'Literal' && e.value === null);
}

// the counter of an enclosing `for (let i = 0; i < list.length; i++)` with list = receiverName
function isLoopBound (node, indexName, receiverName, scope) {
    for (let p = node.parent; p; p = p.parent) {
        if (p.type === 'ForStatement' && p.init && p.init.type === 'VariableDeclaration'
            && p.init.declarations.some ((d) => d.id.type === 'Identifier' && d.id.name === indexName)) {
            const t = p.test;
            if (!t || t.type !== 'BinaryExpression' || (t.operator !== '<' && t.operator !== '<=')
                || t.left.type !== 'Identifier' || t.left.name !== indexName) {
                return false;
            }
            return isLengthOf (t.right, receiverName, scope);
        }
        if (p.type === 'FunctionExpression' || p.type === 'FunctionDeclaration' || p.type === 'ArrowFunctionExpression') {
            return false;
        }
    }
    return false;
}

function isLengthOf (e, receiverName, scope) {
    if (e.type === 'MemberExpression' && !e.computed && e.property.name === 'length') {
        return e.object.type === 'Identifier' && e.object.name === receiverName;
    }
    if (e.type === 'Identifier') {
        const v = findVariable (scope, e.name);
        if (v && v.defs.length === 1 && v.defs[0].type === 'Variable' && v.defs[0].parent.kind === 'const') {
            const init = v.defs[0].node.init;
            return !!init && isLengthOf (init, receiverName, scope);
        }
    }
    return false;
}

function isWriteTarget (node) {
    const p = node.parent;
    if (p.type === 'AssignmentExpression' && p.left === node && p.operator === '=') {
        return true;
    }
    if (p.type === 'UnaryExpression' && p.operator === 'delete') {
        return true;
    }
    // destructuring targets `[ a[k], b ] = ..`
    return p.type === 'ArrayPattern' || (p.type === 'Property' && p.parent.type === 'ObjectPattern' && p.value === node);
}

export default {
    'meta': {
        'type': 'problem',
        'docs': {
            'description': 'disallow element reads x[k] on values not declared as a dict or list (prints GetValue/getValue/get_value)',
        },
        'schema': [
            {
                'type': 'object',
                'properties': {
                    'baseline': { 'type': 'object' },
                },
                'additionalProperties': false,
            },
        ],
        'messages': {
            'dict': 'raw read {{text}}: read with this.safeString / safeInteger / safeDict / safeList (receiver, key) or declare the receiver `: Dict` ({{count}} findings, baseline {{base}}).',
            'list': 'raw read {{text}}: index a declared list only inside `for (let i = 0; i < xs.length; i++)` or read it with this.safeDict / safeString (xs, i) ({{count}} findings, baseline {{base}}).',
        },
    },
    create (context) {
        const filename = (context.filename || context.getFilename ()).split (path.sep).join ('/');
        const relative = path.relative (context.cwd || process.cwd (), filename).split (path.sep).join ('/');
        if (SKIP_PATH.test (relative)) {
            return {};
        }
        const options = context.options[0] || {};
        const baseline = options.baseline !== undefined
            ? options.baseline
            : (process.env.CCXT_SAFE_NO_BASELINE === '1' ? {} : loadBaseline ());
        const source = context.sourceCode || context.getSourceCode ();
        const findings = [];
        return {
            'MemberExpression' (node) {
                if (!node.computed || isWriteTarget (node) || isNativeShapeRead (node)) {
                    return;
                }
                const obj = node.object;
                if (obj.type === 'MemberExpression' && !obj.computed && obj.object.type === 'ThisExpression') {
                    if (THIS_DICT_FIELDS.has (obj.property.name)) {
                        return;
                    }
                    if (THIS_LIST_FIELDS.has (obj.property.name) && node.property.type === 'Literal') {
                        return;
                    }
                }
                if (isClientProp (obj)) {
                    return;
                }
                // 2-level typed WS tables lowered natively by Typed IR (CacheShelf / UrlsApiSectionStrings / ExceptionsWs)
                if (obj.type === 'MemberExpression' && obj.computed && isThisProp (obj.object, 'ohlcvs')) {
                    return;
                }
                if (isUrlsApiChain (obj)) {
                    return;
                }
                if (obj.type === 'MemberExpression' && obj.computed && isThisProp (obj.object, 'exceptions') && isStringLit (obj.property, 'ws')) {
                    return;
                }
                if (obj.type === 'MemberExpression' && obj.computed && isThisProp (obj.object, 'fees') && isStringLit (obj.property, 'trading')) {
                    return;
                }
                // `this.handleUntilOption (..)[0]`: typed tuple readers are destructured natively
                if (obj.type === 'CallExpression' && obj.callee.type === 'MemberExpression' && obj.callee.object.type === 'ThisExpression'
                    && !obj.callee.computed && /^handle[A-Z]/.test (obj.callee.property.name)
                    && node.property.type === 'Literal' && typeof node.property.value === 'number') {
                    return;
                }
                if (obj.type === 'Identifier') {
                    const scope = source.getScope ? source.getScope (node) : context.getScope ();
                    const kind = declaredKind (findVariable (scope, obj.name));
                    if (kind === 'dict') {
                        return;
                    }
                    if (kind === 'tuple' && node.property.type === 'Literal' && typeof node.property.value === 'number') {
                        return;
                    }
                    if (kind === 'list') {
                        const idx = node.property;
                        if (idx.type === 'Literal' && typeof idx.value === 'number') {
                            return;
                        }
                        if (idx.type === 'Identifier' && isLoopBound (node, idx.name, obj.name, scope)) {
                            return;
                        }
                        findings.push ({ node, 'messageId': 'list' });
                        return;
                    }
                }
                findings.push ({ node, 'messageId': 'dict' });
            },
            'Program:exit' () {
                const base = baseline[relative] || 0;
                if (findings.length <= base) {
                    return;
                }
                for (const f of findings) {
                    let text = source.getText (f.node);
                    if (text.length > 60) {
                        text = text.slice (0, 57) + '...';
                    }
                    context.report ({ 'node': f.node, 'messageId': f.messageId, 'data': { text, 'count': String (findings.length), 'base': String (base) } });
                }
            },
        };
    },
};
