using ccxt;

namespace Tests;

public partial class BaseTest
{
    public void testMarketFlagsRoundTrip()
    {
        var typed = new MarketInterface(Dict("id", "XRP_USDT", "symbol", "XRP/USDT", "type", "spot", "spot", true, "stock", true, "tokenized", true, "cfd", false));
        var market = (IDictionary<string, object>)BaseExchange.FromMarketInterfaceList(new List<MarketInterface> { typed })[0];
        foreach (var (key, expected) in new (string, object)[] { ("stock", true), ("tokenized", true), ("cfd", false) })
            Assert(market.ContainsKey(key) && Equals(market[key], expected), "FromMarketInterface must keep " + key);
    }
}
