# -*- coding: utf-8 -*-

import asyncio


from tests_helpers import AuthenticationError, NotSupported, InvalidProxySettings, ExchangeNotAvailable, OperationFailed, OnMaintenance, get_cli_arg_value, get_root_dir, is_sync, dump, json_parse, json_stringify, convert_ascii, io_file_exists, io_file_read, io_dir_read, call_method, call_method_sync, call_exchange_method_dynamically, call_exchange_method_dynamically_sync, get_root_exception, exception_message, exit_script, get_exchange_prop, set_exchange_prop, init_exchange, get_test_files_sync, get_test_files, set_fetch_response, set_fetch_response_by_url, setup_ws_mock_transport, inject_ws_message, reject_pending_ws_futures, ws_client_has_pending_futures, mark_ws_test_completed, is_ws_test_completed, get_ws_sent_messages, is_null_value, close, get_env_vars, get_lang, get_ext, is_windows, is_linux, is_amd64  # noqa: F401

class testMainClass:

    id_tests = False

    request_tests_failed = False

    response_tests_failed = False

    static_ws_tests_failed = False

    request_tests = False

    ws_tests = False

    static_ws_tests = False

    response_tests = False

    prediction_tests = False

    info = False

    verbose = False

    debug = False

    private_test = False

    private_test_only = False

    load_keys = False

    sandbox = False

    only_specific_tests = []

    skipped_settings_for_exchange = {}

    skipped_methods = {}

    checked_public_tests = {}

    test_files = {}

    public_tests = {}

    ext = ''

    lang = ''

    proxy_test_file_name = 'proxies'

    def parse_cli_args_and_props(self):
        self.response_tests = get_cli_arg_value('--responseTests') or get_cli_arg_value('--response')
        self.id_tests = get_cli_arg_value('--idTests')
        self.request_tests = get_cli_arg_value('--requestTests') or get_cli_arg_value('--request')
        self.info = get_cli_arg_value('--info')
        self.verbose = get_cli_arg_value('--verbose')
        self.debug = get_cli_arg_value('--debug')
        self.private_test = get_cli_arg_value('--private')
        self.private_test_only = get_cli_arg_value('--privateOnly')
        self.sandbox = get_cli_arg_value('--sandbox')
        self.load_keys = get_cli_arg_value('--loadKeys')
        self.ws_tests = get_cli_arg_value('--ws')
        self.static_ws_tests = get_cli_arg_value('--wsTests')
        # when set, static request/response tests are read from the static/<type>/prediction/ subfolder
        self.prediction_tests = get_cli_arg_value('--prediction')
        self.lang = get_lang()
        self.ext = get_ext()

    async def init(self, exchange_id, symbol_argv, method_argv):
        try:
            await self.init_inner(exchange_id, symbol_argv, method_argv)
        except Exception as e:
            dump('[TEST_FAILURE]')  # tell run-tests.js this is failure
            raise e
        return True

    async def init_inner(self, exchange_id, symbol_argv, method_argv):
        self.parse_cli_args_and_props()
        if self.request_tests and self.response_tests:
            await self.run_static_request_tests(exchange_id, symbol_argv)
            await self.run_static_response_tests(exchange_id, symbol_argv)
            return True
        if self.response_tests:
            await self.run_static_response_tests(exchange_id, symbol_argv)
            return True
        if self.static_ws_tests:
            await self.run_static_ws_tests(exchange_id, symbol_argv)
            return True
        if self.request_tests:
            await self.run_static_request_tests(exchange_id, symbol_argv)  # symbol here is the testname
            return True
        if self.id_tests:
            await self.run_broker_id_tests()
            return True
        new_line = '\n'
        dump(new_line + '' + new_line + '' + '[INFO] TESTING ', self.ext, {
            'exchange': exchange_id,
            'symbol': symbol_argv,
            'method': method_argv,
            'isWs': self.ws_tests,
            'useProxy': get_cli_arg_value('--useProxy'),
        }, new_line)
        exchange_args = {
            'verbose': self.verbose,
            'debug': self.debug,
            'enableRateLimit': True,
            'timeout': 30000,
        }
        exchange = init_exchange(exchange_id, exchange_args, self.ws_tests)
        set_exchange_prop(exchange, 'fetchHistoryCacheSize', 5)
        if exchange.alias:
            dump(self.add_padding('[INFO] skipping alias', 25))
            exit_script(0)
        await self.import_files(exchange)
        # ensure test files are found & filled
        assert len(self.test_files) > 0, 'Test files were not loaded'
        self.expand_settings(exchange)
        self.check_if_specific_test_is_chosen(method_argv)
        await self.start_test(exchange, symbol_argv)
        exit_script(0)  # needed to be explicitly finished for WS tests
        return True  # required for c#

    def check_if_specific_test_is_chosen(self, method_argv):
        if method_argv is not None:
            test_file_names = list(self.test_files.keys())
            possible_method_names = method_argv.split(',')  # i.e. `test.ts binance fetchBalance,fetchDeposits`
            if len(possible_method_names) >= 1:
                for i in range(0, len(test_file_names)):
                    test_file_name = test_file_names[i]
                    for j in range(0, len(possible_method_names)):
                        method_name = possible_method_names[j]
                        method_name = method_name.replace('()', '')
                        if test_file_name == method_name:
                            self.only_specific_tests.append(test_file_name)

    async def import_files(self, exchange):
        properties = list(exchange.has.keys())
        properties.append('loadMarkets')
        properties.append('afterConstruct')
        if is_sync():
            self.test_files = get_test_files_sync(properties, self.ws_tests)
        else:
            self.test_files = await get_test_files(properties, self.ws_tests)
        return True

    def load_credentials_from_env(self, exchange):
        exchange_id = exchange.id
        req_creds = exchange.extend(get_exchange_prop(exchange, 're' + 'quiredCredentials'), {})  # dont glue the r-e-q-u-i-r-e phrase, because leads to messed up transpilation
        objkeys = list(req_creds.keys())
        for i in range(0, len(objkeys)):
            credential = objkeys[i]
            is_required = req_creds[credential]
            if (is_required is True) and (get_exchange_prop(exchange, credential) is None):
                full_key = exchange_id + '_' + credential
                credential_env_name = full_key.upper()  # example: KRAKEN_APIKEY
                env_vars = get_env_vars()
                credential_value = exchange.safe_string_2(env_vars, 'CCXT_' + credential_env_name, credential_env_name)
                if credential_value is not None and credential_value != '':
                    set_exchange_prop(exchange, credential, credential_value)

    def expand_settings(self, exchange):
        exchange_id = exchange.id
        keys_global = get_root_dir() + 'keys.json'
        keys_local = get_root_dir() + 'keys.local.json'
        keys_global_exists = io_file_exists(keys_global)
        keys_local_exists = io_file_exists(keys_local)
        global_settings = {}
        if keys_global_exists:
            global_settings = io_file_read(keys_global)
        local_settings = {}
        if keys_local_exists:
            local_settings = io_file_read(keys_local)
        all_settings = exchange.deep_extend(global_settings, local_settings)
        exchange_settings = exchange.safe_dict(all_settings, exchange_id, {})
        if exchange_settings is not None:
            setting_keys = list(exchange_settings.keys())
            for i in range(0, len(setting_keys)):
                key = setting_keys[i]
                setting_value = exchange_settings[key]
                setting_is_empty = (setting_value is None) or (setting_value is None) or (setting_value == '') or (setting_value is False) or (setting_value == 0)
                if not setting_is_empty:
                    final_value = None
                    if exchange.is_dictionary(exchange_settings[key]):
                        existing = get_exchange_prop(exchange, key, {})
                        final_value = exchange.deep_extend(existing, exchange_settings[key])
                    else:
                        final_value = exchange_settings[key]
                    set_exchange_prop(exchange, key, final_value)
        # credentials
        if self.load_keys:
            self.load_credentials_from_env(exchange)
        # skipped tests
        skipped_file = get_root_dir() + 'skip-tests.json'
        skipped_settings = io_file_read(skipped_file)
        self.skipped_settings_for_exchange = exchange.safe_value(skipped_settings, exchange_id, {})
        skipped_settings_for_exchange = self.skipped_settings_for_exchange
        # others
        timeout = exchange.safe_value(skipped_settings_for_exchange, 'timeout')
        if timeout is not None:
            exchange.timeout = exchange.parse_to_int(timeout)
        if get_cli_arg_value('--useProxy'):
            exchange.http_proxy = exchange.safe_string(skipped_settings_for_exchange, 'httpProxy')
            exchange.https_proxy = exchange.safe_string(skipped_settings_for_exchange, 'httpsProxy')
            exchange.ws_proxy = exchange.safe_string(skipped_settings_for_exchange, 'wsProxy')
            exchange.wss_proxy = exchange.safe_string(skipped_settings_for_exchange, 'wssProxy')
        self.skipped_methods = exchange.safe_dict(skipped_settings_for_exchange, 'skipMethods', {})
        self.checked_public_tests = {}

    def add_padding(self, message, size):
        # has to be transpilable
        res = ''
        message_length = len(message)  # avoid php transpilation issue
        missing_space = size - message_length - 0  # - 0 is added just to trick transpile to treat the .length as a string for php
        if missing_space > 0:
            for i in range(0, missing_space):
                res += ' '
        return message + res

    async def test_method(self, method_name, exchange, args, is_public):
        # todo: temporary skip for c#
        if method_name.find('OrderBook') >= 0 and self.ext == 'cs':
            exchange.options['checksum'] = False
        # todo: temporary skip for php
        if method_name.find('OrderBook') >= 0 and self.ext == 'php':
            return True
        skipped_properties_for_method = self.get_skips(exchange, method_name)
        is_load_markets = (method_name == 'loadMarkets')
        is_fetch_currencies = (method_name == 'fetchCurrencies')
        is_proxy_test = (method_name == self.proxy_test_file_name)
        is_constructor_test = (method_name == 'afterConstruct')
        is_feature_test = (method_name == 'features')
        # if this is a private test, and the implementation was already tested in public, then no need to re-test it in private test (exception is fetchCurrencies, because our approach in base exchange)
        if not is_public and (method_name in self.checked_public_tests) and not is_fetch_currencies:
            return True
        skip_message = None
        supported_by_exchange = (method_name in exchange.has) and (exchange.has[method_name] is not None) and (exchange.has[method_name] is not False)
        if not is_load_markets and ((len(self.only_specific_tests) > 0) and not exchange.in_array(method_name, self.only_specific_tests)):
            skip_message = '[INFO] IGNORED_TEST'
        elif not is_load_markets and not supported_by_exchange and not is_proxy_test and not is_feature_test and not is_constructor_test:
            skip_message = '[INFO] UNSUPPORTED_TEST'  # keep it aligned with the longest message
        elif isinstance(skipped_properties_for_method, str):
            skip_message = '[INFO] SKIPPED_TEST'
        elif not (method_name in self.test_files):
            skip_message = '[INFO] UNIMPLEMENTED_TEST'
        name = exchange.id
        # the TESTING / TESTING DONE / TESTING FAILED markers are dumped unconditionally
        # (not gated on `--info`) because run-tests.js diffs them on RUNTEST_TIMED_OUT to
        # report which method(s) were still running when the per-exchange timeout fired
        # exceptionally for `loadMarkets` call, we call it before it's even checked for "skip" as we need it to be called anyway (but can skip "test.loadMarket" for it)
        if is_load_markets:
            dump(self.add_padding('[INFO] TESTING', 25), name, method_name)
            await exchange.load_markets(True)
            dump(self.add_padding('[INFO] TESTING DONE', 25), name, method_name)
        if skip_message is not None and skip_message != '':
            if self.info:
                dump(self.add_padding(skip_message, 25), name, method_name)
            return True
        args_stringified = '(' + exchange.json(args) + ')'  # args.join() breaks when we provide a list of symbols or multidimensional array; "args.toString()" breaks bcz of "array to string conversion"
        dump(self.add_padding('[INFO] TESTING', 25), name, method_name, args_stringified)
        if is_sync():
            call_method_sync(self.test_files, method_name, exchange, skipped_properties_for_method, args)
        else:
            await call_method(self.test_files, method_name, exchange, skipped_properties_for_method, args)
        dump(self.add_padding('[INFO] TESTING DONE', 25), name, method_name)
        # add to the list of successed tests
        if is_public:
            self.checked_public_tests[method_name] = True
        return True

    def get_skips(self, exchange, method_name):
        final_skips = {}
        # check the exact method (i.e. `fetchTrades`) and language-specific (i.e. `fetchTrades.php`)
        method_names = [method_name, method_name + '.' + self.ext]
        for i in range(0, len(method_names)):
            m_name = method_names[i]
            if m_name in self.skipped_methods:
                # if whole method is skipped, by assigning a string to it, i.e. "fetchOrders":"blabla"
                if isinstance(self.skipped_methods[m_name], str):
                    return self.skipped_methods[m_name]
                else:
                    final_skips = exchange.deep_extend(final_skips, self.skipped_methods[m_name])
        # get "object-specific" skips
        object_skips = {
            'orderBook': [
                'fetchOrderBook',
                'fetchOrderBooks',
                'fetchL2OrderBook',
                'watchOrderBook',
                'watchOrderBookForSymbols',
            ],
            'ticker': ['fetchTicker', 'fetchTickers', 'watchTicker', 'watchTickers'],
            'trade': ['fetchTrades', 'watchTrades', 'watchTradesForSymbols'],
            'ohlcv': ['fetchOHLCV', 'watchOHLCV', 'watchOHLCVForSymbols'],
            'ledger': ['fetchLedger', 'fetchLedgerEntry'],
            'depositWithdraw': ['fetchDepositsWithdrawals', 'fetchDeposits', 'fetchWithdrawals'],
            'depositWithdrawFee': ['fetchDepositWithdrawFee', 'fetchDepositWithdrawFees'],
        }
        object_names = list(object_skips.keys())
        for i in range(0, len(object_names)):
            object_name = object_names[i]
            object_methods = object_skips[object_name]
            if exchange.in_array(method_name, object_methods):
                # if whole object is skipped, by assigning a string to it, i.e. "orderBook":"blabla"
                if (object_name in self.skipped_methods) and (isinstance(self.skipped_methods[object_name], str)):
                    return self.skipped_methods[object_name]
                extra_skips = exchange.safe_dict(self.skipped_methods, object_name, {})
                final_skips = exchange.deep_extend(final_skips, extra_skips)
        # extend related skips
        # - if 'timestamp' is skipped, we should do so for 'datetime' too
        # - if 'bid' is skipped, skip 'ask' too
        if ('timestamp' in final_skips) and not ('datetime' in final_skips):
            final_skips['datetime'] = final_skips['timestamp']
        if ('bid' in final_skips) and not ('ask' in final_skips):
            final_skips['ask'] = final_skips['bid']
        if ('baseVolume' in final_skips) and not ('quoteVolume' in final_skips):
            final_skips['quoteVolume'] = final_skips['baseVolume']
        return final_skips

    async def test_safe(self, method_name, exchange, args, is_public):
        # `testSafe` method does not throw an exception, instead mutes it. The reason we
        # mute the thrown exceptions here is because we don't want to stop the whole
        # tests queue if any single test-method fails. Instead, they are echoed with
        # formatted message "[TEST_FAILURE] ..." and that output is then regex-matched by
        # run-tests.js, so the exceptions are still printed out to console from there.
        max_retries = 3
        args_stringified = exchange.json(args)  # args.join() breaks when we provide a list of symbols or multidimensional array; "args.toString()" breaks bcz of "array to string conversion"
        for i in range(0, max_retries):
            try:
                await self.test_method(method_name, exchange, args, is_public)
                return True
            except Exception as ex:
                # close the TESTING marker (pairs with the dump in `testMethod`), so on a
                # RUNTEST_TIMED_OUT run-tests.js doesn't misreport a failed method as hung
                dump(self.add_padding('[INFO] TESTING FAILED', 25), exchange.id, method_name)
                e = get_root_exception(ex)
                is_load_markets = (method_name == 'loadMarkets')
                is_auth_error = (isinstance(e, AuthenticationError))
                is_not_supported = (isinstance(e, NotSupported))
                is_operation_failed = (isinstance(e, OperationFailed))  # includes "DDoSProtection", "RateLimitExceeded", "RequestTimeout", "ExchangeNotAvailable", "OperationFailed", "InvalidNonce", ...
                last_url_msg = '' if self.ws_tests else ' (Last url: ' + self.get_last_request_url(exchange) + ' )'
                if is_operation_failed:
                    # if last retry was gone with same `tempFailure` error, then let's eventually return false
                    if i == max_retries - 1:
                        is_on_maintenance = (isinstance(e, OnMaintenance))
                        is_exchange_not_available = (isinstance(e, ExchangeNotAvailable))
                        should_fail = None
                        ret_success = None
                        if is_load_markets:
                            # if "loadMarkets" does not succeed, we must return "false" to caller method, to stop tests continual
                            ret_success = False
                            # we might not break exchange tests, if exchange is on maintenance at this moment
                            if is_on_maintenance:
                                should_fail = False
                            else:
                                should_fail = True
                        else:
                            # for any other method tests:
                            if is_exchange_not_available and not is_on_maintenance:
                                # break exchange tests if "ExchangeNotAvailable" exception is thrown, but it's not maintenance
                                should_fail = True
                                ret_success = False
                            else:
                                # in all other cases of OperationFailed, show Warning, but don't mark test as failed
                                should_fail = False
                                ret_success = True
                        # output the message
                        fail_type = '[TEST_FAILURE]' if should_fail else '[TEST_WARNING]'
                        dump(fail_type, exchange.id, method_name, args_stringified, last_url_msg, 'Method could not be tested due to a repeated Network/Availability issues', ' | ', exception_message(e))
                        return ret_success
                    else:
                        # wait and retry again
                        # (increase wait time on every retry)
                        await exchange.sleep((i + 1) * 1000)
                else:
                    # if it's loadMarkets, then fail test, because it's mandatory for tests
                    if is_load_markets:
                        dump('[TEST_FAILURE]', exchange.id, method_name, args_stringified, last_url_msg, 'Exchange can not load markets', exception_message(e))
                        return False
                    # if the specific arguments to the test method throws "NotSupported" exception
                    # then let's don't fail the test
                    if is_not_supported:
                        if self.info:
                            dump('[INFO] NOT_SUPPORTED', exchange.id, method_name, args_stringified, last_url_msg, exception_message(e))
                        return True
                    # If public test faces authentication error, we don't break (see comments under `testSafe` method)
                    if is_public and is_auth_error:
                        if self.info:
                            # todo - turn into warning
                            dump('[INFO]', exchange.id, method_name, args_stringified, last_url_msg, 'Authentication problem for public method', exception_message(e))
                        return True
                    else:
                        dump('[TEST_FAILURE]', exchange.id, method_name, args_stringified, last_url_msg, exception_message(e))
                        return False
        return True

    def get_last_request_url(self, exchange):
        fetch_cache = exchange.get_fetch_cache()
        url = ''
        if len(fetch_cache) > 0:
            last_entry = fetch_cache[len(fetch_cache) - 1]
            last_request = last_entry['request']
            if last_request is not None:
                url = exchange.safe_string(last_request, 'url', '')
        return url

    async def run_public_tests(self, exchange, symbols):
        primary_symbol = exchange.safe_string(symbols, 0)
        tests = {
            'features': [],
            'afterConstruct': [],
            'fetchCurrencies': [],
            'fetchTicker': [primary_symbol],
            'fetchTickers': [primary_symbol],
            'fetchLastPrices': [primary_symbol],
            'fetchOHLCV': [primary_symbol],
            'fetchTrades': [primary_symbol],
            'fetchOrderBook': [primary_symbol],
            # 'fetchL2OrderBook': [ symbol ],
            'fetchOrderBooks': [],
            'fetchBidsAsks': [],
            'fetchStatus': [],
            'fetchTime': [],
        }
        if self.ws_tests:
            tests = {
                # @ts-ignore
                'watchOHLCV': [primary_symbol],
                'watchOHLCVForSymbols': [primary_symbol],
                'watchTicker': [primary_symbol],
                'watchTickers': [primary_symbol],
                'watchBidsAsks': [primary_symbol],
                'watchOrderBook': [primary_symbol],
                'watchOrderBookForSymbols': [symbols],
                'watchTrades': [primary_symbol],
                'watchTradesForSymbols': [symbols],
            }
        market = exchange.market(primary_symbol)
        is_spot = market['spot']
        if not self.ws_tests:
            if is_spot is True:
                tests['fetchCurrencies'] = []
            else:
                tests['fetchFundingRates'] = [primary_symbol]
                tests['fetchFundingRate'] = [primary_symbol]
                tests['fetchFundingRateHistory'] = [primary_symbol]
                tests['fetchIndexOHLCV'] = [primary_symbol]
                tests['fetchMarkOHLCV'] = [primary_symbol]
                tests['fetchPremiumIndexOHLCV'] = [primary_symbol]
        self.public_tests = tests
        await self.run_tests(exchange, tests, True)
        return True

    async def run_tests(self, exchange, tests, is_public_test):
        test_names = list(tests.keys())
        promises = []
        for i in range(0, len(test_names)):
            test_name = test_names[i]
            test_args = tests[test_name]
            promises.append(self.test_safe(test_name, exchange, test_args, is_public_test))
        # todo - not yet ready in other langs too
        # promises.push (testThrottle ());
        results = await asyncio.gather(*promises)
        # now count which test-methods retuned `false` from "testSafe" and dump that info below
        failed_methods = []
        for i in range(0, len(test_names)):
            test_name = test_names[i]
            test_returned_value = results[i]
            if test_returned_value is not True:
                failed_methods.append(test_name)
        test_prefix_string = 'PUBLIC_TESTS' if is_public_test else 'PRIVATE_TESTS'
        if len(failed_methods) > 0:
            errors_string = ', '.join(failed_methods)
            dump('[TEST_FAILURE]', exchange.id, test_prefix_string, 'Failed methods : ' + errors_string)
        if self.info:
            dump(self.add_padding('[INFO] END ' + test_prefix_string + ' ' + exchange.id, 25))
        return True

    async def load_exchange(self, exchange):
        result = await self.test_safe('loadMarkets', exchange, [], True)
        if not result:
            return False
        exchange_symbols_length = len(exchange.symbols)
        dump('[INFO:MAIN] Exchange loaded', exchange_symbols_length, 'symbols')
        return True

    def get_test_symbol(self, exchange, is_spot, symbols):
        symbol = None
        preferred_spot_symbol = exchange.safe_string(self.skipped_settings_for_exchange, 'preferredSpotSymbol')
        preferred_swap_symbol = exchange.safe_string(self.skipped_settings_for_exchange, 'preferredSwapSymbol')
        if (is_spot is True) and (preferred_spot_symbol is not None) and (preferred_spot_symbol != ''):
            return preferred_spot_symbol
        elif (is_spot is not True) and (preferred_swap_symbol is not None) and (preferred_swap_symbol != ''):
            return preferred_swap_symbol
        for i in range(0, len(symbols)):
            s = exchange.safe_string(symbols, i)
            market = exchange.safe_value(exchange.markets, s)
            if market is not None:
                active = exchange.safe_value(market, 'active')
                if (active is True) or (active is None):
                    symbol = s
                    break
        return symbol

    def get_exchange_code(self, exchange, codes=None):
        if codes is None:
            codes = [
                'BTC',
                'ETH',
                'XRP',
                'LTC',
                'BCH',
                'EOS',
                'BNB',
                'BSV',
                'USDT',
            ]
        code = codes[0]
        for i in range(0, len(codes)):
            if codes[i] in exchange.currencies:
                return codes[i]
        return code

    def get_markets_from_exchange(self, exchange, spot=True):
        res = {}
        markets = exchange.markets
        keys = list(markets.keys())
        for i in range(0, len(keys)):
            key = keys[i]
            market = exchange.safe_dict(markets, key, {})
            if spot and (market['spot'] is True):
                res[market['symbol']] = market
            elif not spot and (market['spot'] is not True):
                res[market['symbol']] = market
        return res

    def get_valid_symbol(self, exchange, spot=True):
        current_type_markets = self.get_markets_from_exchange(exchange, spot)
        codes = [
            'BTC',
            'ETH',
            'XRP',
            'LTC',
            'BNB',
            'DASH',
            'DOGE',
            'ETC',
            'TRX',
            # fiats
            'USDT',
            'USDC',
            'USD',
            'GUSD',
            'EUR',
            'TUSD',
            'CNY',
            'JPY',
            'BRL',
        ]
        spot_symbols = [
            'BTC/USDT',
            'BTC/USDC',
            'BTC/USD',
            'BTC/CNY',
            'BTC/EUR',
            'BTC/AUD',
            'BTC/BRL',
            'BTC/JPY',
            'ETH/USDT',
            'ETH/USDC',
            'ETH/USD',
            'ETH/CNY',
            'ETH/EUR',
            'ETH/AUD',
            'ETH/BRL',
            'ETH/JPY',
            # fiats
            'EUR/USDT',
            'EUR/USD',
            'EUR/USDC',
            'USDT/EUR',
            'USD/EUR',
            'USDC/EUR',
            # non-fiats
            'BTC/ETH',
            'ETH/BTC',
        ]
        swap_symbols = [
            # linear
            'BTC/USDT:USDT',
            'BTC/USD:USDT',
            'BTC/USDC:USDC',
            'BTC/USD:USDC',
            'BTC/USD:USD',
            'ETH/USDT:USDT',
            'ETH/USD:USDT',
            'ETH/USDC:USDC',
            'ETH/USD:USDC',
            'ETH/USD:USD',
            # inverse
            'BTC/USD:BTC',
            'ETH/USD:ETH',
        ]
        target_symbols = spot_symbols if spot else swap_symbols
        symbol = self.get_test_symbol(exchange, spot, target_symbols)
        # if symbols wasn't found from above hardcoded list, then try to locate any symbol which has our target hardcoded 'base' code
        if symbol is None:
            for i in range(0, len(codes)):
                current_code = codes[i]
                markets_array_for_current_code = exchange.filter_by(current_type_markets, 'base', current_code)
                indexed_mkts = exchange.index_by(markets_array_for_current_code, 'symbol')
                symbols_array_for_current_code = list(indexed_mkts.keys())
                symbols_length = len(symbols_array_for_current_code)
                if symbols_length > 0:
                    symbol = self.get_test_symbol(exchange, spot, symbols_array_for_current_code)
                    break
        # if there wasn't found any symbol with our hardcoded 'base' code, then just try to find symbols that are 'active'
        if symbol is None:
            active_markets = exchange.filter_by(current_type_markets, 'active', True)
            active_symbols = []
            for i in range(0, len(active_markets)):
                active_symbol = exchange.safe_string(active_markets[i], 'symbol')
                if active_symbol is not None:
                    active_symbols.append(active_symbol)
            symbol = self.get_test_symbol(exchange, spot, active_symbols)
        if symbol is None:
            values = list(current_type_markets.values())
            values_length = len(values)
            if values_length > 0:
                first = values[0]
                if first is not None:
                    symbol = exchange.safe_string(first, 'symbol')
        return symbol

    def get_ticker_volume(self, exchange, ticker):
        # all candidates compared with this helper share the same quote currency,
        # so `quoteVolume` is directly comparable between them. fall back to the
        # base volume converted with the last price, then to the raw base volume,
        # because not every exchange populates `quoteVolume`.
        quote_volume = exchange.safe_number(ticker, 'quoteVolume')
        if quote_volume is not None:
            return quote_volume
        base_volume = exchange.safe_number(ticker, 'baseVolume')
        if base_volume is None:
            return 0
        last = exchange.safe_number(ticker, 'last')
        if last is not None:
            return base_volume * last
        return base_volume

    async def get_most_active_symbols(self, exchange, default_symbols):
        # `watch*` methods only resolve when the exchange pushes an update, so a
        # thinly traded market makes the ws tests hang until the harness timeout
        # kills them. the 24h volume is our proxy for "how often does this book
        # change", so rank the markets by it and watch the busiest ones instead.
        # the ranking is restricted to markets sharing the type/quote/settle of
        # the statically chosen symbol, which keeps the volumes comparable (quote
        # volumes denominated in different quote currencies are not) and keeps a
        # per-exchange `preferredSpotSymbol`/`preferredSwapSymbol` meaningful.
        default_symbol = default_symbols[0]
        default_market = exchange.safe_dict(exchange.markets, default_symbol)
        if default_market is None:
            return default_symbols
        # an explicit per-exchange pin is a deliberate maintainer choice (it usually
        # works around a venue-specific quirk), so never rank around it
        is_spot = exchange.safe_bool(default_market, 'spot', False)
        preferred_key = 'preferredSpotSymbol' if (is_spot is True) else 'preferredSwapSymbol'
        preferred_symbol = exchange.safe_string(self.skipped_settings_for_exchange, preferred_key)
        if preferred_symbol is not None:
            return default_symbols
        if exchange.safe_bool(exchange.has, 'fetchTickers', False) is not True:
            return default_symbols
        tickers = None
        try:
            # dynamic dispatch: `fetchTickers` is not on the base exchange type in
            # the statically typed ports (c#/go/java), same as the other call sites
            tickers = await call_exchange_method_dynamically(exchange, 'fetchTickers', [])
        except Exception as e:
            # choosing a symbol must never fail the run, keep the static choice
            tickers = None
        if tickers is None:
            return default_symbols
        market_type = exchange.safe_string(default_market, 'type')
        quote = exchange.safe_string(default_market, 'quote')
        settle = exchange.safe_string(default_market, 'settle')
        candidates = []
        tickers_dict = exchange.extend(tickers, {})
        ticker_symbols = list(tickers_dict.keys())
        for i in range(0, len(ticker_symbols)):
            ticker_symbol = ticker_symbols[i]
            market = exchange.safe_dict(exchange.markets, ticker_symbol)
            if market is not None:
                # exchanges keep returning tickers for delisted markets, and those
                # never push a websocket update at all, so skip inactive markets
                is_active = exchange.safe_bool(market, 'active', True)
                same_type = exchange.safe_string(market, 'type') == market_type
                same_quote = exchange.safe_string(market, 'quote') == quote
                same_settle = exchange.safe_string(market, 'settle') == settle
                if (is_active is True) and same_type and same_quote and same_settle:
                    ticker = exchange.safe_dict(tickers, ticker_symbol, {})
                    volume = self.get_ticker_volume(exchange, ticker)
                    if volume > 0:
                        entry = {}
                        entry['symbol'] = ticker_symbol
                        entry['volume'] = volume
                        candidates.append(entry)
        ranked = exchange.sort_by(candidates, 'volume', True)
        ranked_length = len(ranked)
        if ranked_length == 0:
            return default_symbols
        result = [exchange.safe_string(ranked[0], 'symbol')]
        if ranked_length > 1:
            result.append(exchange.safe_string(ranked[1], 'symbol'))
        return result

    async def test_exchange(self, exchange, provided_symbol=None):
        # prediction-market exchanges have no spot/swap markets and address methods by an
        # outcome handle (not a market symbol), so they take a dedicated test flow
        if exchange.safe_bool(exchange.has, 'prediction', False) is True:
            await self.run_prediction_tests(exchange)
            return True
        spot_symbols = None
        swap_symbols = None
        # `has` values can be true, false, undefined or 'emulated', so only false/undefined mean unsupported
        has_spot = (exchange.has['spot'] is not None) and (exchange.has['spot'] is not False)
        has_swap = (exchange.has['swap'] is not None) and (exchange.has['swap'] is not False)
        if provided_symbol is not None:
            market = exchange.market(provided_symbol)
            if market['spot'] is True:
                spot_symbols = [provided_symbol]
            else:
                swap_symbols = [provided_symbol]
        else:
            if has_spot:
                primary_symbol = self.get_valid_symbol(exchange, True)
                if primary_symbol is not None:
                    secondary_symbol = primary_symbol.replace('BTC', 'ETH')  # this should work any exchange
                    spot_symbols = [primary_symbol, secondary_symbol]
            if has_swap:
                primary_symbol = self.get_valid_symbol(exchange, False)
                # some exchanges advertise has['swap']=true via describe() but
                # the live market list contains no swap entries (e.g. bequant
                # inherits hitbtc swap support but exposes only spot pairs).
                # getValidSymbol returns undefined in that case — skip swap
                # tests rather than crashing on `undefined.replace(...)`.
                if primary_symbol is not None:
                    secondary_symbol = primary_symbol.replace('BTC', 'ETH')  # this should work any exchange
                    swap_symbols = [primary_symbol, secondary_symbol]
            # ws tests subscribe with `watch*`, which only resolves on an update,
            # so re-target them at the most actively traded markets to avoid the
            # harness timing out on a quiet book. rest tests keep the static choice.
            if self.ws_tests:
                if spot_symbols is not None:
                    spot_symbols = await self.get_most_active_symbols(exchange, spot_symbols)
                if swap_symbols is not None:
                    swap_symbols = await self.get_most_active_symbols(exchange, swap_symbols)
        if spot_symbols is not None:
            dump('[INFO:MAIN] Selected SPOT SYMBOL:', exchange.json(spot_symbols))
        if swap_symbols is not None:
            dump('[INFO:MAIN] Selected SWAP SYMBOL:', exchange.json(swap_symbols))
        if not self.private_test_only:
            # note, spot & swap tests should run sequentially, because of conflicting `exchange.options['defaultType']` setting
            if has_spot and (spot_symbols is not None):
                if self.info:
                    dump('[INFO] ### SPOT TESTS ###')
                exchange.options['defaultType'] = 'spot'
                await self.run_public_tests(exchange, spot_symbols)
            if has_swap and (swap_symbols is not None):
                if self.info:
                    dump('[INFO] ### SWAP TESTS ###')
                exchange.options['defaultType'] = 'swap'
                await self.run_public_tests(exchange, swap_symbols)
        if self.private_test or self.private_test_only:
            if has_spot and (spot_symbols is not None):
                exchange.options['defaultType'] = 'spot'
                await self.run_private_tests(exchange, spot_symbols)
            if has_swap and (swap_symbols is not None):
                exchange.options['defaultType'] = 'swap'
                await self.run_private_tests(exchange, swap_symbols)
        return True

    async def run_prediction_tests(self, exchange):
        # loadMarkets (already called by loadExchange) populates the markets and their outcome
        # tokens; resolve a tradeable outcome handle from them (works in every language since
        # exchange.markets is typed on the base, unlike the prediction-only outcomes cache),
        # then fetchEvents for an event id and run every method by that outcome handle
        # a skip-tests.json preferredPredictionOutcome pins a tradeable outcome — some venues list
        # many resolved/halted markets (e.g. hyperliquid testnet) whose first outcome can't be traded
        outcome_symbol = exchange.safe_string(self.skipped_settings_for_exchange, 'preferredPredictionOutcome')
        if outcome_symbol is not None:
            # validate the pin against the live listing - venues can rotate ids/handles
            # (hyperliquid re-assigns outcome ids), which would strand a stale pin
            pin_found = False
            pinned_keys = list(exchange.markets.keys())
            for i in range(0, len(pinned_keys)):
                pinned_market = exchange.markets[pinned_keys[i]]
                pinned_outcomes = exchange.safe_list(pinned_market, 'outcomes', [])
                for j in range(0, len(pinned_outcomes)):
                    if exchange.safe_string(pinned_outcomes[j], 'outcome') == outcome_symbol:
                        pin_found = True
                        break
                if pin_found:
                    break
            if not pin_found:
                dump('[INFO:MAIN] preferredPredictionOutcome', outcome_symbol, 'not in the live listing (stale pin?) - falling back to market scan')
                outcome_symbol = None
        if outcome_symbol is None:
            market_keys = list(exchange.markets.keys())
            for i in range(0, len(market_keys)):
                market = exchange.markets[market_keys[i]]
                outcomes_list = exchange.safe_list(market, 'outcomes', [])
                outcomes_list_length = len(outcomes_list)
                if outcomes_list_length > 0:
                    outcome_symbol = exchange.safe_string(outcomes_list[0], 'outcome')
                    if outcome_symbol is not None:
                        break
        if outcome_symbol is None:
            dump('[TEST_FAILURE]', exchange.id, 'no tradeable outcome available in loaded markets')
            return False
        # fetchEvents/fetchEvent are prediction-only and not on every language's typed base
        # (Go's ICoreExchange / C# Exchange), so invoke them dynamically by name and validate
        # inline rather than through a per-method test file
        event_id = None
        if not self.ws_tests:
            # try/catch is required: callExchangeMethodDynamically is a checked-throwing call in
            # Java and its async lambda can't propagate (or re-throw) a checked exception
            try:
                # the scoping contract: an unscoped fetchEvents must throw ArgumentsRequired on
                # every prediction venue — assert it so the contract can't silently regress.
                # venues with bounded listings may opt out via options['allowUnscopedFetchEvents']
                exchange_options = get_exchange_prop(exchange, 'options', {})
                allow_unscoped_fetch_events = exchange.safe_bool(exchange_options, 'allowUnscopedFetchEvents', False)
                if allow_unscoped_fetch_events is not True:
                    unscoped_error = ''
                    try:
                        await call_exchange_method_dynamically(exchange, 'fetchEvents', [
                            {},
                        ])
                    except Exception as e:
                        unscoped_error = exception_message(e)
                    assert unscoped_error.find('requires at least one of') >= 0, exchange.id + ' fetchEvents () without a scope must throw ArgumentsRequired, got: ' + unscoped_error
                # every venue requires fetchEvents to be scoped; a skip-tests.json
                # preferredEventQuery supplies a query known to match the venue's markets
                event_query = exchange.safe_string(self.skipped_settings_for_exchange, 'preferredEventQuery')
                if event_query is None:
                    # derive one from the selected outcome handle (the market words with
                    # separators as spaces) so the scoped contract holds even without a pin
                    handle_parts = outcome_symbol.split(':')
                    market_part = exchange.safe_string(handle_parts, 0, '')
                    lower_part = market_part.lower()
                    dedashed = lower_part.replace('-', ' ')
                    event_query = dedashed.replace('_', ' ')
                event_params = {}
                if event_query is not None:
                    event_params['query'] = event_query
                events = await call_exchange_method_dynamically(exchange, 'fetchEvents', [event_params])
                assert events is not None, exchange.id + ' fetchEvents returned undefined'
                # coerce the dynamic (any) result to a typed list via safeList (on the core interface)
                events_list = exchange.safe_list({
                    'events': events,
                }, 'events', [])
                self.assert_prediction_events(exchange, events_list)
                events_length = len(events_list)
                if events_length > 0:
                    event_id = exchange.safe_string(events_list[0], 'id')
                if (event_id is not None) and (exchange.safe_bool(exchange.has, 'fetchEvent', False) is True):
                    event = await call_exchange_method_dynamically(exchange, 'fetchEvent', [event_id])
                    self.assert_prediction_event(exchange, event)
                # exercise EACH scoping parameter path, not just the initial query. a scope that
                # silently returns [] (e.g. an eventId served from a cold cache, or an unresolved
                # series filter) is a real bug that only surfaces if the path is actually asserted.
                # build the scope list here (inline, not via a helper) so the callExchangeMethodDynamically
                # calls stay inside this try/catch — Java can't propagate their checked exception otherwise
                scopes_to_test = []
                if event_id is not None:
                    # copy to a const so the dict capture is effectively-final (Java inner-class rule),
                    # since eventId is reassigned above. every venue must refetch an event by its own id
                    event_id_scope = event_id
                    scopes_to_test.append({
                        'eventId': event_id_scope,
                    })
                # optional exchange-specific server-side scopes (e.g. kalshi series_ticker / tags /
                # category) declared in skip-tests.json preferredEventScopes as an array of param dicts
                extra_scopes = exchange.safe_list(self.skipped_settings_for_exchange, 'preferredEventScopes', [])
                extra_scopes_length = len(extra_scopes)
                for si in range(0, extra_scopes_length):
                    scopes_to_test.append(extra_scopes[si])
                scopes_to_test_length = len(scopes_to_test)
                for sj in range(0, scopes_to_test_length):
                    scope = scopes_to_test[sj]
                    # fetchEvents scoped by a single parameter must return a non-empty, valid list
                    scoped_events = await call_exchange_method_dynamically(exchange, 'fetchEvents', [scope])
                    scoped_list = exchange.safe_list({
                        'events': scoped_events,
                    }, 'events', [])
                    scoped_list_length = len(scoped_list)
                    assert scoped_list_length > 0, exchange.id + ' fetchEvents scoped by ' + exchange.json(scope) + ' returned no events - the parameter path may be broken'
                    self.assert_prediction_events(exchange, scoped_list)
                if event_query is not None:
                    # limit must bound the number of events returned (applied by applyEventFetchParams)
                    limited = await call_exchange_method_dynamically(exchange, 'fetchEvents', [
                        {
                            'query': event_query,
                            'limit': 1,
                        },
                    ])
                    limited_list = exchange.safe_list({
                        'events': limited,
                    }, 'events', [])
                    limited_list_length = len(limited_list)
                    assert limited_list_length <= 1, exchange.id + ' fetchEvents did not honour limit=1'
            except Exception as e:
                dump('[TEST_FAILURE]', exchange.id, 'fetchEvents/fetchEvent failed:', exception_message(e))
                return False
            # no-arg fetchTickers honesty: a venue that cannot serve every ticker without an
            # unbounded scan (options.loadAllOutcomes false) must throw ArgumentsRequired
            # instead of silently returning a capped subset
            can_serve_all_tickers = exchange.safe_bool(exchange.options, 'loadAllOutcomes', False)
            if (can_serve_all_tickers is not True) and (exchange.safe_bool(exchange.has, 'fetchTickers', False) is True):
                tickers_error = ''
                try:
                    await call_exchange_method_dynamically(exchange, 'fetchTickers', [])
                except Exception as e:
                    tickers_error = exception_message(e)
                assert tickers_error.find('requires an outcomes argument') >= 0, exchange.id + ' fetchTickers () without outcomes must throw ArgumentsRequired, got: ' + tickers_error
        dump('[INFO:MAIN] Selected prediction OUTCOME:', outcome_symbol, '| EVENT:', exchange.json(event_id))
        public_tests = {
            'fetchStatus': [],
            'fetchTime': [],
            'fetchTradingFee': [outcome_symbol],
            'fetchOpenInterest': [outcome_symbol],
            'fetchTicker': [outcome_symbol],
            'fetchTickers': [outcome_symbol],
            'fetchOrderBook': [outcome_symbol],
            'fetchOHLCV': [outcome_symbol],
            'fetchTrades': [outcome_symbol],
        }
        if self.ws_tests:
            public_tests = {
                # @ts-ignore
                'watchTicker': [outcome_symbol],
                'watchOrderBook': [outcome_symbol],
                'watchTrades': [outcome_symbol],
            }
        if not self.private_test_only:
            await self.run_tests(exchange, public_tests, True)
        if (self.private_test or self.private_test_only) and not self.ws_tests:
            private_tests = {
                'fetchBalance': [],
                'fetchPositions': [outcome_symbol],
                'fetchMyTrades': [outcome_symbol],
                'fetchOrders': [outcome_symbol],
                'fetchOpenOrders': [outcome_symbol],
                'fetchClosedOrders': [outcome_symbol],
                'fetchOrder': [outcome_symbol],
            }
            await self.run_tests(exchange, private_tests, False)
            # order placement is real money — gated behind --fundedTests, like crypto createOrder
            if get_cli_arg_value('--fundedTests'):
                await self.test_prediction_create_cancel_order(exchange, outcome_symbol)
        return True

    def assert_prediction_events(self, exchange, events):
        assert isinstance(events, list), exchange.id + ' fetchEvents/fetchEvent should return a list'
        events_length = len(events)
        for i in range(0, events_length):
            self.assert_prediction_event(exchange, events[i])
        return True

    def assert_prediction_event(self, exchange, event):
        # validates one PredictionEvent structure (id, event handle, markets each carrying an
        # outcomes list, and the optional typed fields when present)
        log_text = ' event: ' + exchange.json(event)
        assert exchange.is_dictionary(event) is True, exchange.id + ' event should be a dict' + log_text
        assert exchange.safe_string(event, 'id') is not None, exchange.id + ' event missing id' + log_text
        assert exchange.safe_string(event, 'event') is not None, exchange.id + ' event missing the unified event handle' + log_text
        markets = exchange.safe_list(event, 'markets')
        assert markets is not None, exchange.id + ' event missing markets' + log_text
        markets_length = len(markets)
        assert exchange.safe_string(event, 'symbol') is None, exchange.id + ' event must not carry the deprecated symbol key' + log_text
        for i in range(0, markets_length):
            market = markets[i]
            assert exchange.is_dictionary(market) is True, exchange.id + ' event market should be a dict' + log_text
            assert exchange.safe_string(market, 'market') is not None, exchange.id + ' event market missing the unified market handle' + log_text
            # 'symbol' is deprecated on prediction structures — the unified 'market' handle is the identity
            assert exchange.safe_string(market, 'symbol') is None, exchange.id + ' event market must not carry the deprecated symbol key' + log_text
            outcomes = exchange.safe_list(market, 'outcomes')
            assert outcomes is not None, exchange.id + ' event market missing outcomes' + log_text
            outcomes_length = len(outcomes)
            for j in range(0, outcomes_length):
                assert exchange.safe_string(outcomes[j], 'symbol') is None, exchange.id + ' event outcome must not carry the deprecated symbol key' + log_text
        # optional typed fields must have the right type when present
        active = exchange.safe_value(event, 'active')
        if active is not None:
            # typeof check, not `=== true || === false` — the latter transpiles to `== False`
            # in Python, which ruff rejects (E712)
            assert isinstance(active, bool), exchange.id + ' event active must be a bool' + log_text
        tags = exchange.safe_value(event, 'tags')
        if tags is not None:
            assert isinstance(tags, list), exchange.id + ' event tags must be a list' + log_text
        info = exchange.safe_value(event, 'info')
        assert info is not None, exchange.id + ' event missing info' + log_text
        return True

    async def test_prediction_create_cancel_order(self, exchange, outcome):
        # place a deliberately non-marketable limit BUY (low fixed price * tiny amount), assert
        # it, then always cancel it. Safe by construction: 5 shares @ 0.02 = 0.10 USD notional,
        # far under the 25 USD live-test cap, and a 0.02 bid won't fill for a normal outcome.
        # createOrder/cancelOrder are invoked dynamically since they aren't on every language's
        # typed core-exchange interface (e.g. Go's ICoreExchange).
        if exchange.safe_bool(exchange.has, 'createOrder', False) is not True:
            return True
        # honour a skip-tests.json createOrder skip — e.g. polymarket geo-blocks order placement
        # and CI runs via an EU proxy, so live order placement is skipped and covered by fixtures
        create_order_skip = self.get_skips(exchange, 'createOrder')
        if isinstance(create_order_skip, str):
            dump('[INFO] skipping prediction createOrder test', exchange.id, create_order_skip)
            return True
        can_cancel = (exchange.safe_bool(exchange.has, 'cancelOrder', False) is True) or (exchange.safe_bool(exchange.has, 'cancelAllOrders', False) is True)
        if not can_cancel:
            dump('[INFO] skipping prediction createOrder test', exchange.id, 'no cancelOrder/cancelAllOrders')
            return True
        if exchange.check_required_credentials(False) is not True:
            dump('[INFO] skipping prediction createOrder test', exchange.id, 'keys not found')
            return True
        # default 5 @ 0.02 = 0.10 USD notional. a venue with a higher minimum (e.g. hyperliquid
        # testnet's 10 USD min) overrides amount/price via skip-tests.json fundedAmount/fundedPrice;
        # any override's notional (amount * price) MUST stay well under the 25 USD live-test cap
        price = exchange.parse_to_numeric('0.02')
        amount = exchange.parse_to_numeric('5')
        funded_price = exchange.safe_string(self.skipped_settings_for_exchange, 'fundedPrice')
        if funded_price is not None:
            price = exchange.parse_to_numeric(funded_price)
        funded_amount = exchange.safe_string(self.skipped_settings_for_exchange, 'fundedAmount')
        if funded_amount is not None:
            amount = exchange.parse_to_numeric(funded_amount)
        dump('[INFO:MAIN] prediction createOrder', exchange.id, outcome, 'buy', amount, '@', price)
        # no try/finally and no re-throw from the catch (the typed-lang async lambdas can't do
        # either): record any failure, ALWAYS attempt the cancel, then report the failure
        order = None
        placed_id = None
        failure = None
        try:
            order = await call_exchange_method_dynamically(exchange, 'createOrder', [outcome, 'limit', 'buy', amount, price])
            assert order is not None, 'createOrder returned undefined for ' + exchange.id
            assert exchange.is_dictionary(order) is True, 'createOrder did not return an order structure for ' + exchange.id
            placed_id = exchange.safe_string(order, 'id')
            assert placed_id is not None, 'createOrder returned no order id for ' + exchange.id
            returned_outcome = exchange.safe_string(order, 'outcome')
            assert (returned_outcome is None) or (returned_outcome == outcome), 'createOrder outcome "' + exchange.json(returned_outcome) + '" should match requested "' + outcome + '" for ' + exchange.id
        except Exception as e:
            failure = exception_message(e)
        # always cancel any placed order (cancelPredictionOrder swallows its own errors)
        await self.cancel_prediction_order(exchange, placed_id, outcome)
        if failure is not None:
            dump('[TEST_FAILURE]', exchange.id, 'prediction createOrder failed:', failure)
            return False
        return True

    async def cancel_prediction_order(self, exchange, order_id, outcome):
        if order_id is None:
            return True
        try:
            if exchange.safe_bool(exchange.has, 'cancelOrder', False) is True:
                await call_exchange_method_dynamically(exchange, 'cancelOrder', [order_id, outcome])
            else:
                await call_exchange_method_dynamically(exchange, 'cancelAllOrders', [outcome])
            dump('[INFO:MAIN] prediction order cancelled', exchange.id, order_id)
        except Exception as e:
            dump('[WARN] prediction order cancel failed', exchange.id, order_id, exception_message(e))
        return True

    async def run_private_tests(self, exchange, symbols):
        # mirrors runPublicTests: the caller always passes the selected symbols as an array
        # (even a CLI-provided symbol arrives as a one-element array), and private tests run
        # on the primary symbol per market type
        symbol = exchange.safe_string(symbols, 0)
        if exchange.check_required_credentials(False) is not True:
            dump('[INFO] Skipping private tests', 'Keys not found')
            return True
        code = self.get_exchange_code(exchange)
        # if (exchange.deepExtendedTest) {
        #     await test ('InvalidNonce', exchange, symbol);
        #     await test ('OrderNotFound', exchange, symbol);
        #     await test ('InvalidOrder', exchange, symbol);
        #     await test ('InsufficientFunds', exchange, symbol, balance); // danger zone - won't execute with non-empty balance
        # }
        tests = {
            'signIn': [],
            'fetchBalance': [],
            'fetchAccounts': [],
            'fetchTransactionFees': [],
            'fetchTradingFees': [],
            'fetchStatus': [],
            'fetchOrders': [symbol],
            'fetchOpenOrders': [symbol],
            'fetchClosedOrders': [symbol],
            'fetchMyTrades': [symbol],
            'fetchLeverageTiers': [
                [symbol],
            ],
            'fetchLedger': [code],
            'fetchTransactions': [code],
            'fetchDeposits': [code],
            'fetchWithdrawals': [code],
            'fetchTransfers': [code],
            'fetchBorrowInterest': [code, symbol],
            # 'addMargin': [ ],
            # 'reduceMargin': [ ],
            # 'setMargin': [ ],
            # 'setMarginMode': [ ],
            # 'setLeverage': [ ],
            'cancelAllOrders': [symbol],
            # 'cancelOrder': [ ],
            # 'cancelOrders': [ ],
            'fetchCanceledOrders': [symbol],
            'fetchMarginModes': [symbol],
            # 'fetchClosedOrder': [ ],
            # 'fetchOpenOrder': [ ],
            # 'fetchOrder': [ ],
            # 'fetchOrderTrades': [ ],
            'fetchPosition': [symbol],
            'fetchDeposit': [code],
            'createDepositAddress': [code],
            'fetchDepositAddress': [code],
            'fetchDepositAddresses': [code],
            'fetchDepositAddressesByNetwork': [code],
            # 'editOrder': [ ],
            'fetchBorrowRateHistory': [code],
            'fetchLedgerEntry': [code],
        }
        if get_cli_arg_value('--fundedTests'):
            tests['createOrder'] = [symbol]
        if self.ws_tests:
            tests = {
                # @ts-ignore
                'watchBalance': [code],
                'watchMyTrades': [symbol],
                'watchOrders': [symbol],
                'watchPosition': [symbol],
                'watchPositions': [symbol],
            }
        market = exchange.market(symbol)
        is_spot = market['spot']
        if not self.ws_tests:
            if is_spot is True:
                tests['fetchCurrencies'] = []
            else:
                # derivatives only
                tests['fetchPositions'] = [symbol]  # this test fetches all positions for 1 symbol
                tests['fetchPosition'] = [symbol]
                tests['fetchPositionRisk'] = [symbol]
                tests['setPositionMode'] = [False, symbol]
                tests['setMarginMode'] = [symbol]
                tests['fetchOpenInterestHistory'] = [symbol]
                tests['fetchFundingRateHistory'] = [symbol]
                tests['fetchFundingHistory'] = [symbol]
        # const combinedTests = exchange.deepExtend (this.publicTests, privateTests);
        await self.run_tests(exchange, tests, False)
        return True  # required in c#

    async def test_proxies(self, exchange):
        # these tests should be synchronously executed, because of conflicting nature of proxy settings
        proxy_test_name = self.proxy_test_file_name
        # todo: temporary skip for sync py
        if self.ext == 'py' and is_sync():
            return True
        # try proxy several times
        max_retries = 3
        exception_message_string = None
        for j in range(0, max_retries):
            try:
                await self.test_method(proxy_test_name, exchange, [], True)
                return True  # if successfull, then end the test
            except Exception as e:
                exception_message_string = exception_message(e)
                await exchange.sleep(j * 1000)
        # if exception was set, then throw it
        if exception_message_string is not None:
            error_message = '[TEST_FAILURE] Failed ' + proxy_test_name + ' : ' + exception_message_string
            # temporary comment the below, because c# transpilation failure
            # throw new Exchange Error (errorMessage.toString ());
            dump('[TEST_WARNING]' + error_message)
        return True

    def check_constructor(self, exchange):
        # todo: this might be moved in base tests later
        if exchange.id == 'binance':
            assert exchange.hostname is None or exchange.hostname == '', 'binance.com hostname should be empty'
            api_urls = exchange.safe_dict(exchange.urls, 'api', {})
            assert api_urls['public'] == 'https://api.binance.com/api/v3', 'https://api.binance.com/api/v3 does not match: ' + api_urls['public']
            sapi_api = exchange.safe_dict(exchange.api, 'sapi', {})
            sapi_get = exchange.safe_dict(sapi_api, 'get', {})
            assert ('lending/union/account' in sapi_get), 'SAPI should contain the endpoint lending/union/account, ' + json_stringify(sapi_get)
        elif exchange.id == 'binanceus':
            assert exchange.hostname == 'binance.us', 'binance.us hostname does not match ' + exchange.hostname
            api_urls_us = exchange.safe_dict(exchange.urls, 'api', {})
            assert api_urls_us['public'] == 'https://api.binance.us/api/v3', 'https://api.binance.us/api/v3 does not match: ' + api_urls_us['public']

    async def test_return_response_headers(self, exchange):
        if exchange.id != 'binance':
            return False  # this test is only for binance exchange for now
        exchange.return_response_headers = True
        ticker = await exchange.fetch_ticker('BTC/USDT')
        info = ticker['info']
        headers = exchange.safe_dict(info, 'responseHeaders', {})
        headers_keys = list(headers.keys())
        assert len(headers_keys) > 0, 'Response headers should not be empty'
        header_values = list(headers.values())
        assert len(header_values) > 0, 'Response headers values should not be empty'
        exchange.return_response_headers = False
        return True

    async def start_test(self, exchange, symbol_argv):
        # we do not need to test aliases
        if exchange.alias is True:
            return True
        self.check_constructor(exchange)
        # await this.testReturnResponseHeaders (exchange);
        if self.sandbox or (get_exchange_prop(exchange, 'sandbox') is True):
            exchange.set_sandbox_mode(True)
        self.test_has_props(exchange)
        # because of python-async, we need proper `.close()` handling
        try:
            result = await self.load_exchange(exchange)
            if not result:
                if not is_sync():
                    await close(exchange)
                return True
            # if (exchange.id === 'binance') {
            #     // we test proxies functionality just for one random exchange on each build, because proxy functionality is not exchange-specific, instead it's all done from base methods, so just one working sample would mean it works for all ccxt exchanges
            #     // await this.testProxies (exchange);
            # }
            await self.test_exchange(exchange, symbol_argv)
            if not is_sync():
                await close(exchange)
        except Exception as e:
            if not is_sync():
                await close(exchange)
            raise e
        return True  # required in c#

    def test_has_props(self, exchange):
        watch_order_book_skips = self.get_skips(exchange, 'watchOrderBook')
        fetch_order_book_skips = self.get_skips(exchange, 'fetchOrderBook')
        # ensure with hardcoded list of required methods
        if self.ws_tests and (not exchange.safe_bool(exchange.has, 'watchOrderBook', False)) and not isinstance(watch_order_book_skips, str):
            dump('[TEST_FAILURE] Method "watchOrderBook" is not set in "has", please check the "has" property of exchange')
            exit_script(1)
        elif not self.ws_tests and (not exchange.safe_bool(exchange.has, 'fetchOrderBook', False)) and not isinstance(fetch_order_book_skips, str):
            dump('[TEST_FAILURE] Method "fetchOrderBook" is not set in "has", please check the "has" property of exchange')
            exit_script(1)

    def assert_static_error(self, cond, message, calculated_output, stored_output, key=None):
        #  -----------------------------------------------------------------------------
        #  --- Init of static tests functions------------------------------------------
        #  -----------------------------------------------------------------------------
        # Fast path: the error message is only consumed when the assertion
        # fails, but `jsonStringify` of the (possibly large) computed and
        # stored outputs happens here on EVERY leaf/branch comparison.
        # That is cheap in JS but O(tree²) in the Rust port (each level
        # re-serialises its whole subtree) — it made `--responseTests`
        # take minutes. Bail out before stringifying when the check holds.
        if cond:
            return
        calculated_string = json_stringify(calculated_output)
        stored_string = json_stringify(stored_output)
        error_message = message
        if key is not None:
            error_message = '[' + key + ']'
        error_message += ' computed: ' + stored_string + ' stored: ' + calculated_string
        assert cond, error_message

    def load_markets_from_file(self, id):
        # load markets from file
        # to make this test as fast as possible
        # and basically independent from the exchange
        # so we can run it offline
        filename = get_root_dir() + './ts/src/test/static/markets/' + id + '.json'
        content = io_file_read(filename)
        return content

    def load_events_from_file(self, id):
        # prediction fixtures are cached as an event -> markets -> outcomes hierarchy under
        # static/events/<id>.json; returns undefined when the exchange has no events fixture
        filename = get_root_dir() + './ts/src/test/static/events/' + id + '.json'
        if not io_file_exists(filename):
            return None
        return io_file_read(filename)

    def load_currencies_from_file(self, id):
        filename = get_root_dir() + './ts/src/test/static/currencies/' + id + '.json'
        content = io_file_read(filename)
        return content

    def load_static_data(self, folder, target_exchange=None):
        result = {}
        if target_exchange is not None and target_exchange != '':
            # read a single exchange
            path = folder + target_exchange + '.json'
            if not io_file_exists(path):
                dump('[WARN] tests not found: ' + path)
                return None
            result[target_exchange] = io_file_read(path)
            return result
        files = io_dir_read(folder)
        for i in range(0, len(files)):
            file = files[i]
            # the only non-json entry in the static dirs is the prediction/ subfolder (prediction
            # fixtures live under static/<type>/prediction/). skip it by name — a string-equality
            # check the AST transpiler renders correctly in every language (indexOf/slice on this
            # entry mis-transpile in PHP: array_search / mb_strpos(...) < 0 / undefined)
            if file == 'prediction':
                continue
            exchange_name = file.replace('.json', '')
            content = io_file_read(folder + file)
            result[exchange_name] = content
        return result

    def remove_hostnamefrom_url(self, url):
        if url is None:
            return None
        url_parts = url.split('/')
        res = ''
        for i in range(0, len(url_parts)):
            if i > 2:
                current = url_parts[i]
                if current.find('?') > -1:
                    # handle urls like this: /v1/account/accounts?AccessK
                    current_parts = current.split('?')
                    res += '/'
                    res += current_parts[0]
                    break
                res += '/'
                res += current
        return res

    def urlencoded_to_dict(self, url):
        result = {}
        if url is None:
            return result
        parts = url.split('&')
        for i in range(0, len(parts)):
            part = parts[i]
            key_value = part.split('=')
            keys_length = len(key_value)
            if keys_length != 2:
                continue
            key = key_value[0]
            value = key_value[1]
            if (value is not None) and ((value.startswith('[')) or (value.startswith('{'))):
                # some exchanges might return something like this: timestamp=1699382693405&batchOrders=[{\"symbol\":\"LTCUSDT\",\"side\":\"BUY\",\"newClientOrderI
                value = json_parse(value)
            result[key] = value
        return result

    # reproduces the JS falsiness of `!value` for the output values compared below.
    # note: a plain `value === 0` is not enough, php's strict comparison says `0.0 !== 0`, so a
    # computed float zero would not be treated as empty and would mismatch a stored null (#30082)
    def is_empty_output_value(self, exchange, value):
        if (value is None) or is_null_value(value) or (value is False) or (value == ''):
            return True
        if exchange.is_dictionary(value) or isinstance(value, list):
            return False  # a non-empty container, `!value` is false for containers in js
        if (isinstance(value, str)) or (isinstance(value, bool)):
            return False  # non-empty string / true, both handled above
        # whatever is left is numeric - compare with inequalities so that int and float zero
        # are both detected in every language
        numeric_value = exchange.parse_number(exchange.number_to_string(value))
        return (numeric_value is not None) and (numeric_value <= 0) and (numeric_value >= 0)

    def is_vacant_value(self, exchange, value):
        # C# and Go only. The unified types are structs, so the two sides of the comparison
        # carry different key sets for reasons that are structural, not behavioural:
        #   - a struct field the venue never populated is still a field, and comes
        #     back as an explicit null the fixture may not carry (Balance.debt);
        #   - a unified key the struct has no field for cannot come back at all,
        #     however the fixture carries it (Order has no `fees` field, and the
        #     stored value is `[]` or a list of all-null Fee objects).
        # Neither direction is recoverable from the struct, so a key that is absent
        # on one side counts as a difference only when it actually carries data.
        if is_null_value(value):
            return True
        if isinstance(value, list):
            for i in range(0, len(value)):
                if not self.is_vacant_value(exchange, value[i]):
                    return False
            return True
        if exchange.is_dictionary(value):
            value_dict = exchange.extend(value, {})
            keys = list(value_dict.keys())
            for i in range(0, len(keys)):
                if not self.is_vacant_value(exchange, exchange.safe_value(value_dict, keys[i])):
                    return False
            return True
        return False

    def count_significant_keys(self, exchange, target, other_keys):
        # count the keys of `target`, skipping those the other side does not have at
        # all and which carry no data here (see isVacantValue)
        keys = list(target.keys())
        count = 0
        for i in range(0, len(keys)):
            key = keys[i]
            if not (exchange.in_array(key, other_keys)) and self.is_vacant_value(exchange, exchange.safe_value(target, key)):
                continue
            count = count + 1
        return count

    def effective_skip_keys(self, exchange, exchange_data, entry):
        # 'forceCheckKeys' re-enables the full comparison (both presence and value)
        # for the listed keys in this one entry, overriding the file-level 'skipKeys'
        raw_skip_keys = exchange.safe_list(exchange_data, 'skipKeys', [])
        force_check_keys = exchange.safe_list(entry, 'forceCheckKeys', [])
        skip_keys = []
        for i in range(0, len(raw_skip_keys)):
            key = raw_skip_keys[i]
            if not (exchange.in_array(key, force_check_keys)):
                skip_keys.append(key)
        return skip_keys

    def assert_new_and_stored_output_inner(self, exchange, skip_keys, new_output, stored_output, strict_type_check=True, asserting_key=None):
        if is_null_value(new_output) and is_null_value(stored_output):
            return True
        new_output_is_empty = self.is_empty_output_value(exchange, new_output)
        stored_output_is_empty = self.is_empty_output_value(exchange, stored_output)
        if new_output_is_empty and stored_output_is_empty:
            return True
        if (self.lang == 'C#') or (self.lang == 'GO'):
            # a struct is never null: an absent `fee` comes back as a Fee whose every
            # field is null, and an absent `fees` as []. The stored fixture writes the
            # same thing as a bare null. Treat "carries no data" as equal on both
            # sides, but only when neither side carries data (see isVacantValue).
            if self.is_vacant_value(exchange, new_output) and self.is_vacant_value(exchange, stored_output):
                return True
        # if needed convert stringified jsons to objects
        if (isinstance(stored_output, str)) and (isinstance(new_output, str)) and stored_output.startswith('{') and new_output.startswith('{'):
            stored_output = json_parse(stored_output)
            new_output = json_parse(new_output)
        if exchange.is_dictionary(stored_output) and exchange.is_dictionary(new_output):
            stored_output_dict = exchange.extend(stored_output, {})
            new_output_dict = exchange.extend(new_output, {})
            stored_output_keys = list(stored_output_dict.keys())
            new_output_keys = list(new_output_dict.keys())
            stored_keys_length = len(stored_output_keys)
            new_keys_length = len(new_output_keys)
            if (self.lang == 'C#') or (self.lang == 'GO'):
                # the unified types are structs there, so an unpopulated field still
                # comes back (as an explicit null) and a unified key with no struct
                # field cannot come back at all; count only the keys that carry data
                stored_keys_length = self.count_significant_keys(exchange, stored_output_dict, new_output_keys)
                new_keys_length = self.count_significant_keys(exchange, new_output_dict, stored_output_keys)
            self.assert_static_error(stored_keys_length == new_keys_length, 'output length mismatch', stored_output, new_output)
            # iterate over the keys
            for i in range(0, len(stored_output_keys)):
                key = stored_output_keys[i]
                if not (exchange.in_array(key, new_output_keys)):
                    if ((self.lang == 'C#') or (self.lang == 'GO')) and self.is_vacant_value(exchange, exchange.safe_value(stored_output, key)):
                        continue  # the struct has no field for it and it carries no data
                    self.assert_static_error(False, 'output key missing: ' + key, stored_output, new_output)
                if exchange.in_array(key, skip_keys):
                    continue  # the key must be present (asserted above), but its value is not compared
                stored_value = exchange.safe_value(stored_output, key)
                new_value = exchange.safe_value(new_output, key)
                # Recurse into the *inner* (non-try/catch) variant: the
                # wrapper's try/catch is only for top-level failure
                # reporting, and in the Rust port it transpiles to a
                # `catch_unwind` per node — setting that up at every one
                # of a result's thousands of nodes made `--responseTests`
                # take minutes. A failure still unwinds to the single
                # top-level wrapper.
                self.assert_new_and_stored_output_inner(exchange, skip_keys, new_value, stored_value, strict_type_check, key)
        elif (stored_output is not None) and (new_output is not None) and isinstance(stored_output, list) and (isinstance(new_output, list)):
            stored_array_length = len(stored_output)
            new_array_length = len(new_output)
            self.assert_static_error(stored_array_length == new_array_length, 'output length mismatch', stored_output, new_output)
            for i in range(0, len(stored_output)):
                stored_item = stored_output[i]
                new_item = new_output[i]
                self.assert_new_and_stored_output_inner(exchange, skip_keys, new_item, stored_item, strict_type_check)
        else:
            # built-in types like strings, numbers, booleans
            sanitized_new_output = None if (is_null_value(new_output)) else new_output  # we store undefined as nulls in the json file so we need to convert it back
            sanitized_stored_output = None if (is_null_value(stored_output)) else stored_output
            # a truthiness test here turns a real 0 / 0.0 / "" into "undefined", which a
            # typed core hits constantly (its Num fields are real doubles, so an unset
            # cost arrives as 0.0 rather than as a string). Test for undefined instead.
            new_output_string = str(sanitized_new_output) if (sanitized_new_output is not None) else 'undefined'
            stored_output_string = str(sanitized_stored_output) if (sanitized_stored_output is not None) else 'undefined'
            message_error = 'output value mismatch:' + new_output_string + ' != ' + stored_output_string
            if strict_type_check and (self.lang != 'C#'):
                # upon building the request we want strict type check to make sure all the types are correct
                # when comparing the response we want to allow some flexibility, because a 50.0 can be equal to 50 after saving it to the json file
                self.assert_static_error(sanitized_new_output == sanitized_stored_output, message_error, stored_output, new_output, asserting_key)
            else:
                is_computed_bool = (isinstance(sanitized_new_output, bool))
                is_stored_bool = (isinstance(sanitized_stored_output, bool))
                is_computed_string = (isinstance(sanitized_new_output, str))
                is_stored_string = (isinstance(sanitized_stored_output, str))
                is_computed_undefined = (sanitized_new_output is None)
                is_stored_undefined = (sanitized_stored_output is None)
                should_be_same = (is_computed_bool == is_stored_bool) and (is_computed_string == is_stored_string) and (is_computed_undefined == is_stored_undefined)
                if not should_be_same and ((self.lang == 'PY') or (self.lang == 'C#') or (self.lang == 'GO')) and not is_computed_bool and not is_stored_bool and not is_computed_undefined and not is_stored_undefined:
                    # python parses json numbers natively (arbitrary-precision ints), while fixtures
                    # captured under number-quoting store them as strings - compare numerically like C#/GO
                    # c#: a typed core returns the unified `Num` fields as a real double, whereas the
                    # fixture was captured through the untyped path and kept the venue's quoted string
                    # (cost "0.02" vs 0.02) - same value, different json spelling; go structs likewise
                    # pass the sanitized VALUES, not their string forms: C# renders a small
                    # double as "6.79E-05", which parseToNumeric cannot parse. And only the
                    # STRING side needs parsing - parseToNumeric round-trips a double through
                    # numberToString/decimal and drops its last significant digit, so a real
                    # 81003.30644700001 stopped matching the stored "81003.306447000009".
                    is_number = False
                    computed_numeric = sanitized_new_output
                    stored_numeric = sanitized_stored_output
                    try:
                        if is_computed_string:
                            computed_numeric = exchange.parse_to_numeric(sanitized_new_output)
                        if is_stored_string:
                            stored_numeric = exchange.parse_to_numeric(sanitized_stored_output)
                        is_number = True
                    except Exception as e:
                        is_number = False
                    if is_number:
                        self.assert_static_error(computed_numeric == stored_numeric, message_error, stored_output, new_output, asserting_key)
                        return True
                self.assert_static_error(should_be_same, 'output type mismatch', stored_output, new_output, asserting_key)
                is_boolean = is_computed_bool or is_stored_bool
                is_string = is_computed_string or is_stored_string
                is_undefined = is_computed_undefined or is_stored_undefined  # undefined is a perfetly valid value
                if is_boolean or is_string or is_undefined:
                    if (self.lang == 'C#') or (self.lang == 'GO'):
                        # tmp c# number comparsion
                        is_number = False
                        try:
                            exchange.parse_to_numeric(sanitized_new_output)
                            is_number = True
                        except Exception as e:
                            # if we can't parse it to number, then it's not a number
                            is_number = False
                        if is_number:
                            self.assert_static_error(exchange.parse_to_numeric(sanitized_new_output) == exchange.parse_to_numeric(sanitized_stored_output), message_error, stored_output, new_output, asserting_key)
                            return True
                        else:
                            self.assert_static_error(convert_ascii(new_output_string) == convert_ascii(stored_output_string), message_error, stored_output, new_output, asserting_key)
                            return True
                    else:
                        self.assert_static_error(convert_ascii(new_output_string) == convert_ascii(stored_output_string), message_error, stored_output, new_output, asserting_key)
                        return True
                elif self.lang == 'C#':
                    stringified_new_output = exchange.number_to_string(sanitized_new_output)
                    stringified_stored_output = exchange.number_to_string(sanitized_stored_output)
                    self.assert_static_error(str(stringified_new_output) == str(stringified_stored_output), message_error, stored_output, new_output, asserting_key)
                else:
                    numeric_new_output = exchange.parse_to_numeric(new_output_string)
                    numeric_stored_output = exchange.parse_to_numeric(stored_output_string)
                    self.assert_static_error(numeric_new_output == numeric_stored_output, message_error, stored_output, new_output, asserting_key)
        return True  # c# requ

    def assert_new_and_stored_output(self, exchange, skip_keys, new_output, stored_output, strict_type_check=True, asserting_key=None):
        res = True
        try:
            res = self.assert_new_and_stored_output_inner(exchange, skip_keys, new_output, stored_output, strict_type_check, asserting_key)
        except Exception as e:
            if self.info:
                error_message = self.var_to_string(new_output) + '(calculated)' + ' != ' + self.var_to_string(stored_output) + '(stored)'
                dump('[TEST_FAILURE_DETAIL]' + error_message)
            raise e
        return res

    def var_to_string(self, obj=None):
        new_string = None
        if obj is None:
            new_string = 'undefined'
        elif is_null_value(obj):
            new_string = 'null'
        else:
            new_string = json_stringify(obj)
        return new_string

    def assert_static_request_output(self, exchange, type, skip_keys, stored_url, request_url, stored_output, new_output, stored_output_str):
        if stored_url != request_url:
            # remove the host part from the url
            first_path = self.remove_hostnamefrom_url(stored_url)
            second_path = self.remove_hostnamefrom_url(request_url)
            self.assert_static_error(first_path == second_path, 'url mismatch', first_path, second_path)
        # body (aka storedOutput and newOutput) is not defined and information is in the url
        # example: "https://open-api.bingx.com/openApi/spot/v1/trade/order?quoteOrderQty=5&side=BUY&symbol=LTC-USDT&timestamp=1698777135343&type=MARKET&signature=d55a7e4f7f9dbe56c4004c9f3ab340869d3cb004e2f0b5b861e5fbd1762fd9a0
        if (stored_output is None) and (new_output is None):
            if (stored_url is not None) and (request_url is not None):
                stored_url_parts = stored_url.split('?')
                new_url_parts = request_url.split('?')
                stored_url_query = exchange.safe_string(stored_url_parts, 1)
                new_url_query = exchange.safe_string(new_url_parts, 1)
                if (stored_url_query is None) and (new_url_query is None):
                    # might be a get request without any query parameters
                    # example: https://api.gateio.ws/api/v4/delivery/usdt/positions
                    return True
                stored_url_params = self.urlencoded_to_dict(stored_url_query)
                new_url_params = self.urlencoded_to_dict(new_url_query)
                self.assert_new_and_stored_output(exchange, skip_keys, new_url_params, stored_url_params)
                return True
        new_output_val = None
        if new_output is not None:
            new_output_val = new_output
        if type == 'json' and (stored_output is not None) and (new_output is not None):
            if isinstance(stored_output, str):
                stored_output = json_parse(stored_output)
            if isinstance(new_output, str):
                new_output_val = json_parse(new_output)
        elif type == 'urlencoded' and (stored_output is not None) and (new_output is not None):
            stored_output = self.urlencoded_to_dict(stored_output_str)
            new_output_val = self.urlencoded_to_dict(new_output)
        elif type == 'both':
            if (stored_output_str is not None) and ((stored_output_str.startswith('{') is True) or (stored_output_str.startswith('[') is True)):
                stored_output = json_parse(stored_output)
                new_output_val = json_parse(new_output)
            else:
                stored_output = self.urlencoded_to_dict(stored_output_str)
                new_output_val = self.urlencoded_to_dict(new_output)
        self.assert_new_and_stored_output(exchange, skip_keys, new_output_val, stored_output)
        return True

    def assert_static_isolated_position(self, exchange, entry):
        if not exchange.is_dictionary(entry):
            return True
        margin_mode = exchange.safe_string(entry, 'marginMode')
        if margin_mode != 'isolated':
            return True
        side = exchange.safe_string(entry, 'side')
        entry_price = exchange.safe_number(entry, 'entryPrice')
        liquidation_price = exchange.safe_number(entry, 'liquidationPrice')
        contracts = exchange.safe_number(entry, 'contracts')
        contract_size = exchange.safe_number(entry, 'contractSize')
        maintenance_margin = exchange.safe_number(entry, 'maintenanceMargin')
        collateral = exchange.safe_number(entry, 'collateral')
        initial_margin = exchange.safe_number(entry, 'initialMargin')
        unrealized_pnl = exchange.safe_number(entry, 'unrealizedPnl')
        if (entry_price is not None) and (liquidation_price is not None) and (entry_price > 0) and (liquidation_price > 0):
            if side == 'long':
                self.assert_static_error(liquidation_price < entry_price, 'isolated long liquidationPrice should be less than entryPrice', entry_price, liquidation_price)
            elif side == 'short':
                self.assert_static_error(liquidation_price > entry_price, 'isolated short liquidationPrice should be greater than entryPrice', entry_price, liquidation_price)
        entry_margin = None
        if collateral is not None:
            if (unrealized_pnl is not None) and (collateral != initial_margin):
                entry_margin = collateral - unrealized_pnl
            else:
                entry_margin = collateral
        elif initial_margin is not None:
            entry_margin = initial_margin
        if (entry_margin is not None) and (entry_price is not None) and (liquidation_price is not None) and (contracts is not None) and (contract_size is not None) and (maintenance_margin is not None):
            if (entry_margin > 0) and (entry_price > 0) and (liquidation_price > 0) and (contracts > 0) and (contract_size > 0) and (maintenance_margin > 0):
                symbol = exchange.safe_string(entry, 'symbol')
                market = exchange.safe_dict(exchange.markets, symbol) if (symbol is not None) else None
                is_inverse = (market is not None) and exchange.safe_bool(market, 'inverse', False)
                price_diff = 0
                if is_inverse:
                    inv_entry = 1 / entry_price
                    inv_liq = 1 / liquidation_price
                    price_diff = (inv_entry - inv_liq) if (inv_entry > inv_liq) else (inv_liq - inv_entry)
                else:
                    price_diff = (entry_price - liquidation_price) if (entry_price > liquidation_price) else (liquidation_price - entry_price)
                loss_from_entry = price_diff * contracts * contract_size
                calculated_mm = entry_margin - loss_from_entry
                self.assert_static_error(calculated_mm > 0, 'isolated position remaining collateral at liquidationPrice should be greater than 0', maintenance_margin, calculated_mm)
                mm_diff = (calculated_mm - maintenance_margin) if (calculated_mm > maintenance_margin) else (maintenance_margin - calculated_mm)
                max_tolerance = entry_margin * 0.05
                self.assert_static_error(mm_diff <= max_tolerance, 'isolated position maintenanceMargin does not match remaining collateral at liquidationPrice', maintenance_margin, calculated_mm)
        return True

    def assert_static_isolated_positions(self, exchange, method, output):
        if (method == 'fetchPosition') or (method == 'fetchPositions') or (method == 'fetchPositionsForSymbol') or (method == 'fetchPositionsRisk'):
            if isinstance(output, list):
                output_length = len(output)
                for i in range(0, output_length):
                    self.assert_static_isolated_position(exchange, output[i])
            elif exchange.is_dictionary(output):
                self.assert_static_isolated_position(exchange, output)
        return True

    def assert_static_response_output(self, exchange, skip_keys, computed_result, stored_result):
        self.assert_new_and_stored_output(exchange, skip_keys, computed_result, stored_result, False)

    def sanitize_data_input(self, input):
        # remove nulls and replace with unefined instead
        if input is None:
            return None
        new_input = []
        for i in range(0, len(input)):
            current = input[i]
            if is_null_value(current):
                new_input.append(None)
            else:
                new_input.append(current)
        return new_input

    async def test_request_statically(self, exchange, method, data, type, skip_keys):
        output = None
        request_url = None
        if self.info:
            dump('[INFO] STATIC REQUEST TEST:', method, ':', data['description'])
        try:
            input_args = exchange.safe_list(data, 'input')
            if not is_sync():
                await call_exchange_method_dynamically(exchange, method, self.sanitize_data_input(input_args))
            else:
                call_exchange_method_dynamically_sync(exchange, method, self.sanitize_data_input(input_args))
        except Exception as e:
            if not (isinstance(e, InvalidProxySettings)):
                # if it's not a BadRequest, it means our request was not created succesfully
                # so we might have an error in the request creation
                raise e
            output = exchange.last_request_body
            request_url = exchange.last_request_url
        try:
            call_output = exchange.safe_value(data, 'output')
            call_output_str = exchange.safe_string(data, 'output')
            stored_url = exchange.safe_string(data, 'url')
            self.assert_static_request_output(exchange, type, skip_keys, stored_url, request_url, call_output, output, call_output_str)
            # optional per-test header pinning. only the keys the fixture lists are compared, so a
            # fixture can pin one auth header without freezing the whole header set. this is the
            # only cross-language assertion on header *names*, which the php transpiler can
            # silently corrupt when a header literal contains a local/parameter name of sign ()
            stored_headers = exchange.safe_dict(data, 'headers')
            if stored_headers is not None:
                sent_headers = exchange.last_request_headers if (exchange.last_request_headers is not None) else {}
                stored_header_keys = list(stored_headers.keys())
                for i in range(0, len(stored_header_keys)):
                    header_key = stored_header_keys[i]
                    stored_header_value = stored_headers[header_key]
                    sent_header_value = exchange.safe_string(sent_headers, header_key)
                    self.assert_static_error(sent_header_value == stored_header_value, 'header mismatch for ' + header_key, stored_header_value, sent_header_value)
        except Exception as e:
            self.request_tests_failed = True
            error_message = '[' + self.lang + '][STATIC_REQUEST]' + '[' + exchange.id + ']' + '[' + method + ']' + '[' + data['description'] + ']' + exception_message(e)
            dump('[TEST_FAILURE]' + error_message)
        return True

    async def test_response_statically(self, exchange, method, skip_keys, data):
        expected_result = exchange.safe_value(data, 'parsedResponse')
        # 'httpResponseByUrl' serves a body per url fragment for methods that call several
        # endpoints; the typed ports narrow each body to the shape its api leaf declares,
        # so one shared 'httpResponse' cannot cover two differently-shaped endpoints
        responses_by_url = exchange.safe_dict(data, 'httpResponseByUrl')
        mocked_exchange = exchange
        if responses_by_url is not None:
            mocked_exchange = set_fetch_response_by_url(exchange, responses_by_url)
        else:
            mocked_exchange = set_fetch_response(exchange, data['httpResponse'])
        if self.info:
            dump('[INFO] STATIC RESPONSE TEST:', method, ':', data['description'])
        try:
            input_args = exchange.safe_list(data, 'input')
            if not is_sync():
                unified_result = await call_exchange_method_dynamically(exchange, method, self.sanitize_data_input(input_args))
                self.assert_static_response_output(mocked_exchange, skip_keys, unified_result, expected_result)
                self.assert_static_isolated_positions(mocked_exchange, method, expected_result)
            else:
                unified_result_sync = call_exchange_method_dynamically_sync(exchange, method, self.sanitize_data_input(input_args))
                self.assert_static_response_output(mocked_exchange, skip_keys, unified_result_sync, expected_result)
                self.assert_static_isolated_positions(mocked_exchange, method, expected_result)
        except Exception as e:
            self.response_tests_failed = True
            error_message = '[' + self.lang + '][STATIC_RESPONSE]' + '[' + exchange.id + ']' + '[' + method + ']' + '[' + data['description'] + ']' + exception_message(e)
            dump('[TEST_FAILURE]' + error_message)
        set_fetch_response(exchange, None)  # reset state
        return True

    def ws_request_was_sent(self, exchange, url, id):
        sent_messages = get_ws_sent_messages(exchange, url)
        for i in range(0, len(sent_messages)):
            if exchange.safe_string(sent_messages[i], 'id') == id:
                return True
        return False

    async def inject_ws_messages(self, exchange, url, messages, sequential=False):
        # before every frame, wait until the watch flow is actually awaiting
        # something — a fixed head-start sleep is not enough on slow ci
        # runners and the frame's resolution would be dropped
        for i in range(0, len(messages)):
            waited = 0
            while not ws_client_has_pending_futures(exchange, url) and (waited < 5000):
                await exchange.sleep(50)
                waited = waited + 50
            # a reply frame must not arrive before its request was sent, or it is dropped
            frame_id = exchange.safe_string(messages[i], 'id')
            waited_sent = 0
            while (frame_id is not None) and not self.ws_request_was_sent(exchange, url, frame_id) and (waited_sent < 5000):
                await exchange.sleep(50)
                waited_sent = waited_sent + 50
            # a frame given as { "binary": "<base16>" } is replayed as a binary frame (e.g. SBE)
            frame = messages[i]
            binary_frame = exchange.safe_string(frame, 'binary')
            if binary_frame is not None:
                frame = exchange.base16_to_binary(binary_frame)
            inject_ws_message(exchange, url, frame)
            # threaded runtimes resolve futures on another thread — wait for
            # the consumed frame to settle so the pending check above does not
            # observe a stale future and burn the next frame early; frames
            # that resolve nothing (e.g. subscribe acks) fall through on the
            # timeout
            settled = 0
            while ws_client_has_pending_futures(exchange, url) and (settled < 500):
                await exchange.sleep(20)
                settled = settled + 20
        await exchange.sleep(50)
        if sequential:
            # a watch call of a sequence can register its future after every
            # frame was already consumed — keep rejecting until the watch side
            # reports completion (the rejections force it to finish). the time
            # bound is a backstop for threaded runtimes where this task can be
            # executed inline on a stack that blocks the watch side (forkjoin
            # work stealing): give up eventually so the stack unwinds instead
            # of deadlocking
            waited_done = 0
            while not is_ws_test_completed(exchange, url) and (waited_done < 30000):
                reject_pending_ws_futures(exchange, url)
                await exchange.sleep(50)
                waited_done = waited_done + 50
        # reject anything still pending so a wrong fixture fails fast
        # instead of hanging the test run forever
        reject_pending_ws_futures(exchange, url)
        return True  # c# methods used with promiseAll need to return something

    async def watch_and_assert_sequence(self, exchange, url, method, input, skip_keys, expected_results):
        # await the watch method once per expected result: each injected frame
        # resolves the pending future, so successive awaits observe the
        # successive states (e.g. an order going from open to closed)
        try:
            for i in range(0, len(expected_results)):
                result = await call_exchange_method_dynamically(exchange, method, input)
                # ws structures can be live typed objects (e.g. orderbooks) in some
                # runtimes — roundtrip through json so the deep-compare sees plain
                # dicts in every language
                unified_result = json_parse(json_stringify(result))
                self.assert_static_response_output(exchange, skip_keys, unified_result, expected_results[i])
        except Exception as e:
            # let the injector's rejection loop exit before the caller reports
            # — the explicit try/catch also keeps the java transpilation
            # compilable (checked exceptions)
            mark_ws_test_completed(exchange, url)
            raise e
        mark_ws_test_completed(exchange, url)
        return True  # c# methods used with promiseAll need to return something

    def assert_ws_sent_messages(self, exchange, url, data):
        # the ws analog of the static request tests: assert the frames the
        # watch method sent over the mocked transport (subscribe requests etc)
        expected_sent = exchange.safe_list(data, 'sentMessages')
        if expected_sent is None:
            return
        # ids/signatures/timestamps inside outgoing frames can be volatile —
        # exclude them per entry without touching the response skipKeys
        sent_skip_keys = exchange.safe_list(data, 'sentSkipKeys', [])
        sent_messages = get_ws_sent_messages(exchange, url)
        sent_length = len(sent_messages)
        expected_length = len(expected_sent)
        assert sent_length == expected_length, 'sent ws messages count mismatch: sent ' + str(sent_length) + ', expected ' + str(expected_length) + ' ' + json_stringify(sent_messages)
        for i in range(0, expected_length):
            unified_sent = json_parse(json_stringify(sent_messages[i]))
            self.assert_static_response_output(exchange, sent_skip_keys, unified_sent, expected_sent[i])

    async def test_ws_statically(self, exchange, method, skip_keys, data):
        url = exchange.safe_string(data, 'url')
        setup_ws_mock_transport(exchange, url)
        http_response = exchange.safe_value(data, 'httpResponse')
        if http_response is not None:
            # some watch methods fetch a rest snapshot (e.g. watchOrderBook)
            set_fetch_response(exchange, http_response)
        if self.info:
            dump('[INFO] STATIC WS TEST:', method, ':', data['description'])
        try:
            messages = exchange.safe_list(data, 'messages', [])
            input = self.sanitize_data_input(exchange.safe_list(data, 'input'))
            expected_results = exchange.safe_list(data, 'parsedResponses')
            if expected_results is not None:
                # 'parsedResponses' asserts one result per successive watch
                # resolution (e.g. an order going from open to closed)
                # start the injector before the watch side: it must never sit
                # queued while the watch chain blocks on a join — a forkjoin
                # worker could execute it inline on the blocked stack and the
                # rejection loop would then wait on the very watch side it is
                # buried on top of
                promises = [
                    self.inject_ws_messages(exchange, url, messages, True),
                    self.watch_and_assert_sequence(exchange, url, method, input, skip_keys, expected_results),
                ]
                await asyncio.gather(*promises)
                self.assert_ws_sent_messages(exchange, url, data)
            else:
                # 'parsedResponse' asserts the final state after every frame
                # was replayed — live structures like orderbooks keep updating
                # after the first resolution, so serialize only at the end
                promises = [
                    call_exchange_method_dynamically(exchange, method, input),
                    self.inject_ws_messages(exchange, url, messages),
                ]
                results = await asyncio.gather(*promises)
                unified_result = json_parse(json_stringify(results[0]))
                self.assert_static_response_output(exchange, skip_keys, unified_result, data['parsedResponse'])
                self.assert_ws_sent_messages(exchange, url, data)
        except Exception as e:
            self.static_ws_tests_failed = True
            error_message = '[' + self.lang + '][STATIC_WS]' + '[' + exchange.id + ']' + '[' + method + ']' + '[' + data['description'] + ']' + exception_message(e)
            dump('[TEST_FAILURE]' + error_message)
        set_fetch_response(exchange, None)  # reset state
        return True

    async def test_exchange_ws_statically(self, exchange_name, exchange_data, test_name=None):
        exchange = self.init_offline_exchange(exchange_name, True)
        global_options = exchange.safe_dict(exchange_data, 'options', {})
        methods = exchange.safe_dict(exchange_data, 'methods', {})
        methods_names = list(methods.keys())
        for i in range(0, len(methods_names)):
            method = methods_names[i]
            results = exchange.safe_list(methods, method, [])
            for j in range(0, len(results)):
                result = exchange.safe_dict(results, j, {})
                description = result['description']
                if (test_name is not None) and (test_name != description):
                    continue
                # a fresh exchange per entry: ws caches (trades, orderbooks,
                # ohlcvs) and request-id counters survive between watch calls
                # and would leak state across entries otherwise
                exchange = self.init_offline_exchange(exchange_name, True)
                is_disabled = exchange.safe_bool(result, 'disabled', False)
                if is_disabled:
                    continue
                disabled_string = exchange.safe_string(result, 'disabled', '')
                if disabled_string != '':
                    continue
                is_disabled_c_sharp = exchange.safe_string(result, 'disabledCS')
                if (is_disabled_c_sharp is not None) and (self.lang == 'C#'):
                    continue
                is_disabled_go = exchange.safe_string(result, 'disabledGO')
                if (is_disabled_go is not None) and (self.lang == 'GO'):
                    continue
                is_disabled_java = exchange.safe_string(result, 'disabledJava')
                if (is_disabled_java is not None) and (self.lang == 'java'):
                    continue
                is_disabled_php = exchange.safe_string(result, 'disabledPHP')
                if (is_disabled_php is not None) and (self.lang == 'PHP'):
                    continue
                is_disabled_rust = exchange.safe_string(result, 'disabledRS')
                if (is_disabled_rust is not None) and (self.lang == 'RUST'):
                    continue
                exchange.extend_exchange_options(global_options)
                test_exchange_options = exchange.safe_value(result, 'options', {})
                exchange.extend_exchange_options(test_exchange_options)
                api_key = exchange.safe_string(result, 'apiKey')
                if not exchange.is_empty_string(api_key):
                    exchange.apiKey = str((api_key))
                secret = exchange.safe_string(result, 'secret')
                if not exchange.is_empty_string(secret):
                    exchange.secret = str((secret))
                skip_keys = self.effective_skip_keys(exchange, exchange_data, result)
                await self.test_ws_statically(exchange, method, skip_keys, result)
                if not is_sync():
                    await close(exchange)
        return True  # in c# methods that will be used with promiseAll need to return something

    def init_offline_exchange(self, exchange_name, is_ws=False):
        # prediction exchanges load their outcome markets from an event -> markets -> outcomes
        # fixture (static/events/<id>.json) instead of the markets/currencies fixtures. this is the
        # standard prediction path (kalshi/limitless/myriad/polymarket/hyperliquid all ship one) and
        # is required for ids present in both namespaces (e.g. hyperliquid), whose markets/<id>.json
        # holds the crypto markets. when a fixture is present, skip markets/currencies entirely so
        # setMarkets rebuilds cleanly from the outcome markets
        prediction_events = None
        if self.prediction_tests:
            prediction_events = self.load_events_from_file(exchange_name)
        markets = None
        currencies = None
        if prediction_events is None:
            markets = self.load_markets_from_file(exchange_name)
            currencies = self.load_currencies_from_file(exchange_name)
        wasm_exec_path = None
        library_path = None
        # const wasmExecPath = getRootDir () + '/src/test/static/binaries/wasm_exec.js';
        # const ligherWasmPath = getRootDir () + 'ts/src/test/static/binaries/lighter-signer.wasm';
        # const binaryPath = getRootDir () + '/ts/src/test/static/binaries/lighter-signer-linux-amd64.so';
        # const librarypath = (this.lang === 'JS') ? ligherWasmPath : binaryPath;
        base_path = get_root_dir() + 'ts/src/test/static/binaries/'
        if exchange_name == 'lighter':
            if self.lang == 'JS':
                wasm_exec_path = base_path + 'wasm_exec.js'
                library_path = base_path + 'lighter-signer.wasm'
            elif is_windows():
                library_path = base_path + 'lighter-signer-windows-amd64.dll'
            elif is_linux():
                if is_amd64():
                    library_path = base_path + 'lighter-signer-linux-amd64.so'
                else:
                    library_path = base_path + 'lighter-signer-linux-arm64.so'
            elif is_amd64():
                library_path = base_path + 'lighter-signer-darwin-x86.dylib'
            else:
                library_path = base_path + 'lighter-signer-darwin-arm64.dylib'
        options = {
            'markets': markets,
            'currencies': currencies,
            'enableRateLimit': False,
            'rateLimit': 1,
            # we add "proxy" 2 times to intentionally trigger InvalidProxySettings
            'httpProxy': 'http://fake:8080',
            'httpsProxy': 'http://fake:8080',
            'apiKey': 'key',
            'secret': 'secretsecret',
            'password': 'password',
            'walletAddress': 'wallet',
            'privateKey': '0xff3bdd43534543d421f05aec535965b5050ad6ac15345435345435453495e771',
            'uid': 'uid',
            'token': 'token',
            'login': 'login',
            'accountId': '12345',
            'accounts': [
                {
                    'id': 'myAccount',
                    'code': 'USDT',
                },
                {
                    'id': 'myAccount',
                    'code': 'USDC',
                },
            ],
            'options': {
                'enableUnifiedAccount': True,
                'enableUnifiedMargin': False,
                'accessToken': 'token',
                'expires': 999999999999999,
                'leverageBrackets': {},
                'libraryPath': library_path,
                'wasmExecPath': wasm_exec_path,
            },
        }
        if exchange_name == 'grvt':
            options['apiKey'] = ''
            options['secret'] = ''
        if exchange_name == 'backpack':
            # Ed25519 requires a base64-encoded 32-byte seed, not the generic dummy secret.
            options['secret'] = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
        exchange = init_exchange(exchange_name, options, is_ws)
        if currencies is not None:
            exchange.currencies = currencies
        # rebuild this.markets from the events' nested markets (event -> markets -> outcomes) so
        # outcome-addressed methods (fetchOrderBook/fetchTrades/createOrder/...) resolve offline
        if prediction_events is not None:
            event_markets = []
            for i in range(0, len(prediction_events)):
                ev_markets = exchange.safe_list(prediction_events[i], 'markets', [])
                for j in range(0, len(ev_markets)):
                    ev_market = ev_markets[j]
                    # every market row must carry the unified market handle (PredictionMarket
                    # declares it required) — enforce it on the fixtures so a venue that stops
                    # setting it fails offline, not just in live tests. 'symbol' is deprecated
                    # on prediction structures and must be absent
                    assert exchange.safe_string(ev_market, 'market') is not None, exchange_name + ' static events fixture: market row missing the unified market handle'
                    assert exchange.safe_string(ev_market, 'symbol') is None, exchange_name + ' static events fixture: market row must not carry the deprecated symbol key'
                    event_markets.append(ev_market)
            if len(event_markets) > 0:
                exchange.set_markets(event_markets)
        # not working in python if assigned  in the config dict
        return exchange

    async def test_exchange_request_statically(self, exchange_name, exchange_data, test_name=None):
        # instantiate the exchange and make sure that we sink the requests to avoid an actual request
        exchange = self.init_offline_exchange(exchange_name)
        global_options = exchange.safe_dict(exchange_data, 'options', {})
        # read apiKey/secret from the test file
        api_key = exchange.safe_string(exchange_data, 'apiKey')
        if not exchange.is_empty_string(api_key):
            # c# to string requirement
            exchange.apiKey = str((api_key))
        secret = exchange.safe_string(exchange_data, 'secret')
        if not exchange.is_empty_string(secret):
            # c# to string requirement
            exchange.secret = str((secret))
        private_key = exchange.safe_string(exchange_data, 'privateKey')
        if not exchange.is_empty_string(private_key):
            # c# to string requirement
            exchange.privateKey = str((private_key))
        wallet_address = exchange.safe_string(exchange_data, 'walletAddress')
        if not exchange.is_empty_string(wallet_address):
            # c# to string requirement
            exchange.walletAddress = str((wallet_address))
        accounts = exchange.safe_list(exchange_data, 'accounts')
        if accounts is not None and accounts is not None:
            # the field is a List<object>: assign the call, not the untyped local
            exchange.accounts = exchange.safe_list(exchange_data, 'accounts')
        # exchange.options = exchange.deepExtend (exchange.options, globalOptions); // custom options to be used in the tests
        exchange.extend_exchange_options(global_options)
        methods = exchange.safe_dict(exchange_data, 'methods', {})
        methods_names = list(methods.keys())
        for i in range(0, len(methods_names)):
            method = methods_names[i]
            results = exchange.safe_list(methods, method, [])
            for j in range(0, len(results)):
                result = exchange.safe_dict(results, j, {})
                old_exchange_options = exchange.options  # snapshot options;
                test_exchange_options = exchange.safe_value(result, 'options', {})
                # exchange.options = exchange.deepExtend (oldExchangeOptions, testExchangeOptions); // custom options to be used in the tests
                exchange.extend_exchange_options(exchange.deep_extend(old_exchange_options, test_exchange_options))
                description = exchange.safe_value(result, 'description')
                if (test_name is not None) and (test_name != description):
                    continue
                is_disabled = exchange.safe_bool(result, 'disabled', False)
                if is_disabled:
                    continue
                disabled_string = exchange.safe_string(result, 'disabled', '')
                if disabled_string != '':
                    continue
                is_disabled_c_sharp = exchange.safe_bool(result, 'disabledCS', False)
                if (is_disabled_c_sharp) and (self.lang == 'C#'):
                    continue
                is_disabled_go = exchange.safe_bool(result, 'disabledGO', False)
                if (is_disabled_go) and (self.lang == 'GO'):
                    continue
                is_disabled_rust = exchange.safe_bool(result, 'disabledRS', False)
                if is_disabled_rust and (self.lang == 'RUST'):
                    continue
                is_disabled_java = exchange.safe_bool(result, 'disabledJava', False)
                if (is_disabled_java) and (self.lang == 'java'):
                    continue
                type = exchange.safe_string(exchange_data, 'outputType')
                skip_keys = self.effective_skip_keys(exchange, exchange_data, result)
                await self.test_request_statically(exchange, method, result, type, skip_keys)
                # reset options
                exchange.options = exchange.convert_to_safe_dictionary(exchange.deep_extend(old_exchange_options, {}))
        if not is_sync():
            await close(exchange)
        return True  # in c# methods that will be used with promiseAll need to return something

    async def test_exchange_response_statically(self, exchange_name, exchange_data, test_name=None):
        exchange = self.init_offline_exchange(exchange_name)
        # read apiKey/secret from the test file
        api_key = exchange.safe_string(exchange_data, 'apiKey')
        if not exchange.is_empty_string(api_key):
            # c# to string requirement
            exchange.apiKey = str((api_key))
        secret = exchange.safe_string(exchange_data, 'secret')
        if not exchange.is_empty_string(secret):
            # c# to string requirement
            exchange.secret = str((secret))
        private_key = exchange.safe_string(exchange_data, 'privateKey')
        if not exchange.is_empty_string(private_key):
            # c# to string requirement
            exchange.privateKey = str((private_key))
        wallet_address = exchange.safe_string(exchange_data, 'walletAddress')
        if not exchange.is_empty_string(wallet_address):
            # c# to string requirement
            exchange.walletAddress = str((wallet_address))
        methods = exchange.safe_dict(exchange_data, 'methods', {})
        options = exchange.safe_value(exchange_data, 'options', {})
        # exchange.options = exchange.deepExtend (exchange.options, options); // custom options to be used in the tests
        exchange.extend_exchange_options(options)
        methods_names = list(methods.keys())
        for i in range(0, len(methods_names)):
            method = methods_names[i]
            results = exchange.safe_list(methods, method, [])
            for j in range(0, len(results)):
                result = exchange.safe_dict(results, j, {})
                description = exchange.safe_value(result, 'description')
                old_exchange_options = exchange.options  # snapshot options;
                test_exchange_options = exchange.safe_value(result, 'options', {})
                # exchange.options = exchange.deepExtend (oldExchangeOptions, testExchangeOptions); // custom options to be used in the tests
                exchange.extend_exchange_options(exchange.deep_extend(old_exchange_options, test_exchange_options))
                is_disabled = exchange.safe_bool(result, 'disabled', False)
                if is_disabled:
                    continue
                is_disabled_c_sharp = exchange.safe_bool(result, 'disabledCS', False)
                if (is_disabled_c_sharp) and (self.lang == 'C#'):
                    continue
                is_disabled_php = exchange.safe_bool(result, 'disabledPHP', False)
                if (is_disabled_php) and (self.lang == 'PHP'):
                    continue
                if (test_name is not None) and (test_name != description):
                    continue
                is_disabled_go = exchange.safe_bool(result, 'disabledGO', False)
                if (is_disabled_go) and (self.lang == 'GO'):
                    continue
                is_disabled_rust = exchange.safe_bool(result, 'disabledRS', False)
                if is_disabled_rust and (self.lang == 'RUST'):
                    continue
                is_disabled_java = exchange.safe_bool(result, 'disabledJava', False)
                if (is_disabled_java) and (self.lang == 'java'):
                    continue
                skip_keys = self.effective_skip_keys(exchange, exchange_data, result)
                await self.test_response_statically(exchange, method, skip_keys, result)
                # reset options
                # exchange.options = exchange.deepExtend (oldExchangeOptions, {});
                exchange.extend_exchange_options(exchange.deep_extend(old_exchange_options, {}))
        if not is_sync():
            await close(exchange)
        return True  # in c# methods that will be used with promiseAll need to return something

    def get_number_of_tests_from_exchange(self, exchange, exchange_data, test_name=None):
        if test_name is not None:
            return 1
        sum = 0
        methods = exchange.safe_dict(exchange_data, 'methods', {})
        methods_names = list(methods.keys())
        for i in range(0, len(methods_names)):
            method = methods_names[i]
            results = exchange.safe_list(methods, method, [])
            results_length = len(results)
            sum = exchange.sum(sum, results_length)
        return sum

    def check_if_exchange_is_disabled(self, exchange_name, exchange_data):
        exchange = init_exchange('Exchange', {})
        # prediction-market exchanges exist only in the async namespaces in python/php,
        # so their fixtures declare asyncOnly and the sync harness skips them
        is_async_only = exchange.safe_bool(exchange_data, 'asyncOnly', False)
        if (is_async_only) and is_sync():
            dump('[TEST_WARNING] Exchange ' + exchange_name + ' is async-only, skipped by the sync test harness')
            return True
        is_disabled_py = exchange.safe_bool(exchange_data, 'disabledPy', False)
        if (is_disabled_py) and (self.lang == 'PY'):
            dump('[TEST_WARNING] Exchange ' + exchange_name + ' is disabled in python')
            return True
        is_disabled_php = exchange.safe_bool(exchange_data, 'disabledPHP', False)
        if (is_disabled_php) and (self.lang == 'PHP'):
            dump('[TEST_WARNING] Exchange ' + exchange_name + ' is disabled in php')
            return True
        is_disabled_c_sharp = exchange.safe_bool(exchange_data, 'disabledCS', False)
        if (is_disabled_c_sharp) and (self.lang == 'C#'):
            dump('[TEST_WARNING] Exchange ' + exchange_name + ' is disabled in c#')
            return True
        is_disabled_go = exchange.safe_bool(exchange_data, 'disabledGO', False)
        if (is_disabled_go) and (self.lang == 'GO'):
            dump('[TEST_WARNING] Exchange ' + exchange_name + ' is disabled in go')
            return True
        is_disabled_rust = exchange.safe_bool(exchange_data, 'disabledRS', False)
        if is_disabled_rust and (self.lang == 'RUST'):
            dump('[TEST_WARNING] Exchange ' + exchange_name + ' is disabled in rust')
            return True
        is_disabled_java = exchange.safe_bool(exchange_data, 'disabledJava', False)
        if (is_disabled_java) and (self.lang == 'java'):
            dump('[TEST_WARNING] Exchange ' + exchange_name + ' is disabled in java')
            return True
        return False

    async def run_static_request_tests(self, target_exchange=None, test_name=None):
        await self.run_static_tests('request', target_exchange, test_name)
        return True

    async def run_static_tests(self, type, target_exchange=None, test_name=None):
        # prediction-market exchanges keep their fixtures under static/<type>/prediction/ and are
        # run separately via the --prediction flag (npm run request-ts-prediction / response-ts-prediction)
        folder = get_root_dir() + './ts/src/test/static/' + type + '/'
        if self.prediction_tests:
            folder = folder + 'prediction/'
        static_data = self.load_static_data(folder, target_exchange)
        if static_data is None:
            return True
        exchanges = list(static_data.keys())
        exchange = init_exchange('Exchange', {})  # tmp to do the calculations until we have the ast-transpiler transpiling this code
        promises = []
        sum = 0
        if target_exchange is not None and target_exchange != '':
            dump('[INFO:MAIN] Exchange to test: ' + target_exchange)
        if test_name is not None and test_name != '':
            dump('[INFO:MAIN] Testing only: ' + test_name)
        for i in range(0, len(exchanges)):
            exchange_name = exchanges[i]
            exchange_data = static_data[exchange_name]
            disabled = self.check_if_exchange_is_disabled(exchange_name, exchange_data)
            if disabled:
                continue
            number_of_tests = self.get_number_of_tests_from_exchange(exchange, exchange_data, test_name)
            sum = exchange.sum(sum, number_of_tests)
            if type == 'request':
                promises.append(self.test_exchange_request_statically(exchange_name, exchange_data, test_name))
            elif type == 'ws':
                promises.append(self.test_exchange_ws_statically(exchange_name, exchange_data, test_name))
            else:
                promises.append(self.test_exchange_response_statically(exchange_name, exchange_data, test_name))
        try:
            await asyncio.gather(*promises)
        except Exception as e:
            if type == 'request':
                self.request_tests_failed = True
            elif type == 'ws':
                self.static_ws_tests_failed = True
            else:
                self.response_tests_failed = True
            error_message = '[' + self.lang + '][STATIC_REQUEST]' + exception_message(e)
            dump('[TEST_FAILURE]' + error_message)
        if self.request_tests_failed or self.response_tests_failed or self.static_ws_tests_failed:
            exit_script(1)
        else:
            prefix = '[SYNC]' if (is_sync()) else ''
            success_message = '[' + self.lang + ']' + prefix + '[TEST_SUCCESS] ' + str(sum) + ' static ' + type + ' tests passed.'
            dump('[INFO]' + success_message)
        return True  # required in c#

    async def run_static_response_tests(self, exchange_name=None, test=None):
        #  -----------------------------------------------------------------------------
        #  --- Init of mockResponses tests functions------------------------------------
        #  -----------------------------------------------------------------------------
        await self.run_static_tests('response', exchange_name, test)
        return True

    async def run_static_ws_tests(self, exchange_name=None, test=None):
        #  -----------------------------------------------------------------------------
        #  --- static ws tests: replay canned frames into the ws message handlers ------
        #  -----------------------------------------------------------------------------
        if is_sync():
            # watch methods are async-only, there is nothing to test in the
            # synchronous python/php flavours
            return True
        await self.run_static_tests('ws', exchange_name, test)
        return True

    async def run_broker_id_tests(self):
        #  -----------------------------------------------------------------------------
        #  --- Init of brokerId tests functions-----------------------------------------
        #  -----------------------------------------------------------------------------
        promises = [
            self.test_binance(),
            self.test_okx(),
            self.test_cryptocom(),
            self.test_bybit(),
            self.test_kucoin(),
            self.test_kucoinfutures(),
            self.test_bitget(),
            self.test_mexc(),
            self.test_htx(),
            self.test_woo(),
            self.test_bingx(),
            self.test_phemex(),
            self.test_blofin(),
            self.test_hyperliquid(),
            self.test_coinbaseinternational(),
            self.test_coinbase_advanced(),
            self.test_woofi_pro(),
            self.test_xt(),
            self.test_paradex(),
            self.test_hashkey(),
            self.test_cryptomus(),
            self.test_derive(),
            self.test_mode_trade(),
            self.test_backpack(),
            self.test_toobit(),
            self.test_weex(),
            self.test_foxbit(),
            self.test_bithumb(),
            self.test_extended(),
            self.test_bit2me(),
        ]
        await asyncio.gather(*promises)
        success_message = '[' + self.lang + '][TEST_SUCCESS] brokerId tests passed.'
        dump('[INFO]' + success_message)
        exit_script(0)
        return True

    async def test_bit2me(self):
        exchange = self.init_offline_exchange('bit2me')
        id = 'CCXT'
        await exchange.load_markets()
        assert exchange.options['brokerId'] == id, 'bit2me - brokerId not in options'
        request = {}
        try:
            await exchange.create_order('BTC/USDC', 'limit', 'buy', 0.0001, 36000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        client_order_id = request['clientOrderId']
        assert client_order_id.startswith(id + '-'), 'bit2me - clientOrderId: ' + client_order_id + ' does not start with the broker id ' + id
        try:
            await exchange.create_order('BTC/USDC', 'limit', 'buy', 0.0001, 36000, {
                'clientOrderId': 'my-order',
            })
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        custom_client_order_id = request['clientOrderId']
        assert custom_client_order_id == 'my-order', 'bit2me - custom clientOrderId: ' + custom_client_order_id + ' should be sent as given, the broker id is only added when none is provided'
        if not is_sync():
            await close(exchange)
        return True

    async def test_binance(self):
        exchange = self.init_offline_exchange('binance')
        spot_id = 'x-TKT5PX2F'
        swap_id = 'x-cvBPrNm9'
        inverse_swap_id = 'x-xcKtGhcu'
        spot_order_request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            spot_order_request = self.urlencoded_to_dict(exchange.last_request_body)
        client_order_id = spot_order_request['newClientOrderId']
        assert client_order_id.startswith(spot_id) is True, 'binance - spot clientOrderId: ' + client_order_id + ' does not start with spotId' + spot_id
        swap_order_request = {}
        try:
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            swap_order_request = self.urlencoded_to_dict(exchange.last_request_body)
        swap_inverse_order_request = {}
        try:
            await exchange.create_order('BTC/USD:BTC', 'limit', 'buy', 1, 20000)
        except Exception as e:
            swap_inverse_order_request = self.urlencoded_to_dict(exchange.last_request_body)
        # linear swap
        client_order_id_swap = swap_order_request['newClientOrderId']
        assert client_order_id_swap.startswith(swap_id) is True, 'binance - swap clientOrderId: ' + client_order_id_swap + ' does not start with swapId' + swap_id
        # inverse swap
        client_order_id_inverse = swap_inverse_order_request['newClientOrderId']
        assert client_order_id_inverse.startswith(inverse_swap_id) is True, 'binance - swap clientOrderIdInverse: ' + client_order_id_inverse + ' does not start with swapId' + inverse_swap_id
        # defaultType swap routes spot-style symbols by defaultSubType: unset or linear -> USDⓈ-M, inverse -> COIN-M
        exchange.extend_exchange_options({
            'defaultType': 'swap',
        })
        swap_no_sub_type_request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            swap_no_sub_type_request = self.urlencoded_to_dict(exchange.last_request_body)
        swap_no_sub_type_id = swap_no_sub_type_request['newClientOrderId']
        assert swap_no_sub_type_id.startswith(swap_id) is True, 'binance - defaultType swap without subType clientOrderId: ' + swap_no_sub_type_id + ' does not start with swapId' + swap_id
        exchange.extend_exchange_options({
            'defaultSubType': 'linear',
        })
        swap_linear_request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            swap_linear_request = self.urlencoded_to_dict(exchange.last_request_body)
        swap_linear_id = swap_linear_request['newClientOrderId']
        assert swap_linear_id.startswith(swap_id) is True, 'binance - defaultType swap linear clientOrderId: ' + swap_linear_id + ' does not start with swapId' + swap_id
        exchange.extend_exchange_options({
            'defaultSubType': 'inverse',
        })
        swap_inverse_request = {}
        try:
            await exchange.create_order('BTC/USD', 'limit', 'buy', 1, 20000)
        except Exception as e:
            swap_inverse_request = self.urlencoded_to_dict(exchange.last_request_body)
        swap_inverse_id = swap_inverse_request['newClientOrderId']
        assert swap_inverse_id.startswith(inverse_swap_id) is True, 'binance - defaultType swap inverse clientOrderId: ' + swap_inverse_id + ' does not start with inverseSwapId' + inverse_swap_id
        exchange.extend_exchange_options({
            'defaultType': 'spot',
        })
        exchange.extend_exchange_options({
            'defaultSubType': 'linear',
        })
        # linear swap conditional order
        swap_algo_order_request = {}
        try:
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 0.002, 102000, {
                'triggerPrice': 101000,
            })
        except Exception as e:
            swap_algo_order_request = self.urlencoded_to_dict(exchange.last_request_body)
        client_algo_id_swap = swap_algo_order_request['clientAlgoId']
        assert client_algo_id_swap is not None, 'binance - swap conditional order must send clientAlgoId'
        assert client_algo_id_swap.startswith(swap_id) is True, 'binance - swap clientAlgoId: ' + client_algo_id_swap + ' does not start with swapId' + swap_id
        # inverse swap conditional order
        inverse_algo_order_request = {}
        try:
            await exchange.create_order('BTC/USD:BTC', 'limit', 'buy', 1, 20000, {
                'triggerPrice': 21000,
            })
        except Exception as e:
            inverse_algo_order_request = self.urlencoded_to_dict(exchange.last_request_body)
        client_algo_id_inverse = inverse_algo_order_request['clientAlgoId']
        assert client_algo_id_inverse is not None, 'binance - inverse swap conditional order must send clientAlgoId'
        assert client_algo_id_inverse.startswith(inverse_swap_id) is True, 'binance - inverse swap clientAlgoId: ' + client_algo_id_inverse + ' does not start with inverseSwapId' + inverse_swap_id
        create_orders_request = {}
        try:
            orders = [
                {
                    'symbol': 'BTC/USDT:USDT',
                    'type': 'limit',
                    'side': 'sell',
                    'amount': 1,
                    'price': 100000,
                },
                {
                    'symbol': 'BTC/USDT:USDT',
                    'type': 'market',
                    'side': 'buy',
                    'amount': 1,
                },
            ]
            await exchange.create_orders(orders)
        except Exception as e:
            create_orders_request = self.urlencoded_to_dict(exchange.last_request_body)
        batch_orders = exchange.safe_list(create_orders_request, 'batchOrders', [])
        for i in range(0, len(batch_orders)):
            current = exchange.safe_dict(batch_orders, i, {})
            current_client_order_id = current['newClientOrderId']
            assert current_client_order_id.startswith(swap_id) is True, 'binance createOrders - clientOrderId: ' + current_client_order_id + ' does not start with swapId' + swap_id
        # linear conditional orders cannot be batched
        linear_conditional_batch_not_supported = False
        try:
            linear_conditional_orders = [
                {
                    'symbol': 'BTC/USDT:USDT',
                    'type': 'limit',
                    'side': 'buy',
                    'amount': 1,
                    'price': 20000,
                    'params': {
                        'triggerPrice': 21000,
                    },
                },
            ]
            await exchange.create_orders(linear_conditional_orders)
        except Exception as e:
            linear_conditional_batch_not_supported = (isinstance(e, NotSupported))
        assert linear_conditional_batch_not_supported, 'binance createOrders - linear conditional order must throw NotSupported'
        # inverse conditional orders are batched in the regular (non-algo) format
        inverse_conditional_batch_request = {}
        inverse_conditional_batch_not_supported = False
        try:
            inverse_conditional_orders = [
                {
                    'symbol': 'BTC/USD:BTC',
                    'type': 'limit',
                    'side': 'buy',
                    'amount': 1,
                    'price': 20000,
                    'params': {
                        'triggerPrice': 21000,
                    },
                },
            ]
            await exchange.create_orders(inverse_conditional_orders)
        except Exception as e:
            inverse_conditional_batch_not_supported = (isinstance(e, NotSupported))
            inverse_conditional_batch_request = self.urlencoded_to_dict(exchange.last_request_body)
        assert not inverse_conditional_batch_not_supported, 'binance createOrders - inverse conditional order must not throw NotSupported'
        inverse_conditional_batch_orders = exchange.safe_list(inverse_conditional_batch_request, 'batchOrders', [])
        inverse_conditional_batch_order = exchange.safe_dict(inverse_conditional_batch_orders, 0, {})
        inverse_conditional_client_order_id = exchange.safe_string(inverse_conditional_batch_order, 'newClientOrderId')
        assert inverse_conditional_client_order_id is not None, 'binance createOrders - inverse conditional order must send newClientOrderId'
        assert inverse_conditional_client_order_id.startswith(inverse_swap_id), 'binance createOrders - inverse conditional clientOrderId: ' + inverse_conditional_client_order_id + ' does not start with inverseSwapId' + inverse_swap_id
        # quarterly futures use the prefix of their fapi/dapi side, not the inverse one
        linear_future_order_request = {}
        try:
            await exchange.create_order('ETH/USDT:USDT-261225', 'limit', 'buy', 1, 2000)
        except Exception as e:
            linear_future_order_request = self.urlencoded_to_dict(exchange.last_request_body)
        client_order_id_linear_future = linear_future_order_request['newClientOrderId']
        assert client_order_id_linear_future.startswith(swap_id) is True, 'binance - linear future clientOrderId: ' + client_order_id_linear_future + ' does not start with swapId' + swap_id
        inverse_future_order_request = {}
        try:
            await exchange.create_order('ETH/USD:ETH-261225', 'limit', 'buy', 1, 2000)
        except Exception as e:
            inverse_future_order_request = self.urlencoded_to_dict(exchange.last_request_body)
        client_order_id_inverse_future = inverse_future_order_request['newClientOrderId']
        assert client_order_id_inverse_future.startswith(inverse_swap_id) is True, 'binance - inverse future clientOrderId: ' + client_order_id_inverse_future + ' does not start with inverseSwapId' + inverse_swap_id
        # the option api takes clientOrderId instead of newClientOrderId
        option_order_request = {}
        try:
            await exchange.create_order('ETH/USDT:USDT-231229-800-C', 'limit', 'buy', 1, 100)
        except Exception as e:
            option_order_request = self.urlencoded_to_dict(exchange.last_request_body)
        option_client_order_id = exchange.safe_string(option_order_request, 'clientOrderId')
        assert option_client_order_id is not None, 'binance - option order must send clientOrderId'
        assert option_client_order_id.startswith(inverse_swap_id), 'binance - option clientOrderId: ' + option_client_order_id + ' does not start with the option broker id ' + inverse_swap_id
        # the implicit order endpoints inject the broker id of their api section
        # skipped in the sync flavours: callExchangeMethodDynamically is async-only there
        if not is_sync():
            implicit_dapi_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'dapiPrivatePostOrder', [
                    {
                        'symbol': 'ETHUSD_PERP',
                        'side': 'SELL',
                        'type': 'LIMIT',
                        'quantity': '1',
                        'price': '4100',
                        'timeInForce': 'GTC',
                    },
                ])
            except Exception as e:
                implicit_dapi_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_dapi_client_order_id = implicit_dapi_order_request['newClientOrderId']
            assert implicit_dapi_client_order_id.startswith(inverse_swap_id) is True, 'binance - implicit dapi clientOrderId: ' + implicit_dapi_client_order_id + ' does not start with inverseSwapId' + inverse_swap_id
            implicit_dapi_batch_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'dapiPrivatePostBatchOrders', [
                    {
                        'batchOrders': [
                            {
                                'symbol': 'ETHUSD_PERP',
                                'side': 'SELL',
                                'type': 'LIMIT',
                                'quantity': '1',
                                'price': '4100',
                                'timeInForce': 'GTC',
                            },
                        ],
                    },
                ])
            except Exception as e:
                implicit_dapi_batch_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_dapi_batch_orders = exchange.safe_list(implicit_dapi_batch_request, 'batchOrders', [])
            implicit_dapi_batch_order = exchange.safe_dict(implicit_dapi_batch_orders, 0, {})
            implicit_dapi_batch_client_order_id = exchange.safe_string(implicit_dapi_batch_order, 'newClientOrderId')
            assert implicit_dapi_batch_client_order_id is not None, 'binance - implicit dapi batch order must inject newClientOrderId'
            assert implicit_dapi_batch_client_order_id.startswith(inverse_swap_id), 'binance - implicit dapi batch clientOrderId: ' + implicit_dapi_batch_client_order_id + ' does not start with inverseSwapId' + inverse_swap_id
            # the implicit algo order endpoints take clientAlgoId instead of newClientOrderId
            implicit_fapi_algo_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'fapiPrivatePostAlgoOrder', [
                    {
                        'symbol': 'ETHUSDT',
                        'side': 'SELL',
                        'type': 'STOP',
                        'algoType': 'CONDITIONAL',
                        'quantity': '1',
                        'price': '4100',
                        'triggerPrice': '4200',
                        'timeInForce': 'GTC',
                    },
                ])
            except Exception as e:
                implicit_fapi_algo_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_fapi_client_algo_id = exchange.safe_string(implicit_fapi_algo_order_request, 'clientAlgoId')
            assert implicit_fapi_client_algo_id is not None, 'binance - implicit fapi algo order must inject clientAlgoId'
            assert implicit_fapi_client_algo_id.startswith(swap_id), 'binance - implicit fapi clientAlgoId: ' + implicit_fapi_client_algo_id + ' does not start with swapId' + swap_id
            # the papi order endpoints resolve the broker id from the path, not from the api section
            implicit_papi_um_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'papiPostUmOrder', [
                    {
                        'symbol': 'ETHUSDT',
                        'side': 'SELL',
                        'type': 'LIMIT',
                        'quantity': '1',
                        'price': '4100',
                        'timeInForce': 'GTC',
                    },
                ])
            except Exception as e:
                implicit_papi_um_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_papi_um_client_order_id = exchange.safe_string(implicit_papi_um_order_request, 'newClientOrderId')
            assert implicit_papi_um_client_order_id is not None, 'binance - implicit papi um order must inject newClientOrderId'
            assert implicit_papi_um_client_order_id.startswith(swap_id), 'binance - implicit papi um clientOrderId: ' + implicit_papi_um_client_order_id + ' does not start with swapId' + swap_id
            implicit_papi_cm_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'papiPostCmOrder', [
                    {
                        'symbol': 'ETHUSD_PERP',
                        'side': 'SELL',
                        'type': 'LIMIT',
                        'quantity': '1',
                        'price': '4100',
                        'timeInForce': 'GTC',
                    },
                ])
            except Exception as e:
                implicit_papi_cm_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_papi_cm_client_order_id = exchange.safe_string(implicit_papi_cm_order_request, 'newClientOrderId')
            assert implicit_papi_cm_client_order_id is not None, 'binance - implicit papi cm order must inject newClientOrderId'
            assert implicit_papi_cm_client_order_id.startswith(inverse_swap_id), 'binance - implicit papi cm clientOrderId: ' + implicit_papi_cm_client_order_id + ' does not start with inverseSwapId' + inverse_swap_id
            implicit_papi_margin_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'papiPostMarginOrder', [
                    {
                        'symbol': 'BTCUSDT',
                        'side': 'BUY',
                        'type': 'LIMIT',
                        'quantity': '0.001',
                        'price': '20000',
                        'timeInForce': 'GTC',
                    },
                ])
            except Exception as e:
                implicit_papi_margin_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_papi_margin_client_order_id = exchange.safe_string(implicit_papi_margin_order_request, 'newClientOrderId')
            assert implicit_papi_margin_client_order_id is not None, 'binance - implicit papi margin order must inject newClientOrderId'
            assert implicit_papi_margin_client_order_id.startswith(spot_id), 'binance - implicit papi margin clientOrderId: ' + implicit_papi_margin_client_order_id + ' does not start with spotId' + spot_id
            implicit_sapi_margin_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'sapiPostMarginOrder', [
                    {
                        'symbol': 'BTCUSDT',
                        'side': 'BUY',
                        'type': 'LIMIT',
                        'quantity': '0.001',
                        'price': '20000',
                        'timeInForce': 'GTC',
                    },
                ])
            except Exception as e:
                implicit_sapi_margin_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_sapi_margin_client_order_id = exchange.safe_string(implicit_sapi_margin_order_request, 'newClientOrderId')
            assert implicit_sapi_margin_client_order_id is not None, 'binance - implicit sapi margin order must inject newClientOrderId'
            assert implicit_sapi_margin_client_order_id.startswith(spot_id), 'binance - implicit sapi margin clientOrderId: ' + implicit_sapi_margin_client_order_id + ' does not start with spotId' + spot_id
            # the papi um algo order endpoint takes clientAlgoId
            implicit_papi_um_algo_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'papiPostUmAlgoOrder', [
                    {
                        'symbol': 'ETHUSDT',
                        'side': 'SELL',
                        'algoType': 'CONDITIONAL',
                        'type': 'STOP',
                        'quantity': '1',
                        'price': '4100',
                        'triggerPrice': '4200',
                        'timeInForce': 'GTC',
                    },
                ])
            except Exception as e:
                implicit_papi_um_algo_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_papi_um_client_algo_id = exchange.safe_string(implicit_papi_um_algo_order_request, 'clientAlgoId')
            assert implicit_papi_um_client_algo_id is not None, 'binance - implicit papi um algo order must inject clientAlgoId'
            assert implicit_papi_um_client_algo_id.startswith(swap_id), 'binance - implicit papi um clientAlgoId: ' + implicit_papi_um_client_algo_id + ' does not start with swapId' + swap_id
            # the papi cm conditional order endpoint takes newClientStrategyId
            implicit_papi_cm_conditional_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'papiPostCmConditionalOrder', [
                    {
                        'symbol': 'ETHUSD_PERP',
                        'side': 'SELL',
                        'strategyType': 'STOP',
                        'quantity': '1',
                        'price': '4100',
                        'stopPrice': '4200',
                        'timeInForce': 'GTC',
                    },
                ])
            except Exception as e:
                implicit_papi_cm_conditional_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_papi_cm_strategy_id = exchange.safe_string(implicit_papi_cm_conditional_order_request, 'newClientStrategyId')
            assert implicit_papi_cm_strategy_id is not None, 'binance - implicit papi cm conditional order must inject newClientStrategyId'
            assert implicit_papi_cm_strategy_id.startswith(inverse_swap_id), 'binance - implicit papi cm newClientStrategyId: ' + implicit_papi_cm_strategy_id + ' does not start with inverseSwapId' + inverse_swap_id
            implicit_papi_um_conditional_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'papiPostUmConditionalOrder', [
                    {
                        'symbol': 'ETHUSDT',
                        'side': 'SELL',
                        'strategyType': 'STOP',
                        'quantity': '1',
                        'price': '4100',
                        'stopPrice': '4200',
                        'timeInForce': 'GTC',
                    },
                ])
            except Exception as e:
                implicit_papi_um_conditional_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_papi_um_strategy_id = exchange.safe_string(implicit_papi_um_conditional_order_request, 'newClientStrategyId')
            assert implicit_papi_um_strategy_id is not None, 'binance - implicit papi um conditional order must inject newClientStrategyId'
            assert implicit_papi_um_strategy_id.startswith(swap_id), 'binance - implicit papi um newClientStrategyId: ' + implicit_papi_um_strategy_id + ' does not start with swapId' + swap_id
            # the eapi order endpoints take clientOrderId
            implicit_eapi_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'eapiPrivatePostOrder', [
                    {
                        'symbol': 'ETH-231229-800-C',
                        'side': 'BUY',
                        'type': 'LIMIT',
                        'quantity': '1',
                        'price': '100',
                    },
                ])
            except Exception as e:
                implicit_eapi_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_eapi_client_order_id = exchange.safe_string(implicit_eapi_order_request, 'clientOrderId')
            assert implicit_eapi_client_order_id is not None, 'binance - implicit eapi order must inject clientOrderId'
            assert implicit_eapi_client_order_id.startswith(inverse_swap_id), 'binance - implicit eapi clientOrderId: ' + implicit_eapi_client_order_id + ' does not start with the option broker id ' + inverse_swap_id
            implicit_eapi_batch_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'eapiPrivatePostBatchOrders', [
                    {
                        'batchOrders': [
                            {
                                'symbol': 'ETH-231229-800-C',
                                'side': 'BUY',
                                'type': 'LIMIT',
                                'quantity': '1',
                                'price': '100',
                            },
                        ],
                    },
                ])
            except Exception as e:
                implicit_eapi_batch_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_eapi_batch_orders = exchange.safe_list(implicit_eapi_batch_request, 'batchOrders', [])
            implicit_eapi_batch_order = exchange.safe_dict(implicit_eapi_batch_orders, 0, {})
            implicit_eapi_batch_client_order_id = exchange.safe_string(implicit_eapi_batch_order, 'clientOrderId')
            assert implicit_eapi_batch_client_order_id is not None, 'binance - implicit eapi batch order must inject clientOrderId'
            assert implicit_eapi_batch_client_order_id.startswith(inverse_swap_id), 'binance - implicit eapi batch clientOrderId: ' + implicit_eapi_batch_client_order_id + ' does not start with the option broker id ' + inverse_swap_id
            # the equity order endpoint takes clientOrderId
            implicit_equity_order_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'sapiPostEquityOrderPlace', [
                    {
                        'symbol': 'AAPLUSDC',
                        'side': 'BUY',
                        'orderType': 'LIMIT',
                        'quantity': '1',
                        'price': '100',
                        'timeInForce': 'GTC',
                    },
                ])
            except Exception as e:
                implicit_equity_order_request = self.urlencoded_to_dict(exchange.last_request_body)
            implicit_equity_client_order_id = exchange.safe_string(implicit_equity_order_request, 'clientOrderId')
            assert implicit_equity_client_order_id is not None, 'binance - implicit equity order must inject clientOrderId'
            assert implicit_equity_client_order_id.startswith(spot_id), 'binance - implicit equity clientOrderId: ' + implicit_equity_client_order_id + ' does not start with spotId' + spot_id
            # the order list endpoints inject a listClientOrderId and one client order id per leg
            implicit_oco_list_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'privatePostOrderListOco', [
                    {
                        'symbol': 'BTCUSDT',
                        'side': 'SELL',
                        'quantity': '0.001',
                        'abovePrice': '110000',
                        'aboveType': 'LIMIT_MAKER',
                        'belowType': 'STOP_LOSS',
                        'belowStopPrice': '95000',
                    },
                ])
            except Exception as e:
                implicit_oco_list_request = self.urlencoded_to_dict(exchange.last_request_body)
            oco_list_client_order_id = exchange.safe_string(implicit_oco_list_request, 'listClientOrderId')
            oco_above_client_order_id = exchange.safe_string(implicit_oco_list_request, 'aboveClientOrderId')
            oco_below_client_order_id = exchange.safe_string(implicit_oco_list_request, 'belowClientOrderId')
            assert oco_list_client_order_id is not None, 'binance - implicit oco list must inject listClientOrderId'
            assert oco_list_client_order_id.startswith(spot_id), 'binance - implicit oco listClientOrderId: ' + oco_list_client_order_id + ' does not start with spotId' + spot_id
            assert (oco_above_client_order_id is not None) and (oco_above_client_order_id.startswith(spot_id)), 'binance - implicit oco aboveClientOrderId must inject the spot broker id'
            assert (oco_below_client_order_id is not None) and (oco_below_client_order_id.startswith(spot_id)), 'binance - implicit oco belowClientOrderId must inject the spot broker id'
            implicit_otoco_list_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'privatePostOrderListOtoco', [
                    {
                        'symbol': 'BTCUSDT',
                        'workingType': 'LIMIT',
                        'workingSide': 'BUY',
                        'workingPrice': '100000',
                        'workingQuantity': '0.001',
                        'pendingSide': 'SELL',
                        'pendingQuantity': '0.001',
                        'pendingAboveType': 'LIMIT_MAKER',
                        'pendingAbovePrice': '110000',
                        'pendingBelowType': 'STOP_LOSS',
                        'pendingBelowStopPrice': '95000',
                    },
                ])
            except Exception as e:
                implicit_otoco_list_request = self.urlencoded_to_dict(exchange.last_request_body)
            otoco_working_client_order_id = exchange.safe_string(implicit_otoco_list_request, 'workingClientOrderId')
            otoco_pending_above_client_order_id = exchange.safe_string(implicit_otoco_list_request, 'pendingAboveClientOrderId')
            otoco_pending_below_client_order_id = exchange.safe_string(implicit_otoco_list_request, 'pendingBelowClientOrderId')
            assert (otoco_working_client_order_id is not None) and (otoco_working_client_order_id.startswith(spot_id)), 'binance - implicit otoco workingClientOrderId must inject the spot broker id'
            assert (otoco_pending_above_client_order_id is not None) and (otoco_pending_above_client_order_id.startswith(spot_id)), 'binance - implicit otoco pendingAboveClientOrderId must inject the spot broker id'
            assert (otoco_pending_below_client_order_id is not None) and (otoco_pending_below_client_order_id.startswith(spot_id)), 'binance - implicit otoco pendingBelowClientOrderId must inject the spot broker id'
            implicit_sapi_margin_oco_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'sapiPostMarginOrderOco', [
                    {
                        'symbol': 'BTCUSDT',
                        'side': 'SELL',
                        'quantity': '0.001',
                        'price': '110000',
                        'stopPrice': '95000',
                    },
                ])
            except Exception as e:
                implicit_sapi_margin_oco_request = self.urlencoded_to_dict(exchange.last_request_body)
            sapi_margin_oco_limit_client_order_id = exchange.safe_string(implicit_sapi_margin_oco_request, 'limitClientOrderId')
            sapi_margin_oco_stop_client_order_id = exchange.safe_string(implicit_sapi_margin_oco_request, 'stopClientOrderId')
            assert (sapi_margin_oco_limit_client_order_id is not None) and (sapi_margin_oco_limit_client_order_id.startswith(spot_id)), 'binance - implicit sapi margin oco limitClientOrderId must inject the spot broker id'
            assert (sapi_margin_oco_stop_client_order_id is not None) and (sapi_margin_oco_stop_client_order_id.startswith(spot_id)), 'binance - implicit sapi margin oco stopClientOrderId must inject the spot broker id'
            implicit_papi_margin_oco_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'papiPostMarginOrderOco', [
                    {
                        'symbol': 'BTCUSDT',
                        'side': 'SELL',
                        'quantity': '0.001',
                        'price': '110000',
                        'stopPrice': '95000',
                    },
                ])
            except Exception as e:
                implicit_papi_margin_oco_request = self.urlencoded_to_dict(exchange.last_request_body)
            papi_margin_oco_list_client_order_id = exchange.safe_string(implicit_papi_margin_oco_request, 'listClientOrderId')
            assert (papi_margin_oco_list_client_order_id is not None) and (papi_margin_oco_list_client_order_id.startswith(spot_id)), 'binance - implicit papi margin oco listClientOrderId must inject the spot broker id'
            papi_margin_oco_limit_client_order_id = exchange.safe_string(implicit_papi_margin_oco_request, 'limitClientOrderId')
            papi_margin_oco_stop_client_order_id = exchange.safe_string(implicit_papi_margin_oco_request, 'stopClientOrderId')
            assert (papi_margin_oco_limit_client_order_id is not None) and (papi_margin_oco_limit_client_order_id.startswith(spot_id)), 'binance - implicit papi margin oco limitClientOrderId must inject the spot broker id'
            assert (papi_margin_oco_stop_client_order_id is not None) and (papi_margin_oco_stop_client_order_id.startswith(spot_id)), 'binance - implicit papi margin oco stopClientOrderId must inject the spot broker id'
            implicit_legacy_oco_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'privatePostOrderOco', [
                    {
                        'symbol': 'BTCUSDT',
                        'side': 'SELL',
                        'quantity': '0.001',
                        'price': '110000',
                        'stopPrice': '95000',
                    },
                ])
            except Exception as e:
                implicit_legacy_oco_request = self.urlencoded_to_dict(exchange.last_request_body)
            legacy_oco_list_client_order_id = exchange.safe_string(implicit_legacy_oco_request, 'listClientOrderId')
            legacy_oco_limit_client_order_id = exchange.safe_string(implicit_legacy_oco_request, 'limitClientOrderId')
            legacy_oco_stop_client_order_id = exchange.safe_string(implicit_legacy_oco_request, 'stopClientOrderId')
            assert (legacy_oco_list_client_order_id is not None) and (legacy_oco_list_client_order_id.startswith(spot_id)), 'binance - implicit legacy oco listClientOrderId must inject the spot broker id'
            assert (legacy_oco_limit_client_order_id is not None) and (legacy_oco_limit_client_order_id.startswith(spot_id)), 'binance - implicit legacy oco limitClientOrderId must inject the spot broker id'
            assert (legacy_oco_stop_client_order_id is not None) and (legacy_oco_stop_client_order_id.startswith(spot_id)), 'binance - implicit legacy oco stopClientOrderId must inject the spot broker id'
            implicit_oto_list_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'privatePostOrderListOto', [
                    {
                        'symbol': 'BTCUSDT',
                        'workingType': 'LIMIT',
                        'workingSide': 'BUY',
                        'workingPrice': '100000',
                        'workingQuantity': '0.001',
                        'pendingType': 'MARKET',
                        'pendingSide': 'SELL',
                        'pendingQuantity': '0.001',
                    },
                ])
            except Exception as e:
                implicit_oto_list_request = self.urlencoded_to_dict(exchange.last_request_body)
            oto_list_client_order_id = exchange.safe_string(implicit_oto_list_request, 'listClientOrderId')
            oto_working_client_order_id = exchange.safe_string(implicit_oto_list_request, 'workingClientOrderId')
            oto_pending_client_order_id = exchange.safe_string(implicit_oto_list_request, 'pendingClientOrderId')
            assert (oto_list_client_order_id is not None) and (oto_list_client_order_id.startswith(spot_id)), 'binance - implicit oto listClientOrderId must inject the spot broker id'
            assert (oto_working_client_order_id is not None) and (oto_working_client_order_id.startswith(spot_id)), 'binance - implicit oto workingClientOrderId must inject the spot broker id'
            assert (oto_pending_client_order_id is not None) and (oto_pending_client_order_id.startswith(spot_id)), 'binance - implicit oto pendingClientOrderId must inject the spot broker id'
            implicit_opo_list_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'privatePostOrderListOpo', [
                    {
                        'symbol': 'BTCUSDT',
                        'workingType': 'LIMIT',
                        'workingSide': 'BUY',
                        'workingPrice': '100000',
                        'workingQuantity': '0.001',
                        'pendingType': 'MARKET',
                        'pendingSide': 'SELL',
                        'pendingQuantity': '0.001',
                    },
                ])
            except Exception as e:
                implicit_opo_list_request = self.urlencoded_to_dict(exchange.last_request_body)
            opo_list_client_order_id = exchange.safe_string(implicit_opo_list_request, 'listClientOrderId')
            opo_working_client_order_id = exchange.safe_string(implicit_opo_list_request, 'workingClientOrderId')
            opo_pending_client_order_id = exchange.safe_string(implicit_opo_list_request, 'pendingClientOrderId')
            assert (opo_list_client_order_id is not None) and (opo_list_client_order_id.startswith(spot_id)), 'binance - implicit opo listClientOrderId must inject the spot broker id'
            assert (opo_working_client_order_id is not None) and (opo_working_client_order_id.startswith(spot_id)), 'binance - implicit opo workingClientOrderId must inject the spot broker id'
            assert (opo_pending_client_order_id is not None) and (opo_pending_client_order_id.startswith(spot_id)), 'binance - implicit opo pendingClientOrderId must inject the spot broker id'
            implicit_opoco_list_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'privatePostOrderListOpoco', [
                    {
                        'symbol': 'BTCUSDT',
                        'workingType': 'LIMIT',
                        'workingSide': 'BUY',
                        'workingPrice': '100000',
                        'workingQuantity': '0.001',
                        'pendingSide': 'SELL',
                        'pendingQuantity': '0.001',
                        'pendingAboveType': 'LIMIT_MAKER',
                        'pendingAbovePrice': '110000',
                        'pendingBelowType': 'STOP_LOSS',
                        'pendingBelowStopPrice': '95000',
                    },
                ])
            except Exception as e:
                implicit_opoco_list_request = self.urlencoded_to_dict(exchange.last_request_body)
            opoco_list_client_order_id = exchange.safe_string(implicit_opoco_list_request, 'listClientOrderId')
            opoco_working_client_order_id = exchange.safe_string(implicit_opoco_list_request, 'workingClientOrderId')
            opoco_pending_above_client_order_id = exchange.safe_string(implicit_opoco_list_request, 'pendingAboveClientOrderId')
            opoco_pending_below_client_order_id = exchange.safe_string(implicit_opoco_list_request, 'pendingBelowClientOrderId')
            assert (opoco_list_client_order_id is not None) and (opoco_list_client_order_id.startswith(spot_id)), 'binance - implicit opoco listClientOrderId must inject the spot broker id'
            assert (opoco_working_client_order_id is not None) and (opoco_working_client_order_id.startswith(spot_id)), 'binance - implicit opoco workingClientOrderId must inject the spot broker id'
            assert (opoco_pending_above_client_order_id is not None) and (opoco_pending_above_client_order_id.startswith(spot_id)), 'binance - implicit opoco pendingAboveClientOrderId must inject the spot broker id'
            assert (opoco_pending_below_client_order_id is not None) and (opoco_pending_below_client_order_id.startswith(spot_id)), 'binance - implicit opoco pendingBelowClientOrderId must inject the spot broker id'
            # the cancel-replace endpoint creates a new order and takes newClientOrderId for it
            implicit_cancel_replace_request = {}
            try:
                await call_exchange_method_dynamically(exchange, 'privatePostOrderCancelReplace', [
                    {
                        'symbol': 'BTCUSDT',
                        'side': 'BUY',
                        'type': 'LIMIT',
                        'quantity': '0.001',
                        'price': '20000',
                        'timeInForce': 'GTC',
                        'cancelReplaceMode': 'STOP_ON_FAILURE',
                        'cancelOrderId': '12345',
                    },
                ])
            except Exception as e:
                implicit_cancel_replace_request = self.urlencoded_to_dict(exchange.last_request_body)
            cancel_replace_client_order_id = exchange.safe_string(implicit_cancel_replace_request, 'newClientOrderId')
            assert cancel_replace_client_order_id is not None, 'binance - implicit cancel-replace must inject newClientOrderId'
            assert cancel_replace_client_order_id.startswith(spot_id), 'binance - implicit cancel-replace newClientOrderId: ' + cancel_replace_client_order_id + ' does not start with spotId' + spot_id
        if not is_sync():
            await close(exchange)
        return True

    async def test_okx(self):
        exchange = self.init_offline_exchange('okx')
        id = '6b9ad766b55dBCDE'
        spot_order_request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            spot_order_request = json_parse(exchange.last_request_body)
        spot_order = exchange.safe_dict(spot_order_request, 0, {})
        client_order_id = spot_order['clOrdId']  # returns order inside array
        id_string = str(id)
        assert client_order_id.startswith(id_string) is True, 'okx - spot clientOrderId: ' + client_order_id + ' does not start with id: ' + id_string
        spot_tag = spot_order['tag']
        assert spot_tag == id, 'okx - id: ' + id + ' different from spot tag: ' + spot_tag
        swap_order_request = {}
        try:
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            swap_order_request = json_parse(exchange.last_request_body)
        swap_order = exchange.safe_dict(swap_order_request, 0, {})
        client_order_id_swap = swap_order['clOrdId']
        assert client_order_id_swap.startswith(id_string) is True, 'okx - swap clientOrderId: ' + client_order_id_swap + ' does not start with id: ' + id_string
        swap_tag = swap_order['tag']
        assert swap_tag == id, 'okx - id: ' + id + ' different from swap tag: ' + swap_tag
        if not is_sync():
            await close(exchange)
        return True

    async def test_cryptocom(self):
        exchange = self.init_offline_exchange('cryptocom')
        id = 'CCXT'
        await exchange.load_markets()
        request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        request_params = exchange.safe_dict(request, 'params', {})
        broker_id = request_params['broker_id']
        assert broker_id == id, 'cryptocom - id: ' + id + ' different from  broker_id: ' + broker_id
        if not is_sync():
            await close(exchange)
        return True

    async def test_bybit(self):
        exchange = self.init_offline_exchange('bybit')
        req_headers = {}
        id = 'CCXT'
        assert exchange.options['brokerId'] == id, 'id not in options'
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            # we expect an error here, we're only interested in the headers
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['Referer'] == id, 'bybit - id: ' + id + ' not in headers.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_bithumb(self):
        exchange = self.init_offline_exchange('bithumb')
        id = 'CCXT'
        req_headers = {}
        try:
            # default path: generation 2, the versioned (jwt-signed) endpoints
            await exchange.create_order('BTC/KRW', 'limit', 'buy', 1, 20000)
        except Exception as e:
            # we expect an error here, we're only interested in the headers
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['OPEN-API-PARTNER'] == id, 'bithumb - id: ' + id + ' not in headers (v2 endpoints).'
        req_headers = {}
        try:
            # legacy path: generation 1, the hmac-signed endpoints
            await exchange.create_order('BTC/KRW', 'limit', 'buy', 1, 20000, {
                'generation': 1,
            })
        except Exception as e:
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['OPEN-API-PARTNER'] == id, 'bithumb - id: ' + id + ' not in headers (legacy endpoints).'
        req_headers = {}
        try:
            # public endpoints carry the partner header as well
            await exchange.fetch_ticker('BTC/KRW')
        except Exception as e:
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['OPEN-API-PARTNER'] == id, 'bithumb - id: ' + id + ' not in headers (public endpoints).'
        if not is_sync():
            await close(exchange)
        return True

    async def test_extended(self):
        if self.lang == 'RUST':
            return False  # the extended static request suite is disabledRS as well
        exchange = self.init_offline_exchange('extended')
        exchange.privateKey = '0x12345'
        exchange.options['account'] = {
            'l2Key': '0x2c8d6a606f3b2752584aadc186f7034db784dd59ed60ff1dc50695257fc61cf',
            'l2Vault': '123456',
        }
        builder_id = '257624'
        builder_fee_rate = '0.0001'
        assert exchange.options['builderFee'] is True, 'extended - builderFee is not enabled in options'
        assert exchange.options['builderId'] == builder_id, 'extended - builderId: ' + builder_id + ' not in options'
        assert exchange.options['builderFeeRate'] == builder_fee_rate, 'extended - builderFeeRate: ' + builder_fee_rate + ' not in options'
        # default: the builder code and fee rate come from options
        request = {}
        try:
            await exchange.create_order('BTC/USDC:USDC', 'limit', 'buy', 1, 20000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        assert request['builderId'] == builder_id, 'extended - builderId: ' + request['builderId'] + ' different from options: ' + builder_id
        assert request['builderFee'] == builder_fee_rate, 'extended - builderFee: ' + request['builderFee'] + ' different from options: ' + builder_fee_rate
        assert request['fee'] == '0.0005', 'extended - fee: ' + request['fee'] + ' should stay the base fee, the builder fee is a separate field'
        # params override the fee rate, the builder code stays
        request = {}
        try:
            await exchange.create_order('BTC/USDC:USDC', 'limit', 'buy', 1, 20000, {
                'builderFeeRate': '0.0002',
            })
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        assert request['builderFee'] == '0.0002', 'extended - builderFee: ' + request['builderFee'] + ' does not take the params value 0.0002'
        assert request['builderId'] == builder_id, 'extended - builderId: ' + request['builderId'] + ' changed by a builderFeeRate param'
        assert not ('builderFeeRate' in request), 'extended - builderFeeRate param leaked into the request'
        # sandbox: the builder is only attached when passed explicitly in params
        exchange.set_sandbox_mode(True)
        request = {}
        try:
            await exchange.create_order('BTC/USDC:USDC', 'limit', 'buy', 1, 20000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        assert not ('builderId' in request), 'extended - sandbox attached builderId from options'
        request = {}
        try:
            await exchange.create_order('BTC/USDC:USDC', 'limit', 'buy', 1, 20000, {
                'builderId': '999',
                'builderFeeRate': '0.0003',
            })
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        assert request['builderId'] == '999', 'extended - sandbox builderId: ' + request['builderId'] + ' does not take the params value 999'
        assert request['builderFee'] == '0.0003', 'extended - sandbox builderFee: ' + request['builderFee'] + ' does not take the params value 0.0003'
        if not is_sync():
            await close(exchange)
        return True

    async def test_kucoin(self):
        exchange = self.init_offline_exchange('kucoin')
        exchange.options['uta'] = False  # prevents fetching account mode inside createOrder
        req_headers = {}
        partner = exchange.safe_dict(exchange.options, 'partner', {})
        partner_spot = exchange.safe_dict(partner, 'spot', {})
        partner_future = exchange.safe_dict(partner, 'future', {})
        spot_id = partner_spot['id']
        spot_key = partner_spot['key']
        assert spot_id == 'ccxt', 'kucoin - id: ' + spot_id + ' not in options'
        assert spot_key == '9e58cc35-5b5e-4133-92ec-166e3f077cb8', 'kucoin - key: ' + spot_key + ' not in options.'
        future_id = partner_future['id']
        future_key = partner_future['key']
        assert future_id == 'ccxtfutures', 'kucoin - id: ' + future_id + ' not in options.'
        assert future_key == '1b327198-f30c-4f14-a0ac-918871282f15', 'kucoin - key: ' + future_key + ' not in options.'
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            # we expect an error here, we're only interested in the headers
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        id = 'ccxt'
        assert req_headers['KC-API-PARTNER'] == id, 'kucoin - id: ' + id + ' not in headers for spot orders.'
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000, {
                'uta': True,
            })
        except Exception as e:
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['KC-API-PARTNER'] == id, 'kucoin - id: ' + id + ' not in headers for spot uta orders.'
        id = 'ccxtfutures'
        try:
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['KC-API-PARTNER'] == id, 'kucoin - id: ' + id + ' not in headers for swap orders.'
        try:
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 1, 20000, {
                'uta': True,
            })
        except Exception as e:
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['KC-API-PARTNER'] == id, 'kucoin - id: ' + id + ' not in headers for swap uta orders.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_kucoinfutures(self):
        exchange = self.init_offline_exchange('kucoinfutures')
        req_headers = {}
        id = 'ccxtfutures'
        partner = exchange.safe_dict(exchange.options, 'partner', {})
        partner_future = exchange.safe_dict(partner, 'future', {})
        future_id = partner_future['id']
        future_key = partner_future['key']
        assert future_id == id, 'kucoinfutures - id: ' + future_id + ' not in options.'
        assert future_key == '1b327198-f30c-4f14-a0ac-918871282f15', 'kucoinfutures - key: ' + future_key + ' not in options.'
        try:
            exchange.options['uta'] = False
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['KC-API-PARTNER'] == id, 'kucoinfutures - id: ' + id + ' not in headers.'
        try:
            exchange.options['uta'] = True
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['KC-API-PARTNER'] == id, 'kucoinfutures - id: ' + id + ' not in headers for uta orders.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_bitget(self):
        exchange = self.init_offline_exchange('bitget')
        req_headers = {}
        id = 'p4sve'
        assert exchange.options['broker'] == id, 'bitget - id: ' + id + ' not in options'
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['X-CHANNEL-API-CODE'] == id, 'bitget - id: ' + id + ' not in headers.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_mexc(self):
        exchange = self.init_offline_exchange('mexc')
        req_headers = {}
        id = 'CCXT'
        assert exchange.options['broker'] == id, 'mexc - id: ' + id + ' not in options'
        await exchange.load_markets()
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['source'] == id, 'mexc - id: ' + id + ' not in headers.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_htx(self):
        exchange = self.init_offline_exchange('htx')
        # spot test
        id = 'AA03022abc'
        spot_order_request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            spot_order_request = json_parse(exchange.last_request_body)
        client_order_id = spot_order_request['client-order-id']
        id_string = str(id)
        assert client_order_id.startswith(id_string) is True, 'htx - spot clientOrderId ' + client_order_id + ' does not start with id: ' + id_string
        # swap test
        swap_order_request = {}
        try:
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            swap_order_request = json_parse(exchange.last_request_body)
        swap_inverse_order_request = {}
        try:
            await exchange.create_order('BTC/USD:BTC', 'limit', 'buy', 1, 20000)
        except Exception as e:
            swap_inverse_order_request = json_parse(exchange.last_request_body)
        client_order_id_swap = swap_order_request['channel_code']
        assert client_order_id_swap.startswith(id_string) is True, 'htx - swap channel_code ' + client_order_id_swap + ' does not start with id: ' + id_string
        client_order_id_inverse = swap_inverse_order_request['channel_code']
        assert client_order_id_inverse.startswith(id_string) is True, 'htx - swap inverse channel_code ' + client_order_id_inverse + ' does not start with id: ' + id_string
        if not is_sync():
            await close(exchange)
        return True

    async def test_woo(self):
        exchange = self.init_offline_exchange('woo')
        # spot test
        id = 'bc830de7-50f3-460b-9ee0-f430f83f9dad'
        spot_order_request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            spot_order_request = json_parse(exchange.last_request_body)
        broker_id = spot_order_request['broker_id']
        id_string = str(id)
        assert broker_id.startswith(id_string) is True, 'woo - broker_id: ' + broker_id + ' does not start with id: ' + id_string
        # swap test
        stop_order_request = {}
        try:
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 1, 20000, {
                'stopPrice': 30000,
            })
        except Exception as e:
            stop_order_request = json_parse(exchange.last_request_body)
        client_order_id_stop = stop_order_request['brokerId']
        assert client_order_id_stop.startswith(id_string) is True, 'woo - brokerId: ' + client_order_id_stop + ' does not start with id: ' + id_string
        if not is_sync():
            await close(exchange)
        return True

    async def test_bingx(self):
        exchange = self.init_offline_exchange('bingx')
        req_headers = {}
        id = 'CCXT'
        assert exchange.options['broker'] == id, 'bingx - id: ' + id + ' not in options'
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            # we expect an error here, we're only interested in the headers
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['X-SOURCE-KEY'] == id, 'bingx - id: ' + id + ' not in headers.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_phemex(self):
        exchange = self.init_offline_exchange('phemex')
        id = 'CCXT123456'
        request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        client_order_id = request['clOrdID']
        id_string = str(id)
        assert client_order_id.startswith(id_string) is True, 'phemex - clOrdID: ' + client_order_id + ' does not start with id: ' + id_string
        if not is_sync():
            await close(exchange)
        return True

    async def test_blofin(self):
        exchange = self.init_offline_exchange('blofin')
        id = 'ec6dd3a7dd982d0b'
        request = {}
        try:
            await exchange.create_order('LTC/USDT:USDT', 'market', 'buy', 1)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        broker_id = request['brokerId']
        id_string = str(id)
        assert broker_id.startswith(id_string) is True, 'blofin - brokerId: ' + broker_id + ' does not start with id: ' + id_string
        if not is_sync():
            await close(exchange)
        return True

    async def test_hyperliquid(self):
        exchange = self.init_offline_exchange('hyperliquid')
        exchange.options['approvedBuilderFee'] = True
        id = '0x6530512A6c89C7cfCEbC3BA7fcD9aDa5f30827a6'.lower()
        request = {}
        try:
            await exchange.create_order('SOL/USDC:USDC', 'limit', 'buy', 1, 100)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        action = exchange.safe_dict(request, 'action', {})
        builder = exchange.safe_dict(action, 'builder', {})
        broker_id = str((builder['b']))
        assert broker_id == id, 'hyperliquid - brokerId: ' + broker_id + ' does not start with id: ' + id
        if not is_sync():
            await close(exchange)
        return True

    async def test_coinbaseinternational(self):
        exchange = self.init_offline_exchange('coinbaseinternational')
        # ECDSA (P-256) auth-token signing needs a hex-encoded secret, unlike the generic dummy one
        exchange.secret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
        # pre-seed the gateway access token so createOrder signs the order directly instead of
        # making a prior (offline-unreachable) public/auth network call
        exchange.token = 'token'
        token_expires = exchange.milliseconds() + 100000
        exchange.options['v2TokenExpires'] = token_expires
        exchange.options['portfolio'] = 'random'
        id = 'ccxt'
        assert exchange.options['brokerId'] == id, 'id not in options'
        client_order_id = None
        try:
            await exchange.create_order('BTC/USDC:USDC', 'limit', 'buy', 1, 20000)
        except Exception as e:
            # buy/sell are GET endpoints, so the label is in the query string, not a JSON body
            url = exchange.last_request_url
            url_parts = url.split('?')
            assert len(url_parts) > 1, 'last_request_url has no query string: ' + url
            query_str = exchange.safe_string(url_parts, 1)
            query = self.urlencoded_to_dict(query_str)
            client_order_id = query['label']
        # the label is built as "<brokerId>-<uuid22>", so assert the hyphenated prefix to ensure the uuid suffix was appended after the ccxt broker id
        assert client_order_id is not None and client_order_id.startswith(id + '-') is True, 'clientOrderId ' + client_order_id + ' does not start with the brokerId prefix ' + id + '-'
        if not is_sync():
            await close(exchange)
        return True

    async def test_coinbase_advanced(self):
        exchange = self.init_offline_exchange('coinbase')
        id = 'ccxt'
        assert exchange.options['brokerId'] == id, 'id not in options'
        request = {}
        try:
            await exchange.create_order('BTC/USDC', 'limit', 'buy', 1, 20000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        client_order_id = request['client_order_id']
        assert client_order_id.startswith(str(id)) is True, 'clientOrderId does not start with id'
        if not is_sync():
            await close(exchange)
        return True

    async def test_woofi_pro(self):
        if self.lang == 'java':
            return False
        exchange = self.init_offline_exchange('woofipro')
        exchange.secret = 'secretsecretsecretsecretsecretsecretsecrets'
        id = 'CCXT'
        await exchange.load_markets()
        request = {}
        try:
            await exchange.create_order('BTC/USDC:USDC', 'limit', 'buy', 1, 20000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        broker_id = request['order_tag']
        assert broker_id == id, 'woofipro - id: ' + id + ' different from  broker_id: ' + broker_id
        if not is_sync():
            await close(exchange)
        return True

    async def test_xt(self):
        exchange = self.init_offline_exchange('xt')
        id = 'CCXT'
        spot_order_request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            spot_order_request = json_parse(exchange.last_request_body)
        spot_media = spot_order_request['media']
        assert spot_media == id, 'xt - id: ' + id + ' different from swap tag: ' + spot_media
        swap_order_request = {}
        try:
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            swap_order_request = json_parse(exchange.last_request_body)
        swap_media = swap_order_request['clientMedia']
        assert swap_media == id, 'xt - id: ' + id + ' different from swap tag: ' + swap_media
        if not is_sync():
            await close(exchange)
        return True

    async def test_paradex(self):
        if self.lang == 'java':
            return False
        exchange = self.init_offline_exchange('paradex')
        exchange.walletAddress = '0xc751489d24a33172541ea451bc253d7a9e98c781'
        exchange.privateKey = 'c33b1eb4b53108bf52e10f636d8c1236c04c33a712357ba3543ab45f48a5cb0b'
        exchange.options['authToken'] = 'token'
        exchange.options['systemConfig'] = {
            'starknet_gateway_url': 'https://potc-testnet-sepolia.starknet.io',
            'starknet_fullnode_rpc_url': 'https://pathfinder.api.testnet.paradex.trade/rpc/v0_7',
            'starknet_chain_id': 'PRIVATE_SN_POTC_SEPOLIA',
            'block_explorer_url': 'https://voyager.testnet.paradex.trade/',
            'paraclear_address': '0x286003f7c7bfc3f94e8f0af48b48302e7aee2fb13c23b141479ba00832ef2c6',
            'paraclear_decimals': 8,
            'paraclear_account_proxy_hash': '0x3530cc4759d78042f1b543bf797f5f3d647cde0388c33734cf91b7f7b9314a9',
            'paraclear_account_hash': '0x41cb0280ebadaa75f996d8d92c6f265f6d040bb3ba442e5f86a554f1765244e',
            'oracle_address': '0x2c6a867917ef858d6b193a0ff9e62b46d0dc760366920d631715d58baeaca1f',
            'bridged_tokens': [
                {
                    'name': 'TEST USDC',
                    'symbol': 'USDC',
                    'decimals': 6,
                    'l1_token_address': '0x29A873159D5e14AcBd63913D4A7E2df04570c666',
                    'l1_bridge_address': '0x8586e05adc0C35aa11609023d4Ae6075Cb813b4C',
                    'l2_token_address': '0x6f373b346561036d98ea10fb3e60d2f459c872b1933b50b21fe6ef4fda3b75e',
                    'l2_bridge_address': '0x46e9237f5408b5f899e72125dd69bd55485a287aaf24663d3ebe00d237fc7ef',
                },
            ],
            'l1_core_contract_address': '0x582CC5d9b509391232cd544cDF9da036e55833Af',
            'l1_operator_address': '0x11bACdFbBcd3Febe5e8CEAa75E0Ef6444d9B45FB',
            'l1_chain_id': '11155111',
            'liquidation_fee': '0.2',
        }
        req_headers = {}
        id = 'CCXT'
        assert exchange.options['broker'] == id, 'paradex - id: ' + id + ' not in options'
        await exchange.load_markets()
        try:
            await exchange.create_order('BTC/USD:USDC', 'limit', 'buy', 1, 20000)
        except Exception as e:
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['PARADEX-PARTNER'] == id, 'paradex - id: ' + id + ' not in headers'
        if not is_sync():
            await close(exchange)
        return True

    async def test_hashkey(self):
        exchange = self.init_offline_exchange('hashkey')
        req_headers = {}
        id = '10000700011'
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            # we expect an error here, we're only interested in the headers
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['INPUT-SOURCE'] == id, 'hashkey - id: ' + id + ' not in headers.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_cryptomus(self):
        exchange = self.init_offline_exchange('cryptomus')
        request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'sell', 1, 20000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        tag = 'ccxt'
        assert request['tag'] == tag, 'cryptomus - tag: ' + tag + ' not in request.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_derive(self):
        if self.lang == 'java':
            return False
        exchange = self.init_offline_exchange('derive')
        id = '0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749'
        assert exchange.options['id'] == id, 'derive - id: ' + id + ' not in options'
        request = {}
        try:
            params = {
                'subaccount_id': 1234,
                'max_fee': 10,
                'deriveWalletAddress': '0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749',
            }
            exchange.walletAddress = '0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749'
            exchange.privateKey = '0x7b77bb7b20e92bbb85f2a22b330b896959229a5790e35f2f290922de3fb22ad5'
            await exchange.create_order('LBTC/USDC', 'limit', 'sell', 0.01, 3000, params)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        assert request['referral_code'] == id, 'derive - referral_code: ' + id + ' not in request.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_mode_trade(self):
        if self.lang == 'java':
            return False
        exchange = self.init_offline_exchange('modetrade')
        exchange.secret = 'secretsecretsecretsecretsecretsecretsecrets'
        id = 'CCXTMODE'
        await exchange.load_markets()
        request = {}
        try:
            await exchange.create_order('BTC/USDC:USDC', 'limit', 'buy', 1, 20000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        broker_id = request['order_tag']
        assert broker_id == id, 'modetrade - id: ' + id + ' different from  broker_id: ' + broker_id
        if not is_sync():
            await close(exchange)
        return True

    async def test_backpack(self):
        exchange = self.init_offline_exchange('backpack')
        exchange.apiKey = 'Jcj3vxDMAIrx0G5YYfydzS/le/owoQ+VSS164zC1RXo='
        exchange.secret = 'sRkC124Iazob0QYvaFj9dm63MXEVY48lDNt+/GVDVAU='
        req_headers = {}
        id = '1400'
        try:
            await exchange.create_order('ETH/USDC', 'limit', 'buy', 1, 5000)
        except Exception as e:
            # we expect an error here, we're only interested in the headers
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['X-Broker-Id'] == id, 'backpack - id: ' + id + ' not in headers.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_toobit(self):
        exchange = self.init_offline_exchange('toobit')
        req_headers = {}
        id = '177321641268789'
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            # we expect an error here, we're only interested in the headers
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['X-BB-API-PLATFORM'] == id, 'toobit - id: ' + id + ' not in headers.'
        if not is_sync():
            await close(exchange)
        return True

    async def test_weex(self):
        exchange = self.init_offline_exchange('weex')
        id = 'b-WEEX111125'
        assert exchange.options['partner'] == id, 'weex - id: ' + id + ' not in options'
        request = {}
        try:
            await exchange.create_order('BTC/USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        client_order_id = request['newClientOrderId']
        assert client_order_id.startswith(id) is True, 'weex - newClientOrderId: ' + client_order_id + ' for spot order does not start with id: ' + id
        try:
            await exchange.create_order('BTC/USDT:USDT', 'limit', 'buy', 1, 20000)
        except Exception as e:
            request = json_parse(exchange.last_request_body)
        client_order_id = request['newClientOrderId']
        assert client_order_id.startswith(id) is True, 'weex - newClientOrderId: ' + client_order_id + ' for swap order does not start with id: ' + id

    async def test_foxbit(self):
        exchange = self.init_offline_exchange('foxbit')
        req_headers = {}
        id = 'ccxt'
        try:
            await exchange.create_order('BTC/BRL', 'limit', 'buy', 1, 20000)
        except Exception as e:
            # we expect an error here, we're only interested in the headers
            req_headers = exchange.last_request_headers if (exchange.last_request_headers is not None and exchange.last_request_headers is not None) else {}
        assert req_headers['X-FB-CLIENT'] == id, 'foxbit - id: ' + id + ' not in headers.'
        version = exchange.get_ccxt_version()
        assert req_headers['X-FB-CLIENT-VERSION'] == version, 'foxbit - version: ' + version + ' not in headers.'
        if not is_sync():
            await close(exchange)
        return True
