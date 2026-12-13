use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde_json::{json, Value};
use std::path::Path;

type Result<T> = rusqlite::Result<T>;
const INVALID: rusqlite::Error = rusqlite::Error::InvalidQuery;

pub fn open(path: &Path) -> Result<Connection> {
    let mut db = Connection::open(path)?;
    db.execute_batch("PRAGMA foreign_keys=ON")?;
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let version = tx.query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))?;
    if !(0..=6).contains(&version) {
        return Err(INVALID);
    }
    if version == 0 {
        tx.execute_batch(include_str!("../migrations/001_initial.sql"))?;
    }
    if version < 2 {
        tx.execute_batch(include_str!("../migrations/002_documents.sql"))?;
    }
    if version < 3 {
        tx.execute_batch(include_str!("../migrations/003_subjects.sql"))?;
    }
    if version < 4 {
        tx.execute_batch(include_str!("../migrations/004_course_passages.sql"))?;
        crate::subjects::migrate(&tx).map_err(|_| INVALID)?;
    }
    if version < 5 {
        tx.execute_batch(include_str!("../migrations/005_folders.sql"))?;
    }
    if version < 6 {
        tx.execute_batch(include_str!("../migrations/006_profile.sql"))?;
    }
    tx.commit()?;
    Ok(db)
}

// How this learner learns, shared across subjects. Never course content.
pub fn load_profile(db: &Connection) -> Result<Value> {
    let body: Option<String> = db
        .query_row("SELECT body FROM learner_profile WHERE id=1", [], |row| {
            row.get(0)
        })
        .optional()?;
    match body {
        Some(body) => serde_json::from_str(&body).map_err(|_| INVALID),
        None => Ok(json!({"version":1,"notes":[]})),
    }
}

fn profile_note(note: &Value) -> bool {
    let Some(fields) = note.as_object() else {
        return false;
    };
    let short = |v: &Value, max: usize| {
        v.as_str()
            .is_some_and(|s| !s.trim().is_empty() && s.chars().count() <= max)
    };
    fields
        .keys()
        .all(|k| matches!(k.as_str(), "id" | "text" | "kind" | "basis" | "updated"))
        && short(&note["id"], 64)
        && short(&note["text"], 160)
        && note["text"]
            .as_str()
            .is_some_and(|t| !t.contains(['$', '\\']))
        && matches!(note["kind"].as_str(), Some("said" | "observed"))
        && (note["basis"].is_null() && !fields.contains_key("basis") || short(&note["basis"], 60))
        && note["updated"].is_u64()
}

pub fn save_profile(db: &Connection, profile: &Value) -> Result<()> {
    let valid = profile.as_object().is_some_and(|o| o.len() == 2)
        && profile["version"] == 1
        && profile["notes"]
            .as_array()
            .is_some_and(|notes| notes.len() <= 24 && notes.iter().all(profile_note));
    if !valid {
        return Err(INVALID);
    }
    db.execute(
        "INSERT INTO learner_profile(id,body) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
        params![profile.to_string()],
    )?;
    Ok(())
}

pub fn load(db: &Connection) -> Result<Value> {
    let row: Option<(i64, String)> = db
        .query_row(
            "SELECT revision,body FROM drafts WHERE subject='os'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    match row {
        Some((revision, body)) => {
            let draft: Value = serde_json::from_str(&body).map_err(|_| INVALID)?;
            validate(&draft)?;
            Ok(json!({"revision":revision,"draft":draft}))
        }
        None => Ok(json!({"revision":0,"draft":null})),
    }
}

