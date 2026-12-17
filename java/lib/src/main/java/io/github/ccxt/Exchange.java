package io.github.ccxt;

import io.github.ccxt.errors.*;
import io.github.ccxt.base.*;
import java.util.List;
import java.util.Map;
import java.util.HashMap;
import java.util.concurrent.CompletableFuture;
import java.util.ArrayList;
import java.util.Arrays;
import io.github.ccxt.types.OpenInterest;
import io.github.ccxt.types.Order;
import io.github.ccxt.types.OrderBook;
import io.github.ccxt.ws.WsOrderBook;
import io.github.ccxt.types.Position;
import io.github.ccxt.types.Ticker;
import io.github.ccxt.types.Tickers;
import io.github.ccxt.types.Trade;
import io.github.ccxt.types.TradingFeeInterface;
import java.util.stream.Collectors;
import io.github.ccxt.types.OpenInterests;
import io.github.ccxt.types.TradingFees;
import io.github.ccxt.types.OrderBookL3;

// ----------------------------------------------------------------------------
// Exchange is the thin concrete tier over BaseExchange (which holds all shared
// infrastructure). Regular crypto exchanges extend Exchange; the prediction tier
// (PredictionExchange) extends BaseExchange as an independent sibling — so a
// prediction instance is NOT `instanceof Exchange`, while still reusing every base
// helper via BaseExchange. Mirrors ts/src/base/Exchange.ts
// (`export default class Exchange extends BaseExchange { ...62 trading methods... }`).
//
// The 62 symbol-based trading methods (createOrder/fetchTicker/fetchOrders/editOrder/
// createLimitOrder/... + watch*) are TRANSPILED from that TS class and injected below
// the marker by build/javaTranspiler.ts (transpileBaseMethods). Everything above the
// marker is hand-written: the delegating constructors (Java subclasses do not inherit
// constructors) and the WS-snapshot loadOrderBook.
// ----------------------------------------------------------------------------

public class Exchange extends BaseExchange implements TypedSurface {

    public Exchange() {
        super();
    }

    public Exchange(Object userConfig) {
        super(userConfig);
    }

    /** Capture before scheduling REST. A resubscription can reuse the same book
     * but always installs a new delta buffer. Ignore late success and failure alike. */
    protected final class OrderBookSync {
        private final Client client;
        private final String symbol;
        private final WsOrderBook book;
        private List<Object> cache;

        public OrderBookSync(Client client, String symbol) {
            this.client = client;
            this.symbol = symbol;
            this.book = symbol == null ? null : orderbooks.get(symbol);
            this.cache = book == null ? null : book.cache;
        }

        public void commit(Runnable action) {
            client.runFrame(() -> {
                if (book != null && clients.get(client.url) == client
                        && orderbooks.get(symbol) == book && book.cache == cache) {
                    try {
                        action.run();
                    } finally {
                        // Replay may itself swap buffers before throwing. Its error
                        // handler still owns that buffer until a new subscription.
                        cache = book.cache;
                    }
                }
            });
        }
    }

    /** Bind the subscription before the worker starts, even if it is scheduled late. */
    protected void spawnOrderBook(Client client, Object messageHash, String symbol, Object limit, Object params) {
        var sync = new OrderBookSync(client, symbol);
        spawn(() -> loadOrderBook(sync, messageHash, limit, params));
    }

    public void loadOrderBook(Client client, Object messageHash, String symbol, Object limit, Object params) {
        loadOrderBook(new OrderBookSync(client, symbol), messageHash, limit, params);
    }

    @SuppressWarnings("unchecked")
    private void loadOrderBook(OrderBookSync sync, Object messageHash, Object limit, Object params) {
        Client client = sync.client;
        if (sync.book == null) {
            client.reject(new ExchangeError(this.id + " loadOrderBook() orderbook is not initiated"), messageHash);
            return;
        }
        try {
            int maxRetries = ((Number) this.handleOption("watchOrderBook", "snapshotMaxRetries", 3)).intValue();
            Long depth = limit == null ? null : ((Number) limit).longValue();
            for (int attempt = 0; attempt < maxRetries; attempt++) {
                Map<String, Object> callParams = params == null ? new HashMap<>() : (Map<String, Object>) params;
                Object snapshot = this.fetchRestOrderBookSafe(sync.symbol, depth, callParams).join();
                // Only retry a current subscription whose snapshot predates the buffer.
                boolean[] retry = { false };
                sync.commit(() -> {
                    Long index = this.getCacheIndex(snapshot, sync.cache);
                    if (index == null || index < 0L) {
                        retry[0] = true;
                        return;
                    }
                    sync.book.reset(snapshot);
                    this.handleBookDeltas(sync.book, sync.cache.subList(index.intValue(), sync.cache.size()));
                    sync.cache.clear();
                    client.resolve(sync.book, messageHash);
                });
                if (!retry[0]) return;
            }
            throw new ExchangeError(this.id + " nonce is behind the cache after " + maxRetries + " tries.");
        } catch (Exception error) {
            // Drop only the failed subscription. Never recurse with broken state (#24224).
            sync.commit(() -> {
                client.reject(error, messageHash);
                if (client.error == null) client.error = error;
                this.orderbooks.put(sync.symbol, this.orderBook());
                this.clients.remove(client.url, client);
                client.close();
            });
        }
    }

    /** Overload for 3-arg calls (without limit and params). */
    public void loadOrderBook(Client client, Object messageHash, String symbol) {
        loadOrderBook(client, messageHash, symbol, null, null);
    }

    // ------------------------------------------------------------------------
    // METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT

