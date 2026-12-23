// ----------------------------------------------------------------------------

import { Exchange } from '../Exchange.js';
import { decodeMexcProto } from '../functions/mexcProto.js';
import type { Dict } from '../types.js';

// ----------------------------------------------------------------------------

export class MexcExchange extends Exchange {
    decodeProtoMsg (data: any): Dict {
        if (data instanceof ArrayBuffer) {
            return decodeMexcProto (new Uint8Array (data));
        }
        if (data instanceof Uint8Array) {
            return decodeMexcProto (data);
        }
        return data;
    }
}
