use tauri::{AppHandle, Manager, Emitter, WebviewWindowBuilder, WebviewUrl, Runtime, WindowEvent};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

// QuickTool window dimensions - defined once for consistency
pub const QUICKTOOL_WIDTH: f64 = 190.0;
pub const QUICKTOOL_HEIGHT: f64 = 35.0;

// Guard against macOS firing focus-loss during activation or right before a tray click.
static LAST_QUICKNOTE_SHOW_MS: AtomicU64 = AtomicU64::new(0);
static LAST_QUICKNOTE_BLUR_MS: AtomicU64 = AtomicU64::new(0);
const QUICKNOTE_BLUR_GRACE_MS: u64 = 300;
const QUICKNOTE_TRAY_REOPEN_GUARD_MS: u64 = 250;
pub const QUICKNOTE_POPOVER_WIDTH: f64 = 380.0;
pub const QUICKNOTE_POPOVER_HEIGHT: f64 = 480.0;
pub const QUICKNOTE_SPOTLIGHT_WIDTH: f64 = 520.0;
pub const QUICKNOTE_SPOTLIGHT_HEIGHT: f64 = 220.0;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Attach close-to-hide and blur-to-hide behavior to the floating quicknote window.
pub fn attach_quicknote_window_events<R: Runtime>(window: &tauri::WebviewWindow<R>) {
    let window_clone = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = window_clone.hide();
        }
        WindowEvent::Focused(false) => {
            let now = now_ms();
            let elapsed = now.saturating_sub(LAST_QUICKNOTE_SHOW_MS.load(Ordering::SeqCst));
            if elapsed >= QUICKNOTE_BLUR_GRACE_MS && window_clone.is_visible().unwrap_or(false) {
                LAST_QUICKNOTE_BLUR_MS.store(now, Ordering::SeqCst);
                let _ = window_clone.hide();
            }
        }
        _ => {}
    });
}

fn show_quicknote_window_at<R: Runtime>(
    window: &tauri::WebviewWindow<R>,
    mode: &str,
    size: (f64, f64),
    position: Option<(f64, f64)>,
) {
    LAST_QUICKNOTE_SHOW_MS.store(now_ms(), Ordering::SeqCst);
    let _ = window.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));
    let _ = window.set_visible_on_all_workspaces(true);
    let _ = window.set_always_on_top(true);
    let _ = window.set_size(tauri::Size::Logical(tauri::LogicalSize::new(size.0, size.1)));
    if let Some((x, y)) = position {
        let _ = window.set_position(tauri::Position::Logical(tauri::LogicalPosition::new(x, y)));
    } else {
        let _ = window.center();
    }
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    let _ = window.emit("quicknote-shown", serde_json::json!({ "mode": mode }));
}

fn ensure_quicknote_window<R: Runtime>(app: &AppHandle<R>) -> Result<tauri::WebviewWindow<R>, String> {
    if let Some(window) = app.get_webview_window("quicknote") {
        return Ok(window);
    }
    let config = QuickWindowConfig {
        label: "quicknote",
        title: "Quick Note",
        url: "/quicknote",
        width: QUICKNOTE_POPOVER_WIDTH,
        height: QUICKNOTE_POPOVER_HEIGHT,
        resizable: false,
        skip_taskbar: true,
    };
    create_quick_window(app, config)?;
    app.get_webview_window("quicknote")
        .ok_or_else(|| "Quicknote window not found".to_string())
}

