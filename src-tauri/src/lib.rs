use std::{collections::HashSet, path::PathBuf, sync::Mutex};

#[cfg(target_os = "macos")]
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{
    webview::{NewWindowResponse, PageLoadEvent},
    window::Color,
    AppHandle, DragDropEvent, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};

pub mod storage;

use storage::{read_storage, write_storage, StorageLock};

#[derive(Default)]
struct DroppedFiles(Mutex<HashSet<PathBuf>>);

#[tauri::command]
fn read_dropped_file(
    path: String,
    state: tauri::State<'_, DroppedFiles>,
) -> Result<tauri::ipc::Response, String> {
    let target = PathBuf::from(&path);
    {
        let mut allowed = state
            .0
            .lock()
            .map_err(|_| "Failed to lock dropped files".to_string())?;
        if !allowed.remove(&target) {
            return Err("File was not dropped into the application".to_string());
        }
    }

    let metadata = std::fs::metadata(&target).map_err(|e| e.to_string())?;
    if !metadata.is_file() {
        return Err("Dropped item is not a file".to_string());
    }

    let bytes = std::fs::read(&target).map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes))
}

const MAIN_WINDOW_LABEL: &str = "main";
const CLOSE_TAB_MENU_ID: &str = "close-tab";
const REOPEN_CLOSED_TAB_MENU_ID: &str = "reopen-closed-tab";

fn detect_operating_system() -> String {
    let info = os_info::get();
    format!("{} {}", info.os_type(), info.version())
}

fn is_app_url(url: &tauri::Url) -> bool {
    match url.scheme() {
        "tauri" | "blob" | "data" => true,
        "http" | "https" => matches!(
            url.host_str(),
            Some("localhost") | Some("127.0.0.1") | Some("tauri.localhost")
        ),
        _ => false,
    }
}

#[cfg(target_os = "linux")]
fn intercept_previous_tab_shortcut(window: &tauri::WebviewWindow) {
    use gtk::prelude::*;

    let app = window.app_handle().clone();

    let _ = window.with_webview(move |webview| {
        let view = webview.inner();

        view.connect_key_press_event(move |_, event| {
            let state = event.state();
            let is_ctrl_shift = state.contains(gtk::gdk::ModifierType::CONTROL_MASK)
                && state.contains(gtk::gdk::ModifierType::SHIFT_MASK);
            let key = event.keyval();
            let is_tab = key == gtk::gdk::keys::constants::Tab
                || key == gtk::gdk::keys::constants::ISO_Left_Tab;

            if is_ctrl_shift && is_tab {
                let _ = app.emit("previous-tab", ());
                gtk::glib::Propagation::Stop
            } else {
                gtk::glib::Propagation::Proceed
            }
        });
    });
}

fn create_main_window(app: &AppHandle) -> tauri::Result<()> {
    let version = app.package_info().version.to_string();
    let user_agent = format!("Escruta/{version} ({})", detect_operating_system());

    let builder = WebviewWindowBuilder::new(app, MAIN_WINDOW_LABEL, WebviewUrl::default())
        .title("Escruta")
        .inner_size(900.0, 600.0)
        .min_inner_size(700.0, 600.0)
        .maximized(true)
        .user_agent(&user_agent)
        .visible(false)
        .background_color(Color(10, 10, 10, 255))
        .on_page_load(|window, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished) {
                let _ = window.show();
            }
        })
        .on_new_window(|url, _features| {
            let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
            NewWindowResponse::Deny
        })
        .on_navigation(|url| {
            if is_app_url(url) {
                true
            } else {
                let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
                false
            }
        });

    #[cfg(target_os = "macos")]
    let builder = builder
        .decorations(true)
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);

    #[cfg(target_os = "linux")]
    let builder = builder
        .decorations(true)
        .transparent(true)
        .background_color(Color(0, 0, 0, 0));

    #[cfg(target_os = "windows")]
    let builder = builder.decorations(false);

    let window = builder.build()?;

    #[cfg(target_os = "linux")]
    configure_linux_window(&window);

    #[cfg(target_os = "linux")]
    intercept_previous_tab_shortcut(&window);

    Ok(())
}

