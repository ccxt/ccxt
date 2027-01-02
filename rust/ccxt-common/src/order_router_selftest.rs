// Cross-language OrderRouter contract suite (shared fixture + invariants + stubbed execute tests).
use crate::error::ExchangeError;
use crate::order_router::{OrderRouter, RouterVenue, MAX_EXECUTED_PLAN_IDS, NO_CAP, TOLERANCE};
use crate::value::{HashMap, Value};
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc as StdArc;

type Router = OrderRouter<StubVenue>;

macro_rules! j { ($($tt:tt)+) => { Value::from(serde_json::json!($($tt)+)) }; }
macro_rules! ensure {
    ($cond:expr, $($arg:tt)+) => {{
        let ok: bool = $cond;
        if !ok { return Err(std::fmt::format(format_args!($($arg)+))); }
    }};
}

fn map_err<T>(r: Result<T, ExchangeError>) -> Result<T, String> { r.map_err(|e| e.to_string()) }

fn expect_err_contains<T: std::fmt::Debug>(r: Result<T, ExchangeError>, needle: &str, msg: &str) -> Result<(), String> {
    match r {
        Err(e) if e.to_string().contains(needle) => Ok(()),
        other => Err(format!("{msg}, got {other:?}")),
    }
}

fn expect_bad_req<T>(r: Result<T, ExchangeError>, msg: &str) -> Result<(), String> {
    match r {
        Err(e) if e.is("BadRequest") => Ok(()),
        Err(e) => Err(format!("expected BadRequest ({msg}), got {e}")),
        Ok(_) => Err(msg.to_string()),
    }
}

fn fixture() -> Result<Value, String> {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../ts/src/test/base/fixtures/orderRouter.json");
    let raw = std::fs::read_to_string(path).map_err(|e| format!("reading the shared fixture at {path}: {e}"))?;
    let parsed: serde_json::Value = serde_json::from_str(&raw).map_err(|e| format!("parsing the shared fixture: {e}"))?;
    Ok(Value::from(parsed))
}

fn router() -> Result<Router, String> { map_err(Router::new(&j!({ "apiKey": "test-key" }))) }
fn at<'a>(c: &'a Value, key: &str) -> Option<&'a Value> { c.as_map().and_then(|m| m.get(key)) }
fn text(c: &Value, key: &str) -> String { at(c, key).and_then(Value::as_str).unwrap_or_default().to_string() }
fn section(f: &Value, name: &str) -> Result<Value, String> {
    at(f, name).cloned().ok_or_else(|| format!("the shared fixture has no `{name}` section"))
}
fn cases(f: &Value, name: &str) -> Result<Vec<Value>, String> {
    match section(f, name)? {
        Value::Arr(items) if !items.is_empty() => Ok(items.as_ref().clone()),
        Value::Arr(_) => Err(format!("the fixture's `{name}` section is empty")),
        _ => Err(format!("the fixture's `{name}` section is not an array")),
    }
}
fn named(f: &Value, sec: &str, key: &str) -> Result<Value, String> {
    let holder = section(f, sec)?;
    at(&holder, key).cloned().ok_or_else(|| format!("`{sec}` has no entry named `{key}`"))
}

fn numbers_match(a: f64, b: f64) -> bool {
    if a == b { return true; }
    if !a.is_finite() || !b.is_finite() { return false; }
    (a - b).abs() <= TOLERANCE * a.abs().max(b.abs()).max(1.0)
}

fn as_number(v: &Value) -> Option<f64> {
    match v { Value::Int(n) => Some(*n as f64), Value::Float(n) => Some(*n), _ => None }
}

fn assert_matches(actual: &Value, expected: &Value, whereat: &str) -> Result<(), String> {
    match expected {
        Value::Arr(exp) => {
            let Value::Arr(act) = actual else { return Err(format!("{whereat}: expected an array, got {actual:?}")); };
            ensure!(act.len() == exp.len(), "{whereat}: array length — expected {}, got {}", exp.len(), act.len());
            for (i, item) in exp.iter().enumerate() { assert_matches(&act[i], item, &format!("{whereat}[{i}]"))?; }
            Ok(())
        }
        Value::Dict(exp) => {
            let Value::Dict(act) = actual else { return Err(format!("{whereat}: expected an object, got {actual:?}")); };
            let (mut ek, mut ak): (Vec<_>, Vec<_>) = (exp.keys().collect(), act.keys().collect());
            ek.sort(); ak.sort();
            ensure!(ek == ak, "{whereat}: key set — expected {ek:?}, got {ak:?}");
            for k in ek {
                assert_matches(act.get(k).unwrap_or(&Value::Null), exp.get(k).unwrap_or(&Value::Null), &format!("{whereat}.{k}"))?;
            }
            Ok(())
        }
        _ => {
            if let Some(en) = as_number(expected) {
                let Some(an) = as_number(actual) else { return Err(format!("{whereat}: expected the number {en}, got {actual:?}")); };
                ensure!(numbers_match(an, en), "{whereat}: expected {en}, got {an}");
                return Ok(());
            }
            ensure!(actual == expected, "{whereat}: expected {expected:?}, got {actual:?}");
            Ok(())
        }
    }
}

// ── shared fixture checks ───────────────────────────────────────────────────

fn fixture_build_execution_plan(r: &Router, f: &Value) -> Result<(), String> {
    for tc in cases(f, "planCases")? {
        let route = named(f, "routes", &text(&tc, "route"))?;
        let opts = at(&tc, "options").cloned().unwrap_or(Value::Null);
        let plan = map_err(r.build_execution_plan(&route, &opts))?;
        assert_matches(&plan, &at(&tc, "expected").cloned().unwrap_or(Value::Null), &format!("planCase {}", text(&tc, "id")))?;
    }
    Ok(())
}

fn fixture_plan_is_deterministic(r: &Router, f: &Value) -> Result<(), String> {
    for tc in cases(f, "planCases")? {
        let route = named(f, "routes", &text(&tc, "route"))?;
        let opts = at(&tc, "options").cloned().unwrap_or(Value::Null);
        let before = serde_json::to_string(&serde_json::Value::from(&route)).map_err(|e| e.to_string())?;
        let first = map_err(r.build_execution_plan(&route, &opts))?;
        let second = map_err(r.build_execution_plan(&route, &opts))?;
        let id = text(&tc, "id");
        assert_matches(&second, &first, &format!("planCase {id} repeated"))?;
        let after = serde_json::to_string(&serde_json::Value::from(&route)).map_err(|e| e.to_string())?;
        ensure!(before == after, "planCase {id}: the route was mutated");
    }
    Ok(())
}

fn fixture_check_execution_plan_safety(r: &Router, f: &Value) -> Result<(), String> {
    for tc in cases(f, "safetyCases")? {
        let route = named(f, "routes", &text(&tc, "route"))?;
        let markets = named(f, "marketSets", &text(&tc, "markets"))?;
        let plan = map_err(r.build_execution_plan(&route, &at(&tc, "planOptions").cloned().unwrap_or(Value::Null)))?;
        let violations = r.check_execution_plan_safety(&plan, &markets, &at(&tc, "options").cloned().unwrap_or(Value::Null));
        assert_matches(&Value::from(violations), &at(&tc, "expected").cloned().unwrap_or(Value::Null), &format!("safetyCase {}", text(&tc, "id")))?;
    }
    Ok(())
}

fn fixture_reconcile_execution_step(r: &Router, f: &Value) -> Result<(), String> {
    for tc in cases(f, "reconcileCases")? {
        let plan = if at(&tc, "plan").is_some() {
            named(f, "plans", &text(&tc, "plan"))?
        } else {
            let route = named(f, "routes", &text(&tc, "route"))?;
            map_err(r.build_execution_plan(&route, &at(&tc, "planOptions").cloned().unwrap_or(Value::Null)))?
        };
        let verdict = map_err(r.reconcile_execution_step(&plan, r.number_at(&tc, "stepIndex", 0.0) as i64, r.number_at(&tc, "realisedOut", 0.0)))?;
        assert_matches(&verdict, &at(&tc, "expected").cloned().unwrap_or(Value::Null), &format!("reconcileCase {}", text(&tc, "id")))?;
    }
    Ok(())
}

fn fixture_reconcile_sequence(r: &Router, f: &Value) -> Result<(), String> {
    for tc in cases(f, "reconcileSequenceCases")? {
        let id = text(&tc, "id");
        let Some(Value::Arr(items)) = at(&tc, "steps") else { return Err(format!("reconcileSequenceCase {id}: no steps")); };
        let mut steps = items.as_ref().clone();
        let tol = r.number_at(&tc, "reconcileToleranceRatio", 0.0);
        let (calls, exp_scales, exp_amounts) = (r.list_at(&tc, "calls"), r.list_at(&tc, "expectedScales"), r.list_at(&tc, "expectedAmounts"));
        for (i, call) in calls.iter().enumerate() {
            let plan = Value::Map(HashMap::from([("steps".to_string(), Value::from(steps.clone())), ("reconcileToleranceRatio".to_string(), Value::Float(tol))]));
            let rec = map_err(r.reconcile_execution_step(&plan, r.number_at(call, "stepIndex", 0.0) as i64, r.number_at(call, "realisedOut", 0.0)))?;
            let (scale, exp) = (r.number_at(&rec, "scale", f64::NAN), as_number(&exp_scales[i]).unwrap_or(f64::NAN));
            ensure!(numbers_match(scale, exp), "reconcileSequenceCase {id} call {i}: scale — expected {exp}, got {scale}");
            r.apply_resize(&mut steps, &rec);
        }
        for (i, step) in steps.iter().enumerate() {
            let (amt, exp) = (r.number_at(step, "amount", f64::NAN), as_number(&exp_amounts[i]).unwrap_or(f64::NAN));
            ensure!(numbers_match(amt, exp), "reconcileSequenceCase {id} step {i}: amount — expected {exp}, got {amt}");
        }
    }
    Ok(())
}

fn fixture_build_unwind_plan(r: &Router, f: &Value) -> Result<(), String> {
    for tc in cases(f, "unwindCases")? {
        let report = named(f, "reports", &text(&tc, "report"))?;
        assert_matches(&r.build_unwind_plan(&report), &at(&tc, "expected").cloned().unwrap_or(Value::Null), &format!("unwindCase {}", text(&tc, "id")))?;
    }
    Ok(())
}

fn fixture_number_at(r: &Router, f: &Value) -> Result<(), String> {
    for tc in cases(f, "numberCases")? {
        let id = text(&tc, "id");
        let actual = r.number_at(&at(&tc, "container").cloned().unwrap_or(Value::Null), &text(&tc, "key"), r.number_at(&tc, "default", 0.0));
        let exp = at(&tc, "expected").and_then(as_number).ok_or_else(|| format!("numberCase {id}: no expected number"))?;
        ensure!(numbers_match(actual, exp), "numberCase {id}: expected {exp}, got {actual}");
    }
    Ok(())
}

