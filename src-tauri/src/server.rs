//! Token-protected HTTP server for the phone app, plus LAN/Tailscale address discovery and Bonjour.

use crate::phone::{self, Guard, PairingCode, PhoneConfig};
use serde_json::{json, Value};
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::io::Read;
use std::net::IpAddr;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread::JoinHandle;
use std::time::Duration;

const MAX_BODY: usize = 4096;
const DEV_ORIGIN: &str = "http://localhost:8081";

pub struct Shared {
    pub summary: Option<(String, String)>,
    pub config: PhoneConfig,
    pub code: Option<PairingCode>,
    pub guard: Guard,
    pub lan: Option<String>,
    pub tailscale: Option<String>,
    pub pc_name: String,
    pub config_dir: PathBuf,
    /// Serialises every write of phone.json (they share one temp file), whoever triggers it.
    pub save_lock: Arc<Mutex<()>>,
}

pub type SharedPhone = Arc<Mutex<Shared>>;

/// Locks the shared state, recovering it if a worker panicked while holding it.
pub fn lock(shared: &SharedPhone) -> MutexGuard<'_, Shared> {
    shared.lock().unwrap_or_else(|e| e.into_inner())
}

/// Writes phone.json. The config snapshot is taken while holding the save lock, so a slower
/// writer can never overwrite a newer config (for example an old token after Reset pairing).
pub fn save_config(shared: &SharedPhone) -> Result<(), String> {
    let save_lock = lock(shared).save_lock.clone();
    let _writing = save_lock.lock().unwrap_or_else(|e| e.into_inner());
    let (dir, config) = {
        let s = lock(shared);
        (s.config_dir.clone(), s.config.clone())
    };
    phone::save(&dir, &config)
}

pub fn set_summary(shared: &SharedPhone, summary: &Value) {
    let body = summary.to_string();
    let mut h = DefaultHasher::new();
    body.hash(&mut h);
    let etag = format!("\"{:016x}\"", h.finish());
    lock(shared).summary = Some((body, etag));
}

pub struct Request<'a> {
    pub method: &'a str,
    pub path: &'a str,
    pub ip: IpAddr,
    pub auth: Option<&'a str>,
    pub if_none_match: Option<&'a str>,
    pub origin: Option<&'a str>,
    pub body: &'a [u8],
    pub now_ms: i64,
}

