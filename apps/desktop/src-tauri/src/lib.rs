mod antigravity;
mod export;
mod folders;
pub mod storage;
mod subjects;

use base64::{engine::general_purpose::STANDARD, Engine};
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
    app.state::<Session>().cancel();
    let state = app.state::<Mutex<CloseGuard>>();
    let mut guard = state.lock().unwrap();
    if let Some(channel) = &guard.channel {
        guard.requested = channel.send(()).is_ok();
    }
    guard.requested
}

fn permitted(label: &str) -> Result<(), &'static str> {
    if label != "main" || cfg!(feature = "ephemeral") {
        return Err("Unavailable");
    }
    Ok(())
}

fn authorize(window: &WebviewWindow) -> Result<(), &'static str> {
    permitted(window.label())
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
    if dir.ends_with("local.prentis.desktop") && !current.try_exists()? {
        for legacy in ["local.manywise.desktop", "local.learn.desktop"] {
            let previous = dir.with_file_name(legacy).join("study.sqlite3");
            if previous.try_exists()? {
                return Ok(previous);
            }
        }
    }
    Ok(current)
}

enum Operation {
    Load,
    Save(i64, Value, Value),
    Pdf(String),
    List,
    Subject(String),
    WriteSubject(i64, Value),
    Browse(Value),
    Preview(Value),
    PreviewExam(Value),
    Folder(String, String, Option<PathBuf>),
    Create(PathBuf, Value),
    Open(PathBuf, String),
    Copy(String, String, std::fs::File),
    ReadFile(String, String),
    Organize(String, i64, FilingTicket),
    Profile,
    WriteProfile(Value),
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
            Operation::List => subjects::list(&db),
            Operation::Subject(id) => subjects::load(&db, &id),
            Operation::WriteSubject(revision, data) => {
                let id = data["id"].as_str().ok_or("Missing subject")?.to_owned();
                let rev = subjects::write(&db, revision, data)?;
                // A detached drive must never turn a committed revision into a failed save.
                let warning = match folders::sync(&db, &id, false) {
                    Ok(report) => report["warnings"][0].clone(),
                    Err(e) => Value::from(e),
                };
                Ok(serde_json::json!({"revision":rev,"warning":warning}))
            }
            Operation::Organize(id, revision, ticket) => {
                if revision != ticket.revision {
                    let row = subjects::load(&db, &id)?;
                    if row["revision"] != revision || row["data"]["sources"] != ticket.sources {
                        return Err("Uploads changed. Refresh the folder before filing.");
                    }
                }
                folders::organize(&db, &id, revision, &ticket.groups)
            }
            Operation::Create(path, data) => folders::create_project(&db, &path, data),
            Operation::Open(path, hash) => folders::open_project(&db, &path, &hash),
            Operation::Copy(id, name, file) => folders::copy_upload(&db, &id, &name, file),
            Operation::ReadFile(id, path) => folders::read_file(&db, &id, &path),
            Operation::Folder(id, action, path) => {
                match action.as_str() {
                    "link" => {
                        if let Some(path) = path {
                            folders::link(&db, &id, &path)?
                        } else {
                            return Ok(Value::Null);
                        }
                    }
                    "reveal" => {
                        folders::reveal(&db, &id)?;
                        return Ok(Value::Null);
                    }
                    "status" => return folders::status(&db, &id),
                    "refresh" => (),
                    _ => return Err("Unknown folder action"),
                }
                folders::sync(&db, &id, true)
            }
            Operation::Browse(request) => subjects::browse(&db, &request),
            Operation::Preview(share) => subjects::preview(&db, &share).map(Value::String),
            Operation::PreviewExam(share) => subjects::preview_exam(&db, &share).map(Value::String),
            Operation::Save(revision, draft, pdfs) => {
                storage::save_with_pdfs(&mut db, revision, &draft, &pdfs)
                    .map(Value::from)
                    .map_err(|_| "Not saved")
            }
            Operation::Load => storage::load(&db).map_err(|_| "Could not read study data"),
            Operation::Profile => {
                storage::load_profile(&db).map_err(|_| "Could not read your learning profile")
            }
            Operation::WriteProfile(profile) => storage::save_profile(&db, &profile)
                .map(|_| Value::Null)
                .map_err(|_| "Learning profile not saved"),
            Operation::Pdf(id) => storage::load_pdf(&db, &id)
                .map(Value::String)
                .map_err(|_| "Could not open PDF"),
        }
    })
    .await
    .map_err(|_| "Unavailable")?
}

