// ----------------------------------------------------------------------------

import { Exchange } from './Exchange.js';
import { NotSupported } from './errors.js';
import type { Dict, Dictionary, Market } from './types.js';

// ----------------------------------------------------------------------------

let spot: Dict | undefined;
let contract: Dict | undefined;
let loading: Promise<void> | undefined;

/** Load the optional generated decoders only for BYDFi WebSocket clients. */
async function loadBydfiProtos (): Promise<void> {
    try {
        const [ spotModule, contractModule ] = await Promise.all ([
            import ('../protobuf/bydfi/compiled.cjs'),
            import ('../protobuf/bydfi/contract.cjs'),
        ]);
        spot = spotModule.default;
        contract = contractModule.default;
    } catch (e) {
        // protobufjs is optional. Only binary WebSocket frames require it.
    }
}

export class BydfiExchange extends Exchange {
    override afterConstruct (userConfig: Dict = {}): void {
        super.afterConstruct (userConfig);
        if (this.has['ws'] && loading === undefined) {
            loading = loadBydfiProtos ();
        }
    }

    override async loadMarkets (reload: boolean = false, params: Dict = {}): Promise<Dictionary<Market>> {
        if (this.has['ws'] && spot === undefined) {
            await loading;
        }
        return super.loadMarkets (reload, params);
    }

    decodeBydfiSpot (data: unknown): Dict {
        if (spot === undefined) {
            throw new NotSupported (this.id + ' requires protobufjs to decode spot WebSocket messages');
        }
        const bytes = (data instanceof ArrayBuffer) ? new Uint8Array (data) : data;
        return spot['PushDataV3ApiWrapper'].decode (bytes).toJSON ();
    }

    decodeBydfiContract (data: unknown): Dict {
        if (contract === undefined) {
            throw new NotSupported (this.id + ' requires protobufjs to decode contract WebSocket messages');
        }
        const bytes = (data instanceof ArrayBuffer) ? new Uint8Array (data) : data;
        return contract['bydfi'].contract.ContractWrapper.decode (bytes).toJSON ();
    }
}
