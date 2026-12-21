// CCXT Rust – test runner entry point.
//
// Thin entry point — mirrors `go/tests/main.go`. All the test logic
// lives in the transpiled `TestMainClass` (`tests.rs`, generated from
// `ts/src/test/tests.ts`). `main` only:
//   * routes `--baseTests` to the base-test suites, and
//   * otherwise hands off to `TestMainClass::init(exchange, symbol, method)`.

use std::process::ExitCode;
use ccxt::Value;
use futures::FutureExt;

mod generated_cores;      // GENERATED: every dispatchable Core + the for_each_* macros
mod assertions;
mod base_tests;
mod language_specific;
mod registry;
pub mod tests_support;       // public so transpiled base/ tests can reach it
pub mod test_helpers;        // hand-written harness helpers for the transpiled tests.rs
pub mod live_dispatch;       // one persistent real Core per id for live tests
pub mod pro_test_helpers;    // hand-written ws_deep_equal used by transpiled WS tests
// Transpiled base tests (test.safeMethods.rs, test.precise.rs, …),
// generated from ts/src/test/base/. Behind a feature flag.
#[cfg(feature = "transpiled-tests")]
#[path = "../base/mod.rs"]
mod base_transpiled;
// Transpiled WS base tests (test.cache.rs, test.orderBook.rs), generated from
// ts/src/pro/test/base/. `test.close` is skipped (needs live WS close
// plumbing). Same feature flag as REST.
#[cfg(feature = "transpiled-tests")]
#[path = "../base_ws/mod.rs"]
mod base_ws_transpiled;
// Transpiled exchange tests (unified-method tests + structure
// validators), generated from ts/src/test/Exchange/. Behind its own
// feature while the harness surface (ExchangeOps, validators) is
// completed — keeps base + id tests building meanwhile.
#[cfg(feature = "exchange-tests")]
#[path = "../exchange/mod.rs"]
pub mod exchange_transpiled;
// WS per-method tests (`ts/src/pro/test/Exchange/test.watch*.ts`), generated
// into `rust/tests/exchange_ws/`. They reuse the REST base validators
// (re-exported from `exchange_transpiled` by that mod.rs) and are dispatched
// under `--ws` by `test_helpers::{getTestFiles, callMethod}`.
#[cfg(feature = "exchange-tests")]
#[path = "../exchange_ws/mod.rs"]
pub mod exchange_ws_transpiled;
// `tests.rs` — the transpiled `TestMainClass` test harness, generated
// from `ts/src/test/tests.ts` by `tsx build/rustTranspiler.ts --testMain`.
mod tests;

use test_helpers::{getCliArgValue, getCliPositionalArg};
use tests::TestMainClass;

// Windows gives the main thread a 1 MiB stack (Linux: 8 MiB), which the binance and bitget
// static tests overflow, so the runner drives its future on a thread with the Linux size.
const RUNNER_STACK_BYTES: usize = 8 * 1024 * 1024;

fn main() -> ExitCode {
    std::thread::Builder::new()
        .name("main".into())
        .stack_size(RUNNER_STACK_BYTES)
        .spawn(|| {
            tokio::runtime::Builder::new_multi_thread()
                .enable_all()
                .build()
                .expect("tokio runtime")
                .block_on(run())
        })
        .expect("spawn the test runner thread")
        .join()
        .unwrap_or(ExitCode::from(101)) // the panic is already printed; 101 = Rust's panic exit code
}

