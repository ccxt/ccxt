//! Instance-owned scheduling for generated spawn/delay callbacks.
use crate::Value;
use std::sync::{Arc, Mutex};
use tokio::sync::Notify;
use std::time::{Duration, Instant};

struct Job {
    method: String,
    args: Vec<Value>,
    due_at: Option<Instant>,
}

#[derive(Default)]
pub(crate) struct DeferredQueue(Mutex<Vec<Job>>, Arc<Notify>);

impl DeferredQueue {
    pub fn enqueue(&self, method: &str, args: Vec<Value>, delay: Option<Duration>) {
        let due_at = delay.map(|delay| {
            Instant::now()
                .checked_add(delay)
                .unwrap_or_else(|| panic!("[BadRequest] delay exceeds the supported clock range"))
        });
        self.0
            .lock()
            .expect("ccxt: deferred queue poisoned")
            .push(Job {
                method: method.to_owned(),
                args,
                due_at,
            });
        self.1.notify_one();
    }

    pub fn drain_due(&self) -> Vec<(String, Vec<Value>)> {
        let now = Instant::now();
        let mut jobs = self.0.lock().expect("ccxt: deferred queue poisoned");
        let mut due = Vec::new();
        let mut pending = Vec::new();
        for job in std::mem::take(&mut *jobs) {
            if job.due_at.map(|deadline| deadline <= now).unwrap_or(true) {
                due.push((job.method, job.args));
            } else {
                pending.push(job);
            }
        }
        *jobs = pending;
        due
    }

    pub fn next_due(&self) -> Option<Duration> {
        let now = Instant::now();
        self.0
            .lock()
            .expect("ccxt: deferred queue poisoned")
            .iter()
            .filter_map(|job| job.due_at)
            .min()
            .map(|deadline| deadline.saturating_duration_since(now))
    }

    pub fn clear(&self) {
        self.0
            .lock()
            .expect("ccxt: deferred queue poisoned")
            .clear();
    }

    pub fn notifier(&self) -> Arc<Notify> { self.1.clone() }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

    #[test]
    fn queues_are_independent_even_on_the_same_thread() {
        let a = DeferredQueue::default();
        let b = DeferredQueue::default();
        a.enqueue("first", vec![Value::Int(1)], None);
        b.enqueue("second", vec![Value::Int(2)], None);
        assert_eq!(b.drain_due(), vec![("second".into(), vec![Value::Int(2)])]);
        assert_eq!(a.drain_due(), vec![("first".into(), vec![Value::Int(1)])]);
        assert!(a.drain_due().is_empty());
    }

    #[test]
    fn callbacks_survive_moving_to_another_thread() {
        let queue = Arc::new(DeferredQueue::default());
        let producer = queue.clone();
        std::thread::spawn(move || producer.enqueue("refresh", vec![], None))
            .join()
            .unwrap();
        assert_eq!(queue.drain_due(), vec![("refresh".into(), vec![])]);
    }

    #[test]
    fn future_deadlines_remain_queued_and_close_clears_them() {
        let queue = DeferredQueue::default();
        queue.enqueue("later", vec![], Some(Duration::from_secs(600)));
        queue.enqueue("now", vec![], None);
        assert_eq!(queue.drain_due(), vec![("now".into(), vec![])]);
        assert!(queue.next_due().is_some());
        queue.clear();
        assert!(queue.next_due().is_none());
        assert!(queue.drain_due().is_empty());
    }
}
