package base

import (
	"fmt"
	"sync"
	"time"

	ccxt "github.com/ccxt/ccxt/go/v4"
)

func TestFutures() {
	fmt.Println("Running Futures tests...")
	BroadCastResultToMultipleReceivers()
	FuturesRaceMultipleReceiversTest()
	AwaitAfterResolveTest()
	fmt.Println("Futures tests passed!")
}

func runGroup(fns ...func()) {
	var wg sync.WaitGroup
	wg.Add(len(fns))
	for _, fn := range fns {
		fn := fn
		go func() { defer wg.Done(); fn() }()
	}
	wg.Wait()
}

func BroadCastResultToMultipleReceivers() {
	fut := ccxt.NewFuture()
	runGroup(
		func() { time.Sleep(20 * time.Millisecond); fut.Resolve("hello") },
		func() { <-fut.Await() },
		func() { <-fut.Await() },
	)
}

func AwaitAfterResolveTest() {
	fut := ccxt.NewFuture()
	ch2 := fut.Await()
	runGroup(
		func() { time.Sleep(100 * time.Millisecond); <-fut.Await() },
		func() { <-ch2 },
		func() { time.Sleep(20 * time.Millisecond); fut.Resolve("Hello world!") },
	)
}

func FuturesRaceMultipleReceiversTest() {
	client := ccxt.NewClient("url", nil, nil, nil, nil, nil)
	fut := client.NewFuture("ob:BTC/USDT")
	go func() { time.Sleep(20 * time.Millisecond); fut.Resolve("hello") }()
	futures := []*ccxt.Future{fut}
	r1 := waitFuture(client, ccxt.FutureRace(futures))
	r2 := waitFuture(client, ccxt.FutureRace(futures))
	<-r1
	<-r2
}

func waitFuture(client *ccxt.Client, fut *ccxt.Future) <-chan interface{} {
	ch := make(chan interface{})
	go func() { defer close(ch); <-fut.Await(); ch <- true }()
	return ch
}
