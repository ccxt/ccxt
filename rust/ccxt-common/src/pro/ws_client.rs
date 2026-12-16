//! WebSocket transport for the pro (`watch*`) API.
//!
//! This is the Rust port of the runtime side of `ts/src/base/ws/{Client,WsClient}.ts`.
//! The transpiled `pro/<id>.rs` exchanges call — via the base `watch()` /
//! `watch_multiple()` — into a *client* object keyed by URL that:
//!   * owns the live `tokio-tungstenite` connection (one per URL),
//!   * exposes `resolve` / `reject` / `future` / `send` so the venue's
//!     `handle_message` can push parsed data back to the awaiting `watch`,
//!   * tracks `subscriptions` (so a subscribe frame is sent once per hash),
//!   * runs ping/pong keep-alive.
//!
//! Ownership model (why this is a global registry, not a field on `Exchange`):
//! the base `watch()` borrows `&mut self` to drive `handle_message`, which
//! itself needs the client. Keeping the connection + futures in a process-wide
//! registry keyed by URL keeps it disjoint from the `&mut Exchange` borrow, so
//! the drive loop can read the next frame and call `handle_message` without
//! aliasing. Each client owns its own `std::sync::Mutex<ClientCore>` (never
//! held across `.await`) and its own unbounded inbound raw-frame channel; the
//! global `RwLock` registry is touched only for slot lookup/insert/drop (and
//! bypassed on the hot path via a thread-local `Weak` cache).

#![allow(dead_code)]

use std::cell::RefCell;
use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, LazyLock, Mutex, OnceLock, RwLock, Weak};

use futures::{SinkExt, StreamExt};
use tokio::sync::{mpsc, Notify, watch};
use tokio_tungstenite::tungstenite::Message;

use crate::Value;
use crate::value::{Dict, List};
use crate::pro::cache::OhlcvTick;

static WS_DEBUG_LIMIT: OnceLock<Option<usize>> = OnceLock::new();

/// Cached `CCXT_WS_DEBUG` truncation limit (`None` when unset).
#[inline]
pub fn ws_debug_limit() -> Option<usize> {
    *WS_DEBUG_LIMIT.get_or_init(|| {
        std::env::var("CCXT_WS_DEBUG")
            .ok()
            .map(|v| v.parse::<usize>().ok().filter(|n| *n > 1).unwrap_or(220))
    })
}

/// Cached `CCXT_WS_DEBUG` enabled check.
#[inline]
pub fn ws_debug_enabled() -> bool {
    ws_debug_limit().is_some()
}

/// Unparsed inbound WebSocket frame sent from the reader task straight to the
/// drive loop so JSON parsing / binary decompression stays off the socket reader.
#[derive(Debug)]
pub enum RawInboundFrame {
    Text(String),
    Binary(Vec<u8>),
    #[cfg(test)]
    Value(Value),
}

impl RawInboundFrame {
    #[inline]
    pub fn decode(self, decompress_binary: bool) -> Value {
        match self {
            RawInboundFrame::Text(t) => parse_text(&t),
            RawInboundFrame::Binary(b) => {
                if decompress_binary {
                    parse_binary(&b)
                } else {
                    parse_raw_binary(&b)
                }
            }
            #[cfg(test)]
            RawInboundFrame::Value(v) => v,
        }
    }
}

/// Per-connection client state shared behind `Arc<ClientState>`.
pub struct ClientState {
    pub url: String,
    url_arc: Arc<str>,
    /// Per-client mutable state. NEVER held across `.await`.
    core: Mutex<ClientCore>,
    /// Direct unbounded channel of raw inbound frames from the socket reader.
    inbound_rx: tokio::sync::Mutex<mpsc::UnboundedReceiver<RawInboundFrame>>,
    /// Count of raw frames currently buffered in `inbound_rx` (lock-free empty check).
    inbound_queued: AtomicUsize,
    /// Bumped on observable waiter state changes (mock frames, flights, dial).
    gen_rx: watch::Receiver<u64>,
    /// Wakes the socket reader task when `drop_client` closes the slot locally.
    close_notify: Notify,
    /// Monotonic generation bumped under `core` whenever `subscriptions` or `futures` changes.
    snapshots_gen: AtomicU64,
    /// True while any resolved/rejection store is non-empty (lock-free `take_settled_as` fast path).
    has_settled: AtomicBool,
    connected: AtomicBool,
    closed: AtomicBool,
    mock: AtomicBool,
    decompress_binary: AtomicBool,
}

/// Per-connection mutable state guarded by `ClientState.core`.
struct ClientCore {
    /// Frames queued for the writer task → socket (`None` after close).
    outgoing: Option<mpsc::UnboundedSender<Message>>,
    /// Receiver half handed to the writer task when the socket connects (a slot
    /// is pre-registered before connecting so `client.subscriptions` writes
    /// persist — upbit builds its subscribe frame before the socket is up).
    pending_rx: Option<mpsc::UnboundedReceiver<Message>>,
    /// Sole sender half for `ClientState.inbound_rx`, handed to the reader task
    /// on connect (or dropped on `drop_client` if never connected).
    pending_in_tx: Option<mpsc::UnboundedSender<RawInboundFrame>>,
    /// Set while one caller is inside `ensure_client`'s dial for this url; the
    /// lock decides the winner, so concurrent callers never open two sockets.
    connecting: bool,
    /// Preloaded/injected mock inbound messages (`mock == true` only).
    mock_incoming: VecDeque<Value>,
    /// Single-entry hot slot for `resolved` (avoids HashMap hashing on single-hash streams).
    /// Always disjoint from `resolved`: populated only while `resolved` is empty.
    hot_resolved_key: String,
    hot_resolved_val: Option<Value>,
    /// messageHash → resolved value (set by `handle_message` via `resolve`).
    resolved: HashMap<String, Value>,
    /// messageHash → typed OHLCV value (set via `resolve_ohlcv`).
    resolved_ohlcv: HashMap<String, OhlcvTick>,
    /// messageHash → typed List value (set via `resolve_list`).
    resolved_list: HashMap<String, List>,
    /// messageHash → typed Dict value (set via `resolve_dict`).
    resolved_dict: HashMap<String, Dict>,
    /// messageHash → error (set by `reject`; delivered before/instead of value).
    rejections: HashMap<String, Value>,
    /// subscribeHash → subscription object (TS `client.subscriptions[hash]`).
    /// A subscribe frame is sent only the first time a hash is inserted.
    subscriptions: HashMap<String, Value>,
    /// Cached live `subscriptions` dict snapshot (invalidated on mutation).
    subscriptions_cache: Option<Dict>,
    /// messageHashes some `watch` call is currently waiting on. Mirrors TS
    /// `client.futures` (read by a few venues' `handle_message`).
    futures: HashSet<String>,
    /// Cached live `futures` map snapshot (invalidated on mutation).
    futures_cache: Option<Value>,
    /// Cached live `client_value` map snapshot (invalidated with subscriptions/futures).
    client_value_cache: Option<Value>,
    /// Monotonic generation mirrored into `ClientState.snapshots_gen`.
    snapshots_gen: u64,
    /// Single-hash fast path for `prepare_watch_and_handle` (cleared on future/subscription removal).
    last_watched_hash: Option<String>,
    /// In-flight single-flight slots keyed by messageHash — the registry behind
    /// TS's `client.future ()` / `client.reusableFuture ()` leader election
    /// (binance/bybit/kucoin/... `authenticate`). Separate from `resolved`
    /// because a flight has *many* waiters (all of whom must observe the
    /// settled value, not consume it) and because settling one must also clear
    /// its `futures` entry so the NEXT cycle can elect a fresh leader.
    flights: HashMap<String, FlightSlot>,
    connected: bool,
    closed: bool,
    last_pong_ms: i64,
    keep_alive_ms: Option<i64>,
    /// Static-WS-test mock transport. When `mock` is set, `send_text` records the
    /// (JSON-parsed) outgoing frame into `mock_sent` instead of relying on a
    /// socket, and no real connection is ever opened. `ws_test_completed` is the
    /// watch side's done-flag the frame injector's rejection loop polls.
    mock: bool,
    mock_sent: Vec<Value>,
    ws_test_completed: bool,
    /// Wakeup channel for this client's waiters (mock `next_message`,
    /// `ws_await_flight`, `ensure_client` joiners).
    gen_tx: watch::Sender<u64>,
}

/// A watch result type: picks which resolved store a drive loop reads.
pub trait Settled: Default + Send + 'static {
    fn take_from(
        hot_key: &str,
        hot_val: &mut Option<Value>,
        values: &mut HashMap<String, Value>,
        ohlcv: &mut HashMap<String, OhlcvTick>,
        lists: &mut HashMap<String, List>,
        dicts: &mut HashMap<String, Dict>,
        hash: &str,
    ) -> Option<Self>;
}
impl Settled for Value {
    #[inline]
    fn take_from(
        hot_key: &str,
        hot_val: &mut Option<Value>,
        values: &mut HashMap<String, Value>,
        _: &mut HashMap<String, OhlcvTick>,
        _: &mut HashMap<String, List>,
        dicts: &mut HashMap<String, Dict>,
        hash: &str,
    ) -> Option<Value> {
        if hot_val.is_some() && hot_key == hash {
            return hot_val.take();
        }
        values.remove(hash).or_else(|| dicts.remove(hash).map(Value::Dict))
    }
}
impl Settled for OhlcvTick {
    #[inline]
    fn take_from(
        _: &str,
        _: &mut Option<Value>,
        _: &mut HashMap<String, Value>,
        ohlcv: &mut HashMap<String, OhlcvTick>,
        _: &mut HashMap<String, List>,
        _: &mut HashMap<String, Dict>,
        hash: &str,
    ) -> Option<OhlcvTick> { ohlcv.remove(hash) }
}
impl Settled for List {
    #[inline]
    fn take_from(
        _: &str,
        _: &mut Option<Value>,
        _: &mut HashMap<String, Value>,
        _: &mut HashMap<String, OhlcvTick>,
        lists: &mut HashMap<String, List>,
        _: &mut HashMap<String, Dict>,
        hash: &str,
    ) -> Option<List> { lists.remove(hash) }
}
impl Settled for Dict {
    #[inline]
    fn take_from(
        hot_key: &str,
        hot_val: &mut Option<Value>,
        values: &mut HashMap<String, Value>,
        _: &mut HashMap<String, OhlcvTick>,
        _: &mut HashMap<String, List>,
        dicts: &mut HashMap<String, Dict>,
        hash: &str,
    ) -> Option<Dict> {
        if let Some(d) = dicts.remove(hash) { return Some(d); }
        if hot_val.is_some() && hot_key == hash {
            return hot_val.take().map(|v| if let Value::Dict(d) = v { d } else { Dict::default() });
        }
        values.remove(hash).map(|v| if let Value::Dict(d) = v { d } else { Dict::default() })
    }
}

/// One single-flight slot. `settled` stays populated after the flight closes so
/// waiters that poll late still observe the result, and so a caller that
/// re-awaits a hash nobody is working on any more gets the last value instead
/// of blocking (TS's already-resolved Future). `open` is what a concurrent
/// caller joins.
#[derive(Clone)]
struct FlightSlot {
    open: bool,
    settled: Option<Result<Value, Value>>,
}

/// Process-wide URL → live client registry. Touched only for slot
/// lookup/insert/drop; never held simultaneously with any per-client lock.
static WS_CLIENTS: LazyLock<RwLock<HashMap<String, Arc<ClientState>>>> =
    LazyLock::new(|| RwLock::new(HashMap::new()));

// Single-entry thread-local cache holding the weak client ref and its last
// observed snapshot generation + Arc snapshots so per-frame `ClientHandle::from_value`
// skips BOTH the global `RwLock` and the per-client `Mutex` when unchanged.
// Sound because `closed` flips monotonically `false -> true` before removal
// or replacement in `WS_CLIENTS`, and `snapshots_gen` is bumped under `core`.
struct ThreadCachedClient {
    client: Weak<ClientState>,
    snap_gen: u64,
    subscriptions: Dict,
    futures: Value,
}

thread_local! {
    static LAST_CLIENT: RefCell<Option<ThreadCachedClient>> = const { RefCell::new(None) };
}

#[inline]
fn cache_last_client(client: &Arc<ClientState>) {
    LAST_CLIENT.with(|cell| {
        let mut slot = cell.borrow_mut();
        if let Some(entry) = slot.as_ref() {
            if entry.client.upgrade().is_some_and(|c| Arc::ptr_eq(&c, client)) {
                return;
            }
        }
        *slot = Some(ThreadCachedClient {
            client: Arc::downgrade(client),
            snap_gen: 0,
            subscriptions: Dict::default(),
            futures: Value::Null,
        });
    });
}

#[inline]
fn cache_last_client_snapshots(client: &Arc<ClientState>, snap_gen: u64, subscriptions: &Dict, futures: &Value) {
    LAST_CLIENT.with(|cell| {
        *cell.borrow_mut() = Some(ThreadCachedClient {
            client: Arc::downgrade(client),
            snap_gen,
            subscriptions: Arc::clone(subscriptions),
            futures: futures.clone(),
        });
    });
}

/// Who dials a slot's socket: the per-client mutex elects exactly one caller.
enum ConnectClaim {
    Connected,
    Wait,
    Claimed,
    Closed,
}

/// Wake this client's waiters. The generation is what `watch::Receiver::changed`
/// compares, so a waiter that armed before the change still sees it.
#[inline]
fn bump(c: &mut ClientCore) {
    let next = *c.gen_tx.borrow() + 1;
    let _ = c.gen_tx.send(next);
}