#[tauri::command]
async fn subject_folder(
    window: WebviewWindow,
    id: String,
    action: String,
    data: Option<Value>,
) -> Result<Value, &'static str> {
    authorize(&window)?;
    if action == "adopt" {
        let (path, hash) = window
            .state::<Session>()
            .project
            .lock()
            .unwrap()
            .take()
            .ok_or("Choose a subject folder again.")?;
        return database(window, Operation::Open(path, hash)).await;
    }
    let opening = action == "open";
    let path = if matches!(action.as_str(), "link" | "create" | "open") {
        let (tx, rx) = std::sync::mpsc::channel();
        let owner = window.clone();
        window.run_on_main_thread(move || {
            let Ok(ptr)=owner.ns_window() else {return};
            // SAFETY: Tauri owns this NSWindow. Borrow it only on the main thread
            // for the synchronous call that attaches the native sheet.
            let Some(parent)=(unsafe{ptr.cast::<objc2_app_kit::NSWindow>().as_ref()}) else{return};
            let panel=objc2_app_kit::NSOpenPanel::openPanel(objc2::MainThreadMarker::new().unwrap());
            panel.setCanChooseDirectories(true);
            panel.setCanChooseFiles(false);
            panel.setCanCreateDirectories(!opening);
            let (prompt,message)=if opening{
                ("Open subject","Choose a folder with a saved Prentis subject. This updates its shortcut on this Mac.")
            }else{
                ("Choose folder","Choose a private folder. Prentis saves lessons, drafts and uploads in a Prentis subfolder.")
            };
            panel.setPrompt(Some(&objc2_foundation::NSString::from_str(prompt)));
            panel.setMessage(Some(&objc2_foundation::NSString::from_str(message)));
            let result=panel.clone();
            let handler=block2::RcBlock::new(move|response:isize|{
                let path=if response==1 {result.URL().and_then(|url|url.to_file_path())} else {None};
                let _=tx.send(path);
            });
            panel.beginSheetModalForWindow_completionHandler(parent,&handler);
        }).map_err(|_|"Picker unavailable")?;
        tauri::async_runtime::spawn_blocking(move || rx.recv())
            .await
            .ok()
            .and_then(Result::ok)
            .flatten()
    } else {
        None
    };
    if opening || action == "create" {
        let Some(path) = path else {
            return Ok(Value::Null);
        };
        if opening {
            let (root, data, hash) =
                tauri::async_runtime::spawn_blocking(move || folders::inspect_project(&path))
                    .await
                    .map_err(|_| "Could not read folder")??;
            *window.state::<Session>().project.lock().unwrap() = Some((root, hash));
            return Ok(data);
        }
        return database(
            window,
            Operation::Create(path, data.ok_or("Missing subject")?),
        )
        .await;
    }
    database(window, Operation::Folder(id, action, path)).await
}
/// Writes a subject's Markdown export into a folder the learner picks now. Nothing is written
/// without that choice, and never in the background.
#[tauri::command]
async fn export_subject(window: WebviewWindow, folder: String, files: Value) -> Result<Value, &'static str> {
    authorize(&window)?;
    let (tx, rx) = std::sync::mpsc::channel();
    let owner = window.clone();
    window.run_on_main_thread(move || {
        let Ok(ptr)=owner.ns_window() else {return};
        // SAFETY: Tauri owns this NSWindow. Borrow it only on the main thread
        // for the synchronous call that attaches the native sheet.
        let Some(parent)=(unsafe{ptr.cast::<objc2_app_kit::NSWindow>().as_ref()}) else{return};
        let panel=objc2_app_kit::NSOpenPanel::openPanel(objc2::MainThreadMarker::new().unwrap());
        panel.setCanChooseDirectories(true);
        panel.setCanChooseFiles(false);
        panel.setCanCreateDirectories(true);
        panel.setPrompt(Some(&objc2_foundation::NSString::from_str("Export here")));
        panel.setMessage(Some(&objc2_foundation::NSString::from_str("Choose where to put the Markdown export. Prentis writes one folder there.")));
        let result=panel.clone();
        let handler=block2::RcBlock::new(move|response:isize|{
            let path=if response==1 {result.URL().and_then(|url|url.to_file_path())} else {None};
            let _=tx.send(path);
        });
        panel.beginSheetModalForWindow_completionHandler(parent,&handler);
    }).map_err(|_|"Picker unavailable")?;
    let Some(dir) = tauri::async_runtime::spawn_blocking(move || rx.recv())
        .await
        .ok()
        .and_then(Result::ok)
        .flatten()
    else {
        return Ok(Value::Null);
    };
    let target = tauri::async_runtime::spawn_blocking(move || export::write_export(&dir, &folder, &files))
        .await
        .map_err(|_| "Export stopped")??;
    Ok(Value::String(target.to_string_lossy().into_owned()))
}

