use ai_companion::phone::{self, Guard, PairingCode, PhoneConfig};
use ai_companion::server::{self, Reply, Request, Shared, SharedPhone};
use serde_json::json;
use std::net::IpAddr;
use std::sync::{Arc, Mutex};

const TOKEN: &str = "good-token";
const LAN: &str = "192.168.1.20";

fn shared(dir: &std::path::Path) -> SharedPhone {
    Arc::new(Mutex::new(Shared {
        summary: None,
        config: PhoneConfig { enabled: true, token: TOKEN.into(), ..PhoneConfig::default() },
        code: None,
        guard: Guard::new(),
        lan: Some(LAN.into()),
        tailscale: None,
        pc_name: "DESK".into(),
        config_dir: dir.to_path_buf(),
        save_lock: Arc::new(Mutex::new(())),
    }))
}

fn req<'a>(method: &'a str, path: &'a str, ip: &str, auth: Option<&'a str>, body: &'a [u8]) -> Request<'a> {
    Request {
        method,
        path,
        ip: ip.parse::<IpAddr>().unwrap(),
        auth,
        if_none_match: None,
        origin: None,
        body,
        now_ms: 1_000,
    }
}

fn bearer() -> String {
    format!("Bearer {TOKEN}")
}

fn header<'a>(r: &'a Reply, name: &str) -> Option<&'a str> {
    r.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
}

#[test]
fn public_ip_is_forbidden() {
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    let b = bearer();
    assert_eq!(server::route(&s, req("GET", "/v1/summary", "8.8.8.8", Some(&b), b"")).status, 403);
}

#[test]
fn summary_needs_token_and_supports_etag() {
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    server::set_summary(&s, &json!({"a": 1}));
    assert_eq!(server::route(&s, req("GET", "/v1/summary", "192.168.1.5", None, b"")).status, 401);
    let b = bearer();
    let r = server::route(&s, req("GET", "/v1/summary", "192.168.1.5", Some(&b), b""));
    assert_eq!(r.status, 200);
    let etag = header(&r, "ETag").unwrap().to_string();
    assert_eq!(header(&r, "Cache-Control"), Some("no-store"));
    let mut again = req("GET", "/v1/summary", "192.168.1.5", Some(&b), b"");
    again.if_none_match = Some(&etag);
    assert_eq!(server::route(&s, again).status, 304);
}

#[test]
fn summary_503_before_first_snapshot() {
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    let b = bearer();
    let r = server::route(&s, req("GET", "/v1/summary", "192.168.1.5", Some(&b), b""));
    assert_eq!(r.status, 503);
    assert!(String::from_utf8_lossy(&r.body).contains("warming up"));
}

#[test]
fn pair_with_code_is_single_use() {
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    s.lock().unwrap().code = Some(PairingCode { code: "ABCD2345".into(), expires_at: 5_000 });
    let body = br#"{"code":"abcd-2345"}"#;
    let r = server::route(&s, req("POST", "/v1/pair", "192.168.1.5", None, body));
    assert_eq!(r.status, 200);
    let text = String::from_utf8_lossy(&r.body).to_string();
    assert!(text.contains(TOKEN) && text.contains("pcName"));
    assert_eq!(server::route(&s, req("POST", "/v1/pair", "192.168.1.5", None, body)).status, 401);

    s.lock().unwrap().code = Some(PairingCode { code: "ABCD2345".into(), expires_at: 1_000 });
    assert_eq!(server::route(&s, req("POST", "/v1/pair", "192.168.1.5", None, body)).status, 401);
}

#[test]
fn ten_bad_tokens_lock_the_ip() {
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    for _ in 0..10 {
        let r = server::route(&s, req("GET", "/v1/summary", "192.168.1.5", Some("Bearer nope"), b""));
        assert_eq!(r.status, 401);
    }
    let b = bearer();
    assert_eq!(server::route(&s, req("GET", "/v1/summary", "192.168.1.5", Some(&b), b"")).status, 429);
}

