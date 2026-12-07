//! Loopback-only regression tests for per-exchange WebSocket ownership.
//!
//! Run with `cargo test -p ccxt-pro --no-default-features --features binance
//! --test ws_instance_isolation -- --nocapture` from `rust/`.
//!
//! All traffic stays on loopback; credentials and balances are synthetic.

#![cfg(feature = "binance")]

mod local {
    use ccxt_pro::{get_value, runtime::json_parse, shared::Binance, Value};
    use futures::{SinkExt, StreamExt};
    use std::{collections::HashMap, future::Future, net::SocketAddr, time::Duration};
    use tokio::{
        io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
        net::TcpListener,
        sync::{mpsc, oneshot},
        task::{JoinHandle, JoinSet},
    };
    use tokio_tungstenite::{
        accept_hdr_async,
        tungstenite::{
            handshake::server::{Request, Response},
            Message,
        },
    };

    const BUDGET: Duration = Duration::from_secs(5);
    const SYMBOL: &str = "BTC/USDT";
    const TOKEN: &str = "fixture-shared-listen-key";

    // Generated Binance futures need more stack than libtest's default 2 MiB.
    macro_rules! local_test {
        ($name:ident, $body:block) => {
            #[test]
            fn $name() {
                std::thread::Builder::new()
                    .name(stringify!($name).into())
                    .stack_size(32 * 1024 * 1024)
                    .spawn(|| {
                        tokio::runtime::Builder::new_multi_thread()
                            .worker_threads(2)
                            .thread_stack_size(32 * 1024 * 1024)
                            .enable_all()
                            .build()
                            .unwrap()
                            .block_on(bounded(stringify!($name), async $body))
                    })
                    .unwrap()
                    .join()
                    .unwrap();
            }
        };
    }

    fn json(text: &str) -> Value {
        let parsed = json_parse(&Value::from(text));
        assert_ne!(parsed, Value::Null, "invalid fixture JSON: {text}");
        parsed
    }
    fn field(value: &Value, key: &str) -> Value {
        get_value(value, &Value::from(key))
    }

    async fn bounded<T>(label: &str, future: impl Future<Output = T>) -> T {
        tokio::time::timeout(BUDGET, future)
            .await
            .unwrap_or_else(|_| panic!("timed out waiting for {label}"))
    }

    #[derive(Clone)]
    struct Peer {
        id: usize,
        instance: String,
        path: String,
        tx: mpsc::UnboundedSender<(Value, oneshot::Sender<()>)>,
    }

    impl Peer {
        async fn send(&self, value: Value) {
            let (tx, rx) = oneshot::channel();
            self.tx.send((value, tx)).expect("live local WS writer");
            bounded("server frame write", rx).await.unwrap();
        }
    }

    enum Event {
        Connected(Peer),
        Request { peer: Peer, message: Value },
    }

    struct WsServer {
        addr: SocketAddr,
        events: mpsc::UnboundedReceiver<Event>,
        peers: HashMap<String, Peer>,
        task: JoinHandle<()>,
    }

    impl Drop for WsServer {
        fn drop(&mut self) {
            self.task.abort();
        }
    }

    impl WsServer {
        async fn start() -> Self {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let addr = listener.local_addr().unwrap();
            let (events_tx, events) = mpsc::unbounded_channel();
            let task = tokio::spawn(async move {
                let mut connections = JoinSet::new();
                let mut id = 0;
                loop {
                    tokio::select! {
                        accepted = listener.accept() => {
                            let (stream, _) = accepted.unwrap();
                            let events = events_tx.clone();
                            id += 1;
                            let connection_id = id;
                            connections.spawn(async move {
                                let mut identity = None;
                            // Tungstenite fixes the callback's HTTP error response type.
                            #[allow(clippy::result_large_err)]
                            let socket = accept_hdr_async(stream, |request: &Request, response: Response| {
                                    identity = Some((
                                        request.headers().get("x-fixture-instance").unwrap().to_str().unwrap().to_owned(),
                                        request.uri().to_string(),
                                    ));
                                    Ok(response)
                                }).await.unwrap();
                                let (instance, path) = identity.unwrap();
                                let (tx, mut outgoing) = mpsc::unbounded_channel();
                                let peer = Peer { id: connection_id, instance, path, tx };
                                events.send(Event::Connected(peer.clone())).unwrap();
                                let (mut writer, mut reader) = socket.split();
                                loop {
                                    tokio::select! {
                                        outgoing = outgoing.recv() => {
                                            let Some((value, done)): Option<(Value, oneshot::Sender<()>)> = outgoing else { break };
                                            writer.send(Message::Text(value.to_json().to_string())).await.unwrap();
                                            let _ = done.send(());
                                        }
                                        incoming = reader.next() => {
                                            match incoming {
                                                Some(Ok(Message::Text(text))) => {
                                                    let message = json(&text);
                                                    events.send(Event::Request { peer: peer.clone(), message: message.clone() }).unwrap();
                                                    if matches!(field(&message, "method").as_str(), Some("SUBSCRIBE" | "UNSUBSCRIBE")) {
                                                        let ack = json(&format!("{{\"id\":{},\"result\":null}}", field(&message, "id").to_json()));
                                                        writer.send(Message::Text(ack.to_json().to_string())).await.unwrap();
                                                    }
                                                }
                                                Some(Ok(Message::Ping(data))) => { writer.send(Message::Pong(data)).await.unwrap(); }
                                                Some(Ok(Message::Close(_))) | None => break,
                                                Some(Err(error)) => panic!("local WS read: {error}"),
                                                _ => {}
                                            }
                                        }
                                    }
                                }
                            });
                        }
                        result = connections.join_next(), if !connections.is_empty() => {
                            result.unwrap().expect("local WS connection task");
                        }
                    }
                }
            });
            Self {
                addr,
                events,
                peers: HashMap::new(),
                task,
            }
        }

