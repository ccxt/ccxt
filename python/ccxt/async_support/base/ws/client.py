# -*- coding: utf-8 -*-

import json

# use orjson if importable, otherwise default to the stdlib json
try:
    import orjson as json_parser

    def json_dumps(message):
        return json_parser.dumps(message).decode('utf-8')
except ImportError:
    json_parser = json

    def json_dumps(message):
        return json.dumps(message, separators=(',', ':'))

from asyncio import sleep, ensure_future, wait_for, gather, shield, current_task, TimeoutError, BaseEventLoop, Future as asyncioFuture
from ccxt import Exchange, ExchangeClosedByUser, NetworkError, RequestTimeout
from ccxt.async_support.base.ws.future import Future, SharedFuture
from ccxt.async_support.base.ws.functions import gunzip, inflate, is_json_encoded_object
from typing import Dict

from aiohttp import WSMsgType
try:
    # aiohttp >= 3.14.4 charges a fixed overhead per queued message
    from aiohttp._websocket.reader_py import MSG_SIZE_OVERHEAD
except ImportError:
    MSG_SIZE_OVERHEAD = 0


class Client(object):

    url = None
    ws = None
    futures: Dict[str, Future] = {}
    options = {}  # ws-specific options
    subscriptions = {}
    rejections = {}
    on_message_callback = None
    on_error_callback = None
    on_close_callback = None
    on_connected_callback = None
    connectionStarted = None
    connectionEstablished = None
    isConnected = False
    connectionTimeout = 10000  # ms, false to disable
    connection = None
    error = None  # low-level networking exception, if any
    connected = None  # connection-related Future
    keepAlive = 5000
    heartbeat = True
    maxPingPongMisses = 2.0  # how many missed pongs to raise a timeout
    lastPong = None
    ping = None  # ping-function if defined
    proxy = None
    verbose = False  # verbose output
    gunzip = False
    inflate = False
    throttle = None
    connecting = False
    open_task = None
    asyncio_loop: BaseEventLoop = None
    ping_looper = None
    decompressBinary = True  # decompress binary messages by default

    def __init__(self, url, on_message_callback, on_error_callback, on_close_callback, on_connected_callback, config={}):
        defaults = {
            'url': url,
            'futures': {},
            'subscriptions': {},
            'rejections': {},
            'on_message_callback': on_message_callback,
            'on_error_callback': on_error_callback,
            'on_close_callback': on_close_callback,
            'on_connected_callback': on_connected_callback,
        }
        settings = {}
        settings.update(defaults)
        settings.update(config)
        for key in settings:
            if hasattr(self, key) and isinstance(getattr(self, key), dict):
                setattr(self, key, Exchange.deep_extend(getattr(self, key), settings[key]))
            else:
                setattr(self, key, settings[key])
        # connection-related Future
        if "options" in config:
            self.options = config["options"]
        else:
            self.options = config
        self.connected = Future()
        # a rejected connection future may end up with no awaiter, e.g. on
        # already-subscribed watch paths or abandoned dials, retrieving the
        # exception in a done callback keeps asyncio from dumping
        # "Future exception was never retrieved" walls at gc

        def _consume_connected_exception(fut):
            if not fut.cancelled():
                fut.exception()
        self.connected.add_done_callback(_consume_connected_exception)
        # Retry-After from the last failed handshake response, seconds,
        # consumed by the exchange-level dial backoff
        self.last_retry_after = None
        # set by open() when a handshake fails, consumed by the exchange
        # error callback so that only genuine dial failures grow the dial
        # backoff, mid-session errors and the ws warn noise floor must not
        self.dial_failed = False
        self.last_message_at = None

    def future(self, message_hash):
        if message_hash not in self.futures or self.futures[message_hash].cancelled():
            self.futures[message_hash] = Future()
        future = self.futures[message_hash]
        if message_hash in self.rejections:
            future.reject(self.rejections[message_hash])
            del self.rejections[message_hash]
        return future

    def reusableFuture(self, message_hash):
        # camelCase on purpose: the transpiler emits `client.reusableFuture(...)`
        # verbatim into python/ccxt/pro/*.py, so this is the only reachable spelling
        if message_hash not in self.futures or self.futures[message_hash].cancelled():
            self.futures[message_hash] = SharedFuture()
        return self.future(message_hash)

    def resolve(self, result, message_hash):
        if self.verbose and message_hash is None:
            self.log(Exchange.iso8601(Exchange.milliseconds()), 'resolve received None messageHash')
        if message_hash in self.futures:
            future = self.futures[message_hash]
            future.resolve(result)
            del self.futures[message_hash]
        return result

    def reject(self, result, message_hash=None):
        if message_hash is not None:
            if message_hash in self.futures:
                future = self.futures[message_hash]
                future.reject(result)
                del self.futures[message_hash]
            else:
                self.rejections[message_hash] = result
        else:
            message_hashes = list(self.futures.keys())
            for message_hash in message_hashes:
                self.reject(result, message_hash)
        return result

    def reset(self, error):
        # mirrors the js/php/c#/go clients: stop the keepalive timer and
        # reject every pending future, so exchange-level teardown paths
        # (e.g. an unrecoverable orderbook desync) behave the same in every
        # language - transpiled code calls client.reset(error)
        #
        # cancelling the keepalive here is deliberate parity with
        # ts/src/base/ws/Client.ts reset() (clearPingInterval) and
        # php/pro/Client.php reset() (clear_ping_interval), NOT a copy of
        # aiohttp_close(): unlike that one, reset() runs on a socket that stays
        # open and nothing restarts the looper - it is only ever assigned in
        # open(). Callers that reset without reconnecting therefore lose the
        # pong-miss watchdog for the rest of the connection's life (e.g.
        # python/ccxt/pro/cryptocom.py pong()). That is how every other port
        # behaves, so the behaviour is kept; the dead pipe is still caught by
        # the receive loop / server close, just not by the keepalive timer.
        if self.ping_looper:
            self.ping_looper.cancel()
        # js rejects a promise with any value, python can only reject a Future
        # with a BaseException. callers do pass raw wire payloads - binance
        # resets with the 5xx error dict itself (ts/src/pro/binance.ts
        # handleWsError -> python/ccxt/pro/binance.py:5175) - and
        # Future.set_exception then raises TypeError('invalid exception object')
        # out of the message handler, aborting the broadcast on the first
        # pending future and leaving every watcher hanging: the exact failure
        # mode reset() exists to prevent
        if not isinstance(error, BaseException):
            error = NetworkError(self.stringify_reset_payload(error))
        self.reject(error)

    @staticmethod
    def stringify_reset_payload(payload):
        # keep the wire payload readable in the rejection message, but never let
        # the formatting itself raise - reset() is a teardown path, a throw here
        # would strand every pending future
        if isinstance(payload, (dict, list)):
            try:
                return Exchange.json(payload)
            except Exception:
                pass
        try:
            return str(payload)
        except Exception:
            return 'connection reset'

    def receive_loop(self):
        if self.error:
            return
        if self.verbose:
            self.log(Exchange.iso8601(Exchange.milliseconds()), 'receive loop')
        if not self.closed():
            # let's drain the aiohttp buffer to avoid latency
            if self.buffer and len(self.buffer) > 1:
                size_delta = 0
                while len(self.buffer) > 1:
                    message, size = self.buffer.popleft()
                    size_delta += size + MSG_SIZE_OVERHEAD
                    self.handle_message(message)
                    if self.error:
                        return
                # we must update the size of the last message inside WebSocketDataQueue
                # self.receive() calls WebSocketDataQueue.read() that calls WebSocketDataQueue._read_from_buffer()
                # which updates the size of the buffer, the _size will overflow and pause the transport
                # make sure to set the enviroment variable AIOHTTP_NO_EXTENSIONS=Y to check
                # print(self.connection._conn.protocol._payload._size)
                self.buffer[0] = (self.buffer[0][0], self.buffer[0][1] + size_delta)

            task = self.asyncio_loop.create_task(self.receive())

            def after_interrupt(resolved: asyncioFuture):
                if resolved.cancelled():
                    # the receive task was cancelled, e.g. during shutdown or a
                    # reconnect, calling exception() on a cancelled task would
                    # raise CancelledError inside this callback, so just stop
                    return
                exception = resolved.exception()
                if self.error:
                    return
                if exception is None:
                    message = resolved.result()
                    self.handle_message(message)
                    if not self.error and message.type != WSMsgType.CLOSE:
                        self.asyncio_loop.call_soon(self.receive_loop)
                else:
                    error = NetworkError(str(exception))
                    if self.verbose:
                        self.log(Exchange.iso8601(Exchange.milliseconds()), 'receive_loop', 'Exception', error)
                    self.reject(error)

            task.add_done_callback(after_interrupt)
        else:
            # connection got terminated after the connection was made and before the receive loop ran
            self.on_close(1006)

    async def open(self, session, backoff_delay=0):
        # exponential backoff for consequent connections if necessary
        if backoff_delay:
            await sleep(backoff_delay)
        if self.error:
            return
        if self.verbose:
            self.log(Exchange.iso8601(Exchange.milliseconds()), 'connecting to', self.url, 'with timeout', self.connectionTimeout, 'ms')
        self.connectionStarted = Exchange.milliseconds()
        try:
            # Keep ownership even when wait_for discards a late result on cancellation.
            async def dial():
                self.connection = await self.create_connection(session)

            await wait_for(dial(), timeout=int(self.connectionTimeout / 1000))
            if self.error:
                return
            self.connecting = False
            self.connectionEstablished = Exchange.milliseconds()
            self.isConnected = True
            if self.verbose:
                self.log(Exchange.iso8601(Exchange.milliseconds()), 'connected')
            self.connected.resolve(self.url)
            self.on_connected_callback(self)
            if self.error:
                return
            # run both loops forever
            self.ping_looper = ensure_future(self.ping_loop(), loop=self.asyncio_loop)
            self.asyncio_loop.call_soon(self.receive_loop)
        except TimeoutError:
            if self.error:
                return
            # connection timeout
            self.dial_failed = True
            error = RequestTimeout('Connection timeout')
            if self.verbose:
                self.log(Exchange.iso8601(Exchange.milliseconds()), 'RequestTimeout', error)
            self.on_error(error)
        except Exception as e:
            if self.error:
                return
            # connection failed or rejected (ConnectionRefusedError, ClientConnectorError)
            self.dial_failed = True
            headers = getattr(e, 'headers', None)
            if headers is not None:
                retry_after = headers.get('Retry-After')
                if retry_after is not None:
                    try:
                        self.last_retry_after = float(retry_after)
                    except ValueError:
                        pass
            error = NetworkError(e)
            if self.verbose:
                self.log(Exchange.iso8601(Exchange.milliseconds()), 'NetworkError', error)
            self.on_error(error)
        finally:
            self.connecting = False
            if self.error and not self.closed():
                connection = self.connection
                self.connection = None
                await connection.close()
            self.open_task = None

    @property
    def buffer(self):
        # looks like they exposed it in C
        # this means we can bypass it
        # https://github.com/aio-libs/aiohttp/blob/master/aiohttp/_websocket/reader_c.pxd#L53C24-L53C31
        # these checks are necessary to protect these errors: AttributeError: 'NoneType' object has no attribute '_buffer'
        # upon getting an error message
        if self.connection is None:
            return None
        if self.connection._conn is None:
            return None
        if self.connection._conn.protocol is None:
            return None
        if self.connection._conn.protocol._payload is None:
            return None
        return self.connection._conn.protocol._payload._buffer

    def connect(self, session, backoff_delay=0):
        if not self.connection and not self.connecting and not self.error:
            self.connecting = True
            self.open_task = ensure_future(self.open(session, backoff_delay), loop=self.asyncio_loop)
        return self.connected

    def _set_error(self, error):
        cancel_open = self.connecting and self.open_task and self.open_task is not current_task()
        self.connecting = False
        self.isConnected = False
        if not self.error:
            self.error = error
        self.connected.reject(self.error)
        if cancel_open:
            self.open_task.cancel()

    def on_error(self, error):
        if self.error:
            return
        if self.verbose:
            self.log(Exchange.iso8601(Exchange.milliseconds()), 'on_error', error)
        self._set_error(error)
        self.reset(error)
        self.on_error_callback(self, error)
        if not self.closed():
            ensure_future(self.close(1006), loop=self.asyncio_loop)

    def on_close(self, code):
        if self.error:
            return
        if self.verbose:
            self.log(Exchange.iso8601(Exchange.milliseconds()), 'on_close', code)
        error = NetworkError('Connection closed by remote server, closing code ' + str(code))
        self.reset(error)
        self.on_close_callback(self, code)
        self._set_error(error)
        ensure_future(self.aiohttp_close(), loop=self.asyncio_loop)

    def log(self, *args):
        print(*args)

    def closed(self):
        return (self.connection is None) or self.connection.closed

    def receive(self):
        return self.connection.receive()

    # helper method for binary and text messages
    def handle_text_or_binary_message(self, data):
        if self.verbose:
            self.log(Exchange.iso8601(Exchange.milliseconds()), 'message', data)
        if self.decompressBinary and isinstance(data, bytes):
            data = data.decode()
        # decoded = json.loads(data) if is_json_encoded_object(data) else data
        decode = None
        if is_json_encoded_object(data):
            decode = json_parser.loads(data)
        else:
            decode = data
        self.on_message_callback(self, decode)

    def handle_message(self, message):
        # self.log(Exchange.iso8601(Exchange.milliseconds()), message)
        # timestamp of the last inbound frame, lets timeout forensics tell a
        # dead pipe apart from frames arriving that never resolve a future
        self.last_message_at = Exchange.milliseconds()
        if message.type == WSMsgType.TEXT:
            self.handle_text_or_binary_message(message.data)
        elif message.type == WSMsgType.BINARY:
            data = message.data
            if self.gunzip:
                data = gunzip(data)
            elif self.inflate:
                data = inflate(data)
            self.handle_text_or_binary_message(data)
        # autoping is responsible for automatically replying with pong
        # to a ping incoming from a server, we have to disable autoping
        # with aiohttp's websockets and respond with pong manually
        # otherwise aiohttp's websockets client won't trigger WSMsgType.PONG
        elif message.type == WSMsgType.PING:
            if self.verbose:
                self.log(Exchange.iso8601(Exchange.milliseconds()), 'ping', message)
            ensure_future(self.connection.pong(message.data), loop=self.asyncio_loop)
        elif message.type == WSMsgType.PONG:
            self.lastPong = Exchange.milliseconds()
            if self.verbose:
                self.log(Exchange.iso8601(Exchange.milliseconds()), 'pong', message)
            pass
        elif message.type == WSMsgType.CLOSE:
            if self.verbose:
                self.log(Exchange.iso8601(Exchange.milliseconds()), 'close', self.closed(), message)
            self.on_close(message.data)
        elif message.type == WSMsgType.ERROR:
            if self.verbose:
                self.log(Exchange.iso8601(Exchange.milliseconds()), 'error', message)
            error = NetworkError(str(message))
            self.on_error(error)

    def create_connection(self, session):
        # autoping is responsible for automatically replying with pong
        # to a ping incoming from a server, we have to disable autoping
        # with aiohttp's websockets and respond with pong manually
        # otherwise aiohttp's websockets client won't trigger WSMsgType.PONG
        # call aenter here to simulate async with otherwise we get the error "await not called with future"
        # if connecting to a non-existent endpoint
        # set cookies if defined
        if 'cookies' in self.options:
            for key, value in self.options['cookies'].items():
                session.cookie_jar.update_cookies({key: value})
        # offer permessage-deflate (RFC 7692) by default, matching the JS `ws` client and
        # browsers - some gateways (e.g. nado behind cloudflare) 403 handshakes without the
        # Sec-WebSocket-Extensions offer; servers that don't support it simply ignore it.
        # can be disabled per exchange via options['ws'] = {'compress': 0}
        compress = self.options.get('compress', 15)
        connect_kwargs = {}
        if self.options.get('validateServerSsl', True) is False:
            connect_kwargs['ssl'] = False
        if (self.proxy):
            connect_kwargs['proxy'] = self.proxy
        return session.ws_connect(self.url, autoping=False, autoclose=False, headers=self.options.get('headers'), compress=compress, max_msg_size=10485760, **connect_kwargs).__aenter__()

    async def send(self, message):
        if self.verbose:
            self.log(Exchange.iso8601(Exchange.milliseconds()), 'sending', message)
        send_msg = None
        if isinstance(message, str):
            send_msg = message
        else:
            send_msg = json_dumps(message)
        if self.error or self.closed():
            raise ConnectionError('Cannot Send Message: Connection closed before send')
        return await self.connection.send_str(send_msg)

    async def close(self, code=1000):
        if self.verbose:
            self.log(Exchange.iso8601(Exchange.milliseconds()), 'closing', code)
        self._set_error(ExchangeClosedByUser('Connection closed by the user'))
        for future in self.futures.values():
            future.cancel()
        await self.aiohttp_close()

    async def aiohttp_close(self):
        if self.open_task and not self.open_task.done() and self.open_task is not current_task():
            await shield(gather(self.open_task, return_exceptions=True))
        if self.open_task and self.open_task.done():
            self.open_task = None
        # cancel the keepalive before closing the transport, matching the php
        # client's teardown ordering, otherwise a ping tick during the close
        # await writes into the closing transport and raises out of the ping
        # task as unretrieved noise, see
        # https://github.com/ccxt/ccxt/issues/22075
        if self.ping_looper:
            self.ping_looper.cancel()
        if not self.closed():
            await self.connection.close()

    async def ping_loop(self):
        if self.verbose:
            self.log(Exchange.iso8601(Exchange.milliseconds()), 'ping loop')
        while self.keepAlive and not self.closed():
            # sleep BEFORE the first (and every) ping so the initial subscribe goes out first —
            # this matches the JS client (setInterval fires after one keepAlive, not immediately).
            # some servers (e.g. Polymarket) close the connection if a ping arrives before the
            # subscribe frame, which is why the first ping must not be sent on connect.
            await sleep(self.keepAlive / 1000)
            now = Exchange.milliseconds()
            self.lastPong = now if self.lastPong is None else self.lastPong
            if (self.lastPong + self.keepAlive * self.maxPingPongMisses) < now:
                self.on_error(RequestTimeout('Connection to ' + self.url + ' timed out due to a ping-pong keepalive missing on time'))
            # the following ping-clause is not necessary with aiohttp's built-in ws
            # since it has a heartbeat option (see create_connection above)
            # however some exchanges require a text-type ping message
            # therefore we need this clause anyway
            else:
                if self.ping:
                    try:
                        await self.send(self.ping(self))
                    except Exception as e:
                        self.on_error(e)
                else:
                    try:
                        await self.connection.ping()
                    except Exception as e:
                        # the transport can enter closing between the loop
                        # condition and the write, a server initiated close or
                        # a network drop, which raised out of the ping task as
                        # unretrieved noise, see
                        # https://github.com/ccxt/ccxt/issues/22075
                        if not self.closed():
                            self.on_error(e)
                        return
