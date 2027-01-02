// CCXT cross-language benchmark — Go
//
// Mirrors examples/benchmarks/bench.mjs: same workload, same metrics, same
// ##RESULT## output.
//
//	latency / CPU (getrusage) / peak RSS (/proc/self/status VmHWM) / bandwidth
//
// Run from this directory:
//
//	go run . rest   |   go run . ws   |   go run . load
//
// Every mode has a warm-up that is not part of the measurement, see ../README.md.
//
// Config via env: see ../README.md. BENCH_REST_URL, BENCH_WS_URL and BENCH_WS_T0 point at
// the offline server (see ../offline)
package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"math"
	"os"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"

	ccxt "github.com/ccxt/ccxt/go/v4"
	ccxtpro "github.com/ccxt/ccxt/go/v4/pro"
)

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func round2all(xs []float64) []float64 {
	out := make([]float64, len(xs))
	for i, x := range xs {
		out[i] = math.Round(x*100) / 100
	}
	return out
}

func envInt(key string, def int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return def
}

func nowMs() float64 {
	return float64(time.Now().UnixNano()) / 1e6
}

func statusKb(field string) int {
	f, err := os.Open("/proc/self/status")
	if err != nil {
		return 0
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := sc.Text()
		if strings.HasPrefix(line, field+":") {
			fields := strings.Fields(line)
			if len(fields) >= 2 {
				n, _ := strconv.Atoi(fields[1])
				return n
			}
		}
	}
	return 0
}

func peakRssKb() int    { return statusKb("VmHWM") }
func currentRssKb() int { return statusKb("VmRSS") }

// deterministic synthetic order book (integer values), matching the other languages
func buildRawBook(levels int) string {
	bids := make([][]int, levels)
	asks := make([][]int, levels)
	for i := 0; i < levels; i++ {
		bids[i] = []int{1000000 - i, 500 + i}
		asks[i] = []int{1000000 + i, 500 + i}
	}
	b, _ := json.Marshal(map[string]any{"bids": bids, "asks": asks, "timestamp": 1700000000000})
	return string(b)
}

func cpuSecs() (float64, float64) {
	var ru syscall.Rusage
	syscall.Getrusage(syscall.RUSAGE_SELF, &ru)
	user := float64(ru.Utime.Sec) + float64(ru.Utime.Usec)/1e6
	sys := float64(ru.Stime.Sec) + float64(ru.Stime.Usec)/1e6
	return user, sys
}

func round(v float64, d int) float64 {
	p := 1.0
	for i := 0; i < d; i++ {
		p *= 10
	}
	return float64(int64(v*p+0.5)) / p
}

func stats(arr []float64) map[string]float64 {
	if len(arr) == 0 {
		return map[string]float64{"min": 0, "p50": 0, "p90": 0, "p95": 0, "p99": 0, "max": 0, "avg": 0}
	}
	s := make([]float64, len(arr))
	copy(s, arr)
	sort.Float64s(s)
	n := len(s)
	q := func(p float64) float64 {
		idx := int(p * float64(n))
		if idx >= n {
			idx = n - 1
		}
		return s[idx]
	}
	sum := 0.0
	for _, v := range s {
		sum += v
	}
	return map[string]float64{
		"min": round(s[0], 2),
		"p50": round(q(0.5), 2),
		"p90": round(q(0.9), 2),
		"p95": round(q(0.95), 2),
		"p99": round(q(0.99), 2),
		"max": round(s[n-1], 2),
		"avg": round(sum/float64(n), 2),
	}
}

// set when the offline server is used: the exchange time of its ws snapshot, l2 update
// number k is stamped wsT0 + k ms
var wsT0 = int64(envInt("BENCH_WS_T0", 0))

func config(connection int) map[string]any {
	extra := map[string]any{}
	if url := os.Getenv("BENCH_REST_URL"); url != "" {
		extra["urls"] = map[string]any{"api": map[string]any{"rest": url, "ws": fmt.Sprintf("%s&n=%d", os.Getenv("BENCH_WS_URL"), connection)}}
	}
	return extra
}

