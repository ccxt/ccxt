package ccxt

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"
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