/// Settle an open single-flight and clear its `futures` entry, so the next
/// cycle elects a fresh leader. Returns `(settled, futures_changed)`.
fn core_flight_settle(c: &mut ClientCore, hash: &str, res: Result<Value, Value>) -> (bool, bool) {
    match c.flights.get_mut(hash) {
        Some(slot) if slot.open => {
            slot.open = false;
            slot.settled = Some(res);
        }
        _ => return (false, false),
    }
    let futures_changed = c.futures.remove(hash);
    (true, futures_changed)
}

/// Build (or return cached) live `subscriptions` snapshot dict for `url`.
fn cached_subscriptions_dict(url: &str, c: &mut ClientCore) -> Dict {
    if let Some(ref cached) = c.subscriptions_cache {
        return Arc::clone(cached);
    }
    let mut m = indexmap::IndexMap::with_capacity(c.subscriptions.len() + 1);
    m.insert("__ws_subs_url".to_string(), Value::Str(url.to_string().into()));
    for (h, sub) in c.subscriptions.iter() {
        // Tag each subscription DICT with a back-reference so a field write
        // on it (`subscription['receivedSnapshot'] = true`) persists to this
        // live client — venues mutate a subscription retrieved from
        // client.subscriptions and rely on JS object identity.
        let tagged = match sub {
            Value::Dict(d) => {
                let mut inner = (**d).clone();
                inner.insert(
                    "__ws_sub_ref".to_string(),
                    Value::Str(format!("{}\u{1}{}", url, h).into()),
                );
                Value::Dict(Arc::new(inner))
            }
            other => other.clone(),
        };
        m.insert(h.clone(), tagged);
    }
    let dict = Arc::new(m);
    c.subscriptions_cache = Some(Arc::clone(&dict));
    dict
}

/// Build (or return cached) live `futures` snapshot map for `url`.
fn cached_futures_value(url: &str, c: &mut ClientCore) -> Value {
    if let Some(ref cached) = c.futures_cache {
        return cached.clone();
    }
    let mut m = indexmap::IndexMap::with_capacity(c.futures.len());
    for h in c.futures.iter() {
        // Each entry is a future *handle* carrying the url + its own hash, so
        // transpiled `client.futures[hash].resolve(x)` (bitget/cryptocom auth)
        // routes back to this client — see Flight::resolve / Flight::reject.
        let mut fh = indexmap::IndexMap::with_capacity(2);
        fh.insert("url".to_string(), Value::Str(url.to_string().into()));
        fh.insert("__ws_future_hash".to_string(), Value::Str(h.clone().into()));
        m.insert(h.clone(), Value::Map(fh));
    }
    let val = Value::Map(m);
    c.futures_cache = Some(val.clone());
    val
}

/// Build (or return cached) `(subscriptions, futures, client_value)` tuple.
fn cached_client_parts(url: &str, c: &mut ClientCore) -> (Dict, Value, Value) {
    let subs = cached_subscriptions_dict(url, c);
    let futs = cached_futures_value(url, c);
    let val = if let Some(ref cached) = c.client_value_cache {
        cached.clone()
    } else {
        let mut m = indexmap::IndexMap::with_capacity(3);
        m.insert("url".to_string(), Value::Str(url.to_owned().into()));
        m.insert("subscriptions".to_string(), Value::Dict(Arc::clone(&subs)));
        m.insert("futures".to_string(), futs.clone());
        let v = Value::Map(m);
        c.client_value_cache = Some(v.clone());
        v
    };
    (subs, futs, val)
}

/// Monotonic-ish wall clock in ms. `SystemTime` is fine here (keep-alive only).
fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Lean JSON-to-Value visitor for small single-object WebSocket frames:
/// skips `json_decoder`'s multi-row layout/array deduplication caches and
/// pre-sizes containers to avoid repeated IndexMap/Vec reallocations.
struct WsFastJson;

impl<'de> serde::de::DeserializeSeed<'de> for WsFastJson {
    type Value = Value;
    #[inline]
    fn deserialize<D: serde::de::Deserializer<'de>>(self, d: D) -> Result<Value, D::Error> {
        d.deserialize_any(self)
    }
}

impl<'de> serde::de::Visitor<'de> for WsFastJson {
    type Value = Value;
    fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str("JSON value")
    }
    #[inline]
    fn visit_unit<E>(self) -> Result<Value, E> {
        Ok(Value::Null)
    }
    #[inline]
    fn visit_bool<E>(self, v: bool) -> Result<Value, E> {
        Ok(Value::Bool(v))
    }
    #[inline]
    fn visit_i64<E>(self, v: i64) -> Result<Value, E> {
        Ok(Value::Int(v))
    }
    #[inline]
    fn visit_u64<E>(self, v: u64) -> Result<Value, E> {
        Ok(i64::try_from(v)
            .map(Value::Int)
            .unwrap_or_else(|_| Value::from(v.to_string())))
    }
    #[inline]
    fn visit_f64<E>(self, v: f64) -> Result<Value, E> {
        Ok(Value::Float(v))
    }
    #[inline]
    fn visit_str<E>(self, v: &str) -> Result<Value, E> {
        Ok(Value::from(v.to_owned()))
    }
    #[inline]
    fn visit_string<E>(self, v: String) -> Result<Value, E> {
        Ok(Value::from(v))
    }
    #[inline]
    fn visit_seq<S: serde::de::SeqAccess<'de>>(self, mut seq: S) -> Result<Value, S::Error> {
        let mut out = Vec::with_capacity(seq.size_hint().unwrap_or(4));
        while let Some(item) = seq.next_element_seed(WsFastJson)? {
            out.push(item);
        }
        Ok(Value::Array(out))
    }
    #[inline]
    fn visit_map<M: serde::de::MapAccess<'de>>(self, mut map: M) -> Result<Value, M::Error> {
        let mut out = indexmap::IndexMap::with_capacity(map.size_hint().unwrap_or(8));
        while let Some(key) = map.next_key::<String>()? {
            let val = map.next_value_seed(WsFastJson)?;
            out.insert(key, val);
        }
        Ok(Value::Map(out))
    }
}

/// Decode a text frame into a `Value` — JSON when it parses, else a raw string
/// (some venues send bare `"pong"` etc. that `handle_message` matches on).
fn parse_text(t: &str) -> Value {
    let parsed = if t.len() < 512 && t.as_bytes().first() == Some(&b'{') {
        let mut parser = serde_json::Deserializer::from_str(t);
        serde::de::DeserializeSeed::deserialize(WsFastJson, &mut parser)
            .and_then(|v| parser.end().map(|()| v))
    } else {
        crate::json_decoder::decode(t)
    };
    parsed.unwrap_or_else(|_| Value::from(t.to_owned()))
}

/// Decode a binary frame: try gzip then raw-inflate (the two schemes venues
/// use), fall back to the bytes as UTF-8. Then parse as text.
fn parse_binary(b: &[u8]) -> Value {
    use std::io::Read;
    // gzip
    {
        let mut d = flate2::read::GzDecoder::new(b);
        let mut s = String::new();
        if d.read_to_string(&mut s).is_ok() && !s.is_empty() {
            return parse_text(&s);
        }
    }
    // raw deflate (no zlib header)
    {
        let mut d = flate2::read::DeflateDecoder::new(b);
        let mut s = String::new();
        if d.read_to_string(&mut s).is_ok() && !s.is_empty() {
            return parse_text(&s);
        }
    }
    // Uncompressed and valid UTF-8 → parse as text/JSON (covers venues that
    // send plain-JSON frames over the binary opcode).
    if let Ok(s) = std::str::from_utf8(b) {
        return parse_text(s);
    }
    // Genuine binary payload (e.g. mexc protobuf): carry the raw bytes through
    // as the port's byte-array form so `isBinaryMessage`/`decodeProtoMsg` see them.
    crate::exchange_stubs::bytes_to_value(b)
}

/// Decode a binary frame for a client with `decompressBinary` off (mexc
/// protobuf, paradex SBE): JSON is still read as text, as some venues send it
/// over the binary opcode, everything else is carried through as raw bytes.
/// No utf-8 fallback here: a binary payload can pass for utf-8 text.
fn parse_raw_binary(b: &[u8]) -> Value {
    std::str::from_utf8(b)
        .ok()
        .and_then(|text| crate::json_decoder::decode(text).ok())
        .unwrap_or_else(|| crate::exchange_stubs::bytes_to_value(b))
}

impl ClientState {
    /// Run `f` under this client's mutex without waking waiters. NEVER hold across `.await`.
    #[inline]
    fn with<R>(&self, f: impl FnOnce(&mut ClientCore) -> R) -> R {
        let mut guard = self.core.lock().unwrap_or_else(|e| e.into_inner());
        f(&mut guard)
    }

    /// Run `f` under this client's mutex and wake waiters. NEVER hold across `.await`.
    #[inline]
    fn with_mut<R>(&self, f: impl FnOnce(&mut ClientCore) -> R) -> R {
        let mut guard = self.core.lock().unwrap_or_else(|e| e.into_inner());
        let r = f(&mut guard);
        bump(&mut guard);
        r
    }

    #[inline]
    pub(crate) fn url_arc(&self) -> Arc<str> {
        Arc::clone(&self.url_arc)
    }

    #[inline]
    fn mark_subs_dirty(&self, c: &mut ClientCore) {
        c.subscriptions_cache = None;
        c.client_value_cache = None;
        c.last_watched_hash = None;
        c.snapshots_gen += 1;
        self.snapshots_gen.store(c.snapshots_gen, Ordering::Release);
    }

    #[inline]
    fn mark_futures_dirty(&self, c: &mut ClientCore) {
        c.futures_cache = None;
        c.client_value_cache = None;
        c.last_watched_hash = None;
        c.snapshots_gen += 1;
        self.snapshots_gen.store(c.snapshots_gen, Ordering::Release);
    }

    #[inline]
    fn mark_both_dirty(&self, c: &mut ClientCore) {
        c.subscriptions_cache = None;
        c.futures_cache = None;
        c.client_value_cache = None;
        c.last_watched_hash = None;
        c.snapshots_gen += 1;
        self.snapshots_gen.store(c.snapshots_gen, Ordering::Release);
    }

    #[inline]
    fn refresh_has_settled(&self, c: &ClientCore) {
        let any = c.hot_resolved_val.is_some()
            || !c.rejections.is_empty()
            || !c.resolved.is_empty()
            || !c.resolved_ohlcv.is_empty()
            || !c.resolved_list.is_empty()
            || !c.resolved_dict.is_empty();
        self.has_settled.store(any, Ordering::Release);
    }

    /// A receiver armed at the current generation: await `changed ()` on it and
    /// no change published after this call can be missed.
    fn waiter(&self) -> watch::Receiver<u64> {
        let mut rx = self.gen_rx.clone();
        rx.borrow_and_update();
        rx
    }

    #[cfg(test)]
    fn push_incoming(&self, v: Value) {
        self.with(|c| {
            if c.mock {
                c.mock_incoming.push_back(v);
                bump(c);
            } else if let Some(tx) = &c.pending_in_tx {
                self.inbound_queued.fetch_add(1, Ordering::Release);
                if tx.send(RawInboundFrame::Value(v)).is_err() {
                    self.inbound_queued.fetch_sub(1, Ordering::Relaxed);
                }
            }
        });
    }

    /// Non-blockingly pop one raw inbound frame from the real-socket channel.
    /// Returns `None` in mock mode or when the channel is currently empty/disconnected.
    #[inline]
    pub(crate) fn try_recv_raw(&self) -> Option<RawInboundFrame> {
        if self.mock.load(Ordering::Relaxed) || self.inbound_queued.load(Ordering::Acquire) == 0 {
            return None;
        }
        let mut rx = self.inbound_rx.try_lock().ok()?;
        let raw = rx.try_recv().ok()?;
        self.inbound_queued.fetch_sub(1, Ordering::AcqRel);
        Some(raw)
    }

    /// Non-blockingly drain up to `max` raw inbound frames into `out` under one
    /// `inbound_rx` lock (lock-free fast return when empty or in mock mode).
    #[inline]
    pub(crate) fn drain_raw_into(&self, out: &mut Vec<RawInboundFrame>, max: usize) {
        if max == 0 || self.mock.load(Ordering::Relaxed) || self.inbound_queued.load(Ordering::Acquire) == 0 {
            return;
        }
        let Ok(mut rx) = self.inbound_rx.try_lock() else {
            return;
        };
        let mut popped = 0usize;
        while popped < max {
            match rx.try_recv() {
                Ok(raw) => {
                    out.push(raw);
                    popped += 1;
                }
                Err(_) => break,
            }
        }
        if popped > 0 {
            self.inbound_queued.fetch_sub(popped, Ordering::AcqRel);
        }
    }

    /// Take a FIFO snapshot, leaving preloaded mock frames for individual watches.
    pub fn drain_incoming_batch(&self, max: usize) -> Vec<Value> {
        if self.mock.load(Ordering::Acquire) || max == 0 || self.inbound_queued.load(Ordering::Acquire) == 0 {
            return Vec::new();
        }
        let decompress = self.decompress_binary.load(Ordering::Relaxed);
        let Ok(mut rx) = self.inbound_rx.try_lock() else {
            return Vec::new();
        };
        let mut out = Vec::new();
        while out.len() < max {
            match rx.try_recv() {
                Ok(raw) => out.push(raw.decode(decompress)),
                Err(_) => break,
            }
        }
        if !out.is_empty() {
            self.inbound_queued.fetch_sub(out.len(), Ordering::AcqRel);
        }
        out
    }