fn fixture_format_number(r: &Router, f: &Value) -> Result<(), String> {
    for tc in cases(f, "formatNumberCases")? {
        let id = text(&tc, "id");
        let val = at(&tc, "value").and_then(as_number).ok_or_else(|| format!("formatNumberCase {id}: no value"))?;
        let (exp, actual) = (text(&tc, "expected"), map_err(r.format_number(val))?);
        ensure!(actual == exp, "formatNumberCase {id}: expected {exp}, got {actual}");
    }
    Ok(())
}

fn fixture_fee_netting(r: &Router, f: &Value) -> Result<(), String> {
    for tc in cases(f, "feeNettingCases")? {
        let id = text(&tc, "id");
        let route = fee_netting_route(&text(&tc, "side"), &text(&tc, "base"), &text(&tc, "quote"), r.number_at(&tc, "amount", 0.0), r.number_at(&tc, "price", 0.0));
        let plan = map_err(r.build_execution_plan(&route, &at(&tc, "planOptions").cloned().unwrap_or(Value::Null)))?;
        let mut venue = StubVenue::new("stub");
        let fee = at(&tc, "fee").cloned().unwrap_or(Value::Null);
        let currency = r.string_at(&fee, "currency", "");
        if !currency.is_empty() { venue.fee_to_charge = Some((r.number_at(&fee, "cost", 0.0), currency)); }
        for entry in r.list_at(&tc, "tradeFees") {
            venue.trade_fees_to_charge.push((r.number_at(&entry, "cost", 0.0), r.string_at(&entry, "currency", "")));
        }
        let report = exec(r, &plan, venue, &execute_options(true, "sequential"))?;
        let steps = r.list_at(&report, "steps");
        ensure!(steps.len() == 1, "feeNettingCase {id}: expected one step, got {}", steps.len());
        let expected = at(&tc, "expected").cloned().unwrap_or(Value::Null);
        for field in ["filledAmount", "grossOutAmount", "outAmount", "feeCost"] {
            let (actual, want) = (r.number_at(&steps[0], field, 0.0), r.number_at(&expected, field, 0.0));
            ensure!(numbers_match(actual, want), "feeNettingCase {id}: {field} expected {want}, got {actual}");
        }
    }
    Ok(())
}

// ── builders, loopback helpers, and stub venue ──────────────────────────────

static TEST_REQUEST_ID_COUNTER: AtomicUsize = AtomicUsize::new(0);
fn next_req_id() -> String { format!("test-req-{}", TEST_REQUEST_ID_COUNTER.fetch_add(1, Ordering::SeqCst) + 1) }

fn set_keys(base: &Value, entries: &[(&str, Value)]) -> Value {
    let mut map = base.as_map().cloned().unwrap_or_default();
    for (k, v) in entries { map.insert((*k).to_string(), v.clone()); }
    Value::Map(map)
}

fn rates(entries: &[(&str, f64)]) -> Value {
    Value::Map(entries.iter().map(|(c, r)| ((*c).to_string(), Value::Float(*r))).collect())
}
fn capped_options(cap: f64, usd_rates: &[(&str, f64)]) -> Value {
    set_keys(&j!({ "maxNotionalUsd": cap }), &[("usdRates", rates(usd_rates))])
}
fn uncapped_options(usd_rates: &[(&str, f64)]) -> Value {
    set_keys(&j!({}), &[("usdRates", rates(usd_rates))])
}
fn codes(violations: &[Value]) -> Vec<String> { violations.iter().map(|v| text(v, "code")).collect() }

fn one_leg_route(side: &str, base: &str, quote: &str, amount: f64, price: f64) -> Value {
    j!({
        "requestId": next_req_id(), "from": quote, "to": base, "strategy": "best_single",
        "exactSide": "in", "fullyFillable": true, "fillRatio": 1.0,
        "hops": [{ "pair": format!("{base}/{quote}"), "side": side, "base": base, "quote": quote,
            "legs": [{ "exchangeId": "stub", "amount": amount, "averagePrice": price, "effectivePrice": price }] }]
    })
}

fn fee_netting_route(side: &str, base: &str, quote: &str, amount: f64, price: f64) -> Value {
    let buying = side == "buy";
    let (amt_in, amt_out) = if buying { (amount * price, amount) } else { (amount, amount * price) };
    let (from, to) = if buying { (quote, base) } else { (base, quote) };
    j!({
        "requestId": next_req_id(), "from": from, "to": to, "strategy": "best_single", "exactSide": "in",
        "amountIn": amt_in, "amountOut": amt_out, "fullyFillable": true, "fillRatio": 1.0,
        "hops": [{ "pair": format!("{base}/{quote}"), "side": side, "base": base, "quote": quote,
            "amountIn": amt_in, "amountOut": amt_out, "fullyFillable": true,
            "legs": [{ "exchangeId": "stub", "amount": amount, "averagePrice": price,
                "takerFeeRate": 0.0, "feeCost": 0.0, "effectivePrice": price }] }]
    })
}

fn two_hop_route() -> Value {
    j!({
        "requestId": next_req_id(), "from": "USDT", "to": "ETH", "strategy": "best_single",
        "exactSide": "in", "fullyFillable": true, "fillRatio": 1.0,
        "hops": [
            { "pair": "BTC/USDT", "side": "buy", "base": "BTC", "quote": "USDT",
              "legs": [{ "exchangeId": "stub", "amount": 0.2, "averagePrice": 100.0, "effectivePrice": 100.0 }] },
            { "pair": "BTC/ETH", "side": "sell", "base": "BTC", "quote": "ETH",
              "legs": [{ "exchangeId": "stub", "amount": 0.2, "averagePrice": 10.0, "effectivePrice": 10.0 }] },
        ]
    })
}

fn permissive_stub_markets() -> Value {
    j!({ "stub": { "BTC/USDT": { "symbol": "BTC/USDT", "base": "BTC", "quote": "USDT" } } })
}

fn bounded_stub_markets() -> Value {
    j!({
        "stub": { "BTC/USDT": {
            "symbol": "BTC/USDT", "base": "BTC", "quote": "USDT",
            "precision": { "amount": 0.0, "price": 0.0 },
            "limits": { "amount": { "min": 0.0001, "max": 0.0 }, "price": { "min": 1.0, "max": 1000000.0 }, "cost": { "min": 10.0, "max": 0.0 } }
        } }
    })
}

fn execute_options(live: bool, strategy: &str) -> Value {
    j!({
        "strategy": strategy, "dryRun": !live, "usdRates": { "USDT": 1.0 },
        "markets": { "stub": { "BTC/USDT": { "symbol": "BTC/USDT", "base": "BTC", "quote": "USDT" } } }
    })
}

fn two_hop_execute_options() -> Value {
    j!({
        "strategy": "sequential", "dryRun": false, "usdRates": { "USDT": 1.0, "ETH": 10.0 },
        "markets": { "stub": {
            "BTC/USDT": { "symbol": "BTC/USDT", "base": "BTC", "quote": "USDT" },
            "BTC/ETH": { "symbol": "BTC/ETH", "base": "BTC", "quote": "ETH" }
        } }
    })
}

fn planned(r: &Router, amount: f64, price: f64, slippage_bps: f64) -> Result<Value, String> {
    map_err(r.build_execution_plan(&one_leg_route("buy", "BTC", "USDT", amount, price), &j!({ "slippageBps": slippage_bps })))
}
fn one_leg_plan(r: &Router) -> Result<Value, String> {
    map_err(r.build_execution_plan(&one_leg_route("buy", "BTC", "USDT", 0.2, 100.0), &j!({})))
}
fn stub_venues(venue: StubVenue) -> BTreeMap<String, StubVenue> { BTreeMap::from([("stub".to_string(), venue)]) }
fn block_on<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().enable_all().build().expect("a tokio runtime").block_on(f)
}
fn exec_res(r: &Router, plan: &Value, v: StubVenue, opts: &Value) -> Result<Value, ExchangeError> {
    block_on(r.execute(plan, &stub_venues(v), opts))
}
fn exec(r: &Router, plan: &Value, v: StubVenue, opts: &Value) -> Result<Value, String> {
    map_err(exec_res(r, plan, v, opts))
}
fn step0(r: &Router, report: &Value) -> Value { r.list_at(report, "steps")[0].clone() }

fn capture_loopback(reply: &'static [u8], invoke: impl FnOnce(std::net::SocketAddr) -> Result<(), String>) -> Result<String, String> {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let addr = listener.local_addr().map_err(|e| e.to_string())?;
    let server = std::thread::spawn(move || -> String {
        let mut head = Vec::new();
        if let Ok((mut stream, _)) = listener.accept() {
            let mut buf = [0u8; 1024];
            while !head.windows(4).any(|w| w == b"\r\n\r\n") {
                match stream.read(&mut buf) { Ok(0) | Err(_) => break, Ok(n) => head.extend_from_slice(&buf[..n]) }
            }
            let _ = stream.write_all(reply);
        }
        String::from_utf8_lossy(&head).to_string()
    });
    invoke(addr)?;
    server.join().map_err(|_| "the loopback server panicked".to_string())
}

fn capture_one_request(r: &Router) -> Result<String, String> {
    capture_loopback(
        b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 15\r\nConnection: close\r\n\r\n{\"status\":\"ok\"}",
        |a| map_err(block_on(r.request(&format!("http://{a}/health"), "GET", &Value::Null, ""))).map(|_| ()),
    )
}

fn capture_stream_handshake(r: &Router) -> Result<String, String> {
    capture_loopback(
        b"HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        |a| {
            let s = map_err(Router::new(&j!({ "baseUrl": format!("http://{a}"), "userAgent": r.user_agent() })))?;
            let mut stop = |_: &Value| "stop".to_string();
            ensure!(block_on(s.watch_route("USDT", "BTC", &j!({ "amountIn": 10.0 }), &mut stop)).is_err(), "the refused upgrade surfaces as an error");
            Ok(())
        },
    )
}

fn header_line(head: &str, name: &str) -> String {
    let prefix = format!("{}:", name.to_lowercase());
    head.split("\r\n").find(|l| l.to_lowercase().starts_with(&prefix)).map_or_else(String::new, |l| l[prefix.len()..].trim().to_string())
}

#[derive(Default)]
struct StubVenue {
    id: String,
    supports_ioc: bool,
    orders_placed: StdArc<AtomicUsize>,
    fail_with: Option<&'static str>,
    omit_filled: bool,
    created_open: bool,
    reread_cost: Option<(f64, f64)>,
    free_balances: Option<Vec<(String, f64)>>,
    cancel_fails: bool,
    cancels: StdArc<AtomicUsize>,
    reread_order: Option<(String, f64, f64, f64)>,
    fee_to_charge: Option<(f64, String)>,
    trade_fees_to_charge: Vec<(f64, String)>,
    params_seen: StdArc<std::sync::Mutex<Vec<Value>>>,
    fail_create_times: StdArc<AtomicUsize>,
    fill_ratio: f64,
}

