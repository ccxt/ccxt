import assert from 'assert';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';
import ccxt from '../../../ccxt.js';

async function testSetMarketsFromExchange () {
    const emptyExchange = new ccxt.Exchange ({ 'id': 'sample0' });
    // @SKIP_START_GO
    const methodName = 'setMarketsFromExchange';
    const trueClause = emptyExchange.safeString (undefined, undefined) === undefined;
    const sampleMarket = { 'BTC/USD': { 'id': 'BtcUsd', 'symbol': 'BTC/USD', 'base': 'BTC', 'quote': 'USD', 'baseId': 'Btc', 'quoteId': 'Usd', 'type': 'spot', 'spot': true } };
    const exchange1 = new ccxt.Exchange ({ 'id': 'primaryEx', 'markets': sampleMarket });
    const exchange2 = new ccxt.Exchange ({ 'id': 'primaryEx' });
    assert ((exchange1.markets !== undefined) && (Object.keys (exchange1.markets).length > 0), 'Markets should be loaded in exchange1');
    // error: different exchange id
    const differentExchange = new ccxt.Exchange ({ 'id': 'secondaryEx' });
    try {
        differentExchange.setMarketsFromExchange (exchange1);
        assert (!trueClause, 'Should have thrown an error when using different exchange');
    } catch (error) {
        assert (trueClause);
    }
    // error: source exchange has no markets
    const nonloadedExchange = new ccxt.Exchange ({ 'id': 'primaryEx' });
    try {
        exchange2.setMarketsFromExchange (nonloadedExchange);
        assert (!trueClause, 'Should have thrown error when sharing from exchange without markets');
    } catch (error) {
        assert (trueClause);
    }
    // share markets & verify all properties match
    exchange2.setMarketsFromExchange (exchange1);
    const neededProps = [ 'symbols', 'currencies', 'codes', 'markets', 'ids', 'markets_by_id', 'currencies_by_id', 'baseCurrencies', 'quoteCurrencies' ];
    for (let i = 0; i < neededProps.length; i++) {
        testSharedMethods.assertDeepEqual (emptyExchange, {}, methodName, emptyExchange.getProperty (exchange1, neededProps[i]), emptyExchange.getProperty (exchange2, neededProps[i]));
    }
    const startTime = emptyExchange.milliseconds ();
    await exchange2.loadMarkets ();
    assert ((emptyExchange.milliseconds () - startTime) < 10, 'loadMarkets on shared markets should be fast');
    // @SKIP_END_GO
    emptyExchange.describe (); // avoid unused var
}

export default testSetMarketsFromExchange;
