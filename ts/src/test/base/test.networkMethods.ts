import assert from 'assert';
import ccxt from '../../../ccxt.js';
import type { Dict } from '../../base/types.js';

function helperTestNetworkMaps (networksMap: any) {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange', 'options': { 'networks': networksMap } });
    exchange.currencies = exchange.mapToSafeMap ({}); // go + c# uninitialized prop fix
    // networkCodeToId: unified codes and aliases resolve identically; BTC/BRC20 distinct; unknown passes through
    const codeCases: any[] = [
        [ 'ERC20', undefined, 'Ether' ], [ 'ETH', undefined, 'Ether' ], [ 'ERC20', 'ETH', 'Ether' ], [ 'ETH', 'USDC', 'Ether' ],
        [ 'TRC20', undefined, 'Tron' ], [ 'TRX', undefined, 'Tron' ], [ 'TRX', 'TRX', 'Tron' ], [ 'BEP20', undefined, 'Bsc' ],
        [ 'BSC', undefined, 'Bsc' ], [ 'BTC', undefined, 'Bitcoin' ], [ 'BRC20', undefined, 'Brc_20' ], [ 'BTC', 'USDC', 'Bitcoin' ],
        [ 'ARB', undefined, 'Arb' ], [ 'ARBONE', undefined, 'Arb' ], [ 'Xyz', undefined, 'Xyz' ], [ 'Xyz', 'SAMPLECOIN', 'Xyz' ],
    ];
    for (let i = 0; i < codeCases.length; i++) {
        const row = codeCases[i];
        if (row[1] === undefined) {
            assert (exchange.networkCodeToId (row[0]) === row[2]);
        } else {
            assert (exchange.networkCodeToId (row[0], row[1]) === row[2]);
        }
    }
    // networkIdToCode: always unified code, never alias
    const idCases: any[] = [
        [ 'Ether', undefined, 'ERC20' ], [ 'Ether', 'USDC', 'ERC20' ], [ 'Ether', 'ETH', 'ERC20' ], [ 'Tron', undefined, 'TRC20' ],
        [ 'Tron', 'TRX', 'TRC20' ], [ 'Bsc', undefined, 'BEP20' ], [ 'Bsc', 'BNB', 'BEP20' ], [ 'Arb', undefined, 'ARBITRUM' ],
        [ 'Bitcoin', undefined, 'BTC' ], [ 'Bitcoin', 'BTC', 'BTC' ], [ 'Brc_20', undefined, 'BRC20' ], [ 'ETH', undefined, 'ERC20' ],
        [ 'CRONOS', undefined, 'CRC20' ], [ 'Xyz', undefined, 'Xyz' ], [ 'Xyz', 'SAMPLECOIN', 'Xyz' ],
    ];
    for (let i = 0; i < idCases.length; i++) {
        const row = idCases[i];
        if (row[1] === undefined) {
            assert (exchange.networkIdToCode (row[0]) === row[2]);
        } else {
            assert (exchange.networkIdToCode (row[0], row[1]) === row[2]);
        }
    }
}

function testNetworkMethods () {
    helperTestNetworkMaps ({ 'BTC': 'Bitcoin', 'BRC20': 'Brc_20', 'ETH': 'Ether', 'TRX': 'Tron', 'BSC': 'Bsc', 'ARB': 'Arb' });
    helperTestNetworkMaps ({ 'BTC': 'Bitcoin', 'BRC20': 'Brc_20', 'ERC20': 'Ether', 'TRC20': 'Tron', 'BEP20': 'Bsc', 'ARBITRUM': 'Arb' });
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange', 'options': { 'networks': {} } });
    exchange.currencies = exchange.mapToSafeMap ({});
    const aliases: Dict = { 'ETH': 'ERC20', 'TRX': 'TRC20', 'BSC': 'BEP20', 'BSC20': 'BEP20', 'CRONOS': 'CRC20', 'ARB': 'ARBITRUM', 'ARBONE': 'ARBITRUM', 'ARBNOVA': 'ARBITRUM_NOVA' };
    const keys = Object.keys (aliases);
    for (let i = 0; i < keys.length; i++) {
        assert (exchange.safeString (exchange.networkAliases, keys[i]) === aliases[keys[i]]);
        assert (!(aliases[keys[i]] in exchange.networkAliases));
    }
    assert (!('BTC' in exchange.networkAliases));
    assert (exchange.networkIdToCode ('ETH') === 'ERC20');
}

export default testNetworkMethods;
