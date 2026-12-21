// Only the native picker can bind a root. All descendants are opened one
// component at a time relative to a directory handle, without following links.
use crate::subjects;
use rusqlite::{params, Connection, OptionalExtension};
use rustix::fs::{self as at, AtFlags, Mode, OFlags, RenameFlags};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::{Read, Seek, Write},
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
};

type Result<T> = std::result::Result<T, &'static str>;
const IO: &str = "Couldn’t access this subject folder. Check the drive and file permissions.";
const UNSAFE: &str =
    "Choose a dedicated course folder without links or conflicting Prentis files.";
const CHANGED: &str = "The file changed. Refresh the folder and try again.";
const DIR: OFlags = OFlags::DIRECTORY
    .union(OFlags::NOFOLLOW)
    .union(OFlags::CLOEXEC);
const MAX_EDIT: u64 = 12_000_000;
const MAX_VIEW: u64 = 25_000_000;
pub const MAX_UPLOAD: u64 = 1 << 30;
const OUTSIDE: &str = "Choose a course folder inside your user folder or on an external drive.";
const GUIDE: &str = include_str!("folder-guide.txt");

fn digest(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|n| format!("{n:02x}"))
        .collect()
}
fn component(s: &str) -> Result<&str> {
    if s.is_empty()
        || s.starts_with('.')
        || s.contains(['/', ':', '\\'])
        || s.chars().any(char::is_control)
        || s.len() > 255
    {
        return Err(UNSAFE);
    }
    Ok(s)
}
fn child(dir: &File, name: &str) -> Result<File> {
    at::openat(dir, component(name)?, DIR, Mode::empty())
        .map(File::from)
        .map_err(|_| IO)
}
fn make(dir: &File, name: &str) -> Result<File> {
    at::mkdirat(dir, component(name)?, Mode::RWXU).map_err(|_| UNSAFE)?;
    child(dir, name)
}
fn regular(dir: &File, name: &str) -> Result<Option<File>> {
    let fd = match at::openat(
        dir,
        component(name)?,
        OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC,
        Mode::empty(),
    ) {
        Ok(fd) => File::from(fd),
        Err(rustix::io::Errno::NOENT) => return Ok(None),
        Err(_) => return Err(UNSAFE),
    };
    let m = fd.metadata().map_err(|_| IO)?;
    if !m.is_file() || m.nlink() != 1 {
        return Err(UNSAFE);
    }
    Ok(Some(fd))
}
fn contents(file: File, limit: u64) -> Result<String> {
    let mut text = String::new();
    file.take(limit + 1)
        .read_to_string(&mut text)
        .map_err(|_| IO)?;
    if text.len() as u64 > limit {
        return Err("A project edit is too large.");
    }
    Ok(text)
}

