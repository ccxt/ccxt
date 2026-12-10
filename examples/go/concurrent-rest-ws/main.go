package main

import (
	"fmt"
	"sync"
	"time"

	ccxt "github.com/ccxt/ccxt/go/v4"
	ccxtpro "github.com/ccxt/ccxt/go/v4/pro"
)

func main() {
	exchange := ccxtpro.NewBinance(nil)
	symbols := []string{"BTC/USDT", "ETH/USDT", "SOL/USDT"}

	if _, err := exchange.LoadMarkets(); err != nil {
		panic(err)
	}

	var wg sync.WaitGroup
	run := func(name string, call func() error) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := call(); err != nil {
				fmt.Println(name, "error:", err)
				return
			}
			fmt.Println(name, "ok")
		}()
	}

	fmt.Println("REST")
	for round := 0; round < 3; round++ {
		run("fetchTickers", func() error {
			_, err := exchange.FetchTickers(ccxt.WithFetchTickersSymbols(symbols))
			return err
		})
		for _, symbol := range symbols {
			run("fetchTrades "+symbol, func() error {
				_, err := exchange.FetchTrades(symbol)
				return err
			})
			run("fetchTicker "+symbol, func() error {
				_, err := exchange.FetchTicker(symbol)
				return err
			})
			run("fetchOrderBook "+symbol, func() error {
				_, err := exchange.FetchOrderBook(symbol)
				return err
			})
			run("fetchOHLCV "+symbol, func() error {
				_, err := exchange.FetchOHLCV(symbol, ccxt.WithFetchOHLCVTimeframe("1m"))
				return err
			})
		}
	}
	wg.Wait()

	fmt.Println("WS")
	deadline := time.Now().Add(20 * time.Second)
	watch := func(name string, call func() error) {
		run(name, func() error {
			updates := 0
			for time.Now().Before(deadline) {
				if err := call(); err != nil {
					return err
				}
				updates++
			}
			fmt.Println(name, "updates:", updates)
			return nil
		})
	}
	for _, symbol := range symbols {
		watch("watchOrderBook "+symbol, func() error {
			_, err := exchange.WatchOrderBook(symbol)
			return err
		})
		watch("watchOHLCV "+symbol, func() error {
			_, err := exchange.WatchOHLCV(symbol, ccxt.WithWatchOHLCVTimeframe("1m"))
			return err
		})
		watch("watchTicker "+symbol, func() error {
			_, err := exchange.WatchTicker(symbol)
			return err
		})
		watch("watchTrades "+symbol, func() error {
			_, err := exchange.WatchTrades(symbol)
			return err
		})
	}
	wg.Wait()

	exchange.Close()
}
