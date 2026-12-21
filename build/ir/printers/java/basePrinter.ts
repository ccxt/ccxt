import type { IRClass, IRExpr, IRMethod, IRModule, IRStmt } from '../../types.js';
import { SURFACE_ONLY } from '../../../javaTypedCore.js';
import { JavaPrintContext, type JavaMethodSpec } from './context.js';
import { coerceExpr, exprJavaType, printExpr } from './expr.js';
import { definitelyExits, printStmtList } from './stmt.js';
import { BASE_FIELD_TYPES, BASE_METHOD_RETURNS, BASE_OVERRIDE_SIGS } from './types.js';

const MAP = 'Map<String, Object>';
const LIST = 'List<Object>';

// Dynamic slots in the public Java ABI also accept non-TS callers and polymorphic payloads.
const dynamicSlots = new Map<string, number[]>();
function dynamic(positions: number[], ...names: string[]): void {
    for (const name of names) dynamicSlots.set(name, positions);
}
dynamic([0],
    'arraysConcat', 'urlEncoderForProxyUrl', 'featureValue', 'featureValueByType', 'safeLedgerEntry',
    'safeMarketStructure', 'safeBalance', 'parseOrders', 'safeTicker', 'marketIds', 'marketsForSymbols',
    'marketCodes', 'selectNetworkKeyFromNetworks', 'safeNumber2', 'parsePositions', 'parseADLRanks',
    'parseAccounts', 'parseTransactions', 'parseTransfers', 'symbol', 'getListFromArrayIndex',
    'fetchPartialBalance', 'commonCurrencyCode', 'parsePrecision', 'implodeHostname',
    'filterBySymbolSinceLimit', 'filterByCurrencySinceLimit', 'filterBySymbolsSinceLimit',
    'parseLastPricesList', 'parseTickersList', 'parseBorrowInterests', 'parseIsolatedBorrowRates',
    'parseFundingRateHistories', 'safeSymbol', 'parseFundingRates', 'parseLongShortRatioHistory',
    'convertTypeToAccount', 'depositWithdrawFee', 'parseIncomes', 'getMarketFromSymbols', 'parseWsOHLCVs',
    'handleMaxEntriesPerRequestAndParams', 'removeRepeatedTradesFromArray', 'safeOpenInterest',
    'parseLiquidations', 'parseAllGreeksList', 'parseOptionChain', 'parseMarginModes', 'parseLeverages',
    'parseConversions', 'parseMarginModifications', 'cleanCache', 'editOrderWithClientOrderId',
    'fetchOrderWithClientOrderId', 'fetchUnifiedOrder', 'cancelOrderWithClientOrderId',
    'filterEventsByStatus', 'normalizeTagKey', 'setEvents', 'getEvent', 'outcomeSearchQuery',
    'parsePredictionTrades', 'parsePredictionOrders', 'parsePredictionPositions', 'filterByOutcomeSinceLimit', 'rlpEncodeList');
dynamic([1], 'safeStringList', 'handleDeltasWithKeys', 'findTimeframe', 'fetchBorrowRate', 'removeKeysFromDict',
    'safePredictionTrade', 'safePredictionTicker', 'safePredictionOrderBook', 'sendEvmTransaction');
dynamic([2], 'safeDict', 'safeList', 'getDescribeForExtendedWsExchange', 'isLeveragedCurrency', 'createMarketOrderWithCostWs');
dynamic([3], 'filterByLimit', 'fetch2');
dynamic([5], 'createStopLossOrderWs', 'createStopOrderWs', 'createTakeProfitOrderWs', 'createTriggerOrderWs',
    'createTriggerOrder', 'createStopLossOrder', 'createTakeProfitOrder', 'createStopOrder');
dynamic([5, 6], 'createOrderWithTakeProfitAndStopLossWs', 'createTrailingAmountOrderWs', 'createTrailingPercentOrderWs',
    'createOrderWithTakeProfitAndStopLoss');
dynamic([1, 2], 'safeDictN', 'safeListN');
dynamic([2, 3], 'safeDict2', 'safeList2');
dynamic([1, 2, 5], 'calculateFeeWithRate');
dynamic([0, 4], 'filterBySinceLimit');
dynamic([0, 5], 'filterByValueSinceLimit');
dynamic([0, 1, 2, 3, 4, 5, 6], 'convertTradingViewToOHLCV', 'convertOHLCVToTradingView');
dynamic([0, 1], 'marketSymbols', 'parseTradesHelper', 'handleParamString', 'handleParamInteger', 'handleOption',
    'safeNumberN', 'isPostOnly', 'filterEventsBySearchIn', 'filterEventsByTags', 'filterByOutcomesSinceLimit');
