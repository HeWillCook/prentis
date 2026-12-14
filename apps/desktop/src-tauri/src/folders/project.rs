// A linked subject's only full snapshot is Study.json. The local row is a
// shortcut plus an optimistic concurrency token. A fresh Mac needs neither.
use super::*;

const MAX_STUDY: u64 = 48_000_000;
const CONFLICT: &str =
    "Study.json changed. Reopen the subject with Open folder to load the disk version.";
fn read(project: &File) -> Result<(Value, String)> {
    let text = contents(regular(project, "Study.json")?.ok_or(IO)?, MAX_STUDY)?;
    let data: Value =
        serde_json::from_str(&text).map_err(|_| "Check Study.json. It isn't valid JSON.")?;
    if data.to_string().len() > MAX_EDIT as usize {
        return Err("Study.json is too large.");
    }
    Ok((data, digest(text.as_bytes())))
}
pub fn snapshot(db: &Connection, id: &str, hash: &str) -> Result<Value> {
    let folder = bound(db, id)?.ok_or(IO)?;
    let (data, found) = read(&folder.project)?;
    if hash != found {
        return Err(CONFLICT);
    }
    Ok(data)
}
fn locator(hash: &str) -> String {
    json!({"folderSnapshot":hash}).to_string()
}

pub fn commit(db: &Connection, id: &str, data: &Value, unlinked: String) -> Result<String> {
    let Some(folder) = bound(db, id)? else {
        return Ok(unlinked);
    };
    let previous: String = db
        .query_row("SELECT body FROM study_subjects WHERE id=?1", [id], |r| {
            r.get(0)
        })
        .map_err(|_| IO)?;
    let before: Value = serde_json::from_str(&previous).map_err(|_| IO)?;
    let exists = regular(&folder.project, "Study.json")?.is_some();
    if let Some(hash) = before["folderSnapshot"].as_str() {
        if !exists || read(&folder.project)?.1 != hash {
            return Err(CONFLICT);
        }
    } else if exists {
        // Upgrade the old SQLite projection only if it agrees with disk.
        let (saved, _) = read(&folder.project)?;
        if saved != before && folder.manifest["Study.json"] != digest(pretty(&saved)?.as_bytes()) {
            return Err(CONFLICT);
        }
    }
    let text = pretty(data)?;
    if text.len() as u64 > MAX_STUDY {
        return Err("Study.json is too large.");
    }
    publish(&folder.project, "Study.json", text.as_bytes(), exists)?;
    Ok(locator(&digest(text.as_bytes())))
}

pub fn create_project(db: &Connection, path: &Path, data: Value) -> Result<Value> {
    let id = subjects::key(&data["id"])?.to_owned();
    if data["sources"] != json!([]) {
        return Err(UNSAFE);
    }
    subjects::write(db, 0, data)?;
    if let Err(reason) = link(db, &id, path) {
        db.execute("DELETE FROM study_subjects WHERE id=?1 AND revision=1 AND NOT EXISTS (SELECT 1 FROM subject_folders WHERE subject=?1)",[&id]).map_err(|_|IO)?;
        return Err(reason);
    }
    sync(db, &id, false)?;
    subjects::load(db, &id)
}

