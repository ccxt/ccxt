import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testImplodeParams () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const result = exchange.implodeParams ('v2/watchlists/{timeframe_id}/{symbol_id}', { 'timeframe_id': '1m', 'symbol_id': 'BTC/USDT', 'extra_param': 'should_be_ignored' });
    assert (result === 'v2/watchlists/1m/BTC/USDT', 'implodeParams: ' + result);
}

export default testImplodeParams;
