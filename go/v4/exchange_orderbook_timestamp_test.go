package ccxt

import "testing"

func TestOrderBookFieldSetters(t *testing.T) {
	var ob OrderBookInterface = NewWsOrderBook(snapshotFixture(), nil)
	ts, nonce, datetime, symbol := int64(1786541223727), int64(7), "2026-01-01T00:00:00.000Z", "BTC/USDT"
	ob.SetTimestamp(&ts)
	ob.SetDatetime(&datetime)
	ob.SetNonce(&nonce)
	ob.SetSymbol(&symbol)
	if ob.GetValue("timestamp", nil) != ts || ob.GetValue("datetime", nil) != datetime || ob.GetNonce() != nonce || ob.GetValue("symbol", nil) != symbol {
		t.Fatalf("setters mismatch: ts=%v dt=%v nonce=%v sym=%v", ob.GetValue("timestamp", nil), ob.GetValue("datetime", nil), ob.GetNonce(), ob.GetValue("symbol", nil))
	}
	ob.SetTimestamp((*int64)(nil))
	ob.SetDatetime((*string)(nil))
	ob.SetNonce((*int64)(nil))
	ob.SetSymbol((*string)(nil))
	if ob.GetValue("timestamp", nil) != ts || ob.GetNonce() != nonce {
		t.Fatalf("typed-nil setters must be no-ops: ts=%v nonce=%v", ob.GetValue("timestamp", nil), ob.GetNonce())
	}
}
