import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testIso8601 () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    // year 1970-9999 range where every port agrees byte-for-byte
    const valid: any[] = [
        [ 514862627000, '1986-04-26T01:23:47.000Z' ], [ 514862627559, '1986-04-26T01:23:47.559Z' ], [ 514862627062, '1986-04-26T01:23:47.062Z' ],
        [ 0, '1970-01-01T00:00:00.000Z' ], [ 1, '1970-01-01T00:00:00.001Z' ], [ 1000, '1970-01-01T00:00:01.000Z' ],
        [ 1001, '1970-01-01T00:00:01.001Z' ], [ 86399999, '1970-01-01T23:59:59.999Z' ], [ 86400000, '1970-01-02T00:00:00.000Z' ],
        [ 1755432123005, '2025-08-17T12:02:03.005Z' ], [ 1755432123050, '2025-08-17T12:02:03.050Z' ], [ 1755432123099, '2025-08-17T12:02:03.099Z' ],
        [ 1755432123500, '2025-08-17T12:02:03.500Z' ], [ 1755432123999, '2025-08-17T12:02:03.999Z' ],
        [ 1704067199999, '2023-12-31T23:59:59.999Z' ], [ 1704067200000, '2024-01-01T00:00:00.000Z' ],
        [ 1735689599999, '2024-12-31T23:59:59.999Z' ], [ 1735689600000, '2025-01-01T00:00:00.000Z' ],
        [ 1706702400000, '2024-01-31T12:00:00.000Z' ], [ 1706788800000, '2024-02-01T12:00:00.000Z' ],
        [ 1677585600000, '2023-02-28T12:00:00.000Z' ], [ 1677672000000, '2023-03-01T12:00:00.000Z' ],
        [ 1714521599999, '2024-04-30T23:59:59.999Z' ], [ 1714521600000, '2024-05-01T00:00:00.000Z' ],
        [ 68169600000, '1972-02-29T00:00:00.000Z' ], [ 1709164799999, '2024-02-28T23:59:59.999Z' ], [ 1709164800000, '2024-02-29T00:00:00.000Z' ],
        [ 1709251199999, '2024-02-29T23:59:59.999Z' ], [ 1709251200000, '2024-03-01T00:00:00.000Z' ],
        [ 951782400000, '2000-02-29T00:00:00.000Z' ], [ 951868800000, '2000-03-01T00:00:00.000Z' ],
        [ 4107499200000, '2100-02-28T12:00:00.000Z' ], [ 4107585600000, '2100-03-01T12:00:00.000Z' ],
        [ '1755432123456', '2025-08-17T12:02:03.456Z' ], [ 514862627559.9, '1986-04-26T01:23:47.559Z' ], [ 253402300799999, '9999-12-31T23:59:59.999Z' ],
    ];
    for (let i = 0; i < valid.length; i++) {
        assert (exchange.iso8601 (valid[i][0]) === valid[i][1]);
    }
    const invalid: any[] = [ -1, undefined, '', 'a', {}, '123abc', 8640000000000001, 1e300 ];
    for (let i = 0; i < invalid.length; i++) {
        assert (exchange.iso8601 (invalid[i]) === undefined);
    }
}

function testParse8601 () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const valid: any[] = [
        [ '1986-04-26T01:23:47.000Z', 514862627000 ], [ '1986-04-26T01:23:47.559Z', 514862627559 ],
        [ '1986-04-26T01:23:47.062Z', 514862627062 ], [ '1986-04-26T01:23:47.06Z', 514862627060 ],
        [ '1986-04-26T01:23:47.6Z', 514862627600 ], [ '1986-04-26T01:23:47.559-04:00', 514877027559 ],
        [ '1986-04-26T01:23:47.559+00:00', 514862627559 ],
    ];
    for (let i = 0; i < valid.length; i++) {
        assert (exchange.parse8601 (valid[i][0]) === valid[i][1]);
    }
    const invalid: any[] = [ '1977-13-13T00:00:00.000Z', '1986-04-26T25:71:47.000Z', '3333', 'Sr90', '', undefined, {}, 33 ];
    for (let i = 0; i < invalid.length; i++) {
        assert (exchange.parse8601 (invalid[i]) === undefined);
    }
}

function testParseDate () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.parseDate ('1986-04-26 00:00:00') === 514857600000);
    assert (exchange.parseDate ('1986-04-26T01:23:47.000Z') === 514862627000);
    assert (exchange.parseDate ('1986-13-13 00:00:00') === undefined);
}

function testClocks () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const us = exchange.microseconds ();
    const usStr: string = us.toString ();
    assert (us > 0 && usStr.length === 16);
    const ms = exchange.milliseconds ();
    const msStr: string = ms.toString ();
    assert (ms > 0 && msStr.length === 13);
    const sec = exchange.seconds ();
    const secStr: string = sec.toString ();
    assert (sec > 0 && secStr.length === 10);
}

function testConvertExpireDate () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.convertExpireDate ('260503') === '2026-05-03T00:00:00.000Z');
    assert (exchange.convertExpireDate ('240426') === '2024-04-26T00:00:00.000Z');
    assert (exchange.parse8601 (exchange.convertExpireDate ('260503')) === 1777766400000);
    assert (exchange.parse8601 ('2026-05-03T00:00:00Z') === exchange.parse8601 (exchange.convertExpireDate ('260503')));
    assert (exchange.convertExpireDate ('260503') === exchange.iso8601 (exchange.parse8601 (exchange.convertExpireDate ('260503'))));
    assert (exchange.convertExpireDate (undefined) === undefined);
}

function testYmdFormats () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const nowMs = exchange.milliseconds ();
    const testMs = nowMs - nowMs + 1750123456789; // 2025-06-17T01:24:16.789Z, typed like a clock reading
    // @SKIP_START_GO
    const endOfDayMs = nowMs - nowMs + 1750204799999; // 2025-06-17T23:59:59.999Z
    assert (exchange.ymd (testMs, '_') === '2025_06_17');
    assert (exchange.ymd (endOfDayMs, '_') === '2025_06_17');
    assert (exchange.ymdhms (testMs, '_') === '2025-06-17_01:24:16');
    assert (exchange.ymdhms (endOfDayMs) === '2025-06-17 23:59:59');
    // @SKIP_END_GO
    assert (exchange.yymmdd (testMs, '_') === '25_06_17');
    const curYy: string = exchange.yymmdd (nowMs);
    assert (curYy.length === 6);
    const curYyInt = exchange.parseToInt (curYy);
    assert (curYyInt > 260000 && curYyInt < 360000);
    assert (exchange.yyyymmdd (testMs, '_') === '2025_06_17');
    const curYyyy: string = exchange.yyyymmdd (nowMs);
    assert (curYyyy.length === 10);
    const curYyyyInt = exchange.parseToInt ((curYyyy.replace ('-', '')).replace ('-', ''));
    assert (curYyyyInt > 20260000 && curYyyyInt < 20360000);
}

function testDatetime () {
    testIso8601 ();
    testParse8601 ();
    testParseDate ();
    testClocks ();
    testYmdFormats ();
    testConvertExpireDate ();
}

export default testDatetime;
