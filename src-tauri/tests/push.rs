use ai_companion::push::{decide, expo_messages, PushState};
use serde_json::{json, Value};

const NOW: i64 = 1_000_000;

fn att(session: &str, request: &str, provider: &str, kind: &str, project: &str) -> Value {
    json!({"sessionId": session, "requestId": request, "provider": provider, "project": project, "kind": kind, "requestedAt": 1})
}
fn window(used: f64, resets: Option<i64>) -> Value {
    json!({"usedPercent": used, "windowMinutes": 300, "resetsAt": resets})
}
fn summary(attention: Vec<Value>, claude: Value) -> Value {
    json!({"attention": attention, "claudeLimits": claude, "codexLimits": null})
}
fn limits(primary: Value) -> Value {
    json!({"observedAt": 1, "primary": primary, "secondary": null})
}

#[test]
fn first_call_only_primes() {
    let mut s = PushState::default();
    let sum = summary(vec![att("s", "r", "claude", "question", "P")], limits(window(99.0, Some(NOW + 1000))));
    assert!(decide(&mut s, &sum, NOW).is_empty());
}

#[test]
fn new_attention_pushes_once() {
    let mut s = PushState::default();
    decide(&mut s, &summary(vec![], Value::Null), NOW);
    let sum = summary(vec![att("s", "r", "claude", "question", "P")], Value::Null);
    assert_eq!(decide(&mut s, &sum, NOW), vec!["A Claude chat needs you"]);
    assert!(decide(&mut s, &sum, NOW).is_empty());
}

#[test]
fn approval_text() {
    let mut s = PushState::default();
    decide(&mut s, &summary(vec![], Value::Null), NOW);
    let sum = summary(
        vec![att("s", "r", "codex", "approval", "P"), att("s2", "r2", "claude", "approval", "P")],
        Value::Null,
    );
    assert_eq!(
        decide(&mut s, &sum, NOW),
        vec!["Codex is waiting for plan approval", "Claude is waiting for plan approval"]
    );
    let q = summary(vec![att("s3", "r3", "codex", "question", "P")], Value::Null);
    assert_eq!(decide(&mut s, &q, NOW), vec!["A Codex chat needs you"]);
}

#[test]
fn tier_crossing_pushes_80_then_95() {
    let mut s = PushState::default();
    let at = |used: f64| summary(vec![], limits(window(used, Some(NOW + 1000))));
    assert!(decide(&mut s, &at(70.0), NOW).is_empty());
    assert_eq!(decide(&mut s, &at(85.0), NOW), vec!["Claude allowance at 80%"]);
    assert_eq!(decide(&mut s, &at(96.0), NOW), vec!["Claude allowance at 95%"]);
    assert!(decide(&mut s, &at(97.0), NOW).is_empty());
}

#[test]
fn codex_allowance_text() {
    let mut s = PushState::default();
    let at = |used: f64| json!({"attention": [], "claudeLimits": null, "codexLimits": limits(window(used, None))});
    decide(&mut s, &at(10.0), NOW);
    assert_eq!(decide(&mut s, &at(81.0), NOW), vec!["Codex allowance at 80%"]);
}

#[test]
fn expired_window_never_pushes() {
    let mut s = PushState::default();
    // Prime with a live window, then let the clock pass its reset: crossing 95% must not push.
    decide(&mut s, &summary(vec![], limits(window(10.0, Some(NOW + 1000)))), NOW);
    assert!(decide(&mut s, &summary(vec![], limits(window(99.0, Some(NOW + 1000)))), NOW + 2000).is_empty());
}

#[test]
fn float_resets_at_is_honoured() {
    let float_window = |used: f64, resets: f64| json!({"usedPercent": used, "windowMinutes": 300, "resetsAt": resets});
    // Expired float reset never pushes.
    let mut s = PushState::default();
    decide(&mut s, &summary(vec![], limits(float_window(10.0, (NOW + 1000) as f64))), NOW);
    assert!(decide(&mut s, &summary(vec![], limits(float_window(99.0, (NOW + 1000) as f64))), NOW + 2000).is_empty());
    // A new float reset period starts fresh instead of sharing an "unknown" key.
    let mut s = PushState::default();
    decide(&mut s, &summary(vec![], limits(float_window(10.0, (NOW + 1000) as f64))), NOW);
    assert!(decide(&mut s, &summary(vec![], limits(float_window(85.0, (NOW + 9000) as f64))), NOW).is_empty());
    // The same float period still alerts when it crosses a tier.
    assert_eq!(
        decide(&mut s, &summary(vec![], limits(float_window(97.0, (NOW + 9000) as f64))), NOW),
        vec!["Claude allowance at 95%"]
    );
}

#[test]
fn new_reset_period_starts_fresh() {
    let mut s = PushState::default();
    decide(&mut s, &summary(vec![], limits(window(10.0, Some(NOW + 1000)))), NOW);
    assert!(decide(&mut s, &summary(vec![], limits(window(85.0, Some(NOW + 9000)))), NOW).is_empty());
}

#[test]
fn bodies_never_contain_project_names() {
    let mut s = PushState::default();
    decide(&mut s, &summary(vec![], Value::Null), NOW);
    let sum = summary(vec![att("s", "r", "claude", "question", "Terminal")], Value::Null);
    let bodies = decide(&mut s, &sum, NOW);
    assert_eq!(bodies.len(), 1);
    assert!(bodies.iter().all(|b| !b.contains("Terminal")));
}

#[test]
fn expo_messages_shape() {
    let m = expo_messages(&["ExponentPushToken[a]".into(), "ExponentPushToken[b]".into()], &["A Claude chat needs you".into()]);
    assert_eq!(
        m,
        json!([
            {"to": "ExponentPushToken[a]", "title": "AI Companion", "body": "A Claude chat needs you", "data": {"screen": "now"}, "sound": "default"},
            {"to": "ExponentPushToken[b]", "title": "AI Companion", "body": "A Claude chat needs you", "data": {"screen": "now"}, "sound": "default"}
        ])
    );
}
