// Authoritative list of deleted CCXT runtime helpers per static target language.
// Inlined from ast-transpiler/src/typeInfo.ts so ccxt build drivers and tests have
// zero dependency on the external ast-transpiler package.

export const FORBIDDEN_HELPERS_BY_LANG = {
    java: [
        'Helpers.GetValue', 'Helpers.add', 'Helpers.addElementToObject', 'Helpers.callDynamically',
        'Helpers.concat', 'Helpers.divide', 'Helpers.getArg', 'Helpers.getArrayLength',
        'Helpers.getIndexOf', 'Helpers.inOp', 'Helpers.isArray', 'Helpers.isEqual',
        'Helpers.isGreaterThan', 'Helpers.isGreaterThanOrEqual', 'Helpers.isInstance',
        'Helpers.isLessThan', 'Helpers.isLessThanOrEqual', 'Helpers.isNumber', 'Helpers.isTrue',
        'Helpers.json', 'Helpers.mathMax', 'Helpers.mathMin', 'Helpers.mathPow', 'Helpers.mod',
        'Helpers.multiply', 'Helpers.newMap', 'Helpers.objectKeys', 'Helpers.objectValues',
        'Helpers.opNeg', 'Helpers.padEnd', 'Helpers.padStart', 'Helpers.parseFloat',
        'Helpers.parseInt', 'Helpers.parseJson', 'Helpers.promiseAll', 'Helpers.replace',
        'Helpers.replaceAll', 'Helpers.slice', 'Helpers.split', 'Helpers.subtract',
        'Helpers.throwDynamicException', 'Helpers.toInt', 'Helpers.toLongOrNull',
        'Helpers.toMapArg', 'Helpers.toString', 'Helpers.toStringArg', 'Helpers.toStringListArg',
        'toFixed',
    ],
    rust: [
        'abs', 'add', 'add_element_to_object', 'append_to_array', 'concat', 'contains', 'divide', 'ends_with',
        'get_array_length', 'get_index_of', 'get_value', 'get_value_mut', 'in_op', 'is_array', 'is_bool',
        'is_equal', 'is_function', 'is_greater_than', 'is_greater_than_or_equal', 'is_instance', 'is_integer',
        'is_less_than', 'is_less_than_or_equal', 'is_number', 'is_object', 'is_string', 'is_true', 'join',
        'json_parse', 'math_ceil', 'math_floor', 'math_round', 'max', 'min', 'mod_val', 'multiply', 'negate',
        'object_keys', 'object_values', 'pad_end', 'pad_start', 'panic_to_value', 'println_val', 'promise_all',
        'remove', 'repeat', 'replace_all_str', 'replace_str', 'reverse', 'shift', 'slice', 'split',
        'starts_with', 'stringify_param', 'subtract', 'to_fixed', 'to_lower', 'to_upper', 'trim',
    ],
    go: [
        'Add', 'AddElementToObject', 'AppendToArray', 'ArrayTyped', 'Concat', 'Contains', 'DateNow',
        'DerefScalar', 'Divide', 'EndsWith', 'EvalTruthy', 'Float64PtrTyped', 'GetArrayLength',
        'GetIndexOf', 'GetLength', 'GetValue', 'GetValueBool', 'InOp', 'Int64PtrTyped', 'IsArray',
        'IsEqual', 'IsGreaterThan', 'IsGreaterThanOrEqual', 'IsInstance', 'IsInt', 'IsLessThan',
        'IsLessThanOrEqual', 'IsTrue', 'Join', 'JsonStringify', 'ListTyped', 'MapTyped', 'MathCeil',
        'MathFloor', 'MathMax', 'MathMin', 'MathPow', 'MathRound', 'Mod', 'Multiply', 'ObjectKeys',
        'ObjectValues', 'OpNeg', 'PadEnd', 'PadStart', 'PanicOnError', 'ParseJSON', 'Pop', 'PromiseAll',
        'Remove', 'Replace', 'Reverse', 'SafeDict2Typed', 'SafeListTyped', 'SafeListTypedDefault',
        'SafeMapTyped', 'SafeStringPtr', 'Shift', 'Slice', 'Split', 'StartsWith', 'Subtract', 'Ternary',
        'ToFixed', 'ToLower', 'ToString', 'ToUpper', 'Trim',
    ],
    csharp: [
        'GetValue', 'getValue', 'add', 'callDynamically', 'concat', 'divide', 'getArrayLength',
        'getIndexOf', 'inOp', 'isEqual', 'isGreaterThan', 'isGreaterThanOrEqual', 'isLessThan',
        'isLessThanOrEqual', 'isTrue', 'mathMax', 'mathMin', 'mod', 'multiply', 'parseJson',
        'postFixDecrement', 'postFixIncrement', 'prefixUnaryNeg', 'prefixUnaryPlus', 'promiseAll',
        'slice', 'subtract', 'toArray', 'toFixed',
    ],
};

