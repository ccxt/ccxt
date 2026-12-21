// Thin, pure, exhaustive-switch PHP IR printer (sync & async, PSR-12 long array(...)).
// Emits flat do_<method> async stubs + do_fetch2/do_fetch collapsing directly from IR.
// ZERO regex post-processing hacks, ZERO monkey-patches.

import {
    escapePhpString,
    escapeSingleQuoted,
    indentOf,
    irUnCamelCase,
    splitCommentLines,
    type IRPrintOptions,
    type IRPrinter,
} from '../printer.js';
import { walkIR } from '../walk.js';
import {
    assertNever,
    isArrayIRType,
    isBytesIRType,
    isNullableType,
    isNumericType,
    isStringIRType,
    unwrapNullable,
    type IRClass,
    type IRComment,
    type IRComments,
    type IRExpr,
    type IRMethod,
    type IRModule,
    type IRParam,
    type IRStmt,
    type IRType,
} from '../types.js';
import type { IRClassMethodPrintOptions } from './python.js';

function exprCanBeNullLit(expr: IRExpr): boolean {
    if (expr.kind === 'nullLit') {
        return true;
    }
    if (expr.kind === 'paren' || expr.kind === 'cast') {
        return exprCanBeNullLit(expr.expr);
    }
    if (expr.kind === 'ternary') {
        return exprCanBeNullLit(expr.thenExpr) || exprCanBeNullLit(expr.elseExpr);
    }
    return false;
}

function bodyReturnsNull(stmts: readonly IRStmt[]): boolean {
    let found = false;
    walkIR(stmts, (node) => {
        if (found) return false;
        if (node.kind === 'lambda') return false;
        if (node.kind === 'returnStmt' && (node.value === undefined || exprCanBeNullLit(node.value))) {
            found = true;
            return false;
        }
    });
    return found;
}

function bodyHasValueReturn(stmts: readonly IRStmt[]): boolean {
    let found = false;
    walkIR(stmts, (node) => {
        if (found) return false;
        if (node.kind === 'lambda') return false;
        if (node.kind === 'returnStmt' && node.value !== undefined) {
            found = true;
            return false;
        }
    });
    return found;
}

function stmtAlwaysThrows(stmt: IRStmt): boolean {
    if (stmt.kind === 'throwStmt') {
        return true;
    }
    if (stmt.kind === 'blockStmt') {
        return bodyAlwaysThrows(stmt.body);
    }
    if (stmt.kind === 'ifStmt') {
        return stmt.elseBody !== undefined
            && bodyAlwaysThrows(stmt.thenBody)
            && bodyAlwaysThrows(stmt.elseBody);
    }
    return false;
}

function bodyAlwaysThrows(stmts: readonly IRStmt[]): boolean {
    return stmts.some(stmtAlwaysThrows);
}

const PHP_SHAPE_HELPERS = new Set(['safeBool', 'safeDict', 'safeList']);

function bodyAssignsVar(stmts: readonly IRStmt[], varName: string): boolean {
    let assigned = false;
    walkIR(stmts, (node) => {
        if (assigned) return false;
        if (node.kind === 'assign' || node.kind === 'compoundAssign') {
            if (node.target.kind === 'varRef' && node.target.name === varName) {
                assigned = true;
                return false;
            }
        } else if (node.kind === 'update') {
            if (node.operand.kind === 'varRef' && node.operand.name === varName) {
                assigned = true;
                return false;
            }
        } else if (node.kind === 'varDecl' && node.name === varName) {
            assigned = true;
            return false;
        } else if (node.kind === 'arrayDestructure') {
            if (node.targets.some((t) => t !== null && t.name === varName)) {
                assigned = true;
                return false;
            }
        } else if (node.kind === 'objectDestructure') {
            if (node.targets.some((t) => t.name === varName)) {
                assigned = true;
                return false;
            }
        } else if (node.kind === 'forRange' || node.kind === 'forOf' || node.kind === 'forIn') {
            if (node.varName === varName) {
                assigned = true;
                return false;
            }
        } else if (node.kind === 'tryStmt' && node.catchVar === varName) {
            assigned = true;
            return false;
        }
    });
    return assigned;
}

const PHP_INNER_ASYNC_LAYER_METHODS = new Set(['fetch2', 'fetch']);

const PRESERVED_CAMEL_PROPS = new Set([
    'walletAddress',
    'privateKey',
    'apiKey',
    'precisionMode',
    'networkAliases',
]);

// These BaseExchange properties hold callables, not methods with snake_case aliases.
const PHP_CALLABLE_PROPS = new Set([
    'proxy',
    'proxyUrlCallback', 'proxy_url_callback',
    'httpProxyCallback', 'http_proxy_callback',
    'httpsProxyCallback', 'https_proxy_callback',
    'socksProxyCallback', 'socks_proxy_callback',
]);

const PHP_THIS_CALL_ALIASES: Record<string, string> = {
    'stringToBase64': 'base64_encode',
    'binaryToBase16': 'bin2hex',
    'base64ToBinary': 'base64_decode',
    'base64ToString': 'base64_decode',
    'strip': 'trim',
    'binaryLength': 'strlen',
};

const CCXT_PHP_TYPES: Record<string, string> = {
    'any': 'mixed',
    'unknown': 'mixed',
    'string': 'string',
    'Uint8Array': 'string',
    'MarketType': 'string',
    'SubType': '?string',
    'Str': '?string',
    'Num': '?float',
    'Bool': '?bool',
    'Strings': '?array',
    'number': 'float',
    'int': 'int',
    'boolean': 'bool',
    'IndexType': 'int|string',
    'NullableIndexType': 'int|string|null',
    'Int': '?int',
    'OrderType': 'string',
    'OrderSide': 'string',
    'Dictionary<any>': 'array',
    'Dict': 'array',
    'NullableDict': '?array',
    'List': 'array',
    'NullableList': '?array',
    'Market': '?array',
    'Currency': '?array',
    'Fee': '?array',
    'WsOrderBook': 'mixed',
    'BaseExchange': 'mixed',
    'FeeString': '?array',
    'OrderBookSide': 'mixed',
    'Client': 'Client',
    'Precise': 'Precise',
};

const CCXT_PHP_ARRAY_REGEX = /^(?:Market|Currency|Account|AccountStructure|BalanceAccount|object|OHLCV|ADL|Order|OrderBooks?|OrderBookL3|Tickers?|Trade|Transaction|Balances?|MarketInterface|CurrencyInterface|TransferEntry|TransferEntries|Leverages|Leverage|Greeks|AllGreeks|MarginModes|MarginMode|MarketMarginModes|MarginModification|MarginLoan|LastPrice|LastPrices|TradingFeeInterface|Currencies|TradingFees|DepositWithdrawFee|DepositWithdrawFees|DepositWithdrawFeeNetwork|DepositWithdrawFeeNetworkEntry|CrossBorrowRates?|IsolatedBorrowRates?|FundingRates|FundingRate|FundingRateHistory|FundingHistory|LedgerEntry|LeverageTier|LeverageTiers|Conversion|DepositAddress|DepositAddresses|LongShortRatio|PositionModeInfo|Position|BorrowInterest|PredictionTicker|PredictionTickers|PredictionOrder|PredictionTrade|PredictionPosition|PredictionOrderBook|PredictionEvent|PredictionMarket|PredictionOutcome|PredictionTradingFee|PredictionOpenInterest|PredictionSettlement|fetchEventsParams|OpenInterests?|Options?|OptionChain|Liquidations?|Status)( \| undefined)?$|\w+\[\]/;

const PHP_WS_INFRA_CLASSES = new Set([
    'ArrayCache',
    'ArrayCacheByTimestamp',
    'ArrayCacheBySymbolById',
    'ArrayCacheBySymbolBySide',
    'ArrayCacheByOutcomeById',
    'OrderBook',
    'IndexedOrderBook',
    'CountedOrderBook',
    'OrderBookSide',
    'Asks',
    'Bids',
    'IndexedAsks',
    'IndexedBids',
    'CountedAsks',
    'CountedBids',
    'Client',
]);

export class PhpPrinter implements IRPrinter {
    readonly lang = 'php' as const;

    printModule(mod: IRModule, opts: IRPrintOptions = {}): string {
        const asyncMode = opts.async ?? true;
        const includeHeader = opts.includeHeader ?? true;
        const includeImports = opts.includeImports ?? includeHeader;
        const unit = opts.indentUnit ?? '    ';
        const skipParameterizedReturnTypes = opts.skipParameterizedReturnTypes ?? false;
        const ctx = new PhpPrintContext(mod, asyncMode, unit, opts.namespace, skipParameterizedReturnTypes, opts);
        return ctx.printModule(includeHeader, includeImports);
    }

    printClassMethods(mod: IRModule, className: string, opts: IRClassMethodPrintOptions = {}): string[] {
        const asyncMode = opts.async ?? true;
        const unit = opts.indentUnit ?? '    ';
        const skipParamRet = opts.skipParameterizedReturnTypes ?? false;
        const ctx = new PhpPrintContext(mod, asyncMode, unit, opts.namespace, skipParamRet, opts);
        return ctx.printClassMethods(className, opts.skipMethods ?? new Set(), opts.asyncOnly ?? false);
    }
}

class PhpPrintContext {
    private readonly mod: IRModule;
    private readonly asyncMode: boolean;
    private readonly unit: string;
    private readonly namespaceOverride?: string;
    private readonly skipParameterizedReturnTypes: boolean;
    private readonly uncamelcaseIdentifiers: boolean;
    private readonly omitTypeAnnotations: boolean;
    private readonly phpAsyncClosure: boolean;
    private readonly phpCatchThrowable: boolean;
    private readonly phpAllowDynamicProperties: boolean;
    private readonly scriptMode: boolean;
    private readonly phpAsyncCcxtNew: boolean;
    private readonly errorSet: Set<string>;
    private readonly precisionConstSet: Set<string>;
    private readonly wsInfraSet: Set<string>;
    private readonly restExchangeMap: Map<string, string>;
    private inFlatAsyncBody = false;
    private inClassMethods = false;
    private overriddenShapeHelpers = new Set<string>();
    private usedLocalNames = new Set<string>();
    private guaranteedIntVars = new Set<string>();
    private hoistedPreamble: string[] | null = null;
    private hoistedLevel = 0;
    private hoistedTempsUsed = new Set<string>();
    private hoistAllowImpure = true;

    // Emission-driven import tracking
    private usedReactAsync = false;
    private usedReactPromise = false;
    private usedPromiseInterface = false;
    private usedPrecise = false;
    private readonly usedErrors = new Set<string>();
    private readonly usedWsInfra = new Set<string>();
    private readonly usedPrecisionConsts = new Set<string>();

    constructor(
        mod: IRModule,
        asyncMode: boolean,
        unit: string,
        namespaceOverride?: string,
        skipParameterizedReturnTypes = false,
        opts: IRPrintOptions = {},
    ) {
        this.mod = mod;
        this.asyncMode = asyncMode;
        this.unit = unit;
        this.namespaceOverride = namespaceOverride;
        this.skipParameterizedReturnTypes = skipParameterizedReturnTypes;
        this.uncamelcaseIdentifiers = opts.uncamelcaseIdentifiers ?? false;
        this.omitTypeAnnotations = opts.omitTypeAnnotations ?? false;
        this.phpAsyncClosure = opts.phpAsyncClosure ?? false;
        this.phpCatchThrowable = opts.phpCatchThrowable ?? false;
        this.phpAllowDynamicProperties = opts.phpAllowDynamicProperties ?? false;
        this.scriptMode = opts.scriptMode ?? false;
        this.phpAsyncCcxtNew = opts.phpAsyncCcxtNew ?? asyncMode;
        this.errorSet = new Set(mod.metadata.referencedErrors);
        this.precisionConstSet = new Set(mod.metadata.referencedPrecisionConstants);
        this.wsInfraSet = new Set([...mod.metadata.referencedWsInfra, ...PHP_WS_INFRA_CLASSES]);
        this.restExchangeMap = new Map(
            mod.metadata.restExchangeImports.map((r) => [r.localName, r.exchangeId]),
        );
    }

    private ind(level: number): string {
        return indentOf(level, this.unit);
    }

    private formatIdent(name: string): string {
        if (!this.uncamelcaseIdentifiers || name.length === 0 || /^[A-Z]/.test(name)) {
            return name;
        }
        return irUnCamelCase(name);
    }

    private isCcxtNamespace(expr: IRExpr): boolean {
        if (expr.kind === 'varRef' && expr.name === 'ccxt') {
            return true;
        }
        return (
            expr.kind === 'propGet'
            && expr.prop === 'pro'
            && expr.target.kind === 'varRef'
            && expr.target.name === 'ccxt'
        );
    }

    private formatProp(prop: string, target: IRExpr): string {
        if (
            !this.uncamelcaseIdentifiers
            || /^[A-Z]/.test(prop)
            || PRESERVED_CAMEL_PROPS.has(prop)
            || this.isCcxtNamespace(target)
        ) {
            return prop;
        }
        return irUnCamelCase(prop);
    }

    private ccxtNewPrefix(isPro: boolean): string {
        if (isPro) {
            return '\\ccxt\\pro\\';
        }
        return this.phpAsyncCcxtNew ? '\\ccxt\\async\\' : '\\ccxt\\';
    }

