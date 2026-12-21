// NO_AUTO_TRANSPILE

import { deepStrictEqual, strictEqual, throws } from 'assert';
import mexc from '../../../pro/mexc.js';

export default function testDecodeProtoMsg (): void {
    const exchange = new mexc ();
    // PushDataV3ApiWrapper vectors from the previous generated codec. Decoding must be
    // available synchronously and preserve explicit defaults, but omit absent fields.
    const check = (hex: string, expected: object): void => {
        const bytes = exchange.base16ToBinary (hex);
        deepStrictEqual (exchange.decodeProtoMsg (bytes), expected);
        deepStrictEqual (exchange.decodeProtoMsg (bytes.buffer), expected);
    };
    check ('0a0473706f741a074254435553445422013128ffffffffffffffffff0130c6b4a0f48833a213120a044d696e311080dadcc40648bcdadcc406', {
        'channel': 'spot', 'symbol': 'BTCUSDT', 'symbolId': '1', 'createTime': '-1', 'sendTime': '1754737941062',
        'publicSpotKline': { 'interval': 'Min1', 'windowStart': '1754737920', 'windowEnd': '1754737980' },
    });
    check ('c2131f0a110a060a01311201320a030a0133220234320a001208736e617073686f74', {
        'publicIncreaseDepthsBatch': {
            'items': [ { 'asks': [ { 'price': '1', 'quantity': '2' }, { 'price': '3' } ], 'version': '42' }, {} ],
            'eventType': 'snapshot',
        },
    });
    check ('b2130f0a080a014162033130300a030a0142', { 'publicMiniTickers': { 'items': [ { 'symbol': 'A', 'lastCloseLow': '100' }, { 'symbol': 'B' } ] } });
    check ('ba13080a060a0131220132', { 'publicBookTickerBatch': { 'items': [ { 'bidPrice': '1', 'askQuantity': '2' } ] } });
    check ('30ffffffffffffffff7f8213260a07e8aea2e58d953138004800800181808080808080108a0100a001d6ffffffffffffffff01', {
        'sendTime': '9223372036854775807',
        'privateOrders': { 'id': '订单1', 'orderType': 0, 'isMaker': false, 'createTime': '9007199254740993', 'market': '', 'state': -42 },
    });
    check ('9213082000280030016000', { 'privateDeals': { 'tradeType': 0, 'isMaker': false, 'isSelfTrade': true, 'time': '0' } });
    check ('9a131c0a034254431201311a01303204302e30314080808080808080808001', {
        'privateAccount': { 'vcoinName': 'BTC', 'coinId': '1', 'balanceAmount': '0', 'frozenAmountChange': '0.01', 'time': '-9223372036854775808' },
    });
    check ('ea12170a100a0131180220ffffffffffffffffff010a03120132', { 'publicDeals': { 'deals': [ { 'price': '1', 'tradeType': 2, 'time': '-1' }, { 'quantity': '2' } ] } });
    check ('f212051200220131', { 'publicIncreaseDepths': { 'bids': [ {} ], 'version': '1' } });
    check ('fa12050a00220131', { 'publicLimitDepths': { 'asks': [ {} ], 'version': '1' } });
    check ('8a1303120131', { 'publicBookTicker': { 'bidQuantity': '1' } });
    check ('aa13031a0131', { 'publicMiniTicker': { 'rate': '1' } });
    check ('d213040a022001', { 'publicAggreDeals': { 'deals': [ { 'time': '1' } ] } });
    check ('ca130c12040a0231312201312a0132', { 'publicAggreDepths': { 'bids': [ { 'price': '11' } ], 'fromVersion': '1', 'toVersion': '2' } });
    check ('da13031a0131', { 'publicAggreBookTicker': { 'askPrice': '1' } });
    // Unknown varint, fixed64, length-delimited and fixed32 fields before symbol.
    check ('10011100000000000000001203aabbcc15000000001a0141', { 'symbol': 'A' });
    const message = { 'channel': 'spot' };
    strictEqual (exchange.decodeProtoMsg (message), message);
    for (const hex of [ '80', '30ffffffffffffffffffff02', '0a0341', 'ea12020a031a0141', '15ff' ]) {
        throws (() => exchange.decodeProtoMsg (exchange.base16ToBinary (hex)), RangeError);
    }
}
