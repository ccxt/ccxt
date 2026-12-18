// The public base ABI is shared by independent callers (including the
// reflection dispatcher and hand-written interfaces). Venue-local inference
// can specialize a narrower payload; it must not change these boundary slots.
import { BASE_METHOD_GO_RET, type GoMethodSig } from '../go.js';

const payloads = new Set([
    'addKeyInArrayItems', 'cancelOrdersWithClientOrderIds', 'cleanCache', 'depositWithdrawFee',
    'filterByCurrencySinceLimit', 'filterByOutcomeSinceLimit', 'filterByOutcomesSinceLimit', 'filterBySinceLimit',
    'filterBySymbolSinceLimit', 'filterByValueSinceLimit', 'parseAccounts', 'parseAllGreeksDict', 'parseAllGreeksList',
    'parseBorrowRate', 'parseConversions', 'parseCurrencies', 'parseLastPricesDict', 'parseLiquidation', 'parseOrders',
    'parsePositions', 'parsePredictionOpenInterest', 'parsePredictionOrders', 'parsePredictionPositions',
    'parsePredictionTrades', 'parseTickersDict', 'parseTickersList', 'parseTransactions', 'parseTransfers',
    'parseWsOHLCV', 'parseWsOrder', 'parseWsOrderTrade', 'parseWsTrades', 'parsedFeeAndFees', 'safeOpenInterest', 'safePredictionOrder',
    'safePredictionOrderBook', 'safePredictionPosition', 'safePredictionTicker', 'safePredictionTrade', 'safeSymbol',
    'setMarkets', 'timeframeFromMilliseconds', 'waitForTransactionReceipt',
]);

const exceptions = 'map[string]func(...any) error';
const slots: Record<string, Record<number, string>> = {
    setMarketsFromExchange: { 0: '*BaseExchange' }, getDescribeForExtendedWsExchange: { 0: 'Describer', 1: 'Describer', 2: 'any' },
    handleTriggerDirectionAndParams: { 1: 'string' }, findNearestCeiling: { 0: '[]int64', 1: 'int64' },
    filterBySymbolsSinceLimit: { 0: 'any', 1: 'any' }, getListFromArrayIndex: { 0: 'any', 1: 'any' },
    handleOption: { 0: 'any', 1: 'any' }, parseOrderBook: { 0: 'any', 1: 'any' }, parseOrderBookL3: { 0: 'any', 1: 'any' },
    checkRequiredMarginArgument: { 2: 'any' }, fetchWebEndpoint: { 2: 'any' }, mergeBalanceAccount: { 2: 'any' },
    // A missing dict default must be nil, not a nil map boxed in an interface.
    safeDict: { 2: 'any' }, safeDict2: { 2: 'any', 3: 'any' }, safeDictN: { 1: 'any', 2: 'any' },
    calculateRateLimiterCost: { 3: 'any' }, fetch2: { 3: 'any' }, request: { 3: 'any' },
    checkProxySettings: { 0: 'any', 1: 'any' }, checkProxyUrlSettings: { 0: 'any', 1: 'any' },
    fetchPaginatedCallDeterministic: { 4: 'any' }, safeDeterministicCall: { 1: 'any', 4: 'any' },
    fetchPaginatedCallIncremental: { 1: 'any' },
    borrowMargin: { 1: 'any' }, fetchBorrowRate: { 1: 'any' }, parseOHLCVs: { 1: 'any' }, parseTradesHelper: { 1: 'any' },
    removeKeysFromDict: { 1: 'any' }, convertOHLCVToTradingView: { 0: '[][]any' },
    cleanUnsubscription: { 0: '*Client' }, findMessageHashes: { 0: '*Client' }, checkRequiredArgument: { 1: '*string' },
    commonCurrencyCode: { 0: '*string' }, parsePrecision: { 0: '*string' }, parseTradingViewOHLCV: { 0: 'map[string]any' },
    featureValueByType: { 0: 'string' }, buildOHLCVC: { 1: 'string', 2: 'int64', 3: 'int64' },
    setTakeProfitAndStopLossParams: { 0: 'any', 3: 'any' }, findBroadlyMatchedKey: { 0: exceptions },
    throwExactlyMatchedException: { 0: exceptions, 2: 'any' }, throwBroadlyMatchedException: { 0: exceptions, 2: 'any' },
    fetchPaginatedCallDynamic: { 1: 'any', 2: '*int64', 3: '*int64', 4: 'map[string]any', 5: 'any', 6: 'bool' },
    rlpEncodeList: { 0: '[]any' }, ethRpc: { 0: 'any', 2: 'any' },
};
for (const suffix of ['Bool', 'String', 'Integer']) {
    slots[`handleParam${suffix}`] = { 1: 'any' };
    slots[`handleParam${suffix}2`] = { 1: 'any', 2: 'any' };
}
for (const suffix of ['', 'Ws']) {
    for (const side of ['Buy', 'Sell']) slots[`createLimit${side}Order${suffix}`] = { 2: 'any' };
    slots[`createLimitOrder${suffix}`] = slots[`createStopMarketOrder${suffix}`] = { 3: 'any' };
    slots[`createStopLimitOrder${suffix}`] = { 3: 'any', 4: 'any' };
}
slots.editLimitBuyOrder = slots.editLimitSellOrder = { 2: 'any' };
slots.editLimitOrder = { 3: 'any' };

