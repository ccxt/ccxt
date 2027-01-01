package ccxt

import "github.com/ccxt/ccxt/go/v4/base/exchanges"

// DydxExchange embeds Exchange and provides dYdX-specific transaction helpers.
type DydxExchange struct {
	Exchange
}

func (this *DydxExchange) LoadDydxProtosAsync() <-chan AsyncResult[bool] {
	ch := make(chan AsyncResult[bool])

	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)

		ch <- AsyncResult[bool]{Err: Exception(exchanges.DydxLoadProtosUnsupportedMessage)}
	}()
	return ch
}

func (this *DydxExchange) ToDydxLong(numStr any) any {
	return exchanges.ToDydxLong(numStr)
}

func (this *DydxExchange) RetrieveDydxCredentials(entropy any) any {
	return exchanges.RetrieveDydxCredentials(entropy)
}

func (this *DydxExchange) EncodeDydxTxForSimulation(
	message any,
	memo any,
	sequence any,
	publicKey any) any {
	return exchanges.EncodeDydxTxForSimulation(message, memo, sequence, publicKey)
}

func (this *DydxExchange) EncodeDydxTxForSigning(
	message any,
	memo any,
	chainId any,
	account any,
	authenticators any,
	fee any) (string, map[string]any) {
	return exchanges.EncodeDydxTxForSigning(message, memo, chainId, account, authenticators, fee)
}

func (this *DydxExchange) EncodeDydxTxRaw(signDoc any, signature any) any {
	return exchanges.EncodeDydxTxRaw(signDoc, signature)
}

// LighterExchange embeds Exchange and provides Lighter signing helpers.
type LighterExchange struct {
	Exchange
}

type LighterSigner = exchanges.LighterSigner

func SafeInt(v any) int64 {
	return exchanges.SafeInt(v)
}

func (this *LighterExchange) LoadLighterLibraryAsync(path *string, chainId any, privateKey any, apiKeyIndex int64, accountIndex int64, createClient bool) <-chan AsyncResult[LighterSigner] {
	ch := make(chan AsyncResult[LighterSigner])
	go func() {
		pathStr := ""
		if path != nil {
			pathStr = *path
		}
		ch <- AsyncResult[LighterSigner]{Value: this.loadLighterLibraryHelper(pathStr, uint32(SafeInt(chainId)), derefScalar(privateKey).(string), uint8(apiKeyIndex), accountIndex, createClient)}
	}()
	return ch
}

func (this *LighterExchange) loadLighterLibraryHelper(path string, chainId uint32, privateKey string, apiKeyIndex uint8, accountIndex int64, createClient bool) LighterSigner {
	if createClient {
		txClient := this.lighterCreateClient(nil, chainId, privateKey, apiKeyIndex, accountIndex)
		return txClient
	}
	return nil
}

func (this *LighterExchange) LighterCreateClient(signer any, chainId any, privateKey string, apiKeyIndex any, accountIndex any) LighterSigner {
	return this.lighterCreateClient(signer, uint32(SafeInt(chainId)), privateKey, uint8(SafeInt(apiKeyIndex)), int64(SafeInt(accountIndex)))
}

func (this *LighterExchange) lighterCreateClient(signer any, chainId uint32, privateKey string, apiKeyIndex uint8, accountIndex int64) LighterSigner {
	url := this.ImplodeHostname(this.UrlsApi["public"])
	return exchanges.LighterCreateClient(url, chainId, privateKey, apiKeyIndex, accountIndex)
}

