package ccxt

import (
	"encoding/json"
	"strconv"
	"strings"
	"unicode/utf8"
)

// maxFastJsonDepth keeps the recursion shallow; encoding/json handles (and limits) deeper documents.
const maxFastJsonDepth = 512

// decodeJson decodes the first JSON value of the input the way ParseJson always has: numbers become int64,
// a float64 that prints back to the same text, or else the original text. The single-pass decoder covers
// well-formed documents; anything it does not recognise goes to encoding/json, which stays the authority on
// malformed input, invalid UTF-8, trailing data and nesting limits.
func decodeJson(input string) any {
	decoder := fastJsonDecoder{text: input}
	if value, ok := decoder.document(); ok {
		return value
	}
	return decodeJsonStandard(input)
}

func decodeJsonStandard(input string) any {
	result := any(nil)
	decoder := json.NewDecoder(strings.NewReader(input))
	decoder.UseNumber()
	if err := decoder.Decode(&result); err != nil {
		return nil
	}
	return normalizeNumbers(result)
}

// normalizeJsonNumber reads the text of one JSON number
func normalizeJsonNumber(text string) any {
	if i, err := strconv.ParseInt(text, 10, 64); err == nil {
		return i
	}
	if f, err := strconv.ParseFloat(text, 64); err == nil {
		var buffer [32]byte
		if string(strconv.AppendFloat(buffer[:0], f, 'g', -1, 64)) == text {
			return f
		}
	}
	// a copy, so that the value does not keep the whole document alive
	return strings.Clone(text)
}

// fastJsonDecoder reads a document in one pass. Every method answers false as soon as the input is not plain,
// valid JSON; the caller then discards the partial result.
type fastJsonDecoder struct {
	text string
	pos  int
	// the keys seen so far: rows of the same shape share one copy of each key
	keys map[string]string
}

func (d *fastJsonDecoder) document() (any, bool) {
	d.skipSpace()
	if d.pos >= len(d.text) || (d.text[d.pos] != '{' && d.text[d.pos] != '[') {
		return nil, false
	}
	value, ok := d.value(0)
	if !ok {
		return nil, false
	}
	d.skipSpace()
	return value, d.pos == len(d.text)
}

func (d *fastJsonDecoder) skipSpace() {
	for d.pos < len(d.text) {
		switch d.text[d.pos] {
		case ' ', '\n', '\r', '\t':
			d.pos++
		default:
			return
		}
	}
}

// next skips spaces and consumes one byte, 0 at the end of the input
func (d *fastJsonDecoder) next() byte {
	d.skipSpace()
	if d.pos >= len(d.text) {
		return 0
	}
	c := d.text[d.pos]
	d.pos++
	return c
}

func (d *fastJsonDecoder) literal(word string) bool {
	if !strings.HasPrefix(d.text[d.pos:], word) {
		return false
	}
	d.pos += len(word)
	return true
}

func (d *fastJsonDecoder) value(depth int) (any, bool) {
	d.skipSpace()
	if d.pos >= len(d.text) || depth > maxFastJsonDepth {
		return nil, false
	}
	switch c := d.text[d.pos]; c {
	case '{':
		d.pos++
		return d.object(depth)
	case '[':
		d.pos++
		return d.array(depth)
	case '"':
		raw, plain, ok := d.stringToken()
		if !ok {
			return nil, false
		}
		if plain {
			return strings.Clone(raw), true
		}
		return unquoteJson(raw)
	case 't':
		return true, d.literal("true")
	case 'f':
		return false, d.literal("false")
	case 'n':
		return nil, d.literal("null")
	default:
		if c == '-' || (c >= '0' && c <= '9') {
			return d.number()
		}
		return nil, false
	}
}

func (d *fastJsonDecoder) object(depth int) (any, bool) {
	result := make(map[string]any)
	c := d.next()
	if c == '}' {
		return result, true
	}
	for {
		if c != '"' {
			return nil, false
		}
		d.pos-- // back on the opening quote
		key, ok := d.key()
		if !ok || d.next() != ':' {
			return nil, false
		}
		value, ok := d.value(depth + 1)
		if !ok {
			return nil, false
		}
		result[key] = value
		switch d.next() {
		case '}':
			return result, true
		case ',':
			c = d.next()
		default:
			return nil, false
		}
	}
}

func (d *fastJsonDecoder) array(depth int) (any, bool) {
	d.skipSpace()
	if d.pos < len(d.text) && d.text[d.pos] == ']' {
		d.pos++
		return []any{}, true
	}
	result := make([]any, 0, 2)
	for {
		value, ok := d.value(depth + 1)
		if !ok {
			return nil, false
		}
		result = append(result, value)
		switch d.next() {
		case ']':
			return result, true
		case ',':
		default:
			return nil, false
		}
	}
}

// maxFastJsonKeys bounds the shared keys, for documents keyed by id
const maxFastJsonKeys = 256

func (d *fastJsonDecoder) key() (string, bool) {
	raw, plain, ok := d.stringToken()
	if !ok {
		return "", false
	}
	if !plain {
		value, ok := unquoteJson(raw)
		key, isString := value.(string)
		return key, ok && isString
	}
	if key, seen := d.keys[raw]; seen {
		return key, true
	}
	key := strings.Clone(raw)
	if d.keys == nil {
		d.keys = make(map[string]string)
	}
	if len(d.keys) < maxFastJsonKeys {
		d.keys[key] = key
	}
	return key, true
}

// stringToken consumes a string. A plain one is returned without its quotes; one with escapes is returned
// with them, for unquoteJson. Control characters and invalid UTF-8 are refused.
func (d *fastJsonDecoder) stringToken() (raw string, plain bool, ok bool) {
	start := d.pos
	d.pos++
	plain = true
	ascii := true
	for d.pos < len(d.text) {
		c := d.text[d.pos]
		switch {
		case c == '"':
			d.pos++
			if !ascii && !utf8.ValidString(d.text[start:d.pos]) {
				return "", false, false
			}
			if plain {
				return d.text[start+1 : d.pos-1], true, true
			}
			return d.text[start:d.pos], false, true
		case c == '\\':
			plain = false
			d.pos += 2
		case c < ' ':
			return "", false, false
		default:
			if c >= utf8.RuneSelf {
				ascii = false
			}
			d.pos++
		}
	}
	return "", false, false
}

func unquoteJson(quoted string) (any, bool) {
	var value string
	if err := json.Unmarshal([]byte(quoted), &value); err != nil {
		return nil, false
	}
	return value, true
}

func (d *fastJsonDecoder) digits() bool {
	start := d.pos
	for d.pos < len(d.text) && d.text[d.pos] >= '0' && d.text[d.pos] <= '9' {
		d.pos++
	}
	return d.pos > start
}

func (d *fastJsonDecoder) at(c byte) bool {
	return d.pos < len(d.text) && d.text[d.pos] == c
}

// number consumes a number of the JSON grammar: no leading zeros, plus signs or bare points
func (d *fastJsonDecoder) number() (any, bool) {
	start := d.pos
	if d.at('-') {
		d.pos++
	}
	if d.at('0') {
		d.pos++
	} else if !d.digits() {
		return nil, false
	}
	if d.at('.') {
		d.pos++
		if !d.digits() {
			return nil, false
		}
	}
	if d.at('e') || d.at('E') {
		d.pos++
		if d.at('+') || d.at('-') {
			d.pos++
		}
		if !d.digits() {
			return nil, false
		}
	}
	return normalizeJsonNumber(d.text[start:d.pos]), true
}
