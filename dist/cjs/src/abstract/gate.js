'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var Exchange$1 = require('../base/Exchange.js');

// ----------------------------------------------------------------------------
class Exchange extends Exchange$1["default"] {
    publicStockGetSymbols(params = {}) {
        return this.request('symbols', ['public', 'stock'], 'GET', params, { 'cost': 4 });
    }
    publicStockGetSymbolsDetail(params = {}) {
        return this.request('symbols/detail', ['public', 'stock'], 'GET', params, { 'cost': 4 });
    }
    publicStockGetMarketSymbolOrderbook(params = {}) {
        return this.request('market/{symbol}/orderbook', ['public', 'stock'], 'GET', params, { 'cost': 4 });
    }
    publicStockGetExchanges(params = {}) {
        return this.request('exchanges', ['public', 'stock'], 'GET', params, { 'cost': 4 });
    }
    publicStockGetFeeRate(params = {}) {
        return this.request('fee-rate', ['public', 'stock'], 'GET', params, { 'cost': 4 });
    }
    publicCrossexGetRuleSymbols(params = {}) {
        return this.request('rule/symbols', ['public', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    publicCrossexGetRuleOpenCapacity(params = {}) {
        return this.request('rule/open_capacity', ['public', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    publicCrossexGetRuleRiskLimits(params = {}) {
        return this.request('rule/risk_limits', ['public', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    publicCrossexGetTransfersCoin(params = {}) {
        return this.request('transfers/coin', ['public', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    publicWalletGetCurrencyChains(params = {}) {
        return this.request('currency_chains', ['public', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    publicUnifiedGetCurrencies(params = {}) {
        return this.request('currencies', ['public', 'unified'], 'GET', params, { 'cost': 1 });
    }
    publicUnifiedGetHistoryLoanRate(params = {}) {
        return this.request('history_loan_rate', ['public', 'unified'], 'GET', params, { 'cost': 1 });
    }
    publicSpotGetCurrencies(params = {}) {
        return this.request('currencies', ['public', 'spot'], 'GET', params, { 'cost': 1 });
    }
    publicSpotGetCurrenciesCurrency(params = {}) {
        return this.request('currencies/{currency}', ['public', 'spot'], 'GET', params, { 'cost': 1 });
    }
    publicSpotGetCurrencyPairs(params = {}) {
        return this.request('currency_pairs', ['public', 'spot'], 'GET', params, { 'cost': 1 });
    }
    publicSpotGetCurrencyPairsCurrencyPair(params = {}) {
        return this.request('currency_pairs/{currency_pair}', ['public', 'spot'], 'GET', params, { 'cost': 1 });
    }
    publicSpotGetTickers(params = {}) {
        return this.request('tickers', ['public', 'spot'], 'GET', params, { 'cost': 1 });
    }
    publicSpotGetOrderBook(params = {}) {
        return this.request('order_book', ['public', 'spot'], 'GET', params, { 'cost': 1 });
    }
    publicSpotGetTrades(params = {}) {
        return this.request('trades', ['public', 'spot'], 'GET', params, { 'cost': 1 });
    }
    publicSpotGetCandlesticks(params = {}) {
        return this.request('candlesticks', ['public', 'spot'], 'GET', params, { 'cost': 1 });
    }
    publicSpotGetTime(params = {}) {
        return this.request('time', ['public', 'spot'], 'GET', params, { 'cost': 1 });
    }
    publicSpotGetInsuranceHistory(params = {}) {
        return this.request('insurance_history', ['public', 'spot'], 'GET', params, { 'cost': 1 });
    }
    publicMarginGetUniCurrencyPairs(params = {}) {
        return this.request('uni/currency_pairs', ['public', 'margin'], 'GET', params, { 'cost': 1 });
    }
    publicMarginGetUniCurrencyPairsCurrencyPair(params = {}) {
        return this.request('uni/currency_pairs/{currency_pair}', ['public', 'margin'], 'GET', params, { 'cost': 1 });
    }
    publicMarginGetLoanMarginTiers(params = {}) {
        return this.request('loan_margin_tiers', ['public', 'margin'], 'GET', params, { 'cost': 1 });
    }
    publicMarginGetCurrencyPairs(params = {}) {
        return this.request('currency_pairs', ['public', 'margin'], 'GET', params, { 'cost': 1 });
    }
    publicMarginGetCurrencyPairsCurrencyPair(params = {}) {
        return this.request('currency_pairs/{currency_pair}', ['public', 'margin'], 'GET', params, { 'cost': 1 });
    }
    publicMarginGetFundingBook(params = {}) {
        return this.request('funding_book', ['public', 'margin'], 'GET', params, { 'cost': 1 });
    }
    publicMarginGetCrossCurrencies(params = {}) {
        return this.request('cross/currencies', ['public', 'margin'], 'GET', params, { 'cost': 1 });
    }
    publicMarginGetCrossCurrenciesCurrency(params = {}) {
        return this.request('cross/currencies/{currency}', ['public', 'margin'], 'GET', params, { 'cost': 1 });
    }
    publicFlash_swapGetCurrencyPairs(params = {}) {
        return this.request('currency_pairs', ['public', 'flash_swap'], 'GET', params, { 'cost': 1 });
    }
    publicFlash_swapGetCurrencies(params = {}) {
        return this.request('currencies', ['public', 'flash_swap'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleContracts(params = {}) {
        return this.request('{settle}/contracts', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleContractsContract(params = {}) {
        return this.request('{settle}/contracts/{contract}', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleOrderBook(params = {}) {
        return this.request('{settle}/order_book', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleTrades(params = {}) {
        return this.request('{settle}/trades', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleCandlesticks(params = {}) {
        return this.request('{settle}/candlesticks', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettlePremiumIndex(params = {}) {
        return this.request('{settle}/premium_index', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleTickers(params = {}) {
        return this.request('{settle}/tickers', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleFundingRate(params = {}) {
        return this.request('{settle}/funding_rate', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleInsurance(params = {}) {
        return this.request('{settle}/insurance', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleContractStats(params = {}) {
        return this.request('{settle}/contract_stats', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleIndexConstituentsIndex(params = {}) {
        return this.request('{settle}/index_constituents/{index}', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleLiqOrders(params = {}) {
        return this.request('{settle}/liq_orders', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleRiskLimitTiers(params = {}) {
        return this.request('{settle}/risk_limit_tiers', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesGetSettleAdlRiskStates(params = {}) {
        return this.request('{settle}/adl_risk_states', ['public', 'futures'], 'GET', params, { 'cost': 1 });
    }
    publicFuturesPostSettleFundingRates(params = {}) {
        return this.request('{settle}/funding_rates', ['public', 'futures'], 'POST', params, { 'cost': 1 });
    }
    publicDeliveryGetSettleContracts(params = {}) {
        return this.request('{settle}/contracts', ['public', 'delivery'], 'GET', params, { 'cost': 1 });
    }
    publicDeliveryGetSettleContractsContract(params = {}) {
        return this.request('{settle}/contracts/{contract}', ['public', 'delivery'], 'GET', params, { 'cost': 1 });
    }
    publicDeliveryGetSettleOrderBook(params = {}) {
        return this.request('{settle}/order_book', ['public', 'delivery'], 'GET', params, { 'cost': 1 });
    }
    publicDeliveryGetSettleTrades(params = {}) {
        return this.request('{settle}/trades', ['public', 'delivery'], 'GET', params, { 'cost': 1 });
    }
    publicDeliveryGetSettleCandlesticks(params = {}) {
        return this.request('{settle}/candlesticks', ['public', 'delivery'], 'GET', params, { 'cost': 1 });
    }
    publicDeliveryGetSettleTickers(params = {}) {
        return this.request('{settle}/tickers', ['public', 'delivery'], 'GET', params, { 'cost': 1 });
    }
    publicDeliveryGetSettleInsurance(params = {}) {
        return this.request('{settle}/insurance', ['public', 'delivery'], 'GET', params, { 'cost': 1 });
    }
    publicDeliveryGetSettleRiskLimitTiers(params = {}) {
        return this.request('{settle}/risk_limit_tiers', ['public', 'delivery'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetUnderlyings(params = {}) {
        return this.request('underlyings', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetExpirations(params = {}) {
        return this.request('expirations', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetContracts(params = {}) {
        return this.request('contracts', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetContractsContract(params = {}) {
        return this.request('contracts/{contract}', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetSettlements(params = {}) {
        return this.request('settlements', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetSettlementsContract(params = {}) {
        return this.request('settlements/{contract}', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetOrderBook(params = {}) {
        return this.request('order_book', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetTickers(params = {}) {
        return this.request('tickers', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetUnderlyingTickersUnderlying(params = {}) {
        return this.request('underlying/tickers/{underlying}', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetCandlesticks(params = {}) {
        return this.request('candlesticks', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetUnderlyingCandlesticks(params = {}) {
        return this.request('underlying/candlesticks', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicOptionsGetTrades(params = {}) {
        return this.request('trades', ['public', 'options'], 'GET', params, { 'cost': 1 });
    }
    publicEarnGetUniCurrencies(params = {}) {
        return this.request('uni/currencies', ['public', 'earn'], 'GET', params, { 'cost': 1 });
    }
    publicEarnGetUniCurrenciesCurrency(params = {}) {
        return this.request('uni/currencies/{currency}', ['public', 'earn'], 'GET', params, { 'cost': 1 });
    }
    publicEarnGetDualInvestmentPlan(params = {}) {
        return this.request('dual/investment_plan', ['public', 'earn'], 'GET', params, { 'cost': 1 });
    }
    publicEarnGetStructuredProducts(params = {}) {
        return this.request('structured/products', ['public', 'earn'], 'GET', params, { 'cost': 1 });
    }
    publicEarnGetDualProjectRecommend(params = {}) {
        return this.request('dual/project-recommend', ['public', 'earn'], 'GET', params, { 'cost': 1 });
    }
    publicEarnGetFixedTermProduct(params = {}) {
        return this.request('fixed-term/product', ['public', 'earn'], 'GET', params, { 'cost': 1 });
    }
    publicEarnGetFixedTermProductAssetList(params = {}) {
        return this.request('fixed-term/product/{asset}/list', ['public', 'earn'], 'GET', params, { 'cost': 1 });
    }
    publicLoanGetCollateralCurrencies(params = {}) {
        return this.request('collateral/currencies', ['public', 'loan'], 'GET', params, { 'cost': 1 });
    }
    publicLoanGetMultiCollateralCurrencies(params = {}) {
        return this.request('multi_collateral/currencies', ['public', 'loan'], 'GET', params, { 'cost': 1 });
    }
    publicLoanGetMultiCollateralLtv(params = {}) {
        return this.request('multi_collateral/ltv', ['public', 'loan'], 'GET', params, { 'cost': 1 });
    }
    publicLoanGetMultiCollateralFixedRate(params = {}) {
        return this.request('multi_collateral/fixed_rate', ['public', 'loan'], 'GET', params, { 'cost': 1 });
    }
    publicLoanGetMultiCollateralCurrentRate(params = {}) {
        return this.request('multi_collateral/current_rate', ['public', 'loan'], 'GET', params, { 'cost': 1 });
    }
    privateStockGetUsersAssets(params = {}) {
        return this.request('users/assets', ['private', 'stock'], 'GET', params, { 'cost': 4 });
    }
    privateStockGetOrders(params = {}) {
        return this.request('orders', ['private', 'stock'], 'GET', params, { 'cost': 4 });
    }
    privateStockGetOrdersHistory(params = {}) {
        return this.request('orders/history', ['private', 'stock'], 'GET', params, { 'cost': 4 });
    }
    privateStockGetOrdersDeals(params = {}) {
        return this.request('orders/deals', ['private', 'stock'], 'GET', params, { 'cost': 4 });
    }
    privateStockGetPositions(params = {}) {
        return this.request('positions', ['private', 'stock'], 'GET', params, { 'cost': 4 });
    }
    privateStockGetTransactions(params = {}) {
        return this.request('transactions', ['private', 'stock'], 'GET', params, { 'cost': 4 });
    }
    privateStockGetUsersBalanceRecords(params = {}) {
        return this.request('users/balance-records', ['private', 'stock'], 'GET', params, { 'cost': 4 });
    }
    privateStockPostOrders(params = {}) {
        return this.request('orders', ['private', 'stock'], 'POST', params, { 'cost': 4 });
    }
    privateStockPostPositionsClose(params = {}) {
        return this.request('positions/close', ['private', 'stock'], 'POST', params, { 'cost': 4 });
    }
    privateStockPostTransactions(params = {}) {
        return this.request('transactions', ['private', 'stock'], 'POST', params, { 'cost': 4 });
    }
    privateStockPutUsersMarginFeature(params = {}) {
        return this.request('users/margin-feature', ['private', 'stock'], 'PUT', params, { 'cost': 4 });
    }
    privateStockPutOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'stock'], 'PUT', params, { 'cost': 4 });
    }
    privateStockDeleteOrders(params = {}) {
        return this.request('orders', ['private', 'stock'], 'DELETE', params, { 'cost': 4 });
    }
    privateStockDeleteOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'stock'], 'DELETE', params, { 'cost': 4 });
    }
    privateCrossexGetTransfers(params = {}) {
        return this.request('transfers', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetAccounts(params = {}) {
        return this.request('accounts', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetPositionsLeverage(params = {}) {
        return this.request('positions/leverage', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetMarginPositionsLeverage(params = {}) {
        return this.request('margin_positions/leverage', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetPositionsMarginMode(params = {}) {
        return this.request('positions/margin_mode', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetInterestRate(params = {}) {
        return this.request('interest_rate', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetFee(params = {}) {
        return this.request('fee', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetPositions(params = {}) {
        return this.request('positions', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetSecurityPositions(params = {}) {
        return this.request('security_positions', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetMarginPositions(params = {}) {
        return this.request('margin_positions', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetAdlRank(params = {}) {
        return this.request('adl_rank', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetOpenOrders(params = {}) {
        return this.request('open_orders', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetHistoryOrders(params = {}) {
        return this.request('history_orders', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetHistoryPositions(params = {}) {
        return this.request('history_positions', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetHistoryMarginPositions(params = {}) {
        return this.request('history_margin_positions', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetHistoryMarginInterests(params = {}) {
        return this.request('history_margin_interests', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetHistoryTrades(params = {}) {
        return this.request('history_trades', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetAccountBook(params = {}) {
        return this.request('account_book', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetCoinDiscountRate(params = {}) {
        return this.request('coin_discount_rate', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetMarketTickers(params = {}) {
        return this.request('market/tickers', ['private', 'crossex'], 'GET', params, { 'cost': 20 });
    }
    privateCrossexGetMarketFundingInfo(params = {}) {
        return this.request('market/funding_info', ['private', 'crossex'], 'GET', params, { 'cost': 20 });
    }
    privateCrossexGetPredictionRuleSymbols(params = {}) {
        return this.request('prediction/rule/symbols', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetFundAccounts(params = {}) {
        return this.request('fund_accounts', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetFundAccountBook(params = {}) {
        return this.request('fund_account_book', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetPredictionOrdersOrderId(params = {}) {
        return this.request('prediction/orders/{order_id}', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetPredictionOpenOrders(params = {}) {
        return this.request('prediction/open_orders', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetPredictionHistoryOrders(params = {}) {
        return this.request('prediction/history_orders', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetPredictionHistoryTrades(params = {}) {
        return this.request('prediction/history_trades', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetPredictionPositions(params = {}) {
        return this.request('prediction/positions', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexGetPredictionHistoryPositions(params = {}) {
        return this.request('prediction/history_positions', ['private', 'crossex'], 'GET', params, { 'cost': 1 });
    }
    privateCrossexPostTransfers(params = {}) {
        return this.request('transfers', ['private', 'crossex'], 'POST', params, { 'cost': 20 });
    }
    privateCrossexPostOrders(params = {}) {
        return this.request('orders', ['private', 'crossex'], 'POST', params, { 'cost': 2 });
    }
    privateCrossexPostBatchCancelOrders(params = {}) {
        return this.request('batch_cancel_orders', ['private', 'crossex'], 'POST', params, { 'cost': 2 });
    }
    privateCrossexPostConvertQuote(params = {}) {
        return this.request('convert/quote', ['private', 'crossex'], 'POST', params, { 'cost': 20 });
    }
    privateCrossexPostConvertOrders(params = {}) {
        return this.request('convert/orders', ['private', 'crossex'], 'POST', params, { 'cost': 20 });
    }
    privateCrossexPostPositionsLeverage(params = {}) {
        return this.request('positions/leverage', ['private', 'crossex'], 'POST', params, { 'cost': 2 });
    }
    privateCrossexPostMarginPositionsLeverage(params = {}) {
        return this.request('margin_positions/leverage', ['private', 'crossex'], 'POST', params, { 'cost': 2 });
    }
    privateCrossexPostPosition(params = {}) {
        return this.request('position', ['private', 'crossex'], 'POST', params, { 'cost': 20 });
    }
    privateCrossexPostPositionsMarginMode(params = {}) {
        return this.request('positions/margin_mode', ['private', 'crossex'], 'POST', params, { 'cost': 2 });
    }
    privateCrossexPostPositionsMargin(params = {}) {
        return this.request('positions/margin', ['private', 'crossex'], 'POST', params, { 'cost': 2 });
    }
    privateCrossexPostPredictionOrders(params = {}) {
        return this.request('prediction/orders', ['private', 'crossex'], 'POST', params, { 'cost': 2 });
    }
    privateCrossexPutOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'crossex'], 'PUT', params, { 'cost': 2 });
    }
    privateCrossexPutAccounts(params = {}) {
        return this.request('accounts', ['private', 'crossex'], 'PUT', params, { 'cost': 12 });
    }
    privateCrossexDeleteOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'crossex'], 'DELETE', params, { 'cost': 2 });
    }
    privateCrossexDeletePredictionOrdersOrderId(params = {}) {
        return this.request('prediction/orders/{order_id}', ['private', 'crossex'], 'DELETE', params, { 'cost': 2 });
    }
    privateWithdrawalsPostWithdrawals(params = {}) {
        return this.request('withdrawals', ['private', 'withdrawals'], 'POST', params, { 'cost': 20 });
    }
    privateWithdrawalsPostPush(params = {}) {
        return this.request('push', ['private', 'withdrawals'], 'POST', params, { 'cost': 1 });
    }
    privateWithdrawalsDeleteWithdrawalsWithdrawalId(params = {}) {
        return this.request('withdrawals/{withdrawal_id}', ['private', 'withdrawals'], 'DELETE', params, { 'cost': 1 });
    }
    privateWalletGetDepositAddress(params = {}) {
        return this.request('deposit_address', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetWithdrawals(params = {}) {
        return this.request('withdrawals', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetDeposits(params = {}) {
        return this.request('deposits', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetSubAccountTransfers(params = {}) {
        return this.request('sub_account_transfers', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetOrderStatus(params = {}) {
        return this.request('order_status', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetWithdrawStatus(params = {}) {
        return this.request('withdraw_status', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetSubAccountBalances(params = {}) {
        return this.request('sub_account_balances', ['private', 'wallet'], 'GET', params, { 'cost': 2.5 });
    }
    privateWalletGetSubAccountMarginBalances(params = {}) {
        return this.request('sub_account_margin_balances', ['private', 'wallet'], 'GET', params, { 'cost': 2.5 });
    }
    privateWalletGetSubAccountFuturesBalances(params = {}) {
        return this.request('sub_account_futures_balances', ['private', 'wallet'], 'GET', params, { 'cost': 2.5 });
    }
    privateWalletGetSubAccountCrossMarginBalances(params = {}) {
        return this.request('sub_account_cross_margin_balances', ['private', 'wallet'], 'GET', params, { 'cost': 2.5 });
    }
    privateWalletGetSavedAddress(params = {}) {
        return this.request('saved_address', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetFee(params = {}) {
        return this.request('fee', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetTotalBalance(params = {}) {
        return this.request('total_balance', ['private', 'wallet'], 'GET', params, { 'cost': 2.5 });
    }
    privateWalletGetSmallBalance(params = {}) {
        return this.request('small_balance', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetSmallBalanceHistory(params = {}) {
        return this.request('small_balance_history', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetPush(params = {}) {
        return this.request('push', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetGetLowCapExchangeList(params = {}) {
        return this.request('getLowCapExchangeList', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletGetTransfers(params = {}) {
        return this.request('transfers', ['private', 'wallet'], 'GET', params, { 'cost': 1 });
    }
    privateWalletPostTransfers(params = {}) {
        return this.request('transfers', ['private', 'wallet'], 'POST', params, { 'cost': 2.5 });
    }
    privateWalletPostSubAccountTransfers(params = {}) {
        return this.request('sub_account_transfers', ['private', 'wallet'], 'POST', params, { 'cost': 2.5 });
    }
    privateWalletPostSubAccountToSubAccount(params = {}) {
        return this.request('sub_account_to_sub_account', ['private', 'wallet'], 'POST', params, { 'cost': 2.5 });
    }
    privateWalletPostSmallBalance(params = {}) {
        return this.request('small_balance', ['private', 'wallet'], 'POST', params, { 'cost': 1 });
    }
    privateSubAccountsGetSubAccounts(params = {}) {
        return this.request('sub_accounts', ['private', 'subAccounts'], 'GET', params, { 'cost': 2.5 });
    }
    privateSubAccountsGetSubAccountsUserId(params = {}) {
        return this.request('sub_accounts/{user_id}', ['private', 'subAccounts'], 'GET', params, { 'cost': 2.5 });
    }
    privateSubAccountsGetSubAccountsUserIdKeys(params = {}) {
        return this.request('sub_accounts/{user_id}/keys', ['private', 'subAccounts'], 'GET', params, { 'cost': 2.5 });
    }
    privateSubAccountsGetSubAccountsUserIdKeysKey(params = {}) {
        return this.request('sub_accounts/{user_id}/keys/{key}', ['private', 'subAccounts'], 'GET', params, { 'cost': 2.5 });
    }
    privateSubAccountsPostSubAccounts(params = {}) {
        return this.request('sub_accounts', ['private', 'subAccounts'], 'POST', params, { 'cost': 2.5 });
    }
    privateSubAccountsPostSubAccountsUserIdKeys(params = {}) {
        return this.request('sub_accounts/{user_id}/keys', ['private', 'subAccounts'], 'POST', params, { 'cost': 2.5 });
    }
    privateSubAccountsPostSubAccountsUserIdLock(params = {}) {
        return this.request('sub_accounts/{user_id}/lock', ['private', 'subAccounts'], 'POST', params, { 'cost': 2.5 });
    }
    privateSubAccountsPostSubAccountsUserIdUnlock(params = {}) {
        return this.request('sub_accounts/{user_id}/unlock', ['private', 'subAccounts'], 'POST', params, { 'cost': 2.5 });
    }
    privateSubAccountsPutSubAccountsUserIdKeysKey(params = {}) {
        return this.request('sub_accounts/{user_id}/keys/{key}', ['private', 'subAccounts'], 'PUT', params, { 'cost': 2.5 });
    }
    privateSubAccountsDeleteSubAccountsUserIdKeysKey(params = {}) {
        return this.request('sub_accounts/{user_id}/keys/{key}', ['private', 'subAccounts'], 'DELETE', params, { 'cost': 2.5 });
    }
    privateUnifiedGetAccounts(params = {}) {
        return this.request('accounts', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetBorrowable(params = {}) {
        return this.request('borrowable', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetTransferable(params = {}) {
        return this.request('transferable', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetTransferables(params = {}) {
        return this.request('transferables', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetBatchBorrowable(params = {}) {
        return this.request('batch_borrowable', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetLoans(params = {}) {
        return this.request('loans', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetLoanRecords(params = {}) {
        return this.request('loan_records', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetInterestRecords(params = {}) {
        return this.request('interest_records', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetRiskUnits(params = {}) {
        return this.request('risk_units', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetUnifiedMode(params = {}) {
        return this.request('unified_mode', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetEstimateRate(params = {}) {
        return this.request('estimate_rate', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetCurrencyDiscountTiers(params = {}) {
        return this.request('currency_discount_tiers', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetLoanMarginTiers(params = {}) {
        return this.request('loan_margin_tiers', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetLeverageUserCurrencyConfig(params = {}) {
        return this.request('leverage/user_currency_config', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetLeverageUserCurrencySetting(params = {}) {
        return this.request('leverage/user_currency_setting', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetDeltaNeutral(params = {}) {
        return this.request('delta_neutral', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetEstimatedQuickRepayment(params = {}) {
        return this.request('estimated_quick_repayment', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedGetAccountMode(params = {}) {
        return this.request('account_mode', ['private', 'unified'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedPostLoans(params = {}) {
        return this.request('loans', ['private', 'unified'], 'POST', params, { 'cost': 13.333333333333334 });
    }
    privateUnifiedPostPortfolioCalculator(params = {}) {
        return this.request('portfolio_calculator', ['private', 'unified'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedPostLeverageUserCurrencySetting(params = {}) {
        return this.request('leverage/user_currency_setting', ['private', 'unified'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedPostCollateralCurrencies(params = {}) {
        return this.request('collateral_currencies', ['private', 'unified'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedPostDeltaNeutral(params = {}) {
        return this.request('delta_neutral', ['private', 'unified'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedPostLeverageUserSetting(params = {}) {
        return this.request('leverage/user_setting', ['private', 'unified'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedPostQuickRepayment(params = {}) {
        return this.request('quick_repayment', ['private', 'unified'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedPostAccountMode(params = {}) {
        return this.request('account_mode', ['private', 'unified'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateUnifiedPutUnifiedMode(params = {}) {
        return this.request('unified_mode', ['private', 'unified'], 'PUT', params, { 'cost': 1.3333333333333333 });
    }
    privateSpotGetFee(params = {}) {
        return this.request('fee', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetBatchFee(params = {}) {
        return this.request('batch_fee', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetAccounts(params = {}) {
        return this.request('accounts', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetAccountBook(params = {}) {
        return this.request('account_book', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetOpenOrders(params = {}) {
        return this.request('open_orders', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetOrders(params = {}) {
        return this.request('orders', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetMyTrades(params = {}) {
        return this.request('my_trades', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetPriceOrders(params = {}) {
        return this.request('price_orders', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetPriceOrdersOrderId(params = {}) {
        return this.request('price_orders/{order_id}', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetPovOrders(params = {}) {
        return this.request('pov_orders', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotGetPovOrdersOrderId(params = {}) {
        return this.request('pov_orders/{order_id}', ['private', 'spot'], 'GET', params, { 'cost': 1 });
    }
    privateSpotPostBatchOrders(params = {}) {
        return this.request('batch_orders', ['private', 'spot'], 'POST', params, { 'cost': 0.4 });
    }
    privateSpotPostCrossLiquidateOrders(params = {}) {
        return this.request('cross_liquidate_orders', ['private', 'spot'], 'POST', params, { 'cost': 1 });
    }
    privateSpotPostOrders(params = {}) {
        return this.request('orders', ['private', 'spot'], 'POST', params, { 'cost': 0.4 });
    }
    privateSpotPostCancelBatchOrders(params = {}) {
        return this.request('cancel_batch_orders', ['private', 'spot'], 'POST', params, { 'cost': 0.26666666666666666 });
    }
    privateSpotPostCountdownCancelAll(params = {}) {
        return this.request('countdown_cancel_all', ['private', 'spot'], 'POST', params, { 'cost': 0.26666666666666666 });
    }
    privateSpotPostAmendBatchOrders(params = {}) {
        return this.request('amend_batch_orders', ['private', 'spot'], 'POST', params, { 'cost': 0.4 });
    }
    privateSpotPostPriceOrders(params = {}) {
        return this.request('price_orders', ['private', 'spot'], 'POST', params, { 'cost': 0.4 });
    }
    privateSpotPostPovOrders(params = {}) {
        return this.request('pov_orders', ['private', 'spot'], 'POST', params, { 'cost': 0.4 });
    }
    privateSpotDeleteOrders(params = {}) {
        return this.request('orders', ['private', 'spot'], 'DELETE', params, { 'cost': 0.26666666666666666 });
    }
    privateSpotDeleteOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'spot'], 'DELETE', params, { 'cost': 0.26666666666666666 });
    }
    privateSpotDeletePriceOrders(params = {}) {
        return this.request('price_orders', ['private', 'spot'], 'DELETE', params, { 'cost': 0.26666666666666666 });
    }
    privateSpotDeletePriceOrdersOrderId(params = {}) {
        return this.request('price_orders/{order_id}', ['private', 'spot'], 'DELETE', params, { 'cost': 0.26666666666666666 });
    }
    privateSpotDeletePovOrders(params = {}) {
        return this.request('pov_orders', ['private', 'spot'], 'DELETE', params, { 'cost': 0.26666666666666666 });
    }
    privateSpotDeletePovOrdersOrderId(params = {}) {
        return this.request('pov_orders/{order_id}', ['private', 'spot'], 'DELETE', params, { 'cost': 0.26666666666666666 });
    }
    privateSpotPatchOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'spot'], 'PATCH', params, { 'cost': 0.4 });
    }
    privateMarginGetAccounts(params = {}) {
        return this.request('accounts', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetAccountBook(params = {}) {
        return this.request('account_book', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetFundingAccounts(params = {}) {
        return this.request('funding_accounts', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetAutoRepay(params = {}) {
        return this.request('auto_repay', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetTransferable(params = {}) {
        return this.request('transferable', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetUniEstimateRate(params = {}) {
        return this.request('uni/estimate_rate', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetUniLoans(params = {}) {
        return this.request('uni/loans', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetUniLoanRecords(params = {}) {
        return this.request('uni/loan_records', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetUniInterestRecords(params = {}) {
        return this.request('uni/interest_records', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetUniBorrowable(params = {}) {
        return this.request('uni/borrowable', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetUserLoanMarginTiers(params = {}) {
        return this.request('user/loan_margin_tiers', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetUserAccount(params = {}) {
        return this.request('user/account', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetLoans(params = {}) {
        return this.request('loans', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetLoansLoanId(params = {}) {
        return this.request('loans/{loan_id}', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetLoansLoanIdRepayment(params = {}) {
        return this.request('loans/{loan_id}/repayment', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetLoanRecords(params = {}) {
        return this.request('loan_records', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetLoanRecordsLoanRecordId(params = {}) {
        return this.request('loan_records/{loan_record_id}', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetBorrowable(params = {}) {
        return this.request('borrowable', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetCrossAccounts(params = {}) {
        return this.request('cross/accounts', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetCrossAccountBook(params = {}) {
        return this.request('cross/account_book', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetCrossLoans(params = {}) {
        return this.request('cross/loans', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetCrossLoansLoanId(params = {}) {
        return this.request('cross/loans/{loan_id}', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetCrossRepayments(params = {}) {
        return this.request('cross/repayments', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetCrossInterestRecords(params = {}) {
        return this.request('cross/interest_records', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetCrossTransferable(params = {}) {
        return this.request('cross/transferable', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetCrossEstimateRate(params = {}) {
        return this.request('cross/estimate_rate', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginGetCrossBorrowable(params = {}) {
        return this.request('cross/borrowable', ['private', 'margin'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginPostAutoRepay(params = {}) {
        return this.request('auto_repay', ['private', 'margin'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginPostUniLoans(params = {}) {
        return this.request('uni/loans', ['private', 'margin'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginPostLeverageUserMarketSetting(params = {}) {
        return this.request('leverage/user_market_setting', ['private', 'margin'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginPostLoans(params = {}) {
        return this.request('loans', ['private', 'margin'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginPostMergedLoans(params = {}) {
        return this.request('merged_loans', ['private', 'margin'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginPostLoansLoanIdRepayment(params = {}) {
        return this.request('loans/{loan_id}/repayment', ['private', 'margin'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginPostCrossLoans(params = {}) {
        return this.request('cross/loans', ['private', 'margin'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginPostCrossRepayments(params = {}) {
        return this.request('cross/repayments', ['private', 'margin'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginPatchLoansLoanId(params = {}) {
        return this.request('loans/{loan_id}', ['private', 'margin'], 'PATCH', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginPatchLoanRecordsLoanRecordId(params = {}) {
        return this.request('loan_records/{loan_record_id}', ['private', 'margin'], 'PATCH', params, { 'cost': 1.3333333333333333 });
    }
    privateMarginDeleteLoansLoanId(params = {}) {
        return this.request('loans/{loan_id}', ['private', 'margin'], 'DELETE', params, { 'cost': 1.3333333333333333 });
    }
    privateFlash_swapGetOrders(params = {}) {
        return this.request('orders', ['private', 'flash_swap'], 'GET', params, { 'cost': 1 });
    }
    privateFlash_swapGetOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'flash_swap'], 'GET', params, { 'cost': 1 });
    }
    privateFlash_swapPostOrders(params = {}) {
        return this.request('orders', ['private', 'flash_swap'], 'POST', params, { 'cost': 1 });
    }
    privateFlash_swapPostOrdersPreview(params = {}) {
        return this.request('orders/preview', ['private', 'flash_swap'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesGetSettleAccounts(params = {}) {
        return this.request('{settle}/accounts', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleAccountBook(params = {}) {
        return this.request('{settle}/account_book', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettlePositions(params = {}) {
        return this.request('{settle}/positions', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettlePositionsContract(params = {}) {
        return this.request('{settle}/positions/{contract}', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleGetLeverageContract(params = {}) {
        return this.request('{settle}/get_leverage/{contract}', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleDualCompPositionsContract(params = {}) {
        return this.request('{settle}/dual_comp/positions/{contract}', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleOrders(params = {}) {
        return this.request('{settle}/orders', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleOrdersTimerange(params = {}) {
        return this.request('{settle}/orders_timerange', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleOrdersOrderId(params = {}) {
        return this.request('{settle}/orders/{order_id}', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleMyTrades(params = {}) {
        return this.request('{settle}/my_trades', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleMyTradesTimerange(params = {}) {
        return this.request('{settle}/my_trades_timerange', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettlePositionClose(params = {}) {
        return this.request('{settle}/position_close', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleLiquidates(params = {}) {
        return this.request('{settle}/liquidates', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleAutoDeleverages(params = {}) {
        return this.request('{settle}/auto_deleverages', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleFee(params = {}) {
        return this.request('{settle}/fee', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleRiskLimitTable(params = {}) {
        return this.request('{settle}/risk_limit_table', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettlePriceOrders(params = {}) {
        return this.request('{settle}/price_orders', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettlePriceOrdersOrderId(params = {}) {
        return this.request('{settle}/price_orders/{order_id}', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleAutoorderV1TrailList(params = {}) {
        return this.request('{settle}/autoorder/v1/trail/list', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleAutoorderV1TrailDetail(params = {}) {
        return this.request('{settle}/autoorder/v1/trail/detail', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleAutoorderV1TrailChangeLog(params = {}) {
        return this.request('{settle}/autoorder/v1/trail/change_log', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleAutoorderV1ChaseList(params = {}) {
        return this.request('{settle}/autoorder/v1/chase/list', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesGetSettleAutoorderV1ChaseDetail(params = {}) {
        return this.request('{settle}/autoorder/v1/chase/detail', ['private', 'futures'], 'GET', params, { 'cost': 1 });
    }
    privateFuturesPostSettlePositionsContractMargin(params = {}) {
        return this.request('{settle}/positions/{contract}/margin', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettlePositionsContractLeverage(params = {}) {
        return this.request('{settle}/positions/{contract}/leverage', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettlePositionsContractSetLeverage(params = {}) {
        return this.request('{settle}/positions/{contract}/set_leverage', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettlePositionsContractRiskLimit(params = {}) {
        return this.request('{settle}/positions/{contract}/risk_limit', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettlePositionsCrossMode(params = {}) {
        return this.request('{settle}/positions/cross_mode', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettleDualCompPositionsCrossMode(params = {}) {
        return this.request('{settle}/dual_comp/positions/cross_mode', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettleDualMode(params = {}) {
        return this.request('{settle}/dual_mode', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettleSetPositionMode(params = {}) {
        return this.request('{settle}/set_position_mode', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettleDualCompPositionsContractMargin(params = {}) {
        return this.request('{settle}/dual_comp/positions/{contract}/margin', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettleDualCompPositionsContractLeverage(params = {}) {
        return this.request('{settle}/dual_comp/positions/{contract}/leverage', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettleDualCompPositionsContractRiskLimit(params = {}) {
        return this.request('{settle}/dual_comp/positions/{contract}/risk_limit', ['private', 'futures'], 'POST', params, { 'cost': 1 });
    }
    privateFuturesPostSettleOrders(params = {}) {
        return this.request('{settle}/orders', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleBatchOrders(params = {}) {
        return this.request('{settle}/batch_orders', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleCountdownCancelAll(params = {}) {
        return this.request('{settle}/countdown_cancel_all', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleBatchCancelOrders(params = {}) {
        return this.request('{settle}/batch_cancel_orders', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleBatchAmendOrders(params = {}) {
        return this.request('{settle}/batch_amend_orders', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleBboOrders(params = {}) {
        return this.request('{settle}/bbo_orders', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettlePriceOrders(params = {}) {
        return this.request('{settle}/price_orders', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleAutoorderV1TrailCreate(params = {}) {
        return this.request('{settle}/autoorder/v1/trail/create', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleAutoorderV1TrailStop(params = {}) {
        return this.request('{settle}/autoorder/v1/trail/stop', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleAutoorderV1TrailStopAll(params = {}) {
        return this.request('{settle}/autoorder/v1/trail/stop_all', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleAutoorderV1TrailUpdate(params = {}) {
        return this.request('{settle}/autoorder/v1/trail/update', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleAutoorderV1ChaseCreate(params = {}) {
        return this.request('{settle}/autoorder/v1/chase/create', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleAutoorderV1ChaseStop(params = {}) {
        return this.request('{settle}/autoorder/v1/chase/stop', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPostSettleAutoorderV1ChaseStopAll(params = {}) {
        return this.request('{settle}/autoorder/v1/chase/stop_all', ['private', 'futures'], 'POST', params, { 'cost': 0.4 });
    }
    privateFuturesPutSettleOrdersOrderId(params = {}) {
        return this.request('{settle}/orders/{order_id}', ['private', 'futures'], 'PUT', params, { 'cost': 1 });
    }
    privateFuturesPutSettlePriceOrdersAmendOrderId(params = {}) {
        return this.request('{settle}/price_orders/amend/{order_id}', ['private', 'futures'], 'PUT', params, { 'cost': 1 });
    }
    privateFuturesPutSettlePriceOrdersOrderId(params = {}) {
        return this.request('{settle}/price_orders/{order_id}', ['private', 'futures'], 'PUT', params, { 'cost': 1 });
    }
    privateFuturesDeleteSettleOrders(params = {}) {
        return this.request('{settle}/orders', ['private', 'futures'], 'DELETE', params, { 'cost': 0.26666666666666666 });
    }
    privateFuturesDeleteSettleOrdersOrderId(params = {}) {
        return this.request('{settle}/orders/{order_id}', ['private', 'futures'], 'DELETE', params, { 'cost': 0.26666666666666666 });
    }
    privateFuturesDeleteSettlePriceOrders(params = {}) {
        return this.request('{settle}/price_orders', ['private', 'futures'], 'DELETE', params, { 'cost': 0.26666666666666666 });
    }
    privateFuturesDeleteSettlePriceOrdersOrderId(params = {}) {
        return this.request('{settle}/price_orders/{order_id}', ['private', 'futures'], 'DELETE', params, { 'cost': 0.26666666666666666 });
    }
    privateDeliveryGetSettleAccounts(params = {}) {
        return this.request('{settle}/accounts', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettleAccountBook(params = {}) {
        return this.request('{settle}/account_book', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettlePositions(params = {}) {
        return this.request('{settle}/positions', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettlePositionsContract(params = {}) {
        return this.request('{settle}/positions/{contract}', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettleOrders(params = {}) {
        return this.request('{settle}/orders', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettleOrdersOrderId(params = {}) {
        return this.request('{settle}/orders/{order_id}', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettleMyTrades(params = {}) {
        return this.request('{settle}/my_trades', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettlePositionClose(params = {}) {
        return this.request('{settle}/position_close', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettleLiquidates(params = {}) {
        return this.request('{settle}/liquidates', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettleSettlements(params = {}) {
        return this.request('{settle}/settlements', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettlePriceOrders(params = {}) {
        return this.request('{settle}/price_orders', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryGetSettlePriceOrdersOrderId(params = {}) {
        return this.request('{settle}/price_orders/{order_id}', ['private', 'delivery'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryPostSettlePositionsContractMargin(params = {}) {
        return this.request('{settle}/positions/{contract}/margin', ['private', 'delivery'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryPostSettlePositionsContractLeverage(params = {}) {
        return this.request('{settle}/positions/{contract}/leverage', ['private', 'delivery'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryPostSettlePositionsContractRiskLimit(params = {}) {
        return this.request('{settle}/positions/{contract}/risk_limit', ['private', 'delivery'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryPostSettleOrders(params = {}) {
        return this.request('{settle}/orders', ['private', 'delivery'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryPostSettlePriceOrders(params = {}) {
        return this.request('{settle}/price_orders', ['private', 'delivery'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryDeleteSettleOrders(params = {}) {
        return this.request('{settle}/orders', ['private', 'delivery'], 'DELETE', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryDeleteSettleOrdersOrderId(params = {}) {
        return this.request('{settle}/orders/{order_id}', ['private', 'delivery'], 'DELETE', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryDeleteSettlePriceOrders(params = {}) {
        return this.request('{settle}/price_orders', ['private', 'delivery'], 'DELETE', params, { 'cost': 1.3333333333333333 });
    }
    privateDeliveryDeleteSettlePriceOrdersOrderId(params = {}) {
        return this.request('{settle}/price_orders/{order_id}', ['private', 'delivery'], 'DELETE', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsGetMySettlements(params = {}) {
        return this.request('my_settlements', ['private', 'options'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsGetAccounts(params = {}) {
        return this.request('accounts', ['private', 'options'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsGetAccountBook(params = {}) {
        return this.request('account_book', ['private', 'options'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsGetPositions(params = {}) {
        return this.request('positions', ['private', 'options'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsGetPositionsContract(params = {}) {
        return this.request('positions/{contract}', ['private', 'options'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsGetPositionClose(params = {}) {
        return this.request('position_close', ['private', 'options'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsGetOrders(params = {}) {
        return this.request('orders', ['private', 'options'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsGetOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'options'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsGetMyTrades(params = {}) {
        return this.request('my_trades', ['private', 'options'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsGetMmp(params = {}) {
        return this.request('mmp', ['private', 'options'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsPostOrders(params = {}) {
        return this.request('orders', ['private', 'options'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsPostCountdownCancelAll(params = {}) {
        return this.request('countdown_cancel_all', ['private', 'options'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsPostMmp(params = {}) {
        return this.request('mmp', ['private', 'options'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsPostMmpReset(params = {}) {
        return this.request('mmp/reset', ['private', 'options'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsPutOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'options'], 'PUT', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsDeleteOrders(params = {}) {
        return this.request('orders', ['private', 'options'], 'DELETE', params, { 'cost': 1.3333333333333333 });
    }
    privateOptionsDeleteOrdersOrderId(params = {}) {
        return this.request('orders/{order_id}', ['private', 'options'], 'DELETE', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetUniLends(params = {}) {
        return this.request('uni/lends', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetUniLendRecords(params = {}) {
        return this.request('uni/lend_records', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetUniInterestsCurrency(params = {}) {
        return this.request('uni/interests/{currency}', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetUniInterestRecords(params = {}) {
        return this.request('uni/interest_records', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetUniInterestStatusCurrency(params = {}) {
        return this.request('uni/interest_status/{currency}', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetUniChart(params = {}) {
        return this.request('uni/chart', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetUniRate(params = {}) {
        return this.request('uni/rate', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetStakingEth2RateRecords(params = {}) {
        return this.request('staking/eth2/rate_records', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetDualOrders(params = {}) {
        return this.request('dual/orders', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetDualBalance(params = {}) {
        return this.request('dual/balance', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetStructuredOrders(params = {}) {
        return this.request('structured/orders', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetStakingCoins(params = {}) {
        return this.request('staking/coins', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetStakingOrderList(params = {}) {
        return this.request('staking/order_list', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetStakingAwardList(params = {}) {
        return this.request('staking/award_list', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetStakingAssets(params = {}) {
        return this.request('staking/assets', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetDualOrderRefundPreview(params = {}) {
        return this.request('dual/order-refund-preview', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetFixedTermUserLend(params = {}) {
        return this.request('fixed-term/user/lend', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetFixedTermUserHistory(params = {}) {
        return this.request('fixed-term/user/history', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetAutoinvestCoins(params = {}) {
        return this.request('autoinvest/coins', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetAutoinvestConfig(params = {}) {
        return this.request('autoinvest/config', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetAutoinvestOrders(params = {}) {
        return this.request('autoinvest/orders', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetAutoinvestPlansDetail(params = {}) {
        return this.request('autoinvest/plans/detail', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetAutoinvestPlansListInfo(params = {}) {
        return this.request('autoinvest/plans/list_info', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetAutoinvestPlansRecords(params = {}) {
        return this.request('autoinvest/plans/records', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetUniCurrencies(params = {}) {
        return this.request('uni/currencies', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnGetUniCurrenciesCurrency(params = {}) {
        return this.request('uni/currencies/{currency}', ['private', 'earn'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostUniLends(params = {}) {
        return this.request('uni/lends', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostStakingEth2Swap(params = {}) {
        return this.request('staking/eth2/swap', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostDualOrders(params = {}) {
        return this.request('dual/orders', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostStructuredOrders(params = {}) {
        return this.request('structured/orders', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostStakingSwap(params = {}) {
        return this.request('staking/swap', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostDualOrderRefund(params = {}) {
        return this.request('dual/order-refund', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostDualModifyOrderReinvest(params = {}) {
        return this.request('dual/modify-order-reinvest', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostFixedTermUserLend(params = {}) {
        return this.request('fixed-term/user/lend', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostFixedTermUserPreRedeem(params = {}) {
        return this.request('fixed-term/user/pre-redeem', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostAutoinvestMinInvestAmount(params = {}) {
        return this.request('autoinvest/min_invest_amount', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostAutoinvestPlansAddPosition(params = {}) {
        return this.request('autoinvest/plans/add_position', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostAutoinvestPlansCreate(params = {}) {
        return this.request('autoinvest/plans/create', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostAutoinvestPlansStop(params = {}) {
        return this.request('autoinvest/plans/stop', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPostAutoinvestPlansUpdate(params = {}) {
        return this.request('autoinvest/plans/update', ['private', 'earn'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPutUniInterestReinvest(params = {}) {
        return this.request('uni/interest_reinvest', ['private', 'earn'], 'PUT', params, { 'cost': 1.3333333333333333 });
    }
    privateEarnPatchUniLends(params = {}) {
        return this.request('uni/lends', ['private', 'earn'], 'PATCH', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetCollateralOrders(params = {}) {
        return this.request('collateral/orders', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetCollateralOrdersOrderId(params = {}) {
        return this.request('collateral/orders/{order_id}', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetCollateralRepayRecords(params = {}) {
        return this.request('collateral/repay_records', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetCollateralCollaterals(params = {}) {
        return this.request('collateral/collaterals', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetCollateralTotalAmount(params = {}) {
        return this.request('collateral/total_amount', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetCollateralLtv(params = {}) {
        return this.request('collateral/ltv', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetMultiCollateralOrders(params = {}) {
        return this.request('multi_collateral/orders', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetMultiCollateralOrdersOrderId(params = {}) {
        return this.request('multi_collateral/orders/{order_id}', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetMultiCollateralRepay(params = {}) {
        return this.request('multi_collateral/repay', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetMultiCollateralMortgage(params = {}) {
        return this.request('multi_collateral/mortgage', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetMultiCollateralCurrencyQuota(params = {}) {
        return this.request('multi_collateral/currency_quota', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetCollateralCurrencies(params = {}) {
        return this.request('collateral/currencies', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetMultiCollateralCurrencies(params = {}) {
        return this.request('multi_collateral/currencies', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetMultiCollateralLtv(params = {}) {
        return this.request('multi_collateral/ltv', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetMultiCollateralFixedRate(params = {}) {
        return this.request('multi_collateral/fixed_rate', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanGetMultiCollateralCurrentRate(params = {}) {
        return this.request('multi_collateral/current_rate', ['private', 'loan'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanPostCollateralOrders(params = {}) {
        return this.request('collateral/orders', ['private', 'loan'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanPostCollateralRepay(params = {}) {
        return this.request('collateral/repay', ['private', 'loan'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanPostCollateralCollaterals(params = {}) {
        return this.request('collateral/collaterals', ['private', 'loan'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanPostMultiCollateralOrders(params = {}) {
        return this.request('multi_collateral/orders', ['private', 'loan'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanPostMultiCollateralRepay(params = {}) {
        return this.request('multi_collateral/repay', ['private', 'loan'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateLoanPostMultiCollateralMortgage(params = {}) {
        return this.request('multi_collateral/mortgage', ['private', 'loan'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountGetDetail(params = {}) {
        return this.request('detail', ['private', 'account'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountGetMainKeys(params = {}) {
        return this.request('main_keys', ['private', 'account'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountGetRateLimit(params = {}) {
        return this.request('rate_limit', ['private', 'account'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountGetStpGroups(params = {}) {
        return this.request('stp_groups', ['private', 'account'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountGetStpGroupsStpIdUsers(params = {}) {
        return this.request('stp_groups/{stp_id}/users', ['private', 'account'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountGetStpGroupsDebitFee(params = {}) {
        return this.request('stp_groups/debit_fee', ['private', 'account'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountGetDebitFee(params = {}) {
        return this.request('debit_fee', ['private', 'account'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountPostStpGroups(params = {}) {
        return this.request('stp_groups', ['private', 'account'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountPostStpGroupsStpIdUsers(params = {}) {
        return this.request('stp_groups/{stp_id}/users', ['private', 'account'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountPostDebitFee(params = {}) {
        return this.request('debit_fee', ['private', 'account'], 'POST', params, { 'cost': 1.3333333333333333 });
    }
    privateAccountDeleteStpGroupsStpIdUsers(params = {}) {
        return this.request('stp_groups/{stp_id}/users', ['private', 'account'], 'DELETE', params, { 'cost': 1.3333333333333333 });
    }
    privateRebateGetAgencyTransactionHistory(params = {}) {
        return this.request('agency/transaction_history', ['private', 'rebate'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateRebateGetAgencyCommissionHistory(params = {}) {
        return this.request('agency/commission_history', ['private', 'rebate'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateRebateGetPartnerTransactionHistory(params = {}) {
        return this.request('partner/transaction_history', ['private', 'rebate'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateRebateGetPartnerCommissionHistory(params = {}) {
        return this.request('partner/commission_history', ['private', 'rebate'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateRebateGetPartnerSubList(params = {}) {
        return this.request('partner/sub_list', ['private', 'rebate'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateRebateGetBrokerCommissionHistory(params = {}) {
        return this.request('broker/commission_history', ['private', 'rebate'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateRebateGetBrokerTransactionHistory(params = {}) {
        return this.request('broker/transaction_history', ['private', 'rebate'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateRebateGetUserInfo(params = {}) {
        return this.request('user/info', ['private', 'rebate'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateRebateGetUserSubRelation(params = {}) {
        return this.request('user/sub_relation', ['private', 'rebate'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateRebateGetPartnerDataAggregated(params = {}) {
        return this.request('partner/data/aggregated', ['private', 'rebate'], 'GET', params, { 'cost': 1.3333333333333333 });
    }
    privateOtcGetGetUserDefBank(params = {}) {
        return this.request('get_user_def_bank', ['private', 'otc'], 'GET', params, { 'cost': 1 });
    }
    privateOtcGetOrderList(params = {}) {
        return this.request('order/list', ['private', 'otc'], 'GET', params, { 'cost': 1 });
    }
    privateOtcGetStableCoinOrderDetail(params = {}) {
        return this.request('stable_coin/order/detail', ['private', 'otc'], 'GET', params, { 'cost': 1 });
    }
    privateOtcGetStableCoinOrderList(params = {}) {
        return this.request('stable_coin/order/list', ['private', 'otc'], 'GET', params, { 'cost': 1 });
    }
    privateOtcGetOrderDetail(params = {}) {
        return this.request('order/detail', ['private', 'otc'], 'GET', params, { 'cost': 1 });
    }
    privateOtcGetBankList(params = {}) {
        return this.request('bank/list', ['private', 'otc'], 'GET', params, { 'cost': 1 });
    }
    privateOtcGetBankBankSupplementChecklist(params = {}) {
        return this.request('bank/bank_supplement_checklist', ['private', 'otc'], 'GET', params, { 'cost': 1 });
    }
    privateOtcPostQuote(params = {}) {
        return this.request('quote', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
    privateOtcPostOrderCreate(params = {}) {
        return this.request('order/create', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
    privateOtcPostStableCoinOrderCreate(params = {}) {
        return this.request('stable_coin/order/create', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
    privateOtcPostOrderPaid(params = {}) {
        return this.request('order/paid', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
    privateOtcPostOrderCancel(params = {}) {
        return this.request('order/cancel', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
    privateOtcPostBankCreate(params = {}) {
        return this.request('bank/create', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
    privateOtcPostBankDelete(params = {}) {
        return this.request('bank/delete', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
    privateOtcPostBankSetDefault(params = {}) {
        return this.request('bank/set_default', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
    privateOtcPostBankPersonalBankSupplement(params = {}) {
        return this.request('bank/personal/bank_supplement', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
    privateOtcPostBankEnterpriseBankSupplement(params = {}) {
        return this.request('bank/enterprise/bank_supplement', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
    privateOtcPostUploadPreUpload(params = {}) {
        return this.request('upload/pre_upload', ['private', 'otc'], 'POST', params, { 'cost': 1 });
    }
}

exports["default"] = Exchange;
