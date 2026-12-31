import { Exchange } from '../Exchange.js';
import type { Dict, NullableDict, NullableList, Str } from '../types.js';
export declare class DydxExchange extends Exchange {
    loadDydxProtos(): Promise<void>;
    toDydxLong(numStr: Str): string;
    retrieveDydxCredentials(privateKey: Str): object;
    encodeDydxTxForSimulation(message: Dict, memo: Str, sequence: Str, publicKey: Dict): string;
    encodeDydxTxForSigning(message: Dict, memo: Str, chainId: Str, account: Dict, authenticators: NullableList, fee?: NullableDict): [string, Dict];
    encodeDydxTxRaw(signDoc: Dict, signature: string): string;
}