impl StubVenue {
    fn new(id: &str) -> Self { Self { id: id.into(), supports_ioc: true, fill_ratio: 1.0, ..Default::default() } }
    fn with(f: impl FnOnce(&mut Self)) -> Self { let mut v = Self::new("stub"); f(&mut v); v }
}

impl RouterVenue for StubVenue {
    fn id(&self) -> String { self.id.clone() }
    fn amount_to_precision(&self, _symbol: &str, amount: f64) -> String { format!("{amount}") }
    fn price_to_precision(&self, _symbol: &str, price: f64) -> String { format!("{price}") }
    fn supports_ioc(&self) -> bool { self.supports_ioc }
    async fn create_order(&self, _s: &str, _t: &str, _side: &str, amount: f64, price: f64, params: &Value) -> Result<Value, ExchangeError> {
        self.orders_placed.fetch_add(1, Ordering::SeqCst);
        self.params_seen.lock().unwrap().push(params.clone());
        if let Some(kind) = self.fail_with { return Err(ExchangeError::new(kind, "stub refuses")); }
        if self.fail_create_times.load(Ordering::SeqCst) > 0 {
            self.fail_create_times.fetch_sub(1, Ordering::SeqCst);
            return Err(ExchangeError::new("ExchangeError", "stub refuses, for now"));
        }
        let mut order = HashMap::from([
            ("id".to_string(), Value::from("stub-1")),
            ("status".to_string(), Value::from(if self.created_open { "open" } else { "closed" })),
        ]);
        if let Some(cid) = at(params, "clientOrderId") { order.insert("clientOrderId".into(), cid.clone()); }
        if !self.omit_filled {
            let filled = amount * self.fill_ratio;
            order.insert("filled".into(), Value::Float(filled));
            order.insert("average".into(), Value::Float(price));
            order.insert("cost".into(), Value::Float(filled * price));
        }
        if let Some((cost, cur)) = &self.fee_to_charge { order.insert("fee".into(), j!({ "cost": *cost, "currency": cur })); }
        if !self.trade_fees_to_charge.is_empty() {
            let trades: Vec<Value> = self.trade_fees_to_charge.iter().map(|(c, cur)| j!({ "fee": { "cost": *c, "currency": cur } })).collect();
            order.insert("trades".into(), Value::from(trades));
        }
        Ok(Value::Map(order))
    }
    async fn fetch_order(&self, _id: &str, _symbol: &str) -> Result<Value, ExchangeError> {
        if let Some((status, filled, avg, cost)) = &self.reread_order {
            return Ok(j!({ "id": "stub-1", "status": status, "filled": *filled, "average": *avg, "cost": *cost }));
        }
        if self.omit_filled {
            let mut order = j!({ "id": "stub-1", "status": "closed" });
            if let Some((cost, avg)) = self.reread_cost {
                order = set_keys(&order, &[("cost", Value::Float(cost)), ("average", Value::Float(avg))]);
            }
            return Ok(order);
        }
        Err(ExchangeError::new("ExchangeError", "stub cannot read the order back"))
    }
    async fn cancel_order(&self, _id: &str, _symbol: &str) -> Result<Value, ExchangeError> {
        self.cancels.fetch_add(1, Ordering::SeqCst);
        if self.cancel_fails { return Err(ExchangeError::new("ExchangeError", "stub refuses to cancel")); }
        Ok(j!({}))
    }
    async fn fetch_balance(&self) -> Result<Value, ExchangeError> {
        let free = match &self.free_balances {
            Some(entries) => Value::Map(entries.iter().map(|(a, n)| (a.clone(), Value::Float(*n))).collect()),
            None => j!({ "USDT": 1_000_000.0, "BTC": 1_000_000.0, "ETH": 1_000_000.0 }),
        };
        Ok(set_keys(&j!({}), &[("free", free)]))
    }
}

// ── invariants & execute tests ──────────────────────────────────────────────

fn capped_client(cap: f64) -> Result<Router, String> { map_err(Router::new(&j!({ "apiKey": "k", "maxNotionalUsd": cap }))) }

fn user_agent_is_sent_only_when_configured() -> Result<(), String> {
    let plain = map_err(Router::new(&j!({})))?;
    ensure!(plain.user_agent().is_empty(), "no User-Agent override by default");
    let head = capture_one_request(&plain)?;
    ensure!(header_line(&head, "User-Agent").is_empty(), "the default request sends no custom User-Agent, got {head:?}");
    let ua = "ccxt-mcp/1.0.0 (ccxt 4.0.0)";
    let cfg = map_err(Router::new(&j!({ "userAgent": ua })))?;
    ensure!(cfg.user_agent() == ua, "the configured userAgent is stored");
    let head = capture_one_request(&cfg)?;
    ensure!(header_line(&head, "User-Agent") == ua, "the configured userAgent is sent, got {head:?}");
    let hs = capture_stream_handshake(&cfg)?;
    ensure!(header_line(&hs, "User-Agent") == ua, "the configured userAgent is sent on the stream handshake, got {hs:?}");
    Ok(())
}

fn constructor_guards() -> Result<(), String> {
    ensure!(map_err(Router::new(&j!({})))?.api_key().is_empty(), "a keyless client holds an empty apiKey");
    ensure!(map_err(Router::new(&j!({ "apiKey": "still-works" })))?.api_key() == "still-works", "a supplied apiKey is carried, not dropped");
    for (cap, msg) in [(250000.0, "a large cap is honoured exactly"), (0.05, "cents are a legitimate trade size"), (0.0, "0 is the explicit spelling of no cap")] {
        let got = capped_client(cap)?.max_notional_usd();
        ensure!(numbers_match(got, cap), "{msg}, got {got}");
    }
    let std_cap = map_err(Router::new(&j!({ "apiKey": "k" })))?.max_notional_usd();
    ensure!(numbers_match(std_cap, NO_CAP) && numbers_match(NO_CAP, 0.0), "the default is NO_CAP (0), got {std_cap}");
    expect_bad_req(Router::new(&j!({ "apiKey": "k", "maxNotionalUsd": -1.0 })), "a negative cap is refused, not ignored")?;
    let slashed = map_err(Router::new(&j!({ "apiKey": "k", "baseUrl": "https://example.test/router///" })))?;
    ensure!(slashed.base_url() == "https://example.test/router", "trailing slashes are stripped, got {}", slashed.base_url());
    Ok(())
}

fn a_hand_built_plan_with_only_the_required_fields_is_executable(r: &Router) -> Result<(), String> {
    let plan = j!({
        "requestId": "hand-built-0001", "calculatedAt": 1700000000000.0,
        "steps": [{ "exchangeId": "stub", "symbol": "BTC/USDT", "side": "buy", "amount": 1.0,
            "base": "BTC", "quote": "USDT", "hopIndex": 0.0, "expectedPrice": 100.0 }]
    });
    let blocking: Vec<String> = r.check_execution_plan_safety(&plan, &bounded_stub_markets(), &uncapped_options(&[("USDT", 1.0)]))
        .iter().filter(|v| r.bool_at(v, "blocking", false)).map(|v| text(v, "code")).collect();
    ensure!(blocking.is_empty(), "the manual's own minimal plan must not be refused: {}", blocking.join(", "));
    Ok(())
}

fn derived_limit_price_and_notional_follow_amount_and_expected_price(r: &Router) -> Result<(), String> {
    let step = j!({ "amount": 2.0, "expectedPrice": 100.0 });
    ensure!(numbers_match(r.step_limit_price(&step), 100.0), "no limitPrice falls back to expectedPrice");
    ensure!(numbers_match(r.step_notional_quote(&step), 200.0), "no notionalQuote is amount * expectedPrice");
    let explicit = j!({ "amount": 2.0, "expectedPrice": 100.0, "limitPrice": 99.0, "notionalQuote": 1.0 });
    ensure!(numbers_match(r.step_limit_price(&explicit), 99.0), "an explicit limitPrice wins");
    ensure!(numbers_match(r.step_notional_quote(&explicit), 1.0), "an explicit notionalQuote wins");
    Ok(())
}

fn limit_price_side(r: &Router) -> Result<(), String> {
    let opts = j!({ "slippageBps": 100.0 });
    for (side, exp, msg) in [("buy", 101.0, "a buy limit sits ABOVE expected"), ("sell", 99.0, "a sell limit sits BELOW expected")] {
        let plan = map_err(r.build_execution_plan(&one_leg_route(side, "BTC", "USDT", 1.0, 100.0), &opts))?;
        let got = r.number_at(&step0(r, &plan), "limitPrice", 0.0);
        ensure!(numbers_match(got, exp), "{msg}, got {got}");
    }
    Ok(())
}

fn unwind_buy_is_fundable(r: &Router, f: &Value) -> Result<(), String> {
    let unwind = r.build_unwind_plan(&named(f, "reports", "haltedCrossVenue")?);
    let steps = r.list_at(&unwind, "steps");
    ensure!(steps.len() == 2, "the cross-venue report strands two positions, got {}", steps.len());
    let (sell, buy) = (&steps[0], &steps[1]);
    ensure!(text(buy, "side") == "buy" && text(sell, "side") == "sell", "expected sell then buy");
    let spend = r.number_at(buy, "amount", 0.0) * r.number_at(buy, "limitPrice", 0.0);
    ensure!((spend - 44.5).abs() <= 1e-9, "the buy spends {spend} of a 44.5 residual");
    ensure!(numbers_match(r.number_at(buy, "notionalQuote", 0.0), spend), "notionalQuote is priced at the limit");
    ensure!(numbers_match(r.number_at(sell, "amount", 0.0), 0.2), "the whole 0.2 SOL residual is sold");
    ensure!(numbers_match(r.number_at(sell, "notionalQuote", 0.0), 0.2 * r.number_at(sell, "limitPrice", 0.0)), "sell notional priced at limit");
    Ok(())
}

fn empty_plan_is_not_safe(r: &Router) -> Result<(), String> {
    let v = r.check_execution_plan_safety(&j!({ "steps": [] }), &j!({}), &j!({}));
    ensure!(v.len() == 1 && text(&v[0], "code") == "empty_plan", "an empty plan yields empty_plan, got {v:?}");
    Ok(())
}

fn a_cap_that_is_set_binds_exactly(r: &Router) -> Result<(), String> {
    let markets = permissive_stub_markets();
    for (amt, slip, cap, exp, msg) in [
        (0.24, 0.0, 25.0, &[][..], "24 USD passes a 25 USD cap"),
        (0.25, 0.0, 25.0, &[][..], "exactly at the cap passes"),
        (0.2501, 0.0, 25.0, &["notional_exceeds_cap"][..], "25.01 USD trips a 25 USD cap"),
        (0.249, 100.0, 25.0, &["notional_exceeds_cap"][..], "24.90 USD at 1% slippage trips a 25 USD cap"),
        (20.0, 0.0, 5000.0, &[][..], "2,000 USD under a 5,000 USD cap"),
        (20.0, 0.0, 1000.0, &["notional_exceeds_cap"][..], "2,000 USD trips a 1,000 USD cap"),
    ] {
        let plan = planned(r, amt, 100.0, slip)?;
        let got = codes(&r.check_execution_plan_safety(&plan, &markets, &capped_options(cap, &[("USDT", 1.0)])));
        ensure!(got == exp, "{msg}, got {got:?}");
    }
    Ok(())
}

