// Included as a child module of ws_client so lifecycle assertions can inspect
// its owner-thread registry without adding production-only test APIs.
use super::*;
use std::future::Future;
use std::time::Duration;
use tokio::io::AsyncReadExt;
use tokio::net::TcpListener;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

const LIMIT: Duration = Duration::from_secs(5);

async fn socket_burst(messages: i64, binary: bool) {
    let scope = ClientScope::default();
    let (listener, url) = listener().await;
    let (sent, written) = oneshot::channel();
    let (finish, finished) = oneshot::channel();
    let mut server = AbortTask(tokio::spawn(async move {
        let (stream, _) = bounded(listener.accept()).await.unwrap();
        let mut socket = bounded(tokio_tungstenite::accept_async(stream)).await.unwrap();
        for id in 0..messages {
            let frame = if binary {
                use std::io::Write;
                let mut encoder = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
                encoder.write_all(id.to_string().as_bytes()).unwrap();
                Message::Binary(encoder.finish().unwrap())
            } else {
                Message::Text(id.to_string())
            };
            socket.feed(frame).await.unwrap();
        }
        socket.flush().await.unwrap();
        sent.send(()).unwrap();
        let _ = finished.await;
    }));
    let (_, client) = scoped_state(&scope, &url);
    bounded(ensure_client_with_key(&client.key, &url, &[], None, true, true)).await.unwrap();
    until(|| client.with(|core| core.incoming_space.receiver_count() != 0)).await;
    tokio::time::sleep(Duration::from_millis(150)).await;
    assert!(!client.is_closed(), "temporary consumer delay must not close the socket");
    assert_eq!(client.with(|core| core.incoming.len()), MAX_INCOMING_MESSAGES);
    assert!(client.with(|core| core.incoming_bytes) <= MAX_INCOMING_BYTES);
    // Drain before joining the writer: a large burst can fill the TCP window.
    for id in 0..messages {
        assert_eq!(bounded(client.next_message()).await, Some(Value::Int(id)));
    }
    bounded(written).await.unwrap();
    assert_eq!(client.with(|core| (core.incoming.len(), core.incoming_bytes)), (0, 0));
    assert!(!client.is_closed());
    drop_client(&client.key);
    bounded(client.wait_stopped()).await;
    let _ = finish.send(());
    server.join().await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn text_burst_waits_for_consumer_without_disconnect_or_loss() {
    socket_burst(4096, false).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn sustained_burst_stays_bounded_and_preserves_every_frame() {
    socket_burst(100_000, false).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn compressed_binary_burst_obeys_the_same_backpressure() {
    socket_burst(2048, true).await;
}

#[tokio::test]
async fn byte_budget_waits_for_capacity_and_close_wakes_blocked_reader() {
    let scope = ClientScope::default();
    let (_, client) = scoped_state(&scope, "ws://fixture-not-a-network-endpoint/byte-pressure");
    assert!(client.with_mut(|core| enqueue_incoming(core, Value::Int(1), MAX_INCOMING_BYTES)));
    let mut pending = Box::pin(client.push_incoming_frame(Value::Int(2), 1));
    assert!(futures::poll!(&mut pending).is_pending());
    until(|| client.with(|core| core.incoming_space.receiver_count() != 0)).await;
    assert!(!client.is_closed());
    assert_eq!(bounded(client.next_message()).await, Some(Value::Int(1)));
    assert!(bounded(pending).await);
    assert_eq!(bounded(client.next_message()).await, Some(Value::Int(2)));
    assert_eq!(client.with(|core| core.incoming_bytes), 0);
    assert!(client.with_mut(|core| enqueue_incoming(core, Value::Int(3), MAX_INCOMING_BYTES)));
    let mut pending = Box::pin(client.push_incoming_frame(Value::Int(4), 1));
    assert!(futures::poll!(&mut pending).is_pending());
    until(|| client.with(|core| core.incoming_space.receiver_count() != 0)).await;
    scope.close();
    assert!(!bounded(pending).await);
    assert_eq!(bounded(client.next_message()).await, Some(Value::Int(3)));
    assert!(bounded(client.next_message()).await.is_none());
    assert_eq!(client.with(|core| (core.incoming.len(), core.incoming_bytes)), (0, 0));
}

#[tokio::test]
async fn capacity_notification_cannot_be_lost_between_check_and_wait() {
    let scope = ClientScope::default();
    let (_, client) = scoped_state(&scope, "ws://fixture-not-a-network-endpoint/wakeup-pressure");
    for id in 0..128 {
        assert!(client.with_mut(move |core| enqueue_incoming(core, Value::Int(id), MAX_INCOMING_BYTES)));
        let mut pending = Box::pin(client.push_incoming_frame(Value::Int(id + 1), 1));
        assert!(futures::poll!(&mut pending).is_pending());
        until(|| client.with(|core| core.incoming_space.receiver_count() != 0)).await;
        assert_eq!(bounded(client.next_message()).await, Some(Value::Int(id)));
        assert!(bounded(pending).await);
        assert_eq!(bounded(client.next_message()).await, Some(Value::Int(id + 1)));
    }
    assert!(!client.is_closed());
}

#[tokio::test]
async fn cancelling_an_unreceived_read_preserves_its_frame() {
    let scope = ClientScope::default();
    let (_, client) = scoped_state(&scope, "ws://fixture-not-a-network-endpoint/cancel-read");
    let mut read = Box::pin(client.next_message());
    assert!(futures::poll!(&mut read).is_pending());
    assert!(client.push_incoming_frame(Value::from("L2-delta"), 8).await);
    drop(read);
    assert_eq!(bounded(client.next_message()).await, Some(Value::from("L2-delta")));
}

#[tokio::test]
async fn oversized_frame_fails_instead_of_waiting_forever() {
    let scope = ClientScope::default();
    let (_, client) = scoped_state(&scope, "ws://fixture-not-a-network-endpoint/oversized");
    let future = client.open_future("orders").0;
    assert!(!bounded(client.push_incoming_frame(Value::Int(1), MAX_INCOMING_BYTES + 1)).await);
    assert!(client.is_closed());
    match bounded(future.wait()).await.as_ref() {
        Outcome::Rejected(error) => assert!(error.as_str().unwrap().contains("exceeds buffer limit")),
        outcome => panic!("oversized frame failure was hidden: {outcome:?}"),
    }
}

#[tokio::test(flavor = "current_thread")]
async fn async_ingress_owner_wait_does_not_block_the_tokio_thread() {
    let (entered_tx, entered_rx) = oneshot::channel();
    let (release_tx, release_rx) = std::sync::mpsc::channel();
    WS_CLIENTS_TX.send(Box::new(move |_| {
        let _ = entered_tx.send(());
        release_rx.recv_timeout(Duration::from_secs(2)).expect("release owner barrier");
    })).unwrap();
    bounded(entered_rx).await.unwrap();
    let release = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(150));
        let _ = release_tx.send(());
    });
    let reply = client_op_async(|_| 42);
    tokio::pin!(reply);
    tokio::select! {
        biased;
        _ = &mut reply => panic!("owner wait blocked the Tokio thread"),
        _ = tokio::time::sleep(Duration::from_millis(10)) => {},
    }
    assert_eq!(bounded(reply).await, 42);
    release.join().unwrap();
}

