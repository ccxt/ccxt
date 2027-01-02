package base

import (
	"fmt"
	"sync"

	ccxt "github.com/ccxt/ccxt/go/v4"
	ccxtpro "github.com/ccxt/ccxt/go/v4/pro"
)

const threadSafetyGoroutines = 16

func runConcurrently(goroutines int, body func(goroutine int)) {
	var wg sync.WaitGroup
	start := make(chan struct{})
	for g := 0; g < goroutines; g++ {
		wg.Add(1)
		go func(goroutine int) {
			defer wg.Done()
			<-start
			body(goroutine)
		}(g)
	}
	close(start)
	wg.Wait()
}

func runWorkers(iterations int, ops ...func(g, i int)) {
	runConcurrently(threadSafetyGoroutines, func(g int) {
		op := ops[g%len(ops)]
		for i := 0; i < iterations; i++ {
			op(g, i)
		}
	})
}

func TestThreadSafety() {
	for _, fn := range []func(){
		testOptionsSnapshot, testOptionsConcurrentReadWrite, testOptionsLockedCounter,
		testBinanceRequestIdConcurrent, testBinanceStreamConcurrent, testBinanceOptionsReadWhileWritten,
		testMarketsReloadWhileRead, testWsCachesConcurrent, testOrderBookConcurrent,
		testOrderBookResetWhileLimited, testWsClientFuturesConcurrent, testWsClientStateConcurrent,
	} {
		fn()
	}
}

func testOptionsSnapshot() {
	ex := ccxt.NewBinance(nil)
	ccxt.SafeMapReplace(ex.Options, map[string]any{"a": 1})
	Assert(ccxt.SafeMapLen(ex.Options) == 1 && ccxt.SafeMapGet(ex.Options, "a") == 1, "Replace must make the options those of its argument")
	copied, shared := ccxt.SafeMapToMap(ex.Options), ccxt.SafeMapToMap(ex.Options)
	ex.Options.Store("b", 2)
	ex.Options.Store("a", 3)
	Assert(len(copied) == 1 && copied["a"] == 1, "a copy taken before the writes must not change")
	Assert(len(shared) == 1 && shared["a"] == 1, "a snapshot taken before the writes must not change")
	after := ccxt.SafeMapToMap(ex.Options)
	Assert(after["a"] == 3 && after["b"] == 2, "a snapshot taken after the writes must show them")
	copied["c"] = 4
	Assert(ccxt.SafeMapGet(ex.Options, "c") == nil, "writing a copy must not write the options")
	ex.Options.Delete("a")
	_, present := ex.Options.Load("a")
	Assert(!present, "Delete must remove the key")
	_, present = ex.GetOptions()["a"]
	Assert(!present, "GetOptions must not show a deleted key")
	ex.Options.Delete("missing")
	key := "k"
	ex.SetOption(&key, "v")
	Assert(ccxt.SafeMapGet(ex.Options, "k") == "v", "SetOption must store under the dereferenced key")
	Assert(*ex.SafeString(ex.Options, "k") == "v", "the safe readers must read a sync.Map")
	ex.SetOption("d", 5)
	Assert(ex.GetOptions()["d"] == 5, "SetOption and GetOptions are the map-shaped view of the same options")
	var missing *sync.Map
	Assert(ccxt.SafeMapIsNil(missing) && ccxt.SafeMapToMap(missing) == nil && ccxt.SafeMapGet(missing, "a") == nil, "a nil sync.Map reads as an unassigned dictionary")
	unset := &sync.Map{}
	Assert(ccxt.SafeMapIsNil(unset), "an empty sync.Map reads as an unassigned dictionary")
	unset.Store("a", 1)
	Assert(!ccxt.SafeMapIsNil(unset), "a write assigns the dictionary")
	ccxt.SafeMapReplace(unset, nil)
	Assert(ccxt.SafeMapIsNil(unset) && ccxt.SafeMapLen(unset) == 0, "SafeMapReplace (nil) empties it")
}

func testOptionsConcurrentReadWrite() {
	ex := ccxt.NewBinance(nil)
	const iterations = 2000
	runWorkers(iterations,
		func(g, i int) { ex.Options.Store(fmt.Sprintf("key%d", g), i) },
		func(_, i int) { ex.Options.Store("shared", i); ex.Options.Delete("shared") },
		func(_, _ int) {
			got := ex.SafeString(ex.Options, "defaultType")
			Assert(got != nil && *got == "spot", "defaultType must not disappear from the options")
			Assert(ccxt.SafeMapGet(ex.Options, "defaultType") == "spot", "defaultType must not disappear from the options")
		},
		func(_, _ int) {
			for range ccxt.SafeMapToMap(ex.Options) {
			}
			ex.Options.Range(func(any, any) bool { return true })
		},
	)
	for g := 0; g < threadSafetyGoroutines; g += 4 {
		k := fmt.Sprintf("key%d", g)
		Assert(ccxt.SafeMapGet(ex.Options, k) == iterations-1, "the last write of every goroutine must be kept")
		Assert(ccxt.SafeMapToMap(ex.Options)[k] == iterations-1, "the snapshot must show the last write")
	}
}

