use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use walkdir::WalkDir;

const SUPPORTED_EXTS: &[&str] = &["mp3", "flac", "m4a", "wav", "ogg", "opus"];

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadStateResponse {
    pub state: Option<Value>,
    pub source: String,
    pub recovered_from_corrupt_primary: bool,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderCheckResult {
    pub exists: bool,
    pub readable: bool,
    pub is_dir: bool,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedAudioEntry {
    pub absolute_path: String,
    pub relative_path: String,
    pub file_name: String,
    pub stem: String,
    pub extension: String,
    pub file_size: u64,
    pub mtime_ms: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedLyricsEntry {
    pub file_name: String,
    pub stem: String,
    pub absolute_path: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsScanResponse {
    pub entries: Vec<ScannedLyricsEntry>,
    pub unreadable_count: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveLyricsResponse {
    pub file_name: String,
    pub absolute_path: String,
    pub backup_created: bool,
    pub backup_path: Option<String>,
    pub content: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveLyricsArgs {
    pub lyrics_folder: String,
    pub file_stem: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportLyricsArgs {
    pub source_path: String,
    pub lyrics_folder: String,
    pub target_stem: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedCoverResult {
    pub path: String,
}

fn app_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data directory: {e}"))?;
    Ok(dir)
}

fn unix_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn sanitize_file_component(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("File name cannot be empty.".to_string());
    }
    let cleaned: String = trimmed
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            other => other,
        })
        .collect();
    let final_name = cleaned.trim().trim_end_matches('.').to_string();
    if final_name.is_empty() || final_name == "." || final_name == ".." {
        return Err("Invalid file name.".to_string());
    }
    Ok(final_name)
}

fn write_atomic_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create directory: {e}"))?;
    }
    let tmp_name = format!(
        "{}.tmp",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file")
    );
    let tmp_path = target.with_file_name(tmp_name);

    {
        let mut f = File::create(&tmp_path)
            .map_err(|e| format!("Failed to create temporary file {}: {e}", tmp_path.display()))?;
        f.write_all(bytes)
            .map_err(|e| format!("Failed to write temporary file: {e}"))?;
        f.sync_all()
            .map_err(|e| format!("Failed to flush temporary file: {e}"))?;
    }

    fs::rename(&tmp_path, target).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("Failed to replace target file {}: {e}", target.display())
    })
}

fn backup_existing_lrc(target: &Path) -> Result<Option<PathBuf>, String> {
    if !target.exists() {
        return Ok(None);
    }
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid target filename.".to_string())?;
    let primary_bak = target.with_file_name(format!("{file_name}.bak"));
    let backup_path = if !primary_bak.exists() {
        primary_bak
    } else {
        target.with_file_name(format!("{file_name}.bak.{}", unix_ms()))
    };
    fs::copy(target, &backup_path)
        .map_err(|e| format!("Failed to create backup {}: {e}", backup_path.display()))?;
    Ok(Some(backup_path))
}

fn strip_utf8_bom(input: &str) -> &str {
    input.strip_prefix('\u{feff}').unwrap_or(input)
}

fn has_valid_lrc_timestamp(text: &str) -> bool {
    let bytes = text.as_bytes();
    let len = bytes.len();
    let mut i = 0;
    while i < len {
        if bytes[i] == b'[' {
            let mut j = i + 1;
            let m_start = j;
            while j < len && bytes[j].is_ascii_digit() && j - m_start < 3 {
                j += 1;
            }
            if j > m_start && j + 3 < len && bytes[j] == b':' {
                let s1 = bytes[j + 1];
                let s2 = bytes[j + 2];
                if s1.is_ascii_digit() && s2.is_ascii_digit() {
                    let secs = (s1 - b'0') * 10 + (s2 - b'0');
                    let mut k = j + 3;
                    if k < len && (bytes[k] == b'.' || bytes[k] == b':') {
                        k += 1;
                        let f_start = k;
                        while k < len && bytes[k].is_ascii_digit() && k - f_start < 3 {
                            k += 1;
                        }
                        if k == f_start {
                            i += 1;
                            continue;
                        }
                    }
                    if k < len && bytes[k] == b']' && secs < 60 {
                        return true;
                    }
                }
            }
        }
        i += 1;
    }
    false
}

/// Remove full lyrics text before saving state.json so .lrc files stay the single source of truth.
fn strip_lyrics_fields(mut state: Value) -> Value {
    if let Some(obj) = state.as_object_mut() {
        obj.insert("customLyrics".to_string(), Value::Object(serde_json::Map::new()));
        obj.insert("lyricsBackups".to_string(), Value::Object(serde_json::Map::new()));
        if let Some(Value::Array(items)) = obj.get_mut("savedLibraryIndex") {
            for item in items.iter_mut() {
                if let Some(track_obj) = item.as_object_mut() {
                    track_obj.remove("rawLrc");
                    track_obj.remove("audioUrl");
                }
            }
        }
    }
    state
}

