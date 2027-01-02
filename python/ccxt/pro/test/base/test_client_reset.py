import asyncio
import os
import sys
from unittest.mock import AsyncMock, Mock

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

from ccxt import ExchangeClosedByUser, ExchangeError, InvalidNonce, NetworkError  # noqa: F402
from ccxt.async_support.base.ws.client import Client  # noqa: F402

# Hand-written python-only regression tests for Client.reset() and close/teardown idempotency.
def noop(*args):
    return None

def make_client(on_close=noop, config=None):
    return Client('ws://example.invalid', noop, noop, on_close, noop, config or {})

async def _assert_rejected(future, exc_cls, expected=None, contains=None, exact=None):
    try:
        await asyncio.wait_for(future, 1)
        assert False, 'reset should have rejected the pending future'
    except exc_cls as e:
        if exact is not None:
            assert e is exact, 'reset must reject with the exact exception instance it was given'
        if expected is not None:
            assert str(e) == expected, f"expected '{expected}', got '{e}'"
        if contains is not None:
            assert contains in str(e), f"expected '{contains}' in '{e}'"

def _make_hanging_dial():
    started = asyncio.Event()
    transport = Mock(closed=False, close=AsyncMock())

    async def dial(session):
        started.set()
        try:
            await asyncio.Future()
        except asyncio.CancelledError:
            return transport

    return started, transport, dial

async def test_reset_rejects_all_pending_futures():
    client = make_client()
    f1, f2 = client.future('orderbook:BTC/USDT'), client.future('trades:BTC/USDT')
    client.reset(InvalidNonce('sequence gap'))
    for f in (f1, f2):
        await _assert_rejected(f, InvalidNonce, expected='sequence gap')
    assert len(client.futures) == 0, 'reset must clear the futures registry'

async def test_reset_cancels_keepalive():
    client = make_client()
    client.ping_looper = asyncio.ensure_future(asyncio.sleep(3600))
    client.reset(ExchangeError('teardown'))
    await asyncio.sleep(0)
    assert client.ping_looper.cancelled(), 'reset must cancel the keepalive task'

async def test_reset_without_ping_looper():
    client = make_client()
    assert client.ping_looper is None
    client.reset(ExchangeError('early teardown'))

async def test_reset_is_idempotent():
    client = make_client()
    client.ping_looper = asyncio.ensure_future(asyncio.sleep(3600))
    future = client.future('ticker:BTC/USDT')
    client.reset(ExchangeError('first teardown'))
    client.reset(ExchangeError('second teardown'))
    await _assert_rejected(future, ExchangeError, expected='first teardown')

async def test_reset_does_not_poison_new_futures():
    client = make_client()
    stale = client.future('orderbook:BTC/USDT')
    client.reset(ExchangeError('teardown'))
    await _assert_rejected(stale, ExchangeError)
    fresh = client.future('orderbook:BTC/USDT')
    assert 'orderbook:BTC/USDT' not in client.rejections, 'reset must not leave a stale rejection behind'
    _, pending = await asyncio.wait([fresh], timeout=0.05)
    assert fresh in pending, 'a post-reset future must not be pre-rejected'
    fresh.cancel()

async def test_reset_payloads():
    # Non-exception dict/string/unserializable payloads wrap into NetworkError; real exceptions stay intact.
    client = make_client()
    f1, f2 = client.future('orderbook:BTC/USDT'), client.future('trades:BTC/USDT')
    client.reset({'id': 1, 'status': 503, 'error': {'code': '-1001', 'msg': 'Internal error'}})
    assert len(client.futures) == 0
    for f in (f1, f2):
        await _assert_rejected(f, NetworkError, contains='Internal error')
    for payload, exc_cls, kwargs in (
        ('connection reset by peer', NetworkError, {'expected': 'connection reset by peer'}),
        ({'codes': {500, 503}}, NetworkError, {}),
    ):
        c = make_client()
        fut = c.future('orderbook:BTC/USDT')
        c.reset(payload)
        assert len(c.futures) == 0
        await _assert_rejected(fut, exc_cls, **kwargs)
    c = make_client()
    fut = c.future('orderbook:BTC/USDT')
    err = InvalidNonce('sequence gap')
    c.reset(err)
    await _assert_rejected(fut, InvalidNonce, exact=err)

async def test_close_during_handshake():
    started, transport, dial = _make_hanging_dial()
    client = make_client()
    client.create_connection = dial
    client.on_connected_callback = Mock()
    client.connect(None)
    await asyncio.wait_for(started.wait(), 1)
    await asyncio.wait_for(client.close(), 1)
    transport.close.assert_awaited_once()
    client.on_connected_callback.assert_not_called()
    assert not client.isConnected and client.open_task is None
    assert isinstance(client.error, ExchangeClosedByUser) and isinstance(client.connected.exception(), ExchangeClosedByUser)

async def test_teardown_idempotency_and_preset_error():
    loop_cfg = {'asyncio_loop': asyncio.get_running_loop()}
    on_close_cb = Mock()
    client = make_client(on_close=on_close_cb, config=loop_cfg)
    client.on_close(1001)
    client.on_close(1006)
    on_close_cb.assert_called_once_with(client, 1001)
    errored_cb = Mock()
    errored = make_client(on_close=errored_cb, config=loop_cfg)
    errored.on_error(NetworkError('boom'))
    errored.on_close(1006)
    errored_cb.assert_not_called()
    await asyncio.sleep(0)
    started, transport, dial = _make_hanging_dial()
    preset = make_client()
    preset.create_connection = dial
    preset.connect(None)
    await asyncio.wait_for(started.wait(), 1)
    original = ExchangeError('snapshot failed')
    preset.error = original
    await asyncio.wait_for(asyncio.gather(preset.close(), preset.close()), 1)
    transport.close.assert_awaited_once()
    assert preset.error is original and preset.open_task is None

async def test_ws_client_reset():
    for fn in (
        test_reset_rejects_all_pending_futures, test_reset_cancels_keepalive,
        test_reset_without_ping_looper, test_reset_is_idempotent,
        test_reset_does_not_poison_new_futures, test_reset_payloads,
        test_close_during_handshake, test_teardown_idempotency_and_preset_error,
    ):
        await fn()

if __name__ == '__main__':
    asyncio.run(test_ws_client_reset())
    print('test_client_reset passed')
