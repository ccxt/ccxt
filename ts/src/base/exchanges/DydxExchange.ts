// ----------------------------------------------------------------------------

import { secp256k1 } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Exchange } from '../Exchange.js';
import {
    DYDX_SIGN_MODE_DIRECT,
    DYDX_SIGN_MODE_UNSPECIFIED,
    encodeDydxAny,
    encodeDydxAuthInfo,
    encodeDydxSignDoc,
    encodeDydxTx,
    encodeDydxTxBody,
    encodeDydxTxRaw,
    toDydxUint64,
} from '../functions/dydxProto.js';
import type { Dict, NullableDict, NullableList, Str } from '../types.js';

// ----------------------------------------------------------------------------

export class DydxExchange extends Exchange {
    async loadDydxProtos (): Promise<void> {
        // Built-in wire encoder is synchronous; retained for cross-port call parity.
    }

    toDydxLong (numStr: Str): string {
        return toDydxUint64 (numStr).toString ();
    }

    retrieveDydxCredentials (privateKey: Str): object {
        const privateKeyBytes = this.base16ToBinary (this.remove0xPrefix (privateKey));
        const publicKeyBytes = secp256k1.getPublicKey (privateKeyBytes, true);
        return {
            'privateKey': privateKeyBytes,
            'publicKey': publicKeyBytes,
        };
    }

    encodeDydxTxForSimulation (
        message: Dict,
        memo: Str,
        sequence: Str,
        publicKey: Dict
    ): string {
        if ((publicKey === undefined) || (publicKey === null)) {
            throw new Error ('Public key cannot be undefined');
        }
        const txBytes = encodeDydxTx ({
            'body': {
                'messages': [ encodeDydxAny (message) ],
                'memo': memo,
            },
            'authInfo': {
                'fee': {},
                'signerInfos': [
                    {
                        'publicKey': encodeDydxAny ({
                            'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                            'value': publicKey,
                        }),
                        'sequence': sequence,
                        'modeInfo': { 'single': { 'mode': DYDX_SIGN_MODE_UNSPECIFIED }},
                    },
                ],
            },
            'signatures': [ new Uint8Array () ],
        });
        return this.binaryToBase64 (txBytes);
    }

    encodeDydxTxForSigning (
        message: Dict,
        memo: Str,
        chainId: Str,
        account: Dict,
        authenticators: NullableList,
        fee: NullableDict = undefined
    ): [ string, Dict ] {
        if ((account['pub_key'] === undefined) || (account['pub_key'] === null)) {
            throw new Error ('Public key cannot be undefined');
        }
        const sequence = this.milliseconds ();
        const emptyAmount: Dict[] = [];
        const defaultFee: Dict = {
            'amount': emptyAmount,
            'gasLimit': 1000000,
        };
        const feeResolved = (fee === undefined) ? defaultFee : fee;
        const nonCriticalExtensionOptions = [
            encodeDydxAny ({
                'typeUrl': '/dydxprotocol.accountplus.TxExtension',
                'value': {
                    'selectedAuthenticators': authenticators ?? [],
                },
            }),
        ];
        const txBodyBytes = encodeDydxTxBody ({
            'messages': [ encodeDydxAny (message) ],
            'memo': memo,
            'extensionOptions': [],
            'nonCriticalExtensionOptions': nonCriticalExtensionOptions,
        });
        const authInfoBytes = encodeDydxAuthInfo ({
            'fee': feeResolved,
            'signerInfos': [
                {
                    'publicKey': encodeDydxAny ({
                        'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                        'value': account['pub_key'],
                    }),
                    'sequence': sequence,
                    'modeInfo': { 'single': { 'mode': DYDX_SIGN_MODE_DIRECT }},
                },
            ],
        });
        const signDoc: Dict = {
            'accountNumber': toDydxUint64 (account['account_number']).toString (),
            'authInfoBytes': authInfoBytes,
            'bodyBytes': txBodyBytes,
            'chainId': chainId ?? '',
        };
        const signingHash = this.hash (encodeDydxSignDoc (signDoc), sha256, 'hex');
        return [ signingHash, signDoc ];
    }

    encodeDydxTxRaw (signDoc: Dict, signature: string): string {
        return '0x' + this.binaryToBase16 (encodeDydxTxRaw ({
            'bodyBytes': signDoc['bodyBytes'],
            'authInfoBytes': signDoc['authInfoBytes'],
            'signatures': [ this.base16ToBinary (signature) ],
        }));
    }
}
