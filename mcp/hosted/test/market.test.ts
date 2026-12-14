import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness, callTool } from './helpers/harness.js';

// Market tools as the hosted profile serves them (tester feedback on the connector): limits,
// the paging hint of a server without params, and a "since" the venue did not honour.

const GENEROUS = { 'RATE_LIMIT_BURST': '100000', 'RATE_LIMIT_PER_MINUTE': '100000', 'MAX_CONCURRENT_REQUESTS': '1000' };
const BTC = { 'exchange': 'alpha', 'symbol': 'BTC/USDT' };
// the test venue's trade and first candle are at this time, whatever since it is given
const T0 = 1700000000000;

test ('market: a zero or negative limit is a validation error, not one level per side', async () => {
    const harness = await startHarness (GENEROUS);
    try {
        const before = harness.venue.upstreamCalls ();
        for (const [ tool, args ] of [
            [ 'get_orderbook', { ...BTC, 'limit': -5 } ],
            [ 'get_orderbook', { ...BTC, 'depth': 0 } ],
            [ 'get_ohlcv', { ...BTC, 'limit': -1 } ],
            [ 'get_trades', { ...BTC, 'limit': 0 } ],
            [ 'show_chart', { ...BTC, 'limit': -1 } ],
            [ 'show_orderbook', { ...BTC, 'limit': -5 } ],
            [ 'show_table', { 'exchange': 'alpha', 'data': 'trades', 'symbols': [ 'BTC/USDT' ], 'limit': 0 } ],
            [ 'search_markets', { 'exchange': 'alpha', 'limit': -1 } ],
        ] as Array<[ string, any ]>) {
            const { result } = await callTool (harness.url, tool, args);
            assert.equal (result.isError, true, tool + ' ' + JSON.stringify (args));
            assert.match (result.content[0].text, /Input validation error/, tool + ' ' + JSON.stringify (args));
        }
        assert.equal (harness.venue.upstreamCalls (), before, 'nothing reached the exchange');
    } finally {
        await harness.close ();
    }
});

test ('market: a limit over the max is reported in meta.limitClamped on every clamping tool', async () => {
    const harness = await startHarness (GENEROUS);
    try {
        for (const [ tool, args, requested, applied ] of [
            [ 'get_ohlcv', { ...BTC, 'limit': 1000 }, 1000, 500 ],
            [ 'get_orderbook', { ...BTC, 'limit': 500 }, 500, 100 ],
            [ 'get_trades', { ...BTC, 'limit': 1000 }, 1000, 200 ],
            [ 'show_chart', { ...BTC, 'limit': 1000 }, 1000, 500 ],
            [ 'show_orderbook', { ...BTC, 'limit': 500 }, 500, 100 ],
            [ 'show_table', { 'exchange': 'alpha', 'data': 'trades', 'symbols': [ 'BTC/USDT' ], 'limit': 1000 }, 1000, 200 ],
            [ 'search_markets', { 'exchange': 'alpha', 'limit': 500 }, 500, 100 ],
        ] as Array<[ string, any, number, number ]>) {
            const { envelope } = await callTool (harness.url, tool, args);
            assert.equal (envelope.ok, true, tool);
            assert.deepEqual (envelope.meta.limitClamped, { requested, applied }, tool);
            assert.match (envelope.meta.notice, new RegExp ('limit ' + requested + ' was clamped to ' + applied), tool);
        }
    } finally {
        await harness.close ();
    }
});

test ('market: the get_ohlcv paging hint names only inputs the hosted tool has (no params.until)', async () => {
    const harness = await startHarness (GENEROUS);
    try {
        const { envelope } = await callTool (harness.url, 'get_ohlcv', { ...BTC, 'limit': 5 });
        assert.equal (envelope.meta.hasMore, true);
        assert.match (envelope.meta.notice, /count hit the limit/);
        assert.doesNotMatch (envelope.meta.notice, /params/);
    } finally {
        await harness.close ();
    }
});

test ('market: get_trades says so when the venue returned trades from well after since', async () => {
    const harness = await startHarness (GENEROUS);
    try {
        const { envelope } = await callTool (harness.url, 'get_trades', { ...BTC, 'since': '2023-11-13T00:00:00Z' });
        assert.equal (envelope.ok, true);
        assert.match (envelope.meta.notice, /earliest trade returned is at 2023-11-14T22:13:20\.000Z, .* after the requested since \(2023-11-13T00:00:00\.000Z\): alpha did not return data from since/);
        const honoured = await callTool (harness.url, 'get_trades', { ...BTC, 'since': T0 - 1000 });
        assert.ok (honoured.envelope.meta.notice === null || !/since/.test (honoured.envelope.meta.notice));
    } finally {
        await harness.close ();
    }
});

