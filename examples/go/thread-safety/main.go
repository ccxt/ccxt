// Thread-safety check — hammer ONE shared exchange instance from many
// goroutines, over WebSocket and REST at the same time, and let Go's race
// detector decide.
//
// Usage:
//
//	go run -race .
//	go run -race . -exchanges binance,bybit,okx -duration 30s
//	go run -race . -exchanges binance -symbols BTC/USDT,ETH/USDT -cycles 3
//
// For every exchange the program creates one pro instance and, all at once:
//
//   - watches every public stream the exchange supports (order book, ticker,
//     tickers, bids/asks, trades, OHLCV, their ...ForSymbols variants and mark
//     price), two goroutines per stream, reading the returned structures while
//     the next update is being applied
//   - subscribes and unsubscribes one extra ticker in a loop
//   - calls the public REST endpoints through the same instance
//   - reloads the markets underneath all of the above
//   - reads options, markets, currencies and symbols
//   - finally calls Close () while every watcher is still blocked
//
// The program only proves something when built with -race: the detector
// prints "WARNING: DATA RACE" with both stack traces and makes the process
// exit with status 66. Without -race it is still a stress test (it catches
// panics such as "concurrent map writes" and deadlocks), but not a race check.
//
// Public endpoints only: no API keys, nothing is ever sent to a private route.
package main

import (
	"flag"
	"fmt"
	"os"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	ccxt "github.com/ccxt/ccxt/go/v4"
	ccxtpro "github.com/ccxt/ccxt/go/v4/pro"
)

var (
	exchangesFlag = flag.String("exchanges", "binance", "comma-separated exchange ids, each gets its own shared instance")
	symbolsFlag   = flag.String("symbols", "BTC/USDT,ETH/USDT,SOL/USDT,BTC/USDT:USDT,ETH/USDT:USDT", "comma-separated unified symbols; the ones an exchange does not list are skipped")
	churnFlag     = flag.String("churn", "XRP/USDT", "symbol that is subscribed and unsubscribed in a loop (empty to disable)")
	durationFlag  = flag.Duration("duration", 15*time.Second, "how long each cycle runs before Close ()")
	cyclesFlag    = flag.Int("cycles", 1, "how many times to run and Close () the same instance (reconnects after a close)")
	restFlag      = flag.Int("rest-workers", 4, "goroutines calling REST endpoints through the same instance")
	strictFlag    = flag.Bool("strict", false, "exit with status 1 when any call returned an error (rate limits, geo blocks, ...)")
)

// tally counts successes and failures per operation, from any goroutine.
type tally struct {
	mu     sync.Mutex
	ok     map[string]int
	failed map[string]int
	first  map[string]string // first error seen per operation
	panics int
}

func newTally() *tally {
	return &tally{ok: map[string]int{}, failed: map[string]int{}, first: map[string]string{}}
}

func (t *tally) add(name string, err error, panicked bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if panicked {
		t.panics++
	}
	if err == nil {
		t.ok[name]++
		return
	}
	t.failed[name]++
	if _, seen := t.first[name]; !seen {
		t.first[name] = err.Error()
	}
}

func (t *tally) print(title string) (failures int, panics int) {
	t.mu.Lock()
	defer t.mu.Unlock()
	names := map[string]bool{}
	for name := range t.ok {
		names[name] = true
	}
	for name := range t.failed {
		names[name] = true
	}
	sorted := make([]string, 0, len(names))
	for name := range names {
		sorted = append(sorted, name)
	}
	sort.Strings(sorted)
	fmt.Println()
	fmt.Println(title)
	for _, name := range sorted {
		fmt.Printf("  %-36s ok %-7d failed %d\n", name, t.ok[name], t.failed[name])
		if t.failed[name] > 0 {
			fmt.Println("      first error:", t.first[name])
		}
		failures += t.failed[name]
	}
	return failures, t.panics
}

// run executes one call, turning a panic into a counted failure so one bad
// goroutine is reported instead of taking the whole program down.
func run(t *tally, name string, call func() error) (err error) {
	panicked := false
	func() {
		defer func() {
			if r := recover(); r != nil {
				panicked = true
				err = fmt.Errorf("panic: %v", r)
			}
		}()
		err = call()
	}()
	t.add(name, err, panicked)
	return err
}

// waitOrTimeout reports false when the goroutines did not finish in time,
// which is how a deadlock shows up.
func waitOrTimeout(wg *sync.WaitGroup, timeout time.Duration) bool {
	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()
	select {
	case <-done:
		return true
	case <-time.After(timeout):
		return false
	}
}