fn stage_chunk(
    staged: &mut Option<std::fs::File>,
    offset: u64,
    bytes: &[u8],
    limit: u64,
) -> std::io::Result<()> {
    use std::io::{Error, Seek, Write};
    if offset == 0 {
        *staged = Some(tempfile::tempfile()?)
    }
    let file = staged.as_mut().ok_or_else(|| Error::other("no upload"))?;
    if file.stream_position()? != offset || offset + bytes.len() as u64 > limit {
        return Err(Error::other("bad chunk"));
    }
    file.write_all(bytes)
}
#[tauri::command]
async fn stage_original(
    window: WebviewWindow,
    offset: u64,
    encoded: String,
) -> Result<(), &'static str> {
    authorize(&window)?;
    let err = "Could not copy upload.";
    if encoded.len() > 5_592_408 {
        return Err(err);
    }
    let owner = window.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = STANDARD.decode(encoded).map_err(|_| err)?;
        if bytes.len() > 4_194_304 {
            return Err(err);
        }
        let state = owner.state::<Session>();
        let mut staged = state.original.lock().unwrap();
        stage_chunk(&mut staged, offset, &bytes, folders::MAX_UPLOAD).map_err(|_| err)
    })
    .await
    .map_err(|_| err)?
}
#[tauri::command]
async fn save_original(
    window: WebviewWindow,
    id: String,
    name: String,
    size: u64,
) -> Result<Value, &'static str> {
    use std::io::Seek;
    authorize(&window)?;
    let err = "Incomplete upload.";
    let mut file = window
        .state::<Session>()
        .original
        .lock()
        .unwrap()
        .take()
        .ok_or(err)?;
    if size > folders::MAX_UPLOAD || file.stream_position().map_err(|_| err)? != size {
        return Err(err);
    }
    file.rewind().map_err(|_| err)?;
    database(window, Operation::Copy(id, name, file)).await
}

#[tauri::command]
async fn read_subject_file(
    window: WebviewWindow,
    id: String,
    path: String,
) -> Result<Value, &'static str> {
    database(window, Operation::ReadFile(id, path)).await
}

#[tauri::command]
async fn load_study(window: WebviewWindow) -> Result<Value, &'static str> {
    database(window, Operation::Load).await
}

#[tauri::command]
async fn load_profile(window: WebviewWindow) -> Result<Value, &'static str> {
    database(window, Operation::Profile).await
}

#[tauri::command]
async fn save_profile(window: WebviewWindow, profile: Value) -> Result<Value, &'static str> {
    database(window, Operation::WriteProfile(profile)).await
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

#[tauri::command]
async fn list_subjects(window: WebviewWindow) -> Result<Value, &'static str> {
    database(window, Operation::List).await
}
#[tauri::command]
async fn load_subject(window: WebviewWindow, id: String) -> Result<Value, &'static str> {
    database(window, Operation::Subject(id)).await
}
#[tauri::command]
async fn browse_materials(window: WebviewWindow, request: Value) -> Result<Value, &'static str> {
    database(window, Operation::Browse(request)).await
}
#[tauri::command]
async fn save_subject(
    window: WebviewWindow,
    data: Value,
    revision: i64,
) -> Result<Value, &'static str> {
    database(window, Operation::WriteSubject(revision, data)).await
}
#[tauri::command]
async fn preview_lesson(window: WebviewWindow, share: Value) -> Result<Value, &'static str> {
    authorize(&window)?;
    if share.get("interview").is_some() {
        return Err("Use the Interview pack’s chat lane.");
    }
    let approved = database(window.clone(), Operation::Preview(share.clone())).await?;
    let session = window.state::<Session>();
    session.filing.lock().unwrap().take();
    *session.preview.lock().unwrap() = Some((share, approved.clone()));
    Ok(approved)
}