fn validate_artifacts(items: &Value) -> Result<()> {
    let mut ids = std::collections::HashSet::new();
    for item in items.as_array().ok_or(INVALID)? {
        let id = item["id"].as_str().ok_or(INVALID)?;
        let mut fields = item.as_object().ok_or(INVALID)?.len();
        if let Some(origin) = item.get("origin") {
            match origin.as_str() {
                Some("upload") if matches!(item["kind"].as_str(), Some("pdf" | "note")) => {}
                Some("teacher" | "learner") => {}
                _ => return Err(INVALID),
            }
            fields -= 1;
        }
        if item["version"] != 1
            || !matches!(
                item["activityId"].as_str(),
                Some("first-trace" | "photo-export")
            )
            || item["at"].as_u64().is_none()
            || !(1..=64).contains(&id.len())
            || !id
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
            || !ids.insert(id)
        {
            return Err(INVALID);
        }
        if let Some(kind) = item.get("kind") {
            let title = item["title"].as_str().ok_or(INVALID)?;
            if title.trim().is_empty() || title.encode_utf16().count() > 160 {
                return Err(INVALID);
            }
            match kind.as_str() {
                Some("pdf") if fields == 6 => {}
                Some("note" | "flashcard" | "diagram") if fields == 7 => {
                    let body = item["body"].as_str().ok_or(INVALID)?;
                    if body.trim().is_empty() || body.encode_utf16().count() > 16000 {
                        return Err(INVALID);
                    }
                }
                _ => return Err(INVALID),
            }
            continue;
        }
        let buffered = item["buffered"].as_bool().ok_or(INVALID)?;
        let expected = match item["activityId"].as_str() {
            Some("first-trace") => "read,register,wait",
            Some("photo-export") if !buffered => "read,read,register,wait",
            _ => return Err(INVALID),
        };
        let order = item["order"].as_array().ok_or(INVALID)?;
        if fields != 6 || !(5..=6).contains(&order.len()) {
            return Err(INVALID);
        }
        let mut sender = Vec::new();
        let mut observer = Vec::new();
        for event in order {
            match event.as_str().ok_or(INVALID)? {
                name @ ("set" | "signal") => sender.push(name),
                name @ ("read" | "register" | "wait") => observer.push(name),
                _ => return Err(INVALID),
            }
        }
        if sender != ["set", "signal"] || observer.join(",") != expected {
            return Err(INVALID);
        }
    }
    Ok(())
}

fn validate(draft: &Value) -> Result<()> {
    if let Some(items) = draft.get("artifacts") {
        validate_artifacts(items)?;
    }
    let lesson = &draft["lesson"];
    if draft["version"] != 1
        || draft["subjectId"] != "os"
        || !matches!(lesson["threadId"].as_str(), Some("wake" | "questions"))
        || !lesson["pending"].is_null()
        || !matches!(
            draft["view"].as_str(),
            Some("lesson" | "progress" | "export")
        )
        || !lesson["trace"].is_object()
        || !lesson["response"].is_object()
        || !draft["challenge"]["order"].is_array()
        || !draft["corrections"].is_object()
        || draft.to_string().len() > 4_000_000
    {
        return Err(INVALID);
    }
    for field in ["paused", "retry"] {
        let turn = &lesson[field];
        if turn.is_null() {
            continue;
        }
        let checkpoint = &turn["checkpoint"];
        if turn["subjectId"] != "os"
            || !matches!(turn["threadId"].as_str(), Some("wake" | "questions"))
            || (turn["threadId"] == lesson["threadId"]) != (field == "retry")
            || (!checkpoint.is_null()
                && (turn["threadId"] != "wake"
                    || checkpoint["activityId"] != "first-trace"
                    || checkpoint["requestId"] != turn["requestId"]))
        {
            return Err(INVALID);
        }
    }
    for thread in ["wake", "questions"] {
        if draft["drafts"][thread]
            .as_str()
            .is_none_or(|text| text.len() > 4000)
            || !lesson["messages"][thread].is_array()
        {
            return Err(INVALID);
        }
    }
    Ok(())
}

fn archive(db: &Connection, items: &Value, artifact: &str, prefix: &str) -> Result<()> {
    let attempts = items.as_array().ok_or(INVALID)?;
    for (index, attempt) in attempts.iter().enumerate() {
        let id = format!("{}-{}", prefix, index + 1);
        let checkpoint = &attempt["checkpoint"];
        let at = attempt["at"].as_i64().ok_or(INVALID)?;
        let correct = attempt["correct"].as_bool().ok_or(INVALID)?;
        let hints = checkpoint["hintsUsed"].as_i64().ok_or(INVALID)?;
        let exposed = checkpoint["solutionSeen"].as_bool().ok_or(INVALID)?;
        if checkpoint["attemptId"] != id
            || checkpoint["activityId"] != artifact
            || checkpoint["version"] != 1
            || checkpoint["kind"] != "answer"
            || at < 0
            || !(0..=1000).contains(&hints)
        {
            return Err(INVALID);
        }
        let work = checkpoint.to_string();
        let added = db.execute(
            "INSERT INTO submissions VALUES (?1,?2,1,?3,?4,?5) ON CONFLICT(id) DO NOTHING",
            params![id, artifact, at, work, correct],
        )?;
        if added == 1 {
            db.execute(
                "INSERT INTO help VALUES (?1,?2,?3)",
                params![id, hints, exposed],
            )?;
        } else {
            let original: String = db.query_row(
                "SELECT work FROM submissions WHERE id=?1 AND artifact=?2 AND submitted_at=?3 AND correct=?4",
                params![id, artifact, at, correct],
                |row| row.get(0),
            )?;
            if serde_json::from_str::<Value>(&original).as_ref().ok() != Some(checkpoint) {
                return Err(INVALID);
            }
        }
        let feedback = &attempt["assessment"];
        if !feedback.is_null() {
            if feedback["attemptId"] != id
                || feedback["competencyId"] != "missed-wakeup"
                || feedback["version"] != 1
            {
                return Err(INVALID);
            }
            db.execute(
                "INSERT INTO assessments VALUES (?1,?2) ON CONFLICT(attempt) DO NOTHING",
                params![id, feedback.to_string()],
            )?;
        }
        let previous: Option<String> = db
            .query_row(
                "SELECT body FROM assessments WHERE attempt=?1",
                [&id],
                |row| row.get(0),
            )
            .optional()?;
        if previous.is_some_and(|body| {
            serde_json::from_str::<Value>(&body).as_ref().ok() != Some(feedback)
        }) {
            return Err(INVALID);
        }
    }
    let count: usize = db.query_row(
        "SELECT count(*) FROM submissions WHERE artifact=?1",
        [artifact],
        |row| row.get(0),
    )?;
    if count != attempts.len() {
        return Err(INVALID);
    }
    Ok(())
}

