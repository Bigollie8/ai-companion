use ai_companion::mobile;
use chrono::{DateTime, FixedOffset};
use serde_json::{json, Value};
use std::collections::HashSet;

fn now() -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339("2026-11-30T15:00:00Z").unwrap()
}
fn ms(s: &str) -> i64 {
    DateTime::parse_from_rfc3339(s).unwrap().timestamp_millis()
}
fn zero_week() -> Value {
    let w = json!({"tokens":0,"cost":0,"sessions":0,"activeTimeMs":0});
    json!({"thisWeek":w,"lastWeek":w})
}
fn snap(sessions: Vec<Value>) -> Value {
    json!({"sessions":sessions,"projects":[],"dailyMetrics":[],"streak":0,
        "weekComparison":zero_week(),"lastUpdated":0,"codexLimits":null,"claudeLimits":null})
}
fn session(id: &str, last: i64) -> Value {
    json!({"provider":"claude","costKnown":true,"sessionId":id,"projectName":"Proj","projectPath":"C:/p/proj",
        "startedAt":last-1000,"lastMessageAt":last,"activeTimeMs":5,"messageCount":2,"model":"claude-opus-5",
        "tokenUsage":{"inputTokens":1,"outputTokens":1,"cacheCreationTokens":1,"cacheReadTokens":1},
        "estimatedCost":0.5,"cacheSavings":0.1,"peakContextPct":10,"autoCompactions":0,
        "contextPoints":[{"timestamp":last,"contextTokens":1,"contextPct":1}]})
}
fn run(data: &Value) -> Value {
    mobile::summary(data, &HashSet::new(), "PC", now())
}

#[test]
fn empty_snapshot_gives_zeroed_summary() {
    let s = run(&snap(vec![]));
    assert_eq!(s["v"], 1);
    assert_eq!(s["pcName"], "PC");
    assert_eq!(s["hourly"].as_array().unwrap().len(), 24);
    assert_eq!(s["daily"].as_array().unwrap().len(), 126);
    for k in ["all", "claude", "codex"] {
        assert_eq!(s["today"][k]["tokens"].as_f64(), Some(0.));
    }
    for k in ["attention", "sessions", "projects"] {
        assert_eq!(s[k], json!([]));
    }
    assert_eq!(s["insights"]["models"], json!([]));
    assert_eq!(s["claudeLimitsStatus"], "pending");
    assert!(s["claudeLimits"].is_null());
}

#[test]
fn trims_sessions_to_50_newest_without_context_points() {
    let base = ms("2026-11-01T00:00:00Z");
    let list = (0..60).map(|i| session(&format!("s{i}"), base + i * 60_000)).collect();
    let s = run(&snap(list));
    let out = s["sessions"].as_array().unwrap();
    assert_eq!(out.len(), 50);
    assert_eq!(out[0]["sessionId"], "s59");
    for w in out.windows(2) {
        assert!(w[0]["lastMessageAt"].as_i64() >= w[1]["lastMessageAt"].as_i64());
    }
    assert!(out.iter().all(|x| x.get("contextPoints").is_none()));
}

#[test]
fn hidden_project_is_masked_everywhere() {
    let mut a = session("a", ms("2026-11-30T10:00:00Z"));
    a["projectPath"] = json!("C:/p/secret");
    a["projectName"] = json!("secret");
    let hidden: HashSet<String> = ["C:/p/secret".to_string()].into();
    let s = mobile::summary(&snap(vec![a]), &hidden, "PC", now());
    let p = &s["projects"][0];
    assert_eq!(p["name"], "Private project");
    assert_eq!(p["private"], true);
    assert!(p["key"].as_str().unwrap().starts_with("private-"));
    assert_eq!(s["sessions"][0]["project"], "Private project");
    assert!(!s.to_string().contains("secret"));
}

#[test]
fn hourly_spreads_tokens_over_points() {
    let mut a = session("a", ms("2026-11-30T13:05:00Z"));
    a["tokenUsage"] = json!({"inputTokens":4000,"outputTokens":0,"cacheCreationTokens":0,"cacheReadTokens":0});
    a["contextPoints"] = json!([
        {"timestamp":ms("2026-11-29T23:00:00Z")},
        {"timestamp":ms("2026-11-30T09:10:00Z")},
        {"timestamp":ms("2026-11-30T09:40:00Z")},
        {"timestamp":ms("2026-11-30T13:05:00Z")}]);
    let s = run(&snap(vec![a]));
    let h = s["hourly"].as_array().unwrap();
    assert_eq!(h[9]["claude"], 2000.0);
    assert_eq!(h[13]["claude"], 1000.0);
    let total: f64 = h.iter().map(|x| x["claude"].as_f64().unwrap()).sum();
    assert_eq!(total, 3000.0);
    assert_eq!(s["today"]["all"]["tokens"], 4000.0);
}

#[test]
fn attention_uses_ten_minute_rule() {
    let n = now().timestamp_millis();
    let mk = |id: &str, age: i64, q: &str| {
        let mut x = session(id, n - 1000);
        x["attention"] = json!({"requestId":id,"requestedAt":n - age,"kind":"question"});
        if q == "h" {
            x["dataQuality"] = json!("history-only");
        }
        x
    };
    let s = run(&snap(vec![
        mk("keep", 9 * 60_000, ""),
        mk("old", 11 * 60_000, ""),
        mk("hist", 60_000, "h"),
    ]));
    let a = s["attention"].as_array().unwrap();
    assert_eq!(a.len(), 1);
    assert_eq!(a[0]["sessionId"], "keep");
    assert_eq!(a[0]["requestId"], "keep");
    assert_eq!(a[0]["kind"], "question");
}

#[test]
fn cost_split_uses_rates() {
    let mut a = session("a", ms("2026-11-30T10:00:00Z"));
    let m = 1_000_000;
    a["tokenUsage"] = json!({"inputTokens":m,"outputTokens":m,"cacheCreationTokens":m,"cacheReadTokens":m});
    let s = run(&snap(vec![a]));
    let c = &s["insights"]["costSplit"];
    assert!((c["input"].as_f64().unwrap() - 5.0).abs() < 1e-9);
    assert!((c["output"].as_f64().unwrap() - 25.0).abs() < 1e-9);
    assert!((c["cache"].as_f64().unwrap() - 6.75).abs() < 1e-9);
    assert_eq!(s["insights"]["cacheHitPct"], 33.3);
}

#[test]
fn hidden_projects_reads_preferences() {
    let dir = tempfile::tempdir().unwrap();
    assert!(mobile::hidden_projects(dir.path()).is_empty());
    std::fs::write(
        dir.path().join("renderer-preferences.json"),
        r#"{"dashboard.hiddenProjects":"[\"a\",\"b\"]"}"#,
    )
    .unwrap();
    let got = mobile::hidden_projects(dir.path());
    assert_eq!(got, HashSet::from(["a".to_string(), "b".to_string()]));
}
