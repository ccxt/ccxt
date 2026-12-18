import assert from 'node:assert/strict';
import fs from 'node:fs';
import { basename, join, resolve } from 'node:path';
import ansi from 'ansicolor';
import log from 'ololog';
import errorHierarchy from '../js/src/base/errorHierarchy.js';
import { checkCreateFolder, createFolderRecursively, overwriteFile } from './fsLocal.js';
import { assertNoForbiddenHelpers, FORBIDDEN_HELPERS_BY_LANG } from './ir/forbiddenHelpers.js';
import { createInMemoryIRProgram, createIRProgram, lowerSourceFile } from './ir/index.js';
import { CSharpPrinter, invalidateBaseContracts } from './ir/printers/csharp.js';
import { CSharpBasePrinter } from './ir/printers/csharp/basePrinter.js';
import { CSharpTestPrinter, type CSharpTestMode } from './ir/printers/csharp/testPrinter.js';
import { filterDirtyExchangeFiles, isMainEntry, skipUpToDateStage, testStageInputs } from './transpile.js';

ansi.nice;

const exchanges = JSON.parse(fs.readFileSync('./exchanges.json', 'utf8'));
const exchangeIds: string[] = exchanges.ids;
const wsIds: string[] = exchanges.ws || [];
const predictionIds: string[] = exchanges.prediction || [];
const predictionWsIds: string[] = exchanges.predictionWs || [];
const metaUrl = import.meta.url;
let shouldTranspileTests = true;

const CSHARP_FORBIDDEN_HELPERS = new Set(FORBIDDEN_HELPERS_BY_LANG.csharp);

function isCSharpGeneratedLibraryPath(filePath: string): boolean {
    const norm = filePath.replace(/\\/g, '/');
    return /(?:^|\/)cs\/ccxt\/.+\.cs$/.test(norm) && !/(?:^|\/)cs\/tests\//.test(norm) && !/(?:^|\/)cs\/ccxt\/static\//.test(norm);
}

function overwriteFileAndFolder(filePath: string, content: string): void {
    if (!fs.existsSync(filePath)) {
        checkCreateFolder(filePath);
    }
    if (isCSharpGeneratedLibraryPath(filePath)) {
        assertNoForbiddenHelpers(content, 'csharp', CSHARP_FORBIDDEN_HELPERS, filePath);
    }
    overwriteFile(filePath, content);
}

const GLOBAL_WRAPPER_FILE = './cs/ccxt/base/Exchange.Wrappers.cs';
const GLOBAL_TRADING_WRAPPER_FILE = './cs/ccxt/base/Exchange.TradingWrappers.cs';
const BASE_TRADING_METHODS_FILE = './cs/ccxt/base/Exchange.TradingMethods.cs';
const EXCHANGE_WRAPPER_FOLDER = './cs/ccxt/wrappers/';
const WS_CLASS_ALIAS_FILE = './cs/ccxt/ws/Exchange.WsAliases.cs';
const PREDICTION_CLASS_ALIAS_FILE = './cs/ccxt/base/Exchange.PredictionAliases.cs';
const PREDICTION_WS_CLASS_ALIAS_FILE = './cs/ccxt/base/Exchange.PredictionWsAliases.cs';
const ERRORS_FILE = './cs/ccxt/base/Exchange.Errors.cs';
const BASE_METHODS_FILE = './cs/ccxt/base/Exchange.BaseMethods.cs';
const BASE_IR_INPUTS = [
    './ts/src/base/types.ts', './build/csharpTranspiler.ts', './build/ir/lower.ts',
    './build/ir/printers/csharp.ts', './build/ir/printers/csharp/basePrinter.ts', './build/ir/printers/csharp/baseSignatures.ts',
];
const EXCHANGES_FOLDER = './cs/ccxt/exchanges/';
const EXCHANGES_WS_FOLDER = './cs/ccxt/exchanges/pro/';
const EXCHANGES_PREDICTION_FOLDER = './cs/ccxt/exchanges/prediction/';
const EXCHANGE_PREDICTION_WRAPPER_FOLDER = './cs/ccxt/wrappers/prediction/';
const EXCHANGES_PREDICTION_WS_FOLDER = './cs/ccxt/exchanges/prediction/pro/';
const BASE_TESTS_FOLDER = './cs/tests/Generated/Base';
const BASE_TESTS_FILE = './cs/tests/Generated/TestMethods.cs';
const EXCHANGE_BASE_FOLDER = './cs/tests/Generated/Exchange/Base/';
const EXCHANGE_GENERATED_FOLDER = './cs/tests/Generated/Exchange/';

const OHLCV_DICT_TYPE = 'Dictionary<string, Dictionary<string, List<OHLCV>>>';

