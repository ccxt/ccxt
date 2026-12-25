import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testParseToInt () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleexchange',
    });

    // integers and integer strings have no fractional part, so they must not be routed through a
    // float. See https://github.com/ccxt/ccxt/issues/31126 : above 2^53 the float conversion rounded
    // order indices, and lighter's cancel/edit signs the index through parseToInt.
    //
    // Every assertion below has to hold byte-for-byte in all target languages, so the values stay
    // inside the range where a double is still exact. What the rounding fix buys in the languages with
    // exact integers (python, php, go, java, c#) cannot be asserted here: in JS the value 2^53 + 1 is
    // already 2^53 before parseToInt is called, so a shared test would only be checking the double.

    assert (exchange.parseToInt (0) === 0);
    assert (exchange.parseToInt (1) === 1);
    assert (exchange.parseToInt (-7) === -7);
    assert (exchange.parseToInt ('42') === 42);
    assert (exchange.parseToInt ('-42') === -42);
    assert (exchange.parseToInt ('0') === 0);

    // the safe integer boundary itself is exact in every language
    assert (exchange.parseToInt (2 ** 53) === 9007199254740992);
    assert (exchange.parseToInt ('9007199254740992') === 9007199254740992);
    assert (exchange.parseToInt (-(2 ** 53)) === -9007199254740992);

    // nothing here can assert the exact value above 2^53: a literal that large is already rounded in
    // the TS source, and the transpiler emits the rounded literal into every target language, so a
    // shared assertion would pin the bug instead of the fix. That is also why the bug survived, and it
    // is why the exactness was checked by hand against the generated python:
    // parse_to_int ('9007199254740993') returned 9007199254740993 after the change and 9007199254740992 before.

    // decimals keep the truncation they always had, including the negative side
    assert (exchange.parseToInt (1.9) === 1);
    assert (exchange.parseToInt (-1.9) === -1);
    assert (exchange.parseToInt ('1.9') === 1);
    assert (exchange.parseToInt ('0.5') === 0);
    assert (exchange.parseToInt (-0.5) === 0);
    assert (exchange.parseToInt (0.0000001) === 0);

    return true;

}

export default testParseToInt;