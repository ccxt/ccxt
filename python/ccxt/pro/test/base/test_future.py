import asyncio
import gc
import os
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

from ccxt import ExchangeClosedByUser
from ccxt.async_support.base.ws.future import Future

async def _after(delay, fn, *args):
    await asyncio.sleep(delay)
    fn(*args)

async def _assert_raises(exc_cls, awaitable, expected_str=None):
    try:
        await awaitable
        assert False, f'Expected {exc_cls.__name__} but none was raised'
    except exc_cls as e:
        if expected_str is not None:
            assert str(e) == expected_str, f"Expected '{expected_str}', got '{e}'"

async def test_resolve_before():
    print('test_resolve')
    future = Future()
    future.resolve('test')
    assert future.done() and future.result() == 'test'

async def test_reject():
    print('test_reject')
    future = Future()
    future.reject(Exception('test error'))
    assert future.done()
    try:
        future.result()
        assert False, 'Expected an exception but none was raised'
    except Exception as e:
        assert str(e) == 'test error', f"Expected 'test error', got '{e}'"

async def test_race_success_before():
    print('test_race_success')
    f1, f2 = Future(), Future()
    race = Future.race([f1, f2])
    f1.resolve('first')
    result = await race
    f2.cancel()
    assert result == 'first'

async def test_race_return_first_exception():
    print('test_race_return_first_exception')
    f1 = Future()
    race = Future.race([f1])
    f1.reject(Exception('Error in future1'))
    await _assert_raises(Exception, race, 'Error in future1')

async def test_await_canceled_future():
    print('test_await_canceled_future')
    future = Future()
    future.cancel()
    await _assert_raises(asyncio.CancelledError, future)

async def test_cancel():
    print('test_cancel')
    future = Future()
    asyncio.create_task(_after(0.1, future.cancel))
    await _assert_raises(asyncio.CancelledError, future)

async def test_race_cancel():
    print('test_race_cancel')
    f1, f2 = Future(), Future()
    race = Future.race([f1, f2])
    race.cancel()
    f1.resolve('success')
    await _assert_raises(asyncio.CancelledError, race)

async def test_race_mixed_outcomes():
    print('test_race_mixed_outcome')
    f1, f2 = Future(), Future()
    race = Future.race([f1, f2])
    f1.resolve('first')
    task = asyncio.create_task(_after(0.1, f2.reject, Exception('Error in future2')))
    assert await race == 'first'
    task.cancel()
    f2.cancel()

async def test_race_with_wait_for_timeout():
    print('test_race_with_wait_for_timeout')
    f1 = Future()
    task = asyncio.create_task(_after(2, f1.resolve, 'completed first'))
    await _assert_raises(asyncio.TimeoutError, asyncio.wait_for(Future.race([f1]), timeout=1))
    await task

async def test_race_with_wait_for_completion():
    print('test_race_with_wait_for_completion')
    f1, f2 = Future(), Future()
    task = asyncio.create_task(_after(0.1, f1.resolve, 'completed first'))
    assert await asyncio.wait_for(Future.race([f1, f2]), timeout=1) == 'completed first'
    await task

async def test_race_with_precompleted_future():
    print('test_race_with_precompleted_future')
    f1, f2 = Future(), Future()
    f1.resolve('immediate success')
    assert await Future.race([f1, f2]) == 'immediate success'

async def test_closed_by_user():
    print('test_closed_by_user')
    f1, f2 = Future(), Future()
    race = Future.race([f1, f2])
    t1 = asyncio.create_task(_after(0.1, f1.reject, ExchangeClosedByUser()))
    t2 = asyncio.create_task(_after(0.1, f2.reject, ExchangeClosedByUser()))
    await _assert_raises(ExchangeClosedByUser, race)
    assert t1.done() and t2.done()

async def test_race_broadcast_reject_no_unretrieved():
    print('test_race_broadcast_reject_no_unretrieved')
    loop = asyncio.get_event_loop()
    complaints, prev = [], loop.get_exception_handler()
    loop.set_exception_handler(lambda l, ctx: complaints.append(ctx.get('message', '')))
    try:
        futures = [Future() for _ in range(5)]
        raced = Future.race(futures)
        err = ExchangeClosedByUser('broadcast reject')
        for f in futures:
            f.reject(err)
        await _assert_raises(ExchangeClosedByUser, asyncio.wait_for(raced, 1))
        del raced, futures
        for _ in range(3):
            gc.collect()
            await asyncio.sleep(0.05)
        unretrieved = [m for m in complaints if 'never retrieved' in m]
        assert len(unretrieved) == 0, f'broadcast reject leaked {len(unretrieved)} unretrieved exceptions'
    finally:
        loop.set_exception_handler(prev)

async def test_race_pending_loser_callbacks_bounded():
    print('test_race_pending_loser_callbacks_bounded')
    stuck = Future()
    for i in range(50):
        winner = Future()
        raced = Future.race([winner, stuck])
        winner.resolve(i)
        assert await raced == i
    assert len(stuck._callbacks) == 1, f'pending loser kept {len(stuck._callbacks)} callbacks'
    stuck.reject(ExchangeClosedByUser('closed'))
    await asyncio.sleep(0)

async def test_ws_future():
    for fn in (
        test_resolve_before, test_reject, test_race_success_before, test_race_return_first_exception,
        test_cancel, test_await_canceled_future, test_race_cancel, test_race_mixed_outcomes,
        test_race_with_wait_for_timeout, test_race_with_wait_for_completion, test_race_with_precompleted_future,
        test_closed_by_user, test_race_broadcast_reject_no_unretrieved, test_race_pending_loser_callbacks_bounded,
    ):
        await fn()
