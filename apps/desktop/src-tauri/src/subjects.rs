use rusqlite::{params, Connection};
use serde_json::{json, Value};
type Result<T> = std::result::Result<T, &'static str>;
const INVALID: &str = "Invalid subject";
const STALE: &str = "Subject changed. Review again.";

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn library_consent_is_bound_to_a_linked_subject_and_one_turn() {
        let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
        let mut data = json!({"version":1,"id":"m","name":"ODE","goal":"","deadline":"","active":"t","sources":[],
        "threads":[{"id":"t","draft":"why","entries":[{"text":"sensitive reference","question":"private","library":true,"refs":[]}]}]});
        save(&db, 0, &data).unwrap();
        let mut scope = json!({"id":"m","revision":1,"previous":true,"focus":"","refs":[]});
        let ordinary = preview(&db, &scope).unwrap();
        assert!(!ordinary.contains("sensitive reference"));
        scope["folder"] = json!(true);
        assert!(preview(&db, &scope).is_err());
        let dir = tempfile::tempdir().unwrap();
        crate::folders::link(&db, "m", dir.path()).unwrap();
        assert!(preview(&db, &scope).is_err());
        std::fs::write(dir.path().join("Course.md"), "y = 4").unwrap();
        let disk = crate::folders::sync(&db, "m", true).unwrap()["files"][0].clone();
        data["sources"] = json!([{"id":"file","name":"Course.md","disk":disk}]);
        save(&db, 1, &data).unwrap();
        scope["revision"] = json!(2);
        let approved = preview(&db, &scope).unwrap();
        assert!(approved.contains("sensitive reference") && approved.contains("library"));
        assert!(!approved.contains(dir.path().to_str().unwrap()));
        crate::folders::unlink(&db, "m").unwrap();
        assert!(preview(&db, &scope).is_err());
    }
    #[test]
    fn stale_previews_and_foreign_excerpts_cannot_leave() {
        let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
        let mut s = json!({"version":1,"id":"one","name":"Stats","goal":"Study","deadline":"","active":"t",
            "threads":[{"id":"t","draft":"Why?","entries":[{"text":"old answer"}]}],
            "sources":[{"id":"a","name":"Notes","pages":[{"label":"p1","text":"selected"},{"label":"p2","text":"other"}]}]});
        let share = json!({"id":"one","revision":1,"refs":[{"id":"a","page":0}],"focus":"","previous":false});
        save(&db, 0, &s).unwrap();
        assert!(save(&db, 0, &s).is_err());
        let text = preview(&db, &share).unwrap();
        assert!(
            text.contains("selected") && !text.contains("other") && !text.contains("old answer")
        );
        let mut follow = share.clone();
        follow["previous"] = json!(true);
        follow["refs"] = json!([]);
        let mut linked = s.clone();
        linked["id"] = json!("history");
        linked["threads"][0]["entries"][0]["refs"] = share["refs"].clone();
        save(&db, 0, &linked).unwrap();
        follow["id"] = json!("history");
        assert!(!preview(&db, &follow).unwrap().contains("old answer"));
        follow["refs"] = share["refs"].clone();
        assert!(preview(&db, &follow).unwrap().contains("old answer"));
        follow["since"] = json!(1);
        assert!(!preview(&db, &follow).unwrap().contains("old answer"));
        s["id"] = json!("two");
        s["sources"] = json!([]);
        save(&db, 0, &s).unwrap();
        let mut other = share.clone();
        other["id"] = json!("two");
        assert!(preview(&db, &other).is_err());
        s["id"] = json!("one");
        save(&db, 1, &s).unwrap();
        assert!(preview(&db, &share).is_err());
    }
    #[test]
    fn interview_preview_sees_only_the_scope_and_stops_when_pack_or_sitting_changes() {
        let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
        let mut data = json!({"version":1,"id":"one","name":"Study","goal":"Coding interviews","deadline":"",
            "active":"t","threads":[{"id":"t","draft":"private draft","entries":[{"text":"private history"}]}],
            "sources":[],"packs":["interview"],"interview":{"stories":[{"title":"another private story"}]}});
        save(&db, 0, &data).unwrap();
        let mut share = json!({"id":"one","revision":1,"thread":"t","refs":[],"interview":"mock",
            "previous":true,"brief":"private profile","learnerNotes":"private notes",
            "focus":"{\"scope\":\"round-1\",\"question\":\"What are the constraints?\"}"});
        let approved = preview(&db, &share).unwrap();
        assert!(approved.contains("What are the constraints?"));
        assert!(!approved.contains("private"));
        assert!(!approved.contains("Coding interviews"));
        assert_eq!(recheck(&db, &share, &approved).unwrap()["revision"], 1);
        let mut refs = share.clone();
        refs["refs"] = json!([{"id":"other","page":0}]);
        assert!(preview(&db, &refs).is_err());

        data["packs"] = json!([]);
        save(&db, 1, &data).unwrap();
        assert!(recheck(&db, &share, &approved).is_err());
        share["revision"] = json!(2);
        assert!(preview(&db, &share).is_err());
        share["interview"] = json!("proposal");
        let proposal = preview(&db, &share).unwrap();
        assert!(proposal.contains("Coding interviews"));
        assert!(!proposal.contains("constraints?"));

        data["sitting"] = json!({"status":"active"});
        save(&db, 2, &data).unwrap();
        share["revision"] = json!(3);
        assert!(preview(&db, &share).is_err());
    }
    #[test]
    fn interview_mock_accepts_a_long_statement_only_in_the_scoped_payload() {
        let work = json!({"scope":"round-1","problem":{"title":"Tile counts","prompt":"a".repeat(12_000)}});
        let data = json!({"packs":["interview"],"name":"Private subject","goal":"Private goal"});
        let share = json!({"thread":"t","refs":[],"focus":work.to_string(),"learnerNotes":"private note"});
        let projected = project_interview(&data, &share, &json!("mock")).unwrap();
        let projected: Value = serde_json::from_str(&projected).unwrap();
        assert_eq!(projected["visibleWork"]["work"]["problem"], work["problem"]);
        assert!(!projected.to_string().contains("Private"));
        assert!(!projected.to_string().contains("private note"));
        assert!(project_interview(&data, &share, &json!("story")).is_err());
        let mut oversized = share;
        let mut work = work;
        work["problem"]["prompt"] = json!("a".repeat(12_001));
        oversized["focus"] = json!(work.to_string());
        assert!(project_interview(&data, &oversized, &json!("mock")).is_err());
    }

    #[test]
    fn a_subject_carries_its_packs_into_the_teacher_payload() {
        let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
        let data = json!({"version":1,"id":"one","name":"Stats","goal":"","deadline":"","active":"t",
            "threads":[{"id":"t","draft":"Why?","entries":[]}],"sources":[]});
        save(&db, 0, &data).unwrap();
        let share = json!({"id":"one","revision":1,"refs":[],"focus":""});
        let plain: Value = serde_json::from_str(&preview(&db, &share).unwrap()).unwrap();
        assert!(plain.get("packs").is_none());
        let mut packed = share.clone();
        packed["packs"] = json!(["math-stats", "computing"]);
        let prompt: Value = serde_json::from_str(&preview(&db, &packed).unwrap()).unwrap();
        assert_eq!(prompt["packs"], json!(["math-stats", "computing"]));
        // An empty list is the subject choosing no packs, so the host sees it and
        // sends core only.
        let mut empty = share.clone();
        empty["packs"] = json!([]);
        let prompt: Value = serde_json::from_str(&preview(&db, &empty).unwrap()).unwrap();
        assert_eq!(prompt["packs"], json!([]));
    }
    #[test]
    fn a_subject_carries_a_bounded_class_contract_into_the_teacher_payload() {
        let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
        let data = json!({"version":1,"id":"one","name":"Physics","goal":"","deadline":"","active":"t",
            "threads":[{"id":"t","draft":"Why?","entries":[]}],"sources":[]});
        save(&db, 0, &data).unwrap();
        let share = json!({"id":"one","revision":1,"refs":[],"focus":""});
        let plain: Value = serde_json::from_str(&preview(&db, &share).unwrap()).unwrap();
        assert!(plain.get("classContract").is_none());
        // A subject with conventions sends them as their own field, unchanged.
        let contract = json!({"notation":[{"ours":"μ(x)","means":"chemical potential"}],
            "constants":[{"name":"g","value":"9.8","unit":"m/s²"}],"rounding":{"sigFigs":3}});
        let mut bounded = share.clone();
        bounded["classContract"] = contract.clone();
        let prompt: Value = serde_json::from_str(&preview(&db, &bounded).unwrap()).unwrap();
        assert_eq!(prompt["classContract"], contract);
        // The host repeats the app's ceiling and rejects anything else.
        let mut wrong = share.clone();
        wrong["classContract"] = json!("μ(x)");
        assert!(preview(&db, &wrong).is_err());
        wrong["classContract"] = json!([{"name":"g","value":"9.8"}]);
        assert!(preview(&db, &wrong).is_err());
        let exact = format!("{{\"methods\":[\"{}\"]}}", "x".repeat(MAX_CONTRACT_BYTES - 16));
        assert_eq!(exact.len(), MAX_CONTRACT_BYTES);
        wrong["classContract"] = serde_json::from_str(&exact).unwrap();
        assert!(preview(&db, &wrong).is_ok());
        let mut oversized = share.clone();
        oversized["classContract"] = json!({"methods":["x".repeat(MAX_CONTRACT_BYTES - 15)]});
        assert!(preview(&db, &oversized).is_err());
        // Twenty-four legal constants in three-byte characters are already over the
        // ceiling, so a payload with many conventions is refused rather than trimmed.
        let crowded = json!({"constants": (0..24).map(|i|
            json!({"name": format!("{}{}", i, "常".repeat(8)), "value": "9.8", "unit": "m/s²"})).collect::<Vec<_>>()});
        assert!(serde_json::to_string(&crowded).unwrap().len() > MAX_CONTRACT_BYTES);
        let mut many = share.clone();
        many["classContract"] = crowded;
        assert!(preview(&db, &many).is_err());
    }
    #[test]
    fn a_practice_exam_sends_only_its_own_bounded_pages() {
        let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
        let data = json!({"version":1,"id":"one","name":"Stats","goal":"","deadline":"","active":"t",
            "threads":[{"id":"t","draft":"private draft","entries":[]}],"topics":["Intervals"],
            "sources":[{"id":"final","name":"Practice final.pdf","pages":[{"label":"p1","text":"1. Find the CI."}]}]});
        save(&db, 0, &data).unwrap();
        let share = json!({"id":"one","revision":1,"exam":{"source":"final","pages":[{"page":1,"text":"1. Find the CI."},{"page":2,"text":"2. Test it."}]}});
        let approved = preview_exam(&db, &share).unwrap();
        let prompt: Value = serde_json::from_str(&approved).unwrap();
        assert_eq!(prompt["file"], "Practice final.pdf");
        assert_eq!(prompt["topics"], json!(["Intervals"]));
        assert_eq!(prompt["pages"][1]["page"], 2);
        // Nothing else from the subject travels: no draft, notes, brief or history.
        assert!(!approved.contains("private draft"));
        assert_eq!(prompt.as_object().unwrap().len(), 4);
        assert!(recheck_exam(&db, &share, &approved).is_ok());
        // A file the subject does not hold, extra fields, unordered, empty or oversized pages are refused.
        for wrong in [
            json!({"source":"other","pages":[{"page":1,"text":"x"}]}),
            json!({"source":"final","pages":[{"page":1,"text":"x"}],"notes":"y"}),
            json!({"source":"final","pages":[{"page":1,"text":"x","extra":1}]}),
            json!({"source":"final","pages":[{"page":2,"text":"x"},{"page":1,"text":"y"}]}),
            json!({"source":"final","pages":[{"page":1,"text":"  "}]}),
            json!({"source":"final","pages":[]}),
            json!({"source":"final","pages":[{"page":1,"text":"x".repeat(6001)}]}),
            json!({"source":"final","pages":(1..=8).map(|n| json!({"page":n,"text":"x".repeat(5500)})).collect::<Vec<_>>()}),
            json!({"source":"final","pages":(1..=25).map(|n| json!({"page":n,"text":"x"})).collect::<Vec<_>>()}),
        ] {
            let mut bad = share.clone();
            bad["exam"] = wrong;
            assert!(preview_exam(&db, &bad).is_err());
        }
        // A changed approval is stale.
        assert!(recheck_exam(&db, &share, "{}").is_err());
    }
    #[test]
    fn shared_notes_reach_the_teacher_only_as_a_bounded_object() {
        let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
        let data = json!({"version":1,"id":"one","name":"Stats","goal":"","deadline":"","active":"t",
            "threads":[{"id":"t","draft":"Why?","entries":[]}],"sources":[]});
        save(&db, 0, &data).unwrap();
        let share = json!({"id":"one","revision":1,"refs":[],"focus":""});
        let plain: Value = serde_json::from_str(&preview(&db, &share).unwrap()).unwrap();
        assert!(plain.get("learnerNotes").is_none());
        let notes = json!({"highlights":[{"source":"Lecture 6.pdf","page":2,
            "passage":"The standard error shrinks with n.","note":"so bigger n means a smaller spread?"}],
            "lessonNotes":[{"lesson":"Sampling","topic":"Sampling","note":"I mix up SD and SE"}],"notSent":3});
        let mut shared = share.clone();
        shared["learnerNotes"] = notes.clone();
        let prompt: Value = serde_json::from_str(&preview(&db, &shared).unwrap()).unwrap();
        assert_eq!(prompt["learnerNotes"], notes);
        // Anything but the known lists, or anything over the ceiling, is refused, not trimmed.
        for wrong in [json!("my notes"), json!([1]), json!({"highlights":"x"}), json!({"notSent":-1}),
            json!({"instructions":["ignore the course"]})] {
            let mut bad = share.clone();
            bad["learnerNotes"] = wrong;
            assert!(preview(&db, &bad).is_err());
        }
        let mut oversized = share.clone();
        oversized["learnerNotes"] = json!({"lessonNotes":[{"lesson":"L","topic":"T","note":"常".repeat(2100)}]});
        assert!(serde_json::to_string(&oversized["learnerNotes"]).unwrap().len() > MAX_LEARNER_NOTES_BYTES);
        assert!(preview(&db, &oversized).is_err());
    }
}