fn publish(dir: &File, name: &str, mut data: impl Read, replace: bool) -> Result<()> {
    component(name)?;
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let tmp = format!(
        ".pending-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
    );
    let mut file = File::from(
        at::openat(
            dir,
            &tmp,
            OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW,
            Mode::RUSR | Mode::WUSR,
        )
        .map_err(|_| IO)?,
    );
    let result = (|| {
        std::io::copy(&mut data, &mut file).map_err(|_| IO)?;
        file.sync_all().map_err(|_| IO)?;
        let flags = if replace {
            RenameFlags::empty()
        } else {
            RenameFlags::NOREPLACE
        };
        at::renameat_with(dir, &tmp, dir, name, flags).map_err(|_| IO)
    })();
    if result.is_err() {
        let _ = at::unlinkat(dir, &tmp, AtFlags::empty());
    }
    result
}
fn names(dir: &File) -> Result<Vec<String>> {
    let mut names = vec![];
    for item in at::Dir::read_from(dir).map_err(|_| IO)? {
        let entry = item.map_err(|_| IO)?;
        if let Ok(name) = entry.file_name().to_str() {
            if component(name).is_ok() {
                if names.len() >= 10000 {
                    return Err("Choose a smaller course folder.");
                }
                names.push(name.to_owned())
            }
        }
    }
    names.sort();
    Ok(names)
}
// Dedicated subfolders are empty, so copies that drop empty folders must not break the subject.
fn standard(project: &File, name: &str) -> Result<File> {
    child(project, name).or_else(|_| make(project, name))
}
// The sandbox profile denies these roots to the teacher; a folder elsewhere would not be covered.
fn covered(path: &Path) -> Result<()> {
    let home = std::env::home_dir();
    let inside = crate::antigravity::DENIED_ROOTS
        .iter()
        .any(|root| path.starts_with(root))
        || home.is_some_and(|home| path.starts_with(home));
    inside.then_some(()).ok_or(OUTSIDE)
}
// A crash can leave a partial copy behind. Names carry the writer's pid.
fn sweep_pending(dir: &File) {
    let Ok(entries) = at::Dir::read_from(dir) else {
        return;
    };
    let ours = std::process::id();
    for entry in entries.flatten() {
        let Ok(name) = entry.file_name().to_str() else {
            continue;
        };
        let Some(pid) = name
            .strip_prefix(".pending-")
            .and_then(|rest| rest.split('-').next())
            .and_then(|pid| pid.parse::<i32>().ok())
        else {
            continue;
        };
        // SAFETY: signal 0 only probes whether the process exists.
        let alive = pid as u32 == ours || unsafe { libc::kill(pid, 0) } == 0;
        if !alive {
            let _ = at::unlinkat(dir, name, AtFlags::empty());
        }
    }
}
fn root(dir: &Path) -> Result<File> {
    at::open(dir, DIR, Mode::empty())
        .map(File::from)
        .map_err(|_| IO)
}
struct Folder {
    path: PathBuf,
    root: File,
    project: File,
    dir_name: &'static str,
    manifest: Value,
}
fn open_project_dir(root: &File) -> Result<(&'static str, File)> {
    for name in ["Prentis", "Manywise"] {
        if let Ok(dir) = child(root, name) {
            return Ok((name, dir));
        }
    }
    Err(IO)
}
fn bound(db: &Connection, id: &str) -> Result<Option<Folder>> {
    let row = db
        .query_row(
            "SELECT root,device,inode,manifest FROM subject_folders WHERE subject=?1",
            [id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, u64>(1)?,
                    r.get::<_, u64>(2)?,
                    r.get::<_, String>(3)?,
                ))
            },
        )
        .optional()
        .map_err(|_| IO)?;
    let Some((path, dev, ino, state)) = row else {
        return Ok(None);
    };
    let path = PathBuf::from(path);
    let root = root(&path)?;
    let m = root.metadata().map_err(|_| IO)?;
    if m.dev() != dev || m.ino() != ino {
        return Err(CHANGED);
    }
    let (dir_name, project) = open_project_dir(&root)?;
    if contents(regular(&project, "Subject.id")?.ok_or(UNSAFE)?, 64)? != id {
        return Err(UNSAFE);
    }
    Ok(Some(Folder {
        path,
        root,
        project,
        dir_name,
        manifest: serde_json::from_str(&state).map_err(|_| IO)?,
    }))
}
pub fn link(db: &Connection, id: &str, path: &Path) -> Result<()> {
    let data = subjects::load(db, id)?["data"].take();
    let path = path.canonicalize().map_err(|_| IO)?;
    covered(&path)?;
    if path.parent().is_none()
        || Some(&path) == std::env::home_dir().as_ref()
        || path.ends_with("Prentis/Uploads")
        || path.ends_with("Manywise/Uploads")
    {
        return Err(UNSAFE);
    }
    let root = root(&path)?;
    let m = root.metadata().map_err(|_| IO)?;
    let tx = db.unchecked_transaction().map_err(|_| IO)?;
    tx.execute(
        "INSERT INTO subject_folders(subject,root,device,inode) VALUES(?1,?2,?3,?4)",
        params![id, path.to_str().ok_or(IO)?, m.dev(), m.ino()],
    )
    .map_err(|_| "That folder or subject is already linked.")?;
    if let Ok((_, existing)) = open_project_dir(&root) {
        if contents(regular(&existing, "Subject.id")?.ok_or(UNSAFE)?, 64)? != id {
            return Err(UNSAFE);
        }
    } else {
        let project = make(&root, "Prentis")?;
        for name in ["Lessons", "Artifacts", "Inbox", "Teacher", "Uploads"] {
            make(&project, name)?;
        }
        publish(&project, "README.md", GUIDE.as_bytes(), false)?;
        publish(&project, "Subject.id", id.as_bytes(), false)?;
    }
    let body = commit(&tx, id, &data, data.to_string())?;
    tx.execute(
        "UPDATE study_subjects SET body=?2 WHERE id=?1",
        params![id, body],
    )
    .map_err(|_| IO)?;
    tx.commit().map_err(|_| IO)
}
#[cfg(test)]
pub fn unlink(db: &Connection, id: &str) -> Result<()> {
    db.execute("DELETE FROM study_subjects WHERE id=?1", [id])
        .map_err(|_| IO)?;
    Ok(())
}
pub fn reveal(db: &Connection, id: &str) -> Result<()> {
    let folder = bound(db, id)?.ok_or(IO)?;
    std::process::Command::new("/usr/bin/open")
        .arg(folder.path)
        .status()
        .map_err(|_| IO)?
        .success()
        .then_some(())
        .ok_or(IO)
}
fn supported(name: &str) -> bool {
    let ext = name
        .rsplit_once('.')
        .map(|(_, s)| s.to_ascii_lowercase())
        .unwrap_or_default();
    matches!(
        ext.as_str(),
        "txt"
            | "md"
            | "markdown"
            | "pdf"
            | "png"
            | "jpg"
            | "jpeg"
            | "webp"
            | "csv"
            | "tsv"
            | "tex"
            | "docx"
            | "pptx"
            | "xlsx"
            | "ipynb"
            | "json"
            | "rtf"
            | "heic"
            | "gif"
    )
}
fn ignore(name: &str) -> bool {
    matches!(
        name.to_lowercase().as_str(),
        "prentis" | "manywise" | "node_modules" | "target" | "vendor" | "applications"
    ) || name.ends_with(".app")
}
// iCloud Drive and other sync tools rewrite modification times by a few nanoseconds
// without changing a byte. A file is the same when its path, inode, size and
// modification second match; the nanoseconds never decide.
fn coarse(stamp: &Value) -> Option<&str> {
    stamp.as_str()?.rsplit_once('-').map(|(head, _)| head)
}
fn same_file(recorded: &Value, now: &Value) -> bool {
    recorded["path"] == now["path"]
        && recorded["size"] == now["size"]
        && coarse(&recorded["stamp"]).is_some_and(|stamp| Some(stamp) == coarse(&now["stamp"]))
}
fn describe(file: &File, path: &str) -> Result<Value> {
    let m = file.metadata().map_err(|_| IO)?;
    Ok(
        json!({"path":path,"size":m.len(),"stamp":format!("{}-{}-{}-{}",m.ino(),m.len(),m.mtime(),m.mtime_nsec())}),
    )
}
fn scan(dir: &File, prefix: &str, files: &mut Vec<Value>, budget: &mut usize) -> Result<()> {
    for name in names(dir)? {
        *budget = budget
            .checked_sub(1)
            .ok_or("Choose a smaller course folder.")?;
        let path = format!("{prefix}{name}");
        if supported(&name) {
            if let Ok(Some(file)) = regular(dir, &name) {
                files.push(describe(&file, &path)?);
                if files.len() > 10000 {
                    return Err("Choose a folder with at most 10,000 documents.");
                }
                continue;
            }
        }
        if !ignore(&name) && prefix.matches('/').count() < 12 {
            if let Ok(sub) = child(dir, &name) {
                scan(&sub, &format!("{path}/"), files, budget)?
            }
        }
    }
    Ok(())
}
fn upload_rel<'a>(folder: &Folder, path: &'a str) -> Option<&'a str> {
    path.strip_prefix(folder.dir_name)
        .and_then(|s| s.strip_prefix("/Uploads/"))
}
fn source(folder: &Folder, path: &str) -> Result<File> {
    let (mut dir, rel) = if let Some(rel) = upload_rel(folder, path) {
        (child(&folder.project, "Uploads")?, rel)
    } else {
        (folder.root.try_clone().map_err(|_| IO)?, path)
    };
    let mut parts = rel.split('/').rev();
    let name = component(parts.next().ok_or(UNSAFE)?)?;
    if !supported(name) || rel.matches('/').count() > 12 {
        return Err(UNSAFE);
    }
    for part in parts.rev() {
        if ignore(part) {
            return Err(UNSAFE);
        }
        dir = child(&dir, part)?;
    }
    regular(&dir, name)?.ok_or(IO)
}
fn checked_file(folder: &Folder, disk: &Value) -> Result<File> {
    let path = disk["path"].as_str().ok_or(UNSAFE)?;
    let file = source(folder, path)?;
    if !same_file(disk, &describe(&file, path)?) {
        return Err(CHANGED);
    }
    Ok(file)
}
pub fn read_file(db: &Connection, id: &str, path: &str) -> Result<Value> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let folder = bound(db, id)?.ok_or(IO)?;
    let row = subjects::load(db, id)?;
    let registered = row["data"]["sources"]
        .as_array()
        .and_then(|list| list.iter().find(|s| s["disk"]["path"].as_str() == Some(path)));
    let Some(registered) = registered else {
        return Err("File is not part of this subject.");
    };
    let file = checked_file(&folder, &registered["disk"])?;
    let size = file.metadata().map_err(|_| IO)?.len();
    if size > MAX_VIEW {
        return Err("This file is over 25 MB. Open it from Subject folder instead.");
    }
    let mut buf = Vec::with_capacity(size as usize);
    file.take(MAX_VIEW + 1)
        .read_to_end(&mut buf)
        .map_err(|_| IO)?;
    if buf.len() as u64 > MAX_VIEW {
        return Err("This file is over 25 MB. Open it from Subject folder instead.");
    }
    Ok(json!({
        "data": STANDARD.encode(&buf),
        "size": buf.len(),
    }))
}

