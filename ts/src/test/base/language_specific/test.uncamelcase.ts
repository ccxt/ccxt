// @ts-nocheck
import { strictEqual } from 'assert';
import { functions } from '../../../../ccxt.js';

const { unCamelCase } = functions;

export default function testUnCamelCase () {
    const cases = [
        [ 'parseOHLCVs', 'parse_ohlcvs' ], [ 'safeString2', 'safe_string_2' ], [ 'safeStringN', 'safe_string_n' ],
        [ 'convertOHLCVToTradingView', 'convert_ohlcv_to_trading_view' ], [ 'fetchL2OrderBook', 'fetch_l2_order_book' ],
        [ 'stringToBase64', 'string_to_base64' ], [ 'base64ToString', 'base64_to_string' ],
        [ 'parseHTTPResponse', 'parse_http_response' ], [ 'hasFetchOHLCV', 'has_fetch_ohlcv' ],
    ];
    for (const [ input, expected ] of cases) {
        strictEqual (unCamelCase (input), expected);
    }
}
