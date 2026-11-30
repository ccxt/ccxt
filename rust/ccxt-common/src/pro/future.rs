//! A shared, single-generation future, independent of client registries.
//!
//! Cloning a handle shares its generation; creating a new handle with `new`
//! creates a different generation. Replacing a client's hash entry therefore
//! cannot change the outcome seen through an older handle.
//!
//! A polled, pending `wait` propagates cancellation on drop, like an unshielded
//! Python waiter. `wait_detached` and `race` instead detach on drop without
//! cancelling their inputs. Dropping an unpolled wait or a handle does not
//! cancel anything.

use std::fmt;
use std::future::{poll_fn, Future};
use std::sync::Arc;
use std::task::Poll;

use tokio::sync::watch;

/// The immutable terminal outcome of one generation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Outcome<T, E = T> {
    Resolved(T),
    Rejected(E),
    Cancelled,
}

/// A race requires at least one input; this is not an input rejection.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EmptyRace;

impl fmt::Display for EmptyRace {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("cannot race an empty set of shared futures")
    }
}

impl std::error::Error for EmptyRace {}

/// Cloneable access to one pending or settled generation.
///
/// Settlement is atomic and succeeds at most once. Outcomes are retained even
/// with no active waiters. Waiting returns an `Arc`, so neither payload type
/// needs to implement `Clone`, and every observer sees the same outcome.
/// Channel borrows are short-lived and never cross an await.
#[derive(Debug)]
pub struct SharedFuture<T, E = T> {
    sender: watch::Sender<Option<Arc<Outcome<T, E>>>>,
}

impl<T, E> Clone for SharedFuture<T, E> {
    fn clone(&self) -> Self {
        Self {
            sender: self.sender.clone(),
        }
    }
}

impl<T, E> PartialEq for SharedFuture<T, E> {
    fn eq(&self, other: &Self) -> bool {
        self.same_generation(other)
    }
}

impl<T, E> Default for SharedFuture<T, E> {
    fn default() -> Self {
        Self::new()
    }
}

impl<T, E> SharedFuture<T, E> {
    /// Create a fresh pending generation, without requiring a Tokio runtime.
    pub fn new() -> Self {
        let (sender, _) = watch::channel(None);
        Self { sender }
    }

    /// Whether both handles name the same generation, regardless of outcome.
    pub fn same_generation(&self, other: &Self) -> bool {
        self.sender.same_channel(&other.sender)
    }

    /// Observe the current outcome without consuming it or registering a waiter.
    pub fn outcome(&self) -> Option<Arc<Outcome<T, E>>> {
        self.sender.borrow().clone()
    }

    /// Whether this generation has any terminal outcome.
    pub fn is_done(&self) -> bool {
        self.sender.borrow().is_some()
    }

    /// Whether cancellation, rather than resolution or rejection, won settlement.
    pub fn is_cancelled(&self) -> bool {
        matches!(self.outcome().as_deref(), Some(Outcome::Cancelled))
    }

    /// Resolve this generation. Return false if it was already settled.
    pub fn resolve(&self, value: T) -> bool {
        self.settle(Outcome::Resolved(value))
    }

    /// Reject this generation. Return false if it was already settled.
    pub fn reject(&self, error: E) -> bool {
        self.settle(Outcome::Rejected(error))
    }

    /// Cancel this generation for all observers, without affecting subscriptions.
    /// Return false if it was already settled.
    pub fn cancel(&self) -> bool {
        self.settle(Outcome::Cancelled)
    }

    fn settle(&self, outcome: Outcome<T, E>) -> bool {
        let mut outcome = Some(Arc::new(outcome));
        // Keep a losing payload outside the closure so its destructor cannot
        // run while the channel's write lock is held.
        self.sender.send_if_modified(|current| {
            if current.is_some() {
                false
            } else {
                *current = outcome.take();
                true
            }
        })
    }

    /// Wait for the shared outcome, propagating cancellation to this generation.
    ///
    /// Dropping this future after it has been polled pending cancels the shared
    /// generation, waking other waiters with `Outcome::Cancelled`. Dropping it
    /// before its first poll has no effect. Use `wait_detached` in a select or
    /// timeout when abandoning one waiter must not cancel the shared generation.
    pub async fn wait(&self) -> Arc<Outcome<T, E>> {
        let mut guard = CancelOnDrop {
            future: self,
            armed: true,
        };
        let outcome = self.wait_detached().await;
        guard.armed = false;
        outcome
    }

