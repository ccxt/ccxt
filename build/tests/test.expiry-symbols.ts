import assert from 'node:assert/strict';
import Bitget from '../../ts/src/bitget.js';
import Binance from '../../ts/src/binance.js';
import Deribit from '../../ts/src/deribit.js';
import KucoinFutures from '../../ts/src/kucoinfutures.js';
import CoinbaseInternational from '../../ts/src/coinbaseinternational.js';
import Gate from '../../ts/src/gate.js';
import Htx from '../../ts/src/htx.js';
import Okx from '../../ts/src/okx.js';

const expiry = 1743148800000;
const bitget = new Bitget ();
const marketWithoutPeriod = bitget.safeMarketStructure ({ 'symbol': 'BTC/USDT' });
assert.equal ('period' in marketWithoutPeriod, false);
const bitgetMarket = bitget.parseMarket ({
    'symbol': 'BTCUSDH25', 'baseCoin': 'BTC', 'quoteCoin': 'USD', 'supportMarginCoins': [ 'BTC' ],
    'symbolType': 'delivery', 'deliveryTime': expiry, 'deliveryPeriod': 'this_quarter',
    'priceEndStep': '1', 'sizeMultiplier': '1',
});
assert.equal (bitgetMarket.symbol, 'BTC/USD:BTC-250328-Q');
assert.equal (bitgetMarket.period, 'Q');
const bitgetUtaMarket = bitget.parseMarket ({
    'symbol': 'BTCCMH25', 'baseCoin': 'BTC', 'quoteCoin': 'USD', 'category': 'COIN-FUTURES',
    'type': 'delivery', 'deliveryTime': expiry, 'deliveryPeriod': 'next_quarter',
});
assert.equal (bitgetUtaMarket.symbol, 'BTC/USD:BTC-250328-Q');
assert.equal (bitgetUtaMarket.period, 'Q');
const bitgetUnknownPeriod = bitget.parseMarket ({
    'symbol': 'BTCCMH25', 'baseCoin': 'BTC', 'quoteCoin': 'USD', 'category': 'COIN-FUTURES',
    'type': 'delivery', 'deliveryTime': expiry, 'deliveryPeriod': 'other',
});
assert.equal (bitgetUnknownPeriod.symbol, 'BTC/USD:BTC-250328');
assert.equal (bitgetUnknownPeriod.period, undefined);
bitget.setMarkets ([ bitgetMarket ]);
assert.equal (bitget.market ('BTC/USD:BTC-250328').symbol, bitgetMarket.symbol);

const binance = new Binance ();
const binanceMarkets = [ 'CURRENT_QUARTER', 'NEXT_QUARTER' ].map ((contractType, index) => binance.parseMarket ({
    'symbol': 'BTCUSD_' + index, 'baseAsset': 'BTC', 'quoteAsset': 'USD', 'marginAsset': 'BTC',
    'contractType': contractType, 'deliveryDate': expiry + index * 86400000,
}));
assert.equal (binanceMarkets[0].symbol, 'BTC/USD:BTC-250328-Q');
assert.equal (binanceMarkets[1].symbol, 'BTC/USD:BTC-250329-Q');
assert.equal (binanceMarkets[1].period, 'Q');
const binanceRolledMarket = binance.parseMarket ({
    'symbol': 'BTCUSD_1', 'baseAsset': 'BTC', 'quoteAsset': 'USD', 'marginAsset': 'BTC',
    'contractType': 'CURRENT_QUARTER', 'deliveryDate': expiry + 86400000,
});
assert.equal (binanceRolledMarket.symbol, binanceMarkets[1].symbol);
const binanceSwap = binance.parseMarket ({
    'symbol': 'BTCUSD_PERP', 'baseAsset': 'BTC', 'quoteAsset': 'USD', 'marginAsset': 'BTC',
    'contractType': 'PERPETUAL', 'deliveryDate': expiry,
});
assert.equal (binanceSwap.symbol, 'BTC/USD:BTC');
assert.equal (binanceSwap.period, undefined);
binance.setMarkets (binanceMarkets);
assert.equal (binance.market ('BTC/USD:BTC-250328').symbol, binanceMarkets[0].symbol);
assert.equal (binance.market ('BTC/USD:BTC-250329').symbol, binanceMarkets[1].symbol);
const binanceLegacySwap = new Binance ({ 'options': { 'defaultType': 'swap' } });
binanceLegacySwap.setMarkets ([ { 'id': 'BTCUSDT', 'symbol': 'BTC/USDT', 'base': 'BTC', 'quote': 'USDT', 'spot': true } ]);
assert.throws (() => binanceLegacySwap.market ('BTC/USDT'), /does not have market symbol/);