func testOptionsLockedCounter() {
	ex := ccxt.NewBinance(nil)
	const iterations = 1000
	runWorkers(iterations, func(_, _ int) {
		ex.LockId()
		ex.Options.Store("counter", *ex.SafeInteger(ex.Options, "counter", 0)+1)
		ex.UnlockId()
	})
	Assert(*ex.SafeInteger(ex.Options, "counter", 0) == threadSafetyGoroutines*iterations, "every locked increment must be counted")
}

func testBinanceRequestIdConcurrent() {
	ex := ccxtpro.NewBinance(nil)
	urls := []string{"wss://stream.binance.com:9443/ws/0", "wss://fstream.binance.com/ws/1"}
	const perGoroutine = 2000
	ids := make([][]int64, threadSafetyGoroutines)
	runConcurrently(threadSafetyGoroutines, func(g int) {
		url := urls[g%len(urls)]
		for i := 0; i < perGoroutine; i++ {
			ids[g] = append(ids[g], ex.RequestId(url))
		}
	})
	for u := range urls {
		seen := map[int64]bool{}
		for g := u; g < threadSafetyGoroutines; g += len(urls) {
			for _, id := range ids[g] {
				Assert(!seen[id], "a request id must not be handed out twice")
				seen[id] = true
			}
		}
		expected := perGoroutine * threadSafetyGoroutines / len(urls)
		Assert(len(seen) == expected, "every call must get a request id")
		for id := int64(1); id <= int64(expected); id++ {
			Assert(seen[id], "request ids must be consecutive, none skipped")
		}
	}
}

func testBinanceStreamConcurrent() {
	ex := ccxtpro.NewBinance(nil)
	const hashesPerGoroutine, subscriptionsPerHash = 100, 2
	streams := make([]map[string]string, threadSafetyGoroutines)
	runConcurrently(threadSafetyGoroutines, func(g int) {
		streams[g] = map[string]string{}
		for i := 0; i < hashesPerGoroutine; i++ {
			hash := fmt.Sprintf("shared:%d", i)
			if i%2 == 0 {
				hash = fmt.Sprintf("goroutine%d:%d", g, i)
			}
			streams[g][hash] = ex.Stream("spot", &hash, subscriptionsPerHash)
			Assert(ex.Stream("spot", &hash, subscriptionsPerHash) == streams[g][hash], "asking again must answer the same stream")
		}
	})
	assigned := map[string]string{}
	for _, m := range streams {
		for hash, stream := range m {
			previous, ok := assigned[hash]
			Assert(!ok || previous == stream, "a hash must be assigned to one stream only")
			assigned[hash] = stream
		}
	}
	distinctHashes := threadSafetyGoroutines*hashesPerGoroutine/2 + hashesPerGoroutine/2
	Assert(len(assigned) == distinctHashes, "every hash must be assigned")
	options := ccxt.SafeMapToMap(ex.Options)
	stored, _ := options["streamBySubscriptionsHash"].(map[string]any)
	Assert(len(stored) == distinctHashes, "the options must hold every assigned hash")
	counters, _ := options["numSubscriptionsByStream"].(map[string]any)
	var total int64
	for _, counter := range counters {
		total += counter.(int64)
	}
	Assert(total == int64(distinctHashes*subscriptionsPerHash), "the per-stream counters must add up to the assigned subscriptions")
	Assert(*ex.SafeInteger(options, "streamIndex", int64(-1)) == int64(distinctHashes-1), "streamIndex must advance once per assignment")
}

func testBinanceOptionsReadWhileWritten() {
	ex := ccxtpro.NewBinance(nil)
	url := "wss://stream.binance.com:9443/ws/0"
	runWorkers(2000,
		func(_, _ int) { ex.RequestId(url) },
		func(g, i int) { hash := fmt.Sprintf("goroutine%d:%d", g, i); ex.Stream("spot", &hash, 1) },
		func(_, _ int) {
			Assert(ex.HandleOption("watchOrderBook", "limit", 5) != nil, "HandleOption must keep its default")
			ex.HandleMarketTypeAndParams("watchOrderBook", nil, map[string]any{})
		},
		func(_, _ int) {
			Assert(*ex.SafeString(ex.Options, "defaultType", "") != "", "defaultType must not disappear from the options")
			_ = ex.SafeDict(ex.Options, "streamLimits")
		},
	)
}

