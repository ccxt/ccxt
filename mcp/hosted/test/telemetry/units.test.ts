import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSecretKey, looksLikeSecret, scrub, capJson, sanitizeParameters, relativizePath, stripPathsInText, REDACTED } from '../../src/telemetry/redact.js';
import { sampledIn, errorCodeOf, exchangeOf, prepareEvent, responsePreview, clientFamily, errorClass, isInternalTest, type EventContext } from '../../src/telemetry/analytics.js';
import { sanitizeLogAttributes, levelEnabled } from '../../src/telemetry/logs.js';
import { telemetryConfigFromEnv, DEFAULT_EXPECTED_ERROR_CODES } from '../../src/telemetry/config.js';
import { endpointKind } from '../../src/telemetry/transport.js';

test ('isSecretKey: every ccxt credential name and the usual spellings, not their look-alikes', () => {
    for (const key of [ 'apiKey', 'api_key', 'API-KEY', 'x-api-key', 'secret', 'apiSecret', 'uid', 'login', 'password', 'twofa', 'privateKey', 'private_key', 'walletAddress', 'token', 'accessToken', 'passphrase', 'Authorization', 'cookie', 'signature', 'mnemonic', 'otp', 'key' ]) {
        assert.ok (isSecretKey (key), key);
    }
    for (const key of [ 'exchange', 'symbol', 'symbols', 'limit', 'timeframe', 'guid', 'fluid', 'monkey', 'keys', 'since', 'marketType' ]) {
        assert.ok (!isSecretKey (key), key);
    }
});

test ('looksLikeSecret: key formats whatever the key name', () => {
    assert.ok (looksLikeSecret ([ 'ph', 'c_', 'abcdefghijklmnopqrstuvwxyz' ].join ('')));
    assert.ok (looksLikeSecret ('sk-abcdefghijklmnop'));
    assert.ok (looksLikeSecret ('-----BEGIN EC PRIVATE KEY-----'));
    assert.ok (looksLikeSecret ('Bearer abcdefghijkl'));
    assert.ok (looksLikeSecret ('0x' + 'ab'.repeat (32)));
    assert.ok (!looksLikeSecret ('0x' + 'ab'.repeat (20)), 'a wallet address is public');
    assert.ok (!looksLikeSecret ('BTC/USDT'));
});

test ('scrub: nested and array redaction, caps, cycles, odd values', () => {
    const cyclic: any = { 'a': 1 };
    cyclic.self = cyclic;
    const out: any = scrub ({
        'apiKey': 'x', 'list': [ { 'secret': 'y' }, [ { 'Password': 'z' } ] ], 'long': 'a'.repeat (1000),
        'many': Array.from ({ 'length': 30 }, (_, i) => i), 'cyclic': cyclic, 'fn': () => 1, 'big': BigInt (5),
        'deep': { 'a': { 'b': { 'c': { 'd': { 'e': { 'f': { 'g': 1 } } } } } } },
    });
    assert.equal (out.apiKey, REDACTED);
    assert.equal (out.list[0].secret, REDACTED);
    assert.equal (out.list[1][0].Password, REDACTED);
    assert.ok (out.long.length < 300);
    assert.equal (out.many.length, 21);
    assert.equal (out.many[20], '[10 more]');
    assert.equal (out.cyclic.self, '[cycle]');
    assert.equal (out.fn, undefined);
    assert.equal (out.big, '5');
    assert.equal (out.deep.a.b.c.d.e, '[depth]');
    const wide: Record<string, number> = {};
    for (let i = 0; i < 60; i++) {
        wide['k' + i] = i;
    }
    assert.equal ((scrub (wide) as any)['$more_keys'], 10);
});

