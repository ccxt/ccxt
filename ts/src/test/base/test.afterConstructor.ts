import assert from 'assert';
import ccxt from '../../../ccxt.js';
import type { Dict } from '../../base/types.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function helperTestInitThrottler () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange', 'rateLimit': 10.8 });
    const tokenBucket = testSharedMethods.exchangeProp (exchange, 'tokenBucket'); // trick for uncamelcase transpilation
    const rateLimit = testSharedMethods.exchangeProp (exchange, 'rateLimit');
    assert (tokenBucket !== undefined && rateLimit === 10.8 && tokenBucket['delay'] === 0.001 && tokenBucket['refillRate'] === 1 / rateLimit);
    assert (exchange.inArray (tokenBucket['capacity'], [ 1, 1.0 ]));
    const cost = exchange.parseToNumeric (exchange.safeString2 (tokenBucket, 'cost', 'defaultCost'));
    assert (exchange.inArray (cost, [ 1, 1.0 ]));
    assert (!('maxCapacity' in tokenBucket) || exchange.inArray (tokenBucket['maxCapacity'], [ 1000, 1000.0 ]));
}

function helperTestSandboxState (exchange: any, expectEnabled = true) {
    assert (exchange.urls !== undefined);
    assert ('test' in exchange.urls);
    const isSandboxModeEnabled = testSharedMethods.exchangeProp (exchange, 'isSandboxModeEnabled');
    if (expectEnabled) {
        assert (isSandboxModeEnabled === true);
        assert (exchange.safeString (exchange.safeValue (exchange.urls, 'api'), 'public') === 'https://testnet.org');
        assert (exchange.safeString (exchange.safeValue (exchange.urls, 'apiBackup'), 'public') === 'https://example.com');
    } else {
        assert (isSandboxModeEnabled !== true);
        assert (exchange.safeString (exchange.safeValue (exchange.urls, 'api'), 'public') === 'https://example.com');
        assert (exchange.safeString (exchange.safeValue (exchange.urls, 'test'), 'public') === 'https://testnet.org');
    }
}

function helperTestSandboxToggle (target: Dict, expectInitially: boolean) {
    const ex = new ccxt.Exchange (target);
    helperTestSandboxState (ex, expectInitially);
    ex.setSandboxMode (!expectInitially);
    helperTestSandboxState (ex, !expectInitially);
}

function helperTestInitSandbox () {
    const urls = { 'api': { 'public': 'https://example.com' }, 'test': { 'public': 'https://testnet.org' } };
    // props: sandbox=false, sandbox=true, testnet=true
    const propOpts = { 'id': 'sampleexchange', 'sandbox': false, 'testnet': false, 'urls': urls };
    helperTestSandboxToggle (propOpts, false);
    propOpts['sandbox'] = true;
    helperTestSandboxToggle (propOpts, true);
    propOpts['sandbox'] = false;
    propOpts['testnet'] = true;
    helperTestSandboxToggle (propOpts, true);
    // options.sandbox: false, true, plus userConfig override
    const optOpts = { 'id': 'sampleexchange', 'options': { 'sandbox': false }, 'urls': urls };
    helperTestSandboxToggle (optOpts, false);
    optOpts['options']['sandbox'] = true;
    helperTestSandboxToggle (optOpts, true);
    optOpts['options']['sandbox'] = false;
    // @ts-expect-error
    optOpts['sandbox'] = true;
    helperTestSandboxToggle (optOpts, true);
}

function helperTestInitMarket () {
    const sampleMarket = { 'id': 'BtcUsd', 'symbol': 'BTC/USD', 'base': 'BTC', 'quote': 'USD', 'baseId': 'Btc', 'quoteId': 'Usd', 'type': 'spot', 'spot': true };
    const exchange2 = new ccxt.Exchange ({ 'id': 'sampleexchange', 'markets': { 'BTC/USD': sampleMarket } });
    assert ((exchange2.markets !== undefined) && (exchange2.markets['BTC/USD'] !== undefined));
}