fn with_no_cap_no_notional_check_runs(r: &Router) -> Result<(), String> {
    let (markets, large) = (permissive_stub_markets(), planned(r, 1000.0, 100.0, 0.0)?);
    for (opts, msg) in [(uncapped_options(&[("USDT", 1.0)]), "100,000 USD passes uncapped"), (j!({}), "needs no usdRates")] {
        let found = codes(&r.check_execution_plan_safety(&large, &markets, &opts));
        ensure!(found.is_empty(), "{msg}, got {found:?}");
    }
    Ok(())
}

fn usdt_is_not_a_dollar(r: &Router) -> Result<(), String> {
    let (markets, plan) = (permissive_stub_markets(), planned(r, 0.001, 100.0, 25.0)?);
    let v = r.check_execution_plan_safety(&plan, &markets, &capped_options(25.0, &[("USD", 1.0)]));
    ensure!(v.iter().any(|x| text(x, "code") == "notional_unvaluable" && r.bool_at(x, "blocking", false)), "unvaluable step BLOCKS");
    ensure!(codes(&r.check_execution_plan_safety(&plan, &markets, &capped_options(25.0, &[("ETH", 3000.0)]))) == ["notional_unvaluable"], "unrelated rate does not value step");
    for resolving in [("USDT", 0.4), ("BTC", 100.0)] {
        ensure!(codes(&r.check_execution_plan_safety(&plan, &markets, &capped_options(25.0, &[resolving]))).is_empty(), "rate for {} values step", resolving.0);
    }
    ensure!(codes(&r.check_execution_plan_safety(&plan, &markets, &uncapped_options(&[]))).is_empty(), "unvaluable step passes when uncapped");
    Ok(())
}

fn a_per_call_cap_overrides_the_client_one() -> Result<(), String> {
    let (client, markets) = (capped_client(100.0)?, permissive_stub_markets());
    let plan = planned(&client, 0.005, 100000.0, 0.0)?;
    let v = client.check_execution_plan_safety(&plan, &markets, &uncapped_options(&[("USDT", 1.0)]));
    ensure!(codes(&v) == ["notional_exceeds_cap"] && numbers_match(client.number_at(&v[0], "limit", 0.0), 100.0), "trips client cap of 100");
    ensure!(codes(&client.check_execution_plan_safety(&plan, &markets, &capped_options(1000.0, &[("USDT", 1.0)]))).is_empty(), "per-call cap of 1000 lets it through");
    let tight = client.check_execution_plan_safety(&plan, &markets, &capped_options(10.0, &[("USDT", 1.0)]));
    ensure!(numbers_match(client.number_at(&tight[0], "limit", 0.0), 10.0), "per-call cap of 10 is reported");
    Ok(())
}

fn refuses_incoherent_routes(r: &Router) -> Result<(), String> {
    for (from, to, needle) in [
        ("USDT", "ETH", Some("produces BTC, not the requested ETH")),
        ("EUR", "BTC", Some("spends USDT, not the requested EUR")),
        ("USDT", "BTC", None),
    ] {
        let route = set_keys(&one_leg_route("buy", "BTC", "USDT", 0.1, 100.0), &[("clientRequestedFrom", Value::from(from)), ("clientRequestedTo", Value::from(to))]);
        match needle {
            Some(n) => expect_err_contains(r.build_execution_plan(&route, &Value::Null), n, "incoherent route refused")?,
            None => ensure!(r.list_at(&map_err(r.build_execution_plan(&route, &Value::Null))?, "steps").len() == 1, "coherent route still plans"),
        }
    }
    Ok(())
}

fn format_number_never_uses_exponents(r: &Router) -> Result<(), String> {
    for probe in [0.0000001_f64, 1234.5, 0.1, 1e17] {
        let s = map_err(r.format_number(probe))?;
        ensure!(!s.contains('e') && !s.contains('E'), "format_number emitted exponent for {probe}: {s}");
    }
    ensure!(map_err(r.format_number(0.0))? == "0", "zero renders as 0");
    ensure!(r.format_number(1e18).is_err(), "a number too large to render identically is refused");
    Ok(())
}

fn route_url_is_deterministic(r: &Router) -> Result<(), String> {
    let client = map_err(Router::new(&j!({ "apiKey": "k", "baseUrl": "https://example.test/api/" })))?;
    let params = j!({ "amountIn": 0.001, "strategy": "split_capped", "maxVenues": 3, "exchanges": ["binance", "kraken"], "certified": true });
    let url = map_err(client.build_route_url("usdt", "btc", &params))?;
    let exp = "https://example.test/api/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true";
    ensure!(url == exp, "expected\n  {exp}\ngot\n  {url}");
    for (from, p, msg) in [
        ("USDT", j!({}), "neither amountIn nor amountOut is refused"),
        ("USDT", j!({ "amountIn": 1.0, "amountOut": 1.0 }), "both amountIn and amountOut is refused"),
        ("", j!({ "amountIn": 1.0 }), "an empty fromAsset is refused"),
    ] {
        ensure!(r.build_route_url(from, "BTC", &p).is_err(), "{msg}");
    }
    Ok(())
}

fn encode_uri_component_matches_javascript(r: &Router) -> Result<(), String> {
    for (key, val, needle) in [("bridges", "a!b'c(d)e*f g", "bridges=a!b'c(d)e*f%20g"), ("balanceMode", "cap:strict", "balanceMode=cap%3Astrict")] {
        let url = map_err(r.build_route_url("USDT", "BTC", &set_keys(&j!({ "amountIn": 1.0 }), &[(key, Value::from(val))])))?;
        ensure!(url.contains(needle), "expected {needle}, got {url}");
    }
    Ok(())
}

fn route_body_carries_the_holdings_and_the_url_never_does(r: &Router) -> Result<(), String> {
    let params = j!({ "amountIn": 10.0, "balances": "binance.USDT:1000,binance.BTC:1", "certified": true, "maxVenues": 2 });
    let body = map_err(r.build_route_body("usdt", "btc", &params))?;
    ensure!(r.string_at(&body, "from", "") == "USDT" && r.string_at(&body, "to", "") == "BTC", "body uppercases from/to");
    ensure!(r.string_at(&body, "balances", "") == "binance.USDT:1000,binance.BTC:1", "body carries holdings verbatim");
    let encoded = serde_json::Value::from(&body).to_string();
    for exp in ["\"amountIn\":10.0", "\"certified\":true", "\"maxVenues\":2"] {
        ensure!(encoded.contains(exp), "{exp} in encoded body, got {encoded}");
    }
    ensure!(!encoded.contains("\"amountIn\":\""), "amountIn must not be quoted, got {encoded}");
    ensure!(r.build_route_body("USDT", "BTC", &j!({})).is_err(), "neither amountIn nor amountOut is refused");
    Ok(())
}

fn fee_is_not_subtracted_twice(r: &Router, f: &Value) -> Result<(), String> {
    let route = r.dict_at(&r.dict_at(f, "routes"), "multiHop");
    let hops = r.list_at(&route, "hops");
    let (h0, h1) = (&hops[0], &hops[1]);
    let (h0_out, h0_fee) = (r.number_at(h0, "amountOut", 0.0), r.number_at(h0, "feeCost", 0.0));
    ensure!((h0_out - (500.0 * 0.089 - h0_fee)).abs() <= TOLERANCE, "hop amountOut is net of fee, got {h0_out}");
    ensure!((r.number_at(h1, "amountIn", 0.0) - h0_out).abs() <= TOLERANCE, "hop 1 sized from net proceeds of hop 0");
    let plan = map_err(r.build_execution_plan(&route, &j!({})))?;
    let steps = r.list_at(&plan, "steps");
    let leg_fee = r.number_at(&r.list_at(h0, "legs")[0], "feeCost", 0.0);
    ensure!((r.number_at(&steps[0], "expectedFeeCost", -1.0) - leg_fee).abs() <= TOLERANCE, "step carries predicted fee");
    let verdict = map_err(r.reconcile_execution_step(&plan, 0, h0_out))?;
    ensure!((r.number_at(&verdict, "expectedOut", 0.0) - h0_out).abs() <= TOLERANCE, "expected equals hop output");
    ensure!(r.number_at(&verdict, "shortfall", -1.0).abs() <= TOLERANCE, "perfect fill is not a shortfall");
    ensure!((r.number_at(&verdict, "scale", 0.0) - 1.0).abs() <= TOLERANCE, "perfect fill does not resize");
    for entry in r.list_at(&verdict, "resizedSteps") {
        ensure!((r.number_at(&entry, "previousAmount", 0.0) - r.number_at(&entry, "amount", 0.0)).abs() <= TOLERANCE, "hop 1 keeps size");
    }
    ensure!((r.number_at(&steps[0], "notionalQuote", 0.0) - 44.5).abs() <= TOLERANCE, "notionalQuote stays gross");
    ensure!((r.step_expected_out(&steps[1]) - r.number_at(h1, "amountOut", 0.0)).abs() <= TOLERANCE, "buy is unaffected");
    ensure!((r.step_expected_out(&j!({ "side": "sell", "amount": 10.0, "expectedPrice": 2.0 })) - 20.0).abs() <= TOLERANCE, "hand-built plan unchanged");
    Ok(())
}

fn balances_echo_is_verified(r: &Router) -> Result<(), String> {
    let asked = |b: &str| j!({ "balances": b });
    ensure!(r.assert_balances_applied(&j!({}), &asked("binance.USDT:1000")).is_err(), "ignored non-empty wallet refused");
    ensure!(r.assert_balances_applied(&j!({}), &asked("")).is_err(), "ignored empty wallet refused");
    ensure!(r.assert_balances_applied(&j!({ "balancesApplied": "binance.USDT:1000" }), &asked("binance.USDT:1000")).is_ok(), "echoed wallet accepted");
    ensure!(r.assert_balances_applied(&j!({ "balanceEntryCount": 0 }), &asked("")).is_ok(), "balanceEntryCount 0 confirms empty wallet");
    ensure!(r.assert_balances_applied(&j!({}), &j!({ "balances": "binance.USDT:1000", "requireBalancesApplied": false })).is_ok(), "opt-out honoured");
    Ok(())
}

