// Generator-level ownership pass for the Go port's Options map.
//
// The Go printer turns every TypeScript `this.options[...]` into a direct Go map
// index. Those accesses bypass the hand-written accessors in
// go/v4/exchange_options.go and can race the request pipeline. This pass rewrites
// generated text so every generated read/write goes through the ownership layer:
//
//   this.Options[k]                    -> this.GetOption(k)
//   this.Options[k] = v               -> this.SetOption(k, v)
//   delete(this.Options, k)           -> this.DeleteOption(k)
//   AddElementToObject(this.Options[k], sk, v)
//                                     -> this.SetOptionDictEntry(k, sk, v)
//   SafeMapTyped(this.Options, k)     -> this.GetOptionDict(k, nil)
//   SafeDictMap(this.Options, k, d)   -> this.GetOptionDict(k, d)
//   SafeDict(this.Options, k, d)      -> this.GetOptionDictAny(k, d)
//   SafeInteger(this.Options, k, d)   -> SafeInteger(this.GetOptionsSnapshot(), k, d)
//
// The pass is textual but balanced-delimiter aware, runs only on generated files
// (the header check), and is idempotent. The guard at the end throws if a direct
// `this.Options[` / assignment / delete survives, so a printer change fails the
// build instead of silently shipping an unprotected access.

function maskLiteralsAndComments (content: string): string {
    const out = content.split ('');
    let state = 'code';
    let escaped = false;
    for (let i = 0; i < content.length; i++) {
        const c = content[i];
        if (state === 'code') {
            if ((c === '/') && (content[i + 1] === '/')) { state = 'line'; out[i] = ' '; out[i + 1] = ' '; i++; continue; }
            if ((c === '/') && (content[i + 1] === '*')) { state = 'block'; out[i] = ' '; out[i + 1] = ' '; i++; continue; }
            if (c === '"') { state = 'dq'; out[i] = ' '; continue; }
            if (c === '`') { state = 'raw'; out[i] = ' '; continue; }
            if (c === '\'') { state = 'rune'; out[i] = ' '; continue; }
            continue;
        }
        out[i] = (c === '\n') ? '\n' : ' ';
        if (state === 'line') { if (c === '\n') { state = 'code'; } continue; }
        if (state === 'block') { if ((c === '*') && (content[i + 1] === '/')) { out[i + 1] = ' '; i++; state = 'code'; } continue; }
        if (state === 'dq') { if (escaped) { escaped = false; } else if (c === '\\') { escaped = true; } else if (c === '"') { state = 'code'; } continue; }
        if (state === 'rune') { if (escaped) { escaped = false; } else if (c === '\\') { escaped = true; } else if (c === '\'') { state = 'code'; } continue; }
        if (state === 'raw') { if (c === '`') { state = 'code'; } continue; }
    }
    return out.join ('');
}

function matchingClose (text: string, open: number): number {
    let depth = 0;
    for (let i = open; i < text.length; i++) {
        const c = text[i];
        if (c === '"' || c === '\'' || c === '`') {
            i = skipLiteral (text, i);
        } else if (c === '(' || c === '[' || c === '{') {
            depth++;
        } else if (c === ')' || c === ']' || c === '}') {
            depth--;
            if (depth === 0) {
                return i;
            }
        }
    }
    return -1;
}

function skipLiteral (text: string, start: number): number {
    const quote = text[start];
    let escaped = false;
    for (let i = start + 1; i < text.length; i++) {
        const c = text[i];
        if (escaped) {
            escaped = false;
        } else if (c === '\\') {
            escaped = true;
        } else if (c === quote) {
            return i;
        }
    }
    return text.length;
}

function splitArgs (text: string, open: number, close: number): string[] {
    const args: string[] = [];
    let depth = 0;
    let start = open + 1;
    for (let i = open + 1; i < close; i++) {
        const c = text[i];
        if (c === '"' || c === '\'' || c === '`') {
            i = skipLiteral (text, i);
        } else if (c === '(' || c === '[' || c === '{') {
            depth++;
        } else if (c === ')' || c === ']' || c === '}') {
            depth--;
        } else if ((c === ',') && (depth === 0)) {
            args.push (text.substring (start, i).trim ());
            start = i + 1;
        }
    }
    args.push (text.substring (start, close).trim ());
    return args;
}

