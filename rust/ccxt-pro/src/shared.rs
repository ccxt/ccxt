//! One canonical exchange state, with owned waits and a single parser per socket.
use crate::exchange_generated::ExchangeBase;
use crate::pro::{
    future::SharedFuture,
    ws_client::{self, ClientState},
};
use crate::{ExchangeError, Params, Result, Value};
use futures::{future::BoxFuture, FutureExt};
use std::{
    cell::RefCell,
    collections::HashMap,
    future::Future,
    pin::Pin,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex, Weak,
    },
    task::{Context, Poll},
};
use tokio::{
    sync::{watch, Mutex as AsyncMutex, OwnedMutexGuard},
    task::JoinHandle,
};

/// Opt-in concurrent session; the crate-root Binance retains its concrete API.
#[cfg(feature = "binance")]
pub type Binance = Shared<crate::pro::binance::Binance>;
#[cfg(feature = "binanceusdm")]
pub type Binanceusdm = Shared<crate::pro::binanceusdm::Binanceusdm>;

pub trait ConcurrentCore: ExchangeBase + 'static {
    fn create(config: Option<Value>) -> Self;
    fn dispatch_frame(&mut self, client: Value, message: Value);
    /// Generated against the concrete venue layer, not ExchangeBase's default.
    fn request_cost(
        &self,
        api: Value,
        method: Value,
        path: Value,
        params: Value,
        config: Value,
    ) -> Value;
    fn call_shared<'a>(
        session: &'a Shared<Self>,
        method: &'a str,
        args: Vec<Value>,
    ) -> BoxFuture<'a, Value>;
}

pub struct Shared<C: ConcurrentCore> {
    inner: Arc<Session<C>>,
    lease: Option<Arc<Lease<C>>>,
}
struct Session<C: ConcurrentCore> {
    id: u64,
    core: Mutex<C>,
    execution: Arc<AsyncMutex<()>>,
    loading: AsyncMutex<()>,
    closing: AsyncMutex<()>,
    closed: AtomicBool,
    shutdown: watch::Sender<bool>,
    drivers: Mutex<HashMap<String, JoinHandle<()>>>,
    jobs: Mutex<Vec<JoinHandle<()>>>,
    scheduler: Mutex<Option<JoinHandle<()>>>,
    stopping: Mutex<Vec<Arc<ClientState>>>,
}
struct Lease<C: ConcurrentCore>(Weak<Session<C>>);
impl<C: ConcurrentCore> Drop for Lease<C> {
    fn drop(&mut self) {
        if let Some(inner) = self.0.upgrade() {
            inner.stop();
        }
    }
}
impl<C: ConcurrentCore> Clone for Shared<C> {
    fn clone(&self) -> Self {
        Self {
            inner: self.inner.clone(),
            lease: self.lease.clone(),
        }
    }
}
impl<C: ConcurrentCore> Session<C> {
    fn stop(&self) {
        if self.closed.swap(true, Ordering::AcqRel) {
            return;
        }
        self.shutdown.send_replace(true);
        if let Some(task) = self.scheduler.lock().unwrap().as_ref() {
            task.abort();
        }
        for task in self.drivers.lock().unwrap().values() {
            task.abort();
        }
        for task in self.jobs.lock().unwrap().iter() {
            task.abort();
        }
        let clients = self.core.lock().unwrap().begin_close();
        self.stopping.lock().unwrap().extend(clients);
    }
}

thread_local! {static EXECUTING:RefCell<Vec<u64>>=const {RefCell::new(Vec::new())};}
tokio::task_local! {static DISPATCH:Vec<(u64,String)>;}
struct Execution;
impl Execution {
    fn enter(id: u64) -> Self {
        EXECUTING.with(|stack| stack.borrow_mut().push(id));
        Self
    }
}
impl Drop for Execution {
    fn drop(&mut self) {
        EXECUTING.with(|stack| {
            stack.borrow_mut().pop();
        });
    }
}

