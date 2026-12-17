import ccxt, { Exchange, Ticker } from 'ccxt';
import BinancePro from 'ccxt/pro/binance';
import BinanceProJs from 'ccxt/pro/binance.js';
import BinanceRest from 'ccxt/binance';
import Polymarket from 'ccxt/prediction/polymarket';
import { Exchange as BaseExchange } from 'ccxt/base/Exchange';
import type { Ticker as BaseTicker, PredictionTicker } from 'ccxt/base/types';

// Verify the default export has exchange classes
const binance = new ccxt.binance();
const id: string = binance.id;

// Verify named value exports
const exchange: Exchange = binance;

// Verify named type exports
type MyTicker = Ticker;

// Verify static subpath exports and typed exchange methods
const binancePro = new BinancePro();
const binanceProJs = new BinanceProJs();
const binanceRest = new BinanceRest();
const polymarket = new Polymarket();

const proAsBase: BaseExchange = binancePro;
const proJsId: string = binanceProJs.id;
const watchTickerFn: (symbol: string) => Promise<BaseTicker> = (symbol) => binancePro.watchTicker(symbol);
const fetchTickerFn: (symbol: string) => Promise<MyTicker> = (symbol) => binanceRest.fetchTicker(symbol);
const polyFetchTickerFn: (outcome: string) => Promise<PredictionTicker> = (outcome) => polymarket.fetchTicker(outcome);

// Verify dynamic subpath imports preserve full types
async function checkDynamicSubpathTypes(): Promise<void> {
    const { default: DynBinancePro } = await import('ccxt/pro/binance');
    const { default: DynBinanceRest } = await import('ccxt/binance');
    const { default: DynPolymarket } = await import('ccxt/prediction/polymarket');
    const { Exchange: DynExchange } = await import('ccxt/base/Exchange');

    const dynPro = new DynBinancePro();
    const dynRest = new DynBinanceRest();
    const dynPoly = new DynPolymarket();
    const dynAsBase: InstanceType<typeof DynExchange> = dynPro;

    const dynWatch: () => Promise<Ticker> = () => dynPro.watchTicker('BTC/USDT');
    const dynFetch: () => Promise<BaseTicker> = () => dynRest.fetchTicker('BTC/USDT');
    const dynPolyFetch: () => Promise<PredictionTicker> = () => dynPoly.fetchTicker('outcome');
    void [id, exchange, proAsBase, proJsId, watchTickerFn, fetchTickerFn, polyFetchTickerFn, dynAsBase, dynWatch, dynFetch, dynPolyFetch];
}

void checkDynamicSubpathTypes;

console.log('[ESM Types] node16 type-check passed');
