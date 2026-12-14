import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callRaw, connect, connectUi, T0 } from '../helpers/ui-client.js';

// MCP Apps end to end, against a real client <-> server pair on the fake ccxt (see
// test/helpers/ui-client.ts). show_table: the generic table of list-shaped public data.

const SWAP = 'BTC/USDT:USDT';

test ('show_table: funding rate history is a newest-first table, and the model gets the latest rows', async () => {
    const client = await connectUi ();
    const { result, envelope, structured } = await callRaw (client, 'show_table', { 'exchange': 'fakex', 'data': 'funding_rate_history', 'symbols': [ SWAP ], 'since': T0, 'limit': 30 });
    assert.notEqual (result.isError, true);
    assert.equal (structured.view, 'table');
    assert.equal (structured.ui, 'displayed');
    assert.equal (structured.title, 'Funding rate history');
    assert.deepEqual (structured.symbols, [ SWAP ]);
    assert.deepEqual (structured.columns, [ { 'key': 'timestamp', 'label': 'Time', 'kind': 'time' }, { 'key': 'fundingRate', 'label': 'Funding rate', 'kind': 'rate' } ]);
    assert.equal (structured.rows.length, 30);
    assert.deepEqual (structured.rows[0], [ T0 + 29 * 28800000, -0.00005 ]);
    assert.deepEqual (structured.rows[29], [ T0, 0.0001 ]);
    assert.equal (envelope.ok, true);
    assert.equal (envelope.meta.ui, 'displayed');
    assert.equal (envelope.data.count, 30);
    assert.equal (envelope.data.rows.length, 10, 'the summary carries the ten most recent rows');
    assert.deepEqual (envelope.data.rows[0], { 'datetime': new Date (T0 + 29 * 28800000).toISOString (), 'fundingRate': -0.00005 });
    assert.equal (envelope.data.from, new Date (T0).toISOString ());
    assert.deepEqual (structured.summary, envelope.data);
    assert.ok (!JSON.stringify (structured).includes ('raw'), 'the exchange info payload never reaches the view');
    await client.close ();
});

test ('show_table: every dataset answers, with the columns the exchange has values for', async () => {
    const client = await connectUi ();
    const cases: [ string, string[], string[] ][] = [
        [ 'trades', [ 'BTC/USDT' ], [ 'timestamp', 'side', 'price', 'amount', 'cost' ] ],
        [ 'funding_rates', [ SWAP, 'ETH/USDT:USDT' ], [ 'symbol', 'fundingRate', 'fundingTimestamp', 'markPrice', 'indexPrice', 'interval' ] ],
        [ 'funding_rates', [ SWAP ], [ 'symbol', 'fundingRate' ] ],
        [ 'funding_rate_history', [ SWAP ], [ 'timestamp', 'fundingRate' ] ],
        [ 'open_interest', [ SWAP, 'ETH/USDT:USDT' ], [ 'symbol', 'openInterestAmount', 'openInterestValue', 'timestamp' ] ],
        [ 'open_interest_history', [ SWAP ], [ 'timestamp', 'openInterestAmount', 'openInterestValue' ] ],
    ];
    for (const [ data, symbols, keys ] of cases) {
        const { result, structured } = await callRaw (client, 'show_table', { 'exchange': 'fakex', data, symbols });
        assert.notEqual (result.isError, true, data);
        assert.deepEqual (structured.columns.map ((column: any) => column.key), keys, data);
        assert.ok (structured.rows.length > 0, data);
        for (const row of structured.rows) {
            assert.equal (row.length, keys.length, data);
        }
    }
    const history = await callRaw (client, 'show_table', { 'exchange': 'fakex', 'data': 'open_interest_history', 'symbols': [ SWAP ], 'timeframe': '4h' });
    assert.equal (history.structured.timeframe, '4h');
    assert.equal (history.structured.limit, 50);
    await client.close ();
});

