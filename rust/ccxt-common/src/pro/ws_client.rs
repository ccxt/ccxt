//! WebSocket transport for the pro (`watch*`) API.
//!
//! This is the Rust port of the runtime side of `ts/src/base/ws/{Client,WsClient}.ts`.
//! The transpiled `pro/<id>.rs` exchanges call — via the base `watch()` /
//! `watch_multiple()` — into an instance-owned *client* that:
//!   * owns the live `tokio-tungstenite` connection (one per instance and URL),
//!   * exposes `resolve` / `reject` / `future` / `send` so the venue's
//!     `handle_message` can push parsed data back to the awaiting `watch`,
//!   * tracks `subscriptions` (so a subscribe frame is sent once per hash),
//!   * runs ping/pong keep-alive.
//!
//! Ownership model (why the transport store is separate from `Exchange`):
//! the base `watch()` borrows `&mut self` to drive `handle_message`, which
//! itself needs the client. Keeping the connection + futures in a process-wide
//! registry keyed by instance and connection generation keeps it disjoint from the `&mut Exchange` borrow, so
//! the drive loop can read the next frame and call `handle_message` without
//! aliasing. The registry has ONE owner thread: every other task hands it a
//! job over a channel and waits for the reply, so no client field is shared and
//! no lock is taken at a use site.

#![allow(dead_code)]

#[cfg(test)]
#[path = "ws_runtime_tests.rs"]
mod runtime_tests;
#[cfg(test)]
#[path = "ws_lifecycle_tests.rs"]
mod lifecycle_tests;

use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, atomic::{AtomicU64, Ordering}};

use futures::{SinkExt, StreamExt};
use std::sync::LazyLock;
use tokio::sync::{mpsc, watch};
use tokio_tungstenite::tungstenite::Message;

use crate::Value;
use super::future::{Outcome, SharedFuture};

const MAX_INCOMING_MESSAGES: usize = 1024;
const MAX_INCOMING_BYTES: usize = 16 * 1024 * 1024;

/// Handle to one per-connection state. The state itself lives on the client
/// store's owner thread; a handle carries the connection identity and wakeup
/// channel its waiters await.
pub struct ClientState {
    pub url: String,
    key: String,
    /// Bumped by the owner on every observable state change.
    gen_rx: watch::Receiver<u64>,
}

/// Per-connection state. Created, mutated and dropped only on the client
/// store's owner thread, so nothing here is behind a lock.
struct ClientCore {
    handle: Arc<ClientState>,
    alias: String,
    scope: u64,
    /// Frames queued for the writer task → socket.
    outgoing: mpsc::UnboundedSender<Message>,
    /// Receiver half handed to the writer task when the socket connects (a slot
    /// is pre-registered before connecting so `client.subscriptions` writes
    /// persist — upbit builds its subscribe frame before the socket is up).
    pending_rx: Option<mpsc::UnboundedReceiver<Message>>,
    /// Set while one caller is inside `ensure_client`'s dial for this url; the
    /// store decides the winner, so concurrent callers never open two sockets.
    connecting: bool,
    /// Parsed inbound messages awaiting dispatch to `handle_message`.
    incoming: VecDeque<(Value, usize)>,
    incoming_bytes: usize,
    incoming_space: watch::Sender<u64>,
    /// messageHash → error (set by `reject`; delivered before/instead of value).
    rejections: HashMap<String, Value>,
    /// subscribeHash → subscription object (TS `client.subscriptions[hash]`).
    /// A subscribe frame is sent only the first time a hash is inserted.
    subscriptions: HashMap<String, Value>,
    /// messageHashes some `watch` call is currently waiting on. Mirrors TS
    /// `client.futures` (read by a few venues' `handle_message`).
    futures: HashMap<String, SharedFuture<Value>>,
    connected: bool,
    closed: bool,
    last_pong_ms: i64,
    /// Static-WS-test mock transport. When `mock` is set, `send_text` records the
    /// (JSON-parsed) outgoing frame into `mock_sent` instead of relying on a
    /// socket, and no real connection is ever opened. `ws_test_completed` is the
    /// watch side's done-flag the frame injector's rejection loop polls.
    mock: bool,
    mock_sent: Vec<Value>,
    ws_test_completed: bool,
    /// Wakeup channel for this client's waiters (`next_message`,
    /// `ws_await_flight`, `ensure_client` joiners).
    gen_tx: watch::Sender<u64>,
    /// Explicit shutdown wakes socket tasks even when the peer is silent.
    shutdown: watch::Sender<bool>,
    tasks: usize,
}

/// Connection ownership follows an Exchange instance, as in Python's
/// `exchange.clients`. Cloned Exchange snapshots get a fresh scope.
pub struct ClientScope(u64);

impl Default for ClientScope {
    fn default() -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let mut current = NEXT.load(Ordering::Relaxed);
        loop {
            let next = current.checked_add(1).expect("ccxt: websocket scope counter exhausted");
            match NEXT.compare_exchange_weak(current, next, Ordering::Relaxed, Ordering::Relaxed) {
                Ok(_) => return Self(current),
                Err(actual) => current = actual,
            }
        }
    }
}

impl ClientScope {
    pub(crate) fn id(&self) -> u64 { self.0 }

    pub(crate) fn close(&self) -> Vec<Arc<ClientState>> {
        let scope = self.0;
        client_op(move |store| store.close_scope(scope))
    }
}

impl Drop for ClientScope {
    fn drop(&mut self) {
        let scope = self.0;
        // Drop must not block or panic during unwinding. The owner outlives
        // exchanges and closes only this instance's connection generations.
        let _ = WS_CLIENTS_TX.send(Box::new(move |store| { store.close_scope(scope); }));
    }
}

/// All live clients, owned by one thread. Every other task hands this store a
/// job over a channel, so no core is ever shared and there is no lock to nest,
/// poison, or hold across an await. A job sees the whole store, so a decision
/// (who dials, who leads a flight, who takes a settled value) is atomic by
/// construction: the owner runs one job at a time.
#[derive(Default)]
struct WsClientStore {
    clients: HashMap<String, ClientCore>,
    aliases: HashMap<String, String>,
    next_client: u64,
}

type ClientJob = Box<dyn FnOnce(&mut WsClientStore) + Send + 'static>;

// Marks the owner thread while a job runs: a job that calls back into the
// store would wait on its own reply forever, so `client_op` panics instead.
thread_local! {
    static IN_CLIENT_JOB: std::cell::Cell<bool> = std::cell::Cell::new(false);
}

struct InClientJob;

impl InClientJob {
    fn enter() -> Self {
        IN_CLIENT_JOB.with(|f| f.set(true));
        InClientJob
    }
}

impl Drop for InClientJob {
    fn drop(&mut self) { IN_CLIENT_JOB.with(|f| f.set(false)); }
}

/// Who dials a slot's socket: the store elects exactly one caller.
enum ConnectClaim {
    Closed,
    Connected,
    Wait,
    Claimed,
}

/// Wake this client's waiters. The generation is what `watch::Receiver::changed`
/// compares, so a waiter that armed before the change still sees it.
fn bump(c: &mut ClientCore) {
    c.gen_tx.send_modify(|generation| *generation = generation.wrapping_add(1));
}

fn close_core(c: &mut ClientCore) {
    for (_, future) in c.futures.drain() { future.cancel(); }
    c.closed = true;
    c.connected = false;
    c.connecting = false;
    c.shutdown.send_replace(true);
    c.incoming_space.send_modify(|generation| *generation = generation.wrapping_add(1));
    bump(c);
}

fn fail_core(c: &mut ClientCore) {
    fail_core_with_error(c, Value::from("[NetworkError] websocket connection closed"));
}

fn fail_core_with_error(c: &mut ClientCore, error: Value) {
    if c.closed { return; }
    for (_, future) in c.futures.drain() {
        future.reject(error.clone());
    }
    close_core(c);
}

fn enqueue_incoming(c: &mut ClientCore, value: Value, bytes: usize) -> bool {
    if c.closed { return false; }
    if c.incoming.len() >= MAX_INCOMING_MESSAGES || bytes > MAX_INCOMING_BYTES.saturating_sub(c.incoming_bytes) {
        fail_core_with_error(c, Value::from("[NetworkError] websocket mock incoming buffer overflow"));
        return false;
    }
    c.incoming.push_back((value, bytes));
    c.incoming_bytes += bytes;
    true
}

fn pop_incoming(c: &mut ClientCore) -> Option<Value> {
    c.incoming.pop_front().map(|(value, bytes)| {
        c.incoming_bytes -= bytes;
        if c.incoming_space.receiver_count() != 0 {
            c.incoming_space.send_modify(|generation| *generation = generation.wrapping_add(1));
        }
        value
    })
}

enum IncomingPush {
    Queued,
    Wait(Value, watch::Receiver<u64>),
    Closed,
}

impl WsClientStore {
    fn close_scope(&mut self, scope: u64) -> Vec<Arc<ClientState>> {
        let mut clients = Vec::new();
        for core in self.clients.values_mut().filter(|core| core.scope == scope) {
            clients.push(core.handle.clone());
            close_core(core);
        }
        self.reap_closed();
        clients
    }

    fn reap_closed(&mut self) {
        self.clients.retain(|_, core| !core.closed || Arc::strong_count(&core.handle) > 1);
        self.aliases.retain(|_, identity| self.clients.contains_key(identity));
    }
}

/// Settle and remove the current generation. Owned handles retain the outcome;
/// the registry does not retain completed request hashes.
fn core_flight_settle(c: &mut ClientCore, hash: &str, res: Result<Value, Value>) -> bool {
    let Some(future) = c.futures.remove(hash) else { return false };
    match res {
        Ok(value) => { future.resolve(value); }
        Err(error) => { future.reject(error); }
    }
    true
}

