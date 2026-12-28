# -*- coding: utf-8 -*-

from ccxt.async_support.base.exchange import Exchange
from ccxt.base.exchanges.mexc_exchange import MexcExchange as SyncMexcExchange

__all__ = [
    'MexcExchange',
]


class MexcExchange(Exchange, SyncMexcExchange):
    pass