    /// Await the next inbound message. `None` once the socket is closed and
    /// the backlog is drained.
    pub async fn next_message(&self) -> Option<Value> {
        if self.mock.load(Ordering::Acquire) {
            let mut rx = self.waiter();
            loop {
                let (next, closed) = self.with(|c| (c.mock_incoming.pop_front(), c.closed));
                if next.is_some() {
                    return next;
                }
                if closed {
                    return None;
                }
                // Static WS test: the mock queue is fed by the frame injector.
                // If nothing arrives within a short window the fixture is
                // finished (or under-feeds this watch) — stop instead of
                // blocking the drive loop forever, so the test completes.
                if tokio::time::timeout(std::time::Duration::from_millis(1500), rx.changed()).await.is_err() {
                    return None;
                }
            }
        }
        let raw = {
            let mut rx = self.inbound_rx.lock().await;
            rx.recv().await
        };
        if raw.is_some() {
            self.inbound_queued.fetch_sub(1, Ordering::AcqRel);
        }
        raw.map(|frame| frame.decode(self.decompress_binary.load(Ordering::Relaxed)))
    }

    /// Store a resolved value for `hash` (TS `client.resolve`). Also settles an
    /// open single-flight on the same hash: TS's `client.resolve ()` settles
    /// the future AND removes it from `client.futures`, which is what lets the
    /// next cycle elect a fresh leader. Both paths run — a hash can in
    /// principle be someone's flight and someone else's `watch`, and only the
    /// waiter that exists will read its side.
    pub fn resolve(&self, hash: &str, value: Value) {
        self.with(|c| {
            if !c.flights.is_empty() && c.flights.get(hash).is_some_and(|s| s.open) {
                let (settled, fut_changed) = core_flight_settle(c, hash, Ok(value.clone()));
                if fut_changed {
                    self.mark_futures_dirty(c);
                }
                if settled {
                    bump(c);
                }
            }
            if c.resolved.is_empty() {
                if c.hot_resolved_val.is_none() {
                    if c.hot_resolved_key != hash {
                        c.hot_resolved_key.clear();
                        c.hot_resolved_key.push_str(hash);
                    }
                    c.hot_resolved_val = Some(value);
                } else if c.hot_resolved_key == hash {
                    c.hot_resolved_val = Some(value);
                } else {
                    let prev_val = c.hot_resolved_val.take().unwrap();
                    let prev_key = std::mem::take(&mut c.hot_resolved_key);
                    c.resolved.insert(prev_key, prev_val);
                    c.resolved.insert(hash.to_owned(), value);
                }
            } else if let Some(slot) = c.resolved.get_mut(hash) {
                *slot = value;
            } else {
                c.resolved.insert(hash.to_owned(), value);
            }
            self.has_settled.store(true, Ordering::Release);
        });
    }

    /// Store an error for `hash` (TS `client.reject`), settling an open
    /// single-flight on the same hash — see `resolve`.
    pub fn reject(&self, hash: &str, err: Value) {
        self.with(|c| {
            if !c.flights.is_empty() && c.flights.get(hash).is_some_and(|s| s.open) {
                let (settled, fut_changed) = core_flight_settle(c, hash, Err(err.clone()));
                if fut_changed {
                    self.mark_futures_dirty(c);
                }
                if settled {
                    bump(c);
                }
            }
            if let Some(slot) = c.rejections.get_mut(hash) {
                *slot = err;
            } else {
                c.rejections.insert(hash.to_owned(), err);
            }
            self.has_settled.store(true, Ordering::Release);
        });
    }

    /// Store a typed OHLCV value for `hash`; the waiter takes it with `take_settled_as::<OhlcvTick>`.
    pub fn resolve_ohlcv(&self, hash: &str, tick: OhlcvTick) {
        self.with(|c| {
            if let Some(slot) = c.resolved_ohlcv.get_mut(hash) {
                *slot = tick;
            } else {
                c.resolved_ohlcv.insert(hash.to_owned(), tick);
            }
            self.has_settled.store(true, Ordering::Release);
        });
    }

    /// Store a typed List value for `hash`; the waiter takes it with `take_settled_as::<List>`.
    pub fn resolve_list(&self, hash: &str, list: List) {
        self.with(|c| {
            if let Some(slot) = c.resolved_list.get_mut(hash) {
                *slot = list;
            } else {
                c.resolved_list.insert(hash.to_owned(), list);
            }
            self.has_settled.store(true, Ordering::Release);
        });
    }

    /// Store a typed Dict value for `hash`; the waiter takes it with `take_settled_as::<Dict>`.
    pub fn resolve_dict(&self, hash: &str, dict: Dict) {
        self.with(|c| {
            if let Some(slot) = c.resolved_dict.get_mut(hash) {
                *slot = dict;
            } else {
                c.resolved_dict.insert(hash.to_owned(), dict);
            }
            self.has_settled.store(true, Ordering::Release);
        });
    }

    /// If any of `hashes` has a resolved value or rejection, remove and return
    /// it (`Ok` for value, `Err` for rejection). Rejections take priority.
    pub fn take_settled(&self, hashes: &[String]) -> Option<Result<Value, Value>> {
        self.take_settled_as::<Value>(hashes)
    }

    /// `take_settled` reading the store of result type `T` (rejections are shared by both).
    pub fn take_settled_as<T: Settled>(&self, hashes: &[String]) -> Option<Result<T, Value>> {
        if !self.has_settled.load(Ordering::Acquire) {
            return None;
        }
        self.with(|c| {
            if !c.rejections.is_empty() {
                for h in hashes {
                    if let Some(e) = c.rejections.remove(h.as_str()) {
                        self.refresh_has_settled(c);
                        return Some(Err(e));
                    }
                }
            }
            for h in hashes {
                if let Some(v) = T::take_from(
                    &c.hot_resolved_key,
                    &mut c.hot_resolved_val,
                    &mut c.resolved,
                    &mut c.resolved_ohlcv,
                    &mut c.resolved_list,
                    &mut c.resolved_dict,
                    h.as_str(),
                ) {
                    if hashes.len() > 1 {
                        // the other hashes of this watch settled too (TS race): drop them
                        for other in hashes {
                            let _ = T::take_from(
                                &c.hot_resolved_key,
                                &mut c.hot_resolved_val,
                                &mut c.resolved,
                                &mut c.resolved_ohlcv,
                                &mut c.resolved_list,
                                &mut c.resolved_dict,
                                other.as_str(),
                            );
                        }
                    }
                    self.refresh_has_settled(c);
                    return Some(Ok(v));
                }
            }
            None
        })
    }

    /// Register interest in `hashes` (TS `client.future`).
    pub fn note_futures(&self, hashes: &[String]) {
        self.with(|c| {
            let mut changed = false;
            for h in hashes {
                if !c.futures.contains(h.as_str()) {
                    c.futures.insert(h.clone());
                    changed = true;
                }
            }
            if changed {
                self.mark_futures_dirty(c);
            }
        });
    }

    /// Combined `note_futures` + `subscribe_once` + cached `ClientHandle` lookup
    /// in a single per-client lock. Returns `(send_subscribe, client_handle)`.
    pub(crate) fn prepare_watch_and_handle(
        self: &Arc<Self>,
        hashes: &[String],
        subscribe_hashes: &[String],
        subscription: Value,
    ) -> (bool, ClientHandle) {
        let (send_subscribe, snap_gen, subscriptions, futures, value) = self.with(|c| {
            let single_same = hashes.len() == 1
                && subscribe_hashes.len() == 1
                && hashes[0] == subscribe_hashes[0];
            let send_subscribe = if single_same && c.last_watched_hash.as_deref() == Some(hashes[0].as_str()) {
                false
            } else {
                let mut futs_dirty = false;
                for h in hashes {
                    if !c.futures.contains(h.as_str()) {
                        c.futures.insert(h.clone());
                        futs_dirty = true;
                    }
                }
                let mut subs_dirty = false;
                let mut send_sub = subscribe_hashes.is_empty();
                for sh in subscribe_hashes {
                    if !c.subscriptions.contains_key(sh.as_str()) {
                        let stored = if matches!(subscription, Value::Null) {
                            Value::Bool(true)
                        } else {
                            subscription.clone()
                        };
                        c.subscriptions.insert(sh.clone(), stored);
                        subs_dirty = true;
                        send_sub = true;
                    }
                }
                if subs_dirty && futs_dirty {
                    self.mark_both_dirty(c);
                } else if subs_dirty {
                    self.mark_subs_dirty(c);
                } else if futs_dirty {
                    self.mark_futures_dirty(c);
                }
                if single_same {
                    c.last_watched_hash = Some(hashes[0].clone());
                }
                send_sub
            };
            let (subs, futs, val) = cached_client_parts(&self.url, c);
            (send_subscribe, c.snapshots_gen, subs, futs, val)
        });
        cache_last_client_snapshots(self, snap_gen, &subscriptions, &futures);
        let handle = ClientHandle {
            url: Value::Str(self.url.clone().into()),
            subscriptions,
            futures,
            rejections: Value::Null,
            value,
            client: Some(Arc::clone(self)),
        };
        (send_subscribe, handle)
    }

    /// Open a single-flight for `hash`, or join one already in progress. `true`
    /// means this caller is the leader and must do the work; `false` means a
    /// flight is already open and the caller should wait on it.
    ///
    /// The insert into `futures` is what makes the transpiled
    /// `if (messageHash in client.futures)` follower test observable, and it
    /// happens under the same per-client lock as the check — TS's documented
    /// "atomic check-and-insert".
    pub fn flight_begin(&self, hash: &str) -> bool {
        self.with(|c| match c.flights.get_mut(hash) {
            // Open flight — join it as a follower.
            Some(slot) if slot.open => false,
            // Closed: re-open, keeping the last value for anyone who re-awaits
            // without new work being done.
            Some(slot) => {
                slot.open = true;
                if !c.futures.contains(hash) {
                    c.futures.insert(hash.to_owned());
                    self.mark_futures_dirty(c);
                }
                true
            }
            None => {
                c.flights.insert(hash.to_owned(), FlightSlot { open: true, settled: None });
                if !c.futures.contains(hash) {
                    c.futures.insert(hash.to_owned());
                    self.mark_futures_dirty(c);
                }
                true
            }
        })
    }

    /// The flight's last outcome, if it has one. Does NOT consume it: every
    /// waiter must be able to observe the same result.
    pub fn flight_peek(&self, hash: &str) -> Option<Result<Value, Value>> {
        self.with(|c| c.flights.get(hash).and_then(|s| s.settled.clone()))
    }

    /// Whether a flight for `hash` exists and is still open.
    pub fn flight_is_open(&self, hash: &str) -> bool {
        self.with(|c| c.flights.get(hash).map(|s| s.open).unwrap_or(false))
    }

    /// Record `subscribe_hash` → `subscription`; returns true the first time
    /// (so the caller sends the subscribe frame exactly once). Mirrors TS
    /// `client.subscriptions[subscribeHash] = subscription || true`.
    pub fn subscribe_once(&self, subscribe_hash: &str, subscription: Value) -> bool {
        self.with(|c| {
            if c.subscriptions.contains_key(subscribe_hash) {
                return false;
            }
            let stored = if matches!(subscription, Value::Null) {
                Value::Bool(true)
            } else {
                subscription
            };
            c.subscriptions.insert(subscribe_hash.to_owned(), stored);
            self.mark_subs_dirty(c);
            true
        })
    }

    /// Directly set a subscription entry (TS `client.subscriptions[h] = x`
    /// written from `handle_message`).
    fn set_subscription(&self, subscribe_hash: &str, subscription: Value) {
        self.with(|c| {
            c.subscriptions.insert(subscribe_hash.to_owned(), subscription);
            self.mark_subs_dirty(c);
        });
    }

    pub fn send_text(&self, s: String) -> bool {
        if ws_debug_enabled() { eprintln!("[wssend] {}", s.chars().take(200).collect::<String>()); }
        // Static-WS-test mock transport: record the frame (JSON-parsed, like the
        // TS `client.connection.send` stub) instead of hitting a socket.
        self.with(|c| {
            if c.mock {
                c.mock_sent.push(parse_text(&s));
                return true;
            }
            c.outgoing.as_ref().is_some_and(|tx| tx.send(Message::Text(s)).is_ok())
        })
    }

    /// Keep-alive frame straight onto the writer queue (false once it is gone).
    fn send_ping(&self) -> bool {
        self.with(|c| c.outgoing.as_ref().is_some_and(|tx| tx.send(Message::Ping(Vec::new())).is_ok()))
    }

    /// Injected inbound frame → mock queue.
    pub fn mock_inject(&self, msg: Value) {
        self.with_mut(|c| c.mock_incoming.push_back(msg));
    }
    #[inline]
    pub fn is_mock(&self) -> bool { self.mock.load(Ordering::Acquire) }
    #[inline]
    pub(crate) fn decompress_binary(&self) -> bool { self.decompress_binary.load(Ordering::Acquire) }
    /// The captured outgoing frames as a `Value::Arr`.
    fn mock_sent_value(&self) -> Value {
        self.with(|c| Value::Array(c.mock_sent.clone()))
    }
    pub fn has_pending_futures(&self) -> bool {
        self.with(|c| !c.futures.is_empty())
    }
    /// Whether the inbound queue still holds un-consumed frames.
    fn has_queued_messages(&self) -> bool {
        if self.mock.load(Ordering::Acquire) {
            self.with(|c| !c.mock_incoming.is_empty())
        } else {
            self.inbound_queued.load(Ordering::Acquire) > 0
        }
    }
    #[cfg(test)]
    fn inbound_len(&self) -> usize {
        if self.mock.load(Ordering::Acquire) {
            self.with(|c| c.mock_incoming.len())
        } else {
            self.inbound_rx.try_lock().map(|rx| rx.len()).unwrap_or(0)
        }
    }
    /// Pop the oldest un-consumed mock inbound frame (static-WS harness: replay the
    /// acks an unWatch* fixture holds beyond the one that resolved the call).
    fn pop_queued_message(&self) -> Option<Value> {
        self.with(|c| c.mock_incoming.pop_front())
    }
    fn mark_ws_test_completed(&self) { self.with(|c| c.ws_test_completed = true); }
    fn is_ws_test_completed(&self) -> bool { self.with(|c| c.ws_test_completed) }
    /// Reject every pending future so a fixture whose frames don't resolve the
    /// watch fails (with a message) rather than hanging the drive loop.
    pub fn reject_pending_futures(&self, err: Value) {
        self.with_mut(|c| {
            let hashes: Vec<String> = c.futures.iter().cloned().collect();
            let mut futs_dirty = false;
            for h in hashes {
                let (_, fc) = core_flight_settle(c, &h, Err(err.clone()));
                futs_dirty |= fc;
                c.rejections.insert(h, err.clone());
            }
            if futs_dirty {
                self.mark_futures_dirty(c);
            }
            if !c.rejections.is_empty() {
                self.has_settled.store(true, Ordering::Release);
            }
        });
    }

