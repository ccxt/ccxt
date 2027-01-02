import copy
import os
import random
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

from ccxt.async_support.base.ws.order_book import OrderBook, CountedOrderBook, IndexedOrderBook  # noqa: F402
from ccxt.async_support.base.ws.order_book_side import (  # noqa: F402
    OrderBookSide, CountedOrderBookSide, IndexedOrderBookSide,
    Asks, Bids, CountedAsks, CountedBids, IndexedAsks, IndexedBids,
)

# Hand-written python-only test verifying one-pass sorted snapshot fill matches per-row storeArray.
NAN = float('nan')
BOOKS = ((OrderBook, Asks, Bids), (CountedOrderBook, CountedAsks, CountedBids), (IndexedOrderBook, IndexedAsks, IndexedBids))

def attempt(callback):
    try:
        callback()
    except Exception as e:
        return repr(e)

def reference_fill(side, rows, copy_rows):
    for row in rows:
        side.storeArray(list(row) if copy_rows else row)

def state(side):
    return repr((side, side._index, getattr(side, '_hashmap', None)))

def _assert_ctor_matches_ref(side_class, rows):
    expected = side_class()
    error = attempt(lambda: reference_fill(expected, rows, True))
    actual = []
    assert attempt(lambda: actual.append(side_class(rows))) == error, (side_class, rows)
    if error is None:
        assert state(actual[0]) == state(expected), (side_class, rows)

def random_rows(rng, descending):
    prices = sorted(rng.sample(range(1, 40), rng.randint(0, 12)), reverse=descending)
    rows = [[price / 2 if price % 3 else price, rng.randint(1, 9), i + 1] for i, price in enumerate(prices)]
    if rows and rng.random() < 0.25:
        idx = rng.randint(0, len(rows) - 1)
        rows.insert(idx + 1, [rows[idx][0], rng.randint(1, 9), len(rows) + 10])
    for _ in range(rng.choice([0, 0, 1, 2])):
        pos = rng.choice([0, len(rows), rng.randint(0, len(rows))])
        price = rng.randint(1, 20)
        rows.insert(pos, rng.choice([
            [price, 0, 90], [price, None, 91], [price, NAN, 92], [NAN, 1, 93], [None, 1, 94], ['1', 1, 95],
            [0, 1, 96], [-0.0, 1, 97], [float('inf'), 1, 98], [price, 1, 0], (price, 1, 99), {0: price, 1: 1, 2: 5},
            [price], [], None, rows[0] if rows else [price, 1, 1],
        ]))
    return rng.choice([rows, rows, rows, tuple(rows), rows[::-1]])

def test_fill_matches_one_store_per_row():
    mixed_rows = [[1, 1, 1], [2, 1, 2], {0: 3, 1: 1, 2: 3}, [4, 1, 4], [5, 1, 5], [6, 1, 6]]
    for side_class in (Asks, CountedAsks, IndexedAsks):
        _assert_ctor_matches_ref(side_class, mixed_rows)
    same_nan = float('nan')
    indexed_cases = (
        [[1, 1, 'a'], [2, 1, 'b'], [3, 1, 'c'], [4, 1, 'd'], [5, 1, 'e'], [6, 1, 'a']],
        [[1, 1, 1], [2, 1, 2], [3, 1, 3], [4, 1, 1.0], [5, 1, 5], [6, 1, 6]],
        [[1, 1, same_nan], [2, 1, 'b'], [3, 1, 'c'], [4, 1, same_nan], [5, 1, 'e'], [6, 1, 'f']],
        [[1, 1, 'a'], [2, 1, 'c'], [2, 1, 'b'], [3, 1, 'd'], [4, 1, 'e'], [5, 1, 'f']],
        [[1, 1, 'a'], [2, 1, 'b'], [2, 1, 'c'], [3, 1, 'd'], [4, 1, 'e'], [5, 1, 'f']],
        [[1, 1, 'a'], [2, 1, 'b'], [3, 1, [1]], [4, 1, 'd'], [5, 1, 'e'], [6, 1, 'f']],
        [[None, 1, 'a'], [None, 1, 'b'], [None, 1, 'c'], [None, 1, 'd'], [None, 1, 'e'], [None, 1, 'f']],
        [[1, 1, 'a'], [2, 1, 'b'], [3, 1], [4, 1, 'd'], [5, 1, 'e'], [6, 1, 'f']],
    )
    for rows in indexed_cases:
        for side_class in (IndexedAsks, IndexedBids):
            _assert_ctor_matches_ref(side_class, rows)
    rng = random.Random(1)
    for _ in range(1000):
        for book_class, asks_class, bids_class in BOOKS:
            rows = {'asks': random_rows(rng, False), 'bids': random_rows(rng, True)}
            for key, side_class in (('asks', asks_class), ('bids', bids_class)):
                _assert_ctor_matches_ref(side_class, rows[key])
                snapshot = {key: copy.deepcopy(rows[key])}
                expected = side_class([[7, 1, 77]])
                expected.clear()
                error = attempt(lambda: reference_fill(expected, rows[key], False))
                book = book_class({key: [[7, 1, 77]]}, 5)
                side = book[key]
                assert attempt(lambda: book.reset(snapshot)) == error, rows[key]
                assert book[key] is side and state(side) == state(expected), rows[key]
                assert repr(snapshot[key]) == repr(rows[key])
                for price in (3, 7, 7.5):
                    for size in (4, 0):
                        delta = [price, size, 3]
                        assert attempt(lambda: side.storeArray(list(delta))) == attempt(lambda: expected.storeArray(list(delta)))
                        assert state(side) == state(expected), rows[key]

