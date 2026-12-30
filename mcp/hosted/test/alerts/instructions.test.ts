import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alertsInstructions } from '../../src/alerts/profile.js';

test ('the instructions fit where Claude Code cuts them off, 4,096, with the last rule still inside', () => {
    const text = alertsInstructions ();
    assert.ok (Buffer.byteLength (text) <= 4096, `${Buffer.byteLength (text)} bytes`);
    assert.match (text, /never present the trade as done\.$/);
    assert.match (text, /preview_alert.*create_alert/s);
});
