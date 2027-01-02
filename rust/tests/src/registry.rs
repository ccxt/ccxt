// Exchange registry: snapshots real venue Cores to Value and re-exports generated core-list macros.
use ccxt::Value;
use crate::generated_cores::*;

pub(crate) use crate::generated_cores::{for_each_core, for_each_prediction_core, for_each_ws_core};

pub fn exchange_snapshot(id: &str, cfg: Value, ws: bool) -> Value {
    macro_rules! arm { ($name:ident, $core:ident) => {
        if id == stringify!($name) {
            let mut ex = Box::new(<$core>::new(Some(cfg.clone())));
            ex.bind();
            return ex.to_value();
        }
    }; }
    if crate::live_dispatch::is_prediction_mode() { for_each_prediction_core!(arm); }
    if ws { for_each_ws_core!(arm); }
    for_each_core!(arm);
    Value::Null
}