test ('show_table: symbols without data are named, and the limit is clamped and reported', async () => {
    const client = await connectUi ();
    const rates = await callRaw (client, 'show_table', { 'exchange': 'fakex', 'data': 'funding_rates', 'symbols': [ SWAP, 'NOPE/USDT:USDT', SWAP ] });
    assert.deepEqual (rates.structured.symbols, [ SWAP, 'NOPE/USDT:USDT' ]);
    assert.deepEqual (rates.structured.missing, [ 'NOPE/USDT:USDT' ]);
    assert.deepEqual (rates.envelope.meta.missing, [ 'NOPE/USDT:USDT' ]);
    assert.match (rates.envelope.meta.notice, /no data was returned for: NOPE\/USDT:USDT/);
    assert.equal (rates.structured.rows.length, 1);
    const clamped = await callRaw (client, 'show_table', { 'exchange': 'fakex', 'data': 'funding_rate_history', 'symbols': [ SWAP ], 'limit': 5000 });
    assert.deepEqual (clamped.envelope.meta.limitClamped, { 'requested': 5000, 'applied': 200 });
    assert.equal (clamped.structured.rows.length, 200);
    await client.close ();
});

test ('show_table: a since the exchange rejects falls back to the most recent rows, and says so', async () => {
    const client = await connectUi ();
    const old = '2023-01-01T00:00:00Z';
    const { result, envelope, structured } = await callRaw (client, 'show_table', { 'exchange': 'fakex', 'data': 'open_interest_history', 'symbols': [ SWAP ], 'since': old, 'limit': 5 });
    assert.notEqual (result.isError, true);
    assert.equal (structured.rows.length, 5);
    assert.deepEqual (structured.rows[4], [ T0, 1000, 1000 * 50000 ], 'the rows fakex serves without a since');
    assert.match (envelope.meta.notice, /fakex rejected the requested since \(2023-01-01T00:00:00\.000Z\) for open_interest_history/);
    assert.doesNotMatch (envelope.meta.notice, /did not return data from since —/, 'one notice about since, not two');
    // a since inside the window is passed through untouched
    const recent = await callRaw (client, 'show_table', { 'exchange': 'fakex', 'data': 'open_interest_history', 'symbols': [ SWAP ], 'since': T0, 'limit': 5 });
    assert.equal (recent.structured.rows[4][0], T0);
    assert.doesNotMatch (String (recent.envelope.meta.notice ?? ''), /rejected the requested since/);
    await client.close ();
});

test ('show_table: bad requests are plain errors that never reach the exchange', async () => {
    const client = await connectUi ();
    const code = async (args: any): Promise<string> => {
        const result: any = await client.callTool ({ 'name': 'show_table', 'arguments': { 'exchange': 'fakex', ...args } });
        assert.equal (result.isError, true, JSON.stringify (args));
        assert.equal (result.structuredContent, undefined);
        return JSON.parse (result.content[0].text).error?.code;
    };
    assert.equal (await code ({ 'data': 'trades', 'symbols': [ 'BTC/USDT', 'ETH/USDT' ] }), 'BAD_REQUEST');
    assert.equal (await code ({ 'data': 'open_interest_history', 'symbols': [ SWAP ], 'timeframe': '../1h' }), 'BAD_TIMEFRAME');
    for (const args of [ { 'data': 'fetchBalance', 'symbols': [ SWAP ] }, { 'data': 'trades', 'symbols': [] }, { 'data': 'trades' }, { 'data': 'funding_rates', 'symbols': Array.from ({ 'length': 21 }, (_, i) => 'S' + i + '/USDT:USDT') } ]) {
        const result: any = await client.callTool ({ 'name': 'show_table', 'arguments': { 'exchange': 'fakex', ...args } }).catch ((error: any) => ({ 'isError': true, 'thrown': error }));
        assert.equal (result.isError, true, JSON.stringify (args));
    }
    await client.close ();
});

test ('show_table: a host without MCP Apps gets the summary only', async () => {
    const client = await connect ();
    const { envelope, structured } = await callRaw (client, 'show_table', { 'exchange': 'fakex', 'data': 'funding_rate_history', 'symbols': [ SWAP ] });
    assert.equal (structured.ui, 'unsupported');
    assert.equal (structured.rows, undefined);
    assert.equal (structured.columns, undefined);
    assert.equal (structured.summary.rows.length, 10);
    assert.match (envelope.meta.notice, /the summary holds the most recent rows/);
    const trades = await callRaw (client, 'show_table', { 'exchange': 'fakex', 'data': 'trades', 'symbols': [ 'BTC/USDT' ] });
    assert.match (trades.envelope.meta.notice, /get_trades returns the full dataset/);
    await client.close ();
});
