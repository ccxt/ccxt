// NO_AUTO_TRANSPILE
// Offline OrderRouter suite (C#): shared fixture contract, direct invariants, and stubbed Execute/FetchRoute tests.

using System.Collections;
using System.Globalization;
using ccxt;

namespace Tests;

using dict = Dictionary<string, object>;
using list = List<object>;

public class OrderRouterTest
{
    private const double Tolerance = 1e-9;
    private static dict fixture = null;
    private static int failures, passes, testRequestIdCounter;

    public static int RunAll()
    {
        failures = passes = 0;
        fixture = LoadFixture();
        // 1. shared fixture — cross-language contract
        Run("fixture: buildExecutionPlan", () => RunCases("planCases", (r, tc, id) =>
            AssertMatches(r.BuildExecutionPlan(RouteNamed((string)tc["route"]), tc["options"] as dict), tc["expected"], "planCase " + id)));
        Run("fixture: buildExecutionPlan is deterministic and does not mutate its input", () => RunCases("planCases", (r, tc, id) =>
        {
            var route = RouteNamed((string)tc["route"]); var before = Stringify(route);
            var first = r.BuildExecutionPlan(route, tc["options"] as dict);
            AssertMatches(r.BuildExecutionPlan(route, tc["options"] as dict), first, "planCase " + id + " repeated");
            EqualString(Stringify(route), before, "planCase " + id + ": the route was mutated");
        }));
        Run("fixture: checkExecutionPlanSafety", () => RunCases("safetyCases", (r, tc, id) =>
        {
            var plan = r.BuildExecutionPlan(RouteNamed((string)tc["route"]), tc["planOptions"] as dict);
            var v = r.CheckExecutionPlanSafety(plan, FixtureSection("marketSets")[(string)tc["markets"]] as dict, tc["options"] as dict);
            AssertMatches(v.Cast<object>().ToList(), tc["expected"], "safetyCase " + id);
        }));
        Run("fixture: reconcileExecutionStep", () => RunCases("reconcileCases", (r, tc, id) =>
        {
            var plan = tc.ContainsKey("plan") ? FixtureSection("plans")[(string)tc["plan"]] as dict
                : r.BuildExecutionPlan(RouteNamed((string)tc["route"]), tc["planOptions"] as dict);
            AssertMatches(r.ReconcileExecutionStep(plan, ToInt(tc["stepIndex"]), ToDouble(tc["realisedOut"])), tc["expected"], "reconcileCase " + id);
        }));
        Run("fixture: a sequence of reconciliations on one hop", FixtureReconcileSequence);
        Run("fixture: buildUnwindPlan", () => RunCases("unwindCases", (r, tc, id) =>
            AssertMatches(r.BuildUnwindPlan(FixtureSection("reports")[(string)tc["report"]] as dict), tc["expected"], "unwindCase " + id)));
        Run("fixture: numberAt reads one number grammar in all six languages", () => RunCases("numberCases", (r, tc, id) =>
            EqualNumber(r.NumberAt(tc["container"], (string)tc["key"], ToDouble(tc["default"])), ToDouble(tc["expected"]), "numberCase " + id)));
        Run("fixture: formatNumber spells one number one way in all six languages", () => RunCases("formatNumberCases", (r, tc, id) =>
            EqualString(r.FormatNumber(ToDouble(tc["value"])), (string)tc["expected"], "formatNumberCase " + id)));
        RunAsync("fixture: a fee in the acquired asset resizes what the next hop is sized on", FixtureFeeNetting);
        Run("a route that does not run from the requested asset to the requested asset is refused", () =>
        {
            var route = OneLegRoute("buy", "BTC", "USDT", 0.1, 100); route["clientRequestedFrom"] = "USDT"; route["clientRequestedTo"] = "ETH";
            RefusesPlan(route, "produces BTC, not the requested ETH", "a produces mismatch");
        });
        Run("a route that spends an asset the caller never offered is refused", () =>
        {
            var route = OneLegRoute("buy", "BTC", "USDT", 0.1, 100); route["clientRequestedFrom"] = "EUR"; route["clientRequestedTo"] = "BTC";
            RefusesPlan(route, "spends USDT, not the requested EUR", "a spends mismatch");
        });
        Run("a bridged route whose hops do not connect is refused", () =>
        {
            var route = TwoHopRoute(); var second = (dict)((list)route["hops"])[1]; // mutate in place (ToDict copies)
            second["base"] = "DOGE"; second["quote"] = "EUR";
            RefusesPlan(route, "spends DOGE but the previous hop produced BTC", "a broken chain");
        });
        Run("a well-formed route still plans normally", () =>
        {
            var route = OneLegRoute("buy", "BTC", "USDT", 0.1, 100); route["clientRequestedFrom"] = "USDT"; route["clientRequestedTo"] = "BTC";
            if (ToList(NewRouter().BuildExecutionPlan(route, new dict())["steps"]).Count != 1) throw new Exception("a coherent route still plans");
        });
        // 2. invariants
        Run("constructor: the service is public, and maxNotionalUsd is an opt-in guardrail at any size", ConstructorGuards);
        Run("a hand-built plan carrying only the required fields is executable", () =>
        {
            var plan = D("requestId", "hand-built-0001", "calculatedAt", 1700000000000.0, "steps", L(
                D("exchangeId", "stub", "symbol", "BTC/USDT", "side", "buy", "amount", 1.0, "base", "BTC", "quote", "USDT", "hopIndex", 0.0, "expectedPrice", 100.0)));
            var blocking = NewRouter().CheckExecutionPlanSafety(plan, BoundedStubMarkets(), D("usdRates", Usdt()))
                .Where(v => (bool)v["blocking"]).Select(v => (string)v["code"]).ToList();
            Ok(blocking.Count == 0, "the manual's own minimal plan must not be refused: " + string.Join(", ", blocking));
        });
        Run("the derived limit price and notional follow amount and expectedPrice", () =>
        {
            var r = NewRouter(); var step = D("amount", 2.0, "expectedPrice", 100.0);
            EqualNumber(r.StepLimitPrice(step), 100, "limitPrice fallback"); EqualNumber(r.StepNotionalQuote(step), 200, "notionalQuote fallback");
            var exp = D("amount", 2.0, "expectedPrice", 100.0, "limitPrice", 99.0, "notionalQuote", 1.0);
            EqualNumber(r.StepLimitPrice(exp), 99, "explicit limitPrice"); EqualNumber(r.StepNotionalQuote(exp), 1, "explicit notionalQuote");
        });
        Run("the limit price sits on the side that costs you, and only there", () =>
        {
            var r = NewRouter();
            EqualNumber(StepNumber(Plan(r, "buy", 1, 100, D("slippageBps", 100.0)), 0, "limitPrice"), 101, "buy pays up to 1% more");
            EqualNumber(StepNumber(Plan(r, "sell", 1, 100, D("slippageBps", 100.0)), 0, "limitPrice"), 99, "sell accepts down to 1% less");
            EqualNumber(StepNumber(Plan(r, "buy", 1, 100, D("slippageBps", 0.0)), 0, "limitPrice"), 100, "zero slippage is expectedPrice");
        });
        Run("a cap that IS set binds exactly, at whatever size, and includes the slippage", NotionalCap);
        Run("with no cap set, no notional check runs at all", () =>
        {
            var r = NewRouter(); var large = Plan(r, "buy", 1000, 100, D("slippageBps", 0.0)); var m = PermissiveStubMarkets();
            EqualNumber(r.CheckExecutionPlanSafety(large, m, D("usdRates", Usdt())).Count, 0, "100k USD passes uncapped");
            EqualNumber(r.CheckExecutionPlanSafety(large, m, new dict()).Count, 0, "needs no usdRates");
        });
        Run("a step that cannot be valued in USD BLOCKS when a cap is in force — it is never skipped", UnvaluableBlocks);
        Run("USDT is not assumed to be one dollar; USD is", () =>
        {
            var r = NewRouter(); var plan = Plan(r, "buy", 0.1, 100, D("slippageBps", 0.0)); var m = PermissiveStubMarkets();
            var v = r.CheckExecutionPlanSafety(plan, m, D("usdRates", D("USD", 1.0), "maxNotionalUsd", 25.0));
            EqualNumber(v.Count, 1, "one violation"); EqualString((string)v[0]["code"], "notional_unvaluable", "stablecoin peg not assumed");
            EqualNumber(r.CheckExecutionPlanSafety(plan, m, D("usdRates", D("USDT", 0.4), "maxNotionalUsd", 25.0)).Count, 0, "depegged rate respected");
        });
        Run("an empty plan is not a safe plan", () =>
        {
            var r = NewRouter(); var plan = r.BuildExecutionPlan(RouteNamed("unroutable"), new dict());
            EqualNumber(ToList(plan["steps"]).Count, 0, "unroutable has no steps");
            var v = r.CheckExecutionPlanSafety(plan, PermissiveStubMarkets(), D("usdRates", Usdt()));
            EqualNumber(v.Count, 1, "one violation"); Expect(v[0], ("code", "empty_plan"), ("blocking", true));
        });
        Run("reconcileExecutionStep never scales a downstream order UP", () =>
        {
            var r = NewRouter(); var over = r.ReconcileExecutionStep(r.BuildExecutionPlan(RouteNamed("multiHop"), new dict()), 0, 1000000);
            Expect(over, ("scale", 1), ("verdict", "proceed"));
            var ds = ToDict(ToList(over["resizedSteps"])[0]);
            EqualNumber(ToDouble(ds["amount"]), ToDouble(ds["previousAmount"]), "downstream untouched");
        });
        Run("reconcileExecutionStep halts on a total miss and on an over-tolerance shortfall", ReconcileHalts);
        Run("a fee the router already subtracted is not subtracted a second time", FeeIsNotDoubleSubtracted);
        RunAsync("a router that ignored the balances is caught, including when the wallet is empty", BalancesEchoIsVerified);
        RunAsync("a caller-chosen audit id travels as x-request-id", async () =>
        {
            var rec = Rec(); await rec.FetchRoute("USDT", "BTC", D("amountIn", 10.0, "requestId", "caller-chosen-id"));
            EqualString(rec.lastRequestId, "caller-chosen-id", "audit id reaches Request");
            Ok(!rec.lastUrl.Contains("requestId", StringComparison.Ordinal), "not a query parameter");
        });
        Run("userAgent is parsed from config, empty by default", () =>
        {
            EqualString(new OrderRouter(new dict()).userAgent, "", "empty default");
            EqualString(new OrderRouter(D("userAgent", "ccxt-mcp/1.0.0 (ccxt 4.0.0)")).userAgent, "ccxt-mcp/1.0.0 (ccxt 4.0.0)", "configured userAgent");
        });
        Run("streamUrl upgrades the scheme, and close codes keep the REST vocabulary", StreamUrlAndCloseCodes);
        Run("buildUnwindPlan is never automatic and never nets across venues", UnwindNeverNetsAcrossVenues);
        Run("a buy-side unwind order never spends more quote than the residual actually holds", UnwindBuyIsFundable);
        // 3. execute — stub venues only
        Run("balances accept the shape a caller actually writes", BalancesShapes);
        RunAsync("plan-shaping options with a built plan are refused, not ignored", () =>
            Rejects<BadRequest>(() => NewRouter().Execute(Plan(NewRouter()), Venues(new StubVenue("stub")), D("slippageBps", 1000.0, "usdRates", Usdt())), "shaping refused"));
        RunAsync("a cap with no way to value the trade says which half is missing", async () =>
        {
            var named = false;
            try { await NewRouter().Execute(Plan(NewRouter()), Venues(new StubVenue("stub")), D("maxNotionalUsd", 25.0)); }
            catch (Exception e) { named = e.Message.Contains("usdRates", StringComparison.Ordinal); }
            Ok(named, "refusal names missing half");
        });
        RunAsync("execute places orders: calling it is the instruction, not a flag beside it", ExecutePlacesByDefault);
        RunAsync("a rehearsal is asked for once, by dryRun, and places nothing", RehearsalIsDryRun);
        RunAsync("dry_run is no longer a strategy: how and whether are separate fields", () =>
            Rejects<BadRequest>(() => NewRouter().Execute(Plan(NewRouter()), Venues(new StubVenue("stub")), Opts("dry_run")), "dry_run is not a strategy"));
        RunAsync("execute refuses to go live without a way to value the trade in USD — when a cap is set", RefusesLiveWithoutRates);
        RunAsync("execute refuses to go live above a cap the caller set", RefusesLiveAboveTheCap);
        RunAsync("sequential places IOC limit orders in plan order", SequentialPlacesIoc);
        RunAsync("sequential obeys the halt verdict and never starts the next hop", SequentialObeysHalt);
        RunAsync("a market order needs BOTH a venue that cannot do IOC and an explicit opt-in", MarketOrdersNeedBoth);
        RunAsync("a resting order on an immediate path is cancelled, and a cancel that fails halts the route", ARestingOrderIsCancelled);
        RunAsync("parallel_within_hop contains a failing leg instead of abandoning its siblings", ParallelContainsFailure);
        RunAsync("best_effort refuses multi-hop and demands both of its acknowledgements", BestEffortRefusals);
        RunAsync("best_effort stops at maxOrders and never halts", BestEffortMaxOrders);
        Run("a per-call cap overrides the client-level one, in both directions", PerCallCapOverrides);
        RunAsync("best_effort derives the hop count from the steps, not from a key the plan may not carry", BestEffortDerivesHopCount);
        RunAsync("venueSupportsIoc reads the dictionary of booleans every real exchange declares", VenueSupportsIocReadsADictionary);
        RunAsync("limit_protected keeps the fill from an order the venue canceled on the last poll", LimitProtectedKeepsAVenueSideCancelFill);
        RunAsync("limit_protected refuses a non-positive pollIntervalMs before placing anything", LimitProtectedRefusesAZeroPollInterval);
        RunAsync("a failure after createOrder still reports the order id and an open order", OrderIdSurvivesAFailureAfterCreate);
        RunAsync("an unknown strategy is refused even in dry run", () =>
            Rejects<BadRequest>(() => NewRouter().Execute(Plan(NewRouter()), new Dictionary<string, Exchange>(), D("strategy", "yolo")), "unknown strategy refused"));
        RunAsync("a live plan with no identity is refused, and an idempotencyKey supplies one", LiveRequiresAnIdentity);
        RunAsync("execute never sets a clientOrderId: the venue keeps its own, and a caller-supplied one travels untouched", ClientOrderIdIsNeverInjected);
        RunAsync("the same plan is refused on a second live execution, and only an explicit opt-in overrides it", ReexecutionIsRefused);
        RunAsync("a dry run never consumes a plan, and a halted live run always does", DryRunDoesNotConsumeAPlan);
        RunAsync("the re-execution ledger is bounded, evicts oldest-first, and says so by re-allowing an evicted plan", LedgerIsBounded);
        RunAsync("a plan carries its age, and a stale one is refused only when asked", PlanAgeIsReportedAndRefusedOnlyWhenAsked);
        RunAsync("atomic_ish demands the whole route pre-funded", AtomicIshDemandsPrefunding);
        RunAsync("a fee charged in the acquired asset is netted out of what the hop carries forward", FeeInAcquiredAssetIsNetted);
        // 4. fetchRoute request shaping
        RunAsync("fetchRoute refuses neither-or-both amounts before touching the network", async () =>
        {
            var rec = Rec(new dict());
            await Rejects<BadRequest>(() => rec.FetchRoute("USDT", "BTC", new dict()), "neither amount refused");
            await Rejects<BadRequest>(() => rec.FetchRoute("USDT", "BTC", D("amountIn", 1.0, "amountOut", 1.0)), "both amounts refused");
            EqualString(rec.lastUrl, "", "neither reached wire");
        });
        RunAsync("fetchRoute builds a deterministic query", async () =>
        {
            var rec = Rec(baseUrl: "https://example.test/api/");
            await rec.FetchRoute("usdt", "btc", D("amountIn", 0.001, "strategy", "split_capped", "maxVenues", 3, "exchanges", L("binance", "kraken"), "certified", true));
            EqualString(rec.lastUrl, "https://example.test/api/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true", "deterministic query");
            EqualString(rec.lastMethod, "GET", "no holdings stays GET");
        });
        RunAsync("a route carrying balances is POSTed, and the holdings never appear in the url", FetchRouteBalancesArePosted);
        RunAsync("an empty-string balances value is still holdings, and still goes by POST", async () =>
        {
            var rec = Rec(D("hops", L(), "balanceEntryCount", 0), "https://example.test/api");
            await rec.FetchRoute("usdt", "btc", D("amountIn", 10.0, "balances", ""));
            EqualString(rec.lastMethod, "POST", "empty holdings POSTed"); EqualString((string)rec.lastBody["balances"], "", "empty balances in body");
        });
        RunAsync("the read-only endpoints each hit their own path and unwrap their own envelope", ReadOnlyEndpointsHitTheirOwnPaths);
        RunAsync("fetchRouteWithBalances skips zeros, sorts largest first and reports what it dropped", BalancesSkipsAndSorts);
        RunAsync("fetchRouteWithBalances refuses a route computed against balances the router ignored", async () =>
        {
            await Rejects<ExchangeError>(() => Rec().FetchRouteWithBalances("USDT", "BTC", Venues(new StubVenue("stub")), D("amountIn", 10.0)), "ignored balances refused");
            var route = await Rec().FetchRouteWithBalances("USDT", "BTC", Venues(new StubVenue("stub")), D("amountIn", 10.0, "requireBalancesApplied", false));
            EqualString((string)route["balancesUsed"], "stub.USDT:1000,stub.BTC:1", "balances still built");
        });
        RunAsync("fetchRouteWithBalances trims to the router 64-entry cap, dropping the smallest", BalancesEntryCap);
        RunAsync("onStep sees every step and can stop the route", OnStepSeesEveryStepAndCanStop);
        RunAsync("an onStep that throws is recorded, and does not take the run down with it", OnStepThatThrowsIsRecorded);
        RunAsync("onStep can only narrow: it cannot resume a route the reconciliation already halted", OnStepCanOnlyNarrow);
        RunAsync("retryFailedSteps re-places a rejected step as a fresh order, and never retries an unknown outcome", RetryPlacesAFreshOrder);
        Run("formatNumber never emits exponent notation", () =>
        {
            var r = NewRouter(); Throws<BadRequest>(() => r.FormatNumber(1e21), "1e21 refused");
            foreach (var (v, exp, msg) in new (double, string, string)[] { (0.0000001, "0.0000001", "small"), (0, "0", "zero"), (1000000, "1000000", "million"), (0.5, "0.5", "half"), (1e-15, "0", "below 12th decimal") })
                EqualString(r.FormatNumber(v), exp, msg);
        });
        RunAsync("options.live is refused, not ignored: the old knob cannot silently place orders", async () =>
        {
            var r = NewRouter(); var plan = Plan(r); var v = new StubVenue("stub");
            await Rejects<BadRequest>(() => r.Execute(plan, Venues(v), D("live", false, "usdRates", Usdt())), "live: false refused");
            await Rejects<BadRequest>(() => r.Execute(plan, Venues(v), D("live", true, "usdRates", Usdt())), "live: true refused");
            NoCalls(v, "refused before reaching venue");
        });
        RunAsync("a wallet read that straddles an invalidation never becomes the cache", BalanceGenerationGuard);
        Run("watchRoute applies the same venue filter fetchRoute does", StreamUrlAppliesTheVenueFilter);
        Run("joinBalances spells an unqualified holding without a leading dot", () =>
        {
            var r = NewRouter();
            EqualString(r.JoinBalances(L(D("asset", "USDT", "amount", 100.0))), "USDT:100", "no leading dot");
            EqualString(r.JoinBalances(L(D("exchangeId", "mexc", "asset", "USDT", "amount", 100.0))), "mexc.USDT:100", "qualified dot");
        });
        Console.WriteLine($"[C#] OrderRouter: {passes.ToString(CultureInfo.InvariantCulture)} passed, {failures.ToString(CultureInfo.InvariantCulture)} failed");
        return failures;
    }