#[test]
fn decoded_byte_budget_cannot_be_bypassed_by_invalid_or_truncated_compression() {
    use std::io::Write;
    let block = [0xff; 4096];
    let mut gzip = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
    let mut deflate = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::fast());
    for _ in 0..=(MAX_INCOMING_BYTES / block.len()) {
        gzip.write_all(&block).unwrap();
        deflate.write_all(&block).unwrap();
    }
    let gzip = gzip.finish().unwrap();
    let deflate = deflate.finish().unwrap();
    for data in [&gzip[..], &gzip[..gzip.len() - 8], &deflate[..]] {
        assert!(parse_binary(data).unwrap_err().contains("decompressed message exceeds"));
    }
}

#[test]
fn bounded_binary_decoding_preserves_gzip_deflate_and_raw_payloads() {
    use std::io::Write;
    let frame = br#"{"price":"0.000000001"}"#;
    let mut gzip = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
    gzip.write_all(frame).unwrap();
    let mut deflate = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::fast());
    deflate.write_all(frame).unwrap();
    for data in [gzip.finish().unwrap(), deflate.finish().unwrap(), frame.to_vec()] {
        assert_eq!(parse_binary(&data).unwrap(), (parse_text(std::str::from_utf8(frame).unwrap()), frame.len()));
    }
    assert_eq!(parse_binary(&[0xff, 0xfe]).unwrap(), (crate::exchange_stubs::bytes_to_value(&[0xff, 0xfe]), 2));
    assert!(parse_binary(&vec![0; MAX_INCOMING_BYTES + 1]).is_err());
}

