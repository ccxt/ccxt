package ccxt

import "fmt"

// ---------------------------------------------------------------------------
// Option ownership
//
// Options is a process-wide dictionary that runtime paths read (request signing,
// option lookups, ws client construction) and write (negotiation caches, request
// ids, order-book limits, account-mode probes). Go maps are not safe for
// concurrent read/write: even reading a key other than the one being written is
// a data race on the map header.
//
// The accessors below own that map. A published Options map is immutable: every
// write copies the top-level map (and any nested dictionary it changes) and
// swaps the pointer under optionsMu. Readers take RLock just long enough to load
// the pointer or one value, so GetOptionsSnapshot is a cheap, stable view rather
// than a per-call copy. Callers must not mutate a snapshot in place; use SetOption
// / SetOptionDictEntry to publish a new dictionary.
//
// These methods are hand-written twins of the TS base methods:
// getOption/setOption/deleteOption/getOptionDict/getOptionsSnapshot. The Go
// transpiler drops the generated copies (see build/goTranspiler.ts) and rewrites
// every generated `this.Options` access to these accessors, so generated code
// and hand-written code share the same ownership layer.
// ---------------------------------------------------------------------------

// optionKey normalises the key forms that reach the generated option map. The Go
// printer emits `this.Options[*typeVar]` for an optional TS string, so pointers
// are dereferenced here before the map lookup.
func optionKey(key any) string {
	key = derefScalar(key)
	if key == nil {
		return ""
	}
	if s, ok := key.(string); ok {
		return s
	}
	return fmt.Sprintf("%v", key)
}

// cloneStringAnyMap returns a new map with the same top-level entries. The values
// are shared by design: nested maps/dictionaries are themselves published
// copy-on-write and never mutated after they become reachable from Options.
func cloneStringAnyMap(source map[string]any) map[string]any {
	if source == nil {
		return nil
	}
	copied := make(map[string]any, len(source))
	for k, v := range source {
		copied[k] = v
	}
	return copied
}

// cloneOptions returns a mutable copy of the current published options map. The
// caller must hold optionsMu.
func (this *BaseExchange) cloneOptions() map[string]any {
	copied := make(map[string]any, len(this.Options)+1)
	for k, v := range this.Options {
		copied[k] = v
	}
	return copied
}

// GetOption returns the option value for key. When the key is absent (or holds a
// typed nil) the optional default is returned instead. The map is not mutated by
// readers, so the value may be a nested dictionary; callers must treat it as
// read-only and use the SetOption* helpers to publish changes.
func (this *BaseExchange) GetOption(key any, defaultValue ...any) any {
	k := optionKey(key)
	var value any
	this.optionsMu.RLock()
	if this.Options != nil {
		value = this.Options[k]
	}
	this.optionsMu.RUnlock()
	value = derefScalar(value)
	if value != nil {
		return value
	}
	if len(defaultValue) > 0 {
		return derefScalar(defaultValue[0])
	}
	return nil
}

// GetOptionEntry is the comma-ok form used by generated `if value, ok :=
// this.Options[key]; ok` code.
func (this *BaseExchange) GetOptionEntry(key any) (any, bool) {
	k := optionKey(key)
	this.optionsMu.RLock()
	value, ok := this.Options[k]
	this.optionsMu.RUnlock()
	return derefScalar(value), ok
}

// SetOption stores one option. A published map is never mutated: the top-level
// dictionary is copied and the field is swapped while optionsMu is held.
func (this *BaseExchange) SetOption(key any, value any) {
	k := optionKey(key)
	value = derefScalar(value)
	this.optionsMu.Lock()
	next := this.cloneOptions()
	next[k] = value
	this.Options = next
	this.optionsMu.Unlock()
}