function splitTrailingLineComment (expression: string): { expr: string; comment: string } {
    let state = 'code';
    let escaped = false;
    for (let i = 0; i < expression.length; i++) {
        const c = expression[i];
        if (state === 'code') {
            if ((c === '/') && (expression[i + 1] === '/')) {
                return { expr: expression.substring (0, i).trim (), comment: expression.substring (i).trim () };
            }
            if (c === '"') { state = 'dq'; continue; }
            if (c === '\'') { state = 'rune'; continue; }
            if (c === '`') { state = 'raw'; continue; }
        } else if (state === 'dq') {
            if (escaped) { escaped = false; } else if (c === '\\') { escaped = true; } else if (c === '"') { state = 'code'; }
        } else if (state === 'rune') {
            if (escaped) { escaped = false; } else if (c === '\\') { escaped = true; } else if (c === '\'') { state = 'code'; }
        } else if (state === 'raw') {
            if (c === '`') { state = 'code'; }
        }
    }
    return { expr: expression.trim (), comment: '' };
}

function findStatementEnd (text: string, start: number): number {
    let depth = 0;
    let state = 'code';
    let escaped = false;
    for (let i = start; i < text.length; i++) {
        const c = text[i];
        if (state === 'code') {
            if (c === '"') { state = 'dq'; continue; }
            if (c === '\'') { state = 'rune'; continue; }
            if (c === '`') { state = 'raw'; continue; }
            if (c === '(' || c === '[' || c === '{') {
                depth++;
            } else if (c === ')' || c === ']' || c === '}') {
                if (depth === 0) {
                    return i;
                }
                depth--;
            } else if ((depth === 0) && (c === ';' || c === '\n')) {
                return i;
            }
        } else if (state === 'dq') {
            if (escaped) { escaped = false; } else if (c === '\\') { escaped = true; } else if (c === '"') { state = 'code'; }
        } else if (state === 'rune') {
            if (escaped) { escaped = false; } else if (c === '\\') { escaped = true; } else if (c === '\'') { state = 'code'; }
        } else if (state === 'raw') {
            if (c === '`') { state = 'code'; }
        }
    }
    return text.length;
}

type Call = { start: number; end: number; name: string; args: string[] };

function findCalls (content: string, masked: string, names: string[]): Call[] {
    const calls: Call[] = [];
    const pattern = new RegExp ('(?<![\\w.])(?:(?:ccxt|this)\\.)?(' + names.join ('|') + ')\\s*\\(', 'g');
    let match: RegExpExecArray | null;
    while ((match = pattern.exec (masked)) !== null) {
        const open = masked.indexOf ('(', match.index);
        if (open < 0) {
            break;
        }
        const close = matchingClose (masked, open);
        if (close < 0) {
            continue;
        }
        calls.push ({
            start: match.index,
            end: close,
            name: match[1],
            args: splitArgs (content, open, close),
        });
    }
    return calls;
}

function replaceRanges (content: string, replacements: Array<{ start: number; end: number; text: string }>): string {
    replacements.sort ((a, b) => b.start - a.start);
    let out = content;
    for (const replacement of replacements) {
        out = out.substring (0, replacement.start) + replacement.text + out.substring (replacement.end + 1);
    }
    return out;
}

function isOptionsExpr (expr: string): boolean {
    return /^(?:ccxt\.)?this\.Options$/.test (expr.trim ());
}

function optionsKey (expr: string): string | undefined {
    const m = /^(?:ccxt\.)?this\.Options\s*\[\s*([\s\S]*?)\s*\]$/.exec (expr.trim ());
    return (m === null) ? undefined : m[1].trim ();
}

function optionsPath (expr: string): string[] | undefined {
    const e = expr.trim ();
    const direct = /^(?:ccxt\.)?this\.Options\s*\[\s*([\s\S]*?)\s*\]$/.exec (e);
    if (direct !== null) {
        return [ direct[1].trim () ];
    }
    const getValue = /^(?:ccxt\.)?GetValue\s*\(([\s\S]*)\)$/.exec (e);
    if (getValue !== null) {
        const inner = getValue[1];
        const open = e.indexOf ('(');
        const close = matchingClose (e, open);
        if (close < 0) {
            return undefined;
        }
        const args = splitArgs (e, open, close);
        if (args.length < 2) {
            return undefined;
        }
        const base = optionsPath (args[0]);
        if (base === undefined) {
            return undefined;
        }
        return [ ...base, args[1].trim () ];
    }
    return undefined;
}