async fn bounded<F: Future>(future: F) -> F::Output {
    tokio::time::timeout(LIMIT, future)
        .await
        .expect("websocket lifecycle operation exceeded its deadline")
}

async fn until(mut condition: impl FnMut() -> bool) {
    bounded(async {
        while !condition() {
            tokio::task::yield_now().await;
        }
    })
    .await;
}

struct AbortTask<T>(JoinHandle<T>);

impl<T> AbortTask<T> {
    async fn join(&mut self) -> T {
        bounded(&mut self.0).await.expect("loopback task failed")
    }
}

impl<T> Drop for AbortTask<T> {
    fn drop(&mut self) {
        self.0.abort();
    }
}

async fn listener() -> (Arc<TcpListener>, String) {
    let listener = bounded(TcpListener::bind("127.0.0.1:0"))
        .await
        .expect("bind loopback listener");
    let url = format!("ws://{}", listener.local_addr().unwrap());
    (Arc::new(listener), url)
}

async fn read_upgrade_request(stream: &mut tokio::net::TcpStream) {
    bounded(async {
        let mut request = Vec::new();
        while !request.ends_with(b"\r\n\r\n") {
            assert!(request.len() < 8192, "bounded HTTP upgrade request");
            request.push(stream.read_u8().await.expect("read upgrade request"));
        }
    })
    .await;
}

struct Peer {
    ready: oneshot::Receiver<()>,
    release: Option<oneshot::Sender<()>>,
    task: AbortTask<()>,
}

impl Peer {
    async fn ready(&mut self) {
        bounded(&mut self.ready).await.expect("peer upgraded");
    }

    async fn finish(mut self) {
        if let Some(release) = self.release.take() {
            let _ = release.send(());
        }
        self.task.join().await;
    }
}

fn peer(listener: Arc<TcpListener>, silent: bool) -> Peer {
    let (ready_tx, ready) = oneshot::channel();
    let (release_tx, release_rx) = oneshot::channel();
    let task = AbortTask(tokio::spawn(async move {
        let (stream, _) = bounded(listener.accept()).await.expect("accept loopback");
        let mut socket = bounded(tokio_tungstenite::accept_async(stream))
            .await
            .expect("upgrade loopback socket");
        ready_tx.send(()).expect("test awaits peer readiness");
        // A silent peer neither sends frames nor polls the socket until the
        // test has independently observed that every client task has stopped.
        if silent && release_rx.await.is_err() {
            return;
        }
        loop {
            match bounded(socket.next()).await {
                Some(Ok(Message::Text(text))) => {
                    bounded(socket.send(Message::Text(text)))
                        .await
                        .expect("echo loopback frame");
                }
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                Some(Ok(Message::Ping(_))) | Some(Ok(Message::Pong(_))) => {}
                other => panic!("unexpected loopback frame: {other:?}"),
            }
        }
    }));
    Peer {
        ready,
        release: if silent { Some(release_tx) } else { None },
        task,
    }
}

fn scoped_state(scope: &ClientScope, url: &str) -> (Value, Arc<ClientState>) {
    let handle = client_value_scoped(scope.id(), url);
    let key = key_of(&handle).expect("scoped routing key");
    let client = get_client(&key).expect("scoped slot");
    assert_eq!(client.with(|core| core.scope), scope.id());
    (handle, client)
}

async fn connect(scope: &ClientScope, url: &str) -> (Value, Arc<ClientState>) {
    let (handle, slot) = scoped_state(scope, url);
    let key = slot.key.clone();
    let connected = bounded(ensure_client_with_key(&key, url, &[], None, true, true))
        .await
        .expect("connect scoped loopback client");
    assert!(Arc::ptr_eq(&slot, &connected));
    assert!(connected.is_connected());
    (handle, connected)
}

