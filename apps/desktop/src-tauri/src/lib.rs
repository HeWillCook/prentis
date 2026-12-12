pub mod storage;

use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{ipc::Channel, Manager, WebviewWindow};

#[derive(Default)]
struct CloseGuard {
    channel: Option<Channel<()>>,
    requested: bool,
}

fn request_flush(app: &tauri::AppHandle) -> bool {
    let state = app.state::<Mutex<CloseGuard>>();
    let mut guard = state.lock().unwrap();
    if let Some(channel) = &guard.channel {
        guard.requested = channel.send(()).is_ok();
    }
    guard.requested
}

fn authorize(window: &WebviewWindow) -> Result<(), &'static str> {
    if window.label() != "main" || cfg!(feature = "ephemeral") {
        return Err("Unavailable");
    }
    Ok(())
}

#[tauri::command]
fn watch_study(window: WebviewWindow, channel: Channel<()>) -> Result<(), &'static str> {
    authorize(&window)?;
    window.state::<Mutex<CloseGuard>>().lock().unwrap().channel = Some(channel);
    Ok(())
}

#[tauri::command]
fn finish_study(window: WebviewWindow) -> Result<(), &'static str> {
    authorize(&window)?;
    let state = window.state::<Mutex<CloseGuard>>();
    let mut guard = state.lock().unwrap();
    if !guard.requested {
        return Err("No close pending");
    }
    *guard = CloseGuard::default();
    drop(guard);
    window.app_handle().exit(0);
    Ok(())
}

// Keep one writable history when upgrading. Never point a trial build at real practice.
fn study_file(dir: &Path) -> std::io::Result<PathBuf> {
    let current = dir.join("study.sqlite3");
    if dir.ends_with("local.manywise.desktop") && !current.try_exists()? {
        let previous = dir
            .with_file_name("local.learn.desktop")
            .join("study.sqlite3");
        if previous.try_exists()? {
            return Ok(previous);
        }
    }
    Ok(current)
}

enum Operation {
    Load,
    Save(i64, Value, Value),
    Pdf(String),
}

async fn database(window: WebviewWindow, operation: Operation) -> Result<Value, &'static str> {
    authorize(&window)?;
    let dir = window
        .path()
        .app_local_data_dir()
        .map_err(|_| "Unavailable")?;
    tauri::async_runtime::spawn_blocking(move || {
        let file = study_file(&dir).map_err(|_| "Unavailable")?;
        std::fs::create_dir_all(&dir).map_err(|_| "Unavailable")?;
        let mut db = storage::open(&file).map_err(|_| "Could not open study data")?;
        match operation {
            Operation::Save(revision, draft, pdfs) => {
                storage::save_with_pdfs(&mut db, revision, &draft, &pdfs)
                    .map(Value::from)
                    .map_err(|_| "Not saved")
            }
            Operation::Load => storage::load(&db).map_err(|_| "Could not read study data"),
            Operation::Pdf(id) => storage::load_pdf(&db, &id)
                .map(Value::String)
                .map_err(|_| "Could not open PDF"),
        }
    })
    .await
    .map_err(|_| "Unavailable")?
}

#[tauri::command]
async fn load_study(window: WebviewWindow) -> Result<Value, &'static str> {
    database(window, Operation::Load).await
}

#[tauri::command]
async fn load_pdf(window: WebviewWindow, id: String) -> Result<Value, &'static str> {
    database(window, Operation::Pdf(id)).await
}

#[tauri::command]
async fn save_study(
    window: WebviewWindow,
    revision: i64,
    draft: Value,
    pdfs: Value,
) -> Result<Value, &'static str> {
    database(window, Operation::Save(revision, draft, pdfs)).await
}

pub fn run() {
    tauri::Builder::default()
        .manage(Mutex::new(CloseGuard::default()))
        .invoke_handler(tauri::generate_handler![
            load_study,
            load_pdf,
            save_study,
            watch_study,
            finish_study
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if request_flush(window.app_handle()) {
                    api.prevent_close();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("Failed to start Manywise")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested {
                api, code: None, ..
            } = event
            {
                if request_flush(app) {
                    api.prevent_exit();
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    #[test]
    fn manywise_finds_earlier_practice_without_opening_it_in_trial_builds() {
        let root = tempfile::tempdir().unwrap();
        let app = root.path().join("local.manywise.desktop");
        let old = root.path().join("local.learn.desktop");
        let trial = root.path().join("local.manywise.trial");
        let old_file = old.join("study.sqlite3");
        let new_file = app.join("study.sqlite3");
        assert_eq!(super::study_file(&app).unwrap(), new_file);
        std::fs::create_dir(&old).unwrap();
        let mut db = crate::storage::open(&old_file).unwrap();
        let draft: Value = serde_json::from_str(include_str!(
            "../../../../tests/fixtures/storage/interrupted.json"
        ))
        .unwrap();
        crate::storage::save(&mut db, 0, &draft).unwrap();
        drop(db);
        assert_eq!(
            super::study_file(&trial).unwrap(),
            trial.join("study.sqlite3")
        );
        let reopened = crate::storage::open(&super::study_file(&app).unwrap()).unwrap();
        assert_eq!(crate::storage::load(&reopened).unwrap()["draft"], draft);
        assert!(!new_file.exists());
        std::fs::create_dir(&app).unwrap();
        crate::storage::open(&new_file).unwrap();
        assert_eq!(super::study_file(&app).unwrap(), new_file);
    }

    #[test]
    fn demo_has_no_native_permissions_or_remote_connections() {
        let capability: Value =
            serde_json::from_str(include_str!("../capabilities/main.json")).unwrap();
        let config: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let security = &config["app"]["security"];
        assert_eq!(security["capabilities"], json!(["main"]));
        assert_eq!(capability["permissions"], json!([]));
        let policy = security["csp"].as_str().unwrap();
        for rule in [
            "default-src 'none'",
            "connect-src 'none'",
            "script-src 'self'",
        ] {
            assert!(policy.split(';').any(|part| part.trim() == rule));
        }
    }
}
