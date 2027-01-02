import os
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

from ccxt.async_support.base.ws.cache import (  # noqa: F402
    ArrayCache, ArrayCacheByTimestamp, ArrayCacheBySymbolById,
    ArrayCacheByOutcomeById, ArrayCacheBySymbolBySide,
)

# Hand-written python-only cache regression tests (not transpiled).
def _assert_raises(exc_cls, fn, msg):
    try:
        fn()
        assert False, msg
    except exc_cls:
        pass

def test_max_size_zero_is_unbounded():
    array_cache = ArrayCache(0)
    for i in range(5):
        array_cache.append({'symbol': 'BTC/USDT', 'data': i})
    assert len(array_cache) == 5 and array_cache[0]['data'] == 0 and array_cache[4]['data'] == 4
    by_symbol_id = ArrayCacheBySymbolById(0)
    for i in range(5):
        by_symbol_id.append({'symbol': 'BTC/USDT', 'id': str(i), 'amount': i})
    assert len(by_symbol_id) == 5 and len(by_symbol_id.hashmap['BTC/USDT']) == 5
    by_timestamp = ArrayCacheByTimestamp(0)
    for i in range(5):
        by_timestamp.append([i * 10, i, i, i, i, i])
    assert len(by_timestamp) == 5
    bounded = ArrayCache(2)
    for i in range(5):
        bounded.append({'symbol': 'BTC/USDT', 'data': i})
    assert len(bounded) == 2 and bounded[0]['data'] == 3 and bounded[1]['data'] == 4

def test_index_token_does_not_collide_across_the_field_boundary():
    specs = (
        (ArrayCacheBySymbolById, 'symbol', 'id', 'amount', 'BTC/USDT1', '2', 'BTC/USDT', '12'),
        (ArrayCacheBySymbolBySide, 'symbol', 'side', 'contracts', 'BTC/USDT1', 'long', 'BTC/USDT', '1long'),
        (ArrayCacheByOutcomeById, 'outcome', 'id', 'amount', 'YES1', '2', 'YES', '12'),
    )
    for cls, k1, k2, vk, a1, a2, b1, b2 in specs:
        cache = cls()
        cache.append({k1: a1, k2: a2, vk: 1})
        cache.append({k1: b1, k2: b2, vk: 2})
        assert len(cache) == 2
        cache.append({k1: b1, k2: b2, vk: 3})
        assert len(cache) == 2
        assert cache[0][k1] == a1 and cache[0][k2] == a2 and cache[0][vk] == 1
        assert cache[1][k1] == b1 and cache[1][k2] == b2 and cache[1][vk] == 3

def test_numeric_id_does_not_raise():
    cache = ArrayCacheBySymbolById()
    for item in ({'symbol': 'BTC/USDT', 'id': 1, 'amount': 1}, {'symbol': 'BTC/USDT', 'id': 2, 'amount': 2}, {'symbol': 'BTC/USDT', 'id': 1, 'amount': 3}):
        cache.append(item)
    assert len(cache) == 2 and cache[0]['id'] == 2 and cache[1]['id'] == 1 and cache[1]['amount'] == 3
    assert cache.get_limit('BTC/USDT', 5) == 2
    none_id = ArrayCacheBySymbolById()
    none_id.append({'symbol': 'BTC/USDT', 'id': None, 'amount': 1})
    none_id.append({'symbol': 'BTC/USDT', 'id': None, 'amount': 2})
    assert len(none_id) == 1 and none_id[0]['amount'] == 2

