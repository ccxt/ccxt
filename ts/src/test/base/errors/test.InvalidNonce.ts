// @ts-nocheck
import ccxt from '../../../ccxt.js';

export default async (exchange, symbol) => {
    console.log ('AuthenticationError (bad nonce) test...');
    const hasFetchBalance = (exchange.has['fetchBalance'] !== undefined) && (exchange.has['fetchBalance'] !== false);
    const hasFetchMyTrades = (exchange.has['fetchMyTrades'] !== undefined) && (exchange.has['fetchMyTrades'] !== false);
    const hasFetchOrders = (exchange.has['fetchOrders'] !== undefined) && (exchange.has['fetchOrders'] !== false);
    if (hasFetchBalance || hasFetchMyTrades || hasFetchOrders) {
        const nonce = exchange.nonce;
        exchange.nonce = () => 1;
        try {
            if (hasFetchBalance) {
                await exchange.fetchBalance ();
            } else if (hasFetchMyTrades) {
                await exchange.fetchMyTrades (symbol, 0);
            } else {
                await exchange.fetchOrders (symbol);
            }
            exchange.nonce = nonce;
            console.log (exchange.id + ': AuthenticationError: bad nonce swallowed');
        } catch (e) {
            exchange.nonce = nonce;
            if (e instanceof ccxt.AuthenticationError || e instanceof ccxt.InvalidNonce) {
                console.log ('AuthenticationError test passed');
            } else {
                throw e;
            }
        }
    } else {
        console.log (exchange.id + ' has no means of testing for bad nonce');
    }
};