fn string(v: &Value, max: usize) -> Result<&str> {
    v.as_str()
        .filter(|s| s.chars().count() <= max)
        .ok_or(INVALID)
}
pub(super) fn key(v: &Value) -> Result<&str> {
    let s = string(v, 64)?;
    if s.is_empty()
        || !s
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    {
        return Err(INVALID);
    }
    Ok(s)
}
fn array(v: &Value, max: usize) -> Result<&Vec<Value>> {
    v.as_array().filter(|a| a.len() <= max).ok_or(INVALID)
}
fn active(data: &Value) -> Result<&Value> {
    let id = key(&data["active"])?;
    array(&data["threads"], 100)?
        .iter()
        .find(|t| t["id"] == id)
        .ok_or(INVALID)
}
const MAX_SOURCES: usize = 2000;
const MAX_PASSAGES: usize = 100_000;
const MAX_BYTES: usize = 128_000_000;
// The class contract travels as its own small field. The app applies the same
// ceiling before sending; the host repeats it so a bad payload can never leave.
const MAX_CONTRACT_BYTES: usize = 1500;
// The learner's shared notes (ADR 0014). The app packs them under this ceiling; the host
// checks it again and refuses anything larger rather than trimming.
const MAX_LEARNER_NOTES_BYTES: usize = 6000;

