import copy
import os
import pickle
import socket
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import requests
from requests.adapters import HTTPAdapter
from urllib3.connection import HTTPConnection

root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
sys.path.append(root)

import ccxt  # noqa: E402
from ccxt.base.exchange import NoDelayProxyAdapter  # noqa: E402

# ----------------------------------------------------------------------------
# hand-written python-only test (not transpiled) - the session that ccxt creates
# must set TCP_NODELAY on connections to an http(s) proxy. It reads the option from
# the socket and measures no time. Everything else about the adapter must stay as
# requests made it, and a session supplied by the user must not be changed.
# ----------------------------------------------------------------------------


class ProxyHandler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'  # keeps the connection open

    def do_POST(self):
        body = self.rfile.read(int(self.headers['Content-Length']))
        self.server.seen.append((self.client_address, self.path, body))
        self.send_response(200)
        self.send_header('Content-Length', '2')
        self.end_headers()
        self.wfile.write(b'{}')

    def log_message(self, *args):
        pass


def check_proxy_socket(proxy_url, seen, config, env={}):
    saved = {key: os.environ.get(key) for key in env}
    os.environ.update(env)
    exchange = ccxt.Exchange(config)
    try:
        del seen[:]
        url = 'http://exchange.invalid/order'  # only the proxy can answer this
        for i in range(2):
            assert exchange.fetch(url, 'POST', {'Content-Type': 'application/json'}, '{"a":1}') == {}
        # the same connection is reused, and the proxy gets the same request as before
        assert len(seen) == 2 and seen[0] == seen[1]
        assert seen[0][1:] == (url, b'{"a":1}')
        manager = exchange.session.get_adapter(url).proxy_manager[proxy_url]
        pools = [manager.pools[key] for key in manager.pools.keys()]
        assert len(pools) == 1
        pool = pools[0]
        connection = pool.pool.get_nowait()
        pool.pool.put_nowait(connection)
        assert connection.sock.getsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY) != 0
        # https through the proxy (CONNECT) uses another pool
        tunnel = exchange.session.get_adapter('https://exchange.invalid').proxy_manager_for(proxy_url)
        options = tunnel.connection_from_url('https://exchange.invalid').conn_kw['socket_options']
        assert list(options) == [(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)]
    finally:
        exchange.session.close()
        for key, value in saved.items():
            if value is None:
                del os.environ[key]
            else:
                os.environ[key] = value


def check_adapter_defaults():
    session = ccxt.Exchange().session
    stock = requests.Session()
    assert list(session.adapters) == list(stock.adapters)
    for prefix, adapter in session.adapters.items():
        assert type(adapter) is NoDelayProxyAdapter
        for copied in [adapter, copy.deepcopy(session).adapters[prefix], pickle.loads(pickle.dumps(session)).adapters[prefix]]:
            assert type(copied) is NoDelayProxyAdapter
            for key in HTTPAdapter.__attrs__:
                # Retry has no __eq__
                assert repr(getattr(copied, key)) == repr(getattr(stock.adapters[prefix], key)), key


def check_socks_arguments():
    # urllib3 already sets TCP_NODELAY for SOCKS, so its manager must get no new arguments
    calls = []
    original = HTTPAdapter.proxy_manager_for
    HTTPAdapter.proxy_manager_for = lambda self, proxy, **kwargs: calls.append(kwargs)
    try:
        for scheme in ['socks4', 'socks4a', 'socks5', 'socks5h', 'SOCKS5']:
            NoDelayProxyAdapter().proxy_manager_for(scheme + '://127.0.0.1:1080')
    finally:
        HTTPAdapter.proxy_manager_for = original
    assert calls == [{}] * 5


def check_user_session():
    session = requests.Session()
    adapters = dict(session.adapters)
    exchange = ccxt.Exchange({'session': session})
    assert exchange.session is session
    assert dict(session.adapters) == adapters
    # an adapter mounted later on the session of ccxt replaces the one of ccxt
    exchange = ccxt.Exchange()
    adapter = HTTPAdapter(max_retries=3)
    exchange.session.mount('https://', adapter)
    assert exchange.session.get_adapter('https://exchange.invalid') is adapter


def create_with_session_class(session_class):
    module = sys.modules['ccxt.base.exchange']
    original = module.Session
    module.Session = session_class
    try:
        return ccxt.Exchange()
    finally:
        module.Session = original


def check_patched_session():
    class CustomAdapter(HTTPAdapter):
        pass

    tuned = HTTPAdapter(max_retries=3, pool_connections=7, pool_maxsize=50, pool_block=True)
    tuned.custom = 'value'
    custom = CustomAdapter()

    class PatchedSession(requests.Session):
        def __init__(self):
            super().__init__()
            self.mount('https://', tuned)
            self.mount('https://custom.invalid', custom)

    session = create_with_session_class(PatchedSession).session
    assert list(session.adapters) == list(PatchedSession().adapters)
    # an adapter class of the user is kept
    assert session.get_adapter('https://custom.invalid') is custom
    # a stock adapter keeps its settings and its connection pools, and is not changed itself
    adapter = session.get_adapter('https://exchange.invalid')
    assert type(adapter) is NoDelayProxyAdapter and type(tuned) is HTTPAdapter
    assert adapter.__dict__ == tuned.__dict__
    assert adapter.max_retries.total == 3 and adapter.poolmanager is tuned.poolmanager
    pool = adapter.proxy_manager_for('http://127.0.0.1:1').connection_from_url('https://exchange.invalid')
    assert pool.pool.maxsize == 50 and pool.block is True

    # a replacement client without adapters still works
    class NoAdapters:
        def __init__(self):
            self.headers = {}

        def close(self):
            pass

    assert type(create_with_session_class(NoAdapters).session) is NoAdapters


def check_default_socket_options():
    # urllib3 does not apply this list to proxies, so options that a user adds to it must not get there
    original = HTTPConnection.default_socket_options
    HTTPConnection.default_socket_options = original + [(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)]
    try:
        manager = ccxt.Exchange().session.get_adapter('https://exchange.invalid').proxy_manager_for('http://127.0.0.1:1')
        for url in ['http://exchange.invalid', 'https://exchange.invalid']:
            options = manager.connection_from_url(url).conn_kw['socket_options']
            assert list(options) == [(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)]
    finally:
        HTTPConnection.default_socket_options = original


def test_proxy_nodelay():
    server = ThreadingHTTPServer(('127.0.0.1', 0), ProxyHandler)
    server.seen = []
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        proxy_url = 'http://127.0.0.1:' + str(server.server_address[1])
        check_proxy_socket(proxy_url, server.seen, {'httpProxy': proxy_url})
        check_proxy_socket(proxy_url, server.seen, {'proxies': {'http': proxy_url}})
        env = {'http_proxy': proxy_url, 'no_proxy': ''}
        check_proxy_socket(proxy_url, server.seen, {'requests_trust_env': True}, env)
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
    check_adapter_defaults()
    check_socks_arguments()
    check_user_session()
    check_patched_session()
    check_default_socket_options()
    print('proxy TCP_NODELAY tests passed')


if __name__ == '__main__':
    test_proxy_nodelay()
