// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import Precise from '../../base/Precise.js';
import ccxt from '../../../ccxt.js';
import type { Dict } from '../../base/types.js';

function testSafePosition () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    // [ inputPosition, expectedStringFields ]
    const cases: any[] = [
        // 1-6: isolated linear derivations (maintenanceMargin, liquidationPrice, entryPrice, contracts, contractSize, collateral+initialMargin)
        [ { 'marginMode': 'isolated', 'side': 'long', 'entryPrice': 1000, 'liquidationPrice': 910, 'contracts': 2, 'contractSize': 0.5, 'collateral': 100, 'initialMargin': 100 }, { 'maintenanceMargin': '10' } ],
        [ { 'marginMode': 'isolated', 'side': 'short', 'entryPrice': 1000, 'contracts': 2, 'contractSize': 0.5, 'collateral': 100, 'initialMargin': 100, 'maintenanceMargin': 10 }, { 'liquidationPrice': '1090' } ],
        [ { 'marginMode': 'isolated', 'side': 'long', 'liquidationPrice': 910, 'contracts': 2, 'contractSize': 0.5, 'collateral': 100, 'initialMargin': 100, 'maintenanceMargin': 10 }, { 'entryPrice': '1000' } ],
        [ { 'marginMode': 'isolated', 'side': 'long', 'entryPrice': 1000, 'liquidationPrice': 910, 'contractSize': 0.5, 'collateral': 100, 'initialMargin': 100, 'maintenanceMargin': 10 }, { 'contracts': '2' } ],
        [ { 'marginMode': 'isolated', 'side': 'long', 'entryPrice': 1000, 'liquidationPrice': 910, 'contracts': 2, 'collateral': 100, 'initialMargin': 100, 'maintenanceMargin': 10 }, { 'contractSize': '0.5' } ],
        [ { 'marginMode': 'isolated', 'side': 'long', 'entryPrice': 1000, 'liquidationPrice': 910, 'contracts': 2, 'contractSize': 0.5, 'maintenanceMargin': 10 }, { 'initialMargin': '100', 'collateral': '100' } ],
        // 7: isolated linear with unrealizedPnl included in collateral
        [ { 'marginMode': 'isolated', 'side': 'long', 'entryPrice': 1000, 'liquidationPrice': 910, 'contracts': 2, 'contractSize': 0.5, 'collateral': 115, 'unrealizedPnl': 15 }, { 'maintenanceMargin': '10' } ],
        // 9-10: cross margin derivations
        [ { 'marginMode': 'cross', 'side': 'long', 'entryPrice': 1000, 'markPrice': 1050, 'contracts': 2, 'contractSize': 0.5, 'leverage': 10, 'maintenanceMarginPercentage': 0.01, 'collateral': 210 }, { 'notional': '1050', 'unrealizedPnl': '50', 'initialMarginPercentage': '0.1', 'initialMargin': '105', 'maintenanceMargin': '10.5', 'marginRatio': '0.05', 'percentage': '47.61' } ],
        [ { 'marginMode': 'cross', 'side': 'short', 'notional': 2000, 'contracts': 4, 'contractSize': 0.5, 'initialMarginPercentage': 0.05, 'maintenanceMargin': 20 }, { 'markPrice': '1000', 'leverage': '20', 'initialMargin': '100', 'maintenanceMarginPercentage': '0.01' } ],
        // 12-13: positionMargin <-> collateral + unrealizedPnl
        [ { 'marginMode': 'isolated', 'side': 'long', 'entryPrice': 100, 'liquidationPrice': 90.5, 'contracts': 1, 'contractSize': 1, 'positionMargin': 10, 'unrealizedPnl': 2 }, { 'collateral': '12', 'maintenanceMargin': '0.5' } ],
        [ { 'marginMode': 'isolated', 'side': 'short', 'entryPrice': 100, 'contracts': 2, 'contractSize': 1, 'initialMargin': 20, 'collateral': 17, 'unrealizedPnl': -3 }, { 'positionMargin': '20' } ],
    ];
    for (let i = 0; i < cases.length; i++) {
        const pos: Dict = cases[i][0];
        const res = exchange.safePosition (pos);
        const exp: Dict = cases[i][1];
        const keys = Object.keys (exp);
        for (let j = 0; j < keys.length; j++) {
            const k = keys[j];
            assert (Precise.stringEq (exchange.safeString (res, k), exchange.safeString (exp, k)));
        }
    }
    // 8: cross margin must not derive isolated maintenanceMargin
    const res8 = exchange.safePosition ({ 'marginMode': 'cross', 'side': 'long', 'entryPrice': 1000, 'liquidationPrice': 910, 'contracts': 2, 'contractSize': 0.5, 'collateral': 100, 'initialMargin': 100 });
    assert (exchange.safeValue (res8, 'maintenanceMargin') === undefined);
    // 11: negative collateral must not derive margins
    const res11 = exchange.safePosition ({ 'marginMode': 'isolated', 'side': 'long', 'entryPrice': 74.35, 'liquidationPrice': 60.07, 'markPrice': 74.43, 'notional': 7.443, 'leverage': 5, 'contracts': 1, 'contractSize': 0.1, 'collateral': -3.967, 'unrealizedPnl': 0.008 });
    assert (exchange.safeValue (res11, 'initialMargin') === undefined);
    assert (exchange.safeValue (res11, 'maintenanceMargin') === undefined);
    assert (exchange.safeValue (res11, 'positionMargin') === undefined);
}

export default testSafePosition;
