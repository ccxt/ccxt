// @ts-nocheck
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
import testValidateServerSsl from './test.validateServerSsl.js';
import testUndiciBody from './test.undiciBody.js';
import testProxyAgentCache from './test.proxyAgentCache.js';

export default async function testLanguageSpecific () {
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
    testPrecisionFromStringZero ();
    await testBingxTestOrder ();
    await testFetchTradesDiagnostics ();
    await testValidateServerSsl ();
    await testUndiciBody ();
    await testProxyAgentCache ();
}
