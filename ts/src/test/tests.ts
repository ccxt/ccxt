// ----------------------------------------------------------------------------

import assert from 'assert';
import { Exchange } from '../../ccxt.js';
import type { Currencies, Dict, List, NullableDict, Str, Strings } from '../base/types.js';

import {
    AuthenticationError, NotSupported, InvalidProxySettings, ExchangeNotAvailable, OperationFailed, OnMaintenance,
    getCliArgValue, getRootDir, isSync, dump, jsonParse, jsonStringify, convertAscii,
    ioFileExists, ioFileRead, ioDirRead, callMethod, callMethodSync,
    callExchangeMethodDynamically, callExchangeMethodDynamicallySync,
    getRootException, exceptionMessage, exitScript, getExchangeProp, setExchangeProp,
    initExchange, getTestFilesSync, getTestFiles, setFetchResponse, setFetchResponseByUrl,
    setupWsMockTransport, injectWsMessage, rejectPendingWsFutures, wsClientHasPendingFutures,
    markWsTestCompleted, isWsTestCompleted, getWsSentMessages, isNullValue, close,
    getEnvVars, getLang, getExt, isWindows, isLinux, isAmd64,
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
    ext: string = '';
    lang: string = '';
    proxyTestFileName = 'proxies';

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
        this.predictionTests = getCliArgValue ('--prediction');
        this.lang = getLang ();
        this.ext = getExt ();
    }

    async init (exchangeId: any, symbolArgv: any, methodArgv: any) {
        try {
            await this.initInner (exchangeId, symbolArgv, methodArgv);
        } catch (e) {
            dump ('[TEST_FAILURE]');
            throw e;
        }
        return true;
    }

    async initInner (exchangeId: any, symbolArgv: any, methodArgv: any) {
        this.parseCliArgsAndProps ();
        if (this.requestTests || this.responseTests) {
            if (this.requestTests) {
                await this.runStaticRequestTests (exchangeId, symbolArgv);
            }
            if (this.responseTests) {
                await this.runStaticResponseTests (exchangeId, symbolArgv);
            }
            return true;
        }
        if (this.staticWsTests) {
            await this.runStaticWsTests (exchangeId, symbolArgv);
            return true;
        }
        if (this.idTests) {
            await this.runBrokerIdTests ();
            return true;
        }
        const newLine = '\n';
        dump (newLine + '' + newLine + '' + '[INFO] TESTING ', this.ext, { 'exchange': exchangeId, 'symbol': symbolArgv, 'method': methodArgv, 'isWs': this.wsTests, 'useProxy': getCliArgValue ('--useProxy') }, newLine);
        const exchangeArgs = { 'verbose': this.verbose, 'debug': this.debug, 'enableRateLimit': true, 'timeout': 30000 };
        const exchange = initExchange (exchangeId, exchangeArgs, this.wsTests);
        setExchangeProp (exchange, 'fetchHistoryCacheSize', 5);
        if (exchange.alias) {
            dump (this.addPadding ('[INFO] skipping alias', 25));
            exitScript (0);
        }
        await this.importFiles (exchange);
        assert (Object.keys (this.testFiles).length > 0, 'Test files were not loaded');
        this.expandSettings (exchange);
        this.checkIfSpecificTestIsChosen (methodArgv);
        await this.startTest (exchange, symbolArgv);
        exitScript (0);
        return true;
    }

    checkIfSpecificTestIsChosen (methodArgv: any) {
        if (methodArgv !== undefined) {
            const testFileNames = Object.keys (this.testFiles);
            const possibleMethodNames = methodArgv.split (',');
            for (let i = 0; i < testFileNames.length; i++) {
                const testFileName = testFileNames[i];
                for (let j = 0; j < possibleMethodNames.length; j++) {
                    const methodName = possibleMethodNames[j].replace ('()', '');
                    if (testFileName === methodName) {
                        this.onlySpecificTests.push (testFileName);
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
        const reqCreds = exchange.extend (getExchangeProp (exchange, 're' + 'quiredCredentials'), {}); // keep split for transpilation
        const objkeys = Object.keys (reqCreds);
        const envVars = getEnvVars ();
        for (let i = 0; i < objkeys.length; i++) {
            const credential = objkeys[i];
            if ((reqCreds[credential] === true) && (getExchangeProp (exchange, credential) === undefined)) {
                const fullKey = exchangeId + '_' + credential;
                const credentialEnvName = fullKey.toUpperCase ();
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
        let globalSettings = {};
        if (ioFileExists (keysGlobal)) {
            globalSettings = ioFileRead (keysGlobal);
        }
        let localSettings = {};
        if (ioFileExists (keysLocal)) {
            localSettings = ioFileRead (keysLocal);
        }
        const allSettings = exchange.deepExtend (globalSettings, localSettings);
        const exchangeSettings = exchange.safeDict (allSettings, exchangeId, {});
        if (exchangeSettings !== undefined) {
            const settingKeys = Object.keys (exchangeSettings);
            for (let i = 0; i < settingKeys.length; i++) {
                const key = settingKeys[i];
                const settingValue = exchangeSettings[key];
                if ((settingValue !== undefined) && (settingValue !== null) && (settingValue !== '') && (settingValue !== false) && (settingValue !== 0)) {
                    const finalValue = exchange.isDictionary (settingValue) ? exchange.deepExtend (getExchangeProp (exchange, key, {}), settingValue) : settingValue;
                    setExchangeProp (exchange, key, finalValue);
                }
            }
        }
        if (this.loadKeys) {
            this.loadCredentialsFromEnv (exchange);
        }
        const skippedSettings = ioFileRead (getRootDir () + 'skip-tests.json');
        this.skippedSettingsForExchange = exchange.safeValue (skippedSettings, exchangeId, {});
        const skippedSettingsForExchange = this.skippedSettingsForExchange;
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
        let res = '';
        const messageLength = message.length;
        const missingSpace = size - messageLength - 0; // force php string length
        for (let i = 0; i < missingSpace; i++) {
            res += ' ';
        }
        return message + res;
    }

    async testMethod (methodName: string, exchange: any, args: any[], isPublic: boolean) {
        if (methodName.indexOf ('OrderBook') >= 0 && this.ext === 'cs') {
            exchange.options['checksum'] = false;
        }
        if (methodName.indexOf ('OrderBook') >= 0 && this.ext === 'php') {
            return true;
        }
        const skippedPropertiesForMethod = this.getSkips (exchange, methodName);
        const isLoadMarkets = (methodName === 'loadMarkets');
        if (!isPublic && (methodName in this.checkedPublicTests) && (methodName !== 'fetchCurrencies')) {
            return true;
        }
        let skipMessage: Str = undefined;
        const supportedByExchange = (methodName in exchange.has) && (exchange.has[methodName] !== undefined) && (exchange.has[methodName] !== false);
        if (!isLoadMarkets && ((this.onlySpecificTests.length > 0) && !exchange.inArray (methodName, this.onlySpecificTests))) {
            skipMessage = '[INFO] IGNORED_TEST';
        } else if (!isLoadMarkets && !supportedByExchange && (methodName !== this.proxyTestFileName) && (methodName !== 'features') && (methodName !== 'afterConstruct')) {
            skipMessage = '[INFO] UNSUPPORTED_TEST';
        } else if (typeof skippedPropertiesForMethod === 'string') {
            skipMessage = '[INFO] SKIPPED_TEST';
        } else if (!(methodName in this.testFiles)) {
            skipMessage = '[INFO] UNIMPLEMENTED_TEST';
        }
        const name = exchange.id;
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
        const argsStringified = '(' + exchange.json (args) + ')';
        dump (this.addPadding ('[INFO] TESTING', 25), name, methodName, argsStringified);
        if (isSync ()) {
            callMethodSync (this.testFiles, methodName, exchange, skippedPropertiesForMethod as object, args);
        } else {
            await callMethod (this.testFiles, methodName, exchange, skippedPropertiesForMethod as object, args);
        }
        dump (this.addPadding ('[INFO] TESTING DONE', 25), name, methodName);
        if (isPublic) {
            this.checkedPublicTests[methodName] = true;
        }
        return true;
    }

    getSkips (exchange: Exchange, methodName: string) {
        let finalSkips: Dict = {};
        const methodNames = [ methodName, methodName + '.' + this.ext ];
        for (let i = 0; i < methodNames.length; i++) {
            const mName = methodNames[i];
            if (mName in this.skippedMethods) {
                if (typeof this.skippedMethods[mName] === 'string') {
                    return this.skippedMethods[mName];
                }
                finalSkips = exchange.deepExtend (finalSkips, this.skippedMethods[mName]);
            }
        }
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
            if (exchange.inArray (methodName, objectSkips[objectName])) {
                if ((objectName in this.skippedMethods) && (typeof this.skippedMethods[objectName] === 'string')) {
                    return this.skippedMethods[objectName];
                }
                finalSkips = exchange.deepExtend (finalSkips, exchange.safeDict (this.skippedMethods, objectName, {}));
            }
        }
        const pairedSkips = [ [ 'timestamp', 'datetime' ], [ 'bid', 'ask' ], [ 'baseVolume', 'quoteVolume' ] ];
        for (let i = 0; i < pairedSkips.length; i++) {
            const srcKey = pairedSkips[i][0];
            const dstKey = pairedSkips[i][1];
            if ((srcKey in finalSkips) && !(dstKey in finalSkips)) {
                finalSkips[dstKey] = finalSkips[srcKey];
            }
        }
        return finalSkips;
    }

    async testSafe (methodName: any, exchange: any, args: any[], isPublic: boolean) {
        const maxRetries = 3;
        const argsStringified = exchange.json (args);
        for (let i = 0; i < maxRetries; i++) {
            try {
                await this.testMethod (methodName, exchange, args, isPublic);
                return true;
            } catch (ex) {
                dump (this.addPadding ('[INFO] TESTING FAILED', 25), exchange.id, methodName);
                const e = getRootException (ex);
                const isLoadMarkets = (methodName === 'loadMarkets');
                const lastUrlMsg = this.wsTests ? '' : ' (Last url: ' + this.getLastRequestUrl (exchange) + ' )';
                if (e instanceof OperationFailed) {
                    if (i === maxRetries - 1) {
                        const isOnMaintenance = (e instanceof OnMaintenance);
                        const isExchangeNotAvailable = (e instanceof ExchangeNotAvailable);
                        const shouldFail = isLoadMarkets ? !isOnMaintenance : (isExchangeNotAvailable && !isOnMaintenance);
                        const retSuccess = isLoadMarkets ? false : !shouldFail;
                        const failType = shouldFail ? '[TEST_FAILURE]' : '[TEST_WARNING]';
                        dump (failType, exchange.id, methodName, argsStringified, lastUrlMsg, 'Method could not be tested due to a repeated Network/Availability issues', ' | ', exceptionMessage (e));
                        return retSuccess;
                    }
                    await exchange.sleep ((i + 1) * 1000);
                } else {
                    if (isLoadMarkets) {
                        dump ('[TEST_FAILURE]', exchange.id, methodName, argsStringified, lastUrlMsg, 'Exchange can not load markets', exceptionMessage (e));
                        return false;
                    }
                    if (e instanceof NotSupported) {
                        if (this.info) {
                            dump ('[INFO] NOT_SUPPORTED', exchange.id, methodName, argsStringified, lastUrlMsg, exceptionMessage (e));
                        }
                        return true;
                    }
                    if (isPublic && (e instanceof AuthenticationError)) {
                        if (this.info) {
                            dump ('[INFO]', exchange.id, methodName, argsStringified, lastUrlMsg, 'Authentication problem for public method', exceptionMessage (e));
                        }
                        return true;
                    }
                    dump ('[TEST_FAILURE]', exchange.id, methodName, argsStringified, lastUrlMsg, exceptionMessage (e));
                    return false;
                }
            }
        }
        return true;
    }

    getLastRequestUrl (exchange: any): string {
        const fetchCache = exchange.getFetchCache ();
        let url: string = '';
        if (fetchCache.length > 0) {
            const lastRequest = fetchCache[fetchCache.length - 1]['request'];
            if (lastRequest !== undefined) {
                url = exchange.safeString (lastRequest, 'url', '');
            }
        }
        return url;
    }

    async runPublicTests (exchange: any, symbols: any) {
        const primarySymbol = exchange.safeString (symbols, 0);
        let tests: Dict = {
            'features': [], 'afterConstruct': [], 'fetchCurrencies': [],
            'fetchTicker': [ primarySymbol ], 'fetchTickers': [ primarySymbol ], 'fetchLastPrices': [ primarySymbol ],
            'fetchOHLCV': [ primarySymbol ], 'fetchTrades': [ primarySymbol ], 'fetchOrderBook': [ primarySymbol ],
            'fetchOrderBooks': [], 'fetchBidsAsks': [], 'fetchStatus': [], 'fetchTime': [],
        };
        if (this.wsTests) {
            tests = {
                // @ts-ignore
                'watchOHLCV': [ primarySymbol ], 'watchOHLCVForSymbols': [ primarySymbol ],
                'watchTicker': [ primarySymbol ], 'watchTickers': [ primarySymbol ], 'watchBidsAsks': [ primarySymbol ],
                'watchOrderBook': [ primarySymbol ], 'watchOrderBookForSymbols': [ symbols ],
                'watchTrades': [ primarySymbol ], 'watchTradesForSymbols': [ symbols ],
            };
        }
        const market = exchange.market (primarySymbol);
        if (!this.wsTests) {
            if (market['spot'] === true) {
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

    async runTests (exchange: any, tests: any, isPublicTest: boolean) {
        const testNames = Object.keys (tests);
        const promises: List = [];
        for (let i = 0; i < testNames.length; i++) {
            const testName = testNames[i];
            promises.push (this.testSafe (testName, exchange, tests[testName], isPublicTest));
        }
        const results = await Promise.all (promises);
        const failedMethods: string[] = [];
        for (let i = 0; i < testNames.length; i++) {
            if (results[i] !== true) {
                failedMethods.push (testNames[i]);
            }
        }
        const testPrefixString = isPublicTest ? 'PUBLIC_TESTS' : 'PRIVATE_TESTS';
        if (failedMethods.length > 0) {
            dump ('[TEST_FAILURE]', exchange.id, testPrefixString, 'Failed methods : ' + failedMethods.join (', '));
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
        dump ('[INFO:MAIN] Exchange loaded', exchange.symbols.length, 'symbols');
        return true;
    }

    getTestSymbol (exchange: any, isSpot: any, symbols: any) {
        let symbol: Str = undefined;
        const preferredKey = (isSpot === true) ? 'preferredSpotSymbol' : 'preferredSwapSymbol';
        const preferredSymbol = exchange.safeString (this.skippedSettingsForExchange, preferredKey);
        if ((preferredSymbol !== undefined) && (preferredSymbol !== '')) {
            return preferredSymbol;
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
        for (let i = 0; i < codes.length; i++) {
            if (codes[i] in exchange.currencies) {
                return codes[i];
            }
        }
        return codes[0];
    }

    getMarketsFromExchange (exchange: any, spot = true) {
        const res: Dict = {};
        const markets = exchange.markets;
        const keys = Object.keys (markets);
        for (let i = 0; i < keys.length; i++) {
            const market = exchange.safeDict (markets, keys[i], {});
            if ((spot && (market['spot'] === true)) || (!spot && (market['spot'] !== true))) {
                res[market['symbol']] = market;
            }
        }
        return res;
    }

    getValidSymbol (exchange: any, spot = true) {
        const currentTypeMarkets = this.getMarketsFromExchange (exchange, spot);
        const codes = [ 'BTC', 'ETH', 'XRP', 'LTC', 'BNB', 'DASH', 'DOGE', 'ETC', 'TRX', 'USDT', 'USDC', 'USD', 'GUSD', 'EUR', 'TUSD', 'CNY', 'JPY', 'BRL' ];
        const spotSymbols = [ 'BTC/USDT', 'BTC/USDC', 'BTC/USD', 'BTC/CNY', 'BTC/EUR', 'BTC/AUD', 'BTC/BRL', 'BTC/JPY', 'ETH/USDT', 'ETH/USDC', 'ETH/USD', 'ETH/CNY', 'ETH/EUR', 'ETH/AUD', 'ETH/BRL', 'ETH/JPY', 'EUR/USDT', 'EUR/USD', 'EUR/USDC', 'USDT/EUR', 'USD/EUR', 'USDC/EUR', 'BTC/ETH', 'ETH/BTC' ];
        const swapSymbols = [ 'BTC/USDT:USDT', 'BTC/USD:USDT', 'BTC/USDC:USDC', 'BTC/USD:USDC', 'BTC/USD:USD', 'ETH/USDT:USDT', 'ETH/USD:USDT', 'ETH/USDC:USDC', 'ETH/USD:USDC', 'ETH/USD:USD', 'BTC/USD:BTC', 'ETH/USD:ETH' ];
        const targetSymbols = spot ? spotSymbols : swapSymbols;
        let symbol = this.getTestSymbol (exchange, spot, targetSymbols);
        if (symbol === undefined) {
            for (let i = 0; i < codes.length; i++) {
                const indexedMkts = exchange.indexBy (exchange.filterBy (currentTypeMarkets, 'base', codes[i]), 'symbol');
                const symbolsArrayForCurrentCode = Object.keys (indexedMkts);
                const symbolsLength = symbolsArrayForCurrentCode.length;
                if (symbolsLength > 0) {
                    symbol = this.getTestSymbol (exchange, spot, symbolsArrayForCurrentCode);
                    break;
                }
            }
        }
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
            if (valuesLength > 0 && values[0] !== undefined) {
                symbol = exchange.safeString (values[0], 'symbol');
            }
        }
        return symbol;
    }

    getTickerVolume (exchange: any, ticker: any) {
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
        const defaultMarket = exchange.safeDict (exchange.markets, defaultSymbols[0]);
        if (defaultMarket === undefined) {
            return defaultSymbols;
        }
        const preferredKey = (exchange.safeBool (defaultMarket, 'spot', false) === true) ? 'preferredSpotSymbol' : 'preferredSwapSymbol';
        if ((exchange.safeString (this.skippedSettingsForExchange, preferredKey) !== undefined) || (exchange.safeBool (exchange.has, 'fetchTickers', false) !== true)) {
            return defaultSymbols;
        }
        let tickers = undefined;
        try {
            tickers = await callExchangeMethodDynamically (exchange, 'fetchTickers', []);
        } catch (e) {
            tickers = undefined;
        }
        if (tickers === undefined) {
            return defaultSymbols;
        }
        const marketType = exchange.safeString (defaultMarket, 'type');
        const quote = exchange.safeString (defaultMarket, 'quote');
        const settle = exchange.safeString (defaultMarket, 'settle');
        const candidates = [];
        const tickerSymbols = Object.keys (exchange.extend (tickers, {}));
        for (let i = 0; i < tickerSymbols.length; i++) {
            const tickerSymbol = tickerSymbols[i];
            const market = exchange.safeDict (exchange.markets, tickerSymbol);
            if ((market !== undefined) && (exchange.safeBool (market, 'active', true) === true) && (exchange.safeString (market, 'type') === marketType) && (exchange.safeString (market, 'quote') === quote) && (exchange.safeString (market, 'settle') === settle)) {
                const volume = this.getTickerVolume (exchange, exchange.safeDict (tickers, tickerSymbol, {}));
                if (volume > 0) {
                    candidates.push ({ 'symbol': tickerSymbol, 'volume': volume });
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
        if (exchange.safeBool (exchange.has, 'prediction', false) === true) {
            await this.runPredictionTests (exchange);
            return true;
        }
        let spotSymbols: Strings = undefined;
        let swapSymbols: Strings = undefined;
        const hasSpot = (exchange.has['spot'] !== undefined) && (exchange.has['spot'] !== false);
        const hasSwap = (exchange.has['swap'] !== undefined) && (exchange.has['swap'] !== false);
        if (providedSymbol !== undefined) {
            if (exchange.market (providedSymbol)['spot'] === true) {
                spotSymbols = [ providedSymbol ];
            } else {
                swapSymbols = [ providedSymbol ];
            }
        } else {
            if (hasSpot) {
                const primarySymbol = this.getValidSymbol (exchange, true);
                if (primarySymbol !== undefined) {
                    spotSymbols = [ primarySymbol, primarySymbol.replace ('BTC', 'ETH') ];
                }
            }
            if (hasSwap) {
                const primarySymbol = this.getValidSymbol (exchange, false);
                if (primarySymbol !== undefined) {
                    swapSymbols = [ primarySymbol, primarySymbol.replaceAll ('BTC', 'ETH') ];
                }
            }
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
        let outcomeSymbol = exchange.safeString (this.skippedSettingsForExchange, 'preferredPredictionOutcome');
        const marketKeys = Object.keys (exchange.markets);
        if (outcomeSymbol !== undefined) {
            let pinFound = false;
            for (let i = 0; i < marketKeys.length; i++) {
                const pinnedOutcomes = exchange.safeList (exchange.markets[marketKeys[i]], 'outcomes', []);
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
            for (let i = 0; i < marketKeys.length; i++) {
                const outcomesList = exchange.safeList (exchange.markets[marketKeys[i]], 'outcomes', []);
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
        let eventId: Str = undefined;
        if (!this.wsTests) {
            try {
                const exchangeOptions = getExchangeProp (exchange, 'options', {});
                if (exchange.safeBool (exchangeOptions, 'allowUnscopedFetchEvents', false) !== true) {
                    let unscopedError = '';
                    try {
                        await callExchangeMethodDynamically (exchange, 'fetchEvents', [ {} ]);
                    } catch (e) {
                        unscopedError = exceptionMessage (e);
                    }
                    assert (unscopedError.indexOf ('requires at least one of') >= 0, exchange.id + ' fetchEvents () without a scope must throw ArgumentsRequired, got: ' + unscopedError);
                }
                let eventQuery = exchange.safeString (this.skippedSettingsForExchange, 'preferredEventQuery');
                if (eventQuery === undefined) {
                    const marketPart = exchange.safeString (outcomeSymbol.split (':'), 0, '');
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
                const scopesToTest: Dict[] = [];
                if (eventId !== undefined) {
                    const eventIdScope = eventId; // effectively-final for Java
                    scopesToTest.push ({ 'eventId': eventIdScope });
                }
                const extraScopes = exchange.safeList (this.skippedSettingsForExchange, 'preferredEventScopes', []);
                const extraScopesLength = extraScopes.length;
                for (let si = 0; si < extraScopesLength; si++) {
                    scopesToTest.push (extraScopes[si]);
                }
                const scopesToTestLength = scopesToTest.length;
                for (let sj = 0; sj < scopesToTestLength; sj++) {
                    const scope = scopesToTest[sj];
                    const scopedEvents = await callExchangeMethodDynamically (exchange, 'fetchEvents', [ scope ]);
                    const scopedList = exchange.safeList ({ 'events': scopedEvents }, 'events', []);
                    const scopedListLength = scopedList.length;
                    assert (scopedListLength > 0, exchange.id + ' fetchEvents scoped by ' + exchange.json (scope) + ' returned no events - the parameter path may be broken');
                    this.assertPredictionEvents (exchange, scopedList);
                }
                if (eventQuery !== undefined) {
                    const limited = await callExchangeMethodDynamically (exchange, 'fetchEvents', [ { 'query': eventQuery, 'limit': 1 } ]);
                    const limitedList = exchange.safeList ({ 'events': limited }, 'events', []);
                    const limitedListLength = limitedList.length;
                    assert (limitedListLength <= 1, exchange.id + ' fetchEvents did not honour limit=1');
                }
            } catch (e) {
                dump ('[TEST_FAILURE]', exchange.id, 'fetchEvents/fetchEvent failed:', exceptionMessage (e));
                return false;
            }
            if ((exchange.safeBool (exchange.options, 'loadAllOutcomes', false) !== true) && (exchange.safeBool (exchange.has, 'fetchTickers', false) === true)) {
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
            'fetchStatus': [], 'fetchTime': [], 'fetchTradingFee': [ outcomeSymbol ], 'fetchOpenInterest': [ outcomeSymbol ],
            'fetchTicker': [ outcomeSymbol ], 'fetchTickers': [ outcomeSymbol ], 'fetchOrderBook': [ outcomeSymbol ],
            'fetchOHLCV': [ outcomeSymbol ], 'fetchTrades': [ outcomeSymbol ],
        };
        if (this.wsTests) {
            publicTests = {
                // @ts-ignore
                'watchTicker': [ outcomeSymbol ], 'watchOrderBook': [ outcomeSymbol ], 'watchTrades': [ outcomeSymbol ],
            };
        }
        if (!this.privateTestOnly) {
            await this.runTests (exchange, publicTests, true);
        }
        if ((this.privateTest || this.privateTestOnly) && !this.wsTests) {
            const privateTests = {
                'fetchBalance': [], 'fetchPositions': [ outcomeSymbol ], 'fetchMyTrades': [ outcomeSymbol ],
                'fetchOrders': [ outcomeSymbol ], 'fetchOpenOrders': [ outcomeSymbol ], 'fetchClosedOrders': [ outcomeSymbol ], 'fetchOrder': [ outcomeSymbol ],
            };
            await this.runTests (exchange, privateTests, false);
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
        const logText = ' event: ' + exchange.json (event);
        assert (exchange.isDictionary (event) === true, exchange.id + ' event should be a dict' + logText);
        assert (exchange.safeString (event, 'id') !== undefined, exchange.id + ' event missing id' + logText);
        assert (exchange.safeString (event, 'event') !== undefined, exchange.id + ' event missing the unified event handle' + logText);
        const markets = exchange.safeList (event, 'markets');
        assert (markets !== undefined, exchange.id + ' event missing markets' + logText);
        assert (exchange.safeString (event, 'symbol') === undefined, exchange.id + ' event must not carry the deprecated symbol key' + logText);
        const marketsLength = markets.length;
        for (let i = 0; i < marketsLength; i++) {
            const market = markets[i];
            assert (exchange.isDictionary (market) === true, exchange.id + ' event market should be a dict' + logText);
            assert (exchange.safeString (market, 'market') !== undefined, exchange.id + ' event market missing the unified market handle' + logText);
            assert (exchange.safeString (market, 'symbol') === undefined, exchange.id + ' event market must not carry the deprecated symbol key' + logText);
            const outcomes = exchange.safeList (market, 'outcomes');
            assert (outcomes !== undefined, exchange.id + ' event market missing outcomes' + logText);
            const outcomesLength = outcomes.length;
            for (let j = 0; j < outcomesLength; j++) {
                assert (exchange.safeString (outcomes[j], 'symbol') === undefined, exchange.id + ' event outcome must not carry the deprecated symbol key' + logText);
            }
        }
        const active = exchange.safeValue (event, 'active');
        if (active !== undefined) {
            assert (typeof active === 'boolean', exchange.id + ' event active must be a bool' + logText);
        }
        const tags = exchange.safeValue (event, 'tags');
        if (tags !== undefined) {
            assert (Array.isArray (tags), exchange.id + ' event tags must be a list' + logText);
        }
        assert (exchange.safeValue (event, 'info') !== undefined, exchange.id + ' event missing info' + logText);
        return true;
    }

    async testPredictionCreateCancelOrder (exchange: any, outcome: any) {
        if (exchange.safeBool (exchange.has, 'createOrder', false) !== true) {
            return true;
        }
        const createOrderSkip = this.getSkips (exchange, 'createOrder');
        if (typeof createOrderSkip === 'string') {
            dump ('[INFO] skipping prediction createOrder test', exchange.id, createOrderSkip);
            return true;
        }
        if ((exchange.safeBool (exchange.has, 'cancelOrder', false) !== true) && (exchange.safeBool (exchange.has, 'cancelAllOrders', false) !== true)) {
            dump ('[INFO] skipping prediction createOrder test', exchange.id, 'no cancelOrder/cancelAllOrders');
            return true;
        }
        if (exchange.checkRequiredCredentials (false) !== true) {
            dump ('[INFO] skipping prediction createOrder test', exchange.id, 'keys not found');
            return true;
        }
        const price = exchange.parseToNumeric (exchange.safeString (this.skippedSettingsForExchange, 'fundedPrice', '0.02'));
        const amount = exchange.parseToNumeric (exchange.safeString (this.skippedSettingsForExchange, 'fundedAmount', '5'));
        dump ('[INFO:MAIN] prediction createOrder', exchange.id, outcome, 'buy', amount, '@', price);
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
        const symbol = exchange.safeString (symbols, 0);
        if (exchange.checkRequiredCredentials (false) !== true) {
            dump ('[INFO] Skipping private tests', 'Keys not found');
            return true;
        }
        const code = this.getExchangeCode (exchange);
        let tests: Dict = {
            'signIn': [], 'fetchBalance': [], 'fetchAccounts': [], 'fetchTransactionFees': [], 'fetchTradingFees': [], 'fetchStatus': [],
            'fetchOrders': [ symbol ], 'fetchOpenOrders': [ symbol ], 'fetchClosedOrders': [ symbol ], 'fetchMyTrades': [ symbol ],
            'fetchLeverageTiers': [ [ symbol ] ], 'fetchLedger': [ code ], 'fetchTransactions': [ code ], 'fetchDeposits': [ code ],
            'fetchWithdrawals': [ code ], 'fetchTransfers': [ code ], 'fetchBorrowInterest': [ code, symbol ],
            'cancelAllOrders': [ symbol ], 'fetchCanceledOrders': [ symbol ], 'fetchMarginModes': [ symbol ], 'fetchPosition': [ symbol ],
            'fetchDeposit': [ code ], 'createDepositAddress': [ code ], 'fetchDepositAddress': [ code ], 'fetchDepositAddresses': [ code ],
            'fetchDepositAddressesByNetwork': [ code ], 'fetchBorrowRateHistory': [ code ], 'fetchLedgerEntry': [ code ],
        };
        if (getCliArgValue ('--fundedTests')) {
            tests['createOrder'] = [ symbol ];
        }
        if (this.wsTests) {
            tests = {
                // @ts-ignore
                'watchBalance': [ code ], 'watchMyTrades': [ symbol ], 'watchOrders': [ symbol ], 'watchPosition': [ symbol ], 'watchPositions': [ symbol ],
            };
        }
        const market = exchange.market (symbol);
        if (!this.wsTests) {
            if (market['spot'] === true) {
                tests['fetchCurrencies'] = [];
            } else {
                tests['fetchPositions'] = [ symbol ];
                tests['fetchPosition'] = [ symbol ];
                tests['fetchPositionRisk'] = [ symbol ];
                tests['setPositionMode'] = [ false, symbol ];
                tests['setMarginMode'] = [ symbol ];
                tests['fetchOpenInterestHistory'] = [ symbol ];
                tests['fetchFundingRateHistory'] = [ symbol ];
                tests['fetchFundingHistory'] = [ symbol ];
            }
        }
        await this.runTests (exchange, tests, false);
        return true;
    }

    async testProxies (exchange: any) {
        const proxyTestName = this.proxyTestFileName;
        if (this.ext === 'py' && isSync ()) {
            return true;
        }
        const maxRetries = 3;
        let exceptionMessageString: Str = undefined;
        for (let j = 0; j < maxRetries; j++) {
            try {
                await this.testMethod (proxyTestName, exchange, [], true);
                return true;
            } catch (e) {
                exceptionMessageString = exceptionMessage (e);
                await exchange.sleep (j * 1000);
            }
        }
        if (exceptionMessageString !== undefined) {
            dump ('[TEST_WARNING]' + '[TEST_FAILURE] Failed ' + proxyTestName + ' : ' + exceptionMessageString);
        }
        return true;
    }

    checkConstructor (exchange: Exchange) {
        if (exchange.id === 'binance') {
            assert (exchange.hostname === undefined || exchange.hostname === '', 'binance.com hostname should be empty');
            const apiUrls = exchange.safeDict (exchange.urls, 'api', {});
            assert (apiUrls['public'] === 'https://api.binance.com/api/v3', 'https://api.binance.com/api/v3 does not match: ' + apiUrls['public']);
            const sapiGet = exchange.safeDict (exchange.safeDict (exchange.api, 'sapi', {}), 'get', {});
            assert (('lending/union/account' in sapiGet), 'SAPI should contain the endpoint lending/union/account, ' + jsonStringify (sapiGet));
        } else if (exchange.id === 'binanceus') {
            assert (exchange.hostname === 'binance.us', 'binance.us hostname does not match ' + exchange.hostname);
            const apiUrlsUs = exchange.safeDict (exchange.urls, 'api', {});
            assert (apiUrlsUs['public'] === 'https://api.binance.us/api/v3', 'https://api.binance.us/api/v3 does not match: ' + apiUrlsUs['public']);
        }
    }

    async testReturnResponseHeaders (exchange: Exchange) {
        if (exchange.id !== 'binance') {
            return false;
        }
        exchange.returnResponseHeaders = true;
        const ticker = await exchange.fetchTicker ('BTC/USDT');
        const headers = exchange.safeDict (ticker['info'], 'responseHeaders', {});
        assert (Object.keys (headers).length > 0, 'Response headers should not be empty');
        assert (Object.values (headers).length > 0, 'Response headers values should not be empty');
        exchange.returnResponseHeaders = false;
        return true;
    }

    async startTest (exchange: any, symbolArgv: any) {
        if (exchange.alias === true) {
            return true;
        }
        this.checkConstructor (exchange);
        if (this.sandbox || (getExchangeProp (exchange, 'sandbox') === true)) {
            exchange.setSandboxMode (true);
        }
        this.testHasProps (exchange);
        try {
            const result = await this.loadExchange (exchange);
            if (result) {
                await this.testExchange (exchange, symbolArgv);
            }
            if (!isSync ()) {
                await close (exchange);
            }
        } catch (e) {
            if (!isSync ()) {
                await close (exchange);
            }
            throw e;
        }
        return true;
    }

    testHasProps (exchange: Exchange) {
        const requiredMethod = this.wsTests ? 'watchOrderBook' : 'fetchOrderBook';
        const skips = this.getSkips (exchange, requiredMethod);
        if ((!exchange.safeBool (exchange.has, requiredMethod, false)) && typeof skips !== 'string') {
            dump ('[TEST_FAILURE] Method "' + requiredMethod + '" is not set in "has", please check the "has" property of exchange');
            exitScript (1);
        }
    }

    assertStaticError (cond: boolean, message: string, calculatedOutput: any, storedOutput: any, key: Str = undefined) {
        if (cond) {
            return;
        }
        const errorMessage = (key !== undefined ? '[' + key + ']' : message) + ' computed: ' + jsonStringify (storedOutput) + ' stored: ' + jsonStringify (calculatedOutput);
        assert (cond, errorMessage);
    }

    loadMarketsFromFile (id: string) {
        return ioFileRead (getRootDir () + './ts/src/test/static/markets/' + id + '.json');
    }

    loadEventsFromFile (id: string) {
        const filename = getRootDir () + './ts/src/test/static/events/' + id + '.json';
        return ioFileExists (filename) ? ioFileRead (filename) : undefined;
    }

    loadCurrenciesFromFile (id: string) {
        return ioFileRead (getRootDir () + './ts/src/test/static/currencies/' + id + '.json');
    }

    loadStaticData (folder: string, targetExchange: Str = undefined) {
        const result: Dict = {};
        if (targetExchange !== undefined && targetExchange !== '') {
            const filePath = folder + targetExchange + '.json';
            if (!ioFileExists (filePath)) {
                dump ('[WARN] tests not found: ' + filePath);
                return undefined;
            }
            result[targetExchange] = ioFileRead (filePath);
            return result;
        }
        const files = ioDirRead (folder);
        for (let i = 0; i < files.length; i++) {
            const file: string = files[i];
            if (file === 'prediction') {
                continue;
            }
            result[file.replace ('.json', '')] = ioFileRead (folder + file);
        }
        return result;
    }

    removeHostnamefromUrl (url: string) {
        if (url === undefined) {
            return undefined;
        }
        const urlParts = url.split ('/');
        let res = '';
        for (let i = 3; i < urlParts.length; i++) {
            const current = urlParts[i];
            if (current.indexOf ('?') > -1) {
                res += '/' + current.split ('?')[0];
                break;
            }
            res += '/' + current;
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
            const keyValue = parts[i].split ('=');
            const keysLength = keyValue.length;
            if (keysLength !== 2) {
                continue;
            }
            let value = keyValue[1];
            if ((value !== undefined) && (value.startsWith ('[') || value.startsWith ('{'))) {
                value = jsonParse (value);
            }
            result[keyValue[0]] = value;
        }
        return result;
    }

    isEmptyOutputValue (exchange: Exchange, value: any) {
        if ((value === undefined) || isNullValue (value) || (value === false) || (value === '')) {
            return true;
        }
        if (exchange.isDictionary (value) || Array.isArray (value) || (typeof value === 'string') || (typeof value === 'boolean')) {
            return false;
        }
        const numericValue = exchange.parseNumber (exchange.numberToString (value));
        return (numericValue !== undefined) && (numericValue <= 0) && (numericValue >= 0);
    }

    isVacantValue (exchange: Exchange, value: any) {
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
        }
        if (this.isEmptyOutputValue (exchange, newOutput) && this.isEmptyOutputValue (exchange, storedOutput)) {
            return true;
        }
        const isStructPort = (this.lang === 'C#') || (this.lang === 'GO');
        if (isStructPort && this.isVacantValue (exchange, newOutput) && this.isVacantValue (exchange, storedOutput)) {
            return true;
        }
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
            if (isStructPort) {
                storedKeysLength = this.countSignificantKeys (exchange, storedOutputDict, newOutputKeys);
                newKeysLength = this.countSignificantKeys (exchange, newOutputDict, storedOutputKeys);
            }
            this.assertStaticError (storedKeysLength === newKeysLength, 'output length mismatch', storedOutput, newOutput);
            for (let i = 0; i < storedOutputKeys.length; i++) {
                const key = storedOutputKeys[i];
                if (!(exchange.inArray (key, newOutputKeys))) {
                    if (isStructPort && this.isVacantValue (exchange, exchange.safeValue (storedOutput, key))) {
                        continue;
                    }
                    this.assertStaticError (false, 'output key missing: ' + key, storedOutput, newOutput);
                }
                if (exchange.inArray (key, skipKeys)) {
                    continue;
                }
                this.assertNewAndStoredOutputInner (exchange, skipKeys, exchange.safeValue (newOutput, key), exchange.safeValue (storedOutput, key), strictTypeCheck, key);
            }
        } else if ((storedOutput !== undefined) && (newOutput !== undefined) && Array.isArray (storedOutput) && Array.isArray (newOutput)) {
            const storedArrayLength = storedOutput.length;
            const newArrayLength = newOutput.length;
            this.assertStaticError (storedArrayLength === newArrayLength, 'output length mismatch', storedOutput, newOutput);
            for (let i = 0; i < storedOutput.length; i++) {
                this.assertNewAndStoredOutputInner (exchange, skipKeys, newOutput[i], storedOutput[i], strictTypeCheck);
            }
        } else {
            const sanitizedNewOutput = isNullValue (newOutput) ? undefined : newOutput;
            const sanitizedStoredOutput = isNullValue (storedOutput) ? undefined : storedOutput;
            const newOutputString = (sanitizedNewOutput !== undefined) ? sanitizedNewOutput.toString () : 'undefined';
            const storedOutputString = (sanitizedStoredOutput !== undefined) ? sanitizedStoredOutput.toString () : 'undefined';
            const messageError = 'output value mismatch:' + newOutputString + ' != ' + storedOutputString;
            if (strictTypeCheck && (this.lang !== 'C#')) {
                this.assertStaticError (sanitizedNewOutput === sanitizedStoredOutput, messageError, storedOutput, newOutput, assertingKey);
            } else {
                const isComputedBool = (typeof sanitizedNewOutput === 'boolean');
                const isStoredBool = (typeof sanitizedStoredOutput === 'boolean');
                const isComputedString = (typeof sanitizedNewOutput === 'string');
                const isStoredString = (typeof sanitizedStoredOutput === 'string');
                const isComputedUndefined = (sanitizedNewOutput === undefined);
                const isStoredUndefined = (sanitizedStoredOutput === undefined);
                const shouldBeSame = (isComputedBool === isStoredBool) && (isComputedString === isStoredString) && (isComputedUndefined === isStoredUndefined);
                if (!shouldBeSame && ((this.lang === 'PY') || isStructPort) && !isComputedBool && !isStoredBool && !isComputedUndefined && !isStoredUndefined) {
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
                if (isComputedBool || isStoredBool || isComputedString || isStoredString || isComputedUndefined || isStoredUndefined) {
                    if (isStructPort) {
                        let isNumber = false;
                        try {
                            exchange.parseToNumeric (sanitizedNewOutput);
                            isNumber = true;
                        } catch (e) {
                            isNumber = false;
                        }
                        if (isNumber) {
                            this.assertStaticError (exchange.parseToNumeric (sanitizedNewOutput) === exchange.parseToNumeric (sanitizedStoredOutput), messageError, storedOutput, newOutput, assertingKey);
                            return true;
                        }
                    }
                    this.assertStaticError (convertAscii (newOutputString) === convertAscii (storedOutputString), messageError, storedOutput, newOutput, assertingKey);
                    return true;
                } else if (this.lang === 'C#') {
                    const stringifiedNewOutput = exchange.numberToString (sanitizedNewOutput) as string;
                    const stringifiedStoredOutput = exchange.numberToString (sanitizedStoredOutput) as string;
                    this.assertStaticError (stringifiedNewOutput.toString () === stringifiedStoredOutput.toString (), messageError, storedOutput, newOutput, assertingKey);
                } else {
                    this.assertStaticError (exchange.parseToNumeric (newOutputString) === exchange.parseToNumeric (storedOutputString), messageError, storedOutput, newOutput, assertingKey);
                }
            }
        }
        return true;
    }

    assertNewAndStoredOutput (exchange: Exchange, skipKeys: string[], newOutput: any, storedOutput: any, strictTypeCheck = true, assertingKey: Str = undefined) {
        let res = true;
        try {
            res = this.assertNewAndStoredOutputInner (exchange, skipKeys, newOutput, storedOutput, strictTypeCheck, assertingKey);
        } catch (e) {
            if (this.info) {
                dump ('[TEST_FAILURE_DETAIL]' + this.varToString (newOutput) + '(calculated) != ' + this.varToString (storedOutput) + '(stored)');
            }
            throw e;
        }
        return res;
    }

    varToString (obj: any = undefined) {
        if (obj === undefined) {
            return 'undefined';
        }
        if (isNullValue (obj)) {
            return 'null';
        }
        return jsonStringify (obj);
    }

    assertStaticRequestOutput (exchange: any, type: Str, skipKeys: string[], storedUrl: string, requestUrl: string, storedOutput: any, newOutput: Str, storedOutputStr: Str) {
        if (storedUrl !== requestUrl) {
            const firstPath = this.removeHostnamefromUrl (storedUrl);
            const secondPath = this.removeHostnamefromUrl (requestUrl);
            this.assertStaticError (firstPath === secondPath, 'url mismatch', firstPath, secondPath);
        }
        if ((storedOutput === undefined) && (newOutput === undefined) && (storedUrl !== undefined) && (requestUrl !== undefined)) {
            const storedUrlQuery = exchange.safeString (storedUrl.split ('?'), 1);
            const newUrlQuery = exchange.safeString (requestUrl.split ('?'), 1);
            if ((storedUrlQuery === undefined) && (newUrlQuery === undefined)) {
                return true;
            }
            this.assertNewAndStoredOutput (exchange, skipKeys, this.urlencodedToDict (newUrlQuery), this.urlencodedToDict (storedUrlQuery));
            return true;
        }
        let newOutputVal: any = (newOutput !== undefined) ? newOutput : undefined;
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
        if (!exchange.isDictionary (entry) || (exchange.safeString (entry, 'marginMode') !== 'isolated')) {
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
            entryMargin = ((unrealizedPnl !== undefined) && (collateral !== initialMargin)) ? (collateral - unrealizedPnl) : collateral;
        } else if (initialMargin !== undefined) {
            entryMargin = initialMargin;
        }
        if ((entryMargin !== undefined) && (entryPrice !== undefined) && (liquidationPrice !== undefined) && (contracts !== undefined) && (contractSize !== undefined) && (maintenanceMargin !== undefined) && (entryMargin > 0) && (entryPrice > 0) && (liquidationPrice > 0) && (contracts > 0) && (contractSize > 0) && (maintenanceMargin > 0)) {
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
            const calculatedMm = entryMargin - (priceDiff * contracts * contractSize);
            this.assertStaticError (calculatedMm > 0, 'isolated position remaining collateral at liquidationPrice should be greater than 0', maintenanceMargin, calculatedMm);
            const mmDiff = (calculatedMm > maintenanceMargin) ? (calculatedMm - maintenanceMargin) : (maintenanceMargin - calculatedMm);
            this.assertStaticError (mmDiff <= entryMargin * 0.05, 'isolated position maintenanceMargin does not match remaining collateral at liquidationPrice', maintenanceMargin, calculatedMm);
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
        if (input === undefined) {
            return undefined;
        }
        const newInput: List = [];
        for (let i = 0; i < input.length; i++) {
            const current = input[i];
            const sanitized = isNullValue (current) ? undefined : current;
            newInput.push (sanitized);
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
                throw e;
            }
            output = exchange.last_request_body;
            requestUrl = exchange.last_request_url;
        }
        try {
            this.assertStaticRequestOutput (exchange, type, skipKeys, exchange.safeString (data, 'url') as string, requestUrl as string, exchange.safeValue (data, 'output'), output, exchange.safeString (data, 'output'));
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
        } catch (e) {
            this.requestTestsFailed = true;
            dump ('[TEST_FAILURE]' + '[' + this.lang + '][STATIC_REQUEST][' + exchange.id + '][' + method + '][' + data['description'] + ']' + exceptionMessage (e));
        }
        return true;
    }

    async testResponseStatically (exchange: any, method: string, skipKeys: string[], data: Dict) {
        const expectedResult = exchange.safeValue (data, 'parsedResponse');
        const responsesByUrl = exchange.safeDict (data, 'httpResponseByUrl');
        const mockedExchange = (responsesByUrl !== undefined) ? setFetchResponseByUrl (exchange, responsesByUrl) : setFetchResponse (exchange, data['httpResponse']);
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
        } catch (e) {
            this.responseTestsFailed = true;
            dump ('[TEST_FAILURE]' + '[' + this.lang + '][STATIC_RESPONSE][' + exchange.id + '][' + method + '][' + data['description'] + ']' + exceptionMessage (e));
        }
        setFetchResponse (exchange, undefined);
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
        for (let i = 0; i < messages.length; i++) {
            let waited = 0;
            while (!wsClientHasPendingFutures (exchange, url) && (waited < 5000)) {
                await exchange.sleep (50);
                waited = waited + 50;
            }
            const frameId = exchange.safeString (messages[i], 'id');
            let waitedSent = 0;
            while ((frameId !== undefined) && !this.wsRequestWasSent (exchange, url, frameId) && (waitedSent < 5000)) {
                await exchange.sleep (50);
                waitedSent = waitedSent + 50;
            }
            let frame = messages[i];
            const binaryFrame = exchange.safeString (frame, 'binary');
            if (binaryFrame !== undefined) {
                frame = exchange.base16ToBinary (binaryFrame);
            }
            injectWsMessage (exchange, url, frame);
            let settled = 0;
            while (wsClientHasPendingFutures (exchange, url) && (settled < 500)) {
                await exchange.sleep (20);
                settled = settled + 20;
            }
        }
        await exchange.sleep (50);
        if (sequential) {
            let waitedDone = 0;
            while (!isWsTestCompleted (exchange, url) && (waitedDone < 30000)) {
                rejectPendingWsFutures (exchange, url);
                await exchange.sleep (50);
                waitedDone = waitedDone + 50;
            }
        }
        rejectPendingWsFutures (exchange, url);
        return true;
    }

    async watchAndAssertSequence (exchange: any, url: string, method: string, input: any, skipKeys: string[], expectedResults: List) {
        try {
            for (let i = 0; i < expectedResults.length; i++) {
                const result = await callExchangeMethodDynamically (exchange, method, input);
                this.assertStaticResponseOutput (exchange, skipKeys, jsonParse (jsonStringify (result)), expectedResults[i]);
            }
        } catch (e) {
            markWsTestCompleted (exchange, url);
            throw e;
        }
        markWsTestCompleted (exchange, url);
        return true;
    }

    assertWsSentMessages (exchange: any, url: string, data: Dict) {
        const expectedSent = exchange.safeList (data, 'sentMessages');
        if (expectedSent === undefined) {
            return;
        }
        const sentSkipKeys = exchange.safeList (data, 'sentSkipKeys', []);
        const sentMessages = getWsSentMessages (exchange, url);
        const sentLength = sentMessages.length;
        const expectedLength = expectedSent.length;
        assert (sentLength === expectedLength, 'sent ws messages count mismatch: sent ' + sentLength.toString () + ', expected ' + expectedLength.toString () + ' ' + jsonStringify (sentMessages));
        for (let i = 0; i < expectedLength; i++) {
            this.assertStaticResponseOutput (exchange, sentSkipKeys, jsonParse (jsonStringify (sentMessages[i])), expectedSent[i]);
        }
    }

    async testWsStatically (exchange: any, method: string, skipKeys: string[], data: Dict) {
        const url = exchange.safeString (data, 'url');
        setupWsMockTransport (exchange, url);
        const httpResponse = exchange.safeValue (data, 'httpResponse');
        if (httpResponse !== undefined) {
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
                const promises = [
                    this.injectWsMessages (exchange, url, messages, true),
                    this.watchAndAssertSequence (exchange, url, method, input, skipKeys, expectedResults),
                ];
                await Promise.all (promises);
                this.assertWsSentMessages (exchange, url, data);
            } else {
                const promises = [
                    callExchangeMethodDynamically (exchange, method, input),
                    this.injectWsMessages (exchange, url, messages),
                ];
                const results = await Promise.all (promises);
                this.assertStaticResponseOutput (exchange, skipKeys, jsonParse (jsonStringify (results[0])), data['parsedResponse']);
                this.assertWsSentMessages (exchange, url, data);
            }
        } catch (e) {
            this.staticWsTestsFailed = true;
            dump ('[TEST_FAILURE]' + '[' + this.lang + '][STATIC_WS][' + exchange.id + '][' + method + '][' + data['description'] + ']' + exceptionMessage (e));
        }
        setFetchResponse (exchange, undefined);
        return true;
    }

    applyExchangeCredentials (exchange: Exchange, exchangeData: object) {
        const apiKey = exchange.safeString (exchangeData, 'apiKey');
        if (!exchange.isEmptyString (apiKey)) {
            exchange.apiKey = (apiKey as string).toString ();
        }
        const secret = exchange.safeString (exchangeData, 'secret');
        if (!exchange.isEmptyString (secret)) {
            exchange.secret = (secret as string).toString ();
        }
        const privateKey = exchange.safeString (exchangeData, 'privateKey');
        if (!exchange.isEmptyString (privateKey)) {
            exchange.privateKey = (privateKey as string).toString ();
        }
        const walletAddress = exchange.safeString (exchangeData, 'walletAddress');
        if (!exchange.isEmptyString (walletAddress)) {
            exchange.walletAddress = (walletAddress as string).toString ();
        }
        const token = exchange.safeString (exchangeData, 'token');
        if (!exchange.isEmptyString (token)) {
            exchange.token = (token as string).toString ();
        }
    }

    isStaticCaseDisabled (exchange: Exchange, entry: Dict, checkLangAsString: boolean): boolean {
        if (exchange.safeBool (entry, 'disabled', false) || (exchange.safeString (entry, 'disabled', '') !== '')) {
            return true;
        }
        const langKeys: Dict = { 'C#': 'disabledCS', 'GO': 'disabledGO', 'java': 'disabledJava', 'PHP': 'disabledPHP', 'RUST': 'disabledRS' };
        const langKey = exchange.safeString (langKeys, this.lang);
        if (langKey !== undefined) {
            if (checkLangAsString) {
                return exchange.safeString (entry, langKey) !== undefined;
            }
            return exchange.safeBool (entry, langKey, false) === true;
        }
        return false;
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
                if ((testName !== undefined) && (testName !== result['description'])) {
                    continue;
                }
                exchange = this.initOfflineExchange (exchangeName, true);
                if (this.isStaticCaseDisabled (exchange, result, true)) {
                    continue;
                }
                exchange.extendExchangeOptions (globalOptions);
                exchange.extendExchangeOptions (exchange.safeValue (result, 'options', {}));
                this.applyExchangeCredentials (exchange, result);
                const wsSkipKeys = this.effectiveSkipKeys (exchange, exchangeData, result);
                await this.testWsStatically (exchange, method, wsSkipKeys, result);
                if (!isSync ()) {
                    await close (exchange);
                }
            }
        }
        return true;
    }

    initOfflineExchange (exchangeName: string, isWs: boolean = false) {
        const predictionEvents: Dict[] | undefined = this.predictionTests ? this.loadEventsFromFile (exchangeName) : undefined;
        let markets = undefined;
        let currencies: Currencies | undefined = undefined;
        if (predictionEvents === undefined) {
            markets = this.loadMarketsFromFile (exchangeName);
            currencies = this.loadCurrenciesFromFile (exchangeName);
        }
        let wasmExecPath: Str = undefined;
        let libraryPath: Str = undefined;
        if (exchangeName === 'lighter') {
            const basePath = getRootDir () + 'ts/src/test/static/binaries/';
            if (this.lang === 'JS') {
                wasmExecPath = basePath + 'wasm_exec.js';
                libraryPath = basePath + 'lighter-signer.wasm';
            } else if (isWindows ()) {
                libraryPath = basePath + 'lighter-signer-windows-amd64.dll';
            } else if (isLinux ()) {
                libraryPath = basePath + (isAmd64 () ? 'lighter-signer-linux-amd64.so' : 'lighter-signer-linux-arm64.so');
            } else {
                libraryPath = basePath + (isAmd64 () ? 'lighter-signer-darwin-x86.dylib' : 'lighter-signer-darwin-arm64.dylib');
            }
        }
        const options = {
            'markets': markets, 'currencies': currencies, 'enableRateLimit': false, 'rateLimit': 1,
            'httpProxy': 'http://fake:8080', 'httpsProxy': 'http://fake:8080',
            'apiKey': 'key', 'secret': 'secretsecret', 'password': 'password', 'walletAddress': 'wallet',
            'privateKey': '0xff3bdd43534543d421f05aec535965b5050ad6ac15345435345435453495e771',
            'uid': 'uid', 'token': 'token', 'login': 'login', 'accountId': '12345',
            'accounts': [ { 'id': 'myAccount', 'code': 'USDT' }, { 'id': 'myAccount', 'code': 'USDC' } ],
            'options': {
                'enableUnifiedAccount': true, 'enableUnifiedMargin': false, 'accessToken': 'token',
                'expires': 999999999999999, 'leverageBrackets': {}, 'libraryPath': libraryPath, 'wasmExecPath': wasmExecPath,
            },
        };
        if (exchangeName === 'grvt') {
            options['apiKey'] = '';
            options['secret'] = '';
        }
        if (exchangeName === 'backpack') {
            options['secret'] = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
        }
        const exchange = initExchange (exchangeName, options, isWs);
        if (currencies !== undefined) {
            exchange.currencies = currencies;
        }
        if (predictionEvents !== undefined) {
            const eventMarkets: Dict[] = [];
            for (let i = 0; i < predictionEvents.length; i++) {
                const evMarkets = exchange.safeList (predictionEvents[i], 'markets', []);
                for (let j = 0; j < evMarkets.length; j++) {
                    const evMarket = evMarkets[j];
                    assert (exchange.safeString (evMarket, 'market') !== undefined, exchangeName + ' static events fixture: market row missing the unified market handle');
                    assert (exchange.safeString (evMarket, 'symbol') === undefined, exchangeName + ' static events fixture: market row must not carry the deprecated symbol key');
                    eventMarkets.push (evMarket);
                }
            }
            if (eventMarkets.length > 0) {
                exchange.setMarkets (eventMarkets);
            }
        }
        return exchange;
    }

    async testExchangeRequestStatically (exchangeName: string, exchangeData: object, testName: Str = undefined) {
        const exchange = this.initOfflineExchange (exchangeName);
        const globalOptions = exchange.safeDict (exchangeData, 'options', {});
        this.applyExchangeCredentials (exchange, exchangeData);
        const accounts = exchange.safeList (exchangeData, 'accounts');
        if (accounts !== undefined && accounts !== null) {
            exchange.accounts = exchange.safeList (exchangeData, 'accounts') as List;
        }
        exchange.extendExchangeOptions (globalOptions);
        const methods = exchange.safeDict (exchangeData, 'methods', {});
        const methodsNames = Object.keys (methods);
        for (let i = 0; i < methodsNames.length; i++) {
            const method = methodsNames[i];
            const results = exchange.safeList (methods, method, []);
            for (let j = 0; j < results.length; j++) {
                const result = exchange.safeDict (results, j, {});
                const oldExchangeOptions = exchange.options;
                exchange.extendExchangeOptions (exchange.deepExtend (oldExchangeOptions, exchange.safeValue (result, 'options', {})));
                if (((testName !== undefined) && (testName !== exchange.safeValue (result, 'description'))) || this.isStaticCaseDisabled (exchange, result, false)) {
                    continue;
                }
                const outputType = exchange.safeString (exchangeData, 'outputType');
                const skipKeys = this.effectiveSkipKeys (exchange, exchangeData, result);
                await this.testRequestStatically (exchange, method, result, outputType, skipKeys);
                exchange.options = exchange.convertToSafeDictionary (exchange.deepExtend (oldExchangeOptions, {}));
            }
        }
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testExchangeResponseStatically (exchangeName: string, exchangeData: object, testName: Str = undefined) {
        const exchange = this.initOfflineExchange (exchangeName);
        this.applyExchangeCredentials (exchange, exchangeData);
        const methods = exchange.safeDict (exchangeData, 'methods', {});
        exchange.extendExchangeOptions (exchange.safeValue (exchangeData, 'options', {}));
        const methodsNames = Object.keys (methods);
        for (let i = 0; i < methodsNames.length; i++) {
            const method = methodsNames[i];
            const results = exchange.safeList (methods, method, []);
            for (let j = 0; j < results.length; j++) {
                const result = exchange.safeDict (results, j, {});
                const oldExchangeOptions = exchange.options;
                exchange.extendExchangeOptions (exchange.deepExtend (oldExchangeOptions, exchange.safeValue (result, 'options', {})));
                if (((testName !== undefined) && (testName !== exchange.safeValue (result, 'description'))) || this.isStaticCaseDisabled (exchange, result, false)) {
                    continue;
                }
                const skipKeys = this.effectiveSkipKeys (exchange, exchangeData, result);
                await this.testResponseStatically (exchange, method, skipKeys, result);
                exchange.extendExchangeOptions (exchange.deepExtend (oldExchangeOptions, {}));
            }
        }
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    getNumberOfTestsFromExchange (exchange: any, exchangeData: Dict, testName: Str = undefined) {
        if (testName !== undefined) {
            return 1;
        }
        let sum = 0;
        const methods = exchange.safeDict (exchangeData, 'methods', {});
        const methodsNames = Object.keys (methods);
        for (let i = 0; i < methodsNames.length; i++) {
            const results = exchange.safeList (methods, methodsNames[i], []);
            const resultsLength = results.length;
            sum = exchange.sum (sum, resultsLength);
        }
        return sum;
    }

    checkIfExchangeIsDisabled (exchangeName: string, exchangeData: object) {
        const exchange = initExchange ('Exchange', {});
        if (exchange.safeBool (exchangeData, 'asyncOnly', false) && isSync ()) {
            dump ('[TEST_WARNING] Exchange ' + exchangeName + ' is async-only, skipped by the sync test harness');
            return true;
        }
        const langFlags: Dict = { 'PY': 'disabledPy', 'PHP': 'disabledPHP', 'C#': 'disabledCS', 'GO': 'disabledGO', 'RUST': 'disabledRS', 'java': 'disabledJava' };
        const langLabels: Dict = { 'PY': 'python', 'PHP': 'php', 'C#': 'c#', 'GO': 'go', 'RUST': 'rust', 'java': 'java' };
        const flag = exchange.safeString (langFlags, this.lang);
        if ((flag !== undefined) && exchange.safeBool (exchangeData, flag, false)) {
            dump ('[TEST_WARNING] Exchange ' + exchangeName + ' is disabled in ' + exchange.safeString (langLabels, this.lang));
            return true;
        }
        return false;
    }

    async runStaticRequestTests (targetExchange: Str = undefined, testName: Str = undefined) {
        await this.runStaticTests ('request', targetExchange, testName);
        return true;
    }

    async runStaticTests (type: string, targetExchange: Str = undefined, testName: Str = undefined) {
        let folder = getRootDir () + './ts/src/test/static/' + type + '/';
        if (this.predictionTests) {
            folder = folder + 'prediction/';
        }
        const staticData = this.loadStaticData (folder, targetExchange);
        if (staticData === undefined) {
            return true;
        }
        const exchanges = Object.keys (staticData);
        const exchange = initExchange ('Exchange', {});
        const promises: List = [];
        let sum = 0;
        if (targetExchange !== undefined && targetExchange !== '') {
            dump ('[INFO:MAIN] Exchange to test: ' + targetExchange);
        }
        if (testName !== undefined && testName !== '') {
            dump ('[INFO:MAIN] Testing only: ' + testName);
        }
        for (let i = 0; i < exchanges.length; i++) {
            const exchangeName = exchanges[i];
            const exchangeData = staticData[exchangeName];
            if (this.checkIfExchangeIsDisabled (exchangeName, exchangeData)) {
                continue;
            }
            sum = exchange.sum (sum, this.getNumberOfTestsFromExchange (exchange, exchangeData, testName));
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
            dump ('[TEST_FAILURE]' + '[' + this.lang + '][STATIC_REQUEST]' + exceptionMessage (e));
        }
        if (this.requestTestsFailed || this.responseTestsFailed || this.staticWsTestsFailed) {
            exitScript (1);
        } else {
            const prefix = (isSync ()) ? '[SYNC]' : '';
            dump ('[INFO]' + '[' + this.lang + ']' + prefix + '[TEST_SUCCESS] ' + sum.toString () + ' static ' + type + ' tests passed.');
        }
        return true;
    }

    async runStaticResponseTests (exchangeName = undefined, test = undefined) {
        await this.runStaticTests ('response', exchangeName, test);
        return true;
    }

    async runStaticWsTests (exchangeName = undefined, test = undefined) {
        if (isSync ()) {
            return true;
        }
        await this.runStaticTests ('ws', exchangeName, test);
        return true;
    }

    async captureOfflineRequest (exchange: Exchange, methodName: string, args: List, mode: string) {
        let result: any = {};
        try {
            if (!isSync ()) {
                await callExchangeMethodDynamically (exchange, methodName, args);
            } else {
                callExchangeMethodDynamicallySync (exchange, methodName, args);
            }
        } catch (e) {
            if (mode === 'json') {
                result = jsonParse (exchange.last_request_body);
            } else if (mode === 'urlencoded') {
                result = this.urlencodedToDict (exchange.last_request_body);
            } else if (mode === 'headers') {
                result = (exchange.last_request_headers !== undefined && exchange.last_request_headers !== null) ? exchange.last_request_headers : {};
            } else if (mode === 'query') {
                const url = exchange.last_request_url as string;
                const urlParts = url.split ('?');
                assert (urlParts.length > 1, 'last_request_url has no query string: ' + url);
                result = this.urlencodedToDict (exchange.safeString (urlParts, 1));
            }
        }
        return result;
    }

    assertBrokerField (exchange: Exchange, container: any, key: string, expected: string, isPrefix: boolean, label: string) {
        const actual = exchange.safeString (container, key);
        assert (actual !== undefined, label + ' - missing ' + key);
        if (isPrefix) {
            assert (actual.startsWith (expected), label + ' - ' + key + ': ' + actual + ' does not start with ' + expected);
        } else {
            assert (actual === expected, label + ' - ' + key + ': ' + actual + ' != ' + expected);
        }
    }

    async testBrokerIdCase (exchangeName: string, skipLang: string, spec: Dict) {
        if ((skipLang !== '') && (this.lang === skipLang)) {
            return false;
        }
        const exchange = this.initOfflineExchange (exchangeName);
        this.applyExchangeCredentials (exchange, spec);
        const optOverrides = exchange.safeDict (spec, 'options');
        if (optOverrides !== undefined) {
            exchange.extendExchangeOptions (optOverrides);
        }
        if (exchange.safeBool (spec, 'loadMarkets', false)) {
            await exchange.loadMarkets ();
        }
        const optKey = exchange.safeString (spec, 'optKey');
        if (optKey !== undefined) {
            const optVal = exchange.safeString (spec, 'optVal');
            assert (exchange.safeString (exchange.options, optKey) === optVal, exchangeName + ' - ' + optKey + ': ' + optVal + ' not in options');
        }
        const checks = exchange.safeList (spec, 'checks', []);
        for (let i = 0; i < checks.length; i++) {
            const check = exchange.safeDict (checks, i, {});
            const method = exchange.safeString (check, 'm', 'createOrder') as string;
            const args = exchange.safeList (check, 'a', []);
            const mode = exchange.safeString (check, 'mode', 'json') as string;
            let container: any = await this.captureOfflineRequest (exchange, method, args, mode);
            const pathKeys = exchange.safeList (check, 'p', []);
            for (let j = 0; j < pathKeys.length; j++) {
                container = exchange.safeDict (container, pathKeys[j], {});
            }
            const fields = exchange.safeList (check, 'f', []);
            for (let j = 0; j < fields.length; j++) {
                const field = exchange.safeDict (fields, j, {});
                this.assertBrokerField (exchange, container, exchange.safeString (field, 'k') as string, exchange.safeString (field, 'v') as string, exchange.safeBool (field, 'pre', false) === true, exchangeName);
            }
        }
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async runBrokerIdTests () {
        const stdOrder = [ 'BTC/USDT', 'limit', 'buy', 1, 20000 ];
        const promises = [
            this.testBinance (),
            this.testKucoin (),
            this.testKucoinfutures (),
            this.testExtended (),
            this.testCoinbaseinternational (),
            this.testFoxbit (),
            this.testParadex (),
            this.testBrokerIdCase ('bit2me', '', { 'loadMarkets': true, 'optKey': 'brokerId', 'optVal': 'CCXT', 'checks': [ { 'a': [ 'BTC/USDC', 'limit', 'buy', 0.0001, 36000 ], 'f': [ { 'k': 'clientOrderId', 'v': 'CCXT-', 'pre': true } ] }, { 'a': [ 'BTC/USDC', 'limit', 'buy', 0.0001, 36000, { 'clientOrderId': 'my-order' } ], 'f': [ { 'k': 'clientOrderId', 'v': 'my-order' } ] } ] }),
            this.testBrokerIdCase ('okx', '', { 'checks': [ { 'a': stdOrder, 'f': [ { 'k': 'clOrdId', 'v': '6b9ad766b55dBCDE', 'pre': true }, { 'k': 'tag', 'v': '6b9ad766b55dBCDE' } ] }, { 'a': [ 'BTC/USDT:USDT', 'limit', 'buy', 1, 20000 ], 'f': [ { 'k': 'clOrdId', 'v': '6b9ad766b55dBCDE', 'pre': true }, { 'k': 'tag', 'v': '6b9ad766b55dBCDE' } ] } ] }),
            this.testBrokerIdCase ('cryptocom', '', { 'loadMarkets': true, 'checks': [ { 'a': stdOrder, 'p': [ 'params' ], 'f': [ { 'k': 'broker_id', 'v': 'CCXT' } ] } ] }),
            this.testBrokerIdCase ('bybit', '', { 'optKey': 'brokerId', 'optVal': 'CCXT', 'checks': [ { 'a': stdOrder, 'mode': 'headers', 'f': [ { 'k': 'Referer', 'v': 'CCXT' } ] } ] }),
            this.testBrokerIdCase ('bithumb', '', { 'checks': [ { 'a': [ 'BTC/KRW', 'limit', 'buy', 1, 20000 ], 'mode': 'headers', 'f': [ { 'k': 'OPEN-API-PARTNER', 'v': 'CCXT' } ] }, { 'a': [ 'BTC/KRW', 'limit', 'buy', 1, 20000, { 'generation': 1 } ], 'mode': 'headers', 'f': [ { 'k': 'OPEN-API-PARTNER', 'v': 'CCXT' } ] }, { 'm': 'fetchTicker', 'a': [ 'BTC/KRW' ], 'mode': 'headers', 'f': [ { 'k': 'OPEN-API-PARTNER', 'v': 'CCXT' } ] } ] }),
            this.testBrokerIdCase ('bitget', '', { 'optKey': 'broker', 'optVal': 'p4sve', 'checks': [ { 'a': stdOrder, 'mode': 'headers', 'f': [ { 'k': 'X-CHANNEL-API-CODE', 'v': 'p4sve' } ] } ] }),
            this.testBrokerIdCase ('mexc', '', { 'optKey': 'broker', 'optVal': 'CCXT', 'loadMarkets': true, 'checks': [ { 'a': stdOrder, 'mode': 'headers', 'f': [ { 'k': 'source', 'v': 'CCXT' } ] } ] }),
            this.testBrokerIdCase ('htx', '', { 'checks': [ { 'a': stdOrder, 'f': [ { 'k': 'client-order-id', 'v': 'AA03022abc', 'pre': true } ] }, { 'a': [ 'BTC/USDT:USDT', 'limit', 'buy', 1, 20000 ], 'f': [ { 'k': 'channel_code', 'v': 'AA03022abc', 'pre': true } ] }, { 'a': [ 'BTC/USD:BTC', 'limit', 'buy', 1, 20000 ], 'f': [ { 'k': 'channel_code', 'v': 'AA03022abc', 'pre': true } ] } ] }),
            this.testBrokerIdCase ('woo', '', { 'checks': [ { 'a': stdOrder, 'f': [ { 'k': 'broker_id', 'v': 'bc830de7-50f3-460b-9ee0-f430f83f9dad', 'pre': true } ] }, { 'a': [ 'BTC/USDT:USDT', 'limit', 'buy', 1, 20000, { 'stopPrice': 30000 } ], 'f': [ { 'k': 'brokerId', 'v': 'bc830de7-50f3-460b-9ee0-f430f83f9dad', 'pre': true } ] } ] }),
            this.testBrokerIdCase ('bingx', '', { 'optKey': 'broker', 'optVal': 'CCXT', 'checks': [ { 'a': stdOrder, 'mode': 'headers', 'f': [ { 'k': 'X-SOURCE-KEY', 'v': 'CCXT' } ] } ] }),
            this.testBrokerIdCase ('phemex', '', { 'checks': [ { 'a': stdOrder, 'f': [ { 'k': 'clOrdID', 'v': 'CCXT123456', 'pre': true } ] } ] }),
            this.testBrokerIdCase ('blofin', '', { 'checks': [ { 'a': [ 'LTC/USDT:USDT', 'market', 'buy', 1 ], 'f': [ { 'k': 'brokerId', 'v': 'ec6dd3a7dd982d0b', 'pre': true } ] } ] }),
            this.testBrokerIdCase ('hyperliquid', '', { 'options': { 'approvedBuilderFee': true }, 'checks': [ { 'a': [ 'SOL/USDC:USDC', 'limit', 'buy', 1, 100 ], 'p': [ 'action', 'builder' ], 'f': [ { 'k': 'b', 'v': '0x6530512a6c89c7cfcebc3ba7fcd9ada5f30827a6' } ] } ] }),
            this.testBrokerIdCase ('coinbase', '', { 'optKey': 'brokerId', 'optVal': 'ccxt', 'checks': [ { 'a': [ 'BTC/USDC', 'limit', 'buy', 1, 20000 ], 'f': [ { 'k': 'client_order_id', 'v': 'ccxt', 'pre': true } ] } ] }),
            this.testBrokerIdCase ('woofipro', 'java', { 'secret': 'secretsecretsecretsecretsecretsecretsecrets', 'loadMarkets': true, 'checks': [ { 'a': [ 'BTC/USDC:USDC', 'limit', 'buy', 1, 20000 ], 'f': [ { 'k': 'order_tag', 'v': 'CCXT' } ] } ] }),
            this.testBrokerIdCase ('xt', '', { 'checks': [ { 'a': stdOrder, 'f': [ { 'k': 'media', 'v': 'CCXT' } ] }, { 'a': [ 'BTC/USDT:USDT', 'limit', 'buy', 1, 20000 ], 'f': [ { 'k': 'clientMedia', 'v': 'CCXT' } ] } ] }),
            this.testBrokerIdCase ('hashkey', '', { 'checks': [ { 'a': stdOrder, 'mode': 'headers', 'f': [ { 'k': 'INPUT-SOURCE', 'v': '10000700011' } ] } ] }),
            this.testBrokerIdCase ('cryptomus', '', { 'checks': [ { 'a': [ 'BTC/USDT', 'limit', 'sell', 1, 20000 ], 'f': [ { 'k': 'tag', 'v': 'ccxt' } ] } ] }),
            this.testBrokerIdCase ('derive', 'java', { 'optKey': 'id', 'optVal': '0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749', 'walletAddress': '0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749', 'privateKey': '0x7b77bb7b20e92bbb85f2a22b330b896959229a5790e35f2f290922de3fb22ad5', 'checks': [ { 'a': [ 'LBTC/USDC', 'limit', 'sell', 0.01, 3000, { 'subaccount_id': 1234, 'max_fee': 10, 'deriveWalletAddress': '0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749' } ], 'f': [ { 'k': 'referral_code', 'v': '0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749' } ] } ] }),
            this.testBrokerIdCase ('modetrade', 'java', { 'secret': 'secretsecretsecretsecretsecretsecretsecrets', 'loadMarkets': true, 'checks': [ { 'a': [ 'BTC/USDC:USDC', 'limit', 'buy', 1, 20000 ], 'f': [ { 'k': 'order_tag', 'v': 'CCXTMODE' } ] } ] }),
            this.testBrokerIdCase ('backpack', '', { 'apiKey': 'Jcj3vxDMAIrx0G5YYfydzS/le/owoQ+VSS164zC1RXo=', 'secret': 'sRkC124Iazob0QYvaFj9dm63MXEVY48lDNt+/GVDVAU=', 'checks': [ { 'a': [ 'ETH/USDC', 'limit', 'buy', 1, 5000 ], 'mode': 'headers', 'f': [ { 'k': 'X-Broker-Id', 'v': '1400' } ] } ] }),
            this.testBrokerIdCase ('toobit', '', { 'checks': [ { 'a': stdOrder, 'mode': 'headers', 'f': [ { 'k': 'X-BB-API-PLATFORM', 'v': '177321641268789' } ] } ] }),
            this.testBrokerIdCase ('weex', '', { 'optKey': 'partner', 'optVal': 'b-WEEX111125', 'checks': [ { 'a': stdOrder, 'f': [ { 'k': 'newClientOrderId', 'v': 'b-WEEX111125', 'pre': true } ] }, { 'a': [ 'BTC/USDT:USDT', 'limit', 'buy', 1, 20000 ], 'f': [ { 'k': 'newClientOrderId', 'v': 'b-WEEX111125', 'pre': true } ] } ] }),
        ];
        await Promise.all (promises);
        dump ('[INFO]' + '[' + this.lang + '][TEST_SUCCESS] brokerId tests passed.');
        exitScript (0);
        return true;
    }

    async testBinance () {
        const exchange = this.initOfflineExchange ('binance');
        const spotId = 'x-TKT5PX2F';
        const swapId = 'x-cvBPrNm9';
        const inverseSwapId = 'x-xcKtGhcu';
        const unifiedCases: Dict[] = [
            { 'a': [ 'BTC/USDT', 'limit', 'buy', 1, 20000 ], 'k': 'newClientOrderId', 'id': spotId },
            { 'a': [ 'BTC/USDT:USDT', 'limit', 'buy', 1, 20000 ], 'k': 'newClientOrderId', 'id': swapId },
            { 'a': [ 'BTC/USD:BTC', 'limit', 'buy', 1, 20000 ], 'k': 'newClientOrderId', 'id': inverseSwapId },
            { 'o': { 'defaultType': 'swap' }, 'a': [ 'BTC/USDT', 'limit', 'buy', 1, 20000 ], 'k': 'newClientOrderId', 'id': swapId },
            { 'o': { 'defaultSubType': 'linear' }, 'a': [ 'BTC/USDT', 'limit', 'buy', 1, 20000 ], 'k': 'newClientOrderId', 'id': swapId },
            { 'o': { 'defaultSubType': 'inverse' }, 'a': [ 'BTC/USD', 'limit', 'buy', 1, 20000 ], 'k': 'newClientOrderId', 'id': inverseSwapId },
            { 'o': { 'defaultType': 'spot', 'defaultSubType': 'linear' }, 'a': [ 'BTC/USDT:USDT', 'limit', 'buy', 0.002, 102000, { 'triggerPrice': 101000 } ], 'k': 'clientAlgoId', 'id': swapId },
            { 'a': [ 'BTC/USD:BTC', 'limit', 'buy', 1, 20000, { 'triggerPrice': 21000 } ], 'k': 'clientAlgoId', 'id': inverseSwapId },
            { 'a': [ 'ETH/USDT:USDT-261225', 'limit', 'buy', 1, 2000 ], 'k': 'newClientOrderId', 'id': swapId },
            { 'a': [ 'ETH/USD:ETH-261225', 'limit', 'buy', 1, 2000 ], 'k': 'newClientOrderId', 'id': inverseSwapId },
            { 'a': [ 'ETH/USDT:USDT-231229-800-C', 'limit', 'buy', 1, 100 ], 'k': 'clientOrderId', 'id': inverseSwapId },
        ];
        for (let i = 0; i < unifiedCases.length; i++) {
            const entry = unifiedCases[i];
            const opts = exchange.safeDict (entry, 'o');
            if (opts !== undefined) {
                exchange.extendExchangeOptions (opts);
            }
            const req = await this.captureOfflineRequest (exchange, 'createOrder', exchange.safeList (entry, 'a', []), 'urlencoded');
            this.assertBrokerField (exchange, req, exchange.safeString (entry, 'k') as string, exchange.safeString (entry, 'id') as string, true, 'binance');
        }
        let createOrdersRequest: Dict = {};
        try {
            await exchange.createOrders ([ { 'symbol': 'BTC/USDT:USDT', 'type': 'limit', 'side': 'sell', 'amount': 1, 'price': 100000 }, { 'symbol': 'BTC/USDT:USDT', 'type': 'market', 'side': 'buy', 'amount': 1 } ]);
        } catch (e) {
            createOrdersRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        const batchOrders = exchange.safeList (createOrdersRequest, 'batchOrders', []);
        for (let i = 0; i < batchOrders.length; i++) {
            this.assertBrokerField (exchange, exchange.safeDict (batchOrders, i, {}), 'newClientOrderId', swapId, true, 'binance createOrders');
        }
        let linearConditionalBatchNotSupported = false;
        try {
            await exchange.createOrders ([ { 'symbol': 'BTC/USDT:USDT', 'type': 'limit', 'side': 'buy', 'amount': 1, 'price': 20000, 'params': { 'triggerPrice': 21000 } } ]);
        } catch (e) {
            linearConditionalBatchNotSupported = (e instanceof NotSupported);
        }
        assert (linearConditionalBatchNotSupported, 'binance createOrders - linear conditional order must throw NotSupported');
        let inverseConditionalBatchRequest: Dict = {};
        let inverseConditionalBatchNotSupported = false;
        try {
            await exchange.createOrders ([ { 'symbol': 'BTC/USD:BTC', 'type': 'limit', 'side': 'buy', 'amount': 1, 'price': 20000, 'params': { 'triggerPrice': 21000 } } ]);
        } catch (e) {
            inverseConditionalBatchNotSupported = (e instanceof NotSupported);
            inverseConditionalBatchRequest = this.urlencodedToDict (exchange.last_request_body);
        }
        assert (!inverseConditionalBatchNotSupported, 'binance createOrders - inverse conditional order must not throw NotSupported');
        this.assertBrokerField (exchange, exchange.safeDict (exchange.safeList (inverseConditionalBatchRequest, 'batchOrders', []), 0, {}), 'newClientOrderId', inverseSwapId, true, 'binance createOrders inverse conditional');
        if (!isSync ()) {
            const ethPerp: Dict = { 'symbol': 'ETHUSD_PERP', 'side': 'SELL', 'type': 'LIMIT', 'quantity': '1', 'price': '4100', 'timeInForce': 'GTC' };
            const ethUsdt: Dict = { 'symbol': 'ETHUSDT', 'side': 'SELL', 'type': 'LIMIT', 'quantity': '1', 'price': '4100', 'timeInForce': 'GTC' };
            const btcMargin: Dict = { 'symbol': 'BTCUSDT', 'side': 'BUY', 'type': 'LIMIT', 'quantity': '0.001', 'price': '20000', 'timeInForce': 'GTC' };
            const btcOco: Dict = { 'symbol': 'BTCUSDT', 'side': 'SELL', 'quantity': '0.001', 'price': '110000', 'stopPrice': '95000' };
            const btcOto: Dict = { 'symbol': 'BTCUSDT', 'workingType': 'LIMIT', 'workingSide': 'BUY', 'workingPrice': '100000', 'workingQuantity': '0.001', 'pendingType': 'MARKET', 'pendingSide': 'SELL', 'pendingQuantity': '0.001' };
            const btcOtoco: Dict = { 'symbol': 'BTCUSDT', 'workingType': 'LIMIT', 'workingSide': 'BUY', 'workingPrice': '100000', 'workingQuantity': '0.001', 'pendingSide': 'SELL', 'pendingQuantity': '0.001', 'pendingAboveType': 'LIMIT_MAKER', 'pendingAbovePrice': '110000', 'pendingBelowType': 'STOP_LOSS', 'pendingBelowStopPrice': '95000' };
            const ethOpt: Dict = { 'symbol': 'ETH-231229-800-C', 'side': 'BUY', 'type': 'LIMIT', 'quantity': '1', 'price': '100' };
            const implicitCases: Dict[] = [
                { 'm': 'dapiPrivatePostOrder', 'p': ethPerp, 'k': [ 'newClientOrderId' ], 'id': inverseSwapId },
                { 'm': 'dapiPrivatePostBatchOrders', 'p': { 'batchOrders': [ ethPerp ] }, 'k': [ 'newClientOrderId' ], 'id': inverseSwapId, 'b': true },
                { 'm': 'fapiPrivatePostAlgoOrder', 'p': { 'symbol': 'ETHUSDT', 'side': 'SELL', 'type': 'STOP', 'algoType': 'CONDITIONAL', 'quantity': '1', 'price': '4100', 'triggerPrice': '4200', 'timeInForce': 'GTC' }, 'k': [ 'clientAlgoId' ], 'id': swapId },
                { 'm': 'papiPostUmOrder', 'p': ethUsdt, 'k': [ 'newClientOrderId' ], 'id': swapId },
                { 'm': 'papiPostCmOrder', 'p': ethPerp, 'k': [ 'newClientOrderId' ], 'id': inverseSwapId },
                { 'm': 'papiPostMarginOrder', 'p': btcMargin, 'k': [ 'newClientOrderId' ], 'id': spotId },
                { 'm': 'sapiPostMarginOrder', 'p': btcMargin, 'k': [ 'newClientOrderId' ], 'id': spotId },
                { 'm': 'papiPostUmAlgoOrder', 'p': { 'symbol': 'ETHUSDT', 'side': 'SELL', 'algoType': 'CONDITIONAL', 'type': 'STOP', 'quantity': '1', 'price': '4100', 'triggerPrice': '4200', 'timeInForce': 'GTC' }, 'k': [ 'clientAlgoId' ], 'id': swapId },
                { 'm': 'papiPostCmConditionalOrder', 'p': { 'symbol': 'ETHUSD_PERP', 'side': 'SELL', 'strategyType': 'STOP', 'quantity': '1', 'price': '4100', 'stopPrice': '4200', 'timeInForce': 'GTC' }, 'k': [ 'newClientStrategyId' ], 'id': inverseSwapId },
                { 'm': 'papiPostUmConditionalOrder', 'p': { 'symbol': 'ETHUSDT', 'side': 'SELL', 'strategyType': 'STOP', 'quantity': '1', 'price': '4100', 'stopPrice': '4200', 'timeInForce': 'GTC' }, 'k': [ 'newClientStrategyId' ], 'id': swapId },
                { 'm': 'eapiPrivatePostOrder', 'p': ethOpt, 'k': [ 'clientOrderId' ], 'id': inverseSwapId },
                { 'm': 'eapiPrivatePostBatchOrders', 'p': { 'batchOrders': [ ethOpt ] }, 'k': [ 'clientOrderId' ], 'id': inverseSwapId, 'b': true },
                { 'm': 'sapiPostEquityOrderPlace', 'p': { 'symbol': 'AAPLUSDC', 'side': 'BUY', 'orderType': 'LIMIT', 'quantity': '1', 'price': '100', 'timeInForce': 'GTC' }, 'k': [ 'clientOrderId' ], 'id': spotId },
                { 'm': 'privatePostOrderListOco', 'p': { 'symbol': 'BTCUSDT', 'side': 'SELL', 'quantity': '0.001', 'abovePrice': '110000', 'aboveType': 'LIMIT_MAKER', 'belowType': 'STOP_LOSS', 'belowStopPrice': '95000' }, 'k': [ 'listClientOrderId', 'aboveClientOrderId', 'belowClientOrderId' ], 'id': spotId },
                { 'm': 'privatePostOrderListOtoco', 'p': btcOtoco, 'k': [ 'workingClientOrderId', 'pendingAboveClientOrderId', 'pendingBelowClientOrderId' ], 'id': spotId },
                { 'm': 'sapiPostMarginOrderOco', 'p': btcOco, 'k': [ 'limitClientOrderId', 'stopClientOrderId' ], 'id': spotId },
                { 'm': 'papiPostMarginOrderOco', 'p': btcOco, 'k': [ 'listClientOrderId', 'limitClientOrderId', 'stopClientOrderId' ], 'id': spotId },
                { 'm': 'privatePostOrderOco', 'p': btcOco, 'k': [ 'listClientOrderId', 'limitClientOrderId', 'stopClientOrderId' ], 'id': spotId },
                { 'm': 'privatePostOrderListOto', 'p': btcOto, 'k': [ 'listClientOrderId', 'workingClientOrderId', 'pendingClientOrderId' ], 'id': spotId },
                { 'm': 'privatePostOrderListOpo', 'p': btcOto, 'k': [ 'listClientOrderId', 'workingClientOrderId', 'pendingClientOrderId' ], 'id': spotId },
                { 'm': 'privatePostOrderListOpoco', 'p': btcOtoco, 'k': [ 'listClientOrderId', 'workingClientOrderId', 'pendingAboveClientOrderId', 'pendingBelowClientOrderId' ], 'id': spotId },
                { 'm': 'privatePostOrderCancelReplace', 'p': { 'symbol': 'BTCUSDT', 'side': 'BUY', 'type': 'LIMIT', 'quantity': '0.001', 'price': '20000', 'timeInForce': 'GTC', 'cancelReplaceMode': 'STOP_ON_FAILURE', 'cancelOrderId': '12345' }, 'k': [ 'newClientOrderId' ], 'id': spotId },
            ];
            for (let i = 0; i < implicitCases.length; i++) {
                const entry = implicitCases[i];
                const methodName = exchange.safeString (entry, 'm') as string;
                const params = exchange.extend (exchange.safeDict (entry, 'p', {}), {});
                let req: any = await this.captureOfflineRequest (exchange, methodName, [ params ], 'urlencoded');
                if (exchange.safeBool (entry, 'b', false)) {
                    req = exchange.safeDict (exchange.safeList (req, 'batchOrders', []), 0, {});
                }
                const expectedId = exchange.safeString (entry, 'id') as string;
                const keys = exchange.safeList (entry, 'k', []);
                for (let j = 0; j < keys.length; j++) {
                    this.assertBrokerField (exchange, req, keys[j], expectedId, true, 'binance ' + methodName);
                }
            }
        }
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testExtended () {
        if (this.lang === 'RUST') {
            return false;
        }
        const exchange = this.initOfflineExchange ('extended');
        exchange.privateKey = '0x12345';
        exchange.options['account'] = { 'l2Key': '0x2c8d6a606f3b2752584aadc186f7034db784dd59ed60ff1dc50695257fc61cf', 'l2Vault': '123456' };
        const builderId = '257624';
        const builderFeeRate = '0.0001';
        assert (exchange.options['builderFee'] === true, 'extended - builderFee is not enabled in options');
        assert (exchange.options['builderId'] === builderId, 'extended - builderId not in options');
        assert (exchange.options['builderFeeRate'] === builderFeeRate, 'extended - builderFeeRate not in options');
        const req1 = await this.captureOfflineRequest (exchange, 'createOrder', [ 'BTC/USDC:USDC', 'limit', 'buy', 1, 20000 ], 'json');
        this.assertBrokerField (exchange, req1, 'builderId', builderId, false, 'extended');
        this.assertBrokerField (exchange, req1, 'builderFee', builderFeeRate, false, 'extended');
        this.assertBrokerField (exchange, req1, 'fee', '0.0005', false, 'extended');
        const req2 = await this.captureOfflineRequest (exchange, 'createOrder', [ 'BTC/USDC:USDC', 'limit', 'buy', 1, 20000, { 'builderFeeRate': '0.0002' } ], 'json');
        this.assertBrokerField (exchange, req2, 'builderFee', '0.0002', false, 'extended');
        this.assertBrokerField (exchange, req2, 'builderId', builderId, false, 'extended');
        assert (!('builderFeeRate' in req2), 'extended - builderFeeRate param leaked into the request');
        exchange.setSandboxMode (true);
        const req3 = await this.captureOfflineRequest (exchange, 'createOrder', [ 'BTC/USDC:USDC', 'limit', 'buy', 1, 20000 ], 'json');
        assert (!('builderId' in req3), 'extended - sandbox attached builderId from options');
        const req4 = await this.captureOfflineRequest (exchange, 'createOrder', [ 'BTC/USDC:USDC', 'limit', 'buy', 1, 20000, { 'builderId': '999', 'builderFeeRate': '0.0003' } ], 'json');
        this.assertBrokerField (exchange, req4, 'builderId', '999', false, 'extended sandbox');
        this.assertBrokerField (exchange, req4, 'builderFee', '0.0003', false, 'extended sandbox');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testKucoin () {
        const exchange = this.initOfflineExchange ('kucoin');
        exchange.options['uta'] = false;
        const partner = exchange.safeDict (exchange.options, 'partner', {});
        const partnerSpot = exchange.safeDict (partner, 'spot', {});
        const partnerFuture = exchange.safeDict (partner, 'future', {});
        assert (partnerSpot['id'] === 'ccxt' && partnerSpot['key'] === '9e58cc35-5b5e-4133-92ec-166e3f077cb8', 'kucoin - spot partner not in options');
        assert (partnerFuture['id'] === 'ccxtfutures' && partnerFuture['key'] === '1b327198-f30c-4f14-a0ac-918871282f15', 'kucoin - future partner not in options');
        const cases = [
            [ 'BTC/USDT', false, 'ccxt' ], [ 'BTC/USDT', true, 'ccxt' ],
            [ 'BTC/USDT:USDT', false, 'ccxtfutures' ], [ 'BTC/USDT:USDT', true, 'ccxtfutures' ],
        ];
        for (let i = 0; i < cases.length; i++) {
            const args: List = cases[i][1] ? [ cases[i][0], 'limit', 'buy', 1, 20000, { 'uta': true } ] : [ cases[i][0], 'limit', 'buy', 1, 20000 ];
            const reqHeaders = await this.captureOfflineRequest (exchange, 'createOrder', args, 'headers');
            this.assertBrokerField (exchange, reqHeaders, 'KC-API-PARTNER', cases[i][2] as string, false, 'kucoin');
        }
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testKucoinfutures () {
        const exchange = this.initOfflineExchange ('kucoinfutures');
        const partnerFuture = exchange.safeDict (exchange.safeDict (exchange.options, 'partner', {}), 'future', {});
        assert (partnerFuture['id'] === 'ccxtfutures' && partnerFuture['key'] === '1b327198-f30c-4f14-a0ac-918871282f15', 'kucoinfutures - partner not in options');
        const utaFlags = [ false, true ];
        for (let i = 0; i < utaFlags.length; i++) {
            exchange.options['uta'] = utaFlags[i];
            const reqHeaders = await this.captureOfflineRequest (exchange, 'createOrder', [ 'BTC/USDT:USDT', 'limit', 'buy', 1, 20000 ], 'headers');
            this.assertBrokerField (exchange, reqHeaders, 'KC-API-PARTNER', 'ccxtfutures', false, 'kucoinfutures');
        }
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testCoinbaseinternational () {
        const exchange = this.initOfflineExchange ('coinbaseinternational');
        exchange.secret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        exchange.token = 'token';
        exchange.options['v2TokenExpires'] = exchange.milliseconds () + 100000;
        exchange.options['portfolio'] = 'random';
        assert (exchange.options['brokerId'] === 'ccxt', 'id not in options');
        const query = await this.captureOfflineRequest (exchange, 'createOrder', [ 'BTC/USDC:USDC', 'limit', 'buy', 1, 20000 ], 'query');
        this.assertBrokerField (exchange, query, 'label', 'ccxt-', true, 'coinbaseinternational');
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
        exchange.options['systemConfig'] = { 'starknet_gateway_url': 'https://potc-testnet-sepolia.starknet.io', 'starknet_fullnode_rpc_url': 'https://pathfinder.api.testnet.paradex.trade/rpc/v0_7', 'starknet_chain_id': 'PRIVATE_SN_POTC_SEPOLIA', 'block_explorer_url': 'https://voyager.testnet.paradex.trade/', 'paraclear_address': '0x286003f7c7bfc3f94e8f0af48b48302e7aee2fb13c23b141479ba00832ef2c6', 'paraclear_decimals': 8, 'paraclear_account_proxy_hash': '0x3530cc4759d78042f1b543bf797f5f3d647cde0388c33734cf91b7f7b9314a9', 'paraclear_account_hash': '0x41cb0280ebadaa75f996d8d92c6f265f6d040bb3ba442e5f86a554f1765244e', 'oracle_address': '0x2c6a867917ef858d6b193a0ff9e62b46d0dc760366920d631715d58baeaca1f', 'bridged_tokens': [ { 'name': 'TEST USDC', 'symbol': 'USDC', 'decimals': 6, 'l1_token_address': '0x29A873159D5e14AcBd63913D4A7E2df04570c666', 'l1_bridge_address': '0x8586e05adc0C35aa11609023d4Ae6075Cb813b4C', 'l2_token_address': '0x6f373b346561036d98ea10fb3e60d2f459c872b1933b50b21fe6ef4fda3b75e', 'l2_bridge_address': '0x46e9237f5408b5f899e72125dd69bd55485a287aaf24663d3ebe00d237fc7ef' } ], 'l1_core_contract_address': '0x582CC5d9b509391232cd544cDF9da036e55833Af', 'l1_operator_address': '0x11bACdFbBcd3Febe5e8CEAa75E0Ef6444d9B45FB', 'l1_chain_id': '11155111', 'liquidation_fee': '0.2' };
        assert (exchange.options['broker'] === 'CCXT', 'paradex - id not in options');
        await exchange.loadMarkets ();
        const reqHeaders = await this.captureOfflineRequest (exchange, 'createOrder', [ 'BTC/USD:USDC', 'limit', 'buy', 1, 20000 ], 'headers');
        this.assertBrokerField (exchange, reqHeaders, 'PARADEX-PARTNER', 'CCXT', false, 'paradex');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }

    async testFoxbit () {
        const exchange = this.initOfflineExchange ('foxbit');
        const reqHeaders = await this.captureOfflineRequest (exchange, 'createOrder', [ 'BTC/BRL', 'limit', 'buy', 1, 20000 ], 'headers');
        this.assertBrokerField (exchange, reqHeaders, 'X-FB-CLIENT', 'ccxt', false, 'foxbit');
        this.assertBrokerField (exchange, reqHeaders, 'X-FB-CLIENT-VERSION', exchange.getCcxtVersion (), false, 'foxbit');
        if (!isSync ()) {
            await close (exchange);
        }
        return true;
    }
}

export default testMainClass;
