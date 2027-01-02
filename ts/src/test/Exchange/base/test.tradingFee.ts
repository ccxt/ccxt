import { Exchange } from "../../../../ccxt.js";
import testSharedMethods from './test.sharedMethods.js';

function testTradingFee (exchange: Exchange, skippedProperties: object, method: string, symbol: string, entry: object) {
    if (exchange.safeBool (exchange.has, 'prediction', false)) {
        skippedProperties = exchange.extend ({ 'symbol': true }, skippedProperties);
    }
    const format = { 'info': {}, 'symbol': 'ETH/BTC', 'maker': exchange.parseNumber ('0.002'), 'taker': exchange.parseNumber ('0.003') };
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, [ 'tierBased', 'percentage', 'symbol' ]);
    testSharedMethods.assertSymbol (exchange, skippedProperties, method, entry, 'symbol', symbol);
}

export default testTradingFee;
