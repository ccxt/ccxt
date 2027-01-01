'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var secp256k1_js = require('@noble/curves/secp256k1.js');
var sha2_js = require('@noble/hashes/sha2.js');
var Exchange = require('../Exchange.js');
var dydxProto = require('../functions/dydxProto.js');

// ----------------------------------------------------------------------------
// ----------------------------------------------------------------------------
class DydxExchange extends Exchange["default"] {
    async loadDydxProtos() {
        // Built-in wire encoder is synchronous; retained for cross-port call parity.
    }
    toDydxLong(numStr) {
        return dydxProto.toDydxUint64(numStr).toString();
    }
    retrieveDydxCredentials(privateKey) {
        const privateKeyBytes = this.base16ToBinary(this.remove0xPrefix(privateKey));
        const publicKeyBytes = secp256k1_js.secp256k1.getPublicKey(privateKeyBytes, true);
        return {
            'privateKey': privateKeyBytes,
            'publicKey': publicKeyBytes,
        };
    }
    encodeDydxTxForSimulation(message, memo, sequence, publicKey) {
        if ((publicKey === undefined) || (publicKey === null)) {
            throw new Error('Public key cannot be undefined');
        }
        const txBytes = dydxProto.encodeDydxTx({
            'body': {
                'messages': [dydxProto.encodeDydxAny(message)],
                'memo': memo,
            },
            'authInfo': {
                'fee': {},
                'signerInfos': [
                    {
                        'publicKey': dydxProto.encodeDydxAny({
                            'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                            'value': publicKey,
                        }),
                        'sequence': sequence,
                        'modeInfo': { 'single': { 'mode': dydxProto.DYDX_SIGN_MODE_UNSPECIFIED } },
                    },
                ],
            },
            'signatures': [new Uint8Array()],
        });
        return this.binaryToBase64(txBytes);
    }
    encodeDydxTxForSigning(message, memo, chainId, account, authenticators, fee = undefined) {
        if ((account['pub_key'] === undefined) || (account['pub_key'] === null)) {
            throw new Error('Public key cannot be undefined');
        }
        const sequence = this.milliseconds();
        const emptyAmount = [];
        const defaultFee = {
            'amount': emptyAmount,
            'gasLimit': 1000000,
        };
        const feeResolved = (fee === undefined) ? defaultFee : fee;
        const nonCriticalExtensionOptions = [
            dydxProto.encodeDydxAny({
                'typeUrl': '/dydxprotocol.accountplus.TxExtension',
                'value': {
                    'selectedAuthenticators': authenticators ?? [],
                },
            }),
        ];
        const txBodyBytes = dydxProto.encodeDydxTxBody({
            'messages': [dydxProto.encodeDydxAny(message)],
            'memo': memo,
            'extensionOptions': [],
            'nonCriticalExtensionOptions': nonCriticalExtensionOptions,
        });
        const authInfoBytes = dydxProto.encodeDydxAuthInfo({
            'fee': feeResolved,
            'signerInfos': [
                {
                    'publicKey': dydxProto.encodeDydxAny({
                        'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                        'value': account['pub_key'],
                    }),
                    'sequence': sequence,
                    'modeInfo': { 'single': { 'mode': dydxProto.DYDX_SIGN_MODE_DIRECT } },
                },
            ],
        });
        const signDoc = {
            'accountNumber': dydxProto.toDydxUint64(account['account_number']).toString(),
            'authInfoBytes': authInfoBytes,
            'bodyBytes': txBodyBytes,
            'chainId': chainId ?? '',
        };
        const signingHash = this.hash(dydxProto.encodeDydxSignDoc(signDoc), sha2_js.sha256, 'hex');
        return [signingHash, signDoc];
    }
    encodeDydxTxRaw(signDoc, signature) {
        return '0x' + this.binaryToBase16(dydxProto.encodeDydxTxRaw({
            'bodyBytes': signDoc['bodyBytes'],
            'authInfoBytes': signDoc['authInfoBytes'],
            'signatures': [this.base16ToBinary(signature)],
        }));
    }
}

exports.DydxExchange = DydxExchange;