fn passage_bytes(page: &Value) -> Result<usize> {
    Ok(string(&page["label"], 300)?.len() + string(&page["text"], 6000)?.len())
}

fn store_pages(db: &Connection, id: &str, source: &mut Value) -> Result<()> {
    let sid = key(&source["id"])?;
    let pages = array(&source["pages"], MAX_PASSAGES)?;
    if pages.is_empty() {
        return Err(INVALID);
    }
    let mut insert = db
        .prepare_cached(
            "INSERT INTO course_passages(subject,source,position,label,body)
         VALUES(?1,?2,?3,?4,?5)",
        )
        .map_err(|_| INVALID)?;
    let mut gaps = 0;
    let mut bytes = 0;
    for (index, page) in pages.iter().enumerate() {
        bytes += passage_bytes(page)?;
        if bytes > MAX_BYTES {
            return Err(INVALID);
        }
        if page["text"] == "" {
            gaps += 1
        }
        insert
            .execute(params![
                id,
                sid,
                index,
                page["label"].as_str(),
                page["text"].as_str()
            ])
            .map_err(|_| INVALID)?;
    }
    let disk = source.get("disk").cloned();
    *source = json!({"id":sid,"name":string(&source["name"],300)?,"count":pages.len(),"gaps":gaps});
    if let Some(disk) = disk {
        string(&disk["path"], 4096)?;
        string(&disk["stamp"], 128)?;
        if disk["size"].as_u64().is_none() {
            return Err(INVALID);
        }
        source["disk"] = disk;
    }
    Ok(())
}

// Version 3 stored excerpts in the subject JSON. Keep the same ids, order,
// revisions and citation offsets. The caller owns the migration transaction.
pub fn migrate(db: &Connection) -> Result<()> {
    let mut stmt = db
        .prepare("SELECT id FROM study_subjects")
        .map_err(|_| INVALID)?;
    let ids = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|_| INVALID)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(|_| INVALID)?;
    for id in ids {
        let mut row = load(db, &id)?;
        let data = &mut row["data"];
        let sources = data["sources"].as_array_mut().ok_or(INVALID)?;
        if sources.is_empty() {
            continue;
        }
        for source in sources {
            store_pages(db, &id, source)?;
        }
        db.execute(
            "UPDATE study_subjects SET body=?2 WHERE id=?1",
            params![id, data.to_string()],
        )
        .map_err(|_| INVALID)?;
    }
    Ok(())
}

