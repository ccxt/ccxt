import assert from 'assert';
import ccxt from '../../../../ccxt.js';

// NO_AUTO_TRANSPILE
// native ts test, intentionally not transpiled - the stored order book outlives
// the connection. updates sent while disconnected are lost, so after a reconnect
// bitvavo has to load a new snapshot instead of applying the next update to the
// old rows. nothing here dials a socket

async function testReconnect (watchBook: (exchange: any, symbol: string) => Promise<any>) {
    const exchange: any = new ccxt.pro.bitvavo ({});
    exchange.setMarkets ([ exchange.safeMarketStructure ({ 'id': 'BTC-EUR', 'symbol': 'BTC/EUR', 'base': 'BTC', 'quote': 'EUR', 'baseId': 'BTC', 'quoteId': 'EUR', 'type': 'spot', 'spot': true, 'active': true }) ]);
    const url = exchange.urls['api']['ws'];
    const symbol = 'BTC/EUR';
    const messageHash = 'book@BTC-EUR';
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
    await watchBook (exchange, symbol);
    exchange.handleMessage (client, { 'event': 'book', 'market': 'BTC-EUR', 'nonce': 11, 'bids': [ [ '99', '2' ] ], 'asks': [] });
    assert (book['nonce'] === 11, 'bitvavo must keep applying updates on a live subscription, nonce ' + book['nonce']);
    assert (book['bids'].length === 2);
    // the connection drops and the user watches the book again
    delete exchange.clients[url];
    await watchBook (exchange, symbol);
    client = connect ();
    exchange.handleMessage (client, { 'event': 'book', 'market': 'BTC-EUR', 'nonce': 50, 'bids': [ [ '98', '2' ] ], 'asks': [] });
    assert (exchange.orderbooks[symbol] === book, 'bitvavo must keep the book object');
    assert (book['nonce'] === undefined, 'bitvavo must wait for a snapshot after a reconnect, nonce ' + book['nonce']);
    assert (book.cache.length === 1, 'bitvavo must buffer the updates until the snapshot');
    exchange.handleMessage (client, { 'action': 'getBook', 'response': { 'market': 'BTC-EUR', 'nonce': 50, 'bids': [ [ '98', '2' ] ], 'asks': [ [ '102', '1' ] ] } });
    assert (book['nonce'] === 50);
    assert (book['bids'].length === 1);
    assert (book['asks'][0][0] === 102);
}

async function testBitvavoOrderBookReconnect () {
    await testReconnect (async (exchange, symbol) => await exchange.watchOrderBook (symbol));
    await testReconnect (async (exchange, symbol) => await exchange.watchOrderBookForSymbols ([ symbol ]));
}

export default testBitvavoOrderBookReconnect;
