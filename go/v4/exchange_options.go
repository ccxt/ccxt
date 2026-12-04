package ccxt

// ---------------------------------------------------------------------------
// Option ownership
//
// Options is a process-wide dictionary that runtime paths read (request signing,
// option lookups, ws client construction) and write (negotiation caches, request
// ids, order-book limits, account-mode probes). Go maps are not safe for
// concurrent read/write: even reading a key other than the one being written is
// a data race on the map header. The accessors below own that map: all reads take
// RLock, all writes take Lock, and dictionary reads hand out a shallow copy so a
// caller's copy-on-write cannot mutate what another goroutine is reading.
//
// These methods are hand-written twins of the TS base methods:
// getOption/setOption/deleteOption/getOptionDict/getOptionsSnapshot. The Go
// transpiler drops the generated copies (see build/goTranspiler.ts) so generated
// code and hand-written code share the same locking layer.
// ---------------------------------------------------------------------------

// GetOption returns the option value for key. When the key is absent (or holds a
// typed nil) the optional default is returned instead.
func (this *BaseExchange) GetOption(key string, defaultValue ...any) any {
	var value any
	this.optionsMu.RLock()
	if this.Options != nil {
		value = this.Options[key]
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

// SetOption stores one option under the write lock.
func (this *BaseExchange) SetOption(key string, value any) {
	value = derefScalar(value)
	this.optionsMu.Lock()
	if this.Options == nil {
		this.Options = map[string]any{}
	}
	this.Options[key] = value
	this.optionsMu.Unlock()
}

// DeleteOption removes one option under the write lock.
func (this *BaseExchange) DeleteOption(key string) {
	this.optionsMu.Lock()
	if this.Options != nil {
		delete(this.Options, key)
	}
	this.optionsMu.Unlock()
}

// GetOptionDict returns a shallow copy of a dictionary-valued option. The copy is
// the caller's to mutate; hand it back with SetOption so readers never observe an
// in-place edit of a published dictionary.
func (this *BaseExchange) GetOptionDict(key string, defaultValue map[string]any) map[string]any {
	var value any
	this.optionsMu.RLock()
	if this.Options != nil {
		value = this.Options[key]
	}
	this.optionsMu.RUnlock()
	value = derefScalar(value)
	source, ok := value.(map[string]any)
	if !ok {
		source = defaultValue
	}
	copied := make(map[string]any, len(source))
	for k, v := range source {
		copied[k] = v
	}
	return copied
}

// GetOptionsSnapshot returns a shallow copy of the whole option dictionary. Request
// paths that need several reads take one snapshot so the values belong to a single
// consistent point in time.
func (this *BaseExchange) GetOptionsSnapshot() map[string]any {
	this.optionsMu.RLock()
	copied := make(map[string]any, len(this.Options))
	for k, v := range this.Options {
		copied[k] = v
	}
	this.optionsMu.RUnlock()
	return copied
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

	this.optionsMu.Lock()
	this.Options = derefScalar(this.GetDefaultOptions()).(map[string]any)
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
		this.Markets = this.Extend(propertiesMarkets)
	}
	propCurrencies := SafeValue(extendedProperties, "currencies", map[string]any{}).(map[string]any)
	if len(propCurrencies) > 0 {
		this.Currencies = this.Extend(propCurrencies)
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