/// Hand `f` to the store's owner thread and return its result.
fn client_op<R, F>(f: F) -> R
where
    R: Send + 'static,
    F: FnOnce(&mut WsClientStore) -> R + Send + 'static,
{
    if IN_CLIENT_JOB.with(|flag| flag.get()) {
        panic!("ccxt: ws client job called back into the client store (would deadlock)");
    }
    let (tx, rx) = std::sync::mpsc::sync_channel::<Result<R, Box<dyn std::any::Any + Send>>>(1);
    let job: ClientJob = Box::new(move |store: &mut WsClientStore| {
        let _ = tx.send(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| f(store))));
    });
    if WS_CLIENTS_TX.send(job).is_err() {
        panic!("ccxt: ws client owner is gone");
    }
    match rx.recv() {
        Ok(Ok(v)) => v,
        Ok(Err(payload)) => std::panic::resume_unwind(payload),
        Err(_) => panic!("ccxt: ws client owner dropped the reply"),
    }
}

async fn client_op_async<R, F>(f: F) -> R
where
    R: Send + 'static,
    F: FnOnce(&mut WsClientStore) -> R + Send + 'static,
{
    if IN_CLIENT_JOB.with(|flag| flag.get()) {
        panic!("ccxt: ws client job called back into the client store (would deadlock)");
    }
    let (tx, rx) = tokio::sync::oneshot::channel();
    let job: ClientJob = Box::new(move |store| {
        let _ = tx.send(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| f(store))));
    });
    WS_CLIENTS_TX.send(job).expect("ccxt: ws client owner is gone");
    match rx.await {
        Ok(Ok(value)) => value,
        Ok(Err(payload)) => std::panic::resume_unwind(payload),
        Err(_) => panic!("ccxt: ws client owner dropped the reply"),
    }
}

static WS_CLIENTS_TX: LazyLock<mpsc::UnboundedSender<ClientJob>> = LazyLock::new(|| {
    let (tx, mut rx) = mpsc::unbounded_channel::<ClientJob>();
    std::thread::Builder::new()
        .name("ccxt-ws-clients".to_string())
        .spawn(move || {
            let mut store = WsClientStore::default();
            while let Some(job) = rx.blocking_recv() {
                let _in_job = InClientJob::enter();
                job(&mut store);
                store.reap_closed();
            }
        })
        .expect("ccxt: cannot start the ws client owner");
    tx
});

/// Monotonic-ish wall clock in ms. `SystemTime` is fine here (keep-alive only).
fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Decode a text frame into a `Value` — JSON when it parses, else a raw string
/// (some venues send bare `"pong"` etc. that `handle_message` matches on).
fn parse_text(t: &str) -> Value {
    match serde_json::from_str::<serde_json::Value>(t) {
        Ok(j) => Value::from_json(&j),
        Err(_) => Value::Str(t.to_string().into()),
    }
}

/// Decode a binary frame: try raw-inflate then gzip (the two schemes venues
/// use), fall back to the bytes as UTF-8. Then parse as text.
fn parse_binary(b: &[u8]) -> Result<(Value, usize), String> {
    use std::io::Read;
    if b.len() > MAX_INCOMING_BYTES {
        return Err("[NetworkError] websocket binary message exceeds buffer limit".into());
    }
    let decode = |reader: &mut dyn Read| -> Result<Option<(Value, usize)>, String> {
        let mut bytes = Vec::new();
        let result = reader.take(MAX_INCOMING_BYTES as u64 + 1).read_to_end(&mut bytes);
        // Enforce the decoded budget even on truncated or invalid UTF-8 data.
        if bytes.len() > MAX_INCOMING_BYTES {
            return Err("[NetworkError] websocket decompressed message exceeds buffer limit".into());
        }
        if result.is_ok() && !bytes.is_empty() {
            if let Ok(text) = std::str::from_utf8(&bytes) {
                return Ok(Some((parse_text(text), bytes.len())));
            }
        }
        Ok(None)
    };
    if let Some(frame) = decode(&mut flate2::read::GzDecoder::new(b))? { return Ok(frame); }
    if let Some(frame) = decode(&mut flate2::read::DeflateDecoder::new(b))? { return Ok(frame); }
    // Uncompressed and valid UTF-8 → parse as text/JSON (covers venues that
    // send plain-JSON frames over the binary opcode).
    if let Ok(s) = std::str::from_utf8(b) {
        return Ok((parse_text(s), b.len()));
    }
    // Genuine binary payload (e.g. mexc protobuf): carry the raw bytes through
    // as the port's byte-array form so `isBinaryMessage`/`decodeProtoMsg` see them.
    Ok((crate::exchange_stubs::bytes_to_value(b), b.len()))
}

/// Decode a binary frame for a client with `decompressBinary` off (mexc
/// protobuf, paradex SBE): JSON is still read as text, as some venues send it
/// over the binary opcode, everything else is carried through as raw bytes.
/// No utf-8 fallback here: a binary payload can pass for utf-8 text.
fn parse_raw_binary(b: &[u8]) -> Value {
    match serde_json::from_slice::<serde_json::Value>(b) {
        Ok(j) => Value::from_json(&j),
        Err(_) => crate::exchange_stubs::bytes_to_value(b),
    }
}

impl ClientState {
    async fn with_async<R, F>(&self, f: F) -> R
    where
        R: Send + 'static,
        F: FnOnce(&mut ClientCore) -> R + Send + 'static,
    {
        let key = self.key.clone();
        client_op_async(move |store| {
            let core = store.clients.get_mut(&key).expect("ccxt: missing ws client state");
            f(core)
        }).await
    }

    /// Read this client's core on the owner thread. The caller is the observer,
    /// so this does not wake waiters.
    fn with<R, F>(&self, f: F) -> R
    where
        R: Send + 'static,
        F: FnOnce(&mut ClientCore) -> R + Send + 'static,
    {
        let url = self.key.clone();
        client_op(move |s| match s.clients.get_mut(&url) {
            Some(c) => f(c),
            None => panic!("ccxt: no ws client state for {url}"),
        })
    }

    /// Mutate this client's core and wake everyone waiting on it.
    fn with_mut<R, F>(&self, f: F) -> R
    where
        R: Send + 'static,
        F: FnOnce(&mut ClientCore) -> R + Send + 'static,
    {
        let url = self.key.clone();
        client_op(move |s| {
            let c = match s.clients.get_mut(&url) {
                Some(c) => c,
                None => panic!("ccxt: no ws client state for {url}"),
            };
            let r = f(c);
            bump(c);
            r
        })
    }

    /// A receiver armed at the current generation: await `changed ()` on it and
    /// no change published after this call can be missed.
    fn waiter(&self) -> watch::Receiver<u64> {
        let mut rx = self.gen_rx.clone();
        rx.borrow_and_update();
        rx
    }

    fn push_incoming(&self, v: Value) {
        let bytes = v.to_json().to_string().len();
        self.with_mut(move |c| { enqueue_incoming(c, v, bytes); });
    }

    // One pending frame per socket reader; wait without blocking Tokio or the
    // store owner, then retry with the original value in its original order.
    async fn push_incoming_frame(&self, mut message: Value, bytes: usize) -> bool {
        loop {
            let result = self.with_async(move |core| {
                if core.closed { return IncomingPush::Closed; }
                if bytes > MAX_INCOMING_BYTES {
                    fail_core_with_error(core, Value::from("[NetworkError] websocket message exceeds buffer limit"));
                    return IncomingPush::Closed;
                }
                if core.incoming.len() >= MAX_INCOMING_MESSAGES || bytes > MAX_INCOMING_BYTES.saturating_sub(core.incoming_bytes) {
                    // Arm under the same owner job as the capacity check, so
                    // a dequeue before changed().await cannot lose the wakeup.
                    return IncomingPush::Wait(message, core.incoming_space.subscribe());
                }
                enqueue_incoming(core, message, bytes);
                bump(core);
                IncomingPush::Queued
            }).await;
            match result {
                IncomingPush::Queued => return true,
                IncomingPush::Closed => return false,
                IncomingPush::Wait(pending, mut space) => {
                    message = pending;
                    if space.changed().await.is_err() { return false; }
                }
            }
        }
    }

    /// Await the next inbound message. `None` once the socket is closed and
    /// the backlog is drained. The waiter is armed before the queue is read, so
    /// a resolve/push racing the await is never lost.
    pub async fn next_message(&self) -> Option<Value> {
        let mock = self.with(|c| c.mock);
        let mut rx = self.waiter();
        loop {
            let next = self.with(pop_incoming);
            if next.is_some() {
                return next;
            }
            if self.with(|c| c.closed) {
                return None;
            }
            if mock {
                // Static WS test: the mock queue is fed by the frame injector.
                // If nothing arrives within a short window the fixture is
                // finished (or under-feeds this watch) — stop instead of
                // blocking the drive loop forever, so the test completes.
                if tokio::time::timeout(std::time::Duration::from_millis(1500), rx.changed()).await.is_err() {
                    return None;
                }
            } else if rx.changed().await.is_err() {
                return None;
            }
        }
    }

    /// Resolve and remove the registered future (Python `client.resolve`).
    /// Without a registered future the result is not buffered.
    pub fn resolve(&self, hash: &str, value: Value) {
        let h = hash.to_string();
        self.with_mut(move |c| {
            core_flight_settle(c, &h, Ok(value));
        });
    }

    /// Store an error for `hash` (TS `client.reject`), settling an open
    /// single-flight on the same hash — see `resolve`.
    pub fn reject(&self, hash: &str, err: Value) {
        let h = hash.to_string();
        self.with_mut(move |c| {
            if !core_flight_settle(c, &h, Err(err.clone())) {
                c.rejections.insert(h, err);
            }
        });
    }

    /// Register interest and return owned generations for all message hashes.
    pub fn note_futures(&self, hashes: &[String]) -> Vec<SharedFuture<Value>> {
        hashes.iter().map(|hash| self.open_future(hash).0).collect()
    }

    /// Open a single-flight for `hash`, or join one already in progress. `true`
    /// means this caller is the leader and must do the work; `false` means a
    /// flight is already open and the caller should wait on it.
    ///
    /// The insert into `futures` is what makes the transpiled
    /// `if (messageHash in client.futures)` follower test observable, and it
    /// happens in the same store job as the check — TS's documented
    /// "atomic check-and-insert".
    pub fn flight_begin(&self, hash: &str) -> bool {
        self.open_future(hash).1
    }

