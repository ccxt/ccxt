import assert from 'assert';
import { Exchange } from "../../../ccxt.js";
import testSharedMethods from './base/test.sharedMethods.js';

async function testProxies (exchange: Exchange, skippedProperties: object) {
    await testProxyUrl (exchange, skippedProperties);
    await testHttpProxy (exchange, skippedProperties);
    await testProxyForExceptions (exchange, skippedProperties);
    return true;
}

async function testProxyUrl (exchange: Exchange, skippedProperties: object) {
    const method = 'proxyUrl';
    const proxyServerIp = '5.75.153.75';
    const [ proxyUrl, httpProxy, httpsProxy, socksProxy ] = testSharedMethods.removeProxyOptions (exchange, skippedProperties);
    exchange.proxyUrl = 'http://' + proxyServerIp + ':8090/proxy_url.php?caller=https://ccxt.com&url=';
    const response = await exchange.fetch ('https%3A%2F%2Fapi.ipify.org');
    assert (response === proxyServerIp, exchange.id + ' ' + method + ' test failed. Returned response is ' + response + ' while it should be "' + proxyServerIp + '"');
    testSharedMethods.setProxyOptions (exchange, skippedProperties, proxyUrl, httpProxy, httpsProxy, socksProxy);
    return true;
}

async function testHttpProxy (exchange: Exchange, skippedProperties: object) {
    const method = 'httpProxy';
    const proxyServerIp = '5.75.153.75';
    const [ proxyUrl, httpProxy, httpsProxy, socksProxy ] = testSharedMethods.removeProxyOptions (exchange, skippedProperties);
    exchange.httpProxy = 'http://' + proxyServerIp + ':8911';
    const response = await exchange.fetch ('https://api.ipify.org/');
    assert (response === proxyServerIp, exchange.id + ' ' + method + ' test failed. Returned response is ' + response + ' while it should be "' + proxyServerIp + '"');
    testSharedMethods.setProxyOptions (exchange, skippedProperties, proxyUrl, httpProxy, httpsProxy, socksProxy);
    return true;
}

async function testProxyForExceptions (exchange: Exchange, skippedProperties: object) {
    const method = 'testProxyForExceptions';
    const [ proxyUrl, httpProxy, httpsProxy, socksProxy ] = testSharedMethods.removeProxyOptions (exchange, skippedProperties);
    const possibleOptionsArray = [
        'proxyUrl', 'proxyUrlCallback', 'proxy_url', 'proxy_url_callback',
        'httpProxy', 'httpProxyCallback', 'http_proxy', 'http_proxy_callback',
        'httpsProxy', 'httpsProxyCallback', 'https_proxy', 'https_proxy_callback',
        'socksProxy', 'socksProxyCallback', 'socks_proxy', 'socks_proxy_callback',
    ];
    for (let i = 0; i < possibleOptionsArray.length; i++) {
        for (let j = 0; j < possibleOptionsArray.length; j++) {
            if (j !== i) {
                const proxyFirst = possibleOptionsArray[i];
                const proxySecond = possibleOptionsArray[j];
                exchange.setProperty (exchange, proxyFirst, '0.0.0.0');
                exchange.setProperty (exchange, proxySecond, '0.0.0.0');
                let exceptionCaught = false;
                try {
                    await exchange.fetch ('http://example.com');
                } catch (e) {
                    exceptionCaught = true;
                }
                assert (exceptionCaught, exchange.id + ' ' + method + ' test failed. No exception was thrown, while ' + proxyFirst + ' and ' + proxySecond + ' were set together');
                exchange.setProperty (exchange, proxyFirst, undefined);
                exchange.setProperty (exchange, proxySecond, undefined);
            }
        }
    }
    testSharedMethods.setProxyOptions (exchange, skippedProperties, proxyUrl, httpProxy, httpsProxy, socksProxy);
    return true;
}

export default testProxies;