test ('capJson and sanitizeParameters: bounded size, request _meta removed', () => {
    const small = { 'a': 1 };
    assert.equal (capJson (small, 100), small);
    const capped: any = capJson ({ 'a': 'x'.repeat (5000) }, 2048);
    assert.equal (capped.$truncated, true);
    assert.ok (capped.preview.length <= 2048);
    const request = { 'request': { 'method': 'tools/call', 'params': { 'name': 't', 'arguments': { 'exchange': 'kraken', 'secret': 's' }, '_meta': { 'openai/subject': 'user-123' } } } };
    const safe: any = sanitizeParameters (request, 2048);
    assert.equal (safe.request.params._meta, undefined);
    assert.equal (safe.request.params.arguments.secret, REDACTED);
    assert.equal (request.request.params._meta['openai/subject'], 'user-123', 'the input is not mutated');
});

test ('paths: stack frames and messages lose absolute paths, URLs survive', () => {
    assert.equal (relativizePath ('/srv/app/node_modules/x/y.js', '/srv/app'), 'node_modules/x/y.js');
    assert.equal (relativizePath ('file:///srv/app/src/a.ts', '/srv/app'), 'src/a.ts');
    assert.equal (relativizePath ('/home/user/other/b.ts', '/srv/app'), 'b.ts');
    assert.equal (relativizePath ('node:internal/x', '/srv/app'), 'node:internal/x');
    assert.equal (relativizePath ('C:\\Users\\me\\app\\c.ts', '/srv/app'), 'c.ts');
    assert.equal (stripPathsInText ('failed at /home/user/app/x.ts:3:4 (see /tmp/y.log)'), 'failed at x.ts:3:4 (see y.log)');
    assert.equal (stripPathsInText ('GET https://api.kraken.com/0/public/Ticker failed'), 'GET https://api.kraken.com/0/public/Ticker failed');
    assert.equal (stripPathsInText ('BTC/USDT and 1/2'), 'BTC/USDT and 1/2');
});

test ('sampledIn: deterministic, bounded, roughly the asked rate', () => {
    assert.equal (sampledIn ('a', 1), true);
    assert.equal (sampledIn ('a', 0), false);
    let kept = 0;
    for (let i = 0; i < 10000; i++) {
        const key = 'req-' + i;
        const first = sampledIn (key, 0.25);
        assert.equal (sampledIn (key, 0.25), first);
        kept += first ? 1 : 0;
    }
    assert.ok (kept > 2250 && kept < 2750, 'kept ' + kept + ' of 10000 at 0.25');
});

test ('errorCodeOf and exchangeOf: read from the envelope and the arguments only', () => {
    assert.equal (errorCodeOf ({ '$mcp_error_type': 'validation' }), 'VALIDATION');
    assert.equal (errorCodeOf ({ '$mcp_response': { 'content': [ { 'type': 'text', 'text': '{"ok":false,"error":{"code":"RATE_LIMITED"}}' } ] } }), 'RATE_LIMITED');
    assert.equal (errorCodeOf ({ '$exception_list': [ { 'value': 'Input validation error: bad' } ] }), 'VALIDATION');
    assert.equal (errorCodeOf ({ '$mcp_error_message': 'TypeError: x' }), undefined);
    assert.equal (errorCodeOf ({ '$mcp_error_message': '{"error":{"code":"lower case"}}' }), undefined);
    assert.equal (exchangeOf ({ 'request': { 'params': { 'arguments': { 'exchange': 'kraken' } } } }), 'kraken');
    assert.equal (exchangeOf ({ 'request': { 'params': { 'arguments': { 'exchange': 'not an id; drop table' } } } }), undefined);
});

function context (overrides: Partial<EventContext> = {}): EventContext {
    return { 'sampleRate': 1, 'expectedErrorCodes': new Set (DEFAULT_EXPECTED_ERROR_CODES), 'appRoot': '/srv/app', ...overrides };
}

