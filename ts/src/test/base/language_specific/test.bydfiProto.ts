// NO_AUTO_TRANSPILE

import { deepStrictEqual, throws } from 'assert';
import bydfi from '../../../pro/bydfi.js';

export default function testBydfiProto (): void {
    const exchange = new bydfi ();
    // The former JS decoder preserves explicit defaults and returns int64 as text.
    const spot = exchange.base16ToBinary ('2800308180808080808010f21200');
    const expected = { 'createTime': '0', 'sendTime': '9007199254740993', 'publicIncreaseDepths': {} };
    deepStrictEqual (exchange.decodeBydfiSpot (spot), expected);
    deepStrictEqual (exchange.decodeBydfiSpot (spot.buffer), expected);
    const depth = exchange.base16ToBinary ('fa7d120a070a033130301809188180808080808010');
    deepStrictEqual (exchange.decodeBydfiContract (depth), {
        'depthInfo': { 'asks': [ { 'price': '100', 'count': 9 } ], 'version': '9007199254740993' },
    });
    const contract = exchange.base16ToBinary ('a27d0cc00202d20203010002d00205');
    deepStrictEqual (exchange.decodeBydfiContract (contract), {
        'contract': { 'riskLimitType': 'BY_VALUE', 'maxNumOrders': [ 1, 0, 2, 5 ] },
    });
    throws (() => exchange.decodeBydfiContract (exchange.base16ToBinary ('fa7d020a01')), RangeError);
    throws (() => exchange.decodeBydfiSpot (new Uint8Array ([ 128 ])), RangeError);
}