// Only the picker supplies this path. Validate the entire snapshot in
// the portable contract before registering it, then check its hash again.
pub fn inspect_project(path: &Path) -> Result<(PathBuf, Value, String)> {
    let mut path = path.canonicalize().map_err(|_| IO)?;
    if (path.ends_with("Prentis") || path.ends_with("Manywise"))
        && regular(&root(&path)?, "Subject.id")?.is_some()
    {
        path.pop();
    }
    covered(&path)?;
    let (_, project) = open_project_dir(&root(&path)?)
        .map_err(|_| "Choose a folder containing a Prentis subject.")?;
    let (data, hash) = read(&project)?;
    if contents(regular(&project, "Subject.id")?.ok_or(UNSAFE)?, 64)? != subjects::key(&data["id"])?
        || data["version"] != 1
    {
        return Err(UNSAFE);
    }
    Ok((path, data, hash))
}
pub fn open_project(db: &Connection, path: &Path, expected: &str) -> Result<Value> {
    let (path, mut data, hash) = inspect_project(path)?;
    if expected != hash {
        return Err(CHANGED);
    }
    let id = subjects::key(&data["id"])?.to_owned();
    let name = data["name"].as_str().ok_or(UNSAFE)?.to_owned();
    let tx = db.unchecked_transaction().map_err(|_| IO)?;
    let meta = root(&path)?.metadata().map_err(|_| IO)?;
    let current_manifest: Option<String> = tx
        .query_row(
            "SELECT manifest FROM subject_folders WHERE subject=?1 AND device=?2 AND inode=?3",
            params![id, meta.dev(), meta.ino()],
            |r| r.get(0),
        )
        .optional()
        .map_err(|_| IO)?;
    let old: Option<(i64, String)> = tx
        .query_row(
            "SELECT revision,body FROM study_subjects WHERE id=?1",
            [&id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|_| IO)?;
    let revision = if let Some((rev, body)) = old {
        let prior: Value = serde_json::from_str(&body).map_err(|_| IO)?;
        if !prior["folderSnapshot"].is_string() && prior != data {
            return Err("A different local subject has this ID. Open it from Subjects.");
        }
        tx.execute(
            "UPDATE study_subjects SET body=?2,name=?3,revision=revision+1 WHERE id=?1",
            params![id, locator(&hash), name],
        )
        .map_err(|_| IO)?;
        tx.execute("DELETE FROM subject_folders WHERE subject=?1", [&id])
            .map_err(|_| IO)?;
        rev + 1
    } else {
        tx.execute(
            "INSERT INTO study_subjects VALUES(?1,?2,1,?3)",
            params![id, name, locator(&hash)],
        )
        .map_err(|_| IO)?;
        1
    };
    tx.execute(
        "INSERT INTO subject_folders(subject,root,device,inode,manifest) VALUES(?1,?2,?3,?4,?5)",
        params![
            id,
            path.to_str().ok_or(IO)?,
            meta.dev(),
            meta.ino(),
            current_manifest.as_deref().unwrap_or("{}")
        ],
    )
    .map_err(|_| UNSAFE)?;
    let folder = bound(&tx, &id)?.ok_or(IO)?;
    if read(&folder.project)?.1 != hash {
        return Err(CHANGED);
    }
    // A copy gets new inodes, and a sync tool drifts the nanoseconds. Retain identities
    // only for matching sizes and modification seconds. Do not give Finder files permission to move.
    let mut changed = false;
    for source_record in data["sources"].as_array_mut().ok_or(UNSAFE)? {
        let disk = &mut source_record["disk"];
        if disk.is_null() {
            source_record.as_object_mut().ok_or(UNSAFE)?.remove("disk");
            continue;
        }
        let rel = disk["path"].as_str().ok_or(UNSAFE)?;
        if let Ok(file) = source(&folder, rel) {
            let now = describe(&file, rel)?;
            let version = |v: &Value| {
                v["stamp"]
                    .as_str()
                    .and_then(|s| s.split_once('-'))
                    .and_then(|(_, v)| v.rsplit_once('-'))
                    .map(|(v, _)| v.to_owned())
            };
            if *disk != now && disk["size"] == now["size"] && version(disk) == version(&now) {
                *disk = now;
                changed = true;
            }
        }
    }
    if changed {
        let body = commit(&tx, &id, &data, data.to_string())?;
        tx.execute(
            "UPDATE study_subjects SET body=?2 WHERE id=?1",
            params![id, body],
        )
        .map_err(|_| IO)?;
    }
    tx.commit().map_err(|_| IO)?;
    Ok(json!({"revision":revision,"data":data}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    #[test]
    fn upgrade_preserves_the_original_draft_and_filing_permission() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let mut data = json!({"id":"s","version":1,"name":"ODE","topics":[],"active":"t","threads":[{"id":"t","draft":"unfinished","entries":[{"text":"Goal?"}]}],"sources":[]});
        create_project(&db, dir.path(), data.clone()).unwrap();
        let mut raw = tempfile::tempfile().unwrap();
        raw.write_all(b"exact original").unwrap();
        raw.rewind().unwrap();
        let disk = copy_upload(&db, "s", "Notes.pdf", raw).unwrap();
        // Simulate the old linked SQLite record and its on-disk export.
        data["sources"] = json!([{"id":"a","name":"Notes.pdf","disk":disk,"count":1,"gaps":0}]);
        db.execute(
            "UPDATE study_subjects SET body=?1 WHERE id='s'",
            [data.to_string()],
        )
        .unwrap();
        db.execute(
            "INSERT INTO course_passages VALUES('s','a',0,'page','old extraction')",
            [],
        )
        .unwrap();
        let project = dir.path().join("Prentis");
        fs::write(project.join("Study.json"), pretty(&data).unwrap()).unwrap();
        fs::remove_dir(project.join("Teacher")).unwrap();
        let mut saved = subjects::load(&db, "s").unwrap()["data"].take();
        saved["goal"] = json!("Slopes");
        subjects::write(&db, 1, saved.clone()).unwrap();
        let (root, copy, hash) = inspect_project(dir.path()).unwrap();
        assert_eq!(copy, saved);
        let reopened = open_project(&db, &root, &hash).unwrap();
        let work = tempfile::tempdir().unwrap();
        write_library(
            &db,
            "s",
            reopened["revision"].as_i64().unwrap(),
            work.path(),
        )
        .unwrap();
        let library = work.path().join("Library");
        assert_eq!(
            fs::read(library.join("Files/0.pdf")).unwrap(),
            b"exact original"
        );
        assert!(fs::read_to_string(library.join("Index.md"))
            .unwrap()
            .contains("TO FILE"));
        assert!(!library.join("Materials").exists());
        assert_eq!(copy["threads"][0]["draft"], "unfinished");
    }

    #[test]
    fn opens_legacy_manywise_subject_folder_without_losing_uploads() {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let legacy = dir.path().join("Manywise");
        for sub in ["Lessons", "Artifacts", "Inbox", "Teacher", "Uploads"] {
            fs::create_dir_all(legacy.join(sub)).unwrap();
        }
        fs::write(legacy.join("Subject.id"), "legacy-s").unwrap();
        fs::write(legacy.join("Uploads/Notes.md"), "legacy notes").unwrap();
        let file = File::open(legacy.join("Uploads/Notes.md")).unwrap();
        let disk = describe(&file, "Manywise/Uploads/Notes.md").unwrap();
        let data = json!({
            "id": "legacy-s",
            "version": 1,
            "name": "Legacy",
            "topics": [],
            "active": "t",
            "threads": [{"id": "t", "entries": [{"text": "Hi"}], "draft": "saved"}],
            "sources": [{"id": "n1", "name": "Notes.md", "disk": disk}]
        });
        fs::write(legacy.join("Study.json"), pretty(&data).unwrap()).unwrap();

        let (found_root, loaded, hash) = inspect_project(dir.path()).unwrap();
        assert_eq!(loaded["threads"][0]["draft"], "saved");
        open_project(&db, &found_root, &hash).unwrap();
        let res = read_file(&db, "legacy-s", "Manywise/Uploads/Notes.md").unwrap();
        assert_eq!(res["size"], 12);
    }
}
