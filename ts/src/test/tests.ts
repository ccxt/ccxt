// ----------------------------------------------------------------------------

import assert from 'assert';
import { Exchange } from '../../ccxt.js';
import type { Bool, Currencies, Dict, List, NullableDict, Str, Strings } from '../base/types.js';

import {
    // errors
    AuthenticationError,
    NotSupported,
    InvalidProxySettings,
    ExchangeNotAvailable,
    OperationFailed,
    OnMaintenance,
    // shared
    getCliArgValue,
    //
    getRootDir,
    isSync,
    dump,
    jsonParse,
    jsonStringify,
    convertAscii,
    ioFileExists,
    ioFileRead,
    ioDirRead,
    callMethod,
    callMethodSync,
    callExchangeMethodDynamically,
    callExchangeMethodDynamicallySync,
    getRootException,
    exceptionMessage,
    exitScript,
    getExchangeProp,
    setExchangeProp,
    initExchange,
    getTestFilesSync,
    getTestFiles,
    setFetchResponse,
    setFetchResponseByUrl,
    setupWsMockTransport,
    injectWsMessage,
    rejectPendingWsFutures,
    wsClientHasPendingFutures,
    markWsTestCompleted,
    isWsTestCompleted,
    getWsSentMessages,
    isNullValue,
    close,
    getEnvVars,
    getLang,
    getExt,
    isWindows,
    isLinux,
    isAmd64,
} from './tests.helpers.js';

class testMainClass {
    idTests: boolean = false;
    requestTestsFailed: boolean = false;
    responseTestsFailed: boolean = false;
    staticWsTestsFailed: boolean = false;
    requestTests: boolean = false;
    wsTests: boolean = false;
    staticWsTests: boolean = false;
    responseTests: boolean = false;
    predictionTests: boolean = false;
    info: boolean = false;
    verbose: boolean = false;
    debug: boolean = false;
    privateTest: boolean = false;
    privateTestOnly: boolean = false;
    loadKeys: boolean = false;
    sandbox: boolean = false;
    onlySpecificTests: string[] = [];
    skippedSettingsForExchange = {};
    skippedMethods: any = {};
    checkedPublicTests: any = {};
    testFiles: any = {};
    publicTests = {};
    ext: string = "";
    lang: string = "";
    proxyTestFileName = "proxies";

    parseCliArgsAndProps () {
        this.responseTests = getCliArgValue ('--responseTests') || getCliArgValue ('--response');
        this.idTests = getCliArgValue ('--idTests');
        this.requestTests = getCliArgValue ('--requestTests') || getCliArgValue ('--request');
        this.info = getCliArgValue ('--info');
        this.verbose = getCliArgValue ('--verbose');
        this.debug = getCliArgValue ('--debug');
        this.privateTest = getCliArgValue ('--private');
        this.privateTestOnly = getCliArgValue ('--privateOnly');
        this.sandbox = getCliArgValue ('--sandbox');
        this.loadKeys = getCliArgValue ('--loadKeys');
        this.wsTests = getCliArgValue ('--ws');
        this.staticWsTests = getCliArgValue ('--wsTests');
        // when set, static request/response tests are read from the static/<type>/prediction/ subfolder
        this.predictionTests = getCliArgValue ('--prediction');

        this.lang = getLang ();
        this.ext = getExt ();
    }

    async init (exchangeId: any, symbolArgv: any, methodArgv: any) {
        try {
            await this.initInner (exchangeId, symbolArgv, methodArgv);
        } catch (e) {
            dump ('[TEST_FAILURE]'); // tell run-tests.js this is failure
            throw e;
        }
        return true;
    }

    async initInner (exchangeId: any, symbolArgv: any, methodArgv: any) {
        this.parseCliArgsAndProps ();

        if (this.requestTests && this.responseTests) {
            await this.runStaticRequestTests (exchangeId, symbolArgv);
            await this.runStaticResponseTests (exchangeId, symbolArgv);
            return true;
        }
        if (this.responseTests) {
            await this.runStaticResponseTests (exchangeId, symbolArgv);
            return true;
        }
        if (this.staticWsTests) {
            await this.runStaticWsTests (exchangeId, symbolArgv);
            return true;
        }
        if (this.requestTests) {
            await this.runStaticRequestTests (exchangeId, symbolArgv); // symbol here is the testname
            return true;
        }
        if (this.idTests) {
            await this.runBrokerIdTests ();
            return true;
        }
        const newLine = "\n";
        dump (newLine + '' + newLine + '' + '[INFO] TESTING ', this.ext, { 'exchange': exchangeId, 'symbol': symbolArgv, 'method': methodArgv, 'isWs': this.wsTests, 'useProxy': getCliArgValue ('--useProxy') }, newLine);
        const exchangeArgs = {
            'verbose': this.verbose,
            'debug': this.debug,
            'enableRateLimit': true,
            'timeout': 30000,
        };
        const exchange = initExchange (exchangeId, exchangeArgs, this.wsTests);
        setExchangeProp (exchange, 'fetchHistoryCacheSize', 5);
        if (exchange.alias) {
            dump (this.addPadding ("[INFO] skipping alias", 25));
            exitScript (0);
        }
        await this.importFiles (exchange);
        // ensure test files are found & filled
        assert (Object.keys (this.testFiles).length > 0, 'Test files were not loaded');
        this.expandSettings (exchange);
        this.checkIfSpecificTestIsChosen (methodArgv);
        await this.startTest (exchange, symbolArgv);
        exitScript (0); // needed to be explicitly finished for WS tests
        return true; // required for c#
    }

    checkIfSpecificTestIsChosen (methodArgv: any) {
        if (methodArgv !== undefined) {
            const testFileNames = Object.keys (this.testFiles);
            const possibleMethodNames = methodArgv.split (','); // i.e. `test.ts binance fetchBalance,fetchDeposits`
            if (possibleMethodNames.length >= 1) {
                for (let i = 0; i < testFileNames.length; i++) {
                    const testFileName = testFileNames[i];
                    for (let j = 0; j < possibleMethodNames.length; j++) {
                        let methodName = possibleMethodNames[j];
                        methodName = methodName.replace ('()', '');
                        if (testFileName === methodName) {
                            this.onlySpecificTests.push (testFileName);
                        }
                    }
                }
            }
        }
    }

    async importFiles (exchange: Exchange) {
        const properties = Object.keys (exchange.has);
        properties.push ('loadMarkets');
        properties.push ('afterConstruct');
        if (isSync ()) {
            this.testFiles = getTestFilesSync (properties, this.wsTests);
        } else {
            this.testFiles = await getTestFiles (properties, this.wsTests);
        }
        return true;
    }

    loadCredentialsFromEnv (exchange: Exchange) {
        const exchangeId = exchange.id;
        const reqCreds = exchange.extend (getExchangeProp (exchange, 're' + 'quiredCredentials'), {}); // dont glue the r-e-q-u-i-r-e phrase, because leads to messed up transpilation
        const objkeys = Object.keys (reqCreds);
        for (let i = 0; i < objkeys.length; i++) {
            const credential = objkeys[i];
            const isRequired = reqCreds[credential];
            if ((isRequired === true) && (getExchangeProp (exchange, credential) === undefined)) {
                const fullKey = exchangeId + '_' + credential;
                const credentialEnvName = fullKey.toUpperCase (); // example: KRAKEN_APIKEY
                const envVars = getEnvVars ();
                const credentialValue = exchange.safeString2 (envVars, 'CCXT_' + credentialEnvName, credentialEnvName);
                if (credentialValue !== undefined && credentialValue !== '') {
                    setExchangeProp (exchange, credential, credentialValue);
                }
            }
        }
    }

    expandSettings (exchange: Exchange) {
        const exchangeId = exchange.id;
        const keysGlobal = getRootDir () + 'keys.json';
        const keysLocal = getRootDir () + 'keys.local.json';
        const keysGlobalExists = ioFileExists (keysGlobal);
        const keysLocalExists = ioFileExists (keysLocal);
        let globalSettings = {};
        if (keysGlobalExists) {
            globalSettings = ioFileRead (keysGlobal);
        }
        let localSettings = {};
        if (keysLocalExists) {
            localSettings = ioFileRead (keysLocal);
        }
        const allSettings = exchange.deepExtend (globalSettings, localSettings);
        const exchangeSettings = exchange.safeDict (allSettings, exchangeId, {});
        if (exchangeSettings !== undefined) {
            const settingKeys = Object.keys (exchangeSettings);
            for (let i = 0; i < settingKeys.length; i++) {
                const key = settingKeys[i];
                const settingValue = exchangeSettings[key];
                const settingIsEmpty = (settingValue === undefined) || (settingValue === null) || (settingValue === '') || (settingValue === false) || (settingValue === 0);
                if (!settingIsEmpty) {
                    let finalValue = undefined;
                    if (exchange.isDictionary (exchangeSettings[key])) {
                        const existing = getExchangeProp (exchange, key, {});
                        finalValue = exchange.deepExtend (existing, exchangeSettings[key]);
                    } else {
                        finalValue = exchangeSettings[key];
                    }
                    setExchangeProp (exchange, key, finalValue);
                }
            }
        }
        // credentials
        if (this.loadKeys) {
            this.loadCredentialsFromEnv (exchange);
        }
        // skipped tests
        const skippedFile = getRootDir () + 'skip-tests.json';
        const skippedSettings = ioFileRead (skippedFile);
        this.skippedSettingsForExchange = exchange.safeValue (skippedSettings, exchangeId, {});
        const skippedSettingsForExchange = this.skippedSettingsForExchange;
        // others
        const timeout = exchange.safeValue (skippedSettingsForExchange, 'timeout');
        if (timeout !== undefined) {
            exchange.timeout = exchange.parseToInt (timeout);
        }
        if (getCliArgValue ('--useProxy')) {
            exchange.httpProxy = exchange.safeString (skippedSettingsForExchange, 'httpProxy');
            exchange.httpsProxy = exchange.safeString (skippedSettingsForExchange, 'httpsProxy');
            exchange.wsProxy = exchange.safeString (skippedSettingsForExchange, 'wsProxy');
            exchange.wssProxy = exchange.safeString (skippedSettingsForExchange, 'wssProxy');
        }
        this.skippedMethods = exchange.safeDict (skippedSettingsForExchange, 'skipMethods', {});
        this.checkedPublicTests = {};
    }

    addPadding (message: string, size: number) {
        // has to be transpilable
        let res = '';
        const messageLength = message.length; // avoid php transpilation issue
        const missingSpace = size - messageLength - 0; // - 0 is added just to trick transpile to treat the .length as a string for php
        if (missingSpace > 0) {
            for (let i = 0; i < missingSpace; i++) {
                res += ' ';
            }
        }
        return message + res;
    }

    async testMethod (methodName: string, exchange: any, args: any[], isPublic: boolean) {
        // todo: temporary skip for c#
        if (methodName.indexOf ('OrderBook') >= 0 && this.ext === 'cs') {
            exchange.options['checksum'] = false;
        }
        // todo: temporary skip for php
        if (methodName.indexOf ('OrderBook') >= 0 && this.ext === 'php') {
            return true;
        }
        const skippedPropertiesForMethod = this.getSkips (exchange, methodName);
        const isLoadMarkets = (methodName === 'loadMarkets');
        const isFetchCurrencies = (methodName === 'fetchCurrencies');
        const isProxyTest = (methodName === this.proxyTestFileName);
        const isConstructorTest = (methodName === 'afterConstruct');
        const isFeatureTest = (methodName === 'features');
        // if this is a private test, and the implementation was already tested in public, then no need to re-test it in private test (exception is fetchCurrencies, because our approach in base exchange)
        if (!isPublic && (methodName in this.checkedPublicTests) && !isFetchCurrencies) {
            return true;
        }
        let skipMessage: Str = undefined;
        const supportedByExchange = (methodName in exchange.has) && (exchange.has[methodName] !== undefined) && (exchange.has[methodName] !== false);
        if (!isLoadMarkets && ((this.onlySpecificTests.length > 0) && !exchange.inArray (methodName, this.onlySpecificTests))) {
            skipMessage = '[INFO] IGNORED_TEST';
        } else if (!isLoadMarkets && !supportedByExchange && !isProxyTest && !isFeatureTest && !isConstructorTest) {
            skipMessage = '[INFO] UNSUPPORTED_TEST'; // keep it aligned with the longest message
        } else if (typeof skippedPropertiesForMethod === 'string') {
            skipMessage = '[INFO] SKIPPED_TEST';
        } else if (!(methodName in this.testFiles)) {
            skipMessage = '[INFO] UNIMPLEMENTED_TEST';
        }
        const name = exchange.id;
        // the TESTING / TESTING DONE / TESTING FAILED markers are dumped unconditionally
        // (not gated on `--info`) because run-tests.js diffs them on RUNTEST_TIMED_OUT to
        // report which method(s) were still running when the per-exchange timeout fired
        // exceptionally for `loadMarkets` call, we call it before it's even checked for "skip" as we need it to be called anyway (but can skip "test.loadMarket" for it)
        if (isLoadMarkets) {
            dump (this.addPadding ('[INFO] TESTING', 25), name, methodName);
            await exchange.loadMarkets (true);
            dump (this.addPadding ('[INFO] TESTING DONE', 25), name, methodName);
        }
        if (skipMessage !== undefined && skipMessage !== '') {
            if (this.info) {
                dump (this.addPadding (skipMessage, 25), name, methodName);
            }
            return true;
        }
        const argsStringified = '(' + exchange.json (args) + ')'; // args.join() breaks when we provide a list of symbols or multidimensional array; "args.toString()" breaks bcz of "array to string conversion"
        dump (this.addPadding ('[INFO] TESTING', 25), name, methodName, argsStringified);
        if (isSync ()) {
            callMethodSync (this.testFiles, methodName, exchange, skippedPropertiesForMethod as object, args);
        } else {
            await callMethod (this.testFiles, methodName, exchange, skippedPropertiesForMethod as object, args);
        }
        dump (this.addPadding ('[INFO] TESTING DONE', 25), name, methodName);
        // add to the list of successed tests
        if (isPublic) {
            this.checkedPublicTests[methodName] = true;
        }
        return true;
    }

    getSkips (exchange: Exchange, methodName: string) {
        let finalSkips: Dict = {};
        // check the exact method (i.e. `fetchTrades`) and language-specific (i.e. `fetchTrades.php`)
        const methodNames = [ methodName, methodName + '.' + this.ext ];
        for (let i = 0; i < methodNames.length; i++) {
            const mName = methodNames[i];
            if (mName in this.skippedMethods) {
                // if whole method is skipped, by assigning a string to it, i.e. "fetchOrders":"blabla"
                if (typeof this.skippedMethods[mName] === 'string') {
                    return this.skippedMethods[mName];
                } else {
                    finalSkips = exchange.deepExtend (finalSkips, this.skippedMethods[mName]);
                }
            }
        }
        // get "object-specific" skips
        const objectSkips: Dict = {
            'orderBook': [ 'fetchOrderBook', 'fetchOrderBooks', 'fetchL2OrderBook', 'watchOrderBook', 'watchOrderBookForSymbols' ],
            'ticker': [ 'fetchTicker', 'fetchTickers', 'watchTicker', 'watchTickers' ],
            'trade': [ 'fetchTrades', 'watchTrades', 'watchTradesForSymbols' ],
            'ohlcv': [ 'fetchOHLCV', 'watchOHLCV', 'watchOHLCVForSymbols' ],
            'ledger': [ 'fetchLedger', 'fetchLedgerEntry' ],
            'depositWithdraw': [ 'fetchDepositsWithdrawals', 'fetchDeposits', 'fetchWithdrawals' ],
            'depositWithdrawFee': [ 'fetchDepositWithdrawFee', 'fetchDepositWithdrawFees' ],
        };
        const objectNames = Object.keys (objectSkips);
        for (let i = 0; i < objectNames.length; i++) {
            const objectName = objectNames[i];
            const objectMethods = objectSkips[objectName];
            if (exchange.inArray (methodName, objectMethods)) {
                // if whole object is skipped, by assigning a string to it, i.e. "orderBook":"blabla"
                if ((objectName in this.skippedMethods) && (typeof this.skippedMethods[objectName] === 'string')) {
                    return this.skippedMethods[objectName];
                }
                const extraSkips = exchange.safeDict (this.skippedMethods, objectName, {});
                finalSkips = exchange.deepExtend (finalSkips, extraSkips);
            }
        }
        // extend related skips
        // - if 'timestamp' is skipped, we should do so for 'datetime' too
        // - if 'bid' is skipped, skip 'ask' too
        if (('timestamp' in finalSkips) && !('datetime' in finalSkips)) {
            finalSkips['datetime'] = finalSkips['timestamp'];
        }
        if (('bid' in finalSkips) && !('ask' in finalSkips)) {
            finalSkips['ask'] = finalSkips['bid'];
        }
        if (('baseVolume' in finalSkips) && !('quoteVolume' in finalSkips)) {
            finalSkips['quoteVolume'] = finalSkips['baseVolume'];
        }
        return finalSkips;
    }

    async testSafe (methodName: any, exchange: any, args: any[], isPublic: boolean) {
        // `testSafe` method does not throw an exception, instead mutes it. The reason we
        // mute the thrown exceptions here is because we don't want to stop the whole
        // tests queue if any single test-method fails. Instead, they are echoed with
        // formatted message "[TEST_FAILURE] ..." and that output is then regex-matched by
        // run-tests.js, so the exceptions are still printed out to console from there.
        const maxRetries = 3;
        const argsStringified = exchange.json (args); // args.join() breaks when we provide a list of symbols or multidimensional array; "args.toString()" breaks bcz of "array to string conversion"
        for (let i = 0; i < maxRetries; i++) {
            try {
                await this.testMethod (methodName, exchange, args, isPublic);
                return true;
            }
            catch (ex) {
                // close the TESTING marker (pairs with the dump in `testMethod`), so on a
                // RUNTEST_TIMED_OUT run-tests.js doesn't misreport a failed method as hung
                dump (this.addPadding ('[INFO] TESTING FAILED', 25), exchange.id, methodName);
                const e = getRootException (ex);
                const isLoadMarkets = (methodName === 'loadMarkets');
                const isAuthError = (e instanceof AuthenticationError);
                const isNotSupported = (e instanceof NotSupported);
                const isOperationFailed = (e instanceof OperationFailed); // includes "DDoSProtection", "RateLimitExceeded", "RequestTimeout", "ExchangeNotAvailable", "OperationFailed", "InvalidNonce", ...
                const lastUrlMsg = this.wsTests ? '' : ' (Last url: ' + this.getLastRequestUrl (exchange) + ' )';
                if (isOperationFailed) {
                    // if last retry was gone with same `tempFailure` error, then let's eventually return false
                    if (i === maxRetries - 1) {
                        const isOnMaintenance = (e instanceof OnMaintenance);
                        const isExchangeNotAvailable = (e instanceof ExchangeNotAvailable);
                        let shouldFail: Bool = undefined;
                        let retSuccess: Bool = undefined;
                        if (isLoadMarkets) {
                            // if "loadMarkets" does not succeed, we must return "false" to caller method, to stop tests continual
                            retSuccess = false;
                            // we might not break exchange tests, if exchange is on maintenance at this moment
                            if (isOnMaintenance) {
                                shouldFail = false;
                            } else {
                                shouldFail = true;
                            }
                        }
                        else {
                            // for any other method tests:
                            if (isExchangeNotAvailable && !isOnMaintenance) {
                                // break exchange tests if "ExchangeNotAvailable" exception is thrown, but it's not maintenance
                                shouldFail = true;
                                retSuccess = false;
                            } else {
                                // in all other cases of OperationFailed, show Warning, but don't mark test as failed
                                shouldFail = false;
                                retSuccess = true;
                            }
                        }
                        // output the message
                        const failType = shouldFail ? '[TEST_FAILURE]' : '[TEST_WARNING]';
                        dump (failType, exchange.id, methodName, argsStringified, lastUrlMsg, 'Method could not be tested due to a repeated Network/Availability issues', ' | ', exceptionMessage (e));
                        return retSuccess;
                    }
                    else {
                        // wait and retry again
                        // (increase wait time on every retry)
                        await exchange.sleep ((i + 1) * 1000);
                        // continue; should not be used because in go for-loops and try-catches are not compatible
                        // is this continue even needed?
                    }
                }
                // if it's not temporary failure, then ...
                else {
                    // if it's loadMarkets, then fail test, because it's mandatory for tests
                    if (isLoadMarkets) {
                        dump ('[TEST_FAILURE]', exchange.id, methodName, argsStringified, lastUrlMsg, 'Exchange can not load markets', exceptionMessage (e));
                        return false;
                    }
                    // if the specific arguments to the test method throws "NotSupported" exception
                    // then let's don't fail the test
                    if (isNotSupported) {
                        if (this.info) {
                            dump ('[INFO] NOT_SUPPORTED', exchange.id, methodName, argsStringified, lastUrlMsg, exceptionMessage (e));
                        }
                        return true;
                    }
                    // If public test faces authentication error, we don't break (see comments under `testSafe` method)
                    if (isPublic && isAuthError) {
                        if (this.info) {
                            // todo - turn into warning
                            dump ('[INFO]', exchange.id, methodName, argsStringified, lastUrlMsg, 'Authentication problem for public method', exceptionMessage (e));
                        }
                        return true;
                    }
                    // in rest of the cases, fail the test
                    else {
                        dump ('[TEST_FAILURE]', exchange.id, methodName, argsStringified, lastUrlMsg, exceptionMessage (e));
                        return false;
                    }
                }
            }
        }
        return true;
    }

    getLastRequestUrl (exchange: any): string {
        const fetchCache = exchange.getFetchCache ();
        let url: string = '';
        if (fetchCache.length > 0) {
            const lastEntry: Dict = fetchCache[fetchCache.length - 1];
            const lastRequest = lastEntry['request'];
            if (lastRequest !== undefined) {
                url = exchange.safeString (lastRequest, 'url', '');
            }
        }
        return url;
    }

    async runPublicTests (exchange: any, symbols: any) {
        const primarySymbol = exchange.safeString (symbols, 0);
        let tests: Dict = {
            'features': [],
            'afterConstruct': [],
            'fetchCurrencies': [],
            'fetchTicker': [ primarySymbol ],
            'fetchTickers': [ primarySymbol ],
            'fetchLastPrices': [ primarySymbol ],
            'fetchOHLCV': [ primarySymbol ],
            'fetchTrades': [ primarySymbol ],
            'fetchOrderBook': [ primarySymbol ],
            // 'fetchL2OrderBook': [ symbol ],
            'fetchOrderBooks': [],
            'fetchBidsAsks': [],
            'fetchStatus': [],
            'fetchTime': [],
        };
        if (this.wsTests) {
            tests = {
                // @ts-ignore
                'watchOHLCV': [ primarySymbol ],
                'watchOHLCVForSymbols': [ primarySymbol ], // argument type will be handled inside test
                'watchTicker': [ primarySymbol ],
                'watchTickers': [ primarySymbol ],
                'watchBidsAsks': [ primarySymbol ],
                'watchOrderBook': [ primarySymbol ],
                'watchOrderBookForSymbols': [ symbols ],
                'watchTrades': [ primarySymbol ],
                'watchTradesForSymbols': [ symbols ],
            };
        }
        const market = exchange.market (primarySymbol);
        const isSpot = market['spot'];
        if (!this.wsTests) {
            if (isSpot === true) {
                tests['fetchCurrencies'] = [];
            } else {
                tests['fetchFundingRates'] = [ primarySymbol ];
                tests['fetchFundingRate'] = [ primarySymbol ];
                tests['fetchFundingRateHistory'] = [ primarySymbol ];
                tests['fetchIndexOHLCV'] = [ primarySymbol ];
                tests['fetchMarkOHLCV'] = [ primarySymbol ];
                tests['fetchPremiumIndexOHLCV'] = [ primarySymbol ];
            }
        }
        this.publicTests = tests;
        await this.runTests (exchange, tests, true);
        return true;
    }

