import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testStrip () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const cases: string[] = [ ' asd', '    asd', 'asd ', 'asd    ', ' asd ', '    asd    ', 'asd' ];
    for (let i = 0; i < cases.length; i++) {
        assert (exchange.strip (cases[i]) === 'asd');
    }
    assert (exchange.strip ('') === '');
}

export default testStrip;
