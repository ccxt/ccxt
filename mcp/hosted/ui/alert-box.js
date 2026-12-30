// The "Create alert" button of the market views and the box it opens: what the person picked,
// the request that goes to the chat, "Send to chat". Nothing is saved from here: the assistant
// checks the rule and saves it after a yes. Loaded after alerts-bridge.js.
(function () {
    'use strict';
    var app = window.ccxtApp;

    // plain digits, the way preview_alert takes them: no exponent, no separators
    function plain (price) {
        var text = String (price);
        return (text.indexOf ('e') === -1) ? text : price.toFixed (18).replace (/\.?0+$/, '');
    }

    // a typed price, or undefined when it is not one: "90,000.5", "90000,5", "90.000,5". Groups
    // of thousands never start with a 0, and one group after a dot could be either, so it is
    // read as decimals and self.write says so
    function typed (text) {
        var digits = text.replace (/\s/g, '');
        if (/^[1-9][0-9]{0,2}(,[0-9]{3})+(\.[0-9]*)?$/.test (digits)) {
            digits = digits.replace (/,/g, '');
        } else if (/^[1-9][0-9]{0,2}(\.[0-9]{3})+(,[0-9]*|\.[0-9]{3})$/.test (digits)) {
            digits = digits.replace (/\./g, '').replace (',', '.');
        } else {
            digits = digits.replace (',', '.');
        }
        var value = /^[0-9.]+$/.test (digits) ? Number (digits) : 0;
        return (value > 0 && isFinite (value)) ? value : undefined;
    }

    function request (rule, now) {
        return 'Create a CCXT alert: tell me ' + rule + '.' + (now ? ' ' + now + ' now.' : '') + ' Check the rule with preview_alert, show it to me, and save it after I say yes. Use my usual destination, or ask me for one.';
    }

    function field (label, control) {
        var node = app.element ('label', '', label);
        node.appendChild (control);
        return node;
    }

    function priceInput () {
        var input = document.createElement ('input');
        input.inputMode = 'decimal';
        input.autocomplete = 'off';
        return input;
    }

    // buttons of which one is pressed. entries: [ [ value, label ], ... ]
    function choice (label, entries, pick) {
        var group = app.element ('div', 'segmented');
        group.setAttribute ('role', 'group');
        group.setAttribute ('aria-label', label);
        var buttons = entries.map (function (entry) {
            var button = app.element ('button', '', entry[1]);
            button.type = 'button';
            button.addEventListener ('click', function () { pick (entry[0]); });
            group.appendChild (button);
            return button;
        });
        return { node: group, show: function (value) {
            buttons.forEach (function (button, index) { button.setAttribute ('aria-pressed', String (entries[index][0] === value)); });
        } };
    }

    // A press, a tap or Enter on something the view draws. find (event) says what is there. It
    // is remembered from the start of the press, because a live update may replace it before the
    // end, and a press that turns into a scroll picks nothing. It picks on the click, the last
    // event of a press: what it draws would otherwise move a button under the finger
    function onPick (node, find, pick) {
        var held = null;
        node.addEventListener ('pointerdown', function (event) {
            var found = (event.button === 0) ? find (event) : null;
            held = found ? { found: found, node: event.target, x: event.clientX, y: event.clientY } : null;
        });
        var end = function (event) {
            var press = held;
            held = null;
            if (press && Math.abs (event.clientX - press.x) < 10 && Math.abs (event.clientY - press.y) < 10) {
                pick (press.found, false);
            }
        };
        window.addEventListener ('click', end);
        // a mouse makes no click on something that was replaced while it was pressed
        window.addEventListener ('pointerup', function (event) {
            if (held && event.pointerType === 'mouse' && !held.node.isConnected) {
                end (event);
            }
        });
        window.addEventListener ('pointercancel', function () { held = null; });
        node.addEventListener ('keydown', function (event) {
            var found = (event.key === 'Enter') ? find (event) : null;
            if (found) {
                event.preventDefault ();
                pick (found, true);
            }
        });
    }

    // options: view, title (of the button), controls (where the button goes), place (box): puts
    // the box into the view, parts: the nodes above the request, shape (): 'level' or 'range',
    // text (): the request or '' while something is missing, hint: what to do then,
    // input: the price field, when what is typed stays in it as typed,
    // draw (keep): the view draws what is picked, reset (): forget it
    function box (options) {
        var self = { open: false };
        var sending = false;
        var button = app.element ('button', '', 'Create alert');
        var panel = app.element ('div', 'alert-box');
        var row = app.element ('div', 'alert-row');
        var reading = app.element ('small');
        var goes = app.element ('div', 'goes');
        var label = app.element ('small', '', 'This goes to the chat');
        var words = app.element ('p');
        var actions = app.element ('div', 'alert-row');
        var send = app.element ('button', 'primary', 'Send to chat');
        var cancel = app.element ('button', '', 'Cancel');
        var said = app.element ('div', 'alert-said');

        // the request as it is now: exactly what is shown is what is sent
        self.write = function () {
            var text = self.open ? options.text () : '';
            label.hidden = !text;
            words.textContent = text || options.hint || '';
            words.className = text ? '' : 'hint';
            send.disabled = sending || !text;
            var value = options.input && typed (options.input.value);
            reading.textContent = (value && plain (value) !== options.input.value.replace (/\s/g, '')) ? 'Read as ' + plain (value) : '';
        };
        function show () {
            button.setAttribute ('aria-pressed', String (self.open));
            panel.hidden = !self.open;
        }
        self.refresh = function (keep) {
            show ();
            options.draw (keep);
            self.write ();
        };
        self.toggle = function (open) {
            self.open = open;
            if (!open) {
                options.reset ();
            }
            self.refresh ();
        };
        // whether the view has anything to make an alert of. The view calls it while it draws
        self.offer = function (possible) {
            button.hidden = !possible;
            if (!possible && self.open) {
                self.open = false;
                options.reset ();
                show ();
            }
        };

        [ button, send, cancel ].forEach (function (node) { node.type = 'button'; });
        button.id = 'alert-new';
        button.hidden = true;
        button.title = options.title;
        said.setAttribute ('role', 'status');
        options.parts.forEach (function (part) { row.appendChild (part); });
        row.appendChild (reading);
        goes.appendChild (label);
        goes.appendChild (words);
        actions.appendChild (send);
        actions.appendChild (cancel);
        [ row, goes, actions ].forEach (function (part) { panel.appendChild (part); });
        options.place (panel);
        panel.parentNode.insertBefore (said, panel.nextSibling);
        options.controls.insertBefore (button, options.controls.firstChild);

        show ();

        button.addEventListener ('click', function () {
            said.textContent = '';
            self.toggle (!self.open);
        });
        cancel.addEventListener ('click', function () {
            self.toggle (false);
            button.focus ({ preventScroll: true });
        });
        send.addEventListener ('click', function () {
            var text = words.textContent;
            app.track ('alert_send_clicked', { view: options.view, shape: options.shape () });
            sending = true;
            send.disabled = true;
            send.textContent = 'Sending…';
            window.ccxtAlerts.sendMessage (text).then (function (sent) {
                sending = false;
                send.textContent = 'Send to chat';
                said.textContent = sent ? 'Sent to the chat. The alert is not saved until you agree there.' : '';
                if (!sent) {
                    said.appendChild (window.ccxtAlerts.copyBox ('This app takes no messages from a view. Copy this into the chat:', text, 3));
                }
                self.toggle (false);
                if (document.activeElement === document.body) {
                    button.focus ({ preventScroll: true });
                }
            });
        });
        return self;
    }

    window.ccxtAlertBox = { box: box, choice: choice, field: field, onPick: onPick, plain: plain, priceInput: priceInput, request: request, typed: typed };
}) ();
