import { Exchange } from "../../../ccxt.js";
import type { Tickers } from '../../base/types.js';
declare function testFetchTickers(exchange: Exchange, skippedProperties: object, symbol: string): Promise<Tickers[]>;
export default testFetchTickers;