// DeleteOption removes one option under the write lock.
func (this *BaseExchange) DeleteOption(key any) {
	k := optionKey(key)
	this.optionsMu.Lock()
	if _, exists := this.Options[k]; exists {
		next := this.cloneOptions()
		delete(next, k)
		this.Options = next
	}
	this.optionsMu.Unlock()
}

// GetOptionDict returns a mutable shallow copy of a dictionary-valued option. The
// copy is the caller's to mutate; hand it back with SetOption so readers never
// observe an in-place edit of a published dictionary. An absent option with a nil
// default returns nil, matching SafeMapTyped/SafeDictMap.
func (this *BaseExchange) GetOptionDict(key any, defaultValue map[string]any) map[string]any {
	value := this.GetOption(key)
	source, ok := value.(map[string]any)
	if !ok {
		source = defaultValue
	}
	if source == nil {
		return nil
	}
	return cloneStringAnyMap(source)
}

// GetOptionDictOk is the comma-ok form of GetOptionDict, used by generated
// `value, ok := this.Options[key].(map[string]any)` reads. The returned map is a
// copy owned by the caller.
func (this *BaseExchange) GetOptionDictOk(key any) (map[string]any, bool) {
	value, ok := this.GetOptionEntry(key)
	if !ok {
		return nil, false
	}
	source, isMap := value.(map[string]any)
	if !isMap {
		return nil, false
	}
	return cloneStringAnyMap(source), true
}

// GetOptionDictAny is GetOptionDict for callers that keep the option as `any`,
// preserving non-dictionary values while still copying dictionary values.
func (this *BaseExchange) GetOptionDictAny(key any, defaultValue any) any {
	value := this.GetOption(key, defaultValue)
	if source, ok := value.(map[string]any); ok {
		return cloneStringAnyMap(source)
	}
	return value
}

// GetOptionDictEntry reads one value from a nested option dictionary without
// exposing the published map itself.
func (this *BaseExchange) GetOptionDictEntry(key any, subKey any) any {
	k := optionKey(key)
	sk := optionKey(subKey)
	this.optionsMu.RLock()
	source, _ := this.Options[k].(map[string]any)
	value := derefScalar(source[sk])
	this.optionsMu.RUnlock()
	return value
}

// SetOptionDictEntry publishes one nested dictionary entry. Both the top-level
// map and the nested dictionary are copied, so a reader holding a snapshot sees a
// coherent old value.
func (this *BaseExchange) SetOptionDictEntry(key any, subKey any, value any) {
	k := optionKey(key)
	sk := optionKey(subKey)
	value = derefScalar(value)
	this.optionsMu.Lock()
	current := this.cloneOptions()
	nested, _ := current[k].(map[string]any)
	nested = cloneStringAnyMap(nested)
	if nested == nil {
		nested = map[string]any{}
	}
	nested[sk] = value
	current[k] = nested
	this.Options = current
	this.optionsMu.Unlock()
}

// DeleteOptionDictEntry removes one nested dictionary entry copy-on-write.
func (this *BaseExchange) DeleteOptionDictEntry(key any, subKey any) {
	k := optionKey(key)
	sk := optionKey(subKey)
	this.optionsMu.Lock()
	current := this.cloneOptions()
	nested, _ := current[k].(map[string]any)
	if nested != nil {
		copied := cloneStringAnyMap(nested)
		delete(copied, sk)
		current[k] = copied
		this.Options = current
	}
	this.optionsMu.Unlock()
}

// SetOptionNestedEntry publishes a value at an arbitrary dictionary path. keys is
// the full path, including the final key, e.g. []string{"ws", "options", "headers"}.
func (this *BaseExchange) SetOptionNestedEntry(keys []any, value any) {
	if len(keys) == 0 {
		return
	}
	value = derefScalar(value)
	this.optionsMu.Lock()
	current := this.cloneOptions()
	level := current
	for i := 0; i < len(keys)-1; i++ {
		nested, _ := level[optionKey(keys[i])].(map[string]any)
		nested = cloneStringAnyMap(nested)
		if nested == nil {
			nested = map[string]any{}
		}
		level[optionKey(keys[i])] = nested
		level = nested
	}
	level[optionKey(keys[len(keys)-1])] = value
	this.Options = current
	this.optionsMu.Unlock()
}

