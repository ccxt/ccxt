# -*- coding: utf-8 -*-

from ccxt.async_support.base.exchange import Exchange
from ccxt.base.exchanges.zklink_exchange import ZklinkExchange as SyncZklinkExchange

__all__ = [
    'ZklinkExchange',
]


class ZklinkExchange(Exchange, SyncZklinkExchange):
    async def get_zk_contract_signature_obj(self, seeds: str, params={}):
        return SyncZklinkExchange.get_zk_contract_signature_obj(self, seeds, params)

    async def get_zk_transfer_signature_obj(self, seeds: str, params={}):
        return SyncZklinkExchange.get_zk_transfer_signature_obj(self, seeds, params)
