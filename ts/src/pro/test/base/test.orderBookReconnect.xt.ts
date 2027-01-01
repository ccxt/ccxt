import assert from 'assert';
import ccxt from '../../../../ccxt.js';

// NO_AUTO_TRANSPILE
// native ts test, intentionally not transpiled - the stored order book outlives
// the connection. updates sent while disconnected are lost, so after a reconnect
// xt has to load a new snapshot instead of applying the next update to the
// old rows. nothing here dials a socket

async function testXtOrderBookReconnect () {
    const exchange: any = new ccxt.pro.xt ({});
    exchange.setMarkets ([ exchange.safeMarketStructure ({ 'id': 'btc_usdt', 'symbol': 'BTC/USDT', 'base': 'BTC', 'quote': 'USDT', 'baseId': 'BTC', 'quoteId': 'USDT', 'type': 'spot', 'spot': true, 'active': true }) ]);
    const url = exchange.urls['api']['ws']['spot'] + '/public';
    const symbol = 'BTC/USDT';
    const messageHash = 'depth_update@btc_usdt::spot';
    const stub = async () => exchange.orderbooks[symbol];
    exchange.watch = stub;
    exchange.watchMultiple = stub;
    const connect = () => {
        const subscriptions: any = {};
        subscriptions[messageHash] = {};
        exchange.clients[url] = { 'url': url, 'subscriptions': subscriptions, 'futures': {}, 'resolve': () => undefined, 'reject': () => undefined };
        return exchange.clients[url];
    };
    let client = connect ();
    exchange.orderbooks[symbol] = exchange.orderBook ({ 'bids': [ [ 100, 1 ] ], 'asks': [ [ 101, 1 ] ], 'nonce': 10, 'symbol': symbol });
    const book = exchange.orderbooks[symbol];
    // a second call on the live subscription keeps the book in sync
    await exchange.watchOrderBook (symbol);
    exchange.handleMessage (client, { 'topic': 'depth_update', 'event': 'depth_update@btc_usdt', 'data': { 's': 'btc_usdt', 'fi': 11, 'i': 11, 't': 1700000000000, 'b': [ [ '99', '2' ] ] } });
    assert (book['nonce'] === 11, 'xt must keep applying updates on a live subscription, nonce ' + book['nonce']);
    assert (book['bids'].length === 2);
    // the connection drops and the user calls watchOrderBook again
    delete exchange.clients[url];
    await exchange.watchOrderBook (symbol);
    client = connect ();
    exchange.handleMessage (client, { 'topic': 'depth_update', 'event': 'depth_update@btc_usdt', 'data': { 's': 'btc_usdt', 'fi': 50, 'i': 50, 't': 1700000000000, 'b': [ [ '98', '2' ] ] } });
    assert (exchange.orderbooks[symbol] === book, 'xt must keep the book object');
    assert (book['nonce'] === undefined, 'xt must wait for a snapshot after a reconnect, nonce ' + book['nonce']);
    assert (book.cache.length === 1, 'xt must buffer the updates until the snapshot');
}

export default testXtOrderBookReconnect;
