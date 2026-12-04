use super::*;
use crate::{exchange::Exchange, Value};

#[test]
fn exchange_instances_do_not_share_client_handles_for_the_same_url() {
    let mut first = Exchange::new(None);
    let mut second = Exchange::new(None);
    let url = "ws://instance-isolation.invalid";
    let a = first.client(url);
    let b = second.client(url);
    assert_ne!(
        a, b,
        "connections belong to an exchange instance, not a process-wide URL"
    );
    assert_eq!(a, first.client(url));
    assert_eq!(
        crate::get_value(&a, &Value::from("url")).as_str(),
        Some(url)
    );
}

#[tokio::test]
async fn boxed_handles_retain_generations_and_old_settlement_cannot_touch_a_new_one() {
    let mut exchange = Exchange::new(None);
    let client = exchange.client("ws://generation.invalid");
    let first = client.future("auth");
    let boxed = Value::from(first.clone());
    let follower = Flight::from(&boxed);
    assert_eq!(first.future, follower.future);
    client.resolve(Value::Int(1), "auth");
    let second = client.future("auth");
    assert_ne!(first.future, second.future);
    // Direct Future.resolve is generation-local; it must not route through
    // the current hash entry and accidentally settle the replacement.
    boxed.resolve(Value::Int(9), None);
    assert!(!second.future.as_ref().unwrap().is_done());
    assert_eq!(ws_await_flight(first).await, Value::Int(1));
    assert_eq!(ws_await_flight(follower).await, Value::Int(1));
    client.resolve(Value::Int(2), "auth");
    assert_eq!(ws_await_flight(second).await, Value::Int(2));
}

#[tokio::test]
async fn one_client_result_reaches_every_registered_waiter() {
    let mut exchange = Exchange::new(None);
    let client = exchange.client("ws://fanout.invalid");
    let first = client.future("orders");
    let second = client.future("orders");
    assert_eq!(first.future, second.future);
    let mut a = Box::pin(ws_await_flight(first));
    let mut b = Box::pin(ws_await_flight(second));
    assert!(futures::poll!(&mut a).is_pending());
    assert!(futures::poll!(&mut b).is_pending());
    client.resolve(Value::from("order-1"), "orders");
    let (a, b) = tokio::join!(a, b);
    assert_eq!(a, Value::from("order-1"));
    assert_eq!(a, b);
    assert!(!client_state(&client).unwrap().has_pending_futures());
}

#[test]
fn typed_client_queries_observe_other_handles_changes() {
    let mut exchange = Exchange::new(None);
    let client = exchange.client("ws://live-handle.invalid");
    let a = ClientHandle::from_value(client.clone());
    let mut b = ClientHandle::from_value(client.clone());
    assert!(!a.has_subscription("ticker"));
    b.add_subscription("ticker", Value::Bool(true));
    assert!(a.has_subscription("ticker"));
    assert_eq!(a.subscription_keys(), vec![Value::from("ticker")]);
    b.remove_subscription("ticker");
    assert!(!a.has_subscription("ticker"));
    let future = b.future("orders");
    assert!(a.has_future("orders"));
    assert_eq!(a.get_future("orders").future, future.future);
    assert_eq!(a.future_keys(), vec![Value::from("orders")]);
    b.resolve(Value::Int(1), "orders");
    assert!(!a.has_future("orders"));
}