use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
struct FilingTicket {
    id: String,
    revision: i64,
    groups: Value,
    sources: Value,
}
#[derive(Default)]
struct Session {
    conversations: Mutex<antigravity::Sessions>,
    cache: Arc<Mutex<folders::Cache>>,
    original: Mutex<Option<std::fs::File>>,
    filing: Mutex<Option<FilingTicket>>,
    project: Mutex<Option<(PathBuf, String)>>,
    pending: Mutex<Option<Arc<AtomicBool>>>,
    preview: Mutex<Option<(Value, Value)>>,
    // A module chat runs beside a lesson turn, with its own ticket, slot and process.
    chat_pending: Mutex<Option<Arc<AtomicBool>>>,
    chat_preview: Mutex<Option<(Value, Value)>>,
    // A practice exam read (ADR 0017) holds its own approval and uses the lesson slot.
    exam_preview: Mutex<Option<(Value, Value)>>,
}
impl Session {
    fn cancel_lesson(&self) {
        if let Some(flag) = self.pending.lock().unwrap().as_ref() {
            flag.store(true, Ordering::SeqCst)
        }
        self.filing.lock().unwrap().take();
        self.preview.lock().unwrap().take();
        self.exam_preview.lock().unwrap().take();
    }
    fn cancel(&self) {
        self.cancel_lesson();
        self.cancel_chat();
    }
    fn cancel_chat(&self) {
        if let Some(flag) = self.chat_pending.lock().unwrap().as_ref() {
            flag.store(true, Ordering::SeqCst)
        }
        self.chat_preview.lock().unwrap().take();
    }
    // The turn's job drops its harness (and the CLI it owns) before it leaves pending.
    fn wait_idle(&self, limit: std::time::Duration) {
        let start = std::time::Instant::now();
        while (self.pending.lock().unwrap().is_some() || self.chat_pending.lock().unwrap().is_some())
            && start.elapsed() < limit
        {
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
    }
}
#[tauri::command]
fn cancel_lesson(window: WebviewWindow) -> Result<(), &'static str> {
    authorize(&window)?;
    window.state::<Session>().cancel_lesson();
    Ok(())
}

// The pool is unlocked while the sign-in is checked: the check can take seconds, and it
// relocks the pool to remember the result. A guard held across it waits on itself forever.
fn verified_harness(
    pool: &Mutex<antigravity::Sessions>,
    dir: &Path,
    install: &str,
    check: impl FnOnce() -> Result<antigravity::Harness, &'static str>,
) -> Result<antigravity::Harness, &'static str> {
    let cached = pool.lock().unwrap().cached_harness(dir, install);
    if let Some(cached) = cached {
        return Ok(cached);
    }
    let checked = check()?;
    pool.lock().unwrap().remember_verified(install, &checked);
    Ok(checked)
}

async fn with_harness(
    window: WebviewWindow,
    job: impl FnOnce(&Path, &AtomicBool) -> Result<String, &'static str> + Send + 'static,
) -> Result<String, &'static str> {
    authorize(&window)?;
    let dir = window
        .path()
        .app_local_data_dir()
        .map_err(|_| "Unavailable")?;
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let session = window.state::<Session>();
        let mut pending = session.pending.lock().unwrap();
        if pending.is_some() {
            return Err("Wait for the previous request to stop.");
        }
        *pending = Some(cancel.clone());
    }
    let owner = window.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _idle = Idle(owner);
        job(&dir, &cancel)
    })
    .await;
    result.map_err(|_| "The teacher stopped")?
}

