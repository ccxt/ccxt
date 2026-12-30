// AUTO_TRANSPILE_ENABLED
import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testCalculateFee () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleexchange',
        'markets': {
            'ETH/BTC': {
                'id': 'ETHBTC',
                'symbol': 'ETH/BTC',
                'base': 'ETH',
                'quote': 'BTC',
                'spot': true,
                'contract': false,
                'taker': 0.001,
                'maker': 0.001,
                'feeSide': 'get',
            },
            'BTC/USDT:USDT': {
                'id': 'BTCUSDT',
                'symbol': 'BTC/USDT:USDT',
                'base': 'BTC',
                'quote': 'USDT',
                'settle': 'USDT',
                'spot': false,
                'swap': true,
                'contract': true,
                'linear': true,
                'inverse': false,
                'contractSize': 0.01,
                'taker': 0.0005,
                'maker': 0.0002,
                'feeSide': 'quote',
            },
            'BTC/USD:BTC': {
                'id': 'BTCUSD',
                'symbol': 'BTC/USD:BTC',
                'base': 'BTC',
                'quote': 'USD',
                'settle': 'BTC',
                'spot': false,
                'swap': true,
                'contract': true,
                'linear': false,
                'inverse': true,
                'contractSize': 100,
                'taker': 0.0005,
                'maker': 0.0001,
                'feeSide': 'base',
            },
        },
    });

    // spot: sell 10 ETH at 0.05 BTC, feeSide 'get' charges the quote currency
    const spotFee = exchange.calculateFee ('ETH/BTC', 'limit', 'sell', 10, 0.05, 'taker', {});
    assert (spotFee['currency'] === 'BTC');
    assert (spotFee['cost'] === 0.0005);

    // linear swap: amount is in contracts, so the fee is charged on
    // amount * contractSize * price = 10 * 0.01 * 100000 = 10000 USDT
    const linearFee = exchange.calculateFee ('BTC/USDT:USDT', 'limit', 'buy', 10, 100000, 'taker', {});
    assert (linearFee['currency'] === 'USDT');
    assert (linearFee['cost'] === 5);

    // inverse swap: the settle-currency notional is
    // amount * contractSize / price = 1 * 100 / 100000 = 0.001 BTC
    const inverseFee = exchange.calculateFee ('BTC/USD:BTC', 'limit', 'buy', 1, 100000, 'taker', {});
    assert (inverseFee['currency'] === 'BTC');
    assert (inverseFee['cost'] === 0.0000005);

    // contract markets need a price to value the notional in settle
    // currency, a missing price must not silently return an undefined cost
    let caught = false;
    try {
        exchange.calculateFee ('BTC/USDT:USDT', 'market', 'buy', 10, undefined, 'taker', {});
    } catch (error) {
        caught = true;
    }
    assert (caught);
}

export default testCalculateFee;
