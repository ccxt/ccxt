export type Int = number | undefined;
export type int = number;
export type Str = string | undefined;

/** unified network code; editors suggest the canonical codes, any other chain code is still accepted */
export type NetworkCode = 'ERC20' | 'TRC20' | 'BEP20' | 'SOL' | 'BTC' | 'BRC20' | 'ARBITRUM' | 'ARBITRUM_NOVA' | 'OPTIMISM' | 'BASE' | 'POL' | 'AVAXC' | 'AVAXX' | 'CRC20' | 'TON' | 'SUI' | 'APT' | 'NEAR' | 'XRP' | 'XLM' | 'LTC' | 'DOGE' | 'BCH' | 'ADA' | 'DOT' | 'ATOM' | 'ALGO' | 'HBAR' | 'KAVA' | 'ZKSYNCERA' | 'LINEA' | 'SCROLL' | 'MANTLE' | 'CELO' | 'FTM' | 'SONIC' | 'EOS' | 'XTZ' | (string & {});
export type Strings = string[] | undefined;
export type Num = number | undefined;
export type Bool = boolean | undefined;
// must be an integer in other langs
export type IndexType = number | string;
// nullable dict/list key for safe* lookups (undefined short-circuits in prop)
export type NullableIndexType = IndexType | undefined;
export type OrderSide = 'buy' | 'sell' | string;
export type OrderType = 'limit' | 'market' | string;
export type MarketType = 'spot' | 'margin' | 'swap' | 'cfd' | 'future' | 'option' | 'delivery' | 'index' | 'prediction';
export type SubType = 'linear' | 'inverse' | undefined;
export type DefaultType = 'spot' | 'margin' | 'option' | 'swap' | 'cfd' | 'future';
export type DefaultSubType = 'linear' | 'inverse';

export interface ExchangeOptions extends Dictionary<any> {
    defaultType?: DefaultType;
    defaultSubType?: DefaultSubType;
}

export interface Dictionary<T> {
    [key: string]: T;
}

// url trees are open-ended bags: exchanges nest arbitrary depth under
// 'api', 'test', 'hostnames', 'demo', ... and index them dynamically
export interface NestedDictionary {
    [key: string]: any;
}

export type Dict = Dictionary<any>;
export type NullableDict = Dict | undefined;

export type List = Array<any>;
export type NullableList = List | undefined;

// One endpoint leaf of an exchange's describe()['api'] tree. `Returns` is a phantom type parameter
// (e.g. `'klines': { 'cost': 1 } as Endpoint<List>`) with no runtime value, so the rate limiter still
// sees only the cost keys. build/generateImplicitAPI.ts reads it via the TypeScript compiler API to
// emit `Promise<List>` on the generated method; unannotated leaves use the permissive default. `Returns`
// is constrained to the decoded-JSON shapes so an unimportable type argument fails here, not in generated code.
export interface Endpoint<Returns extends Dict | List | string> {
    cost?: number;
    // never read at runtime — only the declared type of this member matters
    returns?: Returns;
}

/** Request parameters */
// type Params = Dictionary<string | number | boolean | string[]>;

export interface MinMax {
    min: Num;
    max: Num;
}

export interface FeeInterface {
    currency: Str;
    cost: Num;
    rate?: Num;
}

// intermediate fee bag carried through the Precise/safeTrade pipeline, before
// parseFeeNumeric() converts cost/rate to numbers; the unified Trade/Order fee is Fee
export interface FeeStringInterface {
    currency: Str;
    cost: Str;
    rate?: Str;
}

export interface TradingFeeInterface {
    info: any;
    symbol: Str;
    maker: Num;
    taker: Num;
    percentage: Bool;
    tierBased: Bool;
    // volume-tier fee schedule where the venue publishes one (cryptomus, onetrading):
    // { 'maker': [[volume, fee], ...], 'taker': [[volume, fee], ...] }, see wiki/Manual.md "Trading Fees"
    tiers?: Dict;
}

export type Fee = FeeInterface | undefined;

export type FeeString = FeeStringInterface | undefined;

export interface MarketMarginModes {
    isolated: Bool;
    cross: Bool;
}

export interface Precision {
    amount: Num
    price: Num
    cost?: Num
    base?: Num
    quote?: Num
}