/// The permit protects only a poll, never a pending I/O operation. Core borrows
/// are separately confined to synchronous with_core calls by the borrow checker.
#[cfg_attr(
    not(any(feature = "binance", feature = "binanceusdm")),
    allow(dead_code)
)]
pub(crate) struct Operation<F> {
    id: u64,
    gate: Arc<AsyncMutex<()>>,
    inner: Pin<Box<F>>,
    acquire: Option<BoxFuture<'static, OwnedMutexGuard<()>>>,
}
impl<F: Future> Future for Operation<F> {
    type Output = F::Output;
    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        let this = self.get_mut();
        if EXECUTING.with(|stack| stack.borrow().contains(&this.id)) {
            return this.inner.as_mut().poll(cx);
        }
        if this.acquire.is_none() {
            this.acquire = Some(Box::pin(this.gate.clone().lock_owned()));
        }
        let permit = match this.acquire.as_mut().unwrap().as_mut().poll(cx) {
            Poll::Pending => return Poll::Pending,
            Poll::Ready(permit) => permit,
        };
        this.acquire = None;
        let _permit = permit;
        let _execution = Execution::enter(this.id);
        this.inner.as_mut().poll(cx)
    }
}

async fn stopped(mut receiver: watch::Receiver<bool>) {
    if !*receiver.borrow() {
        let _ = receiver.changed().await;
    }
}