test ('market: show_table serves its fixed datasets through the guard, cached, and nothing else', async () => {
    const harness = await startHarness (GENEROUS);
    try {
        const perp = { 'exchange': 'alpha', 'symbols': [ 'BTC/USDT:USDT' ] };
        const history = await callTool (harness.url, 'show_table', { ...perp, 'data': 'funding_rate_history' });
        assert.equal (history.envelope.ok, true);
        assert.equal (history.envelope.data.count, 2);
        const view = history.result.structuredContent;
        assert.equal (view.view, 'table');
        assert.deepEqual (view.columns.map ((column: any) => column.key), [ 'timestamp', 'fundingRate' ]);
        assert.deepEqual (view.rows, [ [ T0 + 28800000, -0.0002 ], [ T0, 0.0001 ] ]);
        await callTool (harness.url, 'show_table', { ...perp, 'data': 'funding_rate_history' });
        assert.equal (harness.venue.upstreamCalls ('fetchFundingRateHistory'), 1, 'an identical call is answered from the cache');
        for (const data of [ 'trades', 'funding_rates', 'open_interest_history' ]) {
            const { envelope } = await callTool (harness.url, 'show_table', { ...perp, data });
            assert.equal (envelope.ok, true, data);
            assert.ok (envelope.data.count > 0, data);
        }
        const before = harness.venue.upstreamCalls ();
        const unknown = await callTool (harness.url, 'show_table', { 'exchange': 'alpha', 'data': 'funding_rate_history', 'symbols': [ 'constructor' ] });
        assert.equal (unknown.envelope.error.code, 'BAD_SYMBOL');
        const frame = await callTool (harness.url, 'show_table', { ...perp, 'data': 'open_interest_history', 'timeframe': '1h/../x' });
        assert.equal (frame.envelope.error.code, 'BAD_TIMEFRAME');
        for (const args of [ { ...perp, 'data': 'fetchBalance' }, { ...perp, 'data': 'trades', 'params': { 'x': 1 } }, { ...perp, 'data': 'trades', 'prediction': true } ]) {
            const { result } = await callTool (harness.url, 'show_table', args);
            assert.equal (result.isError, true, JSON.stringify (args));
            assert.match (result.content[0].text, /Input validation error/, JSON.stringify (args));
        }
        assert.equal (harness.venue.upstreamCalls (), before, 'nothing reached the exchange');
    } finally {
        await harness.close ();
    }
});

test ('market: ccxt ids for a part of a served exchange resolve to it (binanceusdm, coinbaseexchange)', async () => {
    const harness = await startHarness (GENEROUS, { 'ids': [ 'binance', 'coinbase' ] });
    try {
        const usdm = await callTool (harness.url, 'get_tickers', { 'exchange': 'binanceusdm', 'symbol': 'BTC/USDT:USDT' });
        assert.equal (usdm.envelope.ok, true, JSON.stringify (usdm.envelope));
        assert.equal (usdm.envelope.meta.exchange, 'binance');
        const call = harness.venue.control.calls.at (-1)!;
        assert.equal (call.exchange, 'binance');
        assert.equal (call.defaultType, 'swap', 'binanceusdm means the USD-M perpetuals');
        // a marketType the caller gave wins over the alias's
        await callTool (harness.url, 'get_tickers', { 'exchange': 'binanceusdm', 'symbol': 'BTC/USDT', 'marketType': 'spot' });
        assert.equal (harness.venue.control.calls.at (-1)!.defaultType, 'spot');
        const pro = await callTool (harness.url, 'get_tickers', { 'exchange': 'coinbaseexchange', 'symbol': 'BTC/USDT' });
        assert.equal (pro.envelope.ok, true);
        assert.equal (pro.envelope.meta.exchange, 'coinbase');
        assert.equal (harness.venue.control.calls.at (-1)!.defaultType, undefined);
        const described = await callTool (harness.url, 'describe_exchange', { 'exchange': 'coinbaseadvanced' });
        assert.equal (described.envelope.data.id, 'coinbase');
        assert.equal (harness.telemetry.summaries.at (-1)!.exchange, 'coinbaseadvanced', 'the request summary keeps the id the caller asked for');
    } finally {
        await harness.close ();
    }
});

test ('market: an alias of an exchange this server does not serve stays unknown', async () => {
    const harness = await startHarness (GENEROUS);
    try {
        const { envelope } = await callTool (harness.url, 'get_tickers', { 'exchange': 'binanceusdm', 'symbol': 'BTC/USDT:USDT' });
        assert.equal (envelope.error.code, 'UNKNOWN_EXCHANGE');
    } finally {
        await harness.close ();
    }
});