export interface MarketInterface {
    id: Str;
    numericId?: Num;
    uppercaseId?: Str;
    lowercaseId?: Str;
    symbol: string;
    base: string;
    quote: string;
    baseId: Str;
    quoteId: Str;
    active: Bool;
    type: MarketType;
    subType?: SubType;
    spot: boolean;
    margin: Bool;
    swap: boolean;
    future: boolean;
    option: boolean;
    index?: Bool;
    cfd?: Bool;
    tokenized?: Bool;
    stock?: Bool;
    prediction?: Bool;
    contract: boolean;
    settle: Str;
    settleId: Str;
    contractSize: Num;
    linear: Bool;
    inverse: Bool;
    quanto?: Bool;
    expiry: Int;
    expiryDatetime: Str;
    strike: Num;
    optionType: Str;
    taker?: Num
    maker?: Num
    percentage?: Bool;
    tierBased?: Bool;
    feeSide?: Str;
    precision: Precision;
    marginModes?: MarketMarginModes;
    limits: {
        amount?: MinMax,
        cost?: MinMax,
        leverage?: MinMax,
        price?: MinMax,
        market?: MinMax,
    };
    created: Int;
    baseName?: Str;               // venue coin name used on the wire (dydx, hyperliquid)
    id2?: Str;                    // venue alternate market id (apex)
    product?: Str;                // asset class of the underlying: crypto, forex, stock, etf, bond, commodity, fiat, other, undefined
    instIdCode?: Int;             // venue numeric instrument code (okx)
    tiers?: Dict;                 // fee tiers (weex)
    info: any;
    // prediction venues: fetchMarkets rows are PredictionMarket-shaped
    market?: Str;
    marketType?: Str;
    executionModel?: Str;
    collateral?: Str;
    resolved?: Bool;
    resolvedOutcome?: Str;
    outcomes?: PredictionOutcome[];
    marketId?: Str; // raw exchange id, set by safeMarket on rows it builds for an unknown market
}

// Prediction-market structures (ccxt.prediction namespace).
// Hierarchy: Event -> Market -> Outcome. The Outcome is the tradeable unit; there is
// no `symbol` field — the handle is `outcome` ("MARKET:LABEL") and the raw exchange id
// is `outcomeId`. Prices are probabilities 0..1, amounts are shares, costs are collateral.

export interface PredictionFees {
    trading?: Num;       // per-trade taker/maker rate (fraction, e.g. 0.02 = 2%)
    resolution?: Num;    // fee taken from winnings at settlement (fraction)
}

export interface PredictionEvent {
    info: any;
    id: string;                  // raw exchange event id
    event: string;               // unified handle "US_ELECTION_2024"
    title?: Str;
    description?: Str;
    slug?: Str;
    category?: Str;
    tags?: string[];
    markets: PredictionMarket[]; // grouped ccxt market rows — outcomes is required here, so the
                                 // documented events[0]['markets'][0]['outcomes'][0] traversal
                                 // typechecks under strict mode
    mutuallyExclusive?: Bool;    // exactly one market in the event resolves YES
    active?: Bool;
    resolved?: Bool;
    volume?: Num;
    liquidity?: Num;
    created?: Int;
    createdDatetime?: Str;
    end?: Int;
    endDatetime?: Str;
    image?: Str;
    url?: Str;
    resolutionSource?: Str;
    lastUpdatedAt?: Int;
    lastUpdatedAtDatetime?: Str;
}