func splitList(value string) []string {
	result := []string{}
	for _, part := range strings.Split(value, ",") {
		part = strings.TrimSpace(part)
		if part != "" {
			result = append(result, part)
		}
	}
	return result
}

// sink keeps the compiler from discarding the reads below.
var sink atomic.Uint64

func touchFloat(value *float64) {
	if value != nil {
		sink.Add(uint64(*value))
	}
}

func touchTicker(ticker ccxt.Ticker) {
	touchFloat(ticker.Bid)
	touchFloat(ticker.Ask)
	touchFloat(ticker.Last)
	touchFloat(ticker.BaseVolume)
}

func touchTickers(tickers ccxt.Tickers) {
	for _, ticker := range tickers.Tickers {
		touchTicker(ticker)
	}
}

func touchBook(book ccxt.OrderBook) {
	total := 0.0
	for _, level := range book.Bids {
		for _, value := range level {
			total += value
		}
	}
	for _, level := range book.Asks {
		for _, value := range level {
			total += value
		}
	}
	sink.Add(uint64(total))
}

func touchTrades(trades []ccxt.Trade) {
	for _, trade := range trades {
		touchFloat(trade.Price)
		touchFloat(trade.Amount)
	}
}

type report struct {
	failures int
	panics   int
	finished bool
}

// session is one cycle on a shared instance: everything starts together and
// runs until Close ().
type session struct {
	exchange ccxt.IExchange
	t        *tally
	wg       sync.WaitGroup
	closing  atomic.Bool
	has      map[string]any
	routines int
}

func (s *session) supports(method string) bool {
	return s.has[method] == true
}

// loop repeats a call until Close (). Errors after that point are the expected
// way out of a blocked Watch* call and are not counted.
func (s *session) loop(name string, pause time.Duration, call func() error) {
	s.routines++
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		for !s.closing.Load() {
			panicked := false
			var err error
			func() {
				defer func() {
					if r := recover(); r != nil {
						panicked = true
						err = fmt.Errorf("panic: %v", r)
					}
				}()
				err = call()
			}()
			if s.closing.Load() && !panicked {
				return
			}
			s.t.add(name, err, panicked)
			if err != nil {
				time.Sleep(time.Second)
			} else if pause > 0 {
				time.Sleep(pause)
			}
		}
	}()
}

// watch starts two goroutines on the same stream when the exchange has it.
func (s *session) watch(method string, name string, call func() error) {
	if !s.supports(method) {
		return
	}
	for i := 0; i < 2; i++ {
		s.loop(name, 0, call)
	}
}

func (s *session) startWatchers(symbols []string, swaps []string, churn string) {
	exchange := s.exchange
	for _, value := range symbols {
		symbol := value
		s.watch("watchOrderBook", "WatchOrderBook", func() error {
			book, err := exchange.WatchOrderBook(symbol)
			if err == nil {
				touchBook(book)
			}
			return err
		})
		s.watch("watchTicker", "WatchTicker", func() error {
			ticker, err := exchange.WatchTicker(symbol)
			if err == nil {
				touchTicker(ticker)
			}
			return err
		})
		s.watch("watchTrades", "WatchTrades", func() error {
			trades, err := exchange.WatchTrades(symbol)
			if err == nil {
				touchTrades(trades)
			}
			return err
		})
		s.watch("watchOHLCV", "WatchOHLCV", func() error {
			candles, err := exchange.WatchOHLCV(symbol, ccxt.WithWatchOHLCVTimeframe("1m"))
			for _, candle := range candles {
				sink.Add(uint64(candle.Close))
			}
			return err
		})
	}
	for _, value := range swaps {
		symbol := value
		s.watch("watchMarkPrice", "WatchMarkPrice", func() error {
			ticker, err := exchange.WatchMarkPrice(symbol)
			if err == nil {
				touchTicker(ticker)
			}
			return err
		})
	}
	// the multi-symbol streams, on the same symbols as the single ones above;
	// one subscription per market type, because most exchanges refuse a mix
	spots := []string{}
	for _, symbol := range symbols {
		if !strings.Contains(symbol, ":") {
			spots = append(spots, symbol)
		}
	}
	groups := map[string][]string{" (spot)": spots, " (swap)": swaps}
	for groupLabel, groupSymbols := range groups {
		label := groupLabel
		symbols := groupSymbols
		if len(symbols) == 0 {
			continue
		}
		s.watch("watchTickers", "WatchTickers"+label, func() error {
			tickers, err := exchange.WatchTickers(ccxt.WithWatchTickersSymbols(symbols))
			if err == nil {
				touchTickers(tickers)
			}
			return err
		})
		s.watch("watchBidsAsks", "WatchBidsAsks"+label, func() error {
			tickers, err := exchange.WatchBidsAsks(ccxt.WithWatchBidsAsksSymbols(symbols))
			if err == nil {
				touchTickers(tickers)
			}
			return err
		})
		s.watch("watchOrderBookForSymbols", "WatchOrderBookForSymbols"+label, func() error {
			book, err := exchange.WatchOrderBookForSymbols(symbols)
			if err == nil {
				touchBook(book)
			}
			return err
		})
		s.watch("watchTradesForSymbols", "WatchTradesForSymbols"+label, func() error {
			trades, err := exchange.WatchTradesForSymbols(symbols)
			if err == nil {
				touchTrades(trades)
			}
			return err
		})
		pairs := [][]string{}
		for _, symbol := range symbols {
			pairs = append(pairs, []string{symbol, "5m"})
		}
		s.watch("watchOHLCVForSymbols", "WatchOHLCVForSymbols"+label, func() error {
			result, err := exchange.WatchOHLCVForSymbols(pairs)
			for _, timeframes := range result {
				for _, candles := range timeframes {
					for _, candle := range candles {
						sink.Add(uint64(candle.Close))
					}
				}
			}
			return err
		})
	}
	// subscribe and unsubscribe a stream nobody else is using, in a loop
	if churn != "" && s.supports("watchTicker") && s.supports("unWatchTicker") {
		s.loop("WatchTicker + UnWatchTicker (churn)", 500*time.Millisecond, func() error {
			if _, err := exchange.WatchTicker(churn); err != nil {
				return err
			}
			_, err := exchange.UnWatchTicker(churn)
			return err
		})
	}
}

