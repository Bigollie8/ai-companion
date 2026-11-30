//! Phone access: config, pairing credentials, client allowlist and brute-force lockout.

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::Rng;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::IpAddr;
use std::path::Path;
use subtle::ConstantTimeEq;

pub const DEFAULT_PORT: u16 = 47823;
const CODE_ALPHABET: &[u8] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_TTL_MS: i64 = 600_000;
const FAIL_WINDOW_MS: i64 = 60_000;
const FAIL_LIMIT: usize = 10;
const LOCK_MS: i64 = 600_000;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct PhoneConfig {
    pub enabled: bool,
    pub port: u16,
    pub token: String,
    pub start_with_windows: bool,
    pub push_tokens: Vec<String>,
}

impl std::fmt::Debug for PhoneConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("PhoneConfig")
            .field("enabled", &self.enabled)
            .field("port", &self.port)
            .field("token", &"<redacted>")
            .field("start_with_windows", &self.start_with_windows)
            .field("push_tokens", &format_args!("<{} redacted>", self.push_tokens.len()))
            .finish()
    }
}

impl Default for PhoneConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            port: DEFAULT_PORT,
            token: String::new(),
            start_with_windows: false,
            push_tokens: Vec::new(),
        }
    }
}

pub fn new_token() -> String {
    let mut bytes = [0u8; 32];
    rand::rng().fill(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

/// Missing or invalid file yields defaults with a fresh token; port 0 becomes the default port.
pub fn load(dir: &Path) -> PhoneConfig {
    let mut c: PhoneConfig = std::fs::read_to_string(dir.join("phone.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    if c.port == 0 {
        c.port = DEFAULT_PORT;
    }
    if c.token.is_empty() {
        c.token = new_token();
        // Persist so later loads (QR vs auth) see the same token; best-effort.
        let _ = save(dir, &c);
    }
    c
}

pub fn save(dir: &Path, c: &PhoneConfig) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(c).map_err(|e| e.to_string())?;
    let tmp = dir.join("phone.json.tmp");
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dir.join("phone.json")).map_err(|e| e.to_string())
}

pub fn reset(c: &mut PhoneConfig) {
    c.token = new_token();
    c.push_tokens.clear();
}

pub struct PairingCode {
    pub code: String,
    pub expires_at: i64,
}

pub fn new_code(now_ms: i64) -> PairingCode {
    let mut rng = rand::rng();
    let code = (0..8)
        .map(|_| CODE_ALPHABET[rng.random_range(0..CODE_ALPHABET.len())] as char)
        .collect();
    PairingCode { code, expires_at: now_ms + CODE_TTL_MS }
}

pub fn normalize_code(input: &str) -> String {
    input
        .chars()
        .filter(|c| *c != '-' && !c.is_whitespace())
        .collect::<String>()
        .to_uppercase()
}

pub fn display_code(code: &str) -> String {
    if code.len() <= 4 || !code.is_ascii() {
        return code.to_string();
    }
    format!("{}-{}", &code[..4], &code[4..])
}

pub fn tokens_match(a: &str, b: &str) -> bool {
    a.as_bytes().ct_eq(b.as_bytes()).into()
}

pub fn is_allowed(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let o = v4.octets();
            o[0] == 127
                || o[0] == 10
                || (o[0] == 172 && (16..=31).contains(&o[1]))
                || (o[0] == 192 && o[1] == 168)
                || (o[0] == 100 && (64..=127).contains(&o[1]))
        }
        IpAddr::V6(v6) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return is_allowed(IpAddr::V4(v4));
            }
            let s = v6.segments();
            v6.is_loopback() || (s[0] == 0xfd7a && s[1] == 0x115c && s[2] == 0xa1e0)
        }
    }
}

#[derive(Default)]
struct Entry {
    fails: Vec<i64>,
    locked_until: i64,
}

#[derive(Default)]
pub struct Guard {
    entries: HashMap<IpAddr, Entry>,
}

impl Guard {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn blocked(&self, ip: IpAddr, now_ms: i64) -> bool {
        self.entries.get(&ip).is_some_and(|e| now_ms < e.locked_until)
    }

    pub fn fail(&mut self, ip: IpAddr, now_ms: i64) {
        let e = self.entries.entry(ip).or_default();
        e.fails.retain(|t| now_ms - *t < FAIL_WINDOW_MS);
        e.fails.push(now_ms);
        if e.fails.len() >= FAIL_LIMIT {
            e.locked_until = now_ms + LOCK_MS;
            e.fails.clear();
        }
    }

    pub fn success(&mut self, ip: IpAddr) {
        self.entries.remove(&ip);
    }
}

fn enc(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

pub fn pair_url(lan: Option<&str>, tailscale: Option<&str>, port: u16, token: &str, pc_name: &str) -> String {
    let mut q = Vec::new();
    if let Some(h) = lan {
        q.push(format!("h={}", enc(h)));
    }
    if let Some(ts) = tailscale {
        q.push(format!("ts={}", enc(ts)));
    }
    q.push(format!("p={port}"));
    q.push(format!("t={}", enc(token)));
    q.push(format!("n={}", enc(pc_name)));
    format!("aicompanion://pair?{}", q.join("&"))
}
