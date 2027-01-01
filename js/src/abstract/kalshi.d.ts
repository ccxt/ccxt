import { Dict } from '../base/types.js';
import { Exchange as _Exchange } from '../base/Exchange.js';
declare abstract class Exchange extends _Exchange {
    publicGetMarkets(params?: {}): Promise<Dict>;
    publicGetMarketsTicker(params?: {}): Promise<Dict>;
    publicGetMarketsTickerOrderbook(params?: {}): Promise<Dict>;
    publicGetTrades(params?: {}): Promise<Dict>;
    publicGetFundingRatesEstimate(params?: {}): Promise<Dict>;
    publicGetFundingRatesHistorical(params?: {}): Promise<Dict>;
    privateGetBalance(params?: {}): Promise<Dict>;
    privateGetPositions(params?: {}): Promise<Dict>;
    privateGetOrdersOrderId(params?: {}): Promise<Dict>;
    privatePostOrders(params?: {}): Promise<Dict>;
    privateDeleteOrdersOrderId(params?: {}): Promise<Dict>;
}
export default Exchange;