async fn run() -> ExitCode {
    // Install the heavy-field live-lookup callback in the ccxt crate so
    // `exchange.markets` / `.markets_by_id` reads on the test snapshot
    // resolve straight off the cached Core instead of deep-cloning the
    // entire ~4k-entry markets Map on every helper invocation.
    live_dispatch::init_live_lookup();
    // `--prediction` makes the `hyperliquid` id resolve to its prediction-market
    // Core (it also exists as a regular exchange). Prediction-only venues
    // (kalshi/…) resolve unambiguously and need no flag.
    live_dispatch::set_prediction_mode(getCliArgValue(Value::Str("--prediction".into())).as_bool() == Some(true));
    let run_base_tests = getCliArgValue(Value::Str("--baseTests".into())).as_bool() == Some(true);
    // The OrderRouter suite runs on its own flag rather than inside --baseTests,
    // so `npm run test-order-router-rust` can drive just it — the same split the
    // C# runner uses for the same reason.
    let run_order_router_tests =
        getCliArgValue(Value::Str("--orderRouterTests".into())).as_bool() == Some(true);
    if run_order_router_tests {
        match ccxt::order_router_selftest::run() {
            Ok(passed) => {
                println!("[rust] OrderRouter: {passed} passed, 0 failed");
                println!("OrderRouter tests passed!");
                return ExitCode::SUCCESS;
            }
            Err(message) => {
                eprintln!("[rust] OrderRouter FAILED — {message}");
                return ExitCode::FAILURE;
            }
        }
    }
    let ws_tests       = getCliArgValue(Value::Str("--ws".into())).as_bool() == Some(true);
    let verbose        = getCliArgValue(Value::Str("--verbose".into())).as_bool() == Some(true)
                      || getCliArgValue(Value::Str("-v".into())).as_bool() == Some(true);

    // ── base tests ──────────────────────────────────────────────────
    // Mirrors `go/tests/main.go`: run the transpiled `baseTestsInit()`
    // aggregator (generated from `ts/src/test/base/tests.init.ts`) and
    // fail on the first panicking assertion.
    if run_base_tests {
        if let Err(e) = base_tests::run(ws_tests) {
            eprintln!("Hand-written base tests failed: {e}");
            return ExitCode::FAILURE;
        }
        // Rust language-specific tests — mirror of Go's `TestLanguageSpecific`.
        // Runs the typed-surface compile-checks (test.types.rest) before the
        // transpiled base suite. Skipped under `--ws` for parity with Go.
        if !ws_tests {
            if let Err(e) = language_specific::run() {
                eprintln!("Language-specific tests failed: {e}");
                return ExitCode::FAILURE;
            }
            if let Err(e) = language_specific::run_async().await {
                eprintln!("Language-specific tests failed: {e}");
                return ExitCode::FAILURE;
            }
        }
        #[cfg(feature = "transpiled-tests")]
        if !ws_tests {
            if !verbose {
                std::panic::set_hook(Box::new(|_| {}));
            }
            let outcome = std::panic::AssertUnwindSafe(
                base_transpiled::baseTestsInit()
            ).catch_unwind().await;
            let _ = std::panic::take_hook();
            if let Err(e) = outcome {
                let msg = e.downcast_ref::<String>().map(|s| s.as_str())
                    .or_else(|| e.downcast_ref::<&str>().copied())
                    .unwrap_or("<panic>");
                eprintln!("Base tests failed: {msg}");
                return ExitCode::FAILURE;
            }
        }
        // WS base tests: same panic-shield model, runs the transpiled
        // `run_all()` aggregator emitted by
        // `build/rustTranspiler.ts::writeBaseTestsWsModFile`.
        #[cfg(feature = "transpiled-tests")]
        if ws_tests {
            if !verbose {
                std::panic::set_hook(Box::new(|_| {}));
            }
            let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(
                || base_ws_transpiled::run_all()
            ));
            let _ = std::panic::take_hook();
            if let Err(e) = outcome {
                let msg = e.downcast_ref::<String>().map(|s| s.as_str())
                    .or_else(|| e.downcast_ref::<&str>().copied())
                    .unwrap_or("<panic>");
                eprintln!("Base WS tests failed: {msg}");
                return ExitCode::FAILURE;
            }
        }
        println!("Base {} tests passed!", if ws_tests { "WS" } else { "REST" });
        return ExitCode::SUCCESS;
    }

    // ── delegate to the transpiled TestMainClass ────────────────────
    // The static request/response paths dispatch through the registry,
    // whose offline exchanges raise expected parse-step panics that are
    // caught internally — silence the default panic hook so they don't
    // spam stderr (`--verbose` keeps it for debugging).
    if !verbose {
        std::panic::set_hook(Box::new(|_| {}));
    }

    let mut tests = TestMainClass::new();
    let argv_exchange = getCliPositionalArg(Value::Int(0));
    let argv_symbol   = getCliPositionalArg(Value::Int(1));
    let argv_method   = getCliPositionalArg(Value::Int(2));

    let outcome = std::panic::AssertUnwindSafe(
        tests.init(argv_exchange, argv_symbol, argv_method)
    ).catch_unwind().await;

    // NB: the live method-test path calls `exitScript(0)` from inside
    // TestMainClass (transpiled `tests.rs`) which `std::process::exit`s
    // before returning here — so a successful live run prints its
    // completion line from `exitScript`, not from this match.
    match outcome {
        Ok(_)  => ExitCode::SUCCESS,
        Err(_) => {
            eprintln!("test run failed (re-run with --verbose for details)");
            ExitCode::FAILURE
        }
    }
}


// Make `cargo test` a meaningful gate (review #8). The heavy request/response
// suites still run through the `ti-rust` CLI (they need generated fixtures and
// per-exchange flags), but the self-contained hand-written base suite and the
// language-specific typed-surface checks run here as ordinary `#[test]`s.
#[cfg(test)]
mod cargo_test_gate {
    #[test]
    fn base_rest_suite() {
        crate::base_tests::run(false).expect("hand-written base REST tests failed");
    }