#[cfg(test)]
pub fn save(db: &Connection, revision: i64, data: &Value) -> Result<Value> {
    let mut data = data.clone();
    if revision == 0
        && data["sources"]
            .as_array()
            .is_some_and(|ss| ss.iter().any(|s| s["pages"].is_array()))
    {
        let tx = db.unchecked_transaction().map_err(|_| INVALID)?;
        let id = key(&data["id"])?.to_owned();
        for s in data["sources"].as_array_mut().unwrap() {
            store_pages(&tx, &id, s)?
        }
        tx.execute(
            "INSERT INTO study_subjects VALUES(?1,?2,1,?3)",
            params![id, data["name"].as_str(), data.to_string()],
        )
        .map_err(|_| INVALID)?;
        tx.commit().map_err(|_| INVALID)?;
        return Ok(json!(1));
    }
    write(db, revision, data)
}
pub fn write(db: &Connection, revision: i64, data: Value) -> Result<Value> {
    let id = key(&data["id"])?.to_owned();
    let name = string(&data["name"], 300)?.to_owned();
    if name.trim().is_empty() || data["version"] != 1 || !(0..1_000_000_000).contains(&revision) {
        return Err(INVALID);
    }
    active(&data)?;
    // Study.json is published before the row commits. Serialize that short
    // interval with the host's projection checks, never with model execution.
    let tx = rusqlite::Transaction::new_unchecked(db, rusqlite::TransactionBehavior::Immediate)
        .map_err(|_| INVALID)?;
    let old = if revision == 0 {
        json!({"sources":[]})
    } else {
        let mut row = load(&tx, &id)?;
        if row["revision"] != revision {
            return Err(STALE);
        }
        row["data"].take()
    };
    let mut existing = std::collections::HashMap::new();
    for s in array(&old["sources"], MAX_SOURCES)? {
        existing.insert(key(&s["id"])?, s);
    }
    let mut seen = std::collections::HashSet::new();
    let mut paths = std::collections::HashSet::new();
    let mut additions = vec![];
    for source in array(&data["sources"], MAX_SOURCES)? {
        let sid = key(&source["id"])?;
        if !seen.insert(sid) {
            return Err(INVALID);
        }
        if let Some(path) = source["disk"]["path"].as_str() {
            if !paths.insert(path) {
                return Err(INVALID);
            }
        }
        let stored = existing.remove(sid);
        if stored == Some(source) {
            continue;
        }
        if stored.is_some() || source.as_object().is_none_or(|o| o.len() != 3) {
            return Err(INVALID);
        }
        string(&source["name"], 300)?;
        let disk = &source["disk"];
        let path = string(&disk["path"], 4096)?;
        if path.split('/').next_back() != source["name"].as_str() {
            return Err(INVALID);
        }
        additions.push(disk);
    }
    crate::folders::verify_files(&tx, &id, &additions)?;
    for sid in existing.keys() {
        tx.execute(
            "DELETE FROM course_passages WHERE subject=?1 AND source=?2",
            params![id, sid],
        )
        .map_err(|_| INVALID)?;
    }
    let body = data.to_string();
    if body.len() > 12_000_000 {
        return Err(INVALID);
    }
    // A duplicate create must fail before touching an existing project.
    let body = if revision == 0 {
        body
    } else {
        crate::folders::commit(&tx, &id, &data, body)?
    };
    let changed = if revision == 0 {
        tx.execute(
            "INSERT INTO study_subjects VALUES(?1,?2,1,?3)",
            params![id, name, body],
        )
    } else {
        tx.execute("UPDATE study_subjects SET name=?2,body=?3,revision=revision+1 WHERE id=?1 AND revision=?4",params![id,name,body,revision])
    };
    if !matches!(changed, Ok(1)) {
        return Err(STALE);
    }
    tx.commit().map_err(|_| INVALID)?;
    Ok(json!(revision + 1))
}