// DeleteOptionNestedEntry removes a value at an arbitrary dictionary path.
func (this *BaseExchange) DeleteOptionNestedEntry(keys []any) {
	if len(keys) == 0 {
		return
	}
	this.optionsMu.Lock()
	current := this.cloneOptions()
	level := current
	for i := 0; i < len(keys)-1; i++ {
		nested, _ := level[optionKey(keys[i])].(map[string]any)
		nested = cloneStringAnyMap(nested)
		if nested == nil {
			this.optionsMu.Unlock()
			return
		}
		level[optionKey(keys[i])] = nested
		level = nested
	}
	delete(level, optionKey(keys[len(keys)-1]))
	this.Options = current
	this.optionsMu.Unlock()
}

// GetOptionNestedEntry reads one value at a dictionary path without publishing.
func (this *BaseExchange) GetOptionNestedEntry(keys []any) any {
	if len(keys) == 0 {
		return nil
	}
	this.optionsMu.RLock()
	level := this.Options
	for i := 0; i < len(keys)-1; i++ {
		nested, ok := level[optionKey(keys[i])].(map[string]any)
		if !ok {
			level = nil
			break
		}
		level = nested
	}
	var value any
	if level != nil {
		value = level[optionKey(keys[len(keys)-1])]
	}
	this.optionsMu.RUnlock()
	return derefScalar(value)
}

func exceptionMap(raw any) map[string]func(...any) error {
	src, ok := raw.(map[string]any)
	if !ok || src == nil {
		return nil
	}
	out := make(map[string]func(...any) error, len(src))
	for k, v := range src {
		if fn, ok := v.(func(...any) error); ok && fn != nil {
			out[k] = fn
		}
	}
	return out
}

func exceptionSectionsMap(exceptions map[string]any) map[string]map[string]map[string]func(...any) error {
	if len(exceptions) == 0 {
		return nil
	}
	sections := make(map[string]map[string]map[string]func(...any) error)
	for sectionKey, sectionVal := range exceptions {
		sectionMap, ok := sectionVal.(map[string]any)
		if !ok || sectionMap == nil {
			continue
		}
		sub := make(map[string]map[string]func(...any) error, len(sectionMap))
		for subKey, subVal := range sectionMap {
			if em := exceptionMap(subVal); em != nil {
				sub[subKey] = em
			}
		}
		if len(sub) > 0 {
			sections[sectionKey] = sub
		}
	}
	if len(sections) == 0 {
		return nil
	}
	return sections
}

// GetOptionsSnapshot returns the currently published option dictionary. Every
// writer publishes a fresh top-level map, so the returned map is a stable
// read-only view: readers may hold it across several lookups without copying or
// locking. Callers must not mutate it; use SetOption / SetOptions to publish.
func (this *BaseExchange) GetOptionsSnapshot() map[string]any {
	this.optionsMu.RLock()
	snapshot := this.Options
	this.optionsMu.RUnlock()
	return snapshot
}

// GetOptionsLen returns the number of published options.
func (this *BaseExchange) GetOptionsLen() int {
	this.optionsMu.RLock()
	size := len(this.Options)
	this.optionsMu.RUnlock()
	return size
}

