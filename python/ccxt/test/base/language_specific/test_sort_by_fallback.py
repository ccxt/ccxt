import os
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

from ccxt.base.exchange import BaseExchange  # noqa: E402

def _assert_raises(exc_cls, fn):
    try:
        fn()
        raise AssertionError(f'expected {exc_cls.__name__}')
    except exc_cls:
        pass

def test_sort_by_fallback():
    sort_by = BaseExchange.sort_by
    cases = (
        (([{'x': 5}, {'x': 2}, {'x': 4}], 'x'), [{'x': 2}, {'x': 4}, {'x': 5}]),
        (([[3.0, 1.0], [1.0, 2.0], [2.0, 3.0]], 0, True), [[3.0, 1.0], [2.0, 3.0], [1.0, 2.0]]),
        (([{'x': None}, {'x': 5}, {'x': 0}], 'x'), [{'x': None}, {'x': 0}, {'x': 5}]),
        (([{'x': None}, {'x': 5}], 'x', False, 10), [{'x': 5}, {'x': None}]),
        (([{'x': None}, {'x': 5}, {'x': 0}], 'x', True), [{'x': 5}, {'x': None}, {'x': 0}]),
        (([{'code': 'b'}, {'code': None}, {'code': 'a'}], 'code', False, ''), [{'code': None}, {'code': 'a'}, {'code': 'b'}]),
        (([{'x': None}, {'x': None}, {'x': None}], 'x', False, ''), [{'x': None}, {'x': None}, {'x': None}]),
        ((iter([{'x': None}, {'x': 5}, {'x': 0}]), 'x'), [{'x': None}, {'x': 0}, {'x': 5}]),
        (((d for d in [{'x': None}, {'x': 5}]), 'x', False, 10), [{'x': 5}, {'x': None}]),
        ((({'x': None}, {'x': 5}, {'x': 0}), 'x'), [{'x': None}, {'x': 0}, {'x': 5}]),
    )
    for args, expected in cases:
        assert sort_by(*args) == expected
    _assert_raises(KeyError, lambda: sort_by([{'y': 1}], 'x'))
    _assert_raises(TypeError, lambda: sort_by([{'x': None}, {'x': None}], 'x', False, None))

def test_sort_by_2_fallback():
    sort_by_2 = BaseExchange.sort_by_2
    cases = (
        (([{'x': 2, 'y': 3}, {'x': 1, 'y': 5}, {'x': 2, 'y': 1}], 'x', 'y'), [{'x': 1, 'y': 5}, {'x': 2, 'y': 1}, {'x': 2, 'y': 3}]),
        (([{'x': 1, 'y': 2}, {'x': 2, 'y': 1}], 'x', 'y', True), [{'x': 2, 'y': 1}, {'x': 1, 'y': 2}]),
        (([{'sym': 'b', 'id': '1'}, {'sym': None, 'id': '2'}, {'sym': 'a', 'id': '3'}], 'sym', 'id'), [{'sym': None, 'id': '2'}, {'sym': 'a', 'id': '3'}, {'sym': 'b', 'id': '1'}]),
        (([{'x': 1, 'y': 'b'}, {'x': 1, 'y': None}, {'x': 1, 'y': 'a'}], 'x', 'y'), [{'x': 1, 'y': None}, {'x': 1, 'y': 'a'}, {'x': 1, 'y': 'b'}]),
        (([{'x': None, 'y': 2}, {'x': None, 'y': 1}], 'x', 'y'), [{'x': None, 'y': 1}, {'x': None, 'y': 2}]),
        ((iter([{'sym': 'b', 'id': '1'}, {'sym': None, 'id': '2'}, {'sym': 'a', 'id': '3'}]), 'sym', 'id'), [{'sym': None, 'id': '2'}, {'sym': 'a', 'id': '3'}, {'sym': 'b', 'id': '1'}]),
        (((d for d in [{'x': 1, 'y': 'b'}, {'x': 1, 'y': None}, {'x': 1, 'y': 'a'}]), 'x', 'y'), [{'x': 1, 'y': None}, {'x': 1, 'y': 'a'}, {'x': 1, 'y': 'b'}]),
    )
    for args, expected in cases:
        assert sort_by_2(*args) == expected
    _assert_raises(KeyError, lambda: sort_by_2([{'y': 1}], 'x', 'y'))
    _assert_raises(TypeError, lambda: sort_by_2([{'timestamp': None, 'id': '1'}, {'timestamp': 5, 'id': '2'}], 'timestamp', 'id'))
    _assert_raises(TypeError, lambda: sort_by_2(iter([{'x': None, 'y': 1}, {'x': 2, 'y': 2}]), 'x', 'y'))