    fn open_future(&self, hash: &str) -> (SharedFuture<Value>, bool) {
        let h = hash.to_string();
        self.with(move |c| {
            if let Some(future) = c.futures.get(&h) {
                if !future.is_cancelled() {
                    return (future.clone(), false);
                }
            }
            let future = SharedFuture::new();
            if c.closed {
                future.cancel();
                return (future, false);
            }
            if let Some(error) = c.rejections.remove(&h) { future.reject(error); }
            c.futures.insert(h, future.clone());
            (future, true)
        })
    }

    /// Settle an open flight and wake its waiters. Returns false (and does
    /// nothing) when `hash` names no open flight, so `resolve`/`reject` can
    /// fall through to their normal watch-hash behaviour.
    pub fn flight_settle(&self, hash: &str, res: Result<Value, Value>) -> bool {
        let h = hash.to_string();
        self.with_mut(move |c| core_flight_settle(c, &h, res))
    }

    /// Record `subscribe_hash` → `subscription`; returns true the first time
    /// (so the caller sends the subscribe frame exactly once). Mirrors TS
    /// `client.subscriptions[subscribeHash] = subscription || true`.
    pub fn subscribe_once(&self, subscribe_hash: &str, subscription: Value) -> bool {
        let sh = subscribe_hash.to_string();
        self.with(move |c| {
            if c.subscriptions.contains_key(&sh) {
                return false;
            }
            let stored = if matches!(subscription, Value::Null) {
                Value::Bool(true)
            } else {
                subscription
            };
            c.subscriptions.insert(sh, stored);
            true
        })
    }

    /// Directly set a subscription entry (TS `client.subscriptions[h] = x`
    /// written from `handle_message`).
    pub fn set_subscription(&self, subscribe_hash: &str, subscription: Value) {
        let sh = subscribe_hash.to_string();
        self.with(move |c| {
            c.subscriptions.insert(sh, subscription);
        });
    }

    pub fn is_subscribed(&self, subscribe_hash: &str) -> bool {
        let sh = subscribe_hash.to_string();
        self.with(move |c| c.subscriptions.contains_key(&sh))
    }

    pub fn send_text(&self, s: String) -> bool {
        if std::env::var("CCXT_WS_DEBUG").is_ok() { eprintln!("[wssend] {}", s.chars().take(200).collect::<String>()); }
        // Static-WS-test mock transport: record the frame (JSON-parsed, like the
        // TS `client.connection.send` stub) instead of hitting a socket.
        self.with(move |c| {
            if c.closed { return false; }
            if c.mock {
                c.mock_sent.push(parse_text(&s));
                return true;
            }
            c.outgoing.send(Message::Text(s)).is_ok()
        })
    }

    /// Keep-alive frame straight onto the writer queue (false once it is gone).
    fn send_ping(&self) -> bool {
        self.with(|c| c.outgoing.send(Message::Ping(Vec::new())).is_ok())
    }

    /// Enable the mock transport: mark connected (so `ensure_client` never opens
    /// a socket) and route `send_text` to the capture buffer.
    pub fn mock_enable(&self) {
        self.with_mut(|c| {
            c.mock = true;
            c.connected = true;
        });
    }
    /// Injected inbound frame → the same queue the socket reader feeds.
    pub fn mock_inject(&self, msg: Value) {
        self.push_incoming(msg);
    }
    pub fn is_mock(&self) -> bool { self.with(|c| c.mock) }
    /// The captured outgoing frames as a `Value::List`.
    pub fn mock_sent_value(&self) -> Value {
        self.with(|c| Value::Array(c.mock_sent.clone()))
    }
    pub fn has_pending_futures(&self) -> bool {
        self.with(|c| !c.futures.is_empty())
    }
    /// Whether the mock inbound queue still holds un-consumed frames.
    pub fn has_queued_messages(&self) -> bool {
        self.with(|c| !c.incoming.is_empty())
    }
    /// Pop the oldest un-consumed inbound frame (static-WS harness: replay the
    /// acks an unWatch* fixture holds beyond the one that resolved the call).
    pub fn pop_queued_message(&self) -> Option<Value> {
        self.with(pop_incoming)
    }
    pub fn mark_ws_test_completed(&self) { self.with(|c| c.ws_test_completed = true); }
    pub fn is_ws_test_completed(&self) -> bool { self.with(|c| c.ws_test_completed) }
    /// Reject every pending future so a fixture whose frames don't resolve the
    /// watch fails (with a message) rather than hanging the drive loop.
    pub fn reject_pending_futures(&self, err: Value) {
        self.with_mut(move |c| {
            for (_, future) in c.futures.drain() { future.reject(err.clone()); }
        });
    }

    pub fn is_closed(&self) -> bool {
        self.with(|c| c.closed)
    }

    pub fn is_connected(&self) -> bool {
        self.with(|c| c.connected)
    }

    pub async fn wait_stopped(&self) {
        let mut receiver = self.waiter();
        while self.with(|core| core.tasks != 0) {
            if receiver.changed().await.is_err() { break; }
        }
    }

    pub fn on_pong(&self) {
        self.with(|c| c.last_pong_ms = now_ms());
    }

    /// Cancel pending futures and drop rejection/subscription state,
    /// e.g. after a reconnect so stale hashes don't resolve new waiters.
    /// Internal wipe only — the transpiled `client.reset(error)` goes through
    /// `reset_with_error` below, which delivers the error first.
    pub fn reset(&self) {
        self.with(|c| {
            for (_, future) in c.futures.drain() { future.cancel(); }
            c.rejections.clear();
            c.subscriptions.clear();
        });
    }

    /// TS `client.reset(error)` — reject every pending future/flight with the
    /// error so waiters fail fast instead of hanging, then drop the pending
    /// future state. Owned handles carry rejections to the waiters after removal
    /// from the registry. Already-resolved handles retain their outcome, and
    /// subscriptions are left to the caller — the TS `Client.reset` does not
    /// clear them either.
    pub fn reset_with_error(&self, error: Value) {
        self.with_mut(move |c| {
            for (_, future) in c.futures.drain() { future.reject(error.clone()); }
        });
    }

    /// Snapshot of `subscriptions` as a `Value::Map { hash: subscription }` —
    /// the shape the transpiled `get_value(&client, "subscriptions")` reads.
    /// Tagged with `__ws_subs_url` so that writes performed on the snapshot
    /// (`client.subscriptions[chanId] = …`, common in bitfinex/chan-id venues)
    /// route back to this live `ClientState` instead of a discarded clone.
    pub fn subscriptions_value(&self) -> Value {
        let url = self.key.clone();
        self.with(move |c| {
            let mut m = indexmap::IndexMap::new();
            m.insert("__ws_subs_url".to_string(), Value::Str(url.clone().into()));
            for (h, sub) in c.subscriptions.iter() {
                // Tag each subscription DICT with a back-reference so a field write
                // on it (`subscription['receivedSnapshot'] = true`) persists to this
                // live client — venues mutate a subscription retrieved from
                // client.subscriptions and rely on JS object identity.
                let tagged = match sub {
                    Value::Dict(d) => {
                        let mut inner = (**d).clone();
                        inner.insert("__ws_sub_ref".to_string(),
                            Value::Str(format!("{}\u{1}{}", url, h).into()));
                        Value::Dict(std::sync::Arc::new(inner))
                    }
                    other => other.clone(),
                };
                m.insert(h.clone(), tagged);
            }
            Value::Map(m)
        })
    }

    /// Set a field on a stored subscription dict (`client.subscriptions[hash]
    /// [key] = val`). Creates the entry if missing.
    pub fn set_subscription_field(&self, hash: &str, key: &str, val: Value) {
        let h = hash.to_string();
        let k = key.to_string();
        self.with(move |c| {
            if matches!(c.subscriptions.get(&h), Some(Value::Dict(_))) {
                if let Some(Value::Dict(d)) = c.subscriptions.get_mut(&h) {
                    std::sync::Arc::make_mut(d).insert(k, val);
                }
            } else {
                let mut inner = indexmap::IndexMap::new();
                inner.insert(k, val);
                c.subscriptions.insert(h, Value::Dict(std::sync::Arc::new(inner)));
            }
        });
    }

    /// Snapshot of `futures` as a `Value::Map { hash: true }`.
    pub fn futures_value(&self) -> Value {
        let url = self.key.clone();
        self.with(move |c| {
            let mut m = indexmap::IndexMap::new();
            for (h, future) in &c.futures {
                // Each entry is a future *handle* carrying the url + its own hash, so
                // transpiled `client.futures[hash].resolve(x)` (bitget/cryptocom auth)
                // routes back to this client — see value_resolve/value_reject.
                let mut fh = indexmap::IndexMap::new();
                fh.insert("url".to_string(), Value::Str(url.clone().into()));
                fh.insert("__ws_future_hash".to_string(), Value::Str(h.clone().into()));
                fh.insert("__ws_future".into(), Value::Future(future.clone()));
                m.insert(h.clone(), Value::Map(fh));
            }
            Value::Map(m)
        })
    }
}

/// Get the existing client for `url`, or `None` if not yet connected.
pub fn get_client(url: &str) -> Option<Arc<ClientState>> {
    let u = url.to_string();
    client_op(move |s| {
        let key = s.aliases.get(&u).unwrap_or(&u);
        s.clients.get(key).filter(|c| !c.closed).map(|c| c.handle.clone())
    })
}

/// `client.subscriptions[key] = val` written on a tagged snapshot — persist it
/// to the live client so subsequent `handle_message` snapshots see it.
pub fn value_subs_insert(url: &str, key: &str, val: Value) {
    if let Some(c) = get_client(url) { c.set_subscription(key, val); }
}

/// `delete client.subscriptions[key]` on a tagged snapshot.
pub fn value_subs_remove(url: &str, key: &str) {
    let k = key.to_string();
    if let Some(c) = get_client(url) { c.with(move |core| { core.subscriptions.remove(&k); }); }
}

/// `client.subscriptions[hash][key] = val` written on a tagged subscription
/// dict (carrying `__ws_sub_ref` = "url\u{1}hash").
pub fn value_sub_field_write(subref: &str, key: &str, val: Value) {
    if let Some((url, hash)) = subref.split_once('\u{1}') {
        if let Some(c) = get_client(url) { c.set_subscription_field(hash, key, val); }
    }
}