    private static void Run(string name, Action body)
    {
        try { body(); passes++; Console.WriteLine("  ok   " + name); }
        catch (Exception e) { failures++; Console.WriteLine("  FAIL " + name + "\n       " + e.Message); }
    }
    private static void RunAsync(string name, Func<Task> body) => Run(name, () => body().GetAwaiter().GetResult());

    // assertions & value helpers
    private class AssertionError : Exception { public AssertionError(string message) : base(message) { } }
    private static void Ok(bool cond, string msg) { if (!cond) throw new AssertionError(msg); }
    private static void EqualString(string actual, string expected, string msg) { if (actual != expected) throw new AssertionError($"{msg}: expected \"{expected}\", got \"{actual}\""); }
    private static void EqualNumber(double actual, double expected, string msg) { if (!NumbersMatch(actual, expected)) throw new AssertionError($"{msg}: expected {Describe(expected)}, got {Describe(actual)}"); }
    private static void EqualBool(bool actual, bool expected, string msg) { if (actual != expected) throw new AssertionError($"{msg}: expected {(expected ? "true" : "false")}, got {(actual ? "true" : "false")}"); }
    private static void Expect(dict d, params (string k, object v)[] checks)
    {
        foreach (var (k, v) in checks)
            if (v is string s) EqualString((string)d[k], s, k);
            else if (v is bool b) EqualBool((bool)d[k], b, k);
            else EqualNumber(ToDouble(d[k]), ToDouble(v), k);
    }
    private static void CheckCaught<T>(Exception e, string msg) where T : Exception { if (e is not T) throw new AssertionError($"{msg}: expected {typeof(T).Name}, got {e.GetType().Name} ({e.Message})"); }
    private static void Throws<T>(Action body, string msg) where T : Exception { try { body(); } catch (Exception e) { CheckCaught<T>(e, msg); return; } throw new AssertionError($"{msg}: expected {typeof(T).Name}, nothing was thrown"); }
    private static async Task Rejects<T>(Func<Task> body, string msg) where T : Exception { try { await body(); } catch (Exception e) { CheckCaught<T>(e, msg); return; } throw new AssertionError($"{msg}: expected {typeof(T).Name}, nothing was thrown"); }

