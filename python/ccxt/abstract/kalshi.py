from ccxt.base.types import Entry
_Dict = dict[str, object]


class ImplicitAPI:
    public_get_markets = publicGetMarkets = Entry[_Dict]('markets', ['public'], 'GET', {'cost': 1})
    public_get_markets_ticker = publicGetMarketsTicker = Entry[_Dict]('markets/{ticker}', ['public'], 'GET', {'cost': 1})
    public_get_markets_ticker_orderbook = publicGetMarketsTickerOrderbook = Entry[_Dict]('markets/{ticker}/orderbook', ['public'], 'GET', {'cost': 1})
    public_get_trades = publicGetTrades = Entry[_Dict]('trades', ['public'], 'GET', {'cost': 1})
    public_get_funding_rates_estimate = publicGetFundingRatesEstimate = Entry[_Dict]('funding_rates/estimate', ['public'], 'GET', {'cost': 1})
    public_get_funding_rates_historical = publicGetFundingRatesHistorical = Entry[_Dict]('funding_rates/historical', ['public'], 'GET', {'cost': 1})
    private_get_balance = privateGetBalance = Entry[_Dict]('balance', ['private'], 'GET', {'cost': 5})
    private_get_positions = privateGetPositions = Entry[_Dict]('positions', ['private'], 'GET', {'cost': 1})
    private_get_orders_order_id = privateGetOrdersOrderId = Entry[_Dict]('orders/{order_id}', ['private'], 'GET', {'cost': 1})
    private_post_orders = privatePostOrders = Entry[_Dict]('orders', ['private'], 'POST', {'cost': 1})
    private_delete_orders_order_id = privateDeleteOrdersOrderId = Entry[_Dict]('orders/{order_id}', ['private'], 'DELETE', {'cost': 1})
