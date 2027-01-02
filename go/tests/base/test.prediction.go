package base

// Hand-written (not generated): prediction-market live tests for the outcome-keyed methods.

import ccxt "github.com/ccxt/ccxt/go/v4"

type (
	iPredictionFetchTicker interface {
		FetchTickerAsync(string, ...any) <-chan ccxt.AsyncResult[ccxt.PredictionTicker]
	}
	iPredictionFetchTickers interface {
		FetchTickersAsync(...any) <-chan ccxt.AsyncResult[map[string]ccxt.PredictionTicker]
	}
	iPredictionFetchOrderBook interface {
		FetchOrderBookAsync(string, ...any) <-chan ccxt.AsyncResult[ccxt.PredictionOrderBook]
	}
	iPredictionFetchTrades interface {
		FetchTradesAsync(string, *int64, *int64, map[string]any) <-chan ccxt.AsyncResult[[]ccxt.PredictionTrade]
	}
	iPredictionFetchTradingFee interface {
		FetchTradingFeeAsync(string, ...any) <-chan ccxt.AsyncResult[ccxt.PredictionTradingFee]
	}
)

var PredictionFunctionsMap = map[string]any{
	"fetchTicker":     TestPredictionFetchTickerAsync,
	"fetchTickers":    TestPredictionFetchTickersAsync,
	"fetchOrderBook":  TestPredictionFetchOrderBookAsync,
	"fetchTrades":     TestPredictionFetchTradesAsync,
	"fetchTradingFee": TestPredictionFetchTradingFeeAsync,
}

func isPredictionExchange(exchange any) bool {
	core, ok := exchange.(ccxt.ICoreExchange)
	return ok && *core.SafeBool(core.GetHas(), "prediction", false)
}

func predictionFetch[I, R any](exchange ccxt.ICoreExchange, method string, call func(I) <-chan ccxt.AsyncResult[R], check func(R)) <-chan ccxt.AsyncResult[any] {
	ch := make(chan ccxt.AsyncResult[any], 1)
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		impl, ok := exchange.(I)
		if !ok {
			panic(ccxt.NotSupported(exchange.GetId() + " " + method + "() is advertised in has but the Go prediction class does not implement it"))
		}
		r := <-call(impl)
		if r.Err != nil {
			panic(r.Err)
		}
		check(r.Value)
		ch <- ccxt.AsyncResult[any]{Value: true}
	}()
	return ch
}

func TestPredictionFetchTickerAsync(exchange ccxt.ICoreExchange, skippedProperties map[string]any, outcome string) <-chan ccxt.AsyncResult[any] {
	return predictionFetch(exchange, "fetchTicker",
		func(p iPredictionFetchTicker) <-chan ccxt.AsyncResult[ccxt.PredictionTicker] {
			return p.FetchTickerAsync(outcome)
		},
		func(v ccxt.PredictionTicker) {
			TestTicker(exchange, skippedProperties, "fetchTicker", DetypeForComparison(v), outcome)
		},
	)
}

func TestPredictionFetchTickersAsync(exchange ccxt.ICoreExchange, skippedProperties map[string]any, outcome string) <-chan ccxt.AsyncResult[any] {
	return predictionFetch(exchange, "fetchTickers",
		func(p iPredictionFetchTickers) <-chan ccxt.AsyncResult[map[string]ccxt.PredictionTicker] {
			return p.FetchTickersAsync([]string{outcome})
		},
		func(v map[string]ccxt.PredictionTicker) {
			AssertDictionaryResponse(exchange, "fetchTickers", DetypeForComparison(v), exchange.Json([]any{outcome}))
			values := make([]any, 0, len(v))
			for _, ticker := range v {
				values = append(values, DetypeForComparison(ticker))
			}
			AssertNonEmtpyArray(exchange, skippedProperties, "fetchTickers", values, outcome)
			for _, item := range values {
				TestTicker(exchange, skippedProperties, "fetchTickers", item, nil)
			}
		},
	)
}

func TestPredictionFetchOrderBookAsync(exchange ccxt.ICoreExchange, skippedProperties map[string]any, outcome string) <-chan ccxt.AsyncResult[any] {
	return predictionFetch(exchange, "fetchOrderBook",
		func(p iPredictionFetchOrderBook) <-chan ccxt.AsyncResult[ccxt.PredictionOrderBook] {
			return p.FetchOrderBookAsync(outcome)
		},
		func(v ccxt.PredictionOrderBook) {
			TestOrderBook(exchange, skippedProperties, "fetchOrderBook", DetypeForComparison(v), outcome)
		},
	)
}

func TestPredictionFetchTradesAsync(exchange ccxt.ICoreExchange, skippedProperties map[string]any, outcome string) <-chan ccxt.AsyncResult[any] {
	return predictionFetch(exchange, "fetchTrades",
		func(p iPredictionFetchTrades) <-chan ccxt.AsyncResult[[]ccxt.PredictionTrade] {
			return p.FetchTradesAsync(outcome, nil, nil, map[string]any{})
		},
		func(v []ccxt.PredictionTrade) {
			trades := make([]any, len(v))
			for i, t := range v {
				trades[i] = DetypeForComparison(t)
			}
			AssertNonEmtpyArray(exchange, skippedProperties, "fetchTrades", trades)
			now := exchange.Milliseconds()
			for _, item := range trades {
				TestTrade(exchange, skippedProperties, "fetchTrades", item, outcome, now, true)
			}
			if _, ok := skippedProperties["timestampSort"]; !ok {
				AssertTimestampOrder(exchange, "fetchTrades", outcome, trades, true)
			}
		},
	)
}

func TestPredictionFetchTradingFeeAsync(exchange ccxt.ICoreExchange, skippedProperties map[string]any, outcome string) <-chan ccxt.AsyncResult[any] {
	return predictionFetch(exchange, "fetchTradingFee",
		func(p iPredictionFetchTradingFee) <-chan ccxt.AsyncResult[ccxt.PredictionTradingFee] {
			return p.FetchTradingFeeAsync(outcome)
		},
		func(v ccxt.PredictionTradingFee) {
			fee := DetypeForComparison(v)
			AssertDictionaryResponse(exchange, "fetchTradingFee", fee, outcome)
			TestTradingFee(exchange, skippedProperties, "fetchTradingFee", outcome, fee)
		},
	)
}
