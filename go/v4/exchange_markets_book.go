package ccxt

// The market and currency tables (Markets, Markets_by_id, Currencies, Currencies_by_id) are
// SafeMaps, and the values derived from them (the typed currency views, the sorted Symbols /
// Ids / Codes lists) are SafeBoxes: see exchange_safe_map.go. They are read by every unified
// method and replaced when the markets are (re)loaded, from any number of goroutines.
//
// The tables are replaced one by one: for a moment during a reload a reader may see the new
// Markets next to the previous Markets_by_id.
//
// The methods below are the map-shaped view the interfaces expose, and the entry writers the
// transpiler emits for `this.markets[k] = v` and its twins.

// GetMarkets returns a copy of the markets as a plain map (nil when they are not loaded).
// It copies every market row reference: prefer exchange.Markets.Get (symbol) for one market.
func (this *BaseExchange) GetMarkets() map[string]any {
	return SafeMapToMap(this.Markets)
}

// GetCurrencies returns a copy of the currencies as a plain map.
func (this *BaseExchange) GetCurrencies() map[string]any {
	return SafeMapToMap(this.Currencies)
}

// GetSymbols returns the sorted symbols. The list is shared and must not be written.
func (this *BaseExchange) GetSymbols() []string {
	return this.Symbols.Get()
}

// RefreshCurrenciesViews re-derives the typed currency views after a write of Currencies or
// Currencies_by_id.
func (this *BaseExchange) RefreshCurrenciesViews() {
	this.CurrenciesMap.Set(currencyTableView(SafeMapToMap(this.Currencies)))
	this.CurrenciesByIdMap.Set(currencyTableView(SafeMapToMap(this.Currencies_by_id)))
}

func (this *BaseExchange) AddMarketsEntry(key any, value any) {
	this.Markets.Store(derefScalar(key), value)
}

func (this *BaseExchange) AddMarketsByIdEntry(key any, value any) {
	this.Markets_by_id.Store(derefScalar(key), value)
}

func (this *BaseExchange) AddCurrenciesEntry(key any, value any) {
	this.Currencies.Store(derefScalar(key), value)
	this.RefreshCurrenciesViews()
}

func (this *BaseExchange) AddCurrenciesByIdEntry(key any, value any) {
	this.Currencies_by_id.Store(derefScalar(key), value)
	this.RefreshCurrenciesViews()
}
