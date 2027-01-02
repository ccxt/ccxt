// The base tiers share the exchange printer's ABI, expression lowering and
// method bodies. They live together in ccxt: no venue constructor or Init.
import { resolve } from 'node:path';
import { createIRProgram } from '../../program.js';
import { lowerSourceFile } from '../../lower.js';
import type { IRClass, IRExpr, IRMethod, IRModule, IRStmt } from '../../types.js';
import { emitStateExpr, emitStateStmt } from './baseState.js';
import { emitDynamicExpr, emitDynamicStmt } from './baseDynamic.js';
import { emitBaseRead, emitReadStmt } from './baseReads.js';
import { applyBaseContract } from './baseContracts.js';
import { GoEmitCtx, GoImportTracker, capitalize, emitArgsForSig, emitExpr, emitMethod, safeGoName, type GoExprResult, type GoMethodSig } from '../go.js';

const handWritten: Readonly<Record<string, ReadonlySet<string>>> = {
    BaseExchange: new Set([
        'checkRequiredCredentials', 'createOHLCVObject', 'currencyIds', 'filterByArray', 'filterOutByArray', 'forceString',
        'handleMarginModeAndParams', 'handleMarketTypeAndParams', 'handleMaxEntriesPerRequestAndParams',
        'handleOptionAndParams', 'handleOptionAndParams2', 'handleOptionBoolAndParams', 'handleOptionBoolAndParams2',
        'handleOptionIntegerAndParams', 'handleOptionIntegerAndParams2', 'handleOptionStringAndParams', 'handleOptionStringAndParams2',
        'handleSubTypeAndParams', 'handleTriggerPricesAndParams', 'handleUntilOption', 'implodeHostname', 'marketCodes',
        'marketIds', 'marketSymbols', 'safeBool', 'safeBool2', 'safeBoolN', 'safeIntegerOmitZero', 'safeList', 'safeList2',
        'safeListN', 'safeNumber', 'safeNumber2', 'safeNumberN', 'safeNumberOmitZero', 'safeStringList',
    ]),
    Exchange: new Set(['loadOrderBook']),
};

// Methods with different regular and prediction contracts are not part of
// IDerivedExchange. Assert the smaller interface only at the virtual call.
const splitDispatch = new Set([
    'CreateOrder', 'CancelOrder', 'EditOrder', 'EditOrderWithClientOrderId', 'CancelOrderWithClientOrderId',
    'CancelOrdersWithClientOrderIds', 'FetchL2OrderBook', 'FetchOrderBook', 'FetchOpenOrders', 'FetchOrder',
    'FetchOrderWithClientOrderId', 'FetchPositions', 'FetchTicker', 'WatchTicker', 'WatchTickers', 'FetchTickers',
    'CancelOrderWs', 'CreateOrderWs', 'FetchOrdersWs', 'FetchTickersWs', 'FetchPositionsHistory', 'FetchBidsAsks',
    'WatchBidsAsks', 'WatchOrderBookForSymbols', 'WatchPosition', 'WatchTradesForSymbols', 'FetchTrades',
    'FetchOrders', 'FetchClosedOrders', 'FetchOHLCV', 'FetchPosition', 'FetchOpenInterest', 'FetchStatus',
    'FetchTradingFee', 'FetchMyTrades', 'CreateOrders', 'CancelOrders', 'WatchMyTrades', 'WatchOHLCV',
    'WatchOrders', 'WatchPositions', 'WatchTrades', 'WatchADLEvents', 'WatchMyADLEvents',
    'WatchPositionsADLRank', 'ParseMarketLeverageTiers',
]);
const predictionParsers = new Set(['parsePredictionTrade', 'parsePredictionOrder', 'parsePredictionPosition']);

type VirtualMethods = Readonly<Record<string, boolean>>;

class BaseContext extends GoEmitCtx {
    private readonly precisionInputs = new WeakMap<IRExpr, string>();

    constructor(mod: IRModule, cls: IRClass, imports: GoImportTracker, readonly virtual: VirtualMethods,
        readonly inherited: ReadonlyMap<string, GoMethodSig>) {
        super(mod, cls, undefined, imports);
        for (const sig of this.ownSigs.values()) applyBaseContract(sig);
    }