const TYPED_CORES: Record<string, string> = {
    'cancelAllContractOrders': 'List<Order>',
    'cancelAllOrders': 'List<Order>',
    'cancelAllOrdersAfter': 'Dictionary<string, object>',
    'cancelAllOrdersWs': 'List<Order>',
    'cancelAllSpotOrders': 'List<Order>',
    'cancelAllUtaOrders': 'List<Order>',
    'cancelContractOrder': 'Order',
    'cancelOrder': 'Order',
    'cancelOrderWithClientOrderId': 'Order',
    'cancelOrderWs': 'Order',
    // okx#cancelOrders omits request-only keys (clientOrderId[], trigger, …) before parseOrders
    'cancelOrders': 'List<Order>',
    'cancelOrdersForSymbols': 'List<Order>',
    'cancelOrdersWithClientOrderIds': 'List<Order>',
    'cancelOrdersWs': 'List<Order>',
    'cancelSpotOrder': 'Order',
    'cancelTwapOrder': 'Order',
    'cancelUnifiedOrder': 'Order',
    'cancelUtaOrder': 'Order',
    'cancelUtaOrders': 'List<Order>',
    'closeAllPositions': 'List<Position>',
    'closePosition': 'Order',
    'createAmmOrder': 'PredictionOrder',
    'createApiKey': 'Dictionary<string, object>',
    'createContractOrder': 'Order',
    'createContractOrders': 'List<Order>',
    'createConvertTrade': 'Conversion',
    'createDepositAddress': 'DepositAddress',
    'createExtendedOrderRequest': 'Dictionary<string, object>',
    'createGiftCode': 'Dictionary<string, object>',
    'createLimitBuyOrder': 'Order',
    'createLimitBuyOrderWs': 'Order',
    'createLimitOrder': 'Order',
    'createLimitOrderWs': 'Order',
    'createLimitSellOrder': 'Order',
    'createLimitSellOrderWs': 'Order',
    'createMarketBuyOrder': 'Order',
    'createMarketBuyOrderWithCost': 'Order',
    'createMarketBuyOrderWs': 'Order',
    'createMarketOrder': 'Order',
    'createMarketOrderWithCost': 'Order',
    'createMarketOrderWithCostWs': 'Order',
    'createMarketOrderWs': 'Order',
    'createMarketSellOrder': 'Order',
    'createMarketSellOrderWithCost': 'Order',
    'createMarketSellOrderWs': 'Order',
    'createOrder': 'Order',
    'createOrderWithTakeProfitAndStopLoss': 'Order',
    'createOrderWithTakeProfitAndStopLossWs': 'Order',
    'createOrderWs': 'Order',
    'createOrderbookOrder': 'PredictionOrder',
    'createOrDeriveApiKey': 'Dictionary<string, object>',
    'createOrders': 'List<Order>',
    'createOrdersWs': 'List<Order>',
    'createPostOnlyOrder': 'Order',
    'createPostOnlyOrderWs': 'Order',
    'createReduceOnlyOrder': 'Order',
    'createReduceOnlyOrderWs': 'Order',
    'createSubAccount': 'Dictionary<string, object>',
    'createSpotOrder': 'Order',
    'createSpotOrders': 'List<Order>',
    'createStopLimitOrder': 'Order',
    'createStopLimitOrderWs': 'Order',
    'createStopLossOrder': 'Order',
    'createStopLossOrderWs': 'Order',
    'createStopMarketOrder': 'Order',
    'createStopMarketOrderWs': 'Order',
    'createStopOrder': 'Order',
    'createStopOrderWs': 'Order',
    'createSwapOrder': 'Order',
    'createTakeProfitOrder': 'Order',
    'createTakeProfitOrderWs': 'Order',
    'createTrailingAmountOrder': 'Order',
    'createTrailingAmountOrderWs': 'Order',
    'createTrailingPercentOrder': 'Order',
    'createTrailingPercentOrderWs': 'Order',
    'createTriggerOrder': 'Order',
    'createTriggerOrderWs': 'Order',
    'createTwapOrder': 'Order',
    'createUtaOrder': 'Order',
    'createUtaOrders': 'List<Order>',
    'createVault': 'Dictionary<string, object>',
    'editContractOrder': 'Order',
    'editLimitBuyOrder': 'Order',
    'editLimitOrder': 'Order',
    'editLimitSellOrder': 'Order',
    'editOrder': 'Order',
    'editOrderWithClientOrderId': 'Order',
    'editOrderWs': 'Order',
    'editOrders': 'List<Order>',
    'editSpotOrder': 'Order',
    'fetchADLRank': 'ADL',
    'fetchAccount': 'Account',
    // htx: every path is safeString(...) — the params override is stringified in TS too
    'fetchAccountIdByType': 'string',
    'fetchAccountPositions': 'List<Position>',
    'fetchAccounts': 'List<Account>',
    'fetchAccountSettings': 'Dictionary<string, object>',
    'fetchAccountsV2': 'List<Account>',
    'fetchAccountsV3': 'List<Account>',
    // parseAllGreeks() ends in filterByArray(results, 'symbol', symbols), whose `indexed` parameter defaults to TRUE, so the runtime value is a symbol-keyed dict, not the Greeks[] the...
    'fetchAllGreeks': 'AllGreeks',
    'fetchAmmOrders': 'List<PredictionOrder>',
    'fetchApiKey': 'Dictionary<string, object>',
    'fetchApiKeys': 'Dictionary<string, object>',
    // container families (Balances, Tickers, ...): consuming sites go through the reverse From* helper (typeCores); setLeverage stays untyped (typing it would drop venue keys from the...
    'fetchBalance': 'Balances',
    'fetchBalanceWs': 'Balances',
    'fetchBidsAsks': 'Tickers',
    'fetchBorrowRate': 'Dictionary<string, object>',
    'fetchBorrowRateHistories': 'Dictionary<string, IList<object>>',
    'fetchBorrowRateHistory': 'List<Dictionary<string, object>>',
    'fetchBuilderApprovals': 'List<Dictionary<string, object>>',
    'fetchContractBalance': 'Balances',
    'fetchContractTickers': 'Tickers',
    'fetchCrossBorrowRates': 'CrossBorrowRates',
    'fetchCurrenciesFromCache': 'Dictionary<string, object>',
    // gemini: parseCurrencies dict, or `{}` when the web scrape is empty. Currencies is reversible and Currency already has the extra bag, so the struct is lossless.
    'fetchCurrenciesFromWeb': 'Currencies',
    'fetchCurrency': 'Dictionary<string, object>',
    'fetchCurrencyById': 'Dictionary<string, object>',
    'fetchDepositMethodId': 'Dictionary<string, object>',
    'fetchDepositMethodIds': 'List<Dictionary<string, object>>',
    'fetchDepositWithdrawFees': 'DepositWithdrawFees',
    'fetchDydxAccount': 'Dictionary<string, object>',
    'fetchFundingIntervals': 'FundingRates',
    'fetchFundingLimits': 'Dictionary<string, object>',
    'fetchFundingRates': 'FundingRates',
    'fetchIsolatedBorrowRates': 'IsolatedBorrowRates',
    'fetchLatestBlockHeight': 'Int64',
    'fetchLeverages': 'Leverages',
    'fetchMarginModes': 'MarginModes',
    'fetchMarkPrices': 'Tickers',
    'fetchMarketsByTypeAndSubType': 'List<MarketInterface>',
    'fetchMarketsFromAPI': 'List<MarketInterface>',
    'fetchMarketsFromWeb': 'List<MarketInterface>',
    // bitstamp: publicGetMarkets returns a list of market dicts (cached). The previous Dictionary wrapper was a runtime InvalidCastException.
    'fetchMarketsFromCache': 'List<Dictionary<string, object>>',
    // kraken: privatePostDepositMethods['result'] is a list of method dicts.
    'fetchDepositMethods': 'List<Dictionary<string, object>>',
    // mexc: both spot and (after wrapping the swap asset list) swap return an account dict with a `balances` array.
    'fetchAccountHelper': 'Dictionary<string, object>',
    'fetchMarketsV1': 'List<MarketInterface>',
    'fetchMyDustTrades': 'List<Trade>',
    'fetchNetworkDepositAddress': 'Dictionary<string, object>',
    'fetchOpenInterests': 'OpenInterests',
    'fetchOrderBooks': 'OrderBooks',
    'fetchOutcome': 'Dictionary<string, object>',
    'fetchPaymentMethods': 'List<Dictionary<string, object>>',
    'fetchPortfolioDetails': 'List<Dictionary<string, object>>',
    'fetchPrivateDepositWithdrawFees': 'Dictionary<string, object>',
    'fetchPrivateTradingFee': 'Dictionary<string, object>',
    'fetchPrivateTransactionFees': 'Dictionary<string, object>',
    'fetchPublicDepositWithdrawFees': 'Dictionary<string, object>',
    'fetchPublicTradingFee': 'Dictionary<string, object>',
    'fetchPublicTransactionFees': 'Dictionary<string, object>',
    'fetchSpotTickers': 'Tickers',
    'fetchSwapAndFutureMarkets': 'List<MarketInterface>',
    'fetchTickers': 'Tickers',
    'fetchTickersV2': 'Tickers',
    'fetchTickersV3': 'Tickers',
    'fetchTickersWs': 'Tickers',
    'fetchBorrowInterest': 'List<BorrowInterest>',
    'fetchCanceledAndClosedOrders': 'List<Order>',
    'fetchCanceledOrders': 'List<Order>',
    'fetchClosedContractOrders': 'List<Order>',
    'fetchClosedOrder': 'Order',
    'fetchClosedOrders': 'List<Order>',
    'fetchClosedOrdersWs': 'List<Order>',
    'fetchClosedSpotOrders': 'List<Order>',
    'fetchContractDepositAddress': 'DepositAddress',
    'fetchContractDeposits': 'List<Transaction>',
    'fetchContractMarkets': 'List<MarketInterface>',
    'fetchContractOHLCV': 'List<OHLCV>',
    'fetchContractOrder': 'Order',
    'fetchContractOrders': 'List<Order>',
    'fetchContractOrdersByStatus': 'List<Order>',
    'fetchContractWithdrawals': 'List<Transaction>',
    'fetchConvertCurrencies': 'Currencies',
    'fetchConvertQuote': 'Conversion',
    'fetchConvertTrade': 'Conversion',
    'fetchConvertTradeHistory': 'List<Conversion>',
    'fetchCrossBorrowRate': 'CrossBorrowRate',
    'fetchDefaultMarkets': 'List<MarketInterface>',
    'fetchDeposit': 'Transaction',
    'fetchDepositAddress': 'DepositAddress',
    // parseDepositAddresses(indexed=true) returns a network-keyed dict on every venue; the old List<DepositAddress> wrapper was a shape lie that threw at runtime
    'fetchDepositAddressesByNetwork': 'DepositAddresses',
    'fetchDepositAddressDefault': 'DepositAddress',
    'fetchDepositAddressSupplement': 'DepositAddress',
    'fetchDepositAddresses': 'List<DepositAddress>',
    // fetchDepositAddressesByNetwork stays untyped: indexed parseDepositAddresses() returns a dict
    'fetchDepositWithdrawFee': 'DepositWithdrawFee',
    'fetchDeposits': 'List<Transaction>',
    'fetchDepositsOrWithdrawalsHelper': 'List<Transaction>',
    'fetchDepositsWithdrawals': 'List<Transaction>',
    'fetchDepositsWs': 'List<Transaction>',
    'fetchDerivativesMarketLeverageTiers': 'List<LeverageTier>',
    'fetchDerivativesOpenInterestHistory': 'List<OpenInterest>',
    'fetchExtendedAccount': 'Dictionary<string, object>',
    'fetchFreeBalance': 'Balance',
    'fetchFundingHistory': 'List<FundingHistory>',
    'fetchFundingInterval': 'FundingRate',
    'fetchFundingRate': 'FundingRate',
    'fetchFundingRateHistory': 'List<FundingRateHistory>',
    'fetchFutureMarkets': 'List<MarketInterface>',
    'fetchGreeks': 'Greeks',
    'fetchHip3Markets': 'List<MarketInterface>',
    'fetchIndexOHLCV': 'List<OHLCV>',
    'fetchInverseSwapMarkets': 'List<MarketInterface>',
    'fetchIsolatedBorrowRate': 'IsolatedBorrowRate',
    'fetchLastPrices': 'LastPrices',
    'fetchLedger': 'List<LedgerEntry>',
    'fetchLedgerByEntries': 'List<LedgerEntry>',
    'fetchLedgerEntriesByIds': 'List<LedgerEntry>',
    'fetchLedgerEntry': 'LedgerEntry',
    'fetchLeverage': 'Leverage',
    // parseLeverageTiers returns a symbol-keyed dict with NO top-level `info`; the struct ctor splats it (Helper.GetInfo yields null), so FromLeverageTiers inverts it exactly — the co...
    'fetchLeverageTiers': 'LeverageTiers',
    'fetchLiquidations': 'List<Liquidation>',
    'fetchLongShortRatio': 'LongShortRatio',
    'fetchLongShortRatioHistory': 'List<LongShortRatio>',
    'fetchMarginAdjustmentHistory': 'List<MarginModification>',
    'fetchMarginMode': 'MarginMode',
    'fetchMarket': 'MarketInterface',
    'fetchMarketById': 'MarketInterface',
    'fetchMarkOHLCV': 'List<OHLCV>',
    'fetchMarkPrice': 'Ticker',
    'fetchMarketLeverageTiers': 'List<LeverageTier>',
    'fetchMarkets': 'List<MarketInterface>',
    'fetchMarketsByType': 'List<MarketInterface>',
    'fetchMarketsV2': 'List<MarketInterface>',
    'fetchMarketsV3': 'List<MarketInterface>',
    'fetchMarketsWs': 'List<MarketInterface>',
    'fetchMyBuys': 'List<Trade>',
    'fetchMyContractTrades': 'List<Trade>',
    'fetchMyLiquidations': 'List<Liquidation>',
    'fetchMySells': 'List<Trade>',
    'fetchMySpotTrades': 'List<Trade>',
    'fetchMyTrades': 'List<Trade>',
    'fetchMyTradesWs': 'List<Trade>',
    'fetchMyUtaTrades': 'List<Trade>',
    'fetchMySettlementHistory': 'List<Dictionary<string, object>>',
    'fetchOHLCV': 'List<OHLCV>',
    'fetchOHLCVWs': 'List<OHLCV>',
    'fetchL2OrderBook': 'OrderBook',
    'fetchL3OrderBook': 'OrderBookL3',
    'fetchNonce': 'Int64',
    'fetchOpenInterest': 'OpenInterest',
    'fetchOpenInterestHistory': 'List<OpenInterest>',
    'fetchOpenOrder': 'Order',
    'fetchOpenOrders': 'List<Order>',
    'fetchOpenOrdersV1': 'List<Order>',
    'fetchOpenOrdersV2': 'List<Order>',
    'fetchOpenOrdersWs': 'List<Order>',
    'fetchOpenSpotOrders': 'List<Order>',
    'fetchOpenSwapOrders': 'List<Order>',
    'fetchOption': 'Option',
    'fetchOptionChain': 'OptionChain',
    'fetchOptionMarkets': 'List<MarketInterface>',
    'fetchOptionUnderlyings': 'List<string>',
    'fetchOptionOHLCV': 'List<OHLCV>',
    'fetchOptionPositions': 'List<Position>',
    'fetchOrder': 'Order',
    'fetchOrderBook': 'OrderBook',
    'fetchOrderBookWs': 'OrderBook',
    'fetchOrderStatus': 'string',
    'fetchOrderClassic': 'Order',
    'fetchOrderDefault': 'Order',
    'fetchOrderSupplement': 'Order',
    'fetchOrderTrades': 'List<Trade>',
    'fetchOrderWithClientOrderId': 'Order',
    'fetchOrderWs': 'Order',
    'fetchOrders': 'List<Order>',
    'fetchOrdersByIds': 'List<Order>',
    'fetchOrdersByState': 'List<Order>',
    'fetchOrdersByStates': 'List<Order>',
    'fetchOrdersByStatus': 'List<Order>',
    'fetchOrdersByStatusWs': 'List<Order>',
    'fetchOrdersByType': 'List<Order>',
    'fetchOrdersClassic': 'List<Order>',
    'fetchOrdersWithMethod': 'List<Order>',
    'fetchOrdersWs': 'List<Order>',
    'fetchOutcomes': 'Dictionary<string, object>',
    'fetchPartialBalance': 'Balance',
    'fetchPortfolios': 'List<Account>',
    'fetchPosition': 'Position',
    'fetchPositionADLRank': 'ADL',
    'fetchPositionHistory': 'List<Position>',
    'fetchPositionMode': 'PositionModeInfo',
    'fetchPositionWs': 'List<Position>',
    'fetchPositions': 'List<Position>',
    'fetchPositionsADLRank': 'List<ADL>',
    'fetchPositionsForSymbol': 'List<Position>',
    'fetchPositionsForSymbolWs': 'List<Position>',
    'fetchPositionsHistory': 'List<Position>',
    'fetchPositionsRisk': 'List<Position>',
    'fetchPositionsWs': 'List<Position>',
    'fetchPremiumIndexOHLCV': 'List<OHLCV>',
    'fetchRestOrderBookSafe': 'OrderBook',
    'fetchSettlementHistory': 'List<Dictionary<string, object>>',
    'fetchSettlements': 'List<PredictionSettlement>',
    'fetchSpotMarkets': 'List<MarketInterface>',
    'fetchSpotOHLCV': 'List<OHLCV>',
    'fetchSpotOrder': 'Order',
    'fetchSpotOrderTrades': 'List<Trade>',
    'fetchSpotOrders': 'List<Order>',
    'fetchSpotOrdersByStates': 'List<Order>',
    'fetchSpotOrdersByStatus': 'List<Order>',
    'fetchStatus': 'Status',
    'fetchSwapMarkets': 'List<MarketInterface>',
    'fetchTicker': 'Ticker',
    'fetchTicker2': 'Ticker',
    'fetchTickerV1': 'Ticker',
    'fetchTickerV1AndV2': 'Ticker',
    'fetchTickerV2': 'Ticker',
    'fetchTickerV3': 'Ticker',
    'fetchTickerWs': 'Ticker',
    'fetchTime': 'Int64',
    'fetchTotalBalance': 'Balance',
    'fetchTrades': 'List<Trade>',
    'fetchTradesWs': 'List<Trade>',
    'fetchTradingFee': 'TradingFeeInterface',
    // TradingFeeInterface.tiers (ts/src/base/types.ts) carries the cryptomus/onetrading volume-tier schedule, so the TradingFees struct is now lossless for every venue.
    'fetchTradingFees': 'TradingFees',
    'fetchPrivateTradingFees': 'TradingFees',
    'fetchPublicTradingFees': 'TradingFees',
    'fetchQuote': 'Dictionary<string, object>',
    'fetchRawEventByTicker': 'Dictionary<string, object>',
    'fetchRawMarketById': 'Dictionary<string, object>',
    'fetchRawQuestionById': 'Dictionary<string, object>',
    'fetchRawTopicDetail': 'Dictionary<string, object>',
    'fetchTradeQuote': 'Dictionary<string, object>',
    'fetchTradingFeesWs': 'TradingFees',
    'fetchTradingLimits': 'Dictionary<string, object>',
    'fetchTradingLimitsById': 'Dictionary<string, object>',
    'fetchTransactionFee': 'Dictionary<string, object>',
    'fetchTransactionFees': 'Dictionary<string, object>',
    'fetchTransactions': 'List<Transaction>',
    'fetchTransactionsByType': 'List<Transaction>',
    // fetchTransactionsHelper stays untyped: dydx runs filterBy() over its result (VENUE_TYPED_CORES)
    'fetchTransactionsWithMethod': 'List<Transaction>',
    'fetchTransfer': 'TransferEntry',
    'fetchTransfers': 'List<TransferEntry>',
    'fetchUSDTMarkets': 'List<MarketInterface>',
    'fetchUnderlyingAssets': 'List<string>',
    'fetchUTAMarkets': 'List<MarketInterface>',
    'fetchUtaMarkets': 'List<MarketInterface>',
    'fetchUTAOHLCV': 'List<OHLCV>',
    'fetchUnifiedOrder': 'Order',
    'fetchUsedBalance': 'Balance',
    'fetchUtaBalance': 'Balances',
    'fetchUtaCanceledAndClosedOrders': 'List<Order>',
    'fetchUtaOrder': 'Order',
    'fetchUtaOrdersByStatus': 'List<Order>',
    'fetchVolatilityHistory': 'List<Dictionary<string, object>>',
    'fetchWallet': 'Dictionary<string, object>',
    'fetchWithdrawAddresses': 'List<DepositAddress>',
    'fetchWithdrawal': 'Transaction',
    'fetchWithdrawals': 'List<Transaction>',
    'fetchWithdrawalsWs': 'List<Transaction>',
    'fetchWithdrawalWhitelist': 'List<Dictionary<string, object>>',
    'setLeverage': 'Dictionary<string, object>',
    'setMargin': 'MarginModification',
    'setMarginMode': 'Dictionary<string, object>',
    'setPositionMode': 'Dictionary<string, object>',
    'transfer': 'TransferEntry',
    'transferBetweenMainAndSubAccount': 'TransferEntry',
    'transferBetweenSubAccounts': 'TransferEntry',
    'transferClassic': 'TransferEntry',
    'transferIn': 'TransferEntry',
    'transferOut': 'TransferEntry',
    'transferUta': 'TransferEntry',
    // watch* cores: To* materialises the snapshot the wrapper produced; names with consuming call sites (watchTickers, watchOHLCVForSymbols, watchMarkPrices, watchFundingRates) or a c...
    'watchBalance': 'Balances',
    'watchBidsAsks': 'Tickers',
    'watchFundingRate': 'FundingRate',
    'watchFundingRatesForSymbols': 'FundingRates',
    'watchLiquidations': 'List<Liquidation>',
    'watchLiquidationsForSymbols': 'List<Liquidation>',
    'watchMarkPrice': 'Ticker',
    'watchMyLiquidations': 'List<Liquidation>',
    'watchMyLiquidationsForSymbols': 'List<Liquidation>',
    'watchMyTrades': 'List<Trade>',
    'watchMyTradesForSymbols': 'List<Trade>',
    'watchOHLCV': 'List<OHLCV>',
    'watchOHLCVForSymbols': OHLCV_DICT_TYPE,
    'watchOrders': 'List<Order>',
    'watchOrdersForSymbols': 'List<Order>',
    'watchPosition': 'Position',
    'watchPositionForSymbols': 'List<Position>',
    'watchPositions': 'List<Position>',
    'watchTicker': 'Ticker',
    'watchTrades': 'List<Trade>',
    'watchTradesForSymbols': 'List<Trade>',
    'watchUtaTickers': 'Tickers',
    'withdraw': 'Transaction',
    'withdrawWs': 'Transaction',
    // the ws container families below snapshot the live cache exactly as the wrapper's `new Tickers(res)` / `new FundingRates(res)` did: the ctor re-materialises every row into a fres...
    'watchTickers': 'Tickers',
    'watchMarkPrices': 'Tickers',
    'watchFundingRates': 'FundingRates',
};
// watch* cores whose public shape is a SNAPSHOT of a live ws structure rather than a re-materialised unified struct. `.Copy()` is load-bearing: without it the caller holds the liv...
const SNAPSHOT_CORES: Record<string, { type: string; helper: string; predictionType?: string; predictionHelper?: string }> = {
    'watchOrderBook': { 'type': 'ccxt.pro.IOrderBook', 'helper': 'ccxt.BaseExchange.ToOrderBookSnapshot', 'predictionType': 'ccxt.PredictionOrderBook', 'predictionHelper': 'ccxt.BaseExchange.ToPredictionOrderBookSnapshot', },
    'watchOrderBookForSymbols': { 'type': 'ccxt.pro.IOrderBook', 'helper': 'ccxt.BaseExchange.ToOrderBookSnapshot', },
};
const PREDICTION_TYPED_CORES: Record<string, string> = {
    'cancelAllOrders': 'List<PredictionOrder>',
    'cancelOrder': 'PredictionOrder',
    'cancelOrders': 'List<PredictionOrder>',
    'createMarketBuyOrderWithCost': 'PredictionOrder',
    'createMarketOrderWithCost': 'PredictionOrder',
    'createMarketSellOrderWithCost': 'PredictionOrder',
    'createOrder': 'PredictionOrder',
    'createOrders': 'List<PredictionOrder>',
    'editOrder': 'PredictionOrder',
    'fetchAccounts': 'List<Account>',
    'fetchCanceledOrders': 'List<PredictionOrder>',
    'fetchClosedOrders': 'List<PredictionOrder>',
    // fetchEvent/fetchEvents/fetchEventsByQuery: the nested PredictionMarket carries the unified market-interface keys (base/quote/precision/limits/...) in its `extra` bag, which From...
    'fetchEvent': 'PredictionEvent',
    'fetchEvents': 'List<PredictionEvent>',
    'fetchEventsByQuery': 'List<Dictionary<string, object>>',
    // venue-internal raw-page helpers: each returns one locally-built list of API rows and every consumer reads it through getArrayLength/getValue/safeList/promiseAll
    'fetchRawActiveMarkets': 'List<Dictionary<string, object>>',
    'fetchRawEventsBySearch': 'List<Dictionary<string, object>>',
    'fetchRawEventsList': 'List<Dictionary<string, object>>',
    'fetchRawMarketsBySearch': 'List<Dictionary<string, object>>',
    'fetchRawMarketsByTags': 'List<Dictionary<string, object>>',
    'fetchRawMarketsList': 'List<Dictionary<string, object>>',
    'fetchRawQuestionsBySearch': 'List<Dictionary<string, object>>',
    'fetchRawQuestionsList': 'List<Dictionary<string, object>>',
    'fetchRawTopics': 'List<Dictionary<string, object>>',
    'fetchSeriesEvents': 'List<Dictionary<string, object>>',
    // the fetchMarkets family is deliberately absent so it falls through to TYPED_CORES 'List<MarketInterface>': FetchMarkets is declared on BaseExchange and C# overrides are invarian...
    'fetchMyTrades': 'List<PredictionTrade>',
    'fetchOpenInterest': 'PredictionOpenInterest',
    'fetchOpenOrders': 'List<PredictionOrder>',
    'fetchOrder': 'PredictionOrder',
    'fetchOrderTrades': 'List<PredictionTrade>',
    'fetchOrders': 'List<PredictionOrder>',
    'fetchOrdersByIds': 'List<PredictionOrder>',
    'fetchOrderBook': 'PredictionOrderBook',
    'fetchPosition': 'PredictionPosition',
    'fetchPositions': 'List<PredictionPosition>',
    'fetchTicker': 'PredictionTicker',
    'fetchTickers': 'PredictionTickers',
    // the prediction tier caches PredictionTicker rows, so its watchTickers snapshot is a PredictionTickers — it is a sibling hierarchy declaration, no invariance conflict
    'watchTickers': 'PredictionTickers',
    'fetchTrades': 'List<PredictionTrade>',
    'fetchTradingFee': 'PredictionTradingFee',
};
// per-venue typed cores (keyed by ts/src file id, derived venues resolve through their parent), consulted before the name-keyed tables; an empty string opts a venue out
const VENUE_TYPED_CORES: Record<string, Record<string, string>> = {
    'alpaca': { 'fetchTransactionsHelper': 'List<Transaction>' },
    'hitbtc': { 'fetchTransactionsHelper': 'List<Transaction>' },
    'dydx': { 'fetchTransactionsHelper': 'List<Dictionary<string, object>>' },
    'poloniex': { 'fetchTransactionsHelper': 'Dictionary<string, object>' },
    // sync homonyms: hashkey/kucoin/mexc/weex declare a SYNC createSpotOrderRequest and 29 venues a sync createOrderRequest — only these async declarations are typed
    'htx': { 'createSpotOrderRequest': 'Dictionary<string, object>' },
    'nado': { 'cancelAllOrdersRequest': 'Dictionary<string, object>', 'cancelOrdersRequest': 'Dictionary<string, object>', 'createOrderRequest': 'Dictionary<string, object>', 'editOrderRequest': 'Dictionary<string, object>', },
};
// ===== h29-C03 venue rows: options-cache readers return the cached safeDict row itself
VENUE_TYPED_CORES['extended'] = { 'fetchExtendedAccount': 'IDictionary<string, object>' };
VENUE_TYPED_CORES['dydx']['fetchDydxAccount'] = 'IDictionary<string, object>';
VENUE_TYPED_CORES['coinbase'] = { 'fetchCurrenciesFromCache': 'IDictionary<string, object>' };
VENUE_TYPED_CORES['binance'] = { 'fetchWallet': 'IDictionary<string, object>' };
PREDICTION_TYPED_CORES['fetchOutcome'] = 'IDictionary<string, object>';
// myriad's sole fetchRawQuestionById hands back the awaited response row or a safeDict row of the keyword search: both are named by the interface
VENUE_TYPED_CORES['myriad'] = { 'fetchRawQuestionById': 'IDictionary<string, object>' };
// setLeverage / setMarginMode hand back the raw venue response: most overrides return a Dictionary local, apex a safeDict row, so the interface names every override
TYPED_CORES['setLeverage'] = 'IDictionary<string, object>';
TYPED_CORES['setMarginMode'] = 'IDictionary<string, object>';
TYPED_CORES['addLiquidity'] = 'IDictionary<string, object>';
TYPED_CORES['borrowCurrency'] = 'IDictionary<string, object>';
TYPED_CORES['cancelDcaOrder'] = 'IDictionary<string, object>';
TYPED_CORES['claimPoolFees'] = 'IDictionary<string, object>';
TYPED_CORES['collectFees'] = 'IDictionary<string, object>';
TYPED_CORES['confirmCancelDcaOrder'] = 'IDictionary<string, object>';
TYPED_CORES['createDcaOrder'] = 'IDictionary<string, object>';
TYPED_CORES['createPool'] = 'IDictionary<string, object>';
TYPED_CORES['depositCollateral'] = 'IDictionary<string, object>';
TYPED_CORES['fetchDcaOrder'] = 'IDictionary<string, object>';
TYPED_CORES['fetchPoolMintAddresses'] = 'IDictionary<string, object>';
TYPED_CORES['removeLiquidity'] = 'IDictionary<string, object>';
TYPED_CORES['repayCurrency'] = 'IDictionary<string, object>';
TYPED_CORES['submitPool'] = 'IDictionary<string, object>';
TYPED_CORES['withdrawCollateral'] = 'IDictionary<string, object>';
PREDICTION_TYPED_CORES['closeAllPredictionPositions'] = 'IDictionary<string, object>';
PREDICTION_TYPED_CORES['closePredictionPosition'] = 'IDictionary<string, object>';
PREDICTION_TYPED_CORES['redeemPosition'] = 'IDictionary<string, object>';
// prediction binance completeRawTopics builds and returns a List<Dictionary<string, object>>
PREDICTION_TYPED_CORES['completeRawTopics'] = 'List<Dictionary<string, object>>';
// sync cores whose runtime value already is the named type (market / currency rows and their builders): every declaration is retyped and each return funnelled through ToDict (`as`...
const SYNC_TYPED_CORES: Record<string, string> = {
    'safeMarketStructure': 'Dictionary<string, object>',
    'safeCurrencyStructure': 'Dictionary<string, object>',
    'safeMarket': 'Dictionary<string, object>',
    'safeCurrency': 'Dictionary<string, object>',
    'market': 'Dictionary<string, object>',
    'currency': 'Dictionary<string, object>',
    'parseMarket': 'Dictionary<string, object>',
    'parseCurrency': 'Dictionary<string, object>',
    'createExpiredOptionMarket': 'Dictionary<string, object>',
    // every declaration (base, bybit, xt) returns its own fresh symbol-keyed Dictionary local
    'parseLeverageTiers': 'Dictionary<string, object>',
};

