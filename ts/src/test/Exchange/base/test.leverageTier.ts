import { Exchange } from "../../../../ccxt.js";
import testSharedMethods from './test.sharedMethods.js';

function testLeverageTier (exchange: Exchange, skippedProperties: object, method: string, entry: object) {
    const n = exchange.parseNumber ('1');
    const format = { 'tier': n, 'minNotional': n, 'maxNotional': n, 'maintenanceMarginRate': n, 'maxLeverage': n, 'info': {} };
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, [ 'maintenanceMarginRate' ]);
    testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, 'tier', '0');
    testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, 'minNotional', '0');
    testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, 'maxNotional', '0');
    testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, 'maxLeverage', '1');
    testSharedMethods.assertLessOrEqual (exchange, skippedProperties, method, entry, 'maintenanceMarginRate', '1');
}

export default testLeverageTier;
