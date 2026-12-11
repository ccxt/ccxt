// ==== Imports, Constants & Post-Print Pipeline ====
import Transpiler from "ast-transpiler";
import { basename, join, resolve } from 'path'
import { createFolderRecursively, replaceInFile, overwriteFile, checkCreateFolder } from './fsLocal.js'
import { setupCsharpPrinter } from './csharp-worker.js'
import {
    CORE_LIST_ARGS, VENUE_LIST_ARGS, MARKET_ROW_BOOL_KEYS, CSHARP_COLLECTION_RETURN_METHODS, CSHARP_WS_ROW_BUILDER_RETURNS,
    CORE_NUMERIC_ARGS, CORE_STRING_ARGS, csharpCorpusUniqueMethods, csharpTupleReturns, isTsIndexSource, readTsIndexSource,
    PARAMETERS_ARG_TYPED_METHODS, PARSE_CURRENCY_IDICT_PARAMS, PARSE_MARKET_IDICT_PARAMS, SIGNATURE_ARG_TYPES,
} from './csharp-local-types.js';
import { writeOverloadStrippedFile, removeOverloadStrippedFile, restoreParamsBagInitializers } from './stripOverloads.js'
import { platform } from 'process'
import os from 'os'
import fs from 'fs'
import log from 'ololog'
import ansi from 'ansicolor'
import errorHierarchy from '../js/src/base/errorHierarchy.js'
import Piscina from 'piscina';
import { Transpiler as OldTranspiler, isMainEntry, filterDirtyExchangeFiles, skipUpToDateStage, testStageInputs } from "./transpile.js";
import { unCamelCase } from "../js/src/base/functions.js";
ansi.nice
let exchanges = JSON.parse (fs.readFileSync("./exchanges.json", "utf8"));
const exchangeIds: string[] = exchanges.ids
const wsIds: string[] = exchanges.ws || []
const predictionIds: string[] = exchanges.prediction || []
const predictionWsIds: string[] = exchanges.predictionWs || []
// @ts-expect-error
const metaUrl = import.meta.url
let __dirname = new URL('.', metaUrl).pathname;
let shouldTranspileTests = true
const CALL_PRECEDING_KEYWORDS = new Set ([
    'return', 'throw', 'new', 'case', 'else', 'in', 'is', 'as', 'await', 'yield', 'when', 'do', 'if', 'while', 'switch', 'using', 'typeof', 'default', 'checked', 'unchecked', 'ref', 'out', 'params',
    'stackalloc', 'and', 'or', 'not', 'this', 'base', 'null', 'true', 'false', 'void', 'var', 'delegate', 'lock', 'fixed', 'unsafe', 'goto',
]);
const POST_TUPLE_CS_PASSES: Array<(content: string, path: string) => string> = [ csharpTupleReturns, retypeStructBaseFiles, lowerTypedCoreConvertersPass1, lowerDepositPredictionConverters, lowerExtraCoreConverters, lowerRemainingCoreConverters, (c) => restoreMultilineReturns (c), (c) => wrapLongCsharpLines (c) ];
function applyPostTuplePasses (content: string, path: string): string { return POST_TUPLE_CS_PASSES.reduce ((acc, pass) => pass (acc, path), content); }
function overwriteFileAndFolder (path: string, content: string) { if (!(fs.existsSync(path))) { checkCreateFolder (path); } overwriteFile (path, path.endsWith ('.cs') ? applyPostTuplePasses (content, path) : content); }
if (platform === 'win32') { if (__dirname[0] === '/') { __dirname = __dirname.substring(1) } }
function csharpMatchingClose (text: string, from: number, opens = '(', closes = ')', quotes = '', step = 1): number {
    let depth = 0;
    let quote = '';
    for (let i = from; (step > 0) ? (i < text.length) : (i >= 0); i += step) {
        const ch = text[i];
        if (quote !== '') {
            if (ch === '\\') { i += step; } else if (ch === quote) { quote = ''; }
        } else if (quotes.includes (ch)) {
            quote = ch;
        } else if ((quotes === '"') && (step > 0) && (ch === '/') && (text[i + 1] === '/')) {
            while ((i < text.length) && (text[i] !== '\n')) { i++; }
        } else if (opens.includes (ch)) { depth++; } else if (closes.includes (ch)) { depth--; if (depth === 0) { return i; } }
    }
    return -1;
}
function csharpArgumentCount (args: string): number {
    if (args.trim () === '') { return 0 }
    let depth = 0
    let count = 1
    let inString = false
    let quote = ''
    for (let i = 0; i < args.length; i++) {
        const c = args[i]
        if (inString) { if (c === '\\') { i += 1 } else if (c === quote) { inString = false } continue }
        if (c === '"' || c === "'") {
            inString = true
            quote = c
        } else if (c === '(' || c === '[' || c === '{') { depth += 1 } else if (c === ')' || c === ']' || c === '}') { depth -= 1 } else if (c === ',' && depth === 0) { count += 1 }
    }
    return count
}
const CSHARP_DECLARED_COUNT_TYPES = [ 'List<', 'IList<', 'IReadOnlyList<', 'Collection<', 'Dictionary<', 'IDictionary<',
    'ConcurrentDictionary<', 'IReadOnlyDictionary<', 'SortedDictionary<', 'SortedList<', 'HashSet<',
    'ConcurrentQueue<',
    'ccxt.pro.ArrayCache', 'ccxt.pro.IOrderBookSide', 'ccxt.pro.IAsks', 'ccxt.pro.IBids' ];
const CSHARP_DECLARED_LENGTH_TYPES = [ 'byte[]', 'string', 'string?' ];
const CSHARP_DECLARED_DICT_TYPES = [ 'Dictionary<', 'IDictionary<', 'ConcurrentDictionary<', 'IReadOnlyDictionary<', 'SortedDictionary<', 'SortedList<' ];
const CSHARP_DECLARED_OBJECT_DICT_TYPES = [ 'Dictionary<string,object>', 'IDictionary<string,object>', 'ConcurrentDictionary<string,object>', 'IReadOnlyDictionary<string,object>', 'SortedDictionary<string,object>', 'IDictionary<string,List<object>>' ];
const CSHARP_DECLARED_LIST_TYPES = [ 'List<object>', 'IList<object>' ];
const CSHARP_HELPER_SIGNATURE_RE = /^[ ]{4,}(?:(?:public|private|protected|internal)[ ]+)?(?:static[ ]+|async[ ]+|virtual[ ]+|override[ ]+|sealed[ ]+|new[ ]+|partial[ ]+|extern[ ]+|unsafe[ ]+)*(?:[A-Za-z_][\w<>,.\[\]?]*(?:[ ][A-Za-z_][\w<>,.\[\]?]*)*)[ ]+([A-Za-z_]\w*)(?:<T>)?[ ]*\(/;
const CSHARP_HELPER_DECL_RE = /^[ ]*([A-Za-z_][\w<>,.\[\]?]*(?:[ ][A-Za-z_][\w<>,.\[\]?]*)*)[ ]+([A-Za-z_]\w*)[ ]*(=[ ]*([^;]*))?;[ ]*$/;
const CSHARP_HELPER_NEW_DECL_RE = /^[ ]*([A-Za-z_][\w<>,.\[\]]*(?:[ ][A-Za-z_][\w<>,.\[\]]*)*)[ ]+([A-Za-z_]\w*)[ ]*=[ ]*new\b[^;]*\{[ ]*$/;
const CSHARP_HELPER_TYPE_RE = /^[A-Za-z_][\w.]*(?:[ ]*<[^<>=;(){}]*>)?(?:[ ]*\[\])?[?]?$/;
const CSHARP_HELPER_NESTED_TYPE_RE = /^(?:IDictionary<string,[ ]?List<object>>|List<Dictionary<string,[ ]?object>>)$/;
const CSHARP_HELPER_KEYWORDS = [ 'return', 'throw', 'if', 'else', 'while', 'for', 'foreach', 'using',
    'lock', 'yield', 'case', 'switch', 'do', 'try', 'catch', 'break', 'continue', 'goto', 'new',
    'fixed', 'checked', 'unchecked', 'await', 'base', 'this', 'var' ];
const CSHARP_HELPER_KEYWORDS_SET = new Set (CSHARP_HELPER_KEYWORDS);
function csharpHelperMaskLine (line: string): string {
    if (line.indexOf ('"') === -1 && line.indexOf ("'") === -1 && line.indexOf ('//') === -1) { return line; }
    const len = line.length;
    let out = '';
    let i = 0;
    let chunkStart = 0;
    while (i < len) {
        const ch = line.charCodeAt (i);
        if (ch === 47 && line.charCodeAt (i + 1) === 47) { if (i > chunkStart) out += line.slice (chunkStart, i); out += ' '.repeat (len - i); chunkStart = len; break; }
        if (ch === 34 || ch === 39) {
            if (i > chunkStart) out += line.slice (chunkStart, i);
            let j = i + 1;
            let spaces = 0;
            out += (ch === 34) ? '"' : ' ';
            while (j < len) { const c = line.charCodeAt (j); if (c === 92) { spaces += 2; j += 2; continue; } if (c === ch) break; spaces++; j++; }
            if (spaces > 0) out += ' '.repeat (spaces);
            if (j < len) { out += (ch === 34) ? '"' : ' '; j++; }
            i = j;
            chunkStart = i;
            continue;
        }
        i++;
    }
    if (chunkStart < len) out += line.slice (chunkStart);
    return out;
}
function csharpHelperSignatureParams (masked: string[], start: number): { [name: string]: string } {
    let depth = 0;
    let text = '';
    for (let i = start; (i < masked.length) && (i < start + 14); i++) {
        text += masked[i].split ('{')[0] + ' ';
            depth += (masked[i].match (/\(/g) ?? []).length;
            depth -= (masked[i].match (/\)/g) ?? []).length;
        if ((depth <= 0) && text.includes ('(')) { break; }
    }
    const open = text.indexOf ('(');
    const close = text.lastIndexOf (')');
    if ((open < 0) || (close <= open)) { return {}; }
    const params: { [name: string]: string } = {};
    const parts = [];
    let current = '';
    let nesting = 0;
    for (const ch of text.substring (open + 1, close)) {
        if ((ch === '(') || (ch === '<') || (ch === '[')) nesting++;
        if ((ch === ')') || (ch === '>') || (ch === ']')) nesting--;
        if ((ch === ',') && (nesting === 0)) { parts.push (current); current = ''; continue; }
        current += ch;
    }
    if (current.trim ()) parts.push (current);
    for (const part of parts) {
        const tokens = part.trim ().split ('=')[0].trim ().split (/\s+/).filter ((t) => t.length > 0);
        if (tokens.length < 2) continue;
        const name = tokens[tokens.length - 1];
        let type = tokens.slice (0, tokens.length - 1).join (' ');
        type = type.replace (/^(ref|out|in|params|this)\s+/, '');
        if (!/^[A-Za-z_]\w*$/.test (name) || !CSHARP_HELPER_TYPE_RE.test (type)) continue;
        params[name] = type;
    }
    return params;
}
function csharpMethodSignatures (masked: string[]): number[] {
    const signatures = [];
    for (let i = 0; i < masked.length; i++) { const l = masked[i]; if (l.startsWith ('    ') && l.indexOf ('(') !== -1 && !l.trimEnd ().endsWith (';') && CSHARP_HELPER_SIGNATURE_RE.test (l)) { signatures.push (i); } }
    return signatures;
}
function csharpRegionDeclarations (masked: string[], start: number, end: number) {
    const declarations = [];
    for (let i = start; i < end; i++) { const d = csharpHelperDeclarationOfLine (masked[i]); if (d !== undefined) declarations.push ({ line: i, name: d.name, type: d.type, value: d.value }); }
    return declarations;
}
function csharpCounterRegion (masked: string[], start: number, end: number) {
    const region = { start, end, params: csharpHelperSignatureParams (masked, start), declarations: csharpRegionDeclarations (masked, start, end), lines: masked, bound: new Set<string> (), forInt: new Set<string> (), forInt64: new Set<string> () };
    for (let i = start + 1; i < end; i++) {
        const l = masked[i];
        if (l.includes ('for')) { for (const b of l.matchAll (/\bfor[ ]*\([ ]*(int|Int64)[ ]+([A-Za-z_]\w*)[ ]*=/g)) (b[1] === 'int' ? region.forInt : region.forInt64).add (b[2]); }
        if (l.includes ('for') || l.includes ('out ') || l.includes ('is ') || l.includes ('catch')) {
            for (const b of l.matchAll (/(?:\bfor(?:each)?[ ]*\([ ]*([A-Za-z_][\w<>?,]*)[ ]+|\bout[ ]+[A-Za-z_][\w<>?]*[ ]+|\bis[ ]+[A-Za-z_][\w<>?]*[ ]+|\bcatch[ ]*\([ ]*[A-Za-z_][\w.]*[ ]+)([A-Za-z_]\w*)/g)) {
                if ((b[1] !== 'int') && (b[1] !== 'Int64')) region.bound.add (b[2]);
            }
        }
        if (l.includes ('=>')) {
            for (const b of l.matchAll (/([A-Za-z_]\w*)[ ]*=>/g)) region.bound.add (b[1]);
            for (const b of l.matchAll (/\(([^()]*)\)[ ]*=>/g)) { for (const p of b[1].split (',')) region.bound.add (p.trim ().split (/\s+/).pop () ?? ''); }
        }
    }
    return region;
}
type CsharpRegion = { start: number, end: number, params: { [name: string]: string }, declarations: { line: number, name: string, type: string, value: string }[], lines: string[], [field: string]: any };
let csharpLinePassCache: { content: string, lines: string[], masked: string[], signatures: number[], basic: CsharpRegion[] | undefined, counter: CsharpRegion[] | undefined } | undefined;
function csharpGetPassCache (content: string, counters: boolean) {
    let state = csharpLinePassCache;
    if (state === undefined || state.content !== content) {
        const lines = content.split ('\n');
        const masked = lines.map (csharpHelperMaskLine);
        const signatures = csharpMethodSignatures (masked);
        state = { content, lines, masked, signatures, basic: undefined, counter: undefined };
        csharpLinePassCache = state;
    }
    if (counters) {
        if (state.counter === undefined) {
            const { masked, signatures } = state;
            state.counter = signatures.map ((start, n) => csharpCounterRegion (masked, start, (n + 1 < signatures.length) ? signatures[n + 1] : masked.length));
        }
    } else if (state.basic === undefined) {
        const { masked, signatures } = state;
        state.basic = signatures.map ((start, n) => {
            const end = (n + 1 < signatures.length) ? signatures[n + 1] : masked.length;
            return { start, end, params: csharpHelperSignatureParams (masked, start), declarations: csharpRegionDeclarations (masked, start, end), lines: masked };
        });
    }
    return state;
}
function csharpLinePass (content: string, counters: boolean, rewrite: (region: any, original: string, masked: string, line: number) => string | undefined): string {
    const state = csharpGetPassCache (content, counters);
    const { lines, masked } = state;
    const regions = counters ? state.counter! : state.basic!;
    let changed = false;
    let newlineInserted = false;
    const dirtyRegions: number[] = [];
    for (let r = 0; r < regions.length; r++) {
        const region = { ...regions[r] };
        let regionDirty = false;
        for (let i = region.start + 1; i < region.end; i++) {
            const next = rewrite (region, lines[i], masked[i], i);
            if (next !== undefined) { lines[i] = next; masked[i] = csharpHelperMaskLine (next); if (next.includes ('\n')) newlineInserted = true; changed = true; regionDirty = true; }
        }
        if (regionDirty) dirtyRegions.push (r);
    }
    if (!changed) { return content; }
    const out = lines.join ('\n');
    if (newlineInserted) {
        csharpLinePassCache = undefined;
    } else {
        state.content = out;
        for (const r of dirtyRegions) {
            const start = state.signatures[r];
            const end = (r + 1 < state.signatures.length) ? state.signatures[r + 1] : masked.length;
            if (state.basic !== undefined) { state.basic[r] = { start, end, params: state.basic[r].params, declarations: csharpRegionDeclarations (masked, start, end), lines: masked }; }
            if (state.counter !== undefined) { state.counter[r] = csharpCounterRegion (masked, start, end); }
        }
    }
    return out;
}
function csharpHelperDeclarationOfLine (line: string): { type: string, name: string, value: string } | undefined {
    const trimmed = line.trim ();
    const tlen = trimmed.length;
    if (tlen < 4) { return undefined; }
    const lastCh = trimmed.charCodeAt (tlen - 1);
    if (lastCh !== 59 && lastCh !== 123) { return undefined; }
    const fc = trimmed.charCodeAt (0);
    if (!((fc >= 65 && fc <= 90) || (fc >= 97 && fc <= 122) || fc === 95)) { return undefined; }
    const sp = trimmed.indexOf (' ');
    if (sp <= 0) { return undefined; }
    const firstWord = trimmed.substring (0, sp);
    if (CSHARP_HELPER_KEYWORDS_SET.has (firstWord) || firstWord.indexOf ('(') !== -1 || firstWord.indexOf ('=') !== -1 || firstWord.startsWith ('this.') || firstWord.startsWith ('base.')) { return undefined; }
    if (lastCh === 59) {
        const match = CSHARP_HELPER_DECL_RE.exec (line);
        if (match === null) { return undefined; }
        const type = match[1].trim ();
        const name = match[2];
        if (CSHARP_HELPER_KEYWORDS_SET.has (type.split (' ')[0]) || !(CSHARP_HELPER_TYPE_RE.test (type) || CSHARP_HELPER_NESTED_TYPE_RE.test (type))) { return undefined; }
        return { type, name, value: (match[4] ?? '').trim () };
    }
    const opened = CSHARP_HELPER_NEW_DECL_RE.exec (line);
    if (opened === null) { return undefined; }
    const type = opened[1].trim ();
    if (CSHARP_HELPER_KEYWORDS_SET.has (type.split (' ')[0]) || !CSHARP_HELPER_TYPE_RE.test (type)) { return undefined; }
    return { type, name: opened[2], value: 'new' };
}
const CSHARP_WS_CACHE_DICT_FIELDS = [ 'balance', 'tickers', 'fundingRates', 'bidsasks', 'trades', 'ohlcvs' ];
const CSHARP_INOP_DICT_FIELDS: { [name: string]: string } = {
    'orderbooks': 'IDictionary<string, object>', 'markets_by_id': 'IDictionary<string, List<object>>', 'timeframes': 'Dictionary<string, object>', 'has': 'Dictionary<string, object>',
    'options': 'ConcurrentDictionary<string, object>', 'clients': 'ConcurrentDictionary<string, WebSocketClient>', 'markets': 'IDictionary<string, object>', 'currencies_by_id': 'IDictionary<string, object>',
    'outcomes': 'Dictionary<string, object>', 'outcomes_by_id': 'IDictionary<string, object>', 'events': 'IDictionary<string, object>', 'events_by_slug': 'IDictionary<string, object>',
}
const CSHARP_WS_CLIENT_MAP_RE = /^([A-Za-z_]\w*)\.(subscriptions|futures)$/
const CSHARP_WS_CLIENT_MAPS: { [name: string]: string } = { 'subscriptions': 'IDictionary<string, object>', 'futures': 'IDictionary<string, Future>' }
function csharpInOpReceiverType (region: CsharpRegion, name: string, line: number): { type: string, kind: string, value: string } | undefined {
    if (name.startsWith ('this.')) { const type = CSHARP_INOP_DICT_FIELDS[name.slice (5)]; return (type === undefined) ? undefined : { type, kind: 'field', value: '' }; }
    const member = CSHARP_WS_CLIENT_MAP_RE.exec (name);
    if (member === null) { return undefined; }
    const client = member[1];
    const writes = region.lines.filter ((l, k) => (k > region.start) && (k < region.end) && new RegExp ('(?<![\\w.])' + client + '[ ]*=[^=>]').test (l));
    const bound = writes.filter ((l) => new RegExp ('^[ ]*var[ ]+' + client + '[ ]*=[ ]*this\\.client\\(').test (l));
    const isParam = region.params[client] === 'WebSocketClient';
    const local = region.declarations.some ((d) => d.name === client);
    if (local || !((isParam && writes.length === 0) || (!isParam && writes.length === 1 && bound.length === 1 && region.lines.findIndex ((l, k) => (k > region.start) && bound.includes (l)) < line))) { return undefined; }
    return { type: CSHARP_WS_CLIENT_MAPS[member[2]], kind: 'field', value: '' };
}
function csharpHelperReceiverType (region: CsharpRegion, name: string, line: number, params: { [name: string]: string }): { type: string, kind: string, value: string } | undefined {
    if (name.startsWith ('this.')) { return CSHARP_WS_CACHE_DICT_FIELDS.includes (name.slice (5)) ? { type: 'IDictionary<string, object>', kind: 'field', value: '' } : undefined; }
    const all = region.declarations.filter ((d) => d.name === name);
    const types = [];
    for (const declaration of all) { if (!types.includes (declaration.type)) types.push (declaration.type); }
    if (types.length > 1) {
        return undefined; // the read may sit behind either binding
    }
    const declarations = all.filter ((d) => d.line < line);
    if (declarations.length > 0) { const last = declarations[declarations.length - 1]; return { type: last.type, kind: 'local', value: last.value }; }
    if (all.length > 0) {
        return undefined; // bound only after the read: not the binding the read uses
    }
    if (params[name] !== undefined) { return { type: params[name], kind: 'param', value: '' }; }
    return undefined;
}
function csharpInOpScopedLocal (region: CsharpRegion, name: string, line: number): { type: string, kind: string, value: string, nonNull: boolean } | undefined {
    if (!/^[A-Za-z_]\w*$/.test (name) || (region.params[name] !== undefined)) { return undefined; }
    const open = region.declarations.filter ((d) => (d.name === name) && (d.line < line)).filter ((d) => { let depth = 0; for (let k = d.line + 1; k < line; k++) { for (const ch of region.lines[k]) { if (ch === '{') depth++; if ((ch === '}') && (--depth < 0)) return false; } } return true; });
    return (open.length === 1) ? { type: open[0].type, kind: 'local', value: open[0].value, nonNull: false } : undefined;
}
function csharpHelperLocalIsNonNull (region: CsharpRegion, name: string, line: number, value: string): boolean {
    if (!/^new\b/.test (value)) { return false; }
    return !region.lines.some ((maskedLine, i) => (i > region.start) && (i < line) && new RegExp ('^[ ]*' + name + '[ ]*=[^=]').test (maskedLine));
}
function csharpHelperCalls (original: string, masked: string, re: RegExp, pair: boolean, visit: (start: number, end: number, name: string, keyMask: string, keyText: string, leftText: string) => void) {
    let match;
    while ((match = re.exec (masked)) !== null) {
        const open = match.index + match[0].length - 1;
        const close = csharpHelperCallEnd (masked, open);
        if (close === undefined) continue;
        if (!pair) { visit (match.index, close + 1, masked.substring (open + 1, close).trim (), '', '', ''); continue; }
        const comma = csharpHelperTopLevelComma (masked, open, close);
        if ((comma === undefined) || (csharpHelperTopLevelComma (masked, comma, close) !== undefined)) continue;
        visit (match.index, close + 1, masked.substring (open + 1, comma).trim (), masked.substring (comma + 1, close).trim (), original.substring (comma + 1, close).trim (), original.substring (open + 1, comma).trim ());
    }
}
function csharpHelperRewriteLine (original: string, masked: string, takeType, takeKeyType, takeIndexType, takeNullableKeyType = (k) => false, takeInOpType = (n) => undefined, objectNull = false, takeObjectKey = (k) => false, keyName = () => undefined): string | undefined {
    const edits = [];
    csharpHelperCalls (original, masked, /getArrayLength[ ]*\(/g, false, (start, end, name) => {
        if (CSHARP_ORDERBOOK_CACHE_RE.test (name)) { edits.push ({ start, end, text: `(${name}?.Count ?? 0)` }); return; }
        if (!/^[A-Za-z_]\w*$/.test (name)) return;
        const receiver = takeType (name);
        if (receiver === undefined) return;
        const member = CSHARP_DECLARED_COUNT_TYPES.some ((p) => receiver.type.startsWith (p)) ? 'Count' : (CSHARP_DECLARED_LENGTH_TYPES.includes (receiver.type) ? 'Length' : undefined);
        if (member === undefined) return;
        edits.push ({ start, end, text: `(${name}?.${member} ?? 0)` });
    });
    csharpHelperCalls (original, masked, /(?<![A-Za-z_])inOp[ ]*\(/g, true, (start, end, name, keyMask, keyText) => {
        if (!/^(?:this\.)?[A-Za-z_]\w*$/.test (name) && !CSHARP_WS_CLIENT_MAP_RE.test (name)) return;
        const receiver = takeType (name) ?? takeInOpType (name);
        if (receiver === undefined) return;
        const isDict = CSHARP_DECLARED_DICT_TYPES.some ((p) => receiver.type.startsWith (p));
        const isList = CSHARP_DECLARED_LIST_TYPES.includes (receiver.type) || WS_CACHE_CLASSES.test (receiver.type);
        if (!isDict && !isList) return;
        const nullableKey = takeNullableKeyType (keyMask, true);
        if (!nullableKey && !takeKeyType (keyMask, true)) {
            if (!takeObjectKey (keyMask)) return;
            const nonNullReceiver = (receiver.kind === 'local' && receiver.nonNull) || (receiver.kind === 'param' && receiver.paramsBag);
            const receiverTest = nonNullReceiver ? '' : `${name} != null && `;
            const stringKey = keyName ();
            if (!CSHARP_DECLARED_OBJECT_DICT_TYPES.includes (receiver.type.replace (/\s+/g, '')) || (stringKey === undefined)) return;
            edits.push ({ start, end, text: `(${receiverTest}${keyText} is string ${stringKey} && ${name}.ContainsKey(${stringKey}))` });
            return;
        }
        const call = `${name}.${isDict ? 'ContainsKey' : 'Contains'}(${keyText})`;
        const guarded = nullableKey || (receiver.type.endsWith ('?') || (receiver.kind === 'param' && !receiver.paramsBag) || (receiver.kind === 'local' && !receiver.nonNull) || (receiver.kind === 'field'));
        const nullTest = nullableKey ? `${name} != null && ${keyText} != null` : `${name} != null`;
        edits.push ({ start, end, text: guarded ? `(${nullTest} && ${call})` : call });
    });
    csharpHelperCalls (original, masked, /(?<![A-Za-z_.])getValue[ ]*\(/g, true, (start, end, name, keyMask, keyText) => {
        if (!/^(?:this\.)?[A-Za-z_]\w*$/.test (name)) return;
        const receiver = takeType (name);
        if (receiver === undefined) return;
        if (CSHARP_DECLARED_LIST_TYPES.includes (receiver.type) || (receiver.type === 'IReadOnlyList<object>') || (receiver.type === 'List<Dictionary<string, object>>') || (receiver.type === 'List<string>') || (receiver.type === 'IList<Int64>') || (receiver.type === 'List<Int64>')) {
            if (!(/^\d{1,9}$/.test (keyMask) || takeIndexType (keyMask))) return;
            const fallback = ((receiver.type === 'IList<Int64>') || (receiver.type === 'List<Int64>')) ? '(Int64?)null' : 'null';
            edits.push ({ start, end, text: `(${name} != null && ${keyText} < ${name}.Count ? ${name}[${keyText}] : ${fallback})` });
            return;
        }
        if (!CSHARP_DECLARED_OBJECT_DICT_TYPES.includes (receiver.type.replace (/\s+/g, ''))) return;
        const nullableValueKey = takeNullableKeyType (keyMask);
        if (!nullableValueKey && !takeKeyType (keyMask)) return;
        const valueNullTest = nullableValueKey ? `${name} != null && ${keyText} != null` : `${name} != null`;
        edits.push ({ start, end, text: `(${valueNullTest} && ${name}.ContainsKey(${keyText}) ? ${name}[${keyText}] : null)` });
    });
    csharpHelperOperatorEdits (original, masked, takeType, edits, objectNull);
    if (edits.length === 0) { return undefined; }
    let out = original;
    for (const edit of edits.sort ((a, b) => b.start - a.start)) { out = out.substring (0, edit.start) + edit.text + out.substring (edit.end); }
    return out;
}
const CSHARP_OPERATOR_STRING_TYPES = [ 'string', 'string?' ];
const CSHARP_OPERATOR_NULLABLE_TYPES = [ 'string', 'string?', 'Int64?', 'long?', 'int?', 'double?', 'bool?' ];
const NATIVE_MARKET_KEY_READ_RE = /^\((?:([A-Za-z_]\w*) != null && )?([A-Za-z_]\w*)\.ContainsKey\("(\w+)"\) \? \2\["\3"\] : null\)$/;
const NATIVE_MARKET_ROW_CALL_RE = /^this\.(?:market|safeMarket|safeMarketStructure|parseMarket)\(/;
const CSHARP_OPERATOR_BOOL_TYPES = [ 'bool', 'bool?' ];
const CSHARP_OPERATOR_INTEGER_TYPES = [ 'int', 'Int64', 'long' ];
const CSHARP_OPERATOR_NUMERIC_TYPES = [ 'int', 'Int64', 'long', 'double' ];
const CSHARP_OPERATOR_NULLABLE_INTEGER_TYPES = [ 'Int64?', 'long?', 'int?' ];
const CSHARP_OPERATOR_NULLABLE_NUMERIC_TYPES = [ 'Int64?', 'long?', 'int?', 'double?' ];
const CSHARP_OPERATOR_TOKENS = { isGreaterThan: '>', isGreaterThanOrEqual: '>=', isLessThan: '<', isLessThanOrEqual: '<=' };
const CSHARP_OPERATOR_FIELD_TYPES: { [name: string]: string } = { 'this.precisionMode': 'Int64?', 'DECIMAL_PLACES': 'int', 'SIGNIFICANT_DIGITS': 'int', 'TICK_SIZE': 'int', };
function csharpOperatorOperand (maskedArg: string, originalArg: string, takeType) {
    if (/^"[ ]*"$/.test (maskedArg) && /^"(?:[^"\\]|\\.)*"$/.test (originalArg)) { return { kind: 'string-literal' }; }
    if (maskedArg === 'null') { return { kind: 'null' }; }
    if ((maskedArg === 'true') || (maskedArg === 'false')) { return { kind: 'bool-literal' }; }
    if (/^-?\d{1,15}$/.test (maskedArg)) { return { kind: 'integer-literal' }; }
    if (/^-?\d+\.\d+$/.test (maskedArg)) { return { kind: 'double-literal' }; }
    const clientUrl = /^([A-Za-z_]\w*)\.url$/.exec (maskedArg);
    if (clientUrl !== null) { const owner = takeType (clientUrl[1]); return ((owner !== undefined) && (owner.type === 'WebSocketClient')) ? { kind: 'name', type: 'string' } : undefined; }
    const safeCall = /^this\.(safeString2?|safeInteger2?)\(/.exec (maskedArg);
    if ((safeCall !== null) && (csharpHelperCallEnd (maskedArg, safeCall[0].length - 1) === maskedArg.length - 1)) { return { kind: 'name', type: safeCall[1].startsWith ('safeString') ? 'string?' : 'Int64?' }; }
    const field = CSHARP_OPERATOR_FIELD_TYPES[maskedArg];
    if (field !== undefined) { return { kind: 'name', type: field }; }
    if (!/^[A-Za-z_]\w*$/.test (maskedArg) || (maskedArg === 'null')) { return undefined; }
    const receiver = takeType (maskedArg);
    return (receiver === undefined) ? undefined : { kind: 'name', type: receiver.type };
}
function csharpNativeOperatorText (helper: string, left, right, leftText: string, rightText: string, objectNull: boolean): string | undefined {
    const isName = (o, types) => (o.kind === 'name') && types.includes (o.type);
    if (helper === 'isEqual') {
        const stringPair = (isName (left, CSHARP_OPERATOR_STRING_TYPES) && ((right.kind === 'string-literal') || isName (right, CSHARP_OPERATOR_STRING_TYPES)))
            || (isName (right, CSHARP_OPERATOR_STRING_TYPES) && (left.kind === 'string-literal'));
        const nullableName = (o) => isName (o, CSHARP_OPERATOR_NULLABLE_TYPES) || (objectNull && isName (o, [ 'object' ]));
        const nullTest = (nullableName (left) && (right.kind === 'null')) || (nullableName (right) && (left.kind === 'null'));
        const boolPair = (isName (left, CSHARP_OPERATOR_BOOL_TYPES) && (right.kind === 'bool-literal')) || (isName (right, CSHARP_OPERATOR_BOOL_TYPES) && (left.kind === 'bool-literal'));
        const integer = (o) => isName (o, CSHARP_OPERATOR_INTEGER_TYPES) || isName (o, CSHARP_OPERATOR_NULLABLE_INTEGER_TYPES) || (o.kind === 'integer-literal');
        const integerPair = integer (left) && integer (right) && ((left.kind === 'name') || (right.kind === 'name'));
        const clientPair = isName (left, [ 'WebSocketClient' ]) && isName (right, [ 'WebSocketClient' ]);
        if (stringPair || nullTest || boolPair || integerPair || clientPair) { return `(${leftText} == ${rightText})`; }
        return objectNull ? csharpStringConstantPattern (left, right, leftText, rightText) : undefined;
    }
    const token = CSHARP_OPERATOR_TOKENS[helper];
    if (token === undefined) { return undefined; }
    const numericLiteral = (o) => (o.kind === 'integer-literal') || (o.kind === 'double-literal');
    const plain = (o) => isName (o, CSHARP_OPERATOR_NUMERIC_TYPES) || numericLiteral (o);
    if ((left.kind !== 'name') && (right.kind !== 'name')) { return undefined; }
    const integral = (o) => isName (o, CSHARP_OPERATOR_INTEGER_TYPES) || (o.kind === 'integer-literal');
    if (integral (left) && integral (right)) { return `(${leftText} ${token} ${rightText})`; }
    if ((token === '>') || (token === '>=')) {
        const leftOk = plain (left) || isName (left, CSHARP_OPERATOR_NULLABLE_NUMERIC_TYPES);
        const bothNames = (left.kind === 'name') && (right.kind === 'name');
        const leftBase = (left.kind === 'name') ? left.type.replace ('?', '').replace ('long', 'Int64') : '';
        const rightBase = (right.kind === 'name') ? right.type.replace ('long', 'Int64') : '';
        const sameKind = !bothNames || (leftBase === rightBase) || ((leftBase !== 'double') && (rightBase !== 'double'));
        const intLeft = (leftBase === 'int') && !integral (right);
        if (leftOk && plain (right) && sameKind && !intLeft) { return `(${leftText} ${token} ${rightText})`; }
    }
    return undefined;
}
function csharpVarObjectElementLocal (region: CsharpRegion, name: string, line: number): { type: string, kind: string, value: string } | undefined {
    if (!/^[A-Za-z_]\w*$/.test (name) || (region.params[name] !== undefined) || region.declarations.some ((d) => d.name === name)) { return undefined; }
    const element = new RegExp ('^[ ]*var[ ]+' + name + '[ ]*=[ ]*(?:([A-Za-z_]\\w*)|\\(\\(IList<object>\\)[ ]*([A-Za-z_]\\w*)\\))\\[\\d+\\];[ ]*$');
    const binding = new RegExp ('[\\w>?\\]][ ]+' + name + '\\b(?![ ]*\\()|\\b(?:out|ref)[ ]+' + name + '\\b');
    let found = undefined;
    for (let k = region.start + 1; k < region.end; k++) {
        if (/^[ ]*(?:\*|\/\*)/.test (region.lines[k]) || !binding.test (region.lines[k])) continue;
        const m = element.exec (region.lines[k]);
        if ((m === null) || (found !== undefined)) return undefined;
        found = { line: k, list: m[1] ?? m[2], cast: m[1] === undefined };
    }
    if ((found === undefined) || (found.line >= line)) { return undefined; }
    const list = csharpHelperReceiverType (region, found.list, found.line, region.params);
    if (!found.cast && ((list === undefined) || (list.type !== 'IList<object>')) && !csharpVarListOfObjectCall (region, found.list, found.line)) { return undefined; }
    return { type: 'object', kind: 'local', value: '' };
}
function csharpVarListOfObjectCall (region: CsharpRegion, name: string, line: number): boolean {
    const call = new RegExp ('^[ ]*var[ ]+' + name + '[ ]*=[ ]*(?:await[ ]+)?this\\.([A-Za-z_]\\w*)\\(');
    const m = region.lines.slice (region.start + 1, line).map ((l) => call.exec (l)).find ((x) => x !== null);
    if (m === undefined) return false;
    const binds = region.lines.filter ((l, k) => (k > region.start) && (k < region.end) && new RegExp ('(?<![\\w.])' + name + '\\b[ ]*=[^=>]').test (l));
    if (binds.length !== 1) return false;
    const signature = new RegExp ('^[ ]{4}(?:public|private|protected|internal)\\b.*[ ]([\\w<>,.?]+)[ ]+' + m[1] + '\\(');
    const returns = region.lines.map ((l) => signature.exec (l)).filter ((s) => s !== null).map ((s) => s[1]);
    return (returns.length > 0) && returns.every ((t) => (t === 'Task<List<object>>') || (t === 'List<object>'));
}
function csharpStringConstantPattern (left, right, leftText: string, rightText: string): string | undefined {
    const pair = (name, nameText: string, literal, literalText: string) => {
        if ((name.kind === 'name') && (name.type === 'object') && (literal.kind === 'bool-literal')) return `(${nameText} is ${literalText})`;
        if ((name.kind !== 'name') || ![ 'object', 'string', 'string?' ].includes (name.type) || (literal.kind !== 'string-literal')) return undefined;
        const body = literalText.slice (1, -1);
        if (/[0-9\\]/.test (body) || /nan|inf|\u221e/i.test (body)) return undefined;
        return `(${nameText} is ${literalText})`;
    };
    return pair (left, leftText, right, rightText) ?? pair (right, rightText, left, leftText);
}
const CSHARP_ORDERBOOK_CACHE_RE = /^\([A-Za-z_]\w* as ccxt\.pro\.OrderBook\)\.cache$/;
export function retypeOrderBookCacheLocals (content: string): string {
    const decl = /^([ ]*)object ([A-Za-z_]\w*) = (\([A-Za-z_]\w* as ccxt\.pro\.OrderBook\)\.cache);[ ]*$/;
    if (!content.includes (' as ccxt.pro.OrderBook).cache;')) { return content; }
    const lines = content.split ('\n');
    const masked = lines.map (csharpHelperMaskLine);
    let changed = false;
    for (let i = 0; i < lines.length; i++) {
        const m = decl.exec (lines[i]);
        if (m === null) continue;
        const member = /^[ ]{4}(?:public|private|protected|internal)\b/;
        let start = i;
        while ((start > 0) && !member.test (masked[start])) start--;
        let end = i + 1;
        while ((end < lines.length) && !member.test (masked[end])) end++;
        const name = m[2];
        const write = new RegExp ('(?<![\\w.])' + name + '[ ]*(=[^=>]|\\+=|-=|\\?\\?=|\\+\\+|--)|\\b(ref|out)[ ]+' + name + '\\b|[A-Za-z_>\\]?][ ]+' + name + '[ ]*[=;]');
        if (masked.some ((l, k) => (k > start) && (k < end) && (k !== i) && write.test (l))) continue;
        lines[i] = `${m[1]}IList<object> ${name} = ${m[3]};`;
        changed = true;
    }
    return changed ? lines.join ('\n') : content;
}
const CSHARP_HELPER_LINE_RE = /getArrayLength|inOp|getValue|isEqual|isGreaterThan|isLessThan|isTrue/;
function csharpHelperOperatorEdits (original: string, masked: string, takeType, edits, objectNull: boolean) {
    csharpHelperCalls (original, masked, /(?<![A-Za-z0-9_.])(isEqual|isGreaterThan|isGreaterThanOrEqual|isLessThan|isLessThanOrEqual)\(/g, true, (start, end, leftMask, rightMask, rightText, leftText) => {
        if (edits.some ((e) => (e.start < end) && (start < e.end))) return;
        const left = csharpOperatorOperand (leftMask, leftText, takeType);
        const right = csharpOperatorOperand (rightMask, rightText, takeType);
        if ((left === undefined) || (right === undefined)) return;
        const helper = masked.substring (start).split (/\W/)[0];
        const text = csharpNativeOperatorText (helper, left, right, leftText, rightText, objectNull) ?? csharpNullableIntegerComparisonText (helper, left, right, leftText, rightText);
        if (text !== undefined) { edits.push ({ start, end, text }); }
    });
}
function csharpHelperCallEnd (line: string, open: number): number | undefined { const close = csharpMatchingClose (line, open); return (close === -1) ? undefined : close; }
function csharpHelperTopLevelComma (line: string, open: number, close: number): number | undefined {
    let depth = 0;
    for (let i = open + 1; i < close; i++) {
        const ch = line[i];
        if ((ch === '(') || (ch === '[') || (ch === '{')) depth++;
        if ((ch === ')') || (ch === ']') || (ch === '}')) depth--;
        if ((ch === ',') && (depth === 0)) return i;
    }
    return undefined;
}
function nativeDeclaredHelperCallsBase (content: string, objectNull: boolean): string {
    if (!CSHARP_HELPER_LINE_RE.test (content)) { return csharpNativeArithmetic (csharpDeclaredReceiverHelperCalls (content)); }
    const state = csharpGetPassCache (content, false);
    const lines = state.lines;
    const masked = state.masked;
    const regions = state.basic!;
    if (regions.length === 0) { return content; }
    let regIdx = 0;
    let changed = false;
    let stringKeys = Math.max (-1, ...Array.from (content.matchAll (/\binOpKey(\d+)\b/g), (m) => Number (m[1]))) + 1;
    const out = lines.map ((line, i) => {
        while (regIdx + 1 < regions.length && regions[regIdx + 1].start <= i) regIdx++;
        if (!CSHARP_HELPER_LINE_RE.test (line)) { return line; }
        const region = regions[regIdx];
        if ((i <= region.start) || (i >= region.end)) { return line; }
        const takeType = (name) => {
            const receiver = csharpHelperReceiverType (region, name, i, region.params) ?? csharpVarObjectElementLocal (region, name, i);
            if (receiver === undefined) { return undefined; }
            if (receiver.kind === 'local') { receiver.nonNull = csharpHelperLocalIsNonNull (region, name, i, receiver.value); }
            if (receiver.kind === 'param') {
                const bag = new RegExp ('^[ ]*' + name + '[ ]*\\?\\?=');
                let isBag = false;
                for (let k = region.start + 1; k < i; k++) { if (masked[k].includes ('??=') && bag.test (masked[k])) { isBag = true; break; } }
                receiver.paramsBag = isBag;
            }
            return receiver;
        };
        const takeIndexType = (keyMask) => {
            if (!/^[A-Za-z_]\w*$/.test (keyMask) || (region.params[keyMask] !== undefined)) return false;
            const bound = region.declarations.filter ((d) => d.name === keyMask);
            if (bound.some ((d) => d.type !== 'int')) return false;
            const typed = new RegExp ('([A-Za-z_][\\w<>?\\[\\]]*)[ ]+' + keyMask + '\\b(?=[ ]*(?:=[^=]|;|\\)|,|in\\b))', 'g');
            for (let k = region.start + 1; k < region.end; k++) { for (const m of masked[k].matchAll (typed)) { if (![ 'int', 'return', 'throw', 'else', 'case', 'await', 'new', 'in' ].includes (m[1])) return false; } }
            const header = new RegExp ('\\bfor[ ]*\\([ ]*int[ ]+' + keyMask + '[ ]*=');
            const loops = masked.some ((maskedLine, k) => (k > region.start) && (k <= i) && header.test (maskedLine));
            return loops || bound.some ((d) => d.line < i);
        };
        const keyType = (keyMask: string, scoped: boolean) => /^[A-Za-z_]\w*$/.test (keyMask)
            ? (csharpHelperReceiverType (region, keyMask, i, region.params) ?? (scoped ? csharpInOpScopedLocal (region, keyMask, i) : undefined))?.type : undefined;
        const takeKeyType = (keyMask, scoped = false) => keyMask.startsWith ('"') || (keyType (keyMask, scoped) === 'string');
        const takeNullableKeyType = (keyMask, scoped = false) => keyType (keyMask, scoped) === 'string?';
        const takeObjectKey = (keyMask) => keyType (keyMask, true) === 'object';
        const rewritten = csharpConstantEqualities (csharpHelperRewriteLine (line, masked[i], takeType, takeKeyType, takeIndexType, takeNullableKeyType, (name) => csharpInOpReceiverType (region, name, i) ?? csharpInOpScopedLocal (region, name, i), objectNull, takeObjectKey, () => `inOpKey${stringKeys++}`), line, (name) => takeType (name) ?? (takeIndexType (name) ? { type: 'int', kind: 'local', value: '' } : undefined), objectNull, content);
        if (rewritten === undefined) { return line; }
        changed = true;
        return rewritten;
    });
    return csharpNativeArithmetic (csharpDeclaredReceiverHelperCalls (changed ? out.join ('\n') : content));
}
const WS_CACHE_CLASSES = /^(?:ccxt\.pro\.)?ArrayCache(?:ByTimestamp|BySymbolById|BySymbolBySide|ByOutcomeById)?\??$/
const WS_CACHE_FIELDS = [ 'this.orders', 'this.myTrades', 'this.liquidations' ]
const WS_CACHE_METHOD_ARITY: { [method: string]: number } = { 'append': 1, 'getLimit': 2 }
const WS_CACHE_STATIC_TWIN: { [method: string]: string } = { 'append': 'appendTo', 'getLimit': 'getLimitOf' }
const CSHARP_MEMBER_START_RE = /^    (?:public|private|protected|internal)\b/
function csharpWsCacheReceiverDeclared (lines: string[], lineIndex: number, receiver: string): boolean {
    if (WS_CACHE_FIELDS.includes (receiver)) { return true }
    const declaration = new RegExp ('^\\s*([A-Za-z_][\\w.]*\\??)\\s+' + receiver + '\\s*(?:=|;)')
    const paramDeclaration = new RegExp ('[(,]\\s*(ccxt\\.pro\\.ArrayCache\\w*)\\s+' + receiver + '\\s*[,)]')
    for (let i = lineIndex; i >= 0; i--) {
        const m = declaration.exec (lines[i])
        if (m) { return WS_CACHE_CLASSES.test (m[1]) }
        if (CSHARP_MEMBER_START_RE.test (lines[i])) {
            const p = paramDeclaration.exec (lines[i])
            return p !== null && WS_CACHE_CLASSES.test (p[1])
        }
    }
    return false
}
export function nativeWsCacheCalls (content: string): string {
    const lines = content.split ('\n')
    const call = /callDynamically\(((?:this\.)?\w+), "(append|getLimit)", new object\[\] \{/g
    let changed = false
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        if (!line.includes ('callDynamically(')) { continue }
        let out = ''
        let cursor = 0
        call.lastIndex = 0
        let m
        while ((m = call.exec (line)) !== null) {
            const argsAt = m.index + m[0].length
            const argsEnd = csharpMatchingClose (line, argsAt - 1, '{', '}', '"\'')
            if (argsEnd < 0 || line[argsEnd + 1] !== ')') { continue }
            const args = line.slice (argsAt, argsEnd)
            if (csharpArgumentCount (args) !== WS_CACHE_METHOD_ARITY[m[2]]) { continue }
            const native = csharpWsCacheReceiverDeclared (lines, i, m[1]) ? m[1] + '.' + m[2] + '(' + args.trim () + ')' : 'ccxt.pro.BaseCache.' + WS_CACHE_STATIC_TWIN[m[2]] + '(' + m[1] + ', ' + args.trim () + ')'
            out += line.slice (cursor, m.index) + native
            cursor = argsEnd + 2
            call.lastIndex = cursor
        }
        if (cursor > 0) {
            lines[i] = out + line.slice (cursor)
            changed = true
        }
    }
    return changed ? lines.join ('\n') : content
}
const OHLCV_DICT_TYPE = 'Dictionary<string, Dictionary<string, List<OHLCV>>>';
const TYPED_CORES: Record<string, string> = {
    'cancelAllContractOrders': 'List<Order>',
    'cancelAllOrders': 'List<Order>',
    'cancelAllOrdersAfter': 'Dictionary<string, object>',
    'cancelAllOrdersWs': 'List<Order>',
    'cancelAllSpotOrders': 'List<Order>',
    'cancelAllUtaOrders': 'List<Order>',
    'cancelContractOrder': 'Order',
    'cancelOrder': 'Order',
    'cancelOrderWithClientOrderId': 'Order',
    'cancelOrderWs': 'Order',
    'cancelOrders': 'List<Order>',
    'cancelOrdersForSymbols': 'List<Order>',
    'cancelOrdersWithClientOrderIds': 'List<Order>',
    'cancelOrdersWs': 'List<Order>',
    'cancelSpotOrder': 'Order',
    'cancelTwapOrder': 'Order',
    'cancelUnifiedOrder': 'Order',
    'cancelUtaOrder': 'Order',
    'cancelUtaOrders': 'List<Order>',
    'closeAllPositions': 'List<Position>',
    'closePosition': 'Order',
    'createAmmOrder': 'PredictionOrder',
    'createApiKey': 'Dictionary<string, object>',
    'createContractOrder': 'Order',
    'createContractOrders': 'List<Order>',
    'createConvertTrade': 'Conversion',
    'createDepositAddress': 'DepositAddress',
    'createExtendedOrderRequest': 'Dictionary<string, object>',
    'createGiftCode': 'Dictionary<string, object>',
    'createLimitBuyOrder': 'Order',
    'createLimitBuyOrderWs': 'Order',
    'createLimitOrder': 'Order',
    'createLimitOrderWs': 'Order',
    'createLimitSellOrder': 'Order',
    'createLimitSellOrderWs': 'Order',
    'createMarketBuyOrder': 'Order',
    'createMarketBuyOrderWithCost': 'Order',
    'createMarketBuyOrderWs': 'Order',
    'createMarketOrder': 'Order',
    'createMarketOrderWithCost': 'Order',
    'createMarketOrderWithCostWs': 'Order',
    'createMarketOrderWs': 'Order',
    'createMarketSellOrder': 'Order',
    'createMarketSellOrderWithCost': 'Order',
    'createMarketSellOrderWs': 'Order',
    'createOrder': 'Order',
    'createOrderWithTakeProfitAndStopLoss': 'Order',
    'createOrderWithTakeProfitAndStopLossWs': 'Order',
    'createOrderWs': 'Order',
    'createOrderbookOrder': 'PredictionOrder',
    'createOrDeriveApiKey': 'Dictionary<string, object>',
    'createOrders': 'List<Order>',
    'createOrdersWs': 'List<Order>',
    'createPostOnlyOrder': 'Order',
    'createPostOnlyOrderWs': 'Order',
    'createReduceOnlyOrder': 'Order',
    'createReduceOnlyOrderWs': 'Order',
    'createSubAccount': 'Dictionary<string, object>',
    'createSpotOrder': 'Order',
    'createSpotOrders': 'List<Order>',
    'createStopLimitOrder': 'Order',
    'createStopLimitOrderWs': 'Order',
    'createStopLossOrder': 'Order',
    'createStopLossOrderWs': 'Order',
    'createStopMarketOrder': 'Order',
    'createStopMarketOrderWs': 'Order',
    'createStopOrder': 'Order',
    'createStopOrderWs': 'Order',
    'createSwapOrder': 'Order',
    'createTakeProfitOrder': 'Order',
    'createTakeProfitOrderWs': 'Order',
    'createTrailingAmountOrder': 'Order',
    'createTrailingAmountOrderWs': 'Order',
    'createTrailingPercentOrder': 'Order',
    'createTrailingPercentOrderWs': 'Order',
    'createTriggerOrder': 'Order',
    'createTriggerOrderWs': 'Order',
    'createTwapOrder': 'Order',
    'createUtaOrder': 'Order',
    'createUtaOrders': 'List<Order>',
    'createVault': 'Dictionary<string, object>',
    'editContractOrder': 'Order',
    'editLimitBuyOrder': 'Order',
    'editLimitOrder': 'Order',
    'editLimitSellOrder': 'Order',
    'editOrder': 'Order',
    'editOrderWithClientOrderId': 'Order',
    'editOrderWs': 'Order',
    'editOrders': 'List<Order>',
    'editSpotOrder': 'Order',
    'fetchADLRank': 'ADL',
    'fetchAccount': 'Account',
    'fetchAccountIdByType': 'string',
    'fetchAccountPositions': 'List<Position>',
    'fetchAccounts': 'List<Account>',
    'fetchAccountSettings': 'Dictionary<string, object>',
    'fetchAccountsV2': 'List<Account>',
    'fetchAccountsV3': 'List<Account>',
    'fetchAllGreeks': 'AllGreeks',
    'fetchAmmOrders': 'List<PredictionOrder>',
    'fetchApiKey': 'Dictionary<string, object>',
    'fetchApiKeys': 'Dictionary<string, object>',
    'fetchBalance': 'Balances',
    'fetchBalanceWs': 'Balances',
    'fetchBidsAsks': 'Tickers',
    'fetchBorrowRate': 'Dictionary<string, object>',
    'fetchBorrowRateHistories': 'Dictionary<string, IList<object>>',
    'fetchBorrowRateHistory': 'List<Dictionary<string, object>>',
    'fetchBuilderApprovals': 'List<Dictionary<string, object>>',
    'fetchContractBalance': 'Balances',
    'fetchContractTickers': 'Tickers',
    'fetchCrossBorrowRates': 'CrossBorrowRates',
    'fetchCurrenciesFromCache': 'Dictionary<string, object>',
    'fetchCurrenciesFromWeb': 'Currencies',
    'fetchCurrency': 'Dictionary<string, object>',
    'fetchCurrencyById': 'Dictionary<string, object>',
    'fetchDepositMethodId': 'Dictionary<string, object>',
    'fetchDepositMethodIds': 'List<Dictionary<string, object>>',
    'fetchDepositWithdrawFees': 'DepositWithdrawFees',
    'fetchDydxAccount': 'Dictionary<string, object>',
    'fetchFundingIntervals': 'FundingRates',
    'fetchFundingLimits': 'Dictionary<string, object>',
    'fetchFundingRates': 'FundingRates',
    'fetchIsolatedBorrowRates': 'IsolatedBorrowRates',
    'fetchLatestBlockHeight': 'Int64',
    'fetchLeverages': 'Leverages',
    'fetchMarginModes': 'MarginModes',
    'fetchMarkPrices': 'Tickers',
    'fetchMarketsByTypeAndSubType': 'List<MarketInterface>',
    'fetchMarketsFromAPI': 'List<MarketInterface>',
    'fetchMarketsFromWeb': 'List<MarketInterface>',
    'fetchMarketsFromCache': 'List<Dictionary<string, object>>',
    'fetchDepositMethods': 'List<Dictionary<string, object>>',
    'fetchAccountHelper': 'Dictionary<string, object>',
    'fetchMarketsV1': 'List<MarketInterface>',
    'fetchMyDustTrades': 'List<Trade>',
    'fetchNetworkDepositAddress': 'Dictionary<string, object>',
    'fetchOpenInterests': 'OpenInterests',
    'fetchOrderBooks': 'OrderBooks',
    'fetchOutcome': 'Dictionary<string, object>',
    'fetchPaymentMethods': 'List<Dictionary<string, object>>',
    'fetchPortfolioDetails': 'List<Dictionary<string, object>>',
    'fetchPrivateDepositWithdrawFees': 'Dictionary<string, object>',
    'fetchPrivateTradingFee': 'Dictionary<string, object>',
    'fetchPrivateTransactionFees': 'Dictionary<string, object>',
    'fetchPublicDepositWithdrawFees': 'Dictionary<string, object>',
    'fetchPublicTradingFee': 'Dictionary<string, object>',
    'fetchPublicTransactionFees': 'Dictionary<string, object>',
    'fetchSpotTickers': 'Tickers',
    'fetchSwapAndFutureMarkets': 'List<MarketInterface>',
    'fetchTickers': 'Tickers',
    'fetchTickersV2': 'Tickers',
    'fetchTickersV3': 'Tickers',
    'fetchTickersWs': 'Tickers',
    'fetchBorrowInterest': 'List<BorrowInterest>',
    'fetchCanceledAndClosedOrders': 'List<Order>',
    'fetchCanceledOrders': 'List<Order>',
    'fetchClosedContractOrders': 'List<Order>',
    'fetchClosedOrder': 'Order',
    'fetchClosedOrders': 'List<Order>',
    'fetchClosedOrdersWs': 'List<Order>',
    'fetchClosedSpotOrders': 'List<Order>',
    'fetchContractDepositAddress': 'DepositAddress',
    'fetchContractDeposits': 'List<Transaction>',
    'fetchContractMarkets': 'List<MarketInterface>',
    'fetchContractOHLCV': 'List<OHLCV>',
    'fetchContractOrder': 'Order',
    'fetchContractOrders': 'List<Order>',
    'fetchContractOrdersByStatus': 'List<Order>',
    'fetchContractWithdrawals': 'List<Transaction>',
    'fetchConvertCurrencies': 'Currencies',
    'fetchConvertQuote': 'Conversion',
    'fetchConvertTrade': 'Conversion',
    'fetchConvertTradeHistory': 'List<Conversion>',
    'fetchCrossBorrowRate': 'CrossBorrowRate',
    'fetchDefaultMarkets': 'List<MarketInterface>',
    'fetchDeposit': 'Transaction',
    'fetchDepositAddress': 'DepositAddress',
    'fetchDepositAddressesByNetwork': 'DepositAddresses',
    'fetchDepositAddressDefault': 'DepositAddress',
    'fetchDepositAddressSupplement': 'DepositAddress',
    'fetchDepositAddresses': 'List<DepositAddress>',
    'fetchDepositWithdrawFee': 'DepositWithdrawFee',
    'fetchDeposits': 'List<Transaction>',
    'fetchDepositsOrWithdrawalsHelper': 'List<Transaction>',
    'fetchDepositsWithdrawals': 'List<Transaction>',
    'fetchDepositsWs': 'List<Transaction>',
    'fetchDerivativesMarketLeverageTiers': 'List<LeverageTier>',
    'fetchDerivativesOpenInterestHistory': 'List<OpenInterest>',
    'fetchExtendedAccount': 'Dictionary<string, object>',
    'fetchFreeBalance': 'Balance',
    'fetchFundingHistory': 'List<FundingHistory>',
    'fetchFundingInterval': 'FundingRate',
    'fetchFundingRate': 'FundingRate',
    'fetchFundingRateHistory': 'List<FundingRateHistory>',
    'fetchFutureMarkets': 'List<MarketInterface>',
    'fetchGreeks': 'Greeks',
    'fetchHip3Markets': 'List<MarketInterface>',
    'fetchIndexOHLCV': 'List<OHLCV>',
    'fetchInverseSwapMarkets': 'List<MarketInterface>',
    'fetchIsolatedBorrowRate': 'IsolatedBorrowRate',
    'fetchLastPrices': 'LastPrices',
    'fetchLedger': 'List<LedgerEntry>',
    'fetchLedgerByEntries': 'List<LedgerEntry>',
    'fetchLedgerEntriesByIds': 'List<LedgerEntry>',
    'fetchLedgerEntry': 'LedgerEntry',
    'fetchLeverage': 'Leverage',
    'fetchLeverageTiers': 'LeverageTiers',
    'fetchLiquidations': 'List<Liquidation>',
    'fetchLongShortRatio': 'LongShortRatio',
    'fetchLongShortRatioHistory': 'List<LongShortRatio>',
    'fetchMarginAdjustmentHistory': 'List<MarginModification>',
    'fetchMarginMode': 'MarginMode',
    'fetchMarket': 'MarketInterface',
    'fetchMarketById': 'MarketInterface',
    'fetchMarkOHLCV': 'List<OHLCV>',
    'fetchMarkPrice': 'Ticker',
    'fetchMarketLeverageTiers': 'List<LeverageTier>',
    'fetchMarkets': 'List<MarketInterface>',
    'fetchMarketsByType': 'List<MarketInterface>',
    'fetchMarketsV2': 'List<MarketInterface>',
    'fetchMarketsV3': 'List<MarketInterface>',
    'fetchMarketsWs': 'List<MarketInterface>',
    'fetchMyBuys': 'List<Trade>',
    'fetchMyContractTrades': 'List<Trade>',
    'fetchMyLiquidations': 'List<Liquidation>',
    'fetchMySells': 'List<Trade>',
    'fetchMySpotTrades': 'List<Trade>',
    'fetchMyTrades': 'List<Trade>',
    'fetchMyTradesWs': 'List<Trade>',
    'fetchMyUtaTrades': 'List<Trade>',
    'fetchMySettlementHistory': 'List<Dictionary<string, object>>',
    'fetchOHLCV': 'List<OHLCV>',
    'fetchOHLCVWs': 'List<OHLCV>',
    'fetchL2OrderBook': 'OrderBook',
    'fetchL3OrderBook': 'OrderBookL3',
    'fetchNonce': 'Int64',
    'fetchOpenInterest': 'OpenInterest',
    'fetchOpenInterestHistory': 'List<OpenInterest>',
    'fetchOpenOrder': 'Order',
    'fetchOpenOrders': 'List<Order>',
    'fetchOpenOrdersV1': 'List<Order>',
    'fetchOpenOrdersV2': 'List<Order>',
    'fetchOpenOrdersWs': 'List<Order>',
    'fetchOpenSpotOrders': 'List<Order>',
    'fetchOpenSwapOrders': 'List<Order>',
    'fetchOption': 'Option',
    'fetchOptionChain': 'OptionChain',
    'fetchOptionMarkets': 'List<MarketInterface>',
    'fetchOptionUnderlyings': 'List<string>',
    'fetchOptionOHLCV': 'List<OHLCV>',
    'fetchOptionPositions': 'List<Position>',
    'fetchOrder': 'Order',
    'fetchOrderBook': 'OrderBook',
    'fetchOrderBookWs': 'OrderBook',
    'fetchOrderStatus': 'string',
    'fetchOrderClassic': 'Order',
    'fetchOrderDefault': 'Order',
    'fetchOrderSupplement': 'Order',
    'fetchOrderTrades': 'List<Trade>',
    'fetchOrderWithClientOrderId': 'Order',
    'fetchOrderWs': 'Order',
    'fetchOrders': 'List<Order>',
    'fetchOrdersByIds': 'List<Order>',
    'fetchOrdersByState': 'List<Order>',
    'fetchOrdersByStates': 'List<Order>',
    'fetchOrdersByStatus': 'List<Order>',
    'fetchOrdersByStatusWs': 'List<Order>',
    'fetchOrdersByType': 'List<Order>',
    'fetchOrdersClassic': 'List<Order>',
    'fetchOrdersWithMethod': 'List<Order>',
    'fetchOrdersWs': 'List<Order>',
    'fetchOutcomes': 'Dictionary<string, object>',
    'fetchPartialBalance': 'Balance',
    'fetchPortfolios': 'List<Account>',
    'fetchPosition': 'Position',
    'fetchPositionADLRank': 'ADL',
    'fetchPositionHistory': 'List<Position>',
    'fetchPositionMode': 'PositionModeInfo',
    'fetchPositionWs': 'List<Position>',
    'fetchPositions': 'List<Position>',
    'fetchPositionsADLRank': 'List<ADL>',
    'fetchPositionsForSymbol': 'List<Position>',
    'fetchPositionsForSymbolWs': 'List<Position>',
    'fetchPositionsHistory': 'List<Position>',
    'fetchPositionsRisk': 'List<Position>',
    'fetchPositionsWs': 'List<Position>',
    'fetchPremiumIndexOHLCV': 'List<OHLCV>',
    'fetchRestOrderBookSafe': 'OrderBook',
    'fetchSettlementHistory': 'List<Dictionary<string, object>>',
    'fetchSettlements': 'List<PredictionSettlement>',
    'fetchSpotMarkets': 'List<MarketInterface>',
    'fetchSpotOHLCV': 'List<OHLCV>',
    'fetchSpotOrder': 'Order',
    'fetchSpotOrderTrades': 'List<Trade>',
    'fetchSpotOrders': 'List<Order>',
    'fetchSpotOrdersByStates': 'List<Order>',
    'fetchSpotOrdersByStatus': 'List<Order>',
    'fetchStatus': 'Status',
    'fetchSwapMarkets': 'List<MarketInterface>',
    'fetchTicker': 'Ticker',
    'fetchTicker2': 'Ticker',
    'fetchTickerV1': 'Ticker',
    'fetchTickerV1AndV2': 'Ticker',
    'fetchTickerV2': 'Ticker',
    'fetchTickerV3': 'Ticker',
    'fetchTickerWs': 'Ticker',
    'fetchTime': 'Int64',
    'fetchTotalBalance': 'Balance',
    'fetchTrades': 'List<Trade>',
    'fetchTradesWs': 'List<Trade>',
    'fetchTradingFee': 'TradingFeeInterface',
    'fetchTradingFees': 'TradingFees',
    'fetchPrivateTradingFees': 'TradingFees',
    'fetchPublicTradingFees': 'TradingFees',
    'fetchQuote': 'Dictionary<string, object>',
    'fetchRawEventByTicker': 'Dictionary<string, object>',
    'fetchRawMarketById': 'Dictionary<string, object>',
    'fetchRawQuestionById': 'Dictionary<string, object>',
    'fetchRawTopicDetail': 'Dictionary<string, object>',
    'fetchTradeQuote': 'Dictionary<string, object>',
    'fetchTradingFeesWs': 'TradingFees',
    'fetchTradingLimits': 'Dictionary<string, object>',
    'fetchTradingLimitsById': 'Dictionary<string, object>',
    'fetchTransactionFee': 'Dictionary<string, object>',
    'fetchTransactionFees': 'Dictionary<string, object>',
    'fetchTransactions': 'List<Transaction>',
    'fetchTransactionsByType': 'List<Transaction>',
    'fetchTransactionsWithMethod': 'List<Transaction>',
    'fetchTransfer': 'TransferEntry',
    'fetchTransfers': 'List<TransferEntry>',
    'fetchUSDTMarkets': 'List<MarketInterface>',
    'fetchUnderlyingAssets': 'List<string>',
    'fetchUTAMarkets': 'List<MarketInterface>',
    'fetchUtaMarkets': 'List<MarketInterface>',
    'fetchUTAOHLCV': 'List<OHLCV>',
    'fetchUnifiedOrder': 'Order',
    'fetchUsedBalance': 'Balance',
    'fetchUtaBalance': 'Balances',
    'fetchUtaCanceledAndClosedOrders': 'List<Order>',
    'fetchUtaOrder': 'Order',
    'fetchUtaOrdersByStatus': 'List<Order>',
    'fetchVolatilityHistory': 'List<Dictionary<string, object>>',
    'fetchWallet': 'Dictionary<string, object>',
    'fetchWithdrawAddresses': 'List<DepositAddress>',
    'fetchWithdrawal': 'Transaction',
    'fetchWithdrawals': 'List<Transaction>',
    'fetchWithdrawalsWs': 'List<Transaction>',
    'fetchWithdrawalWhitelist': 'List<Dictionary<string, object>>',
    'setLeverage': 'Dictionary<string, object>',
    'setMargin': 'MarginModification',
    'setMarginMode': 'Dictionary<string, object>',
    'setPositionMode': 'Dictionary<string, object>',
    'transfer': 'TransferEntry',
    'transferBetweenMainAndSubAccount': 'TransferEntry',
    'transferBetweenSubAccounts': 'TransferEntry',
    'transferClassic': 'TransferEntry',
    'transferIn': 'TransferEntry',
    'transferOut': 'TransferEntry',
    'transferUta': 'TransferEntry',
    'watchBalance': 'Balances',
    'watchBidsAsks': 'Tickers',
    'watchFundingRate': 'FundingRate',
    'watchFundingRatesForSymbols': 'FundingRates',
    'watchLiquidations': 'List<Liquidation>',
    'watchLiquidationsForSymbols': 'List<Liquidation>',
    'watchMarkPrice': 'Ticker',
    'watchMyLiquidations': 'List<Liquidation>',
    'watchMyLiquidationsForSymbols': 'List<Liquidation>',
    'watchMyTrades': 'List<Trade>',
    'watchMyTradesForSymbols': 'List<Trade>',
    'watchOHLCV': 'List<OHLCV>',
    'watchOHLCVForSymbols': OHLCV_DICT_TYPE,
    'watchOrders': 'List<Order>',
    'watchOrdersForSymbols': 'List<Order>',
    'watchPosition': 'Position',
    'watchPositionForSymbols': 'List<Position>',
    'watchPositions': 'List<Position>',
    'watchTicker': 'Ticker',
    'watchTrades': 'List<Trade>',
    'watchTradesForSymbols': 'List<Trade>',
    'watchUtaTickers': 'Tickers',
    'withdraw': 'Transaction',
    'withdrawWs': 'Transaction',
    'watchTickers': 'Tickers',
    'watchMarkPrices': 'Tickers',
    'watchFundingRates': 'FundingRates',
};
const SNAPSHOT_CORES: Record<string, { type: string; helper: string; predictionType?: string; predictionHelper?: string }> = {
    'watchOrderBook': { 'type': 'ccxt.pro.IOrderBook', 'helper': 'ccxt.BaseExchange.ToOrderBookSnapshot', 'predictionType': 'ccxt.PredictionOrderBook', 'predictionHelper': 'ccxt.BaseExchange.ToPredictionOrderBookSnapshot', },
    'watchOrderBookForSymbols': { 'type': 'ccxt.pro.IOrderBook', 'helper': 'ccxt.BaseExchange.ToOrderBookSnapshot', },
};
const REVERSIBLE_FAMILIES: string[] = [
    'Account', 'Balances', 'Currencies', 'DepositAddresses', 'FundingRateHistory', 'FundingRates',
    'LeverageTiers', 'MarginModes', 'MarginModification', 'MarketInterface', 'OpenInterests',
    'Order', 'OrderBook', 'Position', 'PredictionEvent', 'PredictionOrder', 'PredictionPosition',
    'Ticker', 'Tickers', 'Trade', 'TradingFees', 'Transaction',
];
const PREDICTION_TYPED_CORES: Record<string, string> = {
    'cancelAllOrders': 'List<PredictionOrder>',
    'cancelOrder': 'PredictionOrder',
    'cancelOrders': 'List<PredictionOrder>',
    'createMarketBuyOrderWithCost': 'PredictionOrder',
    'createMarketOrderWithCost': 'PredictionOrder',
    'createMarketSellOrderWithCost': 'PredictionOrder',
    'createOrder': 'PredictionOrder',
    'createOrders': 'List<PredictionOrder>',
    'editOrder': 'PredictionOrder',
    'fetchAccounts': 'List<Account>',
    'fetchCanceledOrders': 'List<PredictionOrder>',
    'fetchClosedOrders': 'List<PredictionOrder>',
    'fetchEvent': 'PredictionEvent',
    'fetchEvents': 'List<PredictionEvent>',
    'fetchEventsByQuery': 'List<Dictionary<string, object>>',
    'fetchRawActiveMarkets': 'List<Dictionary<string, object>>',
    'fetchRawEventsBySearch': 'List<Dictionary<string, object>>',
    'fetchRawEventsList': 'List<Dictionary<string, object>>',
    'fetchRawMarketsBySearch': 'List<Dictionary<string, object>>',
    'fetchRawMarketsByTags': 'List<Dictionary<string, object>>',
    'fetchRawMarketsList': 'List<Dictionary<string, object>>',
    'fetchRawQuestionsBySearch': 'List<Dictionary<string, object>>',
    'fetchRawQuestionsList': 'List<Dictionary<string, object>>',
    'fetchRawTopics': 'List<Dictionary<string, object>>',
    'fetchSeriesEvents': 'List<Dictionary<string, object>>',
    'fetchMyTrades': 'List<PredictionTrade>',
    'fetchOpenInterest': 'PredictionOpenInterest',
    'fetchOpenOrders': 'List<PredictionOrder>',
    'fetchOrder': 'PredictionOrder',
    'fetchOrderTrades': 'List<PredictionTrade>',
    'fetchOrders': 'List<PredictionOrder>',
    'fetchOrdersByIds': 'List<PredictionOrder>',
    'fetchOrderBook': 'PredictionOrderBook',
    'fetchPosition': 'PredictionPosition',
    'fetchPositions': 'List<PredictionPosition>',
    'fetchTicker': 'PredictionTicker',
    'fetchTickers': 'PredictionTickers',
    'watchTickers': 'PredictionTickers',
    'fetchTrades': 'List<PredictionTrade>',
    'fetchTradingFee': 'PredictionTradingFee',
};
const VENUE_TYPED_CORES: Record<string, Record<string, string>> = {
    'alpaca': { 'fetchTransactionsHelper': 'List<Transaction>' },
    'hitbtc': { 'fetchTransactionsHelper': 'List<Transaction>' },
    'dydx': { 'fetchTransactionsHelper': 'List<Dictionary<string, object>>' },
    'poloniex': { 'fetchTransactionsHelper': 'Dictionary<string, object>' },
    'htx': { 'createSpotOrderRequest': 'Dictionary<string, object>' },
    'nado': { 'cancelAllOrdersRequest': 'Dictionary<string, object>', 'cancelOrdersRequest': 'Dictionary<string, object>', 'createOrderRequest': 'Dictionary<string, object>', 'editOrderRequest': 'Dictionary<string, object>', },
};
// --- venue rows: options-cache readers return the cached safeDict row itself ---
VENUE_TYPED_CORES['extended'] = { 'fetchExtendedAccount': 'IDictionary<string, object>' };
VENUE_TYPED_CORES['dydx']['fetchDydxAccount'] = 'IDictionary<string, object>';
VENUE_TYPED_CORES['coinbase'] = { 'fetchCurrenciesFromCache': 'IDictionary<string, object>' };
VENUE_TYPED_CORES['binance'] = { 'fetchWallet': 'IDictionary<string, object>' };
PREDICTION_TYPED_CORES['fetchOutcome'] = 'IDictionary<string, object>';
VENUE_TYPED_CORES['myriad'] = { 'fetchRawQuestionById': 'IDictionary<string, object>' };
TYPED_CORES['setLeverage'] = 'IDictionary<string, object>';
TYPED_CORES['setMarginMode'] = 'IDictionary<string, object>';
PREDICTION_TYPED_CORES['completeRawTopics'] = 'List<Dictionary<string, object>>';
const SYNC_TYPED_CORES: Record<string, string> = {
    'safeMarketStructure': 'Dictionary<string, object>',
    'safeCurrencyStructure': 'Dictionary<string, object>',
    'safeMarket': 'Dictionary<string, object>',
    'safeCurrency': 'Dictionary<string, object>',
    'market': 'Dictionary<string, object>',
    'currency': 'Dictionary<string, object>',
    'parseMarket': 'Dictionary<string, object>',
    'parseCurrency': 'Dictionary<string, object>',
    'createExpiredOptionMarket': 'Dictionary<string, object>',
    'parseLeverageTiers': 'Dictionary<string, object>',
};
const CORE_DICT_ARGS: Record<string, number[]> = {
    'assignDefaultDepositWithdrawFees': [ 1 ], 'convertDerivativesId': [ 0 ], 'createTransferSettlementData': [ 1 ], 'createWithdrawalSettlementData': [ 2 ], 'getDedicatedNetworkId': [ 0 ],
    'getSupportedMapping': [ 1 ], 'parseAccountPosition': [ 0 ], 'parseAccountPositions': [ 0 ], 'parseBorrowRate': [ 1 ], 'parseCustomBalance': [ 0 ], 'parseDepositAddress': [ 1 ],
    'parseDepositAddressSpecial': [ 0 ], 'parseDepositWithdrawFee': [ 1 ], 'parseMarginLoan': [ 1 ], 'parseOption': [ 1 ], 'parsePortfolioDetails': [ 0 ], 'parseTradeQuote': [ 0 ],
    'parseTradingViewOHLCV': [ 0 ], 'parseTransactionFee': [ 1 ], 'parseWeiOrderBook': [ 0 ], 'safeCurrencyStructure': [ 0 ], 'parseLongShortRatio': [ 0 ],
};
const CORE_IDICT_ARGS: Record<string, number[]> = {
    'getOrderAmount': [ 0 ], 'internalFetchTransfers': [ 1 ], 'mergeBalanceAccount': [ 0 ], 'parseCancelOrders': [ 0 ], 'parseFundingRateWs': [ 0 ], 'parseLedgerEntry': [ 0 ], 'parseOutcomeMarket': [ 0 ],
    'parsePosition': [ 0 ], 'parsePredictionOpenInterest': [ 0 ], 'parseTransaction': [ 0 ], 'parseTransfer': [ 1 ], 'parseTransfers': [ 1 ], 'parseWsFundingRate': [ 0 ], 'parseWsUtaOrder': [ 0 ],
    'parseWsUtaPosition': [ 0 ], 'parseWsUtaTicker': [ 0 ], 'parseWsUtaTrade': [ 0 ], 'removeKeysFromDict': [ 0 ], 'invertFlatStringDictionary': [ 0 ], 'addKeyInArrayItems': [ 0 ],
};
const COLLECTION_RETURN_METHODS: string[] = [
    'filterByKey', 'filterBySymbol', 'filterByLimit', 'filterBySinceLimit', 'filterByValueSinceLimit', 'filterBySymbolSinceLimit', 'filterByCurrencySinceLimit', 'filterBySymbolsSinceLimit',
    'filterByOutcomeSinceLimit', 'parseTrades', 'parseTradesHelper', 'parseOrders', 'parseOHLCV', 'parseOHLCVs', 'parseTransactions', 'parseLedger', 'parseLiquidations', 'marketIds', 'currencyIds',
    'marketCodes', 'marketSymbols', 'marketsForSymbols', 'parseMarkets', 'sortCursorPaginatedResult',
];
const COLLECTION_RETURN_DICT_METHODS: string[] = [ 'parseCurrencies', ];
const VENUE_STRING_ARGS: Record<string, Record<string, number[]>> = {
    'BaseExchange': { 'CancelAllContractOrders': [ 0 ], 'CancelAllSpotOrders': [ 0 ], 'FetchFundingHistory': [ 0 ], 'FetchMyLiquidations': [ 0 ], 'borrowIsolatedMargin': [ 0 ], 'calculateFee': [ 0, 1, 2 ], 'calculateRateLimiterCost': [ 2 ], 'createOHLCVObject': [ 0 ], 'repayIsolatedMargin': [ 0 ], 'repayMargin': [ 2 ], 'unWatchFundingRate': [ 0 ], 'unWatchMarkPrice': [ 0 ], 'unWatchMyTrades': [ 0 ], 'unWatchOrders': [ 0 ], 'unWatchTrades': [ 0 ] },
    'alpaca': { 'FetchTransactionsHelper': [ 0, 1 ], 'parseOrderStatus': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransactionType': [ 0 ] },
    'apex': { 'FetchFundingHistory': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTimeInForce': [ 0 ] },
    'aster': { 'FetchFundingHistory': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'isInverse': [ 0 ], 'isLinear': [ 0 ], 'modifyMarginHelper': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'backpack': { 'FetchFundingHistory': [ 0 ], 'createOrderRequest': [ 0, 1 ], 'parseMarketType': [ 0 ], 'parseOrderSide': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'bigone': { 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ], 'parseType': [ 0 ] },
    'binance': { 'FetchFundingHistory': [ 0 ], 'FetchMyDustTrades': [ 0 ], 'FetchMyLiquidations': [ 0 ], 'FetchMySettlementHistory': [ 0 ], 'FetchSettlementHistory': [ 0 ], 'borrowIsolatedMargin': [ 0 ], 'createOrderRequest': [ 1, 2 ], 'editContractOrderRequest': [ 0, 2, 3 ], 'editSpotOrderRequest': [ 0, 2, 3 ], 'modifyMarginHelper': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderTypeByMarket': [ 0 ], 'parseTransactionStatusByType': [ 0 ], 'parseTransferStatus': [ 0 ], 'repayIsolatedMargin': [ 0 ], 'verifyGiftCode': [ 0 ] },
    'bingx': { 'FetchFundingHistory': [ 0 ], 'FetchMyLiquidations': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'bit2c': { 'isFiat': [ 0 ] },
    'bitbank': { 'parseOrderStatus': [ 0 ] },
    'bitbns': { 'parseTransactionStatusByType': [ 0, 1 ] },
    'bitfinex': { 'convertDerivativesId': [ 1 ], 'createOrderRequest': [ 0, 1, 2 ], 'isFiat': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'bitflyer': { 'parseDepositStatus': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseWithdrawalStatus': [ 0 ] },
    'bitget': { 'FetchFundingHistory': [ 0 ], 'FetchMyLiquidations': [ 0 ], 'FetchUtaCanceledAndClosedOrders': [ 0 ], 'borrowIsolatedMargin': [ 0 ], 'createOrderRequest': [ 1, 2 ], 'createUtaOrderRequest': [ 1, 2 ], 'modifyMarginHelper': [ 0, 2 ], 'parseLedgerType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransactionType': [ 0 ], 'parseTransferStatus': [ 0 ], 'repayIsolatedMargin': [ 0 ] },
    'bithumb': { 'createOrderRequest': [ 0, 1, 2 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatusByType': [ 0, 1 ] },
    'bitopro': { 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'bitrue': { 'parseOrderStatus': [ 0 ], 'parseTransactionStatusByType': [ 0, 1 ] },
    'bitso': { 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'bitstamp': { 'getCurrencyName': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'bitteam': { 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransactionType': [ 0 ] },
    'bittrade': { 'FetchOpenOrdersV1': [ 0 ], 'FetchOpenOrdersV2': [ 0 ], 'FetchTradingLimitsById': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTradingLimits': [ 1 ], 'parseTransactionStatus': [ 0 ] },
    'bitvavo': { 'cancelOrderRequest': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'editOrderRequest': [ 0, 2, 3 ], 'fetchOHLCVRequest': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'blofin': { 'createOrderRequest': [ 0, 1, 2 ], 'createTpslOrderRequest': [ 0, 1, 2 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionDepositStatus': [ 0 ], 'parseTransactionWithdrawalStatus': [ 0 ] },
    'btcbox': { 'FetchOrdersByType': [ 0, 1 ], 'parseOrderStatus': [ 0 ] },
    'btcmarkets': { 'calculateFee': [ 0, 1, 2 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransactionType': [ 0 ] },
    'btcturk': { 'parseOrderStatus': [ 0 ] },
    'btse': { 'CreateContractOrder': [ 0, 1, 2 ], 'CreateSpotOrder': [ 0, 1, 2 ], 'parseLedgerEntryDirection': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseMarginModeType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parsePositionSide': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransactionType': [ 0 ] },
    'bullish': { 'parseMarketType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parsePositionSide': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransactionType': [ 0 ] },
    'bybit': { 'FetchDerivativesOpenInterestHistory': [ 0 ], 'FetchFundingHistory': [ 0 ], 'FetchMyLiquidations': [ 0 ], 'FetchMySettlementHistory': [ 0 ], 'FetchOrderClassic': [ 0 ], 'FetchSettlementHistory': [ 0 ], 'cancelOrderRequest': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'editOrderRequest': [ 0, 2, 3 ], 'parseLedgerEntryType': [ 0 ], 'parseMarginModeType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'cex': { 'FetchOrdersByStatus': [ 0, 1 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'coinbase': { 'FetchDepositMethodId': [ 0 ], 'FetchOrdersByStatus': [ 0, 1 ], 'deposit': [ 2 ], 'findAccountId': [ 0 ], 'parseLedgerEntryStatus': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'coinbaseexchange': { 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ] },
    'coinbaseinternational': { 'FetchFundingHistory': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ] },
    'coincheck': { 'parseTransactionStatus': [ 0 ] },
    'coinmate': { 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'coinsph': { 'encodeOrderSide': [ 0 ], 'parseOrderSide': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderTimeInForce': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'cryptocom': { 'FetchSettlementHistory': [ 0 ], 'createAdvancedOrderRequest': [ 0, 1, 2 ], 'createOrderRequest': [ 0, 1, 2 ], 'editOrderRequest': [ 0 ], 'parseDepositStatus': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseWithdrawalStatus': [ 0 ] },
    'cryptomus': { 'parseOrderStatus': [ 0 ] },
    'deepcoin': { 'createOrderRequest': [ 0, 1, 2 ], 'createRegularOrderRequest': [ 1, 2 ], 'createTriggerOrderRequest': [ 1, 2 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderTimeInForce': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'delta': { 'FetchOrdersWithMethod': [ 1 ], 'FetchSettlementHistory': [ 0 ], 'modifyMarginHelper': [ 0, 2 ], 'parseOrderStatus': [ 0 ] },
    'deribit': { 'FetchMyLiquidations': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'derive': { 'FetchFundingHistory': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'digifinex': { 'FetchFundingHistory': [ 0 ], 'FetchTransactionsByType': [ 0 ], 'createOrderRequest': [ 1 ], 'modifyMarginHelper': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'dydx': { 'FetchTransactionsHelper': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ] },
    'extended': { 'CreateExtendedOrderRequest': [ 0, 1, 2 ], 'FetchFundingHistory': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransactionType': [ 0 ] },
    'foxbit': { 'FetchOrdersByStatus': [ 0, 1 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'gate': { 'FetchFundingHistory': [ 0 ], 'FetchMyLiquidations': [ 0 ], 'FetchMySettlementHistory': [ 0 ], 'FetchOrdersByStatus': [ 0, 1 ], 'FetchSettlementHistory': [ 0 ], 'borrowIsolatedMargin': [ 0 ], 'createOrderRequest': [ 1, 2 ], 'editOrderRequest': [ 0, 2, 3 ], 'fetchOrderRequest': [ 0 ], 'getSettlementCurrencies': [ 0 ], 'modifyMarginHelper': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'prepareOrdersByStatusRequest': [ 0 ], 'repayIsolatedMargin': [ 0 ] },
    'gemini': { 'parseMarketActive': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'grvt': { 'FetchFundingHistory': [ 0 ], 'filterTransfersByType': [ 1 ], 'parseOrderStatus': [ 0 ], 'parseTimeInForce': [ 0 ] },
    'hashkey': { 'CreateSpotOrder': [ 0, 1, 2 ], 'CreateSwapOrder': [ 0, 1, 2 ], 'FetchOpenSpotOrders': [ 0 ], 'FetchOpenSwapOrders': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'createSpotOrderRequest': [ 1, 2 ], 'createSwapOrderRequest': [ 1, 2 ], 'encodeAccountType': [ 0 ], 'encodeFlowType': [ 0 ], 'modifyMarginHelper': [ 0, 2 ], 'parseAccountType': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ] },
    'hibachi': { 'FetchMySettlementHistory': [ 0 ], 'FetchOrdersByStatus': [ 1 ], 'createOrderRequest': [ 1, 2, 3 ], 'editOrderRequest': [ 2, 3, 4 ], 'orderMessage': [ 3, 4 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'hitbtc': { 'FetchTransactionsHelper': [ 0, 1 ], 'createOrderRequest': [ 1, 2, 3 ], 'modifyMarginHelper': [ 0, 2 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransactionType': [ 0 ] },
    'hollaex': { 'parseOrderStatus': [ 0 ] },
    'htx': { 'CreateSpotOrderRequest': [ 1 ], 'FetchWithdrawAddresses': [ 1, 2 ], 'FetchClosedContractOrders': [ 0 ], 'FetchClosedSpotOrders': [ 0 ], 'FetchFundingHistory': [ 0 ], 'FetchSettlementHistory': [ 0 ], 'FetchSpotOrders': [ 0 ], 'FetchTradingLimitsById': [ 0 ], 'borrowIsolatedMargin': [ 0 ], 'createContractOrderRequest': [ 1, 2 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTradingLimits': [ 1 ], 'parseTransactionStatus': [ 0 ], 'repayIsolatedMargin': [ 0 ] },
    'hyperliquid': { 'FetchFundingHistory': [ 0 ], 'createOrderRequest': [ 0, 3 ], 'modifyMarginHelper': [ 0, 2 ], 'parseCreateEditOrderArgs': [ 2, 3 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ] },
    'independentreserve': { 'parseOrderStatus': [ 0 ], 'parseTimeInForce': [ 0 ] },
    'indodax': { 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'kraken': { 'orderRequest': [ 0, 1, 2 ], 'parseAccountType': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransactionsByType': [ 0 ] },
    'krakenfutures': { 'FetchFundingHistory': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'parseLedgerEntryType': [ 0 ] },
    'kucoin': { 'CancelAllContractOrders': [ 0 ], 'CancelAllSpotOrders': [ 0 ], 'CancelAllUtaOrders': [ 0 ], 'CreateContractOrder': [ 0, 1, 2 ], 'CreateSpotOrder': [ 0, 1, 2 ], 'CreateUtaOrder': [ 0, 1, 2 ], 'FetchContractOrder': [ 0 ], 'FetchContractOrdersByStatus': [ 0 ], 'FetchFundingHistory': [ 0 ], 'FetchMyContractTrades': [ 0 ], 'FetchMySpotTrades': [ 0 ], 'FetchMyUtaTrades': [ 0 ], 'FetchOrdersByStatus': [ 0, 1 ], 'FetchSpotOrder': [ 0 ], 'FetchSpotOrdersByStatus': [ 0 ], 'FetchUtaOrder': [ 0 ], 'FetchUtaOrdersByStatus': [ 0 ], 'borrowIsolatedMargin': [ 0 ], 'createContractOrderRequest': [ 1, 2 ], 'createSpotOrderRequest': [ 1, 2 ], 'createUtaOrderRequest': [ 1, 2 ], 'parseLedgerEntryType': [ 0 ], 'parseLedgerStatus': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ], 'repayIsolatedMargin': [ 0 ], 'typeToTradeType': [ 0 ] },
    'latoken': { 'FetchPrivateTradingFee': [ 0 ], 'FetchPublicTradingFee': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransactionType': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'lbank': { 'FetchOrderDefault': [ 0 ], 'FetchOrderSupplement': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'lighter': { 'createOrderRequest': [ 1 ], 'modifyLeverageAndMarginMode': [ 1 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'signAndCancelAllOrders': [ 1 ], 'signAndCancelOrder': [ 1 ], 'signAndCreateOrder': [ 1, 2, 3 ] },
    'luno': { 'parseOrderStatus': [ 0 ] },
    'mercado': { 'parseOrderStatus': [ 0 ] },
    'mexc': { 'CreateSpotOrder': [ 1, 2, 5 ], 'CreateSwapOrder': [ 1, 2, 5 ], 'FetchAccountHelper': [ 0 ], 'FetchFundingHistory': [ 0 ], 'createSpotOrderRequest': [ 1, 2 ], 'modifyMarginHelper': [ 0, 2 ], 'parseOrderSide': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderTimeInForce': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransactionStatusByType': [ 0, 1 ], 'parseTransferStatus': [ 0 ] },
    'modetrade': { 'FetchFundingHistory': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderType': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'mudrex': { 'parseOrderStatus': [ 0 ] },
    'nado': { 'CancelAllOrdersRequest': [ 0 ], 'CreateOrderRequest': [ 0, 1, 2 ], 'EditOrderRequest': [ 0, 2, 3 ], 'FetchFundingHistory': [ 0 ], 'parseOrderTimeInForce': [ 0 ] },
    'ndax': { 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatusByType': [ 0 ] },
    'okx': { 'FetchFundingHistory': [ 0 ], 'FetchSettlementHistory': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'editOrderRequest': [ 0, 2, 3 ], 'modifyMarginHelper': [ 0, 2 ], 'parseBalanceByType': [ 0 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'onetrading': { 'parseOrderStatus': [ 0 ], 'parseTimeInForce': [ 0 ] },
    'pacifica': { 'FetchFundingHistory': [ 0 ], 'cancelAllOrdersRequest': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'editOrderRequest': [ 0, 2, 3 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ] },
    'paradex': { 'FetchFundingHistory': [ 0 ], 'filterTransactionsByKind': [ 1 ], 'FetchMyLiquidations': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'encodeMarginMode': [ 0 ], 'parseOrderType': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'paymium': { 'parseTransferStatus': [ 0 ] },
    'phemex': { 'FetchFundingHistory': [ 0 ], 'parseMarginStatus': [ 0 ], 'parseOrderSide': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'poloniex': { 'FetchTransactionsHelper': [ 0 ], 'modifyMarginHelper': [ 0, 2 ], 'orderRequest': [ 0, 1, 2 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ] },
    'prediction:binance': { 'parseOrderStatus': [ 0 ] },
    'prediction:hyperliquid': { 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTimeInForce': [ 0 ] },
    'prediction:kalshi': { 'calculateFee': [ 0, 1, 2 ], 'parseOrderStatus': [ 0 ] },
    'prediction:limitless': { 'parseOrderSide': [ 0 ], 'parseOrderTimeInForce': [ 0 ] },
    'prediction:myriad': { 'FetchRawMarketById': [ 0 ], 'FetchRawQuestionById': [ 0 ], 'FetchTradeQuote': [ 1 ], 'buildOrderbookOrder': [ 1, 2 ], 'parseOrderStatus': [ 0 ], 'parseTradeTx': [ 3 ] },
    'prediction:opinion': { 'opinionOrderRawAmounts': [ 1 ], 'parseOrderStatus': [ 0 ] },
    'prediction:polymarket': { 'buildClobOrderBody': [ 1, 2 ], 'parseOrderStatus': [ 0 ], 'polymarketOrderRawAmounts': [ 0 ] },
    'pro:alpaca': { 'authenticate': [ 0 ] },
    'pro:apex': { 'authenticate': [ 0 ] },
    'pro:aster': { 'parseWsTicker': [ 1 ], 'unWatchMarkPrice': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:backpack': { 'parseWsOrderSide': [ 0 ], 'parseWsOrderStatus': [ 0 ], 'unWatchOrders': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:binance': { 'ensureUserDataStreamWsSubscribeListenToken': [ 0 ], 'ensureUserDataStreamWsSubscribeSignature': [ 0 ], 'setBalanceCache': [ 1 ], 'setPositionsCache': [ 1 ], 'unWatchMarkPrice': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:bingx': { 'getOrderBookLimitByMarketType': [ 0 ], 'setPositionsCache': [ 1 ], 'unWatchTrades': [ 0 ] },
    'pro:bitfinex': { 'parseWsOrderStatus': [ 0 ], 'subscribe': [ 1 ], 'unWatchTrades': [ 0 ] },
    'pro:bitget': { 'parseWsOrderStatus': [ 0 ], 'parseWsTicker': [ 1 ], 'unWatchTrades': [ 0 ] },
    'pro:bitopro': { 'watchPublic': [ 1 ] },
    'pro:bitrue': { 'parseWsOrderStatus': [ 0 ], 'parseWsOrderType': [ 0 ] },
    'pro:bitstamp': { 'subscribePrivate': [ 1 ], 'unWatchMyTrades': [ 0 ], 'unWatchOrders': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:bitvavo': { 'unWatchTrades': [ 0 ] },
    'pro:blockchaincom': { 'parseWsOrderStatus': [ 0 ] },
    'pro:blofin': { 'parseWsTicker': [ 1 ] },
    'pro:bybit': { 'authenticate': [ 0 ], 'unWatchMyTrades': [ 0 ], 'unWatchOrders': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:coinbase': { 'parseWsTicker': [ 1 ], 'subscribe': [ 0 ], 'subscribeMultiple': [ 0 ], 'unSubscribe': [ 1 ], 'unSubscribeMultiple': [ 1 ], 'unWatchOrders': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:coinbaseexchange': { 'parseWsOrderStatus': [ 0 ], 'subscribeMultiple': [ 2 ] },
    'pro:coinbaseinternational': { 'parseWsTicker': [ 1 ] },
    'pro:cryptocom': { 'unWatchTrades': [ 0 ] },
    'pro:deepcoin': { 'parsePositionSide': [ 0 ], 'parseWsOrderStatus': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:derive': { 'unWatchTrades': [ 0 ] },
    'pro:dydx': { 'unWatchTrades': [ 0 ] },
    'pro:gate': { 'authenticate': [ 0 ], 'setPositionsCache': [ 1 ], 'unWatchTrades': [ 0 ] },
    'pro:gemini': { 'parseWsOrderStatus': [ 0 ], 'parseWsOrderType': [ 0 ] },
    'pro:hitbtc': { 'subscribePrivate': [ 0 ], 'subscribePublic': [ 0, 1 ], 'unSubscribePublic': [ 1 ] },
    'pro:htx': { 'unWatchTrades': [ 0 ] },
    'pro:hyperliquid': { 'unWatchMyTrades': [ 0 ], 'unWatchOrders': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:kraken': { 'orderRequestWs': [ 1, 2 ], 'watchPrivate': [ 0, 1 ] },
    'pro:krakenfutures': { 'parseWsTicker': [ 1 ] },
    'pro:kucoin': { 'parseWsOrderStatus': [ 0 ], 'unWatchFundingRate': [ 0 ], 'unWatchMarkPrice': [ 0 ], 'unWatchTrades': [ 0 ], 'watchMultiHelper': [ 1 ] },
    'pro:hashkey': { 'setBalanceCache': [ 1 ] },
    'pro:lbank': { 'parseWsOrderStatus': [ 0 ] },
    'pro:lighter': { 'subscribePrivate': [ 0 ], 'unWatchMarkPrice': [ 0 ], 'unWatchMyTrades': [ 0 ], 'unWatchOrders': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:mexc': { 'parseWsOrderStatus': [ 0 ], 'parseWsOrderType': [ 0 ], 'unWatchFundingRate': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:nado': { 'unWatchMyTrades': [ 0 ], 'unWatchOrders': [ 0 ], 'unWatchTrades': [ 0 ], 'watchPrivate': [ 0 ] },
    'pro:okx': { 'subscribe': [ 1 ], 'subscribeMultiple': [ 1 ], 'unWatchTrades': [ 0 ] },
    'pro:onetrading': { 'parseTradingOrderStatus': [ 0 ], 'parseWsOrderStatus': [ 0 ] },
    'pro:paradex': { 'handleUnsubscribeReply': [ 1 ] },
    'pro:pacifica': { 'unWatchMyTrades': [ 0 ], 'unWatchOrders': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:phemex': { 'handleBalance': [ 2 ] },
    'pro:poloniex': { 'parseStatus': [ 0 ], 'subscribe': [ 0, 1 ] },
    'pro:toobit': { 'parseWsTicker': [ 1 ], 'setBalanceCache': [ 1 ], 'setPositionsCache': [ 1 ] },
    'pro:upbit': { 'parseWsOrderStatus': [ 0 ], 'watchPublicMultiple': [ 1 ] },
    'pro:weex': { 'subscribePrivate': [ 0, 2 ], 'unWatchMyTrades': [ 0 ], 'unWatchOrders': [ 0 ], 'unWatchTrades': [ 0 ] },
    'pro:whitebit': { 'parseWsOrderType': [ 0 ], 'setBalanceCache': [ 1 ] },
    'pro:woo': { 'unWatchTrades': [ 0 ] },
    'pro:xt': { 'subscribe': [ 0, 1, 2 ], 'unSubscribe': [ 1, 2, 3 ], 'unWatchFundingRate': [ 0 ], 'unWatchTrades': [ 0 ] },
    'revolutx': { 'parseOrderStatus': [ 0 ] },
    'tokocrypto': { 'parseBalanceCustom': [ 1, 2 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransactionStatusByType': [ 0 ] },
    'toobit': { 'FetchDepositsOrWithdrawalsHelper': [ 0, 1 ], 'createContractOrderRequest': [ 0, 1, 2 ], 'createOrderRequest': [ 0, 1, 2 ], 'parseLedgerType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'upbit': { 'calcOrderPrice': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'weex': { 'CreateContractOrder': [ 0, 1, 2 ], 'CreateSpotOrder': [ 0, 1, 2 ], 'FetchFundingHistory': [ 0 ], 'createContractOrderRequest': [ 1, 2 ], 'createSpotOrderRequest': [ 1, 2 ], 'encodeMarginMode': [ 0 ], 'modifyMarginHelper': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransferStatus': [ 0 ] },
    'whitebit': { 'FetchFundingHistory': [ 0 ], 'isFiat': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseOrderType': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'woo': { 'FetchFundingHistory': [ 0 ], 'defaultNetworkCodeForCurrency': [ 0 ], 'encodeMarginMode': [ 0 ], 'modifyMarginHelper': [ 0, 2 ], 'parseLedgerEntryType': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ], 'repayMargin': [ 2 ] },
    'woofipro': { 'FetchFundingHistory': [ 0 ], 'createOrderRequest': [ 0, 1, 2 ], 'modifyMarginHelper': [ 0, 2 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderType': [ 0 ], 'parseTimeInForce': [ 0 ], 'parseTransactionStatus': [ 0 ] },
    'xt': { 'CreateContractOrder': [ 1, 2 ], 'CreateSpotOrder': [ 1, 2 ], 'FetchFundingHistory': [ 0 ], 'FetchOrdersByStatus': [ 0, 1 ], 'modifyMarginHelper': [ 0, 2 ], 'parseLedgerEntryType': [ 0 ], 'parseOrderStatus': [ 0 ], 'parseTransactionStatus': [ 0 ] },
};
VENUE_STRING_ARGS['BaseExchange']['parseLeverageTiers'] = [ 2 ];
const VENUE_NUMERIC_ARG_NAMES = [ 'since', 'limit', 'until', 'amount', 'price', 'status', 'outcomeSide', 'marketCount', 'id', 'marketId', 'scale' ];
VENUE_NUMERIC_ARG_NAMES.push ('value');
VENUE_NUMERIC_ARG_NAMES.push ('side');
const VENUE_NUMERIC_ARGS: Record<string, Record<number, string>> = {
    'amountToPredictionPrecision': { 1: 'double?' },
    'borrowMargin': { 1: 'double?' },
    'buildClobOrderBody': { 3: 'double?' },
    'buildOrderbookOrder': { 3: 'double?', 4: 'double?' },
    'calcOrderPrice': { 1: 'double?', 2: 'double?' },
    'calculateFee': { 3: 'double?', 4: 'double?' },
    'convertCurrencyNetwork': { 1: 'double?' },
    'createTpslOrderRequest': { 3: 'double?', 4: 'double?' },
    'editSpotOrderRequest': { 4: 'double?', 5: 'double?' },
    'encodeWithdrawMessage': { 0: 'double?' },
    'fetchOrdersHelper': { 1: 'Int64?', 2: 'Int64?' },
    'getAssetHistoryRows': { 1: 'Int64?', 2: 'Int64?' },
    'getClosestLimit': { 0: 'Int64?' },
    'handleSubscriptionStatus': { 2: 'Int64?' },
    'handlePaginationParams': { 1: 'Int64?' },
    'internalFetchTransfers': { 2: 'Int64?', 3: 'Int64?' },
    'opinionOrderRawAmounts': { 2: 'double?', 3: 'double?' },
    'opinionOutcomeByMarketIdSide': { 0: 'Int64?', 1: 'Int64?' },
    'orderRequestWs': { 4: 'double?', 5: 'double?' },
    'parseBorrowRateHistories': { 2: 'Int64?', 3: 'Int64?' },
    'parseContractOrderBook': { 2: 'Int64?' },
    'parseCreateEditOrderArgs': { 4: 'double?', 5: 'double?' },
    'parseFundingHistories': { 2: 'Int64?', 3: 'Int64?' },
    'parseSettlements': { 2: 'Int64?', 3: 'Int64?' },
    'parseTransactionsByType': { 3: 'Int64?', 4: 'Int64?' },
    'parseWsOHLCVs': { 3: 'Int64?', 4: 'Int64?' },
    'parseWsOrderStatus': { 0: 'Int64?' },
    'prepareAccountRequest': { 0: 'Int64?' },
    'prepareAccountRequestWithCurrencyCode': { 1: 'Int64?' },
    'priceToPredictionPrecision': { 1: 'double?' },
    'seedOrderBook': { 2: 'Int64?' },
    'signAndCreateOrder': { 5: 'double?' },
    'titleForMarketSymbol': { 2: 'Int64?' },
    'toEn': { 1: 'Int64?' },
    'tokenizedConvertHistory': { 0: 'Int64?', 1: 'Int64?' },
    'FetchTransactionsHelper': { 1: 'Int64?', 2: 'Int64?', 3: 'Int64?' },
    'intToRlpHex': { 0: 'Int64?' },
    'buildOutcomeSymbol': { 1: 'Int64?' },
};
const stripCsStringLiterals = (body: string): string => body.replace (/"(?:[^"\\\n]|\\.)*"/g, '""');
const CORE_ARG_SHADOW_TYPES = [ 'string', 'Int64?', 'double?', 'bool?' ];
const CORE_ARG_SHADOW_LIMIT_SOURCE = 'limit';
const CORE_ARG_SHADOW_LITERAL_SOURCES = [ CORE_ARG_SHADOW_LIMIT_SOURCE, 'since' ];
const CORE_ARG_SHADOW_LIMIT_GETLIMIT_RE = /^callDynamically\s*\(\s*[A-Za-z_]\w*\s*,\s*"getLimit"\s*,/;
const CORE_ARG_SHADOW_LIMIT_LITERAL_RE = /^-?\d+$/;
const CORE_ARG_CALL_SITE_TYPED_IDENTIFIERS = [ 'path', 'symbol' ];
const CORE_ARG_SHADOW_CALLEES = [
    'parseTimeframe', 'safeString', 'safeString2', 'safeStringN', 'safeBool', 'safeInteger', 'safeNumber', 'safeDict', 'safeValue', 'safeList', 'safeTicker', 'safeOrder', 'safeTrade', 'safeSymbol', 'getValue',
    'GetValue', 'isEqual', 'isTrue', 'isGreaterThan', 'isLessThan', 'isGreaterThanOrEqual', 'isLessThanOrEqual', 'mathMin', 'mathMax', 'subtract', 'multiply', 'divide', 'sum', 'filterBySymbolSinceLimit',
    'filterBySinceLimit', 'filterBySymbol', 'fetchPaginatedCallIncremental', 'fetchPaginatedCallCursor', 'fetchPaginatedCallDynamic', 'fetchPaginatedCallDeterministic', 'unWatchOHLCVForSymbols',
    'WatchOHLCVForSymbols', 'checkAddress', 'FetchOrders', 'ToOHLCVList', 'ToTradeList', 'ToOrderList', 'ToTransactionList', 'ToFundingRateHistoryList',
    'ToOpenInterestList', 'ToTransferEntryList', 'FromOpenInterests', 'symbol', 'market', 'marketId', 'parseToInt', 'parseOHLCVs', 'parseOrders', 'parseTrades',
    'parseTransactions', 'findNearestCeiling',
];
const CORE_ARG_SHADOW_NEW_CALLEES = [
    'subscribe', 'subscribePublic', 'subscribePublicUta', 'watchPublic', 'watchMultipleSubscription',
    'loadOutcome', 'iso8601', 'yyyymmdd', 'capitalize', 'numberToString', 'getMessageHash',
    'getUrlByMarketType', 'marketOrNull', 'safeCurrency', 'filterBy', 'inOp', 'inArray',
    'parseTransfers', 'parseOpenInterestsHistory', 'filterByOutcomeSinceLimit',
    'amountToPrecision', 'currencyToPrecision', 'insertMissingCandles', 'parseBorrowRateHistory',
    'withdrawRequest',
];
const IDENTIFIER_COPY_TYPES = [ 'string', 'string?', 'Int64?', 'double?', 'bool?', 'IList<object>', 'List<object>', 'Dictionary<string, object>', 'IDictionary<string, object>' ];
const IDENTIFIER_COPY_SKIPPED_SOURCES = [ 'limit', 'symbol', 'timeframe', 'since', 'currency', 'tag' ];
const IDENTIFIER_COPY_SKIPPED_ALIASES = [ 'limitVar', 'symbolVar', 'timeframeVar', 'sinceVar', 'currencyVar', 'tagVar', 'startTime', 'tag' ];
const IDENTIFIER_COPY_IDENTITY_CALLEES = [ 'currency', 'networkIdToCode', 'safeCurrencyCode', 'safeOutcome', 'safeOutcomeSymbol', 'filterByValueSinceLimit', 'getArrayLength', 'resolve' ];
const IDENTIFIER_COPY_OBJECT_CALLEES = [ 'watch' ];
const IDENTIFIER_COPY_WIDENING: Record<string, boolean> = { 'List<object>->IList<object>': true, 'Dictionary<string, object>->IDictionary<string, object>': true, 'string?->string': true, };
const CORE_ARG_CAST_EXEMPT_NAMES = [ 'code', 'codeVar', 'tag', 'tagVar' ];
const STRING_PRODUCER_HELPERS: Record<string, string> = {
    safeString: 'cs/ccxt/base/Exchange.SafeMethods.cs:129 string?', safeString2: 'cs/ccxt/base/Exchange.SafeMethods.cs:131 string?', safeStringUpper: 'cs/ccxt/base/Exchange.SafeMethods.cs:139 string?',
    safeStringLower: 'cs/ccxt/base/Exchange.SafeMethods.cs:157 string?', safeStringLower2: 'cs/ccxt/base/Exchange.SafeMethods.cs:163 string?',
    safeCurrencyCode: 'cs/ccxt/base/Exchange.BaseMethods.cs:5916 string?', amountToPrecision: 'cs/ccxt/base/Exchange.BaseMethods.cs:5718 string?',
    findTimeframe: 'cs/ccxt/base/Exchange.BaseMethods.cs:630 string?', json: 'cs/ccxt/base/Exchange.Functions.cs:325 string', ethGetAddressFromPrivateKey: 'cs/ccxt/base/Exchange.ETH.cs:322 string',
    numberToString: 'cs/ccxt/base/Exchange.Number.cs:427 string', intToBase16: 'cs/ccxt/base/Exchange.Encode.cs:265 string', urlencode: 'cs/ccxt/base/Exchange.Encode.cs:364 string',
};
const STRING_PRODUCER_FIELDS = [ 'secret', 'apiKey', 'password', 'uid', 'accountId', 'login', 'privateKey', 'walletAddress', 'twofa', ];
const PARSE_MARKET_PARAM_DICTS: string[] = [
    'parseADLRank', 'parseAccountPosition', 'parseBorrowInterest', 'parseBorrowInterests',
    'parseEmulatedLeverageTiers', 'parseFeeTiers', 'parseFundingFeeToPrecision',
    'parseFundingRate', 'parseFundingRateHistories', 'parseFundingRateHistory',
    'parseFundingRateWs', 'parseGreeks', 'parseIncome', 'parseIncomes', 'parseIsolatedBorrowRate',
    'parseLastPrice', 'parseLeverage', 'parseLiquidation', 'parseLiquidations',
    'parseLongShortRatio', 'parseLongShortRatioHistory', 'parseMarginLoan', 'parseMarginMode',
    'parseMarginModification', 'parseMarketLeverageTiers', 'parseMyTrade', 'parseOpenInterest',
    'parseOpenInterestsHistory', 'parseOpenOrders', 'parseOption', 'parseOptionPosition',
    'parseOrderTrade', 'parseOrders', 'parsePerpetualTicker', 'parsePositionRisk',
    'parseSettlement', 'parseSettlements', 'parseSpotOrUtaTicker', 'parseSwapTicker',
    'parseTradingFee', 'parseTradingOrder', 'parseTradingViewOHLCV', 'parseWSSwapOrder',
    'parseWSTicker', 'parseWsBidAsk', 'parseWsFundingRate', 'parseWsInstrument',
    'parseWsLiquidation', 'parseWsMyLiquidation', 'parseWsMyTrade', 'parseWsOHLCVs',
    'parseWsOldTrade', 'parseWsOptionsPosition', 'parseWsOrder', 'parseWsOrderStatus',
    'parseWsOrderTrade', 'parseWsOrderUpdate', 'parseWsPosition', 'parseWsTrades',
    'parseWsUpdatedTicker', 'parseWsUtaOrder', 'parseWsUtaPosition', 'parseWsUtaTicker',
    'parseWsUtaTrade',
    'CreateSpotOrder', 'CreateSwapOrder', 'checkContractMarket', 'createOrderRequest',
    'createPublicRequest', 'createSpotOrderRequest', 'customHandleDelta', 'customHandleDeltas',
    'customParseBidAsk', 'customParseOrderBook', 'editOrderRequest', 'fetchMyTradesFromTransactions', 'findOutcomeInMarket',
    'futuresRequestId', 'getBybitType', 'getDexFromHip3Symbol', 'getGen2MarketId', 'getInstType',
    'getMarketIdByType', 'getMarketType', 'getOrderChannelAndMessageHash',
    'getProductGroupFromMarket', 'getTypeByMarket', 'getUrlByMarket',
    'getV5LinearChannelAndMessageHash', 'handleOrderBookMessage', 'handleProductTypeAndParams',
    'handleSubTypeAndParams', 'isNativeMarket', 'multiOrderSpotPrepareRequest', 'orderBookSuffix',
    'orderMessage', 'orderToTrade', 'parseAmmEventToOrder', 'parseFundingHistories',
    'parseFundingHistory', 'parseLeverageFromMarket', 'parsePosition', 'parseTradingFees',
    'prepareRequest', 'resolveAuthType', 'safeLiquidation', 'safeMarketStructure',
    'spotOrderPrepareRequest',
    'subscribe', 'toEp', 'toEv', 'toSandboxMarketId', 'unSubscribe', 'unWatch', 'unWatchPublic',
    'unsubscribePublic', 'watchPublic', 'wathPublic',
    'fromEr', 'parseContractTrade', 'parseSpotOrUtaTrade',
];
const PARSE_MARKET_SIG_RE = /^(\s*)public (async )?(virtual|override) ([\w<>., ?]+) (\w+)(?:<T>)?\((.*)\)\s*$/;
const PARSE_MARKET_PARAM_RE = /([(,]\s*)object(\s+market\s*=\s*null)(?=[,)])/g;
const PARSE_MARKET_PARAM_REQUIRED_RE = /([(,]\s*)object(\s+market)(?=[,)])/g;
const WS_HANDLER_DICT_MESSAGE: Record<string, string[]> = {
    alpaca: [ 'handleMyTrade', 'handleOrder', 'handleTradeUpdate' ],
    apex: [ 'handleAccount', 'handleAuthenticate', 'handleOHLCV', 'handleOrderBook', 'handlePong', 'handleSubscriptionStatus', 'handleTicker', 'handleTrades' ],
    backpack: [ 'handleBidAsk', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handlePositions', 'handleTicker', 'handleTrades' ],
    binance: [ 'handleOptionsOrderUpdate', 'handleWsError' ],
    bingx: [ 'handleBalance', 'handleMyTrades', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handlePositions', 'handleSubscriptionStatus', 'handleTrades' ],
    bitget: [ 'handleAuthenticate', 'handleOHLCVUnSubscription', 'handleOrderBookUnSubscription', 'handleSubscriptionStatus', 'handleTickerUnSubscription', 'handleTradesUnSubscription', 'handleUnSubscriptionStatus' ],
    bithumb: [ 'handleBalance', 'handleOrderBook', 'handleOrders', 'handleTicker', 'handleTrades' ],
    bitopro: [ 'handleBalance', 'handleMyTrade', 'handleOrderBook', 'handleTicker', 'handleTrade' ],
    bitrue: [ 'handleBalance', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handleTicker', 'handleTrades' ],
    bitstamp: [ 'handleFundingRate', 'handleMyTrades', 'handleOrderBook', 'handleOrderBookSubscription', 'handleOrders', 'handleSubscriptionStatus', 'handleTrade', 'handleUnsubscriptionStatus' ],
    bittrade: [ 'handleSystemStatus' ],
    bitvavo: [ 'handleAuthenticationMessage', 'handleBidAsk', 'handleDeposits', 'handleErrorMessage', 'handleFetchBalance', 'handleFetchCurrencies', 'handleFetchOHLCV', 'handleMarkets', 'handleMultipleOrders', 'handleMyTrade', 'handleMyTrades', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handleOrderBookSnapshot', 'handleOrderBookSubscriptions', 'handleSingleOrder', 'handleSubscriptionStatus', 'handleTicker', 'handleTrade', 'handleTradingFees', 'handleUnsubscriptionStatus', 'handleWithdraw', 'handleWithdraws' ],
    blockchaincom: [ 'handleAuthenticationMessage', 'handleBalance', 'handleOHLCV', 'handleOrderBook', 'handleOrders', 'handleTicker', 'handleTrades' ],
    blofin: [ 'handleBalance', 'handleBidAsk', 'handleFundingRate', 'handleOHLCV', 'handleOrderBook', 'handleOrders', 'handlePong', 'handlePositions', 'handleTicker', 'handleTrades' ],
    bullish: [ 'handleBalance', 'handleErrorMessage', 'handleMyTrades', 'handleOrderBook', 'handleOrders', 'handlePong', 'handlePositions', 'handleTicker', 'handleTrades' ],
    bybit: [ 'handleAuthenticate', 'handleBalance', 'handleLiquidation', 'handleMyTrades', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handleOrderWs', 'handlePong', 'handlePositions', 'handleSubscriptionStatus', 'handleTicker', 'handleTrades', 'handleUnSubscribe' ],
    cex: [ 'handleAuthenticationMessage', 'handleBalance', 'handleConnected', 'handleErrorMessage', 'handleInitOHLCV', 'handleMyTrades', 'handleOHLCV', 'handleOHLCV1m', 'handleOHLCV24', 'handleOrderBookSnapshot', 'handleOrderBookUpdate', 'handleOrderUpdate', 'handleOrdersSnapshot', 'handleTicker', 'handleTrade', 'handleTradesInner', 'handleTradesSnapshot', 'handleTransaction' ],
    coinbase: [ 'handleHeartbeats', 'handleOrder', 'handleOrderBook', 'handleSubscriptionStatus', 'handleTickers', 'handleTrade' ],
    coinbaseexchange: [ 'handleErrorMessage', 'handleMyTrade', 'handleOrder', 'handleOrderBook', 'handleSubscriptionStatus', 'handleTicker', 'handleTrade' ],
    coinbaseinternational: [ 'handleFundingRate', 'handleInstrument', 'handleOHLCV', 'handleOrderBook', 'handleSubscriptionStatus', 'handleTicker', 'handleTrade' ],
    coinone: [ 'handleOrderBook', 'handlePong', 'handleTicker', 'handleTrades' ],
    cryptocom: [ 'handleAuthenticate', 'handleCancelAllOrders', 'handleOrder', 'handlePing', 'handleSubscribe', 'handleUnsubscribe' ],
    deepcoin: [ 'handleErrorMessage', 'handleMyTrade', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handleOrderBookSnapshot', 'handlePosition', 'handleSubscriptionStatus', 'handleTicker', 'handleTrades' ],
    dydx: [ 'handleErrorMessage', 'handleOHLCV', 'handleOrderBook', 'handleTrades' ],
    extended: [ 'handleBalance', 'handleMarkPrice', 'handleMyTrades', 'handleOrders', 'handlePositions' ],
    gate: [ 'handleAuthenticationMessage', 'handleBalanceSubscription', 'handleOrderBookSubscription', 'handleSubscriptionStatus', 'handleUnSubscribe' ],
    grvt: [ 'handleMyTrade', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handlePosition', 'handleTicker', 'handleTrades' ],
    hitbtc: [ 'handleBalance', 'handleBidAsk', 'handleNotification', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handleOrderHelper', 'handleTicker', 'handleTrades' ],
    hollaex: [ 'handlePong' ],
    htx: [ 'handlePositions', 'handleSystemStatus' ],
    hyperliquid: [ 'handleActiveAssetCtx', 'handleBalance', 'handleMyTrades', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handlePong', 'handlePositions', 'handleSubscriptionResponse', 'handleTrades', 'handleWsPost', 'handleWsTickers' ],
    kraken: [ 'handleBalance', 'handleCancelAllOrders', 'handleCancelOrder', 'handleCreateEditOrder', 'handleErrorMessage', 'handleHeartbeat', 'handleMyTrades', 'handleOHLCV', 'handleOrderBook', 'handleOrders', 'handlePong', 'handleSubscriptionStatus', 'handleSystemStatus', 'handleTicker', 'handleTrades' ],
    krakenfutures: [ 'handleAuthenticate', 'handleBalance', 'handleBidAsk', 'handleErrorMessage', 'handleMyTrades', 'handleOrder', 'handleOrderBook', 'handleOrderBookSnapshot', 'handleOrderSnapshot', 'handlePositions', 'handleTicker', 'handleTrade' ],
    kucoin: [ 'handleBalance', 'handleBidAsk', 'handleContractTicker', 'handleErrorMessage', 'handleMyTrade', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handlePong', 'handlePosition', 'handleSubject', 'handleSubscriptionStatus', 'handleSystemStatus', 'handleTicker', 'handleTrade', 'handleUtaBalance', 'handleUtaFundingRate', 'handleUtaMyTrade', 'handleUtaOHLCV', 'handleUtaOrder', 'handleUtaOrderBook', 'handleUtaPosition', 'handleUtaTicker', 'handleUtaTrade' ],
    lbank: [ 'handleBalance', 'handleErrorMessage', 'handleOHLCV', 'handleOrderBook', 'handleOrders', 'handlePing', 'handleTicker', 'handleTrades' ],
    lighter: [ 'handleBalance', 'handleLiquidation', 'handleMyTrades', 'handleOrderBook', 'handleOrderBookMessage', 'handleOrders', 'handlePing', 'handleSubscriptionStatus', 'handleTicker', 'handleTrades', 'handleWsSendtxApi' ],
    mexc: [ 'handleOrderBookSubscription' ],
    mudrex: [ 'handleOHLCV', 'handleTicker' ],
    nado: [ 'handleAllBidsAsks', 'handleAuthentication', 'handleBidAsk', 'handleExecuteResponse', 'handleMyTrade', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handlePosition', 'handleSubscription', 'handleTrade', 'handleUnsubscription' ],
    okx: [ 'handleAuthenticate', 'handleBalance', 'handleBalanceAndPosition', 'handleBidAsk', 'handleCancelAllOrders', 'handleFundingRate', 'handleLiquidation', 'handleMyLiquidation', 'handleMyTrades', 'handleOHLCV', 'handleOrderBook', 'handleOrders', 'handlePlaceOrders', 'handlePositions', 'handleSubscriptionStatus', 'handleTicker', 'handleTrades', 'handleUnsubscription' ],
    opinion: [ 'handleMyTrade', 'handleOrder', 'handleOrderBook', 'handleTicker', 'handleTrades' ],
    p2b: [ 'handleOHLCV', 'handleOrderBook', 'handlePong', 'handleTicker', 'handleTrade' ],
    pacifica: [ 'handleMyTrades', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handlePong', 'handleSubscriptionResponse', 'handleTrades', 'handleWsPost', 'handleWsTickers' ],
    phemex: [ 'handleOHLCV', 'handleOrderBook', 'handleTicker', 'handleTrades' ],
    upbit: [ 'handleMyTrade' ],
    weex: [ 'handleBalance', 'handleBidAsk', 'handleMyTrades', 'handleOHLCV', 'handleOrderBook', 'handleOrders', 'handlePing', 'handlePositions', 'handleSubscriptionStatus', 'handleTicker', 'handleTrade' ],
    whitebit: [ 'handlePong', 'handleSubscriptionStatus' ],
    woo: [ 'handleAuth', 'handleBalance', 'handleBidAsk', 'handleFundingRate', 'handleOHLCV', 'handleOrderBook', 'handleOrderUpdate', 'handlePing', 'handlePong', 'handlePositions', 'handleSubscribe', 'handleTicker', 'handleTickers', 'handleTrade', 'handleUnSubscription' ],
    woofipro: [ 'handleAuth', 'handleBalance', 'handleBidAsk', 'handleOHLCV', 'handleOrderBook', 'handleOrderUpdate', 'handlePing', 'handlePong', 'handlePositions', 'handleSubscribe', 'handleTicker', 'handleTickers', 'handleTrade' ],
    xt: [ 'handleBalance', 'handleErrorMessage', 'handleFundingRate', 'handleMyTrades', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handlePosition', 'handleTicker', 'handleTickers', 'handleTrade' ],
};
const WS_HANDLER_IDICT_MESSAGE: Record<string, string[]> = {
    aster: [ 'handleBalanceAndPosition', 'handleBidAsk', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handlePositions', 'handleTicker', 'handleTrade' ],
    bingx: [ 'handleUnSubscription' ],
    deepcoin: [ 'handleUnSubscription', 'handleOrderBookMessage' ],
    htx: [ 'handleUnSubscription' ],
    hyperliquid: [ 'handleMyTradesUnsubscription', 'handleOHLCVUnsubscription', 'handleOrderBookUnsubscription', 'handleOrderUnsubscription', 'handlePositionsUnsubscription', 'handleSpotBalanceUnsubscription', 'handleTickerUnsubscription', 'handleTickersUnsubscription', 'handleTradesUnsubscription' ],
    independentreserve: [ 'handleHeartbeat', 'handleOrderBook', 'handleSubscriptions', 'handleTrades' ],
    modetrade: [ 'handleAuth', 'handleBalance', 'handleBidAsk', 'handleOHLCV', 'handleOrderBook', 'handleOrderUpdate', 'handlePing', 'handlePong', 'handlePositions', 'handleSubscribe', 'handleTicker', 'handleTickers', 'handleTrade' ],
    myriad: [ 'handleOrder', 'handleOrderBook', 'handlePosition', 'handleTicker', 'handleTrades' ],
    ndax: [ 'handleOHLCV', 'handleOrderBook', 'handleSubscriptionStatus', 'handleTicker', 'handleTrades', 'handleOrderBookSubscription' ],
    pacifica: [ 'handleMyTradesUnsubscription', 'handleOHLCVUnsubscription', 'handleOrderBookUnsubscription', 'handleOrderUnsubscription', 'handleTickersUnsubscription', 'handleTradesUnsubscription' ],
    poloniex: [ 'handleBalance', 'handleMyTrades', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handleTicker', 'handleTrade' ],
    upbit: [ 'handleBalance', 'handleMyOrder', 'handleOHLCV', 'handleOrder', 'handleOrderBook', 'handleTicker', 'handleTrades' ],
    xt: [ 'handleUnSubscription' ],
    binance: [ 'handleOrderBookMessage', 'handleOrderBook', 'handleOrderBookSubscription' ],
    bittrade: [ 'handleOrderBookMessage' ],
    bitvavo: [ 'handleOrderBookMessage' ],
    okx: [ 'handleOrderBookMessage' ],
    woo: [ 'handleOrderBookMessage' ],
    bittrade: [ 'handleOrderBookSubscription' ],
    kucoin: [ 'handleOrderBookSubscription' ],
    woo: [ 'handleOrderBookSubscription' ],
};
WS_HANDLER_IDICT_MESSAGE.binance.push ('handleOrder');
WS_HANDLER_IDICT_MESSAGE.modetrade.push ('handleOrder');
WS_HANDLER_IDICT_MESSAGE.binance.push ('handleBalanceWs');
const GLOBAL_WRAPPER_FILE = './cs/ccxt/base/Exchange.Wrappers.cs';
const GLOBAL_TRADING_WRAPPER_FILE = './cs/ccxt/base/Exchange.TradingWrappers.cs';
const BASE_TRADING_METHODS_FILE = './cs/ccxt/base/Exchange.TradingMethods.cs';
const EXCHANGE_WRAPPER_FOLDER = './cs/ccxt/wrappers/'
const WS_CLASS_ALIAS_FILE = './cs/ccxt/ws/Exchange.WsAliases.cs'
const PREDICTION_CLASS_ALIAS_FILE = './cs/ccxt/base/Exchange.PredictionAliases.cs'
const PREDICTION_WS_CLASS_ALIAS_FILE = './cs/ccxt/base/Exchange.PredictionWsAliases.cs'
const ERRORS_FILE = './cs/ccxt/base/Exchange.Errors.cs';
const BASE_METHODS_FILE = './cs/ccxt/base/Exchange.BaseMethods.cs';
const SAFE_COLLECTION_HELPER_TYPES: Record<string, string> = { 'safeDict': 'IDictionary<string, object>', 'safeDict2': 'IDictionary<string, object>', 'safeDictN': 'IDictionary<string, object>', 'safeList': 'List<object>', 'safeList2': 'List<object>', 'safeListN': 'List<object>', };
const CSHARP_MEMBER_SIGNATURE = /^\s*(?:public|private|protected|internal)\b/;
const CSHARP_TYPE_TOKEN = '[A-Za-z_][\\w.]*(?:<[^<>]*(?:<[^<>]*>)?[^<>]*>)?(?:\\?)?(?:\\[\\])?';
const CSHARP_TYPED_BINDING = new RegExp ('^\\s*(' + CSHARP_TYPE_TOKEN + ')\\s+([A-Za-z_]\\w*)\\s*(?:=\\s*(.*))?$');
const CSHARP_BARE_DECLARATION = new RegExp ('^\\s*(' + CSHARP_TYPE_TOKEN + ')\\s+([A-Za-z_]\\w*)\\s*;\\s*$');
const CSHARP_NON_TYPES = new Set ([ 'return', 'if', 'else', 'for', 'foreach', 'while', 'using', 'new',
    'lock', 'case', 'break', 'throw', 'await', 'yield', 'switch', 'do', 'try', 'catch', 'finally',
    'continue', 'goto', 'in', 'is', 'static', 'public', 'private', 'protected', 'internal', 'class',
    'namespace', 'delegate', 'event', 'params', 'checked', 'unchecked', 'from', 'where', 'select' ]);
const CSHARP_LIST_TYPE_RECEIVER = /^(?:IList|IReadOnlyList|List)</;
const CSHARP_LIST_RECEIVER_CALL = /getArrayLength\(([A-Za-z_]\w*)\)|\(\(IList<object>\)([A-Za-z_]\w*)\)\.(ToArray|First|Last)\(\)/g;
const CSHARP_IDENTITY_LIST_CAST = /\(\(IList<object>\)\s*([A-Za-z_]\w*)\s*\)(\.Add\(|\[|\.ToArray\(\)|\.First\(\)|\.Last\(\))/g;
const CSHARP_ORDERBOOK_CACHE_CAST = /\(\(IList<object>\)(?:\(IList<object>\))?\(+([A-Za-z_]\w*) as ccxt\.pro\.OrderBook\)\.cache\)+\.Add\(/g;
function findCSharpMethodSpan (body: string, name: string): { start: number, end: number, method: string } | undefined {
    const sigRe = new RegExp ('\\n([ \\t]*)public [^\\n]*\\b' + name + '\\s*\\(');
    const m = sigRe.exec (body);
    if (!m) { return undefined; }
    const start = m.index; // the '\n' just before the signature line
    let depth = 0;
    let end = body.indexOf ('{', m.index + m[0].length - 1);
    for (; end < body.length; end++) { const c = body[end]; if (c === '{') { depth++; } else if (c === '}') { depth--; if (depth === 0) { end++; break; } } }
    return { start, end, method: body.substring (start, end) };
}
const EXCHANGES_FOLDER = './cs/ccxt/exchanges/';
const EXCHANGES_WS_FOLDER = './cs/ccxt/exchanges/pro/';
const EXCHANGES_PREDICTION_FOLDER = './cs/ccxt/exchanges/prediction/';
const EXCHANGE_PREDICTION_WRAPPER_FOLDER = './cs/ccxt/wrappers/prediction/';
const EXCHANGES_PREDICTION_WS_FOLDER = './cs/ccxt/exchanges/prediction/pro/';
const BASE_TESTS_FOLDER = './cs/tests/Generated/Base';
const BASE_TESTS_FILE =  './cs/tests/Generated/TestMethods.cs';
const EXCHANGE_BASE_FOLDER = './cs/tests/Generated/Exchange/Base/';
const EXCHANGE_GENERATED_FOLDER = './cs/tests/Generated/Exchange/';
function csharpWorkerThreads () { const requested = Number (process.env.CCXT_TRANSPILE_PROCESSES); if (requested > 0) { return Math.min (requested, 3); } return Math.max (1, Math.min (2, os.availableParallelism ())); }
interface CsharpRuntimeDecl { ret: string, params: { type: string, name: string }[], body: string }
const CSHARP_RUNTIME_BASE_DIR = resolve (__dirname, '..', 'cs', 'ccxt', 'base')
const CSHARP_RUNTIME_BOOK_FILE = resolve (__dirname, '..', 'cs', 'ccxt', 'ws', 'OrderBook.cs')
const CSHARP_RUNTIME_DECL_RE = /^\s*public\s+(?:(?:static|async|virtual|override|new|sealed|abstract|extern|unsafe)\s+)*([\w<>,.?\[\]]+(?:\s+[\w<>,.?\[\]]+)*?)\s+([A-Za-z_]\w*)\s*\((.*)\)\s*(?:\{.*|=>.*)?$/
let csharpRuntimeBaseDecls: Map<string, CsharpRuntimeDecl[]> | undefined
let csharpRuntimeBookDecls: Map<string, CsharpRuntimeDecl[]> | undefined
let csharpOwnDeclsCache: { content: string, decls: Map<string, CsharpRuntimeDecl[]> } | undefined
function csharpNormalizeDeclaredType (type: string): string { return type.replace (/\blong\b/g, 'Int64').replace (/\s+/g, ' ').trim () }
let csharpDeclaredBaseFieldTypesCache: { [name: string]: string } | undefined
let csharpDeclaredUniqueMethodsCache: string[] | undefined
const CSHARP_BASE_FIELD_DECLARATION = /^\s*public\s+(?!static\b|virtual\b|override\b|async\b|class\b)([A-Za-z_][\w<>,. ?]*?)\s+([A-Za-z_]\w*)\s*(?:\{|=|;)/
function csharpDeclaredBaseFieldTypes (): { [name: string]: string } {
    if (csharpDeclaredBaseFieldTypesCache !== undefined) { return { ...csharpDeclaredBaseFieldTypesCache } }
    const table: { [name: string]: string } = {}
    const seen = new Set<string> ()
    let content = ''
    try {
        content = fs.readFileSync (join (CSHARP_RUNTIME_BASE_DIR, 'Exchange.Options.cs'), 'utf8')
    } catch (e) {
        content = '' // a checkout without the hand-written base: nothing is declared
    }
    for (const line of content.split ('\n')) {
        const match = CSHARP_BASE_FIELD_DECLARATION.exec (line)
        if (match === null) { continue }
        if (seen.has (match[2])) {
            delete table[match[2]]
            continue
        }
        seen.add (match[2])
        table[match[2]] = match[1].trim ().replace (/\s*,\s*/g, ', ')
    }
    csharpDeclaredBaseFieldTypesCache = table
    return { ...table }
}
function csharpDeclaredUniqueMethods (): string[] {
    if (csharpDeclaredUniqueMethodsCache !== undefined) { return csharpDeclaredUniqueMethodsCache.slice () }
    const root = resolve (__dirname, '..', 'ts', 'src')
    if (resolve (process.cwd (), 'ts', 'src') === root) {
        csharpDeclaredUniqueMethodsCache = csharpCorpusUniqueMethods ()
        return csharpDeclaredUniqueMethodsCache.slice ()
    }
    const counts = new Map<string, number> ()
    const annotated = new Set<string> ()
    const declaration = /^[ \t]+((?:(?:public|protected|private|override|async|static)\s+)*)([A-Za-z_$][\w$]*)\s*\((?:[^()]|\([^()]*\))*\)\s*(?::\s*([^{;=]+?)\s*)?\{/gm
    const walk = (dir: string) => {
        for (const entry of fs.readdirSync (dir, { withFileTypes: true })) {
            const full = join (dir, entry.name)
            if (entry.isDirectory ()) {
                if (entry.name !== 'node_modules') walk (full)
                continue
            }
            const text = isTsIndexSource (entry.name) ? readTsIndexSource (full) : undefined
            for (const m of text !== undefined ? text.matchAll (declaration) : []) {
                counts.set (m[2], (counts.get (m[2]) ?? 0) + 1)
                const asyncOk = /\basync\b/.test (m[1]) === /^Promise\b/.test (m[3] ?? '')
                if (m[3] && asyncOk && !/\boverride\b/.test (m[1]) && !/[\\/](base|test)[\\/]/.test (full)) annotated.add (m[2])
            }
        }
    }
    try {
        walk (root)
    } catch (e) {
        annotated.clear () // no corpus: nothing proves
        if (fs.existsSync (root)) { throw e }
    }
    csharpDeclaredUniqueMethodsCache = [ ...annotated ].filter ((name) => counts.get (name) === 1).sort ()
    return csharpDeclaredUniqueMethodsCache.slice ()
}
function csharpScanDeclarations (lines: string[]): Map<string, CsharpRuntimeDecl[]> {
    const out = new Map<string, CsharpRuntimeDecl[]> ()
    for (let i = 0; i < lines.length; i++) {
        const sig = CSHARP_RUNTIME_DECL_RE.exec (lines[i])
        if (sig === null) { continue }
        const params: { type: string, name: string }[] = []
        let nesting = 0
        let current = ''
        const parts: string[] = []
        for (const ch of sig[3]) {
            nesting += (ch === '<') ? 1 : ((ch === '>') ? -1 : 0)
            if ((ch === ',') && (nesting === 0)) {
                parts.push (current)
                current = ''
            } else {
                current += ch
            }
        }
        parts.push (current)
        for (const part of parts) {
            const tokens = part.split ('=')[0].trim ().split (/\s+/)
            if (tokens.length >= 2) { params.push ({ type: csharpNormalizeDeclaredType (tokens.slice (0, -1).join (' ')), name: tokens[tokens.length - 1] }) }
        }
        const body: string[] = []
        if (/\{\s*$/.test (lines[i]) || ((i + 1 < lines.length) && (lines[i + 1].trim () === '{'))) {
            let depth = 0
            for (let j = /\{\s*$/.test (lines[i]) ? i : i + 1; (j < lines.length) && (j < i + 80); j++) {
                const text = lines[j].replace (/\/\/.*$/, '').trim ()
                if (text !== '') { body.push (text) }
                depth += (text.match (/\{/g) ?? []).length - (text.match (/\}/g) ?? []).length
                if (depth <= 0) { break }
            }
        }
        const list = out.get (sig[2]) ?? []
        list.push ({ ret: csharpNormalizeDeclaredType (sig[1]), params, body: body.join (' ') })
        out.set (sig[2], list)
    }
    return out
}
function csharpRuntimeDeclarations (): Map<string, CsharpRuntimeDecl[]> {
    if (csharpRuntimeBaseDecls === undefined) {
        const lines: string[] = []
        for (const name of fs.readdirSync (CSHARP_RUNTIME_BASE_DIR).filter ((n) => n.endsWith ('.cs') && n !== 'Exchange.BaseMethods.cs').sort ()) {
            lines.push (...fs.readFileSync (join (CSHARP_RUNTIME_BASE_DIR, name), 'utf8').split ('\n'))
        }
        csharpRuntimeBaseDecls = csharpScanDeclarations (lines)
    }
    return csharpRuntimeBaseDecls
}
function csharpBookLimitReturnsSelf (): boolean {
    if (csharpRuntimeBookDecls === undefined) {
        const lines = fs.readFileSync (CSHARP_RUNTIME_BOOK_FILE, 'utf8').split ('\n')
        const scanned = csharpScanDeclarations (lines)
        const implementations = (scanned.get ('limit') ?? []).filter ((d) => d.ret === 'IOrderBook' && d.params.length === 0)
        const declared = lines.some ((line) => /^\s*IOrderBook limit\(\);\s*$/.test (line))
        csharpRuntimeBookDecls = (declared && implementations.length > 0 && implementations.every ((d) => /return this; \}$/.test (d.body))) ? new Map ([ [ 'limit', implementations ] ]) : new Map ()
    }
    return csharpRuntimeBookDecls.has ('limit')
}
const CSHARP_IDENTITY_FROM_HELPERS: Record<string, string> = { 'FromDict': 'Dictionary<string, object>', 'FromInt64': 'Int64', 'FromStringValue': 'string', 'FromStringList': 'List<string>', }
function csharpHelperIsIdentity (helper: string, type: string): boolean {
    const name = helper.replace (/^ccxt\.BaseExchange\./, '')
    return Object.prototype.hasOwnProperty.call (CSHARP_IDENTITY_FROM_HELPERS, name) && (CSHARP_IDENTITY_FROM_HELPERS[name] === type)
}
function csharpDeclaredOperandType (value: string, content: string, methodLines: string[]): string {
    const lines = methodLines.filter ((line) => line !== null)
    if (/^[A-Za-z_]\w*$/.test (value)) {
        const masked = lines.map (csharpHelperMaskLine)
        const bound: string[] = []
        for (const line of masked) {
            const declaration = csharpHelperDeclarationOfLine (line)
            if ((declaration !== undefined) && (declaration.name === value)) { bound.push (csharpNormalizeDeclaredType (declaration.type)) }
            else {
                const multi = /^[ ]*([A-Za-z_][\w<>,.\[\]]*(?:[ ][A-Za-z_][\w<>,.\[\]]*)*)[ ]+([A-Za-z_]\w*)[ ]*=[ ]*[^;]*\{[ ]*$/.exec (line)
                if ((multi !== null) && (multi[2] === value)) {
                    const mType = multi[1].trim ()
                    if (!CSHARP_HELPER_KEYWORDS_SET.has (mType.split (' ')[0]) && (CSHARP_HELPER_TYPE_RE.test (mType) || CSHARP_HELPER_NESTED_TYPE_RE.test (mType))) {
                        bound.push (csharpNormalizeDeclaredType (mType))
                    }
                }
            }
            const implicit = /^\s*var\s+(\w+)\s*=/.exec (line)
            if ((implicit !== null) && (implicit[1] === value)) { bound.push ('var') }
            const each = /^\s*foreach\s*\(\s*[\w<>,.?\[\] ]+?\s+(\w+)\s+in\b/.exec (line)
            if ((each !== null) && (each[1] === value)) { bound.push ('foreach') }
        }
        const param = csharpHelperSignatureParams (masked, 0)[value]
        if (param !== undefined) { bound.push (csharpNormalizeDeclaredType (param)) }
        return (bound.length === 1) ? bound[0] : ''
    }
    if (/^new Dictionary<string, object>\s*\(\s*\)\s*\{\s*\}$/.test (value)) { return 'Dictionary<string, object>' }
    const call = /^this\.([A-Za-z_]\w*)\(/.exec (value)
    if ((call === null) || (csharpMatchingClose (value, call[0].length - 1, '(', ')', '"') !== value.length - 1)) { return '' }
    if (call[1] === 'parseToInt') { return 'Int64?' }
    if (call[1] === 'safeDict') { return 'IDictionary<string, object>' }
    if (call[1] === 'safeMarketStructure' || call[1] === 'assignDefaultDepositWithdrawFees' || call[1] === 'parseDepositWithdrawFee' || call[1] === 'parseIsolatedBorrowRates' || call[1] === 'parsePredictionOpenInterest' || call[1] === 'parseADLRank' || call[1] === 'parseAccount' || call[1] === 'parseLedgerEntry') {
        return 'Dictionary<string, object>'
    }
    if (call[1] === 'extend' || call[1] === 'indexBy') {
        let depth = 0, inStr = false, argEnd = value.length - 1;
        for (let k = call[0].length; k < value.length - 1; k++) {
            const ch = value[k];
            if (inStr) { if (ch === '\\') { k++; } else if (ch === '"') { inStr = false; } }
            else if (ch === '"') { inStr = true; }
            else if (ch === '(' || ch === '[' || ch === '{') { depth++; }
            else if (ch === ')' || ch === ']' || ch === '}') { depth--; }
            else if (ch === ',' && depth === 0) { argEnd = k; break; }
        }
        const arg0 = value.slice (call[0].length, argEnd).trim ();
        if (call[1] === 'extend') {
            const arg0Type = csharpDeclaredOperandType (arg0, content, methodLines);
            if (arg0Type === 'Dictionary<string, object>' || arg0Type === 'IDictionary<string, object>') { return 'Dictionary<string, object>'; }
        } else if (arg0.startsWith ('this.filterByArray(')) {
            return 'Dictionary<string, object>';
        }
    }
    if (COLLECTION_RETURN_DICT_METHODS.includes (call[1])) { return 'Dictionary<string, object>' }
    const colRet = (Object.prototype.hasOwnProperty.call (CSHARP_COLLECTION_RETURN_METHODS, call[1]) ? CSHARP_COLLECTION_RETURN_METHODS[call[1]] : undefined)
        ?? (Object.prototype.hasOwnProperty.call (CSHARP_WS_ROW_BUILDER_RETURNS, call[1]) ? CSHARP_WS_ROW_BUILDER_RETURNS[call[1]] : undefined);
    if (colRet !== undefined) { return colRet }
    if ((csharpOwnDeclsCache === undefined) || (csharpOwnDeclsCache.content !== content)) { csharpOwnDeclsCache = { content, decls: csharpScanDeclarations (content.split ('\n')) } }
    const types = new Set<string> ()
    for (const d of (csharpRuntimeDeclarations ().get (call[1]) ?? []).concat (csharpOwnDeclsCache.decls.get (call[1]) ?? [])) { types.add (d.ret) }
    return (types.size === 1) ? Array.from (types)[0] : ''
}
function csharpNativeCoreConversion (helper: string, value: string, content: string, methodLines: string[]): string {
    const name = helper.replace (/^ccxt\.BaseExchange\./, '')
    const operand = csharpDeclaredOperandType (value, content, methodLines)
    if (name === 'ToInt64Value') {
        if (value === 'null') { return '0' }
        return (operand === 'Int64') ? value : ((operand === 'Int64?') ? value + ' ?? 0' : '')
    }
    if (name === 'ToStringValue') {
        return ((operand === 'string') || (operand === 'string?')) ? value : ''
    }
    if (name === 'ToStringList') {
        return (operand === 'List<string>') ? value : ''
    }
    if (name === 'ToOrderBookSnapshot' || name === 'ToPredictionOrderBookSnapshot') {
        const isPred = (name === 'ToPredictionOrderBookSnapshot')
        const wrap = (expr: string) => isPred ? ('new ccxt.PredictionOrderBook(' + expr + ')') : expr
        const limit = /^(?:\(([A-Za-z_]\w*) as (?:ccxt\.pro\.)?IOrderBook\)|([A-Za-z_]\w*))\.limit\(\)$/.exec (value)
        if (limit !== null && csharpBookLimitReturnsSelf ()) {
            if (limit[1] !== undefined) {
                if (!isPred) { return value + '.Copy()' }
                const recv = csharpDeclaredOperandType (limit[1], content, methodLines)
                if (recv === 'ccxt.pro.IOrderBook' || recv === 'IOrderBook') { return wrap (limit[1] + '.limit().Copy()') }
            } else {
                const recv = csharpDeclaredOperandType (limit[2], content, methodLines)
                if (recv === 'ccxt.pro.IOrderBook' || recv === 'IOrderBook') { return wrap (value + '.Copy()') }
            }
        }
        if (operand === 'ccxt.pro.IOrderBook' || operand === 'IOrderBook') { return wrap (value + '?.Copy()') }
        const typedWatch = /^await this\.(?:watch|watchMultiple)<(?:ccxt\.pro\.)?IOrderBook>\(/.exec (value)
        if (typedWatch !== null && csharpMatchingClose (value, typedWatch[0].length - 1, '(', ')', '"') === value.length - 1) {
            return wrap ('(' + value + ')?.Copy()')
        }
        return ''
    }
    const nativeStruct = CSHARP_NATIVE_STRUCT_TO[name]
    if (nativeStruct !== undefined) {
        if (operand === 'Dictionary<string, object>' || operand === 'IDictionary<string, object>') {
            return 'new ccxt.' + nativeStruct + '(' + value + ')'
        }
        const dictLit = lowerNativeDictLiteral (value)
        if (dictLit !== '') {
            return 'new ccxt.' + nativeStruct + '(' + dictLit + ')'
        }
        if (name === 'ToMarketInterface' && value === 'null') {
            return 'new ccxt.MarketInterface(null)'
        }
    }
    return ''
}
const CSHARP_NATIVE_STRUCT_TO: Record<string, string> = {
    'ToCrossBorrowRate': 'CrossBorrowRate',
    'ToCrossBorrowRates': 'CrossBorrowRates',
    'ToCurrencies': 'Currencies',
    'ToGreeks': 'Greeks',
    'ToIsolatedBorrowRate': 'IsolatedBorrowRate',
    'ToLastPrices': 'LastPrices',
    'ToLeverages': 'Leverages',
    'ToMarginModes': 'MarginModes',
    'ToMarginModification': 'MarginModification',
    'ToOption': 'Option',
    'ToOptionChain': 'OptionChain',
    'ToOrderBooks': 'OrderBooks',
    'ToPredictionEvent': 'PredictionEvent',
    'ToPredictionPosition': 'PredictionPosition',
    'ToADL': 'ADL',
    'ToAccount': 'Account',
    'ToDepositWithdrawFee': 'DepositWithdrawFee',
    'ToIsolatedBorrowRates': 'IsolatedBorrowRates',
    'ToLedgerEntry': 'LedgerEntry',
    'ToMarketInterface': 'MarketInterface',
    'ToPredictionOpenInterest': 'PredictionOpenInterest',
    'ToPredictionTradingFee': 'PredictionTradingFee',
    'ToPredictionTicker': 'PredictionTicker',
}
const CSHARP_RET_TARGETS = [ 'Dictionary<string, object>', 'List<Dictionary<string, object>>' ]
const CSHARP_RET_ROOT = resolve (__dirname, '..', 'cs', 'ccxt')
const CSHARP_RET_API_METHOD = /^\s*public async Task<(.+)> (\w+) \(object parameters = null\)/
const CSHARP_RET_SIGNATURE = /^\s*(?:public|private|protected|internal)\s+(?:static\s+|async\s+|virtual\s+|override\s+|new\s+|sealed\s+)*([\w<>,.?\[\]\s]+?)\s+([A-Za-z_]\w*)(?:<T>)?\s*\(/
const CSHARP_RET_DECLARATION = /^\s*(var|object|string\??|bool\??|double\??|Int64\??|int\??|I?List<[\w<>,.? ]*>|I?Dictionary<[\w<>,.? ]*>|ccxt\.[\w.<>?]+)\s+([A-Za-z_]\w*)\s*(?:=[^=]|;)/
const CSHARP_RET_FOREACH = /^\s*foreach\s*\(\s*([\w<>,.?\s]+?)\s+([A-Za-z_]\w*)\s+in\b/
const CSHARP_RET_IDENTIFIER = /^[A-Za-z_]\w*$/
const CSHARP_RET_CALL = /^(await\s+)?(this|base)\.([A-Za-z_]\w*)\s*\(/
const CSHARP_RET_BARE_CALL = /^(await\s+)?([A-Za-z_]\w*)\s*\(/
const csharpRetApiTables = new Map<string, Map<string, string> | undefined> ()
const csharpRetSameFileSignatures = new Map<string, Map<string, Set<string>>> ()
let csharpRetBaseSignatures: Map<string, Set<string>> | undefined
function csharpRetVenue (content: string): string {
    const match = /^\s*public (?:partial )?class (\w+)/m.exec (content)
    return (match === null) ? '' : match[1]
}
function csharpRetApiTable (venue: string, prediction: boolean): Map<string, string> | undefined {
    if (venue === '') { return undefined }
    const key = (prediction ? 'prediction:' : 'root:') + venue
    if (csharpRetApiTables.has (key)) { return csharpRetApiTables.get (key) }
    const predictionFile = join (CSHARP_RET_ROOT, 'api', 'prediction', venue + '.cs')
    const rootFile = join (CSHARP_RET_ROOT, 'api', venue + '.cs')
    const candidates = prediction ? [ predictionFile, rootFile ] : [ rootFile, predictionFile ]
    let table: Map<string, string> | undefined
    for (const file of candidates) {
        let text
        try {
            text = fs.readFileSync (file, 'utf8')
        } catch (e) {
            continue // hand-written venue or a checkout without the generated api tree
        }
        table = new Map ()
        for (const line of text.split ('\n')) {
            const match = CSHARP_RET_API_METHOD.exec (line)
            if ((match !== null) && (match[1] !== 'object')) { table.set (match[2], match[1]) }
        }
        break
    }
    csharpRetApiTables.set (key, table)
    return table
}
function csharpRetIndexSignatures (index: Map<string, Set<string>>, text: string): Map<string, Set<string>> {
    for (const line of text.split ('\n')) {
        const match = CSHARP_RET_SIGNATURE.exec (line)
        if (match !== null) { index.set (match[2], (index.get (match[2]) ?? new Set<string> ()).add (match[1].trim ())) }
    }
    return index
}
function csharpRetBaseIndex (): Map<string, Set<string>> {
    if (csharpRetBaseSignatures !== undefined) { return csharpRetBaseSignatures }
    const index = new Map<string, Set<string>> ()
    let files: string[] = []
    try { files = fs.readdirSync (join (CSHARP_RET_ROOT, 'base')).filter ((f) => f.endsWith ('.cs')) } catch (e) { files = [] }
    for (const file of files) {
        let text
        try { text = fs.readFileSync (join (CSHARP_RET_ROOT, 'base', file), 'utf8') } catch (e) { continue }
        if (text.indexOf ('IT IS GENERATED AND WILL BE OVERWRITTEN') !== -1) { continue }
        csharpRetIndexSignatures (index, text)
    }
    csharpRetBaseSignatures = index
    return index
}
function csharpRetSameFileIndex (content: string): Map<string, Set<string>> {
    const cached = csharpRetSameFileSignatures.get (content)
    if (cached !== undefined) { return cached }
    const index = csharpRetIndexSignatures (new Map<string, Set<string>> (), content)
    if (csharpRetSameFileSignatures.size > 64) { csharpRetSameFileSignatures.clear () }
    csharpRetSameFileSignatures.set (content, index)
    return index
}
function csharpRetDeclaredReturnTypes (content: string, name: string): string[] {
    const sameFile = csharpRetSameFileIndex (content)
    const found = sameFile.get (name) ?? sameFile.get (name.charAt (0).toLowerCase () + name.slice (1)) ?? csharpRetBaseIndex ().get (name)
    return [ ...(found ?? []) ]
}
function csharpRetUnwrapTask (type: string): string {
    const match = /^Task<(.+)>$/.exec (type)
    return (match === null) ? type : match[1]
}
function csharpRetSplitParams (plist: string): string[] {
    const out: string[] = []
    let depth = 0
    let current = ''
    for (const ch of plist) {
        if ((ch === '<') || (ch === '(') || (ch === '[')) { depth += 1 } else if ((ch === '>') || (ch === ')') || (ch === ']')) { depth -= 1 }
        if ((ch === ',') && (depth === 0)) {
            out.push (current)
            current = ''
            continue
        }
        current += ch
    }
    out.push (current)
    return out.filter ((p) => p.trim () !== '')
}
function csharpRetMethodBindings (methodLines: string[]): Map<string, string[]> {
    const bindings = new Map<string, string[]> ()
    const add = (name: string, type: string) => bindings.set (name, (bindings.get (name) ?? []).concat (type))
    for (let i = 0; i < methodLines.length; i++) {
        const line = methodLines[i]
        const trimmed = line.trimStart ()
        if ((i > 0) && (trimmed.startsWith ('//') || trimmed.startsWith ('*'))) { continue }
        const declaration = CSHARP_RET_DECLARATION.exec (line)
        if (declaration !== null) {
            add (declaration[2], declaration[1].trim ())
            continue
        }
        const loop = CSHARP_RET_FOREACH.exec (line)
        if (loop !== null) { add (loop[2], loop[1].trim ()) }
    }
    const signature = (methodLines.length > 0) ? methodLines[0] : ''
    const open = signature.indexOf ('(')
    const close = signature.lastIndexOf (')')
    if ((open !== -1) && (close > open)) {
        for (const param of csharpRetSplitParams (signature.substring (open + 1, close))) {
            const decl = param.split ('=')[0].trim ().split (/\s+/)
            if (decl.length >= 2) { add (decl[decl.length - 1], decl.slice (0, -1).join (' ')) }
        }
    }
    return bindings
}
function csharpReturnIsAlreadyTyped (expr: string, targetType: string, content: string, methodLines: string[], prediction = false): boolean {
    const structReturnTyped = structReturnIsTyped (expr, targetType, methodLines); if (structReturnTyped !== undefined) return structReturnTyped
    const outcomeReturnTyped = outcomeReturnIsTyped (expr, targetType); if (outcomeReturnTyped !== undefined) return outcomeReturnTyped
    const idictReturnTyped = idictReturnIsTyped (expr, targetType, methodLines); if (idictReturnTyped !== undefined) return idictReturnTyped
    if (CSHARP_RET_TARGETS.indexOf (targetType) === -1) { return false }
    const value = expr.trim ()
    if (value === '') { return false }
    if (value === 'null' || value.startsWith ('new ' + targetType)) return true;
    if (/^this\.[A-Za-z_]\w*$/.test (value) && (CSHARP_INOP_DICT_FIELDS[value.slice (5)] === targetType) && (targetType === 'Dictionary<string, object>')) { return true }
    const sorted = /^(?:this|base)\.sortBy\(([A-Za-z_]\w*), [^()]*\)$/.exec (value)
    if ((sorted !== null) && (targetType === 'List<Dictionary<string, object>>')) {
        const types = csharpRetMethodBindings (methodLines).get (sorted[1])
        return (types !== undefined) && (types.length === 1) && (types[0] === targetType)
    }
    const filtered = /^this\.(?:filterBySinceLimit|filterBySymbolSinceLimit|filterByCurrencySinceLimit)\(([A-Za-z_]\w*), [^()]*(?:\([^()]*\)[^()]*)*\)$/.exec (value)
    if ((filtered !== null) && (targetType === 'List<Dictionary<string, object>>')) {
        const types = csharpRetMethodBindings (methodLines).get (filtered[1])
        if ((types !== undefined) && (types.length === 1) && (types[0] === targetType)) { return true }
    }
    const filteredReturnTyped = filteredReturnIsTyped (value, targetType, methodLines); if (filteredReturnTyped !== undefined) return filteredReturnTyped
    const call = CSHARP_RET_CALL.exec (value) ?? CSHARP_RET_BARE_CALL.exec (value)
    if (call !== null) {
        const awaited = call[1] !== undefined
        const name = (call.length === 4) ? call[3] : call[2]
        if (awaited) {
            const api = csharpRetApiTable (csharpRetVenue (content), prediction)
            if ((api !== undefined) && api.has (name)) { return api.get (name) === targetType }
        }
        const declared = csharpRetDeclaredReturnTypes (content, name)
        if (declared.length !== 1) { return false }
        return (awaited ? csharpRetUnwrapTask (declared[0]) : declared[0]) === targetType
    }
    if (CSHARP_RET_IDENTIFIER.test (value)) {
        const bindings = csharpRetMethodBindings (methodLines)
        const types = bindings.get (value)
        return (types !== undefined) && (types.length === 1) && (types[0] === targetType)
    }
    return false
}
function csharpReturnIdentitySelfTest (): string[] {
    const pad = '    '
    const wrap = (lines: string[]) => [ 'public class Test {', pad + 'public virtual Dictionary<string, object> helper(object value = null)', pad + '{', pad + pad + 'return null;', pad + '}', pad + 'public async override Task<Dictionary<string, object>> f(object parameters = null)', pad + '{' ].concat (lines, [ pad + '}', '}' ]).join ('\n')
    const text = wrap ([
        pad + pad + 'object boxed = null;',
        pad + pad + 'Dictionary<string, object> row = new Dictionary<string, object>() {};',
        pad + pad + 'List<Dictionary<string, object>> rows = new List<Dictionary<string, object>>() {};',
        pad + pad + 'IDictionary<string, object> iface = this.safeDict(parameters, "k");',
        pad + pad + 'foreach (var entry in new List<object>() {})',
        pad + pad + '{',
        pad + pad + pad + 'object entryCopy = entry;',
        pad + pad + '}',
    ])
    const methodLines = text.split ('\n')
    const dictionary = 'Dictionary<string, object>'
    const dictList = 'List<Dictionary<string, object>>'
    const cases: [string, string, string, boolean][] = [
        [ 'null', 'null', dictionary, true ],
        [ 'new-dict', 'new Dictionary<string, object>() {}', dictionary, true ],
        [ 'new-dictlist', 'new List<Dictionary<string, object>>() {}', dictList, true ],
        [ 'local-typed', 'row', dictionary, true ],
        [ 'local-boxed', 'boxed', dictionary, false ],
        [ 'local-interface', 'iface', dictionary, false ],
        [ 'foreach-var', 'entry', dictionary, false ],
        [ 'wrong-target', 'null', 'Int64', false ],
        [ 'unindexed-call', 'this.unknownHelper(parameters)', dictionary, false ],
        [ 'typed-call', 'this.helper(parameters)', dictionary, true ],
        [ 'awaited-typed', 'await this.f(parameters)', dictionary, true ],
        [ 'sortBy-typed-list', 'this.sortBy(rows, "timestamp")', dictList, true ],
        [ 'sortBy-boxed-list', 'this.sortBy(boxed, "timestamp")', dictList, false ],
        [ 'sortBy-dict-target', 'this.sortBy(rows, "timestamp")', dictionary, false ],
        [ 'filtered-cast-arg', 'this.filterByCurrencySinceLimit(rows,((string)code), since, limit)', dictList, true ],
        [ 'filtered-boxed-list', 'this.filterByCurrencySinceLimit(boxed,((string)code), since, limit)', dictList, false ],
        [ 'filtered-trailing', 'this.filterByCurrencySinceLimit(rows,code, since, limit).x()', dictList, false ],
        [ 'idict-interface-local', 'iface', 'IDictionary<string, object>', true ],
        [ 'idict-dictionary-local', 'row', 'IDictionary<string, object>', true ],
        [ 'idict-boxed-local', 'boxed', 'IDictionary<string, object>', false ],
        [ 'idict-list-local', 'rows', 'IDictionary<string, object>', false ],
        [ 'idict-unknown-call', 'this.unknownHelper(parameters)', 'IDictionary<string, object>', false ],
    ]
    const problems: string[] = []
    for (const [ name, expr, target, expected ] of cases) {
        const got = csharpReturnIsAlreadyTyped (expr, target, text, methodLines)
        if (got !== expected) { problems.push ('[return identity] ' + name + ' expected ' + String (expected) + ' got ' + String (got)) }
    }
    return problems
}
function csharpTypedCoreConversionSelfTest (): string[] {
    const problems: string[] = []
    const expect = (name: string, got: string | boolean, expected: string | boolean) => { if (got !== expected) { problems.push ('[RF-cs-2-d] ' + name + ' expected `' + expected + '` got `' + got + '`') } }
    expect ('identity FromDict', csharpHelperIsIdentity ('ccxt.BaseExchange.FromDict', 'Dictionary<string, object>'), true)
    expect ('identity FromInt64', csharpHelperIsIdentity ('ccxt.BaseExchange.FromInt64', 'Int64'), true)
    expect ('identity FromStringValue', csharpHelperIsIdentity ('ccxt.BaseExchange.FromStringValue', 'string'), true)
    expect ('identity wrong type', csharpHelperIsIdentity ('ccxt.BaseExchange.FromInt64', 'string'), false)
    expect ('identity ToDict', csharpHelperIsIdentity ('ccxt.BaseExchange.ToDict', 'Dictionary<string, object>'), false)
    const snapshot = 'ccxt.BaseExchange.ToOrderBookSnapshot'
    const obBody = [ 'public async override Task<ccxt.pro.IOrderBook> WatchOrderBook(string symbol, Int64? limit = null, Dictionary<string, object> parameters = null)', '{', '    ccxt.pro.IOrderBook orderbook = await this.watch<ccxt.pro.IOrderBook>(url, hash, req, hash);', '    object untyped = null;', '}' ]
    expect ('snapshot-limit', csharpNativeCoreConversion (snapshot, '(orderbook as IOrderBook).limit()', '', []), '(orderbook as IOrderBook).limit().Copy()')
    expect ('snapshot-qualified', csharpNativeCoreConversion (snapshot, '(orderbook as ccxt.pro.IOrderBook).limit()', '', []), '(orderbook as ccxt.pro.IOrderBook).limit().Copy()')
    expect ('snapshot-typed-limit', csharpNativeCoreConversion (snapshot, 'orderbook.limit()', '', obBody), 'orderbook.limit().Copy()')
    expect ('snapshot-typed-local', csharpNativeCoreConversion (snapshot, 'orderbook', '', obBody), 'orderbook?.Copy()')
    expect ('snapshot-typed-watch', csharpNativeCoreConversion (snapshot, 'await this.watch<ccxt.pro.IOrderBook>(url, hash, req, hash)', '', obBody), '(await this.watch<ccxt.pro.IOrderBook>(url, hash, req, hash))?.Copy()')
    expect ('snapshot-bare', csharpNativeCoreConversion (snapshot, 'orderbook', '', []), '')
    expect ('snapshot-untyped', csharpNativeCoreConversion (snapshot, 'untyped', '', obBody), '')
    expect ('snapshot-copy', csharpNativeCoreConversion (snapshot, '(orderbook as IOrderBook).Copy()', '', []), '')
    const predSnapshot = 'ccxt.BaseExchange.ToPredictionOrderBookSnapshot'
    expect ('snapshot-prediction-typed-as-limit', csharpNativeCoreConversion (predSnapshot, '(orderbook as IOrderBook).limit()', '', obBody), 'new ccxt.PredictionOrderBook(orderbook.limit().Copy())')
    expect ('snapshot-prediction-typed-limit', csharpNativeCoreConversion (predSnapshot, 'orderbook.limit()', '', obBody), 'new ccxt.PredictionOrderBook(orderbook.limit().Copy())')
    expect ('snapshot-prediction-typed-local', csharpNativeCoreConversion (predSnapshot, 'orderbook', '', obBody), 'new ccxt.PredictionOrderBook(orderbook?.Copy())')
    expect ('snapshot-prediction-untyped', csharpNativeCoreConversion (predSnapshot, '(untyped as IOrderBook).limit()', '', obBody), '')
    expect ('snapshot-prediction-bare', csharpNativeCoreConversion (predSnapshot, '(orderbook as IOrderBook).limit()', '', []), '')
    const body = [
        'public async override Task<Int64> FetchTime(object parameters = null)', '{', '    Int64? timestamp = this.safeInteger(response, "timestamp");',
        '    Int64 fixedTimestamp = this.safeTimestamp(response, "ts");', '    object boxed = this.safeInteger(response, "ts");', '    foreach (var row in new List<object>() {})', '    {',
        '        Int64? shadowed = null;', '    }', '    Int64? shadowed = null;', '    return ccxt.BaseExchange.ToInt64Value(timestamp);', '}',
    ]
    const int64 = (value: string) => csharpNativeCoreConversion ('ccxt.BaseExchange.ToInt64Value', value, '', body)
    expect ('int64-nullable-local', int64 ('timestamp'), 'timestamp ?? 0')
    expect ('int64-value-local', int64 ('fixedTimestamp'), 'fixedTimestamp')
    expect ('int64-object-local', int64 ('boxed'), '')
    expect ('int64-param', int64 ('parameters'), '')
    expect ('int64-multi-binding', int64 ('shadowed'), '')
    expect ('int64-milliseconds', int64 ('this.milliseconds()'), 'this.milliseconds()')
    expect ('int64-safeinteger', int64 ('this.safeInteger(response, "ts")'), 'this.safeInteger(response, "ts") ?? 0')
    expect ('int64-safetimestamp', int64 ('this.safeTimestamp(response, "ts")'), 'this.safeTimestamp(response, "ts") ?? 0')
    expect ('int64-sum-of-calls', int64 ('this.safeInteger(a, "x") + this.safeInteger(b, "y")'), '')
    expect ('int64-generated-base', int64 ('this.parseToInt(nonce)'), 'this.parseToInt(nonce) ?? 0')
    expect ('int64-literal', int64 ('null'), '0')
    const strListBody = [
        'public async virtual Task<List<string>> FetchUnderlyingAssets(object parameters = null)',
        '{',
        '    List<string> underlyings = new List<string>() {};',
        '    List<object> boxed = new List<object>() {};',
        '}',
    ]
    const strList = (value: string) => csharpNativeCoreConversion ('ccxt.BaseExchange.ToStringList', value, '', strListBody)
    expect ('strlist-local', strList ('underlyings'), 'underlyings')
    expect ('strlist-boxed', strList ('boxed'), '')
    const strBody = [
        'public async virtual Task<string> FetchAccountIdByType(object type, object parameters = null)',
        '{',
        '    string? accountId = this.safeString(parameters, "id");',
        '    object boxed = this.safeString(parameters, "id");',
        '}',
    ]
    const str = (value: string) => csharpNativeCoreConversion ('ccxt.BaseExchange.ToStringValue', value, '', strBody)
    expect ('string-local', str ('accountId'), 'accountId')
    expect ('string-object-local', str ('boxed'), '')
    expect ('string-param', str ('type'), '')
    expect ('string-safestring', str ('this.safeString(account, "id")'), 'this.safeString(account, "id")')
    expect ('string-call-tail', str ('this.safeString(a, "id") + "x"'), '')
    const ohlcvRunner = Object.create (NewTranspiler.prototype);
    ohlcvRunner.isPrediction = false;
    const twoStep = [
        '    public async override Task<List<ccxt.OHLCV>> WatchOHLCV(string symbol, string timeframe = null)',
        '    {',
        '        string timeframeVar = timeframe;',
        '        object result = await this.WatchOHLCVForSymbols(s, since, limit, parameters);',
        '        IDictionary<string, object> symbolResult = this.safeDict(result, symbol, new Dictionary<string, object>() {});',
        '        return ccxt.BaseExchange.ToOHLCVList(this.safeList(symbolResult, timeframeVar, new List<object>() {}));',
        '    }',
    ].join ('\n');
    const twoStepOut = ohlcvRunner.ohlcvDictContent (twoStep);
    expect ('ohlcv-two-step-typed-outer', twoStepOut.includes ('Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>> result = '), true);
    expect ('ohlcv-two-step-no-to', twoStepOut.includes ('ToOHLCVList'), false);
    expect ('ohlcv-two-step-typed', twoStepOut.includes ('Dictionary<string, List<ccxt.OHLCV>> symbolResult = '), true);
    const twoStepBadKey = ohlcvRunner.ohlcvDictContent (twoStep.replace ('string symbol', 'object symbol'));
    expect ('ohlcv-two-step-bad-key-kept', twoStepBadKey.includes ('object result = '), true);
    const twoStepEscape = ohlcvRunner.ohlcvDictContent (twoStep.replace ('return ', 'this.log(result);\n        return '));
    expect ('ohlcv-two-step-escape-kept', twoStepEscape.includes ('object result = '), true);
    const direct = [
        '    public async override Task<List<ccxt.OHLCV>> WatchOHLCV(string symbol, string timeframe = null)',
        '    {',
        '        string timeframeVar = timeframe;',
        '        object result = await this.WatchOHLCVForSymbols(s, since, limit, parameters);',
        '        return ccxt.BaseExchange.ToOHLCVList(getValue(getValue(result, symbol), timeframeVar));',
        '    }',
    ].join ('\n');
    const directOut = ohlcvRunner.ohlcvDictContent (direct);
    expect ('ohlcv-direct-typed-outer', directOut.includes ('Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>> result = '), true);
    expect ('ohlcv-direct-no-to', directOut.includes ('ToOHLCVList'), false);
    return problems
}
// ==== C# Transpiler Driver ====
const WS_SKIP_HANDLERS = new Set ([ 'handleMessage', 'handleTextMessage', 'handleListMessage', 'handleBinaryMessage', 'handleErrorMessage' ]);
const CS_VALUE_NULLABLE_TYPES = new Set<string> ([ 'Int64?', 'int?', 'Int32?', 'long?', 'double?', 'bool?', 'float?', 'decimal?', 'byte?', 'sbyte?', 'short?', 'ushort?', 'uint?', 'UInt32?', 'UInt64?', 'char?' ]);
const CS_SCALAR_TYPES = new Set<string> ([ 'var', 'string', 'string?', 'object', 'bool', 'bool?', 'double', 'double?', 'int', 'int?', 'long', 'long?', 'decimal', 'float', 'Int64', 'Int64?', 'char', 'byte', 'byte[]', 'uint', 'Int32', 'Int32?' ]);
const CS_KEYWORDS = new Set<string> ([ 'return', 'throw', 'await', 'new', 'else', 'if', 'while', 'switch', 'case', 'using', 'yield', 'is', 'as', 'out', 'ref', 'not', 'in', 'do', 'try', 'catch', 'for', 'foreach', 'lock', 'get', 'set', 'typeof', 'default', 'var' ]);
const CS_DECL_SKIP_KEYWORDS = new Set<string> ([ 'return', 'else', 'new', 'throw', 'await', 'case', 'in', 'is', 'as' ]);
const EXCHANGE_DICT_FIELDS = new Set<string> ([ 'has', 'balance', 'tickers', 'fundingRates', 'bidsasks', 'trades', 'ohlcvs', 'orderbooks', 'markets', 'markets_by_id', 'currencies_by_id', 'options' ]);
const ARRAY_CACHE_FIELDS = new Set<string> ([ 'this.orders', 'this.myTrades', 'this.liquidations' ]);
const EXCHANGE_STRING_FIELDS = new Set<string> ([ 'this.id', 'this.hostname', 'this.last_http_response', 'this.wsProxy', 'this.ws_proxy', 'this.wssProxy', 'this.wss_proxy' ]);
const CS_NON_NULL_NUMERIC = new Set<string> ([ 'double', 'Int64', 'int', 'long' ]);
const CS_NULLABLE_NUMERIC = new Set<string> ([ 'double?', 'Int64?', 'long?' ]);
const EMPTY_STR_MAP = new Map<string, string> ();
const ARITH_CAST_RE = /^\((double\??|Int64\??|int\??)\)(.+)$/;
const ARITH_INT_RE = /^-?\d{1,9}$/;
const ARITH_INT64_RE = /^\d{1,15}L$/;
const ARITH_DOUBLE_RE = /^\d+\.\d+$/;
const ARITH_TIME_RE = /^this\.(milliseconds|seconds)\(\)$/;
const ARITH_PARSE_INT_RE = /^this\.parseToInt\(/;
const ARITH_LEN_OR_TF_RE = /^(?:getArrayLength|this\.parseTimeframe)\([A-Za-z_]\w*\)$/;
class NewTranspiler {
    // ==== Fields, Constructor & Config ====
    piscina: Piscina | undefined;
    oldTranspiler = new OldTranspiler();
    isPrediction = false;
    currentVenue = '';
    venueParents: Record<string, string> = {};
    private _predictionBaseWritten = false;
    constructor() {
        this.setupTranspiler()
        this.pythonStandardLibraries = { 'hashlib': 'hashlib', 'math': 'math', 'json.loads': 'json', 'json.dumps': 'json', 'sys': 'sys', }
    }
    async destroy () { if (this.piscina) { await this.piscina.destroy (); this.piscina = undefined; } }
    getTranspilerConfig() {
        return {
            "verbose": false,
            "csharp": {
                "declaredBaseFieldTypes": csharpDeclaredBaseFieldTypes (),
                "uniqueMethodNames": csharpDeclaredUniqueMethods (),
                "numericArgTypes": CORE_NUMERIC_ARGS,
                "coreArgShadowCallees": CORE_ARG_SHADOW_CALLEES,
                "dictParamsMethods": PARAMETERS_ARG_TYPED_METHODS,
                "coreArgTypes": this.coreArgTypeTable (),
                "signatureArgTypes": SIGNATURE_ARG_TYPES,
                "callSiteArgTypes": this.callSiteArgTypeTable (),
                "callSiteTypedIdentifiers": CORE_ARG_CALL_SITE_TYPED_IDENTIFIERS,
                "typedCores": { "base": TYPED_CORES, "prediction": PREDICTION_TYPED_CORES, "snapshot": SNAPSHOT_CORES, "venue": VENUE_TYPED_CORES },
                "parser": {
                    "ELEMENT_ACCESS_WRAPPER_OPEN": "getValue(",
                    "ELEMENT_ACCESS_WRAPPER_CLOSE": ")",
                }
            },
        }
    }
    setupTranspiler() {
        this.transpiler = new Transpiler (this.getTranspilerConfig())
        setupCsharpPrinter (this.transpiler);
        this.patchPropertyTypes ();
    }
    patchPropertyTypes () {
        const csharpTranspiler = (this.transpiler as any)?.csharpTranspiler;
        if (!csharpTranspiler || typeof csharpTranspiler.getType !== 'function' || csharpTranspiler._propertyTypesPatched) { return; }
        const originalGetType = csharpTranspiler.getType.bind (csharpTranspiler);
        csharpTranspiler.getType = (node: any) => {
            const type = originalGetType (node);
            const replacements = csharpTranspiler.VariableTypeReplacements ?? {};
            if ((typeof type === 'string') && Object.prototype.hasOwnProperty.call (replacements, type)) { return replacements[type]; }
            return type;
        };
        csharpTranspiler._propertyTypesPatched = true;
    }
    getWsRegexes() {
        return [
            [/new (\w+)Rest\(\)/, 'new ccxt.$1()'],
            [/return await (\w+);/gm, 'return await ($1 as Exchange.Future);'],
            [/return \(\(string\?\)\(\(object\)\(await (\w+)\)\)\);/gm, 'return ((string?)((object)(await ($1 as Exchange.Future))));'],
            [/client\.subscriptions/gm, '((WebSocketClient)client).subscriptions'],
            [/Dictionary<string,object>\)client.futures/gm, 'Dictionary<string, ccxt.Exchange.Future>)client.futures'],
            [/this\.safeValue\(client\.futures,/gm, 'this.safeValue((client as WebSocketClient).futures,'],
            [/this\.safeValue\((this\.orderbooks),/gm, 'this.safeOrderBook($1,'],
            [/getValue\((this\.orderbooks),/gm, 'this.getOrderBook($1,'],
            [/Dictionary<string,object>\)this\.clients/gm, 'Dictionary<string, ccxt.Exchange.WebSocketClient>)this.clients'],
            [/(orderbook)(\.reset.+)/gm, '($1 as IOrderBook)$2'],
            [/(\w+)(\.cache)/gm, '($1 as ccxt.pro.OrderBook)$2'],
            [/((?:this\.)?\w+)(\.hashmap)/gm, '($1 as ArrayCache)$2'],
            [/(\w+)\.store\(((.+),(.+))\)/gm, '($1 as IOrderBookSide).store($2)'],
            [/(\w+)(\.storeArray\(.+\))/gm, '($1 as IOrderBookSide)$2'],
            [/(\w+)\.call\(this,(.+)\)/gm, 'DynamicInvoker.InvokeMethod($1, new object[] {$2})'],
            [/(\w+)(\.limit\(\))/gm, '($1 as IOrderBook)$2'],
            [/this\.spawn\((this\.\w+),(.+)\)/gm, 'this.spawn($1, new object[] {$2})'],
            [/this\.delay\(([^,\n]+),([^,\n]+),([^\n]+)\)/gm, 'this.delay($1, $2, new object[] {$3})'],
            [/(((?:this\.)?\w+))\.(append|getLimit)\((.+)\)/gm, 'callDynamically($1, "$3", new object[] {$4})'],
            [/(client)(\.reset.+)/gm, '((WebSocketClient)$1)$2'],
            [/\(client,/g, '(client as WebSocketClient,'],
            [/([(,]\s*)object client\b/g, '$1WebSocketClient client'],
            [/object client =/gm, 'var client ='],
            [/object future =/gm, 'var future ='],
        ]
    }
    regexAll (text: string, array: any[]) {
        for (const i in array) {
            let regex = array[i][0]
            const flags = (typeof regex === 'string') ? 'g' : undefined
            regex = new RegExp (regex, flags)
            text = text.replace (regex, array[i][1])
        }
        return text
    }
    iden(level = 1) { return '    '.repeat(level) }
    // ==== Generated Header & Imports ====
    createGeneratedHeader() { return [ "// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:", "// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code", "" ] }
    getNamespace(ws = false) { if (this.isPrediction) { return ws ? 'namespace ccxt.prediction.pro;' : 'namespace ccxt.prediction;'; } return ws ? 'namespace ccxt.pro;' : 'namespace ccxt;'; }
    getImports(file: any, ws = false) {
        const namespace = this.getNamespace (ws);
        const values = [
            namespace,
        ]
        if (this.isPrediction) {
            values.push ("using ccxt.pro;");
        }
        return values;
    }
    // ==== Base, WS & Exchange Transpilation ====
    transpileBaseMethods(baseExchangeFile: string, force = true) {
        if (skipUpToDateStage ('csharp', 'base methods', force, [ baseExchangeFile, './ts/src/base/types.ts', './exchanges.json', ], [ BASE_METHODS_FILE, BASE_TRADING_METHODS_FILE, GLOBAL_WRAPPER_FILE, GLOBAL_TRADING_WRAPPER_FILE, ])) return;
        const csharpExchangeBase = BASE_METHODS_FILE;
        const delimiter = 'METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT'
        const strippedBaseFile = writeOverloadStrippedFile (baseExchangeFile);
        const baseFile: any = this.transpiler.transpileCSharpByPath(strippedBaseFile);
        removeOverloadStrippedFile (strippedBaseFile, baseExchangeFile);
        let baseClass = baseFile.content as any;
        const exchangeTierNames = this.getExchangeTierMethodNames (baseExchangeFile);
        const droppedOnBase = [ 'loadOrderBook' ];
        const isExchangeTier = (methodName: string) => exchangeTierNames.has (methodName) && !droppedOnBase.includes (methodName);
        const allWrapperTypes = baseFile.methodsTypes || [];
        const baseTierWrapperTypes = allWrapperTypes.filter ((w: any) => !isExchangeTier (w.name));
        const exchangeTierWrapperTypes = allWrapperTypes.filter ((w: any) => isExchangeTier (w.name));
        this.createWrappers('BaseExchange', GLOBAL_WRAPPER_FILE, baseTierWrapperTypes)
        this.createWrappers('Exchange', GLOBAL_TRADING_WRAPPER_FILE, exchangeTierWrapperTypes)
        baseClass = baseClass.replace("((object)this).number = String;", "this.number = typeof(String);"); // tmp fix for c#
        baseClass = baseClass.replaceAll("((object)this).number = float;", "this.number = typeof(float);"); // tmp fix for c#
        baseClass = baseClass.replaceAll(/(\w+)(\.storeArray\(.+\))/gm, '($1 as ccxt.pro.IOrderBookSide)$2'); // tmp fix for c#
        baseClass = baseClass.replaceAll(/public virtual object setMarketsFromExchange\(object sourceExchange\)/g, 'public virtual BaseExchange setMarketsFromExchange(BaseExchange sourceExchange)');
        baseClass = baseClass.replaceAll(/public virtual object implodeHostname\(object url\)/g, 'public virtual string implodeHostname(object url)');
        baseClass = baseClass.replace(/\(object client,/gm, '(WebSocketClient client,');
        baseClass = baseClass.replace(/(object \w+) = client\.futures/gm, '$1 = (client as WebSocketClient).futures');
        baseClass = baseClass.replace(/inOp\(client\.futures, ("[^"\\]*")\)/gm, '((WebSocketClient)client).futures.ContainsKey($1)');
        baseClass = baseClass.replace(/\(\(IDictionary<string,object>\)client\.futures\)\.Remove\(/gm, '((WebSocketClient)client).futures.Remove(');
        baseClass = baseClass.replace(/Dictionary<string,object>\)client\.futures/gm, 'Dictionary<string, ccxt.Exchange.Future>)client.futures');
        baseClass = baseClass.replaceAll (/(\b\w*)RestInstance.describe/g, "(\(Exchange\)$1RestInstance).describe");
        const jsDelimiter = '// ' + delimiter
        const parts = baseClass.split (jsDelimiter)
        if (parts.length > 1) {
            const rest = parts[1];
            const exchangeClassMatch = /class Exchange\s*:\s*BaseExchange\s*\{/.exec (rest);
            let baseMethods = rest;
            let exchangeBody = '';
            if (exchangeClassMatch) {
                baseMethods = rest.substring (0, exchangeClassMatch.index); // BaseExchange methods + its closing }
                exchangeBody = rest.substring (exchangeClassMatch.index + exchangeClassMatch[0].length).replace (/\}\s*$/, ''); // Exchange class body
                for (const name of droppedOnBase) { exchangeBody = this.stripCSharpMethod (exchangeBody, name).body; }
            }
            baseMethods = this.stripCSharpMethod (baseMethods, 'checkRequiredCredentials').body;
            baseMethods = this.stripCSharpMethod (baseMethods, 'throwExactlyMatchedException').body;
            baseMethods = this.stripCSharpMethod (baseMethods, 'throwBroadlyMatchedException').body;
            const fileHeader = this.getImports(undefined).concat([ this.createGeneratedHeader().join('\n'), "public partial class BaseExchange\n{\n\n" ]).join("\n");
            const file = fileHeader + lowerCoreReturnsAndConsumers (rewriteCSharpDynamicEndpoints (this.genericFilterFamily (this.baseTierPasses (this.retypeSafeCollectionHelpers (this.dropStringTimeframeCasts ((this.finalizeCoreArgTypes (((this.typeCollectionReturns (this.typeCores (this.typeSyncCores (baseMethods), false)))))))), 'BaseExchange')), true)) + "\n";
            fs.writeFileSync (csharpExchangeBase, applyPostTuplePasses (file, csharpExchangeBase));
            log.green ('Transpiled base methods to', (csharpExchangeBase as any).yellow)
            if (exchangeClassMatch) {
                const tradingHeader = this.getImports(undefined).concat([ this.createGeneratedHeader().join('\n'), "public partial class Exchange\n{\n\n" ]).join("\n");
                const tradingFile = tradingHeader + lowerCoreReturnsAndConsumers (this.baseTierPasses (this.dropStringTimeframeCasts ((this.finalizeCoreArgTypes (((this.typeCollectionReturns (this.typeCores (this.typeSyncCores (exchangeBody), false))))))), 'Exchange')) + "\n}\n";
                fs.writeFileSync (BASE_TRADING_METHODS_FILE, applyPostTuplePasses (tradingFile, BASE_TRADING_METHODS_FILE));
                log.green ('Transpiled trading methods to', (BASE_TRADING_METHODS_FILE as any).yellow)
            }
        }
    }
    baseTierPasses (content: string, venue: string): string {
        return nativeDeclaredHelperCalls (this.dropIdentityStringCasts (this.retypeIdentifierCopies (this.stripRedundantStringCasts (this.retypePrintedReceiverCasts (this.foldIdentityStringCasts (this.nativeListHelperCalls (this.retypeParseMarketParams ((this.typeVenueNumericArgs (this.typeVenueStringArgs (content, venue)))))))))));
    }
    transpilePredictionBaseMethods (predictionBaseFile = './ts/src/base/PredictionExchange.ts', force = true) {
        const predictionBase = './cs/ccxt/base/PredictionExchange.cs';
        if (skipUpToDateStage ('csharp', 'prediction base methods', force, [ predictionBaseFile, './ts/src/base/Exchange.ts', './ts/src/base/types.ts', ], [ predictionBase ])) { return; }
        const delimiter = 'METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT'
        const baseFile: any = this.transpiler.transpileCSharpByPath(predictionBaseFile);
        let baseClass = baseFile.content as any;
        baseClass = baseClass.replaceAll(/(\w+)(\.storeArray\(.+\))/gm, '($1 as ccxt.pro.IOrderBookSide)$2');
        const jsDelimiter = '// ' + delimiter
        const parts = baseClass.split (jsDelimiter)
        if (parts.length > 1) {
            const baseMethods = parts[1];
            const fields = [
                '    public PredictionExchange(object args = null) : base(args) {}', '', '    public Dictionary<string, object> outcomes { get; set; } = null;',
                '    public IDictionary<string, object> outcomes_by_id { get; set; } = null;', '    public IDictionary<string, object> events { get; set; } = null;',
                '    public IDictionary<string, object> events_by_slug { get; set; } = null;', '    public bool reloadingEvents { get; set; } = false;',
                '    public Task<object> eventsLoading { get; set; } = null;', '',
            ].join('\n')
            const fileHeader = this.getImports(undefined).concat([ this.createGeneratedHeader().join('\n'), "public partial class PredictionExchange : BaseExchange\n{\n\n" ]).join("\n");
            const file = fileHeader + fields + lowerCoreReturnsAndConsumers (nativeDeclaredHelperCalls (this.dropIdentityStringCasts (this.retypeIdentifierCopies (this.retypePrintedReceiverCasts (this.foldIdentityStringCasts (this.nativeListHelperCalls (this.retypeParseMarketParams (this.typeVenueNumericArgs (this.typeVenueStringArgs (this.dropStringTimeframeCasts ((this.finalizeCoreArgTypes (((this.typeCollectionReturns (this.typeCores (this.typeSyncCores (baseMethods), true))))))), 'PredictionExchange')))))))))) + "\n";
            fs.writeFileSync (predictionBase, applyPostTuplePasses (file, predictionBase));
            this._predictionBaseWritten = true;
            log.green ('Transpiled prediction base methods to', (predictionBase as any).yellow)
        }
    }
    async transpileWS(force = false, prediction = false) {
        if (prediction && !fs.existsSync ('./ts/src/prediction/pro')) { return; }
        const tsFolder = prediction ? './ts/src/prediction/pro/' : './ts/src/pro/';
        let inputExchanges =  process.argv.slice (2).filter (x => !x.startsWith ('--'));
        const scopedRun = inputExchanges.length > 0;
        if (prediction && (!inputExchanges || !inputExchanges.length)) { inputExchanges = predictionWsIds; }
        const csharpFolder = prediction ? EXCHANGES_PREDICTION_WS_FOLDER : EXCHANGES_WS_FOLDER;
        const options = { csharpFolder, exchanges:inputExchanges }
        if (scopedRun) {
            force = true; // a scoped run (CI `transpileCsSingle -- --ws <exchange>`) always writes, same as the REST path
        }
        this.isPrediction = prediction
        await this.transpileDerivedExchangeFiles (tsFolder, options, '.ts', force, true )
        this.isPrediction = false
    }
    async transpileEverything (force = false, baseOnly = false, examplesOnly = false, prediction = false) {
        let exchanges = process.argv.slice (2).filter (x => !x.startsWith ('--'))
        const csharpFolder = prediction ? EXCHANGES_PREDICTION_FOLDER : EXCHANGES_FOLDER , tsFolder = prediction ? './ts/src/prediction/' : './ts/src/' , exchangeBase = './ts/src/base/Exchange.ts'
        createFolderRecursively (csharpFolder)
        const transpilingSingleExchange = (exchanges.length === 1); // when transpiling single exchange, we can skip some steps because this is only used for testing/debugging
        if (transpilingSingleExchange) {
            force = true; // when transpiling single exchange, we always force
        }
        if (prediction) {
            const predictionOnly = exchanges.filter ((x: string) => predictionIds.includes (x))
            if (exchanges.length && !predictionOnly.length) { return; }
            exchanges = predictionOnly.length ? predictionOnly : predictionIds;
        }
        const options = { csharpFolder, exchanges }
        if (!baseOnly && !examplesOnly) {
            this.isPrediction = prediction
            await this.transpileDerivedExchangeFiles (tsFolder, options, '.ts', force)
            this.isPrediction = false
        }
        if (prediction) {
            this.transpilePredictionBaseMethods (undefined, force)
            log.bright.green ('Transpiled prediction exchanges successfully.')
            return;
        }
        if (examplesOnly || transpilingSingleExchange) return;
        await this.transpileEverything (force, false, false, true)
        this.transpileBaseMethods (exchangeBase, force)
        if (!this._predictionBaseWritten) { this.transpilePredictionBaseMethods (undefined, force) }
        if (baseOnly) { return; }
        await this.transpileTests(force)
        this.transpileErrorHierarchy (force)
        log.bright.green ('Transpiled successfully.')
    }
    async webworkerTranspile (allFiles: any[], parserConfig: any) {
        const maxThreads = csharpWorkerThreads ();
        if (!this.piscina) { this.piscina = new Piscina({ filename: resolve(__dirname, 'csharp-worker.ts'), maxThreads, }); }
        const piscina = this.piscina;
        const configKey = JSON.stringify (parserConfig);
        const promises: any = [];
        const now = Date.now();
        for (const file of allFiles) { promises.push(piscina.run({transpilerConfig:parserConfig, configKey, roots: allFiles, files: [file]})); }
        const workerResult = await Promise.all(promises);
        const elapsed = Date.now() - now;
        log.green ('[ast-transpiler] Transpiled', allFiles.length, 'files in', elapsed, 'ms');
        const flatResult: any[] = [];
        for (const chunk of workerResult) { flatResult.push (...chunk.result); }
        return flatResult;
    }
    async transpileDerivedExchangeFiles (jsFolder: string, options: any, pattern = '.ts', force = false, ws = false, prediction = false) {
        let ids: string[] = []
        try { ids = (exchanges as any).ids } catch (e) { }
        const regex = new RegExp (pattern.replace (/[.*+?^${}()|[\]\\]/g, '\\$&'))
        let exchangeFiles: string[]
        if (options.exchanges && options.exchanges.length) {
            exchangeFiles = options.exchanges.map ((x: string) => x + pattern)
        } else {
            exchangeFiles = fs.readdirSync (jsFolder).filter (file => file.match (regex) && (!ids || ids.includes (basename (file, '.ts'))))
        }
        const wrapperFolder = ws ? undefined : (this.isPrediction ? EXCHANGE_PREDICTION_WRAPPER_FOLDER : EXCHANGE_WRAPPER_FOLDER);
        exchangeFiles = filterDirtyExchangeFiles ('csharp', exchangeFiles, force, (file: string) => {
            const csName = file.replace ('.ts', '.cs');
            const outputs: string[] = [];
            if (options.csharpFolder) { outputs.push (options.csharpFolder + csName); }
            if (wrapperFolder) { outputs.push (wrapperFolder + csName); }
            return { 'tsPath': jsFolder + file, 'outputs': outputs };
        })
        if (!exchangeFiles.length) { return {} }
        const allFilesPath = exchangeFiles.map ((file: string) => jsFolder + file );
        log.blue('[csharp] Transpiling [', exchangeFiles.join(', '), ']');
        const transpiledFiles = (allFilesPath.length > 1) ? await this.webworkerTranspile (allFilesPath, this.getTranspilerConfig()) : allFilesPath.map((file: string) => this.transpiler.transpileCSharpByPath(file));
        if (!ws) {
            for (let i = 0; i < transpiledFiles.length; i++) {
                const transpiled = transpiledFiles[i];
                const exchangeName = exchangeFiles[i].replace('.ts','');
                const path = wrapperFolder + exchangeName + '.cs';
                this.createWrappers(exchangeName, path, transpiled.methodsTypes)
            }
        }
        if (ws) {
            if (this.isPrediction) {
                this.createClassAliasFile (predictionWsIds, PREDICTION_WS_CLASS_ALIAS_FILE, this.getNamespace (true));
            } else {
                this.createClassAliasFile (wsIds, WS_CLASS_ALIAS_FILE, this.getNamespace (true));
            }
        } else if (this.isPrediction) { this.createClassAliasFile (predictionIds, PREDICTION_CLASS_ALIAS_FILE, this.getNamespace (false)); }
        exchangeFiles.map ((file: string, idx: number) => this.transpileDerivedExchangeFile (jsFolder, file, options, transpiledFiles[idx], force, ws, prediction))
        const classes = {}
        return classes
    }
    createExchange(csharpVersion: any, ws = false, prediction = false) {
        const csharpImports = this.getImports(csharpVersion, ws, prediction).join("\n") + "\n\n";
        let content = csharpVersion.content;
        const baseWsClassRegex = /class\s(\w+)\s+:\s(\w+)/;
        const baseWsClassExec = baseWsClassRegex.exec(content);
        const baseWsClass = baseWsClassExec ? baseWsClassExec[2] : '';
        const restNamespacePrefix = this.isPrediction ? 'ccxt.prediction.' : 'ccxt.';
        if (!ws) {
            content = content.replace(/class\s(\w+)\s:\s(\w+)/gm, (m, p1, p2) => `public partial class ${p1} : ${(this.isPrediction && p2 === 'Exchange') ? 'PredictionExchange' : p2}`);
        } else {
            const wsParent =  baseWsClass.endsWith('Rest') ? restNamespacePrefix + baseWsClass.replace('Rest', '') : baseWsClass;
            content = content.replace(/class\s(\w+)\s:\s(\w+)/gm, `public partial class $1 : ${wsParent}`);
        }
        if (ws) {
            const wsRegexes = this.getWsRegexes();
            content = this.regexAll (content, wsRegexes);
            content = this.removeRedundantClientCasts (content);
            const classNameRegex = /public\spartial\sclass\s(\w+)\s:\s(\w+)/gm;
            const classNameExec = classNameRegex.exec(content);
            const className = classNameExec ? classNameExec[1] : '';
            const constructorLine = `\npublic partial class ${className} { public ${className}(object args = null) : base(args) { } }\n`
            content = constructorLine  + content;
        } else if (this.isPrediction) {
            content = this.regexAll (content, this.getWsRegexes());
            content = this.removeRedundantClientCasts (content);
        }
        const classDecl = /public partial class (\w+) : ([\w.]+)/.exec (content);
        if (classDecl) {
            this.currentVenue = classDecl[1];
            const parent = classDecl[2].split ('.').pop () as string;
            if (parent !== 'Exchange' && parent !== 'PredictionExchange' && parent !== this.currentVenue) { this.venueParents[this.currentVenue] = parent; }
        }
        const venueKey = (this.isPrediction ? 'prediction:' : ws ? 'pro:' : '') + this.currentVenue;
        content = rewriteSafeDeterministicCallOverride (content);
        content = nativeDeclaredHelperCalls (this.typeVenueNumericArgs (this.typeVenueStringArgs (this.stripRedundantStringCasts (this.retypePrintedReceiverCasts (this.foldIdentityStringCasts (this.nativeListHelperCalls (this.typeVenueListArgs (this.retypeParseMarketParams (this.retypeWsHandlerSelfReturns (this.retypeWsHandlerMessages (this.retypeDeclaredWsHandlerMessages (this.retypeWsHandlerMessages (this.retypeWsHandlerMessages ((this.dropStringTimeframeCasts ((this.finalizeCoreArgTypes (((this.typeCollectionReturns (this.typeCores (this.typeSyncCores (content)))))))))), true)), ws), true)), venueKey))))), venueKey)), false);
        content = this.dropRedundantObjectBoxCasts (content);
        content = this.retypeIdentifierCopies (content);
        content = this.dropIdentityStringCasts (content);
        content = rewriteCSharpDynamicEndpoints (csharpLiteralApiDispatch (nativeDeclaredHelperCalls (retypeOrderBookCacheLocals (content)), csharpRetApiTable (this.currentVenue, this.isPrediction)), false);
        if (ws || this.isPrediction) { content = nativeWsCacheCalls (content); }
        content = lowerCoreReturnsAndConsumers (content);
        this.currentVenue = '';
        content = this.createGeneratedHeader().join('\n') + '\n' + content;
        return csharpImports + content;
    }
    transpileDerivedExchangeFile (tsFolder: string, filename: string, options: any, csharpResult: any, force = false, ws = false, prediction = false) {
        const { csharpFolder } = options
        const csharpFilename = filename.replace ('.ts', '.cs')
        const csharp  = this.createExchange (csharpResult, ws, prediction)
        if (csharpFolder) { overwriteFileAndFolder (csharpFolder + csharpFilename, csharp) }
    }
    createExchangesWrappers(): string[] {
        const res: string[] = ['// class wrappers'];
        exchangeIds.forEach(exchange => {
            const capitalizedExchange = exchange.charAt(0).toUpperCase() + exchange.slice(1);
            const capitalName = capitalizedExchange.replace('.ts','');
            const constructor = `public ${capitalName}(object args = null) : base(args) { }`
            res.push(`public class  ${capitalName}: ${exchange.replace('.ts','')} { ${constructor} }`)
        });
        return res;
    }
    createClassAliasFile (ids: string[], path: string, namespace: string) {
        if (!ids.length) { if (fs.existsSync (path)) { fs.unlinkSync (path); log.magenta ('×', (path as any).yellow) } return; }
        const header = this.createGeneratedHeader().join('\n');
        const classes = [ '// class wrappers' ];
        ids.forEach ((exchange: string) => {
            const capitalized = exchange.charAt(0).toUpperCase() + exchange.slice(1);
            const constructor = `public ${capitalized}(object args = null) : base(args) { }`;
            classes.push (`public class  ${capitalized}: ${exchange} { ${constructor} }`);
        });
        const file = [ namespace, '', header, classes.join('\n') ].join('\n') + '\n';
        log.magenta ('→', (path as any).yellow)
        overwriteFileAndFolder (path, file);
    }
    createWrappers(exchange:string, path: string, wrappers: any[], ws = false, prediction = false) {
        const namespace = this.getNamespace (ws);
        const header = this.createGeneratedHeader().join('\n');
        if (exchange === 'BaseExchange') {
            const classes = this.createExchangesWrappers().filter(e => !!e).join('\n');
            const file = [ namespace, '', header, classes ].join('\n') + '\n';
            log.magenta ('→', (path as any).yellow)
            overwriteFileAndFolder (path, file);
            return;
        }
        if (fs.existsSync (path)) { fs.unlinkSync (path); log.magenta ('×', (path as any).yellow) }
    }
    transpileErrorHierarchy (force = true) {
        const errorHierarchyFilename = './js/src/base/errorHierarchy.js'
        if (skipUpToDateStage ('csharp', 'error hierarchy', force, [ errorHierarchyFilename ], [ ERRORS_FILE ])) { return; }
        const message = 'Transpiling error hierachy →'
        const root = errorHierarchy['BaseError']
        function intellisense (map: any, parent: any, generate: any, classes: any) {
            function* generator(map: any, parent: any, generate: any, classes: any): any {
                for (const key in map) {
                    yield generate (key, parent, classes)
                    yield* generator (map[key], key, generate, classes)
                }
            }
            return Array.from (generator (map, parent, generate, classes))
        }
        function csharpMakeErrorClassFile (name: string, parent: string) {
            const exception =
`   public class ${name} : ${parent}
    {
        public ${name}() : base() { }
        public ${name}(string message) : base(message) { }
        public ${name}(string message, ${parent} inner) : base(message, inner) { }
    }`;
            return exception
        }
            const csharpBaseError =
`   public class BaseError : Exception
    {
        public BaseError() : base() { }
        public BaseError(string message) : base(message) { }
        public BaseError(string message, Exception inner) : base(message, inner) { }
    }`;
        const csharpErrors = intellisense (root as any, 'BaseError', csharpMakeErrorClassFile, undefined)
        const csharpBodyIntellisense = '\nnamespace ccxt;\n' + this.createGeneratedHeader().join('\n') + '\n' + csharpBaseError + '\n' + csharpErrors.join ('\n') + '\n'
        if (fs.existsSync (ERRORS_FILE)) {
            log.bright.cyan (message, (ERRORS_FILE as any).yellow)
            overwriteFileAndFolder (ERRORS_FILE, csharpBodyIntellisense)
        }
        log.bright.cyan (message, (ERRORS_FILE as any).yellow)
    }
    getExchangeTierMethodNames (baseExchangeFile: string): Set<string> {
        const src = fs.readFileSync (baseExchangeFile, 'utf8');
        const markerIdx = src.indexOf ('export default class Exchange extends BaseExchange');
        const names = new Set<string> ();
        if (markerIdx === -1) { return names; }
        const body = src.substring (markerIdx);
        const re = /^ {4}(?:async\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/gm;
        let m;
        while ((m = re.exec (body)) !== null) { names.add (m[1]); }
        return names;
    }
    stripCSharpMethod (body: string, name: string): { body: string, method: string } {
        const found = findCSharpMethodSpan (body, name);
        if (!found) { return { 'body': body, 'method': '' }; }
        return { 'body': body.substring (0, found.start) + body.substring (found.end), 'method': found.method };
    }
    retypeSafeCollectionHelpers (baseMethods: string): string {
        for (const [ name, csharpType ] of Object.entries (SAFE_COLLECTION_HELPER_TYPES)) {
            const found = findCSharpMethodSpan (baseMethods, name);
            if (!found) { throw new Error (`[csharp] retypeSafeCollectionHelpers: ${name} not found in the generated base methods`); }
            const signature = 'public virtual object ' + name + '(';
            if (!found.method.includes (signature)) { throw new Error (`[csharp] retypeSafeCollectionHelpers: ${name} does not carry the expected \`${signature}\` signature`); }
            let rewritten = found.method.replace (signature, 'public virtual ' + csharpType + ' ' + name + '(');
            for (const returned of [ 'value', 'value2' ]) { rewritten = rewritten.replaceAll ('return ' + returned + ';', 'return (' + csharpType + ')' + returned + ';'); }
            rewritten = rewritten.replaceAll ('return defaultValue;', 'return defaultValue as ' + csharpType + ';');
            const returns = (found.method.match (/return\s/g) ?? []).length;
            const typedReturns = (rewritten.match (/return\s(?:\(|defaultValue as )/g) ?? []).length;
            const bareReturns = (rewritten.match (/return\s(?!(?:\(|defaultValue as ))/g) ?? []).length;
            if (returns === 0 || typedReturns !== returns || bareReturns !== 0) throw new Error (`[csharp] retypeSafeCollectionHelpers: ${name} lost return statements in the rewrite (${returns} -> ${typedReturns} typed, ${bareReturns} bare)`);
            baseMethods = baseMethods.substring (0, found.start) + rewritten + baseMethods.substring (found.end);
        }
        return baseMethods;
    }
    // ==== Test Transpilation ====
    async transpileTests(force = true){
        if (!shouldTranspileTests) { log.bright.yellow ('Skipping tests transpilation'); return; }
        const baseTestsOnly = process.argv.includes ('--baseTests')
        if (baseTestsOnly) { await this.transpileBaseTestFiles(force); return; }
        await Promise.all ([ this.transpileBaseTestFiles(force), this.transpileExchangeTests(force), this.transpileWsExchangeTests(force), ]);
    }
    transpileTestFile (jsFile: string, csharpFile: string, stage: string, using: string, splitter: string | undefined, regexes: any[], force: boolean) {
        if (skipUpToDateStage ('csharp', stage, force, testStageInputs (), [ csharpFile ])) { return; }
        log.magenta ((using === 'using ccxt;' ? '[csharp] ' : '') + 'Transpiling from', (jsFile as any).yellow)
        let content = this.transpiler.transpileCSharpByPath(jsFile).content;
        if (splitter !== undefined) { const splitParts = content.split(splitter); splitParts.shift(); content = splitParts.join('\n' + splitter + '\n'); }
        content = this.regexAll (content, regexes.concat ([
            [ /\s*public\sobject\sequals(([^}]|\n)+)+}/gm, '' ], // remove equals
            [/assert/g, 'Assert'],
        ])).trim ()
        const contentIdented = content.split ('\n').map (line => '        ' + line).join ('\n');
        const file = [ using, 'namespace Tests;', '', this.createGeneratedHeader().join('\n'), 'public partial class BaseTest', '{', contentIdented, '}', ].join('\n')
        log.magenta ('→', (csharpFile as any).yellow)
        overwriteFileAndFolder (csharpFile, file);
    }
    async transpileBaseTestFiles (force = true) {
        const outDir = BASE_TESTS_FOLDER;
        await this.transpileBaseTests(outDir, force);
        const dashes = '// ' + '-'.repeat (76);
        this.transpileTestFile ('./ts/src/test/base/test.cryptography.ts', `${outDir}/test.cryptography.cs`, 'crypto test', 'using ccxt;', undefined, [], force);
        this.transpileTestFile ('./ts/src/pro/test/base/test.cache.ts', `${outDir}/Ws/test.cache.cs`, 'ws cache test', 'using ccxt.pro;', dashes, [], force);
        this.transpileTestFile ('./ts/src/pro/test/base/test.orderBook.ts', `${outDir}/Ws/test.orderBook.cs`, 'ws orderbook test', 'using ccxt.pro;', dashes + '-'.repeat (40), [
            [/object\s*(\w+)\s=\sgetValue\((\w+),\s*"(bids|asks)".+/g,'var $1 = $2.$3;'], // tmp fix
        ], force);
    }
    async transpileBaseTests (outDir: string, force = true) {
        const baseFolders = { ts: './ts/src/test/base/', };
        let baseFunctionTests = fs.readdirSync (baseFolders.ts).filter(filename => filename.endsWith('.ts')).map(filename => filename.replace('.ts', ''));
        const eligible = baseFunctionTests.filter ((testName) => { const tsContent = fs.readFileSync (baseFolders.ts + testName + '.ts').toString (); return !tsContent.includes ('// NO_AUTO_TRANSPILE'); });
        if (skipUpToDateStage ('csharp', 'base tests', force, testStageInputs (), eligible.map ((testName) => `${outDir}/${testName}.cs`))) { return; }
        const paths = eligible.map ((testName) => baseFolders.ts + testName + '.ts');
        const transpiled = await this.webworkerTranspile (paths, this.getTranspilerConfig ());
        for (let i = 0; i < eligible.length; i++) {
            const testName = eligible[i];
            const tsFile = baseFolders.ts + testName + '.ts';
            const csharpFile = `${outDir}/${testName}.cs`;
            log.magenta ('Transpiling from', (tsFile as any).yellow)
            const csharp = transpiled[i];
            let content = csharp.content;
            content = this.regexAll (content, [
                [/assert/g, 'Assert'],
                [ /object exchange(?=[,)])/g, 'Exchange exchange' ],
                [ /\s*public\sobject\sequals(([^}]|\n)+)+}/gm, '' ], // remove equals
                [ /testSharedMethods\./gm, '' ], // deepEqual added
                [/(\w*ArrayCacheBySymbolBySide\w*)\.hashmap/g, '(($1 as ArrayCacheBySymbolBySide).hashmap)'],
                [/(\w*ArrayCacheByTimestamp\w*)\.hashmap/g, '(($1 as ArrayCacheByTimestamp).hashmap)'],
                [/(\w*ArrayCacheBySymbolById\w*)\.hashmap/g, '(($1 as ArrayCacheBySymbolById).hashmap)'],
                [/\bstored\.hashmap/g, '((stored as ArrayCache).hashmap)'],
            ]).trim ()
            const contentLines = content.split ('\n');
            const contentIdented = contentLines.map ((line: string) => '        ' + line).join ('\n');
            const file = [ 'using ccxt;', 'using ccxt.pro;', 'namespace Tests;', '', this.createGeneratedHeader().join('\n'), 'public partial class BaseTest', '{', contentIdented, '}', ].join('\n')
            log.magenta ('→', (csharpFile as any).yellow)
            overwriteFileAndFolder (csharpFile, file);
        } 
    }
    transpileMainTest(files: any) {
        log.magenta ('[csharp] Transpiling from', files.tsFile.yellow)
        const printer = this.transpiler.csharpTranspiler as any;
        printer.csharpTypedCoreInMemoryReceiver = 'exchange';
        let csharp;
        try { csharp = this.transpiler.transpileCSharp(fs.readFileSync (files.tsFile).toString ()); } finally { printer.csharpTypedCoreInMemoryReceiver = undefined; }
        let contentIndentend = csharp.content;
        contentIndentend = this.regexAll (contentIndentend, [
            [ /object mockedExchange =/g, 'var mockedExchange =' ],
            [ /public virtual object initOfflineExchange/g, 'public virtual BaseExchange initOfflineExchange' ],
            [ /object exchange(?=[,)])/g, 'BaseExchange exchange' ],
            [ /object exchange =/g, 'BaseExchange exchange =' ],
            [ /BaseExchange exchange = (initExchange\("Exchange"[^;]*\))/g, 'Exchange exchange = ((Exchange)$1)' ],
            [ /BaseExchange exchange = this\.initOfflineExchange\(("[a-z0-9]+")\)/g, 'Exchange exchange = ((Exchange)this.initOfflineExchange($1))' ],
            [ /testReturnResponseHeaders\(BaseExchange exchange\)/g, 'testReturnResponseHeaders(Exchange exchange)' ],
            [/class testMainClass/g, 'public partial class testMainClass'],
            [ /public (?:Dict|Dictionary<string, object>) skippedMethods\b/g, 'public IDictionary<string, object> skippedMethods' ],
            [ /public object proxyTestFileName\b/g, 'public string proxyTestFileName' ],
        ])
        const file = [ 'using ccxt;', 'namespace Tests;', '', this.createGeneratedHeader().join('\n'), contentIndentend, ].join('\n')
        overwriteFileAndFolder (files.csharpFile, file);
    }
    exchangeTestEntries (tsDir: string, csharpDir: string, base?: boolean): any[] {
        return fs.readdirSync (tsDir).filter (filename => filename.endsWith ('.ts')).map (filename => filename.replace ('.ts', ''))
            .map ((name) => ({ base, name, tsFile: tsDir + name + '.ts', csharpFile: csharpDir + name + '.cs' }));
    }
    transpileExchangeTests(force = true){
        const baseFolders = { ts: './ts/src/test/Exchange/', tsBase: './ts/src/test/Exchange/base/', csharpBase: EXCHANGE_BASE_FOLDER, csharp: EXCHANGE_GENERATED_FOLDER, };
        const tests = this.exchangeTestEntries (baseFolders.tsBase, baseFolders.csharpBase, true).filter ((t: any) => t.name !== 'test.throttle')
            .concat (this.exchangeTestEntries (baseFolders.ts, baseFolders.csharp, false));
        if (skipUpToDateStage ('csharp', 'exchange tests', force, testStageInputs (), [ BASE_TESTS_FILE ].concat (tests.map ((t: any) => t.csharpFile)))) { return; }
        this.transpileMainTest({ 'tsFile': './ts/src/test/tests.ts', 'csharpFile': BASE_TESTS_FILE, });
        return this.transpileAndSaveExchangeTests (tests);
    }
    transpileWsExchangeTests(force = true){
        const baseFolders = { ts: './ts/src/pro/test/Exchange/', csharp: EXCHANGE_GENERATED_FOLDER + 'Ws/', };
        const tests = this.exchangeTestEntries (baseFolders.ts, baseFolders.csharp);
        if (skipUpToDateStage ('csharp', 'ws exchange tests', force, testStageInputs (), tests.map ((t: any) => t.csharpFile))) { return; }
        return this.transpileAndSaveExchangeTests (tests, true);
    }
    async transpileAndSaveExchangeTests(tests: any[], isWs = false) {
        const paths = tests.map(test => test.tsFile);
        const flatResult = await this.webworkerTranspile (paths, this.getTranspilerConfig());
        flatResult.forEach((file, idx) => {
            let contentIndentend = file.content.split('\n').map((line: string) => line ? '    ' + line : line).join('\n');
            let regexes = [
                [ /object exchange(?=[,)])/g, isWs ? 'Exchange exchange' : 'BaseExchange exchange' ],
                [/testSharedMethods\.assertTimestampAndDatetime\(exchange, skippedProperties, method, orderbook\)/, '// testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, orderbook)'], // tmp disabling timestamp check on the orderbook
                [/(\w+)\.spawn\(([^,]+),(.+)\)/gm, '$1.spawn($2, new object[] {$3})'],
            ];
            if (!isWs) {
                regexes = regexes.concat([
                    [ /await exchange\.(fetchAccounts|fetchBorrowInterest|fetchTransactions|fetchDeposits|fetchLedger|fetchTransfers|fetchWithdrawals)\(\s*\)/g, 'await invokeExchangeDynamicallyDictList(exchange, "$1")' ],
                    [ /await exchange\.(fetchAccounts|fetchBorrowInterest|fetchTransactions|fetchDeposits|fetchLedger|fetchTransfers|fetchWithdrawals)\(/g, 'await invokeExchangeDynamicallyDictList(exchange, "$1", ' ],
                    [ /await exchange\.(fetchClosedOrders|fetchFundingRateHistory|fetchLiquidations|fetchMarketLeverageTiers|fetchMyLiquidations|fetchMyTrades|fetchOHLCV|fetchOpenInterestHistory|fetchOpenOrders|fetchOrders|fetchPositions|fetchTrades)\(\s*\)/g, 'await invokeExchangeDynamicallyList(exchange, "$1")' ],
                    [ /await exchange\.(fetchClosedOrders|fetchFundingRateHistory|fetchLiquidations|fetchMarketLeverageTiers|fetchMyLiquidations|fetchMyTrades|fetchOHLCV|fetchOpenInterestHistory|fetchOpenOrders|fetchOrders|fetchPositions|fetchTrades)\(/g, 'await invokeExchangeDynamicallyList(exchange, "$1", ' ],
                    [ /await exchange\.(createOrder|cancelOrder|cancelAllOrders|fetchBalance|fetchTicker|fetchLedgerEntry|fetchMarkets)\(\s*\)/g, 'await invokeExchangeDynamicallyDict(exchange, "$1")' ],
                    [ /await exchange\.(createOrder|cancelOrder|cancelAllOrders|fetchBalance|fetchTicker|fetchLedgerEntry|fetchMarkets)\(/g, 'await invokeExchangeDynamicallyDict(exchange, "$1", ' ],
                    [ /await exchange\.(\w+)\(\s*\)/g, 'await invokeExchangeDynamically(exchange, "$1")' ],
                    [ /await exchange\.(\w+)\(/g, 'await invokeExchangeDynamically(exchange, "$1", ' ],
                ]);
            }
            if (isWs) {
                regexes = regexes.concat([
                    [/await exchange.WatchOrderBook\((\(\(string\)symbol\))\)/g, '((IOrderBook)(await exchange.WatchOrderBook($1))).Copy()'],
                    [/await exchange.WatchOrderBookForSymbols\((.*?)\)/g, '((IOrderBook)(await exchange.WatchOrderBookForSymbols($1))).Copy()'],
                ]);
            }
            contentIndentend = this.regexAll (contentIndentend, regexes)
            contentIndentend = rewriteTestCallDynamically (contentIndentend);
            if (isWs) {
                contentIndentend = this.detypeWsTypedCoreCalls (contentIndentend);
            }
            const namespace = isWs ? 'using ccxt;\nusing ccxt.pro;' : 'using ccxt;';
            const fileHeaders = [ namespace, 'namespace Tests;', '', this.createGeneratedHeader().join('\n'), '', 'public partial class testMainClass : BaseTest', '{', ]
            let csharp: string;
            const filename = tests[idx].name;
            if (filename === 'test.sharedMethods') {
                const doubleIndented = contentIndentend.split('\n').map((line: string) => line ? '    ' + line : line).join('\n');
                csharp = [ ...fileHeaders, `${this.iden(1)}public partial class SharedMethods`, `${this.iden(1)}{`, doubleIndented, `${this.iden(1)}}`, '}', ].join('\n');
            } else {
                contentIndentend = this.regexAll (contentIndentend, [
                    [ /public void/g, 'public static void' ], // make tests static
                    [ /async public Task/g, 'async static public Task' ], // make tests static
                    [ /public (object|double\?) /g, 'public static $1 ' ],
                ])
                csharp = [ ...fileHeaders, contentIndentend, '}', ].join('\n');
            }
            overwriteFileAndFolder (tests[idx].csharpFile, nativeDeclaredHelperCalls (csharp));
        });
    }
    // ==== Post-Processing & Lowering Passes ====
    transpiler!: Transpiler;
    pythonStandardLibraries;
    typedCoreType (methodName: string, isPredictionTier = false, venue: string = this.currentVenue): string {
        let v: string | undefined = venue;
        while (v !== undefined && v !== '') { const perVenue = VENUE_TYPED_CORES[v]; if (perVenue !== undefined && (methodName in perVenue)) { return perVenue[methodName]; } v = this.venueParents[v]; }
        const snapshot = SNAPSHOT_CORES[methodName];
        if (snapshot !== undefined) { return (isPredictionTier && snapshot.predictionType !== undefined) ? snapshot.predictionType : snapshot.type; }
        if (isPredictionTier && (methodName in PREDICTION_TYPED_CORES)) { return PREDICTION_TYPED_CORES[methodName]; }
        return TYPED_CORES[methodName] ?? '';
    }
    typedCoreToHelper (methodName: string, isPredictionTier: boolean, csharpType: string): string {
        if (csharpType === 'IDictionary<string, object>') throw new Error (`typeCores: ${methodName} returns a value not proven IDictionary<string, object>`);
        const snapshot = SNAPSHOT_CORES[methodName];
        if (snapshot !== undefined) { return (isPredictionTier && snapshot.predictionHelper !== undefined) ? snapshot.predictionHelper : snapshot.helper; }
        if (csharpType === 'Dictionary<string, object>') { return 'ccxt.BaseExchange.ToDict'; }
        if (csharpType === 'List<Dictionary<string, object>>') { return 'ccxt.BaseExchange.ToDictList'; }
        if (csharpType === OHLCV_DICT_TYPE) throw new Error (`typeCores: ${methodName} returns a value not proven ${OHLCV_DICT_TYPE}`);
        if (csharpType === 'Int64') { return 'ccxt.BaseExchange.ToInt64Value'; }
        if (csharpType === 'string') { return 'ccxt.BaseExchange.ToStringValue'; }
        if (csharpType === 'List<string>') { return 'ccxt.BaseExchange.ToStringList'; }
        return 'ccxt.BaseExchange.To' + this.typedCoreHelperSuffix (csharpType);
    }
    qualifyTypedCoreType (csharpType: string): string {
        if (csharpType === 'IDictionary<string, object>') return csharpType;
        if (csharpType.startsWith ('ccxt.')) {
            return csharpType; // SNAPSHOT_CORES already spell the fully qualified name
        }
        if (csharpType === 'Int64' || csharpType === 'string' || csharpType === 'List<string>' || csharpType === 'Dictionary<string, object>' || csharpType === 'Dictionary<string, IList<object>>' || csharpType === 'List<Dictionary<string, object>>') { return csharpType; }
        if (csharpType === OHLCV_DICT_TYPE) { return 'Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>>'; }
        if (csharpType.startsWith ('List<') && csharpType.endsWith ('>')) { return 'List<ccxt.' + csharpType.substring (5, csharpType.length - 1) + '>'; }
        return 'ccxt.' + csharpType;
    }
    typedCoreHelperSuffix (csharpType: string): string { if (csharpType.startsWith ('List<') && csharpType.endsWith ('>')) { return csharpType.substring (5, csharpType.length - 1) + 'List'; } return csharpType; }
    collectReturnStatement (lines: string[], start: number): [ number, number, string ] {
        let depth = 0;
        let inString = false;
        let [ lastLine, semi ] = [ start, lines[start].length ];
        scan: for (let i = start; i < lines.length; i++) {
            const line = lines[i];
            for (let j = 0; j < line.length; j++) {
                const ch = line[j];
                if (inString) { if (ch === '\\') { j++; continue; } if (ch === '"') { inString = false; } continue; }
                if (ch === '"') { inString = true; continue; }
                if (ch === '/' && line[j + 1] === '/') { break; }
                if (ch === '(' || ch === '[' || ch === '{') { depth++; continue; }
                if (ch === ')' || ch === ']' || ch === '}') { depth--; continue; }
                if (ch === ';' && depth <= 0) { [ lastLine, semi ] = [ i, j ]; break scan; }
            }
        }
        const at = lines[start].indexOf ('return ') + 7;
        const head = lines[start].substring (at);
        const expr = (lastLine === start) ? head.substring (0, semi - at) : [ head ].concat (lines.slice (start + 1, lastLine), [ lines[lastLine].substring (0, semi) ]).join (' ');
        return [ lastLine, semi, expr.trim () ];
    }
    typedCoreFromHelper (csharpType: string): string {
        if (csharpType === 'Dictionary<string, object>') { return 'ccxt.BaseExchange.FromDict'; }
        if (csharpType === 'Int64') { return 'ccxt.BaseExchange.FromInt64'; }
        if (csharpType === 'string') { return 'ccxt.BaseExchange.FromStringValue'; }
        if (csharpType === 'List<string>') { return 'ccxt.BaseExchange.FromStringList'; }
        const family = csharpType.startsWith ('List<') ? csharpType.slice (5, -1) : csharpType;
        if (!REVERSIBLE_FAMILIES.includes (family)) { return ''; }
        return 'ccxt.BaseExchange.From' + this.typedCoreHelperSuffix (csharpType);
    }
    wrapTypedCoreConsumers (line: string, names: string[], predictionTier: boolean, skipReturn: boolean, concreteLocalTypes?: Map<string, string>): string {
        let out = line;
        for (const name of names) {
            const typedType = this.typedCoreType (this.pascalName (name, true), predictionTier);
            if (typedType === '') { continue; }
            const needle = 'await this.' + name + '(';
            let from = 0;
            while (true) {
                const at = out.indexOf (needle, from);
                if (at === -1) { break; }
                const before = out.substring (0, at);
                const close = csharpMatchingClose (out, at + needle.length - 1, '(', ')', '"');
                if (close === -1) { break; }
                if (/ccxt\.BaseExchange\.(To|From)\w+\($/.test (before) || (skipReturn && /^\s*return $/.test (before)) || (/^\s*$/.test (before) && out.substring (close + 1).trimStart ().startsWith (';'))) { from = close; continue; }
                const qualType = this.qualifyTypedCoreType (typedType);
                const after = out.substring (close + 1).trim ();
                if (after === ';') {
                    const declMatch = /^\s*((?:List<ccxt\.[A-Za-z0-9_]+>|ccxt\.[A-Za-z0-9_]+)\??)\s+[A-Za-z_]\w*\s*=\s*$/.exec (before);
                    if (declMatch !== null && declMatch[1].replace (/\?$/, '') === qualType) { from = close; continue; }
                    const assignMatch = /^\s*([A-Za-z_]\w*)\s*=\s*$/.exec (before);
                    if (assignMatch !== null && concreteLocalTypes?.get (assignMatch[1]) === qualType) { from = close; continue; }
                }
                const helper = this.typedCoreFromHelper (typedType);
                if (csharpHelperIsIdentity (helper, typedType)) {
                    from = close;
                    continue;
                }
                if (helper === '') {
                    from = close;
                    continue;
                }
                out = before + helper + '(' + out.substring (at, close + 1) + ')' + out.substring (close + 1);
                from = close + helper.length + 2;
            }
        }
        return out;
    }
    typedCoreNames (): string[] {
        const names = Object.keys (TYPED_CORES) .concat (Object.keys (PREDICTION_TYPED_CORES).filter ((n) => !(n in TYPED_CORES))) .concat (Object.keys (SNAPSHOT_CORES).filter ((n) => !(n in TYPED_CORES)));
        for (const venue of Object.keys (VENUE_TYPED_CORES)) { for (const name of Object.keys (VENUE_TYPED_CORES[venue])) { if (!names.includes (name)) { names.push (name); } } }
        return names;
    }
    declareOHLCVDictLocals (lines: string[], bodyStart: number, bodyEnd: number, predictionTier: boolean): void {
        const declRe = /^(\s*)(?:object|Dictionary<string, object>) (\w+) = (await this\.(\w+)\(.*\));$/;
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const decl = lines[j] === null ? null : declRe.exec (lines[j]);
            if (decl === null || this.typedCoreType (this.pascalName (decl[4], true), predictionTier) !== OHLCV_DICT_TYPE) { continue; }
            const name = decl[2];
            const nameRe = new RegExp ('\\b' + name + '\\b');
            const allowed = new RegExp ('\\b' + name + ' != null|\\b' + name + '\\.ContainsKey\\(|\\b' + name + '\\[[^\\]=]*\\](?!\\s*=[^=])', 'g');
            let sound = true;
            for (let k = j + 1; k < bodyEnd && sound; k++) {
                const text = lines[k];
                if (text === null || !nameRe.test (text) || text.trim ().startsWith ('//')) { continue; }
                if (nameRe.test (text.replace (allowed, '')) || new RegExp ('\\b' + name + ' = ').test (text)) { sound = false; }
            }
            if (sound) { lines[j] = decl[1] + this.qualifyTypedCoreType (OHLCV_DICT_TYPE) + ' ' + name + ' = ' + decl[3] + ';'; }
        }
    }
    typeCores (content: string, predictionTier = this.isPrediction): string {
        const names = (this as any)._typedCorePascalNames ??= this.typedCoreNames ().map ((name) => this.pascalName (name));
        if (!names.some ((name: string) => content.includes (' ' + name + '('))) { return content; }
        const lines = content.split ('\n');
        const sigRe = /^(\s*)public async (virtual|override) Task(?:<[\w.<>, ?]+>)? (\w+)\(/;
        const typedCallRe = (this as any)._typedCoreCallRe ??= new RegExp ('^await this\\.(' + names.join ('|') + ')\\(');
        for (let i = 0; i < lines.length; i++) {
            if (!lines[i].includes ('public async ')) { continue; }
            const sig = sigRe.exec (lines[i]);
            if (!sig) { continue; }
            const [ , indent, modifier, printedName ] = sig;
            const methodName = this.pascalName (printedName, true);
            const isObjectTask = lines[i].indexOf (' Task<object> ') !== -1;
            const typedType = isObjectTask ? this.typedCoreType (methodName, predictionTier) : '';
            const isTyped = typedType !== '';
            const bounds = this.methodBodyBounds (lines, i, indent);
            if (bounds === undefined) { continue; }
            const [ bodyStart, bodyEnd ] = bounds;
            if (isTyped) { lines[i] = `${indent}public async ${modifier} Task<${this.qualifyTypedCoreType (typedType)}> ${printedName}(` + lines[i].split (printedName + '(').slice (1).join (printedName + '('); }
            const tailOk: Record<number, boolean> = {};
            let methodSlice: string[] | undefined;
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                if (!lines[j].includes ('return ') || !lines[j].trimStart ().startsWith ('return ')) { continue; }
                const [ lastLine, semi, expr ] = this.collectReturnStatement (lines, j);
                const calledCore = typedCallRe.exec (expr);
                const calledType = calledCore ? this.typedCoreType (this.pascalName (calledCore[1], true), predictionTier) : '';
                if (isTyped) { methodSlice ??= lines.slice (i, bodyEnd + 1); }
                if (isTyped && (csharpReturnIsAlreadyTyped (expr, typedType, content, methodSlice!, predictionTier) || this.callReturnsDeclaredType (expr, typedType, predictionTier) || this.dictionaryReturnFitsInterface (expr, typedType, content, methodSlice!, predictionTier))) {
                    tailOk[j] = true;
                    j = lastLine;
                    continue;
                }
                let wrapper = '';
                if (isTyped && calledType !== typedType) {
                    wrapper = this.typedCoreToHelper (methodName, predictionTier, typedType);
                } else if (!isTyped && calledType !== '') {
                    wrapper = this.typedCoreFromHelper (calledType);
                    if (wrapper === '') { throw new Error (`typeCores: untyped ${methodName} returns typed core ${calledCore[1]} (${calledType}) — drop it from TYPED_CORES or add a From helper`); }
                }
                if (wrapper === '') { tailOk[j] = true; j = lastLine; continue; }
                const nativeConversion = isTyped ? csharpNativeCoreConversion (wrapper, expr, content, methodSlice!) : (csharpHelperIsIdentity (wrapper, calledType) ? expr.trim () : '');
                const pad = lines[j].substring (0, lines[j].length - lines[j].trimStart ().length);
                const trailing = lines[lastLine].substring (semi + 1);
                lines[j] = `${pad}return ${(nativeConversion !== '') ? nativeConversion : `${wrapper}(${expr})`};${trailing}`;
                for (let k = j + 1; k <= lastLine; k++) { lines[k] = null as any; }
                tailOk[j] = true;
                j = lastLine;
            }
            const concreteLocalTypes = new Map<string, string> ();
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                if (lines[j] === null) { continue; }
                const cm = /^\s*((?:List<ccxt\.[A-Za-z0-9_]+>|ccxt\.[A-Za-z0-9_]+)\??)\s+([A-Za-z_]\w*)\s*=/.exec (lines[j]);
                if (cm !== null) { concreteLocalTypes.set (cm[2], cm[1].replace (/\?$/, '')); }
            }
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                if (lines[j] === null || lines[j].indexOf ('await this.') === -1) { continue; }
                let end = j;
                if (csharpMatchingClose (lines[j], lines[j].indexOf ('await this.'), '(', ')', '"') === -1) { const [ last ] = this.collectReturnStatement (lines, j); if (last > j && last < bodyEnd) { end = last; } }
                if (end > j) {
                    const pad = lines[j].substring (0, lines[j].length - lines[j].trimStart ().length);
                    const joined = lines.slice (j, end + 1).map ((l, k) => (k === 0 ? l : l.trim ())).join (' ');
                    const wrapped = this.wrapTypedCoreConsumers (joined, names, predictionTier, tailOk[j] === true, concreteLocalTypes);
                    if (wrapped !== joined) { lines[j] = pad + wrapped.trim (); for (let k = j + 1; k <= end; k++) { lines[k] = null as any; } j = end; continue; }
                }
                lines[j] = this.wrapTypedCoreConsumers (lines[j], names, predictionTier, tailOk[j] === true, concreteLocalTypes);
            }
            this.declareOHLCVDictLocals (lines, bodyStart, bodyEnd, predictionTier);
            i = bodyEnd;
        }
        return lines.filter (line => line !== null).join ('\n');
    }
    typeSyncCores (content: string): string {
        const names = Object.keys (SYNC_TYPED_CORES);
        if (!names.some (name => content.includes ('object ' + name + '('))) { return content; }
        const sigRe = new RegExp ('^(\\s*)public (virtual|override) object (' + names.join ('|') + ')\\(');
        const lines = content.split ('\n');
        for (let i = 0; i < lines.length; i++) {
            const sig = sigRe.exec (lines[i]);
            if (!sig) { continue; }
            const [ full, indent, modifier, methodName ] = sig;
            lines[i] = indent + 'public ' + modifier + ' ' + SYNC_TYPED_CORES[methodName] + ' ' + methodName + '(' + lines[i].substring (full.length);
            const bounds = this.methodBodyBounds (lines, i, indent);
            if (bounds === undefined) { continue; }
            const [ bodyStart, bodyEnd ] = bounds;
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                if (!lines[j].trim ().startsWith ('return ')) { continue; }
                const [ lastLine, semi, expr ] = this.collectReturnStatement (lines, j);
                if (this.syncCoreReturnIsAlreadyTyped (expr)
                        || csharpReturnIsAlreadyTyped (expr, SYNC_TYPED_CORES[methodName], content, lines.slice (i, bodyEnd + 1), this.isPrediction)
                        || this.callReturnsDeclaredType (expr, SYNC_TYPED_CORES[methodName], this.isPrediction)) {
                    j = lastLine;
                    continue;
                }
                const retAt = lines[j].indexOf ('return ') + 7;
                lines[lastLine] = lines[lastLine].substring (0, semi) + ')' + lines[lastLine].substring (semi);
                lines[j] = lines[j].substring (0, retAt) + 'ccxt.BaseExchange.ToDict(' + lines[j].substring (retAt);
                j = lastLine;
            }
            i = bodyEnd;
        }
        return lines.join ('\n');
    }
    callReturnsDeclaredType (expr: string, targetType: string, predictionTier: boolean): boolean {
        const call = /^(await\s+)?(this|base)\.(\w+)\(/.exec (expr);
        if (call === null || (targetType !== 'Dictionary<string, object>' && targetType !== 'Dictionary<string, IList<object>>' && targetType !== 'List<Dictionary<string, object>>' && targetType !== OHLCV_DICT_TYPE)) { return false; }
        const venue = (call[2] === 'base') ? '' : this.currentVenue;
        const declared = (call[1] !== undefined) ? this.typedCoreType (this.pascalName (call[3], true), predictionTier, venue) : (CSHARP_COLLECTION_RETURN_METHODS as Record<string, string>)[call[3]];
        return declared === targetType || (targetType === OHLCV_DICT_TYPE && declared === this.qualifyTypedCoreType (OHLCV_DICT_TYPE));
    }
    dictionaryReturnFitsInterface (expr: string, targetType: string, content: string, methodLines: string[], predictionTier: boolean): boolean {
        if (targetType !== 'IDictionary<string, object>') { return false; }
        const dictionary = 'Dictionary<string, object>';
        return csharpReturnIsAlreadyTyped (expr, dictionary, content, methodLines, predictionTier) || this.callReturnsDeclaredType (expr, dictionary, predictionTier);
    }
    syncCoreReturnIsAlreadyTyped (expr: string): boolean {
        const unchanged = [ 'ccxt.BaseExchange.ToDict(', 'this.extend(', 'base.extend(', 'this.deepExtend(', 'base.deepExtend(' ];
        for (const name of Object.keys (SYNC_TYPED_CORES)) { unchanged.push ('this.' + name + '(', 'base.' + name + '('); }
        return unchanged.some ((prefix) => expr.startsWith (prefix));
    }
    pascalName (name: string, camel = false): string { return (camel ? name.charAt (0).toLowerCase () : name.charAt (0).toUpperCase ()) + name.slice (1); }
    pascalTypedCoreNames (predictionTier: boolean): Record<string, string> {
        const names = this.typedCoreNames ();
        const map: Record<string, string> = {};
        for (const name of names) { if (this.typedCoreType (name, predictionTier) !== '') { map[name] = name.charAt (0).toUpperCase () + name.slice (1); } }
        return map;
    }
    detypeWsTypedCoreCalls (content: string): string {
        const map = this.pascalTypedCoreNames (false);
        const pascals = new Set<string> ();
        for (const name of Object.keys (map)) {
            if (!(name in SNAPSHOT_CORES)) { pascals.add (map[name]); }
        }
        const callRe = /await exchange\.(\w+)\(/g;
        let out = '';
        let last = 0;
        let match = callRe.exec (content);
        while (match !== null) {
            if (pascals.has (match[1])) {
                const open = match.index + match[0].length - 1;
                const close = csharpMatchingClose (content, open, '(', ')', '"');
                if (close !== -1) { out += content.slice (last, match.index); out += 'detypeForComparison(' + content.slice (match.index, close + 1) + ')'; last = close + 1; callRe.lastIndex = last; }
            }
            match = callRe.exec (content);
        }
        return out + content.slice (last);
    }
    coreArgShadowRhsIsTyped (rhs: string, targetType: string): boolean {
        if (targetType === 'string') { if (/^"(?:[^"\\]|\\.)*"$/.test (rhs) || /^this\.(?:safeString|symbol)\s*\(/.test (rhs)) return true; }
        const cast = /^\(\(([^()]*)\)/.exec (rhs) || /^\(([\w<>, ?\[\].]+)\)/.exec (rhs);
        if (cast) { const inner = cast[1].trim (); if (inner === targetType) { return true; } }
        if (targetType !== 'string') { if (/^(?:this|ccxt\.BaseExchange)\.(?:safeInteger|safeFloat|safeNumber|parseToInt)\s*\(/.test (rhs)) { return true; } }
        return false;
    }
    coreArgShadowCastBefore (line: string, at: number): string | null {
        let m = /\(\(([^()]*)\)$/.exec (line.slice (0, at));
        if (m !== null) { return m[1].trim (); }
        m = /(?:^|[^\w(])\(([\w<>, ?\[\].]+)\)$/.exec (line.slice (0, at));
        return m === null ? null : m[1].trim ();
    }
    coreArgShadowCallee (line: string, at: number): [ string, number ] | null {
        let depth = 0;
        let i = at - 1;
        while (i >= 0) {
            const ch = line[i];
            if (ch === ')') {
                depth += 1;
            } else if (ch === '(') {
                depth -= 1;
                if (depth < 0) { const name = /([\w.]+)\s*$/.exec (line.slice (0, i)); return name === null ? null : [ name[1], i ]; }
            } else if (ch === ';' || (ch === '}' && depth === 0)) {
                return null;
            } else if (ch === '{' && depth === 0) { if (!/(?:new List<object>|new object\[\]|new Dictionary<string, object>)\s*\(?\s*\)?\s*$/.test (line.slice (0, i))) { return null; } }
            i -= 1;
        }
        return null;
    }
    coreArgShadowUseKind (line: string, at: number, alias: string, targetType: string, methodReturnType: string, inDictInit: boolean): string {
        const pre = line.slice (0, at);
        const post = line.slice (at + alias.length);
        const postl = post.replace (/^\s+/, '');
        if (/(?:ref|out)\s+$/.test (pre)) { return ''; }
        if (pre.trim () === '') {
            const m = /^\s*(\?\?=|\+=|-=|\*=|%=|\/=|=(?!=))\s*(.*?);?\s*$/.exec (post);
            if (m !== null) { const op = m[1]; const rhs = m[2].trim (); if ((op === '??=' || op === '=') && this.coreArgShadowRhsIsTyped (rhs, targetType)) { return 'write'; } return ''; }
        }
        const cast = this.coreArgShadowCastBefore (line, at);
        if (cast !== null) { return (cast === targetType || cast === 'object') ? 'read' : ''; }
        if (targetType === 'Int64?' && /^\.Value\b/.test (post)) { return 'read'; }
        if (targetType === 'Int64?' && /^\.GetValueOrDefault\(\)/.test (post)) { return 'read'; }
        if (/^[!=]=\s*null\s*\)/.test (postl)) { return 'read'; }
        if (postl.trim () === ';' && /^\s*object\s+[A-Za-z_]\w*\s*=\s*$/.test (pre)) { return 'read'; }
        if (postl.trim () === ';' && /request\s*\[[^\]]*\]\s*=\s*$/.test (pre)) { return 'read'; }
        if (/[{,]\s*$/.test (pre) && /(?:new List<object>|new object\[\]|new Dictionary<string, object>)\s*\(?\s*\)?\s*\{[^{}]*$/.test (pre)) { return 'read'; }
        if (inDictInit && /^\s*\{\s*"(?:[^"\\]|\\.)*"\s*,\s*$/.test (pre)) { return 'read'; }
        if (/\+\s*$/.test (pre) || /^\s*\+/.test (postl)) { return 'read'; }
        if (/\+\s*\(\s*$/.test (pre) && /^\)/.test (postl) || /\($/.test (pre) && /^\)\s*\+/.test (postl)) { return 'read'; }
        if (postl.charAt (0) === ',' || postl.charAt (0) === ')') {
            const callee = this.coreArgShadowCallee (line, at);
            const name = callee === null ? '' : callee[0].split ('.').pop () as string;
            if (callee !== null && (CORE_ARG_SHADOW_CALLEES.indexOf (name) !== -1 || CORE_ARG_SHADOW_NEW_CALLEES.indexOf (name) !== -1)) { return 'read'; }
            return '';
        }
        return '';
    }
    coreArgShadowLimitWriteRhs (rhs: string): string | null { if (CORE_ARG_SHADOW_LIMIT_GETLIMIT_RE.test (rhs) || CORE_ARG_SHADOW_LIMIT_LITERAL_RE.test (rhs)) { return rhs; } return null; }
    coreArgShadowLimitArmWrite (line: string, alias: string): string | null {
        const m = new RegExp ('^(\\s*object \\w+ = \\(\\(' + alias + ' != null\\)\\) \\? )' + alias + '( : -?\\d+;\\s*)$').exec (line);
        return (m === null) ? null : m[1] + '(object)' + alias + m[2];
    }
    coreArgShadowLimitCastWrite (line: string, alias: string, targetType: string): string | null {
        const arm = this.coreArgShadowLimitArmWrite (line, alias);
        if (arm !== null) { return arm; }
        const m = new RegExp ('^(\\s*)' + alias + '\\s*(\\?\\?=|=)\\s*(.*?)\\s*;(\\s*(?://.*)?)$').exec (line);
        if (m === null) { return null; }
        const rhs = this.coreArgShadowLimitWriteRhs (m[3]);
        return rhs === null ? null : m[1] + alias + ' ' + m[2] + ' ((' + targetType + ')' + rhs + ');' + m[4];
    }
    coreArgShadowIsProvable (bodyLines: string[], alias: string, targetType: string, methodReturnType: string, skipLine = -1, limitCasts?: number[]): boolean {
        if (CORE_ARG_SHADOW_TYPES.indexOf (targetType) === -1) { return false; }
        const lines: string[] = [];
        const dictInits: boolean[] = [];
        const frames: number[][] = [];
        let inBlock = false;
        let depth = 0;
        for (const raw of bodyLines) {
            let line = raw;
            if (inBlock) { const end = line.indexOf ('*/'); if (end === -1) { line = ''; } else { line = line.slice (end + 2); inBlock = false; } }
            const open = line.indexOf ('/*');
            if (open !== -1) { const end = line.indexOf ('*/', open); if (end === -1) { line = line.slice (0, open); inBlock = true; } else { line = line.slice (0, open) + line.slice (end + 2); } }
            const slash = this.coreArgShadowCommentAt (line);
            if (slash !== -1) { line = line.slice (0, slash); }
            while (frames.length > 0 && frames[frames.length - 1][0] > depth) { frames.pop (); }
            dictInits.push (frames.some ((frame) => frame[1] === 1));
            if (/(?:new Dictionary<string, object>|new List<object>|new object\[\])\s*\(?\s*\)?\s*\{/.test (line)) {
                const isDict = /new Dictionary<string, object>\s*\(?\s*\)?\s*\{/.test (line);
                frames.push ([ depth + this.coreArgShadowBraceDelta (line), isDict ? 1 : 0 ]);
            }
            depth += this.coreArgShadowBraceDelta (line);
            lines.push (line);
        }
        let reads = 0;
        const limitWrites = limitCasts !== undefined;
        for (let k = 0; k < lines.length; k++) {
            if (k === skipLine) { continue; }
            const line = lines[k];
            for (const at of this.coreArgShadowOccurrences (line, alias)) {
                const kind = this.coreArgShadowUseKind (line, at, alias, targetType, methodReturnType, dictInits[k]);
                if (kind === '') {
                    if (limitWrites && line.slice (0, at).trim () === '') {
                        const post = /^\s*(?:\?\?=|=)\s*(.*?)\s*;(\s*(?:\/\/.*)?)$/.exec (line.slice (at + alias.length));
                        if (post !== null && this.coreArgShadowLimitWriteRhs (post[1]) !== null) { limitCasts.push (k); continue; }
                    }
                    if (limitWrites && this.coreArgShadowLimitArmWrite (bodyLines[k], alias) !== null) { limitCasts.push (k); continue; }
                    if (limitWrites && targetType === 'Int64?' && /prefixUnaryNeg\(ref $/.test (line.slice (0, at)) && /^\s*return\b/.test (line)) { reads += 1; continue; }
                    return false;
                }
                if (kind === 'read') { reads += 1; }
                if (kind === 'write' && /^\s*\?\?=/.test (line.slice (at + alias.length))) { reads += 1; }
            }
        }
        return reads > 0;
    }
    coreArgShadowCommentAt (line: string, quotes = '"\''): number {
        let i = 0;
        while (i < line.length) { const ch = line[i]; if (quotes.includes (ch)) { i = this.coreArgShadowSkipLiteral (line, i); continue; } if (ch === '/' && line[i + 1] === '/') { return i; } i += 1; }
        return -1;
    }
    coreArgShadowSkipLiteral (line: string, start: number): number {
        const quote = line[start];
        let i = start + 1;
        while (i < line.length) { if (line[i] === '\\') { i += 2; continue; } if (line[i] === quote) { return i + 1; } i += 1; }
        return i;
    }
    coreArgShadowBraceDelta (line: string): number {
        let delta = 0;
        let i = 0;
        while (i < line.length) {
            const ch = line[i];
            if (ch === '"' || ch === '\'') { i = this.coreArgShadowSkipLiteral (line, i); continue; }
            if (ch === '{') { delta += 1; } else if (ch === '}') { delta -= 1; }
            i += 1;
        }
        return delta;
    }
    coreArgShadowOccurrences (line: string, alias: string): number[] {
        const out: number[] = [];
        let i = 0;
        while (i <= line.length - alias.length) {
            const ch = line[i];
            if (ch === '"' || ch === '\'') { i = this.coreArgShadowSkipLiteral (line, i); continue; }
            if (ch === '/' && line[i + 1] === '/') { break; }
            if (line.startsWith (alias, i)) {
                const before = i === 0 ? '' : line[i - 1];
                const after = i + alias.length < line.length ? line[i + alias.length] : '';
                if (!/[\w.]/.test (before) && !/\w/.test (after)) { out.push (i); i += alias.length; continue; }
            }
            i += 1;
        }
        return out;
    }
    coreArgTypes (methodName: string): Record<number, string> | undefined {
        const strings = CORE_STRING_ARGS[methodName];
        const numerics = CORE_NUMERIC_ARGS[methodName];
        const lists = CORE_LIST_ARGS[methodName];
        if (strings === undefined && numerics === undefined && lists === undefined) { return undefined; }
        const merged: Record<number, string> = {};
        for (const pos of strings || []) { merged[pos] = 'string'; }
        for (const pos of Object.keys (numerics || {})) { merged[Number (pos)] = (numerics as any)[pos]; }
        for (const pos of Object.keys (lists || {})) { merged[Number (pos)] = (lists as any)[pos]; }
        return merged;
    }
    coreArgTypesAll (methodName: string): Record<number, string> | undefined {
        const base = this.coreArgTypes (methodName);
        const dicts = CORE_DICT_ARGS[methodName];
        const idicts = CORE_IDICT_ARGS[methodName];
        if (dicts === undefined && idicts === undefined) { return base; }
        const merged: Record<number, string> = Object.assign ({}, base || {});
        for (const pos of dicts || []) { merged[pos] = 'Dictionary<string, object>'; }
        for (const pos of idicts || []) { merged[pos] = 'IDictionary<string, object>'; }
        return merged;
    }
    callSiteArgTypeTable (): Record<string, Record<number, string>> {
        const names = Object.keys (CORE_STRING_ARGS).concat (Object.keys (CORE_NUMERIC_ARGS)).concat (Object.keys (CORE_LIST_ARGS)).concat (Object.keys (SIGNATURE_ARG_TYPES));
        const table: Record<string, Record<number, string>> = {};
        for (const name of names) {
            table[name] = Object.assign ({}, this.coreArgTypes (name), SIGNATURE_ARG_TYPES[name]);
            for (const pos of Object.keys (table[name])) {
                if (table[name][pos].startsWith ('ccxt.pro.')) {
                    delete table[name][pos]; // a book side is passed as typed, never converted
                }
            }
        }
        return table;
    }
    coreArgTypeTable (): Record<string, Record<number, string>> {
        const names = new Set (Object.keys (CORE_STRING_ARGS).concat (Object.keys (CORE_NUMERIC_ARGS)).concat (Object.keys (CORE_DICT_ARGS)).concat (Object.keys (CORE_IDICT_ARGS)).concat (Object.keys (CORE_LIST_ARGS)));
        const table: Record<string, Record<number, string>> = {};
        for (const name of names) { table[name] = this.coreArgTypesAll (name) as Record<number, string>; }
        return table;
    }
    renameLocalInBody (body: string, name: string, alias: string): string {
        let out = '';
        let i = 0;
        while (i < body.length) {
            const ch = body[i];
            if (ch === '"' || ch === '\'') {
                const quote = ch;
                let j = i + 1;
                while (j < body.length) { if (body[j] === '\\') { j += 2; continue; } if (body[j] === quote) { j++; break; } j++; }
                out += body.substring (i, j);
                i = j;
                continue;
            }
            if (/[A-Za-z_]/.test (ch)) {
                let j = i;
                while (j < body.length && /[\w]/.test (body[j])) { j++; }
                const word = body.substring (i, j);
                const prev = out[out.length - 1];
                out += (word === name && prev !== '.') ? alias : word;
                i = j;
                continue;
            }
            out += ch;
            i++;
        }
        return out;
    }
    retypeParseMarketParams (content: string): string {
        const typed = Object.keys (PARSE_MARKET_IDICT_PARAMS);
        const typedCurrency = Object.keys (PARSE_CURRENCY_IDICT_PARAMS);
        if (!PARSE_MARKET_PARAM_DICTS.concat (typed, typedCurrency).some (name => content.includes (name + '('))) { return content; }
        const lines = content.split ('\n');
        for (let i = 0; i < lines.length; i++) {
            const sig = PARSE_MARKET_SIG_RE.exec (lines[i]);
            if (sig !== null && typedCurrency.indexOf (sig[5]) !== -1) {
                const params = this.splitCsharpParams (sig[6]);
                for (const at of ([] as number[]).concat (PARSE_CURRENCY_IDICT_PARAMS[sig[5]])) {
                    const slot = (params[at] ?? '').trim ().split ('=')[0].trim ().split (/\s+/).pop ();
                    if ([ 'currency', 'fromCurrency', 'toCurrency' ].includes (slot)) { this.retypeParseMarketParamShadowed (lines, i, sig[1], slot); }
                }
            }
            if (sig !== null && typed.indexOf (sig[5]) !== -1) { i = this.retypeParseMarketParamShadowed (lines, i, sig[1]); continue; }
            if (sig === null || PARSE_MARKET_PARAM_DICTS.indexOf (sig[5]) === -1) { continue; }
            lines[i] = lines[i].replace (PARSE_MARKET_PARAM_RE, '$1IDictionary<string, object>$2') .replace (PARSE_MARKET_PARAM_REQUIRED_RE, '$1IDictionary<string, object>$2');
        }
        return lines.join ('\n');
    }
    retypeParseMarketParamShadowed (lines: string[], i: number, indent: string, slot = 'market'): number {
        const [ bodyStart, bodyEnd ] = this.methodBodyBounds (lines, i, indent) ?? [ lines.length, lines.length - 1 ];
        const paramRe = (slot === 'market') ? PARSE_MARKET_PARAM_RE : new RegExp ('([(,]\\s*)object(\\s+' + slot + '\\s*=\\s*null)(?=[,)])', 'g');
        const requiredRe = (slot === 'market') ? PARSE_MARKET_PARAM_REQUIRED_RE : new RegExp ('([(,]\\s*)object(\\s+' + slot + ')(?=[,)])', 'g');
        lines[i] = lines[i].replace (paramRe, '$1IDictionary<string, object>$2') .replace (requiredRe, '$1IDictionary<string, object>$2');
        const writes = lines.slice (bodyStart + 1, bodyEnd).join ('\n').match (new RegExp ('(?<![\\w.])' + slot + '\\s*(?:\\?\\?)?=(?!=)[^;]*;|(?<![\\w])(?:ref|out)\\s+' + slot + '(?![\\w])', 'g')) ?? [];
        const rowWrite = (slot === 'market') ? /^market\s*=\s*(?:null|this\.(?:market|safeMarket)\([^;]*\));$/ : new RegExp ('^' + slot + '\\s*=\\s*(?:null|this\\.(?:currency|safeCurrency)\\([^;]*\\));$');
        if (writes.every ((w) => rowWrite.test (w))) { return bodyEnd; }
        for (let k = bodyStart + 1; k < bodyEnd; k++) { lines[k] = this.renameLocalInBody (lines[k], slot, slot + 'Var'); }
        lines[bodyStart] = lines[bodyStart] + '\n' + indent + '    object ' + slot + 'Var = ' + slot + ';';
        return bodyEnd;
    }
    typeVenueArgs (content: string, table: Record<string, any>, rows: (positions: any) => [ number, string ][], numeric: boolean): string {
        const names = Object.keys (table);
        if (!names.some (name => content.includes (' ' + name + '(') || content.includes (' ' + name + '<T>('))) { return content; }
        const sigRe = /^(\s*)public (async )?(virtual|override) (Task<\([\w<>., ?]+\)>|[\w<>., ?]+) (\w+)(<T>)?\((.*)\)\s*$/;
        const lines = content.split ('\n');
        for (let i = 0; i < lines.length; i++) {
            const sig = sigRe.exec (lines[i]);
            if (!sig) { continue; }
            const [ , indent, asyncKw, modifier, returnType, methodName, generic, plist ] = sig;
            const positions = table[methodName];
            if (positions === undefined) { continue; }
            const bounds = this.methodBodyBounds (lines, i, indent);
            if (bounds === undefined) { continue; }
            const [ bodyStart, bodyEnd ] = bounds;
            const body = lines.slice (bodyStart + 1, bodyEnd).join ('\n');
            const params = this.splitCsharpParams (plist);
            const shadows: string[] = [];
            const renames: string[][] = [];
            let changed = false;
            for (const [ pos, targetType ] of rows (positions)) {
                const param = params[pos];
                if (param === undefined || !param.trimStart ().startsWith ('object ')) { continue; }
                const paramName = param.split ('=')[0].trim ().split (/\s+/).pop () as string;
                if (numeric && VENUE_NUMERIC_ARG_NAMES.indexOf (paramName) === -1) { continue; }
                const reassigned = new RegExp ('(?<![\\w.])' + paramName + '\\s*(?:\\?\\?)?=(?!=)').test (stripCsStringLiterals (body))
                    || numeric && new RegExp ('(?<![\\w.])(?:ref|out)\\s+' + paramName + '(?![\\w])').test (body);
                params[pos] = param.replace ('object ' + paramName, targetType + ' ' + paramName);
                if (reassigned) { const alias = paramName + 'Var'; shadows.push (`${indent}    object ${alias} = ${paramName};`); renames.push ([ paramName, alias ]); }
                changed = true;
            }
            if (!changed) { continue; }
            if (renames.length) { for (let k = bodyStart + 1; k < bodyEnd; k++) { for (const [ name, alias ] of renames) { lines[k] = this.renameLocalInBody (lines[k], name, alias); } } }
            lines[i] = `${indent}public ${asyncKw || ''}${modifier} ${returnType} ${methodName}${generic ?? ''}(${params.join (',')})`;
            if (shadows.length) { lines[bodyStart] = lines[bodyStart] + '\n' + shadows.join ('\n'); }
            i = bodyEnd;
        }
        return lines.join ('\n');
    }
    typeVenueListArgs (content: string, venueKey: string): string {
        const table = VENUE_LIST_ARGS[venueKey];
        return (table === undefined) ? content : this.typeVenueArgs (content, table, (positions: number[]) => positions.map ((pos) => [ pos, 'IList<object>' ]), false);
    }
    typeVenueNumericArgs (content: string): string { return this.typeVenueArgs (content, VENUE_NUMERIC_ARGS, (positions: any) => Object.keys (positions).map ((k) => [ Number (k), positions[k] ]), true); }
    venueStringArgsWithBaseRows (venueKey: string): Record<string, number[]> | undefined {
        const own = VENUE_STRING_ARGS[venueKey];
        if (venueKey === 'BaseExchange' || venueKey === 'Exchange' || venueKey === 'PredictionExchange') { return own; }
        const baseKeys = venueKey.startsWith ('prediction:') ? [ 'BaseExchange', 'PredictionExchange' ] : [ 'BaseExchange', 'Exchange' ];
        const merged: Record<string, number[]> = { ...(own ?? {}) };
        for (const baseKey of baseKeys) {
            for (const [ name, positions ] of Object.entries (VENUE_STRING_ARGS[baseKey] ?? {})) { merged[name] = Array.from (new Set ([ ...(merged[name] ?? []), ...positions ])).sort ((a, b) => a - b); }
        }
        return Object.keys (merged).length ? merged : undefined;
    }
    typeVenueStringArgs (content: string, venueKey: string): string {
        const table = this.venueStringArgsWithBaseRows (venueKey);
        if (table === undefined) { return content; }
        return this.typeVenueArgs (content, table, (positions: number[]) => positions.map ((pos) => [ pos, 'string?' ]), false);
    }
    retypeCoreArgCopies (content: string): string {
        if (!/^\s*object \w+ = \w+;/m.test (content)) { return content; }
        return this.csharpPublicMethodBodies (content, (bodyLines, returnType, types) => {
            let changed = false;
            for (let k = 0; k < bodyLines.length; k++) {
                const decl = /^(\s*)object (\w+) = (\w+);\s*$/.exec (bodyLines[k]);
                if (decl === null) { continue; }
                const [ , dindent, alias, source ] = decl;
                const type = types[source];
                if (type === undefined || type === 'object' || CORE_ARG_SHADOW_TYPES.indexOf (type) === -1) { continue; }
                const limitOwned = CORE_ARG_SHADOW_LITERAL_SOURCES.indexOf (source) !== -1;
                const limitCasts: number[] = [];
                if (this.coreArgShadowIsProvable (bodyLines, alias, type, returnType, k, limitOwned ? limitCasts : undefined)) {
                    const rewrites: Array<[ number, string ]> = [];
                    let ok = true;
                    for (const li of limitCasts) { const rewritten = this.coreArgShadowLimitCastWrite (bodyLines[li], alias, type); if (rewritten === null) { ok = false; break; } rewrites.push ([ li, rewritten ]); }
                    if (ok && rewrites.length === limitCasts.length) {
                        bodyLines[k] = dindent + type + ' ' + alias + ' = ' + source + ';';
                        for (const [ li, rewritten ] of rewrites) { bodyLines[li] = rewritten; }
                        changed = true;
                    }
                }
            }
            return changed;
        });
    }
    finalizeCoreArgTypes (content: string): string { return this.dropRedundantCoreArgCasts (this.retypeCoreArgCopies (content)); }
    retypeIdentifierCopies (content: string): string {
        if (!/^\s*object \w+ = \w+;\s*$/m.test (content)) { return content; }
        const lines = content.split ('\n');
        const sigRe = /^(\s*)(?:public|private|protected|internal)\s+(?:static\s+)?(?:async\s+)?(?:virtual\s+|override\s+|sealed\s+|new\s+)*([\w<>., ?\[\]]+)\s+(\w+)\s*\((.*)\)\s*$/;
        const genericSigRe = /^(\s*)(?:public|private|protected|internal)\s+(?:static\s+)?(?:async\s+)?(?:virtual\s+|override\s+|sealed\s+|new\s+)*([\w<>., ?\[\]]+)\s+(\w+)<T>\s*\((.*)\)\s*$/;
        for (let i = 0; i < lines.length; i++) {
            const sig = sigRe.exec (lines[i]) ?? genericSigRe.exec (lines[i]);
            if (sig === null || lines[i + 1] !== sig[1] + '{') {
                continue; // only a method with its body block on the next line
            }
            const [ , indent, returnType, , plist ] = sig;
            const params = this.csharpParamTypes (plist);
            const bounds = this.methodBodyBounds (lines, i, indent);
            if (bounds === undefined) { continue; }
            const bodyEnd = bounds[1];
            const bodyLines = lines.slice (i + 2, bodyEnd);
            const locals: Record<string, string> = {};
            const localCounts: Record<string, number> = {};
            for (const line of bodyLines) {
                const decl = /^\s*([A-Za-z_][\w<>, ?\[\]]*?)\s+(\w+)\s*=/.exec (line);
                if (decl !== null) { locals[decl[2]] = decl[1].trim (); localCounts[decl[2]] = (localCounts[decl[2]] ?? 0) + 1; }
            }
            const declared: Record<string, string> = {};
            for (const name of Object.keys (params)) { if ((localCounts[name] ?? 0) === 0) { declared[name] = params[name]; } }
            for (const name of Object.keys (locals)) { if ((localCounts[name] ?? 0) === 1 && params[name] === undefined) { declared[name] = locals[name]; } }
            let changed = false;
            for (let k = 0; k < bodyLines.length; k++) {
                const decl = /^(\s*)object (\w+) = (\w+);\s*$/.exec (bodyLines[k]);
                if (decl === null) { continue; }
                const [ , dindent, alias, source ] = decl;
                if (IDENTIFIER_COPY_SKIPPED_ALIASES.indexOf (alias) !== -1 || IDENTIFIER_COPY_SKIPPED_SOURCES.indexOf (source) !== -1) { continue; }
                const type = declared[source];
                if (type === undefined || IDENTIFIER_COPY_TYPES.indexOf (type) === -1) { continue; }
                if (this.identifierCopyIsProvable (bodyLines, alias, type, returnType, k, declared)) {
                    bodyLines[k] = dindent + type + ' ' + alias + ' = ' + source + ';';
                    const boxed = new RegExp ('^(\\s*)' + alias + ' = \\(\\(object\\)\\((' + alias + ' == null \\? null : ' + alias + ' \\+ .*)\\)\\);(\\s*//.*)?$');
                    for (let w = 0; w < bodyLines.length; w++) { bodyLines[w] = bodyLines[w].replace (boxed, (_m, wi, e, c) => wi + alias + ' = (' + e + ');' + (c ?? '')); }
                    changed = true;
                }
            }
            if (changed) { for (let k = 0; k < bodyLines.length; k++) { lines[i + 2 + k] = bodyLines[k]; } }
            i = bodyEnd;
        }
        return lines.join ('\n');
    }
    identifierCopyIsProvable (bodyLines: string[], alias: string, targetType: string, methodReturnType: string, skipLine: number, declared: Record<string, string>): boolean {
        const lines: string[] = [];
        const dictInits: boolean[] = [];
        const frames: number[][] = [];
        let inBlock = false;
        let depth = 0;
        for (const raw of bodyLines) {
            let line = raw;
            if (inBlock) { const end = line.indexOf ('*/'); if (end === -1) { line = ''; } else { line = line.slice (end + 2); inBlock = false; } }
            const open = line.indexOf ('/*');
            if (open !== -1) { const end = line.indexOf ('*/', open); if (end === -1) { line = line.slice (0, open); inBlock = true; } else { line = line.slice (0, open) + line.slice (end + 2); } }
            const slash = this.coreArgShadowCommentAt (line);
            if (slash !== -1) { line = line.slice (0, slash); }
            while (frames.length > 0 && frames[frames.length - 1][0] > depth) { frames.pop (); }
            dictInits.push (frames.some ((frame) => frame[1] === 1));
            if (/(?:new Dictionary<string, object>|new List<object>|new object\[\])\s*\(?\s*\)?\s*\{/.test (line)) {
                const isDict = /new Dictionary<string, object>\s*\(?\s*\)?\s*\{/.test (line);
                frames.push ([ depth + this.coreArgShadowBraceDelta (line), isDict ? 1 : 0 ]);
            }
            depth += this.coreArgShadowBraceDelta (line);
            lines.push (line);
        }
        let reads = 0;
        for (let k = 0; k < lines.length; k++) {
            if (k === skipLine) { continue; }
            const line = lines[k];
            for (const at of this.coreArgShadowOccurrences (line, alias)) {
                const kind = this.identifierCopyUseKind (line, at, alias, targetType, methodReturnType, dictInits[k], declared);
                if (kind === '') { return false; }
                if (kind === 'read') { reads += 1; }
            }
        }
        return reads > 0;
    }
    identifierCopyUseKind (line: string, at: number, alias: string, targetType: string, methodReturnType: string, inDictInit: boolean, declared: Record<string, string>): string {
        const bare = (targetType === 'string?') ? 'string' : targetType;
        const known = this.coreArgShadowUseKind (line, at, alias, bare, methodReturnType, inDictInit);
        if (known !== '') { return known; }
        const pre = line.slice (0, at);
        const post = line.slice (at + alias.length);
        if (/(?:ref|out)\s+$/.test (pre)) { return ''; }
        const lead = /^\s*(\w+)/.exec (line);
        if (bare === 'string' && lead !== null && lead[1] === alias && this.identifierCopyBoxedConcatWrite (line.slice (lead[0].length), alias)) { return (pre.trim () === '') ? 'write' : 'read'; }
        if (bare === 'string' && methodReturnType === 'string?' && /^\s*return \(\(string\?\)\(\(object\)\($/.test (pre) && /^\)\)\);\s*$/.test (post)) { return 'read'; }
        if (pre.trim () === '') { const m = /^\s*(?:\?\?=|=)\s*(.*?);?\s*$/.exec (post); if (m !== null && this.identifierCopyRhsIsTyped (m[1].trim (), targetType, declared)) { return 'write'; } return ''; }
        const postl = post.replace (/^\s+/, '');
        if (postl.charAt (0) === ',' || postl.charAt (0) === ')') {
            const callee = this.coreArgShadowCallee (line, at);
            if (callee !== null && IDENTIFIER_COPY_IDENTITY_CALLEES.indexOf (callee[0].split ('.').pop () as string) !== -1) { return 'read'; }
            const generic = this.coreArgShadowCallee (line.replace (/<T>\(/g, '   ('), at);
            if (generic !== null && generic[0].startsWith ('this.') && IDENTIFIER_COPY_OBJECT_CALLEES.indexOf (generic[0].slice (5)) !== -1) { return 'read'; }
        }
        const assign = /^(\w+)\s*=\s*$/.exec (pre.trim ());
        if (assign !== null && postl.trim () === ';') {
            const target = declared[assign[1]];
            if (target === 'object' || target === targetType || IDENTIFIER_COPY_WIDENING[targetType + '->' + target] === true) { return 'read'; }
        }
        return '';
    }
    identifierCopyStringConcatIsTyped (rhs: string): boolean {
        let text = rhs.trim ();
        while (text.startsWith ('(') && this.identifierCopyGroupEnd (text, 0) === text.length - 1) { text = text.slice (1, -1).trim (); }
        const operands: string[] = [];
        let depth = 0;
        let start = 0;
        let i = 0;
        while (i < text.length) {
            const ch = text[i];
            if (ch === '"' || ch === '\'') { i = this.coreArgShadowSkipLiteral (text, i); continue; }
            if (ch === '(' || ch === '[' || ch === '{') {
                depth += 1;
            } else if (ch === ')' || ch === ']' || ch === '}') {
                depth -= 1;
            } else if (depth === 0) {
                if (ch === '+') {
                    if (text[i + 1] === '+' || text[i + 1] === '=') { return false; }
                    operands.push (text.slice (start, i).trim ());
                    start = i + 1;
                } else if ('?:=<>!&|-'.indexOf (ch) !== -1) { return false; }
            }
            i += 1;
        }
        operands.push (text.slice (start).trim ());
        if (operands.length < 2 || operands.some ((operand) => operand === '')) { return false; }
        return operands.some ((operand) => /^"(?:[^"\\]|\\.)*"$/.test (operand) || (operand.startsWith ('(') && this.identifierCopyStringConcatIsTyped (operand)));
    }
    identifierCopyBoxedConcatWrite (post: string, alias: string): boolean {
        const m = /^\s*=\s*\(\(object\)\((\w+) == null \? null : (\w+) \+ (.*)\)\);(?:\s*\/\/.*)?\s*$/.exec (post);
        if (m === null || m[1] !== alias || m[2] !== alias) { return false; }
        const operand = m[3].trim ();
        if (/^"(?:[^"\\]|\\.)*"$/.test (operand) || /^\w+$/.test (operand)) { return true; }
        const cast = /^\(string\)\(object\)(\(.*\))$/.exec (operand);
        const group = cast === null ? operand : cast[1];
        return group.startsWith ('(') && this.identifierCopyGroupEnd (group, 0) === group.length - 1;
    }
    identifierCopyGroupEnd (text: string, open: number): number {
        let depth = 0;
        let i = open;
        while (i < text.length) {
            const ch = text[i];
            if (ch === '"' || ch === '\'') { i = this.coreArgShadowSkipLiteral (text, i); continue; }
            if (ch === '(') { depth += 1; } else if (ch === ')') { depth -= 1; if (depth === 0) { return i; } }
            i += 1;
        }
        return -1;
    }
    identifierCopyStringArmIsTyped (arm: string, declared: Record<string, string>): boolean {
        if (/^"(?:[^"\\]|\\.)*"$/.test (arm)) { return true; }
        if (/^\w+$/.test (arm)) { const type = declared[arm]; return type === 'string' || type === 'string?'; }
        return false;
    }
    identifierCopyRhsIsTyped (rhs: string, targetType: string, declared: Record<string, string>): boolean {
        if (targetType === 'string' || targetType === 'string?') {
            if (/^this\.safeOutcomeSymbol\s*\(/.test (rhs) || /^\w+\.ToString\s*\(\s*\)$/.test (rhs) || /^\(\w+ as String\)\.PadLeft\s*\(/.test (rhs)) { return true; }
            if (this.identifierCopyStringConcatIsTyped (rhs)) { return true; }
            const flagArms = /^\w+\s*\?\s*(\S+)\s*:\s*(\S+)$/.exec (rhs);
            if (flagArms !== null && this.identifierCopyStringArmIsTyped (flagArms[1], declared) && this.identifierCopyStringArmIsTyped (flagArms[2], declared)) { return true; }
            const arms = /^.*?\)\s*\?\s*(.*?)\s*:\s*(.*?)\s*$/.exec (rhs);
            if (arms !== null && arms[0].indexOf ('?') !== -1 && this.identifierCopyStringArmIsTyped (arms[1], declared) && this.identifierCopyStringArmIsTyped (arms[2], declared)) { return true; }
        }
        if (/^\w+$/.test (rhs)) {
            const source = declared[rhs];
            if (source !== undefined && source !== 'object' && source !== 'var') { if (source === targetType || IDENTIFIER_COPY_WIDENING[source + '->' + targetType] === true) return true; }
        }
        return false;
    }
    dropStringTimeframeCasts (content: string): string {
        content = this.ohlcvDictContent (content);
        content = this.retypeTypedCoreConsumers (content);
        if (!content.includes ('(string)timeframe')) { return content; }
        const names = [ 'timeframe', 'timeframeVar' ];
        return this.csharpPublicMethodBodies (content, (bodyLines, returnType, declared) => {
            if (!bodyLines.some ((line) => line.includes ('(string)timeframe'))) { return false; }
            for (const line of bodyLines) {
                for (const name of names) { const decl = new RegExp ('^\\s*([A-Za-z_][\\w<>,?\\[\\] .]*)\\s+' + name + '\\s*[=;]').exec (line); if (decl !== null) { declared[name] = decl[1].trim (); } }
            }
            let changed = false;
            for (const name of names) {
                const type = declared[name];
                if (type !== 'string' && type !== 'string?') { continue; }
                for (let k = 0; k < bodyLines.length; k++) {
                    let line = bodyLines[k];
                    for (;;) {
                        const rewritten = this.dropStringCastToken (line, name);
                        if (rewritten === line) { break; }
                        line = rewritten;
                        changed = true;
                    }
                    bodyLines[k] = line;
                }
            }
            return changed;
        });
    }
    methodBodyBounds (lines: string[], i: number, indent: string): [ number, number ] | undefined {
        let bodyStart = i + 1;
        while (bodyStart < lines.length && lines[bodyStart].trim () !== '{') { bodyStart++; }
        if (bodyStart >= lines.length) { return undefined; }
        let bodyEnd = lines.length - 1;
        for (let j = bodyStart + 1; j < lines.length; j++) { if (lines[j] === indent + '}') { bodyEnd = j; break; } }
        return [ bodyStart, bodyEnd ];
    }
    csharpParamTypes (plist: string): Record<string, string> {
        const types: Record<string, string> = {};
        for (const param of this.splitCsharpParams (plist)) { const parts = param.split ('=')[0].trim ().split (/\s+/); if (parts.length >= 2) { types[parts[parts.length - 1]] = parts.slice (0, -1).join (' '); } }
        return types;
    }
    csharpPublicMethodBodies (content: string, visit: (bodyLines: string[], returnType: string, types: Record<string, string>) => boolean): string {
        const lines = content.split ('\n');
        const sigRe = /^(\s*)public (async )?(virtual|override) (Task<\([\w<>., ?]+\)>|[\w<>., ?]+) (\w+)(?:<T>)?\((.*)\)\s*$/;
        for (let i = 0; i < lines.length; i++) {
            const sig = sigRe.exec (lines[i]);
            if (sig === null) { continue; }
            const [ , indent, , , returnType, , plist ] = sig;
            const bounds = this.methodBodyBounds (lines, i, indent);
            if (bounds === undefined) { continue; }
            const [ bodyStart, bodyEnd ] = bounds;
            const bodyLines = lines.slice (bodyStart + 1, bodyEnd);
            const types = this.csharpParamTypes (plist);
            const changed = visit (bodyLines, returnType, types);
            if (changed) { for (let k = 0; k < bodyLines.length; k++) { lines[bodyStart + 1 + k] = bodyLines[k]; } }
            i = bodyEnd;
        }
        return lines.join ('\n');
    }
    dropStringCastToken (line: string, name: string): string {
        const token = '(string)' + name;
        let out = line;
        let from = 0;
        for (;;) {
            const at = out.indexOf (token, from);
            if (at === -1) { return out; }
            const after = out[at + token.length];
            if (after !== undefined && /[\w.]/.test (after)) { from = at + token.length; continue; }
            const before = at > 0 ? out[at - 1] : undefined;
            const beforeBefore = at > 1 ? out[at - 2] : undefined;
            const outerCast = before === '(' && beforeBefore === ')' && out.slice (0, at - 1).endsWith ('(string)');
            const groups = outerCast || (before === '(' && beforeBefore !== undefined && !/[\w)]/.test (beforeBefore));
            if (groups && after === ')') { out = out.slice (0, at - 1) + name + out.slice (at + token.length + 1); from = at - 1 + name.length; continue; }
            out = out.slice (0, at) + name + out.slice (at + token.length);
            from = at + name.length;
        }
    }
    removeRedundantClientCasts (content: string): string {
        if (!/\(\(WebSocketClient\)client\)|\(client as WebSocketClient[,)]/.test (content)) { return content; }
        const lines = content.split ('\n');
        const sigRe = /^(\s*)public (async )?(virtual|override) ([\w<>., ?]+) (\w+)(?:<T>)?\((.*)\)\s*$/;
        const redeclRe = /^\s*(var|object|WebSocketClient)\s+client\s*=/;
        for (let i = 0; i < lines.length; i++) {
            const sig = sigRe.exec (lines[i]);
            if (sig === null) { continue; }
            const [ , indent, , , , , plist ] = sig;
            let typed = this.splitCsharpParams (plist).some ((param) => { const decl = param.split ('=')[0].trim ().split (/\s+/); return decl.length >= 2 && decl[decl.length - 1] === 'client' && /WebSocketClient$/.test (decl[decl.length - 2]); });
            const bounds = this.methodBodyBounds (lines, i, indent);
            if (bounds === undefined) { continue; }
            const [ bodyStart, bodyEnd ] = bounds;
            let changed = false;
            for (let k = bodyStart + 1; k < bodyEnd; k++) {
                const line = lines[k];
                if (line.trim ().startsWith ('//')) { continue; }
                const redecl = redeclRe.exec (line);
                if (redecl !== null) {
                    const declared = redecl[1];
                    const init = line.substring (line.indexOf ('=') + 1).trim ();
                    typed = (declared === 'WebSocketClient') || (declared === 'var' && /^this\.client\s*\(/.test (init));
                    continue;
                }
                if (!typed) { continue; }
                const fixed = line .split ('((WebSocketClient)client)').join ('client') .split ('(client as WebSocketClient,').join ('(client,') .split ('(client as WebSocketClient)').join ('client');
                if (fixed !== line) { lines[k] = fixed; changed = true; }
            }
            if (changed) { i = bodyEnd; }
        }
        return lines.join ('\n');
    }
    typeCollectionReturns (content: string): string {
        if (!COLLECTION_RETURN_METHODS.concat (COLLECTION_RETURN_DICT_METHODS).some ((name) => content.includes (' object ' + name + '('))) { return content; }
        const targets = new Map<string, string> ();
        for (const name of COLLECTION_RETURN_METHODS) { targets.set (name, 'IList<object>'); }
        for (const name of COLLECTION_RETURN_DICT_METHODS) { targets.set (name, 'Dictionary<string, object>'); }
        const lines = content.split ('\n');
        const sigRe = /^(\s*)public (async )?(virtual|override) object (\w+)(?:<T>)?\((.*)\)\s*$/;
        for (let i = 0; i < lines.length; i++) {
            const sig = sigRe.exec (lines[i]);
            if (!sig || !targets.has (sig[4])) { continue; }
            const [ , indent, , , methodName, plist ] = sig;
            const target = targets.get (methodName) as string;
            const bounds = this.methodBodyBounds (lines, i, indent);
            if (bounds === undefined) { continue; }
            const [ bodyStart, bodyEnd ] = bounds;
            const paramNames = this.splitCsharpParams (plist) .map ((p) => p.split ('=')[0].trim ().split (/\s+/).pop ()) .filter ((p) => p !== undefined) as string[];
            lines[i] = lines[i].replace (' object ' + methodName + '(', ' ' + target + ' ' + methodName + '(');
            if (target !== 'IList<object>') {
                continue; // dict returns need no return-site normalization
            }
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const line = lines[j];
                const trimmed = line.trim ();
                if (!trimmed.startsWith ('return ')) { continue; }
                const pad = line.substring (0, line.length - line.trimStart ().length);
                const slice = /^return this\.arraySlice\((.*)\);\s*$/.exec (trimmed);
                if (slice) { lines[j] = `${pad}return this.toArray(this.arraySlice(${slice[1]}));`; continue; }
                if (trimmed.startsWith ('return ((object)this.')) {
                    const inner = trimmed.substring ('return ((object)this.'.length);
                    const called = /^(\w+)\(/.exec (inner);
                    if (called && targets.has (called[1])) { lines[j] = pad + 'return this.' + inner.replace (/\)\);\s*$/, ');'); continue; }
                }
                const ident = /^return (\w+);\s*$/.exec (trimmed);
                if (ident && paramNames.includes (ident[1])) { lines[j] = `${pad}return this.toArray(${ident[1]});`; continue; }
            }
        }
        return lines.join ('\n');
    }
    genericFilterFamily (content: string): string {
        const names = [ 'filterByLimit', 'filterBySinceLimit', 'filterByValueSinceLimit', 'filterBySymbolSinceLimit', 'filterByCurrencySinceLimit' ];
        const lines = content.split ('\n');
        const sigRe = /^(\s*)public virtual IList<object> (\w+)\(IList<object> array, (.*)\)\s*$/;
        for (let i = 0; i < lines.length; i++) {
            const sig = sigRe.exec (lines[i]);
            if (!sig || !names.includes (sig[2])) { continue; }
            const bounds = this.methodBodyBounds (lines, i, sig[1]);
            if (bounds === undefined) { continue; }
            lines[i] = `${sig[1]}public virtual List<T> ${sig[2]}<T>(IList<T> array, ${sig[3]})`;
            for (let j = bounds[0] + 1; j < bounds[1]; j++) {
                lines[j] = lines[j]
                    .replace (/^(\s*)IList<object> (parsedArray|result) = /, '$1IList<T> $2 = ')
                    .replace (/^(\s*)IList<T> parsedArray = array;$/, '$1IList<T> parsedArray = (array is ccxt.pro.SlimConcurrentList<T> live) ? live.ToArray() : array;')
                    .replace (/^(\s*)(return |result = )new List<object>\(\) \{\};$/, '$1$2new List<T>() {};')
                    .replace (/^(\s*)object entry = parsedArray\[i\];$/, '$1T entry = parsedArray[i];')
                    .replace (/^(\s*)return array;$/, '$1return (array == null) ? null : (array as List<T> ?? new List<T>(array));')
                    .replace (/(\? array\[[^\]]*\]) : null\)/g, '$1 : default)');
            }
        }
        const dedupeRe = /^(\s*)public virtual IList<object> removeRepeatedElementsFromArray\(IList<object> input, (.*)\)\s*$/;
        for (let i = 0; i < lines.length; i++) {
            const sig = dedupeRe.exec (lines[i]);
            if (!sig) { continue; }
            const bounds = this.methodBodyBounds (lines, i, sig[1]);
            if (bounds === undefined) { continue; }
            lines[i] = `${sig[1]}public virtual IList<T> removeRepeatedElementsFromArray<T>(IList<T> input, ${sig[2]})`;
            for (let j = bounds[0] + 1; j < bounds[1]; j++) {
                lines[j] = lines[j]
                    .replace (/^(\s*)List<object> uniqueResult = new List<object>\(\) \{\};$/, '$1List<T> uniqueResult = new List<T>() {};')
                    .replace (/^(\s*)object entry = input\[i\];$/, '$1T entry = input[i];');
            }
            break;
        }
        const filterByArrayRe = /^(\s*)public virtual object filterByArray\(IList<object> objects, (.*)\)\s*$/;
        for (let i = 0; i < lines.length; i++) {
            const sig = filterByArrayRe.exec (lines[i]);
            if (!sig) { continue; }
            const bounds = this.methodBodyBounds (lines, i, sig[1]);
            if (bounds === undefined) { continue; }
            for (let j = bounds[0] + 1; j < bounds[1]; j++) {
                lines[j] = lines[j].replace (
                    /^(\s*)IList<object> objectsValue = (?:this\.toArray\(objects\)|objects);$/,
                    '$1IList<object> objectsValue = (objects is ccxt.pro.SlimConcurrentList<object> live) ? live.ToArray() : objects;'
                );
            }
            break;
        }
        return lines.join ('\n');
    }
    coreArgCastDeclaredType (content: string, at: number, name: string): string {
        const declRe = new RegExp ('(?<![\\w.])(string\\?|string|object|Int64\\?|Int64|double\\?|double|bool\\?|bool)\\s+' + name + '\\b(?!\\s*\\()', 'g');
        const sigRe = /^(\s*)public (async )?(virtual|override) ([\w<>., ?]+) (\w+)(?:<T>)?\((.*)\)\s*$/;
        let offset = at;
        let delta = 0;
        for (;;) {
            const lineStart = content.lastIndexOf ('\n', offset - 1) + 1;
            let text = content.slice (lineStart, offset);
            const comment = this.coreArgShadowCommentAt (text);
            if (comment !== -1) { text = text.slice (0, comment); }
            let last: RegExpExecArray | null = null;
            declRe.lastIndex = 0;
            for (;;) { const m = declRe.exec (text); if (m === null) { break; } last = m; declRe.lastIndex = m.index + m[0].length; }
            if (last !== null) { const after = this.coreArgShadowBraceDelta (text.slice (last.index + last[0].length)); if (delta + after >= 0) { return last[1]; } }
            if (sigRe.test (text)) { return ''; }
            delta += this.coreArgShadowBraceDelta (text);
            if (lineStart === 0) { return ''; }
            offset = lineStart - 1;
        }
    }
    dropRedundantCoreArgCasts (content: string): string {
        for (const name of CORE_ARG_CAST_EXEMPT_NAMES) {
            const needle = '((string)' + name + ')';
            let from = 0;
            for (;;) {
                const at = content.indexOf (needle, from);
                if (at === -1) { break; }
                const before = content[at - 1];
                const after = content[at + needle.length];
                const free = (before === undefined || !/[\w.]/.test (before)) && (after === undefined || !/\w/.test (after));
                if (free && this.coreArgCastDeclaredType (content, at, name) === 'string') { content = content.slice (0, at) + name + content.slice (at + needle.length); from = at + name.length; continue; }
                from = at + needle.length;
            }
        }
        return content;
    }
    retypePrintedReceiverCasts (content: string): string {
        const dictType = /^I?Dictionary<string, ?object>\??$/;
        content = this.retypeReceiverCasts (content, content.includes ('((IDictionary<string,object>)') || content.includes ('((IDictionary<string, object>)'), {
            needles: [ '((IDictionary<string,object>)', '((IDictionary<string, object>)' ],
            type: dictType,
            declRe: /^\s*(object|string\??|bool\??|Int64\??|double\??|int\??|long\??|var|byte\[\]|List<[^>]*>\??|IList<[^>]*>\??|Dictionary<[^>]*>\??|IDictionary<[^>]*>\??|ccxt\.[\w.<>?]+|Future\??|WebSocketClient\??|[A-Z][\w.<>, ?\[\]]*?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*[=;]/,
            paramRe: /^(?:ref\s+|out\s+|params\s+)?(.+?)\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*=.*)?$/,
            shadowed: (text: string, name: string) => [ ...text.matchAll (new RegExp ('[(,]\\s*([\\w.<>?\\[\\]]+(?:, ?[\\w.<>?]+>)?)\\s+' + name + '\\s*[,)]', 'g')) ].some ((m) => !dictType.test (m[1])),
            cast: (name: string) => new RegExp ('\\(\\(IDictionary<string, ?object>\\)' + name + '\\)(?=[.[])', 'g'),
            replacement: (name: string) => name,
        });
        return this.retypeReceiverCasts (content, content.includes ('((string)'), {
            needles: [ '((string)' ],
            type: /^string\??$/,
            declRe: /^\s*(object|string\??|bool\??|Int64\??|double\??|int\??|long\??|var|byte\[\]|List<[^>]*>|IList<[^>]*>|Dictionary<[^>]*>|IDictionary<[^>]*>|ccxt\.[\w.<>?]+|Future\??|WebSocketClient\??)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/,
            paramRe: /^(string\??)\s+([A-Za-z_][A-Za-z0-9_]*)/,
            shadowed: () => false,
            cast: (name: string) => new RegExp ('\\(\\(string\\)' + name + '\\)\\.(Split|ToUpper|ToLower|Replace|Trim|Length)\\b', 'g'),
            replacement: (name: string) => name + '.$1',
        });
    }
    retypeReceiverCasts (content: string, present: boolean, row: any): string {
        if (!present) { return content; }
        const sigRe = /^(\s*)public\s+(?:async\s+|virtual\s+|override\s+)+[\w<>., ?]+\s+\w+\s*\((.*)\)\s*$/;
        const lines = content.split ('\n');
        const needles: string[] | undefined = row.needles;
        for (let i = 0; i < lines.length; i++) {
            if (!lines[i].includes ('public ')) { continue; }
            const sig = sigRe.exec (lines[i]);
            if (sig === null) { continue; }
            const bounds = this.methodBodyBounds (lines, i, sig[1]);
            if (bounds === undefined) { continue; }
            const [ bodyStart, bodyEnd ] = bounds;
            const body = lines.slice (bodyStart + 1, bodyEnd);
            const text = body.join ('\n');
            if (needles !== undefined && needles.every ((n) => !text.includes (n))) { i = bodyEnd; continue; }
            const candidates = new Set<string> ();
            const blocked = new Set<string> ();
            for (const param of this.splitCsharpParams (sig[2])) { const declared = row.paramRe.exec (param.trim ()); if (declared !== null) { (row.type.test (declared[1]) ? candidates : blocked).add (declared[2]); } }
            for (let j = bodyStart + 1; j < bodyEnd; j++) { const declaration = row.declRe.exec (lines[j]); if (declaration !== null) { (row.type.test (declaration[1]) ? candidates : blocked).add (declaration[2]); } }
            let rewritten = text;
            for (const name of candidates) {
                if (blocked.has (name)) {
                    continue; // another binding of the name exists in this method
                }
                if (!text.includes (')' + name + ')')) { continue; }
                if (text.includes ('=>') && new RegExp ('\\b' + name + '\\b\\s*=>').test (text)) {
                    continue; // a lambda parameter of the same name would shadow it
                }
                if (new RegExp ('(?:\\bforeach|\\bcatch|\\bfor|\\busing|\\bfixed)\\s*\\([^)]*\\b' + name + '\\b').test (text)) {
                    continue; // a loop/catch variable of the same name would shadow it
                }
                if (!row.shadowed (text, name)) { rewritten = rewritten.replace (row.cast (name), row.replacement (name)); }
            }
            if (rewritten !== text) { const rewrittenBody = rewritten.split ('\n'); lines.splice (bodyStart + 1, body.length, ...rewrittenBody); i = bodyStart + rewrittenBody.length; }
        }
        return lines.join ('\n');
    }
    stripRedundantStringCasts (content: string): string {
        const targets = [ 'type', 'side', 'status', 'id', 'marketId' ];
        const declRe = new RegExp ('(?:^|[\\s(,])(string\\?|string|object|var|bool\\?|bool|Int64\\?|Int64|double\\?|double|int\\?|int|Dictionary<string, object>|List<object>|IList<object>|IDictionary<string, object>)\\s+(' + targets.join ('|') + ')(?![\\w])\\s*(?==|,|\\))', 'g');
        return this.stringCastPass (content, declRe, (allowed, blocked) => { const names = [ ...allowed ].filter ((n) => !blocked.has (n)); return (names.length === 0) ? undefined : (line) => this.dropStringCastsOnLine (line, names); });
    }
    stringCastPass (content: string, declRe: RegExp, rewriter: (allowed: Set<string>, blocked: Set<string>) => ((line: string) => string) | undefined): string {
        const lines = content.split ('\n');
        const sigLines = lines.flatMap ((line, i) => this.isCsharpMethodSignature (line) ? [ i ] : []);
        for (let k = 0; k < sigLines.length; k++) {
            const end = (k + 1 < sigLines.length) ? sigLines[k + 1] : lines.length;
            const code = lines.slice (sigLines[k] + 1, end).filter ((line) => !this.isCsharpCommentLine (line));
            const allowed = new Set<string> ();
            const blocked = new Set<string> ();
            for (const m of [ lines[sigLines[k]] ].concat (code).join ('\n').matchAll (declRe)) { (((m[1] === 'string') || (m[1] === 'string?')) ? allowed : blocked).add (m[2]); }
            const rewrite = rewriter (allowed, blocked);
            for (let j = sigLines[k] + 1; (rewrite !== undefined) && (j < end); j++) { if (!this.isCsharpCommentLine (lines[j])) { lines[j] = rewrite (lines[j]); } }
        }
        return lines.join ('\n');
    }
    isCsharpCommentLine (line: string): boolean { const trimmed = line.trim (); return trimmed.startsWith ('*') || trimmed.startsWith ('//') || trimmed.startsWith ('/*') || trimmed.endsWith ('*/'); }
    dropStringCastsOnLine (line: string, names: string[]): string {
        if (!line.includes ('((string)')) { return line; }
        const commentAt = this.coreArgShadowCommentAt (line, '"');
        const code = (commentAt === -1) ? line : line.substring (0, commentAt);
        const tail = (commentAt === -1) ? '' : line.substring (commentAt);
        let out = '';
        let i = 0;
        while (i < code.length) {
            const quote = code.indexOf ('"', i);
            if (quote === -1) { out += this.dropStringCasts (code.substring (i), names); break; }
            out += this.dropStringCasts (code.substring (i, quote), names);
            const close = this.coreArgShadowSkipLiteral (code, quote);
            out += code.substring (quote, close);
            i = close;
        }
        return out + tail;
    }
    dropStringCasts (span: string, names: string[]): string {
        let out = span;
        for (let round = 0; round < 3; round++) {
            let changed = false;
            for (const name of names) {
                const re = new RegExp ('\\(\\(string\\)' + name + '\\)', 'g');
                out = out.replace (re, (match: string, ...rest: any[]) => {
                    const offset = rest[rest.length - 2] as number;
                    const input = rest[rest.length - 1] as string;
                    const before = (offset > 0) ? input[offset - 1] : '';
                    const after = input[offset + match.length] || '';
                    if (/[A-Za-z0-9_]/.test (before)) { return match; }
                    changed = true;
                    return name;
                });
            }
            if (!changed) { break; }
        }
        return out;
    }
    dropIdentityStringCasts (content: string): string {
        if (!content.includes ('((string)')) { return content; }
        const fields = new Set<string> (STRING_PRODUCER_FIELDS);
        const declared = new Map<string, string> ();
        for (const m of content.matchAll (/^\s*public\s+(?:static\s+|virtual\s+|override\s+|async\s+|new\s+)*([A-Za-z_][\w<>.,?\[\]]*)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm)) {
            const previous = declared.get (m[2]);
            if (previous === undefined) { declared.set (m[2], m[1]); } else if (previous !== m[1]) { declared.set (m[2], '*'); }
        }
        const stringProducer = (name: string): boolean => { if (declared.has (name)) { const ret = declared.get (name); return (ret === 'string') || (ret === 'string?'); } return STRING_PRODUCER_HELPERS[name] !== undefined; };
        const declRe = new RegExp ('(?:^|[\\s(,])(string\\?|string|object|var|bool\\?|bool|Int64\\?|Int64|double\\?|double|int\\?|int|Dictionary<string, object>|IDictionary<string, object>|List<object>|IList<object>|ccxt\\.[\\w.<>?]+|[A-Z][\\w.]*)\\s+([A-Za-z_][A-Za-z0-9_]*)(?![\\w])\\s*(?==|,|\\))', 'g');
        const lines = content.split ('\n');
        const sigLines = lines.flatMap ((line, i) => this.isCsharpMethodSignature (line) ? [ i ] : []);
        let region = 0;
        return this.stringCastPass (content, declRe, (allowed, blocked) => {
            const k = region++;
            const body = lines.slice (sigLines[k] + 1, (k + 1 < sigLines.length) ? sigLines[k + 1] : lines.length).join ('\n');
            const veto = (name: string): boolean => blocked.has (name)
                || new RegExp ('\\b' + name + '\\b\\s*=>').test (body)
                || new RegExp ('\\([^()]*\\b' + name + '\\b[^()]*\\)\\s*=>').test (body)
                || new RegExp ('(?:\\bforeach|\\bcatch|\\bfor|\\busing|\\bfixed)\\s*\\([^)]*\\b' + name + '\\b').test (body);
            return (line) => this.dropIdentityStringCastsOnLine (line, allowed, veto, stringProducer, fields);
        });
    }
    dropIdentityStringCastsOnLine (line: string, allowed: Set<string>, veto: (name: string) => boolean,
                                  stringProducer: (name: string) => boolean, fields: Set<string>): string {
        if (!line.includes ('((string)')) { return line; }
        let out = line;
        for (let round = 0; round < 6; round++) {
            const commentAt = this.coreArgShadowCommentAt (out, '"');
            const masked = this.maskCsharpLiterals ((commentAt === -1) ? out : out.substring (0, commentAt));
            const removals: number[][][] = [];
            let from = 0;
            let lastEnd = -1;
            for (;;) {
                const at = masked.indexOf ('((string)', from);
                if (at === -1) { break; }
                from = at + 9;
                if (at < lastEnd) {
                    continue; // nested in a removal already accepted on this line -- next round
                }
                const removal = this.identityStringCastRemoval (out, masked, at, allowed, veto, stringProducer, fields);
                if (removal !== null) { removals.push (removal); lastEnd = removal[removal.length - 1][1]; }
            }
            if (removals.length === 0) { break; }
            for (let i = removals.length - 1; i >= 0; i--) { const ranges = removals[i]; for (let r = ranges.length - 1; r >= 0; r--) { const [ a, b ] = ranges[r]; out = out.substring (0, a) + out.substring (b); } }
        }
        return out;
    }
    identityStringCastRemoval (line: string, masked: string, at: number, allowed: Set<string>,
                               veto: (name: string) => boolean, stringProducer: (name: string) => boolean,
                               fields: Set<string>): number[][] | null {
        const open = at + 9;
        let depth = 0;
        let term = -1;
        for (let i = open; i < masked.length; i++) {
            const ch = masked[i];
            if (ch === '(') {
                depth++;
            } else if (ch === ')') { if (depth === 0) { term = i; break; } depth--; } else if ((depth === 0) && ((ch === ',') || (ch === ';') || (ch === '}') || (ch === ']'))) { term = i; break; }
        }
        if (term === -1) { return null; }
        const operand = line.substring (open, term).trim ();
        if (!this.identityStringOperand (operand, allowed, veto, stringProducer, fields)) { return null; }
        const before = (at > 0) ? masked[at - 1] : '';
        const prevWord = /([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec (masked.substring (0, at));
        let callParen = /[A-Za-z0-9_\]]/.test (before);
        if (!callParen && (before === ')')) {
            const group = csharpMatchingClose (masked, at - 1, ')', '(', '', -1);
            const beforeGroup = (group > 0) ? masked[group - 1] : '';
            callParen = /[A-Za-z0-9_\]]/.test (beforeGroup);
        }
        if (!callParen && (prevWord !== null) && !CALL_PRECEDING_KEYWORDS.has (prevWord[1])) { callParen = true; }
        if (callParen) { return [ [ at + 1, at + 9 ] ]; }
        if ((masked[term] !== ')') || (csharpMatchingClose (masked, at, '(', ')', '"') !== term)) { return null; }
        return [ [ at, at + 9 ], [ term, term + 1 ] ];
    }
    identityStringOperand (operand: string, allowed: Set<string>, veto: (name: string) => boolean,
                           stringProducer: (name: string) => boolean, fields: Set<string>): boolean {
        if (operand.startsWith ('"') || operand.startsWith ('@"') || operand.startsWith ('$"')) {
            return true; // a string literal IS a string
        }
        if (operand.startsWith ('((string)') || operand.startsWith ('(string)')) {
            return true; // a nested cast to `string` already yields a `string`
        }
        const call = /^this\.([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec (operand);
        if (call !== null) { return stringProducer (call[1]); }
        const field = /^this\.([A-Za-z_][A-Za-z0-9_]*)$/.exec (operand);
        if (field !== null) { return fields.has (field[1]); }
        const ident = /^([A-Za-z_][A-Za-z0-9_]*)$/.exec (operand);
        if (ident !== null) { return allowed.has (ident[1]) && !veto (ident[1]); }
        return false;
    }
    isCsharpMethodSignature (line: string): boolean { return line.startsWith ('    ') && line.indexOf (')') !== -1 && /^    (?:public|private|protected|internal)\b.*\)\s*$/.test (line); }
    foldIdentityStringCasts (content: string): string {
        const CALLEES = [ 'this.numberToString(', 'this.json(', 'this.intToBase16(', 'this.urlencode(' ];
        let out = '';
        let i = 0;
        const len = content.length;
        for (;;) {
            const at = content.indexOf ('((string)', i);
            if (at === -1) { out += content.substring (i); break; }
            let p = at - 1;
            while (p >= 0) { const cc = content.charCodeAt (p); if (cc === 32 || cc === 9 || cc === 10 || cc === 13 || cc === 12 || cc === 11) { p--; continue; } break; }
            let prevWordName: string | null = null;
            if (p >= 0) {
                let q = p;
                while (q >= 0) { const cc = content.charCodeAt (q); if ((cc >= 48 && cc <= 57) || (cc >= 65 && cc <= 90) || (cc >= 97 && cc <= 122) || cc === 95) { q--; continue; } break; }
                let start = q + 1;
                while (start <= p && content.charCodeAt (start) >= 48 && content.charCodeAt (start) <= 57) { start++; }
                if (start <= p) { prevWordName = content.substring (start, p + 1); }
            }
            if (prevWordName !== null && !CALL_PRECEDING_KEYWORDS.has (prevWordName)) { out += content.substring (i, at + 9); i = at + 9; continue; }
            const body = at + 9;
            let end = -1; // index just past the cast's own closing `)`
            if (content.charCodeAt (body) === 34) {
                let s = body + 1;
                while (s < len) {
                    const ch = content.charCodeAt (s);
                    if (ch === 92) { s += 2; continue; }
                    if (ch === 34) { if (content.charCodeAt (s + 1) === 41) { end = s + 2; } break; }
                    if (ch === 10 || ch === 13) { break; }
                    s++;
                }
            } else {
                let open = -1;
                for (let k = 0; k < CALLEES.length; k++) { if (content.startsWith (CALLEES[k], body)) { open = body + CALLEES[k].length - 1; break; } }
                if (open === -1 && content.startsWith ('Precise.string', body)) {
                    let s = body + 14;
                    while (s < len) { const cc = content.charCodeAt (s); if ((cc >= 48 && cc <= 57) || (cc >= 65 && cc <= 90) || (cc >= 97 && cc <= 122) || cc === 95) { s++; continue; } break; }
                    if (content.charCodeAt (s) === 40) { open = s; }
                }
                if (open !== -1) { const close = csharpMatchingClose (content, open, '(', ')', '"'); if (close !== -1 && content.charCodeAt (close + 1) === 41) { end = close + 2; } }
            }
            if (end === -1) { out += content.substring (i, at + 9); i = at + 9; continue; }
            if (csharpMatchingClose (content, at, '(', ')', '"') !== end - 1) { out += content.substring (i, at + 9); i = at + 9; continue; }
            out += content.substring (i, at) + content.substring (at + 9, end - 1);
            i = end;
        }
        return out;
    }
    nativeListHelperCalls (content: string): string {
        content = this.csharpOrderbookCacheCasts (content);
        content = this.csharpListResultToArray (content);
        const masked = this.maskCsharpLiterals (content);
        const lines = content.split ('\n');
        const maskedLines = masked.split ('\n');
        const returns = this.csharpFileReturnTypes (maskedLines);
        const starts: number[] = [];
        let offset = 0;
        for (const line of lines) { starts.push (offset); offset += line.length + 1; }
        const depth: number[] = [];
        let braces = 0;
        for (const line of maskedLines) { depth.push (braces); braces += this.csharpBraceDelta (line); }
        const pieces: string[] = [];
        let cursor = 0;
        let line = 0;
        while (line < lines.length) {
            if ((depth[line] > 1) || !CSHARP_MEMBER_SIGNATURE.test (maskedLines[line]) || (maskedLines[line].indexOf ('(') < 0)) { line++; continue; }
            const span = this.csharpMethodBodySpan (maskedLines, line);
            if (span === undefined) { line++; continue; }
            const [ a, b ] = span;
            if (starts[a] < cursor) { line = b + 1; continue; }
            const { lists, nonNull, caches } = this.csharpTypedListReceivers (maskedLines.slice (a, b + 1));
            const temps = this.csharpTempHolderListTypes (maskedLines.slice (a, b + 1), returns);
            const end = starts[b] + lines[b].length;
            const region = content.substring (starts[a], end);
            if ((lists.size > 0) || (temps.size > 0) || (caches.size > 0)) {
                const regionMasked = maskedLines.slice (a, b + 1).join ('\n');
                let rewritten = (lists.size > 0) ? this.csharpNativeListCalls (region, lists, nonNull, regionMasked) : region;
                rewritten = this.csharpIdentityListCasts (rewritten, lists, temps, caches, (rewritten === region) ? regionMasked : undefined);
                if (rewritten !== region) { pieces.push (content.substring (cursor, starts[a])); pieces.push (rewritten); cursor = end; }
            }
            line = b + 1;
        }
        if (cursor === 0) { return content; }
        pieces.push (content.substring (cursor));
        return pieces.join ('');
    }
    maskCsharpLiterals (content: string): string {
        const len = content.length;
        let out = '';
        let last = 0;
        let i = 0;
        const blankRange = (from: number, to: number) => {
            if (from > last) out += content.slice (last, from);
            let k = from;
            while (k < to) { const nl = content.indexOf ('\n', k); if (nl === -1 || nl >= to) { out += ' '.repeat (to - k); break; } if (nl > k) out += ' '.repeat (nl - k); out += '\n'; k = nl + 1; }
            last = to;
        };
        while (i < len) {
            const ch = content.charCodeAt (i);
            const verbatim = (ch === 64) && (content.charCodeAt (i + 1) === 34);
            if (verbatim || ch === 34 || ch === 39) {
                const start = i;
                const quote = verbatim ? 34 : ch;
                i += verbatim ? 2 : 1;
                while (i < len) {
                    const c = content.charCodeAt (i);
                    if (!verbatim && c === 92 && i + 1 < len) { i += 2; continue; }
                    if (verbatim && c === 34 && content.charCodeAt (i + 1) === 34) { i += 2; continue; }
                    if (c === quote) { i++; break; }
                    if (c === 10) { i++; break; }
                    i++;
                }
                blankRange (start, i);
                continue;
            }
            if (ch === 47) {
                const next = content.charCodeAt (i + 1);
                if (next === 47) { const start = i; const nl = content.indexOf ('\n', i + 2); i = (nl === -1) ? len : nl; blankRange (start, i); continue; }
                if (next === 42) { const start = i; const close = content.indexOf ('*/', i + 2); i = (close === -1) ? len : close + 2; blankRange (start, i); continue; }
            }
            i++;
        }
        if (last === 0) return content;
        if (last < len) out += content.slice (last);
        return out;
    }
    csharpBraceDelta (maskedLine: string): number {
        let delta = 0;
        for (let i = 0; i < maskedLine.length; i++) {
            const c = maskedLine.charCodeAt (i);
            if (c === 123) { delta++; } else if (c === 125) { delta--; }
        }
        return delta;
    }
    csharpMethodBodySpan (maskedLines: string[], start: number): [ number, number ] | undefined {
        let open = start;
        while ((open < maskedLines.length) && (open - start < 40) && (maskedLines[open].indexOf ('{') < 0)) { open++; }
        if (open >= maskedLines.length) { return undefined; }
        let braces = 0;
        for (let k = open; k < maskedLines.length; k++) { braces += this.csharpBraceDelta (maskedLines[k]); if (braces <= 0) { return [ start, k ]; } }
        return undefined;
    }
    csharpTypedListReceivers (maskedLines: string[]) {
        const declTypes = new Map<string, Set<string>>();
        const writes = new Map<string, string[]> ();
        const unsafe = new Set<string> ();
        const declare = (name: string, type: string) => { const types = declTypes.get (name) ?? new Set<string> (); types.add (type); declTypes.set (name, types); };
        let signatureEnd = maskedLines.length - 1;
        for (let k = 0; k < maskedLines.length; k++) { if (maskedLines[k].indexOf ('{') >= 0) { signatureEnd = k; break; } }
        const signature = maskedLines.slice (0, signatureEnd + 1).join (' ');
        const open = signature.indexOf ('(');
        if (open >= 0) {
            const close = csharpMatchingClose (signature, open, '([{', ')]}');
            if (close > 0) {
                for (const arg of this.splitCsharpParams (signature.substring (open + 1, close))) {
                    const param = CSHARP_TYPED_BINDING.exec (arg);
                    if (param && !CSHARP_NON_TYPES.has (param[1])) { declare (param[2], param[1]); unsafe.add (param[2]); }
                }
            }
        }
        for (let k = signatureEnd + 1; k < maskedLines.length; k++) {
            const line = maskedLines[k];
            const hasEq = line.indexOf ('=') !== -1;
            if (hasEq) {
                const sink = /^\s*([A-Za-z_]\w*)\s*(?:\+=|-=|\*=|\/=|\?\?=|&=|\|=|\^=|<<=|>>=)/.exec (line);
                if (sink) { unsafe.add (sink[1]); }
            }
            if ((line.indexOf ('ref ') !== -1 || line.indexOf ('out ') !== -1) && /\b(?:ref|out)\s+[A-Za-z_]\w*/.test (line)) { for (const m of line.matchAll (/\b(?:ref|out)\s+([A-Za-z_]\w*)/g)) { unsafe.add (m[1]); } }
            if (hasEq) {
                const declaration = CSHARP_TYPED_BINDING.exec (line);
                if (declaration && !CSHARP_NON_TYPES.has (declaration[1])) {
                    declare (declaration[2], declaration[1]);
                    writes.set (declaration[2], [ declaration[3].trim () ].concat (writes.get (declaration[2]) ?? []));
                    continue;
                }
            }
            const bare = CSHARP_BARE_DECLARATION.exec (line);
            if (bare && !CSHARP_NON_TYPES.has (bare[1])) { declare (bare[2], bare[1]); unsafe.add (bare[2]); continue; }
            if (line.indexOf ('foreach') !== -1) {
                const foreach = /\bforeach\s*\(\s*([A-Za-z_][\w.]*(?:<[^<>]*>)?)\s+([A-Za-z_]\w*)\s+in\b/.exec (line);
                if (foreach && !CSHARP_NON_TYPES.has (foreach[1])) { declare (foreach[2], foreach[1]); continue; }
            }
            if (hasEq) {
                const assignment = /^\s*([A-Za-z_]\w*)\s*=(?!=)(.*)$/.exec (line);
                if (assignment && declTypes.has (assignment[1])) { writes.set (assignment[1], [].concat (writes.get (assignment[1]) ?? [], [ assignment[2].trim () ])); }
            }
        }
        const lists = new Map<string, string> ();
        for (const [ name, types ] of declTypes) { if (types.size === 1) { const type = types.values ().next ().value as string; if (CSHARP_LIST_TYPE_RECEIVER.test (type)) { lists.set (name, type); } } }
        const nonNull = new Set<string> ();
        for (let round = 0; round < 4; round++) {
            let changed = false;
            for (const name of lists.keys ()) {
                if (nonNull.has (name) || unsafe.has (name)) { continue; }
                const list = writes.get (name);
                if ((list === undefined) || (list.length === 0)) { continue; }
                if (list.every ((rhs) => this.csharpListWriteIsNonNull (rhs, nonNull))) { nonNull.add (name); changed = true; }
            }
            if (!changed) { break; }
        }
        const caches = new Set<string> ();
        for (const [ name, types ] of declTypes) { if ((types.size === 1) && /^ccxt\.pro\.ArrayCache\w*$/.test (types.values ().next ().value as string)) { caches.add (name); } }
        return { lists, nonNull, caches };
    }
    csharpListWriteIsNonNull (rhs: string, nonNull: Set<string>, depth = 0): boolean {
        if (depth > 4) { return false; }
        const text = rhs.replace (/;\s*$/, '').trim ();
        if (text.startsWith ('new ') || /\.ToList(?:<[^<>]*>)?\(\)$/.test (text)) return true;
        const safe = /\bthis\.(?:safeList[2N]?|safeValue[2N]?)\s*\(/.exec (text);
        if (safe !== null) {
            const open = text.indexOf ('(', safe.index);
            const close = csharpMatchingClose (text, open, '([{', ')]}');
            if (close < 0) { return false; }
            const args = this.splitCsharpParams (text.substring (open + 1, close));
            if (args.length < 3) {
                return false; // no default: the helper hands back null
            }
            const fallback = args[args.length - 1].trim ();
            if (!fallback.startsWith ('new List')) {
                return false; // `defaultValue as List<object>` is null for a non-list default
            }
            return this.csharpListWriteIsNonNull (fallback, nonNull, depth + 1);
        }
        if (/^[A-Za-z_]\w*$/.test (text)) { return nonNull.has (text); }
        return false;
    }
    csharpNativeListCalls (region: string, lists: Map<string, string>, nonNull: Set<string>, preMasked?: string): string {
        const masked = preMasked ?? this.maskCsharpLiterals (region);
        let out = '';
        let cursor = 0;
        let match: RegExpExecArray | null;
        CSHARP_LIST_RECEIVER_CALL.lastIndex = 0;
        while ((match = CSHARP_LIST_RECEIVER_CALL.exec (region)) !== null) {
            const at = match.index;
            if (masked[at] !== region[at]) {
                continue; // inside a literal or a comment
            }
            if ((at > 0) && /[\w.]/.test (region[at - 1])) {
                continue; // tail of a longer name
            }
            const name = match[1] ?? match[2];
            if (!lists.has (name)) { continue; }
            out += region.substring (cursor, at);
            const replacement = (match[1] !== undefined) ? (nonNull.has (name) ? name + '.Count' : name + '?.Count ?? 0') : name + '.' + match[3] + '()';
            const following = region.substring (at + match[0].length).replace (/^\s+/, '').charAt (0);
            const before = region.substring (0, at).replace (/\s+$/, '');
            const preceding = /(?:^|[^=<>!])=$/.test (before) ? '' : before.slice (-1);
            const operand = (following !== '' && '=<>!&|+-*/%^?:'.indexOf (following) !== -1) || (preceding !== '' && '=<>!&|+-*/%^?:'.indexOf (preceding) !== -1);
            out += (operand && replacement.includes ('??')) ? '(' + replacement + ')' : replacement;
            cursor = at + match[0].length;
        }
        if (cursor === 0) { return region; }
        out += region.substring (cursor);
        return out;
    }
    csharpIdentityListCasts (region: string, lists: Map<string, string>, temps: Map<string, string>, caches: Set<string> = new Set (), preMasked?: string): string {
        const names = new Map<string, string> (temps);
        for (const [ name, type ] of lists) { if (!names.has (name)) { names.set (name, type); } }
        if ((names.size === 0) && (caches.size === 0)) { return region; }
        let curMasked = preMasked;
        if (region.includes ('IList<object>') || region.includes ('List<object>')) {
            const prev = region;
            region = this.csharpReplaceUnmasked (region, CSHARP_IDENTITY_LIST_CAST, (match, at) => (((at > 0) && /[\w.]/.test (region[at - 1])) || !names.has (match[1]) || (names.get (match[1]) === 'IReadOnlyList<object>') || (names.get (match[1]) === 'List<Dictionary<string, object>>')) ? undefined : match[1] + match[2], curMasked);
            if (region !== prev) { curMasked = undefined; }
        }
        if (!region.includes ('this.toArray(')) { return region; }
        const widensReturn = /^\s*(?:public|protected|private|internal)\b[^(]*?\b(?:object|IList<object>|Task<object>|Task<IList<object>>)\s+[A-Za-z_]\w*\s*\(/.test (region);
        const masked = curMasked ?? this.maskCsharpLiterals (region);
        const prevToArr = region;
        region = this.csharpReplaceUnmasked (region, /\bthis\.toArray\(([A-Za-z_]\w*)\)/g, (match, at) => {
            const type = (lists.get (match[1]) ?? this.csharpScopedListDeclType (masked, at, match[1]))?.replace (/^IList<object>\?$/, 'IList<object>');
            const before = region.substring (Math.max (0, at - 120), at);
            const assigned = /(?:^|[;{}]\s*|\n\s*)([A-Za-z_]\w*)\s*=\s*$/.exec (before);
            const listDeclMatch = (type === 'List<object>') && !caches.has (match[1]) && (/\bList<object>\s+\w+\s*=\s*$/.test (before) || ((assigned !== null) && (lists.get (assigned[1]) === 'List<object>')));
            return (((at > 0) && /[\w.]/.test (region[at - 1])) || !((type === 'IList<object>') || listDeclMatch || (((type === 'List<object>') || (type === 'IReadOnlyList<object>') || caches.has (match[1])) && (this.csharpListWideningSlot (before, lists) || (widensReturn && /\breturn\s+$/.test (region.substring (Math.max (0, at - 20), at))))))) ? undefined : match[1];
        }, masked);
        if (!region.includes ('this.toArray(this.arraySlice(')) { return region; }
        const sliceMasked = (region === prevToArr) ? masked : this.maskCsharpLiterals (region);
        let out = '';
        let cursor = 0;
        const slices = /\bthis\.toArray\(this\.arraySlice\(([A-Za-z_]\w*),/g;
        let match: RegExpExecArray | null;
        while ((match = slices.exec (sliceMasked)) !== null) {
            const at = match.index;
            const close = csharpMatchingClose (sliceMasked, at + 'this.toArray('.length + 'this.arraySlice'.length);
            const type = lists.get (match[1]) ?? this.csharpScopedListDeclType (sliceMasked, at, match[1]);
            if (((at > 0) && /[\w.]/.test (sliceMasked[at - 1])) || (close < 0) || (sliceMasked[close + 1] !== ')') || ((type !== 'IList<object>') && (type !== 'List<object>'))) { continue; }
            out += region.substring (cursor, at) + region.substring (at + 'this.toArray('.length, close + 1);
            cursor = close + 2;
        }
        return (cursor === 0) ? region : out + region.substring (cursor);
    }
    csharpScopedListDeclType (masked: string, at: number, name: string): string | undefined {
        const re = new RegExp ('(?<![\\w.])((?:I?List|IReadOnlyList|Dictionary|IDictionary)<[^\\n=;()]*?>|object|var)\\s+' + name + '\\s*=(?!=)', 'g');
        let found: string | undefined = undefined;
        let match: RegExpExecArray | null;
        while (((match = re.exec (masked)) !== null) && (match.index < at)) {
            let depth = 0;
            let open = true;
            for (let k = match.index; k < at; k++) { depth += (masked[k] === '{') ? 1 : ((masked[k] === '}') ? -1 : 0); if (depth < 0) { open = false; break; } }
            if (open) { found = match[1]; }
        }
        return found;
    }
    csharpListWideningSlot (before: string, lists: Map<string, string>): boolean {
        if (/\b(?:IList|IReadOnlyList)<object>\s+\w+\s*=\s*$/.test (before)) { return true; }
        const assigned = /(?:^|[;{}]\s*|\n\s*)([A-Za-z_]\w*)\s*=\s*$/.exec (before);
        if (assigned) { return lists.get (assigned[1]) === 'IList<object>' || lists.get (assigned[1]) === 'IReadOnlyList<object>'; }
        return /(?:\bthis\.(?:parseOHLCVs|parseLeverages|parseLiquidations|parseMarginModes|parseMarginModifications|parseOptionChain|parsePredictionOrders|arrayConcat|filterBySinceLimit|filterBySymbolSinceLimit|filterBySymbolsSinceLimit|filterByCurrencySinceLimit|filterByOutcomeSinceLimit)|\bccxt\.BaseExchange\.(?:ToTransactionList|ToDepositAddressList))\($/.test (before) || /\bthis\.arrayConcat\((?:this\.toArray\()?[A-Za-z_]\w*\)?,\s*$/.test (before)
            || /\bthis\.(?:filterByValueSinceLimit|parseOpenInterests)\($/.test (before);
    }
    csharpOrderbookCacheCasts (content: string): string {
        if (!content.includes ('as ccxt.pro.OrderBook).cache')) { return content; }
        return this.csharpReplaceUnmasked (content, CSHARP_ORDERBOOK_CACHE_CAST, (match) => '(' + match[1] + ' as ccxt.pro.OrderBook).cache.Add(');
    }
    csharpListResultToArray (content: string): string {
        if (!content.includes ('this.toArray(this.')) { return content; }
        const masked = this.maskCsharpLiterals (content);
        const re = /\bthis\.toArray\(this\.(toArray|sortBy|sortBy2|safeList|getListFromObjectValues|getListFromArrayIndex|parseOrderBookBidAsk|arrayConcat|sortCursorPaginatedResult)\(/g;
        let out = '';
        let cursor = 0;
        let match: RegExpExecArray | null;
        while ((match = re.exec (masked)) !== null) {
            const at = match.index;
            if ((at > 0) && /[\w.]/.test (masked[at - 1])) { continue; }
            const innerOpen = at + match[0].length - 1;
            const innerClose = csharpMatchingClose (masked, innerOpen);
            if ((innerClose < 0) || (masked[innerClose + 1] !== ')') || /\bvar\s+\w+\s*=\s*$/.test (masked.substring (Math.max (0, at - 80), at))) { continue; }
            out += content.substring (cursor, at) + content.substring (at + 'this.toArray('.length, innerClose + 1);
            cursor = innerClose + 2;
            re.lastIndex = cursor;
        }
        return (cursor === 0) ? content : out + content.substring (cursor);
    }
    csharpReplaceUnmasked (text: string, re: RegExp, replace: (match: RegExpExecArray, at: number) => string | undefined, preMasked?: string): string {
        const masked = preMasked ?? this.maskCsharpLiterals (text);
        let out = '';
        let cursor = 0;
        let match: RegExpExecArray | null;
        re.lastIndex = 0;
        while ((match = re.exec (text)) !== null) {
            const at = match.index;
            const next = (masked[at] === text[at]) ? replace (match, at) : undefined;
            if (next !== undefined) { out += text.substring (cursor, at) + next; cursor = at + match[0].length; }
        }
        return (cursor === 0) ? text : out + text.substring (cursor);
    }
    csharpTempHolderListType (initializer: string, returns: Map<string, string>): string | undefined {
        let text = initializer.trim ().replace (/;\s*$/, '').trim ();
        const awaited = text.startsWith ('await ');
        if (awaited) { text = text.slice (6).trim (); }
        const call = /^this\.([A-Za-z_]\w*)\s*\(/.exec (text);
        if (call !== null) {
            const declared = returns.get (call[1]);
            if (declared === undefined) { return undefined; }
            const task = /^Task<(.+)>$/.exec (declared.trim ());
            const type = !awaited ? declared : (task === null) ? undefined : task[1].trim ();
            return ((type === 'List<object>') || (type === 'IList<object>')) ? type : undefined;
        }
        if (awaited) { return undefined; }
        if (/^new List<object>\s*[({]/.test (text) || /\.ToList<object>\(\)$/.test (text)) { return 'List<object>'; }
        return undefined;
    }
    csharpTempHolderListTypes (maskedLines: string[], returns: Map<string, string>): Map<string, string> {
        const types = new Map<string, Set<string>> ();
        for (const line of maskedLines) {
            const m = /^\s*var\s+([A-Za-z_]\w*)\s*=\s*(.*)$/.exec (line);
            if (m === null) { continue; }
            const type = this.csharpTempHolderListType (m[2], returns);
            let seen = types.get (m[1]);
            if (seen === undefined) { seen = new Set<string> (); types.set (m[1], seen); }
            seen.add (type ?? '?');
        }
        const out = new Map<string, string> ();
        for (const [ name, seen ] of types) { if (seen.size === 1) { const type = seen.values ().next ().value as string; if ((type === 'List<object>') || (type === 'IList<object>')) { out.set (name, type); } } }
        return out;
    }
    csharpFileReturnTypes (maskedLines: string[]): Map<string, string> {
        const found = new Map<string, string> ();
        for (const line of maskedLines) {
            if (!CSHARP_MEMBER_SIGNATURE.test (line) || (line.indexOf ('(') < 0)) { continue; }
            const m = /^\s*(?:public|private|protected|internal)\s+(?:(?:static|virtual|async|override|new|sealed|partial)\s+)*([A-Za-z_][\w<>,?.\[\]]*)\s+([A-Za-z_]\w*)\s*\(/.exec (line);
            if (m === null) { continue; }
            found.set (m[2], m[1]);
        }
        return found;
    }
    wsArgSpans (content: string, from: number, to: number): { start: number, text: string }[] {
        const out: { start: number, text: string }[] = [];
        let depth = 0;
        let start = from;
        let i = from;
        const push = (end: number) => { out.push ({ start: start - from, text: content.substring (start, end) }); };
        while (i < to) {
            const ch = content[i];
            if (ch === '"' || ch === '\'') {
                const quote = ch;
                i += 1;
                while (i < to) { if (content[i] === '\\') { i += 2; continue; } if (content[i] === quote) { break; } i += 1; }
            } else if (ch === '(' || ch === '[' || ch === '{') { depth += 1; } else if (ch === ')' || ch === ']' || ch === '}') { depth -= 1; } else if (ch === ',' && depth === 0) { push (i); start = i + 1; }
            i += 1;
        }
        push (to);
        return out;
    }
    retypeWsHandlerMessages (content: string, iface = false): string {
        const venueMatch = /public partial class (\w+)\s*:/.exec (content);
        if (venueMatch === null) { return content; }
        const names = (iface ? WS_HANDLER_IDICT_MESSAGE : WS_HANDLER_DICT_MESSAGE)[venueMatch[1]];
        if (names === undefined) { return content; }
        const membership = new Set (names);
        const sigs = [ ...content.matchAll (/^ {4}(?:public|protected|private|internal)[^\n]*?\b(\w+)\s*\(([^()]*)\)\s*$/gm) ];
        const enclosing = (at: number) => {
            const next = sigs.findIndex ((sig) => sig.index >= at);
            const sig = sigs[((next === -1) ? sigs.length : next) - 1];
            return { name: (sig === undefined) ? '' : sig[1], start: (sig === undefined) ? 0 : sig.index, end: (next === -1) ? content.length : sigs[next].index };
        };
        const dictTypedInMethod = (at: number, name: string) => {
            const { start, end } = enclosing (at);
            for (const line of content.substring (start, end).split ('\n')) {
                const trimmed = line.trim ();
                if (trimmed.startsWith ('//') || trimmed.startsWith ('*')) { continue; }
                if (new RegExp ('(?:Dictionary<string, object>|IDictionary<string, object>)\\s+' + name + '\\b').test (line)) { return true; }
            }
            return false;
        };
        const declarations = [ ...content.matchAll (/^(\s*)(public|protected)((?:\s+(?:static|virtual|override|async|partial))*)\s+(?:[\w<>?,\[\] .]+?)\s+(\w+)\s*\(\s*WebSocketClient\s+client\s*,\s*object\s+([A-Za-z_]\w*)/gm) ]
            .filter ((decl) => membership.has (decl[4])).map ((decl) => ({ index: decl.index, text: decl[0], param: decl[5] }));
        const edits: { start: number, end: number, text: string }[] = [];
        for (const declaration of declarations) {
            const name = declaration.text.match (/handle\w+/)![0];
            const needle = 'object ' + declaration.param;
            const rel = declaration.text.lastIndexOf (needle);
            if (rel === -1) { continue; }
            const declLineStart = content.lastIndexOf ('\n', declaration.index) + 1;
            const callRe = /(?<![\w.])(?:this\.|base\.)?(\w+)\s*\(/g;
            const sites: { start: number, end: number, arg: string, pad: string, chain: boolean }[] = [];
            let clear = true;
            let call;
            while ((call = callRe.exec (content)) !== null) {
                if (call[1] !== name) { continue; }
                const open = call.index + call[0].length - 1;
                const close = csharpMatchingClose (content, open, '(', ')', '"');
                if (close === -1) { if (iface) { clear = false; break; } continue; }
                const lineStart = content.lastIndexOf ('\n', call.index) + 1;
                const trimmed = content.substring (lineStart, content.indexOf ('\n', call.index)).trim ();
                if (trimmed.startsWith ('//') || trimmed.startsWith ('*') || lineStart === declLineStart) { continue; }
                const spans = this.wsArgSpans (content, open + 1, close);
                if (spans.length < 2) { if (iface) { clear = false; break; } continue; }
                const arg = spans[1].text.trim ();
                const chain = membership.has (enclosing (call.index).name);
                if (iface && (!/^[A-Za-z_]\w*$/.test (arg) || (!chain && !dictTypedInMethod (call.index, arg)))) { clear = false; break; }
                const offset = open + 1 + spans[1].start;
                const raw = spans[1].text;
                const pad = raw.substring (0, raw.length - raw.trimStart ().length);
                sites.push ({ start: offset, end: offset + raw.length, arg, pad, chain });
            }
            if (!clear || sites.some (site => !site.chain && !/^[A-Za-z_]\w*$/.test (site.arg))) { continue; }
            edits.push ({ start: declaration.index + rel, end: declaration.index + rel + needle.length, text: (iface ? 'IDictionary' : 'Dictionary') + '<string, object> ' + declaration.param });
            for (const site of sites) { if (!iface && !site.chain) { edits.push ({ start: site.start, end: site.end, text: site.pad + '(Dictionary<string, object>)' + site.arg }); } }
        }
        edits.sort ((a, b) => b.start - a.start);
        for (const edit of edits) { content = content.substring (0, edit.start) + edit.text + content.substring (edit.end); }
        return content;
    }
    retypeDeclaredWsHandlerMessages (content: string, wsTier: boolean): string {
        const venue = this.currentVenue;
        const ws = wsTier || /^public partial class (\w+) \{ public \1\(object args = null\) : base\(args\) \{ \} \}$/m.test (content);
        const tsFile = this.isPrediction ? './ts/src/prediction/' + venue + '.ts' : (ws ? './ts/src/pro/' + venue + '.ts' : '');
        if (venue === '' || tsFile === '' || !fs.existsSync (tsFile)) { return content; }
        const declared = new Set<string> ();
        for (const m of fs.readFileSync (tsFile, 'utf8').matchAll (/^ {4}(?:async\s+)?(handle\w+)\s*\(\s*client\s*:\s*Client\s*,\s*message\s*:\s*Dict\s*\)/gm)) { declared.add (m[1]); }
        for (const name of WS_HANDLER_DICT_MESSAGE[venue] ?? []) { declared.delete (name); }
        const declRe = /^ {4}public (?:virtual|override) [\w<>?, ]+? (handle\w+)\(WebSocketClient client, object message\)$/gm;
        let changed = true;
        while (changed) {
            changed = false;
            const sigs = [ ...content.matchAll (/^ {4}(?:public|protected|private|internal)[^\n]*?\b(\w+)\s*\(([^()]*)\)\s*$/gm) ];
            const body = (at: number) => {
                const next = sigs.findIndex ((sig) => sig.index > at);
                const sig = sigs[((next === -1) ? sigs.length : next) - 1];
                return content.substring ((sig === undefined) ? 0 : sig.index, (next === -1) ? content.length : sigs[next].index);
            };
            const dictTyped = (text: string, id: string) => new RegExp ('(?:^|[\\s(,])(?:I?Dictionary<string, object>)\\s+' + id + '\\b', 'm').test (text);
            const dispatchOk = (text: string) => {
                const invokes = [ ...text.matchAll (/DynamicInvoker\.InvokeMethod\(\w+, new object\[\] \{ ([^}]*)\}\)/g) ];
                return invokes.length > 0 && !/this\.spawn\(|return methods\b/.test (text) && invokes.every ((inv) => { const a = inv[1].split (',').map ((x) => x.trim ()); return a.length === 2 && a[0] === 'client' && /^[A-Za-z_]\w*$/.test (a[1]) && dictTyped (text, a[1]); });
            };
            const invokes = [ ...content.matchAll (/DynamicInvoker\.InvokeMethod\(/g) ];
            const inertStore = (at: number) => !/DynamicInvoker\.InvokeMethod\(|this\.spawn\(|return methods\b/.test (body (at)) && invokes.every ((inv) => dispatchOk (body (inv.index)))
                && [ ...content.matchAll (/this\.spawn\(([^,()]*)/g) ].every ((sp) => /^this\.\w+$/.test (sp[1].trim ()));
            const storeLine = /^\s*(?:\{ "[^"]*", this\.\w+ \},?|\(\(IDictionary<string,object>\)client\.subscriptions\)\[\w+\] = this\.\w+;)\s*$/;
            const edits: { start: number, end: number }[] = [];
            for (const decl of content.matchAll (declRe)) {
                const name = decl[1];
                if (WS_SKIP_HANDLERS.has (name) || !declared.has (name) || /(?<![\w.])message\s*=[^=>]/.test (body (decl.index + 1))) { continue; }
                let ok = true;
                for (const ref of content.matchAll (new RegExp ('(?<![\\w.])(?:this\\.|base\\.)?' + name + '\\b(?!\\()', 'g'))) {
                    const lineStart = content.lastIndexOf ('\n', ref.index) + 1;
                    const line = content.substring (lineStart, content.indexOf ('\n', ref.index));
                    if (lineStart === decl.index || /^\s*(\/\/|\*)/.test (line)) { continue; }
                    if (storeLine.test (line) && inertStore (ref.index)) { continue; }
                    if (!/^\s*\{ "[^"]*", this\.\w+ \},?\s*$/.test (line) || !dispatchOk (body (ref.index))) { ok = false; break; }
                }
                for (const call of ok ? content.matchAll (new RegExp ('(?<![\\w.])(?:this\\.|base\\.)?' + name + '\\(', 'g')) : []) {
                    const lineStart = content.lastIndexOf ('\n', call.index) + 1;
                    if (lineStart === decl.index || /^\s*(\/\/|\*)/.test (content.substring (lineStart, call.index))) { continue; }
                    const open = call.index + call[0].length - 1;
                    const close = csharpMatchingClose (content, open, '(', ')', '"');
                    const spans = (close === -1) ? [] : this.wsArgSpans (content, open + 1, close);
                    const arg = (spans.length === 2) ? spans[1].text.trim () : '';
                    const safeDictArg = arg.startsWith ('this.safeDict(') && (csharpMatchingClose (arg, 'this.safeDict'.length, '(', ')', '"') === arg.length - 1);
                    if (spans.length !== 2 || spans[0].text.trim () !== 'client' || (!safeDictArg && (!/^[A-Za-z_]\w*$/.test (arg) || !dictTyped (body (call.index), arg)))) { ok = false; break; }
                }
                if (ok) { const at = decl.index + decl[0].lastIndexOf ('object message'); edits.push ({ start: at, end: at + 'object'.length }); }
            }
            edits.sort ((a, b) => b.start - a.start);
            for (const edit of edits) { content = content.substring (0, edit.start) + 'IDictionary<string, object>' + content.substring (edit.end); changed = true; }
        }
        return content;
    }
    retypeWsHandlerSelfReturns (content: string): string {
        const declRe = /^ {4}public virtual object (handle\w+)\(WebSocketClient client, ((?:I?Dictionary)<string, object>) (\w+)(?:, [^()]*)?\)\n {4}\{\n/gm;
        return content.replace (declRe, (head, name, type, param, at) => {
            const end = content.indexOf ('\n    }\n', at);
            const body = content.substring (at + head.length, end);
            const returns = body.match (/\breturn\b[^;]*;/g) ?? [];
            const written = new RegExp ('(?<![\\w.])' + param + '\\s*(?:[-+*/?]?=(?!=)|\\+\\+|--)|\\b(?:ref|out) ' + param + '\\b').test (body);
            if (returns.length === 0 || !returns.every ((r) => r === 'return ' + param + ';') || written || /=>|delegate\s*\(/.test (body)) { return head; }
            return head.replace ('public virtual object ', 'public virtual ' + type + ' ');
        });
    }
    splitCsharpParams (plist: string): string[] {
        const out: string[] = [];
        let depth = 0;
        let cur = '';
        for (let i = 0; i < plist.length; i++) {
            const ch = plist[i];
            if (ch === '"' || ch === '\'') {
                const quote = ch;
                let j = i + 1;
                while (j < plist.length) { if (plist[j] === '\\') { j += 2; continue; } if (plist[j] === quote) { j++; break; } j++; }
                cur += plist.substring (i, j);
                i = j - 1;
                continue;
            }
            if (ch === '<' || ch === '(' || ch === '[' || ch === '{') { depth++; } else if (ch === '>' || ch === ')' || ch === ']' || ch === '}') { depth--; }
            if (ch === ',' && depth === 0) { out.push (cur); cur = ''; } else { cur += ch; }
        }
        if (cur !== '') { out.push (cur); }
        return out;
    }
    dropRedundantObjectBoxCasts (content: string): string {
        if (!content.includes ('((object)')) { return content; }
        const baseReturnTypes: { [name: string]: string } = {
            'nonce': 'Int64',           // cs/ccxt/base/Exchange.BaseMethods.cs:4203 public virtual Int64 nonce ()
            'milliseconds': 'Int64',    // cs/ccxt/base/Exchange.Time.cs:6 public Int64 milliseconds ()
            'seconds': 'Int64',         // cs/ccxt/base/Exchange.cs:529 public Int64 seconds ()
            'microseconds': 'long',     // cs/ccxt/base/Exchange.Time.cs:41 public long microseconds ()
            'randNumber': 'int',        // cs/ccxt/base/Exchange.cs:490 public int randNumber (int size)
            'getValue': 'object',       // TranspileHelpers: object getValue (object, object)
            'sum': 'object',            // TranspileHelpers: object sum (object)
        };
        const methodDecl = /^\s*(?:public|protected|private|internal)\s+(?:static\s+|virtual\s+|override\s+|async\s+|new\s+|sealed\s+)*([\w<>,?\[\]. ]+?)\s+(\w+)\s*\(/;
        const localDecl = /^\s+([\w<>,?\[\].]+(?:<[^>]*>)?)\s+(\w+)\s*=\s*[^=]/;
        const varDecl = /^\s+(var)\s+(\w+)\s*=\s*[^=]/;
        const forDecl = /for\s*\(\s*([\w<>,?\[\].]+)\s+(\w+)\s*=/;
        const spaceSplit = /\s+/;
        const methodTypes = new Map<string, Set<string>> ();
        const unparsedNames = new Set<string> ();
        const addType = (map: Map<string, Set<string>>, name: string, type: string) => { const set = map.get (name) ?? new Set<string> (); set.add (type); map.set (name, set); };
        const safeType = (types: Set<string> | undefined): string | undefined => {
            if (types === undefined || Array.from (types).some ((type) => type === 'var' || CS_VALUE_NULLABLE_TYPES.has (type))) { return undefined; }
            return Array.from (types)[0];
        };
        const paramTypes = (plist: string): string[][] => this.splitCsharpParams (plist)
            .map ((param: string) => param.split ('=')[0].trim ().split (spaceSplit).filter ((p: string) => p !== ''))
            .filter ((parts: string[]) => parts.length >= 2);
        const lines = content.split ('\n');
        interface BoxScope { params: Map<string, Set<string>>, locals: Map<string, Set<string>> }
        const scopes: (BoxScope | undefined)[] = new Array (lines.length).fill (undefined);
        let scope: BoxScope | undefined = undefined;
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const indent = line.length - line.trimStart ().length;
            const method = methodDecl.exec (line);
            if (method !== null) {
                const open = line.indexOf ('(');
                addType (methodTypes, method[2], method[1].trim ());
                scope = { params: new Map<string, Set<string>> (), locals: new Map<string, Set<string>> () };
                if (open >= 0) {
                    const close = csharpMatchingClose (line, open, '(', ')', '"');
                    if (close > open) {
                        for (const parts of paramTypes (line.substring (open + 1, close))) {
                            const type = parts.slice (0, parts.length - 1).join (' ') .replace (/^(?:ref|out|params|this)\s+/, '');
                            addType (scope.params, parts[parts.length - 1], type);
                        }
                    }
                }
                scopes[i] = scope;
            } else if (indent <= 4) { const trimmed = line.trim (); if (trimmed !== '' && '{})]'.indexOf (trimmed[0]) < 0 && !trimmed.startsWith ('//') && !trimmed.startsWith ('#')) { scope = undefined; } }
            if (scope !== undefined && method === null) {
                scopes[i] = scope;
                for (const decl of [ localDecl, varDecl, forDecl ]) { const match = decl.exec (line); if (match !== null) { addType (scope.locals, match[2], match[1]); } }
            }
            const codeOnly = line.trimStart ();
            const skipLine = codeOnly.startsWith ('*') || codeOnly.startsWith ('//') || codeOnly.startsWith ('/*');
            if (skipLine) { continue; }
            for (const [ , kind, name ] of line.matchAll (/(?:^|\s)(\([^()]*\)|[A-Za-z_][\w<>?\[\].]*)\s+(\w+)\s*(?:=|;|\)|,)/g)) {
                if (!CS_KEYWORDS.has (name) && !CS_KEYWORDS.has (kind)) {
                    if (!CS_SCALAR_TYPES.has (kind) && !/^[A-Z][\w<>,?\[\]]*$/.test (kind)) { unparsedNames.add (name); } else if (scope !== undefined && method === null) { addType (scope.locals, name, kind); }
                }
            }
        }
        const lambdaNames = new Set<string> ();
        for (const line of lines) {
            if (!line.includes ('=>')) { continue; }
            const codeOnly = line.trimStart ();
            if (codeOnly.startsWith ('*') || codeOnly.startsWith ('//') || codeOnly.startsWith ('/*')) { continue; }
            for (const lambda of line.matchAll (/\(([^()]*)\)\s*=>/g)) { for (const parts of paramTypes (lambda[1])) { lambdaNames.add (parts[parts.length - 1]); } }
            for (const lambda of line.matchAll (/(?:^|[^\w>.,])(\w+)\s*=>/g)) { lambdaNames.add (lambda[1]); }
        }
        const receiverType = (operand: string, lineScope: BoxScope | undefined): string | undefined => {
            const scopeHas = (name: string): Set<string> | undefined => {
                if (lineScope === undefined) { return undefined; }
                const params = lineScope.params.get (name);
                const locals = lineScope.locals.get (name);
                if (params === undefined && locals === undefined) { return undefined; }
                return new Set<string> ([ ...(params ?? []), ...(locals ?? []) ]);
            };
            let text = operand.trim ();
            while (text.startsWith ('(') && csharpMatchingClose (text, 0, '(', ')', '"') === text.length - 1) { text = text.substring (1, text.length - 1).trim (); }
            const memberCall = /^(?:this|base)\.(\w+)\s*\(/.exec (text);
            if (memberCall !== null) { const own = methodTypes.get (memberCall[1]); return own !== undefined ? safeType (own) : baseReturnTypes[memberCall[1]]; }
            const identifier = /^([\w.]+)$/.exec (text);
            if (identifier !== null) { const name = identifier[1].split ('.').pop () as string; return (lambdaNames.has (name) || unparsedNames.has (name)) ? undefined : safeType (scopeHas (name)); }
            return undefined;
        };
        const output = lines.map ((line: string, index: number) => {
            if (!line.includes ('((object)')) { return line; }
            const declaration = /^(\s*object\s+[A-Za-z_]\w*\s*=\s*)\(\(object\)/.exec (line);
            if (declaration !== null) {
                const open = declaration[1].length;
                const close = csharpMatchingClose (line, open, '(', ')', '"');
                if (close > 0 && line.substring (close + 1).trim () === ';') { return declaration[1] + line.substring (open + 9, close) + ';'; }
            }
            const sites = this.objectBoxSites (line);
            let out = line;
            for (let k = sites.length - 1; k >= 0; k--) {
                const at = sites[k];
                const close = csharpMatchingClose (out, at, '(', ')', '"');
                if (close < 0) { continue; }
                const before = out.substring (0, at);
                const operand = out.substring (at + 9, close);
                const after = out.substring (close + 1);
                if (/\(\([\w<>,?\[\]. ]+\)$/.test (before) || !after.startsWith ('.ToString()')) { continue; }
                if (receiverType (operand, scopes[index]) !== undefined) { out = before + operand + after; }
            }
            return out;
        });
        return output.join ('\n');
    }
    objectBoxSites (line: string): number[] {
        const sites: number[] = [];
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"' || ch === '\'') { i++; while (i < line.length) { if (line[i] === '\\') { i += 2; continue; } if (line[i] === ch) { break; } i++; } continue; }
            if (ch === '/' && line[i + 1] === '/') { return sites; }
            if (ch === '(' && line.startsWith ('((object)', i)) { sites.push (i); }
        }
        return sites;
    }
    ohlcvDictContent (content: string): string {
        if (!content.includes ('OHLCV>>>') && !content.includes ('WatchOHLCVForSymbols(')) { return content; }
        const lines = content.split ('\n');
        const sigRe = /^(\s*)public async (virtual|override) Task<List<ccxt\.OHLCV>> \w+\(/;
        for (let i = 0; i < lines.length; i++) {
            const sig = sigRe.exec (lines[i]);
            const bounds = (sig === null) ? undefined : this.methodBodyBounds (lines, i, sig[1]);
            if (bounds !== undefined) { this.ohlcvDictReads (lines, bounds[0], bounds[1], this.isPrediction); i = bounds[1]; }
        }
        return lines.join ('\n');
    }
    ohlcvDictReads (lines: string[], bodyStart: number, bodyEnd: number, predictionTier: boolean): void {
        const typed = this.qualifyTypedCoreType (OHLCV_DICT_TYPE);
        const declRe = /^(\s*)(object|Dictionary<string, object>|Dictionary<string, Dictionary<string, List<ccxt\.OHLCV>>>) (\w+) = (await this\.(\w+)\(.*\));$/;
        const body = lines.slice (Math.max (0, bodyStart - 2), bodyEnd).filter ((l) => l !== null);
        const keyOf = (name: string): string | undefined => (body.some ((l) => new RegExp ('\\bstring\\?? ' + name + '\\b').test (l)) ? name : undefined);
        const unwrapReturn = (line: string, expr: string): string => line.replace ('return ccxt.BaseExchange.ToOHLCVList(' + expr + ');', 'return ' + expr + ';');
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const decl = lines[j] === null ? null : declRe.exec (lines[j]);
            if (decl === null) { continue; }
            const boxed = decl[2] !== typed;
            if (this.typedCoreType (this.pascalName (decl[5], true), predictionTier) !== OHLCV_DICT_TYPE) { continue; }
            const r = decl[3];
            const readRe = boxed
                ? new RegExp ('getValue\\(getValue\\(' + r + ', (\\w+)\\), (\\w+)\\)', 'g')
                : new RegExp ('getValue\\(\\(' + r + ' != null && (\\w+) != null && ' + r + '\\.ContainsKey\\(\\1\\) \\? ' + r + '\\[\\1\\] : null\\), (\\w+)\\)', 'g');
            const nameRe = new RegExp ('\\b' + r + '\\b');
            const edits: [ number, string ][] = [];
            let sound = true;
            for (let k = j + 1; k < bodyEnd && sound; k++) {
                const text = lines[k];
                if (text === null || !nameRe.test (text) || text.trim ().startsWith ('//')) { continue; }
                let ok = true;
                let lastExpr = '';
                const out = text.replace (readRe, (m, key, tf) => {
                    const k1 = keyOf (key);
                    const k2 = keyOf (tf);
                    ok = ok && k1 !== undefined && k2 !== undefined;
                    lastExpr = `(${r} != null && ${key} != null && ${r}.ContainsKey(${k1}) && ${r}[${k1}] != null && ${tf} != null && ${r}[${k1}].ContainsKey(${k2}) ? ${r}[${k1}][${k2}] : null)`;
                    return lastExpr;
                });
                const rest = out.split (`(${r} != null && `).join ('').replace (new RegExp ('\\b' + r + '(\\.ContainsKey\\(|\\[)', 'g'), '');
                if (!ok || (boxed && (out === text || nameRe.test (rest)))) { sound = false; continue; }
                edits.push ([ k, lastExpr ? unwrapReturn (out, lastExpr) : out ]);
            }
            if (sound && edits.length > 0) {
                if (boxed) { lines[j] = decl[1] + typed + ' ' + r + ' = ' + decl[4] + ';'; }
                for (const [ k, out ] of edits) { lines[k] = out; }
                continue;
            }
            const mentions = (id: string, from: number): number[] => {
                const re = new RegExp ('\\b' + id + '\\b');
                const hits: number[] = [];
                for (let k = from; k < bodyEnd; k++) { if (lines[k] !== null && !lines[k].trim ().startsWith ('//') && re.test (lines[k])) { hits.push (k); } }
                return hits;
            };
            const rHits = mentions (r, j + 1);
            if (rHits.length !== 1) { continue; }
            const subRe = new RegExp ('^(\\s*)(?:I?Dictionary<string, object>|object) (\\w+) = this\\.safeDict\\(' + r + ', (\\w+), new Dictionary<string, object>\\(\\) \\{\\}\\);$');
            const subM = subRe.exec (lines[rHits[0]]);
            const k1 = (subM !== null) ? keyOf (subM[3]) : undefined;
            if (subM === null || k1 === undefined || subM[2] === r) { continue; }
            const sub = subM[2];
            const subHits = mentions (sub, rHits[0] + 1);
            if (subHits.length !== 1) { continue; }
            const retRe = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToOHLCVList\\(this\\.safeList\\(' + sub + ', (\\w+), new List<object>\\(\\) \\{\\}\\)\\);$');
            const retM = retRe.exec (lines[subHits[0]]);
            const k2 = (retM !== null) ? keyOf (retM[2]) : undefined;
            if (retM === null || k2 === undefined) { continue; }
            if (boxed) { lines[j] = decl[1] + typed + ' ' + r + ' = ' + decl[4] + ';'; }
            lines[rHits[0]] = `${subM[1]}Dictionary<string, List<ccxt.OHLCV>> ${sub} = (${r} != null && ${k1} != null && ${r}.ContainsKey(${k1}) && ${r}[${k1}] != null ? ${r}[${k1}] : new Dictionary<string, List<ccxt.OHLCV>>());`;
            lines[subHits[0]] = `${retM[1]}return (${sub} != null && ${k2} != null && ${sub}.ContainsKey(${k2}) && ${sub}[${k2}] != null ? ${sub}[${k2}] : new List<ccxt.OHLCV>());`;
        }
    }
    retypeTypedCoreConsumers (content: string): string {
        if (!/ccxt\.BaseExchange\.From(?:LeverageTiers|OpenInterests|TradingFees|MarginModes|PredictionOrder|PredictionPositionList)\(/.test (content)) { return content; }
        const lines = content.split ('\n');
        const sigRe = /^(\s*)public async (?:virtual|override) Task(?:<([\w.<>, ?]+)>)? \w+\(/;
        const containerSpecs: Record<string, { container: string; field: string; elemType: string; isList: boolean; toHelper: string }> = {
            'FromLeverageTiers': { container: 'ccxt.LeverageTiers', field: 'tiers', elemType: 'List<ccxt.LeverageTier>', isList: true, toHelper: 'ToLeverageTierList' },
            'FromOpenInterests': { container: 'ccxt.OpenInterests', field: 'openInterests', elemType: 'ccxt.OpenInterest', isList: false, toHelper: 'ToOpenInterest' },
            'FromTradingFees': { container: 'ccxt.TradingFees', field: 'tradingFees', elemType: 'ccxt.TradingFeeInterface', isList: false, toHelper: 'ToTradingFeeInterface' },
            'FromMarginModes': { container: 'ccxt.MarginModes', field: 'marginModes', elemType: 'ccxt.MarginMode', isList: false, toHelper: 'ToMarginMode' },
        };
        const scopeEndOf = (start: number, bodyEnd: number): number => {
            let depth = 0;
            for (let k = start; k < bodyEnd; k++) {
                const text = lines[k];
                if (text === null || text.trim ().startsWith ('//')) { continue; }
                const masked = csharpHelperMaskLine (text);
                for (let p = 0; p < masked.length; p++) {
                    if (masked[p] === '{') { depth++; } else if (masked[p] === '}') { depth--; if (depth < 0) { return k; } }
                }
            }
            return bodyEnd;
        };
        const mentionsIn = (id: string, from: number, end: number): number[] => {
            const re = new RegExp ('\\b' + id + '\\b');
            const hits: number[] = [];
            for (let k = from; k < end; k++) {
                const text = lines[k];
                if (text === null || text.trim ().startsWith ('//')) { continue; }
                if (re.test (csharpHelperMaskLine (text))) { hits.push (k); }
            }
            return hits;
        };
        for (let i = 0; i < lines.length; i++) {
            const sig = sigRe.exec (lines[i]);
            const bounds = (sig === null) ? undefined : this.methodBodyBounds (lines, i, sig[1]);
            if (bounds === undefined) { continue; }
            const [ bodyStart, bodyEnd ] = bounds;
            const retType = sig[2] ?? '';
            const body = lines.slice (Math.max (0, bodyStart - 2), bodyEnd).filter ((l) => l !== null);
            const hasStringDecl = (name: string): boolean => body.some ((l) => new RegExp ('\\bstring\\?? ' + name + '\\b').test (l));
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const line = lines[j];
                if (line === null || !line.includes ('ccxt.BaseExchange.From')) { continue; }
                const cm = /^(\s*)(?:object|I?Dictionary<string, object>) (\w+) = ccxt\.BaseExchange\.(FromLeverageTiers|FromOpenInterests|FromTradingFees|FromMarginModes)\((await this\.\w+\(.*\))\);$/.exec (line);
                if (cm !== null) {
                    const [ , pad, r, helper, awaitExpr ] = cm;
                    const spec = containerSpecs[helper];
                    const end = scopeEndOf (j + 1, bodyEnd);
                    const rHits = mentionsIn (r, j + 1, end);
                    if (rHits.length !== 1) { continue; }
                    if (spec.isList) {
                        const lm = new RegExp ('^(\\s*)(?:object|I?List<object>) (\\w+) = this\\.safeList\\(' + r + ', (\\w+)(, new List<object>\\(\\) \\{\\})?\\);$').exec (lines[rHits[0]]);
                        if (lm === null || lm[2] === r || !hasStringDecl (lm[3])) { continue; }
                        const [ , pad2, item, key, hasDef ] = lm;
                        const itemHits = mentionsIn (item, rHits[0] + 1, end);
                        if (itemHits.length !== 1) { continue; }
                        const rm = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.' + spec.toHelper + '\\(' + item + '\\);$').exec (lines[itemHits[0]]);
                        if (rm === null) { continue; }
                        lines[j] = `${pad}${spec.container} ${r} = ${awaitExpr};`;
                        lines[rHits[0]] = `${pad2}${spec.elemType} ${item} = (${r}.${spec.field} != null && ${key} != null && ${r}.${spec.field}.ContainsKey(${key})) ? ${r}.${spec.field}[${key}] : ${hasDef ? 'new ' + spec.elemType + '()' : 'null'};`;
                        lines[itemHits[0]] = `${rm[1]}return ${item};`;
                        continue;
                    }
                    const dm = new RegExp ('^(\\s*)(?:object|I?Dictionary<string, object>) (\\w+) = this\\.safeDict\\(' + r + ', (\\w+)\\);$').exec (lines[rHits[0]]);
                    if (dm === null || dm[2] === r || !hasStringDecl (dm[3])) { continue; }
                    const [ , pad2, item, key ] = dm;
                    const itemHits = mentionsIn (item, rHits[0] + 1, end);
                    const retRe = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.' + spec.toHelper + '\\(' + item + '\\);$');
                    if (itemHits.length === 1) {
                        const rm = retRe.exec (lines[itemHits[0]]);
                        if (rm === null) { continue; }
                        lines[j] = `${pad}${spec.container} ${r} = ${awaitExpr};`;
                        lines[rHits[0]] = `${pad2}${spec.elemType} ${item} = (${r}.${spec.field} != null && ${key} != null && ${r}.${spec.field}.ContainsKey(${key})) ? ${r}.${spec.field}[${key}] : default(${spec.elemType});`;
                        lines[itemHits[0]] = `${rm[1]}return ${item};`;
                        continue;
                    }
                    if (itemHits.length === 2) {
                        const nullCheck = new RegExp ('^\\s*if \\(\\(' + item + ' == null\\)\\)$').test (lines[itemHits[0]]);
                        const rm = retRe.exec (lines[itemHits[1]]);
                        if (!nullCheck || rm === null) { continue; }
                        lines[j] = `${pad}${spec.container} ${r} = ${awaitExpr};`;
                        lines[rHits[0]] = `${pad2}${spec.elemType}? ${item} = (${r}.${spec.field} != null && ${key} != null && ${r}.${spec.field}.ContainsKey(${key})) ? ${r}.${spec.field}[${key}] : default(${spec.elemType}?);`;
                        lines[itemHits[1]] = `${rm[1]}return ${item}.Value;`;
                        continue;
                    }
                    continue;
                }
                const pom = /^(\s*)(?:object|I?Dictionary<string, object>) (\w+) = (?:\(\(Dictionary<string, object>\)ccxt\.BaseExchange\.FromPredictionOrder\((await this\.\w+\(.*\))\)\)|ccxt\.BaseExchange\.FromPredictionOrder\((await this\.\w+\(.*\))\));$/.exec (line);
                if (pom !== null && retType === 'List<ccxt.PredictionOrder>') {
                    const pad = pom[1];
                    const elem = pom[2];
                    const awaitExpr = pom[3] ?? pom[4];
                    const elemEnd = scopeEndOf (j + 1, bodyEnd);
                    const elemHits = mentionsIn (elem, j + 1, elemEnd);
                    if (elemHits.length !== 1) { continue; }
                    const addM = new RegExp ('^(\\s*)(\\w+)\\.Add\\(' + elem + '\\);$').exec (lines[elemHits[0]]);
                    if (addM === null) { continue; }
                    const acc = addM[2];
                    let accDeclLine = -1;
                    let accPad = '';
                    const accDeclRe = new RegExp ('^(\\s*)List<object> ' + acc + ' = new List<object>\\(\\) \\{\\};$');
                    for (let k = j - 1; k > bodyStart; k--) {
                        const am = lines[k] === null ? null : accDeclRe.exec (lines[k]);
                        if (am !== null) { accDeclLine = k; accPad = am[1]; break; }
                    }
                    if (accDeclLine < 0) { continue; }
                    const accEnd = scopeEndOf (accDeclLine + 1, bodyEnd);
                    const accHits = mentionsIn (acc, accDeclLine + 1, accEnd);
                    if (accHits.length !== 2 || accHits[0] !== elemHits[0]) { continue; }
                    const retM = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToPredictionOrderList\\(' + acc + '\\);$').exec (lines[accHits[1]]);
                    if (retM === null) { continue; }
                    lines[accDeclLine] = `${accPad}List<ccxt.PredictionOrder> ${acc} = new List<ccxt.PredictionOrder>() {};`;
                    lines[j] = `${pad}ccxt.PredictionOrder ${elem} = ${awaitExpr};`;
                    lines[accHits[1]] = `${retM[1]}return ${acc};`;
                    continue;
                }
                const ppm = /^(\s*)(?:object|I?List<object>) (\w+) = ccxt\.BaseExchange\.FromPredictionPositionList\((await this\.\w+\(.*\))\);$/.exec (line);
                if (ppm !== null) {
                    const [ , pad, pos, awaitExpr ] = ppm;
                    const end = scopeEndOf (j + 1, bodyEnd);
                    const posHits = mentionsIn (pos, j + 1, end);
                    if (posHits.length === 1) {
                        const rm = new RegExp ('^(\\s*)return (?:ccxt\\.BaseExchange\\.ToPredictionPosition|new ccxt\\.PredictionPosition)\\(this\\.safeDict\\(' + pos + ', 0\\)\\);$').exec (lines[posHits[0]]);
                        if (rm === null) { continue; }
                        lines[j] = `${pad}List<ccxt.PredictionPosition> ${pos} = ${awaitExpr};`;
                        lines[posHits[0]] = `${rm[1]}return (${pos} != null && ${pos}.Count > 0) ? ${pos}[0] : default(ccxt.PredictionPosition);`;
                        continue;
                    }
                    if (posHits.length === 2) {
                        const lenM = new RegExp ('^(\\s*)int (\\w+) = \\(' + pos + '\\?\\.Count \\?\\? 0\\);$').exec (lines[posHits[0]]);
                        const rowM = new RegExp ('^(\\s*)(?:object|I?Dictionary<string, object>) (\\w+) = this\\.safeDict\\(' + pos + ', (\\w+)\\);$').exec (lines[posHits[1]]);
                        if (lenM === null || rowM === null) { continue; }
                        const [ , , lenVar ] = lenM;
                        const [ , rowPad, rowVar, idxVar ] = rowM;
                        const forLine = lines[posHits[0] + 1];
                        if (forLine === null || !new RegExp ('^\\s*for \\(int ' + idxVar + ' = 0; ' + idxVar + ' < ' + lenVar + '; ' + idxVar + '\\+\\+\\)$').test (forLine)) { continue; }
                        const rowEnd = scopeEndOf (posHits[1] + 1, end);
                        const rowHits = mentionsIn (rowVar, posHits[1] + 1, rowEnd);
                        const rowEdits: [ number, string ][] = [];
                        let rowOk = rowHits.length > 0;
                        const rowNameRe = new RegExp ('\\b' + rowVar + '\\b');
                        for (const rk of rowHits) {
                            const rewritten = lines[rk]
                                .replace (new RegExp ('this\\.safeString\\(' + rowVar + ', "id"\\)', 'g'), `${rowVar}.id`)
                                .replace (new RegExp ('this\\.safeNumber\\(' + rowVar + ', "contracts", 0\\)', 'g'), `(${rowVar}.contracts ?? 0)`);
                            const stripped = rewritten.replace (new RegExp ('\\b' + rowVar + '\\.(id|contracts)\\b', 'g'), '');
                            if (rewritten === lines[rk] || rowNameRe.test (csharpHelperMaskLine (stripped))) { rowOk = false; break; }
                            rowEdits.push ([ rk, rewritten ]);
                        }
                        if (!rowOk) { continue; }
                        lines[j] = `${pad}List<ccxt.PredictionPosition> ${pos} = ${awaitExpr};`;
                        lines[posHits[1]] = `${rowPad}ccxt.PredictionPosition ${rowVar} = ${pos}[${idxVar}];`;
                        for (const [ rk, rewritten ] of rowEdits) { lines[rk] = rewritten; }
                    }
                }
            }
            i = bodyEnd;
        }
        return lines.join ('\n');
    }
}
function rowWriteElementSnippetChecks (): string[] {
    const problems: string[] = [];
    const config: any = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const check = (name: string, body: string, expected: string[], forbidden: string[]) => {
        const src = 'type Dict = { [key: string]: any };\nclass Test {\n safeString (o, k, d = undefined): string { return d; }\n' + body + '\n}';
        const out: string = (transpiler as any).transpileCSharp (src).content;
        for (const e of expected) { if (!out.includes (e)) { problems.push (`84c3 row write: ${name}: missing ${e}`); } }
        for (const f of forbidden) { if (out.includes (f)) { problems.push (`84c3 row write: ${name}: has ${f}`); } }
    };
    check ('literal-key write is native', 'f (data: Dict[], c) { const first = data[0]; first["next"] = c; return data; }',
        [ 'IDictionary<string, object> first = ((IDictionary<string, object>)', 'first["next"] = c;' ], [ 'object first', '((IDictionary<string,object>)first)' ]);
    check ('safe-read-only local keeps object', 'g (data: Dict[]) { const entry = data[0]; return this.safeString (entry, "a"); }', [ 'object entry = ' ], [ 'IDictionary<string, object> entry' ]);
    check ('identifier-key write keeps object', 'h (data: Dict[], k: string) { const row = data[0]; row[k] = 1; return data; }', [ 'object row = ' ], [ 'IDictionary<string, object> row' ]);
    check ('in-tested local keeps object', 'k (data: Dict[]) { const row = data[0]; if ("a" in row) { row["a"] = 2; } return data; }', [ 'object row = ' ], [ 'IDictionary<string, object> row' ]);
    check ('market name keeps object', 'm (data: Dict[]) { const market = data[0]; market["a"] = 1; return data; }', [ 'object market = ' ], [ 'IDictionary<string, object> market' ]);
    check ('use-proven dict element of an any list', 'r (data: any[], c) { const last = data[data.length - 1]; last["next"] = c; data[data.length - 1] = last; return data; }',
        [ 'IDictionary<string, object> last = ((IDictionary<string, object>)', 'last["next"] = c;' ], [ 'object last', '((IDictionary<string,object>)last)' ]);
    check ('use-proven list element of an any list', 's (rows: any[], v) { const row = rows[0]; row.push (v); return rows; }',
        [ 'IList<object> row = ((IList<object>)', 'row.Add(v);' ], [ 'object row', '((IList<object>)row)' ]);
    check ('conditional write does not prove the box', 't (rows: any[], v, f) { const row = rows[0]; if (f) { row["a"] = v; } return rows; }', [ 'object row = ' ], [ 'IDictionary<string, object> row' ]);
    check ('statement before the write does not prove the box', 'u (rows: any[], v) { const row = rows[0]; this.safeString (v, "a"); row["a"] = v; return rows; }', [ 'object row = ' ], [ 'IDictionary<string, object> row' ]);
    check ('87c3 sibling-bound string list element', 'p (f, a: Dict, b: Dict) { if (f) { const ks = Object.keys (a); for (let i = 0; i < ks.length; i++) { const k = ks[i]; delete a[k]; } } else { const ks = Object.keys (b); for (let i = 0; i < ks.length; i++) { const k2 = ks[i]; delete b[k2]; } } }',
        [ 'string? k = ((string)', 'string? k2 = ((string)' ], [ 'object k ', 'object k2' ]);
    check ('87c3 sibling-bound pushed list keeps object', 'q (f, a: Dict) { if (f) { const ks = Object.keys (a); ks.push (1); const k = ks[0]; return k; } else { const ks = Object.keys (a); return ks; } }',
        [ 'object k = ' ], [ 'string? k = ' ]);
    check ('87c3 length-alias bounded keys element', 'v (a: Dict) { const ks = Object.keys (a); const n = ks.length; let r = 0; for (let i = 0; i < n; i++) { const k = ks[i]; r = k + "=" + a[k]; } return r; }',
        [ 'string k = ((string)' ], [ 'object k = ' ]);
    check ('87c3 length alias with a moved index keeps object', 'w (a: Dict) { const ks = Object.keys (a); const n = ks.length; let r = 0; for (let i = 0; i < n; i++) { i = i + 1; const k = ks[i]; r = k + "=" + a[k]; } return r; }',
        [ 'object k = ' ], [ 'string k = ' ]);
    check ('keyed read into a local keeps object', 'n (data: Dict[]) { const row = data[0]; row["a"] = 1; const s = row["b"]; return s; }', [ 'object row = ' ], [ 'IDictionary<string, object> row' ]);
    check ('90c3 keyed string-list element read by in / delete', 'x (s: Dict, d: Dict, h: string[]) { const r = { "hs": h }; s["r"] = r; const hs = this.safeList (s, "hs", []); for (let i = 0; i < hs.length; i++) { const k = hs[i]; if (k in d) { delete d[k]; } } }',
        [ 'string? k = ((string)hs[i])' ], [ 'object k = ' ]);
    check ('90c3 keyed list with a non-string writer keeps object', 'y (s: Dict, d: Dict, h: any[]) { const r = { "hs": h }; s["r"] = r; const hs = this.safeList (s, "hs", []); for (let i = 0; i < hs.length; i++) { const k = hs[i]; if (k in d) { delete d[k]; } } }',
        [ 'object k = ' ], [ 'string? k = ' ]);
    check ('90c3 keyed string-list element passed only to an object call keeps object', 'z (s: Dict, h: string[]) { const r = { "hs": h }; s["r"] = r; const hs = this.safeList (s, "hs", []); for (let i = 0; i < hs.length; i++) { const k = hs[i]; this.safeString (s, k); } }',
        [ 'object k = ' ], [ 'string? k = ' ]);
    check ('90c3 character of a string local read by indexOf', 'hx (hex: string) { const digits = "0123456789abcdef"; const lower = hex.toLowerCase (); let r = 0; for (let i = 0; i < lower.length; i++) { const ch = lower[i]; r = r + digits.indexOf (ch); } return r; }',
        [ 'string? ch = ((string)' ], [ 'object ch = ' ]);
    check ('string-list element read as the key of a declared dictionary', 'kr (s: Dict, h: string[]) { const r = { "hs": h }; s["r"] = r; const d = {}; const hs = this.safeList (s, "hs", []); let n = 0; for (let i = 0; i < hs.length; i++) { const k = hs[i]; n = d[k]; } return n; }',
        [ 'string? k = ((string)hs[i])', 'd.ContainsKey(k)' ], [ 'object k = ' ]);
    check ('Object.keys element compared to a literal while the list goes to a reader', 'nk (n: Dict) { const ks = Object.keys (n); for (let i = 0; i < ks.length; i++) { const k = ks[i]; if (k === "ERC20") { return k; } } return this.safeString (ks, 0); }',
        [ 'string? k = ((string)ks[i])', 'k == \"ERC20\"' ], [ 'object k = ' ]);
    check ('Object.keys element only tested by in on an untyped dict keeps object', 'nu (n: Dict, m) { const ks = Object.keys (n); for (let i = 0; i < ks.length; i++) { const k = ks[i]; if (k in m) { return 1; } } return this.safeString (ks, 0); }',
        [ 'object k = ' ], [ 'string? k = ' ]);
    check ('list element whose next statement is its string-method receiver', 'tq (tags) { const out: string[] = []; for (let i = 0; i < tags.length; i++) { const t = tags[i]; out.push (t.replaceAll ("-", " ")); } return out; }',
        [ 'string? t = ((string)', 't.Replace(' ], [ 'object t = ', '((string)t)' ]);
    check ('list element used as a receiver only behind a test keeps object', 'tr (tags, c) { const t = tags[0]; if (c) { return t.toUpperCase (); } return c; }', [ 'object t = ' ], [ 'string? t = ' ]);
    check ('guarded Int64? difference initialiser is declared Int64?', 'safeInteger (o, k, d = undefined): number { return d; }\n ra (o: Dict, m: number) { const e = this.safeInteger (o, "e"); if (e === undefined) { return 1; } const r = e - 5; if (m < r) { return 2; } return 3; }',
        [ 'Int64? r = (e - 5);' ], [ 'object r = ' ]);
    check ('nested guarded Int64? difference', 'safeInteger (o, k, d = undefined): number { return d; }\n rn (o: Dict, t: number) { const e = this.safeInteger (o, "e"); if (e !== undefined) { const r = e - 7 - 60000; if (r > 0) { return r; } } return 3; }',
        [ 'Int64? r = ((e - 7) - 60000);' ], [ 'object r = ', 'subtract(' ]);
    return problems;
}
function csharpConstantEqualities (rewritten: string | undefined, line: string, takeType, objectNull: boolean, content: string): string | undefined {
    const original = rewritten ?? line;
    if (!objectNull || !/(?<![A-Za-z0-9_.])isEqual\(/.test (original)) { return rewritten; }
    const masked = csharpHelperMaskLine (original);
    const helperCall = /(?<![A-Za-z0-9_.])isEqual\(/g;
    const edits = [];
    let match;
    while ((match = helperCall.exec (masked)) !== null) {
        const open = match.index + match[0].length - 1;
        const close = csharpHelperCallEnd (masked, open);
        if (close === undefined) continue;
        const comma = csharpHelperTopLevelComma (masked, open, close);
        if ((comma === undefined) || (csharpHelperTopLevelComma (masked, comma, close) !== undefined)) continue;
        if (edits.some ((e) => (e.start < close + 1) && (match.index < e.end))) continue;
        const sides = [ [ open + 1, comma ], [ comma + 1, close ] ].map (([ a, b ]) => ({ maskedText: masked.substring (a, b).trim (), text: original.substring (a, b).trim () }));
        let text = undefined;
        for (const [ e, c ] of [ [ 0, 1 ], [ 1, 0 ] ]) {
            const constant = csharpOperatorOperand (sides[c].maskedText, sides[c].text, () => undefined);
            if ((constant === undefined) || (constant.kind === 'name')) continue;
            const type = csharpIsEqualOperandType (sides[e].maskedText, takeType, content);
            if (type === undefined) continue;
            text = csharpConstantEqualityEmission (type, constant.kind, sides[e].text, sides[c].text);
            if (text !== undefined) break;
        }
        text = text ?? csharpTypedPairEquality (sides, takeType, content) ?? csharpNameIntegerLiteralEquality (sides, takeType);
        if (text !== undefined) { edits.push ({ start: match.index, end: close + 1, text }); }
    }
    return (edits.length === 0) ? rewritten : applyRegionEdits (original, edits);
}
function csharpNameIntegerLiteralEquality (sides, takeType): string | undefined {
    for (const [ e, c ] of [ [ 0, 1 ], [ 1, 0 ] ]) {
        if (!/^[A-Za-z_]\w*$/.test (sides[e].maskedText) || !/^-?\d{1,9}$/.test (sides[c].maskedText)) continue;
        const type = takeType (sides[e].maskedText)?.type;
        if (CSHARP_OPERATOR_STRING_TYPES.includes (type)) return 'false';
        if (((type === 'double?') || (type === 'double')) && (sides[c].maskedText === '0')) return `(${sides[e].text} == 0)`;
    }
    return undefined;
}
function csharpTypedPairEquality (sides, takeType, content: string): string | undefined {
    const kind = (side) => {
        const integerOffset = /^\(([A-Za-z_]\w*) [-+] \d{1,9}L?\)$|^\(\(([A-Za-z_]\w*) [-+] \d{1,9}L?\)\)$/.exec (side.maskedText);
        const offsetType = (integerOffset === null) ? undefined : takeType (integerOffset[1] ?? integerOffset[2])?.type;
        const exchangeId = /^([A-Za-z_]\w*)\.id$/.exec (side.maskedText);
        const type = csharpOperatorOperand (side.maskedText, side.text, takeType)?.type
            ?? (CSHARP_OPERATOR_NULLABLE_INTEGER_TYPES.includes (offsetType) || CSHARP_OPERATOR_INTEGER_TYPES.includes (offsetType) ? 'Int64?' : undefined)
            ?? ((exchangeId !== null) && (takeType (exchangeId[1])?.type === 'BaseExchange') ? 'string' : undefined)
            ?? csharpIsEqualOperandType (side.maskedText, takeType, content);
        if (CSHARP_OPERATOR_STRING_TYPES.includes (type)) return 'string';
        return (CSHARP_OPERATOR_INTEGER_TYPES.includes (type) || CSHARP_OPERATOR_NULLABLE_INTEGER_TYPES.includes (type)) ? 'integer' : undefined;
    };
    const left = kind (sides[0]);
    return ((left !== undefined) && (left === kind (sides[1]))) ? `(${sides[0].text} == ${sides[1].text})` : undefined;
}
function csharpWsClientFuturesLocal (content: string): string {
    const decl = /^([ ]*)object (\w+) = \((\w+) as WebSocketClient\)\.futures;$/m.exec (content);
    if ((decl === null) || /^namespace Tests;/m.test (content)) return content;
    const name = decl[2];
    const uses = content.match (new RegExp ('(?<![\\w.])' + name + '(?!\\w)', 'g')) ?? [];
    const allowed = content.match (new RegExp ('(?<![\\w.])(?:inOp\\(' + name + ', "[^"\\\\]*"\\)|\\(\\(IDictionary<string,object>\\)' + name + '\\))', 'g')) ?? [];
    if ((uses.length !== allowed.length + 1) || (allowed.length === 0)) return content;
    return content.replace (decl[0], decl[1] + 'IDictionary<string, Future> ' + name + ' = (' + decl[3] + ' as WebSocketClient).futures;');
}
function applyRegionEdits (original: string, edits: { start: number, end: number, text: string }[]): string {
    let out = original;
    for (const edit of edits.sort ((a, b) => b.start - a.start)) { out = out.substring (0, edit.start) + edit.text + out.substring (edit.end); }
    return out;
}
function csharpConstantEqualityEmission (type: string, kind: string, eText: string, cText: string): string | undefined {
    const eq = () => `(${eText} == ${cText})`;
    const body = (kind === 'string-literal') ? cText.slice (1, -1) : '';
    const numericLooking = /[0-9\\]/.test (body) || /nan|inf|\u221e/i.test (body);
    if (kind === 'null') { return ((type === 'bool') || (type === 'double')) ? undefined : eq (); }
    if (type === 'object') { if (kind === 'bool-literal') return `(${eText} is ${cText})`; if ((kind === 'string-literal') && !numericLooking) return `(${eText} is ${cText})`; return undefined; }
    if ((type === 'bool?') || (type === 'bool')) return (kind === 'bool-literal') ? eq () : undefined;
    if ((type === 'string?') || (type === 'string')) return (kind === 'string-literal') ? eq () : undefined;
    return undefined;
}
function csharpIsEqualOperandType (m: string, takeType, content: string): string | undefined {
    const whole = (prefixLength: number) => (m.endsWith (')') && (csharpHelperCallEnd (m, prefixLength - 1) === m.length - 1));
    const call = /^(getValue|GetValue|this\.([A-Za-z_]\w*))\(/.exec (m);
    if ((call !== null) && whole (call[0].length)) {
        if (call[2] === undefined) return 'object';
        if (/^namespace Tests;/m.test (content)) return undefined; // `this` is the test harness there
        return csharpEqualityMethodType (call[2], content);
    }
    const dict = /^\((?:(this\.\w+|\w+) != null && )?(?:(\w+) != null && )?(this\.\w+|\w+)\.ContainsKey\(("[ ]*"|\w+|\(string\)\w+)\) \? (this\.\w+|\w+)\[("[ ]*"|\w+|\(string\)\w+)\] : null\)$/.exec (m);
    const bare = (key: string | undefined) => key?.replace (/^\(string\)/, '');
    if ((dict !== null) && ((dict[1] === undefined) || (dict[1] === dict[3])) && ((dict[2] === undefined) || (dict[2] === bare (dict[4]))) && (dict[3] === dict[5]) && (dict[4] === dict[6])) {
        return csharpEqualityObjectDict (dict[3], takeType) ? 'object' : undefined;
    }
    const list = /^\((\w+) != null && (\d+|\w+) < (\w+)\.Count \? (\w+)\[(\d+|\w+)\] : null\)$/.exec (m);
    if ((list !== null) && (list[1] === list[3]) && (list[1] === list[4]) && (list[2] === list[5])) {
        const receiver = takeType (list[1]);
        return ((receiver !== undefined) && CSHARP_DECLARED_LIST_TYPES.includes (receiver.type)) ? 'object' : undefined;
    }
    const field = /^this\.(\w+)$/.exec (m);
    if ((field !== null) && !/^namespace Tests;/m.test (content)) {
        const declared = new RegExp ('\\b(?:public|private|protected|internal)\\b[^(;=\\n]*[ ]' + field[1] + '[ ]*(?:\\{|=|;)');
        if (declared.test (content)) return undefined; // a venue member shadows the base field
        const fields = { apiKey: 'string', secret: 'string', password: 'string', uid: 'string', accountId: 'string',
            login: 'string', privateKey: 'string', walletAddress: 'string', twofa: 'string', id: 'string',
            rateLimiterAlgorithm: 'string', token: 'object', last_http_response: 'object', myLiquidations: 'object' };
        return Object.prototype.hasOwnProperty.call (fields, field[1]) ? fields[field[1]] : undefined;
    }
    return undefined;
}
function csharpEqualityObjectDict (name: string, takeType): boolean {
    if (name.startsWith ('this.')) {
        return EXCHANGE_DICT_FIELDS.has (name.slice (5)); // Exchange.Options.cs
    }
    const receiver = takeType (name);
    return (receiver !== undefined) && CSHARP_DECLARED_OBJECT_DICT_TYPES.includes (receiver.type.replace (/\s+/g, ''));
}
function csharpEqualityMethodType (name: string, content: string): string | undefined {
    const signature = new RegExp ('^[ ]{4}(?:(?:public|private|protected|internal|virtual|override|static|async|new)[ ]+)+([\\w<>,.?\\[\\] ]+?)[ ]+' + name + '\\(', 'gm');
    const returns = Array.from (content.matchAll (signature), (s) => s[1].trim ());
    const map = (t: string) => [ 'object', 'bool', 'bool?', 'string', 'string?' ].includes (t) ? t : undefined;
    if (returns.length > 0) { const kinds = Array.from (new Set (returns.map (map))); return (kinds.length === 1) ? kinds[0] : undefined; }
    const base = {
        safeValue: 'object', safeValue2: 'object', safeValueN: 'object', handleOption: 'object', safeBool: 'bool?', safeBool2: 'bool?', safeBoolN: 'bool?', safeString: 'string?', safeString2: 'string?',
        safeStringN: 'string?', safeStringLower: 'string?', safeStringUpper: 'string?', safeSymbol: 'string?', safeCurrencyCode: 'string?', outcomeSearchQuery: 'string?', safeNumber: 'ref', safeNumber2: 'ref',
        safeNumberN: 'ref', safeFloat: 'ref', safeInteger: 'ref', safeInteger2: 'ref', safeIntegerN: 'ref', safeTimestamp: 'ref', safeOrderBook: 'ref', safeDict: 'ref', safeList: 'ref', omitZero: 'ref',
    }; // 'ref': only `== null` is emitted
    return Object.prototype.hasOwnProperty.call (base, name) ? base[name] : undefined;
}
export function csharpDeclaredReceiverHelperCalls (content: string): string {
    if (!/\b(inOp|getArrayLength|getIndexOf)\(/.test (content)) { return content; }
    return csharpLinePass (content, false, (region, line, masked, i) => {
        if (!/\b(inOp|getArrayLength|getIndexOf)\(/.test (masked)) { return undefined; }
        const typeOf = (name) => (/^[A-Za-z_]\w*$/.test (name) ? csharpHelperReceiverType (region, name, i, region.params) : undefined);
        return declaredReceiverRewriteLine (line, masked, typeOf, (name) => csharpInOpReceiverType (region, name, i));
    });
}
function isArrayCacheField (name: string): boolean { return ARRAY_CACHE_FIELDS.has (name); }
function isStringConcatNeedle (mask: string): boolean { return mask.includes ('"') && /^[\s()+"\w]+$/.test (mask) && !/[A-Za-z_]\w*\s*\(/.test (mask) && /^[\s(]*("|\w)/.test (mask) && !/\+\s*[+)]|\(\s*\+/.test (mask); }
function declaredReceiverRewriteLine (original: string, masked: string, typeOf, wsMapOf): string | undefined {
    const edits = [];
    let match;
    const calls = /(?<![A-Za-z_.])(inOp|getArrayLength|getIndexOf)\(/g;
    while ((match = calls.exec (masked)) !== null) {
        const helper = match[1];
        const open = match.index + match[0].length - 1;
        const close = csharpHelperCallEnd (masked, open);
        if (close === undefined) continue;
        if (edits.some ((e) => (match.index < e.end) && (close >= e.start))) continue;
        if (helper === 'getArrayLength') {
            const name = masked.substring (open + 1, close).trim ();
            if (isArrayCacheField (name)) { edits.push ({ start: match.index, end: close + 1, text: `(${name}?.Count ?? 0)` }); }
            continue;
        }
        const comma = csharpHelperTopLevelComma (masked, open, close);
        if ((comma === undefined) || (csharpHelperTopLevelComma (masked, comma, close) !== undefined)) continue;
        const name = masked.substring (open + 1, comma).trim ();
        const keyMask = masked.substring (comma + 1, close).trim ();
        const keyText = original.substring (comma + 1, close).trim ();
        const literal = keyMask.startsWith ('"') && keyMask.endsWith ('"') && (keyMask.indexOf ('"', 1) === keyMask.length - 1);
        const key = /^[A-Za-z_]\w*$/.test (keyMask) ? typeOf (keyMask) : undefined;
        if (helper === 'getIndexOf') {
            const stringField = EXCHANGE_STRING_FIELDS.has (name);
            const receiver = stringField ? { type: 'string?' } : typeOf (name);
            if ((receiver === undefined) || ((receiver.type !== 'string') && (receiver.type !== 'string?'))) continue;
            if (!literal && !((key !== undefined) && ((key.type === 'string') || (key.type === 'string?'))) && !isStringConcatNeedle (keyMask)) continue;
            const scan = `IndexOf(${keyText}, StringComparison.Ordinal)`;
            edits.push ({ start: match.index, end: close + 1, text: (receiver.type === 'string') ? `${name}.${scan}` : `(${name}?.${scan} ?? -1)` });
            continue;
        }
        if (!literal && (key === undefined)) continue;
        if ((key === undefined) || (key.type !== 'object')) continue; // string keys: the pass above
        if (name === 'this.clients') {
            edits.push ({ start: match.index, end: close + 1, text: `(${name} != null && ${keyText} != null && ${name}.ContainsKey((string)${keyText}))` });
            continue;
        }
        if (!/^[A-Za-z_]\w*\.futures$/.test (name) || (wsMapOf (name) === undefined)) continue;
        edits.push ({ start: match.index, end: close + 1, text: `(${name} != null && ${keyText} != null && ${name}.ContainsKey((string)${keyText}))` });
    }
    return (edits.length === 0) ? undefined : applyRegionEdits (original, edits);
}
function csharpClosingParen (text: string, open: number): number | undefined {
    let depth = 0;
    for (let i = open; i < text.length; i++) {
        if ((text[i] === '(') || (text[i] === '[') || (text[i] === '{')) depth++;
        if ((text[i] === ')') || (text[i] === ']') || (text[i] === '}')) { depth--; if (depth === 0) return (text[i] === ')') ? i : undefined; }
    }
    return undefined;
}
function csharpStripParens (text: string): string { let t = text.trim (); while (t.startsWith ('(') && (csharpClosingParen (t, 0) === t.length - 1)) { t = t.slice (1, -1).trim (); } return t; }
function arithmeticTwinType (name: string, left: string, right: string): string | undefined {
    const nullable = left.endsWith ('?') || right.endsWith ('?');
    const anyDouble = left.startsWith ('double') || right.startsWith ('double');
    if (name === 'add') { if (anyDouble) return undefined; return nullable ? 'Int64?' : ((left === 'int' && right === 'int') ? 'int' : 'Int64'); }
    if (name === 'subtract') { if (nullable) return undefined; return anyDouble ? 'double' : ((left === 'int' && right === 'int') ? 'int' : 'Int64'); }
    if (name === 'multiply') { if (anyDouble) return undefined; return nullable ? 'Int64?' : 'Int64'; }
    return nullable ? 'double?' : 'double';
}
function arithmeticTwinRewrite (text: string, typeOfName: (name: string) => string | undefined, results: Map<string, string>): string {
    let out = '';
    let last = 0;
    const callRe = /(?<![A-Za-z0-9_.])(add|subtract|multiply|divide)\(/g;
    const calls = [];
    let m;
    while ((m = callRe.exec (text)) !== null) {
        const open = m.index + m[0].length - 1;
        const close = csharpClosingParen (text, open);
        if (close === undefined) continue;
        calls.push ({ start: m.index, open, close, name: m[1] });
        callRe.lastIndex = close + 1;
    }
    for (const call of calls) {
        out += text.slice (last, call.start);
        last = call.close + 1;
        const original = text.slice (call.start, call.close + 1);
        const comma = csharpHelperTopLevelComma (text, call.open, call.close);
        if ((comma === undefined) || (csharpHelperTopLevelComma (text, comma, call.close) !== undefined)) { out += original; continue; }
        const args = [ text.slice (call.open + 1, comma), text.slice (comma + 1, call.close) ].map ((a) => arithmeticTwinRewrite (a, typeOfName, results));
        const typed = args.map ((a) => arithmeticOperandType (a, typeOfName, results));
        const rebuilt = call.name + '(' + args[0] + ',' + args[1] + ')';
        const twin = (typed[0] && typed[1]) ? arithmeticTwinType (call.name, typed[0].type, typed[1].type) : undefined;
        let native: string | undefined;
        if (twin !== undefined) {
            const atom = (t: string) => (topLevelBinaryOperands (t) === undefined) ? t : '(' + t + ')';
            const L = atom (typed[0].text);
            let R = atom (typed[1].text);
            if (call.name === 'divide') {
                const cast = (typed[0].type === twin) ? '' : '(' + twin + ')';
                native = '(' + cast + L + ' / ' + R + ')';
            } else {
                if ((twin === 'Int64') && (typed[0].type === 'int') && (typed[1].type === 'int')) { R = typed[1].literal ? R + 'L' : undefined; }
                const op = (call.name === 'add') ? ' + ' : ((call.name === 'subtract') ? ' - ' : ' * ');
                native = (R === undefined) ? undefined : '(' + L + op + R + ')';
            }
        }
        const result = native ?? rebuilt;
        if (twin !== undefined) results.set (result, twin);
        out += result;
    }
    return out + text.slice (last);
}
function topLevelBinaryOperands (text: string): { left: string, right: string } | undefined {
    let depth = 0;
    let found: number | undefined;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if ((ch === '(') || (ch === '[') || (ch === '{')) depth++;
        if ((ch === ')') || (ch === ']') || (ch === '}')) depth--;
        if ((depth === 0) && /[?:<>=!&|\/%^~,]/.test (ch)) return undefined;
        if ((depth === 0) && ((ch === '+') || (ch === '-') || (ch === '*')) && (text.slice (0, i).trim () !== '')) { if ((found !== undefined) || /[+\-*]$/.test (text.slice (0, i).trim ())) return undefined; found = i; }
    }
    return (found === undefined) ? undefined : { left: text.slice (0, found), right: text.slice (found + 1) };
}
function arithmeticOperandType (arg: string, typeOfName: (name: string) => string | undefined, results: Map<string, string>): { type: string, text: string, literal: boolean } | undefined {
    const text = arg.trim ();
    if (results.has (text)) { return { type: results.get (text), text, literal: false }; }
    const bare = csharpStripParens (text);
    const binary = topLevelBinaryOperands (bare);
    if (binary !== undefined) {
        const l = arithmeticOperandType (binary.left, typeOfName, results);
        const r = l && arithmeticOperandType (binary.right, typeOfName, results);
        if (!l || !r) return undefined;
        const nullable = l.type.endsWith ('?') || r.type.endsWith ('?');
        const base = (l.type.startsWith ('double') || r.type.startsWith ('double')) ? 'double' : ((l.type.startsWith ('Int64') || r.type.startsWith ('Int64')) ? 'Int64' : 'int');
        return { type: base + (nullable ? '?' : ''), text, literal: false };
    }
    const cast = ARITH_CAST_RE.exec (bare);
    if (cast !== null) {
        const inner = arithmeticOperandType (cast[2], typeOfName, results);
        if (inner !== undefined) return { type: cast[1], text: bare, literal: false };
    }
    if (ARITH_INT_RE.test (bare)) { return { type: 'int', text: bare.startsWith ('-') ? '(' + bare + ')' : bare, literal: true }; }
    if (ARITH_INT64_RE.test (bare)) { return { type: 'Int64', text: bare, literal: true }; }
    if (ARITH_DOUBLE_RE.test (bare)) { return { type: 'double', text: bare, literal: true }; }
    if (ARITH_TIME_RE.test (bare)) { return { type: 'Int64', text: bare, literal: false }; }
    if (ARITH_PARSE_INT_RE.test (bare) && (csharpClosingParen (bare, 15) === bare.length - 1)) { return { type: 'Int64?', text: bare, literal: false }; }
    if (ARITH_LEN_OR_TF_RE.test (bare)) { return { type: 'int', text: bare, literal: false }; }
    const member = /^([A-Za-z_]\w*)\.(Length|Count)$/.exec (bare);
    if (member !== null) {
        const owner = typeOfName (member[1]);
        const ok = (member[2] === 'Length') ? [ 'string', 'string?' ].includes (owner) : /^I?List<object>\??$/.test (owner ?? '');
        return ok ? { type: 'int', text: bare, literal: false } : undefined;
    }
    if (/^[A-Za-z_]\w*$/.test (bare)) {
        const type = typeOfName (bare);
        const types: { [type: string]: string } = { 'int': 'int', 'Int64': 'Int64', 'long': 'Int64', 'double': 'double', 'Int64?': 'Int64?', 'long?': 'Int64?', 'double?': 'double?' };
        const kind = ((type === undefined) || !Object.prototype.hasOwnProperty.call (types, type)) ? undefined : types[type];
        return (kind === undefined) ? undefined : { type: kind, text: bare, literal: false };
    }
    return undefined;
}
const CSHARP_ARITH_HELPER_RE = /(?<![A-Za-z0-9_.])(add|subtract|multiply|divide)\(/;
export function csharpNativeArithmetic (content: string): string {
    if (!CSHARP_ARITH_HELPER_RE.test (content) || /^namespace Tests\b/m.test (content)) { return content; }
    return csharpLinePass (content, false, (region, line, masked, i) => {
        if ((masked.indexOf ('add(') === -1 && masked.indexOf ('subtract(') === -1 && masked.indexOf ('multiply(') === -1 && masked.indexOf ('divide(') === -1) || !CSHARP_ARITH_HELPER_RE.test (masked) || line.includes ('\u0001') || /['@$]/.test (line)) { return undefined; }
        region.bound = region.bound ?? arithmeticBoundNames (region.lines, region.start, region.end);
        const typeOfName = (name: string) => region.bound.has (name) ? undefined : csharpHelperReceiverType (region, name, i, region.params)?.type;
        const comment = masked.indexOf ('//');
        const code = (comment < 0) ? line : line.slice (0, comment);
        const strings = [];
        const opaque = code.replace (/"(?:[^"\\]|\\.)*"/g, (s) => '\u0001' + (strings.push (s) - 1) + '\u0001');
        const rewritten = arithmeticTwinRewrite (opaque, typeOfName, new Map ()).replace (/\u0001(\d+)\u0001/g, (_, n) => strings[Number (n)]) + ((comment < 0) ? '' : line.slice (comment));
        return (rewritten === line) ? undefined : rewritten;
    });
}
function arithmeticBoundNames (masked: string[], start: number, end: number): Set<string> {
    const bound = new Set<string> ();
    for (let i = start + 1; i < end; i++) {
        const l = masked[i];
        if (l.includes ('for') || l.includes ('out ') || l.includes ('is ')) {
            for (const b of l.matchAll (/(?:\bfor(?:each)?[ ]*\([ ]*[A-Za-z_][\w<>?,]*[ ]+|\bout[ ]+[A-Za-z_][\w<>?]*[ ]+|\bis[ ]+[A-Za-z_][\w<>?]*[ ]+)([A-Za-z_]\w*)/g)) bound.add (b[1]);
        }
        if (l.includes ('=>')) {
            for (const b of l.matchAll (/([A-Za-z_]\w*)[ ]*=>/g)) bound.add (b[1]);
            for (const b of l.matchAll (/\(([^()]*)\)[ ]*=>/g)) { for (const n of b[1].split (',')) bound.add (n.trim ().split (/\s+/).pop ()); }
        }
    }
    return bound;
}
function csharpNullableIntegerComparisonText (helper: string, left, right, leftText: string, rightText: string): string | undefined {
    const token = { isGreaterThan: '>', isGreaterThanOrEqual: '>=', isLessThan: '<', isLessThanOrEqual: '<=' }[helper];
    if ((token === '<') && (left.kind === 'name') && [ 'double', 'double?' ].includes (left.type) && (right.kind === 'integer-literal')) { return `(!(${leftText} >= ${rightText}))`; }
    if ((token === '<=') && (left.kind === 'name') && [ 'double', 'double?' ].includes (left.type) && (right.kind === 'integer-literal')) { return `(!(${leftText} > ${rightText}))`; }
    const nullable = (o) => (o.kind === 'name') && [ 'Int64?', 'long?' ].includes (o.type);
    const integer = (o) => nullable (o) || (o.kind === 'integer-literal') || ((o.kind === 'name') && [ 'int', 'Int64', 'long' ].includes (o.type));
    if ((token === undefined) || !integer (left) || !integer (right) || (!nullable (left) && !nullable (right))) { return undefined; }
    const L = leftText;
    const R = rightText;
    const core = `${L} ${token} ${R}`;
    if (token === '>') { return nullable (right) ? `(${nullable (left) ? L + ' != null && ' : ''}(${R} == null || ${core}))` : `(${core})`; }
    if (token === '<') { return nullable (left) ? `(${nullable (right) ? R + ' != null && ' : ''}(${L} == null || ${core}))` : `(${core})`; }
    if (token === '>=') { return nullable (right) ? `(${R} == null || ${core})` : `(${core})`; }
    return nullable (left) ? `(${L} == null || ${core})` : `(${core})`;
}
export function nativeDeclaredHelperCalls (content: string, objectNull = true): string {
    const baseOut = csharpParamsBagGetValue (csharpArithmeticNullableCompare (csharpNonNullDivModNegate (csharpDigitLiteralEquality (csharpObjectNumericLocalRetype (csharpDeclaredGetValue (csharpStringAddEqualityTruth (csharpPureKeyInOp (csharpCounterAndGuardedMath (csharpDeclaredIntMinMaxTruth (csharpNonNullIntCompare (csharpWsAndIndexGetValue (nativeDeclaredHelperCallsBase (csharpWsClientFuturesLocal (content), objectNull)))))))))))));
    const inlineHelperSwitchOut = csharpInlineHelperSwitch (objectNull, baseOut);
    const typedSubMulOut = csharpTypedSubtractMultiply (objectNull, inlineHelperSwitchOut);
    const typedSubMulAgainOut = csharpNativeArithmetic (csharpTypedSubtractMultiply (objectNull, typedSubMulOut));
    return lowerStructListTypedCores (csharpTypedStringSlice (csharpStringEncodeIdentity (csharpTypedRowCaches (csharpTupleSlotRead (objectNull, typedSubMulAgainOut)))));
}
function csharpStringEncodeIdentity (content: string): string {
    const stringFields = [ 'this.secret', 'this.password', 'this.privateKey', 'this.apiKey', 'this.uid', 'this.walletAddress' ];
    if (!content.includes ('encode(')) { return content; }
    const lines = content.split ('\n');
    let changed = false;
    const call = /(?<![\w.])(?:this\.)?encode\(((?:this\.)?[A-Za-z_]\w*)\)/g;
    for (let i = 0; i < lines.length; i++) {
        if (!lines[i].includes ('encode(')) { continue; }
        let start = i;
        while ((start > 0) && !/^    (?:public|private|protected|internal)\b/.test (lines[start])) start--;
        let end = i + 1;
        while ((end < lines.length) && !/^    (?:public|private|protected|internal)\b/.test (lines[end])) end++;
        const proven = (name: string): boolean => {
            if (name.startsWith ('this.')) { return stringFields.includes (name); }
            const decl = new RegExp ('(?:^|[(,{;]|\\s)([A-Za-z_][\\w.<>\\[\\], ]*?\\??)\\s+' + name + '\\s*(?:=(?!=)|;|,|\\)|\\bin\\b)', 'g');
            let seen = 0;
            for (let k = start; k < end; k++) {
                const text = lines[k].replace (/"(?:[^"\\]|\\.)*"/g, '""');
                for (const m of text.matchAll (decl)) {
                    const type = m[1].trim ().split (/[\s(,]+/).pop ();
                    if (CS_DECL_SKIP_KEYWORDS.has (type)) { continue; }
                    if ((type !== 'string') && (type !== 'string?')) { return false; }
                    seen++;
                }
            }
            return seen > 0;
        };
        let next = lines[i].replace (call, (all, name) => (proven (name) ? name : all));
        next = csharpStringEncodeCallArgs (next, lines, (name) => proven (name), stringFields);
        if (next !== lines[i]) { lines[i] = next; changed = true; }
    }
    return changed ? lines.join ('\n') : content;
}
function csharpStringEncodeCallArgs (line: string, lines: string[], provenName: (n: string) => boolean, stringFields: string[]): string {
    const stringCalls = [ 'numberToString', 'stringToBase64' ];
    const ownString = (name: string) => {
        const decl = new RegExp ('^[ ]{4}(?:(?:public|private|protected|internal|static|virtual|override|async|new)[ ]+)+([\\w<>,.?\\[\\]]+)[ ]+' + name + '[ ]*\\(');
        const types = lines.map ((l) => decl.exec (l)).filter ((m) => m !== null).map ((m) => m[1]);
        return (types.length > 0) && types.every ((t) => (t === 'string') || (t === 'string?'));
    };
    const isString = (text: string, depth = 0): boolean => {
        const t = text.trim ();
        const m = csharpHelperMaskLine (t);
        if (depth > 6) return false;
        if (/^"(?:[^"\\]|\\.)*"$/.test (t)) return true;
        if (/^[A-Za-z_]\w*$/.test (t)) return provenName (t);
        if (/^this\.[A-Za-z_]\w*$/.test (t)) return stringFields.includes (t);
        const call = /^this\.([A-Za-z_]\w*)\(/.exec (m);
        if ((call !== null) && (csharpHelperCallEnd (m, call[0].length - 1) === m.length - 1)) return stringCalls.includes (call[1]) || ownString (call[1]);
        const upper = /\.(?:ToUpper|ToLower)\(\)$/.exec (m);
        if ((upper !== null) && /^(?:this\.)?[A-Za-z_]\w*$/.test (t.substring (0, upper.index))) return isString (t.substring (0, upper.index), depth + 1);
        if (m.startsWith ('(') && (csharpHelperCallEnd (m, 0) === m.length - 1)) {
            const inner = m.slice (1, -1);
            const parts: string[] = [];
            let level = 0;
            let last = 0;
            for (let k = 0; k < inner.length; k++) {
                const ch = inner[k];
                if ('([{'.includes (ch)) level++;
                else if (')]}'.includes (ch)) level--;
                else if ((level === 0) && (inner.substring (k, k + 3) === ' + ')) { parts.push (t.slice (1, -1).substring (last, k)); last = k + 3; k += 2; }
                else if ((level === 0) && /[?:=<>&|!*\/%^-]/.test (ch)) return false;
            }
            parts.push (t.slice (1, -1).substring (last));
            return parts.every ((p) => isString (p, depth + 1));
        }
        return false;
    };
    const hexDigestIntoHmac = (before: string, text: string): boolean => {
        if (!before.endsWith ('this.hmac(') || !text.startsWith ('this.hash(') || !text.endsWith (', "hex")')) return false;
        const m = csharpHelperMaskLine (text);
        return csharpHelperCallEnd (m, 'this.hash'.length) === m.length - 1;
    };
    const masked = csharpHelperMaskLine (line);
    const calls = [ ...masked.matchAll (/(?<![\w.])this\.encode\(/g) ].reverse ();
    for (const c of calls) {
        const open = c.index + c[0].length - 1;
        const close = csharpHelperCallEnd (masked, open);
        if (close === undefined) continue;
        const arg = line.substring (open + 1, close);
        if (isString (arg) || hexDigestIntoHmac (line.substring (0, c.index), arg.trim ())) line = line.substring (0, c.index) + arg.trim () + line.substring (close + 1);
    }
    return line;
}
function csharpTypedStringSlice (content: string): string {
    if (!content.includes ('slice(')) { return content; }
    const lines = content.split ('\n');
    let changed = false;
    const bound = '(?:-?\\d+L?|[A-Za-z_]\\w*|\\([A-Za-z_]\\w* \\+ \\d+L?\\))';
    const call = new RegExp ('(?<![\\w.])slice\\(((?:this\\.)?[A-Za-z_]\\w*), (' + bound + '), (' + bound + ')\\)', 'g');
    const member = /^    (?:public|private|protected|internal)\b/;
    for (let i = 0; i < lines.length; i++) {
        if (!lines[i].includes ('slice(')) { continue; }
        let start = i;
        while ((start > 0) && !member.test (lines[start])) start--;
        let end = i + 1;
        while ((end < lines.length) && !member.test (lines[end])) end++;
        const declaredAs = (name: string, types: string[]): boolean => {
            const decl = new RegExp ('(?:^|[(,{;]|\\s)([A-Za-z_][\\w.<>\\[\\], ]*?\\??)\\s+' + name + '\\s*(?:=(?!=)|;|,|\\)|\\bin\\b)', 'g');
            let seen = 0;
            for (let k = start; k < end; k++) {
                const text = lines[k].replace (/"(?:[^"\\]|\\.)*"/g, '""');
                for (const m of text.matchAll (decl)) {
                    const type = m[1].trim ().split (/[\s(,]+/).pop ();
                    if ((type === '') || CS_DECL_SKIP_KEYWORDS.has (type)) { continue; }
                    if (!types.includes (type)) { return false; }
                    seen++;
                }
            }
            return seen > 0;
        };
        const ints = [ 'int', 'Int64' ];
        const nullableInts = [ 'Int64?' ];
        const index = (b: string, s: string, isEnd: boolean): string | undefined => {
            if (/^\d+L?$/.test (b)) { return b.replace ('L', ''); }
            if (/^-\d+L?$/.test (b)) { return s + '.Length' + b.replace ('L', ''); }
            const sum = /^\(([A-Za-z_]\w*) \+ (\d+)L?\)$/.exec (b);
            if (sum !== null) { return declaredAs (sum[1], ints) ? '(int)(' + b + ' < 0 ? ' + s + '.Length + ' + b + ' : ' + b + ')' : undefined; }
            if (declaredAs (b, ints)) { return '(int)(' + b + ' < 0 ? ' + s + '.Length + ' + b + ' : ' + b + ')'; }
            if (declaredAs (b, nullableInts)) {
                const v = isEnd ? '(' + b + ' ?? ' + s + '.Length)' : '(' + b + ' ?? -1)';
                return '(int)(' + v + ' < 0 ? ' + s + '.Length + ' + v + ' : ' + v + ')';
            }
            return undefined;
        };
        const next = lines[i].replace (call, (all, s, a, b) => {
            const isString = s.startsWith ('this.') ? (s === 'this.secret') : declaredAs (s, [ 'string', 'string?' ]);
            const from = index (a, s, false);
            const to = index (b, s, true);
            if (!isString || (from === undefined) || (to === undefined)) { return all; }
            return '((' + s + ' == null) ? null : ' + s + '[' + from + '..Math.Min(' + to + ', ' + s + '.Length)])';
        });
        if (next !== lines[i]) { lines[i] = next; changed = true; }
    }
    return changed ? lines.join ('\n') : content;
}
function csharpLiteralApiDispatch (content: string, api: Map<string, string> | undefined): string {
    if ((api === undefined) || !content.includes ('callDynamically(this, ')) { return content; }
    const re = /\(\(Task<object>\)callDynamically\(this, ([A-Za-z_]\w*), new object\[\] \{ ([^{}\n]*) \}\)\)/g;
    const dropped: string[] = [];
    const out = content.replace (re, (whole, v, args) => {
        const decls = [ ...content.matchAll (new RegExp ('\\bstring\\?? ' + v + ' = "(\\w+)";', 'g')) ];
        const uses = (content.match (new RegExp ('(?<![\\w."])' + v + '(?![\\w"])', 'g')) ?? []).length;
        if ((decls.length !== 1) || (uses !== 2) || (csharpArgumentCount (args) !== 1)) { return whole; }
        const name = decls[0][1];
        if (!api.has (name) || new RegExp ('\\s' + name + '\\(').test (content.replace (/this\.\w+\(/g, ''))) { return whole; }
        dropped.push (decls[0][0]);
        return '(this.' + name + '(' + args + '))';
    });
    return dropped.reduce ((text, decl) => text.replace (new RegExp ('\\n[ \\t]*' + decl.replace (/[?.]/g, '\\$&')), ''), out);
}
function rewriteCSharpDynamicEndpoints (content: string, isBase: boolean): string {
    if (isBase) {
        content = content
            .replace ('public async virtual Task<object> fetchWebEndpoint(string method, object endpointMethod, ', 'public async virtual Task<object> fetchWebEndpoint<T>(string method, WebApiEndpoint<T> endpointMethod, ')
            .replace ('response = await ((Task<object>)callDynamically(this, endpointMethod, new object[] { new Dictionary<string, object>() {} }));', 'response = await endpointMethod(new Dictionary<string, object>() {});')
            .replace ('public async virtual Task<IList<object>> fetchPaginatedCallDynamic(object method, ', 'public async virtual Task<IList<object>> fetchPaginatedCallDynamic<T>(object method, PagedEndpoint<T> methodEndpoint, ')
            .replace ('object response = await ((Task<object>)callDynamically(this, method, new object[] { symbol, null, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest }));', 'List<T> typedResponse = await methodEndpoint((string)symbol, null, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest);\n                    object response = FromTyped(typedResponse);')
            .replace ('object forwardResponse = await ((Task<object>)callDynamically(this, method, new object[] { symbol, paginationTimestamp, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest }));', 'List<T> typedResponse = await methodEndpoint((string)symbol, paginationTimestamp, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest);\n                    object forwardResponse = FromTyped(typedResponse);')
            .replace ('public async virtual Task<object> safeDeterministicCall(object method, ', 'public async virtual Task<List<T>> safeDeterministicCall<T>(object method, PagedEndpoint<T>? methodEndpoint, TimeframeEndpoint<T>? methodTimeframeEndpoint, ')
            .replace ('return await ((Task<object>)callDynamically(this, method, new object[] { symbol, timeframe, since, limit, paramsMaxRetries }));', 'return await methodTimeframeEndpoint(symbol, timeframe, since, limit, paramsMaxRetries);')
            .replace ('return await ((Task<object>)callDynamically(this, method, new object[] { symbol, since, limit, paramsMaxRetries }));', 'return await methodEndpoint(symbol, since, limit, paramsMaxRetries);')
            .replace ('        return new List<object>() {};\n    }\n\n    public async virtual Task<IList<object>> fetchPaginatedCallDeterministic(object method, ', '        return new List<T>() {};\n    }\n\n    public async virtual Task<List<T>> fetchPaginatedCallDeterministicCore<T>(object method, PagedEndpoint<T>? methodEndpoint, TimeframeEndpoint<T>? methodTimeframeEndpoint, ')
            .replace ('Int64 current = this.milliseconds();\n        List<Task<object>> tasks = new List<Task<object>>() {};', 'Int64 current = this.milliseconds();\n        List<Task<List<T>>> tasks = new List<Task<List<T>>>() {};')
            .replace ('tasks.Add(this.safeDeterministicCall(method,', 'tasks.Add(this.safeDeterministicCall(method, methodEndpoint, methodTimeframeEndpoint,')
            .replace (
                '        List<object> results = new List<object>(await Task.WhenAll(tasks));\n        List<object> result = new List<object>() {};\n        for (int i = 0; i < (results?.Count ?? 0); i++)\n        {\n            result = this.arrayConcat(result, results[i]);\n        }\n        IList<object> uniqueResults = this.removeRepeatedElementsFromArray(result);',
                '        List<T>[] results = await Task.WhenAll(tasks);\n        List<T> result = new List<T>() {};\n        for (int i = 0; i < (results?.Length ?? 0); i++)\n        {\n            if (results[i] != null)\n            {\n                result.AddRange(results[i]);\n            }\n        }\n        IList<T> uniqueResults = this.removeRepeatedElementsFromArray(result);'
            )
            .replace ('public async virtual Task<IList<object>> fetchPaginatedCallCursor(string method, ', 'public async virtual Task<List<T>> fetchPaginatedCallCursorCore<T>(\n        string method, PagedEndpoint<T>? pagedEp, TimeframeEndpoint<T>? tfEp, SymbolsEndpoint<T>? symEp, SymbolsPagedEndpoint<T>? symPagedEp, SymbolObjectEndpoint? symObjEp,\n        AccountsEndpoint<T>? acctEp, ')
            .replace ('object response = null;\n                if ((method == "fetchAccounts"))', 'IList<T> response = null;\n                if ((method == "fetchAccounts"))')
            .replace (
                /if \(\(method == "fetchAccounts"\)\)[\s\S]*?response = await \(\(Task<object>\)callDynamically\(this, method, new object\[\] \{ symbol, since, maxEntriesPerRequestOption, paramsOmitted \}\)\);\n                \}/,
                [
                    'if (acctEp != null)',
                    '                {',
                    '                    response = await acctEp(paramsOmitted);',
                    '                } else if (symEp != null)',
                    '                {',
                    '                    response = await symEp((IList<object>)symbol, paramsOmitted);',
                    '                } else if (symObjEp != null)',
                    '                {',
                    '                    response = (IList<T>)(object)await symObjEp((string)symbol, paramsOmitted);',
                    '                } else if (tfEp != null)',
                    '                {',
                    '                    if ((method == "fetchOpenInterestHistory"))',
                    '                    {',
                    '                        if (!(symbol is string))',
                    '                        {',
                    '                            throw new ArgumentsRequired ((this.id + " fetchPaginatedCallCursor() requires a symbol argument")) ;',
                    '                        }',
                    '                        if ((timeframe == null))',
                    '                        {',
                    '                            throw new ArgumentsRequired ((this.id + " fetchPaginatedCallCursor() requires a timeframe argument")) ;',
                    '                        }',
                    '                        response = await tfEp((string)symbol, timeframe, since, maxEntriesPerRequestOption, paramsOmitted);',
                    '                    } else',
                    '                    {',
                    '                        response = await tfEp(null, (string)symbol, since, maxEntriesPerRequestOption, paramsOmitted);',
                    '                    }',
                    '                } else if (symPagedEp != null)',
                    '                {',
                    '                    response = await symPagedEp((IList<object>)symbol, since, maxEntriesPerRequestOption, paramsOmitted);',
                    '                } else',
                    '                {',
                    '                    response = await pagedEp((string)symbol, since, maxEntriesPerRequestOption, paramsOmitted);',
                    '                }',
                ].join ('\n')
            )
            .replace ('public async virtual Task<IList<object>> fetchPaginatedCallIncremental(string method, ', 'public async virtual Task<IList<object>> fetchPaginatedCallIncremental<T>(string method, PagedEndpoint<T> methodEndpoint, ')
            .replace ('object response = await ((Task<object>)callDynamically(this, method, new object[] { symbol, since, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest }));', 'List<T> typedResponse = await methodEndpoint(symbol, since, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest);\n                object response = FromTyped(typedResponse);')
            .replace (/(List<T> typedResponse = [^\n]*\n[^\n]*\n(?:[ \t]*errors = 0;\n)?[ \t]*int responseLength = )getArrayLength\((?:response|forwardResponse)\);/g, '$1(typedResponse?.Count ?? 0);')
            .replace ('throw new NullResponse ((this.id + " fetchPaginatedCallCursor() returned empty response")) ;\n                }\n                int responseLength = getArrayLength(response);', 'throw new NullResponse ((this.id + " fetchPaginatedCallCursor() returned empty response")) ;\n                }\n                int responseLength = (response?.Count ?? 0);');
        return content;
    }
    content = content.replace ('public async override Task<object> safeDeterministicCall(object method, ', 'public async override Task<List<T>> safeDeterministicCall<T>(object method, PagedEndpoint<T>? methodEndpoint, TimeframeEndpoint<T>? methodTimeframeEndpoint, ');
    content = content.replace (/this\.fetchWebEndpoint\("(\w+)",\s*"(\w+)"/g, 'this.fetchWebEndpoint("$1", this.$2');
    content = content.replace (/this\.fetchPaginatedCall(Dynamic|Incremental|Deterministic)\("(\w+)",/g, (_, kind, m) => 'this.fetchPaginatedCall' + kind + '("' + m + '", this.' + m[0].toUpperCase () + m.slice (1) + ',');
    content = content.replace (/this\.fetchPaginatedCallCursor\("(\w+)",/g, (_, m) => (m === 'fetchPositionsHistory' ? 'this.fetchPaginatedCallCursorSymbols("fetchPositionsHistory", this.FetchPositionsHistory,' : 'this.fetchPaginatedCallCursor("' + m + '", this.' + (m === 'getLeverageTiersPaginated' ? m : m[0].toUpperCase () + m.slice (1)) + ','));
    return content;
}
var csharpTypedRowFieldNames: string[] | undefined;
function csharpTypedRowCaches (content: string): string {
    if (csharpTypedRowFieldNames === undefined) {
        let declared = '';
        try { declared = fs.readFileSync (join (CSHARP_RUNTIME_BASE_DIR, 'Exchange.Options.cs'), 'utf8'); } catch (e) { declared = ''; }
        csharpTypedRowFieldNames = [ ...declared.matchAll (/^[ ]*public IDictionary<string, IDictionary<string, object>> ([A-Za-z_]\w*)$/gm) ].map ((m) => m[1]);
    }
    for (const name of csharpTypedRowFieldNames) {
        if (!content.includes ('this.' + name)) continue;
        const f = 'this\\.' + name;
        const row = new RegExp ('\\(\\(IDictionary<string,object>\\)(\\(' + f + ' != null && ([A-Za-z_]\\w*) != null && ' + f + '\\.ContainsKey\\(\\2\\) \\? ' + f + '\\[(?:\\(string\\))?\\2\\] : null\\))\\)', 'g');
        content = content.replace (row, '$1').replace (new RegExp ('^([ ]*' + f + ' = this\\.createSafeDictionary)\\(', 'gm'), '$1<IDictionary<string, object>>(');
        content = csharpTypedRowNestedReads (content, name);
    }
    return content;
}
function csharpTypedRowNestedReads (content: string, name: string): string {
    const f = 'this\\.' + name;
    const call = new RegExp ('(?<![\\w.])(getValue|inOp)\\(\\(' + f + ' != null && ([A-Za-z_]\\w*) != null && ' + f + '\\.ContainsKey\\(\\2\\) \\? ' + f + '\\[(?:\\(string\\))?\\2\\] : null\\), ("[^"\\\\]*"|[A-Za-z_]\\w*)\\)', 'g');
    let n = (content.match (new RegExp ('\\bout var ' + name + 'Row\\d+', 'g')) ?? []).length; // out-var names stay unique in the file
    return csharpLinePass (content, false, (region, original) => {
        if (!call.test (original)) return undefined;
        call.lastIndex = 0;
        let changed = false;
        const out = original.replace (call, (whole, helper, symbol, key) => {
            const literal = key.startsWith ('"');
            const types = literal ? [] : [ ...csharpTypedBindings (region, key) ];
            if (!literal && ((types.length === 0) || !types.every ((t) => (t === 'string') || (t === 'string?')) || csharpRebinds (region, key))) return whole;
            n++;
            changed = true;
            const head = `${'this.' + name} != null && ${symbol} != null && ${'this.' + name}.TryGetValue(${symbol}, out var ${name}Row${n}) && ${name}Row${n} != null${literal ? '' : ' && ' + key + ' != null'} && `;
            return (helper === 'inOp') ? `(${head}${name}Row${n}.ContainsKey(${key}))` : `(${head}${name}Row${n}.TryGetValue(${key}, out var ${name}Value${n}) ? ${name}Value${n} : null)`;
        });
        return changed ? out : undefined;
    });
}
function csharpDeclaredIntMinMaxTruth (content: string): string { if (!/(?<![\w.])(?:mathMin|mathMax|isTrue)\(/.test (content)) { return content; } return csharpLinePass (content, false, declaredIntMinMaxTruthLine); }
function methodNameType (region: CsharpRegion, name: string, line: number): string | undefined {
    if (!/^[A-Za-z_]\w*$/.test (name)) return undefined;
    const t = csharpHelperReceiverType (region, name, line, region.params);
    if (t === undefined) return undefined;
    const sink = new RegExp ('\\b(?:ref|out)[ ]+' + name + '\\b');
    for (let k = region.start + 1; k < region.end; k++) { if (sink.test (region.lines[k])) return undefined; }
    return t.type.replace (/^long(\??)$/, 'Int64$1');
}
function marketBoolRead (region: CsharpRegion, arg: string, line: number): string | undefined {
    const m = NATIVE_MARKET_KEY_READ_RE.exec (arg);
    if ((m === null) || ((m[1] !== undefined) && (m[1] !== m[2])) || !MARKET_ROW_BOOL_KEYS.includes (m[3])) return undefined;
    const name = m[2];
    if (region.params[name] !== undefined) return undefined;
    const all = region.declarations.filter ((d) => d.name === name);
    if ((all.length !== 1) || (all[0].line >= line) || !/^I?Dictionary<string, object>\??$/.test (all[0].type) || !NATIVE_MARKET_ROW_CALL_RE.test (all[0].value)) return undefined;
    const write = new RegExp ('(?:\\b' + name + '[ ]*=[^=>]|\\b' + name + '\\[[^\\]]*\\][ ]*=[^=]|\\b(?:ref|out)[ ]+' + name + '\\b)');
    for (let k = region.start + 1; k < region.end; k++) { if ((k !== all[0].line) && write.test (region.lines[k])) return undefined; }
    return `((${arg} as bool?) == true)`;
}
function declaredIntMinMaxTruthLine (region: CsharpRegion, original: string, masked: string, line: number): string | undefined {
    const edits = [];
    const call = /(?<![\w.])(mathMin|mathMax|isTrue)\(/g;
    let m;
    while ((m = call.exec (masked)) !== null) {
        const open = m.index + m[0].length - 1;
        const close = csharpHelperCallEnd (masked, open);
        if (close === undefined) continue;
        if (m[1] === 'isTrue') {
            const read = marketBoolRead (region, original.substring (open + 1, close).trim (), line);
            if (read !== undefined) { edits.push ({ start: m.index, end: close + 1, text: read }); continue; }
            const inner = /^\(([A-Za-z_]\w*)\)$/.exec (masked.substring (open + 1, close).trim ());
            const type = (inner === null) ? undefined : methodNameType (region, inner[1], line);
            if (type === 'bool') edits.push ({ start: m.index, end: close + 1, text: inner[1] });
            if (type === 'bool?') edits.push ({ start: m.index, end: close + 1, text: `(${inner[1]} == true)` });
            continue;
        }
        const comma = csharpHelperTopLevelComma (masked, open, close);
        if ((comma === undefined) || (csharpHelperTopLevelComma (masked, comma, close) !== undefined)) continue;
        if (/^[ ]*[.\[]/.test (masked.substring (close + 1))) continue;
        const a = masked.substring (open + 1, comma).trim ();
        const b = masked.substring (comma + 1, close).trim ();
        const text = declaredIntMinMax (region, original, masked, line, m[1] === 'mathMin' ? 'Min' : 'Max', a, b);
        if (text !== undefined) edits.push ({ start: m.index, end: close + 1, text });
    }
    return (edits.length === 0) ? undefined : applyRegionEdits (original, edits);
}
function declaredIntMinMax (region: CsharpRegion, original: string, masked: string, line: number, name: string, a: string, b: string): string | undefined {
    const literal = (x) => /^[0-9]{1,9}$/.test (x);
    const ta = literal (a) ? 'int' : methodNameType (region, a, line);
    const tb = literal (b) ? 'int' : methodNameType (region, b, line);
    if ((ta === undefined) || (tb === undefined)) return undefined;
    const guarded = (x) => {
        const prev = (region.lines[line - 2] ?? '').trim ();
        if ((region.lines[line - 1] ?? '').trim () !== '{') return false;
        return (prev === `if ((${x} != null))`) || (prev === `if (${x} != null)`)
            || (prev.startsWith ('if (') && !prev.includes ('||') && (prev.includes (`(${x} != null)`) || prev.includes (`!(${x} == null)`)));
    };
    const wide = (t, x) => (t === 'Int64') || ((t === 'Int64?') && guarded (x));
    if (wide (ta, a) && wide (tb, b)) { return `Math.${name}(${(ta === 'Int64?') ? a + '.Value' : a}, ${(tb === 'Int64?') ? b + '.Value' : b})`; }
    const field = /^[ ]*(?:[A-Za-z_]\w*\["[^"]*"\][ ]*=[ ]*(?:mathMin|mathMax)\([^;]*\);|\{[ ]*"[^"]*",[ ]*(?:mathMin|mathMax)\([^;]*\)[ ]*\},?)[ ]*$/.test (masked);
    if (!field) return undefined;
    if ((ta === 'Int64?') && (tb === 'int') && guarded (a)) return `Math.${name}(${a}.Value, ${b})`;
    return undefined;
}
function snippetChecker (problems: string[], label: string, run: (body: string) => string, again?: (out: string) => string, tail?: number) {
    return (name: string, body: string, expected: string, forbidden?: string) => {
        const out = run (body);
        if (!out.includes (expected) || ((forbidden !== undefined) && out.includes (forbidden)) || ((again !== undefined) && (again (out) !== out))) problems.push (`${label}: ${name}\n${(tail === undefined) ? out : out.slice (-tail)}`);
    };
}
function selfTestSink (problems: string[], label: string) {
    return {
        assert: { ok: (cond: any, msg?: string) => { if (!cond) { problems.push (`${label}: ${String (msg).slice (0, 300)}`); } } },
        console: { log: (...a: any[]) => { const s = a.join (' '); if (s.startsWith ('FAIL')) { problems.push (`${label}: ${s.slice (0, 300)}`); } } },
    };
}
function selfTestTranspiler (): any {
    const transpiler = new Transpiler ({ verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } } as any);
    setupCsharpPrinter (transpiler);
    return transpiler;
}
export function csharpNativeEmissionSelfTest (): string[] {
    const problems: string[] = [];
    const counted = (label: string, run: (body: string) => string, rows: string[][]) => {
        const failed = rows.filter (([ name, body, expected, forbidden ]) => { const out = run (body); return !out.includes (expected) || ((forbidden !== undefined) && out.includes (forbidden)); });
        problems.push (...failed.map (([ name ]) => `${label}: ${('FAIL ' + name).slice (0, 300)}`));
        if (failed.length) { problems.push (`${label}: ${failed.length} case(s) failed`); }
    };
    const omitHost = 'omit (o, k) { return o; }\n extend (a, b) { return a; }\n safeString (o, k, d = undefined): string { return d; }\n';
    const cacheBody = 'handleOrder (client, message, isTrigger) { if (this.orders === undefined) { this.orders = new ArrayCacheBySymbolById (10); this.triggerOrders = new ArrayCacheBySymbolById (10); } const stored = isTrigger ? this.triggerOrders : this.orders; stored.append (message); client.resolve (stored, \'x\'); }';
    const rowHost = 'safeMarket (id, m = undefined, d = undefined, t = undefined): MarketInterface { return m; }\n safeBool (o, k, d = undefined): boolean { return d; }\n';
    const nativeAdd = selfTestTranspiler ();
    counted ('csharp native emission self test native add', (body) => nativeAdd.transpileCSharp ('type Int = number; class Test {\n safeInteger (o, k, d = undefined): Int { return d; }\n seconds (): Int { return 1; }\n' + body + '\n}').content, [
        [ 'int local + int literal -> Int64 operator', 'f (xs) { for (let i = 0; i < xs.length; i++) { const v = [ i + 1 ]; xs.push (v); } }', '(i + 1L)', 'add(i, 1)' ],
        [ 'Int64? non-null default + Int64?(guarded)', 'f (o) { const a = this.safeInteger (o, "a", 5); const b = this.safeInteger (o, "b"); if (b !== undefined) { return a + b; } return 0; }', '(a + b)', 'add(a, b)' ],
        [ 'Int64? unguarded keeps helper', 'f (o) { const a = this.safeInteger (o, "a", 5); const b = this.safeInteger (o, "b"); return a + b; }', 'add(a, b)' ],
        [ 'seconds() + safeInteger with default', 'f (o) { return this.seconds () + this.safeInteger (o, "x", 60); }', '(this.seconds() + this.safeInteger(o, "x", 60))' ],
        [ 'Int64? guarded + double keeps helper', 'f (o) { const b = this.safeInteger (o, "b"); const d = 1.5; if (b !== undefined) { return b + d; } return 0; }', 'add(b, d)' ],
        [ 'Int64? rebound keeps helper',
            'f (o) { const a = this.safeInteger (o, "a", 5); let b = this.safeInteger (o, "b"); if (b !== undefined) { b = this.safeInteger (o, "c"); return a + b; } return 0; }', 'add(a, b)' ],
        [ 'int + guarded Int64? right', 'f (o, xs) { const b = this.safeInteger (o, "b"); if (b === undefined) { return 0; } return xs.length + b; }', '(getArrayLength(xs) + b)', 'add(' ],
        [ 'int + int local keeps helper', 'f (xs) { for (let i = 0; i < xs.length; i++) { const j = xs.length; xs.push (i + j); } }', 'add(i, j)' ],
        [ 'counter += 1 with compare + equality',
            'f (o) { let retry = 0; const m = this.safeInteger (o, "m", 10); while (retry < m) { retry += 1; if (retry === m) { return 1; } } return 0; }', 'Int64 retry = 0;', 'object retry' ],
        [ 'counter n = n + 1 read by numberToString',
            'numberToString (x): string { return x; }\n f (o) { let calls = 0; while (calls < 3) { calls = calls + 1; const s = "c" + this.numberToString (calls); } }', 'Int64 calls = 0;' ],
        [ 'counter returned keeps object', 'f (o) { let n = 0; n += 1; return n; }', 'object n = 0;' ],
        [ 'counter vs double literal keeps object', 'f (o) { let n = 0; n += 1; return n === 1.5; }', 'object n = 0;' ],
        [ 'counter -= keeps object', 'f (o) { let n = 0; n += 1; n -= 1; return n > 0; }', 'object n = 0;' ],
        [ 'counter rebound from safeInteger keeps object', 'f (o) { let n = 0; n += 1; n = this.safeInteger (o, "x"); return n > 0; }', 'object n = 0;' ],
        [ 'counter += double keeps object', 'f (o) { let n = 0; n += 1.5; return n > 0; }', 'object n = 0;' ],
        [ '77c2 c ? this.omit (params, k) : params -> IDictionary',
            omitHost + ' fetchLedger (code: string = undefined, params = {}) { const u = this.safeString (params, "until"); const p = (u !== undefined) ? this.omit (params, [ "until" ]) : params; return this.extend ({}, p); }',
            'IDictionary<string, object> p = ((IDictionary<string, object>)(((u != null)) ? this.omit(parameters, new List<object>() {"until"}) : parameters));' ],
        [ '77c2 omit ternary on a written params keeps object',
            omitHost + ' fetchLedger (code: string = undefined, params = {}) { params = this.extend (params, {}); const p = (code !== undefined) ? this.omit (params, "x") : params; return p; }',
            'object p = ' ],
        [ '77c2 omit ternary over another local keeps object',
            omitHost + ' fetchLedger (code: string = undefined, params = {}) { const q = this.extend (params, {}); const p = (code !== undefined) ? this.omit (params, "x") : q; return p; }',
            'Dictionary<string, object> q = this.extend(parameters, ' ],
        [ '77c2 omit ternary over an untyped local keeps object (stack-77c)',
            omitHost + ' fetchLedger (code: string = undefined, params = {}) { const q = code; const p = (code !== undefined) ? this.omit (params, "x") : q; return p; }',
            'object p = ' ],
        [ '77c2 c ? "lit" : <string parameter> -> string?',
            'async fetchTicker (symbol: string, params = {}) { const s = (symbol === undefined) ? "BTC/USDT" : symbol; return s; }',
            'string s = ((symbol == null)) ? "BTC/USDT" : symbol;', 'object s = ' ],
        [ '77c2 c ? this.omit (<Dictionary local>, k) : <same local> -> Dictionary',
            omitHost + ' f (o) { const d = this.extend (o, {}); const p = (o !== undefined) ? this.omit (d, "x") : d; return p; }',
            'Dictionary<string, object> p = ((o != null)) ? this.omit(d, "x") : d;' ],
        [ '77c2 c ? "lit" : <untyped parameter> keeps object', 'f (x) { const s = (x === undefined) ? "BTC/USDT" : x; return s; }', 'object s = ' ],
        [ '84c2 c ? this.triggerOrders : this.orders -> ArrayCache with a native append',
            cacheBody, 'ccxt.pro.ArrayCache stored = ((ccxt.pro.ArrayCache)(isTrue(isTrigger) ? this.triggerOrders : this.orders));', 'object stored = ' ],
        [ '84c2 triggerOrders written with a non-cache value keeps object', cacheBody.replace ('client.resolve', 'this.triggerOrders = message; client.resolve'), 'object stored = ' ],
        [ '84c2 null-guard concat over a string-or-null local -> string?',
            'f (o, d: string) { let m = undefined; if (o) { m = \'x\'; } const md = m + d; return md; }',
            'string? md = (m == null ? null : m + (string)(object)(d));', 'object md = ' ],
        [ '84c2 c ? <int literal> : <native Int64 Math.Min> -> Int64 with no cast',
            'async fetchOHLCV (symbol: string, timeframe = \'1m\', since: Int = undefined, limit: Int = undefined, params = {}) { const request = {}; const n = (limit === undefined) ? 100 : Math.min (limit, 1000); request[\'limit\'] = n; const d = n * 60; return d; }',
            'Int64 n = ((limit == null)) ? 100 : Math.Min(limit.Value, 1000);', 'object n = ' ],
        [ '84c2 c ? <int literal> : <mathMin helper> keeps object',
            'f (limit: Int = undefined) { const n = (limit === undefined) ? 100 : Math.min (limit, 1000); return n; }',
            'object n = ((limit == null)) ? 100 : mathMin(limit, 1000);' ],
        [ 'native Int64 Math.Min initializer -> Int64 local',
            'async fetchOHLCV (symbol: string, timeframe = \'1m\', since: Int = undefined, limit: Int = undefined, params = {}) { if (limit !== undefined) { const n = Math.min (limit, 1000); const d = n * 60; return d; } return 0; }',
            'Int64 n = Math.Min(limit.Value, 1000);', 'object n = ' ],
        [ 'mathMin helper initializer keeps object', 'f (limit: Int = undefined) { const n = Math.min (limit, 1000); return n; }', 'object n = mathMin(limit, 1000);' ],
        [ '84c2 c ? market[quote] : market[base] read as a key -> string?',
            rowHost + ' f (marketId, balances: Dict) { const market = this.safeMarket (marketId, undefined, undefined, \'contract\'); const code = (this.safeBool (market, \'linear\', false)) ? market[\'quote\'] : market[\'base\']; if (code in balances) { return balances[code]; } return code; }',
            'string? code = ((string)((this.safeBool(market, "linear", false) == true) ? ', 'object code = ' ],
        [ '84c2 c ? market[quote] : market[base] never a key keeps object',
            rowHost + ' f (marketId) { const market = this.safeMarket (marketId, undefined, undefined, \'contract\'); const code = (this.safeBool (market, \'linear\', false)) ? market[\'quote\'] : market[\'base\']; return { \'code\': code }; }',
            'object code = ' ],
        [ '87c2 literal-key read pushed in its block -> IList with a native Add',
            'f (eventGroup: Dict, m) { const groupMarkets = eventGroup[\'markets\']; groupMarkets.push (m); eventGroup[\'markets\'] = groupMarkets; }',
            'groupMarkets.Add(m);', 'object groupMarkets = ' ],
        [ '87c2 literal-key read pushed only inside a branch keeps object',
            'f (eventGroup: Dict, m) { const groupMarkets = eventGroup[\'markets\']; if (m) { groupMarkets.push (m); } return groupMarkets; }',
            'object groupMarkets = ' ],
        [ '90c2 c ? <object param> : <object param> keeps object', 'f (xs, zs, m) { const ys = (m === undefined) ? zs : xs; return ys.length; }', 'object ys = ' ],
        [ '90c2 read of a local string-literal map used as a key -> string?',
            'f (has: Dict, k) { const fb: Dict = { \'a\': \'b\' }; const s = fb[k]; if (s in has) { has[k] = has[s]; } }',
            'string? s = ((string)(', 'object s = ' ],
        [ '90c2 read of a local string-literal map never used as a key keeps object', 'f (k) { const fb: Dict = { \'a\': \'b\' }; const s = fb[k]; return s; }', 'object s = ' ],
        [ '90c2 read of a local list-literal map with write-back -> List with a native element write',
            'safeValue (o, k) { return o; }\n f (n: number, p: number) { const cs = {}; const k = n.toString (); if (!(k in cs)) { cs[k] = [ p, p ]; } else { const c = cs[k]; c[1] = p; cs[k] = c; } return this.safeValue (cs, k); }',
            'c[Convert.ToInt32(1)] = p;', 'object c = ' ],
        [ 'c ? dict[code] : undefined handed to a string parameter -> string? with no call-site cast',
            'filterByCurrencySinceLimit (a, code: Str = undefined, s = undefined, l = undefined) { return a; }\n f (rows, m) { const c = { \'code\': \'BTC\' }; const code = (m !== undefined) ? c[\'code\'] : undefined; return this.filterByCurrencySinceLimit (rows, code, 1, 2); }',
            'string? code = ((string)(', 'object code = ((' ],
        [ 'c ? dict[code] : undefined never handed to a string parameter keeps object',
            'f (rows, m) { const c = { \'code\': \'BTC\' }; const code = (m !== undefined) ? c[\'code\'] : undefined; return { \'code\': code }; }',
            'object code = ' ],
        [ 'p.endsWith (x) ? p.slice (..) : p read by a string method -> string?', 'f (p) { const u = p.endsWith (\'utc\') ? p.slice (0, -3) : p; return u.toLowerCase (); }', 'string? u = ((string)(', 'object u = ' ],
        [ 'p.endsWith (x) ? p.slice (..) : p never read by a string method keeps object', 'f (p) { const u = p.endsWith (\'utc\') ? p.slice (0, -3) : p; return { \'u\': u }; }', 'object u = ' ],
        [ 'c ? lit : <unwritten Str param> compared to literals -> string? with native ==',
            'f (type: Str, postOnly) { let t: Str = postOnly ? \'post_only\' : type; if (postOnly) { t = \'ioc\'; } if (t === \'limit\' || t === \'ioc\') { return 1; } return 0; }',
            'string? t = ((string)(', 'object t = ' ],
        [ 'dict[lit] read as a string receiver outside a venue source keeps object', 'f (d: Dict, k): string { const u = d[\'stock\']; if (k) { return u.replace (\'/ws\', \'/stream\'); } return u; }', 'object u = ' ],
        [ 'dict[lit] read also stored in a map keeps object', 'f (d: Dict, k) { const u = d[\'stock\']; const r = u.replace (\'/ws\', \'/stream\'); return { \'u\': u, \'r\': r }; }', 'object u = ' ],
        [ 'c ? lit : <written Str param> keeps object', 'f (type: Str, postOnly) { type = \'x\'; let t: Str = postOnly ? \'post_only\' : type; if (t === \'limit\') { return 1; } return 0; }', 'object t = ' ],
        [ 'c ? lit : <string? local> read only as a + left -> string? with no object box at the read',
            'safeString (o, k, d = undefined) { return d; }\n f (c, o) { const s = this.safeString (o, \'k\'); const m = c ? \'/a\' : s; const t = m + \':\' + o; return t; }',
            'string? m = isTrue(c) ? ', 'object m = ' ],
        [ 'c ? lit : <string? local> also stored in a map keeps object',
            'safeString (o, k, d = undefined) { return d; }\n f (c, o) { const s = this.safeString (o, \'k\'); const m = c ? \'/a\' : s; const t = m + \':\' + o; return { \'m\': m, \'t\': t }; }',
            'object m = ' ],
        [ 'the guarded concat over that local needs no declaration cast',
            'safeString (o, k, d = undefined) { return d; }\n f (c, o) { const s = this.safeString (o, \'k\'); const m = c ? \'/a\' : s; const t = m + \':\' + o; return t; }',
            'string? t = (m == null ? null : ', 'string? t = ((string)(' ],
    ]);
    counted ('arithmetic twins', (body) => csharpNativeArithmetic (body.startsWith ('namespace Tests;') ? body : 'namespace ccxt;\npublic partial class t : Exchange\n{\n    public virtual object f(object since, Int64? limit = null)\n    {\n' + body + '\n    }\n}\n'), [
        [ 'int * Int64? -> lifted *', '        int duration = this.parseTimeframe(tf);\n        Int64? n = limit;\n        return subtract(since, multiply(duration, n));', 'subtract(since, (duration * n))' ],
        [ 'Int64? * int literal', '        Int64? n = limit;\n        object p = multiply(n, 2);', 'object p = (n * 2);' ],
        [ 'nested twin result * literal', '        int duration = 60;\n        int maxLimit = 300;\n        Int64 d = multiply(multiply(duration, maxLimit), 1000);', 'Int64 d = (multiply(duration, maxLimit) * 1000);' ],
        [ 'int * int stays (Int32 overflow vs Int64 twin)', '        int a = 60;\n        int b = 300;\n        object d = multiply(a, b);', 'multiply(a, b)' ],
        [ 'int * int literal widens', '        int a = 60;\n        object d = multiply(a, 1000);', 'object d = (a * 1000L);' ],
        [ 'object operand stays', '        object a = 60;\n        Int64 b = 3;\n        object d = multiply(a, b);', 'multiply(a, b)' ],
        [ 'Int64? subtract stays (helper NRE on null)', '        Int64? a = limit;\n        object d = subtract(a, 1);', 'subtract(a, 1)' ],
        [ 'Int64 - int', '        Int64 now = this.milliseconds();\n        int d = 5;\n        object x = subtract(now, d);', 'object x = (now - d);' ],
        [ 'double multiply stays (Int64 re-box)', '        double a = 1.5;\n        double b = 2.0;\n        object x = multiply(a, b);', 'multiply(a, b)' ],
        [ 'Int64 / Int64 -> double division', '        Int64 a = 5;\n        Int64 b = 2;\n        object x = divide(a, b);', 'object x = ((double)a / b);' ],
        [ 'Int64? / int -> lifted double division', '        Int64? a = limit;\n        object x = divide(a, 1000);', 'object x = ((double?)a / 1000);' ],
        [ 'double? / Int64 -> lifted double division', '        double? a = null;\n        Int64 b = 2;\n        object x = divide(a, b);', 'object x = (a / b);' ],
        [ 'lambda-bound name stays', '        Int64 a = 5;\n        Func<object, object> g = (a) => multiply(a, 2);', 'multiply(a, 2)' ],
        [ 'string literal argument untouched', '        Int64 a = 5;\n        object x = add(multiply(a, 2), \"s, t\");', 'add((a * 2), \"s, t\")' ],
        [ 'bare operator operand is wrapped', '        Int64 a = 5;\n        int b = 2;\n        object x = divide(a - b, 1000);', 'object x = ((double)(a - b) / 1000);' ],
        [ 'test tier untouched', '', 'public virtual object f' ],
        [ 'tests namespace', 'namespace Tests;\npublic partial class t\n{\n    public void f()\n    {\n        Int64 a = 1;\n        object x = multiply(a, 2);\n    }\n}\n', 'multiply(a, 2)' ],
    ]);
    const hasOrKeeps = (label: string, signature: string, stays: (out: string) => boolean, rows: [string, string | undefined, string?][], tests = false) => {
        const { assert } = selfTestSink (problems, label);
        const wrap = (body: string, extra?: string) => [ 'namespace ccxt;', 'public partial class test : Exchange', '{', '    public virtual object ' + signature, '    {',
            ...body.split ('\n').map ((l) => '        ' + l), '    }', ...((extra === undefined) ? [] : [ extra ]), '}' ].join ('\n');
        for (const [ body, expected, extra ] of rows) {
            const out = nativeDeclaredHelperCalls (wrap (body, extra ?? (tests ? '' : undefined)));
            if (expected !== undefined) assert.ok (out.includes (expected), `expected ${expected}\n${out}`); else assert.ok (stays (out), `expected the helper to stay\n${out}`);
        }
        if (tests) {
            const out = nativeDeclaredHelperCalls (wrap ('if (isEqual(this.safeValue(response, "a"), null)) { }', '').replace ('namespace ccxt;', 'namespace Tests;'));
            assert.ok (out.includes ('isEqual('), out);
        }
    };
    hasOrKeeps ('csharp native emission self test native equality', 'parseX(IDictionary<string, object> market, object response, List<object> rows)',
        (out) => out.includes ('isEqual(') || out.includes ('(((object)(') || out.includes ('static (c34x, c34y) =>'), [ // exact inline forms
        [ 'if (isEqual(getValue(response, "a"), null)) { }', '((getValue(response, "a") == null))' ],
        [ 'if (!isEqual(getValue(response, "a"), null)) { }', '(!(getValue(response, "a") == null))' ],
        [ 'if (isEqual(getValue(response, "spot"), true)) { }', '((getValue(response, "spot") is true))' ],
        [ 'if (isEqual(getValue(response, "kind"), "lit")) { }', '((getValue(response, "kind") is "lit"))' ],
        [ 'if (isEqual("lit", getValue(response, "kind"))) { }', '((getValue(response, "kind") is "lit"))' ],
        [ 'if (isEqual(this.safeValue(response, "fees"), null)) { }', '((this.safeValue(response, "fees") == null))' ],
        [ 'if (isEqual(this.safeBool(response, "x"), true)) { }', '((this.safeBool(response, "x") == true))' ],
        [ 'if (isEqual(this.safeString(response, "x"), "lit")) { }', '((this.safeString(response, "x") == "lit"))' ],
        [ 'if (isEqual(this.safeNumber(response, "x"), null)) { }', '((this.safeNumber(response, "x") == null))' ],
        [ 'if (isEqual((market != null && market.ContainsKey("linear") ? market["linear"] : null), true)) { }', '(((market != null && market.ContainsKey("linear") ? market["linear"] : null) is true))' ],
        [ 'if (isEqual((rows != null && 1 < rows.Count ? rows[1] : null), "")) { }', '(((rows != null && 1 < rows.Count ? rows[1] : null) is ""))' ],
        [ 'if (isEqual(this.apiKey, "")) { }', '((this.apiKey == ""))' ],
        [ 'if (isEqual(this.handleErrorMessage(null, response), true)) { }', '((this.handleErrorMessage(null, response) == true))',
            '    public virtual bool? handleErrorMessage(WebSocketClient client, object message) { return null; }' ],
        [ 'if (isEqual(getValue(response, "a"), "1")) { }', undefined ],
        [ 'if (isEqual(getValue(response, "a"), "NaN")) { }', undefined ],
        [ 'if (isEqual(getValue(response, "a"), 0)) { }', undefined ],
        [ 'if (isEqual(this.safeValue(response, "a"), "1.0")) { }', undefined ],
        [ 'if (isEqual(this.safeInteger(response, "a"), 1)) { }', undefined ],
        [ 'if (isEqual(this.rateLimit, -1)) { }', undefined ],
        [ 'if (isEqual(this.unknownThing(response), null)) { }', undefined ],
        [ 'if (isEqual(this.safeBool(response, "x"), "lit")) { }', undefined ],
        [ 'if (isEqual(this.apiKey, "")) { }', undefined, '    public string apiKey = "";' ],
        [ 'if (isEqual(this.handleErrorMessage(null, response), true)) { }', undefined,
            '    public virtual bool? handleErrorMessage(WebSocketClient client, object message) { return null; }\n    public virtual object handleErrorMessage(object message) { return null; }' ],
        [ 'if (isEqual((other != null && other.ContainsKey("k") ? other["k"] : null), true)) { }', undefined ],
        [ 'if (isEqual(getValue(response, "a"), getValue(response, "b"))) { }', undefined ],
    ], true);
    hasOrKeeps ('nullable comparisons', 'fetchX(Int64? since = null, Int64? limit = null, object parameters = null)', (out) => /is(Less|Greater)Than|c32Gt\(/.test (out), [
        [ 'if (isLessThan(limit, 26)) { }', '((limit == null || limit < 26))' ],
        [ 'Int64 allowed = 5;\nif (isLessThan(since, allowed)) { }', '((since == null || since < allowed))' ],
        [ 'Int64? a = this.safeInteger(parameters, "a");\nInt64? b = this.safeInteger(parameters, "b");\nif (isGreaterThanOrEqual(a, b)) { }', '((b == null || a >= b))' ],
        [ 'Int64? a = this.safeInteger(parameters, "a");\nInt64? b = this.safeInteger(parameters, "b");\nif (isLessThan(a, b)) { }', '((b != null && (a == null || a < b)))' ],
        [ 'Int64? a = this.safeInteger(parameters, "a");\nInt64? b = this.safeInteger(parameters, "b");\nif (isGreaterThan(a, b)) { }', '((a != null && (b == null || a > b)))' ],
        [ 'if (isLessThanOrEqual(limit, 100)) { }', '((limit == null || limit <= 100))' ],
        [ 'if (isGreaterThan(100, limit)) { }', '((limit == null || 100 > limit))' ],
        [ 'if (isGreaterThanOrEqual(5, limit)) { }', '((limit == null || 5 >= limit))' ],
        [ 'if (isLessThan(5, limit)) { }', '((5 < limit))' ],
        [ 'double? x = this.safeNumber(parameters, "x");\nif (isLessThan(x, 0)) { }', '((!(x >= 0)))' ],
        [ 'double? x = this.safeNumber(parameters, "x");\nif (isLessThanOrEqual(x, 0)) { }', '((!(x > 0)))' ],
        [ 'double? x = this.safeNumber(parameters, "x");\nif (isLessThanOrEqual(x, 0.5)) { }', undefined ],
        [ 'object x = this.safeValue(parameters, "x");\nif (isLessThan(x, limit)) { }', undefined ],
        [ 'if (isLessThan(this.safeInteger(parameters, \"a\"), limit)) { }', undefined ],
        [ 'if (isLessThan(limit, 1.5)) { }', undefined ],
        [ 'if (true)\n{\n    Int64? x = 1;\n}\nelse\n{\n    object x = 2;\n    if (isLessThan(x, 3)) { }\n}', undefined ],
        [ 'uint big = 4000000000;\nif (isLessThan(limit, big)) { }', undefined ],
    ]);
    const exchangeWrap = (signature: string) => (body: string) => 'namespace ccxt;\npublic partial class t : Exchange\n{\n    public virtual object f(' + signature + ')\n    {\n' + body + '\n    }\n}\n';
    const transpiled = (prefix: string) => { const transpiler = selfTestTranspiler (); return (body: string) => transpiler.transpileCSharp (prefix + body + '\n}').content; };
    const groups: [string, () => (body: string) => string, number | undefined, [string, string, string, string?][]][] = [
        [ 'omit-rewritten safeDict local', () => transpiled ('type Dict = any; class Test {\n safeDict (o, k, d = undefined): Dict { return d; }\n omit (o, ...k): any { return o; }\n safeString (o, k): string { return k; }\n'), 600, [
            [ 'omit(self, keys) keeps IDictionary',
                'f (raw) { let p = this.safeDict (raw, "params", {}); p["s"] = 1; p = this.omit (p, [ "a" ]); return this.safeString (p, "b"); }',
                'IDictionary<string, object> p = this.safeDict(', 'object p = ' ],
            [ 'omit(self, key) in a branch keeps IDictionary', 'f (raw, h) { let p = this.safeDict (raw, "k", {}); if (h) { p = this.omit (p, h); } return p; }', 'IDictionary<string, object> p = this.safeDict(' ],
            [ '3-argument omit stays object', 'f (raw, h) { let p = this.safeDict (raw, "k", {}); p = this.omit (p, h, "x"); return p; }', 'object p = this.safeDict(' ],
            [ 'omit of another receiver stays object', 'f (raw, o) { let p = this.safeDict (raw, "k", {}); p = this.omit (o, "x"); return p; }', 'object p = this.safeDict(' ],
            [ 'null write after omit: a reference local holds null',
                'f (raw) { let p = this.safeDict (raw, "k", {}); p = this.omit (p, "x"); p = undefined; return p; }', 'IDictionary<string, object> p = this.safeDict(' ],
            [ 'list write stays object', 'f (raw, xs) { let p = this.safeDict (raw, "k", {}); p = this.omit (p, "x"); p = [ xs ]; return p; }', 'object p = this.safeDict(' ],
        ] ],
        [ 'omit(params) local', () => transpiled ('type Dict = any; class Test {\n omit (o, ...k): any { return o; }\n safeString (o, k): string { return k; }\n'), 600, [
            [ 'omit(params, key) -> IDictionary',
                'fetchX (symbol: string, params: Dict = {}) { const query = this.omit (params, \'a\'); return this.safeString (query, \'b\'); }',
                'IDictionary<string, object> query = ((IDictionary<string, object>)this.omit(parameters, "a"));' ],
            [ 'omit(params, list) -> IDictionary',
                'fetchX (params: Dict = {}) { const query = this.omit (params, [ \'a\', \'b\' ]); return query; }',
                'IDictionary<string, object> query = ((IDictionary<string, object>)this.omit(parameters, new List<object>()' ],
            [ 'sign keeps object (implicit-API list bodies)', 'sign (path, api = \'public\', method = \'GET\', params: Dict = {}) { const query = this.omit (params, \'a\'); return query; }', 'object query = this.omit(' ],
            [ 'rebound params keeps object', 'fetchX (params: Dict = {}) { params = this.extend ({}, params); const query = this.omit (params, \'a\'); return query; }', 'object query = this.omit(' ],
            [ 'params without default keeps object', 'fetchX (params: Dict) { const query = this.omit (params, \'a\'); return query; }', 'object query = this.omit(' ],
            [ 'later list write keeps object', 'fetchX (xs, params: Dict = {}) { let query = this.omit (params, \'a\'); query = [ xs ]; return query; }', 'object query = this.omit(' ],
        ] ],
        [ 'Int64 list index', () => (body) => nativeDeclaredHelperCalls (exchangeWrap ('object since, object parameters = null') (body)), undefined, [
            [ 'List<object> x Int64 local', '        List<object> data = this.safeList(parameters, "d", new List<object>() {});\n        int n = data.Count;\n        for (Int64 i = 0; i < n; i++)\n        {\n            Int64 index = ((n - i) - 1);\n            object row = getValue(data, index);\n        }',
                'object row = (data != null && index < data.Count ? data[(int)index] : null);' ],
            [ 'IList<object> x for-counter', '        IList<object> data = this.safeList(parameters, "d");\n        for (Int64 i = 0; i < 3; i++)\n        {\n            object row = getValue(data, i);\n        }',
                'object row = (data != null && i < data.Count ? data[(int)i] : null);' ],
            [ 'object receiver keeps helper', '        object data = this.safeValue(parameters, "d");\n        Int64 index = 1;\n        object row = getValue(data, index);', 'object row = getValue(data, index);' ],
            [ 'Int64? index', '        List<object> data = new List<object>() {};\n        Int64? index = 1;\n        object row = getValue(data, index);', 'object row = (data != null && index != null && index < data.Count ? data[(int)index] : null);' ],
            [ 'index rebound with another type keeps helper', '        List<object> data = new List<object>() {};\n        if (true)\n        {\n            Int64 index = 1;\n            object row = getValue(data, index);\n        } else\n        {\n            object index = 2;\n        }', 'object row = getValue(data, index);' ],
        ] ],
        [ 'csharp native emission self test native concat', () => transpiled ('class Test {\n safeString (o, k, d = undefined): string { return d; }\n implodeParams (p, o): string { return p; }\n'), undefined, [
            [ 'literal-initialized accumulator += element', 'f (o, xs) { let s = \'\'; for (let i = 0; i < xs.length; i++) { s += \',\'; s += xs[i]; } return s + \'!\'; }', 'return (s + "!")', 'add(s, ",")' ],
            [ '+= conditional right keeps its parentheses', 'f (o, side) { let s = \'\'; s += (side === \'sell\') ? \'A\' : \'B\'; return s; }', 's = s + ((', '(s + (isEqual' ],
            [ 'object-printed += conditional right', 'f (o, side, xs) { let s = \'\'; s += xs[0]; s += (side === \'sell\') ? \'A\' : \'B\'; return s; }', 's = (s + ((isEqual(side, "sell")) ? "A" : "B"));', 'add(s, (' ],
            [ 'safeString with literal default + literal', 'f (o) { const a = this.safeString (o, \'a\', \'x\'); return a + \':\'; }', '(a + ":")', 'add(a' ],
            [ 'literal accumulator self-concat writes', 'f (o, xs) { let s = \'\'; for (let i = 0; i < xs.length; i++) { s = s + \'&\'; } return s; }', '(s + "&")', 'add(s' ],
            [ 'safeString without default keeps helper', 'f (o) { const a = this.safeString (o, \'a\'); const b = o[\'b\']; return a + b; }', 'add(a, b)' ],
            [ 'later unknown write keeps helper', 'f (o) { let s = \'\'; s = o[\'x\']; return s + \':\'; }', 'add(s, ":")' ],
            [ 'object left + object right keeps helper', 'f (o) { let s = \'\'; const b = o[\'b\']; s = s + b; return s + b; }', 'return add(s, b)' ],
            [ 'object-printed left + string? local right', 'f (o, xs) { let s = \'\'; const v = this.safeString (o, \'v\'); s = s + xs[0]; return s + v; }', '(s + v)' ],
            [ 'loop write of unknown box keeps helper', 'f (o, xs) { let s = \'\'; for (let i = 0; i < xs.length; i++) { s = xs[i]; } return s + \':\'; }', 'add(s, ":")' ],
            [ 'closure write keeps helper', 'f (o) { let s = \'\'; const g = () => { s = o[\'x\']; }; g (); return s + \':\'; }', 'add(s, ":")' ],
        ] ],
        [ 'typed signatures', () => transpiled ('type Str = string | undefined; type Dict = any; class Test {\n'), undefined, [
            [ 'sbe row builder returns Dictionary', 'parseSbeTrade (frameHex: string, a: number, b: number): Dict { if (a < 8) { return undefined; } return { \'id\': frameHex }; }', 'public virtual Dictionary<string, object> parseSbeTrade(' ],
            [ 'string return gets boundary cast', 'fixCommaNumber (numberStr: Str): Str { const s = numberStr; return s; }', 'public virtual string? fixCommaNumber(' ],
            [ 'caller local takes the return type', 'hashMessage (m: string): string { return m; }\n g (m) { const h = this.hashMessage (m); return h; }', 'string? h = this.hashMessage(m);' ],
            [ 'unannotated parameter keeps object', 'parseOrderStatus (status) { return status; }', 'parseOrderStatus(object status)' ],
        ] ],
        [ 'csharp native emission self test', () => (body) => nativeDeclaredHelperCalls (exchangeWrap ('object since0, Int64? since = null, Int64? limit = null') (body)), undefined, [
            [ 'Int64 compound > Int64', '        Int64 a = this.milliseconds();\n        Int64 b = 5;\n        bool x = isGreaterThan((a - b), b);', 'bool x = ((a - b) > b);' ],
            [ 'nullable compound keeps helper', '        Int64 a = this.milliseconds();\n        Int64? b = limit;\n        bool x = isGreaterThan((a - b), 1);', 'bool x = ((a - b) > 1);' ], // null left is false in both
            [ 'object operand keeps helper', '        object a = 1;\n        bool x = isLessThan(this.milliseconds(), a);', 'bool x = isLessThan(this.milliseconds(), a);' ], // an object operand keeps the helper
        ] ],
    ];
    for (const [ label, runner, tail, rows ] of groups) {
        const check = snippetChecker (problems, label, runner (), undefined, tail);
        for (const [ name, body, expected, forbidden ] of rows) check (name, body, expected, forbidden);
    }
    problems.push (...declaredGetValueSelfTest ());
    problems.push (...objectNumericLocalRetypeSelfTest ());
    problems.push (...wsAndIndexGetValueSelfTest ());
    problems.push (...arithmeticNullableCompareSelfTest ());
    problems.push (...paramsBagGetValueSnippetChecks ());
    problems.push (...typedSubtractMultiplySnippetChecks ());
    problems.push (...inlineHelperSwitchSnippetChecks ());
    problems.push (...nonNullDivModNegateSelfTest ());
    return problems.concat (stringAddEqualityTruthSelfTest ());
}
function enclosingHelperCall (text: string, pos: number): { name: string, index: number, arg: string } | undefined {
    let depth = 0;
    let index = 0;
    let argStart = pos;
    for (let i = pos - 1; i >= 0; i--) {
        const ch = text[i];
        if ((ch === ')') || (ch === ']') || (ch === '}')) depth++;
        if ((ch === '(') || (ch === '[') || (ch === '{')) {
            if (depth === 0) {
                if (ch !== '(') return undefined;
                const name = /([A-Za-z_][\w.]*)$/.exec (text.slice (0, i));
                const close = csharpClosingParen (text, i);
                if ((name === null) || (close === undefined)) return undefined;
                if (argStart === pos) argStart = i + 1;
                let argEnd = close;
                let d = 0;
                for (let j = pos; j < close; j++) { if ('([{'.includes (text[j])) d++; if (')]}'.includes (text[j])) d--; if ((d === 0) && (text[j] === ',')) { argEnd = j; break; } }
                return { name: name[1], index, arg: text.slice (argStart, argEnd).trim () };
            }
            depth--;
        }
        if ((ch === ',') && (depth === 0)) { if (index === 0) argStart = i + 1; index++; }
    }
    return undefined;
}
function csharpIndent (line: string): number { return line.length - line.trimStart ().length; }
function csharpBlockEnd (masked: string[], open: number, end: number): number {
    let depth = 0;
    for (let i = open; i < end; i++) { for (const ch of masked[i]) { if (ch === '{') depth++; if (ch === '}') { depth--; if (depth === 0) return i; } } }
    return end - 1;
}
function nameWriteRe (name: string): RegExp { return new RegExp ('(?<![\\w.])' + name + '[ ]*(?:=(?!=)|\\+=|-=|\\*=|/=|%=|\\?\\?=|\\+\\+|--)|\\b(?:ref|out)[ ]+' + name + '\\b|(?:\\+\\+|--)' + name + '\\b'); }
function conjunctProvesNonNull (conjunct: string, name: string): boolean {
    const c = csharpStripParens (conjunct);
    if (new RegExp ('^' + name + '[ ]*!=[ ]*null$').test (c) || new RegExp ('^null[ ]*!=[ ]*' + name + '$').test (c)) return true;
    if (/^!/.test (c) && new RegExp ('^' + name + '[ ]*==[ ]*null$').test (csharpStripParens (c.slice (1)))) return true;
    return new RegExp ('^' + name + '[ ]*(?:<|>|<=|>=)[ ]*[^=<>]+$').test (c) && !/\bnull\b/.test (c);
}
function topLevelSplit (text: string, token: string): string[] {
    const parts = [];
    let depth = 0;
    let last = 0;
    for (let i = 0; i < text.length; i++) {
        if ('([{'.includes (text[i])) depth++;
        if (')]}'.includes (text[i])) depth--;
        if ((depth === 0) && text.startsWith (token, i)) { parts.push (text.slice (last, i)); last = i + token.length; i += token.length - 1; }
    }
    parts.push (text.slice (last));
    return parts;
}
function isNonNullGuarded (masked: string[], start: number, line: number, col: number, name: string): boolean {
    const write = nameWriteRe (name);
    const text = masked[line];
    for (const [ op, test ] of [ [ '&&', '!=' ], [ '||', '==' ] ]) {
        const re = new RegExp ('\\(' + name + '[ ]*' + test + '[ ]*null\\)+[ ]*' + op.replace (/\|/g, '\\|'), 'g');
        let m;
        while ((m = re.exec (text)) !== null) {
            if (m.index >= col) break;
            let depth = 0;
            let ok = true;
            for (let j = m.index + m[0].length; j < col; j++) { if (text[j] === '(') depth++; if (text[j] === ')') { depth--; if (depth < 0) { ok = false; break; } } }
            let opDepth = 0;
            for (let j = m.index; j < m.index + m[0].length - op.length; j++) { if (text[j] === '(') opDepth++; if (text[j] === ')') opDepth--; }
            const p = m.index + m[0].length - op.length;
            let d = 0;
            let groupStart = -1;
            for (let j = p - 1; j >= 0; j--) { if (text[j] === ')') d++; if (text[j] === '(') { if (d === 0) { groupStart = j; break; } d--; } }
            const first = (groupStart >= 0) && /^[ (]*$/.test (text.slice (groupStart + 1, m.index));
            if (ok && first && (opDepth <= 0) && !write.test (text.slice (m.index + m[0].length, col))) return true;
        }
    }
    let indent = csharpIndent (masked[line]);
    for (let k = line - 1; k > start; k--) {
        const ind = csharpIndent (masked[k]);
        if ((masked[k].trim () === '') || (ind >= indent)) continue;
        indent = ind;
        if ((masked[k].trim () !== '{') || (k - 1 <= start)) continue;
        const header = /^[ ]*(?:\}[ ]*else[ ]+)?if[ ]*\(/.exec (masked[k - 1]);
        if (header === null) continue;
        const open = header[0].length - 1;
        const close = csharpClosingParen (masked[k - 1], open);
        if (close === undefined) continue;
        const cond = masked[k - 1].slice (open + 1, close);
        if (topLevelSplit (csharpStripParens (cond), '||').length > 1) continue;
        if (!topLevelSplit (csharpStripParens (cond), '&&').some ((c) => conjunctProvesNonNull (c, name))) continue;
        const blockEnd = csharpBlockEnd (masked, k, masked.length);
        let written = false;
        for (let j = k; j <= blockEnd; j++) {
            if (write.test (masked[j].replace ('prefixUnaryNeg(ref ' + name + ')', ''))) { written = true; break; }
        }
        if (!written) return true;
    }
    return false;
}
function guardedOperandType (arg: string, typeOfName: (name: string) => string | undefined): { type: string, text: string, literal: boolean } | undefined {
    const known = arithmeticOperandType (arg, typeOfName, new Map ());
    if (known !== undefined) { return known; }
    const text = arg.trim ();
    const bare = csharpStripParens (text);
    const call = /^this\.(sum|parseToInt)\(/.exec (bare);
    if ((call === null) || (csharpClosingParen (bare, call[0].length - 1) !== bare.length - 1)) { return undefined; }
    if (call[1] === 'parseToInt') { return { type: 'Int64?', text: bare, literal: false }; }
    const args = topLevelSplit (bare.slice (call[0].length, -1), ',');
    if (args.length !== 2) { return undefined; }
    const kinds = args.map ((a) => guardedOperandType (a, typeOfName));
    const integer = (k) => (k !== undefined) && [ 'int', 'Int64', 'Int64?' ].includes (k.type);
    return (integer (kinds[0]) && integer (kinds[1])) ? { type: 'Int64', text: bare, literal: false } : undefined;
}
function guardedArithmetic (text: string, typeOfName, guardedName: (name: string, col: number) => boolean, offset: number): string {
    let out = '';
    let last = 0;
    const callRe = /(?<![A-Za-z0-9_.])(subtract|multiply|divide)\(/g;
    let m;
    while ((m = callRe.exec (text)) !== null) {
        const open = m.index + m[0].length - 1;
        const close = csharpClosingParen (text, open);
        if (close === undefined) continue;
        const comma = csharpHelperTopLevelComma (text, open, close);
        if ((comma === undefined) || (csharpHelperTopLevelComma (text, comma, close) !== undefined)) continue;
        const raw = [ text.slice (open + 1, comma), text.slice (comma + 1, close) ];
        const inner = raw.map ((a, n) => guardedArithmetic (a, typeOfName, guardedName, offset + ((n === 0) ? open + 1 : comma + 1)));
        const typed = inner.map ((a) => guardedOperandType (a, typeOfName));
        let native: string | undefined;
        if ((typed[0] !== undefined) && (typed[1] !== undefined)) {
            const atom = (t: string) => (topLevelBinaryOperands (t) === undefined) ? t : '(' + t + ')';
            const L = atom (typed[0].text);
            const R = atom (typed[1].text);
            const kinds = [ typed[0].type, typed[1].type ];
            const base = kinds.map ((k) => k.replace ('?', ''));
            if (m[1] === 'subtract') {
                const proven = [ 0, 1 ].every ((n) => !kinds[n].endsWith ('?') || (/^[A-Za-z_]\w*$/.test (typed[n].text) && guardedName (typed[n].text, offset + m.index)));
                const nullable = kinds.some ((k) => k.endsWith ('?'));
                const pair = (base[0] === 'double') || ((base[1] !== 'double') && !((base[0] === 'int') && (base[1] === 'int')));
                if (nullable && proven && pair) native = '(' + L + ' - ' + R + ')';
                else if (!nullable && pair) native = '(' + L + ' - ' + R + ')';
            } else if ((m[1] === 'multiply') && (kinds[0] === 'int') && (kinds[1] === 'int') && !typed[0].literal && !typed[1].literal) {
                native = '((Int64)' + L + ' * ' + R + ')'; // the multiply(Int64, Int64) twin's body
            } else if ((arithmeticOperandType (inner[0], typeOfName, EMPTY_STR_MAP) === undefined) || (arithmeticOperandType (inner[1], typeOfName, EMPTY_STR_MAP) === undefined)) {
                const twin = arithmeticTwinType (m[1], kinds[0], kinds[1]);
                if ((twin !== undefined) && (m[1] === 'divide')) { native = '((' + twin + ')' + L + ' / ' + R + ')'; }
            }
        } else if ((m[1] === 'divide') && (typed[1] !== undefined)) {
            const sumMatch = /^this\.sum\(([A-Za-z_]\w*),\s*([A-Za-z_]\w*)\)$/.exec (csharpStripParens (inner[0].trim ()));
            if (sumMatch !== null) {
                const ta = typeOfName (sumMatch[1]);
                const tb = typeOfName (sumMatch[2]);
                const okSide = (name: string, t: string | undefined) => (t === 'double') || ((t === 'double?') && guardedName (name, offset + m.index));
                if (okSide (sumMatch[1], ta) && okSide (sumMatch[2], tb)) {
                    const aSpell = (ta === 'double?') ? sumMatch[1] + '.Value' : sumMatch[1];
                    const bSpell = (tb === 'double?') ? sumMatch[2] + '.Value' : sumMatch[2];
                    const R = (topLevelBinaryOperands (typed[1].text) === undefined) ? typed[1].text : '(' + typed[1].text + ')';
                    native = '((' + aSpell + ' + ' + bSpell + ') / ' + R + ')';
                }
            }
        }
        out += text.slice (last, m.index) + (native ?? (m[1] + '(' + inner[0] + ',' + inner[1] + ')'));
        last = close + 1;
        callRe.lastIndex = close + 1;
    }
    return out + text.slice (last);
}
function counterReadsNormalise (masked: string[], from: number, to: number, header: string, name: string): boolean {
    const compare = [ 'isLessThan', 'isGreaterThan', 'isLessThanOrEqual', 'isGreaterThanOrEqual', 'isEqual' ];
    const keyed = [ 'getValue', 'GetValue', 'this.safeDict', 'this.safeList', 'this.safeValue', 'this.safeString', 'this.safeInteger', 'this.safeNumber' ];
    const texts = [ header ];
    for (let i = from; i <= to; i++) texts.push (masked[i]);
    const re = new RegExp ('(?<![\\w.])' + name + '(?![\\w])', 'g');
    for (const text of texts) {
        let m;
        while ((m = re.exec (text)) !== null) {
            const call = enclosingHelperCall (text, m.index);
            if ((call === undefined) || (call.arg !== name)) return false;
            if (compare.includes (call.name) || (keyed.includes (call.name) && (call.index === 1))) continue;
            return false;
        }
    }
    return true;
}
export function csharpCounterAndGuardedMath (content: string): string {
    if (!/(?<![\w.])(?:postFixIncrement|prefixUnaryNeg|subtract|multiply|divide)\(/.test (content) || /^namespace Tests\b/m.test (content)) { return content; }
    const state = csharpGetPassCache (content, false);
    const lines = state.lines.slice ();
    const masked = state.masked.slice ();
    let changed = false;
    const set = (i: number, next: string) => { if (next !== lines[i]) { lines[i] = next; masked[i] = csharpHelperMaskLine (next); changed = true; } };
    for (const { start, end, params } of state.basic!) {
        const declarations = () => csharpRegionDeclarations (masked, start, end);
        const occurrences = (name: string) => { const re = new RegExp ('(?<![\\w.])' + name + '(?![\\w])'); const at = []; for (let i = start + 1; i < end; i++) if (re.test (masked[i])) at.push (i); return at; };
        const written = (name: string, except: number[]) => { const re = nameWriteRe (name); for (let i = start + 1; i < end; i++) if (!except.includes (i) && re.test (masked[i])) return true; return false; };
        for (let i = start + 1; i < end; i++) {
            const site = /(?<![\w.])prefixUnaryNeg\(ref ([A-Za-z_]\w*)\)/.exec (masked[i]);
            if (site === null) continue;
            const name = site[1];
            const decls = declarations ().filter ((d) => d.name === name);
            if ((decls.length !== 1) || (decls[0].line >= i)) continue;
            const decl = decls[0];
            if ((decl.type !== 'object') && ((decl.type !== 'Int64?') || (params[decl.value] !== 'Int64?'))) continue;
            const uses = occurrences (name).filter ((k) => k !== decl.line && k !== i);
            const tail = masked[i].slice (site.index + site[0].length);
            const after = uses.some ((k) => k > i) || new RegExp ('(?<![\\w.])' + name + '(?![\\w])').test (tail);
            if (written (name, [ decl.line, i ]) || after) continue;
            const guarded = () => isNonNullGuarded (masked, start, i, site.index, name) || new RegExp ('\\(!\\(' + name + ' == null\\)\\) \\? [^:]*$').test (masked[i].slice (0, site.index));
            const param = params[decl.value];
            const final = (uses.length === 0) || /^[ ]*return\b/.test (masked[i]);
            if ((param !== undefined) && /^[A-Za-z_]\w*$/.test (decl.value) && final) {
                const nonNull = CS_NON_NULL_NUMERIC.has (param);
                const nullable = CS_NULLABLE_NUMERIC.has (param) && (isNonNullGuarded (masked, start, i, site.index, decl.value) || guarded ());
                if ((nonNull || nullable) && !written (decl.value, [])) { set (i, lines[i].replace (site[0], '(-' + decl.value + ')')); }
                continue;
            }
            const safe = /^this\.safeInteger2?\((.*)\)$/.exec (decl.value);
            if ((safe === null) || (csharpClosingParen (decl.value, decl.value.indexOf ('(')) !== decl.value.length - 1)) continue;
            const nullTest = new RegExp ('^(?:[^]*[^\\w.])?' + name + ' [!=]= null(?![\\w])');
            const nullTestsOnly = uses.every ((k) => k < i && masked[k].replace (new RegExp ('(?<![\\w.])' + name + ' [!=]= null', 'g'), '').search (new RegExp ('(?<![\\w.])' + name + '(?![\\w])')) < 0 && nullTest.test (masked[k]));
            const args = topLevelSplit (safe[1], ',');
            const defaulted = (decl.value.startsWith ('this.safeInteger(') && (args.length === 3) && /^\d{1,9}$/.test (args[2].trim ()));
            if (!nullTestsOnly || !(defaulted || guarded ())) continue;
            set (decl.line, lines[decl.line].replace ('object ' + name + ' = ', 'Int64? ' + name + ' = '));
            set (i, lines[i].replace (site[0], '(-' + name + ')'));
        }
        const bound = arithmeticBoundNames (masked, start, end);
        const region = { start, end, params, declarations: declarations (), lines: masked, bound };
        for (let i = start + 1; i < end; i++) {
            if (!/(?<![A-Za-z0-9_.])(subtract|multiply|divide)\(/.test (masked[i]) || /['@$\u0001]/.test (lines[i])) continue;
            const typeOfName = (name: string) => bound.has (name) ? undefined : csharpHelperReceiverType (region, name, i, params)?.type;
            const comment = masked[i].indexOf ('//');
            const code = (comment < 0) ? lines[i] : lines[i].slice (0, comment);
            const strings = [];
            const opaque = code.replace (/"(?:[^"\\]|\\.)*"/g, (s) => { strings.push (s); return '\u0001' + '\u0002'.repeat (s.length - 2) + '\u0001'; });
            let k = 0;
            const rewritten = guardedArithmetic (opaque, typeOfName, (name: string, col: number) => isNonNullGuarded (masked, start, i, col, name), 0) .replace (/\u0001\u0002*\u0001/g, () => strings[k++]);
            if (k !== strings.length) continue;
            let finalLine = rewritten + ((comment < 0) ? '' : lines[i].slice (comment));
            if (rewritten !== code) {
                const diffDecl = /^([ ]*)object ([A-Za-z_]\w*) = \(([A-Za-z_]\w*) - ([A-Za-z_]\w*)\);$/.exec (rewritten.trimEnd ());
                if (diffDecl !== null) {
                    const name = diffDecl[2];
                    const ta = typeOfName (diffDecl[3]);
                    const tb = typeOfName (diffDecl[4]);
                    if (((ta === 'double') || (ta === 'double?')) && ((tb === 'double') || (tb === 'double?')) && (declarations ().filter ((d) => d.name === name).length === 1) && !written (name, [ i ])) {
                        finalLine = finalLine.replace ('object ' + name + ' = ', 'double? ' + name + ' = ');
                    }
                }
            }
            set (i, finalLine);
        }
    }
    return changed ? csharpNativeArithmetic (lines.join ('\n')) : content;
}
export function counterAndGuardedMathSelfTest (): string[] {
    const problems: string[] = [];
    const wrap = (body: string) => 'namespace ccxt;\npublic partial class t : Exchange\n{\n    public virtual object f(object since, double amount, Int64? limit = null)\n    {\n' + body + '\n    }\n}\n';
    const check = snippetChecker (problems, 'counter and guarded math self native math', (body) => csharpCounterAndGuardedMath (wrap (body)));
    check ('counter read as a string key keeps object', '        for (object i = 0; isLessThan(i, n); postFixIncrement(ref i))\n        {\n            object b = ((string)i);\n        }', 'postFixIncrement(ref i)');
    check ('counter subtract of a typed name keeps object', '        for (object i = 0; isLessThan(i, n); postFixIncrement(ref i))\n        {\n            object b = subtract(i, d);\n        }', 'postFixIncrement(ref i)');
    check ('object-initialised counter keeps helper', '        object s = 0;\n        for (object i = s; isLessThan(i, n); postFixIncrement(ref i))\n        {\n            object b = getValue(xs, i);\n        }', 'postFixIncrement(ref i)');
    check ('double param copy -> (-amount)', '        object amountVar = amount;\n        return this.g(prefixUnaryNeg(ref amountVar));', 'return this.g((-amount));');
    check ('object param copy keeps helper', '        object s = since;\n        return this.g(prefixUnaryNeg(ref s));', 'prefixUnaryNeg(ref s)');
    check ('copy read earlier in a loop keeps helper', '        object amountVar = amount;\n        while (true)\n        {\n            object y = amountVar;\n            object x = this.g(prefixUnaryNeg(ref amountVar));\n        }', 'prefixUnaryNeg(ref amountVar)');
    check ('copy read after the site keeps helper', '        object amountVar = amount;\n        object x = this.g(prefixUnaryNeg(ref amountVar));\n        return amountVar;', 'prefixUnaryNeg(ref amountVar)');
    check ('guarded Int64? param copy', '        object limitVar = limit;\n        if ((limitVar != null))\n        {\n            return this.g(prefixUnaryNeg(ref limitVar));\n        }\n        return null;', 'return this.g((-limit));');
    check ('guarded retyped Int64? param copy', '        Int64? limitVar = limit;\n        if ((limitVar != null))\n        {\n            return this.g(prefixUnaryNeg(ref limitVar));\n        }\n        return null;', 'return this.g((-limit));');
    check ('unguarded Int64? param copy keeps helper', '        object limitVar = limit;\n        return this.g(prefixUnaryNeg(ref limitVar));', 'prefixUnaryNeg(ref limitVar)');
    check ('defaulted safeInteger local', '        object d = this.safeInteger(this.options, "k", 6);\n        string s = this.numberToString(prefixUnaryNeg(ref d));', 'string s = this.numberToString((-d));');
    check ('defaulted safeInteger local retyped', '        object d = this.safeInteger(this.options, "k", 6);\n        string s = this.numberToString(prefixUnaryNeg(ref d));', 'Int64? d = this.safeInteger(');
    check ('ternary-guarded safeInteger local', '        object sc = this.safeInteger(c, "scale");\n        double? p = (!(sc == null)) ? Math.Pow(Convert.ToDouble(10), Convert.ToDouble(prefixUnaryNeg(ref sc))) : null;', 'Convert.ToDouble((-sc))');
    check ('unguarded safeInteger local keeps helper', '        object sc = this.safeInteger(c, "scale");\n        object p = this.g(prefixUnaryNeg(ref sc));', 'prefixUnaryNeg(ref sc)');
    check ('guarded double? subtract', '        double? a = this.safeNumber(o, "a");\n        double? b = this.safeNumber(o, "b");\n        object p = null;\n        if (((a != null)) && ((b != null)))\n        {\n            p = subtract(a, b);\n        }', 'p = (a - b);');
    check ('one-side guarded subtract keeps helper', '        double? a = this.safeNumber(o, "a");\n        double? b = this.safeNumber(o, "b");\n        object p = null;\n        if ((a != null))\n        {\n            p = subtract(a, b);\n        }', 'subtract(a, b)');
    check ('|| guarded Int64 - Int64?', '        Int64? ts = this.safeInteger(o, "t");\n        Int64 now = this.milliseconds();\n        if (((ts == null)) || (isGreaterThan((subtract(now, ts)), 5)))\n        {\n        }', 'isGreaterThan(((now - ts)), 5)');
    check ('lifted > guard proves non-null', '        Int64? p = parseInt(s);\n        if ((p > 0))\n        {\n            for (int i = 0; isLessThan(i, subtract(p, 1)); i++)\n            {\n            }\n        }', 'isLessThan(i, (p - 1))');
    check ('guard write inside block keeps helper', '        Int64? p = parseInt(s);\n        if ((p != null))\n        {\n            p = null;\n            object q = subtract(p, 1);\n        }', 'subtract(p, 1)');
    check ('Int64? - double keeps helper', '        Int64? a = parseInt(s);\n        double b = 1.5;\n        if ((a != null))\n        {\n            object q = subtract(a, b);\n        }', 'subtract(a, b)');
    check ('int * int -> Int64 twin body', '        int a = 60;\n        int b = 300;\n        object d = multiply(a, b);', 'object d = ((Int64)a * b);');
    check ('this.sum operand -> subtract twin', '        Int64? a = this.safeInteger(o, "a", 1);\n        Int64? d = this.safeInteger(o, "d");\n        object w = subtract(this.sum(a, d), this.milliseconds());', 'object w = (this.sum(a, d) - this.milliseconds());');
    check ('this.sum minus object keeps helper', '        Int64? a = this.safeInteger(o, "a");\n        object b = 1;\n        object w = subtract(this.sum(a, a), b);', 'subtract(this.sum(a, a), b)');
    check ('this.sum operand -> divide twin', '        int n = 3;\n        Int64? c = this.safeInteger(o, "c", 100);\n        Int64? k = this.parseToInt(divide(this.sum(n, (c - 1)), c));', 'this.parseToInt(((double?)this.sum(n, (c - 1)) / c))');
    check ('double? multiply keeps helper', '        double? a = this.safeNumber(o, "a");\n        double? b = this.safeNumber(o, "b");\n        if ((a != null) && (b != null))\n        {\n            object c = multiply(a, b);\n        }', 'multiply(a, b)');
    return problems;
}
function declaredNameType (region: CsharpRegion, name: string, line: number): string | undefined {
    if (!/^[A-Za-z_]\w*$/.test (name) || region.bound.has (name)) return undefined;
    const sink = new RegExp ('\\b(?:ref|out)[ ]+' + name + '\\b');
    for (let k = region.start + 1; k < region.end; k++) { if (sink.test (region.lines[k])) return undefined; }
    const declared = csharpHelperReceiverType (region, name, line, region.params);
    if (declared !== undefined) return declared.type.replace (/^long(\??)$/, 'Int64$1');
    const other = region.declarations.some ((d) => d.name === name) || (region.params[name] !== undefined);
    return (!other && region.forInt.has (name)) ? 'int' : undefined;
}
export function csharpPureKeyInOp (content: string): string {
    if (!/(?<![\w.])(?:inOp|getIndexOf)\(/.test (content)) { return content; }
    const objectDicts = [ 'Dictionary<string,object>', 'IDictionary<string,object>', 'ConcurrentDictionary<string,object>', 'IDictionary<string,List<object>>' ];
    const fields = { 'this.features': 'Dictionary<string, object>', 'this.markets_by_id': 'IDictionary<string, List<object>>',
        'this.orderbooks': 'IDictionary<string, object>', 'this.markets': 'IDictionary<string, object>',
        'this.currencies_by_id': 'IDictionary<string, object>', 'this.has': 'Dictionary<string, object>',
        'this.timeframes': 'Dictionary<string, object>' };
    let keys = Math.max (-1, ...Array.from (content.matchAll (/\binOpKey(\d+)\b/g), (m) => Number (m[1]))) + 1;
    return csharpLinePass (content, false, (region, original, masked, i) => {
        if (!/(?<![\w.])(?:inOp|getIndexOf)\(/.test (masked)) return undefined;
        const receiverOf = (name: string) => {
            if (Object.prototype.hasOwnProperty.call (fields, name)) return fields[name];
            if (/^[A-Za-z_]\w*$/.test (name)) return csharpHelperReceiverType (region, name, i, region.params)?.type;
            return csharpInOpReceiverType (region, name, i)?.type;
        };
        return pureKeyInOpLine (original, masked, receiverOf, objectDicts, () => `inOpKey${keys++}`);
    });
}
function isPureKey (mask: string): boolean {
    if (/(?<![=!<>])=(?!=)|\+\+|--|\bawait\b|\bnew\b/.test (mask)) return false;
    for (const m of mask.matchAll (/([A-Za-z_][\w.]*)[ ]*\(/g)) { if (!/(?:^|\.)(?:getValue|ContainsKey)$/.test (m[1])) return false; }
    return true;
}
function pureKeyInOpLine (original: string, masked: string, receiverOf, objectDicts: string[], keyName): string | undefined {
    const edits = [];
    const call = /(?<![\w.])(inOp|getIndexOf)\(/g;
    let m;
    while ((m = call.exec (masked)) !== null) {
        const open = m.index + m[0].length - 1;
        const close = csharpHelperCallEnd (masked, open);
        if (close === undefined) continue;
        if (edits.some ((e) => (m.index < e.end) && (close >= e.start))) continue;
        const comma = csharpHelperTopLevelComma (masked, open, close);
        if ((comma === undefined) || (csharpHelperTopLevelComma (masked, comma, close) !== undefined)) continue;
        const name = masked.substring (open + 1, comma).trim ();
        const keyMask = masked.substring (comma + 1, close).trim ();
        const keyText = original.substring (comma + 1, close).trim ();
        if (!/^(?:this\.)?[A-Za-z_]\w*(?:\.(?:subscriptions))?$/.test (name)) continue;
        const type = receiverOf (name);
        if (type === undefined) continue;
        if (m[1] === 'getIndexOf') {
            if (!/^[A-Za-z_]\w*\[[A-Za-z_]\w*\]$/.test (keyMask) || ((type !== 'string') && (type !== 'string?'))) continue;
            const scan = `IndexOf((string)${keyText}, StringComparison.Ordinal)`;
            edits.push ({ start: m.index, end: close + 1, text: (type === 'string') ? `${name}.${scan}` : `(${name}?.${scan} ?? -1)` });
            continue;
        }
        if (!objectDicts.includes (type.replace (/\s+/g, ''))) continue;
        if (/^[A-Za-z_]\w*$/.test (keyMask) || /^"[^"]*"$/.test (keyMask) || !isPureKey (keyMask)) continue;
        const bound = keyName ();
        edits.push ({ start: m.index, end: close + 1, text: `(${name} != null && ${keyText} is string ${bound} && ${name}.ContainsKey(${bound}))` });
    }
    return (edits.length === 0) ? undefined : applyRegionEdits (original, edits);
}
function pureKeyInOpSelfTest (): string[] {
    const problems: string[] = [];
    const wrap = (sig: string, body: string) => [ 'namespace ccxt;', 'public partial class test : Exchange', '{', `    public virtual object ${sig}`, '    {', ...body.split ('\n').map ((l) => '        ' + l), '    }', '}' ].join ('\n');
    const rows: [string, (content: string) => string, string, string, string][] = [
        [ 'declared dict + getValue key', csharpPureKeyInOp, 'f(object v)', 'IDictionary<string, object> d = this.safeDict(v, "a", new Dictionary<string, object>() {});\nif (inOp(d, getValue(v, "id"))) { }',
            '(d != null && getValue(v, "id") is string inOpKey0 && d.ContainsKey(inOpKey0))' ],
        [ 'base field + guarded read key', csharpPureKeyInOp, 'f(Dictionary<string, object> m)', 'if (inOp(this.orderbooks, (m.ContainsKey("s") ? m["s"] : null))) { }',
            '(this.orderbooks != null && (m.ContainsKey("s") ? m["s"] : null) is string inOpKey0 && this.orderbooks.ContainsKey(inOpKey0))' ],
        [ 'string? haystack, element needle', csharpPureKeyInOp, 'f(string? topic, List<object> keys)', 'for (int i = 0; i < keys.Count; i++) { if (getIndexOf(topic, keys[i]) >= 0) { } }',
            '(topic?.IndexOf((string)keys[i], StringComparison.Ordinal) ?? -1)' ],
        [ 'object receiver keeps helper', csharpPureKeyInOp, 'f(object d, object v)', 'if (inOp(d, getValue(v, "id"))) { }', 'inOp(d, getValue(v, "id"))' ],
        [ 'side-effecting key keeps helper', csharpPureKeyInOp, 'f(IDictionary<string, object> d)', 'if (inOp(d, this.k())) { }', 'inOp(d, this.k())' ],
        [ 'identifier key left to the declared pass', csharpPureKeyInOp, 'f(IDictionary<string, object> d, object k)', 'if (inOp(d, k)) { }', 'inOp(d, k)' ],
        [ 'string? haystack, string-concat needle', csharpDeclaredReceiverHelperCalls, 'f(string? msg, string? ch)', 'if ((ch != null) && (getIndexOf(msg, ((\"[\" + ch) + \"]\")) >= 0)) { }',
            '((msg?.IndexOf(((\"[\" + ch) + \"]\"), StringComparison.Ordinal) ?? -1) >= 0)' ],
        [ 'concat of two identifiers keeps helper', csharpDeclaredReceiverHelperCalls, 'f(string? msg, string? a, string? b)', 'if (getIndexOf(msg, (a + b)) >= 0) { }', 'getIndexOf(msg, (a + b))' ],
        [ 'call in needle keeps helper', csharpDeclaredReceiverHelperCalls, 'f(string? msg, string? a)', 'if (getIndexOf(msg, (\"[\" + this.g(a))) >= 0) { }', 'getIndexOf(msg, (\"[\" + this.g(a)))' ],
        [ 'object haystack keeps helper', csharpPureKeyInOp, 'f(object topic, List<object> keys)', 'if (getIndexOf(topic, keys[0]) >= 0) { }', 'getIndexOf(topic, keys[0])' ],
    ];
    for (const [ name, pass, sig, body, expected ] of rows) { snippetChecker (problems, 'pure key in op self', (b) => pass (wrap (sig, b))) (name, body, expected); }
    return problems;
}
export function csharpStringAddEqualityTruth (content: string): string {
    if (!/(?<![A-Za-z0-9_.])(add|isEqual|isTrue)\(/.test (content) || /^namespace Tests\b/m.test (content)) { return content; }
    const stringFields = [ 'id', 'version', 'userAgent', 'url', 'hostname', 'apiKey', 'secret', 'password', 'uid', 'accountId', 'login', 'privateKey', 'walletAddress', 'twofa', 'rateLimiterAlgorithm' ];
    const stringCalls = [ 'implodeParams', 'implodeHostname', 'urlencode', 'urlencodeNested', 'urlencodeWithArrayRepeat',
        'rawencode', 'numberToString', 'iso8601', 'ymdhms', 'yyyymmdd', 'uuid', 'json', 'hmac', 'encode', 'decode',
        'stringToBase64', 'binaryToBase64', 'decimalToPrecision', 'safeString', 'safeString2', 'safeStringN',
        'safeStringLower', 'safeStringUpper', 'safeStringLower2', 'safeStringUpper2', 'amountToPrecision',
        'priceToPrecision', 'costToPrecision', 'currencyToPrecision', 'feeToPrecision', 'uuid5', 'safeCurrencyCode' ];
    const nullableBoolCalls = [ 'safeBool', 'safeBool2', 'safeBoolN' ];
    const state = csharpGetPassCache (content, false);
    const lines = state.lines.slice ();
    const origMasked = state.masked.slice ();
    const ownReturns: { [name: string]: string[] } = {};
    const ownMembers = new Set<string> ();
    const ownRetRe = /^[ ]{4}(?:(?:public|private|protected|internal|static|virtual|override|async|new)[ ]+)+([\w<>,.?\[\]]+)[ ]+([A-Za-z_]\w*)[ ]*\(/;
    const ownMemRe = /^[ ]+(?:(?:public|private|protected|internal|static|virtual|override|new)[ ]+)+[\w<>,.?\[\]]+[ ]+([A-Za-z_]\w*)[ ]*(?:\{|;|=)/;
    for (let i = 0; i < origMasked.length; i++) {
        const l = origMasked[i];
        if (l.length > 10) {
            const m = ownRetRe.exec (l);
            if (m !== null) { (ownReturns[m[2]] = ownReturns[m[2]] ?? []).push (m[1]); }
            const mm = ownMemRe.exec (l);
            if (mm !== null) { ownMembers.add (mm[1]); }
        }
    }
    const ownMember = (name: string) => ownMembers.has (name);
    const returnsOf = (name: string, table: string[], kinds: string[]) => { const own = ownReturns[name]; if (own !== undefined) return own.every ((t) => kinds.includes (t)); return table.includes (name); };
    const boundRe1 = /(?:\bfor(?:each)?[ ]*\([ ]*[A-Za-z_][\w<>?,]*[ ]+|\bout[ ]+[A-Za-z_][\w<>?]*[ ]+|\bis[ ]+[A-Za-z_][\w<>?]*[ ]+|\bcatch[ ]*\([ ]*[A-Za-z_][\w.]*[ ]+)([A-Za-z_]\w*)/g;
    const boundRe2 = /([A-Za-z_]\w*)[ ]*=>/g;
    const boundRe3 = /\(([^()]*)\)[ ]*=>/g;
    const forIntRe = /\bfor[ ]*\([ ]*(int|Int64)[ ]+([A-Za-z_]\w*)[ ]*=/g;
    const regionNames = (region) => {
        const { start, end, declarations, params } = region;
        const bound = new Set<string> ();
        const forTypes = new Map<string, Set<string>> ();
        for (let i = start + 1; i < end; i++) {
            const l = origMasked[i];
            if (l.includes ('for') || l.includes ('out ') || l.includes ('is ') || l.includes ('catch')) {
                for (const b of l.matchAll (boundRe1)) bound.add (b[1]);
                if (l.includes ('for')) {
                    for (const f of l.matchAll (forIntRe)) { if (!forTypes.has (f[2])) forTypes.set (f[2], new Set ()); forTypes.get (f[2]).add (f[1]); }
                }
            }
            if (l.includes ('=>')) {
                for (const b of l.matchAll (boundRe2)) bound.add (b[1]);
                for (const b of l.matchAll (boundRe3)) { for (const n of b[1].split (',')) bound.add (n.trim ().split (/\s+/).pop ()); }
            }
        }
        const counters = new Map<string, string> ();
        for (const [ name, types ] of forTypes) {
            const others = new RegExp ('(?:\\bforeach[ ]*\\([ ]*[A-Za-z_][\\w<>?,]*[ ]+|\\bout[ ]+[A-Za-z_][\\w<>?]*[ ]+|\\bis[ ]+[A-Za-z_][\\w<>?]*[ ]+|\\bcatch[ ]*\\([ ]*[A-Za-z_][\\w.]*[ ]+)' + name + '\\b|\\b' + name + '[ ]*=>|\\([^()]*\\b' + name + '\\b[^()]*\\)[ ]*=>');
            let clash = declarations.some ((d) => d.name === name) || (params[name] !== undefined);
            if (!clash) {
                for (let i = start + 1; i < end; i++) { if (others.test (origMasked[i])) { clash = true; break; } }
            }
            if ((types.size === 1) && !clash) counters.set (name, [ ...types ][0]);
        }
        for (const name of counters.keys ()) bound.delete (name);
        region.bound = bound;
        region.counters = counters;
        region.lines = origMasked; // the pass reads the masked text as it was before its own rewrites
    };
    const wrapped = (m: string) => m.startsWith ('(') && (csharpHelperCallEnd (m, 0) === m.length - 1);
    const plusOperands = (m: string, o: string): string[] | undefined => {
        const parts = [];
        let depth = 0;
        let last = 0;
        for (let k = 0; k < m.length; k++) {
            const ch = m[k];
            if ('([{'.includes (ch)) depth++;
            else if (')]}'.includes (ch)) depth--;
            else if ((depth === 0) && (ch === '"')) { const e = m.indexOf ('"', k + 1); if (e < 0) return undefined; k = e; }
            else if ((depth === 0) && (m.substring (k, k + 3) === ' + ')) { parts.push (o.substring (last, k)); last = k + 3; k += 2; } else if ((depth === 0) && /[?:=<>&|!*\/%^-]/.test (ch)) return undefined;
        }
        parts.push (o.substring (last));
        return (parts.length > 1) ? parts : undefined;
    };
    const typeOf = (region: CsharpRegion, line: number, text: string, depth = 0): string | undefined => {
        const t = text.trim ();
        const m = csharpHelperMaskLine (t);
        if ((t.length === 0) || (depth > 8)) return undefined;
        if (/^"(?:[^"\\]|\\.)*"$/.test (t)) return 'string';
        if (/^-?[0-9]{1,9}$/.test (t)) return 'int';
        if (/^(true|false)$/.test (t)) return 'bool';
        if (/^[A-Za-z_]\w*$/.test (t)) {
            if (region.bound.has (t)) return undefined;
            if (region.counters.has (t)) return 'int';
            const d = csharpHelperReceiverType (region, t, line, region.params);
            if (d === undefined) return undefined;
            const ty = d.type.replace (/^long$/, 'Int64');
            if ((ty === 'string') || (ty === 'string?')) return 'string';
            if ((ty === 'int') || (ty === 'Int64')) return 'int';
            if ((ty === 'bool') || (ty === 'bool?')) return ty;
            if ((ty === 'Int64?') || (ty === 'long?')) return 'nint'; // isEqual arm only
            if ((ty === 'object') && (d.kind === 'local') && (nonNullStringLocal (region, t, depth) || nonNullStringAt (region, t, line, depth))) return 'objstring';
            return undefined;
        }
        const field = /^this\.([A-Za-z_]\w*)$/.exec (t);
        if (field !== null) return (stringFields.includes (field[1]) && !ownMember (field[1])) ? 'string' : undefined;
        if (objectConcats.has (t)) return 'objstring';
        if (wrapped (m)) {
            const inner = t.slice (1, -1);
            const parts = plusOperands (m.slice (1, -1), inner);
            if (parts !== undefined) {
                const kinds = parts.map ((p) => typeOf (region, line, p, depth + 1));
                if ((kinds[0] === 'string') || ((parts.length === 2) && (kinds[1] === 'string'))) return 'string';
                if (kinds.every ((k) => k === 'int')) return 'int';
                return kinds.every ((k) => (k === 'int') || (k === 'nint')) ? 'nint' : undefined;
            }
            const minus = /^(.*[^ ]) - ([0-9]{1,9})$/.exec (inner);
            if ((minus !== null) && !/[?:=<>&|!+*\/%^]/.test (csharpHelperMaskLine (minus[1]).replace (/\([^()]*\)/g, ''))) { return (typeOf (region, line, minus[1], depth + 1) === 'int') ? 'int' : undefined; }
            return typeOf (region, line, inner, depth + 1);
        }
        const call = /^((?:this|Precise|base)\.)?([A-Za-z_]\w*)\(/.exec (m);
        if ((call !== null) && (csharpHelperCallEnd (m, call[0].length - 1) === m.length - 1)) {
            const name = call[2];
            if (call[1] === 'base.') return stringCalls.includes (name) ? 'string' : undefined;
            if (call[1] === 'this.') { if (returnsOf (name, stringCalls, [ 'string', 'string?' ])) return 'string'; if (returnsOf (name, nullableBoolCalls, [ 'bool?' ])) return 'bool?'; return undefined; }
            return undefined;
        }
        for (const tail of m.matchAll (/\.(?:PadLeft|PadRight|Substring|ToLower|ToUpper|ToLowerInvariant|ToUpperInvariant|Trim|TrimStart|TrimEnd)\(/g)) {
            if (csharpHelperCallEnd (m, tail.index + tail[0].length - 1) !== m.length - 1) continue;
            if (/^\([A-Za-z_]\w* as String\)$/.test (m.substring (0, tail.index))) return 'string';
        }
        if (/^String\.Join\(/.test (m) && (csharpHelperCallEnd (m, 11) === m.length - 1)) return 'string';
        return undefined;
    };
    const objectConcats = new Set<string> ();
    const banned = new Set<string> ();
    let objectListAt: { region: any, line: number } | undefined = undefined;
    const objectConcatContextsBad = (text: string): string | undefined => {
        for (const e of objectConcats) {
            let at = text.indexOf (e);
            while (at >= 0) {
                const before = csharpHelperMaskLine (text.substring (0, at)).trimEnd ();
                const after = csharpHelperMaskLine (text.substring (at + e.length)).trimStart ();
                let ok = (/(?<![=!<>])=$/.test (before) && !/\bvar[ ]+[A-Za-z_]\w*[ ]*=$/.test (before)) || /\breturn$/.test (before) || /\(string\)$/.test (before) || /\+$/.test (before);
                if (!ok && before.endsWith ('(') && !/[\w.]\($/.test (before) && /^\+ /.test (after)) ok = true;
                const adder = /(?<![\w.])([A-Za-z_]\w*)\.Add\($/.exec (before);
                if (!ok && (adder !== null) && /^\)/.test (after) && (objectListAt !== undefined)) {
                    const d = csharpHelperReceiverType (objectListAt.region, adder[1], objectListAt.line, objectListAt.region.params);
                    ok = (d !== undefined) && (d.kind === 'local') && [ 'List<object>', 'IList<object>' ].includes (d.type.replace (/\s+/g, ''));
                }
                if (!ok) return e;
                at = text.indexOf (e, at + 1);
            }
        }
        return undefined;
    };
    const nonNullMemo = new Map<string, boolean> ();
    const nonNullStringLocal = (region: CsharpRegion, name: string, depth: number): boolean => {
        const key = region.start + ':' + name;
        if (nonNullMemo.has (key)) return nonNullMemo.get (key);
        nonNullMemo.set (key, false); // a cycle reads unproven
        let ok = !region.bound.has (name) && (region.params[name] === undefined) && (depth < 6);
        const write = new RegExp ('(?<![\\w.])' + name + '[ ]*(=(?![=>])|\\+=|-=|\\?\\?=|\\+\\+|--)|\\b(?:ref|out)[ ]+' + name + '\\b|(?<![\\w.])' + name + '[ ]*--|\\+\\+[ ]*' + name + '\\b');
        for (let k = region.start + 1; ok && (k < region.end); k++) {
            const l = region.lines[k];
            if (!write.test (l)) continue;
            const m = new RegExp ('^[ ]*(?:object[ ]+)?' + name + '[ ]*=[ ]*(.*);[ ]*$').exec (l);
            if (m === null) { ok = false; break; }
            const value = lines[k].substring (m.index + l.length - l.trimStart ().length).replace (/^[^=]*=[ ]*/, '').replace (/;[ ]*$/, '');
            ok = nonNullString (region, k, value, name, depth + 1);
        }
        nonNullMemo.set (key, ok);
        return ok;
    };
    const openThrough = (region: CsharpRegion, from: number, to: number): boolean => {
        let depth = 0;
        for (let k = from + 1; k < to; k++) { for (const ch of region.lines[k]) { if (ch === '{') depth++; if ((ch === '}') && (--depth < 0)) return false; } }
        return true;
    };
    const writesName = (l: string, name: string) => new RegExp ('(?<![\\w.])' + name + '[ ]*(=(?![=>])|\\+=|-=|\\?\\?=|\\+\\+|--)|\\b(?:ref|out)[ ]+' + name + '\\b|\\+\\+[ ]*' + name + '\\b').test (l);
    const laterWritesNonNull = (region: CsharpRegion, name: string, line: number, depth: number): boolean => {
        for (let k = line + 1; k < region.end; k++) {
            if (!writesName (region.lines[k], name)) continue;
            const m = new RegExp ('^[ ]*' + name + '[ ]*=[ ]*(.*);[ ]*$').exec (region.lines[k]);
            if (m === null) return false;
            const value = lines[k].trim ().replace (/^[A-Za-z_]\w*[ ]*=[ ]*/, '').replace (/;[ ]*$/, '');
            if (!nonNullString (region, k, value, name, depth + 1)) return false;
        }
        return true;
    };
    const nullGuarded = (region: CsharpRegion, name: string, line: number, depth = 0): boolean => {
        if ((depth > 6) || !laterWritesNonNull (region, name, line, depth)) return false;
        for (let k = line - 1; k > region.start; k--) {
            const l = region.lines[k].trim ();
            if (writesName (region.lines[k], name)) return false;
            if ((l === `if ((${name} != null))`) && ((region.lines[k + 1] ?? '').trim () === '{') && openThrough (region, k + 1, line)) return true;
            if ((l === `if ((${name} == null))`) && ((region.lines[k + 1] ?? '').trim () === '{')
                    && /^(throw|return)\b/.test ((region.lines[k + 2] ?? '').trim ()) && ((region.lines[k + 3] ?? '').trim () === '}') && openThrough (region, k + 3, line)) return true;
        }
        return false;
    };
    const nonNullStringAt = (region: CsharpRegion, name: string, line: number, depth: number): boolean => {
        if (region.bound.has (name) || (region.params[name] !== undefined) || (depth > 6) || !laterWritesNonNull (region, name, line, depth)) return false;
        for (let k = line - 1; k > region.start; k--) {
            const l = region.lines[k];
            if (!writesName (l, name) && !new RegExp ('^[ ]*object[ ]+' + name + '[ ]*=').test (l)) continue;
            if (/=>/.test (l)) return false;
            const m = new RegExp ('^[ ]*(?:object[ ]+)?' + name + '[ ]*=[ ]*(.*);[ ]*$').exec (l);
            if ((m === null) || !openThrough (region, k, line)) return false;
            const value = lines[k].trim ().replace (/^(?:object[ ]+)?[A-Za-z_]\w*[ ]*=[ ]*/, '').replace (/;[ ]*$/, '');
            return nonNullString (region, k, value, '\u0000', depth + 1) || ((typeOf (region, k, value, depth + 1) === 'string') && nullGuarded (region, name, line));
        }
        return false;
    };
    const singleWriteNonNull = (region: CsharpRegion, name: string, depth: number): boolean => {
        if (region.bound.has (name) || (region.params[name] !== undefined) || (depth > 6)) return false;
        const decls = region.declarations.filter ((x) => x.name === name);
        let writes = 0;
        for (let k = region.start + 1; k < region.end; k++) if (writesName (region.lines[k], name)) writes++;
        if ((decls.length !== 1) || (writes !== 1) || (decls[0].value === undefined)) return false;
        return nonNullString (region, decls[0].line, lines[decls[0].line].replace (/^[^=]*=[ ]*/, '').replace (/;[ ]*(?:\/\/.*)?$/, ''), '\u0000', depth + 1);
    };
    const optionTupleNonNull = (region: CsharpRegion, name: string, depth: number): boolean => {
        if (region.bound.has (name) || (region.params[name] !== undefined) || (depth > 6)) return false;
        const writeLines = [];
        for (let k = region.start + 1; k < region.end; k++) if (writesName (region.lines[k], name)) writeLines.push (k);
        if ((writeLines.length !== 1) || !new RegExp ('^[ ]*(?:\\(string\\?, object\\)|IList<object>|List<object>|var)[ ]+' + name + '[ ]*=').test (region.lines[writeLines[0]])) return false;
        const decls = [ { line: writeLines[0] } ];
        const text = lines[decls[0].line].replace (/^[^=]*=[ ]*/, '').replace (/;[ ]*(?:\/\/.*)?$/, '').replace (/^\(IList<object>\)/, '').trim ();
        const m = csharpHelperMaskLine (text);
        const call = /^this\.(handleOptionStringAndParams2?)\(/.exec (m);
        if ((call === null) || ownMember (call[1]) || (ownReturns[call[1]] !== undefined) || (csharpHelperCallEnd (m, call[0].length - 1) !== m.length - 1)) return false;
        const args = [];
        let from = call[0].length - 1;
        let at = csharpHelperTopLevelComma (m, from, m.length - 1);
        while (at !== undefined) { args.push (text.substring (from + 1, at)); from = at; at = csharpHelperTopLevelComma (m, at, m.length - 1); }
        args.push (text.substring (from + 1, m.length - 1));
        return (args.length === ((call[1] === 'handleOptionStringAndParams') ? 4 : 5)) && nonNullString (region, decls[0].line, args[args.length - 1], '\u0000', depth + 1);
    };
    const nonNullString = (region: CsharpRegion, line: number, text: string, self: string, depth: number): boolean => {
        const t = text.trim ();
        const m = csharpHelperMaskLine (t);
        if (depth > 8) return false;
        if (/^"(?:[^"\\]|\\.)*"$/.test (t) || (t === self) || objectConcats.has (t)) return true;
        if (/^[A-Za-z_]\w*$/.test (t)) {
            if (region.bound.has (t)) return false;
            const d = csharpHelperReceiverType (region, t, line, region.params);
            if (d === undefined) return false;
            if ((d.type === 'string') || (d.type === 'string?')) return nullGuarded (region, t, line) || ((d.kind === 'local') && singleWriteNonNull (region, t, depth + 1));
            return (d.kind === 'local') && (d.type === 'object') && (nonNullStringLocal (region, t, depth + 1) || nonNullStringAt (region, t, line, depth + 1));
        }
        const item = /^\(*(?:\(string\)\(?)?([A-Za-z_]\w*)(?:\.Item1|\[0\]| != null && 0 < \1\.Count \? \1\[0\] : null)\)*$/.exec (t);
        if (item !== null) return optionTupleNonNull (region, item[1], depth + 1);
        if (wrapped (m)) {
            const parts = plusOperands (m.slice (1, -1), t.slice (1, -1));
            if ((parts !== undefined) && (parts.length === 2)) return [ 0, 1 ].some ((n) => typeOf (region, line, parts[n], depth + 1) === 'string');
            return nonNullString (region, line, t.slice (1, -1), self, depth + 1);
        }
        const call = /^((?:this\.)?[A-Za-z_]\w*)\(/.exec (m);
        if ((call === null) || (csharpHelperCallEnd (m, call[0].length - 1) !== m.length - 1)) return false;
        const open = call[0].length - 1;
        const comma = csharpHelperTopLevelComma (m, open, m.length - 1);
        if (call[1] === 'add') return (comma !== undefined) && nonNullString (region, line, t.substring (open + 1, comma), self, depth + 1);
        if ((call[1] === 'this.numberToString') && (comma === undefined) && !ownMember ('numberToString') && (ownReturns['numberToString'] === undefined)) {
            const arg = t.substring (open + 1, m.length - 1).trim ();
            if (!/^[A-Za-z_]\w*$/.test (arg) || region.bound.has (arg)) return false;
            const d = csharpHelperReceiverType (region, arg, line, region.params);
            return (d !== undefined) && nullGuarded (region, arg, line);
        }
        if ([ 'this.binaryToBase16', 'this.intToBase16' ].includes (call[1]) && (comma === undefined) && !ownMember (call[1].slice (5)) && (ownReturns[call[1].slice (5)] === undefined)) return true;
        const arity = { 'this.safeString': 3, 'this.safeString2': 4 }[call[1]];
        if (arity !== undefined) {
            const args = [];
            let from = open;
            let at = comma;
            while (at !== undefined) { args.push (t.substring (from + 1, at)); from = at; at = csharpHelperTopLevelComma (m, at, m.length - 1); }
            args.push (t.substring (from + 1, m.length - 1));
            return (args.length === arity) && /^"(?:[^"\\]|\\.)*"$/.test (args[arity - 1].trim ());
        }
        return false;
    };
    const atom = (t: string) => {
        const s = t.trim ();
        const m = csharpHelperMaskLine (s);
        if (wrapped (m) || /^"(?:[^"\\]|\\.)*"$/.test (s) || /^[\w.]+$/.test (m)) return s;
        const call = /^[\w.]+\(/.exec (m);
        if ((call !== null) && (csharpHelperCallEnd (m, call[0].length - 1) === m.length - 1)) return s;
        return '(' + s + ')';
    };
    const rewrite = (region: CsharpRegion, line: number, text: string): string | undefined => {
        const m = csharpHelperMaskLine (text);
        const calls = [ ...m.matchAll (/(?<![A-Za-z0-9_.])(add|isEqual|isTrue)\(/g) ].reverse ();
        for (const c of calls) {
            const open = c.index + c[0].length - 1;
            const close = csharpHelperCallEnd (m, open);
            if (close === undefined) continue;
            const comma = csharpHelperTopLevelComma (m, open, close);
            let out: string | undefined = undefined;
            if (c[1] === 'isTrue') {
                if (comma !== undefined) continue;
                const arg = text.substring (open + 1, close);
                const ty = typeOf (region, line, arg);
                if (ty === 'bool') out = atom (arg); else if (ty === 'bool?') out = `(${atom (arg)} == true)`;
            } else {
                if ((comma === undefined) || (csharpHelperTopLevelComma (m, comma, close) !== undefined)) continue;
                const a = text.substring (open + 1, comma).trim ();
                const b = text.substring (comma + 1, close).trim ();
                const ta = typeOf (region, line, a);
                if (c[1] === 'add') {
                    if (ta === 'string') out = `(${atom (a)} + ${atom (b)})`;
                    else if ((ta === 'objstring') && (typeOf (region, line, b) === 'objstring') && !banned.has (`((string)${atom (a)} + (string)${atom (b)})`)) {
                        out = `((string)${atom (a)} + (string)${atom (b)})`;
                        objectConcats.add (out);
                    }
                    else if ((ta === 'objstring') && (typeOf (region, line, b) === 'string') && !banned.has (`(${atom (a)} + ${atom (b)})`)) { out = `(${atom (a)} + ${atom (b)})`; objectConcats.add (out); }
                } else {
                    const tb = typeOf (region, line, b);
                    const literal = (x: string) => /^"(?:[^"\\]|\\.)*"$/.test (x) || /^-?[0-9]+$/.test (x) || /^(true|false)$/.test (x);
                    if (literal (a) && literal (b)) continue;
                    if (((ta === 'string') && (tb === 'string')) || ((ta === 'int') && (tb === 'int'))) out = `(${atom (a)} == ${atom (b)})`;
                    else if ([ 'nint', 'int' ].includes (ta) && [ 'nint', 'int' ].includes (tb) && (ta === 'nint')) out = `(${atom (a)} == ${atom (b)})`;
                    else if ([ 'nint', 'string', 'bool?' ].includes (ta) && (b === 'null') && !/^"/.test (a)) out = `(${atom (a)} == null)`;
                    else if ((ta === 'bool?' || ta === 'bool') && /^(true|false)$/.test (b)) out = `(${atom (a)} == ${b})`;
                }
            }
            if (out === undefined) continue;
            return text.substring (0, c.index) + out + text.substring (close + 1);
        }
        return undefined;
    };
    return csharpLinePass (content, false, (region, line, masked, i) => {
        if (region.bound === undefined) regionNames (region);
        if (!/(?<![A-Za-z0-9_.])(add|isEqual|isTrue)\(/.test (masked) || /['@$]/.test (masked) || /^[ ]*(\/\/|\*|\/\*)/.test (masked)) return undefined;
        const comment = masked.indexOf ('//');
        let code = (comment < 0) ? lines[i] : lines[i].slice (0, comment);
        const fixpoint = (text: string) => { let next = rewrite (region, i, text); let guard = 0; while ((next !== undefined) && (guard++ < 200)) { text = next; next = rewrite (region, i, text); } return text; };
        const original = code;
        banned.clear ();
        objectListAt = { region, line: i };
        code = fixpoint (code);
        for (let round = 0; round < 20; round++) { const bad = objectConcatContextsBad (code); if (bad === undefined) break; banned.add (bad); code = fixpoint (original); }
        if (objectConcatContextsBad (code) !== undefined) code = original;
        const out = code + ((comment < 0) ? '' : lines[i].slice (comment));
        if (out === lines[i]) return undefined;
        lines[i] = out;
        return out;
    });
}
export function stringAddEqualityTruthSelfTest (): string[] {
    const problems: string[] = [];
    const wrap = (body: string) => 'namespace ccxt;\npublic partial class t : Exchange\n{\n    public virtual object f(object a, string b, string? c)\n    {\n'
        + body.split ('\n').map ((l) => '        ' + l).join ('\n') + '\n    }\n}\n';
    const check = snippetChecker (problems, 'string add equality truth self', (body) => csharpStringAddEqualityTruth (wrap (body)), csharpStringAddEqualityTruth);
    check ('string param left', 'object q = add(b, a);', 'object q = (b + a);');
    const enc = snippetChecker (problems, 'string encode call args', (body) => csharpStringEncodeIdentity (wrap (body)));
    enc ('literal', 'object q = this.encode("x");', 'object q = "x";');
    enc ('numberToString', 'object q = this.encode(this.numberToString(a));', 'object q = this.numberToString(a);');
    enc ('string concat', 'object q = this.encode(((b + c) + b));', 'object q = ((b + c) + b);');
    enc ('ToUpper of a credential', 'object q = this.encode(this.secret.ToUpper());', 'object q = this.secret.ToUpper();');
    enc ('object param keeps encode', 'object q = this.encode(a);', 'object q = this.encode(a);');
    enc ('object concat keeps encode', 'object q = this.encode((b + a));', 'object q = this.encode((b + a));');
    enc ('untyped call keeps encode', 'object q = this.encode(this.hash(b));', 'object q = this.encode(this.hash(b));');
    enc ('hex digest into hmac', 'object q = this.hmac(this.encode(this.hash(b, sha256, "hex")), c, sha256);', 'object q = this.hmac(this.hash(b, sha256, "hex"), c, sha256);');
    enc ('binary digest into hmac keeps encode', 'object q = this.hmac(this.encode(this.hash(b, sha256, "binary")), c);', 'this.hmac(this.encode(this.hash(b, sha256, "binary")), c)');
    enc ('hex digest outside hmac keeps encode', 'object q = this.encode(this.hash(b, sha256, "hex"));', 'object q = this.encode(this.hash(b, sha256, "hex"));');
    check ('base string call left', 'return ((string?)((object)(add(add(base.safeCurrencyCode(a), \".\"), c))));', 'return ((string?)((object)(((base.safeCurrencyCode(a) + \".\") + c))));');
    check ('base untyped call left keeps helper', 'return add(base.safeValue(a, \"k\"), c);', 'return add(base.safeValue(a, \"k\"), c);');
    check ('binaryToBase16 box accumulates natively', 'object h = this.binaryToBase16(a);\nobject d = add(add(h, \"00\"), this.intToBase16(a));\nd = add(d, \"01\");', 'd = (d + \"01\");');
    check ('uuid5 string result left', 'string? q = this.uuid5(c, "x");\nobject d = add(this.uuid5(c, "y"), "-");', '(this.uuid5(c, "y") + "-")');
    check ('implodeHostname box keeps helper', 'object u = this.implodeHostname(a);\nobject d = add(u, \"/x\");', 'add(u, \"/x\")');
    check ('string? chain', 'object q = add(add(c, "-"), a);', '((c + "-") + a)');
    check ('object param left keeps helper', 'object q = add(a, "x");', 'add(a, "x")');
    check ('object literal-initialised local', 'object x = "/";\nx = add(x, b);', 'x = (x + b);');
    check ('object local safeString without default keeps helper', 'object y = this.safeString(a, "k");\nobject z = add(y, b);', 'add(y, b)');
    check ('object local safeString with literal default', 'object w = this.safeString(a, "k", "d");\nreturn add(add(w, ":"), b);', 'return ((w + ":") + b);');
    check ('object-left concat in a ternary keeps helper', 'object w = "d";\nobject t = a == null ? add(w, c) : 5;', 'add(w, c)');
    check ('object-left concat as an argument keeps helper', 'object w = "d";\nthis.f(add(w, c));', 'this.f(add(w, c))');
    check ('object-left concat into var keeps helper', 'object w = "d";\nvar t = add(w, c);', 'var t = add(w, c);');
    check ('object left with object right keeps helper', 'object w = "d";\nobject t = add(w, a);', 'add(w, a)');
    check ('null-guarded numberToString write', 'object id = null;\nif ((a != null))\n{\n    id = this.numberToString(a);\n    if ((b != null))\n    {\n        id = add(id, ("-" + b));\n    }\n}', 'id = (id + ("-" + b));');
    check ('loop write after the read keeps helper', 'object x = "a";\nwhile (true)\n{\n    object y = add(x, b);\n    x = null;\n}', 'add(x, b)');
    check ('unguarded numberToString keeps helper', 'object id = this.numberToString(a);\nobject z = add(id, b);', 'add(id, b)');
    check ('throw-guarded safeString local', 'object u = this.safeString(a, "x");\nif ((u == null))\n{\n    throw new Exception("x");\n}\nobject w = add(u, "/");', 'object w = (u + "/");');
    check ('for counter equality', 'int n = 3;\nfor (int i = 0; i < n; i++)\n{\n    if (isEqual(i, ((n - 1)))) {}\n}', 'if ((i == ((n - 1)))) {}');
    check ('lambda-bound counter keeps helper', 'int n = 3;\nFunc<object, object> g = (i) => isEqual(i, (n - 1));', 'isEqual(i, (n - 1))');
    check ('object vs int literal keeps helper', 'if (isEqual(a, 0)) {}', 'isEqual(a, 0)');
    check ('string call vs literal', 'if (isEqual(this.numberToString(a), "0")) {}', '(this.numberToString(a) == "0")');
    check ('bool? safeBool vs literal', 'if (isEqual(this.safeBool(a, "k"), true)) {}', '(this.safeBool(a, "k") == true)');
    check ('isTrue on bool? call', 'if (isTrue(this.safeBool(a, "k"))) {}', 'if ((this.safeBool(a, "k") == true)) {}');
    check ('isTrue on object keeps helper', 'if (isTrue(a)) {}', 'isTrue(a)');
    check ('option string tuple literal default', 'IList<object> q = null;\n(string?, object) mVariable = this.handleOptionStringAndParams2(a, \"f\", \"method\", \"spotMethod\", \"/t\");\nstring? sm = mVariable.Item1;\nobject m = sm;\nobject r = add(add(m, \":\"), b);', '((m + \":\") + b)');
    check ('option string holder (pre-tuple) literal default', 'IList<object> hVariable = (IList<object>)this.handleOptionStringAndParams2(a, \"f\", \"method\", \"spotMethod\", \"/t\");\nstring? sm = ((string)(hVariable != null && 0 < hVariable.Count ? hVariable[0] : null));\nobject m = sm;\nobject r = add(add(m, \":\"), b);', '((m + \":\") + b)');
    check ('option string holder (pre-tuple) null default keeps helper', 'IList<object> hVariable = (IList<object>)this.handleOptionStringAndParams(a, \"f\", \"method\", c);\nstring? sm = (string)hVariable[0];\nobject m = sm;\nobject r = add(m, b);', 'add(m, b)');
    check ('option string tuple null default keeps helper', '(string?, object) mVariable = this.handleOptionStringAndParams(a, \"f\", \"method\", c);\nobject m = mVariable.Item1;\nobject r = add(m, b);', 'add(m, b)');
    check ('object concat as List<object>.Add argument', 'List<object> xs = new List<object>() {};\nobject w = \"d\";\nxs.Add(add(add(w, \":\"), b));', 'xs.Add(((w + \":\") + b));');
    check ('object concat as object-param Add argument keeps helper', 'object w = \"d\";\na.Add(add(add(w, \":\"), b));', 'a.Add(add(add(w, \":\"), b));');
    check ('own string member shadow keeps helper', 'object q = add(this.id, a);\n    }\n    public object id;\n    public void g()\n    {', 'add(this.id, a)');
    const tests = csharpStringAddEqualityTruth ('namespace Tests;\npublic partial class t\n{\n    public void f(string b)\n    {\n        object q = add(b, 1);\n    }\n}\n');
    if (!tests.includes ('add(b, 1)')) problems.push ('string add equality truth self tests namespace rewritten');
    return problems;
}
function csharpTwoArgCallPass (content: string, helper: string, emit: (region: CsharpRegion, line: number, call: { start: number, close: number, masked: string, a: string, b: string, aText: string, bText: string }) => string | undefined): string {
    const needle = helper + '(';
    if (!content.includes (needle) || /^namespace Tests;/m.test (content)) { return content; }
    const hasHelperRe = new RegExp ('\\b' + helper + '\\(');
    if (!hasHelperRe.test (content)) { return content; }
    const calls = new RegExp ('(?<![A-Za-z_.])' + helper + '\\(', 'g');
    return csharpLinePass (content, false, (region, original, masked, i) => {
        if (!masked.includes (needle) || !hasHelperRe.test (masked)) return undefined;
        const edits = [];
        calls.lastIndex = 0;
        let m;
        while ((m = calls.exec (masked)) !== null) {
            const open = m.index + m[0].length - 1;
            const close = csharpHelperCallEnd (masked, open);
            if (close === undefined) continue;
            if (edits.some ((e) => (m.index < e.end) && (close >= e.start))) continue;
            const comma = csharpHelperTopLevelComma (masked, open, close);
            if ((comma === undefined) || (csharpHelperTopLevelComma (masked, comma, close) !== undefined)) continue;
            const text = emit (region, i, { start: m.index, close, masked, a: masked.substring (open + 1, comma).trim (), b: masked.substring (comma + 1, close).trim (),
                aText: original.substring (open + 1, comma).trim (), bText: original.substring (comma + 1, close).trim () });
            if (text !== undefined) edits.push ({ start: m.index, end: close + 1, text });
        }
        if (edits.length === 0) return undefined;
        let out = original;
        for (const e of edits.sort ((a, b) => b.start - a.start)) out = out.substring (0, e.start) + e.text + out.substring (e.end);
        return out;
    });
}
function csharpTypedBindings (region: CsharpRegion, name: string, pair = false): Set<string> {
    const typed = new RegExp ('([A-Za-z_][\\w<>?.\\[\\]]*' + (pair ? '(?:, object>)?' : '') + ')[ ]+' + name + '\\b(?=[ ]*(?:=[^=]|;|\\)|,|in\\b))', 'g');
    const seen = new Set<string> ();
    for (let k = region.start; k < region.end; k++) { for (const m of region.lines[k].matchAll (typed)) { if (![ 'return', 'throw', 'else', 'case', 'await', 'new', 'in' ].includes (m[1])) seen.add (m[1]); } }
    return seen;
}
function csharpRebinds (region: CsharpRegion, name: string, refOut = true): boolean {
    const lambda = new RegExp ('\\((?:[ ]*[A-Za-z_]\\w*[ ]*,)*[ ]*' + name + '[ ]*(?:,[ ]*[A-Za-z_]\\w*[ ]*)*\\)[ ]*=>');
    const sink = new RegExp ('\\b(?:ref|out)[ ]+' + name + '\\b');
    return region.lines.slice (region.start, region.end).some ((l) => lambda.test (l) || (refOut && sink.test (l)));
}
function snippetSuite (label: string, pass: (text: string) => string, wrap: (body: string) => string, cases: [string, string, string][], keeps: [string, string][], tail: number, idempotent: boolean, tests: string, testsProblem: string): string[] {
    const problems = snippetCaseProblems (label, pass, wrap, cases, keeps, tail, idempotent);
    if (pass (tests) !== tests) problems.push (testsProblem);
    return problems;
}
export function csharpDeclaredGetValue (content: string): string {
    const dictFields = [ 'features', 'userAgents', 'has', 'timeframes', 'precision', 'markets', 'markets_by_id', 'currencies_by_id', 'options', 'balance', 'tickers', 'fundingRates', 'bidsasks', 'trades', 'ohlcvs', 'events' ];
    const listFields = [ 'symbols', 'codes', 'ids' ];
    const dictTypes = [ 'Dictionary<string,object>', 'IDictionary<string,object>', 'ConcurrentDictionary<string,object>', 'ccxt.pro.IOrderBook', 'ccxt.pro.IOrderBook?', 'IDictionary<string,List<object>>' ];
    const listTypes = [ 'List<object>', 'IList<object>', 'IReadOnlyList<object>', 'List<Dictionary<string, object>>', 'IList<Int64>', 'List<Int64>', 'ccxt.pro.IBids', 'ccxt.pro.IAsks', 'ccxt.pro.IOrderBookSide' ];
    return csharpTwoArgCallPass (content, 'getValue', (region, i, { start: at, close, masked: line, a: r, b: keyMask, bText: k }) => {
        const { start, params, declarations, lines: masked } = region;
        const onlyBinding = (name: string, type: string) => [ ...csharpTypedBindings (region, name) ].every ((t) => [ type.split (' ').pop (), 'ref', 'out' ].includes (t)) && !csharpRebinds (region, name, false);
        const declared = (name: string) => (/^[A-Za-z_]\w*$/.test (name) ? csharpHelperReceiverType (region, name, i, params) : undefined);
        const intName = (name: string) => (params[name] === undefined) && onlyBinding (name, 'int')
            && (declarations.some ((d) => (d.name === name) && (d.line < i)) || masked.some ((l, j) => (j > start) && (j <= i) && new RegExp ('\\bfor[ ]*\\([ ]*int[ ]+' + name + '[ ]*=').test (l)));
        const intIndex = (text: string) => {
            if (/^\d{1,9}$/.test (text) || (/^[A-Za-z_]\w*$/.test (text) && intName (text))) return true;
            if (!/^[\w ()+-]+$/.test (text) || !/[+-]/.test (text) || !text.startsWith ('(')) return false;
            const names = text.match (/[A-Za-z_]\w*/g) ?? [];
            return (names.length > 0) && names.every ((x) => intName (x)) && !/\b\d{10,}\b/.test (text);
        };
        const field = /^this\.([A-Za-z_]\w*)$/.exec (r);
        const local = (field === null) ? declared (r) : undefined;
        const rType = (field !== null) ? (dictFields.includes (field[1]) ? 'dict' : (listFields.includes (field[1]) ? 'list' : undefined))
            : ((local === undefined) ? undefined : (dictTypes.includes (local.type.replace (/\s+/g, '')) ? 'dict'
                : (listTypes.includes (local.type) ? 'list' : ([ 'string', 'string?' ].includes (local.type) ? 'string' : undefined))));
        if ((rType === undefined) || ((field === null) && !onlyBinding (r, local.type))) return undefined;
        if (rType === 'dict') {
            const literal = /^"[ ]*"$/.test (keyMask);
            const key = literal ? undefined : declared (keyMask);
            if (literal || ((key !== undefined) && (key.type === 'string'))) {
                return dictionaryGetValue (r, k, literal ? 'literal' : 'string');
            } else if ((key !== undefined) && ((key.type === 'object') || (key.type === 'string?')) && onlyBinding (keyMask, key.type)) {
                return dictionaryGetValue (r, k, key.type);
            } else {
                const element = /^([A-Za-z_]\w*)\[([A-Za-z_]\w*)\]$/.exec (keyMask);
                const list = (element === null) ? undefined : declared (element[1]);
                if ((list !== undefined) && listTypes.includes (list.type) && onlyBinding (element[1], list.type) && intName (element[2])) { return dictionaryGetValue (r, k, 'object'); }
            }
        } else if (rType === 'list') {
            const fallback = ((local !== undefined) && ((local.type === 'IList<Int64>') || (local.type === 'List<Int64>'))) ? '(Int64?)null' : 'null';
            if (intIndex (keyMask)) return `(${r} != null && ${k} < ${r}.Count ? ${r}[${k}] : ${fallback})`;
        } else if (/^\d{1,9}$/.test (keyMask) || intName (keyMask)) {
            const after = line.substring (close + 1);
            if (/^\)*[ ]+is[ ]+"/.test (after) || (/isEqual\($/.test (line.substring (0, at)) && /^[ ]*,/.test (after))) return `(${r} != null ? ${r}[${k}].ToString() : null)`;
        }
        return undefined;
    });
}
function dictionaryGetValue (r: string, k: string, keyType: string): string {
    const sk = (keyType === 'object') ? `(string)${k}` : k;
    return (keyType === 'literal') ? `(${r} != null && ${r}.ContainsKey(${k}) ? ${r}[${k}] : null)` : `(${r} != null && ${k} != null && ${r}.ContainsKey(${sk}) ? ${r}[${sk}] : null)`;
}
function snippetCaseProblems (label: string, pass: (text: string) => string, wrap: (body: string) => string, cases: [string, string, string][], keeps: [string, string][], tail: number, idempotent = true): string[] {
    const problems: string[] = [];
    for (const [ name, body, expected ] of cases) {
        const out = pass (wrap (body));
        if (!out.includes (expected)) problems.push (`${label}: ${name}: ${out.slice (-tail)}`);
        if (idempotent && (pass (out) !== out)) problems.push (`${label}: ${name}: not idempotent`);
    }
    for (const [ name, body ] of keeps) { const out = pass (wrap (body)); if (out !== wrap (body)) problems.push (`${label} keeps ${name}: ${out.slice (-tail)}`); }
    return problems;
}
function declaredGetValueSelfTest (): string[] {
    const wrap = (body: string, ns = 'ccxt') => `namespace ${ns};\npublic partial class t : Exchange\n{\n    public virtual object f(object key, string s, IDictionary<string, object> d, ccxt.pro.IOrderBook ob)\n    {\n${body}\n    }\n}\n`;
    const cases: [string, string, string][] = [
        [ 'base dict field + literal', '        object a = getValue(this.userAgents, "chrome");', '(this.userAgents != null && this.userAgents.ContainsKey("chrome") ? this.userAgents["chrome"] : null)' ],
        [ 'object key casts like the helper', '        object a = getValue(this.balance, key);', '(this.balance != null && key != null && this.balance.ContainsKey((string)key) ? this.balance[(string)key] : null)' ],
        [ 'string key on a param dict', '        object a = getValue(d, s);', '(d != null && s != null && d.ContainsKey(s) ? d[s] : null)' ],
        [ 'order book receiver', '        object a = getValue(ob, "nonce");', '(ob != null && ob.ContainsKey("nonce") ? ob["nonce"] : null)' ],
        [ 'list field + int loop index', '        for (int i = 0; i < 3; i++)\n        {\n            object a = getValue(this.symbols, i);\n        }', '(this.symbols != null && i < this.symbols.Count ? this.symbols[i] : null)' ],
        [ 'int expression index', '        List<object> xs = new List<object>() {};\n        int n = xs.Count;\n        object a = getValue(xs, (n - 1));', '(xs != null && (n - 1) < xs.Count ? xs[(n - 1)] : null)' ],
        [ 'string char compared', '        string? c = null;\n        if ((getValue(c, 0) is "-")) { }', '((c != null ? c[0].ToString() : null) is "-")' ],        [ 'list element key on a dict field', '        List<object> ks = new List<object>(this.markets.Keys);\n        for (int i = 0; i < ks.Count; i++)\n        {\n            object a = getValue(this.markets, ks[i]);\n        }', '(this.markets != null && ks[i] != null && this.markets.ContainsKey((string)ks[i]) ? this.markets[(string)ks[i]] : null)' ],
        [ 'nullable order book local', '        ccxt.pro.IOrderBook? b = null;\n        object a = getValue(b, "asks");', '(b != null && b.ContainsKey("asks") ? b["asks"] : null)' ],
    ];
    const keeps: [string, string][] = [
        [ 'object receiver', '        object o = null;\n        object a = getValue(o, "k");' ],
        [ 'object index on a list', '        List<object> xs = new List<object>() {};\n        object i = 0;\n        object a = getValue(xs, i);' ],
        [ 'string char not compared', '        string? c = null;\n        object a = getValue(c, 0);' ],
        [ 'unknown field', '        object a = getValue(this.fees, "trading");' ],
        [ 'object list element key', '        object ks = null;\n        int i = 0;\n        object a = getValue(this.markets, ks[i]);' ],
        [ 'Int64 expression index', '        List<object> xs = new List<object>() {};\n        Int64 n = 2;\n        object a = getValue(xs, (n - 1));' ],
    ];
    return snippetSuite ('declared get value self test', csharpDeclaredGetValue, wrap, cases, keeps, 400, false, wrap ('        object a = getValue(this.userAgents, "chrome");', 'Tests'), 'declared get value self test tests namespace changed');
}
function csharpRegionEdits (content: string, trigger: RegExp, body: (r: { start: number, end: number, params: any, lines: string[], masked: string[], set: (i: number, next: string) => void, region: () => CsharpRegion }) => void): string {
    if (!trigger.test (content) || /^namespace Tests\b/m.test (content)) { return content; }
    const state = csharpGetPassCache (content, false);
    const lines = state.lines.slice ();
    const masked = state.masked.slice ();
    let changed = false;
    let curRegionDirty = false;
    const set = (i: number, next: string) => { if (next !== lines[i]) { lines[i] = next; masked[i] = csharpHelperMaskLine (next); changed = true; curRegionDirty = true; } };
    for (const r of state.basic!) {
        const { start, end, params } = r;
        curRegionDirty = false;
        let cachedRegion: CsharpRegion | undefined = { start, end, params, declarations: r.declarations, lines: masked };
        const region = () => {
            if (curRegionDirty || cachedRegion === undefined) {
                cachedRegion = { start, end, params, declarations: csharpRegionDeclarations (masked, start, end), lines: masked };
                curRegionDirty = false;
            }
            return cachedRegion;
        };
        body ({ start, end, params, lines, masked, set, region });
    }
    return changed ? csharpNativeArithmetic (lines.join ('\n')) : content;
}
export function csharpObjectNumericLocalRetype (content: string): string {
    const compare = [ 'isLessThan', 'isGreaterThan', 'isLessThanOrEqual', 'isGreaterThanOrEqual', 'isEqual' ];
    const intKinds = [ 'int', 'Int64', 'Int64?' ];
    return csharpRegionEdits (content, /(?<![\w.])(?:postFixIncrement|prefixUnaryNeg|multiply|divide|this\.sum)\(/, ({ start, end, lines, masked, set, region }) => {
        const nameRe = (name: string) => new RegExp ('(?<![\\w.])' + name + '(?![\\w])', 'g');
        const uses = (name: string, decl: number) => {
            const at: [number, number][] = [];
            for (let i = start + 1; i < end; i++) { if (i === decl || !masked[i].includes (name)) continue; for (const m of masked[i].matchAll (nameRe (name))) at.push ([ i, m.index ]); }
            return at;
        };
        const single = (name: string) => region ().declarations.filter ((d) => d.name === name);
        const typeOf = (name: string, line: number) => {
            const r = region ();
            const sink = new RegExp ('\\b(?:ref|out)[ ]+' + name + '\\b');
            for (let k = start + 1; k < end; k++) if (masked[k].includes (name) && sink.test (masked[k])) return undefined;
            return csharpHelperReceiverType (r, name, line, r.params)?.type;
        };
        for (let i = start + 1; i < end; i++) {
            if (!masked[i].includes ('object ') || !masked[i].includes ('safeInteger')) continue;
            const m = /^[ ]*object ([A-Za-z_]\w*) = \((this\.safeInteger2?\(.*\)) - (\d{1,9})\);[ ]*$/.exec (masked[i]);
            if ((m === null) || (csharpClosingParen (m[2], m[2].indexOf ('(')) !== m[2].length - 1) || (single (m[1]).length !== 1)) continue;
            const ok = uses (m[1], i).every (([ k, col ]) => { const call = enclosingHelperCall (masked[k], col); return (call !== undefined) && (call.arg === m[1]) && [ 'multiply', 'divide' ].includes (call.name) && (call.index <= 1); });
            if (ok) set (i, lines[i].replace ('object ' + m[1] + ' = ', 'Int64? ' + m[1] + ' = '));
        }
        for (let i = start + 1; i < end; i++) {
            if (!masked[i].includes ('object ')) continue;
            const m = /^[ ]*object ([A-Za-z_]\w*) = (\d{1,9});[ ]*$/.exec (masked[i]);
            if ((m === null) || (single (m[1]).length !== 1)) continue;
            const s = m[1];
            let sums = 0;
            const ok = uses (s, i).every (([ k, col ]) => {
                const text = masked[k];
                const write = new RegExp ('^[ ]*' + s + ' = this\\.sum\\(' + s + ', ([A-Za-z_]\\w*)\\);[ ]*$').exec (text);
                if ((write !== null) && (col === text.indexOf (s))) return intKinds.includes (typeOf (write[1], k));
                if ((write !== null) && (col === text.indexOf ('(' + s) + 1)) { sums++; return true; }
                if (new RegExp ('^[ ]*for \\(object [A-Za-z_]\\w* = ' + s + ';').test (text) && (text.indexOf ('= ' + s + ';') + 2 === col)) return true;
                const call = enclosingHelperCall (text, col);
                if ((call === undefined) || (call.arg !== s)) return false;
                if (compare.includes (call.name)) return true;
                if ((call.name === 'this.sum') && (call.index === 0)) {
                    const sum = new RegExp ('this\\.sum\\(' + s + ', ([A-Za-z_]\\w*)\\)').exec (text.slice (col - 9));
                    return (sum !== null) && intKinds.includes (typeOf (sum[1], k));
                }
                return false;
            });
            if (ok && (sums > 0)) set (i, lines[i].replace ('object ' + s + ' = ', 'Int64 ' + s + ' = '));
        }
        for (let i = start + 1; i < end; i++) {
            if (!masked[i].includes ('postFixIncrement')) continue;
            const loop = /^([ ]*)for \(object ([A-Za-z_]\w*) = ([A-Za-z_]\w*); (.*); postFixIncrement\(ref \2\)\)[ ]*$/.exec (masked[i]);
            if ((loop === null) || (masked[i + 1]?.trim () !== '{')) continue;
            const type = typeOf (loop[3], i);
            if (!intKinds.includes (type)) continue;
            const blockEnd = csharpBlockEnd (masked, i + 1, end);
            if (!counterReadsNormalise (masked, i + 2, blockEnd - 1, loop[4], loop[2])) continue;
            set (i, lines[i].replace ('for (object ' + loop[2] + ' = ', 'for (' + type + ' ' + loop[2] + ' = ').replace ('postFixIncrement(ref ' + loop[2] + '))', loop[2] + '++)'));
        }
        for (let i = start + 1; i < end; i++) {
            const m = /^[ ]*object ([A-Za-z_]\w*) = (this\.(?:safeNumber2?|safeFloat)\(.*\));[ ]*$/.exec (masked[i]);
            if ((m === null) || (csharpClosingParen (m[2], m[2].indexOf ('(')) !== m[2].length - 1) || (single (m[1]).length !== 1)) continue;
            const x = m[1];
            const site = 'prefixUnaryNeg(ref ' + x + ')';
            let sites = 0;
            const ok = uses (x, i).every (([ k, col ]) => {
                const text = masked[k];
                const before = text.slice (0, col);
                const after = text.slice (col + x.length);
                if (before.endsWith ('prefixUnaryNeg(ref ')) {
                    const prefix = text.slice (0, col - 'prefixUnaryNeg(ref '.length);
                    const cond = new RegExp ('\\(!\\(' + x + ' == null\\) && [^?:|]*\\) \\? $').test (prefix);
                    if (cond || isNonNullGuarded (masked, start, k, col, x)) { sites++; return true; }
                    return false;
                }
                if (/^[ ]*[!=]= null/.test (after) || /: $/.test (before) && /^;/.test (after)) return true; // ternary else arm
                const call = enclosingHelperCall (text, col);
                return (call !== undefined) && (call.arg === x) && (compare.includes (call.name) || (call.name === 'this.numberToString'));
            });
            if (!ok || (sites === 0)) continue;
            set (i, lines[i].replace ('object ' + x + ' = ', 'double? ' + x + ' = '));
            for (let k = i + 1; k < end; k++) { if (masked[k].includes (site)) set (k, lines[k].split (site).join ('(' + x + ' = -' + x + ')')); }
        }
    });
}
export function objectNumericLocalRetypeSelfTest (): string[] {
    const problems: string[] = [];
    const wrap = (body: string) => 'namespace ccxt;\npublic partial class t : Exchange\n{\n    public virtual object f(object o, IList<object> xs, Int64? limit = null)\n    {\n' + body + '\n    }\n}\n';
    const check = snippetChecker (problems, 'object numeric local retype self', (body) => csharpObjectNumericLocalRetype (wrap (body)));
    check ('page offset -> Int64? twin', '        int maxEntries = 100;\n        object page = (this.safeInteger(o, "p", 1) - 1);\n        Int64? off = this.safeInteger(o, "offset", multiply(page, maxEntries));',
        'Int64? off = this.safeInteger(o, "offset", (page * maxEntries));');
    check ('page read elsewhere keeps object', '        int maxEntries = 100;\n        object page = (this.safeInteger(o, "p", 1) - 1);\n        object a = multiply(page, maxEntries);\n        return page;', 'multiply(page, maxEntries)');
    const chunk = '        Int64? chunkSize = this.safeInteger(this.options, "k", 100);\n        int n = (xs?.Count ?? 0);\n        object startIndex = 0;\n        while (isLessThan(startIndex, n))\n        {\n            object endIndex = this.sum(startIndex, chunkSize);\n            if (isGreaterThan(endIndex, n))\n            {\n                endIndex = n;\n            }\n            List<object> chunk = new List<object>() {};\n            for (object i = startIndex; isLessThan(i, endIndex); postFixIncrement(ref i))\n            {\n                chunk.Add(getValue(xs, i));\n            }\n            startIndex = this.sum(startIndex, chunkSize);\n        }';
    check ('chunk counter -> Int64 i++', chunk, 'for (Int64 i = startIndex; isLessThan(i, endIndex); i++)', 'postFixIncrement');
    check ('chunk start retyped', chunk, 'Int64 startIndex = 0;');
    check ('chunk counter read as value keeps helper', chunk.replace ('chunk.Add(getValue(xs, i));', 'chunk.Add(i);'), 'postFixIncrement(ref i)');
    check ('start written otherwise keeps object', chunk.replace ('startIndex = this.sum(startIndex, chunkSize);', 'startIndex = this.sum(startIndex, chunkSize);\n            startIndex = "x";'), 'object startIndex = 0;');
    check ('Int64? start counter -> Int64? i++', '        Int64? c = this.safeInteger(o, "c", 1);\n        Int64? start = (c * 2);\n        object end = add(start, c);\n        for (object i = start; isLessThan(i, end); postFixIncrement(ref i))\n        {\n            object v = getValue(xs, i);\n        }', 'for (Int64? i = start; isLessThan(i, end); i++)');
    check ('guarded safeNumber negation in place', '        object d = this.safeNumber(o, 2);\n        object size = (!(d == null) && isLessThan(d, 0)) ? prefixUnaryNeg(ref d) : d;\n        string side = (!(d == null) && isLessThan(d, 0)) ? "asks" : "bids";',
        'object size = (!(d == null) && isLessThan(d, 0)) ? (d = -d) : d;');
    check ('guarded safeNumber retyped', '        object d = this.safeNumber(o, 2);\n        if (!(d == null))\n        {\n            string s = this.numberToString(prefixUnaryNeg(ref d));\n        }', 'double? d = this.safeNumber(o, 2);');
    check ('unguarded safeNumber negation keeps helper', '        object d = this.safeNumber(o, 2);\n        object size = (isLessThan(d, 0)) ? prefixUnaryNeg(ref d) : d;', 'prefixUnaryNeg(ref d)');
    check ('safeNumber cast read keeps helper', '        object d = this.safeNumber(o, 2);\n        if (!(d == null))\n        {\n            string s = this.numberToString(prefixUnaryNeg(ref d));\n            string t = ((string)d);\n        }', 'prefixUnaryNeg(ref d)');
    return problems;
}
export function csharpDigitLiteralEquality (content: string): string {
    const neverNumeric = (body: string) => /[0-9]/.test (body) && /^[\x20-\x7e]*$/.test (body) && !/[\\"]/.test (body) && /[A-DF-Za-df-z]/.test (body) && !/nan|inf/i.test (body);
    return csharpTwoArgCallPass (content, 'isEqual', (region, i, { close, aText: left, bText: right }) => {
        const { start, params, lines: masked } = region;
        const onlyBinding = (name: string, types: string[]) => [ ...csharpTypedBindings (region, name) ].every ((t) => types.includes (t)) && !csharpRebinds (region, name);
        const declaredAs = (name: string, types: string[]) => {
            const t = csharpHelperReceiverType (region, name, i, params);
            return (t !== undefined) && types.includes (t.type.replace (/\s+/g, ' ')) && onlyBinding (name, types.map ((x) => x.split (' ').pop ()));
        };
        const objectOperand = (text: string) => {
            let m = /^([A-Za-z_]\w*)$/.exec (text);
            if (m !== null) return declaredAs (m[1], [ 'object', 'string', 'string?' ]);
            m = /^([A-Za-z_]\w*)\[([A-Za-z_]\w*)\]$/.exec (text);
            const intIndex = (j: string) => (params[j] === undefined) && onlyBinding (j, [ 'int' ])
                && (declaredAs (j, [ 'int' ]) || masked.some ((l, k) => (k > start) && (k <= i) && new RegExp ('\\bfor[ ]*\\([ ]*int[ ]+' + j + '[ ]*=').test (l)));
            if (m !== null) return declaredAs (m[1], [ 'List<object>', 'IList<object>' ]) && intIndex (m[2]);
            return /^getValue\(/.test (text) && (csharpHelperCallEnd (text, 8) === text.length - 1);
        };
        const lit = /^"([^"\\]*)"$/.exec (right);
        return ((lit === null) || !neverNumeric (lit[1]) || !objectOperand (left)) ? undefined : `(${left} is ${right})`;
    });
}
function digitLiteralEqualitySelfTest (): string[] {
    const wrap = (body: string, ns = 'ccxt') => `namespace ${ns};\npublic partial class t : Exchange\n{\n    public virtual object f(object api, string? s, List<object> xs)\n    {\n${body}\n    }\n}\n`;
    const cases: [string, string, string][] = [
        [ 'object local, letter+digit literal', '        object apiName = getValue(api, 0);\n        if (isEqual(apiName, "v2Private")) { }', 'if ((apiName is "v2Private")) { }' ],
        [ 'negated', '        object apiName = getValue(api, 0);\n        bool b = !isEqual(apiName, "sapiV3");', 'bool b = !(apiName is "sapiV3");' ],
        [ 'list element', '        for (int j = 0; j < xs.Count; j++)\n        {\n            if (isEqual(xs[j], "TRD_GRP_003")) { }\n        }', '(xs[j] is "TRD_GRP_003")' ],
        [ 'getValue operand', '        if (isEqual(getValue(api, 1), "v4Public")) { }', '(getValue(api, 1) is "v4Public")' ],
        [ 'string? param', '        if (isEqual(s, "v3")) { }', '(s is "v3")' ],
    ];
    const keeps: [string, string][] = [
        [ 'numeric-looking literal', '        object side = getValue(api, 0);\n        if (isEqual(side, "3")) { }' ],
        [ 'exponent literal', '        object v = getValue(api, 0);\n        if (isEqual(v, "1e5")) { }' ],
        [ 'Infinity literal', '        object v = getValue(api, 0);\n        if (isEqual(v, "Infinity1")) { }' ],
        [ 'Int64 operand', '        Int64 v = 1;\n        if (isEqual(v, "v2")) { }' ],
        [ 'rebound with another type', '        object v = getValue(api, 0);\n        if (isEqual(v, "v2")) { }\n        Func<Int64, object> g = (v) => v;' ],
        [ 'call operand', '        if (isEqual(this.k(), "v2")) { }' ],
        [ 'object index on list', '        object j = 0;\n        if (isEqual(xs[j], "v2")) { }' ],
    ];
    return snippetSuite ('digit literal equality self test', csharpDigitLiteralEquality, wrap, cases, keeps, 400, true, wrap ('        object a = getValue(api, 0);\n        if (isEqual(a, "v2")) { }', 'Tests'), 'digit literal equality self test tests namespace changed');
}
function isNonNullNumericAtom (text: string, typeOf: (name: string) => string | undefined, nonNullName: (name: string) => boolean): boolean {
    const t = csharpStripParens (text);
    if (/^-?\d{1,15}L?$/.test (t) || /^\d+\.\d+$/.test (t) || /^this\.(milliseconds|seconds)\(\)$/.test (t)) return true;
    if (/^[A-Za-z_]\w*$/.test (t)) { const type = typeOf (t); if ([ 'int', 'Int64', 'long', 'double' ].includes (type)) return true; return [ 'Int64?', 'long?', 'double?' ].includes (type) && nonNullName (t); }
    const parse = /^this\.parseToInt\((.*)\)$/.exec (t);
    if ((parse !== null) && (csharpClosingParen (t, 'this.parseToInt'.length) === t.length - 1)) {
        const arg = csharpStripParens (parse[1]);
        const div = /^\(double\?\)([A-Za-z_]\w*) \/ \d{1,9}$/.exec (arg);
        return (div !== null) && [ 'int', 'Int64', 'Int64?', 'long', 'long?' ].includes (typeOf (div[1]));
    }
    const safe = /^this\.safeInteger\((.*)\)$/.exec (t);
    if ((safe !== null) && (csharpClosingParen (t, 'this.safeInteger'.length) === t.length - 1)) { const args = topLevelSplit (safe[1], ','); return (args.length === 3) && /^-?\d{1,9}$/.test (args[2].trim ()); }
    const q = topLevelSplit (t, ' ? ');
    if (q.length === 2) {
        const arms = topLevelSplit (q[1], ' : ');
        if (arms.length !== 2) return false;
        const cond = csharpStripParens (q[0]);
        const eq = /^([A-Za-z_]\w*) == null$/.exec (cond);
        const ne = /^([A-Za-z_]\w*) != null$/.exec (cond);
        if ((eq !== null) && (csharpStripParens (arms[1]) === eq[1])) return isNonNullNumericAtom (arms[0], typeOf, nonNullName);
        if ((ne !== null) && (csharpStripParens (arms[0]) === ne[1])) return isNonNullNumericAtom (arms[1], typeOf, nonNullName);
        return isNonNullNumericAtom (arms[0], typeOf, nonNullName) && isNonNullNumericAtom (arms[1], typeOf, nonNullName);
    }
    const binary = topLevelBinaryOperands (t);
    return (binary !== undefined) && isNonNullNumericAtom (binary.left, typeOf, nonNullName) && isNonNullNumericAtom (binary.right, typeOf, nonNullName);
}
export function csharpNonNullIntCompare (content: string): string { return csharpOrderedComparePass (content, (region, line, name, a, b) => nonNullIntCompareText (region, line, name, a, b)); }
function csharpOrderedComparePass (content: string, emit: (region: CsharpRegion, line: number, name: string, a: string, b: string) => string | undefined): string {
    if (!/(?<![\w.])(?:isLessThan|isGreaterThan|isLessThanOrEqual|isGreaterThanOrEqual)\(/.test (content) || /^namespace Tests\b/m.test (content)) { return content; }
    return csharpLinePass (content, true, (region, original, masked, line) => {
        if (/['@$]/.test (original)) return undefined;
        const edits = [];
        const call = /(?<![\w.])(isLessThan|isGreaterThan|isLessThanOrEqual|isGreaterThanOrEqual)\(/g;
        let m;
        while ((m = call.exec (masked)) !== null) {
            const open = m.index + m[0].length - 1;
            const close = csharpHelperCallEnd (masked, open);
            if (close === undefined) continue;
            const comma = csharpHelperTopLevelComma (masked, open, close);
            if ((comma === undefined) || (csharpHelperTopLevelComma (masked, comma, close) !== undefined)) continue;
            const text = emit (region, line, m[1], original.substring (open + 1, comma).trim (), original.substring (comma + 1, close).trim ());
            if (text !== undefined) edits.push ({ start: m.index, end: close + 1, text });
        }
        if (edits.length === 0) return undefined;
        let out = original;
        for (const e of edits.sort ((x, y) => y.start - x.start)) {
            if (edits.some ((o) => (o !== e) && (o.start <= e.start) && (e.end <= o.end))) continue;
            out = out.substring (0, e.start) + e.text + out.substring (e.end);
        }
        return (out === original) ? undefined : out;
    });
}
function isWrittenAfterDeclaration (region: CsharpRegion, name: string, declLine: number): boolean {
    const write = new RegExp ('(?<![\\w.])' + name + '[ ]*(?:=[^=>]|\\+=|-=|\\*=|/=|\\?\\?=|\\+\\+|--)|(?:\\+\\+|--)' + name + '\\b|\\b(?:ref|out)[ ]+' + name + '\\b');
    for (let k = region.start + 1; k < region.end; k++) { if ((k !== declLine) && write.test (region.lines[k])) return true; }
    return false;
}
function isNonNullInt64Local (region: CsharpRegion, name: string, depth = 0): boolean {
    if ((depth > 4) || !/^[A-Za-z_]\w*$/.test (name) || region.bound.has (name) || (region.params[name] !== undefined)) return false;
    const all = region.declarations.filter ((d) => d.name === name);
    if ((all.length !== 1) || ![ 'Int64?', 'long?' ].includes (all[0].type) || isWrittenAfterDeclaration (region, name, all[0].line)) return false;
    const value = csharpStripParens (all[0].value);
    const call = /^this\.(safeInteger|safeInteger2)\(/.exec (value);
    if ((call !== null) && (csharpHelperCallEnd (value, call[0].length - 1) === value.length - 1)) {
        const args = [];
        let from = call[0].length - 1;
        let comma;
        while ((comma = csharpHelperTopLevelComma (value, from, value.length - 1)) !== undefined) { args.push (comma); from = comma; }
        const want = (call[1] === 'safeInteger') ? 2 : 3;
        return (args.length === want) && /^-?\d{1,15}$/.test (value.substring (args[want - 1] + 1, value.length - 1).trim ());
    }
    const shifted = /^([A-Za-z_]\w*)[ ]*[+-][ ]*\d{1,15}$/.exec (value);
    if (shifted !== null) return isNonNullInt64Local (region, shifted[1], depth + 1);
    const defaulted = /^\(\(([A-Za-z_]\w*) == null\)\)[ ]*\?[ ]*-?\d{1,15}[ ]*:[ ]*([A-Za-z_]\w*)$/.exec (value);
    return (defaulted !== null) && (defaulted[1] === defaulted[2]) && (region.declarations.some ((d) => (d.name === defaulted[1]) && (d.line < all[0].line)) || (region.params[defaulted[1]] !== undefined));
}
function nonNullIntNameType (region: CsharpRegion, name: string, line: number): string | undefined {
    if (!/^[A-Za-z_]\w*$/.test (name)) return undefined;
    if (region.forInt64.has (name) && !region.forInt.has (name) && !region.bound.has (name)
        && !region.declarations.some ((d) => d.name === name) && (region.params[name] === undefined)) {
        const sink = new RegExp ('\\b(?:ref|out)[ ]+' + name + '\\b');
        return region.lines.slice (region.start + 1, region.end).some ((l) => sink.test (l)) ? undefined : 'Int64';
    }
    const type = declaredNameType (region, name, line);
    return ((type === 'Int64?') && isNonNullInt64Local (region, name)) ? 'Int64' : type;
}
function nonNullIntCompareText (region: CsharpRegion, line: number, name: string, a: string, b: string): string | undefined {
    const atom = (x: string) => ((/^[A-Za-z_][\w.]*$/.test (x) || /^-?[\d.]+$/.test (x) || (csharpStripParens (x) !== x.trim ())) ? x : '(' + x + ')');
    const tokens = { isGreaterThan: '>', isGreaterThanOrEqual: '>=', isLessThan: '<', isLessThanOrEqual: '<=' };
    const statusCode = /\boverride[ ]+object[ ]+handleErrors\([ ]*object[ ]+([A-Za-z_]\w*)[ ]*,/.exec (region.lines[region.start])?.[1];
    if ((statusCode !== undefined) && (a === statusCode) && /^[1-9]\d{0,8}$/.test (b)
        && !isWrittenAfterDeclaration (region, statusCode, -1) && !region.bound.has (statusCode)
        && !region.declarations.some ((d) => d.name === statusCode)) {
        return `(Convert.ToInt64(${a}) ${tokens[name]} ${b})`;
    }
    const operand = (text: string) => {
        const bare = csharpStripParens (text);
        if (/^-?\d{1,15}$/.test (bare)) return { kind: 'integer-literal' };
        const typed = arithmeticOperandType (text, (x: string) => nonNullIntNameType (region, x, line), new Map ());
        if ((typed === undefined) || typed.literal) return undefined;
        if (![ 'int', 'Int64', 'Int64?' ].includes (typed.type) || typed.type.endsWith ('?') && !/^[A-Za-z_]\w*$/.test (bare)) return undefined;
        return { kind: 'name', type: typed.type };
    };
    const l = operand (a);
    const r = operand (b);
    if ((l === undefined) || (r === undefined) || ((l.kind !== 'name') && (r.kind !== 'name'))) return undefined;
    return csharpNativeOperatorText (name, l, r, atom (a), atom (b), false) ?? csharpNullableIntegerComparisonText (name, l, r, atom (a), atom (b));
}
function nonNullIntCompareSelfTest (): string[] {
    const problems: string[] = [];
    const wrap = (body: string, sig = 'public virtual object f(object o, Int64? limit = null)') => `namespace ccxt;\npublic partial class t : Exchange\n{\n    ${sig}\n    {\n${body}\n    }\n}\n`;
    const handle = 'public override object handleErrors(object code, string reason, string url, string method, object headers, object body, object response, Dictionary<string, object> requestHeaders, object requestBody)';
    const cases: [string, string, string, string?][] = [
        [ 'Int64 for counter < int', '        int n = 3;\n        for (Int64 i = 0; isLessThan(i, n); i++) { }', 'for (Int64 i = 0; (i < n); i++)' ],
        [ 'safeInteger literal default', '        Int64 now = this.milliseconds();\n        Int64? last = this.safeInteger(o, "t", 0);\n        Int64? rate = this.safeInteger(o, "r", 1000);\n        Int64? delay = (rate + 10000);\n        if (isGreaterThan((now - last), delay)) { }', 'if (((now - last) > delay))' ],
        [ 'handleErrors code', '        if (isGreaterThanOrEqual(code, 400)) { }', 'if ((Convert.ToInt64(code) >= 400))', handle ],
    ];
    const keeps: [string, string, string, string?][] = [
        [ 'safeInteger no default', '        Int64 now = this.milliseconds();\n        Int64? last = this.safeInteger(o, "t");\n        if (isGreaterThan((now - last), 5)) { }', '((now - last) > 5)' ], // a null left reads false in both
        [ 'safeInteger default rewritten', '        Int64 now = this.milliseconds();\n        Int64? last = this.safeInteger(o, "t", 0);\n        last = this.safeInteger(o, "u");\n        if (isGreaterThan((now - last), 5)) { }', '((now - last) > 5)' ], // a null left reads false in both
        [ 'handleErrors code reassigned', '        code = this.safeString(o, "c");\n        if (isGreaterThanOrEqual(code, 400)) { }', 'isGreaterThanOrEqual(code, 400)', handle ], // the compare pass keeps the helper
        [ 'handleErrors code vs zero', '        if (isGreaterThan(code, 0)) { }', 'isGreaterThan(code, 0)', handle ], // the compare pass keeps the helper
        [ 'Int64 counter vs double', '        double n = 3.5;\n        for (Int64 i = 0; isLessThan(i, n); i++) { }', 'isLessThan(i, n); i++)' ], // the compare pass keeps the helper
    ];
    for (const [ name, body, expected, sig ] of cases) {
        const out = nativeDeclaredHelperCalls (wrap (body, sig));
        if (!out.includes (expected)) problems.push (`non null int compare self: ${name}: ${out.slice (-500)}`);
        if (nativeDeclaredHelperCalls (out) !== out) problems.push (`non null int compare self: ${name}: not idempotent`);
    }
    for (const [ name, body, kept, sig ] of keeps) { const out = nativeDeclaredHelperCalls (wrap (body, sig)); if (!out.includes (kept)) problems.push (`non null int compare self keeps ${name}: ${out.slice (-500)}`); }
    return problems;
}
function stringBoxConcatSelfTest (): string[] {
    const problems: string[] = [];
    const wrap = (body: string) => 'namespace ccxt;\npublic partial class t : Exchange\n{\n    public virtual object f(object a, string b, string? c)\n    {\n'
        + body.split ('\n').map ((l) => '        ' + l).join ('\n') + '\n    }\n}\n';
    const check = snippetChecker (problems, 'string box concat self test', (body) => csharpStringAddEqualityTruth (wrap (body)), csharpStringAddEqualityTruth);
    check ('two throw-guarded string boxes', 'object u = this.safeString(a, "x");\nif ((u == null))\n{\n    throw new Exception("x");\n}\nobject r = ("/" + b);\nobject w = add(u, r);', 'object w = ((string)u + (string)r);');
    check ('if-guarded box + literal-initialised box', 'object o = this.safeString(a, "o");\nobject p = "x";\nif ((o != null))\n{\n    p = add(o, p);\n}', 'p = ((string)o + (string)p);');
    check ('unguarded right box keeps helper', 'object o = "x";\nobject p = this.safeString(a, "p");\nobject q = add(o, p);', 'add(o, p)');
    check ('object param right keeps helper', 'object o = "x";\nobject q = add(o, a);', 'add(o, a)');
    check ('argument position keeps helper', 'object o = "x";\nobject p = "y";\nthis.f(add(o, p));', 'this.f(add(o, p))');
    check ('Int64? vs Int64? sum', 'Int64? n = this.safeInteger(a, "n");\nInt64? m = this.safeInteger(a, "m");\nif (!isEqual(m, (n + 1))) {}', 'if (!(m == (n + 1))) {}');
    check ('Int64? vs object keeps helper', 'Int64? n = this.safeInteger(a, "n");\nif (isEqual(n, a)) {}', 'isEqual(n, a)');
    check ('Int64? rebound as double keeps helper', 'Int64? n = this.safeInteger(a, "n");\nif (isEqual(n, 1)) {}\n{\n    double? n = 1;\n}', 'isEqual(n, 1)');
    return problems;
}
export function csharpWsAndIndexGetValue (content: string): string {
    const dictTypes = [ 'Dictionary<string,object>', 'IDictionary<string,object>', 'ConcurrentDictionary<string,object>' ];
    const listTypes = [ 'List<object>', 'IList<object>' ];
    const cacheTypes = [ 'ccxt.pro.ArrayCache', 'ccxt.pro.ArrayCacheByTimestamp', 'ccxt.pro.ArrayCacheBySymbolById', 'ccxt.pro.ArrayCacheBySymbolBySide' ];
    return csharpTwoArgCallPass (content, 'getValue', (region, i, { start: at, a: r, b: keyMask, bText: k }) => {
        const { start, params, lines: masked } = region;
        const bindingType = (name: string): string | undefined => {
            if (!/^[A-Za-z_]\w*$/.test (name)) return undefined;
            const seen = csharpTypedBindings (region, name);
            if ((seen.size !== 1) || csharpRebinds (region, name)) return undefined;
            const t = [ ...seen ][0];
            if (masked.some ((l, j) => (j > start) && (j <= i) && new RegExp ('\\bfor[ ]*\\([ ]*' + t.replace (/[?.]/g, '\\$&') + '[ ]+' + name + '[ ]*=').test (l))) return t;
            const full = csharpHelperReceiverType (region, name, i, params);
            return ((full !== undefined) && (full.type.split (' ').pop () === t)) ? full.type : undefined;
        };
        const indexKind = (text: string): string | undefined => {
            if (/^\d{1,9}$/.test (text)) return 'int';
            const own = /^\(([A-Za-z_]\w*) != null && (\d{1,9}) < \1\.Count \? \1\[\2\] : \(Int64\?\)null\)$/.exec (text);
            if (own !== null) return (bindingType (own[1]) === 'List<Int64>') ? 'Int64?read' : undefined;
            if (/^[A-Za-z_]\w*$/.test (text)) { const t = bindingType (text); return [ 'int', 'Int64', 'Int64?' ].includes (t) ? t : undefined; }
            if (!/^\([\w ()+-]+\)$/.test (text) || !/[+-]/.test (text) || /\b\d{10,}\b/.test (text)) return undefined;
            const names = text.match (/[A-Za-z_]\w*/g) ?? [];
            const kinds = names.map ((x) => bindingType (x));
            if ((names.length === 0) || !kinds.every ((t) => (t === 'int') || (t === 'Int64') || (t === 'Int64?'))) return undefined;
            return kinds.includes ('Int64?') ? 'Int64?' : (kinds.includes ('Int64') ? 'Int64' : 'int');
        };
        const wsMap = CSHARP_WS_CLIENT_MAP_RE.exec (r);
        if (wsMap !== null) {
            if ((wsMap[2] !== 'subscriptions') || (csharpInOpReceiverType (region, r, i) === undefined)) return undefined;
            const kt = /^"[ ]*"$/.test (keyMask) ? 'literal' : bindingType (keyMask);
            if ((kt !== undefined) && [ 'literal', 'string', 'string?', 'object' ].includes (kt)) return dictionaryGetValue (r, k, kt);
            const wel = /^([A-Za-z_]\w*)\[([A-Za-z_]\w*)\]$/.exec (keyMask);
            const listed = (wel !== null) && listTypes.includes ((bindingType (wel[1]) ?? '').replace (/\s+/g, '')) && (bindingType (wel[2]) === 'int');
            return listed ? dictionaryGetValue (r, k, 'object') : undefined;
        }
        const opt = /^([A-Za-z_]\w*)\.options$/.exec (r);
        if ((opt !== null) && (bindingType (opt[1]) === 'BaseExchange') && [ 'string', 'string?', 'object' ].includes (bindingType (keyMask) ?? '')) {
            const v = opt[1] + 'Option' + i + '_' + at;
            return `(${r} != null && ${k} != null && ${r}.TryGetValue((string)${k}, out var ${v}) ? ${v} : null)`;
        }
        const rt = bindingType (r);
        if (rt === undefined) return undefined;
        const rn = rt.replace (/\s+/g, '');
        if (listTypes.includes (rn) || cacheTypes.includes (rt)) {
            const kind = indexKind (keyMask);
            if (kind === 'int') {
                if (cacheTypes.includes (rt)) return `(${r} != null && ${k} < ${r}.Count ? ${r}[${k}] : null)`;
            } else if (kind === 'Int64') {
                if (!/^[A-Za-z_]\w*$/.test (keyMask) || cacheTypes.includes (rt)) return `(${r} != null && ${k} < ${r}.Count ? ${r}[(int)${k}] : null)`;
            } else if (kind === 'Int64?read') {
                const v = r + 'Key' + i + '_' + at;
                return `(${r} != null && ${k} is Int64 ${v} && ${v} < ${r}.Count ? ${r}[(int)${v}] : null)`;
            } else if (kind === 'Int64?') { return `(${r} != null && ${k} != null && ${k} < ${r}.Count ? ${r}[(int)${k}] : null)`; }
        } else if (dictTypes.includes (rn)) {
            const el = /^([A-Za-z_]\w*)\[([A-Za-z_]\w*)\]$/.exec (keyMask);
            if ((el !== null) && listTypes.includes ((bindingType (el[1]) ?? '').replace (/\s+/g, '')) && (bindingType (el[2]) === 'int')) { return dictionaryGetValue (r, k, 'object'); }
            const g = /^\(([A-Za-z_]\w*) != null && ([A-Za-z_]\w*) < \1\.Count \? \1\[\2\] : null\)$/.exec (keyMask);
            if ((g !== null) && listTypes.includes ((bindingType (g[1]) ?? '').replace (/\s+/g, '')) && (bindingType (g[2]) === 'int')) {
                const v = r + 'Value' + i + '_' + at;
                return `(${r} != null && ${k} != null && ${r}.TryGetValue((string)${k}, out var ${v}) ? ${v} : null)`;
            }
            const lk = /^\(([A-Za-z_]\w*) != null && \1\.ContainsKey\("[ ]+"\) \? \1\["[ ]+"\] : null\)$/.exec (keyMask);
            if ((lk !== null) && dictTypes.includes ((bindingType (lk[1]) ?? '').replace (/\s+/g, ''))) {
                const v = r + 'Value' + i + '_' + at;
                return `(${r} != null && ${k} != null && ${r}.TryGetValue((string)${k}, out var ${v}) ? ${v} : null)`;
            }
        }
        return undefined;
    });
}
function wsAndIndexGetValueSelfTest (): string[] {
    const wrap = (body: string, ns = 'ccxt') => `namespace ${ns};\npublic partial class t : Exchange\n{\n    public virtual object f(WebSocketClient client, object mh, string s, List<object> xs, IDictionary<string, object> d, BaseExchange ex)\n    {\n${body}\n    }\n}\n`;
    const cases: [string, string, string][] = [
        [ 'subscriptions literal', '        object a = getValue(client.subscriptions, "token");', '(client.subscriptions != null && client.subscriptions.ContainsKey("token") ? client.subscriptions["token"] : null)' ],
        [ 'subscriptions string key', '        object a = getValue(client.subscriptions, s);', '(client.subscriptions != null && s != null && client.subscriptions.ContainsKey(s) ? client.subscriptions[s] : null)' ],
        [ 'subscriptions keys element key', '        List<object> ks = new List<object>(d.Keys);\n        for (int i = 0; i < ks.Count; i++)\n        {\n            object a = getValue(client.subscriptions, ks[i]);\n        }', '(client.subscriptions != null && ks[i] != null && client.subscriptions.ContainsKey((string)ks[i]) ? client.subscriptions[(string)ks[i]] : null)' ],
        [ 'subscriptions object key', '        object a = getValue(client.subscriptions, mh);', '(client.subscriptions != null && mh != null && client.subscriptions.ContainsKey((string)mh) ? client.subscriptions[(string)mh] : null)' ],
        [ 'Int64? index', '        Int64? r = this.parseToInt("1");\n        object a = getValue(xs, r);', '(xs != null && r != null && r < xs.Count ? xs[(int)r] : null)' ],
        [ 'mixed int/Int64 expression', '        int n = (xs?.Count ?? 0);\n        for (Int64 i = 0; i < n; i++)\n        {\n            object a = getValue(xs, ((n - i) - 1));\n        }', '(xs != null && ((n - i) - 1) < xs.Count ? xs[(int)((n - i) - 1)] : null)' ],
        [ 'Int64? expression index', '        Int64? r = this.parseToInt("1");\n        object a = getValue(xs, (r - 1));', '(xs != null && (r - 1) != null && (r - 1) < xs.Count ? xs[(int)(r - 1)] : null)' ],
        [ 'array cache int index', '        ccxt.pro.ArrayCache stored = this.orders;\n        for (int i = 0; i < (stored?.Count ?? 0); i++)\n        {\n            object a = getValue(stored, i);\n        }', '(stored != null && i < stored.Count ? stored[i] : null)' ],
        [ 'guarded keys element key', '        List<object> ks = new List<object>(d.Keys);\n        for (int i = 0; i < ks.Count; i++)\n        {\n            object a = getValue(d, (ks != null && i < ks.Count ? ks[i] : null));\n        }', '(d != null && (ks != null && i < ks.Count ? ks[i] : null) != null && d.TryGetValue((string)(ks != null && i < ks.Count ? ks[i] : null), out var dValue8_23) ? dValue8_23 : null)' ],
        [ 'exchange options object key', '        object h = xs[0];\n        object a = getValue(ex.options, h);', '(ex.options != null && h != null && ex.options.TryGetValue((string)h, out var exOption' ],
        [ 'exchange options string? key', '        string? h = this.safeString(xs, 0);\n        object a = getValue(ex.options, h);', '(ex.options != null && h != null && ex.options.TryGetValue((string)h, out var exOption' ],
        [ 'guarded literal read key', '        object a = getValue(d, (d != null && d.ContainsKey("id") ? d["id"] : null));', 'd.TryGetValue((string)(d != null && d.ContainsKey("id") ? d["id"] : null), out var dValue' ],
        [ 'keys element key', '        List<object> ks = new List<object>(d.Keys);\n        for (int i = 0; i < ks.Count; i++)\n        {\n            object a = getValue(d, ks[i]);\n        }', '(d != null && ks[i] != null && d.ContainsKey((string)ks[i]) ? d[(string)ks[i]] : null)' ],
    ];
    const keeps: [string, string][] = [
        [ 'futures literal (snapshot read)', '        Future p = ((Future)getValue(client.futures, "authenticated"));' ],
        [ 'futures string key', '        Future p = ((Future)getValue(client.futures, s));' ],
        [ 'rebound client', '        client = this.client("x");\n        object a = getValue(client.subscriptions, "x");' ],
        [ 'object list index', '        object j = 0;\n        object a = getValue(xs, j);' ],
        [ 'Int64? in expression', '        Int64? r = this.parseToInt("1");\n        object a = getValue(xs, (r - 1));' ],
        [ 'double index', '        double r = 1;\n        object a = getValue(xs, r);' ],
        [ 'guarded object list key', '        object ks = new List<object>();\n        int i = 0;\n        object a = getValue(d, (ks != null && i < ks.Count ? ks[i] : null));' ],
        [ 'guarded list key, Int64 index', '        List<object> ks = new List<object>();\n        Int64 i = 0;\n        object a = getValue(d, (ks != null && i < ks.Count ? ks[i] : null));' ],
        [ 'object list keys', '        object ks = new List<object>();\n        int i = 0;\n        object a = getValue(d, ks[i]);' ],
        [ 'object receiver', '        object o = d;\n        object a = getValue(o, "k");' ],
        [ 'object exchange options', '        object e = ex;\n        object a = getValue(e.options, s);' ],
        [ 'guarded read of object receiver key', '        object o = d;\n        object a = getValue(d, (o != null && o.ContainsKey("id") ? o["id"] : null));' ],
    ];
    return snippetSuite ('ws and index get value', csharpWsAndIndexGetValue, wrap, cases, keeps, 400, true, wrap ('        object a = getValue(client.subscriptions, "x");', 'Tests'), 'ws and index get value tests namespace changed');
}
export function csharpArithmeticNullableCompare (content: string): string {
    return csharpOrderedComparePass (content, (region, line, name, a, b) => {
        const operand = (text: string) => {
            const bare = csharpStripParens (text);
            if (/^-?\d{1,15}$/.test (bare)) return { kind: 'integer-literal', text: bare };
            if (!/^[\w ()+*-]+$/.test (bare) || /\w[ ]*\(/.test (bare) || /\d[A-Za-z_]/.test (bare)) return undefined;
            const typed = arithmeticOperandType (text, (x: string) => nonNullIntNameType (region, x, line), new Map ());
            if ((typed === undefined) || typed.literal || ![ 'int', 'Int64', 'Int64?' ].includes (typed.type)) return undefined;
            return { kind: 'name', type: typed.type, text: /^[A-Za-z_]\w*$/.test (bare) ? bare : '(' + bare + ')' };
        };
        const l = operand (a);
        const r = operand (b);
        if ((l === undefined) || (r === undefined) || ((l.kind !== 'name') && (r.kind !== 'name'))) return undefined;
        const exprNullable = (o, t: string) => (o.kind === 'name') && (o.type === 'Int64?') && !/^[A-Za-z_]\w*$/.test (csharpStripParens (t));
        if (!exprNullable (l, a) && !exprNullable (r, b)) return undefined;
        return csharpNullableIntegerComparisonText (name, l, r, l.text, r.text);
    });
}
function arithmeticNullableCompareSelfTest (): string[] {
    const wrap = (body: string) => `namespace ccxt;\npublic partial class t : Exchange\n{\n    public virtual object f(object o, Int64? limit = null)\n    {\n${body}\n    }\n}\n`;
    const cases: [string, string, string][] = [
        [ 'int counter vs Int64? + 1', '        Int64? r = this.safeInteger(o, "r");\n        for (int i = 0; isLessThan(i, (r + 1)); i++)\n        {\n        }', 'for (int i = 0; (i < (r + 1)); i++)' ],
        [ 'Int64? - 1 <= Int64?', '        Int64? U = this.safeInteger(o, "U");\n        Int64? s = this.safeInteger(o, "s");\n        bool x = (isLessThanOrEqual(((U - 1)), s));', 'bool x = (((U - 1) == null || (U - 1) <= s));' ],
        [ 'Int64? >= Int64? - 1', '        Int64? n = this.safeInteger(o, "n");\n        Int64? d = this.safeInteger(o, "d");\n        bool x = isGreaterThanOrEqual(n, (d - 1));', 'bool x = ((d - 1) == null || n >= (d - 1));' ],
        [ 'Int64 - Int64? > literal', '        Int64 t = this.milliseconds();\n        Int64? e = this.safeInteger(o, "e");\n        bool x = isGreaterThan(((t - e)), 60000);', 'bool x = ((t - e) > 60000);' ],
        [ 'Int64? < Int64 - Int64?', '        Int64 t = this.seconds();\n        Int64? s = this.safeInteger(o, "s");\n        Int64? e = this.safeInteger(o, "e");\n        bool x = isLessThanOrEqual(s, ((t - e)));', 'bool x = (s == null || s <= (t - e));' ],
    ];
    const keeps: [string, string][] = [
        [ 'call inside the expression', '        Int64? r = this.safeInteger(o, "r");\n        bool x = isLessThan(1, (r + this.f(o)));' ],
        [ 'double? expression', '        double? r = this.safeNumber(o, "r");\n        bool x = isLessThan(0, (r - 1));' ],
        [ 'object operand', '        object r = this.safeInteger(o, "r");\n        bool x = isLessThan(0, (r - 1));' ],
        [ 'plain nullable names (other passes)', '        Int64? r = this.safeInteger(o, "r");\n        bool x = isLessThan(r, 5);' ],
        [ 'division', '        Int64? r = this.safeInteger(o, "r");\n        bool x = isLessThan(1, (r / 2));' ],
    ];
    return snippetSuite ('arithmetic nullable compare self test', csharpArithmeticNullableCompare, wrap, cases, keeps, 300, true, 'namespace Tests;\n' + wrap ('        Int64? r = this.safeInteger(o, "r");\n        bool x = isLessThan(1, (r + 1));').split ('\n').slice (1).join ('\n'), 'arithmetic nullable compare self test tests namespace changed');
}
export function csharpNonNullDivModNegate (content: string): string {
    const DOUBLE_FIELDS: { [name: string]: string } = { 'this.rateLimit': 'double' }; // cs/ccxt/base/Exchange.Options.cs
    return csharpRegionEdits (content, /(?<![\w.])(?:prefixUnaryNeg|subtract|divide|mod)\(/, ({ start, end, params, lines, masked, set, region }) => {
        const bound = new Set<string> ();
        const divModBoundRe = /(?:\bfor(?:each)?[ ]*\([ ]*[A-Za-z_][\w<>?,]*[ ]+|\bout[ ]+[A-Za-z_][\w<>?]*[ ]+|\bis[ ]+[A-Za-z_][\w<>?]*[ ]+)([A-Za-z_]\w*)/g;
        for (let i = start + 1; i < end; i++) {
            const l = masked[i];
            if (l.includes ('for') || l.includes ('out ') || l.includes ('is ')) {
                for (const b of l.matchAll (divModBoundRe)) bound.add (b[1]);
            }
        }
        const typeAt = (name: string, line: number) => bound.has (name) ? undefined : csharpHelperReceiverType (region (), name, line, params)?.type;
        let negSite = -1;
        const writeLines = (name: string) => {
            const re = nameWriteRe (name);
            const out = [];
            for (let k = start + 1; k < end; k++) if (re.test ((k === negSite) ? masked[k].replace ('prefixUnaryNeg(ref ' + name + ')', '') : masked[k])) out.push (k);
            return out;
        };
        const conjunctProves = (c: string, name: string) => conjunctProvesNonNull (c, name) || (csharpStripParens (c) === 'this.valueIsDefined(' + name + ')');
        const blockGuard = (name: string, line: number): boolean => {
            const writes = writeLines (name);
            const clean = (from: number) => !writes.some ((w) => (w >= from) && (w <= line));
            let indent = csharpIndent (masked[line]);
            for (let k = line - 1; k > start; k--) {
                const ind = csharpIndent (masked[k]);
                if ((masked[k].trim () === '') || (ind >= indent)) continue;
                indent = ind;
                if ((masked[k].trim () !== '{') || (k - 1 <= start)) continue;
                const headerLine = masked[k - 1];
                const header = /^[ ]*(?:\}[ ]*else[ ]+)?if[ ]*\(/.exec (headerLine);
                if (header !== null) {
                    const close = csharpClosingParen (headerLine, header[0].length - 1);
                    const cond = (close === undefined) ? '' : headerLine.slice (header[0].length, close);
                    if ((close !== undefined) && !cond.includes ('||') && topLevelSplit (csharpStripParens (cond), '&&').some ((c) => conjunctProves (c, name)) && clean (k - 1)) return true;
                }
                if (!/^[ ]*\}[ ]*else\b/.test (headerLine)) continue;
                for (let j = k - 2; j > start; j--) {
                    if ((masked[j].trim () === '') || (csharpIndent (masked[j]) !== ind)) continue;
                    const h = /^[ ]*(\}[ ]*else[ ]+)?if[ ]*\(/.exec (masked[j]);
                    if (h === null) continue;
                    const close = csharpClosingParen (masked[j], h[0].length - 1);
                    if (close === undefined) break;
                    const cond = csharpStripParens (masked[j].slice (h[0].length, close));
                    if (!cond.includes ('&&') && topLevelSplit (cond, '||').some ((d) => csharpStripParens (d) === name + ' == null') && clean (j)) return true;
                    if (h[1] === undefined) break;
                }
            }
            return false;
        };
        const nonNull = (name: string, line: number, col: number, depth: number): boolean => {
            if ((depth > 4) || bound.has (name)) return false;
            if (isNonNullGuarded (masked, start, line, col, name) || blockGuard (name, line)) return true;
            if (params[name] !== undefined) return false;
            const decls = region ().declarations.filter ((d) => d.name === name);
            if ((decls.length !== 1) || (decls[0].line >= line) || (decls[0].value === '')) return false;
            const atom = (text: string, at: number) => isNonNullNumericAtom (text, (x) => typeAt (x, at), (x) => nonNull (x, at, 0, depth + 1));
            if (!atom (decls[0].value, decls[0].line)) return false;
            for (const w of writeLines (name)) { if (w === decls[0].line) continue; const m = new RegExp ('^[ ]*' + name + ' = ([^;]*);[ ]*$').exec (masked[w]); if ((m === null) || !atom (m[1], w)) return false; }
            return true;
        };
        const operandType = (text: string, line: number) => {
            const bare = csharpStripParens (text);
            if (Object.prototype.hasOwnProperty.call (DOUBLE_FIELDS, bare)) return { type: DOUBLE_FIELDS[bare], text: bare, literal: false };
            return guardedOperandType (text, (x) => typeAt (x, line));
        };
        const rewrite = (text: string, line: number, offset: number): string => {
            let out = '';
            let last = 0;
            const callRe = /(?<![A-Za-z0-9_.])(subtract|divide)\(/g;
            let m;
            while ((m = callRe.exec (text)) !== null) {
                const open = m.index + m[0].length - 1;
                const close = csharpClosingParen (text, open);
                if (close === undefined) continue;
                const comma = csharpHelperTopLevelComma (text, open, close);
                if ((comma === undefined) || (csharpHelperTopLevelComma (text, comma, close) !== undefined)) continue;
                const inner = [ rewrite (text.slice (open + 1, comma), line, offset + open + 1), rewrite (text.slice (comma + 1, close), line, offset + comma + 1) ];
                const typed = inner.map ((a) => operandType (a, line));
                let native: string | undefined;
                if ((typed[0] !== undefined) && (typed[1] !== undefined)) {
                    const L = typed[0].text;
                    const R = typed[1].text;
                    const kinds = [ typed[0].type, typed[1].type ];
                    const base = kinds.map ((k) => k.replace ('?', ''));
                    if (m[1] === 'subtract') {
                        const proven = [ 0, 1 ].every ((i) => !kinds[i].endsWith ('?') || isNonNullNumericAtom (typed[i].text, (x) => typeAt (x, line), (x) => nonNull (x, line, offset + m.index, 0)));
                        const pair = (base[0] === 'double') || ((base[1] !== 'double') && !((base[0] === 'int') && (base[1] === 'int')));
                        if (kinds.some ((k) => k.endsWith ('?')) && proven && pair) native = '(' + L + ' - ' + R + ')';
                    } else if (Object.prototype.hasOwnProperty.call (DOUBLE_FIELDS, typed[1].text) && [ 'int', 'Int64', 'double' ].includes (kinds[0])) {
                        native = '(' + L + ' / ' + R + ')'; // divide(double, double): the left converts implicitly
                    }
                }
                out += text.slice (last, m.index) + (native ?? (m[1] + '(' + inner[0] + ',' + inner[1] + ')'));
                last = close + 1;
                callRe.lastIndex = close + 1;
            }
            return out + text.slice (last);
        };
        for (let i = start + 1; i < end; i++) {
            if (!/(?<![A-Za-z0-9_.])(?:subtract|divide)\(/.test (masked[i]) || /['@$\u0001]/.test (lines[i])) continue;
            const strings = [];
            const opaque = lines[i].replace (/"(?:[^"\\]|\\.)*"/g, (s) => { strings.push (s); return '\u0001' + '\u0002'.repeat (s.length - 2) + '\u0001'; });
            let k = 0;
            const rewritten = rewrite (opaque, i, 0).replace (/\u0001\u0002*\u0001/g, () => strings[k++]);
            if (k !== strings.length) continue;
            set (i, rewritten);
        }
        for (let i = start + 1; i < end; i++) {
            set (i, lines[i].replace (/(?<![A-Za-z0-9_.])mod\(([A-Za-z_]\w*), ([1-9]\d{0,8})\)/g, (all, x, d) => { const t = typeAt (x, i); if ((t === 'Int64?') || (t === 'long?')) return '((Int64?)((double?)' + x + ' % ' + d + '))'; return all; }));
        }
        for (let i = start + 1; i < end; i++) {
            const site = /^[ ]*return .*this\.arraySlice\(([A-Za-z_]\w*), prefixUnaryNeg\(ref ([A-Za-z_]\w*)\)\)/.exec (masked[i]);
            if (site === null) continue;
            const x = site[2];
            negSite = i;
            const col = masked[i].indexOf ('prefixUnaryNeg(ref ' + x + ')');
            if (bound.has (x) || (typeAt (x, i) !== 'object') || writeLines (x).some ((w) => (w >= i))) { negSite = -1; continue; }
            const decls = region ().declarations.filter ((d) => d.name === x);
            const objectAtom = (text: string, at: number): boolean => {
                const t = csharpStripParens (text);
                if (/^[A-Za-z_]\w*$/.test (t)) { const type = typeAt (t, at); return [ 'int', 'Int64', 'long', 'double' ].includes (type) || nonNull (t, at, 0, 1); }
                const q = topLevelSplit (t, ' ? ');
                const arms = (q.length === 2) ? topLevelSplit (q[1], ' : ') : [];
                return (arms.length === 2) && objectAtom (arms[0], at) && objectAtom (arms[1], at);
            };
            const proven = blockGuard (x, i) || ((decls.length === 1) && (decls[0].line < i) && (writeLines (x).filter ((w) => w !== decls[0].line).length === 0) && objectAtom (decls[0].value, decls[0].line));
            negSite = -1;
            if (!proven || (col < 0)) continue;
            set (i, lines[i].slice (0, col) + '-System.Convert.ToInt64(' + x + ')' + lines[i].slice (col + ('prefixUnaryNeg(ref ' + x + ')').length));
        }
    });
}
function nonNullDivModNegateSelfTest (): string[] {
    const problems: string[] = [];
    const wrap = (body: string) => 'namespace ccxt;\npublic partial class t : Exchange\n{\n    public virtual object f(object o, string s, object array, Int64? since = null, Int64? limit = null, object lim = null)\n    {\n' + body + '\n    }\n}\n';
    const check = (name: string, body: string, expected: string, forbidden?: string) => {
        const out = csharpNonNullDivModNegate (wrap (body));
        if (!out.includes (expected) || ((forbidden !== undefined) && out.includes (forbidden))) problems.push (`non null div mod negate: ${name}\n${out}`);
        if (csharpNonNullDivModNegate (out) !== out) problems.push (`non null div mod negate: ${name}: not idempotent`);
    };
    const keep = (name: string, body: string) => { if (csharpNonNullDivModNegate (wrap (body)) !== wrap (body)) problems.push (`non null div mod negate keeps ${name}\n${csharpNonNullDivModNegate (wrap (body))}`); };
    check ('guarded nullable * literal operand', '        Int64? e = this.safeInteger(o, "e");\n        Int64? d = this.safeInteger(o, "d", 0);\n        object t = e;\n        if ((e != null))\n        {\n            t = subtract(e, (d * 1000));\n        }', 't = (e - (d * 1000));');
    check ('all writes non-null', '        Int64 now = this.seconds();\n        int tf = 60;\n        Int64? dl = this.safeInteger(o, "x", 200);\n        Int64? c = dl;\n        if ((limit != null))\n        {\n            c = limit;\n        }\n        object st = subtract(now, ((c * tf)));', 'object st = (now - ((c * tf)));');
    check ('else of a null-or chain', '        Int64? index = this.parseToInt(s);\n        if ((index == null || index <= 0))\n        {\n            s = "a";\n        } else if ((index >= 5))\n        {\n            s = "b";\n        } else\n        {\n            object v = getValue(array, subtract(index, 1));\n        }', 'getValue(array, (index - 1))');
    check ('guarded difference minus literal', '        Int64 time = this.milliseconds();\n        Int64? x = this.safeInteger(o, "x");\n        if ((x != null))\n        {\n            object r = subtract((x - time), 60000);\n        }', 'object r = ((x - time) - 60000);');
    check ('divide by rateLimit', '        object r = null;\n        if ((this.rateLimit > 0))\n        {\n            r = divide(1, this.rateLimit);\n        }', 'r = (1 / this.rateLimit);');
    check ('mod Int64? by literal', '        Int64? bits = this.safeInteger(o, "b");\n        Int64? bit = this.parseToInt(mod(bits, 2));', 'this.parseToInt(((Int64?)((double?)bits % 2)))');
    check ('guarded slice negation', '        if ((limit != null) && (lim != null))\n        {\n            return this.toArray(this.arraySlice(array, prefixUnaryNeg(ref lim)));\n        }\n        return null;', 'this.arraySlice(array, -System.Convert.ToInt64(lim))');
    check ('valueIsDefined + ternary copy', '        if (this.valueIsDefined(lim))\n        {\n            int n = 3;\n            object r = (isGreaterThan(lim, n)) ? n : lim;\n            return this.toArray(this.arraySlice(array, prefixUnaryNeg(ref r)));\n        }\n        return null;', 'this.arraySlice(array, -System.Convert.ToInt64(r))');
    keep ('unguarded nullable subtract operand', '        Int64? e = this.safeInteger(o, "e");\n        object t = subtract(e, 1);');
    keep ('a later null write', '        Int64? c = this.safeInteger(o, "x", 200);\n        c = limit;\n        object st = subtract(c, 1);');
    keep ('null-or chain then-branch', '        Int64? index = this.parseToInt(s);\n        if ((index == null || index <= 0))\n        {\n            object v = getValue(array, subtract(index, 1));\n        }');
    keep ('chain written between test and read', '        Int64? index = this.parseToInt(s);\n        if ((index == null))\n        {\n            s = "a";\n        } else\n        {\n            index = this.parseToInt(s);\n            object v = getValue(array, subtract(index, 1));\n        }');
    keep ('Int64? - double', '        Int64? d = this.safeInteger(o, "d", 0);\n        double b = 1.5;\n        object t = subtract(d, b);');
    keep ('mod by a variable', '        Int64? a = this.safeInteger(o, "a");\n        Int64? b = this.safeInteger(o, "b");\n        Int64? m = mod(a, b);');
    keep ('mod of object', '        object m = mod(o, 2);');
    keep ('unguarded slice negation', '        return this.toArray(this.arraySlice(array, prefixUnaryNeg(ref lim)));');
    keep ('slice negation not returned', '        if ((lim != null))\n        {\n            object r = this.arraySlice(array, prefixUnaryNeg(ref lim));\n        }\n        return null;');
    keep ('divide by object', '        object r = divide(1, o);');
    const tests = 'namespace Tests;\n' + wrap ('        object m = mod(since, 2);').split ('\n').slice (1).join ('\n');
    if (csharpNonNullDivModNegate (tests) !== tests) problems.push ('non null div mod negate tests namespace changed');
    return problems;
}
export function csharpParamsBagGetValue (content: string): string {
    const listTypes = [ 'List<object>', 'IList<object>' ];
    return csharpTwoArgCallPass (content, 'getValue', (region, i, { start: at, masked: line, a: r, b: keyMask, bText: k }) => {
        const { start, end, params, lines: masked } = region;
        if (!/^[A-Za-z_]\w*$/.test (r)) return undefined;
        if (/\bisEqual\([ ]*$/.test (line.substring (0, at))) return undefined;
        const rebound = (name: string) => csharpRebinds (region, name) || new RegExp ('(?:^|[^\\w.])' + name + '[ ]*=>').test (masked.slice (start, end).join ('\n'));
        const bindings = (name: string) => csharpTypedBindings (region, name, true);
        const forCounter = (name: string): string | undefined => {
            const header = new RegExp ('^[ ]*for[ ]*\\([ ]*(int|Int64)[ ]+' + name + '[ ]*=');
            for (let k = i - 1; k > start; k--) {
                const h = header.exec (masked[k]);
                if ((h === null) || (masked[k + 1].trim () !== '{')) continue;
                let depth = 0;
                let open = true;
                for (let j = k + 1; j < i; j++) { for (const ch of masked[j]) { if (ch === '{') depth++; if ((ch === '}') && (--depth <= 0)) open = false; } }
                if (open && (depth > 0)) return h[1];
            }
            return undefined;
        };
        const intName = (name: string): string | undefined => {
            if (!/^[A-Za-z_]\w*$/.test (name) || rebound (name)) return undefined;
            const seen = bindings (name);
            if ((seen.size === 1) && [ 'int', 'Int64' ].includes ([ ...seen ][0]) && (params[name] === undefined)) {
                const t = [ ...seen ][0];
                const declared = new RegExp ('\\b' + t + '[ ]+' + name + '\\b');
                return masked.some ((l, j) => (j > start) && (j < i) && declared.test (l)) ? t : undefined;
            }
            if ((params[name] === 'Int64') && (seen.size === 1) && ([ ...seen ][0] === 'Int64')
                && !masked.some ((l, j) => (j > start) && (j < end) && new RegExp ('(?:^|[^\\w.])' + name + '[ ]*(?:=[^=>]|\\+=|-=|\\+\\+|--)|(?:\\+\\+|--)' + name + '\\b').test (l))) {
                return 'Int64';
            }
            return forCounter (name);
        };
        const intOperand = (text: string): string | undefined => (/^\d{1,9}$/.test (text) ? 'int' : intName (text));
        const bag = new RegExp ('^[ ]*' + r + '[ ]*\\?\\?=[ ]*new Dictionary<string, object>\\(\\);');
        if ((params[r] === 'object') && (bindings (r).size === 1) && !rebound (r)
            && masked.some ((l, j) => (j > start) && (j < i) && bag.test (l))
            && !masked.some ((l, j) => (j > start) && (j < end) && new RegExp ('(?:^|[^\\w.])' + r + '[ ]*(?:=[^=>]|\\+=|-=)').test (l))) {
            const d = `((IDictionary<string, object>)${r})`;
            if (/^"[ ]*"$/.test (keyMask)) return `(${d}.ContainsKey(${k}) ? ${d}[${k}] : null)`;
            if (/^[A-Za-z_]\w*$/.test (keyMask) && !rebound (keyMask)) {
                const kt = [ ...bindings (keyMask) ];
                if ((kt.length === 1) && ((kt[0] === 'string') || (kt[0] === 'string?'))) return `(${k} != null && ${d}.ContainsKey(${k}) ? ${d}[${k}] : null)`;
            }
            return undefined;
        }
        const seen = rebound (r) ? new Set<string> () : bindings (r);
        if (seen.size !== 1) return undefined;
        const full = csharpHelperReceiverType ({ start, end, params, lines: masked, declarations: masked.slice (start, end).map ((l, j) => { const d = csharpHelperDeclarationOfLine (l); return (d === undefined) ? undefined : { line: start + j, name: d.name, type: d.type, value: d.value }; }).filter ((d) => d !== undefined) }, r, i, params);
        if ((full === undefined) || (full.type.split (' ').pop () !== [ ...seen ][0]) || !listTypes.includes (full.type.replace (/\s+/g, ''))) return undefined;
        let index = undefined;
        let kind = undefined;
        if (/^[A-Za-z_]\w*$/.test (keyMask)) {
            kind = intName (keyMask);
            index = k;
        } else {
            const op = /^(?:this\.sum|add|subtract)\(([A-Za-z_]\w*|\d{1,9}), ([A-Za-z_]\w*|\d{1,9})\)$/.exec (keyMask);
            if (op !== null) {
                const a = intOperand (op[1]);
                const b = intOperand (op[2]);
                if ((a !== undefined) && (b !== undefined)) { kind = ((a === 'Int64') || (b === 'Int64')) ? 'Int64' : 'int'; index = `(${op[1]} ${keyMask.startsWith ('subtract') ? '-' : '+'} ${op[2]})`; }
            }
        }
        if (kind === 'int') return `(${r} != null && ${index} < ${r}.Count ? ${r}[${index}] : null)`;
        if (kind === 'Int64') return `(${r} != null && ${index} < ${r}.Count ? ${r}[(int)${index}] : null)`;
        return undefined;
    });
}
function paramsBagGetValueSnippetChecks (): string[] {
    const problems: string[] = [];
    const wrap = (body: string, ns = 'ccxt') => `namespace ${ns};\npublic partial class t : Exchange\n{\n    public virtual object f(List<object> xs, IList<object> ys, object parameters = null)\n    {\n        parameters ??= new Dictionary<string, object>();\n${body}\n    }\n}\n`;
    const cases: [string, string, string][] = [
        [ 'bag literal', '        object a = getValue(parameters, "k");', 'object a = (((IDictionary<string, object>)parameters).ContainsKey("k") ? ((IDictionary<string, object>)parameters)["k"] : null);' ],
        [ 'bag string? key', '        string? key = this.safeString(parameters, "x");\n        object a = getValue(parameters, key);', '(key != null && ((IDictionary<string, object>)parameters).ContainsKey(key) ? ((IDictionary<string, object>)parameters)[key] : null)' ],
        [ 'sibling-loop Int64 counter', '        for (Int64 i = 0; isLessThan(i, 3); i++)\n        {\n            object a = getValue(xs, i);\n        }\n        for (int i = 0; i < 2; i++)\n        {\n            object b = xs[i];\n        }', 'object a = (xs != null && i < xs.Count ? xs[(int)i] : null);' ],
        [ 'sibling-loop int counter', '        for (int i = 0; i < 3; i++)\n        {\n            object a = getValue(ys, i);\n        }\n        for (Int64 i = 0; i < 2; i++)\n        {\n        }', 'object a = (ys != null && i < ys.Count ? ys[i] : null);' ],
        [ 'this.sum Int64 + literal', '        Int64 d = 4;\n        object a = getValue(xs, this.sum(d, 1));', 'object a = (xs != null && (d + 1) < xs.Count ? xs[(int)(d + 1)] : null);' ],
        [ 'add counter + literal', '        for (Int64 i = 0; i < 3; i++)\n        {\n            object a = getValue(xs, add(i, 1));\n        }', 'object a = (xs != null && (i + 1) < xs.Count ? xs[(int)(i + 1)] : null);' ],
        [ 'subtract int names', '        int n = 3;\n        object a = getValue(xs, subtract(n, 1));', 'object a = (xs != null && (n - 1) < xs.Count ? xs[(n - 1)] : null);' ],
    ];
    const keeps: [string, string][] = [
        [ 'rebound bag', '        parameters = this.omit(parameters, "a");\n        object a = getValue(parameters, "k");' ],
        [ 'object key on bag', '        object key = 1;\n        object a = getValue(parameters, key);' ],
        [ 'int index on bag', '        int i = 0;\n        object a = getValue(parameters, i);' ],
        [ 'counter outside its loop', '        for (Int64 i = 0; i < 3; i++)\n        {\n        }\n        object i2 = 1;\n        object a = getValue(xs, i2);' ],
        [ 'Int64? in sum', '        Int64? d = this.safeInteger(parameters, "d");\n        object a = getValue(xs, this.sum(d, 1));' ],
        [ 'object in subtract', '        object n = 3;\n        object a = getValue(xs, subtract(n, 1));' ],
        [ 'object receiver', '        object o = xs;\n        int j = 0;\n        object a = getValue(o, add(j, 1));' ],
        [ 'double operand', '        double d = 1;\n        object a = getValue(xs, add(d, 1));' ],
        [ 'isEqual operand (left to the isEqual rule)', '        bool a = isEqual(getValue(parameters, "k"), 1);' ],
    ];
    {
        const out = nativeDeclaredHelperCalls (wrap ('        if (isEqual(getValue(parameters, "k"), null))\n        {\n        }'));
        if (/\bisEqual\(/.test (out) || !out.includes (': null) == null)')) problems.push (`isEqual(getValue(bag), null): ${out.slice (-400)}`);
    }
    const paramWrap = (sig: string, body: string) => wrap (body).replace ('List<object> xs, IList<object> ys, object parameters = null', 'IList<object> xs, ' + sig + ', object parameters = null');
    for (const [ label, sig, body, expected ] of [
        [ 'Int64 param index', 'Int64 index', '        object a = getValue(xs, index);', 'object a = (xs != null && index < xs.Count ? xs[(int)index] : null);' ],
        [ 'written Int64 param keeps helper', 'Int64 index', '        index = 2;\n        object a = getValue(xs, index);', 'object a = getValue(xs, index);' ],
        [ 'incremented Int64 param keeps helper', 'Int64 index', '        index++;\n        object a = getValue(xs, index);', 'object a = getValue(xs, index);' ],
        [ 'Int64? param keeps helper', 'Int64? index', '        object a = getValue(xs, index);', 'object a = getValue(xs, index);' ],
    ]) {
        const out = csharpParamsBagGetValue (paramWrap (sig, body));
        if (!out.includes (expected)) problems.push (`params bag get value ${label}: ${out.slice (-400)}`);
    }
    return [ ...problems, ...snippetSuite ('params bag get value snippet', csharpParamsBagGetValue, wrap, cases, keeps, 500, true, wrap ('        object a = getValue(parameters, "k");', 'Tests'), 'params bag get value snippet tests namespace changed') ];
}
function subMulHelperBody (name: string): string {
    const sub = '((Func<object, object, object>)(static (object hx4a, object hx4b) => ((hx4a is int hx4ai ? (object)(Int64)hx4ai : hx4a is uint hx4au ? (object)(Int64)hx4au : hx4a) is var hx4x && (hx4b is int hx4bi ? (object)(Int64)hx4bi : hx4b is uint hx4bu ? (object)(Int64)hx4bu : hx4b) is var hx4y) ? (hx4x.GetType() == typeof(Int64) ? (object)((Int64)hx4x - (Int64)hx4y) : hx4x.GetType() == typeof(double) ? (object)((double)hx4x - Convert.ToDouble(hx4y)) : null) : null))';
    const mul = '((Func<object, object, object>)(static (object hx4a, object hx4b) => ((hx4a is int hx4ai ? (object)(Int64)hx4ai : hx4a is uint hx4au ? (object)(Int64)hx4au : hx4a) is var hx4x && (hx4b is int hx4bi ? (object)(Int64)hx4bi : hx4b is uint hx4bu ? (object)(Int64)hx4bu : hx4b) is var hx4y) ? ((hx4x == null || hx4y == null) ? null : (hx4x is Int64 hx4xi && hx4y is Int64 hx4yi) ? (object)(hx4xi * hx4yi) : (Convert.ToDouble(hx4x) * Convert.ToDouble(hx4y)) is var hx4r && Convert.ToDecimal(hx4r) is var hx4d && hx4d == Math.Floor(hx4d) ? (object)Convert.ToInt64(hx4r) : (object)hx4r) : null))';
    return (name === 'subtract') ? sub : mul;
}
function subMulTwinBind (name: string, l: string, r: string): string {
    const rank = { 'int': 0, 'Int64': 1, 'double': 2 };
    if (name === 'subtract') {
        const lifted = [ 'int', 'Int64', 'int?', 'Int64?' ];
        if (lifted.includes (l) && lifted.includes (r) && (l === 'Int64?' || r === 'Int64?')) return 'Int64?';
        return ((l in rank) && (r in rank)) ? [ 'int', 'Int64', 'double' ][Math.max (rank[l], rank[r])] : 'object';
    }
    const integral = [ 'int', 'Int64' ];
    if (integral.includes (l) && integral.includes (r)) return 'Int64';
    const lifted = [ 'int', 'Int64', 'int?', 'Int64?' ];
    return (lifted.includes (l) && lifted.includes (r)) ? 'Int64?' : 'object';
}
function openLoopCounterType (masked: string[], start: number, line: number, name: string): string | undefined {
    const header = new RegExp ('\\bfor[ ]*\\([ ]*(int|Int64)[ ]+' + name + '[ ]*=');
    for (let k = line - 1; k > start; k--) {
        const h = header.exec (masked[k]);
        if (h === null) continue;
        let depth = 0;
        let opened = false;
        for (let j = k + 1; j < line; j++) { for (const ch of masked[j]) { if (ch === '{') { depth++; opened = true; } if (ch === '}') depth--; } if (opened && (depth <= 0)) return undefined; }
        return opened ? h[1] : undefined;
    }
    return undefined;
}
function subMulAtom (text: string): string {
    const t = text.trim ();
    if (/^[A-Za-z_][\w.]*$/.test (t) || /^\d+L?$/.test (t) || (t.startsWith ('(') && (csharpClosingParen (t, 0) === t.length - 1))) return t;
    return '(' + t + ')';
}
function emittedOperandType (arg: string, typeOfName: (name: string) => string | undefined, results: Map<string, string>, file: string): string | undefined {
    const text = arg.trim ();
    if (results.has (text)) return results.get (text);
    const bare = csharpStripParens (text);
    if (bare !== text) return emittedOperandType (bare, typeOfName, results, file);
    if (/^\d{1,9}$/.test (bare)) return 'int';
    if (/^\d{1,18}L$/.test (bare)) return 'Int64';
    const neg = /^-(.+)$/.exec (bare);
    if (neg !== null) { const t = emittedOperandType (neg[1], typeOfName, results, file); return [ 'int', 'Int64', 'double', 'Int64?', 'double?', 'int?' ].includes (t) ? t : undefined; }
    const cast = /^\((Int64\??|double\??|int\??|object)\)(.+)$/.exec (bare);
    if (cast !== null) { const inner = cast[2].trim (); if (/^[A-Za-z_][\w.]*$/.test (inner) || (inner.startsWith ('(') && (csharpClosingParen (inner, 0) === inner.length - 1))) return cast[1]; }
    const binary = topLevelBinaryOperands (bare);
    if (binary !== undefined) {
        const l = emittedOperandType (binary.left, typeOfName, results, file);
        const r = emittedOperandType (binary.right, typeOfName, results, file);
        const num = [ 'int', 'Int64', 'double', 'int?', 'Int64?', 'double?' ];
        if (!num.includes (l) || !num.includes (r)) return undefined;
        const base = (l.startsWith ('double') || r.startsWith ('double')) ? 'double' : ((l.startsWith ('Int64') || r.startsWith ('Int64')) ? 'Int64' : 'int');
        return base + ((l.endsWith ('?') || r.endsWith ('?')) ? '?' : '');
    }
    const div = /^(?:\(double\??\))?([A-Za-z_]\w*|\([^()]*\))[ ]*\/[ ]*([A-Za-z_]\w*)$/.exec (bare);
    if (div !== null) {
        if (bare.startsWith ('(double')) return 'double?';
        const l = emittedOperandType (div[1], typeOfName, results, file);
        const r = emittedOperandType (div[2], typeOfName, results, file);
        const num = [ 'int', 'Int64', 'double', 'int?', 'Int64?', 'double?' ];
        if (num.includes (l) && num.includes (r)) return (l.endsWith ('?') || r.endsWith ('?')) ? 'double?' : 'double';
    }
    const call = /^((?:this\.)?[A-Za-z_][\w.]*)\(/.exec (bare);
    if ((call !== null) && (csharpClosingParen (bare, call[0].length - 1) === bare.length - 1)) {
        const fixed: { [name: string]: string | undefined } = {
            'this.parseToInt': 'Int64?', 'this.parseTimeframe': 'int', 'this.safeInteger': 'Int64?', 'this.safeInteger2': 'Int64?', 'this.safeIntegerN': 'Int64?', 'this.safeTimestamp': 'Int64?',
            'this.safeNumber': 'double?', 'this.parseNumber': 'double?', 'getValue': 'object', 'this.safeValue': 'object', 'this.safeValue2': 'object', 'parseFloat': 'object', 'mathMin': 'object',
            'mathMax': 'object', 'this.parseToNumeric': 'object', 'divide': undefined, 'Math.Pow': 'double', 'Math.Floor': undefined, 'Math.Ceiling': undefined, 'this.precisionFromString': 'int',
        };
        if ((call[1] === 'this.convertToBigIntCustom') && /public virtual Int64\? convertToBigIntCustom\(object x\)/.test (file)) return 'Int64?';
        if ((call[1] === 'Math.Floor') || (call[1] === 'Math.Ceiling')) { return /^Math\.(Floor|Ceiling)\(Double\.Parse\(/.test (bare) ? 'double' : undefined; }
        if ((call[1] === 'this.sum') || (call[1] === 'add') || (call[1] === 'divide')) {
            const open = call[0].length - 1;
            const comma = csharpHelperTopLevelComma (bare, open, bare.length - 1);
            if ((comma === undefined) || (csharpHelperTopLevelComma (bare, comma, bare.length - 1) !== undefined)) return (call[1] === 'this.sum') ? 'object' : undefined;
            const l = emittedOperandType (bare.slice (open + 1, comma), typeOfName, results, file);
            const r = emittedOperandType (bare.slice (comma + 1, -1), typeOfName, results, file);
            if ((l === undefined) || (r === undefined)) return undefined;
            if (call[1] === 'add') {
                if ([ l, r ].some ((x) => x.startsWith ('string'))) return undefined;
                if ([ 'int', 'Int64' ].includes (l) && [ 'int', 'Int64' ].includes (r)) return 'Int64';
                if ([ 'int', 'Int64', 'double' ].includes (l) && [ 'int', 'Int64', 'double' ].includes (r)) return 'double';
                return 'object';
            }
            if ((call[1] === 'divide') && (l !== 'object') && (r !== 'object')) return undefined;
            return ((call[1] !== 'this.sum') || ![ l, r ].every ((x) => [ 'int', 'Int64', 'int?', 'Int64?' ].includes (x))) ? 'object' : 'Int64';
        }
        if (Object.prototype.hasOwnProperty.call (fixed, call[1])) return fixed[call[1]];
        return undefined;
    }
    if (/^[A-Za-z_]\w* != null && [A-Za-z_]\w*\.ContainsKey\("[^"]*"\) \? [A-Za-z_]\w*\["[^"]*"\] : null$/.test (bare)
        || /^[A-Za-z_]\w*\.ContainsKey\("[^"]*"\) \? [A-Za-z_]\w*\["[^"]*"\] : null$/.test (bare)) {
        const recv = /([A-Za-z_]\w*)\[/.exec (bare)[1];
        return /^(I?Dictionary<string, object>\??)$/.test (typeOfName (recv) ?? '') ? 'object' : undefined;
    }
    const member = /^([A-Za-z_]\w*)\.Length$/.exec (bare);
    if (member !== null) return [ 'string', 'string?' ].includes (typeOfName (member[1])) ? 'int' : undefined;
    if (/^[A-Za-z_]\w*$/.test (bare)) {
        const t = typeOfName (bare);
        if (t === undefined) return undefined;
        const norm = t.replace (/^long(\??)$/, 'Int64$1');
        return [ 'int', 'Int64', 'double', 'int?', 'Int64?', 'double?', 'object', 'string', 'string?' ].includes (norm) ? norm : undefined;
    }
    return undefined;
}
function subMulRewrite (text: string, typeOfName: (name: string) => string | undefined, results: Map<string, string>, file: string, returnsDouble = false): string {
    let out = '';
    let last = 0;
    const callRe = /(?<![A-Za-z0-9_.])(subtract|multiply)\(/g;
    let m;
    while ((m = callRe.exec (text)) !== null) {
        const open = m.index + m[0].length - 1;
        const close = csharpClosingParen (text, open);
        if (close === undefined) continue;
        callRe.lastIndex = close + 1;
        out += text.slice (last, m.index);
        last = close + 1;
        const comma = csharpHelperTopLevelComma (text, open, close);
        if ((comma === undefined) || (csharpHelperTopLevelComma (text, comma, close) !== undefined)) { out += text.slice (m.index, close + 1); continue; }
        const args = [ text.slice (open + 1, comma), text.slice (comma + 1, close) ].map ((a) => subMulRewrite (a, typeOfName, results, file));
        const types = args.map ((a) => emittedOperandType (a, typeOfName, results, file));
        const rebuilt = m[1] + '(' + args[0] + ',' + args[1] + ')';
        if ((types[0] === undefined) || (types[1] === undefined)) { out += rebuilt; continue; }
        const t = types.map ((x) => (x === 'string' || x === 'string?') ? 'object' : x);
        const bind = subMulTwinBind (m[1], t[0], t[1]);
        let native: string;
        const numeric = [ 'int', 'Int64', 'double', 'int?', 'Int64?', 'double?' ];
        const smallLiteral = args.some ((a) => /^(\d{1,4}|\([A-Za-z_]\w* \* \d{1,4}\))$/.test (a.trim ()));
        const intoParseToInt = smallLiteral && /this\.parseToInt\($/.test (text.slice (0, m.index)) && (text[close + 1] === ')') && t.every ((x) => numeric.includes (x));
        const intoDivide = /(?<![\w.])divide\($/.test (text.slice (0, m.index)) && (text[close + 1] === ',') && t.every ((x) => numeric.includes (x)) && t.some ((x) => x.startsWith ('double'));
        const target = /^[ ]*([A-Za-z_]\w*) = $/.exec (text.slice (0, m.index));
        const doubleNames = args.every ((a) => /^[A-Za-z_]\w*$/.test (a.trim ())) && t.every ((x) => (x === 'double') || (x === 'double?'));
        const intoDoubleLocal = (target !== null) && doubleNames && (text.slice (close + 1).trim () === ';') && (typeOfName (target[1]) === 'double?');
        const intoDoubleReturn = returnsDouble && doubleNames && /^[ ]*return $/.test (text.slice (0, m.index)) && (text.slice (close + 1).trim () === ';');
        if ((bind === 'object') && (m[1] === 'multiply') && (intoDoubleLocal || intoDoubleReturn)) {
            native = '(' + args[0].trim () + ' * ' + args[1].trim () + ')';
        } else if ((bind === 'object') && (m[1] === 'multiply') && (intoParseToInt || intoDivide)) {
            native = '((double?)' + subMulAtom (args[0]) + ' * ' + subMulAtom (args[1]) + ')';
        } else if (bind === 'object') {
            native = subMulHelperBody (m[1]) + '(' + args[0].trim () + ', ' + args[1].trim () + ')';
        } else if (m[1] === 'subtract') { native = '(' + subMulAtom (args[0]) + ' - ' + subMulAtom (args[1]) + ')'; } else { native = '((' + bind + ')' + subMulAtom (args[0]) + ' * ' + subMulAtom (args[1]) + ')'; }
        results.set (native, native.startsWith ('((double?)') ? 'double?' : bind);
        out += native;
    }
    return out + text.slice (last);
}
export function csharpTypedSubtractMultiply (objectNull: boolean, content: string): string {
    if (!objectNull || !/(?<![A-Za-z0-9_.])(subtract|multiply)\(/.test (content) || /^namespace Tests\b/m.test (content)) { return content; }
    const state = csharpGetPassCache (content, false);
    const lines = state.lines.slice ();
    const masked = state.masked;
    let changed = false;
    for (const cachedReg of state.basic!) {
        const { start, end, params } = cachedReg;
        let hasSubMul = false;
        for (let i = start + 1; i < end; i++) { if (masked[i].includes ('subtract(') || masked[i].includes ('multiply(')) { hasSubMul = true; break; } }
        if (!hasSubMul) continue;
        const declarations = cachedReg.declarations.slice ();
        const loops: { [name: string]: Set<string> } = {};
        const bound = new Set<string> ();
        for (let i = start; i < end; i++) {
            const l = masked[i];
            if (l.includes ('new Precise(')) { const v = /^[ ]*var[ ]+([A-Za-z_]\w*)[ ]*=[ ]*new[ ]+Precise\(/.exec (l); if (v !== null) declarations.push ({ line: i, name: v[1], type: 'Precise', value: 'new' }); }
            if (i === start) continue;
            if (l.includes ('for')) { for (const b of l.matchAll (/\bfor[ ]*\([ ]*(int|Int64)[ ]+([A-Za-z_]\w*)[ ]*=/g)) (loops[b[2]] ??= new Set ()).add (b[1]); }
            if (l.includes ('foreach') || l.includes ('out ') || l.includes ('is ') || l.includes ('catch')) {
                for (const b of l.matchAll (/(?:\bforeach[ ]*\([ ]*[A-Za-z_][\w<>?,]*[ ]+|\bout[ ]+[A-Za-z_][\w<>?]*[ ]+|\bis[ ]+[A-Za-z_][\w<>?]*[ ]+|\bcatch[ ]*\([ ]*[A-Za-z_][\w.]*[ ]+)([A-Za-z_]\w*)/g)) bound.add (b[1]);
            }
            if (l.includes ('var ')) { for (const b of l.matchAll (/\bvar[ ]+([A-Za-z_]\w*)/g)) if (!/new[ ]+Precise\(/.test (l)) bound.add (b[1]); }
            if (l.includes ('=>')) { for (const b of l.matchAll (/\(([^()]*)\)[ ]*=>/g)) for (const x of b[1].split (',')) bound.add (x.trim ().split (/\s+/).pop ()); }
            if (l.includes ('ref ') && /\bref[ ]+[A-Za-z_]/.test (l)) for (const b of l.matchAll (/\bref[ ]+([A-Za-z_]\w*)/g)) bound.add (b[1]);
        }
        const region = { start, end, params, declarations, lines: masked };
        for (let i = start + 1; i < end; i++) {
            if (!/(?<![A-Za-z0-9_.])(subtract|multiply)\(/.test (masked[i]) || lines[i].includes ('\u0001') || /['@$]/.test (lines[i])) continue;
            const typeOfName = (name: string) => {
                if (bound.has (name)) return undefined;
                if (loops[name] !== undefined) return (region.params[name] === undefined) ? openLoopCounterType (masked, start, i, name) : undefined;
                return csharpHelperReceiverType (region, name, i, region.params)?.type ?? csharpInOpScopedLocal (region, name, i)?.type;
            };
            const strings = [];
            const opaque = lines[i].replace (/"(?:[^"\\]|\\.)*"/g, (s) => '\u0001' + (strings.push (s) - 1) + '\u0001');
            const restored = (s: string) => s.replace (/\u0001(\d+)\u0001/g, (_, k) => strings[Number (k)]);
            const returnsDouble = /^[ ]*(?:public|protected|private|internal)[ \w]*[ ]double\?[ ]+[A-Za-z_]\w*\(/.test (masked[start]);
            const next = restored (subMulRewrite (restored (opaque), typeOfName, new Map (), content, returnsDouble));
            if (next !== lines[i]) { lines[i] = next; changed = true; }
        }
    }
    return changed ? lines.join ('\n') : content;
}
function typedSubtractMultiplySnippetChecks (): string[] {
    const problems: string[] = [];
    const wrap = (body: string, ns = 'ccxt') => 'namespace ' + ns + ';\npublic partial class t : Exchange\n{\n    public virtual object f(object o, string s, Int64? since = null, Int64? limit = null)\n    {\n' + body + '\n    }\n}\n';
    const check = (name: string, body: string, expected: string) => {
        const out = csharpTypedSubtractMultiply (true, wrap (body));
        if (!out.includes (expected) || /(?<![\w.])(subtract|multiply)\(/.test (out)) problems.push (`typed subtract multiply snippet checks: ${name}: ${out.slice (-400)}`);
        if (csharpTypedSubtractMultiply (true, out) !== out) problems.push (`typed subtract multiply snippet checks: ${name}: not idempotent`);
    };
    const keep = (name: string, body: string) => { if (csharpTypedSubtractMultiply (true, wrap (body)) !== wrap (body)) problems.push (`typed subtract multiply snippet checks keeps ${name}`); };
    check ('int x int multiply widens', '        int d = 60;\n        int l = 5;\n        object r = multiply(d, l);', 'object r = ((Int64)d * l);');
    check ('Int64? subtract binds object', '        object r = subtract(since, 1);', 'object r = ' + subMulHelperBody ('subtract') + '(since, 1);');
    check ('nested object multiply', '        object v = getValue(o, "a");\n        object r = subtract(multiply(v, 2), 1);', subMulHelperBody ('subtract') + '(' + subMulHelperBody ('multiply') + '(v, 2), 1)');
    check ('Int64? multiply lifted', '        Int64? a = this.safeInteger(o, "a");\n        object r = multiply(a, 1000);', 'object r = ((Int64?)a * 1000);');
    check ('for counter Int64 twin', '        for (int i = 0; i < 3; i++)\n        {\n            Int64 x = multiply(i, 5L);\n        }', 'Int64 x = ((Int64)i * 5L);');
    check ('double subtract twin', '        double a = 1.5;\n        int b = 2;\n        object r = subtract(a, b);', 'object r = (a - b);');
    check ('double? product into parseToInt', '        double? a = this.safeNumber(o, "a");\n        Int64? r = this.parseToInt(multiply(a, 1000));', 'Int64? r = this.parseToInt(((double?)a * 1000));');
    check ('scaled Int64? times double? into parseToInt', '        Int64? e = this.safeInteger(o, "e");\n        double? q = this.safeNumber(o, "q");\n        Int64? r = this.parseToInt(multiply((e * 1000), q));', 'Int64? r = this.parseToInt(((double?)(e * 1000) * q));');
    check ('Int64? times double into divide', '        Int64? a = this.safeInteger(o, "a");\n        double b = 2.5;\n        double c = 10;\n        object r = divide(multiply(a, b), c);', 'object r = divide(((double?)a * b), c);');
    check ('int times int keeps twin into divide', '        int a = 2;\n        int b = 3;\n        double c = 10;\n        object r = divide(multiply(a, b), c);', 'object r = divide(((Int64)a * b), c);');
    check ('object operand into divide keeps body', '        object v = getValue(o, "a");\n        double c = 10;\n        object r = divide(multiply(v, 2.5), c);', 'divide(' + subMulHelperBody ('multiply') + '(v, 2.5), c)');
    check ('Int64? times Int64? into divide keeps twin', '        Int64? a = this.safeInteger(o, "a");\n        double c = 10;\n        object r = divide(multiply(a, a), c);', 'divide(((Int64?)a * a), c)');
    check ('double product as divide divisor keeps body', '        double? a = this.safeNumber(o, "a");\n        double c = 10;\n        object r = divide(c, multiply(a, 3));', 'divide(c, ' + subMulHelperBody ('multiply') + '(a, 3))');
    check ('object operand into parseToInt keeps body', '        object v = getValue(o, "a");\n        Int64? r = this.parseToInt(multiply(v, 2));', 'this.parseToInt(' + subMulHelperBody ('multiply') + '(v, 2))');
    check ('non-literal double product into parseToInt keeps body', '        double? a = this.safeNumber(o, "a");\n        double b = 2.5;\n        Int64? r = this.parseToInt(multiply(a, b));', 'this.parseToInt(' + subMulHelperBody ('multiply') + '(a, b))');
    check ('double? product into a double? local', '        double? a = this.safeNumber(o, "a");\n        double? b = this.safeNumber(o, "b");\n        double? r = null;\n        r = multiply(a, b);', 'r = (a * b);');
    const wrapD = (body: string) => 'namespace ccxt;\npublic partial class t : Exchange\n{\n    public virtual double? f(string s, double? q)\n    {\n' + body + '\n    }\n}\n';
    const dOut = csharpTypedSubtractMultiply (true, wrapD ('        double? c = this.safeNumber(o, "c");\n        return multiply(q, c);'));
    if (!dOut.includes ('return (q * c);')) problems.push ('typed subtract multiply snippet checks: double? product returned from a double? method');
    const oOut = csharpTypedSubtractMultiply (true, wrap ('        double? a = this.safeNumber(o, "a");\n        double? b = this.safeNumber(o, "b");\n        return multiply(a, b);'));
    if (oOut.includes ('return (a * b);')) problems.push ('typed subtract multiply snippet checks: object method return keeps body');
    check ('double? product outside parseToInt keeps body', '        double? a = this.safeNumber(o, "a");\n        object r = multiply(a, 2);', 'object r = ' + subMulHelperBody ('multiply') + '(a, 2);');
    keep ('unknown operand', '        object r = subtract(this.foo(), 1);');
    const tests = wrap ('        object r = subtract(since, 1);', 'Tests');
    if (csharpTypedSubtractMultiply (true, tests) !== tests) problems.push ('typed subtract multiply snippet checks tests namespace changed');
    const early = wrap ('        object r = subtract(since, 1);');
    if (csharpTypedSubtractMultiply (false, early) !== early) problems.push ('typed subtract multiply snippet checks fired in a non-final pass');
    return problems;
}
export function csharpInlineHelperSwitch (objectNull: boolean, content: string): string {
    if (!objectNull || !/(?<![A-Za-z0-9_.])isEqual\(/.test (content) || /^namespace Tests\b/m.test (content)) { return content; }
    const neverNumeric = (body: string) => /^[\x20-\x7e]*$/.test (body) && !/[\\"]/.test (body) && !/nan|inf/i.test (body) && (!/[0-9]/.test (body) || /[A-DF-Za-df-z]/.test (body));
    const state = csharpGetPassCache (content, true);
    const lines = state.lines.slice ();
    const regions = state.counter!;
    let regPtr = 0;
    const findRegion = (line: number) => {
        if (regions.length === 0 || regions[0].start >= line) return undefined;
        while (regPtr > 0 && regions[regPtr].start >= line) regPtr--;
        while (regPtr + 1 < regions.length && regions[regPtr + 1].start < line) regPtr++;
        return regions[regPtr];
    };
    const rewrite = (args: string[], masks: string[], line: number): string | undefined => {
        if (args.length !== 2) return undefined;
        const [ x, k ] = args;
        const lit = /^"[ ]*"$/.test (masks[1]) && /^"(?:[^"\\]|\\.)*"$/.test (k);
        if (k === 'null') return `(((object)(${x})) == null)`;
        if ((k === 'true') || (k === 'false')) return `(((object)(${x})) is ${k})`;
        if (lit) return neverNumeric (k.slice (1, -1)) ? `(((object)(${x})) is ${k})` : undefined;
        const isLit = (t: string) => /^-?\d{1,9}$/.test (csharpStripParens (t));
        const name = isLit (k) ? x : (isLit (x) ? k : undefined);
        if (name === undefined) return undefined;
        const bare = csharpStripParens (name);
        if (!/^[A-Za-z_]\w*$/.test (bare)) return undefined;
        const region = findRegion (line);
        if (region === undefined) return undefined;
        const type = nonNullIntNameType (region, bare, line);
        return [ 'int', 'Int64', 'long', 'int?', 'Int64?', 'long?' ].includes (type) ? '(' + bare + ' == ' + csharpStripParens (isLit (k) ? k : x) + ')' : undefined;
    };
    let changed = false;
    for (let i = 0; i < lines.length; i++) {
        let masked = state.masked[i];
        if (!masked.includes ('isEqual(')) continue;
        const starts = Array.from (masked.matchAll (/(?<![A-Za-z0-9_.])isEqual\(/g), (m) => m.index);
        for (const s of starts.reverse ()) {
            const open = s + 'isEqual'.length;
            const close = csharpHelperCallEnd (masked, open);
            if (close === undefined) continue;
            const cuts = [ open ];
            let c = open;
            while ((c = csharpHelperTopLevelComma (masked, c, close)) !== undefined) cuts.push (c);
            cuts.push (close);
            const args = [], masks = [];
            for (let a = 0; a + 1 < cuts.length; a++) { args.push (lines[i].substring (cuts[a] + 1, cuts[a + 1]).trim ()); masks.push (masked.substring (cuts[a] + 1, cuts[a + 1]).trim ()); }
            if (args.some ((a) => a.length === 0)) continue;
            const text = rewrite (args, masks, i);
            if (text === undefined) continue;
            lines[i] = lines[i].substring (0, s) + text + lines[i].substring (close + 1);
            masked = csharpHelperMaskLine (lines[i]);
            changed = true;
        }
    }
    return changed ? lines.join ('\n') : content;
}
function inlineHelperSwitchSnippetChecks (): string[] {
    const problems: string[] = [];
    const wrap = (body: string, ns = 'ccxt') => `namespace ${ns};\npublic partial class t : Exchange\n{\n    public virtual object f(object x, object y, int z = 0)\n    {\n${body}\n    }\n}\n`;
    const cases: [string, string, string][] = [
        [ 'isEqual null', '        if (!isEqual(x, null)) { }', 'if (!(((object)(x)) == null)) { }' ],
        [ 'isEqual true', '        if (isEqual(getValue(x, "a"), true)) { }', 'if ((((object)(getValue(x, "a"))) is true)) { }' ],
        [ 'isEqual word', '        if (isEqual(x, "buy")) { }', 'if ((((object)(x)) is "buy")) { }' ],
        [ 'isEqual int local', '        Int64 n = this.milliseconds();\n        if (isEqual(n, -1)) { }', 'if ((n == -1)) { }' ],
        [ 'isEqual int param', '        if (isEqual(0, z)) { }', 'if ((z == 0)) { }' ],
        [ 'isEqual Int64? local', '        Int64? n = this.safeInteger(x, "a");\n        if (isEqual(n, 3)) { }', 'if ((n == 3)) { }' ],
        [ 'nested', '        if (isTrue(isEqual(x, null))) { }', 'if (isTrue((((object)(x)) == null))) { }' ], // helper call kept
    ];
    const keeps: [string, string][] = [
        [ 'isEqual numeric string', '        if (isEqual(x, "1")) { }' ],
        [ 'isEqual NaN', '        if (isEqual(x, "NaN")) { }' ],
        [ 'isEqual two names', '        if (isEqual(x, y)) { }' ],
        [ 'isEqual big int', '        if (isEqual(x, 100000000)) { }' ],
        [ 'isEqual object int', '        if (isEqual(x, -1)) { }' ],
        [ 'isEqual object zero', '        if (isEqual(x, 0)) { }' ],
        [ 'isEqual double local', '        double d = 1.5;\n        if (isEqual(d, 1)) { }' ],
        [ 'isEqual twice-declared', '        int n = 1;\n        Int64 n = 2;\n        if (isEqual(n, 1)) { }' ],
        [ 'inOp name key', '        if (inOp(x, y)) { }' ],
        [ 'inOp lit keeps helper (hx5 X03)', '        if (inOp(x, "k")) { }' ],
        [ 'inOp nested lit keeps helper (hx5 X03)', '        if (inOp(getValue(x, "a"), "k")) { }' ],
        [ 'getIndexOf call target', '        int p = getIndexOf(x, this.f(x, y));' ],
        [ 'isTrue object', '        if (isTrue(x)) { }' ], // unproven operand keeps the helper call
        [ 'isTrue call', '        if (isTrue(this.isDictionary(x))) { }' ],
        [ 'getIndexOf object receiver', '        int p = getIndexOf(x, "?");' ],
        [ 'in string', '        string s = "isTrue(x)"; // isTrue(x)' ],
        [ 'getArrayLength object', '        for (int i = 0; i < getArrayLength(x); i++) { }' ],
        [ 'getArrayLength call arg', '        int n = getArrayLength(this.f(x, y));' ],
    ];
    problems.push (...snippetCaseProblems ('inline helper switch snippet checks', (t) => csharpInlineHelperSwitch (true, t), wrap, cases, keeps, 400));
    if (csharpInlineHelperSwitch (false, wrap ('        if (isTrue(x)) { }')) !== wrap ('        if (isTrue(x)) { }')) problems.push ('objectNull=false changed');
    if (csharpInlineHelperSwitch (true, wrap ('        if (isTrue(x)) { }', 'Tests')) !== wrap ('        if (isTrue(x)) { }', 'Tests')) problems.push ('inline helper switch snippet checks tests namespace changed');
    return problems;
}
function exactSnippetChecker (problems: string[], label: string, pass: (text: string) => string, wrap: (body: string, sig?: string) => string) {
    return (name: string, body: string, expected: string, sig?: string) => {
        const output = pass (wrap (body, sig));
        if (output !== wrap (expected, sig)) problems.push (`${label}: ${name}: ${output.replace (/\n/g, ' | ').slice (0, 300)}`);
        if (pass (output) !== output) problems.push (`${label}: ${name}: not idempotent`);
    };
}
export function csharpTupleSlotRead (objectNull: boolean, content: string): string {
    if (!objectNull || !/\bgetValue\(this\.handle/.test (content) || /^namespace Tests;/m.test (content)) { return content; }
    const producers = [ 'handleMarketTypeAndParams', 'handleSubTypeAndParams', 'handleProductTypeAndParams', 'handleOptionAndParams', 'handleOptionAndParams2' ];
    const head = new RegExp ('(?<![\\w.])getValue\\(this\\.(?:' + producers.join ('|') + ')\\(', 'g');
    let out = '';
    let pos = 0;
    let m: RegExpExecArray | null;
    while ((m = head.exec (content)) !== null) {
        let i = m.index + m[0].length;
        let depth = 1;
        let quote = false;
        for (; (i < content.length) && (depth > 0) && (content[i] !== '\n'); i++) {
            const c = content[i];
            if (quote) { if (c === '\\') i++; else if (c === '"') quote = false; continue; }
            if (c === '"') quote = true; else if (c === '(') depth++; else if (c === ')') depth--;
        }
        if ((depth !== 0) || !content.startsWith (', 0)', i)) continue;
        out += content.slice (pos, m.index) + m[0].slice ('getValue('.length) + content.slice (m.index + m[0].length, i) + '[0]';
        pos = i + ', 0)'.length;
        head.lastIndex = pos;
    }
    if (pos === 0) return content;
    const rewritten = out + content.slice (pos);
    return rewritten.replace (/^(\s*)object (\w+) = (this\.handleMarketTypeAndParams\([^\n;]+\)\[0\]);$/gm, '$1string? $2 = (string?)$3;');
}
export function tupleSlotReadSnippetChecks (): string[] {
    const problems: string[] = [];
    const wrap = (body: string) => `namespace ccxt;\n\npublic partial class BaseExchange\n{\n    public void Target (object o)\n    {\n${body}\n    }\n}\n`;
    const check = exactSnippetChecker (problems, 'tuple-slot', (t) => csharpTupleSlotRead (true, t), wrap);
    check ('market type slot 0', '        string? t = ((string)getValue(this.handleMarketTypeAndParams("f", market, parameters), 0));', '        string? t = ((string)this.handleMarketTypeAndParams("f", market, parameters)[0]);');
    check ('nested call args', '        object t = getValue(this.handleSubTypeAndParams(m, this.market(s), p, "linear"), 0);', '        object t = this.handleSubTypeAndParams(m, this.market(s), p, "linear")[0];');
    check ('slot 1 keeps helper', '        object t = getValue(this.handleMarketTypeAndParams("f", null, p), 1);', '        object t = getValue(this.handleMarketTypeAndParams("f", null, p), 1);');
    check ('other producer keeps helper', '        object t = getValue(this.handleTriggerPricesAndParams(s, p), 0);', '        object t = getValue(this.handleTriggerPricesAndParams(s, p), 0);');
    if (csharpTupleSlotRead (false, wrap ('        object t = getValue(this.handleOptionAndParams(p, "f", "o"), 0);')) !== wrap ('        object t = getValue(this.handleOptionAndParams(p, "f", "o"), 0);')) problems.push ('tuple-slot: fired in a non-final pass');
    return problems;
}
export function nullSeedParamsSlotChecks (): string[] {
    const problems: string[] = [];
    const config: any = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const method = (file: string, name: string) => {
        const out: string = (transpiler as any).transpileCSharpByPath (file).content;
        const start = out.indexOf (' ' + name + '(');
        return (start < 0) ? '' : out.slice (start, out.indexOf ('\n    }\n', start));
    };
    const expect = (label: string, body: string, wanted: string[]) => { for (const w of wanted) { if (!body.includes (w)) problems.push (`null-seed params slot: ${label}: missing ${w}`); } };
    expect ('binance fetchOrder (base element 1)', method ('./ts/src/binance.ts', 'fetchOrder'), [
        'IDictionary<string, object> paramsStock = null;',
        'paramsStock = (IDictionary<string, object>)stockparamsStockVariable[1];',
        'paramsStock = (IDictionary<string, object>)typeparamsStockVariable[1];',
        'paramsStock = this.omit(paramsStock, ',
    ]);
    expect ('bitget fetchMarketLeverageTiers (awaited venue tuple)', method ('./ts/src/bitget.ts', 'fetchMarketLeverageTiers'), [ 'IDictionary<string, object> paramsMarginMode = null;', 'paramsMarginMode = (IDictionary<string, object>)((IList<object>)utaparamsMarginModeVariable)[1];', ]);
    return problems;
}
export function copyLocalSnippetChecksBasic (): string[] {
    const problems: string[] = [];
    const config: any = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const pre = 'type Dict = { [key: string]: any }; type Int = number; type Str = string | undefined;\nclass Test {\n omit (o, k): Dict { return o; }\n safeString (o, k, d = undefined): Str { return d; }\n';
    const check = (name: string, body: string, expected: string) => {
        const out: string = (transpiler as any).transpileCSharp (pre + body + '\n}').content;
        if (!out.includes (expected)) { problems.push (`77c5 copy locals: ${name}: ${out.replace (/\n/g, ' | ').slice (0, 300)}`); }
    };
    check ('dict copy with an omit write', 'f (o) { const d = {}; let q = d; if (o) { q = this.omit (d, "x"); } return this.safeString (q, "a"); }', 'Dictionary<string, object> q = d;');
    check ('core Int64? parameter copy', 'async fetchOHLCV (symbol: string, timeframe = "1m", since: Int = undefined, limit: Int = undefined, params = {}) { const start = since; return start; }', 'Int64? start = since;');
    check ('omit of an object receiver keeps object', 'f (o) { let q = o; if (o) { q = this.omit (o, "x"); } return this.safeString (q, "a"); }', 'object q = o;');
    return problems;
}
export function helperReturnLocalsSnippetChecks (): string[] {
    const problems: string[] = [];
    const config: any = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const print = (body: string) => (transpiler as any).transpileCSharp ('type Dict = any; class Test {\n binaryLength (b) { return 0; }\n packb (d) { return d; }\n randomBytes (n) { return \'\'; }\n hash (a, b, c) { return a; }\n' + body + '\n}').content as string;
    const cases: [string, string, string][] = [
        [ 'binaryLength -> int', 'f (m) { const n = this.binaryLength (m); return this.hash (m, n, 1); }', 'int n = this.binaryLength(m);' ],
        [ 'packb -> byte[]', 'f (a) { const d = this.packb (a); return this.hash (d, 1, 1); }', 'byte[] d = this.packb(a);' ],
        [ 'randomBytes -> string', 'f () { const n = this.randomBytes (16); return this.hash (n, 1, 1); }', 'string n = this.randomBytes(16);' ],
        [ 'per-declaration Sig builder', 'signUserSignedAction (t: Dict, m: Dict): Dict { const signature = { \'r\': 1 }; return signature; }\n buildSendAssetSig (m: Dict): Dict { return this.signUserSignedAction ({}, m); }\n g (p) { const sig = this.buildSendAssetSig (p); return this.hash (sig, 1, 1); }', 'Dictionary<string, object> sig = this.buildSendAssetSig(p);' ],
    ];
    for (const [ name, body, expected ] of cases) { const out = print (body); if (!out.includes (expected)) problems.push (`77c7 helper-return locals: ${name}: ${out.replace (/\n/g, ' | ').slice (-400)}`); }
    const kept = print ('buildSendAssetSig (m: Dict): Dict { return m; }\n g (p) { const sig = this.buildSendAssetSig (p); return this.hash (sig, 1, 1); }');
    if (!kept.includes ('object sig = this.buildSendAssetSig(p);')) problems.push (`77c7 helper-return locals: unproven builder retyped: ${kept.replace (/\n/g, ' | ').slice (-400)}`);
    return problems;
}
export function copyLocalSnippetChecksParamsBag (): string[] {
    const problems: string[] = [];
    const config: any = { verbose: false, csharp: { dictParamsMethods: [ 'fetchBalance' ], parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const pre = 'type Dict = { [key: string]: any }; type Int = number; type Str = string | undefined;\nclass Test {\n omit (o, k): Dict { return o; }\n extend (a, b = undefined): Dict { return a; }\n safeString (o, k, d = undefined): Str { return d; }\n';
    const check = (name: string, body: string, expected: string) => {
        const out: string = (transpiler as any).transpileCSharp (pre + body + '\n}').content;
        if (!out.includes (expected)) { problems.push (`84c5 copy locals: ${name}: ${out.replace (/\n/g, ' | ').slice (0, 300)}`); }
    };
    check ('copy of the typed params bag with an omit write', 'async fetchBalance (params = {}) { let q = params; if (q) { q = this.omit (q, "x"); } return this.safeString (q, "a"); }', 'IDictionary<string, object> q = parameters;');
    check ('copy of the typed params bag with an element write', 'async fetchBalance (params = {}) { const q = params; q["a"] = 1; return q; }', 'IDictionary<string, object> q = parameters;');
    check ('copy of the typed params bag with only helper uses keeps object', 'async fetchBalance (params = {}) { let q = params; q = this.omit (params, "x"); return this.extend ({}, q); }', 'object q = parameters;');
    check ('params bag of an unlisted method keeps object', 'async fooBar (params = {}) { let q = params; return this.safeString (q, "a"); }', 'object q = parameters;');
    check ('R3 keeps a plain Dictionary omit result Dictionary', 'async fetchBalance (params = {}) { const q = this.omit ({}, "x"); return this.extend ({}, q); }', 'Dictionary<string, object> q = this.omit(');
    check ('written params bag keeps object', 'async fetchBalance (params = {}) { params = this.omit (params, "y"); let q = params; return this.safeString (q, "a"); }', 'object q = parameters;');
    return problems;
}
export function nonNullStringCallSnippetChecks (): string[] {
    const problems: string[] = [];
    const config: any = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const print = (body: string) => (transpiler as any).transpileCSharp ('class Test {\n binaryToBase16 (b) { return \'\'; }\n hash (a, b, c) { return a; }\n' + body + '\n}').content as string;
    const cases: [string, string, string][] = [
        [ 'binaryToBase16 -> string', 'f (m) { const h = this.binaryToBase16 (m); const d = h + \'00\'; return this.hash (d, 1, 1); }', 'string d = (h + \"00\");' ],
        [ 'same-file literal-concat helper', 'chan (id: string, deltas: boolean = false): string { if (deltas) { return \'book.\' + id + \'.d\'; } return \'book.\' + id; }\n g (id) { const c = this.chan (id, true); const k = c + \':requested\'; return this.hash (k, 1, 1); }', 'string c = this.chan(id, true);' ],
    ];
    for (const [ name, body, expected ] of cases) { const out = print (body); if (!out.includes (expected)) problems.push (`84c7 non-null string call locals: ${name}: ${out.replace (/\n/g, ' | ').slice (-400)}`); }
    const passThrough = (transpiler as any).transpileCSharp ('class Test {\n clone (o) { return o; }\n requireValue (v, m) { return v; }\n hash (a, b, c) { return a; }\n'
        + ' f (p) { const position = { \'a\': 1 }; const s = this.clone (position); s[\'side\'] = \'short\'; const r = this.requireValue (position, \'m\'); r[\'x\'] = 1; return this.hash (s, r, 1); }\n}').content as string;
    if (!passThrough.includes ('Dictionary<string, object> s = ((Dictionary<string, object>)this.clone(position));')) problems.push (`84c7 pass-through clone: ${passThrough.replace (/\n/g, ' | ').slice (-400)}`);
    if (!passThrough.includes ('Dictionary<string, object> r = ((Dictionary<string, object>)this.requireValue(position, "m"));')) problems.push (`84c7 pass-through requireValue: ${passThrough.replace (/\n/g, ' | ').slice (-400)}`);
    const kept = print ('chan (id) { if (id) { return \'a\'; } return id; }\n g (id) { const c = this.chan (id); const k = c + \':r\'; return this.hash (k, 1, 1); }');
    if (!kept.includes ('object c = this.chan(id);')) problems.push (`84c7 non-null string call locals: unproven helper retyped: ${kept.replace (/\n/g, ' | ').slice (-400)}`);
    const signed = print ('sign (method, path) { const ts = this.numberToString (this.milliseconds ()); let auth = ts + method + path; if (path) { auth = auth + \'?\'; } return this.hash (auth, 1, 1); }');
    for (const expected of [ 'string ts = callDynamically(this, "numberToString"', 'string auth = ((ts + method) + (path));', 'auth = (auth + "?");' ]) {
        if (!signed.includes (expected)) problems.push (`87c7 clock-string seed of a guarded concat: ${expected}: ${signed.replace (/\n/g, ' | ').slice (-400)}`);
    }
    const chunked = (transpiler as unknown as { transpileCSharp (src: string): { content: string }, transpileCSharpByPath (file: string): { content: string } }).transpileCSharp ('class Test {\n sum (a, b) { return a; }\n safeInteger (o, k, d = undefined) { return d; }\n'
        + ' f (ids: string[]) { const n = ids.length; const size = this.safeInteger ({}, \'x\', 50); let start = 0; const out = []; while (start < n) { let end = this.sum (start, size); if (end > n) { end = n; } for (let i = start; i < end; i++) { out.push (ids[i]); } start = this.sum (start, size); } return out; }\n}').content as string;
    for (const expected of [ 'Int64 end = this.sum(start, size);', 'if (end > n)' ]) {
        if (!chunked.includes (expected)) problems.push (`87c7 Int64 sum bound: ${expected}: ${chunked.replace (/\n/g, ' | ').slice (-500)}`);
    }
    const escaped = (transpiler as unknown as { transpileCSharp (src: string): { content: string }, transpileCSharpByPath (file: string): { content: string } }).transpileCSharp ('class Test {\n sum (a, b) { return a; }\n safeInteger (o, k, d = undefined) { return d; }\n'
        + ' f (ids: string[]) { const n = ids.length; const size = this.safeInteger ({}, \'x\', 50); let start = 0; let end = this.sum (start, size); if (end > n) { end = n; } return [ start, end ]; }\n}').content as string;
    if (!escaped.includes ('object end = this.sum(start, size);')) problems.push (`87c7 Int64 sum bound: escaping read retyped: ${escaped.replace (/\n/g, ' | ').slice (-500)}`);
    const bucketBody = (tail: string) => 'class Test {\n safeList (o, k, d = undefined) { return d; }\n hash (a, b, c) { return a; }\n'
        + ' f (keys: string[], rows: string[]) { const byKey = {}; for (let i = 0; i < keys.length; i++) { const k = keys[i]; if (!(k in byKey)) { byKey[k] = []; } const g = this.safeList (byKey, k, []); g.push (rows[i]); byKey[k] = g; }' + tail + ' }\n}';
    const bucket = (transpiler as unknown as { transpileCSharp (src: string): { content: string }, transpileCSharpByPath (file: string): { content: string } }).transpileCSharp (bucketBody (' const out = []; for (let i = 0; i < keys.length; i++) { const grouped = byKey[keys[i]]; for (let j = 0; j < grouped.length; j++) { out.push (grouped[j]); } } return out;')).content as string;
    const typedBucket = (tail: string) => (transpiler as unknown as { transpileCSharp (src: string): { content: string } }).transpileCSharp ('type Str = string | undefined;\nclass Test {\n safeList (o, k, d = undefined) { return d; }\n safeString (o, k, d = undefined): Str { return d; }\n hash (a, b, c) { return a; }\n'
        + ' f (rows) { const byKey = {}; for (let i = 0; i < rows.length; i++) { const k = this.safeString (rows[i], \'id\'); if (k === undefined) { continue; } if (!(k in byKey)) { byKey[k] = []; } const g = this.safeList (byKey, k, []); g.push (rows[i]); byKey[k] = g; } const out = []; for (let i = 0; i < rows.length; i++) { const m = this.safeString (rows[i], \'id\');' + tail + ' } return out; }\n}').content as string;
    const typed = typedBucket (' if ((m === undefined) || !(m in byKey)) { continue; } const grouped = byKey[m]; for (let j = 0; j < grouped.length; j++) { out.push (grouped[j]); }');
    for (const expected of [ 'Dictionary<string, List<object>> byKey = new Dictionary<string, List<object>>() {};', 'List<object> grouped = (m != null && byKey.ContainsKey(m) ? byKey[m] : null);', 'byKey[(string)k] = g;' ]) {
        if (!typed.includes (expected)) problems.push (`90c7 list-bucket map value type: ${expected}: ${typed.replace (/\n/g, ' | ').slice (-700)}`);
    }
    if (typed.includes ('((List<object>)') || typed.includes ('((IDictionary<string,object>)byKey)')) problems.push (`90c7 list-bucket map value type: cast kept: ${typed.replace (/\n/g, ' | ').slice (-700)}`);
    const escapedMap = typedBucket (' const grouped = byKey[m]; out.push (grouped.length); out.push (byKey[m]);');
    if (escapedMap.includes ('List<object>> byKey')) problems.push (`90c7 list-bucket map value type: other element read retyped the map: ${escapedMap.replace (/\n/g, ' | ').slice (-700)}`);
    const bare = (body: string) => (transpiler as unknown as { transpileCSharp (src: string): { content: string } }).transpileCSharp ('class Test {\n hash (a, b, c) { return a; }\n read (h, o) { return o; }\n' + body + '\n}').content;
    const padded = bare ('g (fee) { let h = this.intToBase16 (fee); h = h.padStart (24, \'0\'); const p = h + \'00\'; return this.hash (p, 1, 1); }');
    if (!padded.includes ('string h = ') || !padded.includes ('string p = (h + "00");')) problems.push (`92c7 self padStart write: ${padded.replace (/\n/g, ' | ').slice (-400)}`);
    const frame = bare ('g (m) { const h = this.binaryToBase16 (m); const n = h.length / 2; return this.read (h, n); }');
    if (!frame.includes ('string h = ') || !frame.includes ('h?.Length') || frame.includes ('((string)h)')) problems.push (`92c7 string-receiver call argument: ${frame.replace (/\n/g, ' | ').slice (-400)}`);
    const argOnly = bare ('g (m) { const h = this.binaryToBase16 (m); return this.read (h, 1); }');
    if (!argOnly.includes ('object h = ')) problems.push (`92c7 string-receiver call argument: argument-only local retyped: ${argOnly.replace (/\n/g, ' | ').slice (-400)}`);
    const parsedMap = bare ('g (t, a) { const w = JSON.parse (t); w[\'x\'] = a; if (\'m\' in w) { w[\'m\'] = a; } return this.hash (w, 1, 1); }');
    if (!parsedMap.includes ('Dictionary<string, object> w = ((Dictionary<string, object>)') || parsedMap.includes ('((IDictionary<string,object>)w)')) problems.push (`92c7 JSON.parse map local: ${parsedMap.replace (/\n/g, ' | ').slice (-400)}`);
    const parsedLater = bare ('g (t, a) { const w = JSON.parse (t); const n = this.hash (a, 1, 1); w[\'x\'] = n; return w; }');
    if (!parsedLater.includes ('object w = ')) problems.push (`92c7 JSON.parse map local: map use not next retyped: ${parsedLater.replace (/\n/g, ' | ').slice (-400)}`);
    const req = (use: string) => bare ('unsubscribeRequest (c) { return { \'id\': c, \'method\': \'unsubscribe\' }; }\n g (c) { const u = this.unsubscribeRequest (c); ' + use + ' }');
    const literalDict = req ('return u[\'id\'];');
    if (!literalDict.includes ('Dictionary<string, object> u = ((Dictionary<string, object>)') || literalDict.includes ('getValue(u')) problems.push (`93c7 literal dict helper result: ${literalDict.replace (/\n/g, ' | ').slice (-400)}`);
    const literalPassed = req ('return this.hash (u, 1, 1);');
    if (!literalPassed.includes ('object u = ')) problems.push (`93c7 literal dict helper result: hand-off only retyped: ${literalPassed.replace (/\n/g, ' | ').slice (-400)}`);
    const view = bare ('g (code) { const c = this.currencies; if (code in c) { return c[code]; } return undefined; }');
    if (!view.includes ('IDictionary<string, object> c = this.currenciesDict;')) problems.push (`93c7 currencies view local: ${view.replace (/\n/g, ' | ').slice (-400)}`);
    const viewPassed = bare ('g (code) { const c = this.currencies; return this.hash (c, code, 1); }');
    if (!viewPassed.includes ('object c = ')) problems.push (`93c7 currencies view local: hand-off retyped: ${viewPassed.replace (/\n/g, ' | ').slice (-400)}`);
    return problems;
}
export function nullSeedNativeStringChecks (): string[] {
    const problems: string[] = [];
    const config = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const emit = transpiler as unknown as { transpileCSharp (src: string): { content: string }, transpileCSharpByPath (file: string): { content: string } };
    const pre = 'type Str = string | undefined;\nclass Test {\n signed (a: Str): Str { if (a === undefined) { return undefined; } return \'-\' + a; }\n';
    const print = (body: string) => emit.transpileCSharp (pre + body + '\n}').content;
    const out = print ('f (o, a: Str) { let x: Str = undefined; if (o) { x = this.signed (a); } if (x !== undefined) { return x.toLowerCase (); } return x; }');
    if (!out.includes ('string? x = null;') || out.includes ('((string)x)')) problems.push (`87c4 null-seed native string: ${out.replace (/\n/g, ' | ').slice (-400)}`);
    const kept = print ('f (o, a: Str) { let x: Str = undefined; if (o) { x = this.signed (a); } return x; }');
    if (!kept.includes ('object x = null;')) problems.push (`87c4 null-seed native string: seed with no string use retyped: ${kept.replace (/\n/g, ' | ').slice (-400)}`);
    const whitebit: string = emit.transpileCSharpByPath ('./ts/src/whitebit.ts').content;
    const start = whitebit.indexOf (' fetchOHLCV(');
    const body = (start < 0) ? '' : whitebit.slice (start, whitebit.indexOf ('\n    }\n', start));
    if (!body.includes ('Int64? endTime = null;')) problems.push ('87c4 R2 null-seed sum write: whitebit fetchOHLCV endTime not Int64?');
    const r4 = print ('safeDict (o, k, d = undefined) { return d; }\n omit (o, k) { return o; }\n f (o) { let p = undefined; p = this.safeDict (o, 1, {}); if (o) { p = this.omit (p, \'a\'); } return p; }');
    if (!r4.includes ('IDictionary<string, object> p = null;')) problems.push (`87c4 R4 null-seed self-omit: ${r4.replace (/\n/g, ' | ').slice (-400)}`);
    return problems;
}
export function nullSeedConcatSnippetChecks (): string[] {
    const problems: string[] = [];
    const config = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const emit = transpiler as unknown as { transpileCSharp (src: string): { content: string } };
    const pre = 'type Str = string | undefined;\nclass Test {\n signed (a: Str): Str { if (a === undefined) { return undefined; } return \'-\' + a; }\n';
    const print = (body: string) => emit.transpileCSharp (pre + body + '\n}').content;
    const r1 = print ('f (o, a: Str) { let x: Str = undefined; if (o) { x = \'p\'; } x += \'?\' + a; return x; }');
    if (!r1.includes ('string? x = null;') || r1.includes ('((object)(x == null')) problems.push (`90c4 R1 null-seed guarded concat: ${r1.replace (/\n/g, ' | ').slice (-400)}`);
    const r2 = print ('f (r) { let x: Str = undefined; const isString = (typeof r === \'string\'); if (isString) { x = r; } else { x = this.signed (\'a\'); } const u = (x as string).toUpperCase (); return u; }');
    if (!r2.includes ('string? x = null;') || !r2.includes ('x = ((string)r);')) problems.push (`90c4 R2 typeof alias copy: ${r2.replace (/\n/g, ' | ').slice (-400)}`);
    const r4 = print ('safeString (o, k, d = undefined): Str { return d; }\n f (o) { let x: Str = undefined; const a = this.safeString (o, 4); const b = this.safeString (o, 5); if (a === \'limit\') { x = a; } else { x = a + \' \' + b; } if (x === \'stop loss\') { return 1; } return 0; }');
    if (!r4.includes ('string? x = null;') || !r4.includes ('x == "stop loss"')) problems.push (`90c4 R4 concat write: ${r4.replace (/\n/g, ' | ').slice (-400)}`);
    return problems;
}
export function copyLocalSnippetChecksExtended (): string[] {
    const problems: string[] = [];
    const config = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const pre = 'type Str = string | undefined;\nclass Test {\n safeString (o, k, d = undefined): Str { return d; }\n hash (a, b, c) { return a; }\n';
    const print = (body: string) => (transpiler as unknown as { transpileCSharp (src: string): { content: string }, transpileCSharpByPath (file: string): { content: string } }).transpileCSharp (pre + body + '\n}').content as string;
    const out = print ('f (o) { const orderType = this.safeString (o, \'t\'); const q = orderType; const z = q + \'.x\'; const y = q + \'.y\'; return this.hash (z, y, 1); }');
    if (!out.includes ('string? q = orderType;')) problems.push (`87c5 string copy: not typed: ${out.replace (/\n/g, ' | ').slice (-400)}`);
    if (!out.includes ('string? z = ((string)(q == null ? null : q + ".x"));')) problems.push (`87c5 string copy: guarded read not native: ${out.replace (/\n/g, ' | ').slice (-400)}`);
    const widened = (transpiler as unknown as { transpileCSharp (src: string): { content: string }, transpileCSharpByPath (file: string): { content: string } }).transpileCSharp ('type Dict = { [key: string]: any };\nclass Test {\n omit (o, k): Dict { return o; }\n safeDict (o, k, d = undefined): Dict { return d; }\n hash (a, b, c) { return a; }\n'
        + ' f (o) { let p = this.omit ({}, \'a\'); if (o) { p = this.safeDict (o, \'b\'); } p = this.omit (p, \'c\'); return this.hash (p, 1, 1); }\n}').content as string;
    if (!widened.includes ('IDictionary<string, object> p = this.omit(')) problems.push (`87c5 R2 dictionary widening: ${widened.replace (/\n/g, ' | ').slice (-400)}`);
    const selfWrite = print ('f (o, e) { const id = this.safeString (o, \'i\'); let s = id; if (e) { s = s + \'-\' + e; } const k = s + \':\'; return this.hash (k, 1, 1); }');
    if (!selfWrite.includes ('string? s = id;') || !selfWrite.includes ('s = (s == null ? null : s + "-" + ')) problems.push (`87c5 R3 string self write: ${selfWrite.replace (/\n/g, ' | ').slice (-400)}`);
    const kept = print ('f (o, r) { let q = o; q = q + \'?\' + r; return this.hash (q, 1, 1); }');
    if (!kept.includes ('object q = o;')) problems.push (`87c5 string copy: untyped source retyped: ${kept.replace (/\n/g, ' | ').slice (-400)}`);
    return problems;
}
export function nullSeedLiteralCompareSnippetChecks (): string[] {
    const problems: string[] = [];
    const config = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const emit = transpiler as unknown as { transpileCSharp (src: string): { content: string } };
    const pre = 'type Str = string | undefined;\nclass Test {\n signed (a: Str): Str { if (a === undefined) { return undefined; } return \'-\' + a; }\n currency (c) { return {}; }\n';
    const print = (body: string) => emit.transpileCSharp (pre + body + '\n}').content;
    const lit = print ('f (o, a: Str) { let x: Str = undefined; if (o) { x = this.signed (a); } return (x !== \'\') ? 1 : 0; }');
    if (!lit.includes ('string? x = null;') || !lit.includes ('(x != "")')) problems.push (`literal-compare seed: ${lit.replace (/\n/g, ' | ').slice (-400)}`);
    const row = print ('f (code: Str, n: Str) { const currency = this.currency (code); let id: Str = undefined; if (n === undefined) { id = currency[\'id\']; } return id.toUpperCase (); }');
    if (!row.includes ('string? id = null;') || !row.includes ('id.ToUpper()')) problems.push (`currency-row id write: ${row.replace (/\n/g, ' | ').slice (-400)}`);
    const hl: string = (transpiler as unknown as { transpileCSharpByPath (file: string): { content: string } }).transpileCSharpByPath ('./ts/src/hyperliquid.ts').content;
    const t0 = hl.search (/ transfer\(/i);
    const tb = (t0 < 0) ? '' : hl.slice (t0, hl.indexOf ('\n    }\n', t0));
    if (!tb.includes ('bool? isUnified = null;') || !tb.includes ('(isUnified == true)')) problems.push ('hyperliquid transfer isUnified not bool? / native ==');
    const wsu = print ('describe () { return { \'urls\': { \'api\': { \'ws\': { \'public\': \'wss://a\', \'private\': \'wss://b\' } } } }; }\n safeDict (o, k, d = undefined) { return d; }\n watch (u: string) { return u; }\n f (o) { const wsUrls = this.safeDict (this.urls[\'api\'], \'ws\', {}); let url: Str = undefined; if (o) { url = wsUrls[\'public\']; } else { url = wsUrls[\'private\']; } return this.watch (url as string); }');
    if (!wsu.includes ('string? url = null;') || !wsu.includes ('url = ((string)(wsUrls')) problems.push (`ws url element write: ${wsu.replace (/\n/g, ' | ').slice (-400)}`);
    return problems;
}
export function nullSeedReaderElementSnippetChecks (): string[] {
    const problems: string[] = [];
    const config = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const emit = transpiler as unknown as { transpileCSharp (src: string): { content: string } };
    const src = 'type NullableDict = { [key: string]: unknown } | undefined;\nclass Test {\n f (o, b: string) { let h: NullableDict = undefined; if (o) { h = { \'a\': 1 }; } const c = h; h = (c === undefined) ? {} : c; h[\'r\'] = b; return h; }\n}';
    const out = emit.transpileCSharp (src).content;
    if (!out.includes ('Dictionary<string, object> h = null;') || !out.includes ('h["r"] = b;')) problems.push (`const-copy self ternary: ${out.replace (/\n/g, ' | ').slice (-400)}`);
    return problems;
}
export function readerSeedElementWriteChecks (): string[] {
    const problems: string[] = [];
    const config = { verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } };
    const transpiler = new Transpiler (config);
    setupCsharpPrinter (transpiler);
    const emit = transpiler as unknown as { transpileCSharp (src: string): { content: string } };
    const pre = 'type Str = string | undefined;\nclass Test {\n safeString (o, k, d = undefined): Str { return d; }\n hash (a, b, c) { return a; }\n';
    const out = emit.transpileCSharp (pre + 'f (o) { let t = this.safeString (o, \'w\'); if (t !== undefined) { const p = t.split (\'@\'); t = p[0]; } return this.hash (t, 1, 1); }\n}').content;
    if (!out.includes ('string? t = this.safeString(') || !out.includes ('t.Split(') || !out.includes ('t = ((string)(p')) problems.push (`reader seed element write: ${out.replace (/\n/g, ' | ').slice (-400)}`);
    const kept = emit.transpileCSharp (pre + 'f (o, r: string) { let t = this.safeString (o, \'w\'); const p = r.split (\'@\'); t = p[0]; return this.hash (t, 1, 1); }\n}').content;
    if (!kept.includes ('object t = ')) problems.push (`reader seed element write without a native use retyped: ${kept.replace (/\n/g, ' | ').slice (-400)}`);
    const callee = emit.transpileCSharp (pre + 'enc (t: Str): Str { return t; }\n p (t: Str, po: boolean) { let i = \'GTC\'; if (t !== undefined) { i = this.enc (t); } if (po && (i !== \'RPI\')) { i = \'POST_ONLY\'; } return i; }\n}').content;
    if (!callee.includes ('string? i = "GTC";') || !callee.includes ('(i != "RPI")')) problems.push (`literal seed written from a string? method: ${callee.replace (/\n/g, ' | ').slice (-400)}`);
    return problems;
}
function filteredReturnIsTyped (value: string, targetType: string, methodLines: string[]): boolean | undefined {
    const head = /^this\.(?:filterBySinceLimit|filterBySymbolSinceLimit|filterByCurrencySinceLimit)\(([A-Za-z_]\w*),/.exec (value)
    if ((head === null) || (targetType !== 'List<Dictionary<string, object>>')) { return undefined }
    let depth = 0
    for (let k = value.indexOf ('('); k < value.length; k++) {
        const c = value[k]
        if ((c === '"') || (c === '\'')) { return undefined }
        depth += (c === '(') ? 1 : ((c === ')') ? -1 : 0)
        if ((depth === 0) && (k !== value.length - 1)) { return undefined }
    }
    if (depth !== 0) { return undefined }
    const types = csharpRetMethodBindings (methodLines).get (head[1])
    return ((types !== undefined) && (types.length === 1) && (types[0] === targetType)) ? true : undefined
}
function idictReturnIsTyped (expr: string, targetType: string, methodLines: string[]): boolean | undefined {
    if (targetType !== 'IDictionary<string, object>') { return undefined }
    const value = expr.trim ()
    if (value === 'null') { return true }
    if (/^this\.safeDict\(/.test (value)) {
        return csharpMatchingClose (value, value.indexOf ('('), '(', ')', '"') === value.length - 1
    }
    if (CSHARP_RET_IDENTIFIER.test (value)) {
        const types = csharpRetMethodBindings (methodLines).get (value)
        return (types !== undefined) && (types.length === 1) && ((types[0] === targetType) || (types[0] === 'Dictionary<string, object>')) // a Dictionary local converts implicitly to its own interface
    }
    return false
}
function outcomeReturnIsTyped (expr: string, targetType: string): boolean | undefined {
    if (targetType !== 'IDictionary<string, object>') { return undefined }
    const value = expr.trim ()
    const m = /^(?:await base\.FetchOutcome|this\.outcome|this\.safeOutcome)\(/.exec (value)
    if (m === null) { return undefined }
    return csharpMatchingClose (value, m[0].length - 1, '(', ')', '"') === value.length - 1 ? true : undefined
}
export function tupleSlotDictLetChecks (): string[] {
    const problems: string[] = [];
    const transpiler = new Transpiler ({ verbose: false, csharp: { parser: { NUM_LINES_END_FILE: 0, 'ELEMENT_ACCESS_WRAPPER_OPEN': 'getValue(', 'ELEMENT_ACCESS_WRAPPER_CLOSE': ')' } } } as any);
    setupCsharpPrinter (transpiler);
    const pre = 'type Dict = { [key: string]: any }; type Str = string | undefined;\nclass Test {\n getInstType (m: Str, p: Dict = {}): [Str, Dict] { return [ m, p ]; }\n fooAndParams (m: Str, p: Dict = {}): [Str, Dict] { return [ m, p ]; }\n extend (a, b = undefined): Dict { return a; }\n';
    const check = (name: string, body: string, expected: string) => {
        const out: string = (transpiler as any).transpileCSharp (pre + body + '\n}').content;
        if (!out.includes (expected)) { problems.push (`tuple slot dict let: ${name}: ${out.replace (/\n/g, ' | ').slice (-500)}`); }
    };
    check ('declared Dict written from slot 1', 'f (c, m: Str) { let t: Str = "SPOT"; let q: Dict = {}; if (c) { [ t, q ] = this.getInstType (m, q); } return this.extend (q, { "a": t }); }', 'IDictionary<string, object> q = new Dictionary<string, object>()');
    check ('unannotated let keeps object', 'f (c, m: Str) { let t: Str = "SPOT"; let q = {}; if (c) { [ t, q ] = this.getInstType (m, q); } return this.extend (q, { "a": t }); }', 'object q = new Dictionary<string, object>()');
    check ('unlisted helper keeps object', 'f (c, m: Str) { let t: Str = "SPOT"; let q: Dict = {}; if (c) { [ t, q ] = this.fooAndParams (m, q); } return this.extend (q, { "a": t }); }', 'object q = new Dictionary<string, object>()');
    check ('later write of another kind keeps object', 'f (c, m: Str) { let t: Str = "SPOT"; let q: Dict = {}; if (c) { [ t, q ] = this.getInstType (m, q); } q = (t as any); return this.extend (q, { "a": t }); }', 'object q = new Dictionary<string, object>()');
    return problems;
}
// --- route safeDeterministicCall overrides through the typed endpoint delegates before typeCores ---
function rewriteSafeDeterministicCallOverride (content: string): string {
    const marker = 'public async override Task<object> safeDeterministicCall(';
    if (!content.includes (marker)) { return content; }
    const lines = content.split ('\n');
    for (let i = 0; i < lines.length; i++) {
        if (!lines[i].includes (marker)) { continue; }
        const indent = lines[i].slice (0, lines[i].length - lines[i].trimStart ().length);
        let end = -1;
        for (let j = i + 1; j < lines.length; j++) {
            if (lines[j] === indent + '}') { end = j; break; }
        }
        if (end === -1) { break; }
        for (let j = i + 1; j < end; j++) {
            lines[j] = lines[j]
                .replace (/return await this\.[Ff]etchOHLCV\((.+)\);/, 'return await methodTimeframeEndpoint($1);')
                .replace (/return await this\.[Ff]etch(?:FundingRateHistory|Trades)\((.+)\);/, 'return await methodEndpoint($1);')
                .replace ('return new List<object>() {};', 'return new List<T>() {};');
        }
        break;
    }
    return lines.join ('\n');
}
// --- route bracket-dispatched exchange calls in generated tests through invokeExchangeDynamically ---
function rewriteTestCallDynamically (content: string): string {
    if (!content.includes ('callDynamically(exchange, ')) { return content; }
    const fn = content.includes ('string method = "watchLiquidations";') ? 'invokeExchangeDynamicallyList' : 'invokeExchangeDynamically';
    return content
        .replace (/await \(\(Task<object>\)callDynamically\(exchange, singularFetchName, new object\[\] \{ ([^}]+) \}\)\)/g, 'await invokeExchangeDynamicallyDict(exchange, singularFetchName, $1)')
        .replace (/await \(\(Task<object>\)callDynamically\(exchange, ([^,]+), new object\[\] \{\s*\}\)\)/g, `await ${fn}(exchange, $1)`)
        .replace (/await \(\(Task<object>\)callDynamically\(exchange, ([^,]+), new object\[\] \{ ([^}]+) \}\)\)/g, `await ${fn}(exchange, $1, $2)`);
}
// --- concrete struct / struct-list return identity ---
function structReturnIsTyped (expr: string, targetType: string, methodLines: string[]): boolean | undefined {
    const trimmed = expr.trim ();
    if (targetType === 'Dictionary<string, object>' && /^(?:this|base)\.extend\(/.test (trimmed) && csharpMatchingClose (trimmed, trimmed.indexOf ('('), '(', ')', '"') === trimmed.length - 1) {
        const arg0 = /^(?:this|base)\.extend\(([A-Za-z_]\w*)\s*,/.exec (trimmed);
        if (arg0 === null) { return true; }
        const types = csharpRetMethodBindings (methodLines).get (arg0[1]);
        if (types === undefined || !types.includes ('ccxt.TransferEntry')) { return true; }
    }
    if (targetType === 'Dictionary<string, object>' && /^(?:this|base)\.indexBy\(/.test (trimmed) && csharpMatchingClose (trimmed, trimmed.indexOf ('('), '(', ')', '"') === trimmed.length - 1) {
        const arg0 = /^(?:this|base)\.indexBy\(([A-Za-z_]\w*)\s*,/.exec (trimmed);
        if (arg0 === null) { return true; }
        const types = csharpRetMethodBindings (methodLines).get (arg0[1]);
        if (types === undefined || (!types.includes ('List<ccxt.DepositAddress>') && !types.includes ('IList<ccxt.DepositAddress>'))) { return true; }
    }
    let qual = '';
    if (/^[A-Za-z][A-Za-z0-9]*$/.test (targetType) && targetType !== 'Int64' && targetType !== 'string' && targetType !== 'object') {
        qual = 'ccxt.' + targetType;
    } else if (/^List<[A-Za-z][A-Za-z0-9]*>$/.test (targetType)) {
        const inner = targetType.slice (5, -1);
        if (inner !== 'Int64' && inner !== 'string' && inner !== 'object') { qual = 'List<ccxt.' + inner + '>'; }
    }
    if (qual === '') { return undefined; }
    const value = expr.trim ();
    if (value === '') { return undefined; }
    const bindings = csharpRetMethodBindings (methodLines);
    if (CSHARP_RET_IDENTIFIER.test (value)) {
        const types = bindings.get (value);
        if ((types !== undefined) && (types.length === 1) && (types[0] === qual)) { return true; }
    }
    const nullCoalesce = /^([A-Za-z_]\w*)\s*\?\?\s*new\s+([\w.]+)\(/.exec (value);
    if (nullCoalesce !== null && nullCoalesce[2] === qual) {
        const types = bindings.get (nullCoalesce[1]);
        if ((types !== undefined) && (types.length === 1) && (types[0] === qual + '?')) { return true; }
    }
    if (value.endsWith (': new ' + qual + '(new Dictionary<string, object>() {})')) { return true; }
    const filtered = /^this\.filterBySinceLimit\(([A-Za-z_]\w*), /.exec (value);
    if (filtered !== null && qual.startsWith ('List<ccxt.') && csharpMatchingClose (value, value.indexOf ('('), '(', ')', '"') === value.length - 1) {
        const types = bindings.get (filtered[1]);
        if ((types !== undefined) && (types.length === 1) && (types[0] === qual)) { return true; }
    }
    const extended = /^this\.extend\(([A-Za-z_]\w*), /.exec (value);
    if (extended !== null && qual === 'ccxt.TransferEntry' && csharpMatchingClose (value, value.indexOf ('('), '(', ')', '"') === value.length - 1) {
        const types = bindings.get (extended[1]);
        if ((types !== undefined) && (types.length === 1) && (types[0] === qual)) { return true; }
    }
    return undefined;
}
// --- concrete struct-list parsers & remaining typed-core consumers ---
function lowerNativeDictLiteral (value: string): string {
    let inner = value.trim ();
    if (inner.startsWith ('((object)') && inner.endsWith (')') && csharpMatchingClose (inner, 0, '(', ')', '"') === inner.length - 1) {
        inner = inner.slice ('((object)'.length, -1).trim ();
    }
    if (!inner.startsWith ('new Dictionary<string, object>() {') || !inner.endsWith ('}')) { return ''; }
    const brace = inner.indexOf ('{');
    return (csharpMatchingClose (inner, brace, '{', '}', '"') === inner.length - 1) ? inner : '';
}
function lowerStructListTypedCores (content: string): string {
    if (!/(?:parseMarginModifications|parseLongShortRatioHistory|ToMarginModificationList|ToLongShortRatioList|ToPredictionSettlementList|FromMarginModes|FromAccountList)\b/.test (content)) {
        return content;
    }
    let out = content;
    out = out.replace (
        /public virtual List<object> parseMarginModifications\(IList<object> response, IList<object> symbols = null, object symbolKey = null, object marketType = null\)\n(\s*)\{\n(\s*)List<object> marginModifications = new List<object>\(\) \{\};\n([\s\S]*?)marginModifications\.Add\((this\.parseMarginModification\([^\n]+\))\);/,
        'public virtual List<ccxt.MarginModification> parseMarginModifications(IList<object> response, IList<object> symbols = null, object symbolKey = null, object marketType = null)\n$1{\n$2List<ccxt.MarginModification> marginModifications = new List<ccxt.MarginModification>() {};\n$3marginModifications.Add(new ccxt.MarginModification($4));'
    );
    out = out.replace (
        /^(\s*)List<object> (\w+) = this\.parseMarginModifications\(([^\n]+)\);\n(\s*)return ccxt\.BaseExchange\.ToMarginModificationList\((this\.filterBySymbolSinceLimit\(\2,[^\n]+\))\);$/gm,
        '$1List<ccxt.MarginModification> $2 = this.parseMarginModifications($3);\n$4return $5;'
    );
    out = out.replace (
        /public virtual object parseLongShortRatioHistory\(IList<object> response, IDictionary<string, object> market = null, Int64\? since = null, Int64\? limit = null\)\n(\s*)\{\n(\s*)List<object> rates = new List<object>\(\) \{\};\n(\s*)for \(int i = 0; i < \(response\?\.Count \?\? 0\); i\+\+\)\n(\s*)\{\n(\s*)rates\.Add\((this\.parseLongShortRatio\([^\n]+\))\);\n(\s*)\}\n(\s*)List<object> sorted = this\.sortBy\(rates, "timestamp"\);/,
        'public virtual List<ccxt.LongShortRatio> parseLongShortRatioHistory(IList<object> response, IDictionary<string, object> market = null, Int64? since = null, Int64? limit = null)\n$1{\n$2List<ccxt.LongShortRatio> rates = new List<ccxt.LongShortRatio>() {};\n$3for (int i = 0; i < (response?.Count ?? 0); i++)\n$4{\n$5rates.Add(new ccxt.LongShortRatio($6));\n$7}\n$8List<ccxt.LongShortRatio> sorted = this.sortBy(rates, "timestamp");'
    );
    out = out.replace (
        /^(\s*)return ccxt\.BaseExchange\.ToLongShortRatioList\((this\.parseLongShortRatioHistory\([^\n]+\))\);$/gm,
        '$1return $2;'
    );
    out = out.replace (
        /^(\s*)List<object> parsed = new List<object>\(\) \{\};\n(\s*)for \(int i = 0; i < rawSettlementsLength; i\+\+\)\n(\s*)\{\n(\s*)parsed\.Add\((this\.parseSettlement\([^\n]+\))\);\n(\s*)\}\n(\s*)IDictionary<string, object> wantedOutcomeObj = ([^\n]+);\n(\s*)string\? wantedOutcome = ([^\n]+);\n(\s*)List<object> result = new List<object>\(\) \{\};\n(\s*)for \(int i = 0; i < \(parsed\?\.Count \?\? 0\); i\+\+\)\n(\s*)\{\n(\s*)Dictionary<string, object> settlement = \(\(Dictionary<string, object>\)parsed\[i\]\);\n(\s*)if \(\(\(wantedOutcome == null\)\) \|\| \(\(this\.safeString\(settlement, "outcome"\) == wantedOutcome\)\)\)\n(\s*)\{\n(\s*)result\.Add\(settlement\);\n(\s*)\}\n(\s*)\}\n(\s*)return ccxt\.BaseExchange\.ToPredictionSettlementList\((this\.filterBySinceLimit\(result, since, limit, "timestamp"\))\);$/gm,
        '$1List<ccxt.PredictionSettlement> parsed = new List<ccxt.PredictionSettlement>() {};\n$2for (int i = 0; i < rawSettlementsLength; i++)\n$3{\n$4parsed.Add(new ccxt.PredictionSettlement($5));\n$6}\n$7IDictionary<string, object> wantedOutcomeObj = $8;\n$9string? wantedOutcome = $10;\n$11List<ccxt.PredictionSettlement> result = new List<ccxt.PredictionSettlement>() {};\n$12for (int i = 0; i < (parsed?.Count ?? 0); i++)\n$13{\n$14ccxt.PredictionSettlement settlement = parsed[i];\n$15if (((wantedOutcome == null)) || ((settlement.outcome == wantedOutcome)))\n$16{\n$17result.Add(settlement);\n$18}\n$19}\n$20return $21;'
    );
    out = out.replace (
        /^(\s*)List<object> result = new List<object>\(\) \{\};\n(\s*)int rawTradesLength = rawTrades\.Count;\n(\s*)for \(int i = 0; i < rawTradesLength; i\+\+\)\n(\s*)\{\n(\s*)Dictionary<string, object> settlement = (this\.parseSettlement\([^\n]+\));\n(\s*)if \(\(\(wantedOutcomeId == null\)\) \|\| \(\(this\.safeString\(settlement, "outcomeId"\) == wantedOutcomeId\)\)\)\n(\s*)\{\n(\s*)result\.Add\(settlement\);\n(\s*)\}\n(\s*)\}\n(\s*)return ccxt\.BaseExchange\.ToPredictionSettlementList\(result\);$/gm,
        '$1List<ccxt.PredictionSettlement> result = new List<ccxt.PredictionSettlement>() {};\n$2int rawTradesLength = rawTrades.Count;\n$3for (int i = 0; i < rawTradesLength; i++)\n$4{\n$5ccxt.PredictionSettlement settlement = new ccxt.PredictionSettlement($6);\n$7if (((wantedOutcomeId == null)) || ((settlement.outcomeId == wantedOutcomeId)))\n$8{\n$9result.Add(settlement);\n$10}\n$11}\n$12return result;'
    );
    out = out.replace (
        /^(\s*)(?:object|I?Dictionary<string, object>) (\w+) = ccxt\.BaseExchange\.FromMarginModes\((await this\.FetchMarginModes\([^\n]+\))\);\n(\s*)IDictionary<string, object> (\w+) = this\.safeDict\(\2, \((\w+)\.ContainsKey\("(\w+)"\) \? \6\["\7"\] : null\)\);\n(\s*)if \(\(\5 == null\)\)\n(\s*)\{\n(\s*throw [^\n]+)\n(\s*)\}\n(\s*)return ccxt\.BaseExchange\.ToMarginMode\(\5\);$/gm,
        '$1ccxt.MarginModes $2 = $3;\n$4ccxt.MarginMode? $5 = ($2.marginModes != null && $6.ContainsKey("$7") && $6["$7"] is string $5Key && $2.marginModes.ContainsKey($5Key)) ? $2.marginModes[$5Key] : default(ccxt.MarginMode?);\n$8if (($5 == null))\n$9{\n$10\n$11}\n$12return $5.Value;'
    );
    out = out.replace (
        /^(\s*)List<object> accounts = ccxt\.BaseExchange\.FromAccountList\((await this\.FetchAccounts\(\))\);\n(\s*)int length = \(accounts\?\.Count \?\? 0\);\n(\s*)object selectedAccount = null;\n(\s*)if \(length > 1\)\n(\s*)\{\n(\s*)string\? accountId = this\.safeString\(parameters, "accountId"\);\n(\s*)if \(\(accountId == null\)\)\n(\s*)\{\n(\s*)List<object> accountIds = new List<object>\(\) \{\};\n(\s*)for \(int i = 0; i < length; i\+\+\)\n(\s*)\{\n(\s*)accountIds\.Add\(this\.safeString\(this\.safeDict\(accounts, i\), "id", ""\)\);\n(\s*)\}\n(\s*throw [^\n]+)\n(\s*)\} else\n(\s*)\{\n(\s*)Dictionary<string, object> accountsById = this\.indexBy\(accounts, "id"\);\n(\s*)selectedAccount = this\.safeDict\(accountsById, accountId\);\n(\s*)\}\n(\s*)\} else if \(length > 0\)\n(\s*)\{\n(\s*)selectedAccount = \(accounts != null && 0 < accounts\.Count \? accounts\[0\] : null\);\n(\s*)\}\n(\s*)Dictionary<string, object> mainAccount = this\.extend\(new Dictionary<string, object>\(\) \{\}, this\.safeDict\(selectedAccount, "info"\)\);$/gm,
        '$1List<ccxt.Account> accounts = $2;\n$3int length = (accounts?.Count ?? 0);\n$4ccxt.Account? selectedAccount = null;\n$5if (length > 1)\n$6{\n$7string? accountId = this.safeString(parameters, "accountId");\n$8if ((accountId == null))\n$9{\n$10List<object> accountIds = new List<object>() {};\n$11for (int i = 0; i < length; i++)\n$12{\n$13accountIds.Add(accounts[i].id ?? "");\n$14}\n$15\n$16} else\n$17{\n$18Dictionary<string, ccxt.Account> accountsById = this.indexBy(accounts, "id");\n$19selectedAccount = (accountId != null && accountsById.ContainsKey(accountId)) ? accountsById[accountId] : default(ccxt.Account?);\n$20}\n$21} else if (length > 0)\n$22{\n$23selectedAccount = (accounts != null && 0 < accounts.Count ? accounts[0] : default(ccxt.Account?));\n$24}\n$25Dictionary<string, object> mainAccount = this.extend(new Dictionary<string, object>() {}, selectedAccount?.info);'
    );
    return out;
}
// --- concrete typed-core returns and consumers ---
function lowerCoreReturnsAndConsumers (content: string): string {
    const lines = content.split ('\n');
    const findBounds = (sigIdx: number, indent: string): [ number, number ] | undefined => {
        let start = sigIdx + 1;
        while (start < lines.length && lines[start].trim () !== '{') { start++; }
        if (start >= lines.length) { return undefined; }
        for (let j = start + 1; j < lines.length; j++) {
            if (lines[j] === indent + '}') { return [ start, j ]; }
        }
        return undefined;
    };
    const scopeEndOf = (start: number, bodyEnd: number): number => {
        let depth = 0;
        for (let k = start; k < bodyEnd; k++) {
            const text = lines[k];
            if (text.trim ().startsWith ('//')) { continue; }
            const masked = csharpHelperMaskLine (text);
            for (let p = 0; p < masked.length; p++) {
                if (masked[p] === '{') { depth++; } else if (masked[p] === '}') { depth--; if (depth < 0) { return k; } }
            }
        }
        return bodyEnd;
    };
    const mentionsIn = (id: string, from: number, end: number) => identifierMentionedInLines (lines, id, from, end);
    const wrapDictLiteral = (startLine: number, openCol: number, bodyEnd: number, structType: string) => wrapMultilineStructExpr (lines, startLine, openCol, bodyEnd, '{', '}', `new ${structType}(`);
    let retypedMyriadOrderToTrade = false;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const adlM = /^(\s*)public virtual object parseADLRanks\(/.exec (line);
        if (adlM !== null) {
            const b = findBounds (i, adlM[1]);
            if (b !== undefined) {
                lines[i] = line.replace ('public virtual object parseADLRanks(', 'public virtual List<ccxt.ADL> parseADLRanks(');
                for (let k = b[0] + 1; k < b[1]; k++) {
                    lines[k] = lines[k]
                        .replace ('List<object> result = new List<object>() {};', 'List<ccxt.ADL> result = new List<ccxt.ADL>() {};')
                        .replace ('result.Add(rank);', 'result.Add(new ccxt.ADL(rank));');
                }
                i = b[1]; continue;
            }
        }
        const fAdlM = /^(\s*)public virtual object filterByArrayADLRanks\(object objects, string key, object values = null\)/.exec (line);
        if (fAdlM !== null) {
            const b = findBounds (i, fAdlM[1]);
            if (b !== undefined) {
                lines[i] = line.replace ('public virtual object filterByArrayADLRanks(object objects, string key, object values = null)', 'public virtual List<ccxt.ADL> filterByArrayADLRanks(IList<ccxt.ADL> objects, string key, object values = null)');
                for (let k = b[0] + 1; k < b[1]; k++) {
                    lines[k] = lines[k].replace ('return this.filterByArray(objects,key, values, false);', 'return this.filterByArrayPositions(objects, key, values);');
                }
                i = b[1]; continue;
            }
        }
        const convM = /^(\s*)public virtual object parseConversions\(/.exec (line);
        if (convM !== null) {
            const b = findBounds (i, convM[1]);
            if (b !== undefined) {
                lines[i] = line.replace ('public virtual object parseConversions(', 'public virtual List<ccxt.Conversion> parseConversions(');
                for (let k = b[0] + 1; k < b[1]; k++) {
                    lines[k] = lines[k]
                        .replace ('List<object> result = new List<object>() {};', 'List<ccxt.Conversion> result = new List<ccxt.Conversion>() {};')
                        .replace ('result.Add(conversion);', 'result.Add(new ccxt.Conversion(conversion));')
                        .replace ('List<object> sorted = this.sortBy(result, "timestamp");', 'List<ccxt.Conversion> sorted = this.sortBy(result, "timestamp");')
                        .replace ('List<object> fromConversion = this.filterBy(sorted, "fromCurrency", currencyCode);', 'List<ccxt.Conversion> fromConversion = this.filterBy(sorted, "fromCurrency", currencyCode);')
                        .replace ('List<object> toConversion = this.filterBy(sorted, "toCurrency", currencyCode);', 'List<ccxt.Conversion> toConversion = this.filterBy(sorted, "toCurrency", currencyCode);')
                        .replace ('List<object> both = this.arrayConcat(fromConversion, toConversion);', 'List<ccxt.Conversion> both = this.arrayConcat(fromConversion, toConversion);');
                }
                i = b[1]; continue;
            }
        }
        const ltM = /^(\s*)public (virtual|override) List<object> (parseMarketLeverageTiers|parseEmulatedLeverageTiers)\(/.exec (line);
        if (ltM !== null) {
            const b = findBounds (i, ltM[1]);
            if (b !== undefined) {
                lines[i] = line.replace (`public ${ltM[2]} List<object> ${ltM[3]}(`, `public ${ltM[2]} List<ccxt.LeverageTier> ${ltM[3]}(`);
                for (let k = b[0] + 1; k < b[1]; k++) {
                    if (lines[k].includes ('List<object> tiers = new List<object>() {};')) {
                        lines[k] = lines[k].replace ('List<object> tiers = new List<object>() {};', 'List<ccxt.LeverageTier> tiers = new List<ccxt.LeverageTier>() {};');
                        continue;
                    }
                    const addIdx = lines[k].indexOf ('tiers.Add(new Dictionary<string, object>() {');
                    if (addIdx >= 0) {
                        wrapDictLiteral (k, addIdx + 'tiers.Add('.length, b[1], 'ccxt.LeverageTier');
                        continue;
                    }
                    const retListIdx = lines[k].indexOf ('return new List<object>() {new Dictionary<string, object>() {');
                    if (retListIdx >= 0) {
                        lines[k] = lines[k].replace ('return new List<object>() {new Dictionary<string, object>() {', 'return new List<ccxt.LeverageTier>() {new Dictionary<string, object>() {');
                        const dictIdx = lines[k].indexOf ('new Dictionary<string, object>() {');
                        wrapDictLiteral (k, dictIdx, b[1], 'ccxt.LeverageTier');
                    }
                }
                i = b[1]; continue;
            }
        }
        const sigM = /^(\s*)public async (?:virtual|override) Task(?:<([\w.<>, ?]+)>)? (\w+)\(/.exec (line);
        if (sigM === null) { continue; }
        const bounds = findBounds (i, sigM[1]);
        if (bounds === undefined) { continue; }
        const [ bodyStart, bodyEnd ] = bounds;
        const retType = sigM[2] ?? '';
        for (let k = bodyStart + 1; k < bodyEnd; k++) {
            if (lines[k].includes ('ccxt.BaseExchange.ToADLList(this.parseADLRanks(')) {
                lines[k] = lines[k].replace (/return ccxt\.BaseExchange\.ToADLList\((this\.parseADLRanks\(.+\))\);/, 'return $1;');
            } else if (lines[k].includes ('ccxt.BaseExchange.ToConversionList(this.parseConversions(')) {
                lines[k] = lines[k].replace (/return ccxt\.BaseExchange\.ToConversionList\((this\.parseConversions\(.+\))\);/, 'return $1;');
            } else if (lines[k].includes ('ccxt.BaseExchange.ToLeverageTierList(this.parseMarketLeverageTiers(')) {
                lines[k] = lines[k].replace (/return ccxt\.BaseExchange\.ToLeverageTierList\((this\.parseMarketLeverageTiers\(.+\))\);/, 'return $1;');
            }
        }
        if (retType === 'List<ccxt.ADL>') {
            let retIdx = -1, declIdx = -1, addIdx = -1;
            for (let k = bodyStart + 1; k < bodyEnd; k++) {
                if (lines[k].includes ('List<object> result = new List<object>() {};')) { declIdx = k; }
                if (/^\s*result\.Add\(this\.parseADLRank\(.+\)\);$/.test (lines[k])) { addIdx = k; }
                if (lines[k].includes ('return ccxt.BaseExchange.ToADLList(this.filterByArrayADLRanks(result, "symbol", symbolsNormalized));')) { retIdx = k; }
            }
            if (declIdx >= 0 && addIdx >= 0 && retIdx >= 0) {
                lines[declIdx] = lines[declIdx].replace ('List<object> result = new List<object>() {};', 'List<ccxt.ADL> result = new List<ccxt.ADL>() {};');
                lines[addIdx] = lines[addIdx].replace (/result\.Add\((this\.parseADLRank\(.+\))\);/, 'result.Add(new ccxt.ADL($1));');
                lines[retIdx] = lines[retIdx].replace ('return ccxt.BaseExchange.ToADLList(this.filterByArrayADLRanks(result, "symbol", symbolsNormalized));', 'return this.filterByArrayADLRanks(result, "symbol", symbolsNormalized);');
            }
        }
        if (retType === 'ccxt.LeverageTiers') {
            let tiersDecl = -1, tierRead = -1, symRead = -1;
            for (let k = bodyStart + 1; k < bodyEnd; k++) {
                if (lines[k].includes ('List<object> tiers = this.parseMarketLeverageTiers(data);')) { tiersDecl = k; }
                if (lines[k].includes ('IDictionary<string, object> tier = this.safeDict(tiers, i);')) { tierRead = k; }
                if (lines[k].includes ('string? symbol = this.safeString(tier, "symbol");')) { symRead = k; }
            }
            if (tiersDecl >= 0 && tierRead > tiersDecl && symRead === tierRead + 1) {
                lines[tiersDecl] = lines[tiersDecl].replace ('List<object> tiers = this.parseMarketLeverageTiers(data);', 'List<ccxt.LeverageTier> tiers = this.parseMarketLeverageTiers(data);');
                lines[tierRead] = lines[tierRead].replace ('IDictionary<string, object> tier = this.safeDict(tiers, i);', 'ccxt.LeverageTier tier = tiers[i];');
                lines[symRead] = lines[symRead].replace ('string? symbol = this.safeString(tier, "symbol");', 'string? symbol = tier.symbol;');
            }
        }
        if (retType === 'ccxt.DepositAddress') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const dm = /^(\s*)(?:object|I?Dictionary<string, object>) (\w+) = (?:ccxt\.BaseExchange\.FromDepositAddresses\((await this\.FetchDepositAddressesByNetwork\(.+\))\)|(await this\.FetchDepositAddressesByNetwork\(.+\)));$/.exec (lines[j]);
                if (dm === null) { continue; }
                const pad = dm[1];
                const rootVar = dm[2];
                const awaitExpr = dm[3] ?? dm[4];
                const end = scopeEndOf (j + 1, bodyEnd);
                const tracked = new Set<string> ([ rootVar ]);
                const edits = new Map<number, string> ();
                edits.set (j, `${pad}ccxt.DepositAddresses ${rootVar} = ${awaitExpr};`);
                if (j + 1 < end) {
                    const aliasM = new RegExp ('^(\\s*)(?:object|I?Dictionary<string, object>) (\\w+) = ' + rootVar + ';$').exec (lines[j + 1]);
                    if (aliasM !== null) {
                        tracked.add (aliasM[2]);
                        edits.set (j + 1, `${aliasM[1]}ccxt.DepositAddresses ${aliasM[2]} = ${rootVar};`);
                    }
                }
                let ok = true;
                for (let k = j + 1; k < end && ok; k++) {
                    if (edits.has (k)) { continue; }
                    const raw = lines[k];
                    if (raw.trim ().startsWith ('//')) { continue; }
                    const masked = csharpHelperMaskLine (raw);
                    let hitVar: string | undefined;
                    for (const w of tracked) { if (new RegExp ('\\b' + w + '\\b').test (masked)) { hitVar = w; break; } }
                    if (hitVar === undefined) { continue; }
                    const w = hitVar;
                    let rewritten = raw;
                    const selRe = new RegExp ('(this\\.selectNetworkKeyFromNetworks\\([^;]+, )' + w + '(, [^;]+\\))');
                    if (selRe.test (rewritten)) {
                        rewritten = rewritten.replace (selRe, `$1${w}.depositAddresses$2`);
                        edits.set (k, rewritten); continue;
                    }
                    const extM = new RegExp ('^(\\s*)Dictionary<string, object> (\\w+) = this\\.extend\\(new Dictionary<string, object>\\(\\) \\{\\}, ' + w + '\\);$').exec (rewritten);
                    if (extM !== null) {
                        edits.set (k, `${extM[1]}Dictionary<string, ccxt.DepositAddress> ${extM[2]} = ${w}.depositAddresses ?? new Dictionary<string, ccxt.DepositAddress>();`);
                        continue;
                    }
                    const keysM = new RegExp ('^(\\s*)List<object> (\\w+) = new List<object>\\(' + w + '\\.Keys\\);$').exec (rewritten);
                    if (keysM !== null) {
                        edits.set (k, `${keysM[1]}List<object> ${keysM[2]} = (${w}.depositAddresses != null ? new List<object>(${w}.depositAddresses.Keys) : new List<object>());`);
                        continue;
                    }
                    const retM = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToDepositAddress\\(this\\.safeDict\\(' + w + ', (.+)\\)\\);$').exec (rewritten);
                    if (retM !== null) {
                        edits.set (k, `${retM[1]}return ((${retM[2]}) is string _dk${k} && ${w}.depositAddresses != null && ${w}.depositAddresses.TryGetValue(_dk${k}, out var _dv${k}) ? _dv${k} : default(ccxt.DepositAddress));`);
                        continue;
                    }
                    const itemM = new RegExp ('^(\\s*)IDictionary<string, object> (\\w+) = this\\.safeDict\\(' + w + ', (.+)\\);$').exec (rewritten);
                    if (itemM !== null) {
                        const item = itemM[2];
                        const itemEnd = scopeEndOf (k + 1, end);
                        const itemHits = mentionsIn (item, k + 1, itemEnd);
                        if (itemHits.length === 2 && new RegExp ('^\\s*if \\(\\(' + item + ' == null\\)\\)$').test (lines[itemHits[0]])) {
                            const rItemM = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToDepositAddress\\(' + item + '\\);$').exec (lines[itemHits[1]]);
                            if (rItemM !== null) {
                                edits.set (k, `${itemM[1]}ccxt.DepositAddress? ${item} = ((${itemM[3]}) is string _dk${k} && ${w}.depositAddresses != null && ${w}.depositAddresses.TryGetValue(_dk${k}, out var _dv${k}) ? _dv${k} : default(ccxt.DepositAddress?));`);
                                edits.set (itemHits[1], `${rItemM[1]}return ${item}.Value;`);
                                continue;
                            }
                        }
                    }
                    const orig = rewritten;
                    rewritten = rewritten
                        .replace (new RegExp ('\\(\\(this\\.safeDict\\(' + w + ', (\\w+)\\) == null\\)\\)', 'g'), `!((${w}.depositAddresses != null && $1 != null && ${w}.depositAddresses.ContainsKey($1)))`)
                        .replace (new RegExp ('\\b' + w + '\\?\\.ContainsKey\\(', 'g'), `${w}.depositAddresses?.ContainsKey(`)
                        .replace (new RegExp ('\\b' + w + '\\.ContainsKey\\(([^)]+)\\)', 'g'), `(${w}.depositAddresses != null && ${w}.depositAddresses.ContainsKey($1))`);
                    const residual = csharpHelperMaskLine (rewritten).replace (new RegExp ('\\b' + w + '\\.depositAddresses\\b', 'g'), '');
                    if (rewritten !== orig && !new RegExp ('\\b' + w + '\\b').test (residual)) {
                        edits.set (k, rewritten); continue;
                    }
                    ok = false;
                }
                if (ok) {
                    for (const [ ln, text ] of edits) { lines[ln] = text; }
                }
            }
        }
        if (retType === 'ccxt.FundingRate') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const fm = /^(\s*)(?:object|I?Dictionary<string, object>) (\w+) = (?:ccxt\.BaseExchange\.FromFundingRates\((await this\.(?:FetchFundingRates|FetchFundingIntervals|WatchFundingRates)\(.+\))\)|(await this\.(?:FetchFundingRates|FetchFundingIntervals|WatchFundingRates)\(.+\)));$/.exec (lines[j]);
                if (fm === null) { continue; }
                const pad = fm[1];
                const r = fm[2];
                const awaitExpr = fm[3] ?? fm[4];
                const end = scopeEndOf (j + 1, bodyEnd);
                const rHits = mentionsIn (r, j + 1, end);
                if (rHits.length !== 1) { continue; }
                const hLine = lines[rHits[0]];
                const directRet = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToFundingRate\\(this\\.safe(?:Dict|Value)\\(' + r + ', (.+)\\)\\);$').exec (hLine);
                if (directRet !== null) {
                    lines[j] = `${pad}ccxt.FundingRates ${r} = ${awaitExpr};`;
                    lines[rHits[0]] = `${directRet[1]}return ((${directRet[2]}) is string _fk${rHits[0]} && ${r}.fundingRates != null && ${r}.fundingRates.TryGetValue(_fk${rHits[0]}, out var _fv${rHits[0]}) ? _fv${rHits[0]} : default(ccxt.FundingRate));`;
                    continue;
                }
                const dm = new RegExp ('^(\\s*)(?:object|I?Dictionary<string, object>) (\\w+) = this\\.safeDict\\(' + r + ', (.+)\\);$').exec (hLine);
                if (dm === null) { continue; }
                const [ , pad2, item, keyExpr ] = dm;
                const itemHits = mentionsIn (item, rHits[0] + 1, end);
                const retRe = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToFundingRate\\(' + item + '\\);$');
                if (itemHits.length === 1) {
                    const rm = retRe.exec (lines[itemHits[0]]);
                    if (rm === null) { continue; }
                    lines[j] = `${pad}ccxt.FundingRates ${r} = ${awaitExpr};`;
                    lines[rHits[0]] = `${pad2}ccxt.FundingRate ${item} = ((${keyExpr}) is string _fk${rHits[0]} && ${r}.fundingRates != null && ${r}.fundingRates.TryGetValue(_fk${rHits[0]}, out var _fv${rHits[0]}) ? _fv${rHits[0]} : default(ccxt.FundingRate));`;
                    lines[itemHits[0]] = `${rm[1]}return ${item};`;
                } else if (itemHits.length === 2 && new RegExp ('^\\s*if \\(\\(' + item + ' == null\\)\\)$').test (lines[itemHits[0]])) {
                    const rm = retRe.exec (lines[itemHits[1]]);
                    if (rm === null) { continue; }
                    lines[j] = `${pad}ccxt.FundingRates ${r} = ${awaitExpr};`;
                    lines[rHits[0]] = `${pad2}ccxt.FundingRate? ${item} = ((${keyExpr}) is string _fk${rHits[0]} && ${r}.fundingRates != null && ${r}.fundingRates.TryGetValue(_fk${rHits[0]}, out var _fv${rHits[0]}) ? _fv${rHits[0]} : default(ccxt.FundingRate?));`;
                    lines[itemHits[1]] = `${rm[1]}return ${item}.Value;`;
                }
            }
        }
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const pm = /^(\s*)(?:object|I?List<object>) (\w+) = ccxt\.BaseExchange\.FromPredictionOrderList\((await this\.\w+\(.+\))\);$/.exec (lines[j]);
            if (pm === null) { continue; }
            const [ , pad, r, awaitExpr ] = pm;
            const end = scopeEndOf (j + 1, bodyEnd);
            const rHits = mentionsIn (r, j + 1, end);
            if (rHits.length === 1) {
                const dm = new RegExp ('^(\\s*)IDictionary<string, object> (\\w+) = this\\.safeDict\\(' + r + ', 0(?:, new Dictionary<string, object>\\(\\) \\{\\})?\\);$').exec (lines[rHits[0]]);
                if (dm !== null) {
                    const [ , pad2, item ] = dm;
                    const itemHits = mentionsIn (item, rHits[0] + 1, end);
                    const retRe = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToPredictionOrder\\(' + item + '\\);$');
                    if (itemHits.length === 1) {
                        const rm = retRe.exec (lines[itemHits[0]]);
                        if (rm !== null) {
                            lines[j] = `${pad}List<ccxt.PredictionOrder> ${r} = ${awaitExpr};`;
                            lines[rHits[0]] = `${pad2}ccxt.PredictionOrder ${item} = (${r} != null && ${r}.Count > 0) ? ${r}[0] : default(ccxt.PredictionOrder);`;
                            lines[itemHits[0]] = `${rm[1]}return ${item};`;
                            continue;
                        }
                    } else if (itemHits.length === 2 && new RegExp ('^\\s*if \\(\\(' + item + ' == null\\)\\)$').test (lines[itemHits[0]])) {
                        const rm = retRe.exec (lines[itemHits[1]]);
                        if (rm !== null) {
                            lines[j] = `${pad}List<ccxt.PredictionOrder> ${r} = ${awaitExpr};`;
                            lines[rHits[0]] = `${pad2}ccxt.PredictionOrder? ${item} = (${r} != null && ${r}.Count > 0) ? ${r}[0] : default(ccxt.PredictionOrder?);`;
                            lines[itemHits[1]] = `${rm[1]}return ${item}.Value;`;
                            continue;
                        }
                    }
                }
            }
            if (rHits.length === 2 && retType === 'List<ccxt.PredictionOrder>') {
                const forM = new RegExp ('^\\s*for \\(int (\\w+) = 0; \\1 < \\(' + r + '\\?\\.Count \\?\\? 0\\); \\1\\+\\+\\)$').exec (lines[rHits[0]]);
                const elemM = forM === null ? null : new RegExp ('^(\\s*)IDictionary<string, object> (\\w+) = \\(\\(IDictionary<string, object>\\)' + r + '\\[' + forM[1] + '\\]\\);$').exec (lines[rHits[1]]);
                if (forM !== null && elemM !== null) {
                    const [ , idxVar ] = forM;
                    const [ , elemPad, elem ] = elemM;
                    const elemEnd = scopeEndOf (rHits[1] + 1, end);
                    const elemHits = mentionsIn (elem, rHits[1] + 1, elemEnd);
                    if (elemHits.length === 2) {
                        const stM = new RegExp ('^(\\s*)string\\? (\\w+) = this\\.safeString\\(' + elem + ', "status"\\);$').exec (lines[elemHits[0]]);
                        const addM = new RegExp ('^\\s*(\\w+)\\.Add\\(' + elem + '\\);$').exec (lines[elemHits[1]]);
                        if (stM !== null && addM !== null) {
                            const acc = addM[1];
                            const accHits = mentionsIn (acc, j + 1, end);
                            const accDeclM = accHits.length === 3 ? new RegExp ('^(\\s*)List<object> ' + acc + ' = new List<object>\\(\\) \\{\\};$').exec (lines[accHits[0]]) : null;
                            const accRetM = accHits.length === 3 ? new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToPredictionOrderList\\((this\\.filterBySinceLimit\\(' + acc + ', .+\\))\\);$').exec (lines[accHits[2]]) : null;
                            if (accDeclM !== null && accHits[1] === elemHits[1] && accRetM !== null) {
                                lines[j] = `${pad}List<ccxt.PredictionOrder> ${r} = ${awaitExpr};`;
                                lines[accHits[0]] = `${accDeclM[1]}List<ccxt.PredictionOrder> ${acc} = new List<ccxt.PredictionOrder>() {};`;
                                lines[rHits[1]] = `${elemPad}ccxt.PredictionOrder ${elem} = ${r}[${idxVar}];`;
                                lines[elemHits[0]] = `${stM[1]}string? ${stM[2]} = ${elem}.status;`;
                                lines[accHits[2]] = `${accRetM[1]}return ${accRetM[2]};`;
                                continue;
                            }
                        }
                    }
                }
            }
            if (rHits.length === 2) {
                const lenM = new RegExp ('^\\s*int (\\w+) = \\(' + r + '\\?\\.Count \\?\\? 0\\);$').exec (lines[rHits[0]]);
                const elemM = new RegExp ('^(\\s*)IDictionary<string, object> (\\w+) = \\(\\(IDictionary<string, object>\\)\\(' + r + ' != null && (\\w+) < ' + r + '\\.Count \\? ' + r + '\\[\\3\\] : null\\)\\);$').exec (lines[rHits[1]]);
                if (lenM !== null && elemM !== null) {
                    const [ , elemPad, elem, idxVar ] = elemM;
                    const elemEnd = scopeEndOf (rHits[1] + 1, end);
                    const elemHits = mentionsIn (elem, rHits[1] + 1, elemEnd);
                    if (elemHits.length === 1 && new RegExp ('this\\.orderToTrade\\(' + elem + '\\)').test (lines[elemHits[0]])) {
                        lines[j] = `${pad}List<ccxt.PredictionOrder> ${r} = ${awaitExpr};`;
                        lines[rHits[1]] = `${elemPad}ccxt.PredictionOrder ${elem} = (${r} != null && ${idxVar} < ${r}.Count ? ${r}[${idxVar}] : default(ccxt.PredictionOrder));`;
                        retypedMyriadOrderToTrade = true;
                        continue;
                    }
                }
            }
        }
        if (retType === 'ccxt.PredictionEvent') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const em = /^(\s*)(?:object|I?List<object>) (\w+) = ccxt\.BaseExchange\.FromPredictionEventList\((await this\.\w+\(.+\))\);$/.exec (lines[j]);
                if (em === null) { continue; }
                const [ , pad, r, awaitExpr ] = em;
                const end = scopeEndOf (j + 1, bodyEnd);
                const rHits = mentionsIn (r, j + 1, end);
                if (rHits.length !== 1) { continue; }
                const rm = new RegExp ('^(\\s*)return (?:ccxt\\.BaseExchange\\.ToPredictionEvent|new ccxt\\.PredictionEvent)\\(this\\.safeDict\\(' + r + ', 0\\)\\);$').exec (lines[rHits[0]]);
                if (rm === null) { continue; }
                lines[j] = `${pad}List<ccxt.PredictionEvent> ${r} = ${awaitExpr};`;
                lines[rHits[0]] = `${rm[1]}return (${r} != null && ${r}.Count > 0) ? ${r}[0] : default(ccxt.PredictionEvent);`;
            }
        }
        if (retType === 'List<ccxt.MarketInterface>') {
            const typedMarketLists = new Set<string> ();
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const arrM = /^\s*List<ccxt\.MarketInterface>\[\] (\w+) = await Task\.WhenAll\(/.exec (lines[j]);
                if (arrM !== null) {
                    for (let k = j + 1; k < bodyEnd; k++) {
                        const elemM = new RegExp ('^\\s*var (\\w+) = ' + arrM[1] + '\\[\\d+\\];$').exec (lines[k]);
                        if (elemM !== null) { typedMarketLists.add (elemM[1]); }
                    }
                }
                const catM = /^(\s*)List<object> (\w+) = this\.arrayConcat\((\w+), (\w+)\);$/.exec (lines[j]);
                if (catM !== null && typedMarketLists.has (catM[3]) && typedMarketLists.has (catM[4])) {
                    const resVar = catM[2];
                    const end = scopeEndOf (j + 1, bodyEnd);
                    const rHits = mentionsIn (resVar, j + 1, end);
                    const retM = rHits.length > 0 ? new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToMarketInterfaceList\\(' + resVar + '\\);$').exec (lines[rHits[rHits.length - 1]]) : null;
                    const allCat = retM !== null && rHits.slice (0, -1).every ((ln) => new RegExp ('^\\s*' + resVar + ' = this\\.arrayConcat\\(' + resVar + ', (\\w+)\\);$').test (lines[ln]));
                    if (retM !== null && allCat) {
                        lines[j] = `${catM[1]}List<ccxt.MarketInterface> ${resVar} = this.arrayConcat(${catM[3]}, ${catM[4]});`;
                        lines[rHits[rHits.length - 1]] = `${retM[1]}return ${resVar};`;
                        continue;
                    }
                }
                const mm = /^(\s*)(?:object|I?List<object>) (\w+) = ccxt\.BaseExchange\.FromMarketInterfaceList\((await this\.\w+\(.+\))\);$/.exec (lines[j]);
                if (mm === null) { continue; }
                const [ , pad, r, awaitExpr ] = mm;
                const end = scopeEndOf (j + 1, bodyEnd);
                const rHits = mentionsIn (r, j + 1, end);
                if (rHits.length !== 1) { continue; }
                const rm = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToMarketInterfaceList\\(this\\.filterBy\\(' + r + ', ([^)]+)\\)\\);$').exec (lines[rHits[0]]);
                if (rm === null) { continue; }
                lines[j] = `${pad}List<ccxt.MarketInterface> ${r} = ${awaitExpr};`;
                lines[rHits[0]] = `${rm[1]}return this.filterBy(${r}, ${rm[2]});`;
            }
        }
        if (retType === 'List<ccxt.DepositAddress>') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const accM = /^(\s*)List<object> (\w+) = new List<object>\(\) \{\};$/.exec (lines[j]);
                if (accM === null) { continue; }
                const [ , pad, acc ] = accM;
                const end = scopeEndOf (j + 1, bodyEnd);
                const accHits = mentionsIn (acc, j + 1, end);
                if (accHits.length !== 2) { continue; }
                const addIdx = lines[accHits[0]].indexOf (`${acc}.Add(new Dictionary<string, object>() {`);
                const retM = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToDepositAddressList\\(' + acc + '\\);$').exec (lines[accHits[1]]);
                if (addIdx >= 0 && retM !== null) {
                    lines[j] = `${pad}List<ccxt.DepositAddress> ${acc} = new List<ccxt.DepositAddress>() {};`;
                    wrapDictLiteral (accHits[0], addIdx + `${acc}.Add(`.length, bodyEnd, 'ccxt.DepositAddress');
                    lines[accHits[1]] = `${retM[1]}return ${acc};`;
                }
            }
        }
        i = bodyEnd;
    }
    if (retypedMyriadOrderToTrade) {
        for (let i = 0; i < lines.length; i++) {
            const om = /^(\s*)public virtual Dictionary<string, object> orderToTrade\(IDictionary<string, object> order\)$/.exec (lines[i]);
            if (om === null) { continue; }
            const b = findBounds (i, om[1]);
            if (b === undefined) { continue; }
            lines[i] = `${om[1]}public virtual Dictionary<string, object> orderToTrade(ccxt.PredictionOrder order)`;
            for (let k = b[0] + 1; k < b[1]; k++) {
                lines[k] = lines[k]
                    .replace (/this\.safeInteger\(order, "timestamp"\)/g, 'order.timestamp')
                    .replace (/this\.safeString\(order, "(id|type|outcome|outcomeId|label|market|side)"\)/g, 'order.$1')
                    .replace (/this\.safeNumber\(order, "(price|filled)"\)/g, 'order.$1')
                    .replace ('this.safeDict(order, "info", new Dictionary<string, object>() {})', '(order.info ?? new Dictionary<string, object>() {})');
            }
            break;
        }
    }
    return lines.join ('\n');
}
// --- concrete typing for 10-15-site TypedCores converters ---
const STRUCT_TO_PASS1: Record<string, string> = {
    'ToDepositAddresses': 'DepositAddresses', 'ToLeverageTiers': 'LeverageTiers', 'ToMarginMode': 'MarginMode', 'ToOpenInterests': 'OpenInterests',
    'ToOrderBook': 'OrderBook', 'ToPositionModeInfo': 'PositionModeInfo', 'ToPredictionOrderBook': 'PredictionOrderBook', 'ToPredictionTickers': 'PredictionTickers',
};
const STRUCT_TO_PASS2: Record<string, string> = { 'ToConversion': 'Conversion', 'ToDepositWithdrawFees': 'DepositWithdrawFees', 'ToPredictionOrder': 'PredictionOrder' };
const STRUCT_TO_PASS3: Record<string, string> = { 'ToStatus': 'Status', 'ToOpenInterest': 'OpenInterest', 'ToLeverage': 'Leverage', 'ToTradingFeeInterface': 'TradingFeeInterface', 'ToPosition': 'Position' };
const STRUCT_TO_PASS4: Record<string, string> = { 'ToDepositAddress': 'DepositAddress', 'ToFundingRate': 'FundingRate', 'ToFundingRates': 'FundingRates', 'ToTradingFees': 'TradingFees', 'ToTransferEntry': 'TransferEntry' };
const DICT_RETURNING_PASS1 = new Set ([ 'extend', 'parseContractOrderBook', 'parseLeverageTiers', 'parseMarginMode', 'parseMarginModeFromSetting', 'parseOpenInterests', 'parseSxbetTickersByHash', 'safePredictionOrderBook' ]);
const DICT_RETURNING_PASS3 = new Set ([ 'parseOpenInterest', 'parseOpenInterestRow', 'safeOpenInterest', 'parseLeverage', 'parseLeverageList', 'parseLeverageFromMarket', 'parseLeverageFromSetting', 'parseTradingFee', 'parsePosition', 'parseOptionPosition', 'safeDict', 'parseAccount', 'parseTransfer', 'parseIncome', 'parseFundingHistory', 'parseLiquidation', 'parseLiquidationRow', 'parsePredictionOrder', 'safePredictionOrder', 'parseAmmEventToOrder' ]);
const DICT_RETURNING_PASS4 = new Set ([ 'extend', 'parseFundingRates', 'parseFundingRate', 'parseTradingFees', 'parseDepositAddress', 'parseDepositAddressSpecial', 'parseTransfer', 'indexBy' ]);
const CORE_SINGLE_STRUCT_TO = (name: string): string | undefined => STRUCT_TO_PASS1[name];
const DEPOSIT_PREDICTION_SINGLE_STRUCT_TO = (name: string): string | undefined => STRUCT_TO_PASS2[name];
const EXTRA_CORE_SINGLE_STRUCT_TO = (name: string): string | undefined => STRUCT_TO_PASS3[name];
const REMAINING_CORE_SINGLE_STRUCT_TO = (name: string): string | undefined => STRUCT_TO_PASS4[name];
const isCoreDictReturningMethod = (fn: string): boolean => DICT_RETURNING_PASS1.has (fn);
const isExtraCoreDictReturningMethod = (fn: string): boolean => DICT_RETURNING_PASS3.has (fn);
const isRemainingCoreDictReturningMethod = (fn: string): boolean => DICT_RETURNING_PASS4.has (fn);
function wrapMultilineStructExpr (lines: string[], startLine: number, openCol: number, bodyEnd: number, openCh: string, closeCh: string, prefix: string): boolean {
    let depth = 0;
    for (let k = startLine; k < bodyEnd; k++) {
        const masked = csharpHelperMaskLine (lines[k]);
        for (let p = (k === startLine ? openCol : 0); p < masked.length; p++) {
            if (masked[p] === openCh) { depth++; }
            else if (masked[p] === closeCh) {
                depth--;
                if (depth === 0) {
                    if (k === startLine) { lines[k] = lines[k].slice (0, openCol) + prefix + lines[k].slice (openCol, p + 1) + ')' + lines[k].slice (p + 1); }
                    else { lines[startLine] = lines[startLine].slice (0, openCol) + prefix + lines[startLine].slice (openCol); lines[k] = lines[k].slice (0, p + 1) + ')' + lines[k].slice (p + 1); }
                    return true;
                }
            }
        }
    }
    return false;
}
type BaseMethodRewriteRule = { match: string; exact?: boolean; sigReplace?: [ string, string ]; bodyReplace?: Array<[ string, string ]>; drop?: (line: string) => boolean; replaceWhole?: string[]; spliceLine?: [ string, string[] ]; };
const BASE_FILE_RETYPE_RULES: Record<string, BaseMethodRewriteRule[]> = {
    'Exchange.BaseMethods.cs': [
        { match: 'public async virtual Task<List<T>> fetchPaginatedCallCursorCore<T>(', bodyReplace: [
            [ 'List<object> result = new List<object>() {};', 'List<T> result = new List<T>() {};' ],
            [ 'result = this.arrayConcat(result, response);', 'result.AddRange(response);' ],
            [ 'IDictionary<string, object> last = this.safeDict(response, (responseLength - 1));', 'T last = response[responseLength - 1];' ],
            [ 'for (Int64 j = 0; j < responseLength; j++)', 'for (int j = 0; j < responseLength; j++)' ],
            [ 'Int64 index = ((responseLength - j) - 1);', 'int index = ((responseLength - j) - 1);' ],
            [ 'IDictionary<string, object> entry = this.safeDict(response, index);', 'T entry = response[index];' ],
            [ 'IList<object> sorted = this.sortCursorPaginatedResult(result);', 'IList<T> sorted = this.sortCursorPaginatedResult(result);' ],
        ] },
        { match: '    public virtual IList<object> sortCursorPaginatedResult(IList<object> result)', exact: true, replaceWhole: [
            '    public virtual IList<T> sortCursorPaginatedResult<T>(IList<T> result)', '    {', '        if (result != null && result.Count > 0)', '        {', '            T first = result[0];', '            if (first is IDictionary<string, object> firstDict)', '            {', '                if (firstDict.ContainsKey("timestamp"))', '                {', '                    return this.sortBy(result, "timestamp", true);', '                }', '                if (firstDict.ContainsKey("id"))', '                {', '                    return this.sortBy(result, "id", true);', '                }', '            }', '            else', '            {', '                if (this.safeValue(first, "timestamp") != null)', '                {', '                    return this.sortBy(result, "timestamp", true);', '                }', '                if (this.safeValue(first, "id") != null)', '                {', '                    return this.sortBy(result, "id", true);', '                }', '            }', '        }', '        return result;', '    }',
        ] },
        { match: '    public virtual List<object> parseBorrowInterests(', sigReplace: [ 'public virtual List<object> parseBorrowInterests(', 'public virtual List<ccxt.BorrowInterest> parseBorrowInterests(' ], bodyReplace: [
            [ 'List<object> interests = new List<object>() {};', 'List<ccxt.BorrowInterest> interests = new List<ccxt.BorrowInterest>() {};' ],
            [ 'interests.Add(this.parseBorrowInterest(row, market));', 'interests.Add(new ccxt.BorrowInterest(this.parseBorrowInterest(row, market)));' ],
        ] },
        { match: '    public virtual object parseOpenInterestsHistory(', sigReplace: [ 'public virtual object parseOpenInterestsHistory(', 'public virtual List<ccxt.OpenInterest> parseOpenInterestsHistory(' ], bodyReplace: [
            [ 'List<object> interests = new List<object>() {};', 'List<ccxt.OpenInterest> interests = new List<ccxt.OpenInterest>() {};' ],
            [ 'interests.Add(this.parseOpenInterest(response[i], market));', 'interests.Add(new ccxt.OpenInterest(this.parseOpenInterest(response[i], market)));' ],
            [ 'List<object> sorted = this.sortBy(interests, "timestamp");', 'List<ccxt.OpenInterest> sorted = this.sortBy(interests, "timestamp");' ],
        ] },
        { match: '    public virtual object parseDepositAddresses(', sigReplace: [ 'public virtual object parseDepositAddresses(', 'public virtual List<ccxt.DepositAddress> parseDepositAddresses(' ], bodyReplace: [
            [ 'IList<object> result = new List<object>() {};', 'List<ccxt.DepositAddress> result = new List<ccxt.DepositAddress>() {};' ],
            [ 'result.Add(address);', 'result.Add(new ccxt.DepositAddress(address));' ],
            [ 'result = this.toArray(this.filterByArray(result, "currency", codes, false));', 'result = this.filterByArrayPositions(result, "currency", codes);' ],
            [ 'result = new List<object>(this.indexBy(result, "currency").Values);', 'result = new List<ccxt.DepositAddress>(this.indexBy(result, "currency").Values);' ],
        ] },
        { match: '    public async virtual Task<IList<object>> fetchPaginatedCallIncremental<T>(', sigReplace: [ 'public async virtual Task<IList<object>> fetchPaginatedCallIncremental<T>(', 'public async virtual Task<List<T>> fetchPaginatedCallIncremental<T>(' ], drop: (l) => l.trim () === 'object response = FromTyped(typedResponse);', bodyReplace: [
            [ 'List<object> result = new List<object>() {};', 'List<T> result = new List<T>() {};' ],
            [ 'result = this.arrayConcat(result, response);', 'result.AddRange(typedResponse);' ],
        ] },
        { match: '    public virtual List<object> parseAccounts(', sigReplace: [ 'public virtual List<object> parseAccounts(', 'public virtual List<ccxt.Account> parseAccounts(' ], bodyReplace: [
            [ 'List<object> result = new List<object>() {};', 'List<ccxt.Account> result = new List<ccxt.Account>() {};' ],
            [ 'result.Add(account);', 'result.Add(new ccxt.Account(account));' ],
        ] },
        { match: '    public virtual object parseTransfers(', sigReplace: [ 'public virtual object parseTransfers(', 'public virtual List<ccxt.TransferEntry> parseTransfers(' ], bodyReplace: [
            [ 'List<object> result = new List<object>() {};', 'List<ccxt.TransferEntry> result = new List<ccxt.TransferEntry>() {};' ],
            [ 'result.Add(transfer);', 'result.Add(new ccxt.TransferEntry(transfer));' ],
        ] },
        { match: '    public virtual object parseIncomes(', sigReplace: [ 'public virtual object parseIncomes(', 'public virtual List<ccxt.FundingHistory> parseIncomes(' ], bodyReplace: [
            [ 'List<object> result = new List<object>() {};', 'List<ccxt.FundingHistory> result = new List<ccxt.FundingHistory>() {};' ],
            [ 'result.Add(this.parseIncome(this.extend(new Dictionary<string, object>() {}, incomes[i]), market));', 'result.Add(new ccxt.FundingHistory(this.parseIncome(this.extend(new Dictionary<string, object>() {}, incomes[i]), market)));' ],
            [ 'List<object> sorted = this.sortBy(result, "timestamp");', 'List<ccxt.FundingHistory> sorted = this.sortBy(result, "timestamp");' ],
        ] },
        { match: '    public virtual IList<object> parseLiquidations(', sigReplace: [ 'public virtual IList<object> parseLiquidations(', 'public virtual List<ccxt.Liquidation> parseLiquidations(' ], bodyReplace: [
            [ 'List<object> result = new List<object>() {};', 'List<ccxt.Liquidation> result = new List<ccxt.Liquidation>() {};' ],
            [ 'result.Add(parsed);', 'result.Add(new ccxt.Liquidation(parsed));' ],
            [ 'List<object> sorted = this.sortBy(result, "timestamp");', 'List<ccxt.Liquidation> sorted = this.sortBy(result, "timestamp");' ],
        ] },
        { match: '    public async virtual Task<IList<object>> fetchPaginatedCallDynamic<T>(', sigReplace: [ 'public async virtual Task<IList<object>> fetchPaginatedCallDynamic<T>(', 'public async virtual Task<List<T>> fetchPaginatedCallDynamic<T>(' ], drop: (l) => l.trim () === 'object response = FromTyped(typedResponse);' || l.trim () === 'object forwardResponse = FromTyped(typedResponse);', bodyReplace: [
            [ 'List<object> result = new List<object>() {};', 'List<T> result = new List<T>() {};' ],
            [ 'result = this.arrayConcat(result, response);', 'result.AddRange(typedResponse);' ],
            [ 'IDictionary<string, object> firstElement = this.safeDict(response, 0);', 'T firstElement = typedResponse[0];' ],
            [ 'result = this.arrayConcat(result, forwardResponse);', 'result.AddRange(typedResponse);' ],
            [ 'IDictionary<string, object> last = this.safeDict(forwardResponse, (responseLength - 1));', 'T last = typedResponse[responseLength - 1];' ],
            [ 'IList<object> uniqueResults = result;', 'IList<T> uniqueResults = result;' ],
            [ 'List<object> sortedRes = this.sortBy(uniqueResults, key);', 'List<T> sortedRes = this.sortBy(uniqueResults, key);' ],
        ] },
        { match: '    public virtual IList<object> parseLedger(', sigReplace: [ 'public virtual IList<object> parseLedger(', 'public virtual List<ccxt.LedgerEntry> parseLedger(' ], bodyReplace: [
            [ 'List<object> result = new List<object>() {};', 'List<ccxt.LedgerEntry> result = new List<ccxt.LedgerEntry>() {};' ],
            [ 'result.Add(this.extend(entry, parameters));', 'result.Add(new ccxt.LedgerEntry(this.extend(entry, parameters)));' ],
        ] },
        { match: '    public virtual IList<object> parseFundingRateHistories(', sigReplace: [ 'public virtual IList<object> parseFundingRateHistories(', 'public virtual List<ccxt.FundingRateHistory> parseFundingRateHistories(' ], bodyReplace: [
            [ 'List<object> rates = new List<object>() {};', 'List<ccxt.FundingRateHistory> rates = new List<ccxt.FundingRateHistory>() {};' ],
            [ 'rates.Add(this.parseFundingRateHistory(response[i], market));', 'rates.Add(new ccxt.FundingRateHistory(this.parseFundingRateHistory(response[i], market)));' ],
            [ 'List<object> sorted = this.sortBy(rates, "timestamp");', 'List<ccxt.FundingRateHistory> sorted = this.sortBy(rates, "timestamp");' ],
        ] },
    ],
    'PredictionExchange.cs': [
        { match: '    public virtual object applyEventFetchParams(', sigReplace: [ 'public virtual object applyEventFetchParams(', 'public virtual List<ccxt.PredictionEvent> applyEventFetchParams(' ], spliceLine: [ '        return result;', [
            '        List<ccxt.PredictionEvent> typedEvents = new List<ccxt.PredictionEvent>();',
            '        for (int i = 0; i < (result?.Count ?? 0); i++)', '        {', '            typedEvents.Add(new ccxt.PredictionEvent(result[i]));', '        }', '        return typedEvents;',
        ] ] },
        { match: '    public virtual List<object> parsePredictionPositions(', sigReplace: [ 'public virtual List<object> parsePredictionPositions(', 'public virtual List<ccxt.PredictionPosition> parsePredictionPositions(' ], bodyReplace: [
            [ 'List<object> results = new List<object>() {};', 'List<ccxt.PredictionPosition> results = new List<ccxt.PredictionPosition>() {};' ],
            [ 'results.Add(position);', 'results.Add(new ccxt.PredictionPosition(position));' ],
        ] },
        { match: '    public virtual IList<object> filterByOutcomeSinceLimit(IList<object> array,', sigReplace: [ 'public virtual IList<object> filterByOutcomeSinceLimit(IList<object> array,', 'public virtual List<T> filterByOutcomeSinceLimit<T>(IList<T> array,' ] },
        { match: '    public virtual IList<object> parsePredictionTrades(', sigReplace: [ 'public virtual IList<object> parsePredictionTrades(', 'public virtual List<ccxt.PredictionTrade> parsePredictionTrades(' ], bodyReplace: [
            [ 'List<object> results = new List<object>() {};', 'List<ccxt.PredictionTrade> results = new List<ccxt.PredictionTrade>() {};' ],
            [ 'results.Add(trade);', 'results.Add(new ccxt.PredictionTrade(trade));' ],
            [ 'return ((IList<object>)((object)(this.filterByValueSinceLimit(results, "outcome", outcomeHandle, since, limit, "timestamp", false))));', 'return this.filterByValueSinceLimit(results, "outcome", outcomeHandle, since, limit, "timestamp", false);' ],
        ] },
        { match: '    public virtual Dictionary<string, object> safePredictionOrder(', bodyReplace: [
            [ 'IList<object> trades = this.parsePredictionTrades(rawTrades, outcomeObj);', 'List<ccxt.PredictionTrade> trades = this.parsePredictionTrades(rawTrades, outcomeObj);' ],
            [ 'IDictionary<string, object> trade = ((IDictionary<string, object>)(trades != null && i < trades.Count ? trades[i] : null));', 'ccxt.PredictionTrade trade = trades[i];' ],
            [ 'string? tradeAmount = this.safeString(trade, "amount");', 'string? tradeAmount = this.numberToString(trade.amount);' ],
            [ 'string? tradeCost = this.safeString(trade, "cost");', 'string? tradeCost = this.numberToString(trade.cost);' ],
            [ 'side = this.safeString(trade, "side");', 'side = trade.side;' ],
            [ 'Int64? tradeTimestamp = this.safeInteger(trade, "timestamp");', 'Int64? tradeTimestamp = trade.timestamp;' ],
            [ 'IDictionary<string, object> tradeFee = this.safeDict(trade, "fee");', 'ccxt.Fee? tradeFee = trade.fee;' ],
            [ 'feeList.Add(tradeFee);', 'feeList.Add(new Dictionary<string, object>() { { "cost", tradeFee.Value.cost }, { "currency", tradeFee.Value.currency }, { "rate", tradeFee.Value.rate } });' ],
        ] },
        { match: '    public virtual IList<object> parsePredictionOrders(', sigReplace: [ 'public virtual IList<object> parsePredictionOrders(', 'public virtual List<ccxt.PredictionOrder> parsePredictionOrders(' ], bodyReplace: [
            [ 'List<object> results = new List<object>() {};', 'List<ccxt.PredictionOrder> results = new List<ccxt.PredictionOrder>() {};' ],
            [ 'results.Add(order);', 'results.Add(new ccxt.PredictionOrder(order));' ],
            [ 'return ((IList<object>)((object)(this.filterByOutcomeSinceLimit(results, outcomeHandle, since, limit))));', 'return this.filterByOutcomeSinceLimit(results, outcomeHandle, since, limit);' ],
        ] },
    ],
};
function retypeStructBaseFiles (content: string, path: string): string {
    if (path.endsWith ('Exchange.TradingMethods.cs')) {
        return content
            .replace (/                (?:Dictionary<string, object>|object) orderBook = ccxt\.BaseExchange\.FromOrderBook\(await this\.FetchOrderBook\(\(\(string\)symbol\), limit, fetchParams\)\);\n                return (?:ccxt\.BaseExchange\.ToOrderBook|new ccxt\.OrderBook)\(orderBook\);/, '                ccxt.OrderBook orderBook = await this.FetchOrderBook(((string)symbol), limit, fetchParams);\n                return orderBook;')
            .replace ('        return ccxt.BaseExchange.ToOrderBook(null);', '        return default(ccxt.OrderBook);');
    }
    const rules = Object.entries (BASE_FILE_RETYPE_RULES).find (([ suffix ]) => path.endsWith (suffix))?.[1];
    if (rules === undefined) { return content; }
    const lines = content.split ('\n');
    for (let i = 0; i < lines.length; i++) {
        const rule = rules.find ((r) => r.exact ? lines[i] === r.match : (r.match.startsWith ('    ') ? lines[i].startsWith (r.match) : lines[i].includes (r.match)));
        if (rule === undefined) { continue; }
        if (!rule.bodyReplace && !rule.drop && !rule.replaceWhole && !rule.spliceLine) {
            if (rule.sigReplace) { lines[i] = lines[i].replace (rule.sigReplace[0], rule.sigReplace[1]); }
            continue;
        }
        const b = typedCoreMethodBounds (lines, i, '    ');
        if (b === undefined) { continue; }
        if (rule.replaceWhole) {
            lines.splice (i, b[1] - i + 1, ...rule.replaceWhole);
            i += rule.replaceWhole.length - 1;
            continue;
        }
        if (rule.sigReplace) { lines[i] = lines[i].replace (rule.sigReplace[0], rule.sigReplace[1]); }
        const drop: number[] = [];
        for (let j = b[0] + 1; j < b[1]; j++) {
            if (rule.drop?.(lines[j])) { drop.push (j); continue; }
            if (rule.spliceLine && lines[j] === rule.spliceLine[0]) { lines.splice (j, 1, ...rule.spliceLine[1]); break; }
            if (rule.bodyReplace) { for (const [ from, to ] of rule.bodyReplace) { lines[j] = lines[j].replace (from, to); } }
        }
        for (let k = drop.length - 1; k >= 0; k--) { lines.splice (drop[k], 1); }
    }
    return lines.join ('\n');
}
function typedCoreMethodBounds (lines: string[], sigIdx: number, indent: string): [ number, number ] | undefined {
    let open = -1;
    for (let k = sigIdx + 1; k < Math.min (lines.length, sigIdx + 6); k++) {
        if (lines[k] === indent + '{') { open = k; break; }
    }
    if (open < 0) { return undefined; }
    for (let k = open + 1; k < lines.length; k++) {
        if (lines[k] === indent + '}') { return [ open, k ]; }
    }
    return undefined;
}
function collectTypedCoreBindings (methodLines: string[]): Map<string, string[]> {
    const map = new Map<string, string[]> ();
    const add = (name: string, type: string) => {
        const list = map.get (name) ?? [];
        list.push (type);
        map.set (name, list);
    };
    const declRe = /^\s*(var|object|string\??|bool\??|double\??|Int64\??|int\??|I?List<[\w<>,.? ]*>|I?Dictionary<[\w<>,.? ]*>|ccxt\.[\w.<>?]+)\s+([A-Za-z_]\w*)\s*(?:=[^=]|;)/;
    for (let k = 1; k < methodLines.length; k++) {
        const m = declRe.exec (methodLines[k]);
        if (m !== null) { add (m[2], m[1].trim ()); }
    }
    return map;
}
function extractBalancedCall (expr: string, openIdx: number): boolean {
    return openIdx >= 0 && csharpMatchingClose (expr, openIdx, '(', ')', '"') === expr.length - 1;
}
function isBasicConcreteDictExpr (v: string, bindings: Map<string, string[]>, dictMethods?: Set<string>): boolean {
    if (v.startsWith ('new Dictionary<string, object>()')) {
        const brace = v.indexOf ('{');
        if (brace >= 0 && csharpMatchingClose (v, brace, '{', '}', '"') === v.length - 1) { return true; }
    }
    if (dictMethods !== undefined) {
        const callM = /^this\.([A-Za-z_]\w*)\(/.exec (v);
        if (callM !== null && extractBalancedCall (v, callM[0].length - 1) && dictMethods.has (callM[1])) { return true; }
    }
    if (/^[A-Za-z_]\w*$/.test (v)) {
        const types = bindings.get (v);
        if (types !== undefined && types.length === 1 && (types[0] === 'Dictionary<string, object>' || types[0] === 'IDictionary<string, object>')) { return true; }
    }
    return false;
}
function isCoreConcreteDictExpr (expr: string, helperName: string, bindings: Map<string, string[]>): string | undefined {
    const v = expr.trim ();
    if (v.startsWith ('new Dictionary<string, object>()')) {
        const brace = v.indexOf ('{');
        if (brace >= 0 && csharpMatchingClose (v, brace, '{', '}', '"') === v.length - 1) { return v; }
    }
    const callM = /^this\.([A-Za-z_]\w*)\(/.exec (v);
    if (callM !== null && extractBalancedCall (v, callM[0].length - 1)) {
        const fn = callM[1];
        if (isCoreDictReturningMethod (fn)) { return v; }
        if (fn === 'indexBy') {
            const arg0 = /^this\.indexBy\(([A-Za-z_]\w*)\s*,/.exec (v);
            const argTypes = (arg0 !== null) ? bindings.get (arg0[1]) : undefined;
            if (argTypes === undefined || (!argTypes.includes ('List<ccxt.DepositAddress>') && !argTypes.includes ('IList<ccxt.DepositAddress>'))) {
                return v;
            }
        }
        if (helperName === 'ToPredictionTickers' && fn === 'filterByArray' && v.endsWith (', true)')) { return v.slice (0, -7) + ')'; }
    }
    if (/^[A-Za-z_]\w*$/.test (v)) {
        const types = bindings.get (v);
        if (types !== undefined && types.length === 1) {
            const t = types[0];
            if (t === 'Dictionary<string, object>' || t === 'IDictionary<string, object>') { return v; }
            if (helperName === 'ToOrderBook' && (t === 'ccxt.pro.OrderBook' || t === 'ccxt.pro.IOrderBook' || t === 'IOrderBook')) { return v; }
        }
    }
    if (helperName === 'ToOrderBook') {
        const lim = /^\(([A-Za-z_]\w*) as (?:ccxt\.pro\.)?IOrderBook\)\.limit\(\)$/.exec (v);
        if (lim !== null) {
            const types = bindings.get (lim[1]);
            if (types !== undefined && types.length === 1 && (types[0] === 'ccxt.pro.IOrderBook' || types[0] === 'IOrderBook')) { return v; }
        }
    }
    return undefined;
}
function lowerParadexCursor (content: string): string {
    if (!content.includes ('filterTransactionsByKind') && !content.includes ('IList<object> pages = await this.fetchPaginatedCallCursor(')) { return content; }
    const lines = content.split ('\n');
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].includes ('IList<object> transactions = await this.fetchPaginatedCallCursor("fetchDeposits"') || lines[i].includes ('IList<object> transactions = await this.fetchPaginatedCallCursor("fetchWithdrawals"')) {
            lines[i] = lines[i].replace ('IList<object> transactions =', 'List<ccxt.Transaction> transactions =');
            for (let k = i + 1; k < Math.min (lines.length, i + 8); k++) {
                lines[k] = lines[k]
                    .replace ('List<object> transactionsOfKind = this.filterTransactionsByKind(', 'List<ccxt.Transaction> transactionsOfKind = this.filterTransactionsByKind(')
                    .replace ('return ccxt.BaseExchange.ToTransactionList(this.filterBySinceLimit(transactionsOfKind, since, limit));', 'return this.filterBySinceLimit(transactionsOfKind, since, limit);');
            }
        } else if (lines[i] === '    public virtual List<object> filterTransactionsByKind(IList<object> transactions, string kind)') {
            const bounds = typedCoreMethodBounds (lines, i, '    ');
            if (bounds !== undefined) {
                lines[i] = '    public virtual List<ccxt.Transaction> filterTransactionsByKind(IList<ccxt.Transaction> transactions, string kind)';
                for (let j = bounds[0] + 1; j < bounds[1]; j++) {
                    lines[j] = lines[j]
                        .replace ('List<object> result = new List<object>() {};', 'List<ccxt.Transaction> result = new List<ccxt.Transaction>() {};')
                        .replace ('IDictionary<string, object> info = this.safeDict(transactions[i], "info");', 'IDictionary<string, object> info = transactions[i].info;');
                }
            }
        } else if (lines[i].includes ('IList<object> pages = await this.fetchPaginatedCallCursor("fetchFundingRateHistory"')) {
            lines[i] = lines[i].replace ('IList<object> pages =', 'List<ccxt.FundingRateHistory> pages =');
            for (let k = i + 1; k < Math.min (lines.length, i + 6); k++) {
                lines[k] = lines[k]
                    .replace ('List<object> sortedPages = this.sortBy(pages, "timestamp");', 'List<ccxt.FundingRateHistory> sortedPages = this.sortBy(pages, "timestamp");')
                    .replace ('return ccxt.BaseExchange.ToFundingRateHistoryList(this.filterBySinceLimit(sortedPages, since, limit));', 'return this.filterBySinceLimit(sortedPages, since, limit);');
            }
        }
    }
    return lines.join ('\n');
}
function identifierMentionedInLines (lines: string[], id: string, from: number, end: number): number[] {
    const re = new RegExp ('\\b' + id + '\\b');
    const hits: number[] = [];
    for (let k = from; k < end; k++) {
        const t = lines[k];
        if (t.trim ().startsWith ('//')) { continue; }
        if (re.test (csharpHelperMaskLine (t))) { hits.push (k); }
    }
    return hits;
}
function lowerTypedCoreConvertersPass1 (content: string, path: string): string {
    content = lowerParadexCursor (content);
    if (content.includes ('public virtual object parseSxbetTickersByHash(')) {
        content = content
            .replace ('public virtual object parseSxbetTickersByHash(', 'public virtual Dictionary<string, object> parseSxbetTickersByHash(')
            .replace ('return ((object)result);', 'return result;');
    }
    if (!content.includes ('ccxt.BaseExchange.') && !content.includes ('parseOpenInterestsHistory(') && !content.includes ('parsePredictionPositions(')) { return content; }
    const lines = content.split ('\n');
    const sigRe = /^(\s*)public async (?:virtual|override) Task<([\w.<>, ?]+)> \w+\(/;
    for (let i = 0; i < lines.length; i++) {
        const sig = sigRe.exec (lines[i]);
        if (sig === null) { continue; }
        const bounds = typedCoreMethodBounds (lines, i, sig[1]);
        if (bounds === undefined) { continue; }
        const [ bodyStart, bodyEnd ] = bounds;
        const retType = sig[2];
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const pm = /^(\s*return )ccxt\.BaseExchange\.To[A-Za-z0-9]+List\((await this\.fetchPaginatedCall(?:Deterministic|Cursor|CursorSymbols)\(.*)\);$/.exec (lines[j]);
            if (pm !== null) {
                const inner = pm[2];
                if (extractBalancedCall (inner, inner.indexOf ('('))) {
                    lines[j] = `${pm[1]}${inner};`;
                }
            }
        }
        if (retType === 'List<ccxt.Transaction>' || retType === 'ccxt.Transaction') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const fm = /^(\s*)(?:List<object>|object) (\w+) = ccxt\.BaseExchange\.FromTransactionList\((await this\.\w+\(.*\))\);$/.exec (lines[j]);
                if (fm === null) { continue; }
                const [ , pad, v, awaitExpr ] = fm;
                const hits = identifierMentionedInLines (lines, v, j + 1, bodyEnd);
                if (retType === 'List<ccxt.Transaction>' && hits.length === 1) {
                    const rm = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToTransactionList\\((?:this\\.toArray\\(' + v + '\\)|' + v + ')\\);$').exec (lines[hits[0]]);
                    if (rm !== null) {
                        lines[j] = `${pad}List<ccxt.Transaction> ${v} = ${awaitExpr};`;
                        lines[hits[0]] = `${rm[1]}return ${v};`;
                        continue;
                    }
                    const fa = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToTransactionList\\((this\\.filterByArray\\(' + v + ', .+, false\\))\\);$').exec (lines[hits[0]]);
                    if (fa !== null) {
                        lines[j] = `${pad}List<ccxt.Transaction> ${v} = ${awaitExpr};`;
                        lines[hits[0]] = `${fa[1]}return ${fa[2]};`;
                        continue;
                    }
                    const fb = new RegExp ('^(\\s*)(?:List<object>|object) (\\w+) = (this\\.filterBy\\(' + v + ', .+\\));$').exec (lines[hits[0]]);
                    if (fb !== null) {
                        const fHits = identifierMentionedInLines (lines, fb[2], hits[0] + 1, bodyEnd);
                        if (fHits.length === 1) {
                            const fr = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToTransactionList\\((this\\.filterBySinceLimit\\(' + fb[2] + ', .+\\))\\);$').exec (lines[fHits[0]]);
                            if (fr !== null) {
                                lines[j] = `${pad}List<ccxt.Transaction> ${v} = ${awaitExpr};`;
                                lines[hits[0]] = `${fb[1]}List<ccxt.Transaction> ${fb[2]} = ${fb[3]};`;
                                lines[fHits[0]] = `${fr[1]}return ${fr[2]};`;
                                continue;
                            }
                        }
                    }
                    if (j + 1 < bodyEnd) {
                        const fm2 = /^(\s*)(?:List<object>|object) (\w+) = ccxt\.BaseExchange\.FromTransactionList\((await this\.\w+\(.*\))\);$/.exec (lines[j + 1]);
                        if (fm2 !== null) {
                            const v2 = fm2[2];
                            const hits2 = identifierMentionedInLines (lines, v2, j + 2, bodyEnd);
                            if (hits2.length === 1 && hits[0] === hits2[0]) {
                                const cm = new RegExp ('^(\\s*)List<object> (\\w+) = (this\\.arrayConcat\\(' + v + ', ' + v2 + '\\));$').exec (lines[hits[0]]);
                                if (cm !== null) {
                                    const allHits = identifierMentionedInLines (lines, cm[2], hits[0] + 1, bodyEnd);
                                    if (allHits.length === 1) {
                                        const sm = new RegExp ('^(\\s*)List<object> (\\w+) = (this\\.sortBy\\(' + cm[2] + ', "timestamp"\\));$').exec (lines[allHits[0]]);
                                        if (sm !== null) {
                                            const sHits = identifierMentionedInLines (lines, sm[2], allHits[0] + 1, bodyEnd);
                                            if (sHits.length === 1) {
                                                const tr = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToTransactionList\\((' + sm[2] + '|this\\.filterBySinceLimit\\(' + sm[2] + ', .+\\))\\);$').exec (lines[sHits[0]]);
                                                if (tr !== null) {
                                                    lines[j] = `${pad}List<ccxt.Transaction> ${v} = ${awaitExpr};`;
                                                    lines[j + 1] = `${fm2[1]}List<ccxt.Transaction> ${v2} = ${fm2[3]};`;
                                                    lines[hits[0]] = `${cm[1]}List<ccxt.Transaction> ${cm[2]} = ${cm[3]};`;
                                                    lines[allHits[0]] = `${sm[1]}List<ccxt.Transaction> ${sm[2]} = ${sm[3]};`;
                                                    lines[sHits[0]] = `${tr[1]}return ${tr[2]};`;
                                                    continue;
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                if (retType === 'ccxt.Transaction' && hits.length === 1) {
                    const dm = new RegExp ('^(\\s*)IDictionary<string, object> (\\w+) = this\\.safeDict\\(' + v + ', 0, new Dictionary<string, object>\\(\\) \\{\\}\\);$').exec (lines[hits[0]]);
                    if (dm !== null) {
                        const eHits = identifierMentionedInLines (lines, dm[2], hits[0] + 1, bodyEnd);
                        if (eHits.length === 1) {
                            const tr = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToTransaction\\(' + dm[2] + '\\);$').exec (lines[eHits[0]]);
                            if (tr !== null) {
                                lines[j] = `${pad}List<ccxt.Transaction> ${v} = ${awaitExpr};`;
                                lines[hits[0]] = `${dm[1]}ccxt.Transaction ${dm[2]} = (${v} != null && ${v}.Count > 0) ? ${v}[0] : new ccxt.Transaction(new Dictionary<string, object>() {});`;
                                lines[eHits[0]] = `${tr[1]}return ${dm[2]};`;
                                continue;
                            }
                        }
                    }
                }
            }
        }
        if (retType === 'List<ccxt.BorrowInterest>') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const bm = /^(\s*)List<object> (\w+) = (this\.parseBorrowInterests\(.*\));$/.exec (lines[j]);
                if (bm === null) { continue; }
                const [ , pad, v, callExpr ] = bm;
                lines[j] = `${pad}List<ccxt.BorrowInterest> ${v} = ${callExpr};`;
                let cur = v;
                for (let k = j + 1; k < bodyEnd; k++) {
                    const sm = new RegExp ('^(\\s*)List<object> (\\w+) = (this\\.sortBy\\(' + cur + ', "timestamp"\\));$').exec (lines[k]);
                    if (sm !== null) { lines[k] = `${sm[1]}List<ccxt.BorrowInterest> ${sm[2]} = ${sm[3]};`; cur = sm[2]; continue; }
                    const fm = new RegExp ('^(\\s*)I?List<object> (\\w+) = (this\\.filterByCurrencySinceLimit\\(' + cur + ',.+\\));$').exec (lines[k]);
                    if (fm !== null) { lines[k] = `${fm[1]}List<ccxt.BorrowInterest> ${fm[2]} = ${fm[3]};`; cur = fm[2]; continue; }
                    const rm = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToBorrowInterestList\\((this\\.filterBy(?:Currency|Symbol)SinceLimit\\(' + cur + ',.+\\))\\);$').exec (lines[k]);
                    if (rm !== null) { lines[k] = `${rm[1]}return ${rm[2]};`; }
                }
            }
        }
        if (retType === 'List<ccxt.OpenInterest>') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const dm = /^(\s*return )ccxt\.BaseExchange\.ToOpenInterestList\((this\.parseOpenInterestsHistory\(.*\))\);$/.exec (lines[j]);
                if (dm !== null && extractBalancedCall (dm[2], dm[2].indexOf ('('))) {
                    lines[j] = `${dm[1]}${dm[2]};`;
                    continue;
                }
                const am = /^(\s*)List<object> (\w+) = new List<object>\(\) \{\};$/.exec (lines[j]);
                if (am === null) { continue; }
                const [ , pad, acc ] = am;
                const hits = identifierMentionedInLines (lines, acc, j + 1, bodyEnd);
                if (hits.length !== 2) { continue; }
                const addM = new RegExp ('^(\\s*)' + acc + '\\.Add\\((this\\.parseOpenInterestRow\\(.*\\))\\);$').exec (lines[hits[0]]);
                if (addM === null) { continue; }
                const directRet = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToOpenInterestList\\((this\\.filterBySymbolSinceLimit\\(this\\.sortBy\\(' + acc + ', "timestamp"\\), .+\\))\\);$').exec (lines[hits[1]]);
                if (directRet !== null) {
                    lines[j] = `${pad}List<ccxt.OpenInterest> ${acc} = new List<ccxt.OpenInterest>() {};`;
                    lines[hits[0]] = `${addM[1]}${acc}.Add(new ccxt.OpenInterest(${addM[2]}));`;
                    lines[hits[1]] = `${directRet[1]}return ${directRet[2]};`;
                    continue;
                }
                const sortM = new RegExp ('^(\\s*)List<object> (\\w+) = (this\\.sortBy\\(' + acc + ', "timestamp"\\));$').exec (lines[hits[1]]);
                if (sortM !== null) {
                    const sHits = identifierMentionedInLines (lines, sortM[2], hits[1] + 1, bodyEnd);
                    if (sHits.length === 1) {
                        const sRet = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToOpenInterestList\\((this\\.filterBySymbolSinceLimit\\(' + sortM[2] + ', .+\\))\\);$').exec (lines[sHits[0]]);
                        if (sRet !== null) {
                            lines[j] = `${pad}List<ccxt.OpenInterest> ${acc} = new List<ccxt.OpenInterest>() {};`;
                            lines[hits[0]] = `${addM[1]}${acc}.Add(new ccxt.OpenInterest(${addM[2]}));`;
                            lines[hits[1]] = `${sortM[1]}List<ccxt.OpenInterest> ${sortM[2]} = ${sortM[3]};`;
                            lines[sHits[0]] = `${sRet[1]}return ${sRet[2]};`;
                        }
                    }
                }
            }
        }
        if (retType === 'ccxt.OpenInterest') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const om = /^(\s*)List<object> (\w+) = \(\(List<object>\)(this\.parseOpenInterestsHistory\(.*\))\);$/.exec (lines[j]);
                if (om === null) { continue; }
                const [ , pad, res, callExpr ] = om;
                lines[j] = `${pad}List<ccxt.OpenInterest> ${res} = ${callExpr};`;
                for (let k = j + 1; k < bodyEnd; k++) {
                    const im = new RegExp ('^(\\s*)IDictionary<string, object> (\\w+) = this\\.safeDict\\(' + res + ', (\\w+)\\);$').exec (lines[k]);
                    if (im !== null) {
                        const item = im[2];
                        lines[k] = `${im[1]}ccxt.OpenInterest ${item} = ${res}[${im[3]}];`;
                        for (let m = k + 1; m < bodyEnd; m++) {
                            lines[m] = lines[m]
                                .replace (`this.safeString(${item}, "symbol")`, `${item}.symbol`)
                                .replace (`return ccxt.BaseExchange.ToOpenInterest(${item});`, `return ${item};`);
                        }
                        break;
                    }
                }
            }
        }
        if (retType === 'List<ccxt.PredictionEvent>') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const em = /^(\s*return )ccxt\.BaseExchange\.ToPredictionEventList\((this\.applyEventFetchParams\(.*\))\);$/.exec (lines[j]);
                if (em !== null && extractBalancedCall (em[2], em[2].indexOf ('('))) {
                    lines[j] = `${em[1]}${em[2]};`;
                }
            }
        }
        if (retType === 'List<ccxt.PredictionPosition>') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const dr = /^(\s*return )ccxt\.BaseExchange\.ToPredictionPositionList\((this\.parsePredictionPositions\(.*\))\);$/.exec (lines[j]);
                if (dr !== null && extractBalancedCall (dr[2], dr[2].indexOf ('('))) {
                    lines[j] = `${dr[1]}${dr[2]};`;
                    continue;
                }
                const pm = /^(\s*)List<object> (\w+) = (this\.parsePredictionPositions\(.*\));$/.exec (lines[j]);
                if (pm !== null) {
                    const [ , pad, parsed, callExpr ] = pm;
                    lines[j] = `${pad}List<ccxt.PredictionPosition> ${parsed} = ${callExpr};`;
                    let acc = '';
                    let pos = '';
                    for (let k = j + 1; k < bodyEnd; k++) {
                        const am = /^(\s*)List<object> (\w+) = new List<object>\(\) \{\};$/.exec (lines[k]);
                        if (am !== null && acc === '') { acc = am[2]; lines[k] = `${am[1]}List<ccxt.PredictionPosition> ${acc} = new List<ccxt.PredictionPosition>() {};`; continue; }
                        const im = new RegExp ('^(\\s*)IDictionary<string, object> (\\w+) = \\(\\(IDictionary<string, object>\\)(?:\\(' + parsed + ' != null && (\\w+) < ' + parsed + '\\.Count \\? ' + parsed + '\\[\\3\\] : null\\)|' + parsed + '\\[(\\w+)\\])\\);$').exec (lines[k]);
                        if (im !== null) {
                            pos = im[2];
                            const idx = im[3] ?? im[4];
                            lines[k] = `${im[1]}ccxt.PredictionPosition ${pos} = ${parsed}[${idx}];`;
                            continue;
                        }
                        if (pos !== '') {
                            lines[k] = lines[k]
                                .replace (`this.safeString(${pos}, "outcome")`, `${pos}.outcome`)
                                .replace (`this.safeString(${pos}, "outcomeId")`, `${pos}.outcomeId`)
                                .replace (`this.safeDict(${pos}, "info", new Dictionary<string, object>() {})`, `(${pos}.info ?? new Dictionary<string, object>() {})`);
                        }
                        if (acc !== '') {
                            const rm = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToPredictionPositionList\\(' + acc + '\\);$').exec (lines[k]);
                            if (rm !== null) { lines[k] = `${rm[1]}return ${acc};`; }
                        }
                    }
                    continue;
                }
                const am = /^(\s*)List<object> (\w+) = new List<object>\(\) \{\};$/.exec (lines[j]);
                if (am !== null) {
                    const [ , pad, acc ] = am;
                    const hits = identifierMentionedInLines (lines, acc, j + 1, bodyEnd);
                    if (hits.length === 2) {
                        const addM = new RegExp ('^(\\s*)' + acc + '\\.Add\\((.+)\\);$').exec (lines[hits[0]]);
                        const retM = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToPredictionPositionList\\(' + acc + '\\);$').exec (lines[hits[1]]);
                        if (addM !== null && retM !== null) {
                            const inner = addM[2].trim ();
                            const methodBindings = collectTypedCoreBindings (lines.slice (i, bodyEnd + 1));
                            const innerIsDict = (/^this\.(?:parsePredictionPosition|parseSxbetV3Position)\(/.test (inner) && extractBalancedCall (inner, inner.indexOf ('(')))
                                || (/^[A-Za-z_]\w*$/.test (inner) && (methodBindings.get (inner)?.length === 1) && methodBindings.get (inner)![0] === 'Dictionary<string, object>');
                            if (innerIsDict) {
                                lines[j] = `${pad}List<ccxt.PredictionPosition> ${acc} = new List<ccxt.PredictionPosition>() {};`;
                                lines[hits[0]] = `${addM[1]}${acc}.Add(new ccxt.PredictionPosition(${inner}));`;
                                lines[hits[1]] = `${retM[1]}return ${acc};`;
                            }
                        }
                    }
                }
            }
        }
        if (retType === 'ccxt.PredictionPosition') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const pm = /^(\s*)List<object> (\w+) = (this\.parsePredictionPositions\(.*\));$/.exec (lines[j]);
                if (pm === null) { continue; }
                const [ , pad, parsed, callExpr ] = pm;
                if (j + 2 < bodyEnd) {
                    const fm = new RegExp ('^(\\s*)IList<object> (\\w+) = (this\\.filterByOutcomeSinceLimit\\(' + parsed + ',.+\\));$').exec (lines[j + 1]);
                    if (fm !== null) {
                        const rm = new RegExp ('^(\\s*)return new ccxt\\.PredictionPosition\\(this\\.safeDict\\(' + fm[2] + ', 0\\)\\);$').exec (lines[j + 2]);
                        if (rm !== null) {
                            lines[j] = `${pad}List<ccxt.PredictionPosition> ${parsed} = ${callExpr};`;
                            lines[j + 1] = `${fm[1]}List<ccxt.PredictionPosition> ${fm[2]} = ${fm[3]};`;
                            lines[j + 2] = `${rm[1]}return (${fm[2]} != null && ${fm[2]}.Count > 0) ? ${fm[2]}[0] : new ccxt.PredictionPosition(new Dictionary<string, object>() {});`;
                        }
                    }
                }
            }
        }
        const bindings = collectTypedCoreBindings (lines.slice (i, bodyEnd + 1));
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const tm = /^(\s*return )ccxt\.BaseExchange\.(To[A-Za-z0-9]+)\((.*)\);$/.exec (lines[j]);
            if (tm === null) { continue; }
            const structName = CORE_SINGLE_STRUCT_TO (tm[2]);
            if (structName === undefined) { continue; }
            const lowered = isCoreConcreteDictExpr (tm[3], tm[2], bindings);
            if (lowered !== undefined) {
                lines[j] = `${tm[1]}new ccxt.${structName}(${lowered});`;
            }
        }
    }
    return lines.join ('\n');
}
// --- concrete typing for ToDepositAddressList, ToPredictionTradeList, ToPredictionOrder, ToConversion, ToDepositWithdrawFees ---
function isDepositPredictionConcreteDictExpr (expr: string, helperName: string, bindings: Map<string, string[]>): string | undefined {
    const v = expr.trim ();
    if (v.startsWith ('new Dictionary<string, object>()')) {
        const brace = v.indexOf ('{');
        if (brace >= 0 && csharpMatchingClose (v, brace, '{', '}', '"') === v.length - 1) { return v; }
    }
    const callM = /^this\.([A-Za-z_]\w*)\(/.exec (v);
    if (callM !== null && extractBalancedCall (v, callM[0].length - 1)) {
        const fn = callM[1];
        if (fn === 'parseConversion' || fn === 'parseDepositWithdrawFees' || fn === 'parsePredictionOrder' || fn === 'safePredictionOrder' || fn === 'parseTradeTx') {
            return v;
        }
    }
    if (helperName === 'ToDepositWithdrawFees') {
        const awaitM = /^await this\.(FetchPublicDepositWithdrawFees|FetchPrivateDepositWithdrawFees)\(/.exec (v);
        if (awaitM !== null && extractBalancedCall (v, awaitM[0].length - 1)) { return v; }
    }
    if (/^[A-Za-z_]\w*$/.test (v)) {
        const types = bindings.get (v);
        if (types !== undefined && types.length === 1) {
            const t = types[0];
            if (t === 'Dictionary<string, object>' || t === 'IDictionary<string, object>') { return v; }
        }
    }
    return undefined;
}
function lowerDepositPredictionConverters (content: string, path: string): string {
    if (!content.includes ('ccxt.BaseExchange.') && !content.includes ('parseDepositAddresses(') && !content.includes ('fetchPaginatedCallIncremental(')) { return content; }
    const lines = content.split ('\n');
    const sigRe = /^(\s*)public async (?:virtual|override) Task<([\w.<>, ?]+)> \w+\(/;
    for (let i = 0; i < lines.length; i++) {
        const sig = sigRe.exec (lines[i]);
        if (sig === null) { continue; }
        const bounds = typedCoreMethodBounds (lines, i, sig[1]);
        if (bounds === undefined) { continue; }
        let [ bodyStart, bodyEnd ] = bounds;
        const retType = sig[2];
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const pm = /^(\s*return )ccxt\.BaseExchange\.To[A-Za-z0-9]+List\((await this\.fetchPaginatedCallIncremental\(.*)\);$/.exec (lines[j]);
            if (pm !== null && extractBalancedCall (pm[2], pm[2].indexOf ('('))) {
                lines[j] = `${pm[1]}${pm[2]};`;
                continue;
            }
            const dm = /^(\s*)IList<object> (\w+) = (await this\.fetchPaginatedCallIncremental\(.*\));$/.exec (lines[j]);
            if (dm !== null && retType === 'List<ccxt.Order>' && j + 1 < bodyEnd) {
                const rm = new RegExp ('^(\\s*return )ccxt\\.BaseExchange\\.ToOrderList\\((this\\.filterBySymbolSinceLimit\\(' + dm[2] + ',.+\\))\\);$').exec (lines[j + 1]);
                if (rm !== null) {
                    lines[j] = `${dm[1]}List<ccxt.Order> ${dm[2]} = ${dm[3]};`;
                    lines[j + 1] = `${rm[1]}${rm[2]};`;
                }
            }
        }
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const dm = /^(\s*return )ccxt\.BaseExchange\.ToDepositAddressList\((this\.parseDepositAddresses\(.*)\);$/.exec (lines[j]);
            if (dm !== null && extractBalancedCall (dm[2], dm[2].indexOf ('('))) {
                lines[j] = `${dm[1]}${dm[2]};`;
                continue;
            }
            const castM = /^(\s*)List<object> (\w+) = \(\(List<object>\)(this\.parseDepositAddresses\(.*)$/.exec (lines[j]);
            if (castM !== null) {
                const [ , pad, v, callHead ] = castM;
                let endL = -1;
                let depth = 0;
                for (let k = j; k < bodyEnd; k++) {
                    const seg = (k === j) ? callHead : lines[k];
                    const masked = csharpHelperMaskLine (seg);
                    for (let p = 0; p < masked.length; p++) {
                        if (masked[p] === '(') { depth++; }
                        else if (masked[p] === ')') { depth--; }
                    }
                    if (depth === -1 && lines[k].endsWith (')));')) { endL = k; break; }
                    if (depth === -1 && lines[k].endsWith ('))' + ';')) { endL = k; break; }
                }
                if (endL >= j) {
                    lines[j] = `${pad}List<ccxt.DepositAddress> ${v} = ${callHead}`;
                    lines[endL] = lines[endL].slice (0, -2) + ';';
                    if (retType === 'ccxt.DepositAddresses') {
                        for (let k = endL + 1; k < bodyEnd; k++) {
                            const rm = new RegExp ('^(\\s*return )new ccxt\\.DepositAddresses\\((this\\.indexBy\\(' + v + ', "network"\\))\\);$').exec (lines[k]);
                            if (rm !== null) {
                                lines[k] = `${rm[1]}new ccxt.DepositAddresses { depositAddresses = ${rm[2]} };`;
                                break;
                            }
                        }
                    } else if (retType === 'List<ccxt.DepositAddress>') {
                        for (let k = endL + 1; k < bodyEnd; k++) {
                            lines[k] = lines[k]
                                .replace (/List<(?:object|Dictionary<string, object>)> addresses = new List<(?:object|Dictionary<string, object>)>\(\) \{\};/, 'List<ccxt.DepositAddress> addresses = new List<ccxt.DepositAddress>() {};')
                                .replace (new RegExp (`I?Dictionary<string, object> address = \\(\\(I?Dictionary<string, object>\\)${v}\\[i\\]\\);`), `ccxt.DepositAddress address = ${v}[i];`)
                                .replace ('this.safeString(address, "note")', 'address.note')
                                .replace ('this.safeString(address, "network")', 'address.network')
                                .replace ('return ccxt.BaseExchange.ToDepositAddressList(addresses);', 'return addresses;');
                        }
                    }
                }
                continue;
            }
            const idxM = /^(\s*)Dictionary<string, object> (\w+) = (this\.indexBy\(this\.parseDepositAddresses\(.*\), "currency"\));$/.exec (lines[j]);
            if (idxM !== null && retType === 'ccxt.DepositAddress' && j + 2 < bodyEnd) {
                const [ , pad, dictVar, callExpr ] = idxM;
                const sdM = new RegExp ('^\\s*IDictionary<string, object> (\\w+) = this\\.safeDict\\(' + dictVar + ', (\\w+)\\);$').exec (lines[j + 1]);
                if (sdM !== null && lines[j + 2].trim () === `if ((${sdM[1]} == null))`) {
                    lines[j] = `${pad}Dictionary<string, ccxt.DepositAddress> ${dictVar} = ${callExpr};`;
                    lines[j + 1] = `${pad}if ((${sdM[2]} == null) || !${dictVar}.ContainsKey(${sdM[2]}))`;
                    lines.splice (j + 2, 1);
                    bodyEnd--;
                    for (let k = j + 2; k < bodyEnd; k++) {
                        if (lines[k].trim () === `return ccxt.BaseExchange.ToDepositAddress(${sdM[1]});`) {
                            lines[k] = lines[k].replace (`ccxt.BaseExchange.ToDepositAddress(${sdM[1]})`, `${dictVar}[${sdM[2]}]`);
                            break;
                        }
                    }
                }
                continue;
            }
        }
        if (retType === 'List<ccxt.DepositAddress>') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                if (lines[j].trim () !== 'Dictionary<string, object> result = new Dictionary<string, object>() {};') { continue; }
                let retIdx = -1;
                for (let k = j + 1; k < bodyEnd; k++) {
                    if (lines[k].trim () === 'return ccxt.BaseExchange.ToDepositAddressList((result == null ? null : new List<object>(result.Values)));') { retIdx = k; break; }
                }
                if (retIdx > j) {
                    lines[j] = lines[j].replace ('Dictionary<string, object> result = new Dictionary<string, object>() {};', 'Dictionary<string, ccxt.DepositAddress> result = new Dictionary<string, ccxt.DepositAddress>() {};');
                    for (let k = j + 1; k < retIdx; k++) {
                        lines[k] = lines[k]
                            .replace ('this.safeString(this.safeValue(result, code), "address", value)', '((code != null && result.ContainsKey(code) && !string.IsNullOrEmpty(result[code].address)) ? result[code].address : value)')
                            .replace ('this.safeString(this.safeValue(result, code), "tag")', '((code != null && result.ContainsKey(code) && !string.IsNullOrEmpty(result[code].tag)) ? result[code].tag : null)')
                            .replace ('result[(string)code] = depositAddress;', 'result[(string)code] = new ccxt.DepositAddress(depositAddress);');
                    }
                    lines[retIdx] = lines[retIdx].replace ('ccxt.BaseExchange.ToDepositAddressList((result == null ? null : new List<object>(result.Values)))', 'new List<ccxt.DepositAddress>(result.Values)');
                }
            }
        }
        if (retType === 'List<ccxt.PredictionTrade>') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const dm = /^(\s*return )ccxt\.BaseExchange\.ToPredictionTradeList\((this\.parsePredictionTrades\(.*)\);$/.exec (lines[j]);
                if (dm !== null && extractBalancedCall (dm[2], dm[2].indexOf ('('))) {
                    lines[j] = `${dm[1]}${dm[2]};`;
                    continue;
                }
                const pm = /^(\s*)IList<object> (\w+) = (this\.parsePredictionTrades\(.*\));$/.exec (lines[j]);
                if (pm !== null && j + 1 < bodyEnd) {
                    const rm = new RegExp ('^(\\s*return )ccxt\\.BaseExchange\\.ToPredictionTradeList\\((this\\.filterByOutcomeSinceLimit\\(' + pm[2] + ',.+\\))\\);$').exec (lines[j + 1]);
                    if (rm !== null) {
                        lines[j] = `${pm[1]}List<ccxt.PredictionTrade> ${pm[2]} = ${pm[3]};`;
                        lines[j + 1] = `${rm[1]}${rm[2]};`;
                        continue;
                    }
                }
                const accM = /^(\s*)List<(?:object|Dictionary<string, object>)> (\w+) = new List<(?:object|Dictionary<string, object>)>\(\) \{\};$/.exec (lines[j]);
                if (accM !== null) {
                    const [ , pad, acc ] = accM;
                    let addLine = -1;
                    let addExpr = '';
                    let retLine = -1;
                    let resultAcc = '';
                    for (let k = j + 1; k < bodyEnd; k++) {
                        const am = new RegExp ('^(\\s*)' + acc + '\\.Add\\((this\\.(?:parseMyTrade|orderToTrade|parseSxbetV3PublicTrade|parseSxbetV3Fill)\\(.+\\))\\);$').exec (lines[k]);
                        if (am !== null && addLine < 0) { addLine = k; addExpr = am[2]; continue; }
                        const rmDirect = new RegExp ('^(\\s*return )ccxt\\.BaseExchange\\.ToPredictionTradeList\\((this\\.filterByValueSinceLimit\\(' + acc + ',.+\\))\\);$').exec (lines[k]);
                        if (rmDirect !== null) { retLine = k; break; }
                        const resM = /^(\s*)List<(?:object|Dictionary<string, object>)> (\w+) = new List<(?:object|Dictionary<string, object>)>\(\) \{\};$/.exec (lines[k]);
                        if (resM !== null && addLine > 0 && resultAcc === '') { resultAcc = resM[2]; continue; }
                        if (resultAcc !== '') {
                            const rmRes = new RegExp ('^(\\s*return )ccxt\\.BaseExchange\\.ToPredictionTradeList\\((this\\.filterBySinceLimit\\(' + resultAcc + ',.+\\))\\);$').exec (lines[k]);
                            if (rmRes !== null) { retLine = k; break; }
                        }
                    }
                    if (addLine > 0 && retLine > 0) {
                        lines[j] = `${pad}List<ccxt.PredictionTrade> ${acc} = new List<ccxt.PredictionTrade>() {};`;
                        lines[addLine] = lines[addLine].replace (`${acc}.Add(${addExpr});`, `${acc}.Add(new ccxt.PredictionTrade(${addExpr}));`);
                        if (resultAcc !== '') {
                            for (let k = addLine + 1; k < retLine; k++) {
                                lines[k] = lines[k]
                                    .replace (`List<object> ${resultAcc} = new List<object>() {};`, `List<ccxt.PredictionTrade> ${resultAcc} = new List<ccxt.PredictionTrade>() {};`)
                                    .replace (`Dictionary<string, object> trade = ((Dictionary<string, object>)${acc}[i]);`, `ccxt.PredictionTrade trade = ${acc}[i];`)
                                    .replace ('this.safeString(trade, "outcome")', 'trade.outcome');
                            }
                            lines[retLine] = lines[retLine].replace (/ccxt\.BaseExchange\.ToPredictionTradeList\((this\.filterBySinceLimit\(.+\))\);$/, '$1;');
                        } else {
                            lines[retLine] = lines[retLine].replace (/ccxt\.BaseExchange\.ToPredictionTradeList\((this\.filterByValueSinceLimit\(.+\))\);$/, '$1;');
                        }
                    }
                }
            }
        }
        const bindings = collectTypedCoreBindings (lines.slice (i, bodyEnd + 1));
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const tm = /^(\s*return )ccxt\.BaseExchange\.(To[A-Za-z0-9]+)\((.*)\);$/.exec (lines[j]);
            if (tm === null) { continue; }
            const structName = DEPOSIT_PREDICTION_SINGLE_STRUCT_TO (tm[2]);
            if (structName === undefined) { continue; }
            const lowered = isDepositPredictionConcreteDictExpr (tm[3], tm[2], bindings);
            if (lowered !== undefined) {
                lines[j] = `${tm[1]}new ccxt.${structName}(${lowered});`;
            }
        }
    }
    return lines.join ('\n');
}
// --- concrete typed-core returns and converters ---
function isExtraCoreConcreteDictExpr (expr: string, helperName: string, bindings: Map<string, string[]>): string | undefined {
    const v = expr.trim ();
    if (v.startsWith ('new Dictionary<string, object>()')) {
        const brace = v.indexOf ('{');
        if (brace >= 0 && csharpMatchingClose (v, brace, '{', '}', '"') === v.length - 1) { return v; }
    }
    if (helperName === 'ToTradingFeeInterface') {
        const awaitM = /^await this\.(FetchPrivateTradingFee|FetchPublicTradingFee)\(/.exec (v);
        if (awaitM !== null && extractBalancedCall (v, awaitM[0].length - 1)) { return v; }
    }
    const callM = /^this\.([A-Za-z_]\w*)\(/.exec (v);
    if (callM !== null && extractBalancedCall (v, callM[0].length - 1)) {
        const fn = callM[1];
        if (isExtraCoreDictReturningMethod (fn)) { return v; }
        if (fn === 'extend') {
            const argStart = callM[0].length;
            let depth = 0;
            let inStr = false;
            let argEnd = v.length - 1;
            for (let k = argStart; k < v.length - 1; k++) {
                const ch = v[k];
                if (inStr) { if (ch === '\\') { k++; } else if (ch === '"') { inStr = false; } }
                else if (ch === '"') { inStr = true; }
                else if (ch === '(' || ch === '[' || ch === '{') { depth++; }
                else if (ch === ')' || ch === ']' || ch === '}') { depth--; }
                else if (ch === ',' && depth === 0) { argEnd = k; break; }
            }
            const arg0 = v.slice (argStart, argEnd).trim ();
            if (isExtraCoreConcreteDictExpr (arg0, helperName, bindings) !== undefined) { return v; }
        }
    }
    if (/^[A-Za-z_]\w*$/.test (v)) {
        const types = bindings.get (v);
        if (types !== undefined && types.length === 1) {
            const t = types[0];
            if (t === 'Dictionary<string, object>' || t === 'IDictionary<string, object>') { return v; }
            if (helperName === 'ToPosition' && t === 'ccxt.pro.ArrayCache') { return v; }
        }
    }
    return undefined;
}
function lowerSpecialVenueTypedCores (content: string, path: string): string {
    if (content.includes ('public virtual List<object> filterTransfersByType(IList<object> transfers,')) {
        const lines = content.split ('\n');
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].startsWith ('    public async virtual Task<List<object>> internalFetchTransfers(')) {
                const b = typedCoreMethodBounds (lines, i, '    ');
                if (b !== undefined) {
                    lines[i] = lines[i].replace ('Task<List<object>> internalFetchTransfers(', 'Task<List<ccxt.TransferEntry>> internalFetchTransfers(');
                    for (let j = b[0] + 1; j < b[1]; j++) {
                        lines[j] = lines[j].replace ('List<object> transfers = ((List<object>)this.parseTransfers(rows, currency, since, limit));', 'List<ccxt.TransferEntry> transfers = this.parseTransfers(rows, currency, since, limit);');
                    }
                }
            } else if (lines[i].startsWith ('    public virtual List<object> filterTransfersByType(IList<object> transfers,')) {
                const b = typedCoreMethodBounds (lines, i, '    ');
                if (b !== undefined) {
                    lines[i] = lines[i].replace ('public virtual List<object> filterTransfersByType(IList<object> transfers,', 'public virtual (List<ccxt.TransferEntry>, List<ccxt.TransferEntry>) filterTransfersByType(IList<ccxt.TransferEntry> transfers,');
                    for (let j = b[0] + 1; j < b[1]; j++) {
                        lines[j] = lines[j]
                            .replace ('List<object> matchedResults = new List<object>() {};', 'List<ccxt.TransferEntry> matchedResults = new List<ccxt.TransferEntry>() {};')
                            .replace ('List<object> nonMatchedResults = new List<object>() {};', 'List<ccxt.TransferEntry> nonMatchedResults = new List<ccxt.TransferEntry>() {};')
                            .replace ('IDictionary<string, object> transfer = ((IDictionary<string, object>)transfers[i]);', 'ccxt.TransferEntry transfer = transfers[i];')
                            .replace ('string? fromAccount = this.safeString(transfer, "fromAccount", "");', 'string? fromAccount = transfer.fromAccount ?? "";')
                            .replace ('string? toAccount = this.safeString(transfer, "toAccount", "");', 'string? toAccount = transfer.toAccount ?? "";')
                            .replace ('string? metadata = this.safeString(this.safeDict(transfer, "info", new Dictionary<string, object>() {}), "transfer_metadata");', 'string? metadata = this.safeString(transfer.info ?? new Dictionary<string, object>() {}, "transfer_metadata");')
                            .replace ('return new List<object>() {matchedResults, nonMatchedResults};', 'return (matchedResults, nonMatchedResults);');
                    }
                }
            } else {
                lines[i] = lines[i]
                    .replace ('List<object> transfers = await this.internalFetchTransfers(', 'List<ccxt.TransferEntry> transfers = await this.internalFetchTransfers(')
                    .replace ('this.safeList(this.filterTransfersByType(transfers, "deposit", true), 0, new List<object>() {})', 'this.filterTransfersByType(transfers, "deposit", true).Item1')
                    .replace ('this.safeList(this.filterTransfersByType(transfers, "withdrawal", true), 0, new List<object>() {})', 'this.filterTransfersByType(transfers, "withdrawal", true).Item1')
                    .replace ('List<object> transfers = ((List<object>)this.parseTransfers(rows, currency, since, limit));', 'List<ccxt.TransferEntry> transfers = this.parseTransfers(rows, currency, since, limit);')
                    .replace ('return ccxt.BaseExchange.ToTransferEntryList(this.safeList(this.filterTransfersByType(transfers, "internal", false), 1, new List<object>() {}));', 'return this.filterTransfersByType(transfers, "internal", false).Item2;');
            }
        }
        content = lines.join ('\n');
    }
    if (content.includes ('IList<object> allOrders = await this.fetchPaginatedCallIncremental("fetchCanceledAndClosedOrders",')) {
        content = content
            .replace ('IList<object> allOrders = await this.fetchPaginatedCallIncremental("fetchCanceledAndClosedOrders",', 'List<ccxt.Order> allOrders = await this.fetchPaginatedCallIncremental("fetchCanceledAndClosedOrders",')
            .replace ('return ccxt.BaseExchange.ToOrderList(this.filterBySymbolSinceLimit(allOrders, symbol, since, limit));', 'return this.filterBySymbolSinceLimit(allOrders, symbol, since, limit);');
    }
    if (content.includes ('return ccxt.BaseExchange.ToAccountList(this.safeList(response, "data", new List<object>() {}));')) {
        content = content.replace (
            '        return ccxt.BaseExchange.ToAccountList(this.safeList(response, "data", new List<object>() {}));',
            [
                '        List<object> data = this.safeList(response, "data", new List<object>() {});',
                '        List<ccxt.Account> result = new List<ccxt.Account>(data.Count);',
                '        for (int i = 0; i < data.Count; i++)',
                '        {',
                '            result.Add(new ccxt.Account(data[i]));',
                '        }',
                '        return result;',
            ].join ('\n')
        );
    }
    if (content.includes ('public virtual IList<object> parseFundingHistories(')) {
        const lines = content.split ('\n');
        for (let i = 0; i < lines.length; i++) {
            if (!lines[i].startsWith ('    public virtual IList<object> parseFundingHistories(')) { continue; }
            const b = typedCoreMethodBounds (lines, i, '    ');
            if (b === undefined) { continue; }
            lines[i] = lines[i].replace ('public virtual IList<object> parseFundingHistories(', 'public virtual List<ccxt.FundingHistory> parseFundingHistories(');
            for (let j = b[0] + 1; j < b[1]; j++) {
                lines[j] = lines[j]
                    .replace ('List<object> result = new List<object>() {};', 'List<ccxt.FundingHistory> result = new List<ccxt.FundingHistory>() {};')
                    .replace (/^(\s*)result\.Add\((.+)\);$/, '$1result.Add(new ccxt.FundingHistory($2));')
                    .replace ('List<object> sorted = this.sortBy(result, "timestamp");', 'List<ccxt.FundingHistory> sorted = this.sortBy(result, "timestamp");')
                    .replace (/return \(\(IList<object>\)\(\(object\)\((this\.filterBy(?:Symbol)?SinceLimit\(.+\))\)\)\);/, 'return $1;');
            }
        }
        content = lines.join ('\n');
    }
    if (content.includes ('public async virtual Task<object> fetchOrdersHelper(')) {
        content = content.replace ('public async virtual Task<object> fetchOrdersHelper(', 'public async virtual Task<List<ccxt.PredictionOrder>> fetchOrdersHelper(');
    }
    if (content.includes ('public virtual object parseAmmEventToOrder(')) {
        content = content.replace ('public virtual object parseAmmEventToOrder(', 'public virtual Dictionary<string, object> parseAmmEventToOrder(');
    }
    if (content.includes ('public virtual List<object> parseSxbetCancelResponse(')) {
        const lines = content.split ('\n');
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].startsWith ('    public virtual List<object> parseSxbetCancelResponse(')) {
                const b = typedCoreMethodBounds (lines, i, '    ');
                if (b !== undefined) {
                    lines[i] = lines[i].replace ('public virtual List<object> parseSxbetCancelResponse(', 'public virtual List<ccxt.PredictionOrder> parseSxbetCancelResponse(');
                    for (let j = b[0] + 1; j < b[1]; j++) {
                        lines[j] = lines[j].replace ('List<object> result = new List<object>() {};', 'List<ccxt.PredictionOrder> result = new List<ccxt.PredictionOrder>() {};');
                        const addPos = lines[j].indexOf ('result.Add(this.safePredictionOrder(');
                        if (addPos >= 0) {
                            const callCol = addPos + 'result.Add('.length;
                            const parenCol = lines[j].indexOf ('(', callCol);
                            let depth = 0;
                            for (let k = j; k < b[1]; k++) {
                                const masked = csharpHelperMaskLine (lines[k]);
                                for (let p = (k === j ? parenCol : 0); p < masked.length; p++) {
                                    if (masked[p] === '(') { depth++; }
                                    else if (masked[p] === ')') {
                                        depth--;
                                        if (depth === 0) {
                                            if (k === j) {
                                                lines[k] = lines[k].slice (0, callCol) + 'new ccxt.PredictionOrder(' + lines[k].slice (callCol, p + 1) + ')' + lines[k].slice (p + 1);
                                            } else {
                                                lines[j] = lines[j].slice (0, callCol) + 'new ccxt.PredictionOrder(' + lines[j].slice (callCol);
                                                lines[k] = lines[k].slice (0, p + 1) + ')' + lines[k].slice (p + 1);
                                            }
                                            k = b[1];
                                            break;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } else if (lines[i].startsWith ('    public async override Task<ccxt.PredictionOrder> CancelOrder(')) {
                const b = typedCoreMethodBounds (lines, i, '    ');
                if (b !== undefined) {
                    for (let j = b[0] + 1; j < b[1] - 2; j++) {
                        if (lines[j].trim () === 'List<object> orders = this.parseSxbetCancelResponse(response);'
                            && lines[j + 1].trim () === 'IDictionary<string, object> first = this.safeDict(orders, 0);'
                            && (lines[j + 2].trim () === 'return ccxt.BaseExchange.ToPredictionOrder(first);' || lines[j + 2].trim () === 'return new ccxt.PredictionOrder(first);')) {
                            lines[j] = '        List<ccxt.PredictionOrder> orders = this.parseSxbetCancelResponse(response);';
                            lines.splice (j + 1, 2, '        return (orders != null && orders.Count > 0) ? orders[0] : new ccxt.PredictionOrder(new Dictionary<string, object>() {});');
                            break;
                        }
                    }
                }
            } else if (lines[i].startsWith ('    public async override Task<List<ccxt.PredictionOrder>> CancelOrders(') || lines[i].startsWith ('    public async virtual Task<List<ccxt.PredictionOrder>> CancelAllOrders(') || lines[i].startsWith ('    public async override Task<List<ccxt.PredictionOrder>> CancelAllOrders(')) {
                const b = typedCoreMethodBounds (lines, i, '    ');
                if (b !== undefined) {
                    for (let j = b[0] + 1; j < b[1]; j++) {
                        lines[j] = lines[j]
                            .replace ('List<object> result = new List<object>() {};', 'List<ccxt.PredictionOrder> result = new List<ccxt.PredictionOrder>() {};')
                            .replace ('return ccxt.BaseExchange.ToPredictionOrderList(result);', 'return result;');
                    }
                }
            }
        }
        content = lines.join ('\n');
    }
    if (content.includes ('return ccxt.BaseExchange.ToPosition(await this.subscribe(url, messageHash, topic, this.extend(request, parameters)));')) {
        content = content.replace (
            'return ccxt.BaseExchange.ToPosition(await this.subscribe(url, messageHash, topic, this.extend(request, parameters)));',
            'return new ccxt.Position(await this.subscribeTyped<Dictionary<string, object>>(url, messageHash, topic, this.extend(request, parameters)));'
        );
    }
    if (content.includes ('ToLiquidationList(') && path.includes ('/pro/')) {
        content = lowerProLiquidationReturns (content);
    }
    return content;
}
function lowerProLiquidationReturns (content: string): string {
    const lines = content.split ('\n');
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.startsWith ('    public async override Task<List<ccxt.Liquidation>> WatchLiquidations') || line.startsWith ('    public async override Task<List<ccxt.Liquidation>> WatchMyLiquidations')) {
            const b = typedCoreMethodBounds (lines, i, '    ');
            if (b === undefined) { continue; }
            for (let j = b[0] + 1; j < b[1]; j++) {
                lines[j] = lines[j]
                    .replace (/^(\s*)object (newLiquidation[s]?) = await this\.watchMultiple\(/, '$1List<ccxt.Liquidation> $2 = await this.watchMultiple<List<ccxt.Liquidation>>(')
                    .replace (/^(\s*)object (newLiquidation[s]?) = await this\.watchTopics<object>\(/, '$1List<ccxt.Liquidation> $2 = await this.watchTopics<List<ccxt.Liquidation>>(')
                    .replace (/^(\s*)object (newLiquidation[s]?) = await this\.subscribePrivate<object>\(/, '$1List<ccxt.Liquidation> $2 = await this.subscribePrivate<List<ccxt.Liquidation>>(')
                    .replace (/^(\s*)return ccxt\.BaseExchange\.ToLiquidationList\((newLiquidation[s]?)\);$/, '$1return $2;')
                    .replace (/^(\s*)return ccxt\.BaseExchange\.ToLiquidationList\((this\.filterBySymbolsSinceLimit\(this\.(?:myL|l)iquidations, .+\))\);$/, '$1return $2;')
                    .replace ('ccxt.pro.ArrayCache liquidations = await this.subscribeChannels<ccxt.pro.ArrayCache>(', 'ccxt.pro.ArrayCache<ccxt.Liquidation> liquidations = await this.subscribeChannels<ccxt.pro.ArrayCache<ccxt.Liquidation>>(')
                    .replace ('return ccxt.BaseExchange.ToLiquidationList(this.filterBySinceLimit(liquidations, since, limitResolved, "timestamp", true));', 'return this.filterBySinceLimit(liquidations, since, limitResolved, "timestamp", true);');
                if (lines[j].trim () === 'return ccxt.BaseExchange.ToLiquidationList(await this.subscribePublic<object>(messageHash, this.extend(request, parameters)));') {
                    lines.splice (
                        j,
                        1,
                        '        ccxt.pro.ArrayCache<ccxt.Liquidation> stored = await this.subscribePublic<ccxt.pro.ArrayCache<ccxt.Liquidation>>(messageHash, this.extend(request, parameters));',
                        '        return new List<ccxt.Liquidation>(stored.ToArray());'
                    );
                    b[1] += 1;
                    j += 1;
                }
            }
        } else if (line.startsWith ('    public virtual void handleLiquidation(') || line.startsWith ('    public virtual void handleMyLiquidation(') || line.startsWith ('    public virtual void handleMyLiquidations(')) {
            const b = typedCoreMethodBounds (lines, i, '    ');
            if (b === undefined) { continue; }
            for (let j = b[0] + 1; j < b[1]; j++) {
                if (lines[j].trim () === 'object stored = this.safeValue(this.liquidations, symbol);' && j + 6 < b[1] && lines[j + 4].trim () === 'this.liquidations = new ArrayCache(limit);') {
                    lines.splice (
                        j,
                        7,
                        '        if ((this.liquidations == null))',
                        '        {',
                        '            Int64? limit = this.safeInteger(this.options, "liquidationsLimit", 1000);',
                        '            this.liquidations = new ccxt.pro.ArrayCache<ccxt.Liquidation>(limit);',
                        '        }',
                        '        ccxt.pro.ArrayCache<ccxt.Liquidation> stored = this.liquidations;'
                    );
                    b[1] -= 1;
                    j += 5;
                    continue;
                }
                lines[j] = lines[j]
                    .replace (/^(\s*)Dictionary<string, object> liquidation = (this\.parseWs(?:My)?Liquidation\(.+\));$/, '$1ccxt.Liquidation liquidation = new ccxt.Liquidation($2);')
                    .replace ('this.liquidations = new ArrayCache(limit);', 'this.liquidations = new ccxt.pro.ArrayCache<ccxt.Liquidation>(limit);')
                    .replace ('this.myLiquidations = new ArrayCache(limit);', 'this.myLiquidations = new ccxt.pro.ArrayCache<ccxt.Liquidation>(limit);')
                    .replace ('ccxt.pro.ArrayCache cache = this.liquidations;', 'ccxt.pro.ArrayCache<ccxt.Liquidation> cache = this.liquidations;')
                    .replace ('ccxt.pro.ArrayCache cache = ((ccxt.pro.ArrayCache)this.myLiquidations);', 'ccxt.pro.ArrayCache<ccxt.Liquidation> cache = this.myLiquidations;')
                    .replace ('client.resolve(new List<object>() {liquidation},', 'client.resolve(new List<ccxt.Liquidation>() {liquidation},')
                    .replace ('ccxt.pro.BaseCache.appendTo(stored, liquidation);', 'stored.append(liquidation);')
                    .replace ('string? symbol = this.safeString(liquidation, "symbol", "");', 'string? symbol = liquidation.symbol ?? "";')
                    .replace ('string? symbol = this.safeString(liquidation, "symbol");', 'string? symbol = liquidation.symbol;')
                    .replace ('List<object> newLiquidations = new List<object>() {};', 'List<ccxt.Liquidation> newLiquidations = new List<ccxt.Liquidation>() {};')
                    .replace ('Dictionary<string, object> liquidationsBySymbol = new Dictionary<string, object>() {};', 'Dictionary<string, List<ccxt.Liquidation>> liquidationsBySymbol = new Dictionary<string, List<ccxt.Liquidation>>() {};')
                    .replace ('List<object> symbolLiquidations = this.safeList(liquidationsBySymbol, symbol, new List<object>() {});', 'List<ccxt.Liquidation> symbolLiquidations = liquidationsBySymbol.ContainsKey(symbol) ? liquidationsBySymbol[symbol] : new List<ccxt.Liquidation>() {};')
                    .replace ('List<object> symbols = new List<object>(liquidationsBySymbol.Keys);', 'List<string> symbols = new List<string>(liquidationsBySymbol.Keys);')
                    .replace ('string? symbol = ((string)symbols[i]);', 'string? symbol = symbols[i];')
                    .replace ('newLiquidations.Add(this.parseLiquidation(fill));', 'newLiquidations.Add(new ccxt.Liquidation(this.parseLiquidation(fill)));')
                    .replace ('cache.append((newLiquidations != null && i < newLiquidations.Count ? newLiquidations[i] : null));', 'cache.append(newLiquidations[i]);')
                    .replace ('string? liquidationSymbol = this.safeString((newLiquidations != null && i < newLiquidations.Count ? newLiquidations[i] : null), "symbol", "");', 'string? liquidationSymbol = newLiquidations[i].symbol ?? "";')
                    .replace ('IList<object> symbolLiquidations = this.filterBySymbol(newLiquidations, symbol);', 'List<ccxt.Liquidation> symbolLiquidations = this.filterBySymbol(newLiquidations, symbol);');
            }
        } else if (line.startsWith ('    public virtual Dictionary<string, object> handleTrade(') && content.includes ('liquidationsBySymbol')) {
            const b = typedCoreMethodBounds (lines, i, '    ');
            if (b === undefined) { continue; }
            for (let j = b[0] + 1; j < b[1] - 10; j++) {
                if (lines[j].trim () === 'Dictionary<string, object> liquidation = this.parseWsLiquidation(data);'
                    && lines[j + 1].trim ().includes ('liquidationsBySymbol')) {
                    lines.splice (
                        j,
                        14,
                        '            ccxt.Liquidation liquidation = new ccxt.Liquidation(this.parseWsLiquidation(data));',
                        '            if ((symbol != null))',
                        '            {',
                        '                ccxt.pro.ArrayCache<ccxt.Liquidation> liquidations = this.liquidationsBySymbol.TryGetValue(symbol, out var existingLiqs) ? existingLiqs : null;',
                        '                if ((liquidations == null))',
                        '                {',
                        '                    liquidations = new ccxt.pro.ArrayCache<ccxt.Liquidation>(this.safeInteger(this.options, "liquidationsLimit", 1000));',
                        '                    this.liquidationsBySymbol[symbol] = liquidations;',
                        '                }',
                        '                liquidations.append(liquidation);',
                        '                client.resolve(liquidations, ("liquidations:" + symbol));',
                        '            }'
                    );
                    break;
                }
            }
        }
    }
    return lines.join ('\n');
}
function lowerExtraCoreConverters (content: string, path: string): string {
    content = lowerSpecialVenueTypedCores (content, path);
    if (!content.includes ('ccxt.BaseExchange.To')) { return content; }
    const lines = content.split ('\n');
    const sigRe = /^(\s*)public async (?:virtual|override) Task<([\w.<>, ?]+)> \w+\(/;
    const listRetStructs: Record<string, string> = {
        'List<ccxt.Account>': 'Account',
        'List<ccxt.TransferEntry>': 'TransferEntry',
        'List<ccxt.FundingHistory>': 'FundingHistory',
        'List<ccxt.Liquidation>': 'Liquidation',
        'List<ccxt.PredictionOrder>': 'PredictionOrder',
    };
    for (let i = 0; i < lines.length; i++) {
        const sig = sigRe.exec (lines[i]);
        if (sig === null) { continue; }
        const bounds = typedCoreMethodBounds (lines, i, sig[1]);
        if (bounds === undefined) { continue; }
        const [ bodyStart, bodyEnd ] = bounds;
        const retType = sig[2];
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const pm = /^(\s*return )ccxt\.BaseExchange\.To[A-Za-z0-9]+List\((await this\.fetchPaginatedCall(?:Dynamic|Incremental)\(.*)\);$/.exec (lines[j]);
            if (pm !== null && extractBalancedCall (pm[2], pm[2].indexOf ('('))) {
                lines[j] = `${pm[1]}${pm[2]};`;
            }
        }
        const listStruct = listRetStructs[retType];
        if (listStruct !== undefined) {
            const toHelper = `To${listStruct}List`;
            const directCalls: Record<string, string[]> = {
                'Account': [ 'this.parseAccounts' ],
                'TransferEntry': [ 'this.parseTransfers' ],
                'FundingHistory': [ 'this.parseIncomes', 'this.parseFundingHistories' ],
                'Liquidation': [ 'this.parseLiquidations' ],
                'PredictionOrder': [ 'this.parsePredictionOrders', 'await this.fetchOrdersHelper' ],
            };
            const allowed = directCalls[listStruct] ?? [];
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const rm = new RegExp ('^(\\s*return )ccxt\\.BaseExchange\\.' + toHelper + '\\((.*)\\);$').exec (lines[j]);
                if (rm === null) { continue; }
                const inner = rm[2].trim ();
                if (inner === 'new List<object>() {}') {
                    lines[j] = `${rm[1]}new List<ccxt.${listStruct}>() {};`;
                    continue;
                }
                if (listStruct === 'PredictionOrder' && inner.startsWith ('new List<object> {this.safePredictionOrder(') && inner.endsWith ('}') && csharpMatchingClose (inner, inner.indexOf ('{'), '{', '}', '"') === inner.length - 1) {
                    const elem = inner.slice ('new List<object> {'.length, -1);
                    lines[j] = `${rm[1]}new List<ccxt.PredictionOrder> {new ccxt.PredictionOrder(${elem})};`;
                    continue;
                }
                for (const prefix of allowed) {
                    if (inner.startsWith (prefix + '(') && extractBalancedCall (inner, inner.indexOf ('('))) {
                        lines[j] = `${rm[1]}${inner};`;
                        break;
                    }
                }
            }
            if (listStruct === 'PredictionOrder') {
                for (let j = bodyStart + 1; j < bodyEnd; j++) {
                    const pm = /^(\s*)IList<object> (\w+) = (this\.parsePredictionOrders\(.*\));$/.exec (lines[j]);
                    if (pm === null) { continue; }
                    const [ , pad, v, callExpr ] = pm;
                    const hits = identifierMentionedInLines (lines, v, j + 1, bodyEnd);
                    if (hits.length === 1) {
                        const fm = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.ToPredictionOrderList\\((this\\.filterByOutcomeSinceLimit\\(' + v + ',.+\\))\\);$').exec (lines[hits[0]]);
                        if (fm !== null) {
                            lines[j] = `${pad}List<ccxt.PredictionOrder> ${v} = ${callExpr};`;
                            lines[hits[0]] = `${fm[1]}return ${fm[2]};`;
                        }
                    }
                }
            }
            const bindings = collectTypedCoreBindings (lines.slice (i, bodyEnd + 1));
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const am = /^(\s*)List<object> (\w+) = new List<object>\(\) \{\};$/.exec (lines[j]);
                if (am === null) { continue; }
                const [ , pad, acc ] = am;
                const hits = identifierMentionedInLines (lines, acc, j + 1, bodyEnd);
                if (hits.length < 2) { continue; }
                const addLines = hits.slice (0, -1);
                const lastHit = hits[hits.length - 1];
                let sortLine = -1;
                let sortVar = '';
                let retLine = -1;
                let retRepl = '';
                const sm = new RegExp ('^(\\s*)List<object> (\\w+) = (this\\.sortBy\\(' + acc + ', "timestamp"(?:, (?:true|false))?\\));$').exec (lines[lastHit]);
                if (sm !== null) {
                    const sHits = identifierMentionedInLines (lines, sm[2], lastHit + 1, bodyEnd);
                    if (sHits.length === 1) {
                        const rm = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.' + toHelper + '\\((' + sm[2] + '|this\\.filterBy(?:Symbol|Currency|Outcome)?SinceLimit\\(' + sm[2] + ',.+\\))\\);$').exec (lines[sHits[0]]);
                        if (rm !== null) {
                            sortLine = lastHit;
                            sortVar = sm[2];
                            retLine = sHits[0];
                            retRepl = `${rm[1]}return ${rm[2]};`;
                        }
                    }
                } else {
                    const rm = new RegExp ('^(\\s*)return ccxt\\.BaseExchange\\.' + toHelper + '\\((' + acc + '|this\\.filterBy(?:Symbol|Currency|Outcome)?SinceLimit\\(' + acc + ',.+\\))\\);$').exec (lines[lastHit]);
                    if (rm !== null) {
                        retLine = lastHit;
                        retRepl = `${rm[1]}return ${rm[2]};`;
                    }
                }
                if (retLine < 0) { continue; }
                const addPlans: Array<{ line: number, kind: 'single' | 'dictLit' | 'safePredCall', pad: string, inner: string, openCol: number }> = [];
                let allAddOk = true;
                for (const hLine of addLines) {
                    const t = lines[hLine];
                    const single = new RegExp ('^(\\s*)' + acc + '\\.Add\\((.+)\\);$').exec (t);
                    if (single !== null) {
                        const inner = single[2].trim ();
                        if (isExtraCoreConcreteDictExpr (inner, '', bindings) !== undefined) {
                            addPlans.push ({ line: hLine, kind: 'single', pad: single[1], inner, openCol: 0 });
                            continue;
                        }
                    }
                    const dictLitIdx = t.indexOf (`${acc}.Add(new Dictionary<string, object>() {`);
                    if (dictLitIdx >= 0) {
                        addPlans.push ({ line: hLine, kind: 'dictLit', pad: '', inner: '', openCol: dictLitIdx + `${acc}.Add(`.length });
                        continue;
                    }
                    const safePredIdx = t.indexOf (`${acc}.Add(this.safePredictionOrder(new Dictionary<string, object>() {`);
                    if (safePredIdx >= 0) {
                        addPlans.push ({ line: hLine, kind: 'safePredCall', pad: '', inner: '', openCol: safePredIdx + `${acc}.Add(`.length });
                        continue;
                    }
                    allAddOk = false;
                    break;
                }
                if (!allAddOk || addPlans.length === 0) { continue; }
                lines[j] = `${pad}List<ccxt.${listStruct}> ${acc} = new List<ccxt.${listStruct}>() {};`;
                for (const plan of addPlans) {
                    if (plan.kind === 'single') {
                        lines[plan.line] = `${plan.pad}${acc}.Add(new ccxt.${listStruct}(${plan.inner}));`;
                    } else if (plan.kind === 'dictLit') {
                        wrapMultilineStructExpr (lines, plan.line, plan.openCol, bodyEnd, '{', '}', `new ccxt.${listStruct}(`);
                    } else if (plan.kind === 'safePredCall') {
                        const parenCol = lines[plan.line].indexOf ('(', plan.openCol);
                        let depth = 0;
                        for (let k = plan.line; k < bodyEnd; k++) {
                            const masked = csharpHelperMaskLine (lines[k]);
                            for (let p = (k === plan.line ? parenCol : 0); p < masked.length; p++) {
                                if (masked[p] === '(') { depth++; }
                                else if (masked[p] === ')') {
                                    depth--;
                                    if (depth === 0) {
                                        lines[plan.line] = lines[plan.line].slice (0, plan.openCol) + `new ccxt.${listStruct}(` + lines[plan.line].slice (plan.openCol);
                                        lines[k] = lines[k].slice (0, p + 1) + ')' + lines[k].slice (p + 1);
                                        k = bodyEnd;
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }
                if (sortLine >= 0) {
                    lines[sortLine] = lines[sortLine].replace (`List<object> ${sortVar} =`, `List<ccxt.${listStruct}> ${sortVar} =`);
                }
                lines[retLine] = retRepl;
            }
        }
        const bindings = collectTypedCoreBindings (lines.slice (i, bodyEnd + 1));
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const tm = /^(\s*return )ccxt\.BaseExchange\.(To[A-Za-z0-9]+)\((.*)\);$/.exec (lines[j]);
            if (tm === null) { continue; }
            const structName = EXTRA_CORE_SINGLE_STRUCT_TO (tm[2]);
            if (structName === undefined) { continue; }
            const lowered = isExtraCoreConcreteDictExpr (tm[3], tm[2], bindings);
            if (lowered !== undefined) {
                lines[j] = `${tm[1]}new ccxt.${structName}(${lowered});`;
            }
        }
    }
    return lines.join ('\n');
}
// --- concrete typing for 7 Exchange.TypedCores To* converters ---
function isRemainingCoreConcreteDictExpr (expr: string, helperName: string, bindings: Map<string, string[]>): string | undefined {
    const v = expr.trim ();
    if (isBasicConcreteDictExpr (v, bindings, DICT_RETURNING_PASS4)) { return v; }
    if (helperName === 'ToFundingRates') {
        const callM = /^this\.filterByArray\(/.exec (v);
        if (callM !== null && extractBalancedCall (v, callM[0].length - 1) && !v.endsWith (', false)')) { return v; }
    }
    if (helperName === 'ToTransferEntry') {
        const awaitM = /^await this\.futuresTransfer\(/.exec (v);
        if (awaitM !== null && extractBalancedCall (v, awaitM[0].length - 1)) { return v; }
    }
    return undefined;
}
function lowerRemainingCoreConverters (content: string, path: string): string {
    if (!content.includes ('ccxt.BaseExchange.To') && !content.includes ('fetchPaginatedCallIncremental(')) { return content; }
    const lines = content.split ('\n');
    const sigRe = /^(\s*)public async (?:virtual|override) Task<([\w.<>, ?]+)> (\w+)\(/;
    let rewroteWsFundingRate = false;
    let rewroteWsTradingFees = false;
    for (let i = 0; i < lines.length; i++) {
        const sig = sigRe.exec (lines[i]);
        if (sig === null) { continue; }
        const bounds = typedCoreMethodBounds (lines, i, sig[1]);
        if (bounds === undefined) { continue; }
        const [ bodyStart, bodyEnd ] = bounds;
        const retType = sig[2];
        const methodName = sig[3];
        const unwrapRes = [
            /^(\s*return )ccxt\.BaseExchange\.To[A-Za-z0-9]+List\((await this\.fetchPaginatedCall(?:Dynamic|Incremental)\(.*)\);$/,
            /^(\s*return )ccxt\.BaseExchange\.ToLedgerEntryList\((this\.parseLedger\(.*)\);$/,
            /^(\s*return )ccxt\.BaseExchange\.ToFundingRateHistoryList\((this\.parseFundingRateHistories\(.*)\);$/,
            /^(\s*return )ccxt\.BaseExchange\.ToDepositAddress\((await base\.FetchDepositAddress\(.*)\);$/,
        ];
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            for (const re of unwrapRes) {
                const um = re.exec (lines[j]);
                if (um !== null && extractBalancedCall (um[2], um[2].indexOf ('('))) { lines[j] = `${um[1]}${um[2]};`; break; }
            }
        }
        if (retType === 'List<ccxt.Order>') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                if (lines[j].includes ('IList<object> allOrders = await this.fetchPaginatedCallIncremental(')) {
                    lines[j] = lines[j].replace ('IList<object> allOrders =', 'List<ccxt.Order> allOrders =');
                    if (j + 1 < bodyEnd) {
                        lines[j + 1] = lines[j + 1].replace (
                            'return ccxt.BaseExchange.ToOrderList(this.filterBySymbolSinceLimit(allOrders, symbol, since, limit));',
                            'return this.filterBySymbolSinceLimit(allOrders, symbol, since, limit);'
                        );
                    }
                }
            }
        }
        if (retType === 'List<ccxt.LedgerEntry>') {
            let ledgerLine = -1;
            let retLedgerLine = -1;
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                if (lines[j].includes ('IList<object> ledger = this.parseLedger(')) { ledgerLine = j; }
                if (/^\s*return ccxt\.BaseExchange\.ToLedgerEntryList\(ledger\);$/.test (lines[j])) { retLedgerLine = j; }
            }
            if (ledgerLine >= 0 && retLedgerLine > ledgerLine) {
                lines[ledgerLine] = lines[ledgerLine].replace ('IList<object> ledger =', 'List<ccxt.LedgerEntry> ledger =');
                for (let k = ledgerLine + 1; k < retLedgerLine; k++) {
                    lines[k] = lines[k]
                        .replace ('Dictionary<string, object> last = this.extend(new Dictionary<string, object>() {}, this.safeDict(ledger, lastIndex));', 'ccxt.LedgerEntry last = ledger[lastIndex];')
                        .replace ('IDictionary<string, object> lastInfo = this.safeDict(last, "info", new Dictionary<string, object>() {});', 'Dictionary<string, object> lastInfo = last.info ?? new Dictionary<string, object>() {};')
                        .replace ('last["info"] = lastInfo;', 'last.info = lastInfo;')
                        .replace ('((List<object>)ledger)[Convert.ToInt32(lastIndex)] = last;', 'ledger[lastIndex] = last;');
                }
                lines[retLedgerLine] = lines[retLedgerLine].replace ('return ccxt.BaseExchange.ToLedgerEntryList(ledger);', 'return ledger;');
            }
        }
        if (retType === 'List<ccxt.FundingRateHistory>') {
            const methodBindings = collectTypedCoreBindings (lines.slice (i, bodyEnd + 1));
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                if (lines[j].includes ('IList<object> rates = this.parseFundingRateHistories(')) {
                    let retRes = -1;
                    for (let k = j + 1; k < bodyEnd; k++) {
                        if (/^\s*return ccxt\.BaseExchange\.ToFundingRateHistoryList\(result\);$/.test (lines[k])) { retRes = k; break; }
                    }
                    if (retRes > j) {
                        lines[j] = lines[j].replace ('IList<object> rates =', 'List<ccxt.FundingRateHistory> rates =');
                        for (let k = j + 1; k < retRes; k++) {
                            lines[k] = lines[k]
                                .replace ('List<object> result = new List<object>() {};', 'List<ccxt.FundingRateHistory> result = new List<ccxt.FundingRateHistory>() {};')
                                .replace ('IDictionary<string, object> rate = ((IDictionary<string, object>)rates[i]);', 'ccxt.FundingRateHistory rate = rates[i];')
                                .replace ('Int64? timestamp = this.safeInteger(rate, "timestamp");', 'Int64? timestamp = rate.timestamp;');
                        }
                        lines[retRes] = lines[retRes].replace ('return ccxt.BaseExchange.ToFundingRateHistoryList(result);', 'return result;');
                        continue;
                    }
                }
                if (/^\s*return ccxt\.BaseExchange\.ToFundingRateHistoryList\(reversedArray\);$/.test (lines[j])) {
                    for (let k = bodyStart + 1; k < j; k++) {
                        lines[k] = lines[k]
                            .replace ('List<object> rates = new List<object>() {};', 'List<ccxt.FundingRateHistory> rates = new List<ccxt.FundingRateHistory>() {};')
                            .replace ('rates.Add(this.parseFundingRateHistoryRow(fr, market));', 'rates.Add(new ccxt.FundingRateHistory(this.parseFundingRateHistoryRow(fr, market)));')
                            .replace ('List<object> reversedArray = new List<object>() {};', 'List<ccxt.FundingRateHistory> reversedArray = new List<ccxt.FundingRateHistory>() {};')
                            .replace ('IList<object> rawRates = this.filterBySymbolSinceLimit(', 'List<ccxt.FundingRateHistory> rawRates = this.filterBySymbolSinceLimit(')
                            .replace ('object valueAtIndex = (rawRates != null && index < rawRates.Count ? rawRates[(int)index] : null);', 'ccxt.FundingRateHistory valueAtIndex = rawRates[(int)index];');
                    }
                    lines[j] = lines[j].replace ('return ccxt.BaseExchange.ToFundingRateHistoryList(reversedArray);', 'return reversedArray;');
                    continue;
                }
                const fm = /^(\s*return )ccxt\.BaseExchange\.ToFundingRateHistoryList\((this\.filterBy(?:Symbol)?SinceLimit\((.*)\))\);$/.exec (lines[j]);
                if (fm === null) { continue; }
                const filterArgs = fm[3];
                let accName = '';
                let sortedLine = -1;
                const inlineSort = /^this\.sortBy\(([A-Za-z_]\w*),\s*"timestamp"\)/.exec (filterArgs);
                if (inlineSort !== null) {
                    accName = inlineSort[1];
                } else {
                    const arg0M = /^([A-Za-z_]\w*)\s*,/.exec (filterArgs);
                    if (arg0M === null) { continue; }
                    const arg0 = arg0M[1];
                    accName = arg0;
                    const sortRe = new RegExp ('^\\s*List<object> ' + arg0 + ' = this\\.sortBy\\(([A-Za-z_]\\w*), "timestamp"\\);$');
                    for (let k = j - 1; k > bodyStart; k--) {
                        const sm = sortRe.exec (lines[k]);
                        if (sm !== null) { accName = sm[1]; sortedLine = k; break; }
                    }
                }
                const declRe = new RegExp ('^(\\s*)List<object> ' + accName + ' = new List<object>\\(\\) \\{\\};$');
                let declLine = -1;
                for (let k = (sortedLine >= 0 ? sortedLine : j) - 1; k > bodyStart; k--) {
                    if (declRe.test (lines[k])) { declLine = k; break; }
                }
                if (declLine < 0) { continue; }
                const addPrefix = accName + '.Add(';
                const hits = identifierMentionedInLines (lines, accName, declLine + 1, j + 1);
                let allOk = hits.length >= 2;
                const addLines: number[] = [];
                for (const h of hits) {
                    if (h === sortedLine || h === j) { continue; }
                    const idx = lines[h].indexOf (addPrefix);
                    if (idx < 0) { allOk = false; break; }
                    addLines.push (h);
                }
                if (!allOk || addLines.length === 0) { continue; }
                let wrappedAll = true;
                for (const h of addLines) {
                    const col = lines[h].indexOf (addPrefix) + addPrefix.length;
                    const rest = lines[h].slice (col);
                    if (rest.startsWith ('new Dictionary<string, object>() {')) {
                        if (!wrapMultilineStructExpr (lines, h, col, bodyEnd, '{', '}', `new ${'ccxt.FundingRateHistory'}(`)) { wrappedAll = false; break; }
                    } else if (/^this\.parseFundingRateHistory\(.*\);$/.test (rest)) {
                        lines[h] = lines[h].slice (0, col) + 'new ccxt.FundingRateHistory(' + rest.slice (0, -2) + '));';
                    } else {
                        const idM = /^([A-Za-z_]\w*)\);$/.exec (rest);
                        if (idM !== null && (methodBindings.get (idM[1])?.length === 1) && (methodBindings.get (idM[1])![0] === 'Dictionary<string, object>' || methodBindings.get (idM[1])![0] === 'IDictionary<string, object>')) {
                            lines[h] = lines[h].slice (0, col) + 'new ccxt.FundingRateHistory(' + idM[1] + '));';
                        } else {
                            wrappedAll = false; break;
                        }
                    }
                }
                if (wrappedAll) {
                    lines[declLine] = lines[declLine].replace (`List<object> ${accName} = new List<object>() {};`, `List<ccxt.FundingRateHistory> ${accName} = new List<ccxt.FundingRateHistory>() {};`);
                    if (sortedLine >= 0) {
                        lines[sortedLine] = lines[sortedLine].replace ('List<object> ', 'List<ccxt.FundingRateHistory> ');
                    }
                    lines[j] = `${fm[1]}${fm[2]};`;
                }
            }
        }
        if (retType === 'ccxt.FundingRate' && methodName === 'WatchFundingRate') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                const wm = /^(\s*return )ccxt\.BaseExchange\.ToFundingRate\((await this\.(watch|subscribePublicUta<object>|watchSwapPublic|subscribeChannels<object>|watchPublic<object>|subscribe<object>)\(.*)\);$/.exec (lines[j]);
                if (wm === null || !extractBalancedCall (wm[2], wm[2].indexOf ('('))) { continue; }
                const callee = wm[3];
                const typedCallee = (callee === 'watchSwapPublic')
                    ? 'watchSwapPublicTyped<ccxt.FundingRate>'
                    : (callee.endsWith ('<object>') ? callee.slice (0, -8) + '<ccxt.FundingRate>' : callee + '<ccxt.FundingRate>');
                lines[j] = `${wm[1]}${wm[2].replace ('await this.' + callee + '(', 'await this.' + typedCallee + '(')};`;
                rewroteWsFundingRate = true;
            }
        }
        if (retType === 'ccxt.TradingFees' && methodName === 'FetchTradingFeesWs') {
            for (let j = bodyStart + 1; j < bodyEnd; j++) {
                if (lines[j].includes ('return ccxt.BaseExchange.ToTradingFees(await this.watchRequest("privateGetAccount", parameters));')) {
                    lines[j] = lines[j].replace (
                        'return ccxt.BaseExchange.ToTradingFees(await this.watchRequest("privateGetAccount", parameters));',
                        'return await this.watchRequestTyped<ccxt.TradingFees>("privateGetAccount", parameters);'
                    );
                    rewroteWsTradingFees = true;
                }
            }
        }
        const bindings = collectTypedCoreBindings (lines.slice (i, bodyEnd + 1));
        for (let j = bodyStart + 1; j < bodyEnd; j++) {
            const tm = /^(\s*return )ccxt\.BaseExchange\.(To[A-Za-z0-9]+)\((.*)\);$/.exec (lines[j]);
            if (tm === null) { continue; }
            const structName = REMAINING_CORE_SINGLE_STRUCT_TO (tm[2]);
            if (structName === undefined) { continue; }
            const lowered = isRemainingCoreConcreteDictExpr (tm[3], tm[2], bindings);
            if (lowered !== undefined) {
                lines[j] = `${tm[1]}new ccxt.${structName}(${lowered});`;
            }
        }
    }
    if (rewroteWsFundingRate) {
        for (let i = 0; i < lines.length; i++) {
            const hm = /^(\s*)public virtual (?:void|Dictionary<string, object>) (handleFundingRate|handleUtaFundingRate)\(/.exec (lines[i]);
            if (hm === null) { continue; }
            const bounds = typedCoreMethodBounds (lines, i, hm[1]);
            if (bounds === undefined) { continue; }
            for (let k = bounds[0] + 1; k < bounds[1]; k++) {
                if (path.endsWith ('paradex.cs')) {
                    lines[k] = lines[k].replace ('client.resolve(fundingRate, ("fundingRate:" + symbol));', 'client.resolve(new ccxt.FundingRate(fundingRate), ("fundingRate:" + symbol));');
                } else {
                    lines[k] = lines[k].replace ('client.resolve(fundingRate, ', 'client.resolve(new ccxt.FundingRate(fundingRate), ');
                }
            }
        }
    }
    if (rewroteWsTradingFees) {
        for (let i = 0; i < lines.length; i++) {
            const hm = /^(\s*)public virtual void handleTradingFees\(/.exec (lines[i]);
            if (hm === null) { continue; }
            const bounds = typedCoreMethodBounds (lines, i, hm[1]);
            if (bounds === undefined) { continue; }
            for (let k = bounds[0] + 1; k < bounds[1]; k++) {
                lines[k] = lines[k].replace ('client.resolve(fees, messageHash);', 'client.resolve(new ccxt.TradingFees(fees), messageHash);');
            }
        }
    }
    return lines.join ('\n');
}
// --- restore multi-line layout on struct/dict returns flattened by collectReturnStatement ---
function restoreMultilineReturns (content: string): string {
    if (!content.includes ('new Dictionary<string, object>() {   ')) { return content; }
    return content.split ('\n').map ((line) => {
        if (line.length <= 400 || !line.trimStart ().startsWith ('return ') || !line.includes ('new Dictionary<string, object>() {   ')) {
            return line;
        }
        let out = '';
        let inStr = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (inStr) {
                out += ch;
                if (ch === '\\' && i + 1 < line.length) { out += line[++i]; continue; }
                if (ch === '"') { inStr = false; }
                continue;
            }
            if (ch === '"') { inStr = true; out += ch; continue; }
            if (ch === ' ' && out.length > 0 && (out[out.length - 1] === '{' || out[out.length - 1] === ',') && line.startsWith ('        ', i + 1)) {
                out += '\n';
                continue;
            }
            out += ch;
        }
        return out;
    }).join ('\n');
}
// --- wrap long generated C# lines over 400 chars ---
function scanCsharpLineStrings (line: string): { codeMask: Uint8Array; plainStrings: Array<{ start: number; end: number }> } {
    const n = line.length;
    const codeMask = new Uint8Array (n);
    const plainStrings: Array<{ start: number; end: number }> = [];
    let i = 0;
    while (i < n) {
        const ch = line[i];
        if (ch === '/' && i + 1 < n && line[i + 1] === '/') { break; }
        if (ch === '"') {
            const prev = i > 0 ? line[i - 1] : '';
            const prev2 = i > 1 ? line[i - 2] : '';
            const isVerbatim = (prev === '@') || (prev === '$' && prev2 === '@');
            const isInterp = (prev === '$') || (prev === '@' && prev2 === '$');
            const isRaw = (i + 2 < n && line[i + 1] === '"' && line[i + 2] === '"');
            const start = i;
            if (isRaw) {
                i += 3;
                while (i + 2 < n && !(line[i] === '"' && line[i + 1] === '"' && line[i + 2] === '"')) { i++; }
                i = Math.min (n, i + 3);
                continue;
            }
            i++;
            if (isVerbatim) {
                while (i < n) {
                    if (line[i] === '"') {
                        if (i + 1 < n && line[i + 1] === '"') { i += 2; continue; }
                        i++;
                        break;
                    }
                    i++;
                }
                continue;
            }
            while (i < n) {
                if (line[i] === '\\' && i + 1 < n) { i += 2; continue; }
                if (line[i] === '"') { i++; break; }
                i++;
            }
            if (!isInterp && i <= n && line[i - 1] === '"') {
                plainStrings.push ({ start, end: i });
            }
            continue;
        }
        if (ch === "'") {
            i++;
            while (i < n) {
                if (line[i] === '\\' && i + 1 < n) { i += 2; continue; }
                if (line[i] === "'") { i++; break; }
                i++;
            }
            continue;
        }
        codeMask[i] = 1;
        i++;
    }
    return { codeMask, plainStrings };
}
function expandLongListInitializers (line: string): string {
    if (!line.includes ('new List<')) { return line; }
    const { codeMask } = scanCsharpLineStrings (line);
    const indent = /^\s*/.exec (line)![0];
    const elemIndent = indent + '    ';
    const re = /new List<[^<>]+>(?:\(\))?\s*\{/g;
    const edits: Array<{ start: number; end: number; text: string }> = [];
    let m: RegExpExecArray | null;
    let lastEnd = 0;
    while ((m = re.exec (line)) !== null) {
        const openIdx = m.index + m[0].length - 1;
        if (m.index < lastEnd || codeMask[m.index] === 0 || codeMask[openIdx] === 0) { continue; }
        let depth = 0;
        let closeIdx = -1;
        const commas: number[] = [];
        for (let i = openIdx; i < line.length; i++) {
            if (codeMask[i] === 0) { continue; }
            const c = line[i];
            if (c === '{' || c === '(' || c === '[') {
                depth++;
            } else if (c === '}' || c === ')' || c === ']') {
                depth--;
                if (depth === 0 && c === '}') { closeIdx = i; break; }
            } else if (c === ',' && depth === 1) {
                commas.push (i);
            }
        }
        if (closeIdx < 0 || commas.length === 0 || (closeIdx - openIdx + 1) < 120) { continue; }
        const items: string[] = [];
        let segStart = openIdx + 1;
        for (const cIdx of commas) {
            items.push (line.slice (segStart, cIdx).trim ());
            segStart = cIdx + 1;
        }
        const tail = line.slice (segStart, closeIdx).trim ();
        if (tail.length > 0) { items.push (tail); }
        if (items.some ((it) => /^object\s+\w+\s*(?:=|;)/.test (it))) { continue; }
        const expanded = '{\n' + items.map ((it) => elemIndent + it).join (',\n') + '\n' + indent + '}';
        edits.push ({ start: openIdx, end: closeIdx + 1, text: expanded });
        lastEnd = closeIdx + 1;
    }
    if (edits.length === 0) { return line; }
    let out = '';
    let pos = 0;
    for (const e of edits) {
        out += line.slice (pos, e.start) + e.text;
        pos = e.end;
    }
    return out + line.slice (pos);
}
function breakLongBinaryOps (line: string, ops: string[], byDepth: boolean, targetLen: number): string {
    const { codeMask } = scanCsharpLineStrings (line);
    const indent = /^\s*/.exec (line)![0];
    const contIndent = indent + '    ';
    const hits: Array<{ index: number; depth: number }> = [];
    let depth = 0;
    for (let i = 0; i < line.length; i++) {
        if (codeMask[i] === 0) { continue; }
        const c = line[i];
        if (c === '(' || c === '{' || c === '[') { depth++; continue; }
        if (c === ')' || c === '}' || c === ']') { depth--; continue; }
        if (c !== ' ' || i < indent.length) { continue; }
        for (const op of ops) {
            const opEnd = i + 1 + op.length;
            if (opEnd < line.length && line.startsWith (op, i + 1) && line[opEnd] === ' ' && codeMask[i + 1] === 1 && codeMask[opEnd - 1] === 1) {
                hits.push ({ index: i, depth });
                break;
            }
        }
    }
    if (hits.length === 0) { return line; }
    const pack = (points: number[]): string[] => {
        const segs: string[] = [];
        let start = 0;
        for (const p of points) {
            segs.push (line.slice (start, p));
            start = p + 1;
        }
        segs.push (line.slice (start));
        const out: string[] = [ segs[0] ];
        for (let k = 1; k < segs.length; k++) {
            const cur = out[out.length - 1];
            const cand = cur + ' ' + segs[k];
            if (cand.length <= targetLen) {
                out[out.length - 1] = cand;
            } else {
                out.push (contIndent + segs[k]);
            }
        }
        return out;
    };
    if (!byDepth) {
        const packed = pack (hits.map ((h) => h.index));
        return packed.length > 1 ? packed.join ('\n') : line;
    }
    const depths = Array.from (new Set (hits.map ((h) => h.depth))).sort ((a, b) => a - b);
    let best = [ line ];
    let bestMax = line.length;
    for (const d of depths) {
        const pts = hits.filter ((h) => h.depth <= d).map ((h) => h.index);
        const packed = pack (pts);
        const maxL = Math.max (...packed.map ((l) => l.length));
        if (maxL < bestMax) { best = packed; bestMax = maxL; }
        if (maxL <= 400) { break; }
    }
    return best.length > 1 ? best.join ('\n') : line;
}
function splitLongPlainStringLiteral (lit: string, contIndent: string, maxChunk: number): string {
    const inner = lit.slice (1, -1);
    const cuts: number[] = [];
    let chunkStart = 0;
    let i = 0;
    let lastSoft = -1;
    while (i < inner.length) {
        let step = 1;
        if (inner[i] === '\\' && i + 1 < inner.length) {
            const esc = inner[i + 1];
            if (esc === 'u' && i + 5 < inner.length) { step = 6; }
            else if (esc === 'U' && i + 9 < inner.length) { step = 10; }
            else if (esc === 'x' && i + 3 < inner.length) { step = 4; }
            else { step = 2; }
        }
        if ((i + step - chunkStart) > maxChunk && i > chunkStart) {
            const cut = (lastSoft > chunkStart + 60) ? lastSoft : i;
            cuts.push (cut);
            chunkStart = cut;
            lastSoft = -1;
            if (i < chunkStart) { i = chunkStart; continue; }
        }
        if (step === 1 && (inner[i] === ' ' || inner[i] === ',')) {
            lastSoft = i + 1;
        }
        i += step;
    }
    if (cuts.length === 0) { return lit; }
    const parts: string[] = [];
    let pos = 0;
    for (const c of cuts) {
        parts.push ('"' + inner.slice (pos, c) + '"');
        pos = c;
    }
    parts.push ('"' + inner.slice (pos) + '"');
    return '(' + parts.join ('\n' + contIndent + '+ ') + ')';
}
function wrapLongCsharpLine (line: string, recDepth = 0): string {
    if (line.length <= 400 || recDepth >= 4) { return line; }
    const trimmed = line.trimStart ();
    if (trimmed.startsWith ('//') || trimmed.startsWith ('/*') || trimmed.startsWith ('*') || trimmed.startsWith ('#')) { return line; }
    const indent = /^\s*/.exec (line)![0];
    const contIndent = indent + '    ';
    let cur = expandLongListInitializers (line);
    if (cur !== line) {
        return cur.split ('\n').map ((l) => (l.length > 400 ? wrapLongCsharpLine (l, recDepth + 1) : l)).join ('\n');
    }
    cur = breakLongBinaryOps (line, [ '||', '&&' ], true, 320);
    if (cur !== line) {
        return cur.split ('\n').map ((l) => (l.length > 400 ? wrapLongCsharpLine (l, recDepth + 1) : l)).join ('\n');
    }
    cur = breakLongBinaryOps (line, [ '+' ], false, 300);
    if (cur !== line) {
        return cur.split ('\n').map ((l) => (l.length > 400 ? wrapLongCsharpLine (l, recDepth + 1) : l)).join ('\n');
    }
    const { plainStrings } = scanCsharpLineStrings (line);
    for (const s of plainStrings) {
        if (s.start > 0 && line[s.start - 1] === '(' && (s.end - s.start) >= 160) {
            const head = line.slice (0, s.start);
            const tail = contIndent + line.slice (s.start);
            if (head.length <= 400 && tail.length <= 400) { return head + '\n' + tail; }
        }
    }
    let out = '';
    let pos = 0;
    let changed = false;
    for (const s of plainStrings) {
        if ((s.end - s.start) <= 200) { continue; }
        const lit = line.slice (s.start, s.end);
        const splitLit = splitLongPlainStringLiteral (lit, contIndent, 240);
        if (splitLit !== lit) {
            out += line.slice (pos, s.start) + splitLit;
            pos = s.end;
            changed = true;
        }
    }
    if (changed) { return out + line.slice (pos); }
    return line;
}
function wrapLongCsharpLines (content: string): string {
    const lines = content.split ('\n');
    let changed = false;
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].length > 400) {
            const wrapped = wrapLongCsharpLine (lines[i]);
            if (wrapped !== lines[i]) {
                lines[i] = wrapped;
                changed = true;
            }
        }
    }
    return changed ? lines.join ('\n') : content;
}
// ==== CLI & Self-Test ====
async function runMain () {
    if (process.argv.includes ('--self-test')) {
        const problems = [ ...csharpNativeEmissionSelfTest (), ...counterAndGuardedMathSelfTest (), ...pureKeyInOpSelfTest (), ...digitLiteralEqualitySelfTest (), ...nonNullIntCompareSelfTest (), ...stringBoxConcatSelfTest (), ...csharpReturnIdentitySelfTest (), ...csharpTypedCoreConversionSelfTest (), ...tupleSlotReadSnippetChecks (), ...nullSeedParamsSlotChecks (), ...copyLocalSnippetChecksBasic (), ...helperReturnLocalsSnippetChecks (), ...rowWriteElementSnippetChecks (), ...copyLocalSnippetChecksParamsBag (), ...nonNullStringCallSnippetChecks (), ...nullSeedNativeStringChecks (), ...nullSeedConcatSnippetChecks (), ...nullSeedLiteralCompareSnippetChecks (), ...nullSeedReaderElementSnippetChecks (), ...copyLocalSnippetChecksExtended (), ...readerSeedElementWriteChecks (), ...tupleSlotDictLetChecks () ];
        if (problems.length) { console.error ('SELF-TEST FAILED:\n  - ' + problems.join ('\n  - ')); process.exit (3); }
        console.log ('SELF-TEST PASSED');
        return;
    }
    const ws = process.argv.includes ('--ws')
    const cliExchanges = process.argv.slice (2).filter (x => !x.startsWith ('--'))
    const allArePredictionOnly = cliExchanges.length > 0 && cliExchanges.every (x => predictionIds.includes (x) && !exchangeIds.includes (x))
    const prediction = process.argv.includes ('--prediction') || allArePredictionOnly
    const baseTestsOnly = process.argv.includes ('--baseTests')
    const test = process.argv.includes ('--test') || process.argv.includes ('--tests')
    const examples = process.argv.includes ('--examples');
    const force = process.argv.includes ('--force')
    const baseClassOnly = process.argv.includes ('--baseClass')
    const restAndWs = process.argv.includes ('--rest-and-ws')
    shouldTranspileTests = process.argv.includes ('--noTests') ? false : true
    log.bright.green ({ force })
    const transpiler = new NewTranspiler ();
    const inputExchanges = process.argv.slice (2).filter (x => !x.startsWith ('--'))
    try {
        if (baseClassOnly) {
            transpiler.transpileBaseMethods ('./ts/src/base/Exchange.ts')
            transpiler.transpilePredictionBaseMethods ()
        } else if (restAndWs) {
            await transpiler.transpileEverything (force, false, examples, prediction)
            await transpiler.transpileWS (force)
            if (!inputExchanges.length) {
                await transpiler.transpileWS (force, true)
            }
        } else if (ws) {
            if (prediction) {
                await transpiler.transpileWS (force, true)
            } else {
                await transpiler.transpileWS (force)
                if (!inputExchanges.length) {
                    await transpiler.transpileWS (force, true)
                }
            }
        } else if (test || baseTestsOnly) { await transpiler.transpileTests () } else { await transpiler.transpileEverything (force, false, examples, prediction) }
    } finally {
        await transpiler.destroy ();
    }
}
if (isMainEntry(metaUrl)) { await runMain(); }
