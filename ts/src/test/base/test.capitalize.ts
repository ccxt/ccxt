import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testCapitalize () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const cases: any[] = [
        [ 'hello', 'Hello' ], [ 'fooBar', 'FooBar' ], [ 'helloWorld', 'HelloWorld' ], [ 'Hello', 'Hello' ],
        [ 'hELLO', 'HELLO' ], [ 'a', 'A' ], [ 'A', 'A' ], [ '', '' ],
        [ '123abc', '123abc' ], [ 'hello world', 'Hello world' ], [ 'foo_bar_baz', 'Foo_bar_baz' ], [ 'aBC', 'ABC' ],
    ];
    for (let i = 0; i < cases.length; i++) {
        assert (exchange.capitalize (cases[i][0]) === cases[i][1]);
    }
}

export default testCapitalize;
