// What the alerts panel and the views' "Create alert" button need from the host and bridge.js
// (mcp/ts/ui, shared with the local server) does not offer: the _meta of a tool result, calls
// that return the whole result, and a message to the chat. Loaded after bridge.js; its request
// ids are strings, which bridge.js does not know and ignores.
(function () {
    'use strict';
    var app = window.ccxtApp;
    var pending = {};
    var nextId = 1;
    var capabilities = null; // null until the host has answered ui/initialize
    var onMeta = null;
    var lastMeta = null;
    // asked: the host may show the person a question first. unasked: it did not say it can
    var timeouts = { call: 25000, asked: 120000, unasked: 6000 };

    function request (method, params, timeoutMs) {
        return new Promise (function (resolve, reject) {
            var id = 'alerts-' + nextId++;
            var timer = setTimeout (function () {
                delete pending[id];
                var error = new Error ('the app did not answer');
                error.timeout = true;
                reject (error);
            }, timeoutMs);
            pending[id] = { resolve: resolve, reject: reject, timer: timer };
            window.parent.postMessage ({ jsonrpc: '2.0', id: id, method: method, params: params }, '*');
        });
    }

    function giveMeta (meta) {
        if (meta && typeof meta === 'object') {
            lastMeta = meta;
            if (onMeta) {
                onMeta (meta);
            }
        }
    }

    window.addEventListener ('message', function (event) {
        var message = event.data;
        if (event.source !== window.parent || !message || message.jsonrpc !== '2.0') {
            return;
        }
        if (message.method === undefined) {
            if (message.result && message.result.hostCapabilities) {
                capabilities = message.result.hostCapabilities;
            }
            var entry = pending[message.id];
            if (entry) {
                delete pending[message.id];
                clearTimeout (entry.timer);
                if (message.error) {
                    entry.reject (new Error (message.error.message || 'the app refused the request'));
                } else {
                    entry.resolve (message.result);
                }
            }
        } else if (message.method === 'ui/notifications/tool-result') {
            giveMeta (message.params && message.params._meta);
        }
    });

    function openai () {
        return window.openai || {};
    }

    // ChatGPT hands the _meta of the first result over here
    function readOpenai () {
        giveMeta (openai ().toolResponseMetadata);
    }
    window.addEventListener ('openai:set_globals', readOpenai);

    function canCall () {
        return capabilities ? capabilities.serverTools !== undefined : typeof openai ().callTool === 'function';
    }

    // the whole result of a tool: content, structuredContent and _meta
    function callTool (name, args) {
        if (capabilities) {
            return request ('tools/call', { name: name, arguments: args }, timeouts.call);
        }
        return new Promise (function (resolve, reject) {
            setTimeout (function () { reject (new Error ('the app did not answer')); }, timeouts.call);
            Promise.resolve (openai ().callTool (name, args)).then (resolve, reject);
        });
    }

    function followUp (text) {
        if (typeof openai ().sendFollowUpMessage !== 'function') {
            return Promise.resolve (false);
        }
        return Promise.resolve (openai ().sendFollowUpMessage ({ prompt: text })).then (function () { return true; }, function () { return false; });
    }

    // Puts a message into the chat as the person's own. Resolves with false when the app took it
    // by no way, and the text has to be copied by hand. A host that never answers may still have
    // sent it, so nothing else is tried after a timeout
    function sendMessage (text) {
        if (!capabilities) {
            return followUp (text);
        }
        if (capabilities.message === undefined && typeof openai ().sendFollowUpMessage === 'function') {
            return followUp (text);
        }
        return request ('ui/message', { role: 'user', content: [ { type: 'text', text: text } ] }, (capabilities.message === undefined) ? timeouts.unasked : timeouts.asked).then (function (result) {
            return (result && result.isError) ? followUp (text) : true;
        }, function (error) {
            return error.timeout ? false : followUp (text);
        });
    }

    // the text to copy, selected, because the clipboard may be closed to a view in a sandbox
    function copyBox (label, text, rows) {
        var box = app.element ('div', 'copybox');
        var area = document.createElement ('textarea');
        var button = app.element ('button', '', 'Copy');
        if (label) {
            box.appendChild (app.element ('p', '', label));
        }
        area.readOnly = true;
        area.rows = rows;
        area.value = text;
        area.setAttribute ('aria-label', 'Text to copy');
        button.type = 'button';
        button.addEventListener ('click', function () {
            area.focus ();
            area.select ();
            var done = function () { button.textContent = 'Copied'; };
            var byHand = function () { button.textContent = document.execCommand ('copy') ? 'Copied' : 'Selected, now copy it'; };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText (text).then (done, byHand);
            } else {
                byHand ();
            }
        });
        box.appendChild (area);
        box.appendChild (button);
        return box;
    }

    window.ccxtAlerts = {
        onMeta: function (listener) {
            onMeta = listener;
            if (lastMeta) {
                listener (lastMeta);
            } else {
                readOpenai ();
            }
        },
        canCall: canCall,
        callTool: callTool,
        sendMessage: sendMessage,
        copyBox: copyBox,
        timeouts: timeouts
    };
}) ();