const kucoin = new KucoinFutures ();
(kucoin as any).futuresPublicGetContractsActive = async () => ({ 'data': [
    { 'symbol': 'XBTUSDH25', 'type': 'FFICSX', 'baseCurrency': 'BTC', 'quoteCurrency': 'USD', 'settleCurrency': 'BTC', 'expireDate': expiry, 'multiplier': '1' },
    { 'symbol': 'FETUSDTM', 'type': 'FFWCSX', 'baseCurrency': 'FET', 'quoteCurrency': 'USDT', 'settleCurrency': 'USDT', 'expireDate': expiry, 'multiplier': '1' },
    { 'symbol': 'OTHER', 'type': 'OTHER', 'baseCurrency': 'ETH', 'quoteCurrency': 'USD', 'settleCurrency': 'ETH', 'expireDate': expiry, 'multiplier': '1' },
] });
const kucoinMarkets = await kucoin.fetchContractMarkets ();
assert.equal (kucoinMarkets[0].symbol, 'BTC/USD:BTC-250328-Q');
assert.equal (kucoinMarkets[1].symbol, 'FET/USDT:USDT');
assert.equal (kucoinMarkets[1].expiry, undefined);
assert.equal (kucoinMarkets[2].symbol, 'ETH/USD:ETH-250328');
kucoin.setMarkets (kucoinMarkets);
assert.equal (kucoin.market ('BTC/USD:BTC-250328').symbol, kucoinMarkets[0].symbol);

const deribit = new Deribit ();
const instrument = { 'kind': 'option', 'base_currency': 'BTC', 'counter_currency': 'USD', 'settlement_currency': 'BTC', 'expiration_timestamp': expiry, 'strike': 39000, 'option_type': 'call' };
(deribit as any).publicGetGetInstruments = async () => ({ 'result': [
    { ...instrument, 'instrument_name': 'MONTH', 'settlement_period': 'month' },
    { ...instrument, 'instrument_name': 'WEEK', 'settlement_period': 'week' },
    { ...instrument, 'instrument_name': 'DAY', 'settlement_period': 'day' },
    { ...instrument, 'instrument_name': 'FUTURE', 'kind': 'future', 'settlement_period': 'week' },
    { ...instrument, 'instrument_name': 'OTHER', 'kind': 'future', 'base_currency': 'ETH', 'settlement_currency': 'ETH', 'settlement_period': 'other' },
] });
const deribitMarkets = await deribit.fetchMarkets ();
assert.deepEqual (deribitMarkets.map ((market) => market.symbol), [
    'BTC/USD:BTC-250328-M-39000-C', 'BTC/USD:BTC-250328-W-39000-C',
    'BTC/USD:BTC-250328-D-39000-C', 'BTC/USD:BTC-250328-W', 'ETH/USD:ETH-250328',
]);
deribit.setMarkets (deribitMarkets);
assert.throws (() => deribit.market ('BTC/USD:BTC-250328-39000-C'), /ambiguous/);
assert.equal (deribit.market ('BTC/USD:BTC-250328').symbol, 'BTC/USD:BTC-250328-W');
deribit.setMarkets ([ deribitMarkets[0] ]);
assert.equal (deribit.market ('BTC/USD:BTC-250328-39000-C').symbol, deribitMarkets[0].symbol);
deribit.setMarkets ([ deribitMarkets[1] ]);
assert.equal (deribit.market ('BTC/USD:BTC-250328-39000-C-M').symbol, deribitMarkets[1].symbol);
assert.equal (deribit.market ('BTC/USD:BTC-250328-M-39000-C').symbol, deribitMarkets[1].symbol);
assert.equal (deribit.market ('BTC/USD:BTC-240126-39000-C-M').id, 'BTC-26JAN24-39000-C');
assert.equal (deribit.market ('BTC/USD:BTC-240126-39000-C').id, 'BTC-26JAN24-39000-C');
assert.equal (deribit.market ('BTC/USD:BTC-240126-M-39000-C').symbol, 'BTC/USD:BTC-240126-M-39000-C');