fn scope_counts(scope: u64) -> (usize, usize, usize) {
    let prefix = format!("{scope}:");
    client_op(move |store| {
        let clients = store
            .clients
            .values()
            .filter(|core| core.scope == scope)
            .count();
        let aliases = store
            .aliases
            .iter()
            .filter(|(alias, _)| alias.starts_with(&prefix));
        let orphaned = aliases
            .clone()
            .filter(|(_, key)| !store.clients.contains_key(*key))
            .count();
        (clients, aliases.count(), orphaned)
    })
}

async fn reaped(scope: u64) {
    // Each inspection also crosses the owner queue, allowing its automatic
    // post-job reap to run. Never call reap_closed explicitly from a test.
    until(|| scope_counts(scope) == (0, 0, 0)).await;
}

async fn echo(client: &ClientState, text: &str) {
    assert!(client.send_text(text.to_owned()));
    assert_eq!(
        bounded(client.next_message()).await,
        Some(Value::from(text))
    );
}

#[tokio::test]
async fn cancelled_handshake_releases_connecting_claim_and_wakes_joiner() {
    let scope = ClientScope::default();
    let (listener, url) = listener().await;
    let (_, slot) = scoped_state(&scope, &url);
    let key = slot.key.clone();
    let (handshake_tx, handshake_rx) = oneshot::channel();
    let (release_tx, release_rx) = oneshot::channel();
    let first_listener = listener.clone();
    let mut stalled_peer = AbortTask(tokio::spawn(async move {
        let (mut stream, _) = bounded(first_listener.accept()).await.unwrap();
        read_upgrade_request(&mut stream).await;
        handshake_tx.send(()).expect("handshake barrier receiver");
        // Do not return the upgrade response or close the TCP connection.
        let _ = release_rx.await;
        drop(stream);
    }));
    let dial_key = key.clone();
    let dial_url = url.clone();
    let mut dial = AbortTask(tokio::spawn(async move {
        ensure_client_with_key(&dial_key, &dial_url, &[], None, true, true).await
    }));
    bounded(handshake_rx).await.expect("dial reached upgrade");
    assert!(slot.with(|core| core.connecting));
    assert!(!slot.is_connected());

    let retry = ensure_client_with_key(&key, &url, &[], None, true, true);
    tokio::pin!(retry);
    // Polling while the first handshake is held proves this caller entered
    // ConnectClaim::Wait, rather than arriving only after cancellation.
    assert!(futures::poll!(retry.as_mut()).is_pending());
    dial.0.abort();
    assert!(matches!(bounded(&mut dial.0).await, Err(error) if error.is_cancelled()));
    assert!(
        !slot.with(|core| core.connecting),
        "cancelled dial retained its claim"
    );

    release_tx.send(()).unwrap();
    stalled_peer.join().await;
    let mut retry_peer = peer(listener, true);
    let retried = bounded(retry)
        .await
        .expect("waiting caller retries successfully");
    retry_peer.ready().await;
    assert!(Arc::ptr_eq(&slot, &retried));
    assert!(retried.is_connected());
    assert!(!retried.with(|core| core.connecting));

    scope.close();
    drop(retried);
    drop(slot);
    reaped(scope.id()).await;
    retry_peer.finish().await;
}

