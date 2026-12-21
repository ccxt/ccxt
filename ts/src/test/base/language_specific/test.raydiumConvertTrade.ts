// NO_AUTO_TRANSPILE

import assert from 'node:assert/strict';
import raydium from '../../../raydium.js';
import { ArgumentsRequired } from '../../../base/errors.js';
import type { Dict } from '../../../base/types.js';

export default async function testRaydiumConvertTrade () {
    const wrappedMint = 'So11111111111111111111111111111111111111112';
    const rayMint = '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R';
    const exchange = new raydium ({ 'privateKey': 'test-key', 'walletAddress': 'test-wallet' });
    exchange.currencies = {
        'RAY': { 'id': rayMint, 'code': 'RAY', 'precision': 6, 'limits': { 'amount': {}, 'withdraw': {} }, 'networks': {}, 'info': { 'decimals': 6 } },
        [wrappedMint]: { 'id': wrappedMint, 'code': 'WSOL', 'precision': 9, 'limits': { 'amount': {}, 'withdraw': {} }, 'networks': {}, 'info': { 'decimals': 9 } },
    };
    const stop = new Error ('transaction build intercepted');
    let captured: Dict = {};
    exchange.buildConversionTransaction = async (params: Dict = {}) => {
        captured = params;
        throw stop;
    };
    const quote = (inputMint: string, outputMint: string) => ({
        'id': 'quote',
        'data': { 'inputMint': inputMint, 'outputMint': outputMint, 'inputAmount': '1000000', 'outputAmount': '1000000', 'swapType': 'BaseIn' },
    });
    const assertBuild = async (fromCode: string, params: Dict, expectedWrap: boolean) => {
        captured = {};
        await assert.rejects (exchange.createConvertTrade ('quote', fromCode, 'RAY', 0.001, {
            'swapResponse': quote (wrappedMint, rayMint),
            ...params,
        }), (error) => error === stop);
        assert.equal (captured['wrapSol'], expectedWrap);
        assert.equal (captured['inputAccount'], params['inputAccount']);
    };
    await assertBuild ('SOL', {}, true);
    await assertBuild ('SOL', { 'inputAccount': 'account' }, true);
    await assertBuild ('WSOL', {}, true);
    await assertBuild ('WSOL', { 'inputAccount': 'account' }, false);
    await assertBuild ('WSOL', { 'inputAccount': 'account', 'wrapSol': true }, true);
    await assertBuild ('WSOL', { 'wrapSol': false }, false);
    await assertBuild (wrappedMint, {}, true);
    await assertBuild (wrappedMint, { 'inputAccount': 'account' }, false);
    await assert.rejects (exchange.createConvertTrade ('quote', 'RAY', 'WSOL', 1, {
        'swapResponse': quote (rayMint, wrappedMint),
    }), (error) => error instanceof ArgumentsRequired && error.message.includes ('inputAccount'));
    await assert.rejects (exchange.createConvertTrade ('quote', 'RAY', 'WSOL', 1, {
        'swapResponse': quote (rayMint, wrappedMint),
        'wrapSol': true,
    }), (error) => error instanceof ArgumentsRequired && error.message.includes ('inputAccount'));
    captured = {};
    await assert.rejects (exchange.createConvertTrade ('quote', 'RAY', 'WSOL', 1, {
        'swapResponse': quote (rayMint, wrappedMint),
        'inputAccount': 'ray-account',
    }), (error) => error === stop);
    assert.equal (captured['inputAccount'], 'ray-account');
    assert.equal (captured['wrapSol'], false);
    let rpcRequest: Dict = {};
    exchange.rpcPublicPost = async (params: Dict = {}) => {
        rpcRequest = params;
        return { 'result': 'signature' };
    };
    const result = await exchange.createConvertTrade ('quote', 'RAY', 'WSOL', 1, {
        'swapResponse': quote (rayMint, wrappedMint),
        'signedTransaction': 'signed-transaction',
    });
    assert.equal (result.id, 'signature');
    assert.equal (rpcRequest['params'][0], 'signed-transaction');
}
