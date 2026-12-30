// ----------------------------------------------------------------------------

import { Exchange } from '../Exchange.js';
import { decodeBydfiProto } from '../functions/bydfiProto.js';
import type { Dict } from '../types.js';

// ----------------------------------------------------------------------------

export class BydfiExchange extends Exchange {
    decodeBydfiSpot (data: unknown): Dict {
        return decodeBydfiProto (data, 'spot');
    }

    decodeBydfiContract (data: unknown): Dict {
        return decodeBydfiProto (data, 'contract');
    }
}