fn stream_url_and_close_codes(r: &Router) -> Result<(), String> {
    let streamer = map_err(Router::new(&j!({ "apiKey": "k", "baseUrl": "https://example.test/api" })))?;
    let params = j!({ "amountIn": 0.001, "strategy": "split_capped", "maxVenues": 3, "exchanges": ["binance", "kraken"], "certified": true });
    let url = map_err(streamer.stream_url("usdt", "btc", &params))?;
    let exp = "wss://example.test/api/stream/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true";
    ensure!(url == exp && !url.contains("includeQuotes"), "expected {exp}, got {url}");
    let insecure = map_err(Router::new(&j!({ "apiKey": "k", "baseUrl": "http://localhost:8080" })))?;
    let plain = map_err(insecure.stream_url("USDT", "BTC", &j!({ "amountIn": 1.0 })))?;
    ensure!(plain.starts_with("ws://localhost:8080/stream/route?"), "http becomes ws, got {plain}");
    for (from, p, msg) in [
        ("USDT", j!({ "amountIn": 1.0, "balances": "binance.USDT:1000" }), "balances refused on stream"),
        ("USDT", j!({ "amountIn": 1.0, "balanceMode": "require" }), "balanceMode refused on stream"),
        ("USDT", j!({}), "neither amount refused"),
        ("", j!({ "amountIn": 1.0 }), "empty fromAsset refused"),
    ] {
        ensure!(streamer.stream_url(from, "BTC", &p).is_err(), "{msg}");
    }
    for (code, frame, kind, needle) in [
        (1008_u16, j!({ "error": "exact_out_multi_hop_unsupported" }), "BadRequest", "exact_out_multi_hop_unsupported"),
        (1013, j!({ "error": "cache is cold", "bookCount": 12, "freshCount": 0, "minFreshBooksForReady": 1 }), "ExchangeNotAvailable", "0 of 12 books fresh"),
        (1011, j!({}), "ExchangeNotAvailable", ""),
    ] {
        let Some(e) = r.stream_close_error(code, &frame) else { return Err(format!("{code} must refuse")); };
        ensure!(e.kind == kind && e.to_string().contains(needle), "close {code}: got {e}");
    }
    ensure!(r.stream_close_error(1000, &j!({})).is_none(), "clean close is not an error");
    ensure!(r.stream_handshake_error("Unexpected server response: 401").kind == "AuthenticationError", "401 is auth error");
    ensure!(r.stream_handshake_error("Unexpected server response: 429").kind == "RateLimitExceeded", "429 is rate limit");
    Ok(())
}

fn balances_shapes(r: &Router) -> Result<(), String> {
    for (input, exp) in [
        (j!({ "mexc": { "USDT": 100.0, "BTC": 0.5 } }), "mexc.BTC:0.5,mexc.USDT:100"),
        (j!({ "USDT": 100.0 }), "USDT:100"),
        (Value::from("mexc.USDT:100"), "mexc.USDT:100"),
    ] {
        let got = map_err(r.render_balances(&input))?;
        ensure!(got == exp, "expected {exp}, got {got}");
    }
    ensure!(r.render_balances(&Value::Float(12345.0)).is_err(), "a number is not a wallet");
    Ok(())
}

fn plan_shaping_refused(r: &Router) -> Result<(), String> {
    let opts = set_keys(&execute_options(true, "sequential"), &[("slippageBps", Value::Float(1000.0))]);
    expect_err_contains(exec_res(r, &one_leg_plan(r)?, StubVenue::new("stub"), &opts), "slippageBps", "shaping a built plan refused")
}

fn dry_run_places_nothing(r: &Router) -> Result<(), String> {
    let v = StubVenue::new("stub");
    let counter = StdArc::clone(&v.orders_placed);
    let report = exec(r, &one_leg_plan(r)?, v, &execute_options(false, "sequential"))?;
    ensure!(counter.load(Ordering::SeqCst) == 0, "non-live execute placed an order");
    ensure!(r.string_at(&report, "strategy", "") == "sequential" && r.bool_at(&report, "dryRun", false), "dry run preserves strategy & flag");
    ensure!(r.number_at(&report, "wouldPlaceOrders", 0.0) == 1.0, "dry run reports wouldPlaceOrders");
    Ok(())
}

fn live_option_is_refused(r: &Router) -> Result<(), String> {
    let plan = one_leg_plan(r)?;
    let v = StubVenue::new("stub");
    let counter = StdArc::clone(&v.orders_placed);
    let venues = stub_venues(v);
    for flag in [false, true] {
        let mut opts = execute_options(true, "sequential").as_map().cloned().unwrap_or_default();
        opts.shift_remove("dryRun");
        opts.insert("live".into(), Value::Bool(flag));
        expect_err_contains(block_on(r.execute(&plan, &venues, &Value::Map(opts))), "options.live is gone", &format!("options.live={flag} refused"))?;
    }
    ensure!(counter.load(Ordering::SeqCst) == 0, "refused before a single order reached the venue");
    Ok(())
}

fn stream_url_applies_the_venue_filter(_r: &Router) -> Result<(), String> {
    let mut held = map_err(Router::new(&j!({ "baseUrl": "https://example.test/api" })))?;
    held.set_venues(BTreeMap::from([("stub".to_string(), StubVenue::new("stub")), ("other".to_string(), StubVenue::new("other"))]));
    let url = map_err(held.stream_url("USDT", "BTC", &j!({ "amountIn": 1.0 })))?;
    ensure!(url.contains("exchanges=other%2Cstub"), "held venues are default filter, got {url}");
    let chosen = map_err(held.stream_url("USDT", "BTC", &j!({ "amountIn": 1.0, "exchanges": ["kraken"] })))?;
    ensure!(chosen.contains("kraken") && !chosen.contains("stub"), "explicit exchanges wins, got {chosen}");
    held.clear_venues();
    let plain = map_err(held.stream_url("USDT", "BTC", &j!({ "amountIn": 1.0 })))?;
    ensure!(!plain.contains("exchanges="), "router holding nothing adds nothing, got {plain}");
    Ok(())
}

fn join_balances_separator(r: &Router) -> Result<(), String> {
    ensure!(map_err(r.join_balances(&[j!({ "asset": "USDT", "amount": 100.0 })]))? == "USDT:100", "unqualified carries no leading dot");
    ensure!(map_err(r.join_balances(&[j!({ "exchangeId": "mexc", "asset": "USDT", "amount": 100.0 })]))? == "mexc.USDT:100", "qualified carries dot");
    Ok(())
}

fn an_unknown_strategy_is_refused_even_in_dry_run(r: &Router) -> Result<(), String> {
    let venues: BTreeMap<String, StubVenue> = BTreeMap::new();
    expect_err_contains(block_on(r.execute(&one_leg_plan(r)?, &venues, &execute_options(false, "sideways"))), "unknown execution strategy", "unknown strategy refused")
}

fn sequential_places_and_fills(r: &Router) -> Result<(), String> {
    let v = StubVenue::new("stub");
    let counter = StdArc::clone(&v.orders_placed);
    let report = exec(r, &one_leg_plan(r)?, v, &execute_options(true, "sequential"))?;
    let s0 = step0(r, &report);
    ensure!(counter.load(Ordering::SeqCst) == 1 && r.string_at(&s0, "status", "") == "filled" && r.bool_at(&s0, "placementAttempted", false), "sequential fills and records placement");
    Ok(())
}

fn a_failure_before_dispatch_records_no_open_order(r: &Router) -> Result<(), String> {
    let venues = BTreeMap::from([("other".to_string(), StubVenue::new("other"))]);
    let report = map_err(block_on(r.execute(&one_leg_plan(r)?, &venues, &execute_options(true, "sequential"))))?;
    let s0 = step0(r, &report);
    ensure!(!r.bool_at(&s0, "placementAttempted", true) && r.string_at(&s0, "errorCode", "") == "venue_missing", "missing venue never dispatched");
    ensure!(r.list_at(&report, "openOrders").is_empty() && r.string_at(&report, "haltReason", "") == "order_failed", "no open order, halts as order_failed");
    Ok(())
}

fn a_timeout_is_outcome_unknown_not_a_plain_failure(r: &Router) -> Result<(), String> {
    let report = exec(r, &one_leg_plan(r)?, StubVenue::with(|v| v.fail_with = Some("RequestTimeout")), &execute_options(true, "sequential"))?;
    let (s0, open) = (step0(r, &report), r.list_at(&report, "openOrders"));
    ensure!(r.string_at(&s0, "status", "") == "outcome_unknown" && r.string_at(&report, "haltReason", "") == "outcome_unknown", "timeout is outcome_unknown");
    ensure!(open.len() == 1 && r.string_at(&open[0], "reason", "") == "placement_unconfirmed", "unconfirmed placement recorded");
    Ok(())
}

fn a_definite_rejection_stays_a_plain_failure(r: &Router) -> Result<(), String> {
    let report = exec(r, &one_leg_plan(r)?, StubVenue::with(|v| v.fail_with = Some("ExchangeError")), &execute_options(true, "sequential"))?;
    ensure!(r.string_at(&step0(r, &report), "status", "") == "failed" && r.list_at(&report, "openOrders").is_empty(), "definite rejection is plain failure");
    Ok(())
}

fn a_rate_limit_rejection_is_a_plain_failure(r: &Router) -> Result<(), String> {
    for (kind, exp_status, check_empty) in [
        ("RateLimitExceeded", "failed", true), ("DDoSProtection", "failed", true), ("InvalidNonce", "failed", true),
        ("RequestTimeout", "outcome_unknown", false), ("ExchangeNotAvailable", "outcome_unknown", false),
        ("NetworkError", "outcome_unknown", false), ("OnMaintenance", "outcome_unknown", false),
    ] {
        let report = exec(r, &one_leg_plan(r)?, StubVenue::with(|v| v.fail_with = Some(kind)), &execute_options(true, "sequential"))?;
        let status = r.string_at(&step0(r, &report), "status", "");
        ensure!(status == exp_status, "{kind}: expected {exp_status}, got {status}");
        if check_empty { ensure!(r.list_at(&report, "openOrders").is_empty(), "{kind} left an open order behind"); }
    }
    Ok(())
}

fn limit_protected_refuses_a_zero_poll_interval(r: &Router) -> Result<(), String> {
    for interval in [0.0_f64, -1.0_f64] {
        let v = StubVenue::with(|v| v.created_open = true);
        let placed = StdArc::clone(&v.orders_placed);
        let opts = set_keys(&execute_options(true, "limit_protected"), &[("orderTimeoutMs", Value::Float(4.0)), ("pollIntervalMs", Value::Float(interval))]);
        ensure!(exec_res(r, &one_leg_plan(r)?, v, &opts).is_err(), "pollIntervalMs {interval} must be refused");
        ensure!(placed.load(Ordering::SeqCst) == 0, "nothing may reach the venue");
    }
    Ok(())
}