    private computeOverriddenShapeHelpers(cls: IRClass): Set<string> {
        if (cls.name === 'BaseExchange' || cls.name === 'Exchange') {
            return new Set();
        }
        const overridden = new Set<string>();
        for (const m of cls.methods) {
            if (PHP_SHAPE_HELPERS.has(m.name)) {
                overridden.add(m.name);
            }
        }
        return overridden;
    }

    printClassMethods(className: string, skipMethods: Set<string>, asyncOnly: boolean): string[] {
        const cls = this.mod.classes.find((c) => c.name === className);
        if (!cls) {
            return [];
        }
        const prev = this.inClassMethods;
        const prevOverridden = this.overriddenShapeHelpers;
        this.inClassMethods = true;
        this.overriddenShapeHelpers = this.computeOverriddenShapeHelpers(cls);
        try {
            const out: string[] = [];
            for (const m of cls.methods) {
                if (skipMethods.has(m.name)) {
                    continue;
                }
                if (asyncOnly && !m.isAsync) {
                    continue;
                }
                out.push(this.printFunction(m, 1, true));
            }
            return out;
        } finally {
            this.inClassMethods = prev;
            this.overriddenShapeHelpers = prevOverridden;
        }
    }

    printModule(includeHeader: boolean, includeImports = true): string {
        const namespace = this.resolveNamespace();

        // Print body first so `use` imports match exactly what was emitted
        const bodyParts: string[] = [];
        for (const cls of this.mod.classes) {
            bodyParts.push(this.printClass(cls));
        }
        for (const fn of this.mod.functions) {
            bodyParts.push(this.printFunction(fn, 0, false));
        }
        if (this.mod.topLevelStmts.length > 0) {
            const prevLocals = this.usedLocalNames;
            const prevInts = this.guaranteedIntVars;
            this.usedLocalNames = this.collectStmtsLocalNames(this.mod.topLevelStmts);
            this.guaranteedIntVars = new Set();
            try {
                for (const stmt of this.mod.topLevelStmts) {
                    if (
                        this.scriptMode
                        && stmt.kind === 'exprStmt'
                        && stmt.expr.kind === 'strLit'
                        && stmt.expr.value === 'use strict'
                    ) {
                        continue;
                    }
                    bodyParts.push(this.printStmt(stmt, 0));
                }
            } finally {
                this.usedLocalNames = prevLocals;
                this.guaranteedIntVars = prevInts;
            }
        }

        const lines: string[] = [];
        if (includeHeader) {
            lines.push('<?php');
            lines.push('');
            lines.push(`namespace ${namespace};`);
            lines.push('');
            lines.push('// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:');
            lines.push('// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code');
            lines.push('');
        }

        if (includeImports) {
            const useLines = this.buildUseLines(namespace);
            if (useLines.length > 0) {
                lines.push(...useLines);
                lines.push('');
            }
        }

        lines.push(bodyParts.join('\n\n'));
        return lines.join('\n').trimEnd() + '\n';
    }

    private resolveNamespace(): string {
        if (this.namespaceOverride) {
            return this.namespaceOverride;
        }
        if (this.mod.isWs) {
            return 'ccxt\\pro';
        }
        if (this.mod.isPrediction) {
            return 'ccxt\\prediction';
        }
        return this.asyncMode ? 'ccxt\\async' : 'ccxt';
    }

    private buildUseLines(namespace: string): string[] {
        const lines: string[] = [];
        const meta = this.mod.metadata;
        const needsRootImports = namespace !== 'ccxt';
        const primary = this.mod.classes[0];

        lines.push('use Exception; // a common import');

        if (primary && !this.mod.isWs && meta.isAbstractExchange) {
            const alias = primary.superClass ?? 'Exchange';
            const abstractNs = this.mod.isPrediction
                ? 'ccxt\\abstract\\prediction'
                : (this.asyncMode ? 'ccxt\\async\\abstract' : 'ccxt\\abstract');
            lines.push(`use ${abstractNs}\\${primary.name} as ${alias};`);
        }

        if (needsRootImports) {
            for (const err of this.usedErrors) {
                lines.push(`use ccxt\\${err};`);
            }
            if (this.usedPrecise) {
                lines.push('use ccxt\\Precise;');
            }
        }

        if (this.usedReactAsync) {
            lines.push('use React\\Async;');
        }
        if (this.usedReactPromise) {
            lines.push('use React\\Promise;');
        }
        if (this.usedPromiseInterface) {
            lines.push('use React\\Promise\\PromiseInterface;');
        }

        if (namespace !== 'ccxt\\pro') {
            for (const infra of [...this.usedWsInfra].sort()) {
                lines.push(`use ccxt\\pro\\${infra};`);
            }
        } else {
            for (const infra of [...this.usedWsInfra].sort()) {
                if (infra !== 'Client') {
                    lines.push(`use ccxt\\pro\\${infra};`);
                }
            }
        }

        if (needsRootImports && this.usedPrecisionConsts.size > 0) {
            lines.push('');
            for (const c of [...this.usedPrecisionConsts].sort()) {
                lines.push(`use const ccxt\\${c};`);
            }
        }

        return lines;
    }

    private printClass(cls: IRClass): string {
        let extendsClause = '';
        if (this.mod.isWs) {
            const isOwnRest = !cls.superClass || cls.superClass === `${cls.name}Rest`;
            extendsClause = isOwnRest
                ? ` extends \\ccxt\\async\\${cls.name}`
                : ` extends \\ccxt\\pro\\${cls.superClass}`;
        } else if (cls.superClass) {
            extendsClause = ` extends ${cls.superClass}`;
        }

        const lines: string[] = [];
        if (this.phpAllowDynamicProperties) {
            lines.push('#[\\AllowDynamicProperties]');
        }
        lines.push(`class ${cls.name}${extendsClause} {`);

        const prevOverridden = this.overriddenShapeHelpers;
        this.overriddenShapeHelpers = this.computeOverriddenShapeHelpers(cls);
        const memberBlocks: string[] = [];
        try {
            for (const prop of cls.properties) {
                const staticKw = prop.isStatic ? 'static ' : '';
                const init = prop.initializer ? ` = ${this.printExpr(prop.initializer, 1)}` : '';
                memberBlocks.push(`${this.ind(1)}${prop.visibility} ${staticKw}$${this.formatIdent(prop.name)}${init};`);
            }
            if (cls.constructorDecl) {
                memberBlocks.push(this.printFunction(cls.constructorDecl, 1, true));
            }
            for (const m of cls.methods) {
                memberBlocks.push(this.printFunction(m, 1, true));
            }
        } finally {
            this.overriddenShapeHelpers = prevOverridden;
        }

        if (memberBlocks.length > 0) {
            lines.push(memberBlocks.join('\n\n'));
        }
        lines.push('}');
        return lines.join('\n');
    }

    private printFunction(fn: IRMethod, level: number, isMethod: boolean): string {
        const ind = this.ind(level);
        const phpName = fn.name === 'constructor' ? '__construct' : fn.snakeName;
        const isOverride = fn.isOverride || fn.baseParamTypes !== undefined;
        const paramStr = fn.params.map((p, idx) => this.printParam(p, isOverride, fn.baseParamTypes?.[idx])).join(', ');
        const visibility = isMethod ? `${fn.visibility} ` : '';
        const staticKw = isMethod && fn.isStatic ? 'static ' : '';
        const nonJsDoc = (fn.comments?.leading ?? [])
            .filter((c) => c.kind !== 'jsdoc')
            .map((c) => this.formatComment(c, level));

        // ReactPHP closure-wrapped async function/method (used for tests and examples)
        if (this.asyncMode && fn.isAsync && this.phpAsyncClosure) {
            this.usedReactAsync = true;
            const captureVars = fn.params.map((p) => `$${this.formatIdent(p.name)}`);
            const useClause = captureVars.length > 0 ? ` use (${captureVars.join(', ')})` : '';
            const retHint = this.omitTypeAnnotations ? undefined : this.formatReturnTypeHint(fn, true);
            const retClause = retHint ? `: ${retHint}` : '';
            const innerInd = this.ind(level + 1);
            const bodyLines = this.renderFunctionBodyLines(fn, level + 2);
            const lines = [
                ...nonJsDoc,
                `${ind}${visibility}${staticKw}function ${phpName}(${paramStr})${retClause} {`,
                `${innerInd}return Async\\async(function ()${useClause} {`,
                ...bodyLines,
                `${innerInd}}) ();`,
                `${ind}}`,
            ];
            return lines.join('\n');
        }

        // Flat async PHP hybrid pair when an async method awaits or can complete without throwing
        if (isMethod && this.asyncMode && fn.isAsync && (fn.hasAwait || !bodyAlwaysThrows(fn.body))) {
            this.usedReactAsync = true;
            const doMethod = `do_${phpName}`;
            const argVars = fn.params.map((p) => {
                const n = this.formatIdent(p.name);
                return p.isRest ? `...$${n}` : `$${n}`;
            }).join(', ');
            const retHint = this.omitTypeAnnotations ? undefined : this.formatReturnTypeHint(fn, true);
            const stubRet = retHint ? `: ${retHint}` : '';
            const stubLines = [
                ...nonJsDoc,
                `${ind}${visibility}${staticKw}function ${phpName}(${paramStr})${stubRet} {`,
                `${this.ind(level + 1)}return Async\\async(self::${doMethod}(...))(${argVars});`,
                `${ind}}`,
            ];

            const doVisibility = PHP_INNER_ASYNC_LAYER_METHODS.has(fn.name) ? 'protected' : 'private';
            const prevFlat = this.inFlatAsyncBody;
            this.inFlatAsyncBody = true;
            const bodyLines = this.renderFunctionBodyLines(fn, level + 1);
            this.inFlatAsyncBody = prevFlat;

            const doLines = [
                `${ind}${doVisibility} ${staticKw}function ${doMethod}(${paramStr}) {`,
                ...bodyLines,
                `${ind}}`,
            ];
            return `${stubLines.join('\n')}\n\n${doLines.join('\n')}`;
        }

        const retHint = this.omitTypeAnnotations ? undefined : this.formatReturnTypeHint(fn, false);
        const retClause = retHint ? `: ${retHint}` : '';
        const bodyLines = this.renderFunctionBodyLines(fn, level + 1);
        const lines = [
            ...nonJsDoc,
            `${ind}${visibility}${staticKw}function ${phpName}(${paramStr})${retClause} {`,
            ...bodyLines,
            `${ind}}`,
        ];
        return lines.join('\n');
    }

    private collectStmtsLocalNames(stmts: readonly IRStmt[], seed?: Set<string>): Set<string> {
        const names = seed ?? new Set<string>();
        walkIR(stmts, (node) => {
            switch (node.kind) {
            case 'varDecl':
                names.add(this.formatIdent(node.name));
                break;
            case 'varRef':
                names.add(this.formatIdent(node.name));
                break;
            case 'forRange':
            case 'forOf':
            case 'forIn':
                names.add(this.formatIdent(node.varName));
                break;
            case 'arrayDestructure':
                for (const t of node.targets) {
                    if (t !== null) names.add(this.formatIdent(t.name));
                }
                break;
            case 'objectDestructure':
                for (const t of node.targets) {
                    names.add(this.formatIdent(t.name));
                }
                break;
            case 'tryStmt':
                if (node.catchVar !== undefined) names.add(this.formatIdent(node.catchVar));
                break;
            case 'lambda':
                for (const p of node.params) {
                    names.add(this.formatIdent(p.name));
                }
                break;
            }
        });
        return names;
    }

    private collectFunctionLocalNames(fn: IRMethod): Set<string> {
        const names = new Set<string>();
        for (const p of fn.params) {
            names.add(this.formatIdent(p.name));
        }
        return this.collectStmtsLocalNames(fn.body, names);
    }

    private renderFunctionBodyLines(fn: IRMethod, level: number): string[] {
        const prevLocals = this.usedLocalNames;
        const prevInts = this.guaranteedIntVars;
        this.usedLocalNames = this.collectFunctionLocalNames(fn);
        this.guaranteedIntVars = new Set();
        try {
            const lines: string[] = [];
            for (const c of fn.comments?.leading ?? []) {
                if (c.kind === 'jsdoc') {
                    lines.push(this.formatJsDocComment(c, level));
                }
            }
            for (const stmt of fn.body) {
                const rendered = this.printStmt(stmt, level);
                if (rendered.length > 0) {
                    lines.push(rendered);
                }
            }
            return lines;
        } finally {
            this.usedLocalNames = prevLocals;
            this.guaranteedIntVars = prevInts;
        }
    }

    private printParam(p: IRParam, isOverride: boolean, baseParamType?: IRType): string {
        const variadic = p.isRest ? '...' : '';
        const pName = this.formatIdent(p.name);
        const isUntypedParamsBag = p.name === 'params' && p.defaultValue?.kind === 'dictLit';
        const isNarrowedOverrideParams = p.name === 'params' && p.defaultValue === undefined && isOverride;
        let hint = (this.omitTypeAnnotations || !p.hasExplicitType || isUntypedParamsBag || isNarrowedOverrideParams)
            ? undefined
            : this.formatParamTypeHint(p);
        if (hint !== undefined && isOverride && baseParamType !== undefined) {
            if (baseParamType.kind === 'any' || baseParamType.kind === 'union') {
                hint = 'mixed';
            } else if (baseParamType.kind === 'nullable') {
                hint = this.makePhpNullable(hint);
            }
        }
        const typed = hint ? `${hint} ${variadic}$${pName}` : `${variadic}$${pName}`;
        if (p.defaultValue !== undefined) {
            return `${typed} = ${this.printExpr(p.defaultValue, 0)}`;
        }
        return typed;
    }

