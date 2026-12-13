use std::{
    collections::BTreeMap,
    fs::{self, File},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Manager, Runtime, State};

/// Content of a storage file, keyed by the name the frontend uses for each value.
pub type StorageEntries = BTreeMap<String, Value>;

/// Serializes writes so two commands never race on the same temporary file.
#[derive(Default)]
pub struct StorageLock(Mutex<()>);

/// The files the app keeps on disk. Each one lives in the directory its platform reserves for
/// that kind of data.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum StorageScope {
    /// User preferences.
    Config,
    /// Session data: credentials and cached user.
    Data,
    /// Interface state restored between restarts: open tabs, panel sizes, layout.
    State,
}

impl StorageScope {
    fn file_name(self) -> &'static str {
        match self {
            StorageScope::Config => "settings.json",
            StorageScope::Data => "session.json",
            StorageScope::State => "state.json",
        }
    }
}

/// Location of every storage file for the current user.
#[derive(Debug)]
pub struct StoragePaths {
    config: PathBuf,
    data: PathBuf,
    state: PathBuf,
}

impl StoragePaths {
    fn file(&self, scope: StorageScope) -> PathBuf {
        let dir = match scope {
            StorageScope::Config => &self.config,
            StorageScope::Data => &self.data,
            StorageScope::State => &self.state,
        };
        dir.join(scope.file_name())
    }
}

#[derive(Debug, Serialize)]
pub struct StorageSnapshot {
    config: StorageEntries,
    data: StorageEntries,
    state: StorageEntries,
}

/// Resolves the directory of each scope with the conventions of the current platform:
///
/// - Linux (XDG Base Directory): `$XDG_CONFIG_HOME`, `$XDG_DATA_HOME` and `$XDG_STATE_HOME`.
/// - macOS: `~/Library/Application Support` for the three.
/// - Windows: `%APPDATA%` for config and data, `%LOCALAPPDATA%` for state.
///
/// Config and data come from the Tauri path resolver, so they follow `appDirectoriesOverride`.
pub fn resolve_paths<R: Runtime>(app: &AppHandle<R>) -> Result<StoragePaths, String> {
    let resolver = app.path();
    let config = resolver
        .app_config_dir()
        .map_err(|error| format!("Could not resolve the config directory: {error}"))?;
    let data = resolver
        .app_data_dir()
        .map_err(|error| format!("Could not resolve the data directory: {error}"))?;
    let state = resolve_state_dir(&config)?;

    Ok(StoragePaths {
        config,
        data,
        state,
    })
}

fn resolve_state_dir(config: &Path) -> Result<PathBuf, String> {
    // macOS has no state directory: config, data and state share Application Support.
    #[cfg(target_os = "linux")]
    let base = dirs::state_dir();
    #[cfg(target_os = "windows")]
    let base = dirs::data_local_dir();
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    let base: Option<PathBuf> = None;

    let Some(base) = base else {
        return Ok(config.to_path_buf());
    };

    // Reuse the directory name Tauri resolved for config and data.
    let name = config
        .file_name()
        .ok_or_else(|| format!("{} has no directory name", config.display()))?;
    Ok(base.join(name))
}

/// Reads a storage file. A missing file reads as empty.
fn read_entries(path: &Path) -> Result<StorageEntries, String> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(StorageEntries::new()),
        Err(error) => return Err(format!("Could not read {}: {error}", path.display())),
    };

    if bytes.iter().all(u8::is_ascii_whitespace) {
        return Ok(StorageEntries::new());
    }

    match serde_json::from_slice::<StorageEntries>(&bytes) {
        Ok(entries) => Ok(entries),
        Err(error) => {
            // Keep the unreadable file instead of overwriting it on the next write.
            let backup = path.with_extension("json.corrupt");
            let _ = fs::rename(path, &backup);
            eprintln!(
                "Could not parse {}: {error}. Its content was moved to {}",
                path.display(),
                backup.display()
            );
            Ok(StorageEntries::new())
        }
    }
}

/// Replaces a storage file atomically: the content goes to a temporary file in the same
/// directory, is flushed to disk and then renamed over the destination, so an interrupted write
/// never leaves a half-written file behind.
fn write_entries(path: &Path, entries: &StorageEntries) -> Result<(), String> {
    let dir = path
        .parent()
        .ok_or_else(|| format!("{} has no parent directory", path.display()))?;
    let file_name = path
        .file_name()
        .ok_or_else(|| format!("{} has no file name", path.display()))?;
    create_private_dir(dir)?;

    let mut content = serde_json::to_vec_pretty(entries)
        .map_err(|error| format!("Could not serialize {}: {error}", path.display()))?;
    content.push(b'\n');

    let temp = dir.join(format!(".{}.tmp", file_name.to_string_lossy()));
    let mut file = create_private_file(&temp)?;
    file.write_all(&content)
        .and_then(|()| file.sync_all())
        .map_err(|error| {
            let _ = fs::remove_file(&temp);
            format!("Could not write {}: {error}", temp.display())
        })?;
    drop(file);

    fs::rename(&temp, path).map_err(|error| {
        let _ = fs::remove_file(&temp);
        format!("Could not replace {}: {error}", path.display())
    })?;
    sync_dir(dir);

    Ok(())
}