function rewriteHelperCalls (content: string): string {
    let masked = maskLiteralsAndComments (content);
    const calls = findCalls (content, masked, [ 'AddElementToObject', 'Remove', 'delete' ]);
    const replacements: Array<{ start: number; end: number; text: string }> = [];
    for (const call of calls) {
        if (call.args.length < 2) {
            continue;
        }
        const first = call.args[0];
        if (call.name === 'AddElementToObject') {
            if (call.args.length !== 3) {
                continue;
            }
            if (isOptionsExpr (first)) {
                replacements.push ({ start: call.start, end: call.end, text: `this.SetOption(${call.args[1]}, ${call.args[2]})` });
                continue;
            }
            const key = optionsKey (first);
            if (key !== undefined) {
                replacements.push ({ start: call.start, end: call.end, text: `this.SetOptionDictEntry(${key}, ${call.args[1]}, ${call.args[2]})` });
                continue;
            }
            const path = optionsPath (first);
            if (path !== undefined) {
                const keys = [ ...path, call.args[1].trim () ];
                replacements.push ({ start: call.start, end: call.end, text: `this.SetOptionNestedEntry([]any{${keys.join (', ')}}, ${call.args[2]})` });
            }
        } else {
            if (isOptionsExpr (first)) {
                replacements.push ({ start: call.start, end: call.end, text: `this.DeleteOption(${call.args[1]})` });
                continue;
            }
            const key = optionsKey (first);
            if (key !== undefined) {
                replacements.push ({ start: call.start, end: call.end, text: `this.DeleteOptionDictEntry(${key}, ${call.args[1]})` });
                continue;
            }
            const path = optionsPath (first);
            if (path !== undefined) {
                const keys = [ ...path, call.args[1].trim () ];
                replacements.push ({ start: call.start, end: call.end, text: `this.DeleteOptionNestedEntry([]any{${keys.join (', ')}})` });
            }
        }
    }
    return replaceRanges (content, replacements);
}

function rewriteAliasReads (content: string): string {
    const masked = maskLiteralsAndComments (content);
    const calls = findCalls (content, masked, [ 'SafeMapTyped', 'SafeDictMap', 'SafeDict', 'SafeValue' ]);
    const replacements: Array<{ start: number; end: number; text: string }> = [];
    for (const call of calls) {
        if ((call.args.length < 2) || !isOptionsExpr (call.args[0])) {
            continue;
        }
        const key = call.args[1];
        if (call.name === 'SafeMapTyped') {
            replacements.push ({ start: call.start, end: call.end, text: `this.GetOptionDict(${key}, nil)` });
        } else if (call.name === 'SafeDictMap') {
            const fallback = (call.args.length > 2) ? call.args[2] : 'nil';
            replacements.push ({ start: call.start, end: call.end, text: `this.GetOptionDict(${key}, ${fallback})` });
        } else if (call.name === 'SafeDict') {
            const fallback = (call.args.length > 2) ? call.args[2] : 'nil';
            replacements.push ({ start: call.start, end: call.end, text: `this.GetOptionDictAny(${key}, ${fallback})` });
        } else if (call.name === 'SafeValue') {
            const fallback = (call.args.length > 2) ? `, ${call.args[2]}` : '';
            replacements.push ({ start: call.start, end: call.end, text: `this.GetOption(${key}${fallback})` });
        }
    }
    return replaceRanges (content, replacements);
}

