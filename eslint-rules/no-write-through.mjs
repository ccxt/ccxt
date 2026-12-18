// no-write-through: rejects write and membership shapes that the generators print as
// AddElementToObject / addElementToObject / add_element_to_object and InOp helper calls.
//
// Reported:
//   1. nested element writes  a[b][c] = v  (and deeper, any assignment operator, ++/--)
//   2. element writes  x[k] = v  where x is not a local declared `Dict` or a declared list
//   3. `k in x` where x is not a local declared `Dict`
//   4. `delete x[k]`
//
// Ratchet: findings are counted per file and reported only when a file has MORE findings
// than its entry in baseline/no-write-through.json (missing entry = 0). Option
// `{ ratchet: false }` reports every finding (used by the tests).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname (fileURLToPath (import.meta.url));
const repoRoot = path.resolve (here, '..');
const baselineFile = path.join (here, 'baseline', 'no-write-through.json');

let baselineCache = undefined;
function loadBaseline () {
    if (baselineCache === undefined) {
        try {
            baselineCache = JSON.parse (fs.readFileSync (baselineFile, 'utf8'));
        } catch {
            baselineCache = {};
        }
    }
    return baselineCache;
}

const DICT_NAMES = new Set ([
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
const LIST_NAMES = new Set ([ 'List', 'NullableList', 'Strings', 'Array', 'IndexType', 'ReadonlyArray' ]);
// Typed Exchange / Client maps lowered natively across Go, Java, C# and Rust by Typed IR
const THIS_TYPED_MAP_FIELDS = new Set ([
    'options', 'urls', 'exceptions', 'fees', 'userAgents', 'has', 'api', 'timeframes',
    'precision', 'requiredCredentials', 'headers', 'commonCurrencies', 'features',
    'httpExceptions', 'networkAliases', 'markets', 'markets_by_id', 'currencies', 'currencies_by_id',
    'orderbooks', 'ohlcvs', 'trades', 'tickers', 'balance', 'bidsasks', 'positionsByType', 'fundingRates', 'clients',
    'outcomes', 'outcomes_by_id', 'events', 'events_by_slug',
]);
const CLIENT_TYPED_MAP_FIELDS = new Set ([ 'subscriptions', 'futures', 'rejections' ]);
const DICT_RETURNING_CALLS = new Set ([
    'safeDict', 'safeDict2', 'safeDictN', 'extend', 'deepExtend', 'omit', 'indexBy', 'groupBy',
    'safeMarketStructure', 'depositWithdrawFee', 'orderBook', 'indexedOrderBook', 'countedOrderBook',
    'safeOrder', 'safeTrade', 'safeBalance', 'safeTicker', 'safePosition', 'safeMarket', 'safeCurrency',
    'market', 'currency', 'outcome', 'safeOutcome', 'safeFundingRate', 'safeTransaction', 'safeTransfer', 'safeLedgerEntry',
]);

function unwrapType (typeNode) {
    if (!typeNode) {
        return undefined;
    }
    if (typeNode.type === 'TSTypeAnnotation') {
        return unwrapType (typeNode.typeAnnotation);
    }
    if (typeNode.type === 'TSUnionType') {
        const nonNull = typeNode.types.filter ((x) => x.type !== 'TSUndefinedKeyword' && x.type !== 'TSNullKeyword');
        return nonNull.length === 1 ? unwrapType (nonNull[0]) : typeNode;
    }
    return typeNode;
}

function typeName (typeNode) {
    const t = unwrapType (typeNode);
    if (t && t.type === 'TSTypeReference' && t.typeName.type === 'Identifier') {
        return t.typeName.name;
    }
    return undefined;
}

function isDictType (typeNode) {
    const t = unwrapType (typeNode);
    if (!t) {
        return false;
    }
    if (t.type === 'TSTypeLiteral') {
        return true;
    }
    return DICT_NAMES.has (typeName (t));
}

function isListType (typeNode) {
    const t = unwrapType (typeNode);
    if (!t) {
        return false;
    }
    if (t.type === 'TSArrayType' || t.type === 'TSTupleType') {
        return true;
    }
    return LIST_NAMES.has (typeName (t));
}

function isThisTypedMap (node, propFilter = THIS_TYPED_MAP_FIELDS) {
    return node && node.type === 'MemberExpression' && !node.computed
        && node.object.type === 'ThisExpression' && node.property.type === 'Identifier'
        && propFilter.has (node.property.name);
}

function isClientTypedMap (node) {
    return node && node.type === 'MemberExpression' && !node.computed
        && node.object.type === 'Identifier' && node.object.name === 'client'
        && node.property.type === 'Identifier' && CLIENT_TYPED_MAP_FIELDS.has (node.property.name);
}

function isThisOhlcvsSymbol (node) {
    return node && node.type === 'MemberExpression' && node.computed
        && isThisTypedMap (node.object, new Set ([ 'ohlcvs' ]));
}

function isTypedBaseMap (node) {
    return isThisTypedMap (node) || isClientTypedMap (node) || isThisOhlcvsSymbol (node);
}

function sameClassMethodReturnType (node, methodName, awaited) {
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
            return rt;
        }
    }
    return undefined;
}

