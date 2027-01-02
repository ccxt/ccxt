package base

import (
	"reflect"

	ccxt "github.com/ccxt/ccxt/go/v4"
)

// Registered by assignment (not in the detypedStructs literal) so units adding the same struct merge cleanly.
func init() {
	for _, v := range []any{
		ccxt.Ticker{}, ccxt.Order{}, ccxt.Trade{}, ccxt.Position{}, ccxt.Transaction{}, ccxt.LedgerEntry{},
		ccxt.DepositAddress{}, ccxt.TransferEntry{}, ccxt.FundingRate{}, ccxt.OpenInterest{}, ccxt.TradingFeeInterface{},
		ccxt.Leverage{}, ccxt.MarginMode{}, ccxt.Greeks{}, ccxt.Option{}, ccxt.Conversion{}, ccxt.ADL{},
		ccxt.CrossBorrowRate{}, ccxt.IsolatedBorrowRate{}, ccxt.LastPrice{}, ccxt.LongShortRatio{},
		ccxt.MarginModification{}, ccxt.Liquidation{}, ccxt.BorrowInterest{}, ccxt.FundingHistory{},
		ccxt.FundingRateHistory{}, ccxt.LeverageTier{}, ccxt.Status{}, ccxt.PositionModeInfo{},
		ccxt.DepositWithdrawFee{}, ccxt.Account{}, ccxt.OrderBook{}, ccxt.OrderBookL3{}, ccxt.MarginLoan{},
		ccxt.Balance{}, ccxt.Precision{}, ccxt.Limits{}, ccxt.MinMax{}, ccxt.PredictionTicker{},
		ccxt.PredictionOrder{}, ccxt.PredictionTrade{}, ccxt.PredictionPosition{}, ccxt.PredictionTradingFee{},
		ccxt.PredictionOpenInterest{}, ccxt.PredictionEvent{}, ccxt.PredictionMarket{}, ccxt.PredictionOutcome{},
		ccxt.PredictionFees{}, ccxt.PredictionSettlement{}, ccxt.CurrencyLimits{}, ccxt.Network{},
		ccxt.MarketMarginModes{}, ccxt.MarketInterface{},
	} {
		detypedStructs[reflect.TypeOf(v)] = true
	}
}