    #[inline]
    fn is_closed(&self) -> bool {
        self.closed.load(Ordering::Acquire)
    }

    /// Close this client locally (mark closed, drop writer/pending inbound tx,
    /// wake reader and any `gen_rx` waiters).
    fn close_local(&self) {
        self.with_mut(|c| {
            c.closed = true;
            c.connected = false;
            c.outgoing = None;
            c.pending_in_tx = None;
            self.connected.store(false, Ordering::Release);
            self.closed.store(true, Ordering::Release);
        });
        self.close_notify.notify_one();
    }

    pub fn on_pong(&self) {
        self.with(|c| c.last_pong_ms = now_ms());
    }

    pub fn set_last_pong(&self, ts_ms: i64) {
        self.with(|c| c.last_pong_ms = ts_ms);
    }

    pub fn set_keep_alive(&self, ms: i64) {
        self.with(|c| c.keep_alive_ms = Some(ms));
    }

    /// Drop resolved/rejected/subscription/future state,
    /// e.g. after a reconnect so stale hashes don't resolve new waiters.
    /// Internal wipe only — the transpiled `client.reset(error)` goes through
    /// `reset_with_error` below, which delivers the error first.
    pub fn reset(&self) {
        self.with_mut(|c| {
            c.hot_resolved_val = None;
            c.resolved.clear();
            c.resolved_ohlcv.clear();
            c.resolved_list.clear();
            c.resolved_dict.clear();
            c.rejections.clear();
            c.subscriptions.clear();
            c.futures.clear();
            c.flights.clear();
            self.has_settled.store(false, Ordering::Release);
            self.mark_both_dirty(c);
        });
    }

    /// TS `client.reset(error)` — reject every pending future/flight with the
    /// error so waiters fail fast instead of hanging, then drop the pending
    /// future state. Mirrors the js/php/c#/go/java/python clients: rejections
    /// are kept (they carry the error to the waiters), delivered-but-not-taken
    /// `resolved` values are kept (in TS an already-resolved future is settled
    /// — `reject` on it is a no-op — so its waiter still gets the value), and
    /// subscriptions are left to the caller — the TS `Client.reset` does not
    /// clear them either.
    pub fn reset_with_error(&self, error: Value) {
        self.with_mut(|c| {
            let hashes: Vec<String> = c.futures.iter().cloned().collect();
            for h in &hashes {
                if (c.hot_resolved_val.is_some() && c.hot_resolved_key == *h)
                    || c.resolved.contains_key(h)
                    || c.resolved_ohlcv.contains_key(h)
                    || c.resolved_list.contains_key(h)
                    || c.resolved_dict.contains_key(h)
                {
                    continue;
                }
                core_flight_settle(c, h, Err(error.clone()));
                c.rejections.insert(h.clone(), error.clone());
            }
            if !c.rejections.is_empty() {
                self.has_settled.store(true, Ordering::Release);
            }
            c.futures.clear();
            self.mark_futures_dirty(c);
        });
    }

    /// Cached live `(snap_gen, subscriptions, futures)` snapshots in a single per-client lock.
    fn live_snapshots_with_gen(&self) -> (u64, Dict, Value) {
        self.with(|c| (
            c.snapshots_gen,
            cached_subscriptions_dict(&self.url, c),
            cached_futures_value(&self.url, c),
        ))
    }

    /// Build the cached client-handle `Value` for this live client.
    pub fn client_value(&self) -> Value {
        self.with(|c| cached_client_parts(&self.url, c).2)
    }

    /// Snapshot of `subscriptions` as a `Value::Map { hash: subscription }` —
    /// the shape the transpiled `get_value(&client, "subscriptions")` reads.
    /// Tagged with `__ws_subs_url` so that writes performed on the snapshot
    /// (`client.subscriptions[chanId] = …`, common in bitfinex/chan-id venues)
    /// route back to this live `ClientState` instead of a discarded clone.
    pub fn subscriptions_value(&self) -> Value {
        self.with(|c| Value::Dict(cached_subscriptions_dict(&self.url, c)))
    }

    /// Set a field on a stored subscription dict (`client.subscriptions[hash]
    /// [key] = val`). Creates the entry if missing.
    pub fn set_subscription_field(&self, hash: &str, key: &str, val: Value) {
        self.with(|c| {
            if matches!(c.subscriptions.get(hash), Some(Value::Dict(_))) {
                if let Some(Value::Dict(d)) = c.subscriptions.get_mut(hash) {
                    std::sync::Arc::make_mut(d).insert(key.to_owned(), val);
                }
            } else {
                let mut inner = indexmap::IndexMap::new();
                inner.insert(key.to_owned(), val);
                c.subscriptions.insert(hash.to_owned(), Value::Dict(Arc::new(inner)));
            }
            self.mark_subs_dirty(c);
        });
    }

    /// Snapshot of `rejections` as a `Value::Map { hash: error }`.
    fn rejections_value(&self) -> Value {
        self.with(|c| Value::Map(c.rejections.iter().map(|(h, e)| (h.to_owned(), e.to_owned())).collect()))
    }

    /// Snapshot of `futures` as a `Value::Map { hash: handle }`.
    pub fn futures_value(&self) -> Value {
        self.with(|c| cached_futures_value(&self.url, c))
    }
}

/// Get the existing client for `url`, or `None` if not yet connected.
pub fn get_client(url: &str) -> Option<Arc<ClientState>> {
    // Fast path: thread-local weak cache avoids the global RwLock on hot frames.
    if let Some(cached) = LAST_CLIENT.with(|cell| {
        let mut slot = cell.borrow_mut();
        if let Some(entry) = slot.as_ref() {
            if let Some(c) = entry.client.upgrade() {
                if !c.is_closed() && c.url == url {
                    return Some(c);
                }
            } else {
                *slot = None;
            }
        }
        None
    }) {
        return Some(cached);
    }
    let found = {
        let guard = WS_CLIENTS.read().unwrap_or_else(|e| e.into_inner());
        guard.get(url).filter(|c| !c.is_closed()).cloned()
    };
    if let Some(ref c) = found {
        cache_last_client(c);
    }
    found
}

/// Fast path for `ws_run`: return an already-connected live client without
/// reading proxy/header/SSL options or entering `ensure_client_with_options`.
#[inline]
pub(crate) fn get_connected_client(url: &str) -> Option<Arc<ClientState>> {
    get_client(url).filter(|c| c.connected.load(Ordering::Acquire))
}

/// Resolve live client + up-to-date `(subscriptions, futures)` snapshots using
/// the thread-local cache — zero global RwLock and zero per-client Mutex lock
/// when `snapshots_gen` has not changed since the last frame.
#[inline]
fn get_client_with_snapshots(url: &str) -> Option<(Arc<ClientState>, Dict, Value)> {
    let tls_hit = LAST_CLIENT.with(|cell| {
        let mut slot = cell.borrow_mut();
        if let Some(entry) = slot.as_ref() {
            if let Some(c) = entry.client.upgrade() {
                if !c.is_closed() && c.url == url {
                    let cur_gen = c.snapshots_gen.load(Ordering::Acquire);
                    if entry.snap_gen == cur_gen {
                        return Some(Ok((
                            c,
                            Arc::clone(&entry.subscriptions),
                            entry.futures.clone(),
                        )));
                    }
                    return Some(Err(c));
                }
            } else {
                *slot = None;
            }
        }
        None
    });
    let client = match tls_hit {
        Some(Ok(hit)) => return Some(hit),
        Some(Err(c)) => c,
        None => {
            let guard = WS_CLIENTS.read().unwrap_or_else(|e| e.into_inner());
            guard.get(url).filter(|c| !c.is_closed()).cloned()?
        }
    };
    let (snap_gen, subs, futs) = client.live_snapshots_with_gen();
    cache_last_client_snapshots(&client, snap_gen, &subs, &futs);
    Some((client, subs, futs))
}

/// `client.subscriptions[key] = val` written on a tagged snapshot — persist it
/// to the live client so subsequent `handle_message` snapshots see it.
pub fn value_subs_insert(url: &str, key: &str, val: Value) {
    if let Some(c) = get_client(url) { c.set_subscription(key, val); }
}

/// `delete client.subscriptions[key]` on a tagged snapshot.
pub fn value_subs_remove(url: &str, key: &str) {
    if let Some(c) = get_client(url) {
        c.with(|core| {
            if core.subscriptions.remove(key).is_some() {
                c.mark_subs_dirty(core);
            }
        });
    }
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
    fn build_insecure_tls_config() -> Result<Arc<rustls::ClientConfig>, String> {
        let provider = Arc::new(rustls::crypto::ring::default_provider());
        let config = rustls::ClientConfig::builder_with_provider(provider.clone())
            .with_safe_default_protocol_versions()
            .map_err(|e| format!("[NetworkError] ws tls config: {e}"))?
            .dangerous()
            .with_custom_certificate_verifier(Arc::new(AcceptAnyServerCert(provider)))
            .with_no_client_auth();
        Ok(Arc::new(config))
    }
    static INSECURE: LazyLock<Result<Arc<rustls::ClientConfig>, String>> = LazyLock::new(build_insecure_tls_config);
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

/// `ensure_client_with_headers` plus `validateServerSsl`. Clients are shared per
/// url, so the flag applies when this call is the one that opens the socket.
pub async fn ensure_client_with_options(
    url: &str,
    headers: &[(String, String)],
    proxy: Option<String>,
    decompress_binary: bool,
    validate_server_ssl: bool,
) -> Result<Arc<ClientState>, String> {
    // Fast path: already-connected live client (zero Mutex lock, zero waiter clone).
    if let Some(state) = get_client(url) {
        if state.connected.load(Ordering::Acquire) {
            return Ok(state);
        }
    }
    let state = ensure_slot(url);
    // The per-client lock elects exactly one dialer per slot; a caller that loses the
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
                ConnectClaim::Claimed
            }
        }) {
            ConnectClaim::Connected => return Ok(state),
            ConnectClaim::Claimed => break,
            ConnectClaim::Closed => {
                return Err(format!("[NetworkError] ws {url} closed while connecting"));
            }
            ConnectClaim::Wait => {
                if rx.changed().await.is_err() {
                    return Err(format!("[NetworkError] ws {url} client owner is gone"));
                }
            }
        }
    }
    let dialled = match tls_connector(validate_server_ssl) {
        Ok(connector) => match proxy.as_deref().filter(|p| !p.is_empty()) {
            Some(p) => connect_via_proxy(url, headers, p, connector).await,
            None => match upgrade_request(url, headers) {
                Ok(req) => tokio_tungstenite::connect_async_tls_with_config(req, None, true, connector)
                    .await
                    .map(|(ws, _resp)| ws)
                    .map_err(|e| format!("[NetworkError] ws connect {url}: {e}")),
                Err(e) => Err(e),
            },
        },
        Err(e) => Err(e),
    };
    let ws = match dialled {
        Ok(ws) => ws,
        Err(e) => {
            state.with_mut(|c| c.connecting = false);
            return Err(e);
        }
    };
    let (mut write, mut read) = ws.split();
    let channels = state.with(|c| {
        if c.closed {
            return Err(format!("[NetworkError] ws {url} closed while connecting"));
        }
        match (c.pending_rx.take(), c.pending_in_tx.take()) {
            (Some(out_rx), Some(in_tx)) => {
                c.last_pong_ms = now_ms();
                Ok((out_rx, in_tx))
            }
            _ => Err(format!("[NetworkError] ws {url} slot has no transport channel")),
        }
    });
    let (mut out_rx, in_tx) = match channels {
        Ok(pair) => pair,
        Err(e) => {
            state.with_mut(|c| c.connecting = false);
            return Err(e);
        }
    };
    state.decompress_binary.store(decompress_binary, Ordering::Release);

    // Writer task: drain the outgoing queue to the socket.
    tokio::spawn(async move {
        while let Some(msg) = out_rx.recv().await {
            if write.send(msg).await.is_err() {
                break;
            }
        }
        let _ = write.close().await;
    });

    // Reader task: push raw frames straight onto the unbounded per-client channel
    // without JSON parsing or locking `ClientCore`. JSON/binary decoding happens
    // in the drive loop so the socket reader never stalls behind decoding.
    let st = state.clone();
    tokio::spawn(async move {
        let closed_notified = st.close_notify.notified();
        tokio::pin!(closed_notified);
        if !st.is_closed() {
            loop {
                let frame = tokio::select! {
                    biased;
                    f = read.next() => match f {
                        Some(f) => f,
                        None => break,
                    },
                    _ = &mut closed_notified => break,
                };
                match frame {
                    Ok(Message::Text(t)) => {
                        st.inbound_queued.fetch_add(1, Ordering::Release);
                        if in_tx.send(RawInboundFrame::Text(t)).is_err() {
                            st.inbound_queued.fetch_sub(1, Ordering::Relaxed);
                            break;
                        }
                    }
                    Ok(Message::Binary(b)) => {
                        st.inbound_queued.fetch_add(1, Ordering::Release);
                        if in_tx.send(RawInboundFrame::Binary(b)).is_err() {
                            st.inbound_queued.fetch_sub(1, Ordering::Relaxed);
                            break;
                        }
                    }
                    Ok(Message::Pong(_)) => st.on_pong(),
                    // tungstenite answers Ping frames with Pong automatically.
                    Ok(Message::Ping(_)) => {}
                    Ok(Message::Close(_)) | Err(_) => break,
                    _ => {}
                }
            }
        }
        // Mark closed BEFORE dropping `in_tx`: any consumer drains all pre-close
        // frames already in the channel before observing `Disconnected`/`None`,
        // and once `None` is observed `closed` is already visible.
        st.with_mut(|c| {
            c.connected = false;
            c.closed = true;
            c.outgoing = None;
            st.connected.store(false, Ordering::Release);
            st.closed.store(true, Ordering::Release);
        });
        drop(in_tx);
        let mut map = WS_CLIENTS.write().unwrap_or_else(|e| e.into_inner());
        if map.get(&st.url).is_some_and(|e| Arc::ptr_eq(e, &st)) {
            map.remove(&st.url);
        }
    });

    // Keep-alive: an unsolicited Ping every 30s; the peer's Pong updates
    // last_pong. (Full miss-count RequestTimeout handling is a later refinement.)
    let st2 = state.clone();
    tokio::spawn(async move {
        let mut iv = tokio::time::interval(std::time::Duration::from_secs(30));
        iv.tick().await; // first tick fires immediately; skip it
        loop {
            iv.tick().await;
            if st2.is_closed() {
                break;
            }
            if !st2.send_ping() {
                break;
            }
        }
    });

    state.with_mut(|c| {
        c.connected = true;
        c.connecting = false;
        state.connected.store(true, Ordering::Release);
    });
    Ok(state)
}

