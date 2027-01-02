import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testUuid () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const id1: string = exchange.uuid (); // need type for .length
    const id2: string = exchange.uuid ();
    assert (id1 !== undefined && id2 !== undefined && id1 !== id2);
    assert (id1.toString () === id1 && id2.toString () === id2);
    assert (id1.length === 36 && id2.length === 36 && id1.indexOf ('-') === 8);
    const id16a: string = exchange.uuid16 ();
    const id16b: string = exchange.uuid16 ();
    assert (id16a !== undefined && id16b !== undefined && id16a !== id16b);
    assert (id16a.toString () === id16a && id16b.toString () === id16b && id16a.length === 16 && id16b.length === 16);
    const id22a: string = exchange.uuid22 ();
    const id22b: string = exchange.uuid22 ();
    assert (id22a !== undefined && id22b !== undefined && id22a !== id22b);
    assert (id22a.toString () === id22a && id22b.toString () === id22b && id22a.length === 22 && id22b.length === 22);
}

export default testUuid;
