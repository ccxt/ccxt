import os
import sys
import asyncio

root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.append(root)

import ccxt.async_support as ccxt  # noqa: F402

# ----------------------------------------------------------------------------
# hand-written python-only test (not transpiled) - regression test for
# https://github.com/ccxt/ccxt/issues/29926
#
# Concurrent load_markets() callers share one task. Cancelling one caller, or
# letting its wait_for() expire, used to cancel that task and so raised
# CancelledError in every other caller.
# ----------------------------------------------------------------------------


class LoadMarketsExchange(ccxt.Exchange):
    def __init__(self, config={}):
        super(LoadMarketsExchange, self).__init__(config)
        self.started = 0
        self.finished = 0
        self.release = asyncio.Event()
        self.error = None

    async def fetch_markets(self, params={}):
        self.started += 1
        await self.release.wait()
        if self.error is not None:
            raise self.error
        self.finished += 1
        return []


async def start_callers(exchange, count, reload=False):
    callers = [asyncio.ensure_future(exchange.load_markets(reload)) for _ in range(count)]
    await asyncio.sleep(0.01)
    return callers


async def settle(callers):
    return await asyncio.wait_for(asyncio.gather(*callers, return_exceptions=True), 5)


async def test_load_markets_one_caller_cancelled():
    exchange = LoadMarketsExchange()
    callers = await start_callers(exchange, 3)
    callers[0].cancel()
    await asyncio.sleep(0.01)
    callers += await start_callers(exchange, 1)  # a late caller must join the running load
    exchange.release.set()
    results = await settle(callers)
    assert isinstance(results[0], asyncio.CancelledError), 'the cancelled caller must still be cancelled'
    assert results[1:] == [{}, {}, {}], 'the other callers must get the markets, got ' + repr(results[1:])
    assert exchange.started == 1, 'the markets must be fetched once, not ' + str(exchange.started)
    await exchange.close()


async def test_load_markets_one_caller_timed_out():
    exchange = LoadMarketsExchange()
    timed_out = asyncio.ensure_future(asyncio.wait_for(exchange.load_markets(), 0.02))
    callers = await start_callers(exchange, 1)
    await asyncio.sleep(0.05)
    exchange.release.set()
    results = await settle([timed_out] + callers)
    assert isinstance(results[0], asyncio.TimeoutError), 'the caller with a timeout must get it, got ' + repr(results[0])
    assert results[1] == {}, 'the other caller must get the markets, got ' + repr(results[1])
    await exchange.close()


async def test_load_markets_all_callers_cancelled():
    # nobody is waiting anymore, the load must stop and the next call must start a new one
    exchange = LoadMarketsExchange()
    callers = await start_callers(exchange, 2)
    markets_loading = exchange.markets_loading
    for caller in callers:
        caller.cancel()
    await settle(callers)
    await asyncio.sleep(0.01)
    assert markets_loading.cancelled(), 'the load must not keep running in the background'
    exchange.release.set()
    assert await exchange.load_markets() == {}
    assert exchange.started == 2 and exchange.finished == 1
    await exchange.close()


async def test_load_markets_error_reaches_every_caller():
    exchange = LoadMarketsExchange()
    exchange.error = ccxt.NetworkError('no connection')
    callers = await start_callers(exchange, 3)
    callers[0].cancel()
    exchange.release.set()
    results = await settle(callers)
    assert isinstance(results[0], asyncio.CancelledError)
    assert results[1] is exchange.error and results[2] is exchange.error, 'got ' + repr(results[1:])
    exchange.error = None
    assert await exchange.load_markets() == {}, 'the call after a failed load must retry'
    assert exchange.started == 2
    await exchange.close()


async def test_load_markets_reload_one_caller_cancelled():
    exchange = LoadMarketsExchange()
    exchange.release.set()
    await exchange.load_markets()
    exchange.release.clear()
    callers = await start_callers(exchange, 2, True)
    callers[0].cancel()
    exchange.release.set()
    results = await settle(callers)
    assert results[1] == {}, 'the other caller must get the markets, got ' + repr(results[1])
    assert exchange.started == 2, 'concurrent reloads must share one fetch'
    await exchange.load_markets()
    assert exchange.started == 2, 'loaded markets must be reused'
    await exchange.load_markets(True)
    assert exchange.started == 3, 'a later reload must fetch again'
    await exchange.close()


async def test_load_markets_cancellation():
    await test_load_markets_one_caller_cancelled()
    await test_load_markets_one_caller_timed_out()
    await test_load_markets_all_callers_cancelled()
    await test_load_markets_error_reaches_every_caller()
    await test_load_markets_reload_one_caller_cancelled()


if __name__ == '__main__':
    asyncio.run(test_load_markets_cancellation())
    print('load_markets cancellation tests passed')
