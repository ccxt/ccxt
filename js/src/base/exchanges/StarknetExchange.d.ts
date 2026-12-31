import { Exchange } from '../Exchange.js';
import type { Dict, List, Str } from '../types.js';
export declare class StarknetExchange extends Exchange {
    retrieveStarkAccount(signature: string, accountClassHash: Str, accountProxyClassHash: Str): Dict;
    starknetEncodeStructuredData(domain: Dict, messageTypes: Dict, messageData: Dict, address: Str): string;
    starknetSign(msgHash: string, pri: string): string;
    extendedStarknetSign(msgHash: string, pri: string): string;
    extendedStarknetGetSelectorFromName(name: string): string;
    extendedStarknetComputePoseidonHashOnElements(data: List): string;
}