dynamic([0, 3, 4], 'parseOrderBookL3');
dynamic([0, 1, 2], 'handleParamString2', 'handleParamInteger2', 'handleParamBool', 'handleOptionAndParams', 'createOHLCVObject');
dynamic([0, 1, 2, 3], 'handleParamBool2', 'handleOptionAndParams2', 'handleOptionIntegerAndParams2');
dynamic([0, 2], 'handleOptionIntegerAndParams', 'checkRequiredMarginArgument', 'applyEventFetchParams');
dynamic([0, 2, 3], 'checkRequiredArgument');

const baseParameters: Record<string, string[]> = {
    findMessageHashes: ['Client', 'Object'],
    setMarketsFromExchange: ['BaseExchange'],
    reduceFeesByCurrency: [LIST],
    buildOHLCVC: ['Object', 'String', 'Long', 'Long'],
    fetchWebEndpoint: ['Object', 'ApiEndpoint', 'Object', 'String', 'String'],
    cleanUnsubscription: ['Client', 'String', 'String', 'Object'],
};

const baseReturns: Record<string, string> = {
    parseBorrowInterest: MAP, featuresMapper: MAP, parseFeeNumeric: MAP, invertFlatStringDictionary: MAP,
    setTakeProfitAndStopLossParams: MAP, reduceFeesByCurrency: LIST, parseTradesHelper: LIST,
    removeRepeatedElementsFromArray: LIST, oath: 'String', timeframeFromMilliseconds: 'String',
    isTickPrecision: 'Boolean', isSignificantPrecision: 'Boolean', normalizeTagKey: 'String',
};

const endpoints: Record<string, string[]> = {
    fetchPaginatedCallDynamic: ['PagedEndpoint'],
    fetchPaginatedCallIncremental: ['PagedEndpoint'],
    fetchPaginatedCallDeterministic: ['PagedEndpoint', 'TimeframeEndpoint'],
    fetchPaginatedCallCursor: ['CursorEndpoint<S>', 'CursorTimeframeEndpoint<S>', 'CursorSymbolEndpoint<S>'],
};
const endpointNames = ['methodEndpoint', 'methodTimeframeEndpoint', 'methodSymbolEndpoint'];

class BaseContext extends JavaPrintContext {
    override readonly isBaseExchange = this.className === 'BaseExchange';

    override resolveMethodSpec(m: IRMethod): JavaMethodSpec {
        const spec = super.resolveMethodSpec(m);
        const name = m.name;
        for (const pos of dynamicSlots.get(name) ?? []) spec.paramTypes[pos] = 'Object';
        if (baseParameters[name]) spec.paramTypes = baseParameters[name].slice();
        const extra = endpoints[name];
        if (extra) {
            spec.paramTypes[0] = 'Object';
            if (name === 'fetchPaginatedCallCursor') spec.paramTypes[1] = 'S';
            spec.paramTypes.splice(1, 0, ...extra);
            spec.paramNames.splice(1, 0, ...endpointNames.slice(0, extra.length));
            spec.paramOptional.splice(1, 0, ...extra.map(() => false));
            spec.paramDefaults.splice(1, 0, ...extra.map(() => undefined));
        }
        if (spec.isAsync) {
            const type = SURFACE_ONLY.has(name) ? 'Object' : spec.typedInfo?.javaReturnType
                ?? (name === 'waitForTransactionReceipt' ? MAP : 'Object');
            spec.publicReturnType = `CompletableFuture<${type}>`;
            spec.coreReturnType = type;
        } else {
            const type = BASE_METHOD_RETURNS[name] ?? BASE_OVERRIDE_SIGS[name]?.returnType ?? baseReturns[name]
                ?? (spec.coreReturnType === 'void' ? 'void' : 'Object');
            spec.publicReturnType = spec.coreReturnType = type;
        }
        return spec;
    }

