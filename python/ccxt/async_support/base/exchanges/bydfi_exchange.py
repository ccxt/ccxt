# -*- coding: utf-8 -*-

from ccxt.async_support.base.exchange import Exchange
from ccxt.base.exchanges.bydfi_exchange import BydfiExchange as SyncBydfiExchange

__all__ = [
    'BydfiExchange',
]


class BydfiExchange(Exchange, SyncBydfiExchange):
    pass
