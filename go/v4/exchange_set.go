package ccxt

func (this *BaseExchange) SetEnableRateLimit(rateLimit bool) {
	this.EnableRateLimit = rateLimit
}

func (this *BaseExchange) GetSymbols() []string {
	return this.Symbols
}

func (this *BaseExchange) GetAlias() bool {
	return this.Alias
}

func (this *BaseExchange) GetTimeframes() map[string]any {
	return this.Timeframes
}

func (this *BaseExchange) GetFeatures() map[string]any {
	return this.Features
}

func (this *BaseExchange) GetRequiredCredentials() map[string]any {
	return this.RequiredCredentials
}

func (this *BaseExchange) GetLast_request_url() string {
	if u, ok := derefScalar(this.readRequestBook().requestUrl).(string); ok {
		return u
	}
	return ""
}

func (this *BaseExchange) GetLast_request_body() *string {
	if b, ok := derefScalar(this.readRequestBook().requestBody).(string); ok {
		return &b
	}
	return nil
}

func (this *BaseExchange) SetProxyUrl(proxyUrl any) {
	proxyUrl = derefScalar(proxyUrl) // generated callers may pass typed pointers; a typed nil is an absent value
	if proxyUrl == nil {
		return
	}
	this.ProxyUrl = proxyUrl.(string)
}

func (this *BaseExchange) SetSocksProxy(proxyUrl any) {
	proxyUrl = derefScalar(proxyUrl) // generated callers may pass typed pointers; a typed nil is an absent value
	if proxyUrl == nil {
		return
	}
	this.SocksProxy = proxyUrl.(string)
}

func (this *BaseExchange) GetLast_request_headers() map[string]any {
	headers, _ := this.readRequestBook().requestHeaders.(map[string]any)
	return headers
}

func (this *BaseExchange) GetLast_response_headers() map[string]any {
	headers, _ := this.readRequestBook().responseHeaders.(map[string]any)
	return headers
}

func (this *BaseExchange) GetLastResponseHeaders() map[string]any {
	headers, _ := this.readRequestBook().responseHeaders.(map[string]any)
	return headers
}

func (this *BaseExchange) SetFetchHistoryCacheSize(size int) {
	this.FetchHistoryCacheSize = size
}

func (this *BaseExchange) GetId() string {
	return this.Id
}

func (this *BaseExchange) GetHas() map[string]any {
	return this.Has
}

func (this *BaseExchange) GetOptions() map[string]any {
	return this.Options
}

func (this *BaseExchange) GetHostname() string {
	return this.Hostname
}

func (this *BaseExchange) GetUrls() any {
	return this.Urls
}

func (this *BaseExchange) GetApi() map[string]any {
	return this.Api
}

func (this *BaseExchange) GetCurrencies() map[string]any {
	return this.Currencies
}

func (this *BaseExchange) GetMarkets() map[string]any {
	return this.Markets
}

func (this *BaseExchange) GetNetworkAliases() map[string]any {
	return this.NetworkAliases
}

func (this *BaseExchange) SetPrivateKey(privateKey string) {
	this.PrivateKey = privateKey
}

func (this *BaseExchange) SetAccountId(accountId string) {
	this.AccountId = accountId
}

func (this *BaseExchange) SetWalletAddress(publicKey string) {
	this.WalletAddress = publicKey
}

func (this *BaseExchange) SetCurrencies(currencies any) {
	currencies = derefScalar(currencies) // generated callers may pass typed pointers; a typed nil is an absent value
	if currencies == nil {
		return
	}
	this.Currencies = this.Extend(currencies)
	this.RefreshCurrenciesViews()
}

func (this *BaseExchange) SetPassword(password string) {
	this.Password = password
}

func (this *BaseExchange) SetHttpProxy(httpProxy any) {
	httpProxy = derefScalar(httpProxy) // generated callers may pass typed pointers; a typed nil is an absent value
	this.HttpProxy = httpProxy
}

func (this *BaseExchange) SetHttpsProxy(httpProxy any) {
	httpProxy = derefScalar(httpProxy) // generated callers may pass typed pointers; a typed nil is an absent value
	this.HttpsProxy = httpProxy
}

func (this *BaseExchange) SetUid(uid string) {
	this.Uid = uid
}

func (this *BaseExchange) SetTimeout(timeout int64) {
	this.Timeout = timeout
}

func (this *BaseExchange) SetSecret(secret string) {
	this.Secret = secret
}

func (this *BaseExchange) SetToken(token string) {
	this.Token = token
}

func (this *BaseExchange) SetApiKey(apiKey string) {
	this.ApiKey = apiKey
}

func (this *BaseExchange) SetAccounts(accounts any) {
	this.Accounts, _ = derefScalar(accounts).([]any) // a non-list (or absent) value leaves no accounts
}

func (this *BaseExchange) SetOptions(options any) {
	options = derefScalar(options) // generated callers may pass typed pointers; a typed nil is an absent value
	this.Options = options.(map[string]any)
}

func (this *BaseExchange) SetWssProxy(wssProxy any) {
	wssProxy = derefScalar(wssProxy) // generated callers may pass typed pointers; a typed nil is an absent value
	if wssProxy == nil {
		return
	}
	this.WssProxy = wssProxy.(string)
}

func (this *BaseExchange) SetWsProxy(wsProxy any) {
	wsProxy = derefScalar(wsProxy) // generated callers may pass typed pointers; a typed nil is an absent value
	if wsProxy == nil {
		return
	}
	this.WsProxy = wsProxy.(string)
}

func (this *BaseExchange) SetFetchResponse(fetchResponse any) {
	fetchResponse = derefScalar(fetchResponse) // generated callers may pass typed pointers; a typed nil is an absent value
	this.FetchResponse = fetchResponse
	this.FetchResponseByUrl = nil // a plain body (or the nil reset) drops any url-keyed mock
}

// SetFetchResponseByUrl serves a body per url fragment for methods that call several
// endpoints; one shared body cannot cover two endpoints of different declared shapes.
func (this *BaseExchange) SetFetchResponseByUrl(responsesByUrl any) {
	this.FetchResponseByUrl = responsesByUrl
}

func (this *BaseExchange) SetVerbose(verbose bool) {
	this.Verbose = verbose
}

// GetCache returns the published reflection method table for this exchange object.
func (this *BaseExchange) GetCache() map[string]any {
	return this.methodsFor(this.Itf)
}

func (this *BaseExchange) GetItf() any {
	return this.Itf
}

func (this *BaseExchange) GetReturnResponseHeaders() bool {
	return this.ReturnResponseHeaders
}

func (this *BaseExchange) SetReturnResponseHeaders(val bool) {
	this.ReturnResponseHeaders = val
}
