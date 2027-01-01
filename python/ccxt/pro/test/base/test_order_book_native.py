import copy
import os
import random
import sys

root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
sys.path.append(root)

from ccxt.async_support.base.ws.order_book import OrderBook, CountedOrderBook, IndexedOrderBook  # noqa: F402
from ccxt.async_support.base.ws.order_book_side import OrderBookSide, Asks, Bids, CountedAsks, CountedBids, IndexedAsks, IndexedBids  # noqa: F402

# ----------------------------------------------------------------------------
# hand-written python-only test (not transpiled, this file is NOT generated).
#
# The python sides fill themselves in one pass when a snapshot is already sorted,
# the other languages do not. The reference is one storeArray call per row.
# ----------------------------------------------------------------------------

NAN = float('nan')
BOOKS = [
    (OrderBook, Asks, Bids),
    (CountedOrderBook, CountedAsks, CountedBids),
    (IndexedOrderBook, IndexedAsks, IndexedBids),
]


def attempt(callback):
    try:
        callback()
    except Exception as e:
        return repr(e)


def reference_fill(side, rows, copy_rows):
    for row in rows:
        side.storeArray(list(row) if copy_rows else row)


def state(side):
    # repr because NaN is not equal to itself
    return repr((side, side._index, getattr(side, '_hashmap', None)))


def random_rows(rng, descending):
    prices = sorted(rng.sample(range(1, 40), rng.randint(0, 12)), reverse=descending)
    rows = [[price / 2 if price % 3 else price, rng.randint(1, 9), i + 1] for i, price in enumerate(prices)]
    for _ in range(rng.choice([0, 0, 1, 2])):
        # bad values also at the edges, where they have one neighbour or none
        position = rng.choice([0, len(rows), rng.randint(0, len(rows))])
        price = rng.randint(1, 20)
        rows.insert(position, rng.choice([
            [price, 0, 90], [price, None, 91], [price, NAN, 92], [NAN, 1, 93], [None, 1, 94], ['1', 1, 95],
            [0, 1, 96], [-0.0, 1, 97], [float('inf'), 1, 98], [price, 1, 0], (price, 1, 99), {0: price, 1: 1, 2: 5},
            [price], [], None, rows[0] if rows else [price, 1, 1],
        ]))
    return rng.choice([rows, rows, rows, tuple(rows), rows[::-1]])


def test_fill_matches_one_store_per_row():
    # The constructor copies a dict's keys as the row, so its price is 0, not 3.
    mixed_rows = [[1, 1], [2, 1], {0: 3, 1: 1}, [4, 1], [5, 1]]
    expected = Asks()
    reference_fill(expected, mixed_rows, True)
    assert state(Asks(mixed_rows)) == state(expected), mixed_rows

    rng = random.Random(1)
    for _ in range(1000):
        for book_class, asks_class, bids_class in BOOKS:
            rows = {'asks': random_rows(rng, False), 'bids': random_rows(rng, True)}
            for key, side_class in (('asks', asks_class), ('bids', bids_class)):
                # the constructor copies the rows
                expected = side_class()
                error = attempt(lambda: reference_fill(expected, rows[key], True))
                actual = []
                assert attempt(lambda: actual.append(side_class(rows[key]))) == error, rows[key]
                if error is None:
                    assert state(actual[0]) == state(expected), rows[key]
                # reset stores the rows themselves, and leaves what it stored before an error
                snapshot = {key: copy.deepcopy(rows[key])}
                expected = side_class([[7, 1, 77]])
                expected._index.clear()
                expected.clear()
                error = attempt(lambda: reference_fill(expected, rows[key], False))
                book = book_class({key: [[7, 1, 77]]}, 5)
                side = book[key]
                assert attempt(lambda: book.reset(snapshot)) == error, rows[key]
                assert book[key] is side and state(side) == state(expected), rows[key]
                assert repr(snapshot[key]) == repr(rows[key])  # same writes into the caller's rows
                # later deltas find the same levels
                for price in (3, 7, 7.5):
                    for size in (4, 0):
                        delta = [price, size, 3]
                        assert attempt(lambda: side.storeArray(list(delta))) == attempt(lambda: expected.storeArray(list(delta)))
                        assert state(side) == state(expected), rows[key]


def test_rows_from_an_iterator_or_none():
    rows = [[price, 1] for price in range(1, 6)]
    # an iterator can be read only once
    assert Asks(iter(rows)) == rows
    book = OrderBook()
    book.reset({'asks': iter(rows), 'bids': (row for row in rows)})
    assert book['asks'] == rows and book['bids'] == rows[::-1]
    for key in ('asks', 'bids'):
        assert attempt(lambda: OrderBook().reset({key: None})) == attempt(lambda: iter(None))
    assert attempt(lambda: Asks(None)) == attempt(lambda: iter(None))


def test_sorted_snapshot_row_ownership():
    # four rows, shorter snapshots are stored row by row
    asks = [[1, 1], [2, 1], [3, 1], [4, 1]]
    bids = asks[::-1]
    store_array = OrderBookSide.storeArray
    calls = []
    # a sorted snapshot must take the one-pass path, or this file tests nothing
    OrderBookSide.storeArray = lambda self, delta: calls.append(delta)
    try:
        copied = OrderBook({'asks': asks, 'bids': bids})
        stored = OrderBook()
        stored.reset({'asks': asks, 'bids': bids})
    finally:
        OrderBookSide.storeArray = store_array
    assert not calls
    for key, rows in (('asks', asks), ('bids', bids)):
        assert copied[key] == rows and stored[key] == rows
        assert all(a is not b for a, b in zip(copied[key], rows))
        assert all(a is b for a, b in zip(stored[key], rows))
        # the containers are never shared
        stored[key].store(5, 5)
        assert len(rows) == 4


def test_ws_order_book_python_regressions():
    test_fill_matches_one_store_per_row()
    test_rows_from_an_iterator_or_none()
    test_sorted_snapshot_row_ownership()


if __name__ == '__main__':
    test_ws_order_book_python_regressions()
    print('test_order_book_native: all tests passed')
