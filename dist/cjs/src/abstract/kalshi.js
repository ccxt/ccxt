'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var Exchange$1 = require('../base/Exchange.js');

// ----------------------------------------------------------------------------
class Exchange extends Exchange$1["default"] {
    publicGetMarkets(params = {}) {
        return this.request('markets', ['public'], 'GET', params, { 'cost': 1 });
    }
    publicGetMarketsTicker(params = {}) {
        return this.request('markets/{ticker}', ['public'], 'GET', params, { 'cost': 1 });
    }
    publicGetMarketsTickerOrderbook(params = {}) {
        return this.request('markets/{ticker}/orderbook', ['public'], 'GET', params, { 'cost': 1 });
    }
    publicGetTrades(params = {}) {
        return this.request('trades', ['public'], 'GET', params, { 'cost': 1 });
    }
    publicGetFundingRatesEstimate(params = {}) {
        return this.request('funding_rates/estimate', ['public'], 'GET', params, { 'cost': 1 });
    }
    publicGetFundingRatesHistorical(params = {}) {
        return this.request('funding_rates/historical', ['public'], 'GET', params, { 'cost': 1 });
    }
    privateGetBalance(params = {}) {
        return this.request('balance', ['private'], 'GET', params, { 'cost': 5 });
    }
    privateGetPositions(params = {}) {
        return this.request('positions', ['private'], 'GET', params, { 'cost': 1 });
    }
    privateGetOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private'], 'GET', params, { 'cost': 1 });
    }
    privatePostOrders(params = {}) {
        return this.request('orders', ['private'], 'POST', params, { 'cost': 1 });
    }
    privateDeleteOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private'], 'DELETE', params, { 'cost': 1 });
    }
}

exports["default"] = Exchange;