function rewriteTypedAliasReads (content: string): string {
    // The printer's typed read of a dictionary option is
    // `this.GetOption(key).(map[string]any)`, and generated code mutates that
    // local before publishing it with SetOption. Hand the caller a copy instead
    // of the published nested map, so the mutation cannot race a reader.
    const pattern = /(?<![\w.$])this\.GetOption\(\s*("[^"]*"|[A-Za-z_]\w*)\s*\)\.\(map\[string\]any\)/g;
    const replacements: Array<{ start: number; end: number; text: string }> = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec (content)) !== null) {
        const lineStart = content.lastIndexOf ('\n', match.index) + 1;
        const prefix = content.substring (lineStart, match.index);
        const commaOk = /(?:\w+|_),\s*\w+\s*:?=\s*$/.test (prefix);
        const text = commaOk ? `this.GetOptionDictOk(${match[1]})` : `this.GetOptionDict(${match[1]}, nil)`;
        replacements.push ({ start: match.index, end: match.index + match[0].length - 1, text });
    }
    return replaceRanges (content, replacements);
}

function rewriteUnpublishedAliasMutations (content: string): string {
    // A SafeMapTyped/SafeDictMap read becomes a copy. Mutating that copy without
    // publishing it (Kraken's symbolsByOrderId delete) would lose the update; route
    // those mutations through the dictionary accessors instead.
    const lines = content.split ('\n');
    const aliasKey = new Map<string, string> ();
    for (const line of lines) {
        const m = /^\s*var\s+(\w+)\s+map\[string\]any\s*=\s*this\.GetOptionDict\(\s*("[^"]*")\s*,/.exec (line)
            || /^\s*(\w+),\s*_\s*=\s*this\.GetOptionDict\(\s*("[^"]*")\s*,/.exec (line);
        if (m !== null) {
            aliasKey.set (m[1], m[2]);
        }
    }
    if (aliasKey.size === 0) {
        return content;
    }
    const published = new Set<string> ();
    for (const line of lines) {
        const direct = /this\.Options\[[^\]]*\]\s*=\s*(\w+)/.exec (line);
        if (direct !== null) {
            published.add (direct[1]);
        }
        const setter = /this\.SetOption\(\s*[^,]+,\s*(\w+)\s*\)/.exec (line);
        if (setter !== null) {
            published.add (setter[1]);
        }
    }
    let out = content;
    for (const [ alias, key ] of aliasKey) {
        if (published.has (alias)) {
            continue;
        }
        out = out.replace (new RegExp (`(?:ccxt\\.)?\\bdelete\\(\\s*${alias}\\s*,\\s*([^)]+)\\)`, 'g'), `this.DeleteOptionDictEntry(${key}, $1)`);
        out = out.replace (new RegExp (`(?:ccxt\\.)?\\bRemove\\(\\s*${alias}\\s*,\\s*([^)]+)\\)`, 'g'), `this.DeleteOptionDictEntry(${key}, $1)`);
        out = out.replace (new RegExp (`(?:ccxt\\.)?\\bAddElementToObject\\(\\s*${alias}\\s*,\\s*([^,]+),\\s*([^)]+)\\)`, 'g'), `this.SetOptionDictEntry(${key}, $1, $2)`);
    }
    return out;
}

function rewriteDirectIndex (content: string, writes: boolean): string {
    let masked = maskLiteralsAndComments (content);
    const starts: number[] = [];
    const pattern = /(?<![\w.$])this\.Options\b/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec (masked)) !== null) {
        starts.push (match.index);
    }
    const replacements: Array<{ start: number; end: number; text: string }> = [];
    for (const start of starts) {
        let cursor = start + 'this.Options'.length;
        while ((cursor < masked.length) && /\s/.test (masked[cursor])) {
            cursor++;
        }
        if (masked[cursor] !== '[') {
            continue;
        }
        const open = cursor;
        const close = matchingClose (masked, open);
        if (close < 0) {
            continue;
        }
        let end = close;
        const path = [ content.substring (open + 1, close).trim () ];
        let after = close + 1;
        while (true) {
            let next = after;
            while ((next < masked.length) && /\s/.test (masked[next])) {
                next++;
            }
            if (masked[next] !== '[') {
                break;
            }
            const nestedClose = matchingClose (masked, next);
            if (nestedClose < 0) {
                break;
            }
            path.push (content.substring (next + 1, nestedClose).trim ());
            after = nestedClose + 1;
            end = nestedClose;
        }
        let assignAt = after;
        while ((assignAt < masked.length) && /\s/.test (masked[assignAt])) {
            assignAt++;
        }
        const isWrite = (masked[assignAt] === '=') && (masked[assignAt + 1] !== '=');
        if (isWrite !== writes) {
            continue;
        }
        if (isWrite) {
            const rhsStart = assignAt + 1;
            const rhsEnd = findStatementEnd (content, rhsStart);
            const parts = splitTrailingLineComment (content.substring (rhsStart, rhsEnd));
            const comment = (parts.comment === '') ? '' : ' ' + parts.comment;
            let replacement: string;
            if (path.length === 1) {
                replacement = `this.SetOption(${path[0]}, ${parts.expr})`;
            } else if (path.length === 2) {
                replacement = `this.SetOptionDictEntry(${path[0]}, ${path[1]}, ${parts.expr})`;
            } else {
                replacement = `this.SetOptionNestedEntry([]any{${path.join (', ')}}, ${parts.expr})`;
            }
            replacements.push ({ start, end: rhsEnd - 1, text: replacement + comment });
        } else {
            const lineStart = content.lastIndexOf ('\n', start - 1) + 1;
            const prefix = content.substring (lineStart, start);
            let peek = after;
            while ((peek < masked.length) && /\s/.test (masked[peek])) {
                peek++;
            }
            let replacement: string;
            if ((masked[peek] !== '.') && /,\s*\w+\s*:=\s*$/.test (prefix)) {
                replacement = `this.GetOptionEntry(${path[0]})`;
            } else if (path.length === 1) {
                replacement = `this.GetOption(${path[0]})`;
            } else if (path.length === 2) {
                replacement = `this.GetOptionDictEntry(${path[0]}, ${path[1]})`;
            } else {
                replacement = `this.GetOptionNestedEntry([]any{${path.join (', ')}})`;
            }
            replacements.push ({ start, end, text: replacement });
        }
    }
    return replaceRanges (content, replacements);
}

