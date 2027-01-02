using ccxt;

namespace Tests;

using dict = Dictionary<string, object>;

public partial class BaseTest
{
    // Exercises the hand-written reflective-await rebox seam, detypeForComparison projections, and typed OHLCV helpers.
    public async Task testFromTypedRebox()
    {
        static dict Detype(object x) => (dict)testMainClass.detypeForComparison(x);
        var row = Dict("id", "1");
        var exchange = new Exchange();
        var typedRows = new List<dict> { row };

        var reboxed = BaseExchange.FromTyped(new List<dict> { row });
        Assert(reboxed is List<object> && ReferenceEquals(((List<object>)reboxed)[0], row), "FromTyped should rebox List<dict> into List<object> keeping row references");
        Assert(ReferenceEquals(exchange.safeDict(typedRows, 0), row), "safeDict must read a List<dict> row directly");

        var awaited = await BaseExchange.AsTaskOfObject(Task.FromResult(new List<dict> { row }));
        Assert(awaited is List<object>, "the reflective await must rebox a typed dict list into a List<object>, got: " + awaited.GetType().FullName);
        var viaSafeList = exchange.safeList(Dict("rows", awaited), "rows");
        Assert(viaSafeList != null && viaSafeList.Count == 1, "safeList must read reflectively-awaited rows without InvalidCastException");

        var plain = Row(row);
        Assert(ReferenceEquals(BaseExchange.FromTyped(plain), plain), "an already-untyped List<object> must pass through FromTyped unchanged");
        Assert(ReferenceEquals(await BaseExchange.AsTaskOfObject(Task.FromResult(plain)), plain), "an already-untyped List<object> must pass through reflective await unchanged");

        var networkFees = Dict("deposit", Dict("fee", null, "percentage", null), "withdraw", Dict("fee", 3.0, "percentage", false));
        var feeData = Dict("info", Dict(), "deposit", networkFees["deposit"], "withdraw", networkFees["withdraw"], "networks", Dict("BEP20", networkFees));
        var typedFee = new DepositWithdrawFee(feeData);
        Assert(typedFee.networks["BEP20"].withdraw?.fee == 3.0 && typedFee.networks["BEP20"].withdraw?.percentage == false, "typed network must retain withdrawal fee and false percentage");
        Assert(typedFee.networks["BEP20"].deposit.HasValue && typedFee.networks["BEP20"].deposit?.fee == null, "an unknown deposit fee must remain null");
        var projected = Detype(typedFee);
        Assert(projected.ContainsKey("networks") && !projected.ContainsKey("BEP20"), "comparison must keep networks nested");
        var projectedDeposit = (dict)((dict)((dict)projected["networks"])["BEP20"])["deposit"];
        Assert(projectedDeposit.ContainsKey("fee") && projectedDeposit["fee"] == null, "comparison must retain explicit null fees");
        var projectedFees = Detype(new DepositWithdrawFees(Dict("ACE", feeData)));
        Assert(projectedFees.ContainsKey("ACE"), "the top-level currency container must still unwrap");
        var projectedFee = (dict)projectedFees["ACE"];
        Assert(projectedFee.ContainsKey("networks") && !projectedFee.ContainsKey("BEP20"), "nested networks must survive the fee container");

        var multiNetworkFee = new DepositWithdrawFee(Dict("info", Dict(), "networks", Dict(
            "BEP20", networkFees, "ERC20", Dict("withdraw", Dict("fee", 5.0, "percentage", false)))));
        Assert(multiNetworkFee.networks.Count == 2 && multiNetworkFee.networks["ERC20"].withdraw?.fee == 5.0 && !multiNetworkFee.networks["ERC20"].deposit.HasValue, "every network must keep its own fields and absent leaves");
        var projectedMulti = Detype(multiNetworkFee);
        Assert(((dict)projectedMulti["networks"]).Count == 2 && !projectedMulti.ContainsKey("ERC20"), "comparison must keep every network nested");

        var projectedCurrency = Detype(new Currency { networks = new Dictionary<string, Network> { ["BEP20"] = new Network { fee = 3.0 } } });
        Assert(projectedCurrency.ContainsKey("networks") && !projectedCurrency.ContainsKey("BEP20"), "currency networks must also stay nested");
        Assert((double)((dict)((dict)projectedCurrency["networks"])["BEP20"])["fee"] == 3.0, "currency network fields must remain accessible");

        foreach (var wrapper in new object[]
        {
            new Tickers { tickers = new Dictionary<string, Ticker> { ["TEST"] = new Ticker { last = 3.0 } } },
            new Balances { balances = new Dictionary<string, Balance> { ["TEST"] = new Balance { total = 3.0 } } },
            new LeverageTiers { tiers = new Dictionary<string, List<LeverageTier>> { ["TEST"] = new List<LeverageTier> { new LeverageTier { maxLeverage = 3.0 } } } },
        })
            Assert(Detype(wrapper).ContainsKey("TEST"), "string-indexed containers must keep their entries at the top level");

        var rawCandles = Row(Row(1700000000000L, 100.0, 110.0, 90.0, 105.0, 50.0), Row(1700000060000L, 105.0, 115.0, 100.0, 112.0, 75.0));
        Dictionary<string, Dictionary<string, List<OHLCV>>> ohlcvObj = exchange.createOHLCVObject("BTC/USDT", "1m", rawCandles);
        Assert(ohlcvObj.ContainsKey("BTC/USDT") && ohlcvObj["BTC/USDT"].ContainsKey("1m"), "createOHLCVObject must key by symbol and timeframe");
        Assert(ohlcvObj["BTC/USDT"]["1m"].Count == 2 && ohlcvObj["BTC/USDT"]["1m"][0].timestamp == 1700000000000L && ohlcvObj["BTC/USDT"]["1m"][1].close == 112.0, "createOHLCVObject must populate typed OHLCV candles");

        var dupCandles = new List<OHLCV>
        {
            new OHLCV { timestamp = 1000L, open = 1.0, high = 2.0, low = 0.5, close = 1.5, volume = 10.0 },
            new OHLCV { timestamp = 2000L, open = 2.0, high = 3.0, low = 1.5, close = 2.5, volume = 20.0 },
            new OHLCV { timestamp = 1000L, open = 9.0, high = 9.0, low = 9.0, close = 9.0, volume = 99.0 },
        };
        IList<OHLCV> uniqueCandles = exchange.removeRepeatedElementsFromArray(dupCandles, true);
        Assert(uniqueCandles.Count == 2 && uniqueCandles[0].timestamp == 1000L && uniqueCandles[1].timestamp == 2000L, "removeRepeatedElementsFromArray<OHLCV> must dedupe by timestamp");
        List<OHLCV> filteredCandles = exchange.filterBySinceLimit(uniqueCandles, 1500L, 10L, 0);
        Assert(filteredCandles.Count == 1 && filteredCandles[0].timestamp == 2000L, "filterBySinceLimit<OHLCV> must filter by timestamp");
    }
}
