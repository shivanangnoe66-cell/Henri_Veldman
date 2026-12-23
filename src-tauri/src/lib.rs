//! Kassa Poeliersbedrijf Veldman – Tauri-schil rond de webapp in ../www.
//! De kassa zelf is gewone HTML/JS; hier staan alleen de functies die een webpagina niet kan:
//! extra schermen als eigen venster openen (desktop) en de bon via het systeem printen.

use tauri::Manager;

/// (async: een venster maken vanuit een gewone command laat Windows vastlopen.)
/// Opent het afroep-, keuken- of klantscherm in een eigen venster (bijv. voor een tweede monitor).
#[cfg(desktop)]
#[tauri::command]
async fn open_screen(app: tauri::AppHandle, view: String, store: Option<String>) -> Result<(), String> {
    let (title, label) = match view.as_str() {
        "pickup" => ("Afroepscherm", "screen-pickup"),
        "kitchen" => ("Keukenscherm", "screen-kitchen"),
        "customer" => ("Klantscherm", "screen-customer"),
        _ => return Err("onbekend scherm".into()),
    };
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.unminimize();
        return w.set_focus().map_err(|e| e.to_string());
    }
    let main = app.get_webview_window("main").ok_or("hoofdvenster ontbreekt")?;
    let mut rel = format!("display.html?view={view}");
    if let Some(s) = store.filter(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')) {
        rel.push_str(&format!("&store={s}"));
    }
    let url = main.url().map_err(|e| e.to_string())?.join(&rel).map_err(|e| e.to_string())?;
    tauri::WebviewWindowBuilder::new(&app, label, tauri::WebviewUrl::External(url))
        .title(format!("{title} – Poeliersbedrijf Veldman"))
        .inner_size(1280.0, 720.0)
        .min_inner_size(320.0, 320.0)
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Toont het printvenster van het besturingssysteem voor het venster dat dit aanroept.
#[cfg(desktop)]
#[tauri::command]
async fn print_page(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init());

    #[cfg(desktop)]
    let builder = builder.invoke_handler(tauri::generate_handler![open_screen, print_page]);

    builder
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("fout bij het starten van de kassa");
}