/// Ensure a live connection to `url`, connecting (and spawning the reader /
/// writer / keep-alive tasks) if needed. Idempotent per URL.
/// Open an HTTP CONNECT tunnel to `proxy` and hand the raw stream to
/// tungstenite. `connect_async` has no proxy support of its own, so a venue
/// reached through `wsProxy` / `wssProxy` has to be dialed this way.
fn upgrade_request(
    url: &str,
    headers: &[(String, String)],
) -> Result<tokio_tungstenite::tungstenite::handshake::client::Request, String> {
    use tokio_tungstenite::tungstenite::client::IntoClientRequest;
    use tokio_tungstenite::tungstenite::http::{HeaderName, HeaderValue};
    let mut request = url
        .into_client_request()
        .map_err(|e| format!("[NetworkError] ws url {url}: {e}"))?;
    for (key, value) in headers {
        let name = HeaderName::from_bytes(key.as_bytes())
            .map_err(|e| format!("[BadRequest] ws header {key}: {e}"))?;
        let value = HeaderValue::from_str(value)
            .map_err(|e| format!("[BadRequest] ws header {key}: {e}"))?;
        request.headers_mut().insert(name, value);
    }
    Ok(request)
}

/// Accepts any server certificate for any hostname, `validateServerSsl = false`.
/// Handshake signatures are still checked so the session keys are real.
#[derive(Debug)]
struct AcceptAnyServerCert(Arc<rustls::crypto::CryptoProvider>);

impl rustls::client::danger::ServerCertVerifier for AcceptAnyServerCert {
    fn verify_server_cert(
        &self,
        _end_entity: &rustls::pki_types::CertificateDer<'_>,
        _intermediates: &[rustls::pki_types::CertificateDer<'_>],
        _server_name: &rustls::pki_types::ServerName<'_>,
        _ocsp_response: &[u8],
        _now: rustls::pki_types::UnixTime,
    ) -> Result<rustls::client::danger::ServerCertVerified, rustls::Error> {
        Ok(rustls::client::danger::ServerCertVerified::assertion())
    }

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &rustls::pki_types::CertificateDer<'_>,
        dss: &rustls::DigitallySignedStruct,
    ) -> Result<rustls::client::danger::HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls12_signature(message, cert, dss, &self.0.signature_verification_algorithms)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &rustls::pki_types::CertificateDer<'_>,
        dss: &rustls::DigitallySignedStruct,
    ) -> Result<rustls::client::danger::HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls13_signature(message, cert, dss, &self.0.signature_verification_algorithms)
    }

    fn supported_verify_schemes(&self) -> Vec<rustls::SignatureScheme> {
        self.0.signature_verification_algorithms.supported_schemes()
    }
}

/// `None` keeps tungstenite's default (webpki roots, full verification).
fn tls_connector(validate_server_ssl: bool) -> Result<Option<tokio_tungstenite::Connector>, String> {
    if validate_server_ssl {
        return Ok(None);
    }
    static INSECURE: LazyLock<Result<Arc<rustls::ClientConfig>, String>> = LazyLock::new(|| {
        let provider = Arc::new(rustls::crypto::ring::default_provider());
        let config = rustls::ClientConfig::builder_with_provider(provider.clone())
            .with_safe_default_protocol_versions()
            .map_err(|e| format!("[NetworkError] ws tls config: {e}"))?
            .dangerous()
            .with_custom_certificate_verifier(Arc::new(AcceptAnyServerCert(provider)))
            .with_no_client_auth();
        Ok(Arc::new(config))
    });
    INSECURE.clone().map(|config| Some(tokio_tungstenite::Connector::Rustls(config)))
}

async fn connect_via_proxy(
    url: &str,
    headers: &[(String, String)],
    proxy: &str,
    connector: Option<tokio_tungstenite::Connector>,
) -> Result<tokio_tungstenite::WebSocketStream<
        tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>, String> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let target = url::Url::parse(url).map_err(|e| format!("[NetworkError] ws url {url}: {e}"))?;
    let host = target.host_str().ok_or_else(|| format!("[NetworkError] ws url {url} has no host"))?;
    let port = target.port_or_known_default().unwrap_or(443);
    let p = url::Url::parse(proxy).map_err(|e| format!("[NetworkError] ws proxy {proxy}: {e}"))?;
    let p_host = p.host_str().ok_or_else(|| format!("[NetworkError] ws proxy {proxy} has no host"))?;
    let p_port = p.port_or_known_default().unwrap_or(8080);
    let mut stream = tokio::net::TcpStream::connect((p_host, p_port))
        .await
        .map_err(|e| format!("[NetworkError] ws proxy connect {proxy}: {e}"))?;
    let connect = format!(
        "CONNECT {host}:{port} HTTP/1.1\r\nHost: {host}:{port}\r\nProxy-Connection: Keep-Alive\r\n\r\n"
    );
    stream
        .write_all(connect.as_bytes())
        .await
        .map_err(|e| format!("[NetworkError] ws proxy CONNECT {proxy}: {e}"))?;
    let mut head = Vec::new();
    let mut byte = [0u8; 1];
    while !head.ends_with(b"\r\n\r\n") {
        let n = stream
            .read(&mut byte)
            .await
            .map_err(|e| format!("[NetworkError] ws proxy CONNECT {proxy}: {e}"))?;
        if n == 0 {
            return Err(format!("[NetworkError] ws proxy {proxy} closed during CONNECT"));
        }
        head.push(byte[0]);
        if head.len() > 8192 {
            return Err(format!("[NetworkError] ws proxy {proxy} sent an oversized CONNECT reply"));
        }
    }
    let status = String::from_utf8_lossy(&head);
    let first = status.lines().next().unwrap_or_default();
    if !first.contains(" 200") {
        return Err(format!("[NetworkError] ws proxy {proxy} refused CONNECT: {first}"));
    }
    let (ws, _resp) = tokio_tungstenite::client_async_tls_with_config(upgrade_request(url, headers)?, stream, None, connector)
        .await
        .map_err(|e| format!("[NetworkError] ws connect {url} via {proxy}: {e}"))?;
    Ok(ws)
}

pub async fn ensure_client(url: &str, proxy: Option<String>, decompress_binary: bool) -> Result<Arc<ClientState>, String> {
    ensure_client_with_headers(url, &[], proxy, decompress_binary).await
}

/// `ensure_client` with extra upgrade-request headers (TS `options.ws.options.headers`).
pub async fn ensure_client_with_headers(
    url: &str,
    headers: &[(String, String)],
    proxy: Option<String>,
    decompress_binary: bool,
) -> Result<Arc<ClientState>, String> {
    ensure_client_with_options(url, headers, proxy, decompress_binary, true).await
}

/// `ensure_client_with_headers` plus `validateServerSsl`. This standalone
/// entry point uses a URL namespace; Exchange uses an instance-scoped identity.
pub async fn ensure_client_with_options(
    url: &str,
    headers: &[(String, String)],
    proxy: Option<String>,
    decompress_binary: bool,
    validate_server_ssl: bool,
) -> Result<Arc<ClientState>, String> {
    ensure_client_with_key(url, url, headers, proxy, decompress_binary, validate_server_ssl).await
}

