    // ---- "Create alert" (mcp/hosted/ui/chart-alerts.js, put here by the hosted server) ----
    //
    // The person places one line, or two for a range; alert-box.js does the rest. It runs inside
    // the chart's own closure and uses its layout, data and digits.
    var alerts = window.ccxtAlertBox;
    var alertMode = 'level';
    var alertPrices = { level: [], range: [] };
    var alertDrag = -1;
    var alertInputs = app.element ('div', 'alert-row');
    var alertModes = alerts.choice ('Shape of the alert', [ [ 'level', 'Price line' ], [ 'range', 'Range' ] ], function (mode) {
        alertMode = mode;
        alertBox.refresh ();
    });

    function alertLast () {
        return data.candles[data.candles.length - 1][4];
    }

    // decimals of the dataset, or fewer when one pixel is already worth more than that
    function alertDecimals () {
        var span = Math.abs (alertPriceAt (0) - alertPriceAt (PRICE_HEIGHT)) / PRICE_HEIGHT;
        var most = app.isNumber (digits) ? digits : 2;
        return Math.max (0, Math.min (most, Math.ceil (-Math.log (span) / Math.LN10)));
    }

    // the price at a height in the plot: the axis is linear, so two known points give it
    function alertPriceAt (y) {
        var a = alertLast ();
        var b = a * 1.01 || 1;
        return a + (y - layout.y (a)) * (b - a) / (layout.y (b) - layout.y (a));
    }

    function alertRound (price) {
        var span = Math.abs (alertPriceAt (0) - alertPriceAt (PRICE_HEIGHT)) / PRICE_HEIGHT;
        var step = Math.pow (10, Math.floor (Math.log (span) / Math.LN10));
        return Number ((Math.round (price / step) * step).toFixed (alertDecimals ()));
    }

    function alertLabel (price) {
        return app.price (price, Math.max (app.isNumber (digits) ? 0 : 2, app.decimals (price)));
    }

    function alertRequest () {
        var market = data.symbol + ' on ' + data.exchange;
        var now = alertLast ();
        var prices = alertPrices[alertMode];
        var rule = (alertMode === 'level')
            ? 'every time ' + market + ' trades ' + ((prices[0] >= now) ? 'above ' : 'below ') + alerts.plain (prices[0])
            : 'every time ' + market + ' trades above ' + alerts.plain (Math.max (prices[0], prices[1])) + ', and every time it trades below ' + alerts.plain (Math.min (prices[0], prices[1]));
        return alerts.request (rule, 'It is ' + alerts.plain (now));
    }

    function alertStart () {
        var now = alertLast ();
        var top = alertPriceAt (PAD_TOP);
        var bottom = alertPriceAt (PAD_TOP + PRICE_HEIGHT);
        // the side with more room, so the first line is never on top of the last price
        var up = (top - now) >= (now - bottom);
        alertPrices.level = [ alertRound (up ? now + (top - now) / 2 : now - (now - bottom) / 2) ];
        alertPrices.range = [ alertRound (now + Math.max (top - now, (top - bottom) * 0.1) / 2), alertRound (now - Math.max (now - bottom, (top - bottom) * 0.1) / 2) ];
    }

    // called by renderPlot after every draw: live updates replace the whole svg
    function drawAlertLines () {
        alertBox.offer (data.candles.length > 0 && !staticChart ());
        if (!alertBox.open || !layout) {
            return;
        }
        if (!alertPrices.level.length) {
            alertStart ();
        }
        var svg = layout.svg;
        var width = layout.step * layout.count;
        var gutter = svg.viewBox.baseVal.width - width - 4;
        var axis = Array.prototype.filter.call (svg.querySelectorAll ('text'), function (text) { return Number (text.getAttribute ('x')) === width + 8; });
        var now = alertLast ();
        alertPrices[alertMode].forEach (function (price, index) {
            var y = Math.max (PAD_TOP, Math.min (PAD_TOP + PRICE_HEIGHT, layout.y (price)));
            var group = app.svg ('g', { 'class': 'alert-handle', 'data-index': index });
            group.appendChild (app.svg ('rect', { x: 0, y: y - 22, width: width, height: 44, fill: 'transparent' }));
            group.appendChild (app.svg ('line', { 'class': 'alert-line', x1: 0, x2: width, y1: y, y2: y }));
            group.appendChild (app.svg ('circle', { 'class': 'alert-knob', cx: width - 24, cy: y, r: 8 }));
            var label = alertLabel (price);
            axis.forEach (function (text) {
                if (Math.abs (Number (text.getAttribute ('y')) - 4 - y) < 17) {
                    text.setAttribute ('visibility', 'hidden');
                }
            });
            group.appendChild (app.svg ('rect', { 'class': 'alert-pill', x: width + 2, y: y - 10, width: Math.max (gutter, label.length * 6.8 + 12), height: 20, rx: 4 }));
            var text = app.svg ('text', { 'class': 'alert-pill-text', x: width + 8, y: y + 4 });
            text.textContent = label;
            group.appendChild (text);
            var note = app.svg ('text', { 'class': 'alert-note', x: 6, y: (y < PAD_TOP + 18) ? y + 16 : y - 7 });
            note.textContent = (now !== 0) ? app.percent ((price / now - 1) * 100) + ' from now' : '';
            group.appendChild (note);
            svg.appendChild (group);
        });
        // the price of now moved, and with it perhaps the side of the line it is on
        alertBox.write ();
    }

    function alertDraw (keepInputs) {
        redraw ();
        if (!alertBox.open || keepInputs) {
            return;
        }
        alertModes.show (alertMode);
        alertInputs.textContent = '';
        alertPrices[alertMode].forEach (function (price, index) {
            var input = alerts.priceInput ();
            input.value = alerts.plain (price);
            // the request shows how a price is read while it is typed; the field, once it is done
            input.addEventListener ('input', function () {
                alertPrices[alertMode][index] = alerts.typed (input.value) || alertPrices[alertMode][index];
                alertBox.refresh (true);
            });
            input.addEventListener ('change', function () { alertBox.refresh (); });
            alertInputs.appendChild (alerts.field ((alertMode === 'level') ? 'Price' : (index ? 'Lower' : 'Upper'), input));
        });
    }

    function alertMove (index, clientY) {
        var box = layout.svg.getBoundingClientRect ();
        var y = (clientY - box.top) * (layout.svg.viewBox.baseVal.height / (box.height || 1));
        var price = alertRound (alertPriceAt (Math.max (PAD_TOP, Math.min (PAD_TOP + PRICE_HEIGHT, y))));
        if (!(price > 0)) {
            return;
        }
        alertPrices[alertMode][index] = price;
        alertInputs.querySelectorAll ('input')[index].value = alerts.plain (price);
        alertBox.refresh (true);
    }

    // the listeners sit on the plot, not on the svg: a live update replaces the svg mid-drag
    nodes.plot.addEventListener ('pointerdown', function (event) {
        var handle = alertBox.open && event.target.closest && event.target.closest ('.alert-handle');
        if (handle) {
            alertDrag = Number (handle.getAttribute ('data-index'));
            nodes.plot.setPointerCapture (event.pointerId);
            event.preventDefault ();
        }
    });
    nodes.plot.addEventListener ('pointermove', function (event) {
        if (alertDrag >= 0) {
            alertMove (alertDrag, event.clientY);
        }
    });
    [ 'pointerup', 'pointercancel' ].forEach (function (name) {
        nodes.plot.addEventListener (name, function () {
            // after the click event this gesture may still send
            setTimeout (function () { alertDrag = -1; }, 0);
        });
    });
    nodes.plot.addEventListener ('touchmove', function (event) {
        if (alertDrag >= 0) {
            event.preventDefault ();
        }
    }, { passive: false });
    nodes.plot.addEventListener ('click', function (event) {
        if (alertBox.open && alertDrag < 0 && alertMode === 'level' && layout) {
            alertMove (0, event.clientY);
        }
    });

    var alertBox = alerts.box ({
        view: 'chart',
        title: 'Place a price on the chart and ask for an alert in the chat',
        controls: nodes.controls,
        place: function (box) { nodes.plot.parentNode.insertBefore (box, nodes.plot.nextSibling); },
        parts: [ alertModes.node, alertInputs ],
        shape: function () { return alertMode; },
        text: alertRequest,
        draw: alertDraw,
        reset: function () { alertPrices = { level: [], range: [] }; }
    });