// Collection-returning helper methods whose return type stays concrete Dictionary<string, object> (or list buckets).
const CSHARP_COLLECTION_RETURN_METHODS: Record<string, string> = {
    ...Object.fromEntries([
        'account', 'assignDefaultDepositWithdrawFees', 'batchOrdersRequest', 'buildClobOrderBody',
        'buildOrderbookOrder', 'calculateFeeWithRate', 'clobOrderMessage', 'constructCurrencyObject',
        'constructPhantomAgent', 'convertOHLCVToTradingView', 'createAdvancedOrderRequest',
        'createOrderSettlementData', 'createPublicRequest', 'createPublicSubscriptionRequest',
        'createRegularOrderRequest', 'createSwapOrderRequest', 'createTpslOrderRequest',
        'createTransferSettlementData', 'createTriggerOrderRequest', 'createUtaOrderRequest', 'createWSAuth',
        'createWithdrawalSettlementData', 'customParseOrderBook', 'defaultSignature', 'depositWithdrawFee', 'describe',
        'describeData', 'editContractOrderRequest', 'editOrdersRequest', 'editSpotOrderRequest', 'eipDefinitions',
        'eipDomainData', 'fetchDepositsRequest', 'fetchMyTradesRequest', 'fetchOHLCVRequest', 'fetchOrdersRequest',
        'fetchWithdrawalsRequest', 'getDefaultOptions', 'getDescribeForExtendedWsExchange',
        'getMarketFromClientAndMessage', 'getMarketFromOrder', 'getMarketFromSymbols', 'getPositionFromClobEntry',
        'getSubscriptionRequest', 'handlePaginationParams', 'handleRouteAndParams', 'hardcodedCurrencies',
        'indexPositionBreakList', 'invertFlatStringDictionary', 'opinionOrderRawAmounts', 'parseADLRank',
        'parseAccount', 'parseAccountPosition', 'parseAccountSettings', 'parseAllGreeks', 'parseAllGreeksDict',
        'parseAllGreeksList', 'parseBalance', 'parseBalanceList', 'parseBidAskCustom', 'parseBorrowInterest',
        'parseBorrowRate', 'parseBorrowRates', 'parseContractMarket', 'parseConversion', 'parseCurrenciesCustom',
        'parseCurrencyCustom', 'parseDepositMethodId', 'parseDepositWithdrawFee', 'parseDepositWithdrawFees',
        'parseDustTrade', 'parseEvent', 'parseFeeTiers', 'parseFundingRateHistory', 'parseFundingRateWs',
        'parseFundingRates', 'parseGreeks', 'parseIsolatedBorrowRate', 'parseIsolatedBorrowRates', 'parseLastPrice',
        'parseLastPrices', 'parseLastPricesDict', 'parseLastPricesList', 'parseLedgerComment', 'parseLeverages',
        'parseLiquidation', 'parseLongShortRatio', 'parseMarginLoan', 'parseMarginMode', 'parseMarginModes',
        'parseMarketToEvent', 'parseMyTrade', 'parseMyriadMarket', 'parseOpenInterests', 'parseOption',
        'parseOptionChain', 'parseOrder', 'parseOrderBook', 'parseOrderBookL3', 'parseOrderTrade',
        'parseOutcomeDescription', 'parseOutcomeMarket', 'parsePerpetualTicker', 'parsePosition',
        'parsePredictionOpenInterest', 'parsePredictionPosition', 'parsePublicDepositWithdrawFees', 'parseSettlement',
        'parseSpotMarket', 'parseSwapMarket', 'parseSwapTicker', 'parseTicker', 'parseTickers', 'parseTopicMarket',
        'parseTrade', 'parseTradeQuote', 'parseTradingFees', 'parseTradingLimits', 'parseTradingOrder',
        'parseTransactionFee', 'parseTransactionFees', 'parseWSSwapOrder', 'parseWSTicker', 'parseWsAllBidsAsks',
        'parseWsBalance', 'parseWsBidAsk', 'parseWsFundingRate', 'parseWsInstrument', 'parseWsLiquidation',
        'parseWsMyLiquidation', 'parseWsMyTrade', 'parseWsOldTrade', 'parseWsOptionsPosition', 'parseWsOrder',
        'parseWsOrderTrade', 'parseWsOrderUpdate', 'parseWsPosition', 'parseWsTicker', 'parseWsTrade',
        'parseWsUpdatedTicker', 'parseWsUtaOrder', 'parseWsUtaPosition', 'parseWsUtaTicker', 'parseWsUtaTrade',
        'polymarketOrderRawAmounts', 'prepareAccountRequest', 'removeKeysFromDict', 'retrieveDydxCredentials',
        'safeBalance', 'safeLedgerEntry', 'safeLiquidation', 'safeNetwork', 'safeOpenInterest', 'safeOrder',
        'safePosition', 'safePredictionOrderBook', 'safePredictionPosition', 'safeTicker', 'safeTrade',
        'sendSubscription', 'setApiCredentials', 'setTakeProfitAndStopLossParams', 'sign', 'signL1Action',
        'signParams', 'withdrawRequest', 'wrapAsPostAction',
    ].map((name) => [name, 'Dictionary<string, object>'])),
    'parseBorrowRateHistories': 'Dictionary<string, IList<object>>',
};