/// Toggle the menu bar popover directly beneath the clicked macOS status bar icon.
pub fn toggle_quicknote_popover<R: Runtime>(
    app: AppHandle<R>,
    click_pos: tauri::PhysicalPosition<f64>,
    rect: tauri::Rect,
) -> Result<(), String> {
    let window = ensure_quicknote_window(&app)?;
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
        return Ok(());
    }
    // If clicking the tray icon just blurred and hid the popover, treat it as closing.
    let since_blur = now_ms().saturating_sub(LAST_QUICKNOTE_BLUR_MS.load(Ordering::SeqCst));
    if since_blur < QUICKNOTE_TRAY_REOPEN_GUARD_MS {
        return Ok(());
    }

    let win_width = QUICKNOTE_POPOVER_WIDTH;
    let win_height = QUICKNOTE_POPOVER_HEIGHT;

    // Match the monitor in Physical coordinates using the actual cursor click position.
    // This avoids tray-icon 0.21 macOS rect/scale mismatches across Retina & multi-display setups.
    let target_monitor = window
        .available_monitors()
        .ok()
        .and_then(|list| {
            list.into_iter().find(|m| {
                let mp = m.position();
                let ms = m.size();
                let x = click_pos.x;
                let y = click_pos.y;
                x >= mp.x as f64
                    && x <= (mp.x + ms.width as i32) as f64
                    && y >= mp.y as f64
                    && y <= (mp.y + ms.height as i32) as f64
            })
        })
        .or_else(|| window.primary_monitor().ok().flatten());

    let (x, y) = if let Some(monitor) = target_monitor {
        let sf = monitor.scale_factor();
        let m_pos_x = monitor.position().x as f64 / sf;
        let m_pos_y = monitor.position().y as f64 / sf;
        let m_width = monitor.size().width as f64 / sf;

        // Center popover horizontally under the actual click point on the tray icon
        let click_x_logical = click_pos.x / sf;
        let min_x = m_pos_x + 8.0;
        let max_x = (m_pos_x + m_width - win_width - 8.0).max(min_x);
        let x = (click_x_logical - win_width / 2.0).clamp(min_x, max_x);

        // Place directly beneath the menu bar (use tray rect bottom if sane, else menu bar height)
        let rect_pos = rect.position.to_logical::<f64>(sf);
        let rect_size = rect.size.to_logical::<f64>(sf);
        let rect_bottom = rect_pos.y + rect_size.height + 6.0;
        let y = if rect_bottom >= m_pos_y + 24.0 && rect_bottom <= m_pos_y + 64.0 {
            rect_bottom
        } else {
            m_pos_y + 38.0
        };
        (x, y)
    } else {
        let sf = window.scale_factor().unwrap_or(2.0);
        let click_x_logical = click_pos.x / sf;
        let click_y_logical = click_pos.y / sf;
        ((click_x_logical - win_width / 2.0).max(8.0), click_y_logical + 16.0)
    };

    show_quicknote_window_at(&window, "popover", (win_width, win_height), Some((x, y)));
    Ok(())
}

/// Configuration for quick windows
struct QuickWindowConfig {
    label: &'static str,
    title: &'static str,
    url: &'static str,
    width: f64,
    height: f64,
    resizable: bool,
    skip_taskbar: bool,
}

/// Helper function to create a quick window with common settings
fn create_quick_window<R: Runtime>(
    app: &AppHandle<R>,
    config: QuickWindowConfig
) -> Result<(), String> {
    let window = WebviewWindowBuilder::new(app, config.label, WebviewUrl::App(config.url.into()))
        .title(config.title)
        .inner_size(config.width, config.height)
        .resizable(config.resizable)
        .focused(true)
        .visible(true)
        .always_on_top(true)
        .skip_taskbar(config.skip_taskbar)
        .decorations(false)
        .transparent(true)
        .minimizable(false)
        .maximizable(false)
        .closable(false)
        .build()
        .map_err(|e| format!("Failed to create {} window: {}", config.label, e))?;

    // Handle window close event - hide instead of close (quicknote also auto-hides on blur)
    if config.label == "quicknote" {
        attach_quicknote_window_events(&window);
    } else {
        let window_clone = window.clone();
        window.on_window_event(move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window_clone.hide();
                println!("{} window hidden", config.label);
            }
        });
    }

    Ok(())
}

/// Helper function to toggle a quick window
fn toggle_window<R: Runtime>(app: &AppHandle<R>, window_label: &str) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(window_label) {
        match window.is_visible() {
            Ok(true) => {
                let _ = window.hide();
                println!("{} window hidden", window_label);
                Ok(())
            }
            Ok(false) | Err(_) => {
                let _ = window.show();
                let _ = window.set_focus();
                println!("{} window shown", window_label);
                Ok(())
            }
        }
    } else {
        Err(format!("{} window not found", window_label))
    }
}

