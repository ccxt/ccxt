# -*- coding: utf-8 -*-

from ccxt.base.errors import NotSupported
from ccxt.base.exchange import Exchange

__all__ = [
    'DydxExchange',
]


class DydxExchange(Exchange):
    def retrieve_dydx_credentials(self, privateKey):
        try:
            import coincurve
        except ImportError:
            raise NotSupported(self.id + ' retrieve_dydx_credentials() requires the coincurve library, please install it with `pip install coincurve`')
        clean_private_key = Exchange.remove0x_prefix(privateKey)
        private_key_bytes = bytes.fromhex(clean_private_key)
        private_key_obj = coincurve.PrivateKey(private_key_bytes)
        public_key_bytes = private_key_obj.public_key.format(compressed=True)
        return {
            'privateKey': private_key_bytes,
            'publicKey': public_key_bytes,
        }

    def load_dydx_protos(self):
        return

    def to_dydx_long(self, num):
        return num

    def encode_dydx_tx_for_simulation(self, message, memo, sequence, publicKey):
        try:
            from ccxt.static_dependencies.dydx_v4_client.cosmos.tx.signing.v1beta1.signing_pb2 import SignMode
            from ccxt.static_dependencies.dydx_v4_client.cosmos.tx.v1beta1.tx_pb2 import (
                AuthInfo,
                ModeInfo,
                SignerInfo,
                Tx,
                TxBody,
            )
            from ccxt.static_dependencies.dydx_v4_client.registry import (
                encode_as_any,
            )
        except ImportError:
            raise NotSupported(self.id + ' requires protobuf and pycryptodome to encode messages, please install it with `pip install "protobuf==5.29.5"` and `pycryptodome==3.18.0`')
        messages = [
            encode_as_any(
                message,
            )
        ]
        body = TxBody(
            messages=messages,
            memo=memo,
        )
        auth_info = AuthInfo(
            signer_infos=[
                SignerInfo(
                    public_key=encode_as_any({
                        'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                        'value': publicKey,
                    }),
                    sequence=self.parse_to_int(sequence),
                    mode_info=ModeInfo(single=ModeInfo.Single(mode=SignMode.SIGN_MODE_UNSPECIFIED))
                )
            ],
            fee={},
        )
        tx = Tx(body=body, auth_info=auth_info, signatures=[b''])
        return self.binary_to_base64(tx.SerializeToString())

    def encode_dydx_tx_for_signing(self, message, memo, chainId, account, authenticators, fee=None):
        try:
            from ccxt.static_dependencies.dydx_v4_client.cosmos.tx.signing.v1beta1.signing_pb2 import SignMode
            from ccxt.static_dependencies.dydx_v4_client.cosmos.tx.v1beta1.tx_pb2 import (
                AuthInfo,
                Fee,
                ModeInfo,
                SignDoc,
                SignerInfo,
                TxBody,
            )
            from ccxt.static_dependencies.dydx_v4_client.registry import (
                encode_as_any,
            )
        except ImportError:
            raise NotSupported(self.id + ' requires protobuf to encode messages, please install it with `pip install "protobuf==5.29.5"`')
        if fee is None:
            fee = {
                'amount': [],
                'gasLimit': 1000000,
            }
        non_critical_extension_options = []
        if authenticators is not None:
            non_critical_extension_options.append(encode_as_any({
                'typeUrl': '/dydxprotocol.accountplus.TxExtension',
                'value': {
                    'selected_authenticators': authenticators
                }
            }))
        messages = [
            encode_as_any(
                message
            )
        ]
        sequence = self.milliseconds()
        body = TxBody(
            messages=messages,
            memo=memo,
            non_critical_extension_options=non_critical_extension_options,
        )
        auth_info = AuthInfo(
            signer_infos=[
                SignerInfo(
                    public_key=encode_as_any({
                        'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                        'value': account['pub_key'],
                    }),
                    sequence=self.parse_to_int(sequence),
                    mode_info=ModeInfo(single=ModeInfo.Single(mode=SignMode.SIGN_MODE_DIRECT))
                )
            ],
            fee=Fee(amount=fee['amount'], gas_limit=fee['gasLimit']),
        )
        signDoc = SignDoc(
            account_number=self.parse_to_int(account['account_number']),
            auth_info_bytes=auth_info.SerializeToString(),
            body_bytes=body.SerializeToString(),
            chain_id=chainId,
        )
        signingHash = self.hash(signDoc.SerializeToString(), 'sha256', 'hex')
        return [signingHash, signDoc]

    def encode_dydx_tx_raw(self, signDoc, signature):
        try:
            from ccxt.static_dependencies.dydx_v4_client.cosmos.tx.v1beta1.tx_pb2 import (
                TxRaw,
            )
        except ImportError:
            raise NotSupported(self.id + ' requires protobuf to encode messages, please install it with `pip install "protobuf==5.29.5"`')
        tx = TxRaw(
            auth_info_bytes=signDoc.auth_info_bytes,
            body_bytes=signDoc.body_bytes,
            signatures=[self.base16_to_binary(signature)],
        )
        return '0x' + self.binary_to_base16(tx.SerializeToString())
