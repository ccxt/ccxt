package exchanges

import (
	"fmt"
	"strconv"
	"time"

	"github.com/elliottech/lighter-go/client"
	"github.com/elliottech/lighter-go/client/http"
	"github.com/elliottech/lighter-go/types"
	"github.com/ethereum/go-ethereum/common/hexutil"
)

type LighterSigner = *client.TxClient

func SafeInt(v any) int64 {
	switch val := v.(type) {
	case int64:
		return val
	case float64:
		return int64(val)
	case int:
		return int64(val)
	case uint32:
		return int64(val)
	case uint8:
		return int64(val)
	case *int64:
		if val == nil {
			return 0
		}
		return *val
	case string:
		i, err := strconv.ParseInt(val, 10, 64)
		if err != nil {
			f, errFloat := strconv.ParseFloat(val, 64)
			if errFloat != nil {
				panic(fmt.Sprintf("SafeInt: cannot parse string '%s'", val))
			}
			return int64(f)
		}
		return i
	default:
		panic(fmt.Sprintf("SafeInt: unsupported type %T, value: %v", v, v))
	}
}

func LighterCreateClient(url string, chainId uint32, privateKey string, apiKeyIndex uint8, accountIndex int64) LighterSigner {
	httpClient := http.NewClient(url)

	txClient, err := client.CreateClient(httpClient, privateKey, chainId, apiKeyIndex, accountIndex)
	if err != nil {
		panic(err)
	}
	return txClient
}

// safeIntOr mirrors safeInteger(request, key, default) used by the other
// language bindings: a key that is absent (builderFee disabled) yields the
// default instead of panicking in SafeInt.
func safeIntOr(v any, defaultValue int64) int64 {
	if v == nil {
		return defaultValue
	}
	return SafeInt(v)
}

func lighterL2TxAttr(integratorAccountIndex int64, integratorTakerFee uint32, integratorMakerFee uint32, skipNonce uint8) types.L2TxAttributes {
	l2TxAttr := types.L2TxAttributes{}
	if integratorAccountIndex > 0 && integratorTakerFee > 0 && integratorMakerFee > 0 {
		l2TxAttr.IntegratorAccountIndex = &integratorAccountIndex
		l2TxAttr.IntegratorTakerFee = &integratorTakerFee
		l2TxAttr.IntegratorMakerFee = &integratorMakerFee
	}
	if skipNonce == 1 {
		l2TxAttr.SkipNonce = &skipNonce
	}
	return l2TxAttr
}

func LighterSignCreateGroupedOrders(signer *client.TxClient, request map[string]any) []any {
	ordersRaw, ok := request["orders"]
	if !ok {
		panic("Missing 'orders' in request")
	}

	orders, ok := ordersRaw.([]any)
	if !ok {
		panic(fmt.Sprintf("'orders' must be an array, got %T", ordersRaw))
	}

	length := len(orders)
	ordersArr := make([]*types.CreateOrderTxReq, length)

	for i, item := range orders {
		orderMap, ok := item.(map[string]any)
		if !ok {
			panic(fmt.Sprintf("Order %d is not a map[string]any", i))
		}

		orderExpiry := int64(SafeInt(orderMap["order_expiry"]))
		if orderExpiry == -1 {
			orderExpiry = time.Now().Add(time.Hour * 24 * 28).UnixMilli() // 28 days
		}

		ordersArr[i] = &types.CreateOrderTxReq{
			MarketIndex:      int16(SafeInt(orderMap["market_index"])),
			ClientOrderIndex: int64(SafeInt(orderMap["client_order_index"])),
			BaseAmount:       int64(SafeInt(orderMap["base_amount"])),
			Price:            uint32(SafeInt(orderMap["avg_execution_price"])),
			IsAsk:            uint8(SafeInt(orderMap["is_ask"])),
			Type:             uint8(SafeInt(orderMap["order_type"])),
			TimeInForce:      uint8(SafeInt(orderMap["time_in_force"])),
			ReduceOnly:       uint8(SafeInt(orderMap["reduce_only"])),
			TriggerPrice:     uint32(SafeInt(orderMap["trigger_price"])),
			OrderExpiry:      orderExpiry,
		}
	}

	tx := &types.CreateGroupedOrdersTxReq{
		GroupingType: uint8(SafeInt(request["grouping_type"])),
		Orders:       ordersArr,
	}

	nonce := safeIntOr(request["nonce"], 0)
	l2TxAttr := lighterL2TxAttr(safeIntOr(request["integrator_account_index"], 0), uint32(safeIntOr(request["integrator_taker_fee"], 0)), uint32(safeIntOr(request["integrator_maker_fee"], 0)), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetCreateGroupedOrdersTransaction(tx, ops)
	if err != nil {
		panic(err)
	}

	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)

	return res
}

