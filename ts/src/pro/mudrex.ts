
// ---------------------------------------------------------------------------

import mudrexRest from '../mudrex.js';
import { ExchangeError, NotSupported, RateLimitExceeded } from '../base/errors.js';
import { ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import type { Int, OHLCV, Strings, Ticker, Tickers, Dict, Dictionary, int } from '../base/types.js';
import type Client from '../base/ws/Client.js';

// ---------------------------------------------------------------------------

export default class mudrex extends mudrexRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchOHLCV': true,
                'watchTicker': true,
                'watchTickers': true,
            },
            'urls': {
                'api': {
                    'ws': 'wss://trade.mudrex.com/fapi/v1/price/ws/linear',
                },
            },
            'options': {
                'broker': '42ce8902-8585-448c-a1e8-0371a6ca7ca8',
            },
            'streaming': {
                'ping': this.ping,
                'keepAlive': 20000,
            },
        });
    }

    override ping (client: Client) {
        return {
            'id': this.requestId (),
            'method': 'PING',
        };
    }

    requestId (): int {
        const reqid = this.sum (this.safeInteger (this.options, 'correlationId', 0), 1);
        this.options['correlationId'] = reqid;
        return reqid;
    }

    /**
     * @ignore
     * @method
     * @description injects the broker Partner-Id into the websocket connection headers
     */
    setBrokerHeaders () {
        const brokerId = this.safeString (this.options, 'broker');
        if (brokerId === undefined) {
            return;
        }
        const wsOptions = this.safeDict (this.options, 'ws', {});
        const innerOptions = this.safeDict (wsOptions, 'options', {});
        const headers = this.safeDict (innerOptions, 'headers', {});
        headers['Partner-Id'] = brokerId;
        innerOptions['headers'] = headers;
        wsOptions['options'] = innerOptions;
        this.options['ws'] = wsOptions;
    }

    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const messageHash = 'ticker:' + symbolValue;
        const url = this.urls['api']['ws'];
        this.setBrokerHeaders ();
        const baseIdString = this.safeString (market, 'baseId', '');
        const quoteIdString = this.safeString (market, 'quoteId', '');
        let assetId: string = baseIdString.toLowerCase ();
        assetId = assetId + quoteIdString.toLowerCase ();
        const subscribe: Dict = {
            'id': this.requestId (),
            'method': 'SUBSCRIBE',
            'params': [ 'ticker@1s' ],
            'assets': [ assetId ],
        };
        const request = this.extend (subscribe, params);
        return await this.watch (url, messageHash, request, messageHash);
    }

    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const messageHashes: string[] = [];
        const assets: string[] = [];
        if (symbolsNormalized !== undefined) {
            for (let i = 0; i < symbolsNormalized.length; i++) {
                const market = this.market (symbolsNormalized[i]);
                messageHashes.push ('ticker:' + market['symbol']);
                const baseIdString = this.safeString (market, 'baseId', '');
                const quoteIdString = this.safeString (market, 'quoteId', '');
                let assetId: string = baseIdString.toLowerCase ();
                assetId = assetId + quoteIdString.toLowerCase ();
                assets.push (assetId);
            }
        }
        const url = this.urls['api']['ws'];
        this.setBrokerHeaders ();
        const subscribe: Dict = {
            'id': this.requestId (),
            'method': 'SUBSCRIBE',
            'params': [ 'ticker@1s' ],
            'assets': assets,
        };
        const request = this.extend (subscribe, params);
        const ticker = await this.watchMultiple (url, messageHashes, request, messageHashes);
        if (this.newUpdates) {
            const result: Dict = {};
            const tickerSymbol = this.safeString (ticker, 'symbol');
            if (tickerSymbol !== undefined) {
                result[tickerSymbol] = ticker;
            }
            return result;
        }
        return this.filterByArrayTickers (this.tickers, 'symbol', symbolsNormalized);
    }

    override async watchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const priceType = this.safeString (params, 'price');
        const paramsOmitted: Dict = this.omit (params, 'price');
        const interval = this.safeString (this.timeframes, timeframe, timeframe);
        if (interval !== '1s' && interval !== '1m') {
            throw new NotSupported (this.id + ' watchOHLCV() supports 1s and 1m timeframes only');
        }
        let prefix = 'kline';
        if (priceType === 'mark') {
            prefix = 'markKline';
        }
        const streamBaseId = this.safeString (market, 'baseId', '');
        const streamQuoteId = this.safeString (market, 'quoteId', '');
        const stream = prefix + '@' + interval + '@' + streamBaseId.toLowerCase () + streamQuoteId.toLowerCase ();
        const messageHash = stream;
        const url = this.urls['api']['ws'];
        this.setBrokerHeaders ();
        const subscribe: Dict = {
            'id': this.requestId (),
            'method': 'SUBSCRIBE',
            'params': [ stream ],
        };
        const request = this.extend (subscribe, paramsOmitted);
        const ohlcv: ArrayCacheByTimestamp = await this.watch (url, messageHash, request, messageHash);
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = ohlcv.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (ohlcv, since, limitResolved, 0, true);
    }

    override handleMessage (client: Client, message: Dict) {
        if (this.safeString (message, 'method') === 'PONG') {
            return;
        }
        const error = this.safeDict (message, 'error');
        if (error !== undefined) {
            this.handleErrorMessage (client, message);
            return;
        }
        const stream = this.safeString (message, 'stream');
        if (stream !== undefined) {
            if (stream.indexOf ('kline') >= 0 || stream.indexOf ('markKline') >= 0) {
                this.handleOHLCV (client, message);
            } else if (stream.indexOf ('ticker') >= 0) {
                this.handleTicker (client, message);
            }
        }
    }

    handleErrorMessage (client: Client, message: Dict) {
        const error = this.safeDict (message, 'error', {});
        const code = this.safeString (error, 'code');
        const msg = this.safeString (error, 'msg', '');
        const feedback = this.id + ' ' + msg;
        if (code === '429') {
            throw new RateLimitExceeded (feedback);
        }
        throw new ExchangeError (feedback);
    }

    handleOHLCV (client: Client, message: Dict) {
        const stream = this.safeString (message, 'stream');
        if (stream === undefined) {
            return;
        }
        const parts = stream.split ('@');
        const interval = parts[1];
        const tf = this.findTimeframe (interval);
        const data = this.safeDict (message, 'data', {});
        const s = this.safeString (data, 's');
        if (s === undefined) {
            return;
        }
        const market = this.safeMarket (s.toUpperCase ());
        const symbol = market['symbol'];
        const parsed = [
            this.safeTimestamp (data, 't'),
            this.safeNumber (data, 'o'),
            this.safeNumber (data, 'h'),
            this.safeNumber (data, 'l'),
            this.safeNumber (data, 'c'),
            this.safeNumber (data, 'v'),
        ];
        const ohlcvs: Dictionary<ArrayCacheByTimestamp> = this.safeDict (this.ohlcvs, symbol, {});
        this.ohlcvs[symbol] = ohlcvs;
        let stored = ((tf !== undefined) && (tf in ohlcvs)) ? ohlcvs[tf] : undefined;
        if (stored === undefined) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            stored = new ArrayCacheByTimestamp (limit);
            if (symbol !== undefined && tf !== undefined) {
                this.ohlcvs[symbol][tf] = stored;
            }
        }
        stored.append (parsed);
        const messageHash = stream;
        client.resolve (stored, messageHash);
    }

    handleTicker (client: Client, message: Dict) {
        const data: Dict[] = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const t = data[i];
            const s = this.safeString (t, 's');
            if (s === undefined) {
                continue;
            }
            const market = this.safeMarket (s.toUpperCase ());
            const symbol = market['symbol'];
            const timestamp = this.milliseconds ();
            const last = this.safeNumber (t, 'p');
            const result = this.safeTicker ({
                'symbol': symbol,
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
                'last': last,
                'close': last,
                'info': t,
            });
            this.tickers[symbol] = result;
            const messageHash = 'ticker:' + symbol;
            client.resolve (result, messageHash);
            client.resolve (result, 'tickers');
        }
    }
}