#[doc(hidden)]
pub async fn ensure_client_with_key(
    key: &str,
    url: &str,
    headers: &[(String, String)],
    proxy: Option<String>,
    decompress_binary: bool,
    validate_server_ssl: bool,
) -> Result<Arc<ClientState>, String> {
    let state = ensure_slot_with_key(key, url);
    // The store elects exactly one dialer per slot; a caller that loses the
    // election waits for that dial and then takes the claim itself, so two
    // callers never open two sockets.
    loop {
        let mut rx = state.waiter();
        match state.with(|c| {
            if c.closed {
                ConnectClaim::Closed
            } else if c.connected {
                ConnectClaim::Connected
            } else if c.connecting {
                ConnectClaim::Wait
            } else {
                c.connecting = true;
                c.tasks += 1;
                ConnectClaim::Claimed
            }
        }) {
            ConnectClaim::Closed => return Err(format!("[NetworkError] ws {url} client is closed")),
            ConnectClaim::Connected => return Ok(state),
            ConnectClaim::Claimed => break,
            ConnectClaim::Wait => {
                if rx.changed().await.is_err() {
                    return Err(format!("[NetworkError] ws {url} client owner is gone"));
                }
            }
        }
    }
    // A cancelled dial must release its claim too, not just a dial that
    // returned an error. Otherwise every subsequent caller waits forever.
    struct DialGuard(Arc<ClientState>);
    impl Drop for DialGuard {
        fn drop(&mut self) { self.0.with_mut(|c| { c.connecting = false; c.tasks -= 1; }); }
    }
    let _dial_guard = DialGuard(state.clone());
    let mut dial_stop = state.with(|core| core.shutdown.subscribe());
    let dialled = tokio::select! {
        biased;
        _ = async {
            if !*dial_stop.borrow() { let _ = dial_stop.changed().await; }
        } => Err(format!("[NetworkError] ws {url} client closed while connecting")),
        result = async {
            match tls_connector(validate_server_ssl) {
                Ok(connector) => match proxy.as_deref().filter(|p| !p.is_empty()) {
                    Some(p) => connect_via_proxy(url, headers, p, connector).await,
                    None => match upgrade_request(url, headers) {
                        Ok(req) => tokio_tungstenite::connect_async_tls_with_config(req, None, false, connector)
                            .await
                            .map(|(ws, _resp)| ws)
                            .map_err(|e| format!("[NetworkError] ws connect {url}: {e}")),
                        Err(e) => Err(e),
                    },
                },
                Err(e) => Err(e),
            }
        } => result,
    };
    let ws = match dialled {
        Ok(ws) => ws,
        Err(e) => {
            state.with_mut(|c| c.connecting = false);
            return Err(e);
        }
    };
    if state.is_closed() {
        return Err(format!("[NetworkError] ws {url} client closed while connecting"));
    }
    let (mut write, mut read) = ws.split();
    let writer = state.with_mut(|c| {
        if c.closed { return None; }
        let rx = c.pending_rx.take()?;
        c.last_pong_ms = now_ms();
        c.connected = true;
        c.connecting = false;
        c.tasks += 3;
        Some((rx, c.shutdown.subscribe()))
    });
    let (mut rx, mut writer_stop) = match writer {
        Some(writer) => writer,
        None => {
            let e = format!("[NetworkError] ws {url} slot has no writer channel");
            state.with_mut(|c| c.connecting = false);
            return Err(e);
        }
    };
    struct TransportTask(Arc<ClientState>);
    impl Drop for TransportTask {
        fn drop(&mut self) { self.0.with_mut(|core| core.tasks -= 1); }
    }
    // Writer task: drain the outgoing queue to the socket.
    let writer_state = state.clone();
    let writer_task = TransportTask(state.clone());
    tokio::spawn(async move {
        let _task = writer_task;
        loop {
            if *writer_stop.borrow() { break; }
            tokio::select! {
                biased;
                _ = writer_stop.changed() => break,
                msg = rx.recv() => {
                    let Some(msg) = msg else { break };
                    tokio::select! {
                        biased;
                        _ = writer_stop.changed() => break,
                        sent = write.send(msg) => if sent.is_err() { break; },
                    }
                }
            }
        }
        writer_state.with_mut(fail_core);
        // A peer that does not complete the close handshake must not retain
        // the task and the old connection generation indefinitely.
        let _ = tokio::time::timeout(std::time::Duration::from_secs(1), write.close()).await;
    });

    // Reader task: decode frames → incoming queue.
    let st = state.clone();
    let reader_task = TransportTask(state.clone());
    let mut reader_stop = state.with(|c| c.shutdown.subscribe());
    tokio::spawn(async move {
        let _task = reader_task;
        loop {
            if *reader_stop.borrow() { break; }
            let frame = tokio::select! {
                biased;
                _ = reader_stop.changed() => break,
                frame = read.next() => match frame { Some(frame) => frame, None => break },
            };
            match frame {
                Ok(Message::Text(t)) => {
                    let bytes = t.len();
                    if bytes > MAX_INCOMING_BYTES {
                        st.with_async(|c| fail_core_with_error(c, Value::from("[NetworkError] websocket text message exceeds buffer limit"))).await;
                        break;
                    }
                    if !st.push_incoming_frame(parse_text(&t), bytes).await { break; }
                }
                Ok(Message::Binary(b)) => {
                    let decoded = if decompress_binary { parse_binary(&b) }
                        else if b.len() <= MAX_INCOMING_BYTES { Ok((parse_raw_binary(&b), b.len())) }
                        else { Err("[NetworkError] websocket binary message exceeds buffer limit".into()) };
                    match decoded {
                        Ok((value, bytes)) => if !st.push_incoming_frame(value, bytes).await { break; },
                        Err(error) => {
                            st.with_async(move |c| fail_core_with_error(c, Value::from(error))).await;
                            break;
                        }
                    }
                }
                Ok(Message::Pong(_)) => st.on_pong(),
                // tungstenite answers Ping frames with Pong automatically.
                Ok(Message::Ping(_)) => {}
                Ok(Message::Close(_)) | Err(_) => break,
                _ => {}
            }
        }
        st.with_mut(fail_core);
    });

    // Keep-alive: an unsolicited Ping every 30s; the peer's Pong updates
    // last_pong. (Full miss-count RequestTimeout handling is a later refinement.)
    let st2 = state.clone();
    let heartbeat_task = TransportTask(state.clone());
    let mut heartbeat_stop = state.with(|c| c.shutdown.subscribe());
    tokio::spawn(async move {
        let _task = heartbeat_task;
        let mut iv = tokio::time::interval(std::time::Duration::from_secs(30));
        iv.tick().await; // first tick fires immediately; skip it
        loop {
            if *heartbeat_stop.borrow() { break; }
            tokio::select! {
                biased;
                _ = heartbeat_stop.changed() => break,
                _ = iv.tick() => {},
            }
            if st2.is_closed() {
                break;
            }
            if !st2.send_ping() {
                break;
            }
        }
    });

    Ok(state)
}

/// Live read of a client handle's `subscriptions` / `futures` field, straight
/// from the registry so a read after a write (upbit builds its subscribe frame
/// from subscriptions it just set) is coherent, not a stale embedded snapshot.
pub fn client_field_live(url: &str, field: &str) -> Value {
    match get_client(url) {
        Some(c) if field == "futures" => c.futures_value(),
        Some(c) => c.subscriptions_value(),
        None => Value::Map(indexmap::IndexMap::new()),
    }
}

/// Get-or-create the registry slot for `url` WITHOUT connecting the socket, so
/// `client.subscriptions` written before `watch()` connects still persist.
fn ensure_slot(url: &str) -> Arc<ClientState> {
    ensure_slot_with_key(url, url)
}

fn ensure_slot_with_key(key: &str, url: &str) -> Arc<ClientState> {
    ensure_slot_with_owner(key, url, 0)
}

fn ensure_slot_with_owner(key: &str, url: &str, scope: u64) -> Arc<ClientState> {
    let u = key.to_string();
    let endpoint = url.to_string();
    client_op(move |s| {
        // An existing identity always keeps addressing that connection,
        // including after close. A reconnect gets a new identity below.
        if let Some(c) = s.clients.get(&u) {
            return c.handle.clone();
        }
        if u.starts_with("client:") {
            panic!("[NetworkError] websocket connection generation is closed");
        }
        if let Some(key) = s.aliases.get(&u) {
            if let Some(c) = s.clients.get(key) {
                if !c.closed { return c.handle.clone(); }
            }
        }
        s.next_client = s.next_client.checked_add(1).expect("ccxt: websocket client counter exhausted");
        let identity = format!("client:{}", s.next_client);
        let (out_tx, out_rx) = mpsc::unbounded_channel::<Message>();
        let (gen_tx, gen_rx) = watch::channel(0u64);
        let (shutdown, _) = watch::channel(false);
        let (incoming_space, _) = watch::channel(0_u64);
        let handle = Arc::new(ClientState { url: endpoint, key: identity.clone(), gen_rx });
        s.aliases.insert(u.clone(), identity.clone());
        s.clients.insert(identity, ClientCore {
            handle: handle.clone(),
            alias: u,
            scope,
            outgoing: out_tx,
            pending_rx: Some(out_rx),
            connecting: false,
            incoming: VecDeque::new(),
            incoming_bytes: 0,
            incoming_space,
            rejections: HashMap::new(),
            subscriptions: HashMap::new(),
            futures: HashMap::new(),
            connected: false,
            closed: false,
            last_pong_ms: now_ms(),
            mock: false,
            mock_sent: Vec::new(),
            ws_test_completed: false,
            gen_tx,
            shutdown,
            tasks: 0,
        });
        handle
    })
}

/// Remove (and thereby disconnect) the client for `url`. The core stays owned by
/// the store so a handle still in flight keeps addressing its own state, but it
/// is marked closed and no longer handed out.
pub fn drop_client(url: &str) {
    let u = url.to_string();
    client_op(move |s| {
        let key = s.aliases.get(&u).unwrap_or(&u).clone();
        if let Some(c) = s.clients.get_mut(&key) {
            close_core(c);
        }
    });
}

// ── `Value`-handle bridge ────────────────────────────────────────────────────
//
// The transpiled `handle_message(&mut self, client: Value, message: Value)`
// receives a *client* as a `Value`. We model it as `Value::Map { "url": <url>,
// "subscriptions": <snapshot>, "futures": <snapshot> }`. The `Value` methods
// `resolve`/`reject`/`send`/… (in value.rs) extract `url` and route here.

// ── Static-WS-test mock transport (url-keyed façade over ClientState) ────────

/// `setupWsMockTransport(url)` — register a connected, socket-less client whose
/// sends are captured. Clears any prior state so each fixture starts fresh.
pub fn mock_setup(url: &str) {
    let c = ensure_slot(url);
    reset_mock(&c);
}

fn reset_mock(c: &ClientState) {
    c.with_mut(|core| {
        assert_eq!(core.tasks, 0, "cannot replace a live transport with a mock");
        for (_, future) in core.futures.drain() { future.cancel(); }
        core.rejections.clear();
        core.subscriptions.clear();
        core.mock = true;
        core.connected = true;
        core.mock_sent.clear();
        // Discard any messages left unconsumed by a prior test on the same URL
        // (e.g. a heartbeat a watchTrades drive loop returned past before
        // reading) so they don't leak an extra handler dispatch / sent frame.
        core.incoming.clear();
        core.incoming_bytes = 0;
        core.ws_test_completed = false;
    });
}
pub fn mock_inject(url: &str, msg: Value) {
    if let Some(c) = get_client(url) { c.mock_inject(msg); }
}
pub fn mock_sent_messages(url: &str) -> Value {
    match get_client(url) { Some(c) => c.mock_sent_value(), None => Value::Array(vec![]) }
}
pub fn mock_has_pending_futures(url: &str) -> bool {
    get_client(url).map(|c| c.has_pending_futures()).unwrap_or(false)
}
pub fn mock_has_queued_messages(url: &str) -> bool {
    get_client(url).map(|c| c.has_queued_messages()).unwrap_or(false)
}
pub fn mock_pop_message(url: &str) -> Option<Value> {
    get_client(url).and_then(|c| c.pop_queued_message())
}
pub fn mock_mark_completed(url: &str) {
    if let Some(c) = get_client(url) { c.mark_ws_test_completed(); }
}
pub fn mock_is_completed(url: &str) -> bool {
    get_client(url).map(|c| c.is_ws_test_completed()).unwrap_or(true)
}
pub fn mock_reject_futures(url: &str) {
    if let Some(c) = get_client(url) {
        c.reject_pending_futures(Value::Str(
            "[ExchangeError] static ws test: the injected messages did not resolve the watch future".to_string().into()));
    }
}

/// Build the client-handle `Value` passed to `handle_message`: the URL plus
/// live snapshots of `subscriptions` / `futures` (the fields venues read via
/// `get_value(&client, "subscriptions")`).
pub fn client_value(url: &str) -> Value {
    // Pre-register the slot so subscriptions written on this handle (before the
    // socket connects) persist and read back — upbit-style subscribe building.
    let c = ensure_slot(url);
    let mut m = indexmap::IndexMap::new();
    m.insert("url".to_string(), Value::Str(url.to_string().into()));
    m.insert("__ws_client_key".into(), Value::from(c.key.clone()));
    m.insert("subscriptions".to_string(), c.subscriptions_value());
    m.insert("futures".to_string(), c.futures_value());
    Value::Map(m)
}

