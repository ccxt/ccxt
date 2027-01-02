from __future__ import annotations

from bisect import bisect_left
import collections
from itertools import islice


class Delegate:
    def __init__(self, name: str, delegated: str) -> None:
        self.name = name
        self.delegated = delegated

    def __get__(self, instance: BaseCache | None, owner: type):
        deque = getattr(instance, self.delegated)
        return getattr(deque, self.name)


class BaseCache(list):
    """Mutable cache for serialized use on its owning asyncio event loop.

    Cache reads and writes are synchronous but are not protected against other
    threads. Keep access on the owning loop, or externally synchronize all
    reads and mutations, including changes through returned row references.
    Slices are shallow lists, not thread-safe snapshots; concurrent deque
    mutation during slice traversal may raise RuntimeError.
    """

    # implicitly called magic methods don't invoke __getattribute__
    # https://docs.python.org/3/reference/datamodel.html#special-method-lookup
    # all method lookups obey the descriptor protocol
    # this is how the implicit api is defined in ccxt
    __iter__ = Delegate('__iter__', '_deque')
    __setitem__ = Delegate('__setitem__', '_deque')
    __delitem__ = Delegate('__delitem__', '_deque')
    __len__ = Delegate('__len__', '_deque')
    __contains__ = Delegate('__contains__', '_deque')
    __reversed__ = Delegate('__reversed__', '_deque')
    pop = Delegate('pop', '_deque')

    def __init__(self, max_size: int | None = None) -> None:
        super(BaseCache, self).__init__()
        self.max_size = max_size
        # a falsy max_size means unbounded, mirroring the `this.maxSize && ...`
        # truthiness guard in ts/src/base/ws/Cache.ts - a max_size of 0 arises
        # from .filter() copy-construction, and deque(maxlen=0) would silently
        # discard every appended row while getLimit still reports new updates
        self._deque = collections.deque([], max_size or None)

    def __eq__(self, other: object) -> bool:
        return list(self) == other

    def __repr__(self) -> str:
        return str(list(self))

    def __add__(self, other: list) -> list:
        return list(self) + other

    def __getitem__(self, item):
        # deque doesn't support slicing
        deque = super(list, self).__getattribute__('_deque')
        if isinstance(item, slice):
            size = len(deque)
            start, stop, step = item.indices(size)
            indices = range(start, stop, step)
            count = len(indices)
            if count == 0:
                return []
            if count <= 64 or abs(step) != 1 or len(deque) != size:
                # Keep direct probes for small or strided slices: walking all
                # skipped entries can cost more than indexing those rows.
                # A slice bound's __index__ can mutate storage; retain the
                # original indexing errors if normalization changed its size.
                return [deque[i] for i in indices]
            # Repeated deque indexing makes a full slice quadratic. Traverse
            # once from the nearer end, so small tail slices stay cheap too.
            last = indices[-1]
            low, high = (start, last) if step > 0 else (last, start)
            if low <= size - 1 - high:
                result = list(islice(deque, low, high + 1))
                if step < 0:
                    result.reverse()
            else:
                result = list(islice(reversed(deque), size - 1 - high, size - low))
                if step > 0:
                    result.reverse()
            return result
        else:
            return deque[item]

    # subclasses extend this to also reset their own bookkeeping - clearing only
    # the deque would leave the hashmap/index sidecars pointing at rows that no
    # longer exist, so the next re-append of a known id raises IndexError
    def clear(self) -> None:
        self._deque.clear()

    # to be overriden
    def getLimit(self, symbol: str | None, limit: int | None) -> int | None:
        pass

    # support transpiled snake_case calls
    def get_limit(self, symbol: str | None, limit: int | None) -> int | None:
        return self.getLimit(symbol, limit)


