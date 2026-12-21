'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var secp256k1_js = require('@noble/curves/secp256k1.js');
var sha2_js = require('@noble/hashes/sha2.js');
var Exchange = require('./Exchange.js');
var errors = require('./errors.js');
require('../static_dependencies/dydx-v4-client/helpers.js');
var index = require('../static_dependencies/dydx-v4-client/long/index.cjs.js');

// ----------------------------------------------------------------------------
let encodeAsAny = undefined;
let AuthInfo = undefined;
let Tx = undefined;
let TxBody = undefined;
let TxRaw = undefined;
let SignDoc = undefined;
let SignMode = undefined;
class DydxExchange extends Exchange["default"] {
    async loadDydxProtos() {
        const [registry, transaction, signing] = await Promise.all([
            Promise.resolve().then(function () { return require('../static_dependencies/dydx-v4-client/registry.js'); }),
            Promise.resolve().then(function () { return require('../static_dependencies/dydx-v4-client/cosmos/tx/v1beta1/tx.js'); }),
            Promise.resolve().then(function () { return require('../static_dependencies/dydx-v4-client/cosmos/tx/signing/v1beta1/signing.js'); }),
        ]);
        encodeAsAny = registry.encodeAsAny;
        AuthInfo = transaction.AuthInfo;
        Tx = transaction.Tx;
        TxBody = transaction.TxBody;
        TxRaw = transaction.TxRaw;
        SignDoc = transaction.SignDoc;
        SignMode = signing.SignMode;
    }
    toDydxLong(numStr) {
        return index["default"].fromString(numStr);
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
        const encodeFn = encodeAsAny;
        if (encodeFn === undefined) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        if ((Tx === undefined) || (TxBody === undefined) || (AuthInfo === undefined) || (SignMode === undefined)) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        if ((publicKey === undefined) || (publicKey === null)) {
            throw new Error('Public key cannot be undefined');
        }
        const messages = [message];
        const encodedMessages = messages.map((msg) => encodeFn(msg));
        const tx = Tx.fromPartial({
            'body': TxBody.fromPartial({
                'messages': encodedMessages,
                'memo': memo,
            }),
            'authInfo': AuthInfo.fromPartial({
                'fee': {},
                'signerInfos': [
                    {
                        'publicKey': encodeFn({
                            'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                            'value': publicKey,
                        }),
                        'sequence': sequence,
                        'modeInfo': { 'single': { 'mode': SignMode.SIGN_MODE_UNSPECIFIED } },
                    },
                ],
            }),
            'signatures': [new Uint8Array()],
        });
        return this.binaryToBase64(Tx.encode(tx).finish());
    }
    encodeDydxTxForSigning(message, memo, chainId, account, authenticators, fee = undefined) {
        const encodeFn = encodeAsAny;
        if (encodeFn === undefined) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        if ((TxBody === undefined) || (AuthInfo === undefined) || (SignMode === undefined) || (SignDoc === undefined)) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        if ((account['pub_key'] === undefined) || (account['pub_key'] === null)) {
            throw new Error('Public key cannot be undefined');
        }
        const messages = [message];
        const sequence = this.milliseconds();
        const emptyAmount = [];
        const defaultFee = {
            'amount': emptyAmount,
            'gasLimit': 1000000,
        };
        const feeResolved = (fee === undefined) ? defaultFee : fee;
        const encodedMessages = messages.map((msg) => encodeFn(msg));
        const nonCriticalExtensionOptions = [
            encodeFn({
                'typeUrl': '/dydxprotocol.accountplus.TxExtension',
                'value': {
                    'selectedAuthenticators': authenticators ?? [],
                },
            }),
        ];
        const txBodyBytes = TxBody.encode(TxBody.fromPartial({
            'messages': encodedMessages,
            'memo': memo,
            'extensionOptions': [],
            'nonCriticalExtensionOptions': nonCriticalExtensionOptions,
        })).finish();
        const authInfoBytes = AuthInfo.encode(AuthInfo.fromPartial({
            'fee': feeResolved,
            'signerInfos': [
                {
                    'publicKey': encodeFn({
                        'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                        'value': account['pub_key'],
                    }),
                    'sequence': sequence,
                    'modeInfo': { 'single': { 'mode': SignMode.SIGN_MODE_DIRECT } },
                },
            ],
        })).finish();
        const signDoc = SignDoc.fromPartial({
            'accountNumber': account['account_number'],
            'authInfoBytes': authInfoBytes,
            'bodyBytes': txBodyBytes,
            'chainId': chainId,
        });
        const signingHash = this.hash(SignDoc.encode(signDoc).finish(), sha2_js.sha256, 'hex');
        return [signingHash, signDoc];
    }
    encodeDydxTxRaw(signDoc, signature) {
        if (encodeAsAny === undefined) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        if (TxRaw === undefined) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        return '0x' + this.binaryToBase16(TxRaw.encode(TxRaw.fromPartial({
            'bodyBytes': signDoc['bodyBytes'],
            'authInfoBytes': signDoc['authInfoBytes'],
            'signatures': [this.base16ToBinary(signature)],
        })).finish());
    }
}

exports.DydxExchange = DydxExchange;
