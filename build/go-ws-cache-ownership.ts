// Generator-level ownership pass for the Go port's WS cache maps.
//
// The printer emits direct indexes into Ohlcvs, Trades, Orderbooks, FundingRates,
// Balance, Tickers, Bidsasks and PositionsByType. WS handlers write one entry
// while user Watch* goroutines read the same outer map, so two subscriptions on
// one exchange instance can crash with "concurrent map read and map write".
//
// This pass rewrites every generated access onto the hand-written accessors in
// go/v4/exchange_ws_cache_ownership.go. It runs after the Options pass and has the
// same guard discipline: a generated file with a surviving direct cache access
// fails the build.

type WsCacheSpec = {
    field: string;
    get: string;
    set: string;
    remove: string;
    snapshot: string;
    replace: string;
    has: string;
    mapEntry?: string;
    getEntry?: string;
    setEntry?: string;
    removeEntry?: string;
    hasEntry?: string;
};

const WS_CACHE_SPECS: WsCacheSpec[] = [
    { field: 'Ohlcvs', get: 'GetOhlcvs', set: 'SetOhlcvs', remove: 'DeleteOhlcvs', snapshot: 'OhlcvsSnapshot', replace: 'ReplaceOhlcvs', has: 'HasOhlcvs', mapEntry: 'GetOhlcvsMapEntry', getEntry: 'GetOhlcvsEntry', setEntry: 'SetOhlcvsEntry', removeEntry: 'DeleteOhlcvsEntry', hasEntry: 'HasOhlcvsEntry' },
    { field: 'Trades', get: 'GetTrades', set: 'SetTrades', remove: 'DeleteTrades', snapshot: 'TradesSnapshot', replace: 'ReplaceTrades', has: 'HasTrades', mapEntry: 'GetTradesMapEntry' },
    { field: 'Orderbooks', get: 'GetOrderbook', set: 'SetOrderbook', remove: 'DeleteOrderbook', snapshot: 'OrderbooksSnapshot', replace: 'ReplaceOrderbooks', has: 'HasOrderbook', mapEntry: 'GetOrderbookMapEntry' },
    { field: 'FundingRates', get: 'GetFundingRate', set: 'SetFundingRate', remove: 'DeleteFundingRate', snapshot: 'FundingRatesSnapshot', replace: 'ReplaceFundingRates', has: 'HasFundingRate', mapEntry: 'GetFundingRateMapEntry' },
    { field: 'Balance', get: 'GetBalance', set: 'SetBalance', remove: 'DeleteBalance', snapshot: 'BalanceSnapshot', replace: 'ReplaceBalance', has: 'HasBalance', mapEntry: 'GetBalanceMapEntry', getEntry: 'GetBalanceEntry', setEntry: 'SetBalanceEntry', removeEntry: 'DeleteBalanceEntry' },
    { field: 'Tickers', get: 'GetTicker', set: 'SetTicker', remove: 'DeleteTicker', snapshot: 'TickersSnapshot', replace: 'ReplaceTickers', has: 'HasTicker', mapEntry: 'GetTickerMapEntry' },
    { field: 'Bidsasks', get: 'GetBidsask', set: 'SetBidsask', remove: 'DeleteBidsask', snapshot: 'BidsasksSnapshot', replace: 'ReplaceBidsasks', has: 'HasBidsask', mapEntry: 'GetBidsaskMapEntry' },
    { field: 'PositionsByType', get: 'GetPositionCache', set: 'SetPositionCache', remove: 'DeletePositionCache', snapshot: 'PositionsByTypeSnapshot', replace: 'ReplacePositionsByType', has: 'HasPositionCache', mapEntry: 'GetPositionCacheMapEntry' },
];