func LighterSignCreateOrder(signer *client.TxClient, request map[string]any) []any {
	orderExpiry := int64(SafeInt(request["order_expiry"]))
	if orderExpiry == -1 {
		orderExpiry = time.Now().Add(time.Hour * 24 * 28).UnixMilli() // 28 days
	}

	tx := &types.CreateOrderTxReq{
		MarketIndex:      int16(SafeInt(request["market_index"])),
		ClientOrderIndex: int64(SafeInt(request["client_order_index"])),
		BaseAmount:       int64(SafeInt(request["base_amount"])),
		Price:            uint32(SafeInt(request["avg_execution_price"])),
		IsAsk:            uint8(SafeInt(request["is_ask"])),
		Type:             uint8(SafeInt(request["order_type"])),
		TimeInForce:      uint8(SafeInt(request["time_in_force"])),
		ReduceOnly:       uint8(SafeInt(request["reduce_only"])),
		TriggerPrice:     uint32(SafeInt(request["trigger_price"])),
		OrderExpiry:      orderExpiry,
	}
	nonce := safeIntOr(request["nonce"], 0)
	l2TxAttr := lighterL2TxAttr(safeIntOr(request["integrator_account_index"], 0), uint32(safeIntOr(request["integrator_taker_fee"], 0)), uint32(safeIntOr(request["integrator_maker_fee"], 0)), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetCreateOrderTransaction(tx, ops)
	if err != nil {
		panic(err)
	}

	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)

	return res
}

func LighterSignCancelOrder(signer *client.TxClient, request map[string]any) []any {
	tx := &types.CancelOrderTxReq{
		MarketIndex: int16(SafeInt(request["market_index"])),
		Index:       int64(SafeInt(request["order_index"])),
	}
	nonce := int64(SafeInt(request["nonce"]))
	l2TxAttr := lighterL2TxAttr(0, uint32(0), uint32(0), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetCancelOrderTransaction(tx, ops)
	if err != nil {
		panic(err)
	}
	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)
	return res
}

func LighterSignWithdraw(signer *client.TxClient, request map[string]any) []any {
	tx := &types.WithdrawTxReq{
		AssetIndex: int16(SafeInt(request["asset_index"])),
		RouteType:  uint8(SafeInt(request["route_type"])),
		Amount:     uint64(SafeInt(request["amount"])),
	}
	nonce := int64(SafeInt(request["nonce"]))
	l2TxAttr := lighterL2TxAttr(0, uint32(0), uint32(0), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetWithdrawTransaction(tx, ops)
	if err != nil {
		panic(err)
	}
	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)
	return res
}

func LighterSignCreateSubAccount(signer *client.TxClient, request map[string]any) []any {
	nonce := int64(SafeInt(request["nonce"]))
	l2TxAttr := lighterL2TxAttr(0, uint32(0), uint32(0), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetCreateSubAccountTransaction(ops)
	if err != nil {
		panic(err)
	}
	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)
	return res
}

func LighterSignCancelAllOrders(signer *client.TxClient, request map[string]any) []any {
	tx := &types.CancelAllOrdersTxReq{
		TimeInForce: uint8(SafeInt(request["time_in_force"])),
		Time:        int64(SafeInt(request["time"])),
	}
	nonce := int64(SafeInt(request["nonce"]))
	l2TxAttr := lighterL2TxAttr(0, uint32(0), uint32(0), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetCancelAllOrdersTransaction(tx, ops)
	if err != nil {
		panic(err)
	}
	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)
	return res
}

func LighterSignModifyOrder(signer *client.TxClient, request map[string]any) []any {
	tx := &types.ModifyOrderTxReq{
		MarketIndex:  int16(SafeInt(request["market_index"])),
		Index:        int64(SafeInt(request["index"])),
		BaseAmount:   int64(SafeInt(request["base_amount"])),
		Price:        uint32(SafeInt(request["price"])),
		TriggerPrice: uint32(SafeInt(request["trigger_price"])),
	}
	nonce := int64(SafeInt(request["nonce"]))
	l2TxAttr := lighterL2TxAttr(0, uint32(0), uint32(0), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetModifyOrderTransaction(tx, ops)
	if err != nil {
		panic(err)
	}
	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)
	return res
}

