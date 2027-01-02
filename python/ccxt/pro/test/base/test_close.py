import asyncio
import os
import sys
from asyncio import gather, sleep

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

import ccxt.pro

async def watch_ticker_loop(exchange):
    try:
        while True:
            await exchange.watch_ticker('BTC/USDT')
            print('ticker received')
    except Exception as e:
        print(f'{e}')
        raise

async def watch_trades_for_symbols_loop(exchange):
    while True:
        await exchange.watch_trades_for_symbols(['BTC/USDT', 'ETH/USDT', 'LTC/USDT'])
        print('trades received')

async def close_after(exchange, seconds):
    await sleep(seconds)
    await exchange.close()

async def _assert_close_cancels(exchange, loop_coro, title, fail_msg):
    print(title)
    try:
        await gather(close_after(exchange, 4), loop_coro)
        assert False, fail_msg
    except asyncio.CancelledError:
        pass
    except Exception as e:
        print(f'Unexpected exception: {e}')
        assert False
    await exchange.close()

async def test_ws_close():
    exchange = ccxt.pro.binance()
    for title, make_coro in (
        ('---- Testing exchange.close(): No future awaiting, should close with no errors', lambda: exchange.watch_ticker('BTC/USDT')),
        ('---- Testing exchange.close(): Open watch multiple, resolve, should close with no errors', lambda: exchange.watch_trades_for_symbols(['BTC/USDT', 'ETH/USDT', 'LTC/USDT'])),
    ):
        print(title)
        await make_coro()
        print('ticker received')
        await exchange.close()
        print('PASSED - exchange closed with no errors')
    await _assert_close_cancels(exchange, watch_ticker_loop(exchange), '---- Testing exchange.close(): Awaiting future should throw ClosedByUser', 'Expected Future rejected with ClosedByUser')
    await _assert_close_cancels(exchange, watch_trades_for_symbols_loop(exchange), '---- Testing exchange.close(): Call watch_multiple unhandled futures are canceled', 'Expected ExchangeClosedByUser error')
    await test_cancelled_task_no_invalid_state(exchange)
    await test_unwatch_tickers_after_cancellation(exchange)
    await test_no_memory_leak()

async def _cancel_and_await(task, label):
    print(f'Cancelling {label} task...')
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        print(f'{label} task cancelled and awaited')

async def test_cancelled_task_no_invalid_state(exchange):
    print('---- Testing cancelled task does not raise InvalidStateError')
    errors = []

    async def watch_ticker_task(symbol):
        try:
            while True:
                ticker = await exchange.watch_ticker(symbol)
                print(f"[TICKER] {symbol} received: {ticker.get('datetime', ticker) if isinstance(ticker, dict) else ticker}")
        except asyncio.CancelledError:
            print(f'[CANCELLED] {symbol} task cancelled')
        except Exception as e:
            print(f'[ERROR] {symbol}: {e}')
            errors.append(e)

    task_btc = asyncio.create_task(watch_ticker_task('BTC/USDT'))
    task_eth = asyncio.create_task(watch_ticker_task('ETH/USDT'))
    await asyncio.sleep(5)
    await _cancel_and_await(task_eth, 'ETH/USDT')
    await asyncio.sleep(5)
    for err in errors:
        assert not isinstance(err, asyncio.InvalidStateError), f'InvalidStateError occurred: {err}'
    print('No InvalidStateError occurred after cancelling ETH/USDT task.')
    task_btc.cancel()
    await exchange.close()

async def test_unwatch_tickers_after_cancellation(exchange):
    print('---- Testing un_watch_tickers() after task cancellation does not raise InvalidStateError')

    async def watch_tickers_task(symbols):
        try:
            while True:
                tickers = await exchange.watch_tickers(symbols)
                print(f"[TICKERS] {symbols} received: {list(tickers.keys()) if hasattr(tickers, 'keys') else tickers}")
        except asyncio.CancelledError:
            print(f'[CANCELLED] {symbols} tickers task cancelled')
        except Exception as e:
            assert False, f'[ERROR] {symbols} tickers: {e}'

    task_btc = asyncio.create_task(watch_tickers_task(['BTC/USDT']))
    task_eth = asyncio.create_task(watch_tickers_task(['ETH/USDT']))
    await asyncio.sleep(5)
    await _cancel_and_await(task_eth, 'ETH/USDT')
    await asyncio.sleep(5)
    try:
        await exchange.un_watch_tickers()
        print('un_watch_tickers() completed successfully')
    except asyncio.InvalidStateError as e:
        assert False, f'InvalidStateError occurred: {e}'
    except Exception as e:
        print(f'Unexpected exception during un_watch_tickers(): {e}')
    await asyncio.sleep(5)
    task_btc.cancel()
    await exchange.close()
    print('PASSED - un_watch_tickers() after cancellation test completed successfully')

async def test_no_memory_leak():
    print('---- Testing no memory leak in watch operations')
    exchange = ccxt.pro.binance()
    initial_tasks = len(asyncio.all_tasks())
    duration_seconds = 30
    symbols = ['BTC/USDT', 'ETH/USDT', 'LTC/USDT', 'XRP/USDT', 'ADA/USDT', 'DOGE/USDT', 'SOL/USDT', 'DOT/USDT', 'MATIC/USDT', 'AVAX/USDT']
    loop = asyncio.get_running_loop()
    start_time = loop.time()
    max_tasks_seen = initial_tasks
    iterations = 0

    async def watch_continuously(symbol):
        nonlocal iterations
        while loop.time() - start_time < duration_seconds:
            try:
                await exchange.watch_ticker(symbol)
                iterations += 1
            except Exception:
                pass

    async def monitor_tasks():
        nonlocal max_tasks_seen
        while loop.time() - start_time < duration_seconds:
            await asyncio.sleep(5)
            current = len(asyncio.all_tasks())
            max_tasks_seen = max(max_tasks_seen, current)
            print(f'  [{loop.time() - start_time:.1f}s] Tasks: {current} (growth: {current - initial_tasks}), Iterations: {iterations}')

    tasks = [asyncio.create_task(watch_continuously(s)) for s in symbols] + [asyncio.create_task(monitor_tasks())]
    await asyncio.sleep(duration_seconds)
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
    await asyncio.sleep(0.5)
    final_tasks = len(asyncio.all_tasks())
    max_growth = max_tasks_seen - initial_tasks
    print(f'Final asyncio tasks: {final_tasks}, growth: {final_tasks - initial_tasks}, max growth: {max_growth}, iterations: {iterations}')
    await exchange.close()
    max_acceptable_growth = 40
    assert max_growth <= max_acceptable_growth, f'Memory leak detected! Max task growth was {max_growth} (expected <= {max_acceptable_growth}).'
    print(f'PASSED - No memory leak detected (max growth: {max_growth} < {max_acceptable_growth})')

asyncio.run(test_ws_close())
