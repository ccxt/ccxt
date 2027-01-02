package ccxt

import "testing"

func getEventPanics(ex *PredictionExchange, key string) bool {
	return recoverPanic(func() { ex.GetEvent(key) }) != nil
}

func TestPredictionCacheNilAndMissingKeyReads(t *testing.T) {
	ex := &PredictionExchange{}
	if !getEventPanics(ex, "e1") {
		t.Fatalf("nil caches: GetEvent must throw")
	}
	ex.Events, ex.Events_by_slug = map[string]any{"e1": map[string]any{"id": "e1"}}, map[string]any{}
	if !getEventPanics(ex, "missing") {
		t.Fatalf("missing key: GetEvent must throw")
	}
	if got := ex.GetEvent("e1"); got == nil || got["id"] != "e1" {
		t.Fatalf("present key: GetEvent = %v", got)
	}
	missingOutcome := "o1"
	if ex.HasOutcome(&missingOutcome) || ex.HasOutcome(nil) {
		t.Fatalf("nil outcome caches must answer false")
	}
}

func TestFeaturesLocalNilAndMissingKey(t *testing.T) {
	var features map[string]any
	if _, ok := features["spot"]; ok {
		t.Fatalf("nil features map must miss")
	}
	ex := &BaseExchange{}
	if ex.NetworkAliases != nil {
		t.Fatalf("zero NetworkAliases must be a nil map")
	}
	if got := ex.SafeString(ex.NetworkAliases, "ETH", "ETH"); got == nil || *got != "ETH" {
		t.Fatalf("missing alias must answer the default")
	}
}
