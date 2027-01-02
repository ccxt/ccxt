package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"

	ccxt "github.com/ccxt/ccxt/go/v4"
)

const (
	ROOT_DIR = "/../"
	BASE_DIR = "go/tests/types/static/"
)

func Green(str string) { fmt.Println("\033[32m" + str + "\033[0m") }
func Blue(str string)  { fmt.Println("\033[34m" + str + "\033[0m") }

func Assert(conds ...bool) {
	for _, cond := range conds {
		if !cond {
			panic("Assertion failed")
		}
	}
}

func GetRootDir() string {
	dir, err := os.Getwd()
	if err != nil {
		return ""
	}
	if strings.HasSuffix(dir, "/ccxt") {
		return dir + "/"
	}
	return dir + ROOT_DIR
}

func readStaticJSON(rel string) any {
	content, err := os.ReadFile(GetRootDir() + rel)
	if err != nil {
		panic(err)
	}
	var result any
	if err := json.Unmarshal(content, &result); err != nil {
		panic(err)
	}
	return result
}

func assertOrderBook(ob ccxt.OrderBook) {
	Assert(*ob.Symbol == "BTC/USDT", len(ob.Asks) > 0, len(ob.Bids) > 0)
	Assert(ob.Asks[0][0] > 0, ob.Asks[0][1] > 0)
}

func testOrderBook(ex *ccxt.Binance) {
	Blue("Testing OrderBook type")
	assertOrderBook(ccxt.NewOrderBook(ex.ParseOrderBook(readStaticJSON(BASE_DIR+"orderbook.json"), "BTC/USDT")))
}

func testOHLCV(ex *ccxt.Binance) {
	Blue("Testing OHLCV type")
	typed := ccxt.NewOHLCVArray(ex.ParseOHLCVs(ex.ToArray(readStaticJSON(BASE_DIR+"ohlcv.json")), nil, "1m", nil, nil, false))
	Assert(len(typed) > 0)
	o := typed[0]
	Assert(o.Close > 0, o.High > 0, o.Low > 0, o.Open > 0, o.Volume > 0, o.Timestamp > 0)
}

func testTrade(ex *ccxt.Binance) {
	Blue("Testing Trade type")
	market := ccxt.SafeMapGet(ex.Markets, "BTC/USDT")
	typed := ccxt.NewTradeArray(ex.ParseTrades(readStaticJSON(BASE_DIR+"trades.json"), market))
	Assert(len(typed) > 0)
	t := typed[0]
	Assert(*t.Symbol == "BTC/USDT", *t.Side != "", *t.Price > 0, *t.Amount > 0, t.Info != nil)
}

func testTicker(ex *ccxt.Binance) {
	Blue("Testing Ticker type")
	ticker := ccxt.NewTickers(ex.ParseTickers(readStaticJSON(BASE_DIR + "tickers.json"))).Tickers["BTC/USDT"]
	Assert(*ticker.Symbol == "BTC/USDT", *ticker.Datetime != "", *ticker.Timestamp > 0, *ticker.Close > 0, *ticker.Last > 0, ticker.Info != nil)
}

func testOrder(ex *ccxt.Binance) {
	Blue("Testing Order type")
	typed := ccxt.NewOrderArray(ex.ParseOrders(readStaticJSON(BASE_DIR + "orders.json")))
	Assert(len(typed) > 0)
	o := typed[0]
	Assert(*o.Id != "", *o.Symbol != "", *o.Side != "", *o.Status != "", *o.Price > 0, *o.Amount > 0, o.Info != nil)
}

func testPosition(ex *ccxt.Binance) {
	Blue("Testing Position type")
	content := readStaticJSON(BASE_DIR + "positions.json").([]any)
	parsedPositions := make([]any, 0, len(content))
	for _, item := range content {
		parsedPositions = append(parsedPositions, ex.ParsePositionRisk(item.(map[string]any)))
	}
	typed := ccxt.NewPositionArray(parsedPositions)
	Assert(len(typed) > 0)
	p := typed[1]
	Assert(*p.Symbol != "", *p.Side != "", *p.Contracts > 0, *p.Timestamp > 0, *p.Datetime != "", typed[0].Info != nil)
}

func testBalance(ex *ccxt.Binance) {
	Blue("Testing Balance type")
	content := readStaticJSON(BASE_DIR + "balance.json").(map[string]any)
	typed := ccxt.NewBalances(ex.ParseBalanceCustom(content, "linear", nil, false))
	Assert(*typed.Free["USDT"] > 0, *typed.Used["USDT"] > 0, *typed.Balances["USDT"].Free > 0, *typed.Balances["USDT"].Used > 0)
}

func testWsOrderBook(ex *ccxt.Binance) {
	Blue("Testing WS OrderBook type")
	wsOrderBook := ex.OrderBook()
	wsOrderBook.Reset(ex.ParseOrderBook(readStaticJSON(BASE_DIR+"orderbook.json"), "BTC/USDT"))
	Assert(wsOrderBook != nil, wsOrderBook.Symbol == "BTC/USDT", wsOrderBook.Bids != nil, wsOrderBook.Asks != nil)
	assertOrderBook(ccxt.NewOrderBookFromWs(wsOrderBook))
}

func initExchangeOffline() *ccxt.Binance {
	exchange := ccxt.NewBinance(nil)
	ccxt.SafeMapReplace(exchange.Markets, readStaticJSON("ts/src/test/static/markets/binance.json").(map[string]any))
	exchange.LoadMarkets()
	return exchange
}

func main() {
	exchange := initExchangeOffline()
	for _, fn := range []func(*ccxt.Binance){
		testOrderBook, testOHLCV, testTrade, testTicker, testOrder, testPosition, testBalance, testWsOrderBook,
	} {
		fn(exchange)
	}
	Green("All tests passed")
}