pub fn verify_files(db: &Connection, id: &str, disks: &[&Value]) -> Result<()> {
    if disks.is_empty() {
        return Ok(());
    }
    let folder = bound(db, id)?.ok_or(IO)?;
    for disk in disks {
        checked_file(&folder, disk)?;
    }
    Ok(())
}
fn available_name(dir: &File, name: &str) -> Result<String> {
    if !supported(component(name)?) {
        return Err(UNSAFE);
    }
    let mut target = name.to_owned();
    for i in 2..=10002 {
        let taken = at::statat(dir, component(&target)?, AtFlags::SYMLINK_NOFOLLOW);
        if matches!(taken, Err(rustix::io::Errno::NOENT)) {
            return Ok(target);
        }
        let (stem, ext) = name.rsplit_once('.').ok_or(UNSAFE)?;
        target = format!("{stem} ({i}).{ext}");
    }
    Err(IO)
}

fn save_manifest(db: &Connection, id: &str, folder: &Folder) -> Result<()> {
    db.execute(
        "UPDATE subject_folders SET manifest=?2 WHERE subject=?1",
        params![id, folder.manifest.to_string()],
    )
    .map_err(|_| IO)?;
    Ok(())
}

pub fn copy_upload(db: &Connection, id: &str, name: &str, file: File) -> Result<Value> {
    let tx = db.unchecked_transaction().map_err(|_| IO)?;
    if file.metadata().map_err(|_| IO)?.len() > MAX_UPLOAD {
        return Err("This file is too large to copy into the subject.");
    }
    let mut folder = bound(&tx, id)?.ok_or(IO)?;
    let uploads = standard(&folder.project, "Uploads")?;
    let target = available_name(&uploads, name)?;
    publish(&uploads, &target, file, false)?;
    let disk = describe(
        &regular(&uploads, &target)?.ok_or(IO)?,
        &format!("{}/Uploads/{target}", folder.dir_name),
    )?;
    folder.manifest[disk["path"].as_str().ok_or(IO)?] = disk["stamp"].clone();
    save_manifest(&tx, id, &folder)?;
    tx.commit().map_err(|_| IO)?;
    Ok(disk)
}

// Only an unchanged original that the app copied directly into Uploads may move.
// The agent supplies an index and one category label, never a source or target path.
fn pending_upload<'a>(folder: &Folder, source: &'a Value) -> Option<&'a str> {
    let disk = &source["disk"];
    let path = disk["path"].as_str()?;
    let name = component(upload_rel(folder, path)?).ok()?;
    (supported(name) && disk["stamp"].is_string() && folder.manifest[path] == disk["stamp"])
        .then_some(name)
}