impl<C: ConcurrentCore> Shared<C> {
    pub fn new(config: Option<Value>) -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let (shutdown, _) = watch::channel(false);
        #[allow(deprecated)]
        let id = NEXT
            .fetch_update(Ordering::Relaxed, Ordering::Relaxed, |id| id.checked_add(1))
            .expect("concurrent session id space exhausted");
        let inner = Arc::new(Session {
            id,
            core: Mutex::new(C::create(config)),
            execution: Arc::new(AsyncMutex::new(())),
            loading: AsyncMutex::new(()),
            closing: AsyncMutex::new(()),
            closed: AtomicBool::new(false),
            shutdown,
            drivers: Mutex::new(HashMap::new()),
            jobs: Mutex::new(vec![]),
            scheduler: Mutex::new(None),
            stopping: Mutex::new(vec![]),
        });
        Self {
            lease: Some(Arc::new(Lease(Arc::downgrade(&inner)))),
            inner,
        }
    }
    pub fn with_config(config: crate::Config) -> Self {
        Self::new(config.into_option())
    }
    pub fn is_closed(&self) -> bool {
        self.inner.closed.load(Ordering::Acquire)
    }
    pub(crate) fn check_open(&self) -> Result<()> {
        if self.is_closed() {
            Err(ExchangeError::new(
                "ExchangeClosedByUser",
                "exchange was closed by the user",
            ))
        } else {
            Ok(())
        }
    }
    #[doc(hidden)]
    pub fn with_core<R>(&self, apply: impl FnOnce(&mut C) -> R) -> R {
        // Convert generated error panics only after releasing the mutex. Normal
        // API failures must not poison the canonical state for other callers.
        let outcome = {
            let mut core = self.inner.core.lock().unwrap();
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| apply(&mut core)))
        };
        match outcome {
            Ok(value) => value,
            Err(error) => std::panic::resume_unwind(error),
        }
    }
    #[cfg_attr(
        not(any(feature = "binance", feature = "binanceusdm")),
        allow(dead_code)
    )]
    pub(crate) fn operation<F: Future>(&self, future: F) -> Operation<F> {
        self.start_scheduler();
        Operation {
            id: self.inner.id,
            gate: self.inner.execution.clone(),
            inner: Box::pin(future),
            acquire: None,
        }
    }
    pub fn client<'a>(&self, url: impl Into<Option<&'a str>>) -> Value {
        if let Err(error) = self.check_open() {
            panic!("{error}");
        }
        self.with_core(|core| core.client(url))
    }
    pub fn set_markets(&self, markets: Value, args: &[Value]) -> Value {
        self.with_core(|core| core.set_markets(markets, args))
    }
    pub async fn close(&self) {
        let _closing = self.inner.closing.lock().await;
        self.inner.stop();
        // A scheduler already in a synchronous poll may have just spawned a
        // job. Join it before collecting jobs, so close cannot miss that job.
        let scheduler = self.inner.scheduler.lock().unwrap().take();
        if let Some(task) = scheduler {
            let _ = task.await;
        }
        let drivers: Vec<_> = self
            .inner
            .drivers
            .lock()
            .unwrap()
            .drain()
            .map(|(_, task)| task)
            .collect();
        let jobs = std::mem::take(&mut *self.inner.jobs.lock().unwrap());
        for task in drivers.into_iter().chain(jobs) {
            task.abort();
            let _ = task.await;
        }
        let clients = self.inner.stopping.lock().unwrap().clone();
        for client in clients {
            client.wait_stopped().await;
        }
        self.inner.stopping.lock().unwrap().clear();
    }
    fn start_scheduler(&self) {
        if self.is_closed() {
            return;
        }
        let mut slot = self.inner.scheduler.lock().unwrap();
        if slot.is_some() || self.is_closed() {
            return;
        }
        let weak = Arc::downgrade(&self.inner);
        let notify = self.with_core(|core| core.deferred_notifier());
        let shutdown = self.inner.shutdown.subscribe();
        *slot = Some(tokio::spawn(async move {
            loop {
                let notified = notify.notified();
                tokio::pin!(notified);
                notified.as_mut().enable();
                let Some(inner) = weak.upgrade() else { return };
                let shared = Shared { inner, lease: None };
                if shared.is_closed() {
                    return;
                }
                let (batch, due) =
                    shared.with_core(|core| (core.drain_deferred(), core.next_deferred()));
                for (method, args) in batch {
                    let task_shared = Shared {
                        inner: shared.inner.clone(),
                        lease: None,
                    };
                    let task = tokio::spawn(async move {
                        let result =
                            std::panic::AssertUnwindSafe(task_shared.call_dynamic(&method, args))
                                .catch_unwind()
                                .await;
                        if let Err(error) = result {
                            task_shared.fail_pending(crate::runtime::stringify_param(
                                &crate::runtime::panic_to_value(error),
                            ));
                        }
                    });
                    let mut jobs = shared.inner.jobs.lock().unwrap();
                    jobs.retain(|job| !job.is_finished());
                    jobs.push(task);
                }
                drop(shared);
                tokio::select! {
                    _=stopped(shutdown.clone())=>return,
                    _=&mut notified=>{},
                    _=async {match due {Some(delay)=>tokio::time::sleep(delay).await,None=>std::future::pending().await}}=>{},
                }
            }
        }));
    }
    fn fail_pending(&self, error: String) {
        self.with_core(|core| {
            if let Value::Dict(clients) = &core.clients {
                for client in clients.values() {
                    if let Some(state) = ws_client::client_state(client) {
                        state.reject_pending_futures(Value::from(error.clone()));
                    }
                }
            }
        });
    }
    fn drive(&self, key: String, state: Arc<ClientState>, client: Value) {
        let mut drivers = self.inner.drivers.lock().unwrap();
        if drivers.contains_key(&key) {
            return;
        }
        let weak = Arc::downgrade(&self.inner);
        let shutdown = self.inner.shutdown.subscribe();
        let driver_key = key.clone();
        drivers.insert(key,tokio::spawn(async move {
            loop {
                let message=tokio::select!{biased;_=stopped(shutdown.clone())=>break,message=state.next_message()=>message};
                let Some(message)=message else{
                    state.reject_pending_futures(Value::from("[NetworkError] websocket receive loop stopped"));
                    break;
                };
                let Some(inner)=weak.upgrade() else{break;};
                let shared=Shared {inner,lease:None};if shared.is_closed()||state.is_closed(){break;}
                let permit=shared.inner.execution.lock().await;
                let _execution=Execution::enter(shared.inner.id);
                let result=crate::runtime::catch_typed(||shared.with_core(|core|core.dispatch_frame(client.clone(),message)));
                drop(_execution);drop(permit);
                if let Err(error)=result {state.reject_pending_futures(Value::from(error.to_string()));ws_client::drop_client(&driver_key);break;}
            }
            if let Some(inner)=weak.upgrade(){inner.drivers.lock().unwrap().remove(&driver_key);}
        }));
    }
    async fn wait_socket(
        &self,
        url: String,
        hashes: Vec<String>,
        message: Value,
        subscribe_hashes: Vec<String>,
        subscription: Value,
        race: bool,
    ) -> Value {
        if let Err(error) = self.check_open() {
            panic!("{error}");
        }
        if hashes.is_empty() {
            panic!("[BadRequest] watch requires a message hash");
        }
        let (client, headers, proxy, decompress, validate) = self.with_core(|core| {
            let client = core.client(url.as_str());
            let options = crate::get_value(&crate::get_value(&core.options, "ws"), "options");
            let headers = crate::get_value(&options, "headers")
                .as_map()
                .map(|m| {
                    m.iter()
                        .filter_map(|(k, v)| v.as_str().map(|v| (k.clone(), v.to_owned())))
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            let proxy = [&core.wsProxy, &core.ws_proxy, &core.wssProxy]
                .iter()
                .find_map(|v| v.as_str().filter(|v| !v.is_empty()).map(str::to_owned));
            let decompress =
                crate::get_value(&core.options, "decompressBinary") != Value::Bool(false);
            (
                client,
                headers,
                proxy,
                decompress,
                core.validates_server_ssl(),
            )
        });
        let key = ws_client::key_of(&client).unwrap();
        let connected = tokio::select! {biased;_=stopped(self.inner.shutdown.subscribe())=>Err("[ExchangeClosedByUser] exchange closed".to_owned()),
        result=ws_client::ensure_client_with_key(&key,&url,&headers,proxy,decompress,validate)=>result};
        let state = connected.unwrap_or_else(|error| panic!("{error}"));
        // A failed or cancelled dial owns no queued command or subscription.
        // Register interest and send together, before the parser can dispatch.
        let futures = self.with_core(|_| {
            if let Err(error) = self.check_open() {
                panic!("{error}");
            }
            let futures = state.note_futures(&hashes);
            let mut subscribe = subscribe_hashes.is_empty();
            for hash in &subscribe_hashes {
                subscribe |= state.subscribe_once(hash, subscription.clone());
            }
            if subscribe && !message.is_null() {
                state.send_text(if let Value::Str(s) = &message {
                    s.to_string()
                } else {
                    message.to_json().to_string()
                });
            }
            futures
        });
        // Python's direct watch propagates cancellation to the shared flight;
        // watch_multiple instead returns a detached race of the input flights.
        struct Cancel(Option<SharedFuture<Value>>);
        impl Drop for Cancel {
            fn drop(&mut self) {
                if let Some(future) = &self.0 {
                    future.cancel();
                }
            }
        }
        let _cancel = Cancel((!race).then(|| futures[0].clone()));
        self.drive(key, state, client);
        let outcome = if race {
            SharedFuture::race(&futures).await.expect("nonempty watch")
        } else {
            futures[0].wait().await
        };
        match outcome.as_ref() {
            crate::pro::future::Outcome::Resolved(value) => value.clone(),
            crate::pro::future::Outcome::Rejected(error) => {
                panic!("{}", crate::runtime::stringify_param(error))
            }
            crate::pro::future::Outcome::Cancelled => {
                panic!("[CancelledError] websocket wait cancelled")
            }
        }
    }
    pub async fn watch<'a>(
        &self,
        url: impl Into<Option<&'a str>>,
        hash: impl Into<Option<&'a str>>,
        message: impl Into<Value>,
        subscribe: impl Into<Option<&'a str>>,
        subscription: impl Into<Value>,
    ) -> Value {
        let hash = hash.into().unwrap_or("null").to_owned();
        self.wait_socket(
            url.into().unwrap_or("null").to_owned(),
            vec![hash.clone()],
            message.into(),
            vec![subscribe.into().unwrap_or(&hash).to_owned()],
            subscription.into(),
            false,
        )
        .await
    }
    pub async fn watch_multiple<'a>(
        &self,
        url: impl Into<Option<&'a str>>,
        hashes: impl Into<Value>,
        message: impl Into<Value>,
        subscribes: impl Into<Value>,
        subscription: impl Into<Value>,
    ) -> Value {
        self.wait_socket(
            url.into().unwrap_or("null").to_owned(),
            strings(hashes.into()),
            message.into(),
            strings(subscribes.into()),
            subscription.into(),
            true,
        )
        .await
    }
    pub async fn fetch_typed(
        &self,
        url: &str,
        method: &str,
        headers: crate::value::HashMap<String, String>,
        body: Option<String>,
    ) -> Result<Value> {
        self.check_open()?;
        let request =
            self.with_core(|core| crate::shared_http::prepare(core, url, method, headers, body))?;
        let response = tokio::select! {biased;_=stopped(self.inner.shutdown.subscribe())=>return Err(ExchangeError::new("ExchangeClosedByUser","exchange closed")),result=crate::shared_http::execute(request)=>result?};
        self.check_open()?;
        crate::runtime::catch_typed(|| {
            self.with_core(|core| crate::shared_http::commit(core, response))
        })?
    }
    pub async fn request_typed(
        &self,
        path: &str,
        scope: &[String],
        verb: &str,
        params: Value,
        cost: Value,
    ) -> Result<Value> {
        self.check_open()?;
        self.throttle(&[cost]).await;
        let signed = crate::runtime::catch_typed(|| {
            self.with_core(|core| {
                crate::exchange::DerivedExchange::sign(
                    core,
                    path,
                    &[
                        Value::Array(scope.iter().map(|s| Value::from(s.as_str())).collect()),
                        Value::from(verb),
                        params,
                        Value::Null,
                        Value::Null,
                    ],
                )
            })
        })?;
        let get = |key: &str| crate::get_value(&signed, key);
        let url = get("url")
            .as_str()
            .map(str::to_owned)
            .ok_or_else(|| ExchangeError::new("BadRequest", "sign returned no URL"))?;
        let method = get("method").as_str().unwrap_or(verb).to_owned();
        let body = get("body").as_str().map(str::to_owned);
        let headers = get("headers")
            .as_map()
            .map(|m| {
                m.iter()
                    .filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_owned())))
                    .collect()
            })
            .unwrap_or_default();
        self.fetch_typed(&url, &method, headers, body).await
    }
    pub async fn implicit_api_call(&self, name: &str, params: Value) -> Result<Value> {
        let (path, scope, verb, config) = self
            .with_core(|core| {
                if core.internals.implicit_api.is_empty() {
                    core.build_implicit_api();
                }
                core.internals.implicit_api.get(name).cloned()
            })
            .ok_or_else(|| {
                ExchangeError::new(
                    "NotSupported",
                    format!("implicit API method {name} not found"),
                )
            })?;
        let cost = self.with_core(|core| {
            core.request_cost(
                Value::Array(scope.iter().map(|s| Value::from(s.as_str())).collect()),
                Value::from(verb.clone()),
                Value::from(path.clone()),
                params.clone(),
                config,
            )
        });
        self.request_typed(&path, &scope, &verb, params, cost).await
    }
    pub async fn call_method(&self, name: Value, args: &[Value]) -> Value {
        let name = name.as_str().unwrap_or_default();
        self.implicit_api_call(name, args.first().cloned().unwrap_or(Value::Null))
            .await
            .unwrap_or_else(|error| panic!("{error}"))
    }
    pub async fn call_dynamic(&self, method: &str, args: Vec<Value>) -> Value {
        C::call_shared(self, method, args).await
    }
    pub async fn call_dynamic_checked(&self, method: Value, args: Vec<Value>) -> Value {
        self.call_dynamic(method.as_str().unwrap_or_default(), args)
            .await
    }
    pub async fn call_dynamic_required(&self, method: &str, args: Vec<Value>) -> Value {
        self.call_dynamic(method, args).await
    }
    pub async fn dispatch_to_derived(&self, method: &str, args: Vec<Value>) -> Option<Value> {
        let mut stack = DISPATCH.try_with(Clone::clone).unwrap_or_default();
        if stack
            .iter()
            .any(|(id, name)| *id == self.inner.id && name == method)
        {
            return None;
        }
        stack.push((self.inner.id, method.to_owned()));
        Some(DISPATCH.scope(stack, self.call_dynamic(method, args)).await)
    }
    pub async fn load_markets(
        &self,
        reload: bool,
        params: impl Into<Params> + Send,
    ) -> Result<crate::types::Markets> {
        self.check_open()?;
        let params = params.into().into_value();
        if !reload {
            if let Some(markets) =
                self.with_core(|core| (!core.markets.is_null()).then(|| core.markets.clone()))
            {
                return Ok(crate::types::FromRaw::from_raw(markets));
            }
        }
        let _loading = self.inner.loading.lock().await;
        if !reload {
            if let Some(markets) =
                self.with_core(|core| (!core.markets.is_null()).then(|| core.markets.clone()))
            {
                return Ok(crate::types::FromRaw::from_raw(markets));
            }
        }
        struct Cached<'a, C: ConcurrentCore>(&'a Shared<C>);
        impl<C: ConcurrentCore> Drop for Cached<'_, C> {
            fn drop(&mut self) {
                self.0.with_core(|core| {
                    crate::runtime::remove(&mut core.options, &Value::from("cachedCurrencies"));
                });
            }
        }
        let _cached = Cached(self);
        crate::runtime::call_typed(async {
            let currencies = if self.with_core(|core| {
                crate::get_value(&core.has, "fetchCurrencies") == Value::Bool(true)
            }) {
                self.call_dynamic("fetch_currencies", vec![params.clone()])
                    .await
            } else {
                Value::Null
            };
            self.with_core(|core| {
                crate::set_value(
                    &mut core.options,
                    &Value::from("cachedCurrencies"),
                    currencies.clone(),
                )
            });
            let fetched = self.call_dynamic("fetch_markets", vec![params]).await;
            self.with_core(|core| {
                crate::runtime::remove(&mut core.options, &Value::from("cachedCurrencies"));
                core.set_markets(fetched, &[currencies]);
                core.markets.clone()
            })
        })
        .await
        .map(crate::types::FromRaw::from_raw)
    }
    pub async fn throttle(&self, cost: &[Value]) -> Value {
        if let Err(error) = self.check_open() {
            panic!("{error}");
        }
        if let Some(wait) = self.with_core(|core| core.prepare_throttle(cost)) {
            tokio::select! {_=stopped(self.inner.shutdown.subscribe())=>{},_=wait=>{}}
        }
        Value::Null
    }
    pub async fn delay(&self, ms: Value, args: &[Value]) -> Value {
        self.with_core(|core| {
            let milliseconds = ms.as_f64().unwrap_or(0.0);
            if !milliseconds.is_finite() {
                panic!("[BadRequest] delay must be finite");
            }
            core.schedule_deferred(milliseconds, args);
        });
        Value::Null
    }
    pub async fn sleep(&self, ms: Value) -> Value {
        let ms = ms.as_f64().unwrap_or(0.0).max(0.0);
        tokio::select! {_=stopped(self.inner.shutdown.subscribe())=>{},_=tokio::time::sleep(std::time::Duration::from_secs_f64(ms/1000.0))=>{}}
        Value::Null
    }
    pub async fn fetch(&self, url: Value, args: &[Value]) -> Value {
        let method = args.first().and_then(Value::as_str).unwrap_or("GET");
        let headers = args
            .get(1)
            .and_then(Value::as_map)
            .map(|m| {
                m.iter()
                    .filter_map(|(k, v)| v.as_str().map(|v| (k.clone(), v.to_owned())))
                    .collect()
            })
            .unwrap_or_default();
        let body = args.get(2).and_then(Value::as_str).map(str::to_owned);
        self.fetch_typed(url.as_str().unwrap_or_default(), method, headers, body)
            .await
            .unwrap_or_else(|e| panic!("{e}"))
    }
}

fn strings(value: Value) -> Vec<String> {
    match value {
        Value::Str(s) => vec![s.to_string()],
        Value::Arr(a) => a
            .iter()
            .filter_map(|v| v.as_str().map(str::to_owned))
            .collect(),
        _ => vec![],
    }
}
