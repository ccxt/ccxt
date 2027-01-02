import assert from 'assert';
import ccxt from '../../../../ccxt.js';

// NO_AUTO_TRANSPILE
// native ts test, intentionally not transpiled - the stored order book outlives
// the connection. updates sent while disconnected are lost, so after a reconnect
// backpack has to load a new snapshot instead of applying the next update to the
// old rows. nothing here dials a socket

async function testBackpackOrderBookReconnect () {
    const exchange: any = new ccxt.pro.backpack ({});
    exchange.setMarkets ([ exchange.safeMarketStructure ({ 'id': 'BTC_USDC', 'symbol': 'BTC/USDC', 'base': 'BTC', 'quote': 'USDC', 'baseId': 'BTC', 'quoteId': 'USDC', 'type': 'spot', 'spot': true, 'active': true }) ]);
    const url = exchange.urls['api']['ws']['public'];
    const symbol = 'BTC/USDC';
    const messageHash = 'orderbook:BTC/USDC';
    const stub = async () => exchange.orderbooks[symbol];
    exchange.watch = stub;
    exchange.watchMultiple = stub;
    const connect = () => {
        const subscriptions: any = {};
        subscriptions[messageHash] = true;
        exchange.clients[url] = { 'url': url, 'subscriptions': subscriptions, 'futures': {}, 'resolve': () => undefined, 'reject': () => undefined };
        return exchange.clients[url];
    };
    let client = connect ();
    exchange.orderbooks[symbol] = exchange.orderBook ({ 'bids': [ [ 100, 1 ] ], 'asks': [ [ 101, 1 ] ], 'nonce': 10, 'symbol': symbol });
    const book = exchange.orderbooks[symbol];
    // a second call on the live subscription keeps the book in sync
    await exchange.watchOrderBook (symbol);
    exchange.handleMessage (client, { 'stream': 'depth.BTC_USDC', 'data': { 'e': 'depth', 's': 'BTC_USDC', 'U': 11, 'u': 11, 'T': 1700000000000000, 'b': [ [ '99', '2' ] ], 'a': [] } });
    assert (book['nonce'] === 11, 'backpack must keep applying updates on a live subscription, nonce ' + book['nonce']);
    assert (book['bids'].length === 2);
    // the connection drops and the user calls watchOrderBook again
    delete exchange.clients[url];
    await exchange.watchOrderBook (symbol);
    client = connect ();
    exchange.handleMessage (client, { 'stream': 'depth.BTC_USDC', 'data': { 'e': 'depth', 's': 'BTC_USDC', 'U': 50, 'u': 50, 'T': 1700000000000000, 'b': [ [ '98', '2' ] ], 'a': [] } });
    assert (exchange.orderbooks[symbol] === book, 'backpack must keep the book object');
    assert (book['nonce'] === undefined, 'backpack must wait for a snapshot after a reconnect, nonce ' + book['nonce']);
    assert (book.cache.length === 1, 'backpack must buffer the updates until the snapshot');
}

export default testBackpackOrderBookReconnect;