    override baseLocal = (name: string, init?: IRExpr, slot?: number): string | undefined => {
        const method = this.currentMethod?.name;
        if (method === 'cleanCache' && name === 'client' && init?.kind === 'arrGet') return 'Client';
        // Both annotated string[] accumulators accept map values (market copies and raw info).
        if (this.isPrediction && method === 'setMarkets' && name === 'aliased') return LIST;
        if (method === 'getListFromObjectValues' && name === 'results') return LIST;
        // The sandbox entry is a boolean, filtered only after the lookup.
        if (method === 'featuresMapper' && name === 'featureBlock') return 'Object';
        // Only the increment branch interprets an opaque cursor as a number.
        if (method === 'fetchPaginatedCallCursor' && name === 'cursorValue') return 'Object';
        // Request bodies passed through option extraction can be lists as well as dictionaries.
        if (method === 'fetch2' && (name === 'requestParams' || slot === 1)) return 'Object';
        if (method?.startsWith('handleParam') && name === 'paramsOmitted') return 'Object';
        if (method?.startsWith('handleOption') && method.includes('AndParams') && (slot === 1 || name === 'paramsOmitted')) return 'Object';
        return undefined;
    };

    override baseType = (expr: IRExpr): string | undefined => {
        if (expr.kind === 'dynamicCall') return 'CompletableFuture<?>';
        if (expr.kind === 'propGet' && expr.target.kind === 'thisRef') {
            if (expr.prop === 'fetchHistoryCacheSize' || expr.prop === 'minFundingAddressLength') return 'int';
            if (expr.prop === 'reduceFees' || expr.prop === 'substituteCommonCurrencyCodes') return 'boolean';
        }
        if (expr.kind === 'propGet' && expr.target.kind === 'varRef' && exprJavaType(this, expr.target) === 'BaseExchange') {
            return BASE_FIELD_TYPES[expr.prop] ?? 'Object';
        }
        if (expr.kind === 'superCall') {
            const method = this.typedTable.get(expr.method);
            if (method) return `CompletableFuture<${method.javaReturnType}>`;
        }
        if (expr.kind !== 'methodCall' || expr.receiver.kind !== 'thisRef') return;
        if (expr.method === 'throttle') return 'CompletableFuture<Void>';
        const { method, args } = expr;
        if (method === 'safeDict' || method === 'safeDict2' || method === 'safeList' || method === 'safeList2') {
            const fallback = args[method.endsWith('2') ? 3 : 2];
            const type = method.startsWith('safeDict') ? MAP : LIST;
            if (!fallback || fallback.kind === 'nullLit' || exprJavaType(this, fallback) === type) return type;
        }
        return undefined;
    };

    override baseExpr = (expr: IRExpr): string | undefined => {
        if (expr.kind === 'propSet' && expr.target.kind === 'thisRef' && expr.prop === 'positionsByType'
            && expr.value.kind === 'dictLit' && !expr.value.entries.length) {
            return `${this.thisRefExpr()}.positionsByType = ${this.thisRefExpr()}.createSafeDictionary(true)`;
        }
        if (expr.kind === 'compare' && (expr.op === 'eq' || expr.op === 'neq') && expr.right.kind === 'nullLit'
            && expr.left.kind === 'propGet' && expr.left.target.kind === 'thisRef'
            && ['int', 'long', 'double', 'boolean'].includes(exprJavaType(this, expr.left))) {
            return expr.op === 'eq' ? 'false' : 'true';
        }
        if (expr.kind === 'propGet' && expr.target.kind === 'varRef' && exprJavaType(this, expr.target) === 'BaseExchange') {
            return `${printExpr(this, expr.target)}.${expr.prop}`;
        }
        if (expr.kind === 'parseFloat') return `Double.valueOf(${printExpr(this, expr.arg)})`;
        if (expr.kind === 'parseInt') {
            const arg = expr.arg.kind === 'cast' ? expr.arg.expr : expr.arg;
            if (exprJavaType(this, arg) === 'String') return `Long.valueOf(${printExpr(this, arg)})`;
            if (exprJavaType(this, arg) === 'Double') return `Long.valueOf(${printExpr(this, arg)}.longValue())`;
        }
        if (expr.kind === 'dynamicCall') {
            const { callee, args } = expr;
            if (callee.kind === 'dictGet' && callee.target.kind === 'thisRef' && callee.key.kind === 'varRef') {
                const target = callee.key.name === 'endpointMethod' ? 'endpointMethod'
                    : args.length === 2 ? 'methodSymbolEndpoint' : args.length === 5 ? 'methodTimeframeEndpoint' : 'methodEndpoint';
                if (this.currentMethod?.paramNames.includes(target)) {
                    return `${target}.call(${args.map(a => printExpr(this, a)).join(', ')})`;
                }
            }
            throw new Error(`Unknown Java endpoint in ${this.currentMethod?.name}`);
        }
        if (expr.kind !== 'methodCall') return;
        const { receiver, method, args } = expr;
        if (receiver.kind === 'thisRef') {
            if (method.endsWith('ProxyCallback') || method.endsWith('_proxy_callback') || method === 'proxyUrlCallback' || method === 'proxy_url_callback') {
                return `${this.thisRefExpr()}.${method}.call(${args.map(a => printExpr(this, a)).join(', ')})`;
            }
            if (method === 'safeDeterministicCall') {
                const target = this.ownMethods.get(method)!;
                const values = args.map((a, i) => coerceExpr(this, a, target.paramTypes[i === 0 ? 0 : i + 2]));
                values.splice(1, 0, 'methodEndpoint', 'methodTimeframeEndpoint');
                return `${this.thisRefExpr()}.${method}(${values.join(', ')})`;
            }
        } else if (method === 'storeArray') {
            return `((IOrderBookSide) ${printExpr(this, receiver)}).storeArray(${printExpr(this, args[0])})`;
        } else if (method === 'describe' && exprJavaType(this, receiver) === 'Object') {
            return `((BaseExchange) ${printExpr(this, receiver)}).describe()`;
        }
        return undefined;
    };

