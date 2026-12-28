# -*- coding: utf-8 -*-

from ccxt.async_support.base.exchange import Exchange
from ccxt.base.exchanges.dydx_exchange import DydxExchange as SyncDydxExchange

__all__ = [
    'DydxExchange',
]


class DydxExchange(Exchange, SyncDydxExchange):
    async def load_dydx_protos(self):
        return
