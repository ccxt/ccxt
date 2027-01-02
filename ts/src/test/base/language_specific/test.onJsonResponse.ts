// @ts-nocheck
import { strictEqual, deepStrictEqual } from 'assert';
import { Exchange } from '../../../../ccxt.js';

export default function testOnJsonResponse () {
    const exchange = new Exchange ({ 'id': 'mock' });
    // precision-risky integers (16+ digits) must arrive as exact strings
    strictEqual (exchange.parseJson ('{"orderId":1234567890123456789,"price":50000.1}')['orderId'], '1234567890123456789');
    strictEqual (exchange.parseJson ('{"a":9007199254740993}')['a'], '9007199254740993');
    strictEqual (Number (exchange.parseJson ('{"rate":1e-8}')['rate']), 1e-8);
    strictEqual (Number (exchange.parseJson ('{"rate":1.5E+10}')['rate']), 1.5e+10);
    // eslint-disable-next-line no-loss-of-precision
    strictEqual (Number (exchange.parseJson ('{"p":123456789.0123456789}')['p']), 123456789.0123456789);
    const riskyDoc = exchange.parseJson ('{"orderId":1234567890123456789,"qty":1.5}');
    strictEqual (riskyDoc['orderId'], '1234567890123456789');
    strictEqual (Number (riskyDoc['qty']), 1.5);
    deepStrictEqual (exchange.parseJson ('{"ts":1751468000000,"price":50000.12345678,"n":-0.5}'), { 'ts': 1751468000000, 'price': 50000.12345678, 'n': -0.5 });
    strictEqual (exchange.parseJson ('{"a":123456789012345}')['a'], 123456789012345);
    strictEqual (exchange.parseJson ('{"id":"1234567890123456789"}')['id'], '1234567890123456789');
    deepStrictEqual (exchange.parseJson ('[[1499040000000,"0.016",1.5]]'), [ [ 1499040000000, '0.016', 1.5 ] ]);
    deepStrictEqual (exchange.parseJson ('{"a":[1,2,3],"id":1234567890123456789}'), { 'a': [ 1, 2, 3 ], 'id': '1234567890123456789' });
    const plain = new Exchange ({ 'id': 'mock', 'quoteJsonNumbers': false });
    deepStrictEqual (plain.parseJson ('{"orderId":1234567890123456789,"qty":1.5}'), { 'orderId': Number ('1234567890123456789'), 'qty': 1.5 });
}
