// Thin, pure, exhaustive-switch Python IR printer (sync & async).
// ZERO regex post-processing hacks, ZERO monkey-patches.

import {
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
    isNullableType,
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

function unwrapCastParen(expr: IRExpr): IRExpr {
    let cur = expr;
    while (cur.kind === 'cast' || cur.kind === 'paren') {
        cur = cur.expr;
    }
    return cur;
}

function exprReferencesVar(expr: IRExpr | undefined, name: string): boolean {
    if (expr === undefined) {
        return false;
    }
    let found = false;
    walkIR(expr, (node) => {
        if (found) return false;
        if (node.kind === 'varRef' && node.name === name) {
            found = true;
            return false;
        }
    });
    return found;
}

// Strict purity + non-throwing check for defaults and short-circuited keys.
// Rejects calls, awaits, indexing, non-this property reads, spreads, and dynamic keys.
function isPureNonThrowingExpr(expr: IRExpr): boolean {
    const u = unwrapCastParen(expr);
    switch (u.kind) {
    case 'strLit':
    case 'intLit':
    case 'floatLit':
    case 'boolLit':
    case 'nullLit':
    case 'varRef':
    case 'thisRef':
        return true;
    case 'propGet':
        return u.target.kind === 'thisRef';
    case 'arrayLit':
        return u.elements.every((e) => !e.spread && isPureNonThrowingExpr(e.expr));
    case 'dictLit':
        return u.entries.every((e) => {
            if (e.spread) return false;
            const k = unwrapCastParen(e.key);
            const hashableKey = k.kind === 'strLit' || k.kind === 'intLit' || k.kind === 'boolLit' || k.kind === 'nullLit';
            return hashableKey && isPureNonThrowingExpr(e.value);
        });
    case 'strConcat':
        return u.left.type.kind === 'string' && u.right.type.kind === 'string'
            && isPureNonThrowingExpr(u.left) && isPureNonThrowingExpr(u.right);
    case 'toString':
        return isPureNonThrowingExpr(u.target);
    default:
        return false;
    }
}

interface SafeShapePlan {
    method: 'safeBool' | 'safeDict' | 'safeList';
    targetType: 'bool' | 'dict' | 'list';
    lookupKind: 'dict' | 'list';
    recv: IRExpr;
    provenContainer: boolean;
    recvRepeatable: boolean;
    key: IRExpr;
    keyKind: 'strNonNull' | 'strNullable' | 'intLitNonNeg' | 'intNonNull';
    keyIntVal?: number;
    defaultExpr: IRExpr | undefined;
    boolFastDefault: false | true | null;
}

const ALREADY_NULLABLE_PYTHON_TYPES = new Set([
    'Str', 'Strings', 'Int', 'Bool', 'Num', 'NullableIndexType',
    'Market', 'Currency', 'Fee', 'None', 'object', 'Any',
]);

const NULLABLE_PYTHON_RAW_TYPES = new Set([
    'NullableDict', 'NullableList', 'FeeString', 'SubType',
    'Str', 'Strings', 'Int', 'Bool', 'Num', 'NullableIndexType',
    'Market', 'Currency', 'Fee',
]);

const HASHLIB_ALGOS = new Set(['sha1', 'sha256', 'sha384', 'sha512', 'md5']);

const PRESERVED_CAMEL_PROPS = new Set([
    'walletAddress',
    'privateKey',
    'apiKey',
    'precisionMode',
    'networkAliases',
]);

const WS_CACHE_CLASSES = new Set([
    'ArrayCache', 'ArrayCacheBySymbolById', 'ArrayCacheByOutcomeById',
    'ArrayCacheBySymbolBySide', 'ArrayCacheByTimestamp',
]);

const WS_ORDERBOOK_SIDES = new Set([
    'Asks', 'Bids', 'CountedAsks', 'CountedBids', 'IndexedAsks', 'IndexedBids',
]);

const WS_ORDERBOOK_CLASSES = new Set([
    'OrderBook', 'IndexedOrderBook', 'CountedOrderBook',
]);

const PYTHON_EXCHANGE_BASE_CLASSES = new Map<string, { className: string; moduleName: string }>([
    ['dydx', { className: 'DydxExchange', moduleName: 'dydx_exchange' }],
    ['mexc', { className: 'MexcExchange', moduleName: 'mexc_exchange' }],
    ['paradex', { className: 'StarknetExchange', moduleName: 'starknet_exchange' }],
    ['extended', { className: 'StarknetExchange', moduleName: 'starknet_exchange' }],
    ['apex', { className: 'ZklinkExchange', moduleName: 'zklink_exchange' }],
]);

const PYTHON_TYPE_BUILTINS = new Set([
    'str', 'int', 'float', 'bool', 'bytes', 'dict', 'list', 'object', 'None', 'Exception', 'Client', 'Precise',
]);

const PYTHON_TYPE_ALIASES: Record<string, string> = {
    'string': 'str',
    'Uint8Array': 'bytes',
    'number': 'float',
    'int': 'int',
    'any': 'object',
    'unknown': 'object',
    'boolean': 'bool',
    'OHLCV': 'list',
    'OHLCVC': 'list',
    'Dictionary<any>': 'dict',
    'Dict': 'dict',
    'NullableDict': 'dict',
    'List': 'list',
    'NullableList': 'list',
    'BaseExchange': 'object',
    'WsOrderBook': 'object',
    'FeeString': 'dict',
    'OrderBookSide': 'object',
    'void': 'None',
    'undefined': 'None',
    'null': 'None',
};

export interface IRClassMethodPrintOptions extends IRPrintOptions {
    skipMethods?: Set<string>;
    asyncOnly?: boolean;
    allowedTypes?: Set<string>;
}

export class PythonPrinter implements IRPrinter {
    readonly lang = 'python' as const;

    printModule(mod: IRModule, opts: IRPrintOptions = {}): string {
        const asyncMode = opts.async ?? true;
        const includeHeader = opts.includeHeader ?? true;
        const includeImports = opts.includeImports ?? includeHeader;
        const unit = opts.indentUnit ?? '    ';
        const skipParameterizedReturnTypes = opts.skipParameterizedReturnTypes ?? false;
        const ctx = new PythonPrintContext(mod, asyncMode, unit, skipParameterizedReturnTypes, undefined, opts);
        return ctx.printModule(includeHeader, includeImports);
    }

    printClassMethods(mod: IRModule, className: string, opts: IRClassMethodPrintOptions = {}): string[] {
        const asyncMode = opts.async ?? true;
        const unit = opts.indentUnit ?? '    ';
        const skipParamRet = opts.skipParameterizedReturnTypes ?? false;
        const ctx = new PythonPrintContext(mod, asyncMode, unit, skipParamRet, opts.allowedTypes, opts);
        return ctx.printClassMethods(className, opts.skipMethods ?? new Set(), opts.asyncOnly ?? false);
    }
}

class PythonPrintContext {
    private readonly mod: IRModule;
    private readonly asyncMode: boolean;
    private readonly unit: string;
    private readonly skipParameterizedReturnTypes: boolean;
    private readonly uncamelcaseIdentifiers: boolean;
    private readonly omitTypeAnnotations: boolean;
    private readonly scriptMode: boolean;
    private readonly exampleMode: boolean;
    private readonly allowedTypes: Set<string>;
    private readonly importableTypes: Set<string>;
    private readonly errorSet: Set<string>;
    private readonly wsInfraSet: Set<string>;
    private readonly precisionConstSet: Set<string>;
    private currentClassName = '';
    private inAsyncFunction = false;
    private inInstanceMethod = false;
    private printingBaseMethods = false;
    private canImportOptional = false;
    private methodLocals = new Set<string>();
    private provenDictVars = new Set<string>();
    private provenListVars = new Set<string>();
    private tempCounter = 0;

    // Track symbols actually emitted so imports have 0 unused entries
    private usedHashlib = false;
    private usedJson = false;
    private usedMath = false;
    private usedNumbers = false;
    private usedTime = false;
    private usedAsyncio = false;
    private usedOptional = false;
    private usedClient = false;
    private usedPrecise = false;
    private readonly usedTypes = new Set<string>();
    private readonly usedErrors = new Set<string>();
    private readonly usedWsInfra = new Set<string>();
    private readonly usedPrecisionConsts = new Set<string>();

    constructor(
        mod: IRModule,
        asyncMode: boolean,
        unit: string,
        skipParameterizedReturnTypes: boolean,
        allowedTypesOverride?: Set<string>,
        opts: IRPrintOptions = {},
    ) {
        this.mod = mod;
        this.asyncMode = asyncMode;
        this.unit = unit;
        this.skipParameterizedReturnTypes = skipParameterizedReturnTypes;
        this.uncamelcaseIdentifiers = opts.uncamelcaseIdentifiers ?? false;
        this.omitTypeAnnotations = opts.omitTypeAnnotations ?? false;
        this.scriptMode = opts.scriptMode ?? false;
        this.exampleMode = opts.exampleMode ?? false;
        this.importableTypes = new Set(mod.metadata.referencedTypes);
        this.errorSet = new Set(mod.metadata.referencedErrors);
        this.wsInfraSet = new Set([
            ...mod.metadata.referencedWsInfra,
            ...WS_CACHE_CLASSES,
            ...WS_ORDERBOOK_SIDES,
            ...WS_ORDERBOOK_CLASSES,
        ]);
        this.precisionConstSet = new Set(mod.metadata.referencedPrecisionConstants);
        this.allowedTypes = allowedTypesOverride !== undefined
            ? new Set([...PYTHON_TYPE_BUILTINS, ...allowedTypesOverride])
            : new Set([
                ...PYTHON_TYPE_BUILTINS,
                ...mod.metadata.referencedTypes,
                ...mod.metadata.referencedErrors,
                ...mod.metadata.referencedWsInfra,
            ]);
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

    private collectUnclosedExchanges(stmts: IRStmt[]): string[] {
        const instantiated: string[] = [];
        const closed = new Set<string>();
        for (const s of stmts) {
            if (s.kind === 'varDecl' && s.init?.kind === 'newExpr' && s.init.targetExpr !== undefined) {
                const te = s.init.targetExpr;
                const isCcxtNew =
                    (te.kind === 'propGet' && this.isCcxtNamespace(te.target))
                    || (te.kind === 'dictGet' && this.isCcxtNamespace(te.target));
                if (isCcxtNew && !instantiated.includes(s.name)) {
                    instantiated.push(s.name);
                }
            }
        }
        if (instantiated.length === 0) {
            return [];
        }
        walkIR(stmts, (n) => {
            if (n.kind === 'methodCall' && n.method === 'close' && n.receiver.kind === 'varRef') {
                closed.add(n.receiver.name);
            }
        });
        return instantiated.filter((name) => !closed.has(name)).map((name) => this.formatIdent(name));
    }

    printClassMethods(className: string, skipMethods: Set<string>, asyncOnly: boolean): string[] {
        const cls = this.mod.classes.find((c) => c.name === className);
        if (!cls) {
            return [];
        }
        this.currentClassName = cls.name;
        this.printingBaseMethods = true;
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
    }

    printModule(includeHeader: boolean, includeImports = true): string {
        this.canImportOptional = includeImports;
        // Print body first so imports reflect exactly what was emitted
        const bodyParts: string[] = [];
        for (const cls of this.mod.classes) {
            bodyParts.push(this.printClass(cls));
        }
        for (const fn of this.mod.functions) {
            bodyParts.push(this.printFunction(fn, 0, false));
        }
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

        const lines: string[] = [];
        if (includeHeader) {
            lines.push('# -*- coding: utf-8 -*-');
            lines.push('');
            lines.push('# PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:');
            lines.push('# https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code');
            lines.push('');
        }

        if (includeImports) {
            const importLines = this.buildImportLines();
            if (importLines.length > 0) {
                lines.push(...importLines);
                lines.push('');
                lines.push('');
            }
        }

        lines.push(bodyParts.join('\n\n'));
        return lines.join('\n').trimEnd() + '\n';
    }

    private buildImportLines(): string[] {
        const lines: string[] = [];
        const meta = this.mod.metadata;
        const primary = this.mod.classes[0];
        const restAliases: string[] = [];

        if (primary) {
            if (this.mod.isWs) {
                const isOwnRest = !primary.superClass || primary.superClass === `${primary.name}Rest`;
                if (isOwnRest) {
                    lines.push('import ccxt.async_support');
                } else {
                    lines.push(`from ccxt.pro.${primary.superClass} import ${primary.superClass}`);
                }
                for (const ri of meta.restExchangeImports) {
                    restAliases.push(`import ccxt.async_support.${ri.exchangeId} as ${ri.localName}`);
                }
            } else if (this.mod.isPrediction) {
                lines.push('from ccxt.async_support.base.prediction_exchange import PredictionExchange');
                if (meta.isAbstractExchange) {
                    lines.push(`from ccxt.abstract.prediction.${primary.name} import ImplicitAPI`);
                }
            } else if (primary.superClass) {
                if (primary.superClass === 'Exchange') {
                    const customBase = PYTHON_EXCHANGE_BASE_CLASSES.get(primary.name);
                    if (customBase) {
                        const baseMod = this.asyncMode
                            ? `ccxt.async_support.base.exchanges.${customBase.moduleName}`
                            : `ccxt.base.exchanges.${customBase.moduleName}`;
                        lines.push(`from ${baseMod} import ${customBase.className}`);
                    } else {
                        const baseMod = this.asyncMode ? 'ccxt.async_support.base.exchange' : 'ccxt.base.exchange';
                        lines.push(`from ${baseMod} import Exchange`);
                    }
                } else {
                    const baseMod = this.asyncMode
                        ? `ccxt.async_support.${primary.superClass}`
                        : `ccxt.${primary.superClass}`;
                    lines.push(`from ${baseMod} import ${primary.superClass}`);
                }
                if (meta.isAbstractExchange) {
                    lines.push(`from ccxt.abstract.${primary.name} import ImplicitAPI`);
                }
            }
        }

        if (this.usedAsyncio && this.asyncMode) {
            lines.push('import asyncio');
        }
        if (this.usedHashlib) {
            lines.push('import hashlib');
        }
        if (this.usedJson) {
            lines.push('import json');
        }
        if (this.usedMath) {
            lines.push('import math');
        }
        if (this.usedNumbers) {
            lines.push('import numbers');
        }
        if (this.usedTime) {
            lines.push('import time');
        }
        if (this.usedOptional) {
            lines.push('from typing import Optional');
        }

        const wsInfraList = [...this.usedWsInfra].sort();
        const cacheClasses = wsInfraList.filter((c) => WS_CACHE_CLASSES.has(c));
        if (cacheClasses.length > 0) {
            lines.push(`from ccxt.async_support.base.ws.cache import ${cacheClasses.join(', ')}`);
        }
        const sideClasses = wsInfraList.filter((c) => WS_ORDERBOOK_SIDES.has(c));
        if (sideClasses.length > 0) {
            lines.push(`from ccxt.async_support.base.ws.order_book_side import ${sideClasses.join(', ')}`);
        }
        const obClasses = wsInfraList.filter((c) => WS_ORDERBOOK_CLASSES.has(c));
        if (obClasses.length > 0) {
            lines.push(`from ccxt.async_support.base.ws.order_book import ${obClasses.join(', ')}`);
        }

        if (this.usedTypes.size > 0) {
            const sortedTypes = [...this.usedTypes].sort();
            lines.push(`from ccxt.base.types import ${sortedTypes.join(', ')}`);
        }
        if (this.usedClient) {
            lines.push('from ccxt.async_support.base.ws.client import Client');
        }
        for (const err of this.usedErrors) {
            lines.push(`from ccxt.base.errors import ${err}`);
        }
        if (this.usedPrecisionConsts.size > 0) {
            const sortedConsts = [...this.usedPrecisionConsts].sort();
            lines.push(`from ccxt.base.decimal_to_precision import ${sortedConsts.join(', ')}`);
        }
        if (this.usedPrecise) {
            lines.push('from ccxt.base.precise import Precise');
        }
        if (restAliases.length > 0) {
            lines.push('');
            lines.push(...restAliases);
        }

        return lines;
    }

    private printClass(cls: IRClass): string {
        this.currentClassName = cls.name;
        const bases: string[] = [];
        if (this.mod.isWs) {
            const isOwnRest = !cls.superClass || cls.superClass === `${cls.name}Rest`;
            bases.push(isOwnRest ? `ccxt.async_support.${cls.name}` : cls.superClass!);
        } else if (this.mod.isPrediction) {
            const predBase = (cls.superClass === 'Exchange' || !cls.superClass) ? 'PredictionExchange' : cls.superClass;
            bases.push(predBase);
            if (this.mod.metadata.isAbstractExchange) {
                bases.push('ImplicitAPI');
            }
        } else if (cls.superClass) {
            const customBase = cls.superClass === 'Exchange' ? PYTHON_EXCHANGE_BASE_CLASSES.get(cls.name) : undefined;
            bases.push(customBase ? customBase.className : cls.superClass);
            if (this.mod.metadata.isAbstractExchange) {
                bases.push('ImplicitAPI');
            }
        }
        const baseClause = bases.length > 0 ? `(${bases.join(', ')})` : '';
        const header = `class ${cls.name}${baseClause}:`;
        const memberBlocks: string[] = [];

        for (const prop of cls.properties) {
            const init = prop.initializer ? this.printExpr(prop.initializer, 1) : 'None';
            memberBlocks.push(`${this.ind(1)}${this.formatIdent(prop.name)} = ${init}`);
        }
        if (cls.constructorDecl) {
            memberBlocks.push(this.printFunction(cls.constructorDecl, 1, true));
        }
        for (const m of cls.methods) {
            memberBlocks.push(this.printFunction(m, 1, true));
        }

        if (memberBlocks.length === 0) {
            return `${header}\n${this.ind(1)}pass`;
        }
        return `${header}\n\n${memberBlocks.join('\n\n')}`;
    }

    private printFunction(fn: IRMethod, level: number, isMethod: boolean): string {
        const ind = this.ind(level);
        const prefixLines: string[] = [];
        let docstring: IRComment | undefined;

        for (const c of fn.comments?.leading ?? []) {
            if (c.kind === 'jsdoc' && docstring === undefined) {
                docstring = c;
            } else {
                prefixLines.push(this.formatLineComments(c, level));
            }
        }

        if (isMethod && fn.isStatic) {
            prefixLines.push(`${ind}@staticmethod`);
        }

        const asyncPrefix = (fn.isAsync && this.asyncMode) ? 'async ' : '';
        const pyName = fn.name === 'constructor' ? '__init__' : fn.snakeName;
        const paramStrs: string[] = [];
        if (isMethod && !fn.isStatic) {
            paramStrs.push('self');
        }
        for (const p of fn.params) {
            paramStrs.push(this.printParam(p));
        }

        const retHint = this.omitTypeAnnotations ? undefined : this.formatReturnTypeHint(fn);
        const retClause = retHint ? ` -> ${retHint}` : '';
        const sig = `${ind}${asyncPrefix}def ${pyName}(${paramStrs.join(', ')})${retClause}:`;

        let bodyStartIdx = 0;
        let firstStmtOverride: IRStmt | undefined;
        if (docstring === undefined && fn.body.length > 0 && fn.body[0].comments?.leading) {
            const leading = fn.body[0].comments.leading;
            const jsdocIdx = leading.findIndex((c) => c.kind === 'jsdoc');
            if (jsdocIdx !== -1) {
                docstring = leading[jsdocIdx];
                const remaining = leading.filter((_, idx) => idx !== jsdocIdx);
                const first = fn.body[0];
                if (first.kind === 'commentStmt' && remaining.length === 0 && !first.comments?.trailing?.length) {
                    bodyStartIdx = 1;
                } else {
                    const newComments: IRComments | undefined = (remaining.length > 0 || first.comments?.trailing?.length)
                        ? {
                            ...(remaining.length > 0 ? { leading: remaining } : {}),
                            ...(first.comments?.trailing?.length ? { trailing: first.comments.trailing } : {}),
                        }
                        : undefined;
                    firstStmtOverride = { ...first, comments: newComments };
                }
            }
        }

        const prevInAsync = this.inAsyncFunction;
        const prevInInstanceMethod = this.inInstanceMethod;
        const prevMethodLocals = this.methodLocals;
        const prevProvenDictVars = this.provenDictVars;
        const prevProvenListVars = this.provenListVars;
        const prevTempCounter = this.tempCounter;
        this.inAsyncFunction = fn.isAsync && this.asyncMode;
        this.inInstanceMethod = isMethod && !fn.isStatic;
        this.tempCounter = 0;
        this.analyzeMethodScope(fn);
        const bodyLines: string[] = [];
        if (docstring) {
            bodyLines.push(this.formatDocstring(docstring, level + 1));
        }
        for (let i = bodyStartIdx; i < fn.body.length; i++) {
            const stmt = (i === 0 && firstStmtOverride !== undefined) ? firstStmtOverride : fn.body[i];
            const rendered = this.printStmt(stmt, level + 1);
            if (rendered.length > 0) {
                bodyLines.push(rendered);
            }
        }
        if (this.exampleMode && fn.isAsync && this.asyncMode) {
            const lastStmt = fn.body[fn.body.length - 1];
            if (!lastStmt || lastStmt.kind !== 'returnStmt') {
                for (const exVar of this.collectUnclosedExchanges(fn.body)) {
                    bodyLines.push(`${this.ind(level + 1)}await ${exVar}.close()`);
                }
            }
        }
        this.inAsyncFunction = prevInAsync;
        this.inInstanceMethod = prevInInstanceMethod;
        this.methodLocals = prevMethodLocals;
        this.provenDictVars = prevProvenDictVars;
        this.provenListVars = prevProvenListVars;
        this.tempCounter = prevTempCounter;
        if (bodyLines.length === 0) {
            bodyLines.push(`${this.ind(level + 1)}pass`);
        }

        const parts = [...prefixLines, sig, ...bodyLines];
        return parts.join('\n');
    }

    private printParam(p: IRParam): string {
        const star = p.isRest ? '*' : '';
        const name = this.formatIdent(p.name);
        const hint = (!this.omitTypeAnnotations && p.hasExplicitType) ? this.formatParamTypeHint(p.type, p.rawTypeName) : undefined;
        const typed = hint ? `${star}${name}: ${hint}` : `${star}${name}`;
        const eq = hint ? ' = ' : '=';
        if (p.defaultValue !== undefined) {
            return `${typed}${eq}${this.printExpr(p.defaultValue, 0)}`;
        }
        if (p.isOptional && !p.isRest) {
            return `${typed}${eq}None`;
        }
        return typed;
    }

    private isPythonTypeAlreadyNullable(pyType: string): boolean {
        const trimmed = pyType.trim();
        if (trimmed.startsWith('Optional[')) {
            return true;
        }
        return trimmed.split('|').some((part) => ALREADY_NULLABLE_PYTHON_TYPES.has(part.trim()));
    }

    private makePythonNullable(pyType: string): string {
        if (this.isPythonTypeAlreadyNullable(pyType)) {
            return pyType;
        }
        if (this.canImportOptional) {
            this.usedOptional = true;
            return `Optional[${pyType}]`;
        }
        return `${pyType} | None`;
    }

    private formatParamTypeHint(t: IRType, rawName?: string): string | undefined {
        if (rawName) {
            const mapped = this.mapRawTypeName(rawName);
            if (mapped) {
                return mapped;
            }
        }
        return this.formatIRTypeHint(t);
    }

    private formatReturnTypeHint(fn: IRMethod): string | undefined {
        if (!fn.hasExplicitReturnType && !this.printingBaseMethods) {
            return undefined;
        }
        if (this.skipParameterizedReturnTypes && fn.params.length > 0) {
            return undefined;
        }
        const unwrapped = fn.returnType.kind === 'promise' ? fn.returnType.inner : fn.returnType;
        const raw = fn.rawReturnTypeName?.trim();
        const innerRaw = raw?.startsWith('Promise<') && raw.endsWith('>') ? raw.slice(8, -1).trim() : raw;
        if (unwrapped.kind === 'never' || innerRaw === 'never') {
            return undefined;
        }
        if (unwrapped.kind === 'void' || unwrapped.kind === 'null' || innerRaw === 'void' || innerRaw === 'undefined') {
            return this.printingBaseMethods ? 'None' : undefined;
        }
        if (innerRaw === 'this' && this.printingBaseMethods) {
            return `'${this.currentClassName}'`;
        }
        let mapped: string | undefined;
        let rawIsNullable = false;
        if (innerRaw) {
            if (innerRaw.startsWith('[')) {
                mapped = 'list';
            } else {
                if (innerRaw.includes('|')) {
                    const parts = innerRaw.split('|').map((s) => s.trim()).filter(Boolean);
                    rawIsNullable = parts.some((s) => s === 'undefined' || s === 'null' || NULLABLE_PYTHON_RAW_TYPES.has(s));
                } else {
                    rawIsNullable = NULLABLE_PYTHON_RAW_TYPES.has(innerRaw);
                }
                const m = this.mapRawTypeName(innerRaw, true);
                if (m && m !== 'None') {
                    mapped = m;
                }
            }
        }
        if (mapped === undefined) {
            mapped = this.formatIRTypeHint(unwrapped);
        }
        if (!mapped || mapped === 'None') {
            return undefined;
        }
        if (rawIsNullable || isNullableType(unwrapped) || bodyReturnsNull(fn.body)) {
            return this.makePythonNullable(mapped);
        }
        return mapped;
    }

    private recordEmittedTypeName(name: string): void {
        if (name === 'Client') {
            this.usedClient = true;
        } else if (name === 'Precise') {
            this.usedPrecise = true;
        } else if (this.importableTypes.has(name)) {
            this.usedTypes.add(name);
        } else if (this.errorSet.has(name)) {
            this.usedErrors.add(name);
        } else if (this.wsInfraSet.has(name)) {
            this.usedWsInfra.add(name);
        }
    }

    private mapRawTypeName(raw: string, stripNullFromUnion = false): string | undefined {
        const trimmed = raw.trim();
        if (this.printingBaseMethods && trimmed.startsWith('Dictionary<') && trimmed.endsWith('>')) {
            const value = this.mapRawTypeName(trimmed.slice('Dictionary<'.length, -1));
            return value ? `dict[str, ${value}]` : 'dict';
        }
        if (trimmed.includes('|')) {
            let parts = trimmed.split('|').map((s) => s.trim()).filter(Boolean);
            if (stripNullFromUnion) {
                const nonNull = parts.filter((s) => s !== 'undefined' && s !== 'null');
                if (nonNull.length === 1) {
                    return this.mapRawTypeName(nonNull[0], false);
                }
                parts = nonNull.length > 0 ? nonNull : parts;
            }
            const mappedParts: string[] = [];
            for (const part of parts) {
                const m = this.mapRawTypeName(part, false);
                if (!m) return 'object';
                if (!mappedParts.includes(m)) {
                    mappedParts.push(m);
                }
            }
            return mappedParts.join(' | ');
        }
        if (trimmed.startsWith('Dictionary<') || trimmed === '{}') {
            return 'dict';
        }
        if (trimmed.startsWith('[')) {
            return 'list';
        }
        if (trimmed.endsWith('[]')) {
            const elem = this.mapRawTypeName(trimmed.slice(0, -2), false);
            return elem ? `list[${elem}]` : 'list';
        }
        if (Object.prototype.hasOwnProperty.call(PYTHON_TYPE_ALIASES, trimmed)) {
            return PYTHON_TYPE_ALIASES[trimmed];
        }
        if (this.allowedTypes.has(trimmed)) {
            this.recordEmittedTypeName(trimmed);
            return trimmed;
        }
        // Skeletons use a private alias when a runtime class owns the name (async OrderBook).
        if (this.printingBaseMethods && this.allowedTypes.has(`_${trimmed}`)) {
            return `_${trimmed}`;
        }
        return undefined;
    }

    private formatIRTypeHint(t: IRType): string | undefined {
        switch (t.kind) {
        case 'string': return 'str';
        case 'int': return 'int';
        case 'float': return 'float';
        case 'bool': return 'bool';
        case 'bytes': return 'bytes';
        case 'void':
        case 'never': return undefined;
        case 'null': return 'None';
        case 'dict': return 'dict';
        case 'array': {
            const elem = this.formatIRTypeHint(t.elem);
            return elem ? `list[${elem}]` : 'list';
        }
        case 'tuple': return 'list';
        case 'struct':
            if (this.allowedTypes.has(t.name)) {
                this.recordEmittedTypeName(t.name);
                return t.name;
            }
            return 'dict';
        case 'class':
            if (this.allowedTypes.has(t.name)) {
                this.recordEmittedTypeName(t.name);
                return t.name;
            }
            return 'object';
        case 'promise': return this.formatIRTypeHint(t.inner);
        case 'nullable': return this.formatIRTypeHint(t.inner);
        case 'union': return 'object';
        case 'any': return 'object';
        default: return assertNever(t, 'PythonPrinter.formatIRTypeHint');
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
        return leading ? `${leading}\n${body}` : body;
    }

    private printStmtBody(stmt: IRStmt, level: number, ind: string, trailing: string): string {
        switch (stmt.kind) {
        case 'varDecl': {
            const name = this.formatIdent(stmt.name);
            if (stmt.init !== undefined) {
                const safePlan = this.analyzeSafeShapeCall(stmt.init);
                if (safePlan !== null) {
                    return this.printSafeShapeAssignStmt(name, stmt.name, safePlan, level, ind, trailing);
                }
                return `${ind}${name} = ${this.printExpr(stmt.init, level)}${trailing}`;
            }
            return `${ind}${name} = None${trailing}`;
        }

        case 'arrayDestructure': {
            if (stmt.targets.length === 1 && stmt.targets[0] !== null) {
                const t = this.formatIdent(stmt.targets[0].name);
                const initCode = this.printExpr(stmt.init, level);
                if (stmt.init.kind === 'awaitExpr' && this.asyncMode) {
                    return `${ind}${t} = (${initCode})[0]${trailing}`;
                }
                return `${ind}${t} = ${initCode}[0]${trailing}`;
            }
            const lhs = stmt.targets.map((t) => (t === null ? '_' : this.formatIdent(t.name))).join(', ');
            return `${ind}${lhs} = ${this.printExpr(stmt.init, level)}${trailing}`;
        }

        case 'objectDestructure': {
            const initCode = this.printExpr(stmt.init, level);
            const lines = stmt.targets.map(
                (t) => `${ind}${this.formatIdent(t.name)} = ${initCode}[${escapeSingleQuoted(t.key)}]`,
            );
            return lines.join('\n');
        }

        case 'assign': {
            const safePlan = this.analyzeSafeShapeCall(stmt.value);
            if (safePlan !== null) {
                const lhsStr = this.printExpr(stmt.target, level);
                const rawVarName = stmt.target.kind === 'varRef' ? stmt.target.name : undefined;
                return this.printSafeShapeAssignStmt(lhsStr, rawVarName, safePlan, level, ind, trailing);
            }
            return `${ind}${this.printExpr(stmt.target, level)} = ${this.printExpr(stmt.value, level)}${trailing}`;
        }

        case 'compoundAssign': {
            const opMap: Record<typeof stmt.op, string> = {
                numAdd: '+=',
                strConcat: '+=',
                sub: '-=',
                mul: '*=',
                div: '/=',
                mod: '%=',
            };
            return `${ind}${this.printExpr(stmt.target, level)} ${opMap[stmt.op]} ${this.printExpr(stmt.value, level)}${trailing}`;
        }

        case 'exprStmt':
            return `${ind}${this.printExpr(stmt.expr, level)}${trailing}`;

        case 'returnStmt': {
            if (stmt.value !== undefined) {
                const safePlan = this.analyzeSafeShapeCall(stmt.value);
                if (safePlan !== null) {
                    return this.printSafeShapeReturnStmt(safePlan, level, ind, trailing);
                }
                return `${ind}return ${this.printExpr(stmt.value, level)}${trailing}`;
            }
            return `${ind}return${trailing}`;
        }

        case 'throwStmt':
            return `${ind}raise ${this.printExpr(stmt.expr, level)}${trailing}`;

        case 'ifStmt':
            return this.printIfStmt(stmt, level, 'if');

        case 'forRange': {
            const start = this.printExpr(stmt.start, level);
            let end = this.printExpr(stmt.end, level);
            const stepVal = this.printExpr(stmt.step, level);
            const isUnitStep = stmt.step.kind === 'intLit' && stmt.step.value === 1;
            let rangeArgs: string;
            if (stmt.direction === 'up') {
                if (stmt.inclusive) {
                    end = this.needsParensForAdditive(stmt.end) ? `(${end}) + 1` : `${end} + 1`;
                }
                rangeArgs = isUnitStep ? `${start}, ${end}` : `${start}, ${end}, ${stepVal}`;
            } else {
                if (stmt.inclusive) {
                    end = this.needsParensForAdditive(stmt.end) ? `(${end}) - 1` : `${end} - 1`;
                }
                rangeArgs = `${start}, ${end}, -${stepVal}`;
            }
            const bodyStr = this.printBlockStmts(stmt.body, level + 1);
            return `${ind}for ${this.formatIdent(stmt.varName)} in range(${rangeArgs}):${trailing}\n${bodyStr}`;
        }

        case 'forLoop': {
            const out: string[] = [];
            if (stmt.init) {
                out.push(this.printStmt(stmt.init, level));
            }
            const cond = stmt.cond ? this.printExpr(stmt.cond, level) : 'True';
            const bodyStmts = [...stmt.body];
            if (stmt.update) {
                bodyStmts.push({ kind: 'exprStmt', expr: stmt.update });
            }
            out.push(`${ind}while ${cond}:\n${this.printBlockStmts(bodyStmts, level + 1)}`);
            return out.join('\n');
        }

        case 'forOf':
            return `${ind}for ${this.formatIdent(stmt.varName)} in ${this.printExpr(stmt.iterable, level)}:${trailing}\n${this.printBlockStmts(stmt.body, level + 1)}`;

        case 'forIn':
            return `${ind}for ${this.formatIdent(stmt.varName)} in ${this.printExpr(stmt.object, level)}:${trailing}\n${this.printBlockStmts(stmt.body, level + 1)}`;

        case 'whileStmt':
            return `${ind}while ${this.printExpr(stmt.cond, level)}:${trailing}\n${this.printBlockStmts(stmt.body, level + 1)}`;

        case 'switchStmt': {
            const discr = this.printExpr(stmt.discr, level);
            const out: string[] = [];
            let first = true;
            for (const c of stmt.cases) {
                const stmts = c.body.filter((s) => s.kind !== 'breakStmt');
                const kw = c.test === undefined ? 'else' : (first ? 'if' : 'elif');
                const header = c.test === undefined ? `${ind}else:` : `${ind}${kw} ${discr} == ${this.printExpr(c.test, level)}:`;
                out.push(`${header}\n${this.printBlockStmts(stmts, level + 1)}`);
                first = false;
            }
            return out.join('\n');
        }

        case 'tryStmt': {
            const out: string[] = [];
            out.push(`${ind}try:\n${this.printBlockStmts(stmt.tryBody, level + 1)}`);
            if (stmt.catchBody !== undefined) {
                const v = this.formatIdent(stmt.catchVar ?? 'e');
                out.push(`${ind}except Exception as ${v}:\n${this.printBlockStmts(stmt.catchBody, level + 1)}`);
            }
            if (stmt.finallyBody !== undefined) {
                out.push(`${ind}finally:\n${this.printBlockStmts(stmt.finallyBody, level + 1)}`);
            }
            return out.join('\n');
        }

        case 'breakStmt':
            return `${ind}break${trailing}`;

        case 'continueStmt':
            return `${ind}continue${trailing}`;

        case 'blockStmt':
            return this.printBlockStmts(stmt.body, level);

        case 'commentStmt':
            return '';

        default:
            return assertNever(stmt, 'PythonPrinter.printStmtBody');
        }
    }

    private printIfStmt(
        stmt: Extract<IRStmt, { kind: 'ifStmt' }>,
        level: number,
        keyword: 'if' | 'elif',
    ): string {
        const ind = this.ind(level);
        const condPlan = this.analyzeSafeShapeCall(stmt.cond);
        const condStr = (condPlan !== null && condPlan.boolFastDefault !== null)
            ? this.printSafeBoolFastExpr(condPlan, level, true)
            : this.printExpr(stmt.cond, level);
        const thenStr = this.printBlockStmts(stmt.thenBody, level + 1);
        let out = `${ind}${keyword} ${condStr}:\n${thenStr}`;
        if (stmt.elseBody !== undefined && stmt.elseBody.length > 0) {
            if (
                stmt.elseBody.length === 1
                && stmt.elseBody[0].kind === 'ifStmt'
                && !stmt.elseBody[0].comments?.leading?.length
            ) {
                out += `\n${this.printIfStmt(stmt.elseBody[0], level, 'elif')}`;
            } else {
                out += `\n${ind}else:\n${this.printBlockStmts(stmt.elseBody, level + 1)}`;
            }
        }
        return out;
    }

    private printBlockStmts(stmts: IRStmt[], level: number): string {
        if (stmts.length === 0) {
            return `${this.ind(level)}pass`;
        }
        return stmts.map((s) => this.printStmt(s, level)).filter((s) => s.length > 0).join('\n') || `${this.ind(level)}pass`;
    }

    // -----------------------------------------------------------------------
    // Exhaustive Expression Printer
    // -----------------------------------------------------------------------

    private printExpr(expr: IRExpr, level: number): string {
        switch (expr.kind) {
        case 'strLit':
            return escapeSingleQuoted(expr.value);

        case 'intLit':
            return expr.raw ?? String(expr.value);

        case 'floatLit':
            return expr.raw ?? String(expr.value);

        case 'boolLit':
            return expr.value ? 'True' : 'False';

        case 'nullLit':
            return 'None';

        case 'arrayLit':
            return this.printArrayLit(expr, level);

        case 'dictLit':
            return this.printDictLit(expr, level);

        case 'varRef': {
            if (expr.cryptoAlgo !== undefined) {
                return escapeSingleQuoted(expr.cryptoAlgo);
            }
            if (expr.name === 'MAX_SAFE_INTEGER') {
                return "float('inf')";
            }
            if (expr.isErrorClass || this.errorSet.has(expr.name)) {
                this.usedErrors.add(expr.name);
                return expr.name;
            } else if (this.precisionConstSet.has(expr.name)) {
                this.usedPrecisionConsts.add(expr.name);
                return expr.name;
            } else if (expr.name === 'Precise') {
                this.usedPrecise = true;
                return expr.name;
            } else if (this.wsInfraSet.has(expr.name)) {
                this.usedWsInfra.add(expr.name);
                return expr.name;
            }
            return this.formatIdent(expr.name);
        }

        case 'thisRef':
            return 'self';

        case 'propGet': {
            if (this.scriptMode && expr.prop === 'pro' && expr.target.kind === 'varRef' && expr.target.name === 'ccxt') {
                return 'ccxt';
            }
            const target = this.printExpr(expr.target, level);
            const prop = expr.isMethodRef
                ? (expr.snakeProp ?? irUnCamelCase(expr.prop))
                : this.formatProp(expr.prop, expr.target);
            return `${target}.${prop}`;
        }

        case 'propSet':
            return `${this.printExpr(expr.target, level)}.${this.formatProp(expr.prop, expr.target)} = ${this.printExpr(expr.value, level)}`;

        case 'strConcat':
            return `${this.printExpr(expr.left, level)} + ${this.printExpr(expr.right, level)}`;

        case 'numAdd':
            return `${this.printExpr(expr.left, level)} + ${this.printExpr(expr.right, level)}`;

        case 'strLen':
        case 'arrLen':
        case 'dictLen':
        case 'bytesLen':
            if (expr.target.kind === 'dictKeys') {
                return `len(${this.printExpr(expr.target.target, level)})`;
            }
            return `len(${this.printExpr(expr.target, level)})`;

        case 'strSlice':
        case 'arrSlice':
        case 'bytesSlice': {
            const target = this.printExpr(expr.target, level);
            const start = this.printExpr(expr.start, level);
            const end = expr.end !== undefined ? this.printExpr(expr.end, level) : '';
            return `${target}[${start}:${end}]`;
        }

        case 'dictGet': {
            if (expr.target.kind === 'thisRef') {
                return `getattr(self, ${this.printExpr(expr.key, level)})`;
            }
            if (this.scriptMode && this.isCcxtNamespace(expr.target)) {
                return `getattr(ccxt, ${this.printExpr(expr.key, level)})`;
            }
            return `${this.printExpr(expr.target, level)}[${this.printExpr(expr.key, level)}]`;
        }

        case 'arrGet':
        case 'strGet':
            return `${this.printExpr(expr.target, level)}[${this.printExpr(expr.index, level)}]`;

        case 'dictSet':
            if (expr.target.kind === 'thisRef') {
                return `setattr(self, ${this.printExpr(expr.key, level)}, ${this.printExpr(expr.value, level)})`;
            }
            return `${this.printExpr(expr.target, level)}[${this.printExpr(expr.key, level)}] = ${this.printExpr(expr.value, level)}`;

        case 'arrSet':
            return `${this.printExpr(expr.target, level)}[${this.printExpr(expr.index, level)}] = ${this.printExpr(expr.value, level)}`;

        case 'strIncludes':
            return `${this.printExpr(expr.search, level)} in ${this.printExpr(expr.target, level)}`;

        case 'arrIncludes':
            return `${this.printExpr(expr.item, level)} in ${this.printExpr(expr.target, level)}`;

        case 'dictHasKey':
            if (expr.target.kind === 'thisRef') {
                return `hasattr(self, ${this.printExpr(expr.key, level)})`;
            }
            return `${this.printExpr(expr.key, level)} in ${this.printExpr(expr.target, level)}`;

        case 'strIndexOf':
            return `${this.printExpr(expr.target, level)}.find(${this.printExpr(expr.search, level)})`;

        case 'arrIndexOf': {
            const t = this.printExpr(expr.target, level);
            const item = this.printExpr(expr.item, level);
            return `(${t}.index(${item}) if ${item} in ${t} else -1)`;
        }

        case 'strSplit':
            return `${this.printExpr(expr.target, level)}.split(${this.printExpr(expr.sep, level)})`;

        case 'arrJoin':
            return `${this.printExpr(expr.sep, level)}.join(${this.printExpr(expr.target, level)})`;

        case 'strReplace':
        case 'strReplaceAll':
            return `${this.printExpr(expr.target, level)}.replace(${this.printExpr(expr.search, level)}, ${this.printExpr(expr.replacement, level)})`;

        case 'strTrim':
            return `${this.printExpr(expr.target, level)}.strip()`;

        case 'strToLower':
            return `${this.printExpr(expr.target, level)}.lower()`;

        case 'strToUpper':
            return `${this.printExpr(expr.target, level)}.upper()`;

        case 'strStartsWith':
            return `${this.printExpr(expr.target, level)}.startswith(${this.printExpr(expr.prefix, level)})`;

        case 'strEndsWith':
            return `${this.printExpr(expr.target, level)}.endswith(${this.printExpr(expr.suffix, level)})`;

        case 'strPadStart':
            return `${this.printExpr(expr.target, level)}.rjust(${this.printExpr(expr.length, level)}, ${this.printExpr(expr.padChar, level)})`;

        case 'strPadEnd':
            return `${this.printExpr(expr.target, level)}.ljust(${this.printExpr(expr.length, level)}, ${this.printExpr(expr.padChar, level)})`;

        case 'toString':
            return `str(${this.printExpr(expr.target, level)})`;

        case 'arrPush':
            return `${this.printExpr(expr.target, level)}.append(${this.printExpr(expr.item, level)})`;

        case 'arrPop':
            return `${this.printExpr(expr.target, level)}.pop()`;

        case 'arrShift':
            return `${this.printExpr(expr.target, level)}.pop(0)`;

        case 'arrReverse':
            return `${this.printExpr(expr.target, level)}.reverse()`;

        case 'arrConcat':
            return `${this.printExpr(expr.target, level)} + ${this.printExpr(expr.other, level)}`;

        case 'dictKeys':
            return `list(${this.printExpr(expr.target, level)}.keys())`;

        case 'dictValues':
            return `list(${this.printExpr(expr.target, level)}.values())`;

        case 'dictDelete':
            return `del ${this.printExpr(expr.target, level)}[${this.printExpr(expr.key, level)}]`;

        case 'jsonParse':
            this.usedJson = true;
            return `json.loads(${this.printExpr(expr.arg, level)})`;

        case 'jsonStringify':
            this.usedJson = true;
            return `json.dumps(${this.printExpr(expr.arg, level)})`;

        case 'promiseAll': {
            const arg = this.printExpr(expr.arg, level);
            if (this.asyncMode) {
                this.usedAsyncio = true;
                return `asyncio.gather(*${arg})`;
            }
            return arg;
        }

        case 'mathUnary': {
            const a = this.printExpr(expr.arg, level);
            const op = expr.op;
            switch (op) {
            case 'floor': this.usedMath = true; return `int(math.floor(${a}))`;
            case 'ceil': this.usedMath = true; return `int(math.ceil(${a}))`;
            case 'round': return `int(round(${a}))`;
            case 'abs': return `abs(${a})`;
            case 'log': this.usedMath = true; return `math.log(${a})`;
            case 'sqrt': this.usedMath = true; return `math.sqrt(${a})`;
            case 'trunc': this.usedMath = true; return `int(math.trunc(${a}))`;
            default: return assertNever(op, 'PythonPrinter.mathUnary');
            }
        }

        case 'mathBinary': {
            const l = this.printExpr(expr.left, level);
            const r = this.printExpr(expr.right, level);
            const op = expr.op;
            switch (op) {
            case 'min': return `min(${l}, ${r})`;
            case 'max': return `max(${l}, ${r})`;
            case 'pow': this.usedMath = true; return `math.pow(${l}, ${r})`;
            default: return assertNever(op, 'PythonPrinter.mathBinary');
            }
        }

        case 'parseInt':
            return expr.radix !== undefined
                ? `int(${this.printExpr(expr.arg, level)}, ${this.printExpr(expr.radix, level)})`
                : `int(${this.printExpr(expr.arg, level)})`;

        case 'parseFloat':
            return `float(${this.printExpr(expr.arg, level)})`;

        case 'dateNow':
            this.usedTime = true;
            return 'int(time.time() * 1000)';

        case 'numberIsInteger':
            return `isinstance(${this.printExpr(expr.arg, level)}, int)`;

        case 'typeCheck': {
            const t = this.printExpr(expr.target, level);
            const notPrefix = expr.negated ? 'not ' : '';
            switch (expr.check) {
            case 'isArray': return `${notPrefix}isinstance(${t}, list)`;
            case 'isString': return `${notPrefix}isinstance(${t}, str)`;
            case 'isNumber': this.usedNumbers = true; return `${notPrefix}isinstance(${t}, numbers.Real)`;
            case 'isBool': return `${notPrefix}isinstance(${t}, bool)`;
            case 'isDict': return `${notPrefix}isinstance(${t}, dict)`;
            case 'isNull': return `${t} is ${notPrefix}None`;
            case 'instanceOf': {
                const clsName = expr.className ?? 'object';
                this.recordEmittedTypeName(clsName);
                return `${notPrefix}isinstance(${t}, ${clsName})`;
            }
            default: return assertNever(expr.check, 'PythonPrinter.typeCheck');
            }
        }

        case 'compare': {
            const l = this.printExpr(expr.left, level);
            const r = this.printExpr(expr.right, level);
            if ((expr.op === 'eq' || expr.op === 'neq') && (expr.right.kind === 'nullLit' || expr.left.kind === 'nullLit' || expr.right.kind === 'boolLit' || expr.left.kind === 'boolLit')) {
                return `${l} ${expr.op === 'eq' ? 'is' : 'is not'} ${r}`;
            }
            const opMap: Record<typeof expr.op, string> = {
                eq: '==',
                neq: '!=',
                lt: '<',
                lte: '<=',
                gt: '>',
                gte: '>=',
            };
            return `${l} ${opMap[expr.op]} ${r}`;
        }

        case 'arith': {
            const l = this.printExpr(expr.left, level);
            if (expr.op === 'neg') return `-${l}`;
            if (expr.op === 'pos') return `+${l}`;
            if (expr.op === 'bitNot') return `~${l}`;
            const r = expr.right ? this.printExpr(expr.right, level) : '0';
            const opMap: Record<Exclude<typeof expr.op, 'neg' | 'pos' | 'bitNot'>, string> = {
                sub: '-',
                mul: '*',
                div: '/',
                mod: '%',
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
            const op = expr.op === 'inc' ? '+= 1' : '-= 1';
            return `${this.printExpr(expr.operand, level)} ${op}`;
        }

        case 'logical': {
            const left = expr.left;
            if (expr.op === 'not' && left.kind === 'methodCall' && left.receiver.kind === 'thisRef' && left.method === 'inArray') {
                return this.printMembership(left.args, level, true);
            }
            const l = this.printExpr(left, level);
            if (expr.op === 'not') {
                return `not ${l}`;
            }
            const r = expr.right ? this.printExpr(expr.right, level) : '';
            return `${l} ${expr.op} ${r}`;
        }

        case 'truthy':
            return `bool(${this.printExpr(expr.expr, level)})`;

        case 'nullishCoalesce': {
            const l = this.printExpr(expr.left, level);
            const r = this.printExpr(expr.right, level);
            return `(${l} if ${l} is not None else ${r})`;
        }

        case 'methodCall': {
            if (expr.receiver.kind === 'thisRef') {
                const safePlan = this.analyzeSafeShapeCall(expr);
                if (safePlan !== null) {
                    return this.printSafeShapeExpr(safePlan, level);
                }
                const args = expr.args;
                switch (expr.method) {
                case 'strip':
                    return `${this.printOperand(args[0], level)}.strip()`;
                case 'binaryLength':
                    return `len(${this.printExpr(args[0], level)})`;
                case 'binaryConcat':
                    if (!args.length) return "b''";
                    if (args.length === 1) return this.printOperand(args[0], level);
                    return `(${args.map((a) => this.printOperand(a, level)).join(' + ')})`;
                case 'inArray':
                    return this.printMembership(args, level, false);
                case 'arrayConcat': {
                    const parts = args.map((a) => {
                        const value = this.printOperand(a, level);
                        return a.type.kind === 'array' || a.type.kind === 'tuple' ? value : `(${value} or [])`;
                    });
                    return `(${parts.join(' + ')})`;
                }
                case 'arraySlice': {
                    const target = this.printOperand(args[0], level);
                    const end = args[2] ? this.printExpr(args[2], level) : '';
                    return `${target}[${this.printExpr(args[1], level)}:${end}]`;
                }
                case 'sum': {
                    if (!args.length) return '0';
                    if (args.every((a) => a.type.kind === 'int' || a.type.kind === 'float')) {
                        if (args.length === 1) {
                            return this.printOperand(args[0], level);
                        }
                        return `(${args.map((a) => this.printOperand(a, level)).join(' + ')})`;
                    }
                    const terms: string[] = [];
                    let canInline = true;
                    for (const a of args) {
                        if (a.type.kind === 'int' || a.type.kind === 'float') {
                            terms.push(this.printOperand(a, level));
                        } else if (a.type.kind === 'null') {
                            terms.push('0');
                        } else if (this.isSimpleRepeatableExpr(a)) {
                            const v = this.printExpr(a, level);
                            terms.push(`(${v} if isinstance(${v}, (int, float)) else 0)`);
                        } else if (a.type.kind === 'nullable' && a.type.inner.kind === 'int') {
                            terms.push(`(${this.printOperand(a, level)} or 0)`);
                        } else {
                            canInline = false;
                            break;
                        }
                    }
                    if (canInline) {
                        return terms.length === 1 ? terms[0] : `(${terms.join(' + ')})`;
                    }
                    const printed = args.map((a) => this.printExpr(a, level));
                    const tuple = printed.length === 1 ? `${printed[0]},` : printed.join(', ');
                    return `sum(x for x in (${tuple}) if isinstance(x, (int, float)))`;
                }
                }
            }
            if (
                this.scriptMode
                && expr.receiver.kind === 'varRef'
                && expr.receiver.name === 'console'
                && (expr.method === 'log' || expr.method === 'warn' || expr.method === 'error')
            ) {
                const args = expr.args.map((a) => this.printExpr(a, level)).join(', ');
                return `print(${args})`;
            }
            if (this.scriptMode && expr.method === 'jsonStringifyWithNull') {
                this.usedJson = true;
                const args = expr.args.map((a) => this.printExpr(a, level)).join(', ');
                return `json.dumps(${args})`;
            }
            const recv = this.printExpr(expr.receiver, level);
            const mName = expr.receiver.kind === 'thisRef'
                ? (expr.isImplicitApi ? expr.method : expr.snakeMethod)
                : (this.uncamelcaseIdentifiers ? expr.snakeMethod : expr.method);
            const isHmac = expr.receiver.kind === 'thisRef' && expr.method === 'hmac';
            const args = expr.args.map((a) => {
                if (isHmac && a.kind === 'varRef' && a.cryptoAlgo !== undefined && HASHLIB_ALGOS.has(a.cryptoAlgo)) {
                    this.usedHashlib = true;
                    return `hashlib.${a.cryptoAlgo}`;
                }
                return this.printExpr(a, level);
            }).join(', ');
            return `${recv}.${mName}(${args})`;
        }

        case 'superCall': {
            const args = expr.args.map((a) => this.printExpr(a, level)).join(', ');
            if (expr.method === 'constructor') {
                return `super().__init__(${args})`;
            }
            return `super(${this.currentClassName}, self).${expr.snakeMethod}(${args})`;
        }

        case 'staticCall': {
            if (expr.className === 'Precise') {
                this.usedPrecise = true;
            }
            const args = expr.args.map((a) => this.printExpr(a, level)).join(', ');
            const mName = expr.className === 'Precise' ? expr.snakeMethod : expr.method;
            return `${expr.className}.${mName}(${args})`;
        }

        case 'funcCall': {
            if (expr.name === 'assert') {
                if (expr.args.length === 1) {
                    return `assert ${this.printExpr(expr.args[0], level)}`;
                }
                if (expr.args.length >= 2) {
                    return `assert ${this.printExpr(expr.args[0], level)}, ${this.printExpr(expr.args[1], level)}`;
                }
            }
            const isHmac = expr.name === 'hmac';
            const args = expr.args.map((a) => {
                if (isHmac && a.kind === 'varRef' && a.cryptoAlgo !== undefined && HASHLIB_ALGOS.has(a.cryptoAlgo)) {
                    this.usedHashlib = true;
                    return `hashlib.${a.cryptoAlgo}`;
                }
                return this.printExpr(a, level);
            }).join(', ');
            return `${expr.snakeName}(${args})`;
        }

        case 'dynamicCall': {
            const args = expr.args.map((a) => this.printExpr(a, level)).join(', ');
            return `${this.printExpr(expr.callee, level)}(${args})`;
        }

        case 'newExpr': {
            const args = expr.args.map((a) => this.printExpr(a, level)).join(', ');
            if (expr.targetExpr !== undefined) {
                return `${this.printExpr(expr.targetExpr, level)}(${args})`;
            }
            const cls = expr.className === 'Error' ? 'Exception' : expr.className;
            this.recordEmittedTypeName(cls);
            return `${cls}(${args})`;
        }

        case 'awaitExpr': {
            const inner = this.printExpr(expr.expr, level);
            if (!this.asyncMode) {
                return inner;
            }
            if (this.exampleMode && !this.inAsyncFunction) {
                this.usedAsyncio = true;
                return `asyncio.run(${inner})`;
            }
            return `await ${inner}`;
        }

        case 'ternary': {
            const cond = this.printExpr(expr.cond, level);
            const t = this.printExpr(expr.thenExpr, level);
            const f = this.printExpr(expr.elseExpr, level);
            return `${t} if ${cond} else ${f}`;
        }

        case 'cast':
            return this.printExpr(expr.expr, level);

        case 'paren':
            return `(${this.printExpr(expr.expr, level)})`;

        case 'lambda': {
            const params = expr.params.map((p) => this.formatIdent(p.name)).join(', ');
            const body = Array.isArray(expr.body) ? 'None' : this.printExpr(expr.body, level);
            return `lambda ${params}: ${body}`;
        }

        default:
            return assertNever(expr, 'PythonPrinter.printExpr');
        }
    }

    private analyzeMethodScope(fn: IRMethod): void {
        const locals = new Set<string>();
        const ineligible = new Set<string>();
        const declCounts = new Map<string, number>();
        const varDecls: Array<{ name: string; init: IRExpr }> = [];

        for (const p of fn.params) {
            locals.add(this.formatIdent(p.name));
            ineligible.add(p.name);
        }
        walkIR(fn.body, (node) => {
            switch (node.kind) {
            case 'varDecl':
                locals.add(this.formatIdent(node.name));
                declCounts.set(node.name, (declCounts.get(node.name) ?? 0) + 1);
                if (node.init === undefined) {
                    ineligible.add(node.name);
                } else {
                    varDecls.push({ name: node.name, init: node.init });
                }
                break;
            case 'forRange':
            case 'forOf':
            case 'forIn':
                locals.add(this.formatIdent(node.varName));
                ineligible.add(node.varName);
                break;
            case 'arrayDestructure':
                for (const t of node.targets) {
                    if (t !== null) {
                        locals.add(this.formatIdent(t.name));
                        ineligible.add(t.name);
                    }
                }
                break;
            case 'objectDestructure':
                for (const t of node.targets) {
                    locals.add(this.formatIdent(t.name));
                    ineligible.add(t.name);
                }
                break;
            case 'tryStmt':
                if (node.catchVar !== undefined) {
                    locals.add(this.formatIdent(node.catchVar));
                    ineligible.add(node.catchVar);
                }
                break;
            case 'lambda':
                for (const p of node.params) {
                    locals.add(this.formatIdent(p.name));
                    ineligible.add(p.name);
                }
                break;
            case 'assign':
            case 'compoundAssign':
                if (node.target.kind === 'varRef') {
                    ineligible.add(node.target.name);
                }
                break;
            case 'update':
                if (node.operand.kind === 'varRef') {
                    ineligible.add(node.operand.name);
                }
                break;
            }
        });

        this.methodLocals = locals;
        this.provenDictVars = new Set<string>();
        this.provenListVars = new Set<string>();

        const singleDecls = varDecls.filter((d) => !ineligible.has(d.name) && declCounts.get(d.name) === 1);
        let changed = true;
        while (changed) {
            changed = false;
            for (const d of singleDecls) {
                if (!this.provenDictVars.has(d.name) && this.isProvenDictExpr(d.init)) {
                    this.provenDictVars.add(d.name);
                    changed = true;
                }
                if (!this.provenListVars.has(d.name) && this.isProvenListExpr(d.init)) {
                    this.provenListVars.add(d.name);
                    changed = true;
                }
            }
        }
    }

    private allocTemp(prefix: '_v' | '_r'): string {
        let name = `${prefix}${this.tempCounter++}`;
        while (this.methodLocals.has(name)) {
            name = `${prefix}${this.tempCounter++}`;
        }
        this.methodLocals.add(name);
        return name;
    }

    private usesShadowedBuiltin(builtins: readonly string[]): boolean {
        return builtins.some((b) => this.methodLocals.has(b));
    }

    private isProvenDictExpr(expr: IRExpr): boolean {
        const u = unwrapCastParen(expr);
        if (u.kind === 'dictLit') return true;
        if (u.kind === 'varRef') return this.provenDictVars.has(u.name);
        if (u.kind === 'methodCall' && u.receiver.kind === 'thisRef') {
            if (u.method === 'safeDict' && u.args.length >= 3 && this.isProvenDictExpr(u.args[2])) {
                return true;
            }
            if (u.method === 'extend' || u.method === 'indexBy' || u.method === 'groupBy') {
                return true;
            }
        }
        return false;
    }

    private isProvenListExpr(expr: IRExpr): boolean {
        const u = unwrapCastParen(expr);
        if (u.kind === 'arrayLit' || u.kind === 'dictKeys' || u.kind === 'dictValues' || u.kind === 'strSplit') {
            return true;
        }
        if (u.kind === 'varRef') return this.provenListVars.has(u.name);
        if (u.kind === 'newExpr' && u.className !== undefined && (WS_CACHE_CLASSES.has(u.className) || WS_ORDERBOOK_SIDES.has(u.className))) {
            return true;
        }
        if (u.kind === 'methodCall' && u.receiver.kind === 'thisRef') {
            if (u.method === 'safeList' && u.args.length >= 3 && this.isProvenListExpr(u.args[2])) {
                return true;
            }
            if (u.method === 'filterBy') {
                return true;
            }
        }
        return false;
    }

    private isListTypedExpr(expr: IRExpr): boolean {
        if (this.isProvenListExpr(expr)) return true;
        const u = unwrapNullable(unwrapCastParen(expr).type);
        if (u.kind === 'array' || u.kind === 'tuple') return true;
        if (u.kind === 'class' && (WS_CACHE_CLASSES.has(u.name) || WS_ORDERBOOK_SIDES.has(u.name))) {
            return true;
        }
        return false;
    }

    private analyzeSafeShapeCall(expr: IRExpr): SafeShapePlan | null {
        if (this.scriptMode || !this.inInstanceMethod) {
            return null;
        }
        const call = unwrapCastParen(expr);
        if (call.kind !== 'methodCall' || call.receiver.kind !== 'thisRef') {
            return null;
        }
        if (call.method !== 'safeBool' && call.method !== 'safeDict' && call.method !== 'safeList') {
            return null;
        }
        if (call.args.length !== 2 && call.args.length !== 3) {
            return null;
        }
        const recv = unwrapCastParen(call.args[0]);
        const key = unwrapCastParen(call.args[1]);
        const defaultExpr = call.args.length === 3 ? unwrapCastParen(call.args[2]) : undefined;
        if (defaultExpr !== undefined && !isPureNonThrowingExpr(defaultExpr)) {
            return null;
        }

        const targetType: SafeShapePlan['targetType'] =
            call.method === 'safeBool' ? 'bool' : (call.method === 'safeDict' ? 'dict' : 'list');
        const boolFastDefault: false | true | null =
            (call.method === 'safeBool' && defaultExpr?.kind === 'boolLit')
                ? defaultExpr.value
                : null;

        let lookupKind: 'dict' | 'list';
        let keyKind: SafeShapePlan['keyKind'];
        let keyIntVal: number | undefined;
        let provenContainer: boolean;

        if (key.kind === 'strLit' || key.type.kind === 'string') {
            lookupKind = 'dict';
            keyKind = 'strNonNull';
            provenContainer = this.isProvenDictExpr(recv);
            if (!provenContainer && !isPureNonThrowingExpr(key)) {
                return null;
            }
        } else if (key.type.kind === 'nullable' && key.type.inner.kind === 'string') {
            if (!this.isSimpleRepeatableExpr(key) || !isPureNonThrowingExpr(key)) {
                return null;
            }
            lookupKind = 'dict';
            keyKind = 'strNullable';
            provenContainer = this.isProvenDictExpr(recv);
        } else if (key.kind === 'intLit' && key.value >= 0) {
            if (!this.isListTypedExpr(recv)) {
                return null;
            }
            lookupKind = 'list';
            keyKind = 'intLitNonNeg';
            keyIntVal = key.value;
            provenContainer = this.isProvenListExpr(recv);
        } else if (key.type.kind === 'int') {
            if (!this.isListTypedExpr(recv) || !this.isSimpleRepeatableExpr(key) || !isPureNonThrowingExpr(key)) {
                return null;
            }
            lookupKind = 'list';
            keyKind = 'intNonNull';
            provenContainer = this.isProvenListExpr(recv);
        } else {
            return null;
        }

        const neededBuiltins: string[] = [];
        if (boolFastDefault === null) {
            neededBuiltins.push('isinstance', targetType);
        }
        if (lookupKind === 'dict') {
            if (!provenContainer) {
                neededBuiltins.push('isinstance', 'dict');
            }
        } else {
            neededBuiltins.push('len');
            if (!provenContainer) {
                neededBuiltins.push('isinstance', 'list');
            }
        }
        if (this.usesShadowedBuiltin(neededBuiltins)) {
            return null;
        }

        const recvRepeatable = this.isSimpleRepeatableExpr(recv)
            && (keyKind !== 'strNullable' || !provenContainer || isPureNonThrowingExpr(recv));

        return {
            method: call.method,
            targetType,
            lookupKind,
            recv,
            provenContainer,
            recvRepeatable,
            key,
            keyKind,
            keyIntVal,
            defaultExpr,
            boolFastDefault,
        };
    }

    private needsSafeRecvTemp(plan: SafeShapePlan): boolean {
        return !plan.recvRepeatable && (
            plan.lookupKind === 'list'
            || !plan.provenContainer
            || plan.keyKind === 'strNullable'
        );
    }

    private printSafeDefaultExpr(defaultExpr: IRExpr | undefined, level: number): string {
        if (defaultExpr === undefined || defaultExpr.kind === 'nullLit') {
            return 'None';
        }
        return this.printExpr(defaultExpr, level);
    }

    private printSafeBoolFastWithRecv(
        plan: SafeShapePlan,
        rStr: string,
        rOpStr: string,
        kStr: string,
        kOpStr: string,
        topLevel: boolean,
    ): string {
        const isFalseDef = plan.boolFastDefault === false;
        let core: string;
        if (plan.lookupKind === 'dict') {
            if (isFalseDef) {
                const parts: string[] = [];
                if (!plan.provenContainer) parts.push(`isinstance(${rStr}, dict)`);
                if (plan.keyKind === 'strNullable') parts.push(`${kOpStr} is not None`);
                parts.push(`${rOpStr}.get(${kStr}) is True`);
                core = parts.join(' and ');
            } else {
                const parts: string[] = [];
                if (!plan.provenContainer) parts.push(`not isinstance(${rStr}, dict)`);
                if (plan.keyKind === 'strNullable') parts.push(`${kOpStr} is None`);
                parts.push(`${rOpStr}.get(${kStr}) is not False`);
                core = parts.join(' or ');
            }
        } else {
            const idxCheck = plan.keyKind === 'intLitNonNeg'
                ? `len(${rStr}) > ${plan.keyIntVal}`
                : `0 <= ${kOpStr} < len(${rStr})`;
            const idxMiss = plan.keyKind === 'intLitNonNeg'
                ? `len(${rStr}) <= ${plan.keyIntVal}`
                : `not (0 <= ${kOpStr} < len(${rStr}))`;
            const idxExpr = plan.keyKind === 'intLitNonNeg' ? String(plan.keyIntVal) : kStr;
            if (isFalseDef) {
                const parts: string[] = [];
                if (!plan.provenContainer) parts.push(`isinstance(${rStr}, list)`);
                parts.push(idxCheck);
                parts.push(`${rOpStr}[${idxExpr}] is True`);
                core = parts.join(' and ');
            } else {
                const parts: string[] = [];
                if (!plan.provenContainer) parts.push(`not isinstance(${rStr}, list)`);
                parts.push(idxMiss);
                parts.push(`${rOpStr}[${idxExpr}] is not False`);
                core = parts.join(' or ');
            }
        }
        return topLevel ? core : `(${core})`;
    }

    private printSafeBoolFastExpr(plan: SafeShapePlan, level: number, topLevel: boolean): string {
        const kStr = this.printExpr(plan.key, level);
        const kOpStr = this.printOperand(plan.key, level);
        if (!this.needsSafeRecvTemp(plan)) {
            const rStr = this.printExpr(plan.recv, level);
            const rOpStr = this.printOperand(plan.recv, level);
            return this.printSafeBoolFastWithRecv(plan, rStr, rOpStr, kStr, kOpStr, topLevel);
        }
        const rTemp = this.allocTemp('_r');
        const rExpr = this.printExpr(plan.recv, level);
        const isFalseDef = plan.boolFastDefault === false;
        let core: string;
        if (plan.lookupKind === 'dict') {
            if (isFalseDef) {
                const parts: string[] = [];
                parts.push(plan.provenContainer ? `(${rTemp} := ${rExpr}) is not None` : `isinstance(${rTemp} := ${rExpr}, dict)`);
                if (plan.keyKind === 'strNullable') parts.push(`${kOpStr} is not None`);
                parts.push(`${rTemp}.get(${kStr}) is True`);
                core = parts.join(' and ');
            } else {
                const parts: string[] = [];
                parts.push(plan.provenContainer ? `(${rTemp} := ${rExpr}) is None` : `not isinstance(${rTemp} := ${rExpr}, dict)`);
                if (plan.keyKind === 'strNullable') parts.push(`${kOpStr} is None`);
                parts.push(`${rTemp}.get(${kStr}) is not False`);
                core = parts.join(' or ');
            }
        } else {
            const idxExpr = plan.keyKind === 'intLitNonNeg' ? String(plan.keyIntVal) : kStr;
            if (isFalseDef) {
                const parts: string[] = [];
                if (!plan.provenContainer) {
                    parts.push(`isinstance(${rTemp} := ${rExpr}, list)`);
                    parts.push(plan.keyKind === 'intLitNonNeg' ? `len(${rTemp}) > ${plan.keyIntVal}` : `0 <= ${kOpStr} < len(${rTemp})`);
                } else {
                    parts.push(plan.keyKind === 'intLitNonNeg' ? `len(${rTemp} := ${rExpr}) > ${plan.keyIntVal}` : `len(${rTemp} := ${rExpr}) > ${kOpStr} >= 0`);
                }
                parts.push(`${rTemp}[${idxExpr}] is True`);
                core = parts.join(' and ');
            } else {
                const parts: string[] = [];
                if (!plan.provenContainer) {
                    parts.push(`not isinstance(${rTemp} := ${rExpr}, list)`);
                    parts.push(plan.keyKind === 'intLitNonNeg' ? `len(${rTemp}) <= ${plan.keyIntVal}` : `not (0 <= ${kOpStr} < len(${rTemp}))`);
                } else {
                    parts.push(plan.keyKind === 'intLitNonNeg' ? `len(${rTemp} := ${rExpr}) <= ${plan.keyIntVal}` : `not (len(${rTemp} := ${rExpr}) > ${kOpStr} >= 0)`);
                }
                parts.push(`${rTemp}[${idxExpr}] is not False`);
                core = parts.join(' or ');
            }
        }
        return topLevel ? core : `(${core})`;
    }

    private printSafeShapeLookupExpr(
        plan: SafeShapePlan,
        rStr: string,
        rOpStr: string,
        kStr: string,
        kOpStr: string,
    ): string {
        if (plan.lookupKind === 'dict') {
            if (plan.provenContainer) {
                return plan.keyKind === 'strNullable'
                    ? `${rOpStr}.get(${kStr}) if ${kOpStr} is not None else None`
                    : `${rOpStr}.get(${kStr})`;
            }
            return plan.keyKind === 'strNullable'
                ? `${rOpStr}.get(${kStr}) if isinstance(${rStr}, dict) and ${kOpStr} is not None else None`
                : `${rOpStr}.get(${kStr}) if isinstance(${rStr}, dict) else None`;
        }
        const idxExpr = plan.keyKind === 'intLitNonNeg' ? String(plan.keyIntVal) : kStr;
        const bounds = plan.keyKind === 'intLitNonNeg'
            ? `len(${rStr}) > ${plan.keyIntVal}`
            : `0 <= ${kOpStr} < len(${rStr})`;
        if (plan.provenContainer) {
            return `${rOpStr}[${idxExpr}] if ${bounds} else None`;
        }
        return `${rOpStr}[${idxExpr}] if isinstance(${rStr}, list) and ${bounds} else None`;
    }

    private emitSafeRecvPreStmt(plan: SafeShapePlan, level: number, ind: string): { preStmt: string | null; rStr: string; rOpStr: string } {
        if (!this.needsSafeRecvTemp(plan)) {
            return {
                preStmt: null,
                rStr: this.printExpr(plan.recv, level),
                rOpStr: this.printOperand(plan.recv, level),
            };
        }
        const rTemp = this.allocTemp('_r');
        const nestedPlan = this.analyzeSafeShapeCall(plan.recv);
        const preStmt = nestedPlan !== null
            ? this.printSafeShapeAssignStmt(rTemp, rTemp, nestedPlan, level, ind, '')
            : `${ind}${rTemp} = ${this.printExpr(plan.recv, level)}`;
        return { preStmt, rStr: rTemp, rOpStr: rTemp };
    }

    private printSafeShapeAssignStmt(
        lhsStr: string,
        rawVarName: string | undefined,
        plan: SafeShapePlan,
        level: number,
        ind: string,
        trailing: string,
    ): string {
        const lines: string[] = [];
        const { preStmt, rStr, rOpStr } = this.emitSafeRecvPreStmt(plan, level, ind);
        if (preStmt !== null) {
            lines.push(preStmt);
        }
        const kStr = this.printExpr(plan.key, level);
        const kOpStr = this.printOperand(plan.key, level);
        if (plan.boolFastDefault !== null) {
            const expr = this.printSafeBoolFastWithRecv(plan, rStr, rOpStr, kStr, kOpStr, true);
            lines.push(`${ind}${lhsStr} = ${expr}${trailing}`);
            return lines.join('\n');
        }
        const lookup = this.printSafeShapeLookupExpr(plan, rStr, rOpStr, kStr, kOpStr);
        if (rawVarName !== undefined && !exprReferencesVar(plan.defaultExpr, rawVarName)) {
            const defCode = this.printSafeDefaultExpr(plan.defaultExpr, level + 1);
            lines.push(`${ind}${lhsStr} = ${lookup}${trailing}`);
            lines.push(`${ind}if not isinstance(${lhsStr}, ${plan.targetType}):`);
            lines.push(`${this.ind(level + 1)}${lhsStr} = ${defCode}`);
            return lines.join('\n');
        }
        const vTemp = this.allocTemp('_v');
        const defCode = this.printSafeDefaultExpr(plan.defaultExpr, level);
        lines.push(`${ind}${vTemp} = ${lookup}`);
        lines.push(`${ind}${lhsStr} = ${vTemp} if isinstance(${vTemp}, ${plan.targetType}) else ${defCode}${trailing}`);
        return lines.join('\n');
    }

    private printSafeShapeReturnStmt(
        plan: SafeShapePlan,
        level: number,
        ind: string,
        trailing: string,
    ): string {
        const lines: string[] = [];
        const { preStmt, rStr, rOpStr } = this.emitSafeRecvPreStmt(plan, level, ind);
        if (preStmt !== null) {
            lines.push(preStmt);
        }
        const kStr = this.printExpr(plan.key, level);
        const kOpStr = this.printOperand(plan.key, level);
        if (plan.boolFastDefault !== null) {
            const expr = this.printSafeBoolFastWithRecv(plan, rStr, rOpStr, kStr, kOpStr, true);
            lines.push(`${ind}return ${expr}${trailing}`);
            return lines.join('\n');
        }
        const vTemp = this.allocTemp('_v');
        const lookup = this.printSafeShapeLookupExpr(plan, rStr, rOpStr, kStr, kOpStr);
        const defCode = this.printSafeDefaultExpr(plan.defaultExpr, level);
        lines.push(`${ind}${vTemp} = ${lookup}`);
        lines.push(`${ind}return ${vTemp} if isinstance(${vTemp}, ${plan.targetType}) else ${defCode}${trailing}`);
        return lines.join('\n');
    }

    private printSafeShapeExpr(plan: SafeShapePlan, level: number): string {
        if (plan.boolFastDefault !== null) {
            return this.printSafeBoolFastExpr(plan, level, false);
        }
        const vTemp = this.allocTemp('_v');
        const kStr = this.printExpr(plan.key, level);
        const kOpStr = this.printOperand(plan.key, level);
        const defCode = this.printSafeDefaultExpr(plan.defaultExpr, level);
        const needTemp = this.needsSafeRecvTemp(plan);
        const guards: string[] = [];
        let access: string;
        if (!needTemp) {
            const rStr = this.printExpr(plan.recv, level);
            const rOpStr = this.printOperand(plan.recv, level);
            if (plan.lookupKind === 'dict') {
                if (!plan.provenContainer) guards.push(`isinstance(${rStr}, dict)`);
                if (plan.keyKind === 'strNullable') guards.push(`${kOpStr} is not None`);
                access = `${rOpStr}.get(${kStr})`;
            } else {
                if (!plan.provenContainer) guards.push(`isinstance(${rStr}, list)`);
                guards.push(plan.keyKind === 'intLitNonNeg' ? `len(${rStr}) > ${plan.keyIntVal}` : `0 <= ${kOpStr} < len(${rStr})`);
                const idxExpr = plan.keyKind === 'intLitNonNeg' ? String(plan.keyIntVal) : kStr;
                access = `${rOpStr}[${idxExpr}]`;
            }
        } else {
            const rTemp = this.allocTemp('_r');
            const rExpr = this.printExpr(plan.recv, level);
            if (plan.lookupKind === 'dict') {
                guards.push(plan.provenContainer ? `(${rTemp} := ${rExpr}) is not None` : `isinstance(${rTemp} := ${rExpr}, dict)`);
                if (plan.keyKind === 'strNullable') guards.push(`${kOpStr} is not None`);
                access = `${rTemp}.get(${kStr})`;
            } else {
                if (!plan.provenContainer) {
                    guards.push(`isinstance(${rTemp} := ${rExpr}, list)`);
                    guards.push(plan.keyKind === 'intLitNonNeg' ? `len(${rTemp}) > ${plan.keyIntVal}` : `0 <= ${kOpStr} < len(${rTemp})`);
                } else {
                    guards.push(plan.keyKind === 'intLitNonNeg' ? `len(${rTemp} := ${rExpr}) > ${plan.keyIntVal}` : `len(${rTemp} := ${rExpr}) > ${kOpStr} >= 0`);
                }
                const idxExpr = plan.keyKind === 'intLitNonNeg' ? String(plan.keyIntVal) : kStr;
                access = `${rTemp}[${idxExpr}]`;
            }
        }
        guards.push(`isinstance(${vTemp} := ${access}, ${plan.targetType})`);
        return `(${vTemp} if ${guards.join(' and ')} else ${defCode})`;
    }

    private isSimpleRepeatableExpr(expr: IRExpr): boolean {
        switch (expr.kind) {
        case 'strLit':
        case 'intLit':
        case 'floatLit':
        case 'boolLit':
        case 'nullLit':
        case 'varRef':
        case 'thisRef':
            return true;
        case 'propGet':
            return this.isSimpleRepeatableExpr(expr.target);
        case 'dictGet':
            return this.isSimpleRepeatableExpr(expr.target) && this.isSimpleRepeatableExpr(expr.key);
        case 'arrGet':
            return this.isSimpleRepeatableExpr(expr.target) && this.isSimpleRepeatableExpr(expr.index);
        case 'paren':
        case 'cast':
            return this.isSimpleRepeatableExpr(expr.expr);
        default:
            return false;
        }
    }

    // A native operator or subscript no longer has the call's argument parentheses.
    private printOperand(expr: IRExpr, level: number): string {
        const value = this.printExpr(expr, level);
        switch (expr.kind) {
        case 'strConcat': case 'numAdd': case 'arrConcat': case 'arith':
        case 'compare': case 'logical': case 'dictHasKey': case 'arrIncludes': case 'strIncludes':
        case 'typeCheck': case 'ternary': case 'awaitExpr': case 'cast': case 'lambda':
            return `(${value})`;
        default:
            return value;
        }
    }

    private printMembership(args: IRExpr[], level: number, negated: boolean): string {
        // Membership chains with equality and identity in Python, e.g. a in b is False.
        const needle = this.printOperand(args[0], level);
        const haystack = this.printOperand(args[1], level);
        return `(${needle} ${negated ? 'not in' : 'in'} ${haystack})`;
    }

    private printArrayLit(expr: Extract<IRExpr, { kind: 'arrayLit' }>, level: number): string {
        if (expr.elements.length === 0) {
            return '[]';
        }
        const hasComplex = expr.elements.some(
            (e) => e.comments !== undefined || e.expr.kind === 'dictLit' || e.expr.kind === 'arrayLit',
        );
        if (!hasComplex && expr.elements.length <= 6) {
            const items = expr.elements.map((e) => (e.spread ? `*${this.printExpr(e.expr, level)}` : this.printExpr(e.expr, level)));
            const inline = `[${items.join(', ')}]`;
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
            const val = e.spread ? `*${this.printExpr(e.expr, level + 1)}` : this.printExpr(e.expr, level + 1);
            rows.push(`${childInd}${val},${trail}`);
        }
        return `[\n${rows.join('\n')}\n${this.ind(level)}]`;
    }

    private printDictLit(expr: Extract<IRExpr, { kind: 'dictLit' }>, level: number): string {
        if (expr.entries.length === 0) {
            return '{}';
        }
        const childInd = this.ind(level + 1);
        const rows: string[] = [];
        for (const entry of expr.entries) {
            const lead = this.renderLeadingComments(entry.comments, level + 1);
            if (lead) rows.push(lead);
            const trail = this.renderTrailingComments(entry.comments);
            if (entry.spread) {
                rows.push(`${childInd}**${this.printExpr(entry.value, level + 1)},${trail}`);
            } else {
                const k = this.printExpr(entry.key, level + 1);
                const v = this.printExpr(entry.value, level + 1);
                rows.push(`${childInd}${k}: ${v},${trail}`);
            }
        }
        return `{\n${rows.join('\n')}\n${this.ind(level)}}`;
    }

    private needsParensForAdditive(expr: IRExpr): boolean {
        return expr.kind === 'arith' || expr.kind === 'numAdd' || expr.kind === 'ternary' || expr.kind === 'logical';
    }

    // -----------------------------------------------------------------------
    // Comments & Docstrings (Pure string formatting, zero regex post-passes)
    // -----------------------------------------------------------------------

    private renderLeadingComments(comments: IRComments | undefined, level: number): string {
        if (!comments?.leading || comments.leading.length === 0) {
            return '';
        }
        return comments.leading.map((c) => this.formatLineComments(c, level)).join('\n');
    }

    private renderTrailingComments(comments: IRComments | undefined): string {
        if (!comments?.trailing || comments.trailing.length === 0) {
            return '';
        }
        const parts = comments.trailing.map((c) => {
            const cleaned = this.stripCommentDelimiters(c).trim();
            return cleaned ? `# ${cleaned}` : '#';
        });
        return `  ${parts.join(' ')}`;
    }

    private formatLineComments(c: IRComment, level: number): string {
        const ind = this.ind(level);
        const lines = splitCommentLines(c);
        return lines.map((line) => {
            let body = line;
            if (body.startsWith('//')) {
                body = body.slice(2).trimEnd();
            } else if (body.startsWith('/*')) {
                body = body.slice(2).replace(/\*\/$/, '').trim();
            } else if (body.startsWith('*/')) {
                body = body.slice(2).trim();
            } else if (body.startsWith('*')) {
                body = body.slice(1).trimEnd();
            }
            if (body.length === 0) {
                return `${ind}#`;
            }
            return body.startsWith(' ') ? `${ind}#${body}` : `${ind}# ${body}`;
        }).join('\n');
    }

    private formatDocLiterals(line: string): string {
        // Keep URLs and quoted wire values such as 'false' verbatim.
        return line.split(/(https?:\/\/\S+|['"`](?:true|false|null|undefined)['"`])/g).map((text, i) => {
            if (i % 2) return text;
            return text.replace(/\b(true|false)\b/g, (value) => value === 'true' ? 'True' : 'False')
                .replace(/(?<!-)\b(?:undefined|null)\b/g, 'None')
                .replace(/\bNone(?:\/[Nn]one)+\b/g, 'None')
                .replace(/(!==|===) None\b/g, (_, op) => op === '!==' ? 'is not None' : 'is None');
        }).join('');
    }

    private formatDocstring(c: IRComment, level: number): string {
        const ind = this.ind(level);
        const rawLines = splitCommentLines(c);
        const docLines: string[] = [];
        let prevWasSee = false;
        for (const raw of rawLines) {
            if (raw === '/**' || raw === '*/') {
                continue;
            }
            let line = raw;
            if (line.startsWith('/**')) line = line.slice(3).trim();
            if (line.endsWith('*/')) line = line.slice(0, -2).trim();
            if (line.startsWith('*')) line = line.slice(1).trim();
            if (line.startsWith('@method') || line.startsWith('@name ')) {
                continue;
            }
            const isSee = line.startsWith('@see ');
            if (isSee && !prevWasSee && docLines.length > 0 && docLines[docLines.length - 1] !== '') {
                docLines.push('');
            } else if (!isSee && prevWasSee && line.length > 0 && docLines[docLines.length - 1] !== '') {
                docLines.push('');
            }
            prevWasSee = isSee;

            if (!isSee) line = this.formatDocLiterals(line);
            line = line.replace(/\[([^\[\]]*)\]\{@link ([^}]+)\}/g, '`$1 <$2>`');
            if (line.startsWith('@description ')) {
                line = line.slice('@description '.length);
            } else if (isSee) {
                line = line.slice('@see '.length);
            } else if (line.startsWith('@returns ')) {
                const rest = line.slice('@returns '.length);
                const m = rest.match(/^\{([^}]+)\}\s*(.*)$/);
                if (m) {
                    const pyType = m[1].replace(/\bstring\b/g, 'str').replace(/\bobject\b/g, 'dict');
                    line = m[2] ? `:returns ${pyType}: ${m[2]}` : `:returns ${pyType}:`;
                } else {
                    line = `:returns: ${rest}`;
                }
            } else if (line.startsWith('@param ')) {
                const rest = line.slice('@param '.length);
                const m = rest.match(/^\{([^}]+)\}\s+([a-zA-Z0-9_\-\.\[\]\']+)\s*(.*)$/);
                if (m) {
                    const pyType = m[1].replace(/\bstring\b/g, 'str').replace(/\bobject\b/g, 'dict');
                    const paramName = m[2].replace(/^([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_-]+)$/, "$1['$2']");
                    line = m[3] ? `:param ${pyType} ${paramName}: ${m[3]}` : `:param ${pyType} ${paramName}:`;
                }
            }
            line = line.replaceAll('"""', '\\"\\"\\"').trimEnd();
            docLines.push(line ? `${ind}${line}` : '');
        }
        return `${ind}"""\n${docLines.join('\n')}\n${ind}"""`;
    }

    private stripCommentDelimiters(c: IRComment): string {
        const s = c.text.trim();
        if (s.startsWith('//')) return s.slice(2);
        if (s.startsWith('/*') && s.endsWith('*/')) return s.slice(2, -2);
        return s;
    }
}

export { unwrapNullable };