#[tauri::command]
pub fn load_state(app: AppHandle) -> Result<LoadStateResponse, String> {
    let dir = app_data_dir(&app)?;
    let primary = dir.join("state.json");
    let backup = dir.join("state.bak.json");

    let mut primary_error: Option<String> = None;
    if primary.exists() {
        match fs::read_to_string(&primary) {
            Ok(raw) => match serde_json::from_str::<Value>(&raw) {
                Ok(val) if val.is_object() => {
                    return Ok(LoadStateResponse {
                        state: Some(val),
                        source: "primary".to_string(),
                        recovered_from_corrupt_primary: false,
                        error: None,
                    });
                }
                Ok(_) => primary_error = Some("state.json did not contain a valid JSON object.".to_string()),
                Err(e) => primary_error = Some(format!("state.json could not be parsed: {e}")),
            },
            Err(e) => primary_error = Some(format!("Could not read state.json: {e}")),
        }
    }

    if backup.exists() {
        if let Ok(raw) = fs::read_to_string(&backup) {
            if let Ok(val) = serde_json::from_str::<Value>(&raw) {
                if val.is_object() {
                    return Ok(LoadStateResponse {
                        state: Some(val),
                        source: "backup".to_string(),
                        recovered_from_corrupt_primary: primary_error.is_some(),
                        error: primary_error,
                    });
                }
            }
        }
    }

    Ok(LoadStateResponse {
        state: None,
        source: "none".to_string(),
        recovered_from_corrupt_primary: false,
        error: primary_error,
    })
}

#[tauri::command]
pub fn save_state(app: AppHandle, state: Value) -> Result<(), String> {
    let dir = app_data_dir(&app)?;
    let primary = dir.join("state.json");
    let backup = dir.join("state.bak.json");

    let sanitized = strip_lyrics_fields(state);
    let json = serde_json::to_vec_pretty(&sanitized)
        .map_err(|e| format!("Failed to serialize state.json: {e}"))?;

    if primary.exists() {
        if let Ok(existing_bytes) = fs::read(&primary) {
            if existing_bytes != json && serde_json::from_slice::<Value>(&existing_bytes).is_ok() {
                let _ = write_atomic_bytes(&backup, &existing_bytes);
            }
        }
    }

    write_atomic_bytes(&primary, &json)
}