const coinbase = new CoinbaseInternational ();
const coinbaseInstrument = { 'instrument_name': 'BTC-28MAR25-39000-C', 'kind': 'option', 'base_currency': 'BTC', 'counter_currency': 'USD', 'settlement_currency': 'BTC', 'expiration_timestamp': expiry, 'strike': 39000, 'option_type': 'call' };
const coinbaseOption = coinbase.parseMarket ({ ...coinbaseInstrument, 'settlement_period': 'month' });
const coinbaseOptionWithoutPeriod = coinbase.parseMarket (coinbaseInstrument);
const coinbaseFuture = coinbase.parseMarket ({ ...coinbaseInstrument, 'instrument_name': 'BTC-28MAR25', 'kind': 'future', 'settlement_period': 'week' });
const coinbaseDaily = coinbase.parseMarket ({ ...coinbaseInstrument, 'instrument_name': 'BTC-DAILY', 'kind': 'future', 'settlement_period': 'day' });
const coinbaseUnknown = coinbase.parseMarket ({ ...coinbaseInstrument, 'instrument_name': 'BTC-UNKNOWN', 'kind': 'future', 'settlement_period': 'other' });
const coinbaseCombo = coinbase.parseMarket ({ ...coinbaseInstrument, 'instrument_name': 'BTC-COMBO', 'kind': 'option_combo', 'settlement_period': 'month' });
assert.equal (coinbaseOption.symbol, 'BTC/USD:BTC-250328-M-39000-C');
assert.equal (coinbaseOption.period, 'M');
assert.equal (coinbaseFuture.symbol, 'BTC/USD:BTC-250328-W');
assert.equal (coinbaseDaily.symbol, 'BTC/USD:BTC-250328-D');
assert.equal (coinbaseUnknown.symbol, 'BTC/USD:BTC-250328');
assert.equal (coinbaseCombo.symbol, 'BTC-COMBO');
coinbase.setMarkets ([ coinbaseOption, coinbaseFuture ]);
assert.equal (coinbase.market ('BTC/USD:BTC-250328-39000-C').symbol, coinbaseOption.symbol);
assert.equal (coinbase.market ('BTC/USD:BTC-250328').symbol, coinbaseFuture.symbol);
coinbase.setMarkets ([ coinbaseOptionWithoutPeriod ]);
assert.equal (coinbase.market ('BTC/USD:BTC-250328-39000-C-M').symbol, coinbaseOptionWithoutPeriod.symbol);