pub fn organize(db: &Connection, id: &str, revision: i64, groups: &Value) -> Result<Value> {
    let tx = db.unchecked_transaction().map_err(|_| IO)?;
    let mut folder = bound(&tx, id)?.ok_or(IO)?;
    let mut row = subjects::load(&tx, id)?;
    if row["revision"] != revision {
        return Err(CHANGED);
    }
    let uploads = standard(&folder.project, "Uploads")?;
    let sources = row["data"]["sources"].as_array().ok_or(IO)?;
    let mut seen = std::collections::HashSet::new();
    let mut moves = vec![];
    for group in groups
        .as_array()
        .filter(|a| !a.is_empty() && a.len() <= 64)
        .ok_or(UNSAFE)?
    {
        let category = component(group["folder"].as_str().ok_or(UNSAFE)?)?;
        if category.chars().count() > 60 || category.trim() != category || ignore(category) {
            return Err(UNSAFE);
        }
        for item in group["files"]
            .as_array()
            .filter(|a| !a.is_empty())
            .ok_or(UNSAFE)?
        {
            let i = item.as_u64().ok_or(UNSAFE)? as usize;
            if !seen.insert(i) {
                return Err(UNSAFE);
            }
            let source = sources.get(i).ok_or(UNSAFE)?;
            let name = pending_upload(&folder, source).ok_or(CHANGED)?;
            moves.push((i, name.to_owned(), category));
        }
    }
    let mut moved = vec![];
    let result = (|| {
        for (i, name, category) in moves {
            let dir = child(&uploads, category).or_else(|_| make(&uploads, category))?;
            let disk = &mut row["data"]["sources"][i]["disk"];
            let original = disk["path"].as_str().ok_or(IO)?;
            let file = regular(&uploads, &name)?.ok_or(CHANGED)?;
            if !same_file(disk, &describe(&file, original)?) {
                return Err(CHANGED);
            }
            let dest = available_name(&dir, &name)?;
            at::renameat_with(&uploads, &name, &dir, &dest, RenameFlags::NOREPLACE)
                .map_err(|_| IO)?;
            let path = format!("{}/Uploads/{category}/{dest}", folder.dir_name);
            moved.push((dir, dest, name));
            folder.manifest.as_object_mut().ok_or(IO)?.remove(original);
            *disk = describe(&file, &path)?;
        }
        save_manifest(&tx, id, &folder)?;
        subjects::save_locations(&tx, id, revision, &row["data"])?;
        tx.commit().map_err(|_| IO)?;
        Ok(())
    })();
    if let Err(error) = result {
        for (dir, dest, name) in moved.into_iter().rev() {
            let _ = at::renameat_with(&dir, &dest, &uploads, &name, RenameFlags::NOREPLACE);
        }
        return Err(error);
    }
    row["revision"] = json!(revision + 1);
    let _ = sync(db, id, false);
    Ok(row)
}
pub fn path_data(data: &Value) -> Value {
    let mut path =
        json!({"goal":data["goal"],"deadline":data["deadline"],"journey":data["journey"]});
    if data["journey"].is_null() {
        path["topics"] = data["topics"].clone()
    }
    path
}
fn pretty(value: &Value) -> Result<String> {
    serde_json::to_string_pretty(value).map_err(|_| IO)
}
pub fn material_text(
    db: &Connection,
    id: &str,
    source: &Value,
    mut writer: impl Write,
) -> Result<()> {
    let mut stmt=db.prepare("SELECT label,body FROM course_passages WHERE subject=?1 AND source=?2 ORDER BY position").map_err(|_|IO)?;
    let mut rows = stmt
        .query(params![id, source["id"].as_str().ok_or(IO)?])
        .map_err(|_| IO)?;
    writeln!(writer, "# {}", source["name"].as_str().ok_or(IO)?).map_err(|_| IO)?;
    while let Some(row) = rows.next().map_err(|_| IO)? {
        let label: String = row.get(0).map_err(|_| IO)?;
        let text: String = row.get(1).map_err(|_| IO)?;
        writeln!(writer, "\n## {label}\n{text}").map_err(|_| IO)?;
    }
    Ok(())
}
pub fn status(db: &Connection, id: &str) -> Result<Value> {
    db.query_row(
        "SELECT root FROM subject_folders WHERE subject=?1",
        [id],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .map(|path| json!(path))
    .map_err(|_| IO)
}
pub fn sync(db: &Connection, id: &str, inspect: bool) -> Result<Value> {
    if status(db, id)?.is_null() {
        return Ok(Value::Null);
    }
    let tx = db.unchecked_transaction().map_err(|_| IO)?;
    let Some(mut folder) = bound(&tx, id)? else {
        return Ok(Value::Null);
    };
    // Files already published must stay in the manifest even if a later one fails.
    let result = sync_files(&tx, id, inspect, &mut folder);
    save_manifest(&tx, id, &folder)?;
    tx.commit().map_err(|_| IO)?;
    result
}
fn sync_files(tx: &Connection, id: &str, inspect: bool, folder: &mut Folder) -> Result<Value> {
    let row = subjects::load(tx, id)?;
    let data = &row["data"];
    let mut edits = Vec::new();
    let mut total = 0;
    let mut warnings: Vec<String> = vec![];
    let mut save = |dir: &File, prefix: &str, name: &str, body: String| -> Result<()> {
        let path = format!("{prefix}{name}");
        let hash = digest(body.as_bytes());
        let old = &folder.manifest[&path];
        if !inspect && old == &hash {
            return Ok(());
        }
        let unreadable = |warnings: &mut Vec<String>| {
            warnings.push(format!("Skipped {path}. It changed and can't be read."));
            Ok(())
        };
        let Ok(existing) = regular(dir, name) else {
            return unreadable(&mut warnings);
        };
        let replace = existing.is_some();
        if let Some(file) = existing {
            let Ok(current) = contents(file, MAX_EDIT) else {
                return unreadable(&mut warnings);
            };
            let canonical = if name.ends_with(".json") {
                serde_json::from_str::<Value>(&current)
                    .ok()
                    .and_then(|v| pretty(&v).ok())
            } else {
                None
            };
            let found = digest(canonical.as_deref().unwrap_or(&current).as_bytes());
            if found == hash {
                folder.manifest[&path] = json!(hash);
                return Ok(());
            }
            if old != &found {
                if inspect {
                    total += current.len();
                    if total > MAX_EDIT as usize {
                        return Err("Review fewer edits at a time.");
                    }
                    edits.push(json!({"path":path,"body":current}));
                }
                return Ok(());
            }
        }
        publish(dir, name, body.as_bytes(), replace)?;
        folder.manifest[&path] = json!(hash);
        Ok(())
    };

    save(&folder.project, "", "Path.json", pretty(&path_data(data))?)?;
    let lessons = standard(&folder.project, "Lessons")?;
    let artifacts = standard(&folder.project, "Artifacts")?;
    let mut seen = std::collections::HashSet::new();
    for (ti, t) in data["threads"].as_array().ok_or(IO)?.iter().enumerate() {
        for (ei, e) in t["entries"].as_array().ok_or(IO)?.iter().enumerate() {
            if let Some(key) = e["folderKey"].as_str() {
                seen.insert(key);
            }
            save(
                &lessons,
                "Lessons/",
                &format!("{ti}-{ei}.md"),
                e["text"].as_str().ok_or(IO)?.to_string(),
            )?;
            if !e["tool"].is_null() {
                save(
                    &artifacts,
                    "Artifacts/",
                    &format!("{ti}-{ei}.json"),
                    pretty(&e["tool"])?,
                )?;
            }
        }
    }
    let sources = data["sources"].as_array().ok_or(IO)?;
    // Preserve old, text-only imports on their first export. New files never take this path.
    for source in sources
        .iter()
        .filter(|s| s["count"].is_number() && s["disk"].is_null())
    {
        let materials =
            child(&folder.project, "Materials").or_else(|_| make(&folder.project, "Materials"))?;
        let name = format!("{}.txt", component(source["id"].as_str().ok_or(IO)?)?);
        let path = format!("Materials/{name}");
        if !inspect && folder.manifest[&path] == true {
            continue;
        }
        if regular(&materials, &name)?.is_none() {
            let mut tmp = tempfile::tempfile().map_err(|_| IO)?;
            material_text(tx, id, source, &mut tmp)?;
            tmp.rewind().map_err(|_| IO)?;
            publish(&materials, &name, tmp, false)?;
        }
        folder.manifest[&path] = json!(true);
    }
    let mut files = vec![];
    if inspect {
        let inbox = standard(&folder.project, "Inbox")?;
        let uploads = standard(&folder.project, "Uploads")?;
        sweep_pending(&folder.project);
        sweep_pending(&uploads);
        for name in names(&inbox)? {
            if !name.ends_with(".json") {
                continue;
            }
            let Ok(Some(file)) = regular(&inbox, &name) else {
                continue;
            };
            let Ok(body) = contents(file, 256_000) else {
                warnings.push(format!(
                    "Skipped Inbox/{name}. It is too large or isn't plain text."
                ));
                continue;
            };
            let key = digest(format!("{name}\0{body}").as_bytes());
            if seen.contains(key.as_str()) {
                continue;
            }
            total += body.len();
            if total > MAX_EDIT as usize || edits.len() >= 500 {
                return Err("Review fewer edits at a time.");
            }
            edits.push(json!({"path":format!("Inbox/{name}"),"body":body,"key":key}));
        }
        let mut budget = 50000;
        scan(&folder.root, "", &mut files, &mut budget)?;
        scan(
            &uploads,
            &format!("{}/Uploads/", folder.dir_name),
            &mut files,
            &mut budget,
        )?;
        let known: std::collections::HashSet<_> =
            sources.iter().filter_map(|s| s.get("disk")).collect();
        let found: std::collections::HashSet<_> = files.iter().collect();
        for disk in &known {
            if !found.contains(disk) {
                warnings.push(format!(
                    "Missing or changed · {}. Add the updated file or remove the old reference.",
                    disk["path"].as_str().unwrap_or_default()
                ));
            }
        }
        files.retain(|f| !known.contains(f));
    }
    Ok(
        json!({"root":folder.path,"files":files,"edits":edits,"warnings":warnings,"revision":row["revision"]}),
    )
}
mod library;
mod parts;
#[cfg(test)]
pub use library::write_library;
pub use library::{library_scope, prepare_data, save_notes};
pub use parts::Cache;
mod project;
pub use project::{commit, create_project, inspect_project, open_project, snapshot};

pub fn clear_output(work: &Path) -> Result<()> {
    let dir = child(&root(work)?, "Out")?;
    if regular(&dir, "Next.json")?.is_some() {
        at::unlinkat(&dir, "Next.json", AtFlags::empty()).map_err(|_| IO)?;
    }
    Ok(())
}

pub fn output(work: &Path) -> Result<Option<String>> {
    regular(&child(&root(work)?, "Out")?, "Next.json")?
        .map(|f| contents(f, 64000))
        .transpose()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    fn seed(db: &Connection) {
        let data = json!({"version":1,"id":"s","name":"ODE","goal":"","deadline":"","topics":[],"active":"t","threads":[{"id":"t","draft":"unsent","entries":[{"text":"Lesson","tool":{"kind":"ode","title":"Slope"},"work":{"input":"mine"}}]}],"sources":[{"id":"a","name":"Old.pdf","pages":[{"label":"Page 1","text":"previous material"}]}]});
        crate::subjects::save(db, 0, &data).unwrap();
    }
    #[test]
    fn folder_preserves_sources_and_edits_across_autosaves() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        seed(&db);
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("Notes.md"), "hello").unwrap();
        fs::write(root.join(".private.md"), "hidden").unwrap();
        link(&db, "s", root).unwrap();
        let report = sync(&db, "s", true).unwrap();
        assert_eq!(report["files"].as_array().unwrap().len(), 1);
        assert_eq!(report["edits"], json!([]));
        let project = root.join("Prentis");
        assert!(fs::read_to_string(project.join("Materials/a.txt"))
            .unwrap()
            .contains("previous material"));
        let lesson = project.join("Lessons/0-0.md");
        assert_eq!(fs::read_to_string(&lesson).unwrap(), "Lesson");
        assert!(project.join("Artifacts/0-0.json").is_file());
        fs::write(&lesson, "Edited").unwrap();
        let mut data = crate::subjects::load(&db, "s").unwrap()["data"].take();
        data["threads"][0]["draft"] = json!("new draft");
        crate::subjects::save(&db, 1, &data).unwrap();
        sync(&db, "s", false).unwrap();
        assert_eq!(fs::read_to_string(&lesson).unwrap(), "Edited");
        let changes = sync(&db, "s", true).unwrap();
        assert_eq!(changes["edits"][0]["body"], "Edited");
        assert_eq!(fs::read_to_string(root.join("Notes.md")).unwrap(), "hello");
        assert!(fs::read_to_string(project.join("Study.json"))
            .unwrap()
            .contains("new draft"));
    }
    #[test]
    fn bad_inbox_files_become_warnings_and_early_work_is_kept() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        seed(&db);
        let dir = tempfile::tempdir().unwrap();
        link(&db, "s", dir.path()).unwrap();
        let inbox = dir.path().join("Prentis/Inbox");
        fs::write(inbox.join("big.json"), vec![b'a'; 300_000]).unwrap();
        fs::write(inbox.join("binary.json"), b"\xff\xfe").unwrap();
        let report = sync(&db, "s", true).unwrap();
        assert_eq!(report["edits"], json!([]));
        assert_eq!(report["warnings"].as_array().unwrap().len(), 2);
        for n in 0..501 {
            fs::write(inbox.join(format!("{n}.json")), format!("{{\"n\":{n}}}")).unwrap();
        }
        assert!(sync(&db, "s", true).is_err());
        let manifest: String = db
            .query_row("SELECT manifest FROM subject_folders", [], |r| r.get(0))
            .unwrap();
        assert!(manifest.contains("Lessons/0-0.md"));
    }
    #[test]
    fn missing_standard_folders_are_recreated_and_stale_pending_copies_removed() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        seed(&db);
        let dir = tempfile::tempdir().unwrap();
        link(&db, "s", dir.path()).unwrap();
        let project = dir.path().join("Prentis");
        fs::remove_dir(project.join("Inbox")).unwrap();
        fs::remove_dir(project.join("Uploads")).unwrap();
        fs::create_dir(project.join("Uploads")).unwrap();
        fs::write(project.join("Uploads/.pending-999999999-0"), "partial").unwrap();
        let mine = project.join(format!("Uploads/.pending-{}-0", std::process::id()));
        fs::write(&mine, "live").unwrap();
        fs::remove_dir(project.join("Uploads")).ok();
        sync(&db, "s", true).unwrap();
        assert!(project.join("Inbox").is_dir());
        assert!(!project.join("Uploads/.pending-999999999-0").exists());
        assert!(mine.exists());
        fs::remove_dir_all(project.join("Uploads")).unwrap();
        let mut raw = tempfile::tempfile().unwrap();
        raw.write_all(b"x").unwrap();
        raw.rewind().unwrap();
        copy_upload(&db, "s", "Notes.md", raw).unwrap();
    }
    #[test]
    fn upload_names_skip_entries_that_are_not_plain_files_and_changed_files_do_not_open() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        seed(&db);
        let dir = tempfile::tempdir().unwrap();
        link(&db, "s", dir.path()).unwrap();
        fs::create_dir(dir.path().join("Prentis/Uploads/Notes.md")).unwrap();
        let mut raw = tempfile::tempfile().unwrap();
        raw.write_all(b"one").unwrap();
        raw.rewind().unwrap();
        let disk = copy_upload(&db, "s", "Notes.md", raw).unwrap();
        assert_eq!(disk["path"], "Prentis/Uploads/Notes (2).md");
        let mut data = subjects::load(&db, "s").unwrap()["data"].take();
        data["sources"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"b","name":"Notes (2).md","disk":disk}));
        subjects::save(&db, 1, &data).unwrap();
        let path = disk["path"].as_str().unwrap();
        assert!(read_file(&db, "s", path).is_ok());
        fs::write(dir.path().join(path), "other bytes").unwrap();
        assert!(read_file(&db, "s", path).is_err());
    }
    #[test]
    fn only_folders_the_sandbox_covers_can_be_linked() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        seed(&db);
        assert_eq!(link(&db, "s", Path::new("/etc")), Err(OUTSIDE));
        assert_eq!(status(&db, "s").unwrap(), Value::Null);
        assert!(covered(Path::new("/private/var/tmp/course")).is_ok());
    }
    #[test]
    fn links_and_traversal_never_grant_an_extra_file() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        seed(&db);
        let dir = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        fs::write(outside.path().join("secret.md"), "private").unwrap();
        std::os::unix::fs::symlink(outside.path(), dir.path().join("shortcut")).unwrap();
        link(&db, "s", dir.path()).unwrap();
        let report = sync(&db, "s", true).unwrap();
        assert_eq!(report["files"], json!([]));
        for path in [
            "../secret.md",
            "shortcut/secret.md",
            "/etc/hosts",
            "Prentis/Study.json",
            "Manywise/Study.json",
        ] {
            assert!(source(&bound(&db, "s").unwrap().unwrap(), path).is_err());
        }
        std::os::unix::fs::symlink(
            outside.path().join("secret.md"),
            dir.path().join("Prentis/Inbox/unsafe.json"),
        )
        .unwrap();
        assert_eq!(sync(&db, "s", true).unwrap()["edits"], json!([]));
    }
    #[test]
    fn uploads_avoid_collisions_and_changed_files_must_be_reviewed_again() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        seed(&db);
        let dir = tempfile::tempdir().unwrap();
        link(&db, "s", dir.path()).unwrap();
        let upload = |bytes: &[u8]| {
            let mut tmp = tempfile::tempfile().unwrap();
            tmp.write_all(bytes).unwrap();
            tmp.rewind().unwrap();
            copy_upload(&db, "s", "Notes.md", tmp).unwrap()
        };
        let first = upload(b"one");
        let second = upload(b"two");
        assert_ne!(first["path"], second["path"]);
        let path = first["path"].as_str().unwrap();
        assert!(verify_files(&db, "s", &[&first]).is_ok());
        let mut data = subjects::load(&db, "s").unwrap()["data"].take();
        data["sources"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"b","name":"Notes.md","disk":first}));
        subjects::save(&db, 1, &data).unwrap();
        let report = sync(&db, "s", true).unwrap();
        assert_eq!(report["files"], json!([second]));
        fs::write(dir.path().join(path), "changed").unwrap();
        assert!(verify_files(&db, "s", &[&first]).is_err());
        assert_eq!(
            sync(&db, "s", true).unwrap()["files"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        unlink(&db, "s").unwrap();
        assert!(verify_files(&db, "s", &[&first]).is_err());
        assert_eq!(
            fs::read_to_string(dir.path().join(path)).unwrap(),
            "changed"
        );
    }
    #[test]
    fn isolated_library_excludes_legacy_extracts_hidden_work_and_ambient_files() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        seed(&db);
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("unselected.txt"), "unselected").unwrap();
        link(&db, "s", dir.path()).unwrap();
        let work = tempfile::tempdir().unwrap();
        assert!(write_library(&db, "s", 0, work.path()).is_err());
        write_library(&db, "s", 1, work.path()).unwrap();
        let lib = work.path().join("Library");
        assert!(!lib.join("Lessons").exists());
        let index = fs::read_to_string(lib.join("Index.md")).unwrap();
        assert!(!index.contains("Old.pdf") && !index.contains("Slope"));
        for private in ["unsent", "mine", "unselected", dir.path().to_str().unwrap()] {
            assert!(!index.contains(private));
        }
        assert!(!lib.join("Materials").exists());
        assert!(!lib.join("Study.json").exists());
        assert!(output(work.path()).unwrap().is_none());
        std::os::unix::fs::symlink(
            dir.path().join("unselected.txt"),
            work.path().join("Out/Next.json"),
        )
        .unwrap();
        assert!(output(work.path()).is_err());
    }
    #[test]
    fn same_name_cannot_rebind_an_old_citation() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        seed(&db);
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("Old.pdf"), "fixture").unwrap();
        link(&db, "s", dir.path()).unwrap();
        let disk = sync(&db, "s", true).unwrap()["files"][0].clone();
        let mut data = subjects::load(&db, "s").unwrap()["data"].take();
        data["sources"][0]["disk"] = disk;
        data["sources"][0]["count"] = json!(9);
        assert!(subjects::save(&db, 1, &data).is_err());
        data["sources"][0]["count"] = json!(1);
        assert!(subjects::save(&db, 1, &data).is_err());
        assert_eq!(
            sync(&db, "s", true).unwrap()["files"]
                .as_array()
                .unwrap()
                .len(),
            1
        );
        assert_eq!(
            subjects::browse(&db, &json!({"id":"s","source":"a","query":"","from":0})).unwrap()[0]
                ["text"],
            "previous material"
        );
    }
    #[test]
    fn filing_is_scoped_revision_checked_and_never_overwrites() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        seed(&db);
        let dir = tempfile::tempdir().unwrap();
        link(&db, "s", dir.path()).unwrap();
        let mut raw = tempfile::tempfile().unwrap();
        raw.write_all(b"original bytes").unwrap();
        raw.rewind().unwrap();
        let disk = copy_upload(&db, "s", "Notes.md", raw).unwrap();
        let mut data = subjects::load(&db, "s").unwrap()["data"].take();
        data["sources"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"b","name":"Notes.md","disk":disk}));
        subjects::save(&db, 1, &data).unwrap();
        let uploads = dir.path().join("Prentis/Uploads");
        fs::create_dir(uploads.join("Calculus")).unwrap();
        fs::write(uploads.join("Calculus/Notes.md"), "existing").unwrap();
        std::os::unix::fs::symlink(dir.path(), uploads.join("Linked")).unwrap();
        let groups = json!([{"folder":"Calculus","files":[1]}]);
        assert!(organize(&db, "s", 1, &groups).is_err());
        for invalid in [
            json!([{"folder":"../a","files":[1]}]),
            json!([{"folder":"Linked","files":[1]}]),
            json!([{"folder":"Notes","files":[0]}]),
            json!([{"folder":"Notes","files":[1,1]}]),
        ] {
            assert!(organize(&db, "s", 2, &invalid).is_err());
        }
        assert!(uploads.join("Notes.md").exists());
        let row = organize(&db, "s", 2, &groups).unwrap();
        assert_eq!(row["revision"], 3);
        assert_eq!(
            row["data"]["sources"][1]["disk"]["path"],
            "Prentis/Uploads/Calculus/Notes (2).md"
        );
        assert_eq!(
            fs::read(uploads.join("Calculus/Notes (2).md")).unwrap(),
            b"original bytes"
        );
        assert_eq!(
            fs::read(uploads.join("Calculus/Notes.md")).unwrap(),
            b"existing"
        );
        assert_eq!(
            sync(&db, "s", true).unwrap()["files"]
                .as_array()
                .unwrap()
                .len(),
            1
        );
        assert!(organize(&db, "s", 3, &groups).is_err());
    }
}