export interface PredictionMarket {
    info: any;
    id: string;                  // raw exchange market id
    market: string;              // unified handle "TRUMP_WIN_2024"
    event?: Str;
    marketType: 'binary' | 'categorical' | 'scalar' | Str;
    executionModel?: 'clob' | 'amm' | 'parimutuel' | Str;
    title?: Str;
    description?: Str;
    outcomes: PredictionOutcome[];   // 1..N (categorical can be > 2)
    underlying?: Str;            // scalar only
    floorStrike?: Num;           // scalar only
    capStrike?: Num;             // scalar only
    strikeType?: Str;            // scalar only
    collateral?: Str;            // quote currency symbol (USDC / USD1 / USD / ...)
    active?: Bool;
    closed?: Bool;
    resolved?: Bool;
    resolvedOutcome?: Str;       // winning outcome handle
    settlementValue?: Num;       // scalar: the realized number
    created?: Int;
    createdDatetime?: Str;
    end?: Int;
    endDatetime?: Str;
    volume?: Num;
    liquidity?: Num;
    openInterest?: Num;
    tickSize?: Num;
    limits?: { amount?: MinMax, cost?: MinMax };
    fees?: PredictionFees;
    resolutionSource?: Str;
    image?: Str;
    // market-row keys: parseMarket rows are cached in this.markets next to regular markets
    base?: Str;
    quote?: Str;
    settle?: Str;
    baseId?: Str;
    quoteId?: Str;
    settleId?: Str;
    type?: MarketType;
    spot?: Bool;
    margin?: Bool;
    swap?: Bool;
    future?: Bool;
    option?: Bool;
    prediction?: Bool;
    contract?: Bool;
    linear?: Bool;
    inverse?: Bool;
    contractSize?: Num;
    expiry?: Int;
    expiryDatetime?: Str;
    strike?: Num;
    optionType?: Str;
    taker?: Num;
    maker?: Num;
    percentage?: Bool;
    tierBased?: Bool;
    feeSide?: Str;
    precision?: Precision;
}

export interface PredictionOutcome {
    info: any;
    outcome: string;             // unified handle "TRUMP_WIN_2024:YES" — round-trips; ex.outcomes key
    outcomeId?: Str;             // raw exchange/on-chain id (token id / ticker / coin)
    label?: Str;                 // short human name "Yes"
    market?: Str;                // parent market handle
    marketId?: Str;
    event?: Str;
    price?: Num;                 // probability 0..1
    bid?: Num;
    ask?: Num;
    active?: Bool;
    winner?: Bool;               // resolved true (the settleFraction === 1 case)
    settleFraction?: Num;        // 0..1 fractional settlement
    precision?: Precision;       // outcome-level price/amount precision
    id?: Str;                    // same value as outcomeId, read by order/trade parsers
    negRisk?: Bool;              // polymarket neg-risk exchange flag, read by createOrder
}

// what safeOutcome / loadOutcome hand back: a cached outcome token, or the market the caller
// passed in as the fallback (which may carry no outcome identity keys)
export interface PredictionOutcomeHandle extends MarketInterface {
    outcome?: Str;
    outcomeId?: Str;
}

// a cached outcome token as held in ex.outcomes: market-shaped so it can be passed where a
// Market is expected, plus the outcome identity keys
export interface PredictionOutcomeMarket extends PredictionOutcomeHandle {
    outcome: string;
    outcomeId: string;
    label?: Str;
    market?: Str;
    marketId?: Str;
    event?: Str;
}

// Prediction trading structures are standalone — they do NOT extend the base unified
// types and carry only prediction-meaningful fields, with no `symbol`. `outcome` (the
// "MARKET:LABEL" handle) + `outcomeId` are the canonical identity; price = probability
// 0..1, amount = shares, cost = collateral. They map 1:1 onto standalone native structs
// in Go/C#/Java.
export interface PredictionOrder {
    // standalone (does not extend Order) — outcome-addressed identity, no symbol
    id: Str;
    clientOrderId: Str;
    datetime: Str;
    timestamp: Int;
    lastTradeTimestamp: Int;
    lastUpdateTimestamp?: Int;
    status: 'open' | 'closed' | 'canceled' | Str;
    type: Str;
    timeInForce?: Str;
    side: 'buy' | 'sell' | Str;
    price: Num;
    average?: Num;
    amount: Num;
    filled: Num;
    remaining: Num;
    cost: Num;
    fee: Fee;
    reduceOnly: Bool;
    postOnly: Bool;
    info: any;
    outcome: string;             // handle "TRUMP_WIN_2024:YES"
    outcomeId?: Str;
    label?: Str;
    market?: Str;
    event?: Str;
    trades: PredictionTrade[];
}