    #[test]
    fn base_ws_suite() {
        crate::base_tests::run(true).expect("hand-written base WS tests failed");
    }

    #[test]
    fn language_specific_suite() {
        crate::language_specific::run().expect("language-specific tests failed");
    }

    // ral-65o: the transpiled tests read `exchange.safe_string*_opt(..)`; each twin on the `ExchangeOps`
    // surface equals the boxed reader followed by `.as_str().map(str::to_owned)` (the long form).
    #[test]
    fn exchange_ops_string_reader_twins_match_the_long_form() {
        use crate::test_helpers::ExchangeOps;
        use ccxt::Value;
        let mut m = indexmap::IndexMap::new();
        m.insert("s".to_string(), Value::Str("Ab".into()));
        m.insert("n".to_string(), Value::Int(3));
        m.insert("b".to_string(), Value::Bool(false));
        let entry: ccxt::value::Dict = std::sync::Arc::new(m);
        let ex = &Value::Null;
        for k in ["s", "n", "b", "missing"] {
            for d in [vec![], vec![Value::Str("D".into())], vec![Value::Int(1)]] {
                assert_eq!(ex.safe_string_opt(&entry, Value::Str(k.into()), &d.iter().map(|v| v as &dyn ccxt::value::ScalarArg).collect::<Vec<_>>()), ex.safe_string(&entry, Value::Str(k.into()), &d).as_str().map(str::to_owned));
                assert_eq!(ex.safe_string_n_opt(&entry, Value::Array(vec![Value::Str(k.into()), Value::Str("s".into())]), &d), ex.safe_string_n(&entry, Value::Array(vec![Value::Str(k.into()), Value::Str("s".into())]), &d).as_str().map(str::to_owned));
            }
        }
    }

    #[test]
    fn exchange_ops_extend_merges_maps_via_base_exchange() {
        use crate::test_helpers::ExchangeOps;
        use ccxt::Value;
        let ex = Value::Null;
        let mut m1 = indexmap::IndexMap::new();
        m1.insert("a".to_string(), Value::Int(1));
        m1.insert("b".to_string(), Value::Int(2));
        let mut m2 = indexmap::IndexMap::new();
        m2.insert("b".to_string(), Value::Int(20));
        m2.insert("c".to_string(), Value::Int(3));
        let merged = ex.extend(Value::Map(m1), &[Value::Map(m2)]);
        let map = merged.as_map().expect("extend returns map");
        assert_eq!(map.get("a"), Some(&Value::Int(1)));
        assert_eq!(map.get("b"), Some(&Value::Int(20)));
        assert_eq!(map.get("c"), Some(&Value::Int(3)));
        let from_null = ex.extend(Value::Null, &[Value::Map(indexmap::IndexMap::new())]);
        assert!(from_null.as_map().is_some_and(|m| m.is_empty()));
    }

    #[test]
    fn exchange_ops_deep_extend_merges_nested_maps_via_base_exchange() {
        use crate::test_helpers::ExchangeOps;
        use ccxt::Value;
        let ex = Value::Null;
        let mut a = indexmap::IndexMap::new();
        a.insert("x".to_string(), Value::Int(1));
        let mut a_sub = indexmap::IndexMap::new();
        a_sub.insert("keep".to_string(), Value::Int(10));
        a_sub.insert("over".to_string(), Value::Int(20));
        a.insert("sub".to_string(), Value::Map(a_sub));
        let mut b = indexmap::IndexMap::new();
        b.insert("x".to_string(), Value::Int(2));
        let mut b_sub = indexmap::IndexMap::new();
        b_sub.insert("over".to_string(), Value::Int(200));
        b_sub.insert("add".to_string(), Value::Int(30));
        b.insert("sub".to_string(), Value::Map(b_sub));
        let merged = ex.deep_extend(Value::Map(a), &[Value::Map(b)]);
        let map = merged.as_map().expect("deep_extend returns map");
        assert_eq!(map.get("x"), Some(&Value::Int(2)));
        let sub = map.get("sub").and_then(Value::as_map).expect("nested map");
        assert_eq!(sub.get("keep"), Some(&Value::Int(10)));
        assert_eq!(sub.get("over"), Some(&Value::Int(200)));
        assert_eq!(sub.get("add"), Some(&Value::Int(30)));
        let from_null = ex.deep_extend(Value::Null, &[Value::Int(7)]);
        assert_eq!(from_null, Value::Int(7));
    }
}