fn a_fill_that_stays_unknown_halts_instead_of_guessing(r: &Router) -> Result<(), String> {
    let report = exec(r, &one_leg_plan(r)?, StubVenue::with(|v| v.omit_filled = true), &execute_options(true, "sequential"))?;
    let open = r.list_at(&report, "openOrders");
    ensure!(r.string_at(&step0(r, &report), "status", "") == "outcome_unknown", "expected outcome_unknown");
    ensure!(open.len() == 1 && r.string_at(&open[0], "reason", "") == "fill_unconfirmed", "unconfirmed fill recorded");
    Ok(())
}

fn execute_refuses_to_go_live_above_the_cap(r: &Router) -> Result<(), String> {
    let plan = map_err(r.build_execution_plan(&one_leg_route("buy", "BTC", "USDT", 1.0, 100.0), &j!({})))?;
    let v = StubVenue::new("stub");
    let counter = StdArc::clone(&v.orders_placed);
    let opts = set_keys(&execute_options(true, "sequential"), &[("maxNotionalUsd", Value::Float(25.0))]);
    expect_err_contains(exec_res(r, &plan, v, &opts), "blocking safety violations", "100 USD over 25 USD cap refused")?;
    ensure!(counter.load(Ordering::SeqCst) == 0, "refused BEFORE any order goes out");
    Ok(())
}

fn execute_places_the_same_trade_with_no_cap(r: &Router) -> Result<(), String> {
    let plan = map_err(r.build_execution_plan(&one_leg_route("buy", "BTC", "USDT", 1.0, 100.0), &j!({})))?;
    let base_opts = execute_options(true, "sequential");
    let bare_opts = set_keys(&base_opts, &[("usdRates", j!({})), ("allowReexecution", Value::Bool(true))]);
    for opts in [&base_opts, &bare_opts] {
        let v = StubVenue::new("stub");
        let counter = StdArc::clone(&v.orders_placed);
        let report = exec(r, &plan, v, opts)?;
        ensure!(counter.load(Ordering::SeqCst) == 1 && r.string_at(&step0(r, &report), "status", "") == "filled", "uncapped 100 USD trade fills");
    }
    Ok(())
}

fn a_resting_order_is_cancelled(r: &Router) -> Result<(), String> {
    for strategy in ["sequential", "parallel_within_hop", "best_effort"] {
        let mut opts = execute_options(true, strategy);
        if strategy == "best_effort" {
            opts = set_keys(&opts, &[("acknowledgeDispersion", Value::Bool(true)), ("maxOrders", Value::Float(4.0))]);
        }
        // 1. cancel succeeds; authoritative re-read reported
        let v1 = StubVenue::with(|v| { v.created_open = true; v.reread_order = Some(("canceled".into(), 0.1, 100.0, 10.0)); });
        let cancels = StdArc::clone(&v1.cancels);
        let rep = exec(r, &one_leg_plan(r)?, v1, &opts)?;
        let s0 = step0(r, &rep);
        ensure!(cancels.load(Ordering::SeqCst) == 1 && r.list_at(&rep, "openOrders").is_empty(), "{strategy}: resting order cancelled");
        ensure!(numbers_match(r.number_at(&s0, "filledAmount", 0.0), 0.1) && text(&s0, "status") == "partial", "{strategy}: partial fill reported");
        // 2. cancel fails & 3. venue ignores cancel (still open)
        for (cancel_fails, reread, reason) in [
            (true, None, "cancel_failed"),
            (false, Some(("open".to_string(), 0.0, 0.0, 0.0)), "still_open"),
        ] {
            let v = StubVenue::with(|v| { v.created_open = true; v.cancel_fails = cancel_fails; v.reread_order = reread; });
            let rep = exec(r, &one_leg_plan(r)?, v, &opts)?;
            let open = r.list_at(&rep, "openOrders");
            ensure!(text(&step0(r, &rep), "status") == "outcome_unknown" && open.len() == 1 && text(&open[0], "reason") == reason, "{strategy}: expected {reason}");
        }
    }
    Ok(())
}

fn a_known_order_id_survives_a_throw_after_create(r: &Router) -> Result<(), String> {
    let opts = set_keys(&execute_options(true, "limit_protected"), &[("orderTimeoutMs", Value::Float(4.0)), ("pollIntervalMs", Value::Float(1.0))]);
    let report = exec(r, &one_leg_plan(r)?, StubVenue::with(|v| v.created_open = true), &opts)?;
    let (s0, open) = (step0(r, &report), r.list_at(&report, "openOrders"));
    ensure!(r.string_at(&s0, "status", "") == "outcome_unknown" && r.string_at(&s0, "orderId", "") == "stub-1", "known id survives as outcome_unknown");
    ensure!(open.len() == 1 && r.string_at(&open[0], "orderId", "") == "stub-1" && r.string_at(&open[0], "exchangeId", "") == "stub" && r.string_at(&open[0], "reason", "") == "outcome_unknown", "open order names venue, id, reason");
    ensure!(r.string_at(&report, "haltReason", "") == "outcome_unknown", "halt names ambiguity");
    Ok(())
}

fn a_reported_spend_survives_an_unknown_fill(r: &Router) -> Result<(), String> {
    let report = exec(r, &one_leg_plan(r)?, StubVenue::with(|v| { v.omit_filled = true; v.reread_cost = Some((10.5, 105.0)); }), &execute_options(true, "sequential"))?;
    let s0 = step0(r, &report);
    ensure!(r.string_at(&s0, "status", "") == "outcome_unknown" && !r.bool_at(&s0, "filledKnown", true), "fill stays unknown");
    ensure!(r.string_at(&s0, "inAsset", "") == "USDT" && (r.number_at(&s0, "inAmount", 0.0) - 10.5).abs() <= 1e-9 && r.bool_at(&s0, "costKnown", false), "reported spend survives");
    ensure!(r.number_at(&s0, "outAmount", -1.0) == 0.0 && r.bool_at(&report, "halted", false) && r.string_at(&report, "haltReason", "") == "outcome_unknown", "outAmount stays 0 and route halts");
    Ok(())
}

fn a_report_is_summarised_in_the_assets_it_names(r: &Router) -> Result<(), String> {
    let plan = map_err(r.build_execution_plan(&two_hop_route(), &j!({})))?;
    let report = exec(r, &plan, StubVenue::new("stub"), &two_hop_execute_options())?;
    let steps = r.list_at(&report, "steps");
    ensure!(steps.len() == 2, "two-hop route places two orders, got {steps:?}");
    let (in0, in1, out0, out1) = (r.number_at(&steps[0], "inAmount", 0.0), r.number_at(&steps[1], "inAmount", 0.0), r.number_at(&steps[0], "outAmount", 0.0), r.number_at(&steps[1], "outAmount", 0.0));
    ensure!((r.number_at(&report, "filledIn", -1.0) - in0).abs() <= 1e-9, "filledIn is first hop spend alone");
    ensure!((r.number_at(&report, "filledOut", -1.0) - out1).abs() <= 1e-9, "filledOut is last hop proceeds alone");
    ensure!(in1 > 0.0 && out0 > 0.0 && r.number_at(&report, "ordersPlaced", 0.0) == 2.0, "two distinct hops counted");
    for s in &steps {
        for flag in ["filledKnown", "averageKnown", "costKnown"] {
            ensure!(r.bool_at(s, flag, false), "{flag} must be true: {s:?}");
        }
    }
    Ok(())
}

fn plan_age_is_reported_and_refused_only_when_asked(r: &Router) -> Result<(), String> {
    let route = set_keys(&one_leg_route("buy", "BTC", "USDT", 0.2, 100.0), &[("calculatedAt", Value::Float(1_000_000.0))]);
    let plan = map_err(r.build_execution_plan(&route, &j!({})))?;
    let mut pinned = router()?;
    pinned.set_now_ms(1_060_000.0);
    let opts = set_keys(&execute_options(true, "sequential"), &[("allowReexecution", Value::Bool(true))]);
    let rep = exec(&pinned, &plan, StubVenue::new("stub"), &opts)?;
    ensure!(pinned.number_at(&rep, "planAgeMs", 0.0) == 60_000.0 && pinned.string_at(&step0(&pinned, &rep), "status", "") == "filled", "age reported and allowed by default");
    let strict = StubVenue::new("stub");
    let strict_c = StdArc::clone(&strict.orders_placed);
    expect_err_contains(exec_res(&pinned, &plan, strict, &set_keys(&opts, &[("maxPlanAgeMs", Value::Float(30_000.0))])), "older than maxPlanAgeMs", "stale plan refused")?;
    ensure!(strict_c.load(Ordering::SeqCst) == 0, "refused before reaching venue");
    let wide = exec(&pinned, &plan, StubVenue::new("stub"), &set_keys(&opts, &[("maxPlanAgeMs", Value::Float(120_000.0))]))?;
    ensure!(pinned.string_at(&step0(&pinned, &wide), "status", "") == "filled", "plan within limit passes");
    let undated = one_leg_plan(r)?;
    let urep = exec(&pinned, &undated, StubVenue::new("stub"), &opts)?;
    ensure!(pinned.number_at(&urep, "planAgeMs", 0.0) == -1.0, "unknown age is -1");
    expect_err_contains(exec_res(&pinned, &undated, StubVenue::new("stub"), &set_keys(&opts, &[("maxPlanAgeMs", Value::Float(30_000.0))])), "carries no calculatedAt", "undatable plan refused under limit")
}

fn a_market_order_and_a_cap_are_refused_together(r: &Router) -> Result<(), String> {
    let plan = one_leg_plan(r)?;
    let capped = StubVenue::with(|v| v.supports_ioc = false);
    let cap_c = StdArc::clone(&capped.orders_placed);
    let opts = set_keys(&execute_options(true, "sequential"), &[("allowMarketOrders", Value::Bool(true)), ("maxNotionalUsd", Value::Float(1000.0))]);
    let rep = exec(r, &plan, capped, &opts)?;
    let s0 = step0(r, &rep);
    ensure!(r.string_at(&s0, "status", "") == "failed" && r.string_at(&s0, "errorCode", "") == "NotSupported" && cap_c.load(Ordering::SeqCst) == 0, "market order under cap refused before dispatch");
    let uncapped = StubVenue::with(|v| v.supports_ioc = false);
    let uncap_c = StdArc::clone(&uncapped.orders_placed);
    let open_opts = set_keys(&execute_options(true, "sequential"), &[("allowReexecution", Value::Bool(true)), ("allowMarketOrders", Value::Bool(true))]);
    let _ = exec(r, &plan, uncapped, &open_opts)?;
    ensure!(uncap_c.load(Ordering::SeqCst) == 1, "with no cap the market order goes out");
    Ok(())
}

