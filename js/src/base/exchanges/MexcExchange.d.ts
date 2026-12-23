import { Exchange } from '../Exchange.js';
import type { Dict } from '../types.js';
export declare class MexcExchange extends Exchange {
    decodeProtoMsg(data: any): Dict;
}
