// Shared runtime for the ccxt-mcp views (inlined into each view by ts/ui.ts).
//
// Implements the view side of MCP Apps (spec 2026-01-26) by hand: JSON-RPC 2.0 over
// window.parent.postMessage. No dependencies. The view talks to its host, and through the
// host to the ccxt-mcp server that produced it; the store badges (mountApps below) are the
// one exception: a press asks the host to open a link and, on a server that set ANALYTICS,
// is reported to that server's PostHog project.
//
//   view -> host   ui/initialize (request), ui/notifications/initialized,
//                  ui/notifications/size-changed, tools/call (request), ui/open-link (request)
//   host -> view   ui/notifications/tool-input, ui/notifications/tool-result,
//                  ui/notifications/tool-cancelled, ui/notifications/host-context-changed,
//                  ui/resource-teardown (request), ping (request)
(function () {
    'use strict';
    var PROTOCOL_VERSION = '2026-01-26';
    var pending = {};
    var nextId = 1;
    var handlers = {};
    var listeners = { teardown: [] };
    var hostContext = {};
    var hostCapabilities = {};
    var hostName = null; // the host's own name (hostInfo.name), when it gave one
    var initialized = false;
    var openaiInput = null; // the window.openai.toolInput / toolOutput already handed to the view
    var openaiOutput = null;
    var refetched = false; // the view has loaded newer data through callTool
    var lastHeight = 0;
    var embedded = window.parent !== window;

    function post (message) {
        // The host's origin is unknown to a sandboxed view, so the message cannot be addressed
        // to it. What goes out is tool-call arguments for public market data (exchange,
        // symbol, timeframe) and nothing the server holds.
        window.parent.postMessage (message, '*');
    }

    // A host that drops a request (or loses its server connection) never answers, and a view
    // waiting on it stays dimmed and disabled for good, so every request has a deadline. The
    // values are exposed as window.ccxtApp.timeouts for slow integrations and for tests.
    var timeouts = { request: 60000, handshake: 10000 };

    function request (method, params, timeoutMs) {
        return new Promise (function (resolve, reject) {
            var id = nextId++;
            var timer = setTimeout (function () {
                // a late answer finds no pending entry and is ignored
                delete pending[id];
                reject (tagged ('the host did not answer', { timeout: true }));
            }, timeoutMs);
            pending[id] = { resolve: resolve, reject: reject, timer: timer };
            post ({ jsonrpc: '2.0', id: id, method: method, params: params || {} });
        });
    }

    function notify (method, params) {
        post ({ jsonrpc: '2.0', method: method, params: params || {} });
    }

    function call (name, argument) {
        if (typeof handlers[name] === 'function') {
            try {
                handlers[name] (argument);
            } catch (error) {
                if (window.console) {
                    console.error ('[ccxt view] ' + name + ' handler failed', error);
                }
            }
        }
    }

    function renderKey () {
        return String (hostContext.locale) + '|' + String (hostContext.timeZone);
    }

    function applyContext (context) {
        var root = document.documentElement;
        var before = renderKey ();
        var key;
        for (key in context) {
            if (Object.prototype.hasOwnProperty.call (context, key)) {
                hostContext[key] = context[key];
            }
        }
        if (context.theme === 'light' || context.theme === 'dark') {
            root.setAttribute ('data-theme', context.theme);
        }
        var styles = context.styles || {};
        var variables = styles.variables || {};
        for (key in variables) {
            // only custom properties, and only string values: the host is trusted, but a
            // style map is still data
            if (Object.prototype.hasOwnProperty.call (variables, key) && key.indexOf ('--') === 0 && typeof variables[key] === 'string') {
                root.style.setProperty (key, variables[key]);
            }
        }
        if (styles.css && typeof styles.css.fonts === 'string' && !document.getElementById ('host-fonts')) {
            var style = document.createElement ('style');
            style.id = 'host-fonts';
            style.textContent = styles.css.fonts;
            document.head.appendChild (style);
        }
        var insets = context.safeAreaInsets;
        if (insets) {
            [ 'top', 'right', 'bottom', 'left' ].forEach (function (side) {
                if (typeof insets[side] === 'number') {
                    root.style.setProperty ('--safe-' + side, insets[side] + 'px');
                }
            });
        }
        // theme, style variables, fonts and insets are pure CSS (applied above); only locale
        // and timeZone change what a view draws, so nothing else is worth a rebuild that
        // costs the user their keyboard focus and the point they were inspecting
        if (renderKey () !== before) {
            call ('onContext', hostContext);
        }
    }

    function reportSize () {
        if (!initialized) {
            return;
        }
        var height = Math.ceil (document.documentElement.getBoundingClientRect ().height);
        if (height > 0 && height !== lastHeight) {
            lastHeight = height;
            notify ('ui/notifications/size-changed', { height: height });
        }
    }

    function deliverResult (result) {
        if (!result) {
            return;
        }
        if (result.isError) {
            call ('onError', errorMessage (result));
            return;
        }
        var missing = missingData (result.structuredContent);
        if (missing) {
            // the text content is only the model's summary: without the payload there is
            // nothing to draw, and saying so beats waiting forever
            call ('onError', missing);
        } else {
            call ('onResult', result.structuredContent);
        }
    }

    // Every show_* result carries structuredContent (its outputSchema requires it), but the
    // dataset only when the server decided a view would render it: its "ui" field says so
    // ("displayed" or "attached"; anything else is a summary-only result). Undefined when the
    // payload is drawable, otherwise why it is not.
    function missingData (content) {
        if (!content || typeof content !== 'object') {
            return 'the host returned no data for the view';
        }
        if (typeof content.ui === 'string' && content.ui !== 'displayed' && content.ui !== 'attached') {
            return 'the server sent a summary without the data for this view (ui: ' + content.ui + ')';
        }
        return undefined;
    }

    function tagged (message, fields) {
        var error = new Error (message);
        for (var key in fields) {
            if (Object.prototype.hasOwnProperty.call (fields, key)) {
                error[key] = fields[key];
            }
        }
        return error;
    }

    function textOf (result) {
        var content = (result && result.content) || [];
        for (var i = 0; i < content.length; i++) {
            if (content[i] && content[i].type === 'text' && typeof content[i].text === 'string') {
                return content[i].text;
            }
        }
        return '';
    }

    // the error body of the server's envelope ({ ok: false, error: { code, message, ... } },
    // or the same fields flat), from structuredContent or the JSON text; undefined if none
    function envelopeError (result) {
        var candidates = [ result && result.structuredContent ];
        try {
            candidates.push (JSON.parse (textOf (result)));
        } catch (error) {
            // not JSON
        }
        for (var i = 0; i < candidates.length; i++) {
            var envelope = candidates[i];
            var nested = !!envelope && typeof envelope === 'object' && !!envelope.error && typeof envelope.error === 'object';
            if (nested || (envelope && typeof envelope === 'object' && envelope.ok === false)) {
                var body = nested ? envelope.error : envelope;
                if (body.message || body.code) {
                    return body;
                }
            }
        }
        return undefined;
    }

    // a failed tool call carries the server's error envelope as JSON text
    function errorMessage (result) {
        var body = envelopeError (result);
        if (body && body.message) {
            return String (body.message);
        }
        var text = textOf (result);
        return text ? text.slice (0, 300) : 'the request failed';
    }

    // the Error a failed tool call rejects with: the message, plus the envelope's code,
    // retryable flag and retryAfterSeconds when the server sent them
    function toolError (result) {
        var body = envelopeError (result) || {};
        return tagged (errorMessage (result), {
            code: (typeof body.code === 'string') ? body.code : undefined,
            retryable: (typeof body.retryable === 'boolean') ? body.retryable : undefined,
            retryAfterSeconds: isNumber (body.retryAfterSeconds) ? body.retryAfterSeconds : undefined
        });
    }

    window.addEventListener ('message', function (event) {
        if (event.source !== window.parent) {
            return;
        }
        var message = event.data;
        if (!message || message.jsonrpc !== '2.0') {
            return;
        }
        if (message.method === undefined) {
            var entry = pending[message.id];
            if (entry) {
                delete pending[message.id];
                clearTimeout (entry.timer);
                if (message.error) {
                    // the host refused the request itself (unknown tool, a tool the view may
                    // not call, no server): not a result of the tool
                    entry.reject (tagged ((message.error && message.error.message) || 'request failed', { rpc: true, rpcCode: message.error && message.error.code }));
                } else {
                    entry.resolve (message.result);
                }
            }
            return;
        }
        if (message.id !== undefined) {
            // a request from the host
            if (message.method === 'ui/resource-teardown') {
                call ('onTeardown');
                listeners.teardown.forEach (function (listener) { listener (); });
                post ({ jsonrpc: '2.0', id: message.id, result: {} });
            } else if (message.method === 'ping') {
                post ({ jsonrpc: '2.0', id: message.id, result: {} });
            } else {
                post ({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'method not found: ' + message.method } });
            }
            return;
        }
        var params = message.params || {};
        if (message.method === 'ui/notifications/tool-input') {
            call ('onInput', params.arguments || {});
        } else if (message.method === 'ui/notifications/tool-result') {
            deliverResult (params);
        } else if (message.method === 'ui/notifications/tool-cancelled') {
            call ('onError', 'the request was cancelled' + (params.reason ? ' (' + params.reason + ')' : ''));
        } else if (message.method === 'ui/notifications/host-context-changed') {
            applyContext (params);
        }
    });

    // ChatGPT implements the standard above; older builds only expose window.openai. Treat it
    // as a data source of last resort so the view still fills in there.
    function openaiFallback () {
        var api = window.openai;
        if (!api) {
            return;
        }
        if (api.theme === 'light' || api.theme === 'dark') {
            document.documentElement.setAttribute ('data-theme', api.theme);
        }
        // set_globals fires for every global (theme, displayMode, maxHeight, widgetState ...)
        // while toolInput / toolOutput stay those of the original call: hand each over once,
        // never when the standard bridge delivers them, and never over data the view has
        // fetched itself since
        if (initialized || refetched) {
            return;
        }
        var input = api.toolInput;
        if (input && typeof input === 'object' && input !== openaiInput) {
            openaiInput = input;
            call ('onInput', input);
        }
        var output = api.toolOutput;
        if (output && typeof output === 'object' && output !== openaiOutput) {
            openaiOutput = output;
            call ('onResult', output);
        }
    }

    function connect (options) {
        handlers = options || {};
        if (window.ResizeObserver) {
            new ResizeObserver (reportSize).observe (document.documentElement);
        }
        window.addEventListener ('openai:set_globals', openaiFallback);
        if (!embedded) {
            // opened directly in a browser tab (development) — nothing to handshake with
            mountApps ();
            return Promise.resolve (hostContext);
        }
        // a window.openai-only host never answers ui/initialize: read what it has already
        // injected instead of waiting for the handshake to time out
        openaiFallback ();
        return request ('ui/initialize', {
            appInfo: { name: handlers.name || 'ccxt-view', version: handlers.version || '1.0.0' },
            appCapabilities: {},
            protocolVersion: PROTOCOL_VERSION
        }, timeouts.handshake).then (function (result) {
            result = result || {};
            hostCapabilities = result.hostCapabilities || {};
            hostName = (result.hostInfo && typeof result.hostInfo.name === 'string') ? result.hostInfo.name.slice (0, 64) : null;
            initialized = true;
            applyContext (result.hostContext || {});
            notify ('ui/notifications/initialized', {});
            mountApps ();
            reportSize ();
            return hostContext;
        }, function (error) {
            if (window.openai) {
                // no standard bridge, but the view is served through window.openai
                hostName = 'openai';
                openaiFallback ();
                mountApps ();
                return hostContext;
            }
            throw error;
        });
    }

    // re-run a tool on the ccxt-mcp server through the host (used for refresh / timeframe
    // switches and live updates); resolves with the tool's structuredContent. A rejection
    // carries .rpc (the host refused the call), .timeout, or the envelope's .code,
    // .retryable and .retryAfterSeconds.
    function callTool (name, args, timeoutMs) {
        var promise;
        var deadline = isNumber (timeoutMs) ? timeoutMs : timeouts.request;
        if (initialized) {
            promise = request ('tools/call', { name: name, arguments: args || {} }, deadline);
        } else if (window.openai && typeof window.openai.callTool === 'function') {
            promise = new Promise (function (resolve, reject) {
                var timer = setTimeout (function () { reject (tagged ('the host did not answer', { timeout: true })); }, deadline);
                var settle = function (done) {
                    return function (value) {
                        clearTimeout (timer);
                        done (value);
                    };
                };
                var refused = function (error) {
                    reject (tagged ((error && error.message) || 'request failed', { rpc: true }));
                };
                // inside the executor, so a synchronous throw rejects as well
                Promise.resolve (window.openai.callTool (name, args || {})).then (settle (resolve), settle (refused));
            });
        } else {
            return Promise.reject (tagged ('this host does not let the view request new data — ask the assistant instead', { rpc: true }));
        }
        return promise.then (function (result) {
            if (!result || result.isError || (result.structuredContent && result.structuredContent.ok === false)) {
                throw toolError (result);
            }
            var missing = missingData (result.structuredContent);
            if (missing) {
                throw new Error (missing);
            }
            refetched = true;
            return result.structuredContent;
        });
    }

    // ---- store badges ----------------------------------------------------------------

    // The CCXT Terminal apps (ts/ui.ts and the tests name the same two pages).
    var APP_LINKS = {
        ios: 'https://apps.apple.com/app/ccxt-terminal/id6810760684',
        android: 'https://play.google.com/store/apps/details?id=com.ccxt.android'
    };
    // Where a press on a badge is reported. Empty as authored (the local server reports
    // nothing); a server that counts presses writes its PostHog origin and project token
    // here when it renders the view, and allows the origin in the view's CSP.
    var ANALYTICS = { host: '', token: '' };
    var APP_BADGES = [
        {
            platform: 'ios',
            label: 'Download CCXT Terminal on the App Store',
            small: 'Download on the',
            big: 'App Store',
            paths: [ [ 'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701', '#ffffff' ] ]
        },
        {
            platform: 'android',
            label: 'Get CCXT Terminal on Google Play',
            small: 'GET IT ON',
            big: 'Google Play',
            paths: [
                [ 'M1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087L1.337.924z', '#4285f4' ],
                [ 'M13.544 10.989l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179l11.04 10.973z', '#34a853' ],
                [ 'M13.544 13.056l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54-3.23-3.21z', '#ea4335' ],
                [ 'M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594z', '#fbbc04' ]
            ]
        }
    ];

    // whether the host has said how a view may open a link. A sandboxed frame cannot open
    // one itself, so without a host that does there is nothing a badge could do
    function canOpenLinks () {
        if (!embedded) {
            return true;
        }
        if (initialized) {
            return hostCapabilities.openLinks !== undefined;
        }
        return !!(window.openai && typeof window.openai.openExternal === 'function');
    }

    // asks the host to open a URL outside the view; resolves once it has been asked
    function openLink (url) {
        if (!embedded) {
            // opened directly in a browser tab (development): there is no host to ask
            if (window.console) {
                console.log ('[ccxt view] a host would open ' + url);
            }
            return Promise.resolve ();
        }
        if (initialized && hostCapabilities.openLinks !== undefined) {
            return request ('ui/open-link', { url: url }, timeouts.request).then (function (result) {
                if (result && result.isError) {
                    throw tagged ('the host did not open the link', { rpc: true });
                }
            });
        }
        if (window.openai && typeof window.openai.openExternal === 'function') {
            return Promise.resolve (window.openai.openExternal ({ href: url })).then (function () {});
        }
        return Promise.reject (tagged ('this host does not let the view open links', { rpc: true }));
    }

    // the view's short name ("chart")
    function viewName () {
        return String (handlers.name || 'view').replace (/^ccxt-/, '').replace (/[^a-z0-9_-]/gi, '').slice (0, 32) || 'view';
    }

    function appLink (platform) {
        var url = APP_LINKS[platform];
        return url + ((url.indexOf ('?') === -1) ? '?' : '&') + 'utm_source=ccxt_mcp&utm_medium=referral&utm_campaign=mcp_view&utm_content=' + encodeURIComponent (viewName ());
    }

    // one random id per view on screen: a sandboxed view has no storage to keep one in, and
    // the events are anonymous anyway
    var analyticsId = '';
    function anonymousId () {
        if (!analyticsId) {
            analyticsId = (window.crypto && typeof window.crypto.randomUUID === 'function')
                ? window.crypto.randomUUID ()
                : 'view-' + Math.random ().toString (36).slice (2) + Date.now ().toString (36);
        }
        return analyticsId;
    }

    // Reports one event to the server's PostHog project, if it named one. Fire and forget: a
    // host that does not apply the view's CSP blocks the request, and that must never get
    // in the way of the press itself.
    function track (event, properties) {
        if (!ANALYTICS.host || !ANALYTICS.token) {
            return false;
        }
        try {
            var all = { '$process_person_profile': false, '$geoip_disable': true, '$lib': 'ccxt-mcp-view' };
            for (var key in properties) {
                if (Object.prototype.hasOwnProperty.call (properties, key)) {
                    all[key] = properties[key];
                }
            }
            var body = JSON.stringify ({ api_key: ANALYTICS.token, event: event, distinct_id: anonymousId (), timestamp: new Date ().toISOString (), properties: all });
            var url = ANALYTICS.host + '/i/v0/e/';
            // a string body goes out as text/plain, so the browser makes no preflight request
            return !!(window.navigator && typeof window.navigator.sendBeacon === 'function' && window.navigator.sendBeacon (url, body));
        } catch (error) {
            // blocked or unsupported: the press still opens the link
        }
        return false;
    }

    // The two store badges, in the right corner of the view's header. Mounted once, and only
    // where a press can do something (canOpenLinks).
    function mountApps () {
        var head = document.querySelector ('.head');
        if (!head || document.getElementById ('apps') || !canOpenLinks ()) {
            return;
        }
        var apps = element ('div', 'apps');
        apps.id = 'apps';
        apps.setAttribute ('role', 'group');
        apps.setAttribute ('aria-label', 'CCXT Terminal mobile apps');
        APP_BADGES.forEach (function (badge) {
            var button = element ('button', 'badge');
            button.type = 'button';
            button.setAttribute ('data-platform', badge.platform);
            button.setAttribute ('aria-label', badge.label);
            button.title = badge.label;
            var icon = svg ('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
            badge.paths.forEach (function (path) { icon.appendChild (svg ('path', { d: path[0], fill: path[1] })); });
            button.appendChild (icon);
            var text = element ('span', 'badge-text');
            text.appendChild (element ('span', 'badge-small', badge.small));
            text.appendChild (element ('span', 'badge-big', badge.big));
            button.appendChild (text);
            button.addEventListener ('click', function () {
                track ('app_badge_clicked', { platform: badge.platform, view: viewName (), host_name: hostName });
                openLink (appLink (badge.platform)).catch (function (error) {
                    if (window.console) {
                        console.error ('[ccxt view] the store link was not opened', error);
                    }
                });
            });
            apps.appendChild (button);
        });
        var controls = head.querySelector ('.controls');
        head.insertBefore (apps, controls || null);
        head.classList.add ('has-apps');
    }

    function canCallTools () {
        if (initialized) {
            return hostCapabilities.serverTools !== undefined;
        }
        return !!(window.openai && typeof window.openai.callTool === 'function');
    }

    // ---- formatting -----------------------------------------------------------------

    function locale () {
        return (typeof hostContext.locale === 'string' && hostContext.locale) ? hostContext.locale : undefined;
    }

    function isNumber (value) {
        return typeof value === 'number' && isFinite (value);
    }

    // a chart formats a few thousand values per render with a handful of option sets:
    // building an Intl formatter is the expensive part, so keep one per locale and option set
    var formatters = {};

    function formatter (kind, tag, options) {
        var key = kind + '|' + tag + '|' + JSON.stringify (options);
        if (!formatters[key]) {
            formatters[key] = new Intl[kind] (tag, options);
        }
        return formatters[key];
    }

    // A zero is never printed with a minus sign: neither the negative zero arithmetic can
    // leave behind ("+ 0" makes it a plain zero) nor a small negative value that the options
    // round to zero (-0.001 with two decimals), which Intl would both write as "-0".
    function format (value, options) {
        var number = value + 0;
        try {
            var numberFormat = formatter ('NumberFormat', locale (), options);
            var text = numberFormat.format (number);
            if (number < 0) {
                var zero = numberFormat.format (0);
                if (numberFormat.format (-number) === zero) {
                    return zero;
                }
            }
            return text;
        } catch (error) {
            return number.toLocaleString (undefined, options);
        }
    }

    // number of decimals a value is written with (0.25 -> 2), ignoring float noise
    function decimals (value) {
        if (!isNumber (value)) {
            return 0;
        }
        for (var count = 0; count < 12; count++) {
            var scaled = value * Math.pow (10, count);
            if (Math.abs (scaled - Math.round (scaled)) < 1e-9 * Math.max (1, Math.abs (scaled))) {
                return count;
            }
        }
        return 12;
    }

    // Prices span ~12 orders of magnitude across markets, so precision follows magnitude.
    // Values shown side by side (one axis, one table column) should pass the same
    // fractionDigits instead, so they do not each pick their own.
    function price (value, fractionDigits) {
        if (!isNumber (value)) {
            return '–';
        }
        if (isNumber (fractionDigits)) {
            var digits = Math.max (0, Math.min (20, Math.round (fractionDigits)));
            return format (value, { minimumFractionDigits: digits, maximumFractionDigits: digits });
        }
        var abs = Math.abs (value);
        if (abs >= 1e9) {
            return format (value, { notation: 'compact', maximumFractionDigits: 3 });
        }
        if (abs >= 1) {
            // ~7 significant digits, never fewer than 2 decimals: 1.08864, 154.327, 64,231.50
            var places = Math.max (2, 6 - Math.floor (Math.log (abs) / Math.LN10 + 1e-9));
            return format (value, { minimumFractionDigits: 2, maximumFractionDigits: places });
        }
        if (abs === 0) {
            return '0';
        }
        return format (value, { maximumSignificantDigits: 5 });
    }

    function compact (value) {
        if (!isNumber (value)) {
            return '–';
        }
        var abs = Math.abs (value);
        if (abs >= 1000) {
            return format (value, { notation: 'compact', maximumFractionDigits: 2 });
        }
        if (abs >= 1 || abs === 0) {
            return format (value, { maximumFractionDigits: 2 });
        }
        return format (value, { maximumSignificantDigits: 3 });
    }

    function percent (value) {
        if (!isNumber (value)) {
            return '–';
        }
        var sign = (value > 0) ? '+' : ((value < 0) ? '−' : '');
        var magnitude = Math.abs (value);
        var options = (magnitude >= 10000) ? { notation: 'compact', maximumFractionDigits: 1 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
        return sign + format (magnitude, options) + '%';
    }

    function dateTime (timestamp, options) {
        if (!isNumber (timestamp)) {
            return '–';
        }
        var settings = options || { dateStyle: 'medium', timeStyle: 'short' };
        if (typeof hostContext.timeZone === 'string' && hostContext.timeZone) {
            settings = Object.assign ({ timeZone: hostContext.timeZone }, settings);
        }
        var date = new Date (timestamp);
        if (isNaN (date.getTime ())) {
            // beyond the representable Date range
            return '–';
        }
        try {
            return formatter ('DateTimeFormat', locale (), settings).format (date);
        } catch (error) {
            return date.toISOString ();
        }
    }

    // "nice" axis ticks: steps of 1/2/5 × 10^n covering [min, max]
    function ticks (min, max, count) {
        if (!isNumber (min) || !isNumber (max) || max <= min) {
            return isNumber (min) ? [ min ] : [];
        }
        var rough = (max - min) / Math.max (1, count);
        var power = Math.pow (10, Math.floor (Math.log (rough) / Math.LN10));
        var fraction = rough / power;
        var step = power * ((fraction >= 7) ? 10 : ((fraction >= 3) ? 5 : ((fraction >= 1.5) ? 2 : 1)));
        var result = [];
        var start = Math.ceil (min / step) * step;
        var steps = Math.floor ((max - start) / step + 1e-9);
        if (!(step > 0) || !isNumber (start) || !isNumber (steps) || steps < 0 || steps > 1000 || start + step === start) {
            // the range is narrower than float resolution around its values: adding the step
            // would never advance, and there are no distinct "nice" values to show
            return [ min ];
        }
        for (var index = 0; index <= steps; index++) {
            var value = Number ((start + index * step).toPrecision (12));
            // steps below the 12 digits kept here round to the same value: list it once
            if (!result.length || value !== result[result.length - 1]) {
                result.push (value);
            }
        }
        return result;
    }

    function svg (name, attributes) {
        var node = document.createElementNS ('http://www.w3.org/2000/svg', name);
        for (var key in attributes || {}) {
            if (Object.prototype.hasOwnProperty.call (attributes, key)) {
                node.setAttribute (key, attributes[key]);
            }
        }
        return node;
    }

    // The CCXT mark, drawn behind a chart's marks as a faint watermark (.watermark in
    // shared.css sets its colour and opacity). Centred in the box (x, y, width, height) and
    // sized to a fraction of it; decorative, so hidden from assistive technology. The glyph
    // is the logo's 70 x 70 pixel grid, starting at (10, 10).
    var MARK_PATHS = [
        'M10 10h30v10H20v10h20v10H10z', 'M50 10h30v10H60v10h20v10H50z',
        'M10 50h10v10H10z', 'M30 50h10v10H30z', 'M20 60h10v10H20z', 'M10 70h10v10H10z', 'M30 70h10v10H30z',
        'M50 50h30v10H70v20h-10V60H50z'
    ];
    function watermark (parent, x, y, width, height) {
        var size = Math.min (height * 0.5, width * 0.36);
        if (!(size >= 24)) {
            return null;
        }
        var scale = size / 70;
        var left = x + (width - size) / 2 - 10 * scale;
        var top = y + (height - size) / 2 - 10 * scale;
        var group = svg ('g', { 'class': 'watermark', 'aria-hidden': 'true', transform: 'translate(' + left.toFixed (1) + ' ' + top.toFixed (1) + ') scale(' + scale.toFixed (4) + ')' });
        MARK_PATHS.forEach (function (d) { group.appendChild (svg ('path', { d: d })); });
        parent.appendChild (group);
        return group;
    }

    function element (name, className, text) {
        var node = document.createElement (name);
        if (className) {
            node.className = className;
        }
        if (text !== undefined) {
            node.textContent = text;
        }
        return node;
    }

    window.ccxtApp = {
        connect: connect,
        callTool: callTool,
        canCallTools: canCallTools,
        canOpenLinks: canOpenLinks,
        openLink: openLink,
        // on ('teardown', fn): the host is about to remove the view
        on: function (event, listener) {
            if (listeners[event]) {
                listeners[event].push (listener);
            }
        },
        context: function () { return hostContext; },
        timeouts: timeouts,
        isNumber: isNumber,
        // a number written for the host's locale with Intl.NumberFormat options
        number: format,
        decimals: decimals,
        price: price,
        compact: compact,
        percent: percent,
        dateTime: dateTime,
        ticks: ticks,
        svg: svg,
        watermark: watermark,
        element: element
    };
}) ();