    async runTests (exchange: any, tests: any, isPublicTest:boolean) {
        const testNames = Object.keys (tests);
        const promises: List = [];
        for (let i = 0; i < testNames.length; i++) {
            const testName = testNames[i];
            const testArgs = tests[testName];
            promises.push (this.testSafe (testName, exchange, testArgs, isPublicTest));
        }
        // todo - not yet ready in other langs too
        // promises.push (testThrottle ());
        const results = await Promise.all (promises);
        // now count which test-methods retuned `false` from "testSafe" and dump that info below
        const failedMethods: string[] = [];
        for (let i = 0; i < testNames.length; i++) {
            const testName = testNames[i];
            const testReturnedValue = results[i];
            if (testReturnedValue !== true) {
                failedMethods.push (testName);
            }
        }
        const testPrefixString = isPublicTest ? 'PUBLIC_TESTS' : 'PRIVATE_TESTS';
        if (failedMethods.length > 0) {
            const errorsString = failedMethods.join (', ');
            dump ('[TEST_FAILURE]', exchange.id, testPrefixString, 'Failed methods : ' + errorsString);
        }
        if (this.info) {
            dump (this.addPadding ('[INFO] END ' + testPrefixString + ' ' + exchange.id, 25));
        }
        return true;
    }

    async loadExchange (exchange: any) {
        const result = await this.testSafe ('loadMarkets', exchange, [], true);
        if (!result) {
            return false;
        }
        const exchangeSymbolsLength = exchange.symbols.length;
        dump ('[INFO:MAIN] Exchange loaded', exchangeSymbolsLength, 'symbols');
        return true;
    }

    getTestSymbol (exchange: any, isSpot: any, symbols: any) {
        let symbol: Str = undefined;
        const preferredSpotSymbol = exchange.safeString (this.skippedSettingsForExchange, 'preferredSpotSymbol');
        const preferredSwapSymbol = exchange.safeString (this.skippedSettingsForExchange, 'preferredSwapSymbol');
        if ((isSpot === true) && (preferredSpotSymbol !== undefined) && (preferredSpotSymbol !== '')) {
            return preferredSpotSymbol;
        } else if ((isSpot !== true) && (preferredSwapSymbol !== undefined) && (preferredSwapSymbol !== '')) {
            return preferredSwapSymbol;
        }
        for (let i = 0; i < symbols.length; i++) {
            const s = exchange.safeString (symbols, i);
            const market = exchange.safeValue (exchange.markets, s);
            if (market !== undefined) {
                const active = exchange.safeValue (market, 'active');
                if ((active === true) || (active === undefined)) {
                    symbol = s;
                    break;
                }
            }
        }
        return symbol;
    }

    getExchangeCode (exchange: any, codes: Strings = undefined) {
        if (codes === undefined) {
            codes = [ 'BTC', 'ETH', 'XRP', 'LTC', 'BCH', 'EOS', 'BNB', 'BSV', 'USDT' ];
        }
        const code = codes[0];
        for (let i = 0; i < codes.length; i++) {
            if (codes[i] in exchange.currencies) {
                return codes[i];
            }
        }
        return code;
    }