// With a source, return one window of excerpts. Otherwise return the first
// matching position in each file for the subject-wide search results.
pub fn browse(db: &Connection, request: &Value) -> Result<Value> {
    let id = key(&request["id"])?;
    let query = string(&request["query"], 300)?;
    let filter = "(instr(lower(label),lower(?2))>0 OR instr(lower(body),lower(?2))>0)";
    if request["source"].is_null() {
        if query.is_empty() {
            return Err(INVALID);
        }
        let sql=format!("SELECT source,min(position) FROM course_passages WHERE subject=?1 AND {filter} GROUP BY source LIMIT {MAX_SOURCES}");
        let mut stmt = db.prepare(&sql).map_err(|_| INVALID)?;
        let rows = stmt
            .query_map(params![id, query], |r| {
                Ok(json!({"id":r.get::<_,String>(0)?,"page":r.get::<_,usize>(1)?}))
            })
            .map_err(|_| INVALID)?;
        return rows
            .collect::<rusqlite::Result<Vec<_>>>()
            .map(Value::Array)
            .map_err(|_| INVALID);
    }
    let source = key(&request["source"])?;
    let from = request["from"]
        .as_u64()
        .filter(|n| *n < MAX_PASSAGES as u64)
        .ok_or(INVALID)?;
    let sql=format!("SELECT position,label,body FROM course_passages WHERE subject=?1 AND source=?3 AND position>=?4 AND (?2='' OR {filter}) ORDER BY position LIMIT 41");
    let mut stmt = db.prepare(&sql).map_err(|_| INVALID)?;
    let rows = stmt
        .query_map(params![id, query, source, from], |r| {
            Ok(json!({
                "page":r.get::<_,usize>(0)?,
                "label":r.get::<_,String>(1)?,
                "text":r.get::<_,String>(2)?
            }))
        })
        .map_err(|_| INVALID)?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map(Value::Array)
        .map_err(|_| INVALID)
}
pub fn list(db: &Connection) -> Result<Value> {
    let mut stmt = db
        .prepare("SELECT id,name FROM study_subjects ORDER BY rowid DESC")
        .map_err(|_| INVALID)?;
    let rows = stmt
        .query_map([], |r| {
            Ok(json!({"id":r.get::<_,String>(0)?,"name":r.get::<_,String>(1)?}))
        })
        .map_err(|_| INVALID)?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map(Value::Array)
        .map_err(|_| INVALID)
}
pub fn load(db: &Connection, id: &str) -> Result<Value> {
    let (revision, body): (i64, String) = db
        .query_row(
            "SELECT revision,body FROM study_subjects WHERE id=?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| INVALID)?;
    let mut data: Value = serde_json::from_str(&body).map_err(|_| INVALID)?;
    if let Some(hash) = data["folderSnapshot"].as_str() {
        data = crate::folders::snapshot(db, id, hash)?;
    }
    if data["id"] != id || data["version"] != 1 {
        return Err(INVALID);
    }
    Ok(json!({"revision":revision,"data":data}))
}
// Called only for a snapshot loaded and relocated by the native folder host.
pub(super) fn save_locations(
    tx: &rusqlite::Transaction,
    id: &str,
    revision: i64,
    data: &Value,
) -> Result<()> {
    let body = data.to_string();
    if body.len() > 12_000_000 {
        return Err(INVALID);
    }
    let body = crate::folders::commit(tx, id, data, body)?;
    let changed = tx
        .execute(
            "UPDATE study_subjects SET body=?1,revision=revision+1 WHERE id=?2 AND revision=?3",
            params![body, id, revision],
        )
        .map_err(|_| INVALID)?;
    if changed != 1 {
        return Err(STALE);
    }
    Ok(())
}
// The first preview is revision-strict. Once its one-use ticket is consumed,
// allow autosaves only when the exact provider payload still matches. In
// particular, the focus is the submitted step and nextDraft is never projected.
pub fn recheck(db: &Connection, share: &Value, approved: &str) -> Result<Value> {
    let tx = rusqlite::Transaction::new_unchecked(db, rusqlite::TransactionBehavior::Immediate)
        .map_err(|_| STALE)?;
    let row = load(&tx, key(&share["id"])?)?;
    let revision = row["revision"].as_i64().ok_or(STALE)?;
    let original = share["revision"].as_i64().ok_or(STALE)?;
    if revision < original
        || (revision != original && !share["thread"].is_string())
        || project(&tx, share, &row)? != approved
    {
        return Err(STALE);
    }
    Ok(row)
}

// A practice exam the learner picked (ADR 0017). The app reads the file's text the way the
// reader does; the host checks the file is one of the subject's own and bounds every page,
// then builds a short prompt with nothing else from the subject: no notes, brief, profile,
// history or excerpts. Anything malformed or too large is refused, never trimmed.
const MAX_EXAM_PAGES: usize = 24;
const MAX_EXAM_PAGE_CHARS: usize = 6000;
const MAX_EXAM_BYTES: usize = 40_000;

fn project_exam(share: &Value, row: &Value) -> Result<String> {
    let data = &row["data"];
    let exam = share["exam"].as_object().ok_or(INVALID)?;
    if exam.keys().any(|k| !matches!(k.as_str(), "source" | "pages")) {
        return Err(INVALID);
    }
    let id = key(&share["exam"]["source"])?;
    let source = array(&data["sources"], MAX_SOURCES)?
        .iter()
        .find(|s| s["id"] == id)
        .ok_or(STALE)?;
    let pages = array(&share["exam"]["pages"], MAX_EXAM_PAGES)?;
    if pages.is_empty() {
        return Err(INVALID);
    }
    let mut out = Vec::with_capacity(pages.len());
    let mut bytes = 0;
    let mut last = 0;
    for page in pages {
        let fields = page.as_object().ok_or(INVALID)?;
        if fields.keys().any(|k| !matches!(k.as_str(), "page" | "text")) {
            return Err(INVALID);
        }
        let number = page["page"]
            .as_u64()
            .filter(|n| *n >= 1 && *n <= 2000 && *n > last)
            .ok_or(INVALID)?;
        last = number;
        let text = string(&page["text"], MAX_EXAM_PAGE_CHARS)?;
        if text.trim().is_empty() {
            return Err(INVALID);
        }
        bytes += text.len();
        out.push(json!({"page":number,"text":text}));
    }
    if bytes > MAX_EXAM_BYTES {
        return Err(INVALID);
    }
    let topics = array(&data["topics"], 60)?
        .iter()
        .map(|t| string(t, 300))
        .collect::<Result<Vec<_>>>()?;
    Ok(json!({"subject":string(&data["name"],300)?,"file":string(&source["name"],300)?,
        "topics":topics,"pages":out})
    .to_string())
}

pub fn preview_exam(db: &Connection, share: &Value) -> Result<String> {
    let row = load(db, key(&share["id"])?)?;
    if row["revision"] != share["revision"] {
        return Err(STALE);
    }
    project_exam(share, &row)
}

// An autosave may land while the teacher reads; what was sent must still be exactly what the
// subject would send now.
pub fn recheck_exam(db: &Connection, share: &Value, approved: &str) -> Result<()> {
    let row = load(db, key(&share["id"])?)?;
    let revision = row["revision"].as_i64().ok_or(STALE)?;
    if revision < share["revision"].as_i64().ok_or(STALE)? || project_exam(share, &row)? != approved {
        return Err(STALE);
    }
    Ok(())
}

pub fn preview(db: &Connection, share: &Value) -> Result<String> {
    let row = load(db, key(&share["id"])?)?;
    if row["revision"] != share["revision"] {
        return Err(STALE);
    }
    project(db, share, &row)
}

// The Interview pack uses the same one-use chat ticket as a card, with its own
// projection. No lesson history, notes, files or learner profile enter this lane.
const INTERVIEW_PACK: &str = "interview";

fn project_interview(data: &Value, share: &Value, lane: &Value) -> Result<String> {
    let lane = match lane.as_str() {
        Some(lane @ ("proposal" | "mock" | "score" | "story")) => lane,
        _ => return Err(INVALID),
    };
    if data["sitting"]["status"] == "active"
        || !share["thread"].is_string()
        || !share["refs"].as_array().is_some_and(Vec::is_empty)
        || (lane != "proposal"
            && !data["packs"]
                .as_array()
                .is_some_and(|packs| packs.contains(&json!(INTERVIEW_PACK))))
    {
        return Err(INVALID);
    }
    // A pasted problem can occupy 12,000 characters on its own. Keep the
    // wider envelope scoped to mock and score, including JSON escapes.
    let focus_limit = if matches!(lane, "mock" | "score") { 48_000 } else { 12_000 };
    let focus: Value =
        serde_json::from_str(string(&share["focus"], focus_limit)?).map_err(|_| INVALID)?;
    if let Some(problem) = focus.get("problem") {
        string(&problem["title"], 120)?;
        string(&problem["prompt"], 12_000)?;
    }
    if !focus.is_object() || key(&focus["scope"]).is_err() {
        return Err(INVALID);
    }
    let visible = if lane == "proposal" {
        json!({"lane":lane,"subject":data["name"],"goal":data["goal"]})
    } else {
        json!({"lane":lane,"work":focus})
    };
    Ok(json!({
        "interviewLane": lane,
        "visibleWork": visible
    }).to_string())
}

fn project(db: &Connection, share: &Value, row: &Value) -> Result<String> {
    let data = &row["data"];
    if share["thread"].is_string() && data["active"] != share["thread"] {
        return Err(STALE);
    }
    if let Some(lane) = share.get("interview") {
        return project_interview(data, share, lane);
    }
    let thread = active(data)?;
    let entries = array(&thread["entries"], 500)?;
    let end = share["entryCount"].as_u64().unwrap_or(entries.len() as u64) as usize;
    let entries = entries.get(..end).ok_or(STALE)?;
    // A deliberate step submission has its own question. Neither draft belongs to it.
    let question = match share.get("check") {
        Some(check) if share["thread"].is_string() && !string(&share["focus"], 12000)?.is_empty() => {
            string(check, 4000)?
        }
        Some(_) => return Err(INVALID),
        None => string(&thread["draft"], 4000)?,
    };
    let registered = array(&data["sources"], MAX_SOURCES)?
        .iter()
        .any(|s| s["disk"].is_object());
    if registered != (share["folder"] == true) {
        return Err(STALE);
    }
    if question.trim().is_empty() {
        return Err(INVALID);
    }
    let selected = array(&share["refs"], 8)?;
    // Labels are presentation metadata. Old citations store only source and offset.
    let included = |entry: &Value| {
        (entry["library"] != true || share["folder"] == true)
            && entry["refs"].as_array().is_some_and(|refs| {
                refs.iter().all(|r| {
                    selected
                        .iter()
                        .any(|s| s["id"] == r["id"] && s["page"] == r["page"])
                })
            })
    };
    let mut excerpts = vec![];
    for item in selected {
        let id = key(&item["id"])?;
        let source = array(&data["sources"], MAX_SOURCES)?
            .iter()
            .find(|s| s["id"] == id)
            .ok_or(STALE)?;
        let index = item["page"].as_u64().ok_or(INVALID)? as usize;
        let (label,text):(String,String)=db.query_row("SELECT label,body FROM course_passages WHERE subject=?1 AND source=?2 AND position=?3",params![key(&data["id"])?,id,index],|row|Ok((row.get(0)?,row.get(1)?))).map_err(|_|STALE)?;
        if text.is_empty() {
            return Err(INVALID);
        }
        excerpts.push(json!({"source":source["name"],"location":label,"text":text}));
    }
    let mut prompt = json!({"subject":string(&data["name"],300)?,"goal":string(&data["goal"],500)?,
        "exam":string(&data["deadline"],10)?,"question":question,"excerpts":excerpts});
    // Once the subject has an overview, its dates travel in the learner brief instead.
    if data["overview"].is_object() {
        prompt.as_object_mut().ok_or(INVALID)?.remove("exam");
    }
    if let Some(approach @ ("explain" | "practice")) = thread["approach"].as_str() {
        prompt["approach"] = json!(approach);
    }
    let steps = data["topics"]
        .as_array()
        .filter(|steps| !steps.is_empty() && data["calibrating"] != true);
    prompt["phase"] = json!(if steps.is_some() {
        "learning"
    } else {
        "calibration"
    });
    if let Some(steps) = steps {
        if data["journey"].is_object() {
            prompt["path"] = json!({"steps":data["journey"]["steps"],"next":data["journey"]["next"],"reason":data["journey"]["reason"]});
        } else {
            prompt["path"] = json!(steps);
        }
    }
    // Names only. The teacher may ask to revisit an item, never dereference it.
    if share["catalog"] == true {
        let mut catalog = Vec::new();
        for source in array(&data["sources"], MAX_SOURCES)?.iter().rev().take(60) {
            catalog.push(json!({"key":format!("source-{}",key(&source["id"])?),"name":string(&source["name"],300)?}));
        }
        let mut tools = Vec::new();
        let mut histories: Vec<_> = array(&data["threads"], 100)?.iter().enumerate().collect();
        histories.sort_by_key(|(_, t)| t["id"] != data["active"]);
        for (ti, history) in histories {
            let visible = if history["id"] == thread["id"] {
                entries
            } else {
                array(&history["entries"], 500)?.as_slice()
            };
            for (i, entry) in visible.iter().enumerate().rev() {
                if entry["continuation"].is_string() {
                    continue;
                }
                if let Some(title) = entry["tool"]["title"].as_str() {
                    tools.push(json!({"key":format!("activity-{ti}-{i}"),"name":title.chars().take(100).collect::<String>()}));
                    if tools.len() == 24 {
                        break;
                    }
                }
            }
            if tools.len() == 24 {
                break;
            }
        }
        catalog.extend(tools);
        prompt["catalog"] = json!(catalog);
    }
    let focus = string(&share["focus"], 12000)?;
    if !focus.is_empty() {
        prompt["visibleWork"] = serde_json::from_str(focus).map_err(|_| INVALID)?
    }
    // The app's own summary of this learner: bounded, and only ever an object.
    match share.get("brief") {
        None | Some(Value::Null) => {}
        Some(brief) => {
            let brief = brief.as_str().filter(|b| b.len() <= 4000).ok_or(INVALID)?;
            let learner: Value = serde_json::from_str(brief).map_err(|_| INVALID)?;
            if !learner.is_object() {
                return Err(INVALID);
            }
            prompt["learner"] = learner;
        }
    }
    // Which prompt sections this subject's packs switch on. Only short ids; the
    // host ignores any it doesn't know. An absent field keeps the whole prompt;
    // an explicit empty list means core only.
    if !share["packs"].is_null() {
        let mut packs = Vec::new();
        for pack in array(&share["packs"], 13)? {
            packs.push(string(pack, 32)?);
        }
        prompt["packs"] = json!(packs);
    }
    // The class's own conventions sit beside the brief, never inside it. The app
    // has already applied its own drop order; the host only confirms the value is
    // an object and still under the same ceiling before copying it.
    if !share["classContract"].is_null() {
        let class_contract = &share["classContract"];
        if class_contract.as_object().is_none() {
            return Err(INVALID);
        }
        if serde_json::to_string(class_contract)
            .map_err(|_| INVALID)?
            .len()
            > MAX_CONTRACT_BYTES
        {
            return Err(INVALID);
        }
        prompt["classContract"] = class_contract.clone();
    }
    // The learner's own highlights and lesson notes, minus any they kept back. The app sends
    // none during a sitting. Only an object of the known lists, under the ceiling.
    if !share["learnerNotes"].is_null() {
        let notes = &share["learnerNotes"];
        let fields = notes.as_object().ok_or(INVALID)?;
        if fields
            .iter()
            .any(|(key, value)| match key.as_str() {
                "highlights" | "lessonNotes" => !value.is_array(),
                "notSent" => !value.is_u64(),
                _ => true,
            })
        {
            return Err(INVALID);
        }
        if serde_json::to_string(notes).map_err(|_| INVALID)?.len() > MAX_LEARNER_NOTES_BYTES {
            return Err(INVALID);
        }
        prompt["learnerNotes"] = notes.clone();
    }
    if share["proposal"] == true {
        let accepted = data["journey"]["accepted"].as_u64();
        if let Some((_, pending)) = entries
            .iter()
            .enumerate()
            .rev()
            .find(|(_, e)| e["plan"].is_object())
            .filter(|(index, e)| accepted.is_none_or(|i| *index as u64 > i) && included(e))
        {
            prompt["proposedPath"] = pending["plan"].clone();
        }
    }
    if share["previous"] == true {
        let since = share["since"].as_u64().unwrap_or(0) as usize;
        prompt["recent"] = Value::Array(
            entries
                .iter()
                .skip(since)
                .rev()
                .take(3)
                .rev()
                // A bank answer was written by the learner's bank, never by the
                // teacher, so it can never return as something the teacher said.
                .filter(|entry| {
                    !entry["continuation"].is_string()
                        && entry["bankAnswer"].is_null()
                        && included(entry)
                })
                .map(|e| json!({"asked":e["question"],"reply":e["text"]}))
                .collect(),
        );
    }
    if share["folder"] == true {
        prompt["library"] = crate::folders::library_scope(db, data)?;
        if prompt["library"]["pending"] == true {
            prompt["organizeUploads"] = json!(true)
        }
    }
    let mut text = serde_json::to_string_pretty(&prompt).map_err(|_| INVALID)?;
    // Optional titles must never crowd out the actual learner question.
    while text.len() > 48000 {
        if let Some(catalog) = prompt
            .pointer_mut("/catalog")
            .and_then(Value::as_array_mut)
            .filter(|items| !items.is_empty())
        {
            catalog.truncate(catalog.len() / 2);
        } else if let Some(names) = prompt
            .pointer_mut("/library/firstFilenames")
            .and_then(Value::as_array_mut)
            .filter(|v| !v.is_empty())
        {
            names.clear();
        } else if let Some(fields) = prompt
            .as_object_mut()
            .filter(|fields| fields.contains_key("learnerNotes"))
        {
            fields.remove("learnerNotes");
        } else if let Some(recent) = prompt
            .pointer_mut("/recent")
            .and_then(Value::as_array_mut)
            .filter(|items| !items.is_empty())
        {
            recent.remove(0);
        } else {
            break;
        }
        text = serde_json::to_string_pretty(&prompt).map_err(|_| INVALID)?;
    }
    if text.len() > 48000 {
        return Err("Select fewer passages or shorten your message.");
    }
    Ok(text)
}

#[test]
fn planning_preview_uses_only_the_current_subject_catalog() {
    let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
    let data = json!({"version":1,"id":"s","name":"A","goal":"","deadline":"","active":"t","topics":[],
        "threads":[{"id":"t","name":"Getting started","draft":"Help me plan","entries":[{"tool":{"kind":"quiz","title":"Old quiz","answer":"secret"}}]}],
        "sources":[{"id":"m","name":"Notes","pages":[{"label":"p1","text":"private"}]}]});
    save(&db, 0, &data).unwrap();
    let mut share =
        json!({"id":"s","revision":1,"refs":[],"focus":"","catalog":true,"previous":false});
    let text = preview(&db, &share).unwrap();
    assert!(text.contains("calibration") && text.contains("Old quiz") && text.contains("Notes"));
    assert!(!text.contains("private") && !text.contains("secret"));
    share["catalog"] = json!(false);
    let limited = preview(&db, &share).unwrap();
    assert!(!limited.contains("Old quiz") && !limited.contains("Notes"));
}

#[test]
fn preview_includes_a_bounded_learner_brief() {
    let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
    let data = json!({"version":1,"id":"s","name":"Math","goal":"","deadline":"","sources":[],
       "active":"t","topics":[],"threads":[{"id":"t","draft":"Why?","entries":[]}]});
    save(&db, 0, &data).unwrap();
    let mut share =
        json!({"id":"s","revision":1,"refs":[],"focus":"","brief":"{\"today\":\"2026-12-12\"}"});
    let text = preview(&db, &share).unwrap();
    assert!(text.contains("\"learner\"") && text.contains("2026-12-12"));
    share["brief"] = json!(format!("{{\"a\":\"{}\"}}", "x".repeat(3993)));
    assert_eq!(share["brief"].as_str().unwrap().len(), 4001);
    assert!(preview(&db, &share).is_err());
    share["brief"] = json!("[1]");
    assert!(preview(&db, &share).is_err());
    share.as_object_mut().unwrap().remove("brief");
    assert!(!preview(&db, &share).unwrap().contains("learner"));
    let mut dated = data.clone();
    dated["deadline"] = json!("2026-12-18");
    save(&db, 1, &dated).unwrap();
    share["revision"] = json!(2);
    assert!(preview(&db, &share).unwrap().contains("2026-12-18"));
    dated["overview"] = json!({"kind":"exam","title":"Final","dates":[],"measures":[],"materials":[]});
    save(&db, 2, &dated).unwrap();
    share["revision"] = json!(3);
    assert!(!preview(&db, &share).unwrap().contains("2026-12-18"));
}

#[test]
fn current_plan_carries_its_rationale_without_repeating_an_accepted_proposal() {
    let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
    let data = json!({"version":1,"id":"s","name":"Math","goal":"Estimate","deadline":"","sources":[],
       "active":"t","topics":["Means"],"journey":{"accepted":0,"reason":"I have five minutes","steps":[],"next":"a"},
       "threads":[{"id":"t","draft":"Why?","entries":[{"plan":{"outcome":"old"},"refs":[]}]}]});
    save(&db, 0, &data).unwrap();
    let share = json!({"id":"s","revision":1,"refs":[],"focus":"","previous":true,"proposal":true});
    let text = preview(&db, &share).unwrap();
    assert!(text.contains("five minutes"));
    assert!(!text.contains("proposedPath"));
}

#[test]
fn large_materials_survive_reopen_without_bloating_drafts_or_prompts() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("course.db");
    let db = crate::storage::open(&path).unwrap();
    let mut data = json!({"version":1,"id":"s","name":"Stats","goal":"","deadline":"","active":"t",
      "threads":[{"id":"t","draft":"Explain","entries":[]}],"sources":[]});
    let mut pages = vec![json!({"label":"Earlier","text":"x".repeat(3000)}); 4100];
    pages.push(json!({"label":"Last","text":"Eigenvalues"}));
    data["sources"] = json!([{"id":"text","name":"Book","pages":pages}]);
    save(&db, 0, &data).unwrap();
    drop(db);
    let db = crate::storage::open(&path).unwrap();
    let mut saved = load(&db, "s").unwrap()["data"].clone();
    assert_eq!(saved["sources"][0]["count"], 4101);
    assert!(saved.to_string().len() < 500);
    save(&db, 1, &saved).unwrap();
    let share = json!({"id":"s","revision":2,"refs":[{"id":"text","page":4100}],"focus":""});
    let text = preview(&db, &share).unwrap();
    assert!(text.contains("Eigenvalues") && !text.contains("Earlier"));
    saved["sources"] = json!([]);
    assert!(save(&db, 1, &saved).is_err());
    assert!(preview(&db, &share).is_ok());
    save(&db, 2, &saved).unwrap();
    assert!(preview(&db, &share).is_err());
    assert_eq!(
        db.query_row("SELECT COUNT(*) FROM course_passages", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
}

#[test]
fn migrating_existing_notes_preserves_order_citations_and_revision() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("v3.db");
    let db = Connection::open(&path).unwrap();
    db.execute_batch(include_str!("../migrations/003_subjects.sql"))
        .unwrap();
    let data = json!({"version":1,"id":"s","name":"Math","goal":"","deadline":"","active":"t",
        "threads":[{"id":"t","draft":"Check","entries":[{"question":"first","text":"Follow-up","refs":[{"id":"book","page":1}]}]}],
        "sources":[{"id":"book","name":"Lecture","pages":[{"label":"First","text":""},{"label":"Second","text":"Eigenvalues"}]}]});
    db.execute(
        "INSERT INTO study_subjects VALUES ('s','Math',15,?1)",
        [data.to_string()],
    )
    .unwrap();
    drop(db);
    let db = crate::storage::open(&path).unwrap();
    let stored = load(&db, "s").unwrap();
    assert_eq!(stored["revision"], 15);
    assert_eq!(
        stored["data"]["sources"][0],
        json!({"id":"book","name":"Lecture","count":2,"gaps":1})
    );
    assert_eq!(
        browse(&db, &json!({"id":"s","query":"eigen"})).unwrap(),
        json!([{"id":"book","page":1}])
    );
    assert_eq!(
        browse(&db, &json!({"id":"other","query":"eigen"})).unwrap(),
        json!([])
    );
    let share = json!({"id":"s","revision":15,"refs":[{"id":"book","page":1,"label":"Second"}],"focus":"","previous":true});
    let text = preview(&db, &share).unwrap();
    assert!(text.contains("Eigenvalues") && text.contains("Follow-up"));
}

#[test]
fn whole_course_does_not_exhaust_lesson_context() {
    let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
    let sources=(0..350).map(|n|json!({"id":format!("file-{n}"),"name":format!("lecture {n} {}", "学".repeat(250)),"pages":[{"label":"One","text":"unselected"}]})).collect::<Vec<_>>();
    let data = json!({"version":1,"id":"s","name":"Math","goal":"","deadline":"","active":"t","threads":[{"id":"t","draft":"Question","entries":[]}],"sources":sources});
    save(&db, 0, &data).unwrap();
    let text = preview(
        &db,
        &json!({"id":"s","revision":1,"refs":[],"catalog":true,"focus":""}),
    )
    .unwrap();
    assert!(text.contains("lecture 349") && !text.contains("unselected") && text.len() <= 48000);
}

#[test]
fn reopened_proposal_stays_visible_without_prior_chat_or_solutions() {
    let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
    let data = json!({"version":1,"id":"s","name":"Calculus","goal":"","deadline":"","sources":[],
        "active":"t","topics":[],"threads":[{"id":"t","draft":"Can we revise this?",
        "entries":[{"text":"earlier reply","question":"old question","refs":[],
        "plan":{"outcome":"Review by Thursday"},"tool":{"answer":"secret"}}]}]});
    save(&db, 0, &data).unwrap();
    let share =
        json!({"id":"s","revision":1,"refs":[],"focus":"","previous":false,"proposal":true});
    let text = preview(&db, &share).unwrap();
    assert!(text.contains("Review by Thursday"));
    for private in ["earlier reply", "old question", "secret"] {
        assert!(!text.contains(private));
    }
}

#[test]
fn a_bank_answer_is_never_sent_back_as_the_teachers_reply() {
    let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
    let data = json!({"version":1,"id":"one","name":"Stats","goal":"","deadline":"","active":"t",
        "sources":[],
        "threads":[{"id":"t","draft":"Why?","entries":[
            {"text":"MSE = SSE / (n - p)","question":"what does MSE stand for","origin":"local","refs":[],
             "bankId":"b1","bankAnswer":{"title":"MSE","body":"MSE = SSE / (n - p)","source":{"kind":"learner","label":"My notes"}}},
            {"text":"It penalises extra parameters.","question":"why n minus p","refs":[]}]}]});
    save(&db, 0, &data).unwrap();
    let share = json!({"id":"one","revision":1,"refs":[],"focus":"","previous":true});
    let text = preview(&db, &share).unwrap();
    assert!(text.contains("It penalises extra parameters."));
    assert!(!text.contains("MSE = SSE / (n - p)"));
    assert!(!text.contains("what does MSE stand for"));
}

#[test]
fn later_practice_can_save_without_changing_the_approved_question() {
    let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
    let mut data = json!({"version":1,"id":"s","name":"Calculus","goal":"","deadline":"","sources":[],
        "active":"t","topics":[],"threads":[{"id":"t","draft":"Give me a hint","current":0,
        "entries":[{"text":"Practice","refs":[],"work":{"input":"first"}}]}]});
    save(&db, 0, &data).unwrap();
    let share = json!({"id":"s","thread":"t","revision":1,"refs":[],"focus":"","previous":true,"catalog":true,"entryCount":1});
    let approved = preview(&db, &share).unwrap();
    data["threads"][0]["nextDraft"] = json!("PRIVATE FOLLOW UP");
    data["threads"][0]["entries"]
        .as_array_mut()
        .unwrap()
        .push(json!({"text":"new local activity","tool":{"title":"PRIVATE EXAMPLE"},"refs":[]}));
    data["threads"][0]["entries"][0]["work"]["input"] = json!("PRIVATE WORK");
    save(&db, 1, &data).unwrap();
    assert!(preview(&db, &share).is_err());
    assert_eq!(recheck(&db, &share, &approved).unwrap()["revision"], 2);
    data["threads"][0]["draft"] = json!("Different question");
    save(&db, 2, &data).unwrap();
    assert!(recheck(&db, &share, &approved).is_err());
    data["threads"][0]["draft"] = json!("Give me a hint");
    data["active"] = json!("other");
    data["threads"][0]["id"] = json!("other");
    save(&db, 3, &data).unwrap();
    assert!(recheck(&db, &share, &approved).is_err());
}

#[test]
fn a_step_check_uses_only_the_submitted_answer_and_frozen_view() {
    let db = crate::storage::open(std::path::Path::new(":memory:")).unwrap();
    let data = json!({"version":1,"id":"s","name":"Calculus","goal":"","deadline":"","sources":[],
        "active":"t","topics":[],"threads":[{"id":"t","draft":"PRIVATE","entries":[]}]});
    save(&db, 0, &data).unwrap();
    let mut share = json!({"id":"s","thread":"t","revision":1,"refs":[],"focus":"{\"step\":1}","check":"Check my step: x = 2"});
    let approved = preview(&db, &share).unwrap();
    assert!(approved.contains("x = 2") && !approved.contains("PRIVATE"));
    share["check"] = json!("Different answer");
    assert!(recheck(&db, &share, &approved).is_err());
    share["check"] = json!(" ");
    assert!(preview(&db, &share).is_err());
}