/// Live read of a client handle's `subscriptions` / `futures` field, straight
/// from the registry so a read after a write (upbit builds its subscribe frame
/// from subscriptions it just set) is coherent, not a stale embedded snapshot.
pub fn client_field_live(url: &str, field: &str) -> Value {
    match get_client(url) {
        Some(c) if field == "futures" => c.futures_value(),
        Some(c) if field == "rejections" => c.rejections_value(),
        Some(c) => c.subscriptions_value(),
        None => Value::Map(indexmap::IndexMap::new()),
    }
}

/// Get-or-create the registry slot for `url` WITHOUT connecting the socket, so
/// `client.subscriptions` written before `watch()` connects still persist.
fn ensure_slot(url: &str) -> Arc<ClientState> {
    if let Some(c) = get_client(url) {
        return c;
    }
    let client = {
        let mut map = WS_CLIENTS.write().unwrap_or_else(|e| e.into_inner());
        if let Some(c) = map.get(url) {
            if !c.is_closed() {
                let c = Arc::clone(c);
                drop(map);
                cache_last_client(&c);
                return c;
            }
        }
        let (out_tx, out_rx) = mpsc::unbounded_channel::<Message>();
        let (in_tx, in_rx) = mpsc::unbounded_channel::<RawInboundFrame>();
        let (gen_tx, gen_rx) = watch::channel(0u64);
        let state = Arc::new(ClientState {
            url: url.to_owned(),
            url_arc: Arc::from(url),
            core: Mutex::new(ClientCore {
                outgoing: Some(out_tx),
                pending_rx: Some(out_rx),
                pending_in_tx: Some(in_tx),
                connecting: false,
                mock_incoming: VecDeque::new(),
                hot_resolved_key: String::new(),
                hot_resolved_val: None,
                resolved: HashMap::new(),
                resolved_ohlcv: HashMap::new(),
                resolved_list: HashMap::new(),
                resolved_dict: HashMap::new(),
                rejections: HashMap::new(),
                subscriptions: HashMap::new(),
                subscriptions_cache: None,
                futures: HashSet::new(),
                futures_cache: None,
                client_value_cache: None,
                snapshots_gen: 1,
                last_watched_hash: None,
                flights: HashMap::new(),
                connected: false,
                closed: false,
                last_pong_ms: now_ms(),
                keep_alive_ms: None,
                mock: false,
                mock_sent: Vec::new(),
                ws_test_completed: false,
                gen_tx,
            }),
            inbound_rx: tokio::sync::Mutex::new(in_rx),
            inbound_queued: AtomicUsize::new(0),
            gen_rx,
            close_notify: Notify::new(),
            snapshots_gen: AtomicU64::new(1),
            has_settled: AtomicBool::new(false),
            connected: AtomicBool::new(false),
            closed: AtomicBool::new(false),
            mock: AtomicBool::new(false),
            decompress_binary: AtomicBool::new(true),
        });
        map.insert(url.to_owned(), Arc::clone(&state));
        state
    };
    cache_last_client(&client);
    client
}

/// Remove (and thereby disconnect) the client for `url`. Any `Arc<ClientState>`
/// still in flight keeps addressing its own state (including draining pre-close
/// inbound frames), while the slot is marked closed and removed from the registry.
pub fn drop_client(url: &str) {
    let removed = {
        let mut map = WS_CLIENTS.write().unwrap_or_else(|e| e.into_inner());
        map.remove(url)
    };
    if let Some(c) = removed {
        c.close_local();
    }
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
    c.with_mut(|core| {
        core.hot_resolved_val = None;
        core.resolved.clear();
        core.resolved_ohlcv.clear();
        core.resolved_list.clear();
        core.resolved_dict.clear();
        core.rejections.clear();
        core.subscriptions.clear();
        core.futures.clear();
        core.flights.clear();
        core.mock = true;
        core.connected = true;
        core.mock_sent.clear();
        // Discard any messages left unconsumed by a prior test on the same URL
        // (e.g. a heartbeat a watchTrades drive loop returned past before
        // reading) so they don't leak an extra handler dispatch / sent frame.
        core.mock_incoming.clear();
        core.ws_test_completed = false;
        c.has_settled.store(false, Ordering::Release);
        c.mark_both_dirty(core);
        c.mock.store(true, Ordering::Release);
        c.connected.store(true, Ordering::Release);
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
    ensure_slot(url).client_value()
}

/// Typed client handle for the ws drive loop.
///
/// The drive loop shares one handle across iterations. Registry writes remain live.
#[allow(dead_code)]
#[derive(Clone)]
pub struct ClientHandle {
    /// `client.url` — `Value::Str` when the handle names a url, else `Null`.
    pub url: Value,
    /// `client.subscriptions`: the hash -> subscription map (empty for a handle without one).
    pub subscriptions: crate::value::Dict,
    /// `client.futures` (open single-flights on this client).
    pub futures: Value,
    /// `client.rejections`.
    pub rejections: Value,
    value: Value,
    client: Option<Arc<ClientState>>,
}

#[allow(dead_code)]
impl ClientHandle {
    /// Build a typed handle directly from an already-resolved `Arc<ClientState>`
    /// without touching the global registry.
    pub(crate) fn from_client(client: &Arc<ClientState>) -> ClientHandle {
        let (subscriptions, futures, value) = client.with(|c| cached_client_parts(&client.url, c));
        ClientHandle {
            url: Value::Str(client.url.clone().into()),
            subscriptions,
            futures,
            rejections: Value::Null,
            value,
            client: Some(Arc::clone(client)),
        }
    }

    pub fn from_value(value: &Value) -> ClientHandle {
        if let Value::Dict(m) = value {
            // Fast path: standard 3-key client map created by `cached_client_parts`
            // (`["url", "subscriptions", "futures"]`) avoids IndexMap hashing and
            // resolves live snapshots from the thread-local cache without locking.
            let live_parts = if m.len() == 3 {
                match (m.get_index(0), m.get_index(1), m.get_index(2)) {
                    (Some((k0, url_val @ Value::Str(u))), Some((k1, _)), Some((k2, _)))
                        if k0 == "url" && k1 == "subscriptions" && k2 == "futures" =>
                    {
                        Some((url_val, u.as_ref(), Value::Null))
                    }
                    _ if m.contains_key("subscriptions") && m.contains_key("futures") => {
                        match m.get("url") {
                            Some(url_val @ Value::Str(u)) => {
                                let rejections = m.get("rejections").cloned().unwrap_or(Value::Null);
                                Some((url_val, u.as_ref(), rejections))
                            }
                            _ => None,
                        }
                    }
                    _ => None,
                }
            } else if m.contains_key("subscriptions") && m.contains_key("futures") {
                match m.get("url") {
                    Some(url_val @ Value::Str(u)) => {
                        let rejections = m.get("rejections").cloned().unwrap_or(Value::Null);
                        Some((url_val, u.as_ref(), rejections))
                    }
                    _ => None,
                }
            } else {
                None
            };
            if let Some((url_val, u, rejections)) = live_parts {
                if let Some((c, subscriptions, futures)) = get_client_with_snapshots(u) {
                    return ClientHandle {
                        url: url_val.clone(),
                        subscriptions,
                        futures,
                        rejections,
                        value: value.clone(),
                        client: Some(c),
                    };
                }
            }
            let url = m.get("url").cloned().unwrap_or(Value::Null);
            let subscriptions = match m.get("subscriptions") {
                Some(Value::Dict(s)) => Arc::clone(s),
                _ => Default::default(),
            };
            let futures = m.get("futures").cloned().unwrap_or(Value::Null);
            let rejections = m.get("rejections").cloned().unwrap_or(Value::Null);
            return ClientHandle {
                url,
                subscriptions,
                futures,
                rejections,
                value: value.clone(),
                client: None,
            };
        }
        ClientHandle {
            url: Value::Null,
            subscriptions: Default::default(),
            futures: Value::Null,
            rejections: Value::Null,
            value: value.clone(),
            client: None,
        }
    }

    #[inline]
    fn with_live_client<R>(&self, f: impl FnOnce(&ClientState) -> R) -> Option<R> {
        if let Some(c) = &self.client {
            if !c.is_closed() {
                return Some(f(c));
            }
        }
        if let Value::Str(u) = &self.url {
            if let Some(c) = get_client(u) {
                return Some(f(&c));
            }
        }
        None
    }

    pub fn url(&self) -> Option<String> {
        match &self.url { Value::Str(s) => Some(s.to_string()), _ => None }
    }

    /// The `Value` handle the untyped generated handlers take.
    pub fn as_value(&self) -> Value { self.value.clone() }
    /// Is this handle's url still served by a registered, open client (`this.clients[client.url] === client`)?
    pub fn is_current(&self) -> bool { self.url.as_str().is_some_and(|u| get_client(u).is_some()) }

    pub fn resolve<'k>(&self, value: impl Into<Value>, hash: impl Into<Option<&'k str>>) -> Value {
        let value = value.into();
        if let Some(h) = hash.into() {
            self.with_live_client(|c| c.resolve(h, value.clone()));
        }
        value
    }
    pub fn reject<'k>(&self, err: impl Into<Value>, hash: impl Into<Option<&'k str>>) -> Value {
        let err = err.into();
        let h = hash.into();
        self.with_live_client(|c| match h {
            Some(h) => c.reject(h, err.clone()),
            None => c.reject_pending_futures(err.clone()),
        });
        err
    }
    pub fn resolve_ohlcv<'k>(&self, tick: OhlcvTick, hash: impl Into<Option<&'k str>>) {
        if let Some(h) = hash.into() {
            self.with_live_client(|c| c.resolve_ohlcv(h, tick));
        }
    }
    pub fn resolve_list<'k>(&self, list: List, hash: impl Into<Option<&'k str>>) {
        if let Some(h) = hash.into() {
            self.with_live_client(|c| c.resolve_list(h, list));
        }
    }
    pub fn resolve_dict<'k>(&self, dict: Dict, hash: impl Into<Option<&'k str>>) {
        if let Some(h) = hash.into() {
            self.with_live_client(|c| c.resolve_dict(h, dict));
        }
    }
    pub fn send(&self, args: &[Value]) -> Value {
        self.with_live_client(|c| {
            let payload = match args.get(0) {
                Some(Value::Str(s)) => s.to_string(),
                Some(v) => serde_json::Value::from(v).to_string(),
                None => String::new(),
            };
            c.send_text(payload);
        });
        Value::Null
    }
    pub fn reset(&self, error: impl Into<Value>) -> Value {
        let error = error.into();
        self.with_live_client(|c| {
            if matches!(error, Value::Null) {
                c.reset();
            } else {
                c.reset_with_error(error);
            }
        });
        Value::Null
    }
    pub fn on_pong(&self) {
        self.with_live_client(|c| c.on_pong());
    }
    pub fn set_last_pong(&self, ts: impl crate::value::ScalarArg) {
        if let Some(ms) = scalar_as_i64(ts) {
            self.with_live_client(|c| c.set_last_pong(ms));
        }
    }
    pub fn set_keep_alive(&self, ms: impl crate::value::ScalarArg) {
        if let Some(ka) = scalar_as_i64(ms) {
            self.with_live_client(|c| c.set_keep_alive(ka));
        }
    }
    pub fn as_map(&self) -> Option<&indexmap::IndexMap<String, Value>> {
        self.value.as_map()
    }

    /// `delete client.subscriptions[key]`: drops the live client's entry and
    /// the handle's snapshot entry.
    pub fn remove_subscription<'k>(&mut self, key: impl Into<Option<&'k str>>) {
        if let Some(k) = key.into() {
            crate::value::try_ws_subs_remove(&self.subscriptions, k);
            Arc::make_mut(&mut self.subscriptions).shift_remove(k);
        }
    }

    /// `delete client.futures[key]`: drops the live client's entry and the handle's snapshot entry.
    pub fn remove_future<'k>(&mut self, key: impl Into<Option<&'k str>>) {
        if let Some(k) = key.into() {
            self.with_live_client(|c| {
                c.with_mut(|core| {
                    if core.futures.remove(k) {
                        c.mark_futures_dirty(core);
                    }
                });
            });
            if let Value::Dict(m) = &mut self.futures {
                Arc::make_mut(m).shift_remove(k);
            }
        }
    }

    /// `delete client.rejections[key]`: drops the live client's entry and the handle's snapshot entry.
    pub fn remove_rejection<'k>(&mut self, key: impl Into<Option<&'k str>>) {
        if let Some(k) = key.into() {
            self.with_live_client(|c| {
                c.with_mut(|core| {
                    if core.rejections.remove(k).is_some() {
                        c.refresh_has_settled(core);
                    }
                });
            });
            if let Value::Dict(m) = &mut self.rejections {
                Arc::make_mut(m).shift_remove(k);
            }
        }
    }

    /// `client.subscriptions[key] = val`: writes the live client and the handle's snapshot.
    /// ral-51s: the key is `impl ValueKey` (a boxed `&Value`, or a typed `&str` / `Option<&str>` boxed to the same key).
    pub fn add_subscription(&mut self, key: impl crate::value::ValueKey, val: Value) {
        let m = &mut self.subscriptions;
        key.with_key(|key| match key {
            Value::Str(k) => {
                crate::value::try_ws_subs_write(m, k, &val);
                // keep the snapshot entry what the live read serves: a dict carries its `__ws_sub_ref` back-reference
                let val = match (val, &self.url) {
                    (Value::Dict(mut d), Value::Str(u)) => { Arc::make_mut(&mut d).insert("__ws_sub_ref".to_string(), Value::Str(format!("{}\u{1}{}", u, k).into())); Value::Dict(d) }
                    (v, _) => v,
                };
                Arc::make_mut(m).insert(k.to_string(), val);
            }
            // a non-string key is stored under its text
            other => { Arc::make_mut(m).insert(other.to_string(), val); }
        })
    }
    /// `sub[key] = val` on a subscription dict read from `client.subscriptions`: persists to the live client and updates `sub`.
    pub fn set_subscription_field(&self, sub: &mut Value, key: impl crate::value::ValueKey, val: Value) {
        key.with_key(|k| crate::value::ws_sub_field_insert(sub, k, val));
    }
    /// `client.subscriptions|futures` as the live registry serves it now (what `get_value(&client, ..)` reads),
    /// so a key test after another writer touched the client sees that write; the snapshot without a url.
    fn field(&self, k: &str) -> Option<Value> {
        if matches!(self.url, Value::Str(_)) {
            Some(match self.with_live_client(|c| match k {
                "futures" => c.futures_value(),
                "rejections" => c.rejections_value(),
                _ => c.subscriptions_value(),
            }) {
                Some(v) => v,
                None => Value::Map(indexmap::IndexMap::new()),
            })
        } else {
            None
        }
    }
    /// `key in client.subscriptions`, read live.
    pub fn has_subscription<'k>(&self, key: impl Into<Option<&'k str>>) -> bool { let key: Option<&str> = key.into(); key.is_some_and(|k| self.live_subscriptions().contains_key(k)) }
    /// `client.subscriptions[key]` (Null when absent).
    pub fn get_subscription<'k>(&self, key: impl Into<Option<&'k str>>) -> Value { let key: Option<&str> = key.into(); key.and_then(|k| self.live_subscriptions().get(k).cloned()).unwrap_or(Value::Null) }
    /// The live registry's subscriptions map; the handle's snapshot without a url.
    fn live_subscriptions(&self) -> crate::value::Dict {
        match self.field("subscriptions") { Some(Value::Dict(m)) => m, _ => Arc::clone(&self.subscriptions) }
    }
    /// `Object.keys(client.subscriptions)` (internal tags filtered).
    pub fn subscription_keys(&self) -> Vec<Value> {
        self.live_subscriptions().keys().filter(|k| k.as_str() != "__ws_subs_url" && k.as_str() != "__ws_sub_ref").cloned().map(Value::from).collect()
    }
    /// `Object.values(client.subscriptions)` (internal tags filtered), read live.
    pub fn subscription_values(&self) -> Vec<Value> {
        self.live_subscriptions().iter().filter(|(k, _)| k.as_str() != "__ws_subs_url" && k.as_str() != "__ws_sub_ref").map(|(_, v)| v.to_owned()).collect()
    }
    /// `key in client.futures`, read from the handle's snapshot.
    pub fn has_future<'k>(&self, key: impl Into<Option<&'k str>>) -> bool { handle_has(self.field("futures").as_ref().unwrap_or(&self.futures), key.into()) }
    /// `client.futures[key]` (Null when absent).
    pub fn get_future<'k>(&self, key: impl Into<Option<&'k str>>) -> Flight { Flight::from(&handle_get(self.field("futures").as_ref().unwrap_or(&self.futures), key.into())) }
    /// `Object.keys(client.futures)`.
    pub fn future_keys(&self) -> Vec<Value> {
        let live = self.field("futures");
        live.as_ref().unwrap_or(&self.futures).as_map().into_iter().flat_map(indexmap::IndexMap::keys).cloned().map(Value::from).collect()
    }
    /// `key in client.rejections`, read live.
    pub fn has_rejection<'k>(&self, key: impl Into<Option<&'k str>>) -> bool { handle_has(self.field("rejections").as_ref().unwrap_or(&self.rejections), key.into()) }
    pub fn future(&self, hash: impl Into<Value>) -> Flight {
        let hash = match hash.into() {
            Value::Str(h) => h.to_string(),
            _ => return Flight::default(),
        };
        let url = self.url();
        let led = url.as_deref().is_some_and(|u| begin_flight(u, &hash));
        Flight { url, hash: Some(hash), led, entry: false }
    }
    pub fn reusable_future(&self, hash: impl Into<Value>) -> Flight {
        self.future(hash)
    }
}