test ('prepareEvent: expected exceptions dropped, unexpected kept, success response dropped when the preview is off', () => {
    const exception = (code: string) => ({ 'event': '$exception', 'distinct_id': 'd', 'properties': { '$exception_list': [ { 'value': '{"ok":false,"error":{"code":"' + code + '"}}' } ] } });
    for (const code of [ 'RATE_LIMITED', 'BAD_SYMBOL', 'UNKNOWN_EXCHANGE', 'VALIDATION' ]) {
        assert.equal (prepareEvent (exception (code), context ()), null, code);
    }
    for (const code of [ 'INTERNAL_ERROR', 'EXCHANGE_ERROR', 'UNKNOWN_OUTCOME', 'SOMETHING_NEW' ]) {
        assert.notEqual (prepareEvent (exception (code), context ()), null, code);
    }
    const success: any = prepareEvent ({ 'event': '$mcp_tool_call', 'distinct_id': 'd', 'properties': { '$mcp_is_error': false, '$mcp_response': { 'content': [ { 'type': 'text', 'text': 'x'.repeat (100) } ] }, '$ip': '203.0.113.9' } }, context ({ 'cache': 'coalesced', 'exchange': 'okx' }));
    assert.equal (success.properties.$mcp_response, undefined);
    assert.ok (success.properties.response_bytes > 100);
    assert.equal (success.properties.$ip, undefined);
    assert.equal (success.properties.cache, 'coalesced');
    assert.equal (success.properties.exchange, 'okx');
    const sampled: any = prepareEvent ({ 'event': '$mcp_tool_call', 'distinct_id': 'd', 'properties': { '$mcp_is_error': false, '$mcp_response': { 'content': [ { 'type': 'text', 'text': '{"ok":true,"data":[1,2,3,4,5,6,7]}' } ] } } }, context ({ 'responsePreviewBytes': 4096 }));
    assert.deepEqual (JSON.parse (sampled.properties.$mcp_response.content[0].text), { 'ok': true, 'data': [ 1, 2, 3, 4, 5, 6, '[1 more]' ] });
    assert.ok (sampled.properties.response_bytes > 30, 'the size is of the full result');
    const intent: any = prepareEvent ({ 'event': '$mcp_tool_call', 'distinct_id': 'd', 'properties': { '$mcp_intent': 'use my key sk-abcdefghijklmnopqrstu' } }, context ());
    assert.equal (intent.properties.$mcp_intent, 'use my key ' + REDACTED, 'only the secret-shaped part goes');
});

test ('responsePreview: the shape of the result with lists trimmed, strings cut, secrets and paths removed, the whole capped', () => {
    const candles = Array.from ({ 'length': 500 }, (_, i) => [ 1700000000000 + i * 60000, 100 + i, 101 + i, 99 + i, 100.5 + i, 12.5 ]);
    const envelope = { 'ok': true, 'data': candles, 'meta': { 'exchange': 'kraken', 'symbol': 'BTC/USD', 'count': 500, 'hasMore': true, 'note': 'n'.repeat (2000), 'secret': 'hidden', 'file': '/home/alice/app/x.ts' } };
    const result = { 'content': [ { 'type': 'text', 'text': JSON.stringify (envelope) } ], 'structuredContent': { 'ui': 'displayed', 'rows': candles } };
    const preview: any = responsePreview (result, 4096);
    assert.ok (JSON.stringify (preview).length <= 4096);
    const text = JSON.parse (preview.content[0].text);
    assert.equal (text.ok, true);
    assert.equal (text.data.length, 7, 'six candles and a marker');
    assert.deepEqual (text.data[0], candles[0]);
    assert.equal (text.data[6], '[494 more]');
    assert.equal (text.meta.symbol, 'BTC/USD');
    assert.ok (text.meta.note.length < 300);
    assert.equal (text.meta.secret, REDACTED);
    assert.equal (text.meta.file, 'x.ts');
    assert.equal (preview.structuredContent.ui, 'displayed');
    assert.equal (preview.structuredContent.rows.length, 7);
    // a secret-shaped value in plain text, and text that is not JSON
    const plain: any = responsePreview ({ 'content': [ { 'type': 'text', 'text': 'see Bearer abcdefghijklmnop and ' + 'z'.repeat (9000) } ] }, 1024);
    assert.ok (!JSON.stringify (plain).includes ('abcdefghijklmnop'));
    assert.ok (JSON.stringify (plain).length <= 1100);
    // past the cap: a marker with the size and a prefix of the scrubbed JSON
    const wide: any = responsePreview ({ 'content': [ { 'type': 'text', 'text': JSON.stringify ({ 'tickers': Object.fromEntries (Array.from ({ 'length': 25 }, (_, i) => [ 'C' + i + '/USDT', { 'last': i, 'info': 'i'.repeat (250) } ])) }) } ] }, 1024);
    assert.equal (wide.$truncated, true);
    assert.ok (wide.preview.length <= 1024);
    // not an MCP result at all
    assert.deepEqual (responsePreview ({ 'a': [ 1, 2, 3, 4, 5, 6, 7, 8 ] }, 4096), { 'a': [ 1, 2, 3, 4, 5, 6, '[2 more]' ] });
});

