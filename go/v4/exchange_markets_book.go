package ccxt

import "sync"

// Markets book: the market and currency tables (Markets, Markets_by_id, Currencies,
// Currencies_by_id), the typed currency views derived from them and the sorted lists (Symbols,
// Ids, Codes) are read by every unified method and replaced when the markets are (re)loaded,
// from as many goroutines as the user starts on one exchange instance.
//
// They stay plain fields, but a published table is never written in place:
//
//   - the Get* methods answer the current table. It is a snapshot: a later reload does not
//     show in it, and it must not be written
//   - the Set*Table / Set*List methods publish a whole new table
//   - the Add*Entry methods copy the table, add one entry and publish the copy
//
// marketsBookMu.mu guards the fields themselves, so that publishing and reading are
// synchronized. The transpiler emits these calls for every access of the fields
// (build/goTranspiler.ts, GO_BOOK_FIELDS), so no generated code touches them.
//
// The tables are published one by one: for a moment during a reload a reader may see the new
// Markets next to the previous Markets_by_id. Each of them is complete and consistent in itself.

// marketsBookMu is embedded in BaseExchange.
type marketsBookMu struct{ mu sync.RWMutex }

func (this *BaseExchange) GetMarkets() map[string]any {
	this.marketsBook.mu.RLock()
	defer this.marketsBook.mu.RUnlock()
	return this.Markets
}

func (this *BaseExchange) GetMarketsById() map[string]any {
	this.marketsBook.mu.RLock()
	defer this.marketsBook.mu.RUnlock()
	return this.Markets_by_id
}

func (this *BaseExchange) GetCurrencies() map[string]any {
	this.marketsBook.mu.RLock()
	defer this.marketsBook.mu.RUnlock()
	return this.Currencies
}

func (this *BaseExchange) GetCurrenciesById() map[string]any {
	this.marketsBook.mu.RLock()
	defer this.marketsBook.mu.RUnlock()
	return this.Currencies_by_id
}

func (this *BaseExchange) GetCurrenciesMap() map[string]map[string]any {
	this.marketsBook.mu.RLock()
	defer this.marketsBook.mu.RUnlock()
	return this.CurrenciesMap
}

func (this *BaseExchange) GetCurrenciesByIdMap() map[string]map[string]any {
	this.marketsBook.mu.RLock()
	defer this.marketsBook.mu.RUnlock()
	return this.CurrenciesByIdMap
}

func (this *BaseExchange) GetSymbols() []string {
	this.marketsBook.mu.RLock()
	defer this.marketsBook.mu.RUnlock()
	return this.Symbols
}

func (this *BaseExchange) GetIds() []string {
	this.marketsBook.mu.RLock()
	defer this.marketsBook.mu.RUnlock()
	return this.Ids
}

func (this *BaseExchange) GetCodes() []string {
	this.marketsBook.mu.RLock()
	defer this.marketsBook.mu.RUnlock()
	return this.Codes
}

func (this *BaseExchange) SetMarketsTable(markets map[string]any) {
	this.marketsBook.mu.Lock()
	this.Markets = markets
	this.marketsBook.mu.Unlock()
}

func (this *BaseExchange) SetMarketsByIdTable(marketsById map[string]any) {
	this.marketsBook.mu.Lock()
	this.Markets_by_id = marketsById
	this.marketsBook.mu.Unlock()
}

// SetCurrenciesTable publishes the currencies together with their typed view.
func (this *BaseExchange) SetCurrenciesTable(currencies map[string]any) {
	view := currencyTableView(currencies)
	this.marketsBook.mu.Lock()
	this.Currencies = currencies
	this.CurrenciesMap = view
	this.marketsBook.mu.Unlock()
}

// SetCurrenciesByIdTable publishes the currencies by id together with their typed view.
func (this *BaseExchange) SetCurrenciesByIdTable(currenciesById map[string]any) {
	view := currencyTableView(currenciesById)
	this.marketsBook.mu.Lock()
	this.Currencies_by_id = currenciesById
	this.CurrenciesByIdMap = view
	this.marketsBook.mu.Unlock()
}

func (this *BaseExchange) SetSymbolsList(symbols []string) {
	this.marketsBook.mu.Lock()
	this.Symbols = symbols
	this.marketsBook.mu.Unlock()
}

func (this *BaseExchange) SetIdsList(ids []string) {
	this.marketsBook.mu.Lock()
	this.Ids = ids
	this.marketsBook.mu.Unlock()
}

func (this *BaseExchange) SetCodesList(codes []string) {
	this.marketsBook.mu.Lock()
	this.Codes = codes
	this.marketsBook.mu.Unlock()
}

// RefreshCurrenciesViews re-derives the typed currency views from the current tables. The
// Set*Table and Add*Entry methods already publish the views with the tables: this stays for the
// callers that assign the exported fields directly.
func (this *BaseExchange) RefreshCurrenciesViews() {
	this.marketsBook.mu.Lock()
	defer this.marketsBook.mu.Unlock()
	this.CurrenciesMap = currencyTableView(this.Currencies)
	this.CurrenciesByIdMap = currencyTableView(this.Currencies_by_id)
}

func tableWithEntry(source map[string]any, key any, value any) map[string]any {
	text, ok := derefScalar(key).(string)
	if !ok {
		return source // AddElementToObject writes string keys only
	}
	copied := make(map[string]any, len(source)+1)
	for k, v := range source {
		copied[k] = v
	}
	copied[text] = derefScalar(value)
	return copied
}

func (this *BaseExchange) AddMarketsEntry(key any, value any) {
	this.marketsBook.mu.Lock()
	defer this.marketsBook.mu.Unlock()
	this.Markets = tableWithEntry(this.Markets, key, value)
}

func (this *BaseExchange) AddMarketsByIdEntry(key any, value any) {
	this.marketsBook.mu.Lock()
	defer this.marketsBook.mu.Unlock()
	this.Markets_by_id = tableWithEntry(this.Markets_by_id, key, value)
}

func (this *BaseExchange) AddCurrenciesEntry(key any, value any) {
	this.marketsBook.mu.Lock()
	defer this.marketsBook.mu.Unlock()
	this.Currencies = tableWithEntry(this.Currencies, key, value)
	this.CurrenciesMap = currencyTableView(this.Currencies)
}

func (this *BaseExchange) AddCurrenciesByIdEntry(key any, value any) {
	this.marketsBook.mu.Lock()
	defer this.marketsBook.mu.Unlock()
	this.Currencies_by_id = tableWithEntry(this.Currencies_by_id, key, value)
	this.CurrenciesByIdMap = currencyTableView(this.Currencies_by_id)
}