// Leaves the pending slot only once the job and everything it owned are gone.
struct Idle(WebviewWindow);
impl Drop for Idle {
    fn drop(&mut self) {
        if let Ok(mut pending) = self.0.state::<Session>().pending.lock() {
            pending.take();
        }
    }
}

#[tauri::command]
async fn setup_harness(
    window: WebviewWindow,
    install: String,
    action: String,
) -> Result<String, &'static str> {
    authorize(&window)?;
    let owner = window.clone();
    with_harness(window, move |dir, cancel| {
        if matches!(action.as_str(), "install" | "login") {
            owner.state::<Session>().conversations.lock().unwrap().clear();
        }
        antigravity::setup(&dir.join("harness"), &install, &action, cancel).map(String::from)
    })
    .await
}

#[tauri::command]
async fn teach_lesson(
    window: WebviewWindow,
    share: Value,
    approved: String,
    progress: Channel<String>,
) -> Result<String, &'static str> {
    authorize(&window)?;
    let ticket = window.state::<Session>().preview.lock().unwrap().take();
    if ticket
        .as_ref()
        .is_none_or(|(scope, payload)| scope != &share || payload != &approved)
    {
        return Err("Review the question again before sending.");
    }

    let cache = window.state::<Session>().cache.clone();
    let prompt: Value = serde_json::from_str(&approved).map_err(|_| "Invalid preview")?;
    let fast = antigravity::is_fast_check(&prompt);
    let filing = !fast && share["folder"] == true && prompt["organizeUploads"] == true;

    let session_window = window.clone();
    with_harness(window, move |dir, cancel| {
        let _ = progress.send("Connecting to your teacher".into());
        let begun = std::time::Instant::now();
        let session = session_window.state::<Session>();
        let install = share["install"].as_str().ok_or("Missing harness")?;
        let harness_dir = dir.join("harness");
        let fresh = verified_harness(&session.conversations, &harness_dir, install, || {
            antigravity::ready(&harness_dir, install, cancel)
        })?;
        let db = storage::open(&study_file(dir).map_err(|_| "Unavailable")?)
            .map_err(|_| "Could not open study data")?;
        let row = subjects::recheck(&db, &share, &approved)?;
        let subject = subjects::key(&share["id"])?;
        let mut scope = antigravity::Scope::new(&share, &prompt, folders::status(&db, subject)?)?;
        let mut harness = {
            let mut pool = session.conversations.lock().unwrap();
            if fast {
                pool.take_fast(&scope, fresh)
            } else {
                pool.take(&scope, fresh)
            }
        };
        if !fast && share["folder"] == true {
            let _ = progress.send("Preparing your library".into());
            harness.prepare_subject(
                &db,
                &row["data"],
                &prompt["library"],
                &mut *cache.lock().map_err(|_| "File cache unavailable")?,
                cancel,
            )?;
            subjects::recheck(&db, &share, &approved)?;
        }
        if cfg!(debug_assertions) {
            eprintln!("[teacher-timing] {} ms before the model starts (sign-in check, data, library)", begun.elapsed().as_millis());
        }
        let _ = progress.send(
            if fast {
                "Checking step"
            } else if share["folder"] == true {
                "Thinking with your library"
            } else {
                "Thinking"
            }
            .into(),
        );
        let reply = match harness.ask_with(
            &approved,
            share["model"].as_str().ok_or("Select a model")?,
            cancel,
            // Only fixed labels written by the app; the reply itself waits for the recheck.
            // A step check keeps its one label: it is short and has no module to build.
            &mut |phase| {
                if !fast {
                    let _ = progress.send(phase.into());
                }
            },
        ) {
            Ok(reply) => reply,
            Err(err) => {
                session.conversations.lock().unwrap().invalidate_verified();
                return Err(antigravity::explain(err, cancel, || {
                    antigravity::ready(&harness_dir, install, cancel)
                }));
            }
        };
        let checked = subjects::recheck(&db, &share, &approved)?;
        let revision = checked["revision"].as_i64().ok_or("Invalid revision")?;
        if cancel.load(Ordering::SeqCst) {
            return Err("Discarded an outdated reply.");
        }
        if !fast && share["folder"] == true {
            if let Ok(value) = serde_json::from_str::<Value>(
                reply
                    .trim()
                    .trim_start_matches("```json")
                    .trim_end_matches("```")
                    .trim(),
            ) {
                // Optional reference notes must never cost the learner a usable reply.
                if folders::save_notes(
                    &db,
                    share["id"].as_str().ok_or("Invalid subject")?,
                    revision,
                    &value,
                )
                .is_err()
                {
                    let _ = progress.send("Could not save teacher notes".into());
                }
                if value["notes"].is_array() {
                    if let Ok(library) = folders::library_scope(&db, &checked["data"]) {
                        scope.after_notes(&library);
                    }
                }
                if filing && value["groups"].is_array() {
                    store_ticket(
                        &session.filing,
                        cancel,
                        FilingTicket {
                            id: subject.to_owned(),
                            revision,
                            groups: value["groups"].clone(),
                            sources: checked["data"]["sources"].clone(),
                        },
                    )?;
                }
            }
        }
        if !cancel.load(Ordering::SeqCst) {
            let mut pool = session.conversations.lock().unwrap();
            if fast {
                pool.keep_fast(scope, harness);
            } else {
                pool.keep(scope, harness);
            }
        }
        Ok(reply)
    })
    .await
}

