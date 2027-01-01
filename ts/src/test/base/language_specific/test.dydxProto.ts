// NO_AUTO_TRANSPILE

import { strictEqual, throws } from 'assert';
import dydx from '../../../dydx.js';
import {
    DYDX_SIGN_MODE_DIRECT,
    DYDX_SIGN_MODE_UNSPECIFIED,
    encodeDydxAny,
    encodeDydxAuthInfo,
    encodeDydxSignDoc,
    encodeDydxTx,
    encodeDydxTxBody,
    encodeDydxTxRaw,
} from '../../../base/functions/dydxProto.js';

export default function testDydxProto (): void {
    const exchange = new dydx ();
    const toHex = (bytes: Uint8Array): string => exchange.binaryToBase16 (bytes);
    // Golden vectors captured from the previous @osmonauts/telescope + protobufjs codec.
    const pubKey = { 'key': 'BlC4tr6iSS41oT2ZhccrAXwjZU1+6C7Z4oBeJB+W2YJS' };
    const placeOrder = {
        'typeUrl': '/dydxprotocol.clob.MsgPlaceOrder',
        'value': {
            'order': {
                'orderId': {
                    'subaccountId': { 'owner': 'dydx1aba4sedmwq304u2ku9pwzjwq0lu5z2s4tslxrs', 'number': 0 },
                    'clientId': 444026569,
                    'orderFlags': 64,
                    'clobPairId': 9,
                },
                'side': 1,
                'quantums': exchange.toDydxLong ('1000000'),
                'subticks': exchange.toDydxLong ('9000000000'),
                'goodTilBlock': undefined,
                'goodTilBlockTime': 1761755114,
                'timeInForce': 0,
                'reduceOnly': false,
                'clientMetadata': 0,
                'conditionType': 0,
                'conditionalOrderTriggerSubticks': exchange.toDydxLong ('0'),
                'orderRouterAddress': 'dydx165sfn2k3vucvq7gklauy2r3agyjw4c3m60ascn',
            },
        },
    };
    strictEqual (toHex (encodeDydxAny (placeOrder).value), '0a780a380a2d0a2b6479647831616261347365646d777133303475326b753970777a6a7771306c75357a32733474736c78727315c94e771a18402009100118c0843d2080b4c4c32135ea3f0269722b6479647831363573666e326b33767563767137676b6c6175793272336167796a773463336d36306173636e');
    strictEqual (toHex (encodeDydxAny ({
        'typeUrl': '/dydxprotocol.clob.MsgPlaceOrder',
        'value': {
            'order': {
                'orderId': {
                    'subaccountId': { 'owner': 'dydx1owner', 'number': 128 },
                    'clientId': '4294967295',
                    'orderFlags': 32,
                    'clobPairId': '0',
                },
                'side': 2,
                'quantums': '18446744073709551615',
                'subticks': '9007199254740993',
                'goodTilBlock': 0,
                'goodTilBlockTime': 0,
                'timeInForce': 2,
                'reduceOnly': true,
                'clientMetadata': 7,
                'conditionType': 1,
                'conditionalOrderTriggerSubticks': 4294967296,
                'twapParameters': { 'duration': 3600, 'interval': 60, 'priceTolerance': 5000 },
                'builderCodeParameters': { 'builderAddress': 'dydx1builder', 'feePpm': 250 },
                'orderRouterAddress': '',
            },
        },
    }).value), '0a640a1a0a0f0a0a64796478316f776e657210800115ffffffff18202000100218ffffffffffffffffff01208180808080808010280035000000003802400148075001588080808010620808901c103c1888276a110a0c64796478316275696c64657210fa01');
    strictEqual (toHex (encodeDydxAny ({
        'typeUrl': '/dydxprotocol.clob.MsgCancelOrder',
        'value': {
            'orderId': {
                'subaccountId': { 'owner': 'dydx1owner', 'number': 2 },
                'clientId': '123456789',
                'orderFlags': 0,
                'clobPairId': '12',
            },
            'goodTilBlock': 49157734,
            'goodTilBlockTime': undefined,
        },
    }).value), '0a170a0e0a0a64796478316f776e657210021515cd5b07200c10e6acb817');
    strictEqual (toHex (encodeDydxAny ({
        'typeUrl': '/dydxprotocol.clob.MsgBatchCancel',
        'value': {
            'subaccountId': { 'owner': 'dydx1owner', 'number': 3 },
            'shortTermCancels': [
                { 'clobPairId': '5', 'clientIds': [ '101', 202, 4294967295 ] },
                { 'clobPairId': 0, 'clientIds': [] },
            ],
            'goodTilBlock': 50000000,
        },
    }).value), '0a0e0a0a64796478316f776e65721003120c0805120865ca01ffffffff0f120212001880e1eb17');
    strictEqual (toHex (encodeDydxAny ({
        'typeUrl': '/dydxprotocol.sending.MsgCreateTransfer',
        'value': {
            'transfer': {
                'sender': { 'owner': 'dydx1from', 'number': 0 },
                'recipient': { 'owner': 'dydx1to', 'number': 1 },
                'assetId': 0,
                'amount': 123456789,
            },
        },
    }).value), '0a1f0a0b0a09647964783166726f6d120b0a076479647831746f100120959aef3a');
    strictEqual (toHex (encodeDydxAny ({
        'typeUrl': '/dydxprotocol.sending.MsgDepositToSubaccount',
        'value': {
            'sender': 'dydx1main',
            'recipient': { 'owner': 'dydx1main', 'number': 4 },
            'assetId': 1,
            'quantums': '9999999999999',
        },
    }).value), '0a0964796478316d61696e120d0a0964796478316d61696e1004180120ffbfcaf384a302');
    const withdraw = {
        'typeUrl': '/dydxprotocol.sending.MsgWithdrawFromSubaccount',
        'value': {
            'sender': { 'owner': 'dydx1sub', 'number': 1 },
            'recipient': 'dydx1dest',
            'assetId': 2,
            'quantums': 5000000,
        },
    };
    strictEqual (toHex (encodeDydxAny (withdraw).value), '120c0a08647964783173756210010a09647964783164657374180220c096b102');
    strictEqual (toHex (encodeDydxAny ({ 'typeUrl': '/dydxprotocol.accountplus.TxExtension', 'value': { 'selectedAuthenticators': [] }}).value), '0a00');
    strictEqual (toHex (encodeDydxAny ({ 'typeUrl': '/dydxprotocol.accountplus.TxExtension', 'value': { 'selectedAuthenticators': [ 0, 1, '42', '18446744073709551615' ] }}).value), '0a0d00012affffffffffffffffff01');
    strictEqual (toHex (encodeDydxAny ({ 'typeUrl': '/cosmos.crypto.secp256k1.PubKey', 'value': pubKey }).value), '0a210650b8b6bea2492e35a13d9985c72b017c23654d7ee82ed9e2805e241f96d98252');
    // Full envelopes (Tx, TxBody, AuthInfo, SignDoc, TxRaw).
    strictEqual (toHex (encodeDydxTx ({
        'body': { 'messages': [ encodeDydxAny (withdraw) ], 'memo': 'withdraw 提现 memo' },
        'authInfo': {
            'fee': {},
            'signerInfos': [ {
                'publicKey': encodeDydxAny ({ 'typeUrl': '/cosmos.crypto.secp256k1.PubKey', 'value': pubKey }),
                'sequence': '42',
                'modeInfo': { 'single': { 'mode': DYDX_SIGN_MODE_UNSPECIFIED }},
            } ],
        },
        'signatures': [ new Uint8Array () ],
    })), '0a6b0a530a2f2f6479647870726f746f636f6c2e73656e64696e672e4d7367576974686472617746726f6d5375626163636f756e741220120c0a08647964783173756210010a09647964783164657374180220c096b1021214776974686472617720e68f90e78eb0206d656d6f12520a4e0a460a1f2f636f736d6f732e63727970746f2e736563703235366b312e5075624b657912230a210650b8b6bea2492e35a13d9985c72b017c23654d7ee82ed9e2805e241f96d9825212020a00182a12001a00');
    const txBody = encodeDydxTxBody ({
        'messages': [ encodeDydxAny (placeOrder) ],
        'memo': 'memo-1',
        'timeoutHeight': '12345',
        'extensionOptions': [ encodeDydxAny ({ 'typeUrl': '/dydxprotocol.accountplus.TxExtension', 'value': { 'selectedAuthenticators': [] }}) ],
        'nonCriticalExtensionOptions': [ encodeDydxAny ({ 'typeUrl': '/dydxprotocol.accountplus.TxExtension', 'value': { 'selectedAuthenticators': [ 0, 1, '42', '18446744073709551615' ] }}) ],
    });
    const authInfo = encodeDydxAuthInfo ({
        'fee': {
            'amount': [ { 'denom': 'uusdc', 'amount': '1500' }, { 'denom': 'adydx', 'amount': '25000000000000' } ],
            'gasLimit': 1000000,
            'payer': 'dydx1payer',
            'granter': 'dydx1granter',
        },
        'signerInfos': [
            {
                'publicKey': encodeDydxAny ({ 'typeUrl': '/cosmos.crypto.secp256k1.PubKey', 'value': pubKey }),
                'sequence': 1754737941062,
                'modeInfo': { 'single': { 'mode': DYDX_SIGN_MODE_DIRECT }},
            },
            {
                'publicKey': encodeDydxAny ({ 'typeUrl': '/cosmos.crypto.secp256k1.PubKey', 'value': pubKey }),
                'sequence': 0,
                'modeInfo': {
                    'multi': {
                        'bitarray': { 'extraBitsStored': 2, 'elems': new Uint8Array ([ 0xc0 ]) },
                        'modeInfos': [ { 'single': { 'mode': DYDX_SIGN_MODE_DIRECT }}, { 'single': { 'mode': -1 }} ],
                    },
                },
            },
        ],
        'tip': { 'amount': [ { 'denom': 'uusdc', 'amount': '1' } ], 'tipper': 'dydx1tipper' },
    });
    const signDocBytes = encodeDydxSignDoc ({ 'bodyBytes': txBody, 'authInfoBytes': authInfo, 'chainId': 'dydx-mainnet-1', 'accountNumber': '987654' });
    strictEqual (toHex (signDocBytes), '0a95020a9e010a202f6479647870726f746f636f6c2e636c6f622e4d7367506c6163654f72646572127a0a780a380a2d0a2b6479647831616261347365646d777133303475326b753970777a6a7771306c75357a32733474736c78727315c94e771a18402009100118c0843d2080b4c4c32135ea3f0269722b6479647831363573666e326b33767563767137676b6c6175793272336167796a773463336d36306173636e12066d656d6f2d3118b960fa3f2b0a252f6479647870726f746f636f6c2e6163636f756e74706c75732e5478457874656e73696f6e12020a00fa7f380a252f6479647870726f746f636f6c2e6163636f756e74706c75732e5478457874656e73696f6e120f0a0d00012affffffffffffffffff0112a4020a550a460a1f2f636f736d6f732e63727970746f2e736563703235366b312e5075624b657912230a210650b8b6bea2492e35a13d9985c72b017c23654d7ee82ed9e2805e241f96d9825212040a02080118c6b4a0f488330a680a460a1f2f636f736d6f732e63727970746f2e736563703235366b312e5075624b657912230a210650b8b6bea2492e35a13d9985c72b017c23654d7ee82ed9e2805e241f96d98252121e121c0a0508021201c012040a020801120d0a0b08ffffffffffffffffff0112460a0d0a0575757364631204313530300a170a056164796478120e323530303030303030303030303010c0843d1a0a64796478317061796572220c64796478316772616e7465721a190a0a0a057575736463120131120b64796478317469707065721a0e647964782d6d61696e6e65742d312086a43c');
    strictEqual (toHex (encodeDydxTxRaw ({ 'bodyBytes': txBody, 'authInfoBytes': authInfo, 'signatures': [ new Uint8Array (64).fill (0xab) ] })), '0a95020a9e010a202f6479647870726f746f636f6c2e636c6f622e4d7367506c6163654f72646572127a0a780a380a2d0a2b6479647831616261347365646d777133303475326b753970777a6a7771306c75357a32733474736c78727315c94e771a18402009100118c0843d2080b4c4c32135ea3f0269722b6479647831363573666e326b33767563767137676b6c6175793272336167796a773463336d36306173636e12066d656d6f2d3118b960fa3f2b0a252f6479647870726f746f636f6c2e6163636f756e74706c75732e5478457874656e73696f6e12020a00fa7f380a252f6479647870726f746f636f6c2e6163636f756e74706c75732e5478457874656e73696f6e120f0a0d00012affffffffffffffffff0112a4020a550a460a1f2f636f736d6f732e63727970746f2e736563703235366b312e5075624b657912230a210650b8b6bea2492e35a13d9985c72b017c23654d7ee82ed9e2805e241f96d9825212040a02080118c6b4a0f488330a680a460a1f2f636f736d6f732e63727970746f2e736563703235366b312e5075624b657912230a210650b8b6bea2492e35a13d9985c72b017c23654d7ee82ed9e2805e241f96d98252121e121c0a0508021201c012040a020801120d0a0b08ffffffffffffffffff0112460a0d0a0575757364631204313530300a170a056164796478120e323530303030303030303030303010c0843d1a0a64796478317061796572220c64796478316772616e7465721a190a0a0a057575736463120131120b64796478317469707065721a40abababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab');
    // End-to-end DydxExchange methods work synchronously right after construction (no loadDydxProtos call).
    exchange.milliseconds = () => 1754737941062;
    const account = { 'account_number': '987654', 'sequence': '42', 'pub_key': pubKey };
    strictEqual (
        exchange.encodeDydxTxForSimulation (placeOrder, 'sim-memo', account['sequence'], account['pub_key']),
        'CqsBCp4BCiAvZHlkeHByb3RvY29sLmNsb2IuTXNnUGxhY2VPcmRlchJ6CngKOAotCitkeWR4MWFiYTRzZWRtd3EzMDR1Mmt1OXB3emp3cTBsdTV6MnM0dHNseHJzFclOdxoYQCAJEAEYwIQ9IIC0xMMhNeo/AmlyK2R5ZHgxNjVzZm4yazN2dWN2cTdna2xhdXkycjNhZ3lqdzRjM202MGFzY24SCHNpbS1tZW1vElIKTgpGCh8vY29zbW9zLmNyeXB0by5zZWNwMjU2azEuUHViS2V5EiMKIQZQuLa+okkuNaE9mYXHKwF8I2VNfugu2eKAXiQfltmCUhICCgAYKhIAGgA='
    );
    const [ hashHex, signDoc ] = exchange.encodeDydxTxForSigning (placeOrder, 'sign-memo', 'dydx-mainnet-1', account, [ 1, '2' ], { 'amount': [ { 'denom': 'uusdc', 'amount': '1500' } ], 'gasLimit': 1000000 });
    strictEqual (hashHex, '34a2bbee10fcbe6d887f1447ae47e25e09a9dc235d9df5928f4f544591d1569e');
    strictEqual (
        exchange.encodeDydxTxRaw (signDoc, 'ab'.repeat (64)),
        '0x0adc010a9e010a202f6479647870726f746f636f6c2e636c6f622e4d7367506c6163654f72646572127a0a780a380a2d0a2b6479647831616261347365646d777133303475326b753970777a6a7771306c75357a32733474736c78727315c94e771a18402009100118c0843d2080b4c4c32135ea3f0269722b6479647831363573666e326b33767563767137676b6c6175793272336167796a773463336d36306173636e12097369676e2d6d656d6ffa7f2d0a252f6479647870726f746f636f6c2e6163636f756e74706c75732e5478457874656e73696f6e12040a020102126c0a550a460a1f2f636f736d6f732e63727970746f2e736563703235366b312e5075624b657912230a210650b8b6bea2492e35a13d9985c72b017c23654d7ee82ed9e2805e241f96d9825212040a02080118c6b4a0f4883312130a0d0a05757573646312043135303010c0843d1a40abababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab'
    );
    throws (() => encodeDydxAny ({ 'typeUrl': '/unknown.Msg', 'value': {} }), /Unsupport type url/);
    throws (() => exchange.encodeDydxTxForSimulation (placeOrder, '', '0', undefined as any), /Public key cannot be undefined/);
}