function rewriteWholeMap (content: string, writes: boolean): string {
    const masked = maskLiteralsAndComments (content);
    const pattern = /(?<![\w.$])this\.Options\b(?!\s*\[)/g;
    const replacements: Array<{ start: number; end: number; text: string }> = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec (masked)) !== null) {
        const start = match.index;
        let cursor = start + 'this.Options'.length;
        while ((cursor < masked.length) && /\s/.test (masked[cursor])) {
            cursor++;
        }
        const isWrite = (masked[cursor] === '=') && (masked[cursor + 1] !== '=');
        if (isWrite !== writes) {
            continue;
        }
        if (isWrite) {
            const rhsStart = cursor + 1;
            const rhsEnd = findStatementEnd (content, rhsStart);
            const parts = splitTrailingLineComment (content.substring (rhsStart, rhsEnd));
            const comment = (parts.comment === '') ? '' : ' ' + parts.comment;
            replacements.push ({ start, end: rhsEnd - 1, text: `this.SetOptions(${parts.expr})${comment}` });
        } else {
            replacements.push ({ start, end: start + 'this.Options'.length - 1, text: 'this.GetOptionsSnapshot()' });
        }
    }
    return replaceRanges (content, replacements);
}

function rewriteSourceExchange (content: string): string {
    return content.replace (/\bsourceExchange\.Options\b(?!\s*=)/g, 'sourceExchange.GetOptionsSnapshot()');
}

export function goOptionsOwnershipPass (content: string): string {
    if (!content.includes ('PLEASE DO NOT EDIT THIS FILE') || (content.indexOf ('this.Options') < 0)) {
        return content;
    }
    let out = content;
    for (let i = 0; i < 12; i++) {
        const before = out;
        out = rewriteHelperCalls (out);
        out = rewriteAliasReads (out);
        out = rewriteUnpublishedAliasMutations (out);
        out = rewriteDirectIndex (out, true);
        out = rewriteWholeMap (out, true);
        out = rewriteDirectIndex (out, false);
        out = rewriteWholeMap (out, false);
        out = rewriteTypedAliasReads (out);
        out = rewriteSourceExchange (out);
        if (out === before) {
            break;
        }
    }
    return out;
}

