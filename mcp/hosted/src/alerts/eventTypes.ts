// The four events of events/list. Schemas may only grow: a client checks its saved arguments and
// every delivery against the copy it holds.

const text = (description: string, extra: Record<string, unknown> = {}) => ({ 'type': 'string', description, ...extra });
// null when a test message has no market data to show
const maybe = (description: string, extra: Record<string, unknown> = {}) => ({ 'type': [ 'string', 'null' ], description, ...extra });
const COOLDOWN = text ('shortest gap between two events, default 1h', { 'enum': [ '5m', '15m', '1h', '4h', '24h', '7d' ] });
const WINDOW = { 'enum': [ '5m', '15m', '1h', '4h', '24h' ] };
const MARKET = {
    'exchange': text ('ccxt exchange id, for example "binance"', { 'pattern': '^[a-z][a-z0-9_]{0,31}$' }),
    'symbol': text ('unified ccxt symbol, for example "BTC/USDT" or "BTC/USDT:USDT"', { 'maxLength': 80 }),
};
const PAYLOAD = {
    'alertId': text ('id of the alert'),
    'sentence': text ('what happened, in words'),
    'exchange': text ('ccxt exchange id'),
    'symbol': text ('unified ccxt symbol'),
    'condition': text ('which way it moved'),
    'value': text ('the threshold, as text'),
    'late': { 'type': 'boolean', 'description': 'true when found after a gap in our market data' },
    'test': { 'type': 'boolean', 'description': 'present and true only on a test message' },
};
const PRICE = { 'price': maybe ('the price, as text') };
const MOVE = { 'window': text ('time window'), 'change': maybe ('the measured change, signed, with %'), ...PRICE, 'fromPrice': maybe ('price at the start of the move, as text') };
const FUNDING = { 'fundingRate': maybe ('the rate, with %'), 'interval': maybe ('funding interval'), 'nextFundingTime': maybe ('when it is next paid', { 'format': 'date-time' }), 'valueInterval': text ('present only when the funding interval changed since the alert was set: the interval of value'), 'convertedRate': text ('present with valueInterval: the rate converted to it, which was compared with value') };

function eventType (name: string, title: string, description: string, input: Record<string, unknown>, required: string[], payload: Record<string, unknown>) {
    return {
        name,
        title,
        description,
        'delivery': [ 'webhook', 'poll' ],
        'inputSchema': { 'type': 'object', 'properties': input, required, 'additionalProperties': false },
        // open on purpose: a client that saved this copy must accept a field added later
        'payloadSchema': { 'type': 'object', 'properties': { ...PAYLOAD, ...payload }, 'required': [ 'alertId', 'sentence', 'exchange', 'symbol', 'condition', 'value', 'late' ] },
    };
}

export const EVENT_TYPES = [
    eventType ('price.crossed', 'Price crosses a level', 'The last traded price of one market on one exchange crossed a level.', {
        ...MARKET,
        'condition': text ('direction', { 'enum': [ 'crosses_above', 'crosses_below' ] }),
        'value': text ('price level in the quote currency, as text', { 'pattern': '^[0-9]+(\\.[0-9]+)?$' }),
        'cooldown': COOLDOWN,
    }, [ 'exchange', 'symbol', 'condition', 'value' ], PRICE),
    eventType ('price.moved', 'Price moves by a percentage', 'The price of one market moved by at least a percentage inside a time window.', {
        ...MARKET,
        'condition': text ('direction', { 'enum': [ 'rises_by', 'falls_by', 'moves_by' ] }),
        'value': text ('percentage with the % sign, for example "10%"', { 'pattern': '^[0-9]+(\\.[0-9]+)?%$' }),
        'window': text ('time window', WINDOW),
        'cooldown': COOLDOWN,
    }, [ 'exchange', 'symbol', 'condition', 'value', 'window' ], MOVE),
    eventType ('funding.crossed', 'Funding rate crosses a level', 'The funding rate of one perpetual market crossed a level.', {
        ...MARKET,
        'condition': text ('direction', { 'enum': [ 'crosses_above', 'crosses_below' ] }),
        'value': text ('rate per funding interval with the % sign, for example "0.05%"', { 'pattern': '^-?[0-9]+(\\.[0-9]+)?%$' }),
        'cooldown': COOLDOWN,
    }, [ 'exchange', 'symbol', 'condition', 'value' ], FUNDING),
    eventType ('alert.fired', 'One of my saved alerts fired', 'Any alert saved under the connected Alerts ID fired.', {
        'alertIds': { 'type': 'array', 'items': { 'type': 'string', 'pattern': '^alr_[A-Za-z0-9]+$' }, 'minItems': 1, 'maxItems': 20, 'uniqueItems': true, 'description': 'only these alerts; leave out for all' },
    }, [], { ...MOVE, ...FUNDING }),
];