    private makePhpNullable(phpType: string): string {
        if (!phpType || phpType === 'mixed' || phpType.startsWith('?')) {
            return phpType;
        }
        if (phpType.includes('|')) {
            return phpType.split('|').includes('null') ? phpType : `${phpType}|null`;
        }
        return `?${phpType}`;
    }

    private mapRawPhpType(raw: string, isParam: boolean, trackImports = true): string | undefined {
        const trimmed = raw.trim();
        if (trimmed === 'void') {
            return isParam ? undefined : 'void';
        }
        if (trimmed === 'never' || trimmed === 'undefined' || trimmed === 'null') {
            return undefined;
        }
        if (trimmed.includes('|')) {
            const parts = trimmed.split('|').map((s) => s.trim()).filter(Boolean);
            const nonNull = parts.filter((s) => s !== 'undefined' && s !== 'null');
            const hasNull = nonNull.length !== parts.length;
            if (nonNull.length === 1) {
                const inner = this.mapRawPhpType(nonNull[0], isParam, trackImports);
                if (!inner) return undefined;
                return hasNull ? this.makePhpNullable(inner) : inner;
            }
            if (isParam) {
                return 'mixed';
            }
            const mappedSet = new Set<string>();
            let nullable = hasNull;
            for (const part of nonNull) {
                const m = this.mapRawPhpType(part, false, trackImports);
                if (!m || m === 'mixed') {
                    return 'mixed';
                }
                if (m.startsWith('?')) {
                    nullable = true;
                    mappedSet.add(m.slice(1));
                } else if (m.includes('|')) {
                    for (const sub of m.split('|')) {
                        if (sub === 'null') nullable = true;
                        else mappedSet.add(sub);
                    }
                } else {
                    mappedSet.add(m);
                }
            }
            if (mappedSet.size === 1) {
                const only = [...mappedSet][0];
                return nullable ? this.makePhpNullable(only) : only;
            }
            if (nullable) {
                mappedSet.add('null');
            }
            return [...mappedSet].join('|');
        }
        if (isParam && trimmed === 'object[]') {
            return 'mixed';
        }
        if (trimmed.startsWith('[')) {
            return 'array';
        }
        if (trimmed.startsWith('Dictionary<') || trimmed === '{}') {
            return 'array';
        }
        if (Object.prototype.hasOwnProperty.call(CCXT_PHP_TYPES, trimmed)) {
            const mapped = CCXT_PHP_TYPES[trimmed];
            if (trackImports) {
                if (mapped === 'Client') this.usedWsInfra.add('Client');
                if (mapped === 'Precise') this.usedPrecise = true;
            }
            return mapped;
        }
        if (CCXT_PHP_ARRAY_REGEX.test(trimmed)) {
            return trimmed.endsWith(' | undefined') ? '?array' : 'array';
        }
        if (this.wsInfraSet.has(trimmed)) {
            if (trackImports) this.usedWsInfra.add(trimmed);
            return trimmed;
        }
        if (this.errorSet.has(trimmed)) {
            if (trackImports) this.usedErrors.add(trimmed);
            return trimmed;
        }
        return undefined;
    }

    private formatParamTypeHint(p: IRParam): string | undefined {
        const needsNull = p.defaultValue?.kind === 'nullLit'
            || isNullableType(p.type)
            || (p.defaultValue === undefined && p.isOptional && !p.isRest);
        let mapped: string | undefined;
        if (p.rawTypeName) {
            mapped = this.mapRawPhpType(p.rawTypeName, true);
        }
        if (mapped === undefined) {
            mapped = this.formatIRTypeToPhp(p.type, true);
        }
        if (!mapped) {
            return undefined;
        }
        return needsNull ? this.makePhpNullable(mapped) : mapped;
    }

    private baseReturnHintIsNonNullable(fn: IRMethod): boolean {
        if (fn.baseDeclaringClass === undefined) {
            return false;
        }
        if (
            (fn.baseDeclaringClass === 'BaseExchange' || fn.baseDeclaringClass === 'Exchange' || fn.baseDeclaringClass === 'PredictionExchange')
            && (fn.baseParams?.length ?? fn.params.length) > 0
        ) {
            return false;
        }
        if (fn.baseReturnType === undefined && fn.baseRawReturnTypeName === undefined) {
            return false;
        }
        const baseRaw = fn.baseRawReturnTypeName?.trim();
        const baseIsPromise = fn.baseReturnType?.kind === 'promise'
            || (baseRaw !== undefined && /^Promise<[\s\S]+>$/.test(baseRaw));
        if (this.asyncMode && baseIsPromise) {
            return false;
        }
        const baseUnwrapped = fn.baseReturnType?.kind === 'promise' ? fn.baseReturnType.inner : fn.baseReturnType;
        if (baseUnwrapped && isNullableType(baseUnwrapped)) {
            return false;
        }
        let baseMapped: string | undefined;
        if (baseRaw) {
            const baseInnerRaw = baseRaw.startsWith('Promise<') && baseRaw.endsWith('>')
                ? baseRaw.slice(8, -1).trim()
                : baseRaw;
            baseMapped = this.mapRawPhpType(baseInnerRaw, false, false);
        }
        if (baseMapped === undefined && baseUnwrapped !== undefined) {
            baseMapped = this.formatIRTypeToPhp(baseUnwrapped, false, false);
        }
        if (
            !baseMapped
            || baseMapped === 'mixed'
            || baseMapped === 'void'
            || baseMapped.startsWith('?')
            || baseMapped.split('|').includes('null')
        ) {
            return false;
        }
        return true;
    }

    private formatReturnTypeHint(fn: IRMethod, emitsPromiseWrapper = false): string | undefined {
        if (!fn.hasExplicitReturnType) {
            return undefined;
        }
        if (this.skipParameterizedReturnTypes && fn.params.length > 0) {
            return undefined;
        }
        const rawTrimmed = fn.rawReturnTypeName?.trim();
        const isPromiseRet = fn.returnType.kind === 'promise'
            || (rawTrimmed !== undefined && /^Promise<[\s\S]+>$/.test(rawTrimmed));
        if (this.asyncMode && isPromiseRet) {
            if (emitsPromiseWrapper || (!fn.isAsync && bodyHasValueReturn(fn.body))) {
                this.usedPromiseInterface = true;
                return this.inClassMethods ? '\\React\\Promise\\PromiseInterface' : 'PromiseInterface';
            }
            return undefined;
        }
        const unwrapped = fn.returnType.kind === 'promise' ? fn.returnType.inner : fn.returnType;
        if (unwrapped.kind === 'void') {
            return fn.isAsync ? undefined : 'void';
        }
        if (unwrapped.kind === 'never') {
            return undefined;
        }
        let mapped: string | undefined;
        if (rawTrimmed) {
            const innerRaw = rawTrimmed.startsWith('Promise<') && rawTrimmed.endsWith('>')
                ? rawTrimmed.slice(8, -1).trim()
                : rawTrimmed;
            mapped = this.mapRawPhpType(innerRaw, false);
        }
        if (mapped === undefined) {
            mapped = this.formatIRTypeToPhp(unwrapped, false);
        }
        if (!mapped || mapped === 'void' || mapped === 'mixed') {
            return mapped;
        }
        if ((isNullableType(unwrapped) || bodyReturnsNull(fn.body)) && !this.baseReturnHintIsNonNullable(fn)) {
            return this.makePhpNullable(mapped);
        }
        return mapped;
    }

    private formatIRTypeToPhp(t: IRType, allowMixed: boolean, trackImports = true): string | undefined {
        switch (t.kind) {
        case 'string': return 'string';
        case 'int': return 'int';
        case 'float': return 'float';
        case 'bool': return 'bool';
        case 'bytes': return 'string';
        case 'array':
        case 'tuple':
        case 'dict':
        case 'struct': return 'array';
        case 'class':
            if (t.name === 'Client' || this.wsInfraSet.has(t.name)) {
                if (trackImports) this.usedWsInfra.add(t.name);
                return t.name;
            }
            if (t.name === 'Precise') {
                if (trackImports) this.usedPrecise = true;
                return 'Precise';
            }
            if (this.errorSet.has(t.name) || t.name.endsWith('Error')) {
                if (trackImports && this.errorSet.has(t.name)) this.usedErrors.add(t.name);
                return t.name;
            }
            return allowMixed ? 'mixed' : undefined;
        case 'nullable': {
            const inner = this.formatIRTypeToPhp(t.inner, allowMixed, trackImports);
            return inner ? this.makePhpNullable(inner) : undefined;
        }
        case 'any':
            return allowMixed ? 'mixed' : undefined;
        case 'void':
        case 'never':
        case 'null':
        case 'promise':
        case 'union':
            return allowMixed ? 'mixed' : undefined;
        default:
            return assertNever(t, 'PhpPrinter.formatIRTypeToPhp');
        }
    }

    // -----------------------------------------------------------------------
    // Exhaustive Statement Printer
    // -----------------------------------------------------------------------

    private printStmt(stmt: IRStmt, level: number): string {
        const ind = this.ind(level);
        const leading = this.renderLeadingComments(stmt.comments, level);
        const trailing = this.renderTrailingComments(stmt.comments);
        const body = this.printStmtBody(stmt, level, ind, trailing);
        if (!body) {
            return leading;
        }
        return leading ? `${leading}\n${body}` : body;
    }

