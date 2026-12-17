
// ----------------------------------------------------------------------------
// unCamelCase must handle digits and acronyms: parseOHLCVs > parse_ohlcvs, safeString2 > safe_string_2,
// safeStringN > safe_string_n, fetchL2OrderBook > fetch_l2_order_book, stringToBase64 > string_to_base64,
// base64ToString > base64_to_string, convertOHLCVToTradingView > convert_ohlcv_to_trading_view, parseHTTPResponse > parse_http_response
const unCamelCase = (s: string): string => {
    const exceptions: Record<string, string> = {
        'fetchOHLCVWs': 'fetch_ohlcv_ws', // ws = websocket
    }
    if (exceptions[s]) {
        return exceptions[s];
    }
    return s.match (/[A-Z]/) ? s.replace (/[a-z0-9][A-Z]/g, (x) => x[0] + '_' + x[1]).replace (/[A-Z0-9][A-Z0-9][a-z][^$]/g, (x) => x[0] + '_' + x[1] + x[2] + x[3]).replace (/[a-z][0-9]$/g, (x) => x[0] + '_' + x[1]).toLowerCase () : s;
};
const capitalize = (s: string | undefined): string => {
    if (s === undefined) {
        return '';
    }
    return s.length ? (s.charAt (0).toUpperCase () + s.slice (1)) : s;
};
const strip = (s: string): string => s.replace (/^\s+|\s+$/g, '');
// ----------------------------------------------------------------------------
const uuid = (a?: any): string => {
    return a ? (a ^ Math.random () * 16 >> a / 4).toString (16) : '10000000-1000-4000-8000-100000000000'.replace (/[018]/g, uuid);
};

const uuid16 = (a?: any): string => {
    return a ? (a ^ Math.random () * 16 >> a / 4).toString (16) : '1000001004008000'.replace (/[018]/g, uuid16);
};

const uuid22 = (a?: any): string => {
    return a ? (a ^ Math.random () * 16 >> a / 4).toString (16) : '1000000010004000800000'.replace (/[018]/g, uuid22);
};

export {
    uuid
    , uuid16
    , uuid22
    , unCamelCase
    , capitalize
    , strip,
};