pub(crate) fn client_value_scoped(scope: u64, url: &str) -> Value {
    let key = format!("{scope}:{url}");
    let client = ensure_slot_with_owner(&key, url, scope);
    let mut value = indexmap::IndexMap::new();
    value.insert("url".into(), Value::from(url));
    value.insert("__ws_client_key".into(), Value::from(client.key.clone()));
    value.insert("subscriptions".into(), client.subscriptions_value());
    value.insert("futures".into(), client.futures_value());
    Value::Map(value)
}

/// Resolve a client value to its instance-owned state. The endpoint is never
/// rewritten: the opaque routing key is only used inside the Rust runtime.
pub fn key_of(client: &Value) -> Option<String> {
    match client.as_map().and_then(|m| m.get("__ws_client_key")) {
        Some(Value::Str(key)) => Some(key.to_string()),
        _ => url_of(client),
    }
}

pub fn client_state(client: &Value) -> Option<Arc<ClientState>> {
    key_of(client).and_then(|key| get_client(&key))
}

pub fn mock_setup_handle(client: &Value) {
    let key = key_of(client).expect("ccxt: mock websocket client has no identity");
    let url = url_of(client).expect("ccxt: mock websocket client has no URL");
    let client = ensure_slot_with_key(&key, &url);
    reset_mock(&client);
}

/// Typed client handle for the ws drive loop.
///
/// The loop owns one per frame and hands it to the venue's `handle_message`;
/// venues read the four fields it exposes instead of `get_value` on a box.
/// Writes to `subscriptions`/`futures` reach the live client by tag.
#[allow(dead_code)]
#[derive(Clone)]
pub struct ClientHandle {
    /// `client.url` — `Value::Str` when the handle names a url, else `Null`.
    pub url: Value,
    /// `client.subscriptions`, exactly what `get_value` used to read.
    pub subscriptions: Value,
    /// `client.futures` (open single-flights on this client).
    pub futures: Value,
    /// `client.rejections`.
    pub rejections: Value,
    value: Value,
}

#[allow(dead_code)]
impl ClientHandle {
    pub fn from_value(value: Value) -> ClientHandle {
        let read = |k: &str| crate::get_value(&value, &Value::Str(k.to_string().into()));
        ClientHandle {
            url: read("url"),
            subscriptions: read("subscriptions"),
            futures: read("futures"),
            rejections: read("rejections"),
            value,
        }
    }

    pub fn url(&self) -> Option<String> {
        match &self.url { Value::Str(s) => Some(s.to_string()), _ => None }
    }

    /// The `Value` handle the untyped generated handlers take.
    pub fn as_value(&self) -> Value { self.value.clone() }

    pub fn resolve<'k>(&self, value: impl Into<Value>, hash: impl Into<Option<&'k str>>) -> Value { value_resolve(&self.value, value.into(), hash.into()) }
    pub fn reject<'k>(&self, err: impl Into<Value>, hash: impl Into<Option<&'k str>>) -> Value { value_reject(&self.value, err.into(), hash.into()) }
    pub fn send(&self, args: &[Value]) -> Value { value_send(&self.value, args) }
    pub fn reset(&self, error: Value) -> Value { value_reset(&self.value, error) }
    pub fn on_pong(&self) -> Value { value_on_pong(&self.value) }
    pub fn as_map(&self) -> Option<&indexmap::IndexMap<String, Value>> {
        self.value.as_map()
    }

    fn live_field(&self, field: &str) -> Value {
        if let Some(key) = key_of(&self.value) {
            return client_field_live(&key, field);
        }
        match field {
            "subscriptions" => self.subscriptions.clone(),
            "futures" => self.futures.clone(),
            _ => Value::Null,
        }
    }

    /// `delete client.subscriptions[key]`: drops the live client's entry and
    /// the handle's snapshot entry (what `remove(&mut subscriptions, key)` did).
    pub fn remove_subscription<'k>(&mut self, key: impl Into<Option<&'k str>>) {
        if let (Value::Dict(m), Some(k)) = (&mut self.subscriptions, key.into()) {
            crate::value::try_ws_subs_remove(m, k);
            Arc::make_mut(m).shift_remove(k);
        }
    }

    /// `client.subscriptions[key] = val`: writes the live client and the
    /// handle's snapshot (what `add_element_to_object(&mut subscriptions, ..)` did).
    /// ral-51s: the key is `impl ValueKey` (a boxed `&Value`, or a typed `&str` / `Option<&str>` boxed to the same key).
    pub fn add_subscription(&mut self, key: impl crate::value::ValueKey, val: Value) {
        key.with_key(|key| match (&mut self.subscriptions, key) {
            (Value::Dict(m), Value::Str(k)) => {
                crate::value::try_ws_subs_write(m, k, &val);
                Arc::make_mut(m).insert(k.to_string(), val);
            }
            (other, _) => crate::runtime::add_element_to_object(other, key, val),
        })
    }
    /// Read the current registry, including changes through another handle.
    pub fn has_subscription<'k>(&self, key: impl Into<Option<&'k str>>) -> bool { handle_has(&self.live_field("subscriptions"), key.into()) }
    /// `client.subscriptions[key]` (Null when absent).
    pub fn get_subscription<'k>(&self, key: impl Into<Option<&'k str>>) -> Value { handle_get(&self.live_field("subscriptions"), key.into()) }
    /// `Object.keys(client.subscriptions)` (internal tags filtered).
    pub fn subscription_keys(&self) -> Vec<Value> {
        crate::runtime::object_keys(&self.live_field("subscriptions")).as_array().cloned().unwrap_or_default()
    }
    /// `key in client.futures`, read live rather than from a stale snapshot.
    pub fn has_future<'k>(&self, key: impl Into<Option<&'k str>>) -> bool { handle_has(&self.live_field("futures"), key.into()) }
    /// `client.futures[key]` (Null when absent).
    pub fn get_future<'k>(&self, key: impl Into<Option<&'k str>>) -> Flight { Flight::from(&handle_get(&self.live_field("futures"), key.into())) }
    /// `Object.keys(client.futures)`.
    pub fn future_keys(&self) -> Vec<Value> {
        crate::runtime::object_keys(&self.live_field("futures")).as_array().cloned().unwrap_or_default()
    }
    pub fn future(&self, hash: impl Into<Value>) -> Flight {
        self.value.future(hash)
    }
    pub fn reusable_future(&self, hash: impl Into<Value>) -> Flight {
        self.value.reusable_future(hash)
    }
}

/// Open-or-join the single-flight for `hash` on `url`, creating the registry
/// slot if the client has not been dialed yet (venue `authenticate` parks its
/// flights on a never-dialed pseudo-url, because the real user-data url embeds
/// the credential the flight is fetching).
pub fn begin_flight(url: &str, hash: &str) -> bool {
    ensure_slot(url).flight_begin(hash)
}


/// The `Value` a `client.future ()` / `client.reusableFuture ()` call hands
/// back: enough to find the flight again (its client's url + the hash).
pub fn flight_handle(url: &str, hash: &str, led: bool) -> Value {
    let h = hash.to_owned();
    let future = get_client(url).and_then(|client| client.with(move |core|
        core.futures.get(&h).cloned()));
    Value::from(Flight { url: Some(url.to_string()), hash: Some(hash.to_string()), led, entry: false, future })
}

pub fn open_flight(client: &Value, hash: &str) -> Flight {
    let url = key_of(client);
    let Some(state) = client_state(client) else { return Flight::default() };
    let (future, led) = state.open_future(hash);
    Flight { url, hash: Some(hash.to_owned()), led, entry: false, future: Some(future) }
}

/// A single-flight handle: what `client.future ()` / `client.reusableFuture ()` open (`entry` false) and what a
/// `client.futures[hash]` read names (`entry` true). Await it with `ws_await_flight`; only an entry settles its
/// hash through `resolve` / `reject`. A handle without a url or a hash names no flight.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Flight {
    pub url: Option<String>,
    pub hash: Option<String>,
    pub led: bool,
    pub entry: bool,
    pub future: Option<SharedFuture<Value>>,
}

impl Flight {
    /// Settles through the same routing as the boxed handle (an entry settles its own hash).
    pub fn resolve<'k>(&self, value: impl Into<Value>, hash: impl Into<Option<&'k str>>) -> Value {
        value_resolve(&Value::from(self), value.into(), hash.into())
    }
    pub fn reject<'k>(&self, err: impl Into<Value>, hash: impl Into<Option<&'k str>>) -> Value {
        value_reject(&Value::from(self), err.into(), hash.into())
    }
}

/// The handle shape untyped code reads: `{url, __ws_flight_hash, __ws_flight_led}` or `{url, __ws_future_hash}`.
impl From<&Flight> for Value {
    fn from(f: &Flight) -> Value {
        let (url, hash) = match (f.url.as_deref(), f.hash.as_deref()) {
            (Some(u), Some(h)) => (u, h),
            (_, h) => return Value::from(h),
        };
        let mut m = indexmap::IndexMap::new();
        m.insert("url".to_string(), Value::from(url));
        if let Some(future) = &f.future {
            m.insert("__ws_future".into(), Value::Future(future.clone()));
        }
        if f.entry {
            m.insert("__ws_future_hash".to_string(), Value::from(hash));
        } else {
            m.insert("__ws_flight_hash".to_string(), Value::from(hash));
            m.insert("__ws_flight_led".to_string(), Value::Bool(f.led));
        }
        Value::Map(m)
    }
}

impl From<Flight> for Value {
    fn from(f: Flight) -> Value { Value::from(&f) }
}

