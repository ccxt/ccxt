// AUTO_TRANSPILE_ENABLED




import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testSafeLedgerEntry () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleexchange',
    });

    // the unified amount is absolute and direction carries the sign, so an
    // outgoing entry of 5 ending at 10 started at 15, not at 5
    const outAfter = exchange.safeLedgerEntry ({
        'direction': 'out',
        'amount': '5',
        'after': '10',
    });
    assert (exchange.safeNumber (outAfter, 'before') === exchange.parseNumber ('15'));

    const inAfter = exchange.safeLedgerEntry ({
        'direction': 'in',
        'amount': '5',
        'after': '10',
    });
    assert (exchange.safeNumber (inAfter, 'before') === exchange.parseNumber ('5'));

    const outBefore = exchange.safeLedgerEntry ({
        'direction': 'out',
        'amount': '5',
        'before': '10',
    });
    assert (exchange.safeNumber (outBefore, 'after') === exchange.parseNumber ('5'));

    const inBefore = exchange.safeLedgerEntry ({
        'direction': 'in',
        'amount': '5',
        'before': '10',
    });
    assert (exchange.safeNumber (inBefore, 'after') === exchange.parseNumber ('15'));

    // a few exchanges still pass a signed amount with the direction, the
    // derived balance must not flip sign twice for them
    const signedOut = exchange.safeLedgerEntry ({
        'direction': 'out',
        'amount': '-5',
        'after': '10',
    });
    assert (exchange.safeNumber (signedOut, 'before') === exchange.parseNumber ('15'));

    // without a direction the signed amount is the balance change as before,
    // and the direction is then derived from before and after
    const signedNoDirection = exchange.safeLedgerEntry ({
        'amount': '-5',
        'after': '10',
    });
    assert (exchange.safeNumber (signedNoDirection, 'before') === exchange.parseNumber ('15'));
    assert (exchange.safeString (signedNoDirection, 'direction') === 'out');
}

export default testSafeLedgerEntry;
