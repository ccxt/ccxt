# -*- coding: utf-8 -*-

import argparse
import importlib
import json
import os
import platform
import re
import sys
from traceback import format_exception, format_tb

DIR_NAME = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(os.path.dirname(DIR_NAME))
sys.path.append(root)

import ccxt.async_support as ccxt  # noqa: E402
import ccxt as ccxt_sync  # noqa: E402
import ccxt.pro as ccxtpro  # noqa: E402
ccxt_prediction_sync = None
import ccxt.prediction as ccxt_prediction  # noqa: E402
from ccxt.base.errors import (  # noqa: F401, E402
    AuthenticationError, ExchangeError, ExchangeNotAvailable,
    InvalidProxySettings, NotSupported, OnMaintenance, OperationFailed,
)

class Argv(object):
    id_tests = static_tests = ws_tests = request_tests = response_tests = False
    nonce = None

_BOOL_FLAGS = (
    ('--sandbox', 'enable sandbox mode'),
    ('--prediction', 'force the prediction-markets namespace for ids in both namespaces'),
    ('--fundedTests', 'run funded order-placement tests'),
    ('--privateOnly', 'run private tests only'),
    ('--private', 'run private tests'),
    ('--verbose', 'enable verbose output'),
    ('--ws', 'websockets version'),
    ('--info', 'enable info output'),
    ('--static', 'run static tests'),
    ('--useProxy', 'run static tests'),
    ('--idTests', 'run brokerId tests'),
    ('--responseTests', 'run response tests'),
    ('--wsTests', 'run static ws tests'),
    ('--response', 'run response tests'),
    ('--requestTests', 'run request tests'),
    ('--request', 'run request tests'),
    ('--sync', 'is sync'),
    ('--baseTests', 'is base tests'),
    ('--exchangeTests', 'is exchange tests'),
)

argv = Argv()
parser = argparse.ArgumentParser()
for _flag, _help in _BOOL_FLAGS:
    parser.add_argument(_flag, action='store_true', help=_help)
parser.add_argument('exchange', type=str, help='exchange id in lowercase', nargs='?')
parser.add_argument('symbol', type=str, help='symbol in uppercase', nargs='?')
parser.parse_args(namespace=argv)

path = os.path.dirname(ccxt.__file__)
if 'site-packages' in path:
    raise Exception("You are running tests_async.py/test.py against a globally-installed version of the library! It was previously installed into your site-packages folder by pip or pip3. To ensure testing against the local folder uninstall it first with pip uninstall ccxt or pip3 uninstall ccxt")

Error = Exception

def handle_all_unhandled_exceptions(type, value, traceback):
    dump('[TEST_FAILURE]', type, value, '\n<UNHANDLED EXCEPTION>\n' + '\n'.join(format_tb(traceback)))
    exit(1)

sys.excepthook = handle_all_unhandled_exceptions

EXT = 'py'
LANG = 'PY'
IS_SYNCHRONOUS = argv.sync
PROXY_TEST_FILE_NAME = 'proxies'
ROOT_DIR = DIR_NAME + '/../../../'
ENV_VARS = os.environ
NEW_LINE = '\n'
LOG_CHARS_LENGTH = 10000

def get_cli_arg_value(arg):
    return getattr(argv, arg, False) or getattr(argv, '--' + arg, False) or getattr(argv, arg.replace('--', ''), False)

isWsTests = get_cli_arg_value('--ws')

def dump(*args):
    print(' '.join(str(arg) for arg in args))

def _identity(value):
    return value

convert_ascii = get_test_name = get_root_exception = _identity
json_parse = json.loads
json_stringify = json.dumps
io_file_exists = os.path.isfile
io_dir_read = os.listdir

def convert_to_snake_case(content):
    return re.sub(r'(?<!^)(?=[A-Z])', '_', content).lower().replace('o_h_l_c_v', 'ohlcv')

def io_file_read(path, decode=True):
    with open(path, 'r', encoding='utf-8') as fs:
        content = fs.read()
    return json.loads(content) if decode else content

def call_method_sync(test_files, methodName, exchange, skippedProperties, args):
    return getattr(test_files[methodName], 'test_' + convert_to_snake_case(methodName))(exchange, skippedProperties, *args)

async def call_method(test_files, methodName, exchange, skippedProperties, args):
    return await call_method_sync(test_files, methodName, exchange, skippedProperties, args)

def call_exchange_method_dynamically_sync(exchange, methodName, args):
    return getattr(exchange, methodName)(*args)

async def call_exchange_method_dynamically(exchange, methodName, args):
    return await getattr(exchange, methodName)(*args)

call_overriden_method = call_exchange_method_dynamically

