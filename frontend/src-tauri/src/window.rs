use std::sync::Arc;

use serde_json::Value;
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Runtime, RunEvent, WindowEvent,
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
};
use tauri_plugin_store::{Store, StoreExt};

use crate::backend;

const OPEN_VAULT_ID: &str = "open-vault";
const WINDOW_STORE: &str = "window-state.json";

pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    setup_menu(app)?;
    restore_window_state(app.handle())?;

    let main_window = app
        .get_webview_window("main")
        .ok_or("janela principal não encontrada")?;
    let event_window = main_window.clone();
    main_window.on_window_event(move |event| {
        let app = event_window.app_handle();
        match event {
            // Atualiza em memória nos eventos frequentes; grava no fechamento
            // para não fazer escrita em disco a cada pixel arrastado.
            WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                update_window_state(&app);
            }
            WindowEvent::CloseRequested { .. } => {
                update_window_state(&app);
                save_window_state(&app);
                if app.webview_windows().len() == 1 {
                    let app = app.clone();
                    tauri::async_runtime::spawn_blocking(move || {
                        let _ = backend::stop_backend_sync(&app);
                    });
                }
            }
            _ => {}
        }
    });
    Ok(())
}

#[cfg(target_os = "macos")]
fn setup_menu(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let open_vault = MenuItem::with_id(
        app,
        OPEN_VAULT_ID,
        "Abrir outra vault…",
        true,
        Some("CmdOrCtrl+Shift+O"),
    )?;
    let app_menu = Submenu::with_items(
        app,
        "VaultBase",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("Sobre o VaultBase"), None)?,
            &PredefinedMenuItem::separator(app)?,
            &open_vault,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, Some("Serviços"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some("Ocultar VaultBase"))?,
            &PredefinedMenuItem::hide_others(app, Some("Ocultar outros"))?,
            &PredefinedMenuItem::show_all(app, Some("Mostrar tudo"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some("Encerrar VaultBase"))?,
        ],
    )?;
    let edit_menu = Submenu::with_items(
        app,
        "Editar",
        true,
        &[
            &PredefinedMenuItem::undo(app, Some("Desfazer"))?,
            &PredefinedMenuItem::redo(app, Some("Refazer"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some("Cortar"))?,
            &PredefinedMenuItem::copy(app, Some("Copiar"))?,
            &PredefinedMenuItem::paste(app, Some("Colar"))?,
            &PredefinedMenuItem::select_all(app, Some("Selecionar tudo"))?,
        ],
    )?;
    let view_menu = Submenu::with_items(
        app,
        "Visualizar",
        true,
        &[&PredefinedMenuItem::fullscreen(app, Some("Tela cheia"))?],
    )?;
    let window_menu = Submenu::with_items(
        app,
        "Janela",
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some("Minimizar"))?,
            &PredefinedMenuItem::close_window(app, Some("Fechar janela"))?,
        ],
    )?;
    let menu = Menu::with_items(app, &[&app_menu, &edit_menu, &view_menu, &window_menu])?;
    app.set_menu(menu)?;
    app.on_menu_event(|app, event| {
        if event.id() == OPEN_VAULT_ID {
            let _ = app.emit("open-vault-requested", ());
        }
    });
    Ok(())
}

/// Linux e Windows usam só a decoração nativa da janela, sem menu nativo.
#[cfg(not(target_os = "macos"))]
fn setup_menu(_app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    Ok(())
}

fn store<R: Runtime>(app: &AppHandle<R>) -> Result<Arc<Store<R>>, String> {
    app.store_builder(WINDOW_STORE)
        .disable_auto_save()
        .build()
        .map_err(|error| error.to_string())
}

fn restore_window_state(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let store = store(app)?;
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    if let (Some(width), Some(height)) = (
        number(&store, "width").and_then(to_u32),
        number(&store, "height").and_then(to_u32),
    ) {
        window.set_size(PhysicalSize::new(width, height))?;
    }
    if let (Some(x), Some(y)) = (number(&store, "x"), number(&store, "y")) {
        window.set_position(PhysicalPosition::new(x as i32, y as i32))?;
    }
    Ok(())
}

fn number<R: Runtime>(store: &Store<R>, key: &str) -> Option<i64> {
    store.get(key).as_ref().and_then(Value::as_i64)
}

fn to_u32(value: i64) -> Option<u32> {
    u32::try_from(value).ok().filter(|value| *value > 0)
}

fn update_window_state<R: Runtime>(app: &AppHandle<R>) {
    let Ok(store) = store(app) else {
        return;
    };
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if let Ok(size) = window.inner_size() {
        store.set("width", i64::from(size.width));
        store.set("height", i64::from(size.height));
    }
    if let Ok(position) = window.outer_position() {
        store.set("x", i64::from(position.x));
        store.set("y", i64::from(position.y));
    }
}

pub fn save_window_state<R: Runtime>(app: &AppHandle<R>) {
    update_window_state(app);
    if let Ok(store) = store(app) {
        let _ = store.save();
    }
}

pub fn handle_run_event(app: &AppHandle, event: &RunEvent) {
    if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
        save_window_state(app);
        let _ = backend::stop_backend_sync(app);
    }
}