    baseStmt(stmt: IRStmt, indent: string) {
        // The precision API takes any, including nil *string and *float64
        // values. Normalize once at the TS null guard: a typed nil in an
        // interface is non-nil and would otherwise round to the string "0".
        if (stmt.kind === 'ifStmt' && stmt.cond.kind === 'compare' && stmt.cond.op === 'eq'
            && stmt.cond.left.kind === 'varRef' && stmt.cond.right.kind === 'nullLit'
            && this.lookupVarType(stmt.cond.left.name) === 'any' && stmt.thenBody.length === 1
            && stmt.thenBody[0].kind === 'returnStmt' && stmt.thenBody[0].value?.kind === 'nullLit' && !stmt.elseBody) {
            const name = stmt.cond.left.name;
            const body = this.ownMethods.get(`${name}ToPrecision`)?.body;
            if (body?.[0] === stmt && this.currentRetGoType === '*string') {
                for (const use of body) {
                    const call = use.kind === 'varDecl' ? use.init : use.kind === 'returnStmt' ? use.value : undefined;
                    if (call?.kind !== 'methodCall' || call.receiver.kind !== 'thisRef' || call.method !== 'decimalToPrecision'
                        || call.args[0]?.kind !== 'varRef' || call.args[0].name !== name) continue;
                    const text = this.nextTmp('decimal');
                    this.precisionInputs.set(call.args[0], text);
                    return [`${indent}${text} := this.ForceString(${safeGoName(name)})`, `${indent}if ${text} == nil {`,
                        `${indent}\treturn nil`, `${indent}}`];
                }
            }
        }
        if (stmt.kind === 'varDecl' && stmt.init?.kind === 'parseInt' && stmt.init.arg.kind === 'varRef'
            && this.lookupVarType(stmt.init.arg.name) === '*string' && this.ownMethods.get('parsePrecision')?.body.includes(stmt)) {
            // Invalid precision cannot be used as a loop bound. Keep it
            // absent so that the source's following null guard can return.
            const input = safeGoName(stmt.init.arg.name);
            const target = this.declareVar(stmt.name, '*int64');
            this.imports.useStd('strconv');
            return [`${indent}var ${target} *int64`, `${indent}if parsed, err := strconv.ParseInt(*${input}, 10, 64); err == nil {`,
                `${indent}\t${target} = &parsed`, `${indent}}`];
        }
        // parseToInt deliberately converts a decimal via parseFloat and
        // truncates it. A cast to TS `any` does not turn it back into text.
        if (stmt.kind === 'varDecl' && stmt.init?.kind === 'parseFloat' && stmt.init.arg.kind === 'varRef'
            && this.lookupVarType(stmt.init.arg.name) === '*string' && this.ownMethods.get('parseToInt')?.body.includes(stmt)) {
            const input = safeGoName(stmt.init.arg.name);
            const target = this.declareVar(stmt.name, '*float64');
            this.imports.useStd('strconv');
            return [`${indent}var ${target} *float64`, `${indent}if ${input} != nil {`,
                `${indent}\tif parsed, err := strconv.ParseFloat(*${input}, 64); err == nil {`,
                `${indent}\t\t${target} = &parsed`, `${indent}\t}`, `${indent}}`];
        }
        if (stmt.kind === 'returnStmt' && stmt.value?.kind === 'parseInt' && stmt.value.arg.kind === 'cast'
            && stmt.value.arg.expr.kind === 'varRef' && this.lookupVarType(stmt.value.arg.expr.name) === '*float64') {
            const input = safeGoName(stmt.value.arg.expr.name);
            this.imports.useStd('math');
            return [`${indent}if ${input} != nil {`, `${indent}\treturn int64(*${input})`, `${indent}}`, `${indent}return int64(math.MinInt64)`];
        }
        if (stmt.kind === 'returnStmt' && stmt.value?.kind === 'parseFloat' && this.currentRetGoType === 'any'
            && stmt.value.arg.kind === 'varRef' && this.lookupVarType(stmt.value.arg.name) === '*string') {
            this.imports.useStd('strconv');
            return [`${indent}if parsed, err := strconv.ParseFloat(*${safeGoName(stmt.value.arg.name)}, 64); err == nil {`,
                `${indent}\treturn parsed`, `${indent}}`, `${indent}return nil`];
        }
        return emitStateStmt(this, stmt, indent) ?? emitDynamicStmt(this, stmt, indent) ?? emitReadStmt(this, stmt, indent);
    }

