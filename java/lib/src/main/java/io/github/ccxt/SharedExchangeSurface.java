package io.github.ccxt;

import io.github.ccxt.errors.NotSupported;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/**
 * Covariant async contract shared by Exchange and PredictionExchange so BaseExchange callers
 * can dispatch common REST methods statically without reflection or casts.
 */
public interface SharedExchangeSurface {

    default CompletableFuture<?> createOrder(String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("createOrder() is not supported yet"));
    }

    default CompletableFuture<?> createOrders(List<?> orders, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("createOrders() is not supported yet"));
    }

    default CompletableFuture<?> fetchCanceledOrder(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchCanceledOrder() is not supported yet"));
    }

    default CompletableFuture<?> fetchCanceledOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchCanceledOrders() is not supported yet"));
    }

    default CompletableFuture<?> fetchClosedOrder(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchClosedOrder() is not supported yet"));
    }

    default CompletableFuture<?> fetchClosedOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchClosedOrders() is not supported yet"));
    }

    default CompletableFuture<?> fetchMyTrades(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchMyTrades() is not supported yet"));
    }

    default CompletableFuture<?> fetchOpenOrder(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchOpenOrder() is not supported yet"));
    }

    default CompletableFuture<?> fetchOpenOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchOpenOrders() is not supported yet"));
    }

    default CompletableFuture<?> fetchOrder(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchOrder() is not supported yet"));
    }

    default CompletableFuture<?> fetchOrderBook(String symbol, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchOrderBook() is not supported yet"));
    }

    default CompletableFuture<?> fetchOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchOrders() is not supported yet"));
    }

    default CompletableFuture<?> fetchPositions(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchPositions() is not supported yet"));
    }

    default CompletableFuture<?> fetchTicker(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchTicker() is not supported yet"));
    }

    default CompletableFuture<?> fetchTickers(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchTickers() is not supported yet"));
    }

    default CompletableFuture<?> fetchTrades(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchTrades() is not supported yet"));
    }

    default CompletableFuture<?> fetchTradingFee(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported("fetchTradingFee() is not supported yet"));
    }
}