export interface PredictionTrade {
    // standalone (does not extend Trade) — outcome-addressed identity, no symbol
    info: any;                        // the original decoded JSON as is
    amount: Num;                  // amount of base currency
    datetime: Str;                // ISO8601 datetime with milliseconds;
    id: Str;                      // string trade id
    order: Str;                  // string order id or undefined/None/null
    price: Num;                   // float price in quote currency
    timestamp: Int;               // Unix timestamp in milliseconds
    type: Str;                   // order type, 'market', 'limit', ... or undefined/None/null
    side: 'buy' | 'sell' | Str;            // direction of the trade, 'buy' or 'sell'
    takerOrMaker: 'taker' | 'maker' | Str; // string, 'taker' or 'maker'
    cost: Num;                    // total cost (including fees), `price * amount`
    fee: Fee;
    outcome: string;
    outcomeId?: Str;
    label?: Str;
    market?: Str;
    realizedPnl?: Num;
}

export interface PredictionPosition {
    // standalone (does not extend Position) — outcome-addressed identity, no symbol
    id?: Str;
    info: any;
    timestamp?: Int;
    datetime?: Str;
    contracts?: Num;
    contractSize?: Num;
    side: Str;
    notional?: Num;
    unrealizedPnl?: Num;
    realizedPnl?: Num;
    collateral?: Num;
    entryPrice?: Num;
    markPrice?: Num;
    lastPrice?: Num;
    percentage?: Num;
    outcome: string;
    outcomeId?: Str;
    label?: Str;
    market?: Str;
    event?: Str;

    resolved?: Bool;
    won?: Bool;
    settleFraction?: Num;
    payout?: Num;                // claimable collateral after resolution
}

export interface PredictionTicker {
    // standalone (does not extend Ticker) — outcome-addressed identity, no symbol
    info: any;
    timestamp: Int;
    datetime: Str;
    high: Num;
    low: Num;
    bid: Num;
    bidVolume: Num;
    ask: Num;
    askVolume: Num;
    open: Num;
    close: Num;
    last: Num;
    change: Num;
    percentage: Num;
    average: Num;
    quoteVolume: Num;
    baseVolume: Num;
    outcome: string;
    outcomeId?: Str;
    label?: Str;
    market?: Str;
    event?: Str;
    openInterest?: Num;
}

export interface PredictionOrderBook {
    // standalone (does not extend OrderBook) — outcome-addressed identity, no symbol
    asks: [Num, Num][];
    bids: [Num, Num][];
    datetime: Str;
    timestamp: Int;
    nonce: Int;
    outcome: string;             // required — books are per-outcome
    outcomeId?: Str;
    market?: Str;
}

export interface PredictionTickers extends Dictionary<PredictionTicker> {
}

export interface PredictionTradingFee {
    // standalone (does not extend TradingFeeInterface) — outcome-addressed identity, no symbol
    info: any;
    maker: Num;
    taker: Num;
    percentage: Bool;
    tierBased: Bool;
    outcome: string;
    outcomeId?: Str;
    market?: Str;
}

export interface PredictionOpenInterest {
    // standalone (does not extend OpenInterest) — outcome-addressed identity, no symbol
    openInterestAmount?: Num;
    openInterestValue?: Num;
    timestamp?: Int;
    datetime?: Str;
    info: any;
    outcome: string;
    outcomeId?: Str;
    market?: Str;
}

// a settled/resolved position — the "close the loop" record after a market resolves.
// standalone (settlements have no ccxt base analogue). amounts are shares, collateral is USDC-ish.
export interface PredictionSettlement {
    info: any;
    id?: Str;
    timestamp?: Int;             // when the market settled
    datetime?: Str;
    outcome?: Str;               // the outcome handle the user held
    outcomeId?: Str;
    market?: Str;                // parent market handle
    event?: Str;
    result?: Str;                // the winning outcome label
    won?: Bool;                  // did the held position win
    amount?: Num;                // shares/contracts settled
    price?: Num;                 // settlement price per share (0..1)
    cost?: Num;                  // collateral originally paid
    payout?: Num;                // collateral received at settlement
    pnl?: Num;                   // realized profit/loss (payout - cost)
}