    baseExpr(expr: IRExpr, expected?: string): GoExprResult | undefined {
        const precision = this.precisionInputs.get(expr);
        if (precision) return { code: `*${precision}`, goType: 'string' };
        const base = emitStateExpr(this, expr) ?? emitDynamicExpr(this, expr) ?? emitBaseRead(this, expr, expected);
        if (base) return base;
        if (expr.kind === 'compare' && expr.left.kind === 'strIndexOf' && expr.left.target.kind === 'varRef'
            && this.lookupVarType(expr.left.target.name) === '*string' && expr.op === 'gte' && expr.right.kind === 'intLit' && expr.right.value === 0) {
            const text = safeGoName(expr.left.target.name);
            const index = emitExpr(this, expr.left);
            return { code: `(${text} != nil && ${index.code} >= 0)`, goType: 'bool' };
        }
        if (this.isPrediction && expected === 'map[string]any' && expr.kind === 'varRef' && expr.name === 'receipt'
            && this.lookupVarType(expr.name) === 'any') {
            const value = this.nextTmp('resolved');
            this.hoist(`${value}, ok := ${safeGoName(expr.name)}.(map[string]any)`);
            this.hoist(`if !ok && ${safeGoName(expr.name)} != nil {`);
            this.hoist('\tpanic(ExchangeError("resolved value is not map[string]any"))');
            this.hoist('}');
            return { code: value, goType: expected };
        }
        if (expr.kind !== 'methodCall' || expr.receiver.kind !== 'thisRef') return;
        const name = expr.method;
        if (name === 'safeValueN' && expr.args[1]?.kind === 'varRef' && this.lookupVarType(expr.args[1].name) === 'any') {
            const args = expr.args.map(arg => emitExpr(this, arg).code);
            return { code: `this.SafeValueN(${args.join(', ')})`, goType: 'any' };
        }
        if (name === 'handleMaxEntriesPerRequestAndParams') {
            const args = expr.args.map(arg => emitExpr(this, arg).code);
            return { code: `this.HandleMaxEntriesPerRequestAndParams(${args.join(', ')})`, goType: 'tuple:any,map[string]any' };
        }
        const cap = capitalize(name);
        let receiver = 'this';
        if (this.isPrediction && predictionParsers.has(name)) {
            receiver = 'this.DerivedExchange.(IPredictionDispatch)';
        } else if (Object.hasOwn(this.virtual, name)) {
            receiver = 'this.DerivedExchange';
            if (this.isPrediction && (name === 'createOrder' || name === 'cancelOrder')) receiver += `.(IPrediction${cap})`;
            else if (splitDispatch.has(cap)) receiver += `.(I${cap})`;
        }
        if (receiver === 'this') return;
        const sig = this.ownSigs.get(name) ?? this.inherited.get(name);
        if (!sig) throw new Error(`[go-ir] Missing virtual base signature for ${name}`);
        const args = emitArgsForSig(this, expr.args, sig);
        return {
            code: `${receiver}.${sig.goName}(${args.join(', ')})`,
            goType: sig.isAsync ? `<-chan AsyncResult[${sig.retGoType || 'any'}]` : sig.retGoType,
        };
    }
}

function predictionStruct(fields: readonly [string, string][]): string {
    const width = Math.max(...fields.filter(([, type]) => type).map(([field]) => field.length)) + 1;
    return ['type PredictionExchange struct {', ...fields.map(([name, type]) => `\t${type ? name.padEnd(width) + type : name}`), '}'].join('\n');
}

export function printGoBase(file: string, virtual: VirtualMethods, predictionFields?: readonly [string, string][]) {
    const path = resolve(file);
    const { program, checker } = createIRProgram([path]);
    const sf = program.getSourceFile(path);
    if (!sf) throw new Error(`[go-ir] Missing base source ${path}`);
    const minStartPos = sf.text.indexOf('// METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT');
    if (minStartPos < 0) throw new Error(`[go-ir] Missing base methods delimiter in ${path}`);
    const mod = lowerSourceFile(sf, checker, { strict: true, minStartPos, isPrediction: !!predictionFields });
    const imports = new GoImportTracker();
    const methods: IRMethod[] = [];
    const cores = new Map<string, GoMethodSig>();
    const blocks: string[] = [];
    const exchangeTierMethods = new Set<string>();
    const tiers = predictionFields ? ['PredictionExchange'] : ['BaseExchange', 'Exchange'];
    for (const tier of tiers) {
        const cls = mod.classes.find(c => c.name === tier);
        if (!cls) throw new Error(`[go-ir] Missing ${tier} in ${path}`);
        if (tier === 'Exchange') for (const method of cls.methods) exchangeTierMethods.add(method.name);
        const emitted = cls.methods.filter(m => !handWritten[tier]?.has(m.name));
        const ctx = new BaseContext(mod, { ...cls, methods: emitted }, imports, virtual, cores);
        for (const method of emitted) {
            methods.push(method);
            cores.set(method.name, ctx.ownSigs.get(method.name)!);
            blocks.push(emitMethod(ctx, method).join('\n'));
        }
    }
    const sections = ['package ccxt', '// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:\n// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code', imports.render().trimEnd()];
    if (predictionFields) sections.push(predictionStruct(predictionFields));
    sections.push(...blocks);
    if (predictionFields) sections.push([
        'func (this *PredictionExchange) CallEndpointAsync(endpointName string, args ...any) <-chan AsyncResult[any] {',
        '\treturn this.callEndpointAsync(endpointName, args...)', '}',
    ].join('\n'));
    return { content: sections.filter(Boolean).join('\n\n') + '\n', methods, cores, exchangeTierMethods };
}