    private printStmtBody(stmt: IRStmt, level: number, ind: string, trailing: string): string {
        switch (stmt.kind) {
        case 'varDecl': {
            const varName = this.formatIdent(stmt.name);
            if (stmt.init === undefined) {
                return `${ind}$${varName} = null;${trailing}`;
            }
            if (
                this.scriptMode
                && stmt.init.kind === 'newExpr'
                && stmt.init.targetExpr?.kind === 'dictGet'
                && this.isCcxtNamespace(stmt.init.targetExpr.target)
            ) {
                const isPro = stmt.init.targetExpr.target.kind === 'propGet';
                const prefix = this.ccxtNewPrefix(isPro);
                const keyExpr = this.printExpr(stmt.init.targetExpr.key, level);
                const args = stmt.init.args.map((a) => this.printExpr(a, level)).join(', ');
                return `${ind}$exchange_class = ${escapePhpString(prefix)} . ${keyExpr};\n${ind}$${varName} = new $exchange_class(${args});${trailing}`;
            }
            return this.withStmtHoist(level, () => `${ind}$${varName} = ${this.printTopLevelRhs(stmt.init!, level)};${trailing}`);
        }

        case 'arrayDestructure': {
            const lhs = stmt.targets.map((t) => (t === null ? '' : `$${this.formatIdent(t.name)}`)).join(', ');
            return this.withStmtHoist(level, () => `${ind}list(${lhs}) = ${this.printExpr(stmt.init, level)};${trailing}`);
        }

        case 'objectDestructure': {
            return this.withStmtHoist(level, () => {
                const initCode = this.printExpr(stmt.init, level);
                return stmt.targets
                    .map((t) => `${ind}$${this.formatIdent(t.name)} = ${initCode}[${escapePhpString(t.key)}];`)
                    .join('\n');
            });
        }

        case 'assign': {
            return this.withStmtHoist(level, () => {
                const targetCode = this.printExpr(stmt.target, level);
                const targetInner = this.unwrapParensAndCasts(stmt.target);
                const isSimpleTarget = targetInner.kind === 'varRef'
                    || (targetInner.kind === 'propGet' && targetInner.target.kind === 'thisRef');
                let valueCode: string;
                if (isSimpleTarget) {
                    valueCode = this.printTopLevelRhs(stmt.value, level);
                } else if (this.isPureAssignTarget(stmt.target)) {
                    valueCode = this.withoutImpureHoist(() => this.printTopLevelRhs(stmt.value, level));
                } else {
                    valueCode = this.withoutHoist(() => this.printTopLevelRhs(stmt.value, level));
                }
                return `${ind}${targetCode} = ${valueCode};${trailing}`;
            });
        }

        case 'compoundAssign': {
            return this.withStmtHoist(level, () => {
                const t = this.printExpr(stmt.target, level);
                const v = this.isPureAssignTarget(stmt.target)
                    ? this.withoutImpureHoist(() => this.printExpr(stmt.value, level))
                    : this.withoutHoist(() => this.printExpr(stmt.value, level));
                if (stmt.op === 'mod') {
                    return `${ind}${t} = fmod(${t}, ${v});${trailing}`;
                }
                const opMap: Record<Exclude<typeof stmt.op, 'mod'>, string> = {
                    numAdd: '+=',
                    strConcat: '.=',
                    sub: '-=',
                    mul: '*=',
                    div: '/=',
                };
                return `${ind}${t} ${opMap[stmt.op]} ${v};${trailing}`;
            });
        }

        case 'exprStmt':
            return this.withStmtHoist(level, () => `${ind}${this.printTopLevelExprStmt(stmt.expr, level)};${trailing}`);

        case 'returnStmt':
            return stmt.value !== undefined
                ? this.withStmtHoist(level, () => `${ind}return ${this.printTopLevelRhs(stmt.value!, level)};${trailing}`)
                : `${ind}return;${trailing}`;

        case 'throwStmt':
            return this.withStmtHoist(level, () => `${ind}throw ${this.printExpr(stmt.expr, level)};${trailing}`);

        case 'ifStmt':
            return this.printIfStmt(stmt, level, false);

        case 'forRange': {
            const v = `$${this.formatIdent(stmt.varName)}`;
            const start = this.withoutHoist(() => this.printExpr(stmt.start, level));
            const end = this.withoutHoist(() => this.printExpr(stmt.end, level));
            const cmp = stmt.direction === 'up'
                ? (stmt.inclusive ? '<=' : '<')
                : (stmt.inclusive ? '>=' : '>');
            const isUnit = stmt.step.kind === 'intLit' && stmt.step.value === 1;
            const step = isUnit
                ? (stmt.direction === 'up' ? `${v}++` : `${v}--`)
                : `${v} ${stmt.direction === 'up' ? '+=' : '-='} ${this.withoutHoist(() => this.printExpr(stmt.step, level))}`;
            const isSafeIntLoop = stmt.start.kind === 'intLit'
                && stmt.step.kind === 'intLit'
                && !bodyAssignsVar(stmt.body, stmt.varName);
            const hadInt = this.guaranteedIntVars.has(stmt.varName);
            if (isSafeIntLoop) {
                this.guaranteedIntVars.add(stmt.varName);
            }
            let body: string;
            try {
                body = this.printBlockStmts(stmt.body, level + 1);
            } finally {
                if (isSafeIntLoop && !hadInt) {
                    this.guaranteedIntVars.delete(stmt.varName);
                }
            }
            return `${ind}for (${v} = ${start}; ${v} ${cmp} ${end}; ${step}) {${trailing}\n${body}${body ? '\n' : ''}${ind}}`;
        }

        case 'forLoop': {
            const initPart = stmt.init ? this.withoutHoist(() => this.printForHeaderStmt(stmt.init!)) : '';
            const condPart = stmt.cond ? this.withoutHoist(() => this.printExpr(stmt.cond!, level)) : '';
            const updPart = stmt.update ? this.withoutHoist(() => this.printExpr(stmt.update!, level)) : '';
            const body = this.printBlockStmts(stmt.body, level + 1);
            return `${ind}for (${initPart}; ${condPart}; ${updPart}) {${trailing}\n${body}${body ? '\n' : ''}${ind}}`;
        }

        case 'forOf': {
            const { preamble, value: iter } = this.captureHoist(level, () => this.printExpr(stmt.iterable, level));
            const body = this.printBlockStmts(stmt.body, level + 1);
            const loop = `${ind}foreach (${iter} as $${this.formatIdent(stmt.varName)}) {${trailing}\n${body}${body ? '\n' : ''}${ind}}`;
            return preamble.length > 0 ? `${preamble.join('\n')}\n${loop}` : loop;
        }

        case 'forIn': {
            const { preamble, value: obj } = this.captureHoist(level, () => this.printExpr(stmt.object, level));
            const body = this.printBlockStmts(stmt.body, level + 1);
            const loop = `${ind}foreach (${obj} as $${this.formatIdent(stmt.varName)} => $_) {${trailing}\n${body}${body ? '\n' : ''}${ind}}`;
            return preamble.length > 0 ? `${preamble.join('\n')}\n${loop}` : loop;
        }

        case 'whileStmt': {
            const cond = this.withoutHoist(() => this.printCondition(stmt.cond, level));
            const body = this.printBlockStmts(stmt.body, level + 1);
            return `${ind}while (${cond}) {${trailing}\n${body}${body ? '\n' : ''}${ind}}`;
        }

        case 'switchStmt': {
            const { preamble, value: discr } = this.captureHoist(level, () => this.printExpr(stmt.discr, level));
            const out: string[] = [`${ind}switch (${discr}) {`];
            for (const c of stmt.cases) {
                const caseInd = this.ind(level + 1);
                const header = c.test === undefined
                    ? `${caseInd}default:`
                    : `${caseInd}case ${this.withoutHoist(() => this.printExpr(c.test!, level))}:`;
                const body = this.printBlockStmts(c.body, level + 2);
                out.push(body ? `${header}\n${body}` : header);
            }
            out.push(`${ind}}`);
            const sw = out.join('\n');
            return preamble.length > 0 ? `${preamble.join('\n')}\n${sw}` : sw;
        }

        case 'tryStmt': {
            const tryBody = this.printBlockStmts(stmt.tryBody, level + 1);
            let out = `${ind}try {\n${tryBody}${tryBody ? '\n' : ''}${ind}}`;
            if (stmt.catchBody !== undefined) {
                const v = this.formatIdent(stmt.catchVar ?? 'e');
                const catchType = this.phpCatchThrowable ? '\\Throwable' : 'Exception';
                const catchBody = this.printBlockStmts(stmt.catchBody, level + 1);
                out += ` catch (${catchType} $${v}) {\n${catchBody}${catchBody ? '\n' : ''}${ind}}`;
            }
            if (stmt.finallyBody !== undefined) {
                const finBody = this.printBlockStmts(stmt.finallyBody, level + 1);
                out += ` finally {\n${finBody}${finBody ? '\n' : ''}${ind}}`;
            }
            return out;
        }

        case 'breakStmt':
            return `${ind}break;${trailing}`;

        case 'continueStmt':
            return `${ind}continue;${trailing}`;

        case 'blockStmt': {
            const body = this.printBlockStmts(stmt.body, level + 1);
            return `${ind}{\n${body}${body ? '\n' : ''}${ind}}`;
        }

        case 'commentStmt':
            return '';

        default:
            return assertNever(stmt, 'PhpPrinter.printStmtBody');
        }
    }

    private printForHeaderStmt(stmt: IRStmt): string {
        if (stmt.kind === 'varDecl' && stmt.init) {
            return `$${this.formatIdent(stmt.name)} = ${this.printExpr(stmt.init, 0)}`;
        }
        if (stmt.kind === 'assign') {
            return `${this.printExpr(stmt.target, 0)} = ${this.printExpr(stmt.value, 0)}`;
        }
        if (stmt.kind === 'exprStmt') {
            return this.printExpr(stmt.expr, 0);
        }
        return '';
    }

    private printCondition(expr: IRExpr, level: number): string {
        let inner = expr;
        while (inner.kind === 'paren' || inner.kind === 'cast') {
            inner = inner.expr;
        }
        if (inner.kind === 'methodCall') {
            const lowered = this.tryPrintShapeHelper(inner, level, true);
            if (lowered !== undefined) {
                return lowered;
            }
        }
        if (inner.kind === 'compare') {
            const lowered = this.tryPrintSafeBoolCompare(inner, level, true);
            if (lowered !== undefined) {
                return lowered;
            }
        }
        const rendered = this.printExpr(inner, level);
        if (
            (inner.kind === 'dictHasKey' && inner.target.kind !== 'thisRef')
            || (inner.kind === 'typeCheck' && !inner.negated && (inner.check === 'isArray' || inner.check === 'isNumber'))
        ) {
            return rendered.slice(1, -1);
        }
        return rendered;
    }

    private printIfStmt(
        stmt: Extract<IRStmt, { kind: 'ifStmt' }>,
        level: number,
        isElseIf: boolean,
    ): string {
        const ind = this.ind(level);
        let preamble: string[] = [];
        let cond: string;
        if (isElseIf) {
            cond = this.withoutHoist(() => this.printCondition(stmt.cond, level));
        } else {
            const captured = this.captureHoist(level, () => this.printCondition(stmt.cond, level));
            preamble = captured.preamble;
            cond = captured.value;
        }
        const thenBody = this.printBlockStmts(stmt.thenBody, level + 1);
        const prefix = isElseIf ? ' elseif' : `${ind}if`;
        let out = `${prefix} (${cond}) {\n${thenBody}${thenBody ? '\n' : ''}${ind}}`;
        if (stmt.elseBody !== undefined && stmt.elseBody.length > 0) {
            if (
                stmt.elseBody.length === 1
                && stmt.elseBody[0].kind === 'ifStmt'
                && !stmt.elseBody[0].comments?.leading?.length
            ) {
                out += this.printIfStmt(stmt.elseBody[0], level, true);
            } else {
                const elseBody = this.printBlockStmts(stmt.elseBody, level + 1);
                out += ` else {\n${elseBody}${elseBody ? '\n' : ''}${ind}}`;
            }
        }
        return preamble.length > 0 ? `${preamble.join('\n')}\n${out}` : out;
    }

    private printBlockStmts(stmts: IRStmt[], level: number): string {
        return stmts.map((s) => this.printStmt(s, level)).filter((s) => s.length > 0).join('\n');
    }

    // -----------------------------------------------------------------------
    // Exhaustive Expression Printer
    // -----------------------------------------------------------------------