    public CompletableFuture<Order> closePosition(String symbol, String side, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " closePosition() is not supported yet")));
    }

    public CompletableFuture<List<Position>> closeAllPositions(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " closeAllPositions() is not supported yet")));
    }

    public CompletableFuture<List<Order>> editOrders(List<?> orders, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " editOrders() is not supported yet")));
    }

    public CompletableFuture<List<Order>> fetchCanceledAndClosedOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchCanceledAndClosedOrders() is not supported yet")));
    }

    public CompletableFuture<List<Position>> fetchPositionHistory(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchPositionHistoryCore(symbol, since, limit, parameters));
    }

    private List<Position> fetchPositionHistoryCore(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name exchange#fetchPositionHistory
         * @description fetches the history of margin added or reduced from contract isolated positions
         * @param {string} [symbol] unified market symbol
         * @param {int} [since] timestamp in ms of the position
         * @param {int} [limit] the maximum amount of candles to fetch, default=1000
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
         */
        if (((((((this.has) == null ? null : (this.has).get("fetchPositionsHistory"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchPositionsHistory")), false)))) {
            return (this.fetchPositionsHistory(new ArrayList<String>(Arrays.asList(symbol)), since, limit, parameters)).join();
        } else {
            throw new NotSupported((this.id + " fetchPositionHistory () is not supported yet"));
        }
    }

    public CompletableFuture<List<Position>> fetchPositionsHistory(List<String> symbols, Long since, Long limit, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#fetchPositionsHistory
         * @description fetches the history of margin added or reduced from contract isolated positions
         * @param {string} [symbol] unified market symbol
         * @param {int} [since] timestamp in ms of the position
         * @param {int} [limit] the maximum amount of candles to fetch, default=1000
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositionsHistory () is not supported yet")));
    }

    public CompletableFuture<List<Position>> fetchPositionsRisk(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositionsRisk() is not supported yet")));
    }

    public CompletableFuture<List<Position>> fetchPositionsForSymbol(String symbol, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#fetchPositionsForSymbol
         * @description fetches all open positions for specific symbol, unlike fetchPositions (which is designed to work with multiple symbols) so this method might be preffered for one-market position, because of less rate-limit consumption and speed
         * @param {string} symbol unified market symbol
         * @param {object} params extra parameters specific to the endpoint
         * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure} with maximum 3 items - possible one position for "one-way" mode, and possible two positions (long & short) for "two-way" (a.k.a. hedge) mode
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositionsForSymbol() is not supported yet")));
    }

    public CompletableFuture<List<Position>> fetchPositionsForSymbolWs(String symbol, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#fetchPositionsForSymbol
         * @description fetches all open positions for specific symbol, unlike fetchPositions (which is designed to work with multiple symbols) so this method might be preffered for one-market position, because of less rate-limit consumption and speed
         * @param {string} symbol unified market symbol
         * @param {object} params extra parameters specific to the endpoint
         * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure} with maximum 3 items - possible one position for "one-way" mode, and possible two positions (long & short) for "two-way" (a.k.a. hedge) mode
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositionsForSymbol() is not supported yet")));
    }

    public CompletableFuture<Position> watchPosition(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchPosition() is not supported yet")));
    }

    public CompletableFuture<List<Trade>> watchMyTradesForSymbols(List<String> symbols, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchMyTradesForSymbols() is not supported yet")));
    }

    public CompletableFuture<List<Trade>> watchTradesForSymbols(List<String> symbols, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchTradesForSymbols() is not supported yet")));
    }

    public CompletableFuture<Tickers> fetchBidsAsks(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchBidsAsks() is not supported yet")));
    }

    public CompletableFuture<Ticker> fetchMarkPrice(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchMarkPriceCore(symbol, parameters));
    }

    private Ticker fetchMarkPriceCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchMarkPrices"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchMarkPrices")), false)))) {
            (this.loadMarkets(false, new HashMap<String, Object>())).join();
            Map<String, Object> market = this.market(symbol);
            String symbolResolved = (String) (((market) == null ? null : (market).get("symbol")));
            Map<String, Object> tickers = (Map<String, Object>) (Object) ((this.fetchMarkPrices(new ArrayList<String>(Arrays.asList(symbolResolved)), parameters)).join());
            Map<String, Object> ticker = this.safeDict(tickers, symbolResolved, (Map<String, Object>) null);
            if (((ticker) == null)) {
                throw new NullResponse(((this.id + " fetchMarkPrices() could not find a ticker for ") + symbolResolved));
            } else {
                return new Ticker(ticker);
            }
        } else {
            throw new NotSupported((this.id + " fetchMarkPrices() is not supported yet"));
        }
    }

    public CompletableFuture<Tickers> fetchMarkPrices(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchMarkPrices() is not supported yet")));
    }

    public CompletableFuture<Tickers> watchBidsAsks(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchBidsAsks() is not supported yet")));
    }

    public CompletableFuture<Ticker> watchMarkPrice(String symbol, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#watchMarkPrice
         * @description watches a mark price for a specific market
         * @param {string} symbol unified symbol of the market to fetch the ticker for
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchMarkPrice () is not supported yet")));
    }

    public CompletableFuture<Tickers> watchMarkPrices(List<String> symbols, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#watchMarkPrices
         * @description watches the mark price for all markets
         * @param {string[]} symbols unified symbol of the market to fetch the ticker for
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchMarkPrices () is not supported yet")));
    }

    public CompletableFuture<OrderBookL3> fetchL3OrderBook(Object symbol, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new BadRequest((this.id + " fetchL3OrderBook() is not supported yet")));
    }

    public CompletableFuture<OrderBook> watchOrderBookForSymbols(List<String> symbols, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchOrderBookForSymbols() is not supported yet")));
    }

    public CompletableFuture<List<Order>> watchOrdersForSymbols(List<String> symbols, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchOrdersForSymbols() is not supported yet")));
    }

    public CompletableFuture<List<Order>> cancelAllOrdersWs(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelAllOrdersWs() is not supported yet")));
    }

    public CompletableFuture<Order> cancelOrderWs(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelOrderWs() is not supported yet")));
    }

    public CompletableFuture<List<Order>> cancelOrdersWs(List<String> ids, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelOrdersWs() is not supported yet")));
    }

    public CompletableFuture<Order> createLimitBuyOrderWs(String symbol, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createLimitBuyOrderWsCore(symbol, amount, price, parameters));
    }

    private Order createLimitBuyOrderWsCore(String symbol, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrderWs(symbol, "limit", "buy", amount, price, parameters)).join();
    }

    public CompletableFuture<Order> createLimitOrderWs(String symbol, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createLimitOrderWsCore(symbol, side, amount, price, parameters));
    }

    private Order createLimitOrderWsCore(String symbol, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrderWs(symbol, "limit", side, amount, price, parameters)).join();
    }

    public CompletableFuture<Order> createLimitSellOrderWs(String symbol, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createLimitSellOrderWsCore(symbol, amount, price, parameters));
    }

    private Order createLimitSellOrderWsCore(String symbol, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrderWs(symbol, "limit", "sell", amount, price, parameters)).join();
    }

    public CompletableFuture<Order> createMarketBuyOrderWs(String symbol, Double amount, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketBuyOrderWsCore(symbol, amount, parameters));
    }

    private Order createMarketBuyOrderWsCore(String symbol, Double amount, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrderWs(symbol, "market", "buy", amount, null, parameters)).join();
    }

    public CompletableFuture<Order> createMarketOrderWithCostWs(String symbol, String side, Object cost, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketOrderWithCostWsCore(symbol, side, cost, parameters));
    }

    private Order createMarketOrderWithCostWsCore(String symbol, String side, Object cost, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createMarketOrderWithCostWs
         * @description create a market order by providing the symbol, side and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} side 'buy' or 'sell'
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ((((((((((this.has) == null ? null : (this.has).get("createMarketOrderWithCostWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketOrderWithCostWs")), false))))) || (((((((((((this.has) == null ? null : (this.has).get("createMarketBuyOrderWithCostWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketBuyOrderWithCostWs")), false))))) && ((((((((this.has) == null ? null : (this.has).get("createMarketSellOrderWithCostWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketSellOrderWithCostWs")), false)))))))))) {
            return (this.createOrderWs(symbol, "market", side, (((Number) (cost)) == null ? null : Double.valueOf(((Number) (cost)).doubleValue())), 1.0, parameters)).join();
        }
        throw new NotSupported((this.id + " createMarketOrderWithCostWs() is not supported yet"));
    }

    public CompletableFuture<Order> createMarketOrderWs(String symbol, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketOrderWsCore(symbol, side, amount, price, parameters));
    }

    private Order createMarketOrderWsCore(String symbol, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrderWs(symbol, "market", side, amount, price, parameters)).join();
    }

    public CompletableFuture<Order> createMarketSellOrderWs(String symbol, Double amount, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketSellOrderWsCore(symbol, amount, parameters));
    }

    private Order createMarketSellOrderWsCore(String symbol, Double amount, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrderWs(symbol, "market", "sell", amount, null, parameters)).join();
    }

    public CompletableFuture<Order> createOrderWithTakeProfitAndStopLossWs(String symbol, String type, String side, Double amount, Double price, Object takeProfit, Object stopLoss, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createOrderWithTakeProfitAndStopLossWsCore(symbol, type, side, amount, price, takeProfit, stopLoss, parameters));
    }

    private Order createOrderWithTakeProfitAndStopLossWsCore(String symbol, String type, String side, Double amount, Double price, Object takeProfit, Object stopLoss, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createOrderWithTakeProfitAndStopLossWs
         * @description create an order with a stop loss or take profit attached (type 3)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} [takeProfit] the take profit price, in units of the quote currency
         * @param {float} [stopLoss] the stop loss price, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @param {string} [params.takeProfitType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.stopLossType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.takeProfitPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {string} [params.stopLossPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {float} [params.takeProfitLimitPrice] *not available on all exchanges* limit price for a limit take profit order
         * @param {float} [params.stopLossLimitPrice] *not available on all exchanges* stop loss for a limit stop loss order
         * @param {float} [params.takeProfitAmount] *not available on all exchanges* the amount for a take profit
         * @param {float} [params.stopLossAmount] *not available on all exchanges* the amount for a stop loss
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        Map<String, Object> paramsValue = (Map<String, Object>) (Object) (this.setTakeProfitAndStopLossParams(symbol, type, side, amount, price, takeProfit, stopLoss, parameters));
        if (((((((this.has) == null ? null : (this.has).get("createOrderWithTakeProfitAndStopLossWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createOrderWithTakeProfitAndStopLossWs")), false)))) {
            return (this.createOrderWs(symbol, type, side, amount, price, paramsValue)).join();
        }
        throw new NotSupported((this.id + " createOrderWithTakeProfitAndStopLossWs() is not supported yet"));
    }

    public CompletableFuture<Order> createOrderWs(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createOrderWs() is not supported yet")));
    }

    public CompletableFuture<List<Order>> createOrdersWs(List<?> orders, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#createOrdersWs
         * @description create a list of trade orders
         * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createOrdersWs () is not supported yet")));
    }

    public CompletableFuture<Order> createPostOnlyOrderWs(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createPostOnlyOrderWsCore(symbol, type, side, amount, price, parameters));
    }

    private Order createPostOnlyOrderWsCore(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("createPostOnlyOrderWs"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createPostOnlyOrderWs")), false)))) {
            throw new NotSupported((this.id + " createPostOnlyOrderWs() is not supported yet"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("postOnly", true);
        Map<String, Object> query = this.extend(parameters, _m0);
        return (this.createOrderWs(symbol, type, side, amount, price, query)).join();
    }

    public CompletableFuture<Order> createReduceOnlyOrderWs(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createReduceOnlyOrderWsCore(symbol, type, side, amount, price, parameters));
    }

    private Order createReduceOnlyOrderWsCore(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("createReduceOnlyOrderWs"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createReduceOnlyOrderWs")), false)))) {
            throw new NotSupported((this.id + " createReduceOnlyOrderWs() is not supported yet"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("reduceOnly", true);
        Map<String, Object> query = this.extend(parameters, _m0);
        return (this.createOrderWs(symbol, type, side, amount, price, query)).join();
    }

    public CompletableFuture<Order> createStopLimitOrderWs(String symbol, String side, Double amount, Double price, Double triggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createStopLimitOrderWsCore(symbol, side, amount, price, triggerPrice, parameters));
    }

    private Order createStopLimitOrderWsCore(String symbol, String side, Double amount, Double price, Double triggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("createStopLimitOrderWs"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createStopLimitOrderWs")), false)))) {
            throw new NotSupported((this.id + " createStopLimitOrderWs() is not supported yet"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("stopPrice", triggerPrice);
        Map<String, Object> query = this.extend(parameters, _m0);
        return (this.createOrderWs(symbol, "limit", side, amount, price, query)).join();
    }

    public CompletableFuture<Order> createStopLossOrderWs(String symbol, String type, String side, Double amount, Double price, Object stopLossPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createStopLossOrderWsCore(symbol, type, side, amount, price, stopLossPrice, parameters));
    }

    private Order createStopLossOrderWsCore(String symbol, String type, String side, Double amount, Double price, Object stopLossPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createStopLossOrderWs
         * @description create a trigger stop loss order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} stopLossPrice the price to trigger the stop loss order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((stopLossPrice) == null)) {
            throw new ArgumentsRequired((this.id + " createStopLossOrderWs() requires a stopLossPrice argument"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("stopLossPrice", stopLossPrice);
        Map<String, Object> paramsExtended = this.extend(parameters, _m0);
        if (((((((this.has) == null ? null : (this.has).get("createStopLossOrderWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createStopLossOrderWs")), false)))) {
            return (this.createOrderWs(symbol, type, side, amount, price, paramsExtended)).join();
        }
        throw new NotSupported((this.id + " createStopLossOrderWs() is not supported yet"));
    }

    public CompletableFuture<Order> createStopMarketOrderWs(String symbol, String side, Double amount, Double triggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createStopMarketOrderWsCore(symbol, side, amount, triggerPrice, parameters));
    }

    private Order createStopMarketOrderWsCore(String symbol, String side, Double amount, Double triggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("createStopMarketOrderWs"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createStopMarketOrderWs")), false)))) {
            throw new NotSupported((this.id + " createStopMarketOrderWs() is not supported yet"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("stopPrice", triggerPrice);
        Map<String, Object> query = this.extend(parameters, _m0);
        return (this.createOrderWs(symbol, "market", side, amount, null, query)).join();
    }

    public CompletableFuture<Order> createStopOrderWs(String symbol, String type, String side, Double amount, Double price, Object triggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createStopOrderWsCore(symbol, type, side, amount, price, triggerPrice, parameters));
    }

    private Order createStopOrderWsCore(String symbol, String type, String side, Double amount, Double price, Object triggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("createStopOrderWs"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createStopOrderWs")), false)))) {
            throw new NotSupported((this.id + " createStopOrderWs() is not supported yet"));
        }
        if (((triggerPrice) == null)) {
            throw new ArgumentsRequired((this.id + " createStopOrderWs() requires a stopPrice argument"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("stopPrice", triggerPrice);
        Map<String, Object> query = this.extend(parameters, _m0);
        return (this.createOrderWs(symbol, type, side, amount, price, query)).join();
    }

    public CompletableFuture<Order> createTakeProfitOrderWs(String symbol, String type, String side, Double amount, Double price, Object takeProfitPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createTakeProfitOrderWsCore(symbol, type, side, amount, price, takeProfitPrice, parameters));
    }

    private Order createTakeProfitOrderWsCore(String symbol, String type, String side, Double amount, Double price, Object takeProfitPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createTakeProfitOrderWs
         * @description create a trigger take profit order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} takeProfitPrice the price to trigger the take profit order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((takeProfitPrice) == null)) {
            throw new ArgumentsRequired((this.id + " createTakeProfitOrderWs() requires a takeProfitPrice argument"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("takeProfitPrice", takeProfitPrice);
        Map<String, Object> paramsExtended = this.extend(parameters, _m0);
        if (((((((this.has) == null ? null : (this.has).get("createTakeProfitOrderWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createTakeProfitOrderWs")), false)))) {
            return (this.createOrderWs(symbol, type, side, amount, price, paramsExtended)).join();
        }
        throw new NotSupported((this.id + " createTakeProfitOrderWs() is not supported yet"));
    }

    public CompletableFuture<Order> createTrailingAmountOrderWs(String symbol, String type, String side, Double amount, Double price, Object trailingAmount, Object trailingTriggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createTrailingAmountOrderWsCore(symbol, type, side, amount, price, trailingAmount, trailingTriggerPrice, parameters));
    }

    private Order createTrailingAmountOrderWsCore(String symbol, String type, String side, Double amount, Double price, Object trailingAmount, Object trailingTriggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createTrailingAmountOrderWs
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingAmount
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingAmount the quote amount to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((trailingAmount) == null)) {
            throw new ArgumentsRequired((this.id + " createTrailingAmountOrderWs() requires a trailingAmount argument"));
        }
        (parameters).put("trailingAmount", trailingAmount);
        if (((trailingTriggerPrice) != null)) {
            (parameters).put("trailingTriggerPrice", trailingTriggerPrice);
        }
        if (((((((this.has) == null ? null : (this.has).get("createTrailingAmountOrderWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createTrailingAmountOrderWs")), false)))) {
            return (this.createOrderWs(symbol, type, side, amount, price, parameters)).join();
        }
        throw new NotSupported((this.id + " createTrailingAmountOrderWs() is not supported yet"));
    }

    public CompletableFuture<Order> createTrailingPercentOrderWs(String symbol, String type, String side, Double amount, Double price, Object trailingPercent, Object trailingTriggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createTrailingPercentOrderWsCore(symbol, type, side, amount, price, trailingPercent, trailingTriggerPrice, parameters));
    }

    private Order createTrailingPercentOrderWsCore(String symbol, String type, String side, Double amount, Double price, Object trailingPercent, Object trailingTriggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createTrailingPercentOrderWs
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingPercent
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingPercent the percent to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((trailingPercent) == null)) {
            throw new ArgumentsRequired((this.id + " createTrailingPercentOrderWs() requires a trailingPercent argument"));
        }
        (parameters).put("trailingPercent", trailingPercent);
        if (((trailingTriggerPrice) != null)) {
            (parameters).put("trailingTriggerPrice", trailingTriggerPrice);
        }
        if (((((((this.has) == null ? null : (this.has).get("createTrailingPercentOrderWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createTrailingPercentOrderWs")), false)))) {
            return (this.createOrderWs(symbol, type, side, amount, price, parameters)).join();
        }
        throw new NotSupported((this.id + " createTrailingPercentOrderWs() is not supported yet"));
    }

    public CompletableFuture<Order> createTriggerOrderWs(String symbol, String type, String side, Double amount, Double price, Object triggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createTriggerOrderWsCore(symbol, type, side, amount, price, triggerPrice, parameters));
    }

    private Order createTriggerOrderWsCore(String symbol, String type, String side, Double amount, Double price, Object triggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createTriggerOrderWs
         * @description create a trigger stop order (type 1)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} triggerPrice the price to trigger the stop order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((triggerPrice) == null)) {
            throw new ArgumentsRequired((this.id + " createTriggerOrderWs() requires a triggerPrice argument"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("triggerPrice", triggerPrice);
        Map<String, Object> paramsExtended = this.extend(parameters, _m0);
        if (((((((this.has) == null ? null : (this.has).get("createTriggerOrderWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createTriggerOrderWs")), false)))) {
            return (this.createOrderWs(symbol, type, side, amount, price, paramsExtended)).join();
        }
        throw new NotSupported((this.id + " createTriggerOrderWs() is not supported yet"));
    }

    public CompletableFuture<Order> editOrderWs(String id, String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.editOrderWsCore(id, symbol, type, side, amount, price, parameters));
    }

    private Order editOrderWsCore(String id, String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((amount) == null)) {
            throw new ArgumentsRequired((this.id + " editOrderWs() requires an amount argument"));
        }
        (this.cancelOrderWs(id, symbol, new HashMap<String, Object>())).join();
        return (this.createOrderWs(symbol, type, side, amount, price, parameters)).join();
    }

    public CompletableFuture<List<Order>> fetchClosedOrdersWs(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchClosedOrdersWsCore(symbol, since, limit, parameters));
    }

    private List<Order> fetchClosedOrdersWsCore(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchOrdersWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchOrdersWs")), false)))) {
            List<Object> orders = (List<Object>) (Object) ((this.fetchOrdersWs(symbol, since, limit, parameters)).join());
            return ((List<?>) ((List<Object>) (Object) (this.filterBy(orders, "status", "closed")))).stream().map(Order::new).collect(Collectors.toList());
        }
        throw new NotSupported((this.id + " fetchClosedOrdersWs() is not supported yet"));
    }

    public CompletableFuture<List<Trade>> fetchMyTradesWs(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchMyTradesWs() is not supported yet")));
    }

    public CompletableFuture<List<Order>> fetchOpenOrdersWs(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchOpenOrdersWsCore(symbol, since, limit, parameters));
    }

    private List<Order> fetchOpenOrdersWsCore(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchOrdersWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchOrdersWs")), false)))) {
            List<Object> orders = (List<Object>) (Object) ((this.fetchOrdersWs(symbol, since, limit, parameters)).join());
            return ((List<?>) ((List<Object>) (Object) (this.filterBy(orders, "status", "open")))).stream().map(Order::new).collect(Collectors.toList());
        }
        throw new NotSupported((this.id + " fetchOpenOrdersWs() is not supported yet"));
    }

    public CompletableFuture<OrderBook> fetchOrderBookWs(String symbol, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrderBookWs() is not supported yet")));
    }

    public CompletableFuture<Order> fetchOrderWs(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrderWs() is not supported yet")));
    }

    public CompletableFuture<List<Order>> fetchOrdersWs(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrdersWs() is not supported yet")));
    }

    public CompletableFuture<List<Position>> fetchPositionWs(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositionWs() is not supported yet")));
    }

    public CompletableFuture<List<Position>> fetchPositionsWs(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositions() is not supported yet")));
    }

    public CompletableFuture<Ticker> fetchTickerWs(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchTickerWsCore(symbol, parameters));
    }

    private Ticker fetchTickerWsCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchTickersWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchTickersWs")), false)))) {
            (this.loadMarkets(false, new HashMap<String, Object>())).join();
            Map<String, Object> market = this.market(symbol);
            String symbolResolved = (String) (((market) == null ? null : (market).get("symbol")));
            Map<String, Object> tickers = (Map<String, Object>) (Object) ((this.fetchTickersWs(new ArrayList<String>(Arrays.asList(symbolResolved)), parameters)).join());
            Map<String, Object> ticker = this.safeDict(tickers, symbolResolved, (Map<String, Object>) null);
            if (((ticker) == null)) {
                throw new NullResponse(((this.id + " fetchTickerWs() could not find a ticker for ") + symbolResolved));
            } else {
                return new Ticker(ticker);
            }
        } else {
            throw new NotSupported((this.id + " fetchTickerWs() is not supported yet"));
        }
    }

    public CompletableFuture<Tickers> fetchTickersWs(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTickersWs() is not supported yet")));
    }

    public CompletableFuture<List<Trade>> fetchTradesWs(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTradesWs() is not supported yet")));
    }

    public CompletableFuture<List<Trade>> fetchTrades(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTrades() is not supported yet")));
    }

    public CompletableFuture<List<Trade>> watchTrades(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchTrades() is not supported yet")));
    }

    public CompletableFuture<OrderBook> fetchOrderBook(String symbol, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrderBook() is not supported yet")));
    }

    public CompletableFuture<Object> fetchRestOrderBookSafe(String symbol, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchRestOrderBookSafeCore(symbol, limit, parameters));
    }

    private Object fetchRestOrderBookSafeCore(String symbol, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<?> _arr0 = (List<?>) (this.handleOptionIntegerAndParams(parameters, "watchOrderBook", "maxRetries", 3L));
        Long fetchSnapshotMaxRetries = (((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0))) == null ? null : Long.valueOf(((Number) ((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0)))).longValue()));
        Map<String, Object> fetchParams = (Map<String, Object>) (Object) ((_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1)));
        for (int i = 0; i < java.util.Objects.requireNonNullElse(fetchSnapshotMaxRetries, 0L).intValue(); i++) {
            try {
                Map<String, Object> orderBook = (this.fetchOrderBook(symbol, limit, fetchParams)).join();
                return orderBook;
            } catch (Throwable _ex1) {
                Throwable e = (_ex1 instanceof java.util.concurrent.CompletionException && _ex1.getCause() != null) ? _ex1.getCause() : _ex1;
                if (java.util.Objects.equals((((long) (i) + 1L)), fetchSnapshotMaxRetries)) {
                    throw (e instanceof RuntimeException ? (RuntimeException) (e) : new RuntimeException((Throwable) (e)));
                }
            }
        }
        return null;
    }

    public CompletableFuture<OrderBook> watchOrderBook(String symbol, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchOrderBook() is not supported yet")));
    }

    public CompletableFuture<OpenInterest> fetchOpenInterest(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchOpenInterestCore(symbol, parameters));
    }

    private OpenInterest fetchOpenInterestCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchOpenInterests"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchOpenInterests")), false)))) {
            Map<String, Object> openInterests = (Map<String, Object>) (Object) ((this.fetchOpenInterests(new ArrayList<String>(Arrays.asList(symbol)), parameters)).join());
            Map<String, Object> openInterest = this.safeDict(openInterests, symbol, (Map<String, Object>) null);
            return new OpenInterest(openInterest);
        } else {
            throw new NotSupported((this.id + " fetchOpenInterest() is not supported yet"));
        }
    }

    public CompletableFuture<OrderBook> fetchL2OrderBook(String symbol, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchL2OrderBookCore(symbol, limit, parameters));
    }

    private OrderBook fetchL2OrderBookCore(String symbol, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Map<String, Object> orderbook = (this.fetchOrderBook(symbol, limit, parameters)).join();
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("asks", this.sortBy(this.aggregate(((orderbook) == null ? null : (orderbook).get("asks"))), 0L));
        _m0.put("bids", this.sortBy(this.aggregate(((orderbook) == null ? null : (orderbook).get("bids"))), 0L, true));
        return new OrderBook(this.extend(orderbook, _m0));
    }

    public CompletableFuture<Order> editLimitBuyOrder(String id, String symbol, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.editLimitBuyOrderCore(id, symbol, amount, price, parameters));
    }

    private Order editLimitBuyOrderCore(String id, String symbol, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.editLimitOrder(id, symbol, "buy", amount, price, parameters)).join();
    }

    public CompletableFuture<Order> editLimitSellOrder(String id, String symbol, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.editLimitSellOrderCore(id, symbol, amount, price, parameters));
    }

    private Order editLimitSellOrderCore(String id, String symbol, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.editLimitOrder(id, symbol, "sell", amount, price, parameters)).join();
    }

    public CompletableFuture<Order> editLimitOrder(String id, String symbol, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.editLimitOrderCore(id, symbol, side, amount, price, parameters));
    }

    private Order editLimitOrderCore(String id, String symbol, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.editOrder(id, symbol, "limit", side, amount, price, parameters)).join();
    }

    public CompletableFuture<Order> editOrder(String id, String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.editOrderCore(id, symbol, type, side, amount, price, parameters));
    }

    private Order editOrderCore(String id, String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((amount) == null)) {
            throw new ArgumentsRequired((this.id + " editOrder() requires an amount argument"));
        }
        (this.cancelOrder(id, symbol, new HashMap<String, Object>())).join();
        return (this.createOrder(symbol, type, side, amount, price, parameters)).join();
    }

    public CompletableFuture<Order> editOrderWithClientOrderId(Object clientOrderId, String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.editOrderWithClientOrderIdCore(clientOrderId, symbol, type, side, amount, price, parameters));
    }

    private Order editOrderWithClientOrderIdCore(Object clientOrderId, String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("clientOrderId", clientOrderId);
        Map<String, Object> extendedParams = this.extend(parameters, _m0);
        return (this.editOrder("", symbol, type, side, amount, price, extendedParams)).join();
    }

    public CompletableFuture<Position> fetchPosition(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPosition() is not supported yet")));
    }

    public CompletableFuture<List<Position>> watchPositions(List<String> symbols, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchPositions() is not supported yet")));
    }

    public CompletableFuture<List<Position>> watchPositionForSymbols(List<String> symbols, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.watchPositionForSymbolsCore(symbols, since, limit, parameters));
    }

    private List<Position> watchPositionForSymbolsCore(List<String> symbols, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.watchPositions(symbols, since, limit, parameters)).join();
    }

    public CompletableFuture<List<Position>> fetchPositions(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositions() is not supported yet")));
    }

    public CompletableFuture<Ticker> fetchTicker(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchTickerCore(symbol, parameters));
    }

    private Ticker fetchTickerCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchTickers"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchTickers")), false)))) {
            (this.loadMarkets(false, new HashMap<String, Object>())).join();
            Map<String, Object> market = this.market(symbol);
            String symbolResolved = (String) (((market) == null ? null : (market).get("symbol")));
            Map<String, Object> tickers = (Map<String, Object>) (Object) ((this.fetchTickers(new ArrayList<String>(Arrays.asList(symbolResolved)), parameters)).join());
            Map<String, Object> ticker = this.safeDict(tickers, symbolResolved, (Map<String, Object>) null);
            if (((ticker) == null)) {
                throw new NullResponse(((this.id + " fetchTickers() could not find a ticker for ") + symbolResolved));
            } else {
                return new Ticker(ticker);
            }
        } else {
            throw new NotSupported((this.id + " fetchTicker() is not supported yet"));
        }
    }

    public CompletableFuture<Ticker> watchTicker(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchTicker() is not supported yet")));
    }

    public CompletableFuture<Tickers> fetchTickers(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTickers() is not supported yet")));
    }

    public CompletableFuture<Tickers> watchTickers(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchTickers() is not supported yet")));
    }

    public CompletableFuture<Order> fetchOrder(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrder() is not supported yet")));
    }

    /**
     * @method
     * @name fetchOrderWithClientOrderId
     * @description create a market order by providing the symbol, side and cost
     * @param {string} clientOrderId client order Id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    public CompletableFuture<Order> fetchOrderWithClientOrderId(Object clientOrderId, String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchOrderWithClientOrderIdCore(clientOrderId, symbol, parameters));
    }

    private Order fetchOrderWithClientOrderIdCore(Object clientOrderId, String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("clientOrderId", clientOrderId);
        Map<String, Object> extendedParams = this.extend(parameters, _m0);
        return (this.fetchOrder("", symbol, extendedParams)).join();
    }

    public CompletableFuture<String> fetchOrderStatus(String id, String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchOrderStatusCore(id, symbol, parameters));
    }

    private String fetchOrderStatusCore(String id, String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // TODO: TypeScript: change method signature by replacing
        // Promise<string> with Promise<Order['status']>.
        Map<String, Object> order = (this.fetchOrder(id, symbol, parameters)).join();
        return this.safeString(order, "status");
    }

    public CompletableFuture<Order> fetchUnifiedOrder(Object order, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchUnifiedOrderCore(order, parameters));
    }

    private Order fetchUnifiedOrderCore(Object order, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.fetchOrder(this.safeString(order, "id", ""), this.safeString(order, "symbol"), parameters)).join();
    }

    public CompletableFuture<Order> createOrder(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createOrder() is not supported yet")));
    }

    public CompletableFuture<Order> createTrailingAmountOrder(String symbol, String type, String side, Double amount, Double price, Object trailingAmount, Object trailingTriggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createTrailingAmountOrderCore(symbol, type, side, amount, price, trailingAmount, trailingTriggerPrice, parameters));
    }

    private Order createTrailingAmountOrderCore(String symbol, String type, String side, Double amount, Double price, Object trailingAmount, Object trailingTriggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createTrailingAmountOrder
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingAmount
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingAmount the quote amount to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((trailingAmount) == null)) {
            throw new ArgumentsRequired((this.id + " createTrailingAmountOrder() requires a trailingAmount argument"));
        }
        (parameters).put("trailingAmount", trailingAmount);
        if (((trailingTriggerPrice) != null)) {
            (parameters).put("trailingTriggerPrice", trailingTriggerPrice);
        }
        if (((((((this.has) == null ? null : (this.has).get("createTrailingAmountOrder"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createTrailingAmountOrder")), false)))) {
            return (this.createOrder(symbol, type, side, amount, price, parameters)).join();
        }
        throw new NotSupported((this.id + " createTrailingAmountOrder() is not supported yet"));
    }

    public CompletableFuture<Order> createTrailingPercentOrder(String symbol, String type, String side, Double amount, Double price, Double trailingPercent, Double trailingTriggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createTrailingPercentOrderCore(symbol, type, side, amount, price, trailingPercent, trailingTriggerPrice, parameters));
    }

    private Order createTrailingPercentOrderCore(String symbol, String type, String side, Double amount, Double price, Double trailingPercent, Double trailingTriggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createTrailingPercentOrder
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingPercent
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingPercent the percent to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((trailingPercent) == null)) {
            throw new ArgumentsRequired((this.id + " createTrailingPercentOrder() requires a trailingPercent argument"));
        }
        (parameters).put("trailingPercent", trailingPercent);
        if (((trailingTriggerPrice) != null)) {
            (parameters).put("trailingTriggerPrice", trailingTriggerPrice);
        }
        if (((((((this.has) == null ? null : (this.has).get("createTrailingPercentOrder"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createTrailingPercentOrder")), false)))) {
            return (this.createOrder(symbol, type, side, amount, price, parameters)).join();
        }
        throw new NotSupported((this.id + " createTrailingPercentOrder() is not supported yet"));
    }

    public CompletableFuture<Order> createMarketOrderWithCost(String symbol, String side, Double cost, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketOrderWithCostCore(symbol, side, cost, parameters));
    }

    private Order createMarketOrderWithCostCore(String symbol, String side, Double cost, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createMarketOrderWithCost
         * @description create a market order by providing the symbol, side and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} side 'buy' or 'sell'
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ((((((((((this.has) == null ? null : (this.has).get("createMarketOrderWithCost"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketOrderWithCost")), false))))) || (((((((((((this.has) == null ? null : (this.has).get("createMarketBuyOrderWithCost"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketBuyOrderWithCost")), false))))) && ((((((((this.has) == null ? null : (this.has).get("createMarketSellOrderWithCost"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketSellOrderWithCost")), false)))))))))) {
            return (this.createOrder(symbol, "market", side, cost, 1.0, parameters)).join();
        }
        throw new NotSupported((this.id + " createMarketOrderWithCost() is not supported yet"));
    }

    public CompletableFuture<Order> createMarketBuyOrderWithCost(String symbol, Double cost, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketBuyOrderWithCostCore(symbol, cost, parameters));
    }

    private Order createMarketBuyOrderWithCostCore(String symbol, Double cost, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createMarketBuyOrderWithCost
         * @description create a market buy order by providing the symbol and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((Boolean.TRUE.equals(this.safeBool(this.options, "createMarketBuyOrderRequiresPrice", false))) || ((((((((this.has) == null ? null : (this.has).get("createMarketBuyOrderWithCost"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketBuyOrderWithCost")), false))))))) {
            return (this.createOrder(symbol, "market", "buy", cost, 1.0, parameters)).join();
        }
        throw new NotSupported((this.id + " createMarketBuyOrderWithCost() is not supported yet"));
    }

    public CompletableFuture<Order> createMarketSellOrderWithCost(String symbol, Double cost, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketSellOrderWithCostCore(symbol, cost, parameters));
    }

    private Order createMarketSellOrderWithCostCore(String symbol, Double cost, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createMarketSellOrderWithCost
         * @description create a market sell order by providing the symbol and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((Boolean.TRUE.equals(this.safeBool(this.options, "createMarketSellOrderRequiresPrice", false))) || ((((((((this.has) == null ? null : (this.has).get("createMarketSellOrderWithCost"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketSellOrderWithCost")), false))))))) {
            return (this.createOrder(symbol, "market", "sell", cost, 1.0, parameters)).join();
        }
        throw new NotSupported((this.id + " createMarketSellOrderWithCost() is not supported yet"));
    }

    public CompletableFuture<Order> createTriggerOrder(String symbol, String type, String side, Double amount, Double price, Object triggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createTriggerOrderCore(symbol, type, side, amount, price, triggerPrice, parameters));
    }

    private Order createTriggerOrderCore(String symbol, String type, String side, Double amount, Double price, Object triggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createTriggerOrder
         * @description create a trigger stop order (type 1)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} triggerPrice the price to trigger the stop order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((triggerPrice) == null)) {
            throw new ArgumentsRequired((this.id + " createTriggerOrder() requires a triggerPrice argument"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("triggerPrice", triggerPrice);
        Map<String, Object> paramsExtended = this.extend(parameters, _m0);
        if (((((((this.has) == null ? null : (this.has).get("createTriggerOrder"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createTriggerOrder")), false)))) {
            return (this.createOrder(symbol, type, side, amount, price, paramsExtended)).join();
        }
        throw new NotSupported((this.id + " createTriggerOrder() is not supported yet"));
    }

    public CompletableFuture<Order> createStopLossOrder(String symbol, String type, String side, Double amount, Double price, Object stopLossPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createStopLossOrderCore(symbol, type, side, amount, price, stopLossPrice, parameters));
    }

    private Order createStopLossOrderCore(String symbol, String type, String side, Double amount, Double price, Object stopLossPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createStopLossOrder
         * @description create a trigger stop loss order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} stopLossPrice the price to trigger the stop loss order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((stopLossPrice) == null)) {
            throw new ArgumentsRequired((this.id + " createStopLossOrder() requires a stopLossPrice argument"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("stopLossPrice", stopLossPrice);
        Map<String, Object> paramsExtended = this.extend(parameters, _m0);
        if (((((((this.has) == null ? null : (this.has).get("createStopLossOrder"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createStopLossOrder")), false)))) {
            return (this.createOrder(symbol, type, side, amount, price, paramsExtended)).join();
        }
        throw new NotSupported((this.id + " createStopLossOrder() is not supported yet"));
    }

    public CompletableFuture<Order> createTakeProfitOrder(String symbol, String type, String side, Double amount, Double price, Object takeProfitPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createTakeProfitOrderCore(symbol, type, side, amount, price, takeProfitPrice, parameters));
    }

    private Order createTakeProfitOrderCore(String symbol, String type, String side, Double amount, Double price, Object takeProfitPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createTakeProfitOrder
         * @description create a trigger take profit order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} takeProfitPrice the price to trigger the take profit order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (((takeProfitPrice) == null)) {
            throw new ArgumentsRequired((this.id + " createTakeProfitOrder() requires a takeProfitPrice argument"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("takeProfitPrice", takeProfitPrice);
        Map<String, Object> paramsExtended = this.extend(parameters, _m0);
        if (((((((this.has) == null ? null : (this.has).get("createTakeProfitOrder"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createTakeProfitOrder")), false)))) {
            return (this.createOrder(symbol, type, side, amount, price, paramsExtended)).join();
        }
        throw new NotSupported((this.id + " createTakeProfitOrder() is not supported yet"));
    }

    public CompletableFuture<Order> createOrderWithTakeProfitAndStopLoss(String symbol, String type, String side, Double amount, Double price, Object takeProfit, Object stopLoss, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createOrderWithTakeProfitAndStopLossCore(symbol, type, side, amount, price, takeProfit, stopLoss, parameters));
    }

    private Order createOrderWithTakeProfitAndStopLossCore(String symbol, String type, String side, Double amount, Double price, Object takeProfit, Object stopLoss, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createOrderWithTakeProfitAndStopLoss
         * @description create an order with a stop loss or take profit attached (type 3)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} [takeProfit] the take profit price, in units of the quote currency
         * @param {float} [stopLoss] the stop loss price, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @param {string} [params.takeProfitType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.stopLossType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.takeProfitPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {string} [params.stopLossPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {float} [params.takeProfitLimitPrice] *not available on all exchanges* limit price for a limit take profit order
         * @param {float} [params.stopLossLimitPrice] *not available on all exchanges* stop loss for a limit stop loss order
         * @param {float} [params.takeProfitAmount] *not available on all exchanges* the amount for a take profit
         * @param {float} [params.stopLossAmount] *not available on all exchanges* the amount for a stop loss
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        Map<String, Object> paramsValue = (Map<String, Object>) (Object) (this.setTakeProfitAndStopLossParams(symbol, type, side, amount, price, takeProfit, stopLoss, parameters));
        if (((((((this.has) == null ? null : (this.has).get("createOrderWithTakeProfitAndStopLoss"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createOrderWithTakeProfitAndStopLoss")), false)))) {
            return (this.createOrder(symbol, type, side, amount, price, paramsValue)).join();
        }
        throw new NotSupported((this.id + " createOrderWithTakeProfitAndStopLoss() is not supported yet"));
    }

    public CompletableFuture<List<Order>> createOrders(List<?> orders, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createOrders() is not supported yet")));
    }

    public CompletableFuture<Order> cancelOrder(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelOrder() is not supported yet")));
    }

    /**
     * @method
     * @name cancelOrderWithClientOrderId
     * @description create a market order by providing the symbol, side and cost
     * @param {string} clientOrderId client order Id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    public CompletableFuture<Order> cancelOrderWithClientOrderId(Object clientOrderId, String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.cancelOrderWithClientOrderIdCore(clientOrderId, symbol, parameters));
    }

    private Order cancelOrderWithClientOrderIdCore(Object clientOrderId, String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("clientOrderId", clientOrderId);
        Map<String, Object> extendedParams = this.extend(parameters, _m0);
        return (this.cancelOrder("", symbol, extendedParams)).join();
    }

    public CompletableFuture<List<Order>> cancelOrders(List<String> ids, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelOrders() is not supported yet")));
    }

    /**
     * @method
     * @name cancelOrdersWithClientOrderIds
     * @description create a market order by providing the symbol, side and cost
     * @param {string[]} clientOrderIds client order Ids
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    public CompletableFuture<List<Order>> cancelOrdersWithClientOrderIds(List<String> clientOrderIds, String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.cancelOrdersWithClientOrderIdsCore(clientOrderIds, symbol, parameters));
    }

    private List<Order> cancelOrdersWithClientOrderIdsCore(List<String> clientOrderIds, String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("clientOrderIds", clientOrderIds);
        Map<String, Object> extendedParams = this.extend(parameters, _m0);
        return (this.cancelOrders((List<String>) (Object) (new ArrayList<Object>()), symbol, extendedParams)).join();
    }

    public CompletableFuture<List<Order>> cancelAllOrders(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelAllOrders() is not supported yet")));
    }

    public CompletableFuture<Order> cancelUnifiedOrder(Object order, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.cancelUnifiedOrderCore(order, parameters));
    }

    private Order cancelUnifiedOrderCore(Object order, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.cancelOrder(this.safeString(order, "id", ""), this.safeString(order, "symbol"), parameters)).join();
    }

    public CompletableFuture<List<Order>> fetchOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchOrdersCore(symbol, since, limit, parameters));
    }

    private List<Order> fetchOrdersCore(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if ((((((((((this.has) == null ? null : (this.has).get("fetchOpenOrders"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchOpenOrders")), false))))) && ((((((((this.has) == null ? null : (this.has).get("fetchClosedOrders"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchClosedOrders")), false))))))) {
            throw new NotSupported((this.id + " fetchOrders() is not supported yet, consider using fetchOpenOrders() and fetchClosedOrders() instead"));
        }
        throw new NotSupported((this.id + " fetchOrders() is not supported yet"));
    }

    public CompletableFuture<List<Trade>> fetchOrderTrades(String id, String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrderTrades() is not supported yet")));
    }

    public CompletableFuture<List<Order>> watchOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchOrders() is not supported yet")));
    }

    public CompletableFuture<List<Order>> fetchOpenOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchOpenOrdersCore(symbol, since, limit, parameters));
    }

    private List<Order> fetchOpenOrdersCore(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchOrders"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchOrders")), false)))) {
            List<Object> orders = (List<Object>) (Object) ((this.fetchOrders(symbol, since, limit, parameters)).join());
            return ((List<?>) ((List<Object>) (Object) (this.filterBy(orders, "status", "open")))).stream().map(Order::new).collect(Collectors.toList());
        }
        throw new NotSupported((this.id + " fetchOpenOrders() is not supported yet"));
    }

    public CompletableFuture<List<Order>> fetchClosedOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchClosedOrdersCore(symbol, since, limit, parameters));
    }

    private List<Order> fetchClosedOrdersCore(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchOrders"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchOrders")), false)))) {
            List<Object> orders = (List<Object>) (Object) ((this.fetchOrders(symbol, since, limit, parameters)).join());
            return ((List<?>) ((List<Object>) (Object) (this.filterBy(orders, "status", "closed")))).stream().map(Order::new).collect(Collectors.toList());
        }
        throw new NotSupported((this.id + " fetchClosedOrders() is not supported yet"));
    }

    public CompletableFuture<List<Order>> fetchCanceledOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchCanceledOrders() is not supported yet")));
    }

    public CompletableFuture<List<Trade>> fetchMyTrades(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchMyTrades() is not supported yet")));
    }

    public CompletableFuture<List<Trade>> watchMyTrades(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchMyTrades() is not supported yet")));
    }

    public CompletableFuture<Order> createLimitOrder(String symbol, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createLimitOrderCore(symbol, side, amount, price, parameters));
    }

    private Order createLimitOrderCore(String symbol, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrder(symbol, "limit", side, amount, price, parameters)).join();
    }

    public CompletableFuture<Order> createMarketOrder(String symbol, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketOrderCore(symbol, side, amount, price, parameters));
    }

    private Order createMarketOrderCore(String symbol, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrder(symbol, "market", side, amount, price, parameters)).join();
    }

    public CompletableFuture<Order> createLimitBuyOrder(String symbol, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createLimitBuyOrderCore(symbol, amount, price, parameters));
    }

    private Order createLimitBuyOrderCore(String symbol, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrder(symbol, "limit", "buy", amount, price, parameters)).join();
    }

    public CompletableFuture<Order> createLimitSellOrder(String symbol, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createLimitSellOrderCore(symbol, amount, price, parameters));
    }

    private Order createLimitSellOrderCore(String symbol, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrder(symbol, "limit", "sell", amount, price, parameters)).join();
    }

    public CompletableFuture<Order> createMarketBuyOrder(String symbol, Double amount, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketBuyOrderCore(symbol, amount, parameters));
    }

    private Order createMarketBuyOrderCore(String symbol, Double amount, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrder(symbol, "market", "buy", amount, null, parameters)).join();
    }

    public CompletableFuture<Order> createMarketSellOrder(String symbol, Double amount, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketSellOrderCore(symbol, amount, parameters));
    }

    private Order createMarketSellOrderCore(String symbol, Double amount, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.createOrder(symbol, "market", "sell", amount, null, parameters)).join();
    }

    public CompletableFuture<Order> createPostOnlyOrder(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createPostOnlyOrderCore(symbol, type, side, amount, price, parameters));
    }

    private Order createPostOnlyOrderCore(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("createPostOnlyOrder"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createPostOnlyOrder")), false)))) {
            throw new NotSupported((this.id + " createPostOnlyOrder() is not supported yet"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("postOnly", true);
        Map<String, Object> query = this.extend(parameters, _m0);
        return (this.createOrder(symbol, type, side, amount, price, query)).join();
    }

    public CompletableFuture<Order> createReduceOnlyOrder(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createReduceOnlyOrderCore(symbol, type, side, amount, price, parameters));
    }

    private Order createReduceOnlyOrderCore(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("createReduceOnlyOrder"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createReduceOnlyOrder")), false)))) {
            throw new NotSupported((this.id + " createReduceOnlyOrder() is not supported yet"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("reduceOnly", true);
        Map<String, Object> query = this.extend(parameters, _m0);
        return (this.createOrder(symbol, type, side, amount, price, query)).join();
    }

    public CompletableFuture<Order> createStopOrder(String symbol, String type, String side, Double amount, Double price, Object triggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createStopOrderCore(symbol, type, side, amount, price, triggerPrice, parameters));
    }

    private Order createStopOrderCore(String symbol, String type, String side, Double amount, Double price, Object triggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("createStopOrder"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createStopOrder")), false)))) {
            throw new NotSupported((this.id + " createStopOrder() is not supported yet"));
        }
        if (((triggerPrice) == null)) {
            throw new ArgumentsRequired((this.id + " create_stop_order() requires a stopPrice argument"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("stopPrice", triggerPrice);
        Map<String, Object> query = this.extend(parameters, _m0);
        return (this.createOrder(symbol, type, side, amount, price, query)).join();
    }

    public CompletableFuture<Order> createStopLimitOrder(String symbol, String side, Double amount, Double price, Double triggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createStopLimitOrderCore(symbol, side, amount, price, triggerPrice, parameters));
    }

    private Order createStopLimitOrderCore(String symbol, String side, Double amount, Double price, Double triggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("createStopLimitOrder"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createStopLimitOrder")), false)))) {
            throw new NotSupported((this.id + " createStopLimitOrder() is not supported yet"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("stopPrice", triggerPrice);
        Map<String, Object> query = this.extend(parameters, _m0);
        return (this.createOrder(symbol, "limit", side, amount, price, query)).join();
    }

    public CompletableFuture<Order> createStopMarketOrder(String symbol, String side, Double amount, Double triggerPrice, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createStopMarketOrderCore(symbol, side, amount, triggerPrice, parameters));
    }

    private Order createStopMarketOrderCore(String symbol, String side, Double amount, Double triggerPrice, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("createStopMarketOrder"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createStopMarketOrder")), false)))) {
            throw new NotSupported((this.id + " createStopMarketOrder() is not supported yet"));
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("stopPrice", triggerPrice);
        Map<String, Object> query = this.extend(parameters, _m0);
        return (this.createOrder(symbol, "market", side, amount, null, query)).join();
    }

    public CompletableFuture<TradingFeeInterface> fetchTradingFee(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchTradingFeeCore(symbol, parameters));
    }

    private TradingFeeInterface fetchTradingFeeCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchTradingFees"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchTradingFees")), false)))) {
            throw new NotSupported((this.id + " fetchTradingFee() is not supported yet"));
        }
        Map<String, Object> fees = (Map<String, Object>) (Object) ((this.fetchTradingFees(parameters)).join());
        Map<String, Object> fee = this.safeDict(fees, symbol, (Map<String, Object>) null);
        return new TradingFeeInterface(fee);
    }
}