interface SharedCSharpSigState {
    sigs: Map<string, Map<string, any>>;
    sfs: Map<string, object>;
}
const sharedCSharpSigStates = new WeakMap<object, SharedCSharpSigState>();

export function createCSharpIRPrinter(venueParents: Record<string, string>, program: ReturnType<typeof createIRProgram>) {
    const baseSf = program.program.getSourceFile(resolve('ts/src/base/Exchange.ts'));
    let signatureCache: Map<string, Map<string, any>> | undefined;
    if (baseSf) {
        let state = sharedCSharpSigStates.get(baseSf);
        if (!state) {
            state = { sigs: new Map(), sfs: new Map() };
            sharedCSharpSigStates.set(baseSf, state);
        }
        // Invalidate any cached venue whose SourceFile changed on disk.
        for (const [key, prevSf] of state.sfs) {
            const [wsFlag, predFlag, name] = key.split(':');
            const file = resolve('ts/src', wsFlag === 'true' ? 'pro' : predFlag === 'true' ? 'prediction' : '', name + '.ts');
            const curSf = program.program.getSourceFile(file);
            if (curSf && curSf !== prevSf) {
                state.sigs.delete(key);
                state.sfs.delete(key);
            }
        }
        signatureCache = state.sigs;
    }
    const stateRef = baseSf ? sharedCSharpSigStates.get(baseSf) : undefined;
    return new CSharpPrinter({
        base: TYPED_CORES, prediction: PREDICTION_TYPED_CORES, snapshot: SNAPSHOT_CORES,
        venue: VENUE_TYPED_CORES, sync: SYNC_TYPED_CORES, venueParents,
        collections: CSHARP_COLLECTION_RETURN_METHODS,
        signatureCache,
        parentClass(name, isWs, isPrediction) {
            const file = resolve('ts/src', isWs ? 'pro' : isPrediction ? 'prediction' : '', name + '.ts');
            const source = program.program.getSourceFile(file);
            if (!source) return undefined;
            if (stateRef) stateRef.sfs.set(`${isWs}:${isPrediction}:${name}`, source);
            return lowerSourceFile(source, program.checker, { strict: true, isWs, isPrediction }).classes.find((c) => c.name === name);
        },
    });
}

