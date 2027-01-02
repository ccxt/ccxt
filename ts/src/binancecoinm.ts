
//  ---------------------------------------------------------------------------

import binance from './abstract/binancecoinm.js';
import type { Dict, TransferEntry } from './base/types.js';

//  ---------------------------------------------------------------------------

export default class binancecoinm extends binance {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'binancecoinm',
            'name': 'Binance COIN-M',
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/387cfc4e-5f33-48cd-8f5c-cd4854dabf0c',
                'doc': [
                    'https://binance-docs.github.io/apidocs/delivery/en/',
                    'https://binance-docs.github.io/apidocs/spot/en',
                    'https://developers.binance.com/en',
                ],
            },
            'has': {
                'CORS': undefined,
                'spot': false,
                'margin': false,
                'swap': true,
                'future': true,
                'option': undefined,
                'createStopMarketOrder': true,
            },
            'options': {
                'fetchMarkets': {
                    'types': [
                        'inverse',
                    ],
                },
                'defaultType': 'swap',
                'defaultSubType': 'inverse',
                'fetchTransfers': 'spot', // the default fromAccount
                'leverageBrackets': undefined,
            },
        });
    }

    async transferIn (code: string, amount: number, params: Dict = {}): Promise<TransferEntry> {
        // transfer from spot wallet to coinm futures wallet
        return await this.futuresTransfer (code, amount, 3, params);
    }

    async transferOut (code: string, amount: number, params: Dict = {}): Promise<TransferEntry> {
        // transfer from coinm futures wallet to spot wallet
        return await this.futuresTransfer (code, amount, 4, params);
    }
}