#[tauri::command]
pub fn clear_state(app: AppHandle) -> Result<(), String> {
    let dir = app_data_dir(&app)?;
    for name in ["state.json", "state.bak.json", "state.json.tmp"] {
        let p = dir.join(name);
        if p.exists() {
            let _ = fs::remove_file(p);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn check_folder_exists(path: String) -> FolderCheckResult {
    let p = Path::new(&path);
    if !p.exists() {
        return FolderCheckResult {
            exists: false,
            readable: false,
            is_dir: false,
            error: Some("Folder or drive could not be found.".to_string()),
        };
    }
    if !p.is_dir() {
        return FolderCheckResult {
            exists: true,
            readable: false,
            is_dir: false,
            error: Some("Selected path is not a folder.".to_string()),
        };
    }
    match fs::read_dir(p) {
        Ok(_) => FolderCheckResult {
            exists: true,
            readable: true,
            is_dir: true,
            error: None,
        },
        Err(e) => FolderCheckResult {
            exists: true,
            readable: false,
            is_dir: true,
            error: Some(format!("Folder is not readable: {e}")),
        },
    }
}

#[tauri::command]
pub fn allow_music_scope(app: AppHandle, path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if p.is_dir() {
        app.asset_protocol_scope()
            .allow_directory(p, true)
            .map_err(|e| format!("Failed to grant media scope for directory: {e}"))?;
    } else if p.is_file() {
        app.asset_protocol_scope()
            .allow_file(p)
            .map_err(|e| format!("Failed to grant media scope for file: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn scan_music_folder(app: AppHandle, path: String) -> Result<Vec<ScannedAudioEntry>, String> {
    let root = Path::new(&path);
    if !root.exists() || !root.is_dir() {
        return Err("Music folder could not be found.".to_string());
    }

    let _ = app.asset_protocol_scope().allow_directory(root, true);

    let mut results = Vec::new();
    for entry in WalkDir::new(root).follow_links(false).into_iter().filter_map(|e| e.ok()) {
        if !entry.file_type().is_file() {
            continue;
        }
        let file_path = entry.path();
        let ext = match file_path.extension().and_then(|s| s.to_str()) {
            Some(e) => e.to_ascii_lowercase(),
            None => continue,
        };
        if !SUPPORTED_EXTS.contains(&ext.as_str()) {
            continue;
        }
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let file_name = match file_path.file_name().and_then(|s| s.to_str()) {
            Some(n) => n.to_string(),
            None => continue,
        };
        let stem = file_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(&file_name)
            .to_string();
        let rel = file_path
            .strip_prefix(root)
            .unwrap_or(file_path)
            .to_string_lossy()
            .replace('\\', "/");

        results.push(ScannedAudioEntry {
            absolute_path: file_path.to_string_lossy().to_string(),
            relative_path: rel,
            file_name,
            stem,
            extension: ext,
            file_size: meta.len(),
            mtime_ms: mtime_ms(&meta),
        });
    }

    results.sort_by(|a, b| a.relative_path.to_lowercase().cmp(&b.relative_path.to_lowercase()));
    Ok(results)
}

#[tauri::command]
pub fn scan_lyrics_folder(path: String) -> Result<LyricsScanResponse, String> {
    let root = Path::new(&path);
    if !root.exists() || !root.is_dir() {
        return Err("Lyrics folder could not be found.".to_string());
    }

    let mut entries = Vec::new();
    let mut unreadable_count = 0usize;

    let read_dir = fs::read_dir(root).map_err(|e| format!("Could not read lyrics folder: {e}"))?;
    for dir_entry in read_dir.filter_map(|e| e.ok()) {
        let file_path = dir_entry.path();
        if !file_path.is_file() {
            continue;
        }
        let is_lrc = file_path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.eq_ignore_ascii_case("lrc"))
            .unwrap_or(false);
        if !is_lrc {
            continue;
        }
        let file_name = match file_path.file_name().and_then(|s| s.to_str()) {
            Some(n) => n.to_string(),
            None => continue,
        };
        let stem = file_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(&file_name)
            .to_string();

        match fs::read_to_string(&file_path) {
            Ok(raw) => {
                entries.push(ScannedLyricsEntry {
                    file_name,
                    stem,
                    absolute_path: file_path.to_string_lossy().to_string(),
                    content: strip_utf8_bom(&raw).to_string(),
                });
            }
            Err(_) => {
                unreadable_count += 1;
            }
        }
    }

    entries.sort_by(|a, b| a.file_name.to_lowercase().cmp(&b.file_name.to_lowercase()));
    Ok(LyricsScanResponse {
        entries,
        unreadable_count,
    })
}

#[tauri::command]
pub fn read_lyrics_file(path: String) -> Result<String, String> {
    let raw = fs::read_to_string(&path).map_err(|e| format!("Could not read lyrics file: {e}"))?;
    Ok(strip_utf8_bom(&raw).to_string())
}

#[tauri::command]
pub fn save_lyrics_atomic(args: SaveLyricsArgs) -> Result<SaveLyricsResponse, String> {
    let folder = Path::new(&args.lyrics_folder);
    if !folder.exists() || !folder.is_dir() {
        return Err("Lyrics folder could not be found. Choose a valid lyrics folder in Settings first.".to_string());
    }
    let clean_stem = sanitize_file_component(&args.file_stem)?;
    let file_name = format!("{clean_stem}.lrc");
    let target = folder.join(&file_name);

    let backup_path = backup_existing_lrc(&target)?;
    write_atomic_bytes(&target, args.content.as_bytes())?;

    Ok(SaveLyricsResponse {
        file_name,
        absolute_path: target.to_string_lossy().to_string(),
        backup_created: backup_path.is_some(),
        backup_path: backup_path.map(|p| p.to_string_lossy().to_string()),
        content: args.content,
    })
}

#[tauri::command]
pub fn import_lyrics_file(args: ImportLyricsArgs) -> Result<SaveLyricsResponse, String> {
    let source = Path::new(&args.source_path);
    if !source.exists() || !source.is_file() {
        return Err("Selected lyrics file could not be found.".to_string());
    }
    let raw = fs::read_to_string(source)
        .map_err(|_| "Could not read the selected file as readable UTF-8 text.".to_string())?;
    let content = strip_utf8_bom(&raw).to_string();
    if content.trim().is_empty() || !has_valid_lrc_timestamp(&content) {
        return Err(
            "Invalid .lrc file: expected readable text containing at least one timestamp line such as [00:12.34]. Nothing was changed."
                .to_string(),
        );
    }

    // Copy into the lyrics folder under <target_stem>.lrc; source file is never moved or deleted.
    save_lyrics_atomic(SaveLyricsArgs {
        lyrics_folder: args.lyrics_folder,
        file_stem: args.target_stem,
        content,
    })
}

#[tauri::command]
pub fn read_audio_header_bytes(path: String, max_bytes: usize) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let cap = max_bytes.min(2 * 1024 * 1024);
    let mut file = File::open(&path).map_err(|e| format!("Could not open audio file: {e}"))?;
    let mut buf = vec![0u8; cap];
    let n = file.read(&mut buf).map_err(|e| format!("Could not read audio header: {e}"))?;
    buf.truncate(n);
    Ok(buf)
}

#[tauri::command]
pub fn cache_cover_bytes(
    app: AppHandle,
    track_id: String,
    tier: String,
    ext: String,
    bytes: Vec<u8>,
) -> Result<CachedCoverResult, String> {
    let base = app_data_dir(&app)?;
    let safe_tier = if tier == "full" { "full" } else { "thumb" };
    let safe_ext = match ext.to_ascii_lowercase().as_str() {
        "png" => "png",
        "webp" => "webp",
        "svg" => "svg",
        _ => "jpg",
    };
    let safe_id: String = track_id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .take(96)
        .collect();
    let target = base
        .join("covers")
        .join(safe_tier)
        .join(format!("{safe_id}.{safe_ext}"));
    write_atomic_bytes(&target, &bytes)?;
    Ok(CachedCoverResult {
        path: target.to_string_lossy().to_string(),
    })
}