func must[T any](value T, err error) T {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	return value
}

// adds what the caller ended up with, only comparable when every language gets the same
// data; the digest is FNV-1a over every level of the book, see ../offline/data.mjs
func addBook(result map[string]any, book ccxt.OrderBook) {
	if wsT0 == 0 {
		return
	}
	h := fnv.New32a()
	for _, side := range []struct {
		name   string
		levels [][]float64
	}{{"b", book.Bids}, {"a", book.Asks}} {
		for _, level := range side.levels {
			fmt.Fprintf(h, "%s%d,%d;", side.name, int64(math.Round(level[0]*100)), int64(math.Round(level[1]*1e8)))
		}
	}
	result["bookLevels"] = len(book.Bids) + len(book.Asks)
	result["bookDigest"] = fmt.Sprintf("%08x", h.Sum32())
}

// the library's rate limiter is off, only the control run of the `throttle` check sets this
var rateLimit = os.Getenv("BENCH_RATE_LIMIT") == "1"

// Follows a warm-up of n items. The CPU per item in its first and in its last tenth shows
// whether the runtime had settled before the measurement started.
type warmup struct {
	n, tenth, lastFrom              int
	start, cpuStart, cpuLast, first float64
}

func newWarmup(n int) *warmup {
	user, _ := cpuSecs()
	return &warmup{n: n, tenth: max(1, n/10), start: nowMs(), cpuStart: user, cpuLast: user, first: -1}
}

func (w *warmup) done(items int) {
	if w.first < 0 && items >= w.tenth {
		user, _ := cpuSecs()
		w.first = (user - w.cpuStart) / float64(items)
	}
	if w.lastFrom == 0 && items >= w.n-w.tenth && items < w.n {
		w.lastFrom = items
		w.cpuLast, _ = cpuSecs()
	}
}

func (w *warmup) result() map[string]any {
	last := 0.0
	if w.n > 0 {
		user, _ := cpuSecs()
		last = (user - w.cpuLast) / float64(w.n-w.lastFrom)
	}
	return map[string]any{
		"count":      w.n,
		"ms":         round(nowMs()-w.start, 1),
		"cpuFirstMs": round(max(w.first, 0)*1000, 3),
		"cpuLastMs":  round(last*1000, 3),
	}
}

func emit(obj map[string]any) {
	b, _ := json.Marshal(obj)
	fmt.Println("##RESULT## " + string(b))
}

func main() {
	mode := "rest"
	if len(os.Args) > 1 {
		mode = os.Args[1]
	}
	exchange := env("BENCH_EXCHANGE", "coinbase")
	symbol := env("BENCH_SYMBOL", "BTC/USD")
	if exchange != "coinbase" {
		fmt.Fprintln(os.Stderr, "the Go harness only builds coinbase")
		os.Exit(1)
	}
	if mode == "rest" {
		benchRest(exchange, symbol)
	} else if mode == "ws" {
		benchWs(exchange, symbol)
	} else {
		benchLoad(exchange, symbol)
	}
}

