import assert from 'assert';
import { OrderBook, IndexedOrderBook, CountedOrderBook } from '../../../base/ws/OrderBook.js';

function equals (a: any, b: any) {
    if (a.length !== b.length) {
        return false;
    }
    for (const prop in a) {
        if (prop === 'cache') {
            continue;
        }
        if (Array.isArray (a[prop])) {
            if (!equals (a[prop], b[prop])) {
                return false;
            }
        }
        else if (a[prop] !== b[prop]) {
            return false;
        }
    }
    return true;
}

// --------------------------------------------------------------------------------------------------------------------

function testWsOrderBook () {

    const orderBookInput = {
        'bids': [ [ 10.0, 10 ], [ 9.1, 11 ], [ 8.2, 12 ], [ 7.3, 13 ], [ 6.4, 14 ], [ 4.5, 13 ], [ 4.5, 0 ] ],
        'asks': [ [ 16.6, 10 ], [ 15.5, 11 ], [ 14.4, 12 ], [ 13.3, 13 ], [ 12.2, 14 ], [ 11.1, 13 ] ],
        'timestamp': 1574827239000,
        'nonce': 69,
        'symbol': undefined,
    };

    const orderBookTarget = {
        'bids': [ [ 10.0, 10 ], [ 9.1, 11 ], [ 8.2, 12 ], [ 7.3, 13 ], [ 6.4, 14 ] ],
        'asks': [ [ 11.1, 13 ], [ 12.2, 14 ], [ 13.3, 13 ], [ 14.4, 12 ], [ 15.5, 11 ], [ 16.6, 10 ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    const storeBid = {
        'bids': [ [ 10.0, 10 ], [ 9.1, 11 ], [ 8.2, 12 ], [ 7.3, 13 ], [ 6.4, 14 ], [ 3, 4 ] ],
        'asks': [ [ 11.1, 13 ], [ 12.2, 14 ], [ 13.3, 13 ], [ 14.4, 12 ], [ 15.5, 11 ], [ 16.6, 10 ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    const limitedOrderBookTarget = {
        'bids': [ [ 10.0, 10 ], [ 9.1, 11 ], [ 8.2, 12 ], [ 7.3, 13 ], [ 6.4, 14 ] ],
        'asks': [ [ 11.1, 13 ], [ 12.2, 14 ], [ 13.3, 13 ], [ 14.4, 12 ], [ 15.5, 11 ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    const limitedDeletedOrderBookTarget = {
        'bids': [ [ 10.0, 10 ], [ 9.1, 11 ], [ 8.2, 12 ], [ 7.3, 13 ], [ 6.4, 14 ] ],
        'asks': [ [ 11.1, 13 ], [ 12.2, 14 ], [ 13.3, 13 ], [ 14.4, 12 ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    const indexedOrderBookInput = {
        'bids': [ [ 10.0, 10, '1234' ], [ 9.1, 11, '1235' ], [ 8.2, 12, '1236' ], [ 7.3, 13, '1237' ], [ 6.4, 14, '1238' ], [ 4.5, 13, '1239' ] ],
        'asks': [ [ 16.6, 10, '1240' ], [ 15.5, 11, '1241' ], [ 14.4, 12, '1242' ], [ 13.3, 13, '1243' ], [ 12.2, 14, '1244' ], [ 11.1, 13, '1244' ] ],
        'timestamp': 1574827239000,
        'nonce': 69,
        'symbol': undefined,
    };

    const indexedOrderBookTarget = {
        'bids': [ [ 10.0, 10, '1234' ], [ 9.1, 11, '1235' ], [ 8.2, 12, '1236' ], [ 7.3, 13, '1237' ], [ 6.4, 14, '1238' ], [ 4.5, 13, '1239' ] ],
        'asks': [ [ 11.1, 13, '1244' ], [ 13.3, 13, '1243' ], [ 14.4, 12, '1242' ], [ 15.5, 11, '1241' ], [ 16.6, 10, '1240' ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    const limitedIndexedOrderBookTarget = {
        'bids': [ [ 10.0, 10, '1234' ], [ 9.1, 11, '1235' ], [ 8.2, 12, '1236' ], [ 7.3, 13, '1237' ], [ 6.4, 14, '1238' ] ],
        'asks': [ [ 11.1, 13, '1244' ], [ 13.3, 13, '1243' ], [ 14.4, 12, '1242' ], [ 15.5, 11, '1241' ], [ 16.6, 10, '1240' ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    // const incrementalIndexedOrderBookTarget = {
    //     'bids': [ [ 10.0, 10, '1234' ], [ 9.1, 11, '1235' ], [ 8.2, 12, '1236' ], [ 7.3, 13, '1237' ], [ 6.4, 14, '1238' ], [ 4.5, 13, '1239' ] ],
    //     'asks': [ [ 11.1, 27, '1244' ], [ 13.3, 13, '1243' ], [ 14.4, 12, '1242' ], [ 15.5, 11, '1241' ], [ 16.6, 10, '1240' ] ],
    //     'timestamp': 1574827239000,
    //     'datetime': '2019-11-27T04:00:39.000Z',
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    // const incrementalIndexedOrderBookDeletedTarget = {
    //     'bids': [ [ 9.1, 11, '1235' ], [ 8.2, 12, '1236' ], [ 7.3, 13, '1237' ], [ 6.4, 14, '1238' ], [ 4.5, 13, '1239' ] ],
    //     'asks': [ [ 11.1, 27, '1244' ], [ 13.3, 13, '1243' ], [ 14.4, 12, '1242' ], [ 15.5, 11, '1241' ], [ 16.6, 10, '1240' ] ],
    //     'timestamp': 1574827239000,
    //     'datetime': '2019-11-27T04:00:39.000Z',
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    // const limitedIncrementalIndexedOrderBookTarget = {
    //     'bids': [ [ 10.0, 10, '1234' ], [ 9.1, 11, '1235' ], [ 8.2, 12, '1236' ], [ 7.3, 13, '1237' ], [ 6.4, 14, '1238' ] ],
    //     'asks': [ [ 11.1, 27, '1244' ], [ 13.3, 13, '1243' ], [ 14.4, 12, '1242' ], [ 15.5, 11, '1241' ], [ 16.6, 10, '1240' ] ],
    //     'timestamp': 1574827239000,
    //     'datetime': '2019-11-27T04:00:39.000Z',
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    // const storedIncrementalIndexedOrderBookTarget = {
    //     'bids': [ [ 10.0, 13, '1234' ], [ 9.1, 11, '1235' ], [ 8.2, 12, '1236' ], [ 7.3, 13, '1237' ], [ 6.4, 14, '1238' ], [ 4.5, 13, '1239' ] ],
    //     'asks': [ [ 11.1, 27, '1244' ], [ 13.3, 13, '1243' ], [ 14.4, 12, '1242' ], [ 15.5, 11, '1241' ], [ 16.6, 10, '1240' ] ],
    //     'timestamp': 1574827239000,
    //     'datetime': '2019-11-27T04:00:39.000Z',
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    // const anotherStoredIncrementalIndexedOrderBookTarget = {
    //     'bids': [ [ 10.2, 13, '1234' ], [ 9.1, 11, '1235' ], [ 8.2, 12, '1236' ], [ 7.3, 13, '1237' ], [ 6.4, 14, '1238' ], [ 4.5, 13, '1239' ] ],
    //     'asks': [ [ 11.1, 27, '1244' ], [ 13.3, 13, '1243' ], [ 14.4, 12, '1242' ], [ 15.5, 11, '1241' ], [ 16.6, 10, '1240' ] ],
    //     'timestamp': 1574827239000,
    //     'datetime': '2019-11-27T04:00:39.000Z',
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    const overwrite1234 = {
        'bids': [ [ 9.1, 11, '1235' ], [ 9, 3, '1231' ], [ 9, 1, '1232' ], [ 8.2, 12, '1236' ], [ 7.3, 13, '1237' ], [ 6.4, 14, '1238' ], [ 4.5, 13, '1239' ], [ 4, 2, '12399' ] ],
        'asks': [ [ 11.1, 13, '1244' ], [ 13.3, 13, '1243' ], [ 14.4, 12, '1242' ], [ 15.5, 11, '1241' ], [ 16.6, 10, '1240' ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    const overwrite1244 = {
        'bids': [ [ 10.0, 10, '1234' ], [ 9.1, 11, '1235' ], [ 8.2, 12, '1236' ], [ 7.3, 13, '1237' ], [ 6.4, 14, '1238' ], [ 4.5, 13, '1239' ] ],
        'asks': [ [ 13.3, 13, '1243' ], [ 13.5, 13, '1244' ], [ 14.4, 12, '1242' ], [ 15.5, 11, '1241' ], [ 16.6, 10, '1240' ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    const countedOrderBookInput = {
        'bids': [ [ 10.0, 10, 1 ], [ 9.1, 11, 1 ], [ 8.2, 12, 1 ], [ 7.3, 13, 1 ], [ 7.3, 0, 1 ], [ 6.4, 14, 5 ], [ 4.5, 13, 5 ], [ 4.5, 13, 1 ], [ 4.5, 13, 0 ] ],
        'asks': [ [ 16.6, 10, 1 ], [ 15.5, 11, 1 ], [ 14.4, 12, 1 ], [ 13.3, 13, 3 ], [ 12.2, 14, 3 ], [ 11.1, 13, 3 ], [ 11.1, 13, 12 ] ],
        'timestamp': 1574827239000,
        'nonce': 69,
        'symbol': undefined,
    };

    const countedOrderBookTarget = {
        'bids': [ [ 10.0, 10, 1 ], [ 9.1, 11, 1 ], [ 8.2, 12, 1 ], [ 6.4, 14, 5 ] ],
        'asks': [ [ 11.1, 13, 12 ], [ 12.2, 14, 3 ], [ 13.3, 13, 3 ], [ 14.4, 12, 1 ], [ 15.5, 11, 1 ], [ 16.6, 10, 1 ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    const storedCountedOrderbookTarget = {
        'bids': [ [ 10.0, 10, 1 ], [ 9.1, 11, 1 ], [ 8.2, 12, 1 ], [ 6.4, 14, 5 ], [ 1, 1, 6 ] ],
        'asks': [ [ 11.1, 13, 12 ], [ 12.2, 14, 3 ], [ 13.3, 13, 3 ], [ 14.4, 12, 1 ], [ 15.5, 11, 1 ], [ 16.6, 10, 1 ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    const limitedCountedOrderBookTarget = {
        'bids': [ [ 10.0, 10, 1 ], [ 9.1, 11, 1 ], [ 8.2, 12, 1 ], [ 6.4, 14, 5 ] ],
        'asks': [ [ 11.1, 13, 12 ], [ 12.2, 14, 3 ], [ 13.3, 13, 3 ], [ 14.4, 12, 1 ], [ 15.5, 11, 1 ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };

    // const incrementalOrderBookInput = {
    //     'bids': [ [ 10.0, 1 ], [ 10.0, 2 ], [ 9.1, 0 ], [ 8.2, 1 ], [ 7.3, 1 ], [ 6.4, 1 ] ],
    //     'asks': [ [ 11.1, 5 ], [ 11.1, -6 ], [ 11.1, 2 ], [ 12.2, 10 ], [ 12.2, -9.875 ], [ 12.2, 0 ], [ 13.3, 3 ], [ 14.4, 4 ], [ 15.5, 1 ], [ 16.6, 3 ] ],
    //     'timestamp': 1574827239000,
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    // const incremetalOrderBookTarget = {
    //     'bids': [ [ 10.0, 3 ], [ 8.2, 1 ], [ 7.3, 1 ], [ 6.4, 1 ] ],
    //     'asks': [ [ 11.1, 2 ], [ 12.2, 0.125 ], [ 13.3, 3 ], [ 14.4, 4 ], [ 15.5, 1 ], [ 16.6, 3 ] ],
    //     'timestamp': 1574827239000,
    //     'datetime': '2019-11-27T04:00:39.000Z',
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    // const limitedIncremetalOrderBookTarget = {
    //     'bids': [ [ 10.0, 3 ], [ 8.2, 1 ], [ 7.3, 1 ], [ 6.4, 1 ] ],
    //     'asks': [ [ 11.1, 2 ], [ 12.2, 0.125 ], [ 13.3, 3 ], [ 14.4, 4 ], [ 15.5, 1 ] ],
    //     'timestamp': 1574827239000,
    //     'datetime': '2019-11-27T04:00:39.000Z',
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    // const storedIncremetalOrderBookTarget = {
    //     'bids': [ [ 10.0, 3 ], [ 8.2, 1 ], [ 7.3, 1 ], [ 6.4, 1 ], [ 3, 3 ] ],
    //     'asks': [ [ 11.1, 2 ], [ 12.2, 0.125 ], [ 13.3, 3 ], [ 14.4, 4 ], [ 15.5, 1 ], [ 16.6, 3 ] ],
    //     'timestamp': 1574827239000,
    //     'datetime': '2019-11-27T04:00:39.000Z',
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    // const doubleStoredIncremetalOrderBookTarget = {
    //     'bids': [ [ 10.0, 3 ], [ 8.2, 1 ], [ 7.3, 1 ], [ 6.4, 1 ], [ 3, 10 ] ],
    //     'asks': [ [ 11.1, 2 ], [ 12.2, 0.125 ], [ 13.3, 3 ], [ 14.4, 4 ], [ 15.5, 1 ], [ 16.6, 3 ] ],
    //     'timestamp': 1574827239000,
    //     'datetime': '2019-11-27T04:00:39.000Z',
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    // const negativeStoredIncremetalOrderBookTarget = {
    //     'bids': [ [ 10.0, 3 ], [ 8.2, 1 ], [ 7.3, 1 ], [ 6.4, 1 ] ],
    //     'asks': [ [ 11.1, 2 ], [ 12.2, 0.125 ], [ 13.3, 3 ], [ 14.4, 4 ], [ 16.6, 3 ] ],
    //     'timestamp': 1574827239000,
    //     'datetime': '2019-11-27T04:00:39.000Z',
    //     'nonce': 69,
    //     'symbol': undefined,
    // };

    // --------------------------------------------------------------------------------------------------------------------

    const orderBook = new OrderBook (orderBookInput);
    const limited = new OrderBook (orderBookInput, 5);
    orderBook.limit ();
    assert (equals (orderBook, orderBookTarget));

    limited.limit ();
    assert (equals (limited, limitedOrderBookTarget));

    orderBook.limit ();
    assert (equals (orderBook, orderBookTarget));

    const bids = orderBook['bids'];
    bids.store (1000, 0);
    orderBook.limit ();

    assert (equals (orderBook, orderBookTarget));

    bids.store (3, 4);
    orderBook.limit ();

    assert (equals (orderBook, storeBid));
    bids.store (3, 0);
    orderBook.limit ();
    assert (equals (orderBook, orderBookTarget));
    const asks = limited['asks'];
    asks.store (15.5, 0);
    limited.limit ();
    assert (equals (limited, limitedDeletedOrderBookTarget));

    // --------------------------------------------------------------------------------------------------------------------

    let indexedOrderBook = new IndexedOrderBook (indexedOrderBookInput);
    const limitedIndexedOrderBook = new IndexedOrderBook (indexedOrderBookInput, 5);
    indexedOrderBook.limit ();
    assert (equals (indexedOrderBook, indexedOrderBookTarget));

    limitedIndexedOrderBook.limit ();
    assert (equals (limitedIndexedOrderBook, limitedIndexedOrderBookTarget));
    indexedOrderBook.limit ();
    assert (equals (indexedOrderBook, indexedOrderBookTarget));

    const indexedBids = indexedOrderBook['bids'];
    indexedBids.storeArray ([ 1000, 0, '12345' ]);
    assert (equals (indexedOrderBook, indexedOrderBookTarget));
    indexedBids.storeArray ([ 10, 0, '1234' ]);
    indexedBids.storeArray ([ 10, 2, '1231' ]);
    indexedBids.storeArray ([ 10, 1, '1232' ]);
    indexedBids.storeArray ([ 4, 2, '12399' ]);
    indexedBids.storeArray ([ 9, 2, '1231' ]);
    indexedBids.storeArray ([ 9, 3, '1231' ]);
    indexedBids.storeArray ([ 9, 1, '1232' ]);
    indexedOrderBook.limit ();
    assert (equals (indexedOrderBook, overwrite1234));
    indexedOrderBook = new IndexedOrderBook (indexedOrderBookInput);
    const indexedAsks = indexedOrderBook['asks'];
    indexedAsks.storeArray ([ 13.5, 13, '1244' ]);
    indexedOrderBook.limit ();
    assert (equals (indexedOrderBook, overwrite1244));

    // --------------------------------------------------------------------------------------------------------------------

    // a zero size delta for an id that is not in the book stores nothing, so the
    // constructor must not advance the length on its account. it used to, which
    // left the side with trailing holes and a length that overcounted the rows,
    // and limit() then dereferenced one of those holes
    const noopDeltas = new IndexedOrderBook ({
        'bids': [ [ 100.0, 1, 'a' ], [ 101.0, 0, 'ghost' ], [ 102.0, 1, 'c' ] ],
        'asks': [ [ 200.0, 0, 'ghost' ], [ 201.0, 1, 'd' ] ],
    }, 2);
    assert (noopDeltas['bids'].length === 2);
    assert (noopDeltas['asks'].length === 1);
    assert (noopDeltas['bids'][0] !== undefined);
    assert (noopDeltas['bids'][1] !== undefined);
    assert (noopDeltas['asks'][0] !== undefined);
    noopDeltas.limit ();
    assert (noopDeltas['bids'].length === 2);
    assert (noopDeltas['asks'].length === 1);

    // --------------------------------------------------------------------------------------------------------------------

    // reset () has to drop the ids together with the rows. a leftover id made
    // python throw as soon as a second snapshot or a delta carried it again
    const resetIndexed = new IndexedOrderBook ({
        'bids': [ [ 100.0, 1, 'a' ], [ 99.0, 2, 'b' ] ],
        'asks': [ [ 101.0, 1, 'c' ], [ 102.0, 2, 'd' ] ],
    });
    resetIndexed.reset ({
        'bids': [ [ 100.0, 3, 'a' ] ],
        'asks': [ [ 103.0, 4, 'c' ] ],
    });
    assert (resetIndexed['bids'].length === 1);
    assert (resetIndexed['asks'].length === 1);
    const resetBids = resetIndexed['bids'];
    const resetAsks = resetIndexed['asks'];
    resetBids.storeArray ([ 98.0, 5, 'b' ]);
    resetAsks.storeArray ([ 102.0, 6, 'd' ]);
    resetBids.storeArray ([ 100.0, 0, 'a' ]);
    resetAsks.storeArray ([ 103.0, 0, 'c' ]);
    assert (resetBids.length === 1);
    assert (resetAsks.length === 1);
    assert (resetBids[0][0] === 98);
    assert (resetAsks[0][0] === 102);

    // --------------------------------------------------------------------------------------------------------------------

    const countedOrderBook = new CountedOrderBook (countedOrderBookInput);
    const limitedCountedOrderBook = new CountedOrderBook (countedOrderBookInput, 5);
    countedOrderBook.limit ();
    assert (equals (countedOrderBook, countedOrderBookTarget));

    limitedCountedOrderBook.limit ();
    assert (equals (limitedCountedOrderBook, limitedCountedOrderBookTarget));
    countedOrderBook.limit ();
    assert (equals (countedOrderBook, countedOrderBookTarget));

    const countedBids = countedOrderBook['bids'];
    countedBids.storeArray ([ 5, 0, 6 ]);
    countedOrderBook.limit ();
    assert (equals (countedOrderBook, countedOrderBookTarget));
    countedBids.storeArray ([ 1, 1, 6 ]);
    countedOrderBook.limit ();
    assert (equals (countedOrderBook, storedCountedOrderbookTarget));

    // --------------------------------------------------------------------------------------------------------------------

    // let incrementalOrderBook = new IncrementalOrderBook (incrementalOrderBookInput);
    // const limitedIncrementalOrderBook = new IncrementalOrderBook (incrementalOrderBookInput, 5);
    // incrementalOrderBook.limit ();
    // assert (equals (incrementalOrderBook, incremetalOrderBookTarget));

    // incrementalOrderBook.limit (5);
    // limitedIncrementalOrderBook.limit ();
    // assert (equals (incrementalOrderBook, limitedIncremetalOrderBookTarget));
    // assert (equals (limitedIncrementalOrderBook, limitedIncremetalOrderBookTarget));
    // incrementalOrderBook.limit ();
    // assert (equals (incrementalOrderBook, incremetalOrderBookTarget));

    // bids = incrementalOrderBook['bids'];
    // bids.store (3, 3);
    // incrementalOrderBook.limit ();
    // assert (equals (incrementalOrderBook, storedIncremetalOrderBookTarget));
    // bids.store (3, 7);
    // incrementalOrderBook.limit ();
    // assert (equals (incrementalOrderBook, doubleStoredIncremetalOrderBookTarget));
    // bids.store (17, 0);
    // assert (equals (incrementalOrderBook, doubleStoredIncremetalOrderBookTarget));
    // incrementalOrderBook = new IncrementalOrderBook (incrementalOrderBookInput);
    // asks = incrementalOrderBook['asks'];
    // asks.store (15.5, -10);
    // incrementalOrderBook.limit ();
    // assert (equals (incrementalOrderBook, negativeStoredIncremetalOrderBookTarget));

    // --------------------------------------------------------------------------------------------------------------------

    // let incrementalIndexedOrderBook = new IncrementalIndexedOrderBook (indexedOrderBookInput);
    // const limitedIncrementalIndexedOrderBook = new IncrementalIndexedOrderBook (indexedOrderBookInput, 5);
    // incrementalIndexedOrderBook.limit ();
    // assert (equals (incrementalIndexedOrderBook, incrementalIndexedOrderBookTarget));

    // incrementalIndexedOrderBook.limit (5);
    // limitedIncrementalIndexedOrderBook.limit ();
    // assert (equals (incrementalIndexedOrderBook, limitedIncrementalIndexedOrderBookTarget));
    // assert (equals (limitedIncrementalIndexedOrderBook, limitedIncrementalIndexedOrderBookTarget));
    // incrementalIndexedOrderBook.limit ();
    // assert (equals (incrementalIndexedOrderBook, incrementalIndexedOrderBookTarget));

    // bids = incrementalIndexedOrderBook['bids'];
    // bids.store (5, 0, 'xxyy');
    // incrementalIndexedOrderBook.limit ();
    // assert (equals (incrementalIndexedOrderBook, incrementalIndexedOrderBookTarget));

    // bids.store (10.0, 3, '1234');  // price does match merge size
    // incrementalIndexedOrderBook.limit ();
    // assert (equals (incrementalIndexedOrderBook, storedIncrementalIndexedOrderBookTarget));

    // bids.store (0, 0, '1234');
    // incrementalIndexedOrderBook.limit ();
    // assert (equals (incrementalIndexedOrderBook, incrementalIndexedOrderBookDeletedTarget));

    // incrementalIndexedOrderBook = new IncrementalIndexedOrderBook (indexedOrderBookInput);
    // bids = incrementalIndexedOrderBook['bids'];
    // bids.store (10.2, 3, '1234');  // price does not match merge size
    // incrementalIndexedOrderBook.limit ();
    // assert (equals (incrementalIndexedOrderBook, anotherStoredIncrementalIndexedOrderBookTarget));

    // --------------------------------------------------------------------------------------------------------------------

    const resetBook = new OrderBook (storeBid);
    resetBook.limit ();
    resetBook.reset (orderBookInput);
    resetBook.limit ();
    assert (equals (resetBook, orderBookTarget));

    // --------------------------------------------------------------------------------------------------------------------
    // regression for the php phantom index desync under limit, the corruption
    // sequence was a reset with a snapshot, a depth trim via limit, then
    // deltas landing on and beyond the trimmed tail, which produced rows
    // holding only an amount and stale levels in php before the fix, see
    // https://github.com/ccxt/ccxt/pull/29603 and
    // https://github.com/ccxt/ccxt/issues/26967

    const desyncBook = new OrderBook ({}, 3);
    desyncBook.reset (orderBookInput);
    desyncBook.limit ();
    const desyncBids = desyncBook['bids'];
    const desyncAsks = desyncBook['asks'];
    // a delta beyond the trimmed tail must reinsert cleanly
    desyncBids.storeArray ([ 6.4, 14 ]);
    // a delta on a surviving level must update that level in place
    desyncAsks.storeArray ([ 11.1, 7 ]);
    // a delete on a surviving level must remove exactly that level
    desyncBids.storeArray ([ 9.1, 0 ]);
    desyncBook.limit ();
    const desyncTarget = {
        'bids': [ [ 10.0, 10 ], [ 8.2, 12 ], [ 6.4, 14 ] ],
        'asks': [ [ 11.1, 7 ], [ 12.2, 14 ], [ 13.3, 13 ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 69,
        'symbol': undefined,
    };
    assert (equals (desyncBook, desyncTarget));
    // every row must be a well formed price and amount pair, the php
    // corruption produced rows holding only an amount
    const desyncSides = [ desyncBook['bids'], desyncBook['asks'] ];
    for (let i = 0; i < desyncSides.length; i++) {
        const side = desyncSides[i];
        for (let k = 0; k < side.length; k++) {
            const row = side[k];
            assert (row.length >= 2);
            assert (row[0] !== undefined);
        }
    }

    // --------------------------------------------------------------------------------------------------------------------
    // indexed sides must clean their hashmap when limit trims rows away: a
    // delta arriving later for a trimmed id previously threw in js and looped
    // in php while python handled it, an update of a trimmed id must reinsert
    // cleanly and a delete of a trimmed id must be a no op

    const trimIndexedInput = {
        'bids': [ [ 10.0, 1, 'x' ], [ 9.0, 1, 'y' ], [ 8.0, 1, 'z' ], [ 7.0, 1, 'w' ], [ 6.0, 1, 'v' ] ],
        'asks': [ [ 11.0, 1, 'a' ], [ 12.0, 1, 'b' ], [ 13.0, 1, 'c' ], [ 14.0, 1, 'd' ], [ 15.0, 1, 'e' ] ],
        'timestamp': 1574827239000,
        'nonce': 70,
        'symbol': undefined,
    };
    const trimIndexedTarget = {
        'bids': [ [ 10.0, 1, 'x' ], [ 9.0, 1, 'y' ], [ 8.0, 1, 'z' ] ],
        'asks': [ [ 11.0, 1, 'a' ], [ 12.0, 1, 'b' ], [ 13.0, 1, 'c' ] ],
        'timestamp': 1574827239000,
        'datetime': '2019-11-27T04:00:39.000Z',
        'nonce': 70,
        'symbol': undefined,
    };
    const trimIndexedBook = new IndexedOrderBook (trimIndexedInput, 3);
    trimIndexedBook.limit ();
    const trimAsks = trimIndexedBook['asks'];
    const trimBids = trimIndexedBook['bids'];
    // update of a trimmed id reinserts cleanly
    trimAsks.storeArray ([ 15.0, 2, 'e' ]);
    trimBids.storeArray ([ 7.0, 2, 'w' ]);
    // delete of a trimmed id is a no op, on both sides via ids that were
    // trimmed and never reinserted (d on asks, v on bids); the final limit
    // below also re-trims the reinserted w, exercising the cleanup twice
    trimAsks.storeArray ([ 14.0, 0, 'd' ]);
    trimBids.storeArray ([ 6.0, 0, 'v' ]);
    trimIndexedBook.limit ();
    assert (equals (trimIndexedBook, trimIndexedTarget));
}

export default testWsOrderBook;