func (s *session) startRest(symbols []string, swaps []string, workers int) {
	exchange := s.exchange
	type restCall struct {
		method string
		call   func(symbol string) error
	}
	calls := []restCall{
		{"fetchTicker", func(symbol string) error {
			ticker, err := exchange.FetchTicker(symbol)
			if err == nil {
				touchTicker(ticker)
			}
			return err
		}},
		{"fetchOrderBook", func(symbol string) error {
			book, err := exchange.FetchOrderBook(symbol, ccxt.WithFetchOrderBookLimit(20))
			if err == nil {
				touchBook(book)
			}
			return err
		}},
		{"fetchTrades", func(symbol string) error {
			trades, err := exchange.FetchTrades(symbol, ccxt.WithFetchTradesLimit(20))
			if err == nil {
				touchTrades(trades)
			}
			return err
		}},
		{"fetchOHLCV", func(symbol string) error {
			_, err := exchange.FetchOHLCV(symbol, ccxt.WithFetchOHLCVLimit(20))
			return err
		}},
		{"fetchTickers", func(symbol string) error {
			tickers, err := exchange.FetchTickers(ccxt.WithFetchTickersSymbols([]string{symbol}))
			if err == nil {
				touchTickers(tickers)
			}
			return err
		}},
		{"fetchBidsAsks", func(symbol string) error {
			tickers, err := exchange.FetchBidsAsks(ccxt.WithFetchBidsAsksSymbols([]string{symbol}))
			if err == nil {
				touchTickers(tickers)
			}
			return err
		}},
		{"fetchTime", func(symbol string) error {
			_, err := exchange.FetchTime()
			return err
		}},
		{"fetchStatus", func(symbol string) error {
			_, err := exchange.FetchStatus()
			return err
		}},
	}
	for i := 0; i < workers; i++ {
		worker := i
		round := 0
		s.routines++
		s.wg.Add(1)
		go func() {
			defer s.wg.Done()
			for !s.closing.Load() {
				symbol := symbols[(worker+round)%len(symbols)]
				for _, entry := range calls {
					if s.closing.Load() {
						return
					}
					if !s.supports(entry.method) {
						continue
					}
					name := strings.ToUpper(entry.method[:1]) + entry.method[1:]
					run(s.t, name, func() error { return entry.call(symbol) })
				}
				round++
			}
		}()
	}
	if len(swaps) > 0 && s.supports("fetchFundingRate") {
		index := 0
		s.loop("FetchFundingRate", 500*time.Millisecond, func() error {
			index++
			_, err := exchange.FetchFundingRate(swaps[index%len(swaps)])
			return err
		})
	}
	// replace the market and currency tables while everything else reads them
	s.loop("LoadMarkets (reload)", 3*time.Second, func() error {
		_, err := exchange.LoadMarkets(true)
		return err
	})
}

