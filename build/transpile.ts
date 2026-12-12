// ---------------------------------------------------------------------------
// Usage: npm run transpile
// ---------------------------------------------------------------------------

import fs from 'fs'
import path from 'path'
import log from 'ololog'
import ansi from 'ansicolor'
import { promisify } from 'util'
import errors from "../ts/src/base/errors.js"
import { unCamelCase } from "../ts/src/base/functions.js"
import Exchange from '../ts/src/base/Exchange.js'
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


import { Transpiler as astTranspiler } from 'ast-transpiler';
import {
    createIRProgram,
    lowerSourceFile,
    PythonPrinter,
    PhpPrinter,
    type IRProgramContext,
} from './ir/index.js';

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

    getPreTranspilationRegexes () {
        // here are regexes for common language functions, which might have uniform behavior across all other langs, except JS. so, we apply JS-specific modification, during pre-transpilation process
        // by this way (to edit JS only behavior), we avoid the necessity of language-specific placeholder methods across different langs' base classes
        return [
            [ /exchange.jsonStringifyWithNull/g, 'JSON.stringify' ],
        ];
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

    getBaseClass () {
        return new Exchange ()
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

    // ========================================================================

    transpileAsyncPHPToSyncPHP (php: string) {

        // remove yield from php body
        return this.regexAll (php, this.getPHPSyncRegexes ())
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

    getClassDeclarationMatches (contents: string) {
        return contents.match (/^export \s*(?:default)?\s*class\s+([\S]+)(?:\s+extends\s+([\S]+))?\s+{([\s\S]+?)^};*/m)
    }

    // ------------------------------------------------------------------------

    // ========================================================================
    // Unified Typed-IR PHP / Python exchange & base transpilation

    private readonly irPythonPrinter = new PythonPrinter ();
    private readonly irPhpPrinter = new PhpPrinter ();

    extractSkeletonImportedTypes (skelPath: string): Set<string> {
        const head = fs.readFileSync (skelPath, 'utf8').split ('# METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT')[0];
        const out = new Set<string> ();
        for (const m of head.matchAll (/^from\s+ccxt\.base\.types\s+import\s+(?:\(([\s\S]*?)\)|([^\n#]+))/gm)) {
            const list = (m[1] ?? m[2] ?? '').replace (/#[^\n]*/g, '');
            for (const part of list.split (',')) {
                const name = part.trim ().split (/\s+as\s+/).pop ()?.trim ();
                if (name) {
                    out.add (name);
                }
            }
        }
        return out;
    }

    replaceAfterDelimiter (filePath: string, delimiterLine: string, replacementBody: string) {
        const contents = fs.readFileSync (filePath, 'utf8');
        const idx = contents.indexOf (delimiterLine);
        if (idx === -1) {
            throw new Error ('replaceAfterDelimiter: delimiter not found in ' + filePath);
        }
        overwriteFile (filePath, contents.slice (0, idx + delimiterLine.length) + replacementBody);
    }

    transpileClassIR (tsPath: string, contents: string, irCtx: IRProgramContext, options: any) {
        const resolvedPath = path.resolve (tsPath);
        const sf = irCtx.program.getSourceFile (resolvedPath) ?? irCtx.program.getSourceFile (tsPath);
        if (!sf) {
            throw new Error ('transpileClassIR: source file not found in IR program: ' + tsPath);
        }
        const normalized = resolvedPath.replace (/\\/g, '/');
        const isWs = normalized.includes ('/pro/');
        const isPrediction = this.isPrediction || normalized.includes ('/prediction/');
        const mod = lowerSourceFile (sf, irCtx.checker, {
            strict: true,
            isWs,
            isPrediction,
        });
        const primary = mod.classes[0];
        const fallbackMatches = primary ? null : (this.getClassDeclarationMatches (contents) as any);
        const className = primary?.name ?? fallbackMatches[1];
        const baseClass = primary?.superClass ?? fallbackMatches[2];
        if (process.argv.includes ('--check-parsers')) {
            if (primary) {
                for (const m of primary.methods) {
                    this.checkIfMethodLacksParser (className, m.name, sf.text.slice (m.span.start, m.span.end));
                }
            }
            if (this.missingParsers.length) {
                log.magenta (this.missingParsers.join ('\n'));
                process.exit (1);
            }
        }
        const { python2Folder, python3Folder, phpFolder, phpAsyncFolder } = options;
        const phpNsOverride = (isWs && isPrediction) ? 'ccxt\\prediction\\pro' : undefined;
        return {
            python2: (this.buildPython && python2Folder)
                ? this.irPythonPrinter.printModule (mod, { async: false })
                : '',
            python3: (this.buildPython && python3Folder)
                ? this.irPythonPrinter.printModule (mod, { async: true })
                : '',
            php: (this.buildPHP && phpFolder)
                ? this.irPhpPrinter.printModule (mod, { async: false, ...(phpNsOverride ? { namespace: phpNsOverride } : {}) })
                : '',
            phpAsync: (this.buildPHP && phpAsyncFolder)
                ? this.irPhpPrinter.printModule (mod, { async: true, ...(phpNsOverride ? { namespace: phpNsOverride } : {}) })
                : '',
            className,
            baseClass,
        };
    }

    // ========================================================================

    transpileDerivedExchangeFile (tsFolder: string, filename: string, options: any, force = false, irCtx: IRProgramContext | null = null, preloadedContents: string | null = null) {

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
            const python3Mtime: number  = python3Folder  ? (fs.existsSync (python3Path)  ? fs.statSync (python3Path).mtime.getTime ()  : 0) : 0
            const phpAsyncMtime: number = phpAsyncFolder ? (fs.existsSync (phpAsyncPath) ? fs.statSync (phpAsyncPath).mtime.getTime () : 0) : 0
            const phpMtime: number      = phpPath        ? (fs.existsSync (phpPath)      ? fs.statSync (phpPath).mtime.getTime ()      : 0) : 0

            const needsTranspile = force ||
                (this.buildPython && python3Folder  && (tsMtime > python3Mtime))  ||
                (this.buildPHP    && phpFolder      && (tsMtime > phpMtime))      ||
                (this.buildPHP    && phpAsyncFolder && (tsMtime > phpAsyncMtime)) ||
                (this.buildPython && python2Folder  && (tsMtime > python2Mtime));

            if (needsTranspile) {
                const activeCtx = irCtx ?? createIRProgram ([ tsPath ]);
                const transpiled = this.transpileClassIR (tsPath, contents, activeCtx, options);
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
        const irCtx = dirtyPaths.length > 0 ? createIRProgram (dirtyPaths) : null;
        const classNames = prepared.map ((entry: any) => this.transpileDerivedExchangeFile (tsFolder, entry.file, options, force, irCtx, entry.contents));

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

    transpileBaseMethods () {
        const delimiter = 'METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT'
        const contents = fs.readFileSync (baseExchangeJsFile, 'utf8')
        if (contents.indexOf ('// ' + delimiter) === -1) {
            return
        }
        log.magenta ('Transpiling from', baseExchangeJsFile.yellow)
        const resolvedBase = path.resolve (baseExchangeJsFile)
        const { program, checker } = createIRProgram ([ resolvedBase ])
        const sf = program.getSourceFile (resolvedBase) ?? program.getSourceFile (baseExchangeJsFile)
        if (!sf) {
            throw new Error ('transpileBaseMethods: source file not found: ' + baseExchangeJsFile)
        }
        const mod = lowerSourceFile (sf, checker, { strict: true, minStartPos: sf.text.indexOf (delimiter) })
        const skipEx = new Set ([ 'loadOrderBook' ])

        const pythonDelimiter = '# ' + delimiter + '\n'
        const phpDelimiter = '// ' + delimiter + '\n'
        const python2File = './python/ccxt/base/exchange.py'
        const python3File = './python/ccxt/async_support/base/exchange.py'
        const phpFile = './php/Exchange.php'
        const phpAsyncFile = './php/async/Exchange.php'

        if (this.buildPython) {
            const syncAllowed = this.extractSkeletonImportedTypes (python2File)
            const asyncAllowed = this.extractSkeletonImportedTypes (python3File)
            const python2 = this.irPythonPrinter.printClassMethods (mod, 'BaseExchange', { async: false, skipParameterizedReturnTypes: true, allowedTypes: syncAllowed })
            const python2Ex = this.irPythonPrinter.printClassMethods (mod, 'Exchange', { async: false, skipParameterizedReturnTypes: true, skipMethods: skipEx, allowedTypes: syncAllowed })
            const python3Async = this.irPythonPrinter.printClassMethods (mod, 'BaseExchange', { async: true, skipParameterizedReturnTypes: true, asyncOnly: true, allowedTypes: asyncAllowed })
            const python3AsyncEx = this.irPythonPrinter.printClassMethods (mod, 'Exchange', { async: true, skipParameterizedReturnTypes: true, skipMethods: skipEx, asyncOnly: true, allowedTypes: asyncAllowed })
            log.magenta ('→', python2File.yellow)
            this.replaceAfterDelimiter (python2File, pythonDelimiter, '\n' + python2.join ('\n\n') + '\n\n\nclass Exchange(BaseExchange):\n\n' + python2Ex.join ('\n\n') + '\n')
            log.magenta ('→', python3File.yellow)
            this.replaceAfterDelimiter (python3File, pythonDelimiter, '\n' + python3Async.join ('\n\n') + '\n\n\nclass Exchange(BaseExchange):\n\n' + python3AsyncEx.join ('\n\n') + '\n')
        }

        if (this.buildPHP) {
            const php = this.irPhpPrinter.printClassMethods (mod, 'BaseExchange', { async: false, skipParameterizedReturnTypes: true })
            const phpEx = this.irPhpPrinter.printClassMethods (mod, 'Exchange', { async: false, skipParameterizedReturnTypes: true, skipMethods: skipEx })
            const phpAsync = this.irPhpPrinter.printClassMethods (mod, 'BaseExchange', { async: true, skipParameterizedReturnTypes: true })
            const phpAsyncEx = this.irPhpPrinter.printClassMethods (mod, 'Exchange', { async: true, skipParameterizedReturnTypes: true, skipMethods: skipEx })
            log.magenta ('→', phpFile.yellow)
            this.replaceAfterDelimiter (phpFile, phpDelimiter, '\n' + php.join ('\n\n') + '\n}\n\nclass Exchange extends BaseExchange {\n\n' + phpEx.join ('\n\n') + '\n}\n')
            log.magenta ('→', phpAsyncFile.yellow)
            this.replaceAfterDelimiter (phpAsyncFile, phpDelimiter, '\n' + phpAsync.join ('\n\n') + '\n}\n\nclass Exchange extends BaseExchange {\n\n' + phpAsyncEx.join ('\n\n') + '\n}\n')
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
        const resolvedPred = path.resolve (predictionBaseFile)
        const { program, checker } = createIRProgram ([ resolvedPred ])
        const sf = program.getSourceFile (resolvedPred) ?? program.getSourceFile (predictionBaseFile)
        if (!sf) {
            throw new Error ('transpilePredictionBaseMethods: source file not found: ' + predictionBaseFile)
        }
        const mod = lowerSourceFile (sf, checker, { strict: true, minStartPos: sf.text.indexOf (delimiter) })

        const pythonDelimiter = '# ' + delimiter + '\n'
        const phpDelimiter = '// ' + delimiter + '\n'
        const python3File = './python/ccxt/async_support/base/prediction_exchange.py'
        const phpAsyncFile = './php/prediction/PredictionExchange.php'

        if (this.buildPython) {
            const predAllowed = this.extractSkeletonImportedTypes (python3File)
            const python3 = this.irPythonPrinter.printClassMethods (mod, 'PredictionExchange', { async: true, skipParameterizedReturnTypes: true, allowedTypes: predAllowed })
            log.magenta ('→', python3File.yellow)
            this.replaceAfterDelimiter (python3File, pythonDelimiter, '\n' + python3.join ('\n\n') + '\n')
        }

        if (this.buildPHP) {
            const phpAsync = this.irPhpPrinter.printClassMethods (mod, 'PredictionExchange', { async: true, skipParameterizedReturnTypes: true })
            log.magenta ('→', phpAsyncFile.yellow)
            this.replaceAfterDelimiter (phpAsyncFile, phpDelimiter, '\n' + phpAsync.join ('\n\n') + '\n}\n')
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

        const message = 'Transpiling error hierachy →'
        const root = errorHierarchy['BaseError']

        function formatPyDict (obj: Record<string, any>, indent = 0): string {
            const entries = Object.entries (obj)
            if (entries.length === 0) {
                return '{}'
            }
            const pad = '    '.repeat (indent + 1)
            const closePad = '    '.repeat (indent)
            const lines = entries.map (([ k, v ]) => `${pad}'${k}': ${formatPyDict (v, indent + 1)},`)
            return `{\n${lines.join ('\n')}\n${closePad}}`
        }

        const pythonHeader = [
            '# ----------------------------------------------------------------------------',
            '',
            '# PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:',
            '# https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code',
            '# EDIT THE CORRESPONDENT .ts FILE INSTEAD',
            '',
        ].join ('\n')
        const python3Body = pythonHeader + '\nerror_hierarchy = ' + formatPyDict (errorHierarchy)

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
        const tsFile = './ts/src/test/base/test.cryptography.ts'
        const pyFile = './python/ccxt/test/base/test_cryptography.py'
        const phpFile = './php/test/base/test_cryptography.php'
        log.magenta ('Transpiling from', tsFile.yellow)

        const absTsFile = path.resolve (tsFile)
        const irCtx = createIRProgram ([ absTsFile ])
        const sf = irCtx.program.getSourceFile (absTsFile)
        if (!sf) {
            throw new Error (`[ir] SourceFile not found in TS6 program: ${absTsFile}`)
        }
        const rawMod = lowerSourceFile (sf, irCtx.checker, { strict: false })
        const mod = { ...rawMod, functions: rawMod.functions.filter ((fn) => fn.name !== 'equals') }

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
            "",
            "",
        ].join ("\n")

        if (this.buildPython) {
            const pythonBody = this.irPythonPrinter.printModule (mod, { async: false, includeHeader: false, includeImports: false })
            const python = this.getPythonPreamble (4) + pythonHeader + pythonBody
            log.magenta ('→', pyFile.yellow)
            overwriteSafe (pyFile, python)
        }

        if (this.buildPHP) {
            const phpBody = this.irPhpPrinter.printModule (mod, { async: false, includeHeader: false, includeImports: false })
            const php = this.getPHPPreamble (true, 3) + phpHeader + phpBody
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
