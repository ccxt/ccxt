# -*- coding: utf-8 -*-

"""Base exchange class"""

# -----------------------------------------------------------------------------

__version__ = '4.5.98'

# -----------------------------------------------------------------------------

from ccxt.base.errors import ExchangeError
from ccxt.base.errors import NetworkError
from ccxt.base.errors import NotSupported
from ccxt.base.errors import AuthenticationError
from ccxt.base.errors import DDoSProtection
from ccxt.base.errors import RequestTimeout
from ccxt.base.errors import ExchangeNotAvailable
from ccxt.base.errors import InvalidAddress
from ccxt.base.errors import InvalidOrder
from ccxt.base.errors import ArgumentsRequired
from ccxt.base.errors import BadSymbol
from ccxt.base.errors import NullResponse
from ccxt.base.errors import RateLimitExceeded
from ccxt.base.errors import OperationFailed
from ccxt.base.errors import BadRequest
from ccxt.base.errors import BadResponse
from ccxt.base.errors import InvalidProxySettings
from ccxt.base.errors import UnsubscribeError

# -----------------------------------------------------------------------------

from ccxt.base.decimal_to_precision import decimal_to_precision
from ccxt.base.decimal_to_precision import DECIMAL_PLACES, TICK_SIZE, NO_PADDING, TRUNCATE, ROUND, ROUND_UP, ROUND_DOWN, SIGNIFICANT_DIGITS
from ccxt.base.decimal_to_precision import number_to_string
from ccxt.base.precise import Precise
from ccxt.base.types import (
    ADL, Account, AllGreeks, Balance, BalanceAccount, Balances, Bool, BorrowInterest,
    CancellationRequest, ConstructorArgs, Conversion, CrossBorrowRate, CrossBorrowRates,
    Currencies, Currency, CurrencyInterface, DepositAddress, DepositAddresses, DepositWithdrawFee,
    DepositWithdrawFees, FeeInterface, FundingHistory, FundingRate, FundingRateHistory,
    FundingRates, Greeks, IndexType, Int, IsolatedBorrowRate, IsolatedBorrowRates, LastPrice,
    LastPrices, LedgerEntry, Leverage, LeverageTier, LeverageTiers, Leverages, Liquidation,
    LongShortRatio, MarginLoan, MarginMode, MarginModes, MarginModification, Market,
    MarketInterface, MarketType, NullableIndexType, Num, NumType, OpenInterest, OpenInterests,
    Option, OptionChain, Order, OrderBook, OrderBookL3, OrderBooks, OrderRequest, OrderSide,
    OrderType, Position, PositionModeInfo, Status, Str, Strings, Ticker, Tickers, Trade,
    TradingFeeInterface, TradingFees, Transaction, TransferEntry,
)

# -----------------------------------------------------------------------------

# rsa jwt signing
from cryptography.hazmat import backends
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, padding, ed25519
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature, Prehashed
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat, load_pem_private_key

# -----------------------------------------------------------------------------


import os

# -----------------------------------------------------------------------------

__all__ = [
    'Exchange',
]

# -----------------------------------------------------------------------------

import types
import logging
import base64
import binascii
import calendar
import collections
import datetime
from email.utils import parsedate
import hashlib
import hmac
import tempfile

import json

# use orjson if importable, otherwise default to the stdlib json
try:
    import orjson as json_parser

    def json_dumps(data):
        return json_parser.dumps(data).decode('utf-8')
except ImportError:
    json_parser = json

    def json_dumps(data):
        return json.dumps(data, separators=(',', ':'))

import math
import random
from numbers import Number
from operator import itemgetter
import re
from requests import Session
from requests.utils import default_user_agent
from requests.exceptions import HTTPError, Timeout, TooManyRedirects, RequestException, ConnectionError as requestsConnectionError
from ssl import SSLError
import time
import uuid
from decimal import Decimal
import urllib.parse as _urlencode
from typing import Any

# -----------------------------------------------------------------------------

class BaseExchange(object):
    """Base exchange class"""
    # snake_case -> camelCase attribute names, shared by every instance since
    # the conversion is a pure function of the name
    _camelcase_cache = {}
    id = 'Exchange'
    name = None
    countries = None
    version = None
    certified = False  # if certified by the CCXT dev team
    pro = False  # if it is integrated with CCXT Pro for WebSocket support
    alias = False  # whether this exchange is an alias to another exchange
    # rate limiter settings
    enableRateLimit = True
    rateLimit = 2000  # milliseconds = seconds * 1000
    timeout = 10000   # milliseconds = seconds * 1000
    asyncio_loop = None
    aiohttp_proxy = None
    ssl_context = None
    trust_env = False
    aiohttp_trust_env = False
    requests_trust_env = False
    session = None  # Session () by default
    tcp_connector = None  # aiohttp.TCPConnector
    aiohttp_socks_connector = None
    socks_proxy_sessions = None
    verify = True  # SSL verification
    validateServerSsl = True
    validateClientSsl = False
    logger = None  # logging.getLogger(__name__) by default
    verbose = False
    markets = None
    symbols = []
    codes = None
    timeframes = {}
    tokenBucket = None
    rollingWindowSize = 0.0  # set to 0.0 to use leaky bucket rate limiter
    rateLimiterAlgorithm = 'leakyBucket'

    fees = {
        'trading': {
            'tierBased': None,
            'percentage': None,
            'taker': None,
            'maker': None,
        },
        'funding': {
            'tierBased': None,
            'percentage': None,
            'withdraw': {},
            'deposit': {},
        },
    }
    loaded_fees = {
        'trading': {
            'percentage': True,
        },
        'funding': {
            'withdraw': {},
            'deposit': {},
        },
    }
    ids = None
    urls = None
    api = None
    parseJsonResponse = True
    throttler = None

    # PROXY & USER-AGENTS (see "examples/proxy-usage" file for explanation)
    proxy = None  # for backwards compatibility
    proxyUrl = None
    proxy_url = None
    proxyUrlCallback = None
    proxy_url_callback = None
    httpProxy = None
    http_proxy = None
    httpProxyCallback = None
    http_proxy_callback = None
    httpsProxy = None
    https_proxy = None
    httpsProxyCallback = None
    https_proxy_callback = None
    socksProxy = None
    socks_proxy = None
    socksProxyCallback = None
    socks_proxy_callback = None
    userAgent = None
    user_agent = None
    wsProxy = None
    ws_proxy = None
    wssProxy = None
    wss_proxy = None
    wsSocksProxy = None
    ws_socks_proxy = None
    #
    userAgents = {
        'chrome': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/62.0.3202.94 Safari/537.36',
        'chrome39': 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/39.0.2171.71 Safari/537.36',
        'chrome100': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.75 Safari/537.36',
    }
    headers = None
    returnResponseHeaders = False
    origin = '*'  # CORS origin
    MAX_VALUE = float('inf')
    #
    proxies = None

    hostname = None  # in case of inaccessibility of the "main" domain

    apiKey = None
    secret = None
    password = None
    uid = None
    accountId = None
    login = None
    privateKey = None  # a "0x"-prefixed hexstring private key for a wallet
    walletAddress = None  # the wallet address "0x"-prefixed hexstring
    token = None  # reserved for HTTP auth in some cases
    twofa = None

    markets_by_id = None
    currencies_by_id = None
    # prediction-market state (Polymarket, Kalshi, Limitless, Myriad, ...)
    outcomes = None
    outcomes_by_id = None
    events = None
    events_by_slug = None
    reloadingEvents = None
    eventsLoading = None

    precision = None
    exceptions = None
    limits = {
        'leverage': {
            'min': None,
            'max': None,
        },
        'amount': {
            'min': None,
            'max': None,
        },
        'price': {
            'min': None,
            'max': None,
        },
        'cost': {
            'min': None,
            'max': None,
        },
    }

    httpExceptions = {
        '422': ExchangeError,
        '418': DDoSProtection,
        '429': RateLimitExceeded,
        '404': ExchangeNotAvailable,
        '409': ExchangeNotAvailable,
        '410': ExchangeNotAvailable,
        '451': ExchangeNotAvailable,
        '500': ExchangeNotAvailable,
        '501': ExchangeNotAvailable,
        '502': ExchangeNotAvailable,
        '520': ExchangeNotAvailable,
        '521': ExchangeNotAvailable,
        '522': ExchangeNotAvailable,
        '525': ExchangeNotAvailable,
        '526': ExchangeNotAvailable,
        '400': ExchangeNotAvailable,
        '403': ExchangeNotAvailable,
        '405': ExchangeNotAvailable,
        '503': ExchangeNotAvailable,
        '530': ExchangeNotAvailable,
        '408': RequestTimeout,
        '504': RequestTimeout,
        '401': AuthenticationError,
        '407': AuthenticationError,
        '511': AuthenticationError,
    }
    balance = None
    liquidations = None
    orderbooks = None
    orders = None
    triggerOrders = None
    myLiquidations = None
    myTrades = None
    trades = None
    transactions = None
    ohlcvs = None
    tickers = None
    fundingRates = None
    bidsasks = None
    base_currencies = None
    quote_currencies = None
    currencies = {}
    options = None  # Python does not allow to define properties in run-time with setattr
    isSandboxModeEnabled = False
    accounts = None
    positions = None
    positionsByType = None

    status = None

    requiredCredentials = {
        'apiKey': True,
        'secret': True,
        'uid': False,
        'accountId': False,
        'login': False,
        'password': False,
        'twofa': False,  # 2-factor authentication (one-time password key)
        'privateKey': False,  # a "0x"-prefixed hexstring private key for a wallet
        'walletAddress': False,  # the wallet address "0x"-prefixed hexstring
        'token': False,  # reserved for HTTP auth in some cases
    }

    # API method metainfo
    has = {}
    features = None
    precisionMode = DECIMAL_PLACES
    paddingMode = NO_PADDING
    minFundingAddressLength = 1  # used in check_address
    networkAliases = {'ETH': 'ERC20', 'TRX': 'TRC20', 'BSC': 'BEP20', 'BSC20': 'BEP20', 'CRONOS': 'CRC20', 'ARB': 'ARBITRUM', 'ARBONE': 'ARBITRUM', 'ARBNOVA': 'ARBITRUM_NOVA'}  # alias -> unified network code
    substituteCommonCurrencyCodes = True
    quoteJsonNumbers = True
    number: NumType = float  # or str (a pointer to a class)
    handleContentTypeApplicationZip = False
    # whether fees should be summed by currency code
    reduceFees = True
    lastRestRequestTimestamp = 0
    lastRestPollTimestamp = 0
    restRequestQueue = None
    restPollerLoopIsRunning = False
    rateLimitTokens = 16
    rateLimitMaxTokens = 16
    rateLimitUpdateTime = 0
    enableLastHttpResponse = True
    enableLastJsonResponse = False
    enableLastResponseHeaders = True
    fetchHistoryCacheSize = 0
    fetchHistoryCache = collections.deque(maxlen=0)
    last_http_response = None
    last_json_response = None
    last_response_headers = None
    last_request_body = None
    last_request_url = None
    last_request_headers = None

    base58_encoder = None
    base58_decoder = None
    # no lower case l or upper case I, O
    base58_alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

    extract_params_regex = re.compile(r'{([\w-]+)}')

    commonCurrencies = {
        'XBT': 'BTC',
        'BCHSV': 'BSV',
    }
    synchronous = True

    def __init__(self, config: ConstructorArgs = {}):
        self.aiohttp_trust_env = self.aiohttp_trust_env or self.trust_env
        self.requests_trust_env = self.requests_trust_env or self.trust_env

        self.limits = dict() if self.limits is None else self.limits
        self.exceptions = dict() if self.exceptions is None else self.exceptions
        self.headers = dict() if self.headers is None else self.headers
        self.balance = dict() if self.balance is None else self.balance
        self.orderbooks = dict() if self.orderbooks is None else self.orderbooks
        self.fundingRates = dict() if self.fundingRates is None else self.fundingRates
        self.tickers = dict() if self.tickers is None else self.tickers
        self.bidsasks = dict() if self.bidsasks is None else self.bidsasks
        self.trades = dict() if self.trades is None else self.trades
        self.positionsByType = dict() if self.positionsByType is None else self.positionsByType
        self.transactions = dict() if self.transactions is None else self.transactions
        self.ohlcvs = dict() if self.ohlcvs is None else self.ohlcvs
        self.liquidations = None if self.liquidations is None else self.liquidations
        self.myLiquidations = None if self.myLiquidations is None else self.myLiquidations
        self.currencies = dict() if self.currencies is None else self.currencies
        self.options = self.get_default_options() if self.options is None else self.options  # Python does not allow to define properties in run-time with setattr
        self.decimal_to_precision = decimal_to_precision
        self.number_to_string = number_to_string

        self.origin = self.uuid()
        self.userAgent = default_user_agent()

        settings = self.deep_extend(self.describe(), config)

        for key in settings:
            if hasattr(self, key) and isinstance(getattr(self, key), dict):
                setattr(self, key, self.deep_extend(getattr(self, key), settings[key]))
            else:
                setattr(self, key, settings[key])

        self.after_construct(config)

        # convert all properties from underscore notation foo_bar to camelcase notation fooBar
        cls = type(self)
        camelcase_cache = self._camelcase_cache
        for name in dir(self):
            if name[0] != '_' and name[-1] != '_' and '_' in name:
                camelcase = camelcase_cache.get(name)
                if camelcase is None:
                    parts = name.split('_')
                    # fetch_ohlcv → fetchOHLCV (not fetchOhlcv!)
                    exceptions = {'ohlcv': 'OHLCV', 'le': 'LE', 'be': 'BE', 'adl': 'ADL'}
                    # is_uta_enabled → isUTAEnabled (only this name, other *_uta_* methods stay fetchUtaBalance etc.)
                    camelcase = 'isUTAEnabled' if name == 'is_uta_enabled' else parts[0] + ''.join(exceptions.get(i, self.capitalize(i)) for i in parts[1:])
                    camelcase_cache[name] = camelcase
                attr = getattr(self, name)
                if isinstance(attr, types.MethodType):
                    setattr(cls, camelcase, getattr(cls, name))
                else:
                    if hasattr(self, camelcase):
                        if attr is not None:
                            setattr(self, camelcase, attr)
                    else:
                        setattr(self, camelcase, attr)

        if not self.session and self.synchronous:
            # requests/urllib3 connects via socket.create_connection, which resolves
            # with AF_UNSPEC and tries IPv4 and IPv6 addresses in getaddrinfo order,
            # so the default Session is already dual-stack (no family is forced here)
            self.session = Session()
            self.session.trust_env = self.requests_trust_env
        self.logger = self.logger if self.logger else logging.getLogger(__name__)

    def __del__(self):
        self.close()

    def __repr__(self):
        return 'ccxt.' + ('async_support.' if self.asyncio_loop else '') + self.id + '()'

    def __str__(self):
        return self.name

    def init_throttler(self, cost=None):
        # stub in sync
        pass

    def throttle(self, cost=None):
        now = float(self.milliseconds())
        elapsed = now - self.lastRestRequestTimestamp
        cost = 1 if cost is None else cost
        sleep_time = self.rateLimit * cost
        if elapsed < sleep_time:
            delay = sleep_time - elapsed
            time.sleep(delay / 1000.0)

    def read_file(self, path: str, encoding: str = 'utf-8'):
        """
        Read file contents (synchronous)
        :param str path: File path to read
        :param str encoding: File encoding (default: 'utf-8')
        :returns str|None: File contents as string, or None on error
        """
        self._ensure_whitelisted_file(path)
        try:
            with open(path, 'r', encoding=encoding) as file:
                return file.read()
        except Exception:
            return None

    def write_file(self, path: str, data: str, encoding: str = 'utf-8'):
        """
        Write file contents (synchronous)
        :param str path: File path to write
        :param str data: Data to write
        :param str encoding: File encoding (default: 'utf-8')
        :returns bool: True if successful, False otherwise
        """
        self._ensure_whitelisted_file(path)
        try:
            with open(path, 'w', encoding=encoding) as file:
                file.write(data)
            return True
        except Exception:
            return False

    def exists_file(self, path: str):
        """
        Check if file exists (synchronous)
        :param str path: File path to check
        :returns bool: True if file exists, False otherwise
        """
        self._ensure_whitelisted_file(path)
        try:
            return os.path.isfile(path)
        except Exception:
            return False

    def init_file_system(self):
        # file io is synchronous in python, nothing to load before the first read_file call
        return None

    def get_temp_dir(self):
        tmp = os.path.realpath(tempfile.gettempdir())
        return tmp if tmp.endswith(os.sep) else tmp + os.sep

    def _ensure_whitelisted_file(self, file_path: str):
        sanitized = os.path.realpath(file_path)
        exts = ['ccxtfile', 'pem', 'wasm']
        if any(sanitized.endswith('.' + ext) for ext in exts):
            return
        raise ValueError(f'invalid file path: {file_path}, allowed extensions are: ' + ' | '.join(exts))

    def add_fetch_cache(self, data):
        if self.fetchHistoryCacheSize <= 0:
            return
        if self.fetchHistoryCache.maxlen == 0:
            self.fetchHistoryCache = collections.deque(maxlen=self.fetchHistoryCacheSize)
        self.fetchHistoryCache.append(data)

    def get_fetch_cache(self):
        return self.fetchHistoryCache

    def prepare_request_headers(self, headers=None):
        headers = headers or {}
        if self.session:
            headers.update(self.session.headers)
        headers.update(self.headers)
        userAgent = self.userAgent if self.userAgent is not None else self.user_agent
        if userAgent:
            if type(userAgent) is str:
                headers.update({'User-Agent': userAgent})
            elif (type(userAgent) is dict) and ('User-Agent' in userAgent):
                headers.update(userAgent)
        headers.update({'Accept-Encoding': 'gzip, deflate'})
        return self.set_headers(headers)

    def log(self, *args):
        print(*args)

    def on_rest_response(self, code, reason, url, method, response_headers, response_body, request_headers, request_body):
        return response_body.strip()

    # note: quoteJsonNumbers is ignored in python - unlike javascript, python
    # ints have arbitrary precision, so large ids survive parsing natively,
    # and floats follow the same IEEE-754 semantics as JSON.parse in the ts source.
    # staticmethod is a descriptor: self.on_json_response(body) resolves to the raw
    # json_parser.loads with no wrapper frame; subclass `def on_json_response(self, ...)`
    # overrides still take precedence through normal MRO lookup
    on_json_response = staticmethod(json_parser.loads)

    def set_validate_server_ssl(self, validate):
        """enables or disables server ssl certificate validation for REST and WS connections"""
        self.validateServerSsl = validate

    def fetch(self, url, method='GET', headers=None, body=None):
        """Perform a HTTP request and return decoded JSON data"""

        # ##### PROXY & HEADERS #####
        request_headers = self.prepare_request_headers(headers)
        # proxy-url
        proxyUrl = self.check_proxy_url_settings(url, method, headers, body)
        if proxyUrl is not None:
            request_headers.update({'Origin': self.origin})
            url = proxyUrl + self.url_encoder_for_proxy_url(url)
        # proxy agents
        proxies = None  # set default
        httpProxy, httpsProxy, socksProxy = self.check_proxy_settings(url, method, headers, body)
        if httpProxy:
            proxies = {}
            proxies['http'] = httpProxy
        elif httpsProxy:
            proxies = {}
            proxies['https'] = httpsProxy
        elif socksProxy:
            proxies = {}
            # https://stackoverflow.com/a/15661226/2377343
            proxies['http'] = socksProxy
            proxies['https'] = socksProxy
        proxyAgentSet = proxies is not None
        self.check_conflicting_proxies(proxyAgentSet, proxyUrl)
        # specifically for async-python, there is ".proxies" property maintained
        if (self.proxies is not None):
            if (proxyAgentSet or proxyUrl):
                raise ExchangeError(self.id + ' you have conflicting proxy settings - use either .proxies or http(s)Proxy / socksProxy / proxyUrl')
            proxies = self.proxies
        # log
        if self.verbose:
            self.log("\nfetch Request:", self.id, method, url, "RequestHeaders:", request_headers, "RequestBody:", body)
        self.logger.debug("%s %s, Request: %s %s", method, url, request_headers, body)
        # end of proxies & headers

        request_body = body
        content_type_key = None
        files = None
        for k, v in request_headers.items():
            lk = k.lower()
            if lk == 'content-type':
                if v == 'multipart/form-data':
                    content_type_key = k
                    files = ()
                    for k, v in body.items():
                        files += ((k, (None, v)), )
                    body = None
                    break
                else:
                    break
        if files is not None:
            # requests would handle it for multipart/form-data
            del request_headers[content_type_key]
        if body:
            body = body.encode()

        self.session.cookies.clear()

        http_response = None
        http_status_code = None
        http_status_text = None
        json_response = None
        try:
            response = self.session.request(
                method,
                url,
                data=body,
                headers=request_headers,
                timeout=(self.timeout / 1000),
                proxies=proxies,
                verify=self.verify and self.validateServerSsl,
                files=files
            )
            # does not try to detect encoding
            response.encoding = 'utf-8'
            headers = response.headers
            http_status_code = response.status_code
            http_status_text = response.reason
            http_response = self.on_rest_response(http_status_code, http_status_text, url, method, headers, response.text, request_headers, request_body)
            json_response = self.parse_json(http_response)
            # FIXME remove last_x_responses from subclasses
            if self.enableLastHttpResponse:
                self.last_http_response = http_response
            if self.enableLastJsonResponse:
                self.last_json_response = json_response
            if self.enableLastResponseHeaders:
                self.last_response_headers = headers
            if self.verbose:
                self.log("\nfetch Response:", self.id, method, url, http_status_code, "ResponseHeaders:", headers, "ResponseBody:", http_response)
            self.logger.debug("%s %s, Response: %s %s %s", method, url, http_status_code, headers, http_response)
            if json_response and not isinstance(json_response, list) and self.returnResponseHeaders:
                json_response['responseHeaders'] = headers
            response.raise_for_status()

        except Timeout as e:
            details = ' '.join([self.id, method, url])
            raise RequestTimeout(details) from e

        except TooManyRedirects as e:
            details = ' '.join([self.id, method, url])
            raise ExchangeError(details) from e

        except SSLError as e:
            details = ' '.join([self.id, method, url])
            raise ExchangeError(details) from e

        except HTTPError as e:
            details = ' '.join([self.id, method, url])
            skip_further_error_handling = self.handle_errors(http_status_code, http_status_text, url, method, headers, http_response, json_response, request_headers, request_body)
            if not skip_further_error_handling:
                self.handle_http_status_code(http_status_code, http_status_text, url, method, http_response)
            raise ExchangeError(details) from e

        except requestsConnectionError as e:
            error_string = str(e)
            details = ' '.join([self.id, method, url])
            if 'Read timed out' in error_string:
                raise RequestTimeout(details) from e
            else:
                raise NetworkError(details) from e

        except ConnectionResetError as e:
            error_string = str(e)
            details = ' '.join([self.id, method, url])
            raise NetworkError(details) from e

        except RequestException as e:  # base exception class
            error_string = str(e)
            if ('Missing dependencies for SOCKS support' in error_string):
                raise NotSupported(self.id + ' - to use SOCKS proxy with ccxt, you might need "pysocks" module that can be installed by "pip install pysocks"')
            details = ' '.join([self.id, method, url])
            if any(x in error_string for x in ['ECONNRESET', 'Connection aborted.', 'Connection broken:']):
                raise NetworkError(details) from e
            else:
                raise ExchangeError(details) from e

        self.handle_errors(http_status_code, http_status_text, url, method, headers, http_response, json_response, request_headers, request_body)
        if json_response is not None:
            return json_response
        elif self.is_text_response(headers):
            return http_response
        else:
            if isinstance(response.content, bytes):
                return response.content.decode('utf8')
            return response.content

    def parse_json(self, http_response):
        try:
            if Exchange.is_json_encoded_object(http_response):
                return self.on_json_response(http_response)
        except ValueError:  # superclass of JsonDecodeError (python2)
            pass

    def is_text_response(self, headers):
        # https://github.com/ccxt/ccxt/issues/5302
        content_type = headers.get('Content-Type', '')
        return content_type.startswith('application/json') or content_type.startswith('text/')

    @staticmethod
    def safe_float(dictionary, key, default_value=None):
        try:
            return float(dictionary[key])
        except Exception:
            return default_value

    @staticmethod
    def safe_string(dictionary, key, default_value=None):
        try:
            value = dictionary[key]
            if value is not None:
                t = type(value)
                if t is str and value != '':
                    return value
                if t is float or t is int or t is Decimal:
                    return str(value)
        except Exception:
            pass
        return default_value

    @staticmethod
    def safe_string_lower(dictionary, key, default_value=None):
        try:
            value = dictionary[key]
            if value is not None:
                t = type(value)
                if t is str and value != '':
                    return value.lower()
                if t is float or t is int or t is Decimal:
                    return str(value).lower()
        except Exception:
            pass
        return default_value

    @staticmethod
    def safe_string_upper(dictionary, key, default_value=None):
        try:
            value = dictionary[key]
            if value is not None:
                t = type(value)
                if t is str and value != '':
                    return value.upper()
                if t is float or t is int or t is Decimal:
                    return str(value).upper()
        except Exception:
            pass
        return default_value

    @staticmethod
    def safe_integer(dictionary, key, default_value=None):
        try:
            # needed to avoid breaking on "100.0"
            # https://stackoverflow.com/questions/1094717/convert-a-string-to-integer-with-decimal-in-python#1094721
            return int(float(dictionary[key]))
        except Exception:
            # catch any exception, not only (KeyError, IndexError, TypeError, ValueError):
            return default_value

    @staticmethod
    def safe_integer_product(dictionary, key, factor, default_value=None):
        try:
            return int(float(dictionary[key]) * factor)
        except Exception:
            return default_value

    @staticmethod
    def safe_timestamp(dictionary, key, default_value=None):
        return Exchange.safe_integer_product(dictionary, key, 1000, default_value)

    @staticmethod
    def safe_value(dictionary, key, default_value=None):
        try:
            value = dictionary[key]
            if value is not None and value != '':
                return value
        except Exception:
            pass
        return default_value

    # we're not using safe_floats with a list argument as we're trying to save some cycles here
    # we're not using safe_float_3 either because those cases are too rare to deserve their own optimization

    @staticmethod
    def safe_float_2(dictionary, key1, key2, default_value=None):
        try:
            return float(dictionary[key1])
        except Exception:
            try:
                return float(dictionary[key2])
            except Exception:
                return default_value

    @staticmethod
    def safe_string_2(dictionary, key1, key2, default_value=None):
        try:
            value = dictionary[key1]
            if value is not None:
                t = type(value)
                if t is str and value != '':
                    return value
                if t is float or t is int or t is Decimal:
                    return str(value)
        except Exception:
            pass
        try:
            value = dictionary[key2]
            if value is not None:
                t = type(value)
                if t is str and value != '':
                    return value
                if t is float or t is int or t is Decimal:
                    return str(value)
        except Exception:
            pass
        return default_value

    @staticmethod
    def safe_string_lower_2(dictionary, key1, key2, default_value=None):
        try:
            value = dictionary[key1]
            if value is not None:
                t = type(value)
                if t is str and value != '':
                    return value.lower()
                if t is float or t is int or t is Decimal:
                    return str(value).lower()
        except Exception:
            pass
        try:
            value = dictionary[key2]
            if value is not None:
                t = type(value)
                if t is str and value != '':
                    return value.lower()
                if t is float or t is int or t is Decimal:
                    return str(value).lower()
        except Exception:
            pass
        return default_value

    @staticmethod
    def safe_string_upper_2(dictionary, key1, key2, default_value=None):
        try:
            value = dictionary[key1]
            if value is not None:
                t = type(value)
                if t is str and value != '':
                    return value.upper()
                if t is float or t is int or t is Decimal:
                    return str(value).upper()
        except Exception:
            pass
        try:
            value = dictionary[key2]
            if value is not None:
                t = type(value)
                if t is str and value != '':
                    return value.upper()
                if t is float or t is int or t is Decimal:
                    return str(value).upper()
        except Exception:
            pass
        return default_value

    @staticmethod
    def safe_integer_2(dictionary, key1, key2, default_value=None):
        try:
            return int(float(dictionary[key1]))
        except Exception:
            try:
                return int(float(dictionary[key2]))
            except Exception:
                return default_value

    @staticmethod
    def safe_integer_product_2(dictionary, key1, key2, factor, default_value=None):
        try:
            return int(float(dictionary[key1]) * factor)
        except Exception:
            try:
                return int(float(dictionary[key2]) * factor)
            except Exception:
                return default_value

    @staticmethod
    def safe_timestamp_2(dictionary, key1, key2, default_value=None):
        return Exchange.safe_integer_product_2(dictionary, key1, key2, 1000, default_value)

    @staticmethod
    def safe_value_2(dictionary, key1, key2, default_value=None):
        try:
            value = dictionary[key1]
            if value is not None and value != '':
                return value
        except Exception:
            pass
        try:
            value = dictionary[key2]
            if value is not None and value != '':
                return value
        except Exception:
            pass
        return default_value

    # safe_method_n methods family

    @staticmethod
    def safe_float_n(dictionary, key_list, default_value=None):
        value = Exchange.get_object_value_from_key_list(dictionary, key_list)
        if value is None:
            return default_value
        try:
            return float(value)
        except ValueError as e:
            return default_value

    @staticmethod
    def safe_string_n(dictionary, key_list, default_value=None):
        value = Exchange.get_object_value_from_key_list(dictionary, key_list)
        if value is not None:
            t = type(value)
            if t is str:
                return value
            if t is float or t is int or t is Decimal:
                return str(value)
        return default_value

    @staticmethod
    def safe_string_lower_n(dictionary, key_list, default_value=None):
        value = Exchange.get_object_value_from_key_list(dictionary, key_list)
        if value is not None:
            t = type(value)
            if t is str:
                return value.lower()
            if t is float or t is int or t is Decimal:
                return str(value).lower()
        return default_value

    @staticmethod
    def safe_string_upper_n(dictionary, key_list, default_value=None):
        value = Exchange.get_object_value_from_key_list(dictionary, key_list)
        if value is not None:
            t = type(value)
            if t is str:
                return value.upper()
            if t is float or t is int or t is Decimal:
                return str(value).upper()
        return default_value

    @staticmethod
    def safe_integer_n(dictionary, key_list, default_value=None):
        value = Exchange.get_object_value_from_key_list(dictionary, key_list)
        if value is None:
            return default_value
        try:
            # needed to avoid breaking on "100.0"
            # https://stackoverflow.com/questions/1094717/convert-a-string-to-integer-with-decimal-in-python#1094721
            return int(float(value))
        except ValueError:
            return default_value
        except TypeError:
            return default_value

    @staticmethod
    def safe_integer_product_n(dictionary, key_list, factor, default_value=None):
        if dictionary is None:
            return default_value
        value = Exchange.get_object_value_from_key_list(dictionary, key_list)
        if value is None:
            return default_value
        if isinstance(value, Number):
            return int(value * factor)
        elif isinstance(value, str):
            try:
                return int(float(value) * factor)
            except ValueError:
                pass
        return default_value

    @staticmethod
    def safe_timestamp_n(dictionary, key_list, default_value=None):
        return Exchange.safe_integer_product_n(dictionary, key_list, 1000, default_value)

    @staticmethod
    def safe_value_n(dictionary, key_list, default_value=None):
        if dictionary is None:
            return default_value
        value = Exchange.get_object_value_from_key_list(dictionary, key_list)
        return value if value is not None else default_value

    @staticmethod
    def get_object_value_from_key_list(dictionary_or_list, key_list):
        if isinstance(dictionary_or_list, dict):
            get = dictionary_or_list.get
            for key in key_list:
                value = get(key)
                if value is not None and value != '':
                    return value
        elif isinstance(dictionary_or_list, list):
            length = len(dictionary_or_list)
            for key in key_list:
                if isinstance(key, int) and 0 <= key < length:
                    value = dictionary_or_list[key]
                    if value is not None and value != '':
                        return value
        return None

    @staticmethod
    def truncate(num, precision=0):
        """Deprecated, use decimal_to_precision instead"""
        if precision > 0:
            decimal_precision = math.pow(10, precision)
            return math.trunc(num * decimal_precision) / decimal_precision
        return int(Exchange.truncate_to_string(num, precision))

    @staticmethod
    def truncate_to_string(num, precision=0):
        """Deprecated, todo: remove references from subclasses"""
        if precision > 0:
            parts = ('{0:.%df}' % precision).format(Decimal(num)).split('.')
            decimal_digits = parts[1][:precision].rstrip('0')
            decimal_digits = decimal_digits if len(decimal_digits) else '0'
            return parts[0] + '.' + decimal_digits
        return ('%d' % num)

    @staticmethod
    def uuid22(length=22):
        return '{:0{}x}'.format(random.getrandbits(length * 4), length)

    @staticmethod
    def uuid16(length=16):
        return '{:0{}x}'.format(random.getrandbits(length * 4), length)

    @staticmethod
    def uuid():
        return str(uuid.uuid4())

    @staticmethod
    def uuid5(namespace: str, name):
        return str(uuid.uuid5(uuid.UUID(namespace), name))

    @staticmethod
    def is_dictionary(value: Any):
        return(value is not None) and isinstance(value, dict)

    @staticmethod
    def capitalize(string):  # first character only, rest characters unchanged
        # the native pythonic .capitalize() method lowercases all other characters
        # which is an unwanted behaviour, therefore we use this custom implementation
        # check it yourself: print('foobar'.capitalize(), 'fooBar'.capitalize())
        if string:
            return string[0].upper() + string[1:]
        return string

    @staticmethod
    def strip(string):
        return string.strip()

    @staticmethod
    def keysort(dictionary):
        return dict(sorted(dictionary.items()))

    @staticmethod
    def sort(array):
        return sorted(array)

    @staticmethod
    def extend(*args):
        if not args:
            return {}
        # fast path: the overwhelming majority of call sites (parseTicker/parseTrade/
        # parseOrder/... merging a parsed dict on top of `market`) pass exactly 2 plain
        # dicts; dict-literal unpacking is measurably cheaper here than a loop of .update()
        # note: unlike dict.update(), this only accepts mappings for the second argument,
        # not iterables of key/value pairs - fine for every in-tree call site, but stricter
        # for third-party subclasses that may have relied on the looser dict.update() contract
        arg_type = type(args[0])
        if len(args) == 2 and arg_type is dict:
            return {**args[0], **args[1]}
        # after dropping 3.7 py, we can use result = {}
        result = collections.OrderedDict() if arg_type is collections.OrderedDict else {}
        for arg in args:
            result.update(arg)
        return result

    @staticmethod
    def deep_extend(*args, _all_dicts=False):
        # extra argument is just for internal use, no need to use that in implementations
        result = None
        result_is_dict = False

        for arg in args:
            # if _all_dicts or (arg is not None and arg.__class__ is dict):
            if _all_dicts or isinstance(arg, dict):
                # This is a dict (even if empty) so set the return type.
                if result is None or not result_is_dict:
                    result = {}
                    result_is_dict = True

                # Skip actual merging if dict is empty.
                if not arg:
                    continue

                for key, value in arg.items():
                    current = result.get(key)
                    # if current is not None and current.__class__ is dict and value.__class__ is dict:
                    if isinstance(current, dict) and isinstance(value, dict):
                        result[key] = Exchange.deep_extend(current, value, _all_dicts=True)
                    else:
                        result[key] = value
            else:
                # arg is None or other non-dict.
                result = arg
                result_is_dict = False

        return result

    @staticmethod
    def filter_by(array, key, value=None):
        array = Exchange.to_array(array)
        return [x for x in array if x.get(key) == value]

    @staticmethod
    def filterBy(array, key, value=None):
        return Exchange.filter_by(array, key, value)

    @staticmethod
    def group_by(array, key):
        result = collections.defaultdict(list)
        for entry in Exchange.to_array(array):
            value = entry.get(key)
            if value is not None:
                result[value].append(entry)
        return result

    @staticmethod
    def groupBy(array, key):
        return Exchange.group_by(array, key)

    @staticmethod
    def index_by(array, key):
        result = {}
        if isinstance(array, dict):
            array = dict(sorted(array.items())).values()
        if isinstance(key, int):
            for element in array:
                if key < len(element):
                    k = element[key]
                    if k is not None:
                        result[k] = element
        else:
            for element in array:
                k = element.get(key)
                if k is not None:
                    result[k] = element
        return result

    @staticmethod
    def sort_by(array, key, descending=False, default=0):
        if not isinstance(array, (list, tuple)):
            # a one-shot iterable would be consumed by a failed fast path, leaving nothing for the fallback to re-sort
            array = list(array)
        try:
            # fast path: operator.itemgetter skips the python-level key callback entirely, saving one function call per element
            # a None at the key raises TypeError during sorting (None is not comparable) and falls back to the default substitution below
            return sorted(array, key=itemgetter(key), reverse=descending)
        except TypeError:
            def sort_by_keyfunc(k):
                value = k[key]
                return value if value is not None else default
            return sorted(array, key=sort_by_keyfunc, reverse=descending)

    @staticmethod
    def sort_by_2(array, key1, key2, descending=False):
        if not isinstance(array, (list, tuple)):
            # a one-shot iterable would be consumed by a failed fast path, leaving nothing for the fallback to re-sort
            array = list(array)
        try:
            # fast path: operator.itemgetter skips the python-level key callback entirely, saving one function call per element
            # a None in either key raises TypeError during sorting (None is not comparable) and falls back to the '' substitution below
            return sorted(array, key=itemgetter(key1, key2), reverse=descending)
        except TypeError:
            def sort_by_2_keyfunc(k):
                value1 = k[key1]
                value2 = k[key2]
                return (value1 if value1 is not None else "", value2 if value2 is not None else "")
            return sorted(array, key=sort_by_2_keyfunc, reverse=descending)

    @staticmethod
    def array_concat(a, b):
        return a + b

    @staticmethod
    def in_array(needle, haystack):
        return needle in haystack

    @staticmethod
    def is_empty(obj):

        if obj is None:
            return True

        # skip the strings
        if hasattr(obj, "__len__") and not isinstance(obj, (str, bytes)):
            return len(obj) == 0

        if hasattr(obj, "__dict__"):
            # filter-out private members
            public_vars = [k for k in vars(obj).keys() if not k.startswith('_')]
            return len(public_vars) == 0

        return False

    @staticmethod
    def extract_params(string):
        return Exchange.extract_params_regex.findall(string)

    @staticmethod
    def implode_params(string, params):
        if isinstance(params, dict):
            for key in params:
                if not isinstance(params[key], list):
                    string = string.replace('{' + key + '}', str(params[key]))
        return string

    @staticmethod
    def urlencode(params={}, doseq=False, sort=False):
        newParams = params.copy()
        for key, value in params.items():
            if isinstance(value, bool):
                newParams[key] = 'true' if value else 'false'
        return _urlencode.urlencode(newParams, doseq, quote_via=_urlencode.quote)

    _URLENCODE_WITH_ARRAY_REPEAT_REGEX = re.compile(r'%5B\d*%5D')

    @staticmethod
    def urlencode_with_array_repeat(params={}):
        return Exchange._URLENCODE_WITH_ARRAY_REPEAT_REGEX.sub('', Exchange.urlencode(params, True))

    @staticmethod
    def urlencode_nested(params):
        result = {}

        def _encode_params(params, p_key=None):
            encode_params = {}
            if isinstance(params, dict):
                for key in params:
                    encode_key = '{}[{}]'.format(p_key, key)
                    encode_params[encode_key] = params[key]
            elif isinstance(params, (list, tuple)):
                for offset, value in enumerate(params):
                    encode_key = '{}[{}]'.format(p_key, offset)
                    encode_params[encode_key] = value
            else:
                result[p_key] = params
            for key in encode_params:
                value = encode_params[key]
                _encode_params(value, key)
        if isinstance(params, dict):
            for key in params:
                _encode_params(params[key], key)
        return _urlencode.urlencode(result, safe='[]', quote_via=_urlencode.quote)

    @staticmethod
    def rawencode(params={}, sort=False):
        return _urlencode.unquote(Exchange.urlencode(params))

    @staticmethod
    def encode_uri_component(uri, safe="~()*!.'"):
        return _urlencode.quote(uri, safe=safe)

    @staticmethod
    def omit(d, *args):
        if isinstance(d, dict):
            result = d.copy()
            for arg in args:
                if type(arg) is list:
                    for key in arg:
                        if key in result:
                            del result[key]
                else:
                    if arg in result:
                        del result[arg]
            return result
        return d

    @staticmethod
    def unique(array):
        return list(set(array))

    @staticmethod
    def sum(*args):
        total = 0
        for arg in args:
            if isinstance(arg, (int, float)):
                total += arg
        return total


    @staticmethod
    def aggregate(bidasks):
        ordered = {}
        for price, volume, *_ in bidasks:
            if volume > 0:
                ordered[price] = ordered.get(price, 0) + volume
        return [[price, volume] for price, volume in ordered.items()]


    @staticmethod
    def seconds():
        return int(time.time())

    @staticmethod
    def milliseconds():
        return time.time_ns() // 1_000_000

    @staticmethod
    def microseconds():
        return time.time_ns() // 1_000

    @staticmethod
    def iso8601(timestamp=None):
        if isinstance(timestamp, str):
            # only plain-integer strings are accepted, e.g. '1755432123456' (not '123abc' or '')
            if re.match(r'^[0-9]+$', timestamp) is None:
                return None
            timestamp = int(timestamp)
        elif isinstance(timestamp, bool):
            return None
        elif isinstance(timestamp, float):
            if not math.isfinite(timestamp):
                return None
            timestamp = math.floor(timestamp)
        if not isinstance(timestamp, int) or timestamp < 0 or timestamp > 8640000000000000:
            return None
        try:
            seconds, milliseconds = divmod(timestamp, 1000)
            utc = datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc) + datetime.timedelta(seconds=seconds)
            return f"{utc.year:04d}-{utc.month:02d}-{utc.day:02d}T{utc.hour:02d}:{utc.minute:02d}:{utc.second:02d}.{milliseconds:03d}Z"
        except (TypeError, OverflowError, OSError, ValueError):
            return None

    @staticmethod
    def ymd(timestamp, infix='-', fullYear=True):
        year_format = '%Y' if fullYear else '%y'
        utc_datetime = datetime.datetime.fromtimestamp(int(timestamp // 1000), datetime.timezone.utc)
        return utc_datetime.strftime(year_format + infix + '%m' + infix + '%d')

    @staticmethod
    def yymmdd(timestamp, infix=''):
        return Exchange.ymd(timestamp, infix, False)

    @staticmethod
    def yyyymmdd(timestamp, infix='-'):
        return Exchange.ymd(timestamp, infix, True)

    @staticmethod
    def ymdhms(timestamp, infix=' '):
        utc_datetime = datetime.datetime.fromtimestamp(int(timestamp // 1000), datetime.timezone.utc)
        return utc_datetime.strftime('%Y-%m-%d' + infix + '%H:%M:%S')

    @staticmethod
    def parse_date(timestamp=None):
        if timestamp is None:
            return None
        if not isinstance(timestamp, str):
            return None
        if 'GMT' in timestamp:
            try:
                parsed = parsedate(timestamp)
                if parsed is None:
                    return None
                return calendar.timegm(parsed[:6]) * 1000
            except (TypeError, OverflowError, OSError):
                return None
        return Exchange.parse8601(timestamp)

    _PARSE8601_ISO8601_PATTERN = re.compile(
        r'([0-9]{4})-?([0-9]{2})-?([0-9]{2})(?:T|[\s])?'
        r'([0-9]{2}):?([0-9]{2}):?([0-9]{2})'
        r'(\.[0-9]+)?'
        r'(?:(\+|\-)([0-9]{2})\:?([0-9]{2})|Z)?',
        re.IGNORECASE
    )

    @staticmethod
    def parse8601(timestamp=None):
        if timestamp is None:
            return None
        try:
            match = Exchange._PARSE8601_ISO8601_PATTERN.search(timestamp)
            if match is None:
                return None
            yyyy, mm, dd, h, m, s, ms, sign, hours, minutes = match.groups()
            # Parse milliseconds
            if ms:
                # a fraction may carry more digits than milliseconds, and the offset
                # group only matches when all of them are consumed
                msint = int((ms[1:] + '00')[:3])
            else:
                msint = 0
            # Parse timezone offset
            if sign:
                offset_sign = -1 if sign == '+' else 1
                offset_hours = int(hours) * offset_sign
                offset_minutes = int(minutes) * offset_sign
            else:
                offset_hours = 0
                offset_minutes = 0
            # Build datetime directly
            dt = datetime.datetime(int(yyyy), int(mm), int(dd), int(h), int(m), int(s))
            dt = dt + datetime.timedelta(hours=offset_hours, minutes=offset_minutes)
            return calendar.timegm(dt.utctimetuple()) * 1000 + msint
        except (TypeError, OverflowError, OSError, ValueError):
            return None

    @staticmethod
    def hash(request, algorithm='md5', digest='hex'):
        # fast paths for the common algorithms; hashlib.new() fallback for the rest.
        if algorithm == 'keccak':
            from ccxt.static_dependencies import keccak
            binary = bytes(keccak.SHA3(request))
        elif algorithm == 'md5':
            binary = hashlib.md5(request).digest()
        elif algorithm == 'sha1':
            binary = hashlib.sha1(request).digest()
        elif algorithm == 'sha256':
            binary = hashlib.sha256(request).digest()
        elif algorithm == 'sha384':
            binary = hashlib.sha384(request).digest()
        elif algorithm == 'sha512':
            binary = hashlib.sha512(request).digest()
        else:
            # Fallback for less common algorithms
            binary = hashlib.new(algorithm, request).digest()
        if digest == 'hex':
            return Exchange.binary_to_base16(binary)
        elif digest == 'base64':
            return Exchange.binary_to_base64(binary)
        return binary

    @staticmethod
    def hmac(request, secret, algorithm=hashlib.sha256, digest='hex'):
        h = hmac.new(secret, request, algorithm)
        binary = h.digest()
        if digest == 'hex':
            return Exchange.binary_to_base16(binary)
        elif digest == 'base64':
            return Exchange.binary_to_base64(binary)
        return binary

    @staticmethod
    def string_to_binary(buff: str) -> bytes:
        return buff.encode('utf-8')

    @staticmethod
    def binary_to_string(buff: bytes) -> str:
        return buff.decode('utf-8')

    @staticmethod
    def binary_concat(*args):
        result = bytes()
        for arg in args:
            result = result + arg
        return result

    @staticmethod
    def binary_concat_array(array):
        result = bytes()
        for element in array:
            result = result + element
        return result

    @staticmethod
    def urlencode_base64(s):
        payload = s
        if isinstance(s, str):
            payload64 = Exchange.string_to_base64(s)
            payload = Exchange.base64_to_binary(payload64)
        return base64.urlsafe_b64encode(payload).decode().rstrip('=')

    @staticmethod
    def binary_to_base64(s):
        return Exchange.decode(base64.standard_b64encode(s))

    @staticmethod
    def base64_to_binary(s):
        return base64.standard_b64decode(s)

    @staticmethod
    def string_to_base64(s):
        return Exchange.binary_to_base64(Exchange.encode(s))

    @staticmethod
    def base64_to_string(s):
        return Exchange.decode(base64.b64decode(s))

    @staticmethod
    def jwt(request, secret, algorithm='sha256', is_rsa=False, opts={}):
        algos = {
            'sha256': hashlib.sha256,
            'sha384': hashlib.sha384,
            'sha512': hashlib.sha512,
        }
        alg = ('RS' if is_rsa else 'HS') + algorithm[3:]
        if 'alg' in opts and opts['alg'] is not None:
            alg = opts['alg']
        header_opts = {
            'alg': alg,
            'typ': 'JWT',
        }
        if 'kid' in opts and opts['kid'] is not None:
            header_opts['kid'] = opts['kid']
        if 'nonce' in opts and opts['nonce'] is not None:
            header_opts['nonce'] = opts['nonce']
        header = Exchange.encode(Exchange.json(header_opts))
        encoded_header = Exchange.urlencode_base64(header)
        encoded_data = Exchange.urlencode_base64(Exchange.encode(Exchange.json(request)))
        token = encoded_header + '.' + encoded_data
        algoType = alg[0:2]
        if is_rsa or algoType == 'RS':
            signature = Exchange.base64_to_binary(Exchange.rsa(token, Exchange.decode(secret), algorithm))
        elif algoType == 'ES':
            rawSignature = Exchange.ecdsa(token, secret, 'p256', algorithm)
            signature = Exchange.base16_to_binary(rawSignature['r'].rjust(64, "0") + rawSignature['s'].rjust(64, "0"))
        elif algoType == 'Ed':
            signature = Exchange.eddsa(token.encode('utf-8'), secret, 'ed25519', True)
            # here the signature is already a urlencoded base64-encoded string
            return token + '.' + signature
        else:
            signature = Exchange.hmac(Exchange.encode(token), secret, algos[algorithm], 'binary')
        return token + '.' + Exchange.urlencode_base64(signature)

    @staticmethod
    def rsa(request, secret, alg='sha256', padding_mode='pkcs1'):
        algorithms = {
            "sha256": hashes.SHA256(),
            "sha384": hashes.SHA384(),
            "sha512": hashes.SHA512(),
        }
        algorithm = algorithms[alg]
        priv_key = load_pem_private_key(Exchange.encode(secret), None, backends.default_backend())
        if padding_mode == 'pss':
            pad = padding.PSS(mgf=padding.MGF1(algorithm), salt_length=padding.PSS.DIGEST_LENGTH)
        else:
            pad = padding.PKCS1v15()
        return Exchange.binary_to_base64(priv_key.sign(Exchange.encode(request), pad, algorithm))

    @staticmethod
    def decrypt_private_key(encryption_priv_key, encryption_secret):
        # RSA PKCS#1 v1.5 decryption of a base64-encoded ciphertext with a PEM RSA private key,
        # same as node's crypto.privateDecrypt({ key, padding: RSA_PKCS1_PADDING }, base64.decode(secret))
        priv_key = load_pem_private_key(Exchange.encode(encryption_priv_key), None, backends.default_backend())
        return priv_key.decrypt(base64.b64decode(encryption_secret), padding.PKCS1v15())

    @staticmethod
    def eth_abi_encode(types, args):
        from ccxt.static_dependencies import ethabi
        return ethabi.encode(types, args)

    @staticmethod
    def eth_encode_structured_data(domain, messageTypes, message):
        from ccxt.static_dependencies import ethabi
        encodedData = ethabi.encode_typed_data(domain, messageTypes, message)
        return b"\x19\x01" + encodedData.header + encodedData.body

    @staticmethod
    def secp256k1_uncompressed_public_key(private_key_bytes):
        try:
            import coincurve
        # returns the 64-byte uncompressed public key (X || Y), no 0x04 prefix
            return coincurve.PrivateKey(private_key_bytes).public_key.format(compressed=False)[1:]
        except ImportError:
            pass
        private_value = int.from_bytes(private_key_bytes, 'big')
        public_key = ec.derive_private_key(private_value, ec.SECP256K1()).public_key()
        return public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)[1:]

    @staticmethod
    def eth_get_address_from_private_key(private_key):
        # method returns the Ethereum address from a "0x"-prefixed private key
        # Remove "0x" prefix if present
        clean_private_key = Exchange.remove0x_prefix(private_key)
        # Build secp256k1 private key from raw 32-byte hex
        private_key_bytes = bytes.fromhex(clean_private_key)
        # 64-byte uncompressed public key (X || Y), no 0x04 prefix
        public_key_bytes = Exchange.secp256k1_uncompressed_public_key(private_key_bytes)
        # Hash the public key with Keccak256
        from ccxt.static_dependencies import keccak
        address_bytes = keccak.SHA3(public_key_bytes)[-20:]
        # Convert to hex and add 0x prefix
        address_hex = '0x' + address_bytes.hex()
        return address_hex

    @staticmethod
    def retrieve_stark_account (signature, accountClassHash, accountProxyClassHash):
        from ccxt.static_dependencies.starknet.ccxt_utils import get_private_key_from_eth_signature
        from ccxt.static_dependencies.starknet.hash.utils import private_to_stark_key
        privateKey = get_private_key_from_eth_signature(signature)
        publicKey = private_to_stark_key(privateKey)
        calldata = [
            int(accountClassHash, 16),
            Exchange.extended_starknet_get_selector_from_name("initialize"),
            2,
            publicKey,
            0,
        ]

        from ccxt.static_dependencies.starknet.hash.address import compute_address
        address = compute_address(
            class_hash=int(accountProxyClassHash, 16),
            constructor_calldata=calldata,
            salt=publicKey,
        )
        return {
            'privateKey': privateKey,
            'publicKey': hex(publicKey),
            'address': hex(address)
        }

    @staticmethod
    def starknet_encode_structured_data (domain, messageTypes, messageData, address):
        from ccxt.static_dependencies.starknet.utils.typed_data import TypedData as TypedDataDataclass
        types = list(messageTypes.keys())
        if len(types) > 1:
            raise NotSupported('starknetEncodeStructuredData only support single type')

        request = {
            'domain': domain,
            'primaryType': types[0],
            'types': Exchange.extend({
                'StarkNetDomain': [
                    {'name': "name", 'type': "felt"},
                    {'name': "chainId", 'type': "felt"},
                    {'name': "version", 'type': "felt"},
                ],
            }, messageTypes),
            'message': messageData,
        }
        typedDataClass = TypedDataDataclass.from_dict(request)
        msgHash = typedDataClass.message_hash(int(address, 16))
        return msgHash

    @staticmethod
    def starknet_sign (msg_hash, pri):
        # // TODO: unify to ecdsa
        from ccxt.static_dependencies.starknet.hash.utils import message_signature
        if isinstance(pri, str):
            pri = int(pri, 16)
        r, s = message_signature(msg_hash, pri)
        return Exchange.json([hex(r), hex(s)])

    @staticmethod
    def extended_starknet_sign (msg_hash, pri):
        from ccxt.static_dependencies.starknet.hash.utils import message_signature
        if isinstance(msg_hash, str):
            msg_hash = int(msg_hash, 0)
        if isinstance(pri, str):
            pri = int(pri, 16)
        r, s = message_signature(msg_hash, pri)
        return Exchange.json([hex(r), hex(s)])

    @staticmethod
    def extended_starknet_get_selector_from_name (name):
        from ccxt.static_dependencies.starknet.hash.selector import get_selector_from_name
        return get_selector_from_name(name)

    @staticmethod
    def extended_starknet_compute_poseidon_hash_on_elements (data):
        values = [int(x, 0) if isinstance(x, str) else int(x) for x in data]
        from ccxt.static_dependencies.starknet.hash.poseidon import poseidon_hash_many
        return hex(poseidon_hash_many(values))

    @staticmethod
    def packb(o):
        from ccxt.base.msgpack import packb
        return packb(o)

    @staticmethod
    def int_to_base16(num):
        return "%0.2X" % num

    @staticmethod
    def random_bytes(length):
        return format(random.getrandbits(length * 8), 'x')

    # curve group orders, needed for canonical (low-s) signatures and for
    # computing the recovery id without any hand-rolled elliptic curve math
    ecdsa_curves = {
        'p192': [ec.SECP192R1, 0xffffffffffffffffffffffff99def836146bc9b1b4d22831],
        'p224': [ec.SECP224R1, 0xffffffffffffffffffffffffffff16a2e0b8f03e13dd29455c5c2a3d],
        'p256': [ec.SECP256R1, 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551],
        'p384': [ec.SECP384R1, 0xffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf581a0db248b0a77aecec196accc52973],
        'p521': [ec.SECP521R1, 0x01fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffa51868783bf2f966b7fcc0148f709a5d03bb5c9b8899c47aebb6fb71e91386409],
        'secp256k1': [ec.SECP256K1, 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141],
    }

    ecdsa_prehashed_algorithms = {
        20: hashes.SHA1,
        28: hashes.SHA224,
        32: hashes.SHA256,
        48: hashes.SHA384,
        64: hashes.SHA512,
    }

    @staticmethod
    def ecdsa(request, secret, algorithm='p256', hash=None, fixed_length=False):
        """
        Deterministic (RFC 6979) ECDSA signing using coincurve for SECP256K1
        and the cryptography library for the NIST curves.
        Args:
            request: The message to sign
            secret: The private key (hex string or PEM format)
            algorithm: The elliptic curve algorithm ('p192', 'p224', 'p256', 'p384', 'p521', 'secp256k1')
            hash: The hash function to use (when None, the request is treated as a hex-encoded digest)
            fixed_length: Kept for backwards compatibility, signatures are always fixed length
        Returns:
            dict: {'r': r_value, 's': s_value, 'v': v_value}
        Note:
            If coincurve is not available or fails for SECP256K1, the method automatically
            falls back to the cryptography implementation.
        """
        # your welcome - frosty00
        if algorithm not in Exchange.ecdsa_curves:
            raise ArgumentsRequired(algorithm + ' is not a supported algorithm')
        # Use coincurve for SECP256K1 if available
        if algorithm == 'secp256k1':
            try:
                return Exchange._ecdsa_secp256k1_coincurve(request, secret, hash, fixed_length)
            except Exception:
                # If coincurve fails, fall back to the cryptography implementation
                pass
        curve_class, order = Exchange.ecdsa_curves[algorithm]
        encoded_request = Exchange.encode(request)
        if hash is not None:
            digest = Exchange.hash(encoded_request, hash, 'binary')
        else:
            digest = base64.b16decode(encoded_request, casefold=True)
        if isinstance(secret, str):
            secret = Exchange.encode(secret)
        if secret.find(b'-----BEGIN') > -1:
            key = load_pem_private_key(secret, None, backends.default_backend())
        else:
            private_value = int.from_bytes(base64.b16decode(secret, casefold=True), 'big')
            key = ec.derive_private_key(private_value, curve_class())
        digest_length = len(digest)
        if digest_length not in Exchange.ecdsa_prehashed_algorithms:
            raise ArgumentsRequired('unsupported digest length: ' + str(digest_length))
        prehashed = Prehashed(Exchange.ecdsa_prehashed_algorithms[digest_length]())
        der_signature = key.sign(digest, ec.ECDSA(prehashed, deterministic_signing=True))
        r_int, s_int = decode_dss_signature(der_signature)
        # left-truncate the digest to the bit length of the curve order (FIPS 186-4)
        e = int.from_bytes(digest, 'big')
        excess_bits = digest_length * 8 - order.bit_length()
        if excess_bits > 0:
            e >>= excess_bits
        # recover v without any hand-written curve arithmetic:
        # k = s^-1 * (e + r * d) mod n, then R = k * G
        d = key.private_numbers().private_value
        k = (pow(s_int, order - 2, order) * (e + r_int * d)) % order  # order is prime, Fermat inverse
        r_point = ec.derive_private_key(k, curve_class()).public_key().public_numbers()
        v = (r_point.y & 1) | (0 if (r_point.x % order) == r_int else 2)
        # canonicalize to the low-s form
        if s_int > order // 2:
            s_int = order - s_int
            v ^= 1
        hex_length = 2 * ((1 + len('%x' % order)) // 2)
        return {
            'r': ('%0' + str(hex_length) + 'x') % r_int,
            's': ('%0' + str(hex_length) + 'x') % s_int,
            'v': v,
        }


    @staticmethod
    def _ecdsa_secp256k1_coincurve(request, secret, hash=None, fixed_length=False):
        """
        Use coincurve library for SECP256K1 ECDSA signing.
        This method provides faster SECP256K1 signing using the coincurve library,
        which is a Python binding to libsecp256k1. This implementation produces
        deterministic signatures (RFC 6979) using coincurve's sign_recoverable method.
        Args:
            request: The message to sign
            secret: The private key (hex string or PEM format)
            hash: The hash function to use
            fixed_length: Not used in coincurve implementation (signatures are always fixed length)
        Returns:
            dict: {'r': r_value, 's': s_value, 'v': v_value}
        Raises:
            ArgumentsRequired: If coincurve library is not available
        """
        encoded_request = Exchange.encode(request)
        if hash is not None:
            digest = Exchange.hash(encoded_request, hash, 'binary')
        else:
            digest = base64.b16decode(encoded_request, casefold=True)
        if isinstance(secret, str):
            secret = Exchange.encode(secret)
        # Handle PEM format
        if secret.find(b'-----BEGIN EC PRIVATE KEY-----') > -1:
            secret = base64.b16decode(secret.replace(b'-----BEGIN EC PRIVATE KEY-----', b'').replace(b'-----END EC PRIVATE KEY-----', b'').replace(b'\n', b'').replace(b'\r', b''), casefold=True)
        else:
            # Assume hex format
            secret = base64.b16decode(secret, casefold=True)
        # Create coincurve PrivateKey
        import coincurve
        private_key = coincurve.PrivateKey(secret)
        # Sign the digest using sign_recoverable which produces deterministic signatures (RFC 6979)
        # The signature format is: 32 bytes r + 32 bytes s + 1 byte recovery_id (v)
        signature = private_key.sign_recoverable(digest, hasher=None)
        # Extract r, s, and v from the recoverable signature (65 bytes total)
        r_binary = signature[:32]
        s_binary = signature[32:64]
        v = signature[64]
        # Convert to hex strings
        r = Exchange.decode(base64.b16encode(r_binary)).lower()
        s = Exchange.decode(base64.b16encode(s_binary)).lower()
        return {
            'r': r,
            's': s,
            'v': v,
        }

    def binary_to_urlencoded_base64(data: bytes) -> str:
        encoded = base64.urlsafe_b64encode(data).decode("utf-8")
        return encoded.rstrip("=")

    @staticmethod
    def eddsa(request, secret, curve='ed25519', url_encode=False):
        if isinstance(secret, str):
            secret = Exchange.encode(secret)
        private_key = ed25519.Ed25519PrivateKey.from_private_bytes(secret) if len(secret) == 32 else load_pem_private_key(secret, None)
        signature = private_key.sign(request)
        if url_encode:
            return Exchange.binary_to_urlencoded_base64(signature)

        return Exchange.binary_to_base64(signature)

    @staticmethod
    def json(data, params=None):
        return json_dumps(data)

    @staticmethod
    def is_json_encoded_object(input):
        try:
            return (isinstance(input, str) and ((input[0] == '{') or (input[0] == '[')))
        except Exception:
            return False

    @staticmethod
    def encode(string):
        return string.encode('utf-8')

    @staticmethod
    def decode(string):
        return string.decode('utf-8')

    @staticmethod
    def to_array(value):
        return list(value.values()) if type(value) is dict else value

    def get_ccxt_version(self):
        """returns the version of the ccxt library, e.g. "4.5.54" """
        return __version__

    def precision_from_string(self, str):
        # support string formats like '1e-4'
        if 'e' in str or 'E' in str:
            # Find the exponent part after e/E
            idx = str.find('e')
            if idx == -1:
                idx = str.find('E')
            return -int(str[idx + 1:])
        # default strings like '0.0001'
        dot_idx = str.find('.')
        if dot_idx == -1:
            return 0
        # Strip trailing zeros and count decimal places
        decimal_part = str[dot_idx + 1:].rstrip('0')
        return len(decimal_part)

    def map_to_safe_map(self, dictionary):
        return dictionary  # wrapper for go

    def safe_map_to_map(self, dictionary):
        return dictionary  # wrapper for go

    def load_markets(self, reload=False, params={}):
        """
        Loads and prepares the markets for trading.

        Args:
            reload (bool): If True, the markets will be reloaded from the exchange.
            params (dict): Additional exchange-specific parameters for the request.

        Returns:
            dict: A dictionary of markets.

        Raises:
            Exception: If the markets cannot be loaded or prepared.

        Notes:
            It ensures that the markets are only loaded once, even if called multiple times.
            If the markets are already loaded and `reload` is False or not provided, it returns the existing markets.
            If a reload is in progress, it waits for completion before returning.
            If an error occurs during loading or preparation, an exception is raised.
        """
        if not reload:
            if self.markets:
                if not self.markets_by_id:
                    return self.set_markets(self.markets)
                return self.markets
        currencies = None
        if self.has['fetchCurrencies'] is True:
            currencies = self.fetch_currencies()
            self.options['cachedCurrencies'] = currencies
        markets = self.fetch_markets(params)
        if 'cachedCurrencies' in self.options:
            del self.options['cachedCurrencies']
        return self.set_markets(markets, currencies)

    def fetch_markets(self, params={}):
        # markets are returned as a list
        # currencies are returned as a dict
        # this is for historical reasons
        # and may be changed for consistency later
        return self.to_array(self.markets)

    def fetch_currencies(self, params={}):
        # markets are returned as a list
        # currencies are returned as a dict
        # this is for historical reasons
        # and may be changed for consistency later
        return self.currencies

    def fetch_fees(self):
        trading = {}
        funding = {}
        if self.has['fetchTradingFees']:
            trading = self.fetch_trading_fees()
        if self.has['fetchFundingFees']:
            funding = self.fetch_funding_fees()
        return {
            'trading': trading,
            'funding': funding,
        }

    @staticmethod
    def parse_timeframe(timeframe):
        amount = int(timeframe[0:-1])
        unit = timeframe[-1]
        if 'y' == unit:
            scale = 31536000  # 60 * 60 * 24 * 365
        elif 'M' == unit:
            scale = 2592000  # 60 * 60 * 24 * 30
        elif 'w' == unit:
            scale = 604800  # 60 * 60 * 24 * 7
        elif 'd' == unit:
            scale = 86400  # 60 * 60 * 24
        elif 'h' == unit:
            scale = 3600  # 60 * 60
        elif 'm' == unit:
            scale = 60
        elif 's' == unit:
            scale = 1
        else:
            raise NotSupported('timeframe unit {} is not supported'.format(unit))
        return amount * scale

    @staticmethod
    def round_timeframe(timeframe, timestamp, direction=ROUND_DOWN):
        try:
            amount = float(timeframe[:-1])
        except ValueError:
            amount = 0
        unit = timeframe[-1] if len(timeframe) else ''
        is_integer_amount = amount == int(amount)
        if unit in ('w', 'M', 'y') and amount >= 1 and is_integer_amount:
            amount = int(amount)
            date = datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc) + datetime.timedelta(milliseconds=timestamp)
            if unit == 'w':
                monday = date - datetime.timedelta(days=date.weekday(), hours=date.hour, minutes=date.minute, seconds=date.second, microseconds=date.microsecond)
                epoch_monday = datetime.datetime(1970, 1, 5, tzinfo=datetime.timezone.utc)
                weeks_since_epoch_monday = (monday - epoch_monday).days // 7
                rounded = epoch_monday + datetime.timedelta(weeks=(weeks_since_epoch_monday // amount) * amount)
                if direction == ROUND_UP:
                    rounded += datetime.timedelta(weeks=amount)
            elif unit == 'M':
                months_since_year_zero = date.year * 12 + date.month - 1
                rounded_months = (months_since_year_zero // amount) * amount
                year = rounded_months // 12
                month = rounded_months % 12 + 1
                rounded = datetime.datetime(year, month, 1, tzinfo=datetime.timezone.utc)
                if direction == ROUND_UP:
                    month = month + amount
                    year = year + (month - 1) // 12
                    month = (month - 1) % 12 + 1
                    rounded = datetime.datetime(year, month, 1, tzinfo=datetime.timezone.utc)
            else:
                year = (date.year // amount) * amount
                rounded = datetime.datetime(year, 1, 1, tzinfo=datetime.timezone.utc)
                if direction == ROUND_UP:
                    rounded = rounded.replace(year=year + amount)
            return int(rounded.timestamp() * 1000)
        ms = Exchange.parse_timeframe(timeframe) * 1000
        # Get offset based on timeframe in milliseconds
        offset = timestamp % ms
        return timestamp - offset + (ms if direction == ROUND_UP else 0)

    def check_required_dependencies(self):
        pass

    @staticmethod
    def remove0x_prefix(value):
        if value[:2] == '0x':
            return value[2:]
        return value

    @staticmethod
    def totp(key):
        def hex_to_dec(n):
            return int(n, base=16)

        def base32_to_bytes(n):
            missing_padding = len(n) % 8
            padding = 8 - missing_padding if missing_padding > 0 else 0
            padded = n.upper() + ('=' * padding)
            return base64.b32decode(padded)  # throws an error if the key is invalid

        epoch = int(time.time()) // 30
        hmac_res = Exchange.hmac(epoch.to_bytes(8, 'big'), base32_to_bytes(key.replace(' ', '')), hashlib.sha1, 'hex')
        offset = hex_to_dec(hmac_res[-1]) * 2
        otp = str(hex_to_dec(hmac_res[offset: offset + 8]) & 0x7fffffff)
        return otp[-6:]

    @staticmethod
    def number_to_be(n, size):
        return int(n).to_bytes(size, 'big')

    @staticmethod
    def base16_to_binary(s):
        return base64.b16decode(s, True)

    @staticmethod
    def binary_to_base16(s):
        return Exchange.decode(base64.b16encode(s)).lower()

    def sleep(self, milliseconds):
        return time.sleep(milliseconds / 1000)

    @staticmethod
    def base58_to_binary(s):
        """encodes a base58 string to as a big endian integer"""
        if Exchange.base58_decoder is None:
            Exchange.base58_decoder = {}
            Exchange.base58_encoder = {}
            for i, c in enumerate(Exchange.base58_alphabet):
                Exchange.base58_decoder[c] = i
                Exchange.base58_encoder[i] = c
        result = 0
        for i in range(len(s)):
            result *= 58
            result += Exchange.base58_decoder[s[i]]
        return result.to_bytes((result.bit_length() + 7) // 8, 'big')

    @staticmethod
    def binary_to_base58(b):
        if Exchange.base58_encoder is None:
            Exchange.base58_decoder = {}
            Exchange.base58_encoder = {}
            for i, c in enumerate(Exchange.base58_alphabet):
                Exchange.base58_decoder[c] = i
                Exchange.base58_encoder[i] = c
        result = 0
        # undo decimal_to_bytes
        for byte in b:
            result *= 0x100
            result += byte
        string = []
        while result > 0:
            result, next_character = divmod(result, 58)
            string.append(Exchange.base58_encoder[next_character])
        string.reverse()
        return ''.join(string)

    def parse_number(self, value, default=None):
        if value is None:
            return default
        else:
            try:
                return self.number(value)
            except Exception:
                return default

    def omit_zero(self, string_number):
        try:
            if string_number is None or string_number == '':
                return None
            if float(string_number) == 0:
                return None
            return string_number
        except Exception:
            return string_number

    def check_order_arguments(self, market, type, side, amount, price, params):
        if price is None:
            if type == 'limit':
                raise ArgumentsRequired(self.id + ' create_order() requires a price argument for a limit order')
        if amount <= 0:
            raise InvalidOrder(self.id + ' create_order() amount should be above 0')

    def handle_http_status_code(self, code, reason, url, method, body):
        codeAsString = str(code)
        if codeAsString in self.httpExceptions:
            ErrorClass = self.httpExceptions[codeAsString]
            raise ErrorClass(self.id + ' ' + method + ' ' + url + ' ' + codeAsString + ' ' + reason + ' ' + body)

    @staticmethod
    def crc32(string, signed=False):
        unsigned = binascii.crc32(string.encode('utf8'))
        if signed and (unsigned >= 0x80000000):
            return unsigned - 0x100000000
        else:
            return unsigned

    def clone(self, obj):
        return obj if isinstance(obj, list) else self.extend(obj)

    def convert_to_big_int(self, value):
        return int(value, 16) if isinstance(value, str) and value.startswith('0x') else int(value) if isinstance(value, str) else value

    def string_to_chars_array(self, value):
        return list(value)

    def value_is_defined(self, value):
        return value is not None

    def array_slice(self, array, first, second=None):
        return array[first:second] if second is not None else array[first:]

    def get_property(self, obj, property, defaultValue=None):
        return getattr(obj, property) if hasattr(obj, property) else defaultValue

    def set_property(self, obj, property, value):
        setattr(obj, property, value)

    def exception_message(self, exc, include_stack=True):
        from traceback import format_exception
        message = '[' + type(exc).__name__ + '] ' + (str(exc) if include_stack else "".join(format_exception(type(exc), exc, exc.__traceback__, limit=6)))
        length = min(100000, len(message))
        return message[0:length]

    def un_camel_case(self, str):
        return re.sub('(?!^)([A-Z]+)', r'_\1', str).lower()

    def fix_stringified_json_members(self, content):
        # when stringified json has members with their values also stringified, like:
        # '{"code":0, "data":{"order":{"orderId":1742968678528512345,"symbol":"BTC-USDT", "takeProfit":"{\"type\":\"TAKE_PROFIT\",\"stopPrice\":43320.1}","reduceOnly":false}}}'
        # we can fix with below manipulations
        # @ts-ignore
        modifiedContent = content.replace('\\', '')
        modifiedContent = modifiedContent.replace('"{', '{')
        modifiedContent = modifiedContent.replace('}"', '}')
        return modifiedContent

    def extend_exchange_options(self, newOptions):
        self.options = self.extend(self.options, newOptions)

    def create_safe_dictionary(self, isWs=False):
        return {}

    def convert_to_safe_dictionary(self, dictionary):
        return dictionary

    def read_dh_param(self, path):
        # reads a PEM-encoded DH parameters file (DER SEQUENCE { INTEGER prime, INTEGER generator }) and returns the prime as a hex string
        pem = self.read_file(path)
        if pem is None:
            raise ExchangeError(self.id + ' readDhParam() could not read the DH_param file: ' + str(path))
        der = base64.b64decode(re.sub(r'-----[^-]+-----|\s', '', pem))
        pos = 0

        def read_byte():
            nonlocal pos
            if pos >= len(der):
                raise ExchangeError(self.id + ' readDhParam() unexpected end of the DH_param file')
            byte = der[pos]
            pos += 1
            return byte

        def read_len():
            length = read_byte()
            if length & 0x80:
                n = length & 0x7f
                length = 0
                for _ in range(n):
                    length = (length << 8) | read_byte()
            return length

        def read_int():
            nonlocal pos
            if read_byte() != 0x02:
                raise ExchangeError(self.id + ' readDhParam() expected INTEGER while reading DH_param file')
            length = read_len()
            hex_value = der[pos:pos + length].hex()
            pos += length
            return hex_value[2:] if hex_value.startswith('00') else hex_value  # strip sign byte

        if read_byte() != 0x30:
            raise ExchangeError(self.id + ' readDhParam() expected SEQUENCE while reading DH_param file')
        read_len()
        prime = read_int()
        read_int()  # generator
        return prime

    def mod_pow(self, base, exponent, modulus):
        return pow(self.convert_to_big_int(base), self.convert_to_big_int(exponent), self.convert_to_big_int(modulus))

    def big_to_bytes(self, value):
        # big-endian two's complement bytes, same as java's BigInteger.toByteArray () expected by IBKR
        hex_value = format(self.convert_to_big_int(value), 'x')
        if (len(hex_value) % 2) == 1:
            hex_value = '0' + hex_value
        if int(hex_value[0], 16) >= 8:
            hex_value = '00' + hex_value  # prepend the sign byte
        return bytes.fromhex(hex_value)

    def check_option_string(self, methodName, optionName, value):
        # the statically typed ports throw on a present non-string value; here it passes through unchanged
        return value

    def check_option_bool(self, methodName, optionName, value):
        # "true"/"false" strings and 1/0 numbers read as booleans; any other present non-boolean throws BadRequest
        if value is None or isinstance(value, bool):
            return value
        if value == 'true' or (isinstance(value, (int, float)) and value == 1):
            return True
        if value == 'false' or (isinstance(value, (int, float)) and value == 0):
            return False
        label = 'exchange-wide' if methodName is None else methodName + '()'
        raise BadRequest(self.id + ' ' + label + ' option ' + str(optionName) + ' must be a boolean')

    def check_option_integer(self, methodName, optionName, value):
        # the statically typed ports throw on a present value that is not an integral number; here it passes through unchanged
        return value

    def rand_number(self, size):
        return int(''.join([str(random.randint(0, 9)) for _ in range(size)]))

    def close(self, clean_instance_data=False):
        # a derived exchange stops its own background loops here (e.g. scheduled keep-alive requests)
        self.before_close()
        # ##### language-specific cleanup of REST resources #####
        # [REST]
        if clean_instance_data:
            self.clean_rest_data()
        if self.session:
            try:
                self.session.close()
            except Exception as e:
                pass

    def binary_length(self, binary):
        return len(binary)

    def get_zk_contract_signature_obj(self, seeds: str, params={}):
        try:
            import apexpro.zklink_sdk as zklink_sdk
        except ImportError:
            raise Exception('zklink_sdk is not installed, please do pip3 install apexomni-arm or apexomni-x86-mac or apexomni-x86-windows-linux')

        slotId = self.safe_string(params, 'slotId')
        nonceInt = int(self.remove0x_prefix(self.hash(self.encode(slotId), 'sha256', 'hex')), 16)

        maxUint64 = 18446744073709551615
        maxUint32 = 4294967295

        slotId = (nonceInt % maxUint64) / maxUint32
        nonce = nonceInt % maxUint32
        accountId = int(self.safe_string(params, 'accountId'), 10) % maxUint32

        priceStr = (Decimal(self.safe_string(params, 'price')) * Decimal(10) ** Decimal('18')).quantize(Decimal(0), rounding='ROUND_DOWN')
        sizeStr = (Decimal(self.safe_string(params, 'size')) * Decimal(10) ** Decimal('18')).quantize(Decimal(0), rounding='ROUND_DOWN')

        takerFeeRateStr = (Decimal(self.safe_string(params, 'takerFeeRate')) * Decimal(10000)).quantize(Decimal(0), rounding='ROUND_UP')
        makerFeeRateStr = (Decimal(self.safe_string(params, 'makerFeeRate')) * Decimal(10000)).quantize(Decimal(0), rounding='ROUND_UP')

        builder = zklink_sdk.ContractBuilder(
            int(accountId), int(0), int(slotId), int(nonce), int(self.safe_number(params, 'pairId')),
            sizeStr.__str__(), priceStr.__str__(), self.safe_string(params, 'direction') == "BUY",
            int(takerFeeRateStr), int(makerFeeRateStr), False)


        tx = zklink_sdk.Contract(builder)
        seedsByte = bytes.fromhex(seeds.removeprefix('0x'))
        signerSeed = zklink_sdk.ZkLinkSigner().new_from_seed(seedsByte)
        auth_data = signerSeed.sign_musig(tx.get_bytes())
        signature = auth_data.signature
        return signature

    def get_zk_transfer_signature_obj(self, seeds: str, params={}):
        try:
            import apexpro.zklink_sdk as zklink_sdk
        except ImportError:
            raise Exception('zklink_sdk is not installed, please do pip3 install apexomni-arm or apexomni-x86-mac or apexomni-x86-windows-linux')

        nonce = self.safe_string(params, 'nonce', '0')
        if self.safe_bool(params, 'isContract'):
            formattedUint32 = '4294967295'
            formattedNonce = int(self.remove0x_prefix(self.hash(self.encode(nonce), 'sha256', 'hex')), 16)
            nonce = Precise.string_mod(str(formattedNonce), formattedUint32)

        tx_builder = zklink_sdk.TransferBuilder(
            int(self.safe_number(params, 'zkAccountId', 0)),
            self.safe_string(params, 'receiverAddress'),
            int(self.safe_number(params, 'subAccountId', 0)),
            int(self.safe_number(params, 'receiverSubAccountId', 0)),
            int(self.safe_number(params, 'tokenId', 0)),
            self.safe_string(params, 'amount', '0'),
            self.safe_string(params, 'fee', '0'),
            self.parse_to_int(nonce),
            int(self.safe_number(params, 'timestampSeconds', 0))
        )

        tx = zklink_sdk.Transfer(tx_builder)
        seedsByte = bytes.fromhex(seeds.removeprefix('0x'))
        signerSeed = zklink_sdk.ZkLinkSigner().new_from_seed(seedsByte)
        auth_data = signerSeed.sign_musig(tx.get_bytes())
        signature = auth_data.signature
        return signature

    def is_binary_message(self, message):
        return isinstance(message, bytes) or isinstance(message, bytearray)

    def retrieve_dydx_credentials(self, privateKey):
        try:
            import coincurve
        except ImportError:
            raise NotSupported(self.id + ' retrieve_dydx_credentials() requires the coincurve library, please install it with `pip install coincurve`')
        clean_private_key = Exchange.remove0x_prefix(privateKey)
        private_key_bytes = bytes.fromhex(clean_private_key)
        private_key_obj = coincurve.PrivateKey(private_key_bytes)
        public_key_bytes = private_key_obj.public_key.format(compressed=True)
        return {
            'privateKey': private_key_bytes,
            'publicKey': public_key_bytes,
        }

    def load_dydx_protos(self):
        return

    def to_dydx_long(self, num):
        return num

    def encode_dydx_tx_for_simulation(self, message, memo, sequence, publicKey):
        try:
            from ccxt.static_dependencies.dydx_v4_client.cosmos.tx.signing.v1beta1.signing_pb2 import SignMode
            from ccxt.static_dependencies.dydx_v4_client.cosmos.tx.v1beta1.tx_pb2 import (
                AuthInfo,
                ModeInfo,
                SignerInfo,
                Tx,
                TxBody,
            )
            from ccxt.static_dependencies.dydx_v4_client.registry import (
                encode_as_any,
            )
        except ImportError:
            raise NotSupported(self.id + ' requires protobuf and pycryptodome to encode messages, please install it with `pip install "protobuf==5.29.5"` and `pycryptodome==3.18.0`')
        messages = [
            encode_as_any(
                message,
            )
        ]
        body = TxBody(
            messages=messages,
            memo=memo,
        )
        auth_info = AuthInfo(
            signer_infos=[
                SignerInfo(
                    public_key=encode_as_any({
                        'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                        'value': publicKey,
                    }),
                    sequence=self.parse_to_int(sequence),
                    mode_info=ModeInfo(single=ModeInfo.Single(mode=SignMode.SIGN_MODE_UNSPECIFIED))
                )
            ],
            fee={},
        )
        tx = Tx(body=body, auth_info=auth_info, signatures=[b''])
        return self.binary_to_base64(tx.SerializeToString())

    def encode_dydx_tx_for_signing(self, message, memo, chainId, account, authenticators, fee=None):
        try:
            from ccxt.static_dependencies.dydx_v4_client.cosmos.tx.signing.v1beta1.signing_pb2 import SignMode
            from ccxt.static_dependencies.dydx_v4_client.cosmos.tx.v1beta1.tx_pb2 import (
                AuthInfo,
                Fee,
                ModeInfo,
                SignDoc,
                SignerInfo,
                TxBody,
            )
            from ccxt.static_dependencies.dydx_v4_client.registry import (
                encode_as_any,
            )
        except ImportError:
            raise NotSupported(self.id + ' requires protobuf to encode messages, please install it with `pip install "protobuf==5.29.5"`')
        if fee is None:
            fee = {
                'amount': [],
                'gasLimit': 1000000,
            }
        non_critical_extension_options = []
        if authenticators is not None:
            non_critical_extension_options.append(encode_as_any({
                'typeUrl': '/dydxprotocol.accountplus.TxExtension',
                'value': {
                    'selected_authenticators': authenticators
                }
            }))
        messages = [
            encode_as_any(
                message
            )
        ]
        sequence = self.milliseconds()
        body = TxBody(
            messages=messages,
            memo=memo,
            non_critical_extension_options=non_critical_extension_options,
        )
        auth_info = AuthInfo(
            signer_infos=[
                SignerInfo(
                    public_key=encode_as_any({
                        'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                        'value': account['pub_key'],
                    }),
                    sequence=self.parse_to_int(sequence),
                    mode_info=ModeInfo(single=ModeInfo.Single(mode=SignMode.SIGN_MODE_DIRECT))
                )
            ],
            fee=Fee(amount=fee['amount'], gas_limit=fee['gasLimit']),
        )
        signDoc = SignDoc(
            account_number=self.parse_to_int(account['account_number']),
            auth_info_bytes=auth_info.SerializeToString(),
            body_bytes=body.SerializeToString(),
            chain_id=chainId,
        )
        signingHash = self.hash(signDoc.SerializeToString(), 'sha256', 'hex')
        return [signingHash, signDoc]

    def encode_dydx_tx_raw(self, signDoc, signature):
        try:
            from ccxt.static_dependencies.dydx_v4_client.cosmos.tx.v1beta1.tx_pb2 import (
                TxRaw,
            )
        except ImportError:
            raise NotSupported(self.id + ' requires protobuf to encode messages, please install it with `pip install "protobuf==5.29.5"`')
        tx = TxRaw(
            auth_info_bytes=signDoc.auth_info_bytes,
            body_bytes=signDoc.body_bytes,
            signatures=[self.base16ToBinary(signature)],
        )
        return '0x' + self.binary_to_base16(tx.SerializeToString())

    def lock_id(self):
        return None

    def unlock_id(self):
        return None

    def lock_last_nonce(self):
        return None

    def unlock_last_nonce(self):
        return None

    def load_lighter_library(self, path, chainId, privateKey, apiKeyIndex, accountIndex, createClient):
        return self.load_lighter_library_helper(path, chainId, privateKey, apiKeyIndex, accountIndex, createClient)

    def load_lighter_library_helper(self, path, chainId, privateKey, apiKeyIndex, accountIndex, createClient):
        from ccxt.static_dependencies.lighter_client.signer import load_lighter_library
        if path is None:
            raise NotSupported(self.id + ' load_lighter_library() requires a path to the lighter library. The binaries this version of ccxt is built against are in the ccxt repository under "ts/src/test/static/binaries", they can also be downloaded here https://github.com/elliottech/lighter-python/tree/main/lighter/signers. Please download the appropriate library for your system and provide the path to it, the binary has to match your ccxt version.\nExample: exchange.options["libraryPath"] = "path/to/lighter-signer-linux-arm64.so"')
        if not os.path.isfile(path):
            raise NotSupported(self.id + ' the library path does not exist')

        lighterSigner = load_lighter_library(path)
        if createClient:
            self.lighter_create_client(lighterSigner, chainId, privateKey, apiKeyIndex, accountIndex)
        return lighterSigner

    def raise_lighter_signer_error(self, method, error, request=None):
        message = method + '() failed with error: ' + str(error)
        # the native signer keeps one client per (apiKeyIndex, accountIndex) pair, so this
        # particular error means it was called with indices it has no client for. When the
        # indices it reports are not the ones ccxt passed, the signer binary is not the one
        # this version of ccxt binds against and the arguments are landing in the wrong slots
        if str(error).find('client is not created for') >= 0:
            from ccxt.static_dependencies.lighter_client.signer import SIGNER_ABI_HINT
            passed = ''
            if request is not None:
                passed = ' ccxt signed this request with apiKeyIndex: ' + str(self.safe_string(request, 'api_key_index')) + ' accountIndex: ' + str(self.safe_string(request, 'account_index')) + '.'
            message += '.' + passed + ' If those indices are not the ones reported above then the signer library set in options["libraryPath"] is not the one this version of ccxt binds against. ' + SIGNER_ABI_HINT
        raise Exception(message)

    def lighter_create_client(self, lighterSigner, chainId, privateKey, apiKeyIndex, accountIndex):
        from ccxt.static_dependencies.lighter_client.signer import decode_and_free
        url = self.implode_hostname(self.urls['api']['public'])
        res = lighterSigner.CreateClient(
            url.encode("utf-8"),
            privateKey.encode("utf-8"),
            chainId,
            apiKeyIndex,
            accountIndex,
        )
        # CreateClient returns a null pointer on success and an error string otherwise
        error = decode_and_free(res)
        if error is not None:
            self.raise_lighter_signer_error('lighter_create_client', error, {'api_key_index': apiKeyIndex, 'account_index': accountIndex})
        return lighterSigner

    def lighter_sign_create_grouped_orders(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        orders = request['orders']
        from ccxt.static_dependencies.lighter_client.signer import CreateOrderTxReq
        arr_type = CreateOrderTxReq * len(orders)
        orders_arr = []
        for order in orders:
            orders_arr.append(CreateOrderTxReq(
                MarketIndex=int(order['market_index']),
                ClientOrderIndex=order['client_order_index'],
                BaseAmount=order['base_amount'],
                Price=order['avg_execution_price'],
                IsAsk=order['is_ask'],
                Type=order['order_type'],
                TimeInForce=order['time_in_force'],
                ReduceOnly=order['reduce_only'],
                TriggerPrice=order['trigger_price'],
                OrderExpiry=order['order_expiry'],
            ))
        orders_carr = arr_type(*orders_arr)
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignCreateGroupedOrders(
            request['grouping_type'],
            orders_carr,
            len(orders),
            self.safe_integer(request, 'integrator_account_index', 0),
            self.safe_integer(request, 'integrator_taker_fee', 0),
            self.safe_integer(request, 'integrator_maker_fee', 0),
            self.safe_integer(request, 'self_trade_behavior_mode', 0),  # SelfTradeBehaviorExpireMaker
            self.safe_integer(request, 'self_trade_equality_mode', 0),  # SelfTradeEqualityAccountIndex
            True,  # skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_create_grouped_orders', error, request)
        return [tx_type, tx_info]

    def lighter_sign_create_order(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignCreateOrder(
            int(request['market_index']),
            request['client_order_index'],
            request['base_amount'],
            request['avg_execution_price'],
            request['is_ask'],
            request['order_type'],
            request['time_in_force'],
            request['reduce_only'],
            request['trigger_price'],
            request['order_expiry'],
            self.safe_integer(request, 'integrator_account_index', 0),
            self.safe_integer(request, 'integrator_taker_fee', 0),
            self.safe_integer(request, 'integrator_maker_fee', 0),
            self.safe_integer(request, 'self_trade_behavior_mode', 0),  # SelfTradeBehaviorExpireMaker
            self.safe_integer(request, 'self_trade_equality_mode', 0),  # SelfTradeEqualityAccountIndex
            True,  # skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_create_order', error, request)
        return [tx_type, tx_info]

    def lighter_sign_cancel_order(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignCancelOrder(
            request['market_index'],
            request['order_index'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_cancel_order', error, request)
        return [tx_type, tx_info]

    def lighter_sign_withdraw(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignWithdraw(
            request['asset_index'],
            request['route_type'],
            request['amount'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_withdraw', error, request)
        return [tx_type, tx_info]

    def lighter_sign_create_sub_account(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignCreateSubAccount(
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_create_sub_account', error, request)
        return [tx_type, tx_info]

    def lighter_sign_cancel_all_orders(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignCancelAllOrders(
            request['time_in_force'],
            request['time'],
            self.safe_integer(request, 'cancel_all_market_index', 255),  # NilMarketIndex, every market
            True,  # skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_cancel_all_orders', error, request)
        return [tx_type, tx_info]

    def lighter_sign_modify_order(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignModifyOrder(
            request['market_index'],
            request['index'],
            request['base_amount'],
            request['price'],
            request['trigger_price'],
            self.safe_integer(request, 'integrator_account_index', 0),
            self.safe_integer(request, 'integrator_taker_fee', 0),
            self.safe_integer(request, 'integrator_maker_fee', 0),
            self.safe_integer(request, 'self_trade_behavior_mode', 0),  # SelfTradeBehaviorExpireMaker
            self.safe_integer(request, 'self_trade_equality_mode', 0),  # SelfTradeEqualityAccountIndex
            True,  # skip nonce
            request['nonce'],
            self.safe_integer(request, 'order_version', 0),  # NilOrderVersion
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_modify_order', error, request)
        return [tx_type, tx_info]

    def lighter_sign_transfer(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignTransfer(
            request['to_account_index'],
            request['asset_index'],
            request['from_route_type'],
            request['to_route_type'],
            request['amount'],
            request['usdc_fee'],
            # the signer takes the memo as a char*, ctypes rejects a str for it
            request['memo'] if isinstance(request['memo'], bytes) else self.encode(request['memo']),
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_transfer', error, request)
        return [tx_type, tx_info]

    def lighter_sign_update_leverage(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignUpdateLeverage(
            request['market_index'],
            request['initial_margin_fraction'],
            request['margin_mode'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_update_leverage', error, request)
        return [tx_type, tx_info]

    def lighter_create_auth_token(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_auth
        auth, error = decode_auth(signer.CreateAuthToken(
            request['deadline'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_create_auth_token', error, request)
        return auth

    def lighter_sign_update_margin(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignUpdateMargin(
            request['market_index'],
            request['usdc_amount'],
            request['direction'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_update_margin', error, request)
        return [tx_type, tx_info]

    def lighter_sign_approve_integrator(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignApproveIntegrator(
            int(request['integrator_account_index']),
            int(request['integrator_taker_fee']),
            int(request['integrator_maker_fee']),
            int(request['integrator_taker_fee']),
            int(request['integrator_maker_fee']),
            request['approval_expiry'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_approve_integrator', error, request)
        return [tx_type, tx_info, message_to_sign]

    def lighter_generate_api_key(self, signer):
        from ccxt.static_dependencies.lighter_client.signer import decode_api_key
        privateKey, publicKey, error = decode_api_key(signer.GenerateAPIKey())
        if error:
            self.raise_lighter_signer_error('lighter_generate_api_key', error, None)
        return [privateKey, publicKey]

    def lighter_sign_change_pubkey(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignChangePubKey(
            request['pubkey'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_change_pubkey', error, request)
        return [tx_type, tx_info, message_to_sign]

    def set_last_rest_request_timestamp(self):
        self.lastRestRequestTimestamp = self.milliseconds()

    def set_last_request(self, request):
        self.last_request_headers = request['headers']
        self.last_request_body = request['body']
        self.last_request_url = request['url']

    # ########################################################################
    # ########################################################################
    # ########################################################################
    # ########################################################################
    # ########                        ########                        ########
    # ########                        ########                        ########
    # ########                        ########                        ########
    # ########                        ########                        ########
    # ########        ########################        ########################
    # ########        ########################        ########################
    # ########        ########################        ########################
    # ########        ########################        ########################
    # ########                        ########                        ########
    # ########                        ########                        ########
    # ########                        ########                        ########
    # ########                        ########                        ########
    # ########################################################################
    # ########################################################################
    # ########################################################################
    # ########################################################################
    # ########        ########        ########                        ########
    # ########        ########        ########                        ########
    # ########        ########        ########                        ########
    # ########        ########        ########                        ########
    # ################        ########################        ################
    # ################        ########################        ################
    # ################        ########################        ################
    # ################        ########################        ################
    # ########        ########        ################        ################
    # ########        ########        ################        ################
    # ########        ########        ################        ################
    # ########        ########        ################        ################
    # ########################################################################
    # ########################################################################
    # ########################################################################
    # ########################################################################

    # METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT

    def describe(self) -> dict:
        return {
            'id': self.id,
            'name': self.name,
            'countries': self.countries,
            'enableRateLimit': self.enableRateLimit,
            'rateLimit': self.rateLimit,
            'rateLimiterAlgorithm': self.rateLimiterAlgorithm,
            'timeout': self.timeout,
            'certified': self.certified,
            'pro': self.pro,
            'alias': self.alias,
            'dex': False,
            'has': {
                'publicAPI': True,
                'privateAPI': True,
                'CORS': None,
                'sandbox': None,
                'spot': None,
                'margin': None,
                'swap': None,
                'cfd': None,
                'future': None,
                'option': None,
                'index': None,
                'addMargin': None,
                'borrowCrossMargin': None,
                'borrowIsolatedMargin': None,
                'borrowMargin': None,
                'cancelAllOrders': None,
                'cancelAllOrdersWs': None,
                'cancelOrder': None,
                'cancelOrderWithClientOrderId': None,
                'cancelOrderWs': None,
                'cancelOrders': None,
                'cancelOrdersWithClientOrderId': None,
                'cancelOrdersWs': None,
                'closeAllPositions': None,
                'closePosition': None,
                'createDepositAddress': None,
                'createLimitBuyOrder': None,
                'createLimitBuyOrderWs': None,
                'createLimitOrder': None,
                'createLimitOrderWs': None,
                'createLimitSellOrder': None,
                'createLimitSellOrderWs': None,
                'createMarketBuyOrder': None,
                'createMarketBuyOrderWs': None,
                'createMarketBuyOrderWithCost': None,
                'createMarketBuyOrderWithCostWs': None,
                'createMarketOrder': None,
                'createMarketOrderWs': None,
                'createMarketOrderWithCost': None,
                'createMarketOrderWithCostWs': None,
                'createMarketSellOrder': None,
                'createMarketSellOrderWs': None,
                'createMarketSellOrderWithCost': None,
                'createMarketSellOrderWithCostWs': None,
                'createOrder': None,
                'createOrderWs': None,
                'createOrders': None,
                'createOrderWithTakeProfitAndStopLoss': None,
                'createOrderWithTakeProfitAndStopLossWs': None,
                'createPostOnlyOrder': None,
                'createPostOnlyOrderWs': None,
                'createReduceOnlyOrder': None,
                'createReduceOnlyOrderWs': None,
                'createStopLimitOrder': None,
                'createStopLimitOrderWs': None,
                'createStopLossOrder': None,
                'createStopLossOrderWs': None,
                'createStopMarketOrder': None,
                'createStopMarketOrderWs': None,
                'createStopOrder': None,
                'createStopOrderWs': None,
                'createTakeProfitOrder': None,
                'createTakeProfitOrderWs': None,
                'createTrailingAmountOrder': None,
                'createTrailingAmountOrderWs': None,
                'createTrailingPercentOrder': None,
                'createTrailingPercentOrderWs': None,
                'createTriggerOrder': None,
                'createTriggerOrderWs': None,
                'deposit': None,
                'editOrder': 'emulated',
                'editOrderWithClientOrderId': None,
                'editOrders': None,
                'editOrderWs': None,
                'fetchAccounts': None,
                'fetchADLRank': None,
                'fetchBalance': None,
                'fetchBalanceWs': None,
                'fetchBidsAsks': None,
                'fetchBorrowInterest': None,
                'fetchBorrowRate': None,
                'fetchBorrowRateHistories': None,
                'fetchBorrowRateHistory': None,
                'fetchBorrowRates': None,
                'fetchBorrowRatesPerSymbol': None,
                'fetchCanceledAndClosedOrders': None,
                'fetchCanceledOrders': None,
                'fetchClosedOrder': None,
                'fetchClosedOrders': None,
                'fetchClosedOrdersWs': None,
                'fetchConvertCurrencies': None,
                'fetchConvertQuote': None,
                'fetchConvertTrade': None,
                'fetchConvertTradeHistory': None,
                'fetchCrossBorrowRate': None,
                'fetchCrossBorrowRates': None,
                'fetchCurrencies': 'emulated',
                'fetchCurrenciesWs': 'emulated',
                'fetchDeposit': None,
                'fetchDepositAddress': None,
                'fetchDepositAddresses': None,
                'fetchDepositAddressesByNetwork': None,
                'fetchDeposits': None,
                'fetchDepositsWithdrawals': None,
                'fetchDepositsWs': None,
                'fetchDepositWithdrawFee': None,
                'fetchDepositWithdrawFees': None,
                'fetchFundingHistory': None,
                'fetchFundingRate': None,
                'fetchFundingRateHistory': None,
                'fetchFundingInterval': None,
                'fetchFundingIntervals': None,
                'fetchFundingRates': None,
                'fetchGreeks': None,
                'fetchIndexOHLCV': None,
                'fetchIsolatedBorrowRate': None,
                'fetchIsolatedBorrowRates': None,
                'fetchMarginAdjustmentHistory': None,
                'fetchIsolatedPositions': None,
                'fetchL2OrderBook': None,
                'fetchL3OrderBook': None,
                'fetchLastPrices': None,
                'fetchLedger': None,
                'fetchLedgerEntry': None,
                'fetchLeverage': None,
                'fetchLeverages': None,
                'fetchLeverageTiers': None,
                'fetchLiquidations': None,
                'fetchLongShortRatio': None,
                'fetchLongShortRatioHistory': None,
                'fetchMarginMode': None,
                'fetchMarginModes': None,
                'fetchMarketLeverageTiers': None,
                'fetchMarkets': True,
                'fetchMarketsWs': None,
                'fetchMarkOHLCV': None,
                'fetchMyLiquidations': None,
                'fetchMySettlementHistory': None,
                'fetchMyTrades': None,
                'fetchMyTradesWs': None,
                'fetchOHLCV': None,
                'fetchOHLCVWs': None,
                'fetchOpenInterest': None,
                'fetchOpenInterests': None,
                'fetchOpenInterestHistory': None,
                'fetchOpenOrder': None,
                'fetchOpenOrders': None,
                'fetchOpenOrdersWs': None,
                'fetchOption': None,
                'fetchOptionChain': None,
                'fetchOrder': None,
                'fetchOrderWithClientOrderId': None,
                'fetchOrderBook': None,
                'fetchOrderBooks': None,
                'fetchOrderBookWs': None,
                'fetchOrders': None,
                'fetchOrdersByStatus': None,
                'fetchOrdersWs': None,
                'fetchOrderTrades': None,
                'fetchOrderWs': None,
                'fetchPosition': None,
                'fetchPositionADLRank': None,
                'fetchPositionsADLRank': None,
                'fetchPositionHistory': None,
                'fetchPositionsHistory': None,
                'fetchPositionWs': None,
                'fetchPositionMode': None,
                'fetchPositions': None,
                'fetchPositionsWs': None,
                'fetchPositionsForSymbol': None,
                'fetchPositionsForSymbolWs': None,
                'fetchPositionsRisk': None,
                'fetchPremiumIndexOHLCV': None,
                'fetchSettlementHistory': None,
                'fetchStatus': None,
                'fetchTicker': 'emulated',
                'fetchTickerWs': None,
                'fetchTickers': None,
                'fetchMarkPrices': None,
                'fetchTickersWs': None,
                'fetchTime': None,
                'fetchTrades': None,
                'fetchTradesWs': None,
                'fetchTradingFee': None,
                'fetchTradingFees': None,
                'fetchTradingFeesWs': None,
                'fetchTradingLimits': None,
                'fetchTransactionFee': None,
                'fetchTransactionFees': None,
                'fetchTransactions': None,
                'fetchTransfer': None,
                'fetchTransfers': None,
                'fetchUnderlyingAssets': None,
                'fetchVolatilityHistory': None,
                'fetchWithdrawAddresses': None,
                'fetchWithdrawal': None,
                'fetchWithdrawals': None,
                'fetchWithdrawalsWs': None,
                'fetchWithdrawalWhitelist': None,
                'reduceMargin': None,
                'repayCrossMargin': None,
                'repayIsolatedMargin': None,
                'setLeverage': None,
                'setMargin': None,
                'setMarginMode': None,
                'setPositionMode': None,
                'signIn': None,
                'transfer': None,
                'watchBalance': None,
                'watchMyTrades': None,
                'watchOHLCV': None,
                'watchOHLCVForSymbols': None,
                'watchOrderBook': None,
                'watchBidsAsks': None,
                'watchOrderBookForSymbols': None,
                'watchOrders': None,
                'watchOrdersForSymbols': None,
                'watchPosition': None,
                'watchPositions': None,
                'watchStatus': None,
                'watchTicker': None,
                'watchTickers': None,
                'watchTrades': None,
                'watchTradesForSymbols': None,
                'watchLiquidations': None,
                'watchLiquidationsForSymbols': None,
                'watchMyLiquidations': None,
                'unWatchOrders': None,
                'unWatchTrades': None,
                'unWatchTradesForSymbols': None,
                'unWatchOHLCVForSymbols': None,
                'unWatchOrderBookForSymbols': None,
                'unWatchPositions': None,
                'unWatchOrderBook': None,
                'unWatchTickers': None,
                'unWatchMyTrades': None,
                'unWatchTicker': None,
                'unWatchOHLCV': None,
                'watchMyLiquidationsForSymbols': None,
                'withdraw': None,
                'ws': None,
            },
            'urls': {
                'logo': None,
                'api': None,
                'test': None,
                'www': None,
                'doc': None,
                'api_management': None,
                'fees': None,
                'referral': None,
            },
            'api': None,
            'requiredCredentials': {
                'apiKey': True,
                'secret': True,
                'uid': False,
                'accountId': False,
                'login': False,
                'password': False,
                'twofa': False,
                'privateKey': False,
                'walletAddress': False,
                'token': False,
            },
            'markets': None,
            'currencies': {},
            'timeframes': None,
            'fees': {
                'trading': {
                    'tierBased': None,
                    'percentage': None,
                    'taker': None,
                    'maker': None,
                },
                'funding': {
                    'tierBased': None,
                    'percentage': None,
                    'withdraw': {},
                    'deposit': {},
                },
            },
            'status': {
                'status': 'ok',
                'updated': None,
                'eta': None,
                'url': None,
                'info': None,
            },
            'exceptions': None,
            'httpExceptions': {
                '422': ExchangeError,
                '418': DDoSProtection,
                '429': RateLimitExceeded,
                '404': ExchangeNotAvailable,
                '409': ExchangeNotAvailable,
                '410': ExchangeNotAvailable,
                '451': ExchangeNotAvailable,
                '500': ExchangeNotAvailable,
                '501': ExchangeNotAvailable,
                '502': ExchangeNotAvailable,
                '520': ExchangeNotAvailable,
                '521': ExchangeNotAvailable,
                '522': ExchangeNotAvailable,
                '525': ExchangeNotAvailable,
                '526': ExchangeNotAvailable,
                '400': ExchangeNotAvailable,
                '403': ExchangeNotAvailable,
                '405': ExchangeNotAvailable,
                '503': ExchangeNotAvailable,
                '530': ExchangeNotAvailable,
                '408': RequestTimeout,
                '504': RequestTimeout,
                '401': AuthenticationError,
                '407': AuthenticationError,
                '511': AuthenticationError,
            },
            'commonCurrencies': {
                'XBT': 'BTC',
                'BCHSV': 'BSV',
            },
            'precisionMode': TICK_SIZE,
            'paddingMode': NO_PADDING,
            'limits': {
                'leverage': {
                    'min': None,
                    'max': None,
                },
                'amount': {
                    'min': None,
                    'max': None,
                },
                'price': {
                    'min': None,
                    'max': None,
                },
                'cost': {
                    'min': None,
                    'max': None,
                },
            },
            'rollingWindowSize': 60000,
        }

    def clean_rest_data(self) -> None:
        self.ids = None
        self.markets = None
        self.markets_by_id = None
        self.symbols = []
        self.codes = None
        self.currencies = self.create_safe_dictionary()
        self.currencies_by_id = None
        self.baseCurrencies = None
        self.quoteCurrencies = None
        self.last_http_response = None
        # this.last_json_response = undefined; // not unified prop
        self.last_response_headers = None
        self.last_request_headers = None

    def clean_ws_data(self) -> None:
        self.balance = self.create_safe_dictionary(True)
        self.orderbooks = self.create_safe_dictionary(True)
        self.tickers = self.create_safe_dictionary(True)
        self.liquidations = None
        self.myLiquidations = None
        self.orders = None
        self.trades = self.create_safe_dictionary(True)
        self.transactions = self.create_safe_dictionary()
        self.ohlcvs = self.create_safe_dictionary(True)
        self.myTrades = None
        self.positions = None
        self.positionsByType = {}

    def before_close(self) -> object:
        # called first by close (), a derived exchange overrides it to stop its own background loops
        # (e.g. scheduled keep-alive requests that would otherwise keep the event loop alive)
        return None

    def safe_bool_n(self, dictionaryOrList: object, keys: list[NullableIndexType], defaultValue: Bool = None) -> bool | None:
        """
        @ignore
        safely extract boolean value from dictionary or list
        :returns bool | None:
        """
        value = self.safe_value_n(dictionaryOrList, keys, defaultValue)
        if isinstance(value, bool):
            return value
        return defaultValue

    def safe_bool_2(self, dictionaryOrList: object, key1: NullableIndexType, key2: NullableIndexType, defaultValue: Bool = None) -> bool | None:
        """
        @ignore
        safely extract boolean value from dictionary or list
        :returns bool | None:
        """
        value = self.safe_value(dictionaryOrList, key1)
        if isinstance(value, bool):
            return value
        value2 = self.safe_value(dictionaryOrList, key2)
        if isinstance(value2, bool):
            return value2
        return defaultValue

    def safe_bool(self, dictionaryOrList: object, key: NullableIndexType, defaultValue: Bool = None) -> bool | None:
        """
        @ignore
        safely extract boolean value from dictionary or list
        :returns bool | None:
        """
        value = self.safe_value(dictionaryOrList, key, defaultValue)
        if isinstance(value, bool):
            return value
        return defaultValue

    def safe_dict_n(self, dictionaryOrList: object, keys: list[NullableIndexType], defaultValue: dict = None) -> dict | None:
        """
        @ignore
        safely extract a dictionary from dictionary or list
        :returns dict | None:
        """
        value = self.safe_value_n(dictionaryOrList, keys, defaultValue)
        if self.is_dictionary(value):
            return value
        return defaultValue

    def safe_dict(self, dictionaryOrList: object, key: NullableIndexType, defaultValue: dict = None) -> dict | None:
        """
        @ignore
        safely extract a dictionary from dictionary or list
        :returns dict | None:
        """
        value = self.safe_value(dictionaryOrList, key, defaultValue)
        if self.is_dictionary(value):
            return value
        return defaultValue

    def safe_dict_2(self, dictionaryOrList: object, key1: NullableIndexType, key2: str, defaultValue: dict = None) -> dict | None:
        """
        @ignore
        safely extract a dictionary from dictionary or list
        :returns dict | None:
        """
        value = self.safe_value(dictionaryOrList, key1)
        if self.is_dictionary(value):
            return value
        value2 = self.safe_value(dictionaryOrList, key2)
        if self.is_dictionary(value2):
            return value2
        return defaultValue

    def safe_list_n(self, dictionaryOrList: object, keys: list[NullableIndexType], defaultValue: list = None) -> list | None:
        """
        @ignore
        safely extract an Array from dictionary or list
        :returns Array | None:
        """
        value = self.safe_value_n(dictionaryOrList, keys, defaultValue)
        if value is None:
            return defaultValue
        if isinstance(value, list):
            return value
        return defaultValue

    def safe_list_2(self, dictionaryOrList: object, key1: NullableIndexType, key2: str, defaultValue: list = None) -> list | None:
        """
        @ignore
        safely extract an Array from dictionary or list
        :returns Array | None:
        """
        value = self.safe_value(dictionaryOrList, key1)
        if (value is not None) and isinstance(value, list):
            return value
        value2 = self.safe_value(dictionaryOrList, key2)
        if (value2 is not None) and isinstance(value2, list):
            return value2
        return defaultValue

    def safe_string_list(self, dictionaryOrList: object, keys: list[NullableIndexType]) -> Strings:
        """
        @ignore
        a value that is a string or a list of strings by API contract, read as a list (a string becomes a one-element list)
        :returns str[]|None:
        """
        str = self.safe_string_n(dictionaryOrList, keys)
        if str is not None:
            return [str]
        return self.safe_list_n(dictionaryOrList, keys)

    def safe_list(self, dictionaryOrList: object, key: NullableIndexType, defaultValue: list = None) -> list | None:
        """
        @ignore
        safely extract an Array from dictionary or list
        :returns Array | None:
        """
        value = self.safe_value(dictionaryOrList, key, defaultValue)
        if value is None:
            return defaultValue
        if isinstance(value, list):
            return value
        return defaultValue

    def handle_deltas(self, bookside: object, deltas: list) -> None:
        for i in range(0, len(deltas)):
            self.handle_delta(bookside, deltas[i])

    def handle_delta(self, bookside: object, delta: object) -> None:
        raise NotSupported(self.id + ' handleDelta not supported yet')

    def handle_book_deltas(self, orderbook: object, deltas: list) -> None:
        for i in range(0, len(deltas)):
            self.handle_book_delta(orderbook, deltas[i])

    def handle_book_delta(self, orderbook: object, delta: object) -> None:
        raise NotSupported(self.id + ' handleBookDelta not supported yet')

    def handle_deltas_with_keys(self, bookSide: object, deltas: list, priceKey: IndexType = 0, amountKey: IndexType = 1, countOrIdKey: IndexType = 2) -> None:
        for i in range(0, len(deltas)):
            bidAsk = self.parse_order_book_bid_ask(deltas[i], priceKey, amountKey, countOrIdKey)
            bookSide.storeArray(bidAsk)

    def get_cache_index(self, orderbook: dict, deltas: list[object]) -> float:
        # return the first index of the cache that can be applied to the orderbook or -1 if not possible.
        return -1

    def arrays_concat(self, arraysOfArrays: list) -> list:
        result = []
        for i in range(0, len(arraysOfArrays)):
            result = (result + (arraysOfArrays[i] or []))
        return result

    def find_timeframe(self, timeframe: Str, timeframes: dict = None) -> Str:
        timeframesResolved = self.timeframes if (timeframes is None) else timeframes
        keys = list(timeframesResolved.keys())
        for i in range(0, len(keys)):
            key = keys[i]
            if self.safe_string(timeframesResolved, key) == timeframe:
                return key
        return None

    def check_proxy_url_settings(self, url: Str = None, method: Str = None, headers: dict = None, body: object = None) -> Str:
        usedProxies = []
        proxyUrl = None
        if self.proxyUrl is not None:
            usedProxies.append('proxyUrl')
            proxyUrl = self.proxyUrl
        if self.proxy_url is not None:
            usedProxies.append('proxy_url')
            proxyUrl = self.proxy_url
        if self.proxyUrlCallback is not None:
            usedProxies.append('proxyUrlCallback')
            proxyUrl = self.proxy_url_callback(url, method, headers, body)
        if self.proxy_url_callback is not None:
            usedProxies.append('proxy_url_callback')
            proxyUrl = self.proxy_url_callback(url, method, headers, body)
        # backwards-compatibility
        if self.proxy is not None:
            usedProxies.append('proxy')
            if isinstance(self.proxy, str) == 'function':
                proxyUrl = self.proxy(url, method, headers, body)
            else:
                proxyUrl = self.proxy
        length = len(usedProxies)
        if length > 1:
            joinedProxyNames = ','.join(usedProxies)
            raise InvalidProxySettings(self.id + ' you have multiple conflicting proxy settings (' + joinedProxyNames + '), please use only one from : proxyUrl, proxy_url, proxyUrlCallback, proxy_url_callback')
        return proxyUrl

    def url_encoder_for_proxy_url(self, targetUrl: str) -> str:
        # to be overriden
        if targetUrl.find('?') >= 0:
            return self.encode_uri_component(targetUrl)
        return targetUrl

    def check_proxy_settings(self, url: Str = None, method: Str = None, headers: dict = None, body: object = None) -> list[Str]:
        usedProxies = []
        httpProxy = None
        httpsProxy = None
        socksProxy = None
        # httpProxy
        isHttpProxyDefined = self.value_is_defined(self.httpProxy)
        isHttp_proxy_defined = self.value_is_defined(self.http_proxy)
        if isHttpProxyDefined or isHttp_proxy_defined:
            usedProxies.append('httpProxy')
            httpProxy = self.httpProxy if isHttpProxyDefined else self.http_proxy
        ishttpProxyCallbackDefined = self.value_is_defined(self.httpProxyCallback)
        ishttp_proxy_callback_defined = self.value_is_defined(self.http_proxy_callback)
        if ishttpProxyCallbackDefined or ishttp_proxy_callback_defined:
            usedProxies.append('httpProxyCallback')
            httpProxy = self.http_proxy_callback(url, method, headers, body) if ishttpProxyCallbackDefined else self.http_proxy_callback(url, method, headers, body)
        # httpsProxy
        isHttpsProxyDefined = self.value_is_defined(self.httpsProxy)
        isHttps_proxy_defined = self.value_is_defined(self.https_proxy)
        if isHttpsProxyDefined or isHttps_proxy_defined:
            usedProxies.append('httpsProxy')
            httpsProxy = self.httpsProxy if isHttpsProxyDefined else self.https_proxy
        ishttpsProxyCallbackDefined = self.value_is_defined(self.httpsProxyCallback)
        ishttps_proxy_callback_defined = self.value_is_defined(self.https_proxy_callback)
        if ishttpsProxyCallbackDefined or ishttps_proxy_callback_defined:
            usedProxies.append('httpsProxyCallback')
            httpsProxy = self.https_proxy_callback(url, method, headers, body) if ishttpsProxyCallbackDefined else self.https_proxy_callback(url, method, headers, body)
        # socksProxy
        isSocksProxyDefined = self.value_is_defined(self.socksProxy)
        isSocks_proxy_defined = self.value_is_defined(self.socks_proxy)
        if isSocksProxyDefined or isSocks_proxy_defined:
            usedProxies.append('socksProxy')
            socksProxy = self.socksProxy if isSocksProxyDefined else self.socks_proxy
        issocksProxyCallbackDefined = self.value_is_defined(self.socksProxyCallback)
        issocks_proxy_callback_defined = self.value_is_defined(self.socks_proxy_callback)
        if issocksProxyCallbackDefined or issocks_proxy_callback_defined:
            usedProxies.append('socksProxyCallback')
            socksProxy = self.socks_proxy_callback(url, method, headers, body) if issocksProxyCallbackDefined else self.socks_proxy_callback(url, method, headers, body)
        # check
        length = len(usedProxies)
        if length > 1:
            joinedProxyNames = ','.join(usedProxies)
            raise InvalidProxySettings(self.id + ' you have multiple conflicting proxy settings (' + joinedProxyNames + '), please use only one from: httpProxy, httpsProxy, httpProxyCallback, httpsProxyCallback, socksProxy, socksProxyCallback')
        return [httpProxy, httpsProxy, socksProxy]

    def check_ws_proxy_settings(self) -> list[Str]:
        usedProxies = []
        wsProxy = None
        wssProxy = None
        wsSocksProxy = None
        # ws proxy
        isWsProxyDefined = self.value_is_defined(self.wsProxy)
        is_ws_proxy_defined = self.value_is_defined(self.ws_proxy)
        if isWsProxyDefined or is_ws_proxy_defined:
            usedProxies.append('wsProxy')
            wsProxy = self.wsProxy if (isWsProxyDefined) else self.ws_proxy
        # wss proxy
        isWssProxyDefined = self.value_is_defined(self.wssProxy)
        is_wss_proxy_defined = self.value_is_defined(self.wss_proxy)
        if isWssProxyDefined or is_wss_proxy_defined:
            usedProxies.append('wssProxy')
            wssProxy = self.wssProxy if (isWssProxyDefined) else self.wss_proxy
        # ws socks proxy
        isWsSocksProxyDefined = self.value_is_defined(self.wsSocksProxy)
        is_ws_socks_proxy_defined = self.value_is_defined(self.ws_socks_proxy)
        if isWsSocksProxyDefined or is_ws_socks_proxy_defined:
            usedProxies.append('wsSocksProxy')
            wsSocksProxy = self.wsSocksProxy if (isWsSocksProxyDefined) else self.ws_socks_proxy
        # check
        length = len(usedProxies)
        if length > 1:
            joinedProxyNames = ','.join(usedProxies)
            raise InvalidProxySettings(self.id + ' you have multiple conflicting proxy settings (' + joinedProxyNames + '), please use only one from: wsProxy, wssProxy, wsSocksProxy')
        return [wsProxy, wssProxy, wsSocksProxy]

    def check_conflicting_proxies(self, proxyAgentSet: Str, proxyUrlSet: Str) -> None:
        proxyAgentIsSet = (proxyAgentSet is not None) and (proxyAgentSet is not None) and (proxyAgentSet != '')
        proxyUrlIsSet = (proxyUrlSet is not None) and (proxyUrlSet is not None) and (proxyUrlSet != '')
        if proxyAgentIsSet and proxyUrlIsSet:
            raise InvalidProxySettings(self.id + ' you have multiple conflicting proxy settings, please use only one from : proxyUrl, httpProxy, httpsProxy, socksProxy')

    def check_address(self, address: Str = None, code: Str = None, tag: Str = None) -> Str:
        if address is None:
            raise InvalidAddress(self.id + ' address is undefined')
        # check the address is not the same letter like 'aaaaa' nor too short nor has a space
        uniqChars = (self.unique(self.string_to_chars_array(address)))
        length = len(uniqChars)  # py transpiler trick
        if length == 1 or len(address) < self.minFundingAddressLength or address.find(' ') > -1:
            raise InvalidAddress(self.id + ' address is invalid or has less than ' + str(self.minFundingAddressLength) + ' characters: "' + str(address) + '"')
        if code is not None:
            tagRequiredCurrencies = self.safe_list(self.options, 'withdrawTagRequiredCurrencies', [])
            if (code in tagRequiredCurrencies):
                if tag is None:
                    raise ArgumentsRequired(self.id + ' withdraw() requires params["tag"] for ' + code)
        return address

    def find_message_hashes(self, client: object, element: str) -> list[str]:
        result = []
        messageHashes = list(client.futures.keys())
        for i in range(0, len(messageHashes)):
            messageHash = messageHashes[i]
            if messageHash.find(element) >= 0:
                result.append(messageHash)
        return result

    def filter_by_limit(self, array: list, limit: Int = None, key: IndexType = 'timestamp', fromStart: bool = False) -> list:
        if limit is not None and limit is not None:
            arrayLength = len(array)
            if arrayLength > 0:
                ascending = True
                # a missing key reads as undefined, so no presence test is needed
                first = self.safe_float(array[0], key)
                last = self.safe_float(array[arrayLength - 1], key)
                if first is not None and last is not None:
                    ascending = last >= first  # true if array is sorted in ascending order based on 'timestamp'
                if fromStart:
                    if ascending:
                        limitResolved = arrayLength if (limit > arrayLength) else limit
                        return array[0:limitResolved]
                elif not ascending:
                    return array[0:limit]
                return array[-limit:]
        return array

    def filter_by_since_limit(self, array: list[object] | None, since: Int = None, limit: Int = None, key: IndexType = 'timestamp', tail: bool = False) -> list:
        if array is None:
            return []
        sinceIsDefined = since is not None and since is not None
        parsedArray = self.to_array(array)
        result = parsedArray
        if sinceIsDefined:
            result = []
            for i in range(0, len(parsedArray)):
                entry = parsedArray[i]
                value = self.safe_integer(entry, key)
                if (value is not None) and (value != 0) and (value >= since):
                    result.append(entry)
        if tail and limit is not None:
            return result[-limit:]
        # if the user provided a 'since' argument
        # we want to limit the result starting from the 'since'
        shouldFilterFromStart = not tail and sinceIsDefined
        return self.filter_by_limit(result, limit, key, shouldFilterFromStart)

    def filter_by_value_since_limit(self, array: list[object] | None, field: IndexType, value: Str = None, since: Int = None, limit: Int = None, key: str = 'timestamp', tail: bool = False) -> list:
        valueIsDefined = self.value_is_defined(value)
        sinceIsDefined = since is not None and since is not None
        parsedArray = self.to_array(array)
        result = parsedArray
        # single-pass filter for both symbol and since
        if valueIsDefined or sinceIsDefined:
            result = []
            for i in range(0, len(parsedArray)):
                entry = parsedArray[i]
                # safeString (not entry[field]) so a missing field is a non-match, not a
                # KeyError in python/php — prediction structures key on outcome, not symbol
                entryFiledEqualValue = self.safe_string(entry, field) == value
                firstCondition = not valueIsDefined or entryFiledEqualValue
                entryKeyValue = self.safe_integer(entry, key)
                entryKeyGESince = (entryKeyValue is not None) and (entryKeyValue != 0) and (since is not None) and (entryKeyValue >= since)
                secondCondition = not sinceIsDefined or entryKeyGESince
                if firstCondition and secondCondition:
                    result.append(entry)
        if tail and limit is not None:
            return result[-limit:]
        return self.filter_by_limit(result, limit, key, sinceIsDefined)

    def set_sandbox_mode(self, enabled: bool) -> None:
        """
        set the sandbox mode for the exchange
        :param boolean enabled: True to enable sandbox mode, False to disable it
        """
        if enabled:
            if 'test' in self.urls:
                if isinstance(self.urls['api'], str):
                    self.urls['apiBackup'] = self.urls['api']
                    self.urls['api'] = self.urls['test']
                else:
                    self.urls['apiBackup'] = self.clone(self.urls['api'])
                    self.urls['api'] = self.clone(self.urls['test'])
            else:
                raise NotSupported(self.id + ' does not have a sandbox URL')
            # set flag
            self.isSandboxModeEnabled = True
        elif 'apiBackup' in self.urls:
            if isinstance(self.urls['api'], str):
                self.urls['api'] = self.urls['apiBackup']
            else:
                self.urls['api'] = self.clone(self.urls['apiBackup'])
            newUrls = self.omit(self.urls, 'apiBackup')
            self.urls = newUrls
            # set flag
            self.isSandboxModeEnabled = False

    def enable_demo_trading(self, enable: bool) -> None:
        """
        enables or disables demo trading mode
        :param boolean [enable]: True if demo trading should be enabled, False otherwise
        """
        if self.isSandboxModeEnabled:
            raise NotSupported(self.id + ' demo trading does not support in sandbox environment. Please check https://www.binance.com/en/support/faq/detail/9be58f73e5e14338809e3b705b9687dd to see the differences')
        if enable:
            self.urls['apiBackupDemoTrading'] = self.urls['api']
            self.urls['api'] = self.urls['demo']
        elif 'apiBackupDemoTrading' in self.urls:
            self.urls['api'] = self.urls['apiBackupDemoTrading']
            newUrls = self.omit(self.urls, 'apiBackupDemoTrading')
            self.urls = newUrls
        self.options['enableDemoTrading'] = enable

    def sign(self, path: str, api: list[str] = ['public'], method: str = 'GET', params: dict = {}) -> dict:
        return {
            'url': None,
            'method': None,
            'headers': None,
            'body': None,
        }

    def fetch_accounts(self, params: dict = {}) -> list[Account]:
        raise NotSupported(self.id + ' fetchAccounts() is not supported yet')

    def watch_liquidations(self, symbol: str, since: Int = None, limit: Int = None, params: dict = {}) -> list[Liquidation]:
        if self.has['watchLiquidationsForSymbols'] is not None and self.has['watchLiquidationsForSymbols'] is not False:
            return self.watch_liquidations_for_symbols([symbol], since, limit, params)
        raise NotSupported(self.id + ' watchLiquidations() is not supported yet')

    def watch_liquidations_for_symbols(self, symbols: list[str], since: Int = None, limit: Int = None, params: dict = {}) -> list[Liquidation]:
        raise NotSupported(self.id + ' watchLiquidationsForSymbols() is not supported yet')

    def watch_my_liquidations(self, symbol: str, since: Int = None, limit: Int = None, params: dict = {}) -> list[Liquidation]:
        if self.has['watchMyLiquidationsForSymbols'] is not None and self.has['watchMyLiquidationsForSymbols'] is not False:
            return self.watch_my_liquidations_for_symbols([symbol], since, limit, params)
        raise NotSupported(self.id + ' watchMyLiquidations() is not supported yet')

    def watch_my_liquidations_for_symbols(self, symbols: list[str], since: Int = None, limit: Int = None, params: dict = {}) -> list[Liquidation]:
        raise NotSupported(self.id + ' watchMyLiquidationsForSymbols() is not supported yet')

    def un_watch_orders(self, symbol: Str = None, params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchOrders() is not supported yet')

    def un_watch_trades(self, symbol: str, params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchTrades() is not supported yet')

    def un_watch_trades_for_symbols(self, symbols: list[str], params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchTradesForSymbols() is not supported yet')

    def watch_ohlcv_for_symbols(self, symbolsAndTimeframes: list[list[str]], since: Int = None, limit: Int = None, params: dict = {}) -> dict[str, dict[str, list[list]]]:
        raise NotSupported(self.id + ' watchOHLCVForSymbols() is not supported yet')

    def un_watch_ohlcv_for_symbols(self, symbolsAndTimeframes: list[list[str]], params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchOHLCVForSymbols() is not supported yet')

    def un_watch_order_book_for_symbols(self, symbols: list[str], params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchOrderBookForSymbols() is not supported yet')

    def un_watch_positions(self, symbols: Strings = None, params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchPositions() is not supported yet')

    def un_watch_ticker(self, symbol: str, params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchTicker() is not supported yet')

    def un_watch_mark_price(self, symbol: str, params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchMarkPrice() is not supported yet')

    def un_watch_mark_prices(self, symbols: Strings = None, params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchMarkPrices() is not supported yet')

    def fetch_deposit_addresses(self, codes: Strings = None, params: dict = {}) -> list[DepositAddress]:
        raise NotSupported(self.id + ' fetchDepositAddresses() is not supported yet')

    def fetch_margin_mode(self, symbol: str, params: dict = {}) -> MarginMode:
        if self.has['fetchMarginModes'] is not None and self.has['fetchMarginModes'] is not False:
            marginModes = self.fetch_margin_modes([symbol], params)
            marginMode = self.safe_dict(marginModes, symbol)
            return marginMode
        else:
            raise NotSupported(self.id + ' fetchMarginMode() is not supported yet')

    def fetch_margin_modes(self, symbols: Strings = None, params: dict = {}) -> MarginModes:
        raise NotSupported(self.id + ' fetchMarginModes () is not supported yet')

    def un_watch_order_book(self, symbol: str, params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchOrderBook() is not supported yet')

    def fetch_time(self, params: dict = {}) -> Int:
        raise NotSupported(self.id + ' fetchTime() is not supported yet')

    def fetch_trading_limits(self, symbols: Strings = None, params: dict = {}) -> dict:
        raise NotSupported(self.id + ' fetchTradingLimits() is not supported yet')

    def parse_currency(self, rawCurrency: dict) -> Currency:
        raise NotSupported(self.id + ' parseCurrency() is not supported yet')

    def parse_currencies(self, rawCurrencies: list) -> Currencies:
        result = {}
        arr = self.to_array(rawCurrencies)
        for i in range(0, len(arr)):
            parsed = self.parse_currency(arr[i])
            if parsed is None:
                continue
            code = self.safe_string(parsed, 'code')
            if code is not None:
                result[code] = parsed
        return result

    def parse_market(self, market: dict) -> Market:
        raise NotSupported(self.id + ' parseMarket() is not supported yet')

    def parse_markets(self, markets: list) -> list[Market]:
        result = []
        for i in range(0, len(markets)):
            market = self.parse_market(markets[i])
            # parseMarket returns undefined for a market it cannot build (e.g. unknown base or quote)
            if market is not None and self.safe_string(market, 'id') is not None:
                result.append(market)
        return result

    def parse_ticker(self, ticker: dict, market: Market = None) -> Ticker:
        raise NotSupported(self.id + ' parseTicker() is not supported yet')

    def parse_deposit_address(self, depositAddress: dict, currency: Currency = None) -> DepositAddress:
        raise NotSupported(self.id + ' parseDepositAddress() is not supported yet')

    def parse_trade(self, trade: dict, market: Market = None) -> Trade:
        raise NotSupported(self.id + ' parseTrade() is not supported yet')

    def parse_transaction(self, transaction: dict, currency: Currency = None) -> Transaction:
        raise NotSupported(self.id + ' parseTransaction() is not supported yet')

    def parse_transfer(self, transfer: dict, currency: Currency = None) -> TransferEntry:
        raise NotSupported(self.id + ' parseTransfer() is not supported yet')

    def parse_account(self, account: dict) -> Account:
        raise NotSupported(self.id + ' parseAccount() is not supported yet')

    def parse_ledger_entry(self, item: dict, currency: Currency = None) -> LedgerEntry:
        raise NotSupported(self.id + ' parseLedgerEntry() is not supported yet')

    def parse_order(self, order: dict, market: Market = None) -> Order:
        raise NotSupported(self.id + ' parseOrder() is not supported yet')

    def fetch_cross_borrow_rates(self, params: dict = {}) -> CrossBorrowRates:
        raise NotSupported(self.id + ' fetchCrossBorrowRates() is not supported yet')

    def fetch_isolated_borrow_rates(self, params: dict = {}) -> IsolatedBorrowRates:
        raise NotSupported(self.id + ' fetchIsolatedBorrowRates() is not supported yet')

    def parse_market_leverage_tiers(self, info: object, market: Market = None) -> list[LeverageTier]:
        raise NotSupported(self.id + ' parseMarketLeverageTiers() is not supported yet')

    def fetch_leverage_tiers(self, symbols: Strings = None, params: dict = {}) -> LeverageTiers:
        raise NotSupported(self.id + ' fetchLeverageTiers() is not supported yet')

    def parse_position(self, position: dict, market: Market = None) -> Position:
        raise NotSupported(self.id + ' parsePosition() is not supported yet')

    def parse_funding_rate_history(self, info: dict, market: Market = None) -> FundingRateHistory:
        raise NotSupported(self.id + ' parseFundingRateHistory() is not supported yet')

    def parse_borrow_interest(self, info: dict, market: Market = None) -> BorrowInterest:
        raise NotSupported(self.id + ' parseBorrowInterest() is not supported yet')

    def parse_isolated_borrow_rate(self, info: dict, market: Market = None) -> IsolatedBorrowRate:
        raise NotSupported(self.id + ' parseIsolatedBorrowRate() is not supported yet')

    def parse_ws_trade(self, trade: dict, market: Market = None) -> Trade:
        raise NotSupported(self.id + ' parseWsTrade() is not supported yet')

    def parse_ws_order(self, order: dict, market: Market = None) -> Order:
        raise NotSupported(self.id + ' parseWsOrder() is not supported yet')

    def parse_ws_order_trade(self, trade: dict, market: Market = None) -> Trade:
        raise NotSupported(self.id + ' parseWsOrderTrade() is not supported yet')

    def parse_ws_ohlcv(self, ohlcv: object, market: Market = None) -> list:
        return self.parse_ohlcv(ohlcv, market)

    def fetch_funding_rates(self, symbols: Strings = None, params: dict = {}) -> FundingRates:
        raise NotSupported(self.id + ' fetchFundingRates() is not supported yet')

    def fetch_funding_intervals(self, symbols: Strings = None, params: dict = {}) -> FundingRates:
        raise NotSupported(self.id + ' fetchFundingIntervals() is not supported yet')

    def watch_funding_rate(self, symbol: str, params: dict = {}) -> FundingRate:
        raise NotSupported(self.id + ' watchFundingRate() is not supported yet')

    def watch_funding_rates(self, symbols: Strings = None, params: dict = {}) -> FundingRates:
        raise NotSupported(self.id + ' watchFundingRates() is not supported yet')

    def un_watch_funding_rates(self, symbols: Strings = None, params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchFundingRates() is not supported yet')

    def watch_funding_rates_for_symbols(self, symbols: list[str], params: dict = {}) -> FundingRates:
        return self.watch_funding_rates(symbols, params)

    def transfer(self, code: str, amount: float, fromAccount: str, toAccount: str, params: dict = {}) -> TransferEntry:
        raise NotSupported(self.id + ' transfer() is not supported yet')

    def withdraw(self, code: str, amount: float, address: str, params: dict = {}) -> Transaction:
        raise NotSupported(self.id + ' withdraw() is not supported yet')

    def create_deposit_address(self, code: str, params: dict = {}) -> DepositAddress:
        raise NotSupported(self.id + ' createDepositAddress() is not supported yet')

    def set_leverage(self, leverage: int, symbol: Str = None, params: dict = {}) -> dict:
        raise NotSupported(self.id + ' setLeverage() is not supported yet')

    def fetch_leverage(self, symbol: str, params: dict = {}) -> Leverage:
        if self.has['fetchLeverages'] is not None and self.has['fetchLeverages'] is not False:
            leverages = self.fetch_leverages([symbol], params)
            leverage = self.safe_dict(leverages, symbol)
            return leverage
        else:
            raise NotSupported(self.id + ' fetchLeverage() is not supported yet')

    def fetch_leverages(self, symbols: Strings = None, params: dict = {}) -> Leverages:
        raise NotSupported(self.id + ' fetchLeverages() is not supported yet')

    def set_position_mode(self, hedged: bool, symbol: Str = None, params: dict = {}) -> dict:
        raise NotSupported(self.id + ' setPositionMode() is not supported yet')

    def add_margin(self, symbol: str, amount: float, params: dict = {}) -> MarginModification:
        raise NotSupported(self.id + ' addMargin() is not supported yet')

    def reduce_margin(self, symbol: str, amount: float, params: dict = {}) -> MarginModification:
        raise NotSupported(self.id + ' reduceMargin() is not supported yet')

    def set_margin(self, symbol: str, amount: float, params: dict = {}) -> MarginModification:
        raise NotSupported(self.id + ' setMargin() is not supported yet')

    def fetch_long_short_ratio(self, symbol: str, timeframe: Str = None, params: dict = {}) -> LongShortRatio:
        raise NotSupported(self.id + ' fetchLongShortRatio() is not supported yet')

    def fetch_long_short_ratio_history(self, symbol: Str = None, timeframe: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[LongShortRatio]:
        raise NotSupported(self.id + ' fetchLongShortRatioHistory() is not supported yet')

    def fetch_margin_adjustment_history(self, symbol: Str = None, type: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[MarginModification]:
        """
        fetches the history of margin added or reduced from contract isolated positions
        :param str [symbol]: unified market symbol
        :param str [type]: "add" or "reduce"
        :param int [since]: timestamp in ms of the earliest change to fetch
        :param int [limit]: the maximum amount of changes to fetch
        :param dict params: extra parameters specific to the exchange api endpoint
        :returns dict[]: a list of `margin structures <https://docs.ccxt.com/?id=margin-loan-structure>`
        """
        raise NotSupported(self.id + ' fetchMarginAdjustmentHistory() is not supported yet')

    def set_margin_mode(self, marginMode: str, symbol: Str = None, params: dict = {}) -> dict:
        raise NotSupported(self.id + ' setMarginMode() is not supported yet')

    def fetch_deposit_addresses_by_network(self, code: str, params: dict = {}) -> DepositAddresses:
        raise NotSupported(self.id + ' fetchDepositAddressesByNetwork() is not supported yet')

    def fetch_open_interest_history(self, symbol: str, timeframe: str = '1h', since: Int = None, limit: Int = None, params: dict = {}) -> list[OpenInterest]:
        raise NotSupported(self.id + ' fetchOpenInterestHistory() is not supported yet')

    def fetch_open_interests(self, symbols: Strings = None, params: dict = {}) -> OpenInterests:
        raise NotSupported(self.id + ' fetchOpenInterests() is not supported yet')

    def sign_in(self, params: dict = {}) -> dict:
        raise NotSupported(self.id + ' signIn() is not supported yet')

    def fetch_payment_methods(self, params: dict = {}) -> list[dict]:
        raise NotSupported(self.id + ' fetchPaymentMethods() is not supported yet')

    def parse_to_int(self, number: object) -> float:
        # Solve Common parseInt misuse ex: parseInt ((since / 1000).toString ())
        # using a number as parameter which is not valid in ts
        # numberToString is typed as nullable under strictNullChecks; cast to string
        # the cast is erased at transpile-time, so output matches every target language, rather than
        # branching to a bare `NaN` literal, which has no symbol in Go/Java/C#
        stringifiedNumber = self.number_to_string(number)
        convertedNumber = float(stringifiedNumber)
        return int(convertedNumber)

    def parse_to_numeric(self, number: object) -> float:
        stringVersion = self.number_to_string(number)  # this will convert 1.0 and 1 to "1" and 1.1 to "1.1"
        # keep this in mind:
        # in JS:     1 === 1.0 is true
        # in Python: 1 == 1.0 is true
        # in PHP:    1 == 1.0 is true, but 1 === 1.0 is false.
        if stringVersion.find('.') >= 0:
            return float(stringVersion)
        return int(stringVersion)

    def is_round_number(self, value: float) -> bool:
        # this method is similar to isInteger, but this is more loyal and does not check for types.
        # i.e. isRoundNumber(1.000) returns true, while isInteger(1.000) returns false
        remainder = self.number_to_string(value % 1)
        return (remainder == '0') or (remainder == '-0')

    def is_empty_string(self, value: object) -> bool:
        return not self.value_is_defined(value) or value == ''

    def safe_number_omit_zero(self, obj: object, key: NullableIndexType, defaultValue: Num = None) -> Num:
        value = self.safe_string(obj, key)
        final = self.parse_number(self.omit_zero(value))
        return defaultValue if (final is None) else final

    def safe_integer_omit_zero(self, obj: object, key: NullableIndexType, defaultValue: Int = None) -> Int:
        timestamp = self.safe_integer(obj, key, defaultValue)
        if timestamp is None or timestamp == 0:
            return None
        return timestamp

    def after_construct(self, userConfig: dict = {}) -> None:
        # networksById: inverse of options.networks, explicit options.networksById entries win
        networkIdsToCodesGenerated = self.invert_flat_string_dictionary(self.safe_dict(self.options, 'networks', {}))
        self.options['networksById'] = self.extend(networkIdsToCodesGenerated, self.safe_dict(self.options, 'networksById', {}))
        self.features_generator()
        self.has_autocorrect()
        # init predefined markets if any
        if self.markets is not None:
            self.set_markets(self.markets)
        # init the request rate limiter
        self.init_rest_rate_limiter()
        # sanbox mode
        isSandbox = self.safe_bool_2(self.options, 'sandbox', 'testnet', False)
        if isSandbox:
            self.set_sandbox_mode(True)
        # compatibility for sandbox/testnet options in userConfig
        if (self.safe_bool(userConfig, 'sandbox', False)) or (self.safe_bool(userConfig, 'testnet', False)):
            self.set_sandbox_mode(True)

    def has_autocorrect(self) -> None:
        fallbacks = {
            'fetchL2OrderBook': 'fetchOrderBook',
            'createLimitOrder': 'createOrder',
            'createMarketOrder': 'createOrder',
            'createLimitOrderWs': 'createOrderWs',
            'createMarketOrderWs': 'createOrderWs',
        }
        targets = list(fallbacks.keys())
        for i in range(0, len(targets)):
            target = targets[i]
            source = self.safe_string(fallbacks, target, '')
            sourceDefined = (source in self.has) and (self.has[source] is not None)
            targetDefined = (target in self.has) and (self.has[target] is not None)
            if sourceDefined and not targetDefined:
                self.has[target] = self.has[source]

    def init_rest_rate_limiter(self) -> None:
        if self.rateLimit is None or (self.id is not None and self.rateLimit == -1):
            raise ExchangeError(self.id + '.rateLimit property is not configured')
        refillRate = self.MAX_VALUE
        if self.rateLimit > 0:
            refillRate = 1 / self.rateLimit
        useLeaky = (self.rollingWindowSize == 0) or (self.rateLimiterAlgorithm == 'leakyBucket')
        algorithm = 'leakyBucket' if useLeaky else 'rollingWindow'
        defaultBucket = {
            'delay': 0.001,
            'capacity': 1,
            'cost': 1,
            'refillRate': refillRate,
            'algorithm': algorithm,
            'windowSize': self.rollingWindowSize,
            'rateLimit': self.rateLimit,
        }
        existingBucket = {} if (self.tokenBucket is None) else self.tokenBucket
        self.tokenBucket = self.extend(defaultBucket, existingBucket)
        self.init_throttler()

    def features_generator(self) -> None:
        #
        # in the exchange-specific features can be something like this, where we support 'string' aliases too:
        #
        #     {
        #         'my' : {
        #             'createOrder' : {...},
        #         },
        #         'swap': {
        #             'linear': {
        #                 'extends': my',
        #             },
        #         },
        #     }
        #
        if self.features is None:
            return
        # reconstruct
        initialFeatures = self.features
        self.features = {}
        unifiedMarketTypes = ['spot', 'swap', 'cfd', 'future', 'option']
        subTypes = ['linear', 'inverse']
        # atm only support basic methods, eg: 'createOrder', 'fetchOrder', 'fetchOrders', 'fetchMyTrades'
        for i in range(0, len(unifiedMarketTypes)):
            marketType = unifiedMarketTypes[i]
            # if marketType is not filled for this exchange, don't add that in `features`
            if not (marketType in initialFeatures):
                self.features[marketType] = None
            elif marketType == 'spot':
                self.features[marketType] = self.features_mapper(initialFeatures, marketType)
            else:
                subTypeFeatures = {}
                for j in range(0, len(subTypes)):
                    subType = subTypes[j]
                    subTypeFeatures[subType] = self.features_mapper(initialFeatures, marketType, subType)
                self.features[marketType] = subTypeFeatures

    def features_mapper(self, initialFeatures: dict, marketType: str, subType: Str = None) -> dict | None:
        featuresObj = self.safe_dict(initialFeatures, marketType)
        if subType is not None:
            featuresObj = self.safe_dict(featuresObj, subType)
        extendsStr = self.safe_string(featuresObj, 'extends')
        if extendsStr is not None:
            featuresObj = self.omit(featuresObj, 'extends')
            extendObj = self.features_mapper(initialFeatures, extendsStr)
            featuresObj = self.deep_extend(extendObj, featuresObj)
        # if exchange does not have that market-type (eg. future>inverse)
        if featuresObj is None:
            return None
        #
        # ### corrections ###
        #
        # createOrder
        if 'createOrder' in featuresObj:
            createOrder = self.extend({}, featuresObj['createOrder'])
            value = self.safe_dict(createOrder, 'attachedStopLossTakeProfit')
            createOrder['stopLoss'] = value
            createOrder['takeProfit'] = value
            if marketType == 'spot':
                # default 'hedged': false
                createOrder['hedged'] = False
                # default 'leverage': false
                if not ('leverage' in createOrder):
                    createOrder['leverage'] = False
            # default 'GTC' to true
            if self.safe_bool(createOrder['timeInForce'], 'GTC') is None:
                createOrder['timeInForce'] = self.extend(self.safe_dict(createOrder, 'timeInForce', {}), {
                    'GTC': True,
                })
            featuresObj['createOrder'] = createOrder
        # other methods
        keys = list(featuresObj.keys())
        for i in range(0, len(keys)):
            key = keys[i]
            featureBlock = self.safe_dict(featuresObj, key)
            if (key not in ['sandbox']) and featureBlock is not None:
                # default "symbolRequired" to false to all methods (except `createOrder`)
                if not ('symbolRequired' in featureBlock):
                    featureBlock['symbolRequired'] = (key in ['createOrder', 'createOrders', 'fetchOHLCV'])
                    featuresObj[key] = featureBlock
        return featuresObj

    def feature_value(self, symbol: str, methodName: Str = None, paramName: Str = None, defaultValue: object = None) -> object:
        """
        this method is a very deterministic to help users to know what feature is supported by the exchange
        :param str [symbol]: unified symbol
        :param str [methodName]: view currently supported methods: https://docs.ccxt.com/README?id=features
        :param str [paramName]: unified param value, like: `triggerPrice`, `stopLoss.triggerPrice` (check docs for supported param names)
        :param dict [defaultValue]: return default value if no result found
        :returns dict: returns feature value
        """
        market = self.market(symbol)
        return self.feature_value_by_type(market['type'], self.safe_string(market, 'subType'), methodName, paramName, defaultValue)

    def feature_value_by_type(self, marketType: str, subType: Str, methodName: Str = None, paramName: Str = None, defaultValue: object = None) -> object:
        """
        this method is a very deterministic to help users to know what feature is supported by the exchange
        :param str [marketType]: supported only: "spot", "swap", "future"
        :param str [subType]: supported only: "linear", "inverse"
        :param str [methodName]: view currently supported methods: https://docs.ccxt.com/README?id=features
        :param str [paramName]: unified param value (check docs for supported param names)
        :param dict [defaultValue]: return default value if no result found
        :returns dict: returns feature value
        """
        # if exchange does not yet have features manually implemented
        if self.features is None:
            return defaultValue
        if marketType is None:
            return defaultValue  # marketType is required
        # if marketType (e.g. 'option') does not exist in features
        if not (marketType in self.features):
            return defaultValue  # unsupported marketType, check "exchange.features" for details
        methodsContainer = self.safe_dict(self.features, marketType)
        # if marketType dict undefined
        if methodsContainer is None:
            return defaultValue
        if subType is None:
            if marketType != 'spot':
                return defaultValue  # subType is required for non-spot markets
        else:
            if not (subType in methodsContainer):
                return defaultValue  # unsupported subType, check "exchange.features" for details
            methodsContainer = self.safe_dict(methodsContainer, subType)
            # if subType dict undefined
            if methodsContainer is None:
                return defaultValue
        # if user wanted only marketType and didn't provide methodName, eg: featureIsSupported('spot')
        if methodName is None:
            if defaultValue is not None:
                return defaultValue
            return methodsContainer
        if not (methodName in methodsContainer):
            return defaultValue  # unsupported method, check "exchange.features" for details');
        # if user wanted only method and didn't provide `paramName`, eg: featureIsSupported('swap', 'linear', 'createOrder')
        if paramName is None:
            if defaultValue is not None:
                return defaultValue
            return methodsContainer[methodName]
        methodDict = self.safe_dict(methodsContainer, methodName)
        if methodDict is None:
            return defaultValue
        splited = paramName.split('.')  # can be only parent key (`stopLoss`) or with child (`stopLoss.triggerPrice`)
        parentKey = splited[0]
        subKey = self.safe_string(splited, 1)
        if not (parentKey in methodDict):
            return defaultValue  # unsupported paramName, check "exchange.features" for details');
        dictionary = self.safe_dict(methodDict, parentKey)
        if dictionary is None:
            # if the value is not dictionary but a scalar value (or undefined), return as is
            return methodDict[parentKey]
        # return as is, when calling without subKey eg: featureValueByType('spot', undefined, 'createOrder', 'stopLoss')
        if subKey is None:
            return methodDict[parentKey]
        # throw an exception for unsupported subKey
        if not (subKey in dictionary):
            return defaultValue  # unsupported subKey, check "exchange.features" for details
        subValue = dictionary[subKey]
        return None if self.is_empty_string(subValue) else subValue

    def orderbook_checksum_message(self, symbol: Str) -> str:
        if symbol is None:
            raise ArgumentsRequired(self.id + ' orderbookChecksumMessage() requires a symbol argument')
        return symbol + ' : orderbook data checksum validation failed. You can reconnect by calling watchOrderBook again or you can mute the error by setting exchange.options["watchOrderBook"]["checksum"] = false'

    def get_default_options(self) -> dict:
        return {
            # native-chain withdrawals of these currencies may need a destination tag / memo
            'withdrawTagRequiredCurrencies': [
                'XRP',
                'XLM',
                'EOS',
                'ATOM',
                'HBAR',
                'TON',
                'KAVA',
                'STX',
                'XEM',
                'IOST',
                'OSMO',
                'WAXP',
            ],
        }

    def safe_ledger_entry(self, entry: object, currency: Currency = None) -> LedgerEntry:
        currencyResolved = self.safe_currency(None, currency)
        direction = self.safe_string(entry, 'direction')
        before = self.safe_string(entry, 'before')
        after = self.safe_string(entry, 'after')
        amount = self.safe_string(entry, 'amount')
        if amount is not None:
            if before is None and after is not None:
                before = Precise.string_sub(after, amount)
            elif before is not None and after is None:
                after = Precise.string_add(before, amount)
        if before is not None and after is not None:
            if direction is None:
                if Precise.string_gt(before, after):
                    direction = 'out'
                if Precise.string_gt(after, before):
                    direction = 'in'
        rawFee = self.safe_dict(entry, 'fee')
        fee = None if (rawFee is None) else self.parse_fee_numeric(rawFee)
        timestamp = self.safe_integer(entry, 'timestamp')
        info = self.safe_dict(entry, 'info', {})
        return {
            'id': self.safe_string(entry, 'id'),
            'timestamp': timestamp,
            'datetime': self.iso8601(timestamp),
            'direction': direction,
            'account': self.safe_string(entry, 'account'),
            'referenceId': self.safe_string(entry, 'referenceId'),
            'referenceAccount': self.safe_string(entry, 'referenceAccount'),
            'type': self.safe_string(entry, 'type'),
            'currency': currencyResolved['code'],
            'amount': self.parse_number(amount),
            'before': self.parse_number(before),
            'after': self.parse_number(after),
            'status': self.safe_string(entry, 'status'),
            'fee': fee,
            'info': info,
        }

    def safe_currency_structure(self, currency: dict) -> CurrencyInterface:
        # derive data from networks: deposit, withdraw, active, fee, limits, precision
        # Skip dictionary checks and key enumeration when no networks were supplied.
        if 'networks' in currency:
            networks = self.safe_dict(currency, 'networks', {})
            keys = list(networks.keys())
            length = len(keys)
            for i in range(0, length):
                key = keys[i]
                network = self.safe_dict(networks, key, {})
                deposit = self.safe_bool(network, 'deposit')
                currencyDeposit = self.safe_bool(currency, 'deposit')
                if currencyDeposit is None or (deposit is True):
                    currency['deposit'] = deposit
                withdraw = self.safe_bool(network, 'withdraw')
                currencyWithdraw = self.safe_bool(currency, 'withdraw')
                if currencyWithdraw is None or (withdraw is True):
                    currency['withdraw'] = withdraw
                # find lowest fee (which is more desired)
                fee = self.safe_string(network, 'fee')
                feeMain = self.safe_string(currency, 'fee')
                if feeMain is None or Precise.string_lt(fee, feeMain):
                    currency['fee'] = self.parse_number(fee)
                # find lowest precision (which is more desired)
                precision = self.safe_string(network, 'precision')
                precisionMain = self.safe_string(currency, 'precision')
                if precisionMain is None or Precise.string_gt(precision, precisionMain):
                    currency['precision'] = self.parse_number(precision)
                # limits
                limits = self.safe_dict(network, 'limits')
                limitsMain = self.safe_dict(currency, 'limits', {})
                # deposits
                limitsDeposit = self.safe_dict(limits, 'deposit')
                limitsDepositMain = self.safe_dict(limitsMain, 'deposit', {})
                limitsDepositNew = {}
                limitsDepositMin = self.safe_string(limitsDeposit, 'min')
                limitsDepositMax = self.safe_string(limitsDeposit, 'max')
                limitsDepositMinMain = self.safe_string(limitsDepositMain, 'min')
                limitsDepositMaxMain = self.safe_string(limitsDepositMain, 'max')
                # find min
                if limitsDepositMinMain is None or Precise.string_lt(limitsDepositMin, limitsDepositMinMain):
                    limitsDepositNew['min'] = self.parse_number(limitsDepositMin)
                # find max
                if limitsDepositMaxMain is None or Precise.string_gt(limitsDepositMax, limitsDepositMaxMain):
                    limitsDepositNew['max'] = self.parse_number(limitsDepositMax)
                # withdrawals
                limitsWithdraw = self.safe_dict(limits, 'withdraw')
                limitsWithdrawMain = self.safe_dict(limitsMain, 'withdraw', {})
                limitsWithdrawNew = {}
                limitsWithdrawMin = self.safe_string(limitsWithdraw, 'min')
                limitsWithdrawMax = self.safe_string(limitsWithdraw, 'max')
                limitsWithdrawMinMain = self.safe_string(limitsWithdrawMain, 'min')
                limitsWithdrawMaxMain = self.safe_string(limitsWithdrawMain, 'max')
                # find min
                if limitsWithdrawMinMain is None or Precise.string_lt(limitsWithdrawMin, limitsWithdrawMinMain):
                    limitsWithdrawNew['min'] = self.parse_number(limitsWithdrawMin)
                # find max
                if limitsWithdrawMaxMain is None or Precise.string_gt(limitsWithdrawMax, limitsWithdrawMaxMain):
                    limitsWithdrawNew['max'] = self.parse_number(limitsWithdrawMax)
                currency['limits'] = self.extend(limitsMain, {
                    'deposit': self.extend(limitsDepositMain, limitsDepositNew),
                    'withdraw': self.extend(limitsWithdrawMain, limitsWithdrawNew),
                })
        # Avoid building nested limits when the exchange already supplied them.
        defaultLimits = None
        if not ('limits' in currency):
            defaultLimits = {
                'deposit': {
                    'min': None,
                    'max': None,
                },
                'withdraw': {
                    'min': None,
                    'max': None,
                },
            }
        return self.extend({
            'info': None,
            'id': None,
            'numericId': None,
            'code': None,
            'precision': None,
            'type': None,
            'name': None,
            'active': None,
            'deposit': None,
            'withdraw': None,
            'fee': None,
            'fees': {},
            'networks': {},
            'limits': defaultLimits,
        }, currency)

    def safe_market_structure(self, market: dict = None) -> Market:
        cleanStructure = {
            'id': None,
            'lowercaseId': None,
            'symbol': None,
            'base': None,
            'quote': None,
            'settle': None,
            'baseId': None,
            'quoteId': None,
            'settleId': None,
            'type': None,
            'spot': False,
            'margin': None,
            'swap': False,
            'future': False,
            'option': False,
            'index': None,
            'active': None,
            'contract': False,
            'linear': None,
            'inverse': None,
            'subType': None,
            'taker': None,
            'maker': None,
            'contractSize': None,
            'expiry': None,
            'expiryDatetime': None,
            'strike': None,
            'optionType': None,
            'precision': None,
            'limits': None,
            'marginModes': None,
            'created': None,
            'info': None,
        }
        # Keep field order but allocate nested defaults only when the exchange omitted them.
        result = self.extend(cleanStructure) if (market is None) else self.extend(cleanStructure, market)
        if (market is None) or not ('precision' in market):
            result['precision'] = {
                'amount': None,
                'price': None,
                'cost': None,
                'base': None,
                'quote': None,
            }
        if (market is None) or not ('limits' in market):
            result['limits'] = {
                'leverage': {
                    'min': None,
                    'max': None,
                },
                'amount': {
                    'min': None,
                    'max': None,
                },
                'price': {
                    'min': None,
                    'max': None,
                },
                'cost': {
                    'min': None,
                    'max': None,
                },
            }
        if (market is None) or not ('marginModes' in market):
            result['marginModes'] = {
                'cross': None,
                'isolated': None,
            }
        if self.safe_bool(result, 'spot', False):
            # The merged structure already contains these keys, so check their types directly.
            if not isinstance(result['contract'], bool):
                result['contract'] = False
            if not isinstance(result['swap'], bool):
                result['swap'] = False
            if not isinstance(result['future'], bool):
                result['future'] = False
            if not isinstance(result['option'], bool):
                result['option'] = False
            if not isinstance(result['index'], bool):
                result['index'] = False
        return result

    def set_markets(self, markets: object, currencies: object = None) -> dict[str, Market]:
        values = []
        # build the id index locally and publish it in one swap, so ws handlers never see a half-built table
        marketsById = {}
        # handle marketId conflicts
        # we insert spot markets first
        marketValues = self.sort_by(self.to_array(markets), 'spot', True, True)
        for i in range(0, len(marketValues)):
            value = self.safe_dict(marketValues, i, {})
            # strip undefined-valued keys from the parsed market before deepExtend,
            # otherwise an explicit `taker: undefined` (from safeMarketStructure)
            # would clobber the fee defaults from this.fees['trading'] in the merge
            valueDefined = {}
            valueKeys = list(value.keys())
            for j in range(0, len(valueKeys)):
                valueKey = valueKeys[j]
                if value[valueKey] is not None:
                    valueDefined[valueKey] = value[valueKey]
            market = self.deep_extend(self.safe_market_structure(), {
                'precision': self.precision,
                'limits': self.limits,
            }, self.fees['trading'], valueDefined)
            if self.safe_bool(market, 'linear', False):
                market['subType'] = 'linear'
            elif self.safe_bool(market, 'inverse', False):
                market['subType'] = 'inverse'
            else:
                market['subType'] = None
            id = self.safe_string(market, 'id', '')
            if not (id in marketsById):
                marketsById[id] = []
            marketsById[id].append(market)
            values.append(market)
        self.markets = self.map_to_safe_map(self.index_by(values, 'symbol'))
        self.markets_by_id = self.map_to_safe_map(marketsById)
        marketsSortedBySymbol = self.keysort(self.markets)
        marketsSortedById = self.keysort(self.markets_by_id)
        self.symbols = list(marketsSortedBySymbol.keys())
        self.ids = list(marketsSortedById.keys())
        numCurrencies = 0
        if currencies is not None:
            currenciesDict = self.extend({}, currencies)
            keys = list(currenciesDict.keys())
            numCurrencies = len(keys)
        if numCurrencies > 0:
            # currencies is always undefined when called in constructor but not when called from loadMarkets
            self.currencies = self.map_to_safe_map(self.deep_extend(self.currencies, currencies))
        else:
            baseCurrencies = []
            quoteCurrencies = []
            for i in range(0, len(values)):
                market = values[i]
                defaultCurrencyPrecision = 8 if (self.precisionMode == DECIMAL_PLACES) else self.parse_number('1e-8')
                marketPrecision = self.safe_dict(market, 'precision', {})
                if 'base' in market:
                    currency = self.safe_currency_structure({
                        'id': self.safe_string_2(market, 'baseId', 'base'),
                        'numericId': self.safe_integer(market, 'baseNumericId'),
                        'code': self.safe_string(market, 'base'),
                        'precision': self.safe_number_2(marketPrecision, 'base', 'amount', defaultCurrencyPrecision),
                    })
                    baseCurrencies.append(currency)
                if 'quote' in market:
                    currency = self.safe_currency_structure({
                        'id': self.safe_string_2(market, 'quoteId', 'quote'),
                        'numericId': self.safe_integer(market, 'quoteNumericId'),
                        'code': self.safe_string(market, 'quote'),
                        'precision': self.safe_number_2(marketPrecision, 'quote', 'price', defaultCurrencyPrecision),
                    })
                    quoteCurrencies.append(currency)
            baseCurrencies = self.sort_by(baseCurrencies, 'code', False, '')
            quoteCurrencies = self.sort_by(quoteCurrencies, 'code', False, '')
            self.baseCurrencies = self.map_to_safe_map(self.index_by(baseCurrencies, 'code'))
            self.quoteCurrencies = self.map_to_safe_map(self.index_by(quoteCurrencies, 'code'))
            groupedCurrencies = self.group_by((baseCurrencies + quoteCurrencies), 'code')
            codes = list(groupedCurrencies.keys())
            resultingCurrencies = []
            for i in range(0, len(codes)):
                code = codes[i]
                groupedCurrenciesCode = self.safe_list(groupedCurrencies, code, [])
                highestPrecisionCurrency = groupedCurrenciesCode[0]
                for j in range(1, len(groupedCurrenciesCode)):
                    currentCurrency = groupedCurrenciesCode[j]
                    currentPrecision = self.safe_number(currentCurrency, 'precision')
                    highestPrecision = self.safe_number(highestPrecisionCurrency, 'precision')
                    if (currentPrecision is None) or (highestPrecision is None):
                        continue
                    if self.precisionMode == TICK_SIZE:
                        if highestPrecision > currentPrecision:
                            highestPrecisionCurrency = currentCurrency
                    elif currentPrecision > highestPrecision:
                        highestPrecisionCurrency = currentCurrency
                resultingCurrencies.append(highestPrecisionCurrency)
            self.currencies = self.map_to_safe_map(self.deep_extend(self.currencies, self.index_by(self.sort_by(resultingCurrencies, 'code'), 'code')))
        self.currencies_by_id = self.index_by(self.currencies, 'id')
        currenciesSortedByCode = self.keysort(self.currencies)
        self.codes = list(currenciesSortedByCode.keys())
        if self.markets is None:
            raise ExchangeError(self.id + ' setMarkets() markets not set')
        return self.markets

    def set_markets_from_exchange(self, sourceExchange: object) -> 'BaseExchange':
        # Validate that both exchanges are of the same type
        if self.id != sourceExchange.id:
            raise ArgumentsRequired(self.id + ' shareMarkets() can only share markets with exchanges of the same type (got ' + sourceExchange.id + ')')
        # Validate that source exchange has loaded markets
        if (sourceExchange.markets is None) or (sourceExchange.markets is None):
            raise ExchangeError('setMarketsFromExchange() source exchange must have loaded markets first. Can call by using loadMarkets function')
        # Set all market-related data
        self.markets = sourceExchange.markets
        self.markets_by_id = sourceExchange.markets_by_id
        self.symbols = sourceExchange.symbols
        self.ids = sourceExchange.ids
        self.currencies = sourceExchange.currencies
        self.currencies_by_id = sourceExchange.currencies_by_id
        self.baseCurrencies = sourceExchange.baseCurrencies
        self.quoteCurrencies = sourceExchange.quoteCurrencies
        self.codes = sourceExchange.codes
        # check marketHelperProps
        sourceOptions = sourceExchange.options
        sourceExchangeHelpers = self.safe_list(sourceOptions, 'marketHelperProps', [])
        for i in range(0, len(sourceExchangeHelpers)):
            helper = self.safe_string(sourceExchangeHelpers, i, '')
            if sourceOptions[helper] is not None:
                self.options[helper] = sourceOptions[helper]
        return self

    def get_describe_for_extended_ws_exchange(self, currentRestInstance: object, parentRestInstance: object, wsBaseDescribe: dict) -> dict:
        extendedRestDescribe = self.deep_extend(parentRestInstance.describe(), currentRestInstance.describe())
        superWithRestDescribe = self.deep_extend(extendedRestDescribe, wsBaseDescribe)
        return superWithRestDescribe

    def safe_balance(self, balance: dict) -> Balances:
        balances = self.omit(balance, ['info', 'timestamp', 'datetime', 'free', 'used', 'total'])
        codes = list(balances.keys())
        freeBalance = {}
        usedBalance = {}
        totalBalance = {}
        debtBalance = {}
        for i in range(0, len(codes)):
            code = codes[i]
            total = self.safe_string(balances[code], 'total')
            free = self.safe_string(balances[code], 'free')
            used = self.safe_string(balances[code], 'used')
            debt = self.safe_string(balances[code], 'debt')
            if (total is None) and (free is not None) and (used is not None):
                total = Precise.string_add(free, used)
            if (free is None) and (total is not None) and (used is not None):
                free = Precise.string_sub(total, used)
            if (used is None) and (total is not None) and (free is not None):
                used = Precise.string_sub(total, free)
            freeBalance[code] = self.parse_number(free)
            usedBalance[code] = self.parse_number(used)
            totalBalance[code] = self.parse_number(total)
            entry = {
                'free': freeBalance[code],
                'used': usedBalance[code],
                'total': totalBalance[code],
            }
            if debt is not None:
                debtBalance[code] = self.parse_number(debt)
                entry['debt'] = debtBalance[code]
            balance[code] = self.extend(balances[code], entry)
        balance['free'] = freeBalance
        balance['used'] = usedBalance
        balance['total'] = totalBalance
        debtBalanceArray = list(debtBalance.keys())
        length = len(debtBalanceArray)
        if length != 0:
            balance['debt'] = debtBalance
        return balance

    def safe_order(self, order: dict, market: Market = None) -> Order:
        # parses numbers as strings
        # * it is important pass the trades as unparsed rawTrades
        orderDict = order
        if order is None:
            orderDict = {}
        amount = self.omit_zero(self.safe_string(orderDict, 'amount'))
        remaining = self.safe_string(orderDict, 'remaining')
        filled = self.safe_string(orderDict, 'filled')
        cost = self.safe_string(orderDict, 'cost')
        average = self.omit_zero(self.safe_string(orderDict, 'average'))
        price = self.omit_zero(self.safe_string(orderDict, 'price'))
        lastTradeTimeTimestamp = self.safe_integer(orderDict, 'lastTradeTimestamp')
        symbol = self.safe_string(orderDict, 'symbol')
        side = self.safe_string(orderDict, 'side')
        status = self.safe_string(orderDict, 'status')
        parseFilled = (filled is None)
        parseCost = (cost is None)
        parseLastTradeTimeTimestamp = (lastTradeTimeTimestamp is None)
        fee = self.safe_dict(orderDict, 'fee')
        parseFee = (fee is None)
        parseFees = self.safe_list(orderDict, 'fees') is None
        parseSymbol = symbol is None
        parseSide = side is None
        shouldParseFees = parseFee or parseFees
        tradeFeeCopies = []
        trades = []
        if parseFilled or parseCost or shouldParseFees:
            trades = self.safe_list(orderDict, 'trades', [])
            # Skip trade parsing for orders with no fills.
            rawTradesLength = len(trades)
            if rawTradesLength > 0:
                firstTrade = self.safe_dict(trades, 0)
                tradesAreParsed = ((firstTrade is not None) and ('info' in firstTrade) and ('id' in firstTrade))
                if not tradesAreParsed:
                    trades = self.parse_trades(trades, market)
            tradesLength = len(trades)
            if tradesLength > 0:
                if parseFilled:
                    filled = '0'
                if parseCost:
                    cost = '0'
                for i in range(0, len(trades)):
                    trade = trades[i]
                    if i == 0:
                        # move properties that are defined in trades up into the order
                        if parseSymbol:
                            orderDict['symbol'] = trade['symbol']
                        if parseSide:
                            orderDict['side'] = trade['side']
                        if self.safe_string(orderDict, 'type') is None:
                            orderDict['type'] = trade['type']
                        if self.safe_string(orderDict, 'id') is None:
                            orderDict['id'] = trade['order']
                    tradeAmount = self.safe_string(trade, 'amount')
                    if parseFilled and (tradeAmount is not None):
                        filled = Precise.string_add(filled, tradeAmount)
                    tradeCost = self.safe_string(trade, 'cost')
                    if parseCost and (tradeCost is not None):
                        cost = Precise.string_add(cost, tradeCost)
                    if parseSymbol:
                        symbol = self.safe_string(trade, 'symbol')
                    if parseSide:
                        side = self.safe_string(trade, 'side')
                    tradeTimestamp = self.safe_integer(trade, 'timestamp')
                    if parseLastTradeTimeTimestamp and (tradeTimestamp is not None):
                        if lastTradeTimeTimestamp is None or tradeTimestamp > lastTradeTimeTimestamp:
                            lastTradeTimeTimestamp = tradeTimestamp
                    if shouldParseFees:
                        tradeFees = self.safe_list(trade, 'fees')
                        if tradeFees is not None:
                            for j in range(0, len(tradeFees)):
                                tradeFee = tradeFees[j]
                                tradeFeeCopies.append(self.extend({}, tradeFee))
                        else:
                            tradeFee = self.safe_dict(trade, 'fee')
                            if tradeFee is not None:
                                tradeFeeCopies.append(self.extend({}, tradeFee))
        # Skip fee aggregation when neither the order nor its trades report fees.
        tradeFeeCount = len(tradeFeeCopies)
        if parseFee and parseFees and (tradeFeeCount == 0):
            orderDict['fees'] = []
        elif shouldParseFees:
            fees = (self.safe_list(orderDict, 'fees', []) + tradeFeeCopies)
            reducedFees = fees
            if self.reduceFees:
                reducedFees = self.reduce_fees_by_currency(fees)
            reducedLength = len(reducedFees)
            numericFees = []
            for i in range(0, len(reducedFees)):
                numericFees.append(self.parse_fee_numeric(reducedFees[i]))
                if parseFee and (reducedLength == 1):
                    orderDict['fee'] = self.parse_fee_numeric(reducedFees[i])
            if not parseFee and (reducedLength == 0):
                # copy fee to avoid modification by reference
                orderDict['fees'] = [self.parse_fee_numeric(fee)]
            else:
                orderDict['fees'] = numericFees
        if amount is None:
            # ensure amount = filled + remaining
            if filled is not None and remaining is not None:
                amount = Precise.string_add(filled, remaining)
            elif status == 'closed':
                amount = filled
        if filled is None:
            if amount is not None and remaining is not None:
                filled = Precise.string_sub(amount, remaining)
            elif status == 'closed' and amount is not None:
                filled = amount
        if remaining is None:
            if amount is not None and filled is not None:
                remaining = Precise.string_sub(amount, filled)
            elif status == 'closed':
                remaining = '0'
        # Defer market lookups and decimal math until we need to derive average or cost.
        calculateAverage = (average is None) and (filled is not None) and (cost is not None) and Precise.string_gt(filled, '0')
        calculateCost = parseCost and (filled is not None) and ((average is not None) or (price is not None) or calculateAverage)
        if calculateAverage or calculateCost:
            inverse = self.safe_bool(market, 'inverse', False)
            contractSize = self.number_to_string(self.safe_value(market, 'contractSize', 1))
            filledTimesContractSize = Precise.string_mul(filled, contractSize)
            if calculateAverage:
                average = Precise.string_div(filledTimesContractSize, cost) if (inverse) else Precise.string_div(cost, filledTimesContractSize)
            if parseCost and ((average is not None) or (price is not None)):
                multiplyPrice = price if (average is None) else average
                cost = Precise.string_div(filledTimesContractSize, multiplyPrice) if (inverse) else Precise.string_mul(filledTimesContractSize, multiplyPrice)
        # support for market orders
        orderType = self.safe_string(orderDict, 'type')
        if (orderType == 'market') and ((price is None) or Precise.string_equals(price, '0')):
            price = average
        # we have trades with string values at this point so we will mutate them
        numericTrades = []
        for i in range(0, len(trades)):
            entry = self.extend({}, self.safe_dict(trades, i, {}))
            entry['amount'] = self.safe_number(entry, 'amount')
            entry['price'] = self.safe_number(entry, 'price')
            entry['cost'] = self.safe_number(entry, 'cost')
            tradeFee = self.safe_dict(entry, 'fee', {})
            tradeFee['cost'] = self.safe_number(tradeFee, 'cost')
            if 'rate' in tradeFee:
                tradeFee['rate'] = self.safe_number(tradeFee, 'rate')
            entryFees = self.safe_list(entry, 'fees')
            numericEntryFees = []
            if entryFees is not None:
                for j in range(0, len(entryFees)):
                    entryFee = self.extend({}, self.safe_dict(entryFees, j, {}))
                    entryFee['cost'] = self.safe_number(entryFee, 'cost')
                    numericEntryFees.append(entryFee)
            entry['fees'] = numericEntryFees
            entry['fee'] = tradeFee
            numericTrades.append(entry)
        trades = numericTrades
        timeInForce = self.safe_string(orderDict, 'timeInForce')
        requestedPostOnly = self.safe_bool(orderDict, 'postOnly')
        postOnly = requestedPostOnly
        # Only look up trigger prices for market orders missing timeInForce.
        if timeInForce is None:
            if (orderType == 'market') and (self.safe_string(orderDict, 'triggerPrice') is None) and (self.safe_string(orderDict, 'stopLossPrice') is None) and (self.safe_string(orderDict, 'takeProfitPrice') is None):
                timeInForce = 'IOC'
            # allow postOnly override
            if requestedPostOnly is True:
                timeInForce = 'PO'
        elif requestedPostOnly is None:
            postOnly = timeInForce == 'PO'
        timestamp = self.safe_integer(orderDict, 'timestamp')
        lastUpdateTimestamp = self.safe_integer(orderDict, 'lastUpdateTimestamp')
        datetime = self.safe_string(orderDict, 'datetime')
        if datetime is None:
            datetime = self.iso8601(timestamp)
        triggerPrice = self.parse_number(self.safe_string_2(orderDict, 'triggerPrice', 'stopPrice'))
        takeProfitPrice = self.parse_number(self.safe_string(orderDict, 'takeProfitPrice'))
        stopLossPrice = self.parse_number(self.safe_string(orderDict, 'stopLossPrice'))
        return self.extend(orderDict, {
            'id': self.safe_string(orderDict, 'id'),
            'clientOrderId': self.safe_string(orderDict, 'clientOrderId'),
            'timestamp': timestamp,
            'datetime': datetime,
            'symbol': symbol,
            'type': orderType,
            'side': side,
            'lastTradeTimestamp': lastTradeTimeTimestamp,
            'lastUpdateTimestamp': lastUpdateTimestamp,
            'price': self.parse_number(price),
            'amount': self.parse_number(amount),
            'cost': self.parse_number(cost),
            'average': self.parse_number(average),
            'filled': self.parse_number(filled),
            'remaining': self.parse_number(remaining),
            'timeInForce': timeInForce,
            'postOnly': postOnly,
            'trades': trades,
            'reduceOnly': self.safe_bool(orderDict, 'reduceOnly'),
            'stopPrice': triggerPrice,
            'triggerPrice': triggerPrice,
            'takeProfitPrice': takeProfitPrice,
            'stopLossPrice': stopLossPrice,
            'status': status,
            'fee': self.safe_dict(orderDict, 'fee'),
        })

    def parse_orders(self, orders: list, market: Market = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        #
        # the value of orders is either a dict or a list
        #
        # dict
        #
        #     {
        #         'id1': { ... },
        #         'id2': { ... },
        #         'id3': { ... },
        #         ...
        #     }
        #
        # list
        #
        #     [
        #         { 'id': 'id1', ... },
        #         { 'id': 'id2', ... },
        #         { 'id': 'id3', ... },
        #         ...
        #     ]
        #
        if orders is None:
            return []
        results = []
        if isinstance(orders, list):
            for i in range(0, len(orders)):
                parsed = self.parse_order(self.safe_dict(orders, i, {}), market)  # don't inline this call
                order = self.extend(parsed, params)
                results.append(order)
        else:
            noExtraKeys = {}
            return self.parse_orders(self.add_key_in_array_items(self.extend(orders, noExtraKeys), 'id'), market, since, limit, params)
        results = self.sort_by(results, 'timestamp')
        symbol = self.safe_string(market, 'symbol')
        return self.filter_by_symbol_since_limit(results, symbol, since, limit)

    def calculate_fee_with_rate(self, symbol: str, type: str, side: str, amount: float, price: float, takerOrMaker: str = 'taker', feeRate: Num = None, params: dict = {}) -> dict:
        if type == 'market' and takerOrMaker == 'maker':
            raise ArgumentsRequired(self.id + ' calculateFee() - you have provided incompatible arguments - "market" type order can not be "maker". Change either the "type" or the "takerOrMaker" argument to calculate the fee.')
        markets = self.markets
        if markets is None:
            raise ExchangeError(self.id + ' markets not loaded')
        market = self.safe_dict(markets, symbol, {})
        feeSide = self.safe_string(market, 'feeSide', 'quote')
        useQuote = None
        if feeSide == 'get':
            # the fee is always in the currency you get
            useQuote = side == 'sell'
        elif feeSide == 'give':
            # the fee is always in the currency you give
            useQuote = side == 'buy'
        else:
            # the fee is always in feeSide currency
            useQuote = feeSide == 'quote'
        cost = self.number_to_string(amount)
        key = None
        if useQuote:
            priceString = self.number_to_string(price)
            cost = Precise.string_mul(cost, priceString)
            key = 'quote'
        else:
            key = 'base'
        # for derivatives, the fee is in 'settle' currency
        if not self.safe_bool(market, 'spot', False):
            key = 'settle'
        # even if `takerOrMaker` argument was set to 'maker', for 'market' orders we should forcefully override it to 'taker'
        takerOrMakerResolved = 'taker' if (type == 'market') else takerOrMaker
        rate = self.number_to_string(feeRate) if (feeRate is not None) else self.safe_string(market, takerOrMakerResolved)
        cost = Precise.string_mul(cost, rate)
        return {
            'type': takerOrMakerResolved,
            'currency': market[key],
            'rate': self.parse_number(rate),
            'cost': self.parse_number(cost),
        }

    def calculate_fee(self, symbol: str, type: str, side: str, amount: float, price: float, takerOrMaker: str = 'taker', params: dict = {}) -> dict:
        """
        calculates the presumptive fee that would be charged for an order
        :param str symbol: unified market symbol
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade, in units of the base currency on most exchanges, or number of contracts
        :param float price: the price for the order to be filled at, in units of the quote currency
        :param str takerOrMaker: 'taker' or 'maker'
        :param dict params:
        :returns dict: contains the rate, the percentage multiplied to the order amount to obtain the fee amount, and cost, the total value of the fee in units of the quote currency, for the order
        """
        return self.calculate_fee_with_rate(symbol, type, side, amount, price, takerOrMaker, None, params)

    def safe_liquidation(self, liquidation: dict, market: Market = None) -> Liquidation:
        contracts = self.safe_string(liquidation, 'contracts')
        contractSize = self.safe_string(market, 'contractSize')
        price = self.safe_string(liquidation, 'price')
        baseValue = self.safe_string(liquidation, 'baseValue')
        quoteValue = self.safe_string(liquidation, 'quoteValue')
        if (baseValue is None) and (contracts is not None) and (contractSize is not None) and (price is not None):
            baseValue = Precise.string_mul(contracts, contractSize)
        if (quoteValue is None) and (baseValue is not None) and (price is not None):
            quoteValue = Precise.string_mul(baseValue, price)
        liquidation['contracts'] = self.parse_number(contracts)
        liquidation['contractSize'] = self.parse_number(contractSize)
        liquidation['price'] = self.parse_number(price)
        liquidation['baseValue'] = self.parse_number(baseValue)
        liquidation['quoteValue'] = self.parse_number(quoteValue)
        return liquidation

    def safe_trade(self, trade: dict, market: Market = None) -> Trade:
        amount = self.safe_string(trade, 'amount')
        price = self.safe_string(trade, 'price')
        cost = self.safe_string(trade, 'cost')
        # Avoid contract lookups and decimal math unless we can derive cost.
        if (cost is None) and (price is not None) and (amount is not None):
            contractSize = self.safe_string(market, 'contractSize')
            if contractSize is None:
                cost = Precise.string_mul(price, amount)
            else:
                inverse = self.safe_bool(market, 'inverse', False)
                multiplyPrice = Precise.string_div('1', price) if (inverse) else price
                cost = Precise.string_mul(Precise.string_mul(multiplyPrice, contractSize), amount)
        # Bypass fee parsing for public trades without fee data.
        if (self.safe_dict(trade, 'fee') is None) and (self.safe_list(trade, 'fees') is None):
            emptyFee = {
                'cost': None,
                'currency': None,
            }
            trade['fee'] = emptyFee
            trade['fees'] = []
        else:
            resultFee, resultFees = self.parsed_fee_and_fees(trade)
            trade['fee'] = resultFee
            trade['fees'] = resultFees
        trade['amount'] = self.parse_number(amount)
        trade['price'] = self.parse_number(price)
        trade['cost'] = self.parse_number(cost)
        return trade

    def create_ccxt_trade_id(self, timestamp: Int = None, side: Str = None, amount: Str = None, price: Str = None, takerOrMaker: Str = None) -> Str:
        # this approach is being used by multiple exchanges (mexc, woo, coinsbit, dydx, ...)
        if timestamp is not None:
            id = self.number_to_string(timestamp)
            if side is not None:
                id += '-' + side
            if amount is not None:
                id += '-' + amount
            if price is not None:
                id += '-' + price
            if takerOrMaker is not None:
                id += '-' + takerOrMaker
            return id
        return None

    def parsed_fee_and_fees(self, container: dict) -> list:
        parsedFees = []
        fee = self.safe_dict(container, 'fee')
        feeDefined = fee is not None
        feesDefined = self.safe_list(container, 'fees') is not None
        if not feeDefined and not feesDefined:
            # the common case for public trades: the fee is empty and `fees` is an empty array
            emptyFee = {
                'cost': None,
                'currency': None,
            }
            return [emptyFee, parsedFees]
        # parsing only if at least one of them is defined
        if feeDefined or feesDefined:
            feeList = []
            if fee is not None:
                fee = self.parse_fee_numeric(fee)
                feeList.append(fee)
            # when 'fees' are not set, the single fee is the list, otherwise reparse them
            rawFees = (self.safe_list(container, 'fees', feeList) + [])
            reducedFees = rawFees
            if self.reduceFees:
                reducedFees = self.reduce_fees_by_currency(rawFees)
            reducedLength = len(reducedFees)
            for i in range(0, len(reducedFees)):
                parsedFees.append(self.parse_fee_numeric(reducedFees[i]))
                if reducedLength == 1:
                    fee = self.parse_fee_numeric(reducedFees[i])
            if reducedLength == 0:
                fee = None
        # in case `fee & fees` are undefined, the fee is empty and `fees` is an empty array
        if fee is None:
            fee = {
                'cost': None,
                'currency': None,
            }
        return [self.extend({}, fee), parsedFees]

    def parse_fee_numeric(self, fee: dict) -> FeeInterface:
        result = self.extend({}, fee)
        result['cost'] = self.safe_number(result, 'cost')  # ensure numeric
        if 'rate' in result:
            result['rate'] = self.safe_number(result, 'rate')
        return result

    def find_nearest_ceiling(self, arr: list[float], providedValue: float) -> float:
        #  i.e. findNearestCeiling ([ 10, 30, 50],  23) returns 30
        length = len(arr)
        for i in range(0, length):
            current = arr[i]
            if providedValue <= current:
                return current
        return arr[length - 1]

    def add_key_in_array_items(self, obj: dict, keyName: str) -> list[dict]:
        result = []
        objDict = self.extend({}, obj)
        keys = list(objDict.keys())
        for i in range(0, len(keys)):
            key = keys[i]
            item = obj[key]
            if item is None:
                continue
            itemWithKey = self.extend({}, item)
            itemWithKey[keyName] = key
            result.append(itemWithKey)
        return result

    def invert_flat_string_dictionary(self, dict: dict) -> dict:
        reversed = {}
        keys = list(dict.keys())
        for i in range(0, len(keys)):
            key = keys[i]
            value = dict[key]
            if isinstance(value, str):
                reversed[value] = key
        return reversed

    def string_to_base16(self, str: object) -> str:
        return '0x' + self.binary_to_base16(self.base64_to_binary(self.string_to_base64(str)))

    def reduce_fees_by_currency(self, fees: list) -> list[dict]:
        #
        # this function takes a list of fee structures having the following format
        #
        #     string = true
        #
        #     [
        #         { 'currency': 'BTC', 'cost': '0.1' },
        #         { 'currency': 'BTC', 'cost': '0.2'  },
        #         { 'currency': 'BTC', 'cost': '0.2', 'rate': '0.00123' },
        #         { 'currency': 'BTC', 'cost': '0.4', 'rate': '0.00123' },
        #         { 'currency': 'BTC', 'cost': '0.5', 'rate': '0.00456' },
        #         { 'currency': 'USDT', 'cost': '12.3456' },
        #     ]
        #
        #     string = false
        #
        #     [
        #         { 'currency': 'BTC', 'cost': 0.1 },
        #         { 'currency': 'BTC', 'cost': 0.2 },
        #         { 'currency': 'BTC', 'cost': 0.2, 'rate': 0.00123 },
        #         { 'currency': 'BTC', 'cost': 0.4, 'rate': 0.00123 },
        #         { 'currency': 'BTC', 'cost': 0.5, 'rate': 0.00456 },
        #         { 'currency': 'USDT', 'cost': 12.3456 },
        #     ]
        #
        # and returns a reduced fee list, where fees are summed per currency and rate (if any)
        #
        #     string = true
        #
        #     [
        #         { 'currency': 'BTC', 'cost': '0.4'  },
        #         { 'currency': 'BTC', 'cost': '0.6', 'rate': '0.00123' },
        #         { 'currency': 'BTC', 'cost': '0.5', 'rate': '0.00456' },
        #         { 'currency': 'USDT', 'cost': '12.3456' },
        #     ]
        #
        #     string  = false
        #
        #     [
        #         { 'currency': 'BTC', 'cost': 0.3  },
        #         { 'currency': 'BTC', 'cost': 0.6, 'rate': 0.00123 },
        #         { 'currency': 'BTC', 'cost': 0.5, 'rate': 0.00456 },
        #         { 'currency': 'USDT', 'cost': 12.3456 },
        #     ]
        #
        reduced = {}
        feesList = self.to_array(fees)
        for i in range(0, len(feesList)):
            fee = feesList[i]
            code = self.safe_string(fee, 'currency')
            feeCurrencyCode = code if (code is not None) else str(i)
            if feeCurrencyCode is not None:
                rate = self.safe_string(fee, 'rate')
                cost = self.safe_string(fee, 'cost')
                if cost is None:
                    # omit undefined cost, as it does not make sense, however, don't omit '0' costs, as they still make sense
                    continue
                rates = self.safe_dict(reduced, feeCurrencyCode, {})
                rateKey = '' if (rate is None) else rate
                if rateKey in rates:
                    previousCost = self.safe_string(rates[rateKey], 'cost')
                    summedRateFee = {
                        'currency': code,
                        'cost': Precise.string_add(previousCost, cost),
                    }
                    if rate is not None:
                        summedRateFee['rate'] = rate
                    rates[rateKey] = summedRateFee
                else:
                    newRateFee = {
                        'currency': code,
                        'cost': cost,
                    }
                    if rate is not None:
                        newRateFee['rate'] = rate
                    rates[rateKey] = newRateFee
                reduced[feeCurrencyCode] = rates
        result = []
        feeValues = list(reduced.values())
        for i in range(0, len(feeValues)):
            feeValue = self.safe_dict(feeValues, i, {})
            reducedFeeValues = list(feeValue.values())
            result = (result + reducedFeeValues)
        return result

    def safe_ticker(self, ticker: dict, market: Market = None) -> Ticker:
        open = self.omit_zero(self.safe_string(ticker, 'open'))
        close = self.omit_zero(self.safe_string_2(ticker, 'close', 'last'))
        change = self.safe_string(ticker, 'change')  # change can be a legitimate zero on a flat day, do not omitZero it, see https://github.com/ccxt/ccxt/issues/25971
        percentage = self.omit_zero(self.safe_string(ticker, 'percentage'))
        average = self.omit_zero(self.safe_string(ticker, 'average'))
        vwap = self.safe_string(ticker, 'vwap')
        baseVolume = self.safe_string(ticker, 'baseVolume')
        quoteVolume = self.safe_string(ticker, 'quoteVolume')
        # Skip decimal division when either volume is missing.
        if (vwap is None) and (baseVolume is not None) and (quoteVolume is not None):
            vwap = Precise.string_div(self.omit_zero(quoteVolume), baseVolume)
        # calculate open
        if change is not None:
            if close is None and average is not None:
                close = Precise.string_add(average, Precise.string_div(change, '2'))
            if open is None and close is not None:
                open = Precise.string_sub(close, change)
        elif percentage is not None:
            if close is None and average is not None:
                openAddClose = Precise.string_mul(average, '2')
                # openAddClose = open * (1 + (100 + percentage)/100)
                denominator = Precise.string_add('2', Precise.string_div(percentage, '100'))
                calcOpen = open if (open is not None) else Precise.string_div(openAddClose, denominator)
                close = Precise.string_mul(calcOpen, Precise.string_add('1', Precise.string_div(percentage, '100')))
            if open is None and close is not None:
                open = Precise.string_div(close, Precise.string_add('1', Precise.string_div(percentage, '100')))
        # change
        if change is None:
            if close is not None and open is not None:
                change = Precise.string_sub(close, open)
            elif close is not None and percentage is not None:
                change = Precise.string_mul(Precise.string_div(percentage, '100'), Precise.string_div(close, '100'))
            elif open is not None and percentage is not None:
                change = Precise.string_mul(open, Precise.string_div(percentage, '100'))
        # calculate things according to "open" (similar can be done with "close")
        if open is not None:
            # percentage (using change)
            if percentage is None and change is not None:
                percentage = Precise.string_mul(Precise.string_div(change, open), '100')
            # close (using change)
            if close is None and change is not None:
                close = Precise.string_add(open, change)
            # close (using average)
            if close is None and average is not None:
                # average is the midpoint of open and close, so twice it is their sum
                close = Precise.string_sub(Precise.string_mul(average, '2'), open)
            # average
            if average is None and close is not None:
                precision = 18
                if market is not None and self.is_tick_precision():
                    marketPrecision = self.safe_dict(market, 'precision')
                    precisionPrice = self.safe_string(marketPrecision, 'price')
                    if precisionPrice is not None:
                        precision = self.precision_from_string(precisionPrice)
                average = Precise.string_div(Precise.string_add(open, close), '2', precision)
        # timestamp and symbol operations don't belong in safeTicker
        # they should be done in the derived classes
        closeParsed = self.parse_number(self.omit_zero(close))
        return self.extend(ticker, {
            'bid': self.parse_number(self.omit_zero(self.safe_string(ticker, 'bid'))),
            'bidVolume': self.safe_number(ticker, 'bidVolume'),
            'ask': self.parse_number(self.omit_zero(self.safe_string(ticker, 'ask'))),
            'askVolume': self.safe_number(ticker, 'askVolume'),
            'high': self.parse_number(self.omit_zero(self.safe_string(ticker, 'high'))),
            'low': self.parse_number(self.omit_zero(self.safe_string(ticker, 'low'))),
            'open': self.parse_number(self.omit_zero(open)),
            'close': closeParsed,
            'last': closeParsed,
            'change': self.parse_number(change),
            'percentage': self.parse_number(percentage),
            'average': self.parse_number(average),
            'vwap': self.parse_number(vwap),
            'baseVolume': self.parse_number(baseVolume),
            'quoteVolume': self.parse_number(quoteVolume),
            'previousClose': self.safe_number(ticker, 'previousClose'),
            'indexPrice': self.safe_number(ticker, 'indexPrice'),
            'markPrice': self.safe_number(ticker, 'markPrice'),
        })

    def fetch_borrow_rate(self, code: str, amount: float, params: dict = {}) -> dict:
        raise NotSupported(self.id + ' fetchBorrowRate is deprecated, please use fetchCrossBorrowRate or fetchIsolatedBorrowRate instead')

    def repay_cross_margin(self, code: str, amount: float, params: dict = {}) -> MarginLoan:
        raise NotSupported(self.id + ' repayCrossMargin is not support yet')

    def repay_isolated_margin(self, symbol: str, code: str, amount: float, params: dict = {}) -> MarginLoan:
        raise NotSupported(self.id + ' repayIsolatedMargin is not support yet')

    def borrow_cross_margin(self, code: str, amount: float, params: dict = {}) -> MarginLoan:
        raise NotSupported(self.id + ' borrowCrossMargin is not support yet')

    def borrow_isolated_margin(self, symbol: str, code: str, amount: float, params: dict = {}) -> MarginLoan:
        raise NotSupported(self.id + ' borrowIsolatedMargin is not support yet')

    def borrow_margin(self, code: str, amount: float, symbol: Str = None, params: dict = {}) -> MarginLoan:
        raise NotSupported(self.id + ' borrowMargin is deprecated, please use borrowCrossMargin or borrowIsolatedMargin instead')

    def repay_margin(self, code: str, amount: float, symbol: Str = None, params: dict = {}) -> MarginLoan:
        raise NotSupported(self.id + ' repayMargin is deprecated, please use repayCrossMargin or repayIsolatedMargin instead')

    def fetch_ohlcv(self, symbol: str, timeframe: str = '1m', since: Int = None, limit: Int = None, params: dict = {}) -> list[list]:
        message = ''
        if self.has['fetchTrades'] is not None and self.has['fetchTrades'] is not False:
            message = '. If you want to build OHLCV candles from trade executions data, visit https://github.com/ccxt/ccxt/tree/master/examples/ and see "build-ohlcv-bars" file'
        raise NotSupported(self.id + ' fetchOHLCV() is not supported yet' + message)

    def fetch_spot_ohlcv(self, symbol: str, timeframe: str = '1m', since: Int = None, limit: Int = None, params: dict = {}) -> list[list]:
        raise NotSupported(self.id + ' fetchSpotOHLCV() is not supported yet')

    def fetch_contract_ohlcv(self, symbol: str, timeframe: str = '1m', since: Int = None, limit: Int = None, params: dict = {}) -> list[list]:
        raise NotSupported(self.id + ' fetchContractOHLCV() is not supported yet')

    def fetch_ohlcv_ws(self, symbol: str, timeframe: str = '1m', since: Int = None, limit: Int = None, params: dict = {}) -> list[list]:
        message = ''
        if self.has['fetchTradesWs'] is not None and self.has['fetchTradesWs'] is not False:
            message = '. If you want to build OHLCV candles from trade executions data, visit https://github.com/ccxt/ccxt/tree/master/examples/ and see "build-ohlcv-bars" file'
        raise NotSupported(self.id + ' fetchOHLCVWs() is not supported yet. Try using fetchOHLCV instead.' + message)

    def watch_ohlcv(self, symbol: str, timeframe: str = '1m', since: Int = None, limit: Int = None, params: dict = {}) -> list[list]:
        raise NotSupported(self.id + ' watchOHLCV() is not supported yet')

    def convert_trading_view_to_ohlcv(self, ohlcvs: dict, timestamp: str = 't', open: str = 'o', high: str = 'h', low: str = 'l', close: str = 'c', volume: str = 'v', ms: bool = False) -> list[list]:
        result = []
        timestamps = self.safe_list(ohlcvs, timestamp, [])
        opens = self.safe_list(ohlcvs, open, [])
        highs = self.safe_list(ohlcvs, high, [])
        lows = self.safe_list(ohlcvs, low, [])
        closes = self.safe_list(ohlcvs, close, [])
        volumes = self.safe_list(ohlcvs, volume, [])
        for i in range(0, len(timestamps)):
            timestampValue = self.safe_integer(timestamps, i) if ms else self.safe_timestamp(timestamps, i)
            result.append([
                timestampValue,
                self.safe_number(opens, i),
                self.safe_number(highs, i),
                self.safe_number(lows, i),
                self.safe_number(closes, i),
                self.safe_number(volumes, i),
            ])
        return result

    def convert_ohlcv_to_trading_view(self, ohlcvs: list[list[float]], timestamp: str = 't', open: str = 'o', high: str = 'h', low: str = 'l', close: str = 'c', volume: str = 'v', ms: bool = False) -> dict:
        result = {}
        result[timestamp] = []
        result[open] = []
        result[high] = []
        result[low] = []
        result[close] = []
        result[volume] = []
        for i in range(0, len(ohlcvs)):
            ohlcv = ohlcvs[i]
            rawTs = self.safe_integer(ohlcv, 0)
            ts = rawTs
            if not ms and (rawTs is not None):
                ts = self.parse_to_int(rawTs / 1000)
            resultTimestamp = result[timestamp]
            resultTimestamp.append(ts)
            resultOpen = result[open]
            resultOpen.append(ohlcv[1])
            resultHigh = result[high]
            resultHigh.append(ohlcv[2])
            resultLow = result[low]
            resultLow.append(ohlcv[3])
            resultClose = result[close]
            resultClose.append(ohlcv[4])
            resultVolume = result[volume]
            resultVolume.append(ohlcv[5])
        return result

    def fetch_web_endpoint(self, method: str, endpointMethod: str, returnAsJson: bool, startRegex: Str = None, endRegex: Str = None) -> object:
        options = self.safe_dict(self.options, method, {})
        muteOnFailure = self.safe_bool(options, 'webApiMuteFailure', True)
        try:
            # if it was not explicitly disabled, then don't fetch
            if not self.safe_bool(options, 'webApiEnable', True):
                return None
            maxRetries = self.safe_integer(options, 'webApiRetries', 10)
            response = None
            shouldBreak = False
            for retry in range(0, maxRetries):
                try:
                    response = getattr(self, endpointMethod)({})
                    shouldBreak = True
                    break
                except Exception as e:
                    if retry + 1 >= maxRetries:
                        raise e
                if shouldBreak:
                    break  # this is needed because of GO
            if response is None:
                raise NullResponse(self.id + ' fetchWebEndpoint() returned empty content')
            if not isinstance(response, str):
                if (startRegex is not None) or (endRegex is not None):
                    raise BadResponse(self.id + ' fetchWebEndpoint() returned non-string content')
                return response
            content = response
            if startRegex is not None:
                splitted_by_start = content.split(startRegex)
                startLen = len(splitted_by_start)
                if startLen < 2:
                    raise NullResponse(self.id + ' fetchWebEndpoint() returned empty content')
                content = splitted_by_start[1]  # we need second part after start
            if endRegex is not None:
                splitted_by_end = content.split(endRegex)
                endLen = len(splitted_by_end)
                if endLen < 1:
                    raise NullResponse(self.id + ' fetchWebEndpoint() returned empty content')
                content = splitted_by_end[0]  # we need first part after start
            if returnAsJson is True:
                jsoned = self.parse_json(content.strip())  # content should be trimmed before json parsing
                if (jsoned is not None) and (jsoned is not None):
                    return jsoned  # if parsing was not successfull, exception should be thrown
                else:
                    raise BadResponse('could not parse the response into json')
            else:
                return content
        except Exception as e:
            if not muteOnFailure:
                raise BadResponse(self.id + ' ' + method + '() failed to fetch correct data from website. Probably webpage markup has been changed, breaking the page custom parser.')
        return None

    def market_ids(self, symbols: Strings = None) -> Strings:
        """
        :param str[]|None symbols: list of unified symbols
        :returns str[]|None: list of exchange-specific market ids
        Overloads: non-null `string[]` input yields `string[]`; optional input yields `Strings`.
        """
        if symbols is None:
            return symbols
        result = []
        for i in range(0, len(symbols)):
            id = self.market_id(symbols[i])
            if id is not None:
                result.append(id)
        return result

    def currency_ids(self, codes: Strings = None) -> Strings:
        if codes is None:
            return codes
        result = []
        for i in range(0, len(codes)):
            id = self.currency_id(codes[i])
            if id is not None:
                result.append(id)
        return result

    def markets_for_symbols(self, symbols: Strings = None) -> list[Market] | None:
        if symbols is None:
            return None
        result = []
        for i in range(0, len(symbols)):
            result.append(self.market(symbols[i]))
        return result

    def market_symbols(self, symbols: Strings = None, type: Str = None, allowEmpty: bool = True, sameTypeOnly: bool = False, sameSubTypeOnly: bool = False) -> Strings:
        """
        :param str[]|None symbols: list of unified symbols
        :param str|None type: filter by market type
        :param boolean allowEmpty: whether empty/None symbols is allowed
        :param boolean sameTypeOnly: require all markets to share type
        :param boolean sameSubTypeOnly: require all markets to share linear/inverse subType
        :returns str[]|None: validated unified symbols
        Overloads: `allowEmpty: False` or non-null `string[]` input yields `string[]`; permissive form yields `Strings`.
        """
        if symbols is None:
            if not allowEmpty:
                raise ArgumentsRequired(self.id + ' empty list of symbols is not supported')
            return None
        symbolsLength = len(symbols)
        if (symbolsLength == 0) and not allowEmpty:
            raise ArgumentsRequired(self.id + ' empty list of symbols is not supported')
        result = []
        marketType = None
        isLinearSubType = None
        for i in range(0, len(symbols)):
            market = self.market(symbols[i])
            if sameTypeOnly and (marketType is not None):
                if market['type'] != marketType:
                    raise BadRequest(self.id + ' symbols must be of the same type, either ' + marketType + ' or ' + market['type'] + '.')
            if sameSubTypeOnly and (isLinearSubType is not None):
                if market['linear'] != isLinearSubType:
                    raise BadRequest(self.id + ' symbols must be of the same subType, either linear or inverse.')
            if type is not None and market['type'] != type:
                raise BadRequest(self.id + ' symbols must be of the same type ' + type + '. If the type is incorrect you can change it in options or the params of the request')
            marketType = market['type']
            if not market['spot']:
                isLinearSubType = market['linear']
            symbol = self.safe_string(market, 'symbol', symbols[i])
            result.append(symbol)
        return result

    def market_codes(self, codes: Strings = None) -> Strings:
        if codes is None:
            return codes
        result = []
        for i in range(0, len(codes)):
            result.append(self.common_currency_code(codes[i]))
        return result

    def parse_order_book_bids_asks(self, bidasks: object, priceKey: IndexType = 0, amountKey: IndexType = 1, countOrIdKey: IndexType = 2) -> list[list[Num]]:
        bidasksValue = self.to_array(bidasks)
        result = []
        for i in range(0, len(bidasksValue)):
            result.append(self.parse_order_book_bid_ask(bidasksValue[i], priceKey, amountKey, countOrIdKey))
        return result

    def parse_order_book_bids_asks_l3(self, bidasks: list, priceKey: IndexType = 0, amountKey: IndexType = 1, countOrIdKey: IndexType = 2) -> list[list]:
        bidasksValue = self.to_array(bidasks)
        result = []
        for i in range(0, len(bidasksValue)):
            result.append(self.parse_order_book_bid_ask_l3(bidasksValue[i], priceKey, amountKey, countOrIdKey))
        return result

    def filter_by_key(self, objects: list, key: IndexType, value: Str = None) -> list[dict]:
        result = []
        for i in range(0, len(objects)):
            objectValue = self.safe_string(objects[i], key)
            if (value is None) or (objectValue == value):
                result.append(objects[i])
        return result

    def filter_by_symbol(self, objects: list, symbol: Str = None) -> list[dict]:
        return self.filter_by_key(objects, 'symbol', symbol)

    def parse_ohlcv(self, ohlcv: object, market: Market = None) -> list:
        if isinstance(ohlcv, list):
            return [
                self.safe_integer(ohlcv, 0),
                self.safe_number(ohlcv, 1),
                self.safe_number(ohlcv, 2),
                self.safe_number(ohlcv, 3),
                self.safe_number(ohlcv, 4),
                self.safe_number(ohlcv, 5),
            ]
        return [
            self.safe_integer(ohlcv, 'timestamp'),
            self.safe_number(ohlcv, 'open'),
            self.safe_number(ohlcv, 'high'),
            self.safe_number(ohlcv, 'low'),
            self.safe_number(ohlcv, 'close'),
            self.safe_number(ohlcv, 'volume'),
        ]

    def safe_network(self, network: dict) -> dict:
        withdrawEnabled = self.safe_bool(network, 'withdraw')
        depositEnabled = self.safe_bool(network, 'deposit')
        limits = self.safe_dict(network, 'limits')
        withdraw = self.safe_dict(limits, 'withdraw')
        deposit = self.safe_dict(limits, 'deposit')
        isEnabled = withdrawEnabled
        if withdrawEnabled is True:
            isEnabled = depositEnabled
        return {
            'info': network['info'],
            'id': self.safe_string(network, 'id'),
            'name': self.safe_string(network, 'name'),
            'network': self.safe_string(network, 'network'),
            'active': self.safe_bool(network, 'active', isEnabled),
            'deposit': depositEnabled,
            'withdraw': withdrawEnabled,
            'fee': self.safe_number(network, 'fee'),
            'precision': self.safe_number(network, 'precision'),
            'limits': {
                'withdraw': {
                    'min': self.safe_number(withdraw, 'min'),
                    'max': self.safe_number(withdraw, 'max'),
                },
                'deposit': {
                    'min': self.safe_number(deposit, 'min'),
                    'max': self.safe_number(deposit, 'max'),
                },
            },
        }

    def network_code_to_id(self, networkCode: Str, currencyCode: Str = None) -> Str:
        """
        @ignore
        tries to convert the provided networkCode (a unified network code or one of its aliases) to a network id. In order to achieve this, derived class needs to have 'options->networks' defined.
        :param str networkCode: unified network code
        :param str currencyCode: unified currency code, but this argument is not required by default, unless there is an exchange (like huobi) that needs an override of the method to be able to pass currencyCode argument additionally
        :returns str|None: exchange-specific network id
        """
        if networkCode is None:
            return None
        unifiedCode = self.safe_string(self.networkAliases, networkCode, networkCode)
        networkIdsByCodes = self.safe_dict(self.options, 'networks', {})
        networkId = self.safe_string(networkIdsByCodes, unifiedCode)
        if networkId is not None:
            return networkId
        # options.networks may still be keyed by an alias of the unified code
        aliases = self.networkAliases
        aliasKeys = list(aliases.keys())
        for i in range(0, len(aliasKeys)):
            alias = aliasKeys[i]
            if (self.safe_string(aliases, alias) == unifiedCode) and (alias in networkIdsByCodes):
                return self.safe_string(networkIdsByCodes, alias)
        # fall back to scanning loaded currencies
        if currencyCode is not None:
            currencies = [self.safe_dict(self.currencies, currencyCode)]
            networks = self.safe_dict(currencies[0], 'networks', {})
            if unifiedCode in networks:
                return self.safe_string(networks[unifiedCode], 'id')
        return networkCode

    def network_id_to_code(self, networkId: Str = None, currencyCode: Str = None) -> Str:
        """
        @ignore
        tries to convert the provided exchange-specific networkId to an unified network Code. In order to achieve this, derived class needs to have "options['networksById']" defined.
        :param str networkId: exchange specific network id/title, like: TRON, Trc-20, usdt-erc20, etc
        :param str|None currencyCode: unified currency code, but this argument is not required by default, unless there is an exchange (like huobi) that needs an override of the method to be able to pass currencyCode argument additionally
        :returns str|None: unified network code
        """
        if networkId is None:
            return None
        networkCodesByIds = self.safe_dict(self.options, 'networksById', {})
        mappedCode = self.safe_string(networkCodesByIds, networkId)
        networkCode = networkId if (mappedCode is None) else mappedCode
        return self.safe_string(self.networkAliases, networkCode, networkCode)

    def handle_network_code_and_params(self, params: dict) -> list:
        networkCodeInParams = self.safe_string_2(params, 'networkCode', 'network')
        paramsOmitted = self.omit(params, ['networkCode', 'network']) if (networkCodeInParams is not None) else params
        # if it was not defined by user, we should not set it from 'defaultNetworks', because handleNetworkCodeAndParams is for only request-side and thus we do not fill it with anything. We can only use 'defaultNetworks' after parsing response-side
        return [networkCodeInParams, paramsOmitted]

    def select_network_key_from_networks(self, currencyCode: str, networkCode: Str, indexedNetworkEntries: dict, isIndexedByUnifiedNetworkCode: bool = False) -> Str:
        # this method is used against raw & unparse network entries, which are just indexed by network id
        chosenNetworkId = None
        availableNetworkIds = list(indexedNetworkEntries.keys())
        responseNetworksLength = len(availableNetworkIds)
        if networkCode is not None:
            if responseNetworksLength == 0:
                raise NotSupported(self.id + ' - ' + networkCode + ' network did not return any result for ' + currencyCode)
            else:
                # if networkCode was provided by user, we should check it after response, as the referenced exchange doesn't support network-code during request
                networkIdOrCode = networkCode if isIndexedByUnifiedNetworkCode else self.network_code_to_id(networkCode, currencyCode)
                if networkIdOrCode is None:
                    raise NotSupported(self.id + ' - ' + networkCode + ' network was not found for ' + currencyCode)
                if networkIdOrCode in indexedNetworkEntries:
                    chosenNetworkId = networkIdOrCode
                else:
                    raise NotSupported(self.id + ' - ' + networkIdOrCode + ' network was not found for ' + currencyCode + ', use one of ' + ', '.join(availableNetworkIds))
        elif responseNetworksLength == 0:
            raise NotSupported(self.id + ' - no networks were returned for ' + currencyCode)
        else:
            # if networkCode was not provided by user, then we try to use the default network (if it was defined in "defaultNetworks"), otherwise, we just return the first network entry
            defaultNetworkCode = self.safe_string(self.safe_dict(self.options, 'defaultNetworks', {}), currencyCode, self.safe_string(self.options, 'defaultNetwork'))
            defaultNetworkId = defaultNetworkCode if isIndexedByUnifiedNetworkCode else self.network_code_to_id(defaultNetworkCode, currencyCode)
            if defaultNetworkId is None:
                raise ExchangeError(self.id + ' selectNetworkKeyFromNetworks() missing defaultNetworkId')
            if defaultNetworkId in indexedNetworkEntries:
                return defaultNetworkId
            raise NotSupported(self.id + ' - can not determine the default network, please pass param["network"] one from : ' + ', '.join(availableNetworkIds))
        return chosenNetworkId

    def safe_number_2(self, dictionary: object | None, key1: NullableIndexType, key2: NullableIndexType, d: Num = None) -> float:
        value = self.safe_string_2(dictionary, key1, key2)
        return self.parse_number(value, d)

    def parse_order_book(self, orderbook: object | None, symbol: Str, timestamp: Int = None, bidsKey: str = 'bids', asksKey: str = 'asks', priceKey: IndexType = 0, amountKey: IndexType = 1, countOrIdKey: IndexType = 2) -> OrderBook:
        bids = self.parse_order_book_bids_asks(self.safe_list(orderbook, bidsKey, []), priceKey, amountKey, countOrIdKey)
        asks = self.parse_order_book_bids_asks(self.safe_list(orderbook, asksKey, []), priceKey, amountKey, countOrIdKey)
        return {
            'symbol': symbol,
            'bids': self.sort_by(bids, 0, True),
            'asks': self.sort_by(asks, 0),
            'timestamp': timestamp,
            'datetime': self.iso8601(timestamp),
            'nonce': None,
        }

    def parse_order_book_l3(self, orderbook: object | None, symbol: Str, timestamp: Int = None, bidsKey: str = 'bids', asksKey: str = 'asks', priceKey: IndexType = 0, amountKey: IndexType = 1, countOrIdKey: IndexType = 2) -> OrderBookL3:
        bids = self.parse_order_book_bids_asks_l3(self.safe_list(orderbook, bidsKey, []), priceKey, amountKey, countOrIdKey)
        asks = self.parse_order_book_bids_asks_l3(self.safe_list(orderbook, asksKey, []), priceKey, amountKey, countOrIdKey)
        return {
            'symbol': symbol,
            'bids': self.sort_by(bids, 0, True),
            'asks': self.sort_by(asks, 0),
            'timestamp': timestamp,
            'datetime': self.iso8601(timestamp),
            'nonce': None,
        }

    def parse_ohlcvs(self, ohlcvs: list, market: Market = None, timeframe: str = '1m', since: Int = None, limit: Int = None, tail: Bool = False) -> list[list]:
        if ohlcvs is None:
            return []
        results = []
        for i in range(0, len(ohlcvs)):
            results.append(self.parse_ohlcv(ohlcvs[i], market))
        sorted = self.sort_by(results, 0)
        return self.filter_by_since_limit(sorted, since, limit, 0, tail)

    def parse_leverage_tiers(self, response: object, symbols: Strings = None, marketIdKey: Str = None) -> LeverageTiers:
        # marketIdKey should only be undefined when response is a dictionary.
        symbolsNormalized = self.market_symbols(symbols)
        tiers = {}
        symbolsLength = 0
        if symbolsNormalized is not None:
            symbolsLength = len(symbolsNormalized)
        noSymbols = (symbolsNormalized is None) or (symbolsLength == 0)
        if isinstance(response, list):
            tierRows = response
            for i in range(0, len(tierRows)):
                item = tierRows[i]
                id = None if (marketIdKey is None) else self.safe_string(item, marketIdKey)
                market = self.safe_market(id, None, None, 'swap')
                symbol = self.safe_string(market, 'symbol', '')
                contract = market['contract']
                if (contract) and (noSymbols or ((symbolsNormalized is not None) and (symbol in symbolsNormalized))):
                    tiers[symbol] = self.parse_market_leverage_tiers(item, market)
        else:
            tiersById = self.extend({}, response)
            keys = list(tiersById.keys())
            for i in range(0, len(keys)):
                marketId = keys[i]
                item = tiersById[marketId]
                market = self.safe_market(marketId, None, None, 'swap')
                symbol = self.safe_string(market, 'symbol', '')
                contract = market['contract']
                if (contract) and (noSymbols or ((symbolsNormalized is not None) and (symbol in symbolsNormalized))):
                    tiers[symbol] = self.parse_market_leverage_tiers(item, market)
        return tiers

    def load_trading_limits(self, symbols: Strings = None, reload: bool = False, params: dict = {}) -> dict | None:
        if self.has['fetchTradingLimits'] is not None and self.has['fetchTradingLimits'] is not False:
            if reload or not ('limitsLoaded' in self.options):
                response = self.fetch_trading_limits(symbols)
                if symbols is None:
                    raise ArgumentsRequired(self.id + ' loadTradingLimits() requires a symbols argument')
                markets = self.markets
                if markets is None:
                    raise ExchangeError(self.id + ' markets not loaded')
                for i in range(0, len(symbols)):
                    symbol = symbols[i]
                    markets[symbol] = self.deep_extend(markets[symbol], response[symbol], {})
                self.options['limitsLoaded'] = self.milliseconds()
        return self.markets

    def safe_position(self, position: dict) -> Position:
        # simplified version of: /pull/12765/
        # if contractSize is undefined get from market
        contractSize = self.safe_number(position, 'contractSize')
        symbol = self.safe_string(position, 'symbol')
        market = None if (symbol is None) else self.safe_dict(self.markets, symbol)
        if contractSize is None and market is not None:
            contractSize = self.safe_number(market, 'contractSize')
            position['contractSize'] = contractSize
        isInverse = (market is not None) and self.safe_bool(market, 'inverse', False)
        side = self.safe_string(position, 'side')
        marginMode = self.safe_string(position, 'marginMode')
        unrealizedPnlString = self.safe_string(position, 'unrealizedPnl')
        initialMarginString = self.safe_string(position, 'initialMargin')
        maintenanceMarginString = self.safe_string(position, 'maintenanceMargin')
        collateralString = self.safe_string(position, 'collateral')
        entryPriceString = self.safe_string(position, 'entryPrice')
        liquidationPriceString = self.safe_string(position, 'liquidationPrice')
        contractsString = self.safe_string(position, 'contracts')
        contractSizeString = self.safe_string(position, 'contractSize')
        # margin is the amount held in the position (excludes unrealized pnl), collateral = margin + unrealizedPnl
        marginString = self.safe_string(position, 'positionMargin')
        if (marginString is None) and (marginMode == 'isolated') and (collateralString is not None):
            derivedMargin = collateralString
            if (unrealizedPnlString is not None) and not Precise.string_eq(collateralString, initialMarginString):
                derivedMargin = Precise.string_sub(collateralString, unrealizedPnlString)
            if Precise.string_gt(derivedMargin, '0'):
                marginString = derivedMargin
                position['positionMargin'] = self.parse_number(derivedMargin)
        if marginString is None:
            position['positionMargin'] = None  # keep the unified key present across all exchanges
        if (collateralString is None) and (marginString is not None) and (unrealizedPnlString is not None):
            collateralString = Precise.string_add(marginString, unrealizedPnlString)
            position['collateral'] = self.parse_number(collateralString)
        if marginMode == 'isolated':
            entryMarginString = marginString
            if (entryMarginString is None) and (collateralString is None):
                entryMarginString = initialMarginString
            hasEntryMargin = (entryMarginString is not None) and Precise.string_gt(entryMarginString, '0')
            hasEntryPrice = (entryPriceString is not None) and Precise.string_gt(entryPriceString, '0')
            hasLiqPrice = (liquidationPriceString is not None) and Precise.string_gt(liquidationPriceString, '0')
            hasContracts = (contractsString is not None) and Precise.string_gt(contractsString, '0')
            hasContractSize = (contractSizeString is not None) and Precise.string_gt(contractSizeString, '0')
            hasMm = (maintenanceMarginString is not None) and Precise.string_gt(maintenanceMarginString, '0')
            priceDiff = None
            if hasEntryPrice and hasLiqPrice:
                if isInverse:
                    invEntry = Precise.string_div('1', entryPriceString)
                    invLiq = Precise.string_div('1', liquidationPriceString)
                    if side == 'long':
                        priceDiff = Precise.string_sub(invLiq, invEntry)
                    elif side == 'short':
                        priceDiff = Precise.string_sub(invEntry, invLiq)
                    else:
                        priceDiff = Precise.string_abs(Precise.string_sub(invEntry, invLiq))
                elif side == 'long':
                    priceDiff = Precise.string_sub(entryPriceString, liquidationPriceString)
                elif side == 'short':
                    priceDiff = Precise.string_sub(liquidationPriceString, entryPriceString)
                else:
                    priceDiff = Precise.string_abs(Precise.string_sub(entryPriceString, liquidationPriceString))
            hasPriceDiff = (priceDiff is not None) and Precise.string_gt(priceDiff, '0')
            if (maintenanceMarginString is None) and hasEntryMargin and hasPriceDiff and hasContracts and hasContractSize:
                lossFromEntry = Precise.string_mul(priceDiff, Precise.string_mul(contractsString, contractSizeString))
                derivedMm = Precise.string_sub(entryMarginString, lossFromEntry)
                if Precise.string_gt(derivedMm, '0'):
                    maintenanceMarginString = derivedMm
                    position['maintenanceMargin'] = self.parse_number(derivedMm)
            elif (collateralString is None) and (initialMarginString is None) and hasMm and hasPriceDiff and hasContracts and hasContractSize:
                lossFromEntry = Precise.string_mul(priceDiff, Precise.string_mul(contractsString, contractSizeString))
                derivedEntryMargin = Precise.string_add(maintenanceMarginString, lossFromEntry)
                if Precise.string_gt(derivedEntryMargin, '0'):
                    initialMarginString = derivedEntryMargin
                    position['initialMargin'] = self.parse_number(derivedEntryMargin)
                    marginString = derivedEntryMargin
                    position['positionMargin'] = self.parse_number(derivedEntryMargin)
                    derivedCollateral = derivedEntryMargin
                    if unrealizedPnlString is not None:
                        derivedCollateral = Precise.string_add(derivedEntryMargin, unrealizedPnlString)
                    if Precise.string_gt(derivedCollateral, '0'):
                        collateralString = derivedCollateral
                        position['collateral'] = self.parse_number(derivedCollateral)
            elif (liquidationPriceString is None) and hasEntryMargin and hasMm and hasEntryPrice and hasContracts and hasContractSize and ((side == 'long') or (side == 'short')):
                marginBuffer = Precise.string_sub(entryMarginString, maintenanceMarginString)
                totalSize = Precise.string_mul(contractsString, contractSizeString)
                if Precise.string_gt(marginBuffer, '0') and Precise.string_gt(totalSize, '0'):
                    bufferPerUnit = Precise.string_div(marginBuffer, totalSize)
                    derivedLp = Precise.string_add(entryPriceString, bufferPerUnit)
                    if side == 'long':
                        derivedLp = Precise.string_sub(entryPriceString, bufferPerUnit)
                    if isInverse:
                        invEntry = Precise.string_div('1', entryPriceString)
                        invDerivedLp = Precise.string_sub(invEntry, bufferPerUnit)
                        if side == 'long':
                            invDerivedLp = Precise.string_add(invEntry, bufferPerUnit)
                        # 1 / invDerivedLp keeps its sign (undefined at 0), so the > 0 guard below
                        # rejects exactly the values a separate invDerivedLp > 0 check would
                        derivedLp = Precise.string_div('1', invDerivedLp)
                    if (derivedLp is not None) and Precise.string_gt(derivedLp, '0'):
                        liquidationPriceString = derivedLp
                        position['liquidationPrice'] = self.parse_number(derivedLp)
            elif (entryPriceString is None) and hasEntryMargin and hasMm and hasLiqPrice and hasContracts and hasContractSize and ((side == 'long') or (side == 'short')):
                marginBuffer = Precise.string_sub(entryMarginString, maintenanceMarginString)
                totalSize = Precise.string_mul(contractsString, contractSizeString)
                if Precise.string_gt(marginBuffer, '0') and Precise.string_gt(totalSize, '0'):
                    bufferPerUnit = Precise.string_div(marginBuffer, totalSize)
                    derivedEp = Precise.string_sub(liquidationPriceString, bufferPerUnit)
                    if side == 'long':
                        derivedEp = Precise.string_add(liquidationPriceString, bufferPerUnit)
                    if isInverse:
                        invLp = Precise.string_div('1', liquidationPriceString)
                        invEp = Precise.string_add(invLp, bufferPerUnit)
                        if side == 'long':
                            invEp = Precise.string_sub(invLp, bufferPerUnit)
                        # 1 / invEp keeps its sign (undefined at 0), so the > 0 guard below
                        # rejects exactly the values a separate invEp > 0 check would
                        derivedEp = Precise.string_div('1', invEp)
                    if (derivedEp is not None) and Precise.string_gt(derivedEp, '0'):
                        entryPriceString = derivedEp
                        position['entryPrice'] = self.parse_number(derivedEp)
            elif (contractsString is None) and hasEntryMargin and hasMm and hasPriceDiff and hasContractSize:
                marginBuffer = Precise.string_sub(entryMarginString, maintenanceMarginString)
                denom = Precise.string_mul(priceDiff, contractSizeString)
                if Precise.string_gt(marginBuffer, '0') and Precise.string_gt(denom, '0'):
                    derivedContracts = Precise.string_div(marginBuffer, denom)
                    if Precise.string_gt(derivedContracts, '0'):
                        contractsString = derivedContracts
                        position['contracts'] = self.parse_number(derivedContracts)
            elif (contractSizeString is None) and hasEntryMargin and hasMm and hasPriceDiff and hasContracts:
                marginBuffer = Precise.string_sub(entryMarginString, maintenanceMarginString)
                denom = Precise.string_mul(priceDiff, contractsString)
                if Precise.string_gt(marginBuffer, '0') and Precise.string_gt(denom, '0'):
                    derivedContractSize = Precise.string_div(marginBuffer, denom)
                    if Precise.string_gt(derivedContractSize, '0'):
                        contractSizeString = derivedContractSize
                        position['contractSize'] = self.parse_number(derivedContractSize)
        #
        # POSITION-LOCAL DERIVATIONS (CROSS & ISOLATED)
        #
        isZeroPosition = (contractsString is not None) and Precise.string_eq(contractsString, '0')
        if not isZeroPosition:
            notionalString = self.safe_string(position, 'notional')
            markPriceString = self.safe_string(position, 'markPrice')
            lastPriceString = self.safe_string(position, 'lastPrice')
            hasContracts = (contractsString is not None) and Precise.string_gt(contractsString, '0')
            hasContractSize = (contractSizeString is not None) and Precise.string_gt(contractSizeString, '0')
            hasMarkPrice = (markPriceString is not None) and Precise.string_gt(markPriceString, '0')
            hasNotional = (notionalString is not None) and Precise.string_gt(notionalString, '0')
            # 1. notional <-> markPrice / contracts / contractSize
            if (notionalString is None) and hasMarkPrice and hasContracts and hasContractSize:
                totalSize = Precise.string_mul(contractsString, contractSizeString)
                derivedNotional = Precise.string_mul(totalSize, markPriceString)
                if isInverse:
                    derivedNotional = Precise.string_div(totalSize, markPriceString)
                if Precise.string_gt(derivedNotional, '0'):
                    notionalString = derivedNotional
                    position['notional'] = self.parse_number(derivedNotional)
            elif (markPriceString is None) and (entryPriceString is None) and (lastPriceString is None) and hasNotional and hasContracts and hasContractSize:
                totalSize = Precise.string_mul(contractsString, contractSizeString)
                derivedMark = Precise.string_div(notionalString, totalSize)
                if isInverse:
                    derivedMark = Precise.string_div(totalSize, notionalString)
                if Precise.string_gt(derivedMark, '0'):
                    markPriceString = derivedMark
                    position['markPrice'] = self.parse_number(derivedMark)
            elif (contractsString is None) and hasNotional and hasMarkPrice and hasContractSize:
                notionalContracts = Precise.string_div(notionalString, Precise.string_mul(markPriceString, contractSizeString))
                if isInverse:
                    notionalContracts = Precise.string_div(Precise.string_mul(notionalString, markPriceString), contractSizeString)
                if Precise.string_gt(notionalContracts, '0'):
                    contractsString = notionalContracts
                    position['contracts'] = self.parse_number(notionalContracts)
            elif (contractSizeString is None) and hasNotional and hasMarkPrice and hasContracts:
                notionalContractSize = Precise.string_div(notionalString, Precise.string_mul(markPriceString, contractsString))
                if isInverse:
                    notionalContractSize = Precise.string_div(Precise.string_mul(notionalString, markPriceString), contractsString)
                if Precise.string_gt(notionalContractSize, '0'):
                    contractSizeString = notionalContractSize
                    position['contractSize'] = self.parse_number(notionalContractSize)
            # 2. unrealizedPnl from entryPrice, markPrice, contracts, contractSize, side
            if (unrealizedPnlString is None) and (entryPriceString is not None) and (markPriceString is not None) and (contractsString is not None) and (contractSizeString is not None):
                if Precise.string_gt(entryPriceString, '0') and Precise.string_gt(markPriceString, '0') and Precise.string_gt(contractsString, '0') and Precise.string_gt(contractSizeString, '0'):
                    totalSize = Precise.string_mul(contractsString, contractSizeString)
                    pnlDiff = None
                    if isInverse:
                        invEntry = Precise.string_div('1', entryPriceString)
                        invMark = Precise.string_div('1', markPriceString)
                        if side == 'long':
                            pnlDiff = Precise.string_sub(invEntry, invMark)
                        elif side == 'short':
                            pnlDiff = Precise.string_sub(invMark, invEntry)
                    elif side == 'long':
                        pnlDiff = Precise.string_sub(markPriceString, entryPriceString)
                    elif side == 'short':
                        pnlDiff = Precise.string_sub(entryPriceString, markPriceString)
                    if pnlDiff is not None:
                        candidateUpnl = Precise.string_mul(pnlDiff, totalSize)
                        if Precise.string_eq(candidateUpnl, '0') or Precise.string_ge(Precise.string_abs(candidateUpnl), '0.000001'):
                            unrealizedPnlString = candidateUpnl
                            position['unrealizedPnl'] = self.parse_number(unrealizedPnlString)
            # 3. initialMargin <-> initialMarginPercentage <-> leverage / notional
            hasValidNotional = (notionalString is not None) and Precise.string_gt(notionalString, '0')
            hasNegativeCollateral = (collateralString is not None) and Precise.string_lt(collateralString, '0')
            initialMarginPercentageString = self.safe_string(position, 'initialMarginPercentage')
            leverageString = self.safe_string(position, 'leverage')
            hasLeverage = (leverageString is not None) and Precise.string_gt(leverageString, '0')
            hasInitialMargin = (initialMarginString is not None) and Precise.string_gt(initialMarginString, '0')
            hadInitialMargin = (initialMarginString is not None)
            if (initialMarginPercentageString is None) and not hasNegativeCollateral and (hasInitialMargin or not hadInitialMargin):
                if hasInitialMargin and hasValidNotional:
                    initialMarginPercentageString = Precise.string_div(initialMarginString, notionalString)
                elif hasLeverage:
                    initialMarginPercentageString = Precise.string_div('1', leverageString)
                if (initialMarginPercentageString is not None) and Precise.string_gt(initialMarginPercentageString, '0'):
                    position['initialMarginPercentage'] = self.parse_number(initialMarginPercentageString)
            hasImp = (initialMarginPercentageString is not None) and Precise.string_gt(initialMarginPercentageString, '0')
            if (initialMarginString is None) and not hasNegativeCollateral and hasValidNotional:
                if hasLeverage:
                    initialMarginString = Precise.string_div(notionalString, leverageString)
                elif hasImp:
                    initialMarginString = Precise.string_mul(notionalString, initialMarginPercentageString)
                if (initialMarginString is not None) and Precise.string_gt(initialMarginString, '0'):
                    position['initialMargin'] = self.parse_number(initialMarginString)
            if (leverageString is None) and not hadInitialMargin and hasImp:
                derivedLeverage = Precise.string_div('1', initialMarginPercentageString)
                if Precise.string_gt(derivedLeverage, '0') and Precise.string_le(derivedLeverage, '200'):
                    position['leverage'] = self.parse_number(derivedLeverage)
            # 4. maintenanceMargin <-> maintenanceMarginPercentage / notional
            maintenanceMarginPercentageString = self.safe_string(position, 'maintenanceMarginPercentage')
            hasValidMm = (maintenanceMarginString is not None) and Precise.string_gt(maintenanceMarginString, '0')
            hasValidMmp = (maintenanceMarginPercentageString is not None) and Precise.string_gt(maintenanceMarginPercentageString, '0')
            if (maintenanceMarginString is None) and hasValidNotional and hasValidMmp:
                derivedMm = Precise.string_mul(notionalString, maintenanceMarginPercentageString)
                if Precise.string_gt(derivedMm, '0'):
                    maintenanceMarginString = derivedMm
                    position['maintenanceMargin'] = self.parse_number(derivedMm)
            elif (maintenanceMarginPercentageString is None) and hasValidNotional and hasValidMm:
                derivedMmp = Precise.string_div(maintenanceMarginString, notionalString)
                if Precise.string_gt(derivedMmp, '0'):
                    maintenanceMarginPercentageString = derivedMmp
                    position['maintenanceMarginPercentage'] = self.parse_number(derivedMmp)
            # 5. marginRatio = maintenanceMargin / collateral
            marginRatio = self.safe_string(position, 'marginRatio')
            if (marginRatio is None) and (maintenanceMarginString is not None) and (collateralString is not None):
                if Precise.string_gt(maintenanceMarginString, '0') and Precise.string_gt(collateralString, '0'):
                    derivedMarginRatio = Precise.string_div(maintenanceMarginString, collateralString, 4)
                    if (derivedMarginRatio is not None) and Precise.string_gt(derivedMarginRatio, '0'):
                        position['marginRatio'] = self.parse_number(derivedMarginRatio)
        #
        # PERCENTAGE
        #
        percentage = self.safe_string(position, 'percentage')
        if (percentage is None) and (unrealizedPnlString is not None) and (initialMarginString is not None):
            # as it was done in all implementations ( aax, btcex, bybit, deribit, gate, kucoinfutures, phemex )
            percentageString = Precise.string_mul(Precise.string_div(unrealizedPnlString, initialMarginString, 4), '100')
            position['percentage'] = self.parse_number(percentageString)
        return position

    def parse_positions(self, positions: list, symbols: Strings = None, params: dict = {}) -> list[Position]:
        symbolsNormalized = self.market_symbols(symbols)
        positionsArray = self.to_array(positions)
        result = []
        for i in range(0, len(positionsArray)):
            position = self.extend(self.parse_position(self.safe_dict(positionsArray, i, {})), params)
            result.append(position)
        return self.filter_by_array_positions(result, 'symbol', symbolsNormalized)

    def parse_adl_rank(self, info: dict, market: Market = None) -> ADL:
        if info is None:
            raise NotSupported(self.id + ' parseADLRank() is not supported yet')
        raise NotSupported(self.id + ' parseADLRank() is not supported yet')

    def parse_adl_ranks(self, ranks: list, symbols: Strings = None, params: dict = {}) -> list[ADL]:
        symbolsNormalized = self.market_symbols(symbols)
        ranksArray = self.to_array(ranks)
        result = []
        for i in range(0, len(ranksArray)):
            rank = self.extend(self.parse_adl_rank(self.extend({}, ranksArray[i])), params)
            result.append(rank)
        return self.filter_by_array_positions(result, 'symbol', symbolsNormalized)

    def parse_accounts(self, accounts: list, params: dict = {}) -> list[Account]:
        accountsArray = self.to_array(accounts)
        result = []
        for i in range(0, len(accountsArray)):
            account = self.extend(self.parse_account(self.extend({}, accountsArray[i])), params)
            result.append(account)
        return result

    def parse_trades_helper(self, isWs: bool, trades: list, market: Market = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        tradesArray = self.to_array(trades)
        result = []
        for i in range(0, len(tradesArray)):
            parsed = None
            if isWs:
                parsed = self.parse_ws_trade(tradesArray[i], market)
            else:
                parsed = self.parse_trade(tradesArray[i], market)
            trade = self.extend(parsed, params)
            result.append(trade)
        result = self.sort_by_2(result, 'timestamp', 'id')
        symbol = self.safe_string(market, 'symbol')
        return self.filter_by_symbol_since_limit(result, symbol, since, limit)

    def parse_trades(self, trades: list, market: Market = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        return self.parse_trades_helper(False, trades, market, since, limit, params)

    def parse_ws_trades(self, trades: list, market: Market = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        return self.parse_trades_helper(True, trades, market, since, limit, params)

    def parse_transactions(self, transactions: list, currency: Currency = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Transaction]:
        transactionsArray = self.to_array(transactions)
        result = []
        for i in range(0, len(transactionsArray)):
            transaction = self.extend(self.parse_transaction(self.safe_dict(transactionsArray, i, {}), currency), params)
            result.append(transaction)
        result = self.sort_by(result, 'timestamp')
        code = self.safe_string(currency, 'code') if (currency is not None) else None
        return self.filter_by_currency_since_limit(result, code, since, limit)

    def parse_transfers(self, transfers: list, currency: Currency = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[TransferEntry]:
        transfersArray = self.to_array(transfers)
        result = []
        for i in range(0, len(transfersArray)):
            transfer = self.extend(self.parse_transfer(self.safe_dict(transfersArray, i, {}), currency), params)
            result.append(transfer)
        result = self.sort_by(result, 'timestamp')
        code = self.safe_string(currency, 'code') if (currency is not None) else None
        return self.filter_by_currency_since_limit(result, code, since, limit)

    def parse_ledger(self, data: object, currency: Currency = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[LedgerEntry]:
        result = []
        arrayData = self.to_array(data)
        for i in range(0, len(arrayData)):
            entry = self.parse_ledger_entry(self.safe_dict(arrayData, i, {}), currency)
            result.append(self.extend(entry, params))
        result = self.sort_by(result, 'timestamp')
        code = self.safe_string(currency, 'code') if (currency is not None) else None
        return self.filter_by_currency_since_limit(result, code, since, limit)

    def nonce(self) -> int:
        return self.seconds()

    def incrementing_nonce(self) -> int:
        """
        @ignore
        returns a strictly-increasing nonce for venues that reject duplicate nonces per signer;
        the unit is whatever nonce () returns — the base default is seconds, so a venue that does not override
        nonce () gets a second-resolution counter that drifts ahead of wall clock under load, while venues
        needing milliseconds override nonce () as hyperliquid does. The counter is per exchange instance,
        so it narrows the duplicate-nonce race but does not remove it across instances or processes.
        :returns int: a strictly-increasing nonce in the unit returned by nonce ()
        """
        currentNonce = self.nonce()
        self.lock_last_nonce()
        lastNonce = self.safe_integer(self.options, 'lastNonce', 0)
        result = currentNonce if (currentNonce > lastNonce) else lastNonce + 1
        self.options['lastNonce'] = result
        self.unlock_last_nonce()
        return result

    def set_headers(self, headers: dict) -> dict:
        return headers

    def currency_id(self, code: Str) -> Str:
        if code is None:
            return code
        currencyById = self.safe_dict(self.currencies, code)
        if currencyById is not None:
            return currencyById['id']
        currency = self.safe_currency(code)
        if currency is not None:
            return currency['id']
        return code

    def market_id(self, symbol: Str) -> Str:
        market = self.market(symbol)
        if market is not None:
            return market['id']
        return symbol

    def symbol(self, symbol: Str) -> str:
        if symbol is None:
            raise ArgumentsRequired(self.id + ' symbol() requires a symbol argument')
        market = self.market(symbol)
        return self.safe_string(market, 'symbol', symbol)

    # eslint-enable no-unused-vars
    def handle_param_string(self, params: object, paramName: str, defaultValue: Str = None) -> list:
        value = self.safe_string(params, paramName, defaultValue)
        paramsOmitted = params
        if value is not None:
            paramsOmitted = self.omit(params, paramName)
        return [value, paramsOmitted]

    # eslint-enable no-unused-vars
    def handle_param_string_2(self, params: object, paramName1: str, paramName2: str, defaultValue: Str = None) -> list:
        value = self.safe_string_2(params, paramName1, paramName2, defaultValue)
        paramsOmitted = params
        if value is not None:
            paramsOmitted = self.omit(params, [paramName1, paramName2])
        return [value, paramsOmitted]

    def handle_param_integer(self, params: object, paramName: str, defaultValue: Int = None) -> list:
        value = self.safe_integer(params, paramName, defaultValue)
        paramsOmitted = params
        if value is not None:
            paramsOmitted = self.omit(params, paramName)
        return [value, paramsOmitted]

    def handle_param_integer_2(self, params: object, paramName1: str, paramName2: str, defaultValue: Int = None) -> list:
        value = self.safe_integer_2(params, paramName1, paramName2, defaultValue)
        paramsOmitted = params
        if value is not None:
            paramsOmitted = self.omit(params, [paramName1, paramName2])
        return [value, paramsOmitted]

    def handle_param_bool(self, params: object, paramName: str, defaultValue: Bool = None) -> list:
        value = self.safe_bool(params, paramName, defaultValue)
        paramsOmitted = params
        if value is not None:
            paramsOmitted = self.omit(params, paramName)
        return [value, paramsOmitted]

    def handle_param_bool_2(self, params: object, paramName1: str, paramName2: str, defaultValue: Bool = None) -> list:
        value = self.safe_bool_2(params, paramName1, paramName2, defaultValue)
        paramsOmitted = params
        if value is not None:
            paramsOmitted = self.omit(params, [paramName1, paramName2])
        return [value, paramsOmitted]

    def resolve_path(self, path: str, params: dict) -> list:
        return [self.implode_params(path, params), self.omit(params, self.extract_params(path))]

    def get_list_from_object_values(self, objects: dict | list, key: str) -> list[str]:
        newArray = self.to_array(objects)
        results = []
        for i in range(0, len(newArray)):
            item = newArray[i]
            results.append(item[key])
        return results

    def get_list_from_array_index(self, rows: list, index: int) -> list[str]:
        newArray = self.to_array(rows)
        results = []
        for i in range(0, len(newArray)):
            results.append(self.safe_string(newArray[i], index, ''))
        return results

    def get_symbols_for_market_type(self, marketType: Str = None, subType: Str = None, symbolWithActiveStatus: bool = True, symbolWithUnknownStatus: bool = True) -> list[str]:
        filteredMarkets = self.to_array(self.markets)
        if marketType is not None:
            filteredMarkets = self.filter_by(filteredMarkets, 'type', marketType)
        if subType is not None:
            self.check_required_argument('getSymbolsForMarketType', subType, 'subType', ['linear', 'inverse', 'quanto'])
            filteredMarkets = self.filter_by(filteredMarkets, 'subType', subType)
        results = []
        for i in range(0, len(filteredMarkets)):
            market = self.safe_dict(filteredMarkets, i, {})
            active = self.safe_bool(market, 'active')
            if (symbolWithActiveStatus and (active is True)) or (symbolWithUnknownStatus and (active is None)):
                symbol = self.safe_string(market, 'symbol')
                if symbol is not None:
                    results.append(symbol)
        return results

    # eslint-enable no-unused-vars
    def filter_by_array(self, objects: dict | list[object] | None, key: str, values: object = None, indexed: bool = True) -> dict | list:
        objectsValue = self.to_array(objects)
        # return all of them if no values were passed
        if self.is_empty_string(values) or ((isinstance(values, bool)) and (values is False)):
            # return indexed ? this.indexBy (objects, key) : objects;
            if indexed:
                return self.index_by(objectsValue, key)
            else:
                return objectsValue
        # Index large string filters once instead of scanning the values for every row.
        rowsLength = len(objectsValue)
        useLookup = False
        lookup = {}
        if (rowsLength >= 64) and isinstance(values, list):
            valuesLength = len(values)
            if valuesLength >= 16:
                useLookup = True
                filters = self.to_array(values)
                for j in range(0, len(filters)):
                    candidate = filters[j]
                    if not isinstance(candidate, str):
                        useLookup = False
                        break
                    # Prefix keys to avoid special object properties and numeric key coercion.
                    lookup[':' + candidate] = True
        results = []
        for i in range(0, len(objectsValue)):
            item = objectsValue[i]
            fieldValue = item[key]
            if useLookup and (isinstance(fieldValue, str)):
                lookupKey = ':' + fieldValue
                if lookupKey in lookup:
                    results.append(item)
            elif (fieldValue in values):
                results.append(item)
        # return indexed ? this.indexBy (results, key) : results;
        if indexed:
            return self.index_by(results, key)
        return results

    def filter_out_by_array(self, objects: dict | list[object] | None, key: str, values: object = None, indexed: bool = True) -> object:
        objectsValue = self.to_array(objects)
        # return all of them if no values were passed
        if self.is_empty_string(values) or ((isinstance(values, bool)) and (values is False)):
            # return indexed ? this.indexBy (objects, key) : objects;
            if indexed:
                return self.index_by(objectsValue, key)
            else:
                return objectsValue
        results = []
        for i in range(0, len(objectsValue)):
            item = objectsValue[i]
            if (item[key] not in values):
                results.append(item)
        # return indexed ? this.indexBy (results, key) : results;
        if indexed:
            return self.index_by(results, key)
        return results

    def fetch2(self, path: str, api: list[str] = ['public'], method: str = 'GET', params: dict = {}, config: dict = {}) -> object:
        if self.enableRateLimit:
            cost = self.calculate_rate_limiter_cost(api, method, path, params, config)
            self.throttle(cost)
        retries = 0
        # implicit endpoints may pass a list body as params: keep it an untyped box
        requestParams = params
        retriesMaxRetriesOnFailure, paramsMaxRetriesOnFailure = self.handle_option_integer_and_params(requestParams, path, 'maxRetriesOnFailure', retries)
        retryDelay = 0
        retryDelayMaxRetriesOnFailureDelay, paramsMaxRetriesOnFailureDelay = self.handle_option_integer_and_params(paramsMaxRetriesOnFailure, path, 'maxRetriesOnFailureDelay', retryDelay)
        fetchDataCacheEnabled = self.fetchHistoryCacheSize > 0
        for i in range(0, retriesMaxRetriesOnFailure + 1):
            fetchData = None
            if fetchDataCacheEnabled:
                fetchData = {
                    'request': None,
                    'response': {
                        'body': None,
                    },
                    'error': None,
                }
            try:
                self.set_last_rest_request_timestamp()
                request = self.sign(path, api, method, paramsMaxRetriesOnFailureDelay)
                if fetchData is not None:
                    fetchData['request'] = request
                self.set_last_request(request)
                response = self.fetch(request['url'], request['method'], request['headers'], request['body'])
                if fetchData is not None:
                    responseData = {
                        'body': response,
                    }
                    fetchData['response'] = responseData
                    self.add_fetch_cache(fetchData)
                return response
            except Exception as e:
                if fetchData is not None:
                    fetchData['error'] = e
                    self.add_fetch_cache(fetchData)
                if isinstance(e, OperationFailed):
                    if i < retriesMaxRetriesOnFailure:
                        if self.verbose:
                            index = i + 1
                            self.log('Request failed with the error: ' + str(e) + ', retrying ' + str(index) + ' of ' + str(retriesMaxRetriesOnFailure) + '...')
                        if (retryDelayMaxRetriesOnFailureDelay is not None) and (retryDelayMaxRetriesOnFailureDelay != 0):
                            self.sleep(retryDelayMaxRetriesOnFailureDelay)
                    else:
                        raise e
                else:
                    raise e
        return None  # this line is never reached, but exists for c# value return requirement

    def request(self, path: str, api: list[str] = ['public'], method: str = 'GET', params: dict = {}, config: dict = {}) -> object:
        return self.fetch2(path, api, method, params, config)

    def load_accounts(self, reload: bool = False, params: dict = {}) -> list[Account]:
        if reload:
            self.accounts = self.fetch_accounts(params)
        elif self.accounts is not None:
            return self.accounts
        else:
            self.accounts = self.fetch_accounts(params)
        self.accountsById = self.index_by(self.accounts, 'id')
        return self.accounts

    def build_ohlcvc(self, trades: list[Trade], timeframe: str = '1m', since: float = 0, limit: float = 2147483647) -> list[list]:
        # given a sorted arrays of trades (recent last) and a timeframe builds an array of OHLCV candles
        # note, default limit value (2147483647) is max int32 value
        ms = self.parse_timeframe(timeframe) * 1000
        ohlcvs = []
        i_timestamp = 0
        # const open = 1;
        i_high = 2
        i_low = 3
        i_close = 4
        i_volume = 5
        i_count = 6
        tradesLength = len(trades)
        oldest = min(tradesLength, limit)
        options = self.safe_dict(self.options, 'buildOHLCVC', {})
        skipZeroPrices = self.safe_bool(options, 'skipZeroPrices', True)
        for i in range(0, oldest):
            trade = self.safe_dict(trades, i, {})
            ts = self.safe_integer(trade, 'timestamp')
            price = self.safe_number(trade, 'price')
            if (ts is None) or (price is None):
                continue
            if ts < since:
                continue
            if ts is None:
                raise ExchangeError(self.id + ' buildOHLCVC() missing ts')
            openingTime = int(math.floor(ts / ms)) * ms  # shift to the edge of m/h/d (but not M)
            if openingTime < since:
                continue
            ohlcv_length = len(ohlcvs)
            candle = ohlcv_length - 1
            if price is None:
                raise ArgumentsRequired(self.id + ' buildOHLCVC() requires a price argument')
            if (skipZeroPrices) and not (price > 0) and not (price < 0):
                continue
            isNewCandle = candle == -1
            if not isNewCandle:
                candleRow = self.safe_list(ohlcvs, candle)
                candleTimestamp = self.safe_integer(candleRow, i_timestamp)
                if candleTimestamp is None:
                    raise ExchangeError(self.id + ' buildOHLCVC() missing candle timestamp')
                isNewCandle = openingTime >= candleTimestamp + ms
            if isNewCandle:
                # moved to a new timeframe -> create a new candle from opening trade
                ohlcvs.append([
                    openingTime,
                    price,
                    price,
                    price,
                    price,
                    trade['amount'],
                    1,
                ])
            else:
                # still processing the same timeframe -> update opening trade
                prevCandle = self.safe_list(ohlcvs, candle, [])
                prevHigh = self.safe_number(prevCandle, i_high)
                prevLow = self.safe_number(prevCandle, i_low)
                highCandidate = price if (prevHigh is None) else prevHigh
                lowCandidate = price if (prevLow is None) else prevLow
                high = price if (price > highCandidate) else highCandidate
                low = lowCandidate if (price > lowCandidate) else price
                prevCandle[i_high] = high
                prevCandle[i_low] = low
                prevCandle[i_close] = price
                prevCandle[i_volume] = ((prevCandle[5] if isinstance(prevCandle[5], (int, float)) else 0) + (trade['amount'] if isinstance(trade['amount'], (int, float)) else 0))
                prevCandle[i_count] = ((self.safe_integer(prevCandle, i_count) or 0) + 1)
                ohlcvs[candle] = prevCandle
        return ohlcvs

    def parse_trading_view_ohlcv(self, ohlcvs: dict, market: Market = None, timeframe: str = '1m', since: Int = None, limit: Int = None) -> list[list]:
        result = self.convert_trading_view_to_ohlcv(ohlcvs)
        return self.parse_ohlcvs(result, market, timeframe, since, limit)

    def fetch_borrow_interest(self, code: Str = None, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[BorrowInterest]:
        raise NotSupported(self.id + ' fetchBorrowInterest() is not supported yet')

    def fetch_ledger(self, code: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[LedgerEntry]:
        raise NotSupported(self.id + ' fetchLedger() is not supported yet')

    def fetch_ledger_entry(self, id: str, code: Str = None, params: dict = {}) -> LedgerEntry:
        raise NotSupported(self.id + ' fetchLedgerEntry() is not supported yet')

    def parse_order_book_bid_ask(self, bidask: object, priceKey: IndexType = 0, amountKey: IndexType = 1, countOrIdKey: IndexType = 2) -> list[Num]:
        price = self.safe_float(bidask, priceKey)
        amount = self.safe_float(bidask, amountKey)
        countOrId = self.safe_integer(bidask, countOrIdKey)
        bidAsk = [price, amount]
        if countOrId is not None:
            bidAsk.append(countOrId)
        return bidAsk

    def parse_order_book_bid_ask_l3(self, bidask: dict | list, priceKey: IndexType = 0, amountKey: IndexType = 1, countOrIdKey: IndexType = 2) -> list:
        price = self.safe_float(bidask, priceKey)
        amount = self.safe_float(bidask, amountKey)
        countOrId = self.safe_string(bidask, countOrIdKey)
        bidAsk = [price, amount]
        if countOrId is not None:
            bidAsk.append(countOrId)
        return bidAsk

    def safe_currency(self, currencyId: Str = None, currency: Currency = None) -> CurrencyInterface:
        if (currencyId is None) and (currency is not None):
            return currency
        # Read a cached currency once instead of checking membership and indexing twice.
        if (currencyId is not None) and (self.currencies_by_id is not None):
            cached = self.safe_dict(self.currencies_by_id, currencyId)
            if cached is not None:
                return cached
        code = currencyId
        if currencyId is not None:
            upperId = currencyId.upper()
            code = self.common_currency_code(upperId)
        return self.safe_currency_structure({
            'id': currencyId,
            'code': code,
            'precision': None,
        })

    def safe_market(self, marketId: Str = None, market: Market = None, delimiter: Str = None, marketType: Str = None) -> MarketInterface:
        if (marketId is None) and (market is not None):
            return market
        if marketId is not None:
            # Look up known ids once, retaining the ambiguity checks for malformed entries.
            markets = self.safe_list(self.markets_by_id, marketId)
            if (markets is None) and (self.markets_by_id is not None) and (marketId in self.markets_by_id):
                markets = []
            if markets is not None:
                numMarkets = len(markets)
                if numMarkets == 1:
                    return markets[0]
                else:
                    if (marketType is None) and (market is None):
                        raise ArgumentsRequired(self.id + ' safeMarket() requires a fourth argument for ' + marketId + ' to disambiguate between different markets with the same market id')
                    marketTypeResolved = self.safe_string(market, 'type', '') if (marketType is None) else marketType
                    for i in range(0, len(markets)):
                        currentMarket = markets[i]
                        if self.safe_bool(currentMarket, marketTypeResolved, False):
                            return currentMarket
            elif delimiter is not None and delimiter != '':
                parts = marketId.split(delimiter)
                partsLength = len(parts)
                result = self.safe_market_structure({
                    'symbol': marketId,
                    'marketId': marketId,
                })
                if result is None:
                    raise ExchangeError(self.id + ' safeMarket() failed to build market structure')
                if partsLength == 2:
                    baseId = self.safe_string(parts, 0)
                    quoteId = self.safe_string(parts, 1)
                    base = self.safe_currency_code(baseId)
                    quote = self.safe_currency_code(quoteId)
                    result['baseId'] = baseId
                    result['quoteId'] = quoteId
                    if base is not None:
                        result['base'] = base
                    if quote is not None:
                        result['quote'] = quote
                    if (base is not None) and (quote is not None):
                        result['symbol'] = base + '/' + quote
                return result
        if market is not None:
            return market
        emptyMarket = self.safe_market_structure({
            'symbol': marketId,
            'marketId': marketId,
        })
        if emptyMarket is None:
            raise ExchangeError(self.id + ' safeMarket() failed to build market structure')
        return emptyMarket

    def market_or_null(self, symbol: Str = None) -> Market:
        if symbol is None:
            return None
        return self.market(symbol)

    def check_required_credentials(self, error: bool = True) -> bool:
        """
        @ignore
        :param boolean error: throw an error that a credential is required if True
        :returns boolean: True if all required credentials have been set, otherwise False or an error is thrown is param error=True
        """
        keys = list(self.requiredCredentials.keys())
        for i in range(0, len(keys)):
            key = keys[i]
            credentialValue = getattr(self, key)
            credentialMissing = self.is_empty_string(credentialValue) or ((isinstance(credentialValue, bool)) and (credentialValue is False))
            if (self.requiredCredentials[key] is True) and credentialMissing:
                if error:
                    raise AuthenticationError(self.id + ' requires "' + key + '" credential')
                else:
                    return False
        return True

    def oath(self) -> str:
        if self.twofa is not None:
            return self.totp(self.twofa)
        else:
            raise ExchangeError(self.id + ' exchange.twofa has not been set for 2FA Two-Factor Authentication')

    def fetch_balance(self, params: dict = {}) -> Balances:
        raise NotSupported(self.id + ' fetchBalance() is not supported yet')

    def fetch_balance_ws(self, params: dict = {}) -> Balances:
        raise NotSupported(self.id + ' fetchBalanceWs() is not supported yet')

    def parse_balance(self, response: dict) -> Balances:
        raise NotSupported(self.id + ' parseBalance() is not supported yet')

    def watch_balance(self, params: dict = {}) -> Balances:
        raise NotSupported(self.id + ' watchBalance() is not supported yet')

    def fetch_partial_balance(self, part: str, params: dict = {}) -> Balance:
        balance = self.fetch_balance(params)
        return balance[part]

    def fetch_free_balance(self, params: dict = {}) -> Balance:
        return self.fetch_partial_balance('free', params)

    def fetch_used_balance(self, params: dict = {}) -> Balance:
        return self.fetch_partial_balance('used', params)

    def fetch_total_balance(self, params: dict = {}) -> Balance:
        return self.fetch_partial_balance('total', params)

    def fetch_status(self, params: dict = {}) -> Status:
        raise NotSupported(self.id + ' fetchStatus() is not supported yet')

    def fetch_transaction_fee(self, code: str, params: dict = {}) -> dict:
        if self.has['fetchTransactionFees'] is None or self.has['fetchTransactionFees'] is False:
            raise NotSupported(self.id + ' fetchTransactionFee() is not supported yet')
        return self.fetch_transaction_fees([code], params)

    def fetch_transaction_fees(self, codes: Strings = None, params: dict = {}) -> dict:
        raise NotSupported(self.id + ' fetchTransactionFees() is not supported yet')

    def fetch_deposit_withdraw_fees(self, codes: Strings = None, params: dict = {}) -> DepositWithdrawFees:
        raise NotSupported(self.id + ' fetchDepositWithdrawFees() is not supported yet')

    def fetch_deposit_withdraw_fee(self, code: str, params: dict = {}) -> DepositWithdrawFee:
        if self.has['fetchDepositWithdrawFees'] is None or self.has['fetchDepositWithdrawFees'] is False:
            raise NotSupported(self.id + ' fetchDepositWithdrawFee() is not supported yet')
        fees = self.fetch_deposit_withdraw_fees([code], params)
        return self.safe_dict(fees, code)

    def get_supported_mapping(self, key: Str, mapping: dict = {}) -> str:
        if key is None:
            raise ArgumentsRequired(self.id + ' getSupportedMapping() requires a key argument')
        if key in mapping:
            return self.safe_string(mapping, key, key)
        else:
            keys = list(mapping.keys())
            # "mapping" must stay literal-final and the list must not be introduced with ": ":
            # the php transpiler rewrites a param name inside string literals ("$mapping",
            # "mapping->") and turns ": " after a non-space into " => ".
            raise NotSupported(self.id + ' ' + key + ' does not have a value in mapping' + ', must be one of ' + ', '.join(keys))

    def fetch_cross_borrow_rate(self, code: str, params: dict = {}) -> CrossBorrowRate:
        self.load_markets()
        if self.has['fetchBorrowRates'] is None or self.has['fetchBorrowRates'] is False:
            raise NotSupported(self.id + ' fetchCrossBorrowRate() is not supported yet')
        borrowRates = self.fetch_cross_borrow_rates(params)
        rate = self.safe_dict(borrowRates, code)
        if rate is None:
            raise ExchangeError(self.id + ' fetchCrossBorrowRate() could not find the borrow rate for currency code ' + code)
        return rate

    def fetch_isolated_borrow_rate(self, symbol: str, params: dict = {}) -> IsolatedBorrowRate:
        self.load_markets()
        if self.has['fetchBorrowRates'] is None or self.has['fetchBorrowRates'] is False:
            raise NotSupported(self.id + ' fetchIsolatedBorrowRate() is not supported yet')
        borrowRates = self.fetch_isolated_borrow_rates(params)
        rate = self.safe_dict(borrowRates, symbol)
        if rate is None:
            raise ExchangeError(self.id + ' fetchIsolatedBorrowRate() could not find the borrow rate for market symbol ' + symbol)
        return rate

    # eslint-enable no-unused-vars
    def require_value(self, value: object, message: Str = None) -> object:
        if value is None:
            errorMessage = message if (message is not None) else 'value is required'
            raise ArgumentsRequired(self.id + ' ' + errorMessage)
        return value

    # eslint-enable no-unused-vars
    def handle_option_and_params(self, params: object, methodName: Str, optionName: str, defaultValue: object = None) -> list:
        # This method can be used to obtain method specific properties, i.e: this.handleOptionAndParams (params, 'fetchPosition', 'marginMode', 'isolated')
        defaultOptionName = 'default' + self.capitalize(optionName)  # we also need to check the 'defaultXyzWhatever'
        # check if params contain the key
        value = self.safe_value_2(params, optionName, defaultOptionName)
        if value is not None:
            paramsOmitted = self.omit(params, [optionName, defaultOptionName])
            return [value, paramsOmitted]
        else:
            # handle routed methods like "watchTrades > watchTradesForSymbols" (or "watchTicker > watchTickers")
            callerMethodName, paramsCallerMethodName = self.handle_param_string(params, 'callerMethodName', methodName)
            # check if exchange has properties for this method
            exchangeWideMethodOptions = self.safe_dict(self.options, callerMethodName)
            if exchangeWideMethodOptions is not None:
                # check if the option is defined inside this method's props
                value = self.safe_value_2(exchangeWideMethodOptions, optionName, defaultOptionName)
            if value is None:
                # if it's still undefined, check if global exchange-wide option exists
                value = self.safe_value_2(self.options, optionName, defaultOptionName)
            # if it's still undefined, use the default value
            if value is None:
                value = defaultValue
            return [value, paramsCallerMethodName]

    # eslint-enable no-unused-vars
    def handle_option_and_params_2(self, params: object, methodName1: str, optionName1: str, optionName2: str, defaultValue: object = None) -> list:
        value, paramsOption1 = self.handle_option_and_params(params, methodName1, optionName1)
        if value is not None:
            # omit optionName2 too from params
            paramsOmitted = self.omit(paramsOption1, optionName2)
            return [value, paramsOmitted]
        # if still undefined, try optionName2
        return self.handle_option_and_params(paramsOption1, methodName1, optionName2, defaultValue)

    # eslint-enable no-unused-vars
    def handle_option_string_and_params(self, params: dict, methodName: Str, optionName: str, defaultValue: Str = None) -> list:
        # handleOptionAndParams read as a string; the statically typed ports throw on another type
        value, newParams = self.handle_option_and_params(params, methodName, optionName, defaultValue)
        return [self.check_option_string(methodName, optionName, value), newParams]

    # eslint-enable no-unused-vars
    def handle_option_string_and_params_2(self, params: dict, methodName: str, optionName1: str, optionName2: str, defaultValue: Str = None) -> list:
        value, newParams = self.handle_option_and_params_2(params, methodName, optionName1, optionName2, defaultValue)
        return [self.check_option_string(methodName, optionName1, value), newParams]

    # eslint-enable no-unused-vars
    def handle_option_bool_and_params(self, params: dict, methodName: Str, optionName: str, defaultValue: Bool = None) -> list:
        # handleOptionAndParams read as a boolean (see checkOptionBool)
        value, newParams = self.handle_option_and_params(params, methodName, optionName, defaultValue)
        return [self.check_option_bool(methodName, optionName, value), newParams]

    # eslint-enable no-unused-vars
    def handle_option_bool_and_params_2(self, params: dict, methodName: str, optionName1: str, optionName2: str, defaultValue: Bool = None) -> list:
        value, newParams = self.handle_option_and_params_2(params, methodName, optionName1, optionName2, defaultValue)
        return [self.check_option_bool(methodName, optionName1, value), newParams]

    # eslint-enable no-unused-vars
    def handle_option_integer_and_params(self, params: object, methodName: Str, optionName: str, defaultValue: Int = None) -> list:
        # handleOptionAndParams read as an integer; the statically typed ports throw on another type
        value, newParams = self.handle_option_and_params(params, methodName, optionName, defaultValue)
        return [self.check_option_integer(methodName, optionName, value), newParams]

    # eslint-enable no-unused-vars
    def handle_option_integer_and_params_2(self, params: object, methodName: str, optionName1: str, optionName2: str, defaultValue: Int = None) -> list:
        value, newParams = self.handle_option_and_params_2(params, methodName, optionName1, optionName2, defaultValue)
        return [self.check_option_integer(methodName, optionName1, value), newParams]

    def handle_option(self, methodName: str, optionName: str, defaultValue: object = None) -> object:
        value = self.handle_option_and_params({}, methodName, optionName, defaultValue)[0]
        return None if self.is_empty_string(value) else value

    def handle_market_type_and_params(self, methodName: str, market: Market = None, params: dict = {}, defaultValue: Str = None) -> list:
        """
        @ignore
        @param methodName the method calling handleMarketTypeAndParams
        :param Market market:
        :param dict params:
        :param str [params.type]: type assigned by user
        :param str [params.defaultType]: same as params.type
        :param str [defaultValue]: assigned programatically in the method calling handleMarketTypeAndParams
        :returns [str, dict]: the market type and params with type and defaultType omitted
        """
        # type from param
        type = self.safe_string_2(params, 'defaultType', 'type')
        if type is not None:
            paramsOmitted = self.omit(params, ['defaultType', 'type'])
            return [type, paramsOmitted]
        # type from market
        if market is not None:
            return [market['type'], params]
        # type from default-argument
        if defaultValue is not None:
            return [defaultValue, params]
        methodOptions = self.safe_dict(self.options, methodName)
        typeFromMethod = self.safe_string_2(methodOptions, 'defaultType', 'type')
        if typeFromMethod is not None:
            return [typeFromMethod, params]
        defaultType = self.safe_string_2(self.options, 'defaultType', 'type', 'spot')
        return [defaultType, params]

    def handle_sub_type_and_params(self, methodName: str, market: Market = None, params: dict = {}, defaultValue: object = None) -> list:
        subType = None
        # if set in params, it takes precedence
        subTypeInParams = self.safe_string_2(params, 'subType', 'defaultSubType')
        # avoid omitting if it's not present
        if subTypeInParams is not None:
            if (subTypeInParams == 'linear') or (subTypeInParams == 'inverse'):
                subType = subTypeInParams
            paramsOmitted = self.omit(params, ['subType', 'defaultSubType'])
            return [subType, paramsOmitted]
        else:
            # at first, check from market object
            if market is not None:
                if market['linear']:
                    subType = 'linear'
                elif market['inverse']:
                    subType = 'inverse'
            # if it was not defined in market object
            if subType is None:
                values = self.handle_option_and_params({}, methodName, 'subType', defaultValue)  # no need to re-test params here
                subType = values[0]
        return [subType, params]

    def handle_margin_mode_and_params(self, methodName: str, params: dict = {}, defaultValue: Str = None) -> list:
        """
        @ignore
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns Array: the marginMode in lowercase as specified by params["marginMode"], params["defaultMarginMode"] this.options["marginMode"] or this.options["defaultMarginMode"]
        """
        return self.handle_option_string_and_params(params, methodName, 'marginMode', defaultValue)

    def throw_exactly_matched_exception(self, exact: dict, string: Str, message: Str) -> None:
        if string is None:
            return
        if string in exact:
            raise exact[string](message)

    def throw_broadly_matched_exception(self, broad: dict, string: Str, message: Str) -> None:
        broadKey = self.find_broadly_matched_key(broad, string)
        if broadKey is not None:
            raise broad[broadKey](message)

    def find_broadly_matched_key(self, broad: dict, errorString: Str) -> Str:
        # a helper for matching error strings exactly vs broadly
        broadDict = self.extend({}, broad)
        keys = list(broadDict.keys())
        for i in range(0, len(keys)):
            key = keys[i]
            if errorString is not None:
                if errorString.find(key) >= 0:
                    return key
        return None

    def handle_errors(self, code: int, reason: str, url: str, method: str, headers: dict, body: str, response: object, requestHeaders: dict, requestBody: Str) -> Bool:
        # it is a stub method that must be overrided in the derived exchange classes
        # throw new NotSupported (this.id + ' handleErrors() not implemented yet');
        return None

    def calculate_rate_limiter_cost(self, api: list[str], method: str, path: str, params: object, config: dict = {}) -> object:
        return self.safe_value(config, 'cost', 1)

    def fetch_spot_tickers(self, symbols: Strings = None, params: dict = {}) -> Tickers:
        raise NotSupported(self.id + ' fetchSpotTickers() is not supported yet')

    def fetch_contract_tickers(self, symbols: Strings = None, params: dict = {}) -> Tickers:
        raise NotSupported(self.id + ' fetchContractTickers() is not supported yet')

    def fetch_order_books(self, symbols: Strings = None, limit: Int = None, params: dict = {}) -> OrderBooks:
        raise NotSupported(self.id + ' fetchOrderBooks() is not supported yet')

    def un_watch_tickers(self, symbols: Strings = None, params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchTickers() is not supported yet')

    def un_watch_funding_rate(self, symbol: str, params: dict = {}) -> object:
        raise NotSupported(self.id + ' unWatchFundingRate() is not supported yet')

    def create_twap_order(self, symbol: str, side: OrderSide, amount: float, duration: float, params: dict = {}) -> Order:
        raise NotSupported(self.id + ' createTwapOrder() is not supported yet')

    def create_convert_trade(self, id: str, fromCode: str, toCode: str, amount: Num = None, params: dict = {}) -> Conversion:
        raise NotSupported(self.id + ' createConvertTrade() is not supported yet')

    def fetch_convert_trade(self, id: str, code: Str = None, params: dict = {}) -> Conversion:
        raise NotSupported(self.id + ' fetchConvertTrade() is not supported yet')

    def fetch_convert_trade_history(self, code: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Conversion]:
        raise NotSupported(self.id + ' fetchConvertTradeHistory() is not supported yet')

    def fetch_position_mode(self, symbol: Str = None, params: dict = {}) -> PositionModeInfo:
        raise NotSupported(self.id + ' fetchPositionMode() is not supported yet')

    def fetch_adl_rank(self, symbol: str, params: dict = {}) -> ADL:
        raise NotSupported(self.id + ' fetchADLRank() is not supported yet')

    def fetch_positions_adl_rank(self, symbols: Strings = None, params: dict = {}) -> list[ADL]:
        raise NotSupported(self.id + ' fetchPositionsADLRank() is not supported yet')

    def fetch_position_adl_rank(self, symbol: str, params: dict = {}) -> ADL:
        if self.has['fetchPositionsADLRank'] is not None and self.has['fetchPositionsADLRank'] is not False:
            self.load_markets()
            market = self.market(symbol)
            symbolResolved = market['symbol']
            ranks = self.fetch_positions_adl_rank([symbolResolved], params)
            rank = self.safe_dict(ranks, 0)
            if rank is None:
                raise NullResponse(self.id + ' fetchPositionsADLRank() could not find a rank for ' + symbolResolved)
            else:
                return rank
        else:
            raise NotSupported(self.id + ' fetchPositionsADLRank() is not supported yet')

    def set_take_profit_and_stop_loss_params(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, takeProfit: Num = None, stopLoss: Num = None, params: dict = {}) -> dict:
        if (takeProfit is None) and (stopLoss is None):
            raise ArgumentsRequired(self.id + ' createOrderWithTakeProfitAndStopLoss() requires either a takeProfit or stopLoss argument')
        takeProfitType = self.safe_string(params, 'takeProfitType')
        takeProfitPriceType = self.safe_string(params, 'takeProfitPriceType')
        takeProfitLimitPrice = self.safe_string(params, 'takeProfitLimitPrice')
        takeProfitAmount = self.safe_string(params, 'takeProfitAmount')
        stopLossType = self.safe_string(params, 'stopLossType')
        stopLossPriceType = self.safe_string(params, 'stopLossPriceType')
        stopLossLimitPrice = self.safe_string(params, 'stopLossLimitPrice')
        stopLossAmount = self.safe_string(params, 'stopLossAmount')
        if takeProfit is not None:
            takeProfitRequest = {
                'triggerPrice': takeProfit,
            }
            if takeProfitType is not None:
                takeProfitRequest['type'] = takeProfitType
            if takeProfitPriceType is not None:
                takeProfitRequest['priceType'] = takeProfitPriceType
            if takeProfitLimitPrice is not None:
                takeProfitRequest['price'] = self.parse_to_numeric(takeProfitLimitPrice)
            if takeProfitAmount is not None:
                takeProfitRequest['amount'] = self.parse_to_numeric(takeProfitAmount)
            params['takeProfit'] = takeProfitRequest
        if stopLoss is not None:
            stopLossRequest = {
                'triggerPrice': stopLoss,
            }
            if stopLossType is not None:
                stopLossRequest['type'] = stopLossType
            if stopLossPriceType is not None:
                stopLossRequest['priceType'] = stopLossPriceType
            if stopLossLimitPrice is not None:
                stopLossRequest['price'] = self.parse_to_numeric(stopLossLimitPrice)
            if stopLossAmount is not None:
                stopLossRequest['amount'] = self.parse_to_numeric(stopLossAmount)
            params['stopLoss'] = stopLossRequest
        paramsOmitted = self.omit(params, [
            'takeProfitType',
            'takeProfitPriceType',
            'takeProfitLimitPrice',
            'takeProfitAmount',
            'stopLossType',
            'stopLossPriceType',
            'stopLossLimitPrice',
            'stopLossAmount',
        ])
        return paramsOmitted

    def create_spot_orders(self, orders: list[OrderRequest], params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' createSpotOrders() is not supported yet')

    def create_contract_orders(self, orders: list[OrderRequest], params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' createContractOrders() is not supported yet')

    def cancel_spot_order(self, id: str, symbol: Str = None, params: dict = {}) -> Order:
        raise NotSupported(self.id + ' cancelSpotOrder() is not supported yet')

    def cancel_contract_order(self, id: str, symbol: Str = None, params: dict = {}) -> Order:
        raise NotSupported(self.id + ' cancelContractOrder() is not supported yet')

    def cancel_all_spot_orders(self, symbol: Str = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' cancelAllSpotOrders() is not supported yet')

    def cancel_all_contract_orders(self, symbol: Str = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' cancelAllContractOrders() is not supported yet')

    def cancel_all_orders_after(self, timeout: Int, params: dict = {}) -> dict:
        raise NotSupported(self.id + ' cancelAllOrdersAfter() is not supported yet')

    def cancel_orders_for_symbols(self, orders: list[CancellationRequest], params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' cancelOrdersForSymbols() is not supported yet')

    def fetch_my_liquidations(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Liquidation]:
        raise NotSupported(self.id + ' fetchMyLiquidations() is not supported yet')

    def fetch_liquidations(self, symbol: str, since: Int = None, limit: Int = None, params: dict = {}) -> list[Liquidation]:
        raise NotSupported(self.id + ' fetchLiquidations() is not supported yet')

    def fetch_greeks(self, symbol: str, params: dict = {}) -> Greeks:
        raise NotSupported(self.id + ' fetchGreeks() is not supported yet')

    def fetch_all_greeks(self, symbols: Strings = None, params: dict = {}) -> AllGreeks:
        raise NotSupported(self.id + ' fetchAllGreeks() is not supported yet')

    def fetch_option_chain(self, code: str, params: dict = {}) -> OptionChain:
        raise NotSupported(self.id + ' fetchOptionChain() is not supported yet')

    def fetch_option(self, symbol: str, params: dict = {}) -> Option:
        raise NotSupported(self.id + ' fetchOption() is not supported yet')

    def fetch_convert_quote(self, fromCode: str, toCode: str, amount: Num = None, params: dict = {}) -> Conversion:
        raise NotSupported(self.id + ' fetchConvertQuote() is not supported yet')

    def fetch_deposits_withdrawals(self, code: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Transaction]:
        """
        fetch history of deposits and withdrawals
        :param str [code]: unified currency code for the currency of the deposit/withdrawals, default is None
        :param int [since]: timestamp in ms of the earliest deposit/withdrawal, default is None
        :param int [limit]: max number of deposit/withdrawals to return, default is None
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: a list of `transaction structures <https://docs.ccxt.com/?id=transaction-structure>`
        """
        raise NotSupported(self.id + ' fetchDepositsWithdrawals() is not supported yet')

    def fetch_deposits(self, code: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Transaction]:
        raise NotSupported(self.id + ' fetchDeposits() is not supported yet')

    def fetch_withdrawals(self, code: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Transaction]:
        raise NotSupported(self.id + ' fetchWithdrawals() is not supported yet')

    def fetch_deposits_ws(self, code: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Transaction]:
        raise NotSupported(self.id + ' fetchDepositsWs() is not supported yet')

    def fetch_withdrawals_ws(self, code: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Transaction]:
        raise NotSupported(self.id + ' fetchWithdrawalsWs() is not supported yet')

    def fetch_funding_rate_history(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[FundingRateHistory]:
        raise NotSupported(self.id + ' fetchFundingRateHistory() is not supported yet')

    def fetch_funding_history(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[FundingHistory]:
        raise NotSupported(self.id + ' fetchFundingHistory() is not supported yet')

    def parse_last_price(self, price: dict, market: Market = None) -> LastPrice:
        raise NotSupported(self.id + ' parseLastPrice() is not supported yet')

    def fetch_deposit_address(self, code: str, params: dict = {}) -> DepositAddress:
        if self.has['fetchDepositAddresses'] is not None and self.has['fetchDepositAddresses'] is not False:
            depositAddressesList = self.fetch_deposit_addresses([code], params)
            depositAddresses = self.index_by(depositAddressesList, 'currency')
            if self.safe_dict(depositAddresses, code) is None:
                raise InvalidAddress(self.id + ' fetchDepositAddress() could not find a deposit address for ' + code + ', make sure you have created a corresponding deposit address in your wallet on the exchange website')
            return self.safe_dict(depositAddresses, code)
        elif self.has['fetchDepositAddressesByNetwork'] is not None and self.has['fetchDepositAddressesByNetwork'] is not False:
            network = self.safe_string(params, 'network')
            paramsOmitted = self.omit(params, 'network')
            addressStructures = self.fetch_deposit_addresses_by_network(code, paramsOmitted)
            if network is not None:
                return self.safe_dict(addressStructures, network)
            else:
                keys = list(addressStructures.keys())
                key = keys[0]
                return self.safe_dict(addressStructures, key)
        else:
            raise NotSupported(self.id + ' fetchDepositAddress() is not supported yet')

    def fetch_contract_deposit_address(self, code: str, params: dict = {}) -> DepositAddress:
        raise NotSupported(self.id + ' fetchContractDepositAddress() is not supported yet')

    def account(self) -> BalanceAccount:
        return {
            'free': None,
            'used': None,
            'total': None,
        }

    def merge_balance_account(self, result: dict, code: str, account: dict) -> dict:
        """
        @ignore
        merges a per-market (isolated margin) account into a flat code-keyed balance dict, summing string fields when the code recurs across markets
        :param dict result: the code-keyed balance dict being built
        :param str code: unified currency code
        :param dict account: a balance account with string free/used/total/debt
        :returns dict: result — callers MUST reassign the return value to their own result: PHP arrays are passed by value, so the mutation is not visible through the argument
        """
        if not (code in result):
            result[code] = account
            return result
        fields = ['free', 'used', 'total', 'debt']
        merged = {}
        for i in range(0, len(fields)):
            field = fields[i]
            current = self.safe_string(result[code], field)
            incoming = self.safe_string(account, field)
            if current is None:
                merged[field] = incoming
            elif incoming is not None:
                merged[field] = Precise.string_add(current, incoming)
        mergedAccount = self.extend(result[code], merged)
        result[code] = mergedAccount
        return result

    def common_currency_code(self, code: str) -> str:
        if not self.substituteCommonCurrencyCodes:
            return code
        return self.safe_string(self.commonCurrencies, code, code)

    def currency(self, code: Str) -> CurrencyInterface:
        if code is None:
            raise ArgumentsRequired(self.id + ' currency() requires a code argument')
        keys = list(self.currencies.keys())
        numCurrencies = len(keys)
        if numCurrencies == 0:
            raise ExchangeError(self.id + ' currencies not loaded')
        currencies = self.currencies
        currenciesById = self.currencies_by_id
        if code in currencies:
            return currencies[code]
        elif (currenciesById is not None) and (code in currenciesById):
            return currenciesById[code]
        raise ExchangeError(self.id + ' does not have currency code ' + code)

    def market(self, symbol: Str) -> MarketInterface:
        if symbol is None:
            raise ArgumentsRequired(self.id + ' market() requires a symbol argument')
        markets = self.markets
        if markets is None:
            raise ExchangeError(self.id + ' markets not loaded')
        marketsById = self.markets_by_id
        if symbol in markets:
            return markets[symbol]
        elif (marketsById is not None) and (symbol in marketsById):
            marketsList = marketsById[symbol]
            defaultType = self.safe_string_2(self.options, 'defaultType', 'defaultSubType', 'spot')
            for i in range(0, len(marketsList)):
                market = marketsList[i]
                if self.safe_bool(market, defaultType, False):
                    return market
            return marketsList[0]
        elif (symbol.endswith('-C')) or (symbol.endswith('-P')) or (symbol.startswith('C-')) or (symbol.startswith('P-')):
            return self.create_expired_option_market(symbol)
        raise BadSymbol(self.id + ' does not have market symbol ' + symbol)

    def create_expired_option_market(self, symbol: str) -> MarketInterface:
        raise NotSupported(self.id + ' createExpiredOptionMarket () is not supported yet')

    def is_leveraged_currency(self, currencyCode: str, checkBaseCoin: Bool = False, existingCurrencies: dict = None) -> bool:
        leverageSuffixes = [
            '2L',
            '2S',
            '3L',
            '3S',
            '4L',
            '4S',
            '5L',
            '5S',
            'UP',
            'DOWN',
            'BULL',
            'BEAR',
        ]
        for i in range(0, len(leverageSuffixes)):
            leverageSuffix = leverageSuffixes[i]
            endsWithSuffix = currencyCode.endswith(leverageSuffix)
            if endsWithSuffix:
                if not checkBaseCoin:
                    return True
                else:
                    # check if base currency is inside dict
                    baseCurrencyCode = currencyCode.replace(leverageSuffix, '')
                    if (existingCurrencies is not None) and (baseCurrencyCode in existingCurrencies):
                        return True
        return False

    def cost_to_precision(self, symbol: Str, cost: object) -> Str:
        if cost is None:
            return None
        market = self.market(symbol)
        return self.decimal_to_precision(cost, TRUNCATE, self.safe_string_2(market['precision'], 'cost', 'price'), self.precisionMode, self.paddingMode)

    def price_to_precision(self, symbol: Str, price: object) -> Str:
        if price is None:
            return None
        market = self.market(symbol)
        marketSymbol = market['symbol']
        precision = self.safe_dict(market, 'precision', {})
        result = self.decimal_to_precision(price, ROUND, precision['price'], self.precisionMode, self.paddingMode)
        if result == '0':
            pricePrecision = self.number_to_string(precision['price'])
            if pricePrecision is None:
                raise BadSymbol(self.id + ' priceToPrecision() market ' + marketSymbol + ' has no price precision')
            raise InvalidOrder(self.id + ' price of ' + marketSymbol + ' must be greater than minimum price precision of ' + pricePrecision)
        return result

    def amount_to_precision(self, symbol: Str, amount: object) -> Str:
        if amount is None:
            return None
        market = self.market(symbol)
        marketSymbol = market['symbol']
        precision = self.safe_dict(market, 'precision', {})
        result = self.decimal_to_precision(amount, TRUNCATE, precision['amount'], self.precisionMode, self.paddingMode)
        if result == '0':
            amountPrecision = self.number_to_string(precision['amount'])
            if amountPrecision is None:
                raise BadSymbol(self.id + ' amountToPrecision() market ' + marketSymbol + ' has no amount precision')
            raise InvalidOrder(self.id + ' amount of ' + marketSymbol + ' must be greater than minimum amount precision of ' + amountPrecision)
        return result

    def fee_to_precision(self, symbol: Str, fee: object) -> Str:
        if fee is None:
            return None
        market = self.market(symbol)
        precision = self.safe_dict(market, 'precision', {})
        return self.decimal_to_precision(fee, ROUND, precision['price'], self.precisionMode, self.paddingMode)

    def currency_to_precision(self, code: Str, fee: Num | str, networkCode: Str = None) -> Str:
        if code is None:
            raise ArgumentsRequired(self.id + ' currencyToPrecision() requires a code argument')
        currency = self.currencies[code]
        precision = self.safe_value(currency, 'precision')
        if networkCode is not None:
            networks = self.safe_dict(currency, 'networks', {})
            networkItem = self.safe_dict(networks, networkCode, {})
            precision = self.safe_value(networkItem, 'precision', precision)
        if precision is None:
            return self.force_string(fee)
        else:
            roundingMode = self.safe_integer(self.options, 'currencyToPrecisionRoundingMode', ROUND)
            return self.decimal_to_precision(fee, roundingMode, precision, self.precisionMode, self.paddingMode)

    def force_string(self, value: Num | str) -> Str:
        if not isinstance(value, str):
            return self.number_to_string(value)
        return value

    def is_tick_precision(self) -> bool:
        return self.precisionMode == TICK_SIZE

    def is_significant_precision(self) -> bool:
        return self.precisionMode == SIGNIFICANT_DIGITS

    def safe_number(self, obj: object, key: NullableIndexType, defaultNumber: Num = None) -> Num:
        value = self.safe_string(obj, key)
        return self.parse_number(value, defaultNumber)

    def safe_number_n(self, obj: object, arr: list[NullableIndexType], defaultNumber: Num = None) -> Num:
        value = self.safe_string_n(obj, arr)
        return self.parse_number(value, defaultNumber)

    def parse_precision(self, precision: str = None) -> Str:
        """
        @ignore
        :param str precision: The number of digits to the right of the decimal
        :returns str: a string number equal to 1e-precision
        """
        if precision is None:
            return None
        precisionNumber = int(precision)
        if precisionNumber is None:
            return None
        if precisionNumber == 0:
            return '1'
        if precisionNumber > 0:
            parsedPrecision = '0.'
            for i in range(0, precisionNumber - 1):
                parsedPrecision = parsedPrecision + '0'
            return parsedPrecision + '1'
        else:
            parsedPrecision = '1'
            for i in range(0, -1 - precisionNumber):
                parsedPrecision = parsedPrecision + '0'
            return parsedPrecision + '0'

    def integer_precision_to_amount(self, precision: Str) -> Str:
        """
        @ignore
        handles positive & negative numbers too. parsePrecision() does not handle negative numbers, but this method handles
        :param str precision: The number of digits to the right of the decimal
        :returns str: a string number equal to 1e-precision
        """
        if precision is None:
            return None
        if Precise.string_ge(precision, '0'):
            return self.parse_precision(precision)
        else:
            positivePrecisionString = Precise.string_abs(precision)
            if positivePrecisionString is None:
                return None
            positivePrecision = int(positivePrecisionString)
            if positivePrecision is None:
                return None
            parsedPrecision = '1'
            for i in range(0, positivePrecision - 1):
                parsedPrecision = parsedPrecision + '0'
            return parsedPrecision + '0'

    def load_time_difference(self, params: dict = {}) -> object:
        serverTime = self.fetch_time(params)
        after = self.milliseconds()
        if serverTime is None:
            raise ExchangeError(self.id + ' loadTimeDifference() missing serverTime')
        self.options['timeDifference'] = after - serverTime
        return self.parse_to_int(self.options['timeDifference'])

    def implode_hostname(self, url: str) -> str:
        return self.implode_params(url, {
            'hostname': self.hostname,
        })

    def fetch_market_leverage_tiers(self, symbol: str, params: dict = {}) -> list[LeverageTier]:
        if self.has['fetchLeverageTiers'] is not None and self.has['fetchLeverageTiers'] is not False:
            market = self.market(symbol)
            if not market['contract']:
                raise BadSymbol(self.id + ' fetchMarketLeverageTiers() supports contract markets only')
            tiers = self.fetch_leverage_tiers([symbol])
            marketTiers = self.safe_list(tiers, symbol)
            return marketTiers
        else:
            raise NotSupported(self.id + ' fetchMarketLeverageTiers() is not supported yet')

    def create_sub_account(self, name: str, params: dict = {}) -> dict:
        raise NotSupported(self.id + ' createSubAccount() is not supported yet')

    def safe_currency_code(self, currencyId: Str, currency: Currency = None) -> Str:
        # Code-only lookups do not need a full currency structure on a cache miss.
        if currencyId is None:
            return self.safe_string(currency, 'code')
        if self.currencies_by_id is not None:
            cached = self.safe_dict(self.currencies_by_id, currencyId)
            if cached is not None:
                return self.safe_string(cached, 'code')
        code = self.common_currency_code(currencyId.upper())
        return None if (code == '') else code

    def filter_by_symbol_since_limit(self, array: list[object] | None, symbol: Str = None, since: Int = None, limit: Int = None, tail: bool = False) -> list:
        return self.filter_by_value_since_limit(array, 'symbol', symbol, since, limit, 'timestamp', tail)

    def filter_by_currency_since_limit(self, array: list[object] | None, code: Str = None, since: Int = None, limit: Int = None, tail: bool = False) -> list:
        return self.filter_by_value_since_limit(array, 'currency', code, since, limit, 'timestamp', tail)

    def filter_by_symbols_since_limit(self, array: list[object] | None, symbols: Strings = None, since: Int = None, limit: Int = None, tail: bool = False) -> list:
        result = self.filter_by_array(array, 'symbol', symbols, False)
        return self.filter_by_since_limit(result, since, limit, 'timestamp', tail)

    def parse_last_prices(self, pricesData: dict | list[dict], symbols: Strings = None, params: dict = {}) -> LastPrices:
        #
        # the value of tickers is either a dict or a list
        #
        # dict
        #
        #     {
        #         'marketId1': { ... },
        #         'marketId2': { ... },
        #         ...
        #     }
        #
        # list
        #
        #     [
        #         { 'market': 'marketId1', ... },
        #         { 'market': 'marketId2', ... },
        #         ...
        #     ]
        #
        if isinstance(pricesData, list):
            return self.parse_last_prices_list(pricesData, symbols, params)
        return self.parse_last_prices_dict(pricesData, symbols, params)

    def parse_last_prices_list(self, pricesData: list[dict], symbols: Strings = None, params: dict = {}) -> LastPrices:
        results = []
        for i in range(0, len(pricesData)):
            results.append(self.extend(self.parse_last_price(self.extend({}, pricesData[i])), params))
        return self.index_by(self.filter_by_array(results, 'symbol', self.market_symbols(symbols), False), 'symbol')

    def parse_last_prices_dict(self, pricesData: dict, symbols: Strings = None, params: dict = {}) -> LastPrices:
        results = []
        pricesDict = self.extend({}, pricesData)
        marketIds = list(pricesDict.keys())
        for i in range(0, len(marketIds)):
            marketId = marketIds[i]
            market = self.safe_market(marketId)
            results.append(self.extend(self.parse_last_price(self.extend({}, pricesDict[marketId]), market), params))
        return self.index_by(self.filter_by_array(results, 'symbol', self.market_symbols(symbols), False), 'symbol')

    def parse_tickers(self, tickers: object, symbols: Strings = None, params: dict = {}) -> Tickers:
        #
        # the value of tickers is either a dict or a list
        #
        #
        # dict
        #
        #     {
        #         'marketId1': { ... },
        #         'marketId2': { ... },
        #         'marketId3': { ... },
        #         ...
        #     }
        #
        # list
        #
        #     [
        #         { 'market': 'marketId1', ... },
        #         { 'market': 'marketId2', ... },
        #         { 'market': 'marketId3', ... },
        #         ...
        #     ]
        #
        if isinstance(tickers, list):
            return self.parse_tickers_list(tickers, symbols, params)
        return self.parse_tickers_dict(tickers, symbols, params)

    def parse_tickers_list(self, tickers: list[dict], symbols: Strings = None, params: dict = {}) -> Tickers:
        results = []
        tickersArray = self.to_array(tickers)
        for i in range(0, len(tickersArray)):
            ticker = self.extend(self.parse_ticker(self.safe_dict(tickersArray, i, {})), params)
            results.append(ticker)
        return self.filter_by_array_tickers(results, 'symbol', self.market_symbols(symbols))

    def parse_tickers_dict(self, tickers: dict, symbols: Strings = None, params: dict = {}) -> Tickers:
        results = []
        tickersDict = self.extend({}, tickers)
        marketIds = list(tickersDict.keys())
        for i in range(0, len(marketIds)):
            marketId = marketIds[i]
            market = self.safe_market(marketId)
            rawTicker = self.safe_dict(tickersDict, marketId, {})
            ticker = self.extend(self.parse_ticker(rawTicker, market), params)
            results.append(ticker)
        return self.filter_by_array_tickers(results, 'symbol', self.market_symbols(symbols))

    def parse_deposit_addresses(self, addresses: list, codes: Strings = None, indexed: bool = True, params: dict = {}) -> list[DepositAddress]:
        result = []
        for i in range(0, len(addresses)):
            address = self.extend(self.parse_deposit_address(self.safe_dict(addresses, i, {})), params)
            if (codes is None) or ((self.safe_string(address, 'currency') in codes)):
                result.append(address)
        if indexed:
            result = self.to_array(self.filter_by_array(result, 'currency', None, indexed))
        return result

    def parse_borrow_interests(self, response: list, market: Market = None) -> list[BorrowInterest]:
        interests = []
        for i in range(0, len(response)):
            row = self.safe_dict(response, i, {})
            interests.append(self.parse_borrow_interest(row, market))
        return interests

    def parse_borrow_rate(self, info: object, currency: Currency = None) -> dict:
        raise NotSupported(self.id + ' parseBorrowRate() is not supported yet')

    def parse_borrow_rate_history(self, response: list[object], code: Str, since: Int, limit: Int) -> list[CrossBorrowRate]:
        result = []
        for i in range(0, len(response)):
            result.append(self.parse_borrow_rate(self.safe_dict(response, i)))
        sorted = self.sort_by(result, 'timestamp')
        return self.filter_by_currency_since_limit(sorted, code, since, limit)

    def parse_isolated_borrow_rates(self, info: list) -> IsolatedBorrowRates:
        result = {}
        for i in range(0, len(info)):
            item = self.safe_dict(info, i, {})
            borrowRate = self.parse_isolated_borrow_rate(item)
            symbol = self.safe_string(borrowRate, 'symbol')
            result[symbol] = borrowRate
        return result

    def parse_funding_rate_histories(self, response: list[dict], market: Market = None, since: Int = None, limit: Int = None) -> list[FundingRateHistory]:
        rates = []
        for i in range(0, len(response)):
            rates.append(self.parse_funding_rate_history(response[i], market))
        sorted = self.sort_by(rates, 'timestamp')
        symbol = self.safe_string(market, 'symbol')
        return self.filter_by_symbol_since_limit(sorted, symbol, since, limit)

    def safe_symbol(self, marketId: Str, market: Market = None, delimiter: Str = None, marketType: Str = None) -> str:
        marketResolved = self.safe_market(marketId, market, delimiter, marketType)
        return marketResolved['symbol']

    def parse_funding_rate(self, contract: dict, market: Market = None) -> FundingRate:
        raise NotSupported(self.id + ' parseFundingRate() is not supported yet')

    def parse_funding_rates(self, response: list[dict], symbols: Strings = None) -> FundingRates:
        fundingRates = {}
        for i in range(0, len(response)):
            parsed = self.parse_funding_rate(self.safe_dict(response, i, {}))
            symbol = parsed['symbol']
            if symbol is not None:
                fundingRates[symbol] = parsed
        return self.index_by(self.filter_by_array(fundingRates, 'symbol', symbols, False), 'symbol')

    def parse_long_short_ratio(self, info: dict, market: Market = None) -> LongShortRatio:
        raise NotSupported(self.id + ' parseLongShortRatio() is not supported yet')

    def parse_long_short_ratio_history(self, response: list[dict], market: Market = None, since: Int = None, limit: Int = None) -> list[LongShortRatio]:
        rates = []
        for i in range(0, len(response)):
            rates.append(self.parse_long_short_ratio(self.extend({}, response[i]), market))
        sorted = self.sort_by(rates, 'timestamp')
        symbol = self.safe_string(market, 'symbol')
        return self.filter_by_symbol_since_limit(sorted, symbol, since, limit)

    def handle_trigger_prices_and_params(self, symbol: Str, params: dict, omitParams: bool = True) -> list:
        #
        triggerPrice = self.safe_number_2(params, 'triggerPrice', 'stopPrice')
        triggerPriceStr = None
        stopLossPrice = self.safe_number(params, 'stopLossPrice')
        stopLossPriceStr = None
        takeProfitPrice = self.safe_number(params, 'takeProfitPrice')
        takeProfitPriceStr = None
        #
        keysToOmit = []
        if triggerPrice is not None:
            if omitParams:
                keysToOmit.append('triggerPrice')
                keysToOmit.append('stopPrice')
            triggerPriceStr = self.price_to_precision(symbol, triggerPrice)
        if stopLossPrice is not None:
            if omitParams:
                keysToOmit.append('stopLossPrice')
            stopLossPriceStr = self.price_to_precision(symbol, stopLossPrice)
        if takeProfitPrice is not None:
            if omitParams:
                keysToOmit.append('takeProfitPrice')
            takeProfitPriceStr = self.price_to_precision(symbol, takeProfitPrice)
        keysToOmitLength = len(keysToOmit)
        paramsOmitted = self.omit(params, keysToOmit) if (keysToOmitLength > 0) else params
        return [triggerPriceStr, stopLossPriceStr, takeProfitPriceStr, paramsOmitted]

    def handle_trigger_direction_and_params(self, params: dict, exchangeSpecificKey: Str = None, allowEmpty: Bool = False) -> list:
        """
        @ignore
        :returns [str, dict]: the trigger-direction value and omited params
        """
        triggerDirection = self.safe_string(params, 'triggerDirection')
        exchangeSpecificDefined = (exchangeSpecificKey is not None) and (exchangeSpecificKey in params)
        paramsOmitted = self.omit(params, 'triggerDirection') if (triggerDirection is not None) else params
        # throw exception if:
        # A) if provided value is not unified (support old "up/down" strings too)
        # B) if exchange specific "trigger direction key" (eg. "stopPriceSide") was not provided
        if (triggerDirection not in ['ascending', 'descending', 'up', 'down', 'above', 'below']) and not exchangeSpecificDefined and not allowEmpty:
            raise ArgumentsRequired(self.id + ' createOrder() : trigger orders require params["triggerDirection"] to be either "ascending" or "descending"')
        # if old format was provided, overwrite to new
        if triggerDirection == 'up' or triggerDirection == 'above':
            triggerDirection = 'ascending'
        elif triggerDirection == 'down' or triggerDirection == 'below':
            triggerDirection = 'descending'
        return [triggerDirection, paramsOmitted]

    def handle_trigger_and_params(self, params: dict) -> list:
        isTrigger = self.safe_bool_2(params, 'trigger', 'stop')
        paramsOmitted = self.omit(params, ['trigger', 'stop']) if (isTrigger is True) else params
        return [isTrigger, paramsOmitted]

    def is_trigger_order(self, params: dict) -> list:
        # for backwards compatibility
        return self.handle_trigger_and_params(params)

    def is_post_only(self, isMarketOrder: bool, exchangeSpecificParam: bool, params: dict = {}) -> bool:
        """
        @ignore
        :param str type: Order type
        :param boolean exchangeSpecificParam: exchange specific postOnly
        :param dict [params]: exchange specific params
        :returns boolean: True if a post only order, False otherwise
        """
        timeInForce = self.safe_string_upper(params, 'timeInForce')
        # we assume timeInForce is uppercase from safeStringUpper (params, 'timeInForce')
        ioc = timeInForce == 'IOC'
        fok = timeInForce == 'FOK'
        timeInForcePostOnly = timeInForce == 'PO'
        postOnly = self.safe_bool_2(params, 'postOnly', 'post_only', False) or timeInForcePostOnly or exchangeSpecificParam
        if postOnly:
            if ioc or fok:
                raise InvalidOrder(self.id + ' postOnly orders cannot have timeInForce equal to ' + timeInForce)
            elif isMarketOrder:
                raise InvalidOrder(self.id + ' market orders cannot be postOnly')
            else:
                return True
        else:
            return False

    def handle_post_only(self, isMarketOrder: bool, exchangeSpecificPostOnlyOption: bool, params: dict = {}) -> list:
        """
        @ignore
        :param str type: Order type
        :param boolean exchangeSpecificBoolean: exchange specific postOnly
        :param dict [params]: exchange specific params
        :returns Array:
        """
        timeInForce = self.safe_string_upper(params, 'timeInForce')
        ioc = timeInForce == 'IOC'
        fok = timeInForce == 'FOK'
        po = timeInForce == 'PO'
        postOnly = self.safe_bool(params, 'postOnly', False) or po or exchangeSpecificPostOnlyOption
        if postOnly:
            if ioc or fok:
                raise InvalidOrder(self.id + ' postOnly orders cannot have timeInForce equal to ' + timeInForce)
            elif isMarketOrder:
                raise InvalidOrder(self.id + ' market orders cannot be postOnly')
            else:
                keysToOmit = []
                if po:
                    keysToOmit = ['timeInForce', 'postOnly']
                else:
                    keysToOmit = ['postOnly']
                paramsOmitted = self.omit(params, keysToOmit)
                return [True, paramsOmitted]
        return [False, params]

    def fetch_last_prices(self, symbols: Strings = None, params: dict = {}) -> LastPrices:
        raise NotSupported(self.id + ' fetchLastPrices() is not supported yet')

    def fetch_trading_fees(self, params: dict = {}) -> TradingFees:
        raise NotSupported(self.id + ' fetchTradingFees() is not supported yet')

    def fetch_trading_fees_ws(self, params: dict = {}) -> TradingFees:
        raise NotSupported(self.id + ' fetchTradingFeesWs() is not supported yet')

    def fetch_convert_currencies(self, params: dict = {}) -> Currencies:
        raise NotSupported(self.id + ' fetchConvertCurrencies() is not supported yet')

    def parse_open_interest(self, interest: dict, market: Market = None) -> OpenInterest:
        raise NotSupported(self.id + ' parseOpenInterest () is not supported yet')

    def parse_open_interests(self, response: list, symbols: Strings = None) -> OpenInterests:
        result = {}
        for i in range(0, len(response)):
            parsed = self.parse_open_interest(response[i])
            symbol = self.safe_string(parsed, 'symbol')
            if symbol is not None:
                result[symbol] = parsed
        return self.index_by(self.filter_by_array(result, 'symbol', symbols, False), 'symbol')

    def parse_open_interests_history(self, response: list[object], market: Market = None, since: Int = None, limit: Int = None) -> list[OpenInterest]:
        interests = []
        for i in range(0, len(response)):
            interests.append(self.parse_open_interest(response[i], market))
        sorted = self.sort_by(interests, 'timestamp')
        symbol = self.safe_string(market, 'symbol')
        return self.filter_by_symbol_since_limit(sorted, symbol, since, limit)

    def fetch_funding_rate(self, symbol: str, params: dict = {}) -> FundingRate:
        if self.has['fetchFundingRates'] is not None and self.has['fetchFundingRates'] is not False:
            self.load_markets()
            market = self.market(symbol)
            symbolResolved = market['symbol']
            if not market['contract']:
                raise BadSymbol(self.id + ' fetchFundingRate() supports contract markets only')
            rates = self.fetch_funding_rates([symbolResolved], params)
            rate = self.safe_dict(rates, symbolResolved)
            if rate is None:
                raise NullResponse(self.id + ' fetchFundingRate () returned no data for ' + symbolResolved)
            else:
                return rate
        else:
            raise NotSupported(self.id + ' fetchFundingRate () is not supported yet')

    def fetch_funding_interval(self, symbol: str, params: dict = {}) -> FundingRate:
        if self.has['fetchFundingIntervals'] is not None and self.has['fetchFundingIntervals'] is not False:
            self.load_markets()
            market = self.market(symbol)
            symbolResolved = market['symbol']
            if not market['contract']:
                raise BadSymbol(self.id + ' fetchFundingInterval() supports contract markets only')
            rates = self.fetch_funding_intervals([symbolResolved], params)
            rate = self.safe_dict(rates, symbolResolved)
            if rate is None:
                raise NullResponse(self.id + ' fetchFundingInterval() returned no data for ' + symbolResolved)
            else:
                return rate
        else:
            raise NotSupported(self.id + ' fetchFundingInterval() is not supported yet')

    def fetch_mark_ohlcv(self, symbol: str, timeframe: str = '1m', since: Int = None, limit: Int = None, params: dict = {}) -> list[list]:
        """
        fetches historical mark price candlestick data containing the open, high, low, and close price of a market
        :param str symbol: unified symbol of the market to fetch OHLCV data for
        :param str timeframe: the length of time each candle represents
        :param int [since]: timestamp in ms of the earliest candle to fetch
        :param int [limit]: the maximum amount of candles to fetch
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns float[][]: A list of candles ordered as timestamp, open, high, low, close, None
        """
        if self.has['fetchMarkOHLCV'] is not None and self.has['fetchMarkOHLCV'] is not False:
            request = {
                'price': 'mark',
            }
            return self.fetch_ohlcv(symbol, timeframe, since, limit, self.extend(request, params))
        else:
            raise NotSupported(self.id + ' fetchMarkOHLCV () is not supported yet')

    def fetch_index_ohlcv(self, symbol: str, timeframe: str = '1m', since: Int = None, limit: Int = None, params: dict = {}) -> list[list]:
        """
        fetches historical index price candlestick data containing the open, high, low, and close price of a market
        :param str symbol: unified symbol of the market to fetch OHLCV data for
        :param str timeframe: the length of time each candle represents
        :param int [since]: timestamp in ms of the earliest candle to fetch
        :param int [limit]: the maximum amount of candles to fetch
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns: {} A list of candles ordered as timestamp, open, high, low, close, None
        """
        if self.has['fetchIndexOHLCV'] is not None and self.has['fetchIndexOHLCV'] is not False:
            request = {
                'price': 'index',
            }
            return self.fetch_ohlcv(symbol, timeframe, since, limit, self.extend(request, params))
        else:
            raise NotSupported(self.id + ' fetchIndexOHLCV () is not supported yet')

    def fetch_premium_index_ohlcv(self, symbol: str, timeframe: str = '1m', since: Int = None, limit: Int = None, params: dict = {}) -> list[list]:
        """
        fetches historical premium index price candlestick data containing the open, high, low, and close price of a market
        :param str symbol: unified symbol of the market to fetch OHLCV data for
        :param str timeframe: the length of time each candle represents
        :param int [since]: timestamp in ms of the earliest candle to fetch
        :param int [limit]: the maximum amount of candles to fetch
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns float[][]: A list of candles ordered as timestamp, open, high, low, close, None
        """
        if self.has['fetchPremiumIndexOHLCV'] is not None and self.has['fetchPremiumIndexOHLCV'] is not False:
            request = {
                'price': 'premiumIndex',
            }
            return self.fetch_ohlcv(symbol, timeframe, since, limit, self.extend(request, params))
        else:
            raise NotSupported(self.id + ' fetchPremiumIndexOHLCV () is not supported yet')

    def handle_time_in_force(self, params: dict = {}) -> Str:
        """
        @ignore
        Must add timeInForce to this.options to use this method
        :returns str: returns the exchange specific value for timeInForce
        """
        timeInForce = self.safe_string_upper(params, 'timeInForce')  # supported values GTC, IOC, PO
        if timeInForce is not None:
            exchangeValue = self.safe_string(self.options['timeInForce'], timeInForce)
            if exchangeValue is None:
                raise ExchangeError(self.id + ' does not support timeInForce "' + timeInForce + '"')
            return exchangeValue
        return None

    def convert_type_to_account(self, account: str) -> str:
        """
        @ignore
        Must add accountsByType to this.options to use this method
        :param str account: key for account name in this.options['accountsByType']
        :returns: the exchange specific account name or the isolated margin id for transfers
        """
        accountsByType = self.safe_dict(self.options, 'accountsByType', {})
        lowercaseAccount = account.lower()
        if lowercaseAccount in accountsByType:
            return self.safe_string(accountsByType, lowercaseAccount, account)
        markets = self.markets
        marketsById = self.markets_by_id
        if ((markets is not None) and (account in markets)) or ((marketsById is not None) and (account in marketsById)):
            market = self.market(account)
            return self.safe_string(market, 'id', account)
        else:
            return account

    def check_required_argument(self, methodName: str, argument: object, argumentName: str, options: list[str] = []) -> None:
        """
        @ignore
        :param str methodName: the name of the method that the argument is being checked for
        :param str argument: the argument's actual value provided
        :param str argumentName: the name of the argument being checked (for logging purposes)
        :param str[] options: a list of options that the argument can be
        :returns None:
        """
        optionsLength = len(options)
        if (argument is None) or ((optionsLength > 0) and (not ((argument in options)))):
            messageOptions = ', '.join(options)
            message = self.id + ' ' + methodName + '() requires a ' + argumentName + ' argument'
            if messageOptions != '':
                message += ', one of ' + '(' + messageOptions + ')'
            raise ArgumentsRequired(message)

    def check_required_margin_argument(self, methodName: str, symbol: Str, marginMode: str) -> None:
        """
        @ignore
        :param str symbol: unified symbol of the market
        :param str methodName: name of the method that requires a symbol
        :param str marginMode: is either 'isolated' or 'cross'
        """
        if (marginMode == 'isolated') and (symbol is None):
            raise ArgumentsRequired(self.id + ' ' + methodName + '() requires a symbol argument for isolated margin')
        elif (marginMode == 'cross') and (symbol is not None):
            raise ArgumentsRequired(self.id + ' ' + methodName + '() cannot have a symbol argument for cross margin')

    def parse_deposit_withdraw_fees(self, response: object, codes: Strings = None, currencyIdKey: Str = None) -> dict:
        """
        @ignore
        :param dict[]|dict response: unparsed response from the exchange
        :param str[]|None codes: the unified currency codes to fetch transactions fees for, returns all currencies when None
        :param str currencyIdKey: *should only be None when response is a dictionary* the object key that corresponds to the currency id
        :returns dict: objects with withdraw and deposit fees, indexed by currency codes
        """
        depositWithdrawFees = {}
        if isinstance(response, list):
            feeRows = response
            for i in range(0, len(feeRows)):
                dictionary = feeRows[i]
                currencyId = None
                if currencyIdKey is not None:
                    currencyId = self.safe_string(dictionary, currencyIdKey)
                currency = self.safe_currency(currencyId)
                code = self.safe_string(currency, 'code')
                if (codes is None) or ((code in codes)):
                    depositWithdrawFees[code] = self.parse_deposit_withdraw_fee(dictionary, currency)
            return depositWithdrawFees
        dictResponse = self.extend({}, response)
        keys = list(dictResponse.keys())
        for i in range(0, len(keys)):
            currencyId = keys[i]
            currency = self.safe_currency(currencyId)
            code = self.safe_string(currency, 'code')
            if (codes is None) or ((code in codes)):
                depositWithdrawFees[code] = self.parse_deposit_withdraw_fee(dictResponse[currencyId], currency)
        return depositWithdrawFees

    def parse_deposit_withdraw_fee(self, fee: dict, currency: Currency = None) -> object:
        raise NotSupported(self.id + ' parseDepositWithdrawFee() is not supported yet')

    def deposit_withdraw_fee(self, info: dict) -> dict:
        return {
            'info': info,
            'withdraw': {
                'fee': None,
                'percentage': None,
            },
            'deposit': {
                'fee': None,
                'percentage': None,
            },
            'networks': {},
        }

    def assign_default_deposit_withdraw_fees(self, fee: dict, currency: Currency = None) -> dict:
        """
        @ignore
        Takes a depositWithdrawFee structure and assigns the default values for withdraw and deposit
        :param dict fee: A deposit withdraw fee structure
        :param dict currency: A currency structure, the response from this.currency ()
        :returns dict: A deposit withdraw fee structure
        """
        feeDict = self.extend({}, fee)
        feeNetworks = self.extend({}, feeDict['networks'])
        networkKeys = list(feeNetworks.keys())
        numNetworks = len(networkKeys)
        currencyCode = self.safe_string(currency, 'code')
        for i in range(0, numNetworks):
            network = networkKeys[i]
            if (numNetworks == 1) or (network == currencyCode):
                networkFee = self.safe_dict(feeNetworks, network, {})
                fee['withdraw'] = networkFee['withdraw']
                fee['deposit'] = networkFee['deposit']
        return fee

    def parse_income(self, info: dict, market: Market = None) -> object:
        raise NotSupported(self.id + ' parseIncome () is not supported yet')

    def parse_incomes(self, incomes: list[dict], market: Market = None, since: Int = None, limit: Int = None) -> list[FundingHistory]:
        """
        @ignore
        parses funding fee info from exchange response
        :param dict[] incomes: each item describes once instance of currency being received or paid
        :param dict market: ccxt market
        :param int [since]: when defined, the response items are filtered to only include items after this timestamp
        :param int [limit]: limits the number of items in the response
        :returns dict[]: an array of `funding history structures <https://docs.ccxt.com/?id=funding-history-structure>`
        """
        result = []
        for i in range(0, len(incomes)):
            result.append(self.parse_income(self.extend({}, incomes[i]), market))
        sorted = self.sort_by(result, 'timestamp')
        symbol = self.safe_string(market, 'symbol')
        return self.filter_by_symbol_since_limit(sorted, symbol, since, limit)

    def get_market_from_symbols(self, symbols: Strings = None) -> Market:
        """
        :param str[]|None symbols: list of unified symbols (first element selects the market)
        :returns MarketInterface|None: market structure for the first symbol, or None if symbols is None
        Overloads: non-null `string[]` input yields `MarketInterface`; optional input yields `Market`.
        """
        if symbols is None:
            return None
        firstMarket = self.safe_string(symbols, 0)
        if firstMarket is None:
            # an empty symbols list must behave like an undefined one,
            # this.market (undefined) would throw an unreadable error
            return None
        market = self.market(firstMarket)
        return market

    def parse_ws_ohlcvs(self, ohlcvs: list[object], market: Market = None, timeframe: str = '1m', since: Int = None, limit: Int = None) -> list[list]:
        results = []
        for i in range(0, len(ohlcvs)):
            results.append(self.parse_ws_ohlcv(ohlcvs[i], market))
        return results

    def fetch_transactions(self, code: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Transaction]:
        """
        @deprecated
        *DEPRECATED* use fetchDepositsWithdrawals instead
        :param str code: unified currency code for the currency of the deposit/withdrawals, default is None
        :param int [since]: timestamp in ms of the earliest deposit/withdrawal, default is None
        :param int [limit]: max number of deposit/withdrawals to return, default is None
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: a list of `transaction structures <https://docs.ccxt.com/?id=transaction-structure>`
        """
        if self.has['fetchDepositsWithdrawals'] is not None and self.has['fetchDepositsWithdrawals'] is not False:
            return self.fetch_deposits_withdrawals(code, since, limit, params)
        else:
            raise NotSupported(self.id + ' fetchTransactions () is not supported yet')

    def filter_by_array_positions(self, objects: dict | list[object] | None, key: str, values: object = None) -> list[Position]:
        """
        @ignore
        Typed wrapper for filterByArray that returns a list of positions
        """
        return self.to_array(self.filter_by_array(objects, key, values, False))

    def filter_by_array_tickers(self, objects: dict | list[object] | None, key: str, values: object = None) -> dict[str, Ticker]:
        """
        @ignore
        Typed wrapper for filterByArray that returns a dictionary of tickers
        """
        return self.index_by(self.filter_by_array(objects, key, values, False), key)

    def filter_by_array_adl_ranks(self, objects: dict | list[object] | None, key: str, values: Strings = None) -> list[ADL]:
        """
        @ignore
        Typed wrapper for filterByArray that returns a list of ADL Ranks
        """
        return self.to_array(self.filter_by_array(objects, key, values, False))

    def create_ohlcv_object(self, symbol: str, timeframe: str, data: list[list]) -> dict[str, dict[str, list[list]]]:
        res = {}
        inner = {}
        inner[timeframe] = data
        res[symbol] = inner
        return res

    def handle_max_entries_per_request_and_params(self, method: str, maxEntriesPerRequest: Int = None, params: dict = {}) -> list:
        # the option wins, then the argument, then 1000; the default goes through the integer reader so every port gets an integer
        maxEntriesPerRequestDefault = 1000 if (maxEntriesPerRequest is None) else maxEntriesPerRequest
        maxEntriesPerRequestResolved, paramsMaxEntriesPerRequest = self.handle_option_integer_and_params(params, method, 'maxEntriesPerRequest', maxEntriesPerRequestDefault)
        return [maxEntriesPerRequestResolved, paramsMaxEntriesPerRequest]

    def fetch_paginated_call_dynamic(self, method: str, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}, maxEntriesPerRequest: Int = None, removeRepeated: bool = True) -> list:
        maxCallsPaginationCalls, paramsPaginationCalls = self.handle_option_integer_and_params(params, method, 'paginationCalls', 10)
        maxRetriesOption, paramsMaxRetries = self.handle_option_integer_and_params(paramsPaginationCalls, method, 'maxRetries', 3)
        removeRepeatedOption, paramsRemoveRepeated = self.handle_option_bool_and_params(paramsMaxRetries, method, 'removeRepeated', removeRepeated)
        paginationDirection, paramsPaginationDirection = self.handle_option_string_and_params(paramsRemoveRepeated, method, 'paginationDirection', 'backward')
        paginationTimestamp = None
        result = []
        errors = 0
        until = self.safe_integer_n(paramsPaginationDirection, ['until', 'untill', 'till'])  # do not omit it from params here
        maxEntriesPerRequestOption, paramsMaxEntriesPerRequest = self.handle_max_entries_per_request_and_params(method, maxEntriesPerRequest, paramsPaginationDirection)
        if (paginationDirection == 'forward'):
            if since is None:
                raise ArgumentsRequired(self.id + ' pagination requires a since argument when paginationDirection set to forward')
            paginationTimestamp = since
        shouldBreak = False
        for i in range(0, maxCallsPaginationCalls):
            try:
                if paginationDirection == 'backward':
                    # do it backwards, starting from the last
                    # UNTIL filtering is required in order to work
                    if paginationTimestamp is not None:
                        paramsMaxEntriesPerRequest['until'] = paginationTimestamp - 1
                    response = getattr(self, method)(symbol, None, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest)
                    responseLength = len(response)
                    if self.verbose:
                        backwardMessage = 'Dynamic pagination call ' + str((i + 1)) + ' method ' + method + ' response length ' + str(responseLength)
                        if paginationTimestamp is not None:
                            backwardMessage += ' timestamp ' + self.number_to_string(paginationTimestamp)
                        self.log(backwardMessage)
                    if responseLength == 0:
                        shouldBreak = True
                        break
                    errors = 0
                    result = (result + response)
                    firstElement = self.safe_dict(response, 0)
                    paginationTimestamp = self.safe_integer_2(firstElement, 'timestamp', 0)
                    if paginationTimestamp is None:
                        shouldBreak = True
                        break
                    if (since is not None) and (paginationTimestamp <= since):
                        shouldBreak = True
                        break
                else:
                    # do it forwards, starting from the since
                    forwardResponse = getattr(self, method)(symbol, paginationTimestamp, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest)
                    responseLength = len(forwardResponse)
                    if self.verbose:
                        forwardMessage = 'Dynamic pagination call ' + str((i + 1)) + ' method ' + method + ' response length ' + str(responseLength)
                        if paginationTimestamp is not None:
                            forwardMessage += ' timestamp ' + self.number_to_string(paginationTimestamp)
                        self.log(forwardMessage)
                    if responseLength == 0:
                        shouldBreak = True
                        break
                    errors = 0
                    result = (result + forwardResponse)
                    last = self.safe_dict(forwardResponse, responseLength - 1)
                    lastTimestamp = self.safe_integer(last, 'timestamp', 0)
                    if lastTimestamp is None:
                        shouldBreak = True
                        break
                    nextPaginationTimestamp = lastTimestamp + 1
                    paginationTimestamp = nextPaginationTimestamp
                    if (until is not None) and (nextPaginationTimestamp >= until):
                        shouldBreak = True
                        break
            except Exception as e:
                errors += 1
                if errors > maxRetriesOption:
                    raise e
            if shouldBreak:
                break  # go turns a break inside try into a panic that only ends the iteration
        uniqueResults = result
        if removeRepeatedOption:
            uniqueResults = self.remove_repeated_elements_from_array(result)
        key = 0 if (method == 'fetchOHLCV') else 'timestamp'
        sortedRes = self.sort_by(uniqueResults, key)
        return self.filter_by_since_limit(sortedRes, since, limit, key)

    def safe_deterministic_call(self, method: str, symbol: Str = None, since: Int = None, limit: Int = None, timeframe: Str = None, params: dict = {}) -> object:
        maxRetries = 3
        maxRetriesOption, paramsMaxRetries = self.handle_option_integer_and_params(params, method, 'maxRetries', maxRetries)
        errors = 0
        while errors <= maxRetriesOption:
            try:
                if (timeframe is not None and timeframe != '') and method != 'fetchFundingRateHistory':
                    return getattr(self, method)(symbol, timeframe, since, limit, paramsMaxRetries)
                else:
                    return getattr(self, method)(symbol, since, limit, paramsMaxRetries)
            except Exception as e:
                if isinstance(e, RateLimitExceeded):
                    raise e  # if we are rate limited, we should not retry and fail fast
                errors += 1
                if errors > maxRetriesOption:
                    raise e
        return []

    def fetch_paginated_call_deterministic(self, method: str, symbol: Str = None, since: Int = None, limit: Int = None, timeframe: Str = None, params: dict = {}, maxEntriesPerRequest: Int = None) -> list:
        maxCalls = 10
        maxCallsPaginationCalls, paramsPaginationCalls = self.handle_option_integer_and_params(params, method, 'paginationCalls', maxCalls)
        maxCallsLimit = self.parse_to_int(maxCallsPaginationCalls)
        maxEntriesPerRequestOption, paramsMaxEntriesPerRequest = self.handle_max_entries_per_request_and_params(method, maxEntriesPerRequest, paramsPaginationCalls)
        # paginationDirection is only relevant to fetchPaginatedCallDynamic/Cursor; deterministic
        # pagination always walks forward internally, so strip it here to avoid leaking an
        # unrecognized param into the underlying exchange request (e.g. binance -1104 errors)
        paramsOmitted = self.omit(paramsMaxEntriesPerRequest, 'paginationDirection')
        current = self.milliseconds()
        tasks = []
        time = self.parse_timeframe(timeframe) * 1000
        maxEntriesPerRequestValue = self.require_value(maxEntriesPerRequestOption, 'fetchPaginatedCallDeterministic() maxEntriesPerRequest is required')
        step = time * self.parse_to_int(maxEntriesPerRequestValue)
        until = self.safe_integer_2(paramsOmitted, 'until', 'till')  # do not omit it here
        firstSince = current - (maxCallsLimit * step) - 1
        if since is not None:
            if until is not None:
                # the recent-window floor below would jump past a fully-historical [ since, until ]
                # range and return an empty result - requiredCalls is validated against maxCalls
                # further down, so anchoring at since directly is safe here,
                # see https://github.com/ccxt/ccxt/issues/26252
                firstSince = since
            else:
                firstSince = max(firstSince, since)
        else:
            firstSince = max(firstSince, 1241440531000)  # avoid timestamps older than 2009
        if until is not None:
            if since is None:
                raise ArgumentsRequired(self.id + ' fetchPaginatedCallDeterministic() requires a since argument when until is set')
            requiredCalls = self.parse_to_int(int(math.ceil((until - since) / step)))
            if requiredCalls > maxCallsLimit:
                raise BadRequest(self.id + ' the number of required calls is greater than the max number of calls allowed, either increase the paginationCalls or decrease the since-until gap. Current paginationCalls limit is ' + str(maxCallsLimit) + ' required calls is ' + str(requiredCalls))
        # Measure each page from the same clock reading, overlapping adjacent pages by one millisecond.
        windowSize = current - firstSince
        for i in range(0, maxCallsLimit):
            pageOffset = (i * (step - 1)) - windowSize
            currentSince = pageOffset + current
            if (until is not None) and (currentSince >= until):
                break
            if currentSince >= current:
                break
            tasks.append(self.safe_deterministic_call(method, symbol, currentSince, maxEntriesPerRequestValue, timeframe, paramsOmitted))
        results = tasks
        result = []
        for i in range(0, len(results)):
            result = (result + (results[i] or []))
        uniqueResults = self.remove_repeated_elements_from_array(result)
        key = 0 if (method == 'fetchOHLCV') else 'timestamp'
        return self.filter_by_since_limit(uniqueResults, since, limit, key)

    # the 'symbol' slot is forwarded to `this[method]` untouched and is only compared against
    # undefined here, so fetchPositions/fetchPositionsHistory legitimately pass a symbol list
    def fetch_paginated_call_cursor(self, method: str, symbol: Str | Strings = None, since: Int = None, limit: Int = None, params: dict = {}, cursorReceived: Str = None, cursorSent: Str = None, cursorIncrement: Int = None, maxEntriesPerRequest: Int = None) -> list:
        maxCalls = 10
        maxCallsPaginationCalls, paramsPaginationCalls = self.handle_option_integer_and_params(params, method, 'paginationCalls', maxCalls)
        maxRetries = 3
        maxRetriesOption, paramsMaxRetries = self.handle_option_integer_and_params(paramsPaginationCalls, method, 'maxRetries', maxRetries)
        maxEntriesPerRequestOption, paramsMaxEntriesPerRequest = self.handle_max_entries_per_request_and_params(method, maxEntriesPerRequest, paramsMaxRetries)
        cursorValue = None
        errors = 0
        result = []
        timeframe = self.safe_string(paramsMaxEntriesPerRequest, 'timeframe')
        paramsOmitted = self.omit(paramsMaxEntriesPerRequest, 'timeframe')  # reading the timeframe from the method arguments to avoid changing the signature
        shouldBreak = False
        for i in range(0, maxCallsPaginationCalls):
            try:
                if cursorValue is not None:
                    if cursorIncrement is not None:
                        cursorValue = (self.parse_to_int(cursorValue) + cursorIncrement)
                    paramsOmitted[cursorSent] = cursorValue
                response = None
                if method == 'fetchAccounts':
                    response = self.fetch_accounts(paramsOmitted)
                elif method == 'getLeverageTiersPaginated' or method == 'fetchPositions':
                    response = getattr(self, method)(symbol, paramsOmitted)
                elif method == 'fetchOpenInterestHistory':
                    if not isinstance(symbol, str):
                        # fetchOpenInterestHistory takes a single symbol, never a list
                        raise ArgumentsRequired(self.id + ' fetchPaginatedCallCursor() requires a symbol argument')
                    if timeframe is None:
                        raise ArgumentsRequired(self.id + ' fetchPaginatedCallCursor() requires a timeframe argument')
                    response = getattr(self, method)(symbol, timeframe, since, maxEntriesPerRequestOption, paramsOmitted)
                else:
                    response = getattr(self, method)(symbol, since, maxEntriesPerRequestOption, paramsOmitted)
                errors = 0
                if response is None:
                    raise NullResponse(self.id + ' fetchPaginatedCallCursor() returned empty response')
                responseLength = len(response)
                if self.verbose:
                    cursorString = self.safe_string(paramsOmitted, cursorSent, '')
                    cursorMessage = 'Cursor pagination call ' + str((i + 1)) + ' method ' + method + ' response length ' + str(responseLength) + ' cursor ' + cursorString
                    self.log(cursorMessage)
                if responseLength == 0:
                    shouldBreak = True
                    break
                result = (result + response)
                last = self.safe_dict(response, responseLength - 1)
                # cursorValue = this.safeValue (last['info'], cursorReceived);
                cursorValue = None  # search for the cursor
                # guard instead of break: inside a try block go turns break into a panic that ends the whole iteration
                for j in range(0, responseLength):
                    if cursorValue is None:
                        index = responseLength - j - 1
                        entry = self.safe_dict(response, index)
                        info = self.safe_dict(entry, 'info')
                        if cursorReceived is not None:
                            cursorValue = self.safe_value(info, cursorReceived)
                if cursorValue is None:
                    shouldBreak = True
                    break
                lastTimestamp = self.safe_integer(last, 'timestamp')
                if since is None:
                    raise ArgumentsRequired(self.id + ' fetchPaginatedCallCursor() requires a since argument')
                if lastTimestamp is not None and lastTimestamp < since:
                    shouldBreak = True
                    break
            except Exception as e:
                errors += 1
                if errors > maxRetriesOption:
                    raise e
            if shouldBreak:
                break  # go turns a break inside try into a panic that only ends the iteration
        sorted = self.sort_cursor_paginated_result(result)
        key = 0 if (method == 'fetchOHLCV') else 'timestamp'
        return self.filter_by_since_limit(sorted, since, limit, key)

    def fetch_paginated_call_incremental(self, method: str, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}, pageKey: Str = None, maxEntriesPerRequest: Int = None) -> list:
        maxCalls = 10
        maxCallsPaginationCalls, paramsPaginationCalls = self.handle_option_integer_and_params(params, method, 'paginationCalls', maxCalls)
        maxCallsLimit = self.parse_to_int(maxCallsPaginationCalls)
        maxRetries = 3
        maxRetriesOption, paramsMaxRetries = self.handle_option_integer_and_params(paramsPaginationCalls, method, 'maxRetries', maxRetries)
        maxEntriesPerRequestOption, paramsMaxEntriesPerRequest = self.handle_max_entries_per_request_and_params(method, maxEntriesPerRequest, paramsMaxRetries)
        errors = 0
        result = []
        shouldBreak = False
        for i in range(0, maxCallsLimit):
            try:
                paramsMaxEntriesPerRequest[pageKey] = i + 1
                response = getattr(self, method)(symbol, since, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest)
                errors = 0
                responseLength = len(response)
                if self.verbose:
                    incrementalMessage = 'Incremental pagination call ' + str((i + 1)) + ' method ' + method + ' response length ' + str(responseLength)
                    self.log(incrementalMessage)
                if responseLength == 0:
                    shouldBreak = True
                    break
                result = (result + response)
            except Exception as e:
                errors += 1
                if errors > maxRetriesOption:
                    raise e
            if shouldBreak:
                break  # go turns a break inside try into a panic that only ends the iteration
        key = 0 if (method == 'fetchOHLCV') else 'timestamp'
        return self.filter_by_since_limit(self.sort_cursor_paginated_result(result), since, limit, key)

    def sort_cursor_paginated_result(self, result: list) -> list:
        first = self.safe_dict(result, 0)
        if first is not None:
            if 'timestamp' in first:
                return self.sort_by(result, 'timestamp', True)
            if 'id' in first:
                return self.sort_by(result, 'id', True)
        return result

    def remove_repeated_elements_from_array(self, input: list, fallbackToTimestamp: bool = True) -> list:
        uniqueDic = {}
        uniqueResult = []
        for i in range(0, len(input)):
            entry = input[i]
            uniqValue = self.safe_string(entry, 'id')
            if fallbackToTimestamp:
                uniqValue = self.safe_string_n(entry, ['id', 'timestamp', 0])
            if uniqValue is not None and not (uniqValue in uniqueDic):
                uniqueDic[uniqValue] = 1
                uniqueResult.append(entry)
        valuesLength = len(uniqueResult)
        if valuesLength > 0:
            return uniqueResult
        return input

    def remove_repeated_trades_from_array(self, input: list[dict]) -> list:
        uniqueResult = {}
        for i in range(0, len(input)):
            entry = input[i]
            # safeString treats an empty id as missing, so '' marks an absent id
            id = self.safe_string(entry, 'id', '')
            if id == '':
                price = self.safe_string(entry, 'price', '')
                amount = self.safe_string(entry, 'amount', '')
                timestamp = self.safe_string(entry, 'timestamp')
                side = self.safe_string(entry, 'side', '')
                # unique trade identifier
                if timestamp is None:
                    raise ExchangeError(self.id + ' removeRepeatedTradesFromArray() missing timestamp')
                # optional parts are empty when absent, separators keep positions distinct
                id = 't_' + str(timestamp) + '_' + side + '_'
                id = id + (price + '_' + amount)
            if not (id in uniqueResult):
                uniqueResult[id] = entry
        values = list(uniqueResult.values())
        return values

    def remove_keys_from_dict(self, dict: dict, removeKeys: list[str]) -> dict:
        keys = list(dict.keys())
        newDict = {}
        for i in range(0, len(keys)):
            key = keys[i]
            if (key not in removeKeys):
                newDict[key] = dict[key]
        return newDict

    def handle_until_option(self, key: str, request: dict, params: dict, multiplier: float = 1) -> list:
        until = self.safe_integer_2(params, 'until', 'till')
        if until is not None:
            request[key] = self.parse_to_int(until * multiplier)
        paramsOmitted = self.omit(params, ['until', 'till']) if (until is not None) else params
        return [request, paramsOmitted]

    def safe_open_interest(self, interest: dict, market: Market = None) -> OpenInterest:
        symbol = self.safe_string(interest, 'symbol')
        if symbol is None:
            symbol = self.safe_string(market, 'symbol')
        return self.extend(interest, {
            'symbol': symbol,
            'baseVolume': self.safe_number(interest, 'baseVolume'),
            'quoteVolume': self.safe_number(interest, 'quoteVolume'),
            'openInterestAmount': self.safe_number(interest, 'openInterestAmount'),
            'openInterestValue': self.safe_number(interest, 'openInterestValue'),
            'timestamp': self.safe_integer(interest, 'timestamp'),
            'datetime': self.safe_string(interest, 'datetime'),
            'info': self.safe_value(interest, 'info'),
        })

    def parse_liquidation(self, liquidation: object, market: Market = None) -> Liquidation:
        raise NotSupported(self.id + ' parseLiquidation () is not supported yet')

    def parse_liquidations(self, liquidations: list[dict], market: Market = None, since: Int = None, limit: Int = None) -> list[Liquidation]:
        """
        @ignore
        parses liquidation info from the exchange response
        :param dict[] liquidations: each item describes an instance of a liquidation event
        :param dict market: ccxt market
        :param int [since]: when defined, the response items are filtered to only include items after this timestamp
        :param int [limit]: limits the number of items in the response
        :returns dict[]: an array of `liquidation structures <https://docs.ccxt.com/?id=liquidation-structure>`
        """
        result = []
        for i in range(0, len(liquidations)):
            parsed = self.parse_liquidation(liquidations[i], market)
            result.append(parsed)
        sorted = self.sort_by(result, 'timestamp')
        symbol = self.safe_string(market, 'symbol')
        return self.filter_by_symbol_since_limit(sorted, symbol, since, limit)

    def parse_greeks(self, greeks: dict, market: Market = None) -> Greeks:
        raise NotSupported(self.id + ' parseGreeks () is not supported yet')

    def parse_all_greeks(self, greeks: dict | list[dict], symbols: Strings = None, params: dict = {}) -> AllGreeks:
        #
        # the value of greeks is either a dict or a list
        #
        if isinstance(greeks, list):
            return self.parse_all_greeks_list(greeks, symbols, params)
        return self.parse_all_greeks_dict(greeks, symbols, params)

    def parse_all_greeks_list(self, greeks: list[dict], symbols: Strings = None, params: dict = {}) -> AllGreeks:
        results = []
        greeksArray = self.to_array(greeks)
        for i in range(0, len(greeksArray)):
            results.append(self.extend(self.parse_greeks(self.safe_dict(greeksArray, i, {})), params))
        return self.index_by(self.filter_by_array(results, 'symbol', self.market_symbols(symbols), False), 'symbol')

    def parse_all_greeks_dict(self, greeks: dict, symbols: Strings = None, params: dict = {}) -> AllGreeks:
        results = []
        greeksDict = self.extend({}, greeks)
        marketIds = list(greeksDict.keys())
        for i in range(0, len(marketIds)):
            marketId = marketIds[i]
            market = self.safe_market(marketId)
            results.append(self.extend(self.parse_greeks(self.safe_dict(greeksDict, marketId, {}), market), params))
        return self.index_by(self.filter_by_array(results, 'symbol', self.market_symbols(symbols), False), 'symbol')

    def parse_option(self, chain: dict, currency: Currency = None, market: Market = None) -> Option:
        raise NotSupported(self.id + ' parseOption () is not supported yet')

    def parse_option_chain(self, response: list[dict], currencyKey: Str = None, symbolKey: Str = None) -> OptionChain:
        optionStructures = {}
        for i in range(0, len(response)):
            currencyId = None if (currencyKey is None) else self.safe_string(response[i], currencyKey)
            currency = self.safe_currency(currencyId)
            marketId = None if (symbolKey is None) else self.safe_string(response[i], symbolKey)
            market = self.safe_market(marketId, None, None, 'option')
            optionSymbol = self.safe_string(market, 'symbol', '')
            optionStructures[optionSymbol] = self.parse_option(self.safe_dict(response, i, {}), currency, market)
        return optionStructures

    def parse_margin_modes(self, response: list[object], symbols: Strings = None, symbolKey: Str = None, marketType: MarketType | None = None) -> MarginModes:
        marginModeStructures = {}
        marketTypeResolved = 'swap' if (marketType is None) else marketType  # default to swap
        for i in range(0, len(response)):
            info = response[i]
            marketId = None if (symbolKey is None) else self.safe_string(info, symbolKey)
            market = self.safe_market(marketId, None, None, marketTypeResolved)
            if (symbols is None) or (market['symbol'] in symbols):
                marginModeSymbol = self.safe_string(market, 'symbol', '')
                marginModeStructures[marginModeSymbol] = self.parse_margin_mode(self.safe_dict(response, i, {}), market)
        return marginModeStructures

    def parse_margin_mode(self, marginMode: dict, market: Market = None) -> MarginMode:
        raise NotSupported(self.id + ' parseMarginMode () is not supported yet')

    def parse_leverages(self, response: list[object], symbols: Strings = None, symbolKey: Str = None, marketType: MarketType | None = None) -> Leverages:
        leverageStructures = {}
        marketTypeResolved = 'swap' if (marketType is None) else marketType  # default to swap
        for i in range(0, len(response)):
            info = response[i]
            marketId = None if (symbolKey is None) else self.safe_string(info, symbolKey)
            market = self.safe_market(marketId, None, None, marketTypeResolved)
            if (symbols is None) or (market['symbol'] in symbols):
                leverageSymbol = self.safe_string(market, 'symbol', '')
                leverageStructures[leverageSymbol] = self.parse_leverage(self.extend({}, info), market)
        return leverageStructures

    def parse_leverage(self, leverage: dict, market: Market = None) -> Leverage:
        raise NotSupported(self.id + ' parseLeverage () is not supported yet')

    def parse_conversions(self, conversions: list, code: Str = None, fromCurrencyKey: Str = None, toCurrencyKey: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Conversion]:
        conversionsArray = self.to_array(conversions)
        result = []
        fromCurrency = None
        toCurrency = None
        for i in range(0, len(conversionsArray)):
            entry = conversionsArray[i]
            fromId = None if (fromCurrencyKey is None) else self.safe_string(entry, fromCurrencyKey)
            toId = None if (toCurrencyKey is None) else self.safe_string(entry, toCurrencyKey)
            if fromId is not None:
                fromCurrency = self.safe_currency(fromId)
            if toId is not None:
                toCurrency = self.safe_currency(toId)
            conversion = self.extend(self.parse_conversion(entry, fromCurrency, toCurrency), params)
            result.append(conversion)
        sorted = self.sort_by(result, 'timestamp')
        if code is None:
            return self.filter_by_since_limit(sorted, since, limit)
        currency = self.safe_currency(code)
        if currency is None:
            raise ExchangeError(self.id + ' parseConversions() could not resolve currency')
        currencyCode = self.safe_string(currency, 'code')
        fromConversion = self.filter_by(sorted, 'fromCurrency', currencyCode)
        toConversion = self.filter_by(sorted, 'toCurrency', currencyCode)
        both = (fromConversion + toConversion)
        return self.filter_by_since_limit(both, since, limit)

    def parse_conversion(self, conversion: dict, fromCurrency: Currency = None, toCurrency: Currency = None) -> Conversion:
        raise NotSupported(self.id + ' parseConversion () is not supported yet')

    def convert_expire_date(self, date: Str) -> Str:
        if date is None:
            return None
        # parse YYMMDD to datetime string
        year = date[0:2]
        month = date[2:4]
        day = date[4:6]
        # the milliseconds are spelled out because every caller writes the result into
        # expiryDatetime, which types.ts documents in the ISO 8601 form with them
        reconstructedDate = '20' + year + '-' + month + '-' + day + 'T00:00:00.000Z'
        return reconstructedDate

    def convert_expire_date_to_market_id_date(self, date: Str) -> Str:
        if date is None:
            return None
        # parse 240119 to 19JAN24
        year = date[0:2]
        monthRaw = date[2:4]
        month = None
        day = date[4:6]
        if monthRaw == '01':
            month = 'JAN'
        elif monthRaw == '02':
            month = 'FEB'
        elif monthRaw == '03':
            month = 'MAR'
        elif monthRaw == '04':
            month = 'APR'
        elif monthRaw == '05':
            month = 'MAY'
        elif monthRaw == '06':
            month = 'JUN'
        elif monthRaw == '07':
            month = 'JUL'
        elif monthRaw == '08':
            month = 'AUG'
        elif monthRaw == '09':
            month = 'SEP'
        elif monthRaw == '10':
            month = 'OCT'
        elif monthRaw == '11':
            month = 'NOV'
        elif monthRaw == '12':
            month = 'DEC'
        if month is None:
            raise BadSymbol(self.id + ' invalid expiry date ' + date)
        reconstructedDate = day + month + year
        return reconstructedDate

    def convert_market_id_expire_date(self, date: Str) -> Str:
        if date is None:
            return None
        # parse 03JAN24 to 240103.
        monthMappping = {
            'JAN': '01',
            'FEB': '02',
            'MAR': '03',
            'APR': '04',
            'MAY': '05',
            'JUN': '06',
            'JUL': '07',
            'AUG': '08',
            'SEP': '09',
            'OCT': '10',
            'NOV': '11',
            'DEC': '12',
        }
        # if exchange omits first zero and provides i.e. '3JAN24' instead of '03JAN24'
        datePadded = date
        if len(date) == 6:
            datePadded = '0' + date
        year = datePadded[0:2]
        monthName = datePadded[2:5]
        month = self.safe_string(monthMappping, monthName)
        day = datePadded[5:7]
        if month is None:
            raise BadSymbol(self.id + ' invalid expiry date ' + date)
        reconstructedDate = day + month + year
        return reconstructedDate

    def load_markets_and_sign_in(self) -> None:
        [self.load_markets(), self.sign_in()]

    def parse_margin_modification(self, data: dict, market: Market = None) -> MarginModification:
        if data is None:
            raise NotSupported(self.id + ' parseMarginModification() is not supported yet')
        raise NotSupported(self.id + ' parseMarginModification() is not supported yet')

    def parse_margin_modifications(self, response: list[dict], symbols: Strings = None, symbolKey: Str = None, marketType: MarketType | None = None) -> list[MarginModification]:
        marginModifications = []
        if response is None:
            return marginModifications
        for i in range(0, len(response)):
            marketId = None if (symbolKey is None) else self.safe_string(response[i], symbolKey)
            market = self.safe_market(marketId, None, None, marketType)
            if (symbols is None) or (market['symbol'] in symbols):
                marginModifications.append(self.parse_margin_modification(self.safe_dict(response, i, {}), market))
        return marginModifications

    def fetch_transfer(self, id: str, code: Str = None, params: dict = {}) -> TransferEntry:
        """
        fetches a transfer
        :param str id: transfer id
        :param [str] code: unified currency code
        :param dict params: extra parameters specific to the exchange api endpoint
        :returns dict: a `transfer structure <https://docs.ccxt.com/?id=transfer-structure>`
        """
        raise NotSupported(self.id + ' fetchTransfer () is not supported yet')

    def fetch_transfers(self, code: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[TransferEntry]:
        """
        fetches a transfer
        :param str id: transfer id
        :param int [since]: timestamp in ms of the earliest transfer to fetch
        :param int [limit]: the maximum amount of transfers to fetch
        :param dict params: extra parameters specific to the exchange api endpoint
        :returns dict: a `transfer structure <https://docs.ccxt.com/?id=transfer-structure>`
        """
        raise NotSupported(self.id + ' fetchTransfers () is not supported yet')

    def un_watch_ohlcv(self, symbol: str, timeframe: str = '1m', params: dict = {}) -> object:
        """
        watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
        :param str symbol: unified symbol of the market to fetch OHLCV data for
        :param str timeframe: the length of time each candle represents
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns int[][]: A list of candles ordered as timestamp, open, high, low, close, volume
        """
        raise NotSupported(self.id + ' unWatchOHLCV () is not supported yet')

    def withdraw_ws(self, code: str, amount: float, address: str, params: dict = {}) -> Transaction:
        """
        make a withdrawal
        :param str code: unified currency code
        :param float amount: the amount to withdraw
        :param str address: the address to withdraw to
        :param dict [params]: extra parameters specific to the bitvavo api endpoint
        :param str [params.tag]: memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
        :returns dict: a `transaction structure <https://docs.ccxt.com/?id=transaction-structure>`
        """
        raise NotSupported(self.id + ' withdrawWs () is not supported yet')

    def un_watch_my_trades(self, symbol: Str = None, params: dict = {}) -> object:
        """
        unWatches information on multiple trades made by the user
        :param str symbol: unified market symbol of the market orders were made in
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict[]: a list of `order structures <https://docs.ccxt.com/?id=order-structure>`
        """
        raise NotSupported(self.id + ' unWatchMyTrades () is not supported yet')

    def fetch_orders_by_status_ws(self, status: str, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        """
        watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
        :param str symbol: unified symbol of the market to fetch the order book for
        :param int [limit]: the maximum amount of order book entries to return
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict[]: a list of `order structures <https://docs.ccxt.com/?id=order-structure>`
        """
        raise NotSupported(self.id + ' fetchOrdersByStatusWs () is not supported yet')

    def un_watch_bids_asks(self, symbols: Strings = None, params: dict = {}) -> object:
        """
        unWatches best bid & ask for symbols
        :param str[] symbols: unified symbol of the market to fetch the ticker for
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: a `ticker structure <https://docs.ccxt.com/?id=ticker-structure>`
        """
        raise NotSupported(self.id + ' unWatchBidsAsks () is not supported yet')

    def clean_unsubscription(self, client: object, subHash: Str, unsubHash: Str, subHashIsPrefix: bool = False) -> None:
        if (unsubHash is not None) and (unsubHash in client.subscriptions):
            del client.subscriptions[unsubHash]
        if subHash is not None:
            if not subHashIsPrefix:
                if subHash in client.subscriptions:
                    del client.subscriptions[subHash]
                if subHash in client.futures:
                    error = UnsubscribeError(self.id + ' ' + subHash)
                    client.reject(error, subHash)
            else:
                clientSubscriptions = list(client.subscriptions.keys())
                for i in range(0, len(clientSubscriptions)):
                    sub = clientSubscriptions[i]
                    if sub.startswith(subHash):
                        del client.subscriptions[sub]
                clientFutures = list(client.futures.keys())
                for i in range(0, len(clientFutures)):
                    future = clientFutures[i]
                    if future.startswith(subHash):
                        error = UnsubscribeError(self.id + ' ' + future)
                        client.reject(error, future)
        client.resolve(True, unsubHash)

    def clean_cache(self, subscription: dict | None) -> None:
        topic = self.safe_string(subscription, 'topic')
        symbols = self.safe_list(subscription, 'symbols', [])
        symbolsLength = len(symbols)
        if topic == 'ohlcv':
            symbolsAndTimeframes = self.safe_list(subscription, 'symbolsAndTimeframes', [])
            for i in range(0, len(symbolsAndTimeframes)):
                symbolAndTimeFrame = symbolsAndTimeframes[i]
                symbol = self.safe_string(symbolAndTimeFrame, 0)
                timeframe = self.safe_string(symbolAndTimeFrame, 1)
                if symbol is None:
                    raise ArgumentsRequired(self.id + ' cleanCache() requires a symbol argument')
                if timeframe is None:
                    raise ArgumentsRequired(self.id + ' cleanCache() requires a timeframe argument')
                if symbol in self.ohlcvs:
                    if timeframe in self.ohlcvs[symbol]:
                        del self.ohlcvs[symbol][timeframe]
        elif symbolsLength > 0:
            for i in range(0, len(symbols)):
                symbol = self.safe_string(symbols, i, '')
                if topic == 'trades':
                    if symbol in self.trades:
                        del self.trades[symbol]
                elif topic == 'orderbook':
                    if symbol in self.orderbooks:
                        del self.orderbooks[symbol]
                elif topic == 'ticker':
                    if symbol in self.tickers:
                        del self.tickers[symbol]
                elif topic == 'bidsasks':
                    if symbol in self.bidsasks:
                        del self.bidsasks[symbol]
        elif topic == 'myTrades':
            self.myTrades = None
        elif topic == 'orders':
            self.orders = None
        elif topic == 'positions' and (self.positions is not None):
            self.positions = None
            clients = list(self.clients.values())
            for i in range(0, len(clients)):
                client = clients[i]
                if 'fetchPositionsSnapshot' in client.futures:
                    del client.futures['fetchPositionsSnapshot']
        elif (topic == 'ticker' or topic == 'markPrice') and (self.tickers is not None):
            tickerSymbols = list(self.tickers.keys())
            for i in range(0, len(tickerSymbols)):
                tickerSymbol = tickerSymbols[i]
                if tickerSymbol in self.tickers:
                    del self.tickers[tickerSymbol]
        elif topic == 'bidsasks' and (self.bidsasks is not None):
            bidsasks = self.bidsasks
            bidsaskSymbols = list(bidsasks.keys())
            for i in range(0, len(bidsaskSymbols)):
                bidsaskSymbol = bidsaskSymbols[i]
                if bidsaskSymbol in self.bidsasks:
                    del self.bidsasks[bidsaskSymbol]

    def timeframe_from_milliseconds(self, ms: float) -> str:
        msInt = self.parse_to_int(ms)
        if msInt <= 0:
            return ''
        second = 1000
        minute = 60 * second
        hour = 60 * minute
        day = 24 * hour
        week = 7 * day
        if msInt % week == 0:
            return str(self.parse_to_int(msInt / week)) + 'w'
        if msInt % day == 0:
            return str(self.parse_to_int(msInt / day)) + 'd'
        if msInt % hour == 0:
            return str(self.parse_to_int(msInt / hour)) + 'h'
        if msInt % minute == 0:
            return str(self.parse_to_int(msInt / minute)) + 'm'
        if msInt % 1000 == 0:
            return str(self.parse_to_int(msInt / 1000)) + 's'
        return ''

    def is_uta_enabled(self, params: dict = {}) -> bool:
        return False  # stub


class Exchange(BaseExchange):

    def close_position(self, symbol: str, side: Str = None, params: dict = {}) -> Order:
        raise NotSupported(self.id + ' closePosition() is not supported yet')

    def close_all_positions(self, params: dict = {}) -> list[Position]:
        raise NotSupported(self.id + ' closeAllPositions() is not supported yet')

    def edit_orders(self, orders: list[OrderRequest], params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' editOrders() is not supported yet')

    def fetch_canceled_and_closed_orders(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' fetchCanceledAndClosedOrders() is not supported yet')

    def fetch_position_history(self, symbol: str, since: Int = None, limit: Int = None, params: dict = {}) -> list[Position]:
        """
        fetches the history of margin added or reduced from contract isolated positions
        :param str [symbol]: unified market symbol
        :param int [since]: timestamp in ms of the position
        :param int [limit]: the maximum amount of candles to fetch, default=1000
        :param dict params: extra parameters specific to the exchange api endpoint
        :returns dict[]: a list of `position structures <https://docs.ccxt.com/?id=position-structure>`
        """
        if self.has['fetchPositionsHistory'] is not None and self.has['fetchPositionsHistory'] is not False:
            return self.fetch_positions_history([symbol], since, limit, params)
        else:
            raise NotSupported(self.id + ' fetchPositionHistory () is not supported yet')

    def fetch_positions_history(self, symbols: Strings = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Position]:
        """
        fetches the history of margin added or reduced from contract isolated positions
        :param str [symbol]: unified market symbol
        :param int [since]: timestamp in ms of the position
        :param int [limit]: the maximum amount of candles to fetch, default=1000
        :param dict params: extra parameters specific to the exchange api endpoint
        :returns dict[]: a list of `position structures <https://docs.ccxt.com/?id=position-structure>`
        """
        raise NotSupported(self.id + ' fetchPositionsHistory () is not supported yet')

    def fetch_positions_risk(self, symbols: Strings = None, params: dict = {}) -> list[Position]:
        raise NotSupported(self.id + ' fetchPositionsRisk() is not supported yet')

    def fetch_positions_for_symbol(self, symbol: str, params: dict = {}) -> list[Position]:
        """
        fetches all open positions for specific symbol, unlike fetchPositions (which is designed to work with multiple symbols) so this method might be preffered for one-market position, because of less rate-limit consumption and speed
        :param str symbol: unified market symbol
        :param dict params: extra parameters specific to the endpoint
        :returns dict[]: a list of `position structure <https://docs.ccxt.com/?id=position-structure>` with maximum 3 items - possible one position for "one-way" mode, and possible two positions (long & short) for "two-way" (a.k.a. hedge) mode
        """
        raise NotSupported(self.id + ' fetchPositionsForSymbol() is not supported yet')

    def fetch_positions_for_symbol_ws(self, symbol: str, params: dict = {}) -> list[Position]:
        """
        fetches all open positions for specific symbol, unlike fetchPositions (which is designed to work with multiple symbols) so this method might be preffered for one-market position, because of less rate-limit consumption and speed
        :param str symbol: unified market symbol
        :param dict params: extra parameters specific to the endpoint
        :returns dict[]: a list of `position structure <https://docs.ccxt.com/?id=position-structure>` with maximum 3 items - possible one position for "one-way" mode, and possible two positions (long & short) for "two-way" (a.k.a. hedge) mode
        """
        raise NotSupported(self.id + ' fetchPositionsForSymbol() is not supported yet')

    def watch_position(self, symbol: Str = None, params: dict = {}) -> Position:
        raise NotSupported(self.id + ' watchPosition() is not supported yet')

    def watch_my_trades_for_symbols(self, symbols: list[str], since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        raise NotSupported(self.id + ' watchMyTradesForSymbols() is not supported yet')

    def watch_trades_for_symbols(self, symbols: list[str], since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        raise NotSupported(self.id + ' watchTradesForSymbols() is not supported yet')

    def fetch_bids_asks(self, symbols: Strings = None, params: dict = {}) -> Tickers:
        raise NotSupported(self.id + ' fetchBidsAsks() is not supported yet')

    def fetch_mark_price(self, symbol: str, params: dict = {}) -> Ticker:
        if self.has['fetchMarkPrices'] is not None and self.has['fetchMarkPrices'] is not False:
            self.load_markets()
            market = self.market(symbol)
            symbolResolved = market['symbol']
            tickers = self.fetch_mark_prices([symbolResolved], params)
            ticker = self.safe_dict(tickers, symbolResolved)
            if ticker is None:
                raise NullResponse(self.id + ' fetchMarkPrices() could not find a ticker for ' + symbolResolved)
            else:
                return ticker
        else:
            raise NotSupported(self.id + ' fetchMarkPrices() is not supported yet')

    def fetch_mark_prices(self, symbols: Strings = None, params: dict = {}) -> Tickers:
        raise NotSupported(self.id + ' fetchMarkPrices() is not supported yet')

    def watch_bids_asks(self, symbols: Strings = None, params: dict = {}) -> Tickers:
        raise NotSupported(self.id + ' watchBidsAsks() is not supported yet')

    def watch_mark_price(self, symbol: str, params: dict = {}) -> Ticker:
        """
        watches a mark price for a specific market
        :param str symbol: unified symbol of the market to fetch the ticker for
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: a `ticker structure <https://docs.ccxt.com/?id=ticker-structure>`
        """
        raise NotSupported(self.id + ' watchMarkPrice () is not supported yet')

    def watch_mark_prices(self, symbols: Strings = None, params: dict = {}) -> Tickers:
        """
        watches the mark price for all markets
        :param str[] symbols: unified symbol of the market to fetch the ticker for
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: a `ticker structure <https://docs.ccxt.com/?id=ticker-structure>`
        """
        raise NotSupported(self.id + ' watchMarkPrices () is not supported yet')

    def fetch_l3_order_book(self, symbol: str, limit: Int = None, params: dict = {}) -> OrderBookL3:
        raise BadRequest(self.id + ' fetchL3OrderBook() is not supported yet')

    def watch_order_book_for_symbols(self, symbols: list[str], limit: Int = None, params: dict = {}) -> OrderBook:
        raise NotSupported(self.id + ' watchOrderBookForSymbols() is not supported yet')

    def watch_orders_for_symbols(self, symbols: list[str], since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' watchOrdersForSymbols() is not supported yet')

    def cancel_all_orders_ws(self, symbol: Str = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' cancelAllOrdersWs() is not supported yet')

    def cancel_order_ws(self, id: str, symbol: Str = None, params: dict = {}) -> Order:
        raise NotSupported(self.id + ' cancelOrderWs() is not supported yet')

    def cancel_orders_ws(self, ids: list[str], symbol: Str = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' cancelOrdersWs() is not supported yet')

    def create_limit_buy_order_ws(self, symbol: str, amount: float, price: float, params: dict = {}) -> Order:
        return self.create_order_ws(symbol, 'limit', 'buy', amount, price, params)

    def create_limit_order_ws(self, symbol: str, side: OrderSide, amount: float, price: float, params: dict = {}) -> Order:
        return self.create_order_ws(symbol, 'limit', side, amount, price, params)

    def create_limit_sell_order_ws(self, symbol: str, amount: float, price: float, params: dict = {}) -> Order:
        return self.create_order_ws(symbol, 'limit', 'sell', amount, price, params)

    def create_market_buy_order_ws(self, symbol: str, amount: float, params: dict = {}) -> Order:
        return self.create_order_ws(symbol, 'market', 'buy', amount, None, params)

    def create_market_order_with_cost_ws(self, symbol: str, side: OrderSide, cost: float, params: dict = {}) -> Order:
        """
        create a market order by providing the symbol, side and cost
        :param str symbol: unified symbol of the market to create an order in
        :param str side: 'buy' or 'sell'
        :param float cost: how much you want to trade in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if (self.has['createMarketOrderWithCostWs'] is not None and self.has['createMarketOrderWithCostWs'] is not False) or ((self.has['createMarketBuyOrderWithCostWs'] is not None and self.has['createMarketBuyOrderWithCostWs'] is not False) and (self.has['createMarketSellOrderWithCostWs'] is not None and self.has['createMarketSellOrderWithCostWs'] is not False)):
            return self.create_order_ws(symbol, 'market', side, cost, 1, params)
        raise NotSupported(self.id + ' createMarketOrderWithCostWs() is not supported yet')

    def create_market_order_ws(self, symbol: str, side: OrderSide, amount: float, price: Num = None, params: dict = {}) -> Order:
        return self.create_order_ws(symbol, 'market', side, amount, price, params)

    def create_market_sell_order_ws(self, symbol: str, amount: float, params: dict = {}) -> Order:
        return self.create_order_ws(symbol, 'market', 'sell', amount, None, params)

    def create_order_with_take_profit_and_stop_loss_ws(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, takeProfit: Num = None, stopLoss: Num = None, params: dict = {}) -> Order:
        """
        create an order with a stop loss or take profit attached (type 3)
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency or the number of contracts
        :param float [price]: the price to fulfill the order, in units of the quote currency, ignored in market orders
        :param float [takeProfit]: the take profit price, in units of the quote currency
        :param float [stopLoss]: the stop loss price, in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :param str [params.takeProfitType]: *not available on all exchanges* 'limit' or 'market'
        :param str [params.stopLossType]: *not available on all exchanges* 'limit' or 'market'
        :param str [params.takeProfitPriceType]: *not available on all exchanges* 'last', 'mark' or 'index'
        :param str [params.stopLossPriceType]: *not available on all exchanges* 'last', 'mark' or 'index'
        :param float [params.takeProfitLimitPrice]: *not available on all exchanges* limit price for a limit take profit order
        :param float [params.stopLossLimitPrice]: *not available on all exchanges* stop loss for a limit stop loss order
        :param float [params.takeProfitAmount]: *not available on all exchanges* the amount for a take profit
        :param float [params.stopLossAmount]: *not available on all exchanges* the amount for a stop loss
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        paramsValue = self.set_take_profit_and_stop_loss_params(symbol, type, side, amount, price, takeProfit, stopLoss, params)
        if self.has['createOrderWithTakeProfitAndStopLossWs'] is not None and self.has['createOrderWithTakeProfitAndStopLossWs'] is not False:
            return self.create_order_ws(symbol, type, side, amount, price, paramsValue)
        raise NotSupported(self.id + ' createOrderWithTakeProfitAndStopLossWs() is not supported yet')

    def create_order_ws(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, params: dict = {}) -> Order:
        raise NotSupported(self.id + ' createOrderWs() is not supported yet')

    def create_orders_ws(self, orders: list[OrderRequest], params: dict = {}) -> list[Order]:
        """
        create a list of trade orders
        :param Array orders: list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        raise NotSupported(self.id + ' createOrdersWs () is not supported yet')

    def create_post_only_order_ws(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, params: dict = {}) -> Order:
        if self.has['createPostOnlyOrderWs'] is None or self.has['createPostOnlyOrderWs'] is False:
            raise NotSupported(self.id + ' createPostOnlyOrderWs() is not supported yet')
        query = self.extend(params, {
            'postOnly': True,
        })
        return self.create_order_ws(symbol, type, side, amount, price, query)

    def create_reduce_only_order_ws(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, params: dict = {}) -> Order:
        if self.has['createReduceOnlyOrderWs'] is None or self.has['createReduceOnlyOrderWs'] is False:
            raise NotSupported(self.id + ' createReduceOnlyOrderWs() is not supported yet')
        query = self.extend(params, {
            'reduceOnly': True,
        })
        return self.create_order_ws(symbol, type, side, amount, price, query)

    def create_stop_limit_order_ws(self, symbol: str, side: OrderSide, amount: float, price: float, triggerPrice: float, params: dict = {}) -> Order:
        if self.has['createStopLimitOrderWs'] is None or self.has['createStopLimitOrderWs'] is False:
            raise NotSupported(self.id + ' createStopLimitOrderWs() is not supported yet')
        query = self.extend(params, {
            'stopPrice': triggerPrice,
        })
        return self.create_order_ws(symbol, 'limit', side, amount, price, query)

    def create_stop_loss_order_ws(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, stopLossPrice: Num = None, params: dict = {}) -> Order:
        """
        create a trigger stop loss order (type 2)
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency or the number of contracts
        :param float [price]: the price to fulfill the order, in units of the quote currency, ignored in market orders
        :param float stopLossPrice: the price to trigger the stop loss order, in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if stopLossPrice is None:
            raise ArgumentsRequired(self.id + ' createStopLossOrderWs() requires a stopLossPrice argument')
        paramsExtended = self.extend(params, {
            'stopLossPrice': stopLossPrice,
        })
        if self.has['createStopLossOrderWs'] is not None and self.has['createStopLossOrderWs'] is not False:
            return self.create_order_ws(symbol, type, side, amount, price, paramsExtended)
        raise NotSupported(self.id + ' createStopLossOrderWs() is not supported yet')

    def create_stop_market_order_ws(self, symbol: str, side: OrderSide, amount: float, triggerPrice: float, params: dict = {}) -> Order:
        if self.has['createStopMarketOrderWs'] is None or self.has['createStopMarketOrderWs'] is False:
            raise NotSupported(self.id + ' createStopMarketOrderWs() is not supported yet')
        query = self.extend(params, {
            'stopPrice': triggerPrice,
        })
        return self.create_order_ws(symbol, 'market', side, amount, None, query)

    def create_stop_order_ws(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, triggerPrice: Num = None, params: dict = {}) -> Order:
        if self.has['createStopOrderWs'] is None or self.has['createStopOrderWs'] is False:
            raise NotSupported(self.id + ' createStopOrderWs() is not supported yet')
        if triggerPrice is None:
            raise ArgumentsRequired(self.id + ' createStopOrderWs() requires a stopPrice argument')
        query = self.extend(params, {
            'stopPrice': triggerPrice,
        })
        return self.create_order_ws(symbol, type, side, amount, price, query)

    def create_take_profit_order_ws(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, takeProfitPrice: Num = None, params: dict = {}) -> Order:
        """
        create a trigger take profit order (type 2)
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency or the number of contracts
        :param float [price]: the price to fulfill the order, in units of the quote currency, ignored in market orders
        :param float takeProfitPrice: the price to trigger the take profit order, in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if takeProfitPrice is None:
            raise ArgumentsRequired(self.id + ' createTakeProfitOrderWs() requires a takeProfitPrice argument')
        paramsExtended = self.extend(params, {
            'takeProfitPrice': takeProfitPrice,
        })
        if self.has['createTakeProfitOrderWs'] is not None and self.has['createTakeProfitOrderWs'] is not False:
            return self.create_order_ws(symbol, type, side, amount, price, paramsExtended)
        raise NotSupported(self.id + ' createTakeProfitOrderWs() is not supported yet')

    def create_trailing_amount_order_ws(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, trailingAmount: Num = None, trailingTriggerPrice: Num = None, params: dict = {}) -> Order:
        """
        create a trailing order by providing the symbol, type, side, amount, price and trailingAmount
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency, or number of contracts
        :param float [price]: the price for the order to be filled at, in units of the quote currency, ignored in market orders
        :param float trailingAmount: the quote amount to trail away from the current market price
        :param float [trailingTriggerPrice]: the price to activate a trailing order, default uses the price argument
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if trailingAmount is None:
            raise ArgumentsRequired(self.id + ' createTrailingAmountOrderWs() requires a trailingAmount argument')
        params['trailingAmount'] = trailingAmount
        if trailingTriggerPrice is not None:
            params['trailingTriggerPrice'] = trailingTriggerPrice
        if self.has['createTrailingAmountOrderWs'] is not None and self.has['createTrailingAmountOrderWs'] is not False:
            return self.create_order_ws(symbol, type, side, amount, price, params)
        raise NotSupported(self.id + ' createTrailingAmountOrderWs() is not supported yet')

    def create_trailing_percent_order_ws(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, trailingPercent: Num = None, trailingTriggerPrice: Num = None, params: dict = {}) -> Order:
        """
        create a trailing order by providing the symbol, type, side, amount, price and trailingPercent
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency, or number of contracts
        :param float [price]: the price for the order to be filled at, in units of the quote currency, ignored in market orders
        :param float trailingPercent: the percent to trail away from the current market price
        :param float [trailingTriggerPrice]: the price to activate a trailing order, default uses the price argument
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if trailingPercent is None:
            raise ArgumentsRequired(self.id + ' createTrailingPercentOrderWs() requires a trailingPercent argument')
        params['trailingPercent'] = trailingPercent
        if trailingTriggerPrice is not None:
            params['trailingTriggerPrice'] = trailingTriggerPrice
        if self.has['createTrailingPercentOrderWs'] is not None and self.has['createTrailingPercentOrderWs'] is not False:
            return self.create_order_ws(symbol, type, side, amount, price, params)
        raise NotSupported(self.id + ' createTrailingPercentOrderWs() is not supported yet')

    def create_trigger_order_ws(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, triggerPrice: Num = None, params: dict = {}) -> Order:
        """
        create a trigger stop order (type 1)
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency or the number of contracts
        :param float [price]: the price to fulfill the order, in units of the quote currency, ignored in market orders
        :param float triggerPrice: the price to trigger the stop order, in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if triggerPrice is None:
            raise ArgumentsRequired(self.id + ' createTriggerOrderWs() requires a triggerPrice argument')
        paramsExtended = self.extend(params, {
            'triggerPrice': triggerPrice,
        })
        if self.has['createTriggerOrderWs'] is not None and self.has['createTriggerOrderWs'] is not False:
            return self.create_order_ws(symbol, type, side, amount, price, paramsExtended)
        raise NotSupported(self.id + ' createTriggerOrderWs() is not supported yet')

    def edit_order_ws(self, id: str, symbol: str, type: OrderType, side: OrderSide, amount: Num = None, price: Num = None, params: dict = {}) -> Order:
        if amount is None:
            raise ArgumentsRequired(self.id + ' editOrderWs() requires an amount argument')
        self.cancel_order_ws(id, symbol)
        return self.create_order_ws(symbol, type, side, amount, price, params)

    def fetch_closed_orders_ws(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        if self.has['fetchOrdersWs'] is not None and self.has['fetchOrdersWs'] is not False:
            orders = self.fetch_orders_ws(symbol, since, limit, params)
            return self.filter_by(orders, 'status', 'closed')
        raise NotSupported(self.id + ' fetchClosedOrdersWs() is not supported yet')

    def fetch_my_trades_ws(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        raise NotSupported(self.id + ' fetchMyTradesWs() is not supported yet')

    def fetch_open_orders_ws(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        if self.has['fetchOrdersWs'] is not None and self.has['fetchOrdersWs'] is not False:
            orders = self.fetch_orders_ws(symbol, since, limit, params)
            return self.filter_by(orders, 'status', 'open')
        raise NotSupported(self.id + ' fetchOpenOrdersWs() is not supported yet')

    def fetch_order_book_ws(self, symbol: str, limit: Int = None, params: dict = {}) -> OrderBook:
        raise NotSupported(self.id + ' fetchOrderBookWs() is not supported yet')

    def fetch_order_ws(self, id: str, symbol: Str = None, params: dict = {}) -> Order:
        raise NotSupported(self.id + ' fetchOrderWs() is not supported yet')

    def fetch_orders_ws(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' fetchOrdersWs() is not supported yet')

    def fetch_position_ws(self, symbol: str, params: dict = {}) -> list[Position]:
        raise NotSupported(self.id + ' fetchPositionWs() is not supported yet')

    def fetch_positions_ws(self, symbols: Strings = None, params: dict = {}) -> list[Position]:
        raise NotSupported(self.id + ' fetchPositions() is not supported yet')

    def fetch_ticker_ws(self, symbol: str, params: dict = {}) -> Ticker:
        if self.has['fetchTickersWs'] is not None and self.has['fetchTickersWs'] is not False:
            self.load_markets()
            market = self.market(symbol)
            symbolResolved = market['symbol']
            tickers = self.fetch_tickers_ws([symbolResolved], params)
            ticker = self.safe_dict(tickers, symbolResolved)
            if ticker is None:
                raise NullResponse(self.id + ' fetchTickerWs() could not find a ticker for ' + symbolResolved)
            else:
                return ticker
        else:
            raise NotSupported(self.id + ' fetchTickerWs() is not supported yet')

    def fetch_tickers_ws(self, symbols: Strings = None, params: dict = {}) -> Tickers:
        raise NotSupported(self.id + ' fetchTickersWs() is not supported yet')

    def fetch_trades_ws(self, symbol: str, since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        raise NotSupported(self.id + ' fetchTradesWs() is not supported yet')

    def fetch_trades(self, symbol: str, since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        raise NotSupported(self.id + ' fetchTrades() is not supported yet')

    def watch_trades(self, symbol: str, since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        raise NotSupported(self.id + ' watchTrades() is not supported yet')

    def fetch_order_book(self, symbol: str, limit: Int = None, params: dict = {}) -> OrderBook:
        raise NotSupported(self.id + ' fetchOrderBook() is not supported yet')

    def fetch_rest_order_book_safe(self, symbol: str, limit: Int = None, params: dict = {}) -> OrderBook | None:
        fetchSnapshotMaxRetries, fetchParams = self.handle_option_integer_and_params(params, 'watchOrderBook', 'maxRetries', 3)
        for i in range(0, fetchSnapshotMaxRetries):
            try:
                orderBook = self.fetch_order_book(symbol, limit, fetchParams)
                return orderBook
            except Exception as e:
                if (i + 1) == fetchSnapshotMaxRetries:
                    raise e
        return None

    def watch_order_book(self, symbol: str, limit: Int = None, params: dict = {}) -> OrderBook:
        raise NotSupported(self.id + ' watchOrderBook() is not supported yet')

    def fetch_open_interest(self, symbol: str, params: dict = {}) -> OpenInterest:
        if self.has['fetchOpenInterests'] is not None and self.has['fetchOpenInterests'] is not False:
            openInterests = self.fetch_open_interests([symbol], params)
            openInterest = self.safe_dict(openInterests, symbol)
            return openInterest
        else:
            raise NotSupported(self.id + ' fetchOpenInterest() is not supported yet')

    def fetch_l2_order_book(self, symbol: str, limit: Int = None, params: dict = {}) -> object:
        orderbook = self.fetch_order_book(symbol, limit, params)
        return self.extend(orderbook, {
            'asks': self.sort_by(self.aggregate(orderbook['asks']), 0),
            'bids': self.sort_by(self.aggregate(orderbook['bids']), 0, True),
        })

    def edit_limit_buy_order(self, id: str, symbol: str, amount: float, price: Num = None, params: dict = {}) -> Order:
        return self.edit_limit_order(id, symbol, 'buy', amount, price, params)

    def edit_limit_sell_order(self, id: str, symbol: str, amount: float, price: Num = None, params: dict = {}) -> Order:
        return self.edit_limit_order(id, symbol, 'sell', amount, price, params)

    def edit_limit_order(self, id: str, symbol: str, side: OrderSide, amount: float, price: Num = None, params: dict = {}) -> Order:
        return self.edit_order(id, symbol, 'limit', side, amount, price, params)

    def edit_order(self, id: str, symbol: str, type: OrderType, side: OrderSide, amount: Num = None, price: Num = None, params: dict = {}) -> Order:
        if amount is None:
            raise ArgumentsRequired(self.id + ' editOrder() requires an amount argument')
        self.cancel_order(id, symbol)
        return self.create_order(symbol, type, side, amount, price, params)

    def edit_order_with_client_order_id(self, clientOrderId: str, symbol: str, type: OrderType, side: OrderSide, amount: Num = None, price: Num = None, params: dict = {}) -> Order:
        extendedParams = self.extend(params, {
            'clientOrderId': clientOrderId,
        })
        return self.edit_order('', symbol, type, side, amount, price, extendedParams)

    def fetch_position(self, symbol: str, params: dict = {}) -> Position:
        raise NotSupported(self.id + ' fetchPosition() is not supported yet')

    def watch_positions(self, symbols: Strings = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Position]:
        raise NotSupported(self.id + ' watchPositions() is not supported yet')

    def watch_position_for_symbols(self, symbols: Strings = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Position]:
        return self.watch_positions(symbols, since, limit, params)

    def fetch_positions(self, symbols: Strings = None, params: dict = {}) -> list[Position]:
        raise NotSupported(self.id + ' fetchPositions() is not supported yet')

    def fetch_ticker(self, symbol: str, params: dict = {}) -> Ticker:
        if self.has['fetchTickers'] is not None and self.has['fetchTickers'] is not False:
            self.load_markets()
            market = self.market(symbol)
            symbolResolved = market['symbol']
            tickers = self.fetch_tickers([symbolResolved], params)
            ticker = self.safe_dict(tickers, symbolResolved)
            if ticker is None:
                raise NullResponse(self.id + ' fetchTickers() could not find a ticker for ' + symbolResolved)
            else:
                return ticker
        else:
            raise NotSupported(self.id + ' fetchTicker() is not supported yet')

    def watch_ticker(self, symbol: str, params: dict = {}) -> Ticker:
        raise NotSupported(self.id + ' watchTicker() is not supported yet')

    def fetch_tickers(self, symbols: Strings = None, params: dict = {}) -> Tickers:
        raise NotSupported(self.id + ' fetchTickers() is not supported yet')

    def watch_tickers(self, symbols: Strings = None, params: dict = {}) -> Tickers:
        raise NotSupported(self.id + ' watchTickers() is not supported yet')

    def fetch_order(self, id: str, symbol: Str = None, params: dict = {}) -> Order:
        raise NotSupported(self.id + ' fetchOrder() is not supported yet')

    def fetch_order_with_client_order_id(self, clientOrderId: str, symbol: Str = None, params: dict = {}) -> Order:
        """
        create a market order by providing the symbol, side and cost
        :param str clientOrderId: client order Id
        :param str symbol: unified symbol of the market to create an order in
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        extendedParams = self.extend(params, {
            'clientOrderId': clientOrderId,
        })
        return self.fetch_order('', symbol, extendedParams)

    def fetch_order_status(self, id: str, symbol: Str = None, params: dict = {}) -> Str:
        # TODO: TypeScript: change method signature by replacing
        # Promise<string> with Promise<Order['status']>.
        order = self.fetch_order(id, symbol, params)
        return self.safe_string(order, 'status')

    def fetch_unified_order(self, order: Order, params: dict = {}) -> Order:
        return self.fetch_order(self.safe_string(order, 'id', ''), self.safe_string(order, 'symbol'), params)

    def create_order(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, params: dict = {}) -> Order:
        raise NotSupported(self.id + ' createOrder() is not supported yet')

    def create_trailing_amount_order(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, trailingAmount: Num = None, trailingTriggerPrice: Num = None, params: dict = {}) -> Order:
        """
        create a trailing order by providing the symbol, type, side, amount, price and trailingAmount
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency, or number of contracts
        :param float [price]: the price for the order to be filled at, in units of the quote currency, ignored in market orders
        :param float trailingAmount: the quote amount to trail away from the current market price
        :param float [trailingTriggerPrice]: the price to activate a trailing order, default uses the price argument
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if trailingAmount is None:
            raise ArgumentsRequired(self.id + ' createTrailingAmountOrder() requires a trailingAmount argument')
        params['trailingAmount'] = trailingAmount
        if trailingTriggerPrice is not None:
            params['trailingTriggerPrice'] = trailingTriggerPrice
        if self.has['createTrailingAmountOrder'] is not None and self.has['createTrailingAmountOrder'] is not False:
            return self.create_order(symbol, type, side, amount, price, params)
        raise NotSupported(self.id + ' createTrailingAmountOrder() is not supported yet')

    def create_trailing_percent_order(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, trailingPercent: Num = None, trailingTriggerPrice: Num = None, params: dict = {}) -> Order:
        """
        create a trailing order by providing the symbol, type, side, amount, price and trailingPercent
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency, or number of contracts
        :param float [price]: the price for the order to be filled at, in units of the quote currency, ignored in market orders
        :param float trailingPercent: the percent to trail away from the current market price
        :param float [trailingTriggerPrice]: the price to activate a trailing order, default uses the price argument
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if trailingPercent is None:
            raise ArgumentsRequired(self.id + ' createTrailingPercentOrder() requires a trailingPercent argument')
        params['trailingPercent'] = trailingPercent
        if trailingTriggerPrice is not None:
            params['trailingTriggerPrice'] = trailingTriggerPrice
        if self.has['createTrailingPercentOrder'] is not None and self.has['createTrailingPercentOrder'] is not False:
            return self.create_order(symbol, type, side, amount, price, params)
        raise NotSupported(self.id + ' createTrailingPercentOrder() is not supported yet')

    def create_market_order_with_cost(self, symbol: str, side: OrderSide, cost: float, params: dict = {}) -> Order:
        """
        create a market order by providing the symbol, side and cost
        :param str symbol: unified symbol of the market to create an order in
        :param str side: 'buy' or 'sell'
        :param float cost: how much you want to trade in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if (self.has['createMarketOrderWithCost'] is not None and self.has['createMarketOrderWithCost'] is not False) or ((self.has['createMarketBuyOrderWithCost'] is not None and self.has['createMarketBuyOrderWithCost'] is not False) and (self.has['createMarketSellOrderWithCost'] is not None and self.has['createMarketSellOrderWithCost'] is not False)):
            return self.create_order(symbol, 'market', side, cost, 1, params)
        raise NotSupported(self.id + ' createMarketOrderWithCost() is not supported yet')

    def create_market_buy_order_with_cost(self, symbol: str, cost: float, params: dict = {}) -> Order:
        """
        create a market buy order by providing the symbol and cost
        :param str symbol: unified symbol of the market to create an order in
        :param float cost: how much you want to trade in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if self.safe_bool(self.options, 'createMarketBuyOrderRequiresPrice', False) or (self.has['createMarketBuyOrderWithCost'] is not None and self.has['createMarketBuyOrderWithCost'] is not False):
            return self.create_order(symbol, 'market', 'buy', cost, 1, params)
        raise NotSupported(self.id + ' createMarketBuyOrderWithCost() is not supported yet')

    def create_market_sell_order_with_cost(self, symbol: str, cost: float, params: dict = {}) -> Order:
        """
        create a market sell order by providing the symbol and cost
        :param str symbol: unified symbol of the market to create an order in
        :param float cost: how much you want to trade in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if self.safe_bool(self.options, 'createMarketSellOrderRequiresPrice', False) or (self.has['createMarketSellOrderWithCost'] is not None and self.has['createMarketSellOrderWithCost'] is not False):
            return self.create_order(symbol, 'market', 'sell', cost, 1, params)
        raise NotSupported(self.id + ' createMarketSellOrderWithCost() is not supported yet')

    def create_trigger_order(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, triggerPrice: Num = None, params: dict = {}) -> Order:
        """
        create a trigger stop order (type 1)
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency or the number of contracts
        :param float [price]: the price to fulfill the order, in units of the quote currency, ignored in market orders
        :param float triggerPrice: the price to trigger the stop order, in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if triggerPrice is None:
            raise ArgumentsRequired(self.id + ' createTriggerOrder() requires a triggerPrice argument')
        paramsExtended = self.extend(params, {
            'triggerPrice': triggerPrice,
        })
        if self.has['createTriggerOrder'] is not None and self.has['createTriggerOrder'] is not False:
            return self.create_order(symbol, type, side, amount, price, paramsExtended)
        raise NotSupported(self.id + ' createTriggerOrder() is not supported yet')

    def create_stop_loss_order(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, stopLossPrice: Num = None, params: dict = {}) -> Order:
        """
        create a trigger stop loss order (type 2)
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency or the number of contracts
        :param float [price]: the price to fulfill the order, in units of the quote currency, ignored in market orders
        :param float stopLossPrice: the price to trigger the stop loss order, in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if stopLossPrice is None:
            raise ArgumentsRequired(self.id + ' createStopLossOrder() requires a stopLossPrice argument')
        paramsExtended = self.extend(params, {
            'stopLossPrice': stopLossPrice,
        })
        if self.has['createStopLossOrder'] is not None and self.has['createStopLossOrder'] is not False:
            return self.create_order(symbol, type, side, amount, price, paramsExtended)
        raise NotSupported(self.id + ' createStopLossOrder() is not supported yet')

    def create_take_profit_order(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, takeProfitPrice: Num = None, params: dict = {}) -> Order:
        """
        create a trigger take profit order (type 2)
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency or the number of contracts
        :param float [price]: the price to fulfill the order, in units of the quote currency, ignored in market orders
        :param float takeProfitPrice: the price to trigger the take profit order, in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        if takeProfitPrice is None:
            raise ArgumentsRequired(self.id + ' createTakeProfitOrder() requires a takeProfitPrice argument')
        paramsExtended = self.extend(params, {
            'takeProfitPrice': takeProfitPrice,
        })
        if self.has['createTakeProfitOrder'] is not None and self.has['createTakeProfitOrder'] is not False:
            return self.create_order(symbol, type, side, amount, price, paramsExtended)
        raise NotSupported(self.id + ' createTakeProfitOrder() is not supported yet')

    def create_order_with_take_profit_and_stop_loss(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, takeProfit: Num = None, stopLoss: Num = None, params: dict = {}) -> Order:
        """
        create an order with a stop loss or take profit attached (type 3)
        :param str symbol: unified symbol of the market to create an order in
        :param str type: 'market' or 'limit'
        :param str side: 'buy' or 'sell'
        :param float amount: how much you want to trade in units of the base currency or the number of contracts
        :param float [price]: the price to fulfill the order, in units of the quote currency, ignored in market orders
        :param float [takeProfit]: the take profit price, in units of the quote currency
        :param float [stopLoss]: the stop loss price, in units of the quote currency
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :param str [params.takeProfitType]: *not available on all exchanges* 'limit' or 'market'
        :param str [params.stopLossType]: *not available on all exchanges* 'limit' or 'market'
        :param str [params.takeProfitPriceType]: *not available on all exchanges* 'last', 'mark' or 'index'
        :param str [params.stopLossPriceType]: *not available on all exchanges* 'last', 'mark' or 'index'
        :param float [params.takeProfitLimitPrice]: *not available on all exchanges* limit price for a limit take profit order
        :param float [params.stopLossLimitPrice]: *not available on all exchanges* stop loss for a limit stop loss order
        :param float [params.takeProfitAmount]: *not available on all exchanges* the amount for a take profit
        :param float [params.stopLossAmount]: *not available on all exchanges* the amount for a stop loss
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        paramsValue = self.set_take_profit_and_stop_loss_params(symbol, type, side, amount, price, takeProfit, stopLoss, params)
        if self.has['createOrderWithTakeProfitAndStopLoss'] is not None and self.has['createOrderWithTakeProfitAndStopLoss'] is not False:
            return self.create_order(symbol, type, side, amount, price, paramsValue)
        raise NotSupported(self.id + ' createOrderWithTakeProfitAndStopLoss() is not supported yet')

    def create_orders(self, orders: list[OrderRequest], params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' createOrders() is not supported yet')

    def cancel_order(self, id: str, symbol: Str = None, params: dict = {}) -> Order:
        raise NotSupported(self.id + ' cancelOrder() is not supported yet')

    def cancel_order_with_client_order_id(self, clientOrderId: str, symbol: Str = None, params: dict = {}) -> Order:
        """
        create a market order by providing the symbol, side and cost
        :param str clientOrderId: client order Id
        :param str symbol: unified symbol of the market to create an order in
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        extendedParams = self.extend(params, {
            'clientOrderId': clientOrderId,
        })
        return self.cancel_order('', symbol, extendedParams)

    def cancel_orders(self, ids: list[str], symbol: Str = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' cancelOrders() is not supported yet')

    def cancel_orders_with_client_order_ids(self, clientOrderIds: list[str], symbol: Str = None, params: dict = {}) -> list[Order]:
        """
        create a market order by providing the symbol, side and cost
        :param str[] clientOrderIds: client order Ids
        :param str symbol: unified symbol of the market to create an order in
        :param dict [params]: extra parameters specific to the exchange API endpoint
        :returns dict: an `order structure <https://docs.ccxt.com/?id=order-structure>`
        """
        extendedParams = self.extend(params, {
            'clientOrderIds': clientOrderIds,
        })
        return self.cancel_orders([], symbol, extendedParams)

    def cancel_all_orders(self, symbol: Str = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' cancelAllOrders() is not supported yet')

    def cancel_unified_order(self, order: Order, params: dict = {}) -> Order:
        return self.cancel_order(self.safe_string(order, 'id', ''), self.safe_string(order, 'symbol'), params)

    def fetch_orders(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        if (self.has['fetchOpenOrders'] is not None and self.has['fetchOpenOrders'] is not False) and (self.has['fetchClosedOrders'] is not None and self.has['fetchClosedOrders'] is not False):
            raise NotSupported(self.id + ' fetchOrders() is not supported yet, consider using fetchOpenOrders() and fetchClosedOrders() instead')
        raise NotSupported(self.id + ' fetchOrders() is not supported yet')

    def fetch_order_trades(self, id: str, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        raise NotSupported(self.id + ' fetchOrderTrades() is not supported yet')

    def watch_orders(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' watchOrders() is not supported yet')

    def fetch_open_orders(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        if self.has['fetchOrders'] is not None and self.has['fetchOrders'] is not False:
            orders = self.fetch_orders(symbol, since, limit, params)
            return self.filter_by(orders, 'status', 'open')
        raise NotSupported(self.id + ' fetchOpenOrders() is not supported yet')

    def fetch_closed_orders(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        if self.has['fetchOrders'] is not None and self.has['fetchOrders'] is not False:
            orders = self.fetch_orders(symbol, since, limit, params)
            return self.filter_by(orders, 'status', 'closed')
        raise NotSupported(self.id + ' fetchClosedOrders() is not supported yet')

    def fetch_canceled_orders(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Order]:
        raise NotSupported(self.id + ' fetchCanceledOrders() is not supported yet')

    def fetch_my_trades(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        raise NotSupported(self.id + ' fetchMyTrades() is not supported yet')

    def watch_my_trades(self, symbol: Str = None, since: Int = None, limit: Int = None, params: dict = {}) -> list[Trade]:
        raise NotSupported(self.id + ' watchMyTrades() is not supported yet')

    def create_limit_order(self, symbol: str, side: OrderSide, amount: float, price: float, params: dict = {}) -> Order:
        return self.create_order(symbol, 'limit', side, amount, price, params)

    def create_market_order(self, symbol: str, side: OrderSide, amount: float, price: Num = None, params: dict = {}) -> Order:
        return self.create_order(symbol, 'market', side, amount, price, params)

    def create_limit_buy_order(self, symbol: str, amount: float, price: float, params: dict = {}) -> Order:
        return self.create_order(symbol, 'limit', 'buy', amount, price, params)

    def create_limit_sell_order(self, symbol: str, amount: float, price: float, params: dict = {}) -> Order:
        return self.create_order(symbol, 'limit', 'sell', amount, price, params)

    def create_market_buy_order(self, symbol: str, amount: float, params: dict = {}) -> Order:
        return self.create_order(symbol, 'market', 'buy', amount, None, params)

    def create_market_sell_order(self, symbol: str, amount: float, params: dict = {}) -> Order:
        return self.create_order(symbol, 'market', 'sell', amount, None, params)

    def create_post_only_order(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, params: dict = {}) -> Order:
        if self.has['createPostOnlyOrder'] is None or self.has['createPostOnlyOrder'] is False:
            raise NotSupported(self.id + ' createPostOnlyOrder() is not supported yet')
        query = self.extend(params, {
            'postOnly': True,
        })
        return self.create_order(symbol, type, side, amount, price, query)

    def create_reduce_only_order(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, params: dict = {}) -> Order:
        if self.has['createReduceOnlyOrder'] is None or self.has['createReduceOnlyOrder'] is False:
            raise NotSupported(self.id + ' createReduceOnlyOrder() is not supported yet')
        query = self.extend(params, {
            'reduceOnly': True,
        })
        return self.create_order(symbol, type, side, amount, price, query)

    def create_stop_order(self, symbol: str, type: OrderType, side: OrderSide, amount: float, price: Num = None, triggerPrice: Num = None, params: dict = {}) -> Order:
        if self.has['createStopOrder'] is None or self.has['createStopOrder'] is False:
            raise NotSupported(self.id + ' createStopOrder() is not supported yet')
        if triggerPrice is None:
            raise ArgumentsRequired(self.id + ' create_stop_order() requires a stopPrice argument')
        query = self.extend(params, {
            'stopPrice': triggerPrice,
        })
        return self.create_order(symbol, type, side, amount, price, query)

    def create_stop_limit_order(self, symbol: str, side: OrderSide, amount: float, price: float, triggerPrice: float, params: dict = {}) -> Order:
        if self.has['createStopLimitOrder'] is None or self.has['createStopLimitOrder'] is False:
            raise NotSupported(self.id + ' createStopLimitOrder() is not supported yet')
        query = self.extend(params, {
            'stopPrice': triggerPrice,
        })
        return self.create_order(symbol, 'limit', side, amount, price, query)

    def create_stop_market_order(self, symbol: str, side: OrderSide, amount: float, triggerPrice: float, params: dict = {}) -> Order:
        if self.has['createStopMarketOrder'] is None or self.has['createStopMarketOrder'] is False:
            raise NotSupported(self.id + ' createStopMarketOrder() is not supported yet')
        query = self.extend(params, {
            'stopPrice': triggerPrice,
        })
        return self.create_order(symbol, 'market', side, amount, None, query)

    def fetch_trading_fee(self, symbol: str, params: dict = {}) -> TradingFeeInterface:
        if self.has['fetchTradingFees'] is None or self.has['fetchTradingFees'] is False:
            raise NotSupported(self.id + ' fetchTradingFee() is not supported yet')
        fees = self.fetch_trading_fees(params)
        fee = self.safe_dict(fees, symbol)
        return fee
