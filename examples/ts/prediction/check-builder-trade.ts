// @NO_AUTO_TRANSPILE

import ccxt from '../../../js/ccxt.js';

async function main () {
    const exchange = new ccxt.prediction.polymarket ({});
    try {
        const builderWallet = (exchange.options['builder'] as string).toLowerCase ().replace ('0x', '');
        const builderCode = '0x' + builderWallet.padStart (64, '0');
        console.log ('builder wallet:', exchange.options['builder']);
        console.log ('builder code:  ', builderCode);
        let volume = 0;
        let fees = 0;
        let totalTrades = 0;
        const volumeByWallet: { [wallet: string]: number } = {};
        const now = Date.now ();
        const day = 24 * 60 * 60 * 1000;
        let trades24h = 0;
        let trades7d = 0;
        let trades30d = 0;
        let cursor: string | undefined = undefined;
        while (true) {
            const request: any = { 'builder_code': builderCode };
            if (cursor !== undefined) {
                request['next_cursor'] = cursor;
            }
            const attributed = await exchange.clobPublicGetBuilderTrades (request);
            const data = attributed['data'] ?? [];
            for (const trade of data) {
                const size = parseFloat (trade['sizeUsdc']);
                volume += size;
                fees += parseFloat (trade['builderFee']);
                const wallet = (trade['maker'] as string).toLowerCase ();
                volumeByWallet[wallet] = (volumeByWallet[wallet] ?? 0) + size;
                const age = now - parseInt (trade['matchTime']) * 1000;
                if (age <= day) {
                    trades24h += 1;
                }
                if (age <= 7 * day) {
                    trades7d += 1;
                }
                if (age <= 30 * day) {
                    trades30d += 1;
                }
            }
            totalTrades += data.length;
            console.log ('fetched page of', data.length, 'trades, next_cursor:', attributed['next_cursor']);
            cursor = attributed['next_cursor'];
            if (data.length === 0 || cursor === undefined || cursor === '' || cursor === 'LTE=') {
                break;
            }
        }
        console.log ('Total trades', totalTrades, 'Total volume (USDC)', volume);
        console.log ('Total fees (USDC)', fees);
        const wallets = Object.keys (volumeByWallet).sort ((a, b) => volumeByWallet[b] - volumeByWallet[a]);
        console.log ('Distinct wallets', wallets.length);
        console.log ('Volume per wallet (USDC)');
        for (const wallet of wallets) {
            console.log ('  ', wallet, volumeByWallet[wallet].toFixed (2));
        }
        console.log ('Average trade size (USDC)', (totalTrades > 0) ? (volume / totalTrades).toFixed (2) : 0);
        console.log ('Trades last 24h', trades24h, 'last 7d', trades7d, 'last 30d', trades30d);
    } finally {
        await exchange.close ();
    }
}

await main ();