func LighterSignTransfer(signer *client.TxClient, request map[string]any, memo string) []any {
	var memoArr [32]byte
	bs := []byte(memo)
	if len(bs) != 32 {
		panic(fmt.Errorf("memo expected to be 32 bytes long"))
	}
	for i := 0; i < 32; i++ {
		memoArr[i] = bs[i]
	}
	tx := &types.TransferTxReq{
		ToAccountIndex: int64(SafeInt(request["to_account_index"])),
		AssetIndex:     int16(SafeInt(request["asset_index"])),
		FromRouteType:  uint8(SafeInt(request["from_route_type"])),
		ToRouteType:    uint8(SafeInt(request["to_route_type"])),
		Amount:         int64(SafeInt(request["amount"])),
		USDCFee:        int64(SafeInt(request["usdc_fee"])),
		Memo:           memoArr,
	}
	nonce := int64(SafeInt(request["nonce"]))
	l2TxAttr := lighterL2TxAttr(0, uint32(0), uint32(0), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetTransferTransaction(tx, ops)
	if err != nil {
		panic(err)
	}
	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)
	return res
}

func LighterSignUpdateLeverage(signer *client.TxClient, request map[string]any) []any {
	tx := &types.UpdateLeverageTxReq{
		MarketIndex:           int16(SafeInt(request["market_index"])),
		InitialMarginFraction: uint16(SafeInt(request["initial_margin_fraction"])),
		MarginMode:            uint8(SafeInt(request["margin_mode"])),
	}
	nonce := int64(SafeInt(request["nonce"]))
	l2TxAttr := lighterL2TxAttr(0, uint32(0), uint32(0), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetUpdateLeverageTransaction(tx, ops)
	if err != nil {
		panic(err)
	}
	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)
	return res
}

func LighterCreateAuthToken(signer *client.TxClient, request map[string]any) any {
	deadline := time.Unix(int64(SafeInt(request["deadline"])), 0)

	auth, err := signer.GetAuthToken(deadline)
	if err != nil {
		panic(err)
	}

	return auth
}

func LighterSignUpdateMargin(signer *client.TxClient, request map[string]any) []any {
	tx := &types.UpdateMarginTxReq{
		MarketIndex: int16(SafeInt(request["market_index"])),
		USDCAmount:  int64(SafeInt(request["usdc_amount"])),
		Direction:   uint8(SafeInt(request["direction"])),
	}
	nonce := int64(SafeInt(request["nonce"]))
	l2TxAttr := lighterL2TxAttr(0, uint32(0), uint32(0), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetUpdateMarginTransaction(tx, ops)
	if err != nil {
		panic(err)
	}
	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)
	return res
}

func LighterSignApproveIntegrator(signer *client.TxClient, request map[string]any) []any {
	tx := &types.ApproveIntegratorTxReq{
		IntegratorAccountIndex: int64(SafeInt(request["integrator_account_index"])),
		MaxPerpsTakerFee:       uint32(SafeInt(request["integrator_taker_fee"])),
		MaxPerpsMakerFee:       uint32(SafeInt(request["integrator_maker_fee"])),
		MaxSpotTakerFee:        uint32(SafeInt(request["integrator_taker_fee"])),
		MaxSpotMakerFee:        uint32(SafeInt(request["integrator_maker_fee"])),
		ApprovalExpiry:         int64(SafeInt(request["approval_expiry"])),
	}
	nonce := int64(SafeInt(request["nonce"]))
	l2TxAttr := lighterL2TxAttr(0, uint32(0), uint32(0), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetApproveIntegratorTx(tx, ops)
	if err != nil {
		panic(err)
	}
	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)
	res = append(res, txInfo.GetL1SignatureBody(signer.GetChainId()))
	return res
}

func LighterGenerateApiKey(signer any) []string {
	privateKey, publicKey, _ := client.GenerateAPIKey()
	return []string{privateKey, publicKey}
}

func LighterSignChangePubkey(signer *client.TxClient, request map[string]any) []any {
	decPubkey, err := hexutil.Decode(request["pubkey"].(string))
	if err != nil {
		panic(err)
	}
	var pubkeyBytes [40]byte
	copy(pubkeyBytes[:], decPubkey)
	tx := &types.ChangePubKeyReq{
		PubKey: pubkeyBytes,
	}
	nonce := int64(SafeInt(request["nonce"]))
	l2TxAttr := lighterL2TxAttr(0, uint32(0), uint32(0), uint8(1))
	ops := &types.TransactOpts{
		Nonce:        &nonce,
		TxAttributes: &l2TxAttr,
	}

	txInfo, err := signer.GetChangePubKeyTransaction(tx, ops)
	if err != nil {
		panic(err)
	}
	txInfoStr, err := txInfo.GetTxInfo()
	if err != nil {
		panic(err)
	}

	res := make([]any, 0)
	res = append(res, txInfo.GetTxType())
	res = append(res, txInfoStr)
	res = append(res, txInfo.GetL1SignatureBody())
	return res
}
