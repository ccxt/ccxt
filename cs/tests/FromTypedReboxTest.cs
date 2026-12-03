using System.Collections.Generic;
using System.Threading.Tasks;

namespace Tests;

using ccxt;

public partial class BaseTest
{
    // A typed core declared as Task<List<Dictionary<string, object>>> (the return-type map in
    // build/csharpTranspiler.ts) loses its static type on the reflective await path: promiseAll
    // and callDynamically go through AsTaskOfObject -> AwaitAsObject, which hands the result to
    // the untyped pipeline. List<T> is invariant, so the generated safeList's (List<object>)
    // cast throws unless that seam reboxes the rows - the myriad fetchEvents crash.
    //
    // The rebox cannot live in FromTyped: that switch is emitted by
    // build/generateTypedCoreHelpers.py from the struct families, so a hand-added
    // List<Dictionary<string, object>> case is deleted by the next regeneration. This test
    // therefore exercises the hand-written seam and the generated safeList, not the switch.
    public async Task testFromTypedRebox()
    {
        var row = new Dictionary<string, object>() { { "id", "1" } };
        var exchange = new ccxt.Exchange();

        // reflective untype dispatcher reboxes List<Dictionary<string, object>> into List<object>
        var reboxed = ccxt.BaseExchange.FromTyped(new List<Dictionary<string, object>>() { row });
        Assert(reboxed is List<object>, "FromTyped should rebox List<Dictionary<string, object>> into a List<object>, got: " + reboxed.GetType().FullName);
        Assert(ReferenceEquals(((List<object>)reboxed)[0], row), "the rebox must keep the row references, not copy the rows");

        // safeDict reads List<Dictionary<string, object>> natively via IReadOnlyList<object> covariance
        var typedRows = new List<Dictionary<string, object>>() { row };
        var viaSafeDict = exchange.safeDict(typedRows, 0);
        Assert(ReferenceEquals(viaSafeDict, row), "safeDict must read a List<Dictionary<string, object>> row directly");

        // the crash path: a typed task awaited reflectively, then read back through safeList
        var typedTask = Task.FromResult(new List<Dictionary<string, object>>() { row });
        var awaited = await ccxt.BaseExchange.AsTaskOfObject(typedTask);
        Assert(awaited is List<object>, "the reflective await must rebox a typed dict list into a List<object>, got: " + awaited.GetType().FullName);
        var container = new Dictionary<string, object>() { { "rows", awaited } };
        var viaSafeList = exchange.safeList(container, "rows");
        Assert(viaSafeList != null && viaSafeList.Count == 1, "safeList must read the reflectively-awaited rows without an InvalidCastException");

        // the reported repro: Promise.all of two typed cores, then safeList over a result
        var gathered = await ccxt.BaseExchange.PromiseAll(new List<object>() {
            Task.FromResult(new List<Dictionary<string, object>>() { row }),
            Task.FromResult(new List<Dictionary<string, object>>() { row }),
        });
        Assert(gathered.Count == 2, "promiseAll should return one result per task");
        var gatheredContainer = new Dictionary<string, object>() { { "rows", gathered[0] } };
        var gatheredRows = exchange.safeList(gatheredContainer, "rows");
        Assert(gatheredRows != null && gatheredRows.Count == 1, "safeList must read rows gathered through promiseAll");

        // the healthy paths stay copy-free: an already-untyped list is passed through, not cloned
        var plain = new List<object>() { row };
        Assert(ReferenceEquals(ccxt.BaseExchange.FromTyped(plain), plain), "an already-untyped List<object> must pass through FromTyped unchanged");
        Assert(ReferenceEquals(await ccxt.BaseExchange.AsTaskOfObject(Task.FromResult(plain)), plain), "an already-untyped List<object> must pass through the reflective await unchanged");

        // Network fees contain separate deposit/withdraw leaves, not a single fee.
        var networkFees = new Dictionary<string, object>() {
            { "deposit", new Dictionary<string, object>() { { "fee", null }, { "percentage", null } } },
            { "withdraw", new Dictionary<string, object>() { { "fee", 3.0 }, { "percentage", false } } },
        };
        var feeData = new Dictionary<string, object>() {
            { "info", new Dictionary<string, object>() },
            { "deposit", networkFees["deposit"] },
            { "withdraw", networkFees["withdraw"] },
            { "networks", new Dictionary<string, object>() { { "BEP20", networkFees } } },
        };
        var typedFee = new DepositWithdrawFee(feeData);
        Assert(typedFee.networks["BEP20"].withdraw?.fee == 3.0, "the typed network must retain its withdrawal fee");
        Assert(typedFee.networks["BEP20"].withdraw?.percentage == false, "the typed network must retain false percentage");
        Assert(typedFee.networks["BEP20"].deposit.HasValue && typedFee.networks["BEP20"].deposit?.fee == null, "an unknown deposit fee must remain null");
        var restored = (Dictionary<string, object>)ccxt.BaseExchange.FromDepositWithdrawFee(typedFee);
        var restoredNetworks = (Dictionary<string, object>)restored["networks"];
        var restoredNetwork = (Dictionary<string, object>)restoredNetworks["BEP20"];
        var restoredWithdrawal = (Dictionary<string, object>)restoredNetwork["withdraw"];
        Assert((double)restoredWithdrawal["fee"] == 3.0, "production conversion must retain the nested withdrawal fee");
        var projected = (Dictionary<string, object>)testMainClass.detypeForComparison(typedFee);
        Assert(projected.ContainsKey("networks") && !projected.ContainsKey("BEP20"), "comparison must keep networks nested");
        var projectedNetworks = (Dictionary<string, object>)projected["networks"];
        var projectedNetwork = (Dictionary<string, object>)projectedNetworks["BEP20"];
        var projectedDeposit = (Dictionary<string, object>)projectedNetwork["deposit"];
        Assert(projectedDeposit.ContainsKey("fee") && projectedDeposit["fee"] == null, "comparison must retain explicit null fees");
        var fees = new DepositWithdrawFees(new Dictionary<string, object>() { { "ACE", feeData } });
        var projectedFees = (Dictionary<string, object>)testMainClass.detypeForComparison(fees);
        Assert(projectedFees.ContainsKey("ACE"), "the top-level currency container must still unwrap");
        var projectedFee = (Dictionary<string, object>)projectedFees["ACE"];
        Assert(projectedFee.ContainsKey("networks") && !projectedFee.ContainsKey("BEP20"), "nested networks must survive the fee container");

        // Several networks, one without a deposit leaf: every key must survive the typed
        // projection, the From -> To round trip the emulated fetchDepositWithdrawFee runs,
        // and the comparison projection; an absent leaf must stay absent.
        var multiNetworkData = new Dictionary<string, object>() {
            { "info", new Dictionary<string, object>() },
            { "networks", new Dictionary<string, object>() {
                { "BEP20", networkFees },
                { "ERC20", new Dictionary<string, object>() {
                    { "withdraw", new Dictionary<string, object>() { { "fee", 5.0 }, { "percentage", false } } },
                } },
            } },
        };
        var multiNetworkFee = new DepositWithdrawFee(multiNetworkData);
        Assert(multiNetworkFee.networks.Count == 2, "every network must be kept, got: " + multiNetworkFee.networks.Count);
        Assert(multiNetworkFee.networks["ERC20"].withdraw?.fee == 5.0, "each network must keep its own withdrawal fee");
        Assert(!multiNetworkFee.networks["ERC20"].deposit.HasValue, "an absent deposit leaf must stay absent");
        var roundTrip = ccxt.BaseExchange.ToDepositWithdrawFee(ccxt.BaseExchange.FromDepositWithdrawFee(multiNetworkFee));
        Assert(roundTrip.networks.Count == 2, "the round trip must keep every network");
        Assert(roundTrip.networks["BEP20"].withdraw?.fee == 3.0 && roundTrip.networks["BEP20"].withdraw?.percentage == false, "the round trip must keep the withdrawal leaf");
        Assert(roundTrip.networks["BEP20"].deposit.HasValue && roundTrip.networks["BEP20"].deposit?.fee == null, "the round trip must keep a present deposit leaf with an unknown fee");
        Assert(roundTrip.networks["ERC20"].withdraw?.fee == 5.0 && !roundTrip.networks["ERC20"].deposit.HasValue, "the round trip must keep the second network as it was");
        var projectedMulti = (Dictionary<string, object>)testMainClass.detypeForComparison(multiNetworkFee);
        var projectedMultiNetworks = (Dictionary<string, object>)projectedMulti["networks"];
        Assert(projectedMultiNetworks.Count == 2 && !projectedMulti.ContainsKey("ERC20"), "comparison must keep every network nested");

        var currency = new Currency {
            networks = new Dictionary<string, Network>() { { "BEP20", new Network { fee = 3.0 } } },
        };
        var projectedCurrency = (Dictionary<string, object>)testMainClass.detypeForComparison(currency);
        Assert(projectedCurrency.ContainsKey("networks") && !projectedCurrency.ContainsKey("BEP20"), "currency networks must also stay nested");
        var currencyNetworks = (Dictionary<string, object>)projectedCurrency["networks"];
        Assert((double)((Dictionary<string, object>)currencyNetworks["BEP20"])["fee"] == 3.0, "currency network fields must remain accessible");

        // String-indexed containers still unwrap, including dictionaries of lists.
        foreach (var wrapper in new object[] {
            new Tickers { tickers = new Dictionary<string, Ticker>() { { "TEST", new Ticker { last = 3.0 } } } },
            new Balances { balances = new Dictionary<string, Balance>() { { "TEST", new Balance { total = 3.0 } } } },
            new LeverageTiers { tiers = new Dictionary<string, List<LeverageTier>>() { { "TEST", new List<LeverageTier>() { new LeverageTier { maxLeverage = 3.0 } } } } },
        })
        {
            var projectedWrapper = (Dictionary<string, object>)testMainClass.detypeForComparison(wrapper);
            Assert(projectedWrapper.ContainsKey("TEST"), "string-indexed containers must keep their entries at the top level");
        }

        // createOHLCVObject returns the concrete nested OHLCV map directly.
        var rawCandles = new List<object>() {
            new List<object>() { 1700000000000L, 100.0, 110.0, 90.0, 105.0, 50.0 },
            new List<object>() { 1700000060000L, 105.0, 115.0, 100.0, 112.0, 75.0 },
        };
        Dictionary<string, Dictionary<string, List<OHLCV>>> ohlcvObj = exchange.createOHLCVObject("BTC/USDT", "1m", rawCandles);
        Assert(ohlcvObj.ContainsKey("BTC/USDT") && ohlcvObj["BTC/USDT"].ContainsKey("1m"), "createOHLCVObject must key by symbol and timeframe");
        Assert(ohlcvObj["BTC/USDT"]["1m"].Count == 2 && ohlcvObj["BTC/USDT"]["1m"][0].timestamp == 1700000000000L && ohlcvObj["BTC/USDT"]["1m"][1].close == 112.0, "createOHLCVObject must populate typed OHLCV candles");

        // Typed OHLCV lists dedupe and filter by timestamp without boxing back to List<object>.
        var dupCandles = new List<OHLCV>() {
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