// startReaders reads the shared state the calls above keep writing.
func (s *session) startReaders(symbols []string) {
	exchange := s.exchange
	for i := 0; i < 2; i++ {
		s.loop("read options/markets/symbols", 5*time.Millisecond, func() error {
			sink.Add(uint64(len(exchange.GetOptions())))
			sink.Add(uint64(len(exchange.GetSymbols())))
			sink.Add(uint64(len(exchange.GetMarketsList())))
			sink.Add(uint64(len(exchange.GetCurrenciesList())))
			for _, value := range symbols {
				symbol := value
				market := exchange.Market(&symbol)
				sink.Add(uint64(len(market)))
				typed := exchange.GetMarket(symbol)
				if typed.Id != nil {
					sink.Add(uint64(len(*typed.Id)))
				}
			}
			return nil
		})
	}
	s.loop("read markets/currencies (copies)", 250*time.Millisecond, func() error {
		for _, market := range exchange.GetMarkets() {
			if entry, ok := market.(map[string]any); ok {
				sink.Add(uint64(len(entry)))
			}
		}
		sink.Add(uint64(len(exchange.GetCurrencies())))
		return nil
	})
}

func testExchange(id string, wanted []string, churn string) report {
	exchange := ccxtpro.CreateExchange(id, nil)
	if exchange == nil {
		fmt.Println(id + ": unknown exchange id")
		return report{failures: 1, finished: true}
	}
	t := newTally()
	result := report{finished: true}
	// cold start: several goroutines ask for the markets at the same instant
	var cold sync.WaitGroup
	for i := 0; i < 8; i++ {
		cold.Add(1)
		go func() {
			defer cold.Done()
			run(t, "LoadMarkets (cold, concurrent)", func() error {
				_, err := exchange.LoadMarkets()
				return err
			})
		}()
	}
	if !waitOrTimeout(&cold, 2*time.Minute) {
		result.finished = false
	}
	markets := exchange.GetMarkets()
	symbols := []string{}
	swaps := []string{}
	for _, symbol := range wanted {
		if _, listed := markets[symbol]; !listed {
			continue
		}
		symbols = append(symbols, symbol)
		if strings.Contains(symbol, ":") {
			swaps = append(swaps, symbol)
		}
	}
	if _, listed := markets[churn]; !listed {
		churn = ""
	}
	routines := 0
	if result.finished && len(symbols) > 0 {
		for cycle := 0; cycle < *cyclesFlag; cycle++ {
			s := &session{exchange: exchange, t: t, has: exchange.GetHas()}
			s.startWatchers(symbols, swaps, churn)
			s.startRest(symbols, swaps, *restFlag)
			s.startReaders(symbols)
			routines = s.routines
			time.Sleep(*durationFlag)
			s.closing.Store(true)
			run(t, "Close (watchers still blocked)", func() error {
				if errs := exchange.Close(); len(errs) > 0 {
					return errs[0]
				}
				return nil
			})
			if !waitOrTimeout(&s.wg, time.Minute) {
				result.finished = false
				break
			}
		}
	}
	title := fmt.Sprintf("%s — one shared instance, %d goroutines, %d x %s, symbols %s", id, routines, *cyclesFlag, durationFlag.String(), strings.Join(symbols, " "))
	if len(symbols) == 0 {
		title = id + " — none of the requested symbols is listed, nothing was run"
	}
	result.failures, result.panics = t.print(title)
	return result
}

func main() {
	flag.Parse()
	if raceDetector {
		fmt.Println("race detector: ON")
	} else {
		fmt.Println("race detector: OFF — rerun with `go run -race .` for a real check")
	}
	ids := splitList(*exchangesFlag)
	wanted := splitList(*symbolsFlag)
	reports := make([]report, len(ids))
	var wg sync.WaitGroup
	// the exchanges run side by side: instances share package-level state too
	for i, id := range ids {
		wg.Add(1)
		go func(index int, exchangeId string) {
			defer wg.Done()
			reports[index] = testExchange(exchangeId, wanted, strings.TrimSpace(*churnFlag))
		}(i, id)
	}
	wg.Wait()
	failures, panics, finished := 0, 0, true
	for _, entry := range reports {
		failures += entry.failures
		panics += entry.panics
		finished = finished && entry.finished
	}
	fmt.Println()
	if !finished {
		fmt.Println("RESULT: some goroutines never returned (possible deadlock)")
		os.Exit(1)
	}
	if panics > 0 {
		fmt.Printf("RESULT: %d call(s) panicked (see above)\n", panics)
		os.Exit(1)
	}
	if failures > 0 {
		fmt.Printf("RESULT: finished, %d call(s) returned an error (see above)\n", failures)
		if *strictFlag {
			os.Exit(1)
		}
		return
	}
	// a data race would already have been printed above by the runtime,
	// and the process exits with status 66 once main returns
	fmt.Println("RESULT: every call succeeded and every goroutine returned")
}
