// ----------------------------------------------------------------------------

import { Exchange } from '../Exchange.js';
import { NotSupported } from '../errors.js';
import * as functions from '../functions.js';
import { dynamicImport } from '../functions/dynamicImport.js';
import type { Dict, Int, List, NullableDict, Str } from '../types.js';

const { isNode, readFile, filePathToFileUrlForWindows } = functions;

// ----------------------------------------------------------------------------

export class LighterExchange extends Exchange {
    async loadLighterLibrary (libraryPath: Str, chainId: Int, privateKey: Str, apiKeyIndex: Int, accountIndex: Int, createClient: boolean = false): Promise<unknown> {
        // wasmExecPathExample: '/opt/homebrew/opt/go/libexec/lib/wasm/wasm_exec.js';
        // libraryPath eg: '/Users/cjg/Git/lighter-go/lighter.wasm';
        if (libraryPath === undefined || libraryPath === '') {
            throw new Error ('loadLighterLibrary() requires "libraryPath" that should point to "lighter-signer.wasm". The binaries this version of ccxt is built against are in the ccxt repository under "ts/src/test/static/binaries", they can also be built from source using the official Lighter SDK or downloaded here https://github.com/ccxt/lighter-wasm. Please provide the path to it, the binary has to match your ccxt version.\nExample: exchanges.options["libraryPath"] = "/user/cjg/Git/lighter-wasm/lighter-signer.wasm"');
        }
        if (!isNode) {
            throw new NotSupported (this.id + ' loadLighterLibrary() is only supported in node environment.');
        }
        await functions.initFileSystem ();
        const wasmExecPath = this.safeString (this.options, 'wasmExecPath');
        if (wasmExecPath === undefined || wasmExecPath === '') {
            throw new Error ('loadLighterLibrary() requires "wasmExecPath" that should point to `wasm_exec.js`. You can check the location of the file locally if you have GO installed or download it here https://github.com/ccxt/lighter-wasm.\nExample: exchanges.options["wasmExecPath"] = "/opt/homebrew/opt/go/libexec/lib/wasm/wasm_exec.js"');
        }
        await dynamicImport (filePathToFileUrlForWindows (wasmExecPath));
        const go = new globalThis.Go ();
        // read wasm from disks
        const bytes = new Uint8Array (readFile (libraryPath, null) as Buffer); // it should point to lighter.wasm
        const { instance } = await WebAssembly.instantiate (bytes, go.importObject);
        go.run (instance);
        if (createClient) {
            this.lighterCreateClient (undefined, chainId, privateKey, apiKeyIndex, accountIndex);
        }
        return {}; // empty object we will read it from globalThis
    }

    lighterCreateClient (signer: unknown, chainId: Int, privateKey: Str, apiKeyIndex: Int, accountIndex: Int): unknown {
        const url = this.implodeHostname (this.urls['api']['public']);
        const res = globalThis.CreateClient (url, privateKey, chainId, apiKeyIndex, accountIndex);
        this.checkLighterSignedError ('lighterCreateClient', res, { 'api_key_index': apiKeyIndex, 'account_index': accountIndex });
        return signer;
    }