    /// Wait without propagating cancellation; dropping this wait only detaches it.
    pub async fn wait_detached(&self) -> Arc<Outcome<T, E>> {
        let mut receiver = self.sender.subscribe();
        loop {
            let outcome = receiver.borrow_and_update().clone();
            if let Some(outcome) = outcome {
                return outcome;
            }
            receiver
                .changed()
                .await
                .expect("SharedFuture retains its sender while waiting");
        }
    }

    /// Observe the first ready input without consuming or cancelling any input.
    ///
    /// If several inputs are ready when polled, input order breaks the tie.
    /// Input cancellation is returned as `Outcome::Cancelled`; an empty race
    /// returns `Err(EmptyRace)`. Completion or dropping this race detaches all
    /// its input waits. No background tasks are spawned.
    pub async fn race(inputs: &[Self]) -> Result<Arc<Outcome<T, E>>, EmptyRace> {
        if inputs.is_empty() {
            return Err(EmptyRace);
        }
        let mut waits: Vec<_> = inputs
            .iter()
            .map(|input| Box::pin(input.wait_detached()))
            .collect();
        Ok(poll_fn(|cx| {
            for wait in &mut waits {
                if let Poll::Ready(outcome) = wait.as_mut().poll(cx) {
                    return Poll::Ready(outcome);
                }
            }
            Poll::Pending
        })
        .await)
    }
}

struct CancelOnDrop<'a, T, E> {
    future: &'a SharedFuture<T, E>,
    armed: bool,
}

