package ccxt

import (
	"reflect"
	"testing"
)

func TestADLEventReturns(t *testing.T) {
	row := map[string]any{
		"id":     "event-1",
		"type":   "execution",
		"symbol": "BTC/USDT:USDT",
		"info":   map[string]any{"exchangeId": "123"},
	}
	event := ADLEventFromMap(row)
	assertRowKeysSurvive(t, "event", row, ADLEventToMap(event))
	events := ADLEventsFromList([]any{row})
	if len(events) != 1 {
		t.Fatalf("got %d events, want 1", len(events))
	}
	rows := ADLEventsToList(events)
	if len(rows) != 1 || !reflect.DeepEqual(rows[0], ADLEventToMap(event)) {
		t.Fatalf("unexpected round-trip result: %#v", rows)
	}
	if got := ADLEventFromMap(nil); !reflect.DeepEqual(got, ADLEvent{}) {
		t.Fatalf("invalid row: got %#v", got)
	}
}