impl From<&Value> for Flight {
    fn from(v: &Value) -> Flight {
        let led = matches!(crate::get_value(v, &Value::Str("__ws_flight_led".into())), Value::Bool(true));
        let entry = crate::get_value(v, &Value::Str("__ws_flight_hash".into())).is_null() && future_hash_of(v).is_some();
        let future = match v.as_map().and_then(|map| map.get("__ws_future")) {
            Some(Value::Future(future)) => Some(future.clone()),
            _ => None,
        };
        Flight { url: key_of(v), hash: flight_hash_of(v), led, entry, future }
    }
}

impl From<&Flight> for Flight {
    fn from(f: &Flight) -> Flight { f.clone() }
}

/// The hash a flight handle refers to. Accepts the `futures_value ()` handle
/// shape too, so `client.futures[hash]` entries can be awaited as well.
fn flight_hash_of(handle: &Value) -> Option<String> {
    for key in ["__ws_flight_hash", "__ws_future_hash"] {
        if let Value::Str(h) = crate::get_value(handle, &Value::Str(key.to_string().into())) {
            return Some(h.to_string());
        }
    }
    None
}

/// Await a flight handle — the port of TS's `await client.future (hash)` and
/// of the trailing `await future` a single-flight leader runs after settling.
///
/// Returns the resolved value; a rejected flight panics with the error, which
/// following the runtime's error convention. Cancellation remains distinct.
/// A handle that names no flight returns `Value::Null` rather than hanging.
pub async fn ws_await_flight(handle: impl Into<Flight>) -> Value {
    let handle: Flight = handle.into();
    let Some(future) = handle.future else { return Value::Null };
    outcome_value(future.wait().await.as_ref())
}

pub(crate) fn outcome_value(outcome: &Outcome<Value>) -> Value {
    match outcome {
        Outcome::Resolved(value) => value.clone(),
        Outcome::Rejected(error) => panic!("{}", crate::runtime::stringify_param(error)),
        Outcome::Cancelled => panic!("[CancelledError] websocket future was cancelled"),
    }
}

/// Extract the `url` from a client-handle `Value` (`Map{"url": ...}`).
pub fn url_of(client: &Value) -> Option<String> {
    match crate::get_value(client, &Value::Str("url".into())) {
        Value::Str(s) => Some(s.to_string()),
        _ => None,
    }
}

/// `k in client.subscriptions|futures` on the handle's snapshot (a non-string key is never present).
fn handle_has(map: &Value, key: Option<&str>) -> bool {
    matches!((map, key), (Value::Dict(m), Some(k)) if m.contains_key(k))
}

/// `client.subscriptions|futures[k]` on the handle's snapshot (Null when absent).
fn handle_get(map: &Value, key: Option<&str>) -> Value {
    match key {
        Some(k) => crate::get_value(map, &Value::from(k)),
        None => Value::Null,
    }
}

/// `client.resolve(value, messageHash)` routed by URL. Returns `value`.
pub fn value_resolve(client: &Value, value: Value, hash: Option<&str>) -> Value {
    if let Some(Value::Future(future)) = client.as_map().and_then(|map| map.get("__ws_future")) {
        future.resolve(value.clone());
        return value;
    }
    // `client.futures[hash].resolve(value)` — the future handle carries its own
    // hash, so there is no second arg. Resolve that hash.
    if let Some(hash) = future_hash_of(client) {
        if let Some(url) = key_of(client) {
            if let Some(c) = get_client(&url) { c.resolve(&hash, value.clone()); }
        }
        return value;
    }
    if let (Some(url), Some(hash)) = (key_of(client), hash) {
        if let Some(c) = get_client(&url) {
            c.resolve(hash, value.clone());
        }
    }
    value
}

/// Extract the hash a future handle (`client.futures[hash]`) resolves/rejects.
fn future_hash_of(client: &Value) -> Option<String> {
    match crate::get_value(client, &Value::Str("__ws_future_hash".into())) {
        Value::Str(s) => Some(s.to_string()),
        _ => None,
    }
}

/// `client.reject(error, messageHash)` routed by URL.
pub fn value_reject(client: &Value, err: Value, hash: Option<&str>) -> Value {
    if let Some(Value::Future(future)) = client.as_map().and_then(|map| map.get("__ws_future")) {
        future.reject(err.clone());
        return err;
    }
    // `client.futures[hash].reject(error)` — future handle carries its own hash.
    if let Some(hash) = future_hash_of(client) {
        if let Some(url) = key_of(client) {
            if let Some(c) = get_client(&url) { c.reject(&hash, err.clone()); }
        }
        return err;
    }
    if let Some(url) = key_of(client) {
        if let Some(c) = get_client(&url) {
            match hash {
                Some(hash) => c.reject(hash, err.clone()),
                // reject with no hash → reject every pending future.
                None => c.reject_pending_futures(err.clone()),
            }
        }
    }
    err
}

/// `client.send(message)` routed by URL. Serialises non-string payloads to JSON.
pub fn value_send(client: &Value, args: &[Value]) -> Value {
    if let Some(url) = key_of(client) {
        if let Some(c) = get_client(&url) {
            let payload = match args.get(0) {
                Some(Value::Str(s)) => s.to_string(),
                Some(v) => v.to_json().to_string(),
                None => String::new().into(),
            };
            c.send_text(payload);
        }
    }
    Value::Null
}

/// `client.reset(...)` routed by URL. An arg-less `client.reset()` reaches
/// here with `Value::Null` — there is no error to deliver, so fall back to
/// the internal wipe rather than rejecting every waiter with a null error.
pub fn value_reset(client: &Value, error: Value) -> Value {
    if let Some(url) = key_of(client) {
        if let Some(c) = get_client(&url) {
            c.reset_with_error(normalize_reset_error(error));
        }
    }
    Value::Null
}

fn normalize_reset_error(error: Value) -> Value {
    if let Value::Str(text) = &error {
        if let Some((kind, _)) = text.strip_prefix('[').and_then(|text| text.split_once("] ")) {
            if crate::ExchangeError::new(kind, "").is("BaseError") { return error; }
        }
    }
    // Python accepts exceptions, but also normalizes raw wire payloads. Never
    // let formatting one malformed payload interrupt the rejection broadcast.
    let message = match &error {
        Value::Null => "None".to_owned(),
        Value::Bool(true) => "True".to_owned(),
        Value::Bool(false) => "False".to_owned(),
        Value::Dict(_) | Value::Arr(_) => std::panic::catch_unwind(
            std::panic::AssertUnwindSafe(|| error.to_json().to_string()))
                .unwrap_or_else(|_| format!("{error}")),
        _ => crate::runtime::stringify_param(&error),
    };
    Value::from(format!("[NetworkError] {message}"))
}

/// `client.on_pong(...)` routed by URL.
pub fn value_on_pong(client: &Value) -> Value {
    if let Some(url) = key_of(client) {
        if let Some(c) = get_client(&url) {
            c.on_pong();
        }
    }
    Value::Null
}

#[cfg(test)]
mod tests {
    use super::*;

    // ral-51s: a typed `&str` / `Option<&str>` key writes the same entry the boxed `&Value` key wrote
    #[test]
    fn add_subscription_str_key_matches_the_boxed_key() {
        let mut boxed = ClientHandle::from_value(Value::Null);
        boxed.subscriptions = Value::Map(Default::default());
        let mut typed = ClientHandle::from_value(Value::Null);
        typed.subscriptions = Value::Map(Default::default());
        let key = String::from("unsubscribe:7");
        boxed.add_subscription(&Value::from(key.as_str()), Value::Bool(true));
        typed.add_subscription(key.as_str(), Value::Bool(true));
        assert_eq!(boxed.subscriptions, typed.subscriptions);
        assert!(typed.has_subscription(key.as_str()));
        boxed.add_subscription(&Value::Null, Value::Int(1));
        typed.add_subscription(None::<&str>, Value::Int(1));
        assert_eq!(boxed.subscriptions, typed.subscriptions);
    }
    use tokio_tungstenite::tungstenite::Message as WsMessage;