        fn endpoint(&self, path: &str) -> String {
            format!("ws://{}{path}", self.addr)
        }

        async fn next_request(&mut self) -> (Peer, Value) {
            loop {
                match bounded(
                    "independent WS subscription/authentication",
                    self.events.recv(),
                )
                .await
                .unwrap()
                {
                    Event::Connected(peer) => {
                        if let Some(previous) = self.peers.get(&peer.instance) {
                            assert_ne!(previous.path, peer.path, "unexpected reconnect");
                        } else {
                            self.peers.insert(peer.instance.clone(), peer);
                        }
                    }
                    Event::Request { peer, message } => {
                        return (peer, message);
                    }
                }
            }
        }

        async fn connected_pair(&mut self) -> (Peer, Peer) {
            while self.peers.len() < 2 {
                match bounded("two independent WS connections", self.events.recv())
                    .await
                    .unwrap()
                {
                    Event::Connected(peer) => {
                        assert!(
                            self.peers.insert(peer.instance.clone(), peer).is_none(),
                            "unexpected reconnect"
                        );
                    }
                    Event::Request { .. } => panic!("unexpected WS request on listen-key stream"),
                }
            }
            (self.peers["A"].clone(), self.peers["B"].clone())
        }
    }

    fn exchange(server: &WsServer, instance: &str) -> Binance {
        let config = json(&format!(
            r#"{{
            "apiKey":"fixture-api-{instance}","secret":"fixture-secret-{instance}",
            "enableRateLimit":false,"timeout":5000,"newUpdates":true,
            "markets":{{"BTC/USDT":{{
                "id":"BTCUSDT","lowercaseId":"btcusdt","symbol":"BTC/USDT",
                "base":"BTC","quote":"USDT","baseId":"BTC","quoteId":"USDT",
                "type":"spot","spot":true,"contract":false,"active":true,
                "precision":{{"amount":0.000001,"price":0.01}},"limits":{{}},"info":{{}}
            }}}},
            "currencies":{{"USDT":{{"id":"USDT","code":"USDT"}}}},
            "urls":{{"api":{{"ws":{{
                "spot":"{}","linear":"{}","ws-api":{{"spot":"{}"}}
            }}}}}},
            "options":{{"defaultType":"spot","defaultSubType":null,
                "watchBalance":{{"fetchBalanceSnapshot":false}},
                "watchPositions":{{"fetchPositionsSnapshot":false}},
                "ws":{{"options":{{"headers":{{"x-fixture-instance":"{instance}"}}}}}}
            }}
        }}"#,
            server.endpoint("/stream"),
            server.endpoint("/private"),
            server.endpoint("/ws-api/v3")
        ));
        // Do not retain inherited real REST/WS URLs, even for unexpected calls.
        let urls = field(&config, "urls");
        let exchange = Binance::new(Some(config));
        exchange.with_core(|core| core.urls = urls);
        exchange
    }

    local_test!(bids_asks_burst_survives_temporary_core_contention, {
        const BURST: i64 = 4096;
        let mut server = WsServer::start().await;
        let exchange = exchange(&server, "pressure");
        let first = exchange.clone();
        let mut watch = tokio::spawn(async move {
            first.watch_bids_asks(Some(vec![SYMBOL.into()]), Value::Null).await
        });
        let (peer, _) = server.next_request().await;
        let ticker = |id| json(&format!(r#"{{"e":"bookTicker","s":"BTCUSDT","u":{id},"b":"123.45","B":"1","a":"123.46","A":"2"}}"#));
        peer.send(ticker(0)).await;
        bounded("first BBO", &mut watch).await.unwrap().unwrap();
        let state = exchange.with_core(|core| {
            core.clients.as_map().unwrap().values().find_map(ccxt_pro::pro::ws_client::client_state).unwrap()
        });
        let (locked, ready) = oneshot::channel();
        let (release, released) = std::sync::mpsc::channel();
        let held = exchange.clone();
        let blocker = std::thread::spawn(move || {
            held.with_core(|_| {
                let _ = locked.send(());
                released.recv_timeout(Duration::from_secs(2)).expect("release canonical core");
            });
        });
        bounded("held canonical core", ready).await.unwrap();
        for id in 1..=BURST {
            let (done, _) = oneshot::channel();
            peer.tx.send((ticker(id), done)).unwrap();
        }
        bounded("ingress while parser is paused", async {
            while !state.has_queued_messages() { tokio::task::yield_now().await; }
        }).await;
        tokio::time::sleep(Duration::from_millis(350)).await;
        assert!(!state.is_closed());
        release.send(()).unwrap();
        blocker.join().unwrap();
        bounded("all BBO frames parsed", async {
            loop {
                assert!(!state.is_closed(), "consumer contention closed the connection");
                let last = exchange.with_core(|core| field(&field(&field(&core.bidsasks, SYMBOL), "info"), "u"));
                if last.as_i64() == Some(BURST) { break; }
                tokio::task::yield_now().await;
            }
        }).await;
        assert!(!state.has_queued_messages());
        exchange.close().await;
    });

    fn trade(id: i64) -> Value {
        json(&format!(
            r#"{{"e":"trade","E":1700000000000,"T":1700000000000,
            "s":"BTCUSDT","t":{id},"p":"123.45","q":"0.25","m":false}}"#
        ))
    }

    fn spot_balance(free: i64) -> Value {
        json(&format!(
            r#"{{"subscriptionId":0,"event":{{"e":"outboundAccountPosition",
            "E":1700000000000,"u":1700000000000,"B":[{{"a":"USDT","f":"{free}","l":"2"}}]}}}}"#
        ))
    }

    fn linear_balance(free: i64) -> Value {
        json(&format!(
            r#"{{"e":"ACCOUNT_UPDATE","E":1700000000000,"T":1700000000000,
            "a":{{"m":"DEPOSIT","B":[{{"a":"USDT","wb":"{}","cw":"{free}"}}],"P":[]}}}}"#,
            free + 2
        ))
    }

    fn assert_trade(trades: &[ccxt_pro::types::Trade], id: i64) {
        let last = trades.last().expect("parsed public trade");
        assert_eq!(last.id.as_deref(), Some(id.to_string().as_str()));
        assert_eq!(last.symbol, SYMBOL);
        assert_eq!(last.price, Some(123.45));
        assert_eq!(last.amount, Some(0.25));
    }

    fn watch(exchange: Binance) -> JoinHandle<(Binance, Vec<ccxt_pro::types::Trade>)> {
        tokio::spawn(async move {
            let trades = exchange
                .watch_trades(SYMBOL, None, None, Value::Null)
                .await
                .unwrap();
            (exchange, trades)
        })
    }

    fn watch_balance(
        exchange: Binance,
        params: Value,
    ) -> JoinHandle<(Binance, ccxt_pro::types::Balances)> {
        tokio::spawn(async move {
            let balances = exchange.watch_balance(params).await.unwrap();
            (exchange, balances)
        })
    }

    async fn abandoned_handshake_does_not_queue_commands(cancel: bool) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("ws://{}/commands", listener.local_addr().unwrap());
        let (arrived, handshake) = oneshot::channel();
        let (release, released) = oneshot::channel();
        let (frames, mut received) = mpsc::unbounded_channel();
        let server = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut request = Vec::new();
            while !request.ends_with(b"\r\n\r\n") {
                assert!(request.len() < 8192);
                request.push(stream.read_u8().await.unwrap());
            }
            arrived.send(()).unwrap();
            released.await.unwrap();
            // A failed upgrade has not accepted any WebSocket command.
            let _ = stream
                .write_all(b"HTTP/1.1 503 Unavailable\r\nContent-Length: 0\r\n\r\n")
                .await;
            drop(stream);
            let (stream, _) = listener.accept().await.unwrap();
            let mut socket = tokio_tungstenite::accept_async(stream).await.unwrap();
            while let Some(message) = socket.next().await {
                match message.unwrap() {
                    Message::Text(text) => frames.send(json(&text)).unwrap(),
                    Message::Ping(data) => socket.send(Message::Pong(data)).await.unwrap(),
                    Message::Close(_) => break,
                    _ => {}
                }
            }
        });
        let exchange = Binance::new(Some(json(r#"{"enableRateLimit":false}"#)));
        exchange.with_core(|core| core.urls = json("{}"));
        let start = |id: &'static str| {
            let exchange = exchange.clone();
            let url = url.clone();
            let (ready, started) = oneshot::channel();
            let task = tokio::spawn(async move {
                let call = ccxt_pro::runtime::call_typed(exchange.watch(
                    url.as_str(),
                    id,
                    json(&format!(r#"{{"id":"{id}","method":"order.place"}}"#)),
                    id,
                    Value::Null,
                ));
                tokio::pin!(call);
                assert!(futures::poll!(call.as_mut()).is_pending());
                ready.send(()).unwrap();
                call.await
            });
            (task, started)
        };
        let (abandoned, started) = start("abandoned");
        started.await.unwrap();
        bounded("held first handshake", handshake).await.unwrap();
        let (survivor, started) = start("survivor");
        started.await.unwrap();
        if cancel {
            abandoned.abort();
            assert!(abandoned.await.unwrap_err().is_cancelled());
            release.send(()).unwrap();
        } else {
            release.send(()).unwrap();
            assert!(bounded("failed first dial", abandoned)
                .await
                .unwrap()
                .is_err());
        }
        let message = bounded("surviving caller's command", received.recv())
            .await
            .unwrap();
        assert_eq!(field(&message, "id"), Value::from("survivor"));
        let state = ccxt_pro::pro::ws_client::client_state(&exchange.client(url.as_str())).unwrap();
        state.resolve("survivor", Value::Bool(true));
        assert_eq!(
            bounded("surviving caller", survivor)
                .await
                .unwrap()
                .unwrap(),
            Value::Bool(true)
        );

        let (retry, started) = start("retry");
        started.await.unwrap();
        let message = bounded("retry command", received.recv()).await.unwrap();
        assert_eq!(field(&message, "id"), Value::from("retry"));
        state.resolve("retry", Value::Bool(true));
        assert_eq!(
            bounded("retry result", retry).await.unwrap().unwrap(),
            Value::Bool(true)
        );
        exchange.close().await;
        bounded("command server shutdown", server).await.unwrap();
        assert!(
            received.try_recv().is_err(),
            "abandoned commands must never be sent"
        );
    }

    local_test!(
        failed_handshake_preserves_concurrent_subscriptions_without_replaying_commands,
        {
            abandoned_handshake_does_not_queue_commands(false).await;
        }
    );

    local_test!(
        cancelled_handshake_preserves_concurrent_subscriptions_without_replaying_commands,
        {
            abandoned_handshake_does_not_queue_commands(true).await;
        }
    );

    local_test!(
        implicit_requests_account_for_no_symbol_and_by_limit_costs,
        {
            for (endpoint, params, expected_cost) in [
                ("dapi_public_get_ticker24hr", json("{}"), 40),
                (
                    "dapi_public_get_depth",
                    json(r#"{"symbol":"BTCUSD_PERP","limit":1000}"#),
                    20,
                ),
            ] {
                let exchange = Binance::new(Some(json(r#"{"enableRateLimit":true}"#)));
                exchange.with_core(|core| {
                    // This URL is never dialled: only the mock transport is used.
                    core.urls = json(r#"{"api":{"dapiPublic":"http://127.0.0.1:1/not-dialled"}}"#);
                    core.mock_response = json("{}");
                    core.tokenBucket = json(r#"{"refillRate":0.1,"capacity":1,"delay":0.001}"#);
                });
                let started = std::time::Instant::now();
                exchange
                    .implicit_api_call(endpoint, params.clone())
                    .await
                    .unwrap();
                // The first request spends its cost immediately; this zero-cost
                // probe must wait for the debt charged to the enabled limiter.
                exchange.throttle(&[Value::Int(0)]).await;
                assert!(
                    started.elapsed() >= Duration::from_millis(expected_cost * 8),
                    "{endpoint} did not account for its venue cost {expected_cost}"
                );
                let selected_cost = exchange.with_core(|core| {
                    let (path, scope, verb, config) =
                        core.internals.implicit_api.get(endpoint).unwrap();
                    ccxt_pro::shared::ConcurrentCore::request_cost(
                        core,
                        Value::Array(
                            scope
                                .iter()
                                .map(|scope| Value::from(scope.as_str()))
                                .collect(),
                        ),
                        Value::from(verb.as_str()),
                        Value::from(path.as_str()),
                        params,
                        config.clone(),
                    )
                });
                assert_eq!(selected_cost, Value::Int(expected_cost as i64));
                exchange.close().await;
            }
        }
    );

    local_test!(
        same_endpoint_public_updates_cancel_and_unsubscribe_are_instance_local,
        {
            let mut server = WsServer::start().await;
            let first_a = watch(exchange(&server, "A"));
            let first_b = watch(exchange(&server, "B"));
            let (peer_one, request_one) = server.next_request().await;
            let (peer_two, request_two) = server.next_request().await;
            assert_ne!(
                peer_one.id, peer_two.id,
                "same endpoint must not share a physical socket"
            );
            assert_ne!(peer_one.instance, peer_two.instance);
            assert_eq!(peer_one.path, peer_two.path);
            assert_eq!(peer_one.path, "/stream/0");
            for request in [&request_one, &request_two] {
                assert_eq!(field(request, "method").as_str(), Some("SUBSCRIBE"));
                assert_eq!(field(request, "params"), json(r#"["btcusdt@trade"]"#));
            }
            let a = server.peers["A"].clone();
            let b = server.peers["B"].clone();
            a.send(trade(1)).await;
            b.send(trade(1)).await;
            let (exchange_a, trades_a) = bounded("A initial public update", first_a).await.unwrap();
            let (exchange_b, trades_b) = bounded("B initial public update", first_b).await.unwrap();
            assert_trade(&trades_a, 1);
            assert_trade(&trades_b, 1);

            let next_b = watch(exchange_b);
            // Cancel the future, retaining the exchange. Cancellation is not close().
            {
                let pending = exchange_a.watch_trades(SYMBOL, None, None, Value::Null);
                futures::pin_mut!(pending);
                assert!(futures::poll!(pending.as_mut()).is_pending());
            }
            let next_a = watch(exchange_a);
            a.send(trade(2)).await;
            b.send(trade(2)).await;
            let (exchange_a, trades_a) = bounded("A reuse after cancelling its watch", next_a)
                .await
                .unwrap();
            assert_trade(&trades_a, 2);
            let (exchange_b, trades_b) = bounded("B update after cancelling A watch", next_b)
                .await
                .unwrap();
            assert_trade(&trades_b, 2);

            let next_b = watch(exchange_b);
            let unsubscribe_a = tokio::spawn(async move {
                exchange_a
                    .un_watch_trades(SYMBOL, Value::Null)
                    .await
                    .unwrap();
                exchange_a
            });
            let (unsub_peer, request) = server.next_request().await;
            assert_eq!(unsub_peer.id, a.id, "A's unsubscribe must use A's socket");
            assert_eq!(field(&request, "method").as_str(), Some("UNSUBSCRIBE"));
            assert_eq!(field(&request, "params"), json(r#"["btcusdt@trade"]"#));
            let _exchange_a = bounded("A unsubscribe acknowledgement", unsubscribe_a)
                .await
                .unwrap();
            b.send(trade(3)).await;
            let (_, trades_b) = bounded("B update after unsubscribing A", next_b)
                .await
                .unwrap();
            assert_trade(&trades_b, 3);
        }
    );

    local_test!(
        same_endpoint_spot_authentication_and_private_balances_are_instance_local,
        {
            let mut server = WsServer::start().await;
            let first_a = watch_balance(exchange(&server, "A"), Value::Null);
            let first_b = watch_balance(exchange(&server, "B"), Value::Null);
            let (one, request_one) = server.next_request().await;
            let (two, request_two) = server.next_request().await;
            assert_ne!(one.id, two.id);
            assert_ne!(one.instance, two.instance);
            assert_eq!(one.path, "/ws-api/v3");
            assert_eq!(one.path, two.path);
            for (peer, request) in [(&one, &request_one), (&two, &request_two)] {
                assert_eq!(
                    field(request, "method").as_str(),
                    Some("userDataStream.subscribe.signature")
                );
                let params = field(request, "params");
                assert_eq!(
                    field(&params, "apiKey").as_str(),
                    Some(format!("fixture-api-{}", peer.instance).as_str())
                );
                assert!(!field(&params, "signature")
                    .as_str()
                    .unwrap_or_default()
                    .is_empty());
                peer.send(json(&format!(
                    r#"{{"id":{},"status":200,"result":{{"subscriptionId":0}}}}"#,
                    field(request, "id").to_json()
                )))
                .await;
            }
            assert_ne!(
                field(&field(&request_one, "params"), "signature"),
                field(&field(&request_two, "params"), "signature")
            );
            let a = server.peers["A"].clone();
            let b = server.peers["B"].clone();
            a.send(spot_balance(11)).await;
            b.send(spot_balance(22)).await;
            let (_, balances_a) = bounded("A authenticated balance", first_a).await.unwrap();
            let (exchange_b, balances_b) =
                bounded("B authenticated balance", first_b).await.unwrap();
            assert_eq!(balances_a.free.get("USDT"), Some(&11.0));
            assert_eq!(balances_b.free.get("USDT"), Some(&22.0));
            let next_b = watch_balance(exchange_b, Value::Null);
            b.send(spot_balance(33)).await;
            assert_eq!(
                bounded("B cached-auth balance", next_b)
                    .await
                    .unwrap()
                    .1
                    .free
                    .get("USDT"),
                Some(&33.0)
            );
        }
    );

    struct HttpRequest {
        key: String,
        line: String,
        release: oneshot::Sender<()>,
    }

    struct HttpServer {
        addr: SocketAddr,
        requests: mpsc::UnboundedReceiver<HttpRequest>,
        task: JoinHandle<()>,
    }

    impl Drop for HttpServer {
        fn drop(&mut self) {
            self.task.abort();
        }
    }

    impl HttpServer {
        async fn start() -> Self {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let addr = listener.local_addr().unwrap();
            let (tx, requests) = mpsc::unbounded_channel();
            let task = tokio::spawn(async move {
                let mut connections = JoinSet::new();
                loop {
                    tokio::select! {
                        accepted = listener.accept() => {
                            let (stream, _) = accepted.unwrap();
                            let requests = tx.clone();
                            connections.spawn(async move {
                                let mut stream = BufReader::new(stream);
                                let mut line = String::new();
                                stream.read_line(&mut line).await.unwrap();
                                let request_line = line.trim_end().to_owned();
                                let mut key = String::new();
                                let mut length = 0;
                                loop {
                                    line.clear();
                                    assert!(stream.read_line(&mut line).await.unwrap() > 0);
                                    if line == "\r\n" { break; }
                                    let (name, value) = line.split_once(':').expect("HTTP fixture header");
                                    if name.eq_ignore_ascii_case("x-mbx-apikey") { key = value.trim().to_owned(); }
                                    if name.eq_ignore_ascii_case("content-length") { length = value.trim().parse::<usize>().unwrap(); }
                                }
                                assert!(length < 8192);
                                stream.read_exact(&mut vec![0; length]).await.unwrap();
                                let (release, wait) = oneshot::channel();
                                let account=request_line.starts_with("GET /api/v3/account?");
                                requests.send(HttpRequest { key, line: request_line, release }).unwrap();
                                wait.await.unwrap();
                                let body = if account {
                                    r#"{"updateTime":1700000000000,"balances":[{"asset":"USDT","free":"73","locked":"2"}],"permissions":["SPOT"]}"#.to_owned()
                                } else {format!(r#"{{"listenKey":"{TOKEN}","serverTime":1800000000000}}"#)};
                                let response = format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                                stream.get_mut().write_all(response.as_bytes()).await.unwrap();
                                stream.get_mut().shutdown().await.unwrap();
                            });
                        }
                        result = connections.join_next(), if !connections.is_empty() => {
                            result.unwrap().expect("local HTTP connection task");
                        }
                    }
                }
            });
            Self {
                addr,
                requests,
                task,
            }
        }
    }

    local_test!(
        same_endpoint_http_listen_key_authentication_is_instance_local,
        {
            let mut server = WsServer::start().await;
            let mut http = HttpServer::start().await;
            let mut a = exchange(&server, "A");
            let mut b = exchange(&server, "B");
            for exchange in [&mut a, &mut b] {
                exchange.with_core(|exchange| {
                    let mut api = field(&exchange.urls, "api");
                    ccxt_pro::runtime::add_element_to_object(
                        &mut api,
                        &Value::from("fapiPrivate"),
                        Value::from(format!("http://{}/fapi/v1", http.addr)),
                    );
                    ccxt_pro::runtime::add_element_to_object(
                        &mut exchange.urls,
                        &Value::from("api"),
                        api,
                    );
                });
            }
            let params = json(r#"{"type":"future","subType":"linear"}"#);
            let first_a = watch_balance(a, params.clone());
            let first_b = watch_balance(b, params);
            // Hold both REST replies until both instances have independently fetched.
            let one = bounded("A/B first listen-key request", http.requests.recv())
                .await
                .unwrap();
            let two = bounded("A/B second listen-key request", http.requests.recv())
                .await
                .unwrap();
            let mut keys = vec![one.key.as_str(), two.key.as_str()];
            keys.sort_unstable();
            assert_eq!(keys, ["fixture-api-A", "fixture-api-B"]);
            for request in [one, two] {
                assert_eq!(request.line, "POST /fapi/v1/listenKey HTTP/1.1");
                request.release.send(()).unwrap();
            }
            let (a, b) = server.connected_pair().await;
            assert_ne!(a.id, b.id);
            assert_eq!(a.path, b.path);
            assert_eq!(a.path, format!("/private?listenKey={TOKEN}"));
            a.send(linear_balance(101)).await;
            b.send(linear_balance(202)).await;
            let (a, balance_a) = bounded("A HTTP-authenticated balance", first_a)
                .await
                .unwrap();
            let (b, balance_b) = bounded("B HTTP-authenticated balance", first_b)
                .await
                .unwrap();
            assert_eq!(balance_a.total.get("USDT"), Some(&103.0));
            assert_eq!(balance_b.total.get("USDT"), Some(&204.0));
            assert_eq!(
                a.with_core(|core| field(&field(&core.options, "linear"), "listenKey"))
                    .as_str(),
                Some(TOKEN)
            );
            assert_eq!(
                b.with_core(|core| field(&field(&core.options, "linear"), "listenKey"))
                    .as_str(),
                Some(TOKEN)
            );
        }
    );

    local_test!(same_object_watches_and_rest_progress_independently, {
        let mut server = WsServer::start().await;
        let mut http = HttpServer::start().await;
        let exchange = exchange(&server, "shared");
        exchange.with_core(|core| {
            let mut api = field(&core.urls, "api");
            ccxt_pro::set_value(
                &mut api,
                &Value::from("public"),
                Value::from(format!("http://{}/api/v3", http.addr)),
            );
            ccxt_pro::set_value(
                &mut api,
                &Value::from("private"),
                Value::from(format!("http://{}/api/v3", http.addr)),
            );
            ccxt_pro::set_value(&mut core.urls, &Value::from("api"), api);
        });
        let scenario = async {
            let pairs = vec![vec!["BTC/USDT".to_owned(), "1m".to_owned()]];
            // These futures borrow one immutable object, with no caller mutex.
            let bars = exchange.watch_ohlcv_for_symbols(pairs.clone(), None, None, Value::Null);
            let balance = exchange.watch_balance(Value::Null);
            let orders = exchange.watch_orders(None, None, None, Value::Null);
            let rest = exchange.fetch_time(Value::Null);
            let (rest_done, rest_ready) = oneshot::channel();
            let (watches_done, watches_ready) = oneshot::channel();
            let consumers = async {
                let rest = async {
                    let result = rest.await;
                    rest_done.send(result).unwrap();
                };
                let watches = async {
                    let (bars, balance, orders) = tokio::join!(bars, balance, orders);
                    assert!(!bars.unwrap().is_empty());
                    assert_eq!(balance.unwrap().free.get("USDT"), Some(&11.0));
                    assert_eq!(orders.unwrap().last().unwrap().id.as_deref(), Some("1"));
                    watches_done.send(()).unwrap();
                };
                tokio::join!(rest, watches);
            };
            let publisher = async {
                let request = bounded("parallel REST request", http.requests.recv())
                    .await
                    .unwrap();
                assert_eq!(request.line, "GET /api/v3/time HTTP/1.1");
                request.release.send(()).unwrap();
                assert_eq!(
                    bounded("REST while all watches wait", rest_ready)
                        .await
                        .unwrap()
                        .unwrap(),
                    Some(1800000000000)
                );

                let mut public = None;
                let mut private = None;
                for _ in 0..2 {
                    let (peer, request) = server.next_request().await;
                    match field(&request, "method").as_str().unwrap() {
                        "SUBSCRIBE" => {
                            assert_eq!(field(&request, "params"), json(r#"["btcusdt@kline_1m"]"#));
                            public = Some(peer);
                        }
                        "userDataStream.subscribe.signature" => {
                            peer.send(json(&format!(
                                r#"{{"id":{},"status":200,"result":{{"subscriptionId":0}}}}"#,
                                field(&request, "id").to_json()
                            )))
                            .await;
                            private = Some(peer);
                        }
                        other => panic!("unexpected WS command {other}"),
                    }
                }
                // Re-poll auth waiters before dispatching private data.
                bounded("private waiters registered", async {
                    loop {
                        let client = exchange.client(server.endpoint("/ws-api/v3").as_str());
                        let state = ccxt_pro::pro::ws_client::ClientHandle::from_value(client);
                        if state.has_future("spot:balance") && state.has_future("orders") {
                            break;
                        }
                        tokio::task::yield_now().await;
                    }
                })
                .await;
                let blocked = exchange.fetch_balance(Value::Null);
                let (blocked_done, mut blocked_ready) = oneshot::channel();
                let blocked = async {
                    blocked_done.send(blocked.await).unwrap();
                };
                let publish = async {
                    let held = bounded("second REST request", http.requests.recv())
                        .await
                        .unwrap();
                    assert!(held.line.starts_with("GET /api/v3/account?"));
                    assert_eq!(held.key, "fixture-api-shared");
                    public.as_ref().unwrap().send(json(r#"{"e":"kline","E":60001,"s":"BTCUSDT","k":{"t":60000,"T":119999,"s":"BTCUSDT","i":"1m","o":"1","h":"3","l":"0.1","c":"2","v":"1","x":false}}"#)).await;
                    private.as_ref().unwrap().send(spot_balance(11)).await;
                    private.as_ref().unwrap().send(json(r#"{"subscriptionId":0,"event":{"e":"executionReport","E":1700000000001,"s":"BTCUSDT","c":"fixture","S":"BUY","o":"LIMIT","f":"GTC","q":"0.001","p":"100","P":"0","F":"0","g":-1,"C":"","x":"NEW","X":"NEW","r":"NONE","i":1,"l":"0","z":"0","L":"0","n":"0","N":null,"T":1700000000001,"t":-1,"I":1,"w":true,"m":false,"M":false,"O":1700000000001,"Z":"0","Y":"0","Q":"0"}}"#)).await;
                    bounded("all WS data while REST waits", watches_ready)
                        .await
                        .unwrap();
                    assert!(blocked_ready.try_recv().is_err());
                    held.release.send(()).unwrap();
                    assert_eq!(
                        blocked_ready.await.unwrap().unwrap().free.get("USDT"),
                        Some(&73.0)
                    );
                    assert!(
                        server.events.try_recv().is_err(),
                        "shared auth and subscriptions must not duplicate"
                    );
                };
                tokio::join!(blocked, publish);
            };
            tokio::join!(consumers, publisher);
        };
        scenario.await;
        bounded("close shared session", exchange.close()).await;
        assert!(exchange.is_closed());
    });

    local_test!(cancel_one_consumer_does_not_cancel_its_peer_or_driver, {
        let mut server = WsServer::start().await;
        let exchange = exchange(&server, "cancel");
        let start = |exchange: Binance| {
            let (ready, started) = oneshot::channel();
            let task = tokio::spawn(async move {
                let future = exchange.watch_trades(SYMBOL, None, None, Value::Null);
                tokio::pin!(future);
                assert!(futures::poll!(future.as_mut()).is_pending());
                ready.send(()).unwrap();
                future.await
            });
            (task, started)
        };
        let (one, one_started) = start(exchange.clone());
        let (two, two_started) = start(exchange.clone());
        one_started.await.unwrap();
        two_started.await.unwrap();
        let (peer, request) = server.next_request().await;
        assert_eq!(field(&request, "method").as_str(), Some("SUBSCRIBE"));
        one.abort();
        assert!(one.await.unwrap_err().is_cancelled());
        peer.send(trade(19)).await;
        assert_trade(
            &bounded("surviving shared consumer", two)
                .await
                .unwrap()
                .unwrap(),
            19,
        );
        let state = ccxt_pro::pro::ws_client::client_state(
            &exchange.client(server.endpoint("/stream/0").as_str()),
        )
        .unwrap();
        exchange.close().await;
        assert!(state.is_closed());
        assert!(exchange.fetch_time(Value::Null).await.is_err());
        assert!(exchange
            .watch_trades(SYMBOL, None, None, Value::Null)
            .await
            .is_err());
    });

    local_test!(last_owner_drop_closes_transport_but_clone_drop_does_not, {
        let mut server = WsServer::start().await;
        let exchange = exchange(&server, "drop");
        let first = watch(exchange.clone());
        let (peer, _) = server.next_request().await;
        peer.send(trade(27)).await;
        let (cloned, values) = first.await.unwrap();
        assert_trade(&values, 27);
        let state = ccxt_pro::pro::ws_client::client_state(
            &exchange.client(server.endpoint("/stream/0").as_str()),
        )
        .unwrap();
        drop(cloned);
        assert!(!state.is_closed());
        drop(exchange);
        bounded("last-owner transport shutdown", state.wait_stopped()).await;
        assert!(state.is_closed());
    });

    local_test!(generated_error_does_not_poison_shared_state, {
        let mut server = WsServer::start().await;
        let exchange = exchange(&server, "errors");
        assert!(exchange
            .watch_trades("NOT-A-MARKET", None, None, Value::Null)
            .await
            .is_err());
        let watcher = watch(exchange.clone());
        let (peer, _) = server.next_request().await;
        peer.send(trade(31)).await;
        assert_trade(&watcher.await.unwrap().1, 31);
        exchange.close().await;
    });

    local_test!(
        direct_watch_cancellation_matches_python_and_next_generation_recovers,
        {
            let server = WsServer::start().await;
            let exchange = exchange(&server, "direct");
            let url = server.endpoint("/direct-mock");
            let client = exchange.client(url.as_str());
            ccxt_pro::pro::ws_client::mock_setup_handle(&client);
            let state = ccxt_pro::pro::ws_client::client_state(&client).unwrap();
            let wait = || exchange.watch(url.as_str(), "same", Value::Null, "same", Value::Null);
            let mut first = Box::pin(wait());
            let mut second = Box::pin(wait());
            assert!(futures::poll!(&mut first).is_pending());
            assert!(futures::poll!(&mut second).is_pending());
            drop(first);
            let error = ccxt_pro::runtime::call_typed(second).await.unwrap_err();
            assert!(error.to_string().contains("CancelledError"));
            let mut next = Box::pin(wait());
            assert!(futures::poll!(&mut next).is_pending());
            state.resolve("same", Value::Int(7));
            assert_eq!(next.await, Value::Int(7));
            tokio::join!(exchange.close(), exchange.close());
            assert!(state.is_closed());
        }
    );

    #[cfg(feature = "binanceusdm")]
    local_test!(
        usdm_ohlcv_private_orders_balance_and_rest_share_one_session,
        {
            let mut server = WsServer::start().await;
            let mut http = HttpServer::start().await;
            let config = json(&format!(
                r#"{{
            "apiKey":"fixture-usdm","secret":"fixture-usdm","enableRateLimit":false,"newUpdates":true,"timeout":3000,
            "markets":{{"BTC/USDT:USDT":{{"id":"BTCUSDT","lowercaseId":"btcusdt","symbol":"BTC/USDT:USDT","base":"BTC","quote":"USDT","settle":"USDT","baseId":"BTC","quoteId":"USDT","settleId":"USDT","type":"swap","spot":false,"swap":true,"future":false,"contract":true,"linear":true,"inverse":false,"contractSize":1,"active":true,"precision":{{"amount":0.001,"price":0.1}},"limits":{{}},"info":{{}}}}}},
            "currencies":{{"USDT":{{"id":"USDT","code":"USDT"}}}},
            "urls":{{"api":{{"fapiPublic":"http://{}/fapi/v1","fapiPrivate":"http://{}/fapi/v1","ws":{{"linear":"{}"}}}}}},
            "options":{{"defaultType":"future","defaultSubType":"linear","watchBalance":{{"fetchBalanceSnapshot":false}},"ws":{{"options":{{"headers":{{"x-fixture-instance":"usdm"}}}}}}}}
        }}"#,
                http.addr,
                http.addr,
                server.endpoint("/private")
            ));
            let urls = field(&config, "urls");
            let exchange = ccxt_pro::shared::Binanceusdm::new(Some(config));
            exchange.with_core(|core| core.urls = urls);
            let consumers = async {
                let (bars, balance, orders, time) = tokio::join!(
                    exchange.watch_ohlcv_for_symbols(
                        vec![vec!["BTC/USDT:USDT".into(), "1m".into()]],
                        None,
                        None,
                        Value::Null
                    ),
                    exchange.watch_balance(Value::Null),
                    exchange.watch_orders(None, None, None, Value::Null),
                    exchange.fetch_time(Value::Null),
                );
                assert_eq!(time.unwrap(), Some(1800000000000));
                assert_eq!(balance.unwrap().total.get("USDT"), Some(&103.0));
                assert_eq!(orders.unwrap().last().unwrap().id.as_deref(), Some("41"));
                assert!(!bars.unwrap()["BTC/USDT:USDT"]["1m"].is_empty());
            };
            let publisher = async {
                let one = http.requests.recv().await.unwrap();
                let two = http.requests.recv().await.unwrap();
                let mut paths = vec![one.line.clone(), two.line.clone()];
                paths.sort();
                assert_eq!(
                    paths,
                    [
                        "GET /fapi/v1/time HTTP/1.1",
                        "POST /fapi/v1/listenKey HTTP/1.1"
                    ]
                );
                one.release.send(()).unwrap();
                two.release.send(()).unwrap();
                let (public, request) = server.next_request().await;
                assert_eq!(field(&request, "method").as_str(), Some("SUBSCRIBE"));
                let private = bounded("usdm private connection", async {
                    loop {
                        match server.events.recv().await.unwrap() {
                            Event::Connected(peer) if peer.path.contains("listenKey=") => {
                                break peer
                            }
                            Event::Connected(_) => {}
                            Event::Request { .. } => panic!("unexpected duplicate subscription"),
                        }
                    }
                })
                .await;
                bounded("usdm private consumer registration", async {
                    loop {
                        let client = exchange.client(
                            server
                                .endpoint(&format!("/private?listenKey={TOKEN}"))
                                .as_str(),
                        );
                        let handle = ccxt_pro::pro::ws_client::ClientHandle::from_value(client);
                        if handle.has_future("linear:balance") && handle.has_future("orders") {
                            break;
                        }
                        tokio::task::yield_now().await;
                    }
                })
                .await;
                public.send(json(r#"{"e":"kline","E":60001,"s":"BTCUSDT","k":{"t":60000,"T":119999,"s":"BTCUSDT","i":"1m","o":"1","h":"3","l":"0.1","c":"2","v":"1","x":false}}"#)).await;
                private.send(linear_balance(101)).await;
                private.send(json(r#"{"e":"ORDER_TRADE_UPDATE","E":1700000000000,"T":1700000000000,"o":{"s":"BTCUSDT","c":"fixture","S":"BUY","o":"LIMIT","f":"GTC","q":"0.001","p":"100","ap":"0","sp":"0","x":"NEW","X":"NEW","i":41,"l":"0","z":"0","L":"0","N":"USDT","n":"0","T":1700000000000,"t":0,"b":"0","a":"0","m":false,"R":false,"wt":"CONTRACT_PRICE","ot":"LIMIT","ps":"BOTH","cp":false,"rp":"0"}}"#)).await;
            };
            tokio::join!(consumers, publisher);
            exchange.close().await;
        }
    );
}
