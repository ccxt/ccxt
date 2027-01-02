import assert from 'assert';
import ccxt from '../../../ccxt.js';
import { ROUND_DOWN, ROUND_UP } from '../../base/functions/number.js';

function testRoundTimeframe () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const testDate = exchange.parse8601 ('2019-08-12 13:22:08');
    const calendarDate = exchange.parse8601 ('2026-09-02T00:00:00Z');
    const preEpochDate = exchange.parse8601 ('1960-06-15T00:00:00Z');
    if (testDate === undefined || calendarDate === undefined || preEpochDate === undefined) {
        return;
    }
    const downCases: any[] = [
        [ '5m', testDate, '2019-08-12 13:20:00' ], [ '10m', testDate, '2019-08-12 13:20:00' ], [ '30m', testDate, '2019-08-12 13:00:00' ],
        [ '1d', testDate, '2019-08-12 00:00:00' ], [ '1w', calendarDate, '2026-08-31T00:00:00Z' ], [ '1M', calendarDate, '2026-09-01T00:00:00Z' ],
        [ '1y', calendarDate, '2026-01-01T00:00:00Z' ], [ '2w', calendarDate, '2026-08-31T00:00:00Z' ], [ '3M', calendarDate, '2026-07-01T00:00:00Z' ],
        [ '2w', preEpochDate, '1960-06-06T00:00:00Z' ],
    ];
    for (let i = 0; i < downCases.length; i++) {
        assert (exchange.roundTimeframe (downCases[i][0], downCases[i][1], ROUND_DOWN) === exchange.parse8601 (downCases[i][2]));
    }
    const upCases: any[] = [
        [ '5m', testDate, '2019-08-12 13:25:00' ], [ '10m', testDate, '2019-08-12 13:30:00' ], [ '30m', testDate, '2019-08-12 13:30:00' ],
        [ '1h', testDate, '2019-08-12 14:00:00' ], [ '1d', testDate, '2019-08-13 00:00:00' ], [ '1w', calendarDate, '2026-09-07T00:00:00Z' ],
        [ '1M', calendarDate, '2026-10-01T00:00:00Z' ], [ '1y', calendarDate, '2027-01-01T00:00:00Z' ], [ '2w', calendarDate, '2026-09-14T00:00:00Z' ],
        [ '3M', calendarDate, '2026-10-01T00:00:00Z' ], [ '2w', preEpochDate, '1960-06-20T00:00:00Z' ],
    ];
    for (let i = 0; i < upCases.length; i++) {
        assert (exchange.roundTimeframe (upCases[i][0], upCases[i][1], ROUND_UP) === exchange.parse8601 (upCases[i][2]));
    }
}

function testParseTimeframe () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const cases: any[] = [ [ '1m', 60 ], [ '5m', 300 ], [ '1h', 3600 ], [ '1d', 86400 ], [ '1w', 604800 ], [ '1M', 2592000 ], [ '1y', 31536000 ] ];
    for (let i = 0; i < cases.length; i++) {
        assert (exchange.parseTimeframe (cases[i][0]) === cases[i][1]);
    }
}

function testTimeframes () {
    testRoundTimeframe ();
    testParseTimeframe ();
}

export default testTimeframes;