    private static bool NumbersMatch(double a, double b)
    {
        if (a == b) return true;
        if (double.IsInfinity(a) || double.IsInfinity(b) || double.IsNaN(a) || double.IsNaN(b)) return false;
        return Math.Abs(a - b) <= Tolerance * Math.Max(1.0, Math.Max(Math.Abs(a), Math.Abs(b)));
    }

    private static void AssertMatches(object actual, object expected, string where)
    {
        if (IsList(expected))
        {
            Ok(IsList(actual), where + ": expected an array");
            var exp = ToList(expected); var act = ToList(actual);
            EqualNumber(act.Count, exp.Count, where + ": array length");
            for (var i = 0; i < exp.Count; i++) AssertMatches(act[i], exp[i], $"{where}[{i.ToString(CultureInfo.InvariantCulture)}]");
            return;
        }
        if (IsDict(expected))
        {
            Ok(IsDict(actual) && !IsList(actual), where + ": expected an object, got " + Describe(actual));
            var exp = ToDict(expected); var act = ToDict(actual);
            foreach (var e in exp) Ok(act.ContainsKey(e.Key), where + ": missing key " + e.Key);
            foreach (var e in act) Ok(exp.ContainsKey(e.Key), where + ": unexpected key " + e.Key);
            foreach (var e in exp) AssertMatches(act[e.Key], e.Value, where + "." + e.Key);
            return;
        }
        if (IsNumber(expected)) { Ok(IsNumber(actual), where + ": expected a number, got " + Describe(actual)); EqualNumber(ToDouble(actual), ToDouble(expected), where); return; }
        if (expected is bool eb) { Ok(actual is bool, where + ": expected a boolean, got " + Describe(actual)); EqualBool((bool)actual, eb, where); return; }
        if (expected is string es) { Ok(actual is string, where + ": expected a string, got " + Describe(actual)); EqualString((string)actual, es, where); return; }
        Ok(actual == null && expected == null, $"{where}: expected {Describe(expected)}, got {Describe(actual)}");
    }

    private static bool IsList(object v) => v is IList;
    private static bool IsDict(object v) => v is IDictionary<string, object>;
    private static bool IsNumber(object v) => v is double or float or decimal or int or long or short or uint or ulong or ushort or byte or sbyte;
    private static list ToList(object v) => v is IList l ? l.Cast<object>().ToList() : new list();
    private static dict ToDict(object v) => v is IDictionary<string, object> d ? new dict(d) : new dict();
    private static double ToDouble(object v) => Convert.ToDouble(v, CultureInfo.InvariantCulture);
    private static int ToInt(object v) => Convert.ToInt32(v, CultureInfo.InvariantCulture);
    private static dict D(params object[] kv) { var d = new dict(); for (var i = 0; i < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1]; return d; }
    private static list L(params object[] items) => new(items);
    private static dict Usdt() => D("USDT", 1.0);
    private static dict Opts(string strategy = "sequential", params object[] extra) { var d = D("strategy", strategy, "usdRates", Usdt()); for (var i = 0; i < extra.Length; i += 2) d[(string)extra[i]] = extra[i + 1]; return d; }
    private static dict Step(dict container, int i = 0) => ToDict(ToList(container["steps"])[i]);
    private static double StepNumber(dict plan, int i, string key) => ToDouble(Step(plan, i)[key]);
    private static dict Leg(string ex, double amt = 0.1, double px = 100.0) => D("exchangeId", ex, "amount", amt, "averagePrice", px, "effectivePrice", px);
    private static dict Features(object tif) => D("spot", D("createOrder", D("timeInForce", tif)));
    private static dict StubOrd(string status, double filled, double avg, double cost, string id = "stub-order") => D("id", id, "status", status, "filled", filled, "average", avg, "cost", cost);
    private static dict Plan(OrderRouter r, string side = "buy", double amt = 0.2, double px = 100, dict opts = null, string b = "BTC", string q = "USDT") => r.BuildExecutionPlan(OneLegRoute(side, b, q, amt, px), opts ?? new dict());
    private static RecordingRouter Rec(dict body = null, string baseUrl = null) => new(baseUrl == null ? D("apiKey", "k") : D("apiKey", "k", "baseUrl", baseUrl), body ?? D("hops", L()));
    private static void NoCalls(StubVenue v, string msg) => EqualCalls(v.calls, new(), msg);
    private static void NoCreateCalls(StubVenue v) { foreach (var c in v.calls) Ok(!c.Contains("createOrder", StringComparison.Ordinal), "no order was placed"); }
    private static void RunCases(string name, Action<OrderRouter, dict, string> fn) { var r = NewRouter(); foreach (var c in FixtureCases(name)) { var tc = ToDict(c); fn(r, tc, (string)tc["id"]); } }

    private static string Describe(object v) => v switch
    {
        null => "null", bool b => b ? "true" : "false", string s => $"\"{s}\"",
        _ when IsNumber(v) => ToDouble(v).ToString("R", CultureInfo.InvariantCulture),
        _ when IsList(v) => "an array of " + ToList(v).Count.ToString(CultureInfo.InvariantCulture),
        _ when IsDict(v) => "an object {" + string.Join(", ", ToDict(v).Keys) + "}", _ => v.GetType().Name,
    };

    private static string Stringify(object v) => v switch
    {
        null => "null", bool b => b ? "true" : "false", string s => $"\"{s}\"",
        _ when IsNumber(v) => ToDouble(v).ToString("R", CultureInfo.InvariantCulture),
        _ when IsList(v) => "[" + string.Join(",", ToList(v).Select(Stringify)) + "]",
        _ when IsDict(v) => "{" + string.Join(",", ToDict(v).OrderBy(e => e.Key, StringComparer.Ordinal).Select(e => $"\"{e.Key}\":{Stringify(e.Value)}")) + "}", _ => v.ToString(),
    };