function isSingularDictParser (m) {
    return /^parse[A-Z]\w*$/.test (m) && !m.endsWith ('s')
        && !/^parse(Number|ToInt|ToNumeric|Json|Date|Timeframe|Precision)/.test (m)
        && !/(Status|Type|Side|Mode|TimeInForce|SubType|TriggerDirection|AccountType|Network|CurrencyCode|Symbol)$/.test (m);
}

function inferredInitKind (expr, awaited = false) {
    expr = unwrap (expr);
    if (!expr) {
        return undefined;
    }
    if (expr.type === 'AwaitExpression') {
        return inferredInitKind (expr.argument, true);
    }
    if (expr.type === 'MemberExpression' && expr.computed) {
        if (isThisTypedMap (expr.object, new Set ([ 'orderbooks', 'ohlcvs' ]))) {
            return 'dict';
        }
    }
    if (expr.type === 'CallExpression' && expr.callee.type === 'MemberExpression' && !expr.callee.computed && expr.callee.property.type === 'Identifier') {
        const recv = expr.callee.object;
        const m = expr.callee.property.name;
        if (recv.type === 'ThisExpression' || recv.type === 'Super') {
            if (DICT_RETURNING_CALLS.has (m) || isSingularDictParser (m)) {
                return 'dict';
            }
            if (recv.type === 'ThisExpression') {
                const rt = sameClassMethodReturnType (expr, m, awaited);
                if (isDictType (rt)) {
                    return 'dict';
                }
                if (isListType (rt)) {
                    return 'list';
                }
            }
        }
    }
    return undefined;
}

function inferredDestructuredKind (arrayPattern, index, initExpr) {
    initExpr = unwrap (initExpr);
    if (!initExpr) {
        return undefined;
    }
    let awaited = false;
    if (initExpr.type === 'AwaitExpression') {
        awaited = true;
        initExpr = unwrap (initExpr.argument);
    }
    if (!initExpr || initExpr.type !== 'CallExpression' || initExpr.callee.type !== 'MemberExpression' || initExpr.callee.computed || initExpr.callee.property.type !== 'Identifier') {
        return undefined;
    }
    if (initExpr.callee.object.type !== 'ThisExpression') {
        return undefined;
    }
    const m = initExpr.callee.property.name;
    if (/^handle[A-Z]\w*AndParams\d*$|^handleParam\w+$|^handlePostOnly$/.test (m) && index === 1) {
        return 'dict';
    }
    if (m === 'handleUntilOption' && (index === 0 || index === 1)) {
        return 'dict';
    }
    const rt = sameClassMethodReturnType (initExpr, m, awaited);
    const u = unwrapType (rt);
    if (u && u.type === 'TSTupleType' && index < u.elementTypes.length) {
        const el = u.elementTypes[index];
        if (isDictType (el)) {
            return 'dict';
        }
        if (isListType (el)) {
            return 'list';
        }
    }
    return undefined;
}

// type annotation written at the declaration of a local variable or parameter, or inferred typed kind
function declaredKind (context, identifier) {
    const sourceCode = context.sourceCode || context.getSourceCode ();
    let scope = sourceCode.getScope ? sourceCode.getScope (identifier) : context.getScope ();
    while (scope) {
        const variable = scope.set.get (identifier.name);
        if (variable) {
            for (const def of variable.defs) {
                const id = def.name;
                if (def.type === 'Variable' && def.node.id === id) {
                    if (id.typeAnnotation) {
                        const t = id.typeAnnotation.typeAnnotation;
                        if (isDictType (t)) {
                            return 'dict';
                        }
                        if (isListType (t)) {
                            return 'list';
                        }
                    }
                    const k = inferredInitKind (def.node.init);
                    if (k) {
                        return k;
                    }
                }
                if (def.type === 'Variable' && def.node.id && def.node.id.type === 'ArrayPattern') {
                    const idx = def.node.id.elements.indexOf (id);
                    if (idx >= 0) {
                        const k = inferredDestructuredKind (def.node.id, idx, def.node.init);
                        if (k) {
                            return k;
                        }
                    }
                }
                if (def.type === 'Parameter') {
                    // `params: Dict = {}` parses as AssignmentPattern whose left is the identifier
                    let t = undefined;
                    if (id.typeAnnotation) {
                        t = id.typeAnnotation.typeAnnotation;
                    } else if (id.parent && id.parent.type === 'AssignmentPattern' && id.parent.left.typeAnnotation) {
                        t = id.parent.left.typeAnnotation.typeAnnotation;
                    }
                    if (isDictType (t)) {
                        return 'dict';
                    }
                    if (isListType (t)) {
                        return 'list';
                    }
                }
            }
            return undefined;
        }
        scope = scope.upper;
    }
    return undefined;
}

