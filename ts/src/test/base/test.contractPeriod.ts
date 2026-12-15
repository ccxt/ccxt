import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testContractPeriod () {
    const exchange = new ccxt.Exchange ({
        'id': 'sampleexchange',
    });
    const now = 1765000000000;
    const week = 7 * 86400000;

    const inferredFuture = exchange.getContractPeriodDetails ('BTC/USD:BTC-261225', 'future', undefined, now, now + week, now, true);
    assert (inferredFuture['period'] === 'W');
    assert (inferredFuture['symbol'] === 'BTC/USD:BTC-261225-W');
    assert (inferredFuture['timeRemaining'] === week);

    const dailyFuture = exchange.getContractPeriodDetails ('BTC/USD:BTC-261225', 'future', undefined, now, now + 86400000, now, true);
    assert (dailyFuture['period'] === 'D');
    const biweeklyFuture = exchange.getContractPeriodDetails ('BTC/USD:BTC-261225', 'future', undefined, now, now + (14 * 86400000), now, true);
    assert (biweeklyFuture['period'] === 'BW');
    const monthlyFuture = exchange.getContractPeriodDetails ('BTC/USD:BTC-261225', 'future', undefined, now, now + (30 * 86400000), now, true);
    assert (monthlyFuture['period'] === 'M');
    const quarterlyFuture = exchange.getContractPeriodDetails ('BTC/USD:BTC-261225', 'future', undefined, now, now + (90 * 86400000), now, true);
    assert (quarterlyFuture['period'] === 'Q');

    const reportedOption = exchange.getContractPeriodDetails ('BTC/USD:BTC-261225-90000-C', 'option', 'Q', now, now + week, now);
    assert (reportedOption['period'] === 'Q');
    assert (reportedOption['symbol'] === 'BTC/USD:BTC-261225-90000-C-Q');

    const replacedSuffix = exchange.getContractPeriodDetails ('BTC/USD:BTC-261225-W', 'future', 'Q', now, now + week, now);
    assert (replacedSuffix['symbol'] === 'BTC/USD:BTC-261225-Q');
    const replacedOptionSuffix = exchange.getContractPeriodDetails ('BTC/USD:BTC-261225-Q-90000-C', 'option', 'M', now, now + week, now);
    assert (replacedOptionSuffix['symbol'] === 'BTC/USD:BTC-261225-90000-C-M');

    const sixMonthTenor = exchange.getContractPeriodDetails ('BTC/USD:BTC-270625', 'future', undefined, now, now + (182 * 86400000), now, true);
    assert (sixMonthTenor['period'] === 'S');
    const yearlyFuture = exchange.getContractPeriodDetails ('BTC/USD:BTC-271215', 'future', undefined, now, now + (365 * 86400000), now, true);
    assert (yearlyFuture['period'] === 'Y');

    const expiredContract = exchange.getContractPeriodDetails ('BTC/USD:BTC-251201', 'future', undefined, now - week, now - 1, now, true);
    assert (expiredContract['timeRemaining'] === -1);
    assert (expiredContract['period'] === 'W');

    const missingDates = exchange.getContractPeriodDetails ('BTC/USD:BTC-261225', 'future', undefined, undefined, undefined, now);
    assert (missingDates['period'] === undefined);
    assert (missingDates['symbol'] === 'BTC/USD:BTC-261225');
    assert (missingDates['timeRemaining'] === undefined);

    const noInference = exchange.getContractPeriodDetails ('BTC/USD:BTC-261225', 'future', undefined, now, now + week, now);
    assert (noInference['period'] === undefined);
    assert (noInference['symbol'] === 'BTC/USD:BTC-261225');

    const spotMarket = exchange.getContractPeriodDetails ('BTC/USD', 'spot', 'Q', now, now + week, now);
    assert (spotMarket['symbol'] === 'BTC/USD');
}

export default testContractPeriod;
