// ---------------------------------------------------------------------------
// Usage: npm run transpile
// ---------------------------------------------------------------------------

import fs from 'fs'
import path from 'path'
import log from 'ololog'
import ansi from 'ansicolor'
import { promisify } from 'util'
import errors from "../ts/src/base/errors.js"
import {unCamelCase, precisionConstants, safeString, unique} from "../ts/src/base/functions.js"
import Exchange from '../ts/src/base/Exchange.js'
import PredictionExchange from '../ts/src/base/PredictionExchange.js'
import { basename, join, resolve } from 'path'
import { createFolderRecursively, replaceInFile, overwriteFile, writeFile, checkCreateFolder } from './fsLocal.js'
import errorHierarchy from '../ts/src/base/errorHierarchy.js'
import { platform } from 'process'
import os from 'os'
import { fork } from 'child_process'
import * as url from 'node:url';
import Piscina from 'piscina';
ansi.nice

// types:
type dict = { [key: string]: string }
declare global {
    interface String {
        yellow(): string;
        cyan(): string;
    }
}


import { Transpiler as astTranspiler, SyntaxKind } from 'ast-transpiler';

const pythonCodingUtf8 = '# -*- coding: utf-8 -*-'
const baseExchangeJsFile = './ts/src/base/Exchange.ts'

const exchanges = JSON.parse (fs.readFileSync("./exchanges.json", "utf8"));
const exchangeIds = exchanges.ids;
const exchangesWsIds = exchanges.ws;
const exchangesPredictionIds = exchanges.prediction || [];
const exchangesPredictionWsIds = exchanges.predictionWs || [];

let shouldTranspileTests = true

// let buildPython = true;
// let buildPHP = true;

const metaFileUrl = import.meta.url;
let __dirname = new URL('.', metaFileUrl).pathname;

function overwriteSafe (path: string, content: string) {
    try {
        overwriteFile (path, content);
    } catch {
        checkCreateFolder (path);
        writeFile (path, content);
    }
}

// this is necessary because for some reason
// pathname keeps the first '/' for windows paths
// making them invalid
// example: /C:Users/user/Desktop/
if (platform === 'win32') {
    if (__dirname[0] === '/') {
        __dirname = __dirname.substring(1)
    }
}

// ----------------------------------------------------------------------------
// incremental-transpile gate, shared by every language driver
//
// An exchange is "dirty" when its ts source is newer than ANY of the files it
// generates (or one of them is missing). This is the same rule the Python/PHP
// pass applies inline in Transpiler#transpileDerivedExchangeFile — see the
// `force || (tsMtime > python3Mtime) || ...` check there — factored out so the
// C#, Go and Java drivers behave identically instead of always rewriting every
// exchange.
//
// mtimes are floored to whole seconds: several filesystems (and some CI cache
// restores) only keep 1s resolution, so a sub-second delta is not a real change.
// ----------------------------------------------------------------------------

// every .ts file directly inside `folder` (no recursion) — used to build the input
// lists of the whole-stage incremental gates below
function tsFilesIn (folder: string) {
    try {
        return fs.readdirSync (folder).filter ((f: string) => f.endsWith ('.ts')).map ((f: string) => folder + f)
    } catch (e) {
        return [] as string[]
    }
}

// Shared input set for the test-transpile stages of every language driver. The test
// sources cross-import each other (a base test pulls Exchange/base/test.sharedMethods.js,
// every test pulls the ccxt entry point), and each stage prints off a sticky ts.Program
// built from the whole stage list — so any edit under the test trees, or to the types they
// resolve against, invalidates all of them. Computed once per process.
let cachedTestStageInputs: string[] | undefined = undefined
function testStageInputs () {
    if (cachedTestStageInputs === undefined) {
        cachedTestStageInputs = ([] as string[]).concat (
            tsFilesIn ('./ts/src/test/'),
            tsFilesIn ('./ts/src/test/base/'),
            tsFilesIn ('./ts/src/test/Exchange/'),
            tsFilesIn ('./ts/src/test/Exchange/base/'),
            tsFilesIn ('./ts/src/pro/test/base/'),
            tsFilesIn ('./ts/src/pro/test/Exchange/'),
            // the entry point every test imports lives at ./ts/ccxt.ts (NOT ./ts/src/ccxt.ts)
            [ './ts/ccxt.ts', './ts/src/base/Exchange.ts', './ts/src/base/types.ts' ],
        ).filter ((p: string) => fs.existsSync (p))
    }
    return cachedTestStageInputs
}

function isTranspileNeeded (tsPath: string, outputPaths: string[]) {
    if (!outputPaths.length) {
        return true // no known output → we cannot prove it is up to date
    }
    let tsMtime = fs.statSync (tsPath).mtime.getTime ()
    tsMtime = tsMtime - tsMtime % 1000
    for (let i = 0; i < outputPaths.length; i++) {
        const outputPath = outputPaths[i]
        if (!fs.existsSync (outputPath)) {
            return true
        }
        let outputMtime = fs.statSync (outputPath).mtime.getTime ()
        outputMtime = outputMtime - outputMtime % 1000
        if (tsMtime > outputMtime) {
            return true
        }
    }
    return false
}

// Drops the exchange files whose generated output is already up to date.
//
// This MUST run before the worker pool is fed: the per-language drivers hand the
// whole file list to piscina as the sticky ts.Program `roots` (see
// build/worker-program-batch.ts), so a skipped exchange that stayed in the list
// would still be parsed, printed and written — i.e. no saving at all.
//
// `resolvePaths` returns the ts source and every file the driver writes for that
// exchange (transpiled class + wrapper, when the language emits one).
function filterDirtyExchangeFiles (lang: string, files: string[], force: boolean, resolvePaths: (file: string) => { tsPath: string, outputs: string[] }) {
    if (force) {
        return files
    }
    const dirty = files.filter ((file: string) => {
        try {
            const { tsPath, outputs } = resolvePaths (file)
            return isTranspileNeeded (tsPath, outputs)
        } catch (e) {
            return true // never let a stat error silently drop an exchange
        }
    })
    const skipped = files.length - dirty.length
    if (skipped > 0) {
        log.bright.cyan ('[' + lang + ']', 'Already transpiled:', skipped, 'unchanged exchange(s) skipped, pass --force to transpile everything')
    }
    return dirty
}

// Whole-stage variant of the gate above, for the passes that are NOT per-exchange:
// base methods, the error hierarchy, and the test groups. Those stages emit a fixed
// set of files from a fixed set of sources, and they cannot be filtered file by file
// — `webworkerTranspile` hands the whole stage list to piscina as the sticky
// ts.Program `roots` (build/worker-program-batch.ts), so printing a subset off a
// different root set is not guaranteed to reproduce the full-run output. A stage is
// therefore skipped all-or-nothing: clean only when every output exists and the
// newest input is not newer than the oldest output.
function isStageUpToDate (inputPaths: string[], outputPaths: string[]) {
    if (!inputPaths.length || !outputPaths.length) {
        return false // nothing to compare → we cannot prove it is up to date
    }
    let newestInput = 0
    for (let i = 0; i < inputPaths.length; i++) {
        if (!fs.existsSync (inputPaths[i])) {
            return false
        }
        let mtime = fs.statSync (inputPaths[i]).mtime.getTime ()
        mtime = mtime - mtime % 1000 // see isTranspileNeeded: 1s filesystem resolution
        if (mtime > newestInput) {
            newestInput = mtime
        }
    }
    let oldestOutput = Infinity
    for (let i = 0; i < outputPaths.length; i++) {
        if (!fs.existsSync (outputPaths[i])) {
            return false // a missing output always makes the stage dirty
        }
        let mtime = fs.statSync (outputPaths[i]).mtime.getTime ()
        mtime = mtime - mtime % 1000
        if (mtime < oldestOutput) {
            oldestOutput = mtime
        }
    }
    return newestInput <= oldestOutput
}

// Returns true when `stage` can be skipped entirely. `force` always returns false, and
// any stat error is treated as dirty so a gate can never silently drop real work.
function skipUpToDateStage (lang: string, stage: string, force: boolean, inputPaths: string[], outputPaths: string[]) {
    if (force) {
        return false
    }
    let upToDate = false
    try {
        upToDate = isStageUpToDate (inputPaths, outputPaths)
    } catch (e) {
        upToDate = false
    }
    if (upToDate) {
        log.bright.cyan ('[' + lang + ']', 'Already transpiled:', stage, 'is up to date, skipping, pass --force to transpile everything')
    }
    return upToDate
}

class Transpiler {

    buildPython = true;
    buildPHP = true;
    // true while transpiling the prediction-market exchanges (ts/src/prediction/),
    // which live in their own namespace/subfolder in every language
    isPrediction = false;
    // Awaiting async-PHP methods are always emitted as a hybrid pair instead of one method
    // whose whole body sits inside `Async\async(function () use (...) { ... })()`:
    //
    //     public function fetch_time($params = array()): PromiseInterface {
    //         return Async\async(self::do_fetch_time(...))($params);
    //     }
    //     private function do_fetch_time($params) {
    //         $response = Async\await($this->publicGetTime($params));
    //         ...
    //     }
    //
    // Naming: `do_<method>` + `private` (not `_impl` / leading underscore). PSR-12 forbids
    // underscore prefixes as a visibility marker; CCXT PHP is snake_case; `do_*` is the
    // usual "public facade, do the work" helper shape in PHP frameworks. `private` keeps
    // the body non-overridable; the phpInnerAsyncLayerMethods collapse targets are `protected`
    // instead, because a subclass body calls them directly.
    //
    // Async\async() stays on the public edge, so public signatures still return
    // PromiseInterface and Promise\all() still overlaps; only the closure, its `use (...)`
    // capture list and one indentation level go away. `self::` (not `$this->`) is required:
    // a subclass override that does `Async\await(parent::fetch_time($params))` would
    // otherwise late-bind straight back into its own do_* body and recurse forever.
    //
    // set by transpileJavaScriptToPHP() whenever it leaves an awaiting body flat; read back
    // immediately by transpileJavaScriptToPythonAndPHP() so the caller splits exactly the
    // same set of methods that previously got a nested closure
    phpAsyncBodyWasFlattened = false;

    baseMethodsList!: any[];

    defineImplicitMethodsList () {
        // use PredictionExchange (extends Exchange) so the prediction base methods
        // (checkEvents, safeOutcome, safePredictionOrder, ...) are recognised and their calls
        // get snake_cased in prediction exchange files, instead of being treated as implicit-api
        const exchange: any = new PredictionExchange();
        let all = Object.getOwnPropertyNames(exchange);
        let proto = Object.getPrototypeOf(exchange);
        while (proto && proto !== Object.prototype) {
            all = all.concat (Object.getOwnPropertyNames(proto));
            proto = Object.getPrototypeOf(proto);
        }
        this.baseMethodsList = [ ... all.filter(m => 'function' === typeof exchange[m])];
    }

    trimmedUnCamelCase(word: string) {
        if (!this.baseMethodsList) {
            this.defineImplicitMethodsList ();
        }
        // we only need base methods
        let found = false;
        for (const methodName of this.baseMethodsList) {
            if (word.toLowerCase ().replace(' ','') === 'this.' + methodName.toLowerCase () + '(') {
                found = true;
                break;
            }
        }
        if (!found) {
            return word;
        }
        // remove JS space between method name and (
        word = word.replace ('(', '').replace (' ', '');
        // unCamelCase needs to have an input of plain word, so, remove and re-add the parentheses
        const uncameled = unCamelCase (word) + '(';
        return uncameled;
    }

    getPreTranspilationRegexes () {
        // here are regexes for common language functions, which might have uniform behavior across all other langs, except JS. so, we apply JS-specific modification, during pre-transpilation process
        // by this way (to edit JS only behavior), we avoid the necessity of language-specific placeholder methods across different langs' base classes
        return [
            [ /exchange.jsonStringifyWithNull/g, 'JSON.stringify' ],
        ];
    }