/// Open-or-join the single-flight for `hash` on `url`, creating the registry
/// slot if the client has not been dialed yet (venue `authenticate` parks its
/// flights on a never-dialed pseudo-url, because the real user-data url embeds
/// the credential the flight is fetching).
fn begin_flight(url: &str, hash: &str) -> bool {
    ensure_slot(url).flight_begin(hash)
}


/// The `Value` a `client.future ()` / `client.reusableFuture ()` call hands
/// back: enough to find the flight again (its client's url + the hash).
pub fn flight_handle(url: &str, hash: &str, led: bool) -> Value {
    Value::from(Flight { url: Some(url.to_string()), hash: Some(hash.to_string()), led, entry: false })
}

/// A single-flight handle from `client.future ()`, `client.reusableFuture ()`, or `client.futures[hash]`.
/// Await with `ws_await_flight`; `resolve` / `reject` settle its own hash when no explicit hash is given.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Flight {
    pub url: Option<String>,
    pub hash: Option<String>,
    pub led: bool,
    pub entry: bool,
}

impl Flight {
    pub fn from_value(v: &Value) -> Flight { Flight::from(v) }
    /// Settles this flight directly on its client.
    pub fn resolve<'k>(&self, value: impl Into<Value>, hash: impl Into<Option<&'k str>>) -> Value {
        let value = value.into();
        if let Some(u) = self.url.as_deref() {
            if let Some(c) = get_client(u) {
                let h = if self.entry { self.hash.as_deref() } else { hash.into().or(self.hash.as_deref()) };
                if let Some(h) = h {
                    c.resolve(h, value.clone());
                }
            }
        }
        value
    }
    pub fn reject<'k>(&self, err: impl Into<Value>, hash: impl Into<Option<&'k str>>) -> Value {
        let err = err.into();
        if let Some(u) = self.url.as_deref() {
            if let Some(c) = get_client(u) {
                let h = if self.entry { self.hash.as_deref() } else { hash.into().or(self.hash.as_deref()) };
                match h {
                    Some(h) => c.reject(h, err.clone()),
                    None if !self.entry => c.reject_pending_futures(err.clone()),
                    None => {}
                }
            }
        }
        err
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
        let led = matches!(v.at("__ws_flight_led"), Value::Bool(true));
        let entry = matches!(v.at("__ws_flight_hash"), Value::Null) && future_hash_of(v).is_some();
        Flight { url: url_of(v), hash: flight_hash_of(v), led, entry }
    }
}

impl From<&Flight> for Flight {
    fn from(f: &Flight) -> Flight { Flight { url: f.url.as_deref().map(str::to_owned), hash: f.hash.as_deref().map(str::to_owned), led: f.led, entry: f.entry } }
}

/// The hash a flight handle refers to. Accepts the `futures_value ()` handle
/// shape too, so `client.futures[hash]` entries can be awaited as well.
fn flight_hash_of(handle: &Value) -> Option<String> {
    for key in ["__ws_flight_hash", "__ws_future_hash"] {
        if let Value::Str(h) = handle.at(key) {
            return Some(h.to_string());
        }
    }
    None
}

/// Await a flight handle — the port of TS's `await client.future (hash)` and
/// of the trailing `await future` a single-flight leader runs after settling.
///
/// Returns the resolved value; a rejected flight panics with the error, which
/// is how the port rethrows (the drive loop does the same with `take_settled`).
/// A handle that names no flight returns `Value::Null` rather than hanging.
pub async fn ws_await_flight(handle: impl Into<Flight>) -> Value {
    let handle: Flight = handle.into();
    let (url, hash) = match (handle.url, handle.hash) {
        (Some(u), Some(h)) => (u, h),
        _ => return Value::Null,
    };
    let client = match get_client(&url) {
        Some(c) => c,
        None => return Value::Null,
    };
    let settled = client.flight_peek(&hash);
    // The leader: its own `client.resolve ()` has already run by the time it
    // reaches its trailing await, so take the value and go. Waiting here would
    // deadlock the (common) case where the venue took the lead and then found
    // it had nothing to do.
    let led = handle.led;
    if led || !client.flight_is_open(&hash) {
        return match settled {
            Some(Ok(v)) => v,
            Some(Err(e)) => panic!("{e}"),
            // A flight that never opened is not an error — the value it would
            // have carried is already in the venue's own cache, which is what
            // the caller reads next.
            None => Value::Null,
        };
    }
    let budget = if client.is_mock() {
        std::time::Duration::from_millis(1500)
    } else {
        std::time::Duration::from_secs(60)
    };
    let deadline = tokio::time::Instant::now() + budget;
    loop {
        // Arm the wakeup before peeking, so a settle racing this loop is never
        // missed (same pattern as `next_message`).
        let mut rx = client.waiter();
        if let Some(res) = client.flight_peek(&hash) {
            return match res {
                Ok(v) => v,
                Err(e) => panic!("{e}"),
            };
        }
        if !client.flight_is_open(&hash) {
            // Closed without a value (reset between fixture cases).
            return Value::Null;
        }
        if tokio::time::timeout_at(deadline, rx.changed()).await.is_err() {
            panic!(
                "[NetworkError] timed out waiting for the in-flight '{}' on {}",
                hash, url
            );
        }
    }
}

/// Extract the `url` from a client-handle `Value` (`Map{"url": ...}`).
fn url_of(client: &Value) -> Option<String> {
    match client.at("url") {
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
        Some(k) => map.at(k).to_owned(),
        None => Value::Null,
    }
}

/// Extract the hash a future handle (`client.futures[hash]`) resolves/rejects.
fn future_hash_of(client: &Value) -> Option<String> {
    match client.at("__ws_future_hash") {
        Value::Str(s) => Some(s.to_string()),
        _ => None,
    }
}

