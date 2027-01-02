import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderView, viewUri, VIEW_ANALYTICS_FRAGMENT, type AssetReader, type UiView } from '../../../ts/ui.js';
import { embeddedAssets } from '../views.js';

// The alerts views live in mcp/hosted/ui. The market views in mcp/ts/ui are published with the
// local server and any edit there changes every deployment's tools/list, so the chart, the order
// book and the price board get their "Create alert" button here, while they are rendered.

const directory = path.join (path.dirname (fileURLToPath (import.meta.url)), '..', '..', 'ui');
const FILES = new Set ([ 'alerts.html', 'alerts.css', 'alerts-bridge.js', 'alert-box.js', 'view-alerts.css', 'chart-alerts.js', 'orderbook-alerts.js', 'tickers-alerts.js' ]);

function readAlertsAsset (file: string): string {
    const assets = embeddedAssets ();
    return (assets === undefined) ? fs.readFileSync (path.join (directory, file), 'utf8') : assets[file];
}

// bridge.js as those three views get it: with its reporter of presses within reach
const BRIDGE = 'bridge-alerts.js';
const BRIDGE_EXPORTS = '    window.ccxtApp = {';

// [ the line it goes next to, before, after or instead of it, what goes there ]
type Insert = readonly [ string, 'before' | 'after' | 'instead', string ];
const SHARED_INSERTS: readonly Insert[] = [
    [ '/* @include shared.css */', 'after', '/* @include view-alerts.css */' ],
    [ '/* @include bridge.js */', 'instead', '/* @include ' + BRIDGE + ' */' ],
    [ '/* @include live.js */', 'after', '/* @include alerts-bridge.js */\n/* @include alert-box.js */' ],
];
// each view's own part goes in before it connects: a host that already holds the data draws at once
const VIEW_INSERTS: Readonly<Record<string, readonly Insert[]>> = {
    'chart.html': [
        [ '        host.appendChild (svg);', 'after', '        drawAlertLines ();' ],
        [ '    app.connect ({', 'before', '/* @include chart-alerts.js */' ],
    ],
    'orderbook.html': [
        [ '    function renderControls () {', 'after', '        syncAlert ();' ],
        [ '        host.appendChild (svg);', 'after', '        drawAlertLevel (svg, base, plotWidth);' ],
        [ '        wrap.appendChild (grid);', 'after', '        markAlertRows ();' ],
        [ '    app.connect ({', 'before', '/* @include orderbook-alerts.js */' ],
    ],
    'tickers.html': [
        [ '    function asOf () {', 'after', '        syncAlert ();' ],
        [ '    source.start ();', 'before', '/* @include tickers-alerts.js */' ],
    ],
};
const BEACON_LINE = '\'$lib\': \'ccxt-mcp-view\' }';

function insert (text: string, [ anchor, where, addition ]: Insert, file: string): string {
    if (text.split (anchor).length !== 2) {
        throw new Error (file + ' does not contain ' + JSON.stringify (anchor) + ' exactly once: update mcp/hosted/src/alerts/views.ts');
    }
    const parts = { 'before': [ addition, anchor ], 'after': [ anchor, addition ], 'instead': [ addition ] }[where];
    return text.replace (anchor, () => parts.join ('\n'));
}

export interface AlertsReaderOptions {
    button: boolean; // "Create alert" on the chart, the order book and the price board
    internalTest: boolean; // marks the views' own analytics events
}

export function withAlerts (read: AssetReader, options: AlertsReaderOptions): AssetReader {
    const bridge = () => {
        const text = read (VIEW_ANALYTICS_FRAGMENT);
        return options.internalTest ? insert (text, [ BEACON_LINE, 'instead', BEACON_LINE.replace (' }', ', internal_test: true }') ], VIEW_ANALYTICS_FRAGMENT) : text;
    };
    return (file) => {
        if (FILES.has (file)) {
            return readAlertsAsset (file);
        }
        if (file === VIEW_ANALYTICS_FRAGMENT) {
            return bridge ();
        }
        if (file === BRIDGE) {
            return insert (bridge (), [ BRIDGE_EXPORTS, 'after', '        track: track,' ], VIEW_ANALYTICS_FRAGMENT);
        }
        const inserts = options.button ? VIEW_INSERTS[file] : undefined;
        return (inserts === undefined) ? read (file) : [ ...SHARED_INSERTS, ...inserts ].reduce ((text, item) => insert (text, item, file), read (file));
    };
}

export function alertsPanelView (read: AssetReader): UiView {
    const html = renderView ('alerts.html', read);
    return { 'name': 'ccxt-alerts', 'slug': 'alerts', 'file': 'alerts.html', 'title': 'CCXT alerts', 'description': 'Panel to manage alerts, opened by show_alerts and create_alert', html, 'uri': viewUri ('alerts', html) };
}