func threadSafetyMarkets(count int) []any {
	bases := []string{"BTC", "ETH", "SOL", "XRP", "ADA", "DOGE", "LTC", "BNB"}
	markets := make([]any, 0, count)
	for i := 0; i < count; i++ {
		base, quote := bases[i%len(bases)], "USDT"
		if i >= len(bases) {
			quote = fmt.Sprintf("Q%d", i/len(bases))
		}
		markets = append(markets, map[string]any{
			"id": base + quote, "symbol": base + "/" + quote, "base": base, "quote": quote, "baseId": base, "quoteId": quote,
			"type": "spot", "spot": true, "active": true,
			"precision": map[string]any{"amount": 0.001, "price": 0.01},
			"limits":    map[string]any{"amount": map[string]any{"min": 0.001}},
		})
	}
	return markets
}

func testMarketsReloadWhileRead() {
	ex := ccxt.NewBinance(nil)
	ex.SetMarkets(threadSafetyMarkets(16))
	btcUsdt, ethUsdtId, btc := "BTC/USDT", "ETHUSDT", "BTC"
	runWorkers(300,
		func(_, i int) { ex.SetMarkets(threadSafetyMarkets(16 + (i%3)*8)) },
		func(_, _ int) {
			Assert(ex.Market(&btcUsdt)["id"] == "BTCUSDT", "Market () must find a market during a reload")
			Assert(ex.SafeMarket(&ethUsdtId)["symbol"] == "ETH/USDT", "SafeMarket () must resolve an id during a reload")
		},
		func(_, _ int) {
			_, known := ex.Markets.Load("SOL/USDT")
			Assert(known, "the markets table must hold a market during a reload")
			_, known = ccxt.SafeMapToMap(ex.Markets)["SOL/USDT"]
			Assert(known, "a snapshot of the markets must hold a market during a reload")
			for range ex.Symbols.Get() {
			}
		},
		func(_, _ int) {
			Assert(ex.Currency(&btc)["code"] == "BTC", "Currency () must find a currency during a reload")
			for range ccxt.SafeMapToMap(ex.Currencies) {
			}
		},
	)
	Assert(ccxt.SafeMapLen(ex.Markets) >= 16 && len(ex.GetMarkets()) >= 16, "the markets must be there after the reloads")
}

func testWsCachesConcurrent() {
	ex := ccxtpro.NewBinance(nil)
	symbols := []string{"BTC/USDT", "ETH/USDT", "SOL/USDT", "XRP/USDT"}
	runWorkers(1000,
		func(g, i int) {
			s := symbols[(g+i)%len(symbols)]
			ex.Tickers.Store(s, ccxt.Ticker{})
			ex.Bidsasks.Store(s, ccxt.Ticker{})
			ex.Balance.Store(s, map[string]any{"free": i})
		},
		func(g, i int) {
			s := symbols[(g+i)%len(symbols)]
			ex.Orderbooks.Store(s, ex.OrderBook())
			ex.Ohlcvs.Store(s, map[string]any{"1m": i})
			ex.Tickers.Delete(s)
		},
		func(g, i int) {
			s := symbols[(g+i)%len(symbols)]
			_ = ex.Tickers.Get(s)
			_, _ = ex.Orderbooks.Load(s)
			_ = ex.SafeDict(ex.Balance, s)
			_ = ex.SafeValue(&ex.Ohlcvs, s)
		},
		func(_, _ int) {
			for range ex.Tickers.ToMap() {
			}
			_ = ex.Orderbooks.Len()
			_ = ccxt.SafeMapToMap(ex.Balance)
		},
	)
	Assert(ex.Orderbooks.Len() == len(symbols) && ex.Orderbooks.Get("BTC/USDT") != nil, "every stored order book must be kept")
	Assert(ex.Ohlcvs.Get("BTC/USDT")["1m"] != nil && ex.Ohlcvs.Get("missing") == nil, "a typed cache reads its values back")
	var unset ccxt.SyncMap[int]
	Assert(unset.IsNil() && unset.ToMap() == nil && unset.Get("a") == 0, "the zero SyncMap is an unassigned dictionary")
	unset.Replace(map[string]int{"a": 1, "b": 2})
	unset.Replace(map[string]int{"b": 3})
	_, stale := unset.Load("a")
	Assert(!unset.IsNil() && unset.Len() == 1 && unset.Get("b") == 3 && !stale, "Replace must leave the entries of its argument only")
}

