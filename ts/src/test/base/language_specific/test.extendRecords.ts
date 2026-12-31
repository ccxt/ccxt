// @ts-nocheck

import assert from 'assert';
import ccxt from '../../../../ccxt.js';

// a record of 30 keys, the size at which extend and deepExtend copy with object spread, see functions/generic.ts
function record (extra = {}) {
    const result = { 'info': { 'raw': true }, '7': 'integer key', 'nothing': undefined, 'empty': null };
    for (let i = 0; i < 26; i++) {
        result['key' + i.toString ()] = i;
    }
    return Object.assign (result, extra);
}

function testExtendRecords () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const symbol = Symbol ('symbol');
    const nested = { 'old': 1 };
    for (const method of [ 'extend', 'deepExtend' ]) {
        const first = Object.freeze (record ({ nested }));
        const second = Object.freeze ({ 'key3': 'new', 'added': [ 1 ], '5': 0, 'key4': undefined });
        const result = exchange[method] (first, second);
        // key order, values, shared nested values, untouched inputs, writable result
        assert.deepStrictEqual (Object.keys (result), [ '5', '7' ].concat (Object.keys (first).slice (1), [ 'added' ]));
        assert (result['key3'] === 'new' && result['key4'] === undefined && result['key5'] === 5 && result['empty'] === null);
        assert (result['info'] === first['info'] && result['nested'] === nested && result['added'] === second['added']);
        assert (first['key3'] === 3 && !('added' in first));
        result['later'] = 1;
        delete result['key0'];
        assert (result['later'] === 1 && !('key0' in result) && first['key0'] === 0);
        // an own '__proto__' key sets the prototype instead of becoming a key
        for (const args of [ [ record (), JSON.parse ('{"__proto__":{"x":1}}') ], [ Object.defineProperty (record (), '__proto__', { 'value': { 'x': 1 }, 'enumerable': true }), {} ] ]) {
            const polluted = exchange[method] (...args);
            assert (!Object.hasOwn (polluted, '__proto__') && polluted['x'] === 1 && Object.keys (polluted).length === 30, method);
        }
        // getters become values and are read once
        let reads = 0;
        const withGetter = Object.defineProperty (record (), 'got', { 'enumerable': true, 'get': () => ++reads });
        assert.deepStrictEqual (Object.getOwnPropertyDescriptor (exchange[method] (withGetter, {}), 'got'), { 'value': 1, 'writable': true, 'enumerable': true, 'configurable': true });
        // extend copies symbols and skips inherited keys, deepExtend does the opposite
        assert ((symbol in exchange[method] (record ({ [symbol]: 1 }), {})) === (method === 'extend'), method);
        const inherited = Object.assign (Object.create ({ 'parent': 1 }), record ());
        assert (Object.hasOwn (exchange[method] (inherited, {}), 'parent') === (method === 'deepExtend'), method);
    }
    // class instances and null prototypes are copied to plain objects
    class Row {}
    assert (Object.getPrototypeOf (exchange.extend (Object.assign (new Row (), record ()), {})) === Object.prototype);
    assert (Object.getPrototypeOf (exchange.extend (Object.assign (Object.create (null), record ()), {})) === Object.prototype);
    // one and three arguments
    assert.deepStrictEqual (exchange.extend (record ()), record ());
    assert.deepStrictEqual (exchange.extend (record (), { 'a': 1 }, { 'b': 2 }), record ({ 'a': 1, 'b': 2 }));
    // arguments that are not objects
    assert.deepStrictEqual (exchange.extend (record (), undefined), record ());
    assert.deepStrictEqual (exchange.extend (null, record ()), record ());
    assert.deepStrictEqual (exchange.extend (record (), 'ab'), record ({ '0': 'a', '1': 'b' }));
    assert (exchange.deepExtend (record (), undefined) === undefined);
    // the first argument is not changed when nested values are merged
    const merged = exchange.deepExtend (record ({ nested }), { 'nested': { 'fresh': 2 } });
    assert.deepStrictEqual (merged['nested'], { 'old': 1, 'fresh': 2 });
    assert.deepStrictEqual (nested, { 'old': 1 });
}

export default testExtendRecords;
