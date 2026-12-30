    // ---- "Create alert" (mcp/hosted/ui/tickers-alerts.js, put here by the hosted server) ----
    //
    // The person picks a row, above or below, and a price. It runs inside the board's own
    // closure and uses its rows.
    var alerts = window.ccxtAlertBox;
    var alertKey = ''; // of the row
    var alertSide = ''; // pressed by the person; until then it follows the price
    var alertMarket = document.createElement ('select');
    var alertInput = alerts.priceInput ();
    var alertField = alerts.field ('Market', alertMarket);
    var alertSides = alerts.choice ('Direction', [ [ 'above', 'Above' ], [ 'below', 'Below' ] ], function (side) {
        alertSide = side;
        alertBox.refresh ();
    });

    function alertRow () {
        return rows.filter (function (row) { return row.key === alertKey; })[0];
    }

    function alertDirection () {
        var row = alertRow ();
        var price = alerts.typed (alertInput.value);
        return alertSide || (price && row && (price < row.last ? 'below' : 'above'));
    }

    function alertRequest () {
        var row = alertRow ();
        var price = alerts.typed (alertInput.value);
        if (!row || price === undefined) {
            return '';
        }
        return alerts.request ('every time ' + row.symbol + ' on ' + source.data.exchange + ' trades ' + alertDirection () + ' ' + alerts.plain (price), (row.last === undefined) ? '' : 'It is ' + alerts.plain (row.last));
    }

    // called by asOf: new rows, or new values in them. The price of now is a hint and never the
    // value, because an alert at that price would be true already
    function syncAlert () {
        var params = source.args && source.args.params;
        var keys = rows.filter (function (row) { return row.symbol !== '–'; }).map (function (row) { return row.key; });
        if (rows.length === 1) {
            alertKey = keys[0] || '';
        } else if (keys.indexOf (alertKey) === -1) {
            alertKey = '';
        }
        var known = Array.prototype.map.call (alertMarket.options, function (option) { return option.value; }).slice (1);
        if (known.join ('\n') !== keys.join ('\n')) {
            alertMarket.textContent = '';
            [ '' ].concat (keys).forEach (function (key) { alertMarket.appendChild (new Option (key || 'Pick a row', key)); });
        }
        alertMarket.value = alertKey;
        alertField.hidden = rows.length === 1;
        var row = alertRow ();
        alertInput.placeholder = (row && row.last !== undefined) ? 'now ' + alerts.plain (row.last) : '';
        alertBox.offer (keys.length > 0 && !(params && typeof params === 'object' && Object.keys (params).length));
        alertSides.show (alertDirection ());
        alertBox.write ();
        markAlertRow ();
    }

    function markAlertRow () {
        nodes.board.classList.toggle ('picking', alertBox.open);
        Array.prototype.forEach.call (nodes.board.querySelectorAll ('tr[data-key]'), function (line) {
            line.classList.toggle ('alert-picked', alertBox.open && line.getAttribute ('data-key') === alertKey);
        });
    }

    function alertPick (key, byKeyboard) {
        if (key !== alertKey) {
            alertKey = key;
            alertSide = '';
            alertInput.value = '';
        }
        alertBox.refresh ();
        if (byKeyboard) {
            alertInput.focus ();
        }
    }

    alertMarket.addEventListener ('change', function () { alertPick (alertMarket.value); });
    alertInput.addEventListener ('input', function () { alertBox.refresh (); });
    alerts.onPick (nodes.board, function (event) {
        var line = alertBox.open && event.target.closest ('tr[data-key]');
        return line ? line.getAttribute ('data-key') : null;
    }, alertPick);
    // a press on a column header draws the rows again
    nodes.board.addEventListener ('click', markAlertRow);

    var alertBox = alerts.box ({
        view: 'tickers',
        title: 'Pick a market and a price, and ask for an alert in the chat',
        controls: nodes.controls,
        place: function (box) { nodes.board.parentNode.insertBefore (box, nodes.board); },
        parts: [ alertField, alertSides.node, alerts.field ('Price', alertInput) ],
        shape: function () { return 'level'; },
        text: alertRequest,
        input: alertInput,
        hint: 'Press a row or choose a market, then type a price.',
        draw: syncAlert,
        reset: function () {
            alertKey = '';
            alertSide = '';
            alertInput.value = '';
        }
    });