impl<T, E> Drop for CancelOnDrop<'_, T, E> {
    fn drop(&mut self) {
        if self.armed {
            self.future.cancel();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::pin::Pin;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Barrier;
    use std::task::{Context, Wake, Waker};

    #[derive(Default)]
    struct WakeCounter(AtomicUsize);

    impl Wake for WakeCounter {
        fn wake(self: Arc<Self>) {
            self.wake_by_ref();
        }

        fn wake_by_ref(self: &Arc<Self>) {
            self.0.fetch_add(1, Ordering::Relaxed);
        }
    }

    fn assert_pending<F: Future>(future: Pin<&mut F>) {
        let waker = Waker::from(Arc::new(WakeCounter::default()));
        assert!(future.poll(&mut Context::from_waker(&waker)).is_pending());
    }

    #[tokio::test]
    async fn clones_and_late_waiters_share_one_retained_outcome() {
        let future = SharedFuture::<u64, &str>::new();
        let clone = future.clone();
        assert!(future.same_generation(&clone));
        assert!(!future.is_done());
        assert!(future.resolve(7));
        assert!(!clone.resolve(8));
        assert!(!clone.reject("too late"));
        assert!(!clone.cancel());

        let first = future.wait().await;
        let second = clone.wait().await;
        let late = future.clone().wait().await;
        assert_eq!(*first, Outcome::Resolved(7));
        assert!(Arc::ptr_eq(&first, &second));
        assert!(Arc::ptr_eq(&first, &late));
        assert!(future.is_done());
        assert!(!future.is_cancelled());
    }

    #[tokio::test]
    async fn pending_waiters_are_all_woken_without_consuming_the_result() {
        let future = SharedFuture::<u64>::new();
        let clone = future.clone();
        let mut first = Box::pin(future.wait());
        let mut second = Box::pin(clone.wait());
        let counter = Arc::new(WakeCounter::default());
        let waker = Waker::from(counter.clone());
        let mut cx = Context::from_waker(&waker);
        assert!(first.as_mut().poll(&mut cx).is_pending());
        assert!(second.as_mut().poll(&mut cx).is_pending());

        assert!(future.resolve(7));
        assert!(counter.0.load(Ordering::Relaxed) > 0);
        let first = first.await;
        let second = second.await;
        assert!(Arc::ptr_eq(&first, &second));
        assert_eq!(*first, Outcome::Resolved(7));
    }

    #[tokio::test]
    async fn rejection_is_retained_and_cannot_be_replaced_by_cancellation() {
        let future = SharedFuture::<u64, &str>::new();
        assert!(future.reject("rejected"));
        assert!(!future.cancel());
        assert!(!future.resolve(7));
        assert!(!future.reject("another error"));
        assert!(future.is_done());
        assert!(!future.is_cancelled());
        assert_eq!(*future.wait().await, Outcome::Rejected("rejected"));
    }

    #[tokio::test]
    async fn cancellation_is_distinct_and_settles_once_for_all_clones() {
        let future = SharedFuture::<u64, &str>::new();
        let clone = future.clone();
        let mut wait = Box::pin(clone.wait());
        assert_pending(wait.as_mut());
        assert!(future.cancel());
        assert!(!clone.cancel());
        assert!(!future.resolve(7));
        assert!(!future.reject("rejected"));
        assert!(future.is_done());
        assert!(clone.is_cancelled());
        let outcome = wait.await;
        assert_eq!(*outcome, Outcome::Cancelled);
        assert!(Arc::ptr_eq(&outcome, &future.wait().await));
    }

    #[tokio::test]
    async fn replacing_a_hash_entry_does_not_retarget_old_waiters() {
        let mut entries = std::collections::HashMap::new();
        let old = SharedFuture::<u64>::new();
        entries.insert("ticker", old.clone());
        let late_old_waiter = entries["ticker"].clone();
        assert!(old.resolve(1));

        let new = SharedFuture::new();
        entries.insert("ticker", new.clone());
        assert!(!old.same_generation(&new));
        assert!(!new.is_done());
        assert!(new.resolve(2));
        assert_eq!(*late_old_waiter.wait().await, Outcome::Resolved(1));
        assert_eq!(*entries["ticker"].wait().await, Outcome::Resolved(2));
    }

    #[tokio::test]
    async fn late_old_settlement_cannot_settle_a_replacement_generation() {
        let old = SharedFuture::<u64>::new();
        let replacement = SharedFuture::<u64>::new();
        assert!(old.cancel());
        assert!(!replacement.is_done());
        assert!(replacement.reject(7));
        assert_eq!(*old.wait().await, Outcome::Cancelled);
        assert_eq!(*replacement.wait().await, Outcome::Rejected(7));
    }

    #[tokio::test]
    async fn dropping_a_pending_shared_wait_cancels_fellow_waiters() {
        let future = SharedFuture::<u64>::new();
        let clone = future.clone();
        let mut abandoned = Box::pin(future.wait());
        let mut fellow = Box::pin(clone.wait());
        assert_pending(abandoned.as_mut());
        assert_pending(fellow.as_mut());
        drop(abandoned);
        assert!(future.is_cancelled());
        assert_eq!(*fellow.await, Outcome::Cancelled);
    }

    #[tokio::test]
    async fn dropping_a_pending_detached_wait_does_not_cancel_its_generation() {
        let future = SharedFuture::<u64>::new();
        let mut abandoned = Box::pin(future.wait_detached());
        assert_pending(abandoned.as_mut());
        drop(abandoned);
        assert!(!future.is_done());
        assert_eq!(future.sender.receiver_count(), 0);
        assert!(future.resolve(7));
        assert_eq!(*future.wait().await, Outcome::Resolved(7));
    }

    #[test]
    fn dropping_handles_and_unpolled_waits_does_not_cancel() {
        let future = SharedFuture::<u64>::new();
        drop(future.clone());
        drop(future.wait());
        assert!(!future.is_done());
        assert!(future.resolve(7));
    }

    #[test]
    fn dropping_a_wait_after_resolution_cannot_overwrite_the_outcome() {
        let future = SharedFuture::<u64>::new();
        let mut wait = Box::pin(future.wait());
        assert_pending(wait.as_mut());
        assert!(future.resolve(7));
        drop(wait);
        assert_eq!(future.outcome().as_deref(), Some(&Outcome::Resolved(7)));
    }

    #[tokio::test]
    async fn payloads_do_not_need_to_be_cloneable() {
        struct Payload(u64);
        let future = SharedFuture::<Payload>::new();
        let clone = future.clone();
        assert!(future.resolve(Payload(7)));
        let first = future.wait().await;
        let second = clone.wait().await;
        assert!(Arc::ptr_eq(&first, &second));
        match first.as_ref() {
            Outcome::Resolved(Payload(value)) => assert_eq!(*value, 7),
            _ => panic!("expected resolution"),
        }
    }

    #[test]
    fn concurrent_settlement_has_exactly_one_winner() {
        let future = SharedFuture::<u64>::new();
        let barrier = Barrier::new(4);
        let (resolved, rejected, cancelled) = std::thread::scope(|scope| {
            let resolve = scope.spawn(|| {
                barrier.wait();
                future.resolve(1)
            });
            let reject = scope.spawn(|| {
                barrier.wait();
                future.reject(2)
            });
            let cancel = scope.spawn(|| {
                barrier.wait();
                future.cancel()
            });
            barrier.wait();
            (
                resolve.join().unwrap(),
                reject.join().unwrap(),
                cancel.join().unwrap(),
            )
        });
        assert_eq!(
            usize::from(resolved) + usize::from(rejected) + usize::from(cancelled),
            1
        );
        let expected = if resolved {
            Outcome::Resolved(1)
        } else if rejected {
            Outcome::Rejected(2)
        } else {
            Outcome::Cancelled
        };
        assert_eq!(future.outcome().as_deref(), Some(&expected));
    }

    #[tokio::test]
    async fn empty_race_is_a_separate_error() {
        assert_eq!(SharedFuture::<u64>::race(&[]).await, Err(EmptyRace));
    }

    #[tokio::test]
    async fn already_settled_race_inputs_use_input_order_and_retain_their_values() {
        let first = SharedFuture::<u64>::new();
        let second = SharedFuture::new();
        assert!(second.resolve(2));
        assert!(first.resolve(1));
        let inputs = [first.clone(), second.clone()];
        let outcome = SharedFuture::race(&inputs).await.unwrap();
        assert_eq!(*outcome, Outcome::Resolved(1));
        assert!(Arc::ptr_eq(&outcome, &first.wait().await));
        assert_eq!(*second.wait().await, Outcome::Resolved(2));
    }

    #[tokio::test]
    async fn race_resolution_detaches_waits_without_cancelling_losers() {
        let first = SharedFuture::<u64>::new();
        let second = SharedFuture::new();
        let inputs = [first.clone(), second.clone()];
        let mut race = Box::pin(SharedFuture::race(&inputs));
        assert_pending(race.as_mut());
        assert_eq!(first.sender.receiver_count(), 1);
        assert_eq!(second.sender.receiver_count(), 1);
        assert!(second.resolve(2));
        let outcome = race.await.unwrap();
        assert!(Arc::ptr_eq(&outcome, &second.wait().await));
        assert!(!first.is_done());
        assert_eq!(first.sender.receiver_count(), 0);
        assert_eq!(second.sender.receiver_count(), 0);
        assert!(first.resolve(1));
        assert_eq!(*first.wait().await, Outcome::Resolved(1));
    }

    #[tokio::test]
    async fn race_rejection_does_not_reject_or_cancel_other_inputs() {
        let first = SharedFuture::<u64, &str>::new();
        let second = SharedFuture::new();
        let inputs = [first.clone(), second.clone()];
        let mut race = Box::pin(SharedFuture::race(&inputs));
        assert_pending(race.as_mut());
        assert!(second.reject("rejected"));
        assert_eq!(*race.await.unwrap(), Outcome::Rejected("rejected"));
        assert!(!first.is_done());
        assert_eq!(first.sender.receiver_count(), 0);
    }

    #[tokio::test]
    async fn cancelled_race_input_cancels_only_the_race_outcome() {
        let first = SharedFuture::<u64>::new();
        let second = SharedFuture::new();
        let inputs = [first.clone(), second.clone()];
        let mut race = Box::pin(SharedFuture::race(&inputs));
        assert_pending(race.as_mut());
        assert!(second.cancel());
        assert_eq!(*race.await.unwrap(), Outcome::Cancelled);
        assert!(!first.is_done());
        assert_eq!(first.sender.receiver_count(), 0);
    }

    #[tokio::test]
    async fn dropping_a_pending_race_detaches_without_cancelling_inputs() {
        let first = SharedFuture::<u64>::new();
        let second = SharedFuture::new();
        let inputs = [first.clone(), second.clone()];
        let mut race = Box::pin(SharedFuture::race(&inputs));
        assert_pending(race.as_mut());
        drop(race);
        assert!(!first.is_done());
        assert!(!second.is_done());
        assert_eq!(first.sender.receiver_count(), 0);
        assert_eq!(second.sender.receiver_count(), 0);
        assert!(first.resolve(1));
        assert!(second.reject(2));
        assert_eq!(*first.wait().await, Outcome::Resolved(1));
        assert_eq!(*second.wait().await, Outcome::Rejected(2));
    }

    #[test]
    fn handles_and_waits_are_send_and_sync_for_thread_safe_payloads() {
        fn assert_send_sync<T: Send + Sync>() {}
        fn assert_send<T: Send>(_: T) {}
        assert_send_sync::<SharedFuture<String>>();
        assert_send_sync::<Arc<Outcome<String>>>();
        let future = SharedFuture::<String>::new();
        assert_send(future.wait());
        assert_send(future.wait_detached());
        assert_send(SharedFuture::race(std::slice::from_ref(&future)));
    }
}
