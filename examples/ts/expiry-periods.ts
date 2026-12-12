// @NO_AUTO_TRANSPILE

import ccxt from '../../js/ccxt.js';
import type { MarketInterface } from '../../js/src/base/types.js';

const exchanges = {
    'coinbaseinternational': ccxt.coinbaseinternational,
    'gate': ccxt.gate,
    'htx': ccxt.htx,
    'okx': ccxt.okx,
};

async function main () {
    const requested = process.argv.slice (2);
    const exchangeIds = (requested.length > 0) ? requested : Object.keys (exchanges);
    for (const exchangeId of exchangeIds) {
        if (!(exchangeId in exchanges)) {
            throw new Error ('Unsupported exchange: ' + exchangeId);
        }
        const ExchangeClass = exchanges[exchangeId as keyof typeof exchanges];
        const options = (exchangeId === 'gate') ? { 'fetchMarkets': { 'types': [ 'future' ] } } : {};
        const exchange = new ExchangeClass ({ 'timeout': 15000, 'options': options });
        try {
            const markets = await exchange.fetchMarkets ();
            exchange.setMarkets (markets);
            const expiryMarkets = markets.filter ((market): market is MarketInterface => (market !== undefined) && (market.future || market.option));
            const datedMarkets = expiryMarkets.filter ((market) => exchange.safeString (market, 'period') !== undefined);
            console.log (exchangeId + ': ' + datedMarkets.length + ' period-bearing markets, ' + (expiryMarkets.length - datedMarkets.length) + ' without a recognized period');
            console.table (datedMarkets.slice (0, 20).map ((market) => ({
                'id': market.id,
                'symbol': market.symbol,
                'period': exchange.safeString (market, 'period'),
                'expiry': market.expiryDatetime,
            })));
            const first = datedMarkets[0];
            if ((first !== undefined) && (first.expiry !== undefined)) {
                const date = exchange.yymmdd (first.expiry, '');
                const period = exchange.safeString (first, 'period');
                const legacySymbol = first.symbol.replace ('-' + date + '-' + period, '-' + date);
                try {
                    console.log ('legacy:', legacySymbol, '->', exchange.market (legacySymbol).symbol);
                } catch (error) {
                    console.log ('legacy lookup:', String (error));
                }
            }
        } finally {
            await exchange.close ();
        }
    }
}

main ().catch ((error) => {
    console.error (error);
    process.exitCode = 1;
});