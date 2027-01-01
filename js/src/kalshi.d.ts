import Exchange from './abstract/kalshi.js';
import type { Balances, Bool, Dict, FundingRate, FundingRateHistory, Int, int, List, Market, NullableDict, Num, Order, OrderBook, OrderSide, OrderType, Position, Str, Strings, Ticker, Tickers, Trade } from './base/types.js';
/**
 * @class kalshi
 * @augments Exchange
 */
export default class kalshi extends Exchange {
    describe(): Dict;
    /**
     * @method
     * @name kalshi#fetchMarkets
     * @description retrieves USD-settled perpetuals across crypto, stocks, ETFs, indices, FX and metals. Amounts are contracts.
     * @see https://docs.kalshi.com/margin-rest/market/get-markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of market structures
     */
    fetchMarkets(params?: Dict): Promise<Market[]>;
    /**
     * @ignore
     * @method
     * @name kalshi#parsePerpetualTicker
     * @description strips the version digits the demo environment appends to a ticker
     * @param {object} market a row of the markets endpoint
     * @returns {string} the ticker without its version, KXBTCPERP for KXBTCPERP2
     */
    parsePerpetualTicker(market: Dict): string;
    /**
     * @ignore
     * @method
     * @name kalshi#parseBaseId
     * @description reads the base of a perpetual from its index for crypto and equities, and from its ticker for FX, metals and indices
     * @param {object} market a row of the markets endpoint
     * @returns {string|undefined} the base id, undefined for an asset class or a crypto index that is not supported
     */
    parseBaseId(market: Dict): Str;
    /**
     * @ignore
     * @method
     * @name kalshi#isListedPerpetual
     * @description tells if a row of the markets endpoint is a perpetual this class supports, the endpoint also returns event contracts and dated or finalized rows
     * @param {object} market a row of the markets endpoint
     * @returns {boolean} true if parseMarket can parse the row
     */
    isListedPerpetual(market: Dict): boolean;
    parseMarket(market: Dict): Market;
    /**
     * @method
     * @name kalshi#fetchTicker
     * @description fetches the ticker for a perpetual
     * @see https://docs.kalshi.com/margin-rest/market/get-market
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a ticker structure
     */
    fetchTicker(symbol: string, params?: Dict): Promise<Ticker>;
    /**
     * @method
     * @name kalshi#fetchTickers
     * @description fetches tickers for perpetuals
     * @see https://docs.kalshi.com/margin-rest/market/get-markets
     * @param {string[]} [symbols] unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} tickers indexed by symbol
     */
    fetchTickers(symbols?: Strings, params?: Dict): Promise<Tickers>;
    parseTicker(ticker: Dict, market?: Market): Ticker;
    parseContractLevels(levels: List, size: Str): List;
    /**
     * @method
     * @name kalshi#fetchOrderBook
     * @description fetches a two-sided perpetual order book
     * @see https://docs.kalshi.com/margin-rest/market/get-market-orderbook
     * @param {string} symbol unified market symbol
     * @param {int} [limit] maximum levels per side
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an order book structure
     */
    fetchOrderBook(symbol: string, limit?: Int, params?: Dict): Promise<OrderBook>;
    /**
     * @method
     * @name kalshi#fetchTrades
     * @description fetches recent public trades
     * @see https://docs.kalshi.com/margin-rest/market/get-trades
     * @param {string} symbol unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of trade structures
     */
    fetchTrades(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    parseBookSide(side: Str): Str;
    parseTrade(trade: Dict, market?: Market): Trade;
    /**
     * @method
     * @name kalshi#fetchFundingRate
     * @description fetches the provisional rate for the current funding window
     * @see https://docs.kalshi.com/margin-rest/funding/get-funding-rate-estimate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a funding rate structure
     */
    fetchFundingRate(symbol: string, params?: Dict): Promise<FundingRate>;
    parseFundingRate(contract: NullableDict, market?: Market): FundingRate;
    /**
     * @method
     * @name kalshi#fetchFundingRateHistory
     * @description fetches settled funding rates in chronological order
     * @see https://docs.kalshi.com/margin-rest/funding/get-historical-funding-rates
     * @param {string} symbol unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of rates
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of historical funding rates
     */
    fetchFundingRateHistory(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<FundingRateHistory[]>;
    /**
     * @method
     * @name kalshi#fetchBalance
     * @description fetches USD equity and available margin across accessible subaccounts
     * @see https://docs.kalshi.com/margin-rest/portfolio/get-balance
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a balance structure
     */
    fetchBalance(params?: Dict): Promise<Balances>;
    /**
     * @method
     * @name kalshi#fetchPositions
     * @description fetches perpetual positions, preserving separate subaccounts
     * @see https://docs.kalshi.com/margin-rest/portfolio/get-positions
     * @param {string[]} [symbols] unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.subaccount] restrict results to one subaccount
     * @returns {object[]} an array of position structures
     */
    fetchPositions(symbols?: Strings, params?: Dict): Promise<Position[]>;
    parsePosition(position: Dict, market?: Market): Position;
    /**
     * @method
     * @name kalshi#createOrder
     * @description submits a limit order, with the price in USD per underlying asset
     * @see https://docs.kalshi.com/margin-rest/orders/create-order
     * @param {string} symbol unified market symbol
     * @param {string} type only limit orders are supported
     * @param {string} side buy or sell
     * @param {float} amount number of contracts
     * @param {float} price limit price
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] unique client order identifier
     * @param {string} [params.timeInForce] GTC, IOC, FOK or PO
     * @param {boolean} [params.postOnly] only rest on the book
     * @param {boolean} [params.reduceOnly] only reduce a position, requires IOC or FOK
     * @returns {object} an order structure
     */
    createOrder(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, params?: Dict): Promise<Order>;
    /**
     * @method
     * @name kalshi#fetchOrder
     * @description fetches a perpetual order by exchange order ID, the endpoint does not return the original amount, so an order with fills and no cancel reason is reported as closed, including a partly filled order canceled by a market halt or an order group
     * @see https://docs.kalshi.com/margin-rest/orders/get-order
     * @param {string} id exchange order ID
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an order structure
     */
    fetchOrder(id: string, symbol?: Str, params?: Dict): Promise<Order>;
    parseOrder(order: Dict, market?: Market): Order;
    /**
     * @method
     * @name kalshi#cancelOrder
     * @description cancels a resting perpetual order
     * @see https://docs.kalshi.com/margin-rest/orders/cancel-order
     * @param {string} id exchange order ID
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an order structure
     */
    cancelOrder(id: string, symbol?: Str, params?: Dict): Promise<Order>;
    sign(path: string, api?: string[], method?: string, params?: Dict): Dict;
    handleErrors(code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool;
}