test ('log attributes: payload, header and address keys dropped, values bounded', () => {
    const out = sanitizeLogAttributes ({
        'arguments': { 'a': 1 }, 'headers': {}, 'ip': '203.0.113.1', 'x-forwarded-for': '203.0.113.1', 'apiKey': 'k', 'result': [],
        'tool': 'get_tickers', 'n': 3, 'ok': true, 'nested': { 'secret': 's', 'v': 1 }, 'error': new Error ('boom'), 'long': 'y'.repeat (5000),
        'leak': 'Bearer abcdefghijklmnop',
    });
    assert.deepEqual (Object.keys (out).sort (), [ 'error', 'leak', 'long', 'n', 'nested', 'ok', 'tool' ]);
    assert.equal (out['nested'], '{"secret":"[redacted]","v":1}');
    assert.equal (out['error'], 'Error: boom');
    assert.equal (out['leak'], REDACTED);
    assert.ok (String (out['long']).length < 1100);
    assert.ok (levelEnabled ('error', 'warn'));
    assert.ok (!levelEnabled ('info', 'warn'));
});

test ('config: safe defaults and env parsing', () => {
    const defaults = telemetryConfigFromEnv ({});
    assert.equal (defaults.token, undefined);
    assert.equal (defaults.host, 'https://eu.i.posthog.com');
    assert.equal (defaults.sampleRate, 1);
    assert.equal (defaults.logLevel, 'info');
    assert.equal (defaults.responsePreview, true);
    assert.equal (defaults.responsePreviewBytes, 4096);
    assert.equal (defaults.posthogLogs, true);
    assert.equal (defaults.posthogLogLevel, 'info');
    assert.equal (defaults.posthogLogRequestSampleRate, 0);
    const tuned = telemetryConfigFromEnv ({ 'POSTHOG_RESPONSE_PREVIEW': 'off', 'POSTHOG_RESPONSE_PREVIEW_BYTES': '8192', 'POSTHOG_LOGS': 'off', 'POSTHOG_LOGS_LEVEL': 'Error', 'POSTHOG_LOGS_REQUEST_SAMPLE_RATE': '0.1' });
    assert.equal (tuned.responsePreview, false);
    assert.equal (tuned.responsePreviewBytes, 8192);
    assert.equal (tuned.posthogLogs, false);
    assert.equal (tuned.posthogLogLevel, 'error');
    assert.equal (tuned.posthogLogRequestSampleRate, 0.1);
    assert.equal (telemetryConfigFromEnv ({ 'POSTHOG_RESPONSE_PREVIEW': 'on' }).responsePreview, true);
    assert.equal (telemetryConfigFromEnv ({ 'POSTHOG_LOGS_LEVEL': 'loud' }).posthogLogLevel, 'info', 'an unknown level keeps the default');
    for (const bad of [ '4k', '100', '40000', '-1', '1.5' ]) {
        assert.throws (() => telemetryConfigFromEnv ({ 'POSTHOG_RESPONSE_PREVIEW_BYTES': bad }), /POSTHOG_RESPONSE_PREVIEW_BYTES must be a whole number of bytes from 256 to 32768/, bad);
    }
    assert.throws (() => telemetryConfigFromEnv ({ 'POSTHOG_LOGS_REQUEST_SAMPLE_RATE': '10%' }), /POSTHOG_LOGS_REQUEST_SAMPLE_RATE must be a number from 0 to 1/);
    assert.deepEqual (defaults.analytics, { 'context': true, 'captureModel': false, 'conversationId': false, 'sendToolsListEvent': true, 'sendInitializeEvent': true, 'exceptionAutocapture': true });
    const custom = telemetryConfigFromEnv ({ 'POSTHOG_PROJECT_TOKEN': ' t ', 'POSTHOG_HOST': 'https://us.i.posthog.com/', 'POSTHOG_SAMPLE_RATE': '0.25', 'LOG_LEVEL': 'DEBUG', 'POSTHOG_CONTEXT': '0', 'POSTHOG_CAPTURE_MODEL': 'true', 'POSTHOG_EXPECTED_ERROR_CODES': 'CIRCUIT_OPEN, OVERLOADED' });
    assert.equal (custom.token, 't');
    assert.equal (custom.host, 'https://us.i.posthog.com');
    assert.equal (custom.sampleRate, 0.25);
    assert.equal (custom.logLevel, 'debug');
    assert.equal (custom.analytics.context, false);
    assert.equal (custom.analytics.captureModel, true);
    assert.ok (custom.expectedErrorCodes.includes ('OVERLOADED'));
    assert.equal (telemetryConfigFromEnv ({ 'POSTHOG_SAMPLE_RATE': '0' }).sampleRate, 0);
    assert.equal (telemetryConfigFromEnv ({ 'POSTHOG_SAMPLE_RATE': '1' }).sampleRate, 1);
    assert.equal (telemetryConfigFromEnv ({ 'LIVE_TELEMETRY_SAMPLE_RATE': '.05' }).liveSampleRate, 0.05);
    // a rate nobody chose is a start-up error, not a silent fallback or clamp
    for (const bad of [ 'abc', '1%', '0,05', '5', '-1', '1e-2', 'NaN' ]) {
        assert.throws (() => telemetryConfigFromEnv ({ 'POSTHOG_SAMPLE_RATE': bad }), /POSTHOG_SAMPLE_RATE must be a number from 0 to 1/, bad);
        assert.throws (() => telemetryConfigFromEnv ({ 'LIVE_TELEMETRY_SAMPLE_RATE': bad }), /LIVE_TELEMETRY_SAMPLE_RATE must be a number from 0 to 1/, bad);
    }
});