    lighterSignCreateGroupedOrders (signer: unknown, request: Dict): List {
        const orders: Dict[] = this.safeList (request, 'orders', []);
        const ordersArr: Dict[] = [];
        for (let i = 0; i < orders.length; i++) {
            const order: Dict = orders[i];
            ordersArr.push ({
                'MarketIndex': parseInt (order['market_index']),
                'ClientOrderIndex': order['client_order_index'],
                'BaseAmount': order['base_amount'],
                'Price': order['avg_execution_price'],
                'IsAsk': order['is_ask'],
                'Type': order['order_type'],
                'TimeInForce': order['time_in_force'],
                'ReduceOnly': order['reduce_only'],
                'TriggerPrice': order['trigger_price'],
                'OrderExpiry': order['order_expiry'],
            });
        }
        const res = globalThis.SignCreateGroupedOrders (
            request['grouping_type'],
            ordersArr,
            this.safeInteger (request, 'integrator_account_index', 0),
            this.safeInteger (request, 'integrator_taker_fee', 0),
            this.safeInteger (request, 'integrator_maker_fee', 0),
            this.safeInteger (request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
            this.safeInteger (request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        );
        this.checkLighterSignedError ('lighterSignCreateGroupedOrders', res, request);
        return [ res.txType, res.txInfo ];
    }

    lighterSignCreateOrder (signer: unknown, request: Dict): List {
        const res = (globalThis.SignCreateOrder (
            parseInt (request['market_index']),
            request['client_order_index'],
            request['base_amount'],
            request['avg_execution_price'],
            request['is_ask'],
            request['order_type'],
            request['time_in_force'],
            request['reduce_only'],
            request['trigger_price'],
            request['order_expiry'],
            this.safeInteger (request, 'integrator_account_index', 0),
            this.safeInteger (request, 'integrator_taker_fee', 0),
            this.safeInteger (request, 'integrator_maker_fee', 0),
            this.safeInteger (request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
            this.safeInteger (request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        ));
        this.checkLighterSignedError ('lighterSignCreateOrder', res, request);
        return [ res.txType, res.txInfo ];
    }

    checkLighterSignedError (method: string, result: Dict, request: NullableDict = undefined): void {
        if ('error' in result) {
            this.raiseLighterSignerError (method, result['error'], request);
        }
    }

    raiseLighterSignerError (method: string, error: unknown, request: NullableDict = undefined): never {
        const errorText = String (error);
        let message = method + '() failed with error: ' + errorText;
        // The signer keeps one client per (apiKeyIndex, accountIndex) pair.
        // Different indices in the error indicate a signer ABI mismatch.
        if (errorText.indexOf ('client is not created for') >= 0) {
            let passed = '';
            if (request !== undefined) {
                passed = ' ccxt signed this request with apiKeyIndex: ' + this.safeString (request, 'api_key_index', '') + ' accountIndex: ' + this.safeString (request, 'account_index', '') + '.';
            }
            message += '.' + passed + ' If those indices are not the ones reported above then the signer binary set in options["libraryPath"] is not the one this version of ccxt binds against. The signer has to match this version of ccxt: use the binaries ccxt is tested against, in the ccxt repository under "ts/src/test/static/binaries", or upgrade ccxt if your binary is newer than it.';
        }
        throw new Error (message);
    }

    lighterSignCancelOrder (signer: unknown, request: Dict): List {
        const res = (globalThis.SignCancelOrder (
            request['market_index'],
            request['order_index'],
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        ));
        this.checkLighterSignedError ('lighterSignCancelOrder', res, request);
        return [ res.txType, res.txInfo ];
    }

    lighterSignWithdraw (signer: unknown, request: Dict): List {
        const res = (globalThis.SignWithdraw (
            request['asset_index'],
            request['route_type'],
            request['amount'],
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        ));
        this.checkLighterSignedError ('lighterSignWithdraw', res, request);
        return [ res.txType, res.txInfo ];
    }

    lighterSignCreateSubAccount (signer: unknown, request: Dict): List {
        const res = (globalThis.SignCreateSubAccount (
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        ));
        this.checkLighterSignedError ('lighterSignCreateSubAccount', res, request);
        return [ res.txType, res.txInfo ];
    }

    lighterSignCancelAllOrders (signer: unknown, request: Dict): List {
        const res = (globalThis.SignCancelAllOrders (
            request['time_in_force'],
            request['time'],
            this.safeInteger (request, 'cancel_all_market_index', 255), // NilMarketIndex, every market
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        ));
        this.checkLighterSignedError ('lighterSignCancelAllOrders', res, request);
        return [ res.txType, res.txInfo ];
    }

    lighterSignModifyOrder (signer: unknown, request: Dict): List {
        const res = (globalThis.SignModifyOrder (
            request['market_index'],
            request['index'],
            request['base_amount'],
            request['price'],
            request['trigger_price'],
            this.safeInteger (request, 'integrator_account_index', 0),
            this.safeInteger (request, 'integrator_taker_fee', 0),
            this.safeInteger (request, 'integrator_maker_fee', 0),
            this.safeInteger (request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
            this.safeInteger (request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
            1, // skip nonce
            request['nonce'],
            this.safeInteger (request, 'order_version', 0), // NilOrderVersion
            request['api_key_index'],
            request['account_index']
        ));
        this.checkLighterSignedError ('lighterSignModifyOrder', res, request);
        return [ res.txType, res.txInfo ];
    }

    lighterSignTransfer (signer: unknown, request: Dict): List {
        const res = globalThis.SignTransfer (
            request['to_account_index'],
            request['asset_index'],
            request['from_route_type'],
            request['to_route_type'],
            request['amount'],
            request['usdc_fee'],
            request['memo'],
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        );
        this.checkLighterSignedError ('lighterSignTransfer', res, request);
        return [ res.txType, res.txInfo ];
    }

    lighterSignUpdateLeverage (signer: unknown, request: Dict): List {
        const res = (globalThis.SignUpdateLeverage (
            request['market_index'],
            request['initial_margin_fraction'],
            request['margin_mode'],
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        ));
        this.checkLighterSignedError ('lighterSignUpdateLeverage', res, request);
        return [ res.txType, res.txInfo ];
    }

    lighterCreateAuthToken (signer: unknown, request: Dict): string {
        const res = globalThis.CreateAuthToken (
            request['deadline'],
            request['api_key_index'],
            request['account_index']
        );
        this.checkLighterSignedError ('lighterCreateAuthToken', res, request);
        return res.authToken;
    }

    lighterSignUpdateMargin (signer: unknown, request: Dict): List {
        const res = globalThis.SignUpdateMargin (
            request['market_index'],
            request['usdc_amount'],
            request['direction'],
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        );
        this.checkLighterSignedError ('lighterSignUpdateMargin', res, request);
        return [ res.txType, res.txInfo ];
    }

    lighterSignApproveIntegrator (signer: unknown, request: Dict): List {
        const res = globalThis.SignApproveIntegrator (
            request['integrator_account_index'],
            request['integrator_taker_fee'],
            request['integrator_maker_fee'],
            request['integrator_taker_fee'],
            request['integrator_maker_fee'],
            request['approval_expiry'],
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        );
        this.checkLighterSignedError ('lighterSignApproveIntegrator', res, request);
        return [ res.txType, res.txInfo, res.messageToSign ];
    }

    // eslint-disable-next-line no-unused-vars
    lighterGenerateApiKey (signer: unknown): [string, string] {
        const res = globalThis.GenerateAPIKey ();
        this.checkLighterSignedError ('lighterGenerateApiKey', res, undefined);
        return [ res.privateKey, res.publicKey ];
    }

    lighterSignChangePubkey (signer: unknown, request: Dict): List {
        const res = globalThis.SignChangePubKey (
            Buffer.from (request['pubkey']).toString (),
            1, // skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        );
        this.checkLighterSignedError ('lighterSignChangePubkey', res, request);
        return [ res.txType, res.txInfo, res.messageToSign ];
    }
}