#[tauri::command]
pub fn toggle_editor_window<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    match app.get_webview_window("main") {
        Some(window) => {
            match window.is_visible() {
                Ok(true) => {
                    if window.is_focused().unwrap_or(false) {
                        // If window is visible and focused, hide it
                        let _ = window.hide();
                    } else {
                        // If window is visible but not focused, focus it
                        let _ = window.set_focus();
                        let _ = window.emit("quicknote-triggered", ());
                    }
                },
                Ok(false) | Err(_) => {
                    // If window is hidden, show and focus it
                    let _ = window.show();
                    let _ = window.set_focus();
                    let _ = window.emit("quicknote-triggered", ());
                }
            }
            Ok(())
        },
        None => Err("Main window not found".to_string())
    }
}

#[tauri::command]
pub fn resize_quicknote_window<R: tauri::Runtime>(app: AppHandle<R>, height: f64) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("quicknote") {
        let width = QUICKNOTE_SPOTLIGHT_WIDTH;
        let constrained_height = height.max(160.0).min(600.0);
        let size = tauri::Size::Logical(tauri::LogicalSize::new(width, constrained_height));
        window.set_size(size)
            .map_err(|e| format!("Failed to set size: {}", e))?;
        Ok(())
    } else {
        Err("Quicknote window not found".to_string())
    }
}

#[tauri::command]
pub fn toggle_quicknote_window<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    let window = ensure_quicknote_window(&app)?;
    let visible = window.is_visible().unwrap_or(false);
    let focused = window.is_focused().unwrap_or(false);
    if visible && focused {
        let _ = window.hide();
    } else {
        show_quicknote_window_at(
            &window,
            "spotlight",
            (QUICKNOTE_SPOTLIGHT_WIDTH, QUICKNOTE_SPOTLIGHT_HEIGHT),
            None,
        );
    }
    Ok(())
}

#[tauri::command]
pub fn open_main_route<R: tauri::Runtime>(app: AppHandle<R>, route: String) -> Result<(), String> {
    if let Some(qn) = app.get_webview_window("quicknote") {
        let _ = qn.hide();
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit(
            "navigate-to-route",
            serde_json::json!({ "route": route, "replace": false, "targetWindow": "main" }),
        );
        Ok(())
    } else {
        Err("Main window not found".to_string())
    }
}

#[tauri::command]
pub fn open_main_window<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    if let Some(qn) = app.get_webview_window("quicknote") {
        let _ = qn.hide();
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        Ok(())
    } else {
        Err("Main window not found".to_string())
    }
}

#[tauri::command]
pub fn open_hotkey_settings<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    if let Some(qn) = app.get_webview_window("quicknote") {
        let _ = qn.hide();
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("navigate-to-settings", ());
        Ok(())
    } else {
        Err("Main window not found".to_string())
    }
}

#[tauri::command]
pub fn quit_app<R: tauri::Runtime>(app: AppHandle<R>) {
    app.exit(0);
}

#[tauri::command]
pub fn hide_quicknote_window<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("quicknote") {
        let _ = window.hide();
        Ok(())
    } else {
        Ok(())
    }
}

#[tauri::command]
pub fn resize_quickai_window<R: tauri::Runtime>(app: AppHandle<R>, height: f64) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("quickai") {
        let width = 600.0;
        // Limit max height to 600, min height to 100 (same as quicknote)
        let constrained_height = height.max(100.0).min(600.0);
        
        // Use Tauri 2 Size
        let size = tauri::Size::Logical(tauri::LogicalSize::new(width, constrained_height));
        window.set_size(size)
            .map_err(|e| format!("Failed to set size: {}", e))?;
        
        println!("Resized quickai window to {}x{} (requested: {})", width, constrained_height, height);
        Ok(())
    } else {
        Err("Quickai window not found".to_string())
    }
}

#[tauri::command]
pub fn toggle_quickai_window<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    // Try to toggle existing window first
    if let Ok(()) = toggle_window(&app, "quickai") {
        return Ok(());
    }

    // Create new quickai window if it doesn't exist
    let config = QuickWindowConfig {
        label: "quickai",
        title: "Quick AI",
        url: "/quickai",
        width: 600.0,
        height: 125.0,
        resizable: true,
        skip_taskbar: false,
    };

    create_quick_window(&app, config)
}