def test_rows_from_an_iterator_or_none():
    rows = [[price, 1] for price in range(1, 6)]
    assert Asks(iter(rows)) == rows
    book = OrderBook()
    book.reset({'asks': iter(rows), 'bids': (row for row in rows)})
    assert book['asks'] == rows and book['bids'] == rows[::-1]
    none_err = attempt(lambda: iter(None))
    for key in ('asks', 'bids'):
        assert attempt(lambda: OrderBook().reset({key: None})) == none_err
    assert attempt(lambda: Asks(None)) == none_err

def test_sorted_snapshot_row_ownership():
    plain_asks = [[i, 1] for i in range(1, 5)]
    counted_asks = [[i, 1, i] for i in range(1, 5)]
    indexed_asks = [[1, 1, 'a'], [2, 1, 'b'], [2, 1, 'c'], [3, 1, 'd'], [4, 1, 'e'], [5, 1, 'f']]
    indexed_bids = [[5, 1, 'a'], [4, 1, 'b'], [3, 1, 'c'], [2, 1, 'd'], [2, 1, 'e'], [1, 1, 'f']]
    specs = (
        (OrderBook, OrderBookSide, plain_asks, plain_asks[::-1], [5, 5]),
        (CountedOrderBook, CountedOrderBookSide, counted_asks, counted_asks[::-1], [5, 5, 1]),
        (IndexedOrderBook, IndexedOrderBookSide, indexed_asks, indexed_bids, [6, 5, 'z']),
    )
    for book_class, side_base, asks, bids, extra_delta in specs:
        store_array, calls = side_base.storeArray, []
        side_base.storeArray = lambda self, delta: calls.append(delta)
        try:
            copied = book_class({'asks': asks, 'bids': bids})
            stored = book_class()
            stored.reset({'asks': asks, 'bids': bids})
        finally:
            side_base.storeArray = store_array
        assert not calls, book_class
        for key, rows in (('asks', asks), ('bids', bids)):
            assert copied[key] == rows and stored[key] == rows
            assert all(a is not b for a, b in zip(copied[key], rows))
            assert all(a is b for a, b in zip(stored[key], rows))
            stored[key].storeArray(list(extra_delta))
            assert len(rows) == len(asks)

def test_indexed_reset_clears_hashmap_on_fast_path():
    book = IndexedOrderBook({
        'bids': [[100.0 - i, 1 if i == 0 else 2, c] for i, c in enumerate('abcdef')],
        'asks': [[101.0 + i, 1 if i == 0 else 2, c] for i, c in enumerate('ghijkl')],
    })
    book.reset({
        'bids': [[100.0, 3, 'a']] + [[99.5 - 0.5 * i, 1, f'x{i + 1}'] for i in range(5)],
        'asks': [[103.0, 4, 'g']] + [[104.0 + i, 1, f'y{i + 1}'] for i in range(5)],
    })
    assert 'b' not in book['bids']._hashmap and 'h' not in book['asks']._hashmap
    for side, delta in (('bids', [97.0, 5, 'b']), ('asks', [102.0, 6, 'h']), ('bids', [100.0, 0, 'a']), ('asks', [103.0, 0, 'g'])):
        book[side].storeArray(delta)
    assert len(book['bids']) == 6 and len(book['asks']) == 6
    assert 'a' not in book['bids']._hashmap and 'g' not in book['asks']._hashmap

def test_store_arrays_guards_non_empty_side():
    for side_class, init_rows, more_rows in (
        (Asks, [[10, 1], [20, 1]], [[i, 1] for i in range(1, 5)]),
        (CountedAsks, [[10, 1, 1], [20, 1, 1]], [[i, 1, 1] for i in range(1, 5)]),
        (IndexedAsks, [[10, 1, 'x'], [20, 1, 'y']], [[i + 1, 1, c] for i, c in enumerate('abcdef')]),
    ):
        expected, side = side_class(init_rows), side_class(init_rows)
        reference_fill(expected, more_rows, False)
        side._store_arrays(more_rows)
        assert len(side._index) == len(side) and state(side) == state(expected)

