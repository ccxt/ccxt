import assert from 'assert';
import { Exchange, Market, Str } from "../../../../ccxt.js";
import Precise from '../../../base/Precise.js';
import testSharedMethods from './test.sharedMethods.js';

function testPosition (exchange: Exchange, skippedProperties: object, method: string, entry: object, symbol: Str, now: number) {
    if (exchange.safeBool (exchange.has, 'prediction', false)) {
        skippedProperties = exchange.extend ({ 'symbol': true, 'timestamp': true, 'datetime': true, 'leverage': true, 'initialMargin': true, 'initialMarginPercentage': true, 'maintenanceMargin': true, 'maintenanceMarginPercentage': true, 'entryPrice': true, 'notional': true, 'unrealizedPnl': true, 'marginRatio': true, 'liquidationPrice': true, 'markPrice': true, 'positionMargin': true, 'collateral': true, 'percentage': true }, skippedProperties);
    }
    const n = exchange.parseNumber ('1.234');
    const pct = exchange.parseNumber ('0.123');
    const format = {
        'info': {}, 'symbol': 'XYZ/USDT', 'timestamp': 1504224000000, 'datetime': '2017-09-01T00:00:00',
        'initialMargin': n, 'initialMarginPercentage': pct, 'maintenanceMargin': n, 'maintenanceMarginPercentage': pct,
        'entryPrice': n, 'notional': n, 'leverage': n, 'unrealizedPnl': n, 'contracts': exchange.parseNumber ('1'),
        'contractSize': n, 'marginRatio': n, 'liquidationPrice': n, 'markPrice': n, 'positionMargin': n,
        'collateral': n, 'marginMode': 'cross', 'side': 'long', 'percentage': n,
    };
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, [ 'positionMargin', 'liquidationPrice', 'initialMargin', 'initialMarginPercentage', 'maintenanceMargin', 'maintenanceMarginPercentage', 'marginRatio' ]);
    testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, entry, now);
    testSharedMethods.assertSymbol (exchange, skippedProperties, method, entry, 'symbol', symbol);
    testSharedMethods.assertInArray (exchange, skippedProperties, method, entry, 'side', [ 'long', 'short' ]);
    testSharedMethods.assertInArray (exchange, skippedProperties, method, entry, 'marginMode', [ 'cross', 'isolated' ]);
    const gtZeroKeys = [ 'leverage', 'initialMargin', 'initialMarginPercentage', 'maintenanceMargin', 'maintenanceMarginPercentage', 'entryPrice', 'notional', 'contracts', 'contractSize', 'marginRatio', 'liquidationPrice', 'markPrice', 'collateral' ];
    for (let i = 0; i < gtZeroKeys.length; i++) {
        testSharedMethods.assertGreater (exchange, skippedProperties, method, entry, gtZeroKeys[i], '0');
    }
    testSharedMethods.assertLessOrEqual (exchange, skippedProperties, method, entry, 'leverage', '200');
    if (exchange.safeString (entry, 'marginMode') === 'isolated') {
        const logText = testSharedMethods.logTemplate (exchange, method, entry);
        const side = exchange.safeString (entry, 'side');
        const entryPriceString = exchange.safeString (entry, 'entryPrice');
        const liquidationPriceString = exchange.safeString (entry, 'liquidationPrice');
        const contractsString = exchange.safeString (entry, 'contracts');
        const contractSizeString = exchange.safeString (entry, 'contractSize');
        const maintenanceMarginString = exchange.safeString (entry, 'maintenanceMargin');
        const collateralString = exchange.safeString (entry, 'collateral');
        const initialMarginString = exchange.safeString (entry, 'initialMargin');
        const unrealizedPnlString = exchange.safeString (entry, 'unrealizedPnl');
        if ((entryPriceString !== undefined) && (liquidationPriceString !== undefined) && Precise.stringGt (entryPriceString, '0') && Precise.stringGt (liquidationPriceString, '0')) {
            if (side === 'long') {
                testSharedMethods.assertLess (exchange, skippedProperties, method, entry, 'liquidationPrice', entryPriceString);
            } else if (side === 'short') {
                testSharedMethods.assertGreater (exchange, skippedProperties, method, entry, 'liquidationPrice', entryPriceString);
            }
        }
        const marginString = exchange.safeString (entry, 'positionMargin');
        if ((marginString !== undefined) && (collateralString !== undefined) && (unrealizedPnlString !== undefined)) {
            const collateralDiff = Precise.stringAbs (Precise.stringSub (collateralString, Precise.stringAdd (marginString, unrealizedPnlString)));
            assert (Precise.stringLe (collateralDiff, Precise.stringMul (Precise.stringAbs (marginString), '0.05')), 'collateral should equal margin + unrealizedPnl' + logText);
        }
        let entryMarginString: Str = marginString;
        if ((entryMarginString === undefined) && (collateralString !== undefined)) {
            entryMarginString = ((unrealizedPnlString !== undefined) && !Precise.stringEq (collateralString, initialMarginString)) ? Precise.stringSub (collateralString, unrealizedPnlString) : collateralString;
        } else if ((entryMarginString === undefined) && (initialMarginString !== undefined)) {
            entryMarginString = initialMarginString;
        }
        if ((entryMarginString !== undefined) && Precise.stringGt (entryMarginString, '0') && (entryPriceString !== undefined) && Precise.stringGt (entryPriceString, '0') && (liquidationPriceString !== undefined) && Precise.stringGt (liquidationPriceString, '0') && (contractsString !== undefined) && Precise.stringGt (contractsString, '0') && (contractSizeString !== undefined) && Precise.stringGt (contractSizeString, '0') && (maintenanceMarginString !== undefined) && Precise.stringGt (maintenanceMarginString, '0')) {
            const symbolForMarket = (symbol !== undefined) ? symbol : exchange.safeString (entry, 'symbol');
            let market: Market = undefined;
            if ((symbolForMarket !== undefined) && (exchange.markets !== undefined) && (symbolForMarket in exchange.markets)) {
                market = exchange.market (symbolForMarket);
            }
            const isInverse = (market !== undefined) && exchange.safeBool (market, 'inverse', false);
            const priceDiff: Str = isInverse ? Precise.stringAbs (Precise.stringSub (Precise.stringDiv ('1', entryPriceString), Precise.stringDiv ('1', liquidationPriceString))) : Precise.stringAbs (Precise.stringSub (entryPriceString, liquidationPriceString));
            const calculatedMm = Precise.stringSub (entryMarginString, Precise.stringMul (priceDiff, Precise.stringMul (contractsString, contractSizeString)));
            assert (Precise.stringGt (calculatedMm, '0'), 'isolated position remaining collateral at liquidationPrice (' + calculatedMm + ') should be greater than 0' + logText);
            const mmDiff = Precise.stringAbs (Precise.stringSub (calculatedMm, maintenanceMarginString));
            assert (Precise.stringLe (mmDiff, Precise.stringMul (entryMarginString, '0.05')), 'isolated position maintenanceMargin (' + maintenanceMarginString + ') does not match remaining collateral at liquidationPrice (' + calculatedMm + ')' + logText);
        }
    }
}

export default testPosition;