#[tauri::command]
pub fn navigate_main_to_ai_with_prompt<R: tauri::Runtime>(app: AppHandle<R>, prompt: String) -> Result<(), String> {
    // Show and focus main window
    let main_window = match app.get_webview_window("main") {
        Some(window) => window,
        None => return Err("Main window not found".to_string()),
    };

    // Show main window if it's hidden
    if let Err(e) = main_window.show() {
        eprintln!("Failed to show main window: {}", e);
    }

    // Focus main window
    if let Err(e) = main_window.set_focus() {
        eprintln!("Failed to focus main window: {}", e);
    }

    // Emit event to main window with the AI prompt
    if let Err(e) = main_window.emit("navigate-to-ai-with-prompt", prompt) {
        return Err(format!("Failed to emit navigation event: {}", e));
    }

    println!("Triggered main window navigation to AI with prompt");
    Ok(())
}

#[tauri::command]
pub fn toggle_quicktool_window<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    // Try to toggle existing window first
    if let Ok(()) = toggle_window(&app, "quicktool") {
        return Ok(());
    }

    // Create new quicktool window if it doesn't exist
    let config = QuickWindowConfig {
        label: "quicktool",
        title: "Quick Tool",
        url: "/quicktool",
        width: QUICKTOOL_WIDTH,
        height: QUICKTOOL_HEIGHT,
        resizable: false,
        skip_taskbar: true,
    };

    create_quick_window(&app, config)
}

#[tauri::command]
pub fn hide_quicktool_window<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("quicktool") {
        let _ = window.hide();
        println!("Quicktool window hidden");
        Ok(())
    } else {
        Err("Quicktool window not found".to_string())
    }
}

#[tauri::command]
pub fn set_desktop_theme<R: tauri::Runtime>(app: AppHandle<R>, theme: String) -> Result<(), String> {
    use tauri::{Theme, window::Color};

    let tauri_theme = match theme.as_str() {
        "light" => Theme::Light,
        "dark" => Theme::Dark,
        _ => return Err(format!("Invalid theme: {}", theme))
    };

    // Define background colors based on theme
    let background_color = match theme.as_str() {
        "light" => Color(248, 248, 248, 255), // #F8F8F8
        "dark" => Color(28, 28, 30, 255),     // #1C1C1E
        _ => Color(248, 248, 248, 255),
    };

    // Set theme for main window only
    if let Some(window) = app.get_webview_window("main") {
        // Set system theme
        if let Err(e) = window.set_theme(Some(tauri_theme)) {
            eprintln!("Failed to set theme for main window: {}", e);
        } else {
            println!("Set main window theme to: {}", theme);
        }

        // Set window background color
        if let Err(e) = window.set_background_color(Some(background_color)) {
            eprintln!("Failed to set background color for main window: {}", e);
        } else {
            println!("Set main window background color to: {:?}", background_color);
        }
    }

    Ok(())
}

#[tauri::command]
pub fn set_desktop_colors<R: tauri::Runtime>(
    app: AppHandle<R>,
    background_color: Option<String>
) -> Result<(), String> {
    use tauri::window::Color;

    // Helper function to parse hex color to RGBA
    fn hex_to_rgba(hex: &str) -> Result<(u8, u8, u8, u8), String> {
        let hex = hex.trim_start_matches('#');
        if hex.len() != 6 {
            return Err("Invalid hex color format".to_string());
        }

        let r = u8::from_str_radix(&hex[0..2], 16).map_err(|_| "Invalid red component")?;
        let g = u8::from_str_radix(&hex[2..4], 16).map_err(|_| "Invalid green component")?;
        let b = u8::from_str_radix(&hex[4..6], 16).map_err(|_| "Invalid blue component")?;

        Ok((r, g, b, 255))
    }

    // Set background color for main window only
    if let Some(color_str) = background_color {
        if let Ok((r, g, b, a)) = hex_to_rgba(&color_str) {
            if let Some(window) = app.get_webview_window("main") {
                let color = Color(r, g, b, a);
                if let Err(e) = window.set_background_color(Some(color)) {
                    eprintln!("Failed to set custom background color for main window: {}", e);
                } else {
                    println!("Set main window custom background color to: {}", color_str);
                }
            }
        } else {
            return Err("Invalid color format. Use hex format like #FF0000".to_string());
        }
    }

    Ok(())
}