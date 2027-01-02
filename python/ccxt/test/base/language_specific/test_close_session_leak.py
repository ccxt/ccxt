import asyncio
import os
import sys
from aiohttp import web

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

import ccxt.async_support as ccxt  # noqa: F402

# Regression test for https://github.com/ccxt/ccxt/issues/27418: orphaned tasks must not recreate aiohttp session after close().
RATE_LIMIT_MS = 250
ORPHAN_GRACE_S = 0.75

class SessionLeakExchange(ccxt.Exchange):
    def describe(self):
        return self.deep_extend(super().describe(), {'id': 'sessionleaktest', 'name': 'Session Leak Test', 'rateLimit': RATE_LIMIT_MS, 'rateLimiterAlgorithm': 'leakyBucket'})

    def sign(self, path, api='public', method='GET', params={}, headers=None, body=None):
        return {'url': self.urls['api'][api] + '/' + path, 'method': method, 'body': body, 'headers': headers}

async def _ok_handler(request):
    return web.json_response({'ok': True})

async def _slow_handler(request):
    await asyncio.sleep(5)
    return web.json_response({'ok': True})

async def _failing_sibling(delay):
    await asyncio.sleep(delay)
    raise ValueError('sibling request failed')

async def _run_leak_case(enable_rate_limit, run_scenario):
    app = web.Application()
    app.router.add_get('/ok', _ok_handler)
    app.router.add_get('/slow', _slow_handler)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, '127.0.0.1', 0).start()
    exchange = SessionLeakExchange({'enableRateLimit': enable_rate_limit, 'timeout': 30000, 'urls': {'api': {'public': f'http://127.0.0.1:{runner.addresses[0][1]}'}}})
    tasks = []
    try:
        await run_scenario(exchange, tasks)
        await exchange.close()
        await asyncio.sleep(ORPHAN_GRACE_S)
        assert exchange.session is None, 'an orphaned request recreated the aiohttp session after close()'
        assert exchange.tcp_connector is None, 'an orphaned request recreated the aiohttp tcp_connector after close()'
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await exchange.close()
        await runner.cleanup()

async def test_close_session_leak_queued_orphans():
    async def scenario(exchange, tasks):
        tasks.extend(asyncio.ensure_future(exchange.request('ok', 'public', 'GET')) for _ in range(6))
        tasks.append(asyncio.ensure_future(_failing_sibling(0.02)))
        try:
            await asyncio.gather(*tasks)
        except ValueError:
            pass
    await _run_leak_case(True, scenario)

async def test_close_session_leak_unstarted_orphan():
    async def scenario(exchange, tasks):
        tasks.append(asyncio.ensure_future(exchange.request('slow', 'public', 'GET')))
    await _run_leak_case(False, scenario)

async def test_close_session_leak():
    await test_close_session_leak_queued_orphans()
    await test_close_session_leak_unstarted_orphan()
    print('close() session leak tests passed')
