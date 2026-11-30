//! Trimmed usage summary served to the phone companion.
use crate::{model::n, pricing};
use chrono::{DateTime, Datelike, Duration, FixedOffset, NaiveDate, TimeZone, Timelike};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
};

const DAY_MS: i64 = 86_400_000;
const ATTENTION_MS: i64 = 600_000;
const DAILY_DAYS: i64 = 126;
const TOKEN_KEYS: [&str; 4] = [
    "inputTokens",
    "outputTokens",
    "cacheCreationTokens",
    "cacheReadTokens",
];

fn token_sum(usage: &Value) -> f64 {
    TOKEN_KEYS.iter().map(|k| n(&usage[*k])).sum()
}
fn tokens(s: &Value) -> f64 {
    token_sum(&s["tokenUsage"])
}
fn ts(s: &Value, key: &str) -> i64 {
    n(&s[key]) as i64
}
fn history_only(s: &Value) -> bool {
    s["dataQuality"] == "history-only"
}
fn is_codex(s: &Value) -> bool {
    s["provider"] == "codex"
}
fn round1(x: f64) -> f64 {
    (x * 10.).round() / 10.
}
fn text(s: &Value, key: &str) -> String {
    s[key].as_str().unwrap_or("").to_string()
}
fn project_key(s: &Value) -> String {
    let path = text(s, "projectPath");
    if path.is_empty() {
        text(s, "projectName")
    } else {
        path
    }
}
fn cache_hit_pct(input: f64, creation: f64, read: f64) -> f64 {
    let denom = input + creation + read;
    if denom == 0. {
        0.
    } else {
        round1(read / denom * 100.)
    }
}
fn local_midnight(date: NaiveDate, tz: &FixedOffset) -> i64 {
    tz.from_local_datetime(&date.and_hms_opt(0, 0, 0).unwrap())
        .unwrap()
        .timestamp_millis()
}
fn local_date(ms: i64, tz: &FixedOffset) -> Option<NaiveDate> {
    tz.timestamp_millis_opt(ms).single().map(|d| d.date_naive())
}
fn local_hour(ms: i64, tz: &FixedOffset) -> Option<usize> {
    tz.timestamp_millis_opt(ms)
        .single()
        .map(|d| d.hour() as usize)
}

#[derive(Default)]
struct Day {
    tokens: f64,
    sessions: usize,
    active: f64,
    cost: f64,
    savings: f64,
}
impl Day {
    fn add(&mut self, s: &Value) {
        self.sessions += 1;
        self.active += n(&s["activeTimeMs"]);
        if !history_only(s) {
            self.tokens += tokens(s);
            self.cost += n(&s["estimatedCost"]);
            self.savings += n(&s["cacheSavings"]);
        }
    }
    fn json(&self) -> Value {
        json!({"tokens":self.tokens,"sessions":self.sessions,"activeTimeMs":self.active,
            "cost":self.cost,"cacheSavings":self.savings})
    }
}

struct Proj {
    name: String,
    key: String,
    sessions: usize,
    last: i64,
    claude: f64,
    codex: f64,
    cost: f64,
    input: f64,
    creation: f64,
    read: f64,
    daily14: [f64; 14],
}

/// Project names the user chose to hide, from `dashboard.hiddenProjects`
/// (a JSON-encoded string array) in `renderer-preferences.json`.
pub fn hidden_projects(config_dir: &Path) -> HashSet<String> {
    let read = || -> Option<HashSet<String>> {
        let file = std::fs::read_to_string(config_dir.join("renderer-preferences.json")).ok()?;
        let prefs: Value = serde_json::from_str(&file).ok()?;
        let list: Vec<String> =
            serde_json::from_str(prefs["dashboard.hiddenProjects"].as_str()?).ok()?;
        Some(list.into_iter().collect())
    };
    read().unwrap_or_default()
}

