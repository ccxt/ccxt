import assert from 'assert';
import { ArrayCache, ArrayCacheByTimestamp, ArrayCacheBySymbolById, ArrayCacheByOutcomeById, ArrayCacheBySymbolBySide } from '../../../base/ws/Cache.js';

function equals (a: any, b: any) {
    if (a.length !== b.length) {
        return false;
    }
    for (const prop in a) {
        if (prop === 'hashmap') {
            continue; // ignore internal prop
        }
        if (Array.isArray (a[prop]) || typeof a[prop] === 'object') {
            if (!equals (a[prop], b[prop])) {
                return false;
            }
        } else if (a[prop] !== b[prop]) {
            return false;
        }
    }
    return true;
}

// ----------------------------------------------------------------------------

function testWsCache () {
    const arrayCache = new ArrayCache (3);

    arrayCache.append ({ 'symbol': 'BTC/USDT', 'data': 1 });
    arrayCache.append ({ 'symbol': 'BTC/USDT', 'data': 2 });
    arrayCache.append ({ 'symbol': 'BTC/USDT', 'data': 3 });
    arrayCache.append ({ 'symbol': 'BTC/USDT', 'data': 4 });

    assert (equals (arrayCache, [
        { 'symbol': 'BTC/USDT', 'data': 2 },
        { 'symbol': 'BTC/USDT', 'data': 3 },
        { 'symbol': 'BTC/USDT', 'data': 4 },
    ]));

    arrayCache.append ({ 'symbol': 'BTC/USDT', 'data': 5 });
    arrayCache.append ({ 'symbol': 'BTC/USDT', 'data': 6 });
    arrayCache.append ({ 'symbol': 'BTC/USDT', 'data': 7 });
    arrayCache.append ({ 'symbol': 'BTC/USDT', 'data': 8 });

    assert (equals (arrayCache, [
        { 'symbol': 'BTC/USDT', 'data': 6 },
        { 'symbol': 'BTC/USDT', 'data': 7 },
        { 'symbol': 'BTC/USDT', 'data': 8 },
    ]));

    arrayCache.clear ();

    arrayCache.append ({ 'symbol': 'BTC/USDT', 'data': 1 });

    assert (equals (arrayCache, [
        { 'symbol': 'BTC/USDT', 'data': 1 },
    ]));

    // ----------------------------------------------------------------------------

    const arraycache2 = new ArrayCache (1);

    arraycache2.append ({ 'symbol': 'BTC/USDT', 'data': 1 });
    arraycache2.append ({ 'symbol': 'BTC/USDT', 'data': 2 });

    assert (equals (arraycache2, [
        { 'symbol': 'BTC/USDT', 'data': 2 },
    ]));

    // ----------------------------------------------------------------------------

    const timestampCache = new ArrayCacheByTimestamp ();

    const ohlcv1 = [ 100, 1, 2, 3 ];
    const ohlcv2 = [ 200, 5, 6, 7 ];
    timestampCache.append (ohlcv1);
    timestampCache.append (ohlcv2);

    assert (equals (timestampCache, [ ohlcv1, ohlcv2 ]));

    const modify2 = [ 200, 10, 11, 12 ];
    timestampCache.append (modify2);

    assert (equals (timestampCache, [ ohlcv1, modify2 ]));

    // ----------------------------------------------------------------------------

    const cacheSymbolId = new ArrayCacheBySymbolById ();

    const object1 = { 'symbol': 'BTC/USDT', 'id': 'abcdef', 'i': 1 };
    const object2 = { 'symbol': 'ETH/USDT', 'id': 'qwerty', 'i': 2 };
    const object3 = { 'symbol': 'BTC/USDT', 'id': 'abcdef', 'i': 3 };
    cacheSymbolId.append (object1);
    cacheSymbolId.append (object2);
    cacheSymbolId.append (object3); // should update index 0

    assert (equals (cacheSymbolId, [ object2, object3 ]));

    // ----------------------------------------------------------------------------

    const cacheSymbolId5 = new ArrayCacheBySymbolById (5);

    for (let i = 1; i < 11; i++) {
        cacheSymbolId5.append ({
            'symbol': 'BTC/USDT',
            'id': i.toString (),
            'i': i,
        });
    }

    assert (equals (cacheSymbolId5, [
        { 'symbol': 'BTC/USDT', 'id': '6', 'i': 6 },
        { 'symbol': 'BTC/USDT', 'id': '7', 'i': 7 },
        { 'symbol': 'BTC/USDT', 'id': '8', 'i': 8 },
        { 'symbol': 'BTC/USDT', 'id': '9', 'i': 9 },
        { 'symbol': 'BTC/USDT', 'id': '10', 'i': 10 },
    ]));

    for (let i = 1; i < 11; i++) {
        cacheSymbolId5.append ({
            'symbol': 'BTC/USDT',
            'id': i.toString (),
            'i': i + 10,
        });
    }

    assert (equals (cacheSymbolId5, [
        { 'symbol': 'BTC/USDT', 'id': '6', 'i': 16 },
        { 'symbol': 'BTC/USDT', 'id': '7', 'i': 17 },
        { 'symbol': 'BTC/USDT', 'id': '8', 'i': 18 },
        { 'symbol': 'BTC/USDT', 'id': '9', 'i': 19 },
        { 'symbol': 'BTC/USDT', 'id': '10', 'i': 20 },
    ]));

    const middle = { 'symbol': 'BTC/USDT', 'id': '8', 'i': 28 };
    cacheSymbolId5.append (middle);

    assert (equals (cacheSymbolId5, [
        { 'symbol': 'BTC/USDT', 'id': '6', 'i': 16 },
        { 'symbol': 'BTC/USDT', 'id': '7', 'i': 17 },
        { 'symbol': 'BTC/USDT', 'id': '9', 'i': 19 },
        { 'symbol': 'BTC/USDT', 'id': '10', 'i': 20 },
        { 'symbol': 'BTC/USDT', 'id': '8', 'i': 28 },
    ]));

    const otherMiddle = { 'symbol': 'BTC/USDT', 'id': '7', 'i': 27 };
    cacheSymbolId5.append (otherMiddle);

    assert (equals (cacheSymbolId5, [
        { 'symbol': 'BTC/USDT', 'id': '6', 'i': 16 },
        { 'symbol': 'BTC/USDT', 'id': '9', 'i': 19 },
        { 'symbol': 'BTC/USDT', 'id': '10', 'i': 20 },
        { 'symbol': 'BTC/USDT', 'id': '8', 'i': 28 },
        { 'symbol': 'BTC/USDT', 'id': '7', 'i': 27 },
    ]));

    for (let i = 30; i < 33; i++) {
        cacheSymbolId5.append ({
            'symbol': 'BTC/USDT',
            'id': i.toString (),
            'i': i + 10,
        });
    }

    assert (equals (cacheSymbolId5, [
        { 'symbol': 'BTC/USDT', 'id': '8', 'i': 28 },
        { 'symbol': 'BTC/USDT', 'id': '7', 'i': 27 },
        { 'symbol': 'BTC/USDT', 'id': '30', 'i': 40 },
        { 'symbol': 'BTC/USDT', 'id': '31', 'i': 41 },
        { 'symbol': 'BTC/USDT', 'id': '32', 'i': 42 } ]));

    const first = { 'symbol': 'BTC/USDT', 'id': '8', 'i': 38 };
    cacheSymbolId5.append (first);

    assert (equals (cacheSymbolId5, [
        { 'symbol': 'BTC/USDT', 'id': '7', 'i': 27 },
        { 'symbol': 'BTC/USDT', 'id': '30', 'i': 40 },
        { 'symbol': 'BTC/USDT', 'id': '31', 'i': 41 },
        { 'symbol': 'BTC/USDT', 'id': '32', 'i': 42 },
        { 'symbol': 'BTC/USDT', 'id': '8', 'i': 38 },
    ]));

    const another = { 'symbol': 'BTC/USDT', 'id': '30', 'i': 50 };
    cacheSymbolId5.append (another);

    assert (equals (cacheSymbolId5, [
        { 'symbol': 'BTC/USDT', 'id': '7', 'i': 27 },
        { 'symbol': 'BTC/USDT', 'id': '31', 'i': 41 },
        { 'symbol': 'BTC/USDT', 'id': '32', 'i': 42 },
        { 'symbol': 'BTC/USDT', 'id': '8', 'i': 38 },
        { 'symbol': 'BTC/USDT', 'id': '30', 'i': 50 },
    ]));

    // ----------------------------------------------------------------------------

    // test ArrayCacheBySymbolById limit with symbol set
    let symbol = 'BTC/USDT';
    const cacheSymbolId2 = new ArrayCacheBySymbolById ();
    let initialLength = 5;
    for (let i = 0; i < initialLength; i++) {
        cacheSymbolId2.append ({
            'symbol': symbol,
            'id': i.toString (),
            'i': i,
        });
    }

    let limited = cacheSymbolId2.getLimit (symbol, undefined);

    assert (initialLength === limited);

    // ----------------------------------------------------------------------------

    const cacheSymbolId3 = new ArrayCacheBySymbolById ();
    let appendItemsLength = 3;
    for (let i = 0; i < appendItemsLength; i++) {
        cacheSymbolId3.append ({
            'symbol': symbol,
            'id': i.toString (),
            'i': i,
        });
    }
    let outsideLimit = 5;
    limited = cacheSymbolId3.getLimit (symbol, outsideLimit);

    assert (appendItemsLength === limited);

    outsideLimit = 2; // if limit < newsUpdate that should be returned
    limited = cacheSymbolId3.getLimit (symbol, outsideLimit);

    assert (outsideLimit === limited);

    // ----------------------------------------------------------------------------

    // test ArrayCacheBySymbolById limit with symbol undefined
    symbol = 'BTC/USDT';
    const cacheSymbolId4 = new ArrayCacheBySymbolById ();
    initialLength = 5;
    for (let i = 0; i < initialLength; i++) {
        cacheSymbolId4.append ({
            'symbol': symbol,
            'id': i.toString (),
            'i': i,
        });
    }

    limited = cacheSymbolId4.getLimit (undefined, undefined);

    assert (initialLength === limited);

    // ----------------------------------------------------------------------------

    const cacheSymbolId6 = new ArrayCacheBySymbolById ();
    appendItemsLength = 3;
    for (let i = 0; i < appendItemsLength; i++) {
        cacheSymbolId6.append ({
            'symbol': symbol,
            'id': i.toString (),
            'i': i,
        });
    }
    outsideLimit = 5;
    limited = cacheSymbolId6.getLimit (symbol, outsideLimit);

    assert (appendItemsLength === limited);

    outsideLimit = 2; // if limit < newsUpdate that should be returned
    limited = cacheSymbolId6.getLimit (symbol, outsideLimit);

    assert (outsideLimit === limited);

    // ----------------------------------------------------------------------------
    // test ArrayCacheBySymbolById, same order should not increase the limit

    const cacheSymbolId7 = new ArrayCacheBySymbolById ();
    symbol = 'BTC/USDT';
    const otherSymbol = 'ETH/USDT';

    cacheSymbolId7.append ({ 'symbol': symbol, 'id': 'singleId', 'i': 3 });
    cacheSymbolId7.append ({ 'symbol': symbol, 'id': 'singleId', 'i': 3 });
    cacheSymbolId7.append ({ 'symbol': otherSymbol, 'id': 'singleId', 'i': 3 });
    outsideLimit = 5;
    limited = cacheSymbolId7.getLimit (symbol, outsideLimit);
    const limited2 = cacheSymbolId7.getLimit (undefined, outsideLimit);

    assert (limited === 1);
    assert (limited2 === 2);

    // ----------------------------------------------------------------------------
    // test testLimitArrayCacheByTimestamp limit

    const timestampCache2 = new ArrayCacheByTimestamp ();

    initialLength = 5;
    for (let i = 0; i < initialLength; i++) {
        timestampCache2.append ([
            i * 10,
            i * 10,
            i * 10,
            i * 10
        ]);
    }

    limited = timestampCache2.getLimit (undefined, undefined);

    assert (initialLength === limited);

    appendItemsLength = 3;
    for (let i = 0; i < appendItemsLength; i++) {
        timestampCache2.append ([
            i * 4,
            i * 4,
            i * 4,
            i * 4
        ]);
    }
    outsideLimit = 5;
    limited = timestampCache2.getLimit (undefined, outsideLimit);

    assert (appendItemsLength === limited);

    outsideLimit = 2; // if limit < newsUpdate that should be returned
    limited = timestampCache2.getLimit (undefined, outsideLimit);

    assert (outsideLimit === limited);

    // ----------------------------------------------------------------------------
    // test ArrayCacheBySymbolById, watch all orders, same symbol and order id gets updated

    const cacheSymbolId8 = new ArrayCacheBySymbolById ();
    symbol = 'BTC/USDT';
    outsideLimit = 5;
    cacheSymbolId8.append ({ 'symbol': symbol, 'id': 'oneId', 'i': 3 }); // create first order
    cacheSymbolId8.getLimit (undefined, outsideLimit); // watch all orders
    cacheSymbolId8.append ({ 'symbol': symbol, 'id': 'oneId', 'i': 4 }); // first order is closed
    cacheSymbolId8.getLimit (undefined, outsideLimit); // watch all orders
    cacheSymbolId8.append ({ 'symbol': symbol, 'id': 'twoId', 'i': 5 }); // create second order
    cacheSymbolId8.getLimit (undefined, outsideLimit); // watch all orders
    cacheSymbolId8.append ({ 'symbol': symbol, 'id': 'twoId', 'i': 6 }); // second order is closed
    limited = cacheSymbolId8.getLimit (undefined, outsideLimit); // watch all orders
    assert (limited === 1); // one new update

    // ----------------------------------------------------------------------------
    // test ArrayCacheBySymbolById, watch all orders, and watchOrders (symbol) work independently

    const cacheSymbolId9 = new ArrayCacheBySymbolById ();
    symbol = 'BTC/USDT';
    let symbol2 = 'ETH/USDT';

    outsideLimit = 5;
    cacheSymbolId9.append ({ 'symbol': symbol, 'id': 'one', 'i': 1 }); // create first order
    cacheSymbolId9.append ({ 'symbol': symbol2, 'id': 'two', 'i': 1 }); // create second order
    assert (cacheSymbolId9.getLimit (undefined, outsideLimit) === 2); // watch all orders
    assert (cacheSymbolId9.getLimit (symbol, outsideLimit) === 1); // watch by symbol
    cacheSymbolId9.append ({ 'symbol': symbol, 'id': 'one', 'i': 2 }); // update first order
    cacheSymbolId9.append ({ 'symbol': symbol2, 'id': 'two', 'i': 2 }); // update second order
    assert (cacheSymbolId9.getLimit (symbol, outsideLimit) === 1); // watch by symbol
    assert (cacheSymbolId9.getLimit (undefined, outsideLimit) === 2); // watch all orders
    cacheSymbolId9.append ({ 'symbol': symbol2, 'id': 'two', 'i': 3 }); // update second order
    cacheSymbolId9.append ({ 'symbol': symbol2, 'id': 'three', 'i': 3 }); // create third order
    assert (cacheSymbolId9.getLimit (undefined, outsideLimit) === 2); // watch all orders

    // ----------------------------------------------------------------------------
    // test ArrayCacheBySymbolBySide, watch all positions, same symbol and side id gets updated

    const cacheSymbolSide = new ArrayCacheBySymbolBySide ();
    symbol = 'BTC/USDT';
    outsideLimit = 5;
    cacheSymbolSide.append ({ 'symbol': symbol, 'side': 'short', 'contracts': 1 }); // create first position
    cacheSymbolSide.append ({ 'symbol': symbol, 'side': 'short', 'contracts': 0 }); // first position is closed
    assert (cacheSymbolSide.getLimit (symbol, outsideLimit) === 1); // limit position
    cacheSymbolSide.append ({ 'symbol': symbol, 'side': 'short', 'contracts': 1 }); // create first position
    assert (cacheSymbolSide.getLimit (symbol, outsideLimit) === 1); // watch all positions

    // ----------------------------------------------------------------------------
    // test ArrayCacheBySymbolBySide, watch all positions, same symbol and side id gets updated

    const cacheSymbolSide2 = new ArrayCacheBySymbolBySide ();
    symbol = 'BTC/USDT';
    outsideLimit = 5;
    cacheSymbolSide2.append ({ 'symbol': symbol, 'side': 'short', 'contracts': 1 }); // create first position
    assert (cacheSymbolSide2.getLimit (undefined, outsideLimit) === 1); // watch all positions
    cacheSymbolSide2.append ({ 'symbol': symbol, 'side': 'short', 'contracts': 0 }); // first position is closed
    assert (cacheSymbolSide2.getLimit (undefined, outsideLimit) === 1); // watch all positions
    cacheSymbolSide2.append ({ 'symbol': symbol, 'side': 'long', 'contracts': 3 }); // create second position
    assert (cacheSymbolSide2.getLimit (undefined, outsideLimit) === 1); // watch all positions
    cacheSymbolSide2.append ({ 'symbol': symbol, 'side': 'long', 'contracts': 2 }); // second position is reduced
    cacheSymbolSide2.append ({ 'symbol': symbol, 'side': 'long', 'contracts': 1 }); // second position is reduced
    assert (cacheSymbolSide2.getLimit (undefined, outsideLimit) === 1); // watch all orders

    // ----------------------------------------------------------------------------
    // test ArrayCacheBySymbolBySide, watchPositions, and watchPosition (symbol) work independently

    const cacheSymbolSide3 = new ArrayCacheBySymbolBySide ();
    symbol = 'BTC/USDT';
    symbol2 = 'ETH/USDT';

    cacheSymbolSide3.append ({ 'symbol': symbol, 'side': 'short', 'contracts': 1 }); // create first position
    cacheSymbolSide3.append ({ 'symbol': symbol2, 'side': 'long', 'contracts': 1 }); // create second position
    assert (cacheSymbolSide3.getLimit (undefined, outsideLimit) === 2); // watch all positions
    assert (cacheSymbolSide3.getLimit (symbol, outsideLimit) === 1); // watch by symbol
    cacheSymbolSide3.append ({ 'symbol': symbol, 'side': 'short', 'contracts': 2 }); // update first position
    cacheSymbolSide3.append ({ 'symbol': symbol2, 'side': 'long', 'contracts': 2 }); // update second position
    assert (cacheSymbolSide3.getLimit (symbol, outsideLimit) === 1); // watch by symbol
    assert (cacheSymbolSide3.getLimit (undefined, outsideLimit) === 2); // watch all positions
    cacheSymbolSide3.append ({ 'symbol': symbol2, 'side': 'long', 'contracts': 3 }); // update second position
    assert (cacheSymbolSide3.getLimit (undefined, outsideLimit) === 1); // watch all positions

    // ----------------------------------------------------------------------------
    // test ArrayCacheBySymbolBySide, watchPositions does not override

    const cacheSymbolSide4 = new ArrayCacheBySymbolBySide ();
    symbol = 'BTC/USDT';
    symbol2 = 'ETH/USDT';
    const symbol3 = 'XRP/USDT';

    cacheSymbolSide4.append ({ 'symbol': symbol, 'side': 'long', 'contracts': 1 }); // create first position
    cacheSymbolSide4.append ({ 'symbol': symbol2, 'side': 'long', 'contracts': 2 }); // create second position
    cacheSymbolSide4.append ({ 'symbol': symbol3, 'side': 'long', 'contracts': 3 }); // create short position
    assert (equals (cacheSymbolSide4, [
        { 'symbol': symbol, 'side': 'long', 'contracts': 1 },
        { 'symbol': symbol2, 'side': 'long', 'contracts': 2 },
        { 'symbol': symbol3, 'side': 'long', 'contracts': 3 },
    ]));
    cacheSymbolSide4.append ({ 'symbol': symbol2, 'side': 'long', 'contracts': 4 }); // update first position
    assert (equals (cacheSymbolSide4, [
        { 'symbol': symbol, 'side': 'long', 'contracts': 1 },
        { 'symbol': symbol3, 'side': 'long', 'contracts': 3 },
        { 'symbol': symbol2, 'side': 'long', 'contracts': 4 },
    ]));
    const arrayLength = cacheSymbolSide4.length;
    assert (arrayLength === 3);

    // ----------------------------------------------------------------------------
    // test clear () really resets ArrayCacheBySymbolById - the hashmap used to keep
    // claiming the cleared ids, so re-appending them merged into orphaned references
    // and findIndex returned -1, making splice (-1, 1) drop an unrelated row

    const cacheClearById = new ArrayCacheBySymbolById ();
    cacheClearById.append ({ 'symbol': 'BTC/USDT', 'id': 'a', 'i': 1 });
    cacheClearById.append ({ 'symbol': 'BTC/USDT', 'id': 'b', 'i': 2 });
    cacheClearById.clear ();

    assert (cacheClearById.length === 0);
    assert (cacheClearById.getLimit (undefined, 10) === 0); // no phantom updates

    cacheClearById.append ({ 'symbol': 'BTC/USDT', 'id': 'a', 'i': 3 });
    cacheClearById.append ({ 'symbol': 'BTC/USDT', 'id': 'b', 'i': 4 });

    assert (equals (cacheClearById, [
        { 'symbol': 'BTC/USDT', 'id': 'a', 'i': 3 },
        { 'symbol': 'BTC/USDT', 'id': 'b', 'i': 4 },
    ]));

    // ----------------------------------------------------------------------------
    // test clear () really resets ArrayCacheByTimestamp - a re-appended timestamp
    // used to merge into a reference that was no longer in the array, so the candle
    // was silently dropped and the cache stayed empty

    const cacheClearTimestamp = new ArrayCacheByTimestamp ();
    cacheClearTimestamp.append ([ 100, 1, 2, 3 ]);
    cacheClearTimestamp.append ([ 200, 4, 5, 6 ]);
    cacheClearTimestamp.clear ();

    assert (cacheClearTimestamp.length === 0);
    assert (cacheClearTimestamp.getLimit (undefined, 10) === 0); // no phantom updates

    cacheClearTimestamp.append ([ 100, 7, 8, 9 ]);

    assert (equals (cacheClearTimestamp, [ [ 100, 7, 8, 9 ] ]));

    // ----------------------------------------------------------------------------
    // test clear () really resets ArrayCacheBySymbolBySide

    const cacheClearBySide = new ArrayCacheBySymbolBySide ();
    cacheClearBySide.append ({ 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 1 });
    cacheClearBySide.append ({ 'symbol': 'ETH/USDT', 'side': 'long', 'contracts': 2 });
    cacheClearBySide.clear ();

    const clearedBySideLength = cacheClearBySide.length;
    assert (clearedBySideLength === 0);

    cacheClearBySide.append ({ 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 3 });
    cacheClearBySide.append ({ 'symbol': 'ETH/USDT', 'side': 'long', 'contracts': 4 });

    const reappendedBySideLength = cacheClearBySide.length;
    assert (reappendedBySideLength === 2);
    assert (equals (cacheClearBySide, [
        { 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 3 },
        { 'symbol': 'ETH/USDT', 'side': 'long', 'contracts': 4 },
    ]));

    // ----------------------------------------------------------------------------
    // test a falsy maxSize means unbounded, it must not swallow rows

    const cacheUnbounded = new ArrayCache (0);
    cacheUnbounded.append ({ 'symbol': 'BTC/USDT', 'data': 1 });
    cacheUnbounded.append ({ 'symbol': 'BTC/USDT', 'data': 2 });
    cacheUnbounded.append ({ 'symbol': 'BTC/USDT', 'data': 3 });

    assert (cacheUnbounded.length === 3);

    // ----------------------------------------------------------------------------
    // test a keyed update MERGES fields instead of replacing the row - a partial
    // order delta must not drop the fields it does not mention

    const cachePartial = new ArrayCacheBySymbolById ();
    cachePartial.append ({ 'symbol': 'BTC/USDT', 'id': 'a1', 'status': 'open', 'amount': 5, 'fee': 7 });
    cachePartial.append ({ 'symbol': 'BTC/USDT', 'id': 'a1', 'status': 'closed' });

    assert (cachePartial.length === 1);
    assert (equals (cachePartial, [
        { 'symbol': 'BTC/USDT', 'id': 'a1', 'status': 'closed', 'amount': 5, 'fee': 7 },
    ]));

    // ----------------------------------------------------------------------------
    // test the symbol and the id are matched as two separate fields - concatenating
    // them makes ('BTC/USDT1', '2') collide with ('BTC/USDT', '12')

    const cacheColliding = new ArrayCacheBySymbolById ();
    cacheColliding.append ({ 'symbol': 'BTC/USDT1', 'id': '2', 'i': 1 });
    cacheColliding.append ({ 'symbol': 'BTC/USDT', 'id': '12', 'i': 2 });

    assert (cacheColliding.length === 2);
    assert (equals (cacheColliding, [
        { 'symbol': 'BTC/USDT1', 'id': '2', 'i': 1 },
        { 'symbol': 'BTC/USDT', 'id': '12', 'i': 2 },
    ]));

    // ----------------------------------------------------------------------------
    // test two symbols may share one order id - matching on the id alone splices
    // out the wrong row, so assert the positional contents and not just the count

    const cacheSharedId = new ArrayCacheBySymbolById ();
    cacheSharedId.append ({ 'symbol': 'BTC/USDT', 'id': 'shared', 'i': 1 });
    cacheSharedId.append ({ 'symbol': 'ETH/USDT', 'id': 'shared', 'i': 2 });
    cacheSharedId.append ({ 'symbol': 'BTC/USDT', 'id': 'shared', 'i': 3 });

    assert (equals (cacheSharedId, [
        { 'symbol': 'ETH/USDT', 'id': 'shared', 'i': 2 },
        { 'symbol': 'BTC/USDT', 'id': 'shared', 'i': 3 },
    ]));

    // ----------------------------------------------------------------------------
    // test ArrayCacheByTimestamp eviction. Re-appending an evicted timestamp must
    // create a fresh row at the end, which proves the hashmap entry went away with
    // the evicted candle instead of leaking

    const cacheTimestampLimited = new ArrayCacheByTimestamp (3);

    for (let i = 1; i < 7; i++) {
        cacheTimestampLimited.append ([ i * 100, i, i, i ]);
    }

    assert (equals (cacheTimestampLimited, [
        [ 400, 4, 4, 4 ],
        [ 500, 5, 5, 5 ],
        [ 600, 6, 6, 6 ],
    ]));

    cacheTimestampLimited.append ([ 100, 9, 9, 9 ]);

    assert (equals (cacheTimestampLimited, [
        [ 500, 5, 5, 5 ],
        [ 600, 6, 6, 6 ],
        [ 100, 9, 9, 9 ],
    ]));

    // ----------------------------------------------------------------------------
    // test a shorter OHLCV update does not leave a stale tail behind - merging
    // [ 100, 9, 9 ] onto [ 100, 1, 2, 3, 4, 5 ] used to yield [ 100, 9, 9, 3, 4, 5 ]

    const cacheShortOhlcv = new ArrayCacheByTimestamp ();
    cacheShortOhlcv.append ([ 100, 1, 2, 3, 4, 5 ]);
    cacheShortOhlcv.append ([ 100, 9, 9 ]);

    assert (cacheShortOhlcv.length === 1);
    assert (equals (cacheShortOhlcv, [ [ 100, 9, 9 ] ]));

    // ----------------------------------------------------------------------------
    // test ArrayCacheByOutcomeById keys the first nesting level on the outcome and
    // not on the symbol - prediction markets stream several outcomes of the same
    // market, so a symbol-keyed lookup would merge two distinct outcomes that
    // happen to share one order id into a single row

    const cacheByOutcome = new ArrayCacheByOutcomeById ();
    cacheByOutcome.append ({ 'symbol': 'TRUMP-2024', 'outcome': 'yes', 'id': 'o1', 'i': 1 });
    cacheByOutcome.append ({ 'symbol': 'TRUMP-2024', 'outcome': 'no', 'id': 'o1', 'i': 2 });
    cacheByOutcome.append ({ 'symbol': 'TRUMP-2024', 'outcome': 'yes', 'id': 'o1', 'i': 3 });

    assert (equals (cacheByOutcome, [
        { 'symbol': 'TRUMP-2024', 'outcome': 'no', 'id': 'o1', 'i': 2 },
        { 'symbol': 'TRUMP-2024', 'outcome': 'yes', 'id': 'o1', 'i': 3 },
    ]));

    // ----------------------------------------------------------------------------
    // test a numeric id is matched the same way a string one is - exchanges do send
    // integer order ids, and the lookup must neither throw nor miss and append a
    // duplicate row instead of merging the update in

    const cacheNumericId = new ArrayCacheBySymbolById ();
    cacheNumericId.append ({ 'symbol': 'BTC/USDT', 'id': 1, 'status': 'open', 'amount': 5 });
    cacheNumericId.append ({ 'symbol': 'BTC/USDT', 'id': 1, 'status': 'closed' });

    assert (cacheNumericId.length === 1);
    assert (equals (cacheNumericId, [
        { 'symbol': 'BTC/USDT', 'id': 1, 'status': 'closed', 'amount': 5 },
    ]));

    // ----------------------------------------------------------------------------
    // test eviction removes the emptied outer bucket too - a stream of short-lived
    // symbols used to leak one empty object per symbol into the hashmap forever,
    // so the map grew without bound even though the array stayed at maxSize

    const cacheEvictBuckets = new ArrayCacheBySymbolById (3);

    for (let i = 0; i < 10; i++) {
        cacheEvictBuckets.append ({ 'symbol': 'S' + i.toString () + '/USDT', 'id': 'x', 'i': i });
    }

    const evictedLength = cacheEvictBuckets.length;
    assert (evictedLength === 3);
    const bucketKeys = Object.keys (cacheEvictBuckets.hashmap);
    const bucketCount = bucketKeys.length;
    assert (bucketCount === 3); // no empty leftover buckets

    // ----------------------------------------------------------------------------
    // test the symbol-scoped and the global getLimit scopes count independently -
    // deriving the global count from the symbol-scoped seen set double-counts an
    // id that updates again after a symbol poll

    const cacheTwoScopes = new ArrayCacheBySymbolById ();
    cacheTwoScopes.append ({ 'symbol': 'BTC/USDT', 'id': 'a', 'i': 1 });
    cacheTwoScopes.append ({ 'symbol': 'BTC/USDT', 'id': 'b', 'i': 2 });

    const symbolScopeFirst = cacheTwoScopes.getLimit ('BTC/USDT', 100);
    assert (symbolScopeFirst === 2);

    cacheTwoScopes.append ({ 'symbol': 'BTC/USDT', 'id': 'a', 'i': 3 });

    const globalScope = cacheTwoScopes.getLimit (undefined, 100);
    assert (globalScope === 2); // distinct ids a and b since no global poll happened - id a must not double-count

    const symbolScopeSecond = cacheTwoScopes.getLimit ('BTC/USDT', 100);
    assert (symbolScopeSecond === 1); // id a since the last symbol-scoped poll

    // the inverse direction: a global poll (and the append that fires its
    // deferred reset) must not erase the symbol scope's window
    cacheTwoScopes.append ({ 'symbol': 'BTC/USDT', 'id': 'd', 'i': 4 });
    cacheTwoScopes.append ({ 'symbol': 'BTC/USDT', 'id': 'e', 'i': 5 });
    const globalScopeSecond = cacheTwoScopes.getLimit (undefined, 100);
    assert (globalScopeSecond === 2); // ids d and e since the first global poll - id a was consumed by it
    cacheTwoScopes.append ({ 'symbol': 'BTC/USDT', 'id': 'd', 'i': 6 });
    const symbolScopeThird = cacheTwoScopes.getLimit ('BTC/USDT', 100);
    assert (symbolScopeThird === 2); // ids d, e since the last symbol poll - the global poll in between must not reset this window

    // ----------------------------------------------------------------------------
    // the BySide twin of the two-scope case, covering both directions

    const sideTwoScopes = new ArrayCacheBySymbolBySide ();
    sideTwoScopes.append ({ 'symbol': 'BTC/USDT:USDT', 'side': 'long', 'contracts': 1 });
    sideTwoScopes.append ({ 'symbol': 'BTC/USDT:USDT', 'side': 'short', 'contracts': 1 });
    const sideSymbolFirst = sideTwoScopes.getLimit ('BTC/USDT:USDT', 100);
    assert (sideSymbolFirst === 2);
    sideTwoScopes.append ({ 'symbol': 'BTC/USDT:USDT', 'side': 'long', 'contracts': 2 });
    const sideGlobal = sideTwoScopes.getLimit (undefined, 100);
    assert (sideGlobal === 2); // long and short distinct since no global poll - the re-updated long must not double-count
    sideTwoScopes.append ({ 'symbol': 'BTC/USDT:USDT', 'side': 'short', 'contracts': 2 });
    const sideSymbolSecond = sideTwoScopes.getLimit ('BTC/USDT:USDT', 100);
    assert (sideSymbolSecond === 2); // long and short since the last symbol poll - the global poll must not reset this window

    // ----------------------------------------------------------------------------
    // eviction bounds the seen scopes: an id evicted by maxSize leaves both seen
    // sets, so the counts mean distinct ids within the retained window - exactly
    // what a consumer can slice - and single-scope pollers stay bounded

    const cacheEvictSeen = new ArrayCacheBySymbolById (2);
    cacheEvictSeen.append ({ 'symbol': 'BTC/USDT', 'id': 'a', 'i': 1 });
    cacheEvictSeen.append ({ 'symbol': 'BTC/USDT', 'id': 'b', 'i': 2 });
    cacheEvictSeen.append ({ 'symbol': 'BTC/USDT', 'id': 'c', 'i': 3 }); // evicts id a
    const evictSymbolCount = cacheEvictSeen.getLimit ('BTC/USDT', 100);
    assert (evictSymbolCount === 2); // ids b and c - the evicted id a no longer counts
    cacheEvictSeen.append ({ 'symbol': 'BTC/USDT', 'id': 'd', 'i': 4 }); // evicts id b
    const evictGlobalCount = cacheEvictSeen.getLimit (undefined, 100);
    assert (evictGlobalCount === 2); // ids c and d - the counts track distinct ids within the retained window in both scopes
    // ----------------------------------------------------------------------------
    // updating the newest (tail-most) order merges fields in place without reordering or double-counting
    const cacheTailUpdate = new ArrayCacheBySymbolById (4);
    cacheTailUpdate.append ({ 'symbol': 'BTC/USDT', 'id': 'o1', 'status': 'open', 'amount': 1, 'fee': 10 });
    cacheTailUpdate.append ({ 'symbol': 'ETH/USDT', 'id': 'o2', 'status': 'open', 'amount': 2, 'fee': 20 });
    cacheTailUpdate.append ({ 'symbol': 'BTC/USDT', 'id': 'o3', 'status': 'open', 'amount': 3, 'fee': 30 });
    cacheTailUpdate.append ({ 'symbol': 'BTC/USDT', 'id': 'o3', 'status': 'partially_filled', 'filled': 1 });
    const tailLen1 = cacheTailUpdate.length;
    assert (tailLen1 === 3);
    assert (equals (cacheTailUpdate, [
        { 'symbol': 'BTC/USDT', 'id': 'o1', 'status': 'open', 'amount': 1, 'fee': 10 },
        { 'symbol': 'ETH/USDT', 'id': 'o2', 'status': 'open', 'amount': 2, 'fee': 20 },
        { 'symbol': 'BTC/USDT', 'id': 'o3', 'status': 'partially_filled', 'amount': 3, 'fee': 30, 'filled': 1 },
    ]));
    cacheTailUpdate.append ({ 'symbol': 'BTC/USDT', 'id': 'o3', 'status': 'closed', 'filled': 3 });
    const tailLen2 = cacheTailUpdate.length;
    assert (tailLen2 === 3);
    assert (equals (cacheTailUpdate, [
        { 'symbol': 'BTC/USDT', 'id': 'o1', 'status': 'open', 'amount': 1, 'fee': 10 },
        { 'symbol': 'ETH/USDT', 'id': 'o2', 'status': 'open', 'amount': 2, 'fee': 20 },
        { 'symbol': 'BTC/USDT', 'id': 'o3', 'status': 'closed', 'amount': 3, 'fee': 30, 'filled': 3 },
    ]));
    const tailSymLimit1 = cacheTailUpdate.getLimit ('BTC/USDT', undefined);
    assert (tailSymLimit1 === 2);
    const tailAllLimit1 = cacheTailUpdate.getLimit (undefined, undefined);
    assert (tailAllLimit1 === 3);
    cacheTailUpdate.append ({ 'symbol': 'BTC/USDT', 'id': 'o3', 'note': 'final1' });
    cacheTailUpdate.append ({ 'symbol': 'BTC/USDT', 'id': 'o3', 'note': 'final2' });
    const tailLen3 = cacheTailUpdate.length;
    assert (tailLen3 === 3);
    assert (equals (cacheTailUpdate, [
        { 'symbol': 'BTC/USDT', 'id': 'o1', 'status': 'open', 'amount': 1, 'fee': 10 },
        { 'symbol': 'ETH/USDT', 'id': 'o2', 'status': 'open', 'amount': 2, 'fee': 20 },
        { 'symbol': 'BTC/USDT', 'id': 'o3', 'status': 'closed', 'amount': 3, 'fee': 30, 'filled': 3, 'note': 'final2' },
    ]));
    const tailSymLimit2 = cacheTailUpdate.getLimit ('BTC/USDT', undefined);
    assert (tailSymLimit2 === 1);
    const tailAllLimit2 = cacheTailUpdate.getLimit (undefined, undefined);
    assert (tailAllLimit2 === 1);
    // tail-most update at maxSize must not evict the oldest row
    cacheTailUpdate.append ({ 'symbol': 'XRP/USDT', 'id': 'o4', 'status': 'open', 'amount': 4 });
    cacheTailUpdate.append ({ 'symbol': 'XRP/USDT', 'id': 'o4', 'status': 'closed' });
    const tailLenAtMax = cacheTailUpdate.length;
    assert (tailLenAtMax === 4);
    assert (equals (cacheTailUpdate, [
        { 'symbol': 'BTC/USDT', 'id': 'o1', 'status': 'open', 'amount': 1, 'fee': 10 },
        { 'symbol': 'ETH/USDT', 'id': 'o2', 'status': 'open', 'amount': 2, 'fee': 20 },
        { 'symbol': 'BTC/USDT', 'id': 'o3', 'status': 'closed', 'amount': 3, 'fee': 30, 'filled': 3, 'note': 'final2' },
        { 'symbol': 'XRP/USDT', 'id': 'o4', 'status': 'closed', 'amount': 4 },
    ]));
    // single-slot cache: update is simultaneously oldest and newest at maxSize=1
    const cacheSizeOne = new ArrayCacheBySymbolById (1);
    cacheSizeOne.append ({ 'symbol': 'BTC/USDT', 'id': 'solo', 'status': 'open', 'amount': 5 });
    cacheSizeOne.append ({ 'symbol': 'BTC/USDT', 'id': 'solo', 'status': 'closed' });
    const sizeOneLen = cacheSizeOne.length;
    assert (sizeOneLen === 1);
    assert (equals (cacheSizeOne, [
        { 'symbol': 'BTC/USDT', 'id': 'solo', 'status': 'closed', 'amount': 5 },
    ]));
    const sizeOneSymLimit = cacheSizeOne.getLimit ('BTC/USDT', undefined);
    assert (sizeOneSymLimit === 1);
    const sizeOneAllLimit = cacheSizeOne.getLimit (undefined, undefined);
    assert (sizeOneAllLimit === 1);
    // ----------------------------------------------------------------------------
    // updating middle and oldest orders moves only the updated row to the tail (below and at maxSize)
    const cacheMoveBelowMax = new ArrayCacheBySymbolById (6);
    cacheMoveBelowMax.append ({ 'symbol': 'BTC/USDT', 'id': '1', 'v': 1, 'keep': 'k1' });
    cacheMoveBelowMax.append ({ 'symbol': 'BTC/USDT', 'id': '2', 'v': 2, 'keep': 'k2' });
    cacheMoveBelowMax.append ({ 'symbol': 'ETH/USDT', 'id': '3', 'v': 3, 'keep': 'k3' });
    cacheMoveBelowMax.append ({ 'symbol': 'BTC/USDT', 'id': '4', 'v': 4, 'keep': 'k4' });
    cacheMoveBelowMax.append ({ 'symbol': 'BTC/USDT', 'id': '2', 'v': 20 });
    const belowMaxLen1 = cacheMoveBelowMax.length;
    assert (belowMaxLen1 === 4);
    assert (equals (cacheMoveBelowMax, [
        { 'symbol': 'BTC/USDT', 'id': '1', 'v': 1, 'keep': 'k1' },
        { 'symbol': 'ETH/USDT', 'id': '3', 'v': 3, 'keep': 'k3' },
        { 'symbol': 'BTC/USDT', 'id': '4', 'v': 4, 'keep': 'k4' },
        { 'symbol': 'BTC/USDT', 'id': '2', 'v': 20, 'keep': 'k2' },
    ]));
    cacheMoveBelowMax.append ({ 'symbol': 'BTC/USDT', 'id': '1', 'v': 10 });
    const belowMaxLen2 = cacheMoveBelowMax.length;
    assert (belowMaxLen2 === 4);
    assert (equals (cacheMoveBelowMax, [
        { 'symbol': 'ETH/USDT', 'id': '3', 'v': 3, 'keep': 'k3' },
        { 'symbol': 'BTC/USDT', 'id': '4', 'v': 4, 'keep': 'k4' },
        { 'symbol': 'BTC/USDT', 'id': '2', 'v': 20, 'keep': 'k2' },
        { 'symbol': 'BTC/USDT', 'id': '1', 'v': 10, 'keep': 'k1' },
    ]));
    const belowMaxSymLimit = cacheMoveBelowMax.getLimit ('BTC/USDT', undefined);
    assert (belowMaxSymLimit === 3);
    const belowMaxAllLimit = cacheMoveBelowMax.getLimit (undefined, undefined);
    assert (belowMaxAllLimit === 4);
    // same transitions at maxSize: updates must never evict the oldest row
    const cacheMoveAtMax = new ArrayCacheBySymbolById (4);
    cacheMoveAtMax.append ({ 'symbol': 'BTC/USDT', 'id': '1', 'v': 1, 'tag': 't1' });
    cacheMoveAtMax.append ({ 'symbol': 'ETH/USDT', 'id': '2', 'v': 2, 'tag': 't2' });
    cacheMoveAtMax.append ({ 'symbol': 'BTC/USDT', 'id': '3', 'v': 3, 'tag': 't3' });
    cacheMoveAtMax.append ({ 'symbol': 'ETH/USDT', 'id': '4', 'v': 4, 'tag': 't4' });
    cacheMoveAtMax.append ({ 'symbol': 'ETH/USDT', 'id': '4', 'v': 40 });
    const atMaxLen1 = cacheMoveAtMax.length;
    assert (atMaxLen1 === 4);
    assert (equals (cacheMoveAtMax, [
        { 'symbol': 'BTC/USDT', 'id': '1', 'v': 1, 'tag': 't1' },
        { 'symbol': 'ETH/USDT', 'id': '2', 'v': 2, 'tag': 't2' },
        { 'symbol': 'BTC/USDT', 'id': '3', 'v': 3, 'tag': 't3' },
        { 'symbol': 'ETH/USDT', 'id': '4', 'v': 40, 'tag': 't4' },
    ]));
    cacheMoveAtMax.append ({ 'symbol': 'ETH/USDT', 'id': '2', 'v': 20 });
    const atMaxLen2 = cacheMoveAtMax.length;
    assert (atMaxLen2 === 4);
    assert (equals (cacheMoveAtMax, [
        { 'symbol': 'BTC/USDT', 'id': '1', 'v': 1, 'tag': 't1' },
        { 'symbol': 'BTC/USDT', 'id': '3', 'v': 3, 'tag': 't3' },
        { 'symbol': 'ETH/USDT', 'id': '4', 'v': 40, 'tag': 't4' },
        { 'symbol': 'ETH/USDT', 'id': '2', 'v': 20, 'tag': 't2' },
    ]));
    cacheMoveAtMax.append ({ 'symbol': 'BTC/USDT', 'id': '1', 'v': 10 });
    const atMaxLen3 = cacheMoveAtMax.length;
    assert (atMaxLen3 === 4);
    assert (equals (cacheMoveAtMax, [
        { 'symbol': 'BTC/USDT', 'id': '3', 'v': 3, 'tag': 't3' },
        { 'symbol': 'ETH/USDT', 'id': '4', 'v': 40, 'tag': 't4' },
        { 'symbol': 'ETH/USDT', 'id': '2', 'v': 20, 'tag': 't2' },
        { 'symbol': 'BTC/USDT', 'id': '1', 'v': 10, 'tag': 't1' },
    ]));
    const atMaxBtcLimit = cacheMoveAtMax.getLimit ('BTC/USDT', undefined);
    assert (atMaxBtcLimit === 2);
    const atMaxEthLimit = cacheMoveAtMax.getLimit ('ETH/USDT', undefined);
    assert (atMaxEthLimit === 2);
    const atMaxAllLimit = cacheMoveAtMax.getLimit (undefined, undefined);
    assert (atMaxAllLimit === 4);
    // ----------------------------------------------------------------------------
    // full bounded lifecycle past maxSize: updates, wrap-around eviction, re-insert, bucket cleanup, scopes
    const cacheLifecycle = new ArrayCacheBySymbolById (3);
    cacheLifecycle.append ({ 'symbol': 'BTC/USDT', 'id': 'b1', 'v': 1, 'orig': 'b1' });
    cacheLifecycle.append ({ 'symbol': 'ETH/USDT', 'id': 'e1', 'v': 2, 'orig': 'e1' });
    cacheLifecycle.append ({ 'symbol': 'SOL/USDT', 'id': 's1', 'v': 3, 'orig': 's1' });
    cacheLifecycle.append ({ 'symbol': 'SOL/USDT', 'id': 's1', 'v': 30 });
    cacheLifecycle.append ({ 'symbol': 'ETH/USDT', 'id': 'e1', 'v': 20 });
    cacheLifecycle.append ({ 'symbol': 'BTC/USDT', 'id': 'b1', 'v': 10 });
    assert (equals (cacheLifecycle, [
        { 'symbol': 'SOL/USDT', 'id': 's1', 'v': 30, 'orig': 's1' },
        { 'symbol': 'ETH/USDT', 'id': 'e1', 'v': 20, 'orig': 'e1' },
        { 'symbol': 'BTC/USDT', 'id': 'b1', 'v': 10, 'orig': 'b1' },
    ]));
    const lcBtcBeforeEvict = cacheLifecycle.getLimit ('BTC/USDT', undefined);
    assert (lcBtcBeforeEvict === 1);
    // inserting a new symbol evicts oldest (SOL/USDT, s1) and drops its emptied outer bucket
    cacheLifecycle.append ({ 'symbol': 'XRP/USDT', 'id': 'x1', 'v': 4, 'orig': 'x1' });
    const lcLen1 = cacheLifecycle.length;
    assert (lcLen1 === 3);
    assert (equals (cacheLifecycle, [
        { 'symbol': 'ETH/USDT', 'id': 'e1', 'v': 20, 'orig': 'e1' },
        { 'symbol': 'BTC/USDT', 'id': 'b1', 'v': 10, 'orig': 'b1' },
        { 'symbol': 'XRP/USDT', 'id': 'x1', 'v': 4, 'orig': 'x1' },
    ]));
    const lcKeys1 = Object.keys (cacheLifecycle.hashmap);
    const lcBucketCount1 = lcKeys1.length;
    assert (lcBucketCount1 === 3);
    const lcSolAfterEvict = cacheLifecycle.getLimit ('SOL/USDT', undefined);
    assert (lcSolAfterEvict === 0);
    const lcXrpAfterEvict = cacheLifecycle.getLimit ('XRP/USDT', undefined);
    assert (lcXrpAfterEvict === 1);
    const lcAllAfterEvict = cacheLifecycle.getLimit (undefined, undefined);
    assert (lcAllAfterEvict === 3);
    const lcEthBeforeReinsert = cacheLifecycle.getLimit ('ETH/USDT', undefined);
    assert (lcEthBeforeReinsert === 1);
    // re-inserting previously evicted (SOL/USDT, s1) creates a fresh row without stale fields and evicts ETH/USDT
    cacheLifecycle.append ({ 'symbol': 'SOL/USDT', 'id': 's1', 'v': 300 });
    const lcLen2 = cacheLifecycle.length;
    assert (lcLen2 === 3);
    assert (equals (cacheLifecycle, [
        { 'symbol': 'BTC/USDT', 'id': 'b1', 'v': 10, 'orig': 'b1' },
        { 'symbol': 'XRP/USDT', 'id': 'x1', 'v': 4, 'orig': 'x1' },
        { 'symbol': 'SOL/USDT', 'id': 's1', 'v': 300 },
    ]));
    const lcKeys2 = Object.keys (cacheLifecycle.hashmap);
    const lcBucketCount2 = lcKeys2.length;
    assert (lcBucketCount2 === 3);
    const lcSolReinserted = cacheLifecycle.getLimit ('SOL/USDT', undefined);
    assert (lcSolReinserted === 1);
    const lcEthEvicted = cacheLifecycle.getLimit ('ETH/USDT', undefined);
    assert (lcEthEvicted === 0);
    const lcAllAfterReinsert = cacheLifecycle.getLimit (undefined, undefined);
    assert (lcAllAfterReinsert === 1);
    // updating surviving oldest row after wrap-around eviction moves it to tail without evicting
    cacheLifecycle.append ({ 'symbol': 'BTC/USDT', 'id': 'b1', 'v': 100 });
    const lcLen3 = cacheLifecycle.length;
    assert (lcLen3 === 3);
    assert (equals (cacheLifecycle, [
        { 'symbol': 'XRP/USDT', 'id': 'x1', 'v': 4, 'orig': 'x1' },
        { 'symbol': 'SOL/USDT', 'id': 's1', 'v': 300 },
        { 'symbol': 'BTC/USDT', 'id': 'b1', 'v': 100, 'orig': 'b1' },
    ]));
    const lcBtcFinal = cacheLifecycle.getLimit ('BTC/USDT', undefined);
    assert (lcBtcFinal === 1);
    const lcAllFinal = cacheLifecycle.getLimit (undefined, undefined);
    assert (lcAllFinal === 1);
    // evicting one of two ids for a symbol keeps the outer bucket and decrements symbol seen count
    const cachePartialBucket = new ArrayCacheBySymbolById (3);
    cachePartialBucket.append ({ 'symbol': 'BTC/USDT', 'id': 'b1', 'v': 1 });
    cachePartialBucket.append ({ 'symbol': 'BTC/USDT', 'id': 'b2', 'v': 2 });
    cachePartialBucket.append ({ 'symbol': 'ETH/USDT', 'id': 'e1', 'v': 3 });
    cachePartialBucket.append ({ 'symbol': 'SOL/USDT', 'id': 's1', 'v': 4 });
    const pbLen1 = cachePartialBucket.length;
    assert (pbLen1 === 3);
    const pbKeys1 = Object.keys (cachePartialBucket.hashmap);
    const pbBucketCount1 = pbKeys1.length;
    assert (pbBucketCount1 === 3);
    const pbBtcLimit = cachePartialBucket.getLimit ('BTC/USDT', undefined);
    assert (pbBtcLimit === 1);
    const pbAllLimit = cachePartialBucket.getLimit (undefined, undefined);
    assert (pbAllLimit === 3);
    cachePartialBucket.append ({ 'symbol': 'BTC/USDT', 'id': 'b2', 'v': 20 });
    assert (equals (cachePartialBucket, [
        { 'symbol': 'ETH/USDT', 'id': 'e1', 'v': 3 },
        { 'symbol': 'SOL/USDT', 'id': 's1', 'v': 4 },
        { 'symbol': 'BTC/USDT', 'id': 'b2', 'v': 20 },
    ]));
    // ----------------------------------------------------------------------------
    // shared order ids across symbols at newest, middle, and oldest positions
    const cacheSharedPositions = new ArrayCacheBySymbolById (4);
    cacheSharedPositions.append ({ 'symbol': 'BTC/USDT', 'id': 'same', 'tag': 'btc', 'v': 1 });
    cacheSharedPositions.append ({ 'symbol': 'ETH/USDT', 'id': 'same', 'tag': 'eth', 'v': 2 });
    cacheSharedPositions.append ({ 'symbol': 'SOL/USDT', 'id': 'same', 'tag': 'sol', 'v': 3 });
    cacheSharedPositions.append ({ 'symbol': 'XRP/USDT', 'id': 'same', 'tag': 'xrp', 'v': 4 });
    cacheSharedPositions.append ({ 'symbol': 'XRP/USDT', 'id': 'same', 'v': 40 });
    assert (equals (cacheSharedPositions, [
        { 'symbol': 'BTC/USDT', 'id': 'same', 'tag': 'btc', 'v': 1 },
        { 'symbol': 'ETH/USDT', 'id': 'same', 'tag': 'eth', 'v': 2 },
        { 'symbol': 'SOL/USDT', 'id': 'same', 'tag': 'sol', 'v': 3 },
        { 'symbol': 'XRP/USDT', 'id': 'same', 'tag': 'xrp', 'v': 40 },
    ]));
    cacheSharedPositions.append ({ 'symbol': 'ETH/USDT', 'id': 'same', 'v': 20 });
    assert (equals (cacheSharedPositions, [
        { 'symbol': 'BTC/USDT', 'id': 'same', 'tag': 'btc', 'v': 1 },
        { 'symbol': 'SOL/USDT', 'id': 'same', 'tag': 'sol', 'v': 3 },
        { 'symbol': 'XRP/USDT', 'id': 'same', 'tag': 'xrp', 'v': 40 },
        { 'symbol': 'ETH/USDT', 'id': 'same', 'tag': 'eth', 'v': 20 },
    ]));
    cacheSharedPositions.append ({ 'symbol': 'BTC/USDT', 'id': 'same', 'v': 10 });
    const sharedPosLen = cacheSharedPositions.length;
    assert (sharedPosLen === 4);
    assert (equals (cacheSharedPositions, [
        { 'symbol': 'SOL/USDT', 'id': 'same', 'tag': 'sol', 'v': 3 },
        { 'symbol': 'XRP/USDT', 'id': 'same', 'tag': 'xrp', 'v': 40 },
        { 'symbol': 'ETH/USDT', 'id': 'same', 'tag': 'eth', 'v': 20 },
        { 'symbol': 'BTC/USDT', 'id': 'same', 'tag': 'btc', 'v': 10 },
    ]));
    const sharedBtcLimit = cacheSharedPositions.getLimit ('BTC/USDT', undefined);
    assert (sharedBtcLimit === 1);
    const sharedEthLimit = cacheSharedPositions.getLimit ('ETH/USDT', undefined);
    assert (sharedEthLimit === 1);
    const sharedAllLimit = cacheSharedPositions.getLimit (undefined, undefined);
    assert (sharedAllLimit === 4);
    // ----------------------------------------------------------------------------
    // ArrayCacheByOutcomeById: shared order ids across outcomes at newest, middle, and oldest positions
    const cacheOutcomePositions = new ArrayCacheByOutcomeById (3);
    cacheOutcomePositions.append ({ 'symbol': 'ELECTION-2028', 'outcome': 'yes', 'id': 'ord1', 'tag': 'y', 'v': 1 });
    cacheOutcomePositions.append ({ 'symbol': 'ELECTION-2028', 'outcome': 'no', 'id': 'ord1', 'tag': 'n', 'v': 2 });
    cacheOutcomePositions.append ({ 'symbol': 'ELECTION-2028', 'outcome': 'maybe', 'id': 'ord1', 'tag': 'm', 'v': 3 });
    cacheOutcomePositions.append ({ 'symbol': 'ELECTION-2028', 'outcome': 'maybe', 'id': 'ord1', 'v': 30 });
    assert (equals (cacheOutcomePositions, [
        { 'symbol': 'ELECTION-2028', 'outcome': 'yes', 'id': 'ord1', 'tag': 'y', 'v': 1 },
        { 'symbol': 'ELECTION-2028', 'outcome': 'no', 'id': 'ord1', 'tag': 'n', 'v': 2 },
        { 'symbol': 'ELECTION-2028', 'outcome': 'maybe', 'id': 'ord1', 'tag': 'm', 'v': 30 },
    ]));
    cacheOutcomePositions.append ({ 'symbol': 'ELECTION-2028', 'outcome': 'no', 'id': 'ord1', 'v': 20 });
    assert (equals (cacheOutcomePositions, [
        { 'symbol': 'ELECTION-2028', 'outcome': 'yes', 'id': 'ord1', 'tag': 'y', 'v': 1 },
        { 'symbol': 'ELECTION-2028', 'outcome': 'maybe', 'id': 'ord1', 'tag': 'm', 'v': 30 },
        { 'symbol': 'ELECTION-2028', 'outcome': 'no', 'id': 'ord1', 'tag': 'n', 'v': 20 },
    ]));
    cacheOutcomePositions.append ({ 'symbol': 'ELECTION-2028', 'outcome': 'yes', 'id': 'ord1', 'v': 10 });
    const outcomePosLen = cacheOutcomePositions.length;
    assert (outcomePosLen === 3);
    assert (equals (cacheOutcomePositions, [
        { 'symbol': 'ELECTION-2028', 'outcome': 'maybe', 'id': 'ord1', 'tag': 'm', 'v': 30 },
        { 'symbol': 'ELECTION-2028', 'outcome': 'no', 'id': 'ord1', 'tag': 'n', 'v': 20 },
        { 'symbol': 'ELECTION-2028', 'outcome': 'yes', 'id': 'ord1', 'tag': 'y', 'v': 10 },
    ]));
    const outcomeYesLimit = cacheOutcomePositions.getLimit ('yes', undefined);
    assert (outcomeYesLimit === 1);
    const outcomeNoLimit = cacheOutcomePositions.getLimit ('no', undefined);
    assert (outcomeNoLimit === 1);
    const outcomeAllLimit = cacheOutcomePositions.getLimit (undefined, undefined);
    assert (outcomeAllLimit === 3);
    // bounded eviction and re-insertion on ArrayCacheByOutcomeById
    cacheOutcomePositions.append ({ 'symbol': 'ELECTION-2028', 'outcome': 'other', 'id': 'ord1', 'tag': 'o', 'v': 4 });
    const outcomeKeys1 = Object.keys (cacheOutcomePositions.hashmap);
    const outcomeBucketCount1 = outcomeKeys1.length;
    assert (outcomeBucketCount1 === 3);
    cacheOutcomePositions.append ({ 'symbol': 'ELECTION-2028', 'outcome': 'maybe', 'id': 'ord1', 'v': 300 });
    const outcomeLenFinal = cacheOutcomePositions.length;
    assert (outcomeLenFinal === 3);
    assert (equals (cacheOutcomePositions, [
        { 'symbol': 'ELECTION-2028', 'outcome': 'yes', 'id': 'ord1', 'tag': 'y', 'v': 10 },
        { 'symbol': 'ELECTION-2028', 'outcome': 'other', 'id': 'ord1', 'tag': 'o', 'v': 4 },
        { 'symbol': 'ELECTION-2028', 'outcome': 'maybe', 'id': 'ord1', 'v': 300 },
    ]));
    // ----------------------------------------------------------------------------
    // clear () resets all positional, hashmap, and scope state before re-appending seen (symbol, id) pairs
    const cacheClearReuse = new ArrayCacheBySymbolById (3);
    cacheClearReuse.append ({ 'symbol': 'BTC/USDT', 'id': '1', 'v': 1, 'old': 'stale1' });
    cacheClearReuse.append ({ 'symbol': 'ETH/USDT', 'id': '2', 'v': 2, 'old': 'stale2' });
    cacheClearReuse.append ({ 'symbol': 'BTC/USDT', 'id': '3', 'v': 3, 'old': 'stale3' });
    cacheClearReuse.append ({ 'symbol': 'SOL/USDT', 'id': '4', 'v': 4, 'old': 'stale4' });
    cacheClearReuse.getLimit ('BTC/USDT', undefined);
    cacheClearReuse.getLimit (undefined, undefined);
    cacheClearReuse.clear ();
    const clearReuseLen0 = cacheClearReuse.length;
    assert (clearReuseLen0 === 0);
    const clearReuseKeys0 = Object.keys (cacheClearReuse.hashmap);
    const clearReuseBucket0 = clearReuseKeys0.length;
    assert (clearReuseBucket0 === 0);
    const clearReuseAll0 = cacheClearReuse.getLimit (undefined, 10);
    assert (clearReuseAll0 === 0);
    const clearReuseSym0 = cacheClearReuse.getLimit ('BTC/USDT', 10);
    assert (clearReuseSym0 === 10);
    cacheClearReuse.append ({ 'symbol': 'SOL/USDT', 'id': '4', 'v': 40 });
    cacheClearReuse.append ({ 'symbol': 'BTC/USDT', 'id': '3', 'v': 30 });
    cacheClearReuse.append ({ 'symbol': 'ETH/USDT', 'id': '2', 'v': 20 });
    const clearReuseLen1 = cacheClearReuse.length;
    assert (clearReuseLen1 === 3);
    assert (equals (cacheClearReuse, [
        { 'symbol': 'SOL/USDT', 'id': '4', 'v': 40 },
        { 'symbol': 'BTC/USDT', 'id': '3', 'v': 30 },
        { 'symbol': 'ETH/USDT', 'id': '2', 'v': 20 },
    ]));
    cacheClearReuse.append ({ 'symbol': 'ETH/USDT', 'id': '2', 'v': 200 });
    cacheClearReuse.append ({ 'symbol': 'BTC/USDT', 'id': '3', 'v': 300 });
    cacheClearReuse.append ({ 'symbol': 'SOL/USDT', 'id': '4', 'v': 400 });
    const clearReuseLen2 = cacheClearReuse.length;
    assert (clearReuseLen2 === 3);
    assert (equals (cacheClearReuse, [
        { 'symbol': 'ETH/USDT', 'id': '2', 'v': 200 },
        { 'symbol': 'BTC/USDT', 'id': '3', 'v': 300 },
        { 'symbol': 'SOL/USDT', 'id': '4', 'v': 400 },
    ]));
    const clearReuseBtcLimit = cacheClearReuse.getLimit ('BTC/USDT', undefined);
    assert (clearReuseBtcLimit === 1);
    const clearReuseAllLimit = cacheClearReuse.getLimit (undefined, undefined);
    assert (clearReuseAllLimit === 3);
    cacheClearReuse.append ({ 'symbol': 'BTC/USDT', 'id': '1', 'v': 100 });
    const clearReuseLen3 = cacheClearReuse.length;
    assert (clearReuseLen3 === 3);
    assert (equals (cacheClearReuse, [
        { 'symbol': 'BTC/USDT', 'id': '3', 'v': 300 },
        { 'symbol': 'SOL/USDT', 'id': '4', 'v': 400 },
        { 'symbol': 'BTC/USDT', 'id': '1', 'v': 100 },
    ]));
    const clearReuseKeys3 = Object.keys (cacheClearReuse.hashmap);
    const clearReuseBucket3 = clearReuseKeys3.length;
    assert (clearReuseBucket3 === 2);
    // ----------------------------------------------------------------------------
    // ArrayCacheBySymbolBySide: updating newest, middle, and oldest (symbol, side) positions
    const cacheSidePositions = new ArrayCacheBySymbolBySide ();
    cacheSidePositions.append ({ 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 1, 'entry': 100 });
    cacheSidePositions.append ({ 'symbol': 'BTC/USDT', 'side': 'short', 'contracts': 2, 'entry': 200 });
    cacheSidePositions.append ({ 'symbol': 'ETH/USDT', 'side': 'long', 'contracts': 3, 'entry': 300 });
    cacheSidePositions.append ({ 'symbol': 'ETH/USDT', 'side': 'short', 'contracts': 4, 'entry': 400 });
    cacheSidePositions.append ({ 'symbol': 'ETH/USDT', 'side': 'short', 'contracts': 40 });
    const sidePosLen1 = cacheSidePositions.length;
    assert (sidePosLen1 === 4);
    assert (equals (cacheSidePositions, [
        { 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 1, 'entry': 100 },
        { 'symbol': 'BTC/USDT', 'side': 'short', 'contracts': 2, 'entry': 200 },
        { 'symbol': 'ETH/USDT', 'side': 'long', 'contracts': 3, 'entry': 300 },
        { 'symbol': 'ETH/USDT', 'side': 'short', 'contracts': 40, 'entry': 400 },
    ]));
    cacheSidePositions.append ({ 'symbol': 'BTC/USDT', 'side': 'short', 'contracts': 20 });
    assert (equals (cacheSidePositions, [
        { 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 1, 'entry': 100 },
        { 'symbol': 'ETH/USDT', 'side': 'long', 'contracts': 3, 'entry': 300 },
        { 'symbol': 'ETH/USDT', 'side': 'short', 'contracts': 40, 'entry': 400 },
        { 'symbol': 'BTC/USDT', 'side': 'short', 'contracts': 20, 'entry': 200 },
    ]));
    cacheSidePositions.append ({ 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 10 });
    const sidePosLen2 = cacheSidePositions.length;
    assert (sidePosLen2 === 4);
    assert (equals (cacheSidePositions, [
        { 'symbol': 'ETH/USDT', 'side': 'long', 'contracts': 3, 'entry': 300 },
        { 'symbol': 'ETH/USDT', 'side': 'short', 'contracts': 40, 'entry': 400 },
        { 'symbol': 'BTC/USDT', 'side': 'short', 'contracts': 20, 'entry': 200 },
        { 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 10, 'entry': 100 },
    ]));
    const sidePosBtcLimit = cacheSidePositions.getLimit ('BTC/USDT', undefined);
    assert (sidePosBtcLimit === 2);
    const sidePosEthLimit = cacheSidePositions.getLimit ('ETH/USDT', undefined);
    assert (sidePosEthLimit === 2);
    const sidePosAllLimit = cacheSidePositions.getLimit (undefined, undefined);
    assert (sidePosAllLimit === 4);
    cacheSidePositions.append ({ 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 11 });
    cacheSidePositions.append ({ 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 12 });
    const sidePosLen3 = cacheSidePositions.length;
    assert (sidePosLen3 === 4);
    assert (equals (cacheSidePositions, [
        { 'symbol': 'ETH/USDT', 'side': 'long', 'contracts': 3, 'entry': 300 },
        { 'symbol': 'ETH/USDT', 'side': 'short', 'contracts': 40, 'entry': 400 },
        { 'symbol': 'BTC/USDT', 'side': 'short', 'contracts': 20, 'entry': 200 },
        { 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 12, 'entry': 100 },
    ]));
    const sidePosBtcLimit2 = cacheSidePositions.getLimit ('BTC/USDT', undefined);
    assert (sidePosBtcLimit2 === 1);
    const sidePosAllLimit2 = cacheSidePositions.getLimit (undefined, undefined);
    assert (sidePosAllLimit2 === 1);
    cacheSidePositions.clear ();
    const sidePosClearedLen = cacheSidePositions.length;
    assert (sidePosClearedLen === 0);
    const sidePosClearedKeys = Object.keys (cacheSidePositions.hashmap);
    const sidePosClearedBuckets = sidePosClearedKeys.length;
    assert (sidePosClearedBuckets === 0);
    cacheSidePositions.append ({ 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 5 });
    cacheSidePositions.append ({ 'symbol': 'ETH/USDT', 'side': 'long', 'contracts': 6 });
    cacheSidePositions.append ({ 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 50 });
    const sidePosReusedLen = cacheSidePositions.length;
    assert (sidePosReusedLen === 2);
    assert (equals (cacheSidePositions, [
        { 'symbol': 'ETH/USDT', 'side': 'long', 'contracts': 6 },
        { 'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 50 },
    ]));
}

export default testWsCache;