    override baseReturn = (expr: IRExpr): string => {
        const { coreReturnType: target, typedInfo } = this.currentMethod!;
        const value: IRExpr = exprJavaType(this, expr).startsWith('CompletableFuture<')
            ? { kind: 'awaitExpr', expr, type: expr.type.kind === 'promise' ? expr.type.inner : expr.type } : expr;
        if (exprJavaType(this, value) === target || value.kind === 'nullLit') return printExpr(this, value);
        if (typedInfo?.isArray && typedInfo.elementType) {
            const raw = printExpr(this, value);
            this.addImport('java.util.stream.Collectors');
            const et = typedInfo.elementType;
            return `((List<?>) (${raw})).stream().map(_el -> _el instanceof ${et} ? (${et}) _el : new ${et}(_el)).collect(Collectors.toList())`;
        }
        if (typedInfo && !['Boolean', 'Long', 'Double', 'String', MAP, LIST, 'Object'].includes(target)) {
            return `new ${target}(${printExpr(this, value)})`;
        }
        return coerceExpr(this, value, target);
    };
}

// The state owner must perform the read, increment and write as a single operation.
function nonceStatements(body: IRStmt[]): IRStmt[] {
    const [floor, lock, read, result, write, unlock, ret] = body;
    const isCall = (s: IRStmt, name: string) => s.kind === 'exprStmt' && s.expr.kind === 'methodCall'
        && s.expr.receiver.kind === 'thisRef' && s.expr.method === name;
    if (body.length !== 7 || floor.kind !== 'varDecl' || !isCall(lock, 'lockLastNonce') || !isCall(unlock, 'unlockLastNonce')
        || read.kind !== 'varDecl' || read.init?.kind !== 'methodCall' || read.init.method !== 'safeInteger'
        || result.kind !== 'varDecl' || result.init?.kind !== 'ternary' || result.init.elseExpr.kind !== 'numAdd'
        || write.kind !== 'exprStmt' || write.expr.kind !== 'dictSet' || write.expr.key.kind !== 'strLit'
        || ret.kind !== 'returnStmt' || ret.value?.kind !== 'varRef' || ret.value.name !== result.name) {
        throw new Error('Unrecognized incrementingNonce counter update');
    }
    const { thenExpr, elseExpr } = result.init;
    const [target, key, initial] = read.init.args;
    const cond = result.init.cond.kind === 'paren' ? result.init.cond.expr : result.init.cond;
    const isRef = (e: IRExpr, name: string) => e.kind === 'varRef' && e.name === name;
    const isOptions = (e: IRExpr) => e.kind === 'propGet' && e.target.kind === 'thisRef' && e.prop === 'options';
    if (!isOptions(target) || !isOptions(write.expr.target) || key.kind !== 'strLit' || key.value !== write.expr.key.value
        || initial.kind !== 'intLit' || initial.value !== 0 || !isRef(write.expr.value, result.name)
        || cond.kind !== 'compare' || cond.op !== 'gt' || !isRef(cond.left, floor.name) || !isRef(cond.right, read.name)
        || !isRef(thenExpr, floor.name) || !isRef(elseExpr.left, read.name) || elseExpr.right.kind !== 'intLit') {
        throw new Error('Expected the options counter to advance by a fixed step or use the nonce floor');
    }
    const counter: IRExpr = {
        kind: 'methodCall', receiver: read.init.receiver, method: 'nextCounterAbove', snakeMethod: 'next_counter_above',
        isImplicitApi: false, args: [write.expr.key, elseExpr.right, thenExpr], type: { kind: 'int' },
    };
    return [floor, { ...ret, value: counter }];
}

