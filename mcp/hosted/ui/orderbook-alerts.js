    // ---- "Create alert" (mcp/hosted/ui/orderbook-alerts.js, put here by the hosted server) ----
    //
    // The person picks a level in the depth chart or in the table, or types a price. It runs
    // inside the view's own closure and uses its book and layout.
    var alerts = window.ccxtAlertBox;
    var alertPrice;
    var alertInput = alerts.priceInput ();

    // the middle of the book, or its only best price
    function alertNow () {
        return app.isNumber (book.mid) ? Number (book.mid.toFixed (Math.min (book.digits + 1, 20))) : (book.bids[0] || book.asks[0]).price;
    }

    function alertRequest () {
        if (alertPrice === undefined) {
            return '';
        }
        var now = alertNow ();
        return alerts.request ('every time ' + data.symbol + ' on ' + data.exchange + ' trades ' + ((alertPrice >= now) ? 'above ' : 'below ') + alerts.plain (alertPrice), 'The middle of the order book is ' + alerts.plain (now));
    }

    // called by renderControls: a new book, or a live update of it
    function syncAlert () {
        var params = args && args.params;
        alertBox.offer (!!book && book.levels.length > 0 && typeof data.symbol === 'string' && !(params && typeof params === 'object' && Object.keys (params).length));
        alertBox.write ();
    }

    // called by renderPlot after every draw
    function drawAlertLevel (svg, base, plotWidth) {
        var at = (alertPrice === undefined) ? -1 : layout.x (alertPrice);
        if (at >= 0 && at <= plotWidth) {
            // below the names of the two sides
            svg.appendChild (app.svg ('line', { 'class': 'alert-line', x1: at, x2: at, y1: PAD_TOP + 16, y2: base }));
        }
    }

    // called by renderLadder after every draw
    function markAlertRows () {
        nodes.ladder.classList.toggle ('picking', alertBox.open);
        [ book.bids, book.asks ].forEach (function (side, index) {
            Array.prototype.forEach.call (nodes.ladder.querySelectorAll ('table')[index].tBodies[0].rows, function (row, position) {
                row.classList.toggle ('alert-picked', !!side[position] && side[position].price === alertPrice);
            });
        });
    }

    function alertPick (level) {
        alertPrice = level.price;
        alertInput.value = alerts.plain (alertPrice);
        alertBox.refresh ();
    }

    alertInput.placeholder = 'Pick a level';
    alertInput.addEventListener ('input', function () {
        alertPrice = alerts.typed (alertInput.value);
        alertBox.refresh ();
    });
    // the chart's own listeners have just made the level under the pointer the inspected one
    alerts.onPick (nodes.plot, function () { return alertBox.open ? inspected : null; }, alertPick);
    alerts.onPick (nodes.ladder, function (event) {
        var row = alertBox.open && event.target.closest ('tbody tr');
        if (!row) {
            return null;
        }
        var side = (row.closest ('table') === nodes.ladder.querySelector ('table')) ? book.bids : book.asks;
        return side[row.sectionRowIndex] || null;
    }, alertPick);

    var alertBox = alerts.box ({
        view: 'orderbook',
        title: 'Pick a price level and ask for an alert in the chat',
        controls: nodes.controls,
        place: function (box) { nodes.plot.parentNode.insertBefore (box, nodes.plot.nextSibling); },
        parts: [ alerts.field ('Price', alertInput) ],
        shape: function () { return 'level'; },
        text: alertRequest,
        input: alertInput,
        hint: 'Press a level in the chart or the table, or type a price.',
        draw: function () {
            drawPlot ();
            renderLadder ();
        },
        reset: function () {
            alertPrice = undefined;
            alertInput.value = '';
        }
    });