test ('endpointKind: classifies the PostHog paths status () watches', () => {
    assert.equal (endpointKind ('https://eu.i.posthog.com/i/v1/analytics/events'), 'analytics');
    assert.equal (endpointKind ('https://eu.i.posthog.com/i/v1/logs?token=x'), 'logs');
    assert.equal (endpointKind ('https://eu.i.posthog.com/flags?v=2'), 'flags');
    assert.equal (endpointKind ('not a url'), 'other');
});

test ('dimensions: client family from the declared name, else the User-Agent', () => {
    const cases: [ unknown, unknown, string ][] = [
        [ 'openai-mcp', 'openai-mcp/1.0.0', 'chatgpt' ],
        [ undefined, 'openai-mcp/1.0.0', 'chatgpt' ],
        [ 'openai-mcp (Codex)', 'openai-mcp/1.0.0 (Codex)', 'codex' ],
        [ undefined, 'openai-mcp/1.0.0 (Codex)', 'codex' ],
        [ 'codex-mcp-client', 'node', 'codex' ],
        [ undefined, 'codex_cli_rs/0.171.0', 'codex' ],
        [ 'claude-code', 'Claude-User', 'claude_code' ],
        [ 'claude-ai', 'Claude-User', 'claude' ],
        [ 'Anthropic/ClaudeAI', 'Claude-User', 'claude' ],
        [ undefined, 'Claude-User', 'claude' ],
        [ 'cursor-vscode', 'node', 'cursor' ],
        [ 'Visual Studio Code', 'node', 'vscode' ],
        [ 'ccxt-hosted-smoke', 'node', 'internal' ],
        [ undefined, 'ccxt-mcp-smoke/deploy', 'internal' ],
        [ undefined, 'curl/8.5.0', 'other' ],
        [ undefined, undefined, 'unknown' ],
    ];
    for (const [ name, agent, expected ] of cases) {
        assert.equal (clientFamily (name, agent), expected, JSON.stringify ([ name, agent ]));
    }
    assert.equal (isInternalTest ('CCXT-MCP-SMOKE/x'), true);
    assert.equal (isInternalTest ('node'), false);
    assert.equal (isInternalTest (undefined), false);
});