// Java's proxy field is a String, never a function.
function proxyStatements(body: IRStmt[]): IRStmt[] {
    return body.flatMap((stmt): IRStmt[] => {
        if (stmt.kind !== 'ifStmt') return [stmt];
        const { cond } = stmt;
        if (cond.kind === 'compare' && cond.op === 'eq' && cond.right.kind === 'strLit' && cond.right.value === 'function'
            && cond.left.kind === 'typeCheck' && cond.left.target.kind === 'propGet' && cond.left.target.prop === 'proxy') {
            return stmt.elseBody ?? [];
        }
        return [{ ...stmt, thenBody: proxyStatements(stmt.thenBody) }];
    });
}

export class JavaBasePrinter {
    printClassBody(mod: IRModule, cls: IRClass): string {
        const ctx = new BaseContext({ ...mod, metadata: { ...mod.metadata, className: cls.name } });
        ctx.analyzeClass(cls);
        return cls.methods.map(m => this.printMethod(ctx, m).join('\n')).join('\n\n');
    }

    private printMethod(ctx: BaseContext, m: IRMethod): string[] {
        const spec = ctx.ownMethods.get(m.name)!;
        const { name, paramNames, paramTypes, paramDefaults, publicReturnType, coreReturnType } = spec;
        const params = paramNames.map((param, i) => `${paramTypes[i]} ${param}`).join(', ');
        const generic = name === 'fetchPaginatedCallCursor' ? '<S> ' : '';
        const lines: string[] = [];
        const indent = ctx.ind(1);
        const body = ctx.ind(2);
        const deprecated = m.comments?.leading?.some(c => c.kind === 'jsdoc' && c.text.includes('@deprecated'));
        ctx.emitLeadingComments(m.comments, indent, lines);
        if (deprecated) lines.push(`${indent}@Deprecated`);
        lines.push(`${indent}${m.visibility} ${generic}${publicReturnType} ${name}(${params}) {`);
        ctx.beginMethod(spec, m.params, m.body);
        ctx.inAsyncCore = spec.isAsync;
        const first = m.body[0];
        if (spec.isAsync && m.body.length === 1 && first.kind === 'throwStmt') {
            ctx.emitLeadingComments(first.comments, body, lines);
            lines.push(`${body}return CompletableFuture.failedFuture(${printExpr(ctx, first.expr)});`);
        } else {
            if (spec.isAsync) {
                lines.push(`${body}return BaseExchange.supplyAsync(() -> this.${name}Core(${paramNames.join(', ')}));`, `${indent}}`, '',
                    `${indent}private ${generic}${coreReturnType} ${name}Core(${params}) {`);
            }
            for (const [i, def] of paramDefaults.entries()) {
                if (!def || def.kind === 'nullLit') continue;
                const param = paramNames[i];
                lines.push(`${body}if (${param} == null) { ${param} = ${coerceExpr(ctx, def, paramTypes[i])}; }`);
            }
            const statements = name === 'checkProxyUrlSettings' ? proxyStatements(m.body)
                : name === 'incrementingNonce' ? nonceStatements(m.body) : m.body;
            lines.push(...printStmtList(ctx, statements, 2));
            if (coreReturnType !== 'void' && !definitelyExits(m.body)) lines.push(`${body}return null;`);
        }
        lines.push(`${indent}}`);
        ctx.endMethod();
        return lines;
    }
}
