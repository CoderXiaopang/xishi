use tauri::AppHandle;

#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri::{
    image::Image,
    menu::{MenuBuilder, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
    Manager,
};

use crate::desktop::{toggle_editor_window, toggle_quicknote_popover, toggle_quicknote_window, open_hotkey_settings};

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn setup_system_tray(app: &AppHandle) -> Result<TrayIcon, Box<dyn std::error::Error>> {
    let icon_bytes = include_bytes!("../../icons/32x32.png");
    let image = Image::from_bytes(icon_bytes)?;
    
    // Right-click menu only. Do NOT attach `.menu(...)` on TrayIconBuilder:
    // tray-icon 0.21.x calls NSStatusItem.setMenu() on macOS, which hijacks left-click
    // and prevents the floating Quick Note popover from ever opening.
    let quick_note_item = MenuItem::with_id(app, "quicknote", "Quick Note", true, Some("Alt+Shift+N"))?;
    let separator1 = PredefinedMenuItem::separator(app)?;
    let toggle_item = MenuItem::with_id(app, "toggle", "Show/Hide Window", true, None::<&str>)?;
    let settings_item = MenuItem::with_id(app, "settings", "Shortcut Settings", true, None::<&str>)?;
    let separator2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    
    let tray_menu = MenuBuilder::new(app)
        .items(&[
            &quick_note_item,
            &separator1,
            &toggle_item,
            &settings_item,
            &separator2,
            &quit_item,
        ])
        .build()?;
    let tray_menu_for_right_click = tray_menu.clone();
    
    app.on_menu_event(|app, event| {
        match event.id().as_ref() {
            "quicknote" => {
                let _ = toggle_quicknote_window(app.clone());
            }
            "toggle" => {
                let _ = toggle_editor_window(app.clone());
            }
            "settings" => {
                let _ = open_hotkey_settings(app.clone());
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        }
    });

    let tray_icon = TrayIconBuilder::with_id("blinko-tray")
        .icon(image)
        .show_menu_on_left_click(false)
        .tooltip("夕拾 Xishi - 点击快速记录 / 右键菜单")
        .on_tray_icon_event(move |tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                position,
                rect,
                ..
            } => {
                let app = tray.app_handle();
                let _ = toggle_quicknote_popover(app.clone(), position, rect);
            }
            TrayIconEvent::Click {
                button: MouseButton::Right,
                button_state: MouseButtonState::Up,
                ..
            } => {
                let app = tray.app_handle();
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.popup_menu(&tray_menu_for_right_click);
                }
            }
            _ => {}
        })
        .build(app)?;

    Ok(tray_icon)
}