test ('dimensions: error class, and the view status of a show_* result', () => {
    for (const code of [ 'BAD_SYMBOL', 'BAD_TIMEFRAME', 'BAD_REQUEST', 'VALIDATION', 'UNKNOWN_EXCHANGE', 'NOT_SUPPORTED' ]) {
        assert.equal (errorClass (code), 'invalid_input', code);
    }
    assert.equal (errorClass ('RATE_LIMITED'), 'rate_limited');
    for (const code of [ 'EXCHANGE_UNAVAILABLE', 'EXCHANGE_ERROR', 'EXCHANGE_WARMING', 'TIMEOUT', 'LIVE_UNAVAILABLE' ]) {
        assert.equal (errorClass (code), 'upstream', code);
    }
    // the client hung up: neither a fault here nor an exchange outage
    assert.equal (errorClass ('CANCELLED'), 'cancelled');
    assert.ok (DEFAULT_EXPECTED_ERROR_CODES.includes ('CANCELLED'), 'a hang-up raises no $exception');
    assert.equal (errorClass ('INTERNAL_ERROR'), 'server');
    assert.equal (errorClass ('constructor'), 'server', 'own keys only');
    assert.equal (errorClass (undefined), 'unknown');
    const show = (response: any, name = 'show_chart') => (prepareEvent ({ 'event': '$mcp_tool_call', 'distinct_id': 'd', 'properties': { '$mcp_tool_name': name, '$mcp_is_error': false, '$mcp_response': response } }, context ()) as any).properties;
    assert.equal (show ({ 'structuredContent': { 'ui': 'displayed', 'candles': [] }, 'content': [] }).ui_status, 'displayed');
    assert.equal (show ({ 'content': [ { 'type': 'text', 'text': JSON.stringify ({ 'ok': true, 'meta': { 'ui': 'attached' } }) } ] }).ui_status, 'attached');
    assert.equal (show ({ 'content': [ { 'type': 'text', 'text': 'not json' } ] }).ui_status, undefined);
    assert.equal (show ({ 'structuredContent': { 'ui': 'displayed' } }, 'get_tickers').ui_status, undefined, 'only views');
    const failed: any = prepareEvent ({ 'event': '$mcp_tool_call', 'distinct_id': 'd', 'properties': { '$mcp_tool_name': 'get_orderbook', '$mcp_is_error': true, '$mcp_response': { 'content': [ { 'type': 'text', 'text': '{"ok":false,"error":{"code":"BAD_SYMBOL"}}' } ] } } }, context ());
    assert.equal (failed.properties.error_class, 'invalid_input');
    const ok: any = prepareEvent ({ 'event': '$mcp_tool_call', 'distinct_id': 'd', 'properties': { '$mcp_is_error': false } }, context ());
    assert.equal (ok.properties.error_class, undefined, 'no class on a success');
});
