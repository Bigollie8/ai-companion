//! Runtime glue for phone access: Tauri commands, the HTTP server lifecycle, the summary feed,
//! push notices and the tray menu. All logic it calls lives in the tested library modules.

use ai_companion::{
    mobile, phone,
    push::{self, PushState},
    server::{self, Running, Shared, SharedPhone},
};
use serde::Serialize;
use serde_json::Value;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Wry,
};
use tauri_plugin_autostart::ManagerExt;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PhoneStatus {
    enabled: bool,
    port: u16,
    lan: Option<String>,
    tailscale: Option<String>,
    pc_name: String,
    code: Option<String>,
    code_expires_at: Option<i64>,
    qr_svg: Option<String>,
    paired_phones: usize,
    start_with_windows: bool,
    error: Option<String>,
}

/// Managed state. `shared.config` is the single runtime source of truth for `PhoneConfig`.
pub struct PhoneRuntime {
    shared: SharedPhone,
    running: Mutex<Option<Running>>,
    error: Mutex<Option<String>>,
    save_lock: Mutex<()>,
    push: Mutex<PushState>,
    tray_item: Mutex<Option<CheckMenuItem<Wry>>>,
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn pc_name() -> String {
    std::env::var("COMPUTERNAME")
        .ok()
        .filter(|n| !n.trim().is_empty())
        .unwrap_or_else(|| "This PC".into())
}

impl PhoneRuntime {
    pub fn new(config_dir: PathBuf) -> Self {
        let config = phone::load(&config_dir);
        let (lan, tailscale) = server::addresses();
        let shared = Arc::new(Mutex::new(Shared {
            summary: None,
            config,
            code: None,
            guard: phone::Guard::new(),
            lan,
            tailscale,
            pc_name: pc_name(),
            config_dir,
        }));
        Self {
            shared,
            running: Mutex::new(None),
            error: Mutex::new(None),
            save_lock: Mutex::new(()),
            push: Mutex::new(PushState::default()),
            tray_item: Mutex::new(None),
        }
    }

    fn enabled(&self) -> bool {
        self.shared.lock().map(|s| s.config.enabled).unwrap_or(false)
    }

    /// Writes the current config; the lock on `shared` is released before touching the disk.
    fn persist(&self) -> Result<(), String> {
        let (dir, config) = {
            let s = self.shared.lock().map_err(|e| e.to_string())?;
            (s.config_dir.clone(), s.config.clone())
        };
        let _guard = self.save_lock.lock().map_err(|e| e.to_string())?;
        phone::save(&dir, &config)
    }

    fn set_error(&self, error: Option<String>) {
        if let Ok(mut e) = self.error.lock() {
            *e = error;
        }
    }

    /// Starts or stops the server and records any start error. A failed start turns the
    /// preference off, unless `keep_preference` is set (startup), which leaves it as saved.
    fn apply_enabled(&self, enabled: bool, keep_preference: bool) {
        let mut running = match self.running.lock() {
            Ok(r) => r,
            Err(_) => return,
        };
        let mut error = None;
        let on = if enabled {
            if running.is_none() {
                let port = self.shared.lock().map(|s| s.config.port).unwrap_or(phone::DEFAULT_PORT);
                match server::start(self.shared.clone(), port) {
                    Ok(r) => *running = Some(r),
                    Err(e) => {
                        eprintln!("phone: {e}");
                        error = Some(e);
                    }
                }
            }
            running.is_some()
        } else {
            if let Some(r) = running.take() {
                r.stop();
            }
            false
        };
        drop(running);
        if let Ok(mut s) = self.shared.lock() {
            if on || !(enabled && keep_preference) {
                s.config.enabled = on;
            }
            s.code = on.then(|| phone::new_code(now_ms()));
        }
        self.set_error(error);
    }

    pub fn status(&self) -> PhoneStatus {
        let (lan, tailscale) = server::addresses();
        let running_port = self.running.lock().ok().and_then(|r| r.as_ref().map(Running::port));
        let error = self.error.lock().ok().and_then(|e| e.clone());
        let mut s = self.shared.lock().unwrap_or_else(|e| e.into_inner());
        s.lan = lan;
        s.tailscale = tailscale;
        let enabled = s.config.enabled;
        let port = running_port.unwrap_or(s.config.port);
        let code = s.code.as_ref().filter(|c| c.expires_at > now_ms());
        // Only offer the pairing QR while the server is actually listening.
        let qr_svg = running_port
            .is_some()
            .then(|| {
                qr_svg(&phone::pair_url(
                    s.lan.as_deref(),
                    s.tailscale.as_deref(),
                    port,
                    &s.config.token,
                    &s.pc_name,
                ))
            })
            .flatten();
        PhoneStatus {
            enabled,
            port,
            lan: s.lan.clone(),
            tailscale: s.tailscale.clone(),
            pc_name: s.pc_name.clone(),
            code: code.map(|c| phone::display_code(&c.code)),
            code_expires_at: code.map(|c| c.expires_at),
            qr_svg,
            paired_phones: s.config.push_tokens.len(),
            start_with_windows: s.config.start_with_windows,
            error,
        }
    }
}

fn qr_svg(url: &str) -> Option<String> {
    use qrcode::render::svg;
    let code = qrcode::QrCode::new(url.as_bytes()).ok()?;
    let xml = code
        .render::<svg::Color>()
        .min_dimensions(220, 220)
        .dark_color(svg::Color("#ece9ff"))
        .light_color(svg::Color("transparent"))
        .build();
    // Drop the XML declaration so the markup can be inlined directly.
    xml.find("<svg").map(|i| xml[i..].to_string())
}

fn runtime(app: &AppHandle) -> tauri::State<'_, PhoneRuntime> {
    app.state::<PhoneRuntime>()
}

