using System.Collections.Generic;

namespace Tests;

using ccxt;

public partial class BaseTest
{
    // typed FetchMarkets rows go back to dicts through FromMarketInterface; gate routes on stock && !tokenized
    public void testMarketFlagsRoundTrip()
    {
        var typed = new MarketInterface(new Dictionary<string, object>() { { "id", "XRP_USDT" }, { "symbol", "XRP/USDT" }, { "type", "spot" }, { "spot", true }, { "stock", true }, { "tokenized", true }, { "cfd", false } });
        var market = (IDictionary<string, object>)BaseExchange.FromMarketInterfaceList(new List<MarketInterface>() { typed })[0];
        Assert(Equals(market["stock"], true), "FromMarketInterface must keep stock");
        Assert(market.ContainsKey("tokenized") && Equals(market["tokenized"], true), "FromMarketInterface must keep tokenized");
        Assert(market.ContainsKey("cfd") && Equals(market["cfd"], false), "FromMarketInterface must keep cfd");
    }
}