#[tokio::test]
async fn exchange_close_cancels_an_active_handshake_and_waits_for_dial_cleanup() {
    let mut exchange = crate::exchange::Exchange::new(None);
    exchange.internals.http_client = Some(
        reqwest::Client::builder()
            .no_proxy()
            .build()
            .expect("build an idle HTTP client without sending requests"),
    );
    let scope = exchange.internals.ws_scope.id();
    let (listener, url) = listener().await;
    let handle = exchange.client(url.as_str());
    let slot = client_state(&handle).expect("exchange-owned slot");
    let key = slot.key.clone();
    let weak = Arc::downgrade(&slot);
    let (handshake_tx, handshake_rx) = oneshot::channel();
    let (release_tx, release_rx) = oneshot::channel();
    let mut stalled_peer = AbortTask(tokio::spawn(async move {
        let (mut stream, _) = bounded(listener.accept()).await.expect("accept held dial");
        read_upgrade_request(&mut stream).await;
        handshake_tx.send(()).expect("handshake barrier receiver");
        // Neither upgrade nor close the socket until Exchange.close and the
        // dial have finished independently of any response from the peer.
        if release_rx.await.is_ok() {
            let mut byte = [0];
            assert_eq!(
                bounded(stream.read(&mut byte))
                    .await
                    .expect("observe socket shutdown"),
                0,
                "closing the exchange must drop the pending handshake socket"
            );
        }
    }));
    let dial_key = key.clone();
    let dial_url = url.clone();
    let mut dial = AbortTask(tokio::spawn(async move {
        ensure_client_with_key(&dial_key, &dial_url, &[], None, true, true).await
    }));
    bounded(handshake_rx)
        .await
        .expect("dial reached held handshake");
    assert!(slot.with(|core| core.connecting));
    assert_eq!(slot.with(|core| core.tasks), 1, "one dial task is tracked");

    {
        let joiner = ensure_client_with_key(&key, &url, &[], None, true, true);
        tokio::pin!(joiner);
        assert!(futures::poll!(joiner.as_mut()).is_pending());
        let stopped = slot.wait_stopped();
        tokio::pin!(stopped);
        assert!(futures::poll!(stopped.as_mut()).is_pending());

        bounded(exchange.close()).await;
        assert!(slot.is_closed());
        assert!(!slot.is_connected());
        assert!(!slot.with(|core| core.connecting));
        assert_eq!(
            slot.with(|core| core.tasks),
            0,
            "close waited for dial RAII cleanup"
        );
        assert!(exchange.internals.http_client.is_none());
        assert!(exchange.clients.as_map().unwrap().is_empty());
        assert!(client_state(&handle).is_none());
        bounded(stopped).await;

        // Neither caller is manually aborted: shutdown must end the dial and
        // wake the caller already waiting for that connection claim.
        let dial_error = match dial.join().await {
            Err(error) => error,
            Ok(_) => panic!("a handshake without a response cannot connect"),
        };
        assert!(dial_error.starts_with("[NetworkError]"), "{dial_error}");
        assert!(
            dial_error.contains("closed while connecting"),
            "{dial_error}"
        );
        let joiner_error = match bounded(joiner).await {
            Err(error) => error,
            Ok(_) => panic!("a waiting caller cannot connect after scope close"),
        };
        assert!(joiner_error.starts_with("[NetworkError]"), "{joiner_error}");
        assert!(joiner_error.contains("closed"), "{joiner_error}");
    }

    drop(slot);
    reaped(scope).await;
    assert!(
        weak.upgrade().is_none(),
        "closed dial retained its client generation"
    );
    release_tx
        .send(())
        .expect("peer is still holding the socket");
    stalled_peer.join().await;
}

#[tokio::test]
async fn scope_close_stops_reader_writer_and_heartbeat_with_a_silent_peer() {
    let scope = ClientScope::default();
    let (listener, url) = listener().await;
    let mut peer = peer(listener, true);
    let (_, client) = connect(&scope, &url).await;
    peer.ready().await;
    let weak = Arc::downgrade(&client);
    {
        let incoming = client.next_message();
        tokio::pin!(incoming);
        assert!(futures::poll!(incoming.as_mut()).is_pending());

        scope.close();
        assert!(client.is_closed());
        assert!(!client.is_connected());
        assert!(
            bounded(incoming).await.is_none(),
            "close must wake a pending reader"
        );
    }
    until(|| Arc::strong_count(&client) == 2).await;
    assert_eq!(scope_counts(scope.id()), (1, 1, 0));
    drop(client);
    reaped(scope.id()).await;
    assert!(
        weak.upgrade().is_none(),
        "a socket task retained the closed generation"
    );
    // Only now may the peer read/respond to the close frame.
    peer.finish().await;
}

#[tokio::test]
async fn dropping_one_scope_preserves_another_connection_to_the_same_url() {
    let first_scope = ClientScope::default();
    let second_scope = ClientScope::default();
    let first_id = first_scope.id();
    let (listener, url) = listener().await;
    let mut first_peer = peer(listener.clone(), true);
    let (_, first) = connect(&first_scope, &url).await;
    first_peer.ready().await;
    let mut second_peer = peer(listener, false);
    let (_, second) = connect(&second_scope, &url).await;
    second_peer.ready().await;
    assert_ne!(first.key, second.key);
    assert_eq!(first.url, second.url);

    drop(first_scope);
    until(|| first.is_closed()).await;
    assert!(bounded(first.next_message()).await.is_none());
    drop(first);
    reaped(first_id).await;
    first_peer.finish().await;
    assert!(second.is_connected());
    assert!(!second.is_closed());
    assert_eq!(scope_counts(second_scope.id()), (1, 1, 0));
    echo(&second, "other-scope-still-alive").await;

    second_scope.close();
    drop(second);
    reaped(second_scope.id()).await;
    second_peer.finish().await;
}