#[tauri::command]
async fn preview_exam(window: WebviewWindow, share: Value) -> Result<Value, &'static str> {
    authorize(&window)?;
    let approved = database(window.clone(), Operation::PreviewExam(share.clone())).await?;
    *window.state::<Session>().exam_preview.lock().unwrap() = Some((share, approved.clone()));
    Ok(approved)
}

/// The teacher reads one practice exam and suggests its questions and keys. It never touches
/// the desk or study data: the renderer checks the reply and keeps every key a suggestion.
#[tauri::command]
async fn read_exam(window: WebviewWindow, share: Value, approved: String) -> Result<String, &'static str> {
    authorize(&window)?;
    let ticket = window.state::<Session>().exam_preview.lock().unwrap().take();
    if ticket
        .as_ref()
        .is_none_or(|(scope, payload)| scope != &share || payload != &approved)
    {
        return Err("Review the question again before sending.");
    }
    let session_window = window.clone();
    with_harness(window, move |dir, cancel| {
        let session = session_window.state::<Session>();
        let install = share["install"].as_str().ok_or("Missing harness")?;
        let harness_dir = dir.join("harness");
        let mut harness = verified_harness(&session.conversations, &harness_dir, install, || {
            antigravity::ready(&harness_dir, install, cancel)
        })?;
        let db = storage::open(&study_file(dir).map_err(|_| "Unavailable")?)
            .map_err(|_| "Could not open study data")?;
        subjects::recheck_exam(&db, &share, &approved)?;
        let reply = match harness.exam_with(
            &approved,
            share["model"].as_str().ok_or("Select a model")?,
            cancel,
        ) {
            Ok(reply) => reply,
            Err(err) => {
                session.conversations.lock().unwrap().invalidate_verified();
                return Err(antigravity::explain(err, cancel, || {
                    antigravity::ready(&harness_dir, install, cancel)
                }));
            }
        };
        if cancel.load(Ordering::SeqCst) {
            return Err("Stopped.");
        }
        Ok(reply)
    })
    .await
}

#[tauri::command]
async fn preview_chat(window: WebviewWindow, share: Value) -> Result<Value, &'static str> {
    authorize(&window)?;
    let approved = database(window.clone(), Operation::Preview(share.clone())).await?;
    *window.state::<Session>().chat_preview.lock().unwrap() = Some((share, approved.clone()));
    Ok(approved)
}

#[tauri::command]
fn cancel_chat(window: WebviewWindow) -> Result<(), &'static str> {
    authorize(&window)?;
    window.state::<Session>().cancel_chat();
    Ok(())
}

// Leaves the chat slot only once the chat job and its harness are gone.
struct ChatIdle(WebviewWindow);
impl Drop for ChatIdle {
    fn drop(&mut self) {
        if let Ok(mut pending) = self.0.state::<Session>().chat_pending.lock() {
            pending.take();
        }
    }
}

