import ccxt, { Exchange, Ticker } from 'ccxt';

// Verify the default export has exchange classes
const binance = new ccxt.binance();
const id: string = binance.id;

// Verify named value exports
const exchange: Exchange = binance;

// Verify named type exports
type MyTicker = Ticker;

// Verify dynamic ESM subpath import typing under node16 resolution
async function checkDynamicProImport(): Promise<void> {
    const { default: BinancePro } = await import('ccxt/pro/binance.js');
    const pro = new BinancePro();
    const proId: string = pro.id;
    const watchTickerFn: (symbol: string) => Promise<MyTicker> = (symbol) => pro.watchTicker(symbol);
    void [id, exchange, proId, watchTickerFn];
}

void checkDynamicProImport;

console.log('[CJS Types] node16 type-check passed');