// offline compute-bound load: parse a large order book in a tight loop (no network).
func benchLoad(exchange, symbol string) {
	seconds := envInt("BENCH_LOAD_SECONDS", 8)
	levels := envInt("BENCH_LOAD_LEVELS", 1000)
	retain := envInt("BENCH_LOAD_RETAIN", 2000)
	ex := ccxt.NewCoinbase(map[string]any{})
	raw := buildRawBook(levels)
	warm := newWarmup(envInt("BENCH_LOAD_WARMUP", 2000))
	for i := 1; i <= warm.n; i++ {
		ex.ParseOrderBook(ex.ParseJson(raw), symbol)
		warm.done(i)
	}
	warmResult := warm.result()
	// Part A — CPU throughput, time-boxed
	u0, s0 := cpuSecs()
	t0 := nowMs()
	deadline := t0 + float64(seconds)*1000
	ops := 0
	sink := 0
	for nowMs() < deadline {
		ob := ex.ParseOrderBook(ex.ParseJson(raw), symbol)
		sink += len(ob)
		ops++
	}
	wallA := nowMs() - t0
	u1, s1 := cpuSecs()
	cpu := (u1 - u0) + (s1 - s0)
	// Part B — memory footprint of retained structures
	rssBefore := currentRssKb()
	kept := make([]any, 0, retain)
	for i := 0; i < retain; i++ {
		kept = append(kept, ex.ParseOrderBook(ex.ParseJson(raw), symbol))
	}
	rssAfter := currentRssKb()
	perBookKb := round(float64(rssAfter-rssBefore)/float64(retain), 2)
	_ = sink
	emit(map[string]any{
		"language":     "Go",
		"runtime":      runtime.Version(),
		"ccxt":         ccxt.Version,
		"mode":         "load",
		"levels":       levels,
		"seconds":      seconds,
		"warmup":       warmResult,
		"ops":          ops,
		"opsPerSec":    round(float64(ops)/(wallA/1000.0), 1),
		"cpuUserSec":   round(u1-u0, 3),
		"cpuSystemSec": round(s1-s0, 3),
		"cpuPerOpUs":   round(cpu*1e6/float64(ops), 2),
		"peakRssMb":    round(float64(peakRssKb())/1024.0, 1),
		"retainBooks":  retain,
		"perBookKb":    perBookKb,
		"keptLen":      len(kept),
	})
}

func benchRest(exchange, symbol string) {
	iters := envInt("BENCH_REST_ITERS", 60)
	sleepMs := envInt("BENCH_SLEEP_MS", 250)
	// We report wall clock around FetchOrderBook only. An earlier version split
	// that into "network" and "processing" via an instrumented base; the control
	// in examples/benchmarks/net-baseline showed those spans are not comparable
	// across languages, so the split was dropped rather than reported.
	ex := ccxt.NewCoinbase(config(0))
	ex.EnableRateLimit = rateLimit // C# and Java ignore the constructor option, so every language sets the property
	w0 := nowMs()
	must(ex.LoadMarkets())
	loadMarketsMs := nowMs() - w0
	c0 := nowMs()
	must(ex.FetchOrderBook(symbol))
	coldCallMs := nowMs() - c0
	// the warm-up calls follow each other without a pause, except on a real exchange;
	// offline the first FetchTime takes the network delay away and the second brings it back
	must(ex.FetchTime())
	warm := newWarmup(envInt("BENCH_REST_WARMUP", 2000))
	for w := 1; w <= warm.n; w++ {
		must(ex.FetchOrderBook(symbol))
		if wsT0 == 0 {
			time.Sleep(time.Duration(sleepMs) * time.Millisecond)
		}
		warm.done(w)
	}
	warmResult := warm.result()
	must(ex.FetchTime())
	u0, s0 := cpuSecs()
	latency := []float64{}
	totalBytes := 0
	var book ccxt.OrderBook
	for i := 0; i < iters; i++ {
		t0 := nowMs()
		book = must(ex.FetchOrderBook(symbol))
		total := nowMs() - t0
		latency = append(latency, total)
		if ex.Last_http_response != nil {
			totalBytes += len(*ex.Last_http_response)
		}
		time.Sleep(time.Duration(sleepMs) * time.Millisecond)
	}
	u1, s1 := cpuSecs()
	result := map[string]any{
		"language":        "Go",
		"runtime":         runtime.Version(),
		"ccxt":            ccxt.Version,
		"mode":            "rest",
		"exchange":        exchange,
		"symbol":          symbol,
		"iterations":      iters,
		"enableRateLimit": ex.EnableRateLimit,
		"warmup":          warmResult,
		"coldCallMs":      round(coldCallMs, 2),
		"loadMarketsMs":   round(loadMarketsMs, 2),
		"latencyMs":       stats(latency),
		// raw per-call samples so any percentile can be recomputed from the data
		"latencySamplesMs": round2all(latency),
		"cpuUserSec":       round(u1-u0, 3),
		"cpuSystemSec":     round(s1-s0, 3),
		"peakRssMb":        round(float64(peakRssKb())/1024.0, 1),
		"bytesTotal":       totalBytes,
		"bytesPerCall":     totalBytes / iters,
	}
	addBook(result, book)
	emit(result)
}