/// A quick question in a module's chat. It never touches the desk or study data: the
/// renderer stores the plain-text answer in that module's chat.
#[tauri::command]
async fn teach_chat(
    window: WebviewWindow,
    share: Value,
    approved: String,
    text: Channel<String>,
) -> Result<String, &'static str> {
    authorize(&window)?;
    let ticket = window.state::<Session>().chat_preview.lock().unwrap().take();
    if ticket
        .as_ref()
        .is_none_or(|(scope, payload)| scope != &share || payload != &approved)
    {
        return Err("Review the question again before sending.");
    }
    let prompt: Value = serde_json::from_str(&approved).map_err(|_| "Invalid preview")?;
    let dir = window
        .path()
        .app_local_data_dir()
        .map_err(|_| "Unavailable")?;
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let session = window.state::<Session>();
        let mut pending = session.chat_pending.lock().unwrap();
        if pending.is_some() {
            return Err("Wait for the previous answer to finish.");
        }
        *pending = Some(cancel.clone());
    }
    let owner = window.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _idle = ChatIdle(owner.clone());
        let begun = std::time::Instant::now();
        let session = owner.state::<Session>();
        let install = share["install"].as_str().ok_or("Missing harness")?;
        let harness_dir = dir.join("harness");
        let fresh = verified_harness(&session.conversations, &harness_dir, install, || {
            antigravity::ready(&harness_dir, install, &cancel)
        })?;
        let db = storage::open(&study_file(&dir).map_err(|_| "Unavailable")?)
            .map_err(|_| "Could not open study data")?;
        subjects::recheck(&db, &share, &approved)?;
        let lane = if share["interview"].is_string() {
            serde_json::json!([share["interview"], prompt["visibleWork"]["work"]["scope"]])
        } else {
            Value::Null
        };
        let scope = antigravity::Scope::new(&share, &prompt, lane)?;
        let mut harness = session.conversations.lock().unwrap().take_chat(&scope, fresh);
        if cfg!(debug_assertions) {
            eprintln!("[teacher-timing] chat: {} ms before the model starts", begun.elapsed().as_millis());
        }
        let reply = match harness.chat_with(
            &approved,
            share["model"].as_str().ok_or("Select a model")?,
            &cancel,
            &mut |delta| {
                if !delta.is_empty() {
                    let _ = text.send(delta.to_owned());
                }
            },
        ) {
            Ok(reply) => reply,
            Err(err) => {
                session.conversations.lock().unwrap().invalidate_verified();
                return Err(antigravity::explain(err, &cancel, || {
                    antigravity::ready(&harness_dir, install, &cancel)
                }));
            }
        };
        if cfg!(debug_assertions) {
            eprintln!("[teacher-timing] chat: {} ms done", begun.elapsed().as_millis());
        }
        if cancel.load(Ordering::SeqCst) {
            return Err("Stopped.");
        }
        session.conversations.lock().unwrap().keep_chat(scope, harness);
        Ok(reply)
    })
    .await;
    result.map_err(|_| "The teacher stopped")?
}

// A stop that lands after the last check must still discard the plan it raced.
fn store_ticket(
    slot: &Mutex<Option<FilingTicket>>,
    cancel: &AtomicBool,
    ticket: FilingTicket,
) -> Result<(), &'static str> {
    *slot.lock().unwrap() = Some(ticket);
    if cancel.load(Ordering::SeqCst) {
        slot.lock().unwrap().take();
        return Err("Discarded an outdated reply.");
    }
    Ok(())
}

#[tauri::command]
async fn organize_uploads(
    window: WebviewWindow,
    id: String,
    revision: i64,
    groups: Value,
) -> Result<Value, &'static str> {
    authorize(&window)?;
    let ticket = window.state::<Session>().filing.lock().unwrap().take();
    let ticket = ticket
        .filter(|t| t.id == id && t.revision <= revision && t.groups == groups)
        .ok_or("The filing plan expired. Try organizing again.")?;
    database(window, Operation::Organize(id, revision, ticket)).await
}

