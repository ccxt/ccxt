import assert from 'assert';
import { Exchange } from "../../../ccxt.js";
import testMarket from './base/test.market.js';
import type { Dict } from '../../base/types.js';

async function testLoadMarkets (exchange: Exchange, skippedProperties: object) {
    const method = 'loadMarkets';
    const markets = await exchange.loadMarkets ();
    assert (exchange.isDictionary (exchange.markets), '.markets is not a dict');
    assert (Array.isArray (exchange.symbols), '.symbols is not an array');
    const symbolsLength = exchange.symbols.length;
    assert (exchange.markets !== undefined, '.markets is undefined');
    const marketKeysLength = Object.keys (exchange.markets).length;
    assert (symbolsLength > 0, '.symbols count <= 0 (less than or equal to zero)');
    assert (marketKeysLength > 0, '.markets objects keys length <= 0 (less than or equal to zero)');
    assert (symbolsLength === marketKeysLength, 'number of .symbols is not equal to the number of .markets');
    const marketsDict: Dict = exchange.extend (markets, {});
    const marketValues = Object.values (marketsDict);
    for (let i = 0; i < marketValues.length; i++) {
        const marketItem: any = exchange.safeDict (marketValues, i, {});
        testMarket (exchange, skippedProperties, method, marketItem);
    }
    const marketTypes = [ 'spot', 'swap', 'future', 'option', 'index' ];
    const collectedTypes = [];
    const allMarkets = Object.values (exchange.markets);
    for (let i = 0; i < allMarkets.length; i++) {
        const market = exchange.safeDict (allMarkets, i, {});
        if (!exchange.inArray (market['type'], collectedTypes)) {
            collectedTypes.push (market['type']);
        }
    }
    for (let i = 0; i < marketTypes.length; i++) {
        const mType = marketTypes[i];
        if (exchange.has[mType] !== undefined && exchange.has[mType] !== false) {
            const skipMarketTypes = ('optionsNotLoadedByDefault' in skippedProperties) && mType === 'option';
            assert (exchange.inArray (mType, collectedTypes) || skipMarketTypes, 'exchange.has[' + mType + '] is true, but no markets of type ' + mType + ' were found in exchange.markets');
        } else if (exchange.has[mType] === false) {
            assert (!exchange.inArray (mType, collectedTypes) || (mType in skippedProperties), 'exchange.has[' + mType + '] is false, but markets of type ' + mType + ' were found in exchange.markets');
        }
    }
    return true;
}

export default testLoadMarkets;