func testOrderBookConcurrent() {
	book := ccxt.NewWsOrderBook(map[string]any{"symbol": "BTC/USDT"}, nil)
	const iterations = 1000
	runWorkers(iterations,
		func(_, i int) { nonce := int64(i); book.AppendCache(map[string]any{"u": i}); book.SetNonce(&nonce) },
		func(_, i int) {
			nonce := int64(i)
			book.Reset(map[string]any{"symbol": "BTC/USDT", "nonce": nonce, "timestamp": nonce, "bids": []any{[]any{1.0, 2.0}}, "asks": []any{[]any{3.0, 4.0}}})
			book.ClearNonce()
		},
		func(_, _ int) { _ = book.GetCache(); _ = book.GetNonce(); _ = book.GetValue("timestamp", nil) },
		func(_, _ int) { _ = book.ToMap(); _ = book.Copy() },
	)
	Assert(len(book.GetCache()) == threadSafetyGoroutines/4*iterations, "every appended delta must be kept")
	Assert(book.GetValue("symbol", nil) == "BTC/USDT", "the book keeps its symbol")
}

func testWsClientStateConcurrent() {
	ex := ccxtpro.NewBinance(nil)
	client := &ccxt.Client{}
	failure := fmt.Errorf("connection lost")
	runWorkers(500,
		func(_, _ int) { ex.CalculateWsBackoffDelay("wss://a") },
		func(_, i int) { ex.CalculateWsBackoffDelay(fmt.Sprintf("wss://%d", i%3)) },
		func(_, _ int) { client.SetError(failure) },
		func(_, _ int) {
			err := client.GetError()
			Assert(err == nil || err == failure, "the client error is read whole")
		},
	)
	Assert(client.GetError() == failure, "the last error must be kept")
	Assert(ex.CalculateWsBackoffDelay("wss://fresh") == 0, "the first attempt of a url connects immediately")
	Assert(ex.CalculateWsBackoffDelay("wss://fresh") > 0, "the next attempt of that url backs off")
}

func testOrderBookResetWhileLimited() {
	extra := func(kind, i int) any {
		if kind == 1 {
			return float64(i + 1)
		}
		return fmt.Sprintf("%d", i)
	}
	rows := func(base float64, kind int) []any {
		levels := make([]any, 0, 20)
		for i := 0; i < 20; i++ {
			level := []any{base + float64(i), 1.0}
			if kind > 0 {
				level = append(level, extra(kind, i))
			}
			levels = append(levels, level)
		}
		return levels
	}
	snapshot := func(nonce int64, third int) map[string]any {
		return map[string]any{"symbol": "BTC/USDT", "nonce": nonce, "bids": rows(100, third), "asks": rows(200, third)}
	}
	depth := 5
	books := []ccxt.OrderBookInterface{
		ccxt.NewWsOrderBook(snapshot(0, 0), depth),
		ccxt.NewCountedOrderBook(snapshot(0, 1), depth),
		ccxt.NewIndexedOrderBook(snapshot(0, 2), depth),
	}
	for third, book := range books {
		third, book := third, book
		asks := book.GetAsks()
		runWorkers(300,
			func(_, i int) { book.Reset(snapshot(int64(i), third)) },
			func(_, _ int) { book.Limit() },
			func(_, i int) {
				delta := []any{200 + float64(i%20), float64(i % 3)}
				if third > 0 {
					delta = append(delta, extra(third, i%20))
				}
				asks.StoreArray(delta)
			},
			func(_, _ int) { _ = book.ToMap(); _ = asks.Len() },
		)
		book.Limit()
		Assert(asks.Len() <= depth, "a limited side never holds more than its depth")
		Assert(len(asks.GetData()) == asks.Len(), "the rows and the length of a side stay in step")
	}
}

func testWsClientFuturesConcurrent() {
	client := ccxt.NewClient("wss://example.invalid", nil, nil, nil, nil)
	runWorkers(300,
		func(_, i int) { client.ReusableFuture(fmt.Sprintf("hash:%d", i%8)) },
		func(_, i int) { client.Resolve(i, fmt.Sprintf("hash:%d", i%8)) },
		func(_, i int) { _ = client.FutureHas(fmt.Sprintf("hash:%d", i%8)) },
		func(_, _ int) { _ = len(client.GetFutures()) },
	)
	client.ReusableFuture("kept")
	Assert(client.FutureHas("kept"), "a pending future is visible once it is published")
}
