use ai_companion::phone::*;
use std::net::IpAddr;

fn ip(s: &str) -> IpAddr {
    s.parse().unwrap()
}

#[test]
fn config_round_trips_and_defaults_port() {
    let d = tempfile::tempdir().unwrap();
    let mut c = load(d.path());
    assert!(!c.enabled);
    assert_eq!(c.port, 47823);
    assert_eq!(c.token.len(), 43);
    c.enabled = true;
    c.port = 50000;
    c.push_tokens.push("ExponentPushToken[x]".into());
    save(d.path(), &c).unwrap();
    assert!(!d.path().join("phone.json.tmp").exists());
    let back = load(d.path());
    assert!(back.enabled);
    assert_eq!(back.port, 50000);
    assert_eq!(back.token, c.token);
    assert_eq!(back.push_tokens, c.push_tokens);

    std::fs::write(d.path().join("phone.json"), "").unwrap();
    let e = load(d.path());
    assert!(!e.enabled);
    assert_eq!(e.port, 47823);
    assert_eq!(e.token.len(), 43);
    std::fs::write(d.path().join("phone.json"), r#"{"port":0,"token":"abc"}"#).unwrap();
    assert_eq!(load(d.path()).port, 47823);
}

#[test]
fn reset_changes_token_and_clears_push() {
    let mut c = PhoneConfig::default();
    c.token = new_token();
    c.push_tokens.push("a".into());
    let old = c.token.clone();
    reset(&mut c);
    assert_ne!(c.token, old);
    assert_eq!(c.token.len(), 43);
    assert!(c.push_tokens.is_empty());
}

#[test]
fn codes_use_safe_alphabet() {
    let alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    for _ in 0..100 {
        let p = new_code(1000);
        assert_eq!(p.code.len(), 8);
        assert!(p.code.chars().all(|c| alphabet.contains(c)));
        assert!(!p.code.chars().any(|c| "0OI1L".contains(c)));
        assert_eq!(p.expires_at, 1000 + 600_000);
    }
}

#[test]
fn normalize_and_display() {
    assert_eq!(normalize_code(" k7qm-4xpa "), "K7QM4XPA");
    assert_eq!(display_code("K7QM4XPA"), "K7QM-4XPA");
    assert!(tokens_match("abc", "abc"));
    assert!(!tokens_match("abc", "abd"));
    assert!(!tokens_match("abc", "abcd"));
}

#[test]
fn allowlist() {
    for a in ["192.168.1.5", "10.0.0.2", "172.20.1.1", "100.75.91.17", "127.0.0.1", "fd7a:115c:a1e0::1", "::1"] {
        assert!(is_allowed(ip(a)), "{a}");
    }
    for a in ["8.8.8.8", "172.32.0.1", "100.128.0.1", "2001:db8::1"] {
        assert!(!is_allowed(ip(a)), "{a}");
    }
}

#[test]
fn guard_locks_after_ten_failures_for_ten_minutes() {
    let a = ip("192.168.1.9");
    let mut g = Guard::new();
    for i in 0..10 {
        g.fail(a, i * 1000);
    }
    let last = 9000;
    assert!(g.blocked(a, last + 1000));
    assert!(g.blocked(a, last + 599_000));
    assert!(!g.blocked(a, last + 601_000));
    assert!(!g.blocked(ip("192.168.1.10"), last + 1000));

    let mut g = Guard::new();
    for i in 0..9 {
        g.fail(a, i * 15_000);
    }
    assert!(!g.blocked(a, 135_000));
    g.success(a);
    g.fail(a, 136_000);
    assert!(!g.blocked(a, 137_000));
}

#[test]
fn pair_url_encodes_and_omits_ts() {
    let u = pair_url(Some("192.168.1.5"), None, 47823, "tok", "My PC");
    assert_eq!(u, "aicompanion://pair?h=192.168.1.5&p=47823&t=tok&n=My%20PC");
    let u = pair_url(Some("192.168.1.5"), Some("100.75.91.17"), 47823, "tok", "PC");
    assert!(u.contains("&ts=100.75.91.17&"));
}

#[test]
fn load_persists_generated_token() {
    let d = tempfile::tempdir().unwrap();
    let a = load(d.path());
    let b = load(d.path());
    assert_eq!(a.token, b.token);
}

#[test]
fn allowlist_ipv4_mapped() {
    assert!(is_allowed(ip("::ffff:192.168.1.5")));
    assert!(!is_allowed(ip("::ffff:8.8.8.8")));
}

#[test]
fn debug_redacts_secrets() {
    let mut c = PhoneConfig::default();
    c.token = "SECRETTOKEN".into();
    c.push_tokens.push("PUSHSECRET".into());
    let s = format!("{c:?}");
    assert!(!s.contains("SECRETTOKEN") && !s.contains("PUSHSECRET"));
}
