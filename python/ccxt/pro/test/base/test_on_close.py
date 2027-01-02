import asyncio
import os
import sys
from aiohttp import ClientSession, web

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

import ccxt.pro as ccxtpro
from ccxt.async_support.base.ws.client import Client

# Regression tests for Issue #31073: single Client.on_close on server CLOSE and replacement client retention.
def noop(*args):
    return None

async def test_server_close_frame_runs_on_close_once():
    closed_codes = []

    async def handler(request):
        ws = web.WebSocketResponse()
        await ws.prepare(request)
        await ws.close(code=1001)
        return ws

    app = web.Application()
    app.router.add_get('/', handler)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, '127.0.0.1', 0).start()
    session = ClientSession()
    client = Client(f'ws://127.0.0.1:{runner.addresses[0][1]}', noop, noop, lambda _c, code: closed_codes.append(code), noop, {'asyncio_loop': asyncio.get_running_loop(), 'keepAlive': 0})
    try:
        await client.connect(session)
        for _ in range(100):
            if closed_codes:
                break
            await asyncio.sleep(0.05)
        await asyncio.sleep(0.2)
    finally:
        await client.close()
        await session.close()
        await runner.cleanup()
    assert closed_codes == [1001], f'a server CLOSE frame must run on_close once, got {closed_codes}'

async def test_exchange_on_close_preserves_replacement_client():
    exchange = ccxtpro.Exchange({'enableRateLimit': False})
    url = 'ws://mock-exchange-endpoint:9999'
    first_client = exchange.client(url)
    assert exchange.clients[url] is first_client, 'first client must be registered'
    replacement_client = Client(url, noop, noop, noop, noop, {})
    exchange.clients[url] = replacement_client
    exchange.on_close(first_client, error=None)
    assert exchange.clients.get(url) is replacement_client and exchange.client(url) is replacement_client
    await exchange.close()

async def test_ws_on_close():
    await test_server_close_frame_runs_on_close_once()
    await test_exchange_on_close_preserves_replacement_client()

if __name__ == '__main__':
    asyncio.run(test_ws_on_close())
    print('test_on_close passed')
