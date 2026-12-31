# -*- coding: utf-8 -*-

from ccxt.async_support.base.exchange import Exchange
from ccxt.base.exchanges.starknet_exchange import StarknetExchange as SyncStarknetExchange

__all__ = [
    'StarknetExchange',
]


class StarknetExchange(Exchange, SyncStarknetExchange):
    pass
