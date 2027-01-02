import { Exchange } from "../../../../ccxt.js";
import { LastPrice } from "../../../base/types.js";
import testSharedMethods from './test.sharedMethods.js';

function testLastPrice (exchange: Exchange, skippedProperties: object, method: string, entry: LastPrice, symbol: string) {
    const format = { 'info': {}, 'symbol': 'ETH/BTC', 'timestamp': 1502962946216, 'datetime': '2017-09-01T00:00:00', 'price': exchange.parseNumber ('1.234'), 'side': 'buy' };
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, [ 'timestamp', 'datetime', 'side', 'price' ]);
    testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, entry);
    testSharedMethods.assertGreater (exchange, skippedProperties, method, entry, 'price', '0');
    testSharedMethods.assertInArray (exchange, skippedProperties, method, entry, 'side', [ 'buy', 'sell', undefined ]);
}

export default testLastPrice;
