# -*- coding: utf-8 -*-

from ccxt.async_support.base.ws import order_book_side
from ccxt import Exchange
import sys


class OrderBook(dict):
    def __init__(self, snapshot={}, depth=None):
        self.cache = []
        depth = depth or sys.maxsize
        defaults = {
            'bids': [],
            'asks': [],
            'timestamp': None,
            'datetime': None,
            'nonce': None,
            'symbol': None,
        }
        # do not mutate snapshot
        defaults.update(snapshot)
        if not isinstance(defaults['asks'], order_book_side.OrderBookSide):
            defaults['asks'] = order_book_side.Asks(defaults['asks'], depth)
        if not isinstance(defaults['bids'], order_book_side.OrderBookSide):
            defaults['bids'] = order_book_side.Bids(defaults['bids'], depth)
        defaults['datetime'] = Exchange.iso8601(defaults.get('timestamp'))
        # merge to self
        super(OrderBook, self).__init__(defaults)

    def limit(self):
        self['asks'].limit()
        self['bids'].limit()
        return self

    def reset(self, snapshot={}):
        asks = self['asks']
        asks._index.clear()
        asks.clear()
        asks._store_arrays(snapshot.get('asks', []))
        bids = self['bids']
        bids._index.clear()
        bids.clear()
        bids._store_arrays(snapshot.get('bids', []))
        self['nonce'] = snapshot.get('nonce')
        timestamp = snapshot.get('timestamp')
        self['timestamp'] = timestamp
        self['datetime'] = Exchange.iso8601(timestamp) if timestamp is not None else None
        self['symbol'] = snapshot.get('symbol')
        # prediction-market identity — only attach when present, so crypto books are unchanged
        if 'outcome' in snapshot:
            self['outcome'] = snapshot.get('outcome')
            self['outcomeId'] = snapshot.get('outcomeId')
            self['market'] = snapshot.get('market')
            # prediction books are keyed by `outcome`; drop the unused `symbol` to match the REST shape
            self.pop('symbol', None)

    def copy(self):
        snapshot = {}
        if 'outcome' in self:
            snapshot['outcome'] = self.get('outcome')
            snapshot['outcomeId'] = self.get('outcomeId')
            snapshot['market'] = self.get('market')
        else:
            snapshot['symbol'] = self.get('symbol')
        copy = self.__class__(snapshot, self['asks']._depth)
        copy['asks'] = self['asks'].copy()
        copy['bids'] = self['bids'].copy()
        copy['nonce'] = self.get('nonce')
        copy['timestamp'] = self.get('timestamp')
        copy['datetime'] = self.get('datetime')
        return copy

    def update(self, snapshot):
        nonce = snapshot.get('nonce')
        if nonce is not None and self['nonce'] is not None and nonce < self['nonce']:
            return self
        self.reset(snapshot)

# -----------------------------------------------------------------------------
# overwrites absolute volumes at price levels
# or deletes price levels based on order counts (3rd value in a bidask delta)


class CountedOrderBook(OrderBook):
    def __init__(self, snapshot={}, depth=None):
        copy = Exchange.extend(snapshot, {
            'asks': order_book_side.CountedAsks(snapshot.get('asks', []), depth),
            'bids': order_book_side.CountedBids(snapshot.get('bids', []), depth),
        })
        super(CountedOrderBook, self).__init__(copy, depth)

# -----------------------------------------------------------------------------
# indexed by order ids (3rd value in a bidask delta)


class IndexedOrderBook(OrderBook):
    def __init__(self, snapshot={}, depth=None):
        copy = Exchange.extend(snapshot, {
            'asks': order_book_side.IndexedAsks(snapshot.get('asks', []), depth),
            'bids': order_book_side.IndexedBids(snapshot.get('bids', []), depth),
        })
        super(IndexedOrderBook, self).__init__(copy, depth)
