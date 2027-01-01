'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var starknet = require('@scure/starknet');
var Exchange = require('../Exchange.js');
var errors = require('../errors.js');
var starknet$1 = require('../functions/starknet.js');

// ----------------------------------------------------------------------------
// ----------------------------------------------------------------------------
class StarknetExchange extends Exchange["default"] {
    retrieveStarkAccount(signature, accountClassHash, accountProxyClassHash) {
        if ((accountClassHash === undefined) || (accountProxyClassHash === undefined)) {
            throw new errors.ArgumentsRequired(this.id + ' retrieveStarkAccount() requires the account and proxy class hashes');
        }
        const privateKey = starknet.ethSigToPrivate(signature);
        const publicKey = starknet.getStarkKey(privateKey);
        const callData = starknet$1.compileCalldata({
            'implementation': accountClassHash,
            'selector': starknet$1.getSelectorFromName('initialize'),
            'calldata': starknet$1.compileCalldata({
                'signer': publicKey,
                'guardian': '0',
            }),
        });
        const address = starknet$1.calculateContractAddressFromHash(publicKey, accountProxyClassHash, callData, 0);
        return {
            privateKey,
            publicKey,
            address,
        };
    }
    starknetEncodeStructuredData(domain, messageTypes, messageData, address) {
        if (address === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' starknetEncodeStructuredData() requires an address');
        }
        const typeDefinitions = messageTypes;
        const types = Object.keys(typeDefinitions);
        const typesLength = types.length;
        if (typesLength > 1) {
            throw new errors.NotSupported(this.id + ' starknetEncodeStructuredData only support single type');
        }
        const request = {
            'domain': domain,
            'primaryType': types[0],
            'types': this.extend({
                'StarkNetDomain': [
                    { 'name': 'name', 'type': 'felt' },
                    { 'name': 'chainId', 'type': 'felt' },
                    { 'name': 'version', 'type': 'felt' },
                ],
            }, typeDefinitions),
            'message': messageData,
        };
        const msgHash = starknet$1.getMessageHash(request, address);
        return msgHash;
    }
    starknetSign(msgHash, pri) {
        // TODO: unify to ecdsa
        const signature = starknet.sign(msgHash.replace('0x', ''), pri.replace('0x', ''));
        return this.json([signature.r.toString(), signature.s.toString()]);
    }
    extendedStarknetSign(msgHash, pri) {
        const signature = starknet.sign(msgHash.replace('0x', ''), pri.replace('0x', ''));
        return this.json([signature.r.toString(), signature.s.toString()]);
    }
    extendedStarknetGetSelectorFromName(name) {
        return starknet$1.getSelectorFromName(name);
    }
    extendedStarknetComputePoseidonHashOnElements(data) {
        return starknet$1.computePoseidonHashOnElements(data);
    }
}

exports.StarknetExchange = StarknetExchange;
