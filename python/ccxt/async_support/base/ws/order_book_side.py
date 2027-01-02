# -*- coding: utf-8 -*-

import sys
from bisect import bisect_left
from itertools import islice
from operator import itemgetter, le, lt

"""Author: Carlo Revelli"""
"""Fast bisect bindings"""
"""https://github.com/python/cpython/blob/master/Modules/_bisectmodule.c"""
"""Performs a binary search when inserting keys in sorted order"""

_ROW_TYPES = frozenset((list, tuple))
_ITEM2 = itemgetter(2)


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
        if type(deltas) is list and len(deltas) > 3 and not self and not self._index and self._store_sorted(deltas, copy):
            return
        if copy:
            for delta in deltas:
                self.storeArray(list(delta))
        else:
            for delta in deltas:
                self.storeArray(delta)

    # returns False with the side untouched when the rows have to go through storeArray:
    # subclasses, unordered or repeated prices, NaN, empty levels, bad rows
    def _store_sorted(self, deltas, copy):
        if type(self).storeArray is not OrderBookSide.storeArray:
            return False
        d0 = deltas[0]
        d1 = deltas[1]
        dm = deltas[-2]
        dn = deltas[-1]
        if not (type(d0) in _ROW_TYPES and type(d1) in _ROW_TYPES and type(dm) in _ROW_TYPES and type(dn) in _ROW_TYPES):
            return False
        try:
            if not (d0[1] and d1[1] and dm[1] and dn[1]):
                return False
            if self.side:
                if not (d0[0] > d1[0] > dm[0] > dn[0]):
                    return False
            else:
                if not (d0[0] < d1[0] < dm[0] < dn[0]):
                    return False
            # only plain rows can be read here and read again by storeArray
            if not _ROW_TYPES.issuperset(map(type, deltas)):
                return False
            if self.side:
                keys = [-delta[0] for delta in deltas if delta[1]]
            else:
                keys = [delta[0] for delta in deltas if delta[1]]
            if len(keys) != len(deltas):
                return False
            it = iter(keys)
            next(it)
            if not all(map(lt, keys, it)):
                return False
        except Exception:
            return False  # storeArray raises it again after storing the rows before it
        self._index = keys
        self.extend(map(list, deltas) if copy else deltas)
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
        depth = self._depth
        if len(self) > depth:
            if depth >= 0 and type(self).remove_index is OrderBookSide.remove_index:
                del self[depth:]
                del self._index[depth:]
            else:
                for _ in range(len(self) - depth):
                    self.remove_index(self.pop())
                    self._index.pop()

    def remove_index(self, order):
        pass

    def clear(self):
        super(OrderBookSide, self).clear()
        self._index.clear()

    # no __getitem__ override: list.__getitem__ already returns a plain list
    # when slicing a subclass, and overriding it made every access ~3x slower

    def __eq__(self, other):
        if isinstance(other, list):
            return list(self) == other
        return super(OrderBookSide, self).__eq__(other)

    def __repr__(self):
        return str(list(self))

    def _copy_side(self):
        copied = self.__class__([], self._depth)
        copied._index = self._index[:]
        copied.extend(map(list, self))
        return copied

    def copy(self):
        if type(self).storeArray is OrderBookSide.storeArray:
            return self._copy_side()
        return self.__class__([delta[:] for delta in self], self._depth)

# -----------------------------------------------------------------------------
# overwrites absolute volumes at price levels
# or deletes price levels based on order counts (3rd value in a bidask delta)
# this class stores vector arrays of values indexed by price