// extra params accepted by fetchEvents on prediction exchanges; the [key] index
// signature keeps it open for exchange-specific passthrough params
export interface fetchEventsParams {
    query?: string;       // keyword search (single query)
    queries?: string[];   // keyword search (multiple queries, unioned)
    tags?: string[];      // filter events by tag/category
    limit?: number;       // max number of events to return
    sort?: 'volume' | 'liquidity' | 'newest';
    status?: 'active' | 'inactive' | 'closed' | 'all'; // default 'active'; 'inactive' and 'closed' are interchangeable
    searchIn?: 'title' | 'description' | 'both';
    eventId?: string;     // direct lookup by event id
    slug?: string;        // lookup by event slug
    [key: string]: any;
}

export interface Trade {
    info: any;                        // the original decoded JSON as is
    amount: Num;                  // amount of base currency
    datetime: Str;                // ISO8601 datetime with milliseconds;
    id: Str;                      // string trade id
    order: Str;                  // string order id or undefined/None/null
    price: Num;                   // float price in quote currency
    timestamp: Int;               // Unix timestamp in milliseconds
    type: Str;                   // order type, 'market', 'limit', ... or undefined/None/null
    side: 'buy' | 'sell' | Str;            // direction of the trade, 'buy' or 'sell'
    symbol: Str;                  // symbol in CCXT format
    takerOrMaker: 'taker' | 'maker' | Str; // string, 'taker' or 'maker'
    cost: Num;                    // total cost (including fees), `price * amount`
    fee: Fee;
    fees?: Fee[];                 // every fee paid, when in several currencies
}

export interface Order {
    id: Str;
    clientOrderId: Str;
    datetime: Str;
    timestamp: Int;
    lastTradeTimestamp: Int;
    lastUpdateTimestamp?: Int;
    status: 'open' | 'closed' | 'canceled' | Str;
    symbol: Str;
    type: Str;
    timeInForce?: Str;
    side: 'buy' | 'sell' | Str;
    price: Num;
    average?: Num;
    amount: Num;
    filled: Num;
    remaining: Num;
    stopPrice?: Num;
    triggerPrice?: Num;
    takeProfitPrice?: Num;
    stopLossPrice?: Num;
    cost: Num;
    trades: Trade[];
    fee: Fee;
    fees?: Fee[];
    reduceOnly: Bool;
    postOnly: Bool;
    marginMode?: Str;
    leverage?: Num;
    hedged?: Bool;
    info: any;
}

export interface OrderBook {
    asks: [Num, Num][];
    bids: [Num, Num][];
    datetime: Str;
    timestamp: Int;
    nonce: Int;
    symbol: Str;
    copy (): OrderBook;
}

export interface OrderBookL3 {
    asks: [Num, Num, Str][];
    bids: [Num, Num, Str][];
    datetime: Str;
    timestamp: Int;
    nonce: Int;
    symbol: Str;
    copy (): OrderBookL3;
}

export interface OrderBooks extends Dictionary<OrderBook> {
}

export interface Ticker {
    symbol: Str;
    info: any;
    timestamp: Int;
    datetime: Str;
    high: Num;
    low: Num;
    bid: Num;
    bidVolume: Num;
    ask: Num;
    askVolume: Num;
    vwap: Num;
    open: Num;
    close: Num;
    last: Num;
    previousClose: Num;
    change: Num;
    percentage: Num;
    average: Num;
    quoteVolume: Num;
    baseVolume: Num;
    indexPrice: Num
    markPrice: Num;
}

export interface Transaction {
    info: any;
    id: Str;
    txid: Str;
    timestamp: Int;
    datetime: Str;
    address: Str;
    addressFrom: Str;
    addressTo: Str;
    tag: Str;
    tagFrom: Str;
    tagTo: Str;
    type: 'deposit' | 'withdrawal' | 'transfer' | Str;
    amount: Num;
    currency: Str;
    status: 'pending' | 'ok' | 'failed' | 'canceled' | Str;
    updated: Int;
    fee: Fee;
    network: NetworkCode | undefined;
    comment: Str;
    internal: Bool;
}

export interface Tickers extends Dictionary<Ticker> {
}

export interface CurrencyInterface {
    id: string;
    code: string;
    numericId?: Int;
    precision: number;
    type?: Str;
    margin?: Bool;
    name?: Str;
    active?: Bool;
    deposit?: Bool;
    withdraw?: Bool;
    fee?: Num;
    limits: {
        amount: {
            min?: Num;
            max?: Num;
        },
        withdraw: {
            min?: Num;
            max?: Num;
        },
    },
    networks: Dictionary<any>,
    fees?: Dict;
    valueScale?: Int;             // venue integer scale of currency values (phemex)
    info: any;
}