const gate = new Gate ();
const gateCycles = [ 'WEEKLY', 'BI-WEEKLY', 'QUARTERLY', 'BI-QUARTERLY' ];
const gatePeriods = [ 'W', 'BW', 'Q', 'BQ' ];
const gateMarkets = gateCycles.map ((cycle, index) => gate.parseContractMarket ({
    'name': 'BTC_USDT_' + index, 'expire_time': expiry / 1000, 'cycle': cycle, 'quanto_multiplier': '1',
}, 'USDT'));
assert.deepEqual (gateMarkets.map ((market) => market.symbol), gatePeriods.map ((period) => 'BTC/USDT:USDT-250328-' + period));
assert.deepEqual (gateMarkets.map ((market) => market.period), gatePeriods);
gate.setMarkets ([ gateMarkets[1] ]);
assert.equal (gate.market ('BTC/USDT:USDT-250328').symbol, gateMarkets[1].symbol);
assert.equal (gate.market ('BTC/USDT:USDT-250328-W').symbol, gateMarkets[1].symbol);
gate.setMarkets ([ gateMarkets[1], gateMarkets[3] ]);
assert.throws (() => gate.market ('BTC/USDT:USDT-250328'), /ambiguous/);
const gateSwap = gate.parseContractMarket ({ 'name': 'BTC_USDT', 'cycle': 'WEEKLY', 'quanto_multiplier': '1' }, 'USDT');
assert.equal (gateSwap.symbol, 'BTC/USDT:USDT');
assert.equal (gateSwap.period, undefined);
const gateUnknown = gate.parseContractMarket ({ 'name': 'BTC_USDT_UNKNOWN', 'expire_time': expiry / 1000, 'cycle': 'OTHER', 'quanto_multiplier': '1' }, 'USDT');
assert.equal (gateUnknown.symbol, 'BTC/USDT:USDT-250328');
assert.equal (gateUnknown.period, undefined);
const gateOption = new Gate ();
(gateOption as any).fetchOptionUnderlyings = async () => [ 'BTC_USDT' ];
(gateOption as any).publicOptionsGetContracts = async () => [
    { 'name': 'BTC_USDT-20250328-39000-C', 'expiration_time': expiry / 1000, 'strike_price': '39000', 'is_call': true, 'tag': 'WEEK' },
    { 'name': 'BTC_USDT-20250328-40000-C', 'expiration_time': expiry / 1000, 'strike_price': '40000', 'is_call': true, 'tag': 'OTHER' },
    { 'name': 'BTC_USDT-20250328-41000-C', 'expiration_time': expiry / 1000, 'strike_price': '41000', 'is_call': true, 'tag': 'day' },
    { 'name': 'BTC_USDT-20250328-39000-C-MONTH', 'expiration_time': expiry / 1000, 'strike_price': '39000', 'is_call': true, 'tag': 'month' },
];
const gateOptionMarkets = await gateOption.fetchOptionMarkets ();
assert.equal (gateOptionMarkets[0].symbol, 'BTC/USDT:USDT-250328-W-39000-C');
assert.equal (gateOptionMarkets[0].period, 'W');
assert.equal (gateOptionMarkets[1].symbol, 'BTC/USDT:USDT-250328-40000-C');
assert.equal (gateOptionMarkets[2].symbol, 'BTC/USDT:USDT-250328-D-41000-C');
assert.equal (gateOptionMarkets[3].symbol, 'BTC/USDT:USDT-250328-M-39000-C');
gateOption.setMarkets ([ gateOptionMarkets[0] ]);
assert.equal (gateOption.market ('BTC/USDT:USDT-250328-39000-C').symbol, gateOptionMarkets[0].symbol);
gateOption.setMarkets ([ gateOptionMarkets[0], gateOptionMarkets[3] ]);
assert.throws (() => gateOption.market ('BTC/USDT:USDT-250328-39000-C'), /ambiguous/);
const gateExpiredOption = gateOption.createExpiredOptionMarket ('BTC/USDT:USDT-250328-W-39000-C');
assert.equal (gateExpiredOption.id, 'BTC_USDT-20250328-39000-C');
assert.equal (gateExpiredOption.symbol, 'BTC/USDT:USDT-250328-W-39000-C');
assert.equal (gateExpiredOption.period, 'W');
assert.equal (gateExpiredOption.strike, 39000);
const gateExpiredOptionLegacy = gateOption.createExpiredOptionMarket ('BTC/USDT:USDT-250328-39000-C-W');
assert.equal (gateExpiredOptionLegacy.symbol, gateExpiredOption.symbol);
const gateExpiredOptionById = gateOption.createExpiredOptionMarket ('BTC_USDT-20250328-39000-C');
assert.equal (gateExpiredOptionById.symbol, 'BTC/USDT:USDT-250328-39000-C');
assert.equal (gateExpiredOptionById.strike, 39000);