def test_copy_and_limit_after_fast_path():
    for book_class, asks, bids, trimmed_id_update, trimmed_id_delete in (
        (OrderBook, [[i, 1] for i in range(1, 9)], [[i, 1] for i in range(8, 0, -1)], [8, 2], [7, 0]),
        (CountedOrderBook, [[i, 1, 2] for i in range(1, 9)], [[i, 1, 2] for i in range(8, 0, -1)], [8, 2, 1], [7, 0, 0]),
        (IndexedOrderBook, [[i, 1, f'a{i}'] for i in range(1, 9)], [[i, 1, f'b{i}'] for i in range(8, 0, -1)], [8, 2, 'a8'], [7, 0, 'a7']),
    ):
        book = book_class({'asks': asks, 'bids': bids}, 3)
        cloned = book.copy()
        assert state(cloned['asks']) == state(book['asks']) and state(cloned['bids']) == state(book['bids'])
        assert all(a is not b for a, b in zip(cloned['asks'], book['asks']))
        assert cloned['asks']._index is not book['asks']._index
        if hasattr(book['asks'], '_hashmap'):
            assert cloned['asks']._hashmap is not book['asks']._hashmap
        book_t = book_class({}, 3)
        book_t.reset({'asks': [tuple(r) for r in asks], 'bids': [tuple(r) for r in bids]})
        assert all(type(r) is list for r in book_t.copy()['asks'])
        book.limit()
        assert len(book['asks']) == len(book['asks']._index) == len(book['bids']) == len(book['bids']._index) == 3
        if hasattr(book['asks'], '_hashmap'):
            assert len(book['asks']._hashmap) == 3 and 'a8' not in book['asks']._hashmap and 'a7' not in book['asks']._hashmap
        book['asks'].storeArray(list(trimmed_id_update))
        book['asks'].storeArray(list(trimmed_id_delete))
        assert len(book['asks']) == 4 and len(cloned['asks']) == 8

def test_custom_subclass_hooks_preserved():
    calls, removed = [], []

    class CustomAsks(Asks):
        def storeArray(self, delta):
            calls.append(delta)
            super().storeArray(delta)

        def remove_index(self, order):
            removed.append(order)

    side = CustomAsks([[i, 1] for i in range(1, 6)], 2)
    assert len(calls) == 5
    cloned = side.copy()
    assert len(calls) == 10 and list(cloned) == list(side)
    side.limit()
    assert len(removed) == 3 and len(side) == 2

def test_standalone_side_clear():
    specs = (
        (Asks, False, [[101.0 + i, i + 1] for i in range(6)]),
        (Bids, True, [[100.0 - i, i + 1] for i in range(6)]),
        (CountedAsks, False, [[101.0 + i, i + 1, i + 1] for i in range(6)]),
        (CountedBids, True, [[100.0 - i, i + 1, i + 1] for i in range(6)]),
        (IndexedAsks, False, [[101.0 + i, i + 1, f'a{i + 1}'] for i in range(6)]),
        (IndexedBids, True, [[100.0 - i, i + 1, f'b{i + 1}'] for i in range(6)]),
    )
    for side_class, is_bid, rows in specs:
        side = side_class(rows)
        side.clear()
        assert list(side) == [] and side._index == []
        if hasattr(side, '_hashmap'):
            assert side._hashmap == {}
            old_row = rows[0]
            side.storeArray([old_row[0], 0, old_row[2]])
            assert list(side) == [] and side._index == [] and side._hashmap == {}
            side.storeArray([old_row[0], 9, old_row[2]])
            expected_price = -old_row[0] if is_bid else old_row[0]
            assert len(side) == 1 and len(side._index) == 1 and side._hashmap == {old_row[2]: expected_price}
            side.clear()
        side.clear()
        assert list(side) == [] and side._index == []
        first, second = list(rows[1]), list(rows[0])
        side.storeArray(first)
        side.storeArray(second)
        assert state(side) == state(side_class([first, second]))
        side.clear()
        side._store_arrays([list(r) for r in rows])
        assert state(side) == state(side_class(rows))

def test_ws_order_book_python_regressions():
    for fn in (
        test_fill_matches_one_store_per_row, test_rows_from_an_iterator_or_none,
        test_sorted_snapshot_row_ownership, test_indexed_reset_clears_hashmap_on_fast_path,
        test_store_arrays_guards_non_empty_side, test_copy_and_limit_after_fast_path,
        test_custom_subclass_hooks_preserved, test_standalone_side_clear,
    ):
        fn()

if __name__ == '__main__':
    test_ws_order_book_python_regressions()
    print('test_order_book_native: all tests passed')