fn scalar_as_i64(arg: impl crate::value::ScalarArg) -> Option<i64> {
    match arg.scalar() {
        crate::value::ScalarRef::Num(Value::Int(n)) => Some(n),
        crate::value::ScalarRef::Num(Value::Float(f)) if f.is_finite() => Some(f as i64),
        crate::value::ScalarRef::Str(s) => s.parse::<i64>().ok()
            .or_else(|| s.parse::<f64>().ok().filter(|f| f.is_finite()).map(|f| f as i64)),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // a non-map handle reads nothing; a map without both registries reads its own snapshot fields
    #[test]
    fn from_value_reads_the_snapshot_fields_of_a_plain_map() {
        let none = ClientHandle::from_value(&Value::Null);
        assert_eq!((none.url, none.futures, none.rejections), (Value::Null, Value::Null, Value::Null));
        assert!(none.subscriptions.is_empty());
        let subs = || { let mut s = indexmap::IndexMap::new(); s.insert("a".to_string(), Value::Int(1)); Value::Map(s) };
        let mut m = indexmap::IndexMap::new();
        m.insert("url".to_string(), Value::Str("wss://from-value.test".to_string().into()));
        m.insert("subscriptions".to_string(), subs());
        let plain = ClientHandle::from_value(&Value::Map(m));
        assert_eq!(plain.url, Value::Str("wss://from-value.test".to_string().into()));
        assert_eq!(Value::Dict(plain.subscriptions), subs());
        assert_eq!((plain.futures, plain.rejections), (Value::Null, Value::Null));
    }

    // ral-51s: a typed `&str` / `Option<&str>` key writes the same entry the boxed `&Value` key wrote
    #[test]
    fn add_subscription_str_key_matches_the_boxed_key() {
        let mut boxed = ClientHandle::from_value(&Value::Null);
        let mut typed = ClientHandle::from_value(&Value::Null);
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

    // The transpiled `client.reset(error)` path (`ClientHandle::reset` →
    // `reset_with_error`) rejects pending futures while keeping already-delivered
    // values intact so a watcher about to wake does not lose its payload.
    // An arg-less `client.reset()` arrives with `Value::Null` and falls back to a
    // silent wipe instead of rejecting waiters with a null error.
    #[test]
    fn handle_reset_rejects_pending_futures() {
        let url = "ws://reset-with-error.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        client.note_futures(&["pending".to_string(), "delivered".to_string()]);
        client.resolve("delivered", Value::Str("payload".into()));

        let handle = ClientHandle::from_value(&client_value(url));
        let error = Value::Str("[InvalidNonce] gap detected".into());
        handle.reset(error.clone());

        // The pending waiter fails fast with the reset error…
        assert_eq!(
            client.take_settled(&["pending".to_string()]),
            Some(Err(error))
        );
        // …while the already-delivered value still reaches its waiter.
        assert_eq!(
            client.take_settled(&["delivered".to_string()]),
            Some(Ok(Value::Str("payload".into())))
        );
        assert!(!client.has_pending_futures());

        // Arg-less reset: silent wipe, nothing settled with a null error.
        client.note_futures(&["pending2".to_string()]);
        handle.reset(Value::Null);
        assert_eq!(client.take_settled(&["pending2".to_string()]), None);
        assert!(!client.has_pending_futures());

        drop_client(url);
    }

    #[test]
    fn set_last_pong_and_keep_alive_update_live_client() {
        let url = "ws://last-pong-keep-alive.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        let handle = ClientHandle::from_value(&client_value(url));
        handle.set_last_pong(1_700_000_123_i64);
        assert_eq!(client.with(|c| c.last_pong_ms), 1_700_000_123_i64);
        handle.set_last_pong(&Value::Str("1700000456".into()));
        assert_eq!(client.with(|c| c.last_pong_ms), 1_700_000_456_i64);
        handle.set_last_pong(&Value::Null);
        assert_eq!(client.with(|c| c.last_pong_ms), 1_700_000_456_i64);
        handle.set_keep_alive(&Value::Int(18_000));
        assert_eq!(client.with(|c| c.keep_alive_ms), Some(18_000));
        handle.set_keep_alive(25_000_i64);
        assert_eq!(client.with(|c| c.keep_alive_ms), Some(25_000));
        drop_client(url);
    }

    // One frame settling two hashes of a multi-hash watch: the read returns one,
    // and the next read waits for a new frame instead of returning the other.
    #[test]
    fn take_settled_drops_other_hashes_of_the_same_watch() {
        let url = "ws://multi-hash-take.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        let hashes = vec!["orders:BTC".to_string(), "orders:ETH".to_string()];
        client.note_futures(&hashes);
        client.resolve("orders:BTC", Value::Int(1));
        client.resolve("orders:ETH", Value::Int(1));
        assert_eq!(client.take_settled(&hashes), Some(Ok(Value::Int(1))));
        assert_eq!(client.take_settled(&hashes), None);
        // a hash outside the watch keeps its value
        client.resolve("orders:XRP", Value::Int(2));
        client.resolve("orders:BTC", Value::Int(3));
        assert_eq!(client.take_settled(&hashes), Some(Ok(Value::Int(3))));
        assert_eq!(client.take_settled(&["orders:XRP".to_string()]), Some(Ok(Value::Int(2))));
        drop_client(url);
    }

    fn ohlcv_tick(symbol: &str) -> OhlcvTick {
        let mut stored = crate::pro::cache::ArrayCacheByTimestamp::new(Value::Int(10));
        stored.append(Value::from(vec![Value::Int(1), Value::Float(2.5)]));
        OhlcvTick { symbol: Some(symbol.into()), timeframe: Some("1m".into()), stored: Some(stored) }
    }

    // A typed OHLCV resolve reaches only a typed waiter, intact, and is consumed once.
    #[test]
    fn resolve_ohlcv_settles_typed_waiter_only() {
        let url = "ws://ohlcv-resolve.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        let hashes = vec!["ohlcv::BTC/USDT::1m".to_string()];
        client.note_futures(&hashes);
        ClientHandle::from_value(&client_value(url)).resolve_ohlcv(ohlcv_tick("BTC/USDT"), hashes[0].as_str());
        assert_eq!(client.take_settled(&hashes), None);
        let t = client.take_settled_as::<OhlcvTick>(&hashes).expect("settled").expect("resolved");
        assert_eq!((t.symbol.as_deref(), t.timeframe.as_deref()), (Some("BTC/USDT"), Some("1m")));
        assert_eq!(t.stored.map(|c| c.size()), Some(1));
        assert_eq!(client.take_settled_as::<OhlcvTick>(&hashes), None);
        // and a Value resolve on the same hash is not seen by a typed waiter
        client.resolve(&hashes[0], Value::Int(7));
        assert_eq!(client.take_settled_as::<OhlcvTick>(&hashes), None);
        assert_eq!(client.take_settled(&hashes), Some(Ok(Value::Int(7))));
        drop_client(url);
    }

    // A typed List resolve reaches only a typed List waiter, intact, and is consumed once.
    #[test]
    fn resolve_list_settles_typed_waiter_only() {
        let url = "ws://list-resolve.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        let hashes = vec!["ticker24h".to_string()];
        client.note_futures(&hashes);
        let payload: List = std::sync::Arc::new(vec![Value::Int(42)]);
        ClientHandle::from_value(&client_value(url)).resolve_list(std::sync::Arc::clone(&payload), hashes[0].as_str());
        assert_eq!(client.take_settled(&hashes), None);
        let got = client.take_settled_as::<List>(&hashes).expect("settled").expect("resolved");
        assert_eq!(got, payload);
        assert_eq!(client.take_settled_as::<List>(&hashes), None);
        client.resolve(&hashes[0], Value::Int(9));
        assert_eq!(client.take_settled_as::<List>(&hashes), None);
        assert_eq!(client.take_settled(&hashes), Some(Ok(Value::Int(9))));
        drop_client(url);
    }

    #[test]
    fn resolve_dict_settles_typed_and_value_waiters() {
        let url = "ws://dict-resolve.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        let hashes = vec!["ticker::BTC/USDT".to_string()];
        client.note_futures(&hashes);
        let mut m = indexmap::IndexMap::new();
        m.insert("symbol".to_string(), Value::Str("BTC/USDT".into()));
        let payload: Dict = std::sync::Arc::new(m);
        ClientHandle::from_value(&client_value(url)).resolve_dict(std::sync::Arc::clone(&payload), hashes[0].as_str());
        let got = client.take_settled_as::<Dict>(&hashes).expect("settled").expect("resolved");
        assert_eq!(got, payload);
        assert_eq!(client.take_settled_as::<Dict>(&hashes), None);
        client.resolve(&hashes[0], Value::Dict(std::sync::Arc::clone(&payload)));
        let from_val = client.take_settled_as::<Dict>(&hashes).expect("settled").expect("resolved");
        assert_eq!(from_val, payload);
        drop_client(url);
    }

    // Rejections are shared: reject, reject-all and reset(error) wake a typed waiter with the error.
    #[test]
    fn ohlcv_waiter_observes_rejections() {
        let url = "ws://ohlcv-reject.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        let h = vec!["ohlcv::a".to_string()];
        client.note_futures(&h);
        let err = || Value::Str("[ExchangeError] boom".into());
        client.resolve_ohlcv(&h[0], ohlcv_tick("A"));
        client.reject(&h[0], err());
        assert_eq!(client.take_settled_as::<OhlcvTick>(&h), Some(Err(err())));
        // as with `resolve`, the value under the rejection is still delivered next
        let t = client.take_settled_as::<OhlcvTick>(&h).expect("kept").expect("value");
        assert_eq!(t.symbol.as_deref(), Some("A"));
        client.note_futures(&h);
        client.reject_pending_futures(err());
        assert_eq!(client.take_settled_as::<OhlcvTick>(&h), Some(Err(err())));
        client.note_futures(&h);
        ClientHandle::from_value(&client_value(url)).reset(err());
        assert_eq!(client.take_settled_as::<OhlcvTick>(&h), Some(Err(err())));
        drop_client(url);
    }

    // reset(error) keeps a delivered-but-not-taken typed value; reset() and mock_setup drop it.
    #[test]
    fn ohlcv_store_cleared_with_resolved() {
        let url = "ws://ohlcv-reset.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        let h = vec!["ohlcv::late".to_string()];
        client.note_futures(&h);
        client.resolve_ohlcv(&h[0], ohlcv_tick("LATE"));
        client.reset_with_error(Value::Str("[NetworkError] gap".into()));
        let t = client.take_settled_as::<OhlcvTick>(&h).expect("kept").expect("value");
        assert_eq!(t.symbol.as_deref(), Some("LATE"));
        client.resolve_ohlcv(&h[0], ohlcv_tick("X"));
        client.reset();
        assert_eq!(client.take_settled_as::<OhlcvTick>(&h), None);
        client.resolve_ohlcv(&h[0], ohlcv_tick("Y"));
        mock_setup(url);
        assert_eq!(client.take_settled_as::<OhlcvTick>(&h), None);
        drop_client(url);
    }

    // A late await (resolve before the waiter polls) still gets the value; a handle without a hash is a no-op.
    #[test]
    fn ohlcv_late_await_and_missing_hash() {
        let url = "ws://ohlcv-late.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        let h = vec!["ohlcv::x".to_string(), "ohlcv::y".to_string()];
        ClientHandle::from_value(&client_value(url)).resolve_ohlcv(ohlcv_tick("Y"), "ohlcv::y");
        ClientHandle::from_value(&client_value(url)).resolve_ohlcv(ohlcv_tick("Z"), None::<&str>);
        ClientHandle::from_value(&Value::Null).resolve_ohlcv(ohlcv_tick("N"), "ohlcv::x");
        client.note_futures(&h);
        let t = client.take_settled_as::<OhlcvTick>(&h).expect("late").expect("value");
        assert_eq!(t.symbol.as_deref(), Some("Y"));
        assert_eq!(client.take_settled_as::<OhlcvTick>(&h), None);
        assert_eq!(OhlcvTick::default(), OhlcvTick { symbol: None, timeframe: None, stored: None });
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
            let msg = client.next_message().await.expect("message before close");
            let last = msg.at("last").to_owned();
            if let Value::Str(s) = &last {
                client.resolve("ticker", Value::Str(s.clone()));
            }
            if let Some(Ok(Value::Str(v))) = client.take_settled(&["ticker".to_string()]) {
                lasts.push(v);
            }
        }
        assert_eq!(lasts, vec!["100.5", "101.0", "101.5"]);

        // Field snapshots the transpiled code reads off the client handle.
        let subs = client.subscriptions_value();
        assert_eq!(subs.at("ticker:BTC/USDT"), &Value::Bool(true));

        drop_client(&url);
    }

    // Record each dispatched price and resolve the same ticker hash on every frame.
    #[derive(Default)]
    struct TestWsCore {
        exchange: crate::exchange::Exchange,
        seen: Vec<Value>,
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
            args: &'a [Value],
        ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Value> + Send + 'a>> {
            Box::pin(async move {
                match method {
                    "handle_message" => {
                        let client = args.get(0).cloned().unwrap_or(Value::Null);
                        let message = args.get(1).cloned().unwrap_or(Value::Null);
                        let last = message.at("last").to_owned();
                        self.seen.push(last.clone());
                        ClientHandle::from_value(&client).resolve(last, "ticker");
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
        let mut core = TestWsCore::default();
        let result = ExchangeRuntime::watch(
            &mut core,
            url.as_str(),
            "ticker",
            Value::Str("{\"op\":\"subscribe\",\"channel\":\"ticker\"}".into()),
            "ticker",
            Value::Null,
        )
        .await;
        let prices = ["100.5", "101.0", "101.5"].map(Value::from);
        assert!(prices.starts_with(&core.seen));
        assert_eq!(core.seen.last(), Some(&result));
        drop_client(&url);
    }

    #[tokio::test]
    async fn watch_drive_loop_drains_inbound_backlog() {
        use crate::exchange::ExchangeRuntime;
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("ws://{}", listener.local_addr().unwrap());
        let (client, mut server) = tokio::join!(ensure_client(&url, None, true), async {
            let (stream, _) = listener.accept().await.unwrap();
            tokio_tungstenite::accept_async(stream).await.unwrap()
        });
        let client = client.expect("connect");
        for id in 1..=50 {
            let msg = format!(r#"{{"channel":"ticker","last":"{id}"}}"#);
            server.send(WsMessage::Text(msg)).await.unwrap();
        }
        // Wait for the reader, not just the sender, to finish the burst.
        tokio::time::timeout(std::time::Duration::from_secs(5), async {
            while client.inbound_len() < 50 {
                tokio::time::sleep(std::time::Duration::from_millis(1)).await;
            }
        }).await.expect("all 50 frames queued");

        let mut core = TestWsCore::default();
        let result = ExchangeRuntime::watch(&mut core, url.as_str(), "ticker", Value::Null, "ticker", Value::Null).await;
        assert_eq!(result, Value::from("50"));
        assert_eq!(core.seen, (1..=50).map(|id| Value::from(id.to_string())).collect::<Vec<_>>());
        assert_eq!(client.inbound_len(), 0);
        drop_client(&url);
    }

    #[tokio::test]
    async fn watch_drive_loop_idle_to_burst_caps_at_1024_frames() {
        use crate::exchange::ExchangeRuntime;
        struct IdleBurstCapCore {
            exchange: crate::exchange::Exchange,
            seen: Vec<Value>,
            frame1_entered: Arc<Notify>,
            burst_queued: Arc<Notify>,
        }
        impl std::ops::Deref for IdleBurstCapCore {
            type Target = crate::exchange::Exchange;
            fn deref(&self) -> &Self::Target { &self.exchange }
        }
        impl std::ops::DerefMut for IdleBurstCapCore {
            fn deref_mut(&mut self) -> &mut Self::Target { &mut self.exchange }
        }
        impl crate::exchange::DerivedExchange for IdleBurstCapCore {}
        impl crate::exchange_generated::ExchangeBase for IdleBurstCapCore {
            fn call_dynamic<'a>(
                &'a mut self,
                method: &'a str,
                args: &'a [Value],
            ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Value> + Send + 'a>> {
                Box::pin(async move {
                    match method {
                        "handle_message" => {
                            let client = args.get(0).cloned().unwrap_or(Value::Null);
                            let message = args.get(1).cloned().unwrap_or(Value::Null);
                            if self.seen.is_empty() {
                                self.frame1_entered.notify_one();
                                self.burst_queued.notified().await;
                            }
                            let last = message.at("last").to_owned();
                            self.seen.push(last.clone());
                            ClientHandle::from_value(&client).resolve(last, "ticker");
                            Value::Null
                        }
                        _ => self.call_dynamic_base(method, args).await,
                    }
                })
            }
        }

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("ws://{}", listener.local_addr().unwrap());
        let (client, mut server) = tokio::join!(ensure_client(&url, None, true), async {
            let (stream, _) = listener.accept().await.unwrap();
            let _ = stream.set_nodelay(true);
            tokio_tungstenite::accept_async(stream).await.unwrap()
        });
        let client = client.expect("connect");
        let frame1_entered = Arc::new(Notify::new());
        let burst_queued = Arc::new(Notify::new());
        let server_done = Arc::new(Notify::new());
        let f1_s = frame1_entered.clone();
        let bq_s = burst_queued.clone();
        let sd_s = server_done.clone();
        let client_s = client.clone();
        let server_task = tokio::spawn(async move {
            // Wait until the idle watch() is parked inside `next_message().await`
            // (which holds `inbound_rx` while awaiting `rx.recv().await`).
            tokio::time::timeout(std::time::Duration::from_secs(5), async {
                while !client_s.has_pending_futures() || client_s.inbound_rx.try_lock().is_ok() {
                    tokio::time::sleep(std::time::Duration::from_millis(1)).await;
                }
            }).await.expect("watch parked on idle next_message");
            // Send frame 1 to wake the idle watch, then queue 1,029 more frames
            // while frame 1 is paused inside handle_message (1,030 total).
            server.send(WsMessage::Text(r#"{"channel":"ticker","last":"1"}"#.to_string())).await.unwrap();
            f1_s.notified().await;
            for id in 2..=1030 {
                let msg = format!(r#"{{"channel":"ticker","last":"{id}"}}"#);
                server.send(WsMessage::Text(msg)).await.unwrap();
            }
            tokio::time::timeout(std::time::Duration::from_secs(5), async {
                while client_s.inbound_len() < 1029 {
                    tokio::time::sleep(std::time::Duration::from_millis(1)).await;
                }
            }).await.expect("all 1029 burst frames queued");
            bq_s.notify_one();
            sd_s.notified().await;
            drop(server);
        });

        let mut core = IdleBurstCapCore {
            exchange: crate::exchange::Exchange::default(),
            seen: Vec::new(),
            frame1_entered,
            burst_queued,
        };
        let result = ExchangeRuntime::watch(&mut core, url.as_str(), "ticker", Value::Null, "ticker", Value::Null).await;
        assert_eq!(result, Value::from("1024"));
        assert_eq!(core.seen.len(), 1024, "idle-to-burst wake must cap total frames at 1024, not 1025");
        assert_eq!(client.inbound_len(), 6);

        let result2 = ExchangeRuntime::watch(&mut core, url.as_str(), "ticker", Value::Null, "ticker", Value::Null).await;
        assert_eq!(result2, Value::from("1030"));
        assert_eq!(core.seen.len(), 1030);
        assert_eq!(client.inbound_len(), 0);

        server_done.notify_one();
        let _ = server_task.await;
        drop_client(&url);
    }

    #[tokio::test]
    async fn drop_client_unblocks_waiting_next_message() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("ws://{}", listener.local_addr().unwrap());
        let (client, _server) = tokio::join!(ensure_client(&url, None, true), async {
            let (stream, _) = listener.accept().await.unwrap();
            tokio_tungstenite::accept_async(stream).await.unwrap()
        });
        let client = client.expect("connect");
        let url_drop = url.clone();
        tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
            drop_client(&url_drop);
        });
        let got = tokio::time::timeout(std::time::Duration::from_secs(2), client.next_message())
            .await
            .expect("next_message should wake on drop_client");
        assert_eq!(got, None);
    }

    #[tokio::test]
    async fn watch_drive_loop_mock_mode_does_not_drain_preloaded_sequence() {
        use crate::exchange::ExchangeRuntime;
        let url = "ws://mock-preloaded-sequence.test";
        mock_setup(url);
        for id in ["1", "2", "3"] {
            mock_inject(url, parse_text(&format!(r#"{{"channel":"ticker","last":"{id}"}}"#)));
        }
        let mut core = TestWsCore::default();
        for expected in ["1", "2", "3"] {
            let result = ExchangeRuntime::watch(&mut core, url, "ticker", Value::Null, "ticker", Value::Null).await;
            assert_eq!(result, Value::from(expected));
        }
        assert!(!mock_has_queued_messages(url));
        drop_client(url);
    }

    #[test]
    fn drain_incoming_batch_respects_limit_after_close() {
        let url = "ws://closed-backlog.test";
        let client = ensure_slot(url);
        for id in 1..=3 {
            client.push_incoming(Value::Int(id));
        }
        drop_client(url);
        assert!(client.drain_incoming_batch(0).is_empty());
        assert_eq!(client.drain_incoming_batch(2), vec![Value::Int(1), Value::Int(2)]);
        assert_eq!(client.drain_incoming_batch(2), vec![Value::Int(3)]);
        assert!(!client.has_queued_messages());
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
        // Every waiter observes the value — settling must not consume it.
        c.resolve("auth", Value::Str("listen-key".into()));
        assert_eq!(
            ws_await_flight(&flight_handle(url, "auth", false)).await,
            Value::Str("listen-key".into())
        );
        assert_eq!(
            ws_await_flight(&flight_handle(url, "auth", false)).await,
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
    async fn a_leader_never_blocks_on_its_own_flight() {
        // A venue can take the lead and then find it has nothing to do — bitget
        // re-`authenticate`s on an already-subscribed client. Its trailing
        // `await future` must return, not wait for a settle that never comes.
        let url = "flight-test-leader";
        let c = ensure_slot(url);
        let led = c.flight_begin("authenticated");
        assert!(led);
        let started = std::time::Instant::now();
        assert_eq!(
            ws_await_flight(&flight_handle(url, "authenticated", led)).await,
            Value::Null
        );
        assert!(started.elapsed() < std::time::Duration::from_millis(200), "returned at once");
        // Having led once and settled, the value is still there for a re-await.
        c.resolve("authenticated", Value::Bool(true));
        let led2 = c.flight_begin("authenticated");
        assert_eq!(
            ws_await_flight(&flight_handle(url, "authenticated", led2)).await,
            Value::Bool(true),
            "a re-lead with no new work reports the last value"
        );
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

    #[tokio::test]
    async fn client_handle_future_and_flight_resolve_direct() {
        let url = "flight-test-handle-resolve";
        let c = ensure_slot(url);
        let ch = ClientHandle::from_value(&client_value(url));
        let leader = ch.future("auth");
        assert!(leader.led);
        let entry = ch.get_future("auth");
        assert!(entry.entry);
        entry.resolve(Value::Str("ok".into()), None);
        assert_eq!(ws_await_flight(&leader).await, Value::Str("ok".into()));
        assert!(!in_op_futures(&c, "auth"));
        drop_client(url);
    }

    #[tokio::test]
    async fn client_handle_reusable_future_resolve_and_reject_direct() {
        let url = "flight-test-reusable-direct";
        let c = ensure_slot(url);
        let ch = ClientHandle::from_value(&client_value(url));
        let leader = ch.reusable_future("auth");
        assert!(leader.led);
        ch.reusable_future("auth").resolve(Value::Str("ok".into()), None);
        assert_eq!(ws_await_flight(&leader).await, Value::Str("ok".into()));
        assert!(!in_op_futures(&c, "auth"));
        let other = ch.future("other");
        let failing = ch.reusable_future("err");
        assert!(other.led && failing.led);
        ch.reusable_future("err").reject(Value::Str("boom".into()), None);
        assert!(!in_op_futures(&c, "err"));
        assert!(in_op_futures(&c, "other"));
        drop_client(url);
    }

    /// The transpiled follower test, `messageHash in client.futures`.
    fn in_op_futures(c: &Arc<ClientState>, hash: &str) -> bool {
        !matches!(
            c.futures_value().at(hash),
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
        assert!(matches!(parse_binary(&gz), Value::Dict(_)));
    }

    #[test]
    fn json_frames_share_the_decoder_and_keep_frame_local_state() {
        use std::io::Write;
        let list = serde_json::json!(vec!["level"; 16]);
        let frame = format!(r#"[{{"id":18446744073709551615,"data":{list}}},{{"id":2,"data":{list}}},{{"data":[],"id":3}}]"#);
        let expected = Value::from(serde_json::from_str::<serde_json::Value>(&frame).unwrap());
        let mut gzip = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        let mut deflate = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::default());
        gzip.write_all(frame.as_bytes()).unwrap();
        deflate.write_all(frame.as_bytes()).unwrap();
        let mut previous = None;
        for value in [
            parse_text(&frame),
            parse_binary(frame.as_bytes()),
            parse_raw_binary(frame.as_bytes()),
            parse_binary(&gzip.finish().unwrap()),
            parse_binary(&deflate.finish().unwrap()),
        ] {
            assert_eq!(serde_json::Value::from(&value).to_string(), serde_json::Value::from(&expected).to_string());
            let Value::Arr(rows) = value else { panic!() };
            let data = |i: usize| {
                let Value::Dict(row) = &rows[i] else { panic!() };
                let Value::Arr(values) = &row["data"] else { panic!() };
                values.clone()
            };
            let first = data(0);
            assert!(std::sync::Arc::ptr_eq(&first, &data(1)));
            if let Some(last) = previous {
                assert!(!std::sync::Arc::ptr_eq(&last, &first));
            }
            previous = Some(first);
        }
    }

    #[test]
    fn malformed_frames_keep_their_transport_fallback() {
        let text = r#"{"x":1} trailing"#;
        assert_eq!(parse_text(text), Value::from(text.to_owned()));
        for bytes in [text.as_bytes(), b"pong", &[0xff, 0xfe]] {
            assert_eq!(parse_raw_binary(bytes), crate::exchange_stubs::bytes_to_value(bytes));
        }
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

    #[test]
    fn hot_resolved_spill_and_tls_snapshot_invalidation() {
        let url = "ws://hot-slot-tls.test";
        mock_setup(url);
        let client = get_client(url).expect("mock client");
        let h1 = vec!["a".to_string()];
        let h2 = vec!["b".to_string()];
        let both = vec!["a".to_string(), "b".to_string()];

        // Single-hash hot slot overwrites in-place and clears has_settled on take.
        assert!(!client.has_settled.load(Ordering::Acquire));
        client.resolve("a", Value::Int(1));
        client.resolve("a", Value::Int(2));
        assert!(client.with(|c| c.resolved.is_empty() && c.hot_resolved_val.is_some()));
        assert_eq!(client.take_settled(&h1), Some(Ok(Value::Int(2))));
        assert!(!client.has_settled.load(Ordering::Acquire));
        assert_eq!(client.take_settled(&h1), None);

        // Second distinct hash spills to HashMap, then drains back to empty.
        client.resolve("a", Value::Int(10));
        client.resolve("b", Value::Int(20));
        assert!(client.with(|c| c.hot_resolved_val.is_none() && c.resolved.len() == 2));
        assert_eq!(client.take_settled(&h2), Some(Ok(Value::Int(20))));
        assert!(client.has_settled.load(Ordering::Acquire));
        assert_eq!(client.take_settled(&both), Some(Ok(Value::Int(10))));
        assert!(!client.has_settled.load(Ordering::Acquire));

        // Thread-local ClientHandle snapshot cache refreshes immediately on sub/future writes.
        let cv = client.client_value();
        let ch1 = ClientHandle::from_value(&cv);
        assert!(!ch1.subscriptions.contains_key("sub1"));
        client.subscribe_once("sub1", Value::Bool(true));
        let ch2 = ClientHandle::from_value(&cv);
        assert!(ch2.subscriptions.contains_key("sub1"));
        client.note_futures(&h1);
        let ch3 = ClientHandle::from_value(&cv);
        assert!(!matches!(ch3.futures.at("a"), Value::Null));
        value_subs_remove(url, "sub1");
        let ch4 = ClientHandle::from_value(&cv);
        assert!(!ch4.subscriptions.contains_key("sub1"));

        drop_client(url);
    }

    #[test]
    fn fast_json_matches_decoder_on_small_objects() {
        let frame = r#"{"e":"depthUpdate","E":1700000000123,"big":18446744073709551615,"f":1.25,"esc":"a\nb","dup":1,"dup":2,"ok":true,"n":null,"b":[["95000.1","1.2"]]}"#;
        let fast = parse_text(frame);
        let full = crate::json_decoder::decode(frame).unwrap();
        assert_eq!(
            serde_json::Value::from(&fast).to_string(),
            serde_json::Value::from(&full).to_string()
        );
    }
}
