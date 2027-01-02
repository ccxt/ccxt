import assert from 'assert';
import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

async function testFetchHistory () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange', 'fetchHistoryCacheSize': 2, 'enableRateLimit': false });
    assert (testSharedMethods.exchangeProp (exchange, 'fetchHistoryCacheSize') === 2, 'fetchHistoryCacheSize should be 2');
    const trueAssertion = exchange.parseNumber (undefined) === undefined;
    try {
        await exchange.fetch2 ('sample1');
    } catch (error) {
        assert (trueAssertion);
    }
    assert ((exchange.getFetchCache ()).length === 1);
    try {
        await exchange.fetch2 ('sample2');
    } catch (error) {
        assert (trueAssertion);
    }
    assert ((exchange.getFetchCache ()).length === 2);
    try {
        await exchange.fetch2 ('sample3');
    } catch (error) {
        assert (trueAssertion);
    }
    assert ((exchange.getFetchCache ()).length === 2);
    assert (1 + 1 < 3, 'sample assertion');
}

export default testFetchHistory;