class CountedOrderBookSide(OrderBookSide):
    def __init__(self, deltas=[], depth=None):
        super(CountedOrderBookSide, self).__init__(deltas, depth)

    def _store_sorted(self, deltas, copy):
        if type(self).storeArray is not CountedOrderBookSide.storeArray:
            return False
        d0 = deltas[0]
        d1 = deltas[1]
        dm = deltas[-2]
        dn = deltas[-1]
        if not (type(d0) in _ROW_TYPES and type(d1) in _ROW_TYPES and type(dm) in _ROW_TYPES and type(dn) in _ROW_TYPES):
            return False
        try:
            if not (d0[1] and d0[2] and d1[1] and d1[2] and dm[1] and dm[2] and dn[1] and dn[2]):
                return False
            if self.side:
                if not (d0[0] > d1[0] > dm[0] > dn[0]):
                    return False
            else:
                if not (d0[0] < d1[0] < dm[0] < dn[0]):
                    return False
            if not _ROW_TYPES.issuperset(map(type, deltas)):
                return False
            if self.side:
                keys = [-delta[0] for delta in deltas if delta[1] and delta[2]]
            else:
                keys = [delta[0] for delta in deltas if delta[1] and delta[2]]
            if len(keys) != len(deltas):
                return False
            it = iter(keys)
            next(it)
            if not all(map(lt, keys, it)):
                return False
        except Exception:
            return False
        self._index = keys
        self.extend(map(list, deltas) if copy else deltas)
        return True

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

    def copy(self):
        if type(self).storeArray is CountedOrderBookSide.storeArray:
            return self._copy_side()
        return self.__class__([delta[:] for delta in self], self._depth)

    def store(self, price, size, count):
        self.storeArray([price, size, count])

# -----------------------------------------------------------------------------
# indexed by order ids (3rd value in a bidask delta)


class IndexedOrderBookSide(OrderBookSide):
    def __init__(self, deltas=[], depth=None):
        self._hashmap = {}
        super(IndexedOrderBookSide, self).__init__(deltas, depth)

    def _store_sorted(self, deltas, copy):
        # below six rows building the id dict outweighs bisect_left
        if type(self).storeArray is not IndexedOrderBookSide.storeArray or self._hashmap or len(deltas) < 6:
            return False
        d0 = deltas[0]
        d1 = deltas[1]
        dm = deltas[-2]
        dn = deltas[-1]
        if not (type(d0) in _ROW_TYPES and type(d1) in _ROW_TYPES and type(dm) in _ROW_TYPES and type(dn) in _ROW_TYPES):
            return False
        try:
            if not (d0[1] and d1[1] and dm[1] and dn[1]):
                return False
            p0, p1, pm, pn = d0[0], d1[0], dm[0], dn[0]
            if self.side:
                if not (p0 >= p1 >= pm >= pn):
                    return False
            else:
                if not (p0 <= p1 <= pm <= pn):
                    return False
            if (p0 == p1 and not (d0[2] < d1[2])) or (pm == pn and not (dm[2] < dn[2])) or d0[2] == dn[2]:
                return False
            if not _ROW_TYPES.issuperset(map(type, deltas)):
                return False
            if self.side:
                keys = [-delta[0] for delta in deltas if delta[1]]
            else:
                keys = [delta[0] for delta in deltas if delta[1]]
            if len(keys) != len(deltas):
                return False
            it = iter(keys)
            next(it)
            if not all(map(lt, keys, it)):
                it2 = iter(keys)
                next(it2)
                if not all(map(le, keys, it2)):
                    return False
                ids = list(map(_ITEM2, deltas))
                k_it = iter(keys)
                next(k_it)
                id_it = iter(ids)
                next(id_it)
                # avoid tuple comparison so Python's identity short-circuit cannot mask NaN/None
                if not all(a < b or (a == b and ia < ib) for a, b, ia, ib in zip(keys, k_it, ids, id_it)):
                    return False
                hashmap = dict(zip(ids, keys))
            else:
                hashmap = dict(zip(map(_ITEM2, deltas), keys))
            if len(hashmap) != len(deltas):
                return False
        except Exception:
            return False
        self._hashmap = hashmap
        self._index = keys
        self.extend(map(list, deltas) if copy else deltas)
        return True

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

    def limit(self):
        depth = self._depth
        if len(self) > depth:
            if depth >= 0 and type(self).remove_index is IndexedOrderBookSide.remove_index:
                hashmap = self._hashmap
                for order in islice(self, depth, None):
                    hashmap.pop(order[2], None)
                del self[depth:]
                del self._index[depth:]
            else:
                super(IndexedOrderBookSide, self).limit()

    def remove_index(self, order):
        order_id = order[2]
        if order_id in self._hashmap:
            del self._hashmap[order_id]

    def clear(self):
        # the ids go with the rows, a leftover id sends storeArray past the end
        super(IndexedOrderBookSide, self).clear()
        self._hashmap.clear()

    def copy(self):
        if type(self).storeArray is IndexedOrderBookSide.storeArray:
            copied = self._copy_side()
            copied._hashmap = self._hashmap.copy()
            return copied
        return self.__class__([delta[:] for delta in self], self._depth)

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
