import ccxt, { Exchange, Ticker } from 'ccxt';
import BinancePro from 'ccxt/pro/binance.js';
import BinanceRest from 'ccxt/binance.js';
import Polymarket from 'ccxt/prediction/polymarket.js';
import { Exchange as BaseExchange } from 'ccxt/base/Exchange.js';
import type { Ticker as BaseTicker, PredictionTicker } from 'ccxt/base/types.js';

// Verify the default export has exchange classes
const binance = new ccxt.binance();
const id: string = binance.id;

// Verify named value exports
const exchange: Exchange = binance;

// Verify named type exports
type MyTicker = Ticker;

// Verify static subpath exports and typed exchange methods
const binancePro = new BinancePro();
const binanceRest = new BinanceRest();
const polymarket = new Polymarket();

const proAsBase: BaseExchange = binancePro;
const watchTickerFn: (symbol: string) => Promise<BaseTicker> = (symbol) => binancePro.watchTicker(symbol);
const fetchTickerFn: (symbol: string) => Promise<MyTicker> = (symbol) => binanceRest.fetchTicker(symbol);
const polyFetchTickerFn: (outcome: string) => Promise<PredictionTicker> = (outcome) => polymarket.fetchTicker(outcome);

// Verify dynamic subpath imports preserve full types
async function checkDynamicSubpathTypes(): Promise<void> {
    const { default: DynBinancePro } = await import('ccxt/pro/binance.js');
    const { default: DynBinanceRest } = await import('ccxt/binance.js');
    const { default: DynPolymarket } = await import('ccxt/prediction/polymarket.js');
    const { Exchange: DynExchange } = await import('ccxt/base/Exchange.js');

    const dynPro = new DynBinancePro();
    const dynRest = new DynBinanceRest();
    const dynPoly = new DynPolymarket();
    const dynAsBase: InstanceType<typeof DynExchange> = dynPro;

    const dynWatch: () => Promise<Ticker> = () => dynPro.watchTicker('BTC/USDT');
    const dynFetch: () => Promise<BaseTicker> = () => dynRest.fetchTicker('BTC/USDT');
    const dynPolyFetch: () => Promise<PredictionTicker> = () => dynPoly.fetchTicker('outcome');
    void [id, exchange, proAsBase, watchTickerFn, fetchTickerFn, polyFetchTickerFn, dynAsBase, dynWatch, dynFetch, dynPolyFetch];
}

void checkDynamicSubpathTypes;

console.log('[ESM Types] node16 type-check passed');