function isDeclaredDict (context, node) {
    if (isTypedBaseMap (node)) {
        return true;
    }
    return node.type === 'Identifier' && declaredKind (context, node) === 'dict';
}

function isDeclaredDictOrList (context, node) {
    if (isTypedBaseMap (node)) {
        return true;
    }
    if (node.type !== 'Identifier') {
        return false;
    }
    const k = declaredKind (context, node);
    return k === 'dict' || k === 'list';
}

function unwrap (node) {
    while (node && (node.type === 'TSNonNullExpression' || node.type === 'TSAsExpression' || node.type === 'ChainExpression')) {
        node = node.expression;
    }
    return node;
}

export default {
    meta: {
        type: 'problem',
        docs: {
            description: 'Disallow nested element writes, element writes and `in` on undeclared values, and `delete` (they print AddElementToObject / InOp helpers)',
        },
        schema: [
            {
                type: 'object',
                properties: { ratchet: { type: 'boolean' } },
                additionalProperties: false,
            },
        ],
        messages: {
            nested: 'Nested write-through `a[b][c] = v`: build the inner dict in a local `const inner: Dict = ...`, set `inner[c] = v`, then store `a[b] = inner`.',
            untypedWrite: 'Element write on `{{name}}`, which is not a local declared `Dict` or list: copy into a local `const x: Dict = ...` (or `const rows: Dict[] = []`) and write to that.',
            untypedIn: '`in` on `{{name}}`, which is not a local declared `Dict`: read it with a base reader (`this.safeString (x, key)`) and test `!== undefined`, or declare the local `: Dict`.',
            deleteOp: '`delete x[k]`: build a new `Dict` without the key, or use `this.omit (x, k)`.',
            overBaseline: '{{detail}} ({{count}} findings in this file, baseline {{baseline}}).',
        },
    },
    create (context) {
        const options = context.options[0] || {};
        const ratchet = options.ratchet !== undefined
            ? options.ratchet !== false
            : process.env.CCXT_SAFE_NO_BASELINE !== '1';
        const sourceCode = context.sourceCode || context.getSourceCode ();
        const findings = [];

        function add (node, messageId, data = {}) {
            findings.push ({ node, messageId, data });
        }

        function checkTarget (target) {
            target = unwrap (target);
            if (!target || target.type !== 'MemberExpression' || !target.computed) {
                return;
            }
            const object = unwrap (target.object);
            if (object.type === 'MemberExpression' && object.computed) {
                if (isThisOhlcvsSymbol (object)) {
                    return;
                }
                add (target, 'nested');
                return;
            }
            if (!isDeclaredDictOrList (context, object)) {
                add (target, 'untypedWrite', { name: sourceCode.getText (object) });
            }
        }

        return {
            AssignmentExpression (node) {
                checkTarget (node.left);
            },
            UpdateExpression (node) {
                checkTarget (node.argument);
            },
            BinaryExpression (node) {
                if (node.operator !== 'in') {
                    return;
                }
                const right = unwrap (node.right);
                if (!isDeclaredDict (context, right)) {
                    add (node, 'untypedIn', { name: sourceCode.getText (right) });
                }
            },
            UnaryExpression (node) {
                if (node.operator === 'delete') {
                    const arg = unwrap (node.argument);
                    if (arg && arg.type === 'MemberExpression' && arg.computed && isTypedBaseMap (unwrap (arg.object))) {
                        return;
                    }
                    add (node, 'deleteOp');
                }
            },
            'Program:exit' () {
                if (!ratchet) {
                    for (const f of findings) {
                        context.report (f);
                    }
                    return;
                }
                const file = path.relative (repoRoot, context.filename || context.getFilename ()).split (path.sep).join ('/');
                const baseline = loadBaseline ()[file] || 0;
                if (findings.length <= baseline) {
                    return;
                }
                for (const f of findings) {
                    const detail = Object.entries (f.data).reduce ((s, [ k, v ]) => s.split ('{{' + k + '}}').join (v), MESSAGES[f.messageId]);
                    context.report ({ node: f.node, messageId: 'overBaseline', data: { detail, count: String (findings.length), baseline: String (baseline) } });
                }
            },
        };
    },
};

const MESSAGES = {
    nested: 'Nested write-through `a[b][c] = v`: build the inner dict in a local `const inner: Dict = ...`, set `inner[c] = v`, then store `a[b] = inner`',
    untypedWrite: 'Element write on `{{name}}`, which is not a local declared `Dict` or list: copy into a local `const x: Dict = ...` (or `const rows: Dict[] = []`) and write to that',
    untypedIn: '`in` on `{{name}}`, which is not a local declared `Dict`: read it with a base reader (`this.safeString (x, key)`) and test `!== undefined`, or declare the local `: Dict`',
    deleteOp: '`delete x[k]`: build a new `Dict` without the key, or use `this.omit (x, k)`',
};