pub fn save(db: &mut Connection, expected: i64, draft: &Value) -> Result<i64> {
    save_with_pdfs(db, expected, draft, &json!({}))
}

pub fn load_pdf(db: &Connection, id: &str) -> Result<String> {
    if id.len() > 64 {
        return Err(INVALID);
    }
    let data: Vec<u8> = db.query_row(
        "SELECT data FROM documents WHERE subject='os' AND id=?1",
        [id],
        |row| row.get(0),
    )?;
    Ok(STANDARD.encode(data))
}

pub fn save_with_pdfs(
    db: &mut Connection,
    expected: i64,
    draft: &Value,
    pdfs: &Value,
) -> Result<i64> {
    validate(draft)?;
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = load(&tx)?;
    let revision = current["revision"].as_i64().ok_or(INVALID)?;
    if revision != expected {
        if expected == revision - 1 && current["draft"] == *draft {
            return Ok(revision);
        }
        return Err(INVALID);
    }
    let files = pdfs.as_object().ok_or(INVALID)?;
    let mut added = 0;
    for item in draft["artifacts"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|item| item["kind"] == "pdf")
    {
        let id = item["id"].as_str().ok_or(INVALID)?;
        if let Some(input) = files.get(id) {
            let encoded = input.as_str().ok_or(INVALID)?;
            if encoded.len() > 16_000_000 {
                return Err(INVALID);
            }
            let data = STANDARD.decode(encoded).map_err(|_| INVALID)?;
            if !data.starts_with(b"%PDF-")
                || !data
                    .windows(5)
                    .rev()
                    .take(1024)
                    .any(|part| part == b"%%EOF")
            {
                return Err(INVALID);
            }
            tx.execute(
                "INSERT INTO documents VALUES ('os',?1,?2)",
                params![id, data],
            )?;
            added += 1;
        } else {
            tx.query_row(
                "SELECT 1 FROM documents WHERE subject='os' AND id=?1",
                [id],
                |_| Ok(()),
            )?;
        }
    }
    if added != files.len() {
        return Err(INVALID);
    }
    let lesson = &draft["lesson"];
    archive(&tx, &lesson["submissions"], "first-trace", "attempt")?;
    archive(
        &tx,
        &draft["challenge"]["attempts"],
        "photo-export",
        "export",
    )?;
    for thread in ["wake", "questions"] {
        let turns = lesson["messages"][thread].as_array().ok_or(INVALID)?;
        let old = &current["draft"]["lesson"]["messages"][thread];
        let prior = old.as_array().map(Vec::as_slice).unwrap_or_default();
        if !turns.starts_with(prior) {
            return Err(INVALID);
        }
        for (index, message) in turns.iter().enumerate().skip(prior.len()) {
            tx.execute(
                "INSERT INTO turns VALUES (?1,?2,?3)",
                params![thread, index, message.to_string()],
            )?;
        }
    }
    tx.execute(
        "INSERT INTO drafts VALUES ('os',?1,?2)
         ON CONFLICT(subject) DO UPDATE SET revision=excluded.revision,body=excluded.body",
        params![revision + 1, draft.to_string()],
    )?;
    tx.commit()?;
    Ok(revision + 1)
}
