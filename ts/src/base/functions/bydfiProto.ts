import type { Dict } from '../types.js';

// BYDFi spot and swap schemas from ts/src/protobuf/bydfi/*.proto. Only fields
// present on the wire are emitted, including explicitly encoded zero values.
type Scalar = 'int32' | 'int64' | 'bool' | string[];
interface Fields {
    [tag: number]: [name: string, kind?: Scalar | Fields, mode?: 'repeated' | 'map'];
}

const publicDealsV3ApiItem: Fields = {
    1: [ 'price' ], 2: [ 'quantity' ], 3: [ 'tradeType', 'int32' ], 4: [ 'time', 'int64' ],
};
const publicDealsV3Api: Fields = {
    1: [ 'deals', publicDealsV3ApiItem, 'repeated' ], 2: [ 'eventType' ],
};
const publicIncreaseDepthV3ApiItem: Fields = {
    1: [ 'price' ], 2: [ 'quantity' ], 3: [ 'time', 'int64' ],
};
const publicIncreaseDepthsV3Api: Fields = {
    1: [ 'asks', publicIncreaseDepthV3ApiItem, 'repeated' ], 2: [ 'bids', publicIncreaseDepthV3ApiItem, 'repeated' ],
    3: [ 'eventType' ], 4: [ 'version' ],
};
const publicLimitDepthV3ApiItem: Fields = {
    1: [ 'price' ], 2: [ 'quantity' ],
};
const publicLimitDepthsV3Api: Fields = {
    1: [ 'asks', publicLimitDepthV3ApiItem, 'repeated' ], 2: [ 'bids', publicLimitDepthV3ApiItem, 'repeated' ],
    3: [ 'eventType' ], 4: [ 'version' ], 5: [ 'lastOrderCreateTime', 'int64' ],
};
const privateOrdersV3Api: Fields = {
    1: [ 'id' ], 2: [ 'clientId' ], 3: [ 'price' ], 4: [ 'quantity' ], 5: [ 'amount' ], 6: [ 'avgPrice' ],
    7: [ 'orderType', 'int32' ], 8: [ 'tradeType', 'int32' ], 9: [ 'isMaker', 'bool' ], 10: [ 'remainAmount' ],
    11: [ 'remainQuantity' ], 12: [ 'lastDealQuantity' ], 13: [ 'cumulativeQuantity' ], 14: [ 'cumulativeAmount' ],
    15: [ 'status', 'int32' ], 16: [ 'createTime', 'int64' ], 17: [ 'market' ], 18: [ 'triggerType', 'int32' ],
    19: [ 'triggerPrice' ], 20: [ 'state', 'int32' ], 21: [ 'ocoId' ], 22: [ 'routeFactor' ], 23: [ 'symbolId' ],
    24: [ 'marketId' ], 25: [ 'marketCurrencyId' ], 26: [ 'currencyId' ],
};
const publicBookTickerV3Api: Fields = {
    1: [ 'bidPrice' ], 2: [ 'bidQuantity' ], 3: [ 'askPrice' ], 4: [ 'askQuantity' ],
};
const privateDealsV3Api: Fields = {
    1: [ 'price' ], 2: [ 'quantity' ], 3: [ 'amount' ], 4: [ 'tradeType', 'int32' ], 5: [ 'isMaker', 'bool' ],
    6: [ 'isSelfTrade', 'bool' ], 7: [ 'tradeId' ], 8: [ 'clientOrderId' ], 9: [ 'orderId' ], 10: [ 'feeAmount' ],
    11: [ 'feeCurrency' ], 12: [ 'time', 'int64' ],
};
const privateAccountV3Api: Fields = {
    1: [ 'vcoinName' ], 2: [ 'coinId' ], 3: [ 'balanceAmount' ], 4: [ 'balanceAmountChange' ], 5: [ 'frozenAmount' ],
    6: [ 'frozenAmountChange' ], 7: [ 'type' ], 8: [ 'time', 'int64' ],
};
const publicSpotKlineV3Api: Fields = {
    1: [ 'interval' ], 2: [ 'windowStart', 'int64' ], 3: [ 'openingPrice' ], 4: [ 'closingPrice' ],
    5: [ 'highestPrice' ], 6: [ 'lowestPrice' ], 7: [ 'volume' ], 8: [ 'amount' ], 9: [ 'windowEnd', 'int64' ],
};
const publicMiniTickerV3Api: Fields = {
    1: [ 'symbol' ], 2: [ 'price' ], 3: [ 'rate' ], 4: [ 'zonedRate' ], 5: [ 'high' ], 6: [ 'low' ], 7: [ 'volume' ],
    8: [ 'quantity' ], 9: [ 'lastCloseRate' ], 10: [ 'lastCloseZonedRate' ], 11: [ 'lastCloseHigh' ],
    12: [ 'lastCloseLow' ],
};
const publicMiniTickersV3Api: Fields = {
    1: [ 'items', publicMiniTickerV3Api, 'repeated' ],
};
const publicBookTickerBatchV3Api: Fields = {
    1: [ 'items', publicBookTickerV3Api, 'repeated' ], 2: [ 'version' ], 3: [ 'lastOrderCreateTime', 'int64' ],
};
const publicIncreaseDepthsBatchV3Api: Fields = {
    1: [ 'items', publicIncreaseDepthsV3Api, 'repeated' ], 2: [ 'eventType' ],
};
const publicAggreDepthV3ApiItem: Fields = {
    1: [ 'price' ], 2: [ 'quantity' ],
};
const publicAggreDepthsV3Api: Fields = {
    1: [ 'asks', publicAggreDepthV3ApiItem, 'repeated' ], 2: [ 'bids', publicAggreDepthV3ApiItem, 'repeated' ],
    3: [ 'eventType' ], 4: [ 'fromVersion' ], 5: [ 'toVersion' ], 6: [ 'lastOrderCreateTime', 'int64' ],
};
const publicAggreDealsV3ApiItem: Fields = {
    1: [ 'price' ], 2: [ 'quantity' ], 3: [ 'tradeType', 'int32' ], 4: [ 'time', 'int64' ], 5: [ 'tradeId' ],
};
const publicAggreDealsV3Api: Fields = {
    1: [ 'deals', publicAggreDealsV3ApiItem, 'repeated' ], 2: [ 'eventType' ],
};
const publicAggreBookTickerV3Api: Fields = {
    1: [ 'bidPrice' ], 2: [ 'bidQuantity' ], 3: [ 'askPrice' ], 4: [ 'askQuantity' ], 5: [ 'version' ],
    6: [ 'lastOrderCreateTime', 'int64' ],
};
const pushDataV3ApiWrapper: Fields = {
    1: [ 'channel' ], 301: [ 'publicDeals', publicDealsV3Api ],
    302: [ 'publicIncreaseDepths', publicIncreaseDepthsV3Api ], 303: [ 'publicLimitDepths', publicLimitDepthsV3Api ],
    304: [ 'privateOrders', privateOrdersV3Api ], 305: [ 'publicBookTicker', publicBookTickerV3Api ],
    306: [ 'privateDeals', privateDealsV3Api ], 307: [ 'privateAccount', privateAccountV3Api ],
    308: [ 'publicSpotKline', publicSpotKlineV3Api ], 309: [ 'publicMiniTicker', publicMiniTickerV3Api ],
    310: [ 'publicMiniTickers', publicMiniTickersV3Api ], 311: [ 'publicBookTickerBatch', publicBookTickerBatchV3Api ],
    312: [ 'publicIncreaseDepthsBatch', publicIncreaseDepthsBatchV3Api ],
    313: [ 'publicAggreDepths', publicAggreDepthsV3Api ], 314: [ 'publicAggreDeals', publicAggreDealsV3Api ],
    315: [ 'publicAggreBookTicker', publicAggreBookTickerV3Api ], 3: [ 'symbol' ], 4: [ 'symbolId' ],
    5: [ 'createTime', 'int64' ], 6: [ 'sendTime', 'int64' ],
};
const orderChange: Fields = {
    1: [ 'orderId' ], 2: [ 'positionId', 'int64' ], 3: [ 'openType', 'int32' ], 4: [ 'side', 'int32' ], 5: [ 'price' ],
    6: [ 'vol' ], 7: [ 'remainVol' ], 8: [ 'dealAvgPrice' ], 9: [ 'dealVol' ], 10: [ 'state', 'int32' ],
    11: [ 'version', 'int64' ], 12: [ 'category', 'int32' ], 13: [ 'orderType', 'int64' ], 14: [ 'symbol' ],
    15: [ 'orderMargin' ], 16: [ 'takerFee' ], 17: [ 'makerFee' ], 18: [ 'profit' ], 19: [ 'feeCurrency' ],
    20: [ 'usedMargin' ], 21: [ 'leverage', 'int32' ], 22: [ 'errorCode', 'int64' ], 23: [ 'externalOid' ],
    24: [ 'marketOrderLevel', 'int32' ], 25: [ 'positionMode', 'int32' ], 26: [ 'reduceOnly', 'bool' ],
    27: [ 'createTime', 'int64' ], 28: [ 'updateTime', 'int64' ], 29: [ 'bboTypeNum', 'int32' ],
    30: [ 'makerFeeRate' ], 31: [ 'takerFeeRate' ], 32: [ 'bizSource', 'int32' ], 33: [ 'sideType' ],
    34: [ 'positionType' ],
};
const assetChange: Fields = {
    1: [ 'currency' ], 2: [ 'availableBalance' ], 3: [ 'frozenBalance' ], 4: [ 'positionMargin' ], 5: [ 'bonus' ],
};
const bonusNotify: Fields = {
    1: [ 'c' ], 2: [ 'b' ], 3: [ 'be', 'int64' ], 4: [ 'g', 'bool' ], 5: [ 'ret', 'int64' ], 6: [ 'rea' ],
};
const leverageMode: Fields = {
    1: [ 'lm', 'int32' ],
};
const liquidate: Fields = {
    1: [ 'notifyType', 'int32' ], 2: [ 'openType', 'int32' ], 3: [ 'dn' ], 4: [ 'dne' ], 5: [ 'multiAssets', 'bool' ],
    6: [ 'marginRate' ],
};
const notifyGeneric: Fields = {
    1: [ 'type', 'int32' ], 2: [ 'param', liquidate ],
};
const liquidateRiskChange: Fields = {
    1: [ 'symbol' ], 2: [ 'positionId', 'int64' ], 3: [ 'liquidatePrice' ], 4: [ 'marginRatio' ],
    5: [ 'adlLevel', 'int32' ],
};
const orderSide: string[] = [ 'ORDER_SIDE_UNKNOWN', 'BID_OPEN_LONG', 'BID_CLOSE_SHORT', 'ASK_OPEN_SHORT', 'ASK_CLOSE_LONG' ];
const positionMode: string[] = [ 'POSITION_MODE_UNKNOWN', 'HEDGE_MODE', 'ONE_WAY_MODE' ];
const marketOrderDeal: Fields = {
    1: [ 'id', 'int64' ], 2: [ 's' ], 3: [ 'uid', 'int64' ], 4: [ 'oid', 'int64' ], 5: [ 'pid', 'int64' ],
    6: [ 'ouid', 'int64' ], 7: [ 'ooid', 'int64' ], 8: [ 'os', orderSide ], 9: [ 'p' ], 10: [ 'v' ], 11: [ 'fc' ],
    12: [ 'f' ], 13: [ 'pf' ], 14: [ 'it', 'bool' ], 15: [ 'm', 'bool' ], 16: [ 't', 'int64' ],
    17: [ 'pm', positionMode ],
};
const orderDealDetail: Fields = {
    1: [ 'id' ], 2: [ 'symbol' ], 3: [ 'side', 'int32' ], 4: [ 'vol' ], 5: [ 'price' ], 6: [ 'feeCurrency' ],
    7: [ 'fee' ], 8: [ 'timestamp', 'int64' ], 9: [ 'profit' ], 10: [ 'taker', 'bool' ], 11: [ 'category', 'int32' ],
    12: [ 'orderId' ], 13: [ 'isSelf', 'bool' ], 14: [ 'externalOid' ], 15: [ 'positionMode', 'int32' ],
    16: [ 'reduceOnly', 'bool' ], 17: [ 'opponentUid', 'int64' ],
};
const contractPlanOrder: Fields = {
    1: [ 'id' ], 2: [ 'symbol' ], 3: [ 'leverage', 'int32' ], 4: [ 'side', 'int32' ], 5: [ 'triggerPrice' ],
    6: [ 'price' ], 7: [ 'vol' ], 8: [ 'openType', 'int32' ], 9: [ 'triggerType', 'int32' ], 10: [ 'state', 'int32' ],
    11: [ 'executeCycle', 'int32' ], 12: [ 'trend', 'int32' ], 13: [ 'orderType', 'int32' ], 14: [ 'orderId' ],
    15: [ 'errorCode', 'int32' ], 16: [ 'marketOrderLevel', 'int32' ], 17: [ 'createTime', 'int64' ],
    18: [ 'updateTime', 'int64' ], 19: [ 'positionMode', 'int32' ], 20: [ 'lossTrend', 'int32' ],
    21: [ 'profitTrend', 'int32' ], 22: [ 'stopLossPrice' ], 23: [ 'takeProfitPrice' ], 24: [ 'reduceOnly', 'bool' ],
    25: [ 'ensureStopLoss', 'int32' ], 26: [ 'extraTakerFeeRate' ],
};
const positionModeResult: Fields = {
    1: [ 'positionMode', 'int32' ],
};
const positionDeductFee: Fields = {
    1: [ 'currency' ], 2: [ 'deductFee' ], 3: [ 'convertSettleFee' ],
};
const positionChange: Fields = {
    1: [ 'positionId', 'int64' ], 2: [ 'symbol' ], 3: [ 'state', 'int32' ], 4: [ 'holdVol' ], 5: [ 'frozenVol' ],
    6: [ 'closeVol' ], 7: [ 'holdAvgPrice' ], 8: [ 'holdAvgPriceFullyScale' ], 9: [ 'openAvgPrice' ],
    10: [ 'openAvgPriceFullyScale' ], 11: [ 'closeAvgPrice' ], 12: [ 'liquidatePrice' ], 13: [ 'oim' ], 14: [ 'im' ],
    15: [ 'mm' ], 16: [ 'holdFee' ], 17: [ 'realised' ], 18: [ 'adlLevel', 'int32' ], 19: [ 'positionType', 'int32' ],
    20: [ 'openType', 'int32' ], 21: [ 'leverage', 'int32' ], 22: [ 'autoAddIm', 'bool' ], 23: [ 'pnl' ],
    24: [ 'marginRatio' ], 25: [ 'createTime', 'int64' ], 26: [ 'updateTime', 'int64' ], 27: [ 'version', 'int64' ],
    28: [ 'newOpenAvgPrice' ], 29: [ 'newCloseAvgPrice' ], 30: [ 'closeProfitLoss' ], 31: [ 'fee' ],
    32: [ 'deductFeeList', positionDeductFee, 'repeated' ], 33: [ 'makerFeeRate' ], 34: [ 'takerFeeRate' ],
};
const positionReverseChangeExtendEntry: Fields = {
    1: [ 'key' ], 2: [ 'value' ],
};
const positionReverseChange: Fields = {
    1: [ 'contractId', 'int32' ], 2: [ 'positionId', 'int64' ], 3: [ 'state', 'int32' ], 4: [ 'errorCode', 'int32' ],
    5: [ 'extend', positionReverseChangeExtendEntry, 'map' ],
};
const userPreference: Fields = {
    1: [ 'key' ], 2: [ 'value' ],
};
const contractStopOrder: Fields = {
    1: [ 'symbol' ], 2: [ 'orderId' ], 3: [ 'lossTrend', 'int32' ], 4: [ 'profitTrend', 'int32' ],
    5: [ 'stopLossPrice' ], 6: [ 'takeProfitPrice' ], 7: [ 'ensureStopLoss', 'int32' ], 8: [ 'extraTakerFeeRate' ],
};
const contractUserRiskLimit: Fields = {
    1: [ 'level', 'int32' ], 2: [ 'maxVol' ], 3: [ 'mmr' ], 4: [ 'imr' ], 5: [ 'maxLeverage', 'int32' ],
    6: [ 'symbol' ], 7: [ 'positionType', 'int32' ], 8: [ 'riskSource', 'int32' ], 9: [ 'leverage', 'int32' ],
    10: [ 'openType', 'int32' ], 11: [ 'limitBySys', 'bool' ], 12: [ 'maxVolView' ],
};
const contractStopPlanOrder: Fields = {
    1: [ 'id', 'int64' ], 2: [ 'orderId' ], 3: [ 'symbol' ], 4: [ 'positionId' ], 5: [ 'lossTrend', 'int32' ],
    6: [ 'profitTrend', 'int32' ], 7: [ 'stopLossPrice' ], 8: [ 'takeProfitPrice' ], 9: [ 'state', 'int32' ],
    10: [ 'triggerSide', 'int32' ], 11: [ 'positionType', 'int32' ], 12: [ 'vol' ], 13: [ 'realityVol' ],
    14: [ 'placeOrderId' ], 15: [ 'errorCode', 'int32' ], 16: [ 'version', 'int32' ], 17: [ 'isFinished', 'int32' ],
    18: [ 'profitLossVolType' ], 19: [ 'takeProfitVol' ], 20: [ 'stopLossVol' ], 21: [ 'createTime', 'int64' ],
    22: [ 'updateTime', 'int64' ], 23: [ 'volType', 'int32' ], 24: [ 'takeProfitReverse', 'int32' ],
    25: [ 'stopLossReverse', 'int32' ], 26: [ 'closeTryTimes', 'int32' ], 27: [ 'reverseTryTimes', 'int32' ],
    28: [ 'reverseErrorCode', 'int32' ], 29: [ 'stopLossType', 'int32' ], 30: [ 'stopLossOrderPrice' ],
    31: [ 'ensureStopLoss', 'int32' ], 32: [ 'extraTakerFeeRate' ],
};
const contractTrackOrder: Fields = {
    1: [ 'id' ], 2: [ 'symbol' ], 3: [ 'leverage', 'int32' ], 4: [ 'side', 'int32' ], 5: [ 'vol' ],
    6: [ 'openType', 'int32' ], 7: [ 'trend', 'int32' ], 8: [ 'activePrice' ], 9: [ 'markPrice' ],
    10: [ 'backType', 'int32' ], 11: [ 'backValue' ], 12: [ 'triggerPrice' ], 13: [ 'triggerType', 'int32' ],
    14: [ 'orderId', 'int64' ], 15: [ 'errorCode', 'int32' ], 16: [ 'state', 'int32' ], 17: [ 'createTime', 'int64' ],
    18: [ 'updateTime', 'int64' ], 19: [ 'positionMode', 'int32' ], 20: [ 'reduceOnly', 'bool' ],
};
const orderChase: Fields = {
    1: [ 'ec', 'int32' ], 2: [ 's' ],
};
const eventContractPositionChange: Fields = {
    1: [ 'positionId', 'int64' ], 2: [ 'symbol' ], 3: [ 'side' ], 4: [ 'payRate' ], 5: [ 'amount' ],
    6: [ 'openPrice' ], 7: [ 'closePrice' ], 8: [ 'rewardAmount' ], 9: [ 'rewardAmountUsdt' ], 10: [ 'state' ],
    11: [ 'closeResult' ], 12: [ 'createTime', 'int64' ], 13: [ 'closeTime', 'int64' ], 14: [ 'pnlAmount' ],
};
const gridAssetTransferResult: Fields = {
    1: [ 'robotId', 'int32' ], 2: [ 'status', 'int32' ], 3: [ 'type', 'int32' ], 4: [ 'amount' ], 5: [ 'currency' ],
};
const gridContractRobot: Fields = {
    1: [ 'robotId', 'int32' ], 2: [ 'symbol' ], 3: [ 'side', 'int32' ], 4: [ 'priceRangeMin' ], 5: [ 'priceRangeMax' ],
    6: [ 'gridQuantity', 'int32' ], 7: [ 'leverage', 'int32' ], 8: [ 'initialInvestment' ], 9: [ 'stopTopPrice' ],
    10: [ 'stopBottomPrice' ], 11: [ 'state', 'int32' ], 12: [ 'startTime', 'int64' ], 13: [ 'createTime', 'int64' ],
    14: [ 'stopTime', 'int64' ], 15: [ 'matchedTrades', 'int32' ], 16: [ 'totalInvestment' ], 17: [ 'totalProfit' ],
    18: [ 'gridMode', 'int32' ], 19: [ 'stopCase', 'int32' ], 20: [ 'startPrice' ], 21: [ 'matchedProfit' ],
    22: [ 'unmatchedPnL' ], 23: [ 'totalWithdraw' ], 24: [ 'totalFee' ], 25: [ 'totalFundingFee' ], 26: [ 'equity' ],
    27: [ 'availableBalance' ], 28: [ 'cashBalance' ], 29: [ 'takeProfitAmount' ], 30: [ 'stopLossAmount' ],
    31: [ 'robotTpStopType' ], 32: [ 'robotSlStopType' ], 33: [ 'insufficientBalance', 'bool' ],
    34: [ 'isAiCreate', 'int32' ], 35: [ 'activityId', 'int64' ], 36: [ 'combineStopParam', 'int32' ],
    37: [ 'pauseType', 'int32' ], 38: [ 'resumeTime', 'int64' ],
};
const ucenterFaceAuthNotify: Fields = {
    1: [ 'status', 'int32' ],
};
const openMultiAssetsResult: Fields = {
    1: [ 'openMultiAssets', 'bool' ],
};
const contractBlackWhite: Fields = {
    1: [ 'configType' ], 2: [ 'listType' ],
};
const userTradeDeposit: Fields = {
    1: [ 'tp' ], 2: [ 'rid', 'int64' ], 3: [ 'tamt' ], 4: [ 'damt' ], 5: [ 'st' ], 6: [ 'ts', 'int64' ],
    7: [ 'pc', 'int32' ], 8: [ 'cuf', 'int32' ], 9: [ 'cfcf' ], 10: [ 'cfda' ],
};
const mdayReward: Fields = {
    1: [ 'rewardQuantity' ], 2: [ 'rewardCurrency' ],
};
const mdayPush: Fields = {
    1: [ 'activityType' ], 2: [ 'activityId' ], 3: [ 'eventType' ], 4: [ 'futureTradeAmount' ],
    5: [ 'nextLevelDrawCount', 'int64' ], 6: [ 'nextLevelTotalAmount' ], 7: [ 'maxDrawCount', 'bool' ],
    8: [ 'rewardList', mdayReward, 'repeated' ],
};
const chaseLimitOrderNotify: Fields = {
    1: [ 'symbol' ], 2: [ 'side', 'int32' ], 3: [ 'notifyType', 'int32' ], 4: [ 'errorCode', 'int32' ],
    5: [ 'orderId', 'int64' ],
};
const spotEarnAssetAddMargin: Fields = {
    1: [ 'titleCode' ], 2: [ 'textCode' ], 3: [ 'symbol' ], 4: [ 'side', 'int32' ], 5: [ 'type', 'int32' ],
};
const spotEarnAssetCreateOrder: Fields = {
    1: [ 'titleCode' ], 2: [ 'textCode' ], 3: [ 'symbol' ], 4: [ 'side', 'int32' ], 5: [ 'type', 'int32' ],
};
const coupon: Fields = {
    1: [ 'couponId' ], 2: [ 'couponInnerName' ], 3: [ 'bizType' ], 4: [ 'couponType' ], 5: [ 'state' ],
    6: [ 'awardType' ], 7: [ 'couponAmount' ], 8: [ 'settleAmount' ], 9: [ 'currency' ], 10: [ 'grantTime', 'int64' ],
    11: [ 'beginTime', 'int64' ], 12: [ 'settleTime', 'int64' ], 13: [ 'expireTime', 'int64' ],
    14: [ 'kycLevel', 'int32' ], 15: [ 'orderId' ], 16: [ 'positionId' ],
};
const eighthAnniversaryProfitConfigDetail: Fields = {
    1: [ 'num' ],
};
const eighthAnniversaryProfitConfig: Fields = {
    1: [ 'detail', eighthAnniversaryProfitConfigDetail, 'repeated' ],
};
const eighthAnniversaryProfit: Fields = {
    1: [ 'singleProfit', eighthAnniversaryProfitConfig ],
};
const eighthAnniversaryRule: Fields = {
    1: [ 'target' ], 2: [ 'ruleCurrentProgress' ], 3: [ 'calculationMethod' ],
    4: [ 'currencyNames', undefined, 'repeated' ], 5: [ 'currencyIds', undefined, 'repeated' ],
};
const eighthAnniversaryTask: Fields = {
    1: [ 'taskId', 'int64' ], 2: [ 'parTaskId', 'int64' ], 3: [ 'name' ], 4: [ 'taskState', 'int32' ],
    5: [ 'profits', eighthAnniversaryProfit, 'repeated' ], 6: [ 'rules', eighthAnniversaryRule, 'repeated' ],
    7: [ 'startTime', 'int64' ], 8: [ 'endTime', 'int64' ],
};
const eighthAnniversaryPush: Fields = {
    1: [ 'contractUid', 'int64' ], 2: [ 'taskList', eighthAnniversaryTask, 'repeated' ],
};
const indexPrice: Fields = {
    1: [ 'symbol' ], 2: [ 'price' ],
};
const commonConfigConfigEntry: Fields = {
    1: [ 'key' ], 2: [ 'value' ],
};
const commonConfig: Fields = {
    1: [ 'config', commonConfigConfigEntry, 'map' ],
};
const contractExtra: Fields = {
    1: [ 'symbol' ], 2: [ 'triggerProtect' ], 3: [ 'appraisal', 'int32' ], 4: [ 'showAppraisalCountdown', 'int32' ],
    5: [ 'appraisalEndTime', 'int64' ], 6: [ 'automaticDelivery', 'int32' ], 7: [ 'deliveryTime', 'int64' ],
    8: [ 'deliveryPriceTrend', 'int32' ], 9: [ 'type', 'int32' ], 10: [ 'stopOnlyFair', 'bool' ],
    11: [ 'preMarket', 'bool' ], 12: [ 'typeLabel', 'int32' ], 13: [ 'riskLimitRate' ],
};
const riskLimitType: string[] = [ 'RISKLIMIT_TYPE_UNKNOWN', 'BY_VOLUME', 'BY_VALUE' ];
const riskLimitMode: string[] = [ 'RISK_LIMIT_MODE_UNKNOWN', 'INCREASE', 'CUSTOM' ];
const riskLimit: Fields = {
    1: [ 'level', 'int32' ], 2: [ 'maxVol' ], 3: [ 'mmr' ], 4: [ 'imr' ], 5: [ 'maxLeverage', 'int32' ],
};
const contractFeeRate: Fields = {
    1: [ 'minLeverage', 'int32' ], 2: [ 'maxLeverage', 'int32' ], 3: [ 'takerFeeRate' ], 4: [ 'makerFeeRate' ],
    5: [ 'minTieredDealAmount' ], 6: [ 'maxTieredDealAmount' ],
};
const contract: Fields = {
    1: [ 'symbol' ], 2: [ 'displayName' ], 3: [ 'displayNameEn' ], 4: [ 'positionOpenType', 'int32' ],
    5: [ 'baseCoin' ], 6: [ 'quoteCoin' ], 7: [ 'baseCoinName' ], 8: [ 'quoteCoinName' ], 9: [ 'futureType', 'int32' ],
    10: [ 'settleCoin' ], 11: [ 'contractSize' ], 12: [ 'minLeverage', 'int32' ], 13: [ 'maxLeverage', 'int32' ],
    14: [ 'priceScale', 'int32' ], 15: [ 'volScale', 'int32' ], 16: [ 'amountScale', 'int32' ], 17: [ 'priceUnit' ],
    18: [ 'volUnit' ], 19: [ 'minVol' ], 20: [ 'maxVol' ], 21: [ 'limitMaxVol' ], 22: [ 'bidLimitPriceRate' ],
    23: [ 'askLimitPriceRate' ], 24: [ 'takerFeeRate' ], 25: [ 'makerFeeRate' ], 26: [ 'maintenanceMarginRate' ],
    27: [ 'initialMarginRate' ], 28: [ 'riskBaseVol' ], 29: [ 'riskIncrVol' ], 30: [ 'riskIncrMmr' ],
    31: [ 'riskIncrImr' ], 32: [ 'riskLevelLimit', 'int32' ], 33: [ 'priceCoefficientVariation' ],
    34: [ 'indexOrigin', undefined, 'repeated' ], 35: [ 'state', 'int32' ], 36: [ 'isNew', 'bool' ],
    37: [ 'isHot', 'bool' ], 38: [ 'isHidden', 'bool' ], 39: [ 'conceptPlate', undefined, 'repeated' ],
    40: [ 'riskLimitType', riskLimitType ], 41: [ 'triggerProtect' ], 42: [ 'maxNumOrders', 'int32', 'repeated' ],
    43: [ 'depthStepList', undefined, 'repeated' ], 44: [ 'riskLongShortSwitch', 'int32' ], 45: [ 'riskBaseVolLong' ],
    46: [ 'riskIncrVolLong' ], 47: [ 'riskBaseVolShort' ], 48: [ 'riskIncrVolShort' ], 49: [ 'openingTime', 'int64' ],
    50: [ 'openingCountdownOption', 'int32' ], 51: [ 'conceptPlateId', 'int32', 'repeated' ],
    52: [ 'riskLimitMode', riskLimitMode ], 53: [ 'riskLimitCustom', riskLimit, 'repeated' ],
    54: [ 'liquidationFeeRate' ], 55: [ 'feeRateMode', 'int32' ],
    56: [ 'leverageFeeRates', contractFeeRate, 'repeated' ], 57: [ 'tieredFeeRates', contractFeeRate, 'repeated' ],
    58: [ 'tieredDealAmount' ], 59: [ 'tieredEffectiveDay', 'int32' ], 60: [ 'tieredExcludeZeroFee', 'bool' ],
    61: [ 'tieredAppointContract', 'bool' ], 62: [ 'tieredExcludeContractId', 'bool' ],
    63: [ 'tieredContractIds', 'int32', 'repeated' ], 64: [ 'tagIdList', 'int64', 'repeated' ],
};
const deal: Fields = {
    1: [ 'p' ], 2: [ 'v' ], 3: [ 't', 'int32' ], 4: [ 'o', 'int32' ], 5: [ 'm', 'int32' ], 6: [ 'ts', 'int64' ],
    7: [ 'i', 'int64' ], 8: [ 'cts', 'int64' ],
};
const deals: Fields = {
    1: [ 'deals', deal, 'repeated' ],
};
const cycleConfig: Fields = {
    1: [ 'val', 'int32' ], 2: [ 'upPayRate' ], 3: [ 'downPayRate' ],
};
const cycleConfigList: Fields = {
    1: [ 'cycleConfigs', cycleConfig, 'repeated' ],
};
const eventContractCycleconfigmapEntry: Fields = {
    1: [ 'key' ], 2: [ 'value', cycleConfigList ],
};
const eventContract: Fields = {
    1: [ 'contractId', 'int32' ], 2: [ 'symbol' ], 3: [ 'baseCoin' ], 4: [ 'quoteCoin' ], 5: [ 'baseCoinName' ],
    6: [ 'quoteCoinName' ], 7: [ 'settleCoin' ], 8: [ 'baseCoinIconUrl' ], 9: [ 'investMinAmount' ],
    10: [ 'investMaxAmount' ], 11: [ 'sort', 'int32' ],
    12: [ 'cycleConfigMap', eventContractCycleconfigmapEntry, 'map' ], 13: [ 'state' ], 14: [ 'amountScale', 'int32' ],
    15: [ 'payRateScale', 'int32' ], 16: [ 'indexPriceScale', 'int32' ], 17: [ 'availableScale', 'int32' ],
    18: [ 'type', 'int32' ],
};
const gridContractRiskInfo: Fields = {
    1: [ 'longRiskInfo', riskLimit ], 2: [ 'shortRiskInfo', riskLimit ],
};
const gridContract: Fields = {
    1: [ 'symbol' ], 2: [ 'maxLeverage', 'int32' ], 3: [ 'gridQuantityLimit', 'int32' ],
    4: [ 'priceBottomPercentage' ], 5: [ 'priceTopPercentage' ], 6: [ 'minProfitSpread' ],
    7: [ 'amountScale', 'int32' ], 8: [ 'baseCoin' ], 9: [ 'baseCoinName' ], 10: [ 'baseCoinIconUrl' ],
    11: [ 'quoteCoin' ], 12: [ 'quoteCoinName' ], 13: [ 'settleCoin' ], 14: [ 'state', 'int32' ],
    15: [ 'isReverse', 'bool' ], 16: [ 'contractSize' ], 17: [ 'takerFeeRate' ], 18: [ 'maintenanceMarginRate' ],
    19: [ 'priceScale', 'int32' ], 20: [ 'minVol' ], 21: [ 'volUnit' ], 22: [ 'priceUnit' ],
    23: [ 'riskInfo', gridContractRiskInfo ], 24: [ 'isDelete', 'int32' ], 25: [ 'liquidationFeeRate' ],
    26: [ 'feeRateMode', 'int32' ], 27: [ 'leverageFeeRates', contractFeeRate, 'repeated' ],
    28: [ 'contractId', 'int32' ],
};
const gridContractInvestMultiplier: Fields = {
    1: [ 'investMultiplier' ],
};
const usStocksContractTradeTimeChange: Fields = {
    1: [ 'contractIds', 'int32', 'repeated' ],
};
const marketOrderSetting: Fields = {
    1: [ 'symbol' ], 2: [ 'level', 'int32' ], 3: [ 'maxLevel', 'int32' ], 4: [ 'priceLimitRate1' ],
    5: [ 'priceLimitRate2' ], 6: [ 'threshold', 'int64' ],
};
const interval: string[] = [ 'UNKNOWN', 'Second1', 'Min1', 'Min5', 'Min15', 'Min30', 'Min60', 'Hour4', 'Hour8', 'Day1', 'Week1', 'Month1' ];
const wsKLine: Fields = {
    1: [ 'symbol' ], 2: [ 'interval', interval ], 3: [ 't', 'int64' ], 4: [ 'o' ], 5: [ 'c' ], 6: [ 'h' ], 7: [ 'l' ],
    8: [ 'a' ], 9: [ 'q' ], 10: [ 'ro' ], 11: [ 'rc' ], 12: [ 'rh' ], 13: [ 'rl' ],
};
const fundingRate: Fields = {
    1: [ 'symbol' ], 2: [ 'rate' ], 3: [ 'nextSettleTime', 'int64' ], 4: [ 'fundingType', 'int64' ],
};
const fairPrice: Fields = {
    1: [ 'symbol' ], 2: [ 'price' ],
};
const depthItem: Fields = {
    1: [ 'price' ], 2: [ 'vol' ], 3: [ 'count', 'int32' ],
};
const depthStepInfo: Fields = {
    1: [ 'asks', depthItem, 'repeated' ], 2: [ 'bids', depthItem, 'repeated' ], 3: [ 'version', 'int64' ],
    6: [ 'bidMarketLevelPrice' ], 7: [ 'askMarketLevelPrice' ], 8: [ 'ct', 'int64' ],
};
const depthInfo: Fields = {
    1: [ 'asks', depthItem, 'repeated' ], 2: [ 'bids', depthItem, 'repeated' ], 3: [ 'version', 'int64' ],
    4: [ 'cts', 'int64' ],
};
const depthMerge: Fields = {
    1: [ 'asks', depthItem, 'repeated' ], 2: [ 'bids', depthItem, 'repeated' ], 3: [ 'beginVersion', 'int64' ],
    4: [ 'endVersion', 'int64' ], 5: [ 'timestamp', 'int64' ], 6: [ 'cts', 'int64' ],
};
const tickerDetail: Fields = {
    1: [ 'symbol' ], 2: [ 'lastPrice' ], 3: [ 'riseFallRate' ], 4: [ 'fairPrice' ], 5: [ 'indexPrice' ],
    6: [ 'volume24' ], 7: [ 'amount24' ], 8: [ 'maxBidPrice' ], 9: [ 'minAskPrice' ], 10: [ 'lower24Price' ],
    11: [ 'high24Price' ], 12: [ 'timestamp', 'int64' ], 13: [ 'bid1' ], 14: [ 'ask1' ], 15: [ 'holdVol' ],
    16: [ 'riseFallValue' ], 17: [ 'fundingRate' ], 18: [ 'zone' ], 19: [ 'riseFallRates', undefined, 'repeated' ],
    20: [ 'riseFallRatesOfTimezone', undefined, 'repeated' ],
};
const ticker: Fields = {
    1: [ 'symbol' ], 2: [ 'lastPrice' ], 3: [ 'riseFallRate' ], 4: [ 'fairPrice' ], 5: [ 'indexPrice' ],
    6: [ 'volume24' ], 7: [ 'amount24' ], 8: [ 'maxBidPrice' ], 9: [ 'minAskPrice' ], 10: [ 'lower24Price' ],
    11: [ 'high24Price' ], 12: [ 'timestamp', 'int64' ],
};
const tickerList: Fields = {
    1: [ 'ticker', ticker, 'repeated' ],
};
const tick: Fields = {
    1: [ 'symbol' ], 2: [ 'lp' ], 3: [ 'rfr' ], 4: [ 'fp' ], 5: [ 'ip' ], 6: [ 'v24' ], 7: [ 'a24' ], 8: [ 'maxB' ],
    9: [ 'minA' ], 10: [ 'lp24' ], 11: [ 'hp24' ], 12: [ 'ts', 'int64' ],
};
const tickList: Fields = {
    1: [ 'tick', tick, 'repeated' ],
};
const tickIncrement: Fields = {
    1: [ 'symbol' ], 2: [ 'lp' ], 3: [ 'rfr' ], 4: [ 'fp' ], 5: [ 'ip' ], 6: [ 'v24' ], 7: [ 'a24' ], 8: [ 'maxB' ],
    9: [ 'minA' ], 10: [ 'lp24' ], 11: [ 'hp24' ], 12: [ 'ts', 'int64' ], 13: [ 'cid', 'int32' ],
};
const tickIncrementList: Fields = {
    1: [ 'tickIncrement', tickIncrement, 'repeated' ],
};
const externalDepth: Fields = {
    1: [ 'price' ], 2: [ 'vol' ],
};
const allTickOrderBook: Fields = {
    1: [ 's' ], 2: [ 'q', 'int64' ], 3: [ 't', 'int64' ], 4: [ 'asks', externalDepth, 'repeated' ],
    5: [ 'bids', externalDepth, 'repeated' ],
};
const polygonLULD: Fields = {
    1: [ 'sym' ], 2: [ 'h' ], 3: [ 'l' ], 4: [ 'i', 'int32', 'repeated' ], 5: [ 't', 'int64' ], 6: [ 'q', 'int64' ],
    7: [ 'z', 'int32' ],
};
const polygonQuotes: Fields = {
    1: [ 'sym' ], 2: [ 'bx', 'int32' ], 3: [ 'bp' ], 4: [ 'bs', 'int32' ], 5: [ 'ax', 'int32' ], 6: [ 'ap' ],
    7: [ 'as', 'int32' ], 8: [ 'c', 'int32' ], 9: [ 'i', 'int32', 'repeated' ], 10: [ 't', 'int64' ],
    11: [ 'q', 'int64' ], 12: [ 'z', 'int32' ],
};
const contractWrapper: Fields = {
    1: [ 'symbol' ], 2: [ 'channel' ], 3: [ 'ts', 'int64' ], 1001: [ 'orderChange', orderChange ],
    1002: [ 'assetChange', assetChange ], 1003: [ 'bonusNotify', bonusNotify ], 1004: [ 'leverageMode', leverageMode ],
    1005: [ 'notifyGeneric', notifyGeneric ], 1006: [ 'liquidateRiskChange', liquidateRiskChange ],
    1007: [ 'marketOrderDeal', marketOrderDeal ], 1008: [ 'orderDealDetail', orderDealDetail ],
    1009: [ 'contractPlanOrder', contractPlanOrder ], 1010: [ 'positionModeResult', positionModeResult ],
    1011: [ 'positionChange', positionChange ], 1012: [ 'positionReverseChange', positionReverseChange ],
    1013: [ 'userPreference', userPreference ], 1014: [ 'contractStopOrder', contractStopOrder ],
    1015: [ 'contractUserRiskLimit', contractUserRiskLimit ], 1016: [ 'contractStopPlanOrder', contractStopPlanOrder ],
    1017: [ 'contractTrackOrder', contractTrackOrder ], 1018: [ 'orderChase', orderChase ],
    1019: [ 'eventContractPositionChange', eventContractPositionChange ],
    1020: [ 'gridAssetTransferResult', gridAssetTransferResult ], 1021: [ 'gridContractRobot', gridContractRobot ],
    1022: [ 'ucenterFaceAuthNotify', ucenterFaceAuthNotify ], 1023: [ 'openMultiAssetsResult', openMultiAssetsResult ],
    1024: [ 'contractBlackWhite', contractBlackWhite ], 1025: [ 'userTradeDeposit', userTradeDeposit ],
    1026: [ 'mdayPush', mdayPush ], 1027: [ 'chaseLimitOrderNotify', chaseLimitOrderNotify ],
    1028: [ 'spotEarnAssetAddMargin', spotEarnAssetAddMargin ],
    1029: [ 'spotEarnAssetCreateOrder', spotEarnAssetCreateOrder ], 1030: [ 'coupon', coupon ],
    1031: [ 'eighthAnniversaryPush', eighthAnniversaryPush ], 2001: [ 'indexPrice', indexPrice ],
    2002: [ 'commonConfig', commonConfig ], 2003: [ 'contractExtra', contractExtra ], 2004: [ 'contract', contract ],
    2005: [ 'deal', deal ], 2006: [ 'deals', deals ], 2007: [ 'eventContract', eventContract ],
    2008: [ 'gridContract', gridContract ], 2009: [ 'gridContractInvestMultiplier', gridContractInvestMultiplier ],
    2010: [ 'usStocksContractTradeTimeChange', usStocksContractTradeTimeChange ],
    2100: [ 'marketOrderSetting', marketOrderSetting ], 2101: [ 'wsKline', wsKLine ],
    2102: [ 'fundingRate', fundingRate ], 2013: [ 'fairPrice', fairPrice ], 2014: [ 'depthStepInfo', depthStepInfo ],
    2015: [ 'depthInfo', depthInfo ], 2016: [ 'depthMerge', depthMerge ], 2017: [ 'tickerDetail', tickerDetail ],
    2018: [ 'tickerList', tickerList ], 2019: [ 'tickList', tickList ],
    2020: [ 'tickIncrementList', tickIncrementList ], 2021: [ 'allTickOrderBook', allTickOrderBook ],
    2022: [ 'polygonLULD', polygonLULD ], 2023: [ 'polygonQuotes', polygonQuotes ],
};

