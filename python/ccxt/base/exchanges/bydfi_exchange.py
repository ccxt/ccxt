# -*- coding: utf-8 -*-

from ccxt.base.errors import NotSupported
from ccxt.base.exchange import Exchange

__all__ = [
    'BydfiExchange',
]


class BydfiExchange(Exchange):
    def decode_bydfi_spot(self, data):
        try:
            from google.protobuf.json_format import MessageToDict
        except ImportError:
            raise NotSupported(self.id + ' requires protobuf to decode messages, install it with `pip install "protobuf==5.29.5"`')
        from ccxt.protobuf.bydfi_pb2 import PushDataV3ApiWrapper
        return MessageToDict(PushDataV3ApiWrapper.FromString(data))

    def decode_bydfi_contract(self, data):
        try:
            from google.protobuf.json_format import MessageToDict
        except ImportError:
            raise NotSupported(self.id + ' requires protobuf to decode messages, install it with `pip install "protobuf==5.29.5"`')
        from ccxt.protobuf.bydfi_contract_pb2 import ContractWrapper
        return MessageToDict(ContractWrapper.FromString(data))
