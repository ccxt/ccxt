import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readUiAsset, renderView, withViewAnalytics } from '../../../ts/ui.js';
import { alertsPanelView, withAlerts } from '../../src/alerts/views.js';

const WITH_BUTTON = [ 'chart.html', 'orderbook.html', 'tickers.html' ];
const both = { 'button': true, 'internalTest': false };

test ('M3 views: the panel and the views with a button are whole documents that load nothing from outside', () => {
    const read = withAlerts (readUiAsset, both);
    const panel = alertsPanelView (read);
    assert.match (panel.uri, /^ui:\/\/ccxt\/alerts\.[0-9a-f]{12}\.html$/);
    for (const html of [ panel.html, ...WITH_BUTTON.map ((file) => renderView (file, read)) ]) {
        assert.doesNotMatch (html, /@include/);
        assert.doesNotMatch (html, /<(?:script|link|img)[^>]+(?:src|href)=/);
        for (const script of html.matchAll (/<script>([\s\S]*?)<\/script>/g)) {
            assert.doesNotThrow (() => new Function (script[1]));
        }
    }
});

test ('M3 views: the table view, and every view without the button, stay exactly as they are', () => {
    assert.equal (renderView ('table.html', withAlerts (readUiAsset, both)), renderView ('table.html'));
    for (const file of WITH_BUTTON) {
        assert.notEqual (renderView (file, withAlerts (readUiAsset, both)), renderView (file), file);
        assert.equal (renderView (file, withAlerts (readUiAsset, { 'button': false, 'internalTest': false })), renderView (file), file);
    }
});

test ('M3 views: a view that lost one of the places the button needs stops start-up instead of losing the button', () => {
    const shared = [ '/* @include live.js */', '/* @include shared.css */', '/* @include bridge.js */' ];
    const anchors: Record<string, string[]> = {
        'chart.html': [ ...shared, 'host.appendChild (svg);', 'app.connect ({' ],
        'orderbook.html': [ ...shared, 'function renderControls () {', 'host.appendChild (svg);', 'wrap.appendChild (grid);', 'app.connect ({' ],
        'tickers.html': [ ...shared, 'function asOf () {', 'source.start ();' ],
        'bridge.js': [ 'window.ccxtApp = {' ],
    };
    for (const [ file, lines ] of Object.entries (anchors)) {
        for (const anchor of lines) {
            const edited = (name: string) => (name === file) ? readUiAsset (name).replace (anchor, () => 'x') : readUiAsset (name);
            assert.throws (() => renderView ((file === 'bridge.js') ? 'chart.html' : file, withAlerts (edited, both)), /exactly once/, file + ': ' + anchor);
        }
    }
});

test ('M3 views: outside production the views mark their own analytics events as tests', () => {
    const analytics = withViewAnalytics (readUiAsset, { 'host': 'https://eu.i.posthog.com', 'token': 'phc_x' });
    assert.match (withAlerts (analytics, { ...both, 'internalTest': true }) ('bridge.js'), /'ccxt-mcp-view', internal_test: true }/);
    assert.equal (withAlerts (analytics, both) ('bridge.js'), analytics ('bridge.js'));
});