export function normalizeLang(lang) {
    const lower = (lang ?? '').trim().toLowerCase();
    if (lower === 'c#' || lower === 'cs' || lower === 'csharp') {
        return 'csharp';
    }
    if (lower === 'golang' || lower === 'go') {
        return 'go';
    }
    if (lower === 'rs' || lower === 'rust') {
        return 'rust';
    }
    if (lower === 'java') {
        return 'java';
    }
    return lower;
}

export function stripCodeStringsAndComments(code, lang) {
    const normLang = normalizeLang(lang);
    const out = [];
    const n = code.length;
    let i = 0;
    while (i < n) {
        const ch = code[i];
        const next = i + 1 < n ? code[i + 1] : '';
        if (ch === '/' && next === '/') {
            while (i < n && code[i] !== '\n') { out.push(' '); i++; }
            continue;
        }
        if (ch === '/' && next === '*') {
            out.push(' ', ' ');
            i += 2;
            while (i < n) {
                if (code[i] === '*' && i + 1 < n && code[i + 1] === '/') {
                    out.push(' ', ' ');
                    i += 2;
                    break;
                }
                out.push(code[i] === '\n' ? '\n' : ' ');
                i++;
            }
            continue;
        }
        if (normLang === 'go' && ch === '`') {
            out.push(' ');
            i++;
            while (i < n && code[i] !== '`') {
                out.push(code[i] === '\n' ? '\n' : ' ');
                i++;
            }
            if (i < n) { out.push(' '); i++; }
            continue;
        }
        if (normLang === 'rust' && (ch === 'r' || (ch === 'b' && next === 'r'))) {
            const prev = i > 0 ? code[i - 1] : '';
            if (!/[A-Za-z0-9_]/.test(prev)) {
                let j = ch === 'b' ? i + 2 : i + 1;
                let hashes = 0;
                while (j < n && code[j] === '#') { hashes++; j++; }
                if (j < n && code[j] === '"') {
                    while (i <= j) { out.push(' '); i++; }
                    while (i < n) {
                        if (code[i] === '"') {
                            let k = i + 1;
                            let closeHashes = 0;
                            while (closeHashes < hashes && k < n && code[k] === '#') { closeHashes++; k++; }
                            if (closeHashes === hashes) {
                                while (i < k) { out.push(' '); i++; }
                                break;
                            }
                        }
                        out.push(code[i] === '\n' ? '\n' : ' ');
                        i++;
                    }
                    continue;
                }
            }
        }
        if (normLang === 'csharp' && ch === '@' && next === '"') {
            out.push(' ', ' ');
            i += 2;
            while (i < n) {
                if (code[i] === '"') {
                    if (i + 1 < n && code[i + 1] === '"') {
                        out.push(' ', ' ');
                        i += 2;
                        continue;
                    }
                    out.push(' ');
                    i++;
                    break;
                }
                out.push(code[i] === '\n' ? '\n' : ' ');
                i++;
            }
            continue;
        }
        if (ch === '"') {
            out.push(' ');
            i++;
            while (i < n) {
                if (code[i] === '\\') {
                    out.push(' ');
                    i++;
                    if (i < n) { out.push(code[i] === '\n' ? '\n' : ' '); i++; }
                    continue;
                }
                if (code[i] === '"') { out.push(' '); i++; break; }
                out.push(code[i] === '\n' ? '\n' : ' ');
                i++;
            }
            continue;
        }
        if (normLang === 'rust' && ch === "'") {
            if (next === '\\') {
                let j = i + 2;
                while (j < n && j < i + 12 && code[j] !== "'" && code[j] !== '\n') { j++; }
                if (j < n && code[j] === "'") {
                    while (i <= j) { out.push(' '); i++; }
                    continue;
                }
            } else if (i + 2 < n && next !== '\n' && code[i + 2] === "'") {
                out.push(' ', ' ', ' ');
                i += 3;
                continue;
            }
            out.push(ch);
            i++;
            continue;
        }
        if (ch === "'" && normLang !== 'rust') {
            out.push(' ');
            i++;
            while (i < n) {
                if (code[i] === '\\') {
                    out.push(' ');
                    i++;
                    if (i < n) { out.push(code[i] === '\n' ? '\n' : ' '); i++; }
                    continue;
                }
                if (code[i] === "'") { out.push(' '); i++; break; }
                out.push(code[i] === '\n' ? '\n' : ' ');
                i++;
            }
            continue;
        }
        out.push(ch);
        i++;
    }
    return out.join('');
}

const forbiddenRegexCache = new Map();