/// Recomputes the status, syncs hide-on-close and the tray check, and emits `phone:status`.
fn publish(app: &AppHandle) -> PhoneStatus {
    let rt = runtime(app);
    let status = rt.status();
    crate::window::set_hide_on_close(app, status.enabled);
    if let Some(item) = rt.tray_item.lock().ok().and_then(|i| i.clone()) {
        let _ = item.set_checked(status.enabled);
    }
    let _ = app.emit("phone:status", status.clone());
    status
}

fn set_enabled(app: &AppHandle, enabled: bool) -> PhoneStatus {
    let rt = runtime(app);
    rt.apply_enabled(enabled, false);
    if let Err(e) = rt.persist() {
        rt.set_error(Some(format!("Could not save phone settings: {e}")));
    }
    publish(app)
}

/// Startup: resume phone access if it was left on. Call once, after the runtime is managed.
/// A failed start (e.g. port busy) only reports `error`; the saved preference stays on.
pub fn init(app: &AppHandle) {
    let rt = runtime(app);
    if rt.enabled() {
        rt.apply_enabled(true, true);
    }
    publish(app);
}

/// Feeds a freshly computed dashboard snapshot to the phone server and sends any push notices.
/// Call after `snapshot()` returns, outside the data lock.
pub fn on_snapshot(app: &AppHandle, data: &Value) {
    let Some(rt) = app.try_state::<PhoneRuntime>() else { return };
    let (dir, name) = match rt.shared.lock() {
        Ok(s) => (s.config_dir.clone(), s.pc_name.clone()),
        Err(_) => return,
    };
    let now = chrono::Local::now().fixed_offset();
    let summary = mobile::summary(data, &mobile::hidden_projects(&dir), &name, now);
    server::set_summary(&rt.shared, &summary);
    let (enabled, tokens) = match rt.shared.lock() {
        Ok(s) => (s.config.enabled, s.config.push_tokens.clone()),
        Err(_) => return,
    };
    if !enabled {
        return;
    }
    let bodies = match rt.push.lock() {
        Ok(mut state) => push::decide(&mut state, &summary, now.timestamp_millis()),
        Err(_) => return,
    };
    if bodies.is_empty() || tokens.is_empty() {
        return;
    }
    let messages = push::expo_messages(&tokens, &bodies);
    std::thread::spawn(move || {
        if let Err(e) = push::send(&messages) {
            eprintln!("phone: push send failed: {e}");
        }
    });
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let enabled = runtime(app).enabled();
    let open = MenuItem::with_id(app, "open", "Open", true, None::<&str>)?;
    let phone_item = CheckMenuItem::with_id(app, "phone", "Phone access", true, enabled, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &phone_item, &quit])?;
    if let Ok(mut item) = runtime(app).tray_item.lock() {
        *item = Some(phone_item);
    }
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("AI Companion")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main(app),
            "phone" => {
                let app = app.clone();
                // Stopping the server joins its thread; keep that off the UI thread.
                std::thread::spawn(move || {
                    let wanted = !runtime(&app).enabled();
                    set_enabled(&app, wanted);
                });
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

async fn blocking(app: AppHandle, f: impl FnOnce(&AppHandle) -> PhoneStatus + Send + 'static) -> Result<PhoneStatus, String> {
    tauri::async_runtime::spawn_blocking(move || f(&app))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn phone_status(app: AppHandle) -> Result<PhoneStatus, String> {
    blocking(app, |app| runtime(app).status()).await
}

#[tauri::command]
pub async fn phone_set_enabled(app: AppHandle, enabled: bool) -> Result<PhoneStatus, String> {
    blocking(app, move |app| set_enabled(app, enabled)).await
}

#[tauri::command]
pub async fn phone_new_code(app: AppHandle) -> Result<PhoneStatus, String> {
    blocking(app, |app| {
        if let Ok(mut s) = runtime(app).shared.lock() {
            if s.config.enabled {
                s.code = Some(phone::new_code(now_ms()));
            }
        }
        publish(app)
    })
    .await
}

#[tauri::command]
pub async fn phone_reset(app: AppHandle) -> Result<PhoneStatus, String> {
    blocking(app, |app| {
        let rt = runtime(app);
        if let Ok(mut s) = rt.shared.lock() {
            phone::reset(&mut s.config);
            s.code = s.config.enabled.then(|| phone::new_code(now_ms()));
        }
        if let Ok(mut state) = rt.push.lock() {
            *state = PushState::default();
        }
        let saved = rt.persist().err().map(|e| format!("Could not save phone settings: {e}"));
        rt.set_error(saved);
        publish(app)
    })
    .await
}

#[tauri::command]
pub async fn phone_set_autostart(app: AppHandle, enabled: bool) -> Result<PhoneStatus, String> {
    blocking(app, move |app| {
        let rt = runtime(app);
        let launcher = app.autolaunch();
        let result = if enabled { launcher.enable() } else { launcher.disable() };
        let error = match result {
            Ok(()) => {
                if let Ok(mut s) = rt.shared.lock() {
                    s.config.start_with_windows = enabled;
                }
                rt.persist().err().map(|e| format!("Could not save phone settings: {e}"))
            }
            Err(e) => Some(format!("Could not change start with Windows: {e}")),
        };
        rt.set_error(error);
        publish(app)
    })
    .await
}