export interface Balance {
    free: Num,
    used: Num,
    total: Num,
    debt?: Num,
}

export interface BalanceAccount {
    free: Str,
    used: Str,
    total: Str,
    debt?: Str,
    frozen?: Str,
    info?: any,
}

export interface Account {
    id: Str,
    type: Str,
    code: Str,
    info: any,
    name?: Str,
}

export interface PartialBalances extends Dictionary<number> {
}

export interface Balances extends Dictionary<Balance> {
    info: any;
    timestamp?: any; // we need to fix this later
    datetime?: any;
}

export interface DepositAddress {
    info: any;
    currency: Str;
    network?: NetworkCode;
    address: Str;
    tag?: Str;
    note?: Str;
}

/** fetchDepositAddressesByNetwork: address structures indexed by unified network code */
export interface DepositAddresses extends Dictionary<DepositAddress> {
}

export interface WithdrawalResponse {
    info: any;
    id: string;
}

export interface FundingRate {
    symbol: Str;
    info: any;
    timestamp?: number;
    fundingRate?: number;
    datetime?: string;
    markPrice?: number;
    indexPrice?: number;
    interestRate?: number;
    estimatedSettlePrice?: number;
    fundingTimestamp?: number;
    fundingDatetime?: string;
    nextFundingTimestamp?: number;
    nextFundingDatetime?: string;
    nextFundingRate?: number;
    previousFundingTimestamp?: number;
    previousFundingDatetime?: string;
    previousFundingRate?: number;
    interval?: string;
}

export interface FundingRates extends Dictionary<FundingRate> {
}

export interface Position {
    symbol: Str;
    id?: Str;
    info: any;
    timestamp?: Int;
    datetime?: Str;
    contracts?: Num;
    contractSize?: Num;
    side: Str;
    notional?: Num;
    leverage?: Num;
    unrealizedPnl?: Num;
    realizedPnl?: Num;
    positionMargin?: Num;
    collateral?: Num;
    entryPrice?: Num;
    markPrice?: Num;
    liquidationPrice?: Num;
    marginMode?: Str;
    hedged?: Bool;
    maintenanceMargin?: Num;
    maintenanceMarginPercentage?: Num;
    initialMargin?: Num;
    initialMarginPercentage?: Num;
    marginRatio?: Num;
    lastUpdateTimestamp?: Int;
    lastPrice?: Num;
    stopLossPrice?: Num;
    takeProfitPrice?: Num;
    percentage?: Num;
    isolated?: Bool;
    exitPrice?: Num;
}

export interface BorrowInterest {
    info: any;
    symbol?: Str;
    currency?: Str;
    interest?: Num;
    interestRate?: Num;
    amountBorrowed?: Num;
    marginMode?: Str;
    timestamp?: Int;
    datetime?: Str;
}

export interface LeverageTier {
    tier?: Num;
    symbol?: Str;
    currency?: Str;
    minNotional?: Num;
    maxNotional?: Num;
    maintenanceMarginRate?: Num;
    maxLeverage?: Num;
    info: any;
}

export interface LedgerEntry {
    info: any;
    id?: Str;
    timestamp?: Int;
    datetime?: Str;
    direction?: Str;
    account?: Str;
    referenceId?: Str;
    referenceAccount?: Str;
    type?: Str;
    currency?: Str;
    amount?: Num;
    before?: Num;
    after?: Num;
    status?: Str;
    fee?: Fee;
}

export interface DepositWithdrawFeeNetwork {
    fee?: number;
    percentage?: boolean;
}

export interface DepositWithdrawFeeNetworkEntry {
    deposit?: DepositWithdrawFeeNetwork;
    withdraw?: DepositWithdrawFeeNetwork;
}

export interface DepositWithdrawFee {
    info: any;
    withdraw?: DepositWithdrawFeeNetwork,
    deposit?: DepositWithdrawFeeNetwork,
    networks?: Dictionary<DepositWithdrawFeeNetworkEntry>;
}