export function goOptionsOwnershipCheck (content: string, path: string = 'generated.go'): string[] {
    if (!content.includes ('PLEASE DO NOT EDIT THIS FILE')) {
        return [];
    }
    const masked = maskLiteralsAndComments (content);
    const problems: string[] = [];
    const patterns: Array<[RegExp, string]> = [
        [/(?<![\w.$])this\.Options\s*\[/g, 'direct this.Options index'],
        [/(?<![\w.$])this\.Options\s*=(?!=)/g, 'direct this.Options assignment'],
        [/(?:AddElementToObject|Remove|delete)\s*\(\s*this\.Options\b/g, 'direct this.Options helper mutation'],
        [/\bsourceExchange\.Options\b(?!\s*=)/g, 'direct sourceExchange.Options read'],
        [/\b(?:ccxt|this)\.this\./g, 'qualified this receiver'],
    ];
    for (const [ re, label ] of patterns) {
        const match = re.exec (masked);
        if (match !== null) {
            const line = content.substring (0, match.index).split ('\n').length;
            problems.push (`${path}:${line}: ${label} survived the options ownership pass`);
        }
    }
    return problems;
}

export function goOptionsOwnershipSelfTest (): string[] {
    const problems: string[] = [];
    const check = (condition: boolean, message: string) => { if (!condition) { problems.push ('options ownership: ' + message); } };
    const run = (body: string) => goOptionsOwnershipPass ('package ccxt\n\n// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:\n\nfunc (this *X) f() any {\n' + body + '\n\treturn nil\n}\n');
    try {
        const read = run ('\tvar a any = this.Options["requestId"]');
        check (read.indexOf ('this.GetOption("requestId")') >= 0, 'direct read: ' + read);
        const write = run ('\tthis.Options["sandboxMode"] = true');
        check (write.indexOf ('this.SetOption("sandboxMode", true)') >= 0, 'direct write: ' + write);
        const del = run ('\tdelete(this.Options, "cached")');
        check (del.indexOf ('this.DeleteOption("cached")') >= 0, 'direct delete: ' + del);
        const nested = run ('\tAddElementToObject(this.Options["urls"], "private", future)');
        check (nested.indexOf ('this.SetOptionDictEntry("urls", "private", future)') >= 0, 'nested write: ' + nested);
        const remove = run ('\tRemove(this.Options["urls"], "private")');
        check (remove.indexOf ('this.DeleteOptionDictEntry("urls", "private")') >= 0, 'nested delete: ' + remove);
        const safe = run ('\tvar a any = this.SafeInteger(this.Options, "limit", 10)');
        check (safe.indexOf ('this.SafeInteger(this.GetOptionsSnapshot(), "limit", 10)') >= 0, 'safe read: ' + safe);
        const dict = run ('\tvar a map[string]any = SafeMapTyped(this.Options, "auths")');
        check (dict.indexOf ('this.GetOptionDict("auths", nil)') >= 0, 'dict read: ' + dict);
        const nilCheck = run ('\tif this.Options != nil {');
        check (nilCheck.indexOf ('if this.GetOptionsSnapshot() != nil {') >= 0, 'nil check: ' + nilCheck);
        const comment = run ('\tthis.Options["builderFee"] = false // disable if an error occurs');
        check (comment.indexOf ('this.SetOption("builderFee", false) // disable if an error occurs') >= 0, 'trailing comment: ' + comment);
        const commaOk = run ('\tif _, ok := this.Options["subaccount_id"]; !ok {\n\t}');
        check (commaOk.indexOf ('this.GetOptionEntry("subaccount_id")') >= 0, 'comma-ok: ' + commaOk);
        const typedAlias = run ('\tvar m map[string]any = this.Options["urls"].(map[string]any)');
        check (typedAlias.indexOf ('this.GetOptionDict("urls", nil)') >= 0, 'typed alias read copies: ' + typedAlias);
        const idempotent = goOptionsOwnershipPass (read);
        check (goOptionsOwnershipPass (idempotent) === idempotent, 'idempotent');
        check (goOptionsOwnershipCheck (read, 'x.go').length === 0, 'clean file flagged');
        check (goOptionsOwnershipCheck ('package ccxt\n\n// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:\n\nfunc f() { _ = this.Options["a"] }\n', 'x.go').length > 0, 'leftover access not flagged');
    } catch (e) {
        problems.push ('options ownership self-test threw: ' + e.message);
    }
    return problems;
}