    private printExpr(expr: IRExpr, level: number): string {
        switch (expr.kind) {
        case 'strLit':
            return escapePhpString(expr.value);

        case 'intLit':
            return expr.raw ?? String(expr.value);

        case 'floatLit':
            return expr.raw ?? String(expr.value);

        case 'boolLit':
            return expr.value ? 'true' : 'false';

        case 'nullLit':
            return 'null';

        case 'arrayLit':
            return this.withoutHoist(() => this.printArrayLit(expr, level));

        case 'dictLit':
            return this.withoutHoist(() => this.printDictLit(expr, level));

        case 'varRef': {
            if (expr.cryptoAlgo !== undefined) {
                return escapeSingleQuoted(expr.cryptoAlgo);
            }
            if (expr.name === 'MAX_SAFE_INTEGER') {
                return 'PHP_INT_MAX';
            }
            if (this.restExchangeMap.has(expr.name)) {
                return `\\ccxt\\async\\${this.restExchangeMap.get(expr.name)}`;
            }
            if (expr.isErrorClass || this.errorSet.has(expr.name)) {
                return `'\\\\ccxt\\\\${expr.name}'`;
            }
            if (this.precisionConstSet.has(expr.name)) {
                this.usedPrecisionConsts.add(expr.name);
                return expr.name;
            }
            if (expr.name === 'Precise') {
                this.usedPrecise = true;
                return 'Precise';
            }
            if (this.wsInfraSet.has(expr.name)) {
                this.usedWsInfra.add(expr.name);
                return expr.name;
            }
            if (expr.isClassOrConst) {
                return expr.name;
            }
            return `$${this.formatIdent(expr.name)}`;
        }

        case 'thisRef':
            return '$this';

        case 'propGet': {
            if (expr.isMethodRef && expr.target.kind === 'thisRef') {
                const snake = expr.snakeProp ?? irUnCamelCase(expr.prop);
                return `array($this, ${escapeSingleQuoted(snake)})`;
            }
            if (this.scriptMode && expr.target.kind === 'varRef' && expr.target.name === 'ccxt' && expr.prop === 'version') {
                return '\\ccxt\\Exchange::VERSION';
            }
            return `${this.printExpr(expr.target, level)}->${this.formatProp(expr.prop, expr.target)}`;
        }

        case 'propSet': {
            const [target, val] = this.printOrderedExprs([expr.target, expr.value], level);
            return `${target}->${this.formatProp(expr.prop, expr.target)} = ${val}`;
        }

        case 'strConcat': {
            const [l, r] = this.printOrderedExprs([expr.left, expr.right], level);
            return `${l} . ${r}`;
        }

        case 'numAdd': {
            const [l, r] = this.printOrderedExprs([expr.left, expr.right], level);
            return `${l} + ${r}`;
        }

        case 'strLen':
            return `mb_strlen(${this.printExpr(expr.target, level)})`;

        case 'bytesLen':
            return `strlen(${this.printExpr(expr.target, level)})`;

        case 'arrLen':
        case 'dictLen': {
            if (expr.target.kind === 'dictKeys') {
                const innerExpr = expr.target.target;
                const inner = this.printExpr(innerExpr, level);
                const k = innerExpr.type.kind;
                if (k === 'dict' || k === 'struct' || k === 'array' || k === 'tuple') {
                    return `count(${inner})`;
                }
                return `(is_array(${inner}) ? count(${inner}) : 0)`;
            }
            return `count(${this.printExpr(expr.target, level)})`;
        }

        case 'strSlice': {
            if (expr.end === undefined) {
                const [target, start] = this.printOrderedExprs([expr.target, expr.start], level);
                return `mb_substr(${target}, ${start})`;
            }
            const [target, start, end] = this.printOrderedExprs([expr.target, expr.start, expr.end], level);
            if (expr.start.kind === 'intLit' && expr.start.value === 0) {
                return `mb_substr(${target}, 0, ${end})`;
            }
            return `mb_substr(${target}, ${start}, ${end} - ${start})`;
        }

        case 'arrSlice': {
            if (expr.end === undefined) {
                const [target, start] = this.printOrderedExprs([expr.target, expr.start], level);
                return `array_slice(${target}, ${start})`;
            }
            const [target, start, end] = this.printOrderedExprs([expr.target, expr.start, expr.end], level);
            if (expr.start.kind === 'intLit' && expr.start.value === 0) {
                return `array_slice(${target}, 0, ${end})`;
            }
            return `array_slice(${target}, ${start}, ${end} - ${start})`;
        }

        case 'bytesSlice': {
            if (expr.end === undefined) {
                const [target, start] = this.printOrderedExprs([expr.target, expr.start], level);
                return `substr(${target}, ${start})`;
            }
            const [target, start, end] = this.printOrderedExprs([expr.target, expr.start, expr.end], level);
            return `substr(${target}, ${start}, ${end} - ${start})`;
        }

        case 'dictGet': {
            if (expr.target.kind === 'thisRef') {
                const k = this.printExpr(expr.key, level);
                return expr.key.kind === 'varRef' ? `$this->${k}` : `$this->{${k}}`;
            }
            const [t, k] = this.printOrderedExprs([expr.target, expr.key], level);
            return `${t}[${k}]`;
        }

        case 'arrGet':
        case 'strGet': {
            const [t, idx] = this.printOrderedExprs([expr.target, expr.index], level);
            return `${t}[${idx}]`;
        }

        case 'dictSet': {
            if (expr.target.kind === 'thisRef') {
                const [k, v] = this.printOrderedExprs([expr.key, expr.value], level);
                const prop = expr.key.kind === 'varRef' ? `$this->${k}` : `$this->{${k}}`;
                return `${prop} = ${v}`;
            }
            const [t, k, v] = this.printOrderedExprs([expr.target, expr.key, expr.value], level);
            return `${t}[${k}] = ${v}`;
        }

        case 'arrSet': {
            const [t, idx, v] = this.printOrderedExprs([expr.target, expr.index, expr.value], level);
            return `${t}[${idx}] = ${v}`;
        }

        case 'strIncludes': {
            const [t, s] = this.printOrderedExprs([expr.target, expr.search], level);
            return `str_contains(${t}, ${s})`;
        }

        case 'arrIncludes': {
            const [t, item] = this.printOrderedExprs([expr.target, expr.item], level);
            return `in_array(${item}, ${t})`;
        }

        case 'dictHasKey': {
            if (expr.target.kind === 'thisRef') {
                return `property_exists($this, ${this.printExpr(expr.key, level)})`;
            }
            const [k, t] = this.printOrderedExprs([expr.key, expr.target], level);
            let keyExpr: string;
            if (expr.key.kind === 'strLit' || expr.key.kind === 'intLit') {
                keyExpr = k;
            } else if (expr.key.kind === 'ternary' || expr.key.kind === 'nullishCoalesce') {
                keyExpr = `(${k}) ?? ''`;
            } else {
                keyExpr = `${k} ?? ''`;
            }
            return `(is_array(${t}) && array_key_exists(${keyExpr}, ${t}))`;
        }

        case 'strIndexOf': {
            const [t, s] = this.printOrderedExprs([expr.target, expr.search], level);
            return `mb_strpos(${t}, ${s})`;
        }

        case 'arrIndexOf': {
            const [t, item] = this.printOrderedExprs([expr.target, expr.item], level);
            return `array_search(${item}, ${t})`;
        }

        case 'strSplit': {
            if (expr.sep.kind === 'strLit' && expr.sep.value === '') {
                return `str_split(${this.printExpr(expr.target, level)})`;
            }
            const [t, sep] = this.printOrderedExprs([expr.target, expr.sep], level);
            return `explode(${sep}, ${t})`;
        }

        case 'arrJoin': {
            const [t, sep] = this.printOrderedExprs([expr.target, expr.sep], level);
            return `implode(${sep}, ${t})`;
        }

        case 'strReplace':
        case 'strReplaceAll': {
            const [t, search, rep] = this.printOrderedExprs([expr.target, expr.search, expr.replacement], level);
            return `str_replace(${search}, ${rep}, ${t})`;
        }

        case 'strTrim':
            return `trim(${this.printExpr(expr.target, level)})`;

        case 'strToLower':
            return `strtolower(${this.printExpr(expr.target, level)})`;

        case 'strToUpper':
            return `strtoupper(${this.printExpr(expr.target, level)})`;

        case 'strStartsWith': {
            const [t, p] = this.printOrderedExprs([expr.target, expr.prefix], level);
            return `str_starts_with(${t}, ${p})`;
        }

        case 'strEndsWith': {
            const [t, s] = this.printOrderedExprs([expr.target, expr.suffix], level);
            return `str_ends_with(${t}, ${s})`;
        }

        case 'strPadStart': {
            const [t, len, pad] = this.printOrderedExprs([expr.target, expr.length, expr.padChar], level);
            return `str_pad(${t}, ${len}, ${pad}, STR_PAD_LEFT)`;
        }

        case 'strPadEnd': {
            const [t, len, pad] = this.printOrderedExprs([expr.target, expr.length, expr.padChar], level);
            return `str_pad(${t}, ${len}, ${pad}, STR_PAD_RIGHT)`;
        }

        case 'toString':
            return `((string) ${this.printExpr(expr.target, level)})`;

        case 'arrPush': {
            const [t, item] = this.printOrderedExprs([expr.target, expr.item], level);
            return `${t}[] = ${item}`;
        }

        case 'arrPop':
            return `array_pop(${this.printExpr(expr.target, level)})`;

        case 'arrShift':
            return `array_shift(${this.printExpr(expr.target, level)})`;

        case 'arrReverse': {
            const t = this.printExpr(expr.target, level);
            return `${t} = array_reverse(${t})`;
        }

        case 'arrConcat': {
            const [t, other] = this.printOrderedExprs([expr.target, expr.other], level);
            return `array_merge(${t}, ${other})`;
        }

        case 'dictKeys': {
            const t = this.printExpr(expr.target, level);
            return `(is_array(${t}) ? array_keys(${t}) : array())`;
        }

        case 'dictValues': {
            const t = this.printExpr(expr.target, level);
            return `(is_array(${t}) ? array_values(${t}) : array())`;
        }

        case 'dictDelete': {
            const [t, k] = this.printOrderedExprs([expr.target, expr.key], level);
            return `unset(${t}[${k}])`;
        }

        case 'jsonParse':
            return `json_decode(${this.printExpr(expr.arg, level)}, $as_associative_array = true)`;

        case 'jsonStringify':
            return `json_encode(${this.printExpr(expr.arg, level)})`;

        case 'promiseAll': {
            const arg = this.printExpr(expr.arg, level);
            if (this.asyncMode) {
                this.usedReactPromise = true;
                return `Promise\\all(${arg})`;
            }
            return arg;
        }

        case 'mathUnary': {
            const a = this.printExpr(expr.arg, level);
            const op = expr.op;
            switch (op) {
            case 'floor': return `((int) floor(${a}))`;
            case 'ceil': return `((int) ceil(${a}))`;
            case 'round': return `((int) round(${a}))`;
            case 'abs': return `abs(${a})`;
            case 'log': return `log(${a})`;
            case 'sqrt': return `sqrt(${a})`;
            case 'trunc': return `((int) ${a})`;
            default: return assertNever(op, 'PhpPrinter.mathUnary');
            }
        }

        case 'mathBinary': {
            const [l, r] = this.printOrderedExprs([expr.left, expr.right], level);
            const op = expr.op;
            switch (op) {
            case 'min': return `min(${l}, ${r})`;
            case 'max': return `max(${l}, ${r})`;
            case 'pow': return `pow(${l}, ${r})`;
            default: return assertNever(op, 'PhpPrinter.mathBinary');
            }
        }

        case 'parseInt': {
            if (expr.radix !== undefined) {
                const [a, rad] = this.printOrderedExprs([expr.arg, expr.radix], level);
                return `intval(${a}, ${rad})`;
            }
            return `intval(${this.printExpr(expr.arg, level)})`;
        }

        case 'parseFloat':
            return `floatval(${this.printExpr(expr.arg, level)})`;

        case 'dateNow':
            return 'round(microtime(true) * 1000)';

        case 'numberIsInteger':
            return `is_int(${this.printExpr(expr.arg, level)})`;

        case 'typeCheck': {
            const t = this.printExpr(expr.target, level);
            const bang = expr.negated ? '!' : '';
            switch (expr.check) {
            case 'isArray': return `${bang}(gettype(${t}) === 'array' && array_is_list(${t}))`;
            case 'isString': return `${bang}is_string(${t})`;
            case 'isNumber': return `${bang}(is_int(${t}) || is_float(${t}))`;
            case 'isBool': return `${bang}is_bool(${t})`;
            case 'isDict': return `${bang}is_array(${t})`;
            case 'isNull': return `${t} ${expr.negated ? '!==' : '==='} null`;
            case 'instanceOf': {
                const clsName = expr.className ?? 'Exception';
                if (this.errorSet.has(clsName)) this.usedErrors.add(clsName);
                else if (this.wsInfraSet.has(clsName)) this.usedWsInfra.add(clsName);
                else if (clsName === 'Precise') this.usedPrecise = true;
                return expr.negated ? `!(${t} instanceof ${clsName})` : `${t} instanceof ${clsName}`;
            }
            default: return assertNever(expr.check, 'PhpPrinter.typeCheck');
            }
        }

        case 'compare': {
            // PHP mb_strpos / array_search return `false` when not found (never -1)
            const idxCheck = this.tryPrintIndexOfCompare(expr, level);
            if (idxCheck !== undefined) {
                return idxCheck;
            }
            const safeBoolCmp = this.tryPrintSafeBoolCompare(expr, level, false);
            if (safeBoolCmp !== undefined) {
                return safeBoolCmp;
            }
            if (expr.op === 'eq' || expr.op === 'neq') {
                const bang = expr.op === 'neq' ? '!' : '';
                const { left, right } = expr;
                // A string-valued typeCheck is the raw typeof expression, not a boolean predicate.
                if (left.kind === 'typeCheck' && left.type.kind === 'string' && right.kind === 'strLit' && right.value === 'function') {
                    return `${bang}is_callable(${this.printExpr(left.target, level)})`;
                }
                // Match both PHP number representations without coercing null, booleans or strings.
                const value = left.type.kind === 'float' ? left : right;
                const literal = this.evalIntConstant(value === left ? right : left);
                if (value.type.kind === 'float' && literal !== undefined && Number.isSafeInteger(literal)) {
                    return `${bang}in_array(${this.printExpr(value, level)}, array(${literal}, ${literal}.0), true)`;
                }
            }
            const [l, r] = this.printOrderedExprs([expr.left, expr.right], level);
            const opMap: Record<typeof expr.op, string> = {
                eq: '===',
                neq: '!==',
                lt: '<',
                lte: '<=',
                gt: '>',
                gte: '>=',
            };
            return `${l} ${opMap[expr.op]} ${r}`;
        }

        case 'arith': {
            if (expr.op === 'neg') return `-${this.printExpr(expr.left, level)}`;
            if (expr.op === 'pos') return `+${this.printExpr(expr.left, level)}`;
            if (expr.op === 'bitNot') return `~${this.printExpr(expr.left, level)}`;
            const [l, r] = expr.right
                ? this.printOrderedExprs([expr.left, expr.right], level)
                : [this.printExpr(expr.left, level), '0'];
            if (expr.op === 'mod') {
                return `fmod(${l}, ${r})`;
            }
            const opMap: Record<Exclude<typeof expr.op, 'neg' | 'pos' | 'bitNot' | 'mod'>, string> = {
                sub: '-',
                mul: '*',
                div: '/',
                pow: '**',
                bitAnd: '&',
                bitOr: '|',
                bitXor: '^',
                shl: '<<',
                shr: '>>',
                ushr: '>>',
            };
            return `${l} ${opMap[expr.op]} ${r}`;
        }

        case 'update': {
            const op = expr.op === 'inc' ? '++' : '--';
            const operand = this.printExpr(expr.operand, level);
            return expr.prefix ? `${op}${operand}` : `${operand}${op}`;
        }

        case 'logical': {
            const l = this.printExpr(expr.left, level);
            if (expr.op === 'not') {
                return `!${l}`;
            }
            const r = expr.right ? this.withoutHoist(() => this.printExpr(expr.right!, level)) : '';
            return `${l} ${expr.op === 'and' ? '&&' : '||'} ${r}`;
        }

        case 'truthy':
            return `((bool) ${this.printExpr(expr.expr, level)})`;

        case 'nullishCoalesce': {
            const l = this.printExpr(expr.left, level);
            const r = this.withoutHoist(() => this.printExpr(expr.right, level));
            return `${l} ?? ${r}`;
        }

        case 'methodCall': {
            if (expr.receiver.kind === 'thisRef') {
                const loweredShape = this.tryPrintShapeHelper(expr, level, false);
                if (loweredShape !== undefined) {
                    return loweredShape;
                }
                const parts = this.printOrderedExprs(expr.args, level);
                const args = parts.join(', ');
                if (PHP_CALLABLE_PROPS.has(expr.method)) {
                    return `($this->${expr.method})(${args})`;
                }
                switch (expr.method) {
                case 'binaryConcat':
                    if (!parts.length) return "''";
                    if (parts.length === 1) return this.groupOperand(expr.args[0], parts[0]);
                    return `(${parts.map((p, i) => this.groupOperand(expr.args[i], p)).join(' . ')})`;
                case 'inArray':
                    return `in_array(${args}, true)`;
                case 'arrayConcat': {
                    // Untyped response fields may be non-arrays as well as null. Filter once,
                    // just like Exchange::array_concat, without repeating a getter or call.
                    if (expr.args.some((a) => !isArrayIRType(a.type) && a.type.kind !== 'null')) {
                        return `array_merge(...array_filter(array(${args}), 'is_array'))`;
                    }
                    const arrays = parts.map((p, i) => isNullableType(expr.args[i].type)
                        ? `(${this.groupOperand(expr.args[i], p)} ?? array())` : p);
                    return `array_merge(${arrays.join(', ')})`;
                }
                case 'arraySlice':
                    return this.printArraySlice(expr.args, parts);
                case 'sum': {
                    if (!parts.length) return '0';
                    if (expr.args.some((a) => !isNumericType(a.type) && a.type.kind !== 'null')) {
                        return `array_sum(array_filter(array(${args}), 'is_numeric'))`;
                    }
                    const terms = parts.map((p, i) => {
                        const value = this.groupOperand(expr.args[i], p);
                        return isNullableType(expr.args[i].type) ? `(${value} ?? 0)` : value;
                    });
                    return `(${terms.join(' + ')})`;
                }
                }
                if (Object.prototype.hasOwnProperty.call(PHP_THIS_CALL_ALIASES, expr.method)) {
                    return `${PHP_THIS_CALL_ALIASES[expr.method]}(${args})`;
                }
                const mName = expr.isImplicitApi ? expr.method : expr.snakeMethod;
                return `$this->${mName}(${args})`;
            }
            if (this.scriptMode) {
                if (
                    expr.receiver.kind === 'varRef'
                    && expr.receiver.name === 'console'
                    && (expr.method === 'log' || expr.method === 'warn' || expr.method === 'error')
                ) {
                    const args = this.printOrderedExprs(expr.args, level).join(', ');
                    return `var_dump(${args})`;
                }
                if (expr.method === 'jsonStringifyWithNull') {
                    const args = this.printOrderedExprs(expr.args, level).join(', ');
                    return `json_encode(${args})`;
                }
                if (expr.receiver.kind === 'varRef' && expr.receiver.name === 'testSharedMethods') {
                    const args = this.printOrderedExprs(expr.args, level).join(', ');
                    return `${expr.snakeMethod}(${args})`;
                }
            }
            const [recv, ...parts] = this.printOrderedExprs([expr.receiver, ...expr.args], level);
            const args = parts.join(', ');
            const mName = this.uncamelcaseIdentifiers ? expr.snakeMethod : expr.method;
            return `${recv}->${mName}(${args})`;
        }

        case 'superCall': {
            const args = this.printOrderedExprs(expr.args, level).join(', ');
            const mName = expr.method === 'constructor' ? '__construct' : expr.snakeMethod;
            return `parent::${mName}(${args})`;
        }

        case 'staticCall': {
            if (expr.className === 'Precise') {
                this.usedPrecise = true;
            }
            const args = this.printOrderedExprs(expr.args, level).join(', ');
            const mName = expr.className === 'Precise' ? expr.snakeMethod : expr.method;
            return `${expr.className}::${mName}(${args})`;
        }

        case 'funcCall': {
            const args = this.printOrderedExprs(expr.args, level).join(', ');
            return `${expr.snakeName}(${args})`;
        }

        case 'dynamicCall': {
            if (
                this.scriptMode
                && expr.callee.kind === 'dictGet'
                && expr.callee.target.kind === 'varRef'
                && expr.callee.target.name === 'exchange'
            ) {
                const recv = this.printExpr(expr.callee.target, level);
                const key = this.printExpr(expr.callee.key, level);
                const args = this.withoutHoist(() => expr.args.map((a) => this.printExpr(a, level))).join(', ');
                return expr.callee.key.kind === 'varRef'
                    ? `${recv}->${key}(${args})`
                    : `${recv}->{${key}}(${args})`;
            }
            const [callee, ...argParts] = this.printOrderedExprs([expr.callee, ...expr.args], level);
            return `${callee}(${argParts.join(', ')})`;
        }

        case 'newExpr': {
            if (expr.targetExpr !== undefined) {
                if (this.scriptMode && expr.targetExpr.kind === 'propGet' && this.isCcxtNamespace(expr.targetExpr.target)) {
                    const isPro = expr.targetExpr.target.kind === 'propGet';
                    const prefix = this.ccxtNewPrefix(isPro);
                    const args = this.printOrderedExprs(expr.args, level).join(', ');
                    return `new ${prefix}${expr.targetExpr.prop}(${args})`;
                }
                const [target, ...argParts] = this.printOrderedExprs([expr.targetExpr, ...expr.args], level);
                return `new ${target}(${argParts.join(', ')})`;
            }
            const args = this.printOrderedExprs(expr.args, level).join(', ');
            if (this.restExchangeMap.has(expr.className)) {
                return `new \\ccxt\\async\\${this.restExchangeMap.get(expr.className)}(${args})`;
            }
            const cls = expr.className === 'Error' ? (this.scriptMode ? '\\Exception' : 'Exception') : expr.className;
            if (this.errorSet.has(cls)) this.usedErrors.add(cls);
            else if (this.wsInfraSet.has(cls)) this.usedWsInfra.add(cls);
            else if (cls === 'Precise') this.usedPrecise = true;
            return `new ${cls}(${args})`;
        }

        case 'awaitExpr': {
            if (!this.asyncMode) {
                return this.printExpr(expr.expr, level);
            }
            // Collapse sequential awaits on base HTTP chain inside flat do_* bodies
            if (
                this.inFlatAsyncBody
                && expr.expr.kind === 'methodCall'
                && expr.expr.receiver.kind === 'thisRef'
                && PHP_INNER_ASYNC_LAYER_METHODS.has(expr.expr.method)
            ) {
                const args = this.printOrderedExprs(expr.expr.args, level).join(', ');
                return `$this->do_${expr.expr.snakeMethod}(${args})`;
            }
            this.usedReactAsync = true;
            return `Async\\await(${this.printExpr(expr.expr, level)})`;
        }

        case 'ternary': {
            const cond = this.printExpr(expr.cond, level);
            const t = this.withoutHoist(() => this.printExpr(expr.thenExpr, level));
            const f = this.withoutHoist(() => this.printExpr(expr.elseExpr, level));
            return `${cond} ? ${t} : ${f}`;
        }

        case 'cast':
            return this.printExpr(expr.expr, level);

        case 'paren': {
            const inner = this.unwrapParensAndCasts(expr.expr);
            if (inner.kind === 'dictHasKey') {
                return this.printExpr(expr.expr, level);
            }
            if (inner.kind === 'methodCall') {
                const lowered = this.tryPrintShapeHelper(inner, level, false);
                if (lowered !== undefined) {
                    return lowered;
                }
            }
            if (inner.kind === 'compare') {
                const lowered = this.tryPrintSafeBoolCompare(inner, level, false);
                if (lowered !== undefined) {
                    return lowered;
                }
            }
            return `(${this.printExpr(expr.expr, level)})`;
        }

        case 'lambda': {
            const params = expr.params.map((p) => `$${this.formatIdent(p.name)}`).join(', ');
            if (Array.isArray(expr.body)) {
                const body = this.withoutHoist(() => this.printBlockStmts(expr.body as IRStmt[], level + 1));
                return `function (${params}) {\n${body}${body ? '\n' : ''}${this.ind(level)}}`;
            }
            return `fn (${params}) => ${this.withoutHoist(() => this.printExpr(expr.body as IRExpr, level))}`;
        }

        default:
            return assertNever(expr, 'PhpPrinter.printExpr');
        }
    }

