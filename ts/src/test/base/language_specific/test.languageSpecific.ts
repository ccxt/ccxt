// @ts-nocheck

import assert from 'assert';
import ccxt from '../../../../ccxt.js';

// temporary, these below methods are language-specific, but todo to make them transpilable
import testCamelCase from './test.camelcase.js';
import testUnCamelCase from './test.uncamelcase.js';
import testThrottle from './test.throttle.js';
import testCalculateFee from './test.calculateFee.js';
import testSafeBalance from './test.safeBalance.js';
import testTypes from './test.type.js';
import testOnJsonResponse from './test.onJsonResponse.js';
import testDecodeProtoMsg from './test.decodeProtoMsg.js';
import testDydxProto from './test.dydxProto.js';
import testPrecisionFromStringZero from './test.precisionFromString.js';
import testBingxTestOrder from './test.bingxTestOrder.js';
import testFetchTradesDiagnostics from './test.fetchTradesDiagnostics.js';
import testOptionTypes from './test.optionTypes.js';
import testKrakenFuturesRateLimiterCosts from './test.krakenfuturesRateLimiterCosts.js';
import testValidateServerSsl from './test.validateServerSsl.js';
import testUndiciBody from './test.undiciBody.js';
import testProxyAgentCache from './test.proxyAgentCache.js';
// todo: import testConfig from './test.config.js';
// import './test.time.js' :todo

async function testLanguageSpecific () {
    testCamelCase ();
    testUnCamelCase ();
    await testThrottle ();
    testCalculateFee ();
    testSafeBalance ();
    testTypes ();
    testOnJsonResponse ();
    testDecodeProtoMsg ();
    testDydxProto ();
    testOptionTypes ();
    testKrakenFuturesRateLimiterCosts ();
    testPrecisionFromStringZero ();
    await testBingxTestOrder ();
    await testFetchTradesDiagnostics ();
    await testValidateServerSsl ();
    await testUndiciBody ();
    await testProxyAgentCache ();
    // testConfig ();
}

export default testLanguageSpecific;