    public static dict LoadFixture()
    {
        var rel = Path.Combine("ts", "src", "test", "base", "fixtures", "orderRouter.json");
        var path = FindUpwards(AppContext.BaseDirectory, rel);
        if (path == "") path = FindUpwards(Directory.GetCurrentDirectory(), rel);
        if (path == "") throw new AssertionError($"could not find {rel} above {AppContext.BaseDirectory} or {Directory.GetCurrentDirectory()}");
        return JsonHelper.Deserialize(File.ReadAllText(path)) as dict ?? throw new AssertionError("the OrderRouter fixture is not a JSON object: " + path);
    }
    private static string FindUpwards(string start, string rel)
    {
        for (var dir = new DirectoryInfo(start); dir != null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, rel))) return Path.Combine(dir.FullName, rel);
        return "";
    }
    private static dict FixtureSection(string name) { var s = fixture[name] as dict; Ok(s != null, "the fixture has a " + name + " section"); return s; }
    private static list FixtureCases(string name) { var c = ToList(fixture[name]); Ok(c.Count > 0, "the fixture has " + name); return c; }
    private static dict RouteNamed(string name) => FixtureSection("routes")[name] as dict;
    private static OrderRouter NewRouter() => new(D("apiKey", "test-key"));
    private static string NextTestRequestId() => "test-req-" + (++testRequestIdCounter).ToString(CultureInfo.InvariantCulture);
    private static Dictionary<string, Exchange> Venues(params Exchange[] instances) => instances.ToDictionary(e => (string)e.id, e => e);
    private static void EqualCalls(List<string> actual, List<string> expected, string msg)
    {
        EqualNumber(actual.Count, expected.Count, $"{msg}: call count ({string.Join(", ", actual)})");
        for (var i = 0; i < expected.Count; i++) EqualString(actual[i], expected[i], $"{msg}: call {i.ToString(CultureInfo.InvariantCulture)}");
    }

    private class PinnedClockRouter : OrderRouter { public double pinned; public PinnedClockRouter(dict config) : base(config) { } public override double NowMs() => pinned; }
    public class RecordingRouter : OrderRouter
    {
        public string lastUrl = "", lastMethod = "", lastRequestId = ""; public dict lastBody, body;
        public RecordingRouter(dict config, dict body) : base(config) => this.body = body;
        public override Task<dict> Request(string url, string method = "GET", dict requestBody = null, string requestId = "")
        { lastUrl = url; lastMethod = method; lastBody = requestBody; lastRequestId = requestId; return Task.FromResult(body); }
    }

    public class StubVenue : Exchange
    {
        public List<string> calls = new(); public List<dict> paramsSeen = new(), fetchOrderResults = new();
        public double fillRatio = 1; public bool failCreate, timeoutCreate, fetchOrderThrows, cancelThrows;
        public int failCreateTimes; public dict balanceOverride, feeOverride; public list tradeFeesOverride;
        public string createdStatus = ""; public OrderRouter invalidateDuringRead;
        public StubVenue(string id, double fillRatio = 1, bool failCreate = false) : base(null)
        { this.id = id; this.fillRatio = fillRatio; this.failCreate = failCreate; markets = StubMarket(); features = Features(L("GTC", "IOC")); }
        public override async Task<ccxt.Order> FetchOrder(string id, string symbol = null, IDictionary<string, object> parameters = null)
        {
            calls.Add("fetchOrder:" + id); await Task.CompletedTask;
            if (fetchOrderThrows) throw new ExchangeError("stub cannot read the order back");
            if (fetchOrderResults.Count > 0) { var next = fetchOrderResults[0]; fetchOrderResults.RemoveAt(0); return new ccxt.Order(next); }
            return new ccxt.Order(StubOrd("closed", 0.0, 0.0, 0.0, id));
        }
        public override async Task<ccxt.Order> CancelOrder(string id, string symbol = null, IDictionary<string, object> parameters = null)
        {
            calls.Add("cancelOrder:" + id); await Task.CompletedTask;
            if (cancelThrows) throw new ExchangeError("stub refuses to cancel");
            return new ccxt.Order(D("id", id, "status", "canceled"));
        }
        public override Task<IDictionary<string, object>> loadMarkets(bool? reload2 = null, IDictionary<string, object> parameters2 = null)
        { calls.Add("loadMarkets"); return Task.FromResult((IDictionary<string, object>)markets); }
        public override string? amountToPrecision(string symbol, object amount) => Convert.ToString(amount, CultureInfo.InvariantCulture);
        public override string? priceToPrecision(string symbol, object price) => Convert.ToString(price, CultureInfo.InvariantCulture);
        public override async Task<ccxt.Balances> FetchBalance(IDictionary<string, object> parameters = null)
        {
            calls.Add("fetchBalance"); await Task.CompletedTask;
            invalidateDuringRead?.InvalidateBalances();
            if (balanceOverride != null) return new ccxt.Balances(balanceOverride);
            return new ccxt.Balances(D("free", D("USDT", 1000.0, "BTC", 1.0, "ZERO", 0.0), "total", D("USDT", 1000.0, "BTC", 1.0)));
        }
        public override async Task<ccxt.Order> CreateOrder(string symbol, string type, string side, double amount, double? price = null, IDictionary<string, object> parameters = null)
        {
            calls.Add($"createOrder:{type}:{side}:{amount.ToString(CultureInfo.InvariantCulture)}");
            var seen = parameters as dict ?? new dict(); paramsSeen.Add(seen); await Task.CompletedTask;
            if (timeoutCreate) throw new RequestTimeout("stub timed out");
            if (failCreateTimes > 0) { failCreateTimes--; throw new ExchangeError("stub refuses, for now"); }
            if (failCreate) throw new ExchangeError("stub refuses");
            var filled = amount * fillRatio; var avg = price ?? 100.0;
            var payload = StubOrd(createdStatus == "" ? "closed" : createdStatus, filled, avg, filled * avg);
            if (seen.ContainsKey("clientOrderId")) payload["clientOrderId"] = seen["clientOrderId"];
            if (feeOverride != null) { payload["fee"] = feeOverride; payload["fees"] = L(feeOverride); }
            if (tradeFeesOverride != null) payload["trades"] = tradeFeesOverride.Select(f => (object)D("fee", f)).ToList();
            return new ccxt.Order(payload);
        }
    }

    // route/market builders
    private static dict OneLegRoute(string side, string baseCode, string quote, double amount, double price)
    {
        var isBuy = side == "buy"; var amtIn = isBuy ? amount * price : amount; var amtOut = isBuy ? amount : amount * price;
        var leg = Leg("stub", amount, price); leg["takerFeeRate"] = 0.0; leg["feeCost"] = 0.0;
        return D("requestId", NextTestRequestId(), "from", isBuy ? quote : baseCode, "to", isBuy ? baseCode : quote,
            "strategy", "best_single", "exactSide", "in", "amountIn", amtIn, "amountOut", amtOut,
            "fullyFillable", true, "fillRatio", 1.0, "unroutableReason", null,
            "hops", L(D("pair", $"{baseCode}/{quote}", "side", side, "base", baseCode, "quote", quote,
                "amountIn", amtIn, "amountOut", amtOut, "legs", L(leg), "fullyFillable", true)));
    }
    private static dict TwoHopRoute() => D("requestId", NextTestRequestId(), "from", "USDT", "to", "SOL",
        "strategy", "best_single", "exactSide", "in", "amountIn", 20.0, "amountOut", 0.2,
        "fullyFillable", true, "fillRatio", 1.0, "unroutableReason", null,
        "hops", L(D("pair", "BTC/USDT", "side", "buy", "base", "BTC", "quote", "USDT", "amountIn", 20.0, "amountOut", 0.2, "legs", L(Leg("stub", 0.2, 100.0))),
            D("pair", "BTC/USDT", "side", "sell", "base", "BTC", "quote", "USDT", "amountIn", 0.2, "amountOut", 20.0, "legs", L(Leg("stub", 0.2, 100.0)))));
    private static dict MarketDef(double minAmt = 0, double minPx = 0, double maxPx = 0, double minCost = 0) => D("BTC/USDT", D(
        "symbol", "BTC/USDT", "base", "BTC", "quote", "USDT", "precision", D("amount", 0.0, "price", 0.0),
        "limits", D("amount", D("min", minAmt, "max", 0.0), "price", D("min", minPx, "max", maxPx), "cost", D("min", minCost, "max", 0.0))));
    private static dict StubMarket() => MarketDef();
    private static dict PermissiveStubMarkets() => D("stub", StubMarket());
    private static dict BoundedStubMarkets() => D("stub", MarketDef(0.0001, 1.0, 1000000.0, 10.0));
    private static void RefusesPlan(dict route, string fragment, string msg)
    {
        try { NewRouter().BuildExecutionPlan(route, new dict()); }
        catch (Exception e) { if (e.Message.IndexOf(fragment) == -1) throw new Exception($"{msg}: threw \"{e.Message}\", expected \"{fragment}\""); return; }
        throw new Exception(msg + ": nothing was thrown");
    }

    // multi-step fixture, invariant, execute & fetchRoute tests
    private static void FixtureReconcileSequence() => RunCases("reconcileSequenceCases", (r, tc, id) =>
    {
        var steps = ToList(tc["steps"]).Select(s => (object)ToDict(s)).ToList();
        var calls = ToList(tc["calls"]); var expScales = ToList(tc["expectedScales"]); var expAmts = ToList(tc["expectedAmounts"]);
        for (var c = 0; c < calls.Count; c++)
        {
            var call = ToDict(calls[c]);
            var rec = r.ReconcileExecutionStep(D("steps", steps, "reconcileToleranceRatio", tc["reconcileToleranceRatio"]), ToInt(call["stepIndex"]), ToDouble(call["realisedOut"]));
            if (!NumbersMatch(ToDouble(rec["scale"]), ToDouble(expScales[c]))) throw new Exception($"reconcileSequenceCase {id} call {c.ToString(CultureInfo.InvariantCulture)}: scale {Describe(rec["scale"])}");
            r.ApplyResize(steps, rec);
        }
        for (var s = 0; s < steps.Count; s++)
            if (!NumbersMatch(ToDouble(ToDict(steps[s])["amount"]), ToDouble(expAmts[s]))) throw new Exception($"reconcileSequenceCase {id} step {s.ToString(CultureInfo.InvariantCulture)}: amount {Describe(ToDict(steps[s])["amount"])}");
    });

    private static async Task FixtureFeeNetting()
    {
        var r = NewRouter();
        foreach (var c in FixtureCases("feeNettingCases"))
        {
            var tc = ToDict(c); var id = (string)tc["id"];
            var plan = Plan(r, (string)tc["side"], ToDouble(tc["amount"]), ToDouble(tc["price"]), ToDict(tc["planOptions"]), (string)tc["base"], (string)tc["quote"]);
            var venue = new StubVenue("stub");
            var fee = ToDict(tc["fee"]); if (fee.Count > 0) venue.feeOverride = fee;
            var tf = ToList(tc["tradeFees"]); if (tf.Count > 0) venue.tradeFeesOverride = tf;
            var step = Step(await r.Execute(plan, Venues(venue), Opts())); var exp = ToDict(tc["expected"]);
            EqualNumber(step.ContainsKey("filledAmount") ? ToDouble(step["filledAmount"]) : 0, ToDouble(exp["filledAmount"]), $"feeNettingCase {id}: filledAmount");
            EqualNumber(r.NumberAt(step, "grossOutAmount", 0), ToDouble(exp["grossOutAmount"]), $"feeNettingCase {id}: grossOutAmount");
            EqualNumber(ToDouble(step["outAmount"]), ToDouble(exp["outAmount"]), $"feeNettingCase {id}: outAmount");
            EqualNumber(ToDouble(step["feeCost"]), ToDouble(exp["feeCost"]), $"feeNettingCase {id}: feeCost");
        }
    }

    private static void ConstructorGuards()
    {
        EqualString(new OrderRouter(new dict()).apiKey, "", "keyless apiKey");
        EqualString(new OrderRouter(D("apiKey", "still-works")).apiKey, "still-works", "keyed apiKey");
        EqualNumber(new OrderRouter(D("apiKey", "k", "maxNotionalUsd", 250000.0)).maxNotionalUsd, 250000, "large cap");
        EqualNumber(new OrderRouter(D("apiKey", "k", "maxNotionalUsd", 0.05)).maxNotionalUsd, 0.05, "small cap");
        EqualNumber(new OrderRouter(D("apiKey", "k")).maxNotionalUsd, OrderRouter.NoCap, "default no cap");
        EqualNumber(OrderRouter.NoCap, 0, "NoCap is 0");
        EqualNumber(new OrderRouter(D("apiKey", "k", "maxNotionalUsd", 0.0)).maxNotionalUsd, 0, "0 is no cap");
        Throws<BadRequest>(() => new OrderRouter(D("apiKey", "k", "maxNotionalUsd", -1.0)), "negative cap refused");
    }

    private static void NotionalCap()
    {
        var r = NewRouter(); var m = PermissiveStubMarkets();
        foreach (var (amt, bps, cap, blocked, msg) in new (double, double, double, bool, string)[]
        {
            (0.24, 0.0, 25.0, false, "24 USD"), (0.25, 0.0, 25.0, false, "at 25 USD"), (0.2501, 0.0, 25.0, true, "25.01 USD"),
            (0.249, 100.0, 25.0, true, "24.90 + 1% slippage"), (20.0, 0.0, 5000.0, false, "2k under 5k"), (20.0, 0.0, 1000.0, true, "2k over 1k"),
        })
        {
            var v = r.CheckExecutionPlanSafety(Plan(r, "buy", amt, 100, D("slippageBps", bps)), m, D("usdRates", Usdt(), "maxNotionalUsd", cap));
            EqualNumber(v.Count, blocked ? 1 : 0, msg);
            if (blocked) Expect(v[0], ("code", "notional_exceeds_cap"), ("blocking", true));
        }
    }

    private static void UnvaluableBlocks()
    {
        var r = NewRouter(); var plan = Plan(r, "buy", 0.0001, 100, D("slippageBps", 0.0)); var m = PermissiveStubMarkets();
        foreach (var (rates, blocked, msg) in new (dict, bool, string)[] { (new dict(), true, "empty"), (D("ETH", 3000.0, "DOGE", 0.09), true, "unrelated"), (Usdt(), false, "quote"), (D("BTC", 100.0), false, "base") })
        {
            var v = r.CheckExecutionPlanSafety(plan, m, D("usdRates", rates, "maxNotionalUsd", 25.0));
            EqualNumber(v.Count, blocked ? 1 : 0, msg);
            if (blocked) Expect(v[0], ("code", "notional_unvaluable"), ("blocking", true));
        }
    }

    private static void ReconcileHalts()
    {
        var r = NewRouter(); var plan = r.BuildExecutionPlan(RouteNamed("multiHop"), new dict());
        Expect(r.ReconcileExecutionStep(plan, 0, 0), ("verdict", "halt"), ("reason", "nothing_filled"));
        const double expectedOut = 44.47482324238088;
        EqualString((string)r.ReconcileExecutionStep(plan, 0, expectedOut - 0.88)["verdict"], "proceed", "inside tolerance");
        Expect(r.ReconcileExecutionStep(plan, 0, expectedOut - 0.9), ("verdict", "halt"), ("reason", "shortfall_exceeds_tolerance"));
        Throws<BadRequest>(() => r.ReconcileExecutionStep(plan, 7, 1), "out-of-range step refused");
    }

    private static void StreamUrlAndCloseCodes()
    {
        var r = NewRouter(); var streamer = new OrderRouter(D("apiKey", "k", "baseUrl", "https://example.test/api"));
        var url = streamer.StreamUrl("usdt", "btc", D("amountIn", 0.001, "strategy", "split_capped", "maxVenues", 3, "exchanges", L("binance", "kraken"), "certified", true));
        EqualString(url, "wss://example.test/api/stream/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true", "deterministic stream url");
        Ok(!url.Contains("includeQuotes", StringComparison.Ordinal), "includeQuotes omitted");
        Ok(new OrderRouter(D("apiKey", "k", "baseUrl", "http://localhost:8080")).StreamUrl("USDT", "BTC", D("amountIn", 1.0)).StartsWith("ws://localhost:8080/stream/route?", StringComparison.Ordinal), "http -> ws");
        foreach (var (opts, msg) in new (dict, string)[] { (D("amountIn", 1.0, "balances", "binance.USDT:1000"), "balances"), (D("amountIn", 1.0, "balanceMode", "require"), "balanceMode"), (new dict(), "neither amount") })
            Throws<BadRequest>(() => streamer.StreamUrl("USDT", "BTC", opts), msg);
        Throws<ArgumentsRequired>(() => streamer.StreamUrl("", "BTC", D("amountIn", 1.0)), "empty fromAsset");
        var refusal = r.StreamCloseError(1008, D("error", "exact_out_multi_hop_unsupported"));
        Ok(refusal is BadRequest && refusal.Message.Contains("exact_out_multi_hop_unsupported", StringComparison.Ordinal), "1008");
        var cold = r.StreamCloseError(1013, D("error", "cache is cold", "bookCount", 12.0, "freshCount", 0.0, "minFreshBooksForReady", 1.0));
        Ok(cold is ExchangeNotAvailable && cold.Message.Contains("0 of 12 books fresh", StringComparison.Ordinal), "1013");
        Ok(r.StreamCloseError(1000, new dict()) == null && r.StreamCloseError(1011, new dict()) is ExchangeNotAvailable, "1000/1011");
        Ok(r.StreamHandshakeError("Unexpected server response: 401") is AuthenticationError && r.StreamHandshakeError("Unexpected server response: 429") is RateLimitExceeded, "401/429");
    }

    private static async Task BalancesEchoIsVerified()
    {
        await Rejects<ExchangeError>(() => Rec().FetchRoute("USDT", "BTC", D("amountIn", 10.0, "balances", "binance.USDT:1000")), "ignored non-empty");
        await Rejects<ExchangeError>(() => Rec().FetchRoute("USDT", "BTC", D("amountIn", 10.0, "balances", "")), "ignored empty");
        EqualString((string)(await Rec(D("hops", L(), "balanceEntryCount", 0)).FetchRoute("USDT", "BTC", D("amountIn", 10.0, "balances", "")))["clientRequestedTo"], "BTC", "empty wallet routes");
        await Rec().FetchRoute("USDT", "BTC", D("amountIn", 10.0, "balances", "", "requireBalancesApplied", false));
        var noBal = Rec(); await noBal.FetchRoute("USDT", "BTC", D("amountIn", 10.0));
        EqualString(noBal.lastMethod, "GET", "no holdings stays GET");
    }

    private static void FeeIsNotDoubleSubtracted()
    {
        var r = NewRouter(); var route = RouteNamed("multiHop");
        var hops = r.ListAt(route, "hops"); var hop0 = r.AsDict(hops[0]); var hop1 = r.AsDict(hops[1]);
        var plan = r.BuildExecutionPlan(route, new dict());
        var steps = r.ListAt(plan, "steps"); var step0 = r.AsDict(steps[0]); var step1 = r.AsDict(steps[1]);
        var hop0Out = r.NumberAt(hop0, "amountOut", 0);
        EqualNumber(hop0Out, 500 * 0.089 - r.NumberAt(hop0, "feeCost", 0), "hop0 amountOut net of fee");
        EqualNumber(r.NumberAt(hop1, "amountIn", 0), hop0Out, "hop1 sized from net proceeds");
        EqualNumber(r.NumberAt(step0, "expectedFeeCost", 0), r.NumberAt(r.AsDict(r.ListAt(hop0, "legs")[0]), "feeCost", 0), "predicted fee");
        var verdict = r.ReconcileExecutionStep(plan, 0, hop0Out);
        Expect(verdict, ("expectedOut", hop0Out), ("shortfall", 0), ("scale", 1), ("verdict", "proceed"));
        foreach (var item in r.ListAt(verdict, "resizedSteps")) { var e = r.AsDict(item); EqualNumber(r.NumberAt(e, "amount", 0), r.NumberAt(e, "previousAmount", 0), "hop1 keeps size"); }
        EqualNumber(r.NumberAt(step0, "notionalQuote", 0), 44.5, "notional stays gross");
        EqualNumber(r.StepExpectedOut(step1), r.NumberAt(hop1, "amountOut", 0), "buy unaffected");
        EqualNumber(r.StepExpectedOut(D("side", "sell", "amount", 10.0, "expectedPrice", 2.0)), 20, "hand-built unchanged");
    }

    private static void UnwindNeverNetsAcrossVenues()
    {
        var unwind = NewRouter().BuildUnwindPlan(FixtureSection("reports")["haltedCrossVenue"] as dict);
        Expect(unwind, ("requiresConfirmation", true), ("automatic", false), ("residualCount", 2));
        Expect(Step(unwind, 0), ("exchangeId", "binance"), ("side", "sell"), ("reachesFrom", false));
        Expect(Step(unwind, 1), ("exchangeId", "mexc"), ("side", "buy"), ("reachesFrom", true));
    }

    private static void UnwindBuyIsFundable()
    {
        var unwind = NewRouter().BuildUnwindPlan(FixtureSection("reports")["haltedCrossVenue"] as dict);
        var sell = Step(unwind, 0); var buy = Step(unwind, 1);
        EqualString((string)buy["side"], "buy", "mexc buy");
        var spend = ToDouble(buy["amount"]) * ToDouble(buy["limitPrice"]);
        Ok(spend <= 44.5 + 1e-9 && spend >= 44.5 - 1e-9, "buy spends exact residual");
        Ok(NumbersMatch(ToDouble(buy["notionalQuote"]), spend), "buy notional at limit");
        Expect(sell, ("side", "sell"), ("amount", 0.2));
        Ok(NumbersMatch(ToDouble(sell["notionalQuote"]), 0.2 * ToDouble(sell["limitPrice"])), "sell notional at limit");
    }

    private static async Task OnStepSeesEveryStepAndCanStop()
    {
        var r = NewRouter(); var plan = r.BuildExecutionPlan(TwoHopRoute(), new dict()); var venue = new StubVenue("stub"); var seen = new List<dict>();
        Func<dict, string> hook = evt => { seen.Add(evt); return ToDouble(evt["stepIndex"]) == 0 ? "halt" : ""; };
        var report = await r.Execute(plan, Venues(venue), Opts("sequential", "onStep", hook));
        EqualNumber(seen.Count, 1, "seen count"); Ok(seen[0].ContainsKey("reconciliation"), "reconciliation");
        Expect(seen[0], ("stepIndex", 0), ("status", "filled"), ("stepsRemaining", ToList(plan["steps"]).Count - 1));
        Expect(report, ("halted", true), ("haltReason", "halted_by_on_step"), ("haltStepIndex", 0), ("ordersPlaced", 1));
        EqualString((string)Step(report, 1)["status"], "skipped", "rest skipped"); EqualNumber(venue.paramsSeen.Count, 1, "one order");
    }

    private static async Task OnStepThatThrowsIsRecorded()
    {
        var r = NewRouter(); Func<dict, string> hook = _ => throw new ExchangeError("hook is broken");
        var report = await r.Execute(Plan(r), Venues(new StubVenue("stub")), Opts("sequential", "onStep", hook));
        EqualBool((bool)report["halted"], false, "route finished"); EqualString((string)Step(report)["status"], "filled", "order reported");
        Ok(ToList(report["errors"]).Any(e => ((string)ToDict(e)["code"]).StartsWith("on_step_hook_failed", StringComparison.Ordinal)), "broken hook reported");
    }

    private static async Task OnStepCanOnlyNarrow()
    {
        var r = NewRouter(); Func<dict, string> hook = _ => "continue";
        var report = await r.Execute(r.BuildExecutionPlan(TwoHopRoute(), new dict()), Venues(new StubVenue("stub", 0.1)), Opts("sequential", "onStep", hook));
        Expect(report, ("halted", true), ("haltReason", "shortfall_exceeds_tolerance"), ("ordersPlaced", 1));
        EqualString((string)Step(report, 1)["status"], "skipped", "second hop never ran");
    }

    private static async Task RetryPlacesAFreshOrder()
    {
        var r = NewRouter(); var relents = new StubVenue("stub") { failCreateTimes = 1 };
        var report = await r.Execute(Plan(r), Venues(relents), Opts("sequential", "retryFailedSteps", 2.0, "retryDelayMs", 0.0));
        Expect(Step(report), ("status", "filled"), ("attempt", 1)); EqualNumber(relents.paramsSeen.Count, 2, "two placements");
        Ok(!relents.paramsSeen[0].ContainsKey("clientOrderId") && !relents.paramsSeen[1].ContainsKey("clientOrderId"), "no clientOrderId injected");
        var unknown = new StubVenue("stub") { timeoutCreate = true };
        EqualString((string)Step(await r.Execute(Plan(r), Venues(unknown), Opts("sequential", "retryFailedSteps", 5.0, "retryDelayMs", 0.0)))["status"], "outcome_unknown", "timed-out stays unknown");
        EqualNumber(unknown.paramsSeen.Count, 1, "unknown never re-placed");
    }

    private static async Task BalanceGenerationGuard()
    {
        var venue = new StubVenue("stub"); var held = new OrderRouter(D("venues", Venues(venue), "trackBalances", true));
        venue.invalidateDuringRead = held;
        EqualBool(await held.LoadBalances(true) != "", true, "caller gets wallet"); EqualBool(held.BalancesAreLoaded, false, "retired snapshot not cached");
        venue.invalidateDuringRead = null; await held.LoadBalances(true); EqualBool(held.BalancesAreLoaded, true, "undisturbed read caches");
        await held.Execute(Plan(held), Venues(new StubVenue("stub") { failCreate = true }), D("usdRates", Usdt(), "idempotencyKey", "halted-drops-cache"));
        EqualBool(held.BalancesAreLoaded, false, "halted run drops cache");
    }

    private static void StreamUrlAppliesTheVenueFilter()
    {
        var held = new OrderRouter(D("venues", Venues(new StubVenue("stub"), new StubVenue("other")), "baseUrl", "https://example.test/api"));
        var url = held.StreamUrl("USDT", "BTC", D("amountIn", 1.0)); EqualBool(url.Contains("exchanges=other%2Cstub"), true, url);
        var exp = held.StreamUrl("USDT", "BTC", D("amountIn", 1.0, "exchanges", L("kraken")));
        EqualBool(exp.Contains("kraken") && !exp.Contains("stub"), true, exp);
        EqualBool(new OrderRouter(D("baseUrl", "https://example.test/api")).StreamUrl("USDT", "BTC", D("amountIn", 1.0)).Contains("exchanges="), false, "bare adds nothing");
    }

    private static void BalancesShapes()
    {
        var r = NewRouter();
        var nested = r.RouteQuery("USDT", "BTC", D("balances", D("mexc", D("USDT", 100.0, "BTC", 0.5))));
        Ok(nested.Contains("mexc.BTC%3A0.5", StringComparison.Ordinal) && nested.Contains("mexc.USDT%3A100", StringComparison.Ordinal), nested);
        Ok(r.RouteQuery("USDT", "BTC", D("balances", D("USDT", 100.0))).Contains("USDT%3A100", StringComparison.Ordinal), "flat wallet");
        EqualString((string)r.RouteBody("USDT", "BTC", D("balances", D("mexc", D("USDT", 100.0)), "amountIn", 20.0))["balances"], "mexc.USDT:100", "body");
        Throws<BadRequest>(() => r.RouteBody("USDT", "BTC", D("balances", 12345.0)), "number refused");
        Throws<BadRequest>(() => r.RouteQuery("USDT", "BTC", D("bridges", D("nope", true))), "unrenderable refused");
    }

    private static async Task ExecutePlacesByDefault()
    {
        var r = NewRouter(); var v = new StubVenue("stub");
        var report = await r.Execute(Plan(r), Venues(v), D("usdRates", Usdt(), "idempotencyKey", "default-is-live"));
        Expect(report, ("dryRun", false), ("strategy", "sequential"), ("ordersPlaced", 1));
        EqualString((string)Step(report)["status"], "filled", "filled"); Ok(v.calls.Count > 0, "venue called");
    }

    private static async Task RehearsalIsDryRun()
    {
        var r = NewRouter(); var plan = Plan(r); var rehearsed = new StubVenue("stub");
        var report = await r.Execute(plan, Venues(rehearsed), Opts("limit_protected", "dryRun", true));
        Expect(report, ("dryRun", true), ("strategy", "limit_protected"), ("ordersPlaced", 0), ("wouldPlaceOrders", 1));
        EqualString((string)Step(report)["status"], "planned", "planned"); NoCalls(rehearsed, "zero calls");
        var loose = new StubVenue("stub");
        EqualBool((bool)(await r.Execute(plan, Venues(loose), D("dryRun", "true", "usdRates", Usdt(), "idempotencyKey", "loose-dryrun")))["dryRun"], false, "exact bool required");
        Ok(loose.calls.Count > 0, "traded");
    }

    private static async Task RefusesLiveWithoutRates()
    {
        var r = NewRouter(); var plan = Plan(r); var v = new StubVenue("stub");
        await Rejects<ExchangeError>(() => r.Execute(plan, Venues(v), D("strategy", "sequential", "maxNotionalUsd", 25.0)), "unvaluable refused");
        NoCreateCalls(v);
        EqualString((string)Step(await r.Execute(plan, Venues(new StubVenue("stub")), D("strategy", "sequential")))["status"], "filled", "uncapped ok");
    }

    private static async Task RefusesLiveAboveTheCap()
    {
        var r = NewRouter(); var plan = Plan(r, "buy", 5, 100); var v = new StubVenue("stub");
        await Rejects<ExchangeError>(() => r.Execute(plan, Venues(v), Opts("sequential", "maxNotionalUsd", 25.0)), "500 USD refused");
        NoCreateCalls(v);
        EqualString((string)Step(await r.Execute(plan, Venues(new StubVenue("stub")), Opts()))["status"], "filled", "uncapped ok");
    }

    private static async Task SequentialPlacesIoc()
    {
        var r = NewRouter(); var v = new StubVenue("stub");
        var report = await r.Execute(Plan(r, "buy", 0.2, 100, D("slippageBps", 100.0)), Venues(v), Opts());
        Expect(report, ("dryRun", false), ("ordersPlaced", 1), ("halted", false));
        Expect(Step(report), ("status", "filled"), ("outAsset", "BTC"), ("outAmount", 0.2), ("inAsset", "USDT"));
        EqualCalls(v.calls, new() { "createOrder:limit:buy:0.2" }, "one IOC limit order");
    }

    private static async Task SequentialObeysHalt()
    {
        var r = NewRouter(); var v = new StubVenue("stub", 0.5);
        var report = await r.Execute(r.BuildExecutionPlan(TwoHopRoute(), new dict()), Venues(v), Opts());
        Expect(report, ("halted", true), ("haltReason", "shortfall_exceeds_tolerance"), ("haltStepIndex", 0), ("ordersPlaced", 1));
        EqualString((string)Step(report, 1)["status"], "skipped", "second skipped"); EqualNumber(v.calls.Count, 1, "one call");
        var unwind = r.BuildUnwindPlan(report); EqualNumber(ToDouble(unwind["residualCount"]), 1, "one residual");
        Expect(Step(unwind), ("side", "sell"), ("reachesFrom", true));
    }

    private static void PerCallCapOverrides()
    {
        var client = new OrderRouter(D("apiKey", "k", "maxNotionalUsd", 100.0));
        var plan = Plan(client, "buy", 0.005, 100000, D("slippageBps", 0.0)); var m = PermissiveStubMarkets();
        Expect(client.CheckExecutionPlanSafety(plan, m, D("usdRates", Usdt()))[0], ("code", "notional_exceeds_cap"), ("limit", 100));
        EqualNumber(client.CheckExecutionPlanSafety(plan, m, D("usdRates", Usdt(), "maxNotionalUsd", 1000.0)).Count, 0, "raised to 1000");
        EqualNumber(ToDouble(client.CheckExecutionPlanSafety(plan, m, D("usdRates", Usdt(), "maxNotionalUsd", 10.0))[0]["limit"]), 10, "tightened to 10");
        var step = Step(plan);
        Throws<ExchangeError>(() => client.AssertUnderCap(step, 0.005, 100000, Usdt(), D("maxNotionalUsd", 100.0)), "AssertUnderCap refuses");
        client.AssertUnderCap(step, 0.005, 100000, Usdt(), D("maxNotionalUsd", 1000.0));
    }

    private static async Task BestEffortDerivesHopCount()
    {
        var r = NewRouter(); var without = r.BuildExecutionPlan(TwoHopRoute(), new dict()).Where(e => e.Key != "hopCount").ToDictionary(e => e.Key, e => e.Value);
        Ok(!without.ContainsKey("hopCount"), "no hopCount"); EqualNumber(ToList(without["steps"]).Count, 2, "two steps");
        var v = new StubVenue("stub", 0.1);
        await Rejects<NotSupported>(() => r.Execute(without, Venues(v), Opts("best_effort", "acknowledgeDispersion", true, "maxOrders", 5.0)), "multi-hop refused");
        NoCalls(v, "zero orders");
    }

    private static async Task VenueSupportsIocReadsADictionary()
    {
        var r = NewRouter(); var noIocFeat = Features(D("IOC", false, "FOK", false, "PO", false, "GTD", false, "GTC", true));
        foreach (var (feat, exp, msg) in new (dict, bool, string)[] { (noIocFeat, false, "IOC:false"), (Features(D("IOC", true, "FOK", true, "PO", true, "GTD", false, "GTC", true)), true, "IOC:true"), (Features(D("GTC", true)), false, "GTC only"), (new dict(), true, "silence") })
            EqualBool(r.VenueSupportsIoc(new StubVenue("stub") { features = feat }), exp, msg);
        var plan = Plan(r); var noIoc = new StubVenue("stub") { features = noIocFeat };
        EqualString((string)Step(await r.Execute(plan, Venues(noIoc), Opts()))["errorCode"], "NotSupported", "refuses IOC"); NoCalls(noIoc, "never sent");
        var allowed = new StubVenue("stub") { features = noIocFeat };
        EqualString((string)Step(await r.Execute(plan, Venues(allowed), Opts("sequential", "allowMarketOrders", true, "allowReexecution", true)))["status"], "filled", "market opt-in");
        EqualCalls(allowed.calls, new() { "createOrder:market:buy:0.2" }, "market order");
        var capped = new StubVenue("stub") { features = noIocFeat };
        Expect(Step(await r.Execute(plan, Venues(capped), Opts("sequential", "allowMarketOrders", true, "maxNotionalUsd", 1000.0, "allowReexecution", true))), ("status", "failed"), ("errorCode", "NotSupported"));
        NoCalls(capped, "market order under cap refused before dispatch");
    }

    private static async Task LimitProtectedRefusesAZeroPollInterval()
    {
        var r = NewRouter(); var plan = Plan(r, "buy", 0.0002, 100000, D("slippageBps", 0.0));
        foreach (var interval in new[] { 0.0, -1.0 })
        {
            var v = new StubVenue("stub") { createdStatus = "open" };
            await Rejects<BadRequest>(() => r.Execute(plan, Venues(v), Opts("limit_protected", "orderTimeoutMs", 4.0, "pollIntervalMs", interval)), $"pollIntervalMs {interval}");
            Ok(v.calls.Count == 0, "zero calls");
        }
        var ok = new StubVenue("stub") { createdStatus = "open", fetchOrderResults = new() { StubOrd("closed", 0.0002, 100000.0, 20.0) } };
        EqualString((string)Step(await r.Execute(plan, Venues(ok), Opts("limit_protected", "orderTimeoutMs", 4.0, "pollIntervalMs", 1.0)))["status"], "filled", "ordinary interval works");
    }

    private static async Task LimitProtectedKeepsAVenueSideCancelFill()
    {
        var r = NewRouter(); var plan = Plan(r, "buy", 0.0002, 100000, D("slippageBps", 0.0));
        var v = new StubVenue("stub") { createdStatus = "open", cancelThrows = true, fetchOrderResults = new() { StubOrd("open", 0.0, 0.0, 0.0), StubOrd("canceled", 0.0001, 100000.0, 10.0) } };
        var report = await r.Execute(plan, Venues(v), Opts("limit_protected", "orderTimeoutMs", 2.0, "pollIntervalMs", 1.0));
        Ok(!v.calls.Contains("cancelOrder:stub-order"), "already closed not cancelled");
        Expect(Step(report), ("status", "partial"), ("filledAmount", 0.0001), ("outAmount", 0.0001), ("orderId", "stub-order"));
        EqualNumber(ToList(report["openOrders"]).Count, 0, "nothing open");
        var unwind = r.BuildUnwindPlan(report); EqualNumber(ToDouble(unwind["residualCount"]), 1, "residual"); EqualNumber(ToDouble(Step(unwind)["amount"]), 0.0001, "unwind amount");
    }

    private static async Task OrderIdSurvivesAFailureAfterCreate()
    {
        var r = NewRouter(); var plan = Plan(r, "buy", 0.0002, 100000, D("slippageBps", 0.0));
        var report = await r.Execute(plan, Venues(new StubVenue("stub") { createdStatus = "open", fetchOrderThrows = true }), Opts("limit_protected", "orderTimeoutMs", 4.0, "pollIntervalMs", 1.0));
        EqualString((string)report["haltReason"], "outcome_unknown", "haltReason");
        Expect(Step(report), ("status", "outcome_unknown"), ("orderId", "stub-order"));
        var openOrders = ToList(report["openOrders"]); EqualNumber(openOrders.Count, 1, "one open order");
        Expect(ToDict(openOrders[0]), ("orderId", "stub-order"), ("exchangeId", "stub"), ("reason", "outcome_unknown"));
        var other = new StubVenue("stub") { createdStatus = "open" };
        var okRep = await r.Execute(plan, Venues(other), Opts("sequential", "allowReexecution", true));
        EqualString((string)Step(okRep)["orderId"], "stub-order", "immediate orderId");
        Ok(other.calls.Contains("cancelOrder:stub-order"), "resting cancelled"); EqualNumber(ToList(okRep["openOrders"]).Count, 0, "settled");
    }

    private static async Task ARestingOrderIsCancelled()
    {
        var r = NewRouter();
        foreach (var s in new[] { "sequential", "parallel_within_hop", "best_effort" })
        {
            var opts = s == "best_effort" ? Opts(s, "acknowledgeDispersion", true, "maxOrders", 4.0) : Opts(s);
            var v1 = new StubVenue("stub") { createdStatus = "open", fetchOrderResults = new() { StubOrd("canceled", 0.0001, 100000.0, 10.0) } };
            var r1 = await r.Execute(Plan(r, "buy", 0.0002, 100000, D("slippageBps", 0.0)), Venues(v1), opts);
            Ok(v1.calls.Contains("cancelOrder:stub-order"), s + ": cancelled"); EqualNumber(ToList(r1["openOrders"]).Count, 0, s + ": none open");
            Expect(Step(r1), ("filledAmount", 0.0001), ("status", "partial"));

            var r2 = await r.Execute(Plan(r, "buy", 0.0002, 100000, D("slippageBps", 0.0)), Venues(new StubVenue("stub") { createdStatus = "open", cancelThrows = true }), opts);
            EqualString((string)Step(r2)["status"], "outcome_unknown", s + ": cancel failed");
            var live = ToList(r2["openOrders"]); EqualNumber(live.Count, 1, s + ": live"); Expect(ToDict(live[0]), ("orderId", "stub-order"), ("reason", "cancel_failed"));

            var r3 = await r.Execute(Plan(r, "buy", 0.0002, 100000, D("slippageBps", 0.0)), Venues(new StubVenue("stub") { createdStatus = "open", fetchOrderResults = new() { StubOrd("open", 0.0, 0.0, 0.0) } }), opts);
            EqualString((string)Step(r3)["status"], "outcome_unknown", s + ": still open");
            var ghost = ToList(r3["openOrders"]); EqualNumber(ghost.Count, 1, s + ": ghost"); EqualString((string)ToDict(ghost[0])["reason"], "still_open", s + ": still_open");
        }
    }

    private static async Task MarketOrdersNeedBoth()
    {
        var r = NewRouter(); var plan = Plan(r); var gtc = Features(L("GTC"));
        var noIoc = new StubVenue("stub") { features = gtc };
        Expect(Step(await r.Execute(plan, Venues(noIoc), Opts())), ("status", "failed"), ("errorCode", "NotSupported")); NoCalls(noIoc, "no market without opt-in");
        var allowed = new StubVenue("stub") { features = gtc };
        EqualString((string)Step(await r.Execute(plan, Venues(allowed), Opts("sequential", "allowMarketOrders", true, "allowReexecution", true)))["status"], "filled", "market ok");
        EqualCalls(allowed.calls, new() { "createOrder:market:buy:0.2" }, "market");
        var unknown = new StubVenue("stub") { features = new dict() };
        EqualString((string)Step(await r.Execute(plan, Venues(unknown), Opts("sequential", "allowReexecution", true)))["status"], "filled", "ioc assumed");
        EqualCalls(unknown.calls, new() { "createOrder:limit:buy:0.2" }, "ioc limit");
    }

    private static async Task ParallelContainsFailure()
    {
        var r = NewRouter(); var route = OneLegRoute("buy", "BTC", "USDT", 0.1, 100);
        ((dict)((list)route["hops"])[0])["legs"] = L(Leg("good"), Leg("bad"), Leg("good2"));
        var report = await r.Execute(r.BuildExecutionPlan(route, new dict()), Venues(new StubVenue("good"), new StubVenue("bad", 1, true), new StubVenue("good2")), Opts("parallel_within_hop"));
        EqualString((string)Step(report, 0)["status"], "filled", "leg0"); EqualString((string)Step(report, 1)["status"], "failed", "leg1"); EqualString((string)Step(report, 2)["status"], "filled", "leg2");
        var errors = ToList(report["errors"]); EqualNumber(errors.Count, 1, "one error"); EqualString((string)ToDict(errors[0])["exchangeId"], "bad", "venue");
        Expect(report, ("halted", true), ("haltReason", "order_failed"));
    }

    private static async Task BestEffortRefusals()
    {
        var r = NewRouter(); var v = new StubVenue("stub");
        await Rejects<NotSupported>(() => r.Execute(r.BuildExecutionPlan(TwoHopRoute(), new dict()), Venues(v), Opts("best_effort", "acknowledgeDispersion", true, "maxOrders", 5)), "multi-hop");
        var single = Plan(r);
        await Rejects<BadRequest>(() => r.Execute(single, Venues(v), Opts("best_effort", "maxOrders", 5)), "needs acknowledgeDispersion");
        await Rejects<BadRequest>(() => r.Execute(single, Venues(v), Opts("best_effort", "acknowledgeDispersion", true)), "needs maxOrders");
        NoCalls(v, "zero calls");
    }

    private static async Task BestEffortMaxOrders()
    {
        var r = NewRouter(); var route = OneLegRoute("buy", "BTC", "USDT", 0.1, 100);
        ((dict)((list)route["hops"])[0])["legs"] = L(Leg("a"), Leg("b"), Leg("c"));
        var c = new StubVenue("c");
        var report = await r.Execute(r.BuildExecutionPlan(route, new dict()), Venues(new StubVenue("a"), new StubVenue("b", 0.01), c), Opts("best_effort", "acknowledgeDispersion", true, "maxOrders", 2));
        Expect(report, ("ordersPlaced", 2), ("halted", false)); Expect(Step(report, 2), ("status", "skipped"), ("errorCode", "max_orders_reached")); NoCalls(c, "third never called");
    }

    private static async Task LiveRequiresAnIdentity()
    {
        var r = NewRouter(); var route = OneLegRoute("buy", "BTC", "USDT", 0.2, 100); route["requestId"] = "";
        var plan = r.BuildExecutionPlan(route, new dict()); var v = new StubVenue("stub");
        await Rejects<BadRequest>(() => r.Execute(plan, Venues(v), Opts()), "no identity refused"); NoCalls(v, "zero calls");
        EqualBool((bool)(await r.Execute(plan, Venues(v), Opts("sequential", "dryRun", true)))["dryRun"], true, "dryRun needs no identity");
        var supplied = new StubVenue("stub"); var keyed = await r.Execute(plan, Venues(supplied), Opts("sequential", "idempotencyKey", "hand-built-1"));
        EqualString((string)keyed["planId"], "hand-built-1", "planId"); EqualString((string)Step(keyed)["status"], "filled", "filled");
        EqualBool(supplied.paramsSeen[0].ContainsKey("clientOrderId"), false, "no clientOrderId");
        var again = new StubVenue("stub"); await Rejects<BadRequest>(() => r.Execute(plan, Venues(again), Opts("sequential", "idempotencyKey", "hand-built-1")), "same key refused"); NoCalls(again, "zero calls");
        var over = new StubVenue("stub"); var rep = await r.Execute(Plan(r), Venues(over), Opts("sequential", "idempotencyKey", "override-1"));
        EqualString((string)rep["planId"], "override-1", "override"); EqualBool(over.paramsSeen[0].ContainsKey("clientOrderId"), false, "no clientOrderId");
    }

    private static async Task ClientOrderIdIsNeverInjected()
    {
        var r = NewRouter(); var route = TwoHopRoute(); route["requestId"] = "fixed-req"; var bare = new StubVenue("stub");
        var report = await r.Execute(r.BuildExecutionPlan(route, new dict()), Venues(bare), Opts());
        EqualString((string)report["planId"], "fixed-req", "planId"); EqualNumber(bare.paramsSeen.Count, 2, "two orders");
        EqualBool(bare.paramsSeen[0].ContainsKey("clientOrderId") || bare.paramsSeen[1].ContainsKey("clientOrderId"), false, "no clientOrderId forced");
        EqualString((string)Step(report)["clientOrderId"], "", "empty clientOrderId");
        var v = new StubVenue("stub");
        var supplied = await NewRouter().Execute(r.BuildExecutionPlan(route, new dict()), Venues(v), Opts("sequential", "orderParams", D("clientOrderId", "caller-supplied", "reduceOnly", true)));
        Expect(v.paramsSeen[0], ("clientOrderId", "caller-supplied"), ("reduceOnly", true));
        EqualString((string)v.paramsSeen[1]["clientOrderId"], "caller-supplied", "every step");
        EqualString((string)Step(supplied)["clientOrderId"], "caller-supplied", "reported");
    }

    private static async Task ReexecutionIsRefused()
    {
        var r = NewRouter(); var plan = Plan(r);
        EqualString((string)Step(await r.Execute(plan, Venues(new StubVenue("stub")), Opts()))["status"], "filled", "first fills");
        var again = new StubVenue("stub"); await Rejects<BadRequest>(() => r.Execute(plan, Venues(again), Opts()), "second refused"); NoCalls(again, "zero calls");
        var rebuiltRoute = OneLegRoute("buy", "BTC", "USDT", 0.2, 100); rebuiltRoute["requestId"] = plan["requestId"];
        var third = new StubVenue("stub"); await Rejects<BadRequest>(() => r.Execute(r.BuildExecutionPlan(rebuiltRoute, new dict()), Venues(third), Opts()), "rebuilt refused"); NoCalls(third, "zero calls");
        var allowed = new StubVenue("stub");
        EqualString((string)Step(await r.Execute(plan, Venues(allowed), Opts("sequential", "allowReexecution", true)))["status"], "filled", "opt-in ok");
        EqualCalls(allowed.calls, new() { "createOrder:limit:buy:0.2" }, "places order");
    }

    private static async Task DryRunDoesNotConsumeAPlan()
    {
        var r = NewRouter(); var plan = Plan(r);
        await r.Execute(plan, Venues(new StubVenue("stub")), Opts("sequential", "dryRun", true));
        EqualString((string)Step(await r.Execute(plan, Venues(new StubVenue("stub")), Opts()))["status"], "filled", "rehearsal did not burn");
        var failedPlan = Plan(r);
        EqualBool((bool)(await r.Execute(failedPlan, Venues(new StubVenue("stub") { failCreate = true }), Opts()))["halted"], true, "halted");
        var retry = new StubVenue("stub"); await Rejects<BadRequest>(() => r.Execute(failedPlan, Venues(retry), Opts()), "failed run consumed plan"); NoCalls(retry, "zero calls");
    }

    private static async Task LedgerIsBounded()
    {
        var b = NewRouter(); var cap = OrderRouter.MaxExecutedPlanIds;
        for (var i = 0; i < cap; i++) b.RecordExecutedPlan("plan-" + i.ToString(CultureInfo.InvariantCulture));
        EqualNumber(b.executedPlanIds.Count, cap, "fills to cap"); EqualBool(b.HasExecutedPlan("plan-0"), true, "nothing evicted early");
        for (var i = cap; i < cap + 100; i++) b.RecordExecutedPlan("plan-" + i.ToString(CultureInfo.InvariantCulture));
        EqualNumber(b.executedPlanIds.Count, cap, "stays at cap");
        for (var i = 0; i < 100; i++) EqualBool(b.HasExecutedPlan("plan-" + i.ToString(CultureInfo.InvariantCulture)), false, "oldest evicted");
        EqualBool(b.HasExecutedPlan("plan-100") && b.HasExecutedPlan("plan-" + (cap + 99).ToString(CultureInfo.InvariantCulture)), true, "newer kept");
        EqualString(b.executedPlanIds.Peek(), "plan-100", "FIFO");
        b.RecordExecutedPlan("plan-100"); EqualNumber(b.executedPlanIds.Count, cap, "dup no-op"); EqualString(b.executedPlanIds.Peek(), "plan-100", "no reorder");
        var opts = Opts(); var plan = Plan(b); await b.Execute(plan, Venues(new StubVenue("stub")), opts);
        var refused = new StubVenue("stub"); await Rejects<BadRequest>(() => b.Execute(plan, Venues(refused), opts), "dup refused"); NoCalls(refused, "zero calls");
        for (var i = 0; i < cap; i++) b.RecordExecutedPlan("flush-" + i.ToString(CultureInfo.InvariantCulture));
        EqualBool(b.HasExecutedPlan(b.StringAt(plan, "requestId", "")), false, "aged out");
        var reex = new StubVenue("stub"); EqualString((string)Step(await b.Execute(plan, Venues(reex), opts))["status"], "filled", "re-executes"); Ok(reex.calls.Count > 0, "placed");
    }

    private static async Task FeeInAcquiredAssetIsNetted()
    {
        var r = NewRouter(); var plan = Plan(r, "buy", 0.2, 100, D("slippageBps", 0.0));
        Expect(Step(await r.Execute(plan, Venues(new StubVenue("stub") { feeOverride = D("currency", "BTC", "cost", 0.0002) }), Opts())), ("feeCost", 0.0002), ("feeCurrency", "BTC"), ("grossOutAmount", 0.2), ("outAmount", 0.1998));
        EqualNumber(ToDouble(Step(await r.Execute(plan, Venues(new StubVenue("stub") { feeOverride = D("currency", "USDT", "cost", 0.02) }), Opts("sequential", "allowReexecution", true)))["outAmount"]), 0.2, "quote fee leaves acquired amount alone");
    }

    private static async Task PlanAgeIsReportedAndRefusedOnlyWhenAsked()
    {
        var r = NewRouter(); var route = OneLegRoute("buy", "BTC", "USDT", 0.2, 100); route["calculatedAt"] = 1000000.0;
        var plan = r.BuildExecutionPlan(route, new dict()); var pinned = new PinnedClockRouter(D("apiKey", "test-key")) { pinned = 1060000.0 };
        Func<dict> opts = () => Opts("sequential", "allowReexecution", true);
        var rep = await pinned.Execute(plan, Venues(new StubVenue("stub")), opts());
        EqualNumber(ToDouble(rep["planAgeMs"]), 60000, "age reported"); EqualString((string)Step(rep)["status"], "filled", "default allows");
        var strict = new StubVenue("stub"); var sOpts = opts(); sOpts["maxPlanAgeMs"] = 30000.0;
        await Rejects<ExchangeError>(() => pinned.Execute(plan, Venues(strict), sOpts), "stale refused"); NoCalls(strict, "zero calls");
        var wOpts = opts(); wOpts["maxPlanAgeMs"] = 120000.0;
        EqualString((string)Step(await pinned.Execute(plan, Venues(new StubVenue("stub")), wOpts))["status"], "filled", "within limit passes");
        var undated = Plan(r);
        EqualNumber(ToDouble((await pinned.Execute(undated, Venues(new StubVenue("stub")), opts()))["planAgeMs"]), -1, "unknown age is -1");
        var uOpts = opts(); uOpts["maxPlanAgeMs"] = 30000.0;
        await Rejects<ExchangeError>(() => pinned.Execute(undated, Venues(new StubVenue("stub")), uOpts), "undatable refused");
    }

    private static async Task AtomicIshDemandsPrefunding()
    {
        var r = NewRouter(); var plan = r.BuildExecutionPlan(TwoHopRoute(), new dict());
        EqualNumber(ToDouble((await r.Execute(plan, Venues(new StubVenue("stub")), Opts("atomic_ish")))["ordersPlaced"]), 2, "pre-funded ok");
        await Rejects<ExchangeError>(() => r.Execute(plan, Venues(new StubVenue("stub") { balanceOverride = D("free", D("USDT", 1.0, "BTC", 0.0)) }), Opts("atomic_ish")), "underfunded refused");
    }

    private static async Task FetchRouteBalancesArePosted()
    {
        var rec = Rec(D("hops", L(), "balancesApplied", "binance.BTC:1,binance.USDT:1000"), "https://example.test/api");
        await rec.FetchRoute("usdt", "btc", D("amountIn", 10.0, "balances", "binance.USDT:1000,binance.BTC:1", "certified", true, "maxVenues", 2));
        EqualString(rec.lastMethod, "POST", "POST"); EqualString(rec.lastUrl, "https://example.test/api/route", "no query string");
        Ok(!rec.lastUrl.Contains("balances", StringComparison.Ordinal) && !rec.lastUrl.Contains("1000", StringComparison.Ordinal), "holdings not in url");
        Expect(rec.lastBody, ("from", "USDT"), ("to", "BTC"), ("balances", "binance.USDT:1000,binance.BTC:1"));
        Ok(rec.lastBody["amountIn"] is double && rec.lastBody["certified"] is bool && rec.lastBody["maxVenues"] is int, "scalar types preserved");
    }

    private static async Task ReadOnlyEndpointsHitTheirOwnPaths()
    {
        var rec = Rec(D("status", "ok", "symbols", L("BTC/USDT"), "exchanges", L(D("exchangeId", "binance"))), "https://example.test/api");
        await rec.FetchHealth(); EqualString(rec.lastUrl, "https://example.test/api/health", "health");
        await rec.FetchReadiness(); EqualString(rec.lastUrl, "https://example.test/api/ready", "ready");
        await rec.FetchVersion(); EqualString(rec.lastUrl, "https://example.test/api/version", "version");
        EqualNumber((await rec.FetchSymbols()).Count, 1, "symbols"); EqualString(rec.lastUrl, "https://example.test/api/symbols", "symbols path");
        EqualNumber((await rec.FetchExchangesStatus()).Count, 1, "exchanges"); EqualString(rec.lastUrl, "https://example.test/api/exchanges/status", "status path");
        await rec.FetchCachedOrderBook("binance", "BTC/USDT"); EqualString(rec.lastUrl, "https://example.test/api/orderbook/binance/BTC%2FUSDT", "encoded symbol");
        await Rejects<ArgumentsRequired>(() => rec.FetchCachedOrderBook("binance", ""), "empty symbol refused");
    }

    private static async Task BalancesSkipsAndSorts()
    {
        var rec = Rec(D("hops", L(), "balancesApplied", "stub.BTC:1,stub.USDT:1000"));
        var route = await rec.FetchRouteWithBalances("USDT", "BTC", Venues(new StubVenue("stub")), D("amountIn", 10.0));
        EqualString((string)route["balancesUsed"], "stub.USDT:1000,stub.BTC:1", "largest first, ZERO gone");
        EqualNumber(ToList(route["balancesDropped"]).Count, 0, "nothing dropped"); EqualString(rec.lastMethod, "POST", "POST");
        EqualString((string)rec.lastBody["balances"], "stub.USDT:1000,stub.BTC:1", "body"); Ok(!rec.lastUrl.Contains("balances", StringComparison.Ordinal), "not in url");
    }

    private static async Task BalancesEntryCap()
    {
        var free = Enumerable.Range(0, 70).ToDictionary(i => "C" + i.ToString(CultureInfo.InvariantCulture), i => (object)(double)(i + 1));
        var route = await Rec(D("hops", L(), "balancesApplied", "x")).FetchRouteWithBalances("USDT", "BTC", Venues(new StubVenue("stub") { balanceOverride = D("free", free) }), D("amountIn", 10.0));
        var dropped = ToList(route["balancesDropped"]);
        EqualNumber(dropped.Count, 6, "six dropped"); EqualNumber(((string)route["balancesUsed"]).Split(',').Length, 64, "64 survive");
        foreach (var d in dropped) { var e = ToDict(d); EqualString((string)e["reason"], "entry_cap", "entry_cap"); Ok(ToDouble(e["amount"]) <= 6, "smallest dropped"); }
    }
}
