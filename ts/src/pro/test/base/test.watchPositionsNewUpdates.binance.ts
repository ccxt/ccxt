// NO_AUTO_TRANSPILE
import assert from 'assert';
import binance from '../../binance.js';

// Native handler/cache test: no sockets, credentials or exchange requests.
// One socket read can carry several position pushes, and only the first one resolves the
// pending future; in newUpdates mode watchPositions must still return every row cached
// since the last call, filtered by the watched symbols, and never re-deliver older rows.
async function testWatchPositionsNewUpdatesBinance (ExchangeClass: typeof binance = binance) {
    const exchange = new ExchangeClass ({
        'apiKey': 'k',
        'secret': 's',
        'options': { 'defaultType': 'future', 'watchPositions': { 'fetchPositionsSnapshot': false } },
    });
    exchange.newUpdates = true;
    const bases = [ 'BTC', 'ETH', 'XRP' ];
    const markets = [];
    for (const base of bases) {
        markets.push (exchange.safeMarketStructure ({
            'id': base + 'USDT', 'symbol': base + '/USDT:USDT', 'base': base, 'quote': 'USDT', 'settle': 'USDT',
            'baseId': base, 'quoteId': 'USDT', 'settleId': 'USDT',
            'type': 'swap', 'spot': false, 'swap': true, 'contract': true, 'linear': true, 'inverse': false, 'contractSize': 1,
        }));
    }
    exchange.setMarkets (markets);
    exchange.authenticate = async () => undefined;
    exchange.options['future'] = { 'listenKey': 'LK' };
    exchange.options['linear'] = { 'listenKey': 'LK' };
    // every client gets a transport that is already open and swallows what is sent
    const clientOriginal = exchange.client.bind (exchange);
    exchange.client = (url: string) => {
        const fresh = !(url in exchange.clients);
        const client = clientOriginal (url);
        if (fresh) {
            client.startedConnecting = true;
            client.isConnected = true;
            client.connectionEstablished = exchange.milliseconds ();
            client.connection = { 'readyState': 1, 'send': (m: any, o: any, cb: any) => { if (cb) { cb (); } }, 'close': () => {} };
            (client.connected as any).resolve (url);
        }
        return client;
    };
    const pendingClient = async () => {
        for (let i = 0; i < 200; i++) {
            const urls = Object.keys (exchange.clients);
            for (const url of urls) {
                const client = exchange.clients[url];
                if (Object.keys (client.futures).some ((hash) => hash.startsWith ('linear:positions'))) {
                    // A snapshot future stays in the client even after it has resolved.
                    if ('linear:fetchPositionsSnapshot' in client.futures) {
                        await client.futures['linear:fetchPositionsSnapshot'];
                    }
                    return client;
                }
            }
            await exchange.sleep (5);
        }
        throw new Error ('watchPositions did not subscribe');
    };
    let time = 1;
    // rows: [ base, size ]; an empty list is a balance-only ACCOUNT_UPDATE
    const frame = (rows: string[][]) => {
        time += 1;
        const positions = [];
        for (const row of rows) {
            positions.push ({ 's': row[0] + 'USDT', 'pa': row[1], 'ep': '100', 'cr': '0', 'up': '0', 'mt': 'cross', 'iw': '0', 'ps': 'BOTH', 'ma': 'USDT' });
        }
        return { 'e': 'ACCOUNT_UPDATE', 'T': time, 'E': time, 'a': { 'm': 'ORDER', 'B': [ { 'a': 'USDT', 'wb': '1000', 'cw': '1000', 'bc': '0' } ], 'P': positions } };
    };
    // frames are handled back to back with no await in between, as one socket read
    const read = async (frames: any[], symbols: string[] | undefined = undefined) => {
        const promise = exchange.watchPositions (symbols);
        const client = await pendingClient ();
        for (const f of frames) {
            exchange.handleMessage (client, f);
        }
        const result = await promise;
        const rows = [];
        for (const position of result) {
            rows.push ((position['symbol'] as string).split ('/')[0] + ' ' + position['contracts']);
        }
        return rows;
    };
    // two pushes in one read: both rows come back, not only the resolving push's
    assert.deepStrictEqual (await read ([ frame ([ [ 'BTC', '2' ] ]), frame ([ [ 'ETH', '5' ] ]) ]), [ 'BTC 2', 'ETH 5' ]);
    // the same position twice in one read: the latest row
    assert.deepStrictEqual (await read ([ frame ([ [ 'BTC', '3' ] ]), frame ([ [ 'BTC', '4' ] ]) ]), [ 'BTC 4' ]);
    // symbol subset: rows already returned and rows of other symbols are not delivered
    const watched = [ 'ETH/USDT:USDT', 'BTC/USDT:USDT' ];
    assert.deepStrictEqual (await read ([ frame ([ [ 'BTC', '1' ] ]) ], watched), [ 'BTC 1' ]);
    assert.deepStrictEqual (await read ([ frame ([ [ 'ETH', '7' ] ]), frame ([ [ 'XRP', '2' ] ]), frame ([ [ 'XRP', '3' ] ]) ], watched), [ 'ETH 7' ]);
    // a balance-only push returns no rows, and the next position push returns only its row
    assert.deepStrictEqual (await read ([ frame ([]) ]), []);
    assert.deepStrictEqual (await read ([ frame ([ [ 'BTC', '5' ] ]) ]), [ 'BTC 5' ]);
    await exchange.close ();
    // Snapshot rows are not stream updates, whether or not the first call awaits them.
    exchange.fetchPositions = async () => [
        exchange.safePosition ({ 'symbol': 'ETH/USDT:USDT', 'side': 'long', 'contracts': 1 }),
        exchange.safePosition ({ 'symbol': 'XRP/USDT:USDT', 'side': 'long', 'contracts': 2 }),
    ];
    for (const awaitSnapshot of [ true, false ]) {
        exchange.options['watchPositions'] = { 'fetchPositionsSnapshot': true, 'awaitPositionsSnapshot': awaitSnapshot };
        if (awaitSnapshot) {
            const snapshot = await exchange.watchPositions ();
            assert.strictEqual (snapshot.length, 2);
        }
        assert.deepStrictEqual (await read ([ frame ([ [ 'BTC', '6' ] ]) ]), [ 'BTC 6' ]);
        await exchange.close ();
    }
}

export default testWatchPositionsNewUpdatesBinance;
