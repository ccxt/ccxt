// CCXT Rust test runner entry point (thin wrapper around transpiled TestMainClass).
use std::panic::AssertUnwindSafe;
use std::process::ExitCode;
use ccxt::Value;
use futures::FutureExt;

mod generated_cores;
mod assertions;
mod base_tests;
mod language_specific;
mod registry;
pub mod tests_support;
pub mod test_helpers;
pub mod live_dispatch;
pub mod pro_test_helpers;
#[cfg(feature = "transpiled-tests")] #[path = "../base/mod.rs"] mod base_transpiled;
#[cfg(feature = "transpiled-tests")] #[path = "../base_ws/mod.rs"] mod base_ws_transpiled;
#[cfg(feature = "exchange-tests")] #[path = "../exchange/mod.rs"] pub mod exchange_transpiled;
#[cfg(feature = "exchange-tests")] #[path = "../exchange_ws/mod.rs"] pub mod exchange_ws_transpiled;
mod tests;

use test_helpers::{getCliArgValue, getCliPositionalArg};
use tests::TestMainClass;

// Windows defaults to a 1 MiB main-thread stack, which static tests overflow; match Linux's 8 MiB.
const RUNNER_STACK_BYTES: usize = 8 * 1024 * 1024;

fn main() -> ExitCode {
    std::thread::Builder::new().name("main".into()).stack_size(RUNNER_STACK_BYTES)
        .spawn(|| tokio::runtime::Builder::new_multi_thread().enable_all().build().expect("tokio runtime").block_on(run()))
        .expect("spawn the test runner thread").join().unwrap_or(ExitCode::from(101))
}

fn has_flag(flag: &'static str) -> bool {
    getCliArgValue(Value::Str(flag.into())).as_bool() == Some(true)
}

#[cfg(feature = "transpiled-tests")]
fn panic_msg(e: Box<dyn std::any::Any + Send>) -> String {
    e.downcast_ref::<String>().map(String::as_str).or_else(|| e.downcast_ref::<&str>().copied()).unwrap_or("<panic>").to_string()
}

async fn run() -> ExitCode {
    live_dispatch::init_live_lookup();
    live_dispatch::set_prediction_mode(has_flag("--prediction"));
    if has_flag("--orderRouterTests") {
        return match ccxt::order_router_selftest::run() {
            Ok(passed) => { println!("[rust] OrderRouter: {passed} passed, 0 failed\nOrderRouter tests passed!"); ExitCode::SUCCESS }
            Err(message) => { eprintln!("[rust] OrderRouter FAILED — {message}"); ExitCode::FAILURE }
        };
    }
    let (ws_tests, verbose) = (has_flag("--ws"), has_flag("--verbose") || has_flag("-v"));
    if has_flag("--baseTests") {
        if let Err(e) = base_tests::run(ws_tests) {
            eprintln!("Hand-written base tests failed: {e}");
            return ExitCode::FAILURE;
        }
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
        {
            if !verbose { std::panic::set_hook(Box::new(|_| {})); }
            let outcome = if ws_tests {
                std::panic::catch_unwind(AssertUnwindSafe(base_ws_transpiled::run_all))
            } else {
                AssertUnwindSafe(base_transpiled::baseTestsInit()).catch_unwind().await
            };
            let _ = std::panic::take_hook();
            if let Err(e) = outcome {
                eprintln!("Base {}tests failed: {}", if ws_tests { "WS " } else { "" }, panic_msg(e));
                return ExitCode::FAILURE;
            }
        }
        println!("Base {} tests passed!", if ws_tests { "WS" } else { "REST" });
        return ExitCode::SUCCESS;
    }
    if !verbose { std::panic::set_hook(Box::new(|_| {})); }
    let mut tests = TestMainClass::new();
    let outcome = AssertUnwindSafe(tests.init(
        getCliPositionalArg(Value::Int(0)), getCliPositionalArg(Value::Int(1)), getCliPositionalArg(Value::Int(2)),
    )).catch_unwind().await;
    match outcome {
        Ok(_) => ExitCode::SUCCESS,
        Err(_) => { eprintln!("test run failed (re-run with --verbose for details)"); ExitCode::FAILURE }
    }
}

#[cfg(test)]
mod cargo_test_gate {
    use crate::test_helpers::ExchangeOps;
    use ccxt::Value;

    #[test] fn base_rest_suite() { crate::base_tests::run(false).expect("hand-written base REST tests failed"); }
    #[test] fn base_ws_suite() { crate::base_tests::run(true).expect("hand-written base WS tests failed"); }
    #[test] fn language_specific_suite() { crate::language_specific::run().expect("language-specific tests failed"); }

    #[test]
    fn exchange_ops_string_reader_twins_match_the_long_form() {
        let Value::Dict(entry) = Value::from(serde_json::json!({"s": "Ab", "n": 3, "b": false})) else { unreachable!() };
        let ex = &Value::Null;
        for k in ["s", "n", "b", "missing"] {
            for d in [vec![], vec![Value::Str("D".into())], vec![Value::Int(1)]] {
                let refs: Vec<&dyn ccxt::value::ScalarArg> = d.iter().map(|v| v as &dyn ccxt::value::ScalarArg).collect();
                assert_eq!(ex.safe_string_opt(&entry, Value::Str(k.into()), &refs), ex.safe_string(&entry, Value::Str(k.into()), &d).as_str().map(str::to_owned));
                let keys = Value::Array(vec![Value::Str(k.into()), Value::Str("s".into())]);
                assert_eq!(ex.safe_string_n_opt(&entry, keys.clone(), &d), ex.safe_string_n(&entry, keys, &d).as_str().map(str::to_owned));
            }
        }
    }

    #[test]
    fn exchange_ops_extend_merges_maps_via_base_exchange() {
        let ex = Value::Null;
        let merged = ex.extend(Value::from(serde_json::json!({"a": 1, "b": 2})), &[Value::from(serde_json::json!({"b": 20, "c": 3}))]);
        let map = merged.as_map().expect("extend returns map");
        assert_eq!((map.get("a"), map.get("b"), map.get("c")), (Some(&Value::Int(1)), Some(&Value::Int(20)), Some(&Value::Int(3))));
        let from_null = ex.extend(Value::Null, &[Value::Map(indexmap::IndexMap::new())]);
        assert!(from_null.as_map().is_some_and(|m| m.is_empty()));
    }

    #[test]
    fn exchange_ops_deep_extend_merges_nested_maps_via_base_exchange() {
        let ex = Value::Null;
        let merged = ex.deep_extend(
            Value::from(serde_json::json!({"x": 1, "sub": {"keep": 10, "over": 20}})),
            &[Value::from(serde_json::json!({"x": 2, "sub": {"over": 200, "add": 30}}))],
        );
        let map = merged.as_map().expect("deep_extend returns map");
        assert_eq!(map.get("x"), Some(&Value::Int(2)));
        let sub = map.get("sub").and_then(Value::as_map).expect("nested map");
        assert_eq!((sub.get("keep"), sub.get("over"), sub.get("add")), (Some(&Value::Int(10)), Some(&Value::Int(200)), Some(&Value::Int(30))));
        assert_eq!(ex.deep_extend(Value::Null, &[Value::Int(7)]), Value::Int(7));
    }
}