function getForbiddenRegex(lang, forbidden) {
    if (forbidden.size === 0) {
        return undefined;
    }
    const normLang = normalizeLang(lang);
    const key = normLang + ':' + Array.from(forbidden).sort().join(',');
    const cached = forbiddenRegexCache.get(key);
    if (cached !== undefined) {
        return cached;
    }
    const escaped = Array.from(forbidden).map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    let rx;
    if (normLang === 'java') {
        const matchAllJavaHelpers = FORBIDDEN_HELPERS_BY_LANG.java.every((h) => forbidden.has(h));
        const bare = Array.from(forbidden).filter((h) => !h.includes('.')).map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const qualified = Array.from(forbidden).filter((h) => h.includes('.')).map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const parts = [];
        if (matchAllJavaHelpers) {
            parts.push('(?:Helpers|NumberHelpers)\\.[A-Za-z_][A-Za-z0-9_]*');
        } else if (qualified.length > 0) {
            parts.push(`(?:${qualified.join('|')})`);
        }
        if (bare.length > 0) {
            parts.push(`(?:${bare.join('|')})`);
        }
        rx = new RegExp(`(?<![.\\w])(${parts.join('|')})\\s*\\(`, 'g');
    } else if (normLang === 'rust') {
        rx = new RegExp(`(?:(?<![.\\w:])|\\b(?:crate::|ccxt::)?runtime::)(${escaped.join('|')})\\s*\\(`, 'g');
    } else if (normLang === 'go') {
        rx = new RegExp(`(?:(?<![.\\w])|\\bccxt\\.)(${escaped.join('|')})\\s*\\(`, 'g');
    } else if (normLang === 'csharp') {
        rx = new RegExp(`(?:(?<![.\\w])|\\bthis\\.)(${escaped.join('|')})\\s*\\(`, 'g');
    } else {
        rx = new RegExp(`(?<![.\\w])(${escaped.join('|')})\\s*\\(`, 'g');
    }
    forbiddenRegexCache.set(key, rx);
    return rx;
}

export function findForbiddenHelperCalls(code, lang, forbidden) {
    const rx = getForbiddenRegex(lang, forbidden);
    if (rx === undefined) {
        return [];
    }
    const normLang = normalizeLang(lang);
    const stripped = stripCodeStringsAndComments(code, normLang);
    const rawLines = code.split('\n');
    const strippedLines = stripped.split('\n');
    const hits = [];
    for (let idx = 0; idx < strippedLines.length; idx++) {
        const line = strippedLines[idx];
        rx.lastIndex = 0;
        let m;
        while ((m = rx.exec(line)) !== null) {
            const helper = m[1];
            const prefix = line.slice(Math.max(0, m.index - 24), m.index);
            if (normLang === 'rust' && /\bfn\s+$/.test(prefix)) continue;
            if (normLang === 'go' && (/\bfunc\s+$/.test(prefix) || /^\s*func\s*\([^)]*\)\s*$/.test(line.slice(0, m.index)))) continue;
            if (normLang === 'csharp' && /(?:public|private|protected|internal|override|virtual|static|object|void|Task<[^>]+>)\s+$/.test(prefix)) continue;
            if (normLang === 'java' && /(?:public|private|protected|static|final|synchronized|abstract|Object|void|String|boolean|int|long|double)\s+$/.test(prefix)) continue;
            hits.push({ helper, line: idx + 1, lineText: rawLines[idx].trim().slice(0, 140) });
        }
    }
    return hits;
}

export function assertNoForbiddenHelpers(code, lang, forbidden, sourceFile = '<unknown>', recordedFallbacks) {
    const hits = findForbiddenHelperCalls(code, lang, forbidden);
    if (hits.length === 0) {
        return;
    }
    const lines = [
        `[${lang}Transpiler] Refusing to emit deleted runtime helper call(s) in ${sourceFile} (${hits.length} hit(s)):`,
    ];
    const byHelper = new Map();
    if (recordedFallbacks !== undefined) {
        for (const rec of recordedFallbacks) {
            let list = byHelper.get(rec.helper);
            if (list === undefined) {
                list = [];
                byHelper.set(rec.helper, list);
            }
            list.push(rec);
        }
    }
    for (const hit of hits.slice(0, 12)) {
        lines.push(`  - emitted ${sourceFile}:${hit.line}: deleted helper \`${hit.helper}(...)\` -> ${hit.lineText}`);
        const recs = byHelper.get(hit.helper);
        if (recs !== undefined && recs.length > 0) {
            const rec = recs[0];
            lines.push(`    TS source: ${rec.file}:${rec.line}:${rec.col} \`${rec.snippet}\`${rec.typeInfo ? ` (inferred TS type: ${rec.typeInfo})` : ''}`);
        }
    }
    if (hits.length > 12) {
        lines.push(`  ... and ${hits.length - 12} more deleted helper hit(s)`);
    }
    lines.push('Fix: annotate or narrow the TypeScript operands (e.g. string, number, Int, Str, Dict, List) so the transpiler emits native code instead of a deleted runtime helper.');
    throw new Error(lines.join('\n'));
}
