mod backend;
mod window;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .setup(|app| {
            backend::manage(app.handle());
            window::setup(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            backend::start_backend,
            backend::stop_backend
        ])
        .build(tauri::generate_context!())
        .expect("erro ao iniciar o aplicativo VaultBase");
    app.run(|app, event| window::handle_run_event(app, &event));
}