    getCommonRegexes (): any[] {

        return [
            [ /(?<!assert|equals|verify)(\s\(?)(rsa|ecdsa|eddsa|jwt|totp|inflate)\s/g, '$1this.$2' ],
            [ /errorHierarchy/g, 'error_hierarchy'],
            [ /\.featuresGenerator/g, '.features_generator'],
            [ /\.featuresMapper/g, '.features_mapper'],
            [ /\.safeValue2/g, '.safe_value_2'],
            [ /\.safeInteger2/g, '.safe_integer_2'],
            [ /\.safeString2/g, '.safe_string_2'],
            [ /safeString \(/g, 'safe_string('],
            [ /safeInteger \(/g, 'safe_integer('],
            [ /inArray \(/g, 'in_array('],
            [ /\.safeFloat2/g, '.safe_float_2'],
            [ /\.safeDict2/g, '.safe_dict_2'],
            [ /\.safeList2/g, '.safe_list_2'],
            [ /\.safeIntegerProduct2/g, '.safe_integer_product_2'],
            [ /\.safeNumberOmitZero/g, '.safe_number_omit_zero'],
            [ /\.exceptionMessage/g, '.exception_message'],
            [ /\.fetchOHLCVS/g, '.fetch_ohlcvs'],
            [ /\.fetchOHLCVWs/g, '.fetch_ohlcvws'],
            [ /\.parseOHLCVS/g, '.parse_ohlcvs'],
            [ /\.buildOHLCVC/g, '.build_ohlcvc'],
            [ /\.intToBase16/g, '.int_to_base16'],
            [ /\.parseDate/g, '.parse_date'],
            [ /\.urlencodeBase64/g, '.urlencode_base64'],
            [ /\.parseOrderStatusByType /g, '.parse_order_status_by_type'],
            [ /\.parseOrderStatus /g, '.parse_order_status'],
            [ /\.handleTriggerPrices /g, '.handle_trigger_prices'],
            [ /\.customParseBidAsk /g, '.custom_parse_bid_ask'],
            [ /\.customParseOrderBook /g, '.custom_parse_order_book'],
            [ /\.createOrderRequest /g, '.create_order_request'],
            [ /\.editOrderRequest /g, '.edit_order_request'],
            [ /\.cancelOrderRequest /g, '.cancel_order_request'],
            [ /\.createAuthToken /g, '.create_auth_token'],
            [ /\.parsePositionRisk /g, '.parse_position_risk'],
            [ /\.parseTimeInForce /g, '.parse_time_in_force'],
            [ /\.parseTradingFees /g, '.parse_trading_fees'],
            [ /\.describeData /g, '.describe_data'],
            [ /\.removeRepeatedElementsFromArray/g, '.remove_repeated_elements_from_array'],
            [ /\.prioritizedNetworkAliases /g, '.prioritized_network_aliases'],
            [ /\.initThrottler /g, '.init_throttler'],
            [ /\.randNumber /g, '.rand_number'],
            [ /\'use strict\';?\s+/g, '' ],
            [ /\.call\s*\(this, /g, '(' ],
            [ /this\.[a-zA-Z0-9_]+ \(/g, this.trimmedUnCamelCase.bind(this) ],
            [ /super\.[a-zA-Z0-9_]+ \(/g, this.trimmedUnCamelCase.bind(this) ],
            [ /\ssha(1|256|384|512)([,)])/g, ' \'sha$1\'$2'], // from js imports to this
            [ /\s(md5|secp256k1|ed25519|keccak)([,)])/g, ' \'$1\'$2'], // from js imports to this

        ].concat(this.getTypescriptRemovalRegexes())
    }

    getPythonRegexes () {

        return [
            // dict transpilation should be done at first
            [ /[\(]typeof ([^\s\)]+) === 'object'[\)] && !Array\.isArray \(\1\)/g, 'isinstance($1, dict)' ],
            [ /Array\.isArray\s*\(([^\)]+)\)/g, 'isinstance($1, list)' ],
            [ /Number\.isInteger\s*\(([^\)]+)\)/g, 'isinstance($1, int)' ],
            [ /([^\(\s]+)\s+instanceof\s+String/g, 'isinstance($1, str)' ],
            [ /([^\(\s]+)\s+instanceof\s+([^\)\s]+)/g, 'isinstance($1, $2)' ],

            // convert javascript primitive types to python ones
            [ /(^\s+(?:let|const|var)\s+\w+:\s+)string/mg, '$1str' ],
            [ /(^\s+(?:let|const|var)\s+\w+:\s+)Dict/mg, '$1dict' ], // remove from now
            // [ /(^\s+(?:let|const|var)\s+\w+:\s+)Int/mg, '$1int' ], // remove from now
            // [ /(^\s+(?:let|const|var)\s+\w+:\s+)Number/mg, '$1float' ], // remove from now
            [ /(^\s+(?:let|const|var)\s+\w+:\s+)any/mg, '$1Any' ], // remove from now

            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+\'undefined\'/g, '$1[$2] is None' ],
            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+\'undefined\'/g, '$1[$2] is not None' ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'undefined\'/g, '$1 is None' ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'undefined\'/g, '$1 is not None' ],
            [ /typeof\s+(.+?)\s+\=\=\=?\s+\'undefined\'/g, '$1 is None' ],
            [ /typeof\s+(.+?)\s+\!\=\=?\s+\'undefined\'/g, '$1 is not None' ],

            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+\'number\'/g, "isinstance($1[$2], numbers.Real)" ],
            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+\'number\'/g, "(not isinstance($1[$2], numbers.Real))" ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'number\'/g, "isinstance($1, numbers.Real)" ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'boolean\'/g, "isinstance($1, bool)" ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'number\'/g, "(not isinstance($1, numbers.Real))" ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'boolean\'/g, "(not isinstance($1, bool))" ],

            [ /([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+undefined/g, '$1[$2] is None' ],
            [ /([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+undefined/g, '$1[$2] is not None' ],
            [ /([^\s]+)\s+\=\=\=?\s+undefined/g, '$1 is None' ],
            [ /([^\s]+)\s+\!\=\=?\s+undefined/g, '$1 is not None' ],
            [ /(.+?)\s+\=\=\=?\s+undefined/g, '$1 is None' ],
            [ /(.+?)\s+\!\=\=?\s+undefined/g, '$1 is not None' ],

            // same shapes as the `undefined` rules above, but for JS `null`;
            // these must run before the blanket `null` -> `None` rule further below,
            // otherwise they would emit `x == None` / `x != None` (PEP8 E711)
            [ /([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+null/g, '$1[$2] is None' ],
            [ /([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+null/g, '$1[$2] is not None' ],
            [ /([^\s]+)\s+\=\=\=?\s+null/g, '$1 is None' ],
            [ /([^\s]+)\s+\!\=\=?\s+null/g, '$1 is not None' ],
            [ /(.+?)\s+\=\=\=?\s+null/g, '$1 is None' ],
            [ /(.+?)\s+\!\=\=?\s+null/g, '$1 is not None' ],
            //
            // too broad, have to rewrite these cause they don't work
            //
            // [ /([^\s]+)\s+\=\=\=?\s+true/g, 'isinstance($1, bool) and ($1 is True)' ],
            // [ /([^\s]+)\s+\!\=\=?\s+true/g, 'isinstance($1, bool) and ($1 is not True)' ],
            // [ /([^\s]+)\s+\=\=\=?\s+false/g, 'isinstance($1, bool) and ($1 is False)' ],
            // [ /([^\s]+)\s+\!\=\=?\s+false/g, 'isinstance($1, bool) and ($1 is not False)' ],

            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+\'string\'/g, 'isinstance($1[$2], str)' ],
            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+\'string\'/g, 'not isinstance($1[$2], str)' ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'string\'/g, 'isinstance($1, str)' ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'string\'/g, 'not isinstance($1, str)' ],

            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+\'object\'/g, 'isinstance($1[$2], dict)' ],
            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+\'object\'/g, 'not isinstance($1[$2], dict)' ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'object\'/g, 'isinstance($1, dict)' ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'object\'/g, 'not isinstance($1, dict)' ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'function\'/g, 'callable($1)' ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'function\'/g, 'not callable($1)' ],

            [ /undefined/g, 'None' ],
            [ /\=\=\=?/g, '==' ],
            [ /\!\=\=?/g, '!=' ],
            [ /this\.stringToBinary\s*\((.*)\)/g, '$1' ],
            [ /\.shift\s*\(\)/g, '.pop(0)' ],
            // beware of .reverse() in python, because opposed to JS, python does in-place, so 
            // only cases like `x = x.reverse ()` should be transpiled, which will resul as 
            // `x.reverse()` in python. otherwise, if transpiling `x = y.reverse()`, then the
            // left side `x = `will be removed and only `y.reverse()` will end up in python
            [ /\s+(\w+)\s\=\s(.*?)\.reverse\s\(/g, '$2.reverse(' ], 
            [ /Number\.MAX_SAFE_INTEGER/g, 'float(\'inf\')'],
            [ /function\s*(\w+\s*\([^)]+\))\s*{/g, 'def $1:'],
            // [ /\.replaceAll\s*\(([^)]+)\)/g, '.replace($1)' ], // still not a part of the standard
            [ /replaceAll\s*/g, 'replace'],
            [ /assert\s*\((.+)\);/g, 'assert $1'],
            [ /Promise\.all\s*\(([^\)]+)\)/g, 'asyncio.gather(*$1)' ],
            [ /Precise\.stringAdd\s/g, 'Precise.string_add' ],
            [ /Precise\.stringMul\s/g, 'Precise.string_mul' ],
            [ /Precise\.stringDiv\s/g, 'Precise.string_div' ],
            [ /Precise\.stringSub\s/g, 'Precise.string_sub' ],
            [ /Precise\.stringAbs\s/g, 'Precise.string_abs' ],
            [ /Precise\.stringNeg\s/g, 'Precise.string_neg' ],
            [ /Precise\.stringMod\s/g, 'Precise.string_mod' ],
            [ /Precise\.stringEquals\s/g, 'Precise.string_equals' ],
            [ /Precise\.stringEq\s/g, 'Precise.string_eq' ],
            [ /Precise\.stringMin\s/g, 'Precise.string_min' ],
            [ /Precise\.stringMax\s/g, 'Precise.string_max' ],
            [ /Precise\.stringGt\s/g, 'Precise.string_gt' ],
            [ /Precise\.stringGe\s/g, 'Precise.string_ge' ],
            [ /Precise\.stringLt\s/g, 'Precise.string_lt' ],
            [ /Precise\.stringLe\s/g, 'Precise.string_le' ],
            [ /Precise\.stringOr\s/g, 'Precise.string_or' ],
            [ /\.padEnd\s/g, '.ljust'],
            [ /\.padStart\s/g, '.rjust' ],

            // [ /this\.urlencode\s/g, '_urlencode.urlencode ' ], // use self.urlencode instead
            [ /([a-zA-Z0-9_]+) in this(:?[^.])/g, 'hasattr(self, $1)$2' ],
            // [ /this\[[a-zA-Z0-9_]+\]/g, 'getattr(self, $1)' ],
            [ /this\[([a-zA-Z0-9_]+)\] = (.*?);/g, 'setattr(self, $1, $2)' ],
            [ /this\./g, 'self.' ],
            [ /([^a-zA-Z\'])this([^a-zA-Z])/g, '$1self$2' ],
            // a skipped destructure slot (`const [ , x ] = ..`) binds `_` in Python
            [ /(?:let|const|var)\s\[[^\]\n]*\]/g, (m: string) => m.replace (/\[\s*,/, '[ _,').replace (/,\s*(?=,)/g, ', _') ],
            // single-slot tuple destructure `const [ x ] = self.f (...)` / `[ x ] = await this.f (...)`: the generic
            // rule below drops the brackets and binds the whole tuple to x, so pick slot 0 explicitly.
            // only declarations or a bare statement-start `[ x ] =` (never `obj[k] = v`) and only method-call right sides
            [ /(^|[^a-zA-Z0-9_$\]\)])((?:let|const|var)\s+)\[\s*(\w+)\s*\]\s*=\s*await\s+(self\.\w+\s*\([^;]*\))\s*;/g, '$1$2$3 = (await $4)[0];' ],
            [ /(^|[^a-zA-Z0-9_$\]\)])((?:let|const|var)\s+)\[\s*(\w+)\s*\]\s*=\s*(self\.\w+\s*\([^;]*\))\s*;/g, '$1$2$3 = $4[0];' ],
            [ /^(\s*)\[\s*(\w+)\s*\]\s*=\s*await\s+(self\.\w+\s*\([^;]*\))\s*;/gm, '$1$2 = (await $3)[0];' ],
            [ /^(\s*)\[\s*(\w+)\s*\]\s*=\s*(self\.\w+\s*\([^;]*\))\s*;/gm, '$1$2 = $3[0];' ],
            [ /\[\s*([^\]]+)\s\]\s=/g, '$1 =' ],
            [ /((?:let|const|var) \w+\: )([0-9a-zA-Z]+)\[\]\[\]/g, '$1list[list[$2]]' ],  // typed variables with double list type (must precede the single-list rule)
            [ /((?:let|const|var) \w+\: )([0-9a-zA-Z]+)\[\]/g, '$1list[$2]' ],  // typed variable with list type
            [ /(^|[^a-zA-Z0-9_])(?:let|const|var)\s\[\s*([^\]]+)\s\]/g, '$1$2' ],
            [ /(^|[^a-zA-Z0-9_])(?:let|const|var)\s\{\s*([^\}]+)\s\}\s\=\s([^\;]+)/g, '$1$2 = (lambda $2: ($2))(**$3)' ],
            [ /(^|[^a-zA-Z0-9_])(?:let|const|var)\s/g, '$1' ],
            // every `Object.keys (x).length` must become `len(x)` — including the bare
            // form assigned to a variable and later compared (`queryLength > 0`),
            // otherwise the emitted code compares a dict to an int at runtime
            [ /Object\.keys\s*\((.*)\)\.length/g, 'len($1)' ],
            [ /Object\.keys\s*\((.*)\)/g, 'list($1.keys())' ],
            [ /Object\.values\s*\((.*)\)/g, 'list($1.values())' ],
            [ /\[([^\]]+)\]\.join\s*\(([^\)]+)\)/g, "$2.join([$1])" ],
            [ /hash\s*\(([^,]+)\, \'(sha[0-9])\'/g, "hash($1, '$2'" ],
            [ /hmac\s*\(([^,]+)\, ([^,]+)\, \'(md5)\'/g, 'hmac($1, $2, hashlib.$3' ],
            [ /hmac\s*\(([^,]+)\, ([^,]+)\, \'(sha[0-9]+)\'/g, 'hmac($1, $2, hashlib.$3' ],
            [ /throw new ([\S]+) \((.*)\)/g, 'raise $1($2)'],
            [ /throw ([\S]+)/g, 'raise $1'],
            // python has no `new`; strip it from any remaining constructor call (e.g. client.reject (new ExchangeError (...)))
            [ /(?<![.\w])new ([A-Z][A-Za-z0-9_]*) \(/g, '$1 (' ],
            [ /try {/g, 'try:'],
            [ /\}\s+catch \(([\S]+)\) {/g, 'except Exception as $1:'],
            [ /([\s\(])extend(\s)/g, '$1self.extend$2' ],
            [ /\} else if/g, 'elif' ],
            [ /else if/g, 'elif' ],
            [ /if\s+\((.*)\)\s+\{/g, 'if $1:' ],
            [ /if\s+\((.*)\)\s*[\n]/g, "if $1:\n" ],
            [ /\}\s*else\s*\{/g, 'else:' ],
            [ /else\s*[\n]/g, "else:\n" ],
            // `<=` is inclusive and range() stops before its end: print `end + 1`
            [ /for\s+\(([a-zA-Z0-9_]+)\s*=\s*([^\;\s]+\s*)\;[^\<\>\=]+\<=\s*(\w+(?:\.(?!length\b)\w+)*)\s*\;[^\)]+\)\s*{/g, 'for $1 in range($2, $3 + 1):'],
            [ /for\s+\(([a-zA-Z0-9_]+)\s*=\s*([^\;\s]+\s*)\;[^\<\>\=]+(?:\<=|\>=|<|>)\s*(.*)\.length\s*\;[^\)]+\)\s*{/g, 'for $1 in range($2, len($3)):'],
            [ /for\s+\(([a-zA-Z0-9_]+)\s*=\s*([^\;\s]+\s*)\;[^\<\>\=]+(?:\<=|\>=|<|>)\s*(.*)\s*\;[^\)]+\)\s*{/g, 'for $1 in range($2, $3):'],
            [ /\s\|\|\s/g, ' or ' ],
            [ /\s\&\&\s/g, ' and ' ],
            [ /(?<!['"])\!([^\s\='"])/g, 'not $1'],
            [ /\.push\s*\(([\s\S]+?)\);/g, '.append($1);' ],
            [ /^(\s*}\s*$)+/gm, '' ],
            [ /\;(\s+?\/\/.+?)/g, '$1' ],
            [ /\;$/gm, '' ],
            [ /\.toUpperCase\s*/g, '.upper' ],
            [ /\.toLowerCase\s*/g, '.lower' ],
            [ /\.startsWith\s*/g, '.startswith' ],
            [ /\.endsWith\s*/g, '.endswith' ],
            [ /\.trim\s*/g, '.strip' ],
            [ /(\b)String(\b)/g, '$1str$2'],
            [ /JSON\.stringify\s*/g, 'json.dumps' ],
            [ /JSON\.parse\s*/g, "json.loads" ],
            // [ /([^\(\s]+)\.includes\s+\(([^\)]+)\)/g, '$2 in $1' ],
            // [ /\'%([^\']+)\'\.sprintf\s*\(([^\)]+)\)/g, "'{:$1}'.format($2)" ],
            [ /([^\s]+)\.toFixed\s*\(([0-9]+)\)/g, "format($1, '.$2f')" ],
            [ /([^\s]+)\.toFixed\s*\(([^\)]+)\)/g, "format($1, '.' + str($2) + 'f')" ],
            [ /parseFloat\s*/g, 'float'],
            [ /parseInt\s*/g, 'int'],
            [ /self\[([^\]+]+)\]/g, 'getattr(self, $1)' ],
            [ /Math\.floor\s*\(([^\)]+)\)/g, 'int(math.floor($1))' ],
            [ /Math\.abs\s*\(([^\)]+)\)/g, 'abs($1)' ],
            [ /Math\.pow\s*\(([^\)]+)\)/g, 'math.pow($1)' ],
            [ /Math\.round\s*\(([^\)]+)\)/g, 'int(round($1))' ],
            [ /Math\.ceil\s*\(([^\)]+)\)/g, 'int(math.ceil($1))' ],
            [ /Math\.log/g, 'math.log' ],
            [ /([a-zA-Z0-9_\.]*\((?:[^()]|\([^()]*\))+\)|[^\s]+)\s+\?\s*([^\:]+)\s+\:\s*([^\n]+)/g, '$2 if $1 else $3'],
            [ /([^\s]+)\.slice \(([^\,\)]+)\,\s?([^\)]+)\)/g, '$1[$2:$3]' ],
            [ /([^\s]+)\.slice \(([^\)\:]+)\)/g, '$1[$2:]' ],
            [ /([^\s(:]+)\.length/g, 'len($1)' ],
            [ /(^|\s)\/\//g, '$1#' ],
            [ /([^\n\s]) #/g, '$1  #' ],   // PEP8 E261
            [ /\.indexOf/g, '.find'],
            [ /(\s|\()true/g, '$1True'],
            [ /(\s|\()false/g, '$1False'],
            [ /([^\s]+\s*\(\))\.toString\s+\(\)/g, 'str($1)' ],
            [ /([^\s]+)\.toString \(\)/g, 'str($1)' ],
            [ /([^\s]+)\.join\s*\(\s*([^\)\[\]]+?)\s*\)/g, '$2.join($1)' ],
            [ /Math\.(max|min)\s/g, '$1' ],
            [ / = new /g, ' = ' ], // python does not have a 'new' keyword
            [ /console\.log\s/g, 'print' ],
            [ /process\.exit\s+/g, 'sys.exit' ],
            [ /(while \(.*\)) {/, '$1\:' ], // While loops replace bracket with :
            [ /([^:+=\/\*\s-]+) \(/g, '$1(' ], // PEP8 E225 remove whitespaces before left ( round bracket
            [ /\sand\(/g, ' and (' ],
            [ /\sor\(/g, ' or (' ],
            [ /\snot\(/g, ' not (' ],
            [ /\[ /g, '[' ],              // PEP8 E201 remove whitespaces after left [ square bracket
            [ /\{ /g, '{' ],              // PEP8 E201 remove whitespaces after left { bracket
            [ /(?<=[^\s#]) \]/g, ']' ],    // PEP8 E202 remove whitespaces before right ] square bracket
            [ /(?<=[^\s#]) \}/g, '}' ],    // PEP8 E202 remove whitespaces before right } bracket
            [ /([^a-z\_])(elif|if|or|else)\(/g, '$1$2 \(' ], // a correction for PEP8 E225 side-effect for compound and ternary conditionals
            [ /\!\=\sTrue/g, 'is not True' ], // a correction for PEP8 E712, it likes "is not True", not "!= True"
            [ /\=\=\sTrue/g, 'is True' ], // a correction for PEP8 E712, it likes "is True", not "== True"
            [ /\!\=\sFalse/g, 'is not False' ], // a correction for PEP8 E712, it likes "is not False", not "!= False"
            [ /\=\=\sFalse/g, 'is False' ], // a correction for PEP8 E712, it likes "is False", not "== False"
            [ /\sdelete\s/g, ' del ' ],
            [ /(?<!#.+)null/, 'None' ],
            [ /.market_or_None/g, '.market_or_null'],
            [ /\/\*\*/, '\"\"\"' ], // Doc strings
            [ / \*\//, '\"\"\"' ], // Doc strings
            [ /\[([^\[\]]*)\]\{@link (.*)\}/g, '`$1 <$2>`' ], // docstring item with link
            [ /\s+\* @method/g, '' ], // docstring @method
            [ /(\s+) \* @description (.*)/g, '$1$2' ], // docstring description
            [ /\s+\* @name .*/g, '' ], // docstring @name
            [ /(\s+)  \* @see( .*)/g, '$1$2' ], // docstring @see
            [ /(\s+ \* @(param|returns) {[^}]*)string(\[\])?([^}]*}.*)/g, '$1str$3$4' ], // docstring type conversion
            [ /(\s+ \* @(param|returns) {[^}]*)object(\[\])?([^}]*}.*)/g, '$1dict$3$4' ], // docstring type conversion
            [ /(\s+) \* @returns ([^\{])/g, '$1:returns: $2' ], // docstring return
            [ /(\s+) \* @returns \{(.+)\}/g, '$1:returns $2:' ], // docstring return
            [ /(\s+ \* @param \{[\]\[\|a-zA-Z]+\} )([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_-]+) (.*)/g, '$1$2[\'$3\'] $4' ], // docstring params.anything
            [ /(\s+) \* @([a-z]+) \{([\]\[a-zA-Z\|]+)\} ([a-zA-Z0-9_\-\.\[\]\']+)/g, '$1:$2 $3 $4:' ], // docstring param
        ]
    }

    getPython2Regexes () {
        return [
            [ /await\s+asyncio\.gather\(\*(.+)\)/g, '$1' ], // remove line entirely
            [ /(\s)await(\s)/g, '$1' ]
        ]
    }

    getPHPSyncRegexes () {
        return [
            [ /(?:\\React\\)?Async\\await\((?:\\React\\)?Promise\\all\((.+)\)\)/g, '$1' ], // remove line entirely
            [ /(?:\\React\\)?Promise\\all\((.+)\)/g, '$1' ], // remove line entirely
            // delete await, the following regex does not pick up multiline await calls
            [ /\\?\b(?:React\\)?Async\\await\((.+)\);/g, '$1;' ],
            // hence the following regex is added with a dotAll modifier 's'
            // and a non greedy match for the calls not picked up by the previous regex
            [ /\\?\b(?:React\\)?Async\\await\((.+?)\);/gs, '$1;' ],
            [ /\byield(?: from)?\s+/g, '' ], // delete yield from
        ]
    }

    getPHPRegexes () {
        return [
            //
            // Curly-braces are used for both dictionaries in the code as well as for the url-imploded params.
            // For example: https://github.com/ccxt/ccxt/wiki/Manual#implicit-api-methods
            //
            // There's a conflict between the curly braces that have to be converted from dictionaries to PHP-arrays and
            // the curly braces used for url-imploded params that should not be touched.
            //
            // The transpiler takes all non-spaced strings in curly braces {likeThis} and converts them to ~likeThis~.
            // That is done to avoid changing the curly braces into the array() in PHP.
            // This way we protect the url-imploded params from being touched by the regexes that will follow.
            // That conversion is done first-thing, at the very early stage of transpilation.
            // The regexes are applied in the order they're listed, top-down.
            //
            // A dictionary in curly braces will never have those curly braces attached to the contents of the dictionary.
            // There will always be a space like { 'a': b, 'c': d }.
            // Hence, the remaining non-converted curly-brace dictionaries will have to be converted to arrays in PHP.
            // That is done in the middle of the transpilation process.
            //
            // The last step is to convert those "saved embedded/imploded url-params substitutions" from ~likeThis~ back to {likeThis}.
            // That is done at the very last regex steps.
            // All of that is a workaround for PHP-arrays vs dictionaries vs url-imploded params in other langs.
            //
            [ /\{([\]\[\|a-zA-Z0-9_-]+?)\}/g, '~$1~' ], // resolve the "arrays vs url params" conflict (both are in {}-brackets)
            [ /\[([^\]\[]*)\]\{(@link .*)\}/g, '~$2 $1~' ], // docstring item with link
            [ /\s+\* @method/g, '' ], // docstring @method
            [ /(\s+)\* @description (.*)/g, '$1\* $2' ], // docstring description
            [ /\s+\* @name .*/g, '' ], // docstring @name
            [ /(\s+)\* @returns/g, '$1\* @return' ], // docstring return
            [ /\!Array\.isArray\s*\(([^\)]+)\)/g, "(gettype($1) !== 'array' || array_keys($1) !== array_keys(array_keys($1)))" ],
            [ /Array\.isArray\s*\(([^\)]+)\)/g, "(gettype($1) === 'array' && array_keys($1) === array_keys(array_keys($1)))" ],
            [ /Number\.isInteger\s*\(([^\)]+)\)/g, "is_int($1)" ],
            [ /([^\(\s]+)\s+instanceof\s+String/g, 'is_string($1)' ],
            // we want to remove type hinting variable lines
            [ /^\s+(?:let|const|var)\s+\w+:\s+[^;=\n]+;[^\n]*\n/mg, '' ],
            [ /(^|[^a-zA-Z0-9_])(let|const|var)(\s+\w+):\s+[^=;\n]+?(\s+=\s+\S)/g, '$1$2$3$4' ],

            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+\'undefined\'/g, '$1[$2] === null' ],
            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+\'undefined\'/g, '$1[$2] !== null' ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'undefined\'/g, '$1 === null' ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'undefined\'/g, '$1 !== null' ],
            [ /typeof\s+(.+?)\s+\=\=\=?\s+\'undefined\'/g, '$1 === null' ],
            [ /typeof\s+(.+?)\s+\!\=\=?\s+\'undefined\'/g, '$1 !== null' ],

            [ /([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+undefined/g, '$1[$2] === null' ],
            [ /([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+undefined/g, '$1[$2] !== null' ],
            [ /([^\s]+)\s+\=\=\=?\s+undefined/g, '$1 === null' ],
            [ /([^\s]+)\s+\!\=\=?\s+undefined/g, '$1 !== null' ],
            [ /(.+?)\s+\=\=\=?\s+undefined/g, '$1 === null' ],
            [ /(.+?)\s+\!\=\=?\s+undefined/g, '$1 !== null' ],

            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+\'string\'/g, "gettype($1[$2]) === 'string'" ],
            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+\'string\'/g, "gettype($1[$2]) !== 'string'" ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'string\'/g, "gettype($1) === 'string'" ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'string\'/g, "gettype($1) !== 'string'" ],

            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+\'object\'/g, "gettype($1[$2]) === 'array'" ],
            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+\'object\'/g, "gettype($1[$2]) !== 'array'" ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'object\'/g, "gettype($1) === 'array'" ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'object\'/g, "gettype($1) !== 'array'" ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'function\'/g, "is_callable($1)" ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'boolean\'/g, "is_bool($1)" ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'function\'/g, "!is_callable($1)" ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'boolean\'/g, "!is_bool($1)" ],

            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\=\=\=?\s+\'number\'/g, "(is_float($1[$2]) || is_int($1[$2]))" ], // same as above but for number
            [ /typeof\s+([^\s\[]+)(?:\s|\[(.+?)\])\s+\!\=\=?\s+\'number\'/g, "!(is_float($1[$2]) || is_int($1[$2]))" ],
            [ /typeof\s+([^\s]+)\s+\=\=\=?\s+\'number\'/g, "(is_float($1) || is_int($1))" ],
            [ /typeof\s+([^\s]+)\s+\!\=\=?\s+\'number\'/g, "!(is_float($1) || is_int($1))" ],

            [ /undefined/g, 'null' ],
            [ /\} else if/g, '} elseif' ],
            [ /this\.stringToBinary\s*\((.*)\)/g, '$1' ],
            [ /this\.string_to_base64/g, 'base64_encode' ],
            [ /this\.binary_to_base16/g, 'bin2hex' ],
            [ /this\.base64_to_binary/g, 'base64_decode' ],
            [ /this\.base64_to_string/g, 'base64_decode' ],
            [ /Promise\.all\s*\(([^\)]+)\)/g, 'Promise\\all($1)' ],
            // deepExtend is commented for PHP because it does not overwrite linear arrays
            // a proper \ccxt\Exchange::deep_extend() base method is implemented instead
            // [ /this\.deepExtend\s/g, 'array_replace_recursive'],
            [ /(\w+)\.shift\s*\(\)/g, 'array_shift($1)' ],
            [ /(\w+)\.reverse\s*\(\)/g, 'array_reverse($1)' ], // see comment in python .reverse()
            [ /(\w+)\.pop\s*\(\)/g, 'array_pop($1)' ],
            [ /Number\.MAX_SAFE_INTEGER/g, 'PHP_INT_MAX' ],
            [ /Precise\.stringAdd\s/g, 'Precise::string_add' ],
            [ /Precise\.stringDiv\s/g, 'Precise::string_div' ],
            [ /Precise\.stringMul\s/g, 'Precise::string_mul' ],
            [ /Precise\.stringSub\s/g, 'Precise::string_sub' ],
            [ /Precise\.stringAbs\s/g, 'Precise::string_abs' ],
            [ /Precise\.stringNeg\s/g, 'Precise::string_neg' ],
            [ /Precise\.stringMod\s/g, 'Precise::string_mod' ],
            [ /Precise\.stringEquals\s/g, 'Precise::string_equals' ],
            [ /Precise\.stringEq\s/g, 'Precise::string_eq' ],
            [ /Precise\.stringMin\s/g, 'Precise::string_min' ],
            [ /Precise\.stringMax\s/g, 'Precise::string_max' ],
            [ /Precise\.stringGt\s/g, 'Precise::string_gt' ],
            [ /Precise\.stringGe\s/g, 'Precise::string_ge' ],
            [ /Precise\.stringLt\s/g, 'Precise::string_lt' ],
            [ /Precise\.stringLe\s/g, 'Precise::string_le' ],
            [ /Precise\.stringOr\s/g, 'Precise::string_or' ],
            [ /(\w+)\.padEnd\s*\(([^,]+),\s*([^)]+)\)/g, 'str_pad($1, $2, $3, STR_PAD_RIGHT)' ],
            [ /(\w+)\.padStart\s*\(([^,]+),\s*([^)]+)\)/g, 'str_pad($1, $2, $3, STR_PAD_LEFT)' ],

            [ /([a-zA-Z0-9_]+) in this(:?[^.])/g, 'property_exists($this, $1)$2' ],
            [ /\(this,/g, '($this,' ],
            [ /this\./g, '$this->' ],
            [ / this;/g, ' $this;' ],
            [ /([^'])this_\./g, '$1$this_->' ],
            [ /([^'])\{\}/g, '$1array()' ],
            [ /([^'])\[\s*\](?!')/g, '$1array()' ],

        // add {}-array syntax conversions up to 20 levels deep on the same line
        ].concat ([ ... Array (20) ].map (x => [ /\{([^\n\}]+)\}/g, 'array($1)' ] )).concat ([
            [ /\[\s*([^\]]+)\s\]\s=/g, 'list($1) =' ],
            [ /(^|[^a-zA-Z0-9_])(?:let|const|var)\s\[\s*([^\]]+)\s\]/g, '$1list($2)' ],
            [ /(^|[^a-zA-Z0-9_])(?:let|const|var)\s\{\s*([^\}]+)\s\}/g, '$1array_values(list($2))' ],
            [ /(^|[^a-zA-Z0-9_])(?:let|const|var)\s/g, '$1' ],
            // every `Object.keys (x).length` must become `count($x)`, see the python note above
            [ /Object\.keys\s*\((.*)\)\.length/g, 'count($1)' ],
            [ /Object\.keys\s*\((.*)\)/g, 'is_array($1) ? array_keys($1) : array()' ],
            [ /Object\.values\s*\((.*)\)/g, 'is_array($1) ? array_values($1) : array()' ],
            [ /([^\s]+\s*\(\))\.toString \(\)/g, '(string) $1' ],
            [ /([^\s]+)\.toString \(\)/g, '(string) $1' ],
            [ /throw new Error \((.*)\)/g, 'throw new \\Exception($1)' ],
            [ /throw new ([\S]+) \((.*)\)/g, 'throw new $1($2)' ],
            [ /throw ([\S]+)\;/g, 'throw $$$1;' ],
            [ '([^a-z]+) (' + Object.keys (errors).join ('|') + ')([^\\s])', "$1 '\\\\ccxt\\\\$2'$3" ],
            [ /\}\s+catch \(([\S]+)\) {/g, '} catch (Exception $$$1) {' ],
            [ /for\s+\(([a-zA-Z0-9_]+)\s*=\s*([^\;\s]+\s*)\;[^\<\>\=]+(\<=|\>=|<|>)\s*(.*)\.length\s*\;([^\)]+)\)\s*{/g, 'for ($1 = $2; $1 $3 count($4);$5) {' ],
            [ /for\s+\(([a-zA-Z0-9_]+)\s*=\s*([^\;\s]+\s*)\;[^\<\>\=]+(\<=|\>=|<|>)\s*(.*)\s*\;([^\)]+)\)\s*{/g, 'for ($1 = $2; $1 $3 $4;$5) {' ],
            [ /([^\s]+)\.length\;/g, 'count($1);' ],
            [ /\.push\s*\(([\s\S]+?)\)\;/g, '[] = $1;' ],
            [ /\sawait\s+([^;]+);/g, ' Async\\await($1);' ],
            [ /([\S])\: /g, '$1 => ' ],
            [/\$this->ws\./g, '$this->ws->'], // ws method fix


        // add {}-array syntax conversions up to 20 levels deep
        ]).concat ([ ... Array (20) ].map (x => [ /\{([^\{]+?)\}([^\s])/g, 'array($1)$2' ])).concat ([

            [ /\[\s*([^\]]+?)\s*\]\.join\s*\(\s*([^\)]+?)\s*\)/g, "implode($2, array($1))" ],

        // add []-array syntax conversions up to 20 levels deep. The inner alternation
        // also allows a single level of nested brackets inside the literal so that
        // string-index accesses survive, e.g. [ $currency['code'] ] -> array( $currency['code'] ).
        ]).concat ([ ... Array (20) ].map (x => [ /\[(\s(?:[^\[\]]|\[[^\[\]]*\])+?\s)\]/g, 'array($1)' ])).concat ([

            [ /(\b)String(\b)/g, "$1'strval'$2"],
            [ /JSON\.stringify\s*\(/g, 'json_encode(' ],
            [ /JSON\.stringify/g, 'json_encode' ],
            [ /JSON\.parse\s+\(([^\)]+)\)/g, 'json_decode($1, $$as_associative_array = true)' ],
            // [ /\'([^\']+)\'\.sprintf\s*\(([^\)]+)\)/g, "sprintf ('$1', $2)" ],
            [ /([^\s]+)\.toFixed\s*\(([0-9]+)\)/g, "sprintf('%.$2f', $1)" ],
            [ /([^\s]+)\.toFixed\s*\(([^\)]+)\)/g, "sprintf('%.' . $2 . 'f', $1)" ],
            [ /parseFloat\s/g, 'floatval'],
            [ /parseInt\s/g, 'intval'],
            [ / \+ (?!\d)/g, ' . ' ],
            [ / \+\= (?!\d)/g, ' .= ' ],
            [ /([^\s\(!]+(?:\s*\(.+\))?)\.toUpperCase\s*\(\)/g, 'strtoupper($1)' ],
            [ /([^\s\(!]+(?:\s*\(.+\))?)\.toLowerCase\s*\(\)/g, 'strtolower($1)' ],
            [ /([^\s\(!]+(?:\s*\(.+\))?)\.trim\s*\(\)/g, 'trim($1)' ],
            [ /([^\s\(!]+(?:\s*\(.+\))?)\.replaceAll\s*\(([^)]+)\)/g, 'str_replace($2, $1)' ],
            [ /([^\s\(!]+(?:\s*\(.+\))?)\.replace\s*\(([^)]+)\)/g, 'str_replace($2, $1)' ],
            [ /this\[([^\]+]+)\]/g, '$$this->$$$1' ],
            [ /([^\s\(!]+).slice \(([^\)\:,]+)\)/g, 'mb_substr($1, $2)' ],
            [ /([^\s\(!]+).slice \(([^\,\)]+)\,\s*([^\)]+)\)/g, 'mb_substr($1, $2, $3 - $2)' ],
            [ /([^\s\(!]+).split \(('[^']*'|[^\,]+?)\)/g, 'explode($2, $1)' ],
            [ /([^\s\(!]+).startsWith \(('[^']*'|[^\,]+?)\)/g, 'str_starts_with($1, $2)' ],
            [ /([^\s\(!]+).endsWith \(('[^']*'|[^\,]+?)\)/g, 'str_ends_with($1, $2)' ],
            [ /([^\s\(!]+)\.length/g, 'strlen($1)' ],
            [ /Math\.floor\s*\(([^\)]+)\)/g, '(int) floor($1)' ],
            [ /Math\.abs\s*\(([^\)]+)\)/g, 'abs($1)' ],
            [ /Math\.round\s*\(([^\)]+)\)/g, '(int) round($1)' ],
            [ /Math\.ceil\s*\(([^\)]+)\)/g, '(int) ceil($1)' ],
            [ /Math\.pow\s*\(([^\)]+)\)/g, 'pow($1)' ],
            [ /Math\.log/g, 'log' ],
            [ /([^\(\s]+)\s+%\s+([^\s\,\;\)]+)/g, 'fmod($1, $2)' ],
            [ /\(([^\s\(!]+)\.indexOf\s*\(([^\)]+)\)\s*\>\=\s*0\)/g, '(mb_strpos($1, $2) !== false)' ],
            [ /([^\s\(!]+)\.indexOf\s*\(([^\)]+)\)\s*\>\=\s*0/g, 'mb_strpos($1, $2) !== false' ],
            [ /([^\s\(!]+)\.indexOf\s*\(([^\)]+)\)\s*\<\s*0/g, 'mb_strpos($1, $2) === false' ],
            [ /([^\s\(!]+)\.indexOf\s*\(([^\)]+)\)/g, 'mb_strpos($1, $2)' ],
            // the `?? ''` on the key preserves the pre-php-8.5 implicit null-to-'' offset
            // coercion - unified code checks `key in obj` with nullable keys (silent in js),
            // and php 8.5 deprecates a literal null key in array_key_exists
            // [^\)\n] - never cross a line: legit (x in y) expressions are single-line, and a
            // paren inside a preceding comment must not arm this rule across the boundary
            [ /\(([^\s\(]+)\sin\s([^\)\n]+)\)/g, '(is_array($2) && array_key_exists($1 ?? \'\', $2))' ],
            [ /([^\s]+)\.join\s*\(\s*([^\)]+?)\s*\)/g, 'implode($2, $1)' ],
            [ 'new ccxt\\.', 'new \\ccxt\\' ], // a special case for test_exchange_datetime_functions.php (and for other files, maybe)
            [ /Math\.(max|min)\s*\(/g, '$1(' ],
            [ /console\.log/g, 'var_dump'],
            [ /process\.exit/g, 'exit'],
            [ /super\./g, 'parent::'],
            // PSR-12 / no_spaces_after_function_name: drop the space before "(" in
            // constructor calls, e.g. new ArrayCache ($limit) -> new ArrayCache($limit).
            // Placed after the "throw new ..." handlers above so it does not stop them
            // from matching; the class name may be namespaced (e.g. new \ccxt\BadRequest()).
            [ /new ([\\A-Za-z_][\\A-Za-z0-9_]*) \(/g, 'new $1(' ],
            [ /\sdelete\s([^\n]+)\;/g, ' unset($1);' ],
            [ /\~([\]\[\|@\.\s+\:\/#()\-a-zA-Z0-9_-]+?)\~/g, '{$1}' ], // resolve the "arrays vs url params" conflict (both are in {}-brackets)
            [ /(\s+ \* @(param|return) {[^}]*)array\(\)([^}]*}.*)/g, '$1[]$3' ], // docstring type conversion
            [ /(\s+ \* @(param|return) {[^}]*)object([^}]*}.*)/g, '$1array$3' ], // docstring type conversion
            // a method call directly on a $this property, e.g. this.orders.append (x): since
            // "orders" is not a tracked local variable, variablePropertiesRegexes never turns
            // the trailing ".append" into "->append", so do it here. "$this->" already exists
            // (this. was rewritten above) and this runs after the specific .slice/.split/...
            // conversions, so it only catches leftover property method calls. Transpiled
            // concatenation always uses " . " with spaces, so the spaceless "." here is always
            // member access, never a concat. Also drops the space before "(".
            [ /(\$this->[A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\s*\(/g, '$1->$2(' ],
        ])
    }

    getTypescriptRemovalRegexes() {
        return [
            [ /(?<![a-zA-Z0-9_]\s)(?<![a-zA-Z0-9_])\((\w+)\sas\s\w+\)/g, '$1'], // remove parens around a cast like "(x as any)" -> "x"; but NOT when it's a call arg, in either the spaced "foo (x as string)" or unspaced "foo(x as string)" form (the latter is produced by trimmedUnCamelCase collapsing base-method calls, e.g. capitalize(side as string)) — both keep their parens and let the next rule drop just the " as T"
            [ /\sas (\w+<[^<>]*(?:<[^<>]*>[^<>]*)*>|(?:Dictionary<)?(?:[A-Z]\w*|(?:any|number|string|boolean|bigint|unknown|object|never|void|symbol)\b)(?:\[])?>?)/g, ''], // remove any "as any" or "as number" or "as trade[]" or a generic cast such as "as Endpoint<Dict | List>" (the generic arm must run first, otherwise "as Foo" matches and strands "<T>")
            [ /(^|[^a-zA-Z0-9_])((?:let|const)\s+\w+):[^=\n]+(\s+=.*$)/gm, '$1$2$3'], // remove variable type
        ]
    }

    getTypescripSignaturetRemovalRegexes() {
        // currently they can't be mixin with the ones above
        return [
            [ /(\s*(?:async\s)?\w+\s\([^)]+\)):[^{]+({)/, "$1 $2" ], // remove return type
            // remove param types
            // Currently supported: single name (object, number, mytype, etc)
            // optional params (string | number)
            // [ /:\s\w+(\s*\|\s*\w+)?(?=\s|,|\))/g, ""], // remove parameters type
            // array types: string[] or (string|number)[]
            // [ /:\s\(?\w+(\s*\|\s*\w+)?\)?\[]/g, ""], // remove parameters type
        ]
    }

    getBaseClass () {
        return new Exchange ()
    }

    getBaseMethods () {
        const baseExchange: any = this.getBaseClass ()
        let object = baseExchange
        let properties: any[] = []
        while (object !== Object.prototype) {
            properties = properties.concat (Object.getOwnPropertyNames (object))
            object = Object.getPrototypeOf (object)
        }
        return properties.filter (x => typeof baseExchange[x] === 'function')
    }

    getPythonBaseMethods () {
        return this.getBaseMethods ()
    }

    getPHPBaseMethods () {
        return this.getBaseMethods ()
    }

    //-------------------------------------------------------------------------
    // the following common headers are used for transpiled tests

    getJsPreamble () {
        return [
            "// ----------------------------------------------------------------------------",
            "",
            "// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:",
            "// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code",
            "// EDIT THE CORRESPONDENT .ts FILE INSTEAD",
            "",
        ].join ("\n")
    }

    getPythonPreamble (level = 3) {
        return [
            "import os",
            "import sys",
            "",
            `root = ${'os.path.dirname('.repeat(level)}os.path.abspath(__file__)${')'.repeat(level)}`,
            "sys.path.append(root)",
            "",
            "# ----------------------------------------------------------------------------",
            "",
            "# PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:",
            "# https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code",
            "",
            "# ----------------------------------------------------------------------------",
            "",
        ].join ("\n")
    }

    getPHPPreamble (include = true, level = 2, isWs = false) {
        return [
            "<?php",
            (isWs ? "namespace ccxt\\pro;" : "namespace ccxt;"),
            include ? `include_once (__DIR__.'/${'../'.repeat(level)}ccxt.php');` : "",
            "// ----------------------------------------------------------------------------",
            "",
            "// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:",
            "// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code",
            "",
            "// -----------------------------------------------------------------------------",
            "",
        ].join ("\n")
    }

    getPythonGenerated() {
        return [
            "# ----------------------------------------------------------------------------",
            "# PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:",
            "# https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code",
            "# -----------------------------------------------------------------------------",
            "",
        ].join ("\n");
    }

    // ------------------------------------------------------------------------
    // a helper to apply an array of regexes and substitutions to text
    // accepts an array like [ [ regex, substitution ], ... ]

    regexAll (text: string, array: any[]) {
        for (const i in array) {
            let regex = array[i][0]
            let replaceStringOrCallback = array[i][1]
            const flags = (typeof regex === 'string') ? 'g' : undefined
            regex = new RegExp (regex, flags)
            if (typeof array[i][1] !== 'function') {
                text = text.replace (regex, replaceStringOrCallback)
            } else {
                text = text.replace (regex, function (matched: any) {
                    return replaceStringOrCallback (matched)
                })
            }
        }
        return text
    }

    // ========================================================================
    // one-time helpers

    createPythonClassDeclaration (className: string, baseClass: string) {
        const mixin = (className === 'testMainClass') ? '' : ', ImplicitAPI'
        // prediction-market exchanges extend PredictionExchange (itself extends Exchange)
        if (this.isPrediction && baseClass === 'Exchange') {
            baseClass = 'PredictionExchange'
        }
        return 'class ' + className + '(' + baseClass + mixin + '):'
    }

    createPythonHeader () {
        return [
            pythonCodingUtf8,
            "",
            "# PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:",
            "# https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code",
            "",
        ]
    }

    createPythonClassHeader (imports: any[], bodyAsString: string) {
        const header = this.createPythonHeader ()
        return header.concat (imports);
    }

    createPythonClassImports (baseClass: string, className: string, async = false) {
        const baseClasses = {
            'Exchange': 'base.exchange',
            'PredictionExchange': 'base.prediction_exchange',
        }
        // prediction-market exchanges extend PredictionExchange (itself extends Exchange)
        if (this.isPrediction && baseClass === 'Exchange') {
            baseClass = 'PredictionExchange'
        }
        const asyncString = (async ? '.async_support' : '')

        const imports = [
            (baseClass.indexOf ('ccxt.') === 0) ?
                ('import ccxt' + asyncString + ' as ccxt') :
                ('from ccxt' + asyncString + '.' + safeString (baseClasses, baseClass, baseClass) + ' import ' + baseClass),
        ]
        if (className !== 'testMainClass') {
            const abstractModule = this.isPrediction ? 'ccxt.abstract.prediction.' : 'ccxt.abstract.'
            imports.push ('from ' + abstractModule + className + ' import ImplicitAPI')
        }
        return imports
    }

    createPythonClass (className: string, baseClass: string, body: any, methods: any[], async = false, alreadySnakeCased = false) {

        let bodyAsString = Array.isArray (body) ? body.join ("\n") : body

        const {
            imports,
            asyncioImports,
            libraries,
            errorImports,
            precisionImports
        } = this.createPythonImports(baseClass, bodyAsString, className, async)

        let header = this.createPythonClassHeader (imports, bodyAsString)

        header = header.concat (asyncioImports, libraries, errorImports, precisionImports)

        if (!alreadySnakeCased) {
            // transpile camelCase base method names to underscore base method names
            const baseMethods = this.getPythonBaseMethods ()
            methods = methods.concat (baseMethods)
            // the rename can only fire where the body literally contains `.<method>` followed by
            // a non-identifier char, so index the dotted names once and skip the methods that
            // cannot possibly occur — that avoids building and running ~1.5k regexes per class.
            // names that are not plain identifiers (Object.prototype stringifications that reach
            // getBaseMethods) are interpolated as regex source, so they are never skipped, and
            // every dotted name a replacement introduces is added back to the index.
            const dottedNames = new Set<string> ()
            for (const dotted of bodyAsString.matchAll (/\.([A-Za-z0-9_]+)/g)) {
                dottedNames.add (dotted[1])
            }
            for (let method of methods) {
                if (/^[A-Za-z0-9_]+$/.test (method) && !dottedNames.has (method)) {
                    continue
                }
                const regex = new RegExp ('(self|super\\([^)]+\\))\\.(' + method + ')([^a-zA-Z0-9_])', 'g')
                bodyAsString = bodyAsString.replace (regex, (match: any, p1: string, p2: string, p3: string) => {
                    const renamed = unCamelCase (p2)
                    dottedNames.add (renamed)
                    return p1 + '.' + renamed + p3
                })
            }
        }

        header.push ("\n\n" + this.createPythonClassDeclaration (className, baseClass))

        const footer = [
            '', // footer (last empty line)
        ]

        const result = header.join ("\n") + "\n" + bodyAsString + "\n" + footer.join ('\n')
        return result
    }

    createPythonImports (baseClass: string, bodyAsString: string, className: string, async = false) {

        const pythonStandardLibraries: dict = {
            'hashlib': 'hashlib',
            'math': 'math',
            'json.loads': 'json',
            'json.dumps': 'json',
            'sys.': 'sys',
        }

        const imports = this.createPythonClassImports (baseClass, className, async)

        const libraries: string[] = []

        for (let library in pythonStandardLibraries) {
            const regex = new RegExp ("[^\\'\\\"a-zA-Z]" + library + "[^\\'\\\"a-zA-Z]")
            if (bodyAsString.match (regex)){
                const importStatement = 'import ' + pythonStandardLibraries[library];
                if (!libraries.includes(importStatement)) {
                    libraries.push (importStatement)
                }
            }
        }

        if (bodyAsString.match (/numbers\.(Real|Integral)/)) {
            libraries.push ('import numbers')
        }
        // WS infrastructure imports (ArrayCache, order-book sides) needed when watch*
        // methods live in the (async) exchange file — prediction exchanges merge REST+WS.
        // regular pro files get these imports from transpileWS's createPythonClassHeader,
        // so emitting them here too would duplicate the import line
        const wsAsyncString = (async ? '.async_support' : '')
        const wsCacheClasses = this.isPrediction ? bodyAsString.match (/\bArrayCache(?:[A-Z][A-Za-z]+)?\b/g) : undefined
        if (wsCacheClasses) {
            const uniqueCacheClasses = unique (wsCacheClasses).sort ()
            libraries.push ('from ccxt' + wsAsyncString + '.base.ws.cache import ' + uniqueCacheClasses.join (', '))
        }
        const wsOrderBookSides = this.isPrediction ? bodyAsString.match (/\s(Asks|Bids|CountedAsks|CountedBids|IndexedAsks|IndexedBids)\(/g) : undefined
        if (wsOrderBookSides) {
            const uniqueSides = unique (wsOrderBookSides.map (m => m.trim ().replace ('(', ''))).sort ()
            libraries.push ('from ccxt' + wsAsyncString + '.base.ws.order_book_side import ' + uniqueSides.join (', '))
        }
        const matchObject = {
            'Account': /-> (?:[Ll]ist\[)?Account/,
            'Any': /(?:->|:) (?:[Ll]ist\[)?Any/,
            'ADL': /-> ADL:/,
            'BalanceAccount': /-> BalanceAccount:/,
            'Balances': /-> Balances:/,
            'BorrowInterest': /-> BorrowInterest:/,
            'Bool': /(: (?:[Ll]ist\[)?Bool =)|(-> Bool:)/,
            'Conversion': /-> Conversion:/,
            'CrossBorrowRate': /-> CrossBorrowRate:/,
            'CrossBorrowRates': /-> CrossBorrowRates:/,
            'Currencies': /-> Currencies:/,
            'Currency': /(-> Currency:|: Currency)/,
            'CurrencyInterface': /(?:->|:) (?:[Ll]ist\[)?CurrencyInterface\b/,
            'DepositAddress': /-> (?:[Ll]ist\[)?DepositAddress\b(?!es)/,
            'DepositAddresses': /-> (?:[Ll]ist\[)?DepositAddresses\b/,
            'FundingHistory': /\[FundingHistory/,
            'Greeks': /-> Greeks:/,
            'AllGreeks': /-> AllGreeks:/,
            'IndexType': /: IndexType/,
            'NullableIndexType': /: NullableIndexType/,
            'Int': /(: (?:[Ll]ist\[)?Int\b)|(-> Int:)/,
            'IsolatedBorrowRate': /-> IsolatedBorrowRate:/,
            'IsolatedBorrowRates': /-> IsolatedBorrowRates:/,
            'LastPrice': /-> LastPrice:/,
            'LastPrices': /-> LastPrices:/,
            'LedgerEntry': /-> (?:[Ll]ist\[)?LedgerEntry\b/,
            'Leverage': /-> Leverage:/,
            'Leverages': /-> Leverages:/,
            'LeverageTier': /-> (?:[Ll]ist\[)?LeverageTier/,
            'LeverageTiers': /-> LeverageTiers:/,
            'Liquidation': /-> (?:[Ll]ist\[)?Liquidation/,
            'LongShortRatio': /-> (?:[Ll]ist\[)?LongShortRatio/,
            'MarginMode': /-> MarginMode:/,
            'MarginModes': /-> MarginModes:/,
            'MarginModification': /-> (?:[Ll]ist\[)?MarginModification\b/,
            'MarginLoan': /-> MarginLoan:/,
            'Market': /(-> (?:[Ll]ist\[)?Market\b|: Market)/,
            // 'MarketInterface': /-> MarketInterface:/,
            'MarketMarginModes': /-> MarketMarginModes:/,
            'MarketType': /: MarketType/,
            'Num': /(: (?:[Ll]ist\[)?Num\b)|(-> Num:)/,
            'Option': /-> Option:/,
            'OptionChain': /-> OptionChain:/,
            'Order': /-> (?:[Ll]ist\[)?Order\]?:/,
            'OrderBook': /-> OrderBook:/,
            'OrderBookL3': /-> OrderBookL3:/,
            'OrderRequest': /: (?:[Ll]ist\[)?OrderRequest/,
            'CancellationRequest': /: (?:[Ll]ist\[)?CancellationRequest/,
            'OrderSide': /: OrderSide/,
            'OrderType': /: OrderType/,
            'Position': /-> (?:[Ll]ist\[)?Position/,
            'PositionModeInfo': /-> PositionModeInfo:/,
            'Status': /-> Status:/,
            'Str': /(: (?:[Ll]ist\[)?Str\b)|(-> Str:)/,
            'Strings': /: (?:[Ll]ist\[)?Strings =/,
            'SubType': /: SubType/,
            'Ticker': /-> Ticker:/,
            'Tickers': /-> Tickers:/,
            'FundingRate': /-> FundingRate:/,
            'OpenInterest': /-> (?:[Ll]ist\[)?OpenInterest\b/,
            'FundingRates': /-> FundingRates:/,
            'OrderBooks': /-> OrderBooks:/,
            'OpenInterests': /-> OpenInterests:/,
            'Trade': /-> (?:[Ll]ist\[)?Trade/,
            'TradingFeeInterface': /-> TradingFeeInterface:/,
            'TradingFees': /-> TradingFees:/,
            'DepositWithdrawFee': /-> DepositWithdrawFee:/,
            'DepositWithdrawFees': /-> DepositWithdrawFees:/,
            'Transaction': /-> (?:[Ll]ist\[)?Transaction/,
            'FundingRateHistory': /-> (?:[Ll]ist\[)?FundingRateHistory/,
            'MarketInterface': /(-> (?:[Ll]ist\[)?MarketInterface|: MarketInterface\b)/,
            'TransferEntry': /-> (?:[Ll]ist\[)?TransferEntry\b/,
            'PredictionEvent': /-> (?:[Ll]ist\[)?PredictionEvent/,
            'PredictionOutcome': /: (?:[Ll]ist\[)?PredictionOutcome/,
            'fetchEventsParams': /: (?:[Ll]ist\[)?fetchEventsParams\b/,
            'PredictionTicker': /-> (?:[Ll]ist\[)?PredictionTicker\b/,
            'PredictionTickers': /-> (?:[Ll]ist\[)?PredictionTickers\b/,
            'PredictionOrder': /-> (?:[Ll]ist\[)?PredictionOrder\b/,
            'PredictionOrderBook': /-> (?:[Ll]ist\[)?PredictionOrderBook\b/,
            'PredictionTrade': /-> (?:[Ll]ist\[)?PredictionTrade\b/,
            'PredictionPosition': /-> (?:[Ll]ist\[)?PredictionPosition\b/,
            'PredictionOpenInterest': /-> (?:[Ll]ist\[)?PredictionOpenInterest\b/,
            'PredictionTradingFee': /-> (?:[Ll]ist\[)?PredictionTradingFee\b/,
            'PredictionSettlement': /-> (?:[Ll]ist\[)?PredictionSettlement\b/,
            'PredictionOrderRequest': /: (?:[Ll]ist\[)?PredictionOrderRequest\b/,
        }
        const matches: string[] = []
        let match
        for (const [ object, regex ] of Object.entries (matchObject)) {
            if (bodyAsString.match (regex)) {
                matches.push (object)
            }
        }
        if (matches.length) {
            libraries.push ('from ccxt.base.types import ' + matches.join (', '))
        }
        if (bodyAsString.match (/: Client/)) {
            libraries.push ('from ccxt.async_support.base.ws.client import Client')
        }
        // list[] / X | None are builtins on the Python 3.10 floor; do not import typing

        const errorImports: string[] = []

        for (let error in errors) {
            const regex = new RegExp ("[^\\'\"]" + error + "[^\\'\"]")
            if (bodyAsString.match (regex)) {
                errorImports.push ('from ccxt.base.errors import ' + error)
            }
        }

        const precisionImports: string[] = []

        for (let constant in precisionConstants) {
            if (bodyAsString.indexOf (constant) >= 0) {
                precisionImports.push ('from ccxt.base.decimal_to_precision import ' + constant)
            }
        }
        if (bodyAsString.match (/[\s(]Precise/)) {
            precisionImports.push ('from ccxt.base.precise import Precise')
        }
        const asyncioImports: string[] = []
        if (bodyAsString.match (/asyncio/)) {
            asyncioImports.push ('import asyncio')
        }

        return {
            imports,
            asyncioImports,
            libraries,
            errorImports,
            precisionImports
        }
    }

    // ========================================================================
    // exchange capabilities ordering

    sortExchangeCapabilities (code: string) {
        const lineBreak = '\n';
        const capabilitiesObjectRegex = /(?<='has': {[\n])([^|})]*)(?=\n(\s+}))/;
        const found = capabilitiesObjectRegex.exec (code);
        if (found === null) {
            return false // capabilities not found
        }
        let capabilities = found[0].split (lineBreak);
        const sortingOrder: dict = {
            'CORS': 'undefined,',
            'spot': 'true,',
            'margin': 'undefined,',
            'swap': 'undefined,',
            'future': 'undefined,',
            'option': 'undefined,',
            // then everything else
        }
        const features: dict = {}
        let indentation = '                ' // 16 spaces
        for (let i = 0; i < capabilities.length; i++) {
            const capability = capabilities[i]
            const match = capability.match (/(\s+)\'(.+)\': (.+)$/)
            if (match) {
                indentation = match[1]
                const feature = match[2]
                const value = match[3]
                features[feature] = value
            }
        }
        this.autoSetExchangeHas (code, features);
        let keys = Object.keys (features)
        keys.sort ((a, b) => a.localeCompare (b))
        const allKeys = Object.keys (sortingOrder).concat (keys)
        for (let i = 0; i < allKeys.length; i++) {
            const key = allKeys[i]
            sortingOrder[key] = (key in features) ? features[key] : sortingOrder[key]
        }
        const result = Object.entries (sortingOrder).map (([ key, value ]) => indentation + "'" + key + "': " + value).join (lineBreak)
        if (result === found[0]) {
            return false
        }
        return code.replace (capabilitiesObjectRegex, result)
    }

    autoSetExchangeHas (code: string, features: dict) {
        // check unified methods and autofill the .has tree
        const baseExchange = this.getBaseClass ()
        const defaultDescribe = baseExchange.describe ();
        const defaultHas = defaultDescribe.has;
        const exclusions = [ 'privateAPI', 'publicAPI', 'spot', 'swap', 'future', 'option', 'margin', 'sandbox', 'CORS', 'WS' ];
        const derivedMethods = [
            // ohlcv-related
            'fetchMarkOHLCV',
            'fetchPremiumOHLCV',
            'fetchPremiumIndexOHLCV',
            'fetchIndexOHLCV',
            // order-related
            'createTrailingAmountOrder',
            'createTrailingAmountOrderWs',
            'createTrailingPercentOrder',
            'createTrailingPercentOrderWs',
            'createMarketOrderWithCost',
            'createMarketOrderWithCostWs',
            'createLimitOrder',
            'createMarketOrder',
            'createLimitBuyOrder',
            'createMarketBuyOrder',
            'createMarketBuyOrderWithCost',
            'createMarketBuyOrderWithCostWs',
            'createMarketSellOrder',
            'createLimitSellOrder',
            'createMarketSellOrderWithCost',
            'createMarketSellOrderWithCostWs',
            'createTriggerOrder',
            'createTriggerOrderWs',
            'createStopLossOrder',
            'createStopLossOrderWs',
            'createTakeProfitOrder',
            'createTakeProfitOrderWs',
            'createOrderWithTakeProfitAndStopLoss',
            'createOrderWithTakeProfitAndStopLossWs',
            'createPostOnlyOrder',
            'createPostOnlyOrderWs',
            'createReduceOnlyOrder',
            'createReduceOnlyOrderWs',
            'createStopOrder',
            'createStopOrderWs',
            'createStopLimitOrder',
            'createStopLimitOrderWs',
            'createStopMarketOrder',
            'createStopMarketOrderWs',
        ];
        for (const methodName of Object.keys (defaultHas)) {
            // if code contains unified method definition, then it should be true
            if (code.includes ('\n    async ' + methodName + ' (')) {
                if (!(methodName in features) || (!features[methodName].startsWith ('true,') && !features[methodName].startsWith ('\'emulated\','))) {
                    features[methodName] = 'true,';
                }
            }
        }
    }

    // ------------------------------------------------------------------------

    createPHPClassDeclaration (className: string, baseClass: string) {
        return 'class ' + className + ' extends ' + baseClass + ' {'
    }

    createPHPClassHeader (className: string, baseClass: string, bodyAsString: string, namespace: string) {
        // prediction exchanges live in ccxt\prediction / ccxt\prediction\async but their
        // implicit-api abstract classes live in ccxt\abstract\prediction / ccxt\async\abstract\prediction
        let abstractNamespace = namespace + "\\abstract";
        if (this.isPrediction) {
            abstractNamespace = (namespace.indexOf ('async') > -1) ? "ccxt\\async\\abstract\\prediction" : "ccxt\\abstract\\prediction";
        }
        return [
            "<?php",
            "",
            "namespace " + namespace + ";",
            "",
            "// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:",
            "// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code",
            "",
            "use Exception; // a common import",
            "use " + abstractNamespace + "\\" + className + " as " + baseClass + ';',
        ]
    }

    createPHPClass (className: string, baseClass: string, body: any, methods: any[], async = false, alreadySnakeCased = false) {

        let bodyAsString = Array.isArray (body) ? body.join ("\n") : body

        let namespace = async ? 'ccxt\\async' : 'ccxt'
        if (this.isPrediction) {
            // prediction-market exchanges are async-only and flattened in PHP:
            // the async (ReactPHP) class lives in namespace ccxt\prediction
            namespace = 'ccxt\\prediction'
        }
        let header = this.createPHPClassHeader (className, baseClass, bodyAsString, namespace)

        const errorImports: string[] = []

        // classes outside of the root ccxt namespace (ccxt\async, ccxt\prediction, ...)
        // cannot resolve the error classes or Precise without explicit imports
        const needsRootImports = async || this.isPrediction

        if (needsRootImports) {
            for (let error in errors) {
                const regex = new RegExp ("[^'\"]" + error + "[^'\"]")
                if (bodyAsString.match (regex)) {
                    errorImports.push ('use ccxt\\' + error + ';')
                }
            }
        }

        const precisionImports: string[] = []
        const constImports: string[] = []
        const libraryImports: string[] = []

        if (needsRootImports) {
            if (bodyAsString.match (/[\s(]Precise/)) {
                precisionImports.push ('use ccxt\\Precise;')
            }
            // decimal_to_precision constants live in the root ccxt namespace; classes outside
            // it (ccxt\prediction, ...) need explicit `use const` imports to resolve them
            const numberConstants = [ 'ROUND_UP', 'ROUND_DOWN', 'ROUND', 'TRUNCATE', 'DECIMAL_PLACES', 'SIGNIFICANT_DIGITS', 'TICK_SIZE', 'NO_PADDING', 'PAD_WITH_ZERO' ]
            for (let i = 0; i < numberConstants.length; i++) {
                const numberConstant = numberConstants[i]
                const regex = new RegExp ("[^'\"\\w]" + numberConstant + "[^'\"\\w]")
                if (bodyAsString.match (regex)) {
                    constImports.push ('use const ccxt\\' + numberConstant + ';')
                }
            }
        }

        if (async) {
            if (bodyAsString.match (/Async\\(?:await|async)/)) {
                libraryImports.push ('use React\\Async;')
            }
            if (bodyAsString.match (/Promise\\all/)) {
                libraryImports.push ('use React\\Promise;')
            }
            if (bodyAsString.match (/: PromiseInterface/)) {
                libraryImports.push ('use React\\Promise\\PromiseInterface;')
            }
        }

        // WS infrastructure classes live in the ccxt\pro namespace; exchanges that reference
        // them from another namespace (e.g. prediction REST+WS) need explicit use imports
        const proInfraClasses = [
            'ArrayCache', 'ArrayCacheBySymbolById', 'ArrayCacheByOutcomeById', 'ArrayCacheBySymbolBySide', 'ArrayCacheByTimestamp',
            'OrderBook', 'IndexedOrderBook', 'CountedOrderBook',
            'Asks', 'Bids', 'CountedAsks', 'CountedBids', 'IndexedAsks', 'IndexedBids',
        ]
        for (let i = 0; i < proInfraClasses.length; i++) {
            const infraClass = proInfraClasses[i]
            const regex = new RegExp ('\\b(?:new\\s+|instanceof\\s+)' + infraClass + '\\b')
            if (bodyAsString.match (regex)) {
                libraryImports.push ('use ccxt\\pro\\' + infraClass + ';')
            }
        }
        if (this.isPrediction && /\bClient\s+\$/.test (bodyAsString)) {
            libraryImports.push ('use ccxt\\pro\\Client;')
        }

        header = header.concat (errorImports).concat (precisionImports).concat (libraryImports)
        if (constImports.length) {
            // PSR-12 (enforced by the php-cs-fixer style gate): `use const` imports form their
            // own group placed after the class imports, separated by a blank line
            header = header.concat ([ '' ]).concat (constImports)
        }

        if (!alreadySnakeCased) {
            // transpile camelCase base method names to underscore base method names
            const baseMethods = this.getPHPBaseMethods ()
            methods = methods.concat (baseMethods)

            // same index-then-skip gate as createPythonClass: a rename can only fire where the
            // body literally contains `$this-><method>` / `parent::<method>`, so the methods that
            // occur in neither form are skipped instead of compiling and running two regexes each
            const thisNames = new Set<string> ()
            for (const named of bodyAsString.matchAll (/\$this->([A-Za-z0-9_]+)/g)) {
                thisNames.add (named[1])
            }
            const parentNames = new Set<string> ()
            for (const named of bodyAsString.matchAll (/parent::([A-Za-z0-9_]+)/g)) {
                parentNames.add (named[1])
            }

            for (let method of methods) {
                const plain = /^[A-Za-z0-9_]+$/.test (method)
                if (!plain || thisNames.has (method)) {
                    let regex = new RegExp ('\\$this->(' + method + ')\\s?(\\(|[^a-zA-Z0-9_])', 'g')
                    bodyAsString = bodyAsString.replace (regex,
                        (match: any, p1: string, p2: string) => {
                            const renamed = unCamelCase (p1)
                            thisNames.add (renamed)
                            return ((p2 === '(') ?
                                ('$this->' + renamed + p2) : // support direct php calls
                                ("array($this, '" + renamed + "')" + p2)) // as well as passing instance methods as callables
                        })
                }

                if (!plain || parentNames.has (method)) {
                    const regex = new RegExp ('parent::(' + method + ')\\s?(\\(|[^a-zA-Z0-9_])', 'g')
                    bodyAsString = bodyAsString.replace (regex,
                        (match: any, p1: string, p2: string) => {
                            const renamed = unCamelCase (p1)
                            parentNames.add (renamed)
                            return ((p2 === '(') ?
                                ('parent::' + renamed + p2) : // support direct php calls
                                ("array($this, '" + renamed + "')" + p2)) // as well as passing instance methods as callables
                        })
                }
            }
        }

        header.push ("\n" + this.createPHPClassDeclaration (className, baseClass))

        const footer = [
            "}\n",
        ]

        // strip any leading blank line(s) so there is no empty line right after the
        // class opening brace (PSR-12 no_blank_lines_after_class_opening)
        const result = header.join ("\n") + "\n" + bodyAsString.replace (/^\n+/, '') + "\n" + footer.join ('\n')
        return result
    }

    // ========================================================================

    transpileJavaScriptToPython3 ({ js, className, removeEmptyLines }: any) {

        // transpile JS → Python 3
        let python3Body = this.regexAll (js, this.getPythonRegexes ())

        if (removeEmptyLines) {
            python3Body = python3Body.replace (/$\s*$/gm, '')
        }

        // handle empty lines inside pydocs
        python3Body = python3Body.replace(/         \*/g, '')

        const strippedPython3BodyWithoutComments = python3Body.replace (/^[\s]+#.+$/gm, '')

        if (!strippedPython3BodyWithoutComments.match(/[^\s]/)) {
            python3Body += '\n        pass'
        }

        python3Body = python3Body.replace (/\'([абвгдеёжзийклмнопрстуфхцчшщъыьэюя服务端忙碌]+)\'/gm, "u'$1'")

        // special case for Python OrderedDicts
        let orderedDictRegex = /\.ordered\s+\(\{([^\}]+)\}\)/g
        let orderedDictMatches: RegExpExecArray | null | undefined = undefined
        while (orderedDictMatches = orderedDictRegex.exec (python3Body)) {
            let replaced = orderedDictMatches[1].replace (/^(\s+)([^\:]+)\:\s*([^\,]+)\,$/gm, '$1($2, $3),')
            python3Body = python3Body.replace (orderedDictRegex, '\.ordered([' + replaced + '])')
        }

        // snake case function names
        python3Body = python3Body.replace (/def (\w+)/g, (match, group1) => 'def ' + unCamelCase (group1))

        // special case for Python super
        if (className) {
            python3Body = python3Body.replace (/super\./g, 'super(' + className + ', self).')
        }

        return python3Body
    }

    // ------------------------------------------------------------------------

    transpilePython3ToPython2 (py: string) {

        // remove await from Python sync body (transpile Python async → Python sync)
        let python2Body = this.regexAll (py, this.getPython2Regexes ())

        return python2Body
    }

    // ------------------------------------------------------------------------

    transpileAsyncPHPToSyncPHP (php: string) {

        // remove yield from php body
        return this.regexAll (php, this.getPHPSyncRegexes ())
    }

    // ------------------------------------------------------------------------

    // splits a rendered PHP parameter list into its individual parameters, ignoring
    // commas nested inside defaults like `array(1, 2)` or `'a,b'`
    splitPHPParameterList (phpArgs: string) {
        const parts: string[] = []
        let depth = 0
        let quote = ''
        let current = ''
        for (let i = 0; i < phpArgs.length; i++) {
            const char = phpArgs[i]
            if (quote) {
                if ((char === quote) && (phpArgs[i - 1] !== '\\')) {
                    quote = ''
                }
            } else if ((char === "'") || (char === '"')) {
                quote = char
            } else if ((char === '(') || (char === '[')) {
                depth++
            } else if ((char === ')') || (char === ']')) {
                depth--
            } else if ((char === ',') && (depth === 0)) {
                parts.push (current)
                current = ''
                continue
            }
            current += char
        }
        if (current.trim ().length) {
            parts.push (current)
        }
        return parts
    }

    // turns a rendered PHP parameter list (`string $symbol, $params = array()`) into the
    // argument expressions used to forward it to another method (`$symbol, $params`),
    // preserving by-reference and variadic markers
    phpParameterForwardingList (phpArgs: string) {
        if (!phpArgs || !phpArgs.trim ().length) {
            return ''
        }
        return this.splitPHPParameterList (phpArgs).map ((part) => {
            const match = part.match (/(\.\.\.)?\s*&?\s*(\$\w+)/)
            if (!match) {
                throw new Error ('phpParameterForwardingList: could not parse PHP parameter "' + part + '"')
            }
            return (match[1] || '') + match[2]
        }).join (', ')
    }

    // Emitted PHP (CI regen), e.g. do_request / do_fetch2:
    //   -Async\await($this->fetch2(...)) / Async\await($this->fetch(...))
    //   +$this->do_fetch2(...) / $this->do_fetch(...)
    static phpInnerAsyncLayerMethods = [ 'fetch2', 'fetch' ]

    phpCollapseInnerAsyncLayers (phpBody: string) {
        for (const name of Transpiler.phpInnerAsyncLayerMethods) {
            const opener = 'Async\\await($this->' + name + '('
            let index = phpBody.indexOf (opener)
            while (index > -1) {
                // walk from the callee's "(" to its matching ")", then require the await's own ")"
                let depth = 0
                let cursor = index + opener.length - 1
                while (cursor < phpBody.length) {
                    const char = phpBody[cursor]
                    if (char === '(') {
                        depth++
                    } else if (char === ')') {
                        depth--
                        if (depth === 0) {
                            break
                        }
                    }
                    cursor++
                }
                if (depth !== 0 || phpBody[cursor + 1] !== ')') {
                    index = phpBody.indexOf (opener, index + 1)
                    continue
                }
                const args = phpBody.slice (index + opener.length, cursor)
                const replacement = '$this->do_' + name + '(' + args + ')'
                phpBody = phpBody.slice (0, index) + replacement + phpBody.slice (cursor + 2)
                index = phpBody.indexOf (opener, index + replacement.length)
            }
        }
        return phpBody
    }

    transpileJavaScriptToPHP ({ js, variables, arrayVariables }: any, async = false) {

        // match all local variables (let, const or var)
        let localVariablesRegex = /(?:^|[^a-zA-Z0-9_])(?:let|const|var)\s+(?:\[([^\]]+)\]|([a-zA-Z0-9_]+))/g // local variables

        let allVariables = (variables || []).map ((x:any) => x); // clone the array
        // process the variables created in destructuring assignments as well
        let localVariablesMatches
        while (localVariablesMatches = localVariablesRegex.exec (js)) {
            if (localVariablesMatches[1]) {
                // this is a destructuring assignment like
                // let [ a, b, c ] = 'a-b-c'.split ('-')
                // a skipped slot (`[ , x ]`) is empty and names no variable
                let matches = localVariablesMatches[1].split (',').map ((x: string) => x.trim ()).filter ((x: string) => x !== '')
                matches.forEach (x => allVariables.push (x.trim ())) // trim each variable name
            } else {
                // this is a single variable assignment
                allVariables.push (localVariablesMatches[2].trim ()) // add it to the list of local variables
            }
        }

        // match all variables instantiated in the catch()-block of a try-catch clause
        let catchClauseRegex = /catch \(([^)]+)\)/g
        let catchClauseMatches
        while (catchClauseMatches = catchClauseRegex.exec (js)) {
            allVariables.push (catchClauseMatches[1])
        }

        // match all variables instantiated as function parameters
        let functionParamRegex = /function\s*(\w+)\s*\(([^)]+)\)/g
        js = js.replace (functionParamRegex, (match: any, group1: any, group2: any) => 'function ' + unCamelCase (group1) + '(' + group2 + ')')
        let functionParamVariables
        while (functionParamVariables = functionParamRegex.exec (js)) {
            const match = functionParamVariables[2]
            const tokens = match.split (', ')
            allVariables = allVariables.concat (tokens)
        }

        allVariables = allVariables.map ((error:any) => this.regexAll (error, this.getCommonRegexes ()))

        // `.length` on a name declared as an array (`x: T[]` param or local) is count(), never strlen()
        const arrayNames = (arrayVariables || []).concat ([ ... js.matchAll (/(?:let|const|var)\s+(\w+)\s*:\s*[\w<>]+\[\]\s*=/g) ].map ((m: any) => m[1]))
        for (const name of arrayNames) {
            js = js.replace (new RegExp ('(?<![\\w$.])' + name + '\\.length\\b', 'g'), 'count(' + name + ')')
        }

        // append $ to all variables in the method (PHP syntax demands $ at the beginning of a variable name)
        // some exchange/base methods use a parameter named like a php language construct
        // (e.g. filterBySinceLimit (array, ...), coinsph). For those we must NOT prefix the
        // construct call form "array(" -> "$array(", otherwise array() literals inside the
        // method get corrupted; we still prefix the variable in every other position.
        const phpConstructNames = [ 'array', 'list', 'isset', 'empty', 'unset', 'print', 'eval', 'exit', 'die', 'echo' ]
        let phpVariablesRegexes = allVariables.map ((x:any) => {
            const noCallLookahead = (phpConstructNames.indexOf (x) !== -1) ? '(?!\\()' : ''
            return [ "(^|[^$$a-zA-Z0-9\\.\\>'\"_/])" + x + noCallLookahead + "([^a-zA-Z0-9'_/])", '$1$$' + x + '$2' ]
        })

        // support for php syntax for object-pointer dereference
        // convert all $variable.property to $variable->property
        let variablePropertiesRegexes = allVariables.map ((x:any) => [ "(^|[^a-zA-Z0-9\\.\\>'\"_])" + x + '\\.', '$1' + x + '->' ])

        // transpile JS → PHP
        const phpRegexes = this.getPHPRegexes ()
        // PSR-12 / no_spaces_after_function_name: drop the space before "(" in object
        // ("->") and static ("::") method calls, e.g. implicit api calls like
        // $this->publicGetFooBar (), local-variable calls like $client->resolve () and
        // dynamic calls like $this->$method (). It runs last because local-variable
        // calls only get their "->" from variablePropertiesRegexes above; control
        // structures never follow "->"/"::" so collapsing the space here is safe.
        const noSpaceBeforeCallParen = [ /(->|::)(\$?[A-Za-z_][A-Za-z0-9_]*) \(/g, '$1$2(' ]
        // same idea for dynamic constructor calls, e.g. new $broad[$broadKey] ($error);
        // the variable only gets its "$" from phpVariablesRegexes below, so handle it here.
        const noSpaceBeforeDynamicNewParen = [ /new (\$[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]*\])*) \(/g, 'new $1(' ]
        let phpBody = this.regexAll (js, phpRegexes)
        // string literals are data, the variable rules must never turn '&signature=' into '&$signature='
        const { masked: phpCode, literals } = this.maskPhpStringLiterals (phpBody)
        phpBody = this.unmaskPhpStringLiterals (this.regexAll (phpCode, phpVariablesRegexes.concat (variablePropertiesRegexes)), literals)
        phpBody = this.regexAll (phpBody, [ noSpaceBeforeCallParen, noSpaceBeforeDynamicNewParen ])
        // indent async php — awaiting bodies stay flat here on purpose: the caller
        // (transpileMethodsToAllLanguages) emits a thin public stub
        // `return Async\async(self::do_<name>(...))($args);` and re-homes this flat
        // body into `private function do_<name> (...)`. Async\async() stays on the
        // public edge, so the method still returns a PromiseInterface and Promise\all
        // still overlaps, but the `function () use (...)` closure and its extra
        // indentation level disappear from every awaiting method.
        if (async) {
            this.phpAsyncBodyWasFlattened = false
        }
        if (async && js.indexOf (' await ') > -1) {
            this.phpAsyncBodyWasFlattened = true
            // the flat body runs inside the public stub's fiber already, so sequential awaits
            // on the base HTTP chain call the sibling do_* directly instead of opening another one
            phpBody = this.phpCollapseInnerAsyncLayers (phpBody)
        }
        phpBody = phpBody.replaceAll(/parent::\$market/g, 'parent::market')
        return phpBody
    }

    // ------------------------------------------------------------------------

    findCommentStart (line: string) {
        // returns the index of the first comment marker sitting outside of any
        // string literal or minus one, quote state is tracked per line so that
        // protocol separators and protocol relative joins inside strings like
        // https:// or a bare '//' never register as comment starts
        let quote = ''
        for (let i = 0; i < line.length; i++) {
            const c = line[i]
            if (quote !== '') {
                if (c === '\\') {
                    i++
                } else if (c === quote) {
                    quote = ''
                }
            } else if (c === "'" || c === '"' || c === '`') {
                quote = c
            } else if (c === '/' && line[i + 1] === '/' && line[i - 1] !== ':') {
                // the colon guard keeps bare protocol separators inside jsdoc
                // blocks like https:// out of the match, those lines feed the
                // docstring and link conversion passes and must stay visible
                return i
            }
        }
        return -1
    }

    maskStringSpaceParens (js: string) {
        // a space before a left paren inside a string literal is data, not
        // code style - the PEP8 E225 collapse and its siblings must not
        // rewrite it (see #30286). quote state is tracked per line exactly
        // like findCommentStart; every ' (' inside a single- or double-quoted
        // literal is swapped for a regex-inert token before the transforms
        // and restored verbatim afterwards. backticks stay out of the quote
        // set so jsdoc code spans remain visible to the method-conversion
        // rules. runs after maskComments, so line-comment bodies are already
        // inert and cannot desync the state.
        //
        // the per-line quote-state reset is DELIBERATE: cross-line scanning
        // is exactly what let stray apostrophes desync the earlier span
        // design, and multi-line string content (jsdoc-derived docstring
        // prose) is knowingly left to the long-standing collapse - see the
        // coverage notes in the commit message. do not "fix" this into a
        // multi-line scanner.
        const lines = js.split ('\n')
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i]
            if (line.indexOf (' (') < 0) {
                continue
            }
            let quote = ''
            let out = ''
            for (let j = 0; j < line.length; j++) {
                const c = line[j]
                if (quote !== '') {
                    if (c === '\\') {
                        out += c + (line[j + 1] ?? '')
                        j++
                        continue
                    }
                    if (c === quote) {
                        quote = ''
                        out += c
                        continue
                    }
                    if (c === ' ' && line[j + 1] === '(') {
                        out += '\x02'
                        continue
                    }
                    out += c
                } else {
                    if (c === "'" || c === '"') {
                        quote = c
                    }
                    out += c
                }
            }
            lines[i] = out
        }
        return lines.join ('\n')
    }

    unmaskStringSpaceParens (body: string) {
        return body.replace (/\x02/g, ' ')
    }

    maskPhpStringLiterals (body: string) {
        // swaps the contents of every quoted literal that closes on its own line for a
        // regex-inert token; docstring lines and text after a // marker are left as is
        const literals: string[] = []
        const lines = body.split ('\n')
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i]
            if (/^\s*\/?\*/.test (line) || (line.indexOf ("'") < 0 && line.indexOf ('"') < 0)) {
                continue
            }
            let out = ''
            let j = 0
            while (j < line.length) {
                const c = line[j]
                if (c === '/' && line[j + 1] === '/') {
                    break
                }
                if (c !== "'" && c !== '"') {
                    out += c
                    j++
                    continue
                }
                let k = j + 1
                while (k < line.length && line[k] !== c) {
                    k += (line[k] === '\\') ? 2 : 1
                }
                if (k >= line.length) {
                    break
                }
                const content = line.slice (j + 1, k)
                if (content.length > 0) {
                    literals.push (content)
                    out += c + '\x03' + (literals.length - 1).toString () + '\x03' + c
                } else {
                    out += c + c
                }
                j = k + 1
            }
            lines[i] = out + line.slice (j)
        }
        return { masked: lines.join ('\n'), literals }
    }

    unmaskPhpStringLiterals (body: string, literals: string[]) {
        return body.replace (/\x03(\d+)\x03/g, (match: string, index: string) => literals[parseInt (index)])
    }

    maskComments (js: string) {
        // comment text is documentation, not code to translate, so the body of
        // every comment is replaced by a regex-inert token before any transform
        // runs and restored verbatim afterwards, the marker itself stays visible
        // for the language specific marker conversion rules
        const masks: string[] = []
        const lines = js.split ('\n')
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i]
            const start = this.findCommentStart (line)
            if (start < 0) {
                continue
            }
            let textStart = start + 2
            if (line[textStart] === ' ') {
                textStart++
            }
            const text = line.slice (textStart)
            if (text.length === 0) {
                continue
            }
            masks.push (text)
            lines[i] = line.slice (0, textStart) + '\x01' + (masks.length - 1).toString () + '\x01'
        }
        return { masked: lines.join ('\n'), masks }
    }

    unmaskComments (body: string, masks: string[]) {
        return body.replace (/\x01(\d+)\x01/g, (match: string, index: string) => masks[parseInt (index)])
    }

    transpileJavaScriptToPythonAndPHP (args:any) {

        // protect comment bodies from every code transform below
        const { masked, masks } = this.maskComments (args.js)
        // protect data spaces inside string literals from the style rules
        args.js = this.maskStringSpaceParens (masked)

        // apply common regexes once before branching to language-specific paths
        args.js = this.regexAll (args.js, this.getCommonRegexes ())

        // transpile JS → Python 3
        let python3Body = ''
        let python2Body = ''

        if (this.buildPython) {
            python3Body = this.transpileJavaScriptToPython3 (args)
            // remove await from Python sync body (transpile Python async → Python sync)
            python2Body = this.transpilePython3ToPython2 (python3Body)
        }

        let phpAsyncBody  = ''
        let phpBody = ''
        let phpAsyncBodyIsFlatAwait = false

        if (this.buildPHP) {
            // transpile JS → Async PHP
            phpAsyncBody = this.transpileJavaScriptToPHP (args, true)
            // read the flag before the sync pass below clobbers nothing but keeps intent obvious
            phpAsyncBodyIsFlatAwait = this.phpAsyncBodyWasFlattened
            // transpile JS -> Sync PHP
            phpBody = this.transpileAsyncPHPToSyncPHP (this.transpileJavaScriptToPHP (args, false))
        }

        python3Body = this.unmaskStringSpaceParens (this.unmaskComments (python3Body, masks))
        python2Body = this.unmaskStringSpaceParens (this.unmaskComments (python2Body, masks))
        phpBody = this.unmaskStringSpaceParens (this.unmaskComments (phpBody, masks))
        phpAsyncBody = this.unmaskStringSpaceParens (this.unmaskComments (phpAsyncBody, masks))

        return { python3Body, python2Body, phpBody, phpAsyncBody, phpAsyncBodyIsFlatAwait }
    }

    //-----------------------------------------------------------------------------

    transpilePythonAsyncToSync (asyncFilePath: string, syncFilePath: string) {

        const async = asyncFilePath
        const sync = syncFilePath
        log.magenta ('Transpiling ' + async.yellow + ' → ' + sync.yellow)
        const fileContents = fs.readFileSync (async, 'utf8')
        let lines = fileContents.split ("\n")

        lines = lines.filter (line => ![ 'import asyncio' ].includes (line))
            .map (line => {
                return (
                    line.replace ('asyncio.get_event_loop().run_until_complete(main())', 'main()')
                        .replace ('asyncio.run(main())', 'main()')
                        .replace ('import ccxt.async_support as ccxt', 'import ccxt')
                        .replace ('await asyncio.sleep', 'time.sleep')
                        .replace ('async ', '')
                        .replace ('await ', ''))
                        // needed for async -> sync. the previous string pattern also matched
                        // (a plain literal drops the backslashes, so it was exactly
                        // `asyncio.gather(*`), but String.replace with a string only rewrites the
                        // first occurrence - the /g regex unwraps every gather on the line
                        .replace (/asyncio\.gather\(\*/g, '(')
                        .replace ('asyncio.run', '') // needed for async -> sync
            })

        // lines.forEach (line => log (line))

        function deleteFunction (f: string, from: string) {
            // the following regexes make a technical error
            // since it won't cut away a single function
            // it will delete everything up to the beginning of the next comment
            const re1 = new RegExp ('def ' + f + '[^\#]+', 'g')
            const re2 = new RegExp ('[\\s]+' + f + '\\(exchange\\)', 'g')
            return from.replace (re1, '').replace (re2, '')
        }

        let newContents = lines.join ('\n')

        newContents = deleteFunction ('test_tickers_async', newContents)
        newContents = deleteFunction ('test_l2_order_books_async', newContents)
        fs.writeFileSync (sync, newContents)
    }

    //-----------------------------------------------------------------------------

    transpilePhpAsyncToSync (asyncFilePath: string, syncFilePath: string) {

        const async = asyncFilePath
        const sync = syncFilePath
        log.magenta ('Transpiling ' + async .yellow + ' → ' + sync.yellow)
        const fileContents = fs.readFileSync (async, 'utf8')
        const syncBody = this.transpileAsyncPHPToSyncPHP (fileContents)

        const phpTestRegexes = [
            [ /Async\\coroutine\(\$main\)/, '\$main()' ],
            [ /ccxt\\\\async/, 'ccxt' ],
        ]

        const newContents = this.regexAll (syncBody, this.getPHPSyncRegexes ().concat (phpTestRegexes));
        fs.writeFileSync (sync, newContents)
    }

    // ------------------------------------------------------------------------

    getExchangeClassDeclarationMatches (contents: string) {
        return contents.match (/^export default\s*class\s+([\S]+)\s+extends\s+([\S]+)\s+{([\s\S]+?)^};*/m)
    }

    getClassDeclarationMatches (contents: string) {
        return contents.match (/^export \s*(?:default)?\s*class\s+([\S]+)(?:\s+extends\s+([\S]+))?\s+{([\s\S]+?)^};*/m)
    }

    // ------------------------------------------------------------------------

    transpileClass (contents: string) {
        const [ _, className, baseClass, classBody ] = this.getClassDeclarationMatches (contents) as any
        const methods = classBody.trim ().split (/\n\s*\n/)
        const {
            python2,
            python3,
            php,
            phpAsync,
            methodNames
        } = this.transpileMethodsToAllLanguages (className, methods)
        // altogether in PHP, async PHP, Python sync and async
        const sync = false
        const async = true
        const result = {
            python2:      this.buildPython ? this.createPythonClass (className, baseClass, python2,  methodNames, sync) : '',
            python3:      this.buildPython ? this.createPythonClass (className, baseClass, python3,  methodNames, async) : '',
            php:          this.buildPHP ? this.createPHPClass    (className, baseClass, php,      methodNames, sync) : '',
            phpAsync:     this.buildPHP ? this.createPHPClass    (className, baseClass, phpAsync, methodNames, async) : '',
            className,
            baseClass,
        }
        return this.afterTranspileClass (result, contents);
    }

    // for override
    afterTranspileClass (result: any, contents: any) {
        return result
    }
    // ========================================================================
    // AST-backed PHP / Python exchange & base transpilation

    private _astExchangeTranspiler: any = null;
    private _astBaseTranspiler: any = null;
    private _astBaseMethodNames: string[] | null = null;

    getAstBaseMethodNames (): string[] {
        if (this._astBaseMethodNames === null) {
            const names = new Set<string> ();
            for (const inst of [ new Exchange () as any, new PredictionExchange () as any ]) {
                let obj = inst;
                while (obj && obj !== Object.prototype) {
                    for (const prop of Object.getOwnPropertyNames (obj)) {
                        if (typeof inst[prop] === 'function') {
                            names.add (prop);
                        }
                    }
                    obj = Object.getPrototypeOf (obj);
                }
            }
            this._astBaseMethodNames = [ ...names ];
        }
        return this._astBaseMethodNames;
    }

    getAstExchangeTranspiler () {
        if (this._astExchangeTranspiler === null) {
            const baseMethods = this.getAstBaseMethodNames ();
            this._astExchangeTranspiler = new astTranspiler ({
                'verbose': false,
                'php': {
                    'ccxtExchangeMode': true,
                    'strictAmbiguousOperators': true,
                    'errorClassNames': Object.keys (errors),
                    'baseExchangeMethods': baseMethods,
                },
                'python': {
                    'ccxtExchangeMode': true,
                    'baseExchangeMethods': baseMethods,
                },
            });
        }
        return this._astExchangeTranspiler;
    }

    getAstBaseTranspiler () {
        if (this._astBaseTranspiler === null) {
            const baseMethods = this.getAstBaseMethodNames ();
            this._astBaseTranspiler = new astTranspiler ({
                'verbose': false,
                'php': {
                    'ccxtExchangeMode': true,
                    'strictAmbiguousOperators': true,
                    'errorClassNames': Object.keys (errors),
                    'baseExchangeMethods': baseMethods,
                    'skipParameterizedReturnTypes': true,
                },
                'python': {
                    'ccxtExchangeMode': true,
                    'baseExchangeMethods': baseMethods,
                    'skipParameterizedReturnTypes': true,
                },
            });
        }
        return this._astBaseTranspiler;
    }

    extractAstPhpClassBody (astOutput: string): string {
        const headerMatch = astOutput.match (/^class\s+[^{]+\{\n/m);
        if (!headerMatch || headerMatch.index === undefined) {
            throw new Error ('extractAstPhpClassBody: missing PHP class header');
        }
        const start = headerMatch.index + headerMatch[0].length;
        const trimmedEnd = astOutput.replace (/\s*\}\s*$/, '');
        return trimmedEnd.slice (start).replace (/^\n+/, '').replace (/\n+$/, '');
    }

    extractAstPythonClassBody (astOutput: string): string {
        const headerMatch = astOutput.match (/^class\s+[^:]+:\n/m);
        if (!headerMatch || headerMatch.index === undefined) {
            throw new Error ('extractAstPythonClassBody: missing Python class header');
        }
        const start = headerMatch.index + headerMatch[0].length;
        return '\n' + astOutput.slice (start).replace (/^\n+/, '').replace (/\n+$/, '');
    }

    transpileClassAst (tsPath: string, contents: string, batch: any, options: any) {
        const [ _, className, baseClass ] = this.getClassDeclarationMatches (contents) as any;
        if (process.argv.includes ('--check-parsers')) {
            const sf = batch.getProgram ().getSourceFile (tsPath) ?? batch.getProgram ().getSourceFile (path.resolve (tsPath));
            if (sf) {
                for (const stmt of sf.statements) {
                    if (stmt.kind === SyntaxKind.ClassDeclaration) {
                        for (const m of stmt.members || []) {
                            if (m.kind === SyntaxKind.MethodDeclaration && m.body && m.name?.text) {
                                this.checkIfMethodLacksParser (className, m.name.text, m.getText (sf));
                            }
                        }
                    }
                }
            }
            if (this.missingParsers.length) {
                log.magenta (this.missingParsers.join ('\n'));
                process.exit (1);
            }
        }
        const { python2Folder, python3Folder, phpFolder, phpAsyncFolder } = options;
        const sync = false;
        const async = true;
        const python2Body = (this.buildPython && python2Folder)
            ? this.extractAstPythonClassBody (batch.transpilePythonByPath (tsPath, true).content)
            : '';
        const python3Body = (this.buildPython && python3Folder)
            ? this.extractAstPythonClassBody (batch.transpilePythonByPath (tsPath, false).content)
            : '';
        const phpBody = (this.buildPHP && phpFolder)
            ? this.extractAstPhpClassBody (batch.transpilePhpByPath (tsPath, true).content)
            : '';
        const phpAsyncBody = (this.buildPHP && phpAsyncFolder)
            ? this.extractAstPhpClassBody (batch.transpilePhpByPath (tsPath, false).content)
            : '';
        const result = {
            python2: (this.buildPython && python2Folder) ? this.createPythonClass (className, baseClass, python2Body, [], sync, true) : '',
            python3: (this.buildPython && python3Folder) ? this.createPythonClass (className, baseClass, python3Body, [], async, true) : '',
            php: (this.buildPHP && phpFolder) ? this.createPHPClass (className, baseClass, phpBody, [], sync, true) : '',
            phpAsync: (this.buildPHP && phpAsyncFolder) ? this.createPHPClass (className, baseClass, phpAsyncBody, [], async, true) : '',
            className,
            baseClass,
        };
        return this.afterTranspileClass (result, contents);
    }

    // ========================================================================

    transpileDerivedExchangeFile (tsFolder: string, filename: string, options: any, force = false, astBatch: any = null, preloadedContents: string | null = null) {

        // todo normalize jsFolder and other arguments

        try {

            const { python2Folder, python3Folder, phpFolder, phpAsyncFolder } = options
            const pythonFilename = filename.replace ('.ts', '.py')
            const phpFilename = filename.replace ('.ts', '.php')

            const tsPath = path.join (tsFolder, filename)

            let contents = preloadedContents !== null ? preloadedContents : fs.readFileSync (tsPath, 'utf8')
            if (preloadedContents === null) {
                const sortedExchangeCapabilities = this.sortExchangeCapabilities (contents)
                if (sortedExchangeCapabilities) {
                    contents = sortedExchangeCapabilities
                    overwriteSafe (tsPath, contents)
                }
            }

            let tsMtime = fs.statSync (tsPath).mtime.getTime ();
            tsMtime = tsMtime - tsMtime % 1000;

            const python2Path  = python2Folder  ? path.join (python2Folder, pythonFilename) : ''
            const python3Path  = python3Folder  ? path.join (python3Folder, pythonFilename) : ''
            const phpPath      = phpFolder      ? path.join(phpFolder, phpFilename)    : ''
            const phpAsyncPath = phpAsyncFolder ? path.join (phpAsyncFolder, phpFilename)    : ''

            const python2Mtime: number  = python2Folder  ? (fs.existsSync (python2Path)  ? fs.statSync (python2Path).mtime.getTime ()  : 0) : 0
            const python3Mtime: number  = python3Path    ? (fs.existsSync (python3Path)  ? fs.statSync (python3Path).mtime.getTime ()  : 0) : 0
            const phpAsyncMtime: number = phpAsyncFolder ? (fs.existsSync (phpAsyncPath) ? fs.statSync (phpAsyncPath).mtime.getTime () : 0) : 0
            const phpMtime: number      = phpPath        ? (fs.existsSync (phpPath)      ? fs.statSync (phpPath).mtime.getTime ()      : 0) : 0

            const needsTranspile = force ||
                (this.buildPython && python3Folder  && (tsMtime > python3Mtime))  ||
                (this.buildPHP    && phpFolder      && (tsMtime > phpMtime))      ||
                (this.buildPHP    && phpAsyncFolder && (tsMtime > phpAsyncMtime)) ||
                (this.buildPython && python2Folder  && (tsMtime > python2Mtime));

            if (needsTranspile) {
                let ownBatch: any = null;
                let activeBatch = astBatch;
                if (activeBatch === null) {
                    ownBatch = this.getAstExchangeTranspiler ().createProgramBatch ([ tsPath ]);
                    activeBatch = ownBatch;
                }
                let transpiled: any;
                try {
                    transpiled = this.transpileClassAst (tsPath, contents, activeBatch, options);
                } finally {
                    if (ownBatch !== null) {
                        ownBatch.dispose ();
                    }
                }
                const { python2, python3, php, phpAsync, className, baseClass } = transpiled
                if (this.buildPHP && this.buildPython) {
                    log.cyan ('Transpiling from', filename.yellow)
                } else {
                    const lang = (this.buildPHP) ? '[PHP]' : '[Python]'
                    log.cyan ('Transpiling from', filename.yellow, "to".cyan, lang.yellow )
                }

                let languagesFolders: any[] = [];

                if (this.buildPython) {
                    if (python2Folder) {
                        languagesFolders = languagesFolders.concat([ [python2Folder, pythonFilename, python2] ])
                    }
                    languagesFolders = languagesFolders.concat([ [python3Folder, pythonFilename, python3] ])
                }

                if (this.buildPHP) {
                    if (phpFolder) {
                        languagesFolders = languagesFolders.concat([ [phpFolder, phpFilename, php] ])
                    }
                    languagesFolders = languagesFolders.concat([ [phpAsyncFolder, phpFilename, phpAsync] ])
                }

                languagesFolders.forEach (([ folder, filename, code ]) => {
                    if (folder) {
                        const qualifiedPath = path.join (folder, filename)
                        overwriteSafe (qualifiedPath, code)
                    }
                })

                return { className, baseClass }

            } else {

                const [ _, className, baseClass ] = this.getClassDeclarationMatches (contents) as any
                log.green ('Already transpiled', filename.yellow)
                return { className, baseClass }
            }

        } catch (e) {
            log.red ('\nFailed to transpile source code from', filename.yellow)
            log.red ('See https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md on how to build this library properly\n')
            throw e // rethrow it
        }
    }

    //-------------------------------------------------------------------------

    transpileDerivedExchangeFiles (tsFolder: string, options: any, pattern = '.ts', force = false, child = false) {

        // todo normalize jsFolder and other arguments

        const { python2Folder, python3Folder, phpFolder, phpAsyncFolder, jsFolder } = options

        // exchanges.json accounts for ids included in exchanges.cfg
        let ids: string[] = [];
        if (tsFolder.indexOf('prediction/pro') > -1) {
            ids = exchangesPredictionWsIds;
        } else if (tsFolder.indexOf('prediction') > -1) {
            ids = exchangesPredictionIds;
        } else if (tsFolder.indexOf('pro/') > -1) {
            ids = exchangesWsIds;
        } else {
            ids = exchangeIds;
        }

        const regex = new RegExp (pattern.replace (/[.*+?^${}()|[\]\\]/g, '\\$&'))

        let exchangesToTranspile;
        if (options.exchanges && options.exchanges.length) {
            exchangesToTranspile = options.exchanges.map ((x:any) => x + pattern)
        } else if (ids.length) {
            exchangesToTranspile = ids.map(id => id + '.ts');
        } else {
            exchangesToTranspile = fs.readdirSync (tsFolder).filter (file => file.match (regex) && (!ids || ids.includes (basename (file, '.js'))))
        }

        // Pre-pass: sort capabilities (may rewrite .ts before TS program parses it) and determine dirty files
        const prepared = exchangesToTranspile.map ((file: string) => {
            const tsPath = path.join (tsFolder, file);
            let contents = fs.readFileSync (tsPath, 'utf8');
            const sorted = this.sortExchangeCapabilities (contents);
            if (sorted) {
                contents = sorted;
                overwriteSafe (tsPath, contents);
            }
            let tsMtime = fs.statSync (tsPath).mtime.getTime ();
            tsMtime = tsMtime - tsMtime % 1000;
            const pythonFilename = file.replace ('.ts', '.py');
            const phpFilename = file.replace ('.ts', '.php');
            const python2Mtime = python2Folder ? (fs.existsSync (path.join (python2Folder, pythonFilename)) ? fs.statSync (path.join (python2Folder, pythonFilename)).mtime.getTime () : 0) : 0;
            const python3Mtime = python3Folder ? (fs.existsSync (path.join (python3Folder, pythonFilename)) ? fs.statSync (path.join (python3Folder, pythonFilename)).mtime.getTime () : 0) : 0;
            const phpMtime = phpFolder ? (fs.existsSync (path.join (phpFolder, phpFilename)) ? fs.statSync (path.join (phpFolder, phpFilename)).mtime.getTime () : 0) : 0;
            const phpAsyncMtime = phpAsyncFolder ? (fs.existsSync (path.join (phpAsyncFolder, phpFilename)) ? fs.statSync (path.join (phpAsyncFolder, phpFilename)).mtime.getTime () : 0) : 0;
            const dirty = force ||
                (this.buildPython && python3Folder && (tsMtime > python3Mtime)) ||
                (this.buildPHP && phpFolder && (tsMtime > phpMtime)) ||
                (this.buildPHP && phpAsyncFolder && (tsMtime > phpAsyncMtime)) ||
                (this.buildPython && python2Folder && (tsMtime > python2Mtime));
            return { file, tsPath, contents, dirty };
        });

        const dirtyPaths = prepared.filter ((e: any) => e.dirty).map ((e: any) => e.tsPath);
        let batch: any = null;
        let classNames: any[];
        try {
            if (dirtyPaths.length > 0) {
                batch = this.getAstExchangeTranspiler ().createProgramBatch (dirtyPaths);
            }
            classNames = prepared.map ((entry: any) => this.transpileDerivedExchangeFile (tsFolder, entry.file, options, force, batch, entry.contents));
        } finally {
            if (batch !== null) {
                batch.dispose ();
            }
        }

        const classes: any = {}

        if (classNames.length === 0) {
            return null
        }

        classNames.forEach (({ className, baseClass }: { className: string; baseClass: any }) => {
            classes[className] = baseClass
        })

        if (!child && classNames.length > 1) {

            function deleteOldTranspiledFiles (folder: string, pattern: any) {
                // generated output folders are not committed (git can't track them when empty),
                // so on a fresh checkout they may not exist yet — nothing to clean up then
                if (!fs.existsSync (folder)) {
                    return
                }
                fs.readdirSync (folder)
                    .filter (file =>
                        !fs.lstatSync (path.join (folder, file)).isDirectory () &&
                        !(file.replace (pattern, '') in classes) &&
                        !file.match (/^[A-Z_]/))
                    .map (file => path.join (folder, file))
                    .forEach (file => log.red ('Deleting ' + file.yellow) && fs.unlinkSync (file))
            }

            [
                [ jsFolder, /\.(?:js|d\.ts)$/],
                [ python2Folder, /\.pyc?$/ ],
                [ python3Folder, /\.pyc?$/ ],
                [ phpFolder, /\.php$/ ],
                [ phpAsyncFolder, /\.php$/ ],
            ].forEach (([ folder, pattern ]) => {
                if (folder) {
                    deleteOldTranspiledFiles (folder, pattern)
                }
            })

        }

        return classes
    }

    // ========================================================================

    addPythonSpacesToDocs(docs: any[]) {
        const fixedDocs: string[] = [];
        for (let i = 0; i < docs.length; i++) {
            // const previousLine = (i === 0) ? '' : docs[i - 1];
            const currentLine = docs[i];
            const nextLine = (i+1 === docs.length) ? '' : docs[i + 1];

            const emptyCommentLine = '         *';

            // const previousLineIsSee = previousLine.indexOf('@see') > -1;
            const currentLineIsSee = currentLine.indexOf('@see') > -1;
            const nextLineIsSee = nextLine.indexOf('@see') > -1;

            if (nextLineIsSee && !currentLineIsSee) {
                // add empty line
                fixedDocs.push(docs[i]);
                fixedDocs.push(emptyCommentLine);
            } else if (currentLineIsSee && !nextLineIsSee) {
                // add empty line
                fixedDocs.push(docs[i]);
                fixedDocs.push(emptyCommentLine)
            } else {
                fixedDocs.push(docs[i]);
            }
        }
        return fixedDocs;
    }
    // ========================================================================

    moveJsDocInside(method: string) {

        const isOutsideJSDoc = /^\s*\/\*\*/;

        if (!method.match(isOutsideJSDoc)) {
            return method;
        }

        const newLines: string[] = [];
        const methodSplit = method.split('\n');

        // move jsdoc inside the method
        // below the signature to simplify the docs in python/php
        for (let i = 0; i < methodSplit.length; i++) {
            const line = methodSplit[i];
            if (line.match(isOutsideJSDoc)) {
                const jsDocIden = '         ';
                let jsdoc = '        ' + line.trim();
                let jsDocLines = [jsdoc];
                while (!jsdoc.match(/\*\//)) {
                    i++;
                    const lineTrimmed = methodSplit[i].trim();

                    jsdoc += '\n' + jsDocIden + lineTrimmed;
                    jsDocLines.push(jsDocIden + lineTrimmed);
                }
                newLines.push(methodSplit[i+1]);
                i++;
                jsDocLines = this.addPythonSpacesToDocs(jsDocLines);
                // newLines.push(jsdoc);
                for (let j = 0; j < jsDocLines.length; j++) {
                    newLines.push(jsDocLines[j]);
                }
            } else {
                newLines.push(line);
            }
        }
        const res = newLines.join('\n');
    return res;
    }

    // ========================================================================

    transpileMethodsToAllLanguages (className: string, methods: any) {

        let python2: string[] = []
        let python3: string[] = []
        let php: string[] = []
        let phpAsync: string[] = []
        let methodNames: string[] = []

        for (let i = 0; i < methods.length; i++) {
            // parse the method signature
            let part = this.moveJsDocInside(methods[i].trim());
            // let part = methods[i].trim ()
            let lines = part.split ("\n")
            // strip leading blank / comment lines first (// line comments AND /* */ block comments
            // like /* eslint-disable ... */) so a note above overload signatures does not block the
            // overload stripper (otherwise lines[0] is a comment, overloads are not removed, and the
            // signature regex fails → unCamelCase(undefined)).
            while (lines.length && (lines[0].trim () === '' || lines[0].trim ().startsWith ('//') || lines[0].trim ().startsWith ('/*'))) {
                lines.shift ()
            }
            // strip TypeScript overload signature lines (body-less declarations ending with ';')
            // they carry no runtime code and the implementation signature below handles all cases
            while (lines.length > 1 && /^\s*(?:override\s+)?(?:async\s+)?[a-zA-Z0-9_$]+(?:\s*<[^>]+>)?\s*\([^{]*\)\s*:\s*[^{};]+;\s*$/.test (lines[0])) {
                lines.shift ()
            }
            // re-strip any blanks/comments left between overloads and the implementation
            while (lines.length && (lines[0].trim () === '' || lines[0].trim ().startsWith ('//') || lines[0].trim ().startsWith ('/*'))) {
                lines.shift ()
            }
            if (lines.length === 0) {
                // comment-only / blank chunk — not a method, skip it
                continue
            }
            part = lines.join ("\n")
            let signature = lines[0].trim ()
            signature = signature.replace('function ', '')

            // Typescript types trim from signature
            // will be improved in the future
            // Here we will be removing return type:
            // example: async fetchTickers(): Promise<any> { ---> async fetchTickers() {
            // and remove parameters types
            // example: myFunc (name: string | number = undefined) ---> myFunc(name = undefined)
            if (className === 'Exchange' || className === 'BaseExchange' || className === 'PredictionExchange') {
                signature = this.regexAll(signature, this.getTypescripSignaturetRemovalRegexes())
            }

            let methodSignatureRegex = /(async |)(\S+)(?:\s*<[^>]+>)?\s*\(([^)]*)\)\s*(?::\s+(.+?))?\s*{/ // optional TS generics; return type non-greedy for tuples
            let matches = methodSignatureRegex.exec (signature)

            if (!matches) {
                log.red (methods[i])
                log.yellow.bright ("\nMake sure your methods don't have empty lines!\n")
                throw new Error ('transpileMethodsToAllLanguages: could not parse method signature in ' + className)
            }

            // async or not
            let keyword = matches[1] as string

            // method name
            let method = matches[2] as string

            if (process.argv.includes ('--check-parsers')) {
                this.checkIfMethodLacksParser (className, method, part)
            }

            methodNames.push (method)

            method = unCamelCase (method)

            // method arguments
            const args = (matches[3] as string).trim ()

            // return type
            let returnType = matches[4] as string

            // extract argument names and local variables
            const argsArray = args.length ? args.split (',').map (x => x.trim ()) : []

            // get names of all method arguments for later substitutions
            let variables = argsArray.map (arg => arg.split ('=').map (x => x.split (':')[0].trim ().replace (/\?$/, '')) [0])
            const arrayVariables = argsArray.filter (arg => /^[\w?]+\s*:\s*[\w<>]+\[\]\s*(=|$)/.test (arg)).map (arg => arg.split (':')[0].trim ().replace (/\?$/, ''))

            let phpArgs = ''
            let syncPhpSignature = ''
            let asyncPhpSignature = ''
            let promiseReturnTypeMatch: RegExpMatchArray | null = null
            let syncReturnType = ''

            if (returnType) {
                promiseReturnTypeMatch = returnType.match (/^Promise<([^>]+)>$/)
                syncReturnType = promiseReturnTypeMatch ? promiseReturnTypeMatch[1] : returnType
                // strip trailing `| undefined` / `| null` from return unions so python gets Order not Order | undefined
                if (syncReturnType && syncReturnType.indexOf ('|') !== -1) {
                    const returnParts = syncReturnType.split ('|').map ((p) => p.trim ()).filter ((p) => (p !== 'undefined') && (p !== 'null'));
                    if (returnParts.length === 1) {
                        syncReturnType = returnParts[0];
                    }
                }
            }
            // tuple return types like [Str, Dict] map to array/list (no single-token equivalent)
            const isTupleReturnType = (syncReturnType !== '') && (syncReturnType[0] === '[')

            // python helpers
            const pythonTypes: dict = {
                'string': 'str',
                'number': 'float',
                'any': 'object',
                'unknown': 'object',
                'boolean': 'bool',
                'Int': 'Int',
                'OHLCV': 'list',
                'Dictionary<any>': 'dict',
                'Dict': 'dict',
                'NullableDict': 'dict',
                'List': 'list',
                'NullableList': 'list',
                // an exchange instance parameter prints untyped, as `any` did
                'BaseExchange': 'object',
                // the ws order book class alias prints untyped, as `any` did
                'WsOrderBook': 'object',
                'FeeString': 'dict',
                // the ws order book side class prints untyped, as `any` did
                'OrderBookSide': 'object',
                'void': 'None',
            }
            const unwrapLists = (type: string) => {
                // a union like `Dict | Dict[] | undefined` must be mapped member-by-member;
                // only stripping a trailing `[]` from the whole string would emit the invalid
                // python `dict[]` (E999 Unexpected token ']'), so split on `|` and recurse.
                if (type.indexOf ('|') !== -1) {
                    return type.split ('|').map ((member) => unwrapLists (member.trim ())).join (' | ')
                }
                let count = 0
                while (type.slice (-2) == '[]') {
                    type = type.slice (0, -2)
                    count++
                }
                return 'list['.repeat (count) + (pythonTypes[type] ?? type) + ']'.repeat (count)
            }

            if (this.buildPHP) {
                // add $ to each argument name in PHP method signature
                const phpTypes: dict = {
                    'any': 'mixed',
                    'unknown': 'mixed',
                    'string': 'string',
                    'MarketType': 'string',
                    'SubType': 'string',
                    'Str': '?string',
                    'Num': '?float',
                    'Bool': '?bool',
                    'Strings': '?array',
                    'number': 'float',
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
                    // the ws order book class alias prints untyped, as `any` did
                    'WsOrderBook': 'mixed',
                    // an exchange instance parameter prints untyped, as `any` did
                    'BaseExchange': 'mixed',
                    'FeeString': '?array',
                    // the ws order book side class prints untyped, as `any` did
                    'OrderBookSide': 'mixed',
                }
                const phpArrayRegex = /^(?:Market|Currency|Account|AccountStructure|BalanceAccount|object|OHLCV|ADL|Order|OrderBooks?|OrderBookL3|Tickers?|Trade|Transaction|Balances?|MarketInterface|CurrencyInterface|TransferEntry|TransferEntries|Leverages|Leverage|Greeks|AllGreeks|MarginModes|MarginMode|MarketMarginModes|MarginModification|MarginLoan|LastPrice|LastPrices|TradingFeeInterface|Currencies|TradingFees|DepositWithdrawFee|DepositWithdrawFees|DepositWithdrawFeeNetwork|DepositWithdrawFeeNetworkEntry|CrossBorrowRates?|IsolatedBorrowRates?|FundingRates|FundingRate|FundingRateHistory|LedgerEntry|LeverageTier|LeverageTiers|Conversion|DepositAddress|DepositAddresses|LongShortRatio|PositionModeInfo|Position|BorrowInterest|PredictionTicker|PredictionTickers|PredictionOrder|PredictionTrade|PredictionPosition|PredictionOrderBook|PredictionEvent|PredictionMarket|PredictionOutcome|PredictionTradingFee|PredictionOpenInterest|PredictionSettlement|fetchEventsParams|OpenInterests?|Options?|OptionChain|Liquidations?|Status)( \| undefined)?$|\w+\[\]/

                phpArgs = argsArray.map (x => {
                    const parts = x.split (':')
                    if (parts.length === 1) {
                        return '$' + x
                    } else {
                        let variable = parts[0]
                        const secondPart = parts[1].split ('=')
                        let nullable = false
                        let endpart = ''
                        if (secondPart.length === 2) {
                            // php-cs-fixer wants long array syntax for list defaults: `[ 'public' ]` -> `array('public')`
                            const trimmed = secondPart[1].trim ().replace (/^\[\s*(.*?)\s*\]$/, 'array($1)')
                            nullable = trimmed === 'undefined'
                            endpart = ' = ' + trimmed
                        }
                        nullable = nullable || variable.slice (-1) === '?'
                        variable = variable.replace (/\?$/, '')
                        let type = secondPart[0].trim ()
                        // the hand-written BaseExchange declares the trailing params bag untyped
                        // (`$params = []`), and PHP rejects an override that narrows it to
                        // `array $params` ("must be compatible with"). noImplicitAny annotated
                        // overrides as `params: Dict = {}`, which would emit `array` here, so keep
                        // any `params` argument that defaults to `{}` untyped to match the base.
                        const isUntypedParamsBag = (variable === 'params') && (secondPart.length === 2) && (secondPart[1].trim () === '{}')
                        // an override cannot narrow the base's untyped `params` box either (PHP contravariance)
                        const isNarrowedOverrideParams = (variable === 'params') && (secondPart.length === 1) && /^\s*override\s/.test (lines[0])
                        if (isUntypedParamsBag || isNarrowedOverrideParams) {
                            return '$' + variable + endpart
                        }
                        // Normalise union parameter types so we never emit invalid PHP like
                        // `?Dict | null` or `?Currency | Str`. Split on `|`, drop the `undefined`
                        // member (it only signals nullability, already carried by the default /
                        // the leading `?`). If one named type remains, keep it as a nullable hint;
                        // if several distinct types remain, PHP cannot express the union, so fall
                        // back to an untyped parameter (mixed-like) rather than a broken hint.
                        if (type.indexOf (' | ') !== -1) {
                            const unionParts = type.split ('|').map ((p) => p.trim ());
                            const nonUndefined = unionParts.filter ((p) => p !== 'undefined');
                            if (unionParts.length !== nonUndefined.length) {
                                nullable = true;
                            }
                            if (nonUndefined.length === 1) {
                                type = nonUndefined[0];
                            } else {
                                type = 'any'; // multiple concrete union members -> emit no PHP type hint
                            }
                        }
                        const phpType = phpTypes[type] ?? type
                        let resolveType = (phpType.match (phpArrayRegex)  && phpType !== 'object[]')? 'array' : phpType // in PHP arrays are not compatible with ArrayCache, so removing this type for now;
                        if (resolveType === 'object[]') {
                            resolveType = 'mixed'; // in PHP objects are not compatible with ArrayCache, so removing this type for now;
                        }
                        // const resolveType = phpType.match (phpArrayRegex) ? 'array' : phpType
                        const ignore = (resolveType === 'mixed' || resolveType[0] === '?' )
                        return (nullable && !ignore ? '?' : '') + resolveType + ' $' + variable + endpart
                    }
                }).join (', ').trim ()
                    .replace (/undefined/g, 'null')
                    .replace (/\{\}/g, 'array()')
                    .replace (/\[\]/g, 'array()')
                phpArgs = phpArgs.length ? (phpArgs) : ''
                let syncPhpReturnType = ''
                let asyncPhpReturnType = ''
                if (returnType) {
                    // promiseReturnTypeMatch = returnType.match (/^Promise<([^>]+)>$/)
                    // syncReturnType = promiseReturnTypeMatch ? promiseReturnTypeMatch[1] : returnType
                    if (isTupleReturnType) {
                        syncPhpReturnType = ': array'; // tuples are returned as arrays in PHP
                    } else if (syncReturnType.match (phpArrayRegex)) {
                        syncPhpReturnType = ': array'
                    } else {
                        syncPhpReturnType = ': ' + (phpTypes[syncReturnType] ?? syncReturnType)
                    }
                    if (promiseReturnTypeMatch) {
                        asyncPhpReturnType = ': PromiseInterface'
                    } else {
                        asyncPhpReturnType = syncPhpReturnType
                    }
                }
                syncPhpSignature = '    ' + 'public function ' + method + '(' + phpArgs + ')' + syncPhpReturnType + ' {'
                asyncPhpSignature = '    ' + 'public function ' + method + '(' + phpArgs + ')' + asyncPhpReturnType + ' {'
            }

            let pythonArgs = ''

            if (this.buildPython) {
                // remove excessive spacing from argument defaults in Python method signature
                pythonArgs = argsArray.map (x => {
                    if (x.includes (':')) {
                        const parts = x.split(':')
                        let variable = parts[0]
                        // const nullable = typeParts[typeParts.length - 1] === 'undefined' || variable.slice (-1) === '?'
                        variable = variable.replace (/\?$/, '')
                        // split the annotation into the type expression and the optional ` = default`
                        // tail. The whole type expression must go through unwrapLists, otherwise a
                        // union like `Dict | Dict[] | undefined` would only map its first member and
                        // emit the invalid python `dict | Dict[] | None` (E999 Unexpected token ']').
                        const annotation = parts[1].trim ()
                        const defaultIndex = annotation.indexOf (' = ')
                        const typeExpression = (defaultIndex === -1) ? annotation : annotation.slice (0, defaultIndex)
                        // PEP8 E201/E202: list/dict defaults carry ts bracket padding (`[ 'public' ]`)
                        const defaultExpression = (defaultIndex === -1) ? '' : annotation.slice (defaultIndex).replace (/([\[{]) +/g, '$1').replace (/ +([\]}])/g, '$1')
                        const rawType = unwrapLists (typeExpression.trim ())
                        return variable + ': ' + rawType + defaultExpression
                    } else {
                        return x.replace (' = ', '=')
                    }
                })
                .join (', ')
                .replace (/undefined/g, 'None')
                .replace (/false/g, 'False')
                .replace (/true/g, 'True')
            }

            // method body without the signature (first line)
            // and without the closing bracket (last line)
            let js = lines.slice (1, -1).join ("\n")

            // transpile everything
            let { python3Body, python2Body, phpBody, phpAsyncBody, phpAsyncBodyIsFlatAwait } = this.transpileJavaScriptToPythonAndPHP ({ js, className, variables, arrayVariables, removeEmptyLines: true })

            if (this.buildPython) {
                // compile the final Python code for the method signature
                let pythonReturnType = ''
                if (isTupleReturnType) {
                    pythonReturnType = ' -> list'; // tuples are returned as lists in Python
                } else if (syncReturnType) {
                    pythonReturnType = ' -> ' + unwrapLists (syncReturnType)
                }
                let pythonString = 'def ' + method + '(self' + (pythonArgs.length ? ', ' + pythonArgs : '') + ')' + pythonReturnType + ':'

                // compile signature + body for Python sync
                python2.push ('');
                python2.push ('    ' + pythonString);
                python2.push (python2Body);

                // compile signature + body for Python async
                python3.push ('');
                python3.push ('    ' + keyword + pythonString);
                python3.push (python3Body);
            }

            if (this.buildPHP) {
                // compile signature + body for PHP
                php.push ('');
                php.push (syncPhpSignature);
                php.push (phpBody);
                php.push ('    ' + '}')

                phpAsync.push ('');
                if (phpAsyncBodyIsFlatAwait) {
                    // hybrid async: thin public stub keeps the PromiseInterface contract and the
                    // Async\async() edge; the flat body moves into a private `do_<name>` helper
                    // (PSR-12 / snake_case; no closure, no `use (...)`, one indent level less).
                    const forwardedArgs = this.phpParameterForwardingList (phpArgs)
                    const doMethod = 'do_' + method
                    phpAsync.push (asyncPhpSignature);
                    phpAsync.push ('        return Async\\async(self::' + doMethod + '(...))(' + forwardedArgs + ');');
                    phpAsync.push ('    ' + '}')
                    phpAsync.push ('');
                    // the body helper is intentionally untyped on the return: after
                    // `Async\await(...)` it yields the resolved value, not a promise, so the
                    // public method's `: PromiseInterface` must not be repeated here.
                    // Emitted: `private function do_fetch2(...)` → `protected function do_fetch2(...)`.
                    // Other do_* stay private so PHP skips the LSP signature check.
                    const visibility = Transpiler.phpInnerAsyncLayerMethods.includes (method) ? 'protected' : 'private'
                    phpAsync.push ('    ' + visibility + ' function ' + doMethod + '(' + phpArgs + ') {');
                } else {
                    phpAsync.push (asyncPhpSignature);
                }
                phpAsync.push (phpAsyncBody);
                phpAsync.push ('    ' + '}')
            }
        }

        if (process.argv.includes ('--check-parsers') && this.missingParsers.length) {
            log.magenta (this.missingParsers.join ('\n'));
            process.exit (1);
        }

        return {
            // altogether in PHP, async PHP, Python sync and async
            python2,
            python3,
            php,
            phpAsync,
            methodNames
        }
    }

    // ========================================================================

    emitAstClassMethods (filePath: string, targetClassName: string, lang: 'php' | 'python', isAsync: boolean, batch: any, skipMethods: Set<string> = new Set (), asyncOnly = false): string[] {
        const astT = this.getAstBaseTranspiler ();
        const prog = batch.getProgram ();
        const sf = prog.getSourceFile (filePath) ?? prog.getSourceFile (path.resolve (filePath));
        if (!sf) {
            throw new Error ('emitAstClassMethods: source file not found in batch: ' + filePath);
        }
        const markerPos = sf.getFullText ().indexOf ('METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT');
        batch.setContextForPath (filePath);
        const printer = (lang === 'php') ? astT.phpTranspiler : astT.pythonTranspiler;
        printer.asyncTranspiling = isAsync;
        printer.currentClassName = targetClassName;
        const out: string[] = [];
        for (const stmt of sf.statements) {
            if (stmt.kind === SyntaxKind.ClassDeclaration && stmt.name?.text === targetClassName) {
                for (const m of stmt.members || []) {
                    if (m.kind === SyntaxKind.MethodDeclaration && m.body && m.getStart (sf) > markerPos) {
                        const name: string = m.name?.text;
                        if (skipMethods.has (name)) {
                            continue;
                        }
                        const isAsyncMethod = m.modifiers?.some ((mod: any) => mod.kind === SyntaxKind.AsyncKeyword);
                        if (asyncOnly && !isAsyncMethod) {
                            continue;
                        }
                        let printed: string = printer.printNode (m, 1);
                        if (out.length === 0) {
                            const markerRe = /^[ \t]*(?:\/\/|#)[ \t]*METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT\r?\n?/m;
                            const match = printed.match (markerRe);
                            if (match && match.index !== undefined) {
                                printed = printed.slice (match.index + match[0].length).replace (/^\n+/, '');
                            }
                        }
                        out.push (printed);
                    }
                }
            }
        }
        return out;
    }

    transpileBaseMethods () {
        const delimiter = 'METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT'
        const contents = fs.readFileSync (baseExchangeJsFile, 'utf8')
        if (contents.indexOf ('// ' + delimiter) === -1) {
            return
        }
        log.magenta ('Transpiling from', baseExchangeJsFile.yellow)
        const astT = this.getAstBaseTranspiler ()
        const batch = astT.createProgramBatch ([ baseExchangeJsFile ])
        const skipEx = new Set ([ 'loadOrderBook' ])
        let python2: string[] = []
        let python2Ex: string[] = []
        let python3Async: string[] = []
        let python3AsyncEx: string[] = []
        let php: string[] = []
        let phpEx: string[] = []
        let phpAsync: string[] = []
        let phpAsyncEx: string[] = []
        try {
            if (this.buildPython) {
                python2 = this.emitAstClassMethods (baseExchangeJsFile, 'BaseExchange', 'python', false, batch)
                python2Ex = this.emitAstClassMethods (baseExchangeJsFile, 'Exchange', 'python', false, batch, skipEx)
                python3Async = this.emitAstClassMethods (baseExchangeJsFile, 'BaseExchange', 'python', true, batch, new Set (), true)
                python3AsyncEx = this.emitAstClassMethods (baseExchangeJsFile, 'Exchange', 'python', true, batch, skipEx, true)
            }
            if (this.buildPHP) {
                php = this.emitAstClassMethods (baseExchangeJsFile, 'BaseExchange', 'php', false, batch)
                phpEx = this.emitAstClassMethods (baseExchangeJsFile, 'Exchange', 'php', false, batch, skipEx)
                phpAsync = this.emitAstClassMethods (baseExchangeJsFile, 'BaseExchange', 'php', true, batch)
                phpAsyncEx = this.emitAstClassMethods (baseExchangeJsFile, 'Exchange', 'php', true, batch, skipEx)
            }
        } finally {
            batch.dispose ()
        }

        const pythonDelimiter = '# ' + delimiter + '\n'
        const phpDelimiter = '// ' + delimiter + '\n'
        const restOfFile = '([^\n]*\n)+'
        const python2File = './python/ccxt/base/exchange.py'
        const python3File = './python/ccxt/async_support/base/exchange.py'
        const phpFile = './php/Exchange.php'
        const phpAsyncFile = './php/async/Exchange.php'

        if (this.buildPython) {
            log.magenta ('→', python2File.yellow)
            replaceInFile (python2File,  new RegExp (pythonDelimiter + restOfFile), pythonDelimiter + '\n' + python2.join ('\n\n') + '\n\n\nclass Exchange(BaseExchange):\n\n' + python2Ex.join ('\n\n') + '\n')
            log.magenta ('→', python3File.yellow)
            replaceInFile (python3File,  new RegExp (pythonDelimiter + restOfFile), pythonDelimiter + '\n' + python3Async.join ('\n\n') + '\n\n\nclass Exchange(BaseExchange):\n\n' + python3AsyncEx.join ('\n\n') + '\n')
        }

        if (this.buildPHP) {
            log.magenta ('→', phpFile.yellow)
            replaceInFile (phpFile,      new RegExp (phpDelimiter + restOfFile),    phpDelimiter + '\n' + php.join ('\n\n') + '\n}\n\nclass Exchange extends BaseExchange {\n\n' + phpEx.join ('\n\n') + '\n}\n')
            log.magenta ('→', phpAsyncFile.yellow)
            replaceInFile (phpAsyncFile, new RegExp (phpDelimiter + restOfFile),    phpDelimiter + '\n' + phpAsync.join ('\n\n') + '\n}\n\nclass Exchange extends BaseExchange {\n\n' + phpAsyncEx.join ('\n\n') + '\n}\n')
        }
    }

    // ========================================================================

    transpilePredictionBaseMethods () {
        // PredictionExchange is a base class for prediction-market exchanges. Like
        // the base Exchange it has hand-written skeleton files per language with a
        // delimiter; the methods below the delimiter are transpiled from
        // ts/src/base/PredictionExchange.ts and injected here. Unlike the async base
        // Exchange (which inherits the sync one), each async file is a standalone
        // class extending the async Exchange, so it carries the full method set.
        const predictionBaseFile = './ts/src/base/PredictionExchange.ts'
        const delimiter = 'METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT'
        const contents = fs.readFileSync (predictionBaseFile, 'utf8')
        if (contents.indexOf ('// ' + delimiter) === -1) {
            return
        }
        log.magenta ('Transpiling from', predictionBaseFile.yellow)
        const astT = this.getAstBaseTranspiler ()
        const batch = astT.createProgramBatch ([ predictionBaseFile ])
        let python3: string[] = []
        let phpAsync: string[] = []
        try {
            if (this.buildPython) {
                python3 = this.emitAstClassMethods (predictionBaseFile, 'PredictionExchange', 'python', true, batch)
            }
            if (this.buildPHP) {
                phpAsync = this.emitAstClassMethods (predictionBaseFile, 'PredictionExchange', 'php', true, batch)
            }
        } finally {
            batch.dispose ()
        }

        const pythonDelimiter = '# ' + delimiter + '\n'
        const phpDelimiter = '// ' + delimiter + '\n'
        const restOfFile = '([^\n]*\n)+'
        const python3File = './python/ccxt/async_support/base/prediction_exchange.py'
        const phpAsyncFile = './php/prediction/PredictionExchange.php'

        if (this.buildPython) {
            log.magenta ('→', python3File.yellow)
            replaceInFile (python3File,  new RegExp (pythonDelimiter + restOfFile), pythonDelimiter + '\n' + python3.join ('\n\n') + '\n')
        }

        if (this.buildPHP) {
            log.magenta ('→', phpAsyncFile.yellow)
            replaceInFile (phpAsyncFile, new RegExp (phpDelimiter + restOfFile),    phpDelimiter + '\n' + phpAsync.join ('\n\n') + '\n}\n')
        }
    }

    // ========================================================================

    async getTSClassDeclarationsAllFiles (ids: string[], folder: string, extension = '.js')  {
        const files = fs.readdirSync (folder).filter (file => ids.includes (basename (file, extension)))
        const promiseReadFile = promisify (fs.readFile);
        const fileArray = await Promise.all (files.map (file => promiseReadFile (path.join (folder, file), 'utf8')));
        const classComponents: any[] = await Promise.all (fileArray.map (file => this.getClassDeclarationMatches (file)));

        const classes: any = {}
        classComponents.forEach ( elem => classes[elem[1]] = elem[2] );

        return classes
    }

    // ========================================================================

    exportTypeScriptClassNames (file: string, classes: any) {
        log.bright.cyan ('Exporting TypeScript class names →', file.yellow)

        const regex = /\/[\n]{2}(?:    export class [^\s]+ extends [^\s]+ \{\}[\r]?[\n])+/
        const replacement = "/\n\n" + Object.keys (classes).map (className => {
            const baseClass = classes[className].replace (/ccxt\.[a-z0-9_]+/, 'Exchange')
            return '    export class ' + className + ' extends ' + baseClass + " {}"
        }).join ("\n") + "\n"

        replaceInFile (file, regex, replacement)
    }

    exportTypeScriptExchangeIds (file: string, classes: any) {
        log.bright.cyan ('Exporting TypeScript exchange ids →', file.yellow)

        const regex = /\/[\n]{2}    export type ExchangeId =\n(?:        \| \'[a-z0-9_]+\'[\r]?[\n])+/
        const replacement = "/\n\n    export type ExchangeId =\n" + Object.keys (classes).map (className => {
            return "        | '" + className + "'"
        }).join ("\n") + "\n"

        replaceInFile (file, regex, replacement)
    }

    // ========================================================================

    transpileErrorHierarchy () {

        const errorHierarchyFilename = './js/src/base/errorHierarchy.js'
        const errorHierarchyPath = __dirname + '/.' + errorHierarchyFilename

        let js = fs.readFileSync (errorHierarchyPath, 'utf8')

        js = this.regexAll (js, [
            // [ /export { [^\;]+\s*\}\n/s, '' ], // new esm
            [ /\s*export default(.*?);/g, '' ],
            // [ /module\.exports = [^\;]+\;\n/s, '' ], // old commonjs
        ]).trim ()

        const message = 'Transpiling error hierachy →'
        const root = errorHierarchy['BaseError']

        const { python3Body } = this.transpileJavaScriptToPythonAndPHP ({ js })

        // a helper to generate a list of exception class declarations
        // properly derived from corresponding parent classes according
        // to the error hierarchy

        function intellisense (map: any, parent: any, generate: any, classes: any = undefined) {
            function* generator(map: any, parent: any, generate: any, classes: any): any {
                for (const key in map) {
                    yield generate (key, parent, classes)
                    yield* generator (map[key], key, generate, classes)
                }
            }
            return Array.from (generator (map, parent, generate, classes))
        }

        // Python -------------------------------------------------------------
        if (this.buildPython) {
            function pythonDeclareErrorClass (name: string, parent: string, classes: string[]) {
                classes.push (name)
                return [
                    'class ' + name + '(' + parent + '):',
                    '    pass',
                    '',
                    '',
                ].join ('\n');
            }

            const pythonBaseError = [
                'class BaseError(Exception):',
                '    pass',
                '',
                '',
            ].join ('\n');

            const quote = (s: string) => "'" + s + "'" // helper to add quotes around class names
            const pythonExports = [ 'error_hierarchy', 'BaseError' ]
            const pythonErrors = intellisense (root, 'BaseError', pythonDeclareErrorClass, pythonExports)
            const pythonAll = '__all__ = [\n    ' + pythonExports.map (quote).join (',\n    ') + '\n]'
            const python3BodyIntellisense = python3Body + '\n\n\n' + pythonBaseError + '\n' + pythonErrors.join ('\n') + '\n' + pythonAll + '\n'

            const pythonFilename = './python/ccxt/base/errors.py'
            if (fs.existsSync (pythonFilename)) {
                log.bright.cyan (message, pythonFilename.yellow)
                fs.writeFileSync (pythonFilename, python3BodyIntellisense)
            }

        }

        // PHP ----------------------------------------------------------------

        if (this.buildPHP) {
            function phpMakeErrorClassFile (name: string, parent: string) {

                const useClause = "\nuse " + parent + ";\n"
                const requireClause = "\nrequire_once PATH_TO_CCXT . '" + parent + ".php';\n"

                const phpBody = [
                    '<?php',
                    '',
                    'namespace ccxt;',
                    (parent === 'Exception') ? useClause : requireClause,
                    'class ' + name + ' extends ' + parent + ' {};',
                    '',
                ].join ("\n")
                const phpFilename = './php/' + name + '.php'
                log.bright.cyan (message, phpFilename.yellow)
                fs.writeFileSync (phpFilename, phpBody)
                return "require_once PATH_TO_CCXT . '" + name + ".php';"
            }

            const phpFilename ='./ccxt.php'

            if (fs.existsSync (phpFilename)) {
                const phpErrors = intellisense (errorHierarchy, 'Exception', phpMakeErrorClassFile)
                const phpBodyIntellisense = phpErrors.join ("\n") + "\n\n"
                log.bright.cyan (message, phpFilename.yellow)
                const phpRegex = /require_once PATH_TO_CCXT \. \'BaseError\.php\'\;\n(?:require_once PATH_TO_CCXT[^\n]+\n)+\n/m
                replaceInFile (phpFilename, phpRegex, phpBodyIntellisense)
            }
        }
    }

    //-------------------------------------------------------------------------

    transpileCryptoTests () {
        const jsFile = './ts/src/test/base/test.cryptography.ts' // using ts version to avoid formatting issues
        const pyFile = './python/ccxt/test/base/test_cryptography.py'
        const phpFile = './php/test/base/test_cryptography.php'
        log.magenta ('Transpiling from', jsFile.yellow)
        let js = fs.readFileSync (jsFile).toString ()

        js = this.regexAll (js, [
            [ /\'use strict\';?\s+/g, '' ],
            [ /[^\n]+from[^\n]+\n/g, '' ],
            [ /^export default[^\n]+\n/g, '' ],
            [/^const\s+{.*}\s+=.*$/gm, ''],
            [ /function equals \([\S\s]+?return true;?\n}\n/g, '' ],
            [ /(export default .*)/g, '' ],
            [ /testCryptography/g, 'test_cryptography' ],
        ])

        let { python2Body, phpBody } = this.transpileJavaScriptToPythonAndPHP ({ js, removeEmptyLines: false })

        python2Body = this.regexAll (python2Body, [
            [ /function (\w+)\(\) \{/g, 'def $1():' ],
        ])

        const pythonHeader = [
            "",
            "import ccxt  # noqa: F402",
            "import hashlib  # noqa: F402",
            "",
            "Exchange = ccxt.Exchange",
            "hash = Exchange.hash",
            "hmac = Exchange.hmac",
            "ecdsa = Exchange.ecdsa",
            "eddsa = Exchange.eddsa",
            "safe_string = Exchange.safe_string",
            "safe_integer = Exchange.safe_integer",
            "in_array = Exchange.in_array",
            "jwt = Exchange.jwt",
            "crc32 = Exchange.crc32",
            "rsa = Exchange.rsa",
            "encode = Exchange.encode",
            "",
            "",
            "def equals(a, b):",
            "    return a == b",
            "",
        ].join ("\n")

        const phpHeader = [
            "",
            "function hash(...$args) {",
            "    return Exchange::hash(...$args);",
            "}",
            "",
            "function hmac(...$args) {",
            "    return Exchange::hmac(...$args);",
            "}",
            "",
            "function encode(...$args) {",
            "    return Exchange::encode(...$args);",
            "}",
            "",
            "function ecdsa(...$args) {",
            "    return Exchange::ecdsa(...$args);",
            "}",
            "",
            "function eddsa(...$args) {",
            "    return Exchange::eddsa(...$args);",
            "}",
            "",
            "function jwt(...$args) {",
            "    return Exchange::jwt(...$args);",
            "}",
            "",
            "function crc32(...$arg) {",
            "    return Exchange::crc32(...$arg);",
            "}",
            "",
            "function rsa(...$arg) {",
            "    return Exchange::rsa(...$arg);",
            "}",
        ].join ("\n")

        const python = this.getPythonPreamble (4) + pythonHeader + python2Body + '\n'
        const php = this.getPHPPreamble (true, 3) + phpHeader + phpBody

        if (this.buildPython) {
            log.magenta ('→', pyFile.yellow)
            overwriteSafe (pyFile, python)
        }

        if (this.buildPHP) {
            log.magenta ('→', phpFile.yellow)
            overwriteSafe (phpFile, php)

        }
    }

    // ============================================================================

    async readFilesAsync(files: string[]) {
        const promiseReadFile = promisify(fs.readFile);
        const fileArray = await Promise.all(files.map(file => promiseReadFile(file)));
        return fileArray.map( file => file.toString() );
    }

    readTsFileNames (dir: string) {
        return fs.readdirSync (dir).filter(filename => filename.endsWith('.ts')).map(filename => filename.replace('.ts', ''));
    }

    // ============================================================================

    uncamelcaseName (name: string) {
        return unCamelCase (name).replace (/\./g, '_');
    }

    // PEP8 E711/E712: ruff rejects `== None` / `== True` / `== False` and the
    // negated forms, which strict boolean conditions in TS emit routinely
    pythonPep8Comparisons (str: string) {
        return str.
            replace (/ == True/g, ' is True').
            replace (/ != True/g, ' is not True').
            replace (/ == False/g, ' is False').
            replace (/ != False/g, ' is not False').
            replace (/ == None/g, ' is None').
            replace (/ != None/g, ' is not None');
    }

    phpReplaceException (cont: string) {
        return cont.
            replace (/catch\(Exception/g, 'catch\(\\Throwable').
            replace (/catch\(\\Exception/g, 'catch\(\\Throwable');
    }

    // ============================================================================

    async transpileExchangeTests () {

        this.transpileMainTests ({
            'tsFile': './ts/src/test/tests.ts',
            'pyFileAsync': './python/ccxt/test/tests_async.py',
            'phpFileAsync': './php/test/tests_async.php',
            'pyFileSync': './python/ccxt/test/tests_sync.py',
            'phpFileSync': './php/test/tests_sync.php',
            'jsFile': './js/test/tests.js',
        });

        const baseFolders = {
            ts: './ts/src/test/Exchange/',
            tsBase: './ts/src/test/Exchange/base/',
            py: './python/ccxt/test/',
            pyBase: './python/ccxt/test/exchange/base/',
            php: './php/test/',
            phpBase: './php/test/exchange/base/',
        };

        let baseTests = fs.readdirSync (baseFolders.tsBase).filter(filename => filename.endsWith('.ts')).map(filename => filename.replace('.ts', ''));
        const exchangeTests = fs.readdirSync (baseFolders.ts).filter(filename => filename.endsWith('.ts')).map(filename => filename.replace('.ts', ''));

        // ignore throttle test for now
        baseTests = baseTests.filter (filename => filename !== 'test.throttle');
        this.createBaseInitFile(baseFolders.pyBase, baseTests);

        const tests: any[] = [];
        for (const testName of baseTests) {
            const unCamelCasedFileName = this.uncamelcaseName(testName);
            const test = {
                base: true,
                name: testName,
                tsFile: baseFolders.tsBase + testName + '.ts',
                pyFileSync: baseFolders.pyBase + unCamelCasedFileName + '.py',
                phpFileSync: baseFolders.phpBase + unCamelCasedFileName + '.php',
            };
            tests.push(test);
        }
        for (const testName of exchangeTests) {
            const unCamelCasedFileName = this.uncamelcaseName(testName);
            const test = {
                base: false,
                name: testName,
                tsFile: baseFolders.ts + testName + '.ts',
                pyFileSync: baseFolders.py + 'exchange/sync/' + unCamelCasedFileName + '.py',
                pyFileAsync: baseFolders.py + 'exchange/async/' + unCamelCasedFileName + '.py',
                phpFileSync: baseFolders.php + 'exchange/sync/' + unCamelCasedFileName + '.php',
                phpFileAsync: baseFolders.php + 'exchange/async/' + unCamelCasedFileName + '.php',
            };
            tests.push(test);
        }
        await this.transpileAndSaveExchangeTests (tests);
    }

    async baseFunctionalitiesTests () {

        const baseFolders = {
            ts: './ts/src/test/base/',
            pyAsync: './python/ccxt/test/base/',
            phpAsync: './php/test/base/',
        };

        let baseFunctionTests = fs.readdirSync (baseFolders.ts).filter(filename => filename.endsWith('.ts')).map(filename => filename.replace('.ts', ''));

        const tests: { base: boolean; name: string; tsFile: string; pyFileSync: string; phpFileSync: string }[] = [];

        for (const testName of baseFunctionTests) {
            const unCamelCasedFileName = this.uncamelcaseName(testName);
            const tsFile = baseFolders.ts + testName + '.ts';
            const tsContent = fs.readFileSync(tsFile).toString();
            if (tsContent.includes ('// NO_AUTO_TRANSPILE')) {
                continue;
            }
            const test: any = {
                base: true,
                name: testName,
                tsFile: tsFile,
                pyFileAsync : baseFolders.pyAsync  + unCamelCasedFileName + '.py',
                phpFileAsync: baseFolders.phpAsync + unCamelCasedFileName + '.php',
            };
            // Add ArrayCache imports if the test uses cache classes
            if (tsContent.includes('ArrayCache') || tsContent.includes('ArrayCacheByTimestamp') || 
                tsContent.includes('ArrayCacheBySymbolById') || tsContent.includes('ArrayCacheBySymbolBySide')) {
                test.pyHeaders = ['from ccxt.async_support.base.ws.cache import ArrayCache, ArrayCacheByTimestamp, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide  # noqa: F402'];
                test.phpHeaders = ['use ccxt\\pro\\ArrayCache;', 'use ccxt\\pro\\ArrayCacheByTimestamp;', 'use ccxt\\pro\\ArrayCacheBySymbolById;', 'use ccxt\\pro\\ArrayCacheBySymbolBySide;'];
            }
            tests.push(test);
        }
        await this.transpileAndSaveExchangeTests (tests);
    }


    createBaseInitFile (pyPath: string, tests: string[]) {
        const finalPath = pyPath + '__init__.py';
        const fileNames: string[] = tests.filter(t => t !== 'test.sharedMethods').map(test => this.uncamelcaseName(test));
        const importNames = fileNames.map(testName => `from ccxt.test.exchange.base.${testName} import ${testName} # noqa E402`)
        const baseContent = [
            '',
            this.getPythonGenerated(),
            ...importNames
        ].join('\n');

        log.magenta ('→', finalPath)
        overwriteSafe (finalPath, baseContent)
    }

    isFirstLetterUpperCase (str: string) {
        if (!str || str.length === 0) return false;
        const firstChar = str[0];
        return firstChar === firstChar.toUpperCase() && firstChar !== firstChar.toLowerCase();
    }

    transpileMainTests (files: any) {
        log.magenta ('Transpiling from', files.tsFile.yellow)
        let ts = fs.readFileSync (files.tsFile).toString ()

        ts = this.regexAll (ts, [
            [ /\'use strict\';?\s+/g, '' ],
            [ /[^\n]+require[^\n]+\n/g, '' ],
        ])

        const allDefinedFunctions = [ ...ts.matchAll (/function (.*?) \(/g)].map(m => m[1]);
        const snakeCaseFunctions = (cont: string) => {
            return this.regexAll (cont, allDefinedFunctions.map( fName => {
                return [ new RegExp ('\\b' + fName + '\\b', 'g'), unCamelCase (fName)];
            }));
        };

        const mainContent = ts;
        // let { python2, python3, php, phpAsync, className, baseClass } = this.transpileClass (mainContent);
        const parserConfig = {
            'verbose': false,
            'python':{
                'uncamelcaseIdentifiers': true,
            },
            'php':{
                'uncamelcaseIdentifiers': true,
            },
        };
        const transpiler = new astTranspiler(parserConfig);
        let fileConfig: Object[] = [
            // {
            //     language: "php",
            //     async: true
            // },
            // {
            //     language: "php",
            //     async: false
            // },
            // {
            //     language: "python",
            //     async: true
            // }
        ]
        if (this.buildPHP) {
            fileConfig = [
                {
                    language: "php",
                    async: true
                },
                {
                    language: "php",
                    async: false
                },
            ]
        }
        if (this.buildPython) {
            fileConfig = fileConfig.concat([
                {
                    language: "python",
                    async: true
                }
            ])
        }
        const transpilerResult = transpiler.transpileDifferentLanguages(fileConfig, mainContent);
        let [ phpAsync, php, python3 ] = ['', '', '']
        // let ren = [ transpilerResult[0].content, transpilerResult[1].content, transpilerResult[2].content  ];
        const fileImports = transpilerResult[0].imports

        if (transpilerResult.length == 3) { // all langs were transpiled
            phpAsync =  transpilerResult[0].content
            php = transpilerResult[1].content
            python3 = transpilerResult[2].content
        } else if (transpilerResult.length == 2) { // only  php
            phpAsync =  transpilerResult[0].content
            php = transpilerResult[1].content
        } else { // only python
            python3 = transpilerResult[0].content
        }

        // ########### PYTHON ###########
        if (this.buildPython) {
            python3 = python3.
            // remove async ccxt import
            replace (/from ccxt\.async_support(.*)/g, '').
            // add one more newline before function
            replace (/^(async def|def) (\w)/gs, '\n$1 $2').
            // camelCase walletAddress and privateKey
            replace(/\.wallet_address/g, '.walletAddress').
            replace(/\.private_key/g, '.privateKey').
            replace(/\.api_key/g, '.apiKey');

            let pythonImports: any[] = fileImports.filter(x=>x.path.includes('./tests.helpers.js'));
            pythonImports = pythonImports.map (x=> (x.name in errors || x.name === 'baseMainTestClass' || this.isFirstLetterUpperCase (x.name)) ? x.name : unCamelCase(x.name));
            const impHelper = `# -*- coding: utf-8 -*-\n\nimport asyncio\n\n\n` + 'from tests_helpers import ' + pythonImports.join (', ') + '  # noqa: F401' + '\n\n';
            let newPython = impHelper + python3;
            newPython = snakeCaseFunctions (newPython);
            newPython = this.pythonPep8Comparisons (newPython);
            overwriteSafe (files.pyFileAsync, newPython);
            this.transpilePythonAsyncToSync (files.pyFileAsync, files.pyFileSync);
            // remove 4 extra newlines
            let existingPythonWN = fs.readFileSync (files.pyFileSync).toString ();
            existingPythonWN = existingPythonWN.replace (/(\n){4}/g, '\n\n');
            overwriteSafe (files.pyFileSync, existingPythonWN);
        }


        // ########### PHP ###########
        if (this.buildPHP) {
            const phpReform = (cont: string, isAsync: boolean) => {
                // add exceptions
                let exceptions = '';
                for (const eType of Object.keys(errors)) {
                    if (cont.includes (' ' + eType)) {
                        exceptions += `use ccxt\\${eType};\n`;
                    }
                }
                const reactIncludes = isAsync ? 'use \\React\\Async;\nuse \\React\\Promise;\n' : '';
                let head = '<?php\n\n' + 'namespace ccxt;\n\n' + reactIncludes + exceptions + '\n\n\n';
                let newContent = head + cont;
                newContent = newContent.
                    replace (/use ccxt\\(async\\|)abstract\\testMainClass as baseMainTestClass;/g, '').
                    replace(/\->wallet_address/g, '->walletAddress').
                    replace(/\->private_key/g, '->privateKey').
                    replace(/\->api_key/g, '->apiKey').
                    replace (/class testMainClass/, '#[\\AllowDynamicProperties]\nclass testMainClass');
                newContent = snakeCaseFunctions (newContent);
                newContent = this.phpReplaceException (newContent);
                return newContent;
            }
            let bodyPhpAsync = phpReform (phpAsync, true);
            overwriteSafe (files.phpFileAsync, bodyPhpAsync);
            let bodyPhpSync = phpReform (php, false);
            bodyPhpSync = bodyPhpSync.replace (/(?:\\React\\)?Promise\\all/g, '');
            overwriteSafe (files.phpFileSync, bodyPhpSync);
        }
    }

    // ============================================================================

    async webworkerTranspile (allFiles: any[], fileConfig: any, parserConfig: any) {
        // create worker config
        const workerConfigArray = allFiles.map( file => {
            return {
                content: file,
                config: fileConfig
            }
        });

        // create worker
        const requestedThreads = Number (process.env.CCXT_TRANSPILE_PROCESSES);
        const maxThreads = requestedThreads > 0 ? requestedThreads : Math.max (1, Math.min (4, os.availableParallelism ()));
        const piscina = new Piscina({
            filename: resolve(__dirname, './ast-transpiler-worker.ts'),
            maxThreads,
        });

        const chunkSize = 10;
        const promises: Promise<any>[] = [];
        const now = Date.now();
        let flatResult: any[] = [];
        try {
            for (let i = 0; i < workerConfigArray.length; i += chunkSize) {
                const chunk = workerConfigArray.slice(i, i + chunkSize);
                promises.push(piscina.run({transpilerConfig:parserConfig, filesConfig:chunk}));
            }
            const workerResult = await Promise.all(promises);
            const elapsed = Date.now() - now;
            log.green ('[ast-transpiler] Transpiled', workerResult.length, 'tests in', elapsed, 'ms');
            flatResult = workerResult.flat();
        } finally {
            await piscina.destroy();
        }
        return flatResult;
    }
    // ============================================================================

    async transpileAndSaveExchangeTests (tests: any[]) {
        const parser = {
            'LINES_BETWEEN_FILE_MEMBERS': 2
        }
        let fileConfig: { language: string; async: boolean }[] = [
            // {
            //     language: "php",
            //     async: true
            // },
            // {
            //     language: "php",
            //     async: false
            // },
            // {
            //     language: "python",
            //     async: false
            // },
            // {
            //     language: "python",
            //     async: true
            // },
        ]

        if (this.buildPHP) {
            fileConfig.push({"language": "php", "async": true})
            fileConfig.push({"language": "php", "async": false})
        }


        if (this.buildPython) {
            fileConfig.push({"language": "python", "async": false})
            fileConfig.push({"language": "python", "async": true})
        }

        const parserConfig = {
            'verbose': false,
            'python':{
                'uncamelcaseIdentifiers': true,
                'parser': parser
            },
            'php':{
                'uncamelcaseIdentifiers': true,
                'parser': parser
            }
        };

        let allFiles = await this.readFilesAsync (tests.map(t => t.tsFile));

        const needsEquals = allFiles.map(file => file.includes('function equals'));

        // apply regex to every file
        allFiles = allFiles.map( file => this.regexAll (file, [
            [ /\'use strict\';?\s+/g, '' ],
            [ /\/\* eslint-disable \*\/\n*/g, '' ],
            // [ /[^\n]+from[^\n]+\n/g, '' ],
            // [ /export default\s+[^\n]+;*\n*/g, '' ],
            [ /function equals \([\S\s]+?return true;?\n}\n/g, '' ],
        ]));

        allFiles = allFiles.map( file => this.regexAll(file, this.getPreTranspilationRegexes()));

        const flatResult = await this.webworkerTranspile (allFiles, fileConfig, parserConfig);

        const exchangeCamelCaseProps = (str: string) => {
            // replace all snake_case exchange props to camelCase
            return str.
                replace (/precision_mode/g, 'precisionMode').
                replace (/network_aliases/g, 'networkAliases');
        };

        const pyFixes = (str: string, sync = false) => {
            str = str.replace (/assert\((.*)\)(?!$)/g, 'assert $1');
            str = this.pythonPep8Comparisons (str);
            if (sync) {
                // str = str.replace (/asyncio\.gather\(\*(\[.+\])\)/g, '$1');
                str = str.replace (/asyncio\.gather\(\*/g, '(');
            }
            return exchangeCamelCaseProps(str);
        }

        const phpFixes = (str: string) => {
            str = str.
                replace (/\$exchange\[\$method\]/g, '$exchange->$method').
                replace (/\$test_shared_methods\->/g, '').
                replace (/TICK_SIZE/g, '\\ccxt\\TICK_SIZE').
                replace (/Precise\->/g, 'Precise::').
                replace (/function equals(.*?)\{/g, '').
                replace (/\$ccxt->/g, '\\ccxt\\');
            str = this.phpReplaceException (str);
            return exchangeCamelCaseProps(str);
        }

        const fileSaveFunc = (path: string, content: string) => {
            log.magenta ('→', path);
            overwriteSafe (path, content);
        };

        for (let i = 0; i < flatResult.length; i++) {
            const result = flatResult[i];
            const test = tests[i];
            const isWs = test.tsFile.includes('ts/src/pro/');

            // handle different usecases regarding the conditional transpilation
            let phpAsync = ''
            let phpSync = ''

            let pythonAsync = ''
            let pythonSync = ''

            if (this.buildPHP && this.buildPython) {
                phpAsync = phpFixes(result[0].content);
                phpSync = this.transpileAsyncPHPToSyncPHP (phpFixes(result[1].content));
                pythonSync = pyFixes (result[2].content, true);
                pythonAsync = pyFixes (result[3].content);
            } else if (this.buildPHP) {
                phpAsync = phpFixes(result[0].content);
                phpSync = this.transpileAsyncPHPToSyncPHP (phpFixes(result[1].content));
            } else if (this.buildPython) {
                pythonAsync = pyFixes(result[1].content);
                // the sync flag drives the async->sync fixes (asyncio.gather unwrap);
                // omitting it here left every python-only build - the CI python lane -
                // emitting a bare asyncio.gather over non-awaitables in sync tests
                pythonSync = pyFixes(result[0].content, true);
            }

            const usesEqualsFunction = needsEquals[i];

            const imports: any[] = result[0].imports;

            const usesPrecise = imports.find(x => x.name.includes('Precise'));
            const usesNumber = pythonAsync.indexOf ('numbers.') >= 0;
            const requiredSubTests  = imports.filter(x => x.name.includes('test')).map(x => x.name);
            const usesAsyncio = pythonAsync.indexOf ('asyncio.') >= 0;

            let importedExceptionTypes = imports.filter(x => Object.keys(errors).includes(x.name)).map(x => x.name); // returns 'OnMaintenance,ExchangeNotAvailable', etc...

            const getDirLevelForPath = (langFolder: string, filePath: string, defaultDirs: number) => {
                let directoriesToPythonFile: number | undefined = undefined;
                if(filePath && filePath.includes('/' + langFolder + '/')) {
                    directoriesToPythonFile = (filePath.split('/' + langFolder + '/')[1]?.match(/\//g)?.length || defaultDirs) + 1;
                }
                return directoriesToPythonFile;
            };

            const pyDirsAmount = getDirLevelForPath('python', test.pyFileAsync || test.pyFileSync, 3);
            const phpDirsAmount = getDirLevelForPath('php', test.phpFileAsync || test.phpFileSync, 2);
            const pythonPreamble = this.getPythonPreamble(pyDirsAmount);
            // In PHP preable, for specifically WS tests, we need to avoid php namespace differences for tests, for example, if WATCH methods use ccxt\\pro, then the inlcuded non-pro test methods (like "test_trade" etc) are under ccxt, causing the purely transpiled code to have namespace conflicts specifically in PHP. so, for now, let's just leave all watch method tests under `ccxt` namespace, not `ccxt\pro`
            // let phpPreamble = this.getPHPPreamble (false, phpDirsAmount, isWs); 
            const includePath = isWs && test.base;
            const addProNs = isWs && test.base; // only for base CACHE and ORDERBOOK tests
            let phpPreamble = this.getPHPPreamble (includePath, phpDirsAmount, addProNs); 


            let pythonHeaderSync: string[] = []
            let pythonHeaderAsync: string[] = []
            let phpHeaderSync: string[] = []
            let phpHeaderAsync: string[] = []

            if (phpAsync.includes ('React\\') || phpAsync.includes ('Async\\')) {
                phpHeaderAsync.push ('use React\\Async;');
                phpHeaderAsync.push ('use React\\Promise;');
            }

            phpAsync = phpAsync.replace (/\\ccxt\\Exchange/g, '\\ccxt\\async\\Exchange').
                                replace (/\\ccxt\\coinbase/g, '\\ccxt\\async\\coinbase'); // an exclusion to base tests

            const decimalProps = [ 'DECIMAL_PLACES', 'TICK_SIZE', 'NO_PADDING', 'TRUNCATE', 'ROUND', 'ROUND_UP', 'ROUND_DOWN', 'SIGNIFICANT_DIGITS', 'PAD_WITH_ZERO', 'decimal_to_precision', 'number_to_string' ];
            for (const propName of decimalProps) {
                if (pythonAsync.includes (propName)) {
                    pythonHeaderSync.push ('from ccxt.base.decimal_to_precision import ' + propName + '  # noqa E402')
                    pythonHeaderAsync.push ('from ccxt.base.decimal_to_precision import ' + propName + '  # noqa E402')
                }
            }
            if (pythonAsync.match (/\sccxt\./)) {
                pythonHeaderSync.push ('import ccxt  # noqa: F402')
                pythonHeaderAsync.push ('import ccxt.async_support as ccxt  # noqa: F402')
            }
            if (usesNumber) {
                pythonHeaderSync.push ('import numbers  # noqa E402')
                pythonHeaderAsync.push ('import numbers  # noqa E402')
            }
            // py: json
            if (pythonAsync.includes ('json.load') || pythonAsync.includes ('json.dump')) {
                pythonHeaderSync.push ('import json  # noqa E402')
                pythonHeaderAsync.push ('import json  # noqa E402')
            }
            if (usesPrecise) {
                pythonHeaderAsync.push ('from ccxt.base.precise import Precise  # noqa E402')
                pythonHeaderSync.push ('from ccxt.base.precise import Precise  # noqa E402')
                phpHeaderAsync.push ('use \\ccxt\\Precise;')
                phpHeaderSync.push ('use \\ccxt\\Precise;')
            }
            if (usesAsyncio) {
                pythonHeaderAsync.push ('import asyncio')
            }
            if (test.pyHeaders) {
                pythonHeaderAsync = pythonHeaderAsync.concat (test.pyHeaders);
                pythonHeaderSync = pythonHeaderSync.concat (test.pyHeaders);
            }
            if (test.phpHeaders) {
                phpHeaderAsync = phpHeaderAsync.concat (test.phpHeaders);
                phpHeaderSync = phpHeaderSync.concat (test.phpHeaders);
            }

            for (const eType of importedExceptionTypes) {
                const py = `from ccxt.base.errors import ${eType}  # noqa E402`;
                pythonHeaderAsync.push (py)
                pythonHeaderSync.push (py)
            }

            for (const subTestName of requiredSubTests) {
                const snake_case = unCamelCase(subTestName);
                const isSharedMethodsImport = subTestName.includes ('SharedMethods');
                const isSameDirImport = tests.find(t => t.name === subTestName);
                const phpPrefix = isSameDirImport ? '__DIR__ . \'/' : 'PATH_TO_CCXT . \'/test/exchange/base/';
                let pySuffix = isSameDirImport ? '' : '.exchange.base';
                const isLangSpec = subTestName === 'testLanguageSpecific';

                if (isSharedMethodsImport) {
                    pythonHeaderAsync.push (`from ccxt.test.exchange.base import test_shared_methods  # noqa E402`)
                    pythonHeaderSync.push (`from ccxt.test.exchange.base import test_shared_methods  # noqa E402`)

                    // in php, we don't need to import this, as it's imported once in `tests_init.php`
                    // phpHeaderAsync.push (`include_once PATH_TO_CCXT . '/test/exchange/base/test_shared_methods.php';`)
                    // phpHeaderSync.push (`include_once PATH_TO_CCXT . '/test/exchange/base/test_shared_methods.php';`)
                } else {
                    if (test.base) {
                        const phpLangSpec =  isLangSpec ? 'language_specific/' : '';
                        phpHeaderSync.push (`include_once __DIR__ . '/${phpLangSpec}${snake_case}.php';`)
                        phpHeaderAsync.push (`include_once __DIR__ . '/${phpLangSpec}${snake_case}.php';`)
                        if (test.tsFile.includes('Exchange/base')) {
                            pythonHeaderSync.push (`from ccxt.test.exchange.base.${snake_case} import ${snake_case}  # noqa E402`)
                            pythonHeaderAsync.push (`from ccxt.test.exchange.base.${snake_case} import ${snake_case}  # noqa E402`)
                        } else {
                            const pyLangSpec =  isLangSpec ? 'language_specific.' : '';
                            pythonHeaderSync.push (`from ccxt.test.base.${pyLangSpec}${snake_case} import ${snake_case}  # noqa E402`)
                            pythonHeaderAsync.push (`from ccxt.test.base.${pyLangSpec}${snake_case} import ${snake_case}  # noqa E402`)
                        }
                    } else {
                        phpHeaderSync.push (`include_once ${phpPrefix}${snake_case}.php';`)
                        phpHeaderAsync.push (`include_once ${phpPrefix}${snake_case}.php';`)
                        pySuffix = (pySuffix === '') ? snake_case : pySuffix;
                        pythonHeaderSync.push (`from ccxt.test${pySuffix} import ${snake_case}  # noqa E402`)
                        pythonHeaderAsync.push (`from ccxt.test${pySuffix} import ${snake_case}  # noqa E402`)
                    }
                }
            }

            if (usesEqualsFunction) {
                const pyEquals = [
                    "",
                    "def equals(a, b):",
                    "    return a == b",
                ].join('\n')
                pythonHeaderSync.push(pyEquals);
                pythonHeaderAsync.push(pyEquals);
            }


            test.pythonPreambleSync = pythonPreamble + pythonCodingUtf8 + '\n\n' + pythonHeaderSync.join ('\n') + '\n\n';
            test.phpPreambleSync = phpPreamble + phpHeaderSync.join ('\n') + "\n\n";
            test.phpPreambleAsync = phpPreamble + phpHeaderAsync.join ('\n') + "\n\n";
            test.pythonPreambleAsync = pythonPreamble + pythonCodingUtf8 + '\n\n' + pythonHeaderAsync.join ('\n') + '\n\n';

            // Remove incorrect ArrayCache imports from transpiled Python code if we added the correct one in headers
            if (test.pyHeaders && test.pyHeaders.some((h: string) => h.includes('from ccxt.async_support.base.ws.cache import'))) {
                pythonSync = pythonSync.replace(/from ccxt\.base\.ws\.cache import ArrayCache[^\n]*\n/g, '');
                pythonAsync = pythonAsync.replace(/from ccxt\.base\.ws\.cache import ArrayCache[^\n]*\n/g, '');
            }

            test.phpFileSyncContent = test.phpPreambleSync + phpSync;
            test.pyFileSyncContent = test.pythonPreambleSync + pythonSync;
            test.phpFileAsyncContent = test.phpPreambleAsync + phpAsync;
            test.pyFileAsyncContent = test.pythonPreambleAsync + pythonAsync;

            if (test.phpFileAsync && this.buildPHP) fileSaveFunc (test.phpFileAsync, test.phpFileAsyncContent);
            if (test.pyFileAsync && this.buildPython) fileSaveFunc (test.pyFileAsync, test.pyFileAsyncContent);
            if (test.phpFileSync && this.buildPHP) fileSaveFunc (test.phpFileSync, test.phpFileSyncContent);
            if (test.pyFileSync && this.buildPython) fileSaveFunc (test.pyFileSync, test.pyFileSyncContent);
        }
    }

    // ============================================================================

    async transpileTests () {

        if (!shouldTranspileTests) {
            log.bright.yellow ('Skipping tests transpilation');
            return;
        }

        await this.baseFunctionalitiesTests ();

        this.transpileCryptoTests ()

        await this.transpileExchangeTests ()
    }

    // ============================================================================
    transpileExamples () {
        const parser = {
            'LINES_BETWEEN_FILE_MEMBERS': 2
        }
        const fileConfig: { language: string; async: boolean }[] = [
            {
                language: "php",
                async: true
            },
            {
                language: "python",
                async: true
            },
        ]
        const parserConfig = {
            'verbose': false,
            'python':{
                'uncamelcaseIdentifiers': true,
                'parser': parser
            },
            'php':{
                'uncamelcaseIdentifiers': true,
                'parser': parser
            },
        };
        const transpiler = new astTranspiler(parserConfig);

        const examplesBaseFolder = __dirname + '/../examples/'
        const examplesFolders = {
            ts: examplesBaseFolder +'ts/',
            js: examplesBaseFolder +'js/',
            py: examplesBaseFolder +'py/',
            php: examplesBaseFolder +'php/',
        }
        const noTranspileFlagPhrase = '// @NO_AUTO_TRANSPILE'

        const pythonPreamble = this.getPythonPreamble ().replace ('sys.path.append(root)', 'sys.path.append(root + \'/python\')'); // as main preamble is meant for derived exchange classes, the path needs to be changed
        const phpPreamble = this.getPHPPreamble ();

        const preambles = {
            phpAsync: phpPreamble,
            pyAsync: pythonPreamble,
        };

        const fileHeaders: any = {
            pyAsync: [
                "import asyncio",
                "import ccxt.async_support as ccxt  # noqa: E402",
                ""
            ],
            pyPro: [
                "import asyncio",
                "import ccxt.pro as ccxt  # noqa: E402",
                "",
                "",
                "",
            ],
            phpAsync: [
                "",
                "error_reporting(E_ALL);",
                "date_default_timezone_set('UTC');",
                "",
                "use ccxt\\Precise;",
                "use React\\Async;",
                "use React\\Promise;",
                "",
                "",
                "",
            ]
        }
        // join header arrays into strings
        for (const [key, value] of Object.entries (fileHeaders)) {
            fileHeaders[key] = (value as any).join ('\n')
        }

        // start iteration through examples folder
        const allTsExamplesFiles = fs.readdirSync (examplesFolders.ts).filter((f) => f.endsWith('.ts'));
        for (const filenameWithExtenstion of allTsExamplesFiles) {
            const tsFile = path.join (examplesFolders.ts, filenameWithExtenstion)
            let tsContent = fs.readFileSync (tsFile).toString ()
            if (!tsContent.includes (noTranspileFlagPhrase)) {
                const isCcxtPro = tsContent.indexOf ('ccxt.pro') > -1;
                log.magenta ('Transpiling from', tsFile.yellow)
                const fileName = filenameWithExtenstion.replace ('.ts', '')
                // temporary: avoid console.log with + (plos) because it may break in python.
                if (tsContent.match ('console\.log \((.*?)\\+(.*?)\);')){
                    throw new Error ('console.log with +(plus) detected in ' + tsFile + '. Please use commas or string interpolation.');
                }

                // detect all function declarations in JS, e.g. `async function Xyz (...)`)
                const allDetectedFunctionNames = [...tsContent.matchAll(/\bfunction (.*?)\(/g)].map (match => match[1].trim());

                // exec the main transpile function
                const transpiled = transpiler.transpileDifferentLanguages(fileConfig, tsContent);
                let [ phpAsyncBody, pythonAsyncBody ] = [ transpiled[0].content, transpiled[1].content  ];
                // ###### replace common (synchronity agnostic) syntaxes ######
                const fixPython = (body: string)=> {
                    return this.regexAll (body, [
                        [ /console\.log/g, 'print' ],
                        // in python import ccxt.pro as ccxt
                        [ /ccxt.pro/g, 'ccxt' ],
                        // cases like: exchange = new ccxt.binance ()
                        //[ / ccxt\.(.?)\(/g, 'ccxt.' + '$2\(' ],
                        // cases like: exchange = new ccxt['name' or name] ()
                        [ /ccxt\[(.*?)\]/g, 'getattr(ccxt, $1)'],
                        // cases like: exchange = new ccxt.pro['name' or name] ()
                        [ /ccxt.pro\[(.*?)\]/g, 'getattr(ccxt, $1)'],
                    ]);
                };
                const fixPhp = (body: string)=> {
                    const regexes = [
                        [ /\$console\->log/g, 'var_dump' ],
                        // cases like: exchange = new ccxt.pro.huobi ()
                        [  /new \$ccxt->pro->/g, 'new \\ccxt\\pro\\' ],
                        // cases like: exchange = new ccxt.huobi ()
                        [ /new \$ccxt->/g, 'new \\ccxt\\async\\' ],
                        // cases like: exchange = new ccxt['huobi' or varname] ()
                        [ /(\s*)(\$\w+)\s*=\s*new\s+\$ccxt\[([^\]]*)\]\(([^\]]*)\)/g, '$1$exchange_class = \'\\ccxt\\async\\\\\'.$3;$1$2 = new $exchange_class($4)' ],
                        // cases like: exchange = new ccxt.pro['huobi' or varname] ()
                        [ /(\s*)(\$\w+)\s*=\s*new\s+\$ccxt\\async\\pro\[([^\]]*)\]\(([^\]]*)\)/g, '$1$exchange_class = \'\\ccxt\\pro\\\\\'.$3;$1$2 = new $exchange_class($4)' ],
                        // fix cases like: async\pro->kucoin
                        [ /async\\pro->/g, 'pro\\' ],
                    ];
                    return this.regexAll (body, regexes);
                };

                const finalBodies: any = {};
                finalBodies.pyAsync = fixPython (pythonAsyncBody);
                finalBodies.phpAsync = fixPhp (phpAsyncBody);

                // specifically in python (not needed in other langs), we need add `await .close()` inside matching methods
                for (const funcNameInit of allDetectedFunctionNames) {
                    const funcName = unCamelCase (funcNameInit)
                    // match function bodies
                    const funcBodyRegex = new RegExp ('(?=def ' + funcName + '\\()(.*?)(?=\\n\\w)', 'gs');
                    // inside functions, find exchange initiations
                    finalBodies.pyAsync = finalBodies.pyAsync.replace (funcBodyRegex, function (wholeMatch: string, innerMatch: string){
                        // find inited exchanges
                        // case 1: inited with getattr
                        let matches = [ ... innerMatch.matchAll(/(\w*?) \= getattr\(ccxt,\s*(.*?)\)/g)];
                        if (matches.length === 0) {
                            // case 2: inited with direct call
                            matches = [ ... innerMatch.matchAll(/(\w*?) \= ccxt\.(.*?)\(/g)];
                        }
                        let matchedBody = innerMatch;
                        // add `await exchange.close()` to instantiated variables
                        for (const exchLineMatches of matches) {
                            // we presume all methods to be in main scope, so adding just 4 spaces
                            matchedBody = matchedBody + '    await ' + exchLineMatches[1] + '.close()\n'
                        }
                        return matchedBody;
                    });
                    // place main-scope await function calls within asyncio
                    finalBodies.pyAsync = finalBodies.pyAsync.replace (new RegExp ('await ' + funcName + '\\((.*?)\\)', 'g'), function(wholeMatch: string, innerMatch: string){ return '\nasyncio.run(' + wholeMatch.replace('await ','').trim() + ')';})
                }

                let finalPyHeaders = '';
                if (isCcxtPro) {
                    finalPyHeaders = fileHeaders.pyPro;
                } else {
                    // these are cases when transpliation happens of not specific PRO file, i.e. "example" snippets, where just "new ccxt.pro" appears
                    if (tsContent.match ('new ccxt.pro')){
                        finalPyHeaders += 'import ccxt.pro  # noqa: E402' + '\n'
                    }
                    finalPyHeaders += '\n\n'
                }
                // write files
                overwriteSafe (examplesFolders.py  + fileName + '.py', preambles.pyAsync + finalPyHeaders + finalBodies.pyAsync)
                overwriteSafe (examplesFolders.php + fileName + '.php', preambles.phpAsync + fileHeaders.phpAsync + finalBodies.phpAsync)
            }
        }
    }

    // ============================================================================

    getAllFilesRecursively(folder: string, jsFiles: string[]) {
        fs.readdirSync(folder).forEach(File => {
            const absolute = join(folder, File);
            if (fs.statSync(absolute).isDirectory()) return this.getAllFilesRecursively(absolute, jsFiles);
            else return jsFiles.push(absolute);
        });
    }

    addGeneratedHeaderToJs (jsFolder: string, force = false) {

        // add it to every .js file inside the folder
        let jsFiles: string[] = [];
        this.getAllFilesRecursively(jsFolder, jsFiles);

        jsFiles.filter(f => !f.includes(".d.ts") && !f.includes(".tsbuildinfo")).map (jsFilePath => {
            const content = fs.readFileSync (jsFilePath, 'utf8');
            if (content.indexOf (this.getJsPreamble()) === -1) {
                let contents = [
                    this.getJsPreamble(),
                    content
                ].join ("\n")
                overwriteSafe (jsFilePath, contents)
            }
        })
        log.bright.yellow ('Added JS preamble to all ', jsFiles.length + ' files.')
    }

    // ============================================================================

    missingParsers: string[] = [];
    parserMethodsMap: any;

    defineMethodParsersMap () {
        // test if developer has implemented all parse required parse methods
        this.parserMethodsMap = {
            // basic
            'fetchCurrencies': ['parseCurrency'],
            // parseOrder
            'cancelOrder': ['parseOrder'],
            'createOrder': ['parseOrder'],
            'editOrder': ['parseOrder'],
            'fetchClosedOrder': ['parseOrder'],
            'fetchOpenOrder': ['parseOrder'],
            'fetchOrder': ['parseOrder'],
            // parseOrders  (we also allow parser methods like 'fetchOrders', 'fetchOrdersByState/Status', etc..)
            'cancelAllOrders': ['parseOrders', 'fetchOrders'],
            'cancelOrders': ['parseOrders', 'fetchOrders'],
            'fetchCanceledOrders': ['parseOrders', 'fetchOrders'],
            'fetchClosedOrders': ['parseOrders', 'fetchOrders'],
            'fetchOpenOrders': ['parseOrders', 'fetchOrders'],
            'fetchOrders': ['parseOrders', 'fetchOrdersBy'],
            // parseDepositAddress/es
            'createDepositAddress': ['parseDepositAddress'],
            'fetchDepositAddress': ['parseDepositAddress'],
            'fetchDepositAddresses': ['parseDepositAddresses'],
            'fetchDepositAddressesByNetwork': ['parseDepositAddresses'],
            // ticker/s
            'fetchTicker': ['parseTicker', 'fetchTickers'],
            //     'fetchBidsAsks': ['parseTickers'], // temporarily disabled
            'fetchTickers': ['parseTicker'], // singular also allowed, because some exchanges have iteratation inside implementation
            // transaction/s  (also allow i.e. 'fetchTransactionsByType')
            'fetchDeposit': ['parseTransaction'],
            'fetchWithdrawal': ['parseTransaction'],
            'fetchDeposits': ['parseTransactions', 'fetchTransactions'],
            'fetchWithdrawals': ['parseTransactions', 'fetchTransactions'],
            'withdraw': ['parseTransaction'],
            'fetchTransactions': ['parseTransactions'],
            // rate/s
            'fetchBorrowInterest': ['parseBorrowInterest'],
            'fetchBorrowInterests': ['parseBorrowInterests'],
            'fetchBorrowRate': ['parseBorrowRate'],
            'fetchBorrowRates': ['parseBorrowRates'],
            'fetchBorrowRatesPerSymbol': ['parseBorrowRates'],
            'fetchFundingRate': ['parseFundingRate'],
            'fetchFundingRates': ['parseFundingRates'],
            // borrow & funding historyies
            'fetchBorrowRateHistory': ['parseBorrowRateHistory'],
            'fetchBorrowRateHistories': ['parseBorrowRateHistories'],
            'fetchFundingHistory': ['parseFundingHistory'],
            'fetchFundingRateHistory': ['parseFundingRateHistory'],
            'fetchFundingRateHistories': ['parseFundingRateHistories'],
            // OHLCV
            'fetchOHLCV': ['parseOHLCV'],
            'fetchIndexOHLCV': ['parseOHLCV'],
            'fetchMarkOHLCV': ['parseOHLCV'],
            'fetchPremiumIndexOHLCV': ['parseOHLCV'],
            // orderBook
            'fetchOrderBook': ['parseOrderBook'],
            'fetchOrderBooks': ['parseOrderBook'],
            //    'fetchL1OrderBooks': ['parseOrderBook'], // temporarily disabled
            'fetchL2OrderBook': ['parseOrderBook'],
            // fee/s
            'fetchTransactionFee': ['parseTransactionFee'],
            'fetchTransactionFees': ['parseTransactionFees'],
            'fetchTradingFees': ['parseTradingFee'],
            'fetchTradingFee': ['parseTradingFee'],
            // position/s
            'fetchPositionsRisk': ['parsePositionRisk'],
            'fetchPositions': ['parsePositions'],
            'fetchPosition': ['parsePosition', 'fetchPositions'],
            // trade/s
            'fetchTrades': ['parseTrades'],
            'fetchMyTrades': ['parseTrades'],
            'fetchOrderTrades': ['parseTrades'],
            // transfer/s
            'fetchTransfers': ['parseTransfers'],
            'transfer': ['parseTransfer'],
            // ledger/s
            'fetchLedger': ['parseLedgerEntries'],
            'fetchLedgerEntry': ['parseLedgerEntry'],
            // margin
            'addMargin': ['parseMarginModification'],
            'reduceMargin': ['parseMarginModification'],
            'setMargin': ['parseMarginModification'],
            // misc
            'fetchAccounts': ['parseAccount'],
            'fetchBalance': ['parseBalance'],
            'fetchLeverageTiers': ['parseLeverageTiers'],
            'fetchMarketLeverageTiers': ['parseMarketLeverageTiers'],
            'setMarginMode': ['parseMarginMode'],
            'setPositionMode': ['parsePositionMode'],
            'setLeverage': ['parseLeverageEntry'],
            'fetchTradingLimits': ['parseTradingLimits'],
            // skipped: fetchMarkets, fetchPermissions, fetchStatus, fetchTime, signIn, fetchCurrencies
        };
        this.missingParsers = [];
    }

    checkIfMethodLacksParser (className: string, methodName: string, methodContent: string) {
        if (className === 'Exchange' || className === 'BaseExchange') {
            return;
        }
        // before base class, the check is not needed
        if (!this.parserMethodsMap) {
            this.defineMethodParsersMap ();
        }
        // only check those method names, that are in the list
        if (methodName in this.parserMethodsMap) {
            // get the list of which parsers might be used for current method
            const assignedParserMethods = this.parserMethodsMap[methodName];
            // iterate and ...
            for (const parserMethod of assignedParserMethods) {
                // check if the parser method is found in the body ...
                if (methodContent.includes ('this.' + parserMethod)) {
                    // ... if found, then current method's implementation is ok, and jumpt to next method check
                    return;
                }
            }
            // if code reached here, then it means parser method was not used, so, throw error
            this.missingParsers.push (' * Missing parser method: ' + className.toUpperCase () + ' > ' + methodName + ' (): ' + assignedParserMethods.join ('/'));
        }
    }

    // ============================================================================

    async transpileEverything (force = false, child = false, prediction = false) {

        // default pattern is '.js'
        const exchanges = process.argv.slice (2).filter (x => !x.startsWith ('--'))
            // prediction-market exchanges are async-only in Python and flattened so
            // that `ccxt.prediction.<id>` IS the async class (no sync, no async_support nesting)
            , python2Folder  = prediction ? undefined : './python/ccxt/'
            , python3Folder  = prediction ? './python/ccxt/prediction/' : './python/ccxt/async_support/'
            // prediction-market exchanges are async-only in PHP and flattened so that
            // \ccxt\prediction\<id> IS the async (ReactPHP) class (no sync, no async/ nesting)
            , phpFolder      = prediction ? undefined : './php/'
            , phpAsyncFolder = prediction ? './php/prediction/' : './php/async/'
            , tsFolder = prediction ? './ts/src/prediction/' : './ts/src/'
            , jsFolder = prediction ? './js/src/prediction/' : './js/src/'
            // , options = { python2Folder, python3Folder, phpFolder, phpAsyncFolder }
            , options = { python2Folder, python3Folder, phpFolder, phpAsyncFolder, jsFolder, exchanges }

        const transpilingSingleExchange = (exchanges.length === 1); // when transpiling single exchange, we can skip some steps because this is only used for testing/debugging
        if (transpilingSingleExchange) {
            force = true; // when transpiling single exchange, we always force
        }
        if ((!transpilingSingleExchange && !child) || prediction) {
            if (this.buildPython) {
                if (python2Folder) {
                    createFolderRecursively (python2Folder)
                }
                createFolderRecursively (python3Folder)
            }

            if (this.buildPHP) {
                if (phpFolder) {
                    createFolderRecursively (phpFolder)
                }
                createFolderRecursively (phpAsyncFolder)
            }
        }

        // const classes = this.transpileDerivedExchangeFiles (tsFolder, options, pattern, force)
        this.isPrediction = prediction
        const classes = this.transpileDerivedExchangeFiles (tsFolder, options, '.ts', force, (child || !!exchanges.length))
        this.isPrediction = false

        if (classes === null) {
            log.bright.yellow ('0 files transpiled.')
            return;
        }
        if (prediction) {
            // the prediction pass only transpiles the derived exchange classes —
            // base methods, errors, tests and examples are handled by the main pass
            log.bright.green ('Transpiled prediction exchanges successfully.')
            return
        }
        if (child) {
            return
        }

        // full builds also transpile the prediction-market exchanges (ts/src/prediction/)
        if (!exchanges.length) {
            await this.transpileEverything (force, child, true)
        }

        if (!transpilingSingleExchange) {
            this.transpileBaseMethods ()

            this.transpilePredictionBaseMethods ()

            //*/

            this.transpileErrorHierarchy ()

            await this.transpileTests ()

            this.transpileExamples ()

            // this.addGeneratedHeaderToJs ('./js/')
        }

        log.bright.green ('Transpiled successfully.')
    }
}

async function parallelizeTranspiling (exchanges: string[], processes: number | string | undefined = undefined, force = false, python = false, php = false, allChildren = false) {
    const requested = Number (processes || process.env.CCXT_TRANSPILE_PROCESSES);
    const defaultProcesses = Math.max (1, Math.min (4, os.availableParallelism ()));
    const processesNum = Math.min (requested > 0 ? requested : defaultProcesses, exchanges.length);
    log.bright.green ('starting ' + processesNum + ' new processes...')
    // by default the first fork runs without --child so it also transpiles the serial
    // tail (base methods, tests, ...); pass allChildren=true when the caller runs that
    // tail itself (e.g. the C# parent overlaps it with the exchange fan-out)
    let isFirst = !allChildren
    const args: string[] = [];
    if (allChildren) {
        args.push ('--child')
    }
    if (force) {
        args.push ('--force')
    }
    if (python) {
        args.push('--python')
    }
    if (php) {
        args.push('--php')
    }
    // Wait for all forked workers to finish before returning. Previously this
    // returned immediately after spawning, which let the next shell `&&` step
    // (e.g. `tsx build/javaTranspiler.ts --ws`) run against a partially-written
    // EXCHANGES_FOLDER — the WS filter then picked up only the handful of REST
    // files that had landed and emitted pro/* for only those exchanges (the
    // rest were missing from the JAR at runtime → ClassNotFoundException in CI).
    const childPromises: Promise<void>[] = [];
    for (let i = 0; i < processesNum; i ++) {
        const toProcess = exchanges.filter ((_, index) => index % processesNum === i)
        const child = fork (process.argv[1], toProcess.concat (args))
        childPromises.push (new Promise<void> ((resolve, reject) => {
            child.on ('exit', (code) => {
                if (code === 0 || code === null) {
                    resolve ()
                } else {
                    reject (new Error ('transpile worker exited with code ' + code))
                }
            })
            child.on ('error', (err) => reject (err))
        }));
        if (isFirst) {
            args.push ('--child');
            isFirst = false
        }
    }
    await Promise.all (childPromises);
}

function isMainEntry(metaUrl: any) {
    // https://exploringjs.com/nodejs-shell-scripting/ch_nodejs-path.html#detecting-if-module-is-main
    if (metaFileUrl.startsWith('file:')) {
        const modulePath = url.fileURLToPath(metaUrl);
        if (process.argv[1] === modulePath) {
            return true;
        }
        // when called without .js extension
        if (process.argv[1] === modulePath.replace('.js','')) {
            return true;
        }
    }
    return false;
}

// ============================================================================
if (isMainEntry(metaFileUrl)) {
    const transpiler = new Transpiler ()
    const test = process.argv.includes ('--test') || process.argv.includes ('--tests')
    const errors = process.argv.includes ('--error') || process.argv.includes ('--errors')
    const child = process.argv.includes ('--child')
    const force = process.argv.includes ('--force')
    const addJsHeaders = process.argv.includes ('--js-headers')
    const multiprocess = process.argv.includes ('--multiprocess') || process.argv.includes ('--multi')
    const baseClassOnly = process.argv.includes ('--baseClass')
    const baseTestsOnly = process.argv.includes ('--baseTests')

    shouldTranspileTests = process.argv.includes ('--noTests') ? false : true

    const phpOnly = process.argv.includes ('--php');
    if (phpOnly) {
        transpiler.buildPython = false // it's easier to handle the language to build this way instead of doing something like (build python only)
    }
    const pyOnly = process.argv.includes ('--python');
    if (pyOnly) {
        transpiler.buildPHP = false
    }

    if (!child && !multiprocess) {
        log.bright.green ({ force })
    }

    if (baseClassOnly) {
        transpiler.transpileBaseMethods ()
        transpiler.transpilePredictionBaseMethods ()
    } else if (baseTestsOnly) {
        (async () => {
            await transpiler.baseFunctionalitiesTests ()
            transpiler.transpileCryptoTests ()
        })()
    } else if (test) {
        (async () => {
            await transpiler.transpileTests ()
        })()
    } else if (errors) {
        transpiler.transpileErrorHierarchy ()
    } else if (multiprocess) {
        (async () => {
            await parallelizeTranspiling (exchangeIds, process.env.CCXT_TRANSPILE_PROCESSES, force, pyOnly, phpOnly)
            // the prediction exchanges are few — transpile them serially after the workers finish
            await transpiler.transpileEverything (force, false, true)
        })()
    } else if (addJsHeaders) {
        transpiler.addGeneratedHeaderToJs ('./js/')
    } else {
        (async () => {
            // --prediction transpiles the given exchange(s) from ts/src/prediction/; bare
            // prediction-only ids (e.g. `transpile.ts kalshi`) auto-route there so scoped
            // CI steps don't need to know the namespace
            const cliExchanges = process.argv.slice (2).filter (x => !x.startsWith ('--'))
            const allArePredictionOnly = cliExchanges.length > 0 && cliExchanges.every (x => exchangesPredictionIds.includes (x) && !exchangeIds.includes (x))
            const prediction = process.argv.includes ('--prediction') || allArePredictionOnly
            await transpiler.transpileEverything (force, child, prediction)
        })()
    }

} else { // if required as a module

    // do nothing
}

// ============================================================================

export {
    Transpiler,
    parallelizeTranspiling,
    isMainEntry,
    isTranspileNeeded,
    filterDirtyExchangeFiles,
    isStageUpToDate,
    skipUpToDateStage,
    testStageInputs
}