export interface DepositWithdrawFees extends Dictionary<DepositWithdrawFee> {
}

export interface TransferEntry {
    info?: any;
    id?: Str;
    timestamp?: Int;
    datetime?: Str;
    currency?: Str;
    amount?: Num;
    fromAccount?: Str;
    toAccount?: Str;
    status?: Str;
}

export interface CrossBorrowRate {
    info: any;
    currency?: Str;
    rate: Num;
    period?: Num;
    timestamp?: Int;
    datetime?: Str;
}

export interface IsolatedBorrowRate {
    info: any,
    symbol: Str,
    base: Str,
    baseRate: Num,
    quote: Str,
    quoteRate: Num,
    period?: Int,
    timestamp?: Int,
    datetime?: Str,
}

export interface FundingRateHistory {
    info: any;
    symbol: Str;
    fundingRate: Num;
    timestamp?: Int
    datetime?: Str;
}

export interface OpenInterest {
    symbol: Str;
    openInterestAmount?: Num;
    openInterestValue?: Num;
    baseVolume?: Num;
    quoteVolume?: Num;
    timestamp?: Int;
    datetime?: Str;
    info: any;
}

export interface OpenInterests extends Dictionary<OpenInterest> {
}

export interface Liquidation {
    info: any;
    symbol: Str;
    timestamp?: Int
    datetime?: Str;
    price: Num;
    baseValue?: Num;
    quoteValue?: Num;
    contracts?: Num;
    contractSize?: Num;
    side?: OrderSide;
}

export interface OrderRequest {
    symbol: string;
    type: OrderType;
    side: OrderSide;
    amount?: number;
    price?: number | undefined;
    params?: any;
}

// prediction-market order request — carries an `outcome` handle instead of a `symbol`
// (outcome is optional in the type only so the base createOrders override stays compatible with
// Exchange.createOrders; venues require it at runtime)
export interface PredictionOrderRequest {
    outcome?: string;
    type: OrderType;
    side: OrderSide;
    amount?: number;
    price?: number | undefined;
    params?: any;
}

export interface CancellationRequest {
    id: string;
    clientOrderId?: string;
    symbol: string;
}

export interface FundingHistory {
    info: any;
    symbol: Str;
    code: Str;
    timestamp?: Int
    datetime?: Str;
    id: Str;
    amount: Num;
    rate?: Num;
    type?: Str;
}

export interface MarginMode {
    info: any;
    symbol: Str;
    marginMode: 'isolated' | 'cross' | Str;
}

export interface Greeks {
    symbol: Str;
    timestamp?: Int
    datetime?: Str;
    delta: Num;
    gamma: Num;
    theta: Num;
    vega: Num;
    rho: Num;
    vanna?: Num;
    volga?: Num;
    charm?: Num;
    bidSize: Num;
    askSize: Num;
    bidImpliedVolatility: Num;
    askImpliedVolatility: Num;
    markImpliedVolatility: Num;
    bidPrice: Num;
    askPrice: Num;
    markPrice: Num;
    lastPrice: Num;
    underlyingPrice: Num;
    info: any;
}

/** fetchAllGreeks: greeks structures indexed by unified market symbol */
export interface AllGreeks extends Dictionary<Greeks> {
}

export interface Conversion {
    info: any;
    timestamp?: Int
    datetime?: Str;
    id: Str;
    fromCurrency: Str;
    fromAmount: Num;
    toCurrency: Str;
    toAmount: Num;
    price: Num;
    fee: Num;
}

export interface Option {
    info: any;
    currency: Str;
    symbol: Str;
    timestamp?: Int
    datetime?: Str;
    impliedVolatility: Num;
    openInterest: Num;
    bidPrice: Num;
    askPrice: Num;
    midPrice: Num;
    markPrice: Num;
    lastPrice: Num;
    underlyingPrice: Num;
    change: Num;
    percentage: Num;
    baseVolume: Num;
    quoteVolume: Num;
}

export interface LastPrice {
    symbol: Str,
    timestamp?: Int,
    datetime?: Str,
    price: Num,
    side?: OrderSide,
    info: any,
}

