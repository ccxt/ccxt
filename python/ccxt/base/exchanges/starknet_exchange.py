# -*- coding: utf-8 -*-

from ccxt.base.errors import NotSupported
from ccxt.base.exchange import Exchange

__all__ = [
    'StarknetExchange',
]


class StarknetExchange(Exchange):
    @staticmethod
    def retrieve_stark_account(signature, accountClassHash, accountProxyClassHash):
        from ccxt.static_dependencies.starknet.ccxt_utils import get_private_key_from_eth_signature
        from ccxt.static_dependencies.starknet.hash.utils import private_to_stark_key
        privateKey = get_private_key_from_eth_signature(signature)
        publicKey = private_to_stark_key(privateKey)
        calldata = [
            int(accountClassHash, 16),
            StarknetExchange.extended_starknet_get_selector_from_name("initialize"),
            2,
            publicKey,
            0,
        ]

        from ccxt.static_dependencies.starknet.hash.address import compute_address
        address = compute_address(
            class_hash=int(accountProxyClassHash, 16),
            constructor_calldata=calldata,
            salt=publicKey,
        )
        return {
            'privateKey': privateKey,
            'publicKey': hex(publicKey),
            'address': hex(address),
        }

    @staticmethod
    def starknet_encode_structured_data(domain, messageTypes, messageData, address):
        from ccxt.static_dependencies.starknet.utils.typed_data import TypedData as TypedDataDataclass
        types = list(messageTypes.keys())
        if len(types) > 1:
            raise NotSupported('starknetEncodeStructuredData only support single type')

        request = {
            'domain': domain,
            'primaryType': types[0],
            'types': Exchange.extend({
                'StarkNetDomain': [
                    {'name': "name", 'type': "felt"},
                    {'name': "chainId", 'type': "felt"},
                    {'name': "version", 'type': "felt"},
                ],
            }, messageTypes),
            'message': messageData,
        }
        typedDataClass = TypedDataDataclass.from_dict(request)
        msgHash = typedDataClass.message_hash(int(address, 16))
        return msgHash

    @staticmethod
    def starknet_sign(msg_hash, pri):
        # // TODO: unify to ecdsa
        from ccxt.static_dependencies.starknet.hash.utils import message_signature
        if isinstance(pri, str):
            pri = int(pri, 16)
        r, s = message_signature(msg_hash, pri)
        return Exchange.json([hex(r), hex(s)])

    @staticmethod
    def extended_starknet_sign(msg_hash, pri):
        from ccxt.static_dependencies.starknet.hash.utils import message_signature
        if isinstance(msg_hash, str):
            msg_hash = int(msg_hash, 0)
        if isinstance(pri, str):
            pri = int(pri, 16)
        r, s = message_signature(msg_hash, pri)
        return Exchange.json([hex(r), hex(s)])

    @staticmethod
    def extended_starknet_get_selector_from_name(name):
        from ccxt.static_dependencies.starknet.hash.selector import get_selector_from_name
        return get_selector_from_name(name)

    @staticmethod
    def extended_starknet_compute_poseidon_hash_on_elements(data):
        values = [int(x, 0) if isinstance(x, str) else int(x) for x in data]
        from ccxt.static_dependencies.starknet.hash.poseidon import poseidon_hash_many
        return hex(poseidon_hash_many(values))