const htx = new Htx ();
const htxContract = { 'symbol': 'BTC', 'contract_code': 'BTC250328', 'delivery_date': '20250328', 'delivery_time': expiry, 'contract_size': 100, 'contract_status': 1 };
const htxTypes = [ 'this_week', 'next_week', 'quarter', 'next_quarter', 'other' ];
(htx as any).contractPublicGetApiV1ContractContractInfo = async () => ({ 'data': htxTypes.map ((contractType) => ({ ...htxContract, 'contract_type': contractType })) });
const htxMarkets = await htx.fetchMarketsByTypeAndSubType ('future', 'inverse');
assert.deepEqual (htxMarkets.map ((market) => market.symbol), [
    'BTC/USD:BTC-250328-W', 'BTC/USD:BTC-250328-W', 'BTC/USD:BTC-250328-Q',
    'BTC/USD:BTC-250328-Q', 'BTC/USD:BTC-250328',
]);
htx.setMarkets ([ htxMarkets[1] ]);
assert.equal (htx.market ('BTC/USD:BTC-250328').symbol, htxMarkets[1].symbol);
htx.setMarkets ([ htxMarkets[2] ]);
assert.equal (htx.market ('BTC/USD:BTC-250328-W').symbol, htxMarkets[2].symbol);

const okx = new Okx ();
const okxInstrument = { 'instId': 'BTC-USD-250328', 'instType': 'FUTURES', 'uly': 'BTC-USD', 'settleCcy': 'BTC', 'expTime': expiry, 'ctVal': '1' };
const okxAliases = [ 'this_week', 'next_week', 'this_month', 'next_month', 'quarter', 'next_quarter', 'third_quarter', 'fourth_quarter', 'this_five_years' ];
const okxPeriods = [ 'W', 'W', 'M', 'M', 'Q', 'Q', 'Q', 'Q', undefined ];
const okxMarkets = okxAliases.map ((alias) => okx.parseMarket ({ ...okxInstrument, 'alias': alias }));
assert.deepEqual (okxMarkets.map ((market) => market.period), okxPeriods);
assert.equal (okxMarkets[5].symbol, 'BTC/USD:BTC-250328-Q');
assert.equal (okxMarkets[8].symbol, 'BTC/USD:BTC-250328');
const okxOption = okx.parseMarket ({ ...okxInstrument, 'instId': 'BTC-USD-250328-39000-C', 'instType': 'OPTION', 'alias': '', 'stk': '39000', 'optType': 'C' });
assert.equal (okxOption.symbol, 'BTC/USD:BTC-250328-39000-C');
const okxWeeklyOption = okx.parseMarket ({ ...okxInstrument, 'instId': 'BTC-USD-250328-39000-C', 'instType': 'OPTION', 'alias': 'this_week', 'stk': '39000', 'optType': 'C' });
assert.equal (okxWeeklyOption.symbol, 'BTC/USD:BTC-250328-39000-C');
assert.equal (okxWeeklyOption.period, undefined);
okx.setMarkets ([ okxMarkets[5] ]);
assert.equal (okx.market ('BTC/USD:BTC-250328').symbol, okxMarkets[5].symbol);
okx.setMarkets ([ okxMarkets[2] ]);
assert.equal (okx.market ('BTC/USD:BTC-250328').symbol, 'BTC/USD:BTC-250328-M');
assert.equal (okx.market ('BTC/USD:BTC-250328-Q').symbol, 'BTC/USD:BTC-250328-M');
okx.setMarkets ([ okxMarkets[2], okxMarkets[5] ]);
assert.throws (() => okx.market ('BTC/USD:BTC-250328-W'), /ambiguous/);
okx.setMarkets ([ okxMarkets[8] ]);
assert.equal (okx.market ('BTC/USD:BTC-250328-Q').symbol, okxMarkets[8].symbol);
okx.setMarkets ([ okxWeeklyOption ]);
assert.equal (okx.market ('BTC/USD:BTC-250328-39000-C').symbol, okxWeeklyOption.symbol);
console.log ('Expiry symbol regression tests passed');