pub struct Reply {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

fn reply(status: u16) -> Reply {
    Reply { status, headers: Vec::new(), body: Vec::new() }
}

fn json_reply(status: u16, v: Value) -> Reply {
    let mut r = reply(status);
    r.headers.push(("Content-Type".into(), "application/json".into()));
    r.headers.push(("Cache-Control".into(), "no-store".into()));
    r.body = v.to_string().into_bytes();
    r
}

pub fn route(shared: &SharedPhone, req: Request) -> Reply {
    let mut r = route_inner(shared, &req);
    if cfg!(debug_assertions) && req.origin == Some(DEV_ORIGIN) {
        for (k, v) in [
            ("Access-Control-Allow-Origin", DEV_ORIGIN),
            ("Access-Control-Allow-Headers", "Authorization, If-None-Match, Content-Type"),
            ("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS"),
            ("Access-Control-Expose-Headers", "ETag"),
        ] {
            r.headers.push((k.into(), v.into()));
        }
    }
    r
}

fn route_inner(shared: &SharedPhone, req: &Request) -> Reply {
    if !phone::is_allowed(req.ip) {
        return reply(403);
    }
    let mut s = lock(shared);
    if s.guard.blocked(req.ip, req.now_ms) {
        return reply(429);
    }
    if req.method == "OPTIONS" {
        return reply(204);
    }
    if req.body.len() > MAX_BODY {
        return reply(413);
    }
    if req.method == "POST" && req.path == "/v1/pair" {
        return pair(&mut s, req);
    }
    let authed = req
        .auth
        .and_then(|a| a.strip_prefix("Bearer "))
        .is_some_and(|t| phone::tokens_match(t, &s.config.token));
    if !authed {
        s.guard.fail(req.ip, req.now_ms);
        return json_reply(401, json!({"error": "unauthorized"}));
    }
    s.guard.success(req.ip);
    match (req.method, req.path) {
        ("GET", "/v1/summary") => match &s.summary {
            None => json_reply(503, json!({"error": "warming up"})),
            Some((body, etag)) => {
                let mut r = if req.if_none_match == Some(etag.as_str()) {
                    reply(304)
                } else {
                    let mut r = reply(200);
                    r.body = body.clone().into_bytes();
                    r.headers.push(("Content-Type".into(), "application/json".into()));
                    r
                };
                r.headers.push(("ETag".into(), etag.clone()));
                r.headers.push(("Cache-Control".into(), "no-store".into()));
                r
            }
        },
        ("POST", "/v1/push-token") | ("DELETE", "/v1/push-token") => push_token(s, shared, req),
        _ => json_reply(404, json!({"error": "not found"})),
    }
}

fn pair(s: &mut Shared, req: &Request) -> Reply {
    let given = serde_json::from_slice::<Value>(req.body)
        .ok()
        .and_then(|v| v.get("code").and_then(|c| c.as_str().map(phone::normalize_code)));
    let ok = match (&given, &s.code) {
        (Some(g), Some(c)) => req.now_ms < c.expires_at && phone::tokens_match(g, &c.code),
        _ => false,
    };
    if !ok {
        s.guard.fail(req.ip, req.now_ms);
        return json_reply(401, json!({"error": "invalid code"}));
    }
    s.guard.success(req.ip);
    s.code = None;
    json_reply(
        200,
        json!({
            "token": s.config.token,
            "lan": s.lan,
            "tailscale": s.tailscale,
            "port": s.config.port,
            "pcName": s.pc_name,
        }),
    )
}

fn push_token(mut s: MutexGuard<'_, Shared>, shared: &SharedPhone, req: &Request) -> Reply {
    let tok = serde_json::from_slice::<Value>(req.body)
        .ok()
        .and_then(|v| v.get("token").and_then(|t| t.as_str().map(String::from)))
        .filter(|t| t.starts_with("ExponentPushToken["));
    let Some(tok) = tok else {
        return json_reply(400, json!({"error": "bad push token"}));
    };
    if req.method == "POST" {
        if !s.config.push_tokens.contains(&tok) {
            s.config.push_tokens.push(tok);
        }
    } else {
        s.config.push_tokens.retain(|t| *t != tok);
    }
    drop(s);
    match save_config(shared) {
        Ok(()) => reply(204),
        Err(_) => json_reply(500, json!({"error": "save failed"})),
    }
}

pub struct Running {
    stop: Arc<AtomicBool>,
    handle: JoinHandle<()>,
    mdns: Option<mdns_sd::ServiceDaemon>,
    port: u16,
}

impl Running {
    pub fn port(&self) -> u16 {
        self.port
    }

