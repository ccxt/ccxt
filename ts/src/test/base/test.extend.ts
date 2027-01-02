import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testExtend () {
    const exchange = new ccxt.Exchange ({ 'id': 'regirock' });
    const obj1 = {
        'a': 1, 'b': [ 1, 2 ], 'c': [ { 'test1': 1, 'test2': 1 } ], 'd': undefined, 'e': 'not_undefined', 'other1': 'x',
        'sub': { 'a': 1, 'b': [ 1, 2 ], 'c': [ { 'test1': 1, 'test2': 2 } ], 'd': undefined, 'e': 'not_undefined', 'other1': 'x' },
    };
    const obj2 = {
        'a': 2, 'b': [ 3, 4 ], 'c': [ { 'test1': 2, 'test3': 3 } ], 'd': 'not_undefined', 'e': undefined, 'other2': 'y',
        'sub': { 'a': 2, 'b': [ 3, 4 ], 'c': [ { 'test1': 2, 'test3': 3 } ], 'd': 'not_undefined', 'e': undefined, 'other2': 'y' },
    };
    const obj1SnapshotB0 = exchange.safeList (obj1, 'b', [])[0];
    const obj2SnapshotB0 = exchange.safeList (obj2, 'b', [])[0];
    // test 1: basic extend & source immutability
    const extended = exchange.extend (obj1, obj2);
    const extendedB = exchange.safeList (extended, 'b', []);
    const extendedC0 = exchange.safeDict (exchange.safeList (extended, 'c', []), 0, {});
    assert (extended['a'] === 2 && extendedB[0] === 3 && extendedB[1] === 4);
    assert (extendedC0['test1'] === 2 && !('test2' in extendedC0) && extendedC0['test3'] === 3);
    assert (extended['d'] === 'not_undefined' && extended['e'] === undefined && extended['other1'] === 'x' && extended['other2'] === 'y' && ('sub' in extended));
    assert (obj1['a'] === 1 && exchange.safeList (obj1, 'b', [])[0] === obj1SnapshotB0 && obj1['other1'] === 'x');
    assert (obj2['a'] === 2 && exchange.safeList (obj2, 'b', [])[0] === obj2SnapshotB0 && obj2['other2'] === 'y');
    // test 2: multi-step extend & first-result immutability
    const obj3 = { 'a': 3, 'b': [ 5, 6 ], 'c': [ { 'test1': 3, 'test4': 4 } ], 'd': 'step3', 'e': 'back_to_string', 'other3': 'z' };
    const extended2 = exchange.extend (extended, obj3);
    const extended2B = exchange.safeList (extended2, 'b', []);
    const extended2C0 = exchange.safeDict (exchange.safeList (extended2, 'c', []), 0, {});
    assert (extended2['a'] === 3 && extended2B[0] === 5 && extended2B[1] === 6);
    assert (extended2C0['test1'] === 3 && !('test2' in extended2C0) && !('test3' in extended2C0) && extended2C0['test4'] === 4);
    assert (extended2['d'] === 'step3' && extended2['e'] === 'back_to_string' && extended2['other1'] === 'x' && extended2['other2'] === 'y' && extended2['other3'] === 'z');
    assert (extended['a'] === 2 && exchange.safeList (extended, 'b', [])[0] === 3 && !('other3' in extended));
    // test 3: chained extend on same base object
    const base = { 'x': 0, 'keep': 'yes' };
    const r1 = exchange.extend (base, { 'x': 1, 'p1': true });
    const r2 = exchange.extend (r1, { 'x': 2, 'p2': true });
    const r3 = exchange.extend (r2, { 'x': 3, 'p3': true });
    assert (r3['x'] === 3 && r3['keep'] === 'yes' && r3['p1'] === true && r3['p2'] === true && r3['p3'] === true);
    assert (base['x'] === 0 && r1['x'] === 1 && r2['x'] === 2 && !('p3' in r1) && !('p2' in base));
    // test 4: extend merges undefined keys without mutating source
    const withValues = { 'keep1': 'A', 'keep2': 'B' };
    const extUndef = exchange.extend (withValues, { 'keep1': undefined, 'keep2': undefined, 'newKey': 'C' });
    assert (extUndef['keep1'] === undefined && extUndef['keep2'] === undefined && extUndef['newKey'] === 'C');
    assert (withValues['keep1'] === 'A' && withValues['keep2'] === 'B');
}

export default testExtend;