    getMarketsFromExchange (exchange: any, spot = true) {
        const res: Dict = {};
        const markets = exchange.markets;
        const keys = Object.keys (markets);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const market = exchange.safeDict (markets, key, {});
            if (spot && (market['spot'] === true)) {
                res[market['symbol']] = market;
            } else if (!spot && (market['spot'] !== true)) {
                res[market['symbol']] = market;
            }
        }
        return res;
    }

    getValidSymbol (exchange: any, spot = true) {
        const currentTypeMarkets = this.getMarketsFromExchange (exchange, spot);
        const codes = [
            'BTC',
            'ETH',
            'XRP',
            'LTC',
            'BNB',
            'DASH',
            'DOGE',
            'ETC',
            'TRX',
            // fiats
            'USDT',
            'USDC',
            'USD',
            'GUSD', // gemini gusd
            'EUR',
            'TUSD',
            'CNY',
            'JPY',
            'BRL',
        ];
        const spotSymbols = [
            'BTC/USDT',
            'BTC/USDC',
            'BTC/USD',
            'BTC/CNY',
            'BTC/EUR',
            'BTC/AUD',
            'BTC/BRL',
            'BTC/JPY',
            'ETH/USDT',
            'ETH/USDC',
            'ETH/USD',
            'ETH/CNY',
            'ETH/EUR',
            'ETH/AUD',
            'ETH/BRL',
            'ETH/JPY',
            // fiats
            'EUR/USDT',
            'EUR/USD',
            'EUR/USDC',
            'USDT/EUR',
            'USD/EUR',
            'USDC/EUR',
            // non-fiats
            'BTC/ETH',
            'ETH/BTC',
        ];
        const swapSymbols = [
            // linear
            'BTC/USDT:USDT',
            'BTC/USD:USDT',
            'BTC/USDC:USDC',
            'BTC/USD:USDC',
            'BTC/USD:USD',
            'ETH/USDT:USDT',
            'ETH/USD:USDT',
            'ETH/USDC:USDC',
            'ETH/USD:USDC',
            'ETH/USD:USD',
            // inverse
            'BTC/USD:BTC',
            'ETH/USD:ETH',
        ];
        const targetSymbols = spot ? spotSymbols : swapSymbols;
        let symbol = this.getTestSymbol (exchange, spot, targetSymbols);
        // if symbols wasn't found from above hardcoded list, then try to locate any symbol which has our target hardcoded 'base' code
        if (symbol === undefined) {
            for (let i = 0; i < codes.length; i++) {
                const currentCode = codes[i];
                const marketsArrayForCurrentCode = exchange.filterBy (currentTypeMarkets, 'base', currentCode);
                const indexedMkts = exchange.indexBy (marketsArrayForCurrentCode, 'symbol');
                const symbolsArrayForCurrentCode = Object.keys (indexedMkts);
                const symbolsLength = symbolsArrayForCurrentCode.length;
                if (symbolsLength > 0) {
                    symbol = this.getTestSymbol (exchange, spot, symbolsArrayForCurrentCode);
                    break;
                }
            }
        }
        // if there wasn't found any symbol with our hardcoded 'base' code, then just try to find symbols that are 'active'
        if (symbol === undefined) {
            const activeMarkets = exchange.filterBy (currentTypeMarkets, 'active', true);
            const activeSymbols: string[] = [];
            for (let i = 0; i < activeMarkets.length; i++) {
                const activeSymbol = exchange.safeString (activeMarkets[i], 'symbol');
                if (activeSymbol !== undefined) {
                    activeSymbols.push (activeSymbol);
                }
            }
            symbol = this.getTestSymbol (exchange, spot, activeSymbols);
        }
        if (symbol === undefined) {
            const values = Object.values (currentTypeMarkets);
            const valuesLength = values.length;
            if (valuesLength > 0) {
                const first = values[0];
                if (first !== undefined) {
                    symbol = exchange.safeString (first, 'symbol');
                }
            }
        }
        return symbol;
    }

    getTickerVolume (exchange: any, ticker: any) {
        // all candidates compared with this helper share the same quote currency,
        // so `quoteVolume` is directly comparable between them. fall back to the
        // base volume converted with the last price, then to the raw base volume,
        // because not every exchange populates `quoteVolume`.
        const quoteVolume = exchange.safeNumber (ticker, 'quoteVolume');
        if (quoteVolume !== undefined) {
            return quoteVolume;
        }
        const baseVolume = exchange.safeNumber (ticker, 'baseVolume');
        if (baseVolume === undefined) {
            return 0;
        }
        const last = exchange.safeNumber (ticker, 'last');
        if (last !== undefined) {
            return baseVolume * last;
        }
        return baseVolume;
    }

    async getMostActiveSymbols (exchange: any, defaultSymbols: string[]) {
        // `watch*` methods only resolve when the exchange pushes an update, so a
        // thinly traded market makes the ws tests hang until the harness timeout
        // kills them. the 24h volume is our proxy for "how often does this book
        // change", so rank the markets by it and watch the busiest ones instead.
        // the ranking is restricted to markets sharing the type/quote/settle of
        // the statically chosen symbol, which keeps the volumes comparable (quote
        // volumes denominated in different quote currencies are not) and keeps a
        // per-exchange `preferredSpotSymbol`/`preferredSwapSymbol` meaningful.
        const defaultSymbol = defaultSymbols[0];
        const defaultMarket = exchange.safeDict (exchange.markets, defaultSymbol);
        if (defaultMarket === undefined) {
            return defaultSymbols;
        }
        // an explicit per-exchange pin is a deliberate maintainer choice (it usually
        // works around a venue-specific quirk), so never rank around it
        const isSpot = exchange.safeBool (defaultMarket, 'spot', false);
        const preferredKey = (isSpot === true) ? 'preferredSpotSymbol' : 'preferredSwapSymbol';
        const preferredSymbol = exchange.safeString (this.skippedSettingsForExchange, preferredKey);
        if (preferredSymbol !== undefined) {
            return defaultSymbols;
        }
        if (exchange.safeBool (exchange.has, 'fetchTickers', false) !== true) {
            return defaultSymbols;
        }
        let tickers = undefined;
        try {
            // dynamic dispatch: `fetchTickers` is not on the base exchange type in
            // the statically typed ports (c#/go/java), same as the other call sites
            tickers = await callExchangeMethodDynamically (exchange, 'fetchTickers', []);
        } catch (e) {
            // choosing a symbol must never fail the run, keep the static choice
            tickers = undefined;
        }
        if (tickers === undefined) {
            return defaultSymbols;
        }
        const marketType = exchange.safeString (defaultMarket, 'type');
        const quote = exchange.safeString (defaultMarket, 'quote');
        const settle = exchange.safeString (defaultMarket, 'settle');
        const candidates = [];
        const tickersDict = exchange.extend (tickers, {});
        const tickerSymbols = Object.keys (tickersDict);
        for (let i = 0; i < tickerSymbols.length; i++) {
            const tickerSymbol = tickerSymbols[i];
            const market = exchange.safeDict (exchange.markets, tickerSymbol);
            if (market !== undefined) {
                // exchanges keep returning tickers for delisted markets, and those
                // never push a websocket update at all, so skip inactive markets
                const isActive = exchange.safeBool (market, 'active', true);
                const sameType = exchange.safeString (market, 'type') === marketType;
                const sameQuote = exchange.safeString (market, 'quote') === quote;
                const sameSettle = exchange.safeString (market, 'settle') === settle;
                if ((isActive === true) && sameType && sameQuote && sameSettle) {
                    const ticker = exchange.safeDict (tickers, tickerSymbol, {});
                    const volume = this.getTickerVolume (exchange, ticker);
                    if (volume > 0) {
                        const entry: Dict = {};
                        entry['symbol'] = tickerSymbol;
                        entry['volume'] = volume;
                        candidates.push (entry);
                    }
                }
            }
        }
        const ranked = exchange.sortBy (candidates, 'volume', true);
        const rankedLength = ranked.length;
        if (rankedLength === 0) {
            return defaultSymbols;
        }
        const result = [ exchange.safeString (ranked[0], 'symbol') ];
        if (rankedLength > 1) {
            result.push (exchange.safeString (ranked[1], 'symbol'));
        }
        return result;
    }

    async testExchange (exchange: any, providedSymbol = undefined) {
        // prediction-market exchanges have no spot/swap markets and address methods by an
        // outcome handle (not a market symbol), so they take a dedicated test flow
        if (exchange.safeBool (exchange.has, 'prediction', false) === true) {
            await this.runPredictionTests (exchange);
            return true;
        }
        let spotSymbols: Strings = undefined;
        let swapSymbols: Strings = undefined;
        // `has` values can be true, false, undefined or 'emulated', so only false/undefined mean unsupported
        const hasSpot = (exchange.has['spot'] !== undefined) && (exchange.has['spot'] !== false);
        const hasSwap = (exchange.has['swap'] !== undefined) && (exchange.has['swap'] !== false);
        if (providedSymbol !== undefined) {
            const market = exchange.market (providedSymbol);
            if (market['spot'] === true) {
                spotSymbols = [ providedSymbol ];
            } else {
                swapSymbols = [ providedSymbol ];
            }
        } else {
            if (hasSpot) {
                const primarySymbol = this.getValidSymbol (exchange, true);
                if (primarySymbol !== undefined) {
                    const secondarySymbol = primarySymbol.replace ('BTC', 'ETH'); // this should work any exchange
                    spotSymbols = [ primarySymbol, secondarySymbol ];
                }
            }
            if (hasSwap) {
                const primarySymbol = this.getValidSymbol (exchange, false);
                // some exchanges advertise has['swap']=true via describe() but
                // the live market list contains no swap entries (e.g. bequant
                // inherits hitbtc swap support but exposes only spot pairs).
                // getValidSymbol returns undefined in that case — skip swap
                // tests rather than crashing on `undefined.replace(...)`.
                if (primarySymbol !== undefined) {
                    const secondarySymbol = primarySymbol.replaceAll ('BTC', 'ETH'); // this should work any exchange
                    swapSymbols = [ primarySymbol, secondarySymbol ];
                }
            }
            // ws tests subscribe with `watch*`, which only resolves on an update,
            // so re-target them at the most actively traded markets to avoid the
            // harness timing out on a quiet book. rest tests keep the static choice.
            if (this.wsTests) {
                if (spotSymbols !== undefined) {
                    spotSymbols = await this.getMostActiveSymbols (exchange, spotSymbols);
                }
                if (swapSymbols !== undefined) {
                    swapSymbols = await this.getMostActiveSymbols (exchange, swapSymbols);
                }
            }
        }
        if (spotSymbols !== undefined) {
            dump ('[INFO:MAIN] Selected SPOT SYMBOL:', exchange.json (spotSymbols));
        }
        if (swapSymbols !== undefined) {
            dump ('[INFO:MAIN] Selected SWAP SYMBOL:', exchange.json (swapSymbols));
        }
        if (!this.privateTestOnly) {
            // note, spot & swap tests should run sequentially, because of conflicting `exchange.options['defaultType']` setting
            if (hasSpot && (spotSymbols !== undefined)) {
                if (this.info) {
                    dump ('[INFO] ### SPOT TESTS ###');
                }
                exchange.options['defaultType'] = 'spot';
                await this.runPublicTests (exchange, spotSymbols);
            }
            if (hasSwap && (swapSymbols !== undefined)) {
                if (this.info) {
                    dump ('[INFO] ### SWAP TESTS ###');
                }
                exchange.options['defaultType'] = 'swap';
                await this.runPublicTests (exchange, swapSymbols);
            }
        }
        if (this.privateTest || this.privateTestOnly) {
            if (hasSpot && (spotSymbols !== undefined)) {
                exchange.options['defaultType'] = 'spot';
                await this.runPrivateTests (exchange, spotSymbols);
            }
            if (hasSwap && (swapSymbols !== undefined)) {
                exchange.options['defaultType'] = 'swap';
                await this.runPrivateTests (exchange, swapSymbols);
            }
        }
        return true;
    }

    async runPredictionTests (exchange: any) {
        // loadMarkets (already called by loadExchange) populates the markets and their outcome
        // tokens; resolve a tradeable outcome handle from them (works in every language since
        // exchange.markets is typed on the base, unlike the prediction-only outcomes cache),
        // then fetchEvents for an event id and run every method by that outcome handle
        // a skip-tests.json preferredPredictionOutcome pins a tradeable outcome — some venues list
        // many resolved/halted markets (e.g. hyperliquid testnet) whose first outcome can't be traded
        let outcomeSymbol = exchange.safeString (this.skippedSettingsForExchange, 'preferredPredictionOutcome');
        if (outcomeSymbol !== undefined) {
            // validate the pin against the live listing - venues can rotate ids/handles
            // (hyperliquid re-assigns outcome ids), which would strand a stale pin
            let pinFound = false;
            const pinnedKeys = Object.keys (exchange.markets);
            for (let i = 0; i < pinnedKeys.length; i++) {
                const pinnedMarket = exchange.markets[pinnedKeys[i]];
                const pinnedOutcomes = exchange.safeList (pinnedMarket, 'outcomes', []);
                for (let j = 0; j < pinnedOutcomes.length; j++) {
                    if (exchange.safeString (pinnedOutcomes[j], 'outcome') === outcomeSymbol) {
                        pinFound = true;
                        break;
                    }
                }
                if (pinFound) {
                    break;
                }
            }
            if (!pinFound) {
                dump ('[INFO:MAIN] preferredPredictionOutcome', outcomeSymbol, 'not in the live listing (stale pin?) - falling back to market scan');
                outcomeSymbol = undefined;
            }
        }
        if (outcomeSymbol === undefined) {
            const marketKeys = Object.keys (exchange.markets);
            for (let i = 0; i < marketKeys.length; i++) {
                const market = exchange.markets[marketKeys[i]];
                const outcomesList = exchange.safeList (market, 'outcomes', []);
                const outcomesListLength = outcomesList.length;
                if (outcomesListLength > 0) {
                    outcomeSymbol = exchange.safeString (outcomesList[0], 'outcome');
                    if (outcomeSymbol !== undefined) {
                        break;
                    }
                }
            }
        }
        if (outcomeSymbol === undefined) {
            dump ('[TEST_FAILURE]', exchange.id, 'no tradeable outcome available in loaded markets');
            return false;
        }
        // fetchEvents/fetchEvent are prediction-only and not on every language's typed base
        // (Go's ICoreExchange / C# Exchange), so invoke them dynamically by name and validate
        // inline rather than through a per-method test file
        let eventId: Str = undefined;
        if (!this.wsTests) {
            // try/catch is required: callExchangeMethodDynamically is a checked-throwing call in
            // Java and its async lambda can't propagate (or re-throw) a checked exception
            try {
                // the scoping contract: an unscoped fetchEvents must throw ArgumentsRequired on
                // every prediction venue — assert it so the contract can't silently regress.
                // venues with bounded listings may opt out via options['allowUnscopedFetchEvents']
                const exchangeOptions = getExchangeProp (exchange, 'options', {});
                const allowUnscopedFetchEvents = exchange.safeBool (exchangeOptions, 'allowUnscopedFetchEvents', false);
                if (allowUnscopedFetchEvents !== true) {
                    let unscopedError = '';
                    try {
                        await callExchangeMethodDynamically (exchange, 'fetchEvents', [ {} ]);
                    } catch (e) {
                        unscopedError = exceptionMessage (e);
                    }
                    assert (unscopedError.indexOf ('requires at least one of') >= 0, exchange.id + ' fetchEvents () without a scope must throw ArgumentsRequired, got: ' + unscopedError);
                }
                // every venue requires fetchEvents to be scoped; a skip-tests.json
                // preferredEventQuery supplies a query known to match the venue's markets
                let eventQuery = exchange.safeString (this.skippedSettingsForExchange, 'preferredEventQuery');
                if (eventQuery === undefined) {
                    // derive one from the selected outcome handle (the market words with
                    // separators as spaces) so the scoped contract holds even without a pin
                    const handleParts = outcomeSymbol.split (':');
                    const marketPart = exchange.safeString (handleParts, 0, '');
                    const lowerPart = marketPart.toLowerCase ();
                    const dedashed = lowerPart.replaceAll ('-', ' ');
                    eventQuery = dedashed.replaceAll ('_', ' ');
                }
                const eventParams: Dict = {};
                if (eventQuery !== undefined) {
                    eventParams['query'] = eventQuery;
                }
                const events = await callExchangeMethodDynamically (exchange, 'fetchEvents', [ eventParams ]);
                assert (events !== undefined, exchange.id + ' fetchEvents returned undefined');
                // coerce the dynamic (any) result to a typed list via safeList (on the core interface)
                const eventsList = exchange.safeList ({ 'events': events }, 'events', []);
                this.assertPredictionEvents (exchange, eventsList);
                const eventsLength = eventsList.length;
                if (eventsLength > 0) {
                    eventId = exchange.safeString (eventsList[0], 'id');
                }
                if ((eventId !== undefined) && (exchange.safeBool (exchange.has, 'fetchEvent', false) === true)) {
                    const event = await callExchangeMethodDynamically (exchange, 'fetchEvent', [ eventId ]);
                    this.assertPredictionEvent (exchange, event);
                }
                // exercise EACH scoping parameter path, not just the initial query. a scope that
                // silently returns [] (e.g. an eventId served from a cold cache, or an unresolved
                // series filter) is a real bug that only surfaces if the path is actually asserted.
                // build the scope list here (inline, not via a helper) so the callExchangeMethodDynamically
                // calls stay inside this try/catch — Java can't propagate their checked exception otherwise
                const scopesToTest: Dict[] = [];
                if (eventId !== undefined) {
                    // copy to a const so the dict capture is effectively-final (Java inner-class rule),
                    // since eventId is reassigned above. every venue must refetch an event by its own id
                    const eventIdScope = eventId;
                    scopesToTest.push ({ 'eventId': eventIdScope });
                }
                // optional exchange-specific server-side scopes (e.g. kalshi series_ticker / tags /
                // category) declared in skip-tests.json preferredEventScopes as an array of param dicts
                const extraScopes = exchange.safeList (this.skippedSettingsForExchange, 'preferredEventScopes', []);
                const extraScopesLength = extraScopes.length;
                for (let si = 0; si < extraScopesLength; si++) {
                    scopesToTest.push (extraScopes[si]);
                }
                const scopesToTestLength = scopesToTest.length;
                for (let sj = 0; sj < scopesToTestLength; sj++) {
                    const scope = scopesToTest[sj];
                    // fetchEvents scoped by a single parameter must return a non-empty, valid list
                    const scopedEvents = await callExchangeMethodDynamically (exchange, 'fetchEvents', [ scope ]);
                    const scopedList = exchange.safeList ({ 'events': scopedEvents }, 'events', []);
                    const scopedListLength = scopedList.length;
                    assert (scopedListLength > 0, exchange.id + ' fetchEvents scoped by ' + exchange.json (scope) + ' returned no events - the parameter path may be broken');
                    this.assertPredictionEvents (exchange, scopedList);
                }
                if (eventQuery !== undefined) {
                    // limit must bound the number of events returned (applied by applyEventFetchParams)
                    const limited = await callExchangeMethodDynamically (exchange, 'fetchEvents', [ { 'query': eventQuery, 'limit': 1 } ]);
                    const limitedList = exchange.safeList ({ 'events': limited }, 'events', []);
                    const limitedListLength = limitedList.length;
                    assert (limitedListLength <= 1, exchange.id + ' fetchEvents did not honour limit=1');
                }
            } catch (e) {
                dump ('[TEST_FAILURE]', exchange.id, 'fetchEvents/fetchEvent failed:', exceptionMessage (e));
                return false;
            }
            // no-arg fetchTickers honesty: a venue that cannot serve every ticker without an
            // unbounded scan (options.loadAllOutcomes false) must throw ArgumentsRequired
            // instead of silently returning a capped subset
            const canServeAllTickers = exchange.safeBool (exchange.options, 'loadAllOutcomes', false);
            if ((canServeAllTickers !== true) && (exchange.safeBool (exchange.has, 'fetchTickers', false) === true)) {
                let tickersError = '';
                try {
                    await callExchangeMethodDynamically (exchange, 'fetchTickers', []);
                } catch (e) {
                    tickersError = exceptionMessage (e);
                }
                assert (tickersError.indexOf ('requires an outcomes argument') >= 0, exchange.id + ' fetchTickers () without outcomes must throw ArgumentsRequired, got: ' + tickersError);
            }
        }
        dump ('[INFO:MAIN] Selected prediction OUTCOME:', outcomeSymbol, '| EVENT:', exchange.json (eventId));
        let publicTests = {
            'fetchStatus': [],
            'fetchTime': [],
            'fetchTradingFee': [ outcomeSymbol ],
            'fetchOpenInterest': [ outcomeSymbol ],
            'fetchTicker': [ outcomeSymbol ],
            'fetchTickers': [ outcomeSymbol ],
            'fetchOrderBook': [ outcomeSymbol ],
            'fetchOHLCV': [ outcomeSymbol ],
            'fetchTrades': [ outcomeSymbol ],
        };
        if (this.wsTests) {
            publicTests = {
                // @ts-ignore
                'watchTicker': [ outcomeSymbol ],
                'watchOrderBook': [ outcomeSymbol ],
                'watchTrades': [ outcomeSymbol ],
            };
        }
        if (!this.privateTestOnly) {
            await this.runTests (exchange, publicTests, true);
        }
        if ((this.privateTest || this.privateTestOnly) && !this.wsTests) {
            const privateTests = {
                'fetchBalance': [],
                'fetchPositions': [ outcomeSymbol ],
                'fetchMyTrades': [ outcomeSymbol ],
                'fetchOrders': [ outcomeSymbol ],
                'fetchOpenOrders': [ outcomeSymbol ],
                'fetchClosedOrders': [ outcomeSymbol ],
                'fetchOrder': [ outcomeSymbol ],
            };
            await this.runTests (exchange, privateTests, false);
            // order placement is real money — gated behind --fundedTests, like crypto createOrder
            if (getCliArgValue ('--fundedTests')) {
                await this.testPredictionCreateCancelOrder (exchange, outcomeSymbol);
            }
        }
        return true;
    }

    assertPredictionEvents (exchange: any, events: any) {
        assert (Array.isArray (events), exchange.id + ' fetchEvents/fetchEvent should return a list');
        const eventsLength = events.length;
        for (let i = 0; i < eventsLength; i++) {
            this.assertPredictionEvent (exchange, events[i]);
        }
        return true;
    }

    assertPredictionEvent (exchange: any, event: any) {
        // validates one PredictionEvent structure (id, event handle, markets each carrying an
        // outcomes list, and the optional typed fields when present)
        const logText = ' event: ' + exchange.json (event);
        assert (exchange.isDictionary (event) === true, exchange.id + ' event should be a dict' + logText);
        assert (exchange.safeString (event, 'id') !== undefined, exchange.id + ' event missing id' + logText);
        assert (exchange.safeString (event, 'event') !== undefined, exchange.id + ' event missing the unified event handle' + logText);
        const markets = exchange.safeList (event, 'markets');
        assert (markets !== undefined, exchange.id + ' event missing markets' + logText);
        const marketsLength = markets.length;
        assert (exchange.safeString (event, 'symbol') === undefined, exchange.id + ' event must not carry the deprecated symbol key' + logText);
        for (let i = 0; i < marketsLength; i++) {
            const market = markets[i];
            assert (exchange.isDictionary (market) === true, exchange.id + ' event market should be a dict' + logText);
            assert (exchange.safeString (market, 'market') !== undefined, exchange.id + ' event market missing the unified market handle' + logText);
            // 'symbol' is deprecated on prediction structures — the unified 'market' handle is the identity
            assert (exchange.safeString (market, 'symbol') === undefined, exchange.id + ' event market must not carry the deprecated symbol key' + logText);
            const outcomes = exchange.safeList (market, 'outcomes');
            assert (outcomes !== undefined, exchange.id + ' event market missing outcomes' + logText);
            const outcomesLength = outcomes.length;
            for (let j = 0; j < outcomesLength; j++) {
                assert (exchange.safeString (outcomes[j], 'symbol') === undefined, exchange.id + ' event outcome must not carry the deprecated symbol key' + logText);
            }
        }
        // optional typed fields must have the right type when present
        const active = exchange.safeValue (event, 'active');
        if (active !== undefined) {
            // typeof check, not `=== true || === false` — the latter transpiles to `== False`
            // in Python, which ruff rejects (E712)
            assert (typeof active === 'boolean', exchange.id + ' event active must be a bool' + logText);
        }
        const tags = exchange.safeValue (event, 'tags');
        if (tags !== undefined) {
            assert (Array.isArray (tags), exchange.id + ' event tags must be a list' + logText);
        }
        const info = exchange.safeValue (event, 'info');
        assert (info !== undefined, exchange.id + ' event missing info' + logText);
        return true;
    }

    async testPredictionCreateCancelOrder (exchange: any, outcome: any) {
        // place a deliberately non-marketable limit BUY (low fixed price * tiny amount), assert
        // it, then always cancel it. Safe by construction: 5 shares @ 0.02 = 0.10 USD notional,
        // far under the 25 USD live-test cap, and a 0.02 bid won't fill for a normal outcome.
        // createOrder/cancelOrder are invoked dynamically since they aren't on every language's
        // typed core-exchange interface (e.g. Go's ICoreExchange).
        if (exchange.safeBool (exchange.has, 'createOrder', false) !== true) {
            return true;
        }
        // honour a skip-tests.json createOrder skip — e.g. polymarket geo-blocks order placement
        // and CI runs via an EU proxy, so live order placement is skipped and covered by fixtures
        const createOrderSkip = this.getSkips (exchange, 'createOrder');
        if (typeof createOrderSkip === 'string') {
            dump ('[INFO] skipping prediction createOrder test', exchange.id, createOrderSkip);
            return true;
        }
        const canCancel = (exchange.safeBool (exchange.has, 'cancelOrder', false) === true) || (exchange.safeBool (exchange.has, 'cancelAllOrders', false) === true);
        if (!canCancel) {
            dump ('[INFO] skipping prediction createOrder test', exchange.id, 'no cancelOrder/cancelAllOrders');
            return true;
        }
        if (exchange.checkRequiredCredentials (false) !== true) {
            dump ('[INFO] skipping prediction createOrder test', exchange.id, 'keys not found');
            return true;
        }
        // default 5 @ 0.02 = 0.10 USD notional. a venue with a higher minimum (e.g. hyperliquid
        // testnet's 10 USD min) overrides amount/price via skip-tests.json fundedAmount/fundedPrice;
        // any override's notional (amount * price) MUST stay well under the 25 USD live-test cap
        let price = exchange.parseToNumeric ('0.02');
        let amount = exchange.parseToNumeric ('5');
        const fundedPrice = exchange.safeString (this.skippedSettingsForExchange, 'fundedPrice');
        if (fundedPrice !== undefined) {
            price = exchange.parseToNumeric (fundedPrice);
        }
        const fundedAmount = exchange.safeString (this.skippedSettingsForExchange, 'fundedAmount');
        if (fundedAmount !== undefined) {
            amount = exchange.parseToNumeric (fundedAmount);
        }
        dump ('[INFO:MAIN] prediction createOrder', exchange.id, outcome, 'buy', amount, '@', price);
        // no try/finally and no re-throw from the catch (the typed-lang async lambdas can't do
        // either): record any failure, ALWAYS attempt the cancel, then report the failure
        let order: NullableDict = undefined;
        let placedId: Str = undefined;
        let failure: Str = undefined;
        try {
            order = await callExchangeMethodDynamically (exchange, 'createOrder', [ outcome, 'limit', 'buy', amount, price ]);
            assert (order !== undefined, 'createOrder returned undefined for ' + exchange.id);
            assert (exchange.isDictionary (order) === true, 'createOrder did not return an order structure for ' + exchange.id);
            placedId = exchange.safeString (order, 'id');
            assert (placedId !== undefined, 'createOrder returned no order id for ' + exchange.id);
            const returnedOutcome = exchange.safeString (order, 'outcome');
            assert ((returnedOutcome === undefined) || (returnedOutcome === outcome), 'createOrder outcome "' + exchange.json (returnedOutcome) + '" should match requested "' + outcome + '" for ' + exchange.id);
        } catch (e) {
            failure = exceptionMessage (e);
        }
        // always cancel any placed order (cancelPredictionOrder swallows its own errors)
        await this.cancelPredictionOrder (exchange, placedId, outcome);
        if (failure !== undefined) {
            dump ('[TEST_FAILURE]', exchange.id, 'prediction createOrder failed:', failure);
            return false;
        }
        return true;
    }

    async cancelPredictionOrder (exchange: any, orderId: any, outcome: any) {
        if (orderId === undefined) {
            return true;
        }
        try {
            if (exchange.safeBool (exchange.has, 'cancelOrder', false) === true) {
                await callExchangeMethodDynamically (exchange, 'cancelOrder', [ orderId, outcome ]);
            } else {
                await callExchangeMethodDynamically (exchange, 'cancelAllOrders', [ outcome ]);
            }
            dump ('[INFO:MAIN] prediction order cancelled', exchange.id, orderId);
        } catch (e) {
            dump ('[WARN] prediction order cancel failed', exchange.id, orderId, exceptionMessage (e));
        }
        return true;
    }

    async runPrivateTests (exchange: any, symbols: any) {
        // mirrors runPublicTests: the caller always passes the selected symbols as an array
        // (even a CLI-provided symbol arrives as a one-element array), and private tests run
        // on the primary symbol per market type
        const symbol = exchange.safeString (symbols, 0);
        if (exchange.checkRequiredCredentials (false) !== true) {
            dump ('[INFO] Skipping private tests', 'Keys not found');
            return true;
        }
        const code = this.getExchangeCode (exchange);
        // if (exchange.deepExtendedTest) {
        //     await test ('InvalidNonce', exchange, symbol);
        //     await test ('OrderNotFound', exchange, symbol);
        //     await test ('InvalidOrder', exchange, symbol);
        //     await test ('InsufficientFunds', exchange, symbol, balance); // danger zone - won't execute with non-empty balance
        // }
        let tests: Dict = {
            'signIn': [ ],
            'fetchBalance': [ ],
            'fetchAccounts': [ ],
            'fetchTransactionFees': [ ],
            'fetchTradingFees': [ ],
            'fetchStatus': [ ],
            'fetchOrders': [ symbol ],
            'fetchOpenOrders': [ symbol ],
            'fetchClosedOrders': [ symbol ],
            'fetchMyTrades': [ symbol ],
            'fetchLeverageTiers': [ [ symbol ] ],
            'fetchLedger': [ code ],
            'fetchTransactions': [ code ],
            'fetchDeposits': [ code ],
            'fetchWithdrawals': [ code ],
            'fetchTransfers': [ code ],
            'fetchBorrowInterest': [ code, symbol ],
            // 'addMargin': [ ],
            // 'reduceMargin': [ ],
            // 'setMargin': [ ],
            // 'setMarginMode': [ ],
            // 'setLeverage': [ ],
            'cancelAllOrders': [ symbol ],
            // 'cancelOrder': [ ],
            // 'cancelOrders': [ ],
            'fetchCanceledOrders': [ symbol ],
            'fetchMarginModes': [ symbol ],
            // 'fetchClosedOrder': [ ],
            // 'fetchOpenOrder': [ ],
            // 'fetchOrder': [ ],
            // 'fetchOrderTrades': [ ],
            'fetchPosition': [ symbol ],
            'fetchDeposit': [ code ],
            'createDepositAddress': [ code ],
            'fetchDepositAddress': [ code ],
            'fetchDepositAddresses': [ code ],
            'fetchDepositAddressesByNetwork': [ code ],
            // 'editOrder': [ ],
            'fetchBorrowRateHistory': [ code ],
            'fetchLedgerEntry': [ code ],
            // 'fetchWithdrawal': [ ],
            // 'transfer': [ ],
            // 'withdraw': [ ],
        };
        if (getCliArgValue ('--fundedTests')) {
            tests['createOrder'] = [ symbol ];
        }
        if (this.wsTests) {
            tests = {
                // @ts-ignore
                'watchBalance': [ code ],
                'watchMyTrades': [ symbol ],
                'watchOrders': [ symbol ],
                'watchPosition': [ symbol ],
                'watchPositions': [ symbol ],
                // 'unWatchPositions': [ symbol ],
            };
        }
        const market = exchange.market (symbol);
        const isSpot = market['spot'];
        if (!this.wsTests) {
            if (isSpot === true) {
                tests['fetchCurrencies'] = [ ];
            } else {
                // derivatives only
                tests['fetchPositions'] = [ symbol ]; // this test fetches all positions for 1 symbol
                tests['fetchPosition'] = [ symbol ];
                tests['fetchPositionRisk'] = [ symbol ];
                tests['setPositionMode'] = [ false, symbol ];
                tests['setMarginMode'] = [ symbol ];
                tests['fetchOpenInterestHistory'] = [ symbol ];
                tests['fetchFundingRateHistory'] = [ symbol ];
                tests['fetchFundingHistory'] = [ symbol ];
            }
        }
        // const combinedTests = exchange.deepExtend (this.publicTests, privateTests);
        await this.runTests (exchange, tests, false);
        return true; // required in c#
    }

    async testProxies (exchange: any) {
        // these tests should be synchronously executed, because of conflicting nature of proxy settings
        const proxyTestName = this.proxyTestFileName;
        // todo: temporary skip for sync py
        if (this.ext === 'py' && isSync ()) {
            return true;
        }
        // try proxy several times
        const maxRetries = 3;
        let exceptionMessageString: Str = undefined;
        for (let j = 0; j < maxRetries; j++) {
            try {
                await this.testMethod (proxyTestName, exchange, [], true);
                return true; // if successfull, then end the test
            } catch (e) {
                exceptionMessageString = exceptionMessage (e);
                await exchange.sleep (j * 1000);
            }
        }
        // if exception was set, then throw it
        if (exceptionMessageString !== undefined) {
            const errorMessage = '[TEST_FAILURE] Failed ' + proxyTestName + ' : ' + exceptionMessageString;
            // temporary comment the below, because c# transpilation failure
            // throw new Exchange Error (errorMessage.toString ());
            dump ('[TEST_WARNING]' + errorMessage);
        }
        return true;
    }

    checkConstructor (exchange: Exchange) {
        // todo: this might be moved in base tests later
        if (exchange.id === 'binance') {
            assert (exchange.hostname === undefined || exchange.hostname === '', 'binance.com hostname should be empty');
            const apiUrls = exchange.safeDict (exchange.urls, 'api', {});
            assert (apiUrls['public'] === 'https://api.binance.com/api/v3', 'https://api.binance.com/api/v3 does not match: ' + apiUrls['public']);
            const sapiApi = exchange.safeDict (exchange.api, 'sapi', {});
            const sapiGet = exchange.safeDict (sapiApi, 'get', {});
            assert (('lending/union/account' in sapiGet), 'SAPI should contain the endpoint lending/union/account, ' + jsonStringify (sapiGet));
        } else if (exchange.id === 'binanceus') {
            assert (exchange.hostname === 'binance.us', 'binance.us hostname does not match ' + exchange.hostname);
            const apiUrlsUs = exchange.safeDict (exchange.urls, 'api', {});
            assert (apiUrlsUs['public'] === 'https://api.binance.us/api/v3', 'https://api.binance.us/api/v3 does not match: ' + apiUrlsUs['public']);
            // todo: assert (!('lending/union/account' in exchange.api['sapi']['get']), 'SAPI should NOT contain the endpoint lending/union/account, ' + jsonStringify (exchange.api['sapi']['get']));
        }
    }

    async testReturnResponseHeaders (exchange: Exchange) {
        if (exchange.id !== 'binance') {
            return false; // this test is only for binance exchange for now
        }
        exchange.returnResponseHeaders = true;
        const ticker = await exchange.fetchTicker ('BTC/USDT');
        const info = ticker["info"];
        const headers = exchange.safeDict (info, "responseHeaders", {});
        const headersKeys = Object.keys (headers);
        assert (headersKeys.length > 0, 'Response headers should not be empty');
        const headerValues = Object.values (headers);
        assert (headerValues.length > 0, 'Response headers values should not be empty');
        exchange.returnResponseHeaders = false;
        return true;
    }

    async startTest (exchange: any, symbolArgv: any) {
        // we do not need to test aliases
        if (exchange.alias === true) {
            return true;
        }
        this.checkConstructor (exchange);
        // await this.testReturnResponseHeaders (exchange);
        if (this.sandbox || (getExchangeProp (exchange, 'sandbox') === true)) {
            exchange.setSandboxMode (true);
        }
        this.testHasProps (exchange);
        // because of python-async, we need proper `.close()` handling
        try {
            const result = await this.loadExchange (exchange);
            if (!result) {
                if (!isSync ()) {
                    await close (exchange);
                }
                return true;
            }
            // if (exchange.id === 'binance') {
            //     // we test proxies functionality just for one random exchange on each build, because proxy functionality is not exchange-specific, instead it's all done from base methods, so just one working sample would mean it works for all ccxt exchanges
            //     // await this.testProxies (exchange);
            // }
            await this.testExchange (exchange, symbolArgv);
            if (!isSync ()) {
                await close (exchange);
            }
        } catch (e) {
            if (!isSync ()) {
                await close (exchange);
            }
            throw e;
        }
        return true; // required in c#
    }

    testHasProps (exchange: Exchange) {
        const watchOrderBookSkips = this.getSkips (exchange, 'watchOrderBook');
        const fetchOrderBookSkips = this.getSkips (exchange, 'fetchOrderBook');
        // ensure with hardcoded list of required methods
        if (this.wsTests && (!exchange.safeBool (exchange.has, 'watchOrderBook', false)) && typeof watchOrderBookSkips !== 'string') {
            dump ('[TEST_FAILURE] Method "watchOrderBook" is not set in "has", please check the "has" property of exchange');
            exitScript (1);
        } else if (!this.wsTests && (!exchange.safeBool (exchange.has, 'fetchOrderBook', false)) && typeof fetchOrderBookSkips !== 'string') {
            dump ('[TEST_FAILURE] Method "fetchOrderBook" is not set in "has", please check the "has" property of exchange');
            exitScript (1);
        }
    }

    assertStaticError (cond:boolean, message: string, calculatedOutput: any, storedOutput: any, key: Str = undefined) {
        //  -----------------------------------------------------------------------------
        //  --- Init of static tests functions------------------------------------------
        //  -----------------------------------------------------------------------------
        // Fast path: the error message is only consumed when the assertion
        // fails, but `jsonStringify` of the (possibly large) computed and
        // stored outputs happens here on EVERY leaf/branch comparison.
        // That is cheap in JS but O(tree²) in the Rust port (each level
        // re-serialises its whole subtree) — it made `--responseTests`
        // take minutes. Bail out before stringifying when the check holds.
        if (cond) {
            return;
        }
        const calculatedString = jsonStringify (calculatedOutput);
        const storedString = jsonStringify (storedOutput);
        let errorMessage = message;
        if (key !== undefined) {
            errorMessage = '[' + key + ']';
        }
        errorMessage += ' computed: ' + storedString + ' stored: ' + calculatedString;
        assert (cond, errorMessage);
    }

    loadMarketsFromFile (id: string) {
        // load markets from file
        // to make this test as fast as possible
        // and basically independent from the exchange
        // so we can run it offline
        const filename = getRootDir () + './ts/src/test/static/markets/' + id + '.json';
        const content = ioFileRead (filename);
        return content;
    }

    loadEventsFromFile (id: string) {
        // prediction fixtures are cached as an event -> markets -> outcomes hierarchy under
        // static/events/<id>.json; returns undefined when the exchange has no events fixture
        const filename = getRootDir () + './ts/src/test/static/events/' + id + '.json';
        if (!ioFileExists (filename)) {
            return undefined;
        }
        return ioFileRead (filename);
    }

    loadCurrenciesFromFile (id: string) {
        const filename = getRootDir () + './ts/src/test/static/currencies/' + id + '.json';
        const content = ioFileRead (filename);
        return content;
    }

    loadStaticData (folder: string, targetExchange: Str = undefined) {
        const result: Dict = {};
        if (targetExchange !== undefined && targetExchange !== '') {
            // read a single exchange
            const path = folder + targetExchange + '.json';
            if (!ioFileExists (path)) {
                dump ('[WARN] tests not found: ' + path);
                return undefined;
            }
            result[targetExchange] = ioFileRead (path);
            return result;
        }
        const files = ioDirRead (folder);
        for (let i = 0; i < files.length; i++) {
            const file: string = files[i];
            // the only non-json entry in the static dirs is the prediction/ subfolder (prediction
            // fixtures live under static/<type>/prediction/). skip it by name — a string-equality
            // check the AST transpiler renders correctly in every language (indexOf/slice on this
            // entry mis-transpile in PHP: array_search / mb_strpos(...) < 0 / undefined)
            if (file === 'prediction') {
                continue;
            }
            const exchangeName = file.replace ('.json', '');
            const content = ioFileRead (folder + file);
            result[exchangeName] = content;
        }
        return result;
    }

    removeHostnamefromUrl (url: string) {
        if (url === undefined) {
            return undefined;
        }
        const urlParts = url.split ('/');
        let res = '';
        for (let i = 0; i < urlParts.length; i++) {
            if (i > 2) {
                const current = urlParts[i];
                if (current.indexOf ('?') > -1) {
                    // handle urls like this: /v1/account/accounts?AccessK
                    const currentParts = current.split ('?');
                    res += '/';
                    res += currentParts[0];
                    break;
                }
                res += '/';
                res += current;
            }
        }
        return res;
    }

    urlencodedToDict (url: Str) {
        const result: Dict = {};
        if (url === undefined) {
            return result;
        }
        const parts = url.split ('&');
        for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            const keyValue = part.split ('=');
            const keysLength = keyValue.length;
            if (keysLength !== 2) {
                continue;
            }
            const key = keyValue[0];
            let value = keyValue[1];
            if ((value !== undefined) && ((value.startsWith ('[')) || (value.startsWith ('{')))) {
                // some exchanges might return something like this: timestamp=1699382693405&batchOrders=[{\"symbol\":\"LTCUSDT\",\"side\":\"BUY\",\"newClientOrderI
                value = jsonParse (value);
            }
            result[key] = value;
        }
        return result;
    }

    // reproduces the JS falsiness of `!value` for the output values compared below.
    // note: a plain `value === 0` is not enough, php's strict comparison says `0.0 !== 0`, so a
    // computed float zero would not be treated as empty and would mismatch a stored null (#30082)
    isEmptyOutputValue (exchange: Exchange, value: any) {
        if ((value === undefined) || isNullValue (value) || (value === false) || (value === '')) {
            return true;
        }
        if (exchange.isDictionary (value) || Array.isArray (value)) {
            return false; // a non-empty container, `!value` is false for containers in js
        }
        if ((typeof value === 'string') || (typeof value === 'boolean')) {
            return false; // non-empty string / true, both handled above
        }
        // whatever is left is numeric - compare with inequalities so that int and float zero
        // are both detected in every language
        const numericValue = exchange.parseNumber (exchange.numberToString (value));
        return (numericValue !== undefined) && (numericValue <= 0) && (numericValue >= 0);
    }

    isVacantValue (exchange: Exchange, value: any) {
        // C# and Go only. The unified types are structs, so the two sides of the comparison
        // carry different key sets for reasons that are structural, not behavioural:
        //   - a struct field the venue never populated is still a field, and comes
        //     back as an explicit null the fixture may not carry (Balance.debt);
        //   - a unified key the struct has no field for cannot come back at all,
        //     however the fixture carries it (Order has no `fees` field, and the
        //     stored value is `[]` or a list of all-null Fee objects).
        // Neither direction is recoverable from the struct, so a key that is absent
        // on one side counts as a difference only when it actually carries data.
        if (isNullValue (value)) {
            return true;
        }
        if (Array.isArray (value)) {
            for (let i = 0; i < value.length; i++) {
                if (!this.isVacantValue (exchange, value[i])) {
                    return false;
                }
            }
            return true;
        }
        if (exchange.isDictionary (value)) {
            const valueDict = exchange.extend (value, {});
            const keys = Object.keys (valueDict);
            for (let i = 0; i < keys.length; i++) {
                if (!this.isVacantValue (exchange, exchange.safeValue (valueDict, keys[i]))) {
                    return false;
                }
            }
            return true;
        }
        return false;
    }

    countSignificantKeys (exchange: Exchange, target: any, otherKeys: string[]) {
        // count the keys of `target`, skipping those the other side does not have at
        // all and which carry no data here (see isVacantValue)
        const keys = Object.keys (target);
        let count = 0;
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (!(exchange.inArray (key, otherKeys)) && this.isVacantValue (exchange, exchange.safeValue (target, key))) {
                continue;
            }
            count = count + 1;
        }
        return count;
    }

    effectiveSkipKeys (exchange: Exchange, exchangeData: object, entry: object) {
        // 'forceCheckKeys' re-enables the full comparison (both presence and value)
        // for the listed keys in this one entry, overriding the file-level 'skipKeys'
        const rawSkipKeys = exchange.safeList (exchangeData, 'skipKeys', []);
        const forceCheckKeys = exchange.safeList (entry, 'forceCheckKeys', []);
        const skipKeys = [];
        for (let i = 0; i < rawSkipKeys.length; i++) {
            const key = rawSkipKeys[i];
            if (!(exchange.inArray (key, forceCheckKeys))) {
                skipKeys.push (key);
            }
        }
        return skipKeys;
    }

    assertNewAndStoredOutputInner (exchange: Exchange, skipKeys: string[], newOutput: any, storedOutput: any, strictTypeCheck = true, assertingKey: Str = undefined) {
        if (isNullValue (newOutput) && isNullValue (storedOutput)) {
            return true;
            // c# requirement
        }
        const newOutputIsEmpty = this.isEmptyOutputValue (exchange, newOutput);
        const storedOutputIsEmpty = this.isEmptyOutputValue (exchange, storedOutput);
        if (newOutputIsEmpty && storedOutputIsEmpty) {
            return true;
            // c# requirement
        }
        if ((this.lang === 'C#') || (this.lang === 'GO')) {
            // a struct is never null: an absent `fee` comes back as a Fee whose every
            // field is null, and an absent `fees` as []. The stored fixture writes the
            // same thing as a bare null. Treat "carries no data" as equal on both
            // sides, but only when neither side carries data (see isVacantValue).
            if (this.isVacantValue (exchange, newOutput) && this.isVacantValue (exchange, storedOutput)) {
                return true;
            }
        }

        // if needed convert stringified jsons to objects
        if ((typeof storedOutput === 'string') && (typeof newOutput === 'string') && storedOutput.startsWith ('{') && newOutput.startsWith ('{')) {
            storedOutput = jsonParse (storedOutput);
            newOutput = jsonParse (newOutput);
        }

        if (exchange.isDictionary (storedOutput) && exchange.isDictionary (newOutput)) {
            const storedOutputDict = exchange.extend (storedOutput, {});
            const newOutputDict = exchange.extend (newOutput, {});
            const storedOutputKeys = Object.keys (storedOutputDict);
            const newOutputKeys = Object.keys (newOutputDict);
            let storedKeysLength = storedOutputKeys.length;
            let newKeysLength = newOutputKeys.length;
            if ((this.lang === 'C#') || (this.lang === 'GO')) {
                // the unified types are structs there, so an unpopulated field still
                // comes back (as an explicit null) and a unified key with no struct
                // field cannot come back at all; count only the keys that carry data
                storedKeysLength = this.countSignificantKeys (exchange, storedOutputDict, newOutputKeys);
                newKeysLength = this.countSignificantKeys (exchange, newOutputDict, storedOutputKeys);
            }
            this.assertStaticError (storedKeysLength === newKeysLength, 'output length mismatch', storedOutput, newOutput);
            // iterate over the keys
            for (let i = 0; i < storedOutputKeys.length; i++) {
                const key = storedOutputKeys[i];
                if (!(exchange.inArray (key, newOutputKeys))) {
                    if (((this.lang === 'C#') || (this.lang === 'GO')) && this.isVacantValue (exchange, exchange.safeValue (storedOutput, key))) {
                        continue; // the struct has no field for it and it carries no data
                    }
                    this.assertStaticError (false, 'output key missing: ' + key, storedOutput, newOutput);
                }
                if (exchange.inArray (key, skipKeys)) {
                    continue; // the key must be present (asserted above), but its value is not compared
                }
                const storedValue = exchange.safeValue (storedOutput, key);
                const newValue = exchange.safeValue (newOutput, key);
                // Recurse into the *inner* (non-try/catch) variant: the
                // wrapper's try/catch is only for top-level failure
                // reporting, and in the Rust port it transpiles to a
                // `catch_unwind` per node — setting that up at every one
                // of a result's thousands of nodes made `--responseTests`
                // take minutes. A failure still unwinds to the single
                // top-level wrapper.
                this.assertNewAndStoredOutputInner (exchange, skipKeys, newValue, storedValue, strictTypeCheck, key);
            }
        // `newOutput !== undefined` is redundant in JS (Array.isArray (undefined) is false) but
        // required in C#: Array.isArray transpiles to a `.GetType()` probe that throws on null,
        // so a stored list against a computed null crashed here instead of failing the assert.
        } else if ((storedOutput !== undefined) && (newOutput !== undefined) && Array.isArray (storedOutput) && (Array.isArray (newOutput))) {
            const storedArrayLength = storedOutput.length;
            const newArrayLength = newOutput.length;
            this.assertStaticError (storedArrayLength === newArrayLength, 'output length mismatch', storedOutput, newOutput);
            for (let i = 0; i < storedOutput.length; i++) {
                const storedItem = storedOutput[i];
                const newItem = newOutput[i];
                this.assertNewAndStoredOutputInner (exchange, skipKeys, newItem, storedItem, strictTypeCheck);
            }
        } else {
            // built-in types like strings, numbers, booleans
            const sanitizedNewOutput = (isNullValue (newOutput)) ? undefined : newOutput; // we store undefined as nulls in the json file so we need to convert it back
            const sanitizedStoredOutput = (isNullValue (storedOutput)) ? undefined : storedOutput;
            // a truthiness test here turns a real 0 / 0.0 / "" into "undefined", which a
            // typed core hits constantly (its Num fields are real doubles, so an unset
            // cost arrives as 0.0 rather than as a string). Test for undefined instead.
            const newOutputString = (sanitizedNewOutput !== undefined) ? sanitizedNewOutput.toString () : "undefined";
            const storedOutputString = (sanitizedStoredOutput !== undefined) ? sanitizedStoredOutput.toString () : "undefined";
            const messageError = 'output value mismatch:' + newOutputString + ' != ' + storedOutputString;
            if (strictTypeCheck && (this.lang !== 'C#')) { // in c# types are different, so we can't do strict type check
                // upon building the request we want strict type check to make sure all the types are correct
                // when comparing the response we want to allow some flexibility, because a 50.0 can be equal to 50 after saving it to the json file
                this.assertStaticError (sanitizedNewOutput === sanitizedStoredOutput, messageError, storedOutput, newOutput, assertingKey);
            } else {
                const isComputedBool = (typeof sanitizedNewOutput === 'boolean');
                const isStoredBool = (typeof sanitizedStoredOutput === 'boolean');
                const isComputedString = (typeof sanitizedNewOutput === 'string');
                const isStoredString = (typeof sanitizedStoredOutput === 'string');
                const isComputedUndefined = (sanitizedNewOutput === undefined);
                const isStoredUndefined = (sanitizedStoredOutput === undefined);
                const shouldBeSame = (isComputedBool === isStoredBool) && (isComputedString === isStoredString) && (isComputedUndefined === isStoredUndefined);
                if (!shouldBeSame && ((this.lang === 'PY') || (this.lang === 'C#') || (this.lang === 'GO')) && !isComputedBool && !isStoredBool && !isComputedUndefined && !isStoredUndefined) {
                    // python parses json numbers natively (arbitrary-precision ints), while fixtures
                    // captured under number-quoting store them as strings - compare numerically like C#/GO
                    // c#: a typed core returns the unified `Num` fields as a real double, whereas the
                    // fixture was captured through the untyped path and kept the venue's quoted string
                    // (cost "0.02" vs 0.02) - same value, different json spelling; go structs likewise
                    // pass the sanitized VALUES, not their string forms: C# renders a small
                    // double as "6.79E-05", which parseToNumeric cannot parse. And only the
                    // STRING side needs parsing - parseToNumeric round-trips a double through
                    // numberToString/decimal and drops its last significant digit, so a real
                    // 81003.30644700001 stopped matching the stored "81003.306447000009".
                    let isNumber = false;
                    let computedNumeric = sanitizedNewOutput;
                    let storedNumeric = sanitizedStoredOutput;
                    try {
                        if (isComputedString) {
                            computedNumeric = exchange.parseToNumeric (sanitizedNewOutput);
                        }
                        if (isStoredString) {
                            storedNumeric = exchange.parseToNumeric (sanitizedStoredOutput);
                        }
                        isNumber = true;
                    } catch (e) {
                        isNumber = false;
                    }
                    if (isNumber) {
                        this.assertStaticError (computedNumeric === storedNumeric, messageError, storedOutput, newOutput, assertingKey);
                        return true;
                    }
                }
                this.assertStaticError (shouldBeSame, 'output type mismatch', storedOutput, newOutput, assertingKey);
                const isBoolean = isComputedBool || isStoredBool;
                const isString = isComputedString || isStoredString;
                const isUndefined = isComputedUndefined || isStoredUndefined; // undefined is a perfetly valid value
                if (isBoolean || isString || isUndefined)  {
                    if ((this.lang === 'C#') || (this.lang === 'GO')) {
                        // tmp c# number comparsion
                        let isNumber = false;
                        try {
                            exchange.parseToNumeric (sanitizedNewOutput);
                            isNumber = true;
                        } catch (e) {
                            // if we can't parse it to number, then it's not a number
                            isNumber = false;
                        }
                        if (isNumber) {
                            this.assertStaticError (exchange.parseToNumeric (sanitizedNewOutput) === exchange.parseToNumeric (sanitizedStoredOutput), messageError, storedOutput, newOutput, assertingKey);
                            return true;
                        } else {
                            this.assertStaticError (convertAscii (newOutputString) === convertAscii (storedOutputString), messageError, storedOutput, newOutput, assertingKey);
                            return true;
                        }
                    } else {
                        this.assertStaticError (convertAscii (newOutputString) === convertAscii (storedOutputString), messageError, storedOutput, newOutput, assertingKey);
                        return true;
                    }
                } else {
                    if (this.lang === "C#") { // tmp fix, stil failing with the "1.0" != "1" error
                        const stringifiedNewOutput = exchange.numberToString (sanitizedNewOutput) as string;
                        const stringifiedStoredOutput = exchange.numberToString (sanitizedStoredOutput) as string;
                        this.assertStaticError (stringifiedNewOutput.toString () === stringifiedStoredOutput.toString (), messageError, storedOutput, newOutput, assertingKey);
                    } else {
                        const numericNewOutput =  exchange.parseToNumeric (newOutputString);
                        const numericStoredOutput = exchange.parseToNumeric (storedOutputString);
                        this.assertStaticError (numericNewOutput === numericStoredOutput, messageError, storedOutput, newOutput, assertingKey);
                    }
                }
            }
        }
        return true; // c# requ
    }

    assertNewAndStoredOutput (exchange: Exchange, skipKeys: string[], newOutput: any, storedOutput: any, strictTypeCheck = true, assertingKey: Str = undefined) {
        let res = true;
        try {
            res = this.assertNewAndStoredOutputInner (exchange, skipKeys, newOutput, storedOutput, strictTypeCheck, assertingKey);
        } catch (e) {
            if (this.info) {
                const errorMessage = this.varToString (newOutput) + '(calculated)' + ' != ' + this.varToString (storedOutput) + '(stored)';
                dump ('[TEST_FAILURE_DETAIL]' + errorMessage);
            }
            throw e;
        }
        return res;
    }

    varToString (obj:any = undefined) {
        let newString: Str = undefined;
        if (obj === undefined) {
            newString = 'undefined';
        } else if (isNullValue (obj)) {
            newString = 'null';
        } else {
            newString = jsonStringify (obj);
        }
        return newString;
    }

    assertStaticRequestOutput (exchange: any, type: Str, skipKeys: string[], storedUrl: string, requestUrl: string, storedOutput: any, newOutput: Str, storedOutputStr: Str) {
        if (storedUrl !== requestUrl) {
            // remove the host part from the url
            const firstPath = this.removeHostnamefromUrl (storedUrl);
            const secondPath = this.removeHostnamefromUrl (requestUrl);
            this.assertStaticError (firstPath === secondPath, 'url mismatch', firstPath, secondPath);
        }
        // body (aka storedOutput and newOutput) is not defined and information is in the url
        // example: "https://open-api.bingx.com/openApi/spot/v1/trade/order?quoteOrderQty=5&side=BUY&symbol=LTC-USDT&timestamp=1698777135343&type=MARKET&signature=d55a7e4f7f9dbe56c4004c9f3ab340869d3cb004e2f0b5b861e5fbd1762fd9a0
        if ((storedOutput === undefined) && (newOutput === undefined)) {
            if ((storedUrl !== undefined) && (requestUrl !== undefined)) {
                const storedUrlParts = storedUrl.split ('?');
                const newUrlParts = requestUrl.split ('?');
                const storedUrlQuery = exchange.safeString (storedUrlParts, 1);
                const newUrlQuery = exchange.safeString (newUrlParts, 1);
                if ((storedUrlQuery === undefined) && (newUrlQuery === undefined)) {
                    // might be a get request without any query parameters
                    // example: https://api.gateio.ws/api/v4/delivery/usdt/positions
                    return true;
                }
                const storedUrlParams = this.urlencodedToDict (storedUrlQuery);
                const newUrlParams = this.urlencodedToDict (newUrlQuery);
                this.assertNewAndStoredOutput (exchange, skipKeys, newUrlParams, storedUrlParams);
                return true;
            }
        // body is defined
        }
        let newOutputVal: any = undefined;
        if (newOutput !== undefined) {
            newOutputVal = newOutput;
        }
        if (type === 'json' && (storedOutput !== undefined) && (newOutput !== undefined)) {
            if (typeof storedOutput === 'string') {
                storedOutput = jsonParse (storedOutput);
            }
            if (typeof newOutput === 'string') {
                newOutputVal = jsonParse (newOutput);
            }
        } else if (type === 'urlencoded' && (storedOutput !== undefined) && (newOutput !== undefined)) {
            storedOutput = this.urlencodedToDict (storedOutputStr);
            newOutputVal = this.urlencodedToDict (newOutput);
        } else if (type === 'both') {
            if ((storedOutputStr !== undefined) && ((storedOutputStr.startsWith ('{') === true) || (storedOutputStr.startsWith ('[') === true))) {
                storedOutput = jsonParse (storedOutput);
                newOutputVal = jsonParse (newOutput);
            } else {
                storedOutput = this.urlencodedToDict (storedOutputStr);
                newOutputVal = this.urlencodedToDict (newOutput);

            }
        }
        this.assertNewAndStoredOutput (exchange, skipKeys, newOutputVal, storedOutput);
        return true;
    }

    assertStaticIsolatedPosition (exchange: Exchange, entry: any) {
        if (!exchange.isDictionary (entry)) {
            return true;
        }
        const marginMode = exchange.safeString (entry, 'marginMode');
        if (marginMode !== 'isolated') {
            return true;
        }
        const side = exchange.safeString (entry, 'side');
        const entryPrice = exchange.safeNumber (entry, 'entryPrice');
        const liquidationPrice = exchange.safeNumber (entry, 'liquidationPrice');
        const contracts = exchange.safeNumber (entry, 'contracts');
        const contractSize = exchange.safeNumber (entry, 'contractSize');
        const maintenanceMargin = exchange.safeNumber (entry, 'maintenanceMargin');
        const collateral = exchange.safeNumber (entry, 'collateral');
        const initialMargin = exchange.safeNumber (entry, 'initialMargin');
        const unrealizedPnl = exchange.safeNumber (entry, 'unrealizedPnl');
        if ((entryPrice !== undefined) && (liquidationPrice !== undefined) && (entryPrice > 0) && (liquidationPrice > 0)) {
            if (side === 'long') {
                this.assertStaticError (liquidationPrice < entryPrice, 'isolated long liquidationPrice should be less than entryPrice', entryPrice, liquidationPrice);
            } else if (side === 'short') {
                this.assertStaticError (liquidationPrice > entryPrice, 'isolated short liquidationPrice should be greater than entryPrice', entryPrice, liquidationPrice);
            }
        }
        let entryMargin = undefined;
        if (collateral !== undefined) {
            if ((unrealizedPnl !== undefined) && (collateral !== initialMargin)) {
                entryMargin = collateral - unrealizedPnl;
            } else {
                entryMargin = collateral;
            }
        } else if (initialMargin !== undefined) {
            entryMargin = initialMargin;
        }
        if ((entryMargin !== undefined) && (entryPrice !== undefined) && (liquidationPrice !== undefined) && (contracts !== undefined) && (contractSize !== undefined) && (maintenanceMargin !== undefined)) {
            if ((entryMargin > 0) && (entryPrice > 0) && (liquidationPrice > 0) && (contracts > 0) && (contractSize > 0) && (maintenanceMargin > 0)) {
                const symbol = exchange.safeString (entry, 'symbol');
                const market = (symbol !== undefined) ? exchange.safeDict (exchange.markets, symbol) : undefined;
                const isInverse = (market !== undefined) && exchange.safeBool (market, 'inverse', false);
                let priceDiff = 0;
                if (isInverse) {
                    const invEntry = 1 / entryPrice;
                    const invLiq = 1 / liquidationPrice;
                    priceDiff = (invEntry > invLiq) ? (invEntry - invLiq) : (invLiq - invEntry);
                } else {
                    priceDiff = (entryPrice > liquidationPrice) ? (entryPrice - liquidationPrice) : (liquidationPrice - entryPrice);
                }
                const lossFromEntry = priceDiff * contracts * contractSize;
                const calculatedMm = entryMargin - lossFromEntry;
                this.assertStaticError (calculatedMm > 0, 'isolated position remaining collateral at liquidationPrice should be greater than 0', maintenanceMargin, calculatedMm);
                const mmDiff = (calculatedMm > maintenanceMargin) ? (calculatedMm - maintenanceMargin) : (maintenanceMargin - calculatedMm);
                const maxTolerance = entryMargin * 0.05;
                this.assertStaticError (mmDiff <= maxTolerance, 'isolated position maintenanceMargin does not match remaining collateral at liquidationPrice', maintenanceMargin, calculatedMm);
            }
        }
        return true;
    }

    assertStaticIsolatedPositions (exchange: Exchange, method: string, output: any) {
        if ((method === 'fetchPosition') || (method === 'fetchPositions') || (method === 'fetchPositionsForSymbol') || (method === 'fetchPositionsRisk')) {
            if (Array.isArray (output)) {
                const outputLength = output.length;
                for (let i = 0; i < outputLength; i++) {
                    this.assertStaticIsolatedPosition (exchange, output[i]);
                }
            } else if (exchange.isDictionary (output)) {
                this.assertStaticIsolatedPosition (exchange, output);
            }
        }
        return true;
    }

    assertStaticResponseOutput (exchange: Exchange, skipKeys: string[], computedResult: any, storedResult: any) {
        this.assertNewAndStoredOutput (exchange, skipKeys, computedResult, storedResult, false);
    }

    sanitizeDataInput (input: any) {
        // remove nulls and replace with unefined instead
        if (input === undefined) {
            return undefined;
        }
        const newInput: List = [];
        for (let i = 0; i < input.length; i++) {
            const current = input[i];
            if (isNullValue (current)) {
                newInput.push (undefined);
            } else {
                newInput.push (current);
            }
        }
        return newInput;
    }

    async testRequestStatically (exchange: any, method: string, data: Dict, type: Str, skipKeys: string[]) {
        let output: Str = undefined;
        let requestUrl: Str = undefined;
        if (this.info) {
            dump ('[INFO] STATIC REQUEST TEST:', method, ':', data['description']);
        }
        try {
            const inputArgs = exchange.safeList (data, 'input');
            if (!isSync ()) {
                await callExchangeMethodDynamically (exchange, method, this.sanitizeDataInput (inputArgs));
            } else {
                callExchangeMethodDynamicallySync (exchange, method, this.sanitizeDataInput (inputArgs));
            }
        } catch (e) {
            if (!(e instanceof InvalidProxySettings)) {
                // if it's not a BadRequest, it means our request was not created succesfully
                // so we might have an error in the request creation
                throw e;
            }
            output = exchange.last_request_body;
            requestUrl = exchange.last_request_url;
        }
        try {
            const callOutput = exchange.safeValue (data, 'output');
            const callOutputStr = exchange.safeString (data, 'output');
            const storedUrl = exchange.safeString (data, 'url');
            this.assertStaticRequestOutput (exchange, type, skipKeys, storedUrl as string, requestUrl as string, callOutput, output, callOutputStr);
            // optional per-test header pinning. only the keys the fixture lists are compared, so a
            // fixture can pin one auth header without freezing the whole header set. this is the
            // only cross-language assertion on header *names*, which the php transpiler can
            // silently corrupt when a header literal contains a local/parameter name of sign ()
            const storedHeaders = exchange.safeDict (data, 'headers');
            if (storedHeaders !== undefined) {
                const sentHeaders = (exchange.last_request_headers !== undefined) ? exchange.last_request_headers : {};
                const storedHeaderKeys = Object.keys (storedHeaders);
                for (let i = 0; i < storedHeaderKeys.length; i++) {
                    const headerKey = storedHeaderKeys[i];
                    const storedHeaderValue = storedHeaders[headerKey];
                    const sentHeaderValue = exchange.safeString (sentHeaders, headerKey);
                    this.assertStaticError (sentHeaderValue === storedHeaderValue, 'header mismatch for ' + headerKey, storedHeaderValue, sentHeaderValue);
                }
            }
        }
        catch (e) {
            this.requestTestsFailed = true;
            const errorMessage = '[' + this.lang + '][STATIC_REQUEST]' + '[' + exchange.id + ']' + '[' + method + ']' + '[' + data['description'] + ']' + exceptionMessage (e);
            dump ('[TEST_FAILURE]' + errorMessage);
        }
        return true;
    }

    async testResponseStatically (exchange: any, method: string, skipKeys: string[], data: Dict) {
        const expectedResult = exchange.safeValue (data, 'parsedResponse');
        // 'httpResponseByUrl' serves a body per url fragment for methods that call several
        // endpoints; the typed ports narrow each body to the shape its api leaf declares,
        // so one shared 'httpResponse' cannot cover two differently-shaped endpoints
        const responsesByUrl = exchange.safeDict (data, 'httpResponseByUrl');
        let mockedExchange = exchange;
        if (responsesByUrl !== undefined) {
            mockedExchange = setFetchResponseByUrl (exchange, responsesByUrl);
        } else {
            mockedExchange = setFetchResponse (exchange, data['httpResponse']);
        }
        if (this.info) {
            dump ('[INFO] STATIC RESPONSE TEST:', method, ':', data['description']);
        }
        try {
            const inputArgs = exchange.safeList (data, 'input');
            if (!isSync ()) {
                const unifiedResult = await callExchangeMethodDynamically (exchange, method, this.sanitizeDataInput (inputArgs));
                this.assertStaticResponseOutput (mockedExchange, skipKeys, unifiedResult, expectedResult);
                this.assertStaticIsolatedPositions (mockedExchange, method, expectedResult);
            } else {
                const unifiedResultSync = callExchangeMethodDynamicallySync (exchange, method, this.sanitizeDataInput (inputArgs));
                this.assertStaticResponseOutput (mockedExchange, skipKeys, unifiedResultSync, expectedResult);
                this.assertStaticIsolatedPositions (mockedExchange, method, expectedResult);
            }
        }
        catch (e) {
            this.responseTestsFailed = true;
            const errorMessage = '[' + this.lang + '][STATIC_RESPONSE]' + '[' + exchange.id + ']' + '[' + method + ']' + '[' + data['description'] + ']' + exceptionMessage (e);
            dump ('[TEST_FAILURE]' + errorMessage);
        }
        setFetchResponse (exchange, undefined); // reset state
        return true;
    }

    wsRequestWasSent (exchange: any, url: string, id: string) {
        const sentMessages = getWsSentMessages (exchange, url);
        for (let i = 0; i < sentMessages.length; i++) {
            if (exchange.safeString (sentMessages[i], 'id') === id) {
                return true;
            }
        }
        return false;
    }

    async injectWsMessages (exchange: any, url: string, messages: List, sequential = false) {
        // before every frame, wait until the watch flow is actually awaiting
        // something — a fixed head-start sleep is not enough on slow ci
        // runners and the frame's resolution would be dropped
        for (let i = 0; i < messages.length; i++) {
            let waited = 0;
            while (!wsClientHasPendingFutures (exchange, url) && (waited < 5000)) {
                await exchange.sleep (50);
                waited = waited + 50;
            }
            // a reply frame must not arrive before its request was sent, or it is dropped
            const frameId = exchange.safeString (messages[i], 'id');
            let waitedSent = 0;
            while ((frameId !== undefined) && !this.wsRequestWasSent (exchange, url, frameId) && (waitedSent < 5000)) {
                await exchange.sleep (50);
                waitedSent = waitedSent + 50;
            }
            // a frame given as { "binary": "<base16>" } is replayed as a binary frame (e.g. SBE)
            let frame = messages[i];
            const binaryFrame = exchange.safeString (frame, 'binary');
            if (binaryFrame !== undefined) {
                frame = exchange.base16ToBinary (binaryFrame);
            }
            injectWsMessage (exchange, url, frame);
            // threaded runtimes resolve futures on another thread — wait for
            // the consumed frame to settle so the pending check above does not
            // observe a stale future and burn the next frame early; frames
            // that resolve nothing (e.g. subscribe acks) fall through on the
            // timeout
            let settled = 0;
            while (wsClientHasPendingFutures (exchange, url) && (settled < 500)) {
                await exchange.sleep (20);
                settled = settled + 20;
            }
        }
        await exchange.sleep (50);
        if (sequential) {
            // a watch call of a sequence can register its future after every
            // frame was already consumed — keep rejecting until the watch side
            // reports completion (the rejections force it to finish). the time
            // bound is a backstop for threaded runtimes where this task can be
            // executed inline on a stack that blocks the watch side (forkjoin
            // work stealing): give up eventually so the stack unwinds instead
            // of deadlocking
            let waitedDone = 0;
            while (!isWsTestCompleted (exchange, url) && (waitedDone < 30000)) {
                rejectPendingWsFutures (exchange, url);
                await exchange.sleep (50);
                waitedDone = waitedDone + 50;
            }
        }
        // reject anything still pending so a wrong fixture fails fast
        // instead of hanging the test run forever
        rejectPendingWsFutures (exchange, url);
        return true; // c# methods used with promiseAll need to return something
    }

    async watchAndAssertSequence (exchange: any, url: string, method: string, input: any, skipKeys: string[], expectedResults: List) {
        // await the watch method once per expected result: each injected frame
        // resolves the pending future, so successive awaits observe the
        // successive states (e.g. an order going from open to closed)
        try {
            for (let i = 0; i < expectedResults.length; i++) {
                const result = await callExchangeMethodDynamically (exchange, method, input);
                // ws structures can be live typed objects (e.g. orderbooks) in some
                // runtimes — roundtrip through json so the deep-compare sees plain
                // dicts in every language
                const unifiedResult = jsonParse (jsonStringify (result));
                this.assertStaticResponseOutput (exchange, skipKeys, unifiedResult, expectedResults[i]);
            }
        } catch (e) {
            // let the injector's rejection loop exit before the caller reports
            // — the explicit try/catch also keeps the java transpilation
            // compilable (checked exceptions)
            markWsTestCompleted (exchange, url);
            throw e;
        }
        markWsTestCompleted (exchange, url);
        return true; // c# methods used with promiseAll need to return something
    }

    assertWsSentMessages (exchange: any, url: string, data: Dict) {
        // the ws analog of the static request tests: assert the frames the
        // watch method sent over the mocked transport (subscribe requests etc)
        const expectedSent = exchange.safeList (data, 'sentMessages');
        if (expectedSent === undefined) {
            return;
        }
        // ids/signatures/timestamps inside outgoing frames can be volatile —
        // exclude them per entry without touching the response skipKeys
        const sentSkipKeys = exchange.safeList (data, 'sentSkipKeys', []);
        const sentMessages = getWsSentMessages (exchange, url);
        const sentLength = sentMessages.length;
        const expectedLength = expectedSent.length;
        assert (sentLength === expectedLength, 'sent ws messages count mismatch: sent ' + sentLength.toString () + ', expected ' + expectedLength.toString () + ' ' + jsonStringify (sentMessages));
        for (let i = 0; i < expectedLength; i++) {
            const unifiedSent = jsonParse (jsonStringify (sentMessages[i]));
            this.assertStaticResponseOutput (exchange, sentSkipKeys, unifiedSent, expectedSent[i]);
        }
    }

    async testWsStatically (exchange: any, method: string, skipKeys: string[], data: Dict) {
        const url = exchange.safeString (data, 'url');
        setupWsMockTransport (exchange, url);
        const httpResponse = exchange.safeValue (data, 'httpResponse');
        if (httpResponse !== undefined) {
            // some watch methods fetch a rest snapshot (e.g. watchOrderBook)
            setFetchResponse (exchange, httpResponse);
        }
        if (this.info) {
            dump ('[INFO] STATIC WS TEST:', method, ':', data['description']);
        }
        try {
            const messages = exchange.safeList (data, 'messages', []);
            const input = this.sanitizeDataInput (exchange.safeList (data, 'input'));
            const expectedResults = exchange.safeList (data, 'parsedResponses');
            if (expectedResults !== undefined) {
                // 'parsedResponses' asserts one result per successive watch
                // resolution (e.g. an order going from open to closed)
                // start the injector before the watch side: it must never sit
                // queued while the watch chain blocks on a join — a forkjoin
                // worker could execute it inline on the blocked stack and the
                // rejection loop would then wait on the very watch side it is
                // buried on top of
                const promises = [
                    this.injectWsMessages (exchange, url, messages, true),
                    this.watchAndAssertSequence (exchange, url, method, input, skipKeys, expectedResults),
                ];
                await Promise.all (promises);
                this.assertWsSentMessages (exchange, url, data);
            } else {
                // 'parsedResponse' asserts the final state after every frame
                // was replayed — live structures like orderbooks keep updating
                // after the first resolution, so serialize only at the end
                const promises = [
                    callExchangeMethodDynamically (exchange, method, input),
                    this.injectWsMessages (exchange, url, messages),
                ];
                const results = await Promise.all (promises);
                const unifiedResult = jsonParse (jsonStringify (results[0]));
                this.assertStaticResponseOutput (exchange, skipKeys, unifiedResult, data['parsedResponse']);
                this.assertWsSentMessages (exchange, url, data);
            }
        } catch (e) {
            this.staticWsTestsFailed = true;
            const errorMessage = '[' + this.lang + '][STATIC_WS]' + '[' + exchange.id + ']' + '[' + method + ']' + '[' + data['description'] + ']' + exceptionMessage (e);
            dump ('[TEST_FAILURE]' + errorMessage);
        }
        setFetchResponse (exchange, undefined); // reset state
        return true;
    }

    async testExchangeWsStatically (exchangeName: string, exchangeData: Dict, testName: Str = undefined) {
        let exchange = this.initOfflineExchange (exchangeName, true);
        const globalOptions = exchange.safeDict (exchangeData, 'options', {});
        const methods = exchange.safeDict (exchangeData, 'methods', {});
        const methodsNames = Object.keys (methods);
        for (let i = 0; i < methodsNames.length; i++) {
            const method = methodsNames[i];
            const results = exchange.safeList (methods, method, []);
            for (let j = 0; j < results.length; j++) {
                const result = exchange.safeDict (results, j, {});
                const description = result['description'];
                if ((testName !== undefined) && (testName !== description)) {
                    continue;
                }
                // a fresh exchange per entry: ws caches (trades, orderbooks,
                // ohlcvs) and request-id counters survive between watch calls
                // and would leak state across entries otherwise
                exchange = this.initOfflineExchange (exchangeName, true);
                const isDisabled = exchange.safeBool (result, 'disabled', false);
                if (isDisabled) {
                    continue;
                }
                const disabledString = exchange.safeString (result, 'disabled', '');
                if (disabledString !== '') {
                    continue;
                }
                const isDisabledCSharp = exchange.safeString (result, 'disabledCS');
                if ((isDisabledCSharp !== undefined) && (this.lang === 'C#')) {
                    continue;
                }
                const isDisabledGo = exchange.safeString (result, 'disabledGO');
                if ((isDisabledGo !== undefined) && (this.lang === 'GO')) {
                    continue;
                }
                const isDisabledJava = exchange.safeString (result, 'disabledJava');
                if ((isDisabledJava !== undefined) && (this.lang === 'java')) {
                    continue;
                }
                const isDisabledPhp = exchange.safeString (result, 'disabledPHP');
                if ((isDisabledPhp !== undefined) && (this.lang === 'PHP')) {
                    continue;
                }
                const isDisabledRust = exchange.safeString (result, 'disabledRS');
                if ((isDisabledRust !== undefined) && (this.lang === 'RUST')) {
                    continue;
                }
                exchange.extendExchangeOptions (globalOptions);
                const testExchangeOptions = exchange.safeValue (result, 'options', {});
                exchange.extendExchangeOptions (testExchangeOptions);
                const apiKey = exchange.safeString (result, 'apiKey');
                if (!exchange.isEmptyString (apiKey)) {
                    exchange.apiKey = (apiKey as string).toString ();
                }
                const secret = exchange.safeString (result, 'secret');
                if (!exchange.isEmptyString (secret)) {
                    exchange.secret = (secret as string).toString ();
                }
                const skipKeys = this.effectiveSkipKeys (exchange, exchangeData, result);
                await this.testWsStatically (exchange, method, skipKeys, result);
                if (!isSync ()) {
                    await close (exchange);
                }
            }
        }
        return true; // in c# methods that will be used with promiseAll need to return something
    }

    initOfflineExchange (exchangeName: string, isWs: boolean = false) {
        // prediction exchanges load their outcome markets from an event -> markets -> outcomes
        // fixture (static/events/<id>.json) instead of the markets/currencies fixtures. this is the
        // standard prediction path (kalshi/limitless/myriad/polymarket/hyperliquid all ship one) and
        // is required for ids present in both namespaces (e.g. hyperliquid), whose markets/<id>.json
        // holds the crypto markets. when a fixture is present, skip markets/currencies entirely so
        // setMarkets rebuilds cleanly from the outcome markets
        let predictionEvents: Dict[] | undefined = undefined;
        if (this.predictionTests) {
            predictionEvents = this.loadEventsFromFile (exchangeName);
        }
        let markets = undefined;
        let currencies: Currencies | undefined = undefined;
        if (predictionEvents === undefined) {
            markets = this.loadMarketsFromFile (exchangeName);
            currencies = this.loadCurrenciesFromFile (exchangeName);
        }
        let wasmExecPath: Str = undefined;
        let libraryPath: Str = undefined;
        // const wasmExecPath = getRootDir () + '/src/test/static/binaries/wasm_exec.js';
        // const ligherWasmPath = getRootDir () + 'ts/src/test/static/binaries/lighter-signer.wasm';
        // const binaryPath = getRootDir () + '/ts/src/test/static/binaries/lighter-signer-linux-amd64.so';
        // const librarypath = (this.lang === 'JS') ? ligherWasmPath : binaryPath;
        const basePath = getRootDir () + 'ts/src/test/static/binaries/';
        if (exchangeName === 'lighter') {
            if (this.lang === 'JS') {
                wasmExecPath = basePath + 'wasm_exec.js';
                libraryPath = basePath + 'lighter-signer.wasm';
            } else {
                if (isWindows ()) {
                    libraryPath = basePath + 'lighter-signer-windows-amd64.dll';
                } else if (isLinux ()) {
                    if (isAmd64 ()) {
                        libraryPath = basePath + 'lighter-signer-linux-amd64.so';
                    } else {
                        libraryPath = basePath + 'lighter-signer-linux-arm64.so';
                    }
                } else {
                    if (isAmd64 ()) {
                        libraryPath = basePath + 'lighter-signer-darwin-x86.dylib';
                    } else {
                        libraryPath = basePath + 'lighter-signer-darwin-arm64.dylib';
                    }
                }
            }
        }
        const options = {
            "markets":markets,
            "currencies":currencies,
            "enableRateLimit":false,
            "rateLimit":1,
            // we add "proxy" 2 times to intentionally trigger InvalidProxySettings
            "httpProxy":"http://fake:8080",
            "httpsProxy":"http://fake:8080",
            "apiKey":"key",
            "secret":"secretsecret",
            "password":"password",
            "walletAddress":"wallet",
            "privateKey":"0xff3bdd43534543d421f05aec535965b5050ad6ac15345435345435453495e771",
            "uid":"uid",
            "token":"token",
            "login":"login",
            "accountId":"12345",
            "accounts":[
                {
                    "id":"myAccount",
                    "code":"USDT"
                },
                {
                    "id":"myAccount",
                    "code":"USDC"
                }
            ],
            "options":{
                "enableUnifiedAccount":true,
                "enableUnifiedMargin":false,
                "accessToken":"token",
                "expires":999999999999999,
                "leverageBrackets":{
                },
                "libraryPath": libraryPath,
                "wasmExecPath": wasmExecPath
            }
        };
        if (exchangeName === 'grvt') {
            options['apiKey'] = "";
            options['secret'] = "";
        }
        if (exchangeName === 'backpack') {
            // Ed25519 requires a base64-encoded 32-byte seed, not the generic dummy secret.
            options['secret'] = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
        }
        const exchange = initExchange (exchangeName, options, isWs);
        if (currencies !== undefined) {
            exchange.currencies = currencies;
        }
        // rebuild this.markets from the events' nested markets (event -> markets -> outcomes) so
        // outcome-addressed methods (fetchOrderBook/fetchTrades/createOrder/...) resolve offline
        if (predictionEvents !== undefined) {
            const eventMarkets: Dict[] = [];
            for (let i = 0; i < predictionEvents.length; i++) {
                const evMarkets = exchange.safeList (predictionEvents[i], 'markets', []);
                for (let j = 0; j < evMarkets.length; j++) {
                    const evMarket = evMarkets[j];
                    // every market row must carry the unified market handle (PredictionMarket
                    // declares it required) — enforce it on the fixtures so a venue that stops
                    // setting it fails offline, not just in live tests. 'symbol' is deprecated
                    // on prediction structures and must be absent
                    assert (exchange.safeString (evMarket, 'market') !== undefined, exchangeName + ' static events fixture: market row missing the unified market handle');
                    assert (exchange.safeString (evMarket, 'symbol') === undefined, exchangeName + ' static events fixture: market row must not carry the deprecated symbol key');
                    eventMarkets.push (evMarket);
                }
            }
            if (eventMarkets.length > 0) {
                exchange.setMarkets (eventMarkets);
            }
        }
        // not working in python if assigned  in the config dict
        return exchange;
    }

    async testExchangeRequestStatically (exchangeName: string, exchangeData: object, testName: Str = undefined) {
        // instantiate the exchange and make sure that we sink the requests to avoid an actual request
        const exchange = this.initOfflineExchange (exchangeName);
        const globalOptions = exchange.safeDict (exchangeData, 'options', {});

        // read apiKey/secret from the test file
        const apiKey = exchange.safeString (exchangeData, 'apiKey');
        if (!exchange.isEmptyString (apiKey)) {
            // c# to string requirement
            exchange.apiKey = (apiKey as string).toString ();
        }
        const secret = exchange.safeString (exchangeData, 'secret');
        if (!exchange.isEmptyString (secret)) {
            // c# to string requirement
            exchange.secret = (secret as string).toString ();
        }
        const privateKey = exchange.safeString (exchangeData, 'privateKey');
        if (!exchange.isEmptyString (privateKey)) {
            // c# to string requirement
            exchange.privateKey = (privateKey as string).toString ();
        }
        const walletAddress = exchange.safeString (exchangeData, 'walletAddress');
        if (!exchange.isEmptyString (walletAddress)) {
            // c# to string requirement
            exchange.walletAddress = (walletAddress as string).toString ();
        }
        const accounts = exchange.safeList (exchangeData, 'accounts');
        if (accounts !== undefined && accounts !== null) {
            // the field is a List<object>: assign the call, not the untyped local
            exchange.accounts = exchange.safeList (exchangeData, 'accounts') as List;
        }
        // exchange.options = exchange.deepExtend (exchange.options, globalOptions); // custom options to be used in the tests
        exchange.extendExchangeOptions (globalOptions);
        const methods = exchange.safeDict (exchangeData, 'methods', {});
        const methodsNames = Object.keys (methods);
        for (let i = 0; i < methodsNames.length; i++) {
            const method = methodsNames[i];
            const results = exchange.safeList (methods, method, []);
            for (let j = 0; j < results.length; j++) {
                const result = exchange.safeDict (results, j, {});
                const oldExchangeOptions = exchange.options; // snapshot options;
                const testExchangeOptions = exchange.safeValue (result, 'options', {});
                // exchange.options = exchange.deepExtend (oldExchangeOptions, testExchangeOptions); // custom options to be used in the tests
                exchange.extendExchangeOptions (exchange.deepExtend (oldExchangeOptions, testExchangeOptions));
                const description = exchange.safeValue (result, 'description');
                if ((testName !== undefined) && (testName !== description)) {
                    continue;
                }
                const isDisabled = exchange.safeBool (result, 'disabled', false);
                if (isDisabled) {
                    continue;
                }
                const disabledString = exchange.safeString (result, 'disabled', '');
                if (disabledString !== '') {
                    continue;
                }
                const isDisabledCSharp = exchange.safeBool (result, 'disabledCS', false);
                if ((isDisabledCSharp) && (this.lang === 'C#')) {
                    continue;
                }
                const isDisabledGo = exchange.safeBool (result, 'disabledGO', false);
                if ((isDisabledGo) && (this.lang === 'GO')) {
                    continue;
                }
                const isDisabledRust = exchange.safeBool (result, 'disabledRS', false);
                if (isDisabledRust && (this.lang === 'RUST')) {
                    continue;
                }
                const isDisabledJava = exchange.safeBool (result, 'disabledJava', false);
                if ((isDisabledJava) && (this.lang === 'java')) {
                    continue;
                }
                const type = exchange.safeString (exchangeData, 'outputType');
                const skipKeys = this.effectiveSkipKeys (exchange, exchangeData, result);
                await this.testRequestStatically (exchange, method, result, type, skipKeys);
                // reset options
                exchange.options = exchange.convertToSafeDictionary (exchange.deepExtend (oldExchangeOptions, {}));
                // exchange.extendExchangeOptions (exchange.deepExtend (oldExchangeOptions, {}));
            }
        }
        if (!isSync ()) {
            await close (exchange);
        }
        return true; // in c# methods that will be used with promiseAll need to return something
    }

    async testExchangeResponseStatically (exchangeName: string, exchangeData: object, testName: Str = undefined) {
        const exchange = this.initOfflineExchange (exchangeName);
        // read apiKey/secret from the test file
        const apiKey = exchange.safeString (exchangeData, 'apiKey');
        if (!exchange.isEmptyString (apiKey)) {
            // c# to string requirement
            exchange.apiKey = (apiKey as string).toString ();
        }
        const secret = exchange.safeString (exchangeData, 'secret');
        if (!exchange.isEmptyString (secret)) {
            // c# to string requirement
            exchange.secret = (secret as string).toString ();
        }
        const privateKey = exchange.safeString (exchangeData, 'privateKey');
        if (!exchange.isEmptyString (privateKey)) {
            // c# to string requirement
            exchange.privateKey = (privateKey as string).toString ();
        }
        const walletAddress = exchange.safeString (exchangeData, 'walletAddress');
        if (!exchange.isEmptyString (walletAddress)) {
            // c# to string requirement
            exchange.walletAddress = (walletAddress as string).toString ();
        }
        const methods = exchange.safeDict (exchangeData, 'methods', {});
        const options = exchange.safeValue (exchangeData, 'options', {});
        // exchange.options = exchange.deepExtend (exchange.options, options); // custom options to be used in the tests
        exchange.extendExchangeOptions (options);
        const methodsNames = Object.keys (methods);
        for (let i = 0; i < methodsNames.length; i++) {
            const method = methodsNames[i];
            const results = exchange.safeList (methods, method, []);
            for (let j = 0; j < results.length; j++) {
                const result = exchange.safeDict (results, j, {});
                const description = exchange.safeValue (result, 'description');
                const oldExchangeOptions = exchange.options; // snapshot options;
                const testExchangeOptions = exchange.safeValue (result, 'options', {});
                // exchange.options = exchange.deepExtend (oldExchangeOptions, testExchangeOptions); // custom options to be used in the tests
                exchange.extendExchangeOptions (exchange.deepExtend (oldExchangeOptions, testExchangeOptions));
                const isDisabled = exchange.safeBool (result, 'disabled', false);
                if (isDisabled) {
                    continue;
                }
                const isDisabledCSharp = exchange.safeBool (result, 'disabledCS', false);
                if ((isDisabledCSharp) && (this.lang === 'C#')) {
                    continue;
                }
                const isDisabledPHP = exchange.safeBool (result, 'disabledPHP', false);
                if ((isDisabledPHP) && (this.lang === 'PHP')) {
                    continue;
                }
                if ((testName !== undefined) && (testName !== description)) {
                    continue;
                }

                const isDisabledGO = exchange.safeBool (result, 'disabledGO', false);
                if ((isDisabledGO) && (this.lang === 'GO')) {
                    continue;
                }
                const isDisabledRust = exchange.safeBool (result, 'disabledRS', false);
                if (isDisabledRust && (this.lang === 'RUST')) {
                    continue;
                }
                const isDisabledJava = exchange.safeBool (result, 'disabledJava', false);
                if ((isDisabledJava) && (this.lang === 'java')) {
                    continue;
                }
                const skipKeys = this.effectiveSkipKeys (exchange, exchangeData, result);
                await this.testResponseStatically (exchange, method, skipKeys, result);
                // reset options
                // exchange.options = exchange.deepExtend (oldExchangeOptions, {});
                exchange.extendExchangeOptions (exchange.deepExtend (oldExchangeOptions, {}));
            }
        }
        if (!isSync ()) {
            await close (exchange);
        }
        return true; // in c# methods that will be used with promiseAll need to return something
    }

    getNumberOfTestsFromExchange (exchange: any, exchangeData: Dict, testName: Str = undefined) {
        if (testName !== undefined) {
            return 1;
        }
        let sum = 0;
        const methods = exchange.safeDict (exchangeData, 'methods', {});
        const methodsNames = Object.keys (methods);
        for (let i = 0; i < methodsNames.length; i++) {
            const method = methodsNames[i];
            const results = exchange.safeList (methods, method, []);
            const resultsLength = results.length;
            sum = exchange.sum (sum, resultsLength);
        }
        return sum;
    }

    checkIfExchangeIsDisabled (exchangeName: string, exchangeData: object) {
        const exchange = initExchange ('Exchange', {});
        // prediction-market exchanges exist only in the async namespaces in python/php,
        // so their fixtures declare asyncOnly and the sync harness skips them
        const isAsyncOnly = exchange.safeBool (exchangeData, 'asyncOnly', false);
        if ((isAsyncOnly) && isSync ()) {
            dump ('[TEST_WARNING] Exchange ' + exchangeName + ' is async-only, skipped by the sync test harness');
            return true;
        }
        const isDisabledPy = exchange.safeBool (exchangeData, 'disabledPy', false);
        if ((isDisabledPy) && (this.lang === 'PY')) {
            dump ('[TEST_WARNING] Exchange ' + exchangeName + ' is disabled in python');
            return true;
        }
        const isDisabledPHP = exchange.safeBool (exchangeData, 'disabledPHP', false);
        if ((isDisabledPHP) && (this.lang === 'PHP')) {
            dump ('[TEST_WARNING] Exchange ' + exchangeName + ' is disabled in php');
            return true;
        }
        const isDisabledCSharp = exchange.safeBool (exchangeData, 'disabledCS', false);
        if ((isDisabledCSharp) && (this.lang === 'C#')) {
            dump ('[TEST_WARNING] Exchange ' + exchangeName + ' is disabled in c#');
            return true;
        }
        const isDisabledGO = exchange.safeBool (exchangeData, 'disabledGO', false);
        if ((isDisabledGO) && (this.lang === 'GO')) {
            dump ('[TEST_WARNING] Exchange ' + exchangeName + ' is disabled in go');
            return true;
        }
        const isDisabledRust = exchange.safeBool (exchangeData, 'disabledRS', false);
        if (isDisabledRust && (this.lang === 'RUST')) {
            dump ('[TEST_WARNING] Exchange ' + exchangeName + ' is disabled in rust');
            return true;
        }
        const isDisabledJava = exchange.safeBool (exchangeData, 'disabledJava', false);
        if ((isDisabledJava) && (this.lang === 'java')) {
            dump ('[TEST_WARNING] Exchange ' + exchangeName + ' is disabled in java');
            return true;
        }
        return false;
    }

    async runStaticRequestTests (targetExchange: Str = undefined, testName: Str = undefined) {
        await this.runStaticTests ('request', targetExchange, testName);
        return true;
    }

    async runStaticTests (type: string, targetExchange: Str = undefined, testName: Str = undefined) {
        // prediction-market exchanges keep their fixtures under static/<type>/prediction/ and are
        // run separately via the --prediction flag (npm run request-ts-prediction / response-ts-prediction)
        let folder = getRootDir () + './ts/src/test/static/' + type + '/';
        if (this.predictionTests) {
            folder = folder + 'prediction/';
        }
        const staticData = this.loadStaticData (folder, targetExchange);
        if (staticData === undefined) {
            return true;
        }
        const exchanges = Object.keys (staticData);
        const exchange = initExchange ('Exchange', {}); // tmp to do the calculations until we have the ast-transpiler transpiling this code
        const promises: List = [];
        let sum = 0;
        if (targetExchange !== undefined && targetExchange !== '') {
            dump ("[INFO:MAIN] Exchange to test: " + targetExchange);
        }
        if (testName !== undefined && testName !== '') {
            dump ("[INFO:MAIN] Testing only: " + testName);
        }
        for (let i = 0; i < exchanges.length; i++) {
            const exchangeName = exchanges[i];
            const exchangeData = staticData[exchangeName];
            const disabled = this.checkIfExchangeIsDisabled (exchangeName, exchangeData);
            if (disabled) {
                continue;
            }
            const numberOfTests = this.getNumberOfTestsFromExchange (exchange, exchangeData, testName);
            sum = exchange.sum (sum, numberOfTests);
            if (type === 'request') {
                promises.push (this.testExchangeRequestStatically (exchangeName, exchangeData, testName));
            } else if (type === 'ws') {
                promises.push (this.testExchangeWsStatically (exchangeName, exchangeData, testName));
            } else {
                promises.push (this.testExchangeResponseStatically (exchangeName, exchangeData, testName));
            }
        }
        try {
            await Promise.all (promises);
        } catch (e) {
            if (type === 'request') {
                this.requestTestsFailed = true;
            } else if (type === 'ws') {
                this.staticWsTestsFailed = true;
            } else {
                this.responseTestsFailed = true;
            }
            const errorMessage = '[' + this.lang + '][STATIC_REQUEST]' + exceptionMessage (e);
            dump ('[TEST_FAILURE]' + errorMessage);
        }
        if (this.requestTestsFailed || this.responseTestsFailed || this.staticWsTestsFailed) {
            exitScript (1);
        } else {
            const prefix = (isSync ()) ? '[SYNC]' : '';
            const successMessage = '[' + this.lang + ']' + prefix + '[TEST_SUCCESS] ' + sum.toString () + ' static ' + type + ' tests passed.';
            dump ('[INFO]' + successMessage);
        }
        return true; // required in c#
    }

    async runStaticResponseTests (exchangeName = undefined, test = undefined) {
        //  -----------------------------------------------------------------------------
        //  --- Init of mockResponses tests functions------------------------------------
        //  -----------------------------------------------------------------------------
        await this.runStaticTests ('response', exchangeName, test);
        return true;
    }

    async runStaticWsTests (exchangeName = undefined, test = undefined) {
        //  -----------------------------------------------------------------------------
        //  --- static ws tests: replay canned frames into the ws message handlers ------
        //  -----------------------------------------------------------------------------
        if (isSync ()) {
            // watch methods are async-only, there is nothing to test in the
            // synchronous python/php flavours
            return true;
        }
        await this.runStaticTests ('ws', exchangeName, test);
        return true;
    }

    async runBrokerIdTests () {
        //  -----------------------------------------------------------------------------
        //  --- Init of brokerId tests functions-----------------------------------------
        //  -----------------------------------------------------------------------------
        const promises = [
            this.testBinance (),
            this.testOkx (),
            this.testCryptocom (),
            this.testBybit (),
            this.testKucoin (),
            this.testKucoinfutures (),
            this.testBitget (),
            this.testMexc (),
            this.testHtx (),
            this.testWoo (),
            this.testBingx (),
            this.testPhemex (),
            this.testBlofin (),
            this.testHyperliquid (),
            this.testCoinbaseinternational (),
            this.testCoinbaseAdvanced (),
            this.testWoofiPro (),
            this.testXT (),
            this.testParadex (),
            this.testHashkey (),
            this.testCryptomus (),
            this.testDerive (),
            this.testModeTrade (),
            this.testBackpack (),
            this.testToobit (),
            this.testWeex (),
            this.testFoxbit (),
            this.testBithumb (),
            this.testExtended (),
            this.testBit2me (),
        ];
        await Promise.all (promises);
        const successMessage = '[' + this.lang + '][TEST_SUCCESS] brokerId tests passed.';
        dump ('[INFO]' + successMessage);
        exitScript (0);
        return true;
    }

    async testBit2me () {
        const exchange = this.initOfflineExchange ('bit2me');
        const id = 'CCXT';
        await exchange.loadMarkets ();
        assert (exchange.options['brokerId'] === id, 'bit2me - brokerId not in options');
        let request: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDC', 'limit', 'buy', 0.0001, 36000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        const clientOrderId = request['clientOrderId'];
        assert (clientOrderId.startsWith (id + '-'), 'bit2me - clientOrderId: ' + clientOrderId + ' does not start with the broker id ' + id);
        try {
            await exchange.createOrder ('BTC/USDC', 'limit', 'buy', 0.0001, 36000, { 'clientOrderId': 'my-order' });
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        const customClientOrderId = request['clientOrderId'];
        assert (customClientOrderId === 'my-order', 'bit2me - custom clientOrderId: ' + customClientOrderId + ' should be sent as given, the broker id is only added when none is provided');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testBinance () {
        const exchange = this.initOfflineExchange ('binance');
        const spotId = 'x-TKT5PX2F';
        const swapId = 'x-cvBPrNm9';
        const inverseSwapId = 'x-xcKtGhcu';
        let spotOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            spotOrderRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const clientOrderId = spotOrderRequest['newClientOrderId'];
        assert (clientOrderId.startsWith (spotId) === true, 'binance - spot clientOrderId: ' + clientOrderId + ' does not start with spotId' + spotId);

        let swapOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            swapOrderRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        let swapInverseOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USD:BTC', 'limit', 'buy', 1, 20000);
        } catch (e) {
            swapInverseOrderRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        // linear swap
        const clientOrderIdSwap = swapOrderRequest['newClientOrderId'];
        assert (clientOrderIdSwap.startsWith (swapId) === true, 'binance - swap clientOrderId: ' + clientOrderIdSwap + ' does not start with swapId' + swapId);
        // inverse swap
        const clientOrderIdInverse = swapInverseOrderRequest['newClientOrderId'];
        assert (clientOrderIdInverse.startsWith (inverseSwapId) === true, 'binance - swap clientOrderIdInverse: ' + clientOrderIdInverse + ' does not start with swapId' + inverseSwapId);
        // defaultType swap routes spot-style symbols by defaultSubType: unset or linear -> USDⓈ-M, inverse -> COIN-M
        exchange.extendExchangeOptions ({ 'defaultType': 'swap' });
        let swapNoSubTypeRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            swapNoSubTypeRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const swapNoSubTypeId = swapNoSubTypeRequest['newClientOrderId'];
        assert (swapNoSubTypeId.startsWith (swapId) === true, 'binance - defaultType swap without subType clientOrderId: ' + swapNoSubTypeId + ' does not start with swapId' + swapId);
        exchange.extendExchangeOptions ({ 'defaultSubType': 'linear' });
        let swapLinearRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            swapLinearRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const swapLinearId = swapLinearRequest['newClientOrderId'];
        assert (swapLinearId.startsWith (swapId) === true, 'binance - defaultType swap linear clientOrderId: ' + swapLinearId + ' does not start with swapId' + swapId);
        exchange.extendExchangeOptions ({ 'defaultSubType': 'inverse' });
        let swapInverseRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USD', 'limit', 'buy', 1, 20000);
        } catch (e) {
            swapInverseRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const swapInverseId = swapInverseRequest['newClientOrderId'];
        assert (swapInverseId.startsWith (inverseSwapId) === true, 'binance - defaultType swap inverse clientOrderId: ' + swapInverseId + ' does not start with inverseSwapId' + inverseSwapId);
        exchange.extendExchangeOptions ({ 'defaultType': 'spot' });
        exchange.extendExchangeOptions ({ 'defaultSubType': 'linear' });
        // linear swap conditional order
        let swapAlgoOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 0.002, 102000, { 'triggerPrice': 101000 });
        } catch (e) {
            swapAlgoOrderRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const clientAlgoIdSwap = swapAlgoOrderRequest['clientAlgoId'];
        assert (clientAlgoIdSwap !== undefined, 'binance - swap conditional order must send clientAlgoId');
        assert (clientAlgoIdSwap.startsWith (swapId) === true, 'binance - swap clientAlgoId: ' + clientAlgoIdSwap + ' does not start with swapId' + swapId);
        // inverse swap conditional order
        let inverseAlgoOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USD:BTC', 'limit', 'buy', 1, 20000, { 'triggerPrice': 21000 });
        } catch (e) {
            inverseAlgoOrderRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const clientAlgoIdInverse = inverseAlgoOrderRequest['clientAlgoId'];
        assert (clientAlgoIdInverse !== undefined, 'binance - inverse swap conditional order must send clientAlgoId');
        assert (clientAlgoIdInverse.startsWith (inverseSwapId) === true, 'binance - inverse swap clientAlgoId: ' + clientAlgoIdInverse + ' does not start with inverseSwapId' + inverseSwapId);
        let createOrdersRequest: Dict = {};
        try {
            const orders = [
                {
                    'symbol': 'BTC/USDT:USDT',
                    'type': 'limit',
                    'side': 'sell',
                    'amount': 1,
                    'price': 100000
                },
                {
                    'symbol': 'BTC/USDT:USDT',
                    'type': 'market',
                    'side': 'buy',
                    'amount': 1,
                },
            ];
            await exchange.createOrders (orders);
        } catch (e) {
            createOrdersRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const batchOrders = exchange.safeList (createOrdersRequest, 'batchOrders', []);
        for (let i = 0; i < batchOrders.length; i++) {
            const current = exchange.safeDict (batchOrders, i, {});
            const currentClientOrderId = current['newClientOrderId'];
            assert (currentClientOrderId.startsWith (swapId) === true, 'binance createOrders - clientOrderId: ' + currentClientOrderId + ' does not start with swapId' + swapId);
        }
        // linear conditional orders cannot be batched
        let linearConditionalBatchNotSupported = false;
        try {
            const linearConditionalOrders = [
                {
                    'symbol': 'BTC/USDT:USDT',
                    'type': 'limit',
                    'side': 'buy',
                    'amount': 1,
                    'price': 20000,
                    'params': { 'triggerPrice': 21000 },
                },
            ];
            await exchange.createOrders (linearConditionalOrders);
        } catch (e) {
            linearConditionalBatchNotSupported = (e instanceof NotSupported);
        }
        assert (linearConditionalBatchNotSupported, 'binance createOrders - linear conditional order must throw NotSupported');
        // inverse conditional orders are batched in the regular (non-algo) format
        let inverseConditionalBatchRequest: Dict = {};
        let inverseConditionalBatchNotSupported = false;
        try {
            const inverseConditionalOrders = [
                {
                    'symbol': 'BTC/USD:BTC',
                    'type': 'limit',
                    'side': 'buy',
                    'amount': 1,
                    'price': 20000,
                    'params': { 'triggerPrice': 21000 },
                },
            ];
            await exchange.createOrders (inverseConditionalOrders);
        } catch (e) {
            inverseConditionalBatchNotSupported = (e instanceof NotSupported);
            inverseConditionalBatchRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        assert (!inverseConditionalBatchNotSupported, 'binance createOrders - inverse conditional order must not throw NotSupported');
        const inverseConditionalBatchOrders = exchange.safeList (inverseConditionalBatchRequest, 'batchOrders', []);
        const inverseConditionalBatchOrder = exchange.safeDict (inverseConditionalBatchOrders, 0, {});
        const inverseConditionalClientOrderId = exchange.safeString (inverseConditionalBatchOrder, 'newClientOrderId');
        assert (inverseConditionalClientOrderId !== undefined, 'binance createOrders - inverse conditional order must send newClientOrderId');
        assert (inverseConditionalClientOrderId.startsWith (inverseSwapId), 'binance createOrders - inverse conditional clientOrderId: ' + inverseConditionalClientOrderId + ' does not start with inverseSwapId' + inverseSwapId);
        // quarterly futures use the prefix of their fapi/dapi side, not the inverse one
        let linearFutureOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('ETH/USDT:USDT-261225', 'limit', 'buy', 1, 2000);
        } catch (e) {
            linearFutureOrderRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const clientOrderIdLinearFuture = linearFutureOrderRequest['newClientOrderId'];
        assert (clientOrderIdLinearFuture.startsWith (swapId) === true, 'binance - linear future clientOrderId: ' + clientOrderIdLinearFuture + ' does not start with swapId' + swapId);
        let inverseFutureOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('ETH/USD:ETH-261225', 'limit', 'buy', 1, 2000);
        } catch (e) {
            inverseFutureOrderRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const clientOrderIdInverseFuture = inverseFutureOrderRequest['newClientOrderId'];
        assert (clientOrderIdInverseFuture.startsWith (inverseSwapId) === true, 'binance - inverse future clientOrderId: ' + clientOrderIdInverseFuture + ' does not start with inverseSwapId' + inverseSwapId);
        // the option api takes clientOrderId instead of newClientOrderId
        let optionOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('ETH/USDT:USDT-231229-800-C', 'limit', 'buy', 1, 100);
        } catch (e) {
            optionOrderRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const optionClientOrderId = exchange.safeString (optionOrderRequest, 'clientOrderId');
        assert (optionClientOrderId !== undefined, 'binance - option order must send clientOrderId');
        assert (optionClientOrderId.startsWith (inverseSwapId), 'binance - option clientOrderId: ' + optionClientOrderId + ' does not start with the option broker id ' + inverseSwapId);
        // the implicit order endpoints inject the broker id of their api section
        // skipped in the sync flavours: callExchangeMethodDynamically is async-only there
        if (!isSync ()) {
            let implicitDapiOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'dapiPrivatePostOrder', [ { 'symbol': 'ETHUSD_PERP', 'side': 'SELL', 'type': 'LIMIT', 'quantity': '1', 'price': '4100', 'timeInForce': 'GTC' } ]);
            } catch (e) {
                implicitDapiOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitDapiClientOrderId = implicitDapiOrderRequest['newClientOrderId'];
            assert (implicitDapiClientOrderId.startsWith (inverseSwapId) === true, 'binance - implicit dapi clientOrderId: ' + implicitDapiClientOrderId + ' does not start with inverseSwapId' + inverseSwapId);
            let implicitDapiBatchRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'dapiPrivatePostBatchOrders', [ { 'batchOrders': [ { 'symbol': 'ETHUSD_PERP', 'side': 'SELL', 'type': 'LIMIT', 'quantity': '1', 'price': '4100', 'timeInForce': 'GTC' } ] } ]);
            } catch (e) {
                implicitDapiBatchRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitDapiBatchOrders = exchange.safeList (implicitDapiBatchRequest, 'batchOrders', []);
            const implicitDapiBatchOrder = exchange.safeDict (implicitDapiBatchOrders, 0, {});
            const implicitDapiBatchClientOrderId = exchange.safeString (implicitDapiBatchOrder, 'newClientOrderId');
            assert (implicitDapiBatchClientOrderId !== undefined, 'binance - implicit dapi batch order must inject newClientOrderId');
            assert (implicitDapiBatchClientOrderId.startsWith (inverseSwapId), 'binance - implicit dapi batch clientOrderId: ' + implicitDapiBatchClientOrderId + ' does not start with inverseSwapId' + inverseSwapId);
            // the implicit algo order endpoints take clientAlgoId instead of newClientOrderId
            let implicitFapiAlgoOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'fapiPrivatePostAlgoOrder', [ { 'symbol': 'ETHUSDT', 'side': 'SELL', 'type': 'STOP', 'algoType': 'CONDITIONAL', 'quantity': '1', 'price': '4100', 'triggerPrice': '4200', 'timeInForce': 'GTC' } ]);
            } catch (e) {
                implicitFapiAlgoOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitFapiClientAlgoId = exchange.safeString (implicitFapiAlgoOrderRequest, 'clientAlgoId');
            assert (implicitFapiClientAlgoId !== undefined, 'binance - implicit fapi algo order must inject clientAlgoId');
            assert (implicitFapiClientAlgoId.startsWith (swapId), 'binance - implicit fapi clientAlgoId: ' + implicitFapiClientAlgoId + ' does not start with swapId' + swapId);
            // the papi order endpoints resolve the broker id from the path, not from the api section
            let implicitPapiUmOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'papiPostUmOrder', [ { 'symbol': 'ETHUSDT', 'side': 'SELL', 'type': 'LIMIT', 'quantity': '1', 'price': '4100', 'timeInForce': 'GTC' } ]);
            } catch (e) {
                implicitPapiUmOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitPapiUmClientOrderId = exchange.safeString (implicitPapiUmOrderRequest, 'newClientOrderId');
            assert (implicitPapiUmClientOrderId !== undefined, 'binance - implicit papi um order must inject newClientOrderId');
            assert (implicitPapiUmClientOrderId.startsWith (swapId), 'binance - implicit papi um clientOrderId: ' + implicitPapiUmClientOrderId + ' does not start with swapId' + swapId);
            let implicitPapiCmOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'papiPostCmOrder', [ { 'symbol': 'ETHUSD_PERP', 'side': 'SELL', 'type': 'LIMIT', 'quantity': '1', 'price': '4100', 'timeInForce': 'GTC' } ]);
            } catch (e) {
                implicitPapiCmOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitPapiCmClientOrderId = exchange.safeString (implicitPapiCmOrderRequest, 'newClientOrderId');
            assert (implicitPapiCmClientOrderId !== undefined, 'binance - implicit papi cm order must inject newClientOrderId');
            assert (implicitPapiCmClientOrderId.startsWith (inverseSwapId), 'binance - implicit papi cm clientOrderId: ' + implicitPapiCmClientOrderId + ' does not start with inverseSwapId' + inverseSwapId);
            let implicitPapiMarginOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'papiPostMarginOrder', [ { 'symbol': 'BTCUSDT', 'side': 'BUY', 'type': 'LIMIT', 'quantity': '0.001', 'price': '20000', 'timeInForce': 'GTC' } ]);
            } catch (e) {
                implicitPapiMarginOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitPapiMarginClientOrderId = exchange.safeString (implicitPapiMarginOrderRequest, 'newClientOrderId');
            assert (implicitPapiMarginClientOrderId !== undefined, 'binance - implicit papi margin order must inject newClientOrderId');
            assert (implicitPapiMarginClientOrderId.startsWith (spotId), 'binance - implicit papi margin clientOrderId: ' + implicitPapiMarginClientOrderId + ' does not start with spotId' + spotId);
            let implicitSapiMarginOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'sapiPostMarginOrder', [ { 'symbol': 'BTCUSDT', 'side': 'BUY', 'type': 'LIMIT', 'quantity': '0.001', 'price': '20000', 'timeInForce': 'GTC' } ]);
            } catch (e) {
                implicitSapiMarginOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitSapiMarginClientOrderId = exchange.safeString (implicitSapiMarginOrderRequest, 'newClientOrderId');
            assert (implicitSapiMarginClientOrderId !== undefined, 'binance - implicit sapi margin order must inject newClientOrderId');
            assert (implicitSapiMarginClientOrderId.startsWith (spotId), 'binance - implicit sapi margin clientOrderId: ' + implicitSapiMarginClientOrderId + ' does not start with spotId' + spotId);
            // the papi um algo order endpoint takes clientAlgoId
            let implicitPapiUmAlgoOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'papiPostUmAlgoOrder', [ { 'symbol': 'ETHUSDT', 'side': 'SELL', 'algoType': 'CONDITIONAL', 'type': 'STOP', 'quantity': '1', 'price': '4100', 'triggerPrice': '4200', 'timeInForce': 'GTC' } ]);
            } catch (e) {
                implicitPapiUmAlgoOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitPapiUmClientAlgoId = exchange.safeString (implicitPapiUmAlgoOrderRequest, 'clientAlgoId');
            assert (implicitPapiUmClientAlgoId !== undefined, 'binance - implicit papi um algo order must inject clientAlgoId');
            assert (implicitPapiUmClientAlgoId.startsWith (swapId), 'binance - implicit papi um clientAlgoId: ' + implicitPapiUmClientAlgoId + ' does not start with swapId' + swapId);
            // the papi cm conditional order endpoint takes newClientStrategyId
            let implicitPapiCmConditionalOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'papiPostCmConditionalOrder', [ { 'symbol': 'ETHUSD_PERP', 'side': 'SELL', 'strategyType': 'STOP', 'quantity': '1', 'price': '4100', 'stopPrice': '4200', 'timeInForce': 'GTC' } ]);
            } catch (e) {
                implicitPapiCmConditionalOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitPapiCmStrategyId = exchange.safeString (implicitPapiCmConditionalOrderRequest, 'newClientStrategyId');
            assert (implicitPapiCmStrategyId !== undefined, 'binance - implicit papi cm conditional order must inject newClientStrategyId');
            assert (implicitPapiCmStrategyId.startsWith (inverseSwapId), 'binance - implicit papi cm newClientStrategyId: ' + implicitPapiCmStrategyId + ' does not start with inverseSwapId' + inverseSwapId);
            let implicitPapiUmConditionalOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'papiPostUmConditionalOrder', [ { 'symbol': 'ETHUSDT', 'side': 'SELL', 'strategyType': 'STOP', 'quantity': '1', 'price': '4100', 'stopPrice': '4200', 'timeInForce': 'GTC' } ]);
            } catch (e) {
                implicitPapiUmConditionalOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitPapiUmStrategyId = exchange.safeString (implicitPapiUmConditionalOrderRequest, 'newClientStrategyId');
            assert (implicitPapiUmStrategyId !== undefined, 'binance - implicit papi um conditional order must inject newClientStrategyId');
            assert (implicitPapiUmStrategyId.startsWith (swapId), 'binance - implicit papi um newClientStrategyId: ' + implicitPapiUmStrategyId + ' does not start with swapId' + swapId);
            // the eapi order endpoints take clientOrderId
            let implicitEapiOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'eapiPrivatePostOrder', [ { 'symbol': 'ETH-231229-800-C', 'side': 'BUY', 'type': 'LIMIT', 'quantity': '1', 'price': '100' } ]);
            } catch (e) {
                implicitEapiOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitEapiClientOrderId = exchange.safeString (implicitEapiOrderRequest, 'clientOrderId');
            assert (implicitEapiClientOrderId !== undefined, 'binance - implicit eapi order must inject clientOrderId');
            assert (implicitEapiClientOrderId.startsWith (inverseSwapId), 'binance - implicit eapi clientOrderId: ' + implicitEapiClientOrderId + ' does not start with the option broker id ' + inverseSwapId);
            let implicitEapiBatchRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'eapiPrivatePostBatchOrders', [ { 'batchOrders': [ { 'symbol': 'ETH-231229-800-C', 'side': 'BUY', 'type': 'LIMIT', 'quantity': '1', 'price': '100' } ] } ]);
            } catch (e) {
                implicitEapiBatchRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitEapiBatchOrders = exchange.safeList (implicitEapiBatchRequest, 'batchOrders', []);
            const implicitEapiBatchOrder = exchange.safeDict (implicitEapiBatchOrders, 0, {});
            const implicitEapiBatchClientOrderId = exchange.safeString (implicitEapiBatchOrder, 'clientOrderId');
            assert (implicitEapiBatchClientOrderId !== undefined, 'binance - implicit eapi batch order must inject clientOrderId');
            assert (implicitEapiBatchClientOrderId.startsWith (inverseSwapId), 'binance - implicit eapi batch clientOrderId: ' + implicitEapiBatchClientOrderId + ' does not start with the option broker id ' + inverseSwapId);
            // the equity order endpoint takes clientOrderId
            let implicitEquityOrderRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'sapiPostEquityOrderPlace', [ { 'symbol': 'AAPLUSDC', 'side': 'BUY', 'orderType': 'LIMIT', 'quantity': '1', 'price': '100', 'timeInForce': 'GTC' } ]);
            } catch (e) {
                implicitEquityOrderRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const implicitEquityClientOrderId = exchange.safeString (implicitEquityOrderRequest, 'clientOrderId');
            assert (implicitEquityClientOrderId !== undefined, 'binance - implicit equity order must inject clientOrderId');
            assert (implicitEquityClientOrderId.startsWith (spotId), 'binance - implicit equity clientOrderId: ' + implicitEquityClientOrderId + ' does not start with spotId' + spotId);
            // the order list endpoints inject a listClientOrderId and one client order id per leg
            let implicitOcoListRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'privatePostOrderListOco', [ { 'symbol': 'BTCUSDT', 'side': 'SELL', 'quantity': '0.001', 'abovePrice': '110000', 'aboveType': 'LIMIT_MAKER', 'belowType': 'STOP_LOSS', 'belowStopPrice': '95000' } ]);
            } catch (e) {
                implicitOcoListRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const ocoListClientOrderId = exchange.safeString (implicitOcoListRequest, 'listClientOrderId');
            const ocoAboveClientOrderId = exchange.safeString (implicitOcoListRequest, 'aboveClientOrderId');
            const ocoBelowClientOrderId = exchange.safeString (implicitOcoListRequest, 'belowClientOrderId');
            assert (ocoListClientOrderId !== undefined, 'binance - implicit oco list must inject listClientOrderId');
            assert (ocoListClientOrderId.startsWith (spotId), 'binance - implicit oco listClientOrderId: ' + ocoListClientOrderId + ' does not start with spotId' + spotId);
            assert ((ocoAboveClientOrderId !== undefined) && (ocoAboveClientOrderId.startsWith (spotId)), 'binance - implicit oco aboveClientOrderId must inject the spot broker id');
            assert ((ocoBelowClientOrderId !== undefined) && (ocoBelowClientOrderId.startsWith (spotId)), 'binance - implicit oco belowClientOrderId must inject the spot broker id');
            let implicitOtocoListRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'privatePostOrderListOtoco', [ { 'symbol': 'BTCUSDT', 'workingType': 'LIMIT', 'workingSide': 'BUY', 'workingPrice': '100000', 'workingQuantity': '0.001', 'pendingSide': 'SELL', 'pendingQuantity': '0.001', 'pendingAboveType': 'LIMIT_MAKER', 'pendingAbovePrice': '110000', 'pendingBelowType': 'STOP_LOSS', 'pendingBelowStopPrice': '95000' } ]);
            } catch (e) {
                implicitOtocoListRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const otocoWorkingClientOrderId = exchange.safeString (implicitOtocoListRequest, 'workingClientOrderId');
            const otocoPendingAboveClientOrderId = exchange.safeString (implicitOtocoListRequest, 'pendingAboveClientOrderId');
            const otocoPendingBelowClientOrderId = exchange.safeString (implicitOtocoListRequest, 'pendingBelowClientOrderId');
            assert ((otocoWorkingClientOrderId !== undefined) && (otocoWorkingClientOrderId.startsWith (spotId)), 'binance - implicit otoco workingClientOrderId must inject the spot broker id');
            assert ((otocoPendingAboveClientOrderId !== undefined) && (otocoPendingAboveClientOrderId.startsWith (spotId)), 'binance - implicit otoco pendingAboveClientOrderId must inject the spot broker id');
            assert ((otocoPendingBelowClientOrderId !== undefined) && (otocoPendingBelowClientOrderId.startsWith (spotId)), 'binance - implicit otoco pendingBelowClientOrderId must inject the spot broker id');
            let implicitSapiMarginOcoRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'sapiPostMarginOrderOco', [ { 'symbol': 'BTCUSDT', 'side': 'SELL', 'quantity': '0.001', 'price': '110000', 'stopPrice': '95000' } ]);
            } catch (e) {
                implicitSapiMarginOcoRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const sapiMarginOcoLimitClientOrderId = exchange.safeString (implicitSapiMarginOcoRequest, 'limitClientOrderId');
            const sapiMarginOcoStopClientOrderId = exchange.safeString (implicitSapiMarginOcoRequest, 'stopClientOrderId');
            assert ((sapiMarginOcoLimitClientOrderId !== undefined) && (sapiMarginOcoLimitClientOrderId.startsWith (spotId)), 'binance - implicit sapi margin oco limitClientOrderId must inject the spot broker id');
            assert ((sapiMarginOcoStopClientOrderId !== undefined) && (sapiMarginOcoStopClientOrderId.startsWith (spotId)), 'binance - implicit sapi margin oco stopClientOrderId must inject the spot broker id');
            let implicitPapiMarginOcoRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'papiPostMarginOrderOco', [ { 'symbol': 'BTCUSDT', 'side': 'SELL', 'quantity': '0.001', 'price': '110000', 'stopPrice': '95000' } ]);
            } catch (e) {
                implicitPapiMarginOcoRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const papiMarginOcoListClientOrderId = exchange.safeString (implicitPapiMarginOcoRequest, 'listClientOrderId');
            assert ((papiMarginOcoListClientOrderId !== undefined) && (papiMarginOcoListClientOrderId.startsWith (spotId)), 'binance - implicit papi margin oco listClientOrderId must inject the spot broker id');
            const papiMarginOcoLimitClientOrderId = exchange.safeString (implicitPapiMarginOcoRequest, 'limitClientOrderId');
            const papiMarginOcoStopClientOrderId = exchange.safeString (implicitPapiMarginOcoRequest, 'stopClientOrderId');
            assert ((papiMarginOcoLimitClientOrderId !== undefined) && (papiMarginOcoLimitClientOrderId.startsWith (spotId)), 'binance - implicit papi margin oco limitClientOrderId must inject the spot broker id');
            assert ((papiMarginOcoStopClientOrderId !== undefined) && (papiMarginOcoStopClientOrderId.startsWith (spotId)), 'binance - implicit papi margin oco stopClientOrderId must inject the spot broker id');
            let implicitLegacyOcoRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'privatePostOrderOco', [ { 'symbol': 'BTCUSDT', 'side': 'SELL', 'quantity': '0.001', 'price': '110000', 'stopPrice': '95000' } ]);
            } catch (e) {
                implicitLegacyOcoRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const legacyOcoListClientOrderId = exchange.safeString (implicitLegacyOcoRequest, 'listClientOrderId');
            const legacyOcoLimitClientOrderId = exchange.safeString (implicitLegacyOcoRequest, 'limitClientOrderId');
            const legacyOcoStopClientOrderId = exchange.safeString (implicitLegacyOcoRequest, 'stopClientOrderId');
            assert ((legacyOcoListClientOrderId !== undefined) && (legacyOcoListClientOrderId.startsWith (spotId)), 'binance - implicit legacy oco listClientOrderId must inject the spot broker id');
            assert ((legacyOcoLimitClientOrderId !== undefined) && (legacyOcoLimitClientOrderId.startsWith (spotId)), 'binance - implicit legacy oco limitClientOrderId must inject the spot broker id');
            assert ((legacyOcoStopClientOrderId !== undefined) && (legacyOcoStopClientOrderId.startsWith (spotId)), 'binance - implicit legacy oco stopClientOrderId must inject the spot broker id');
            let implicitOtoListRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'privatePostOrderListOto', [ { 'symbol': 'BTCUSDT', 'workingType': 'LIMIT', 'workingSide': 'BUY', 'workingPrice': '100000', 'workingQuantity': '0.001', 'pendingType': 'MARKET', 'pendingSide': 'SELL', 'pendingQuantity': '0.001' } ]);
            } catch (e) {
                implicitOtoListRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const otoListClientOrderId = exchange.safeString (implicitOtoListRequest, 'listClientOrderId');
            const otoWorkingClientOrderId = exchange.safeString (implicitOtoListRequest, 'workingClientOrderId');
            const otoPendingClientOrderId = exchange.safeString (implicitOtoListRequest, 'pendingClientOrderId');
            assert ((otoListClientOrderId !== undefined) && (otoListClientOrderId.startsWith (spotId)), 'binance - implicit oto listClientOrderId must inject the spot broker id');
            assert ((otoWorkingClientOrderId !== undefined) && (otoWorkingClientOrderId.startsWith (spotId)), 'binance - implicit oto workingClientOrderId must inject the spot broker id');
            assert ((otoPendingClientOrderId !== undefined) && (otoPendingClientOrderId.startsWith (spotId)), 'binance - implicit oto pendingClientOrderId must inject the spot broker id');
            let implicitOpoListRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'privatePostOrderListOpo', [ { 'symbol': 'BTCUSDT', 'workingType': 'LIMIT', 'workingSide': 'BUY', 'workingPrice': '100000', 'workingQuantity': '0.001', 'pendingType': 'MARKET', 'pendingSide': 'SELL', 'pendingQuantity': '0.001' } ]);
            } catch (e) {
                implicitOpoListRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const opoListClientOrderId = exchange.safeString (implicitOpoListRequest, 'listClientOrderId');
            const opoWorkingClientOrderId = exchange.safeString (implicitOpoListRequest, 'workingClientOrderId');
            const opoPendingClientOrderId = exchange.safeString (implicitOpoListRequest, 'pendingClientOrderId');
            assert ((opoListClientOrderId !== undefined) && (opoListClientOrderId.startsWith (spotId)), 'binance - implicit opo listClientOrderId must inject the spot broker id');
            assert ((opoWorkingClientOrderId !== undefined) && (opoWorkingClientOrderId.startsWith (spotId)), 'binance - implicit opo workingClientOrderId must inject the spot broker id');
            assert ((opoPendingClientOrderId !== undefined) && (opoPendingClientOrderId.startsWith (spotId)), 'binance - implicit opo pendingClientOrderId must inject the spot broker id');
            let implicitOpocoListRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'privatePostOrderListOpoco', [ { 'symbol': 'BTCUSDT', 'workingType': 'LIMIT', 'workingSide': 'BUY', 'workingPrice': '100000', 'workingQuantity': '0.001', 'pendingSide': 'SELL', 'pendingQuantity': '0.001', 'pendingAboveType': 'LIMIT_MAKER', 'pendingAbovePrice': '110000', 'pendingBelowType': 'STOP_LOSS', 'pendingBelowStopPrice': '95000' } ]);
            } catch (e) {
                implicitOpocoListRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const opocoListClientOrderId = exchange.safeString (implicitOpocoListRequest, 'listClientOrderId');
            const opocoWorkingClientOrderId = exchange.safeString (implicitOpocoListRequest, 'workingClientOrderId');
            const opocoPendingAboveClientOrderId = exchange.safeString (implicitOpocoListRequest, 'pendingAboveClientOrderId');
            const opocoPendingBelowClientOrderId = exchange.safeString (implicitOpocoListRequest, 'pendingBelowClientOrderId');
            assert ((opocoListClientOrderId !== undefined) && (opocoListClientOrderId.startsWith (spotId)), 'binance - implicit opoco listClientOrderId must inject the spot broker id');
            assert ((opocoWorkingClientOrderId !== undefined) && (opocoWorkingClientOrderId.startsWith (spotId)), 'binance - implicit opoco workingClientOrderId must inject the spot broker id');
            assert ((opocoPendingAboveClientOrderId !== undefined) && (opocoPendingAboveClientOrderId.startsWith (spotId)), 'binance - implicit opoco pendingAboveClientOrderId must inject the spot broker id');
            assert ((opocoPendingBelowClientOrderId !== undefined) && (opocoPendingBelowClientOrderId.startsWith (spotId)), 'binance - implicit opoco pendingBelowClientOrderId must inject the spot broker id');
            // the cancel-replace endpoint creates a new order and takes newClientOrderId for it
            let implicitCancelReplaceRequest: Dict = {};
            try {
                await callExchangeMethodDynamically (exchange, 'privatePostOrderCancelReplace', [ { 'symbol': 'BTCUSDT', 'side': 'BUY', 'type': 'LIMIT', 'quantity': '0.001', 'price': '20000', 'timeInForce': 'GTC', 'cancelReplaceMode': 'STOP_ON_FAILURE', 'cancelOrderId': '12345' } ]);
            } catch (e) {
                implicitCancelReplaceRequest = this.urlencodedToDict (exchange.last_request_body);
            }
            const cancelReplaceClientOrderId = exchange.safeString (implicitCancelReplaceRequest, 'newClientOrderId');
            assert (cancelReplaceClientOrderId !== undefined, 'binance - implicit cancel-replace must inject newClientOrderId');
            assert (cancelReplaceClientOrderId.startsWith (spotId), 'binance - implicit cancel-replace newClientOrderId: ' + cancelReplaceClientOrderId + ' does not start with spotId' + spotId);
        }
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testOkx () {
        const exchange = this.initOfflineExchange ('okx');
        const id = '6b9ad766b55dBCDE';
        let spotOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            spotOrderRequest = jsonParse (exchange.last_request_body);
        }
        const spotOrder = exchange.safeDict (spotOrderRequest, 0, {});
        const clientOrderId = spotOrder['clOrdId']; // returns order inside array
        const idString = id.toString ();
        assert (clientOrderId.startsWith (idString) === true, 'okx - spot clientOrderId: ' + clientOrderId + ' does not start with id: ' + idString);
        const spotTag = spotOrder['tag'];
        assert (spotTag === id, 'okx - id: ' + id + ' different from spot tag: ' + spotTag);
        let swapOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            swapOrderRequest = jsonParse (exchange.last_request_body);
        }
        const swapOrder = exchange.safeDict (swapOrderRequest, 0, {});
        const clientOrderIdSwap = swapOrder['clOrdId'];
        assert (clientOrderIdSwap.startsWith (idString) === true, 'okx - swap clientOrderId: ' + clientOrderIdSwap + ' does not start with id: ' + idString);
        const swapTag = swapOrder['tag'];
        assert (swapTag === id, 'okx - id: ' + id + ' different from swap tag: ' + swapTag);
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testCryptocom () {
        const exchange = this.initOfflineExchange ('cryptocom');
        const id = 'CCXT';
        await exchange.loadMarkets ();
        let request: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        const requestParams = exchange.safeDict (request, 'params', {});
        const brokerId = requestParams['broker_id'];
        assert (brokerId === id, 'cryptocom - id: ' + id + ' different from  broker_id: ' + brokerId);
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testBybit () {
        const exchange = this.initOfflineExchange ('bybit');
        let reqHeaders: Dict = {};
        const id = 'CCXT';
        assert (exchange.options['brokerId'] === id, 'id not in options');
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            // we expect an error here, we're only interested in the headers
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['Referer'] === id, 'bybit - id: ' + id + ' not in headers.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testBithumb () {
        const exchange = this.initOfflineExchange ('bithumb');
        const id = 'CCXT';
        let reqHeaders: Dict = {};
        try {
            // default path: generation 2, the versioned (jwt-signed) endpoints
            await exchange.createOrder ('BTC/KRW', 'limit', 'buy', 1, 20000);
        } catch (e) {
            // we expect an error here, we're only interested in the headers
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['OPEN-API-PARTNER'] === id, 'bithumb - id: ' + id + ' not in headers (v2 endpoints).');
        reqHeaders = {};
        try {
            // legacy path: generation 1, the hmac-signed endpoints
            await exchange.createOrder ('BTC/KRW', 'limit', 'buy', 1, 20000, { 'generation': 1 });
        } catch (e) {
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['OPEN-API-PARTNER'] === id, 'bithumb - id: ' + id + ' not in headers (legacy endpoints).');
        reqHeaders = {};
        try {
            // public endpoints carry the partner header as well
            await exchange.fetchTicker ('BTC/KRW');
        } catch (e) {
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['OPEN-API-PARTNER'] === id, 'bithumb - id: ' + id + ' not in headers (public endpoints).');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testExtended () {
        if (this.lang === 'RUST') {
            return false; // the extended static request suite is disabledRS as well
        }
        const exchange = this.initOfflineExchange ('extended');
        exchange.privateKey = '0x12345';
        exchange.options['account'] = { 'l2Key': '0x2c8d6a606f3b2752584aadc186f7034db784dd59ed60ff1dc50695257fc61cf', 'l2Vault': '123456' };
        const builderId = '257624';
        const builderFeeRate = '0.0001';
        assert (exchange.options['builderFee'] === true, 'extended - builderFee is not enabled in options');
        assert (exchange.options['builderId'] === builderId, 'extended - builderId: ' + builderId + ' not in options');
        assert (exchange.options['builderFeeRate'] === builderFeeRate, 'extended - builderFeeRate: ' + builderFeeRate + ' not in options');
        // default: the builder code and fee rate come from options
        let request: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDC:USDC', 'limit', 'buy', 1, 20000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        assert (request['builderId'] === builderId, 'extended - builderId: ' + request['builderId'] + ' different from options: ' + builderId);
        assert (request['builderFee'] === builderFeeRate, 'extended - builderFee: ' + request['builderFee'] + ' different from options: ' + builderFeeRate);
        assert (request['fee'] === '0.0005', 'extended - fee: ' + request['fee'] + ' should stay the base fee, the builder fee is a separate field');
        // params override the fee rate, the builder code stays
        request = {};
        try {
            await exchange.createOrder ('BTC/USDC:USDC', 'limit', 'buy', 1, 20000, { 'builderFeeRate': '0.0002' });
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        assert (request['builderFee'] === '0.0002', 'extended - builderFee: ' + request['builderFee'] + ' does not take the params value 0.0002');
        assert (request['builderId'] === builderId, 'extended - builderId: ' + request['builderId'] + ' changed by a builderFeeRate param');
        assert (!('builderFeeRate' in request), 'extended - builderFeeRate param leaked into the request');
        // sandbox: the builder is only attached when passed explicitly in params
        exchange.setSandboxMode (true);
        request = {};
        try {
            await exchange.createOrder ('BTC/USDC:USDC', 'limit', 'buy', 1, 20000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        assert (!('builderId' in request), 'extended - sandbox attached builderId from options');
        request = {};
        try {
            await exchange.createOrder ('BTC/USDC:USDC', 'limit', 'buy', 1, 20000, { 'builderId': '999', 'builderFeeRate': '0.0003' });
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        assert (request['builderId'] === '999', 'extended - sandbox builderId: ' + request['builderId'] + ' does not take the params value 999');
        assert (request['builderFee'] === '0.0003', 'extended - sandbox builderFee: ' + request['builderFee'] + ' does not take the params value 0.0003');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testKucoin () {
        const exchange = this.initOfflineExchange ('kucoin');
        exchange.options['uta'] = false; // prevents fetching account mode inside createOrder
        let reqHeaders: Dict = {};
        const partner = exchange.safeDict (exchange.options, 'partner', {});
        const partnerSpot = exchange.safeDict (partner, 'spot', {});
        const partnerFuture = exchange.safeDict (partner, 'future', {});
        const spotId = partnerSpot['id'];
        const spotKey = partnerSpot['key'];
        assert (spotId === 'ccxt', 'kucoin - id: ' + spotId + ' not in options');
        assert (spotKey === '9e58cc35-5b5e-4133-92ec-166e3f077cb8', 'kucoin - key: ' + spotKey + ' not in options.');
        const futureId = partnerFuture['id'];
        const futureKey = partnerFuture['key'];
        assert (futureId === 'ccxtfutures', 'kucoin - id: ' + futureId + ' not in options.');
        assert (futureKey === '1b327198-f30c-4f14-a0ac-918871282f15', 'kucoin - key: ' + futureKey + ' not in options.');
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            // we expect an error here, we're only interested in the headers
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        let id = 'ccxt';
        assert (reqHeaders['KC-API-PARTNER'] === id, 'kucoin - id: ' + id + ' not in headers for spot orders.');
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000, { 'uta': true });
        } catch (e) {
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['KC-API-PARTNER'] === id, 'kucoin - id: ' + id + ' not in headers for spot uta orders.');
        id = 'ccxtfutures';
        try {
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['KC-API-PARTNER'] === id, 'kucoin - id: ' + id + ' not in headers for swap orders.');
        try {
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 1, 20000, { 'uta': true });
        } catch (e) {
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['KC-API-PARTNER'] === id, 'kucoin - id: ' + id + ' not in headers for swap uta orders.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testKucoinfutures () {
        const exchange = this.initOfflineExchange ('kucoinfutures');
        let reqHeaders: Dict = {};
        const id = 'ccxtfutures';
        const partner = exchange.safeDict (exchange.options, 'partner', {});
        const partnerFuture = exchange.safeDict (partner, 'future', {});
        const futureId = partnerFuture['id'];
        const futureKey = partnerFuture['key'];
        assert (futureId === id, 'kucoinfutures - id: ' + futureId + ' not in options.');
        assert (futureKey === '1b327198-f30c-4f14-a0ac-918871282f15', 'kucoinfutures - key: ' + futureKey + ' not in options.');
        try {
            exchange.options['uta'] = false;
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['KC-API-PARTNER'] === id, 'kucoinfutures - id: ' + id + ' not in headers.');
        try {
            exchange.options['uta'] = true;
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['KC-API-PARTNER'] === id, 'kucoinfutures - id: ' + id + ' not in headers for uta orders.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testBitget () {
        const exchange = this.initOfflineExchange ('bitget');
        let reqHeaders: Dict = {};
        const id = 'p4sve';
        assert (exchange.options['broker'] === id, 'bitget - id: ' + id + ' not in options');
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['X-CHANNEL-API-CODE'] === id, 'bitget - id: ' + id + ' not in headers.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testMexc () {
        const exchange = this.initOfflineExchange ('mexc');
        let reqHeaders: Dict = {};
        const id = 'CCXT';
        assert (exchange.options['broker'] === id, 'mexc - id: ' + id + ' not in options');
        await exchange.loadMarkets ();
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['source'] === id, 'mexc - id: ' + id + ' not in headers.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testHtx () {
        const exchange = this.initOfflineExchange ('htx');
        // spot test
        const id = 'AA03022abc';
        let spotOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            spotOrderRequest = jsonParse (exchange.last_request_body);
        }
        const clientOrderId = spotOrderRequest['client-order-id'];
        const idString = id.toString ();
        assert (clientOrderId.startsWith (idString) === true, 'htx - spot clientOrderId ' + clientOrderId + ' does not start with id: ' + idString);
        // swap test
        let swapOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            swapOrderRequest = jsonParse (exchange.last_request_body);
        }
        let swapInverseOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USD:BTC', 'limit', 'buy', 1, 20000);
        } catch (e) {
            swapInverseOrderRequest = jsonParse (exchange.last_request_body);
        }
        const clientOrderIdSwap = swapOrderRequest['channel_code'];
        assert (clientOrderIdSwap.startsWith (idString) === true, 'htx - swap channel_code ' + clientOrderIdSwap + ' does not start with id: ' + idString);
        const clientOrderIdInverse = swapInverseOrderRequest['channel_code'];
        assert (clientOrderIdInverse.startsWith (idString) === true, 'htx - swap inverse channel_code ' + clientOrderIdInverse + ' does not start with id: ' + idString);
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testWoo () {
        const exchange = this.initOfflineExchange ('woo');
        // spot test
        const id = 'bc830de7-50f3-460b-9ee0-f430f83f9dad';
        let spotOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            spotOrderRequest = jsonParse (exchange.last_request_body);
        }
        const brokerId = spotOrderRequest['broker_id'];
        const idString = id.toString ();
        assert (brokerId.startsWith (idString) === true, 'woo - broker_id: ' + brokerId + ' does not start with id: ' + idString);
        // swap test
        let stopOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 1, 20000, { 'stopPrice': 30000 });
        } catch (e) {
            stopOrderRequest = jsonParse (exchange.last_request_body);
        }
        const clientOrderIdStop = stopOrderRequest['brokerId'];
        assert (clientOrderIdStop.startsWith (idString) === true, 'woo - brokerId: ' + clientOrderIdStop + ' does not start with id: ' + idString);
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testBingx () {
        const exchange = this.initOfflineExchange ('bingx');
        let reqHeaders: Dict = {};
        const id = 'CCXT';
        assert (exchange.options['broker'] === id, 'bingx - id: ' + id + ' not in options');
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            // we expect an error here, we're only interested in the headers
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['X-SOURCE-KEY'] === id, 'bingx - id: ' + id + ' not in headers.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testPhemex () {
        const exchange = this.initOfflineExchange ('phemex');
        const id = 'CCXT123456';
        let request: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        const clientOrderId = request['clOrdID'];
        const idString = id.toString ();
        assert (clientOrderId.startsWith (idString) === true, 'phemex - clOrdID: ' + clientOrderId + ' does not start with id: ' + idString);
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testBlofin () {
        const exchange = this.initOfflineExchange ('blofin');
        const id = 'ec6dd3a7dd982d0b';
        let request: Dict = {};
        try {
            await exchange.createOrder ('LTC/USDT:USDT', 'market', 'buy', 1);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        const brokerId = request['brokerId'];
        const idString = id.toString ();
        assert (brokerId.startsWith (idString) === true, 'blofin - brokerId: ' + brokerId + ' does not start with id: ' + idString);
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testHyperliquid () {
        const exchange = this.initOfflineExchange ('hyperliquid');
        exchange.options['approvedBuilderFee'] = true;
        const id = '0x6530512A6c89C7cfCEbC3BA7fcD9aDa5f30827a6'.toLowerCase();
        let request: Dict = {};
        try {
            await exchange.createOrder ('SOL/USDC:USDC', 'limit', 'buy', 1, 100);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        const action = exchange.safeDict (request, 'action', {});
        const builder = exchange.safeDict (action, 'builder', {});
        const brokerId = (builder['b']).toString ();
        assert (brokerId === id, 'hyperliquid - brokerId: ' + brokerId + ' does not start with id: ' + id);
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testCoinbaseinternational () {
        const exchange = this.initOfflineExchange ('coinbaseinternational');
        // ECDSA (P-256) auth-token signing needs a hex-encoded secret, unlike the generic dummy one
        exchange.secret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        // pre-seed the gateway access token so createOrder signs the order directly instead of
        // making a prior (offline-unreachable) public/auth network call
        exchange.token = 'token';
        const tokenExpires = exchange.milliseconds () + 100000;
        exchange.options['v2TokenExpires'] = tokenExpires;
        exchange.options['portfolio'] = 'random';
        const id = 'ccxt';
        assert (exchange.options['brokerId'] === id, 'id not in options');
        let clientOrderId: Str = undefined;
        try {
            await exchange.createOrder ('BTC/USDC:USDC', 'limit', 'buy', 1, 20000);
        } catch (e) {
            // buy/sell are GET endpoints, so the label is in the query string, not a JSON body
            const url = exchange.last_request_url as string;
            const urlParts = url.split ('?');
            assert (urlParts.length > 1, 'last_request_url has no query string: ' + url);
            const queryStr = exchange.safeString (urlParts, 1);
            const query = this.urlencodedToDict (queryStr);
            clientOrderId = query['label'];
        }
        // the label is built as "<brokerId>-<uuid22>", so assert the hyphenated prefix to ensure the uuid suffix was appended after the ccxt broker id
        assert (clientOrderId !== undefined && clientOrderId.startsWith (id + '-') === true, 'clientOrderId ' + clientOrderId + ' does not start with the brokerId prefix ' + id + '-');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testCoinbaseAdvanced () {
        const exchange = this.initOfflineExchange ('coinbase');
        const id = 'ccxt';
        assert (exchange.options['brokerId'] === id, 'id not in options');
        let request: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDC', 'limit', 'buy', 1, 20000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        const clientOrderId = request['client_order_id'];
        assert (clientOrderId.startsWith (id.toString ()) === true, 'clientOrderId does not start with id');
        let requestNotReduceOnly: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDC', 'limit', 'buy', 1, 20000, { 'reduceOnly': false });
        } catch (e) {
            requestNotReduceOnly = jsonParse (exchange.last_request_body);
        }
        assert (exchange.safeValue (requestNotReduceOnly, 'reduceOnly') === undefined, 'coinbase - reduceOnly false leaked into the order request');
        let requestClose: Dict = {};
        try {
            await exchange.createOrder ('BTC/USD:USD', 'market', 'sell', 2, undefined, { 'reduceOnly': true, 'clientOrderId': 'myCloseId' });
        } catch (e) {
            requestClose = jsonParse (exchange.last_request_body);
        }
        assert (requestClose['client_order_id'] === 'myCloseId', 'coinbase - reduceOnly clientOrderId was not sent');
        assert (requestClose['size'] === '2', 'coinbase - reduceOnly size was not sent as a string');
        let requestCloseLeftover: Dict = {};
        try {
            await exchange.createOrder ('BTC/USD:USD', 'market', 'sell', 2, undefined, { 'reduceOnly': true, 'timeInForce': 'IOC', 'marginMode': 'cross', 'cost': 100, 'retail_portfolio_id': 'myPortfolio' });
        } catch (e) {
            requestCloseLeftover = jsonParse (exchange.last_request_body);
        }
        assert (requestCloseLeftover['retail_portfolio_id'] === 'myPortfolio', 'coinbase - reduceOnly raw param was not sent');
        const leftoverKeys = [ 'timeInForce', 'marginMode', 'cost', 'reduceOnly', 'clientOrderId' ];
        for (let i = 0; i < leftoverKeys.length; i++) {
            assert (exchange.safeValue (requestCloseLeftover, leftoverKeys[i]) === undefined, 'coinbase - reduceOnly unified param leaked into close_position: ' + leftoverKeys[i]);
        }
        // rejected reduceOnly orders must throw before any request is sent
        const lastBody = exchange.last_request_body;
        const lastUrl = exchange.last_request_url;
        const reduceOnlyCases: Dict[] = [
            { 'symbol': 'BTC/USDC', 'type': 'market', 'params': { 'reduceOnly': true } },
            { 'symbol': 'BTC/USD:USD', 'type': 'limit', 'price': 60000, 'params': { 'reduceOnly': true } },
            { 'symbol': 'BTC/USD:USD', 'type': 'market', 'params': { 'reduceOnly': true, 'stopLossPrice': 50000 } },
            { 'symbol': 'BTC/USD:USD', 'type': 'market', 'params': { 'reduceOnly': true, 'stopLoss': { 'triggerPrice': 50000 } } },
            { 'symbol': 'BTC/USD:USD', 'type': 'market', 'params': { 'reduceOnly': true, 'order_configuration': { 'market_market_ioc': { 'base_size': '1' } } } },
            { 'symbol': 'BTC/USD:USD', 'type': 'market', 'params': { 'reduceOnly': true, 'postOnly': true } },
            { 'symbol': 'BTC/USD:USD', 'type': 'market', 'params': { 'reduceOnly': true, 'timeInForce': 'PO' } },
            { 'symbol': 'BTC/USD:USD', 'type': 'market', 'params': { 'reduceOnly': true, 'preview': true } },
            { 'symbol': 'BTC/USD:USD', 'type': 'market', 'params': { 'reduceOnly': true, 'preview': false, 'test': true } },
            { 'symbol': 'BTC/USD:USD', 'type': 'market', 'params': { 'reduceOnly': true, 'postOnly': false, 'post_only': true } },
            { 'symbol': 'BTC/USD:USD', 'type': 'market', 'params': { 'reduceOnly': true }, 'missingAmount': true },
        ];
        for (let i = 0; i < reduceOnlyCases.length; i++) {
            const reduceOnlyCase = reduceOnlyCases[i];
            const caseParams = exchange.safeDict (reduceOnlyCase, 'params', {});
            const missingAmount = exchange.safeBool (reduceOnlyCase, 'missingAmount', false);
            let isNotSupported = false;
            let errorMessage = '';
            try {
                if (missingAmount && (isSync () || (this.lang === 'PHP') || (this.lang === 'C#') || (this.lang === 'GO') || (this.lang === 'RUST'))) {
                    // Non-nullable amount and sync ports: exercise the same size guard with zero.
                    await exchange.createOrder ('BTC/USD:USD', 'market', 'sell', 0, undefined, caseParams);
                } else if (missingAmount) {
                    await callExchangeMethodDynamically (exchange, 'createOrder', [ exchange.safeString (reduceOnlyCase, 'symbol'), exchange.safeString (reduceOnlyCase, 'type'), 'sell', undefined, undefined, caseParams ]);
                } else {
                    await exchange.createOrder (exchange.safeString (reduceOnlyCase, 'symbol') as string, exchange.safeString (reduceOnlyCase, 'type') as string, 'sell', 1, exchange.safeNumber (reduceOnlyCase, 'price'), caseParams);
                }
            } catch (e) {
                isNotSupported = (e instanceof NotSupported);
                errorMessage = exceptionMessage (e);
            }
            const caseName = 'coinbase - reduceOnly case ' + i.toString ();
            if (missingAmount) {
                assert (!isNotSupported, caseName + ' must throw ArgumentsRequired, got: ' + errorMessage);
                assert (errorMessage.indexOf ('an amount argument for reduceOnly') >= 0, caseName + ' must throw ArgumentsRequired, got: ' + errorMessage);
            } else {
                assert (isNotSupported, caseName + ' must throw NotSupported, got: ' + errorMessage);
            }
            assert (exchange.last_request_body === lastBody, caseName + ' sent a request body');
            assert (exchange.last_request_url === lastUrl, caseName + ' sent a request');
        }
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testWoofiPro () {
        if (this.lang === 'java') {
            return false;
        }
        const exchange = this.initOfflineExchange ('woofipro');
        exchange.secret = 'secretsecretsecretsecretsecretsecretsecrets';
        const id = 'CCXT';
        await exchange.loadMarkets ();
        let request: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDC:USDC', 'limit', 'buy', 1, 20000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        const brokerId = request['order_tag'];
        assert (brokerId === id, 'woofipro - id: ' + id + ' different from  broker_id: ' + brokerId);
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testXT () {
        const exchange = this.initOfflineExchange ('xt');
        const id = 'CCXT';
        let spotOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            spotOrderRequest = jsonParse (exchange.last_request_body);
        }
        const spotMedia = spotOrderRequest['media'];
        assert (spotMedia === id, 'xt - id: ' + id + ' different from swap tag: ' + spotMedia);
        let swapOrderRequest: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            swapOrderRequest = jsonParse (exchange.last_request_body);
        }
        const swapMedia = swapOrderRequest['clientMedia'];
        assert (swapMedia === id, 'xt - id: ' + id + ' different from swap tag: ' + swapMedia);
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testParadex () {
        if (this.lang === 'java') {
            return false;
        }
        const exchange = this.initOfflineExchange ('paradex');
        exchange.walletAddress = '0xc751489d24a33172541ea451bc253d7a9e98c781';
        exchange.privateKey = 'c33b1eb4b53108bf52e10f636d8c1236c04c33a712357ba3543ab45f48a5cb0b';
        exchange.options['authToken'] = 'token';
        exchange.options['systemConfig'] =
        { "starknet_gateway_url":"https://potc-testnet-sepolia.starknet.io", "starknet_fullnode_rpc_url":"https://pathfinder.api.testnet.paradex.trade/rpc/v0_7", "starknet_chain_id":"PRIVATE_SN_POTC_SEPOLIA", "block_explorer_url":"https://voyager.testnet.paradex.trade/", "paraclear_address":"0x286003f7c7bfc3f94e8f0af48b48302e7aee2fb13c23b141479ba00832ef2c6", "paraclear_decimals":8, "paraclear_account_proxy_hash":"0x3530cc4759d78042f1b543bf797f5f3d647cde0388c33734cf91b7f7b9314a9", "paraclear_account_hash":"0x41cb0280ebadaa75f996d8d92c6f265f6d040bb3ba442e5f86a554f1765244e", "oracle_address":"0x2c6a867917ef858d6b193a0ff9e62b46d0dc760366920d631715d58baeaca1f", "bridged_tokens":[ { "name":"TEST USDC", "symbol":"USDC", "decimals":6, "l1_token_address":"0x29A873159D5e14AcBd63913D4A7E2df04570c666", "l1_bridge_address":"0x8586e05adc0C35aa11609023d4Ae6075Cb813b4C", "l2_token_address":"0x6f373b346561036d98ea10fb3e60d2f459c872b1933b50b21fe6ef4fda3b75e", "l2_bridge_address":"0x46e9237f5408b5f899e72125dd69bd55485a287aaf24663d3ebe00d237fc7ef" } ], "l1_core_contract_address":"0x582CC5d9b509391232cd544cDF9da036e55833Af", "l1_operator_address":"0x11bACdFbBcd3Febe5e8CEAa75E0Ef6444d9B45FB", "l1_chain_id":"11155111", "liquidation_fee":"0.2" };
        let reqHeaders: Dict = {};
        const id = 'CCXT';
        assert (exchange.options['broker'] === id, 'paradex - id: ' + id + ' not in options');
        await exchange.loadMarkets ();
        try {
            await exchange.createOrder ('BTC/USD:USDC', 'limit', 'buy', 1, 20000);
        } catch (e) {
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['PARADEX-PARTNER'] === id, 'paradex - id: ' + id + ' not in headers');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testHashkey () {
        const exchange = this.initOfflineExchange ('hashkey');
        let reqHeaders: Dict = {};
        const id = "10000700011";
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            // we expect an error here, we're only interested in the headers
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['INPUT-SOURCE'] === id, 'hashkey - id: ' + id + ' not in headers.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testCryptomus () {
        const exchange = this.initOfflineExchange ('cryptomus');
        let request: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'sell', 1, 20000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        const tag = 'ccxt';
        assert (request['tag'] === tag, 'cryptomus - tag: ' + tag + ' not in request.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testDerive () {
        if (this.lang === 'java') {
            return false;
        }
        const exchange = this.initOfflineExchange ('derive');
        const id = '0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749';
        assert (exchange.options['id'] === id, 'derive - id: ' + id + ' not in options');
        let request: Dict = {};
        try {
            const params = {
                'subaccount_id': 1234,
                'max_fee': 10,
                'deriveWalletAddress': '0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749',
            };
            exchange.walletAddress = '0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749';
            exchange.privateKey = '0x7b77bb7b20e92bbb85f2a22b330b896959229a5790e35f2f290922de3fb22ad5';
            await exchange.createOrder ('LBTC/USDC', 'limit', 'sell', 0.01, 3000, params);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        assert (request['referral_code'] === id, 'derive - referral_code: ' + id + ' not in request.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testModeTrade () {
        if (this.lang === 'java') {
            return false;
        }
        const exchange = this.initOfflineExchange ('modetrade');
        exchange.secret = 'secretsecretsecretsecretsecretsecretsecrets';
        const id = 'CCXTMODE';
        await exchange.loadMarkets ();
        let request: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDC:USDC', 'limit', 'buy', 1, 20000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        const brokerId = request['order_tag'];
        assert (brokerId === id, 'modetrade - id: ' + id + ' different from  broker_id: ' + brokerId);
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testBackpack () {
        const exchange = this.initOfflineExchange ('backpack');
        exchange.apiKey = "Jcj3vxDMAIrx0G5YYfydzS/le/owoQ+VSS164zC1RXo=";
        exchange.secret = "sRkC124Iazob0QYvaFj9dm63MXEVY48lDNt+/GVDVAU=";
        let reqHeaders: Dict = {};
        const id = '1400';
        try {
            await exchange.createOrder ('ETH/USDC', 'limit', 'buy', 1, 5000);
        } catch (e) {
            // we expect an error here, we're only interested in the headers
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['X-Broker-Id'] === id, 'backpack - id: ' + id + ' not in headers.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testToobit () {
        const exchange = this.initOfflineExchange ('toobit');
        let reqHeaders: Dict = {};
        const id = '177321641268789';
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            // we expect an error here, we're only interested in the headers
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['X-BB-API-PLATFORM'] === id, 'toobit - id: ' + id + ' not in headers.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testWeex () {
        const exchange = this.initOfflineExchange ('weex');
        const id = 'b-WEEX111125';
        assert (exchange.options['partner'] === id, 'weex - id: ' + id + ' not in options');
        let request: Dict = {};
        try {
            await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        let clientOrderId = request['newClientOrderId'];
        assert (clientOrderId.startsWith (id) === true, 'weex - newClientOrderId: ' + clientOrderId + ' for spot order does not start with id: ' + id);
        try {
            await exchange.createOrder ('BTC/USDT:USDT', 'limit', 'buy', 1, 20000);
        } catch (e) {
            request = jsonParse (exchange.last_request_body);
        }
        clientOrderId = request['newClientOrderId'];
        assert (clientOrderId.startsWith (id) === true, 'weex - newClientOrderId: ' + clientOrderId + ' for swap order does not start with id: ' + id);
    }

    async testFoxbit () {
        const exchange = this.initOfflineExchange ('foxbit');
        let reqHeaders: Dict = {};
        const id = 'ccxt';
        try {
            await exchange.createOrder ('BTC/BRL', 'limit', 'buy', 1, 20000);
        } catch (e) {
            // we expect an error here, we're only interested in the headers
            reqHeaders = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
        }
        assert (reqHeaders['X-FB-CLIENT'] === id, 'foxbit - id: ' + id + ' not in headers.');
        const version = exchange.getCcxtVersion ();
        assert (reqHeaders['X-FB-CLIENT-VERSION'] === version, 'foxbit - version: ' + version + ' not in headers.');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }
}

export default testMainClass;