function wsMask (content: string): string {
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

function wsClose (text: string, open: number): number {
    let depth = 0;
    for (let i = open; i < text.length; i++) {
        const c = text[i];
        if (c === '"' || c === '\'' || c === '`') {
            i = wsSkip (text, i);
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

function wsSkip (text: string, start: number): number {
    const quote = text[start];
    let escaped = false;
    for (let i = start + 1; i < text.length; i++) {
        const c = text[i];
        if (escaped) { escaped = false; } else if (c === '\\') { escaped = true; } else if (c === quote) { return i; }
    }
    return text.length;
}

function wsSplitArgs (text: string, open: number, close: number): string[] {
    const args: string[] = [];
    let depth = 0;
    let start = open + 1;
    for (let i = open + 1; i < close; i++) {
        const c = text[i];
        if (c === '"' || c === '\'' || c === '`') {
            i = wsSkip (text, i);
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

function wsFindStatementEnd (text: string, start: number): number {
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
                if (depth === 0) { return i; }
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

function wsSplitComment (expression: string): { expr: string; comment: string } {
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

function wsRanges (content: string, replacements: Array<{ start: number; end: number; text: string }>): string {
    replacements.sort ((a, b) => b.start - a.start);
    let out = content;
    for (const replacement of replacements) {
        out = out.substring (0, replacement.start) + replacement.text + out.substring (replacement.end + 1);
    }
    return out;
}

type WsCall = { start: number; end: number; name: string; args: string[] };

function wsCalls (content: string, masked: string, names: string[]): WsCall[] {
    const calls: WsCall[] = [];
    const pattern = new RegExp ('(?<![\\w.])(?:(?:ccxt|this)\\.)?(' + names.join ('|') + ')\\s*\\(', 'g');
    let match: RegExpExecArray | null;
    while ((match = pattern.exec (masked)) !== null) {
        const open = masked.indexOf ('(', match.index);
        if (open < 0) { break; }
        const close = wsClose (masked, open);
        if (close < 0) { continue; }
        calls.push ({ start: match.index, end: close, name: match[1], args: wsSplitArgs (content, open, close) });
    }
    return calls;
}

function wsPath (expr: string): string[] | undefined {
    const e = expr.trim ();
    const direct = /^(?:ccxt\.)?this\.(\w+)\s*\[\s*([\s\S]*?)\s*\]$/.exec (e);
    if (direct !== null) {
        if (!WS_CACHE_SPECS.some ((spec) => spec.field === direct[1])) {
            return undefined;
        }
        return [ direct[2].trim (), direct[1] ];
    }
    const getValue = /^(?:ccxt\.)?GetValue\s*\(([\s\S]*)\)$/.exec (e);
    if (getValue !== null) {
        const open = e.indexOf ('(');
        const close = wsClose (e, open);
        if (close < 0) { return undefined; }
        const args = wsSplitArgs (e, open, close);
        if (args.length < 2) { return undefined; }
        const base = wsPath (args[0]);
        if (base === undefined) { return undefined; }
        return [ base[0], base[1], args[1].trim () ];
    }
    return undefined;
}

function wsSpecForPath (path: string[]): WsCacheSpec | undefined {
    if (path.length < 2) { return undefined; }
    for (const spec of WS_CACHE_SPECS) {
        if (path[1] === spec.field) { return spec; }
    }
    return undefined;
}

function wsRewriteHelpers (content: string, spec: WsCacheSpec): string {
    const masked = wsMask (content);
    const names = [ 'AddElementToObject', 'Remove', 'delete' ];
    const calls = wsCalls (content, masked, names);
    const replacements: Array<{ start: number; end: number; text: string }> = [];
    for (const call of calls) {
        if (call.args.length < 2) { continue; }
        const first = call.args[0].trim ();
        if (first === 'this.' + spec.field) {
            if (call.name === 'AddElementToObject') {
                if (call.args.length === 3) {
                    replacements.push ({ start: call.start, end: call.end, text: `this.${spec.set}(${call.args[1]}, ${call.args[2]})` });
                }
            } else {
                replacements.push ({ start: call.start, end: call.end, text: `this.${spec.remove}(${call.args[1]})` });
            }
            continue;
        }
        const path = wsPath (first);
        if (path === undefined || path[1] !== spec.field) { continue; }
        const key = path[0];
        if (call.name === 'AddElementToObject') {
            if (call.args.length !== 3) { continue; }
            if (path.length === 2 && spec.setEntry !== undefined) {
                replacements.push ({ start: call.start, end: call.end, text: `this.${spec.setEntry}(${key}, ${call.args[1]}, ${call.args[2]})` });
            } else if (path.length >= 3 && spec.setEntry !== undefined) {
                replacements.push ({ start: call.start, end: call.end, text: `this.${spec.setEntry}(${path[0]}, ${path[2]}, ${call.args[2]})` });
            }
        } else if (path.length === 2 && spec.removeEntry !== undefined) {
            replacements.push ({ start: call.start, end: call.end, text: `this.${spec.removeEntry}(${key}, ${call.args[1]})` });
        } else if (path.length >= 3 && spec.removeEntry !== undefined) {
            replacements.push ({ start: call.start, end: call.end, text: `this.${spec.removeEntry}(${path[0]}, ${path[2]})` });
        }
    }
    return wsRanges (content, replacements);
}

function wsRewriteIndex (content: string, spec: WsCacheSpec, writes: boolean): string {
    const masked = wsMask (content);
    const pattern = new RegExp ('(?<![\\w.$])this\\.' + spec.field + '\\b', 'g');
    const starts: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec (masked)) !== null) { starts.push (match.index); }
    const replacements: Array<{ start: number; end: number; text: string }> = [];
    for (const start of starts) {
        let cursor = start + ('this.' + spec.field).length;
        while ((cursor < masked.length) && /\s/.test (masked[cursor])) { cursor++; }
        if (masked[cursor] !== '[') { continue; }
        const open = cursor;
        const close = wsClose (masked, open);
        if (close < 0) { continue; }
        const path: string[] = [ content.substring (open + 1, close).trim () ];
        let after = close + 1;
        let end = close;
        while (true) {
            let next = after;
            while ((next < masked.length) && /\s/.test (masked[next])) { next++; }
            if (masked[next] !== '[') { break; }
            const nestedClose = wsClose (masked, next);
            if (nestedClose < 0) { break; }
            path.push (content.substring (next + 1, nestedClose).trim ());
            after = nestedClose + 1;
            end = nestedClose;
        }
        let assignAt = after;
        while ((assignAt < masked.length) && /\s/.test (masked[assignAt])) { assignAt++; }
        const isWrite = (masked[assignAt] === '=') && (masked[assignAt + 1] !== '=');
        if (isWrite !== writes) { continue; }
        if (isWrite) {
            const rhsStart = assignAt + 1;
            const rhsEnd = wsFindStatementEnd (content, rhsStart);
            const parts = wsSplitComment (content.substring (rhsStart, rhsEnd));
            const comment = (parts.comment === '') ? '' : ' ' + parts.comment;
            let replacement: string;
            if (path.length === 1) {
                replacement = `this.${spec.set}(${path[0]}, ${parts.expr})`;
            } else if (spec.setEntry !== undefined) {
                replacement = `this.${spec.setEntry}(${path[0]}, ${path[1]}, ${parts.expr})`;
            } else {
                continue;
            }
            replacements.push ({ start, end: rhsEnd - 1, text: replacement + comment });
        } else {
            let replacement: string;
            if (path.length === 1) {
                replacement = `this.${spec.get}(${path[0]})`;
            } else if (spec.getEntry !== undefined) {
                replacement = `this.${spec.getEntry}(${path[0]}, ${path[1]})`;
            } else {
                continue;
            }
            replacements.push ({ start, end, text: replacement });
        }
    }
    return wsRanges (content, replacements);
}

function wsRewriteWholeMap (content: string, spec: WsCacheSpec, writes: boolean): string {
    const masked = wsMask (content);
    const pattern = new RegExp ('(?<![\\w.$])this\\.' + spec.field + '\\b(?!\\s*\\[)', 'g');
    const replacements: Array<{ start: number; end: number; text: string }> = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec (masked)) !== null) {
        const start = match.index;
        let cursor = start + ('this.' + spec.field).length;
        while ((cursor < masked.length) && /\s/.test (masked[cursor])) { cursor++; }
        // `this.Balance, _ = expr` is a whole-map write with a discarded second
        // return; find the assignment and replace the whole tuple LHS.
        let assignAt = cursor;
        if (masked[assignAt] === ',') {
            let scan = assignAt + 1;
            while ((scan < masked.length) && (masked[scan] !== '\n') && (masked[scan] !== '=')) { scan++; }
            if (masked[scan] === '=') { assignAt = scan; }
        }
        const isWrite = (masked[assignAt] === '=') && (masked[assignAt + 1] !== '=');
        if (isWrite !== writes) { continue; }
        if (isWrite) {
            const rhsStart = assignAt + 1;
            const rhsEnd = wsFindStatementEnd (content, rhsStart);
            const parts = wsSplitComment (content.substring (rhsStart, rhsEnd));
            const comment = (parts.comment === '') ? '' : ' ' + parts.comment;
            replacements.push ({ start, end: rhsEnd - 1, text: `this.${spec.replace}(${parts.expr})${comment}` });
        } else {
            replacements.push ({ start, end: start + ('this.' + spec.field).length - 1, text: `this.${spec.snapshot}()` });
        }
    }
    return wsRanges (content, replacements);
}

function wsRewriteCommaOk (content: string, spec: WsCacheSpec): string {
    // `if _, ok := this.Field[key]; rest {` -> `if rest-with-HasField(key) {`
    const pattern = new RegExp (
        'if\\s+_,\\s*(\\w+)\\s*:=\\s*this\\.' + spec.field + '\\s*\\[\\s*([^\\]]+?)\\s*\\]' +
        '(?:\\s*\\[\\s*([^\\]]+?)\\s*\\])?\\s*;\\s*([^{]+?)\\s*\\{', 'g');
    return content.replace (pattern, (_all, ok: string, key: string, subKey: string | undefined, rest: string) => {
        const has = (subKey !== undefined && spec.hasEntry !== undefined)
            ? `${spec.hasEntry}(${key}, ${subKey})`
            : `${spec.has}(${key})`;
        const condition = rest.replace (new RegExp (`\\b${ok}\\b`, 'g'), `this.${has}`);
        return `if ${condition} {`;
    });
}

function wsRewriteCommaOkAssign (content: string, spec: WsCacheSpec): string {
    // `value, ok := this.Field[key]` (a comma-ok read outside an if head) needs
    // both the value and the presence flag; the plain getter returns only the
    // value. Route it to the MapEntry accessor so the tuple arity is preserved.
    if (spec.mapEntry === undefined) {
        return content;
    }
    const pattern = new RegExp (
        '(^|\\n)(\\s*)(?:([A-Za-z_]\\w*)|_),\\s*([A-Za-z_]\\w*)\\s*:=\\s*this\\.' + spec.field + '\\s*\\[\\s*([^\\]\\n]+?)\\s*\\]', 'g');
    return content.replace (pattern, (_all, lead: string, indent: string, value: string | undefined, ok: string, key: string) => {
        const valueName = (value === undefined) ? '_' : value;
        return `${lead}${indent}${valueName}, ${ok} := this.${spec.mapEntry}(${key})`;
    });
}

export function goWsCacheOwnershipPass (content: string): string {
    if (!content.includes ('PLEASE DO NOT EDIT THIS FILE')) {
        return content;
    }
    let out = content;
    for (const spec of WS_CACHE_SPECS) {
        if (out.indexOf ('this.' + spec.field) < 0) {
            continue;
        }
        for (let i = 0; i < 6; i++) {
            const before = out;
            out = wsRewriteHelpers (out, spec);
            out = wsRewriteCommaOk (out, spec);
            out = wsRewriteCommaOkAssign (out, spec);
            out = wsRewriteIndex (out, spec, true);
            out = wsRewriteWholeMap (out, spec, true);
            out = wsRewriteIndex (out, spec, false);
            out = wsRewriteWholeMap (out, spec, false);
            if (out === before) {
                break;
            }
        }
    }
    return out;
}

export function goWsCacheOwnershipCheck (content: string, path: string = 'generated.go'): string[] {
    if (!content.includes ('PLEASE DO NOT EDIT THIS FILE')) {
        return [];
    }
    const masked = wsMask (content);
    const problems: string[] = [];
    for (const spec of WS_CACHE_SPECS) {
        const direct = new RegExp ('(?<![\\w.$])this\\.' + spec.field + '\\s*(?:\\[|=(?!=))', 'g');
        const match = direct.exec (masked);
        if (match !== null) {
            const line = content.substring (0, match.index).split ('\n').length;
            problems.push (`${path}:${line}: direct this.${spec.field} access survived the WS cache ownership pass`);
        }
    }
    const qualified = /\b(?:ccxt|this)\.this\./g.exec (masked);
    if (qualified !== null) {
        const line = content.substring (0, qualified.index).split ('\n').length;
        problems.push (`${path}:${line}: qualified this receiver survived the WS cache ownership pass`);
    }
    return problems;
}

export function goWsCacheOwnershipSelfTest (): string[] {
    const problems: string[] = [];
    const check = (condition: boolean, message: string) => { if (!condition) { problems.push ('ws cache ownership: ' + message); } };
    const run = (body: string) => goWsCacheOwnershipPass ('package ccxt\n\n// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:\n\nfunc (this *X) f() any {\n' + body + '\n\treturn nil\n}\n');
    try {
        const read = run ('\tvar a any = this.Trades["BTC/USDT"]');
        check (read.indexOf ('this.GetTrades("BTC/USDT")') >= 0, 'direct read: ' + read);
        const write = run ('\tthis.Trades["BTC/USDT"] = stored');
        check (write.indexOf ('this.SetTrades("BTC/USDT", stored)') >= 0, 'direct write: ' + write);
        const del = run ('\tdelete(this.Orderbooks, "BTC/USDT")');
        check (del.indexOf ('this.DeleteOrderbook("BTC/USDT")') >= 0, 'direct delete: ' + del);
        const nested = run ('\tthis.Ohlcvs["BTC/USDT"]["1m"] = stored');
        check (nested.indexOf ('this.SetOhlcvsEntry("BTC/USDT", "1m", stored)') >= 0, 'nested write: ' + nested);
        const helper = run ('\tAddElementToObject(this.Ohlcvs["BTC/USDT"], "1m", stored)');
        check (helper.indexOf ('this.SetOhlcvsEntry("BTC/USDT", "1m", stored)') >= 0, 'nested helper write: ' + helper);
        const whole = run ('\tvar a any = len(this.Tickers)');
        check (whole.indexOf ('len(this.TickersSnapshot())') >= 0, 'whole-map read: ' + whole);
        const comma = run ('\tif _, ok := this.Trades["BTC/USDT"]; ok {\n\t}');
        check (comma.indexOf ('if this.HasTrades("BTC/USDT") {') >= 0, 'comma-ok: ' + comma);
        const commaAssign = run ('\t_, ok := this.Balance["info"]');
        check (commaAssign.indexOf ('this.GetBalanceMapEntry("info")') >= 0, 'comma-ok assignment: ' + commaAssign);
        const clean = run ('\tvar a any = this.GetTrades("BTC/USDT")');
        check (goWsCacheOwnershipCheck (clean, 'x.go').length === 0, 'clean file flagged');
        const dirty = 'package ccxt\n\n// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:\n\nfunc f() { _ = this.Trades["BTC/USDT"] }\n';
        check (goWsCacheOwnershipCheck (dirty, 'x.go').length > 0, 'leftover access not flagged');
    } catch (e) {
        problems.push ('ws cache ownership self-test threw: ' + (e.stack || e.message || e));
    }
    return problems;
}