    pub fn stop(self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(m) = self.mdns {
            let _ = m.shutdown();
        }
        let _ = self.handle.join();
    }
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn handle(shared: &SharedPhone, mut request: tiny_http::Request) {
    let Some(addr) = request.remote_addr().map(|a| a.ip()) else {
        let _ = request.respond(tiny_http::Response::empty(403));
        return;
    };
    if cfg!(debug_assertions) {
        eprintln!("phone: {} {} {}", addr, request.method(), request.url());
    }
    let hdr = |name: &'static str| {
        request
            .headers()
            .iter()
            .find(|h| h.field.equiv(name))
            .map(|h| h.value.as_str().to_string())
    };
    let auth = hdr("Authorization");
    let inm = hdr("If-None-Match");
    let origin = hdr("Origin");
    let method = request.method().as_str().to_string();
    let url = request.url().to_string();
    let path = url.split('?').next().unwrap_or("").to_string();
    // Never read a body for peers that route() would reject anyway, or that announce an oversized one.
    let reject_early = {
        let s = lock(shared);
        !phone::is_allowed(addr) || s.guard.blocked(addr, now_ms())
    };
    let oversized = request.body_length().is_some_and(|n| n > MAX_BODY);
    let mut body = Vec::new();
    if oversized {
        body = vec![0; MAX_BODY + 1];
    } else if !reject_early {
        let _ = request.as_reader().take(MAX_BODY as u64 + 1).read_to_end(&mut body);
    }
    let r = route(
        shared,
        Request {
            method: &method,
            path: &path,
            ip: addr,
            auth: auth.as_deref(),
            if_none_match: inm.as_deref(),
            origin: origin.as_deref(),
            body: &body,
            now_ms: now_ms(),
        },
    );
    let mut resp = tiny_http::Response::from_data(r.body).with_status_code(r.status);
    for (k, v) in r.headers {
        if let Ok(h) = tiny_http::Header::from_bytes(k.as_bytes(), v.as_bytes()) {
            resp.add_header(h);
        }
    }
    let _ = request.respond(resp);
}

pub fn start(shared: SharedPhone, port: u16) -> Result<Running, String> {
    let server = tiny_http::Server::http(("0.0.0.0", port))
        .map_err(|e| format!("could not listen on port {port}: {e}"))?;
    let bound = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(port);
    let name = lock(&shared).pc_name.clone();
    let mdns = register_bonjour(&name, bound, addresses().0);
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    let handle = std::thread::spawn(move || {
        while !flag.load(Ordering::SeqCst) {
            match server.recv_timeout(Duration::from_millis(250)) {
                // One short-lived worker per request: a stalled peer can never block accept or stop().
                Ok(Some(req)) => {
                    let sh = shared.clone();
                    std::thread::spawn(move || handle(&sh, req));
                }
                Ok(None) => {}
                Err(e) => {
                    eprintln!("phone: server loop ended: {e}");
                    break;
                }
            }
        }
    });
    Ok(Running { stop, handle, mdns, port: bound })
}

/// Advertises only the PC's home-network address when known, so phones never pick a VirtualBox
/// or WSL adapter address they cannot reach.
fn register_bonjour(name: &str, port: u16, lan: Option<String>) -> Option<mdns_sd::ServiceDaemon> {
    let result = (|| -> Result<mdns_sd::ServiceDaemon, String> {
        let daemon = mdns_sd::ServiceDaemon::new().map_err(|e| e.to_string())?;
        let host = format!("{}.local.", name.replace(|c: char| !c.is_ascii_alphanumeric() && c != '-', "-"));
        let props = [("name", name), ("v", "1")];
        let ip = lan.unwrap_or_default();
        let info = mdns_sd::ServiceInfo::new("_aicompanion._tcp.local.", name, &host, ip.as_str(), port, &props[..])
            .map_err(|e| e.to_string())?;
        let info = if ip.is_empty() { info.enable_addr_auto() } else { info };
        daemon.register(info).map_err(|e| e.to_string())?;
        Ok(daemon)
    })();
    match result {
        Ok(d) => Some(d),
        Err(e) => {
            eprintln!("phone: Bonjour registration failed: {e}");
            None
        }
    }
}

/// (home-network IPv4, Tailscale IPv4). The home address is the default-route interface when it
/// is private; otherwise the first private IPv4 outside 100.64/10.
pub fn addresses() -> (Option<String>, Option<String>) {
    let routed = match local_ip_address::local_ip() {
        Ok(IpAddr::V4(v4)) if v4.is_private() => Some(v4.to_string()),
        _ => None,
    };
    let mut lan = routed;
    let mut ts = None;
    for (_, ip) in local_ip_address::list_afinet_netifas().unwrap_or_default() {
        let IpAddr::V4(v4) = ip else { continue };
        let o = v4.octets();
        if o[0] == 100 && (64..=127).contains(&o[1]) {
            ts.get_or_insert(v4.to_string());
        } else if v4.is_private() {
            lan.get_or_insert(v4.to_string());
        }
    }
    (lan, ts)
}
