<?php

/*

MIT License

Copyright (c) 2017 CCXT

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/

//-----------------------------------------------------------------------------

namespace ccxt;

use kornrunner\Keccak;
use Web3\Contracts\TypedDataEncoder;
use StarkNet\Crypto\Curve;
use StarkNet\Crypto\Key;
use StarkNet\Hash;
use StarkNet\TypedData;
use Lighter\Signer;
use Elliptic\EC;
use Elliptic\EdDSA;
use BN\BN;
use phpseclib\File\ASN1;
use Exception;

// import global functions so unqualified calls bind directly to the root
// namespace (skips the ccxt\ fallback lookup and lets opcache use its
// specialized opcodes for compiler-optimized functions like count/strlen/is_array)
use function abs, array_change_key_case, array_filter, array_is_list, array_key_exists, array_keys,
    array_map, array_merge, array_reduce, array_replace, array_replace_recursive, array_reverse, array_shift,
    array_slice, array_sum, array_unique, array_unshift, array_values, assert, base64_decode, base64_encode,
    basename, bin2hex, call_user_func, call_user_func_array, ceil, chr, count, curl_close, curl_errno,
    curl_error, curl_exec, curl_getinfo, curl_init, curl_reset, curl_setopt, curl_setopt_array, date_parse,
    dechex, dirname, explode, file_exists, file_get_contents, file_put_contents, floatval, floor, fmod,
    func_get_args, get_class, get_object_vars, gettype, gmdate, hex2bin, hexdec, http_build_query, implode,
    in_array, ini_get, intval, is_array, is_bool, is_callable, is_countable, is_dir, is_float, is_int,
    is_null, is_numeric, is_object, is_resource, is_scalar, is_string, json_decode, json_encode, ksort, log10, ltrim,
    max, mb_convert_encoding, mb_split, mb_strpos, mb_strtoupper, mb_substr, method_exists, microtime, min,
    mkdir, mt_rand, number_format, ord, pack, pow, preg_match, preg_match_all, preg_quote, preg_replace,
    preg_replace_callback, print_r, property_exists, random_bytes, realpath, round, rtrim, sizeof, sleep,
    sort, sprintf, str_ends_with, str_pad, str_repeat, str_replace, str_split, str_starts_with, strcspn,
    stripos, strlen, strpos, strtolower, strtotime, strtoupper, strtr, strval, substr, sys_get_temp_dir,
    time, trim, unpack, urldecode, urlencode, usleep, usort, var_export;

$version = '4.5.98';

// rounding mode
const TRUNCATE = 0;
const ROUND = 1;
const ROUND_UP = 2;
const ROUND_DOWN = 3;

// digits counting mode
const DECIMAL_PLACES = 2;
const SIGNIFICANT_DIGITS = 3;
const TICK_SIZE = 4;

// padding mode
const NO_PADDING = 5;
const PAD_WITH_ZERO = 6;

class BaseExchange {

    const VERSION = '4.5.98';

    // this is updated by build/vss.js
    public static $ccxt_version = '4.5.98';

    private static $base58_alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    private static $base58_encoder = null;
    private static $base58_decoder = null;

    public $defined_rest_api = array();

    public $curl = null;
    public $curl_options = array(); // overrideable by user, empty by default
    public $curl_reset = true;
    public $curl_close = false;

    public $id = 'Exchange';

    public $validateServerSsl = true;
    public $validateClientSsl = false;
    public $curlopt_interface = null;
    public $timeout = 10000; // in milliseconds


    // PROXY & USER-AGENTS (see "examples/proxy-usage" file for explanation)
    public $proxy = null; // maintained for backwards compatibility, no-one should use it from now on
    public $proxyUrl = null;
    public $proxy_url = null;
    public $proxyUrlCallback = null;
    public $proxy_url_callback = null;
    public $httpProxy = null;
    public $http_proxy = null;
    public $httpProxyCallback = null;
    public $http_proxy_callback = null;
    public $httpsProxy = null;
    public $https_proxy = null;
    public $httpsProxyCallback = null;
    public $https_proxy_callback = null;
    public $socksProxy = null;
    public $socks_proxy = null;
    public $socksProxyCallback = null;
    public $socks_proxy_callback = null;
    public $userAgent = null; // 'ccxt/' . $this::VERSION . ' (+https://github.com/ccxt/ccxt) PHP/' . PHP_VERSION;
    public $user_agent = null;
    public $wsProxy = null;
    public $ws_proxy = null;
    public $wssProxy = null;
    public $wss_proxy = null;
    public $wsSocksProxy = null;
    public $ws_socks_proxy = null;
    //
    public $userAgents = array(
        'chrome' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/62.0.3202.94 Safari/537.36',
        'chrome39' => 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/39.0.2171.71 Safari/537.36',
        'chrome100' => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.75 Safari/537.36',
    );
    public $headers = array();
    public $origin = '*'; // CORS origin
    public $returnResponseHeaders = false;
    public $MAX_VALUE = PHP_INT_MAX;
    //

    public $hostname = null; // in case of inaccessibility of the "main" domain

    public $options = array(); // exchange-specific options if any
    public $isSandboxModeEnabled = false;

    public $skipJsonOnStatusCodes = false; // TODO: reserved, rewrite the curl routine to parse JSON body anyway
    public $quoteJsonNumbers = true; // treat numbers in json as quoted precise strings

    public $name = null;
    public $status = null;
    public $countries = null;
    public $version = null;
    public $certified = false; // if certified by the CCXT dev team
    public $pro = false; // if it is integrated with CCXT Pro for WebSocket support
    public $alias = false; // whether this exchange is an alias to another exchange
    public $dex = false;

    public $debug = false;

    public $urls = array(
        'logo' => null,
        'api' => null,
        'test' => null,
        'www' => null,
        'doc' => null,
        'api_management' => null,
        'fees' => null,
        'referral' => null,
    );
    public $api = array();
    public $comment = null;

    public $markets = null;
    public $symbols = array();
    public $codes = null;
    public $ids = null;
    public $currencies = array();
    public $base_currencies = null;
    public $quote_currencies = null;
    public $balance = array();
    public $orderbooks = array();
    public $fundingRates = array();

    public $tickers = array();
    public $bidsasks = array();
    public $fees = array(
        'trading' => array(
            'tierBased' => null,
            'percentage' => null,
            'taker' => null,
            'maker' => null,
        ),
        'funding' => array(
            'tierBased' => null,
            'percentage' => null,
            'withdraw' => array(),
            'deposit' => array(),
        ),
    );

    public $precision = null;
    public $liquidations = null;
    public $orders = null;
    public $triggerOrders = null;
    public $myLiquidations = null;
    public $myTrades = null;
    public $trades = array();
    public $transactions = array();
    public $positions = null;
    public $positionsByType = array();
    public $ohlcvs = array();
    public $exceptions = array();
    public $accounts = null;
    public $accountsById = null;

    public $limits = array(
        'leverage' => array(
            'min' => null,
            'max' => null,
        ),
        'amount' => array(
            'min' => null,
            'max' => null,
        ),
        'price' => array(
            'min' => null,
            'max' => null,
        ),
        'cost' => array(
            'min' => null,
            'max' => null,
        ),
    );
    public $httpExceptions = array(
        '422' => 'ExchangeError',
        '418' => 'DDoSProtection',
        '429' => 'RateLimitExceeded',
        '404' => 'ExchangeNotAvailable',
        '409' => 'ExchangeNotAvailable',
        '410' => 'ExchangeNotAvailable',
        '451' => 'ExchangeNotAvailable',
        '500' => 'ExchangeNotAvailable',
        '501' => 'ExchangeNotAvailable',
        '502' => 'ExchangeNotAvailable',
        '520' => 'ExchangeNotAvailable',
        '521' => 'ExchangeNotAvailable',
        '522' => 'ExchangeNotAvailable',
        '525' => 'ExchangeNotAvailable',
        '526' => 'ExchangeNotAvailable',
        '400' => 'ExchangeNotAvailable',
        '403' => 'ExchangeNotAvailable',
        '405' => 'ExchangeNotAvailable',
        '503' => 'ExchangeNotAvailable',
        '530' => 'ExchangeNotAvailable',
        '408' => 'RequestTimeout',
        '504' => 'RequestTimeout',
        '401' => 'AuthenticationError',
        '407' => 'AuthenticationError',
        '511' => 'AuthenticationError',
    );
    public $verbose = false;

    public $apiKey;
    public $secret;
    public $password;
    public $login;
    public $uid;
    public $accountId;
    public $privateKey;
    public $walletAddress;
    public $token; // reserved for HTTP auth in some cases
    public $twofa;

    public $markets_by_id = null;
    public $currencies_by_id = null;
    // prediction-market state (Polymarket, Kalshi, Limitless, Myriad, ...)
    public $outcomes = null;
    public $outcomes_by_id = null;
    public $events = null;
    public $events_by_slug = null;
    public $reloadingEvents = null;
    public $eventsLoading = null;
    public $minFundingAddressLength = 1; // used in check_address
    public $networkAliases = array('ETH' => 'ERC20', 'TRX' => 'TRC20', 'BSC' => 'BEP20', 'BSC20' => 'BEP20', 'CRONOS' => 'CRC20', 'ARB' => 'ARBITRUM', 'ARBONE' => 'ARBITRUM', 'ARBNOVA' => 'ARBITRUM_NOVA'); // alias -> unified network code
    public $substituteCommonCurrencyCodes = true;

    // whether fees should be summed by currency code
    public $reduceFees = true;

    public $timeframes = array();

    public $requiredCredentials = array(
        'apiKey' => true,
        'secret' => true,
        'uid' => false,
        'accountId' => false,
        'login' => false,
        'password' => false,
        'twofa' => false, // 2-factor authentication (one-time password key)
        'privateKey' => false, // "0x"-prefixed hexstring private key for a wallet
        'walletAddress' => false, // "0x"-prefixed hexstring of wallet address
        'token' => false, // reserved for HTTP auth in some cases
    );

    // API methods metainfo
    public $has = array();
    public $features = null;

    public $precisionMode = DECIMAL_PLACES;
    public $paddingMode = NO_PADDING;
    public $number = 'floatval';
    public $handleContentTypeApplicationZip = false;

    public $lastRestRequestTimestamp = 0;
    public $lastRestPollTimestamp = 0;
    public $restRequestQueue = null;
    public $restPollerLoopIsRunning = false;
    public $enableRateLimit = true;
    // rate limiter properties
    public $rateLimiterAlgorithm = 'leakyBucket';  // rollingWindow or leakyBucket
    public $rollingWindowSize = 60000;
    public $enableLastJsonResponse = false;
    public $enableLastHttpResponse = true;
    public $enableLastResponseHeaders = true;
    public $last_http_response = null;
    public $last_json_response = null;
    public $last_response_headers = null;
    public $last_request_headers = null;
    public $last_request_body = null;
    public $last_request_url = null;
    public $fetchHistoryCache = [];
    public $fetchHistoryCacheSize = 0;

    public $rateLimit = 2000;

    public $commonCurrencies = array(
        'XBT' => 'BTC',
        'BCHSV' => 'BSV',
    );

    protected $overriden_methods = array();

    public $urlencode_glue = '&'; // ini_get('arg_separator.output'); // can be overrided by exchange constructor params
    public $urlencode_glue_warning = true;

    public $tokenBucket = null; /* array(
        'delay' => 0.001,
        'capacity' => 1.0,
        'cost' => 1.0,
        'maxCapacity' => 1000,
        'refillRate' => ($this->rateLimit > 0) ? 1.0 / $this->rateLimit : PHP_INT_MAX,
    ); */

    public $baseCurrencies = null;
    public $quoteCurrencies = null;

    public static $exchanges = array(
        'alpaca',
        'apex',
        'aster',
        'backpack',
        'bequant',
        'bigone',
        'binance',
        'binancecoinm',
        'binanceus',
        'binanceusdm',
        'bingx',
        'bit2c',
        'bit2me',
        'bitbank',
        'bitbns',
        'bitfinex',
        'bitflyer',
        'bitget',
        'bithumb',
        'bitopro',
        'bitrue',
        'bitso',
        'bitstamp',
        'bitteam',
        'bittrade',
        'bitvavo',
        'blockchaincom',
        'blofin',
        'btcbox',
        'btcmarkets',
        'btcturk',
        'btse',
        'bullish',
        'bybit',
        'bybiteu',
        'bybitid',
        'cex',
        'coinbase',
        'coinbaseexchange',
        'coinbaseinternational',
        'coincheck',
        'coinmate',
        'coinone',
        'coinsph',
        'coinspot',
        'cryptocom',
        'cryptomus',
        'deepcoin',
        'delta',
        'deribit',
        'derive',
        'digifinex',
        'dydx',
        'extended',
        'fmfwio',
        'foxbit',
        'gate',
        'gateeu',
        'gemini',
        'grvt',
        'hashkey',
        'hibachi',
        'hitbtc',
        'hollaex',
        'htx',
        'hyperliquid',
        'independentreserve',
        'indodax',
        'interactivebrokers',
        'kalshi',
        'kraken',
        'krakenfutures',
        'kucoin',
        'kucoinfutures',
        'latoken',
        'lbank',
        'lighter',
        'luno',
        'mercado',
        'mexc',
        'modetrade',
        'mudrex',
        'myokx',
        'nado',
        'ndax',
        'okx',
        'okxus',
        'onetrading',
        'p2b',
        'pacifica',
        'paradex',
        'paymium',
        'phemex',
        'poloniex',
        'polymarket',
        'revolutx',
        'tokocrypto',
        'toobit',
        'upbit',
        'weex',
        'whitebit',
        'woo',
        'woofipro',
        'xt',
        'zaif',
        'zebpay',
    );

    public static function split($string, $delimiters = array(' ')) {
        return explode($delimiters[0], str_replace($delimiters, $delimiters[0], $string));
    }

    public static function strip($string) {
        return trim($string);
    }

    public static function safe_float($object, $key, $default_value = null) {
        if ($key === null) {
            return $default_value;
        }
        return (isset($object[$key]) && is_numeric($object[$key])) ? floatval($object[$key]) : $default_value;
    }

    public static function safe_string($object, $key, $default_value = null) {
        if ($key === null) {
            return $default_value;
        }
        $val = $object[$key] ?? null;
        if ($val !== null) {
            if (is_string($val)) {
                if ($val !== '') {
                    return $val;
                }
            } else if (is_numeric($val)) {
                return (string)$val;
            }
        }
        return $default_value;
    }

    public static function safe_string_lower($object, $key, $default_value = null) {
        if ($key === null) {
            return $default_value;
        }
        $val = $object[$key] ?? null;
        if ($val !== null) {
            if (is_string($val)) {
                if ($val !== '') {
                    return strtolower($val);
                }
            } else if (is_numeric($val)) {
                return strtolower((string)$val);
            }
        }
        return $default_value;
    }

    public static function safe_string_upper($object, $key, $default_value = null) {
        if ($key === null) {
            return $default_value;
        }
        $val = $object[$key] ?? null;
        if ($val !== null) {
            if (is_string($val)) {
                if ($val !== '') {
                    return strtoupper($val);
                }
            } else if (is_numeric($val)) {
                return strtoupper((string)$val);
            }
        }
        return $default_value;
    }

    public static function safe_integer($object, $key, $default_value = null) {
        if ($key === null) {
            return $default_value;
        }
        return (isset($object[$key]) && is_numeric($object[$key])) ? intval($object[$key]) : $default_value;
    }

    public static function safe_integer_product($object, $key, $factor, $default_value = null) {
        if ($key === null) {
            return $default_value;
        }
        return (isset($object[$key]) && is_numeric($object[$key])) ? (intval($object[$key] * $factor)) : $default_value;
    }

    public static function safe_timestamp($object, $key, $default_value = null) {
        if ($key === null) {
            return $default_value;
        }
        return (isset($object[$key]) && is_numeric($object[$key])) ? (intval($object[$key] * 1000)) : $default_value;
    }

    public static function safe_value($object, $key, $default_value = null) {
        if ($key === null) {
            return $default_value;
        }
        return isset($object[$key]) ? $object[$key] : $default_value;
    }

    // we're not using safe_floats with a list argument as we're trying to save some cycles here
    // we're not using safe_float_3 either because those cases are too rare to deserve their own optimization

    public static function safe_float_2($object, $key1, $key2, $default_value = null) {
        if ($key1 !== null && isset($object[$key1]) && is_numeric($object[$key1])) {
            return (float) $object[$key1];
        }
        if ($key2 !== null && isset($object[$key2]) && is_numeric($object[$key2])) {
            return (float) $object[$key2];
        }
        return $default_value;
    }

    public static function safe_string_2($object, $key1, $key2, $default_value = null) {
        $val = ($key1 !== null) ? ($object[$key1] ?? null) : null;
        if ($val !== null) {
            if (is_string($val)) { if ($val !== '') return $val; }
            else if (is_numeric($val)) return (string)$val;
        }
        $val = ($key2 !== null) ? ($object[$key2] ?? null) : null;
        if ($val !== null) {
            if (is_string($val)) { if ($val !== '') return $val; }
            else if (is_numeric($val)) return (string)$val;
        }
        return $default_value;
    }

    public static function safe_string_lower_2($object, $key1, $key2, $default_value = null) {
        $val = ($key1 !== null) ? ($object[$key1] ?? null) : null;
        if ($val !== null) {
            if (is_string($val)) { if ($val !== '') return strtolower($val); }
            else if (is_numeric($val)) return strtolower((string)$val);
        }
        $val = ($key2 !== null) ? ($object[$key2] ?? null) : null;
        if ($val !== null) {
            if (is_string($val)) { if ($val !== '') return strtolower($val); }
            else if (is_numeric($val)) return strtolower((string)$val);
        }
        return $default_value;
    }

    public static function safe_string_upper_2($object, $key1, $key2, $default_value = null) {
        $val = ($key1 !== null) ? ($object[$key1] ?? null) : null;
        if ($val !== null) {
            if (is_string($val)) { if ($val !== '') return strtoupper($val); }
            else if (is_numeric($val)) return strtoupper((string)$val);
        }
        $val = ($key2 !== null) ? ($object[$key2] ?? null) : null;
        if ($val !== null) {
            if (is_string($val)) { if ($val !== '') return strtoupper($val); }
            else if (is_numeric($val)) return strtoupper((string)$val);
        }
        return $default_value;
    }

    public static function safe_integer_2($object, $key1, $key2, $default_value = null) {
        if ($key1 !== null && isset($object[$key1]) && is_numeric($object[$key1])) {
            return intval($object[$key1]);
        }
        if ($key2 !== null && isset($object[$key2]) && is_numeric($object[$key2])) {
            return intval($object[$key2]);
        }
        return $default_value;
    }

    public static function safe_integer_product_2($object, $key1, $key2, $factor, $default_value = null) {
        if ($key1 !== null && isset($object[$key1]) && is_numeric($object[$key1])) {
            return intval($object[$key1] * $factor);
        }
        if ($key2 !== null && isset($object[$key2]) && is_numeric($object[$key2])) {
            return intval($object[$key2] * $factor);
        }
        return $default_value;
    }

    public static function safe_timestamp_2($object, $key1, $key2, $default_value = null) {
        return static::safe_integer_product_2($object, $key1, $key2, 1000, $default_value);
    }

    public static function safe_value_2($object, $key1, $key2, $default_value = null) {
        if ($key1 !== null && isset($object[$key1])) {
            return $object[$key1];
        }
        if ($key2 !== null && isset($object[$key2])) {
            return $object[$key2];
        }
        return $default_value;
    }

    // safe_method_n family
    public static function safe_float_n($object, $array, $default_value = null) {
        $value = static::get_object_value_from_key_array($object, $array);
        return (isset($value) && is_numeric($value)) ? floatval($value) : $default_value;
    }

    public static function safe_string_n($object, $array, $default_value = null) {
        $value = static::get_object_value_from_key_array($object, $array);
        if ($value !== null) {
            if (is_string($value)) { if ($value !== '') return $value; }
            else if (is_numeric($value)) return (string)$value;
        }
        return $default_value;
    }

    public static function safe_string_lower_n($object, $array, $default_value = null) {
        $value = static::get_object_value_from_key_array($object, $array);
        if ($value !== null) {
            if (is_string($value)) { if ($value !== '') return strtolower($value); }
            else if (is_numeric($value)) return strtolower((string)$value);
        }
        return $default_value;
    }

    public static function safe_string_upper_n($object, $array, $default_value = null) {
        $value = static::get_object_value_from_key_array($object, $array);
        if ($value !== null) {
            if (is_string($value)) { if ($value !== '') return strtoupper($value); }
            else if (is_numeric($value)) return strtoupper((string)$value);
        }
        return $default_value;
    }

    public static function safe_integer_n($object, $array, $default_value = null) {
        $value = static::get_object_value_from_key_array($object, $array);
        return (isset($value) && is_numeric($value)) ? intval($value) : $default_value;
    }

    public static function safe_integer_product_n($object, $array, $factor, $default_value = null) {
        $value = static::get_object_value_from_key_array($object, $array);
        return (isset($value) && is_numeric($value)) ? (intval($value * $factor)) : $default_value;
    }

    public static function safe_timestamp_n($object, $array, $default_value = null) {
        return static::safe_integer_product_n($object, $array, 1000, $default_value);
    }

    public static function safe_value_n($object, $array, $default_value = null) {
        $value = static::get_object_value_from_key_array($object, $array);
        return isset($value) ? $value : $default_value;
    }

    public static function get_object_value_from_key_array($object, $array) {
        foreach ($array as $key) {
            if ($key === null) {
                continue;
            }
            if (isset($object[$key]) && $object[$key] !== '') {
                return $object[$key];
            }
        }
        return null;
    }

    public static function map_to_safe_map($dictionary) {
        return $dictionary;  // wrapper for go
    }

    public static function safe_map_to_map($dictionary) {
        return $dictionary;  // wrapper for go
    }

    public function is_dictionary(mixed $value) {
        if ($value === null) {
            return false;
        }
        return is_array($value) && ($value === [] || !array_is_list($value));
    }

    public static function truncate($number, $precision = 0) {
        $decimal_precision = pow(10, $precision);
        return floor(floatval($number * $decimal_precision)) / $decimal_precision;
    }

    public static function truncate_to_string($number, $precision = 0) {
        if ($precision > 0) {
            $string = sprintf('%.' . ($precision + 1) . 'F', floatval($number));
            list($integer, $decimal) = explode('.', $string);
            $decimal = trim('.' . substr($decimal, 0, $precision), '0');
            if (strlen($decimal) < 2) {
                $decimal = '.0';
            }
            return $integer . $decimal;
        }
        return sprintf('%d', floatval($number));
    }

    public static function uuid16($length = 16) {
        return bin2hex(random_bytes(intval($length / 2)));
    }

    public static function uuid22($length = 22) {
        return static::uuid16($length);
    }

    public static function uuid() {
        // RFC 4122 version 4: set the version nibble to 4 and the variant bits to 10
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }

    public static function parse_timeframe($timeframe) {
        $amount = substr($timeframe, 0, -1);
        $unit = substr($timeframe, -1);
        $scale = 1;
        if ($unit === 'y') {
            $scale = 60 * 60 * 24 * 365;
        } elseif ($unit === 'M') {
            $scale = 60 * 60 * 24 * 30;
        } elseif ($unit === 'w') {
            $scale = 60 * 60 * 24 * 7;
        } elseif ($unit === 'd') {
            $scale = 60 * 60 * 24;
        } elseif ($unit === 'h') {
            $scale = 60 * 60;
        } elseif ($unit === 'm') {
            $scale = 60;
        } elseif ($unit === 's') {
            $scale = 1;
        } else {
            throw new NotSupported('timeframe unit ' . $unit . ' is not supported');
        }
        return $amount * $scale;
    }

    public static function round_timeframe($timeframe, $timestamp, $direction = ROUND_DOWN) {
        $amount = (float) substr($timeframe, 0, -1);
        $unit = substr($timeframe, -1);
        $isIntegerAmount = $amount === floor($amount);
        if ((($unit === 'w') || ($unit === 'M') || ($unit === 'y')) && ($amount >= 1) && $isIntegerAmount) {
            $amount = (int) $amount;
            $date = (new \DateTimeImmutable('@' . ($timestamp / 1000)))->setTimezone(new \DateTimeZone('UTC'));
            if ($unit === 'w') {
                $monday = $date->modify('monday this week')->setTime(0, 0, 0);
                $epochMonday = new \DateTimeImmutable('1970-01-05T00:00:00Z');
                $weeksSinceEpochMonday = (int) (($monday->getTimestamp() - $epochMonday->getTimestamp()) / 604800);
                $rounded = $epochMonday->modify('+' . ((int) (floor($weeksSinceEpochMonday / $amount) * $amount)) . ' weeks');
                if ($direction === ROUND_UP) {
                    $rounded = $rounded->modify('+' . $amount . ' weeks');
                }
            } elseif ($unit === 'M') {
                $monthsSinceYearZero = ((int) $date->format('Y')) * 12 + ((int) $date->format('n')) - 1;
                $roundedMonths = ((int) floor($monthsSinceYearZero / $amount)) * $amount;
                $year = (int) floor($roundedMonths / 12);
                $month = ($roundedMonths % 12) + 1;
                $rounded = $date->setDate($year, $month, 1)->setTime(0, 0, 0);
                if ($direction === ROUND_UP) {
                    $rounded = $rounded->modify('+' . $amount . ' months');
                }
            } else {
                $year = ((int) floor(((int) $date->format('Y')) / $amount)) * $amount;
                $rounded = $date->setDate($year, 1, 1)->setTime(0, 0, 0);
                if ($direction === ROUND_UP) {
                    $rounded = $rounded->modify('+' . $amount . ' years');
                }
            }
            return ((int) $rounded->format('U')) * 1000;
        }
        $ms = static::parse_timeframe($timeframe) * 1000;
        // Get offset based on timeframe in milliseconds
        $offset = $timestamp % $ms;
        return $timestamp - $offset + (($direction === ROUND_UP) ? $ms : 0);
    }

    public static function capitalize($string) {
        return mb_strtoupper(mb_substr($string, 0, 1)) . mb_substr($string, 1);
    }

    public static function is_associative($array) {
        // we can use `array_is_list` instead of old approach: (count(array_filter(array_keys($array), 'is_string')) > 0)
        return is_array($array) && !array_is_list($array);
    }

    public static function omit($array, $keys) {
        if (static::is_associative($array)) {
            $result = $array;
            if (is_array($keys)) {
                foreach ($keys as $key) {
                    unset($result[$key]);
                }
            } else {
                unset($result[$keys]);
            }
            return $result;
        }
        return $array;
    }

    public static function unique($array) {
        return array_unique($array);
    }

    public static function pluck($array, $key) {
        $result = array();
        foreach ($array as $element) {
            if (isset($key, $element)) {
                $result[] = $element[$key];
            }
        }
        return $result;
    }

    public function filter_by($array, $key, $value = null) {
        // mirrors the strict comparison of the typescript filterBy, an absent
        // key counts as null so it matches the null filter and nothing else
        $result = array();
        foreach ($array as $element) {
            $elementValue = isset($element[$key]) ? $element[$key] : null;
            if ($elementValue === $value) {
                $result[] = $element;
            }
        }
        return $result;
    }

    public static function group_by($array, $key) {
        $result = array();
        foreach ($array as $element) {
            if (isset($element[$key]) && !is_null($element[$key])) {
                if (!isset($result[$element[$key]])) {
                    $result[$element[$key]] = array();
                }
                $result[$element[$key]][] = $element;
            }
        }
        return $result;
    }

    public static function index_by($array, $key) {
        $result = array();
        foreach ($array as $element) {
            if (isset($element[$key])) {
                $result[$element[$key]] = $element;
            }
        }
        return $result;
    }

    public static function sort_by($arrayOfArrays, $key, $descending = false, $default = 0) {
        $descending = $descending ? -1 : 1;
        usort($arrayOfArrays, function ($a, $b) use ($key, $descending, $default) {
            $first = isset($a[$key]) ? $a[$key] : $default;
            $second = isset($b[$key]) ? $b[$key] : $default;
            if ($first == $second) {
                return 0;
            }
            return $first < $second ? -$descending : $descending;
        });
        return $arrayOfArrays;
    }

    public static function sort_by_2($arrayOfArrays, $key1, $key2, $descending = false) {
        $descending = $descending ? -1 : 1;
        usort($arrayOfArrays, function ($a, $b) use ($key1, $key2, $descending) {
            if ($a[$key1] == $b[$key1]) {
                if ($a[$key2] == $b[$key2]) {
                    return 0;
                }
                return $a[$key2] < $b[$key2] ? -$descending : $descending;
            }
            return $a[$key1] < $b[$key1] ? -$descending : $descending;
        });
        return $arrayOfArrays;
    }

    public static function array_concat() {
        return call_user_func_array('array_merge', array_filter(func_get_args(), 'is_array'));
    }

    public static function in_array($needle, $haystack) {
        return in_array($needle, $haystack, true);
    }

    public static function to_array($object) {
        if ($object instanceof \JsonSerializable) {
            $object = $object->jsonSerialize();
        }
        return array_values($object);
    }

    public static function is_empty($object) {
        if ($object === null) {
            return true;
        }
        if (is_countable($object)) {
            return count($object) === 0;
        }
        if (is_object($object)) {
            return count(get_object_vars($object)) === 0;
        }
        return false;
    }

    public static function keysort($array) {
        $result = $array;
        ksort($result, SORT_STRING);
        return $result;
    }

    public static function sort($array) {
        $result = $array;
        sort($result);
        return $result;
    }

    public static function extract_params($string) {
        if (preg_match_all('/{([\w-]+)}/u', $string, $matches)) {
            return $matches[1];
        }
        return [];
    }


    public static function uuid5($namesp, $name) {
        return "";
    }

    public static function implode_params($string, $params) {
        if (static::is_associative($params)) {
            foreach ($params as $key => $value) {
                if (gettype($value) !== 'array') {
                    $string = implode($value, mb_split('{' . preg_quote($key) . '}', $string));
                }
            }
        }
        return $string;
    }

    public static function extend(...$args) {
        // array_replace instead of array_merge: extend() implements dictionary merging with
        // right-operand precedence, and array_merge silently REINDEXES numeric keys, wiping
        // maps keyed by numeric strings (e.g. options['networksById'] built from evm chain
        // ids like 42161/56/1 in afterConstruct) into plain 0..n-1 lists.
        // array_replace preserves keys and has identical semantics for string-keyed dicts.
        // see https://github.com/ccxt/ccxt/pull/29549
        return array_replace(...$args);
    }

    public static function deep_extend() {
        // extend associative dictionaries only, replace everything else
        // (optimized: https://github.com/ccxt/ccxt/pull/26277)
        $out = null;
        $args = func_get_args();

        foreach ($args as $arg) {
            if (is_array($arg)) {
                if (empty($arg) || !array_is_list($arg)) {
                    // It's associative or empty
                    if (!is_array($out) || array_is_list($out)) {
                        $out = [];
                    }
                    foreach ($arg as $k => $v) {
                        $out[$k] = isset($out[$k]) && is_array($out[$k]) && is_array($v) &&
                            (empty($v) || !array_is_list($v)) && (empty($out[$k]) || !array_is_list($out[$k]))
                            ? static::deep_extend($out[$k], $v)
                            : $v;
                    }
                } else {
                    $out = $arg;
                }
            } else {
                $out = $arg;
            }
        }
        return $out;
    }

    public static function sum() {
        return array_sum(array_filter(func_get_args(), function ($x) {
            return isset($x) ? $x : 0;
        }));
    }

    public function aggregate($bidasks) {
        $result = array();

        foreach ($bidasks as $bidask) {
            if ($bidask[1] > 0) {
                $price = (string) $bidask[0];
                $result[$price] = array_key_exists($price, $result) ? $result[$price] : 0;
                $result[$price] += $bidask[1];
            }
        }

        $output = array();

        foreach ($result as $key => $value) {
            $output[] = array(floatval($key), floatval($value));
        }

        return $output;
    }

    public static function urlencode_base64($string) {
        return preg_replace(array('#[=]+$#u', '#\+#u', '#\\/#'), array('', '-', '_'), \base64_encode($string));
    }

    public function urlencode($array, $sort = false) {
        foreach ($array as $key => $value) {
            if (is_bool($value)) {
                $array[$key] = var_export($value, true);
            }
        }
        return http_build_query($array, '', $this->urlencode_glue, PHP_QUERY_RFC3986);
    }

    public function urlencode_nested($array) {
        return str_replace(array('%5B', '%5D'), array('[', ']'), $this->urlencode($array));
    }

    public function urlencode_with_array_repeat($array) {
        return preg_replace('/%5B\d*%5D/', '', $this->urlencode($array));
    }

    public function rawencode($array, $sort = false) {
        return urldecode($this->urlencode($array));
    }

    public static function encode_uri_component($string) {
        return urlencode($string);
    }

    public static function url($path, $params = array()) {
        $result = static::implode_params($path, $params);
        $query = static::omit($params, static::extract_params($path));
        if ($query) {
            $result .= '?' . static::urlencode($query);
        }
        return $result;
    }

    public static function seconds() {
        return time();
    }

    public static function milliseconds() {
        if (PHP_INT_SIZE == 4) {
            return static::milliseconds32();
        } else {
            return static::milliseconds64();
        }
    }

    public static function milliseconds32() {
        list($msec, $sec) = explode(' ', microtime());
        // raspbian 32-bit integer workaround
        // https://github.com/ccxt/ccxt/issues/5978
        // return (int) ($sec . substr($msec, 2, 3));
        return $sec . substr($msec, 2, 3);
    }

    public static function milliseconds64() {
        list($msec, $sec) = explode(' ', microtime());
        // this method will not work on 32-bit raspbian
        return (int) ($sec . substr($msec, 2, 3));
    }

    public static function microseconds() {
        list($msec, $sec) = explode(' ', microtime());
        return $sec . str_pad(substr($msec, 2, 6), 6, '0');
    }

    public static function iso8601($timestamp = null) {
        if (!isset($timestamp)) {
            return null;
        }
        if (is_float($timestamp)) {
            // reject NaN / +-INF (and out-of-range magnitudes) before the lossy int cast
            if (!is_finite($timestamp) || $timestamp < 0 || $timestamp > 8640000000000000) {
                return null;
            }
            $timestamp = (int) floor($timestamp);
        }
        else if (is_string($timestamp)) {
            // only plain-integer strings are accepted, e.g. '1755432123456' (not '123abc' or '')
            if (!preg_match('/^[0-9]+$/', $timestamp)) {
                return null;
            }
            $timestamp = (int) $timestamp;
        }
        if (!is_int($timestamp) || $timestamp < 0 || $timestamp > 8640000000000000) {
            return null;
        }
        $result = gmdate('c', intdiv($timestamp, 1000));
        $msec = $timestamp % 1000;
        $result = str_replace('+00:00', sprintf('.%03dZ', $msec), $result);
        return $result;
    }

    public static function parse_date($timestamp) {
        return static::parse8601($timestamp);
    }

    public static function parse8601($timestamp = null) {
        if (!isset($timestamp)) {
            return null;
        }
        if (!$timestamp || !is_string($timestamp)) {
            return null;
        }
        $timedata = date_parse($timestamp);
        if (!$timedata || $timedata['error_count'] > 0 || $timedata['warning_count'] > 0 || (isset($timedata['relative']) && count($timedata['relative']) > 0)) {
            return null;
        }
        if (($timedata['hour'] === false) ||
            ($timedata['minute'] === false) ||
            ($timedata['second'] === false) ||
            ($timedata['year'] === false) ||
            ($timedata['month'] === false) ||
            ($timedata['day'] === false)
        ) {
            return null;
        }
        $time = strtotime($timestamp);
        if ($time === false) {
            return null;
        }
        $time *= 1000;
        if (preg_match('/\.(?<milliseconds>[0-9]{1,3})/', $timestamp, $match)) {
            $time += (int) str_pad($match['milliseconds'], 3, '0', STR_PAD_RIGHT);
        }
        return $time;
    }

    public static function ymd($timestamp, $infix = '-', $fullYear = true) {
        $yearFormat = $fullYear ? 'Y' : 'y';
        return gmdate($yearFormat . $infix . 'm' . $infix . 'd', (int) floor($timestamp / 1000));
    }

    public static function yymmdd($timestamp, $infix = '') {
        return static::ymd($timestamp, $infix, false);
    }

    public static function yyyymmdd($timestamp, $infix = '-') {
        return static::ymd($timestamp, $infix, true);
    }

    public static function ymdhms($timestamp, $infix = ' ') {
        return gmdate('Y-m-d\\' . $infix . 'H:i:s', (int) floor($timestamp / 1000));
    }
    public static function string_to_binary(string $buff): string {
        return mb_convert_encoding($buff, 'UTF-8');
    }

    public static function binary_to_string(string $buff): string {
        return mb_convert_encoding($buff, 'UTF-8');
    }

    public static function binary_concat() {
        return implode('', func_get_args());
    }

    public static function binary_concat_array($arr) {
        return implode('', $arr);
    }

    public static function binary_to_base64($binary) {
        return \base64_encode($binary);
    }

    public static function string_to_base64($str) {
        return \base64_encode($str);
    }

    public static function base64_to_binary($str) {
        return \base64_decode($str);
    }

    public static function base16_to_binary($data) {
        return hex2bin($data);
    }

    public static function binary_to_base16($data) {
        return bin2hex($data);
    }

    public static function int_to_base16($integer) {
        // BN::toString(16) pads to an even length, strip it to match number.toString(16)
        if ($integer instanceof BN) {
            $hex = ltrim($integer->toString(16), '0'); // e.g. mod_pow results, 2048-bit values do not fit an int
            return ($hex === '') ? '0' : $hex;
        }
        if (is_string($integer) && !is_numeric($integer)) {
            return dechex($integer); // keeps the previous TypeError for non-numeric input
        }
        if (is_string($integer) && (strlen(ltrim($integer, '-')) > 18)) {
            $hex = ltrim((new BN($integer, 10))->toString(16), '0'); // decimal strings above PHP_INT_MAX
            return ($hex === '') ? '0' : $hex;
        }
        return dechex($integer);
    }

    public static function json($data, $params = array()) {
        $options = array(
            'convertArraysToObjects' => JSON_FORCE_OBJECT,
            // other flags if needed...
        );
        $flags = JSON_UNESCAPED_SLASHES;
        foreach ($options as $key => $value) {
            if (array_key_exists($key, $params) && $params[$key]) {
                $flags |= $options[$key];
            }
        }
        return json_encode($data, $flags);
    }

    public static function is_json_encoded_object($input) {
        try {
            return isset($input[0]) &&
                // (strlen($input) >= 2) && // commented: https://github.com/ccxt/ccxt/pull/28193
                (('{' === $input[0]) || ('[' === $input[0]));
        } catch (\Throwable $e) {
            return false;
        }
    }

    public static function encode($input) {
        return $input;
    }

    public static function decode($input) {
        return $input;
    }

    public function __construct($options = array()) {

        // todo auto-camelcasing for methods in PHP
        // $method_names = get_class_methods ($this);
        // foreach ($method_names as $method_name) {
        //     if ($method_name) {
        //         if (($method_name[0] != '_') && ($method_name[-1] != '_') && (mb_strpos ($method_name, '_') !== false)) {
        //             $parts = explode ('_', $method_name);
        //             $camelcase = $parts[0];
        //             for ($i = 1; $i < count ($parts); $i++) {
        //                 $camelcase .= static::capitalize ($parts[$i]);
        //             }
        //             // $this->$camelcase = $this->$method_name;
        //             // echo $method_name . " " . method_exists ($this, $method_name) . " " . $camelcase . " " . method_exists ($this, $camelcase) . "\n";
        //         }
        //     }
        // }

        $this->options = $this->get_default_options();

        $this->urlencode_glue = ini_get('arg_separator.output'); // can be overrided by exchange constructor params

        $options = array_replace_recursive($this->describe(), $options);
        if ($options) {
            foreach ($options as $key => $value) {
                $this->{$key} =
                    (property_exists($this, $key) && is_array($this->{$key}) && is_array($value)) ?
                    array_replace_recursive($this->{$key}, $value) :
                    $value;
            }
        }

        if ($this->urlencode_glue !== '&') {
            if ($this->urlencode_glue_warning) {
                throw new ExchangeError($this->id . ' warning! The glue symbol for HTTP queries ' .
                    ' is changed from its default value & to ' . $this->urlencode_glue . ' in php.ini' .
                    ' (arg_separator.output) or with a call to ini_set prior to this message. If that' .
                    ' was the intent, you can acknowledge this warning and silence it by setting' .
                    " 'urlencode_glue_warning' => false or 'urlencode_glue' => '&' with exchange constructor params");
            }
        }

        $this->after_construct($options);
    }

    public function init_throttler() {
        // stub in sync php
    }

    public static function underscore($camelcase) {
        // handle edgecase: fetchADLRank -> fetch_adl_rank
        if ($camelcase == 'fetchADLRank') {
            return 'fetch_adl_rank';
        }
        if ($camelcase == 'fetchPositionADLRank') {
            return 'fetch_position_adl_rank';
        }
        if ($camelcase == 'fetchPositionsADLRank') {
            return 'fetch_positions_adl_rank';
        }
        if ($camelcase == 'watchADLRank') {
            return 'watch_adl_rank';
        }
        if ($camelcase == 'watchPositionADLRank') {
            return 'watch_position_adl_rank';
        }
        if ($camelcase == 'watchPositionsADLRank') {
            return 'watch_positions_adl_rank';
        }
        if ($camelcase == 'watchADLEvent') {
            return 'watch_adl_event';
        }
        if ($camelcase == 'watchADLEvents') {
            return 'watch_adl_events';
        }
        if ($camelcase == 'watchMyADLEvent') {
            return 'watch_my_adl_event';
        }
        if ($camelcase == 'watchMyADLEvents') {
            return 'watch_my_adl_events';
        }
        // handle edgecase: isUTAEnabled -> is_uta_enabled
        if ($camelcase == 'isUTAEnabled') {
            return 'is_uta_enabled';
        }
        // conversion fooBar10OHLCV2Candles → foo_bar10_ohlcv2_candles
        $underscore = preg_replace_callback('/[a-z0-9][A-Z]/m', function ($x) {
            return $x[0][0] . '_' . $x[0][1];
        }, $camelcase);
        return strtolower($underscore);
    }

    public function camelcase($underscore) {
        // todo: write conversion foo_bar10_ohlcv2_candles → fooBar10OHLCV2Candles
        throw new NotSupported($this->id . ' camelcase() is not supported yet');
    }
    public static function hash($request, $type = 'md5', $digest = 'hex') {
        $base64 = ('base64' === $digest);
        $binary = ('binary' === $digest);
        $raw_output = ($binary || $base64) ? true : false;
        if ($type === 'keccak') {
            $hash = Keccak::hash($request, 256, $raw_output);
        } else {
            $hash = \hash($type, $request, $raw_output);
        }
        if ($base64) {
            $hash = \base64_encode($hash);
        }
        return $hash;
    }

    public static function hmac($request, $secret, $type = 'sha256', $digest = 'hex') {
        $base64 = ('base64' === $digest);
        $binary = ('binary' === $digest);
        $hmac = \hash_hmac($type, $request, $secret, ($binary || $base64) ? true : false);
        if ($base64) {
            $hmac = \base64_encode($hmac);
        }
        return $hmac;
    }

    public static function jwt($request, $secret, $algorithm = 'sha256', $is_rsa = false, $opts = []) {
        $alg = ($is_rsa ? 'RS' : 'HS') . mb_substr($algorithm, 3, 3);
        if (array_key_exists('alg', $opts)) {
            $alg = $opts['alg'];
        }
        $headerOptions = array(
            'alg' => $alg,
            'typ' => 'JWT',
        );
        if (array_key_exists('kid', $opts)) {
            $headerOptions['kid'] = $opts['kid'];
        }
        if (array_key_exists('nonce', $opts)) {
            $headerOptions['nonce'] = $opts['nonce'];
        }
        $encodedHeader = static::urlencode_base64(json_encode($headerOptions));
        $encodedData = static::urlencode_base64(json_encode($request, JSON_UNESCAPED_SLASHES));
        $token = $encodedHeader . '.' . $encodedData;
        $algoType = mb_substr($alg, 0, 2);
        if ($is_rsa || $algoType === 'RS') {
            $signature = \base64_decode(static::rsa($token, $secret, $algorithm));
        } else if ($algoType === 'ES') {
            $signed = static::ecdsa($token, $secret, 'p256', $algorithm);
            $signature = hex2bin(str_pad($signed['r'], 64, '0', STR_PAD_LEFT) . str_pad($signed['s'], 64, '0', STR_PAD_LEFT));
        } else if ($algoType === 'Ed') {
            $signed = static::eddsa($token, $secret);
            $signature = static::base64_to_base64url($signed);
            return $token . '.' . $signature; // eddsa returns the value  already as a base64 string
        } else {
            $signature = static::hmac($token, $secret, $algorithm, 'binary');
        }
        return $token . '.' . static::urlencode_base64($signature);
    }

    public function init_file_system() {
        // file io is synchronous in php, nothing to load before the first read_file call
        return null;
    }

    public function get_temp_dir(): string {
        $tmp = realpath(sys_get_temp_dir()) ?: '';
        return str_ends_with($tmp, DIRECTORY_SEPARATOR) ? $tmp : $tmp . DIRECTORY_SEPARATOR;
    }


    public function ensure_whitelisted_file(string $filePath) {
        $sanitized = basename($filePath);
        $exts = array('ccxtfile', 'pem', 'wasm');
        foreach ($exts as $ext) {
            if (str_ends_with($sanitized, '.' . $ext)) {
                return;
            }
        }
        throw new \RuntimeException('invalid file path: ' . $filePath . ', allowed extensions are: ' . implode(' | ', $exts));
    }

    public function read_file(string $filePath) {
        $this->ensure_whitelisted_file($filePath);
        if (!file_exists($filePath)) {
            throw new \Exception("File not found: $filePath");
        }
        return file_get_contents($filePath);
    }

    public function write_file(string $path, string $data) {
        $this->ensure_whitelisted_file($path);
        $dir = dirname($path);
        if (!is_dir($dir)) {
            mkdir($dir, 0777, true);
        }
        file_put_contents($path, $data);
        return true;
    }

    public function exists_file(string $path) {
        $this->ensure_whitelisted_file($path);
        return file_exists($path);
    }

    public function add_fetch_cache($data) {
        if ($this->fetchHistoryCacheSize <= 0) {
            return;
        }
        if (count($this->fetchHistoryCache) >= $this->fetchHistoryCacheSize) {
            array_shift($this->fetchHistoryCache);
        }
        $this->fetchHistoryCache[] = $data;
    }

    public function get_fetch_cache() {
        return $this->fetchHistoryCache;
    }

    public static function base64_to_base64url(string $base64, bool $stripPadding = true): string {
        $base64url = strtr($base64, '+/', '-_');

        if ($stripPadding) {
            $base64url = rtrim($base64url, '=');
        }

        return $base64url;
    }

    public static function rsa($request, $secret, $alg = 'sha256', $padding = 'pkcs1') {
        $algorithms = array(
            'sha256' => \OPENSSL_ALGO_SHA256,
            'sha384' => \OPENSSL_ALGO_SHA384,
            'sha512' => \OPENSSL_ALGO_SHA512,
        );
        if (!array_key_exists($alg, $algorithms)) {
            throw new ExchangeError($alg . ' is not a supported rsa signing algorithm.');
        }
        if ($padding === 'pss') {
            return static::rsaPss($request, $secret, $alg);
        }
        $algName = $algorithms[$alg];
        $signature = null;
        \openssl_sign($request, $signature, $secret, $algName);
        return \base64_encode($signature);
    }

    public static function decrypt_private_key($encryptionPrivKey, $encryptionSecret) {
        // RSA PKCS#1 v1.5 decryption of a base64-encoded ciphertext with a PEM RSA private key,
        // same as node's crypto.privateDecrypt({ key, padding: RSA_PKCS1_PADDING }, base64.decode(secret))
        $decrypted = null;
        if (!\openssl_private_decrypt(\base64_decode($encryptionSecret), $decrypted, $encryptionPrivKey, \OPENSSL_PKCS1_PADDING)) {
            throw new ExchangeError('decrypt_private_key() failed: ' . \openssl_error_string());
        }
        return $decrypted;
    }

    public static function mgf1($seed, $maskLen, $alg = 'sha256') {
        $hLen = strlen(\hash($alg, '', true));
        $output = '';
        $counter = 0;
        $iterations = intval(ceil($maskLen / $hLen));
        while ($counter < $iterations) {
            $C = pack('N', $counter);
            $output .= \hash($alg, $seed . $C, true);
            $counter++;
        }
        return substr($output, 0, $maskLen);
    }

    public static function rsaPss($request, $secret, $alg = 'sha256') {
        // ext-openssl has no native RSASSA-PSS, so encode EMSA-PSS (PKCS#1 v2.1 9.1.1)
        // manually and apply the raw RSA primitive via openssl_private_encrypt + NO_PADDING.
        $key = \openssl_pkey_get_private($secret);
        if ($key === false) {
            throw new ExchangeError('rsaPss: invalid private key');
        }
        $details = \openssl_pkey_get_details($key);
        $modBits = $details['bits'];
        $hLen = strlen(\hash($alg, '', true));
        $sLen = $hLen;
        $emBits = $modBits - 1;
        $emLen = intval(ceil($emBits / 8));
        $mHash = \hash($alg, $request, true);
        $salt = \random_bytes($sLen);
        $mPrime = str_repeat("\x00", 8) . $mHash . $salt;
        $H = \hash($alg, $mPrime, true);
        $dbLen = $emLen - $hLen - 1;
        $psLen = $emLen - $sLen - $hLen - 2;
        $db = str_repeat("\x00", $psLen) . "\x01" . $salt;
        $dbMask = static::mgf1($H, $dbLen, $alg);
        $maskedDb = $db ^ $dbMask;
        $bitsToZero = 8 * $emLen - $emBits;
        $maskedDb[0] = chr(ord($maskedDb[0]) & (0xFF >> $bitsToZero));
        $em = $maskedDb . $H . "\xbc";
        $modLen = intval(($modBits + 7) >> 3);
        $em = str_pad($em, $modLen, "\x00", STR_PAD_LEFT);
        $signature = null;
        \openssl_private_encrypt($em, $signature, $key, \OPENSSL_NO_PADDING);
        return \base64_encode($signature);
    }

    public static function ecdsa($request, $secret, $algorithm = 'p256', $hash = null, $fixedLength = false) {
        $digest = $request;
        if ($hash !== null) {
            $digest = static::hash($request, $hash, 'hex');
        }
        if (preg_match('/^-----BEGIN EC PRIVATE KEY-----\s([\w\d+=\/\s]+)\s-----END EC PRIVATE KEY-----/', $secret, $match) >= 1) {
            $pemKey = $match[1];
            // SEC1 ECPrivateKey ::= SEQUENCE { version INTEGER, privateKey OCTET STRING,
            //   parameters [0] EXPLICIT ECParameters OPTIONAL, publicKey [1] EXPLICIT BIT STRING OPTIONAL }
            $decodedPemKey = (new ASN1())->decodeBER(base64_decode($pemKey))[0] ?? null;
            if (!is_array($decodedPemKey) || $decodedPemKey['type'] !== ASN1::TYPE_SEQUENCE || !isset($decodedPemKey['content'][1]) || $decodedPemKey['content'][1]['type'] !== ASN1::TYPE_OCTET_STRING) {
                throw new Exception('Invalid EC private key');
            }
            $secret = bin2hex($decodedPemKey['content'][1]['content']);
            foreach ($decodedPemKey['content'] as $element) {
                if (isset($element['constant']) && $element['constant'] === 0) {
                    $params = $element['content'][0] ?? null;
                    if (!is_array($params) || $params['type'] !== ASN1::TYPE_OBJECT_IDENTIFIER) throw new Exception('Unsupported curve');
                    $oid = $params['content'];
                    $supportedCurve = array(
                        '1.3.132.0.10' => 'secp256k1',
                        '1.2.840.10045.3.1.7' => 'p256',
                    );
                    if (!array_key_exists($oid, $supportedCurve)) throw new Exception('Unsupported curve');
                    $algorithm = $supportedCurve[$oid];
                }
            }
        }
        $ec = new EC(strtolower($algorithm));
        $key = $ec->keyFromPrivate(ltrim($secret, '0x'));
        $ellipticSignature = $key->sign($digest, 'hex', array('canonical' => true));
        $count = new BN('0');
        $minimumSize = (new BN('1'))->shln(8 * 31)->sub(new BN('1'));
        while ($fixedLength && ($ellipticSignature->r->gt($ec->nh) || $ellipticSignature->r->lte($minimumSize) || $ellipticSignature->s->lte($minimumSize))) {
            $ellipticSignature = $key->sign($digest, 'hex', array('canonical' => true, 'extraEntropy' => $count->toArray('le', 32)));
            $count = $count->add(new BN('1'));
        }
        $signature = array(
            'r' =>  $ellipticSignature->r->bi->toHex(),
            's' => $ellipticSignature->s->bi->toHex(),
            'v' => $ellipticSignature->recoveryParam,
        );
        return $signature;
    }

    public static function eddsa($request, $secret, $algorithm = 'ed25519') {
        if (preg_match('/^-----BEGIN PRIVATE KEY-----\s(\S{64})\s-----END PRIVATE KEY-----$/', $secret, $match) >= 1) {
            // trim pem header from 48 bytes -> 32 bytes
            // in hex so 96 chars -> 64 chars
            $hex_secret = substr(bin2hex(base64_decode($match[1])), 32);
        } else {
            $hex_secret = bin2hex($secret);
        }
        $message = static::encode($request);
        $seed = hex2bin($hex_secret);
        // libsodium produces the same RFC 8032 signature as the pure-PHP curve and is far faster
        if (($algorithm === 'ed25519') && function_exists('sodium_crypto_sign_detached') && (strlen($seed) === SODIUM_CRYPTO_SIGN_SEEDBYTES)) {
            $keypair = sodium_crypto_sign_seed_keypair($seed);
            return static::binary_to_base64(sodium_crypto_sign_detached($message, sodium_crypto_sign_secretkey($keypair)));
        }
        $curve = new EdDSA($algorithm);
        $signature = $curve->sign(bin2hex($message), $hex_secret);
        return static::binary_to_base64(static::base16_to_binary($signature->toHex()));
    }

    public static function random_bytes($length) {
        return bin2hex(random_bytes($length));
    }

    public function eth_abi_encode($types, $args) {
        $typedDataEncoder = new TypedDataEncoder();
        $abiEncoder = $typedDataEncoder->ethabi;
        // workaround to replace array() with []
        $types = preg_replace('/array\(\)/', '[]', $types);
        return hex2bin(str_replace('0x', '', $abiEncoder->encodeParameters($types, $args)));
    }

    public function eth_encode_structured_data($domainData, $messageTypes, $messageData) {
        $typedDataEncoder = new TypedDataEncoder();
        return hex2bin('1901') . hex2bin(str_replace('0x', '', $typedDataEncoder->hashDomain($domainData))) . hex2bin(str_replace('0x', '', $typedDataEncoder->hashEIP712Message($messageTypes, $messageData)));
    }

    public function eth_get_address_from_private_key($private_key) {
        /**
         * Derives the Ethereum address from a private key.
         *
         * @param string $private_key A "0x"-prefixed hexstring private key
         * @return string The corresponding Ethereum address as a "0x"-prefixed hex string
         */
        // Remove "0x" prefix if present
        $clean_private_key = self::remove0x_prefix($private_key);

        // Use Elliptic\EC to get the public key (secp256k1 curve)
        $ec = new EC('secp256k1');
        $key = $ec->keyFromPrivate($clean_private_key, 'hex');

        // Get uncompressed public key and remove the '04' prefix
        $public_key_uncompressed = $key->getPublic(false, 'hex');
        $public_key_bytes = substr($public_key_uncompressed, 2); // Remove '04' prefix

        // Hash the public key with Keccak256
        $address_hash = Keccak::hash(hex2bin($public_key_bytes), 256);

        // Take the last 20 bytes (40 hex chars) as the address
        $address_hex = '0x' . substr($address_hash, -40);
        return $address_hex;
    }

    public function retrieve_stark_account($signature, $accountClassHash, $accountProxyClassHash) {
        $privateKey = Key::ethSigToPrivate($signature);
        $publicKey = Key::getStarkKey($privateKey);
        $calldata = [
            $accountClassHash,
            Hash::getSelectorFromName("initialize"),
            2,
            $publicKey,
            0,
        ];

        $address = Hash::computeAddress(
            $accountProxyClassHash,
            $calldata,
            $publicKey,
        );
        return [
            'privateKey' => $privateKey,
            'publicKey' => $publicKey,
            'address' => $address
        ];
    }

    public function convert_to_big_int($strVal) {
        // floatval is not big number, we should return BN\BN in the future
        // for now return string (only used in derive)
        return $strVal;
    }

    public function starknet_encode_structured_data($domain, $messageTypes, $messageData, $address) {
        if (count($messageTypes) > 1) {
            throw new NotSupported($this->id + 'starknetEncodeStructuredData only support single type');
        }
        $msgHash = TypedData::messageHash($domain, $messageTypes, $messageData, $address);
        return $msgHash;
    }

    public function starknet_sign($msg_hash, $pri) {
        # // TODO: unify to ecdsa
        $signature = Curve::sign('0x' . $pri, $msg_hash);
        return $this->json($signature);
    }

    public function extended_starknet_sign($msg_hash, $pri) {
        $messageHash = $this->remove0x_prefix($msg_hash);
        $privateKey = '0x' . $this->remove0x_prefix($pri);
        $signature = Curve::sign($privateKey, $messageHash);
        return $this->json(array(
            (new BN($signature[0], 16))->toString(10),
            (new BN($signature[1], 16))->toString(10),
        ));
    }

    public function extended_starknet_get_selector_from_name($name) {
        return '0x' . Hash::getSelectorFromName($name);
    }

    public function extended_starknet_compute_poseidon_hash_on_elements($data) {
        return Hash::computePoseidonHashOnElements($data);
    }

    public function load_lighter_library_helper($path, $chainId, $privateKey, $apiKeyIndex, $accountIndex, $createClient = false) {
        if ($path == null || $path == '') {
            throw new ExchangeError($this->id . ' load_lighter_library() requires a path to the lighter library. The binaries this version of ccxt is built against are in the ccxt repository under "ts/src/test/static/binaries", they can also be downloaded here https://github.com/elliottech/lighter-python/tree/main/lighter/signers. Please download the appropriate library for your system and provide the path to it, the binary has to match your ccxt version.\nExample: exchange.options["libraryPath"] = "path/to/lighter-signer-linux-arm64.so"');
        }
        $lighterSigner = Signer::getInstance($path);

        if ($createClient) {
            $this->lighter_create_client(
                $lighterSigner,
                $chainId,
                $privateKey,
                $apiKeyIndex,
                $accountIndex
            );
        }
        return $lighterSigner;
    }

    public function lighter_create_client($signer, $chainId, $privateKey, $apiKeyIndex, $accountIndex) {
        $url = $this->implode_hostname($this->urls['api']['public']);
        $error = $signer->createClient(
            $url,
            $privateKey,
            $chainId,
            $apiKeyIndex,
            $accountIndex
        );
        $this->check_lighter_signer_error('lighter_create_client', array( 'err' => $error ), array(
            'api_key_index' => $apiKeyIndex,
            'account_index' => $accountIndex,
        ));
        return $signer;
    }

    public function check_lighter_signer_error($method, $result, $request = null) {
        $error = (is_array($result) && array_key_exists('err', $result)) ? $result['err'] : null;
        if (($error === null) || ($error === '')) {
            return;
        }
        $message = $method . '() failed with error: ' . $error;
        // the native signer keeps one client per (apiKeyIndex, accountIndex) pair, so this
        // particular error means it was called with indices it has no client for. When the
        // indices it reports are not the ones ccxt passed, the signer binary is not the one
        // this version of ccxt binds against and the arguments are landing in the wrong slots
        if (mb_strpos($error, 'client is not created for') !== false) {
            $passed = '';
            if ($request !== null) {
                $passed = ' ccxt signed this request with apiKeyIndex: ' . $this->safe_string($request, 'api_key_index') . ' accountIndex: ' . $this->safe_string($request, 'account_index') . '.';
            }
            $message .= '.' . $passed . ' If those indices are not the ones reported above then the signer library set in options["libraryPath"] is not the one this version of ccxt binds against. The signer has to match this version of ccxt: use the binaries ccxt is tested against, in the ccxt repository under "ts/src/test/static/binaries", or upgrade ccxt if your binary is newer than it.';
        }
        throw new ExchangeError($message);
    }

    public function load_lighter_library($path, $chainId, $privateKey, $apiKeyIndex, $accountIndex, $createClient = false) {
        return $this->load_lighter_library_helper($path, $chainId, $privateKey, $apiKeyIndex, $accountIndex, $createClient);
    }

    public function lighter_sign_create_grouped_orders($signer, $request) {
        $orders = $request['orders'];
        $orders_arr = array();
        foreach ($orders as $order) {
            $orders_arr[] = array(
                'MarketIndex' => $order['market_index'],
                'ClientOrderIndex' => $order['client_order_index'],
                'BaseAmount' => $order['base_amount'],
                'Price' => $order['avg_execution_price'],
                'IsAsk' => $order['is_ask'],
                'Type' => $order['order_type'],
                'TimeInForce' => $order['time_in_force'],
                'ReduceOnly' => $order['reduce_only'],
                'TriggerPrice' => $order['trigger_price'],
                'OrderExpiry' => $order['order_expiry'],
            );
        }
        $result = $signer->signCreateGroupedOrders(
            $request['grouping_type'],
            $orders_arr,
            $this->safe_integer($request, 'integrator_account_index', 0),
            $this->safe_integer($request, 'integrator_taker_fee', 0),
            $this->safe_integer($request, 'integrator_maker_fee', 0),
            $this->safe_integer($request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
            $this->safe_integer($request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_create_grouped_orders', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_create_order($signer, $request) {
        $result = $signer->signCreateOrder(
            $request['market_index'],
            $request['client_order_index'],
            $request['base_amount'],
            $request['avg_execution_price'],
            $request['is_ask'],
            $request['order_type'],
            $request['time_in_force'],
            $request['reduce_only'],
            $request['trigger_price'],
            $request['order_expiry'],
            $this->safe_integer($request, 'integrator_account_index', 0),
            $this->safe_integer($request, 'integrator_taker_fee', 0),
            $this->safe_integer($request, 'integrator_maker_fee', 0),
            $this->safe_integer($request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
            $this->safe_integer($request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_create_order', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_cancel_order($signer, $request) {
        $result = $signer->signCancelOrder(
            $request['market_index'],
            $request['order_index'],
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_cancel_order', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_withdraw($signer, $request) {
        $result = $signer->signWithdraw(
            $request['asset_index'],
            $request['route_type'],
            $request['amount'],
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_withdraw', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_create_sub_account($signer, $request) {
        $result = $signer->signCreateSubAccount(
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_create_sub_account', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_cancel_all_orders($signer, $request) {
        $result = $signer->signCancelAllOrders(
            $request['time_in_force'],
            $request['time'],
            $this->safe_integer($request, 'cancel_all_market_index', 255), // NilMarketIndex, every market
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_cancel_all_orders', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_modify_order($signer, $request) {
        $result = $signer->signModifyOrder(
            $request['market_index'],
            $request['index'],
            $request['base_amount'],
            $request['price'],
            $request['trigger_price'],
            $this->safe_integer($request, 'integrator_account_index', 0),
            $this->safe_integer($request, 'integrator_taker_fee', 0),
            $this->safe_integer($request, 'integrator_maker_fee', 0),
            $this->safe_integer($request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
            $this->safe_integer($request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
            true, // skip nonce
            $request['nonce'],
            $this->safe_integer($request, 'order_version', 0), // NilOrderVersion
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_modify_order', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_transfer($signer, $request) {
        $result = $signer->signTransfer(
            $request['to_account_index'],
            $request['asset_index'],
            $request['from_route_type'],
            $request['to_route_type'],
            $request['amount'],
            $request['usdc_fee'],
            $request['memo'],
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_transfer', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_update_leverage($signer, $request) {
        $result = $signer->signUpdateLeverage(
            $request['market_index'],
            $request['initial_margin_fraction'],
            $request['margin_mode'],
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_update_leverage', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_create_auth_token($signer, $request) {
        $result = $signer->createAuthToken(
            $request['deadline'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_create_auth_token', $result, $request);
        // createAuthToken() returns array( 'str' => token, 'err' => error ), callers expect the token
        return $result['str'];
    }

    public function lighter_sign_update_margin($signer, $request) {
        $result = $signer->signUpdateMargin(
            $request['market_index'],
            $request['usdc_amount'],
            $request['direction'],
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_update_margin', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_approve_integrator($signer, $request) {
        $result = $signer->signApproveIntegrator(
            $request['integrator_account_index'],
            $request['integrator_taker_fee'],
            $request['integrator_maker_fee'],
            $request['integrator_taker_fee'],
            $request['integrator_maker_fee'],
            $request['approval_expiry'],
            True, # skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index'],
        );
        $this->check_lighter_signer_error('lighter_sign_approve_integrator', $result, $request);
        return [$result['txType'], $result['txInfo'], $result['messageToSign']];
    }

    public function lighter_generate_api_key($signer) {
        $result = $signer->generateAPIKey();
        $this->check_lighter_signer_error('lighter_generate_api_key', $result, null);
        return [$result['privateKey'], $result['publicKey']];
    }

    public function lighter_sign_change_pubkey($signer, $request) {
        $result = $signer->signChangePubKey(
            $request['pubkey'],
            True, # skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index'],
        );
        $this->check_lighter_signer_error('lighter_sign_change_pubkey', $result, $request);
        return [$result['txType'], $result['txInfo'], $result['messageToSign']];
    }

    public function packb($data) {
        // minimal MessagePack serializer (str/int/float64/bool/nil/array/map)
        // mirrors the previously vendored rybakit/msgpack defaults FORCE_STR | DETECT_ARR_MAP | FORCE_FLOAT64
        if (is_int($data)) {
            if ($data >= 0) {
                if ($data <= 0x7f) return chr($data);
                if ($data <= 0xff) return "\xcc" . chr($data);
                if ($data <= 0xffff) return "\xcd" . pack('n', $data);
                if ($data <= 0xffffffff) return "\xce" . pack('N', $data);
                return "\xcf" . pack('J', $data);
            }
            if ($data >= -0x20) return chr((0xe0 | $data) & 0xff);
            if ($data >= -0x80) return "\xd0" . chr($data & 0xff);
            if ($data >= -0x8000) return "\xd1" . pack('n', $data & 0xffff);
            if ($data >= -0x80000000) return "\xd2" . pack('N', $data & 0xffffffff);
            return "\xd3" . pack('J', $data);
        }
        if (is_string($data)) {
            $length = strlen($data);
            if ($length < 32) return chr(0xa0 | $length) . $data;
            if ($length <= 0xff) return "\xd9" . chr($length) . $data;
            if ($length <= 0xffff) return "\xda" . pack('n', $length) . $data;
            return "\xdb" . pack('N', $length) . $data;
        }
        if (is_array($data)) {
            $count = count($data);
            if (array_values($data) === $data) { // list (also covers [])
                $out = ($count < 16) ? chr(0x90 | $count) : (($count <= 0xffff) ? "\xdc" . pack('n', $count) : "\xdd" . pack('N', $count));
                foreach ($data as $value) $out .= $this->packb($value);
                return $out;
            }
            $out = ($count < 16) ? chr(0x80 | $count) : (($count <= 0xffff) ? "\xde" . pack('n', $count) : "\xdf" . pack('N', $count));
            foreach ($data as $key => $value) $out .= $this->packb($key) . $this->packb($value);
            return $out;
        }
        if ($data === null) return "\xc0";
        if (is_bool($data)) return $data ? "\xc3" : "\xc2";
        if (is_float($data)) return "\xcb" . pack('E', $data);
        throw new Exception('packb: unsupported type ' . get_debug_type($data));
    }

    public function throttle($cost = null) {
        // TODO: use a token bucket here
        $now = $this->milliseconds();
        $elapsed = $now - $this->lastRestRequestTimestamp;
        $cost = ($cost === null) ? 1 : $cost;
        $sleep_time = $this->rateLimit * $cost;
        if ($elapsed < $sleep_time) {
            $delay = $sleep_time - $elapsed;
            usleep((int) ($delay * 1000.0));
        }
    }

    public function parse_json($json_string, $as_associative_array = true) {
        // PHP integers are 64-bit, so json_decode preserves integer ids up to
        // 9223372036854775807 (19 digits) natively; JSON_BIGINT_AS_STRING keeps
        // anything larger as an exact string instead of a lossy double.
        return json_decode($json_string, $as_associative_array, flags: JSON_BIGINT_AS_STRING);
    }

    public function log() {
        $args = func_get_args();
        if (is_array($args)) {
            $array = array();
            foreach ($args as $arg) {
                $array[] = is_string($arg) ? $arg : json_encode($arg, JSON_PRETTY_PRINT);
            }
            echo implode(' ', $array), "\n";
        }
    }

    public function on_rest_response($code, $reason, $url, $method, $response_headers, $response_body, $request_headers, $request_body) {
        return is_string($response_body) ? trim($response_body) : $response_body;
    }

    public function setProxyAgents($httpProxy, $httpsProxy, $socksProxy) {
        if ($httpProxy) {
            curl_setopt($this->curl, CURLOPT_PROXY, $httpProxy);
            curl_setopt($this->curl, CURLOPT_PROXYTYPE, CURLPROXY_HTTP);
        } else if ($httpsProxy) {
            curl_setopt($this->curl, CURLOPT_PROXY, $httpsProxy);
            curl_setopt($this->curl, CURLOPT_PROXYTYPE, CURLPROXY_HTTPS);
            // atm we don't make as tunnel
            // curl_setopt($this->curl, CURLOPT_TUNNEL, 1);
            // curl_setopt($this->curl, CURLOPT_SUPPRESS_CONNECT_HEADERS, 1);
        } else if ($socksProxy) {
            curl_setopt($this->curl, CURLOPT_PROXY, $socksProxy);
            curl_setopt($this->curl, CURLOPT_PROXYTYPE, CURLPROXY_SOCKS5);
        }
    }

    public function fetch($url, $method = 'GET', $headers = null, $body = null) {

        // https://github.com/ccxt/ccxt/issues/5914
        if ($this->curl) {
            if ($this->curl_close) {
                curl_close($this->curl); // we properly close the curl channel here to save cookies
                $this->curl = curl_init();
            } elseif ($this->curl_reset) {
                curl_reset($this->curl); // this is the default
            }
        } else {
            $this->curl = curl_init();
        }

        $this->last_request_headers = $headers;

        // ##### PROXY & HEADERS #####
        $headers = array_merge($this->headers, $headers ? $headers : array());
        // proxy-url
        $proxyUrl = $this->check_proxy_url_settings($url, $method, $headers, $body);
        if ($proxyUrl !== null) {
            $headers['Origin'] = $this->origin;
            $url = $proxyUrl . $this->url_encoder_for_proxy_url($url);
        }
        // proxy agents
        [$httpProxy, $httpsProxy, $socksProxy] = $this->check_proxy_settings($url, $method, $headers, $body);
        $this->check_conflicting_proxies($httpProxy || $httpsProxy || $socksProxy, $proxyUrl);
        $this->setProxyAgents($httpProxy, $httpsProxy, $socksProxy);
        // user-agent
        $userAgent = ($this->userAgent !== null) ? $this->userAgent : $this->user_agent;
        if ($userAgent) {
            if (gettype($userAgent) == 'string') {
                curl_setopt($this->curl, CURLOPT_USERAGENT, $userAgent);
                $headers = array_merge(['User-Agent' => $userAgent], $headers);
            } elseif ((gettype($userAgent) == 'array') && array_key_exists('User-Agent', $userAgent)) {
                curl_setopt($this->curl, CURLOPT_USERAGENT, $userAgent['User-Agent']);
                $headers = array_merge($userAgent, $headers);
            }
        }
        // set final headers
        $headers = $this->set_headers($headers);
        // log
        if ($this->verbose) {
            print_r(array('fetch Request:', $this->id, $method, $url, 'RequestHeaders:', $headers, 'RequestBody:', $body));
        }
        // end of proxies & headers

        // reorganize headers for curl
        if (is_array($headers)) {
            $tmp = $headers;
            $headers = array();
            foreach ($tmp as $key => $value) {
                // handle multipart/form-data
                if (strtolower($key) == 'content-type') {
                    if ($value != 'multipart/form-data') {
                        $headers[] = $key . ': ' . $value;
                    }
                } else {
                    $headers[] = $key . ': ' . $value;
                }
            }
        }

        if ($this->timeout) {
            curl_setopt($this->curl, CURLOPT_CONNECTTIMEOUT_MS, (int) ($this->timeout));
            curl_setopt($this->curl, CURLOPT_TIMEOUT_MS, (int) ($this->timeout));
        }

        curl_setopt($this->curl, CURLOPT_RETURNTRANSFER, true);
        if (!$this->validateClientSsl || !$this->validateServerSsl) {
            curl_setopt($this->curl, CURLOPT_SSL_VERIFYPEER, false);
        }
        if (!$this->validateServerSsl) {
            curl_setopt($this->curl, CURLOPT_SSL_VERIFYHOST, 0);
        }

        curl_setopt($this->curl, CURLOPT_ENCODING, '');

        if ($method == 'GET') {
            curl_setopt($this->curl, CURLOPT_HTTPGET, true);
        } elseif ($method == 'POST') {
            curl_setopt($this->curl, CURLOPT_POST, true);
            curl_setopt($this->curl, CURLOPT_POSTFIELDS, $body);
        } elseif ($method == 'PUT') {
            curl_setopt($this->curl, CURLOPT_CUSTOMREQUEST, 'PUT');
            curl_setopt($this->curl, CURLOPT_POSTFIELDS, $body);
            $headers[] = 'X-HTTP-Method-Override: PUT';
        } elseif ($method == 'PATCH') {
            curl_setopt($this->curl, CURLOPT_CUSTOMREQUEST, 'PATCH');
            curl_setopt($this->curl, CURLOPT_POSTFIELDS, $body);
        } elseif ($method === 'DELETE') {
            curl_setopt($this->curl, CURLOPT_CUSTOMREQUEST, 'DELETE');
            curl_setopt($this->curl, CURLOPT_POSTFIELDS, $body);

            $headers[] = 'X-HTTP-Method-Override: DELETE';
        }

        if ($headers) {
            curl_setopt($this->curl, CURLOPT_HTTPHEADER, $headers);
        }

        if ($this->verbose) {
            print_r(array('fetch Request:', $this->id, $method, $url, 'RequestHeaders:', $headers, 'RequestBody:', $body));
        }

        // we probably only need to set it once on startup
        if ($this->curlopt_interface) {
            curl_setopt($this->curl, CURLOPT_INTERFACE, $this->curlopt_interface);
        }

        curl_setopt($this->curl, CURLOPT_IPRESOLVE, CURL_IPRESOLVE_WHATEVER);
        curl_setopt($this->curl, CURLOPT_HAPPY_EYEBALLS_TIMEOUT_MS, 1);

        curl_setopt($this->curl, CURLOPT_URL, $url);
        // end of proxy settings

        curl_setopt($this->curl, CURLOPT_FOLLOWLOCATION, true);
        curl_setopt($this->curl, CURLOPT_FAILONERROR, false);

        curl_setopt($this->curl, CURLOPT_HEADER, 1);
        // match the same http version as python and js
        curl_setopt($this->curl, CURLOPT_HTTP_VERSION, CURL_HTTP_VERSION_1_1);

        // user-defined cURL options (if any)
        if (!empty($this->curl_options)) {
            curl_setopt_array($this->curl, $this->curl_options);
        }

        $response_headers = array();

        $response = curl_exec($this->curl);

        $headers_length = curl_getinfo($this->curl, CURLINFO_HEADER_SIZE);

        $raw_headers = mb_substr($response, 0, $headers_length);

        $raw_headers_array = explode("\r\n", trim($raw_headers));
        $status_line = $raw_headers_array[0];
        $parts = explode(' ', $status_line);
        $http_status_text = count($parts) === 3 ? $parts[2] : '';
        $raw_headers = array_slice($raw_headers_array, 1);
        foreach ($raw_headers as $raw_header) {
            if (strlen($raw_header)) {
                $exploded = explode(': ', $raw_header);
                if (count($exploded) > 1) {
                    list($key, $value) = $exploded;
                    // don't overwrite headers
                    // https://stackoverflow.com/a/4371395/4802441
                    if (array_key_exists($key, $response_headers)) {
                        $response_headers[$key] = $response_headers[$key] . ', ' . $value;
                    } else {
                        $response_headers[$key] = $value;
                    }
                }
            }
        }
        $result = mb_substr($response, $headers_length);

        $curl_errno = curl_errno($this->curl);
        $curl_error = curl_error($this->curl);
        $http_status_code = curl_getinfo($this->curl, CURLINFO_HTTP_CODE);

        $result = $this->on_rest_response($http_status_code, $http_status_text, $url, $method, $response_headers, $result, $headers, $body);

        $this->lastRestRequestTimestamp = $this->milliseconds();

        if ($this->enableLastHttpResponse) {
            $this->last_http_response = $result;
        }

        if ($this->enableLastResponseHeaders) {
            $this->last_response_headers = $response_headers;
        }

        $json_response = null;
        $is_json_encoded_response = $this->is_json_encoded_object($result);

        if ($is_json_encoded_response) {
            $json_response = $this->parse_json($result);
            if ($this->enableLastJsonResponse) {
                $this->last_json_response = $json_response;
            }
            if ($json_response && !array_is_list($json_response) && $this->returnResponseHeaders) {
                $json_response['responseHeaders'] = $response_headers;
            }
        }

        if ($this->verbose) {
            print_r(array('fetch Response:', $this->id, $method, $url, $http_status_code, $curl_error, 'ResponseHeaders:', $response_headers, 'ResponseBody:', $result));
        }

        if ($result === false) {
            if ($curl_errno == 28) { // CURLE_OPERATION_TIMEDOUT
                throw new RequestTimeout($this->id . ' ' . implode(' ', array($url, $method, $curl_errno, $curl_error)));
            }

            // all sorts of SSL problems, accessibility
            throw new ExchangeNotAvailable($this->id . ' ' . implode(' ', array($url, $method, $curl_errno, $curl_error)));
        }
        $http_status_text =  $http_status_text ?  $http_status_text : '';
        $skip_further_error_handling = $this->handle_errors($http_status_code, $http_status_text, $url, $method, $response_headers, $result ? $result : '', $json_response, $headers, $body);
        if (!$skip_further_error_handling) {
            $this->handle_http_status_code($http_status_code, $http_status_text, $url, $method, $result);
        }
        // check if $curl_errno is not zero
        if ($curl_errno) {
            throw new NetworkError($this->id . ' unknown error: ' . strval($curl_errno) . ' ' . $curl_error);
        }

        return isset($json_response) ? $json_response : $result;
    }

    public function load_markets($reload = false, $params = array()) {
        if (!$reload && $this->markets) {
            if (!$this->markets_by_id) {
                return $this->set_markets($this->markets);
            }
            return $this->markets;
        }
        $currencies = null;
        if (array_key_exists('fetchCurrencies', $this->has) && $this->has['fetchCurrencies'] === true) {
            $currencies = $this->fetch_currencies();
            $this->options['cachedCurrencies'] = $currencies;
        }
        $markets = $this->fetch_markets($params);
        unset($this->options['cachedCurrencies']);
        return $this->set_markets($markets, $currencies);
    }

    public function number($n) {
        return call_user_func($this->number, $n);
    }

    public function fetch_markets($params = array()) {
        // markets are returned as a list
        // currencies are returned as a dict
        // this is for historical reasons
        // and may be changed for consistency later
        return $this->markets ? array_values($this->markets) : array();
    }

    public function fetch_currencies($params = array()) {
        // markets are returned as a list
        // currencies are returned as a dict
        // this is for historical reasons
        // and may be changed for consistency later
        return $this->currencies ? $this->currencies : array();
    }

    public function precision_from_string($str) {
        return static::precisionFromString($str);
    }

    // enables or disables server ssl certificate validation for REST and WS connections
    public function set_validate_server_ssl(bool $validate) {
        $this->validateServerSsl = $validate;
    }

    public function __call($function, $params) {
        // support camelCase & snake_case functions
        if (!preg_match('/^[A-Z0-9_]+$/', $function)) {
            $underscore = static::underscore($function);
            if (method_exists($this, $underscore)) {
                return call_user_func_array(array($this, $underscore), $params);
            }
        }
        /* handle errors */
        throw new ExchangeError($function . ' method not found, try underscore_notation instead of camelCase for the method being called');
    }

    public function add_method($function_name, $callback) {
        $function_name = strtolower($function_name);
        $this->overriden_methods[$function_name] = $callback;
    }

    public function call_method($function_name, $params = []) {
        $function_name = strtolower($function_name);
        if (is_callable($this->overriden_methods[$function_name])) {
            return call_user_func_array($this->overriden_methods[$function_name], $params);
        }
    }

    public function __sleep() {
        $return = array_keys(array_filter(get_object_vars($this), function ($var) {
            return !(is_object($var) || is_resource($var) || is_callable($var));
        }));
        return $return;
    }

    public function __wakeup() {
        $this->curl = curl_init();
    }

    public function __destruct() {
        $this->close();
    }

    public function has($feature = null) {
        if (!$feature) {
            return $this->has;
        }
        $feature = strtolower($feature);
        $new_feature_map = array_change_key_case($this->has, CASE_LOWER);
        if (array_key_exists($feature, $new_feature_map)) {
            return $new_feature_map[$feature];
        }

        // PHP 5.6+ only:
        // $old_feature_map = array_change_key_case (array_filter (get_object_vars ($this), function ($key) {
        //     return strpos($key, 'has') !== false && $key !== 'has';
        // }, ARRAY_FILTER_USE_KEY), CASE_LOWER);

        // the above rewritten for PHP 5.4+
        $nonfiltered = get_object_vars($this);
        $filtered = array();
        foreach ($nonfiltered as $key => $value) {
            if ((strpos($key, 'has') !== false) && ($key !== 'has')) {
                $filtered[$key] = $value;
            }
        }
        $old_feature_map = array_change_key_case($filtered, CASE_LOWER);

        $old_feature = "has{$feature}";
        return array_key_exists($old_feature, $old_feature_map) ? $old_feature_map[$old_feature] : false;
    }

    public static function precisionFromString($x) {
        $str = (string) $x;
        $exponentIndex = stripos($str, 'e');
        if ($exponentIndex !== false) {
            return ((int)substr($str, $exponentIndex + 1)) * -1;
        }
        // equivalent to explode('.', preg_replace('/0+$/', '', $x)) but without the intermediate allocations
        $dot = strpos($str, '.');
        if ($dot === false) {
            return 0;
        }
        // malformed input with more than one dot keeps the legacy explode() semantics
        $secondDot = strpos($str, '.', $dot + 1);
        if ($secondDot !== false) {
            return $secondDot - $dot - 1;
        }
        return strlen(rtrim($str, '0')) - $dot - 1;
    }

    public static function decimal_to_precision($x, $roundingMode = ROUND, $numPrecisionDigits = null, $countingMode = DECIMAL_PLACES, $paddingMode = NO_PADDING) {
        assert($numPrecisionDigits !== null, 'numPrecisionDigits should not be null');

        if (is_string($numPrecisionDigits)) {
            $numPrecisionDigits = (float) $numPrecisionDigits;
        }
        assert(is_numeric($numPrecisionDigits), 'numPrecisionDigits has an invalid number');

        if ($countingMode === TICK_SIZE) {
            assert($numPrecisionDigits > 0, 'negative or zero numPrecisionDigits can not be used with TICK_SIZE precisionMode');
        } else {
            assert(is_int($numPrecisionDigits), 'numPrecisionDigits must be an integer with DECIMAL_PLACES or SIGNIFICANT_DIGITS precisionMode');
        }

        assert(($roundingMode === ROUND) || ($roundingMode === TRUNCATE), 'invalid roundingMode provided');
        assert($countingMode === DECIMAL_PLACES || $countingMode === SIGNIFICANT_DIGITS || $countingMode === TICK_SIZE, 'invalid countingMode provided');
        assert($paddingMode === NO_PADDING || $paddingMode === PAD_WITH_ZERO, 'invalid paddingMode provided');
        // end of checks

        // remove any leading zeros (eg. '01234'=> '1234')
        $result = '';
        if (is_string($x)) {
            $x = ltrim($x, '0');
            if ($x === '' || $x === '.') {
                $x = '0';
            } elseif ($x[0] === '.') {
                $x = '0' . $x;
            }
        }
        // Special handling for negative precision
        if ($numPrecisionDigits < 0) {
            if ($countingMode === TICK_SIZE) {
                throw new BaseError('TICK_SIZE cant be used with negative numPrecisionDigits');
            }
            $toNearest = pow(10, abs($numPrecisionDigits));
            if ($roundingMode === ROUND) {
                $result = (string) ($toNearest * static::decimal_to_precision($x / $toNearest, $roundingMode, 0, DECIMAL_PLACES, $paddingMode));
            }
            if ($roundingMode === TRUNCATE) {
                $result = static::decimal_to_precision($x - ((int) $x % $toNearest), $roundingMode, 0, DECIMAL_PLACES, $paddingMode);
            }
            return $result;
        }

        if ($countingMode === TICK_SIZE) {
            // inlined equivalent of
            //     precisionFromString(decimal_to_precision($numPrecisionDigits, ROUND, 100, DECIMAL_PLACES))
            // (that call resolves to number_format(round($tick, 14), 14) because of the min(14, ...) clamp)
            $tickString = number_format(round($numPrecisionDigits, 14, PHP_ROUND_HALF_UP), 14, '.', '');
            $newNumPrecisionDigits = strlen(rtrim($tickString, '0')) - strpos($tickString, '.') - 1;

            if ($roundingMode === TRUNCATE) {
                $xStr = static::number_to_string($x);
                $dotIndex = strpos($xStr, '.');
                if ($dotIndex && $newNumPrecisionDigits >= 0) {
                    list($before, $after) = explode('.', $xStr);
                    $truncatedX = $before . '.' . substr($after, 0, max(0, $newNumPrecisionDigits));
                } else {
                    $truncatedX = $xStr;
                }
                $scale = pow(10, $newNumPrecisionDigits);
                $xScaled = round(floatval($truncatedX) * $scale);
                $tickScaled = round($numPrecisionDigits * $scale);
                $ticks = intval($xScaled / $tickScaled); // PHP's intval truncates towards zero
                $x = ($ticks * $tickScaled) / $scale;
                if ($paddingMode === NO_PADDING) {
                    $formatted = number_format($x, $newNumPrecisionDigits, '.', '');
                    // Only remove trailing zeros after decimal point
                    if (strpos($formatted, '.') !== false) {
                        $formatted = rtrim($formatted, '0');
                        $formatted = rtrim($formatted, '.');
                    }
                    return $formatted;
                }
                return static::decimal_to_precision($x, ROUND, $newNumPrecisionDigits, DECIMAL_PLACES, $paddingMode);
            }
            // inlined equivalent of
            //     floatval(decimal_to_precision(fmod($x, $numPrecisionDigits), ROUND, 8, DECIMAL_PLACES))
            $missing = round(fmod($x, $numPrecisionDigits), 8, PHP_ROUND_HALF_UP);
            // See: https://github.com/ccxt/ccxt/pull/6486
            // the original tested precisionFromString(decimal_to_precision($missing / $tick, ROUND,
            // max($newNumPrecisionDigits, 8), DECIMAL_PLACES, NO_PADDING)) !== 0, which is just asking
            // whether the rounded quotient still has a fractional part
            $fpDigits = ($newNumPrecisionDigits > 8) ? $newNumPrecisionDigits : 8;
            $fpError = round($missing / $numPrecisionDigits, $fpDigits, PHP_ROUND_HALF_UP);
            if ($fpError != (int) $fpError) {
                if ($roundingMode === ROUND) {
                    if ($x > 0) {
                        if ($missing >= $numPrecisionDigits / 2) {
                            $x = $x - $missing + $numPrecisionDigits;
                        } else {
                            $x = $x - $missing;
                        }
                    } else {
                        if ($missing >= $numPrecisionDigits / 2) {
                            $x = $x - $missing;
                        } else {
                            $x = $x - $missing - $numPrecisionDigits;
                        }
                    }
                }
            }
            return static::decimal_to_precision($x, ROUND, $newNumPrecisionDigits, DECIMAL_PLACES, $paddingMode);
        }

        if ($roundingMode === ROUND) {
            if ($countingMode === DECIMAL_PLACES) {
                // Requested precision of 100 digits was truncated to PHP maximum of 53 digits
                $numPrecisionDigits = min(14, $numPrecisionDigits);
                $result = number_format(round($x, $numPrecisionDigits, PHP_ROUND_HALF_UP), $numPrecisionDigits, '.', '');
            } elseif ($countingMode === SIGNIFICANT_DIGITS) {
                if ($x == 0) {
                    $result = '0';
                } else {
                    // Calculate the position of the most significant digit
                    $significantPosition = floor(log10(abs($x)));

                    // Calculate decimal places needed for the desired significant digits
                    $decimalPlaces = $numPrecisionDigits - $significantPosition - 1;

                    if ($decimalPlaces < 0) {
                        // Need to round to a power of 10
                        $factor = pow(10, -$decimalPlaces);
                        $result = static::number_to_string(round($x / $factor) * $factor);
                    } else {
                        // Normal rounding with decimal places
                        $result = static::number_to_string(round($x, $decimalPlaces));
                    }
                }
            }
        } elseif ($roundingMode === TRUNCATE) {
            $dotIndex = strpos($x, '.');
            $dotPosition = $dotIndex ?: strlen($x);
            if ($countingMode === DECIMAL_PLACES) {
                if ($dotIndex) {
                    list($before, $after) = explode('.', static::number_to_string($x));
                    $result = $before . '.' . substr($after, 0, $numPrecisionDigits);
                } else {
                    $result = $x;
                }
            } elseif ($countingMode === SIGNIFICANT_DIGITS) {
                if ($numPrecisionDigits === 0) {
                    return '0';
                }

                $str = (string) $x;
                $negative = ($str[0] === '-');
                if ($negative) {
                    $str = substr($str, 1);
                }

                // Find first significant digit and dot position
                $firstSigDigit = strcspn($str, '123456789');
                $dotPos = strpos($str, '.');
                $totalLen = strlen($str);

                if ($firstSigDigit === $totalLen) {
                    return '0'; // No significant digits
                }

                // Count significant digits we need
                $sigCount = 0;
                $resultLen = 0;

                for ($i = $firstSigDigit; $i < $totalLen && $sigCount < $numPrecisionDigits; $i++) {
                    if ($str[$i] !== '.') {
                        $sigCount++;
                    }
                    $resultLen = $i + 1;
                }

                // Extract the significant part
                $result = substr($str, 0, $resultLen);

                // If we have a decimal point
                if ($dotPos !== false) {
                    // If we stopped before the decimal, pad to the decimal
                    if ($resultLen <= $dotPos) {
                        $result = str_pad($result, $dotPos, '0');
                    }
                } else {
                    // No decimal point - if we stopped early, pad with zeros to maintain magnitude
                    if ($resultLen < $totalLen) {
                        // Replace remaining digits with zeros
                        $result = str_pad($result, $totalLen, '0');
                    }
                }

                // Handle trailing dot
                if (substr($result, -1) === '.') {
                    $result = substr($result, 0, -1);
                }

                // Add negative sign back if needed
                if ($negative && $result !== '0') {
                    $result = '-' . $result;
                }
            }
            $result = rtrim($result, '.');
        }

        $hasDot = (false !== strpos($result, '.'));
        if ($paddingMode === NO_PADDING) {
            if (($result === '')  && ($numPrecisionDigits === 0)) {
                return '0';
            }
            if ($hasDot) {
                $result = rtrim($result, '0');
                $result = rtrim($result, '.');
            }
        } elseif ($paddingMode === PAD_WITH_ZERO) {
            if ($hasDot) {
                if ($countingMode === DECIMAL_PLACES) {
                    list($before, $after) = explode('.', $result, 2);
                    $result = $before . '.' . str_pad($after, $numPrecisionDigits, '0');
                } elseif ($countingMode === SIGNIFICANT_DIGITS) {
                    if ($result < 1) {
                        $result = str_pad($result, strcspn($result, '123456789') + $numPrecisionDigits, '0');
                    }
                }
            } else {
                if ($countingMode === DECIMAL_PLACES) {
                    if ($numPrecisionDigits > 0) {
                        $result = $result . '.' . str_repeat('0', $numPrecisionDigits);
                    }
                } elseif ($countingMode === SIGNIFICANT_DIGITS) {
                    if ($numPrecisionDigits > strlen($result)) {
                        $result = $result . '.' . str_repeat('0', ($numPrecisionDigits - strlen($result)));
                    }
                }
            }
        }
        if (($result !== '') && ($result[0] === '-')) {
            if (($result === '-0') || ($result === '-0.' . str_repeat('0', max(strlen($result) - 3, 0)))) {
                $result = substr($result, 1);
            }
        }
        return $result;
    }

    public static function number_to_string($x) {
        // avoids scientific notation for too large and too small numbers
        if (is_string($x)) {
            return $x;
        }
        if ($x === null) {
            return null;
        }
        $s = (string) $x;
        if (!is_float($x) && !is_int($x)) {
            return $s;
        }
        // fast path: nothing to expand without scientific notation
        // note: strpos() is called on $s, not on $x, to avoid coercing the float a second time
        $exponentIndex = strpos($s, 'E');
        if ($exponentIndex === false) {
            return $s;
        }
        $number = rtrim(rtrim(substr($s, 0, $exponentIndex), '0'), '.');
        $exp = (int) substr($s, $exponentIndex + 1);
        $dotIndex = strpos($number, '.');
        $len_after_dot = ($dotIndex === false) ? 0 : (strlen($number) - $dotIndex - 1);
        $number = str_replace(array('.', '-'), '', $number);
        $sign = ($x < 0) ? '-' : '';
        if ($exp > 0) {
            $zeros = str_repeat('0', abs($exp) - $len_after_dot);
            $s = $sign . $number . $zeros;
        } else {
            $zeros = str_repeat('0', abs($exp) - 1);
            $s = $sign . '0.' . $zeros . $number;
        }
        return $s;
    }

    // ------------------------------------------------------------------------
    // web3 / 0x methods

    // returns the version of the ccxt library, e.g. "4.5.54"
    public function get_ccxt_version() {
        return static::VERSION;
    }

    public function check_required_dependencies() {
        // no-op, mirrors ts/src/base/Exchange.ts checkRequiredDependencies()
    }

    public static function hashMessage($message) {
        $trimmed = ltrim($message, '0x');
        $buffer = unpack('C*', hex2bin($trimmed));
        $prefix = bin2hex("\u{0019}Ethereum Signed Message:\n" . sizeof($buffer));
        return '0x' . Keccak::hash(hex2bin($prefix . $trimmed), 256);
    }

    public static function signHash($hash, $privateKey) {
        $signature = static::ecdsa($hash, $privateKey, 'secp256k1', null);
        return array(
            'r' => '0x' . $signature['r'],
            's' => '0x' . $signature['s'],
            'v' => 27 + $signature['v'],
        );
    }

    public static function signMessage($message, $privateKey) {
        return static::signHash(static::hashMessage($message), $privateKey);
    }

    public static function base32_decode($s) {
        static $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
        $tmp = '';
        foreach (str_split($s) as $c) {
            if (($v = strpos($alphabet, $c)) === false) {
                $v = 0;
            }
            $tmp .= sprintf('%05b', $v);
        }
        $args = array_map('bindec', str_split($tmp, 8));
        array_unshift($args, 'C*');
        return rtrim(call_user_func_array('pack', $args), "\0");
    }

    public static function totp($key) {
        $noSpaceKey = str_replace(' ', '', $key);
        $encodedKey = static::base32_decode($noSpaceKey);
        $epoch = floor(time() / 30);
        $encodedEpoch = pack('J', $epoch);
        $hmacResult = static::hmac($encodedEpoch, $encodedKey, 'sha1', 'hex');
        $hmac = [];
        foreach (str_split($hmacResult, 2) as $hex) {
            $hmac[] = hexdec($hex);
        }
        $offset = $hmac[count($hmac) - 1] & 0xF;
        $code = ($hmac[$offset + 0] & 0x7F) << 24 | ($hmac[$offset + 1] & 0xFF) << 16 | ($hmac[$offset + 2] & 0xFF) << 8 | ($hmac[$offset + 3] & 0xFF);
        $otp = $code % pow(10, 6);
        return str_pad((string) $otp, 6, '0', STR_PAD_LEFT);
    }

    public static function number_to_be($n, $padding) {
        $n = new BN($n);
        return array_reduce(array_map('chr', $n->toArray('be', $padding)),  [__CLASS__, 'binary_concat']);
    }

    public static function base58_to_binary($s) {
        if (!self::$base58_decoder) {
            self::$base58_decoder = array();
            self::$base58_encoder = array();
            for ($i = 0; $i < strlen(self::$base58_alphabet); $i++) {
                $bigNum = new BN($i);
                self::$base58_decoder[self::$base58_alphabet[$i]] = $bigNum;
                self::$base58_encoder[$i] = self::$base58_alphabet[$i];
            }
        }
        $result = new BN(0);
        $base = new BN(58);
        for ($i = 0; $i < strlen($s); $i++) {
            $result->imul($base);
            $result->iadd(self::$base58_decoder[$s[$i]]);
        }
        return static::number_to_be($result, 0);
    }

    public static function binary_to_base58($b) {
        if (!self::$base58_encoder) {
            self::$base58_decoder = array();
            self::$base58_encoder = array();
            for ($i = 0; $i < strlen(self::$base58_alphabet); $i++) {
                $bigNum = new BN($i);
                self::$base58_decoder[self::$base58_alphabet[$i]] = $bigNum;
                self::$base58_encoder[$i] = self::$base58_alphabet[$i];
            }
        }
        // convert binary to decimal
        $result = new BN(0);
        $fromBase = new BN(0x100);
        $string = array();
        foreach (str_split($b) as $c) {
            $result->imul($fromBase);
            $result->iadd(new BN(ord($c)));
        }
        while (!$result->isZero()) {
            $next_character = $result->modn(58);
            $result->idivn(58);
            $string[] = self::$base58_encoder[$next_character];
        }
        return implode('', array_reverse($string));
    }

    public function remove0x_prefix($string) {
        return (substr($string, 0, 2) === '0x') ? substr($string, 2) : $string;
    }

    public function parse_number($value, $default = null) {
        if ($value === null) {
            return $default;
        } else {
            try {
                return $this->number($value);
            } catch (Exception $e) {
                return $default;
            }
        }
    }

    public function omit_zero($string_number) {
        try {
            if ($string_number === null || $string_number === '') {
                return null;
            }
            if (floatval($string_number) === 0.0) {
                return null;
            }
            return $string_number;
        } catch (Exception $e) {
            return $string_number;
        }
    }

    public function sleep($milliseconds) {
        sleep($milliseconds / 1000);
    }

    public function check_order_arguments($market, $type, $side, $amount, $price, $params) {
        if ($price === null) {
            if ($type === 'limit') {
                throw new ArgumentsRequired($this->id + ' create_order() requires a price argument for a limit order');
            }
        }
        if ($amount <= 0) {
            throw new ArgumentsRequired($this->id + ' create_order() amount should be above 0');
        }
    }

    public function handle_http_status_code($http_status_code, $status_text, $url, $method, $body) {
        $string_code = (string) $http_status_code;
        if (array_key_exists($string_code, $this->httpExceptions)) {
            $error_class = $this->httpExceptions[$string_code];
            if (substr($error_class, 0, 6) !== '\\ccxt\\') {
                $error_class = '\\ccxt\\' . $error_class;
            }
            throw new $error_class($this->id . ' ' . implode(' ', array($this->id, $url, $method, $http_status_code, $body)));
        }
    }

    public static function crc32($string, $signed = false) {
        $unsigned = \crc32($string);
        if ($signed && ($unsigned >= 0x80000000)) {
            return $unsigned - 0x100000000;
        } else {
            return $unsigned;
        }
    }

    function clone($obj) {
        return is_array($obj) ? $obj : $this->deep_extend($obj);
    }

    function parse_to_big_int($value) {
        return intval($value);
    }

    public function string_to_chars_array($value) {
        return str_split($value);
    }

    function value_is_defined($value) {
        return isset($value) && !is_null($value);
    }

    function array_slice($array, $first, $second = null) {
        // mirrors js Array.prototype.slice (start, end): the second argument is the end index (exclusive),
        // whereas php array_slice/substr take a length as the third argument
        $isString = is_string($array); // this is needed because we convert base64ToBinary to base64_decode in php
        if ($second === null) {
            return $isString ? substr($array, $first) : array_slice($array, $first);
        }
        $size = $isString ? strlen($array) : count($array);
        $start = ($first < 0) ? max($size + $first, 0) : min($first, $size);
        $end = ($second < 0) ? max($size + $second, 0) : min($second, $size);
        $length = max($end - $start, 0);
        return $isString ? substr($array, $start, $length) : array_slice($array, $start, $length);
    }

    function get_property($obj, $property, $defaultValue = null) {
        return (property_exists($obj, $property) ? $obj->$property : $defaultValue);
    }

    function set_property($obj, $property, $defaultValue = null) {
        $obj->$property = $defaultValue;
    }

    function exception_message($exc, $includeStack = true) {
        $message = '[' . get_class($exc) . '] ' . (!$includeStack ? $exc->getMessage() : $exc->getTraceAsString());
        $length = min(100000, strlen($message));
        return substr($message, 0, $length);
    }

    function un_camel_case($str) {
        return self::underscore($str);
    }

    public function fix_stringified_json_members($content) {
        // when stringified json has members with their values also stringified, like:
        // 'array("code":0, "data":array("order":array("orderId":1742968678528512345,"symbol":"BTC-USDT", "takeProfit":"array(\"type\":\"TAKE_PROFIT\",\"stopPrice\":43320.1)","reduceOnly":false)))'
        // we can fix with below manipulations
        // @ts-ignore
        $modifiedContent = str_replace('\\', '', $content);
        $modifiedContent = str_replace('"{', '{', $modifiedContent);
        $modifiedContent = str_replace('}"', '}', $modifiedContent);
        return $modifiedContent;
    }

    public function extend_exchange_options($newOptions) {
        $this->options = array_merge($this->options, $newOptions);
    }

    public function create_safe_dictionary($isWs = false) {
        return array();
    }

    public function convert_to_safe_dictionary($dict) {
        return $dict;
    }

    public function read_dh_param($path) {
        // reads a PEM-encoded DH parameters file (DER SEQUENCE { INTEGER prime, INTEGER generator }) and returns the prime as a hex string
        $pem = $this->read_file($path);
        $der = base64_decode(preg_replace('/-----[^-]+-----|\s/', '', $pem));
        $derLength = strlen($der);
        $pos = 0;
        $readByte = function () use ($der, $derLength, &$pos) {
            if ($pos >= $derLength) {
                throw new ExchangeError($this->id . ' read_dh_param() unexpected end of the DH_param file');
            }
            return ord($der[$pos++]);
        };
        $readLen = function () use ($readByte) {
            $len = $readByte();
            if ($len & 0x80) {
                $n = $len & 0x7f;
                $len = 0;
                for ($i = 0; $i < $n; $i++) {
                    $len = ($len << 8) | $readByte();
                }
            }
            return $len;
        };
        $readInt = function () use ($der, $readByte, $readLen, &$pos) {
            if ($readByte() !== 0x02) {
                throw new ExchangeError($this->id . ' read_dh_param() expected INTEGER while reading DH_param file');
            }
            $len = $readLen();
            $hex = bin2hex(substr($der, $pos, $len));
            $pos += $len;
            return (substr($hex, 0, 2) === '00') ? substr($hex, 2) : $hex; // strip sign byte
        };
        if ($readByte() !== 0x30) {
            throw new ExchangeError($this->id . ' read_dh_param() expected SEQUENCE while reading DH_param file');
        }
        $readLen();
        $prime = $readInt();
        $readInt(); // generator
        return $prime;
    }

    public function mod_pow($base, $exponent, $modulus) {
        // accepts BN instances, integers, decimal strings or 0x-prefixed hex strings, returns a BN
        $toBn = function ($value) {
            if ($value instanceof BN) {
                return $value;
            }
            if (is_string($value) && (str_starts_with($value, '0x') || str_starts_with($value, '0X'))) {
                return new BN(substr($value, 2), 16);
            }
            return new BN(strval($value), 10);
        };
        $b = $toBn($base);
        $e = $toBn($exponent);
        $m = $toBn($modulus);
        return new BN($b->bi->powMod($e->bi, $m->bi));
    }

    public function big_to_bytes($value) {
        // big-endian two's complement bytes, same as java's BigInteger.toByteArray () expected by IBKR
        if ($value instanceof BN) {
            $hex = $value->toString(16);
        } elseif (is_string($value) && (str_starts_with($value, '0x') || str_starts_with($value, '0X'))) {
            $hex = ltrim(substr($value, 2), '0');
            $hex = ($hex === '') ? '0' : $hex;
        } else {
            $hex = (new BN(strval($value), 10))->toString(16);
        }
        if ((strlen($hex) % 2) === 1) {
            $hex = '0' . $hex;
        }
        if (hexdec($hex[0]) >= 8) {
            $hex = '00' . $hex; // prepend the sign byte
        }
        return hex2bin($hex);
    }

    public function check_option_string($methodName, $optionName, $value) {
        // the statically typed ports throw on a present non-string value; here it passes through unchanged
        return $value;
    }

    public function check_option_bool($methodName, $optionName, $value) {
        // "true"/"false" strings and 1/0 numbers read as booleans; any other present non-boolean throws BadRequest
        if ($value === null || is_bool($value)) {
            return $value;
        }
        if ($value === 'true' || $value === 1 || $value === 1.0) {
            return true;
        }
        if ($value === 'false' || $value === 0 || $value === 0.0) {
            return false;
        }
        $label = ($methodName === null) ? 'exchange-wide' : $methodName . '()';
        throw new BadRequest($this->id . ' ' . $label . ' option ' . $optionName . ' must be a boolean');
    }

    public function check_option_integer($methodName, $optionName, $value) {
        // the statically typed ports throw on a present value that is not an integral number; here it passes through unchanged
        return $value;
    }

    public function rand_number($size) {
        $number = '';
        for ($i = 0; $i < $size; $i++) {
            $number .= mt_rand(0, 9);
        }
        return (int)$number;
    }

    public function close($cleanInstanceData = false) {
        // a derived exchange stops its own background loops here (e.g. scheduled keep-alive requests)
        $this->before_close();
        // ##### language-specific cleanup of WS & REST resources #####
        // [REST]
        if ($this->curl !== null) {
            // curl_close() is a no-op since php 8.0 and deprecated since 8.5 -
            // dropping the reference releases the CurlHandle
            $this->curl = null;
        }
        if ($cleanInstanceData) {
            $this->clean_rest_data();
        }
   }

    public function binary_length($binary) {
        return strlen($binary);
    }

    public function get_zk_contract_signature_obj($seed, $params) {
        throw new NotSupported('Apex currently does not support create order in PHP language');
        return "";
    }

    public function get_zk_transfer_signature_obj($seed, $params) {
        throw new NotSupported('Apex currently does not support transfer asset in PHP language');
        return "";
    }

    public function load_dydx_protos() {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function to_dydx_long($numStr) {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function retrieve_dydx_credentials($entropy) {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function encode_dydx_tx_for_simulation(
        $message,
        $memo,
        $sequence,
        $publicKey
    ) {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function encode_dydx_tx_for_signing(
        $message,
        $memo,
        $chainId,
        $account,
        $authenticators,
        $fee
    ) {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function encode_dydx_tx_raw($signDoc, $signature) {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function lock_id() {
        return true;
    }

    public function unlock_id() {
        return true;
    }

    public function lock_last_nonce() {
        return true;
    }

    public function unlock_last_nonce() {
        return true;
    }

    public function set_last_rest_request_timestamp() {
        $this->lastRestRequestTimestamp = $this->milliseconds();
    }

    public function set_last_request($request) {
        $this->last_request_headers = $request['headers'];
        $this->last_request_body = $request['body'];
        $this->last_request_url = $request['url'];
    }

    // ########################################################################
    // ########################################################################
    // ########################################################################
    // ########################################################################
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########        ########################        ########################
    // ########        ########################        ########################
    // ########        ########################        ########################
    // ########        ########################        ########################
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########################################################################
    // ########################################################################
    // ########################################################################
    // ########################################################################
    // ########        ########        ########                        ########
    // ########        ########        ########                        ########
    // ########        ########        ########                        ########
    // ########        ########        ########                        ########
    // ################        ########################        ################
    // ################        ########################        ################
    // ################        ########################        ################
    // ################        ########################        ################
    // ########        ########        ################        ################
    // ########        ########        ################        ################
    // ########        ########        ################        ################
    // ########        ########        ################        ################
    // ########################################################################
    // ########################################################################
    // ########################################################################
    // ########################################################################

    // METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT

    public function describe(): array {
        return array(
            'id' => $this->id,
            'name' => $this->name,
            'countries' => $this->countries,
            'enableRateLimit' => $this->enableRateLimit,
            'rateLimit' => $this->rateLimit,
            'rateLimiterAlgorithm' => $this->rateLimiterAlgorithm,
            'timeout' => $this->timeout,
            'certified' => $this->certified,
            'pro' => $this->pro,
            'alias' => $this->alias,
            'dex' => false,
            'has' => array(
                'publicAPI' => true,
                'privateAPI' => true,
                'CORS' => null,
                'sandbox' => null,
                'spot' => null,
                'margin' => null,
                'swap' => null,
                'cfd' => null,
                'future' => null,
                'option' => null,
                'index' => null,
                'addMargin' => null,
                'borrowCrossMargin' => null,
                'borrowIsolatedMargin' => null,
                'borrowMargin' => null,
                'cancelAllOrders' => null,
                'cancelAllOrdersWs' => null,
                'cancelOrder' => null,
                'cancelOrderWithClientOrderId' => null,
                'cancelOrderWs' => null,
                'cancelOrders' => null,
                'cancelOrdersWithClientOrderId' => null,
                'cancelOrdersWs' => null,
                'closeAllPositions' => null,
                'closePosition' => null,
                'createDepositAddress' => null,
                'createLimitBuyOrder' => null,
                'createLimitBuyOrderWs' => null,
                'createLimitOrder' => null,
                'createLimitOrderWs' => null,
                'createLimitSellOrder' => null,
                'createLimitSellOrderWs' => null,
                'createMarketBuyOrder' => null,
                'createMarketBuyOrderWs' => null,
                'createMarketBuyOrderWithCost' => null,
                'createMarketBuyOrderWithCostWs' => null,
                'createMarketOrder' => null,
                'createMarketOrderWs' => null,
                'createMarketOrderWithCost' => null,
                'createMarketOrderWithCostWs' => null,
                'createMarketSellOrder' => null,
                'createMarketSellOrderWs' => null,
                'createMarketSellOrderWithCost' => null,
                'createMarketSellOrderWithCostWs' => null,
                'createOrder' => null,
                'createOrderWs' => null,
                'createOrders' => null,
                'createOrderWithTakeProfitAndStopLoss' => null,
                'createOrderWithTakeProfitAndStopLossWs' => null,
                'createPostOnlyOrder' => null,
                'createPostOnlyOrderWs' => null,
                'createReduceOnlyOrder' => null,
                'createReduceOnlyOrderWs' => null,
                'createStopLimitOrder' => null,
                'createStopLimitOrderWs' => null,
                'createStopLossOrder' => null,
                'createStopLossOrderWs' => null,
                'createStopMarketOrder' => null,
                'createStopMarketOrderWs' => null,
                'createStopOrder' => null,
                'createStopOrderWs' => null,
                'createTakeProfitOrder' => null,
                'createTakeProfitOrderWs' => null,
                'createTrailingAmountOrder' => null,
                'createTrailingAmountOrderWs' => null,
                'createTrailingPercentOrder' => null,
                'createTrailingPercentOrderWs' => null,
                'createTriggerOrder' => null,
                'createTriggerOrderWs' => null,
                'deposit' => null,
                'editOrder' => 'emulated',
                'editOrderWithClientOrderId' => null,
                'editOrders' => null,
                'editOrderWs' => null,
                'fetchAccounts' => null,
                'fetchADLRank' => null,
                'fetchBalance' => null,
                'fetchBalanceWs' => null,
                'fetchBidsAsks' => null,
                'fetchBorrowInterest' => null,
                'fetchBorrowRate' => null,
                'fetchBorrowRateHistories' => null,
                'fetchBorrowRateHistory' => null,
                'fetchBorrowRates' => null,
                'fetchBorrowRatesPerSymbol' => null,
                'fetchCanceledAndClosedOrders' => null,
                'fetchCanceledOrders' => null,
                'fetchClosedOrder' => null,
                'fetchClosedOrders' => null,
                'fetchClosedOrdersWs' => null,
                'fetchConvertCurrencies' => null,
                'fetchConvertQuote' => null,
                'fetchConvertTrade' => null,
                'fetchConvertTradeHistory' => null,
                'fetchCrossBorrowRate' => null,
                'fetchCrossBorrowRates' => null,
                'fetchCurrencies' => 'emulated',
                'fetchCurrenciesWs' => 'emulated',
                'fetchDeposit' => null,
                'fetchDepositAddress' => null,
                'fetchDepositAddresses' => null,
                'fetchDepositAddressesByNetwork' => null,
                'fetchDeposits' => null,
                'fetchDepositsWithdrawals' => null,
                'fetchDepositsWs' => null,
                'fetchDepositWithdrawFee' => null,
                'fetchDepositWithdrawFees' => null,
                'fetchFundingHistory' => null,
                'fetchFundingRate' => null,
                'fetchFundingRateHistory' => null,
                'fetchFundingInterval' => null,
                'fetchFundingIntervals' => null,
                'fetchFundingRates' => null,
                'fetchGreeks' => null,
                'fetchIndexOHLCV' => null,
                'fetchIsolatedBorrowRate' => null,
                'fetchIsolatedBorrowRates' => null,
                'fetchMarginAdjustmentHistory' => null,
                'fetchIsolatedPositions' => null,
                'fetchL2OrderBook' => null,
                'fetchL3OrderBook' => null,
                'fetchLastPrices' => null,
                'fetchLedger' => null,
                'fetchLedgerEntry' => null,
                'fetchLeverage' => null,
                'fetchLeverages' => null,
                'fetchLeverageTiers' => null,
                'fetchLiquidations' => null,
                'fetchLongShortRatio' => null,
                'fetchLongShortRatioHistory' => null,
                'fetchMarginMode' => null,
                'fetchMarginModes' => null,
                'fetchMarketLeverageTiers' => null,
                'fetchMarkets' => true,
                'fetchMarketsWs' => null,
                'fetchMarkOHLCV' => null,
                'fetchMyLiquidations' => null,
                'fetchMySettlementHistory' => null,
                'fetchMyTrades' => null,
                'fetchMyTradesWs' => null,
                'fetchOHLCV' => null,
                'fetchOHLCVWs' => null,
                'fetchOpenInterest' => null,
                'fetchOpenInterests' => null,
                'fetchOpenInterestHistory' => null,
                'fetchOpenOrder' => null,
                'fetchOpenOrders' => null,
                'fetchOpenOrdersWs' => null,
                'fetchOption' => null,
                'fetchOptionChain' => null,
                'fetchOrder' => null,
                'fetchOrderWithClientOrderId' => null,
                'fetchOrderBook' => null,
                'fetchOrderBooks' => null,
                'fetchOrderBookWs' => null,
                'fetchOrders' => null,
                'fetchOrdersByStatus' => null,
                'fetchOrdersWs' => null,
                'fetchOrderTrades' => null,
                'fetchOrderWs' => null,
                'fetchPosition' => null,
                'fetchPositionADLRank' => null,
                'fetchPositionsADLRank' => null,
                'fetchPositionHistory' => null,
                'fetchPositionsHistory' => null,
                'fetchPositionWs' => null,
                'fetchPositionMode' => null,
                'fetchPositions' => null,
                'fetchPositionsWs' => null,
                'fetchPositionsForSymbol' => null,
                'fetchPositionsForSymbolWs' => null,
                'fetchPositionsRisk' => null,
                'fetchPremiumIndexOHLCV' => null,
                'fetchSettlementHistory' => null,
                'fetchStatus' => null,
                'fetchTicker' => 'emulated',
                'fetchTickerWs' => null,
                'fetchTickers' => null,
                'fetchMarkPrices' => null,
                'fetchTickersWs' => null,
                'fetchTime' => null,
                'fetchTrades' => null,
                'fetchTradesWs' => null,
                'fetchTradingFee' => null,
                'fetchTradingFees' => null,
                'fetchTradingFeesWs' => null,
                'fetchTradingLimits' => null,
                'fetchTransactionFee' => null,
                'fetchTransactionFees' => null,
                'fetchTransactions' => null,
                'fetchTransfer' => null,
                'fetchTransfers' => null,
                'fetchUnderlyingAssets' => null,
                'fetchVolatilityHistory' => null,
                'fetchWithdrawAddresses' => null,
                'fetchWithdrawal' => null,
                'fetchWithdrawals' => null,
                'fetchWithdrawalsWs' => null,
                'fetchWithdrawalWhitelist' => null,
                'reduceMargin' => null,
                'repayCrossMargin' => null,
                'repayIsolatedMargin' => null,
                'setLeverage' => null,
                'setMargin' => null,
                'setMarginMode' => null,
                'setPositionMode' => null,
                'signIn' => null,
                'transfer' => null,
                'watchBalance' => null,
                'watchMyTrades' => null,
                'watchOHLCV' => null,
                'watchOHLCVForSymbols' => null,
                'watchOrderBook' => null,
                'watchBidsAsks' => null,
                'watchOrderBookForSymbols' => null,
                'watchOrders' => null,
                'watchOrdersForSymbols' => null,
                'watchPosition' => null,
                'watchPositions' => null,
                'watchStatus' => null,
                'watchTicker' => null,
                'watchTickers' => null,
                'watchTrades' => null,
                'watchTradesForSymbols' => null,
                'watchLiquidations' => null,
                'watchLiquidationsForSymbols' => null,
                'watchMyLiquidations' => null,
                'unWatchOrders' => null,
                'unWatchTrades' => null,
                'unWatchTradesForSymbols' => null,
                'unWatchOHLCVForSymbols' => null,
                'unWatchOrderBookForSymbols' => null,
                'unWatchPositions' => null,
                'unWatchOrderBook' => null,
                'unWatchTickers' => null,
                'unWatchMyTrades' => null,
                'unWatchTicker' => null,
                'unWatchOHLCV' => null,
                'watchMyLiquidationsForSymbols' => null,
                'withdraw' => null,
                'ws' => null,
            ),
            'urls' => array(
                'logo' => null,
                'api' => null,
                'test' => null,
                'www' => null,
                'doc' => null,
                'api_management' => null,
                'fees' => null,
                'referral' => null,
            ),
            'api' => null,
            'requiredCredentials' => array(
                'apiKey' => true,
                'secret' => true,
                'uid' => false,
                'accountId' => false,
                'login' => false,
                'password' => false,
                'twofa' => false,
                'privateKey' => false,
                'walletAddress' => false,
                'token' => false,
            ),
            'markets' => null,
            'currencies' => array(),
            'timeframes' => null,
            'fees' => array(
                'trading' => array(
                    'tierBased' => null,
                    'percentage' => null,
                    'taker' => null,
                    'maker' => null,
                ),
                'funding' => array(
                    'tierBased' => null,
                    'percentage' => null,
                    'withdraw' => array(),
                    'deposit' => array(),
                ),
            ),
            'status' => array(
                'status' => 'ok',
                'updated' => null,
                'eta' => null,
                'url' => null,
                'info' => null,
            ),
            'exceptions' => null,
            'httpExceptions' => array(
                '422' => '\\ccxt\\ExchangeError',
                '418' => '\\ccxt\\DDoSProtection',
                '429' => '\\ccxt\\RateLimitExceeded',
                '404' => '\\ccxt\\ExchangeNotAvailable',
                '409' => '\\ccxt\\ExchangeNotAvailable',
                '410' => '\\ccxt\\ExchangeNotAvailable',
                '451' => '\\ccxt\\ExchangeNotAvailable',
                '500' => '\\ccxt\\ExchangeNotAvailable',
                '501' => '\\ccxt\\ExchangeNotAvailable',
                '502' => '\\ccxt\\ExchangeNotAvailable',
                '520' => '\\ccxt\\ExchangeNotAvailable',
                '521' => '\\ccxt\\ExchangeNotAvailable',
                '522' => '\\ccxt\\ExchangeNotAvailable',
                '525' => '\\ccxt\\ExchangeNotAvailable',
                '526' => '\\ccxt\\ExchangeNotAvailable',
                '400' => '\\ccxt\\ExchangeNotAvailable',
                '403' => '\\ccxt\\ExchangeNotAvailable',
                '405' => '\\ccxt\\ExchangeNotAvailable',
                '503' => '\\ccxt\\ExchangeNotAvailable',
                '530' => '\\ccxt\\ExchangeNotAvailable',
                '408' => '\\ccxt\\RequestTimeout',
                '504' => '\\ccxt\\RequestTimeout',
                '401' => '\\ccxt\\AuthenticationError',
                '407' => '\\ccxt\\AuthenticationError',
                '511' => '\\ccxt\\AuthenticationError',
            ),
            'commonCurrencies' => array(
                'XBT' => 'BTC',
                'BCHSV' => 'BSV',
            ),
            'precisionMode' => TICK_SIZE,
            'paddingMode' => NO_PADDING,
            'limits' => array(
                'leverage' => array(
                    'min' => null,
                    'max' => null,
                ),
                'amount' => array(
                    'min' => null,
                    'max' => null,
                ),
                'price' => array(
                    'min' => null,
                    'max' => null,
                ),
                'cost' => array(
                    'min' => null,
                    'max' => null,
                ),
            ),
            'rollingWindowSize' => 60000,
        );
    }

    public function clean_rest_data(): void {
        $this->ids = null;
        $this->markets = null;
        $this->markets_by_id = null;
        $this->symbols = array();
        $this->codes = null;
        $this->currencies = $this->create_safe_dictionary();
        $this->currencies_by_id = null;
        $this->baseCurrencies = null;
        $this->quoteCurrencies = null;
        $this->last_http_response = null;
        // this.last_json_response = undefined; // not unified prop
        $this->last_response_headers = null;
        $this->last_request_headers = null;
    }

    public function clean_ws_data(): void {
        $this->balance = $this->create_safe_dictionary(true);
        $this->orderbooks = $this->create_safe_dictionary(true);
        $this->tickers = $this->create_safe_dictionary(true);
        $this->liquidations = null;
        $this->myLiquidations = null;
        $this->orders = null;
        $this->trades = $this->create_safe_dictionary(true);
        $this->transactions = $this->create_safe_dictionary();
        $this->ohlcvs = $this->create_safe_dictionary(true);
        $this->myTrades = null;
        $this->positions = null;
        $this->positionsByType = array();
    }

    public function before_close(): mixed {
        // called first by close (), a derived exchange overrides it to stop its own background loops
        // (e.g. scheduled keep-alive requests that would otherwise keep the event loop alive)
        return null;
    }

    public function safe_bool_n(mixed $dictionaryOrList, array $keys, ?bool $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @description safely extract boolean value from dictionary or list
         * @returns {bool | undefined}
         */
        $value = $this->safe_value_n($dictionaryOrList, $keys, $defaultValue);
        if (is_bool($value)) {
            return $value;
        }
        return $defaultValue;
    }

    public function safe_bool_2(mixed $dictionaryOrList, int|string|null $key1, int|string|null $key2, ?bool $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @description safely extract boolean value from dictionary or list
         * @returns {bool | undefined}
         */
        $value = $this->safe_value($dictionaryOrList, $key1);
        if (is_bool($value)) {
            return $value;
        }
        $value2 = $this->safe_value($dictionaryOrList, $key2);
        if (is_bool($value2)) {
            return $value2;
        }
        return $defaultValue;
    }

    public function safe_bool(mixed $dictionaryOrList, int|string|null $key, ?bool $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @description safely extract boolean value from dictionary or list
         * @returns {bool | undefined}
         */
        $value = $this->safe_value($dictionaryOrList, $key, $defaultValue);
        if (is_bool($value)) {
            return $value;
        }
        return $defaultValue;
    }

    public function safe_dict_n(mixed $dictionaryOrList, array $keys, ?array $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        $value = $this->safe_value_n($dictionaryOrList, $keys, $defaultValue);
        if ($this->is_dictionary($value)) {
            return $value;
        }
        return $defaultValue;
    }

    public function safe_dict(mixed $dictionaryOrList, int|string|null $key, ?array $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        $value = $this->safe_value($dictionaryOrList, $key, $defaultValue);
        if ($this->is_dictionary($value)) {
            return $value;
        }
        return $defaultValue;
    }

    public function safe_dict_2(mixed $dictionaryOrList, int|string|null $key1, string $key2, ?array $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        $value = $this->safe_value($dictionaryOrList, $key1);
        if ($this->is_dictionary($value)) {
            return $value;
        }
        $value2 = $this->safe_value($dictionaryOrList, $key2);
        if ($this->is_dictionary($value2)) {
            return $value2;
        }
        return $defaultValue;
    }

    public function safe_list_n(mixed $dictionaryOrList, array $keys, ?array $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        $value = $this->safe_value_n($dictionaryOrList, $keys, $defaultValue);
        if ($value === null) {
            return $defaultValue;
        }
        if (gettype($value) === 'array' && array_is_list($value)) {
            return $value;
        }
        return $defaultValue;
    }

    public function safe_list_2(mixed $dictionaryOrList, int|string|null $key1, string $key2, ?array $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        $value = $this->safe_value($dictionaryOrList, $key1);
        if (($value !== null) && (gettype($value) === 'array' && array_is_list($value))) {
            return $value;
        }
        $value2 = $this->safe_value($dictionaryOrList, $key2);
        if (($value2 !== null) && (gettype($value2) === 'array' && array_is_list($value2))) {
            return $value2;
        }
        return $defaultValue;
    }

    public function safe_string_list(mixed $dictionaryOrList, array $keys) {
        /**
         * @ignore
         * @method
         * @description a value that is a string or a list of strings by API contract, read as a list (a string becomes a one-element list)
         * @returns {string[]|undefined}
         */
        $str = $this->safe_string_n($dictionaryOrList, $keys);
        if ($str !== null) {
            return array($str);
        }
        return $this->safe_list_n($dictionaryOrList, $keys);
    }

    public function safe_list(mixed $dictionaryOrList, int|string|null $key, ?array $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        $value = $this->safe_value($dictionaryOrList, $key, $defaultValue);
        if ($value === null) {
            return $defaultValue;
        }
        if (gettype($value) === 'array' && array_is_list($value)) {
            return $value;
        }
        return $defaultValue;
    }

    public function handle_deltas(mixed $bookside, array $deltas) {
        for ($i = 0; $i < count($deltas); $i++) {
            $this->handle_delta($bookside, $deltas[$i]);
        }
    }

    public function handle_delta(mixed $bookside, mixed $delta) {
        throw new NotSupported($this->id . ' handleDelta not supported yet');
    }

    public function handle_book_deltas(mixed $orderbook, array $deltas) {
        for ($i = 0; $i < count($deltas); $i++) {
            $this->handle_book_delta($orderbook, $deltas[$i]);
        }
    }

    public function handle_book_delta(mixed $orderbook, mixed $delta) {
        throw new NotSupported($this->id . ' handleBookDelta not supported yet');
    }

    public function handle_deltas_with_keys(mixed $bookSide, array $deltas, int|string $priceKey = 0, int|string $amountKey = 1, int|string $countOrIdKey = 2) {
        for ($i = 0; $i < count($deltas); $i++) {
            $bidAsk = $this->parse_order_book_bid_ask($deltas[$i], $priceKey, $amountKey, $countOrIdKey);
            $bookSide->storeArray($bidAsk);
        }
    }

    public function get_cache_index(?array $orderbook, array $deltas) {
        // return the first index of the cache that can be applied to the orderbook or -1 if not possible.
        return -1;
    }

    public function arrays_concat(array $arraysOfArrays) {
        $result = array();
        for ($i = 0; $i < count($arraysOfArrays); $i++) {
            $result = array_merge(...array_filter(array($result, $arraysOfArrays[$i]), 'is_array'));
        }
        return $result;
    }

    public function find_timeframe(?string $timeframe, ?array $timeframes = null) {
        $timeframesResolved = ($timeframes === null) ? $this->timeframes : $timeframes;
        $keys = (is_array($timeframesResolved) ? array_keys($timeframesResolved) : array());
        for ($i = 0; $i < count($keys); $i++) {
            $key = $keys[$i];
            if ($this->safe_string($timeframesResolved, $key) === $timeframe) {
                return $key;
            }
        }
        return null;
    }

    public function check_proxy_url_settings(?string $url = null, ?string $method = null, ?array $headers = null, mixed $body = null) {
        $usedProxies = array();
        $proxyUrl = null;
        if ($this->proxyUrl !== null) {
            $usedProxies[] = 'proxyUrl';
            $proxyUrl = $this->proxyUrl;
        }
        if ($this->proxy_url !== null) {
            $usedProxies[] = 'proxy_url';
            $proxyUrl = $this->proxy_url;
        }
        if ($this->proxyUrlCallback !== null) {
            $usedProxies[] = 'proxyUrlCallback';
            $proxyUrl = ($this->proxyUrlCallback)($url, $method, $headers, $body);
        }
        if ($this->proxy_url_callback !== null) {
            $usedProxies[] = 'proxy_url_callback';
            $proxyUrl = ($this->proxy_url_callback)($url, $method, $headers, $body);
        }
        // backwards-compatibility
        if ($this->proxy !== null) {
            $usedProxies[] = 'proxy';
            if (is_callable($this->proxy)) {
                $proxyUrl = ($this->proxy)($url, $method, $headers, $body);
            } else {
                $proxyUrl = $this->proxy;
            }
        }
        $length = count($usedProxies);
        if ($length > 1) {
            $joinedProxyNames = implode(',', $usedProxies);
            throw new InvalidProxySettings($this->id . ' you have multiple conflicting proxy settings (' . $joinedProxyNames . '), please use only one from : proxyUrl, proxy_url, proxyUrlCallback, proxy_url_callback');
        }
        return $proxyUrl;
    }

    public function url_encoder_for_proxy_url(string $targetUrl) {
        // to be overriden
        if (mb_strpos($targetUrl, '?') !== false) {
            return $this->encode_uri_component($targetUrl);
        }
        return $targetUrl;
    }

    public function check_proxy_settings(?string $url = null, ?string $method = null, ?array $headers = null, mixed $body = null) {
        $usedProxies = array();
        $httpProxy = null;
        $httpsProxy = null;
        $socksProxy = null;
        // httpProxy
        $isHttpProxyDefined = $this->value_is_defined($this->httpProxy);
        $isHttp_proxy_defined = $this->value_is_defined($this->http_proxy);
        if ($isHttpProxyDefined || $isHttp_proxy_defined) {
            $usedProxies[] = 'httpProxy';
            $httpProxy = $isHttpProxyDefined ? $this->httpProxy : $this->http_proxy;
        }
        $ishttpProxyCallbackDefined = $this->value_is_defined($this->httpProxyCallback);
        $ishttp_proxy_callback_defined = $this->value_is_defined($this->http_proxy_callback);
        if ($ishttpProxyCallbackDefined || $ishttp_proxy_callback_defined) {
            $usedProxies[] = 'httpProxyCallback';
            $httpProxy = $ishttpProxyCallbackDefined ? ($this->httpProxyCallback)($url, $method, $headers, $body) : ($this->http_proxy_callback)($url, $method, $headers, $body);
        }
        // httpsProxy
        $isHttpsProxyDefined = $this->value_is_defined($this->httpsProxy);
        $isHttps_proxy_defined = $this->value_is_defined($this->https_proxy);
        if ($isHttpsProxyDefined || $isHttps_proxy_defined) {
            $usedProxies[] = 'httpsProxy';
            $httpsProxy = $isHttpsProxyDefined ? $this->httpsProxy : $this->https_proxy;
        }
        $ishttpsProxyCallbackDefined = $this->value_is_defined($this->httpsProxyCallback);
        $ishttps_proxy_callback_defined = $this->value_is_defined($this->https_proxy_callback);
        if ($ishttpsProxyCallbackDefined || $ishttps_proxy_callback_defined) {
            $usedProxies[] = 'httpsProxyCallback';
            $httpsProxy = $ishttpsProxyCallbackDefined ? ($this->httpsProxyCallback)($url, $method, $headers, $body) : ($this->https_proxy_callback)($url, $method, $headers, $body);
        }
        // socksProxy
        $isSocksProxyDefined = $this->value_is_defined($this->socksProxy);
        $isSocks_proxy_defined = $this->value_is_defined($this->socks_proxy);
        if ($isSocksProxyDefined || $isSocks_proxy_defined) {
            $usedProxies[] = 'socksProxy';
            $socksProxy = $isSocksProxyDefined ? $this->socksProxy : $this->socks_proxy;
        }
        $issocksProxyCallbackDefined = $this->value_is_defined($this->socksProxyCallback);
        $issocks_proxy_callback_defined = $this->value_is_defined($this->socks_proxy_callback);
        if ($issocksProxyCallbackDefined || $issocks_proxy_callback_defined) {
            $usedProxies[] = 'socksProxyCallback';
            $socksProxy = $issocksProxyCallbackDefined ? ($this->socksProxyCallback)($url, $method, $headers, $body) : ($this->socks_proxy_callback)($url, $method, $headers, $body);
        }
        // check
        $length = count($usedProxies);
        if ($length > 1) {
            $joinedProxyNames = implode(',', $usedProxies);
            throw new InvalidProxySettings($this->id . ' you have multiple conflicting proxy settings (' . $joinedProxyNames . '), please use only one from: httpProxy, httpsProxy, httpProxyCallback, httpsProxyCallback, socksProxy, socksProxyCallback');
        }
        return array($httpProxy, $httpsProxy, $socksProxy);
    }

    public function check_ws_proxy_settings(): array {
        $usedProxies = array();
        $wsProxy = null;
        $wssProxy = null;
        $wsSocksProxy = null;
        // ws proxy
        $isWsProxyDefined = $this->value_is_defined($this->wsProxy);
        $is_ws_proxy_defined = $this->value_is_defined($this->ws_proxy);
        if ($isWsProxyDefined || $is_ws_proxy_defined) {
            $usedProxies[] = 'wsProxy';
            $wsProxy = ($isWsProxyDefined) ? $this->wsProxy : $this->ws_proxy;
        }
        // wss proxy
        $isWssProxyDefined = $this->value_is_defined($this->wssProxy);
        $is_wss_proxy_defined = $this->value_is_defined($this->wss_proxy);
        if ($isWssProxyDefined || $is_wss_proxy_defined) {
            $usedProxies[] = 'wssProxy';
            $wssProxy = ($isWssProxyDefined) ? $this->wssProxy : $this->wss_proxy;
        }
        // ws socks proxy
        $isWsSocksProxyDefined = $this->value_is_defined($this->wsSocksProxy);
        $is_ws_socks_proxy_defined = $this->value_is_defined($this->ws_socks_proxy);
        if ($isWsSocksProxyDefined || $is_ws_socks_proxy_defined) {
            $usedProxies[] = 'wsSocksProxy';
            $wsSocksProxy = ($isWsSocksProxyDefined) ? $this->wsSocksProxy : $this->ws_socks_proxy;
        }
        // check
        $length = count($usedProxies);
        if ($length > 1) {
            $joinedProxyNames = implode(',', $usedProxies);
            throw new InvalidProxySettings($this->id . ' you have multiple conflicting proxy settings (' . $joinedProxyNames . '), please use only one from: wsProxy, wssProxy, wsSocksProxy');
        }
        return array($wsProxy, $wssProxy, $wsSocksProxy);
    }

    public function check_conflicting_proxies(?string $proxyAgentSet, ?string $proxyUrlSet) {
        $proxyAgentIsSet = ($proxyAgentSet !== null) && ($proxyAgentSet !== null) && ($proxyAgentSet !== '');
        $proxyUrlIsSet = ($proxyUrlSet !== null) && ($proxyUrlSet !== null) && ($proxyUrlSet !== '');
        if ($proxyAgentIsSet && $proxyUrlIsSet) {
            throw new InvalidProxySettings($this->id . ' you have multiple conflicting proxy settings, please use only one from : proxyUrl, httpProxy, httpsProxy, socksProxy');
        }
    }

    public function check_address(?string $address = null, ?string $code = null, ?string $tag = null) {
        if ($address === null) {
            throw new InvalidAddress($this->id . ' address is undefined');
        }
        // check the address is not the same letter like 'aaaaa' nor too short nor has a space
        $uniqChars = ($this->unique($this->string_to_chars_array($address)));
        $length = count($uniqChars); // py transpiler trick
        if ($length === 1 || mb_strlen($address) < $this->minFundingAddressLength || mb_strpos($address, ' ') !== false) {
            throw new InvalidAddress($this->id . ' address is invalid or has less than ' . ((string) $this->minFundingAddressLength) . ' characters: "' . ((string) $address) . '"');
        }
        if ($code !== null) {
            $tagRequiredCurrencies = $this->safe_list($this->options, 'withdrawTagRequiredCurrencies', array());
            if (in_array($code, $tagRequiredCurrencies, true)) {
                if ($tag === null) {
                    throw new ArgumentsRequired($this->id . ' withdraw() requires params["tag"] for ' . $code);
                }
            }
        }
        return $address;
    }

    public function find_message_hashes(mixed $client, string $element) {
        $result = array();
        $messageHashes = (is_array($client->futures) ? array_keys($client->futures) : array());
        for ($i = 0; $i < count($messageHashes); $i++) {
            $messageHash = $messageHashes[$i];
            if (mb_strpos($messageHash, $element) !== false) {
                $result[] = $messageHash;
            }
        }
        return $result;
    }

    public function filter_by_limit(array $array, ?int $limit = null, int|string $key = 'timestamp', bool $fromStart = false) {
        if ($limit !== null && $limit !== null) {
            $arrayLength = count($array);
            if ($arrayLength > 0) {
                $ascending = true;
                // a missing key reads as undefined, so no presence test is needed
                $first = $this->safe_float($array[0], $key);
                $last = $this->safe_float($array[$arrayLength - 1], $key);
                if ($first !== null && $last !== null) {
                    $ascending = $last >= $first; // true if array is sorted in ascending order based on 'timestamp'
                }
                if ($fromStart) {
                    if ($ascending) {
                        $limitResolved = ($limit > $arrayLength) ? $arrayLength : $limit;
                        return array_slice($array, 0, $limitResolved);
                    }
                } elseif (!$ascending) {
                    return array_slice($array, 0, $limit);
                }
                return array_slice($array, -$limit);
            }
        }
        return $array;
    }

    public function filter_by_since_limit(mixed $array, ?int $since = null, ?int $limit = null, int|string $key = 'timestamp', bool $tail = false) {
        if ($array === null) {
            return array();
        }
        $sinceIsDefined = $since !== null && $since !== null;
        $parsedArray = $this->to_array($array);
        $result = $parsedArray;
        if ($sinceIsDefined) {
            $result = array();
            for ($i = 0; $i < count($parsedArray); $i++) {
                $entry = $parsedArray[$i];
                $value = $this->safe_integer($entry, $key);
                if (($value !== null) && ($value !== 0) && ($value >= $since)) {
                    $result[] = $entry;
                }
            }
        }
        if ($tail && $limit !== null) {
            return array_slice($result, -$limit);
        }
        // if the user provided a 'since' argument
        // we want to limit the result starting from the 'since'
        $shouldFilterFromStart = !$tail && $sinceIsDefined;
        return $this->filter_by_limit($result, $limit, $key, $shouldFilterFromStart);
    }

    public function filter_by_value_since_limit(mixed $array, int|string $field, ?string $value = null, ?int $since = null, ?int $limit = null, string $key = 'timestamp', bool $tail = false) {
        $valueIsDefined = $this->value_is_defined($value);
        $sinceIsDefined = $since !== null && $since !== null;
        $parsedArray = $this->to_array($array);
        $result = $parsedArray;
        // single-pass filter for both symbol and since
        if ($valueIsDefined || $sinceIsDefined) {
            $result = array();
            for ($i = 0; $i < count($parsedArray); $i++) {
                $entry = $parsedArray[$i];
                // safeString (not entry[field]) so a missing field is a non-match, not a
                // KeyError in python/php — prediction structures key on outcome, not symbol
                $entryFiledEqualValue = $this->safe_string($entry, $field) === $value;
                $firstCondition = !$valueIsDefined || $entryFiledEqualValue;
                $entryKeyValue = $this->safe_integer($entry, $key);
                $entryKeyGESince = ($entryKeyValue !== null) && ($entryKeyValue !== 0) && ($since !== null) && ($entryKeyValue >= $since);
                $secondCondition = !$sinceIsDefined || $entryKeyGESince;
                if ($firstCondition && $secondCondition) {
                    $result[] = $entry;
                }
            }
        }
        if ($tail && $limit !== null) {
            return array_slice($result, -$limit);
        }
        return $this->filter_by_limit($result, $limit, $key, $sinceIsDefined);
    }

    public function set_sandbox_mode(bool $enabled) {
        /**
         * set the sandbox mode for the exchange
         * @param {boolean} $enabled true to enable sandbox mode, false to disable it
         */
        if ($enabled) {
            if (is_array($this->urls) && array_key_exists('test', $this->urls)) {
                if (is_string($this->urls['api'])) {
                    $this->urls['apiBackup'] = $this->urls['api'];
                    $this->urls['api'] = $this->urls['test'];
                } else {
                    $this->urls['apiBackup'] = $this->clone($this->urls['api']);
                    $this->urls['api'] = $this->clone($this->urls['test']);
                }
            } else {
                throw new NotSupported($this->id . ' does not have a sandbox URL');
            }
            // set flag
            $this->isSandboxModeEnabled = true;
        } elseif (is_array($this->urls) && array_key_exists('apiBackup', $this->urls)) {
            if (is_string($this->urls['api'])) {
                $this->urls['api'] = $this->urls['apiBackup'];
            } else {
                $this->urls['api'] = $this->clone($this->urls['apiBackup']);
            }
            $newUrls = $this->omit($this->urls, 'apiBackup');
            $this->urls = $newUrls;
            // set flag
            $this->isSandboxModeEnabled = false;
        }
    }

    public function enable_demo_trading(bool $enable) {
        /**
         * enables or disables demo trading mode
         * @param {boolean} [$enable] true if demo trading should be enabled, false otherwise
         */
        if ($this->isSandboxModeEnabled) {
            throw new NotSupported($this->id . ' demo trading does not support in sandbox environment. Please check https://www.binance.com/en/support/faq/detail/9be58f73e5e14338809e3b705b9687dd to see the differences');
        }
        if ($enable) {
            $this->urls['apiBackupDemoTrading'] = $this->urls['api'];
            $this->urls['api'] = $this->urls['demo'];
        } elseif (is_array($this->urls) && array_key_exists('apiBackupDemoTrading', $this->urls)) {
            $this->urls['api'] = $this->urls['apiBackupDemoTrading'];
            $newUrls = $this->omit($this->urls, 'apiBackupDemoTrading');
            $this->urls = $newUrls;
        }
        $this->options['enableDemoTrading'] = $enable;
    }

    public function sign(string $path, array $api = array('public'), string $method = 'GET', $params = array()) {
        return array(
            'url' => null,
            'method' => null,
            'headers' => null,
            'body' => null,
        );
    }

    public function fetch_accounts($params = array()) {
        throw new NotSupported($this->id . ' fetchAccounts() is not supported yet');
    }

    public function watch_liquidations(string $symbol, ?int $since = null, ?int $limit = null, $params = array()) {
        if ($this->has['watchLiquidationsForSymbols'] !== null && $this->has['watchLiquidationsForSymbols'] !== false) {
            return $this->watch_liquidations_for_symbols(array($symbol), $since, $limit, $params);
        }
        throw new NotSupported($this->id . ' watchLiquidations() is not supported yet');
    }

    public function watch_liquidations_for_symbols(array $symbols, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchLiquidationsForSymbols() is not supported yet');
    }

    public function watch_my_liquidations(string $symbol, ?int $since = null, ?int $limit = null, $params = array()) {
        if ($this->has['watchMyLiquidationsForSymbols'] !== null && $this->has['watchMyLiquidationsForSymbols'] !== false) {
            return $this->watch_my_liquidations_for_symbols(array($symbol), $since, $limit, $params);
        }
        throw new NotSupported($this->id . ' watchMyLiquidations() is not supported yet');
    }

    public function watch_my_liquidations_for_symbols(array $symbols, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchMyLiquidationsForSymbols() is not supported yet');
    }

    public function un_watch_orders(?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' unWatchOrders() is not supported yet');
    }

    public function un_watch_trades(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' unWatchTrades() is not supported yet');
    }

    public function un_watch_trades_for_symbols(array $symbols, $params = array()) {
        throw new NotSupported($this->id . ' unWatchTradesForSymbols() is not supported yet');
    }

    public function watch_ohlcv_for_symbols(array $symbolsAndTimeframes, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchOHLCVForSymbols() is not supported yet');
    }

    public function un_watch_ohlcv_for_symbols(array $symbolsAndTimeframes, $params = array()) {
        throw new NotSupported($this->id . ' unWatchOHLCVForSymbols() is not supported yet');
    }

    public function un_watch_order_book_for_symbols(array $symbols, $params = array()) {
        throw new NotSupported($this->id . ' unWatchOrderBookForSymbols() is not supported yet');
    }

    public function un_watch_positions(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' unWatchPositions() is not supported yet');
    }

    public function un_watch_ticker(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' unWatchTicker() is not supported yet');
    }

    public function un_watch_mark_price(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' unWatchMarkPrice() is not supported yet');
    }

    public function un_watch_mark_prices(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' unWatchMarkPrices() is not supported yet');
    }

    public function fetch_deposit_addresses(?array $codes = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchDepositAddresses() is not supported yet');
    }

    public function fetch_margin_mode(string $symbol, $params = array()) {
        if ($this->has['fetchMarginModes'] !== null && $this->has['fetchMarginModes'] !== false) {
            $marginModes = $this->fetch_margin_modes(array($symbol), $params);
            $marginMode = $this->safe_dict($marginModes, $symbol);
            return $marginMode;
        } else {
            throw new NotSupported($this->id . ' fetchMarginMode() is not supported yet');
        }
    }

    public function fetch_margin_modes(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchMarginModes () is not supported yet');
    }

    public function un_watch_order_book(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' unWatchOrderBook() is not supported yet');
    }

    public function fetch_time($params = array()) {
        throw new NotSupported($this->id . ' fetchTime() is not supported yet');
    }

    public function fetch_trading_limits(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchTradingLimits() is not supported yet');
    }

    public function parse_currency(array $rawCurrency) {
        throw new NotSupported($this->id . ' parseCurrency() is not supported yet');
    }

    public function parse_currencies(array $rawCurrencies) {
        $result = array();
        $arr = $this->to_array($rawCurrencies);
        for ($i = 0; $i < count($arr); $i++) {
            $parsed = $this->parse_currency($arr[$i]);
            if ($parsed === null) {
                continue;
            }
            $code = $this->safe_string($parsed, 'code');
            if ($code !== null) {
                $result[$code] = $parsed;
            }
        }
        return $result;
    }

    public function parse_market(array $market) {
        throw new NotSupported($this->id . ' parseMarket() is not supported yet');
    }

    public function parse_markets(array $markets) {
        $result = array();
        for ($i = 0; $i < count($markets); $i++) {
            $market = $this->parse_market($markets[$i]);
            // parseMarket returns undefined for a market it cannot build (e.g. unknown base or quote)
            if ($market !== null && $this->safe_string($market, 'id') !== null) {
                $result[] = $market;
            }
        }
        return $result;
    }

    public function parse_ticker(array $ticker, ?array $market = null) {
        throw new NotSupported($this->id . ' parseTicker() is not supported yet');
    }

    public function parse_deposit_address(array $depositAddress, ?array $currency = null) {
        throw new NotSupported($this->id . ' parseDepositAddress() is not supported yet');
    }

    public function parse_trade(array $trade, ?array $market = null) {
        throw new NotSupported($this->id . ' parseTrade() is not supported yet');
    }

    public function parse_transaction(array $transaction, ?array $currency = null) {
        throw new NotSupported($this->id . ' parseTransaction() is not supported yet');
    }

    public function parse_transfer(array $transfer, ?array $currency = null) {
        throw new NotSupported($this->id . ' parseTransfer() is not supported yet');
    }

    public function parse_account(array $account) {
        throw new NotSupported($this->id . ' parseAccount() is not supported yet');
    }

    public function parse_ledger_entry(array $item, ?array $currency = null) {
        throw new NotSupported($this->id . ' parseLedgerEntry() is not supported yet');
    }

    public function parse_order(array $order, ?array $market = null) {
        throw new NotSupported($this->id . ' parseOrder() is not supported yet');
    }

    public function fetch_cross_borrow_rates($params = array()) {
        throw new NotSupported($this->id . ' fetchCrossBorrowRates() is not supported yet');
    }

    public function fetch_isolated_borrow_rates($params = array()) {
        throw new NotSupported($this->id . ' fetchIsolatedBorrowRates() is not supported yet');
    }

    public function parse_market_leverage_tiers(mixed $info, ?array $market = null) {
        throw new NotSupported($this->id . ' parseMarketLeverageTiers() is not supported yet');
    }

    public function fetch_leverage_tiers(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchLeverageTiers() is not supported yet');
    }

    public function parse_position(array $position, ?array $market = null) {
        throw new NotSupported($this->id . ' parsePosition() is not supported yet');
    }

    public function parse_funding_rate_history(array $info, ?array $market = null) {
        throw new NotSupported($this->id . ' parseFundingRateHistory() is not supported yet');
    }

    public function parse_borrow_interest(array $info, ?array $market = null) {
        throw new NotSupported($this->id . ' parseBorrowInterest() is not supported yet');
    }

    public function parse_isolated_borrow_rate(array $info, ?array $market = null) {
        throw new NotSupported($this->id . ' parseIsolatedBorrowRate() is not supported yet');
    }

    public function parse_ws_trade(array $trade, ?array $market = null) {
        throw new NotSupported($this->id . ' parseWsTrade() is not supported yet');
    }

    public function parse_ws_order(array $order, ?array $market = null) {
        throw new NotSupported($this->id . ' parseWsOrder() is not supported yet');
    }

    public function parse_ws_order_trade(array $trade, ?array $market = null) {
        throw new NotSupported($this->id . ' parseWsOrderTrade() is not supported yet');
    }

    public function parse_ws_ohlcv(mixed $ohlcv, ?array $market = null) {
        return $this->parse_ohlcv($ohlcv, $market);
    }

    public function fetch_funding_rates(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchFundingRates() is not supported yet');
    }

    public function fetch_funding_intervals(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchFundingIntervals() is not supported yet');
    }

    public function watch_funding_rate(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' watchFundingRate() is not supported yet');
    }

    public function watch_funding_rates(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' watchFundingRates() is not supported yet');
    }

    public function un_watch_funding_rates(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' unWatchFundingRates() is not supported yet');
    }

    public function watch_funding_rates_for_symbols(array $symbols, $params = array()) {
        return $this->watch_funding_rates($symbols, $params);
    }

    public function transfer(string $code, float $amount, string $fromAccount, string $toAccount, $params = array()) {
        throw new NotSupported($this->id . ' transfer() is not supported yet');
    }

    public function withdraw(string $code, float $amount, string $address, $params = array()) {
        throw new NotSupported($this->id . ' withdraw() is not supported yet');
    }

    public function create_deposit_address(string $code, $params = array()) {
        throw new NotSupported($this->id . ' createDepositAddress() is not supported yet');
    }

    public function set_leverage(int $leverage, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' setLeverage() is not supported yet');
    }

    public function fetch_leverage(string $symbol, $params = array()) {
        if ($this->has['fetchLeverages'] !== null && $this->has['fetchLeverages'] !== false) {
            $leverages = $this->fetch_leverages(array($symbol), $params);
            $leverage = $this->safe_dict($leverages, $symbol);
            return $leverage;
        } else {
            throw new NotSupported($this->id . ' fetchLeverage() is not supported yet');
        }
    }

    public function fetch_leverages(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchLeverages() is not supported yet');
    }

    public function set_position_mode(bool $hedged, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' setPositionMode() is not supported yet');
    }

    public function add_margin(string $symbol, float $amount, $params = array()) {
        throw new NotSupported($this->id . ' addMargin() is not supported yet');
    }

    public function reduce_margin(string $symbol, float $amount, $params = array()) {
        throw new NotSupported($this->id . ' reduceMargin() is not supported yet');
    }

    public function set_margin(string $symbol, float $amount, $params = array()) {
        throw new NotSupported($this->id . ' setMargin() is not supported yet');
    }

    public function fetch_long_short_ratio(string $symbol, ?string $timeframe = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchLongShortRatio() is not supported yet');
    }

    public function fetch_long_short_ratio_history(?string $symbol = null, ?string $timeframe = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchLongShortRatioHistory() is not supported yet');
    }

    public function fetch_margin_adjustment_history(?string $symbol = null, ?string $type = null, ?int $since = null, ?int $limit = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchMarginAdjustmentHistory
         * @description fetches the history of margin added or reduced from contract isolated positions
         * @param {string} [symbol] unified market symbol
         * @param {string} [type] "add" or "reduce"
         * @param {int} [since] timestamp in ms of the earliest change to fetch
         * @param {int} [limit] the maximum amount of changes to fetch
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object[]} a list of [margin structures]{@link https://docs.ccxt.com/?id=margin-loan-structure}
         */
        throw new NotSupported($this->id . ' fetchMarginAdjustmentHistory() is not supported yet');
    }

    public function set_margin_mode(string $marginMode, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' setMarginMode() is not supported yet');
    }

    public function fetch_deposit_addresses_by_network(string $code, $params = array()) {
        throw new NotSupported($this->id . ' fetchDepositAddressesByNetwork() is not supported yet');
    }

    public function fetch_open_interest_history(string $symbol, string $timeframe = '1h', ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchOpenInterestHistory() is not supported yet');
    }

    public function fetch_open_interests(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchOpenInterests() is not supported yet');
    }

    public function sign_in($params = array()) {
        throw new NotSupported($this->id . ' signIn() is not supported yet');
    }

    public function fetch_payment_methods($params = array()) {
        throw new NotSupported($this->id . ' fetchPaymentMethods() is not supported yet');
    }

    public function parse_to_int(mixed $number) {
        // Solve Common parseInt misuse ex: parseInt ((since / 1000).toString ())
        // using a number as parameter which is not valid in ts
        // numberToString is typed as nullable under strictNullChecks; cast to string
        // the cast is erased at transpile-time, so output matches every target language, rather than
        // branching to a bare `NaN` literal, which has no symbol in Go/Java/C#
        $stringifiedNumber = $this->number_to_string($number);
        $convertedNumber = floatval($stringifiedNumber);
        return intval($convertedNumber);
    }

    public function parse_to_numeric(mixed $number) {
        $stringVersion = $this->number_to_string($number); // this will convert 1.0 and 1 to "1" and 1.1 to "1.1"
        // keep this in mind:
        // in JS:     1 === 1.0 is true
        // in Python: 1 == 1.0 is true
        // in PHP:    1 == 1.0 is true, but 1 === 1.0 is false.
        if (mb_strpos($stringVersion, '.') !== false) {
            return floatval($stringVersion);
        }
        return intval($stringVersion);
    }

    public function is_round_number(float $value) {
        // this method is similar to isInteger, but this is more loyal and does not check for types.
        // i.e. isRoundNumber(1.000) returns true, while isInteger(1.000) returns false
        $remainder = $this->number_to_string(fmod($value, 1));
        return ($remainder === '0') || ($remainder === '-0');
    }

    public function is_empty_string(mixed $value) {
        return !$this->value_is_defined($value) || $value === '';
    }

    public function safe_number_omit_zero(mixed $obj, int|string|null $key, ?float $defaultValue = null) {
        $value = $this->safe_string($obj, $key);
        $final = $this->parse_number($this->omit_zero($value));
        return ($final === null) ? $defaultValue : $final;
    }

    public function safe_integer_omit_zero(mixed $obj, int|string|null $key, ?int $defaultValue = null) {
        $timestamp = $this->safe_integer($obj, $key, $defaultValue);
        if ($timestamp === null || $timestamp === 0) {
            return null;
        }
        return $timestamp;
    }

    public function after_construct(array $userConfig = array()) {
        // networksById: inverse of options.networks, explicit options.networksById entries win
        $networkIdsToCodesGenerated = $this->invert_flat_string_dictionary($this->safe_dict($this->options, 'networks', array()));
        $this->options['networksById'] = $this->extend($networkIdsToCodesGenerated, $this->safe_dict($this->options, 'networksById', array()));
        $this->features_generator();
        $this->has_autocorrect();
        // init predefined markets if any
        if ($this->markets !== null) {
            $this->set_markets($this->markets);
        }
        // init the request rate limiter
        $this->init_rest_rate_limiter();
        // sanbox mode
        $isSandbox = $this->safe_bool_2($this->options, 'sandbox', 'testnet', false);
        if ($isSandbox) {
            $this->set_sandbox_mode(true);
        }
        // compatibility for sandbox/testnet options in userConfig
        if (($this->safe_bool($userConfig, 'sandbox', false)) || ($this->safe_bool($userConfig, 'testnet', false))) {
            $this->set_sandbox_mode(true);
        }
    }

    public function has_autocorrect(): void {
        $fallbacks = array(
            'fetchL2OrderBook' => 'fetchOrderBook',
            'createLimitOrder' => 'createOrder',
            'createMarketOrder' => 'createOrder',
            'createLimitOrderWs' => 'createOrderWs',
            'createMarketOrderWs' => 'createOrderWs',
        );
        $targets = (is_array($fallbacks) ? array_keys($fallbacks) : array());
        for ($i = 0; $i < count($targets); $i++) {
            $target = $targets[$i];
            $source = $this->safe_string($fallbacks, $target, '');
            $sourceDefined = (is_array($this->has) && array_key_exists($source ?? '', $this->has)) && ($this->has[$source] !== null);
            $targetDefined = (is_array($this->has) && array_key_exists($target ?? '', $this->has)) && ($this->has[$target] !== null);
            if ($sourceDefined && !$targetDefined) {
                $this->has[$target] = $this->has[$source];
            }
        }
    }

    public function init_rest_rate_limiter(): void {
        if ($this->rateLimit === null || ($this->id !== null && in_array($this->rateLimit, array(-1, -1.0), true))) {
            throw new ExchangeError($this->id . '.rateLimit property is not configured');
        }
        $refillRate = $this->MAX_VALUE;
        if ($this->rateLimit > 0) {
            $refillRate = 1 / $this->rateLimit;
        }
        $useLeaky = (in_array($this->rollingWindowSize, array(0, 0.0), true)) || ($this->rateLimiterAlgorithm === 'leakyBucket');
        $algorithm = $useLeaky ? 'leakyBucket' : 'rollingWindow';
        $defaultBucket = array(
            'delay' => 0.001,
            'capacity' => 1,
            'cost' => 1,
            'refillRate' => $refillRate,
            'algorithm' => $algorithm,
            'windowSize' => $this->rollingWindowSize,
            'rateLimit' => $this->rateLimit,
        );
        $existingBucket = ($this->tokenBucket === null) ? array() : $this->tokenBucket;
        $this->tokenBucket = $this->extend($defaultBucket, $existingBucket);
        $this->init_throttler();
    }

    public function features_generator(): void {
        //
        // in the exchange-specific features can be something like this, where we support 'string' aliases too:
        //
        //     {
        //         'my' : {
        //             'createOrder' : {...},
        //         },
        //         'swap': {
        //             'linear': {
        //                 'extends': my',
        //             },
        //         },
        //     }
        //
        if ($this->features === null) {
            return;
        }
        // reconstruct
        $initialFeatures = $this->features;
        $this->features = array();
        $unifiedMarketTypes = array('spot', 'swap', 'cfd', 'future', 'option');
        $subTypes = array('linear', 'inverse');
        // atm only support basic methods, eg: 'createOrder', 'fetchOrder', 'fetchOrders', 'fetchMyTrades'
        for ($i = 0; $i < count($unifiedMarketTypes); $i++) {
            $marketType = $unifiedMarketTypes[$i];
            // if marketType is not filled for this exchange, don't add that in `features`
            if (!(is_array($initialFeatures) && array_key_exists($marketType ?? '', $initialFeatures))) {
                $this->features[$marketType] = null;
            } elseif ($marketType === 'spot') {
                $this->features[$marketType] = $this->features_mapper($initialFeatures, $marketType);
            } else {
                $subTypeFeatures = array();
                for ($j = 0; $j < count($subTypes); $j++) {
                    $subType = $subTypes[$j];
                    $subTypeFeatures[$subType] = $this->features_mapper($initialFeatures, $marketType, $subType);
                }
                $this->features[$marketType] = $subTypeFeatures;
            }
        }
    }

    public function features_mapper(array $initialFeatures, string $marketType, ?string $subType = null) {
        $featuresObj = $this->safe_dict($initialFeatures, $marketType);
        if ($subType !== null) {
            $featuresObj = $this->safe_dict($featuresObj, $subType);
        }
        $extendsStr = $this->safe_string($featuresObj, 'extends');
        if ($extendsStr !== null) {
            $featuresObj = $this->omit($featuresObj, 'extends');
            $extendObj = $this->features_mapper($initialFeatures, $extendsStr);
            $featuresObj = $this->deep_extend($extendObj, $featuresObj);
        }
        // if exchange does not have that market-type (eg. future>inverse)
        if ($featuresObj === null) {
            return null;
        }
        //
        // ### corrections ###
        //
        // createOrder
        if (is_array($featuresObj) && array_key_exists('createOrder', $featuresObj)) {
            $createOrder = $this->extend(array(), $featuresObj['createOrder']);
            $value = $this->safe_dict($createOrder, 'attachedStopLossTakeProfit');
            $createOrder['stopLoss'] = $value;
            $createOrder['takeProfit'] = $value;
            if ($marketType === 'spot') {
                // default 'hedged': false
                $createOrder['hedged'] = false;
                // default 'leverage': false
                if (!(is_array($createOrder) && array_key_exists('leverage', $createOrder))) {
                    $createOrder['leverage'] = false;
                }
            }
            // default 'GTC' to true
            if ($this->safe_bool($createOrder['timeInForce'], 'GTC') === null) {
                $createOrder['timeInForce'] = $this->extend($this->safe_dict($createOrder, 'timeInForce', array()), array(
                    'GTC' => true,
                ));
            }
            $featuresObj['createOrder'] = $createOrder;
        }
        // other methods
        $keys = (is_array($featuresObj) ? array_keys($featuresObj) : array());
        for ($i = 0; $i < count($keys); $i++) {
            $key = $keys[$i];
            $featureBlock = $this->safe_dict($featuresObj, $key);
            if (!in_array($key, array('sandbox'), true) && $featureBlock !== null) {
                // default "symbolRequired" to false to all methods (except `createOrder`)
                if (!(is_array($featureBlock) && array_key_exists('symbolRequired', $featureBlock))) {
                    $featureBlock['symbolRequired'] = in_array($key, array('createOrder', 'createOrders', 'fetchOHLCV'), true);
                    $featuresObj[$key] = $featureBlock;
                }
            }
        }
        return $featuresObj;
    }

    public function feature_value(string $symbol, ?string $methodName = null, ?string $paramName = null, mixed $defaultValue = null) {
        /**
         * @method
         * @name exchange#featureValue
         * @description this method is a very deterministic to help users to know what feature is supported by the exchange
         * @param {string} [symbol] unified symbol
         * @param {string} [methodName] view currently supported methods: https://docs.ccxt.com/README?id=features
         * @param {string} [paramName] unified param value, like: `triggerPrice`, `stopLoss.triggerPrice` (check docs for supported param names)
         * @param {object} [defaultValue] return default value if no result found
         * @returns {object} returns feature value
         */
        $market = $this->market($symbol);
        return $this->feature_value_by_type($market['type'], $this->safe_string($market, 'subType'), $methodName, $paramName, $defaultValue);
    }

    public function feature_value_by_type(string $marketType, ?string $subType, ?string $methodName = null, ?string $paramName = null, mixed $defaultValue = null) {
        /**
         * @method
         * @name exchange#featureValueByType
         * @description this method is a very deterministic to help users to know what feature is supported by the exchange
         * @param {string} [marketType] supported only: "spot", "swap", "future"
         * @param {string} [subType] supported only: "linear", "inverse"
         * @param {string} [methodName] view currently supported methods: https://docs.ccxt.com/README?id=features
         * @param {string} [paramName] unified param value (check docs for supported param names)
         * @param {object} [defaultValue] return default value if no result found
         * @returns {object} returns feature value
         */
        // if exchange does not yet have features manually implemented
        if ($this->features === null) {
            return $defaultValue;
        }
        if ($marketType === null) {
            return $defaultValue; // marketType is required
        }
        // if marketType (e.g. 'option') does not exist in features
        if (!(is_array($this->features) && array_key_exists($marketType ?? '', $this->features))) {
            return $defaultValue; // unsupported marketType, check "exchange.features" for details
        }
        $methodsContainer = $this->safe_dict($this->features, $marketType);
        // if marketType dict undefined
        if ($methodsContainer === null) {
            return $defaultValue;
        }
        if ($subType === null) {
            if ($marketType !== 'spot') {
                return $defaultValue; // subType is required for non-spot markets
            }
        } else {
            if (!(is_array($methodsContainer) && array_key_exists($subType ?? '', $methodsContainer))) {
                return $defaultValue; // unsupported subType, check "exchange.features" for details
            }
            $methodsContainer = $this->safe_dict($methodsContainer, $subType);
            // if subType dict undefined
            if ($methodsContainer === null) {
                return $defaultValue;
            }
        }
        // if user wanted only marketType and didn't provide methodName, eg: featureIsSupported('spot')
        if ($methodName === null) {
            if ($defaultValue !== null) {
                return $defaultValue;
            }
            return $methodsContainer;
        }
        if (!(is_array($methodsContainer) && array_key_exists($methodName ?? '', $methodsContainer))) {
            return $defaultValue; // unsupported method, check "exchange.features" for details');
        }
        // if user wanted only method and didn't provide `paramName`, eg: featureIsSupported('swap', 'linear', 'createOrder')
        if ($paramName === null) {
            if ($defaultValue !== null) {
                return $defaultValue;
            }
            return $methodsContainer[$methodName];
        }
        $methodDict = $this->safe_dict($methodsContainer, $methodName);
        if ($methodDict === null) {
            return $defaultValue;
        }
        $splited = explode('.', $paramName); // can be only parent key (`stopLoss`) or with child (`stopLoss.triggerPrice`)
        $parentKey = $splited[0];
        $subKey = $this->safe_string($splited, 1);
        if (!(is_array($methodDict) && array_key_exists($parentKey ?? '', $methodDict))) {
            return $defaultValue; // unsupported paramName, check "exchange.features" for details');
        }
        $dictionary = $this->safe_dict($methodDict, $parentKey);
        if ($dictionary === null) {
            // if the value is not dictionary but a scalar value (or undefined), return as is
            return $methodDict[$parentKey];
        }
        // return as is, when calling without subKey eg: featureValueByType('spot', undefined, 'createOrder', 'stopLoss')
        if ($subKey === null) {
            return $methodDict[$parentKey];
        }
        // throw an exception for unsupported subKey
        if (!(is_array($dictionary) && array_key_exists($subKey ?? '', $dictionary))) {
            return $defaultValue; // unsupported subKey, check "exchange.features" for details
        }
        $subValue = $dictionary[$subKey];
        return $this->is_empty_string($subValue) ? null : $subValue;
    }

    public function orderbook_checksum_message(?string $symbol) {
        if ($symbol === null) {
            throw new ArgumentsRequired($this->id . ' orderbookChecksumMessage() requires a symbol argument');
        }
        return $symbol . ' : orderbook data checksum validation failed. You can reconnect by calling watchOrderBook again or you can mute the error by setting exchange.options["watchOrderBook"]["checksum"] = false';
    }

    public function get_default_options(): array {
        return array(
            // native-chain withdrawals of these currencies may need a destination tag / memo
            'withdrawTagRequiredCurrencies' => array(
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
            ),
        );
    }

    public function safe_ledger_entry(array $entry, ?array $currency = null) {
        $currencyResolved = $this->safe_currency(null, $currency);
        $direction = $this->safe_string($entry, 'direction');
        $before = $this->safe_string($entry, 'before');
        $after = $this->safe_string($entry, 'after');
        $amount = $this->safe_string($entry, 'amount');
        if ($amount !== null) {
            if ($before === null && $after !== null) {
                $before = Precise::string_sub($after, $amount);
            } elseif ($before !== null && $after === null) {
                $after = Precise::string_add($before, $amount);
            }
        }
        if ($before !== null && $after !== null) {
            if ($direction === null) {
                if (Precise::string_gt($before, $after)) {
                    $direction = 'out';
                }
                if (Precise::string_gt($after, $before)) {
                    $direction = 'in';
                }
            }
        }
        $rawFee = $this->safe_dict($entry, 'fee');
        $fee = ($rawFee === null) ? null : $this->parse_fee_numeric($rawFee);
        $timestamp = $this->safe_integer($entry, 'timestamp');
        $info = $this->safe_dict($entry, 'info', array());
        return array(
            'id' => $this->safe_string($entry, 'id'),
            'timestamp' => $timestamp,
            'datetime' => $this->iso8601($timestamp),
            'direction' => $direction,
            'account' => $this->safe_string($entry, 'account'),
            'referenceId' => $this->safe_string($entry, 'referenceId'),
            'referenceAccount' => $this->safe_string($entry, 'referenceAccount'),
            'type' => $this->safe_string($entry, 'type'),
            'currency' => $currencyResolved['code'],
            'amount' => $this->parse_number($amount),
            'before' => $this->parse_number($before),
            'after' => $this->parse_number($after),
            'status' => $this->safe_string($entry, 'status'),
            'fee' => $fee,
            'info' => $info,
        );
    }

    public function safe_currency_structure(array $currency) {
        // derive data from networks: deposit, withdraw, active, fee, limits, precision
        // Skip dictionary checks and key enumeration when no networks were supplied.
        if (is_array($currency) && array_key_exists('networks', $currency)) {
            $networks = $this->safe_dict($currency, 'networks', array());
            $keys = (is_array($networks) ? array_keys($networks) : array());
            $length = count($keys);
            for ($i = 0; $i < $length; $i++) {
                $key = $keys[$i];
                $network = $this->safe_dict($networks, $key, array());
                $deposit = $this->safe_bool($network, 'deposit');
                $currencyDeposit = $this->safe_bool($currency, 'deposit');
                if ($currencyDeposit === null || ($deposit === true)) {
                    $currency['deposit'] = $deposit;
                }
                $withdraw = $this->safe_bool($network, 'withdraw');
                $currencyWithdraw = $this->safe_bool($currency, 'withdraw');
                if ($currencyWithdraw === null || ($withdraw === true)) {
                    $currency['withdraw'] = $withdraw;
                }
                // find lowest fee (which is more desired)
                $fee = $this->safe_string($network, 'fee');
                $feeMain = $this->safe_string($currency, 'fee');
                if ($feeMain === null || Precise::string_lt($fee, $feeMain)) {
                    $currency['fee'] = $this->parse_number($fee);
                }
                // find lowest precision (which is more desired)
                $precision = $this->safe_string($network, 'precision');
                $precisionMain = $this->safe_string($currency, 'precision');
                if ($precisionMain === null || Precise::string_gt($precision, $precisionMain)) {
                    $currency['precision'] = $this->parse_number($precision);
                }
                // limits
                $limits = $this->safe_dict($network, 'limits');
                $limitsMain = $this->safe_dict($currency, 'limits', array());
                // deposits
                $limitsDeposit = $this->safe_dict($limits, 'deposit');
                $limitsDepositMain = $this->safe_dict($limitsMain, 'deposit', array());
                $limitsDepositNew = array();
                $limitsDepositMin = $this->safe_string($limitsDeposit, 'min');
                $limitsDepositMax = $this->safe_string($limitsDeposit, 'max');
                $limitsDepositMinMain = $this->safe_string($limitsDepositMain, 'min');
                $limitsDepositMaxMain = $this->safe_string($limitsDepositMain, 'max');
                // find min
                if ($limitsDepositMinMain === null || Precise::string_lt($limitsDepositMin, $limitsDepositMinMain)) {
                    $limitsDepositNew['min'] = $this->parse_number($limitsDepositMin);
                }
                // find max
                if ($limitsDepositMaxMain === null || Precise::string_gt($limitsDepositMax, $limitsDepositMaxMain)) {
                    $limitsDepositNew['max'] = $this->parse_number($limitsDepositMax);
                }
                // withdrawals
                $limitsWithdraw = $this->safe_dict($limits, 'withdraw');
                $limitsWithdrawMain = $this->safe_dict($limitsMain, 'withdraw', array());
                $limitsWithdrawNew = array();
                $limitsWithdrawMin = $this->safe_string($limitsWithdraw, 'min');
                $limitsWithdrawMax = $this->safe_string($limitsWithdraw, 'max');
                $limitsWithdrawMinMain = $this->safe_string($limitsWithdrawMain, 'min');
                $limitsWithdrawMaxMain = $this->safe_string($limitsWithdrawMain, 'max');
                // find min
                if ($limitsWithdrawMinMain === null || Precise::string_lt($limitsWithdrawMin, $limitsWithdrawMinMain)) {
                    $limitsWithdrawNew['min'] = $this->parse_number($limitsWithdrawMin);
                }
                // find max
                if ($limitsWithdrawMaxMain === null || Precise::string_gt($limitsWithdrawMax, $limitsWithdrawMaxMain)) {
                    $limitsWithdrawNew['max'] = $this->parse_number($limitsWithdrawMax);
                }
                $currency['limits'] = $this->extend($limitsMain, array(
                    'deposit' => $this->extend($limitsDepositMain, $limitsDepositNew),
                    'withdraw' => $this->extend($limitsWithdrawMain, $limitsWithdrawNew),
                ));
            }
        }
        // Avoid building nested limits when the exchange already supplied them.
        $defaultLimits = null;
        if (!(is_array($currency) && array_key_exists('limits', $currency))) {
            $defaultLimits = array(
                'deposit' => array(
                    'min' => null,
                    'max' => null,
                ),
                'withdraw' => array(
                    'min' => null,
                    'max' => null,
                ),
            );
        }
        return $this->extend(array(
            'info' => null,
            'id' => null,
            'numericId' => null,
            'code' => null,
            'precision' => null,
            'type' => null,
            'name' => null,
            'active' => null,
            'deposit' => null,
            'withdraw' => null,
            'fee' => null,
            'fees' => array(),
            'networks' => array(),
            'limits' => $defaultLimits,
        ), $currency);
    }

    public function safe_market_structure(?array $market = null) {
        $cleanStructure = array(
            'id' => null,
            'lowercaseId' => null,
            'symbol' => null,
            'base' => null,
            'quote' => null,
            'settle' => null,
            'baseId' => null,
            'quoteId' => null,
            'settleId' => null,
            'type' => null,
            'spot' => false,
            'margin' => null,
            'swap' => false,
            'future' => false,
            'option' => false,
            'index' => null,
            'active' => null,
            'contract' => false,
            'linear' => null,
            'inverse' => null,
            'subType' => null,
            'taker' => null,
            'maker' => null,
            'contractSize' => null,
            'expiry' => null,
            'expiryDatetime' => null,
            'strike' => null,
            'optionType' => null,
            'precision' => array(
                'amount' => null,
                'price' => null,
                'cost' => null,
                'base' => null,
                'quote' => null,
            ),
            'limits' => array(
                'leverage' => array(
                    'min' => null,
                    'max' => null,
                ),
                'amount' => array(
                    'min' => null,
                    'max' => null,
                ),
                'price' => array(
                    'min' => null,
                    'max' => null,
                ),
                'cost' => array(
                    'min' => null,
                    'max' => null,
                ),
            ),
            'marginModes' => array(
                'cross' => null,
                'isolated' => null,
            ),
            'created' => null,
            'info' => null,
        );
        if ($market !== null) {
            $result = $this->extend($cleanStructure, $market);
            // set undefined swap/future/etc
            if ($this->safe_bool($result, 'spot', false)) {
                if ($this->safe_bool($result, 'contract') === null) {
                    $result['contract'] = false;
                }
                if ($this->safe_bool($result, 'swap') === null) {
                    $result['swap'] = false;
                }
                if ($this->safe_bool($result, 'future') === null) {
                    $result['future'] = false;
                }
                if ($this->safe_bool($result, 'option') === null) {
                    $result['option'] = false;
                }
                if ($this->safe_bool($result, 'index') === null) {
                    $result['index'] = false;
                }
            }
            return $result;
        }
        return $this->extend($cleanStructure);
    }

    public function set_markets(mixed $markets, mixed $currencies = null) {
        $values = array();
        // build the id index locally and publish it in one swap, so ws handlers never see a half-built table
        $marketsById = array();
        // handle marketId conflicts
        // we insert spot markets first
        $marketValues = $this->sort_by($this->to_array($markets), 'spot', true, true);
        for ($i = 0; $i < count($marketValues); $i++) {
            $value = $this->safe_dict($marketValues, $i, array());
            // strip undefined-valued keys from the parsed market before deepExtend,
            // otherwise an explicit `taker: undefined` (from safeMarketStructure)
            // would clobber the fee defaults from this.fees['trading'] in the merge
            $valueDefined = array();
            $valueKeys = (is_array($value) ? array_keys($value) : array());
            for ($j = 0; $j < count($valueKeys); $j++) {
                $valueKey = $valueKeys[$j];
                if ($value[$valueKey] !== null) {
                    $valueDefined[$valueKey] = $value[$valueKey];
                }
            }
            $market = $this->deep_extend($this->safe_market_structure(), array(
                'precision' => $this->precision,
                'limits' => $this->limits,
            ), $this->fees['trading'], $valueDefined);
            if ($this->safe_bool($market, 'linear', false)) {
                $market['subType'] = 'linear';
            } elseif ($this->safe_bool($market, 'inverse', false)) {
                $market['subType'] = 'inverse';
            } else {
                $market['subType'] = null;
            }
            $id = $this->safe_string($market, 'id', '');
            if (!(is_array($marketsById) && array_key_exists($id ?? '', $marketsById))) {
                $marketsById[$id] = array();
            }
            $marketsById[$id][] = $market;
            $values[] = $market;
        }
        $this->markets = $this->map_to_safe_map($this->index_by($values, 'symbol'));
        $this->markets_by_id = $this->map_to_safe_map($marketsById);
        $marketsSortedBySymbol = $this->keysort($this->markets);
        $marketsSortedById = $this->keysort($this->markets_by_id);
        $this->symbols = (is_array($marketsSortedBySymbol) ? array_keys($marketsSortedBySymbol) : array());
        $this->ids = (is_array($marketsSortedById) ? array_keys($marketsSortedById) : array());
        $numCurrencies = 0;
        if ($currencies !== null) {
            $currenciesDict = $this->extend(array(), $currencies);
            $keys = (is_array($currenciesDict) ? array_keys($currenciesDict) : array());
            $numCurrencies = count($keys);
        }
        if ($numCurrencies > 0) {
            // currencies is always undefined when called in constructor but not when called from loadMarkets
            $this->currencies = $this->map_to_safe_map($this->deep_extend($this->currencies, $currencies));
        } else {
            $baseCurrencies = array();
            $quoteCurrencies = array();
            for ($i = 0; $i < count($values); $i++) {
                $market = $values[$i];
                $defaultCurrencyPrecision = ($this->precisionMode === DECIMAL_PLACES) ? 8 : $this->parse_number('1e-8');
                $marketPrecision = $this->safe_dict($market, 'precision', array());
                if (is_array($market) && array_key_exists('base', $market)) {
                    $currency = $this->safe_currency_structure(array(
                        'id' => $this->safe_string_2($market, 'baseId', 'base'),
                        'numericId' => $this->safe_integer($market, 'baseNumericId'),
                        'code' => $this->safe_string($market, 'base'),
                        'precision' => $this->safe_number_2($marketPrecision, 'base', 'amount', $defaultCurrencyPrecision),
                    ));
                    $baseCurrencies[] = $currency;
                }
                if (is_array($market) && array_key_exists('quote', $market)) {
                    $currency = $this->safe_currency_structure(array(
                        'id' => $this->safe_string_2($market, 'quoteId', 'quote'),
                        'numericId' => $this->safe_integer($market, 'quoteNumericId'),
                        'code' => $this->safe_string($market, 'quote'),
                        'precision' => $this->safe_number_2($marketPrecision, 'quote', 'price', $defaultCurrencyPrecision),
                    ));
                    $quoteCurrencies[] = $currency;
                }
            }
            $baseCurrencies = $this->sort_by($baseCurrencies, 'code', false, '');
            $quoteCurrencies = $this->sort_by($quoteCurrencies, 'code', false, '');
            $this->baseCurrencies = $this->map_to_safe_map($this->index_by($baseCurrencies, 'code'));
            $this->quoteCurrencies = $this->map_to_safe_map($this->index_by($quoteCurrencies, 'code'));
            $groupedCurrencies = $this->group_by(array_merge($baseCurrencies, $quoteCurrencies), 'code');
            $codes = (is_array($groupedCurrencies) ? array_keys($groupedCurrencies) : array());
            $resultingCurrencies = array();
            for ($i = 0; $i < count($codes); $i++) {
                $code = $codes[$i];
                $groupedCurrenciesCode = $this->safe_list($groupedCurrencies, $code, array());
                $highestPrecisionCurrency = $groupedCurrenciesCode[0];
                for ($j = 1; $j < count($groupedCurrenciesCode); $j++) {
                    $currentCurrency = $groupedCurrenciesCode[$j];
                    $currentPrecision = $this->safe_number($currentCurrency, 'precision');
                    $highestPrecision = $this->safe_number($highestPrecisionCurrency, 'precision');
                    if (($currentPrecision === null) || ($highestPrecision === null)) {
                        continue;
                    }
                    if ($this->precisionMode === TICK_SIZE) {
                        if ($highestPrecision > $currentPrecision) {
                            $highestPrecisionCurrency = $currentCurrency;
                        }
                    } elseif ($currentPrecision > $highestPrecision) {
                        $highestPrecisionCurrency = $currentCurrency;
                    }
                }
                $resultingCurrencies[] = $highestPrecisionCurrency;
            }
            $this->currencies = $this->map_to_safe_map($this->deep_extend($this->currencies, $this->index_by($this->sort_by($resultingCurrencies, 'code'), 'code')));
        }
        $this->currencies_by_id = $this->index_by($this->currencies, 'id');
        $currenciesSortedByCode = $this->keysort($this->currencies);
        $this->codes = (is_array($currenciesSortedByCode) ? array_keys($currenciesSortedByCode) : array());
        if ($this->markets === null) {
            throw new ExchangeError($this->id . ' setMarkets() markets not set');
        }
        return $this->markets;
    }

    public function set_markets_from_exchange(mixed $sourceExchange) {
        // Validate that both exchanges are of the same type
        if ($this->id !== $sourceExchange->id) {
            throw new ArgumentsRequired($this->id . ' shareMarkets() can only share markets with exchanges of the same type (got ' . $sourceExchange->id . ')');
        }
        // Validate that source exchange has loaded markets
        if (($sourceExchange->markets === null) || ($sourceExchange->markets === null)) {
            throw new ExchangeError('setMarketsFromExchange() source exchange must have loaded markets first. Can call by using loadMarkets function');
        }
        // Set all market-related data
        $this->markets = $sourceExchange->markets;
        $this->markets_by_id = $sourceExchange->markets_by_id;
        $this->symbols = $sourceExchange->symbols;
        $this->ids = $sourceExchange->ids;
        $this->currencies = $sourceExchange->currencies;
        $this->currencies_by_id = $sourceExchange->currencies_by_id;
        $this->baseCurrencies = $sourceExchange->baseCurrencies;
        $this->quoteCurrencies = $sourceExchange->quoteCurrencies;
        $this->codes = $sourceExchange->codes;
        // check marketHelperProps
        $sourceOptions = $sourceExchange->options;
        $sourceExchangeHelpers = $this->safe_list($sourceOptions, 'marketHelperProps', array());
        for ($i = 0; $i < count($sourceExchangeHelpers); $i++) {
            $helper = $this->safe_string($sourceExchangeHelpers, $i, '');
            if ($sourceOptions[$helper] !== null) {
                $this->options[$helper] = $sourceOptions[$helper];
            }
        }
        return $this;
    }

    public function get_describe_for_extended_ws_exchange(mixed $currentRestInstance, mixed $parentRestInstance, array $wsBaseDescribe) {
        $extendedRestDescribe = $this->deep_extend($parentRestInstance->describe(), $currentRestInstance->describe());
        $superWithRestDescribe = $this->deep_extend($extendedRestDescribe, $wsBaseDescribe);
        return $superWithRestDescribe;
    }

    public function safe_balance(array $balance) {
        $balances = $this->omit($balance, array('info', 'timestamp', 'datetime', 'free', 'used', 'total'));
        $codes = (is_array($balances) ? array_keys($balances) : array());
        $freeBalance = array();
        $usedBalance = array();
        $totalBalance = array();
        $debtBalance = array();
        for ($i = 0; $i < count($codes); $i++) {
            $code = $codes[$i];
            $total = $this->safe_string($balances[$code], 'total');
            $free = $this->safe_string($balances[$code], 'free');
            $used = $this->safe_string($balances[$code], 'used');
            $debt = $this->safe_string($balances[$code], 'debt');
            if (($total === null) && ($free !== null) && ($used !== null)) {
                $total = Precise::string_add($free, $used);
            }
            if (($free === null) && ($total !== null) && ($used !== null)) {
                $free = Precise::string_sub($total, $used);
            }
            if (($used === null) && ($total !== null) && ($free !== null)) {
                $used = Precise::string_sub($total, $free);
            }
            $freeBalance[$code] = $this->parse_number($free);
            $usedBalance[$code] = $this->parse_number($used);
            $totalBalance[$code] = $this->parse_number($total);
            $entry = array(
                'free' => $freeBalance[$code],
                'used' => $usedBalance[$code],
                'total' => $totalBalance[$code],
            );
            if ($debt !== null) {
                $debtBalance[$code] = $this->parse_number($debt);
                $entry['debt'] = $debtBalance[$code];
            }
            $balance[$code] = $this->extend($balances[$code], $entry);
        }
        $balance['free'] = $freeBalance;
        $balance['used'] = $usedBalance;
        $balance['total'] = $totalBalance;
        $debtBalanceArray = (is_array($debtBalance) ? array_keys($debtBalance) : array());
        $length = count($debtBalanceArray);
        if ($length !== 0) {
            $balance['debt'] = $debtBalance;
        }
        return $balance;
    }

    public function safe_order(array $order, ?array $market = null) {
        // parses numbers as strings
        // * it is important pass the trades as unparsed rawTrades
        $orderDict = $order;
        if ($order === null) {
            $orderDict = array();
        }
        $amount = $this->omit_zero($this->safe_string($orderDict, 'amount'));
        $remaining = $this->safe_string($orderDict, 'remaining');
        $filled = $this->safe_string($orderDict, 'filled');
        $cost = $this->safe_string($orderDict, 'cost');
        $average = $this->omit_zero($this->safe_string($orderDict, 'average'));
        $price = $this->omit_zero($this->safe_string($orderDict, 'price'));
        $lastTradeTimeTimestamp = $this->safe_integer($orderDict, 'lastTradeTimestamp');
        $symbol = $this->safe_string($orderDict, 'symbol');
        $side = $this->safe_string($orderDict, 'side');
        $status = $this->safe_string($orderDict, 'status');
        $parseFilled = ($filled === null);
        $parseCost = ($cost === null);
        $parseLastTradeTimeTimestamp = ($lastTradeTimeTimestamp === null);
        $fee = $this->safe_dict($orderDict, 'fee');
        $parseFee = ($fee === null);
        $parseFees = $this->safe_list($orderDict, 'fees') === null;
        $parseSymbol = $symbol === null;
        $parseSide = $side === null;
        $shouldParseFees = $parseFee || $parseFees;
        $tradeFeeCopies = array();
        $trades = array();
        if ($parseFilled || $parseCost || $shouldParseFees) {
            $trades = $this->safe_list($orderDict, 'trades', array());
            // Skip trade parsing for orders with no fills.
            $rawTradesLength = count($trades);
            if ($rawTradesLength > 0) {
                $firstTrade = $this->safe_dict($trades, 0);
                $tradesAreParsed = (($firstTrade !== null) && (is_array($firstTrade) && array_key_exists('info', $firstTrade)) && (is_array($firstTrade) && array_key_exists('id', $firstTrade)));
                if (!$tradesAreParsed) {
                    $trades = $this->parse_trades($trades, $market);
                }
            }
            $tradesLength = count($trades);
            if ($tradesLength > 0) {
                if ($parseFilled) {
                    $filled = '0';
                }
                if ($parseCost) {
                    $cost = '0';
                }
                for ($i = 0; $i < count($trades); $i++) {
                    $trade = $trades[$i];
                    if ($i === 0) {
                        // move properties that are defined in trades up into the order
                        if ($parseSymbol) {
                            $orderDict['symbol'] = $trade['symbol'];
                        }
                        if ($parseSide) {
                            $orderDict['side'] = $trade['side'];
                        }
                        if ($this->safe_string($orderDict, 'type') === null) {
                            $orderDict['type'] = $trade['type'];
                        }
                        if ($this->safe_string($orderDict, 'id') === null) {
                            $orderDict['id'] = $trade['order'];
                        }
                    }
                    $tradeAmount = $this->safe_string($trade, 'amount');
                    if ($parseFilled && ($tradeAmount !== null)) {
                        $filled = Precise::string_add($filled, $tradeAmount);
                    }
                    $tradeCost = $this->safe_string($trade, 'cost');
                    if ($parseCost && ($tradeCost !== null)) {
                        $cost = Precise::string_add($cost, $tradeCost);
                    }
                    if ($parseSymbol) {
                        $symbol = $this->safe_string($trade, 'symbol');
                    }
                    if ($parseSide) {
                        $side = $this->safe_string($trade, 'side');
                    }
                    $tradeTimestamp = $this->safe_integer($trade, 'timestamp');
                    if ($parseLastTradeTimeTimestamp && ($tradeTimestamp !== null)) {
                        if ($lastTradeTimeTimestamp === null || $tradeTimestamp > $lastTradeTimeTimestamp) {
                            $lastTradeTimeTimestamp = $tradeTimestamp;
                        }
                    }
                    if ($shouldParseFees) {
                        $tradeFees = $this->safe_list($trade, 'fees');
                        if ($tradeFees !== null) {
                            for ($j = 0; $j < count($tradeFees); $j++) {
                                $tradeFee = $tradeFees[$j];
                                $tradeFeeCopies[] = $this->extend(array(), $tradeFee);
                            }
                        } else {
                            $tradeFee = $this->safe_dict($trade, 'fee');
                            if ($tradeFee !== null) {
                                $tradeFeeCopies[] = $this->extend(array(), $tradeFee);
                            }
                        }
                    }
                }
            }
        }
        // Skip fee aggregation when neither the order nor its trades report fees.
        $tradeFeeCount = count($tradeFeeCopies);
        if ($parseFee && $parseFees && ($tradeFeeCount === 0)) {
            $orderDict['fees'] = array();
        } elseif ($shouldParseFees) {
            $fees = array_merge($this->safe_list($orderDict, 'fees', array()), $tradeFeeCopies);
            $reducedFees = $fees;
            if ($this->reduceFees) {
                $reducedFees = $this->reduce_fees_by_currency($fees);
            }
            $reducedLength = count($reducedFees);
            $numericFees = array();
            for ($i = 0; $i < count($reducedFees); $i++) {
                $numericFees[] = $this->parse_fee_numeric($reducedFees[$i]);
                if ($parseFee && ($reducedLength === 1)) {
                    $orderDict['fee'] = $this->parse_fee_numeric($reducedFees[$i]);
                }
            }
            if (!$parseFee && ($reducedLength === 0)) {
                // copy fee to avoid modification by reference
                $orderDict['fees'] = array($this->parse_fee_numeric($fee));
            } else {
                $orderDict['fees'] = $numericFees;
            }
        }
        if ($amount === null) {
            // ensure amount = filled + remaining
            if ($filled !== null && $remaining !== null) {
                $amount = Precise::string_add($filled, $remaining);
            } elseif ($status === 'closed') {
                $amount = $filled;
            }
        }
        if ($filled === null) {
            if ($amount !== null && $remaining !== null) {
                $filled = Precise::string_sub($amount, $remaining);
            } elseif ($status === 'closed' && $amount !== null) {
                $filled = $amount;
            }
        }
        if ($remaining === null) {
            if ($amount !== null && $filled !== null) {
                $remaining = Precise::string_sub($amount, $filled);
            } elseif ($status === 'closed') {
                $remaining = '0';
            }
        }
        // Defer market lookups and decimal math until we need to derive average or cost.
        $calculateAverage = ($average === null) && ($filled !== null) && ($cost !== null) && Precise::string_gt($filled, '0');
        $calculateCost = $parseCost && ($filled !== null) && (($average !== null) || ($price !== null) || $calculateAverage);
        if ($calculateAverage || $calculateCost) {
            $inverse = $this->safe_bool($market, 'inverse', false);
            $contractSize = $this->number_to_string($this->safe_value($market, 'contractSize', 1));
            $filledTimesContractSize = Precise::string_mul($filled, $contractSize);
            if ($calculateAverage) {
                $average = ($inverse) ? Precise::string_div($filledTimesContractSize, $cost) : Precise::string_div($cost, $filledTimesContractSize);
            }
            if ($parseCost && (($average !== null) || ($price !== null))) {
                $multiplyPrice = ($average === null) ? $price : $average;
                $cost = ($inverse) ? Precise::string_div($filledTimesContractSize, $multiplyPrice) : Precise::string_mul($filledTimesContractSize, $multiplyPrice);
            }
        }
        // support for market orders
        $orderType = $this->safe_string($orderDict, 'type');
        if (($orderType === 'market') && (($price === null) || Precise::string_equals($price, '0'))) {
            $price = $average;
        }
        // we have trades with string values at this point so we will mutate them
        $numericTrades = array();
        for ($i = 0; $i < count($trades); $i++) {
            $entry = $this->extend(array(), $this->safe_dict($trades, $i, array()));
            $entry['amount'] = $this->safe_number($entry, 'amount');
            $entry['price'] = $this->safe_number($entry, 'price');
            $entry['cost'] = $this->safe_number($entry, 'cost');
            $tradeFee = $this->safe_dict($entry, 'fee', array());
            $tradeFee['cost'] = $this->safe_number($tradeFee, 'cost');
            if (is_array($tradeFee) && array_key_exists('rate', $tradeFee)) {
                $tradeFee['rate'] = $this->safe_number($tradeFee, 'rate');
            }
            $entryFees = $this->safe_list($entry, 'fees');
            $numericEntryFees = array();
            if ($entryFees !== null) {
                for ($j = 0; $j < count($entryFees); $j++) {
                    $entryFee = $this->extend(array(), $this->safe_dict($entryFees, $j, array()));
                    $entryFee['cost'] = $this->safe_number($entryFee, 'cost');
                    $numericEntryFees[] = $entryFee;
                }
            }
            $entry['fees'] = $numericEntryFees;
            $entry['fee'] = $tradeFee;
            $numericTrades[] = $entry;
        }
        $trades = $numericTrades;
        $timeInForce = $this->safe_string($orderDict, 'timeInForce');
        $requestedPostOnly = $this->safe_bool($orderDict, 'postOnly');
        $postOnly = $requestedPostOnly;
        // Only look up trigger prices for market orders missing timeInForce.
        if ($timeInForce === null) {
            if (($orderType === 'market') && ($this->safe_string($orderDict, 'triggerPrice') === null) && ($this->safe_string($orderDict, 'stopLossPrice') === null) && ($this->safe_string($orderDict, 'takeProfitPrice') === null)) {
                $timeInForce = 'IOC';
            }
            // allow postOnly override
            if ($requestedPostOnly === true) {
                $timeInForce = 'PO';
            }
        } elseif ($requestedPostOnly === null) {
            $postOnly = $timeInForce === 'PO';
        }
        $timestamp = $this->safe_integer($orderDict, 'timestamp');
        $lastUpdateTimestamp = $this->safe_integer($orderDict, 'lastUpdateTimestamp');
        $datetime = $this->safe_string($orderDict, 'datetime');
        if ($datetime === null) {
            $datetime = $this->iso8601($timestamp);
        }
        $triggerPrice = $this->parse_number($this->safe_string_2($orderDict, 'triggerPrice', 'stopPrice'));
        $takeProfitPrice = $this->parse_number($this->safe_string($orderDict, 'takeProfitPrice'));
        $stopLossPrice = $this->parse_number($this->safe_string($orderDict, 'stopLossPrice'));
        return $this->extend($orderDict, array(
            'id' => $this->safe_string($orderDict, 'id'),
            'clientOrderId' => $this->safe_string($orderDict, 'clientOrderId'),
            'timestamp' => $timestamp,
            'datetime' => $datetime,
            'symbol' => $symbol,
            'type' => $orderType,
            'side' => $side,
            'lastTradeTimestamp' => $lastTradeTimeTimestamp,
            'lastUpdateTimestamp' => $lastUpdateTimestamp,
            'price' => $this->parse_number($price),
            'amount' => $this->parse_number($amount),
            'cost' => $this->parse_number($cost),
            'average' => $this->parse_number($average),
            'filled' => $this->parse_number($filled),
            'remaining' => $this->parse_number($remaining),
            'timeInForce' => $timeInForce,
            'postOnly' => $postOnly,
            'trades' => $trades,
            'reduceOnly' => $this->safe_bool($orderDict, 'reduceOnly'),
            'stopPrice' => $triggerPrice,
            'triggerPrice' => $triggerPrice,
            'takeProfitPrice' => $takeProfitPrice,
            'stopLossPrice' => $stopLossPrice,
            'status' => $status,
            'fee' => $this->safe_dict($orderDict, 'fee'),
        ));
    }

    public function parse_orders(?array $orders, ?array $market = null, ?int $since = null, ?int $limit = null, $params = array()) {
        //
        // the value of orders is either a dict or a list
        //
        // dict
        //
        //     {
        //         'id1': { ... },
        //         'id2': { ... },
        //         'id3': { ... },
        //         ...
        //     }
        //
        // list
        //
        //     [
        //         { 'id': 'id1', ... },
        //         { 'id': 'id2', ... },
        //         { 'id': 'id3', ... },
        //         ...
        //     ]
        //
        if ($orders === null) {
            return array();
        }
        $results = array();
        if (gettype($orders) === 'array' && array_is_list($orders)) {
            for ($i = 0; $i < count($orders); $i++) {
                $parsed = $this->parse_order($this->safe_dict($orders, $i, array()), $market); // don't inline this call
                $order = $this->extend($parsed, $params);
                $results[] = $order;
            }
        } else {
            $noExtraKeys = array();
            return $this->parse_orders($this->add_key_in_array_items($this->extend($orders, $noExtraKeys), 'id'), $market, $since, $limit, $params);
        }
        $results = $this->sort_by($results, 'timestamp');
        $symbol = $this->safe_string($market, 'symbol');
        return $this->filter_by_symbol_since_limit($results, $symbol, $since, $limit);
    }

    public function calculate_fee_with_rate(string $symbol, string $type, string $side, float $amount, float $price, string $takerOrMaker = 'taker', ?float $feeRate = null, $params = array()) {
        if ($type === 'market' && $takerOrMaker === 'maker') {
            throw new ArgumentsRequired($this->id . ' calculateFee() - you have provided incompatible arguments - "market" type order can not be "maker". Change either the "type" or the "takerOrMaker" argument to calculate the fee.');
        }
        $markets = $this->markets;
        if ($markets === null) {
            throw new ExchangeError($this->id . ' markets not loaded');
        }
        $market = $this->safe_dict($markets, $symbol, array());
        $feeSide = $this->safe_string($market, 'feeSide', 'quote');
        $useQuote = null;
        if ($feeSide === 'get') {
            // the fee is always in the currency you get
            $useQuote = $side === 'sell';
        } elseif ($feeSide === 'give') {
            // the fee is always in the currency you give
            $useQuote = $side === 'buy';
        } else {
            // the fee is always in feeSide currency
            $useQuote = $feeSide === 'quote';
        }
        $cost = $this->number_to_string($amount);
        $key = null;
        if ($useQuote) {
            $priceString = $this->number_to_string($price);
            $cost = Precise::string_mul($cost, $priceString);
            $key = 'quote';
        } else {
            $key = 'base';
        }
        // for derivatives, the fee is in 'settle' currency
        if (!$this->safe_bool($market, 'spot', false)) {
            $key = 'settle';
        }
        // even if `takerOrMaker` argument was set to 'maker', for 'market' orders we should forcefully override it to 'taker'
        $takerOrMakerResolved = ($type === 'market') ? 'taker' : $takerOrMaker;
        $rate = ($feeRate !== null) ? $this->number_to_string($feeRate) : $this->safe_string($market, $takerOrMakerResolved);
        $cost = Precise::string_mul($cost, $rate);
        return array(
            'type' => $takerOrMakerResolved,
            'currency' => $market[$key],
            'rate' => $this->parse_number($rate),
            'cost' => $this->parse_number($cost),
        );
    }

    public function calculate_fee(string $symbol, string $type, string $side, float $amount, float $price, string $takerOrMaker = 'taker', $params = array()) {
        /**
         * @method
         * @description calculates the presumptive fee that would be charged for an order
         * @param {string} symbol unified market symbol
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade, in units of the base currency on most exchanges, or number of contracts
         * @param {float} price the price for the order to be filled at, in units of the quote currency
         * @param {string} takerOrMaker 'taker' or 'maker'
         * @param {object} params
         * @returns {object} contains the rate, the percentage multiplied to the order amount to obtain the fee amount, and cost, the total value of the fee in units of the quote currency, for the order
         */
        return $this->calculate_fee_with_rate($symbol, $type, $side, $amount, $price, $takerOrMaker, null, $params);
    }

    public function safe_liquidation(array $liquidation, ?array $market = null) {
        $contracts = $this->safe_string($liquidation, 'contracts');
        $contractSize = $this->safe_string($market, 'contractSize');
        $price = $this->safe_string($liquidation, 'price');
        $baseValue = $this->safe_string($liquidation, 'baseValue');
        $quoteValue = $this->safe_string($liquidation, 'quoteValue');
        if (($baseValue === null) && ($contracts !== null) && ($contractSize !== null) && ($price !== null)) {
            $baseValue = Precise::string_mul($contracts, $contractSize);
        }
        if (($quoteValue === null) && ($baseValue !== null) && ($price !== null)) {
            $quoteValue = Precise::string_mul($baseValue, $price);
        }
        $liquidation['contracts'] = $this->parse_number($contracts);
        $liquidation['contractSize'] = $this->parse_number($contractSize);
        $liquidation['price'] = $this->parse_number($price);
        $liquidation['baseValue'] = $this->parse_number($baseValue);
        $liquidation['quoteValue'] = $this->parse_number($quoteValue);
        return $liquidation;
    }

    public function safe_trade(array $trade, ?array $market = null) {
        $amount = $this->safe_string($trade, 'amount');
        $price = $this->safe_string($trade, 'price');
        $cost = $this->safe_string($trade, 'cost');
        // Avoid contract lookups and decimal math unless we can derive cost.
        if (($cost === null) && ($price !== null) && ($amount !== null)) {
            $contractSize = $this->safe_string($market, 'contractSize');
            if ($contractSize === null) {
                $cost = Precise::string_mul($price, $amount);
            } else {
                $inverse = $this->safe_bool($market, 'inverse', false);
                $multiplyPrice = ($inverse) ? Precise::string_div('1', $price) : $price;
                $cost = Precise::string_mul(Precise::string_mul($multiplyPrice, $contractSize), $amount);
            }
        }
        // Bypass fee parsing for public trades without fee data.
        if (($this->safe_dict($trade, 'fee') === null) && ($this->safe_list($trade, 'fees') === null)) {
            $emptyFee = array(
                'cost' => null,
                'currency' => null,
            );
            $trade['fee'] = $emptyFee;
            $trade['fees'] = array();
        } else {
            list($resultFee, $resultFees) = $this->parsed_fee_and_fees($trade);
            $trade['fee'] = $resultFee;
            $trade['fees'] = $resultFees;
        }
        $trade['amount'] = $this->parse_number($amount);
        $trade['price'] = $this->parse_number($price);
        $trade['cost'] = $this->parse_number($cost);
        return $trade;
    }

    public function create_ccxt_trade_id(?int $timestamp = null, ?string $side = null, ?string $amount = null, ?string $price = null, ?string $takerOrMaker = null) {
        // this approach is being used by multiple exchanges (mexc, woo, coinsbit, dydx, ...)
        if ($timestamp !== null) {
            $id = $this->number_to_string($timestamp);
            if ($side !== null) {
                $id .= '-' . $side;
            }
            if ($amount !== null) {
                $id .= '-' . $amount;
            }
            if ($price !== null) {
                $id .= '-' . $price;
            }
            if ($takerOrMaker !== null) {
                $id .= '-' . $takerOrMaker;
            }
            return $id;
        }
        return null;
    }

    public function parsed_fee_and_fees(array $container) {
        $parsedFees = array();
        $fee = $this->safe_dict($container, 'fee');
        $feeDefined = $fee !== null;
        $feesDefined = $this->safe_list($container, 'fees') !== null;
        if (!$feeDefined && !$feesDefined) {
            // the common case for public trades: the fee is empty and `fees` is an empty array
            $emptyFee = array(
                'cost' => null,
                'currency' => null,
            );
            return array($emptyFee, $parsedFees);
        }
        // parsing only if at least one of them is defined
        if ($feeDefined || $feesDefined) {
            $feeList = array();
            if ($fee !== null) {
                $fee = $this->parse_fee_numeric($fee);
                $feeList[] = $fee;
            }
            // when 'fees' are not set, the single fee is the list, otherwise reparse them
            $rawFees = array_merge($this->safe_list($container, 'fees', $feeList), array());
            $reducedFees = $rawFees;
            if ($this->reduceFees) {
                $reducedFees = $this->reduce_fees_by_currency($rawFees);
            }
            $reducedLength = count($reducedFees);
            for ($i = 0; $i < count($reducedFees); $i++) {
                $parsedFees[] = $this->parse_fee_numeric($reducedFees[$i]);
                if ($reducedLength === 1) {
                    $fee = $this->parse_fee_numeric($reducedFees[$i]);
                }
            }
            if ($reducedLength === 0) {
                $fee = null;
            }
        }
        // in case `fee & fees` are undefined, the fee is empty and `fees` is an empty array
        if ($fee === null) {
            $fee = array(
                'cost' => null,
                'currency' => null,
            );
        }
        return array($this->extend(array(), $fee), $parsedFees);
    }

    public function parse_fee_numeric(array $fee) {
        $result = $this->extend(array(), $fee);
        $result['cost'] = $this->safe_number($result, 'cost'); // ensure numeric
        if (is_array($result) && array_key_exists('rate', $result)) {
            $result['rate'] = $this->safe_number($result, 'rate');
        }
        return $result;
    }

    public function find_nearest_ceiling(array $arr, float $providedValue) {
        //  i.e. findNearestCeiling ([ 10, 30, 50],  23) returns 30
        $length = count($arr);
        for ($i = 0; $i < $length; $i++) {
            $current = $arr[$i];
            if ($providedValue <= $current) {
                return $current;
            }
        }
        return $arr[$length - 1];
    }

    public function add_key_in_array_items(array $obj, string $keyName) {
        $result = array();
        $objDict = $this->extend(array(), $obj);
        $keys = (is_array($objDict) ? array_keys($objDict) : array());
        for ($i = 0; $i < count($keys); $i++) {
            $key = $keys[$i];
            $item = $obj[$key];
            if ($item === null) {
                continue;
            }
            $itemWithKey = $this->extend(array(), $item);
            $itemWithKey[$keyName] = $key;
            $result[] = $itemWithKey;
        }
        return $result;
    }

    public function invert_flat_string_dictionary(array $dict) {
        $reversed = array();
        $keys = (is_array($dict) ? array_keys($dict) : array());
        for ($i = 0; $i < count($keys); $i++) {
            $key = $keys[$i];
            $value = $dict[$key];
            if (is_string($value)) {
                $reversed[$value] = $key;
            }
        }
        return $reversed;
    }

    public function string_to_base16(mixed $str) {
        return '0x' . bin2hex(base64_decode(base64_encode($str)));
    }

    public function reduce_fees_by_currency(array $fees) {
        //
        // this function takes a list of fee structures having the following format
        //
        //     string = true
        //
        //     [
        //         { 'currency': 'BTC', 'cost': '0.1' },
        //         { 'currency': 'BTC', 'cost': '0.2'  },
        //         { 'currency': 'BTC', 'cost': '0.2', 'rate': '0.00123' },
        //         { 'currency': 'BTC', 'cost': '0.4', 'rate': '0.00123' },
        //         { 'currency': 'BTC', 'cost': '0.5', 'rate': '0.00456' },
        //         { 'currency': 'USDT', 'cost': '12.3456' },
        //     ]
        //
        //     string = false
        //
        //     [
        //         { 'currency': 'BTC', 'cost': 0.1 },
        //         { 'currency': 'BTC', 'cost': 0.2 },
        //         { 'currency': 'BTC', 'cost': 0.2, 'rate': 0.00123 },
        //         { 'currency': 'BTC', 'cost': 0.4, 'rate': 0.00123 },
        //         { 'currency': 'BTC', 'cost': 0.5, 'rate': 0.00456 },
        //         { 'currency': 'USDT', 'cost': 12.3456 },
        //     ]
        //
        // and returns a reduced fee list, where fees are summed per currency and rate (if any)
        //
        //     string = true
        //
        //     [
        //         { 'currency': 'BTC', 'cost': '0.4'  },
        //         { 'currency': 'BTC', 'cost': '0.6', 'rate': '0.00123' },
        //         { 'currency': 'BTC', 'cost': '0.5', 'rate': '0.00456' },
        //         { 'currency': 'USDT', 'cost': '12.3456' },
        //     ]
        //
        //     string  = false
        //
        //     [
        //         { 'currency': 'BTC', 'cost': 0.3  },
        //         { 'currency': 'BTC', 'cost': 0.6, 'rate': 0.00123 },
        //         { 'currency': 'BTC', 'cost': 0.5, 'rate': 0.00456 },
        //         { 'currency': 'USDT', 'cost': 12.3456 },
        //     ]
        //
        $reduced = array();
        $feesList = $this->to_array($fees);
        for ($i = 0; $i < count($feesList); $i++) {
            $fee = $feesList[$i];
            $code = $this->safe_string($fee, 'currency');
            $feeCurrencyCode = ($code !== null) ? $code : ((string) $i);
            if ($feeCurrencyCode !== null) {
                $rate = $this->safe_string($fee, 'rate');
                $cost = $this->safe_string($fee, 'cost');
                if ($cost === null) {
                    // omit undefined cost, as it does not make sense, however, don't omit '0' costs, as they still make sense
                    continue;
                }
                $rates = $this->safe_dict($reduced, $feeCurrencyCode, array());
                $rateKey = ($rate === null) ? '' : $rate;
                if (is_array($rates) && array_key_exists($rateKey ?? '', $rates)) {
                    $previousCost = $this->safe_string($rates[$rateKey], 'cost');
                    $summedRateFee = array(
                        'currency' => $code,
                        'cost' => Precise::string_add($previousCost, $cost),
                    );
                    if ($rate !== null) {
                        $summedRateFee['rate'] = $rate;
                    }
                    $rates[$rateKey] = $summedRateFee;
                } else {
                    $newRateFee = array(
                        'currency' => $code,
                        'cost' => $cost,
                    );
                    if ($rate !== null) {
                        $newRateFee['rate'] = $rate;
                    }
                    $rates[$rateKey] = $newRateFee;
                }
                $reduced[$feeCurrencyCode] = $rates;
            }
        }
        $result = array();
        $feeValues = (is_array($reduced) ? array_values($reduced) : array());
        for ($i = 0; $i < count($feeValues); $i++) {
            $feeValue = $this->safe_dict($feeValues, $i, array());
            $reducedFeeValues = (is_array($feeValue) ? array_values($feeValue) : array());
            $result = array_merge($result, $reducedFeeValues);
        }
        return $result;
    }

    public function safe_ticker(array $ticker, ?array $market = null) {
        $open = $this->omit_zero($this->safe_string($ticker, 'open'));
        $close = $this->omit_zero($this->safe_string_2($ticker, 'close', 'last'));
        $change = $this->safe_string($ticker, 'change'); // change can be a legitimate zero on a flat day, do not omitZero it, see https://github.com/ccxt/ccxt/issues/25971
        $percentage = $this->omit_zero($this->safe_string($ticker, 'percentage'));
        $average = $this->omit_zero($this->safe_string($ticker, 'average'));
        $vwap = $this->safe_string($ticker, 'vwap');
        $baseVolume = $this->safe_string($ticker, 'baseVolume');
        $quoteVolume = $this->safe_string($ticker, 'quoteVolume');
        // Skip decimal division when either volume is missing.
        if (($vwap === null) && ($baseVolume !== null) && ($quoteVolume !== null)) {
            $vwap = Precise::string_div($this->omit_zero($quoteVolume), $baseVolume);
        }
        // calculate open
        if ($change !== null) {
            if ($close === null && $average !== null) {
                $close = Precise::string_add($average, Precise::string_div($change, '2'));
            }
            if ($open === null && $close !== null) {
                $open = Precise::string_sub($close, $change);
            }
        } elseif ($percentage !== null) {
            if ($close === null && $average !== null) {
                $openAddClose = Precise::string_mul($average, '2');
                // openAddClose = open * (1 + (100 + percentage)/100)
                $denominator = Precise::string_add('2', Precise::string_div($percentage, '100'));
                $calcOpen = ($open !== null) ? $open : Precise::string_div($openAddClose, $denominator);
                $close = Precise::string_mul($calcOpen, Precise::string_add('1', Precise::string_div($percentage, '100')));
            }
            if ($open === null && $close !== null) {
                $open = Precise::string_div($close, Precise::string_add('1', Precise::string_div($percentage, '100')));
            }
        }
        // change
        if ($change === null) {
            if ($close !== null && $open !== null) {
                $change = Precise::string_sub($close, $open);
            } elseif ($close !== null && $percentage !== null) {
                $change = Precise::string_mul(Precise::string_div($percentage, '100'), Precise::string_div($close, '100'));
            } elseif ($open !== null && $percentage !== null) {
                $change = Precise::string_mul($open, Precise::string_div($percentage, '100'));
            }
        }
        // calculate things according to "open" (similar can be done with "close")
        if ($open !== null) {
            // percentage (using change)
            if ($percentage === null && $change !== null) {
                $percentage = Precise::string_mul(Precise::string_div($change, $open), '100');
            }
            // close (using change)
            if ($close === null && $change !== null) {
                $close = Precise::string_add($open, $change);
            }
            // close (using average)
            if ($close === null && $average !== null) {
                // average is the midpoint of open and close, so twice it is their sum
                $close = Precise::string_sub(Precise::string_mul($average, '2'), $open);
            }
            // average
            if ($average === null && $close !== null) {
                $precision = 18;
                if ($market !== null && $this->is_tick_precision()) {
                    $marketPrecision = $this->safe_dict($market, 'precision');
                    $precisionPrice = $this->safe_string($marketPrecision, 'price');
                    if ($precisionPrice !== null) {
                        $precision = $this->precision_from_string($precisionPrice);
                    }
                }
                $average = Precise::string_div(Precise::string_add($open, $close), '2', $precision);
            }
        }
        // timestamp and symbol operations don't belong in safeTicker
        // they should be done in the derived classes
        $closeParsed = $this->parse_number($this->omit_zero($close));
        return $this->extend($ticker, array(
            'bid' => $this->parse_number($this->omit_zero($this->safe_string($ticker, 'bid'))),
            'bidVolume' => $this->safe_number($ticker, 'bidVolume'),
            'ask' => $this->parse_number($this->omit_zero($this->safe_string($ticker, 'ask'))),
            'askVolume' => $this->safe_number($ticker, 'askVolume'),
            'high' => $this->parse_number($this->omit_zero($this->safe_string($ticker, 'high'))),
            'low' => $this->parse_number($this->omit_zero($this->safe_string($ticker, 'low'))),
            'open' => $this->parse_number($this->omit_zero($open)),
            'close' => $closeParsed,
            'last' => $closeParsed,
            'change' => $this->parse_number($change),
            'percentage' => $this->parse_number($percentage),
            'average' => $this->parse_number($average),
            'vwap' => $this->parse_number($vwap),
            'baseVolume' => $this->parse_number($baseVolume),
            'quoteVolume' => $this->parse_number($quoteVolume),
            'previousClose' => $this->safe_number($ticker, 'previousClose'),
            'indexPrice' => $this->safe_number($ticker, 'indexPrice'),
            'markPrice' => $this->safe_number($ticker, 'markPrice'),
        ));
    }

    public function fetch_borrow_rate(string $code, float $amount, $params = array()) {
        throw new NotSupported($this->id . ' fetchBorrowRate is deprecated, please use fetchCrossBorrowRate or fetchIsolatedBorrowRate instead');
    }

    public function repay_cross_margin(string $code, float $amount, $params = array()) {
        throw new NotSupported($this->id . ' repayCrossMargin is not support yet');
    }

    public function repay_isolated_margin(string $symbol, string $code, float $amount, $params = array()) {
        throw new NotSupported($this->id . ' repayIsolatedMargin is not support yet');
    }

    public function borrow_cross_margin(string $code, float $amount, $params = array()) {
        throw new NotSupported($this->id . ' borrowCrossMargin is not support yet');
    }

    public function borrow_isolated_margin(string $symbol, string $code, float $amount, $params = array()) {
        throw new NotSupported($this->id . ' borrowIsolatedMargin is not support yet');
    }

    public function borrow_margin(string $code, float $amount, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' borrowMargin is deprecated, please use borrowCrossMargin or borrowIsolatedMargin instead');
    }

    public function repay_margin(string $code, float $amount, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' repayMargin is deprecated, please use repayCrossMargin or repayIsolatedMargin instead');
    }

    public function fetch_ohlcv(string $symbol, string $timeframe = '1m', ?int $since = null, ?int $limit = null, $params = array()) {
        $message = '';
        if ($this->has['fetchTrades'] !== null && $this->has['fetchTrades'] !== false) {
            $message = '. If you want to build OHLCV candles from trade executions data, visit https://github.com/ccxt/ccxt/tree/master/examples/ and see "build-ohlcv-bars" file';
        }
        throw new NotSupported($this->id . ' fetchOHLCV() is not supported yet' . $message);
    }

    public function fetch_spot_ohlcv(string $symbol, string $timeframe = '1m', ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchSpotOHLCV() is not supported yet');
    }

    public function fetch_contract_ohlcv(string $symbol, string $timeframe = '1m', ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchContractOHLCV() is not supported yet');
    }

    public function fetch_ohlcv_ws(string $symbol, string $timeframe = '1m', ?int $since = null, ?int $limit = null, $params = array()) {
        $message = '';
        if ($this->has['fetchTradesWs'] !== null && $this->has['fetchTradesWs'] !== false) {
            $message = '. If you want to build OHLCV candles from trade executions data, visit https://github.com/ccxt/ccxt/tree/master/examples/ and see "build-ohlcv-bars" file';
        }
        throw new NotSupported($this->id . ' fetchOHLCVWs() is not supported yet. Try using fetchOHLCV instead.' . $message);
    }

    public function watch_ohlcv(string $symbol, string $timeframe = '1m', ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchOHLCV() is not supported yet');
    }

    public function convert_trading_view_to_ohlcv(?array $ohlcvs, string $timestamp = 't', string $open = 'o', string $high = 'h', string $low = 'l', string $close = 'c', string $volume = 'v', bool $ms = false) {
        $result = array();
        $timestamps = $this->safe_list($ohlcvs, $timestamp, array());
        $opens = $this->safe_list($ohlcvs, $open, array());
        $highs = $this->safe_list($ohlcvs, $high, array());
        $lows = $this->safe_list($ohlcvs, $low, array());
        $closes = $this->safe_list($ohlcvs, $close, array());
        $volumes = $this->safe_list($ohlcvs, $volume, array());
        for ($i = 0; $i < count($timestamps); $i++) {
            $timestampValue = $ms ? $this->safe_integer($timestamps, $i) : $this->safe_timestamp($timestamps, $i);
            $result[] = array(
                $timestampValue,
                $this->safe_number($opens, $i),
                $this->safe_number($highs, $i),
                $this->safe_number($lows, $i),
                $this->safe_number($closes, $i),
                $this->safe_number($volumes, $i),
            );
        }
        return $result;
    }

    public function convert_ohlcv_to_trading_view(array $ohlcvs, string $timestamp = 't', string $open = 'o', string $high = 'h', string $low = 'l', string $close = 'c', string $volume = 'v', bool $ms = false) {
        $result = array();
        $result[$timestamp] = array();
        $result[$open] = array();
        $result[$high] = array();
        $result[$low] = array();
        $result[$close] = array();
        $result[$volume] = array();
        for ($i = 0; $i < count($ohlcvs); $i++) {
            $ohlcv = $ohlcvs[$i];
            $rawTs = $this->safe_integer($ohlcv, 0);
            $ts = $rawTs;
            if (!$ms && ($rawTs !== null)) {
                $ts = $this->parse_to_int($rawTs / 1000);
            }
            $resultTimestamp = $result[$timestamp];
            $resultTimestamp[] = $ts;
            $resultOpen = $result[$open];
            $resultOpen[] = $ohlcv[1];
            $resultHigh = $result[$high];
            $resultHigh[] = $ohlcv[2];
            $resultLow = $result[$low];
            $resultLow[] = $ohlcv[3];
            $resultClose = $result[$close];
            $resultClose[] = $ohlcv[4];
            $resultVolume = $result[$volume];
            $resultVolume[] = $ohlcv[5];
        }
        return $result;
    }

    public function fetch_web_endpoint(string $method, string $endpointMethod, bool $returnAsJson, ?string $startRegex = null, ?string $endRegex = null) {
        $options = $this->safe_dict($this->options, $method, array());
        $muteOnFailure = $this->safe_bool($options, 'webApiMuteFailure', true);
        try {
            // if it was not explicitly disabled, then don't fetch
            if (!$this->safe_bool($options, 'webApiEnable', true)) {
                return null;
            }
            $maxRetries = $this->safe_integer($options, 'webApiRetries', 10);
            $response = null;
            $shouldBreak = false;
            for ($retry = 0; $retry < $maxRetries; $retry++) {
                try {
                    $response = $this->$endpointMethod(array());
                    $shouldBreak = true;
                    break;
                } catch (Exception $e) {
                    if ($retry + 1 >= $maxRetries) {
                        throw $e;
                    }
                }
                if ($shouldBreak) {
                    break; // this is needed because of GO
                }
            }
            if ($response === null) {
                throw new NullResponse($this->id . ' fetchWebEndpoint() returned empty content');
            }
            if (!is_string($response)) {
                if (($startRegex !== null) || ($endRegex !== null)) {
                    throw new BadResponse($this->id . ' fetchWebEndpoint() returned non-string content');
                }
                return $response;
            }
            $content = $response;
            if ($startRegex !== null) {
                $splitted_by_start = explode($startRegex, $content);
                $startLen = count($splitted_by_start);
                if ($startLen < 2) {
                    throw new NullResponse($this->id . ' fetchWebEndpoint() returned empty content');
                }
                $content = $splitted_by_start[1]; // we need second part after start
            }
            if ($endRegex !== null) {
                $splitted_by_end = explode($endRegex, $content);
                $endLen = count($splitted_by_end);
                if ($endLen < 1) {
                    throw new NullResponse($this->id . ' fetchWebEndpoint() returned empty content');
                }
                $content = $splitted_by_end[0]; // we need first part after start
            }
            if ($returnAsJson === true) {
                $jsoned = $this->parse_json(trim($content)); // content should be trimmed before json parsing
                if (($jsoned !== null) && ($jsoned !== null)) {
                    return $jsoned; // if parsing was not successfull, exception should be thrown
                } else {
                    throw new BadResponse('could not parse the response into json');
                }
            } else {
                return $content;
            }
        } catch (Exception $e) {
            if (!$muteOnFailure) {
                throw new BadResponse($this->id . ' ' . $method . '() failed to fetch correct data from website. Probably webpage markup has been changed, breaking the page custom parser.');
            }
        }
        return null;
    }

    public function market_ids(?array $symbols = null) {
        /**
         * @param {string[]|undefined} symbols list of unified symbols
         * @returns {string[]|undefined} list of exchange-specific market ids
         * Overloads: non-null `string[]` input yields `string[]`; optional input yields `Strings`.
         */
        if ($symbols === null) {
            return $symbols;
        }
        $result = array();
        for ($i = 0; $i < count($symbols); $i++) {
            $id = $this->market_id($symbols[$i]);
            if ($id !== null) {
                $result[] = $id;
            }
        }
        return $result;
    }

    public function currency_ids(?array $codes = null) {
        if ($codes === null) {
            return $codes;
        }
        $result = array();
        for ($i = 0; $i < count($codes); $i++) {
            $id = $this->currency_id($codes[$i]);
            if ($id !== null) {
                $result[] = $id;
            }
        }
        return $result;
    }

    public function markets_for_symbols(?array $symbols = null) {
        if ($symbols === null) {
            return null;
        }
        $result = array();
        for ($i = 0; $i < count($symbols); $i++) {
            $result[] = $this->market($symbols[$i]);
        }
        return $result;
    }

    public function market_symbols(?array $symbols = null, ?string $type = null, bool $allowEmpty = true, bool $sameTypeOnly = false, bool $sameSubTypeOnly = false) {
        /**
         * @param {string[]|undefined} symbols list of unified symbols
         * @param {string|undefined} type filter by market type
         * @param {boolean} allowEmpty whether empty/undefined symbols is allowed
         * @param {boolean} sameTypeOnly require all markets to share type
         * @param {boolean} sameSubTypeOnly require all markets to share linear/inverse subType
         * @returns {string[]|undefined} validated unified symbols
         * Overloads: `allowEmpty: false` or non-null `string[]` input yields `string[]`; permissive form yields `Strings`.
         */
        if ($symbols === null) {
            if (!$allowEmpty) {
                throw new ArgumentsRequired($this->id . ' empty list of symbols is not supported');
            }
            return null;
        }
        $symbolsLength = count($symbols);
        if (($symbolsLength === 0) && !$allowEmpty) {
            throw new ArgumentsRequired($this->id . ' empty list of symbols is not supported');
        }
        $result = array();
        $marketType = null;
        $isLinearSubType = null;
        for ($i = 0; $i < count($symbols); $i++) {
            $market = $this->market($symbols[$i]);
            if ($sameTypeOnly && ($marketType !== null)) {
                if ($market['type'] !== $marketType) {
                    throw new BadRequest($this->id . ' symbols must be of the same type, either ' . $marketType . ' or ' . $market['type'] . '.');
                }
            }
            if ($sameSubTypeOnly && ($isLinearSubType !== null)) {
                if ($market['linear'] !== $isLinearSubType) {
                    throw new BadRequest($this->id . ' symbols must be of the same subType, either linear or inverse.');
                }
            }
            if ($type !== null && $market['type'] !== $type) {
                throw new BadRequest($this->id . ' symbols must be of the same type ' . $type . '. If the type is incorrect you can change it in options or the params of the request');
            }
            $marketType = $market['type'];
            if (!$market['spot']) {
                $isLinearSubType = $market['linear'];
            }
            $symbol = $this->safe_string($market, 'symbol', $symbols[$i]);
            $result[] = $symbol;
        }
        return $result;
    }

    public function market_codes(?array $codes = null) {
        if ($codes === null) {
            return $codes;
        }
        $result = array();
        for ($i = 0; $i < count($codes); $i++) {
            $result[] = $this->common_currency_code($codes[$i]);
        }
        return $result;
    }

    public function parse_order_book_bids_asks(mixed $bidasks, int|string $priceKey = 0, int|string $amountKey = 1, int|string $countOrIdKey = 2) {
        $bidasksValue = $this->to_array($bidasks);
        $result = array();
        for ($i = 0; $i < count($bidasksValue); $i++) {
            $result[] = $this->parse_order_book_bid_ask($bidasksValue[$i], $priceKey, $amountKey, $countOrIdKey);
        }
        return $result;
    }

    public function parse_order_book_bids_asks_l3(?array $bidasks, int|string $priceKey = 0, int|string $amountKey = 1, int|string $countOrIdKey = 2) {
        $bidasksValue = $this->to_array($bidasks);
        $result = array();
        for ($i = 0; $i < count($bidasksValue); $i++) {
            $result[] = $this->parse_order_book_bid_ask_l3($bidasksValue[$i], $priceKey, $amountKey, $countOrIdKey);
        }
        return $result;
    }

    public function filter_by_key(array $objects, int|string $key, ?string $value = null) {
        $result = array();
        for ($i = 0; $i < count($objects); $i++) {
            $objectValue = $this->safe_string($objects[$i], $key);
            if (($value === null) || ($objectValue === $value)) {
                $result[] = $objects[$i];
            }
        }
        return $result;
    }

    public function filter_by_symbol(array $objects, ?string $symbol = null) {
        return $this->filter_by_key($objects, 'symbol', $symbol);
    }

    public function parse_ohlcv(mixed $ohlcv, ?array $market = null) {
        if (gettype($ohlcv) === 'array' && array_is_list($ohlcv)) {
            return array(
                $this->safe_integer($ohlcv, 0),
                $this->safe_number($ohlcv, 1),
                $this->safe_number($ohlcv, 2),
                $this->safe_number($ohlcv, 3),
                $this->safe_number($ohlcv, 4),
                $this->safe_number($ohlcv, 5),
            );
        }
        return array(
            $this->safe_integer($ohlcv, 'timestamp'),
            $this->safe_number($ohlcv, 'open'),
            $this->safe_number($ohlcv, 'high'),
            $this->safe_number($ohlcv, 'low'),
            $this->safe_number($ohlcv, 'close'),
            $this->safe_number($ohlcv, 'volume'),
        );
    }

    public function safe_network(array $network) {
        $withdrawEnabled = $this->safe_bool($network, 'withdraw');
        $depositEnabled = $this->safe_bool($network, 'deposit');
        $limits = $this->safe_dict($network, 'limits');
        $withdraw = $this->safe_dict($limits, 'withdraw');
        $deposit = $this->safe_dict($limits, 'deposit');
        $isEnabled = $withdrawEnabled;
        if ($withdrawEnabled === true) {
            $isEnabled = $depositEnabled;
        }
        return array(
            'info' => $network['info'],
            'id' => $this->safe_string($network, 'id'),
            'name' => $this->safe_string($network, 'name'),
            'network' => $this->safe_string($network, 'network'),
            'active' => $this->safe_bool($network, 'active', $isEnabled),
            'deposit' => $depositEnabled,
            'withdraw' => $withdrawEnabled,
            'fee' => $this->safe_number($network, 'fee'),
            'precision' => $this->safe_number($network, 'precision'),
            'limits' => array(
                'withdraw' => array(
                    'min' => $this->safe_number($withdraw, 'min'),
                    'max' => $this->safe_number($withdraw, 'max'),
                ),
                'deposit' => array(
                    'min' => $this->safe_number($deposit, 'min'),
                    'max' => $this->safe_number($deposit, 'max'),
                ),
            ),
        );
    }

    public function network_code_to_id(?string $networkCode, ?string $currencyCode = null) {
        /**
         * @ignore
         * @method
         * @name exchange#networkCodeToId
         * @description tries to convert the provided networkCode (a unified network code or one of its aliases) to a network id. In order to achieve this, derived class needs to have 'options->networks' defined.
         * @param {string} networkCode unified network code
         * @param {string} currencyCode unified currency code, but this argument is not required by default, unless there is an exchange (like huobi) that needs an override of the method to be able to pass currencyCode argument additionally
         * @returns {string|undefined} exchange-specific network id
         */
        if ($networkCode === null) {
            return null;
        }
        $unifiedCode = $this->safe_string($this->networkAliases, $networkCode, $networkCode);
        $networkIdsByCodes = $this->safe_dict($this->options, 'networks', array());
        $networkId = $this->safe_string($networkIdsByCodes, $unifiedCode);
        if ($networkId !== null) {
            return $networkId;
        }
        // options.networks may still be keyed by an alias of the unified code
        $aliases = $this->networkAliases;
        $aliasKeys = (is_array($aliases) ? array_keys($aliases) : array());
        for ($i = 0; $i < count($aliasKeys); $i++) {
            $alias = $aliasKeys[$i];
            if (($this->safe_string($aliases, $alias) === $unifiedCode) && (is_array($networkIdsByCodes) && array_key_exists($alias ?? '', $networkIdsByCodes))) {
                return $this->safe_string($networkIdsByCodes, $alias);
            }
        }
        // fall back to scanning loaded currencies
        if ($currencyCode !== null) {
            $currencies = array($this->safe_dict($this->currencies, $currencyCode));
            $networks = $this->safe_dict($currencies[0], 'networks', array());
            if (is_array($networks) && array_key_exists($unifiedCode ?? '', $networks)) {
                return $this->safe_string($networks[$unifiedCode], 'id');
            }
        }
        return $networkCode;
    }

    public function network_id_to_code(?string $networkId = null, ?string $currencyCode = null) {
        /**
         * @ignore
         * @method
         * @name exchange#networkIdToCode
         * @description tries to convert the provided exchange-specific networkId to an unified network Code. In order to achieve this, derived class needs to have "options['networksById']" defined.
         * @param {string} networkId exchange specific network id/title, like: TRON, Trc-20, usdt-erc20, etc
         * @param {string|undefined} currencyCode unified currency code, but this argument is not required by default, unless there is an exchange (like huobi) that needs an override of the method to be able to pass currencyCode argument additionally
         * @returns {string|undefined} unified network code
         */
        if ($networkId === null) {
            return null;
        }
        $networkCodesByIds = $this->safe_dict($this->options, 'networksById', array());
        $mappedCode = $this->safe_string($networkCodesByIds, $networkId);
        $networkCode = ($mappedCode === null) ? $networkId : $mappedCode;
        return $this->safe_string($this->networkAliases, $networkCode, $networkCode);
    }

    public function handle_network_code_and_params(array $params) {
        $networkCodeInParams = $this->safe_string_2($params, 'networkCode', 'network');
        $paramsOmitted = ($networkCodeInParams !== null) ? $this->omit($params, array('networkCode', 'network')) : $params;
        // if it was not defined by user, we should not set it from 'defaultNetworks', because handleNetworkCodeAndParams is for only request-side and thus we do not fill it with anything. We can only use 'defaultNetworks' after parsing response-side
        return array($networkCodeInParams, $paramsOmitted);
    }

    public function select_network_key_from_networks(string $currencyCode, ?string $networkCode, array $indexedNetworkEntries, bool $isIndexedByUnifiedNetworkCode = false) {
        // this method is used against raw & unparse network entries, which are just indexed by network id
        $chosenNetworkId = null;
        $availableNetworkIds = (is_array($indexedNetworkEntries) ? array_keys($indexedNetworkEntries) : array());
        $responseNetworksLength = count($availableNetworkIds);
        if ($networkCode !== null) {
            if ($responseNetworksLength === 0) {
                throw new NotSupported($this->id . ' - ' . $networkCode . ' network did not return any result for ' . $currencyCode);
            } else {
                // if networkCode was provided by user, we should check it after response, as the referenced exchange doesn't support network-code during request
                $networkIdOrCode = $isIndexedByUnifiedNetworkCode ? $networkCode : $this->network_code_to_id($networkCode, $currencyCode);
                if ($networkIdOrCode === null) {
                    throw new NotSupported($this->id . ' - ' . $networkCode . ' network was not found for ' . $currencyCode);
                }
                if (is_array($indexedNetworkEntries) && array_key_exists($networkIdOrCode ?? '', $indexedNetworkEntries)) {
                    $chosenNetworkId = $networkIdOrCode;
                } else {
                    throw new NotSupported($this->id . ' - ' . $networkIdOrCode . ' network was not found for ' . $currencyCode . ', use one of ' . implode(', ', $availableNetworkIds));
                }
            }
        } elseif ($responseNetworksLength === 0) {
            throw new NotSupported($this->id . ' - no networks were returned for ' . $currencyCode);
        } else {
            // if networkCode was not provided by user, then we try to use the default network (if it was defined in "defaultNetworks"), otherwise, we just return the first network entry
            $defaultNetworkCode = $this->safe_string($this->safe_dict($this->options, 'defaultNetworks', array()), $currencyCode, $this->safe_string($this->options, 'defaultNetwork'));
            $defaultNetworkId = $isIndexedByUnifiedNetworkCode ? $defaultNetworkCode : $this->network_code_to_id($defaultNetworkCode, $currencyCode);
            if ($defaultNetworkId === null) {
                throw new ExchangeError($this->id . ' selectNetworkKeyFromNetworks() missing defaultNetworkId');
            }
            if (is_array($indexedNetworkEntries) && array_key_exists($defaultNetworkId ?? '', $indexedNetworkEntries)) {
                return $defaultNetworkId;
            }
            throw new NotSupported($this->id . ' - can not determine the default network, please pass param["network"] one from : ' . implode(', ', $availableNetworkIds));
        }
        return $chosenNetworkId;
    }

    public function safe_number_2(?array $dictionary, int|string|null $key1, int|string|null $key2, ?float $d = null) {
        $value = $this->safe_string_2($dictionary, $key1, $key2);
        return $this->parse_number($value, $d);
    }

    public function parse_order_book(?array $orderbook, ?string $symbol, ?int $timestamp = null, string $bidsKey = 'bids', string $asksKey = 'asks', int|string $priceKey = 0, int|string $amountKey = 1, int|string $countOrIdKey = 2) {
        $bids = $this->parse_order_book_bids_asks($this->safe_list($orderbook, $bidsKey, array()), $priceKey, $amountKey, $countOrIdKey);
        $asks = $this->parse_order_book_bids_asks($this->safe_list($orderbook, $asksKey, array()), $priceKey, $amountKey, $countOrIdKey);
        return array(
            'symbol' => $symbol,
            'bids' => $this->sort_by($bids, 0, true),
            'asks' => $this->sort_by($asks, 0),
            'timestamp' => $timestamp,
            'datetime' => $this->iso8601($timestamp),
            'nonce' => null,
        );
    }

    public function parse_order_book_l3(?array $orderbook, ?string $symbol, ?int $timestamp = null, string $bidsKey = 'bids', string $asksKey = 'asks', int|string $priceKey = 0, int|string $amountKey = 1, int|string $countOrIdKey = 2) {
        $bids = $this->parse_order_book_bids_asks_l3($this->safe_list($orderbook, $bidsKey, array()), $priceKey, $amountKey, $countOrIdKey);
        $asks = $this->parse_order_book_bids_asks_l3($this->safe_list($orderbook, $asksKey, array()), $priceKey, $amountKey, $countOrIdKey);
        return array(
            'symbol' => $symbol,
            'bids' => $this->sort_by($bids, 0, true),
            'asks' => $this->sort_by($asks, 0),
            'timestamp' => $timestamp,
            'datetime' => $this->iso8601($timestamp),
            'nonce' => null,
        );
    }

    public function parse_ohlcvs(?array $ohlcvs, ?array $market = null, string $timeframe = '1m', ?int $since = null, ?int $limit = null, ?bool $tail = false) {
        if ($ohlcvs === null) {
            return array();
        }
        $results = array();
        for ($i = 0; $i < count($ohlcvs); $i++) {
            $results[] = $this->parse_ohlcv($ohlcvs[$i], $market);
        }
        $sorted = $this->sort_by($results, 0);
        return $this->filter_by_since_limit($sorted, $since, $limit, 0, $tail);
    }

    public function parse_leverage_tiers(mixed $response, ?array $symbols = null, ?string $marketIdKey = null) {
        // marketIdKey should only be undefined when response is a dictionary.
        $symbolsNormalized = $this->market_symbols($symbols);
        $tiers = array();
        $symbolsLength = 0;
        if ($symbolsNormalized !== null) {
            $symbolsLength = count($symbolsNormalized);
        }
        $noSymbols = ($symbolsNormalized === null) || ($symbolsLength === 0);
        if (gettype($response) === 'array' && array_is_list($response)) {
            $tierRows = $response;
            for ($i = 0; $i < count($tierRows); $i++) {
                $item = $tierRows[$i];
                $id = ($marketIdKey === null) ? null : $this->safe_string($item, $marketIdKey);
                $market = $this->safe_market($id, null, null, 'swap');
                $symbol = $this->safe_string($market, 'symbol', '');
                $contract = $market['contract'];
                if (($contract) && ($noSymbols || (($symbolsNormalized !== null) && in_array($symbol, $symbolsNormalized, true)))) {
                    $tiers[$symbol] = $this->parse_market_leverage_tiers($item, $market);
                }
            }
        } else {
            $tiersById = $this->extend(array(), $response);
            $keys = (is_array($tiersById) ? array_keys($tiersById) : array());
            for ($i = 0; $i < count($keys); $i++) {
                $marketId = $keys[$i];
                $item = $tiersById[$marketId];
                $market = $this->safe_market($marketId, null, null, 'swap');
                $symbol = $this->safe_string($market, 'symbol', '');
                $contract = $market['contract'];
                if (($contract) && ($noSymbols || (($symbolsNormalized !== null) && in_array($symbol, $symbolsNormalized, true)))) {
                    $tiers[$symbol] = $this->parse_market_leverage_tiers($item, $market);
                }
            }
        }
        return $tiers;
    }

    public function load_trading_limits(?array $symbols = null, bool $reload = false, $params = array()) {
        if ($this->has['fetchTradingLimits'] !== null && $this->has['fetchTradingLimits'] !== false) {
            if ($reload || !(is_array($this->options) && array_key_exists('limitsLoaded', $this->options))) {
                $response = $this->fetch_trading_limits($symbols);
                if ($symbols === null) {
                    throw new ArgumentsRequired($this->id . ' loadTradingLimits() requires a symbols argument');
                }
                $markets = $this->markets;
                if ($markets === null) {
                    throw new ExchangeError($this->id . ' markets not loaded');
                }
                for ($i = 0; $i < count($symbols); $i++) {
                    $symbol = $symbols[$i];
                    $markets[$symbol] = $this->deep_extend($markets[$symbol], $response[$symbol], array());
                }
                $this->options['limitsLoaded'] = $this->milliseconds();
            }
        }
        return $this->markets;
    }

    public function safe_position(array $position) {
        // simplified version of: /pull/12765/
        // if contractSize is undefined get from market
        $contractSize = $this->safe_number($position, 'contractSize');
        $symbol = $this->safe_string($position, 'symbol');
        $market = ($symbol === null) ? null : $this->safe_dict($this->markets, $symbol);
        if ($contractSize === null && $market !== null) {
            $contractSize = $this->safe_number($market, 'contractSize');
            $position['contractSize'] = $contractSize;
        }
        $isInverse = ($market !== null) && $this->safe_bool($market, 'inverse', false);
        $side = $this->safe_string($position, 'side');
        $marginMode = $this->safe_string($position, 'marginMode');
        $unrealizedPnlString = $this->safe_string($position, 'unrealizedPnl');
        $initialMarginString = $this->safe_string($position, 'initialMargin');
        $maintenanceMarginString = $this->safe_string($position, 'maintenanceMargin');
        $collateralString = $this->safe_string($position, 'collateral');
        $entryPriceString = $this->safe_string($position, 'entryPrice');
        $liquidationPriceString = $this->safe_string($position, 'liquidationPrice');
        $contractsString = $this->safe_string($position, 'contracts');
        $contractSizeString = $this->safe_string($position, 'contractSize');
        // margin is the amount held in the position (excludes unrealized pnl), collateral = margin + unrealizedPnl
        $marginString = $this->safe_string($position, 'positionMargin');
        if (($marginString === null) && ($marginMode === 'isolated') && ($collateralString !== null)) {
            $derivedMargin = $collateralString;
            if (($unrealizedPnlString !== null) && !Precise::string_eq($collateralString, $initialMarginString)) {
                $derivedMargin = Precise::string_sub($collateralString, $unrealizedPnlString);
            }
            if (Precise::string_gt($derivedMargin, '0')) {
                $marginString = $derivedMargin;
                $position['positionMargin'] = $this->parse_number($derivedMargin);
            }
        }
        if ($marginString === null) {
            $position['positionMargin'] = null; // keep the unified key present across all exchanges
        }
        if (($collateralString === null) && ($marginString !== null) && ($unrealizedPnlString !== null)) {
            $collateralString = Precise::string_add($marginString, $unrealizedPnlString);
            $position['collateral'] = $this->parse_number($collateralString);
        }
        if ($marginMode === 'isolated') {
            $entryMarginString = $marginString;
            if (($entryMarginString === null) && ($collateralString === null)) {
                $entryMarginString = $initialMarginString;
            }
            $hasEntryMargin = ($entryMarginString !== null) && Precise::string_gt($entryMarginString, '0');
            $hasEntryPrice = ($entryPriceString !== null) && Precise::string_gt($entryPriceString, '0');
            $hasLiqPrice = ($liquidationPriceString !== null) && Precise::string_gt($liquidationPriceString, '0');
            $hasContracts = ($contractsString !== null) && Precise::string_gt($contractsString, '0');
            $hasContractSize = ($contractSizeString !== null) && Precise::string_gt($contractSizeString, '0');
            $hasMm = ($maintenanceMarginString !== null) && Precise::string_gt($maintenanceMarginString, '0');
            $priceDiff = null;
            if ($hasEntryPrice && $hasLiqPrice) {
                if ($isInverse) {
                    $invEntry = Precise::string_div('1', $entryPriceString);
                    $invLiq = Precise::string_div('1', $liquidationPriceString);
                    if ($side === 'long') {
                        $priceDiff = Precise::string_sub($invLiq, $invEntry);
                    } elseif ($side === 'short') {
                        $priceDiff = Precise::string_sub($invEntry, $invLiq);
                    } else {
                        $priceDiff = Precise::string_abs(Precise::string_sub($invEntry, $invLiq));
                    }
                } elseif ($side === 'long') {
                    $priceDiff = Precise::string_sub($entryPriceString, $liquidationPriceString);
                } elseif ($side === 'short') {
                    $priceDiff = Precise::string_sub($liquidationPriceString, $entryPriceString);
                } else {
                    $priceDiff = Precise::string_abs(Precise::string_sub($entryPriceString, $liquidationPriceString));
                }
            }
            $hasPriceDiff = ($priceDiff !== null) && Precise::string_gt($priceDiff, '0');
            if (($maintenanceMarginString === null) && $hasEntryMargin && $hasPriceDiff && $hasContracts && $hasContractSize) {
                $lossFromEntry = Precise::string_mul($priceDiff, Precise::string_mul($contractsString, $contractSizeString));
                $derivedMm = Precise::string_sub($entryMarginString, $lossFromEntry);
                if (Precise::string_gt($derivedMm, '0')) {
                    $maintenanceMarginString = $derivedMm;
                    $position['maintenanceMargin'] = $this->parse_number($derivedMm);
                }
            } elseif (($collateralString === null) && ($initialMarginString === null) && $hasMm && $hasPriceDiff && $hasContracts && $hasContractSize) {
                $lossFromEntry = Precise::string_mul($priceDiff, Precise::string_mul($contractsString, $contractSizeString));
                $derivedEntryMargin = Precise::string_add($maintenanceMarginString, $lossFromEntry);
                if (Precise::string_gt($derivedEntryMargin, '0')) {
                    $initialMarginString = $derivedEntryMargin;
                    $position['initialMargin'] = $this->parse_number($derivedEntryMargin);
                    $marginString = $derivedEntryMargin;
                    $position['positionMargin'] = $this->parse_number($derivedEntryMargin);
                    $derivedCollateral = $derivedEntryMargin;
                    if ($unrealizedPnlString !== null) {
                        $derivedCollateral = Precise::string_add($derivedEntryMargin, $unrealizedPnlString);
                    }
                    if (Precise::string_gt($derivedCollateral, '0')) {
                        $collateralString = $derivedCollateral;
                        $position['collateral'] = $this->parse_number($derivedCollateral);
                    }
                }
            } elseif (($liquidationPriceString === null) && $hasEntryMargin && $hasMm && $hasEntryPrice && $hasContracts && $hasContractSize && (($side === 'long') || ($side === 'short'))) {
                $marginBuffer = Precise::string_sub($entryMarginString, $maintenanceMarginString);
                $totalSize = Precise::string_mul($contractsString, $contractSizeString);
                if (Precise::string_gt($marginBuffer, '0') && Precise::string_gt($totalSize, '0')) {
                    $bufferPerUnit = Precise::string_div($marginBuffer, $totalSize);
                    $derivedLp = Precise::string_add($entryPriceString, $bufferPerUnit);
                    if ($side === 'long') {
                        $derivedLp = Precise::string_sub($entryPriceString, $bufferPerUnit);
                    }
                    if ($isInverse) {
                        $invEntry = Precise::string_div('1', $entryPriceString);
                        $invDerivedLp = Precise::string_sub($invEntry, $bufferPerUnit);
                        if ($side === 'long') {
                            $invDerivedLp = Precise::string_add($invEntry, $bufferPerUnit);
                        }
                        // 1 / invDerivedLp keeps its sign (undefined at 0), so the > 0 guard below
                        // rejects exactly the values a separate invDerivedLp > 0 check would
                        $derivedLp = Precise::string_div('1', $invDerivedLp);
                    }
                    if (($derivedLp !== null) && Precise::string_gt($derivedLp, '0')) {
                        $liquidationPriceString = $derivedLp;
                        $position['liquidationPrice'] = $this->parse_number($derivedLp);
                    }
                }
            } elseif (($entryPriceString === null) && $hasEntryMargin && $hasMm && $hasLiqPrice && $hasContracts && $hasContractSize && (($side === 'long') || ($side === 'short'))) {
                $marginBuffer = Precise::string_sub($entryMarginString, $maintenanceMarginString);
                $totalSize = Precise::string_mul($contractsString, $contractSizeString);
                if (Precise::string_gt($marginBuffer, '0') && Precise::string_gt($totalSize, '0')) {
                    $bufferPerUnit = Precise::string_div($marginBuffer, $totalSize);
                    $derivedEp = Precise::string_sub($liquidationPriceString, $bufferPerUnit);
                    if ($side === 'long') {
                        $derivedEp = Precise::string_add($liquidationPriceString, $bufferPerUnit);
                    }
                    if ($isInverse) {
                        $invLp = Precise::string_div('1', $liquidationPriceString);
                        $invEp = Precise::string_add($invLp, $bufferPerUnit);
                        if ($side === 'long') {
                            $invEp = Precise::string_sub($invLp, $bufferPerUnit);
                        }
                        // 1 / invEp keeps its sign (undefined at 0), so the > 0 guard below
                        // rejects exactly the values a separate invEp > 0 check would
                        $derivedEp = Precise::string_div('1', $invEp);
                    }
                    if (($derivedEp !== null) && Precise::string_gt($derivedEp, '0')) {
                        $entryPriceString = $derivedEp;
                        $position['entryPrice'] = $this->parse_number($derivedEp);
                    }
                }
            } elseif (($contractsString === null) && $hasEntryMargin && $hasMm && $hasPriceDiff && $hasContractSize) {
                $marginBuffer = Precise::string_sub($entryMarginString, $maintenanceMarginString);
                $denom = Precise::string_mul($priceDiff, $contractSizeString);
                if (Precise::string_gt($marginBuffer, '0') && Precise::string_gt($denom, '0')) {
                    $derivedContracts = Precise::string_div($marginBuffer, $denom);
                    if (Precise::string_gt($derivedContracts, '0')) {
                        $contractsString = $derivedContracts;
                        $position['contracts'] = $this->parse_number($derivedContracts);
                    }
                }
            } elseif (($contractSizeString === null) && $hasEntryMargin && $hasMm && $hasPriceDiff && $hasContracts) {
                $marginBuffer = Precise::string_sub($entryMarginString, $maintenanceMarginString);
                $denom = Precise::string_mul($priceDiff, $contractsString);
                if (Precise::string_gt($marginBuffer, '0') && Precise::string_gt($denom, '0')) {
                    $derivedContractSize = Precise::string_div($marginBuffer, $denom);
                    if (Precise::string_gt($derivedContractSize, '0')) {
                        $contractSizeString = $derivedContractSize;
                        $position['contractSize'] = $this->parse_number($derivedContractSize);
                    }
                }
            }
        }
        //
        // POSITION-LOCAL DERIVATIONS (CROSS & ISOLATED)
        //
        $isZeroPosition = ($contractsString !== null) && Precise::string_eq($contractsString, '0');
        if (!$isZeroPosition) {
            $notionalString = $this->safe_string($position, 'notional');
            $markPriceString = $this->safe_string($position, 'markPrice');
            $lastPriceString = $this->safe_string($position, 'lastPrice');
            $hasContracts = ($contractsString !== null) && Precise::string_gt($contractsString, '0');
            $hasContractSize = ($contractSizeString !== null) && Precise::string_gt($contractSizeString, '0');
            $hasMarkPrice = ($markPriceString !== null) && Precise::string_gt($markPriceString, '0');
            $hasNotional = ($notionalString !== null) && Precise::string_gt($notionalString, '0');
            // 1. notional <-> markPrice / contracts / contractSize
            if (($notionalString === null) && $hasMarkPrice && $hasContracts && $hasContractSize) {
                $totalSize = Precise::string_mul($contractsString, $contractSizeString);
                $derivedNotional = Precise::string_mul($totalSize, $markPriceString);
                if ($isInverse) {
                    $derivedNotional = Precise::string_div($totalSize, $markPriceString);
                }
                if (Precise::string_gt($derivedNotional, '0')) {
                    $notionalString = $derivedNotional;
                    $position['notional'] = $this->parse_number($derivedNotional);
                }
            } elseif (($markPriceString === null) && ($entryPriceString === null) && ($lastPriceString === null) && $hasNotional && $hasContracts && $hasContractSize) {
                $totalSize = Precise::string_mul($contractsString, $contractSizeString);
                $derivedMark = Precise::string_div($notionalString, $totalSize);
                if ($isInverse) {
                    $derivedMark = Precise::string_div($totalSize, $notionalString);
                }
                if (Precise::string_gt($derivedMark, '0')) {
                    $markPriceString = $derivedMark;
                    $position['markPrice'] = $this->parse_number($derivedMark);
                }
            } elseif (($contractsString === null) && $hasNotional && $hasMarkPrice && $hasContractSize) {
                $notionalContracts = Precise::string_div($notionalString, Precise::string_mul($markPriceString, $contractSizeString));
                if ($isInverse) {
                    $notionalContracts = Precise::string_div(Precise::string_mul($notionalString, $markPriceString), $contractSizeString);
                }
                if (Precise::string_gt($notionalContracts, '0')) {
                    $contractsString = $notionalContracts;
                    $position['contracts'] = $this->parse_number($notionalContracts);
                }
            } elseif (($contractSizeString === null) && $hasNotional && $hasMarkPrice && $hasContracts) {
                $notionalContractSize = Precise::string_div($notionalString, Precise::string_mul($markPriceString, $contractsString));
                if ($isInverse) {
                    $notionalContractSize = Precise::string_div(Precise::string_mul($notionalString, $markPriceString), $contractsString);
                }
                if (Precise::string_gt($notionalContractSize, '0')) {
                    $contractSizeString = $notionalContractSize;
                    $position['contractSize'] = $this->parse_number($notionalContractSize);
                }
            }
            // 2. unrealizedPnl from entryPrice, markPrice, contracts, contractSize, side
            if (($unrealizedPnlString === null) && ($entryPriceString !== null) && ($markPriceString !== null) && ($contractsString !== null) && ($contractSizeString !== null)) {
                if (Precise::string_gt($entryPriceString, '0') && Precise::string_gt($markPriceString, '0') && Precise::string_gt($contractsString, '0') && Precise::string_gt($contractSizeString, '0')) {
                    $totalSize = Precise::string_mul($contractsString, $contractSizeString);
                    $pnlDiff = null;
                    if ($isInverse) {
                        $invEntry = Precise::string_div('1', $entryPriceString);
                        $invMark = Precise::string_div('1', $markPriceString);
                        if ($side === 'long') {
                            $pnlDiff = Precise::string_sub($invEntry, $invMark);
                        } elseif ($side === 'short') {
                            $pnlDiff = Precise::string_sub($invMark, $invEntry);
                        }
                    } elseif ($side === 'long') {
                        $pnlDiff = Precise::string_sub($markPriceString, $entryPriceString);
                    } elseif ($side === 'short') {
                        $pnlDiff = Precise::string_sub($entryPriceString, $markPriceString);
                    }
                    if ($pnlDiff !== null) {
                        $candidateUpnl = Precise::string_mul($pnlDiff, $totalSize);
                        if (Precise::string_eq($candidateUpnl, '0') || Precise::string_ge(Precise::string_abs($candidateUpnl), '0.000001')) {
                            $unrealizedPnlString = $candidateUpnl;
                            $position['unrealizedPnl'] = $this->parse_number($unrealizedPnlString);
                        }
                    }
                }
            }
            // 3. initialMargin <-> initialMarginPercentage <-> leverage / notional
            $hasValidNotional = ($notionalString !== null) && Precise::string_gt($notionalString, '0');
            $hasNegativeCollateral = ($collateralString !== null) && Precise::string_lt($collateralString, '0');
            $initialMarginPercentageString = $this->safe_string($position, 'initialMarginPercentage');
            $leverageString = $this->safe_string($position, 'leverage');
            $hasLeverage = ($leverageString !== null) && Precise::string_gt($leverageString, '0');
            $hasInitialMargin = ($initialMarginString !== null) && Precise::string_gt($initialMarginString, '0');
            $hadInitialMargin = ($initialMarginString !== null);
            if (($initialMarginPercentageString === null) && !$hasNegativeCollateral && ($hasInitialMargin || !$hadInitialMargin)) {
                if ($hasInitialMargin && $hasValidNotional) {
                    $initialMarginPercentageString = Precise::string_div($initialMarginString, $notionalString);
                } elseif ($hasLeverage) {
                    $initialMarginPercentageString = Precise::string_div('1', $leverageString);
                }
                if (($initialMarginPercentageString !== null) && Precise::string_gt($initialMarginPercentageString, '0')) {
                    $position['initialMarginPercentage'] = $this->parse_number($initialMarginPercentageString);
                }
            }
            $hasImp = ($initialMarginPercentageString !== null) && Precise::string_gt($initialMarginPercentageString, '0');
            if (($initialMarginString === null) && !$hasNegativeCollateral && $hasValidNotional) {
                if ($hasLeverage) {
                    $initialMarginString = Precise::string_div($notionalString, $leverageString);
                } elseif ($hasImp) {
                    $initialMarginString = Precise::string_mul($notionalString, $initialMarginPercentageString);
                }
                if (($initialMarginString !== null) && Precise::string_gt($initialMarginString, '0')) {
                    $position['initialMargin'] = $this->parse_number($initialMarginString);
                }
            }
            if (($leverageString === null) && !$hadInitialMargin && $hasImp) {
                $derivedLeverage = Precise::string_div('1', $initialMarginPercentageString);
                if (Precise::string_gt($derivedLeverage, '0') && Precise::string_le($derivedLeverage, '200')) {
                    $position['leverage'] = $this->parse_number($derivedLeverage);
                }
            }
            // 4. maintenanceMargin <-> maintenanceMarginPercentage / notional
            $maintenanceMarginPercentageString = $this->safe_string($position, 'maintenanceMarginPercentage');
            $hasValidMm = ($maintenanceMarginString !== null) && Precise::string_gt($maintenanceMarginString, '0');
            $hasValidMmp = ($maintenanceMarginPercentageString !== null) && Precise::string_gt($maintenanceMarginPercentageString, '0');
            if (($maintenanceMarginString === null) && $hasValidNotional && $hasValidMmp) {
                $derivedMm = Precise::string_mul($notionalString, $maintenanceMarginPercentageString);
                if (Precise::string_gt($derivedMm, '0')) {
                    $maintenanceMarginString = $derivedMm;
                    $position['maintenanceMargin'] = $this->parse_number($derivedMm);
                }
            } elseif (($maintenanceMarginPercentageString === null) && $hasValidNotional && $hasValidMm) {
                $derivedMmp = Precise::string_div($maintenanceMarginString, $notionalString);
                if (Precise::string_gt($derivedMmp, '0')) {
                    $maintenanceMarginPercentageString = $derivedMmp;
                    $position['maintenanceMarginPercentage'] = $this->parse_number($derivedMmp);
                }
            }
            // 5. marginRatio = maintenanceMargin / collateral
            $marginRatio = $this->safe_string($position, 'marginRatio');
            if (($marginRatio === null) && ($maintenanceMarginString !== null) && ($collateralString !== null)) {
                if (Precise::string_gt($maintenanceMarginString, '0') && Precise::string_gt($collateralString, '0')) {
                    $derivedMarginRatio = Precise::string_div($maintenanceMarginString, $collateralString, 4);
                    if (($derivedMarginRatio !== null) && Precise::string_gt($derivedMarginRatio, '0')) {
                        $position['marginRatio'] = $this->parse_number($derivedMarginRatio);
                    }
                }
            }
        }
        //
        // PERCENTAGE
        //
        $percentage = $this->safe_string($position, 'percentage');
        if (($percentage === null) && ($unrealizedPnlString !== null) && ($initialMarginString !== null)) {
            // as it was done in all implementations ( aax, btcex, bybit, deribit, gate, kucoinfutures, phemex )
            $percentageString = Precise::string_mul(Precise::string_div($unrealizedPnlString, $initialMarginString, 4), '100');
            $position['percentage'] = $this->parse_number($percentageString);
        }
        return $position;
    }

    public function parse_positions(array $positions, ?array $symbols = null, $params = array()) {
        $symbolsNormalized = $this->market_symbols($symbols);
        $positionsArray = $this->to_array($positions);
        $result = array();
        for ($i = 0; $i < count($positionsArray); $i++) {
            $position = $this->extend($this->parse_position($this->safe_dict($positionsArray, $i, array())), $params);
            $result[] = $position;
        }
        return $this->filter_by_array_positions($result, 'symbol', $symbolsNormalized);
    }

    public function parse_adl_rank(array $info, ?array $market = null) {
        if ($info === null) {
            throw new NotSupported($this->id . ' parseADLRank() is not supported yet');
        }
        throw new NotSupported($this->id . ' parseADLRank() is not supported yet');
    }

    public function parse_adl_ranks(array $ranks, ?array $symbols = null, $params = array()) {
        $symbolsNormalized = $this->market_symbols($symbols);
        $ranksArray = $this->to_array($ranks);
        $result = array();
        for ($i = 0; $i < count($ranksArray); $i++) {
            $rank = $this->extend($this->parse_adl_rank($this->extend(array(), $ranksArray[$i])), $params);
            $result[] = $rank;
        }
        return $this->filter_by_array_positions($result, 'symbol', $symbolsNormalized);
    }

    public function parse_accounts(?array $accounts, $params = array()) {
        $accountsArray = $this->to_array($accounts);
        $result = array();
        for ($i = 0; $i < count($accountsArray); $i++) {
            $account = $this->extend($this->parse_account($this->extend(array(), $accountsArray[$i])), $params);
            $result[] = $account;
        }
        return $result;
    }

    public function parse_trades_helper(bool $isWs, array $trades, ?array $market = null, ?int $since = null, ?int $limit = null, $params = array()) {
        $tradesArray = $this->to_array($trades);
        $result = array();
        for ($i = 0; $i < count($tradesArray); $i++) {
            $parsed = null;
            if ($isWs) {
                $parsed = $this->parse_ws_trade($tradesArray[$i], $market);
            } else {
                $parsed = $this->parse_trade($tradesArray[$i], $market);
            }
            $trade = $this->extend($parsed, $params);
            $result[] = $trade;
        }
        $result = $this->sort_by_2($result, 'timestamp', 'id');
        $symbol = $this->safe_string($market, 'symbol');
        return $this->filter_by_symbol_since_limit($result, $symbol, $since, $limit);
    }

    public function parse_trades(array $trades, ?array $market = null, ?int $since = null, ?int $limit = null, $params = array()) {
        return $this->parse_trades_helper(false, $trades, $market, $since, $limit, $params);
    }

    public function parse_ws_trades(array $trades, ?array $market = null, ?int $since = null, ?int $limit = null, $params = array()) {
        return $this->parse_trades_helper(true, $trades, $market, $since, $limit, $params);
    }

    public function parse_transactions(array $transactions, ?array $currency = null, ?int $since = null, ?int $limit = null, $params = array()) {
        $transactionsArray = $this->to_array($transactions);
        $result = array();
        for ($i = 0; $i < count($transactionsArray); $i++) {
            $transaction = $this->extend($this->parse_transaction($this->safe_dict($transactionsArray, $i, array()), $currency), $params);
            $result[] = $transaction;
        }
        $result = $this->sort_by($result, 'timestamp');
        $code = ($currency !== null) ? $this->safe_string($currency, 'code') : null;
        return $this->filter_by_currency_since_limit($result, $code, $since, $limit);
    }

    public function parse_transfers(array $transfers, ?array $currency = null, ?int $since = null, ?int $limit = null, $params = array()) {
        $transfersArray = $this->to_array($transfers);
        $result = array();
        for ($i = 0; $i < count($transfersArray); $i++) {
            $transfer = $this->extend($this->parse_transfer($this->safe_dict($transfersArray, $i, array()), $currency), $params);
            $result[] = $transfer;
        }
        $result = $this->sort_by($result, 'timestamp');
        $code = ($currency !== null) ? $this->safe_string($currency, 'code') : null;
        return $this->filter_by_currency_since_limit($result, $code, $since, $limit);
    }

    public function parse_ledger(mixed $data, ?array $currency = null, ?int $since = null, ?int $limit = null, $params = array()) {
        $result = array();
        $arrayData = $this->to_array($data);
        for ($i = 0; $i < count($arrayData); $i++) {
            $entry = $this->parse_ledger_entry($this->safe_dict($arrayData, $i, array()), $currency);
            $result[] = $this->extend($entry, $params);
        }
        $result = $this->sort_by($result, 'timestamp');
        $code = ($currency !== null) ? $this->safe_string($currency, 'code') : null;
        return $this->filter_by_currency_since_limit($result, $code, $since, $limit);
    }

    public function nonce(): int {
        return $this->seconds();
    }

    public function incrementing_nonce(): int {
        /**
         * @ignore
         * returns a strictly-increasing nonce for venues that reject duplicate nonces per signer;
         * the unit is whatever nonce () returns — the base default is seconds, so a venue that does not override
         * nonce () gets a second-resolution counter that drifts ahead of wall clock under load, while venues
         * needing milliseconds override nonce () as hyperliquid does. The counter is per exchange instance,
         * so it narrows the duplicate-nonce race but does not remove it across instances or processes.
         * @return {int} a strictly-increasing nonce in the unit returned by nonce ()
         */
        $currentNonce = $this->nonce();
        $this->lock_last_nonce();
        $lastNonce = $this->safe_integer($this->options, 'lastNonce', 0);
        $result = ($currentNonce > $lastNonce) ? $currentNonce : $lastNonce + 1;
        $this->options['lastNonce'] = $result;
        $this->unlock_last_nonce();
        return $result;
    }

    public function set_headers(array $headers) {
        return $headers;
    }

    public function currency_id(?string $code) {
        if ($code === null) {
            return $code;
        }
        $currencyById = $this->safe_dict($this->currencies, $code);
        if ($currencyById !== null) {
            return $currencyById['id'];
        }
        $currency = $this->safe_currency($code);
        if ($currency !== null) {
            return $currency['id'];
        }
        return $code;
    }

    public function market_id(?string $symbol) {
        $market = $this->market($symbol);
        if ($market !== null) {
            return $market['id'];
        }
        return $symbol;
    }

    public function symbol(?string $symbol) {
        if ($symbol === null) {
            throw new ArgumentsRequired($this->id . ' symbol() requires a symbol argument');
        }
        $market = $this->market($symbol);
        return $this->safe_string($market, 'symbol', $symbol);
    }

    /* eslint-enable no-unused-vars */
    public function handle_param_string(array $params, string $paramName, ?string $defaultValue = null) {
        $value = $this->safe_string($params, $paramName, $defaultValue);
        $paramsOmitted = $params;
        if ($value !== null) {
            $paramsOmitted = $this->omit($params, $paramName);
        }
        return array($value, $paramsOmitted);
    }

    /* eslint-enable no-unused-vars */
    public function handle_param_string_2(array $params, string $paramName1, string $paramName2, ?string $defaultValue = null) {
        $value = $this->safe_string_2($params, $paramName1, $paramName2, $defaultValue);
        $paramsOmitted = $params;
        if ($value !== null) {
            $paramsOmitted = $this->omit($params, array($paramName1, $paramName2));
        }
        return array($value, $paramsOmitted);
    }

    public function handle_param_integer(array $params, string $paramName, ?int $defaultValue = null) {
        $value = $this->safe_integer($params, $paramName, $defaultValue);
        $paramsOmitted = $params;
        if ($value !== null) {
            $paramsOmitted = $this->omit($params, $paramName);
        }
        return array($value, $paramsOmitted);
    }

    public function handle_param_integer_2(array $params, string $paramName1, string $paramName2, ?int $defaultValue = null) {
        $value = $this->safe_integer_2($params, $paramName1, $paramName2, $defaultValue);
        $paramsOmitted = $params;
        if ($value !== null) {
            $paramsOmitted = $this->omit($params, array($paramName1, $paramName2));
        }
        return array($value, $paramsOmitted);
    }

    public function handle_param_bool(array $params, string $paramName, ?bool $defaultValue = null) {
        $value = $this->safe_bool($params, $paramName, $defaultValue);
        $paramsOmitted = $params;
        if ($value !== null) {
            $paramsOmitted = $this->omit($params, $paramName);
        }
        return array($value, $paramsOmitted);
    }

    public function handle_param_bool_2(array $params, string $paramName1, string $paramName2, ?bool $defaultValue = null) {
        $value = $this->safe_bool_2($params, $paramName1, $paramName2, $defaultValue);
        $paramsOmitted = $params;
        if ($value !== null) {
            $paramsOmitted = $this->omit($params, array($paramName1, $paramName2));
        }
        return array($value, $paramsOmitted);
    }

    public function resolve_path(string $path, array $params) {
        return array($this->implode_params($path, $params), $this->omit($params, $this->extract_params($path)));
    }

    public function get_list_from_object_values(mixed $objects, string $key) {
        $newArray = $this->to_array($objects);
        $results = array();
        for ($i = 0; $i < count($newArray); $i++) {
            $item = $newArray[$i];
            $results[] = $item[$key];
        }
        return $results;
    }

    public function get_list_from_array_index(array $rows, int $index) {
        $newArray = $this->to_array($rows);
        $results = array();
        for ($i = 0; $i < count($newArray); $i++) {
            $results[] = $this->safe_string($newArray[$i], $index, '');
        }
        return $results;
    }

    public function get_symbols_for_market_type(?string $marketType = null, ?string $subType = null, bool $symbolWithActiveStatus = true, bool $symbolWithUnknownStatus = true) {
        $filteredMarkets = $this->to_array($this->markets);
        if ($marketType !== null) {
            $filteredMarkets = $this->filter_by($filteredMarkets, 'type', $marketType);
        }
        if ($subType !== null) {
            $this->check_required_argument('getSymbolsForMarketType', $subType, 'subType', array('linear', 'inverse', 'quanto'));
            $filteredMarkets = $this->filter_by($filteredMarkets, 'subType', $subType);
        }
        $results = array();
        for ($i = 0; $i < count($filteredMarkets); $i++) {
            $market = $this->safe_dict($filteredMarkets, $i, array());
            $active = $this->safe_bool($market, 'active');
            if (($symbolWithActiveStatus && ($active === true)) || ($symbolWithUnknownStatus && ($active === null))) {
                $symbol = $this->safe_string($market, 'symbol');
                if ($symbol !== null) {
                    $results[] = $symbol;
                }
            }
        }
        return $results;
    }

    /* eslint-enable no-unused-vars */
    public function filter_by_array(mixed $objects, string $key, mixed $values = null, bool $indexed = true) {
        $objectsValue = $this->to_array($objects);
        // return all of them if no values were passed
        if ($this->is_empty_string($values) || ((is_bool($values)) && ($values === false))) {
            // return indexed ? this.indexBy (objects, key) : objects;
            if ($indexed) {
                return $this->index_by($objectsValue, $key);
            } else {
                return $objectsValue;
            }
        }
        // Index large string filters once instead of scanning the values for every row.
        $rowsLength = count($objectsValue);
        $useLookup = false;
        $lookup = array();
        if (($rowsLength >= 64) && (gettype($values) === 'array' && array_is_list($values))) {
            $valuesLength = count($values);
            if ($valuesLength >= 16) {
                $useLookup = true;
                $filters = $this->to_array($values);
                for ($j = 0; $j < count($filters); $j++) {
                    $candidate = $filters[$j];
                    if (!is_string($candidate)) {
                        $useLookup = false;
                        break;
                    }
                    // Prefix keys to avoid special object properties and numeric key coercion.
                    $lookup[':' . $candidate] = true;
                }
            }
        }
        $results = array();
        for ($i = 0; $i < count($objectsValue); $i++) {
            $item = $objectsValue[$i];
            $fieldValue = $item[$key];
            if ($useLookup && (is_string($fieldValue))) {
                $lookupKey = ':' . $fieldValue;
                if (is_array($lookup) && array_key_exists($lookupKey ?? '', $lookup)) {
                    $results[] = $item;
                }
            } elseif (in_array($fieldValue, $values, true)) {
                $results[] = $item;
            }
        }
        // return indexed ? this.indexBy (results, key) : results;
        if ($indexed) {
            return $this->index_by($results, $key);
        }
        return $results;
    }

    public function filter_out_by_array(mixed $objects, string $key, mixed $values = null, bool $indexed = true) {
        $objectsValue = $this->to_array($objects);
        // return all of them if no values were passed
        if ($this->is_empty_string($values) || ((is_bool($values)) && ($values === false))) {
            // return indexed ? this.indexBy (objects, key) : objects;
            if ($indexed) {
                return $this->index_by($objectsValue, $key);
            } else {
                return $objectsValue;
            }
        }
        $results = array();
        for ($i = 0; $i < count($objectsValue); $i++) {
            $item = $objectsValue[$i];
            if (!in_array($item[$key], $values, true)) {
                $results[] = $item;
            }
        }
        // return indexed ? this.indexBy (results, key) : results;
        if ($indexed) {
            return $this->index_by($results, $key);
        }
        return $results;
    }

    public function fetch2(string $path, array $api = array('public'), string $method = 'GET', $params = array(), array $config = array()) {
        if ($this->enableRateLimit) {
            $cost = $this->calculate_rate_limiter_cost($api, $method, $path, $params, $config);
            $this->throttle($cost);
        }
        $retries = 0;
        // implicit endpoints may pass a list body as params: keep it an untyped box
        $requestParams = $params;
        list($retriesMaxRetriesOnFailure, $paramsMaxRetriesOnFailure) = $this->handle_option_integer_and_params($requestParams, $path, 'maxRetriesOnFailure', $retries);
        $retryDelay = 0;
        list($retryDelayMaxRetriesOnFailureDelay, $paramsMaxRetriesOnFailureDelay) = $this->handle_option_integer_and_params($paramsMaxRetriesOnFailure, $path, 'maxRetriesOnFailureDelay', $retryDelay);
        $fetchDataCacheEnabled = $this->fetchHistoryCacheSize > 0;
        for ($i = 0; $i <= $retriesMaxRetriesOnFailure; $i++) {
            $fetchData = null;
            if ($fetchDataCacheEnabled) {
                $fetchData = array(
                    'request' => null,
                    'response' => array(
                        'body' => null,
                    ),
                    'error' => null,
                );
            }
            try {
                $this->set_last_rest_request_timestamp();
                $request = $this->sign($path, $api, $method, $paramsMaxRetriesOnFailureDelay);
                if ($fetchData !== null) {
                    $fetchData['request'] = $request;
                }
                $this->set_last_request($request);
                $response = $this->fetch($request['url'], $request['method'], $request['headers'], $request['body']);
                if ($fetchData !== null) {
                    $responseData = array(
                        'body' => $response,
                    );
                    $fetchData['response'] = $responseData;
                    $this->add_fetch_cache($fetchData);
                }
                return $response;
            } catch (Exception $e) {
                if ($fetchData !== null) {
                    $fetchData['error'] = $e;
                    $this->add_fetch_cache($fetchData);
                }
                if ($e instanceof OperationFailed) {
                    if ($i < $retriesMaxRetriesOnFailure) {
                        if ($this->verbose) {
                            $index = $i + 1;
                            $this->log('Request failed with the error: ' . ((string) $e) . ', retrying ' . ((string) $index) . ' of ' . ((string) $retriesMaxRetriesOnFailure) . '...');
                        }
                        if (($retryDelayMaxRetriesOnFailureDelay !== null) && (!in_array($retryDelayMaxRetriesOnFailureDelay, array(0, 0.0), true))) {
                            $this->sleep($retryDelayMaxRetriesOnFailureDelay);
                        }
                    } else {
                        throw $e;
                    }
                } else {
                    throw $e;
                }
            }
        }
        return null; // this line is never reached, but exists for c# value return requirement
    }

    public function request(string $path, array $api = array('public'), string $method = 'GET', $params = array(), array $config = array()) {
        return $this->fetch2($path, $api, $method, $params, $config);
    }

    public function load_accounts(bool $reload = false, $params = array()) {
        if ($reload) {
            $this->accounts = $this->fetch_accounts($params);
        } elseif ($this->accounts !== null) {
            return $this->accounts;
        } else {
            $this->accounts = $this->fetch_accounts($params);
        }
        $this->accountsById = $this->index_by($this->accounts, 'id');
        return $this->accounts;
    }

    public function build_ohlcvc(array $trades, string $timeframe = '1m', float $since = 0, float $limit = 2147483647) {
        // given a sorted arrays of trades (recent last) and a timeframe builds an array of OHLCV candles
        // note, default limit value (2147483647) is max int32 value
        $ms = $this->parse_timeframe($timeframe) * 1000;
        $ohlcvs = array();
        $i_timestamp = 0;
        // const open = 1;
        $i_high = 2;
        $i_low = 3;
        $i_close = 4;
        $i_volume = 5;
        $i_count = 6;
        $tradesLength = count($trades);
        $oldest = min($tradesLength, $limit);
        $options = $this->safe_dict($this->options, 'buildOHLCVC', array());
        $skipZeroPrices = $this->safe_bool($options, 'skipZeroPrices', true);
        for ($i = 0; $i < $oldest; $i++) {
            $trade = $this->safe_dict($trades, $i, array());
            $ts = $this->safe_integer($trade, 'timestamp');
            $price = $this->safe_number($trade, 'price');
            if (($ts === null) || ($price === null)) {
                continue;
            }
            if ($ts < $since) {
                continue;
            }
            if ($ts === null) {
                throw new ExchangeError($this->id . ' buildOHLCVC() missing ts');
            }
            $openingTime = ((int) floor($ts / $ms)) * $ms; // shift to the edge of m/h/d (but not M)
            if ($openingTime < $since) {
                continue;
            }
            $ohlcv_length = count($ohlcvs);
            $candle = $ohlcv_length - 1;
            if ($price === null) {
                throw new ArgumentsRequired($this->id . ' buildOHLCVC() requires a price argument');
            }
            if (($skipZeroPrices) && !($price > 0) && !($price < 0)) {
                continue;
            }
            $isNewCandle = $candle === -1;
            if (!$isNewCandle) {
                $candleRow = $this->safe_list($ohlcvs, $candle);
                $candleTimestamp = $this->safe_integer($candleRow, $i_timestamp);
                if ($candleTimestamp === null) {
                    throw new ExchangeError($this->id . ' buildOHLCVC() missing candle timestamp');
                }
                $isNewCandle = $openingTime >= $candleTimestamp + $ms;
            }
            if ($isNewCandle) {
                // moved to a new timeframe -> create a new candle from opening trade
                $ohlcvs[] = array(
                    $openingTime,
                    $price,
                    $price,
                    $price,
                    $price,
                    $trade['amount'],
                    1,
                );
            } else {
                // still processing the same timeframe -> update opening trade
                $prevCandle = $this->safe_list($ohlcvs, $candle, array());
                $prevHigh = $this->safe_number($prevCandle, $i_high);
                $prevLow = $this->safe_number($prevCandle, $i_low);
                $highCandidate = ($prevHigh === null) ? $price : $prevHigh;
                $lowCandidate = ($prevLow === null) ? $price : $prevLow;
                $high = ($price > $highCandidate) ? $price : $highCandidate;
                $low = ($price > $lowCandidate) ? $lowCandidate : $price;
                $prevCandle[$i_high] = $high;
                $prevCandle[$i_low] = $low;
                $prevCandle[$i_close] = $price;
                $prevCandle[$i_volume] = array_sum(array_filter(array($prevCandle[5], $trade['amount']), 'is_numeric'));
                $prevCandle[$i_count] = (($this->safe_integer($prevCandle, $i_count) ?? 0) + 1);
                $ohlcvs[$candle] = $prevCandle;
            }
        }
        return $ohlcvs;
    }

    public function parse_trading_view_ohlcv(?array $ohlcvs, ?array $market = null, string $timeframe = '1m', ?int $since = null, ?int $limit = null) {
        $result = $this->convert_trading_view_to_ohlcv($ohlcvs);
        return $this->parse_ohlcvs($result, $market, $timeframe, $since, $limit);
    }

    public function fetch_borrow_interest(?string $code = null, ?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchBorrowInterest() is not supported yet');
    }

    public function fetch_ledger(?string $code = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchLedger() is not supported yet');
    }

    public function fetch_ledger_entry(string $id, ?string $code = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchLedgerEntry() is not supported yet');
    }

    public function parse_order_book_bid_ask(mixed $bidask, int|string $priceKey = 0, int|string $amountKey = 1, int|string $countOrIdKey = 2) {
        $price = $this->safe_float($bidask, $priceKey);
        $amount = $this->safe_float($bidask, $amountKey);
        $countOrId = $this->safe_integer($bidask, $countOrIdKey);
        $bidAsk = array($price, $amount);
        if ($countOrId !== null) {
            $bidAsk[] = $countOrId;
        }
        return $bidAsk;
    }

    public function parse_order_book_bid_ask_l3(mixed $bidask, int|string $priceKey = 0, int|string $amountKey = 1, int|string $countOrIdKey = 2) {
        $price = $this->safe_float($bidask, $priceKey);
        $amount = $this->safe_float($bidask, $amountKey);
        $countOrId = $this->safe_string($bidask, $countOrIdKey);
        $bidAsk = array($price, $amount);
        if ($countOrId !== null) {
            $bidAsk[] = $countOrId;
        }
        return $bidAsk;
    }

    public function safe_currency(?string $currencyId = null, ?array $currency = null) {
        if (($currencyId === null) && ($currency !== null)) {
            return $currency;
        }
        // Read a cached currency once instead of checking membership and indexing twice.
        if (($currencyId !== null) && ($this->currencies_by_id !== null)) {
            $cached = $this->safe_dict($this->currencies_by_id, $currencyId);
            if ($cached !== null) {
                return $cached;
            }
        }
        $code = $currencyId;
        if ($currencyId !== null) {
            $upperId = strtoupper($currencyId);
            $code = $this->common_currency_code($upperId);
        }
        return $this->safe_currency_structure(array(
            'id' => $currencyId,
            'code' => $code,
            'precision' => null,
        ));
    }

    public function safe_market(?string $marketId = null, ?array $market = null, ?string $delimiter = null, ?string $marketType = null) {
        if ($marketId !== null) {
            if (($this->markets_by_id !== null) && (is_array($this->markets_by_id) && array_key_exists($marketId ?? '', $this->markets_by_id))) {
                $markets = $this->safe_list($this->markets_by_id, $marketId, array());
                $numMarkets = count($markets);
                if ($numMarkets === 1) {
                    return $markets[0];
                } else {
                    if (($marketType === null) && ($market === null)) {
                        throw new ArgumentsRequired($this->id . ' safeMarket() requires a fourth argument for ' . $marketId . ' to disambiguate between different markets with the same market id');
                    }
                    $marketTypeResolved = ($marketType === null) ? $this->safe_string($market, 'type', '') : $marketType;
                    for ($i = 0; $i < count($markets); $i++) {
                        $currentMarket = $markets[$i];
                        if ($this->safe_bool($currentMarket, $marketTypeResolved, false)) {
                            return $currentMarket;
                        }
                    }
                }
            } elseif ($delimiter !== null && $delimiter !== '') {
                $parts = explode($delimiter, $marketId);
                $partsLength = count($parts);
                $result = $this->safe_market_structure(array(
                    'symbol' => $marketId,
                    'marketId' => $marketId,
                ));
                if ($result === null) {
                    throw new ExchangeError($this->id . ' safeMarket() failed to build market structure');
                }
                if ($partsLength === 2) {
                    $baseId = $this->safe_string($parts, 0);
                    $quoteId = $this->safe_string($parts, 1);
                    $base = $this->safe_currency_code($baseId);
                    $quote = $this->safe_currency_code($quoteId);
                    $result['baseId'] = $baseId;
                    $result['quoteId'] = $quoteId;
                    if ($base !== null) {
                        $result['base'] = $base;
                    }
                    if ($quote !== null) {
                        $result['quote'] = $quote;
                    }
                    if (($base !== null) && ($quote !== null)) {
                        $result['symbol'] = $base . '/' . $quote;
                    }
                }
                return $result;
            }
        }
        if ($market !== null) {
            return $market;
        }
        $emptyMarket = $this->safe_market_structure(array(
            'symbol' => $marketId,
            'marketId' => $marketId,
        ));
        if ($emptyMarket === null) {
            throw new ExchangeError($this->id . ' safeMarket() failed to build market structure');
        }
        return $emptyMarket;
    }

    public function market_or_null(?string $symbol = null) {
        if ($symbol === null) {
            return null;
        }
        return $this->market($symbol);
    }

    public function check_required_credentials(bool $error = true) {
        /**
         * @ignore
         * @method
         * @param {boolean} error throw an error that a credential is required if true
         * @returns {boolean} true if all required credentials have been set, otherwise false or an error is thrown is param error=true
         */
        $keys = (is_array($this->requiredCredentials) ? array_keys($this->requiredCredentials) : array());
        for ($i = 0; $i < count($keys); $i++) {
            $key = $keys[$i];
            $credentialValue = $this->$key;
            $credentialMissing = $this->is_empty_string($credentialValue) || ((is_bool($credentialValue)) && ($credentialValue === false));
            if (($this->requiredCredentials[$key] === true) && $credentialMissing) {
                if ($error) {
                    throw new AuthenticationError($this->id . ' requires "' . $key . '" credential');
                } else {
                    return false;
                }
            }
        }
        return true;
    }

    public function oath(): string {
        if ($this->twofa !== null) {
            return $this->totp($this->twofa);
        } else {
            throw new ExchangeError($this->id . ' exchange.twofa has not been set for 2FA Two-Factor Authentication');
        }
    }

    public function fetch_balance($params = array()) {
        throw new NotSupported($this->id . ' fetchBalance() is not supported yet');
    }

    public function fetch_balance_ws($params = array()) {
        throw new NotSupported($this->id . ' fetchBalanceWs() is not supported yet');
    }

    public function parse_balance(array $response) {
        throw new NotSupported($this->id . ' parseBalance() is not supported yet');
    }

    public function watch_balance($params = array()) {
        throw new NotSupported($this->id . ' watchBalance() is not supported yet');
    }

    public function fetch_partial_balance(string $part, $params = array()) {
        $balance = $this->fetch_balance($params);
        return $balance[$part];
    }

    public function fetch_free_balance($params = array()) {
        return $this->fetch_partial_balance('free', $params);
    }

    public function fetch_used_balance($params = array()) {
        return $this->fetch_partial_balance('used', $params);
    }

    public function fetch_total_balance($params = array()) {
        return $this->fetch_partial_balance('total', $params);
    }

    public function fetch_status($params = array()) {
        throw new NotSupported($this->id . ' fetchStatus() is not supported yet');
    }

    public function fetch_transaction_fee(string $code, $params = array()) {
        if ($this->has['fetchTransactionFees'] === null || $this->has['fetchTransactionFees'] === false) {
            throw new NotSupported($this->id . ' fetchTransactionFee() is not supported yet');
        }
        return $this->fetch_transaction_fees(array($code), $params);
    }

    public function fetch_transaction_fees(?array $codes = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchTransactionFees() is not supported yet');
    }

    public function fetch_deposit_withdraw_fees(?array $codes = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchDepositWithdrawFees() is not supported yet');
    }

    public function fetch_deposit_withdraw_fee(string $code, $params = array()) {
        if ($this->has['fetchDepositWithdrawFees'] === null || $this->has['fetchDepositWithdrawFees'] === false) {
            throw new NotSupported($this->id . ' fetchDepositWithdrawFee() is not supported yet');
        }
        $fees = $this->fetch_deposit_withdraw_fees(array($code), $params);
        return $this->safe_dict($fees, $code);
    }

    public function get_supported_mapping(?string $key, array $mapping = array()) {
        if ($key === null) {
            throw new ArgumentsRequired($this->id . ' getSupportedMapping() requires a key argument');
        }
        if (is_array($mapping) && array_key_exists($key ?? '', $mapping)) {
            return $this->safe_string($mapping, $key, $key);
        } else {
            $keys = (is_array($mapping) ? array_keys($mapping) : array());
            // "mapping" must stay literal-final and the list must not be introduced with ": ":
            // the php transpiler rewrites a param name inside string literals ("$mapping",
            // "mapping->") and turns ": " after a non-space into " => ".
            throw new NotSupported($this->id . ' ' . $key . ' does not have a value in mapping' . ', must be one of ' . implode(', ', $keys));
        }
    }

    public function fetch_cross_borrow_rate(string $code, $params = array()) {
        $this->load_markets();
        if ($this->has['fetchBorrowRates'] === null || $this->has['fetchBorrowRates'] === false) {
            throw new NotSupported($this->id . ' fetchCrossBorrowRate() is not supported yet');
        }
        $borrowRates = $this->fetch_cross_borrow_rates($params);
        $rate = $this->safe_dict($borrowRates, $code);
        if ($rate === null) {
            throw new ExchangeError($this->id . ' fetchCrossBorrowRate() could not find the borrow rate for currency code ' . $code);
        }
        return $rate;
    }

    public function fetch_isolated_borrow_rate(string $symbol, $params = array()) {
        $this->load_markets();
        if ($this->has['fetchBorrowRates'] === null || $this->has['fetchBorrowRates'] === false) {
            throw new NotSupported($this->id . ' fetchIsolatedBorrowRate() is not supported yet');
        }
        $borrowRates = $this->fetch_isolated_borrow_rates($params);
        $rate = $this->safe_dict($borrowRates, $symbol);
        if ($rate === null) {
            throw new ExchangeError($this->id . ' fetchIsolatedBorrowRate() could not find the borrow rate for market symbol ' . $symbol);
        }
        return $rate;
    }

    /* eslint-enable no-unused-vars */
    public function require_value(mixed $value, ?string $message = null) {
        if ($value === null) {
            $errorMessage = ($message !== null) ? $message : 'value is required';
            throw new ArgumentsRequired($this->id . ' ' . $errorMessage);
        }
        return $value;
    }

    /* eslint-enable no-unused-vars */
    public function handle_option_and_params(array $params, ?string $methodName, string $optionName, mixed $defaultValue = null) {
        // This method can be used to obtain method specific properties, i.e: this.handleOptionAndParams (params, 'fetchPosition', 'marginMode', 'isolated')
        $defaultOptionName = 'default' . $this->capitalize($optionName); // we also need to check the 'defaultXyzWhatever'
        // check if params contain the key
        $value = $this->safe_value_2($params, $optionName, $defaultOptionName);
        if ($value !== null) {
            $paramsOmitted = $this->omit($params, array($optionName, $defaultOptionName));
            return array($value, $paramsOmitted);
        } else {
            // handle routed methods like "watchTrades > watchTradesForSymbols" (or "watchTicker > watchTickers")
            list($callerMethodName, $paramsCallerMethodName) = $this->handle_param_string($params, 'callerMethodName', $methodName);
            // check if exchange has properties for this method
            $exchangeWideMethodOptions = $this->safe_dict($this->options, $callerMethodName);
            if ($exchangeWideMethodOptions !== null) {
                // check if the option is defined inside this method's props
                $value = $this->safe_value_2($exchangeWideMethodOptions, $optionName, $defaultOptionName);
            }
            if ($value === null) {
                // if it's still undefined, check if global exchange-wide option exists
                $value = $this->safe_value_2($this->options, $optionName, $defaultOptionName);
            }
            // if it's still undefined, use the default value
            if ($value === null) {
                $value = $defaultValue;
            }
            return array($value, $paramsCallerMethodName);
        }
    }

    /* eslint-enable no-unused-vars */
    public function handle_option_and_params_2(array $params, string $methodName1, string $optionName1, string $optionName2, mixed $defaultValue = null) {
        list($value, $paramsOption1) = $this->handle_option_and_params($params, $methodName1, $optionName1);
        if ($value !== null) {
            // omit optionName2 too from params
            $paramsOmitted = $this->omit($paramsOption1, $optionName2);
            return array($value, $paramsOmitted);
        }
        // if still undefined, try optionName2
        return $this->handle_option_and_params($paramsOption1, $methodName1, $optionName2, $defaultValue);
    }

    /* eslint-enable no-unused-vars */
    public function handle_option_string_and_params(array $params, ?string $methodName, string $optionName, ?string $defaultValue = null) {
        // handleOptionAndParams read as a string; the statically typed ports throw on another type
        list($value, $newParams) = $this->handle_option_and_params($params, $methodName, $optionName, $defaultValue);
        return array($this->check_option_string($methodName, $optionName, $value), $newParams);
    }

    /* eslint-enable no-unused-vars */
    public function handle_option_string_and_params_2(array $params, string $methodName, string $optionName1, string $optionName2, ?string $defaultValue = null) {
        list($value, $newParams) = $this->handle_option_and_params_2($params, $methodName, $optionName1, $optionName2, $defaultValue);
        return array($this->check_option_string($methodName, $optionName1, $value), $newParams);
    }

    /* eslint-enable no-unused-vars */
    public function handle_option_bool_and_params(array $params, ?string $methodName, string $optionName, ?bool $defaultValue = null) {
        // handleOptionAndParams read as a boolean (see checkOptionBool)
        list($value, $newParams) = $this->handle_option_and_params($params, $methodName, $optionName, $defaultValue);
        return array($this->check_option_bool($methodName, $optionName, $value), $newParams);
    }

    /* eslint-enable no-unused-vars */
    public function handle_option_bool_and_params_2(array $params, string $methodName, string $optionName1, string $optionName2, ?bool $defaultValue = null) {
        list($value, $newParams) = $this->handle_option_and_params_2($params, $methodName, $optionName1, $optionName2, $defaultValue);
        return array($this->check_option_bool($methodName, $optionName1, $value), $newParams);
    }

    /* eslint-enable no-unused-vars */
    public function handle_option_integer_and_params(array $params, ?string $methodName, string $optionName, ?int $defaultValue = null) {
        // handleOptionAndParams read as an integer; the statically typed ports throw on another type
        list($value, $newParams) = $this->handle_option_and_params($params, $methodName, $optionName, $defaultValue);
        return array($this->check_option_integer($methodName, $optionName, $value), $newParams);
    }

    /* eslint-enable no-unused-vars */
    public function handle_option_integer_and_params_2(array $params, string $methodName, string $optionName1, string $optionName2, ?int $defaultValue = null) {
        list($value, $newParams) = $this->handle_option_and_params_2($params, $methodName, $optionName1, $optionName2, $defaultValue);
        return array($this->check_option_integer($methodName, $optionName1, $value), $newParams);
    }

    public function handle_option(string $methodName, string $optionName, mixed $defaultValue = null) {
        list($value) = $this->handle_option_and_params(array(), $methodName, $optionName, $defaultValue);
        return $this->is_empty_string($value) ? null : $value;
    }

    public function handle_market_type_and_params(string $methodName, ?array $market = null, $params = array(), ?string $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @name exchange#handleMarketTypeAndParams
         * @param methodName the method calling handleMarketTypeAndParams
         * @param {Market} market
         * @param {object} params
         * @param {string} [params.type] type assigned by user
         * @param {string} [params.defaultType] same as params.type
         * @param {string} [defaultValue] assigned programatically in the method calling handleMarketTypeAndParams
         * @returns {[string, object]} the market type and params with type and defaultType omitted
         */
        // type from param
        $type = $this->safe_string_2($params, 'defaultType', 'type');
        if ($type !== null) {
            $paramsOmitted = $this->omit($params, array('defaultType', 'type'));
            return array($type, $paramsOmitted);
        }
        // type from market
        if ($market !== null) {
            return array($market['type'], $params);
        }
        // type from default-argument
        if ($defaultValue !== null) {
            return array($defaultValue, $params);
        }
        $methodOptions = $this->safe_dict($this->options, $methodName);
        $typeFromMethod = $this->safe_string_2($methodOptions, 'defaultType', 'type');
        if ($typeFromMethod !== null) {
            return array($typeFromMethod, $params);
        }
        $defaultType = $this->safe_string_2($this->options, 'defaultType', 'type', 'spot');
        return array($defaultType, $params);
    }

    public function handle_sub_type_and_params(string $methodName, ?array $market = null, $params = array(), mixed $defaultValue = null) {
        $subType = null;
        // if set in params, it takes precedence
        $subTypeInParams = $this->safe_string_2($params, 'subType', 'defaultSubType');
        // avoid omitting if it's not present
        if ($subTypeInParams !== null) {
            if (($subTypeInParams === 'linear') || ($subTypeInParams === 'inverse')) {
                $subType = $subTypeInParams;
            }
            $paramsOmitted = $this->omit($params, array('subType', 'defaultSubType'));
            return array($subType, $paramsOmitted);
        } else {
            // at first, check from market object
            if ($market !== null) {
                if ($market['linear']) {
                    $subType = 'linear';
                } elseif ($market['inverse']) {
                    $subType = 'inverse';
                }
            }
            // if it was not defined in market object
            if ($subType === null) {
                $values = $this->handle_option_and_params(array(), $methodName, 'subType', $defaultValue); // no need to re-test params here
                $subType = $values[0];
            }
        }
        return array($subType, $params);
    }

    public function handle_margin_mode_and_params(string $methodName, $params = array(), ?string $defaultValue = null) {
        /**
         * @ignore
         * @method
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {Array} the marginMode in lowercase as specified by params["marginMode"], params["defaultMarginMode"] this.options["marginMode"] or this.options["defaultMarginMode"]
         */
        return $this->handle_option_string_and_params($params, $methodName, 'marginMode', $defaultValue);
    }

    public function throw_exactly_matched_exception(array $exact, ?string $string, ?string $message) {
        if ($string === null) {
            return;
        }
        if (is_array($exact) && array_key_exists($string ?? '', $exact)) {
            throw new $exact[$string]($message);
        }
    }

    public function throw_broadly_matched_exception(array $broad, ?string $string, ?string $message) {
        $broadKey = $this->find_broadly_matched_key($broad, $string);
        if ($broadKey !== null) {
            throw new $broad[$broadKey]($message);
        }
    }

    public function find_broadly_matched_key(array $broad, ?string $errorString) {
        // a helper for matching error strings exactly vs broadly
        $broadDict = $this->extend(array(), $broad);
        $keys = (is_array($broadDict) ? array_keys($broadDict) : array());
        for ($i = 0; $i < count($keys); $i++) {
            $key = $keys[$i];
            if ($errorString !== null) {
                if (mb_strpos($errorString, $key) !== false) {
                    return $key;
                }
            }
        }
        return null;
    }

    public function handle_errors(int $code, string $reason, string $url, string $method, array $headers, string $body, mixed $response, ?array $requestHeaders, ?string $requestBody) {
        // it is a stub method that must be overrided in the derived exchange classes
        // throw new NotSupported (this.id + ' handleErrors() not implemented yet');
        return null;
    }

    public function calculate_rate_limiter_cost(array $api, string $method, string $path, mixed $params, array $config = array()) {
        return $this->safe_value($config, 'cost', 1);
    }

    public function fetch_spot_tickers(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchSpotTickers() is not supported yet');
    }

    public function fetch_contract_tickers(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchContractTickers() is not supported yet');
    }

    public function fetch_order_books(?array $symbols = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchOrderBooks() is not supported yet');
    }

    public function un_watch_tickers(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' unWatchTickers() is not supported yet');
    }

    public function un_watch_funding_rate(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' unWatchFundingRate() is not supported yet');
    }

    public function create_twap_order(string $symbol, string $side, float $amount, float $duration, $params = array()) {
        throw new NotSupported($this->id . ' createTwapOrder() is not supported yet');
    }

    public function create_convert_trade(string $id, string $fromCode, string $toCode, ?float $amount = null, $params = array()) {
        throw new NotSupported($this->id . ' createConvertTrade() is not supported yet');
    }

    public function fetch_convert_trade(string $id, ?string $code = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchConvertTrade() is not supported yet');
    }

    public function fetch_convert_trade_history(?string $code = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchConvertTradeHistory() is not supported yet');
    }

    public function fetch_position_mode(?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchPositionMode() is not supported yet');
    }

    public function fetch_adl_rank(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' fetchADLRank() is not supported yet');
    }

    public function fetch_positions_adl_rank(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchPositionsADLRank() is not supported yet');
    }

    public function fetch_position_adl_rank(string $symbol, $params = array()) {
        if ($this->has['fetchPositionsADLRank'] !== null && $this->has['fetchPositionsADLRank'] !== false) {
            $this->load_markets();
            $market = $this->market($symbol);
            $symbolResolved = $market['symbol'];
            $ranks = $this->fetch_positions_adl_rank(array($symbolResolved), $params);
            $rank = $this->safe_dict($ranks, 0);
            if ($rank === null) {
                throw new NullResponse($this->id . ' fetchPositionsADLRank() could not find a rank for ' . $symbolResolved);
            } else {
                return $rank;
            }
        } else {
            throw new NotSupported($this->id . ' fetchPositionsADLRank() is not supported yet');
        }
    }

    public function set_take_profit_and_stop_loss_params(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $takeProfit = null, ?float $stopLoss = null, $params = array()) {
        if (($takeProfit === null) && ($stopLoss === null)) {
            throw new ArgumentsRequired($this->id . ' createOrderWithTakeProfitAndStopLoss() requires either a takeProfit or stopLoss argument');
        }
        $takeProfitType = $this->safe_string($params, 'takeProfitType');
        $takeProfitPriceType = $this->safe_string($params, 'takeProfitPriceType');
        $takeProfitLimitPrice = $this->safe_string($params, 'takeProfitLimitPrice');
        $takeProfitAmount = $this->safe_string($params, 'takeProfitAmount');
        $stopLossType = $this->safe_string($params, 'stopLossType');
        $stopLossPriceType = $this->safe_string($params, 'stopLossPriceType');
        $stopLossLimitPrice = $this->safe_string($params, 'stopLossLimitPrice');
        $stopLossAmount = $this->safe_string($params, 'stopLossAmount');
        if ($takeProfit !== null) {
            $takeProfitRequest = array(
                'triggerPrice' => $takeProfit,
            );
            if ($takeProfitType !== null) {
                $takeProfitRequest['type'] = $takeProfitType;
            }
            if ($takeProfitPriceType !== null) {
                $takeProfitRequest['priceType'] = $takeProfitPriceType;
            }
            if ($takeProfitLimitPrice !== null) {
                $takeProfitRequest['price'] = $this->parse_to_numeric($takeProfitLimitPrice);
            }
            if ($takeProfitAmount !== null) {
                $takeProfitRequest['amount'] = $this->parse_to_numeric($takeProfitAmount);
            }
            $params['takeProfit'] = $takeProfitRequest;
        }
        if ($stopLoss !== null) {
            $stopLossRequest = array(
                'triggerPrice' => $stopLoss,
            );
            if ($stopLossType !== null) {
                $stopLossRequest['type'] = $stopLossType;
            }
            if ($stopLossPriceType !== null) {
                $stopLossRequest['priceType'] = $stopLossPriceType;
            }
            if ($stopLossLimitPrice !== null) {
                $stopLossRequest['price'] = $this->parse_to_numeric($stopLossLimitPrice);
            }
            if ($stopLossAmount !== null) {
                $stopLossRequest['amount'] = $this->parse_to_numeric($stopLossAmount);
            }
            $params['stopLoss'] = $stopLossRequest;
        }
        $paramsOmitted = $this->omit($params, array(
            'takeProfitType',
            'takeProfitPriceType',
            'takeProfitLimitPrice',
            'takeProfitAmount',
            'stopLossType',
            'stopLossPriceType',
            'stopLossLimitPrice',
            'stopLossAmount',
        ));
        return $paramsOmitted;
    }

    public function create_spot_orders(array $orders, $params = array()) {
        throw new NotSupported($this->id . ' createSpotOrders() is not supported yet');
    }

    public function create_contract_orders(array $orders, $params = array()) {
        throw new NotSupported($this->id . ' createContractOrders() is not supported yet');
    }

    public function cancel_spot_order(string $id, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' cancelSpotOrder() is not supported yet');
    }

    public function cancel_contract_order(string $id, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' cancelContractOrder() is not supported yet');
    }

    public function cancel_all_spot_orders(?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' cancelAllSpotOrders() is not supported yet');
    }

    public function cancel_all_contract_orders(?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' cancelAllContractOrders() is not supported yet');
    }

    public function cancel_all_orders_after(?int $timeout, $params = array()) {
        throw new NotSupported($this->id . ' cancelAllOrdersAfter() is not supported yet');
    }

    public function cancel_orders_for_symbols(array $orders, $params = array()) {
        throw new NotSupported($this->id . ' cancelOrdersForSymbols() is not supported yet');
    }

    public function fetch_my_liquidations(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchMyLiquidations() is not supported yet');
    }

    public function fetch_liquidations(string $symbol, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchLiquidations() is not supported yet');
    }

    public function fetch_greeks(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' fetchGreeks() is not supported yet');
    }

    public function fetch_all_greeks(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchAllGreeks() is not supported yet');
    }

    public function fetch_option_chain(string $code, $params = array()) {
        throw new NotSupported($this->id . ' fetchOptionChain() is not supported yet');
    }

    public function fetch_option(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' fetchOption() is not supported yet');
    }

    public function fetch_convert_quote(string $fromCode, string $toCode, ?float $amount = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchConvertQuote() is not supported yet');
    }

    public function fetch_deposits_withdrawals(?string $code = null, ?int $since = null, ?int $limit = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchDepositsWithdrawals
         * @description fetch history of deposits and withdrawals
         * @param {string} [code] unified currency code for the currency of the deposit/withdrawals, default is undefined
         * @param {int} [since] timestamp in ms of the earliest deposit/withdrawal, default is undefined
         * @param {int} [limit] max number of deposit/withdrawals to return, default is undefined
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
         */
        throw new NotSupported($this->id . ' fetchDepositsWithdrawals() is not supported yet');
    }

    public function fetch_deposits(?string $code = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchDeposits() is not supported yet');
    }

    public function fetch_withdrawals(?string $code = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchWithdrawals() is not supported yet');
    }

    public function fetch_deposits_ws(?string $code = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchDepositsWs() is not supported yet');
    }

    public function fetch_withdrawals_ws(?string $code = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchWithdrawalsWs() is not supported yet');
    }

    public function fetch_funding_rate_history(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchFundingRateHistory() is not supported yet');
    }

    public function fetch_funding_history(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchFundingHistory() is not supported yet');
    }

    public function parse_last_price(array $price, ?array $market = null) {
        throw new NotSupported($this->id . ' parseLastPrice() is not supported yet');
    }

    public function fetch_deposit_address(string $code, $params = array()) {
        if ($this->has['fetchDepositAddresses'] !== null && $this->has['fetchDepositAddresses'] !== false) {
            $depositAddressesList = $this->fetch_deposit_addresses(array($code), $params);
            $depositAddresses = $this->index_by($depositAddressesList, 'currency');
            if ($this->safe_dict($depositAddresses, $code) === null) {
                throw new InvalidAddress($this->id . ' fetchDepositAddress() could not find a deposit address for ' . $code . ', make sure you have created a corresponding deposit address in your wallet on the exchange website');
            }
            return $this->safe_dict($depositAddresses, $code);
        } elseif ($this->has['fetchDepositAddressesByNetwork'] !== null && $this->has['fetchDepositAddressesByNetwork'] !== false) {
            $network = $this->safe_string($params, 'network');
            $paramsOmitted = $this->omit($params, 'network');
            $addressStructures = $this->fetch_deposit_addresses_by_network($code, $paramsOmitted);
            if ($network !== null) {
                return $this->safe_dict($addressStructures, $network);
            } else {
                $keys = (is_array($addressStructures) ? array_keys($addressStructures) : array());
                $key = $keys[0];
                return $this->safe_dict($addressStructures, $key);
            }
        } else {
            throw new NotSupported($this->id . ' fetchDepositAddress() is not supported yet');
        }
    }

    public function fetch_contract_deposit_address(string $code, $params = array()) {
        throw new NotSupported($this->id . ' fetchContractDepositAddress() is not supported yet');
    }

    public function account(): array {
        return array(
            'free' => null,
            'used' => null,
            'total' => null,
        );
    }

    public function merge_balance_account(array $result, string $code, array $account) {
        /**
         * @ignore
         * merges a per-market (isolated margin) account into a flat code-keyed balance dict, summing string fields when the code recurs across markets
         * @param {array} $result the code-keyed balance dict being built
         * @param {string} $code unified currency code
         * @param {array} $account a balance account with string free/used/total/debt
         * @return {array} result — callers MUST reassign the return value to their own result: PHP arrays are passed by value, so the mutation is not visible through the argument
         */
        if (!(is_array($result) && array_key_exists($code ?? '', $result))) {
            $result[$code] = $account;
            return $result;
        }
        $fields = array('free', 'used', 'total', 'debt');
        $merged = array();
        for ($i = 0; $i < count($fields); $i++) {
            $field = $fields[$i];
            $current = $this->safe_string($result[$code], $field);
            $incoming = $this->safe_string($account, $field);
            if ($current === null) {
                $merged[$field] = $incoming;
            } elseif ($incoming !== null) {
                $merged[$field] = Precise::string_add($current, $incoming);
            }
        }
        $mergedAccount = $this->extend($result[$code], $merged);
        $result[$code] = $mergedAccount;
        return $result;
    }

    public function common_currency_code(string $code) {
        if (!$this->substituteCommonCurrencyCodes) {
            return $code;
        }
        return $this->safe_string($this->commonCurrencies, $code, $code);
    }

    public function currency(?string $code) {
        if ($code === null) {
            throw new ArgumentsRequired($this->id . ' currency() requires a code argument');
        }
        $keys = (is_array($this->currencies) ? array_keys($this->currencies) : array());
        $numCurrencies = count($keys);
        if ($numCurrencies === 0) {
            throw new ExchangeError($this->id . ' currencies not loaded');
        }
        $currencies = $this->currencies;
        $currenciesById = $this->currencies_by_id;
        if (is_array($currencies) && array_key_exists($code ?? '', $currencies)) {
            return $currencies[$code];
        } elseif (($currenciesById !== null) && (is_array($currenciesById) && array_key_exists($code ?? '', $currenciesById))) {
            return $currenciesById[$code];
        }
        throw new ExchangeError($this->id . ' does not have currency code ' . $code);
    }

    public function market(?string $symbol) {
        if ($symbol === null) {
            throw new ArgumentsRequired($this->id . ' market() requires a symbol argument');
        }
        $markets = $this->markets;
        if ($markets === null) {
            throw new ExchangeError($this->id . ' markets not loaded');
        }
        $marketsById = $this->markets_by_id;
        if (is_array($markets) && array_key_exists($symbol ?? '', $markets)) {
            return $markets[$symbol];
        } elseif (($marketsById !== null) && (is_array($marketsById) && array_key_exists($symbol ?? '', $marketsById))) {
            $marketsList = $marketsById[$symbol];
            $defaultType = $this->safe_string_2($this->options, 'defaultType', 'defaultSubType', 'spot');
            for ($i = 0; $i < count($marketsList); $i++) {
                $market = $marketsList[$i];
                if ($this->safe_bool($market, $defaultType, false)) {
                    return $market;
                }
            }
            return $marketsList[0];
        } elseif ((str_ends_with($symbol, '-C')) || (str_ends_with($symbol, '-P')) || (str_starts_with($symbol, 'C-')) || (str_starts_with($symbol, 'P-'))) {
            return $this->create_expired_option_market($symbol);
        }
        throw new BadSymbol($this->id . ' does not have market symbol ' . $symbol);
    }

    public function create_expired_option_market(string $symbol) {
        throw new NotSupported($this->id . ' createExpiredOptionMarket () is not supported yet');
    }

    public function is_leveraged_currency(string $currencyCode, ?bool $checkBaseCoin = false, ?array $existingCurrencies = null) {
        $leverageSuffixes = array(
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
        );
        for ($i = 0; $i < count($leverageSuffixes); $i++) {
            $leverageSuffix = $leverageSuffixes[$i];
            $endsWithSuffix = str_ends_with($currencyCode, $leverageSuffix);
            if ($endsWithSuffix) {
                if (!$checkBaseCoin) {
                    return true;
                } else {
                    // check if base currency is inside dict
                    $baseCurrencyCode = str_replace($leverageSuffix, '', $currencyCode);
                    if (($existingCurrencies !== null) && (is_array($existingCurrencies) && array_key_exists($baseCurrencyCode ?? '', $existingCurrencies))) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    public function cost_to_precision(?string $symbol, mixed $cost) {
        if ($cost === null) {
            return null;
        }
        $market = $this->market($symbol);
        return $this->decimal_to_precision($cost, TRUNCATE, $this->safe_string_2($market['precision'], 'cost', 'price'), $this->precisionMode, $this->paddingMode);
    }

    public function price_to_precision(?string $symbol, mixed $price) {
        if ($price === null) {
            return null;
        }
        $market = $this->market($symbol);
        $marketSymbol = $market['symbol'];
        $precision = $this->safe_dict($market, 'precision', array());
        $result = $this->decimal_to_precision($price, ROUND, $precision['price'], $this->precisionMode, $this->paddingMode);
        if ($result === '0') {
            $pricePrecision = $this->number_to_string($precision['price']);
            if ($pricePrecision === null) {
                throw new BadSymbol($this->id . ' priceToPrecision() market ' . $marketSymbol . ' has no price precision');
            }
            throw new InvalidOrder($this->id . ' price of ' . $marketSymbol . ' must be greater than minimum price precision of ' . $pricePrecision);
        }
        return $result;
    }

    public function amount_to_precision(?string $symbol, mixed $amount) {
        if ($amount === null) {
            return null;
        }
        $market = $this->market($symbol);
        $marketSymbol = $market['symbol'];
        $precision = $this->safe_dict($market, 'precision', array());
        $result = $this->decimal_to_precision($amount, TRUNCATE, $precision['amount'], $this->precisionMode, $this->paddingMode);
        if ($result === '0') {
            $amountPrecision = $this->number_to_string($precision['amount']);
            if ($amountPrecision === null) {
                throw new BadSymbol($this->id . ' amountToPrecision() market ' . $marketSymbol . ' has no amount precision');
            }
            throw new InvalidOrder($this->id . ' amount of ' . $marketSymbol . ' must be greater than minimum amount precision of ' . $amountPrecision);
        }
        return $result;
    }

    public function fee_to_precision(?string $symbol, mixed $fee) {
        if ($fee === null) {
            return null;
        }
        $market = $this->market($symbol);
        $precision = $this->safe_dict($market, 'precision', array());
        return $this->decimal_to_precision($fee, ROUND, $precision['price'], $this->precisionMode, $this->paddingMode);
    }

    public function currency_to_precision(?string $code, mixed $fee, ?string $networkCode = null) {
        if ($code === null) {
            throw new ArgumentsRequired($this->id . ' currencyToPrecision() requires a code argument');
        }
        $currency = $this->currencies[$code];
        $precision = $this->safe_value($currency, 'precision');
        if ($networkCode !== null) {
            $networks = $this->safe_dict($currency, 'networks', array());
            $networkItem = $this->safe_dict($networks, $networkCode, array());
            $precision = $this->safe_value($networkItem, 'precision', $precision);
        }
        if ($precision === null) {
            return $this->force_string($fee);
        } else {
            $roundingMode = $this->safe_integer($this->options, 'currencyToPrecisionRoundingMode', ROUND);
            return $this->decimal_to_precision($fee, $roundingMode, $precision, $this->precisionMode, $this->paddingMode);
        }
    }

    public function force_string(mixed $value) {
        if (!is_string($value)) {
            return $this->number_to_string($value);
        }
        return $value;
    }

    public function is_tick_precision(): bool {
        return $this->precisionMode === TICK_SIZE;
    }

    public function is_significant_precision(): bool {
        return $this->precisionMode === SIGNIFICANT_DIGITS;
    }

    public function safe_number(mixed $obj, int|string|null $key, ?float $defaultNumber = null) {
        $value = $this->safe_string($obj, $key);
        return $this->parse_number($value, $defaultNumber);
    }

    public function safe_number_n(array $obj, array $arr, ?float $defaultNumber = null) {
        $value = $this->safe_string_n($obj, $arr);
        return $this->parse_number($value, $defaultNumber);
    }

    public function parse_precision(?string $precision) {
        /**
         * @ignore
         * @method
         * @param {string} precision The number of digits to the right of the decimal
         * @returns {string} a string number equal to 1e-precision
         */
        if ($precision === null) {
            return null;
        }
        $precisionNumber = intval($precision);
        if ($precisionNumber === null) {
            return null;
        }
        if ($precisionNumber === 0) {
            return '1';
        }
        if ($precisionNumber > 0) {
            $parsedPrecision = '0.';
            for ($i = 0; $i < $precisionNumber - 1; $i++) {
                $parsedPrecision = $parsedPrecision . '0';
            }
            return $parsedPrecision . '1';
        } else {
            $parsedPrecision = '1';
            for ($i = 0; $i < -1 - $precisionNumber; $i++) {
                $parsedPrecision = $parsedPrecision . '0';
            }
            return $parsedPrecision . '0';
        }
    }

    public function integer_precision_to_amount(?string $precision) {
        /**
         * @ignore
         * @method
         * @description handles positive & negative numbers too. parsePrecision() does not handle negative numbers, but this method handles
         * @param {string} precision The number of digits to the right of the decimal
         * @returns {string} a string number equal to 1e-precision
         */
        if ($precision === null) {
            return null;
        }
        if (Precise::string_ge($precision, '0')) {
            return $this->parse_precision($precision);
        } else {
            $positivePrecisionString = Precise::string_abs($precision);
            if ($positivePrecisionString === null) {
                return null;
            }
            $positivePrecision = intval($positivePrecisionString);
            if ($positivePrecision === null) {
                return null;
            }
            $parsedPrecision = '1';
            for ($i = 0; $i < $positivePrecision - 1; $i++) {
                $parsedPrecision = $parsedPrecision . '0';
            }
            return $parsedPrecision . '0';
        }
    }

    public function load_time_difference($params = array()) {
        $serverTime = $this->fetch_time($params);
        $after = $this->milliseconds();
        if ($serverTime === null) {
            throw new ExchangeError($this->id . ' loadTimeDifference() missing serverTime');
        }
        $this->options['timeDifference'] = $after - $serverTime;
        return $this->parse_to_int($this->options['timeDifference']);
    }

    public function implode_hostname(string $url) {
        return $this->implode_params($url, array(
            'hostname' => $this->hostname,
        ));
    }

    public function fetch_market_leverage_tiers(string $symbol, $params = array()) {
        if ($this->has['fetchLeverageTiers'] !== null && $this->has['fetchLeverageTiers'] !== false) {
            $market = $this->market($symbol);
            if (!$market['contract']) {
                throw new BadSymbol($this->id . ' fetchMarketLeverageTiers() supports contract markets only');
            }
            $tiers = $this->fetch_leverage_tiers(array($symbol));
            $marketTiers = $this->safe_list($tiers, $symbol);
            return $marketTiers;
        } else {
            throw new NotSupported($this->id . ' fetchMarketLeverageTiers() is not supported yet');
        }
    }

    public function create_sub_account(string $name, $params = array()) {
        throw new NotSupported($this->id . ' createSubAccount() is not supported yet');
    }

    public function safe_currency_code(?string $currencyId, ?array $currency = null) {
        // Code-only lookups do not need a full currency structure on a cache miss.
        if ($currencyId === null) {
            return $this->safe_string($currency, 'code');
        }
        if ($this->currencies_by_id !== null) {
            $cached = $this->safe_dict($this->currencies_by_id, $currencyId);
            if ($cached !== null) {
                return $this->safe_string($cached, 'code');
            }
        }
        $code = $this->common_currency_code(strtoupper($currencyId));
        return ($code === '') ? null : $code;
    }

    public function filter_by_symbol_since_limit(mixed $array, ?string $symbol = null, ?int $since = null, ?int $limit = null, bool $tail = false) {
        return $this->filter_by_value_since_limit($array, 'symbol', $symbol, $since, $limit, 'timestamp', $tail);
    }

    public function filter_by_currency_since_limit(mixed $array, ?string $code = null, ?int $since = null, ?int $limit = null, bool $tail = false) {
        return $this->filter_by_value_since_limit($array, 'currency', $code, $since, $limit, 'timestamp', $tail);
    }

    public function filter_by_symbols_since_limit(mixed $array, ?array $symbols = null, ?int $since = null, ?int $limit = null, bool $tail = false) {
        $result = $this->filter_by_array($array, 'symbol', $symbols, false);
        return $this->filter_by_since_limit($result, $since, $limit, 'timestamp', $tail);
    }

    public function parse_last_prices(mixed $pricesData, ?array $symbols = null, $params = array()) {
        //
        // the value of tickers is either a dict or a list
        //
        // dict
        //
        //     {
        //         'marketId1': { ... },
        //         'marketId2': { ... },
        //         ...
        //     }
        //
        // list
        //
        //     [
        //         { 'market': 'marketId1', ... },
        //         { 'market': 'marketId2', ... },
        //         ...
        //     ]
        //
        if (gettype($pricesData) === 'array' && array_is_list($pricesData)) {
            return $this->parse_last_prices_list($pricesData, $symbols, $params);
        }
        return $this->parse_last_prices_dict($pricesData, $symbols, $params);
    }

    public function parse_last_prices_list(array $pricesData, ?array $symbols = null, $params = array()) {
        $results = array();
        for ($i = 0; $i < count($pricesData); $i++) {
            $results[] = $this->extend($this->parse_last_price($this->extend(array(), $pricesData[$i])), $params);
        }
        return $this->index_by($this->filter_by_array($results, 'symbol', $this->market_symbols($symbols), false), 'symbol');
    }

    public function parse_last_prices_dict(array $pricesData, ?array $symbols = null, $params = array()) {
        $results = array();
        $pricesDict = $this->extend(array(), $pricesData);
        $marketIds = (is_array($pricesDict) ? array_keys($pricesDict) : array());
        for ($i = 0; $i < count($marketIds); $i++) {
            $marketId = $marketIds[$i];
            $market = $this->safe_market($marketId);
            $results[] = $this->extend($this->parse_last_price($this->extend(array(), $pricesDict[$marketId]), $market), $params);
        }
        return $this->index_by($this->filter_by_array($results, 'symbol', $this->market_symbols($symbols), false), 'symbol');
    }

    public function parse_tickers(mixed $tickers, ?array $symbols = null, $params = array()) {
        //
        // the value of tickers is either a dict or a list
        //
        //
        // dict
        //
        //     {
        //         'marketId1': { ... },
        //         'marketId2': { ... },
        //         'marketId3': { ... },
        //         ...
        //     }
        //
        // list
        //
        //     [
        //         { 'market': 'marketId1', ... },
        //         { 'market': 'marketId2', ... },
        //         { 'market': 'marketId3', ... },
        //         ...
        //     ]
        //
        if (gettype($tickers) === 'array' && array_is_list($tickers)) {
            return $this->parse_tickers_list($tickers, $symbols, $params);
        }
        return $this->parse_tickers_dict($tickers, $symbols, $params);
    }

    public function parse_tickers_list(array $tickers, ?array $symbols = null, $params = array()) {
        $results = array();
        $tickersArray = $this->to_array($tickers);
        for ($i = 0; $i < count($tickersArray); $i++) {
            $ticker = $this->extend($this->parse_ticker($this->safe_dict($tickersArray, $i, array())), $params);
            $results[] = $ticker;
        }
        return $this->filter_by_array_tickers($results, 'symbol', $this->market_symbols($symbols));
    }

    public function parse_tickers_dict(array $tickers, ?array $symbols = null, $params = array()) {
        $results = array();
        $tickersDict = $this->extend(array(), $tickers);
        $marketIds = (is_array($tickersDict) ? array_keys($tickersDict) : array());
        for ($i = 0; $i < count($marketIds); $i++) {
            $marketId = $marketIds[$i];
            $market = $this->safe_market($marketId);
            $rawTicker = $this->safe_dict($tickersDict, $marketId, array());
            $ticker = $this->extend($this->parse_ticker($rawTicker, $market), $params);
            $results[] = $ticker;
        }
        return $this->filter_by_array_tickers($results, 'symbol', $this->market_symbols($symbols));
    }

    public function parse_deposit_addresses(array $addresses, ?array $codes = null, bool $indexed = true, $params = array()) {
        $result = array();
        for ($i = 0; $i < count($addresses); $i++) {
            $address = $this->extend($this->parse_deposit_address($this->safe_dict($addresses, $i, array())), $params);
            if (($codes === null) || (in_array($this->safe_string($address, 'currency'), $codes, true))) {
                $result[] = $address;
            }
        }
        if ($indexed) {
            $result = $this->to_array($this->filter_by_array($result, 'currency', null, $indexed));
        }
        return $result;
    }

    public function parse_borrow_interests(array $response, ?array $market = null) {
        $interests = array();
        for ($i = 0; $i < count($response); $i++) {
            $row = $this->safe_dict($response, $i, array());
            $interests[] = $this->parse_borrow_interest($row, $market);
        }
        return $interests;
    }

    public function parse_borrow_rate(mixed $info, ?array $currency = null) {
        throw new NotSupported($this->id . ' parseBorrowRate() is not supported yet');
    }

    public function parse_borrow_rate_history(mixed $response, ?string $code, ?int $since, ?int $limit) {
        $result = array();
        for ($i = 0; $i < count($response); $i++) {
            $result[] = $this->parse_borrow_rate($this->safe_dict($response, $i));
        }
        $sorted = $this->sort_by($result, 'timestamp');
        return $this->filter_by_currency_since_limit($sorted, $code, $since, $limit);
    }

    public function parse_isolated_borrow_rates(array $info) {
        $result = array();
        for ($i = 0; $i < count($info); $i++) {
            $item = $this->safe_dict($info, $i, array());
            $borrowRate = $this->parse_isolated_borrow_rate($item);
            $symbol = $this->safe_string($borrowRate, 'symbol');
            $result[$symbol] = $borrowRate;
        }
        return $result;
    }

    public function parse_funding_rate_histories(array $response, ?array $market = null, ?int $since = null, ?int $limit = null) {
        $rates = array();
        for ($i = 0; $i < count($response); $i++) {
            $rates[] = $this->parse_funding_rate_history($response[$i], $market);
        }
        $sorted = $this->sort_by($rates, 'timestamp');
        $symbol = $this->safe_string($market, 'symbol');
        return $this->filter_by_symbol_since_limit($sorted, $symbol, $since, $limit);
    }

    public function safe_symbol(?string $marketId, ?array $market = null, ?string $delimiter = null, ?string $marketType = null) {
        $marketResolved = $this->safe_market($marketId, $market, $delimiter, $marketType);
        return $marketResolved['symbol'];
    }

    public function parse_funding_rate(?array $contract, ?array $market = null) {
        throw new NotSupported($this->id . ' parseFundingRate() is not supported yet');
    }

    public function parse_funding_rates(array $response, ?array $symbols = null) {
        $fundingRates = array();
        for ($i = 0; $i < count($response); $i++) {
            $parsed = $this->parse_funding_rate($this->safe_dict($response, $i, array()));
            $symbol = $parsed['symbol'];
            if ($symbol !== null) {
                $fundingRates[$symbol] = $parsed;
            }
        }
        return $this->index_by($this->filter_by_array($fundingRates, 'symbol', $symbols, false), 'symbol');
    }

    public function parse_long_short_ratio(array $info, ?array $market = null) {
        throw new NotSupported($this->id . ' parseLongShortRatio() is not supported yet');
    }

    public function parse_long_short_ratio_history(array $response, ?array $market = null, ?int $since = null, ?int $limit = null) {
        $rates = array();
        for ($i = 0; $i < count($response); $i++) {
            $rates[] = $this->parse_long_short_ratio($this->extend(array(), $response[$i]), $market);
        }
        $sorted = $this->sort_by($rates, 'timestamp');
        $symbol = $this->safe_string($market, 'symbol');
        return $this->filter_by_symbol_since_limit($sorted, $symbol, $since, $limit);
    }

    public function handle_trigger_prices_and_params(?string $symbol, array $params, bool $omitParams = true) {
        //
        $triggerPrice = $this->safe_number_2($params, 'triggerPrice', 'stopPrice');
        $triggerPriceStr = null;
        $stopLossPrice = $this->safe_number($params, 'stopLossPrice');
        $stopLossPriceStr = null;
        $takeProfitPrice = $this->safe_number($params, 'takeProfitPrice');
        $takeProfitPriceStr = null;
        //
        $keysToOmit = array();
        if ($triggerPrice !== null) {
            if ($omitParams) {
                $keysToOmit[] = 'triggerPrice';
                $keysToOmit[] = 'stopPrice';
            }
            $triggerPriceStr = $this->price_to_precision($symbol, $triggerPrice);
        }
        if ($stopLossPrice !== null) {
            if ($omitParams) {
                $keysToOmit[] = 'stopLossPrice';
            }
            $stopLossPriceStr = $this->price_to_precision($symbol, $stopLossPrice);
        }
        if ($takeProfitPrice !== null) {
            if ($omitParams) {
                $keysToOmit[] = 'takeProfitPrice';
            }
            $takeProfitPriceStr = $this->price_to_precision($symbol, $takeProfitPrice);
        }
        $keysToOmitLength = count($keysToOmit);
        $paramsOmitted = ($keysToOmitLength > 0) ? $this->omit($params, $keysToOmit) : $params;
        return array($triggerPriceStr, $stopLossPriceStr, $takeProfitPriceStr, $paramsOmitted);
    }

    public function handle_trigger_direction_and_params(array $params, ?string $exchangeSpecificKey = null, ?bool $allowEmpty = false) {
        /**
         * @ignore
         * @method
         * @returns {[string, object]} the trigger-direction value and omited params
         */
        $triggerDirection = $this->safe_string($params, 'triggerDirection');
        $exchangeSpecificDefined = ($exchangeSpecificKey !== null) && (is_array($params) && array_key_exists($exchangeSpecificKey ?? '', $params));
        $paramsOmitted = ($triggerDirection !== null) ? $this->omit($params, 'triggerDirection') : $params;
        // throw exception if:
        // A) if provided value is not unified (support old "up/down" strings too)
        // B) if exchange specific "trigger direction key" (eg. "stopPriceSide") was not provided
        if (!in_array($triggerDirection, array('ascending', 'descending', 'up', 'down', 'above', 'below'), true) && !$exchangeSpecificDefined && !$allowEmpty) {
            throw new ArgumentsRequired($this->id . ' createOrder() : trigger orders require params["triggerDirection"] to be either "ascending" or "descending"');
        }
        // if old format was provided, overwrite to new
        if ($triggerDirection === 'up' || $triggerDirection === 'above') {
            $triggerDirection = 'ascending';
        } elseif ($triggerDirection === 'down' || $triggerDirection === 'below') {
            $triggerDirection = 'descending';
        }
        return array($triggerDirection, $paramsOmitted);
    }

    public function handle_trigger_and_params(array $params) {
        $isTrigger = $this->safe_bool_2($params, 'trigger', 'stop');
        $paramsOmitted = ($isTrigger === true) ? $this->omit($params, array('trigger', 'stop')) : $params;
        return array($isTrigger, $paramsOmitted);
    }

    public function is_trigger_order(array $params) {
        // for backwards compatibility
        return $this->handle_trigger_and_params($params);
    }

    public function is_post_only(bool $isMarketOrder, bool $exchangeSpecificParam, $params = array()) {
        /**
         * @ignore
         * @method
         * @param {string} type Order type
         * @param {boolean} exchangeSpecificParam exchange specific postOnly
         * @param {object} [params] exchange specific params
         * @returns {boolean} true if a post only order, false otherwise
         */
        $timeInForce = $this->safe_string_upper($params, 'timeInForce');
        // we assume timeInForce is uppercase from safeStringUpper (params, 'timeInForce')
        $ioc = $timeInForce === 'IOC';
        $fok = $timeInForce === 'FOK';
        $timeInForcePostOnly = $timeInForce === 'PO';
        $postOnly = $this->safe_bool_2($params, 'postOnly', 'post_only', false) || $timeInForcePostOnly || $exchangeSpecificParam;
        if ($postOnly) {
            if ($ioc || $fok) {
                throw new InvalidOrder($this->id . ' postOnly orders cannot have timeInForce equal to ' . $timeInForce);
            } elseif ($isMarketOrder) {
                throw new InvalidOrder($this->id . ' market orders cannot be postOnly');
            } else {
                return true;
            }
        } else {
            return false;
        }
    }

    public function handle_post_only(bool $isMarketOrder, bool $exchangeSpecificPostOnlyOption, $params = array()) {
        /**
         * @ignore
         * @method
         * @param {string} type Order type
         * @param {boolean} exchangeSpecificBoolean exchange specific postOnly
         * @param {object} [params] exchange specific params
         * @returns {Array}
         */
        $timeInForce = $this->safe_string_upper($params, 'timeInForce');
        $ioc = $timeInForce === 'IOC';
        $fok = $timeInForce === 'FOK';
        $po = $timeInForce === 'PO';
        $postOnly = $this->safe_bool($params, 'postOnly', false) || $po || $exchangeSpecificPostOnlyOption;
        if ($postOnly) {
            if ($ioc || $fok) {
                throw new InvalidOrder($this->id . ' postOnly orders cannot have timeInForce equal to ' . $timeInForce);
            } elseif ($isMarketOrder) {
                throw new InvalidOrder($this->id . ' market orders cannot be postOnly');
            } else {
                $keysToOmit = array();
                if ($po) {
                    $keysToOmit = array('timeInForce', 'postOnly');
                } else {
                    $keysToOmit = array('postOnly');
                }
                $paramsOmitted = $this->omit($params, $keysToOmit);
                return array(true, $paramsOmitted);
            }
        }
        return array(false, $params);
    }

    public function fetch_last_prices(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchLastPrices() is not supported yet');
    }

    public function fetch_trading_fees($params = array()) {
        throw new NotSupported($this->id . ' fetchTradingFees() is not supported yet');
    }

    public function fetch_trading_fees_ws($params = array()) {
        throw new NotSupported($this->id . ' fetchTradingFeesWs() is not supported yet');
    }

    public function fetch_convert_currencies($params = array()) {
        throw new NotSupported($this->id . ' fetchConvertCurrencies() is not supported yet');
    }

    public function parse_open_interest(?array $interest, ?array $market = null) {
        throw new NotSupported($this->id . ' parseOpenInterest () is not supported yet');
    }

    public function parse_open_interests(array $response, ?array $symbols = null) {
        $result = array();
        for ($i = 0; $i < count($response); $i++) {
            $parsed = $this->parse_open_interest($response[$i]);
            $symbol = $this->safe_string($parsed, 'symbol');
            if ($symbol !== null) {
                $result[$symbol] = $parsed;
            }
        }
        return $this->index_by($this->filter_by_array($result, 'symbol', $symbols, false), 'symbol');
    }

    public function parse_open_interests_history(mixed $response, ?array $market = null, ?int $since = null, ?int $limit = null) {
        $interests = array();
        for ($i = 0; $i < count($response); $i++) {
            $interests[] = $this->parse_open_interest($response[$i], $market);
        }
        $sorted = $this->sort_by($interests, 'timestamp');
        $symbol = $this->safe_string($market, 'symbol');
        return $this->filter_by_symbol_since_limit($sorted, $symbol, $since, $limit);
    }

    public function fetch_funding_rate(string $symbol, $params = array()) {
        if ($this->has['fetchFundingRates'] !== null && $this->has['fetchFundingRates'] !== false) {
            $this->load_markets();
            $market = $this->market($symbol);
            $symbolResolved = $market['symbol'];
            if (!$market['contract']) {
                throw new BadSymbol($this->id . ' fetchFundingRate() supports contract markets only');
            }
            $rates = $this->fetch_funding_rates(array($symbolResolved), $params);
            $rate = $this->safe_dict($rates, $symbolResolved);
            if ($rate === null) {
                throw new NullResponse($this->id . ' fetchFundingRate () returned no data for ' . $symbolResolved);
            } else {
                return $rate;
            }
        } else {
            throw new NotSupported($this->id . ' fetchFundingRate () is not supported yet');
        }
    }

    public function fetch_funding_interval(string $symbol, $params = array()) {
        if ($this->has['fetchFundingIntervals'] !== null && $this->has['fetchFundingIntervals'] !== false) {
            $this->load_markets();
            $market = $this->market($symbol);
            $symbolResolved = $market['symbol'];
            if (!$market['contract']) {
                throw new BadSymbol($this->id . ' fetchFundingInterval() supports contract markets only');
            }
            $rates = $this->fetch_funding_intervals(array($symbolResolved), $params);
            $rate = $this->safe_dict($rates, $symbolResolved);
            if ($rate === null) {
                throw new NullResponse($this->id . ' fetchFundingInterval() returned no data for ' . $symbolResolved);
            } else {
                return $rate;
            }
        } else {
            throw new NotSupported($this->id . ' fetchFundingInterval() is not supported yet');
        }
    }

    public function fetch_mark_ohlcv(string $symbol, string $timeframe = '1m', ?int $since = null, ?int $limit = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchMarkOHLCV
         * @description fetches historical mark price candlestick data containing the open, high, low, and close price of a market
         * @param {string} symbol unified symbol of the market to fetch OHLCV data for
         * @param {string} timeframe the length of time each candle represents
         * @param {int} [since] timestamp in ms of the earliest candle to fetch
         * @param {int} [limit] the maximum amount of candles to fetch
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {float[][]} A list of candles ordered as timestamp, open, high, low, close, undefined
         */
        if ($this->has['fetchMarkOHLCV'] !== null && $this->has['fetchMarkOHLCV'] !== false) {
            $request = array(
                'price' => 'mark',
            );
            return $this->fetch_ohlcv($symbol, $timeframe, $since, $limit, $this->extend($request, $params));
        } else {
            throw new NotSupported($this->id . ' fetchMarkOHLCV () is not supported yet');
        }
    }

    public function fetch_index_ohlcv(string $symbol, string $timeframe = '1m', ?int $since = null, ?int $limit = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchIndexOHLCV
         * @description fetches historical index price candlestick data containing the open, high, low, and close price of a market
         * @param {string} symbol unified symbol of the market to fetch OHLCV data for
         * @param {string} timeframe the length of time each candle represents
         * @param {int} [since] timestamp in ms of the earliest candle to fetch
         * @param {int} [limit] the maximum amount of candles to fetch
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {} A list of candles ordered as timestamp, open, high, low, close, undefined
         */
        if ($this->has['fetchIndexOHLCV'] !== null && $this->has['fetchIndexOHLCV'] !== false) {
            $request = array(
                'price' => 'index',
            );
            return $this->fetch_ohlcv($symbol, $timeframe, $since, $limit, $this->extend($request, $params));
        } else {
            throw new NotSupported($this->id . ' fetchIndexOHLCV () is not supported yet');
        }
    }

    public function fetch_premium_index_ohlcv(string $symbol, string $timeframe = '1m', ?int $since = null, ?int $limit = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchPremiumIndexOHLCV
         * @description fetches historical premium index price candlestick data containing the open, high, low, and close price of a market
         * @param {string} symbol unified symbol of the market to fetch OHLCV data for
         * @param {string} timeframe the length of time each candle represents
         * @param {int} [since] timestamp in ms of the earliest candle to fetch
         * @param {int} [limit] the maximum amount of candles to fetch
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {float[][]} A list of candles ordered as timestamp, open, high, low, close, undefined
         */
        if ($this->has['fetchPremiumIndexOHLCV'] !== null && $this->has['fetchPremiumIndexOHLCV'] !== false) {
            $request = array(
                'price' => 'premiumIndex',
            );
            return $this->fetch_ohlcv($symbol, $timeframe, $since, $limit, $this->extend($request, $params));
        } else {
            throw new NotSupported($this->id . ' fetchPremiumIndexOHLCV () is not supported yet');
        }
    }

    public function handle_time_in_force($params = array()) {
        /**
         * @ignore
         * @method
         * Must add timeInForce to this.options to use this method
         * @returns {string} returns the exchange specific value for timeInForce
         */
        $timeInForce = $this->safe_string_upper($params, 'timeInForce'); // supported values GTC, IOC, PO
        if ($timeInForce !== null) {
            $exchangeValue = $this->safe_string($this->options['timeInForce'], $timeInForce);
            if ($exchangeValue === null) {
                throw new ExchangeError($this->id . ' does not support timeInForce "' . $timeInForce . '"');
            }
            return $exchangeValue;
        }
        return null;
    }

    public function convert_type_to_account(string $account) {
        /**
         * @ignore
         * @method
         * Must add accountsByType to this.options to use this method
         * @param {string} account key for account name in this.options['accountsByType']
         * @returns the exchange specific account name or the isolated margin id for transfers
         */
        $accountsByType = $this->safe_dict($this->options, 'accountsByType', array());
        $lowercaseAccount = strtolower($account);
        if (is_array($accountsByType) && array_key_exists($lowercaseAccount ?? '', $accountsByType)) {
            return $this->safe_string($accountsByType, $lowercaseAccount, $account);
        }
        $markets = $this->markets;
        $marketsById = $this->markets_by_id;
        if ((($markets !== null) && (is_array($markets) && array_key_exists($account ?? '', $markets))) || (($marketsById !== null) && (is_array($marketsById) && array_key_exists($account ?? '', $marketsById)))) {
            $market = $this->market($account);
            return $this->safe_string($market, 'id', $account);
        } else {
            return $account;
        }
    }

    public function check_required_argument(string $methodName, mixed $argument, string $argumentName, array $options = array()) {
        /**
         * @ignore
         * @method
         * @param {string} methodName the name of the method that the argument is being checked for
         * @param {string} argument the argument's actual value provided
         * @param {string} argumentName the name of the argument being checked (for logging purposes)
         * @param {string[]} options a list of options that the argument can be
         * @returns {undefined}
         */
        $optionsLength = count($options);
        if (($argument === null) || (($optionsLength > 0) && (!(in_array($argument, $options, true))))) {
            $messageOptions = implode(', ', $options);
            $message = $this->id . ' ' . $methodName . '() requires a ' . $argumentName . ' argument';
            if ($messageOptions !== '') {
                $message .= ', one of ' . '(' . $messageOptions . ')';
            }
            throw new ArgumentsRequired($message);
        }
    }

    public function check_required_margin_argument(string $methodName, ?string $symbol, string $marginMode) {
        /**
         * @ignore
         * @method
         * @param {string} symbol unified symbol of the market
         * @param {string} methodName name of the method that requires a symbol
         * @param {string} marginMode is either 'isolated' or 'cross'
         */
        if (($marginMode === 'isolated') && ($symbol === null)) {
            throw new ArgumentsRequired($this->id . ' ' . $methodName . '() requires a symbol argument for isolated margin');
        } elseif (($marginMode === 'cross') && ($symbol !== null)) {
            throw new ArgumentsRequired($this->id . ' ' . $methodName . '() cannot have a symbol argument for cross margin');
        }
    }

    public function parse_deposit_withdraw_fees(mixed $response, ?array $codes = null, ?string $currencyIdKey = null) {
        /**
         * @ignore
         * @method
         * @param {object[]|object} response unparsed response from the exchange
         * @param {string[]|undefined} codes the unified currency codes to fetch transactions fees for, returns all currencies when undefined
         * @param {str} currencyIdKey *should only be undefined when response is a dictionary* the object key that corresponds to the currency id
         * @returns {object} objects with withdraw and deposit fees, indexed by currency codes
         */
        $depositWithdrawFees = array();
        if (gettype($response) === 'array' && array_is_list($response)) {
            $feeRows = $response;
            for ($i = 0; $i < count($feeRows); $i++) {
                $dictionary = $feeRows[$i];
                $currencyId = null;
                if ($currencyIdKey !== null) {
                    $currencyId = $this->safe_string($dictionary, $currencyIdKey);
                }
                $currency = $this->safe_currency($currencyId);
                $code = $this->safe_string($currency, 'code');
                if (($codes === null) || (in_array($code, $codes, true))) {
                    $depositWithdrawFees[$code] = $this->parse_deposit_withdraw_fee($dictionary, $currency);
                }
            }
            return $depositWithdrawFees;
        }
        $dictResponse = $this->extend(array(), $response);
        $keys = (is_array($dictResponse) ? array_keys($dictResponse) : array());
        for ($i = 0; $i < count($keys); $i++) {
            $currencyId = $keys[$i];
            $currency = $this->safe_currency($currencyId);
            $code = $this->safe_string($currency, 'code');
            if (($codes === null) || (in_array($code, $codes, true))) {
                $depositWithdrawFees[$code] = $this->parse_deposit_withdraw_fee($dictResponse[$currencyId], $currency);
            }
        }
        return $depositWithdrawFees;
    }

    public function parse_deposit_withdraw_fee(?array $fee, ?array $currency = null) {
        throw new NotSupported($this->id . ' parseDepositWithdrawFee() is not supported yet');
    }

    public function deposit_withdraw_fee(?array $info) {
        return array(
            'info' => $info,
            'withdraw' => array(
                'fee' => null,
                'percentage' => null,
            ),
            'deposit' => array(
                'fee' => null,
                'percentage' => null,
            ),
            'networks' => array(),
        );
    }

    public function assign_default_deposit_withdraw_fees(array $fee, ?array $currency = null) {
        /**
         * @ignore
         * @method
         * @description Takes a depositWithdrawFee structure and assigns the default values for withdraw and deposit
         * @param {object} fee A deposit withdraw fee structure
         * @param {object} currency A currency structure, the response from this.currency ()
         * @returns {object} A deposit withdraw fee structure
         */
        $feeDict = $this->extend(array(), $fee);
        $feeNetworks = $this->extend(array(), $feeDict['networks']);
        $networkKeys = (is_array($feeNetworks) ? array_keys($feeNetworks) : array());
        $numNetworks = count($networkKeys);
        $currencyCode = $this->safe_string($currency, 'code');
        for ($i = 0; $i < $numNetworks; $i++) {
            $network = $networkKeys[$i];
            if (($numNetworks === 1) || ($network === $currencyCode)) {
                $networkFee = $this->safe_dict($feeNetworks, $network, array());
                $fee['withdraw'] = $networkFee['withdraw'];
                $fee['deposit'] = $networkFee['deposit'];
            }
        }
        return $fee;
    }

    public function parse_income(array $info, ?array $market = null) {
        throw new NotSupported($this->id . ' parseIncome () is not supported yet');
    }

    public function parse_incomes(array $incomes, ?array $market = null, ?int $since = null, ?int $limit = null) {
        /**
         * @ignore
         * @method
         * @description parses funding fee info from exchange response
         * @param {object[]} incomes each item describes once instance of currency being received or paid
         * @param {object} market ccxt market
         * @param {int} [since] when defined, the response items are filtered to only include items after this timestamp
         * @param {int} [limit] limits the number of items in the response
         * @returns {object[]} an array of [funding history structures]{@link https://docs.ccxt.com/?id=funding-history-structure}
         */
        $result = array();
        for ($i = 0; $i < count($incomes); $i++) {
            $result[] = $this->parse_income($this->extend(array(), $incomes[$i]), $market);
        }
        $sorted = $this->sort_by($result, 'timestamp');
        $symbol = $this->safe_string($market, 'symbol');
        return $this->filter_by_symbol_since_limit($sorted, $symbol, $since, $limit);
    }

    public function get_market_from_symbols(?array $symbols = null) {
        /**
         * @param {string[]|undefined} symbols list of unified symbols (first element selects the market)
         * @returns {MarketInterface|undefined} market structure for the first symbol, or undefined if symbols is undefined
         * Overloads: non-null `string[]` input yields `MarketInterface`; optional input yields `Market`.
         */
        if ($symbols === null) {
            return null;
        }
        $firstMarket = $this->safe_string($symbols, 0);
        if ($firstMarket === null) {
            // an empty symbols list must behave like an undefined one,
            // this.market (undefined) would throw an unreadable error
            return null;
        }
        $market = $this->market($firstMarket);
        return $market;
    }

    public function parse_ws_ohlcvs(mixed $ohlcvs, ?array $market = null, string $timeframe = '1m', ?int $since = null, ?int $limit = null) {
        $results = array();
        for ($i = 0; $i < count($ohlcvs); $i++) {
            $results[] = $this->parse_ws_ohlcv($ohlcvs[$i], $market);
        }
        return $results;
    }

    public function fetch_transactions(?string $code = null, ?int $since = null, ?int $limit = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchTransactions
         * @deprecated
         * @description *DEPRECATED* use fetchDepositsWithdrawals instead
         * @param {string} code unified currency code for the currency of the deposit/withdrawals, default is undefined
         * @param {int} [since] timestamp in ms of the earliest deposit/withdrawal, default is undefined
         * @param {int} [limit] max number of deposit/withdrawals to return, default is undefined
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
         */
        if ($this->has['fetchDepositsWithdrawals'] !== null && $this->has['fetchDepositsWithdrawals'] !== false) {
            return $this->fetch_deposits_withdrawals($code, $since, $limit, $params);
        } else {
            throw new NotSupported($this->id . ' fetchTransactions () is not supported yet');
        }
    }

    public function filter_by_array_positions(mixed $objects, string $key, mixed $values = null) {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a list of positions
         */
        return $this->to_array($this->filter_by_array($objects, $key, $values, false));
    }

    public function filter_by_array_tickers(mixed $objects, string $key, mixed $values = null) {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a dictionary of tickers
         */
        return $this->index_by($this->filter_by_array($objects, $key, $values, false), $key);
    }

    public function filter_by_array_adl_ranks(mixed $objects, string $key, ?array $values = null) {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a list of ADL Ranks
         */
        return $this->to_array($this->filter_by_array($objects, $key, $values, false));
    }

    public function create_ohlcv_object(string $symbol, string $timeframe, array $data) {
        $res = array();
        $inner = array();
        $inner[$timeframe] = $data;
        $res[$symbol] = $inner;
        return $res;
    }

    public function handle_max_entries_per_request_and_params(string $method, ?int $maxEntriesPerRequest = null, $params = array()) {
        // the option wins, then the argument, then 1000; the default goes through the integer reader so every port gets an integer
        $maxEntriesPerRequestDefault = ($maxEntriesPerRequest === null) ? 1000 : $maxEntriesPerRequest;
        list($maxEntriesPerRequestResolved, $paramsMaxEntriesPerRequest) = $this->handle_option_integer_and_params($params, $method, 'maxEntriesPerRequest', $maxEntriesPerRequestDefault);
        return array($maxEntriesPerRequestResolved, $paramsMaxEntriesPerRequest);
    }

    public function fetch_paginated_call_dynamic(string $method, ?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array(), ?int $maxEntriesPerRequest = null, bool $removeRepeated = true) {
        list($maxCallsPaginationCalls, $paramsPaginationCalls) = $this->handle_option_integer_and_params($params, $method, 'paginationCalls', 10);
        list($maxRetriesOption, $paramsMaxRetries) = $this->handle_option_integer_and_params($paramsPaginationCalls, $method, 'maxRetries', 3);
        list($removeRepeatedOption, $paramsRemoveRepeated) = $this->handle_option_bool_and_params($paramsMaxRetries, $method, 'removeRepeated', $removeRepeated);
        list($paginationDirection, $paramsPaginationDirection) = $this->handle_option_string_and_params($paramsRemoveRepeated, $method, 'paginationDirection', 'backward');
        $paginationTimestamp = null;
        $result = array();
        $errors = 0;
        $until = $this->safe_integer_n($paramsPaginationDirection, array('until', 'untill', 'till')); // do not omit it from params here
        list($maxEntriesPerRequestOption, $paramsMaxEntriesPerRequest) = $this->handle_max_entries_per_request_and_params($method, $maxEntriesPerRequest, $paramsPaginationDirection);
        if ($paginationDirection === 'forward') {
            if ($since === null) {
                throw new ArgumentsRequired($this->id . ' pagination requires a since argument when paginationDirection set to forward');
            }
            $paginationTimestamp = $since;
        }
        $shouldBreak = false;
        for ($i = 0; $i < $maxCallsPaginationCalls; $i++) {
            try {
                if ($paginationDirection === 'backward') {
                    // do it backwards, starting from the last
                    // UNTIL filtering is required in order to work
                    if ($paginationTimestamp !== null) {
                        $paramsMaxEntriesPerRequest['until'] = $paginationTimestamp - 1;
                    }
                    $response = $this->$method($symbol, null, $maxEntriesPerRequestOption, $paramsMaxEntriesPerRequest);
                    $responseLength = count($response);
                    if ($this->verbose) {
                        $backwardMessage = 'Dynamic pagination call ' . ((string) ($i + 1)) . ' method ' . $method . ' response length ' . ((string) $responseLength);
                        if ($paginationTimestamp !== null) {
                            $backwardMessage .= ' timestamp ' . $this->number_to_string($paginationTimestamp);
                        }
                        $this->log($backwardMessage);
                    }
                    if ($responseLength === 0) {
                        $shouldBreak = true;
                        break;
                    }
                    $errors = 0;
                    $result = array_merge($result, $response);
                    $firstElement = $this->safe_dict($response, 0);
                    $paginationTimestamp = $this->safe_integer_2($firstElement, 'timestamp', 0);
                    if ($paginationTimestamp === null) {
                        $shouldBreak = true;
                        break;
                    }
                    if (($since !== null) && ($paginationTimestamp <= $since)) {
                        $shouldBreak = true;
                        break;
                    }
                } else {
                    // do it forwards, starting from the since
                    $forwardResponse = $this->$method($symbol, $paginationTimestamp, $maxEntriesPerRequestOption, $paramsMaxEntriesPerRequest);
                    $responseLength = count($forwardResponse);
                    if ($this->verbose) {
                        $forwardMessage = 'Dynamic pagination call ' . ((string) ($i + 1)) . ' method ' . $method . ' response length ' . ((string) $responseLength);
                        if ($paginationTimestamp !== null) {
                            $forwardMessage .= ' timestamp ' . $this->number_to_string($paginationTimestamp);
                        }
                        $this->log($forwardMessage);
                    }
                    if ($responseLength === 0) {
                        $shouldBreak = true;
                        break;
                    }
                    $errors = 0;
                    $result = array_merge($result, $forwardResponse);
                    $last = $this->safe_dict($forwardResponse, $responseLength - 1);
                    $lastTimestamp = $this->safe_integer($last, 'timestamp', 0);
                    if ($lastTimestamp === null) {
                        $shouldBreak = true;
                        break;
                    }
                    $nextPaginationTimestamp = $lastTimestamp + 1;
                    $paginationTimestamp = $nextPaginationTimestamp;
                    if (($until !== null) && ($nextPaginationTimestamp >= $until)) {
                        $shouldBreak = true;
                        break;
                    }
                }
            } catch (Exception $e) {
                $errors += 1;
                if ($errors > $maxRetriesOption) {
                    throw $e;
                }
            }
            if ($shouldBreak) {
                break; // go turns a break inside try into a panic that only ends the iteration
            }
        }
        $uniqueResults = $result;
        if ($removeRepeatedOption) {
            $uniqueResults = $this->remove_repeated_elements_from_array($result);
        }
        $key = ($method === 'fetchOHLCV') ? 0 : 'timestamp';
        $sortedRes = $this->sort_by($uniqueResults, $key);
        return $this->filter_by_since_limit($sortedRes, $since, $limit, $key);
    }

    public function safe_deterministic_call(string $method, ?string $symbol = null, ?int $since = null, ?int $limit = null, ?string $timeframe = null, $params = array()) {
        $maxRetries = 3;
        list($maxRetriesOption, $paramsMaxRetries) = $this->handle_option_integer_and_params($params, $method, 'maxRetries', $maxRetries);
        $errors = 0;
        while ($errors <= $maxRetriesOption) {
            try {
                if (($timeframe !== null && $timeframe !== '') && $method !== 'fetchFundingRateHistory') {
                    return $this->$method($symbol, $timeframe, $since, $limit, $paramsMaxRetries);
                } else {
                    return $this->$method($symbol, $since, $limit, $paramsMaxRetries);
                }
            } catch (Exception $e) {
                if ($e instanceof RateLimitExceeded) {
                    throw $e; // if we are rate limited, we should not retry and fail fast
                }
                $errors += 1;
                if ($errors > $maxRetriesOption) {
                    throw $e;
                }
            }
        }
        return array();
    }

    public function fetch_paginated_call_deterministic(string $method, ?string $symbol = null, ?int $since = null, ?int $limit = null, ?string $timeframe = null, $params = array(), ?int $maxEntriesPerRequest = null) {
        $maxCalls = 10;
        list($maxCallsPaginationCalls, $paramsPaginationCalls) = $this->handle_option_integer_and_params($params, $method, 'paginationCalls', $maxCalls);
        $maxCallsLimit = $this->parse_to_int($maxCallsPaginationCalls);
        list($maxEntriesPerRequestOption, $paramsMaxEntriesPerRequest) = $this->handle_max_entries_per_request_and_params($method, $maxEntriesPerRequest, $paramsPaginationCalls);
        // paginationDirection is only relevant to fetchPaginatedCallDynamic/Cursor; deterministic
        // pagination always walks forward internally, so strip it here to avoid leaking an
        // unrecognized param into the underlying exchange request (e.g. binance -1104 errors)
        $paramsOmitted = $this->omit($paramsMaxEntriesPerRequest, 'paginationDirection');
        $current = $this->milliseconds();
        $tasks = array();
        $time = $this->parse_timeframe($timeframe) * 1000;
        $maxEntriesPerRequestValue = $this->require_value($maxEntriesPerRequestOption, 'fetchPaginatedCallDeterministic() maxEntriesPerRequest is required');
        $step = $time * $this->parse_to_int($maxEntriesPerRequestValue);
        $until = $this->safe_integer_2($paramsOmitted, 'until', 'till'); // do not omit it here
        $firstSince = $current - ($maxCallsLimit * $step) - 1;
        if ($since !== null) {
            if ($until !== null) {
                // the recent-window floor below would jump past a fully-historical [ since, until ]
                // range and return an empty result - requiredCalls is validated against maxCalls
                // further down, so anchoring at since directly is safe here,
                // see https://github.com/ccxt/ccxt/issues/26252
                $firstSince = $since;
            } else {
                $firstSince = max($firstSince, $since);
            }
        } else {
            $firstSince = max($firstSince, 1241440531000); // avoid timestamps older than 2009
        }
        if ($until !== null) {
            if ($since === null) {
                throw new ArgumentsRequired($this->id . ' fetchPaginatedCallDeterministic() requires a since argument when until is set');
            }
            $requiredCalls = $this->parse_to_int(((int) ceil(($until - $since) / $step)));
            if ($requiredCalls > $maxCallsLimit) {
                throw new BadRequest($this->id . ' the number of required calls is greater than the max number of calls allowed, either increase the paginationCalls or decrease the since-until gap. Current paginationCalls limit is ' . ((string) $maxCallsLimit) . ' required calls is ' . ((string) $requiredCalls));
            }
        }
        // Measure each page from the same clock reading, overlapping adjacent pages by one millisecond.
        $windowSize = $current - $firstSince;
        for ($i = 0; $i < $maxCallsLimit; $i++) {
            $pageOffset = ($i * ($step - 1)) - $windowSize;
            $currentSince = $pageOffset + $current;
            if (($until !== null) && ($currentSince >= $until)) {
                break;
            }
            if ($currentSince >= $current) {
                break;
            }
            $tasks[] = $this->safe_deterministic_call($method, $symbol, $currentSince, $maxEntriesPerRequestValue, $timeframe, $paramsOmitted);
        }
        $results = $tasks;
        $result = array();
        for ($i = 0; $i < count($results); $i++) {
            $result = array_merge(...array_filter(array($result, $results[$i]), 'is_array'));
        }
        $uniqueResults = $this->remove_repeated_elements_from_array($result);
        $key = ($method === 'fetchOHLCV') ? 0 : 'timestamp';
        return $this->filter_by_since_limit($uniqueResults, $since, $limit, $key);
    }

    // the 'symbol' slot is forwarded to `this[method]` untouched and is only compared against
    // undefined here, so fetchPositions/fetchPositionsHistory legitimately pass a symbol list
    public function fetch_paginated_call_cursor(string $method, mixed $symbol = null, ?int $since = null, ?int $limit = null, $params = array(), ?string $cursorReceived = null, ?string $cursorSent = null, ?int $cursorIncrement = null, ?int $maxEntriesPerRequest = null) {
        $maxCalls = 10;
        list($maxCallsPaginationCalls, $paramsPaginationCalls) = $this->handle_option_integer_and_params($params, $method, 'paginationCalls', $maxCalls);
        $maxRetries = 3;
        list($maxRetriesOption, $paramsMaxRetries) = $this->handle_option_integer_and_params($paramsPaginationCalls, $method, 'maxRetries', $maxRetries);
        list($maxEntriesPerRequestOption, $paramsMaxEntriesPerRequest) = $this->handle_max_entries_per_request_and_params($method, $maxEntriesPerRequest, $paramsMaxRetries);
        $cursorValue = null;
        $errors = 0;
        $result = array();
        $timeframe = $this->safe_string($paramsMaxEntriesPerRequest, 'timeframe');
        $paramsOmitted = $this->omit($paramsMaxEntriesPerRequest, 'timeframe'); // reading the timeframe from the method arguments to avoid changing the signature
        $shouldBreak = false;
        for ($i = 0; $i < $maxCallsPaginationCalls; $i++) {
            try {
                if ($cursorValue !== null) {
                    if ($cursorIncrement !== null) {
                        $cursorValue = ($this->parse_to_int($cursorValue) + $cursorIncrement);
                    }
                    $paramsOmitted[$cursorSent] = $cursorValue;
                }
                $response = null;
                if ($method === 'fetchAccounts') {
                    $response = $this->fetch_accounts($paramsOmitted);
                } elseif ($method === 'getLeverageTiersPaginated' || $method === 'fetchPositions') {
                    $response = $this->$method($symbol, $paramsOmitted);
                } elseif ($method === 'fetchOpenInterestHistory') {
                    if (!is_string($symbol)) {
                        // fetchOpenInterestHistory takes a single symbol, never a list
                        throw new ArgumentsRequired($this->id . ' fetchPaginatedCallCursor() requires a symbol argument');
                    }
                    if ($timeframe === null) {
                        throw new ArgumentsRequired($this->id . ' fetchPaginatedCallCursor() requires a timeframe argument');
                    }
                    $response = $this->$method($symbol, $timeframe, $since, $maxEntriesPerRequestOption, $paramsOmitted);
                } else {
                    $response = $this->$method($symbol, $since, $maxEntriesPerRequestOption, $paramsOmitted);
                }
                $errors = 0;
                if ($response === null) {
                    throw new NullResponse($this->id . ' fetchPaginatedCallCursor() returned empty response');
                }
                $responseLength = count($response);
                if ($this->verbose) {
                    $cursorString = $this->safe_string($paramsOmitted, $cursorSent, '');
                    $cursorMessage = 'Cursor pagination call ' . ((string) ($i + 1)) . ' method ' . $method . ' response length ' . ((string) $responseLength) . ' cursor ' . $cursorString;
                    $this->log($cursorMessage);
                }
                if ($responseLength === 0) {
                    $shouldBreak = true;
                    break;
                }
                $result = array_merge($result, $response);
                $last = $this->safe_dict($response, $responseLength - 1);
                // cursorValue = this.safeValue (last['info'], cursorReceived);
                $cursorValue = null; // search for the cursor
                // guard instead of break: inside a try block go turns break into a panic that ends the whole iteration
                for ($j = 0; $j < $responseLength; $j++) {
                    if ($cursorValue === null) {
                        $index = $responseLength - $j - 1;
                        $entry = $this->safe_dict($response, $index);
                        $info = $this->safe_dict($entry, 'info');
                        if ($cursorReceived !== null) {
                            $cursorValue = $this->safe_value($info, $cursorReceived);
                        }
                    }
                }
                if ($cursorValue === null) {
                    $shouldBreak = true;
                    break;
                }
                $lastTimestamp = $this->safe_integer($last, 'timestamp');
                if ($since === null) {
                    throw new ArgumentsRequired($this->id . ' fetchPaginatedCallCursor() requires a since argument');
                }
                if ($lastTimestamp !== null && $lastTimestamp < $since) {
                    $shouldBreak = true;
                    break;
                }
            } catch (Exception $e) {
                $errors += 1;
                if ($errors > $maxRetriesOption) {
                    throw $e;
                }
            }
            if ($shouldBreak) {
                break; // go turns a break inside try into a panic that only ends the iteration
            }
        }
        $sorted = $this->sort_cursor_paginated_result($result);
        $key = ($method === 'fetchOHLCV') ? 0 : 'timestamp';
        return $this->filter_by_since_limit($sorted, $since, $limit, $key);
    }

    public function fetch_paginated_call_incremental(string $method, ?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array(), ?string $pageKey = null, ?int $maxEntriesPerRequest = null) {
        $maxCalls = 10;
        list($maxCallsPaginationCalls, $paramsPaginationCalls) = $this->handle_option_integer_and_params($params, $method, 'paginationCalls', $maxCalls);
        $maxCallsLimit = $this->parse_to_int($maxCallsPaginationCalls);
        $maxRetries = 3;
        list($maxRetriesOption, $paramsMaxRetries) = $this->handle_option_integer_and_params($paramsPaginationCalls, $method, 'maxRetries', $maxRetries);
        list($maxEntriesPerRequestOption, $paramsMaxEntriesPerRequest) = $this->handle_max_entries_per_request_and_params($method, $maxEntriesPerRequest, $paramsMaxRetries);
        $errors = 0;
        $result = array();
        $shouldBreak = false;
        for ($i = 0; $i < $maxCallsLimit; $i++) {
            try {
                $paramsMaxEntriesPerRequest[$pageKey] = $i + 1;
                $response = $this->$method($symbol, $since, $maxEntriesPerRequestOption, $paramsMaxEntriesPerRequest);
                $errors = 0;
                $responseLength = count($response);
                if ($this->verbose) {
                    $incrementalMessage = 'Incremental pagination call ' . ((string) ($i + 1)) . ' method ' . $method . ' response length ' . ((string) $responseLength);
                    $this->log($incrementalMessage);
                }
                if ($responseLength === 0) {
                    $shouldBreak = true;
                    break;
                }
                $result = array_merge($result, $response);
            } catch (Exception $e) {
                $errors += 1;
                if ($errors > $maxRetriesOption) {
                    throw $e;
                }
            }
            if ($shouldBreak) {
                break; // go turns a break inside try into a panic that only ends the iteration
            }
        }
        $key = ($method === 'fetchOHLCV') ? 0 : 'timestamp';
        return $this->filter_by_since_limit($this->sort_cursor_paginated_result($result), $since, $limit, $key);
    }

    public function sort_cursor_paginated_result(array $result) {
        $first = $this->safe_dict($result, 0);
        if ($first !== null) {
            if (is_array($first) && array_key_exists('timestamp', $first)) {
                return $this->sort_by($result, 'timestamp', true);
            }
            if (is_array($first) && array_key_exists('id', $first)) {
                return $this->sort_by($result, 'id', true);
            }
        }
        return $result;
    }

    public function remove_repeated_elements_from_array(array $input, bool $fallbackToTimestamp = true) {
        $uniqueDic = array();
        $uniqueResult = array();
        for ($i = 0; $i < count($input); $i++) {
            $entry = $input[$i];
            $uniqValue = $this->safe_string($entry, 'id');
            if ($fallbackToTimestamp) {
                $uniqValue = $this->safe_string_n($entry, array('id', 'timestamp', 0));
            }
            if ($uniqValue !== null && !(is_array($uniqueDic) && array_key_exists($uniqValue ?? '', $uniqueDic))) {
                $uniqueDic[$uniqValue] = 1;
                $uniqueResult[] = $entry;
            }
        }
        $valuesLength = count($uniqueResult);
        if ($valuesLength > 0) {
            return $uniqueResult;
        }
        return $input;
    }

    public function remove_repeated_trades_from_array(array $input) {
        $uniqueResult = array();
        for ($i = 0; $i < count($input); $i++) {
            $entry = $input[$i];
            // safeString treats an empty id as missing, so '' marks an absent id
            $id = $this->safe_string($entry, 'id', '');
            if ($id === '') {
                $price = $this->safe_string($entry, 'price', '');
                $amount = $this->safe_string($entry, 'amount', '');
                $timestamp = $this->safe_string($entry, 'timestamp');
                $side = $this->safe_string($entry, 'side', '');
                // unique trade identifier
                if ($timestamp === null) {
                    throw new ExchangeError($this->id . ' removeRepeatedTradesFromArray() missing timestamp');
                }
                // optional parts are empty when absent, separators keep positions distinct
                $id = 't_' . ((string) $timestamp) . '_' . $side . '_';
                $id = $id . ($price . '_' . $amount);
            }
            if (!(is_array($uniqueResult) && array_key_exists($id ?? '', $uniqueResult))) {
                $uniqueResult[$id] = $entry;
            }
        }
        $values = (is_array($uniqueResult) ? array_values($uniqueResult) : array());
        return $values;
    }

    public function remove_keys_from_dict(array $dict, array $removeKeys) {
        $keys = (is_array($dict) ? array_keys($dict) : array());
        $newDict = array();
        for ($i = 0; $i < count($keys); $i++) {
            $key = $keys[$i];
            if (!in_array($key, $removeKeys, true)) {
                $newDict[$key] = $dict[$key];
            }
        }
        return $newDict;
    }

    public function handle_until_option(string $key, array $request, array $params, float $multiplier = 1) {
        $until = $this->safe_integer_2($params, 'until', 'till');
        if ($until !== null) {
            $request[$key] = $this->parse_to_int($until * $multiplier);
        }
        $paramsOmitted = ($until !== null) ? $this->omit($params, array('until', 'till')) : $params;
        return array($request, $paramsOmitted);
    }

    public function safe_open_interest(array $interest, ?array $market = null) {
        $symbol = $this->safe_string($interest, 'symbol');
        if ($symbol === null) {
            $symbol = $this->safe_string($market, 'symbol');
        }
        return $this->extend($interest, array(
            'symbol' => $symbol,
            'baseVolume' => $this->safe_number($interest, 'baseVolume'),
            'quoteVolume' => $this->safe_number($interest, 'quoteVolume'),
            'openInterestAmount' => $this->safe_number($interest, 'openInterestAmount'),
            'openInterestValue' => $this->safe_number($interest, 'openInterestValue'),
            'timestamp' => $this->safe_integer($interest, 'timestamp'),
            'datetime' => $this->safe_string($interest, 'datetime'),
            'info' => $this->safe_value($interest, 'info'),
        ));
    }

    public function parse_liquidation(mixed $liquidation, ?array $market = null) {
        throw new NotSupported($this->id . ' parseLiquidation () is not supported yet');
    }

    public function parse_liquidations(array $liquidations, ?array $market = null, ?int $since = null, ?int $limit = null) {
        /**
         * @ignore
         * @method
         * @description parses liquidation info from the exchange response
         * @param {object[]} liquidations each item describes an instance of a liquidation event
         * @param {object} market ccxt market
         * @param {int} [since] when defined, the response items are filtered to only include items after this timestamp
         * @param {int} [limit] limits the number of items in the response
         * @returns {object[]} an array of [liquidation structures]{@link https://docs.ccxt.com/?id=liquidation-structure}
         */
        $result = array();
        for ($i = 0; $i < count($liquidations); $i++) {
            $parsed = $this->parse_liquidation($liquidations[$i], $market);
            $result[] = $parsed;
        }
        $sorted = $this->sort_by($result, 'timestamp');
        $symbol = $this->safe_string($market, 'symbol');
        return $this->filter_by_symbol_since_limit($sorted, $symbol, $since, $limit);
    }

    public function parse_greeks(array $greeks, ?array $market = null) {
        throw new NotSupported($this->id . ' parseGreeks () is not supported yet');
    }

    public function parse_all_greeks(mixed $greeks, ?array $symbols = null, $params = array()) {
        //
        // the value of greeks is either a dict or a list
        //
        if (gettype($greeks) === 'array' && array_is_list($greeks)) {
            return $this->parse_all_greeks_list($greeks, $symbols, $params);
        }
        return $this->parse_all_greeks_dict($greeks, $symbols, $params);
    }

    public function parse_all_greeks_list(array $greeks, ?array $symbols = null, $params = array()) {
        $results = array();
        $greeksArray = $this->to_array($greeks);
        for ($i = 0; $i < count($greeksArray); $i++) {
            $results[] = $this->extend($this->parse_greeks($this->safe_dict($greeksArray, $i, array())), $params);
        }
        return $this->index_by($this->filter_by_array($results, 'symbol', $this->market_symbols($symbols), false), 'symbol');
    }

    public function parse_all_greeks_dict(array $greeks, ?array $symbols = null, $params = array()) {
        $results = array();
        $greeksDict = $this->extend(array(), $greeks);
        $marketIds = (is_array($greeksDict) ? array_keys($greeksDict) : array());
        for ($i = 0; $i < count($marketIds); $i++) {
            $marketId = $marketIds[$i];
            $market = $this->safe_market($marketId);
            $results[] = $this->extend($this->parse_greeks($this->safe_dict($greeksDict, $marketId, array()), $market), $params);
        }
        return $this->index_by($this->filter_by_array($results, 'symbol', $this->market_symbols($symbols), false), 'symbol');
    }

    public function parse_option(array $chain, ?array $currency = null, ?array $market = null) {
        throw new NotSupported($this->id . ' parseOption () is not supported yet');
    }

    public function parse_option_chain(array $response, ?string $currencyKey = null, ?string $symbolKey = null) {
        $optionStructures = array();
        for ($i = 0; $i < count($response); $i++) {
            $currencyId = ($currencyKey === null) ? null : $this->safe_string($response[$i], $currencyKey);
            $currency = $this->safe_currency($currencyId);
            $marketId = ($symbolKey === null) ? null : $this->safe_string($response[$i], $symbolKey);
            $market = $this->safe_market($marketId, null, null, 'option');
            $optionSymbol = $this->safe_string($market, 'symbol', '');
            $optionStructures[$optionSymbol] = $this->parse_option($this->safe_dict($response, $i, array()), $currency, $market);
        }
        return $optionStructures;
    }

    public function parse_margin_modes(mixed $response, ?array $symbols = null, ?string $symbolKey = null, ?string $marketType = null) {
        $marginModeStructures = array();
        $marketTypeResolved = ($marketType === null) ? 'swap' : $marketType; // default to swap
        for ($i = 0; $i < count($response); $i++) {
            $info = $response[$i];
            $marketId = ($symbolKey === null) ? null : $this->safe_string($info, $symbolKey);
            $market = $this->safe_market($marketId, null, null, $marketTypeResolved);
            if (($symbols === null) || in_array($market['symbol'], $symbols, true)) {
                $marginModeSymbol = $this->safe_string($market, 'symbol', '');
                $marginModeStructures[$marginModeSymbol] = $this->parse_margin_mode($this->safe_dict($response, $i, array()), $market);
            }
        }
        return $marginModeStructures;
    }

    public function parse_margin_mode(array $marginMode, ?array $market = null) {
        throw new NotSupported($this->id . ' parseMarginMode () is not supported yet');
    }

    public function parse_leverages(mixed $response, ?array $symbols = null, ?string $symbolKey = null, ?string $marketType = null) {
        $leverageStructures = array();
        $marketTypeResolved = ($marketType === null) ? 'swap' : $marketType; // default to swap
        for ($i = 0; $i < count($response); $i++) {
            $info = $response[$i];
            $marketId = ($symbolKey === null) ? null : $this->safe_string($info, $symbolKey);
            $market = $this->safe_market($marketId, null, null, $marketTypeResolved);
            if (($symbols === null) || in_array($market['symbol'], $symbols, true)) {
                $leverageSymbol = $this->safe_string($market, 'symbol', '');
                $leverageStructures[$leverageSymbol] = $this->parse_leverage($this->extend(array(), $info), $market);
            }
        }
        return $leverageStructures;
    }

    public function parse_leverage(array $leverage, ?array $market = null) {
        throw new NotSupported($this->id . ' parseLeverage () is not supported yet');
    }

    public function parse_conversions(array $conversions, ?string $code = null, ?string $fromCurrencyKey = null, ?string $toCurrencyKey = null, ?int $since = null, ?int $limit = null, $params = array()) {
        $conversionsArray = $this->to_array($conversions);
        $result = array();
        $fromCurrency = null;
        $toCurrency = null;
        for ($i = 0; $i < count($conversionsArray); $i++) {
            $entry = $conversionsArray[$i];
            $fromId = ($fromCurrencyKey === null) ? null : $this->safe_string($entry, $fromCurrencyKey);
            $toId = ($toCurrencyKey === null) ? null : $this->safe_string($entry, $toCurrencyKey);
            if ($fromId !== null) {
                $fromCurrency = $this->safe_currency($fromId);
            }
            if ($toId !== null) {
                $toCurrency = $this->safe_currency($toId);
            }
            $conversion = $this->extend($this->parse_conversion($entry, $fromCurrency, $toCurrency), $params);
            $result[] = $conversion;
        }
        $sorted = $this->sort_by($result, 'timestamp');
        if ($code === null) {
            return $this->filter_by_since_limit($sorted, $since, $limit);
        }
        $currency = $this->safe_currency($code);
        if ($currency === null) {
            throw new ExchangeError($this->id . ' parseConversions() could not resolve currency');
        }
        $currencyCode = $this->safe_string($currency, 'code');
        $fromConversion = $this->filter_by($sorted, 'fromCurrency', $currencyCode);
        $toConversion = $this->filter_by($sorted, 'toCurrency', $currencyCode);
        $both = array_merge($fromConversion, $toConversion);
        return $this->filter_by_since_limit($both, $since, $limit);
    }

    public function parse_conversion(array $conversion, ?array $fromCurrency = null, ?array $toCurrency = null) {
        throw new NotSupported($this->id . ' parseConversion () is not supported yet');
    }

    public function convert_expire_date(?string $date) {
        if ($date === null) {
            return null;
        }
        // parse YYMMDD to datetime string
        $year = mb_substr($date, 0, 2);
        $month = mb_substr($date, 2, 4 - 2);
        $day = mb_substr($date, 4, 6 - 4);
        // the milliseconds are spelled out because every caller writes the result into
        // expiryDatetime, which types.ts documents in the ISO 8601 form with them
        $reconstructedDate = '20' . $year . '-' . $month . '-' . $day . 'T00:00:00.000Z';
        return $reconstructedDate;
    }

    public function convert_expire_date_to_market_id_date(?string $date) {
        if ($date === null) {
            return null;
        }
        // parse 240119 to 19JAN24
        $year = mb_substr($date, 0, 2);
        $monthRaw = mb_substr($date, 2, 4 - 2);
        $month = null;
        $day = mb_substr($date, 4, 6 - 4);
        if ($monthRaw === '01') {
            $month = 'JAN';
        } elseif ($monthRaw === '02') {
            $month = 'FEB';
        } elseif ($monthRaw === '03') {
            $month = 'MAR';
        } elseif ($monthRaw === '04') {
            $month = 'APR';
        } elseif ($monthRaw === '05') {
            $month = 'MAY';
        } elseif ($monthRaw === '06') {
            $month = 'JUN';
        } elseif ($monthRaw === '07') {
            $month = 'JUL';
        } elseif ($monthRaw === '08') {
            $month = 'AUG';
        } elseif ($monthRaw === '09') {
            $month = 'SEP';
        } elseif ($monthRaw === '10') {
            $month = 'OCT';
        } elseif ($monthRaw === '11') {
            $month = 'NOV';
        } elseif ($monthRaw === '12') {
            $month = 'DEC';
        }
        if ($month === null) {
            throw new BadSymbol($this->id . ' invalid expiry date ' . $date);
        }
        $reconstructedDate = $day . $month . $year;
        return $reconstructedDate;
    }

    public function convert_market_id_expire_date(?string $date) {
        if ($date === null) {
            return null;
        }
        // parse 03JAN24 to 240103.
        $monthMappping = array(
            'JAN' => '01',
            'FEB' => '02',
            'MAR' => '03',
            'APR' => '04',
            'MAY' => '05',
            'JUN' => '06',
            'JUL' => '07',
            'AUG' => '08',
            'SEP' => '09',
            'OCT' => '10',
            'NOV' => '11',
            'DEC' => '12',
        );
        // if exchange omits first zero and provides i.e. '3JAN24' instead of '03JAN24'
        $datePadded = $date;
        if (mb_strlen($date) === 6) {
            $datePadded = '0' . $date;
        }
        $year = mb_substr($datePadded, 0, 2);
        $monthName = mb_substr($datePadded, 2, 5 - 2);
        $month = $this->safe_string($monthMappping, $monthName);
        $day = mb_substr($datePadded, 5, 7 - 5);
        if ($month === null) {
            throw new BadSymbol($this->id . ' invalid expiry date ' . $date);
        }
        $reconstructedDate = $day . $month . $year;
        return $reconstructedDate;
    }

    public function load_markets_and_sign_in() {
        array($this->load_markets(), $this->sign_in());
    }

    public function parse_margin_modification(array $data, ?array $market = null) {
        if ($data === null) {
            throw new NotSupported($this->id . ' parseMarginModification() is not supported yet');
        }
        throw new NotSupported($this->id . ' parseMarginModification() is not supported yet');
    }

    public function parse_margin_modifications(array $response, ?array $symbols = null, ?string $symbolKey = null, ?string $marketType = null) {
        $marginModifications = array();
        if ($response === null) {
            return $marginModifications;
        }
        for ($i = 0; $i < count($response); $i++) {
            $marketId = ($symbolKey === null) ? null : $this->safe_string($response[$i], $symbolKey);
            $market = $this->safe_market($marketId, null, null, $marketType);
            if (($symbols === null) || in_array($market['symbol'], $symbols, true)) {
                $marginModifications[] = $this->parse_margin_modification($this->safe_dict($response, $i, array()), $market);
            }
        }
        return $marginModifications;
    }

    public function fetch_transfer(string $id, ?string $code = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchTransfer
         * @description fetches a transfer
         * @param {string} id transfer id
         * @param {[string]} code unified currency code
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object} a [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
         */
        throw new NotSupported($this->id . ' fetchTransfer () is not supported yet');
    }

    public function fetch_transfers(?string $code = null, ?int $since = null, ?int $limit = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchTransfer
         * @description fetches a transfer
         * @param {string} id transfer id
         * @param {int} [since] timestamp in ms of the earliest transfer to fetch
         * @param {int} [limit] the maximum amount of transfers to fetch
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object} a [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
         */
        throw new NotSupported($this->id . ' fetchTransfers () is not supported yet');
    }

    public function un_watch_ohlcv(string $symbol, string $timeframe = '1m', $params = array()) {
        /**
         * @method
         * @name exchange#unWatchOHLCV
         * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
         * @param {string} symbol unified symbol of the market to fetch OHLCV data for
         * @param {string} timeframe the length of time each candle represents
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
         */
        throw new NotSupported($this->id . ' unWatchOHLCV () is not supported yet');
    }

    public function withdraw_ws(string $code, float $amount, string $address, $params = array()) {
        /**
         * @method
         * @name exchange#withdrawWs
         * @description make a withdrawal
         * @param {string} code unified currency code
         * @param {float} amount the amount to withdraw
         * @param {string} address the address to withdraw to
         * @param {object} [params] extra parameters specific to the bitvavo api endpoint
         * @param {string} [params.tag] memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
         * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/?id=transaction-structure}
         */
        throw new NotSupported($this->id . ' withdrawWs () is not supported yet');
    }

    public function un_watch_my_trades(?string $symbol = null, $params = array()) {
        /**
         * @method
         * @name exchange#unWatchMyTrades
         * @description unWatches information on multiple trades made by the user
         * @param {string} symbol unified market symbol of the market orders were made in
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
         */
        throw new NotSupported($this->id . ' unWatchMyTrades () is not supported yet');
    }

    public function fetch_orders_by_status_ws(string $status, ?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchOrdersByStatusWs
         * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
         * @param {string} symbol unified symbol of the market to fetch the order book for
         * @param {int} [limit] the maximum amount of order book entries to return
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
         */
        throw new NotSupported($this->id . ' fetchOrdersByStatusWs () is not supported yet');
    }

    public function un_watch_bids_asks(?array $symbols = null, $params = array()) {
        /**
         * @method
         * @name exchange#unWatchBidsAsks
         * @description unWatches best bid & ask for symbols
         * @param {string[]} symbols unified symbol of the market to fetch the ticker for
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
         */
        throw new NotSupported($this->id . ' unWatchBidsAsks () is not supported yet');
    }

    public function clean_unsubscription(mixed $client, ?string $subHash, ?string $unsubHash, bool $subHashIsPrefix = false) {
        if (($unsubHash !== null) && (is_array($client->subscriptions) && array_key_exists($unsubHash ?? '', $client->subscriptions))) {
            unset($client->subscriptions[$unsubHash]);
        }
        if ($subHash !== null) {
            if (!$subHashIsPrefix) {
                if (is_array($client->subscriptions) && array_key_exists($subHash ?? '', $client->subscriptions)) {
                    unset($client->subscriptions[$subHash]);
                }
                if (is_array($client->futures) && array_key_exists($subHash ?? '', $client->futures)) {
                    $error = new UnsubscribeError($this->id . ' ' . $subHash);
                    $client->reject($error, $subHash);
                }
            } else {
                $clientSubscriptions = (is_array($client->subscriptions) ? array_keys($client->subscriptions) : array());
                for ($i = 0; $i < count($clientSubscriptions); $i++) {
                    $sub = $clientSubscriptions[$i];
                    if (str_starts_with($sub, $subHash)) {
                        unset($client->subscriptions[$sub]);
                    }
                }
                $clientFutures = (is_array($client->futures) ? array_keys($client->futures) : array());
                for ($i = 0; $i < count($clientFutures); $i++) {
                    $future = $clientFutures[$i];
                    if (str_starts_with($future, $subHash)) {
                        $error = new UnsubscribeError($this->id . ' ' . $future);
                        $client->reject($error, $future);
                    }
                }
            }
        }
        $client->resolve(true, $unsubHash);
    }

    public function clean_cache(?array $subscription) {
        $topic = $this->safe_string($subscription, 'topic');
        $symbols = $this->safe_list($subscription, 'symbols', array());
        $symbolsLength = count($symbols);
        if ($topic === 'ohlcv') {
            $symbolsAndTimeframes = $this->safe_list($subscription, 'symbolsAndTimeframes', array());
            for ($i = 0; $i < count($symbolsAndTimeframes); $i++) {
                $symbolAndTimeFrame = $symbolsAndTimeframes[$i];
                $symbol = $this->safe_string($symbolAndTimeFrame, 0);
                $timeframe = $this->safe_string($symbolAndTimeFrame, 1);
                if ($symbol === null) {
                    throw new ArgumentsRequired($this->id . ' cleanCache() requires a symbol argument');
                }
                if ($timeframe === null) {
                    throw new ArgumentsRequired($this->id . ' cleanCache() requires a timeframe argument');
                }
                if (is_array($this->ohlcvs) && array_key_exists($symbol ?? '', $this->ohlcvs)) {
                    if (is_array($this->ohlcvs[$symbol]) && array_key_exists($timeframe ?? '', $this->ohlcvs[$symbol])) {
                        unset($this->ohlcvs[$symbol][$timeframe]);
                    }
                }
            }
        } elseif ($symbolsLength > 0) {
            for ($i = 0; $i < count($symbols); $i++) {
                $symbol = $this->safe_string($symbols, $i, '');
                if ($topic === 'trades') {
                    if (is_array($this->trades) && array_key_exists($symbol ?? '', $this->trades)) {
                        unset($this->trades[$symbol]);
                    }
                } elseif ($topic === 'orderbook') {
                    if (is_array($this->orderbooks) && array_key_exists($symbol ?? '', $this->orderbooks)) {
                        unset($this->orderbooks[$symbol]);
                    }
                } elseif ($topic === 'ticker') {
                    if (is_array($this->tickers) && array_key_exists($symbol ?? '', $this->tickers)) {
                        unset($this->tickers[$symbol]);
                    }
                } elseif ($topic === 'bidsasks') {
                    if (is_array($this->bidsasks) && array_key_exists($symbol ?? '', $this->bidsasks)) {
                        unset($this->bidsasks[$symbol]);
                    }
                }
            }
        } elseif ($topic === 'myTrades') {
            $this->myTrades = null;
        } elseif ($topic === 'orders') {
            $this->orders = null;
        } elseif ($topic === 'positions' && ($this->positions !== null)) {
            $this->positions = null;
            $clients = (is_array($this->clients) ? array_values($this->clients) : array());
            for ($i = 0; $i < count($clients); $i++) {
                $client = $clients[$i];
                if (is_array($client->futures) && array_key_exists('fetchPositionsSnapshot', $client->futures)) {
                    unset($client->futures['fetchPositionsSnapshot']);
                }
            }
        } elseif (($topic === 'ticker' || $topic === 'markPrice') && ($this->tickers !== null)) {
            $tickerSymbols = (is_array($this->tickers) ? array_keys($this->tickers) : array());
            for ($i = 0; $i < count($tickerSymbols); $i++) {
                $tickerSymbol = $tickerSymbols[$i];
                if (is_array($this->tickers) && array_key_exists($tickerSymbol ?? '', $this->tickers)) {
                    unset($this->tickers[$tickerSymbol]);
                }
            }
        } elseif ($topic === 'bidsasks' && ($this->bidsasks !== null)) {
            $bidsasks = $this->bidsasks;
            $bidsaskSymbols = (is_array($bidsasks) ? array_keys($bidsasks) : array());
            for ($i = 0; $i < count($bidsaskSymbols); $i++) {
                $bidsaskSymbol = $bidsaskSymbols[$i];
                if (is_array($this->bidsasks) && array_key_exists($bidsaskSymbol ?? '', $this->bidsasks)) {
                    unset($this->bidsasks[$bidsaskSymbol]);
                }
            }
        }
    }

    public function timeframe_from_milliseconds(float $ms) {
        $msInt = $this->parse_to_int($ms);
        if ($msInt <= 0) {
            return '';
        }
        $second = 1000;
        $minute = 60 * $second;
        $hour = 60 * $minute;
        $day = 24 * $hour;
        $week = 7 * $day;
        if (in_array(fmod($msInt, $week), array(0, 0.0), true)) {
            return ((string) $this->parse_to_int($msInt / $week)) . 'w';
        }
        if (in_array(fmod($msInt, $day), array(0, 0.0), true)) {
            return ((string) $this->parse_to_int($msInt / $day)) . 'd';
        }
        if (in_array(fmod($msInt, $hour), array(0, 0.0), true)) {
            return ((string) $this->parse_to_int($msInt / $hour)) . 'h';
        }
        if (in_array(fmod($msInt, $minute), array(0, 0.0), true)) {
            return ((string) $this->parse_to_int($msInt / $minute)) . 'm';
        }
        if (in_array(fmod($msInt, 1000), array(0, 0.0), true)) {
            return ((string) $this->parse_to_int($msInt / 1000)) . 's';
        }
        return '';
    }

    public function is_uta_enabled($params = array()) {
        return false; // stub
    }
}

class Exchange extends BaseExchange {

    public function close_position(string $symbol, ?string $side = null, $params = array()) {
        throw new NotSupported($this->id . ' closePosition() is not supported yet');
    }

    public function close_all_positions($params = array()) {
        throw new NotSupported($this->id . ' closeAllPositions() is not supported yet');
    }

    public function edit_orders(array $orders, $params = array()) {
        throw new NotSupported($this->id . ' editOrders() is not supported yet');
    }

    public function fetch_canceled_and_closed_orders(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchCanceledAndClosedOrders() is not supported yet');
    }

    public function fetch_position_history(string $symbol, ?int $since = null, ?int $limit = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchPositionHistory
         * @description fetches the history of margin added or reduced from contract isolated positions
         * @param {string} [symbol] unified market symbol
         * @param {int} [since] timestamp in ms of the position
         * @param {int} [limit] the maximum amount of candles to fetch, default=1000
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
         */
        if ($this->has['fetchPositionsHistory'] !== null && $this->has['fetchPositionsHistory'] !== false) {
            return $this->fetch_positions_history(array($symbol), $since, $limit, $params);
        } else {
            throw new NotSupported($this->id . ' fetchPositionHistory () is not supported yet');
        }
    }

    public function fetch_positions_history(?array $symbols = null, ?int $since = null, ?int $limit = null, $params = array()) {
        /**
         * @method
         * @name exchange#fetchPositionsHistory
         * @description fetches the history of margin added or reduced from contract isolated positions
         * @param {string} [symbol] unified market symbol
         * @param {int} [since] timestamp in ms of the position
         * @param {int} [limit] the maximum amount of candles to fetch, default=1000
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
         */
        throw new NotSupported($this->id . ' fetchPositionsHistory () is not supported yet');
    }

    public function fetch_positions_risk(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchPositionsRisk() is not supported yet');
    }

    public function fetch_positions_for_symbol(string $symbol, $params = array()) {
        /**
         * @method
         * @name exchange#fetchPositionsForSymbol
         * @description fetches all open positions for specific symbol, unlike fetchPositions (which is designed to work with multiple symbols) so this method might be preffered for one-market position, because of less rate-limit consumption and speed
         * @param {string} symbol unified market symbol
         * @param {object} params extra parameters specific to the endpoint
         * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure} with maximum 3 items - possible one position for "one-way" mode, and possible two positions (long & short) for "two-way" (a.k.a. hedge) mode
         */
        throw new NotSupported($this->id . ' fetchPositionsForSymbol() is not supported yet');
    }

    public function fetch_positions_for_symbol_ws(string $symbol, $params = array()) {
        /**
         * @method
         * @name exchange#fetchPositionsForSymbol
         * @description fetches all open positions for specific symbol, unlike fetchPositions (which is designed to work with multiple symbols) so this method might be preffered for one-market position, because of less rate-limit consumption and speed
         * @param {string} symbol unified market symbol
         * @param {object} params extra parameters specific to the endpoint
         * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure} with maximum 3 items - possible one position for "one-way" mode, and possible two positions (long & short) for "two-way" (a.k.a. hedge) mode
         */
        throw new NotSupported($this->id . ' fetchPositionsForSymbol() is not supported yet');
    }

    public function watch_position(?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' watchPosition() is not supported yet');
    }

    public function watch_my_trades_for_symbols(array $symbols, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchMyTradesForSymbols() is not supported yet');
    }

    public function watch_trades_for_symbols(array $symbols, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchTradesForSymbols() is not supported yet');
    }

    public function fetch_bids_asks(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchBidsAsks() is not supported yet');
    }

    public function fetch_mark_price(string $symbol, $params = array()) {
        if ($this->has['fetchMarkPrices'] !== null && $this->has['fetchMarkPrices'] !== false) {
            $this->load_markets();
            $market = $this->market($symbol);
            $symbolResolved = $market['symbol'];
            $tickers = $this->fetch_mark_prices(array($symbolResolved), $params);
            $ticker = $this->safe_dict($tickers, $symbolResolved);
            if ($ticker === null) {
                throw new NullResponse($this->id . ' fetchMarkPrices() could not find a ticker for ' . $symbolResolved);
            } else {
                return $ticker;
            }
        } else {
            throw new NotSupported($this->id . ' fetchMarkPrices() is not supported yet');
        }
    }

    public function fetch_mark_prices(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchMarkPrices() is not supported yet');
    }

    public function watch_bids_asks(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' watchBidsAsks() is not supported yet');
    }

    public function watch_mark_price(string $symbol, $params = array()) {
        /**
         * @method
         * @name exchange#watchMarkPrice
         * @description watches a mark price for a specific market
         * @param {string} symbol unified symbol of the market to fetch the ticker for
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
         */
        throw new NotSupported($this->id . ' watchMarkPrice () is not supported yet');
    }

    public function watch_mark_prices(?array $symbols = null, $params = array()) {
        /**
         * @method
         * @name exchange#watchMarkPrices
         * @description watches the mark price for all markets
         * @param {string[]} symbols unified symbol of the market to fetch the ticker for
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
         */
        throw new NotSupported($this->id . ' watchMarkPrices () is not supported yet');
    }

    public function fetch_l3_order_book(string $symbol, ?int $limit = null, $params = array()) {
        throw new BadRequest($this->id . ' fetchL3OrderBook() is not supported yet');
    }

    public function watch_order_book_for_symbols(array $symbols, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchOrderBookForSymbols() is not supported yet');
    }

    public function watch_orders_for_symbols(array $symbols, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchOrdersForSymbols() is not supported yet');
    }

    public function cancel_all_orders_ws(?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' cancelAllOrdersWs() is not supported yet');
    }

    public function cancel_order_ws(string $id, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' cancelOrderWs() is not supported yet');
    }

    public function cancel_orders_ws(array $ids, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' cancelOrdersWs() is not supported yet');
    }

    public function create_limit_buy_order_ws(string $symbol, float $amount, float $price, $params = array()) {
        return $this->create_order_ws($symbol, 'limit', 'buy', $amount, $price, $params);
    }

    public function create_limit_order_ws(string $symbol, string $side, float $amount, float $price, $params = array()) {
        return $this->create_order_ws($symbol, 'limit', $side, $amount, $price, $params);
    }

    public function create_limit_sell_order_ws(string $symbol, float $amount, float $price, $params = array()) {
        return $this->create_order_ws($symbol, 'limit', 'sell', $amount, $price, $params);
    }

    public function create_market_buy_order_ws(string $symbol, float $amount, $params = array()) {
        return $this->create_order_ws($symbol, 'market', 'buy', $amount, null, $params);
    }

    public function create_market_order_with_cost_ws(string $symbol, string $side, float $cost, $params = array()) {
        /**
         * @method
         * @name createMarketOrderWithCostWs
         * @description create a market order by providing the symbol, side and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} side 'buy' or 'sell'
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (($this->has['createMarketOrderWithCostWs'] !== null && $this->has['createMarketOrderWithCostWs'] !== false) || (($this->has['createMarketBuyOrderWithCostWs'] !== null && $this->has['createMarketBuyOrderWithCostWs'] !== false) && ($this->has['createMarketSellOrderWithCostWs'] !== null && $this->has['createMarketSellOrderWithCostWs'] !== false))) {
            return $this->create_order_ws($symbol, 'market', $side, $cost, 1, $params);
        }
        throw new NotSupported($this->id . ' createMarketOrderWithCostWs() is not supported yet');
    }

    public function create_market_order_ws(string $symbol, string $side, float $amount, ?float $price = null, $params = array()) {
        return $this->create_order_ws($symbol, 'market', $side, $amount, $price, $params);
    }

    public function create_market_sell_order_ws(string $symbol, float $amount, $params = array()) {
        return $this->create_order_ws($symbol, 'market', 'sell', $amount, null, $params);
    }

    public function create_order_with_take_profit_and_stop_loss_ws(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $takeProfit = null, ?float $stopLoss = null, $params = array()) {
        /**
         * @method
         * @name createOrderWithTakeProfitAndStopLossWs
         * @description create an order with a stop loss or take profit attached (type 3)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} [takeProfit] the take profit price, in units of the quote currency
         * @param {float} [stopLoss] the stop loss price, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @param {string} [params.takeProfitType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.stopLossType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.takeProfitPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {string} [params.stopLossPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {float} [params.takeProfitLimitPrice] *not available on all exchanges* limit price for a limit take profit order
         * @param {float} [params.stopLossLimitPrice] *not available on all exchanges* stop loss for a limit stop loss order
         * @param {float} [params.takeProfitAmount] *not available on all exchanges* the amount for a take profit
         * @param {float} [params.stopLossAmount] *not available on all exchanges* the amount for a stop loss
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        $paramsValue = $this->set_take_profit_and_stop_loss_params($symbol, $type, $side, $amount, $price, $takeProfit, $stopLoss, $params);
        if ($this->has['createOrderWithTakeProfitAndStopLossWs'] !== null && $this->has['createOrderWithTakeProfitAndStopLossWs'] !== false) {
            return $this->create_order_ws($symbol, $type, $side, $amount, $price, $paramsValue);
        }
        throw new NotSupported($this->id . ' createOrderWithTakeProfitAndStopLossWs() is not supported yet');
    }

    public function create_order_ws(string $symbol, string $type, string $side, float $amount, ?float $price = null, $params = array()) {
        throw new NotSupported($this->id . ' createOrderWs() is not supported yet');
    }

    public function create_orders_ws(array $orders, $params = array()) {
        /**
         * @method
         * @name exchange#createOrdersWs
         * @description create a list of trade orders
         * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        throw new NotSupported($this->id . ' createOrdersWs () is not supported yet');
    }

    public function create_post_only_order_ws(string $symbol, string $type, string $side, float $amount, ?float $price = null, $params = array()) {
        if ($this->has['createPostOnlyOrderWs'] === null || $this->has['createPostOnlyOrderWs'] === false) {
            throw new NotSupported($this->id . ' createPostOnlyOrderWs() is not supported yet');
        }
        $query = $this->extend($params, array(
            'postOnly' => true,
        ));
        return $this->create_order_ws($symbol, $type, $side, $amount, $price, $query);
    }

    public function create_reduce_only_order_ws(string $symbol, string $type, string $side, float $amount, ?float $price = null, $params = array()) {
        if ($this->has['createReduceOnlyOrderWs'] === null || $this->has['createReduceOnlyOrderWs'] === false) {
            throw new NotSupported($this->id . ' createReduceOnlyOrderWs() is not supported yet');
        }
        $query = $this->extend($params, array(
            'reduceOnly' => true,
        ));
        return $this->create_order_ws($symbol, $type, $side, $amount, $price, $query);
    }

    public function create_stop_limit_order_ws(string $symbol, string $side, float $amount, float $price, float $triggerPrice, $params = array()) {
        if ($this->has['createStopLimitOrderWs'] === null || $this->has['createStopLimitOrderWs'] === false) {
            throw new NotSupported($this->id . ' createStopLimitOrderWs() is not supported yet');
        }
        $query = $this->extend($params, array(
            'stopPrice' => $triggerPrice,
        ));
        return $this->create_order_ws($symbol, 'limit', $side, $amount, $price, $query);
    }

    public function create_stop_loss_order_ws(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $stopLossPrice = null, $params = array()) {
        /**
         * @method
         * @name createStopLossOrderWs
         * @description create a trigger stop loss order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} stopLossPrice the price to trigger the stop loss order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($stopLossPrice === null) {
            throw new ArgumentsRequired($this->id . ' createStopLossOrderWs() requires a stopLossPrice argument');
        }
        $paramsExtended = $this->extend($params, array(
            'stopLossPrice' => $stopLossPrice,
        ));
        if ($this->has['createStopLossOrderWs'] !== null && $this->has['createStopLossOrderWs'] !== false) {
            return $this->create_order_ws($symbol, $type, $side, $amount, $price, $paramsExtended);
        }
        throw new NotSupported($this->id . ' createStopLossOrderWs() is not supported yet');
    }

    public function create_stop_market_order_ws(string $symbol, string $side, float $amount, float $triggerPrice, $params = array()) {
        if ($this->has['createStopMarketOrderWs'] === null || $this->has['createStopMarketOrderWs'] === false) {
            throw new NotSupported($this->id . ' createStopMarketOrderWs() is not supported yet');
        }
        $query = $this->extend($params, array(
            'stopPrice' => $triggerPrice,
        ));
        return $this->create_order_ws($symbol, 'market', $side, $amount, null, $query);
    }

    public function create_stop_order_ws(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $triggerPrice = null, $params = array()) {
        if ($this->has['createStopOrderWs'] === null || $this->has['createStopOrderWs'] === false) {
            throw new NotSupported($this->id . ' createStopOrderWs() is not supported yet');
        }
        if ($triggerPrice === null) {
            throw new ArgumentsRequired($this->id . ' createStopOrderWs() requires a stopPrice argument');
        }
        $query = $this->extend($params, array(
            'stopPrice' => $triggerPrice,
        ));
        return $this->create_order_ws($symbol, $type, $side, $amount, $price, $query);
    }

    public function create_take_profit_order_ws(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $takeProfitPrice = null, $params = array()) {
        /**
         * @method
         * @name createTakeProfitOrderWs
         * @description create a trigger take profit order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} takeProfitPrice the price to trigger the take profit order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($takeProfitPrice === null) {
            throw new ArgumentsRequired($this->id . ' createTakeProfitOrderWs() requires a takeProfitPrice argument');
        }
        $paramsExtended = $this->extend($params, array(
            'takeProfitPrice' => $takeProfitPrice,
        ));
        if ($this->has['createTakeProfitOrderWs'] !== null && $this->has['createTakeProfitOrderWs'] !== false) {
            return $this->create_order_ws($symbol, $type, $side, $amount, $price, $paramsExtended);
        }
        throw new NotSupported($this->id . ' createTakeProfitOrderWs() is not supported yet');
    }

    public function create_trailing_amount_order_ws(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $trailingAmount = null, ?float $trailingTriggerPrice = null, $params = array()) {
        /**
         * @method
         * @name createTrailingAmountOrderWs
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingAmount
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingAmount the quote amount to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($trailingAmount === null) {
            throw new ArgumentsRequired($this->id . ' createTrailingAmountOrderWs() requires a trailingAmount argument');
        }
        $params['trailingAmount'] = $trailingAmount;
        if ($trailingTriggerPrice !== null) {
            $params['trailingTriggerPrice'] = $trailingTriggerPrice;
        }
        if ($this->has['createTrailingAmountOrderWs'] !== null && $this->has['createTrailingAmountOrderWs'] !== false) {
            return $this->create_order_ws($symbol, $type, $side, $amount, $price, $params);
        }
        throw new NotSupported($this->id . ' createTrailingAmountOrderWs() is not supported yet');
    }

    public function create_trailing_percent_order_ws(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $trailingPercent = null, ?float $trailingTriggerPrice = null, $params = array()) {
        /**
         * @method
         * @name createTrailingPercentOrderWs
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingPercent
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingPercent the percent to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($trailingPercent === null) {
            throw new ArgumentsRequired($this->id . ' createTrailingPercentOrderWs() requires a trailingPercent argument');
        }
        $params['trailingPercent'] = $trailingPercent;
        if ($trailingTriggerPrice !== null) {
            $params['trailingTriggerPrice'] = $trailingTriggerPrice;
        }
        if ($this->has['createTrailingPercentOrderWs'] !== null && $this->has['createTrailingPercentOrderWs'] !== false) {
            return $this->create_order_ws($symbol, $type, $side, $amount, $price, $params);
        }
        throw new NotSupported($this->id . ' createTrailingPercentOrderWs() is not supported yet');
    }

    public function create_trigger_order_ws(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $triggerPrice = null, $params = array()) {
        /**
         * @method
         * @name createTriggerOrderWs
         * @description create a trigger stop order (type 1)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} triggerPrice the price to trigger the stop order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($triggerPrice === null) {
            throw new ArgumentsRequired($this->id . ' createTriggerOrderWs() requires a triggerPrice argument');
        }
        $paramsExtended = $this->extend($params, array(
            'triggerPrice' => $triggerPrice,
        ));
        if ($this->has['createTriggerOrderWs'] !== null && $this->has['createTriggerOrderWs'] !== false) {
            return $this->create_order_ws($symbol, $type, $side, $amount, $price, $paramsExtended);
        }
        throw new NotSupported($this->id . ' createTriggerOrderWs() is not supported yet');
    }

    public function edit_order_ws(string $id, string $symbol, string $type, string $side, ?float $amount = null, ?float $price = null, $params = array()) {
        if ($amount === null) {
            throw new ArgumentsRequired($this->id . ' editOrderWs() requires an amount argument');
        }
        $this->cancel_order_ws($id, $symbol);
        return $this->create_order_ws($symbol, $type, $side, $amount, $price, $params);
    }

    public function fetch_closed_orders_ws(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        if ($this->has['fetchOrdersWs'] !== null && $this->has['fetchOrdersWs'] !== false) {
            $orders = $this->fetch_orders_ws($symbol, $since, $limit, $params);
            return $this->filter_by($orders, 'status', 'closed');
        }
        throw new NotSupported($this->id . ' fetchClosedOrdersWs() is not supported yet');
    }

    public function fetch_my_trades_ws(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchMyTradesWs() is not supported yet');
    }

    public function fetch_open_orders_ws(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        if ($this->has['fetchOrdersWs'] !== null && $this->has['fetchOrdersWs'] !== false) {
            $orders = $this->fetch_orders_ws($symbol, $since, $limit, $params);
            return $this->filter_by($orders, 'status', 'open');
        }
        throw new NotSupported($this->id . ' fetchOpenOrdersWs() is not supported yet');
    }

    public function fetch_order_book_ws(string $symbol, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchOrderBookWs() is not supported yet');
    }

    public function fetch_order_ws(string $id, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchOrderWs() is not supported yet');
    }

    public function fetch_orders_ws(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchOrdersWs() is not supported yet');
    }

    public function fetch_position_ws(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' fetchPositionWs() is not supported yet');
    }

    public function fetch_positions_ws(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchPositions() is not supported yet');
    }

    public function fetch_ticker_ws(string $symbol, $params = array()) {
        if ($this->has['fetchTickersWs'] !== null && $this->has['fetchTickersWs'] !== false) {
            $this->load_markets();
            $market = $this->market($symbol);
            $symbolResolved = $market['symbol'];
            $tickers = $this->fetch_tickers_ws(array($symbolResolved), $params);
            $ticker = $this->safe_dict($tickers, $symbolResolved);
            if ($ticker === null) {
                throw new NullResponse($this->id . ' fetchTickerWs() could not find a ticker for ' . $symbolResolved);
            } else {
                return $ticker;
            }
        } else {
            throw new NotSupported($this->id . ' fetchTickerWs() is not supported yet');
        }
    }

    public function fetch_tickers_ws(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchTickersWs() is not supported yet');
    }

    public function fetch_trades_ws(string $symbol, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchTradesWs() is not supported yet');
    }

    public function fetch_trades(string $symbol, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchTrades() is not supported yet');
    }

    public function watch_trades(string $symbol, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchTrades() is not supported yet');
    }

    public function fetch_order_book(string $symbol, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchOrderBook() is not supported yet');
    }

    public function fetch_rest_order_book_safe(string $symbol, ?int $limit = null, $params = array()) {
        list($fetchSnapshotMaxRetries, $fetchParams) = $this->handle_option_integer_and_params($params, 'watchOrderBook', 'maxRetries', 3);
        for ($i = 0; $i < $fetchSnapshotMaxRetries; $i++) {
            try {
                $orderBook = $this->fetch_order_book($symbol, $limit, $fetchParams);
                return $orderBook;
            } catch (Exception $e) {
                if (($i + 1) === $fetchSnapshotMaxRetries) {
                    throw $e;
                }
            }
        }
        return null;
    }

    public function watch_order_book(string $symbol, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchOrderBook() is not supported yet');
    }

    public function fetch_open_interest(string $symbol, $params = array()) {
        if ($this->has['fetchOpenInterests'] !== null && $this->has['fetchOpenInterests'] !== false) {
            $openInterests = $this->fetch_open_interests(array($symbol), $params);
            $openInterest = $this->safe_dict($openInterests, $symbol);
            return $openInterest;
        } else {
            throw new NotSupported($this->id . ' fetchOpenInterest() is not supported yet');
        }
    }

    public function fetch_l2_order_book(string $symbol, ?int $limit = null, $params = array()) {
        $orderbook = $this->fetch_order_book($symbol, $limit, $params);
        return $this->extend($orderbook, array(
            'asks' => $this->sort_by($this->aggregate($orderbook['asks']), 0),
            'bids' => $this->sort_by($this->aggregate($orderbook['bids']), 0, true),
        ));
    }

    public function edit_limit_buy_order(string $id, string $symbol, float $amount, ?float $price = null, $params = array()) {
        return $this->edit_limit_order($id, $symbol, 'buy', $amount, $price, $params);
    }

    public function edit_limit_sell_order(string $id, string $symbol, float $amount, ?float $price = null, $params = array()) {
        return $this->edit_limit_order($id, $symbol, 'sell', $amount, $price, $params);
    }

    public function edit_limit_order(string $id, string $symbol, string $side, float $amount, ?float $price = null, $params = array()) {
        return $this->edit_order($id, $symbol, 'limit', $side, $amount, $price, $params);
    }

    public function edit_order(string $id, string $symbol, string $type, string $side, ?float $amount = null, ?float $price = null, $params = array()) {
        if ($amount === null) {
            throw new ArgumentsRequired($this->id . ' editOrder() requires an amount argument');
        }
        $this->cancel_order($id, $symbol);
        return $this->create_order($symbol, $type, $side, $amount, $price, $params);
    }

    public function edit_order_with_client_order_id(string $clientOrderId, string $symbol, string $type, string $side, ?float $amount = null, ?float $price = null, $params = array()) {
        $extendedParams = $this->extend($params, array(
            'clientOrderId' => $clientOrderId,
        ));
        return $this->edit_order('', $symbol, $type, $side, $amount, $price, $extendedParams);
    }

    public function fetch_position(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' fetchPosition() is not supported yet');
    }

    public function watch_positions(?array $symbols = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchPositions() is not supported yet');
    }

    public function watch_position_for_symbols(?array $symbols = null, ?int $since = null, ?int $limit = null, $params = array()) {
        return $this->watch_positions($symbols, $since, $limit, $params);
    }

    public function fetch_positions(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchPositions() is not supported yet');
    }

    public function fetch_ticker(string $symbol, $params = array()) {
        if ($this->has['fetchTickers'] !== null && $this->has['fetchTickers'] !== false) {
            $this->load_markets();
            $market = $this->market($symbol);
            $symbolResolved = $market['symbol'];
            $tickers = $this->fetch_tickers(array($symbolResolved), $params);
            $ticker = $this->safe_dict($tickers, $symbolResolved);
            if ($ticker === null) {
                throw new NullResponse($this->id . ' fetchTickers() could not find a ticker for ' . $symbolResolved);
            } else {
                return $ticker;
            }
        } else {
            throw new NotSupported($this->id . ' fetchTicker() is not supported yet');
        }
    }

    public function watch_ticker(string $symbol, $params = array()) {
        throw new NotSupported($this->id . ' watchTicker() is not supported yet');
    }

    public function fetch_tickers(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchTickers() is not supported yet');
    }

    public function watch_tickers(?array $symbols = null, $params = array()) {
        throw new NotSupported($this->id . ' watchTickers() is not supported yet');
    }

    public function fetch_order(string $id, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchOrder() is not supported yet');
    }

    public function fetch_order_with_client_order_id(string $clientOrderId, ?string $symbol = null, $params = array()) {
        /**
         * create a market order by providing the symbol, side and cost
         * @param {string} $clientOrderId client order Id
         * @param {string} $symbol unified symbol of the market to create an order in
         * @param {array} [$params] extra parameters specific to the exchange API endpoint
         * @return {array} an {@link https://docs.ccxt.com/?id=order-structure order structure}
         */
        $extendedParams = $this->extend($params, array(
            'clientOrderId' => $clientOrderId,
        ));
        return $this->fetch_order('', $symbol, $extendedParams);
    }

    public function fetch_order_status(string $id, ?string $symbol = null, $params = array()) {
        // TODO: TypeScript: change method signature by replacing
        // Promise<string> with Promise<Order['status']>.
        $order = $this->fetch_order($id, $symbol, $params);
        return $this->safe_string($order, 'status');
    }

    public function fetch_unified_order(array $order, $params = array()) {
        return $this->fetch_order($this->safe_string($order, 'id', ''), $this->safe_string($order, 'symbol'), $params);
    }

    public function create_order(string $symbol, string $type, string $side, float $amount, ?float $price = null, $params = array()) {
        throw new NotSupported($this->id . ' createOrder() is not supported yet');
    }

    public function create_trailing_amount_order(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $trailingAmount = null, ?float $trailingTriggerPrice = null, $params = array()) {
        /**
         * @method
         * @name createTrailingAmountOrder
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingAmount
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingAmount the quote amount to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($trailingAmount === null) {
            throw new ArgumentsRequired($this->id . ' createTrailingAmountOrder() requires a trailingAmount argument');
        }
        $params['trailingAmount'] = $trailingAmount;
        if ($trailingTriggerPrice !== null) {
            $params['trailingTriggerPrice'] = $trailingTriggerPrice;
        }
        if ($this->has['createTrailingAmountOrder'] !== null && $this->has['createTrailingAmountOrder'] !== false) {
            return $this->create_order($symbol, $type, $side, $amount, $price, $params);
        }
        throw new NotSupported($this->id . ' createTrailingAmountOrder() is not supported yet');
    }

    public function create_trailing_percent_order(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $trailingPercent = null, ?float $trailingTriggerPrice = null, $params = array()) {
        /**
         * @method
         * @name createTrailingPercentOrder
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingPercent
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingPercent the percent to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($trailingPercent === null) {
            throw new ArgumentsRequired($this->id . ' createTrailingPercentOrder() requires a trailingPercent argument');
        }
        $params['trailingPercent'] = $trailingPercent;
        if ($trailingTriggerPrice !== null) {
            $params['trailingTriggerPrice'] = $trailingTriggerPrice;
        }
        if ($this->has['createTrailingPercentOrder'] !== null && $this->has['createTrailingPercentOrder'] !== false) {
            return $this->create_order($symbol, $type, $side, $amount, $price, $params);
        }
        throw new NotSupported($this->id . ' createTrailingPercentOrder() is not supported yet');
    }

    public function create_market_order_with_cost(string $symbol, string $side, float $cost, $params = array()) {
        /**
         * @method
         * @name createMarketOrderWithCost
         * @description create a market order by providing the symbol, side and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} side 'buy' or 'sell'
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (($this->has['createMarketOrderWithCost'] !== null && $this->has['createMarketOrderWithCost'] !== false) || (($this->has['createMarketBuyOrderWithCost'] !== null && $this->has['createMarketBuyOrderWithCost'] !== false) && ($this->has['createMarketSellOrderWithCost'] !== null && $this->has['createMarketSellOrderWithCost'] !== false))) {
            return $this->create_order($symbol, 'market', $side, $cost, 1, $params);
        }
        throw new NotSupported($this->id . ' createMarketOrderWithCost() is not supported yet');
    }

    public function create_market_buy_order_with_cost(string $symbol, float $cost, $params = array()) {
        /**
         * @method
         * @name createMarketBuyOrderWithCost
         * @description create a market buy order by providing the symbol and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($this->safe_bool($this->options, 'createMarketBuyOrderRequiresPrice', false) || ($this->has['createMarketBuyOrderWithCost'] !== null && $this->has['createMarketBuyOrderWithCost'] !== false)) {
            return $this->create_order($symbol, 'market', 'buy', $cost, 1, $params);
        }
        throw new NotSupported($this->id . ' createMarketBuyOrderWithCost() is not supported yet');
    }

    public function create_market_sell_order_with_cost(string $symbol, float $cost, $params = array()) {
        /**
         * @method
         * @name createMarketSellOrderWithCost
         * @description create a market sell order by providing the symbol and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($this->safe_bool($this->options, 'createMarketSellOrderRequiresPrice', false) || ($this->has['createMarketSellOrderWithCost'] !== null && $this->has['createMarketSellOrderWithCost'] !== false)) {
            return $this->create_order($symbol, 'market', 'sell', $cost, 1, $params);
        }
        throw new NotSupported($this->id . ' createMarketSellOrderWithCost() is not supported yet');
    }

    public function create_trigger_order(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $triggerPrice = null, $params = array()) {
        /**
         * @method
         * @name createTriggerOrder
         * @description create a trigger stop order (type 1)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} triggerPrice the price to trigger the stop order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($triggerPrice === null) {
            throw new ArgumentsRequired($this->id . ' createTriggerOrder() requires a triggerPrice argument');
        }
        $paramsExtended = $this->extend($params, array(
            'triggerPrice' => $triggerPrice,
        ));
        if ($this->has['createTriggerOrder'] !== null && $this->has['createTriggerOrder'] !== false) {
            return $this->create_order($symbol, $type, $side, $amount, $price, $paramsExtended);
        }
        throw new NotSupported($this->id . ' createTriggerOrder() is not supported yet');
    }

    public function create_stop_loss_order(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $stopLossPrice = null, $params = array()) {
        /**
         * @method
         * @name createStopLossOrder
         * @description create a trigger stop loss order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} stopLossPrice the price to trigger the stop loss order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($stopLossPrice === null) {
            throw new ArgumentsRequired($this->id . ' createStopLossOrder() requires a stopLossPrice argument');
        }
        $paramsExtended = $this->extend($params, array(
            'stopLossPrice' => $stopLossPrice,
        ));
        if ($this->has['createStopLossOrder'] !== null && $this->has['createStopLossOrder'] !== false) {
            return $this->create_order($symbol, $type, $side, $amount, $price, $paramsExtended);
        }
        throw new NotSupported($this->id . ' createStopLossOrder() is not supported yet');
    }

    public function create_take_profit_order(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $takeProfitPrice = null, $params = array()) {
        /**
         * @method
         * @name createTakeProfitOrder
         * @description create a trigger take profit order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} takeProfitPrice the price to trigger the take profit order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ($takeProfitPrice === null) {
            throw new ArgumentsRequired($this->id . ' createTakeProfitOrder() requires a takeProfitPrice argument');
        }
        $paramsExtended = $this->extend($params, array(
            'takeProfitPrice' => $takeProfitPrice,
        ));
        if ($this->has['createTakeProfitOrder'] !== null && $this->has['createTakeProfitOrder'] !== false) {
            return $this->create_order($symbol, $type, $side, $amount, $price, $paramsExtended);
        }
        throw new NotSupported($this->id . ' createTakeProfitOrder() is not supported yet');
    }

    public function create_order_with_take_profit_and_stop_loss(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $takeProfit = null, ?float $stopLoss = null, $params = array()) {
        /**
         * @method
         * @name createOrderWithTakeProfitAndStopLoss
         * @description create an order with a stop loss or take profit attached (type 3)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} [takeProfit] the take profit price, in units of the quote currency
         * @param {float} [stopLoss] the stop loss price, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @param {string} [params.takeProfitType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.stopLossType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.takeProfitPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {string} [params.stopLossPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {float} [params.takeProfitLimitPrice] *not available on all exchanges* limit price for a limit take profit order
         * @param {float} [params.stopLossLimitPrice] *not available on all exchanges* stop loss for a limit stop loss order
         * @param {float} [params.takeProfitAmount] *not available on all exchanges* the amount for a take profit
         * @param {float} [params.stopLossAmount] *not available on all exchanges* the amount for a stop loss
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        $paramsValue = $this->set_take_profit_and_stop_loss_params($symbol, $type, $side, $amount, $price, $takeProfit, $stopLoss, $params);
        if ($this->has['createOrderWithTakeProfitAndStopLoss'] !== null && $this->has['createOrderWithTakeProfitAndStopLoss'] !== false) {
            return $this->create_order($symbol, $type, $side, $amount, $price, $paramsValue);
        }
        throw new NotSupported($this->id . ' createOrderWithTakeProfitAndStopLoss() is not supported yet');
    }

    public function create_orders(array $orders, $params = array()) {
        throw new NotSupported($this->id . ' createOrders() is not supported yet');
    }

    public function cancel_order(string $id, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' cancelOrder() is not supported yet');
    }

    public function cancel_order_with_client_order_id(string $clientOrderId, ?string $symbol = null, $params = array()) {
        /**
         * create a market order by providing the symbol, side and cost
         * @param {string} $clientOrderId client order Id
         * @param {string} $symbol unified symbol of the market to create an order in
         * @param {array} [$params] extra parameters specific to the exchange API endpoint
         * @return {array} an {@link https://docs.ccxt.com/?id=order-structure order structure}
         */
        $extendedParams = $this->extend($params, array(
            'clientOrderId' => $clientOrderId,
        ));
        return $this->cancel_order('', $symbol, $extendedParams);
    }

    public function cancel_orders(array $ids, ?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' cancelOrders() is not supported yet');
    }

    public function cancel_orders_with_client_order_ids(array $clientOrderIds, ?string $symbol = null, $params = array()) {
        /**
         * create a market order by providing the symbol, side and cost
         * @param {string[]} $clientOrderIds client order Ids
         * @param {string} $symbol unified symbol of the market to create an order in
         * @param {array} [$params] extra parameters specific to the exchange API endpoint
         * @return {array} an {@link https://docs.ccxt.com/?id=order-structure order structure}
         */
        $extendedParams = $this->extend($params, array(
            'clientOrderIds' => $clientOrderIds,
        ));
        return $this->cancel_orders(array(), $symbol, $extendedParams);
    }

    public function cancel_all_orders(?string $symbol = null, $params = array()) {
        throw new NotSupported($this->id . ' cancelAllOrders() is not supported yet');
    }

    public function cancel_unified_order(array $order, $params = array()) {
        return $this->cancel_order($this->safe_string($order, 'id', ''), $this->safe_string($order, 'symbol'), $params);
    }

    public function fetch_orders(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        if (($this->has['fetchOpenOrders'] !== null && $this->has['fetchOpenOrders'] !== false) && ($this->has['fetchClosedOrders'] !== null && $this->has['fetchClosedOrders'] !== false)) {
            throw new NotSupported($this->id . ' fetchOrders() is not supported yet, consider using fetchOpenOrders() and fetchClosedOrders() instead');
        }
        throw new NotSupported($this->id . ' fetchOrders() is not supported yet');
    }

    public function fetch_order_trades(string $id, ?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchOrderTrades() is not supported yet');
    }

    public function watch_orders(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchOrders() is not supported yet');
    }

    public function fetch_open_orders(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        if ($this->has['fetchOrders'] !== null && $this->has['fetchOrders'] !== false) {
            $orders = $this->fetch_orders($symbol, $since, $limit, $params);
            return $this->filter_by($orders, 'status', 'open');
        }
        throw new NotSupported($this->id . ' fetchOpenOrders() is not supported yet');
    }

    public function fetch_closed_orders(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        if ($this->has['fetchOrders'] !== null && $this->has['fetchOrders'] !== false) {
            $orders = $this->fetch_orders($symbol, $since, $limit, $params);
            return $this->filter_by($orders, 'status', 'closed');
        }
        throw new NotSupported($this->id . ' fetchClosedOrders() is not supported yet');
    }

    public function fetch_canceled_orders(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchCanceledOrders() is not supported yet');
    }

    public function fetch_my_trades(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' fetchMyTrades() is not supported yet');
    }

    public function watch_my_trades(?string $symbol = null, ?int $since = null, ?int $limit = null, $params = array()) {
        throw new NotSupported($this->id . ' watchMyTrades() is not supported yet');
    }

    public function create_limit_order(string $symbol, string $side, float $amount, float $price, $params = array()) {
        return $this->create_order($symbol, 'limit', $side, $amount, $price, $params);
    }

    public function create_market_order(string $symbol, string $side, float $amount, ?float $price = null, $params = array()) {
        return $this->create_order($symbol, 'market', $side, $amount, $price, $params);
    }

    public function create_limit_buy_order(string $symbol, float $amount, float $price, $params = array()) {
        return $this->create_order($symbol, 'limit', 'buy', $amount, $price, $params);
    }

    public function create_limit_sell_order(string $symbol, float $amount, float $price, $params = array()) {
        return $this->create_order($symbol, 'limit', 'sell', $amount, $price, $params);
    }

    public function create_market_buy_order(string $symbol, float $amount, $params = array()) {
        return $this->create_order($symbol, 'market', 'buy', $amount, null, $params);
    }

    public function create_market_sell_order(string $symbol, float $amount, $params = array()) {
        return $this->create_order($symbol, 'market', 'sell', $amount, null, $params);
    }

    public function create_post_only_order(string $symbol, string $type, string $side, float $amount, ?float $price = null, $params = array()) {
        if ($this->has['createPostOnlyOrder'] === null || $this->has['createPostOnlyOrder'] === false) {
            throw new NotSupported($this->id . ' createPostOnlyOrder() is not supported yet');
        }
        $query = $this->extend($params, array(
            'postOnly' => true,
        ));
        return $this->create_order($symbol, $type, $side, $amount, $price, $query);
    }

    public function create_reduce_only_order(string $symbol, string $type, string $side, float $amount, ?float $price = null, $params = array()) {
        if ($this->has['createReduceOnlyOrder'] === null || $this->has['createReduceOnlyOrder'] === false) {
            throw new NotSupported($this->id . ' createReduceOnlyOrder() is not supported yet');
        }
        $query = $this->extend($params, array(
            'reduceOnly' => true,
        ));
        return $this->create_order($symbol, $type, $side, $amount, $price, $query);
    }

    public function create_stop_order(string $symbol, string $type, string $side, float $amount, ?float $price = null, ?float $triggerPrice = null, $params = array()) {
        if ($this->has['createStopOrder'] === null || $this->has['createStopOrder'] === false) {
            throw new NotSupported($this->id . ' createStopOrder() is not supported yet');
        }
        if ($triggerPrice === null) {
            throw new ArgumentsRequired($this->id . ' create_stop_order() requires a stopPrice argument');
        }
        $query = $this->extend($params, array(
            'stopPrice' => $triggerPrice,
        ));
        return $this->create_order($symbol, $type, $side, $amount, $price, $query);
    }

    public function create_stop_limit_order(string $symbol, string $side, float $amount, float $price, float $triggerPrice, $params = array()) {
        if ($this->has['createStopLimitOrder'] === null || $this->has['createStopLimitOrder'] === false) {
            throw new NotSupported($this->id . ' createStopLimitOrder() is not supported yet');
        }
        $query = $this->extend($params, array(
            'stopPrice' => $triggerPrice,
        ));
        return $this->create_order($symbol, 'limit', $side, $amount, $price, $query);
    }

    public function create_stop_market_order(string $symbol, string $side, float $amount, float $triggerPrice, $params = array()) {
        if ($this->has['createStopMarketOrder'] === null || $this->has['createStopMarketOrder'] === false) {
            throw new NotSupported($this->id . ' createStopMarketOrder() is not supported yet');
        }
        $query = $this->extend($params, array(
            'stopPrice' => $triggerPrice,
        ));
        return $this->create_order($symbol, 'market', $side, $amount, null, $query);
    }

    public function fetch_trading_fee(string $symbol, $params = array()) {
        if ($this->has['fetchTradingFees'] === null || $this->has['fetchTradingFees'] === false) {
            throw new NotSupported($this->id . ' fetchTradingFee() is not supported yet');
        }
        $fees = $this->fetch_trading_fees($params);
        $fee = $this->safe_dict($fees, $symbol);
        return $fee;
    }
}
