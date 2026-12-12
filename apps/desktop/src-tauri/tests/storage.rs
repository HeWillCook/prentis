use manywise::storage::{load, open, save};
use rusqlite::Connection;
use serde_json::{json, Value};

fn draft() -> Value {
    serde_json::from_str(include_str!(
        "../../../../tests/fixtures/storage/interrupted.json"
    ))
    .unwrap()
}

#[test]
fn retry_after_crash() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("study.db");
    let mut state = draft();
    assert_eq!(save(&mut open(&path).unwrap(), 0, &state).unwrap(), 1);
    let mut db = open(&path).unwrap();
    assert_eq!(load(&db).unwrap()["draft"], state);
    assert_eq!(save(&mut db, 0, &state).unwrap(), 1);
    state["lesson"].as_object_mut().unwrap().remove("retry");
    state["lesson"]["submissions"][0]["assessment"] = json!({
        "type":"assess", "version":1,"competencyId":"missed-wakeup","attemptId":"attempt-1","requestId":"request-2","finding":"construct-counterexample","rationale":"Reason","nextPrompt":"Try again"
    });
    assert_eq!(save(&mut db, 1, &state).unwrap(), 2);
    assert_eq!(save(&mut db, 1, &state).unwrap(), 2);
    for table in ["submissions", "assessments"] {
        let count: i64 = db
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(count, 1);
    }
    state["lesson"]["submissions"][0]["assessment"]["rationale"] = json!("Changed");
    assert!(save(&mut db, 2, &state).is_err());
    state["lesson"]["submissions"][0]["correct"] = json!(false);
    assert!(save(&mut db, 2, &state).is_err());
    assert_eq!(load(&db).unwrap()["revision"], 2);
}

#[test]
fn documents_commit_with_their_topic_and_are_loaded_on_demand() {
    use manywise::storage::{load_pdf, save_with_pdfs};
    let dir = tempfile::tempdir().unwrap();
    let mut db = open(&dir.path().join("study.db")).unwrap();
    let mut state = draft();
    state["artifacts"] = json!([
        {"id":"notes","version":1,"at":3,"activityId":"first-trace","kind":"note","title":"Note","body":"Example"},
        {"id":"paper","version":1,"at":4,"activityId":"photo-export","kind":"pdf","title":"Handout"}
    ]);
    assert!(save(&mut db, 0, &state).is_err());
    assert!(save_with_pdfs(&mut db, 0, &state, &json!({"paper":"AAAA"})).is_err());
    assert!(load_pdf(&db, "paper").is_err());
    let data = "JVBERi0xLjQKJSVFT0Y=";
    let files = json!({"paper":data});
    save_with_pdfs(&mut db, 0, &state, &files).unwrap();
    assert_eq!(load(&db).unwrap()["draft"], state);
    assert_eq!(load_pdf(&db, "paper").unwrap(), data);
    assert!(load_pdf(&db, "notes").is_err());
    assert!(load_pdf(&db, "../paper").is_err());
    assert!(save_with_pdfs(&mut db, 1, &state, &json!({"unknown":data})).is_err());
    save(&mut db, 1, &state).unwrap();
    state["artifacts"][0]["kind"] = json!("script");
    assert!(save(&mut db, 2, &state).is_err());
}

#[test]
fn saved_timelines_are_scoped_and_versioned() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = open(&dir.path().join("study.db")).unwrap();
    let mut state = draft();
    state["artifacts"] = json!([{
        "version":1,"id":"copy-1","activityId":"first-trace","at":1,
        "order":["read","set","register","signal","wait"],"buffered":true
    }]);
    save(&mut db, 0, &state).unwrap();
    assert_eq!(load(&db).unwrap()["draft"], state);
    for (field, value) in [
        ("activityId", json!("unknown")),
        ("activityId", json!("photo-export")),
        ("version", json!(2)),
        ("order", json!(["wait"])),
    ] {
        let mut invalid = state.clone();
        invalid["artifacts"][0][field] = value;
        assert!(save(&mut db, 1, &invalid).is_err());
    }
}

#[test]
fn reject_stale_and_foreign_work() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = open(&dir.path().join("study.db")).unwrap();
    let foreign = serde_json::from_str(include_str!(
        "../../../../tests/fixtures/storage/foreign.json"
    ))
    .unwrap();
    assert!(save(&mut db, 0, &foreign).is_err());
    let mut state = draft();
    state["lesson"]["retry"]["subjectId"] = json!("another");
    assert!(save(&mut db, 0, &state).is_err());
    state = draft();
    state["lesson"]["retry"]["checkpoint"]["activityId"] = json!("photo-export");
    assert!(save(&mut db, 0, &state).is_err());
    save(&mut db, 0, &draft()).unwrap();
    assert!(save(&mut db, 9, &draft()).is_err());
    state = draft();
    state["drafts"]["wake"] = json!("old");
    assert!(save(&mut db, 0, &state).is_err());
    state["lesson"]["submissions"] = json!([]);
    assert!(save(&mut db, 1, &state).is_err());
}

#[test]
fn migration_is_atomic_and_newer_versions_are_untouched() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("study.db");
    let db = Connection::open(&path).unwrap();
    db.execute_batch(
        "CREATE TABLE assessments(marker TEXT); INSERT INTO assessments VALUES('keep')",
    )
    .unwrap();
    assert!(open(&path).is_err());
    assert!(db.prepare("SELECT * FROM subjects").is_err());
    db.execute_batch("PRAGMA user_version=99").unwrap();
    assert!(open(&path).is_err());
    assert_eq!(
        db.query_row("SELECT marker FROM assessments", [], |row| row
            .get::<_, String>(0))
            .unwrap(),
        "keep"
    );
}
