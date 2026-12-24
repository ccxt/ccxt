package ccxt

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"testing"
	"unsafe"
)

// referenceParseJson is the two-pass implementation ParseJson had before the single-pass decoder, kept
// verbatim so that the tests compare against independent code.
func referenceParseJson(input string) any {
	result := any(nil)
	decoder := json.NewDecoder(strings.NewReader(input))
	decoder.UseNumber()
	if err := decoder.Decode(&result); err != nil {
		return nil
	}
	return referenceNormalize(result)
}

func referenceNormalize(data any) any {
	switch v := data.(type) {
	case map[string]any:
		for key, val := range v {
			v[key] = referenceNormalize(val)
		}
		return v
	case []any:
		for i, val := range v {
			v[i] = referenceNormalize(val)
		}
		return v
	case json.Number:
		numStr := v.String()
		if i, err := strconv.ParseInt(numStr, 10, 64); err == nil {
			return i
		}
		if f, err := strconv.ParseFloat(numStr, 64); err == nil {
			if strconv.FormatFloat(f, 'g', -1, 64) == numStr {
				return f
			}
		}
		return numStr
	default:
		return v
	}
}

// sameJson is reflect.DeepEqual that also tells -0 from 0; nil and empty containers already differ
func sameJson(a any, b any) bool {
	if fa, ok := a.(float64); ok {
		fb, ok := b.(float64)
		return ok && math.Float64bits(fa) == math.Float64bits(fb)
	}
	return reflect.DeepEqual(a, b)
}

func assertSameParse(t *testing.T, input string) {
	t.Helper()
	want := referenceParseJson(input)
	got := (*BaseExchange)(nil).ParseJson(input)
	if !sameJson(got, want) {
		if len(input) > 300 {
			input = input[:300] + "..."
		}
		t.Fatalf("ParseJson(%q)\n got %#v\nwant %#v", input, got, want)
	}
}

