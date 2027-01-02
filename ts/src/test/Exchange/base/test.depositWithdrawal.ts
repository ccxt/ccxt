import { Exchange } from "../../../../ccxt.js";
import testSharedMethods from './test.sharedMethods.js';
import type { Dict } from '../../../base/types.js';

function testDepositWithdrawal (exchange: Exchange, skippedProperties: object, method: string, entry: object, requestedCode: string, now: number) {
    const format = {
        'info': {}, 'id': '1234', 'txid': '0x1345FEG45EAEF7', 'timestamp': 1502962946216, 'datetime': '2017-08-17 12:42:48.000',
        'network': 'ERC20', 'address': '0xEFE3487358AEF352345345', 'addressTo': '0xEFE3487358AEF352345123', 'addressFrom': '0xEFE3487358AEF352345456',
        'tag': 'smth', 'tagTo': 'smth', 'tagFrom': 'smth', 'type': 'deposit', 'amount': exchange.parseNumber ('1.234'),
        'currency': 'USDT', 'status': 'ok', 'updated': 1502962946233, 'fee': {},
    };
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, [ 'address', 'addressTo', 'addressFrom', 'tag', 'tagTo', 'tagFrom' ]);
    testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, entry, now);
    testSharedMethods.assertCurrencyCode (exchange, skippedProperties, method, entry, (entry as Dict)['currency'], requestedCode);
    testSharedMethods.assertUnifiedNetworkCode (exchange, skippedProperties, method, entry, exchange.safeString (entry, 'network'));
    testSharedMethods.assertInArray (exchange, skippedProperties, method, entry, 'status', [ 'ok', 'pending', 'failed', 'rejected', 'canceled' ]);
    testSharedMethods.assertInArray (exchange, skippedProperties, method, entry, 'type', [ 'deposit', 'withdrawal' ]);
    testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, 'amount', '0');
    testSharedMethods.assertFeeStructure (exchange, skippedProperties, method, entry, 'fee');
    const addressKey = ((entry as Dict)['type'] === 'deposit') ? 'addressFrom' : 'addressTo';
    testSharedMethods.assertType (exchange, skippedProperties, entry, addressKey, format);
}

export default testDepositWithdrawal;
