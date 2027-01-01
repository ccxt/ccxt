# -*- coding: utf-8 -*-

import sys
from bisect import bisect_left
from itertools import islice
from operator import lt

"""Author: Carlo Revelli"""
"""Fast bisect bindings"""
"""https://github.com/python/cpython/blob/master/Modules/_bisectmodule.c"""
"""Performs a binary search when inserting keys in sorted order"""


class OrderBookSide(list):
    side = None  # set to True for bids and False for asks

    def __init__(self, deltas=[], depth=None):
        super(OrderBookSide, self).__init__()
        self._depth = depth or sys.maxsize
        # parallel to self
        self._index = []
        self._store_arrays(deltas, True)

    # fills an empty side, snapshots mostly arrive sorted and need no search per row
    def _store_arrays(self, deltas, copy=False):
        # below four rows the loop is faster, bbo feeds reset one level per message
        if type(deltas) is list and len(deltas) > 3 and self._store_sorted(deltas, copy):
            return
        for delta in deltas:
            self.storeArray(list(delta) if copy else delta)

    # returns False with the side untouched when the rows have to go through storeArray:
    # counted and indexed sides, unordered or repeated prices, NaN, empty levels, bad rows
    def _store_sorted(self, deltas, copy):
        if type(self).storeArray is not OrderBookSide.storeArray:
            return False
        # only plain rows can be read here and read again by storeArray
        if not {list, tuple}.issuperset(map(type, deltas)):
            return False
        try:
            if self.side:
                keys = [-delta[0] for delta in deltas if delta[1]]
            else:
                keys = [delta[0] for delta in deltas if delta[1]]
            if len(keys) != len(deltas) or not all(map(lt, keys, islice(keys, 1, None))):
                return False
        except Exception:
            return False  # storeArray raises it again after storing the rows before it
        self._index.extend(keys)
        self.extend([list(delta) for delta in deltas] if copy else deltas)
        return True

    def store_array(self, delta):
        return self.storeArray(delta)

    def storeArray(self, delta):
        price = delta[0]
        size = delta[1]
        index_price = -price if self.side else price
        keys = self._index
        index = bisect_left(keys, index_price)
        if size:
            if index < len(keys) and keys[index] == index_price:
                self[index][1] = size
            else:
                keys.insert(index, index_price)
                self.insert(index, delta)
        elif index < len(keys) and keys[index] == index_price:
            del keys[index]
            del self[index]

    def store(self, price, size):
        self.storeArray([price, size])

    def limit(self):
        difference = len(self) - self._depth
        for _ in range(difference):
            self.remove_index(self.pop())
            self._index.pop()

    def remove_index(self, order):
        pass

    # no __getitem__ override: list.__getitem__ already returns a plain list
    # when slicing a subclass, and overriding it made every access ~3x slower

    def __eq__(self, other):
        if isinstance(other, list):
            return list(self) == other
        return super(OrderBookSide, self).__eq__(other)

    def __repr__(self):
        return str(list(self))

    def copy(self):
        return self.__class__([delta[:] for delta in self], self._depth)

# -----------------------------------------------------------------------------
# overwrites absolute volumes at price levels
# or deletes price levels based on order counts (3rd value in a bidask delta)
# this class stores vector arrays of values indexed by price


class CountedOrderBookSide(OrderBookSide):
    def __init__(self, deltas=[], depth=None):
        super(CountedOrderBookSide, self).__init__(deltas, depth)

    def storeArray(self, delta):
        price = delta[0]
        size = delta[1]
        count = delta[2]
        index_price = -price if self.side else price
        keys = self._index
        index = bisect_left(keys, index_price)
        if size and count:
            if index < len(keys) and keys[index] == index_price:
                order = self[index]
                order[1] = size
                order[2] = count
            else:
                keys.insert(index, index_price)
                self.insert(index, delta)
        elif index < len(keys) and keys[index] == index_price:
            del keys[index]
            del self[index]

    def store(self, price, size, count):
        self.storeArray([price, size, count])

# -----------------------------------------------------------------------------
# indexed by order ids (3rd value in a bidask delta)


class IndexedOrderBookSide(OrderBookSide):
    def __init__(self, deltas=[], depth=None):
        self._hashmap = {}
        super(IndexedOrderBookSide, self).__init__(deltas, depth)

    def storeArray(self, delta):
        price = delta[0]
        if price is not None:
            index_price = -price if self.side else price
        else:
            index_price = None
        size = delta[1]
        order_id = delta[2]
        hashmap = self._hashmap
        keys = self._index
        if size:
            if order_id in hashmap:
                old_price = hashmap[order_id]
                index_price = index_price or old_price
                # in case the price is not defined
                delta[0] = abs(index_price)
                # matches if price is not defined or if price matches
                if index_price == old_price:
                    # just overwrite the old index
                    index = bisect_left(keys, index_price)
                    while self[index][2] != order_id:
                        index += 1
                    keys[index] = index_price
                    self[index] = delta
                    return
                else:
                    # remove old price level
                    old_index = bisect_left(keys, old_price)
                    while self[old_index][2] != order_id:
                        old_index += 1
                    del keys[old_index]
                    del self[old_index]
            # insert new price level
            hashmap[order_id] = index_price
            index = bisect_left(keys, index_price)
            length = len(keys)
            while index < length and keys[index] == index_price and self[index][2] < order_id:
                index += 1
            keys.insert(index, index_price)
            self.insert(index, delta)
        elif order_id in hashmap:
            old_price = hashmap[order_id]
            index = bisect_left(keys, old_price)
            while self[index][2] != order_id:
                index += 1
            del keys[index]
            del self[index]
            del hashmap[order_id]

    def remove_index(self, order):
        order_id = order[2]
        if order_id in self._hashmap:
            del self._hashmap[order_id]

    def clear(self):
        # the ids go with the rows, a leftover id sends storeArray past the end
        super(IndexedOrderBookSide, self).clear()
        self._hashmap.clear()

    def store(self, price, size, order_id):
        self.storeArray([price, size, order_id])

# -----------------------------------------------------------------------------
# a more elegant syntax is possible here, but native inheritance is portable

class Asks(OrderBookSide): side = False                                     # noqa
class Bids(OrderBookSide): side = True                                      # noqa
class CountedAsks(CountedOrderBookSide): side = False                       # noqa
class CountedBids(CountedOrderBookSide): side = True                        # noqa
class IndexedAsks(IndexedOrderBookSide): side = False                       # noqa
class IndexedBids(IndexedOrderBookSide): side = True                        # noqa