/// Creates the directory, and any missing parent, readable only by the current user, as the XDG
/// Base Directory specification requires.
fn create_private_dir(dir: &Path) -> Result<(), String> {
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder
        .create(dir)
        .map_err(|error| format!("Could not create {}: {error}", dir.display()))
}

fn create_private_file(path: &Path) -> Result<File, String> {
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options
        .open(path)
        .map_err(|error| format!("Could not create {}: {error}", path.display()))
}

/// Makes the rename durable: the directory entry itself has to reach the disk.
#[cfg(unix)]
fn sync_dir(dir: &Path) {
    if let Ok(handle) = File::open(dir) {
        let _ = handle.sync_all();
    }
}

#[cfg(not(unix))]
fn sync_dir(_dir: &Path) {}

#[tauri::command]
pub fn read_storage<R: Runtime>(app: AppHandle<R>) -> Result<StorageSnapshot, String> {
    let paths = resolve_paths(&app)?;
    Ok(StorageSnapshot {
        config: read_entries(&paths.file(StorageScope::Config))?,
        data: read_entries(&paths.file(StorageScope::Data))?,
        state: read_entries(&paths.file(StorageScope::State))?,
    })
}

// Runs off the main thread so the file system never blocks the interface.
#[tauri::command(async)]
pub fn write_storage<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, StorageLock>,
    scope: StorageScope,
    entries: StorageEntries,
) -> Result<(), String> {
    let _guard = lock
        .0
        .lock()
        .map_err(|_| "The storage lock is poisoned".to_string())?;
    let paths = resolve_paths(&app)?;
    write_entries(&paths.file(scope), &entries)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("escruta-storage-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn sample_entries() -> StorageEntries {
        BTreeMap::from([
            ("themePreference".to_string(), json!("Dark")),
            ("notebookSplitRatio".to_string(), json!(50)),
        ])
    }

    #[test]
    fn missing_file_reads_as_empty() {
        let dir = temp_dir("missing");
        assert_eq!(
            read_entries(&dir.join("settings.json")).unwrap(),
            StorageEntries::new()
        );
    }

    #[test]
    fn written_file_is_read_back() {
        let dir = temp_dir("roundtrip");
        let path = dir.join("settings.json");

        write_entries(&path, &sample_entries()).unwrap();

        assert_eq!(read_entries(&path).unwrap(), sample_entries());

        let content = fs::read_to_string(&path).unwrap();
        assert!(content.ends_with("}\n"));
        assert!(
            content.find("notebookSplitRatio").unwrap() < content.find("themePreference").unwrap()
        );
        assert!(!dir.join(".settings.json.tmp").exists());

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&path).unwrap().permissions().mode() & 0o077, 0);
            assert_eq!(fs::metadata(&dir).unwrap().permissions().mode() & 0o077, 0);
        }

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn empty_file_reads_as_empty() {
        let dir = temp_dir("empty");
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("state.json");
        fs::write(&path, "  \n").unwrap();

        assert_eq!(read_entries(&path).unwrap(), StorageEntries::new());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unreadable_file_is_kept_aside() {
        let dir = temp_dir("corrupt");
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        fs::write(&path, "{ not json").unwrap();

        assert_eq!(read_entries(&path).unwrap(), StorageEntries::new());
        assert!(!path.exists());
        assert_eq!(
            fs::read_to_string(dir.join("settings.json.corrupt")).unwrap(),
            "{ not json"
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn scope_names_match_the_frontend() {
        assert_eq!(
            serde_json::from_str::<StorageScope>("\"config\"").unwrap(),
            StorageScope::Config
        );
        assert_eq!(
            serde_json::from_str::<StorageScope>("\"data\"").unwrap(),
            StorageScope::Data
        );
        assert_eq!(
            serde_json::from_str::<StorageScope>("\"state\"").unwrap(),
            StorageScope::State
        );
        assert!(serde_json::from_str::<StorageScope>("\"cache\"").is_err());
    }

    #[test]
    fn snapshot_uses_the_names_the_frontend_expects() {
        let snapshot = StorageSnapshot {
            config: sample_entries(),
            data: StorageEntries::new(),
            state: StorageEntries::new(),
        };

        let json = serde_json::to_value(&snapshot).unwrap();
        assert_eq!(json["config"]["themePreference"], json!("Dark"));
        assert_eq!(json["data"], json!({}));
        assert_eq!(json["state"], json!({}));
    }

    #[test]
    fn paths_follow_the_platform_conventions() {
        let app = tauri::test::mock_builder()
            .build(tauri::generate_context!())
            .expect("failed to build the app");
        let paths = resolve_paths(app.handle()).unwrap();

        assert_eq!(paths.config, dirs::config_dir().unwrap().join("escruta"));
        assert_eq!(paths.data, dirs::data_dir().unwrap().join("escruta"));

        #[cfg(target_os = "linux")]
        assert_eq!(paths.state, dirs::state_dir().unwrap().join("escruta"));
        #[cfg(target_os = "windows")]
        assert_eq!(paths.state, dirs::data_local_dir().unwrap().join("escruta"));
        #[cfg(not(any(target_os = "linux", target_os = "windows")))]
        assert_eq!(paths.state, paths.config);

        assert_eq!(
            paths.file(StorageScope::Config),
            paths.config.join("settings.json")
        );
        assert_eq!(
            paths.file(StorageScope::Data),
            paths.data.join("session.json")
        );
        assert_eq!(
            paths.file(StorageScope::State),
            paths.state.join("state.json")
        );
    }
}