#[test]
fn reset_normalizes_wire_errors_and_rejects_all_waiters_without_losing_details() {
    let mut exchange = Exchange::new(None);
    let client = exchange.client("ws://reset-wire-payload.invalid");
    let a = client.future("balance").future.unwrap();
    let b = client.future("orders").future.unwrap();
    let payload = crate::runtime::json_parse(&Value::from(r#"{"code":500,"msg":"unavailable"}"#));
    value_reset(&client, payload);
    let expected = Value::from(r#"[NetworkError] {"code":500,"msg":"unavailable"}"#);
    assert_eq!(
        a.outcome().as_deref(),
        Some(&Outcome::Rejected(expected.clone()))
    );
    assert_eq!(b.outcome().as_deref(), Some(&Outcome::Rejected(expected)));
    assert!(!client_state(&client).unwrap().has_pending_futures());
    assert!(!client.future("balance").future.unwrap().is_done());
}

#[test]
fn unregistered_results_are_not_buffered_and_rejections_are_delivered_once() {
    let mut exchange = Exchange::new(None);
    let client = exchange.client("ws://backlog.invalid");
    client.resolve(Value::Int(1), "ticker");
    let future = client.future("ticker").future.unwrap();
    assert!(!future.is_done());
    client.reject(Value::from("[NetworkError] disconnected"), "ticker");
    assert!(matches!(
        future.outcome().as_deref(),
        Some(Outcome::Rejected(_))
    ));
    let next = client.future("ticker").future.unwrap();
    assert!(
        !next.is_done(),
        "a delivered rejection must not poison the next cycle"
    );

    client.reject(Value::from("deferred rejection"), "not-registered");
    let rejected = client.future("not-registered").future.unwrap();
    assert_eq!(
        rejected.outcome().as_deref(),
        Some(&Outcome::Rejected(Value::from("deferred rejection")))
    );
    client.resolve(Value::Null, "not-registered");
    assert!(!client.future("not-registered").future.unwrap().is_done());
}

#[tokio::test]
async fn cancelling_one_unshielded_waiter_cancels_its_peers_and_next_call_replaces_it() {
    let mut exchange = Exchange::new(None);
    let client = exchange.client("ws://cancellation.invalid");
    let old = client.future("balance");
    let peer = client.future("balance").future.unwrap();
    let mut wait = Box::pin(ws_await_flight(old));
    assert!(futures::poll!(&mut wait).is_pending());
    drop(wait);
    assert!(peer.is_cancelled());
    let next = client.future("balance").future.unwrap();
    assert!(!next.is_done());
    assert!(!next.same_generation(&peer));
}

#[tokio::test]
async fn explicit_close_cancels_only_its_own_waiters_and_clears_queued_jobs() {
    let mut a = Exchange::new(None);
    let mut b = Exchange::new(None);
    let ca = a.client("ws://same-endpoint.invalid");
    let cb = b.client("ws://same-endpoint.invalid");
    let fa = ca.future("balance").future.unwrap();
    let fb = cb.future("balance").future.unwrap();
    a.enqueue_spawn("later", vec![]);
    a.close().await;
    assert!(fa.is_cancelled());
    assert!(!fb.is_done());
    assert!(a.internals.ws_jobs.drain_due().is_empty());
    cb.resolve(Value::Int(7), "balance");
    assert_eq!(
        fb.outcome().as_deref(),
        Some(&Outcome::Resolved(Value::Int(7)))
    );
}

#[test]
fn completed_request_hashes_do_not_accumulate_in_the_client() {
    let mut exchange = Exchange::new(None);
    let client = exchange.client("ws://request-lifetimes.invalid");
    let state = client_state(&client).unwrap();
    for request in 0..1000 {
        let hash = format!("request:{request}");
        let future = client.future(Value::from(hash.clone())).future.unwrap();
        client.resolve(Value::Int(request), hash.as_str());
        assert!(future.is_done());
    }
    assert!(state.with(|core| core.futures.is_empty() && core.rejections.is_empty()));
}

struct RuntimeCore(Exchange);

impl std::ops::Deref for RuntimeCore {
    type Target = Exchange;
    fn deref(&self) -> &Exchange {
        &self.0
    }
}

impl std::ops::DerefMut for RuntimeCore {
    fn deref_mut(&mut self) -> &mut Exchange {
        &mut self.0
    }
}

impl crate::exchange::DerivedExchange for RuntimeCore {}
impl crate::exchange_generated::ExchangeBase for RuntimeCore {
    fn call_dynamic<'a>(
        &'a mut self,
        method: &'a str,
        args: Vec<Value>,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Value> + Send + 'a>> {
        Box::pin(async move { self.call_dynamic_base(method, args).await })
    }
}

#[tokio::test]
async fn single_watch_cancellation_propagates_but_one_input_watch_multiple_only_detaches() {
    use crate::exchange::ExchangeRuntime;
    let mut core = RuntimeCore(Exchange::new(None));
    let client = core.client("ws://runtime-cancel.invalid");
    mock_setup_handle(&client);
    let state = client_state(&client).unwrap();
    {
        let mut watch = Box::pin(ExchangeRuntime::watch(
            &mut core,
            "ws://runtime-cancel.invalid",
            "single",
            Value::Null,
            "single",
            Value::Null,
        ));
        assert!(futures::poll!(&mut watch).is_pending());
        let shared = state.open_future("single").0;
        drop(watch);
        assert!(shared.is_cancelled());
    }
    {
        let mut watch = Box::pin(ExchangeRuntime::watch_multiple(
            &mut core,
            "ws://runtime-cancel.invalid",
            Value::Array(vec![Value::from("race")]),
            Value::Null,
            Value::Array(vec![Value::from("race")]),
            Value::Null,
        ));
        assert!(futures::poll!(&mut watch).is_pending());
        let shared = state.open_future("race").0;
        drop(watch);
        assert!(
            !shared.is_done(),
            "a one-input race still has race cancellation semantics"
        );
        state.resolve("race", Value::Int(1));
        assert_eq!(
            shared.outcome().as_deref(),
            Some(&Outcome::Resolved(Value::Int(1)))
        );
    }
}

#[tokio::test]
async fn a_future_settled_without_an_inbound_frame_wakes_the_drive_loop() {
    use crate::exchange::ExchangeRuntime;
    let mut core = RuntimeCore(Exchange::new(None));
    let client = core.client("ws://runtime-wakeup.invalid");
    mock_setup_handle(&client);
    let state = client_state(&client).unwrap();
    let mut watch = Box::pin(ExchangeRuntime::watch(
        &mut core,
        "ws://runtime-wakeup.invalid",
        "orders",
        Value::Null,
        "orders",
        Value::Null,
    ));
    assert!(futures::poll!(&mut watch).is_pending());
    state.resolve("orders", Value::from("resolved outside message reader"));
    let value = tokio::time::timeout(std::time::Duration::from_secs(1), watch)
        .await
        .unwrap();
    assert_eq!(value, Value::from("resolved outside message reader"));
}