    private captureHoist<T>(level: number, render: () => T): { preamble: string[]; value: T } {
        const prevPreamble = this.hoistedPreamble;
        const prevLevel = this.hoistedLevel;
        const prevUsed = this.hoistedTempsUsed;
        const prevAllowImpure = this.hoistAllowImpure;
        const preamble: string[] = [];
        this.hoistedPreamble = preamble;
        this.hoistedLevel = level;
        this.hoistedTempsUsed = new Set();
        this.hoistAllowImpure = true;
        try {
            const value = render();
            return { preamble, value };
        } finally {
            this.hoistedPreamble = prevPreamble;
            this.hoistedLevel = prevLevel;
            this.hoistedTempsUsed = prevUsed;
            this.hoistAllowImpure = prevAllowImpure;
        }
    }

    private withStmtHoist(level: number, render: () => string): string {
        const { preamble, value } = this.captureHoist(level, render);
        return preamble.length > 0 ? `${preamble.join('\n')}\n${value}` : value;
    }

    private withoutHoist<T>(render: () => T): T {
        const prev = this.hoistedPreamble;
        this.hoistedPreamble = null;
        try {
            return render();
        } finally {
            this.hoistedPreamble = prev;
        }
    }

    private withoutImpureHoist<T>(render: () => T): T {
        const prev = this.hoistAllowImpure;
        this.hoistAllowImpure = false;
        try {
            return render();
        } finally {
            this.hoistAllowImpure = prev;
        }
    }

    private allocHoistTemp(prefix: string): string {
        for (let n = 1; ; n++) {
            const name = n === 1 ? prefix : `${prefix}${n}`;
            if (!this.usedLocalNames.has(name) && !this.hoistedTempsUsed.has(name)) {
                this.hoistedTempsUsed.add(name);
                return `$${name}`;
            }
        }
    }

    private emitHoistStmt(line: string): void {
        this.hoistedPreamble!.push(`${this.ind(this.hoistedLevel)}${line}`);
    }

    private unwrapParensAndCasts(expr: IRExpr): IRExpr {
        let cur = expr;
        while (cur.kind === 'paren' || cur.kind === 'cast') {
            cur = cur.expr;
        }
        return cur;
    }

    private isSimpleRepeatableExpr(expr: IRExpr): boolean {
        const inner = this.unwrapParensAndCasts(expr);
        if (inner.kind === 'varRef' || inner.kind === 'thisRef') {
            return true;
        }
        return inner.kind === 'propGet' && inner.target.kind === 'thisRef';
    }

    private isSimpleRepeatableKey(expr: IRExpr): boolean {
        const inner = this.unwrapParensAndCasts(expr);
        return inner.kind === 'strLit' || inner.kind === 'intLit' || inner.kind === 'varRef';
    }

    private isValidShapeKey(expr: IRExpr): boolean {
        const inner = this.unwrapParensAndCasts(expr);
        if (inner.kind === 'strLit' || inner.kind === 'intLit') {
            return true;
        }
        const u = unwrapNullable(inner.type);
        return u.kind === 'string' || u.kind === 'int';
    }

    private isSafeNonNullKey(expr: IRExpr): boolean {
        const inner = this.unwrapParensAndCasts(expr);
        switch (inner.kind) {
        case 'strLit':
        case 'intLit':
            return true;
        case 'varRef':
            return this.guaranteedIntVars.has(inner.name);
        case 'strConcat':
        case 'strToLower':
        case 'strToUpper':
        case 'toString':
            return true;
        case 'arith':
            return inner.type.kind === 'int'
                && inner.op !== 'div'
                && inner.op !== 'mod'
                && inner.op !== 'pow';
        case 'numAdd':
            return inner.type.kind === 'int';
        default:
            return false;
        }
    }

    private isPureShapeDefault(expr: IRExpr | undefined): boolean {
        if (expr === undefined) {
            return true;
        }
        const inner = this.unwrapParensAndCasts(expr);
        switch (inner.kind) {
        case 'nullLit':
        case 'boolLit':
        case 'strLit':
        case 'intLit':
        case 'floatLit':
        case 'varRef':
        case 'thisRef':
            return true;
        case 'propGet':
            return inner.target.kind === 'thisRef';
        case 'arrayLit':
            return inner.elements.every((el) => !el.spread && this.isPureShapeDefault(el.expr));
        case 'dictLit':
            return inner.entries.every((en) => !en.spread && this.isPureShapeDefault(en.key) && this.isPureShapeDefault(en.value));
        default:
            return false;
        }
    }

    private isPureAssignTarget(expr: IRExpr): boolean {
        const inner = this.unwrapParensAndCasts(expr);
        switch (inner.kind) {
        case 'varRef':
        case 'thisRef':
            return true;
        case 'propGet':
            return this.isPureAssignTarget(inner.target);
        case 'dictGet':
            return this.isPureAssignTarget(inner.target) && this.isSideEffectFreeExpr(inner.key);
        case 'arrGet':
            return this.isPureAssignTarget(inner.target) && this.isSideEffectFreeExpr(inner.index);
        default:
            return false;
        }
    }

    private isPureLowerableShapeCall(expr: Extract<IRExpr, { kind: 'methodCall' }>): boolean {
        if (expr.receiver.kind !== 'thisRef' || !PHP_SHAPE_HELPERS.has(expr.method)) {
            return false;
        }
        if (this.overriddenShapeHelpers.has(expr.method)) {
            return false;
        }
        if (expr.args.length !== 2 && expr.args.length !== 3) {
            return false;
        }
        const [recv, key, def] = expr.args;
        return this.isValidShapeKey(key)
            && this.isPureShapeDefault(def)
            && this.isSideEffectFreeExpr(recv)
            && this.isSideEffectFreeExpr(key);
    }

