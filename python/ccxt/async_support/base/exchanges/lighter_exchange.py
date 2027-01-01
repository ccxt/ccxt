# -*- coding: utf-8 -*-

from ccxt.async_support.base.exchange import Exchange
from ccxt.base.exchanges.lighter_exchange import LighterExchange as SyncLighterExchange

__all__ = [
    'LighterExchange',
]


class LighterExchange(Exchange, SyncLighterExchange):
    async def load_lighter_library(self, path, chainId, privateKey, apiKeyIndex, accountIndex, createClient):
        return self.load_lighter_library_helper(path, chainId, privateKey, apiKeyIndex, accountIndex, createClient)
