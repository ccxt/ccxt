import assert from 'assert';
import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testClone () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const obj1 = {
        'a': 1, 'b': [ 1, 2, 3 ], 'c': [ { 'test1': 1, 'test2': 1 } ], 'd': undefined, 'e': 'not_undefined', 'other1': 'x',
        'sub': { 'a': 1, 'b': [ 1, 2 ], 'c': [ { 'test1': 1, 'test2': 2 } ], 'd': undefined, 'e': 'not_undefined', 'other1': 'x' },
    };
    const obj2 = {
        'a': 2, 'b': [ 3, 4 ], 'c': [ { 'test1': 2, 'test3': 3 } ], 'd': 'not_undefined', 'e': undefined, 'other2': 'y',
        'sub': { 'a': 2, 'b': [ 3, 4 ], 'c': [ { 'test1': 2, 'test3': 3 } ], 'd': 'not_undefined', 'e': undefined, 'other2': 'y' },
    };
    const compareTo = {
        'a': 2, 'b': [ 3, 4 ], 'c': [ { 'test1': 2, 'test3': 3 } ], 'd': 'not_undefined', 'e': undefined, 'other1': 'x',
        'sub': { 'a': 2, 'b': [ 3, 4 ], 'c': [ { 'test1': 2, 'test3': 3 } ], 'd': 'not_undefined', 'e': undefined, 'other1': 'x', 'other2': 'y' },
        'other2': 'y',
    };
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testDeepExtend', exchange.deepExtend (obj1, obj2), compareTo);
    // A: shallow-object clone immutability
    const simpleOrig = { 'x': 1, 'y': 'hello', 'z': undefined };
    const simpleClone = exchange.clone (simpleOrig);
    assert (simpleClone['x'] === 1 && simpleClone['y'] === 'hello' && simpleClone['z'] === undefined);
    simpleClone['x'] = 999;
    simpleClone['y'] = 'mutated';
    assert (simpleOrig['x'] === 1 && simpleOrig['y'] === 'hello');
    simpleOrig['x'] = 42;
    assert (simpleClone['x'] === 999);
    // B: nested object top-level scalar independence
    const nestedOrig = { 'top': 'original', 'arr': [ 10, 20, 30 ], 'sub': { 'inner': 'original' } };
    const nestedClone = exchange.clone (nestedOrig);
    nestedClone['top'] = 'cloned';
    assert (nestedOrig['top'] === 'original' && nestedClone['top'] === 'cloned');
    nestedOrig['top'] = 'changed_orig';
    assert (nestedClone['top'] === 'cloned');
    // C: cloning empty object
    const emptyClone = exchange.clone ({});
    assert (Object.keys (emptyClone).length === 0);
    emptyClone['newKey'] = 'injected';
    assert (emptyClone['newKey'] === 'injected');
    // D: cloning object with undefined values preserves keys
    const withUndef = { 'present': 'yes', 'absent': undefined };
    const undefClone = exchange.clone (withUndef);
    assert (('present' in undefClone) && undefClone['present'] === 'yes' && ('absent' in undefClone) && undefClone['absent'] === undefined);
    undefClone['present'] = 'no';
    assert (withUndef['present'] === 'yes');
    // E: multi-step clone -> mutate -> re-clone
    const masterOrig = { 'a': 1, 'b': 2, 'c': 3 };
    const clone1 = exchange.clone (masterOrig);
    clone1['a'] = 100;
    clone1['d'] = 999;
    assert (masterOrig['a'] === 1 && !('d' in masterOrig));
    const clone2 = exchange.clone (masterOrig);
    assert (clone2['a'] === 1 && !('d' in clone2));
    clone2['b'] = 200;
    assert (clone1['b'] === 2 && masterOrig['b'] === 2);
}

export default testClone;