def exception_message(exc):
    message = '[' + type(exc).__name__ + '] ' + ''.join(format_exception(type(exc), exc, exc.__traceback__, limit=6))
    return message[:LOG_CHARS_LENGTH]

def exit_script(code=0):
    exit(code)

def get_exchange_prop(exchange, prop, defaultValue=None):
    res = getattr(exchange, prop, None)
    return res if res is not None and res != '' else defaultValue

def set_exchange_prop(exchange, prop, value):
    setattr(exchange, prop, value)
    setattr(exchange, convert_to_snake_case(prop), value)

def init_exchange(exchangeId, args, is_ws=False):
    if IS_SYNCHRONOUS:
        mod = ccxt_prediction_sync if (not hasattr(ccxt_sync, exchangeId) and hasattr(ccxt_prediction_sync, exchangeId)) else ccxt_sync
        return getattr(mod, exchangeId)(args)
    if hasattr(ccxt_prediction, exchangeId) and (get_cli_arg_value('--prediction') or not hasattr(ccxt, exchangeId)):
        return getattr(ccxt_prediction, exchangeId)(args)
    return getattr(ccxtpro if is_ws else ccxt, exchangeId)(args)

def get_test_files_sync(properties, ws=False):
    tests = {}
    prefix = 'sync' if IS_SYNCHRONOUS else 'async'
    dir_to_test = DIR_NAME + ('/../pro/test/Exchange/' if ws else f'/exchange/{prefix}/')
    mod_prefix = 'ccxt.pro.test.Exchange.test_' if ws else f'ccxt.test.exchange.{prefix}.test_'
    for methodName in properties + [PROXY_TEST_FILE_NAME, 'features']:
        snake = convert_to_snake_case(methodName)
        if io_file_exists(f'{dir_to_test}test_{snake}.py'):
            tests[methodName] = importlib.import_module(mod_prefix + snake)
    return tests

async def get_test_files(properties, ws=False):
    return get_test_files_sync(properties, ws)

async def close(exchange):
    if not IS_SYNCHRONOUS and hasattr(exchange, 'close'):
        await exchange.close()

def is_null_value(value):
    return value is None

def _bind_fetch(exchange, fn):
    if IS_SYNCHRONOUS:
        def fetch(url, method='GET', headers=None, body=None):
            return fn(url)
    else:
        async def fetch(url, method='GET', headers=None, body=None):
            return fn(url)
    exchange.fetch = fetch
    return exchange

def set_fetch_response(exchange: ccxt.Exchange, data):
    return _bind_fetch(exchange, lambda _url: data)

def set_fetch_response_by_url(exchange: ccxt.Exchange, responses_by_url):
    return _bind_fetch(exchange, lambda url: next((body for frag, body in responses_by_url.items() if frag in url), next(iter(responses_by_url.values()))))

class FakeWsConnection:
    closed = False

    def __init__(self):
        self.sent_messages = []

    async def send_str(self, message):
        try:
            self.sent_messages.append(json.loads(message))
        except ValueError:
            self.sent_messages.append(message)
        return None

    async def close(self, code=1000):
        return None

def setup_ws_mock_transport(exchange, url):
    client = exchange.client(url)
    client.connecting = True
    client.connection = FakeWsConnection()
    client.isConnected = True
    if not client.connected.done():
        client.connected.resolve(url)
    return exchange

def inject_ws_message(exchange, url, message):
    exchange.route_message(exchange.client(url), message)

def get_ws_sent_messages(exchange, url):
    return exchange.client(url).connection.sent_messages

def ws_client_has_pending_futures(exchange, url):
    return any(not f.done() for f in exchange.client(url).futures.values())

def mark_ws_test_completed(exchange, url):
    exchange.client(url).ws_test_completed = True

def is_ws_test_completed(exchange, url):
    return getattr(exchange.client(url), 'ws_test_completed', False) is True

def reject_pending_ws_futures(exchange, url):
    client = exchange.client(url)
    for message_hash in list(client.futures.keys()):
        if not client.futures[message_hash].done():
            client.reject(ExchangeError('static ws test: the injected messages did not resolve the watch future'), message_hash)

def get_lang():
    return LANG

def get_ext():
    return EXT

def get_root_dir():
    return ROOT_DIR

def get_env_vars():
    return ENV_VARS

def is_sync():
    return IS_SYNCHRONOUS

def is_windows() -> bool:
    return sys.platform.startswith('win')

def is_linux() -> bool:
    return sys.platform.startswith('linux')

def is_amd64() -> bool:
    return platform.machine() in ('x86_64', 'AMD64', 'amd64')

argvExchange = argv.exchange
argvSymbol = argv.symbol if argv.symbol and '/' in argv.symbol else None
argvMethod = argv.symbol if argv.symbol and '()' in argv.symbol else None