    private isSideEffectFreeExpr(expr: IRExpr): boolean {
        const inner = this.unwrapParensAndCasts(expr);
        switch (inner.kind) {
        case 'strLit':
        case 'intLit':
        case 'floatLit':
        case 'boolLit':
        case 'nullLit':
        case 'varRef':
        case 'thisRef':
            return true;
        case 'propGet':
            return inner.target.kind === 'thisRef';
        case 'arrayLit':
            return inner.elements.every((el) => !el.spread && this.isSideEffectFreeExpr(el.expr));
        case 'dictLit':
            return inner.entries.every((en) => !en.spread && this.isSideEffectFreeExpr(en.key) && this.isSideEffectFreeExpr(en.value));
        case 'strConcat':
        case 'numAdd':
            return this.isSideEffectFreeExpr(inner.left) && this.isSideEffectFreeExpr(inner.right);
        case 'arith':
            return inner.op !== 'div' && inner.op !== 'mod'
                && this.isSideEffectFreeExpr(inner.left)
                && (inner.right === undefined || this.isSideEffectFreeExpr(inner.right));
        case 'strToLower':
        case 'strToUpper':
        case 'toString':
            return this.isSideEffectFreeExpr(inner.target);
        case 'methodCall':
            return this.isPureLowerableShapeCall(inner);
        default:
            return false;
        }
    }

    private isConstantExpr(expr: IRExpr): boolean {
        const inner = this.unwrapParensAndCasts(expr);
        switch (inner.kind) {
        case 'strLit':
        case 'intLit':
        case 'floatLit':
        case 'boolLit':
        case 'nullLit':
        case 'thisRef':
            return true;
        case 'arrayLit':
            return inner.elements.every((el) => !el.spread && this.isConstantExpr(el.expr));
        case 'dictLit':
            return inner.entries.every((en) => !en.spread && this.isConstantExpr(en.key) && this.isConstantExpr(en.value));
        default:
            return false;
        }
    }

    private printOrderedExprs(exprs: readonly IRExpr[], level: number): string[] {
        const out: string[] = [];
        const prevAllowImpure = this.hoistAllowImpure;
        let hoistBroken = false;
        try {
            for (const e of exprs) {
                if (hoistBroken) {
                    out.push(this.withoutHoist(() => this.printExpr(e, level)));
                } else {
                    out.push(this.printExpr(e, level));
                    if (!this.isSideEffectFreeExpr(e)) {
                        hoistBroken = true;
                    } else if (!this.isConstantExpr(e)) {
                        this.hoistAllowImpure = false;
                    }
                }
            }
        } finally {
            this.hoistAllowImpure = prevAllowImpure;
        }
        return out;
    }

    private printTopLevelRhs(expr: IRExpr, level: number): string {
        const inner = this.unwrapParensAndCasts(expr);
        if (inner.kind === 'methodCall') {
            const lowered = this.tryPrintShapeHelper(inner, level, true);
            if (lowered !== undefined) {
                return lowered;
            }
        }
        if (inner.kind === 'compare') {
            const lowered = this.tryPrintSafeBoolCompare(inner, level, true);
            if (lowered !== undefined) {
                return lowered;
            }
        }
        return this.printExpr(expr, level);
    }

    private printTopLevelExprStmt(expr: IRExpr, level: number): string {
        if (expr.kind === 'dictSet' && expr.target.kind !== 'thisRef') {
            const [target, key] = this.printOrderedExprs([expr.target, expr.key], level);
            const targetPure = this.isPureAssignTarget(expr.target);
            const keyPure = targetPure && this.isSideEffectFreeExpr(expr.key);
            const simpleTarget = this.unwrapParensAndCasts(expr.target).kind === 'varRef' && this.isConstantExpr(expr.key);
            let val: string;
            if (keyPure && simpleTarget) {
                val = this.printTopLevelRhs(expr.value, level);
            } else if (keyPure) {
                val = this.withoutImpureHoist(() => this.printTopLevelRhs(expr.value, level));
            } else {
                val = this.withoutHoist(() => this.printTopLevelRhs(expr.value, level));
            }
            return `${target}[${key}] = ${val}`;
        }
        if (expr.kind === 'arrSet') {
            const [target, index] = this.printOrderedExprs([expr.target, expr.index], level);
            const targetPure = this.isPureAssignTarget(expr.target);
            const indexPure = targetPure && this.isSideEffectFreeExpr(expr.index);
            const simpleTarget = this.unwrapParensAndCasts(expr.target).kind === 'varRef' && this.isConstantExpr(expr.index);
            let val: string;
            if (indexPure && simpleTarget) {
                val = this.printTopLevelRhs(expr.value, level);
            } else if (indexPure) {
                val = this.withoutImpureHoist(() => this.printTopLevelRhs(expr.value, level));
            } else {
                val = this.withoutHoist(() => this.printTopLevelRhs(expr.value, level));
            }
            return `${target}[${index}] = ${val}`;
        }
        if (expr.kind === 'propSet') {
            const target = this.printExpr(expr.target, level);
            let val: string;
            if (this.unwrapParensAndCasts(expr.target).kind === 'thisRef') {
                val = this.printTopLevelRhs(expr.value, level);
            } else if (this.isPureAssignTarget(expr.target)) {
                val = this.withoutImpureHoist(() => this.printTopLevelRhs(expr.value, level));
            } else {
                val = this.withoutHoist(() => this.printTopLevelRhs(expr.value, level));
            }
            return `${target}->${this.formatProp(expr.prop, expr.target)} = ${val}`;
        }
        if (expr.kind === 'arrPush') {
            const target = this.printExpr(expr.target, level);
            const targetInner = this.unwrapParensAndCasts(expr.target);
            const simpleTarget = targetInner.kind === 'varRef'
                || (targetInner.kind === 'propGet' && targetInner.target.kind === 'thisRef');
            let item: string;
            if (simpleTarget) {
                item = this.printTopLevelRhs(expr.item, level);
            } else if (this.isPureAssignTarget(expr.target)) {
                item = this.withoutImpureHoist(() => this.printTopLevelRhs(expr.item, level));
            } else {
                item = this.withoutHoist(() => this.printTopLevelRhs(expr.item, level));
            }
            return `${target}[] = ${item}`;
        }
        return this.printExpr(expr, level);
    }

    private isTypePotentiallyArrayAccess(t: IRType): boolean {
        const u = unwrapNullable(t);
        if (u.kind === 'class' || u.kind === 'any') {
            return true;
        }
        if (u.kind === 'union') {
            return u.members.some((m) => this.isTypePotentiallyArrayAccess(m));
        }
        return false;
    }

    private canReceiverBeArrayAccess(recv: IRExpr): boolean {
        if (this.mod.isWs || this.inClassMethods) {
            return true;
        }
        return this.isTypePotentiallyArrayAccess(this.unwrapParensAndCasts(recv).type);
    }

    private canResolveShapeInputsInline(recv: IRExpr, key: IRExpr, keyRepeated: boolean): boolean {
        if (!this.isSimpleRepeatableExpr(recv)) {
            return false;
        }
        if (!this.isSideEffectFreeExpr(key)) {
            return false;
        }
        const needsNullCheck = !this.isSafeNonNullKey(key);
        if (needsNullCheck || keyRepeated) {
            return this.isSimpleRepeatableKey(key);
        }
        return true;
    }

    private resolveShapeInputs(
        recv: IRExpr,
        key: IRExpr,
        level: number,
        keyRepeated: boolean,
    ): { r: string; k: string; needsNullCheck: boolean; allowAA: boolean } | undefined {
        const allowAA = this.canReceiverBeArrayAccess(recv);
        const recvInner = this.unwrapParensAndCasts(recv);
        const keyInner = this.unwrapParensAndCasts(key);
        const recvPure = this.isSideEffectFreeExpr(recvInner);
        const keyPure = this.isSideEffectFreeExpr(keyInner);
        const needsNullCheck = !this.isSafeNonNullKey(keyInner);
        const hoistAvailable = this.hoistedPreamble !== null;

        const needHoistRecv = !this.isSimpleRepeatableExpr(recvInner) || (!keyPure && recvInner.kind === 'propGet');
        const needHoistKey = !keyPure || ((needsNullCheck || keyRepeated) && !this.isSimpleRepeatableKey(keyInner));

        if ((needHoistRecv || needHoistKey) && (!hoistAvailable || ((!recvPure || !keyPure) && !this.hoistAllowImpure))) {
            return undefined;
        }

        let r: string;
        if (needHoistRecv) {
            const renderedRecv = this.printTopLevelRhs(recvInner, level);
            const tmpR = this.allocHoistTemp('_r');
            this.emitHoistStmt(`${tmpR} = ${renderedRecv};`);
            r = tmpR;
        } else {
            r = this.printExpr(recvInner, level);
        }

        let k: string;
        let finalNeedsNullCheck = needsNullCheck;
        if (needHoistKey) {
            const renderedKey = this.printExpr(keyInner, level);
            const tmpK = this.allocHoistTemp('_k');
            this.emitHoistStmt(`${tmpK} = ${renderedKey};`);
            k = tmpK;
            finalNeedsNullCheck = !this.isSafeNonNullKey(keyInner);
        } else {
            k = this.printExpr(keyInner, level);
        }

        return { r, k, needsNullCheck: finalNeedsNullCheck, allowAA };
    }

    private positiveGuardTerms(r: string, k: string, needsNullCheck: boolean, allowAA: boolean): string[] {
        const terms = [allowAA ? `(is_array(${r}) || ${r} instanceof \\ArrayAccess)` : `is_array(${r})`];
        if (needsNullCheck) {
            terms.push(`${k} !== null`);
        }
        return terms;
    }

    private negativeGuardTerms(r: string, k: string, needsNullCheck: boolean, allowAA: boolean): string[] {
        const terms = [allowAA ? `!(is_array(${r}) || ${r} instanceof \\ArrayAccess)` : `!is_array(${r})`];
        if (needsNullCheck) {
            terms.push(`${k} === null`);
        }
        return terms;
    }

    private formatLookupGuard(r: string, k: string, needsNullCheck: boolean, allowAA: boolean): string {
        const terms = this.positiveGuardTerms(r, k, needsNullCheck, allowAA);
        if (terms.length === 1) {
            return terms[0];
        }
        return `(${terms.join(' && ')})`;
    }

    private tryPrintSafeBoolCompare(
        expr: Extract<IRExpr, { kind: 'compare' }>,
        level: number,
        topLevel: boolean,
    ): string | undefined {
        if (expr.op !== 'eq' && expr.op !== 'neq') {
            return undefined;
        }
        const lInner = this.unwrapParensAndCasts(expr.left);
        const rInner = this.unwrapParensAndCasts(expr.right);
        let callExpr: Extract<IRExpr, { kind: 'methodCall' }> | undefined;
        let litExpr: IRExpr | undefined;
        if (lInner.kind === 'methodCall' && (rInner.kind === 'boolLit' || rInner.kind === 'nullLit')) {
            callExpr = lInner;
            litExpr = rInner;
        } else if (rInner.kind === 'methodCall' && (lInner.kind === 'boolLit' || lInner.kind === 'nullLit')) {
            callExpr = rInner;
            litExpr = lInner;
        }
        if (!callExpr || !litExpr || callExpr.receiver.kind !== 'thisRef' || !PHP_SHAPE_HELPERS.has(callExpr.method)) {
            return undefined;
        }
        if (this.overriddenShapeHelpers.has(callExpr.method)) {
            return undefined;
        }
        if (callExpr.method !== 'safeBool' && litExpr.kind !== 'nullLit') {
            return undefined;
        }
        if (callExpr.args.length !== 2 && callExpr.args.length !== 3) {
            return undefined;
        }
        const [recv, key, def] = callExpr.args;
        if (def !== undefined && this.unwrapParensAndCasts(def).kind !== 'nullLit') {
            return undefined;
        }
        if (!this.isValidShapeKey(key)) {
            return undefined;
        }
        if (callExpr.method === 'safeBool') {
            const resolved = this.resolveShapeInputs(recv, key, level, false);
            if (resolved === undefined) {
                return undefined;
            }
            const { r, k, needsNullCheck, allowAA } = resolved;
            let body: string;
            if (litExpr.kind === 'boolLit') {
                const target = litExpr.value ? 'true' : 'false';
                if (expr.op === 'eq') {
                    const terms = this.positiveGuardTerms(r, k, needsNullCheck, allowAA);
                    terms.push(`(${r}[${k}] ?? null) === ${target}`);
                    body = terms.join(' && ');
                } else {
                    const terms = this.negativeGuardTerms(r, k, needsNullCheck, allowAA);
                    terms.push(`(${r}[${k}] ?? null) !== ${target}`);
                    body = terms.join(' || ');
                }
            } else {
                if (expr.op === 'eq') {
                    const terms = this.negativeGuardTerms(r, k, needsNullCheck, allowAA);
                    terms.push(`!is_bool(${r}[${k}] ?? null)`);
                    body = terms.join(' || ');
                } else {
                    const terms = this.positiveGuardTerms(r, k, needsNullCheck, allowAA);
                    terms.push(`is_bool(${r}[${k}] ?? null)`);
                    body = terms.join(' && ');
                }
            }
            return topLevel ? body : `(${body})`;
        }
        // safeDict / safeList compared against null (=== undefined / !== undefined)
        if (this.hoistedPreamble !== null) {
            const resolved = this.resolveShapeInputs(recv, key, level, false);
            if (resolved === undefined) {
                return undefined;
            }
            const { r, k, needsNullCheck, allowAA } = resolved;
            const guard = this.formatLookupGuard(r, k, needsNullCheck, allowAA);
            const tmpV = this.allocHoistTemp('_v');
            this.emitHoistStmt(`${tmpV} = ${guard} ? (${r}[${k}] ?? null) : null;`);
            const positive = callExpr.method === 'safeList'
                ? `is_array(${tmpV}) && array_is_list(${tmpV})`
                : `is_array(${tmpV}) && (${tmpV} === array() || !array_is_list(${tmpV}))`;
            const body = expr.op === 'neq' ? positive : `!(${positive})`;
            return topLevel ? body : `(${body})`;
        }
        if (this.canReceiverBeArrayAccess(recv) || !this.canResolveShapeInputsInline(recv, key, true)) {
            return undefined;
        }
        const resolved = this.resolveShapeInputs(recv, key, level, true);
        if (resolved === undefined) {
            return undefined;
        }
        const { r, k, needsNullCheck, allowAA } = resolved;
        const terms = this.positiveGuardTerms(r, k, needsNullCheck, allowAA);
        terms.push(`is_array(${r}[${k}] ?? null)`);
        if (callExpr.method === 'safeList') {
            terms.push(`array_is_list(${r}[${k}])`);
        } else {
            terms.push(`(${r}[${k}] === array() || !array_is_list(${r}[${k}]))`);
        }
        const positive = terms.join(' && ');
        const body = expr.op === 'neq' ? positive : `!(${positive})`;
        return topLevel ? body : `(${body})`;
    }