function helperTestProperties () {
    const exchange = new ccxt.Exchange ({});
    const keys = [ 'chrome', 'chrome39', 'chrome100' ];
    assert (testSharedMethods.exchangeProp (exchange, 'userAgents') !== undefined);
    for (let i = 0; i < keys.length; i++) {
        assert (testSharedMethods.exchangeProp (exchange, 'userAgents')[keys[i]] !== undefined);
    }
    assert (exchange.options !== undefined);
    // credentials (Go declares plain strings, so unset is '')
    assert ((testSharedMethods.exchangeProp (exchange, 'apiKey') === undefined) || (testSharedMethods.exchangeProp (exchange, 'apiKey') === ''), 'apiKey should be empty string');
    assert (((exchange.secret === undefined) || (exchange.secret === '')) && ((exchange.uid === undefined) || (exchange.uid === '')) && ((exchange.login === undefined) || (exchange.login === '')));
    assert (((exchange.password === undefined) || (exchange.password === '')) && ((exchange.twofa === undefined) || (exchange.twofa === '')) && ((exchange.token === undefined) || (exchange.token === '')));
    assert ((testSharedMethods.exchangeProp (exchange, 'privateKey') === undefined) || (testSharedMethods.exchangeProp (exchange, 'privateKey') === ''), 'privateKey should be empty string');
    assert ((testSharedMethods.exchangeProp (exchange, 'walletAddress') === undefined) || (testSharedMethods.exchangeProp (exchange, 'walletAddress') === ''), 'walletAddress should be empty string');
    const requiredCredentials = { 'apiKey': true, 'secret': true, 'uid': false, 'accountId': false, 'login': false, 'password': false, 'twofa': false, 'privateKey': false, 'walletAddress': false, 'token': false };
    testSharedMethods.assertDeepEqual (exchange, {}, 'requiredCredentials', testSharedMethods.exchangeProp (exchange, 'requiredCredentials'), requiredCredentials);
    // proxies
    assert (exchange.proxy === undefined && testSharedMethods.exchangeProp (exchange, 'proxyUrl') === undefined && exchange.proxy_url === undefined);
    assert (testSharedMethods.exchangeProp (exchange, 'proxyUrlCallback') === undefined && exchange.proxy_url_callback === undefined);
    assert (testSharedMethods.exchangeProp (exchange, 'httpProxy') === undefined && exchange.http_proxy === undefined && testSharedMethods.exchangeProp (exchange, 'httpProxyCallback') === undefined && exchange.http_proxy_callback === undefined);
    assert (testSharedMethods.exchangeProp (exchange, 'httpsProxy') === undefined && exchange.https_proxy === undefined && testSharedMethods.exchangeProp (exchange, 'httpsProxyCallback') === undefined && exchange.https_proxy_callback === undefined);
    assert (testSharedMethods.exchangeProp (exchange, 'socksProxy') === undefined && exchange.socks_proxy === undefined && testSharedMethods.exchangeProp (exchange, 'socksProxyCallback') === undefined && exchange.socks_proxy_callback === undefined);
    assert (testSharedMethods.exchangeProp (exchange, 'wsProxy') === undefined && exchange.ws_proxy === undefined && testSharedMethods.exchangeProp (exchange, 'wssProxy') === undefined && exchange.wss_proxy === undefined);
    assert (testSharedMethods.exchangeProp (exchange, 'wsSocksProxy') === undefined && exchange.ws_socks_proxy === undefined);
    // request-response
    assert (testSharedMethods.exchangeProp (exchange, 'lastRestRequestTimestamp') === 0 && testSharedMethods.exchangeProp (exchange, 'returnResponseHeaders') === false);
    assert (exchange.last_http_response === undefined && exchange.last_response_headers === undefined && exchange.last_request_headers === undefined && exchange.last_request_body === undefined && exchange.last_request_url === undefined);
    // common props
    // @SKIP_START_GO
    assert (exchange.id === 'Exch' + 'ange' && exchange.has !== undefined && exchange.api === undefined && exchange.features === undefined);
    assert (testSharedMethods.exchangeProp (exchange, 'minFundingAddressLength') >= 1 && testSharedMethods.exchangeProp (exchange, 'isSandboxModeEnabled') === false && testSharedMethods.exchangeProp (exchange, 'enableRateLimit') === true);
    assert (testSharedMethods.exchangeProp (exchange, 'rateLimiterAlgorithm') === 'leakyBucket' && testSharedMethods.exchangeProp (exchange, 'rateLimit') === 2000);
    assert (!exchange.certified && !exchange.pro && !exchange.alias);
    const httpExceptionKeys = [ '400', '401', '403', '404', '405', '407', '408', '409', '410', '418', '422', '429', '451', '500', '501', '502', '503', '504', '511', '520', '521', '522', '525', '526', '530' ];
    assert ((Object.keys (testSharedMethods.exchangeProp (exchange, 'httpExceptions'))).length === httpExceptionKeys.length, 'httpExceptions should have ' + (httpExceptionKeys.length).toString () + ' keys');
    testSharedMethods.assertDeepEqual (exchange, {}, 'limits', exchange.limits, { 'leverage': { 'min': undefined, 'max': undefined }, 'amount': { 'min': undefined, 'max': undefined }, 'price': { 'min': undefined, 'max': undefined }, 'cost': { 'min': undefined, 'max': undefined } });
    assert (testSharedMethods.exchangeProp (exchange, 'rollingWindowSize') === 60000 && exchange.countries === undefined);
    testSharedMethods.assertDeepEqual (exchange, {}, 'urls', exchange.urls, { 'logo': undefined, 'api': undefined, 'test': undefined, 'www': undefined, 'doc': undefined, 'api_management': undefined, 'fees': undefined, 'referral': undefined });
    assert (exchange.precision === undefined && exchange.hostname === undefined);
    assert (testSharedMethods.exchangeProp (exchange, 'precisionMode') === undefined || testSharedMethods.exchangeProp (exchange, 'precisionMode') === 4);
    assert (testSharedMethods.exchangeProp (exchange, 'paddingMode') === undefined || testSharedMethods.exchangeProp (exchange, 'paddingMode') === 5);
    testSharedMethods.assertDeepEqual (exchange, {}, 'headers', exchange.headers, {});
    assert (testSharedMethods.exchangeProp (exchange, 'substituteCommonCurrencyCodes') === true && testSharedMethods.exchangeProp (exchange, 'reduceFees') === true);
    testSharedMethods.assertDeepEqual (exchange, {}, 'fees', exchange.fees, { 'trading': { 'tierBased': undefined, 'percentage': undefined, 'taker': undefined, 'maker': undefined }, 'funding': { 'tierBased': undefined, 'percentage': undefined, 'withdraw': {}, 'deposit': {} } });
    testSharedMethods.assertDeepEqual (exchange, {}, 'status', exchange.status, { 'status': 'ok', 'updated': undefined, 'eta': undefined, 'url': undefined, 'info': undefined });
    assert (exchange.timeout === 10000 && !exchange.verbose && testSharedMethods.exchangeProp (exchange, 'reloadingMarkets') !== true && testSharedMethods.exchangeProp (exchange, 'marketsLoading') === undefined);
    assert (exchange.version === undefined && exchange.name === undefined && exchange.exceptions === undefined && exchange.timeframes === undefined);
    // instance dynamic cache
    testSharedMethods.assertDeepEqual (exchange, {}, 'balance', exchange.balance, exchange.createSafeDictionary (true));
    testSharedMethods.assertDeepEqual (exchange, {}, 'bidsasks', exchange.bidsasks, exchange.createSafeDictionary (true));
    testSharedMethods.assertDeepEqual (exchange, {}, 'orderbooks', exchange.orderbooks, exchange.createSafeDictionary (true));
    testSharedMethods.assertDeepEqual (exchange, {}, 'tickers', exchange.tickers, exchange.createSafeDictionary (true));
    assert (exchange.liquidations === undefined && testSharedMethods.exchangeProp (exchange, 'myLiquidations') === undefined && exchange.orders === undefined);
    testSharedMethods.assertDeepEqual (exchange, {}, 'trades', exchange.trades, exchange.createSafeDictionary (true));
    testSharedMethods.assertDeepEqual (exchange, {}, 'transactions', exchange.transactions, exchange.createSafeDictionary ());
    testSharedMethods.assertDeepEqual (exchange, {}, 'ohlcvs', exchange.ohlcvs, exchange.createSafeDictionary (true));
    assert (testSharedMethods.exchangeProp (exchange, 'myTrades') === undefined && exchange.positions === undefined);
    // common market/currency/account props
    assert (exchange.markets === undefined && exchange.markets_by_id === undefined && exchange.ids === undefined);
    assert (exchange.symbols.length === 0, 'symbols should be an empty array');
    testSharedMethods.assertDeepEqual (exchange, {}, 'currencies', exchange.currencies, {});
    assert (testSharedMethods.exchangeProp (exchange, 'baseCurrencies') === undefined && testSharedMethods.exchangeProp (exchange, 'quoteCurrencies') === undefined);
    assert (exchange.currencies_by_id === undefined && exchange.codes === undefined && exchange.accounts === undefined && testSharedMethods.exchangeProp (exchange, 'accountsById') === undefined);
    // @SKIP_END_GO
    testSharedMethods.assertDeepEqual (exchange, {}, 'commonCurrencies', testSharedMethods.exchangeProp (exchange, 'commonCurrencies'), { 'XBT': 'BTC', 'BCHSV': 'BSV' });
    const fetchHistoryCache = exchange.getFetchCache ();
    assert (fetchHistoryCache.length === 0, 'fetchHistoryCache should be an empty array');
}

function testAfterConstructor () {
    helperTestInitThrottler ();
    helperTestInitSandbox ();
    helperTestInitMarket ();
    helperTestProperties ();
}

export default testAfterConstructor;
