#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod phone_access;
mod window;
use ai_companion::{
    aggregate, csv,
    data::{Reader, Sources},
    limits,
};
use notify::{RecursiveMode, Watcher};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{Emitter, Manager};

struct DataState {
    reader: Reader,
    sources: Sources,
    /// Outcome of the latest Claude allowance check: ok, off, no-credentials, expired or error.
    claude_status: &'static str,
    poll_now: Arc<AtomicBool>,
}
type SharedData = Arc<Mutex<DataState>>;
const LIMITS_INTERVAL: Duration = Duration::from_secs(300);
fn config_dir() -> Result<std::path::PathBuf, String> {
    Ok(dirs::config_dir()
        .ok_or("No application data directory")?
        .join("ai-companion"))
}
fn snapshot(state: &mut DataState) -> Value {
    let DataState {
        reader,
        sources,
        claude_status,
        ..
    } = state;
    let mut value = aggregate::all(reader, sources);
    value["claudeLimitsStatus"] = json!(claude_status);
    value
}
#[tauri::command]
fn renderer_preferences() -> Result<Value, String> {
    let path = config_dir()?.join("renderer-preferences.json");
    if !path.exists() {
        return Ok(serde_json::json!({}));
    }
    serde_json::from_slice(&std::fs::read(path).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn save_renderer_preferences(
    app: tauri::AppHandle,
    values: std::collections::BTreeMap<String, String>,
) -> Result<(), String> {
    if values
        .keys()
        .any(|k| {
            !["dashboard.hiddenProjects", "mini-alerts", "claude-limits"].contains(&k.as_str())
        })
    {
        return Err("Unknown preference".into());
    }
    let dir = config_dir()?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let tmp = dir.join("renderer-preferences.json.tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec(&values).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(tmp, dir.join("renderer-preferences.json")).map_err(|e| e.to_string())?;
    if values.contains_key("dashboard.hiddenProjects") {
        // Hiding a project must reach the phone at once, not at the next data change.
        let app = app.clone();
        std::thread::spawn(move || republish_phone(&app));
    }
    Ok(())
}
/// Rebuilds the phone summary from a fresh snapshot. Call off the UI thread.
pub(crate) fn republish_phone(app: &tauri::AppHandle) {
    let Some(state) = app.try_state::<SharedData>() else { return };
    // The DataState lock is released before the phone feed runs.
    let value = {
        let mut data = state.lock().unwrap_or_else(|e| e.into_inner());
        snapshot(&mut data)
    };
    phone_access::on_snapshot(app, &value);
}
#[tauri::command]
async fn refresh_data(
    app: tauri::AppHandle,
    state: tauri::State<'_, SharedData>,
) -> Result<Value, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let value = {
            let mut state = state.lock().map_err(|e| e.to_string())?;
            state.poll_now.store(true, Ordering::Relaxed);
            snapshot(&mut state)
        };
        phone_access::on_snapshot(&app, &value);
        Ok(value)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[derive(Deserialize)]
struct Range {
    from: f64,
    to: f64,
}
#[tauri::command]
async fn export_csv(
    app: tauri::AppHandle,
    state: tauri::State<'_, SharedData>,
    range: Range,
    hidden: Vec<String>,
    provider: String,
) -> Result<String, String> {
    if !["all", "claude", "codex"].contains(&provider.as_str())
        || !range.from.is_finite()
        || !range.to.is_finite()
    {
        return Err("Invalid export filter".into());
    }
    let data = refresh_data(app, state).await?;
    Ok(csv::export(&data, range.from, range.to, &hidden, &provider))
}
fn start_watcher(app: tauri::AppHandle, state: SharedData) {
    std::thread::spawn(move || {
        let (tx, rx) = mpsc::channel();
        let mut watcher =
            notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
                if let Ok(event) = event {
                    if !matches!(event.kind, notify::EventKind::Access(_)) {
                        let _ = tx.send(());
                    }
                }
            })
            .ok();
        let mut watched = std::collections::HashSet::new();
        let mut last = Instant::now() - Duration::from_secs(60);
        loop {
            // Retry missing roots so newly installed providers are discovered without a restart.
            if let Ok(data) = state.lock() {
                let mut roots = vec![data.sources.claude(), data.sources.codex.clone()];
                roots.extend(data.sources.desktop_roots());
                if let Some(w) = watcher.as_mut() {
                    for path in roots {
                        if path.is_dir()
                            && !watched.contains(&path)
                            && w.watch(&path, RecursiveMode::Recursive).is_ok()
                        {
                            watched.insert(path);
                        }
                    }
                }
            }
            let changed = rx.recv_timeout(Duration::from_secs(1)).is_ok();
            if changed {
                // Debounce writes, but do not starve refreshes during a long streaming response.
                let started = Instant::now();
                while started.elapsed() < Duration::from_secs(2)
                    && rx.recv_timeout(Duration::from_millis(350)).is_ok()
                {}
            }
            if changed || last.elapsed() >= Duration::from_secs(60) {
                let value = state.lock().ok().map(|mut data| snapshot(&mut data));
                if let Some(value) = value {
                    let _ = app.emit("data:update", &value);
                    phone_access::on_snapshot(&app, &value);
                }
                last = Instant::now();
            }
        }
    });
}
/// Poll the Claude usage endpoint for the account allowance, the one outbound call the app makes.
/// Runs every five minutes, immediately after a manual refresh, and whenever the preference is switched.
fn start_limits_poller(app: tauri::AppHandle, state: SharedData) {
    std::thread::spawn(move || {
        let mut last: Option<Instant> = None;
        let mut was_enabled: Option<bool> = None;
        loop {
            let Ok(dir) = config_dir() else {
                std::thread::sleep(Duration::from_secs(60));
                continue;
            };
            let enabled = limits::polling_enabled(&dir);
            let (claude_dir, poll_now) = match state.lock() {
                Ok(data) => (data.sources.claude(), data.poll_now.clone()),
                Err(_) => return,
            };
            // A manual refresh re-checks at most every 30 seconds.
            let due = (poll_now.swap(false, Ordering::Relaxed)
                && last.is_none_or(|t| t.elapsed() >= Duration::from_secs(30)))
                || was_enabled != Some(enabled)
                || last.is_none_or(|t| t.elapsed() >= LIMITS_INTERVAL);
            if due {
                let now = chrono::Local::now().timestamp_millis();
                let (status, live) = if !enabled {
                    ("off", None)
                } else {
                    match limits::credentials(&claude_dir) {
                        None => ("no-credentials", None),
                        Some(c) if c.expires_at > 0 && c.expires_at <= now => ("expired", None),
                        Some(c) => match limits::fetch(&c.token) {
                            Ok(body) => match limits::from_usage(&body, now) {
                                Some(snapshot) => ("ok", Some(snapshot)),
                                None => ("error", None),
                            },
                            Err(error) => {
                                eprintln!("Claude allowance check failed: {error}");
                                ("error", None)
                            }
                        },
                    }
                };
                let value = state.lock().ok().and_then(|mut data| {
                    let changed = data.claude_status != status || live.is_some() || !enabled;
                    data.claude_status = status;
                    if live.is_some() || !enabled {
                        data.reader.claude_live = live;
                    }
                    changed.then(|| snapshot(&mut data))
                });
                if let Some(value) = value {
                    let _ = app.emit("data:update", &value);
                    phone_access::on_snapshot(&app, &value);
                }
                last = Some(Instant::now());
                was_enabled = Some(enabled);
            }
            std::thread::sleep(Duration::from_secs(1));
        }
    });
}
fn main() {
    let data = Arc::new(Mutex::new(DataState {
        reader: Reader::default(),
        sources: Sources::local(),
        claude_status: "pending",
        poll_now: Arc::new(AtomicBool::new(false)),
    }));
    let hidden = std::env::args().any(|arg| arg == "--hidden");
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .manage(data.clone())
        .manage(window::HideOnClose::default())
        .invoke_handler(tauri::generate_handler![
            refresh_data,
            export_csv,
            renderer_preferences,
            save_renderer_preferences,
            window::get_window_state,
            window::window_action,
            window::resize_mini,
            phone_access::phone_status,
            phone_access::phone_set_enabled,
            phone_access::phone_new_code,
            phone_access::phone_reset,
            phone_access::phone_set_autostart
        ])
        .setup(move |app| {
            let win = app
                .get_webview_window("main")
                .ok_or("Main window missing")?;
            window::setup(&win, !hidden)?;
            app.manage(phone_access::PhoneRuntime::new(config_dir()?));
            phone_access::init(app.handle());
            phone_access::build_tray(app.handle())?;
            start_watcher(app.handle().clone(), data.clone());
            start_limits_poller(app.handle().clone(), data.clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Could not start AI Companion");
}
