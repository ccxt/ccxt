import type { Dict } from '../types.js';
export declare const DYDX_SIGN_MODE_UNSPECIFIED = 0;
export declare const DYDX_SIGN_MODE_DIRECT = 1;
export declare function toDydxUint64(value: any): bigint;
export interface DydxAny {
    typeUrl: string;
    value: Uint8Array;
}
export declare function encodeDydxAny(encodeObject: Dict): DydxAny;
export declare function encodeDydxTxBody(msg: Dict): Uint8Array;
export declare function encodeDydxAuthInfo(msg: Dict): Uint8Array;
export declare function encodeDydxTx(msg: Dict): Uint8Array;
export declare function encodeDydxSignDoc(msg: Dict): Uint8Array;
export declare function encodeDydxTxRaw(msg: Dict): Uint8Array;