#[test]
fn push_token_register_and_remove() {
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    let b = bearer();
    let ok = br#"{"token":"ExponentPushToken[abc]"}"#;
    assert_eq!(server::route(&s, req("POST", "/v1/push-token", "192.168.1.5", Some(&b), ok)).status, 204);
    assert_eq!(server::route(&s, req("POST", "/v1/push-token", "192.168.1.5", Some(&b), ok)).status, 204);
    assert_eq!(phone::load(d.path()).push_tokens, vec!["ExponentPushToken[abc]".to_string()]);
    let bad = br#"{"token":"abc"}"#;
    assert_eq!(server::route(&s, req("POST", "/v1/push-token", "192.168.1.5", Some(&b), bad)).status, 400);
    assert_eq!(server::route(&s, req("DELETE", "/v1/push-token", "192.168.1.5", Some(&b), ok)).status, 204);
    assert!(phone::load(d.path()).push_tokens.is_empty());
}

#[test]
fn oversized_body_is_413_and_unknown_is_404() {
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    let b = bearer();
    let big = vec![b'x'; 5000];
    assert_eq!(server::route(&s, req("POST", "/v1/push-token", "192.168.1.5", Some(&b), &big)).status, 413);
    assert_eq!(server::route(&s, req("GET", "/nope", "192.168.1.5", Some(&b), b"")).status, 404);
}

#[test]
fn cors_only_for_dev_origin_in_debug() {
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    let mut r = req("OPTIONS", "/v1/summary", "192.168.1.5", None, b"");
    r.origin = Some("http://localhost:8081");
    let reply = server::route(&s, r);
    assert_eq!(reply.status, 204);
    assert_eq!(header(&reply, "Access-Control-Allow-Origin").is_some(), cfg!(debug_assertions));
    let mut r = req("GET", "/v1/summary", "192.168.1.5", None, b"");
    r.origin = Some("http://evil.example");
    assert!(header(&server::route(&s, r), "Access-Control-Allow-Origin").is_none());
}

#[test]
fn start_serves_over_http() {
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    server::set_summary(&s, &json!({"ok": true}));
    let running = server::start(s, 0).unwrap();
    let url = format!("http://127.0.0.1:{}/v1/summary", running.port());
    let resp = ureq::get(&url).set("Authorization", &bearer()).call().unwrap();
    assert_eq!(resp.status(), 200);
    let t = std::time::Instant::now();
    running.stop();
    assert!(t.elapsed() < std::time::Duration::from_secs(1));
}

#[test]
fn start_fails_cleanly_when_port_taken() {
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    let l = std::net::TcpListener::bind("0.0.0.0:0").unwrap();
    let port = l.local_addr().unwrap().port();
    let err = server::start(s, port).err().expect("should fail");
    assert!(err.contains(&port.to_string()), "{err}");
}

#[test]
fn stalled_client_cannot_block_server_or_stop() {
    use std::io::Write;
    let d = tempfile::tempdir().unwrap();
    let s = shared(d.path());
    server::set_summary(&s, &json!({"ok": true}));
    let running = server::start(s, 0).unwrap();
    let port = running.port();
    let mut stalled = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
    stalled
        .write_all(b"POST /v1/push-token HTTP/1.1\r\nHost: x\r\nContent-Length: 100\r\n\r\n")
        .unwrap();
    std::thread::sleep(std::time::Duration::from_millis(300));
    let url = format!("http://127.0.0.1:{port}/v1/summary");
    let resp = ureq::get(&url).set("Authorization", &bearer()).timeout(std::time::Duration::from_secs(2)).call().unwrap();
    assert_eq!(resp.status(), 200);
    let t = std::time::Instant::now();
    running.stop();
    assert!(t.elapsed() < std::time::Duration::from_secs(1));
    drop(stalled);
}

#[test]
fn poisoned_state_does_not_stop_the_server_or_summary_feed() {
    let dir = tempfile::tempdir().unwrap();
    let s = shared(dir.path());
    let poisoner = s.clone();
    let _ = std::thread::spawn(move || {
        let _guard = poisoner.lock().unwrap();
        panic!("worker died");
    })
    .join();
    server::set_summary(&s, &json!({"a": 1}));
    let b = format!("Bearer {TOKEN}");
    assert_eq!(server::route(&s, req("GET", "/v1/summary", "192.168.1.5", Some(&b), b"")).status, 200);
}

#[test]
fn save_config_writes_the_current_config_under_the_shared_lock() {
    let dir = tempfile::tempdir().unwrap();
    let s = shared(dir.path());
    server::lock(&s).config.push_tokens.push("ExponentPushToken[x]".into());
    server::save_config(&s).unwrap();
    assert_eq!(phone::load(dir.path()).push_tokens, vec!["ExponentPushToken[x]".to_string()]);
}