pub fn summary(
    data: &Value,
    hidden: &HashSet<String>,
    pc_name: &str,
    now: DateTime<FixedOffset>,
) -> Value {
    let tz = *now.offset();
    let now_ms = now.timestamp_millis();
    let today_date = now.date_naive();
    let day_start = local_midnight(today_date, &tz);
    let week_start = local_midnight(
        today_date - Duration::days(today_date.weekday().num_days_from_monday() as i64),
        &tz,
    );
    let cutoff30 = now_ms - 30 * DAY_MS;
    let empty = vec![];
    let sessions = data["sessions"].as_array().unwrap_or(&empty);

    // Today, plus the hourly token spread.
    let (mut all, mut claude, mut codex) = (Day::default(), Day::default(), Day::default());
    let mut hourly = [[0f64; 2]; 24];
    for s in sessions.iter().filter(|s| ts(s, "lastMessageAt") >= day_start) {
        all.add(s);
        let col = is_codex(s) as usize;
        if col == 1 {
            codex.add(s)
        } else {
            claude.add(s)
        }
        if history_only(s) {
            continue;
        }
        let total = tokens(s);
        let points: Vec<i64> = s["contextPoints"]
            .as_array()
            .map(|p| p.iter().map(|p| ts(p, "timestamp")).collect())
            .unwrap_or_default();
        if points.is_empty() {
            if let Some(h) = local_hour(ts(s, "lastMessageAt"), &tz) {
                hourly[h][col] += total;
            }
        } else {
            let share = total / points.len() as f64;
            for p in points
                .iter()
                .filter(|p| **p >= day_start && **p < day_start + DAY_MS)
            {
                if let Some(h) = local_hour(*p, &tz) {
                    hourly[h][col] += share;
                }
            }
        }
    }
    let hourly: Vec<Value> = hourly
        .iter()
        .enumerate()
        .map(|(h, v)| json!({"hour":h,"claude":v[0],"codex":v[1]}))
        .collect();

    // Sessions waiting on the user.
    let attention: Vec<Value> = sessions
        .iter()
        .filter(|s| !history_only(s) && s["attention"].is_object())
        .filter_map(|s| {
            let a = &s["attention"];
            let age = now_ms - ts(a, "requestedAt");
            (0..ATTENTION_MS).contains(&age).then(|| {
                let project = if hidden.contains(&project_key(s)) {
                    "Private project".to_string()
                } else {
                    text(s, "projectName")
                };
                json!({"sessionId":s["sessionId"],"requestId":a["requestId"],"provider":s["provider"],
                    "project":project,"kind":a["kind"],"requestedAt":a["requestedAt"]})
            })
        })
        .collect();

    // Projects, ranked by tokens over the last 30 days.
    let mut by_key: HashMap<String, Proj> = HashMap::new();
    for s in sessions.iter().filter(|s| ts(s, "lastMessageAt") >= cutoff30) {
        let key = project_key(s);
        let p = by_key.entry(key.clone()).or_insert_with(|| Proj {
            name: text(s, "projectName"),
            key,
            sessions: 0,
            last: 0,
            claude: 0.,
            codex: 0.,
            cost: 0.,
            input: 0.,
            creation: 0.,
            read: 0.,
            daily14: [0.; 14],
        });
        p.sessions += 1;
        p.last = p.last.max(ts(s, "lastMessageAt"));
        if history_only(s) {
            continue;
        }
        let t = tokens(s);
        if is_codex(s) {
            p.codex += t
        } else {
            p.claude += t
        }
        p.cost += n(&s["estimatedCost"]);
        p.input += n(&s["tokenUsage"]["inputTokens"]);
        p.creation += n(&s["tokenUsage"]["cacheCreationTokens"]);
        p.read += n(&s["tokenUsage"]["cacheReadTokens"]);
        if let Some(d) = local_date(ts(s, "lastMessageAt"), &tz) {
            let ago = (today_date - d).num_days();
            if (0..14).contains(&ago) {
                p.daily14[(13 - ago) as usize] += t;
            }
        }
    }
    let mut ranked: Vec<Proj> = by_key.into_values().collect();
    ranked.sort_by(|a, b| {
        (b.claude + b.codex)
            .total_cmp(&(a.claude + a.codex))
            .then(b.last.cmp(&a.last))
            .then(a.key.cmp(&b.key))
    });
    ranked.truncate(30);
    let projects: Vec<Value> = ranked
        .iter()
        .enumerate()
        .map(|(i, p)| {
            let private = hidden.contains(&p.key);
            json!({"key":if private { format!("private-{}", i + 1) } else { p.key.clone() },
                "name":if private { "Private project".to_string() } else { p.name.clone() },
                "private":private,"sessions":p.sessions,"lastActiveAt":p.last,
                "claudeTokens":p.claude,"codexTokens":p.codex,"cost":p.cost,
                "cacheHitPct":cache_hit_pct(p.input, p.creation, p.read),"daily14":p.daily14})
        })
        .collect();

    // Newest 50 sessions, without context points.
    let mut newest: Vec<&Value> = sessions.iter().collect();
    newest.sort_by_key(|s| std::cmp::Reverse(ts(s, "lastMessageAt")));
    let out_sessions: Vec<Value> = newest
        .iter()
        .take(50)
        .map(|s| {
            let project = if hidden.contains(&project_key(s)) {
                "Private project".to_string()
            } else {
                text(s, "projectName")
            };
            json!({"sessionId":s["sessionId"],"provider":s["provider"],"project":project,
                "model":s["model"],"startedAt":s["startedAt"],"lastMessageAt":s["lastMessageAt"],
                "activeTimeMs":n(&s["activeTimeMs"]),"messageCount":n(&s["messageCount"]),
                "tokens":tokens(s),"cost":n(&s["estimatedCost"]),
                "peakContextPct":n(&s["peakContextPct"]),"autoCompactions":n(&s["autoCompactions"])})
        })
        .collect();

    // Zero-filled daily series, oldest first.
    let mut by_date: HashMap<String, (f64, f64, f64)> = HashMap::new();
    for d in data["dailyMetrics"].as_array().unwrap_or(&empty) {
        if let Some(date) = d["date"].as_str() {
            by_date.insert(
                date.to_string(),
                (token_sum(&d["tokenUsage"]), n(&d["sessionCount"]), n(&d["cost"])),
            );
        }
    }
    let daily: Vec<Value> = (0..DAILY_DAYS)
        .rev()
        .map(|ago| {
            let date = (today_date - Duration::days(ago))
                .format("%Y-%m-%d")
                .to_string();
            let (t, s, c) = by_date.get(&date).copied().unwrap_or_default();
            json!({"date":date,"tokens":t,"sessions":s,"cost":c})
        })
        .collect();

    // Insights over the last 30 days.
    let (mut input, mut creation, mut read, mut savings) = (0., 0., 0., 0.);
    let (mut c_in, mut c_out, mut c_cache) = (0., 0., 0.);
    let mut models: HashMap<String, f64> = HashMap::new();
    let mut compacted = 0;
    for s in sessions.iter().filter(|s| ts(s, "lastMessageAt") >= cutoff30) {
        if ts(s, "lastMessageAt") >= week_start && n(&s["autoCompactions"]) > 0. {
            compacted += 1;
        }
        if history_only(s) {
            continue;
        }
        let u = &s["tokenUsage"];
        let (i, o, cc, cr) = (
            n(&u["inputTokens"]),
            n(&u["outputTokens"]),
            n(&u["cacheCreationTokens"]),
            n(&u["cacheReadTokens"]),
        );
        input += i;
        creation += cc;
        read += cr;
        savings += n(&s["cacheSavings"]);
        let model = text(s, "model");
        if let Some((rin, rout, rread)) = pricing::rates(&model) {
            c_in += i * rin / 1e6;
            c_out += o * rout / 1e6;
            c_cache += (cc * rin * 1.25 + cr * rread) / 1e6;
        }
        *models.entry(model).or_default() += tokens(s);
    }
    let mut models: Vec<(String, f64)> = models.into_iter().collect();
    models.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
    let models: Vec<Value> = models
        .into_iter()
        .map(|(m, t)| json!({"model":m,"tokens":t}))
        .collect();

    json!({"v":1,"generatedAt":now_ms,"pcName":pc_name,
        "claudeLimits":data["claudeLimits"],"codexLimits":data["codexLimits"],
        "claudeLimitsStatus":data["claudeLimitsStatus"].as_str().unwrap_or("pending"),
        "streak":data["streak"],"weekComparison":data["weekComparison"],
        "today":{"all":all.json(),"claude":claude.json(),"codex":codex.json()},
        "hourly":hourly,"attention":attention,"sessions":out_sessions,"projects":projects,"daily":daily,
        "insights":{"cacheHitPct":cache_hit_pct(input, creation, read),"cacheSavings":savings,"models":models,
            "costSplit":{"input":c_in,"output":c_out,"cache":c_cache},"compactedSessionsThisWeek":compacted}})
}