const fixed = new Set(['buildOHLCVC', 'parsePrecision', 'fetchPaginatedCallDynamic']);
const projected = new Set([
    'removeRepeatedTradesFromArray', 'findNearestCeiling', 'currencyId', 'safeSymbol', 'safeTicker', 'safeOrder',
    'safeTrade', 'safePosition', 'safeLedgerEntry', 'safeOpenInterest', 'safeBalance', 'getListFromObjectValues',
    'safeDict', 'safeDict2', 'safeDictN', 'commonCurrencyCode', 'buildOHLCVC', 'parseToNumeric',
    'costToPredictionPrecision', 'amountToPredictionPrecision', 'priceToPredictionPrecision',
]);
const boxed = new Set([
    'checkProxyUrlSettings', 'setMarketsFromExchange', 'parseWsOHLCVs', 'featuresMapper', 'resolvePath',
    'convertOHLCVToTradingView', 'oath', 'getSymbolsForMarketType', 'safeNetwork', 'calculateFeeWithRate',
    'isSignificantPrecision', 'parseFeeNumeric', 'checkWsProxySettings', 'calculateFee', 'timeframeFromMilliseconds',
    'urlEncoderForProxyUrl', 'getDefaultOptions', 'marketsForSymbols', 'sortCursorPaginatedResult',
    'parseOrderBookBidAskL3', 'filterByOutcomesSinceLimit', 'isPrediction',
]);

export function applyBaseContract(sig: GoMethodSig): void {
    const name = sig.tsName;
    const concrete = fixed.has(name);
    if (concrete) {
        sig.requiredCount = sig.params.length;
        sig.isConcreteParams = true;
        sig.hasOptionalArgs = false;
    }
    for (const [i, param] of sig.params.entries()) {
        if (concrete) {
            param.isOptional = false;
            param.optIndex = -1;
        }
        if (name === 'sendEvmTransaction' || (i === 0 && payloads.has(name))) param.goType = 'any';
        else param.goType = slots[name]?.[i] ?? param.goType;
    }
    if (projected.has(name)) sig.retGoType = BASE_METHOD_GO_RET[name];
    else if (boxed.has(name)) sig.retGoType = 'any';
    else if (name === 'getListFromArrayIndex' || name === 'parsedFeeAndFees') {
        sig.retGoType = '[]any';
        sig.tupleRetTypes = undefined;
    }
}
