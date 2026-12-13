//! Calls the storage commands through the Tauri IPC, the way the frontend does, with isolated
//! XDG directories, and checks that every scope ends up in the file the platform reserves for it.
#![cfg(target_os = "linux")]

use std::{fs, os::unix::fs::PermissionsExt, path::Path};

use escruta_lib::storage::StorageLock;
use serde_json::{json, Value};
use tauri::{
    ipc::{CallbackFn, InvokeBody, InvokeResponseBody},
    test::{get_ipc_response, mock_builder, MockRuntime, INVOKE_KEY},
    webview::InvokeRequest,
    WebviewWindow,
};

fn invoke(webview: &WebviewWindow<MockRuntime>, cmd: &str, body: Value) -> InvokeResponseBody {
    get_ipc_response(
        webview,
        InvokeRequest {
            cmd: cmd.into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: "tauri://localhost".parse().unwrap(),
            body: InvokeBody::Json(body),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_string(),
        },
    )
    .unwrap_or_else(|error| panic!("{cmd} failed: {error}"))
}

fn read_snapshot(webview: &WebviewWindow<MockRuntime>) -> Value {
    invoke(webview, "read_storage", json!({}))
        .deserialize::<Value>()
        .expect("failed to deserialize the snapshot")
}

fn assert_private(path: &Path) {
    let mode = fs::metadata(path)
        .unwrap_or_else(|error| panic!("{} is missing: {error}", path.display()))
        .permissions()
        .mode();
    assert_eq!(
        mode & 0o077,
        0,
        "{} is accessible by other users",
        path.display()
    );
}

#[test]
fn commands_store_each_scope_in_its_own_directory() {
    let root =
        std::env::temp_dir().join(format!("escruta-storage-commands-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let config = root.join("config");
    let data = root.join("data");
    let state = root.join("state");

    // This binary runs a single test, so nothing else reads these variables while they are set.
    std::env::set_var("XDG_CONFIG_HOME", &config);
    std::env::set_var("XDG_DATA_HOME", &data);
    std::env::set_var("XDG_STATE_HOME", &state);

    let app = mock_builder()
        .manage(StorageLock::default())
        .invoke_handler(tauri::generate_handler![
            escruta_lib::storage::read_storage,
            escruta_lib::storage::write_storage
        ])
        .build(tauri::generate_context!())
        .expect("failed to build the app");
    let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .expect("failed to build the webview");

    assert_eq!(
        read_snapshot(&webview),
        json!({ "config": {}, "data": {}, "state": {} })
    );

    invoke(
        &webview,
        "write_storage",
        json!({ "scope": "config", "entries": { "themePreference": "Dark" } }),
    );
    invoke(
        &webview,
        "write_storage",
        json!({ "scope": "data", "entries": { "authToken": { "token": "abc" }, "user": null } }),
    );
    invoke(
        &webview,
        "write_storage",
        json!({ "scope": "state", "entries": { "notebookSplitRatio": 50 } }),
    );

    let settings = config.join("escruta/settings.json");
    let session = data.join("escruta/session.json");
    let state_file = state.join("escruta/state.json");

    assert_eq!(
        fs::read_to_string(&settings).unwrap(),
        "{\n  \"themePreference\": \"Dark\"\n}\n"
    );
    assert_eq!(
        fs::read_to_string(&session).unwrap(),
        "{\n  \"authToken\": {\n    \"token\": \"abc\"\n  },\n  \"user\": null\n}\n"
    );
    assert_eq!(
        fs::read_to_string(&state_file).unwrap(),
        "{\n  \"notebookSplitRatio\": 50\n}\n"
    );

    for path in [&settings, &session, &state_file] {
        assert_private(path);
    }
    for dir in [
        config.join("escruta"),
        data.join("escruta"),
        state.join("escruta"),
    ] {
        assert_private(&dir);
    }

    assert_eq!(
        read_snapshot(&webview),
        json!({
            "config": { "themePreference": "Dark" },
            "data": { "authToken": { "token": "abc" }, "user": null },
            "state": { "notebookSplitRatio": 50 }
        })
    );

    let _ = fs::remove_dir_all(&root);
}
