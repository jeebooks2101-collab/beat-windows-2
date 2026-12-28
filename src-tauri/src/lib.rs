mod storage;

use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_opener::OpenerExt;

const SUPPORTED_AUDIO_EXTS: &[&str] = &["mp3", "flac", "m4a", "wav", "ogg", "opus"];

fn extract_audio_arg<I, S>(args: I) -> Option<String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    for raw in args {
        let candidate = raw.as_ref().trim();
        if candidate.is_empty() || candidate.starts_with('-') {
            continue;
        }
        let path = Path::new(candidate);
        let ext_ok = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| SUPPORTED_AUDIO_EXTS.contains(&e.to_ascii_lowercase().as_str()))
            .unwrap_or(false);
        if ext_ok && path.is_file() {
            let resolved: PathBuf = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
            return Some(resolved.to_string_lossy().to_string());
        }
    }
    None
}

fn allow_single_file_scope(app: &AppHandle, file_path: &str) {
    let p = Path::new(file_path);
    let scope = app.asset_protocol_scope();
    let _ = scope.allow_file(p);
    if let Some(parent) = p.parent() {
        let _ = scope.allow_directory(parent, false);
    }
}

fn focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[tauri::command]
fn get_startup_audio_file(app: AppHandle) -> Option<String> {
    let file = extract_audio_arg(std::env::args().skip(1))?;
    allow_single_file_scope(&app, &file);
    Some(file)
}

#[tauri::command]
fn open_default_apps_settings(app: AppHandle) -> Result<(), String> {
    app.opener()
        .open_url("ms-settings:defaultapps", None::<&str>)
        .map_err(|e| format!("Could not open Windows Default Apps settings: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // single-instance MUST be registered first so double-clicking audio files
        // in Windows Explorer forwards into the running Beats window.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            focus_main_window(app);
            if let Some(file_path) = extract_audio_arg(argv.iter().skip(1)) {
                allow_single_file_scope(app, &file_path);
                let _ = app.emit("open-audio-file", file_path);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            get_startup_audio_file,
            open_default_apps_settings,
            storage::load_state,
            storage::save_state,
            storage::clear_state,
            storage::check_folder_exists,
            storage::allow_music_scope,
            storage::scan_music_folder,
            storage::scan_lyrics_folder,
            storage::read_lyrics_file,
            storage::save_lyrics_atomic,
            storage::import_lyrics_file,
            storage::read_audio_header_bytes,
            storage::cache_cover_bytes,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Beats");
}