class ArrayCache(BaseCache):
    def __init__(self, max_size: int | None = None) -> None:
        super(ArrayCache, self).__init__(max_size)
        self.hashmap = {}
        self._nested_new_updates_by_symbol = False
        self._new_updates_by_symbol = {}
        # subclasses that count distinct ids/sides keep the identifiers seen since
        # the last getLimit here, so _new_updates_by_symbol only ever holds the
        # resulting integer count and getLimit never has to type-check its values
        self._seen_updates_by_symbol = {}
        # the same, but cleared only by the GLOBAL getLimit() scope - the two poll
        # scopes are independent, so each needs its own memory of what it has seen
        self._seen_updates_all = {}
        self._clear_updates_by_symbol = {}
        self._all_new_updates = 0
        self._clear_all_updates = False

    def clear(self) -> None:
        super(ArrayCache, self).clear()
        self.hashmap.clear()
        self._new_updates_by_symbol.clear()
        self._seen_updates_by_symbol.clear()
        self._seen_updates_all.clear()
        self._clear_updates_by_symbol.clear()
        self._all_new_updates = 0
        self._clear_all_updates = False

    def getLimit(self, symbol: str | None, limit: int | None) -> int | None:
        if symbol is None:
            new_updates_value = self._all_new_updates
            self._clear_all_updates = True
        else:
            # always an integer - subclasses write len(seen set) back into this map
            new_updates_value = self._new_updates_by_symbol.get(symbol)
            self._clear_updates_by_symbol[symbol] = True

        if new_updates_value is None:
            return limit
        elif limit is not None:
            return min(new_updates_value, limit)
        else:
            return new_updates_value

    def append(self, item: dict) -> None:
        # the deque evicts from the left on its own when max_size is truthy
        self._deque.append(item)
        if self._clear_all_updates:
            self._clear_all_updates = False
            # the global poll consumes only the global scope: the symbol-scoped
            # seen sets, counts and pending flags belong to the symbol consumers
            self._all_new_updates = 0
            self._seen_updates_all.clear()
        # item.get('symbol') (not item['symbol']): prediction trades carry 'outcome' not 'symbol',
        # so a bare lookup raises KeyError in Python where JS just yields undefined
        symbol = item.get('symbol')
        if self._clear_updates_by_symbol.get(symbol):
            self._clear_updates_by_symbol[symbol] = False
            self._new_updates_by_symbol[symbol] = 0
        self._new_updates_by_symbol[symbol] = self._new_updates_by_symbol.get(symbol, 0) + 1
        self._all_new_updates = (self._all_new_updates or 0) + 1


class ArrayCacheByTimestamp(BaseCache):
    def __init__(self, max_size: int | None = None) -> None:
        super(ArrayCacheByTimestamp, self).__init__(max_size)
        self.hashmap = {}
        self._size_tracker = set()
        self._new_updates = 0
        self._clear_updates = False

    def clear(self) -> None:
        super(ArrayCacheByTimestamp, self).clear()
        self.hashmap.clear()
        self._size_tracker.clear()
        self._new_updates = 0
        self._clear_updates = False

    def getLimit(self, symbol: str | None, limit: int | None) -> int | None:
        self._clear_updates = True
        if limit is None:
            return self._new_updates
        return min(self._new_updates, limit)

    def append(self, item: list) -> None:
        if item[0] in self.hashmap:
            reference = self.hashmap[item[0]]
            # identity check, matching the `!==` in ts/src/base/ws/Cache.ts - a deep
            # value comparison would be O(k) on every update for no observable gain
            if reference is not item:
                # OHLCV rows are lists, so a merge that only walks the incoming
                # indices leaves the previous row's trailing values in place, e.g.
                # [100,1,2,3,4,5] followed by [100,9,9] used to yield [100,9,9,3,4,5].
                # Replace the whole contents in place - the row keeps its identity
                # and its position, and whatever the update does not cover is dropped
                reference[:] = item
        else:
            self.hashmap[item[0]] = item
            if len(self._deque) == self._deque.maxlen:
                delete_reference = self._deque.popleft()
                del self.hashmap[delete_reference[0]]
            self._deque.append(item)
        if self._clear_updates:
            self._clear_updates = False
            self._size_tracker.clear()
        self._size_tracker.add(item[0])
        self._new_updates = len(self._size_tracker)