const utf8 = new TextDecoder ('utf-8', { 'ignoreBOM': true });

export function decodeBydfiProto (input: unknown, market: 'spot' | 'contract'): Dict {
    const data = (input instanceof ArrayBuffer) ? new Uint8Array (input) : input;
    if (!(data instanceof Uint8Array)) {
        throw new TypeError ('Expected a BYDFi binary WebSocket frame');
    }
    let pos = 0;
    const varint = (limit: number): bigint => {
        let value = 0n;
        for (let shift = 0n; pos < limit && shift < 64n; shift += 7n) {
            const byte = data[pos++];
            if (shift === 63n && byte > 1) {
                break;
            }
            value |= BigInt (byte & 127) << shift;
            if (byte < 128) {
                return value;
            }
        }
        throw new RangeError ('Invalid BYDFi protobuf varint');
    };
    const uint32 = (limit: number): number => {
        if (pos < limit && data[pos] < 128) {
            return data[pos++];
        }
        const n = Number (varint (limit));
        if (n > 0xffffffff) {
            throw new RangeError ('Invalid BYDFi protobuf tag or length');
        }
        return n;
    };
    const scalar = (kind: Scalar, value: bigint): string | number | boolean => {
        if (kind === 'int64') {
            return String (BigInt.asIntN (64, value));
        }
        if (kind === 'bool') {
            return value !== 0n;
        }
        const n = Number (BigInt.asIntN (32, value));
        return (kind === 'int32') ? n : (kind[n] ?? n);
    };
    const read = (fields: Fields, end: number): Dict => {
        const result: Dict = {};
        let groupDepth = 0;
        while (pos < end) {
            const tag = uint32 (end);
            if (tag < 8) {
                throw new RangeError ('Invalid BYDFi protobuf tag');
            }
            const wire = tag & 7;
            const field = (groupDepth === 0) ? fields[tag >>> 3] : undefined;
            if (wire === 0) {
                const n = varint (end);
                if (field !== undefined) {
                    const [ name, kind, mode ] = field;
                    if (typeof kind === 'string' || Array.isArray (kind)) {
                        const value = scalar (kind, n);
                        if (mode === 'repeated') {
                            (result[name] ??= []).push (value);
                        } else {
                            result[name] = value;
                        }
                    }
                }
            } else if (wire === 2) {
                const size = uint32 (end);
                const next = pos + size;
                if (next > end) {
                    throw new RangeError ('Truncated BYDFi protobuf field');
                }
                if (field !== undefined) {
                    const [ name, kind, mode ] = field;
                    if (typeof kind === 'string' || Array.isArray (kind)) {
                        if (mode === 'repeated') {
                            while (pos < next) {
                                (result[name] ??= []).push (scalar (kind, varint (next)));
                            }
                        }
                    } else {
                        const value = (kind === undefined) ? utf8.decode (data.subarray (pos, next)) : read (kind, next);
                        if (mode === 'repeated') {
                            (result[name] ??= []).push (value);
                        } else if (mode === 'map' && typeof value === 'object') {
                            const entries = result[name] ??= Object.create (null);
                            entries[value['key'] ?? ''] = value['value'] ?? '';
                        } else {
                            result[name] = value;
                        }
                    }
                }
                pos = next;
            } else if (wire === 1 || wire === 5) {
                pos += (wire === 1) ? 8 : 4;
            } else if (wire === 3) {
                groupDepth++;
            } else if (wire === 4 && groupDepth > 0) {
                groupDepth--;
            } else {
                throw new RangeError ('Invalid BYDFi protobuf wire type');
            }
        }
        if (pos !== end || groupDepth !== 0) {
            throw new RangeError ('Truncated BYDFi protobuf message');
        }
        return result;
    };
    return read ((market === 'spot') ? pushDataV3ApiWrapper : contractWrapper, data.length);
}