export interface Leverage {
    info: any;
    symbol: Str;
    marginMode: 'isolated' | 'cross' | Str;
    longLeverage: Num;
    shortLeverage: Num;
}

export interface LongShortRatio {
    info: any,
    symbol: Str,
    timestamp?: Int,
    datetime?: Str,
    timeframe?: Str,
    longShortRatio: Num,
}

export interface ADL {
    info: any;
    symbol: Str;
    side?: Str;
    positionId?: Str;
    rank?: Int;
    rating?: Str;
    percentage?: Num;
    timestamp?: Int;
    datetime?: Str;
}

export interface ADLEvent {
    info: any;
    id: Str;
    type: Str;
    symbol: Str;
    timestamp: Int;
    datetime: Str;
    side?: Str;
    price?: Num;
    amount?: Num;
    rating?: Str;
}

export interface MarginModification {
    'info': any,
    'symbol': Str,
    'type': 'add' | 'reduce' | 'set' | undefined,
    'marginMode': 'cross' | 'isolated' | undefined,
    'amount': Num,
    'total': Num,
    'code': Str,
    'status': Str,
    'timestamp': Int,
    'datetime': Str,
}

export interface MarginLoan {
    id: Str; // the transaction id
    currency: Str; // the currency that is borrowed or repaid
    amount: Num; // the amount of currency that was borrowed or repaid
    symbol: Str; // unified market symbol
    timestamp: Int; // the timestamp of when the transaction was made
    datetime: Str; // the datetime of when the transaction was made
    info: any;
}

export interface Status {
    status: Str; // 'ok', 'shutdown', 'error', 'maintenance'
    updated: Int; // last updated timestamp in milliseconds, if updated via the API
    eta: Int; // when the maintenance or outage is expected to end
    url: Str; // a link to a GitHub issue or to an exchange post on the subject
    info: any;
}

export interface PositionModeInfo {
    info: any;
    hedged: Bool;
}

export interface Leverages extends Dictionary<Leverage> {
}

export interface LastPrices extends Dictionary<LastPrice> {
}
export interface Currencies extends Dictionary<CurrencyInterface> {
}

export interface TradingFees extends Dictionary<TradingFeeInterface> {
}

export interface MarginModes extends Dictionary<MarginMode> {
}

export interface OptionChain extends Dictionary<Option> {
}

export interface IsolatedBorrowRates extends Dictionary<IsolatedBorrowRate> {
}

export interface CrossBorrowRates extends Dictionary<CrossBorrowRate> {
}

export interface LeverageTiers extends Dictionary<LeverageTier[]> {
}

/** [ timestamp, open, high, low, close, volume ] */
export type OHLCV = [Num, Num, Num, Num, Num, Num];

/** [ timestamp, open, high, low, close, volume, count ] */
export type OHLCVC = [Num, Num, Num, Num, Num, Num, Num];

/**
 * Input type of the safe* accessors in base/functions/type.ts.
 *
 * They read a key out of *any* bag: raw endpoint payloads, already parsed
 * structures, markets, currencies, options, nested fragments, tuples. That is a
 * genuine external boundary, so the parameter stays `any`. It is a named alias
 * rather than a bare `any` so it can never be confused with the concrete
 * return types of the generated implicit API methods, which describe the
 * opposite direction of data flow.
 */
export type safeInputType = any;

export type Market = MarketInterface | undefined;
export type Currency = CurrencyInterface | undefined;
interface BaseConstructorArgs {
    apiKey?: string;
    secret?: string;
    password?: string;
    privateKey?: string;
    walletAddress?: string;
    uid?: string;
    verbose?: boolean;
    sandbox?: boolean; // redundant with testnet but kept for backward compatibility
    testnet?: boolean;
    options?: ExchangeOptions;
    enableRateLimit?: boolean;
    httpsProxy?: string;
    socksProxy?: string;
    wssProxy?: string;
    proxy?: string;
    rateLimit?: number;
    commonCurrencies?: Dict;
    userAgent?: string;
    userAgents?: Dict;
    timeout?: number;
    markets?: Dict;
    currencies?: Dict;
    hostname?: string
    urls?: Dict;
    headers?: Dict;
}

export type ConstructorArgs = Partial<BaseConstructorArgs> & {
    [key: string]: any;
};
