import asyncio
import os
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

import ccxt.pro  # noqa: F402

# Regression tests: exchange.client() must deep-copy nested ws options dicts.
async def _run_with_gemini(fn):
    exchange = ccxt.pro.gemini()
    try:
        exchange.options['ws'] = {'options': {'headers': {'a': 1}}}
        fn(exchange)
    finally:
        await exchange.close()

def _check_reassigned(exchange):
    client = exchange.client('ws://example.invalid/reassign')
    exchange.options['ws']['options']['headers'] = {}
    assert client.options['headers'] == {'a': 1}, f"headers changed: {client.options['headers']}"

def _check_mutated(exchange):
    client = exchange.client('ws://example.invalid/mutate')
    exchange.options['ws']['options']['headers']['a'] = 2
    assert client.options['headers'] == {'a': 1}, f"headers changed: {client.options['headers']}"

def _check_not_shared(exchange):
    first = exchange.client('ws://example.invalid/first')
    exchange.options['ws']['options']['headers'] = {'b': 2}
    second = exchange.client('ws://example.invalid/second')
    assert first.options['headers'] == {'a': 1} and second.options['headers'] == {'b': 2}
    assert first.options is not second.options, 'clients must not share the options dict'

async def test_ws_client_options_copy():
    for fn in (_check_reassigned, _check_mutated, _check_not_shared):
        await _run_with_gemini(fn)

if __name__ == '__main__':
    asyncio.run(test_ws_client_options_copy())
    print('test_client_options_copy passed')