var jsonCases = []string{
	``, ` `, `null`, `true`, `1`, `"a"`, `{}`, `[]`, ` { } `, "\t[\r\n]\n", `[[],{},[{}],{"a":[]}]`,
	`[null,true,false]`, `[tru]`, `[nulll]`, `[True]`, `[NaN]`, `[Infinity]`,
	// numbers: kept as int64, as float64 only when it prints back the same, else as text
	`[0,-0,1,-1,42,255,256,9223372036854775807,-9223372036854775808,9223372036854775808,123456789012345678901234567890]`,
	`[0.1,1.5,-1.5,1.0,1.10,0.00001,0.000001,1e5,1E5,1e+5,1e-7,1e21,1e+21,100000000000000000000.5,1e400,-1e400,1e-400,-0.0]`,
	`[0.1234567890123456789,79228162514264337593543950335,12345.678]`,
	`[01]`, `[+1]`, `[.5]`, `[1.]`, `[1.e5]`, `[1e]`, `[1e+]`, `[-]`, `[--1]`, `[0x10]`, `[1_000]`, `[1 2]`,
	// strings
	`["","a","é","日本語","😀","\u00e9","\ud83d\ude00","\ud83d","\/","\"","\\","\b\f\n\r\t"]`,
	`["\x"]`, `["\u12"]`, `["\u12G4"]`, `["abc`, `["abc\`, `["abc\"`, "[\"a\nb\"]", "[\"a\x00b\"]", "[\"a\x7fb\"]",
	"[\"\xff\"]", "[\"\xc3\x28\"]", "[\"\xed\xa0\x80\"]", "[\"\\n\xff\"]", "{\"\xff\":1}", "\ufeff{}",
	// objects
	`{"a":1,"a":2}`, `{"a":{"x":1},"a":{"y":2}}`, `{"a":[1,2],"a":[3]}`, `{"a":{"x":1},"a":null}`, `{"\u0061":1,"a":2}`, `{"":1}`,
	`{"a"}`, `{"a":}`, `{"a":1,}`, `{,}`, `{a:1}`, `{'a':1}`, `{"a" : 1 , "b" : [ 1 , 2 ] }`, `{"a":1 "b":2}`, `{1:2}`,
	`[1,]`, `[,1]`, `[1,,2]`, `[1`, `{"a":1`, `[1}`, `{"a":1]`, `]`, `}`, `[`, `{`, `{"a":`, `{"a`,
	// only the first value is read
	`{"a":1} trailing`, `{"a":1}{"b":2}`, `[1]]`, `[1],`, `{} `, `1 2`, `"a" x`, `<html></html>`, `/**/{}`,
}

func TestParseJsonMatchesReference(t *testing.T) {
	for _, input := range jsonCases {
		assertSameParse(t, input)
	}
	for _, depth := range []int{10, maxFastJsonDepth - 1, maxFastJsonDepth, maxFastJsonDepth + 1, maxFastJsonDepth + 2, 9999, 10000, 10001} {
		assertSameParse(t, strings.Repeat("[", depth)+strings.Repeat("]", depth))
	}
}

// every document in the static fixtures, and every truncation of a few of them
func TestParseJsonMatchesReferenceOnFixtures(t *testing.T) {
	files, err := filepath.Glob("../../ts/src/test/static/*/*.json")
	if err != nil {
		t.Fatal(err)
	}
	if len(files) == 0 {
		t.Skip("the static fixtures are not part of the published module")
	}
	for _, file := range files {
		raw, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		text := string(raw)
		if referenceParseJson(text) == nil {
			t.Fatalf("%s is not valid JSON", file)
		}
		if decoder := (fastJsonDecoder{text: text}); true {
			if _, ok := decoder.document(); !ok {
				t.Errorf("%s fell back to encoding/json", file)
			}
		}
		assertSameParse(t, text)
	}
	sample := `{"code":"0","data":[{"px":"1.50","sz":2.50,"ts":1700000000000,"ok":true,"n":null,"s":"a\"\u00e9é"},[-1.5e3,0]]} `
	for end := 0; end <= len(sample); end++ {
		assertSameParse(t, sample[:end])
	}
}

func TestParseJsonValuesAreIndependent(t *testing.T) {
	parsed := (*BaseExchange)(nil).ParseJson(`[{"a":[1,2]},{"a":[1,2]},[1,2]]`).([]any)
	first := parsed[0].(map[string]any)
	first["a"] = append(first["a"].([]any), int64(3))
	first["b"] = true
	want := referenceParseJson(`[{"a":[1,2,3],"b":true},{"a":[1,2]},[1,2]]`)
	if !reflect.DeepEqual(any(parsed), want) {
		t.Fatalf("got %#v, want %#v", parsed, want)
	}
}

// run with -race: documents are decoded by many goroutines at once, each changes its result, and nothing is shared
func TestParseJsonConcurrent(t *testing.T) {
	documents := []string{}
	for _, text := range benchmarkDocuments() {
		documents = append(documents, text)
	}
	documents = append(documents, jsonCases...)
	want := make([]any, len(documents))
	for i, text := range documents {
		want[i] = referenceParseJson(text)
	}
	var workers sync.WaitGroup
	for w := 0; w < 8; w++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for round := 0; round < 5; round++ {
				for i, text := range documents {
					got := (*BaseExchange)(nil).ParseJson(text)
					if !sameJson(got, want[i]) {
						t.Errorf("document %d differs", i)
						return
					}
					switch v := got.(type) {
					case map[string]any:
						v["changed"] = w
					case []any:
						if len(v) > 0 {
							v[0] = w
						}
					}
				}
			}
		}()
	}
	workers.Wait()
}

// run with -race: documents with keys nobody has seen yet, so that nothing about keys can be shared unnoticed
func TestParseJsonConcurrentNewKeys(t *testing.T) {
	var workers sync.WaitGroup
	for w := 0; w < 8; w++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for round := 0; round < 20; round++ {
				var text strings.Builder
				text.WriteByte('{')
				for k := 0; k < 200; k++ {
					if k > 0 {
						text.WriteByte(',')
					}
					fmt.Fprintf(&text, `"w%dr%dk%d":%d`, w, round, k, k)
				}
				text.WriteByte('}')
				if got := (*BaseExchange)(nil).ParseJson(text.String()); !sameJson(got, referenceParseJson(text.String())) {
					t.Errorf("worker %d, round %d differs", w, round)
					return
				}
			}
		}()
	}
	workers.Wait()
}

// a value kept from a document must not keep the whole document in memory: no string points into the input
func TestParseJsonDoesNotRetainInput(t *testing.T) {
	input := `{"id":"abc","long":123456789012345678901234567890,"exact":1.10,"nested":[{"key":"value","é":"ü","escaped":"a\nb"}]}`
	start := uintptr(unsafe.Pointer(unsafe.StringData(input)))
	check := func(text string) {
		if at := uintptr(unsafe.Pointer(unsafe.StringData(text))); at >= start && at < start+uintptr(len(input)) {
			t.Errorf("%q points into the input", text)
		}
	}
	var walk func(value any)
	walk = func(value any) {
		switch v := value.(type) {
		case string:
			check(v)
		case []any:
			for _, item := range v {
				walk(item)
			}
		case map[string]any:
			for key, item := range v {
				check(key)
				walk(item)
			}
		}
	}
	walk((*BaseExchange)(nil).ParseJson(input))
}