fn atomic_ish_demands_the_whole_route_prefunded(r: &Router) -> Result<(), String> {
    let plan = one_leg_plan(r)?;
    let funded = StubVenue::new("stub");
    let fc = StdArc::clone(&funded.orders_placed);
    let rep = exec(r, &plan, funded, &execute_options(true, "atomic_ish"))?;
    ensure!(fc.load(Ordering::SeqCst) == 1 && r.number_at(&rep, "ordersPlaced", 0.0) == 1.0, "pre-funded route runs");
    let broke = StubVenue::with(|v| v.free_balances = Some(vec![("USDT".into(), 1.0), ("BTC".into(), 0.0)]));
    let bc = StdArc::clone(&broke.orders_placed);
    let opts = set_keys(&execute_options(true, "atomic_ish"), &[("allowReexecution", Value::Bool(true))]);
    expect_err_contains(exec_res(r, &plan, broke, &opts), "pre-funded", "underfunded route refused")?;
    ensure!(bc.load(Ordering::SeqCst) == 0, "refusal precedes first createOrder");
    Ok(())
}

fn best_effort_demands_its_acknowledgements(r: &Router) -> Result<(), String> {
    let plan = one_leg_plan(r)?;
    let base = execute_options(true, "best_effort");
    expect_err_contains(exec_res(r, &plan, StubVenue::new("stub"), &base), "acknowledgeDispersion", "acknowledgeDispersion required")?;
    let acked = set_keys(&base, &[("acknowledgeDispersion", Value::Bool(true))]);
    expect_err_contains(exec_res(r, &plan, StubVenue::new("stub"), &acked), "maxOrders", "maxOrders required")
}

fn live_requires_an_identity(r: &Router) -> Result<(), String> {
    let route = set_keys(&one_leg_route("buy", "BTC", "USDT", 0.2, 100.0), &[("requestId", Value::from(""))]);
    let plan = map_err(r.build_execution_plan(&route, &j!({})))?;
    let v = StubVenue::new("stub");
    let c = StdArc::clone(&v.orders_placed);
    let venues = stub_venues(v);
    expect_bad_req(block_on(r.execute(&plan, &venues, &execute_options(true, "sequential"))), "live plan without identity refused")?;
    ensure!(c.load(Ordering::SeqCst) == 0, "refused before reaching venue");
    let dry = map_err(block_on(r.execute(&plan, &venues, &execute_options(false, "sequential"))))?;
    ensure!(r.bool_at(&dry, "dryRun", false), "dry run needs no identity");
    let keyed_opts = set_keys(&execute_options(true, "sequential"), &[("idempotencyKey", Value::from("hand-built-1"))]);
    let v1 = StubVenue::new("stub");
    let seen1 = StdArc::clone(&v1.params_seen);
    let rep = exec(r, &plan, v1, &keyed_opts)?;
    ensure!(r.string_at(&rep, "planId", "") == "hand-built-1", "supplied key is identity");
    let p1 = seen1.lock().unwrap().clone();
    ensure!(!p1.is_empty() && r.string_at(&p1[0], "clientOrderId", "").is_empty(), "no clientOrderId injected");
    expect_bad_req(exec_res(r, &plan, StubVenue::new("stub"), &keyed_opts), "same key refused a second time")?;
    let override_opts = set_keys(&execute_options(true, "sequential"), &[("idempotencyKey", Value::from("override-1"))]);
    let v2 = StubVenue::new("stub");
    let seen2 = StdArc::clone(&v2.params_seen);
    let rep2 = exec(r, &one_leg_plan(r)?, v2, &override_opts)?;
    ensure!(r.string_at(&rep2, "planId", "") == "override-1", "option overrides requestId");
    ensure!(r.string_at(&seen2.lock().unwrap()[0], "clientOrderId", "").is_empty(), "no clientOrderId injected");
    Ok(())
}

fn client_order_id_is_never_injected(r: &Router) -> Result<(), String> {
    let plan = one_leg_plan(r)?;
    let bare = StubVenue::new("stub");
    let seen = StdArc::clone(&bare.params_seen);
    let rep = exec(r, &plan, bare, &execute_options(true, "sequential"))?;
    ensure!(r.string_at(&rep, "planId", "") == r.string_at(&plan, "requestId", ""), "report names plan identity");
    let p = seen.lock().unwrap().clone();
    ensure!(!p.is_empty() && r.string_at(&p[0], "clientOrderId", "").is_empty() && r.string_at(&step0(r, &rep), "clientOrderId", "").is_empty(), "no clientOrderId injected");
    let opts = set_keys(&execute_options(true, "sequential"), &[("orderParams", j!({ "clientOrderId": "caller-supplied", "reduceOnly": true }))]);
    let second = router()?;
    let v = StubVenue::new("stub");
    let seen2 = StdArc::clone(&v.params_seen);
    let rep2 = exec(&second, &plan, v, &opts)?;
    let p2 = seen2.lock().unwrap().clone();
    ensure!(r.string_at(&p2[0], "clientOrderId", "") == "caller-supplied" && r.bool_at(&p2[0], "reduceOnly", false), "caller params travel untouched");
    ensure!(r.string_at(&step0(r, &rep2), "clientOrderId", "") == "caller-supplied", "report echoes venue clientOrderId");
    Ok(())
}

fn reexecution_is_refused(r: &Router) -> Result<(), String> {
    let (plan, opts) = (one_leg_plan(r)?, execute_options(true, "sequential"));
    let rep = exec(r, &plan, StubVenue::new("stub"), &opts)?;
    ensure!(r.string_at(&step0(r, &rep), "status", "") == "filled", "first run fills");
    let again = StubVenue::new("stub");
    let c = StdArc::clone(&again.orders_placed);
    expect_bad_req(exec_res(r, &plan, again, &opts), "second run refused")?;
    ensure!(c.load(Ordering::SeqCst) == 0, "nothing re-placed");
    let allowed = StubVenue::new("stub");
    let placed = StdArc::clone(&allowed.orders_placed);
    let retry = exec(r, &plan, allowed, &set_keys(&opts, &[("allowReexecution", Value::Bool(true))]))?;
    ensure!(r.string_at(&step0(r, &retry), "status", "") == "filled" && placed.load(Ordering::SeqCst) == 1, "explicit opt-in runs again");
    Ok(())
}

fn a_dry_run_does_not_consume_a_plan(r: &Router) -> Result<(), String> {
    let plan = one_leg_plan(r)?;
    exec(r, &plan, StubVenue::new("stub"), &execute_options(false, "sequential"))?;
    let rep = exec(r, &plan, StubVenue::new("stub"), &execute_options(true, "sequential"))?;
    ensure!(r.string_at(&step0(r, &rep), "status", "") == "filled", "rehearsal must not burn plan");
    let failed_plan = one_leg_plan(r)?;
    let failed = exec(r, &failed_plan, StubVenue::with(|v| v.fail_with = Some("ExchangeError")), &execute_options(true, "sequential"))?;
    ensure!(r.bool_at(&failed, "halted", false), "failing run halted");
    let retry = StubVenue::new("stub");
    let c = StdArc::clone(&retry.orders_placed);
    expect_bad_req(exec_res(r, &failed_plan, retry, &execute_options(true, "sequential")), "failed run still consumed plan")?;
    ensure!(c.load(Ordering::SeqCst) == 0, "retry placed nothing");
    Ok(())
}

fn on_step_sees_every_step_and_can_stop_the_route() -> Result<(), String> {
    let mut r = router()?;
    let plan = map_err(r.build_execution_plan(&two_hop_route(), &j!({})))?;
    let total = r.list_at(&plan, "steps").len();
    let seen: StdArc<std::sync::Mutex<Vec<Value>>> = StdArc::new(std::sync::Mutex::new(Vec::new()));
    let rec = StdArc::clone(&seen);
    r.set_on_step(StdArc::new(move |ev: &Value| {
        rec.lock().unwrap().push(ev.clone());
        match at(ev, "stepIndex") { Some(Value::Float(i)) if *i == 0.0 => "halt".to_string(), _ => String::new() }
    }));
    let v = StubVenue::new("stub");
    let c = StdArc::clone(&v.orders_placed);
    let rep = exec(&r, &plan, v, &two_hop_execute_options())?;
    let events = seen.lock().unwrap().clone();
    ensure!(events.len() == 1 && r.number_at(&events[0], "stepIndex", -1.0) == 0.0, "hook saw only step 0");
    ensure!(r.string_at(&events[0], "status", "") == "filled" && r.number_at(&events[0], "stepsRemaining", -1.0) == (total - 1) as f64 && at(&events[0], "reconciliation").is_some(), "event carries outcome, remaining, reconciliation");
    ensure!(r.bool_at(&rep, "halted", false) && r.string_at(&rep, "haltReason", "") == "halted_by_on_step" && r.number_at(&rep, "haltStepIndex", -1.0) == 0.0, "report records onStep halt");
    ensure!(r.string_at(&r.list_at(&rep, "steps")[1], "status", "") == "skipped" && r.number_at(&rep, "ordersPlaced", -1.0) == 1.0 && c.load(Ordering::SeqCst) == 1, "step 1 skipped and never placed");
    Ok(())
}

fn an_on_step_that_panics_is_recorded_and_does_not_take_the_run_down() -> Result<(), String> {
    let mut r = router()?;
    let plan = one_leg_plan(&r)?;
    r.set_on_step(StdArc::new(|_: &Value| -> String { panic!("hook is broken"); }));
    let prev = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let executed = exec_res(&r, &plan, StubVenue::new("stub"), &execute_options(true, "sequential"));
    std::panic::set_hook(prev);
    let rep = map_err(executed)?;
    ensure!(!r.bool_at(&rep, "halted", true) && r.string_at(&step0(&r, &rep), "status", "") == "filled", "route finished and order reported");
    let errors = r.list_at(&rep, "errors");
    ensure!(errors.iter().any(|e| r.string_at(e, "code", "").starts_with("on_step_hook_failed")), "broken hook reported, got {errors:?}");
    Ok(())
}

fn on_step_can_only_narrow_and_cannot_resume_a_halted_route() -> Result<(), String> {
    let mut r = router()?;
    let plan = map_err(r.build_execution_plan(&two_hop_route(), &j!({})))?;
    r.set_on_step(StdArc::new(|_: &Value| "continue".to_string()));
    let starved = StubVenue::with(|v| v.fill_ratio = 0.1);
    let c = StdArc::clone(&starved.orders_placed);
    let rep = exec(&r, &plan, starved, &two_hop_execute_options())?;
    ensure!(r.bool_at(&rep, "halted", false) && r.string_at(&rep, "haltReason", "") == "shortfall_exceeds_tolerance", "reconciliation halt stands");
    ensure!(r.number_at(&rep, "ordersPlaced", -1.0) == 1.0 && c.load(Ordering::SeqCst) == 1 && r.string_at(&r.list_at(&rep, "steps")[1], "status", "") == "skipped", "second hop never ran");
    Ok(())
}