class _KeyedArrayCache(ArrayCache):
    _key_field: str = 'symbol'
    _id_field: str = 'id'

    def __init__(self, max_size: int | None = None) -> None:
        super(_KeyedArrayCache, self).__init__(max_size)
        self._nested_new_updates_by_symbol = True
        # Strictly increasing sequence numbers aligned 1:1 with _deque for O(log n) bisect.
        self._index: collections.deque[int] = collections.deque([], max_size or None)
        # Per-key bundle: [id_to_seq, symbol_seen_ids, global_seen_ids, global_gen].
        self._key_meta: dict = {}
        self._all_gen: int = 0
        self._next_seq: int = 0

    def clear(self) -> None:
        super(_KeyedArrayCache, self).clear()
        self._index.clear()
        self._key_meta.clear()
        self._all_gen = 0
        self._next_seq = 0

    def getLimit(self, symbol: str | None, limit: int | None) -> int | None:
        if symbol is None:
            new_updates_value = self._all_new_updates
            self._clear_all_updates = True
        else:
            meta = self._key_meta.get(symbol)
            if meta is not None:
                new_updates_value = len(meta[1])
            else:
                new_updates_value = self._new_updates_by_symbol.get(symbol)
            self._clear_updates_by_symbol[symbol] = True

        if new_updates_value is None:
            return limit
        elif limit is not None:
            return min(new_updates_value, limit)
        else:
            return new_updates_value

    def _evict_oldest(self) -> None:
        delete_item = self._deque.popleft()
        self._index.popleft()
        delete_key = delete_item[self._key_field]
        delete_id = delete_item[self._id_field]
        delete_by_id = self.hashmap.get(delete_key)
        if delete_by_id is not None:
            delete_by_id.pop(delete_id, None)
            if not delete_by_id:
                # drop the outer bucket once its last id is evicted
                del self.hashmap[delete_key]
        dmeta = self._key_meta.get(delete_key)
        if dmeta is not None:
            dseqs = dmeta[0]
            dseqs.pop(delete_id, None)
            dseen = dmeta[1]
            dseen.discard(delete_id)
            dall = dmeta[2]
            if dmeta[3] == self._all_gen:
                if delete_id in dall:
                    dall.remove(delete_id)
                    self._all_new_updates -= 1
            else:
                dall.clear()
                dmeta[3] = self._all_gen
            if not dseqs and not dseen and not dall:
                self._new_updates_by_symbol[delete_key] = 0
                del self._key_meta[delete_key]

    def append(self, item: dict) -> None:
        key = item[self._key_field]
        item_id = item[self._id_field]
        hashmap = self.hashmap
        by_id = hashmap.get(key)
        deque = self._deque
        seqs = self._index
        key_meta = self._key_meta
        meta = key_meta.get(key)
        if by_id is not None and item_id in by_id:
            reference = by_id[item_id]
            if reference is not item:
                reference.update(item)
            old_seq = None if meta is None else meta[0].get(item_id)
            n = len(seqs)
            if old_seq is not None and n > 0:
                last_seq = seqs[-1]
                if old_seq != last_seq:
                    first_seq = seqs[0]
                    if old_seq == first_seq:
                        deque.popleft()
                        seqs.popleft()
                    elif first_seq < old_seq < last_seq:
                        # Sequence numbers rise by at least 1 per slot, bounding idx from both ends.
                        lo = n - 1 - (last_seq - old_seq)
                        if lo > 0:
                            idx = bisect_left(seqs, old_seq, lo)
                        else:
                            hi = old_seq - first_seq + 1
                            idx = bisect_left(seqs, old_seq, 0, hi) if hi < n else bisect_left(seqs, old_seq)
                        if idx < n and seqs[idx] == old_seq:
                            del deque[idx]
                            del seqs[idx]
                        elif len(deque) == deque.maxlen:
                            self._evict_oldest()
                            key_meta[key] = meta
                    elif len(deque) == deque.maxlen:
                        self._evict_oldest()
                        key_meta[key] = meta
                    seq = self._next_seq
                    self._next_seq = seq + 1
                    meta[0][item_id] = seq
                    deque.append(reference)
                    seqs.append(seq)
            else:
                seq = self._next_seq
                self._next_seq = seq + 1
                if meta is None:
                    meta = [{item_id: seq}, set(), set(), self._all_gen]
                    key_meta[key] = meta
                else:
                    meta[0][item_id] = seq
                if len(deque) == deque.maxlen:
                    self._evict_oldest()
                    key_meta[key] = meta
                deque.append(reference)
                seqs.append(seq)
        else:
            seq = self._next_seq
            if by_id is None:
                hashmap[key] = {item_id: item}
            else:
                by_id[item_id] = item
            if meta is None:
                meta = [{item_id: seq}, set(), set(), self._all_gen]
                key_meta[key] = meta
            else:
                meta[0][item_id] = seq
            self._next_seq = seq + 1
            if len(deque) == deque.maxlen:
                self._evict_oldest()
            deque.append(item)
            seqs.append(seq)
        if self._clear_all_updates:
            self._clear_all_updates = False
            # Global poll clears only the global scope; symbol scopes stay intact.
            self._all_new_updates = 0
            self._all_gen += 1
        id_set = meta[1]
        clear_by_sym = self._clear_updates_by_symbol
        if clear_by_sym and clear_by_sym.pop(key, False):
            id_set.clear()
        id_set.add(item_id)
        all_id_set = meta[2]
        if meta[3] != self._all_gen:
            all_id_set.clear()
            meta[3] = self._all_gen
        before_all_length = len(all_id_set)
        all_id_set.add(item_id)
        if len(all_id_set) != before_all_length:
            self._all_new_updates += 1


class ArrayCacheBySymbolById(_KeyedArrayCache):
    _key_field = 'symbol'
    _id_field = 'id'


class ArrayCacheByOutcomeById(ArrayCacheBySymbolById):
    _key_field = 'outcome'


class ArrayCacheBySymbolBySide(_KeyedArrayCache):
    _key_field = 'symbol'
    _id_field = 'side'

    def __init__(self, max_size: int | None = None) -> None:
        # Positions are unbounded, so any max_size argument is ignored.
        super(ArrayCacheBySymbolBySide, self).__init__()