    // A minimal mock exchange WS server: accepts one connection, waits for a
    // subscribe frame, then streams a few JSON "ticker" messages. Proves the
    // full connect → send(subscribe) → receive → parse → resolve round-trip
    // without touching a live venue.
    async fn spawn_mock_server() -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            if let Ok((stream, _)) = listener.accept().await {
                let mut ws = tokio_tungstenite::accept_async(stream).await.unwrap();
                // Wait for the client's subscribe frame.
                if let Some(Ok(WsMessage::Text(sub))) = ws.next().await {
                    assert!(sub.contains("subscribe"), "expected subscribe, got {sub}");
                }
                // Stream three ticker updates.
                for px in ["100.5", "101.0", "101.5"] {
                    let msg = format!("{{\"channel\":\"ticker\",\"symbol\":\"BTC/USDT\",\"last\":\"{px}\"}}");
                    ws.send(WsMessage::Text(msg)).await.unwrap();
                }
                // Give the client time to drain before closing.
                tokio::time::sleep(std::time::Duration::from_millis(50)).await;
                let _ = ws.close(None).await;
            }
        });
        format!("ws://{addr}")
    }

    // The transpiled `client.reset(error)` path (`value_reset` →
    // `reset_with_error`): a pending watch hash must observe the error (not
    // hang), a delivered-but-not-taken value must survive the reset, and an
    // an explicit null error is normalized, not silently swallowed.
    #[test]
    fn value_reset_rejects_pending_futures() {
        let url = "ws://reset-with-error.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        let futures = client.note_futures(&["pending".to_string(), "delivered".to_string()]);
        client.resolve("delivered", Value::Str("payload".into()));

        let handle = client_value(url);
        let error = Value::Str("[InvalidNonce] gap detected".into());
        value_reset(&handle, error.clone());

        // The pending waiter fails fast with the reset error…
        assert_eq!(
            futures[0].outcome().as_deref(),
            Some(&Outcome::Rejected(error))
        );
        // …while the already-delivered value still reaches its waiter.
        assert_eq!(
            futures[1].outcome().as_deref(),
            Some(&Outcome::Resolved(Value::Str("payload".into())))
        );
        assert!(!client.has_pending_futures());

        // Python reset(None) normalizes the payload into a NetworkError.
        let pending2 = client.note_futures(&["pending2".to_string()]);
        value_reset(&handle, Value::Null);
        assert_eq!(pending2[0].outcome().as_deref(),
            Some(&Outcome::Rejected(Value::from("[NetworkError] None"))));
        assert!(!client.has_pending_futures());

        drop_client(url);
    }

    #[tokio::test]
    async fn upgrade_request_carries_option_headers() {
        use tokio_tungstenite::tungstenite::handshake::server::{Request, Response};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let (tx, rx) = tokio::sync::oneshot::channel::<Option<String>>();
        tokio::spawn(async move {
            if let Ok((stream, _)) = listener.accept().await {
                let mut seen = None;
                let callback = |req: &Request, resp: Response| {
                    seen = req.headers().get("X-Gate-Size-Decimal").map(|v| v.to_str().unwrap().to_string());
                    Ok(resp)
                };
                let ws = tokio_tungstenite::accept_hdr_async(stream, callback).await.unwrap();
                let _ = tx.send(seen);
                drop(ws);
            }
        });
        let url = format!("ws://{addr}");
        let headers = vec![("X-Gate-Size-Decimal".to_string(), "1".to_string())];
        ensure_client_with_headers(&url, &headers, None, true).await.expect("connect");
        assert_eq!(rx.await.unwrap().as_deref(), Some("1"));
        drop_client(&url);
    }

    #[tokio::test]
    async fn transport_roundtrip() {
        let url = spawn_mock_server().await;
        let client = ensure_client(&url, None, true).await.expect("connect");

        // Send a subscribe frame once (idempotent per hash).
        assert!(client.subscribe_once("ticker:BTC/USDT", Value::Null));
        assert!(!client.subscribe_once("ticker:BTC/USDT", Value::Null));
        assert!(client.send_text("{\"op\":\"subscribe\",\"channel\":\"ticker\"}".to_string()));

        // Drive: pull each inbound message, mimic handle_message resolving the
        // "ticker" hash, and collect the resolved values.
        let mut lasts = Vec::new();
        while lasts.len() < 3 {
            let future = client.note_futures(&["ticker".to_string()]).remove(0);
            let msg = client.next_message().await.expect("message before close");
            let last = crate::get_value(&msg, &Value::Str("last".into()));
            if let Value::Str(s) = &last {
                client.resolve("ticker", Value::Str(s.clone()));
            }
            if let Some(Outcome::Resolved(Value::Str(v))) = future.outcome().as_deref() {
                lasts.push(v.clone());
            }
        }
        assert_eq!(lasts, vec!["100.5", "101.0", "101.5"]);

        // Field snapshots the transpiled code reads off the client handle.
        let subs = client.subscriptions_value();
        assert!(crate::runtime::is_true(&crate::get_value(
            &subs,
            &Value::Str("ticker:BTC/USDT".into())
        )));

        drop_client(&url);
    }

    // A minimal Core whose `handle_message` resolves the "ticker" hash with the
    // inbound message's `last` field — exactly what a real venue's
    // handle_message does. Lets us drive the *actual* `watch()` runtime end to
    // end (connect → subscribe → frame → dispatch_to_derived("handle_message")
    // → resolve → return) against the mock server, independent of venue quirks.
    struct TestWsCore {
        exchange: crate::exchange::Exchange,
    }
    impl std::ops::Deref for TestWsCore {
        type Target = crate::exchange::Exchange;
        fn deref(&self) -> &Self::Target {
            &self.exchange
        }
    }
    impl std::ops::DerefMut for TestWsCore {
        fn deref_mut(&mut self) -> &mut Self::Target {
            &mut self.exchange
        }
    }
    impl crate::exchange::DerivedExchange for TestWsCore {}
    impl crate::exchange_generated::ExchangeBase for TestWsCore {
        fn call_dynamic<'a>(
            &'a mut self,
            method: &'a str,
            args: Vec<Value>,
        ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Value> + Send + 'a>> {
            Box::pin(async move {
                match method {
                    "handle_message" => {
                        let client = args.get(0).cloned().unwrap_or(Value::Null);
                        let message = args.get(1).cloned().unwrap_or(Value::Null);
                        let last = crate::get_value(&message, &Value::Str("last".into()));
                        // `client.resolve(value, messageHash)` — routes to the registry.
                        client.resolve(last, "ticker");
                        Value::Null
                    }
                    _ => self.call_dynamic_base(method, args).await,
                }
            })
        }
    }

    #[tokio::test]
    async fn watch_drive_loop_end_to_end() {
        use crate::exchange::ExchangeRuntime;
        let url = spawn_mock_server().await;
        let mut core = TestWsCore {
            exchange: crate::exchange::Exchange::new(None),
        };
        // Drive the real base `watch()`: connect, send subscribe, read frames,
        // dispatch each to handle_message, return once "ticker" resolves.
        let result = ExchangeRuntime::watch(
            &mut core,
            url.as_str(),
            "ticker",
            Value::Str("{\"op\":\"subscribe\",\"channel\":\"ticker\"}".into()),
            "ticker",
            Value::Null,
        )
        .await;
        // First streamed ticker.
        assert_eq!(result, Value::Str("100.5".into()));
        drop_client(&url);
    }

    // ── single-flight (client.future / client.reusableFuture) ───────────────
    //
    // The venue `authenticate` idiom: the first caller leads and fetches the
    // credential, concurrent callers join the flight and wake when it settles.
    // Regression cover for the port's original no-op `future()` stub, where
    // every caller led and nobody waited.

    #[tokio::test]
    async fn flight_elects_one_leader_and_registers_it() {
        let url = "flight-test-election";
        let c = ensure_slot(url);
        assert!(c.flight_begin("authenticate:future"), "first caller leads");
        assert!(!c.flight_begin("authenticate:future"), "second caller follows");
        // The follower's `messageHash in client.futures` test must see it.
        assert!(in_op_futures(&c, "authenticate:future"));
        drop_client(url);
    }

    #[tokio::test]
    async fn flight_settle_wakes_waiters_and_reopens() {
        let url = "flight-test-settle";
        let c = ensure_slot(url);
        assert!(c.flight_begin("auth"));
        let future = flight_handle(url, "auth", false);
        // Every waiter observes the value — settling must not consume it.
        c.resolve("auth", Value::Str("listen-key".into()));
        assert_eq!(
            ws_await_flight(&future).await,
            Value::Str("listen-key".into())
        );
        assert_eq!(
            ws_await_flight(&future).await,
            Value::Str("listen-key".into())
        );
        // Settled ⇒ cleared from `futures`, so the next cycle re-leads rather
        // than parking every caller on the follower branch forever.
        assert!(!in_op_futures(&c, "auth"));
        assert!(c.flight_begin("auth"), "a settled flight re-elects");
        drop_client(url);
    }

    #[tokio::test]
    async fn flight_follower_waits_for_the_leader() {
        let url = "flight-test-wait";
        let c = ensure_slot(url);
        assert!(c.flight_begin("auth"));
        let settler = {
            let c = c.clone();
            tokio::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_millis(60)).await;
                c.resolve("auth", Value::Str("late".into()));
            })
        };
        let started = std::time::Instant::now();
        let got = ws_await_flight(&flight_handle(url, "auth", false)).await;
        assert_eq!(got, Value::Str("late".into()));
        assert!(started.elapsed() >= std::time::Duration::from_millis(50), "waited for the leader");
        settler.await.unwrap();
        drop_client(url);
    }

    #[tokio::test]
    async fn leaders_wait_and_old_generations_keep_their_outcome() {
        let url = "flight-test-leader";
        let c = ensure_slot(url);
        let led = c.flight_begin("authenticated");
        assert!(led);
        let first = flight_handle(url, "authenticated", led);
        let mut wait = Box::pin(ws_await_flight(&first));
        assert!(futures::poll!(&mut wait).is_pending());
        c.resolve("authenticated", Value::Bool(true));
        assert_eq!(wait.await, Value::Bool(true));
        let led2 = c.flight_begin("authenticated");
        let second = flight_handle(url, "authenticated", led2);
        let mut next_wait = Box::pin(ws_await_flight(&second));
        assert!(futures::poll!(&mut next_wait).is_pending(), "new generation is pending");
        assert_eq!(ws_await_flight(&first).await, Value::Bool(true), "old handle retains its own result");
        c.resolve("authenticated", Value::Bool(false));
        assert_eq!(next_wait.await, Value::Bool(false));
        drop_client(url);
    }

    #[tokio::test]
    async fn flight_handle_without_a_flight_returns_null() {
        // Never-opened flight: return rather than hang, the value the caller
        // wanted is already in the venue's own cache.
        let url = "flight-test-missing";
        ensure_slot(url);
        assert_eq!(ws_await_flight(&flight_handle(url, "nope", false)).await, Value::Null);
        drop_client(url);
    }

    /// The transpiled follower test, `messageHash in client.futures`.
    fn in_op_futures(c: &Arc<ClientState>, hash: &str) -> bool {
        !matches!(
            crate::get_value(&c.futures_value(), &Value::Str(hash.to_string().into())),
            Value::Null
        )
    }

    #[tokio::test]
    async fn parse_helpers() {
        // JSON text → dict; non-JSON → Value::Str.
        assert!(matches!(parse_text("{\"a\":1}"), Value::Dict(_)));
        assert_eq!(parse_text("pong"), Value::Str("pong".into()));
        // gzip binary → parsed JSON.
        use std::io::Write;
        let mut e = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        e.write_all(b"{\"x\":true}").unwrap();
        let gz = e.finish().unwrap();
        assert!(matches!(parse_binary(&gz).unwrap().0, Value::Dict(_)));
    }

    #[test]
    fn raw_binary_frames_stay_bytes() {
        // an SBE heartbeat header is all small integers, so the frame is valid
        // utf-8, it must still reach the exchange as bytes with decompressBinary off
        let frame: Vec<u8> = vec![0x10, 0x00, 0x28, 0x00, 0x01, 0x00, 0x02, 0x00, 0x41, 0x42, 0x43, 0x01];
        assert!(std::str::from_utf8(&frame).is_ok());
        assert_eq!(parse_raw_binary(&frame), crate::exchange_stubs::bytes_to_value(&frame));
        // json over the binary opcode is still parsed
        assert!(matches!(parse_raw_binary(b"{\"x\":true}"), Value::Dict(_)));
    }
}
