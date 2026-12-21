// Clean extension interface for all IR language printers (Python, PHP, Go, Java, C#, Rust).

import type { IRComment, IRComments, IRModule } from './types.js';

export type IRTargetLang = 'python' | 'php' | 'go' | 'java' | 'csharp' | 'rust';

export interface IRPrintOptions {
    /** Emit async (default true) or sync exchange output. */
    async?: boolean;
    /** Include CCXT generated-file banner header (default true). */
    includeHeader?: boolean;
    /** Include module-level import/use statements (default matches includeHeader). */
    includeImports?: boolean;
    /** Override exchange class namespace / package when needed. */
    namespace?: string;
    /** Indentation unit (default 4 spaces). */
    indentUnit?: string;
    /** Omit return type annotations on methods with parameters (used for base Exchange/PredictionExchange). */
    skipParameterizedReturnTypes?: boolean;
    /** Convert camelCase local variables, parameters, class properties, and non-this member accesses/calls to snake_case (tests & examples). */
    uncamelcaseIdentifiers?: boolean;
    /** Omit parameter and return type annotations (tests & examples). */
    omitTypeAnnotations?: boolean;
    /** PHP: wrap async function/method bodies in `return Async\\async(function () use (...) { ... }) ();` instead of flat `do_*` stubs. */
    phpAsyncClosure?: boolean;
    /** PHP: emit `catch (\\Throwable $e)` instead of `catch (Exception $e)` (tests). */
    phpCatchThrowable?: boolean;
    /** PHP: prepend `#[\\AllowDynamicProperties]` above class declarations (testMainClass). */
    phpAllowDynamicProperties?: boolean;
    /** Script/test mode: translate console.log, ccxt.* instantiation, exchange.jsonStringifyWithNull, testSharedMethods calls, and dynamic exchange calls. */
    scriptMode?: boolean;
    /** Example mode (with scriptMode): emit `asyncio.run(...)` for top-level awaits and auto-append `await <ex>.close()` in Python async example functions. */
    exampleMode?: boolean;
    /** PHP (with scriptMode): use `\\ccxt\\async\\<id>` (true) vs `\\ccxt\\<id>` (false) for `new ccxt.<id>(...)`. Defaults to `async`. */
    phpAsyncCcxtNew?: boolean;
}

export interface IRPrinter {
    readonly lang: IRTargetLang;
    printModule(mod: IRModule, opts?: IRPrintOptions): string;
}

// ---------------------------------------------------------------------------
// Shared pure helpers for all thin printers (zero regex post-passes)
// ---------------------------------------------------------------------------

const UNCAMEL_CACHE = new Map<string, string>([
    ['fetchOHLCVWs', 'fetch_ohlcv_ws'],
]);
const HAS_UPPER_RX = /[A-Z]/;
const UNCAMEL_RX_1 = /[a-z0-9][A-Z]/g;
const UNCAMEL_RX_2 = /[A-Z0-9][A-Z0-9][a-z][^$]/g;
const UNCAMEL_RX_3 = /[a-z][0-9]$/g;

/**
 * Canonical CCXT unCamelCase matching ts/src/base/functions/string.ts.
 * Handles acronyms and trailing digits: parseOHLCVs -> parse_ohlcvs,
 * safeString2 -> safe_string_2, fetchL2OrderBook -> fetch_l2_order_book.
 */
export function irUnCamelCase(s: string): string {
    const cached = UNCAMEL_CACHE.get(s);
    if (cached !== undefined) {
        return cached;
    }
    const out = HAS_UPPER_RX.test(s)
        ? s
            .replace(UNCAMEL_RX_1, (x) => x[0] + '_' + x[1])
            .replace(UNCAMEL_RX_2, (x) => x[0] + '_' + x[1] + x[2] + x[3])
            .replace(UNCAMEL_RX_3, (x) => x[0] + '_' + x[1])
            .toLowerCase()
        : s;
    if (UNCAMEL_CACHE.size < 32768) {
        UNCAMEL_CACHE.set(s, out);
    }
    return out;
}

const INDENT_4 = Array.from({ length: 32 }, (_, i) => '    '.repeat(i));
const INDENT_TAB = Array.from({ length: 32 }, (_, i) => '\t'.repeat(i));
const INDENT_2 = Array.from({ length: 32 }, (_, i) => '  '.repeat(i));

export function indentOf(level: number, unit = '    '): string {
    if (level < 32) {
        if (unit === '    ') return INDENT_4[level];
        if (unit === '\t') return INDENT_TAB[level];
        if (unit === '  ') return INDENT_2[level];
    }
    return unit.repeat(level);
}

const PY_SPECIAL_RX = /[\\'\x00-\x1f\x7f]/;
const PHP_CONTROL_RX = /[\x00-\x1f\x7f]/;
const PHP_SINGLE_SPECIAL_RX = /[\\']/;

/** Escape a string value for single-quoted literals in Python. */
export function escapeSingleQuoted(value: string): string {
    if (!PY_SPECIAL_RX.test(value)) {
        return `'${value}'`;
    }
    let out = '';
    for (let i = 0; i < value.length; i++) {
        const ch = value[i];
        const code = value.charCodeAt(i);
        if (ch === '\\') {
            out += '\\\\';
        } else if (ch === '\'') {
            out += '\\\'';
        } else if (ch === '\n') {
            out += '\\n';
        } else if (ch === '\r') {
            out += '\\r';
        } else if (ch === '\t') {
            out += '\\t';
        } else if (code < 0x20 || code === 0x7f) {
            out += '\\x' + code.toString(16).padStart(2, '0');
        } else {
            out += ch;
        }
    }
    return `'${out}'`;
}

/**
 * Escape a string value for PHP.
 * PHP single-quoted strings do NOT interpret \n, \r, \t, or \0, so any literal
 * containing ASCII control characters must be double-quoted with proper escapes.
 */
export function escapePhpString(value: string): string {
    if (!PHP_CONTROL_RX.test(value)) {
        if (!PHP_SINGLE_SPECIAL_RX.test(value)) {
            return `'${value}'`;
        }
        let out = '';
        for (let i = 0; i < value.length; i++) {
            const ch = value[i];
            if (ch === '\\') {
                out += '\\\\';
            } else if (ch === '\'') {
                out += '\\\'';
            } else {
                out += ch;
            }
        }
        return `'${out}'`;
    }
    let out = '';
    for (let i = 0; i < value.length; i++) {
        const ch = value[i];
        const code = value.charCodeAt(i);
        if (ch === '\\') {
            out += '\\\\';
        } else if (ch === '"') {
            out += '\\"';
        } else if (ch === '$') {
            out += '\\$';
        } else if (ch === '\n') {
            out += '\\n';
        } else if (ch === '\r') {
            out += '\\r';
        } else if (ch === '\t') {
            out += '\\t';
        } else if (code === 0) {
            const next = i + 1 < value.length ? value.charCodeAt(i + 1) : -1;
            out += (next >= 0x30 && next <= 0x37) ? '\\x00' : '\\0';
        } else if (code < 0x20 || code === 0x7f) {
            out += '\\x' + code.toString(16).padStart(2, '0');
        } else {
            out += ch;
        }
    }
    return `"${out}"`;
}

export function hasComments(comments?: IRComments): boolean {
    return Boolean(
        (comments?.leading && comments.leading.length > 0)
        || (comments?.trailing && comments.trailing.length > 0)
    );
}

export function splitCommentLines(comment: IRComment): string[] {
    const text = comment.text;
    if (text.indexOf('\n') === -1) {
        return [text.trim()];
    }
    return text.split('\n').map((l) => l.trim());
}