// what reaches the handler of a websocket client, text and binary frames alike, on several clients at once:
// long integers followed by a comma are quoted first, as they were with the previous decoder
func TestOnMessageMatchesReference(t *testing.T) {
	frames := append([]string{
		`{"id":8389765929445198309,"u":123456789012345,"v":12345678901234,"w":123456789012345}`,
		`{"a":[123456789012345678,1],"b":-123456789012345678,"c":1234567890123456.5,"d":12345678901234567890}`,
		`{"stream":"btcusdt@trade","data":{"t":3000000000000001,"p":"64000.10","m":true}}`,
		`pong`, `ping {"a":1}`,
	}, jsonCases...)
	quoted := regexp.MustCompile(`:(\d{15,}),`)
	want := make([]any, len(frames))
	for i, frame := range frames {
		want[i] = frame
		trimmed := strings.TrimSpace(frame)
		if (strings.HasPrefix(trimmed, "{") && strings.HasSuffix(trimmed, "}")) || (strings.HasPrefix(trimmed, "[") && strings.HasSuffix(trimmed, "]")) {
			text := quoted.ReplaceAllString(frame, `:"$1",`)
			want[i] = text
			if parsed := referenceParseJson(text); parsed != nil {
				want[i] = parsed
			}
		}
	}
	var clients sync.WaitGroup
	for c := 0; c < 4; c++ {
		clients.Add(1)
		go func() {
			defer clients.Done()
			client := NewClient("", nil, nil, nil, nil)
			var got any
			client.OnMessageCallback = func(_ any, message any) { got = message }
			for i, frame := range frames {
				client.OnMessage(frame)
				if !sameJson(got, want[i]) {
					t.Errorf("text frame %q: got %#v, want %#v", frame, got, want[i])
				}
				if IsJSON([]byte(frame)) {
					client.OnMessage([]byte(frame))
					if !sameJson(got, want[i]) {
						t.Errorf("binary frame %q: got %#v, want %#v", frame, got, want[i])
					}
				}
			}
		}()
	}
	clients.Wait()
}

func FuzzParseJson(f *testing.F) {
	for _, input := range jsonCases {
		f.Add(input)
	}
	f.Fuzz(assertSameParse)
}

func benchmarkDocuments() map[string]string {
	var book strings.Builder
	book.WriteString(`{"timestamp":1700000000000,"bids":[`)
	for i := 0; i < 2000; i++ {
		if i == 1000 {
			book.WriteString(`],"asks":[`)
		} else if i > 0 {
			book.WriteByte(',')
		}
		book.WriteString(`["` + strconv.Itoa(60000+i) + `.10","0.` + strconv.Itoa(1000+i) + `"]`)
	}
	book.WriteString(`]}`)
	trades := make([]string, 1000)
	for i := range trades {
		trades[i] = `{"a":` + strconv.Itoa(3000000000+i) + `,"p":"64000.10","q":"0.0150","f":1,"l":2,"T":1700000000000,"m":true,"M":true}`
	}
	return map[string]string{
		"book":    book.String(),
		"numbers": "[" + strings.TrimSuffix(strings.Repeat("[1000000.5,501],", 2000), ",") + "]",
		"trades":  "[" + strings.Join(trades, ",") + "]",
		"wsframe": `{"e":"trade","E":1700000000000,"s":"BTCUSDT","t":12345,"p":"64000.10","q":"0.015","T":1700000000000,"m":true,"M":true}`,
	}
}

func BenchmarkParseJson(b *testing.B) {
	for _, impl := range []struct {
		name string
		run  func(string) any
	}{
		{"before", referenceParseJson},
		{"after", func(s string) any { return (*BaseExchange)(nil).ParseJson(s) }},
	} {
		for name, text := range benchmarkDocuments() {
			b.Run(name+"/"+impl.name, func(b *testing.B) {
				b.SetBytes(int64(len(text)))
				b.ReportAllocs()
				for i := 0; i < b.N; i++ {
					impl.run(text)
				}
			})
		}
	}
}