#[cfg(target_os = "linux")]
fn configure_linux_window(window: &tauri::WebviewWindow) {
    use gtk::prelude::*;

    let Ok(gtk_window) = window.gtk_window() else {
        return;
    };

    gtk_window.set_decorated(true);
    gtk_window.set_titlebar(Some(&gtk::Box::new(gtk::Orientation::Vertical, 0)));

    let provider = gtk::CssProvider::new();
    let _ = provider.load_from_data(
        b"
        window, window.background, decoration, .csd decoration {
          background-color: transparent;
          background-image: none;
        }
        decoration, .csd decoration {
          border-radius: 5px;
          box-shadow: 0 2px 10px rgba(0, 0, 0, 0.20), 0 0 2px rgba(0, 0, 0, 0.08);
          margin: 12px;
        }
        .maximized decoration, .fullscreen decoration, .tiled decoration {
          border-radius: 0;
          box-shadow: none;
          margin: 0;
        }
        ",
    );
    if let Some(screen) = gtk::prelude::WidgetExt::screen(&gtk_window) {
        gtk::StyleContext::add_provider_for_screen(
            &screen,
            &provider,
            gtk::STYLE_PROVIDER_PRIORITY_USER,
        );
    }

    let app = window.app_handle().clone();
    gtk_window.connect_window_state_event(move |_, event| {
        let state = event.new_window_state();
        let tiled = state.intersects(
            gtk::gdk::WindowState::TILED
                | gtk::gdk::WindowState::TOP_TILED
                | gtk::gdk::WindowState::RIGHT_TILED
                | gtk::gdk::WindowState::BOTTOM_TILED
                | gtk::gdk::WindowState::LEFT_TILED,
        );
        let _ = app.emit("window-tiled", tiled);
        gtk::glib::Propagation::Proceed
    });
}

#[cfg(target_os = "macos")]
fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let pkg_info = app.package_info();
    let about_metadata = AboutMetadata {
        name: Some(pkg_info.name.clone()),
        version: Some(pkg_info.version.to_string()),
        ..Default::default()
    };

    let close_tab = MenuItem::with_id(
        app,
        CLOSE_TAB_MENU_ID,
        "Close Tab",
        true,
        Some("CmdOrCtrl+W"),
    )?;

    let reopen_closed_tab = MenuItem::with_id(
        app,
        REOPEN_CLOSED_TAB_MENU_ID,
        "Reopen Closed Tab",
        true,
        Some("CmdOrCtrl+Shift+T"),
    )?;

    let app_menu = Submenu::with_items(
        app,
        pkg_info.name.clone(),
        true,
        &[
            &PredefinedMenuItem::about(app, None, Some(about_metadata))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, None)?,
        ],
    )?;

    let file_menu = Submenu::with_items(app, "File", true, &[&close_tab, &reopen_closed_tab])?;

    let edit_menu = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;

    let view_menu = Submenu::with_items(
        app,
        "View",
        true,
        &[&PredefinedMenuItem::fullscreen(app, None)?],
    )?;

    let window_menu = Submenu::with_items(
        app,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
        ],
    )?;

    Menu::with_items(
        app,
        &[&app_menu, &file_menu, &edit_menu, &view_menu, &window_menu],
    )
}

pub fn run() {
    tauri::Builder::default()
        .manage(DroppedFiles::default())
        .manage(StorageLock::default())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![
            read_dropped_file,
            read_storage,
            write_storage
        ])
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                if let Ok(mut allowed) = window.state::<DroppedFiles>().0.lock() {
                    for path in paths {
                        allowed.insert(path.clone());
                    }
                }
            }
        })
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_menu(build_menu(app.handle())?)?;

            create_main_window(app.handle())?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            let event_name = match event.id().as_ref() {
                CLOSE_TAB_MENU_ID => Some("close-tab"),
                REOPEN_CLOSED_TAB_MENU_ID => Some("reopen-closed-tab"),
                _ => None,
            };
            if let (Some(event_name), Some(window)) =
                (event_name, app.get_webview_window(MAIN_WINDOW_LABEL))
            {
                let _ = window.emit(event_name, ());
            }
        })
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app_handle, event| {
            #[cfg(target_os = "macos")]
            match event {
                tauri::RunEvent::ExitRequested { code, api, .. } => {
                    if code.is_none() {
                        api.prevent_exit();
                    }
                }
                tauri::RunEvent::Reopen {
                    has_visible_windows,
                    ..
                } => {
                    if !has_visible_windows {
                        let _ = create_main_window(app_handle);
                    }
                }
                _ => {}
            }

            #[cfg(not(target_os = "macos"))]
            let _ = (app_handle, event);
        });
}