func (this *LighterExchange) LighterSignCreateGroupedOrders(signer any, request any) []any {
	return exchanges.LighterSignCreateGroupedOrders(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterSignCreateOrder(signer any, request any) []any {
	return exchanges.LighterSignCreateOrder(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterSignCancelOrder(signer any, request any) []any {
	return exchanges.LighterSignCancelOrder(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterSignWithdraw(signer any, request any) []any {
	return exchanges.LighterSignWithdraw(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterSignCreateSubAccount(signer any, request any) []any {
	return exchanges.LighterSignCreateSubAccount(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterSignCancelAllOrders(signer any, request any) []any {
	return exchanges.LighterSignCancelAllOrders(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterSignModifyOrder(signer any, request any) []any {
	return exchanges.LighterSignModifyOrder(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterSignTransfer(signer any, request any) []any {
	txClient := signer.(LighterSigner)
	params := request.(map[string]any)
	return exchanges.LighterSignTransfer(txClient, params, derefScalar(params["memo"]).(string))
}

func (this *LighterExchange) LighterSignUpdateLeverage(signer any, request any) []any {
	return exchanges.LighterSignUpdateLeverage(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterCreateAuthToken(signer any, request any) any {
	return exchanges.LighterCreateAuthToken(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterSignUpdateMargin(signer any, request any) []any {
	return exchanges.LighterSignUpdateMargin(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterSignApproveIntegrator(signer any, request any) []any {
	return exchanges.LighterSignApproveIntegrator(signer.(LighterSigner), request.(map[string]any))
}

func (this *LighterExchange) LighterGenerateApiKey(signer any) []string {
	return exchanges.LighterGenerateApiKey(signer)
}

func (this *LighterExchange) LighterSignChangePubkey(signer any, request any) []any {
	return exchanges.LighterSignChangePubkey(signer.(LighterSigner), request.(map[string]any))
}

// MexcExchange embeds Exchange and provides MEXC protobuf decoding.
type MexcExchange struct {
	Exchange
}

func (this *MexcExchange) DecodeProtoMsg(message any) map[string]any {
	res, err := exchanges.DecodeMexcProto(message.([]byte))
	if err != nil {
		panic(err.Error())
	}
	return res
}

// StarknetExchange embeds Exchange and provides Starknet signing and hashing helpers.
type StarknetExchange struct {
	Exchange
}

func (this *StarknetExchange) RetrieveStarkAccount(sig any, account any, hash any) any {
	return nil // to do
}

func (this *StarknetExchange) StarknetEncodeStructuredData(a any, b any, c any, d any) any {
	return nil // to do
}

func (this *StarknetExchange) StarknetSign(a any, b any) any {
	return nil // to do
}

func (this *StarknetExchange) ExtendedStarknetSign(a any, b any) any {
	msgHash := exchanges.ParseStarknetBigInt(a)
	privateKey := exchanges.ParseStarknetBigInt(b)
	if msgHash == nil || privateKey == nil {
		panic(AuthenticationError(this.Id + " extendedStarknetSign() invalid msgHash or privateKey"))
	}
	r, s, err := exchanges.StarknetSign(msgHash, privateKey)
	if err != nil {
		panic(AuthenticationError(this.Id + " extendedStarknetSign() failed: " + err.Error()))
	}
	return this.Json([]any{r.String(), s.String()})
}

func (this *StarknetExchange) ExtendedStarknetGetSelectorFromName(a string) string {
	return exchanges.StarknetGetSelectorFromName(a).String()
}

func (this *StarknetExchange) ExtendedStarknetComputePoseidonHashOnElements(values []any) string {
	res, err := exchanges.StarknetComputePoseidonHashOnElements(values)
	if err != nil {
		panic(ExchangeError(this.Id + " " + err.Error()))
	}
	return res
}

// ZklinkExchange embeds Exchange and provides zkLink signing helpers.
type ZklinkExchange struct {
	Exchange
}

func (this *ZklinkExchange) GetZKContractSignatureObjAsync(seed any, params any) <-chan AsyncResult[string] {
	ch := make(chan AsyncResult[string])

	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)

		ch <- AsyncResult[string]{Err: Exception(exchanges.ZklinkContractSignatureUnsupportedMessage)}
	}()
	return ch
}

func (this *ZklinkExchange) GetZKTransferSignatureObjAsync(seed any, params any) <-chan AsyncResult[string] {
	ch := make(chan AsyncResult[string])

	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)

		ch <- AsyncResult[string]{Err: Exception(exchanges.ZklinkTransferSignatureUnsupportedMessage)}
	}()
	return ch
}