def test_clear_resets_the_sidecar_bookkeeping():
    cache = ArrayCacheBySymbolById()
    cache.append({'symbol': 'BTC/USDT', 'id': 'a', 'amount': 1})
    cache.append({'symbol': 'ETH/USDT', 'id': 'b', 'amount': 1})
    assert len(cache) == 2
    cache.clear()
    assert len(cache) == 0 and cache.hashmap == {} and len(cache._index) == 0 and cache.get_limit(None, 5) == 0
    cache.append({'symbol': 'BTC/USDT', 'id': 'a', 'amount': 2})
    cache.append({'symbol': 'ETH/USDT', 'id': 'b', 'amount': 2})
    assert len(cache) == 2 and cache[0]['symbol'] == 'BTC/USDT' and cache[0]['amount'] == 2
    assert cache[1]['symbol'] == 'ETH/USDT' and cache[1]['amount'] == 2 and cache.get_limit(None, 5) == 2
    plain = ArrayCache()
    plain.append({'symbol': 'BTC/USDT', 'data': 1})
    plain.append({'symbol': 'BTC/USDT', 'data': 2})
    plain.clear()
    assert len(plain) == 0 and plain.get_limit(None, 5) == 0 and plain.get_limit('BTC/USDT', 5) == 5
    plain.append({'symbol': 'BTC/USDT', 'data': 3})
    assert plain.get_limit(None, 5) == 1
    by_timestamp = ArrayCacheByTimestamp()
    for i in range(3):
        by_timestamp.append([i * 10, i, i, i, i, i])
    by_timestamp.clear()
    assert len(by_timestamp) == 0 and by_timestamp.hashmap == {} and by_timestamp.get_limit(None, None) == 0
    for i in range(3):
        by_timestamp.append([i * 10, i, i, i, i, i])
    assert len(by_timestamp) == 3 and by_timestamp.get_limit(None, None) == 3
    positions = ArrayCacheBySymbolBySide()
    positions.append({'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 1})
    positions.clear()
    assert len(positions) == 0 and positions.hashmap == {} and len(positions._index) == 0
    positions.append({'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 2})
    assert len(positions) == 1 and positions[0]['contracts'] == 2

def test_by_symbol_by_side_does_not_evict():
    cache = ArrayCacheBySymbolBySide(2)
    for sym, contracts in (('BTC/USDT', 1), ('ETH/USDT', 2), ('XRP/USDT', 3)):
        cache.append({'symbol': sym, 'side': 'long', 'contracts': contracts})
    assert len(cache) == 3 and len(cache.hashmap) == 3
    assert [cache[i]['symbol'] for i in range(3)] == ['BTC/USDT', 'ETH/USDT', 'XRP/USDT']
    cache.append({'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 4})
    assert len(cache) == 3 and cache[2]['symbol'] == 'BTC/USDT' and cache[2]['contracts'] == 4

def test_partial_update_merges_into_the_cached_row():
    cache = ArrayCacheBySymbolById()
    cache.append({'symbol': 'BTC/USDT', 'id': '1', 'status': 'open', 'amount': 5, 'fee': {'cost': 0.1, 'currency': 'USDT'}})
    cache.append({'symbol': 'BTC/USDT', 'id': '1', 'status': 'closed'})
    assert len(cache) == 1 and cache[0]['status'] == 'closed' and cache[0]['amount'] == 5
    assert cache[0]['fee'] == {'cost': 0.1, 'currency': 'USDT'}
    positions = ArrayCacheBySymbolBySide()
    positions.append({'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 5, 'entryPrice': 100})
    positions.append({'symbol': 'BTC/USDT', 'side': 'long', 'contracts': 3})
    assert len(positions) == 1 and positions[0]['contracts'] == 3 and positions[0]['entryPrice'] == 100
    by_timestamp = ArrayCacheByTimestamp()
    by_timestamp.append([1000, 1, 2, 0.5, 1.5, 100])
    by_timestamp.append([1000, 9, 8])
    assert len(by_timestamp) == 1 and by_timestamp[0] == [1000, 9, 8]

def test_eviction_drops_the_empty_outer_bucket():
    cache = ArrayCacheBySymbolById(2)
    for sym, oid, amt in (('BTC/USDT', '1', 1), ('ETH/USDT', '2', 2), ('XRP/USDT', '3', 3)):
        cache.append({'symbol': sym, 'id': oid, 'amount': amt})
    assert len(cache) == 2 and 'BTC/USDT' not in cache.hashmap and len(cache._index) == 2
    assert sorted(cache.hashmap.keys()) == ['ETH/USDT', 'XRP/USDT']
    multi = ArrayCacheBySymbolById(2)
    for i in (1, 2, 3):
        multi.append({'symbol': 'BTC/USDT', 'id': str(i), 'amount': i})
    assert len(multi) == 2 and sorted(multi.hashmap['BTC/USDT'].keys()) == ['2', '3']
    multi.append({'symbol': 'BTC/USDT', 'id': '1', 'amount': 4})
    assert len(multi) == 2 and multi[1]['id'] == '1' and multi[1]['amount'] == 4
    assert sorted(multi.hashmap['BTC/USDT'].keys()) == ['1', '3']

def test_slices_match_lists():
    for size in (0, 1, 2, 9, 63, 64, 65, 66, 100, 129, 257, 1024):
        cache = ArrayCache()
        rows = [{'symbol': 'BTC/USDT', 'i': i} for i in range(size)]
        for row in rows:
            cache.append(row)
        bounds = (None, -10**30, -size - 1, -size, -2, -1, 0, 1, 2, size - 1, size, size + 1, 10**30)
        for start in bounds:
            for stop in bounds:
                for step in (None, 1, 2, 3, -1, -2, -3, 10**30, -10**30):
                    sel = slice(start, stop, step)
                    expected, actual = rows[sel], cache[sel]
                    assert type(actual) is list and actual == expected, (size, sel)
                    assert all(a is b for a, b in zip(actual, expected))
        _assert_raises(ValueError, lambda: cache[::0], 'a zero slice step must raise')
        snapshot = cache[:]
        snapshot.clear()
        assert len(cache) == size

def test_slice_bounds_can_mutate_cache():
    cache = ArrayCache()
    for i in range(100):
        cache.append({'symbol': 'A', 'value': i})

    class ShrinkingBound:
        def __index__(self):
            cache.clear()
            return 0

    _assert_raises(IndexError, lambda: cache[ShrinkingBound():], 'mutating bounds must preserve the original index error')

def test_ws_cache_python_regressions():
    for fn in (
        test_slices_match_lists, test_slice_bounds_can_mutate_cache, test_max_size_zero_is_unbounded,
        test_index_token_does_not_collide_across_the_field_boundary, test_numeric_id_does_not_raise,
        test_clear_resets_the_sidecar_bookkeeping, test_by_symbol_by_side_does_not_evict,
        test_partial_update_merges_into_the_cached_row, test_eviction_drops_the_empty_outer_bucket,
    ):
        fn()

if __name__ == '__main__':
    test_ws_cache_python_regressions()
    print('test_cache_native passed')
