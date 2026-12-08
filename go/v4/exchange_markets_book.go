package ccxt

// The market and currency tables (Markets, Markets_by_id, Currencies, Currencies_by_id) are plain
// map fields of BaseExchange. A published map is never written in place: a writer builds a whole
// new map and assigns the field, so a reader that already holds the old map sees it unchanged.
// marketsMu guards the field publication itself; Get* loads the current immutable table under the
// read lock, Set*Value swaps a whole table under the write lock.

func (this *BaseExchange) GetMarketsTable() map[string]any {
	this.marketsMu.RLock()
	table := this.Markets
	this.marketsMu.RUnlock()
	return table
}

func (this *BaseExchange) SetMarketsValue(table map[string]any) {
	this.marketsMu.Lock()
	this.Markets = table
	this.marketsMu.Unlock()
}

func (this *BaseExchange) GetMarketsByIdTable() map[string]any {
	this.marketsMu.RLock()
	table := this.Markets_by_id
	this.marketsMu.RUnlock()
	return table
}

func (this *BaseExchange) SetMarketsByIdValue(table map[string]any) {
	this.marketsMu.Lock()
	this.Markets_by_id = table
	this.marketsMu.Unlock()
}

func (this *BaseExchange) GetCurrenciesTable() map[string]any {
	this.marketsMu.RLock()
	table := this.Currencies
	this.marketsMu.RUnlock()
	return table
}

func (this *BaseExchange) SetCurrenciesValue(table map[string]any) {
	this.marketsMu.Lock()
	this.Currencies = table
	this.CurrenciesMap = currencyTableView(table)
	this.marketsMu.Unlock()
}

func (this *BaseExchange) GetCurrenciesByIdTable() map[string]any {
	this.marketsMu.RLock()
	table := this.Currencies_by_id
	this.marketsMu.RUnlock()
	return table
}

func (this *BaseExchange) SetCurrenciesByIdValue(table map[string]any) {
	this.marketsMu.Lock()
	this.Currencies_by_id = table
	this.CurrenciesByIdMap = currencyTableView(table)
	this.marketsMu.Unlock()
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
	this.marketsMu.Lock()
	this.Markets = tableWithEntry(this.Markets, key, value)
	this.marketsMu.Unlock()
}

func (this *BaseExchange) AddMarketsByIdEntry(key any, value any) {
	this.marketsMu.Lock()
	this.Markets_by_id = tableWithEntry(this.Markets_by_id, key, value)
	this.marketsMu.Unlock()
}

func (this *BaseExchange) AddCurrenciesEntry(key any, value any) {
	this.marketsMu.Lock()
	this.Currencies = tableWithEntry(this.Currencies, key, value)
	this.CurrenciesMap = currencyTableView(this.Currencies)
	this.marketsMu.Unlock()
}

func (this *BaseExchange) AddCurrenciesByIdEntry(key any, value any) {
	this.marketsMu.Lock()
	this.Currencies_by_id = tableWithEntry(this.Currencies_by_id, key, value)
	this.CurrenciesByIdMap = currencyTableView(this.Currencies_by_id)
	this.marketsMu.Unlock()
}
