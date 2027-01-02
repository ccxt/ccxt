// @ts-nocheck
import assert from 'assert';
import ccxt from '../../../ccxt.js';

export default async (exchange, symbol) => {
    if ((exchange.has['createOrder'] === undefined) || (exchange.has['createOrder'] === false)) {
        console.log ('createOrder() is not supported');
        return;
    }
    try {
        await exchange.cancelOrder (1, symbol);
        console.log ('test failed');
        assert (false);
    } catch (e) {
        if (e instanceof ccxt.OrderNotFound) {
            console.log ('OrderNotFound thrown as expected');
        } else {
            console.log ('OrderNotFound test failed');
            throw e;
        }
    }
};