    private tryPrintShapeHelper(
        expr: Extract<IRExpr, { kind: 'methodCall' }>,
        level: number,
        topLevel: boolean,
    ): string | undefined {
        if (expr.receiver.kind !== 'thisRef' || !PHP_SHAPE_HELPERS.has(expr.method)) {
            return undefined;
        }
        if (this.overriddenShapeHelpers.has(expr.method)) {
            return undefined;
        }
        if (expr.args.length !== 2 && expr.args.length !== 3) {
            return undefined;
        }
        const [recv, key, def] = expr.args;
        if (!this.isValidShapeKey(key) || !this.isPureShapeDefault(def)) {
            return undefined;
        }
        const defInner = def !== undefined ? this.unwrapParensAndCasts(def) : undefined;
        if (expr.method === 'safeBool' && defInner?.kind === 'boolLit') {
            const resolved = this.resolveShapeInputs(recv, key, level, false);
            if (resolved === undefined) {
                return undefined;
            }
            const { r, k, needsNullCheck, allowAA } = resolved;
            let body: string;
            if (defInner.value === false) {
                const terms = this.positiveGuardTerms(r, k, needsNullCheck, allowAA);
                terms.push(`(${r}[${k}] ?? null) === true`);
                body = terms.join(' && ');
            } else {
                const terms = this.negativeGuardTerms(r, k, needsNullCheck, allowAA);
                terms.push(`(${r}[${k}] ?? null) !== false`);
                body = terms.join(' || ');
            }
            return topLevel ? body : `(${body})`;
        }
        const defCode = defInner === undefined || defInner.kind === 'nullLit'
            ? 'null'
            : this.groupOperand(defInner, this.withoutHoist(() => this.printExpr(defInner, level)));
        if (this.hoistedPreamble !== null) {
            const resolved = this.resolveShapeInputs(recv, key, level, false);
            if (resolved === undefined) {
                return undefined;
            }
            const { r, k, needsNullCheck, allowAA } = resolved;
            const guard = this.formatLookupGuard(r, k, needsNullCheck, allowAA);
            const tmpV = this.allocHoistTemp('_v');
            this.emitHoistStmt(`${tmpV} = ${guard} ? (${r}[${k}] ?? null) : null;`);
            let pred: string;
            if (expr.method === 'safeBool') {
                pred = `is_bool(${tmpV})`;
            } else if (expr.method === 'safeList') {
                pred = `(is_array(${tmpV}) && array_is_list(${tmpV}))`;
            } else {
                pred = `(is_array(${tmpV}) && (${tmpV} === array() || !array_is_list(${tmpV})))`;
            }
            const body = `${pred} ? ${tmpV} : ${defCode}`;
            return topLevel ? body : `(${body})`;
        }
        if (expr.method !== 'safeBool' && this.canReceiverBeArrayAccess(recv)) {
            return undefined;
        }
        if (!this.canResolveShapeInputsInline(recv, key, true)) {
            return undefined;
        }
        const resolved = this.resolveShapeInputs(recv, key, level, true);
        if (resolved === undefined) {
            return undefined;
        }
        const { r, k, needsNullCheck, allowAA } = resolved;
        const terms = this.positiveGuardTerms(r, k, needsNullCheck, allowAA);
        if (expr.method === 'safeBool') {
            terms.push(`is_bool(${r}[${k}] ?? null)`);
        } else if (expr.method === 'safeList') {
            terms.push(`is_array(${r}[${k}] ?? null)`);
            terms.push(`array_is_list(${r}[${k}])`);
        } else {
            terms.push(`is_array(${r}[${k}] ?? null)`);
            terms.push(`(${r}[${k}] === array() || !array_is_list(${r}[${k}]))`);
        }
        const body = `(${terms.join(' && ')}) ? ${r}[${k}] : ${defCode}`;
        return topLevel ? body : `(${body})`;
    }

    private groupOperand(expr: IRExpr, value: string): string {
        switch (expr.kind) {
        case 'strConcat': case 'numAdd': case 'arith': case 'compare': case 'logical':
        case 'nullishCoalesce': case 'typeCheck': case 'ternary': case 'cast': case 'lambda':
            return `(${value})`;
        default:
            return value;
        }
    }

    private printArraySlice(args: IRExpr[], parts: string[]): string {
        const [target, start, end] = args;
        const [value, offset, limit] = parts;
        const fn = isBytesIRType(target.type) || isStringIRType(target.type) ? 'substr' : 'array_slice';
        if (!end || end.kind === 'nullLit') return `${fn}(${value}, ${offset})`;
        // A prefix's length is its exclusive end. Negative PHP lengths already count from the end.
        const first = this.evalIntConstant(start);
        const last = this.evalIntConstant(end);
        if (first === 0 || (last !== undefined && last < 0)) return `${fn}(${value}, ${offset}, ${limit})`;
        if (first !== undefined && last !== undefined && first > last) return `${fn}(${value}, ${offset}, 0)`;
        if ((start.kind !== 'varRef' && start.kind !== 'intLit') || isNullableType(end.type) || end.type.kind === 'any') {
            // Take the prefix first so an effectful offset is evaluated only once, and null means no end.
            return `${fn}(${fn}(${value}, 0, ${limit}), ${offset})`;
        }
        return `${fn}(${value}, ${offset}, ${this.groupOperand(end, limit)} - ${offset})`;
    }

    private tryPrintIndexOfCompare(
        expr: Extract<IRExpr, { kind: 'compare' }>,
        level: number,
    ): string | undefined {
        if (expr.left.kind !== 'strIndexOf' && expr.left.kind !== 'arrIndexOf') {
            return undefined;
        }
        const rhsVal = this.evalIntConstant(expr.right);
        if (rhsVal === undefined) {
            return undefined;
        }
        const isFound = (expr.op === 'gte' && rhsVal === 0)
            || (expr.op === 'gt' && rhsVal === -1)
            || (expr.op === 'neq' && rhsVal === -1);
        const isNotFound = (expr.op === 'lt' && rhsVal === 0)
            || (expr.op === 'eq' && rhsVal === -1);
        if (!isFound && !isNotFound) {
            return undefined;
        }
        if (expr.left.kind === 'strIndexOf') {
            const [t, s] = this.printOrderedExprs([expr.left.target, expr.left.search], level);
            return `mb_strpos(${t}, ${s}) ${isFound ? '!==' : '==='} false`;
        }
        const [t, item] = this.printOrderedExprs([expr.left.target, expr.left.item], level);
        return isFound ? `in_array(${item}, ${t})` : `!in_array(${item}, ${t})`;
    }

    private evalIntConstant(e: IRExpr): number | undefined {
        if (e.kind === 'intLit') return e.value;
        if (e.kind === 'arith' && e.op === 'neg' && e.left.kind === 'intLit') return -e.left.value;
        return undefined;
    }

    private printArrayLit(expr: Extract<IRExpr, { kind: 'arrayLit' }>, level: number): string {
        if (expr.elements.length === 0) {
            return 'array()';
        }
        const hasComplex = expr.elements.some(
            (e) => e.comments !== undefined || e.expr.kind === 'dictLit' || e.expr.kind === 'arrayLit',
        );
        if (!hasComplex && expr.elements.length <= 6) {
            const items = expr.elements.map((e) => (e.spread ? `...${this.printExpr(e.expr, level)}` : this.printExpr(e.expr, level)));
            const inline = `array(${items.join(', ')})`;
            if (!inline.includes('\n') && inline.length <= 100) {
                return inline;
            }
        }
        const childInd = this.ind(level + 1);
        const rows: string[] = [];
        for (const e of expr.elements) {
            const lead = this.renderLeadingComments(e.comments, level + 1);
            if (lead) rows.push(lead);
            const trail = this.renderTrailingComments(e.comments);
            const val = e.spread ? `...${this.printExpr(e.expr, level + 1)}` : this.printExpr(e.expr, level + 1);
            rows.push(`${childInd}${val},${trail}`);
        }
        return `array(\n${rows.join('\n')}\n${this.ind(level)})`;
    }

    private printDictLit(expr: Extract<IRExpr, { kind: 'dictLit' }>, level: number): string {
        if (expr.entries.length === 0) {
            return 'array()';
        }
        const childInd = this.ind(level + 1);
        const rows: string[] = [];
        for (const entry of expr.entries) {
            const lead = this.renderLeadingComments(entry.comments, level + 1);
            if (lead) rows.push(lead);
            const trail = this.renderTrailingComments(entry.comments);
            if (entry.spread) {
                rows.push(`${childInd}...${this.printExpr(entry.value, level + 1)},${trail}`);
            } else {
                const k = this.printExpr(entry.key, level + 1);
                const v = this.printExpr(entry.value, level + 1);
                rows.push(`${childInd}${k} => ${v},${trail}`);
            }
        }
        return `array(\n${rows.join('\n')}\n${this.ind(level)})`;
    }

    // -----------------------------------------------------------------------
    // Comments (PSR-12 formatted, zero regex post-passes)
    // -----------------------------------------------------------------------

    private renderLeadingComments(comments: IRComments | undefined, level: number): string {
        if (!comments?.leading || comments.leading.length === 0) {
            return '';
        }
        return comments.leading.map((c) => this.formatComment(c, level)).join('\n');
    }

    private renderTrailingComments(comments: IRComments | undefined): string {
        if (!comments?.trailing || comments.trailing.length === 0) {
            return '';
        }
        return ' ' + comments.trailing.map((c) => c.text.trim()).join(' ');
    }

    private formatJsDocComment(c: IRComment, level: number): string {
        const ind = this.ind(level);
        const rawLines = splitCommentLines(c);
        const out: string[] = [];
        let prevWasSee = false;
        for (const raw of rawLines) {
            if (raw === '/**') {
                out.push(`${ind}/**`);
                continue;
            }
            if (raw === '*/') {
                out.push(`${ind} */`);
                continue;
            }
            let body = raw.startsWith('*') ? raw.slice(1).trim() : raw.trim();
            if (body.startsWith('@method') || body.startsWith('@name ')) {
                continue;
            }
            const isSee = body.startsWith('@see ');
            if (isSee && !prevWasSee && out.length > 1 && out[out.length - 1] !== `${ind} *`) {
                out.push(`${ind} *`);
            } else if (!isSee && prevWasSee && body.length > 0 && out[out.length - 1] !== `${ind} *`) {
                out.push(`${ind} *`);
            }
            prevWasSee = isSee;

            body = body.replace(/\[([^\]\[]*)\]\{(@link [^}]+)\}/g, '{$2 $1}');
            if (body.startsWith('@description ')) {
                body = body.slice('@description '.length);
            } else if (body.startsWith('@returns')) {
                body = '@return' + body.slice('@returns'.length);
                body = body.replace(/^(@return \{[^}]*)\bobject\b([^}]*\})/, '$1array$2');
            } else if (body.startsWith('@param ')) {
                body = body.replace(/^(@param \{[^}]*)\bobject\b([^}]*\})/, '$1array$2');
                body = body.replace(/^(@param \{[^}]+\}\s+)(\[?)([a-zA-Z_][a-zA-Z0-9_]*)/, '$1$2$$$3');
            }
            body = body.trimEnd();
            out.push(body ? `${ind} * ${body}` : `${ind} *`);
        }
        return out.join('\n');
    }

    private formatComment(c: IRComment, level: number): string {
        const ind = this.ind(level);
        const lines = splitCommentLines(c);
        return lines.map((line) => {
            if (line.startsWith('*')) {
                return `${ind} ${line}`;
            }
            return `${ind}${line}`;
        }).join('\n');
    }
}