func (this *BaseExchange) initializeProperties(extendedProperties map[string]any) {

	this.TransformedApi = map[string]any{}
	this.Version = SafeString(extendedProperties, "version", "").(string)
	this.cacheLoaded = false
	reqCred := SafeValue(extendedProperties, "requiredCredentials", map[string]interface{}{})
	this.RequiredCredentials = reqCred.(map[string]interface{})
	this.ApiKey = SafeString(extendedProperties, "apiKey", "").(string)
	this.Secret = SafeString(extendedProperties, "secret", "").(string)
	this.Password = SafeString(extendedProperties, "password", "").(string)
	this.Login = SafeString(extendedProperties, "login", "").(string)
	this.Twofa = SafeString(extendedProperties, "twofa", "").(string)
	this.PrivateKey = SafeString(extendedProperties, "privateKey", "").(string)
	this.WalletAddress = SafeString(extendedProperties, "walletAddress", "").(string)
	this.Token = SafeString(extendedProperties, "token", "").(string)
	this.Uid = SafeString(extendedProperties, "uid", "").(string)
	this.AccountId = SafeString(extendedProperties, "accountId", "").(string)

	this.UserAgents = SafeValue(extendedProperties, "userAgents", map[string]interface{}{
		"chrome":    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/62.0.3202.94 Safari/537.36",
		"chrome39":  "Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/39.0.2171.71 Safari/537.36",
		"chrome100": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.75 Safari/537.36",
	}).(map[string]interface{})
	this.UserAgent = SafeString(extendedProperties, "userAgent", "").(string)
	this.Timeout = SafeInteger(extendedProperties, "timeout", 10000).(int64)
	this.MAX_VALUE = SafeFloat(extendedProperties, "MAX_VALUE", 1.7976931348623157e+308).(float64) // math.MaxFloat64
	this.Id = SafeString(extendedProperties, "id", "Exchange").(string)
	this.Alias = SafeValue(extendedProperties, "alias", false).(bool)

	this.Api = SafeValue(extendedProperties, "api", map[string]any{}).(map[string]any)
	this.Hostname = SafeString(extendedProperties, "hostname", "").(string)
	this.Urls = SafeValue(extendedProperties, "urls", map[string]any{}).(map[string]any)

	defaultOptions := derefScalar(this.GetDefaultOptions()).(map[string]any)
	this.optionsMu.Lock()
	this.Options = cloneStringAnyMap(defaultOptions)
	extendedOptions := SafeValue(extendedProperties, "options", map[string]any{}).(map[string]any)
	for k, v := range extendedOptions {
		this.Options[k] = v
	}
	this.optionsMu.Unlock()

	this.Verbose = SafeValue(extendedProperties, "verbose", false).(bool)
	this.Timeframes = SafeValue(extendedProperties, "timeframes", map[string]any{}).(map[string]any)
	this.Features = SafeValue(extendedProperties, "features", map[string]any{}).(map[string]any)
	this.Fees = SafeValue(extendedProperties, "fees", map[string]any{}).(map[string]any)
	this.Has = SafeValue(extendedProperties, "has", map[string]any{}).(map[string]any)
	// this.httpExceptions = SafeValue(extendedProperties, "httpExceptions",map[string]any{}).(map[string]any)
	this.Exceptions = SafeValue(extendedProperties, "exceptions", map[string]any{}).(map[string]any)
	this.ExceptionsFlat = exceptionMap(this.Exceptions)
	this.ExceptionsExact = exceptionMap(this.Exceptions["exact"])
	this.ExceptionsBroad = exceptionMap(this.Exceptions["broad"])
	this.ExceptionsWs, _ = this.Exceptions["ws"].(map[string]any)
	this.ExceptionsWsExact = exceptionMap(this.ExceptionsWs["exact"])
	this.ExceptionsWsBroad = exceptionMap(this.ExceptionsWs["broad"])
	this.ExceptionsBySection = exceptionSectionsMap(this.Exceptions)
	propertiesMarkets := SafeValue(extendedProperties, "markets", nil)
	if propertiesMarkets != nil {
		this.SetMarketsValue(this.Extend(propertiesMarkets))
	}
	propCurrencies := SafeValue(extendedProperties, "currencies", map[string]any{}).(map[string]any)
	if len(propCurrencies) > 0 {
		this.SetCurrenciesValue(this.Extend(propCurrencies))
	}
	this.EnableRateLimit = SafeValue(extendedProperties, "enableRateLimit", true).(bool)
	this.ValidateServerSsl = SafeBool(extendedProperties, "validateServerSsl", true).(bool)
	this.RateLimit = SafeFloat(extendedProperties, "rateLimit", -1).(float64)
	this.RollingWindowSize = SafeFloat(extendedProperties, "rollingWindowSize", 0.0).(float64)
	this.RateLimiterAlgorithm = SafeString(extendedProperties, "rateLimiterAlgorithm", "leakyBucket").(string)
	// this.status = SafeValue(extendedProperties, "status",map[string]any{}).(map[string]any)
	this.PrecisionMode = int(SafeInteger(extendedProperties, "precisionMode", this.PrecisionMode).(int64))
	this.PaddingMode = int(SafeInteger(extendedProperties, "paddingMode", this.PaddingMode).(int64))
	this.CommonCurrencies = SafeValue(extendedProperties, "commonCurrencies", map[string]any{}).(map[string]any)
	subVal := SafeValue(extendedProperties, "substituteCommonCurrencyCodes", true)
	this.SubstituteCommonCurrencyCodes = subVal != nil && subVal.(bool)
	this.NetworkAliases = map[string]any{"ETH": "ERC20", "TRX": "TRC20", "BSC": "BEP20", "BSC20": "BEP20", "CRONOS": "CRC20", "ARB": "ARBITRUM", "ARBONE": "ARBITRUM", "ARBNOVA": "ARBITRUM_NOVA"}
	this.Name = SafeString(extendedProperties, "name", "").(string)
	this.HttpsProxy = SafeString(extendedProperties, "httpsProxy", nil)
	this.HttpProxy = SafeString(extendedProperties, "httpProxy", nil)
	this.NewUpdates = SafeValue(extendedProperties, "newUpdates", true).(bool)
	this.Accounts = SafeValue(extendedProperties, "accounts", []any{}).([]any)

	this.HttpExceptions = SafeValue(extendedProperties, "httpExceptions", map[string]any{}).(map[string]any)
	this.Headers = SafeValue(extendedProperties, "headers", map[string]any{}).(map[string]any)
	this.ReduceFees = SafeValue(extendedProperties, "reduceFees", true).(bool)

	this.ReturnResponseHeaders = SafeValue(extendedProperties, "returnResponseHeaders", false).(bool)
	this.FetchHistoryCacheSize = SafeValue(extendedProperties, "fetchHistoryCacheSize", 0).(int)
}

// MapToSafeMap copies the input into a plain dictionary: the safe dictionary type is
// a plain map now, so the input is no longer wrapped in a concurrent one.
func (this *BaseExchange) MapToSafeMap(input map[string]any) map[string]any {
	if input == nil {
		return nil
	}
	copied := make(map[string]any, len(input))
	for k, v := range input {
		copied[k] = v
	}
	return copied
}

// CheckRequiredCredentials reads each required credential from its typed string field on BaseExchange.
func (this *BaseExchange) CheckRequiredCredentials(raise bool) bool {
	for key, required := range this.RequiredCredentials {
		if required != true {
			continue
		}
		var value string
		switch key {
		case "apiKey":
			value = this.ApiKey
		case "secret":
			value = this.Secret
		case "password":
			value = this.Password
		case "uid":
			value = this.Uid
		case "accountId":
			value = this.AccountId
		case "token":
			value = this.Token
		case "login":
			value = this.Login
		case "privateKey":
			value = this.PrivateKey
		case "walletAddress":
			value = this.WalletAddress
		case "twofa":
			value = this.Twofa
		}
		if value == "" {
			if raise {
				panic(AuthenticationError(this.Id + " requires \"" + key + "\" credential"))
			}
			return false
		}
	}
	return true
}