pub fn run() {
    tauri::Builder::default()
        .manage(Session::default())
        .manage(Mutex::new(CloseGuard::default()))
        .invoke_handler(tauri::generate_handler![
            organize_uploads,
            subject_folder,
            stage_original,
            save_original,
            read_subject_file,
            list_subjects,
            load_subject,
            save_subject,
            browse_materials,
            preview_lesson,
            setup_harness,
            teach_lesson,
            cancel_lesson,
            preview_chat,
            teach_chat,
            preview_exam,
            read_exam,
            export_subject,
            cancel_chat,
            load_study,
            load_pdf,
            load_profile,
            save_profile,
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
        .expect("Failed to start Prentis")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                let session = app.state::<Session>();
                session.cancel();
                session.wait_idle(std::time::Duration::from_secs(2));
                session.conversations.lock().unwrap().clear();
                if let Ok(mut cache) = session.cache.lock() {
                    *cache = folders::Cache::default();
                };
            }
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
    fn prentis_finds_earlier_practice_without_opening_it_in_trial_builds() {
        let root = tempfile::tempdir().unwrap();
        let app = root.path().join("local.prentis.desktop");
        let prev = root.path().join("local.manywise.desktop");
        let old = root.path().join("local.learn.desktop");
        let trial = root.path().join("local.prentis.trial");
        let old_file = old.join("study.sqlite3");
        let prev_file = prev.join("study.sqlite3");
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
        std::fs::create_dir(&prev).unwrap();
        crate::storage::open(&prev_file).unwrap();
        assert_eq!(super::study_file(&app).unwrap(), prev_file);
        std::fs::create_dir(&app).unwrap();
        crate::storage::open(&new_file).unwrap();
        assert_eq!(super::study_file(&app).unwrap(), new_file);
    }

    #[test]
    fn the_sign_in_check_runs_with_the_conversation_pool_unlocked() {
        let pool = std::sync::Mutex::new(crate::antigravity::Sessions::default());
        let dir = tempfile::tempdir().unwrap();
        let mut checked = false;
        let result = super::verified_harness(&pool, dir.path(), "bundled", || {
            checked = true;
            assert!(pool.try_lock().is_ok(), "the pool is still locked during the sign-in check");
            Err("Not signed in")
        });
        assert!(checked);
        assert_eq!(result.err(), Some("Not signed in"));
    }

    fn ticket() -> super::FilingTicket {
        super::FilingTicket {
            id: "s".into(),
            revision: 1,
            groups: json!([]),
            sources: json!([]),
        }
    }

    #[test]
    fn a_stop_after_the_last_check_never_leaves_a_filing_ticket() {
        use std::sync::{atomic::AtomicBool, Mutex};
        let slot = Mutex::new(None);
        assert!(super::store_ticket(&slot, &AtomicBool::new(true), ticket()).is_err());
        assert!(slot.lock().unwrap().is_none());
        assert!(super::store_ticket(&slot, &AtomicBool::new(false), ticket()).is_ok());
        assert!(slot.lock().unwrap().is_some());
    }

    #[test]
    fn staged_uploads_stop_at_the_cap() {
        let mut staged = None;
        assert!(super::stage_chunk(&mut staged, 0, b"abcd", 6).is_ok());
        assert!(super::stage_chunk(&mut staged, 4, b"abc", 6).is_err());
        assert!(super::stage_chunk(&mut staged, 4, b"ab", 6).is_ok());
        assert!(super::stage_chunk(&mut staged, 6, b"a", 6).is_err());
    }

    #[test]
    fn quitting_waits_for_the_running_turn_to_let_go() {
        use std::{sync::Arc, time::Duration};
        let session = Arc::new(super::Session::default());
        *session.pending.lock().unwrap() = Some(Default::default());
        let owner = session.clone();
        let job = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(100));
            owner.pending.lock().unwrap().take();
        });
        session.wait_idle(Duration::from_secs(2));
        assert!(session.pending.lock().unwrap().is_none());
        job.join().unwrap();
        *session.pending.lock().unwrap() = Some(Default::default());
        session.wait_idle(Duration::from_millis(50));
        assert!(session.pending.lock().unwrap().is_some());
    }

    #[cfg(feature = "ephemeral")]
    #[test]
    fn ephemeral_build_authorizes_no_window() {
        assert!(super::permitted("main").is_err());
    }

    #[cfg(not(feature = "ephemeral"))]
    #[test]
    fn only_the_main_window_is_authorized() {
        assert!(super::permitted("main").is_ok());
        assert!(super::permitted("other").is_err());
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
