import { Exchange } from '../Exchange.js';
import type { Dict } from '../types.js';
export declare class ZklinkExchange extends Exchange {
    getZKContractSignatureObj(seed: string, params?: Dict): Promise<unknown>;
    getZKTransferSignatureObj(seed: string, params?: Dict): Promise<unknown>;
}