// connection number i: a new exchange instance and its first book, which is the snapshot.
// The url differs because the Rust crates share one connection per url in a process.
func firstBook(symbol string, i int) (*ccxtpro.Coinbase, float64) {
	ex := ccxtpro.NewCoinbase(config(i))
	ex.EnableRateLimit = rateLimit
	must(ex.LoadMarkets())
	t0 := nowMs()
	must(ex.WatchOrderBook(symbol))
	return ex, nowMs() - t0
}

func benchWs(exchange, symbol string) {
	// the snapshot is a large one-time cost and measured on its own: the first one of the
	// process is the cold figure, then some to warm up, then the timed ones
	warmupSnapshots := envInt("BENCH_WS_WARMUP_SNAPSHOTS", 5)
	ex, coldMs := firstBook(symbol, 0)
	coldPeakKb := peakRssKb()
	snapshots := []float64{}
	for i := 1; i <= warmupSnapshots+envInt("BENCH_WS_SNAPSHOTS", 3); i++ {
		ex.Close()
		var ms float64
		ex, ms = firstBook(symbol, i)
		snapshots = append(snapshots, ms)
	}
	steady := envInt("BENCH_WS_UPDATES", 200) - 1
	applied := 0 // updates the book contains
	var book ccxt.OrderBook
	nextBook := func() {
		book = must(ex.WatchOrderBook(symbol))
		// a call can return after several updates: offline the book tells how many
		if wsT0 == 0 {
			applied++
		} else {
			applied = int(*book.Timestamp - wsT0)
		}
	}
	// FetchTime tells the offline server to send the next part of the updates: the warm-up
	// ones, and then the measured ones
	warm := newWarmup(envInt("BENCH_WS_WARMUP_UPDATES", 2000))
	if warm.n > 0 {
		must(ex.FetchTime())
		for applied < warm.n {
			nextBook()
			warm.done(applied)
		}
	}
	warmResult := warm.result()
	must(ex.FetchTime())
	u0, s0 := cpuSecs()
	gaps := []float64{}
	watchCalls := 0
	firstApplied := 0         // updates the book contained when the first call brought new ones,
	firstAt, last := 0.0, 0.0 // and that time: the clock starts there, not with the request
	for applied < warm.n+steady {
		before := applied
		nextBook()
		if applied == before {
			continue // a message without changes, sent while the server was waiting
		}
		t := nowMs()
		watchCalls++
		if watchCalls == 1 {
			firstApplied = applied
			firstAt = t
		} else {
			gaps = append(gaps, t-last)
		}
		last = t
	}
	u1, s1 := cpuSecs()
	cpuUser := u1 - u0
	rate := 0.0
	if applied > firstApplied {
		rate = float64(applied-firstApplied) / ((last - firstAt) / 1000.0)
	}
	result := map[string]any{
		"language":          "Go",
		"runtime":           runtime.Version(),
		"ccxt":              ccxt.Version,
		"mode":              "ws",
		"exchange":          exchange,
		"symbol":            symbol,
		"updates":           steady,
		"enableRateLimit":   ex.EnableRateLimit,
		"warmupSnapshots":   warmupSnapshots,
		"warmup":            warmResult,
		"coldSnapshotMs":    round(coldMs, 2),
		"coldPeakRssMb":     round(float64(coldPeakKb)/1024.0, 1),
		"snapshotMs":        stats(snapshots[warmupSnapshots:])["p50"],
		"snapshotSamplesMs": round2all(snapshots), // the warm-up ones first
		"gapMs":             stats(gaps),
		"updatesPerSec":     round(rate, 2),
		"watchCalls":        watchCalls,
		"cpuPerUpdateMs":    round(cpuUser*1000.0/float64(steady), 3),
		"cpuUserSec":        round(cpuUser, 3),
		"cpuSystemSec":      round(s1-s0, 3),
		"peakRssMb":         round(float64(peakRssKb())/1024.0, 1),
	}
	addBook(result, book)
	emit(result)
}
