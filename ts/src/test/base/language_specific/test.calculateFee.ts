// @ts-nocheck
import { deepEqual } from 'assert';
import { Exchange } from '../../../../ccxt.js';

export default function testCalculateFee () {
    const price = 100.00;
    const amount = 10.00;
    const fees = { 'taker': 0.0025, 'maker': 0.0010 };
    const market = { 'id': 'foobar', 'symbol': 'FOO/BAR', 'base': 'FOO', 'quote': 'BAR', 'taker': fees['taker'], 'maker': fees['maker'], 'spot': true, 'precision': { 'amount': 0.00000001, 'price': 0.00000001 } };
    const exchange = new Exchange ({ 'id': 'mock', 'markets': { 'FOO/BAR': market } });
    Object.keys (fees).forEach ((takerOrMaker) => {
        const result = exchange.calculateFee (market['symbol'], 'limit', 'sell', amount, price, takerOrMaker, {});
        deepEqual (result, { 'type': takerOrMaker, 'currency': 'BAR', 'rate': fees[takerOrMaker], 'cost': fees[takerOrMaker] * amount * price });
    });
}