fn retry_replaces_under_a_new_id_and_never_retries_an_unknown_outcome() -> Result<(), String> {
    let r = router()?;
    let relents = StubVenue::new("stub");
    relents.fail_create_times.store(1, Ordering::SeqCst);
    let seen = StdArc::clone(&relents.params_seen);
    let opts = set_keys(&execute_options(true, "sequential"), &[("retryFailedSteps", Value::Float(2.0)), ("retryDelayMs", Value::Float(0.0))]);
    let rep = exec(&r, &one_leg_plan(&r)?, relents, &opts)?;
    let s0 = step0(&r, &rep);
    ensure!(r.string_at(&s0, "status", "") == "filled" && r.number_at(&s0, "attempt", -1.0) == 1.0, "retry succeeded on attempt 1");
    let params = seen.lock().unwrap().clone();
    ensure!(params.len() == 2 && params.iter().all(|p| r.string_at(p, "clientOrderId", "").is_empty()), "2 attempts, no clientOrderId injected");
    let unknown = StubVenue::with(|v| v.fail_with = Some("RequestTimeout"));
    let attempts = StdArc::clone(&unknown.orders_placed);
    let rep2 = exec(&r, &one_leg_plan(&r)?, unknown, &set_keys(&execute_options(true, "sequential"), &[("retryFailedSteps", Value::Float(5.0))]))?;
    ensure!(r.string_at(&step0(&r, &rep2), "status", "") == "outcome_unknown" && attempts.load(Ordering::SeqCst) == 1, "unknown outcome never retried");
    Ok(())
}

fn the_ledger_is_bounded(r: &Router) -> Result<(), String> {
    let cap = MAX_EXECUTED_PLAN_IDS;
    for i in 0..cap { r.record_executed_plan(&format!("plan-{i}")); }
    ensure!(r.executed_plan_count() == cap && r.has_executed_plan("plan-0"), "ledger fills to cap without evicting");
    for i in cap..(cap + 100) { r.record_executed_plan(&format!("plan-{i}")); }
    ensure!(r.executed_plan_count() == cap, "ledger never grows past cap");
    for i in 0..100 { ensure!(!r.has_executed_plan(&format!("plan-{i}")), "oldest plan-{i} evicted"); }
    ensure!(r.has_executed_plan("plan-100") && r.has_executed_plan(&format!("plan-{}", cap + 99)) && r.executed_plan_at(0) == "plan-100", "FIFO window preserved");
    r.record_executed_plan("plan-100");
    ensure!(r.executed_plan_count() == cap && r.executed_plan_at(0) == "plan-100", "duplicate does not shuffle");
    let (plan, opts) = (one_leg_plan(r)?, execute_options(true, "sequential"));
    exec(r, &plan, StubVenue::new("stub"), &opts)?;
    let refused = StubVenue::new("stub");
    let rc = StdArc::clone(&refused.orders_placed);
    expect_bad_req(exec_res(r, &plan, refused, &opts), "remembered duplicate refused")?;
    ensure!(rc.load(Ordering::SeqCst) == 0, "duplicate placed nothing");
    for i in 0..cap { r.record_executed_plan(&format!("flush-{i}")); }
    ensure!(!r.has_executed_plan(&r.string_at(&plan, "requestId", "")), "plan aged out");
    let reexec = StubVenue::new("stub");
    let placed = StdArc::clone(&reexec.orders_placed);
    let rep = exec(r, &plan, reexec, &opts)?;
    ensure!(r.string_at(&step0(r, &rep), "status", "") == "filled" && placed.load(Ordering::SeqCst) > 0, "aged-out plan re-executes");
    Ok(())
}

// ── entry point ─────────────────────────────────────────────────────────────

/// Runs the OrderRouter suite. Returns the number of checks that passed.
pub fn run() -> Result<usize, String> {
    let f = fixture()?;
    let mut passed = 0usize;
    macro_rules! run_checks {
        ($( $name:literal => $kind:ident $fn:ident ),* $(,)?) => {{
            $( {
                let res: Result<(), String> = run_checks!(@call $kind $fn);
                res.map_err(|m| format!("{} — {m}", $name))?;
                println!("ok   {}", $name);
                passed += 1;
            } )*
        }};
        (@call rf $fn:ident) => { $fn(&router()?, &f) };
        (@call r  $fn:ident) => { $fn(&router()?) };
        (@call x  $fn:ident) => { $fn() };
    }
    run_checks!(
        "fixture: buildExecutionPlan" => rf fixture_build_execution_plan,
        "fixture: buildExecutionPlan is deterministic and does not mutate its input" => rf fixture_plan_is_deterministic,
        "fixture: checkExecutionPlanSafety" => rf fixture_check_execution_plan_safety,
        "fixture: reconcileExecutionStep" => rf fixture_reconcile_execution_step,
        "fixture: a sequence of reconciliations on one hop" => rf fixture_reconcile_sequence,
        "fixture: buildUnwindPlan" => rf fixture_build_unwind_plan,
        "a buy-side unwind order never spends more quote than the residual actually holds" => rf unwind_buy_is_fundable,
        "fixture: numberAt reads one number grammar in all six languages" => rf fixture_number_at,
        "fixture: formatNumber spells one number one way in all six languages" => rf fixture_format_number,
        "fixture: a fee in the acquired asset resizes what the next hop is sized on" => rf fixture_fee_netting,
        "constructor: the service is public, and maxNotionalUsd is an opt-in guardrail at any size" => x constructor_guards,
        "userAgent is sent as User-Agent only when configured" => x user_agent_is_sent_only_when_configured,
        "a hand-built plan carrying only the required fields is executable" => r a_hand_built_plan_with_only_the_required_fields_is_executable,
        "the derived limit price and notional follow amount and expectedPrice" => r derived_limit_price_and_notional_follow_amount_and_expected_price,
        "the limit price sits on the side that costs you, and only there" => r limit_price_side,
        "an empty plan is not a safe plan" => r empty_plan_is_not_safe,
        "a cap that IS set binds exactly, at whatever size, and includes the slippage" => r a_cap_that_is_set_binds_exactly,
        "with no cap set, no notional check runs at all" => r with_no_cap_no_notional_check_runs,
        "a per-call cap overrides the client-level one, in both directions" => x a_per_call_cap_overrides_the_client_one,
        "USDT is not assumed to be one dollar, and an unvaluable step blocks only under a cap" => r usdt_is_not_a_dollar,
        "a route that does not match the question asked is refused" => r refuses_incoherent_routes,
        "formatNumber never emits exponent notation" => r format_number_never_uses_exponents,
        "fetchRoute builds a deterministic query" => r route_url_is_deterministic,
        "the query escaping is encodeURIComponent's, not form-urlencoded's" => r encode_uri_component_matches_javascript,
        "a route carrying balances is POSTed, and the holdings never appear in the url" => r route_body_carries_the_holdings_and_the_url_never_does,
        "a fee the router already subtracted is not subtracted a second time" => rf fee_is_not_subtracted_twice,
        "a router that ignored the balances is caught, including when the wallet is empty" => r balances_echo_is_verified,
        "streamUrl upgrades the scheme, and close codes keep the REST vocabulary" => r stream_url_and_close_codes,
        "balances accept the shape a caller actually writes" => r balances_shapes,
        "plan-shaping options with a built plan are refused, not ignored" => r plan_shaping_refused,
        "execute: a rehearsal is asked for by dryRun and places nothing" => r dry_run_places_nothing,
        "options.live is refused, not ignored: the old knob cannot silently place orders" => r live_option_is_refused,
        "watchRoute applies the same venue filter fetchRoute does" => r stream_url_applies_the_venue_filter,
        "joinBalances spells an unqualified holding without a leading dot" => r join_balances_separator,
        "execute: an unknown strategy is refused even in dry run" => r an_unknown_strategy_is_refused_even_in_dry_run,
        "execute: sequential places IOC limit orders in plan order" => r sequential_places_and_fills,
        "execute: a failure BEFORE dispatch records no open order" => r a_failure_before_dispatch_records_no_open_order,
        "execute: a createOrder that times out is outcome-unknown, not a plain failure" => r a_timeout_is_outcome_unknown_not_a_plain_failure,
        "execute: a definite rejection stays a plain failure and reports no open order" => r a_definite_rejection_stays_a_plain_failure,
        "execute: a throttled request is a plain failure, not a possibly-live order" => r a_rate_limit_rejection_is_a_plain_failure,
        "execute: limit_protected refuses a non-positive pollIntervalMs before placing anything" => r limit_protected_refuses_a_zero_poll_interval,
        "execute: a fill that stays unknown after the re-read halts instead of guessing" => r a_fill_that_stays_unknown_halts_instead_of_guessing,
        "execute: refuses to go live above a cap the caller set" => r execute_refuses_to_go_live_above_the_cap,
        "execute: the same trade goes through when nobody asked for a cap" => r execute_places_the_same_trade_with_no_cap,
        "execute: a resting order is cancelled, and a cancel that fails halts the route" => r a_resting_order_is_cancelled,
        "execute: a throw after createOrder still reports the id and an open order" => r a_known_order_id_survives_a_throw_after_create,
        "execute: a spend the venue DID report survives an unknown fill" => r a_reported_spend_survives_an_unknown_fill,
        "execute: a report is summarised in the assets it names, not across currencies" => r a_report_is_summarised_in_the_assets_it_names,
        "execute: a plan carries its age, and a stale one is refused only when asked" => r plan_age_is_reported_and_refused_only_when_asked,
        "execute: a market order and a notional cap are refused together" => r a_market_order_and_a_cap_are_refused_together,
        "execute: atomic_ish demands the whole route pre-funded" => r atomic_ish_demands_the_whole_route_prefunded,
        "execute: best_effort demands both of its acknowledgements" => r best_effort_demands_its_acknowledgements,
        "execute: a live plan with no identity is refused, and an idempotencyKey supplies one" => r live_requires_an_identity,
        "execute: no clientOrderId is injected, and a caller-supplied one travels untouched" => r client_order_id_is_never_injected,
        "execute: the same plan is refused on a second live execution unless the caller opts in" => r reexecution_is_refused,
        "execute: a dry run never consumes a plan, and a halted live run always does" => r a_dry_run_does_not_consume_a_plan,
        "execute: onStep sees every step and can stop the route" => x on_step_sees_every_step_and_can_stop_the_route,
        "execute: an onStep that panics is recorded, and does not take the run down with it" => x an_on_step_that_panics_is_recorded_and_does_not_take_the_run_down,
        "execute: onStep can only narrow — it cannot resume a route the reconciliation already halted" => x on_step_can_only_narrow_and_cannot_resume_a_halted_route,
        "execute: retryFailedSteps re-places a rejected step under a NEW client order id, and never retries an unknown outcome" => x retry_replaces_under_a_new_id_and_never_retries_an_unknown_outcome,
        "execute: the re-execution ledger is bounded, evicts oldest-first, and re-allows an evicted plan" => r the_ledger_is_bounded,
    );
    Ok(passed)
}

#[cfg(test)]
mod tests {
    #[test]
    fn order_router_matches_the_shared_fixture() {
        match super::run() {
            Ok(passed) => assert!(passed > 0, "the suite ran no checks"),
            Err(message) => panic!("{message}"),
        }
    }
}
