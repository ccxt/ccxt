# -*- coding: utf-8 -*-

# Tier-1 watchdog armed before heavy imports to catch import-phase CI timeouts.
import sys
import time

_process_started = time.time()

def _warn(line):
    print(line, flush=True)
    print(line, file=sys.stderr, flush=True)

_import_watchdog = None
if '--ws' in sys.argv:
    import os
    import threading

    def _import_phase_alarm():
        _warn(
            f'[TEST_WARNING] TIMEOUT_CAUSE verdict=IMPORT_PHASE elapsed={int(time.time() - _process_started)}s'
            f' pid={os.getpid()} the child never reached the tests before the orchestrator budget,'
            ' imports still running, ci runner likely saturated'
        )
    _import_watchdog = threading.Timer(105.0, _import_phase_alarm)
    _import_watchdog.daemon = True
    _import_watchdog.start()

from tests_helpers import get_cli_arg_value, IS_SYNCHRONOUS, argvExchange, argvSymbol, argvMethod

try:
    import asyncio
except ImportError:
    asyncio = None

from base.tests_init import base_tests_init  # noqa: F401
from ccxt.pro.test.base.tests_init import test_base_init_ws  # noqa: F401

if sys.platform == 'win32':
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

isWs = get_cli_arg_value('--ws')
isBaseTests = get_cli_arg_value('--baseTests')
runAll = get_cli_arg_value('--all')

if IS_SYNCHRONOUS:
    from tests_sync import testMainClass as testMainClassSync
    testMainClassSync().init(argvExchange, argvSymbol, argvMethod)
else:
    from tests_async import testMainClass as testMainClassAsync

    WS_ORCHESTRATOR_BUDGET_SECONDS = 120
    WATCHDOG_MARGIN_SECONDS = 15

    def classify_client(client, now):
        if not client.isConnected:
            return 'CONNECT_FAILED' if getattr(client, 'error', None) else 'NEVER_CONNECTED'
        last_activity = getattr(client, 'last_message_at', None) or getattr(client, 'connectionEstablished', None)
        if last_activity is not None and now - last_activity > 30000:
            return 'CONNECTED_NO_FRAMES'
        return 'FRAMES_NO_RESOLVE' if getattr(client, 'futures', None) else 'SLOW_TEST'

    async def timeout_cause_watchdog():
        for fraction in (0.6, 0.75):
            remaining = WS_ORCHESTRATOR_BUDGET_SECONDS * fraction - (time.time() - _process_started)
            if remaining > 0:
                await asyncio.sleep(remaining)
            fired_at = f' fired_at={int(time.time() - _process_started)}s'
            try:
                import gc
                from ccxt.async_support.base.ws.client import Client as WsClient
                now = int(time.time() * 1000)
                clients = [obj for obj in gc.get_objects() if isinstance(obj, WsClient)]
                if not clients:
                    _warn('[TEST_WARNING] TIMEOUT_CAUSE no live ws clients' + fired_at)
                for client in clients:
                    established = getattr(client, 'connectionEstablished', None)
                    last_message = getattr(client, 'last_message_at', None)
                    futures = getattr(client, 'futures', {}) or {}
                    error = getattr(client, 'error', None)
                    est_age = round((now - established) / 1000) if established else 'never'
                    msg_age = round((now - last_message) / 1000) if last_message else 'none'
                    err_part = f' err={repr(error)[:120]}' if error else ''
                    _warn(
                        f'[TEST_WARNING] TIMEOUT_CAUSE verdict={classify_client(client, now)}'
                        f" url={getattr(client, 'url', '?')} connected={client.isConnected}"
                        f" connecting={getattr(client, 'connecting', False)}"
                        f' established_age_s={est_age} last_msg_age_s={msg_age}'
                        f' pending={len(futures)} hashes={list(futures.keys())[:3]}{err_part}{fired_at}'
                    )
            except BaseException as watchdog_error:
                _warn(f'[TEST_WARNING] TIMEOUT_CAUSE watchdog_error={repr(watchdog_error)[:200]}{fired_at}')

    async def main():
        if _import_watchdog is not None:
            _import_watchdog.cancel()
        watchdog = asyncio.ensure_future(timeout_cause_watchdog()) if isWs else None
        try:
            await main_inner()
        finally:
            if watchdog is not None:
                watchdog.cancel()

    async def main_inner():
        if isBaseTests:
            if isWs:
                await test_base_init_ws()
                print('base WS tests passed!')
            else:
                await base_tests_init()
                print('base REST tests passed!')
            if not runAll:
                exit(0)
        await testMainClassAsync().init(argvExchange, argvSymbol, argvMethod)

    asyncio.run(main())
