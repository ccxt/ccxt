import assert from 'assert';
import ccxt from '../../../../ccxt.js';

async function testLiquidityUnsupported () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    for (const method of [ 'fetchLiquidity', 'fetchPoolFees' ] as const) {
        for (const poolId of [ undefined, 'pool-123' ]) {
            const suffix = (poolId === undefined) ? '' : ' for pool ' + poolId;
            await assert.rejects (
                exchange[method] (poolId),
                (error: Error) => (error instanceof ccxt.NotSupported) && (error.message === 'sampleexchange ' + method + '() is not supported' + suffix),
            );
        }
    }
}

export default testLiquidityUnsupported;
