// Minimal assertion macros for the standalone hand-written test runner.
#[macro_export]
macro_rules! assert_eq_msg {
    ($actual:expr, $expected:expr, $label:expr) => {{
        let (a, e) = (&$actual, &$expected);
        if a != e { return Err(format!("{}: expected {:?}, got {:?}", $label, e, a)); }
    }};
}

#[macro_export]
macro_rules! assert_true {
    ($cond:expr, $label:expr) => {{
        if !$cond { return Err(format!("{}: condition was false", $label)); }
    }};
}