class NewTranspiler {
    isPrediction = false;
    venueParents: Record<string, string> = {};
    private _predictionBaseWritten = false;

    createGeneratedHeader() {
        return [
            '// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:',
            '// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code',
            '',
        ];
    }

    getNamespace(ws = false) {
        if (this.isPrediction) {
            return ws ? 'namespace ccxt.prediction.pro;' : 'namespace ccxt.prediction;';
        }
        return ws ? 'namespace ccxt.pro;' : 'namespace ccxt;';
    }

    createClassAliasFile(ids: string[], filePath: string, namespace: string) {
        if (!ids.length) {
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
                log.magenta('×', (filePath as any).yellow);
            }
            return;
        }
        const header = this.createGeneratedHeader().join('\n');
        const classes = ['// class wrappers'];
        for (const exchange of ids) {
            const capitalized = exchange.charAt(0).toUpperCase() + exchange.slice(1);
            const constructor = `public ${capitalized}(object args = null) : base(args) { }`;
            classes.push(`public class  ${capitalized}: ${exchange} { ${constructor} }`);
        }
        const file = [namespace, '', header, classes.join('\n')].join('\n') + '\n';
        log.magenta('→', (filePath as any).yellow);
        overwriteFileAndFolder(filePath, file);
    }

    removeLegacyWrapper(filePath: string) {
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            log.magenta('×', (filePath as any).yellow);
        }
    }

    transpileErrorHierarchy(force = true) {
        const errorHierarchyFilename = './js/src/base/errorHierarchy.js';
        if (skipUpToDateStage('csharp', 'error hierarchy', force, [errorHierarchyFilename], [ERRORS_FILE])) { return; }
        const message = 'Transpiling error hierachy →';
        const root = errorHierarchy['BaseError'];
        function intellisense(map: any, parent: string, generate: (name: string, parent: string) => string) {
            function* generator(node: any, parentName: string): Generator<string> {
                for (const key in node) {
                    yield generate(key, parentName);
                    yield* generator(node[key], key);
                }
            }
            return Array.from(generator(map, parent));
        }
        function csharpMakeErrorClassFile(name: string, parent: string) {
            return `   public class ${name} : ${parent}
    {
        public ${name}() : base() { }
        public ${name}(string message) : base(message) { }
        public ${name}(string message, ${parent} inner) : base(message, inner) { }
    }`;
        }
        const csharpBaseError = `   public class BaseError : Exception
    {
        public BaseError() : base() { }
        public BaseError(string message) : base(message) { }
        public BaseError(string message, Exception inner) : base(message, inner) { }
    }`;
        const csharpErrors = intellisense(root, 'BaseError', csharpMakeErrorClassFile);
        const csharpBodyIntellisense = '\nnamespace ccxt;\n' + this.createGeneratedHeader().join('\n') + '\n' + csharpBaseError + '\n' + csharpErrors.join('\n') + '\n';
        if (fs.existsSync(ERRORS_FILE)) {
            log.bright.cyan(message, (ERRORS_FILE as any).yellow);
            overwriteFileAndFolder(ERRORS_FILE, csharpBodyIntellisense);
        }
        log.bright.cyan(message, (ERRORS_FILE as any).yellow);
    }

    transpileBaseMethods(baseExchangeFile: string, force = true) {
        const inputs = [baseExchangeFile, ...BASE_IR_INPUTS, './exchanges.json'];
        if (skipUpToDateStage('csharp', 'base methods', force, inputs, [BASE_METHODS_FILE, BASE_TRADING_METHODS_FILE, GLOBAL_WRAPPER_FILE])) return;
        const printer = new CSharpBasePrinter({ base: TYPED_CORES, prediction: PREDICTION_TYPED_CORES, snapshot: SNAPSHOT_CORES, sync: SYNC_TYPED_CORES }, baseExchangeFile);
        const header = this.createGeneratedHeader().join('\n');
        const files: [string, string][] = [
            [BASE_METHODS_FILE, printer.printBase('BaseExchange', header)],
            [BASE_TRADING_METHODS_FILE, printer.printBase('Exchange', header)],
            [GLOBAL_WRAPPER_FILE, printer.printAliases(exchangeIds, header)],
        ];
        for (const [file, content] of files) {
            assertNoForbiddenHelpers(content, 'csharp', CSHARP_FORBIDDEN_HELPERS, file);
            fs.writeFileSync(file, content);
            log.green('Transpiled base methods to', file);
        }
        if (fs.existsSync(GLOBAL_TRADING_WRAPPER_FILE)) fs.unlinkSync(GLOBAL_TRADING_WRAPPER_FILE);
        invalidateBaseContracts();
    }

    transpilePredictionBaseMethods(predictionBaseFile = './ts/src/base/PredictionExchange.ts', force = true) {
        const predictionBase = './cs/ccxt/base/PredictionExchange.cs';
        const exchangeBase = './ts/src/base/Exchange.ts';
        if (skipUpToDateStage('csharp', 'prediction base methods', force, [predictionBaseFile, exchangeBase, ...BASE_IR_INPUTS], [predictionBase])) return;
        const printer = new CSharpBasePrinter({ base: TYPED_CORES, prediction: PREDICTION_TYPED_CORES, snapshot: SNAPSHOT_CORES, sync: SYNC_TYPED_CORES }, exchangeBase, predictionBaseFile);
        const content = printer.printBase('PredictionExchange', this.createGeneratedHeader().join('\n'));
        assertNoForbiddenHelpers(content, 'csharp', CSHARP_FORBIDDEN_HELPERS, predictionBase);
        fs.writeFileSync(predictionBase, content);
        invalidateBaseContracts();
        this._predictionBaseWritten = true;
        log.green('Transpiled prediction base methods to', predictionBase);
    }

    async transpileWS(force = false, prediction = false) {
        if (prediction && !fs.existsSync('./ts/src/prediction/pro')) { return; }
        const tsFolder = prediction ? './ts/src/prediction/pro/' : './ts/src/pro/';
        let inputExchanges = process.argv.slice(2).filter((x) => !x.startsWith('--'));
        const scopedRun = inputExchanges.length > 0;
        if (prediction && (!inputExchanges || !inputExchanges.length)) { inputExchanges = predictionWsIds; }
        const csharpFolder = prediction ? EXCHANGES_PREDICTION_WS_FOLDER : EXCHANGES_WS_FOLDER;
        const options = { csharpFolder, exchanges: inputExchanges };
        if (scopedRun) {
            force = true;
        }
        this.isPrediction = prediction;
        await this.transpileDerivedExchangeFiles(tsFolder, options, '.ts', force, true);
        this.isPrediction = false;
    }

    async transpileEverything(force = false, baseOnly = false, examplesOnly = false, prediction = false) {
        let requested = process.argv.slice(2).filter((x) => !x.startsWith('--'));
        const csharpFolder = prediction ? EXCHANGES_PREDICTION_FOLDER : EXCHANGES_FOLDER;
        const tsFolder = prediction ? './ts/src/prediction/' : './ts/src/';
        const exchangeBase = './ts/src/base/Exchange.ts';
        createFolderRecursively(csharpFolder);
        const transpilingSingleExchange = requested.length === 1;
        if (transpilingSingleExchange) {
            force = true;
        }
        if (prediction) {
            const predictionOnly = requested.filter((x) => predictionIds.includes(x));
            if (requested.length && !predictionOnly.length) { return; }
            requested = predictionOnly.length ? predictionOnly : predictionIds;
        }
        const options = { csharpFolder, exchanges: requested };
        if (!baseOnly && !examplesOnly) {
            this.isPrediction = prediction;
            await this.transpileDerivedExchangeFiles(tsFolder, options, '.ts', force);
            this.isPrediction = false;
        }
        if (prediction) {
            this.transpilePredictionBaseMethods(undefined, force);
            log.bright.green('Transpiled prediction exchanges successfully.');
            return;
        }
        if (examplesOnly || transpilingSingleExchange) return;
        await this.transpileEverything(force, false, false, true);
        this.transpileBaseMethods(exchangeBase, force);
        if (!this._predictionBaseWritten) { this.transpilePredictionBaseMethods(undefined, force); }
        if (baseOnly) { return; }
        await this.transpileTests(force);
        this.transpileErrorHierarchy(force);
        log.bright.green('Transpiled successfully.');
    }

    async transpileDerivedExchangeFiles(jsFolder: string, options: { csharpFolder?: string; exchanges?: string[] }, pattern = '.ts', force = false, ws = false, prediction = false) {
        const ids = exchangeIds;
        const regex = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        let exchangeFiles: string[];
        if (options.exchanges && options.exchanges.length) {
            exchangeFiles = options.exchanges.map((x) => x + pattern);
        } else {
            exchangeFiles = fs.readdirSync(jsFolder).filter((file) => file.match(regex) && (!ids || ids.includes(basename(file, '.ts'))));
        }
        const wrapperFolder = ws ? undefined : (this.isPrediction ? EXCHANGE_PREDICTION_WRAPPER_FOLDER : EXCHANGE_WRAPPER_FOLDER);
        exchangeFiles = filterDirtyExchangeFiles('csharp', exchangeFiles, force, (file) => {
            const csName = file.replace('.ts', '.cs');
            const outputs: string[] = [];
            if (options.csharpFolder) { outputs.push(options.csharpFolder + csName); }
            if (wrapperFolder) { outputs.push(wrapperFolder + csName); }
            return { tsPath: jsFolder + file, outputs };
        });
        if (!exchangeFiles.length) { return {}; }
        const isPrediction = prediction || this.isPrediction;
        log.blue('[csharp-ir] Transpiling [', exchangeFiles.join(', '), ']');
        const irAbsPaths = exchangeFiles.map((file) => resolve(jsFolder + file));
        const irProg = createIRProgram(irAbsPaths, process.cwd());
        const irPrinter = createCSharpIRPrinter(this.venueParents, irProg);
        for (let i = 0; i < exchangeFiles.length; i++) {
            const file = exchangeFiles[i];
            const absPath = irAbsPaths[i];
            const sf = irProg.program.getSourceFile(absPath);
            if (!sf) {
                throw new Error(`[csharp-ir] SourceFile not found in TS program: ${absPath}`);
            }
            const irMod = lowerSourceFile(sf, irProg.checker, { strict: true, isWs: ws, isPrediction });
            const csharpCode = irPrinter.printModule(irMod);
            if (!ws && wrapperFolder) {
                const exchangeName = file.replace('.ts', '');
                this.removeLegacyWrapper(wrapperFolder + exchangeName + '.cs');
            }
            if (options.csharpFolder) {
                const outPath = options.csharpFolder + file.replace('.ts', '.cs');
                if (!fs.existsSync(outPath)) { checkCreateFolder(outPath); }
                if (isCSharpGeneratedLibraryPath(outPath)) {
                    assertNoForbiddenHelpers(csharpCode, 'csharp', CSHARP_FORBIDDEN_HELPERS, outPath);
                }
                overwriteFile(outPath, csharpCode);
            }
        }
        if (ws) {
            if (this.isPrediction) {
                this.createClassAliasFile(predictionWsIds, PREDICTION_WS_CLASS_ALIAS_FILE, this.getNamespace(true));
            } else {
                this.createClassAliasFile(wsIds, WS_CLASS_ALIAS_FILE, this.getNamespace(true));
            }
        } else if (this.isPrediction) {
            this.createClassAliasFile(predictionIds, PREDICTION_CLASS_ALIAS_FILE, this.getNamespace(false));
        }
        return {};
    }

    private testEntries(tsDir: string, outDir: string, mode: CSharpTestMode) {
        return fs.readdirSync(tsDir).filter((name) => name.endsWith('.ts')).map((name) => ({
            tsFile: resolve(tsDir, name), csharpFile: join(outDir, basename(name, '.ts') + '.cs'), mode,
        }));
    }

    async transpileTests(force = true) {
        if (!shouldTranspileTests) { log.bright.yellow('Skipping tests transpilation'); return; }
        const tests = this.testEntries('./ts/src/test/base', BASE_TESTS_FOLDER, 'base').filter((test) => {
            if (basename(test.tsFile) === 'test.cryptography.ts') { test.mode = 'crypto'; return true; }
            return !fs.readFileSync(test.tsFile, 'utf8').includes('// NO_AUTO_TRANSPILE');
        });
        const wsBase = this.testEntries('./ts/src/pro/test/base', join(BASE_TESTS_FOLDER, 'Ws'), 'baseWs');
        tests.push(...wsBase.filter((test) => ['test.cache.ts', 'test.orderBook.ts'].includes(basename(test.tsFile))));
        if (!process.argv.includes('--baseTests')) {
            tests.push({ tsFile: resolve('./ts/src/test/tests.ts'), csharpFile: BASE_TESTS_FILE, mode: 'main' });
            tests.push(...this.testEntries('./ts/src/test/Exchange/base', EXCHANGE_BASE_FOLDER, 'rest').filter((test) => basename(test.tsFile) !== 'test.throttle.ts'));
            tests.push(...this.testEntries('./ts/src/test/Exchange', EXCHANGE_GENERATED_FOLDER, 'rest'));
            tests.push(...this.testEntries('./ts/src/pro/test/Exchange', join(EXCHANGE_GENERATED_FOLDER, 'Ws'), 'ws'));
        }
        const inputs = testStageInputs().concat('./build/ir/printers/csharp/testPrinter.ts', './build/ir/lower.ts');
        if (skipUpToDateStage('csharp', 'tests', force, inputs, tests.map((test) => test.csharpFile))) { return; }
        const { program, checker } = createIRProgram(tests.map((test) => test.tsFile), process.cwd());
        const modules = tests.map((test) => {
            const source = program.getSourceFile(test.tsFile);
            if (!source) { throw new Error(`Missing C# test source: ${test.tsFile}`); }
            const mod = lowerSourceFile(source, checker, { strict: false, isWs: test.mode === 'baseWs' || test.mode === 'ws' });
            return { ...test, mod };
        });
        const printer = new CSharpTestPrinter(modules, this.createGeneratedHeader());
        for (const { mod, mode, csharpFile } of modules) {
            if (!fs.existsSync(csharpFile)) { checkCreateFolder(csharpFile); }
            overwriteFile(csharpFile, printer.print(mod, mode));
        }
        log.magenta(`[csharp-ir] Printed ${modules.length} tests`);
    }
}

