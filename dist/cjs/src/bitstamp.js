'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var sha2_js = require('@noble/hashes/sha2.js');
var bitstamp$1 = require('./abstract/bitstamp.js');
var errors = require('./base/errors.js');
var Precise = require('./base/Precise.js');
var number = require('./base/functions/number.js');

// ----------------------------------------------------------------------------
//  ---------------------------------------------------------------------------
/**
 * @class bitstamp
 * @augments Exchange
 */
class bitstamp extends bitstamp$1["default"] {
    describe() {
        return this.deepExtend(super.describe(), {
            'id': 'bitstamp',
            'name': 'Bitstamp',
            'countries': ['GB'],
            // 8000 requests per 10 minutes = 8000 / 600 = 13.33333333 requests per second => 1000ms / 13.33333333 = 75ms between requests on average
            'rateLimit': 75,
            'version': 'v2',
            'userAgent': this.userAgents['chrome'],
            'pro': true,
            'has': {
                'CORS': true,
                'spot': true,
                'margin': false,
                'swap': true,
                'future': false,
                'option': false,
                'addMargin': false,
                'borrowCrossMargin': false,
                'borrowIsolatedMargin': false,
                'borrowMargin': false,
                'cancelAllOrders': true,
                'cancelOrder': true,
                'closeAllPositions': false,
                'closePosition': false,
                'createOrder': true,
                'createOrderWithTakeProfitAndStopLoss': false,
                'createOrderWithTakeProfitAndStopLossWs': false,
                'createReduceOnlyOrder': false,
                'createStopLimitOrder': false,
                'createStopMarketOrder': false,
                'createStopOrder': false,
                'editOrder': true,
                'fetchBalance': true,
                'fetchBorrowInterest': false,
                'fetchBorrowRate': false,
                'fetchBorrowRateHistories': false,
                'fetchBorrowRateHistory': false,
                'fetchBorrowRates': false,
                'fetchBorrowRatesPerSymbol': false,
                'fetchCrossBorrowRate': false,
                'fetchCrossBorrowRates': false,
                'fetchCurrencies': true,
                'fetchDepositAddress': true,
                'fetchDepositAddresses': false,
                'fetchDepositAddressesByNetwork': false,
                'fetchDepositsWithdrawals': true,
                'fetchDepositWithdrawFee': 'emulated',
                'fetchDepositWithdrawFees': true,
                'fetchFundingHistory': false,
                'fetchFundingInterval': false,
                'fetchFundingIntervals': false,
                'fetchFundingRate': true,
                'fetchFundingRateHistory': true,
                'fetchFundingRates': false,
                'fetchGreeks': false,
                'fetchIndexOHLCV': false,
                'fetchIsolatedBorrowRate': false,
                'fetchIsolatedBorrowRates': false,
                'fetchIsolatedPositions': false,
                'fetchLedger': true,
                'fetchLeverage': false,
                'fetchLeverages': false,
                'fetchLeverageTiers': false,
                'fetchLiquidations': false,
                'fetchLongShortRatio': false,
                'fetchLongShortRatioHistory': false,
                'fetchMarginAdjustmentHistory': false,
                'fetchMarginMode': false,
                'fetchMarginModes': false,
                'fetchMarketLeverageTiers': false,
                'fetchMarkets': true,
                'fetchMarkOHLCV': false,
                'fetchMarkPrices': false,
                'fetchMyLiquidations': false,
                'fetchMySettlementHistory': false,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenInterest': false,
                'fetchOpenInterestHistory': false,
                'fetchOpenInterests': false,
                'fetchOpenOrders': true,
                'fetchOption': false,
                'fetchOptionChain': false,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchPosition': false,
                'fetchPositionHistory': false,
                'fetchPositionMode': false,
                'fetchPositions': false,
                'fetchPositionsForSymbol': false,
                'fetchPositionsHistory': false,
                'fetchPositionsRisk': false,
                'fetchPremiumIndexOHLCV': false,
                'fetchSettlementHistory': false,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTrades': true,
                'fetchTradingFee': true,
                'fetchTradingFees': true,
                'fetchTransactionFees': true,
                'fetchTransactions': 'emulated',
                'fetchVolatilityHistory': false,
                'fetchWithdrawals': true,
                'reduceMargin': false,
                'repayCrossMargin': false,
                'repayIsolatedMargin': false,
                'setLeverage': false,
                'setMargin': false,
                'setMarginMode': false,
                'setPositionMode': false,
                'transfer': true,
                'withdraw': true,
            },
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/d5480572-1fee-43cb-b900-d38c522d0024',
                'api': {
                    'public': 'https://www.bitstamp.net/api',
                    'private': 'https://www.bitstamp.net/api',
                },
                'www': 'https://www.bitstamp.net',
                'doc': 'https://www.bitstamp.net/api',
            },
            'timeframes': {
                '1m': '60',
                '3m': '180',
                '5m': '300',
                '15m': '900',
                '30m': '1800',
                '1h': '3600',
                '2h': '7200',
                '4h': '14400',
                '6h': '21600',
                '12h': '43200',
                '1d': '86400',
                '1w': '259200',
            },
            'requiredCredentials': {
                'apiKey': true,
                'secret': true,
            },
            'api': {
                'public': {
                    'get': {
                        'ohlc/{pair}/': { 'cost': 1 },
                        'order_book/{pair}/': { 'cost': 1 },
                        'ticker/': { 'cost': 1 },
                        'ticker_hour/{pair}/': { 'cost': 1 },
                        'ticker/{pair}/': { 'cost': 1 },
                        'transactions/{pair}/': { 'cost': 1 },
                        'trading-pairs-info/': { 'cost': 1 },
                        'markets/': { 'cost': 1 },
                        'currencies/': { 'cost': 1 },
                        'eur_usd/': { 'cost': 1 },
                        'travel_rule/vasps/': { 'cost': 1 },
                        'funding_rate/{market_symbol}/': { 'cost': 1 },
                        'funding_rate_history/{pair}/': { 'cost': 1 },
                        'derivatives/market_hours/': { 'cost': 1 },
                        'derivatives/market_hours/{market_symbol}/': { 'cost': 1 },
                        'margin_tiers/': { 'cost': 1 }, // served without authentication
                    },
                },
                'private': {
                    'get': {
                        'travel_rule/contacts/': { 'cost': 1 },
                        'contacts/{contact_uuid}/': { 'cost': 1 },
                        'travel_rule/utxo/xpub_registrations/': { 'cost': 1 },
                        'travel_rule/utxo/xpub_registrations/{registration_id}/': { 'cost': 1 },
                        'travel_rule/address_verification/': { 'cost': 1 },
                        'travel_rule/contacts/{contact_uuid}/': { 'cost': 1 },
                        'travel_rule/satoshi_test/': { 'cost': 1 },
                        'travel_rule/satoshi_test/{satoshi_test_uid}/': { 'cost': 1 },
                        'crypto-transactions/deposits/': { 'cost': 1 },
                        'earn/subscriptions/': { 'cost': 1 },
                        'earn/transactions/': { 'cost': 1 },
                        'trade_history/': { 'cost': 1 },
                        'trade_history/{pair}/': { 'cost': 1 },
                        'my_markets/': { 'cost': 1 },
                        'open_positions/': { 'cost': 1 },
                        'open_positions/{market_symbol}/': { 'cost': 1 },
                        'position_status/{position_id}/': { 'cost': 1 },
                        'position_history/': { 'cost': 1 },
                        'position_history/{market_symbol}/': { 'cost': 1 },
                        'position_settlement_transactions/': { 'cost': 1 },
                        'position_settlement_transactions/{transaction_id}/': { 'cost': 1 },
                        'margin_info/': { 'cost': 1 },
                        'leverage_settings/': { 'cost': 1 },
                        'collateral_currencies/': { 'cost': 1 },
                    },
                    'post': {
                        'account_balances/': { 'cost': 1 },
                        'account_balances/{currency}/': { 'cost': 1 },
                        'balance/': { 'cost': 1 },
                        'balance/{pair}/': { 'cost': 1 },
                        'bch_withdrawal/': { 'cost': 1 },
                        'bch_address/': { 'cost': 1 },
                        'user_transactions/': { 'cost': 1 },
                        'user_transactions/{pair}/': { 'cost': 1 },
                        'crypto-transactions/': { 'cost': 1 },
                        'crypto-transactions/deposits/{deposit_id}/': { 'cost': 1 }, // 204 with an empty payload, so the leaf stays permissive
                        'crypto-transactions/deposits/{deposit_id}/reject/': { 'cost': 1 },
                        'open_order': { 'cost': 1 },
                        'open_orders/': { 'cost': 1 },
                        'open_orders/all/': { 'cost': 1 },
                        'open_orders/{pair}/': { 'cost': 1 },
                        'replace_order/': { 'cost': 1 },
                        'order_status/': { 'cost': 1 },
                        'cancel_order/': { 'cost': 1 },
                        'cancel_all_orders/': { 'cost': 1 },
                        'cancel_all_orders/{pair}/': { 'cost': 1 },
                        'buy/{pair}/': { 'cost': 1 },
                        'buy/market/{pair}/': { 'cost': 1 },
                        'buy/instant/{pair}/': { 'cost': 1 },
                        'sell/{pair}/': { 'cost': 1 },
                        'sell/market/{pair}/': { 'cost': 1 },
                        'sell/instant/{pair}/': { 'cost': 1 },
                        'transfer-to-main/': { 'cost': 1 },
                        'transfer-from-main/': { 'cost': 1 },
                        'my_trading_pairs/': { 'cost': 1 },
                        'fees/trading/': { 'cost': 1 },
                        'fees/trading/{market_symbol}/': { 'cost': 1 },
                        'fees/withdrawal/': { 'cost': 1 },
                        'fees/withdrawal/{currency}/': { 'cost': 1 },
                        'withdrawal-requests/': { 'cost': 1 },
                        'withdrawal/open/': { 'cost': 1 },
                        'withdrawal/status/': { 'cost': 1 },
                        'withdrawal/cancel/': { 'cost': 1 },
                        'liquidation_address/new/': { 'cost': 1 },
                        'liquidation_address/info/': { 'cost': 1 },
                        'instant_convert_address/new/': { 'cost': 1 },
                        'instant_convert_address/info/': { 'cost': 1 },
                        'close_position/': { 'cost': 1 },
                        'close_positions/': { 'cost': 1 },
                        'adjust_position_collateral/': { 'cost': 1 }, // 204 with an empty payload, so the leaf stays permissive
                        'collateral_change_impact/': { 'cost': 1 },
                        'estimated_order_impact/': { 'cost': 1 },
                        'leverage_settings/': { 'cost': 1 },
                        'btc_unconfirmed/': { 'cost': 1 },
                        'websockets_token/': { 'cost': 1 },
                        'revoke_all_api_keys/': { 'cost': 1 },
                        'get_max_order_amount/': { 'cost': 1 },
                        'order_data/': { 'cost': 1 },
                        'account_order_data/': { 'cost': 1 },
                        // the documented generic routes, they cover every listed currency
                        '{currency}_withdrawal/': { 'cost': 1 },
                        '{currency}_address/': { 'cost': 1 },
                        // individual coins
                        'btc_withdrawal/': { 'cost': 1 },
                        'btc_address/': { 'cost': 1 },
                        'ripple_withdrawal/': { 'cost': 1 },
                        'ripple_address/': { 'cost': 1 },
                        'ltc_withdrawal/': { 'cost': 1 },
                        'ltc_address/': { 'cost': 1 },
                        'eth_withdrawal/': { 'cost': 1 },
                        'eth_address/': { 'cost': 1 },
                        'xrp_withdrawal/': { 'cost': 1 },
                        'xrp_address/': { 'cost': 1 },
                        'xlm_withdrawal/': { 'cost': 1 },
                        'xlm_address/': { 'cost': 1 },
                        'pax_withdrawal/': { 'cost': 1 },
                        'pax_address/': { 'cost': 1 },
                        'link_withdrawal/': { 'cost': 1 },
                        'link_address/': { 'cost': 1 },
                        'usdc_withdrawal/': { 'cost': 1 },
                        'usdc_address/': { 'cost': 1 },
                        'omg_withdrawal/': { 'cost': 1 },
                        'omg_address/': { 'cost': 1 },
                        'dai_withdrawal/': { 'cost': 1 },
                        'dai_address/': { 'cost': 1 },
                        'knc_withdrawal/': { 'cost': 1 },
                        'knc_address/': { 'cost': 1 },
                        'mkr_withdrawal/': { 'cost': 1 },
                        'mkr_address/': { 'cost': 1 },
                        'zrx_withdrawal/': { 'cost': 1 },
                        'zrx_address/': { 'cost': 1 },
                        'gusd_withdrawal/': { 'cost': 1 },
                        'gusd_address/': { 'cost': 1 },
                        'aave_withdrawal/': { 'cost': 1 },
                        'aave_address/': { 'cost': 1 },
                        'bat_withdrawal/': { 'cost': 1 },
                        'bat_address/': { 'cost': 1 },
                        'uma_withdrawal/': { 'cost': 1 },
                        'uma_address/': { 'cost': 1 },
                        'snx_withdrawal/': { 'cost': 1 },
                        'snx_address/': { 'cost': 1 },
                        'uni_withdrawal/': { 'cost': 1 },
                        'uni_address/': { 'cost': 1 },
                        'yfi_withdrawal/': { 'cost': 1 },
                        'yfi_address/': { 'cost': 1 },
                        'audio_withdrawal/': { 'cost': 1 },
                        'audio_address/': { 'cost': 1 },
                        'crv_withdrawal/': { 'cost': 1 },
                        'crv_address/': { 'cost': 1 },
                        'algo_withdrawal/': { 'cost': 1 },
                        'algo_address/': { 'cost': 1 },
                        'comp_withdrawal/': { 'cost': 1 },
                        'comp_address/': { 'cost': 1 },
                        'grt_withdrawal/': { 'cost': 1 },
                        'grt_address/': { 'cost': 1 },
                        'usdt_withdrawal/': { 'cost': 1 },
                        'usdt_address/': { 'cost': 1 },
                        'eurt_withdrawal/': { 'cost': 1 },
                        'eurt_address/': { 'cost': 1 },
                        'matic_withdrawal/': { 'cost': 1 },
                        'matic_address/': { 'cost': 1 },
                        'sushi_withdrawal/': { 'cost': 1 },
                        'sushi_address/': { 'cost': 1 },
                        'chz_withdrawal/': { 'cost': 1 },
                        'chz_address/': { 'cost': 1 },
                        'enj_withdrawal/': { 'cost': 1 },
                        'enj_address/': { 'cost': 1 },
                        'alpha_withdrawal/': { 'cost': 1 },
                        'alpha_address/': { 'cost': 1 },
                        'ftt_withdrawal/': { 'cost': 1 },
                        'ftt_address/': { 'cost': 1 },
                        'storj_withdrawal/': { 'cost': 1 },
                        'storj_address/': { 'cost': 1 },
                        'axs_withdrawal/': { 'cost': 1 },
                        'axs_address/': { 'cost': 1 },
                        'sand_withdrawal/': { 'cost': 1 },
                        'sand_address/': { 'cost': 1 },
                        'hbar_withdrawal/': { 'cost': 1 },
                        'hbar_address/': { 'cost': 1 },
                        'rgt_withdrawal/': { 'cost': 1 },
                        'rgt_address/': { 'cost': 1 },
                        'fet_withdrawal/': { 'cost': 1 },
                        'fet_address/': { 'cost': 1 },
                        'skl_withdrawal/': { 'cost': 1 },
                        'skl_address/': { 'cost': 1 },
                        'cel_withdrawal/': { 'cost': 1 },
                        'cel_address/': { 'cost': 1 },
                        'sxp_withdrawal/': { 'cost': 1 },
                        'sxp_address/': { 'cost': 1 },
                        'ada_withdrawal/': { 'cost': 1 },
                        'ada_address/': { 'cost': 1 },
                        'slp_withdrawal/': { 'cost': 1 },
                        'slp_address/': { 'cost': 1 },
                        'ftm_withdrawal/': { 'cost': 1 },
                        'ftm_address/': { 'cost': 1 },
                        'perp_withdrawal/': { 'cost': 1 },
                        'perp_address/': { 'cost': 1 },
                        'dydx_withdrawal/': { 'cost': 1 },
                        'dydx_address/': { 'cost': 1 },
                        'gala_withdrawal/': { 'cost': 1 },
                        'gala_address/': { 'cost': 1 },
                        'shib_withdrawal/': { 'cost': 1 },
                        'shib_address/': { 'cost': 1 },
                        'amp_withdrawal/': { 'cost': 1 },
                        'amp_address/': { 'cost': 1 },
                        'sgb_withdrawal/': { 'cost': 1 },
                        'sgb_address/': { 'cost': 1 },
                        'avax_withdrawal/': { 'cost': 1 },
                        'avax_address/': { 'cost': 1 },
                        'wbtc_withdrawal/': { 'cost': 1 },
                        'wbtc_address/': { 'cost': 1 },
                        'ctsi_withdrawal/': { 'cost': 1 },
                        'ctsi_address/': { 'cost': 1 },
                        'cvx_withdrawal/': { 'cost': 1 },
                        'cvx_address/': { 'cost': 1 },
                        'imx_withdrawal/': { 'cost': 1 },
                        'imx_address/': { 'cost': 1 },
                        'nexo_withdrawal/': { 'cost': 1 },
                        'nexo_address/': { 'cost': 1 },
                        'ust_withdrawal/': { 'cost': 1 },
                        'ust_address/': { 'cost': 1 },
                        'ant_withdrawal/': { 'cost': 1 },
                        'ant_address/': { 'cost': 1 },
                        'gods_withdrawal/': { 'cost': 1 },
                        'gods_address/': { 'cost': 1 },
                        'rad_withdrawal/': { 'cost': 1 },
                        'rad_address/': { 'cost': 1 },
                        'band_withdrawal/': { 'cost': 1 },
                        'band_address/': { 'cost': 1 },
                        'inj_withdrawal/': { 'cost': 1 },
                        'inj_address/': { 'cost': 1 },
                        'rly_withdrawal/': { 'cost': 1 },
                        'rly_address/': { 'cost': 1 },
                        'rndr_withdrawal/': { 'cost': 1 },
                        'rndr_address/': { 'cost': 1 },
                        'vega_withdrawal/': { 'cost': 1 },
                        'vega_address/': { 'cost': 1 },
                        '1inch_withdrawal/': { 'cost': 1 },
                        '1inch_address/': { 'cost': 1 },
                        'ens_withdrawal/': { 'cost': 1 },
                        'ens_address/': { 'cost': 1 },
                        'mana_withdrawal/': { 'cost': 1 },
                        'mana_address/': { 'cost': 1 },
                        'lrc_withdrawal/': { 'cost': 1 },
                        'lrc_address/': { 'cost': 1 },
                        'ape_withdrawal/': { 'cost': 1 },
                        'ape_address/': { 'cost': 1 },
                        'mpl_withdrawal/': { 'cost': 1 },
                        'mpl_address/': { 'cost': 1 },
                        'euroc_withdrawal/': { 'cost': 1 },
                        'euroc_address/': { 'cost': 1 },
                        'sol_withdrawal/': { 'cost': 1 },
                        'sol_address/': { 'cost': 1 },
                        'dot_withdrawal/': { 'cost': 1 },
                        'dot_address/': { 'cost': 1 },
                        'near_withdrawal/': { 'cost': 1 },
                        'near_address/': { 'cost': 1 },
                        'doge_withdrawal/': { 'cost': 1 },
                        'doge_address/': { 'cost': 1 },
                        'flr_withdrawal/': { 'cost': 1 },
                        'flr_address/': { 'cost': 1 },
                        'dgld_withdrawal/': { 'cost': 1 },
                        'dgld_address/': { 'cost': 1 },
                        'ldo_withdrawal/': { 'cost': 1 },
                        'ldo_address/': { 'cost': 1 },
                        'travel_rule/contacts/': { 'cost': 1 },
                        'travel_rule/addresses/': { 'cost': 1 },
                        'travel_rule/satoshi_test/': { 'cost': 1 },
                        'travel_rule/utxo/xpub_registrations/': { 'cost': 1 },
                        'travel_rule/utxo/xpub_registrations/{registration_id}/revoke/': { 'cost': 1 },
                        'earn/subscribe/': { 'cost': 1 },
                        'earn/subscriptions/setting/': { 'cost': 1 },
                        'earn/unsubscribe/': { 'cost': 1 },
                        'wecan_withdrawal/': { 'cost': 1 },
                        'wecan_address/': { 'cost': 1 },
                        'trac_withdrawal/': { 'cost': 1 },
                        'trac_address/': { 'cost': 1 },
                        'eurcv_withdrawal/': { 'cost': 1 },
                        'eurcv_address/': { 'cost': 1 },
                        'pyusd_withdrawal/': { 'cost': 1 },
                        'pyusd_address/': { 'cost': 1 },
                        'lmwr_withdrawal/': { 'cost': 1 },
                        'lmwr_address/': { 'cost': 1 },
                        'pepe_withdrawal/': { 'cost': 1 },
                        'pepe_address/': { 'cost': 1 },
                        'blur_withdrawal/': { 'cost': 1 },
                        'blur_address/': { 'cost': 1 },
                        'vext_withdrawal/': { 'cost': 1 },
                        'vext_address/': { 'cost': 1 },
                        'cspr_withdrawal/': { 'cost': 1 },
                        'cspr_address/': { 'cost': 1 },
                        'vchf_withdrawal/': { 'cost': 1 },
                        'vchf_address/': { 'cost': 1 },
                        'veur_withdrawal/': { 'cost': 1 },
                        'veur_address/': { 'cost': 1 },
                        'truf_withdrawal/': { 'cost': 1 },
                        'truf_address/': { 'cost': 1 },
                        'wif_withdrawal/': { 'cost': 1 },
                        'wif_address/': { 'cost': 1 },
                        'smt_withdrawal/': { 'cost': 1 },
                        'smt_address/': { 'cost': 1 },
                        'sui_withdrawal/': { 'cost': 1 },
                        'sui_address/': { 'cost': 1 },
                        'jup_withdrawal/': { 'cost': 1 },
                        'jup_address/': { 'cost': 1 },
                        'ondo_withdrawal/': { 'cost': 1 },
                        'ondo_address/': { 'cost': 1 },
                        'boba_withdrawal/': { 'cost': 1 },
                        'boba_address/': { 'cost': 1 },
                        'pyth_withdrawal/': { 'cost': 1 },
                        'pyth_address/': { 'cost': 1 },
                    },
                },
            },
            'fees': {
                'trading': {
                    'tierBased': true,
                    'percentage': true,
                    'taker': this.parseNumber('0.004'),
                    'maker': this.parseNumber('0.004'),
                    'tiers': {
                        'taker': [
                            [this.parseNumber('0'), this.parseNumber('0.004')],
                            [this.parseNumber('10000'), this.parseNumber('0.003')],
                            [this.parseNumber('100000'), this.parseNumber('0.002')],
                            [this.parseNumber('500000'), this.parseNumber('0.0018')],
                            [this.parseNumber('1500000'), this.parseNumber('0.0016')],
                            [this.parseNumber('5000000'), this.parseNumber('0.0012')],
                            [this.parseNumber('20000000'), this.parseNumber('0.001')],
                            [this.parseNumber('50000000'), this.parseNumber('0.0008')],
                            [this.parseNumber('100000000'), this.parseNumber('0.0006')],
                            [this.parseNumber('250000000'), this.parseNumber('0.0005')],
                            [this.parseNumber('1000000000'), this.parseNumber('0.0003')],
                        ],
                        'maker': [
                            [this.parseNumber('0'), this.parseNumber('0.003')],
                            [this.parseNumber('10000'), this.parseNumber('0.002')],
                            [this.parseNumber('100000'), this.parseNumber('0.001')],
                            [this.parseNumber('500000'), this.parseNumber('0.0008')],
                            [this.parseNumber('1500000'), this.parseNumber('0.0006')],
                            [this.parseNumber('5000000'), this.parseNumber('0.0003')],
                            [this.parseNumber('20000000'), this.parseNumber('0.002')],
                            [this.parseNumber('50000000'), this.parseNumber('0.0001')],
                            [this.parseNumber('100000000'), this.parseNumber('0')],
                            [this.parseNumber('250000000'), this.parseNumber('0')],
                            [this.parseNumber('1000000000'), this.parseNumber('0')],
                        ],
                    },
                },
                'funding': {
                    'tierBased': false,
                    'percentage': false,
                    'withdraw': {},
                    'deposit': {
                        'BTC': 0,
                        'BCH': 0,
                        'LTC': 0,
                        'ETH': 0,
                        'XRP': 0,
                        'XLM': 0,
                        'PAX': 0,
                        'USD': 7.5,
                        'EUR': 0,
                    },
                },
            },
            'precisionMode': number.TICK_SIZE,
            'commonCurrencies': {
                'UST': 'USTC',
            },
            // exchange-specific options
            'options': {
                'mica': true,
                'networksById': {
                    'bitcoin-cash': 'BCH',
                    'bitcoin': 'BTC',
                    'ethereum': 'ERC20',
                    'litecoin': 'LTC',
                    'stellar': 'XLM',
                    'xrpl': 'XRP',
                    'tron': 'TRC20',
                    'algorand': 'ALGO',
                    'flare': 'FLR',
                    'hedera': 'HBAR',
                    'cardana': 'ADA',
                    'songbird': 'FLR',
                    'avalanche-c-chain': 'AVAX',
                    'solana': 'SOL',
                    'polkadot': 'DOT',
                    'near': 'NEAR',
                    'doge': 'DOGE',
                    'sui': 'SUI',
                    'casper': 'CSRP',
                },
            },
            'exceptions': {
                'exact': {
                    'No permission found': errors.PermissionDenied,
                    'API key not found': errors.AuthenticationError,
                    'IP address not allowed': errors.PermissionDenied,
                    'Invalid nonce': errors.InvalidNonce,
                    'Invalid signature': errors.AuthenticationError,
                    'Authentication failed': errors.AuthenticationError,
                    'Missing key, signature and nonce parameters': errors.AuthenticationError,
                    'Wrong API key format': errors.AuthenticationError,
                    'Your account is frozen': errors.PermissionDenied,
                    'Please update your profile with your FATCA information, before using API.': errors.PermissionDenied,
                    'Order not found.': errors.OrderNotFound,
                    "Bitstamp.net is under scheduled maintenance. We'll be back soon.": errors.OnMaintenance, // { "error": "Bitstamp.net is under scheduled maintenance. We'll be back soon." }
                    'Order could not be placed.': errors.ExchangeNotAvailable, // Order could not be placed (perhaps due to internal error or trade halt). Please retry placing order.
                    'Invalid offset.': errors.BadRequest,
                    'Trading is currently unavailable for your account.': errors.AccountSuspended, // {"status": "error", "reason": {"__all__": ["Trading is currently unavailable for your account."]}, "response_code": "403.004"}
                },
                'broad': {
                    'Minimum order size is': errors.InvalidOrder, // Minimum order size is 5.0 EUR.
                    'Price is more than': errors.InvalidOrder,
                    'Check your account balance for details.': errors.InsufficientFunds, // You have only 0.00100000 BTC available. Check your account balance for details.
                    'Ensure this value has at least': errors.InvalidAddress, // Ensure this value has at least 25 characters (it has 4).
                    'Ensure that there are no more than': errors.InvalidOrder, // {"status": "error", "reason": {"amount": ["Ensure that there are no more than 0 decimal places."], "__all__": [""]}}
                },
            },
            'features': {
                'spot': {
                    'sandbox': false,
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': false,
                        'triggerPriceType': undefined,
                        'triggerDirection': false,
                        'stopLossPrice': false,
                        'takeProfitPrice': false,
                        'attachedStopLossTakeProfit': undefined,
                        'timeInForce': {
                            'IOC': true,
                            'FOK': true,
                            'PO': true,
                            'GTD': true,
                        },
                        'hedged': false,
                        'trailing': false,
                        'leverage': false,
                        'marketBuyByCost': false,
                        'marketBuyRequiresPrice': false,
                        'selfTradePrevention': false,
                        'iceberg': false,
                    },
                    'createOrders': undefined,
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 1000,
                        'daysBack': undefined,
                        'untilDays': 30,
                        'symbolRequired': false,
                    },
                    'fetchOrder': {
                        'marginMode': false,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOpenOrders': {
                        'marginMode': false,
                        'limit': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOrders': undefined,
                    'fetchClosedOrders': undefined,
                    'fetchOHLCV': {
                        'limit': 1000,
                    },
                },
                'swap': {
                    'linear': undefined,
                    'inverse': undefined,
                },
                'future': {
                    'linear': undefined,
                    'inverse': undefined,
                },
            },
        });
    }
    /**
     * @method
     * @name bitstamp#fetchMarkets
     * @description retrieves data on all markets for bitstamp
     * @see https://www.bitstamp.net/api/#tag/Market-info/operation/GetTradingPairsInfo
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    async fetchMarkets(params = {}) {
        const response = await this.fetchMarketsFromCache(params);
        //
        //    [
        //
        //   spot:
        //
        //        {
        //            "name": "BTC/USD",
        //            "market_symbol": "btcusd",
        //            "base_currency": "BTC",
        //            "base_decimals": 8,
        //            "counter_currency": "USD",
        //            "counter_decimals": 0,
        //            "minimum_order_value": "10",
        //            "trading": "Enabled",
        //            "instant_order_counter_decimals": 2,
        //            "instant_and_market_orders": "Enabled",
        //            "description": "Bitcoin / U.S. dollar",
        //            "market_type": "SPOT"
        //        },
        //        ...
        //
        //    perp:
        //
        //         {
        //             "name": "BTC/USD-PERP",
        //             "market_symbol": "btcusd-perp",
        //             "base_currency": "BTC",
        //             "base_decimals": 5,
        //             "counter_currency": "USD",
        //             "counter_decimals": 0,
        //             "minimum_order_value": "10",
        //             "maximum_order_value": "500000.00000000",
        //             "minimum_order_amount": "0.00001000",
        //             "maximum_order_amount": "10.00000000",
        //             "trading": "Enabled",
        //             "instant_order_counter_decimals": 2,
        //             "instant_and_market_orders": "Enabled",
        //             "description": "Bitcoin / U.S. dollar Perpetual",
        //             "market_type": "PERPETUAL",
        //             "underlying_asset": "Kaiko BTC Benchmark Reference Rate",
        //             "payoff_type": "Linear",
        //             "contract_size": "1.00000000",
        //             "isin": "EZHKD4DNKHY3"
        //         }
        //
        const result = [];
        for (let i = 0; i < response.length; i++) {
            const market = this.safeDict(response, i);
            const baseId = this.safeString(market, 'base_currency');
            const quoteId = this.safeString(market, 'counter_currency');
            const base = this.safeCurrencyCode(baseId);
            const quote = this.safeCurrencyCode(quoteId);
            if ((base === undefined) || (quote === undefined)) {
                continue;
            }
            let settleId = undefined;
            const marketTypeRaw = this.safeString(market, 'market_type');
            let symbol = base + '/' + quote;
            let type = undefined;
            let subType = undefined;
            if (marketTypeRaw === 'SPOT') {
                type = 'spot';
            }
            else if (marketTypeRaw === 'PERPETUAL') {
                type = 'swap';
                settleId = quoteId;
                symbol = base + '/' + quote + ':' + this.safeString(market, 'counter_currency', '');
                const payoffType = this.safeString(market, 'payoff_type');
                if (payoffType === 'Linear') {
                    subType = 'linear';
                }
                else if (payoffType === 'Inverse') {
                    subType = 'inverse';
                }
            }
            const isSpot = (type === 'spot');
            const settle = (settleId !== undefined && settleId !== '') ? this.safeCurrencyCode(settleId) : undefined;
            const linear = isSpot ? undefined : true;
            const inverse = isSpot ? undefined : false;
            result.push({
                'id': this.safeString(market, 'market_symbol'),
                'symbol': symbol,
                'base': base,
                'quote': quote,
                'settle': settle,
                'baseId': baseId,
                'quoteId': quoteId,
                'settleId': settleId,
                'type': type,
                'subType': subType,
                'spot': isSpot,
                'margin': false,
                'future': false,
                'swap': !isSpot,
                'option': false,
                'active': (this.safeString(market, 'trading') === 'Enabled'),
                'contract': !isSpot,
                'linear': linear,
                'inverse': inverse,
                'contractSize': undefined,
                'expiry': undefined,
                'expiryDatetime': undefined,
                'strike': undefined,
                'optionType': undefined,
                'precision': {
                    'amount': this.parseNumber(this.parsePrecision(this.safeString(market, 'base_decimals'))),
                    'price': this.parseNumber(this.parsePrecision(this.safeString(market, 'counter_decimals'))),
                },
                'limits': {
                    'leverage': {
                        'min': undefined,
                        'max': undefined,
                    },
                    'amount': {
                        'min': this.safeNumber(market, 'minimum_order_amount'),
                        'max': this.safeNumber(market, 'maximum_order_amount'),
                    },
                    'price': {
                        'min': undefined,
                        'max': undefined,
                    },
                    'cost': {
                        'min': this.safeNumber(market, 'minimum_order_value'),
                        'max': this.safeNumber(market, 'maximum_order_value'),
                    },
                },
                'created': undefined,
                'info': market,
            });
        }
        return result;
    }
    constructCurrencyObject(id, code, name, precision, minCost, originalPayload) {
        let currencyType = 'crypto';
        const description = this.describe();
        const fees = this.safeDict(description, 'fees', {});
        const fundingFees = this.safeDict(fees, 'funding', {});
        const withdrawFee = this.safeNumber(fundingFees, 'withdraw');
        if (this.isFiat(code)) {
            currencyType = 'fiat';
        }
        const tickSize = this.parseNumber(this.parsePrecision(this.numberToString(precision)));
        return {
            'id': id,
            'code': code,
            'info': originalPayload, // the original payload
            'type': currencyType,
            'name': name,
            'active': true,
            'deposit': undefined,
            'withdraw': undefined,
            'fee': withdrawFee,
            'precision': tickSize,
            'limits': {
                'amount': {
                    'min': tickSize,
                    'max': undefined,
                },
                'price': {
                    'min': tickSize,
                    'max': undefined,
                },
                'cost': {
                    'min': minCost,
                    'max': undefined,
                },
                'withdraw': {
                    'min': undefined,
                    'max': undefined,
                },
            },
            'networks': {},
        };
    }
    async fetchMarketsFromCache(params = {}) {
        // this method is now redundant
        // currencies are now fetched before markets
        const options = this.safeDict(this.options, 'fetchMarkets', {});
        const timestamp = this.safeInteger(options, 'timestamp');
        const expires = this.safeInteger(options, 'expires', 1000);
        const now = this.milliseconds();
        if ((timestamp === undefined) || ((expires !== undefined) && ((now - timestamp) > expires))) {
            const response = await this.publicGetMarkets(params);
            //
            //    [
            //        {
            //            "name": "BTC/USD",
            //            "market_symbol": "btcusd",
            //            "base_currency": "BTC",
            //            "base_decimals": 8,
            //            "counter_currency": "USD",
            //            "counter_decimals": 0,
            //            "minimum_order_value": "10",
            //            "trading": "Enabled",
            //            "instant_order_counter_decimals": 2,
            //            "instant_and_market_orders": "Enabled",
            //            "description": "Bitcoin / U.S. dollar",
            //            "market_type": "SPOT"
            //        },
            //
            this.options['fetchMarkets'] = this.extend(options, {
                'response': response,
                'timestamp': now,
            });
        }
        const cache = this.safeDict(this.options, 'fetchMarkets', {});
        const markets = this.safeList(cache, 'response', []);
        return markets;
    }
    /**
     * @method
     * @name bitstamp#fetchCurrencies
     * @description fetches all available currencies on an exchange
     * @see https://www.bitstamp.net/api/#tag/Market-info/operation/GetTradingPairsInfo
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an associative dictionary of currencies
     */
    async fetchCurrencies(params = {}) {
        const response = await this.fetchMarketsFromCache(params);
        //
        //     [
        //         {
        //             "trading": "Enabled",
        //             "base_decimals": 8,
        //             "url_symbol": "btcusd",
        //             "name": "BTC/USD",
        //             "instant_and_market_orders": "Enabled",
        //             "minimum_order": "20.0 USD",
        //             "counter_decimals": 2,
        //             "description": "Bitcoin / U.S. dollar"
        //         },
        //     ]
        //
        return this.parseCurrencies(response);
    }
    parseCurrencies(rawCurrencies) {
        // each market row yields two currencies so the accumulation happens
        // in a local dictionary here instead of a temp key inside this.options
        // because the shared scratch key raced between concurrent
        // fetchCurrencies invocations in the multi threaded runtimes
        const result = {};
        const arr = this.toArray(rawCurrencies);
        for (let i = 0; i < arr.length; i++) {
            const market = this.safeDict(arr, i, {});
            const baseId = this.safeString(market, 'base_currency');
            const quoteId = this.safeString(market, 'counter_currency');
            const base = this.safeCurrencyCode(baseId);
            const quote = this.safeCurrencyCode(quoteId);
            const description = this.safeString(market, 'description');
            if (description === undefined) {
                throw new errors.ExchangeError(this.id + ' parseCurrencies() missing description');
            }
            const descriptionParts = description.split(' / ');
            const baseDescription = this.safeString(descriptionParts, 0);
            const quoteDescription = this.safeString(descriptionParts, 1);
            const minimumOrder = this.safeString(market, 'minimum_order_value');
            if (minimumOrder === undefined) {
                throw new errors.ExchangeError(this.id + ' parseCurrencies() missing minimumOrder');
            }
            const parts = minimumOrder.split(' ');
            const cost = this.safeString(parts, 0);
            if ((base !== undefined) && !(base in result)) {
                const baseDecimals = this.safeInteger(market, 'base_decimals');
                result[base] = this.constructCurrencyObject(baseId, base, baseDescription, baseDecimals, undefined, market);
            }
            if ((quote !== undefined) && !(quote in result)) {
                const counterDecimals = this.safeInteger(market, 'counter_decimals');
                result[quote] = this.constructCurrencyObject(quoteId, quote, quoteDescription, counterDecimals, this.parseNumber(cost), market);
            }
        }
        return result;
    }
    /**
     * @method
     * @name bitstamp#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://www.bitstamp.net/api/#tag/Order-book/operation/GetOrderBook
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    async fetchOrderBook(symbol, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'pair': market['id'],
        };
        const response = await this.publicGetOrderBookPair(this.extend(request, params));
        //
        //     {
        //         "timestamp": "1583652948",
        //         "microtimestamp": "1583652948955826",
        //         "bids": [
        //             [ "8750.00", "1.33685271" ],
        //             [ "8749.39", "0.07700000" ],
        //             [ "8746.98", "0.07400000" ],
        //         ]
        //         "asks": [
        //             [ "8754.10", "1.51995636" ],
        //             [ "8754.71", "1.40000000" ],
        //             [ "8754.72", "2.50000000" ],
        //         ]
        //     }
        //
        const microtimestamp = this.safeInteger(response, 'microtimestamp');
        if (microtimestamp === undefined) {
            throw new errors.ExchangeError(this.id + ' fetchOrderBook() missing microtimestamp');
        }
        const timestamp = this.parseToInt(microtimestamp / 1000);
        const orderbook = this.parseOrderBook(response, market['symbol'], timestamp);
        orderbook['nonce'] = microtimestamp;
        return orderbook;
    }
    parseTicker(ticker, market = undefined) {
        //
        // {
        //     "timestamp": "1686068944",
        //     "high": "26252",
        //     "last": "26216",
        //     "bid": "26208",
        //     "vwap": "25681",
        //     "volume": "3563.13819902",
        //     "low": "25350",
        //     "ask": "26211",
        //     "open": "25730",
        //     "open_24": "25895",
        //     "percent_change_24": "1.24",
        //     "pair": "BTC/USD"
        // }
        //
        // the pair is BTC/USD or BTC/USD-PERP, the market ids are btcusd and btcusd-perp
        const pair = this.safeStringLower(ticker, 'pair');
        const marketId = (pair === undefined) ? undefined : pair.replace('/', '');
        const symbol = this.safeSymbol(marketId, market);
        const timestamp = this.safeTimestamp(ticker, 'timestamp');
        const vwap = this.safeString(ticker, 'vwap');
        const baseVolume = this.safeString(ticker, 'volume');
        const quoteVolume = Precise["default"].stringMul(baseVolume, vwap);
        const last = this.safeString(ticker, 'last');
        return this.safeTicker({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'high': this.safeString(ticker, 'high'),
            'low': this.safeString(ticker, 'low'),
            'bid': this.safeString(ticker, 'bid'),
            'bidVolume': undefined,
            'ask': this.safeString(ticker, 'ask'),
            'askVolume': undefined,
            'vwap': vwap,
            'open': this.safeString(ticker, 'open'),
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': undefined,
            'baseVolume': baseVolume,
            'quoteVolume': quoteVolume,
            'info': ticker,
        }, market);
    }
    /**
     * @method
     * @name bitstamp#fetchTicker
     * @description fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://www.bitstamp.net/api/#tag/Tickers/operation/GetMarketTicker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async fetchTicker(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'pair': market['id'],
        };
        const ticker = await this.publicGetTickerPair(this.extend(request, params));
        //
        // {
        //     "timestamp": "1686068944",
        //     "high": "26252",
        //     "last": "26216",
        //     "bid": "26208",
        //     "vwap": "25681",
        //     "volume": "3563.13819902",
        //     "low": "25350",
        //     "ask": "26211",
        //     "open": "25730",
        //     "open_24": "25895",
        //     "percent_change_24": "1.24"
        // }
        //
        return this.parseTicker(ticker, market);
    }
    /**
     * @method
     * @name bitstamp#fetchTickers
     * @description fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market
     * @see https://www.bitstamp.net/api/#tag/Tickers/operation/GetCurrencyPairTickers
     * @param {string[]|undefined} symbols unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async fetchTickers(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const response = await this.publicGetTicker(params);
        //
        // {
        //     "timestamp": "1686068944",
        //     "high": "26252",
        //     "last": "26216",
        //     "bid": "26208",
        //     "vwap": "25681",
        //     "volume": "3563.13819902",
        //     "low": "25350",
        //     "ask": "26211",
        //     "open": "25730",
        //     "open_24": "25895",
        //     "percent_change_24": "1.24",
        //     "pair": "BTC/USD"
        // }
        //
        return this.parseTickers(response, symbols);
    }
    getCurrencyIdFromTransaction(transaction) {
        //
        //     {
        //         "fee": "0.00000000",
        //         "btc_usd": "0.00",
        //         "datetime": XXX,
        //         "usd": 0.0,
        //         "btc": 0.0,
        //         "eth": "0.05000000",
        //         "type": "0",
        //         "id": XXX,
        //         "eur": 0.0
        //     }
        //
        const currencyId = this.safeStringLower(transaction, 'currency');
        if (currencyId !== undefined) {
            return currencyId;
        }
        const transactionOmitted = this.omit(transaction, [
            'fee',
            'price',
            'datetime',
            'type',
            'status',
            'id',
        ]);
        const ids = Object.keys(transactionOmitted);
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            if (id.indexOf('_') < 0) {
                const value = this.safeInteger(transactionOmitted, id);
                if ((value !== undefined) && (value !== 0)) {
                    return id;
                }
            }
        }
        return undefined;
    }
    getMarketFromTrade(trade) {
        const tradeOmitted = this.extend({}, this.omit(trade, [
            'fee',
            'price',
            'datetime',
            'tid',
            'type',
            'order_id',
            'side',
        ]));
        const currencyIds = Object.keys(tradeOmitted);
        const numCurrencyIds = currencyIds.length;
        if (numCurrencyIds > 2) {
            throw new errors.ExchangeError(this.id + ' getMarketFromTrade() too many keys: ' + this.json(currencyIds) + ' in the trade: ' + this.json(tradeOmitted));
        }
        if (numCurrencyIds === 2) {
            const firstCurrencyId = this.safeString(currencyIds, 0, '');
            const secondCurrencyId = this.safeString(currencyIds, 1, '');
            let marketId = firstCurrencyId + secondCurrencyId;
            if ((this.markets_by_id !== undefined) && (marketId in this.markets_by_id)) {
                return this.safeMarket(marketId);
            }
            marketId = secondCurrencyId + firstCurrencyId;
            if ((this.markets_by_id !== undefined) && (marketId in this.markets_by_id)) {
                return this.safeMarket(marketId);
            }
        }
        return undefined;
    }
    parseTrade(trade, market = undefined) {
        //
        // fetchTrades (public)
        //
        //      {
        //          "date": "1637845199",
        //          "tid": "209895701",
        //          "amount": "0.00500000",
        //          "type": "0",             // Transaction type: 0 - buy; 1 - sell
        //          "price": "4451.25"
        //      }
        //
        // fetchMyTrades, trades returned within fetchOrder (private)
        //
        //      {
        //          "fee": "0.11128",
        //          "eth_usdt":  4451.25,
        //          "datetime": "2021-11-25 12:59:59.322000",
        //          "usdt": "-22.26",
        //          "order_id":  1429545880227846,
        //          "usd":  0,
        //          "btc":  0,
        //          "eth": "0.00500000",
        //          "type": "2",                    // Transaction type: 0 - deposit; 1 - withdrawal; 2 - market trade; 14 - sub account transfer; 25 - credited with staked assets; 26 - sent assets to staking; 27 - staking reward; 32 - referral reward; 35 - inter account transfer.
        //          "id":  209895701,
        //          "eur":  0
        //      }
        //
        // from fetchOrder (private)
        //
        //      {
        //          "fee": "0.11128",
        //          "price": "4451.25000000",
        //          "datetime": "2021-11-25 12:59:59.322000",
        //          "usdt": "22.25625000",
        //          "tid": 209895701,
        //          "eth": "0.00500000",
        //          "type": 2                       // Transaction type: 0 - deposit; 1 - withdrawal; 2 - market trade
        //      }
        //
        const id = this.safeString2(trade, 'id', 'tid');
        let symbol = undefined;
        let side = undefined;
        let priceString = this.safeString(trade, 'price');
        let amountString = this.safeString(trade, 'amount');
        let costString = this.safeString(trade, 'cost');
        let rawMarketId = undefined;
        // resolved in the key scan below, falling back to the passed market
        let marketResolved = market;
        if (market === undefined) {
            const tradeCopy = this.extend({}, trade);
            const keys = Object.keys(tradeCopy);
            for (let i = 0; i < keys.length; i++) {
                const currentKey = keys[i];
                if (currentKey !== 'order_id' && currentKey.indexOf('_') >= 0) {
                    rawMarketId = currentKey;
                    marketResolved = this.safeMarket(rawMarketId, marketResolved, '_');
                }
            }
        }
        // if the market is still not defined
        // try to deduce it from used keys
        if (this.safeString(marketResolved, 'symbol') === undefined) {
            marketResolved = this.getMarketFromTrade(trade);
        }
        const feeCostString = this.safeString(trade, 'fee');
        const feeCurrency = this.safeString(marketResolved, 'quote');
        let priceId = undefined;
        if (rawMarketId !== undefined) {
            priceId = rawMarketId;
        }
        else {
            priceId = this.safeString(marketResolved, 'id');
        }
        priceString = this.safeString(trade, priceId, priceString);
        amountString = this.safeString(trade, this.safeString(marketResolved, 'baseId'), amountString);
        costString = this.safeString(trade, this.safeString(marketResolved, 'quoteId'), costString);
        // this endpoint is not aligned with "markets" endpoint
        const baseIdLower = this.safeStringLower(marketResolved, 'baseId', '');
        const quoteIdLower = this.safeStringLower(marketResolved, 'quoteId', '');
        const dashedIdLower = baseIdLower + '_' + quoteIdLower;
        if (priceString === undefined) {
            priceString = this.safeString(trade, dashedIdLower);
        }
        if (amountString === undefined) {
            amountString = this.safeString(trade, baseIdLower);
        }
        if (costString === undefined) {
            costString = this.safeString(trade, quoteIdLower);
        }
        symbol = this.safeString(marketResolved, 'symbol');
        const datetimeString = this.safeString2(trade, 'date', 'datetime');
        let timestamp = undefined;
        if (datetimeString !== undefined) {
            if (datetimeString.indexOf(' ') >= 0) {
                // iso8601
                timestamp = this.parse8601(datetimeString);
            }
            else {
                // string unix epoch in seconds
                const seconds = this.parseToInt(datetimeString);
                timestamp = seconds * 1000;
            }
        }
        // if it is a private trade
        const tradeId = this.safeString(trade, 'id');
        if (tradeId !== undefined) {
            if (amountString !== undefined) {
                const isAmountNeg = Precise["default"].stringLt(amountString, '0');
                if (isAmountNeg) {
                    side = 'sell';
                    amountString = Precise["default"].stringNeg(amountString);
                }
                else {
                    side = 'buy';
                }
            }
        }
        else {
            const sideRaw = this.safeString(trade, 'type');
            if (sideRaw === '1') {
                side = 'sell';
            }
            else if (sideRaw === '0') {
                side = 'buy';
            }
            else {
                side = undefined;
            }
        }
        if (costString !== undefined) {
            costString = Precise["default"].stringAbs(costString);
        }
        let fee = undefined;
        if (feeCostString !== undefined) {
            fee = {
                'cost': feeCostString,
                'currency': feeCurrency,
            };
        }
        return this.safeTrade({
            'id': id,
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'symbol': symbol,
            'order': this.safeString(trade, 'order_id'),
            'type': undefined,
            'side': side,
            'takerOrMaker': undefined,
            'price': priceString,
            'amount': amountString,
            'cost': costString,
            'fee': fee,
        }, marketResolved);
    }
    /**
     * @method
     * @name bitstamp#fetchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://www.bitstamp.net/api/#tag/Transactions-public/operation/GetTransactions
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    async fetchTrades(symbol, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'pair': market['id'],
            'time': 'hour',
        };
        const response = await this.publicGetTransactionsPair(this.extend(request, params));
        //
        //     [
        //         {
        //             "date": "1551814435",
        //             "tid": "83581898",
        //             "price": "0.03532850",
        //             "type": "1",
        //             "amount": "0.85945907"
        //         },
        //         {
        //             "date": "1551814434",
        //             "tid": "83581896",
        //             "price": "0.03532851",
        //             "type": "1",
        //             "amount": "11.34130961"
        //         },
        //     ]
        //
        return this.parseTrades(response, market, since, limit);
    }
    parseOHLCV(ohlcv, market = undefined) {
        //
        //     {
        //         "high": "9064.77",
        //         "timestamp": "1593961440",
        //         "volume": "18.49436608",
        //         "low": "9040.87",
        //         "close": "9064.77",
        //         "open": "9040.87"
        //     }
        //
        return [
            this.safeTimestamp(ohlcv, 'timestamp'),
            this.safeNumber(ohlcv, 'open'),
            this.safeNumber(ohlcv, 'high'),
            this.safeNumber(ohlcv, 'low'),
            this.safeNumber(ohlcv, 'close'),
            this.safeNumber(ohlcv, 'volume'),
        ];
    }
    /**
     * @method
     * @name bitstamp#fetchOHLCV
     * @description fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://www.bitstamp.net/api/#tag/Market-info/operation/GetOHLCData
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest candle to fetch
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    async fetchOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'pair': market['id'],
            'step': this.safeString(this.timeframes, timeframe, timeframe),
        };
        const duration = this.parseTimeframe(timeframe);
        const until = this.safeInteger(params, 'until');
        const untilIsDefined = (until !== undefined);
        const limitResolved = (limit === undefined) ? 1000 : limit;
        if (limit !== undefined) {
            if (since !== undefined) {
                const start = this.parseToInt(since / 1000);
                request['start'] = start;
                if (untilIsDefined) {
                    // Math.min (start + duration * limit - 1, untilSeconds) on integers
                    const untilSeconds = this.parseToInt(until / 1000);
                    request['end'] = ((untilSeconds - start) < duration * limit - 1) ? untilSeconds : this.sum(start, duration * limit - 1);
                }
                else {
                    request['end'] = this.sum(start, duration * limit - 1);
                }
            }
            else if (untilIsDefined) {
                const untilEnd = this.parseToInt(until / 1000);
                request['end'] = untilEnd;
                request['start'] = untilEnd - (duration * limit) - 1;
            }
            request['limit'] = Math.min(limit, 1000); // min 1, max 1000
        }
        else {
            if (since === undefined) {
                request['limit'] = 1000;
                if (untilIsDefined) {
                    const untilEndDefault = this.parseToInt(until / 1000);
                    request['start'] = untilEndDefault - (duration * 1000) - 1;
                    request['end'] = untilEndDefault;
                }
            }
            else {
                const startDefault = this.parseToInt(since / 1000);
                request['start'] = startDefault;
                if (untilIsDefined) {
                    request['end'] = this.parseToInt(until / 1000);
                }
                else {
                    request['end'] = this.sum(startDefault, duration * 1000 - 1);
                }
                request['limit'] = 1000;
            }
        }
        const paramsOmitted = this.omit(params, 'until');
        const response = await this.publicGetOhlcPair(this.extend(request, paramsOmitted));
        //
        //     {
        //         "data": {
        //             "pair": "BTC/USD",
        //             "ohlc": [
        //                 {"high": "9064.77", "timestamp": "1593961440", "volume": "18.49436608", "low": "9040.87", "close": "9064.77", "open": "9040.87"},
        //                 {"high": "9071.59", "timestamp": "1593961500", "volume": "3.48631711", "low": "9058.76", "close": "9061.07", "open": "9064.66"},
        //                 {"high": "9067.33", "timestamp": "1593961560", "volume": "0.04142833", "low": "9061.94", "close": "9061.94", "open": "9067.33"},
        //             ],
        //         }
        //     }
        //
        const data = this.safeDict(response, 'data', {});
        const ohlc = this.safeList(data, 'ohlc', []);
        return this.parseOHLCVs(ohlc, market, timeframe, since, limitResolved);
    }
    parseBalanceList(response) {
        const finalResponse = response; // java req
        const result = {
            'info': finalResponse,
            'timestamp': undefined,
            'datetime': undefined,
        };
        const responseEntries = this.toArray(response);
        for (let i = 0; i < responseEntries.length; i++) {
            const currencyBalance = this.safeDict(responseEntries, i);
            const currencyId = this.safeString(currencyBalance, 'currency');
            const currencyCode = this.safeCurrencyCode(currencyId);
            const account = this.account();
            account['free'] = this.safeString(currencyBalance, 'available');
            account['used'] = this.safeString(currencyBalance, 'reserved');
            account['total'] = this.safeString(currencyBalance, 'total');
            if (currencyCode !== undefined) {
                result[currencyCode] = account;
            }
        }
        return this.safeBalance(result);
    }
    /**
     * @method
     * @name bitstamp#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://www.bitstamp.net/api/#tag/Account-balances/operation/GetAccountBalances
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    async fetchBalance(params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const response = await this.privatePostAccountBalances(params);
        //
        //     [
        //         {
        //             "currency": "usdt",
        //             "total": "7.00000",
        //             "available": "7.00000",
        //             "reserved": "0.00000"
        //         },
        //         ...
        //     ]
        //
        return this.parseBalanceList(response);
    }
    /**
     * @method
     * @name bitstamp#fetchTradingFee
     * @description fetch the trading fees for a market
     * @see https://www.bitstamp.net/api/#tag/Fees/operation/GetTradingFeesForCurrency
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [fee structure]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    async fetchTradingFee(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'market_symbol': market['id'],
        };
        const response = await this.privatePostFeesTrading(this.extend(request, params));
        //
        //     [
        //         {
        //             "currency_pair": "btcusd",
        //             "fees":
        //                 {
        //                     "maker": "0.15000",
        //                     "taker": "0.16000"
        //                 },
        //             "market": "btcusd"
        //         }
        //         ...
        //     ]
        //
        const tradingFeesByMarketId = this.indexBy(response, 'currency_pair');
        let tradingFee = this.safeDict(tradingFeesByMarketId, market['id']);
        if (tradingFee === undefined) {
            tradingFee = {};
        }
        return this.parseTradingFee(tradingFee, market);
    }
    parseTradingFee(fee, market = undefined) {
        const marketId = this.safeString(fee, 'market');
        const fees = this.safeDict(fee, 'fees', {});
        return {
            'info': fee,
            'symbol': this.safeSymbol(marketId, market),
            'maker': this.safeNumber(fees, 'maker'),
            'taker': this.safeNumber(fees, 'taker'),
            'percentage': undefined,
            'tierBased': undefined,
        };
    }
    parseTradingFees(fees) {
        const result = { 'info': fees };
        const feesList = this.toArray(fees);
        for (let i = 0; i < feesList.length; i++) {
            const feeRow = this.safeDict(feesList, i, {});
            const fee = this.parseTradingFee(feeRow);
            const symbol = this.safeString(fee, 'symbol');
            if (symbol !== undefined) {
                result[symbol] = fee;
            }
        }
        return result;
    }
    /**
     * @method
     * @name bitstamp#fetchTradingFees
     * @description fetch the trading fees for multiple markets
     * @see https://www.bitstamp.net/api/#tag/Fees/operation/GetAllTradingFees
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure} indexed by market symbols
     */
    async fetchTradingFees(params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const response = await this.privatePostFeesTrading(params);
        //
        //     [
        //         {
        //             "currency_pair": "btcusd",
        //             "fees":
        //                 {
        //                     "maker": "0.15000",
        //                     "taker": "0.16000"
        //                 },
        //             "market": "btcusd"
        //         }
        //         ...
        //     ]
        //
        return this.parseTradingFees(response);
    }
    /**
     * @method
     * @name bitstamp#fetchTransactionFees
     * @deprecated
     * @description please use fetchDepositWithdrawFees instead
     * @see https://www.bitstamp.net/api/#tag/Fees
     * @param {string[]|undefined} codes list of unified currency codes
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    async fetchTransactionFees(codes = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const response = await this.privatePostFeesWithdrawal(params);
        //
        //     [
        //         {
        //             "currency": "btc",
        //             "fee": "0.00015000",
        //             "network": "bitcoin"
        //         }
        //         ...
        //     ]
        //
        return this.parseTransactionFees(response);
    }
    parseTransactionFees(response, codes = undefined) {
        const result = {};
        const currencies = this.indexBy(response, 'currency');
        const ids = Object.keys(currencies);
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            const fees = this.safeDict(response, i, {});
            const code = this.safeCurrencyCode(id);
            if ((codes !== undefined) && !this.inArray(code, codes)) {
                continue;
            }
            if (code !== undefined) {
                result[code] = {
                    'withdraw_fee': this.safeNumber(fees, 'fee'),
                    'deposit': {},
                    'info': this.safeDict(currencies, id),
                };
            }
        }
        return result;
    }
    /**
     * @method
     * @name bitstamp#fetchDepositWithdrawFees
     * @description fetch deposit and withdraw fees
     * @see https://www.bitstamp.net/api/#tag/Fees/operation/GetAllWithdrawalFees
     * @param {string[]|undefined} codes list of unified currency codes
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    async fetchDepositWithdrawFees(codes = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const response = await this.privatePostFeesWithdrawal(params);
        //
        //     [
        //         {
        //             "currency": "btc",
        //             "fee": "0.00015000",
        //             "network": "bitcoin"
        //         }
        //         ...
        //     ]
        //
        const responseByCurrencyId = this.groupBy(response, 'currency');
        const keys = Object.keys(responseByCurrencyId);
        const depositWithdrawFees = {};
        for (let i = 0; i < keys.length; i++) {
            const currencyId = keys[i];
            const currency = this.safeCurrency(currencyId);
            const code = this.safeString(currency, 'code');
            if ((codes === undefined) || (this.inArray(code, codes))) {
                const feeEntries = this.safeList(responseByCurrencyId, currencyId, []);
                const feeEntriesLength = feeEntries.length;
                const networks = {};
                let withdrawFee = undefined;
                for (let j = 0; j < feeEntriesLength; j++) {
                    const networkEntry = this.safeDict(feeEntries, j);
                    const networkCode = this.networkIdToCode(this.safeString(networkEntry, 'network'), code);
                    withdrawFee = this.safeNumber(networkEntry, 'fee');
                    if (networkCode !== undefined) {
                        networks[networkCode] = {
                            'withdraw': {
                                'fee': withdrawFee,
                                'percentage': undefined,
                            },
                            'deposit': {
                                'fee': undefined,
                                'percentage': undefined,
                            },
                        };
                    }
                }
                const result = this.depositWithdrawFee(feeEntries);
                if (feeEntriesLength > 0) {
                    result['withdraw'] = {
                        'fee': withdrawFee,
                        'percentage': undefined,
                    };
                }
                result['networks'] = networks;
                depositWithdrawFees[code] = result;
            }
        }
        return depositWithdrawFees;
    }
    /**
     * @method
     * @name bitstamp#createOrder
     * @description create a trade order
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/OpenInstantBuyOrder
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/OpenMarketBuyOrder
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/OpenLimitBuyOrder
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/OpenInstantSellOrder
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/OpenMarketSellOrder
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/OpenLimitSellOrder
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async createOrder(symbol, type, side, amount, price = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'pair': market['id'],
            'amount': this.amountToPrecision(symbol, amount),
        };
        const clientOrderId = this.safeString2(params, 'client_order_id', 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['client_order_id'] = clientOrderId;
        }
        const paramsOmitted = (clientOrderId !== undefined) ? this.omit(params, ['clientOrderId']) : params;
        if ((type !== 'market') && (type !== 'instant')) {
            request['price'] = this.priceToPrecision(symbol, price);
        }
        const response = await this.submitOrder(type, this.capitalize(side), this.extend(request, paramsOmitted));
        const orderResponse = (response === undefined) ? {} : response;
        const order = this.parseOrder(orderResponse, market);
        order['type'] = type;
        return order;
    }
    async submitOrder(type, capitalizedSide, request) {
        if (type === 'market') {
            if (capitalizedSide === 'Buy') {
                return await this.privatePostBuyMarketPair(request);
            }
            return await this.privatePostSellMarketPair(request);
        }
        else if (type === 'instant') {
            if (capitalizedSide === 'Buy') {
                return await this.privatePostBuyInstantPair(request);
            }
            return await this.privatePostSellInstantPair(request);
        }
        if (capitalizedSide === 'Buy') {
            return await this.privatePostBuyPair(request);
        }
        return await this.privatePostSellPair(request);
    }
    /**
     * @method
     * @name bitstamp#editOrder
     * @description edit a trade order
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/ReplaceOrder
     * @param {string} id order id
     * @param {string} [symbol] unified symbol of the market to create an order in
     * @param {string} [type] 'market', 'limit' or 'stop_limit'
     * @param {string} [side] 'buy' or 'sell'
     * @param {float} [amount] how much of the currency you want to trade in units of the base currency
     * @param {float} [price] the price for the order, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.triggerPrice] the price to trigger a stop order
     * @param {string} [params.timeInForce] for crypto trading either 'gtc' or 'ioc' can be used
     * @param {string} [params.clientOrderId] a unique identifier for the order, automatically generated if not sent
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async editOrder(id, symbol, type, side, amount = undefined, price = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'amount': this.amountToPrecision(symbol, amount),
            'price': this.priceToPrecision(symbol, price),
        };
        const clientOrderId = this.safeString2(params, 'client_order_id', 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['client_order_id'] = clientOrderId;
        }
        else {
            request['id'] = id;
        }
        const paramsOmitted = (clientOrderId !== undefined) ? this.omit(params, ['clientOrderId']) : params;
        const response = await this.privatePostReplaceOrder(this.extend(request, paramsOmitted));
        const order = this.parseOrder(response, market);
        order['type'] = type;
        return order;
    }
    /**
     * @method
     * @name bitstamp#cancelOrder
     * @description cancels an open order
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/CancelOrder
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelOrder(id, symbol = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const request = {
            'id': id,
        };
        const response = await this.privatePostCancelOrder(this.extend(request, params));
        //
        //    {
        //        "id": 1453282316578816,
        //        "amount": "0.02035278",
        //        "price": "2100.45",
        //        "type": 0,
        //        "market": "BTC/USD"
        //    }
        //
        return this.parseOrder(response);
    }
    /**
     * @method
     * @name bitstamp#cancelAllOrders
     * @description cancel all open orders
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/CancelAllOrders
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/CancelOrdersForMarket
     * @param {string} [symbol] unified market symbol, only orders in the market of this symbol are cancelled when symbol is not undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelAllOrders(symbol = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        let market = undefined;
        const request = {};
        if (symbol !== undefined) {
            market = this.market(symbol);
            request['pair'] = market['id'];
        }
        const requestParams = this.extend(request, params);
        const response = (symbol !== undefined) ? await this.privatePostCancelAllOrdersPair(requestParams) : await this.privatePostCancelAllOrders(requestParams);
        //
        //    {
        //        "canceled": [
        //            {
        //                "id": 1453282316578816,
        //                "amount": "0.02035278",
        //                "price": "2100.45",
        //                "type": 0,
        //                "currency_pair": "BTC/USD",
        //                "market": "BTC/USD"
        //            }
        //        ],
        //        "success": true
        //    }
        //
        const canceled = this.safeList(response, 'canceled');
        return this.parseOrders(canceled);
    }
    parseOrderStatus(status) {
        const statuses = {
            'In Queue': 'open',
            'Open': 'open',
            'Finished': 'closed',
            'Canceled': 'canceled',
            'Cancel pending': 'canceling',
        };
        return this.safeString(statuses, status, status);
    }
    async fetchOrderStatus(id, symbol = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const clientOrderId = this.safeString2(params, 'client_order_id', 'clientOrderId');
        const request = {};
        if (clientOrderId !== undefined) {
            request['client_order_id'] = clientOrderId;
        }
        else {
            request['id'] = id;
        }
        const paramsOmitted = (clientOrderId !== undefined) ? this.omit(params, ['client_order_id', 'clientOrderId']) : params;
        const response = await this.privatePostOrderStatus(this.extend(request, paramsOmitted));
        return this.parseOrderStatus(this.safeString(response, 'status'));
    }
    /**
     * @method
     * @name bitstamp#fetchOrder
     * @description fetches information on an order made by the user
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/GetOrderStatus
     * @param {string} id the order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchOrder(id, symbol = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
        }
        const clientOrderId = this.safeString2(params, 'client_order_id', 'clientOrderId');
        const request = {};
        if (clientOrderId !== undefined) {
            request['client_order_id'] = clientOrderId;
        }
        else {
            request['id'] = id;
        }
        const paramsOmitted = (clientOrderId !== undefined) ? this.omit(params, ['client_order_id', 'clientOrderId']) : params;
        const response = await this.privatePostOrderStatus(this.extend(request, paramsOmitted));
        //
        //      {
        //          "status": "Finished",
        //          "id": 1429545880227846,
        //          "amount_remaining": "0.00000000",
        //          "transactions": [
        //              {
        //                  "fee": "0.11128",
        //                  "price": "4451.25000000",
        //                  "datetime": "2021-11-25 12:59:59.322000",
        //                  "usdt": "22.25625000",
        //                  "tid": 209895701,
        //                  "eth": "0.00500000",
        //                  "type": 2
        //              }
        //         ]
        //     }
        //
        return this.parseOrder(response, market);
    }
    /**
     * @method
     * @name bitstamp#fetchMyTrades
     * @description fetch all trades made by the user
     * @see https://www.bitstamp.net/api/#tag/Transactions-private/operation/GetUserTransactions
     * @see https://www.bitstamp.net/api/#tag/Transactions-private/operation/GetUserTransactionsForMarket
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    async fetchMyTrades(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const request = {};
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
            request['pair'] = market['id'];
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const requestParams = this.extend(request, params);
        const response = (symbol !== undefined) ? await this.privatePostUserTransactionsPair(requestParams) : await this.privatePostUserTransactions(requestParams);
        const result = this.filterBy(response, 'type', '2');
        return this.parseTrades(result, market, since, limit);
    }
    /**
     * @method
     * @name bitstamp#fetchFundingRateHistory
     * @description fetches historical funding rate prices
     * @see https://www.bitstamp.net/api/#tag/Market-info/operation/GetFundingRateHistory
     * @param {string} symbol unified symbol of the market to fetch the funding rate history for
     * @param {int} [since] timestamp in ms of the earliest funding rate to fetch
     * @param {int} [limit] the maximum amount of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure} to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest funding rate
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @param {string} [params.subType] "linear" or "inverse"
     * @returns {object[]} a list of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure}
     */
    async fetchFundingRateHistory(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchFundingRateHistory', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDeterministic('fetchFundingRateHistory', symbol, since, limit, '8h', paramsPaginate);
        }
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const request = {};
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
            request['pair'] = market['id'];
        }
        if (since !== undefined) {
            request['since_timestamp'] = Math.round(since / 1000);
        }
        const [requestUntil, paramsUntil] = this.handleUntilOption('until_timestamp', request, paramsPaginate, 0.001);
        if (limit !== undefined) {
            requestUntil['limit'] = limit;
        }
        const response = await this.publicGetFundingRateHistoryPair(this.extend(requestUntil, paramsUntil));
        //
        //     {
        //         "market": "BTC/USD-PERP",
        //         "funding_rate_history": [
        //             {
        //                 "funding_rate": "0.0024",
        //                 "timestamp": "1644406050"
        //             }
        //         ]
        //     }
        //
        const values = this.safeList(response, 'funding_rate_history', []);
        return this.parseFundingRateHistories(values, market, since, limit);
    }
    parseFundingRateHistory(contract, market = undefined) {
        //
        //     {
        //         "funding_rate": "0.0024",
        //         "timestamp": "1644406050"
        //     }
        //
        const timestamp = this.safeIntegerProduct(contract, 'timestamp', 1000);
        return {
            'info': contract,
            'symbol': this.safeSymbol(undefined, market),
            'fundingRate': this.safeNumber(contract, 'funding_rate'),
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
        };
    }
    /**
     * @method
     * @name bitstamp#fetchDepositsWithdrawals
     * @description fetch history of deposits and withdrawals
     * @see https://www.bitstamp.net/api/#tag/Transactions-private/operation/GetUserTransactions
     * @param {string} [code] unified currency code for the currency of the deposit/withdrawals, default is undefined
     * @param {int} [since] timestamp in ms of the earliest deposit/withdrawal, default is undefined
     * @param {int} [limit] max number of deposit/withdrawals to return, default is undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a list of [transaction structure]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    async fetchDepositsWithdrawals(code = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const request = {};
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const response = await this.privatePostUserTransactions(this.extend(request, params));
        //
        //     [
        //         {
        //             "fee": "0.00000000",
        //             "btc_usd": "0.00",
        //             "id": 1234567894,
        //             "usd": 0,
        //             "btc": 0,
        //             "datetime": "2018-09-08 09:00:31",
        //             "type": "1",
        //             "xrp": "-20.00000000",
        //             "eur": 0,
        //         },
        //         {
        //             "fee": "0.00000000",
        //             "btc_usd": "0.00",
        //             "id": 1134567891,
        //             "usd": 0,
        //             "btc": 0,
        //             "datetime": "2018-09-07 18:47:52",
        //             "type": "0",
        //             "xrp": "20.00000000",
        //             "eur": 0,
        //         },
        //     ]
        //
        let currency = undefined;
        if (code !== undefined) {
            currency = this.currency(code);
        }
        const transactions = this.filterByArray(response, 'type', ['0', '1'], false);
        return this.parseTransactions(transactions, currency, since, limit);
    }
    /**
     * @method
     * @name bitstamp#fetchWithdrawals
     * @description fetch all withdrawals made from an account
     * @see https://www.bitstamp.net/api/#tag/Withdrawals/operation/GetWithdrawalRequests
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch withdrawals for
     * @param {int} [limit] the maximum number of withdrawals structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    async fetchWithdrawals(code = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const request = {};
        if (since !== undefined) {
            request['timedelta'] = this.milliseconds() - since;
        }
        else {
            request['timedelta'] = 50000000; // use max bitstamp approved value
        }
        const response = await this.privatePostWithdrawalRequests(this.extend(request, params));
        //
        //     [
        //         {
        //             "status": 2,
        //             "datetime": "2018-10-17 10:58:13",
        //             "currency": "BTC",
        //             "amount": "0.29669259",
        //             "address": "aaaaa",
        //             "type": 1,
        //             "id": 111111,
        //             "transaction_id": "xxxx",
        //         },
        //         {
        //             "status": 2,
        //             "datetime": "2018-10-17 10:55:17",
        //             "currency": "ETH",
        //             "amount": "1.11010664",
        //             "address": "aaaa",
        //             "type": 16,
        //             "id": 222222,
        //             "transaction_id": "xxxxx",
        //         },
        //     ]
        //
        return this.parseTransactions(response, undefined, since, limit);
    }
    parseTransaction(transaction, currency = undefined) {
        //
        // fetchDepositsWithdrawals
        //
        //     {
        //         "fee": "0.00000000",
        //         "btc_usd": "0.00",
        //         "id": 1234567894,
        //         "usd": 0,
        //         "btc": 0,
        //         "datetime": "2018-09-08 09:00:31",
        //         "type": "1",
        //         "xrp": "-20.00000000",
        //         "eur": 0,
        //     }
        //
        // fetchWithdrawals
        //
        //     {
        //         "status": 2,
        //         "datetime": "2018-10-17 10:58:13",
        //         "currency": "BTC",
        //         "amount": "0.29669259",
        //         "address": "aaaaa",
        //         "type": 1,
        //         "id": 111111,
        //         "transaction_id": "xxxx",
        //     }
        //
        //     {
        //         "id": 3386432,
        //         "type": 14,
        //         "amount": "863.21332500",
        //         "status": 2,
        //         "address": "rE1sdh25BJQ3qFwngiTBwaq3zPGGYcrjp1?dt=1455",
        //         "currency": "XRP",
        //         "datetime": "2018-01-05 15:27:55",
        //         "transaction_id": "001743B03B0C79BA166A064AC0142917B050347B4CB23BA2AB4B91B3C5608F4C"
        //     }
        //
        const timestamp = this.parse8601(this.safeString(transaction, 'datetime'));
        const currencyId = this.getCurrencyIdFromTransaction(transaction);
        const code = this.safeCurrencyCode(currencyId, currency);
        const feeCost = this.safeString(transaction, 'fee');
        let feeCurrency = undefined;
        let amount = undefined;
        const transactionAmount = this.safeString(transaction, 'amount');
        if (transactionAmount !== undefined) {
            amount = transactionAmount;
        }
        else if (currency !== undefined) {
            amount = this.safeString(transaction, currency['id']);
            feeCurrency = this.safeString(currency, 'code');
        }
        else if ((code !== undefined) && (currencyId !== undefined)) {
            amount = this.safeString(transaction, currencyId);
            feeCurrency = code;
        }
        if (amount !== undefined) {
            // withdrawals have a negative amount
            amount = Precise["default"].stringAbs(amount);
        }
        let status = 'ok';
        const rawStatus = this.safeString(transaction, 'status');
        if (rawStatus !== undefined) {
            status = this.parseTransactionStatus(rawStatus);
        }
        let type = undefined;
        const rawType = this.safeString(transaction, 'type');
        if (rawType !== undefined) {
            // from fetchDepositsWithdrawals
            if (rawType === '0') {
                type = 'deposit';
            }
            else if (rawType === '1') {
                type = 'withdrawal';
            }
        }
        else {
            // from fetchWithdrawals
            type = 'withdrawal';
        }
        let tag = undefined;
        let address = undefined;
        const addressRaw = this.safeString(transaction, 'address');
        if (addressRaw !== undefined) {
            // dt (destination tag) is embedded into the address field
            const addressParts = addressRaw.split('?dt=');
            address = this.safeString(addressParts, 0);
            const addressPartsLength = addressParts.length;
            if (addressPartsLength > 1) {
                tag = this.safeString(addressParts, 1);
            }
        }
        let fee = {
            'currency': undefined,
            'cost': undefined,
            'rate': undefined,
        };
        if (feeCost !== undefined) {
            fee = {
                'currency': feeCurrency,
                'cost': feeCost,
                'rate': undefined,
            };
        }
        return {
            'info': transaction,
            'id': this.safeString(transaction, 'id'),
            'txid': this.safeString(transaction, 'transaction_id'),
            'type': type,
            'currency': code,
            'network': undefined,
            'amount': this.parseNumber(amount),
            'status': status,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'address': address,
            'addressFrom': undefined,
            'addressTo': address,
            'tag': tag,
            'tagFrom': undefined,
            'tagTo': tag,
            'updated': undefined,
            'comment': undefined,
            'internal': undefined,
            'fee': fee,
        };
    }
    parseTransactionStatus(status) {
        //
        //   withdrawals:
        //   0 (open), 1 (in process), 2 (finished), 3 (canceled) or 4 (failed).
        //
        const statuses = {
            '0': 'pending', // Open
            '1': 'pending', // In process
            '2': 'ok', // Finished
            '3': 'canceled', // Canceled
            '4': 'failed', // Failed
        };
        return this.safeString(statuses, status, status);
    }
    parseOrder(order, market = undefined) {
        //
        //   from fetch order:
        //     { status: "Finished",
        //       "id": 731693945,
        //       "client_order_id": '',
        //       "transactions":
        //       [ { fee: "0.000019",
        //           "price": "0.00015803",
        //           "datetime": "2018-01-07 10:45:34.132551",
        //           "btc": "0.0079015000000000",
        //           "tid": 42777395,
        //           "type": 2,
        //           "xrp": "50.00000000" } ] }
        //
        //   partially filled order:
        //     { "id": 468646390,
        //       "client_order_id": "",
        //       "status": "Canceled",
        //       "transactions": [{
        //           "eth": "0.23000000",
        //           "fee": "0.09",
        //           "tid": 25810126,
        //           "usd": "69.8947000000000000",
        //           "type": 2,
        //           "price": "303.89000000",
        //           "datetime": "2017-11-11 07:22:20.710567"
        //       }]}
        //
        //   from create order response:
        //       {
        //           "price": "0.00008012",
        //           "client_order_id": '',
        //           "currency_pair": "XRP/BTC",
        //           "datetime": "2019-01-31 21:23:36",
        //           "amount": "15.00000000",
        //           "type": "0",
        //           "id": "2814205012"
        //       }
        //
        // cancelOrder
        //
        //    {
        //        "id": 1453282316578816,
        //        "amount": "0.02035278",
        //        "price": "2100.45",
        //        "type": 0,
        //        "market": "BTC/USD"
        //    }
        //
        // editOrder
        //
        //    {
        //        "order_id": 1453282316578816,
        //        "order_type": "0",
        //        "market": "BTC/USD",
        //        "amount": "0.02035278",
        //        "price": "2100.45",
        //        "datetime": "2025-10-17T14:23:01.725000Z",
        //        "orig_order_id": 1453282316578816,
        //        "orig_client_order_id": "my-original-order-123",
        //        "status": "Open"
        //    }
        //
        const id = this.safeString2(order, 'id', 'order_id');
        const clientOrderId = this.safeString2(order, 'client_order_id', 'orig_client_order_id');
        let side = this.safeString2(order, 'type', 'order_type');
        if (side !== undefined) {
            side = (side === '1') ? 'sell' : 'buy';
        }
        // there is no timestamp from fetchOrder
        const timestamp = this.parse8601(this.safeString(order, 'datetime'));
        const marketId = this.safeStringLower(order, 'currency_pair');
        const symbol = this.safeSymbol(marketId, market, '/');
        const status = this.parseOrderStatus(this.safeString(order, 'status'));
        const amount = this.safeString(order, 'amount');
        const transactions = this.safeList(order, 'transactions', []);
        const price = this.safeString(order, 'price');
        return this.safeOrder({
            'id': id,
            'clientOrderId': clientOrderId,
            'datetime': this.iso8601(timestamp),
            'timestamp': timestamp,
            'lastTradeTimestamp': undefined,
            'status': status,
            'symbol': symbol,
            'type': undefined,
            'timeInForce': undefined,
            'postOnly': undefined,
            'side': side,
            'price': price,
            'triggerPrice': undefined,
            'cost': undefined,
            'amount': amount,
            'filled': undefined,
            'remaining': undefined,
            'trades': transactions,
            'fee': undefined,
            'info': order,
            'average': undefined,
        }, market);
    }
    parseLedgerEntryType(type) {
        const types = {
            '0': 'transaction',
            '1': 'transaction',
            '2': 'trade',
            '14': 'transfer',
        };
        return this.safeString(types, type, type);
    }
    parseLedgerEntry(item, currency = undefined) {
        //
        //     [
        //         {
        //             "fee": "0.00000000",
        //             "btc_usd": "0.00",
        //             "id": 1234567894,
        //             "usd": 0,
        //             "btc": 0,
        //             "datetime": "2018-09-08 09:00:31",
        //             "type": "1",
        //             "xrp": "-20.00000000",
        //             "eur": 0,
        //         },
        //         {
        //             "fee": "0.00000000",
        //             "btc_usd": "0.00",
        //             "id": 1134567891,
        //             "usd": 0,
        //             "btc": 0,
        //             "datetime": "2018-09-07 18:47:52",
        //             "type": "0",
        //             "xrp": "20.00000000",
        //             "eur": 0,
        //         },
        //     ]
        //
        const type = this.parseLedgerEntryType(this.safeString(item, 'type'));
        if (type === 'trade') {
            const parsedTrade = this.parseTrade(item);
            let market = undefined;
            const itemDict = this.extend({}, item);
            const keys = Object.keys(itemDict);
            for (let i = 0; i < keys.length; i++) {
                const currentKey = keys[i];
                if (currentKey.indexOf('_') >= 0) {
                    const marketId = currentKey.replace('_', '');
                    market = this.safeMarket(marketId, market);
                }
            }
            // if the market is still not defined
            // try to deduce it from used keys
            if (this.safeString(market, 'symbol') === undefined) {
                market = this.getMarketFromTrade(item);
            }
            const direction = (this.safeString(parsedTrade, 'side') === 'buy') ? 'in' : 'out';
            return this.safeLedgerEntry({
                'info': item,
                'id': parsedTrade['id'],
                'timestamp': parsedTrade['timestamp'],
                'datetime': parsedTrade['datetime'],
                'direction': direction,
                'account': undefined,
                'referenceId': parsedTrade['order'],
                'referenceAccount': undefined,
                'type': type,
                'currency': this.safeString(market, 'base'),
                'amount': parsedTrade['amount'],
                'before': undefined,
                'after': undefined,
                'status': 'ok',
                'fee': parsedTrade['fee'],
            }, currency);
        }
        else {
            const parsedTransaction = this.parseTransaction(item, currency);
            let direction = undefined;
            const transactionCurrency = this.safeString(parsedTransaction, 'currency');
            const itemAmount = this.safeString(item, 'amount');
            const hasTransactionCurrency = (itemAmount === undefined) && (transactionCurrency !== undefined);
            let currencyResolved = currency;
            if (hasTransactionCurrency) {
                currencyResolved = this.currency(this.safeString(parsedTransaction, 'currency'));
            }
            if (itemAmount !== undefined) {
                direction = Precise["default"].stringGt(itemAmount, '0') ? 'in' : 'out';
            }
            else if (transactionCurrency !== undefined) {
                const amount = this.safeString(item, this.safeString(currencyResolved, 'id'));
                direction = Precise["default"].stringGt(amount, '0') ? 'in' : 'out';
            }
            return this.safeLedgerEntry({
                'info': item,
                'id': parsedTransaction['id'],
                'timestamp': parsedTransaction['timestamp'],
                'datetime': parsedTransaction['datetime'],
                'direction': direction,
                'account': undefined,
                'referenceId': parsedTransaction['txid'],
                'referenceAccount': undefined,
                'type': type,
                'currency': parsedTransaction['currency'],
                'amount': parsedTransaction['amount'],
                'before': undefined,
                'after': undefined,
                'status': parsedTransaction['status'],
                'fee': parsedTransaction['fee'],
            }, currencyResolved);
        }
    }
    /**
     * @method
     * @name bitstamp#fetchLedger
     * @description fetch the history of changes, actions done by the user or operations that altered the balance of the user
     * @see https://www.bitstamp.net/api/#tag/Transactions-private/operation/GetUserTransactions
     * @param {string} [code] unified currency code, default is undefined
     * @param {int} [since] timestamp in ms of the earliest ledger entry, default is undefined
     * @param {int} [limit] max number of ledger entries to return, default is undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ledger structure]{@link https://docs.ccxt.com/?id=ledger-entry-structure}
     */
    async fetchLedger(code = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const request = {};
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const response = await this.privatePostUserTransactions(this.extend(request, params));
        let currency = undefined;
        if (code !== undefined) {
            currency = this.currency(code);
        }
        return this.parseLedger(response, currency, since, limit);
    }
    /**
     * @method
     * @name bitstamp#fetchFundingRate
     * @description fetch the current funding rate
     * @see https://www.bitstamp.net/api/#tag/Market-info/operation/GetFundingRate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/?id=funding-rate-structure}
     */
    async fetchFundingRate(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'market_symbol': market['id'],
        };
        const response = await this.publicGetFundingRateMarketSymbol(this.extend(request, params));
        //
        //     {
        //         "funding_rate": "0.0024",
        //         "timestamp": "1644406050",
        //         "market": "BTC/USD-PERP",
        //         "next_funding_time": "1644406050"
        //     }
        //
        return this.parseFundingRate(response, market);
    }
    parseFundingRate(fundingRate, market = undefined) {
        //
        //     {
        //         "funding_rate": "0.0024",
        //         "timestamp": "1644406050",
        //         "market": "BTC/USD-PERP",
        //         "next_funding_time": "1644406050"
        //     }
        //
        // the websocket funding_rate channel additionally carries mark_price and index_price
        //
        const currentTime = this.safeIntegerProduct(fundingRate, 'timestamp', 1000);
        const nextFundingRateTimestamp = this.safeIntegerProduct(fundingRate, 'next_funding_time', 1000);
        const marketId = this.safeString(fundingRate, 'market');
        return {
            'info': fundingRate,
            'symbol': this.safeSymbol(marketId, market),
            'markPrice': this.safeNumber(fundingRate, 'mark_price'),
            'indexPrice': this.safeNumber(fundingRate, 'index_price'),
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
            'timestamp': currentTime,
            'datetime': this.iso8601(currentTime),
            'previousFundingRate': undefined,
            'nextFundingRate': undefined,
            'previousFundingTimestamp': undefined,
            'nextFundingTimestamp': undefined,
            'previousFundingDatetime': undefined,
            'nextFundingDatetime': undefined,
            'fundingRate': this.safeNumber(fundingRate, 'funding_rate'),
            'fundingTimestamp': nextFundingRateTimestamp,
            'fundingDatetime': this.iso8601(nextFundingRateTimestamp),
            'interval': undefined,
        };
    }
    /**
     * @method
     * @name bitstamp#fetchOpenOrders
     * @description fetch all unfilled currently open orders
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/GetAllOpenOrders
     * @see https://www.bitstamp.net/api/#tag/Orders/operation/GetOpenOrdersForMarket
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of  open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchOpenOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        let market = undefined;
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        if (symbol !== undefined) {
            market = this.market(symbol);
        }
        const response = await this.privatePostOpenOrdersAll(params);
        //
        //     [
        //         {
        //             "price": "0.00008012",
        //             "currency_pair": "XRP/BTC",
        //             "client_order_id": '',
        //             "datetime": "2019-01-31 21:23:36",
        //             "amount": "15.00000000",
        //             "type": "0",
        //             "id": "2814205012",
        //         }
        //     ]
        //
        return this.parseOrders(response, market, since, limit, {
            'status': 'open',
            'type': 'limit',
        });
    }
    getCurrencyName(code) {
        /**
         * @ignore
         * @method
         * @param {string} code Unified currency code
         * @returns {string} lowercase version of code
         */
        return code.toLowerCase();
    }
    isFiat(code) {
        return code === 'USD' || code === 'EUR' || code === 'GBP';
    }
    /**
     * @method
     * @name bitstamp#fetchDepositAddress
     * @description fetch the deposit address for a currency associated with this account
     * @see https://www.bitstamp.net/api/#tag/Deposits/operation/GetCryptoDepositAddress
     * @param {string} code unified currency code
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [address structure]{@link https://docs.ccxt.com/?id=address-structure}
     */
    async fetchDepositAddress(code, params = {}) {
        if (this.isFiat(code)) {
            throw new errors.NotSupported(this.id + ' fiat fetchDepositAddress() for ' + code + ' is not supported!');
        }
        // the per-currency implicit methods (privatePostBtcAddress etc.) all route
        // through request(), called here directly to avoid dynamic dispatch
        const response = await this.request(this.getCurrencyName(code) + '_address/', ['private'], 'POST', params);
        const address = this.safeString(response, 'address');
        const tag = this.safeString2(response, 'memo_id', 'destination_tag');
        this.checkAddress(address);
        return {
            'info': response,
            'currency': code,
            'network': undefined,
            'address': address,
            'tag': tag,
        };
    }
    /**
     * @method
     * @name bitstamp#withdraw
     * @description make a withdrawal
     * @see https://www.bitstamp.net/api/#tag/Withdrawals/operation/RequestFiatWithdrawal
     * @see https://www.bitstamp.net/api/#tag/Withdrawals/operation/RequestCryptoWithdrawal
     * @param {string} code unified currency code
     * @param {float} amount the amount to withdraw
     * @param {string} address the address to withdraw to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.tag] memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
     * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    async withdraw(code, amount, address, params = {}) {
        // For fiat withdrawals please provide all required additional parameters in the 'params'
        // Check https://www.bitstamp.net/api/ under 'Open bank withdrawal' for list and description.
        const [tagWithdrawTag, paramsWithdrawTag] = this.handleParamString(params, 'tag');
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        this.checkAddress(address, code, tagWithdrawTag);
        const request = {
            'amount': amount,
        };
        if (!this.isFiat(code)) {
            if (code === 'XRP') {
                if (tagWithdrawTag !== undefined) {
                    request['destination_tag'] = tagWithdrawTag;
                }
            }
            else if (code === 'XLM' || code === 'HBAR') {
                if (tagWithdrawTag !== undefined) {
                    request['memo_id'] = tagWithdrawTag;
                }
            }
            request['address'] = address;
            // the per-currency implicit methods (privatePostBtcWithdrawal etc.) all
            // route through request(), called here directly to avoid dynamic dispatch
            const response = await this.request(this.getCurrencyName(code) + '_withdrawal/', ['private'], 'POST', this.extend(request, paramsWithdrawTag));
            return this.parseTransaction(this.extend({}, response));
        }
        else {
            const currency = this.currency(code);
            request['iban'] = address;
            request['account_currency'] = currency['id'];
            const response = await this.privatePostWithdrawalOpen(this.extend(request, paramsWithdrawTag));
            return this.parseTransaction(this.extend({}, response), currency);
        }
    }
    /**
     * @method
     * @name bitstamp#transfer
     * @description transfer currency internally between wallets on the same account
     * @see https://www.bitstamp.net/api/#tag/Sub-account/operation/TransferFromMainToSub
     * @see https://www.bitstamp.net/api/#tag/Sub-account/operation/TransferFromSubToMain
     * @param {string} code unified currency code
     * @param {float} amount amount to transfer
     * @param {string} fromAccount account to transfer from
     * @param {string} toAccount account to transfer to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
     */
    async transfer(code, amount, fromAccount, toAccount, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const currency = this.currency(code);
        const request = {
            'amount': this.parseToNumeric(this.currencyToPrecision(code, amount)),
            'currency': this.safeStringUpper(currency, 'id'),
        };
        if (fromAccount === 'main') {
            request['subAccount'] = toAccount;
        }
        else if (toAccount === 'main') {
            request['subAccount'] = fromAccount;
        }
        else {
            throw new errors.BadRequest(this.id + ' transfer() only supports from or to main');
        }
        const requestParams = this.extend(request, params);
        const response = (fromAccount === 'main') ? await this.privatePostTransferFromMain(requestParams) : await this.privatePostTransferToMain(requestParams);
        //
        //    { status: 'ok' }
        //
        const transfer = this.parseTransfer(response, currency);
        transfer['amount'] = amount;
        transfer['fromAccount'] = fromAccount;
        transfer['toAccount'] = toAccount;
        return transfer;
    }
    parseTransfer(transfer, currency = undefined) {
        //
        //    { status: 'ok' }
        //
        const status = this.safeString(transfer, 'status');
        if (currency === undefined) {
            throw new errors.ExchangeError(this.id + ' parseTransfer() could not resolve currency');
        }
        const result = {
            'info': transfer,
            'id': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'currency': currency['code'],
            'amount': undefined,
            'fromAccount': undefined,
            'toAccount': undefined,
            'status': this.parseTransferStatus(status),
        };
        return result;
    }
    parseTransferStatus(status) {
        const statuses = {
            'ok': 'ok',
            'error': 'failed',
        };
        return this.safeString(statuses, status, status);
    }
    nonce() {
        return this.milliseconds();
    }
    sign(path, api = ['public'], method = 'GET', params = {}) {
        const apiName = api[0];
        const apiUrl = this.safeString(this.urls['api'], apiName);
        if (apiUrl === undefined) {
            throw new errors.ExchangeError(this.id + ' sign() has no API URL for this endpoint');
        }
        let url = apiUrl + '/';
        url += this.version + '/';
        url += this.implodeParams(path, params);
        const query = this.omit(params, this.extractParams(path));
        const isPrivatePost = (apiName !== 'public') && (method === 'POST');
        // an empty POST triggers an API0020 error, so empty requests send a dummy object
        // https://github.com/ccxt/ccxt/issues/6846
        const queryString = this.urlencode(query);
        let postBody = this.urlencode({ 'foo': 'bar' });
        if (queryString !== '') {
            postBody = queryString;
        }
        let requestBody = undefined;
        if (isPrivatePost) {
            requestBody = postBody;
        }
        let privateHeaders = {};
        if (apiName === 'public') {
            if (queryString !== '') {
                url += '?' + queryString;
            }
        }
        else {
            this.checkRequiredCredentials();
            const xAuth = 'BITSTAMP ' + this.apiKey;
            const xAuthNonce = this.uuid();
            const xAuthTimestamp = this.milliseconds().toString();
            const xAuthVersion = 'v2';
            let contentType = '';
            privateHeaders = {
                'X-Auth': xAuth,
                'X-Auth-Nonce': xAuthNonce,
                'X-Auth-Timestamp': xAuthTimestamp,
                'X-Auth-Version': xAuthVersion,
            };
            if (method === 'POST') {
                contentType = 'application/x-www-form-urlencoded';
                privateHeaders['Content-Type'] = contentType;
            }
            let authBody = '';
            if (isPrivatePost && postBody !== '') {
                authBody = postBody;
            }
            const auth = xAuth + method + url.replace('https://', '') + contentType + xAuthNonce + xAuthTimestamp + xAuthVersion + authBody;
            const signature = this.hmac(this.encode(auth), this.encode(this.secret), sha2_js.sha256);
            privateHeaders['X-Auth-Signature'] = signature;
        }
        const requestHeaders = (apiName === 'public') ? undefined : privateHeaders;
        return { 'url': url, 'method': method, 'body': requestBody, 'headers': requestHeaders };
    }
    handleErrors(code, reason, url, method, headers, body, response, requestHeaders, requestBody) {
        if (response === undefined) {
            return undefined;
        }
        //
        //     {"error": "No permission found"} // fetchDepositAddress returns this on apiKeys that don't have the permission required
        //     {"status": "error", "reason": {"__all__": ["Minimum order size is 5.0 EUR."]}}
        //     reuse of a nonce gives: { status: 'error', reason: 'Invalid nonce', code: 'API0004' }
        //
        const status = this.safeString(response, 'status');
        const errorDict = this.safeDict(response, 'error');
        const errorMessage = this.safeString(response, 'error');
        if ((status === 'error') || (errorDict !== undefined) || (errorMessage !== undefined)) {
            const reasonDict = this.safeDict(response, 'reason');
            const reasonMessage = this.safeString(response, 'reason');
            const errors$1 = [];
            if (errorDict !== undefined) {
                const messages = this.parseErrorMessages(errorDict, {});
                for (let i = 0; i < messages.length; i++) {
                    errors$1.push(messages[i]);
                }
            }
            else if (errorMessage !== undefined) {
                errors$1.push(errorMessage);
            }
            if (reasonDict !== undefined) {
                const reasons = this.safeList(reasonDict, '__all__', []);
                for (let i = 0; i < reasons.length; i++) {
                    errors$1.push(reasons[i]);
                }
            }
            else if (reasonMessage !== undefined) {
                errors$1.push(reasonMessage);
            }
            const codeError = this.safeString(response, 'code');
            if (codeError === 'API0005') {
                throw new errors.AuthenticationError(this.id + ' invalid signature, use the uid for the main account if you have subaccounts');
            }
            const feedback = this.id + ' ' + body;
            for (let i = 0; i < errors$1.length; i++) {
                const value = this.safeString(errors$1, i);
                this.throwExactlyMatchedException(this.exceptions['exact'], value, feedback);
                this.throwBroadlyMatchedException(this.exceptions['broad'], value, feedback);
            }
            throw new errors.ExchangeError(feedback);
        }
        return undefined;
    }
    parseErrorMessages(error, reasonInner) {
        let errors = [];
        if (typeof error === 'string') {
            errors.push(error);
        }
        else if (error !== undefined) {
            const errorDict = this.extend({}, error);
            const keys = Object.keys(errorDict);
            for (let i = 0; i < keys.length; i++) {
                const key = keys[i];
                const values = this.safeList(errorDict, key);
                if (values !== undefined) {
                    errors = this.arrayConcat(errors, values);
                }
                else {
                    errors.push(errorDict[key]);
                }
            }
        }
        if (typeof reasonInner === 'string') {
            errors.push(reasonInner);
        }
        else {
            const all = this.safeList(reasonInner, '__all__', []);
            for (let i = 0; i < all.length; i++) {
                errors.push(all[i]);
            }
        }
        return errors;
    }
}

exports["default"] = bitstamp;