#[tokio::test]
async fn reconnect_uses_a_new_generation_and_stale_handles_cannot_mutate_it() {
    let scope = ClientScope::default();
    let (listener, url) = listener().await;
    let mut old_peer = peer(listener.clone(), true);
    let (stale, old) = connect(&scope, &url).await;
    old_peer.ready().await;
    old.set_subscription("channel", Value::Map(Default::default()));
    let stale_subscription = crate::get_value(&old.subscriptions_value(), &Value::from("channel"));
    let stale_subref = crate::get_value(&stale_subscription, &Value::from("__ws_sub_ref"))
        .as_str()
        .expect("subscription snapshot carries its generation")
        .to_owned();
    let old_key = old.key.clone();
    drop_client(&old_key);
    until(|| Arc::strong_count(&old) == 2).await;
    old_peer.finish().await;

    let mut new_peer = peer(listener, false);
    let (fresh, new) = connect(&scope, &url).await;
    new_peer.ready().await;
    assert_ne!(key_of(&stale), key_of(&fresh));
    assert_eq!(old.url, new.url);
    new.set_subscription("channel", Value::Bool(true));
    let subscriptions = new.subscriptions_value();

    value_subs_insert(&old_key, "channel", Value::Bool(false));
    value_subs_remove(&old_key, "channel");
    value_sub_field_write(&stale_subref, "stale", Value::Bool(true));
    value_reset(&stale, Value::from("stale reset"));
    value_send(&stale, &[Value::from("stale outbound frame")]);
    old.set_subscription("channel", Value::from("late old callback"));
    assert!(!old.send_text("late old outbound frame".to_owned()));
    old.push_incoming(Value::from("late old inbound frame"));
    drop_client(&old_key);

    assert_eq!(new.subscriptions_value(), subscriptions);
    assert!(!new.has_queued_messages());
    assert!(!new.is_closed());
    echo(&new, "fresh-generation-frame").await;

    drop(old);
    let retired = old_key.clone();
    until(|| {
        let retired = retired.clone();
        client_op(move |store| {
            !store.clients.contains_key(&retired)
                && !store.aliases.values().any(|key| key == &retired)
        })
    })
    .await;
    // Boxed snapshots outlive the old core but must not recreate it or fall
    // back to the endpoint alias now owned by the new generation.
    value_sub_field_write(&stale_subref, "stale", Value::Bool(true));
    value_send(&stale, &[Value::from("reaped outbound frame")]);
    drop_client(&old_key);
    assert_eq!(scope_counts(scope.id()), (1, 1, 0));
    assert_eq!(new.subscriptions_value(), subscriptions);
    echo(&new, "still-fresh-after-reaping").await;

    scope.close();
    drop(new);
    reaped(scope.id()).await;
    new_peer.finish().await;
}

#[tokio::test]
async fn repeated_generation_and_scope_cleanup_does_not_grow_orphan_aliases() {
    let scope = ClientScope::default();
    for cycle in 0..32 {
        // Registry-only slots: these endpoints are never dialled.
        let url = format!("ws://127.0.0.1:1/not-dialled/{cycle}");
        let (stale, old) = scoped_state(&scope, &url);
        let old_key = old.key.clone();
        drop_client(&old_key);
        let (_, new) = scoped_state(&scope, &url);
        assert_ne!(old_key, new.key);
        assert_eq!(scope_counts(scope.id()), (2, 1, 0));
        drop(old);
        drop_client(&new.key);
        drop(new);
        reaped(scope.id()).await;
        assert!(client_state(&stale).is_none());

        let temporary_scope = ClientScope::default();
        let temporary_id = temporary_scope.id();
        let (_, temporary) = scoped_state(&temporary_scope, &url);
        drop(temporary);
        drop(temporary_scope);
        reaped(temporary_id).await;
        assert_eq!(scope_counts(scope.id()), (0, 0, 0));
    }
    scope.close();
    reaped(scope.id()).await;
}
