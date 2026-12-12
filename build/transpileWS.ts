// ---------------------------------------------------------------------------
// Usage: npm run transpileWs
// ---------------------------------------------------------------------------

import fs from 'fs';
import log from 'ololog';
import ansi  from 'ansicolor'
import {
    replaceInFile,
    createFolderRecursively,
} from './fsLocal.js';
import Exchange from '../js/src/base/Exchange.js';
import {  Transpiler, parallelizeTranspiling, isMainEntry } from './transpile.js';

const exchanges = JSON.parse (fs.readFileSync("./exchanges.json", "utf8"));

ansi.nice
// ============================================================================

class CCXTProTranspiler extends Transpiler {

    getBaseClass () {
        return new Exchange ()
    }

    sortExchangeCapabilities (code) {
        return false
    }

    exportTypeScriptClassNames (file, classes) {

        log.bright.cyan ('Exporting WS TypeScript class names →', file.yellow)

        const commonImports = [
            '        export const exchanges: string[]',
            '        class Exchange  extends ExchangePro {}'
        ]

        const replacements = [
            {
                file:file,
                regex: /\n\n\s+export\snamespace\spro\s{\n\s+[\s\S]+}/,
                replacement: "\n\n    export namespace pro {\n" + commonImports.join('\n') + '\n' + Object.keys (classes).map (className => {
                    return '        class ' + className + ' extends Exchange {}'
                }).join ("\n") + "\n    }\n}"
            }
        ]

        replacements.forEach (({ file, regex, replacement }) => {
            replaceInFile (file, regex, replacement)
        })

    }

    // -----------------------------------------------------------------------
    wsTestsDirectories = {
        ts: './ts/src/pro/test/',
        py: './python/ccxt/pro/test/',
        php: './php/pro/test/',
    };

    transpileWsTests (){
        this.transpileWsCacheTest();
        this.transpileWsOrderBookTest();
        this.transpileWsExchangeTests();
    }

    transpileWsExchangeTests () {
        const wsCollectedTests: Object[] = [];
        for (const currentFolder of ['Exchange/']) {
            const fileNames = this.readTsFileNames(this.wsTestsDirectories.ts + currentFolder);
            for (const testName of fileNames) {
                const testNameUncameled = this.uncamelcaseName(testName);
                const test = {
                    base: false,
                    name: testName,
                    tsFile: this.wsTestsDirectories.ts + currentFolder + testName + '.ts',
                    pyFileAsync: this.wsTestsDirectories.py + currentFolder + testNameUncameled + '.py',
                    phpFileAsync: this.wsTestsDirectories.php + currentFolder + testNameUncameled + '.php',
                };
                wsCollectedTests.push(test);
            }
        }

        this.transpileAndSaveExchangeTests (wsCollectedTests);
    }

    arrayEqualFunctionForPhp = (
        `function equals($a, $b) {` +
        `\n   return json_encode($a) === json_encode($b);` +
        `\n}`+
        '\n'
    );

    arrayEqualFunctionForPy = (
        `def equals(a, b):`+
        `\n    return a == b`+
        '\n'
    );

    transpileWsOrderBookTest() {
        const currentFolder = 'base/';
        const testName = 'test.orderBook';
        const testNameUncameled = this.uncamelcaseName(testName);
        const test = {
            base: true,
            name: testName,
            tsFile: this.wsTestsDirectories.ts + currentFolder + testName + '.ts',
            pyFileSync: this.wsTestsDirectories.py + currentFolder + testNameUncameled + '.py',
            pyHeaders: ['\n', 'from ccxt.async_support.base.ws.order_book import OrderBook, IndexedOrderBook, CountedOrderBook  # noqa: F402', '\n', '\n'],
            phpHeaders: [],
            phpFileSync: this.wsTestsDirectories.php + currentFolder + testNameUncameled + '.php',
        };
        this.transpileAndSaveExchangeTests ([test]);
    }

    transpileWsCacheTest() {
        const currentFolder = 'base/';
        const testName = 'test.cache';
        const testNameUncameled = this.uncamelcaseName(testName);
        const test = {
            base: true,
            name: testName,
            tsFile: this.wsTestsDirectories.ts + currentFolder + testName + '.ts',
            pyFileSync: this.wsTestsDirectories.py + currentFolder + testNameUncameled + '.py',
            pyHeaders: ['from ccxt.async_support.base.ws.cache import ArrayCache, ArrayCacheByTimestamp, ArrayCacheBySymbolById, ArrayCacheByOutcomeById, ArrayCacheBySymbolBySide  # noqa: F402', '\n', '\n'],
            phpHeaders: [],
            phpFileSync: this.wsTestsDirectories.php + currentFolder + testNameUncameled + '.php',
        };
        this.transpileAndSaveExchangeTests ([test]);
    }

