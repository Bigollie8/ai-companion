//! Decides which provider-only push notices to send after a data refresh, and sends them via Expo.
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::time::Duration;

pub const EXPO_URL: &str = "https://exp.host/--/api/v2/push/send";

#[derive(Default, Clone)]
pub struct PushState {
    seen_attention: HashSet<String>,
    tiers: HashMap<String, u8>,
    primed: bool,
}

fn provider_name(provider: &str) -> Option<&'static str> {
    match provider {
        "claude" => Some("Claude"),
        "codex" => Some("Codex"),
        _ => None,
    }
}

/// Alert tier (0, 1 at 80%, 2 at 95%) per live window; a new reset period gets a new key.
fn limit_tiers(provider: &str, limits: &Value, now_ms: i64) -> HashMap<String, u8> {
    let mut tiers = HashMap::new();
    for (index, name) in ["primary", "secondary"].iter().enumerate() {
        let window = &limits[name];
        let Some(used) = window["usedPercent"].as_f64().filter(|u| u.is_finite()) else { continue };
        // Codex reports resetsAt as a float (milliseconds), so read it as one.
        let resets = window["resetsAt"].as_f64().map(|v| v as i64);
        if resets.is_some_and(|r| r <= now_ms) {
            continue;
        }
        let key = format!(
            "{provider}:{index}:{}:{}",
            window["windowMinutes"],
            resets.map_or("unknown".to_string(), |r| r.to_string())
        );
        tiers.insert(key, if used >= 95.0 { 2 } else if used >= 80.0 { 1 } else { 0 });
    }
    tiers
}

pub fn decide(state: &mut PushState, summary: &Value, now_ms: i64) -> Vec<String> {
    let mut bodies = Vec::new();
    let mut attention = HashSet::new();
    let mut fresh = Vec::new();
    for item in summary["attention"].as_array().into_iter().flatten() {
        let key = format!(
            "{}:{}",
            item["sessionId"].as_str().unwrap_or_default(),
            item["requestId"].as_str().unwrap_or_default()
        );
        if !state.seen_attention.contains(&key) && !attention.contains(&key) {
            if let Some(name) = item["provider"].as_str().and_then(provider_name) {
                fresh.push(match item["kind"].as_str() {
                    Some("approval") => format!("{name} is waiting for plan approval"),
                    _ => format!("A {name} chat needs you"),
                });
            }
        }
        attention.insert(key);
    }

    let mut tiers = HashMap::new();
    let mut crossed = Vec::new();
    for (provider, field) in [("claude", "claudeLimits"), ("codex", "codexLimits")] {
        let mut next: Vec<_> = limit_tiers(provider, &summary[field], now_ms).into_iter().collect();
        next.sort();
        for (key, tier) in next {
            // An unknown key starts at its current tier, so first sight never pushes.
            if tier > state.tiers.get(&key).copied().unwrap_or(tier) {
                let name = provider_name(provider).unwrap_or_default();
                crossed.push(format!("{name} allowance at {}%", if tier >= 2 { 95 } else { 80 }));
            }
            tiers.insert(key, tier);
        }
    }

    if state.primed {
        bodies.extend(fresh);
        bodies.extend(crossed);
    }
    state.primed = true;
    state.seen_attention = attention;
    state.tiers = tiers;
    bodies
}

pub fn expo_messages(tokens: &[String], bodies: &[String]) -> Value {
    let mut messages = Vec::new();
    for token in tokens {
        for body in bodies {
            messages.push(json!({
                "to": token,
                "title": "AI Companion",
                "body": body,
                "data": { "screen": "now" },
                "sound": "default",
            }));
        }
    }
    Value::Array(messages)
}

pub fn send(messages: &Value) -> Result<(), String> {
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(10)).build();
    agent
        .post(EXPO_URL)
        .set("Accept", "application/json")
        .send_json(messages.clone())
        .map(|_| ())
        .map_err(|e| match e {
            ureq::Error::Status(code, _) => format!("HTTP {code}"),
            other => other.to_string(),
        })
}