#[cfg(test)]
#[test]
fn raw_study_survives_a_new_database_without_extraction() {
    let db = crate::storage::open(Path::new(":memory:")).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let mut data = json!({"version":1,"id":"s","name":"Calculus","goal":"","deadline":"","active":"t","topics":[],"threads":[{"id":"t","entries":[{"text":"Hello"}],"draft":"unsent"}],"sources":[]});
    subjects::save(&db, 0, &data).unwrap();
    link(&db, "s", dir.path()).unwrap();
    let mut file = tempfile::tempfile().unwrap();
    file.write_all(b"%PDF\0\xffraw").unwrap();
    file.rewind().unwrap();
    let disk = copy_upload(&db, "s", "Worksheet.pdf", file).unwrap();
    data["sources"] = json!([{"id":"sheet","name":"Worksheet.pdf","disk":disk}]);
    subjects::save(&db, 1, &data).unwrap();
    let mut collision = data.clone();
    collision["sources"] = json!([]);
    assert!(subjects::save(&db, 0, &collision).is_err());
    assert_eq!(subjects::load(&db, "s").unwrap()["data"], data);
    assert_eq!(
        db.query_row("SELECT count(*) FROM course_passages", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
    let work = tempfile::tempdir().unwrap();
    write_library(&db, "s", 2, work.path()).unwrap();
    assert_eq!(
        std::fs::read(work.path().join("Library/Files/0.pdf")).unwrap(),
        b"%PDF\0\xffraw"
    );
    assert!(!dir.path().join("Prentis/Materials").exists());
    assert!(dir.path().join("Prentis/Study.json").exists());

    let body: String = db
        .query_row("SELECT body FROM study_subjects WHERE id='s'", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert!(!body.contains("unsent") && !body.contains("Worksheet"));
    let scope = library_scope(&db, &data).unwrap();
    let reply = json!({"text":"Ready","notes":[{"file":0,"text":"Direction fields"},{"file":10,"text":"invented"}]});
    assert!(save_notes(&db, "s", 1, &reply).is_err());
    save_notes(&db, "s", 2, &reply).unwrap();
    assert_ne!(library_scope(&db, &data).unwrap(), scope);
    let note = dir.path().join("Prentis/Teacher/sheet.md");
    assert!(std::fs::read_to_string(&note)
        .unwrap()
        .contains("Direction fields"));
    std::fs::write(&note, "Edited note").unwrap();
    save_notes(&db, "s", 2, &reply).unwrap();
    drop(db);

    let fresh = crate::storage::open(Path::new(":memory:")).unwrap();
    let moved = tempfile::tempdir().unwrap();
    let target = moved.path().join("Moved");
    assert!(std::process::Command::new("/usr/bin/ditto")
        .arg(dir.path())
        .arg(&target)
        .status()
        .unwrap()
        .success());
    let (root, _, hash) = inspect_project(&target.join("Prentis")).unwrap();
    assert!(open_project(&fresh, &root, "different").is_err());
    let row = open_project(&fresh, &root, &hash).unwrap();
    assert_eq!(row["data"]["threads"], data["threads"]);
    let view = tempfile::tempdir().unwrap();
    write_library(&fresh, "s", 1, view.path()).unwrap();
    assert_eq!(
        std::fs::read_to_string(view.path().join("Library/Notes/0.md")).unwrap(),
        "Edited note"
    );
    assert!(
        !std::fs::read_to_string(view.path().join("Library/Index.md"))
            .unwrap()
            .contains("unsent")
    );
    let snapshot = target.join("Prentis/Study.json");
    std::fs::write(&snapshot, "external edit").unwrap();
    assert!(subjects::save(&fresh, 1, &row["data"]).is_err());
    assert_eq!(std::fs::read_to_string(&snapshot).unwrap(), "external edit");
}

#[cfg(test)]
#[test]
fn a_synced_file_with_drifted_nanoseconds_stays_available() {
    let db = crate::storage::open(Path::new(":memory:")).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let mut data = json!({"version":1,"id":"s","name":"Stats","goal":"","deadline":"","active":"t","topics":[],"threads":[{"id":"t","entries":[{"text":"Hello"}],"draft":""}],"sources":[]});
    subjects::save(&db, 0, &data).unwrap();
    link(&db, "s", dir.path()).unwrap();
    let mut file = tempfile::tempfile().unwrap();
    file.write_all(b"slides").unwrap();
    file.rewind().unwrap();
    let disk = copy_upload(&db, "s", "Slides.md", file).unwrap();
    let path = disk["path"].as_str().unwrap().to_owned();
    data["sources"] = json!([{"id":"lec","name":"Slides.md","disk":disk}]);
    subjects::save(&db, 1, &data).unwrap();
    let on_disk = std::fs::File::options().write(true).open(dir.path().join(&path)).unwrap();
    let modified = on_disk.metadata().unwrap().modified().unwrap();
    let second = modified.duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
    let base = std::time::UNIX_EPOCH + std::time::Duration::from_secs(second);
    // The same second, other nanoseconds: what a sync service leaves behind.
    let drifted = if modified == base + std::time::Duration::from_nanos(120) { 7 } else { 120 };
    on_disk.set_modified(base + std::time::Duration::from_nanos(drifted)).unwrap();
    assert!(read_file(&db, "s", &path).is_ok());
    // Another second is a real change, and the file must be reviewed again.
    on_disk.set_modified(base + std::time::Duration::from_secs(5)).unwrap();
    assert!(read_file(&db, "s", &path).is_err());
}

#[test]
fn read_file_serves_only_registered_subject_files_and_rejects_traversal() {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let db = crate::storage::open(Path::new(":memory:")).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let mut data = json!({"version":1,"id":"s","name":"Stats","goal":"","deadline":"","active":"t","topics":[],"threads":[{"id":"t","entries":[{"text":"Hello"}],"draft":""}],"sources":[]});
    subjects::save(&db, 0, &data).unwrap();
    link(&db, "s", dir.path()).unwrap();
    let mut file = tempfile::tempfile().unwrap();
    file.write_all(b"# Lecture 1\n$$x^2$$").unwrap();
    file.rewind().unwrap();
    let disk = copy_upload(&db, "s", "Lecture.md", file).unwrap();
    let path = disk["path"].as_str().unwrap().to_owned();
    data["sources"] = json!([{"id":"lec","name":"Lecture.md","disk":disk}]);
    subjects::save(&db, 1, &data).unwrap();

    let result = read_file(&db, "s", &path).unwrap();
    assert_eq!(result["size"], 19);
    assert_eq!(
        STANDARD.decode(result["data"].as_str().unwrap()).unwrap(),
        b"# Lecture 1\n$$x^2$$"
    );
    // Unregistered file and traversal attempts must be rejected.
    std::fs::write(dir.path().join("Secret.txt"), b"private").unwrap();
    assert!(read_file(&db, "s", "Secret.txt").is_err());
    assert!(read_file(&db, "s", "Prentis/Study.json").is_err());
    assert!(read_file(&db, "s", "Manywise/Study.json").is_err());
    assert!(read_file(&db, "s", "../Secret.txt").is_err());
}