    // -----------------------------------------------------------------------

    async transpileEverything (force = false, child = false, prediction = false) {

        // prediction WS methods now live in the REST prediction classes (no ts/src/prediction/pro)
        if (prediction && !fs.existsSync ('./ts/src/prediction/pro')) {
            return;
        }

        // default pattern is '.js'
        // const [ /* node */, /* script */, pattern ] = process.argv.filter (x => !x.startsWith ('--'))
        const exchanges = process.argv.slice (2).filter (x => !x.startsWith ('--'))
            // , python2Folder = './python/ccxtpro/', // CCXT Pro does not support Python 2
            , python3Folder = prediction ? './python/ccxt/prediction/pro/' : './python/ccxt/pro/'
            , phpAsyncFolder = prediction ? './php/prediction/pro/' : './php/pro/'
            , jsFolder = prediction ? './js/src/prediction/pro/' : './js/src/pro/'
            , tsFolder = prediction ? './ts/src/prediction/pro/' : './ts/src/pro/'
            , options = { /* python2Folder, */ python3Folder, phpAsyncFolder, jsFolder, exchanges }

         const transpilingSingleExchange = (exchanges.length === 1); // when transpiling single exchange, we can skip some steps because this is only used for testing/debugging
        if (transpilingSingleExchange) {
            force = true; // when transpiling single exchange, we always force
        }
            // createFolderRecursively (python2Folder)
        if (!transpilingSingleExchange || prediction) {
            if (this.buildPython) {
                createFolderRecursively (python3Folder)
            }
            if (this.buildPHP) {
                createFolderRecursively (phpAsyncFolder)
            }
        }

        this.isPrediction = prediction
        const classes = this.transpileDerivedExchangeFiles (tsFolder, options, '.ts', force, child || exchanges.length)
        this.isPrediction = false

        if (prediction) {
            // the prediction pass only transpiles the derived ws exchange classes
            log.bright.green ('Transpiled prediction ws exchanges successfully.')
            return
        }

        if (transpilingSingleExchange) {
            return;
        }

        // full builds also transpile the prediction-market ws exchanges (ts/src/prediction/pro/)
        if (!exchanges.length) {
            await this.transpileEverything (force, child, true)
        }

        this.transpileWsTests ()

        if (child) {
            return
        }

        if (classes === null) {
            log.bright.yellow ('0 files transpiled.')
            return;
        }

        //*/

        // this.transpileErrorHierarchy ({ tsFilename })

        log.bright.green ('Transpiled successfully.')
    }
}

// ============================================================================
// main entry point
if (isMainEntry(import.meta.url)) { // called directly like `node module`
    const transpiler = new CCXTProTranspiler ()
    const test = process.argv.includes ('--test') || process.argv.includes ('--tests');
    const force = process.argv.includes ('--force')
    const multiprocess = process.argv.includes ('--multiprocess') || process.argv.includes ('--multi')
    const child = process.argv.includes ('--child')

    const pythonOnly = process.argv.includes ('--python');
    const phpOnly = process.argv.includes ('--php');
    if (phpOnly) {
        transpiler.buildPython = false // it's easier to handle the language to build this way instead of doing something like (build python only)
    }
    if (pythonOnly) {
        transpiler.buildPHP = false
    }
    if (!child && !multiprocess) {
        log.bright.green ('isForceTranspile', force)
    }
    if (test) {
        transpiler.transpileWsTests ()
    }
    else if (multiprocess) {
        (async () => {
            await parallelizeTranspiling (exchanges.ws, process.env.CCXT_TRANSPILE_PROCESSES, force, pythonOnly, phpOnly)
            // the prediction ws exchanges are few — transpile them serially after the workers finish
            await transpiler.transpileEverything (force, false, true)
        })()
    } else {
        (async () => {
            // --prediction transpiles the given exchange(s) from ts/src/prediction/pro/
            const prediction = process.argv.includes ('--prediction')
            await transpiler.transpileEverything (force, child, prediction)
        })()
    }

} else {

    // do nothing if required as a module
}

// ============================================================================

export default CCXTProTranspiler
