package main

import (
	"fmt"

	"github.com/ccxt/tests/base"
	cache "github.com/ccxt/tests/base/cache"
)

func main() {
	if base.GetCliArgValue("--baseTests") {
		if base.GetCliArgValue("--ws") {
			cache.TestWsCache()
			cache.TestWsOrderBook()
			fmt.Println("Base WS tests passed!")
		} else {
			if res := <-base.BaseTestsInitAsync(); res.Err != nil {
				panic(res.Err)
			}
			fmt.Println("Base REST tests passed!")
		}
		return
	}
	res := <-base.NewTestMainClass().InitAsync(base.GetCliPositionalArg(0), base.GetCliPositionalArg(1), base.GetCliPositionalArgString(2))
	fmt.Printf("Got res: %v\n", res.Value)
	if res.Err != nil {
		panic(res.Err)
	}
}
