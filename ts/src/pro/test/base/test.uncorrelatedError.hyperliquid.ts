import assert from 'assert';
import { ExchangeError, RequestTimeout } from '../../../base/errors.js';
import ccxt from '../../../../ccxt.js';

// NO_AUTO_TRANSPILE
// native ts test, intentionally not transpiled - pins https://github.com/ccxt/ccxt/issues/31549 on
// hyperliquid: an 'error' frame with no request id cannot be matched to a request, so an order post
// still in flight may have been accepted by the venue. its future must be rejected with
// RequestTimeout (outcome unknown), while every other pending future keeps the ExchangeError

async function testHyperliquidUncorrelatedError () {
    const exchange = new ccxt.pro.hyperliquid ({});
    const client: any = exchange.client (exchange.urls['api']['ws']['public']);
    const orderPost = client.future ('post:7').then (() => undefined, (e: any) => e);
    const ticker = client.future ('ticker:BTC/USDC:USDC').then (() => undefined, (e: any) => e);
    const handled = exchange.handleErrorMessage (client, {
        'channel': 'error',
        'data': 'Error parsing JSON into valid websocket request',
    });
    assert (handled === true, 'an uncorrelated error frame must be handled');
    const orderError = await orderPost;
    const tickerError = await ticker;
    assert (orderError instanceof RequestTimeout, 'an in-flight order post must be rejected with RequestTimeout, its outcome is unknown');
    assert (tickerError instanceof ExchangeError, 'any other pending future must be rejected with ExchangeError');
    assert (!(tickerError instanceof RequestTimeout), 'a non-order future must not be reported as an unknown order outcome');
    assert (!('post:7' in client.futures) && !('ticker:BTC/USDC:USDC' in client.futures), 'both futures must be settled');
}

export default testHyperliquidUncorrelatedError;
