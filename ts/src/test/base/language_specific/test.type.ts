//@ts-nocheck
import { functions } from '../../../../ccxt.js';
import { equal, ok } from 'assert';

const { asFloat, asInteger, safeFloat, safeInteger, safeIntegerProduct, safeTimestamp, safeValue } = functions;

function testSafeFloatSafeInteger () {
    const $default = {};
    const fns = { safeFloat, safeInteger };
    for (const fn of [ 'safeFloat', 'safeInteger' ]) {
        for (const v of [ false, true, [], [ 0 ], [ 1 ], {}, null, undefined ]) {
            equal (fns[fn] ({ 'x': v }, 'x', $default), $default);
        }
        for (const v of [ Number.NaN, Number.POSITIVE_INFINITY, null, '' ]) {
            equal (fns[fn] ({ 'x': v }, 'x'), undefined);
        }
        for (const [ v, exp ] of [ [ '1.0', 1.0 ], [ '-1.0', -1.0 ], [ 1.0, 1.0 ], [ 0, 0 ] ]) {
            equal (fns[fn] ({ 'x': v }, 'x'), exp);
        }
        equal (fns[fn] ({ 'x': '' }, 'x', 0), 0);
        equal (fns[fn] ({}, 'x'), undefined);
        equal (fns[fn] ({}, 'x', 0), 0);
    }
    equal (safeFloat ({ 'x': 1.59999999 }, 'x'), 1.59999999);
    equal (safeInteger ({ 'x': 1.59999999 }, 'x'), 1);
}

function testAsFloatAsInteger () {
    for (const [ v, exp ] of [ [ 1.5, 1.5 ], [ 0, 0 ], [ -0.5, -0.5 ], [ 1e3, 1000 ], [ '1.5', 1.5 ], [ '1.5abc', 1.5 ], [ '0', 0 ], [ '1e3', 1000 ] ]) {
        equal (asFloat (v), exp);
    }
    for (const [ v, exp ] of [ [ 1.9, 1 ], [ -1.9, -1 ], [ 0, 0 ], [ '1.9', 1 ], [ '-1.9', -1 ], [ '1e3', 1000 ] ]) {
        equal (asInteger (v), exp);
    }
    ok (Object.is (asFloat (-0), -0) && Object.is (asInteger (-0), -0) && Object.is (asFloat ('-0'), -0));
    for (const bad of [ Number.POSITIVE_INFINITY, Number.NaN, '', true, null, undefined, [] ]) {
        ok (Number.isNaN (asFloat (bad)) && Number.isNaN (asInteger (bad)));
    }
    ok (Number.isNaN (asFloat ([ 0 ])));
}

function testSafeTimestampSafeIntegerProduct () {
    for (const [ v, exp ] of [ [ 1.5, 1500 ], [ '1.5', 1500 ], [ -0.9, -900 ], [ 1, 1000 ], [ 1e308, undefined ] ]) {
        equal (safeTimestamp ({ 'x': v }, 'x'), exp);
    }
    for (const v of [ 'abc', 1e308, -1e308 ]) {
        equal (safeTimestamp ({ 'x': v }, 'x', 42), 42);
    }
    for (const [ v, f, exp ] of [ [ 2.5, 100, 250 ], [ '-2.5', 100, -250 ], [ 1.005, 100, 100 ], [ -1.005, 100, -100 ], [ 1e18, 1000, 1e21 ], [ 0.5, 0.000001, 0 ], [ 1e308, 10, undefined ] ]) {
        equal (safeIntegerProduct ({ 'x': v }, 'x', f), exp);
    }
    for (const [ v, f ] of [ [ 'abc', 100 ], [ 1e308, 10 ], [ -1e308, 10 ], [ '1e308', 10 ] ]) {
        equal (safeIntegerProduct ({ 'x': v }, 'x', f, 42), 42);
    }
}

function testSafeValue () {
    equal (safeValue ({}, 'foo'), undefined);
    equal (safeValue ({}, 'foo', 'bar'), 'bar');
    equal (safeValue ({ 'foo': 'bar' }, 'foo'), 'bar');
    equal (safeValue ({ 'foo': '' }, 'foo'), undefined);
    equal (safeValue ({ 'foo': 0 }, 'foo'), 0);
}

export default function testTypeAll () {
    testSafeFloatSafeInteger ();
    testAsFloatAsInteger ();
    testSafeTimestampSafeIntegerProduct ();
    testSafeValue ();
}
