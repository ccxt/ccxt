// ----------------------------------------------------------------------------

import { getStarkKey, ethSigToPrivate, sign as starknetCurveSign } from '@scure/starknet';
import { Exchange } from '../Exchange.js';
import { ArgumentsRequired, NotSupported } from '../errors.js';
import * as Starknet from '../functions/starknet.js';
import type { Dict, List, Str } from '../types.js';

// ----------------------------------------------------------------------------

export class StarknetExchange extends Exchange {
    retrieveStarkAccount (signature: string, accountClassHash: Str, accountProxyClassHash: Str): Dict {
        if ((accountClassHash === undefined) || (accountProxyClassHash === undefined)) {
            throw new ArgumentsRequired (this.id + ' retrieveStarkAccount() requires the account and proxy class hashes');
        }
        const privateKey = ethSigToPrivate (signature);
        const publicKey = getStarkKey (privateKey);
        const callData = Starknet.compileCalldata ({
            'implementation': accountClassHash,
            'selector': Starknet.getSelectorFromName ('initialize'),
            'calldata': Starknet.compileCalldata ({
                'signer': publicKey,
                'guardian': '0',
            }),
        });
        const address = Starknet.calculateContractAddressFromHash (
            publicKey,
            accountProxyClassHash,
            callData,
            0
        );
        return {
            privateKey,
            publicKey,
            address,
        };
    }

    starknetEncodeStructuredData (domain: Dict, messageTypes: Dict, messageData: Dict, address: Str): string {
        if (address === undefined) {
            throw new ArgumentsRequired (this.id + ' starknetEncodeStructuredData() requires an address');
        }
        const typeDefinitions: Dict = messageTypes;
        const types = Object.keys (typeDefinitions);
        const typesLength = types.length;
        if (typesLength > 1) {
            throw new NotSupported (this.id + ' starknetEncodeStructuredData only support single type');
        }
        const request = {
            'domain': domain,
            'primaryType': types[0],
            'types': this.extend ({
                'StarkNetDomain': [
                    { 'name': 'name', 'type': 'felt' },
                    { 'name': 'chainId', 'type': 'felt' },
                    { 'name': 'version', 'type': 'felt' },
                ],
            }, typeDefinitions),
            'message': messageData,
        };
        const msgHash = Starknet.getMessageHash (request, address);
        return msgHash;
    }

    starknetSign (msgHash: string, pri: string): string {
        // TODO: unify to ecdsa
        const signature = starknetCurveSign (msgHash.replace ('0x', ''), pri.replace ('0x', ''));
        return this.json ([ signature.r.toString (), signature.s.toString () ]);
    }

    extendedStarknetSign (msgHash: string, pri: string): string {
        const signature = starknetCurveSign (msgHash.replace ('0x', ''), pri.replace ('0x', ''));
        return this.json ([ signature.r.toString (), signature.s.toString () ]);
    }

    extendedStarknetGetSelectorFromName (name: string): string {
        return Starknet.getSelectorFromName (name);
    }

    extendedStarknetComputePoseidonHashOnElements (data: List): string {
        return Starknet.computePoseidonHashOnElements (data);
    }
}
