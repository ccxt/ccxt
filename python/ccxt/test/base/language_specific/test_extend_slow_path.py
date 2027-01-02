import collections
import os
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

import ccxt.async_support as ccxt  # noqa: F402

# Pins Exchange.extend() slow paths: 1 arg, 3+ args, and OrderedDict first arg.
def test_extend_slow_path():
    exchange = ccxt.Exchange({'id': 'regirock'})
    only = {'a': 1, 'b': 2}
    single = exchange.extend(only)
    assert single == {'a': 1, 'b': 2} and single is not only, 'extend(dict) should return an independent equal copy'
    only['a'] = 999
    assert single['a'] == 1, 'extend(dict) result must not alias the input'
    assert exchange.extend({'a': 1}, {'b': 2}, {'a': 3, 'c': 4}) == {'a': 3, 'b': 2, 'c': 4}, '3 args merge left-to-right'
    assert exchange.extend({'a': 1}, {'b': 2}, {'c': 3}, {'d': 4}) == {'a': 1, 'b': 2, 'c': 3, 'd': 4}, '4 args merge all'
    ordered = collections.OrderedDict([('z', 1), ('a', 2)])
    result = exchange.extend(ordered, {'m': 3})
    assert isinstance(result, collections.OrderedDict), 'extend(OrderedDict, dict) should preserve OrderedDict'
    assert list(result.items()) == [('z', 1), ('a', 2), ('m', 3)], 'extend(OrderedDict, dict) should preserve insertion order'
    assert list(ordered.keys()) == ['z', 'a'], 'extend() must not mutate the original OrderedDict'
