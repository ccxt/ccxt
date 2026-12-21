import { Exchange } from "../../../ccxt.js";
import testMarginMode from './base/test.marginMode.js';
import testSharedMethods from './base/test.sharedMethods.js';

async function testFetchMarginModes (exchange: Exchange, skippedProperties: object, symbol: string) {
    const method = 'fetchMarginModes';
    const marginModes = await exchange.fetchMarginModes ([ symbol ]);
    testSharedMethods.assertDictionaryResponse (exchange, method, marginModes, symbol);
    const marginModeKeys = Object.keys (marginModes);
    testSharedMethods.assertNonEmtpyArray (exchange, skippedProperties, method, marginModes, symbol);
    for (let i = 0; i < marginModeKeys.length; i++) {
        const marginMode = exchange.safeValue (marginModes, marginModeKeys[i]);
        testSharedMethods.assertNonEmtpyArray (exchange, skippedProperties, method, marginMode, symbol);
        testMarginMode (exchange, skippedProperties, method, marginMode);
    }
    return true;
}

export default testFetchMarginModes;
