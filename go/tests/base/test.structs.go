package base

import (
	"fmt"
	"reflect"

	ccxt "github.com/ccxt/ccxt/go/v4"
	ccxtpro "github.com/ccxt/ccxt/go/v4/pro"
)

func TestExchangeStruct(types reflect.Type, links map[string]interface{}) {
	for i := 0; i < types.NumField(); i++ {
		field := types.Field(i)
		val, ok := links[field.Name]
		if !ok {
			panic(fmt.Sprintf("Field %s not found in links", field.Name))
		}
		Assert(field.Type.String() == val, fmt.Sprintf("Field %s type mismatch: got %s, want %v", field.Name, field.Type.String(), val))
	}
}

func TestStructs() {
	binance, binanceusdm, myokx := ccxt.NewBinance(nil), ccxt.NewBinanceusdm(nil), ccxt.NewMyokx(nil)
	binanceWs, binanceusdmWs, myokxWs := ccxtpro.NewBinance(nil), ccxtpro.NewBinanceusdm(nil), ccxtpro.NewMyokx(nil)
	for _, tc := range []struct {
		inst  any
		links map[string]interface{}
	}{
		{binance, map[string]interface{}{"Exchange": "ccxt.Exchange"}},
		{binanceusdm, map[string]interface{}{"Binance": "ccxt.Binance"}},
		{myokx, map[string]interface{}{"Okx": "ccxt.Okx"}},
		{binanceWs, map[string]interface{}{"Binance": "*ccxt.Binance", "base": "*ccxt.Binance"}},
		{binanceusdmWs, map[string]interface{}{"Binance": "*ccxtpro.Binance", "base": "*ccxtpro.Binance"}},
		{myokxWs, map[string]interface{}{"Okx": "*ccxtpro.Okx", "base": "*ccxtpro.Okx"}},
	} {
		TestExchangeStruct(reflect.TypeOf(tc.inst).Elem(), tc.links)
	}
	var _ func(...any) <-chan ccxt.AsyncResult[*int64] = binance.FetchTimeAsync
	var _ func(...any) (int64, error) = binance.FetchTime
	var _ func(...any) <-chan ccxt.AsyncResult[*int64] = binanceusdm.FetchTimeAsync
	var _ func(...any) (int64, error) = binanceusdm.FetchTime
	var _ func(string, ...ccxt.WatchTickerOptions) (ccxt.Ticker, error) = binanceWs.WatchTicker
	var _ func(...any) (int64, error) = binanceWs.FetchTime
	fmt.Println("Structs tests passed!")
}