function selfTest(): void {
    const source = `
        class Base { safeString (o: any, k: string, d?: string): string | undefined { return d; } }
        export default class demo extends Base {
            greet (a: number, b: number, s: string, rows: string[]): string {
                const n = a + b;
                return rows.includes (s) ? s.trim () + n.toString () : '';
            }
        }
    `;
    const { checker, sourceFile } = createInMemoryIRProgram(source, 'demo.ts');
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    const printer = new CSharpPrinter({
        base: TYPED_CORES, prediction: PREDICTION_TYPED_CORES, snapshot: SNAPSHOT_CORES,
        venue: VENUE_TYPED_CORES, sync: SYNC_TYPED_CORES, venueParents: {},
        collections: CSHARP_COLLECTION_RETURN_METHODS,
    });
    const out = printer.printModule(mod);
    assertNoForbiddenHelpers(out, 'csharp', CSHARP_FORBIDDEN_HELPERS, 'cs/ccxt/exchanges/demo.cs');
    assert.match(out, /public virtual string greet\(/);
    assert.match(out, /\.Contains\(/);
    assert.match(out, /\.Trim\(\)/);
    console.log('SELF-TEST PASSED');
}

async function runMain() {
    if (process.argv.includes('--self-test')) {
        selfTest();
        return;
    }
    const ws = process.argv.includes('--ws');
    const cliExchanges = process.argv.slice(2).filter((x) => !x.startsWith('--'));
    const allArePredictionOnly = cliExchanges.length > 0 && cliExchanges.every((x) => predictionIds.includes(x) && !exchangeIds.includes(x));
    const prediction = process.argv.includes('--prediction') || allArePredictionOnly;
    const baseTestsOnly = process.argv.includes('--baseTests');
    const test = process.argv.includes('--test') || process.argv.includes('--tests');
    const examples = process.argv.includes('--examples');
    const force = process.argv.includes('--force');
    const baseClassOnly = process.argv.includes('--baseClass');
    const restAndWs = process.argv.includes('--rest-and-ws');
    shouldTranspileTests = !process.argv.includes('--noTests');
    log.bright.green({ force });
    const transpiler = new NewTranspiler();
    const inputExchanges = process.argv.slice(2).filter((x) => !x.startsWith('--'));
    if (baseClassOnly) {
        transpiler.transpileBaseMethods('./ts/src/base/Exchange.ts');
        transpiler.transpilePredictionBaseMethods();
    } else if (restAndWs) {
        await transpiler.transpileEverything(force, false, examples, prediction);
        await transpiler.transpileWS(force);
        if (!inputExchanges.length) {
            await transpiler.transpileWS(force, true);
        }
    } else if (ws) {
        if (prediction) {
            await transpiler.transpileWS(force, true);
        } else {
            await transpiler.transpileWS(force);
            if (!inputExchanges.length) {
                await transpiler.transpileWS(force, true);
            }
        }
    } else if (test || baseTestsOnly) {
        await transpiler.transpileTests();
    } else {
        await transpiler.transpileEverything(force, false, examples, prediction);
    }
}

if (isMainEntry(metaUrl)) { await runMain(); }
