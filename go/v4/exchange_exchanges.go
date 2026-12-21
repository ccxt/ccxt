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

// BydfiExchange isolates the BYDFi spot and swap WebSocket decoders.
type BydfiExchange struct {
	Exchange
}

func (this *BydfiExchange) DecodeBydfiSpot(message any) map[string]any {
	return exchanges.DecodeBydfiSpot(message)
}

func (this *BydfiExchange) DecodeBydfiContract(message any) map[string]any {
	return exchanges.DecodeBydfiContract(message)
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
