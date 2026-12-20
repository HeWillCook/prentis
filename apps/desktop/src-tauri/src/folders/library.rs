// One isolated view per approved turn. Only the harness interprets documents.
// Numbered names preserve formats without loading agent instructions by name.
use super::*;
use std::{ffi::CString, os::fd::AsRawFd};

pub(super) fn stage(file: File, dir: &File, name: &str) -> Result<()> {
    let dest = CString::new(component(name)?).map_err(|_| UNSAFE)?;
    // SAFETY: both handles and the terminated filename live through this call.
    // APFS clones share unchanged blocks but never a writable inode.
    if unsafe { libc::fclonefileat(file.as_raw_fd(), dir.as_raw_fd(), dest.as_ptr(), 0) } == 0 {
        return Ok(());
    }
    publish(dir, name, file, false)
}
fn note_name(s: &Value) -> Result<String> {
    Ok(format!("{}.md", subjects::key(&s["id"])?))
}
fn note(folder: &Folder, s: &Value) -> Result<Option<File>> {
    let Ok(dir) = child(&folder.project, "Teacher") else {
        return Ok(None);
    };
    regular(&dir, &note_name(s)?)
}

pub fn library_scope(db: &Connection, data: &Value) -> Result<Value> {
    let folder = bound(db, data["id"].as_str().ok_or(IO)?)?.ok_or(IO)?;
    let mut unavailable = 0;
    let mut pending = false;
    let mut filenames = vec![];
    let mut files = vec![];
    for (i, s) in data["sources"]
        .as_array()
        .ok_or(IO)?
        .iter()
        .enumerate()
        .filter(|(_, s)| s["disk"].is_object())
    {
        if checked_file(&folder, &s["disk"]).is_err() {
            unavailable += 1;
            files.push(json!([i, s["id"], s["disk"], "unavailable"]));
            continue;
        }
        if filenames.len() < 12 {
            filenames.push(
                s["name"]
                    .as_str()
                    .ok_or(IO)?
                    .chars()
                    .take(100)
                    .collect::<String>(),
            );
        }
        pending |= pending_upload(&folder, s).is_some();
        let memory = note(&folder, s)?.map(|f| describe(&f, "")).transpose()?;
        // A verified rename within Uploads keeps the same bytes and identity.
        // Include the index, as the tool contract uses numbered references.
        files.push(json!([i, s["id"], s["name"], s["disk"]["stamp"], memory]));
    }
    let version = digest(
        format!(
            "{}:{}:{}:{files:?}",
            folder.root.metadata().map_err(|_| IO)?.dev(),
            folder.path.display(),
            folder.root.metadata().map_err(|_| IO)?.ino()
        )
        .as_bytes(),
    );
    Ok(json!({
        "permission":"Check Library/Index.md before answering. Consult these subject files and their teacher notes as needed.",
        "documents":files.len()-unavailable, "firstFilenames":filenames, "unavailable":unavailable, "pending":pending, "version":version
    }))
}

#[cfg(test)]
pub fn write_library(db: &Connection, id: &str, revision: i64, work: &Path) -> Result<()> {
    prepare(
        db,
        id,
        revision,
        work,
        &mut Cache::default(),
        &std::sync::atomic::AtomicBool::default(),
    )
}
#[cfg(test)]
pub fn prepare(
    db: &Connection,
    id: &str,
    revision: i64,
    work: &Path,
    cache: &mut Cache,
    cancel: &std::sync::atomic::AtomicBool,
) -> Result<()> {
    let row = subjects::load(db, id)?;
    if row["revision"] != revision {
        return Err(CHANGED);
    }
    prepare_data(db, &row["data"], work, cache, cancel)
}
pub fn prepare_data(
    db: &Connection,
    data: &Value,
    work: &Path,
    cache: &mut Cache,
    cancel: &std::sync::atomic::AtomicBool,
) -> Result<()> {
    let folder = bound(db, subjects::key(&data["id"])?)?.ok_or(IO)?;
    let work = root(work)?;
    let library = make(&work, "Library")?;
    make(&work, "Out")?;
    let files = make(&library, "Files")?;
    let notes = make(&library, "Notes")?;
    let mut index = String::from("# Course files\n");
    for (i, s) in data["sources"].as_array().ok_or(IO)?.iter().enumerate() {
        let disk = &s["disk"];
        if disk.is_null() {
            continue;
        }
        let path = disk["path"].as_str().ok_or(UNSAFE)?;
        let ext = path.rsplit_once('.').ok_or(UNSAFE)?.1.to_ascii_lowercase();
        let Ok(mut original) = checked_file(&folder, disk) else {
            index.push_str(&format!(
                "[{i}] UNAVAILABLE (missing or changed) — {}\n",
                s["name"]
            ));
            continue;
        };
        let location = cache.prepare(&mut original, &ext, &files, i, cancel)?;
        let tag = if pending_upload(&folder, s).is_some() {
            "TO FILE"
        } else {
            "REFERENCE"
        };
        index.push_str(&format!("[{i}] {tag} {location} — {}", s["name"]));
        if let Some(file) = note(&folder, s)? {
            stage(file, &notes, &format!("{i}.md"))?;
            index.push_str(&format!(" (summary: Library/Notes/{i}.md)"));
        }
        index.push('\n');
    }
    publish(&library, "Index.md", index.as_bytes(), false)
}

// A model can suggest factual notes only for a numbered source in this
// revision. It never chooses paths or overwrites learner-edited notes.
pub fn save_notes(db: &Connection, id: &str, revision: i64, reply: &Value) -> Result<()> {
    let Some(notes) = reply["notes"]
        .as_array()
        .filter(|v| !v.is_empty() && v.len() <= 32)
    else {
        return Ok(());
    };
    if reply["text"]
        .as_str()
        .is_none_or(|s| s.trim().is_empty() || s.len() > 16000)
    {
        return Ok(());
    }
    let tx = db.unchecked_transaction().map_err(|_| IO)?;
    let row = subjects::load(&tx, id)?;
    if row["revision"] != revision {
        return Err(CHANGED);
    }
    let folder = bound(&tx, id)?.ok_or(IO)?;
    let dir = child(&folder.project, "Teacher").or_else(|_| make(&folder.project, "Teacher"))?;
    for item in notes {
        let Some(i) = item["file"].as_u64() else {
            continue;
        };
        let s = &row["data"]["sources"][i as usize];
        let Some(text) = item["text"]
            .as_str()
            .filter(|s| !s.trim().is_empty() && s.len() <= 8000)
        else {
            continue;
        };
        if !s["disk"].is_object() || checked_file(&folder, &s["disk"]).is_err() {
            continue;
        }
        let name = note_name(s)?;
        if regular(&dir, &name)?.is_none() {
            publish(
                &dir,
                &name,
                format!("# {}\n\n{text}\n", s["name"].as_str().ok_or(IO)?).as_bytes(),
                false,
            )?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    pub(super) fn course(bytes: &[u8], name: &str) -> (Connection, tempfile::TempDir, Value) {
        let db = crate::storage::open(Path::new(":memory:")).unwrap();
        let mut data = json!({"id":"s","version":1,"active":"t","threads":[{"id":"t","draft":"Help me plan","entries":[{"text":"OLD LESSON"}]}],"name":"ODE","goal":"","deadline":"","topics":[],"sources":[]});
        subjects::save(&db, 0, &data).unwrap();
        let dir = tempfile::tempdir().unwrap();
        link(&db, "s", dir.path()).unwrap();
        let mut f = tempfile::tempfile().unwrap();
        f.write_all(bytes).unwrap();
        f.rewind().unwrap();
        let disk = copy_upload(&db, "s", name, f).unwrap();
        data["sources"] = json!([{"id":"n","name":name,"disk":disk}]);
        subjects::save(&db, 1, &data).unwrap();
        (db, dir, data)
    }

    #[test]
    fn normal_question_uses_current_uploads_and_never_a_replacement() {
        let (db, dir, data) = course(b"Slope fields", "Notes.md");
        let share = json!({"id":"s","revision":2,"folder":true,"refs":[],"focus":""});
        let prompt: Value = serde_json::from_str(&subjects::preview(&db, &share).unwrap()).unwrap();
        assert_eq!(prompt["question"], "Help me plan");
        assert_eq!(prompt["organizeUploads"], true);
        assert_eq!(prompt["library"]["firstFilenames"], json!(["Notes.md"]));
        assert!(
            subjects::preview(&db, &json!({"id":"s","revision":2,"refs":[],"focus":""})).is_err()
        );
        assert!(!prompt.to_string().contains("OLD LESSON"));
        let path = dir
            .path()
            .join(data["sources"][0]["disk"]["path"].as_str().unwrap());
        fs::write(path, b"replacement").unwrap();
        let updated: Value =
            serde_json::from_str(&subjects::preview(&db, &share).unwrap()).unwrap();
        assert_ne!(prompt, updated);
        assert_eq!(updated["library"]["unavailable"], 1);
        assert_eq!(updated["library"]["firstFilenames"], json!([]));
        let work = tempfile::tempdir().unwrap();
        write_library(&db, "s", 2, work.path()).unwrap();
        assert!(!work.path().join("Library/Files/0.md").exists());
        assert!(fs::read_to_string(work.path().join("Library/Index.md"))
            .unwrap()
            .contains("UNAVAILABLE"));
    }

    #[test]
    fn large_text_has_complete_utf8_parts_and_no_duplicate_full_copy() {
        let text = "αβγ ∫ y′ = x\n".repeat(30000);
        let (db, _dir, _) = course(text.as_bytes(), "Lectures.md");
        let work = tempfile::tempdir().unwrap();
        write_library(&db, "s", 2, work.path()).unwrap();
        let library = work.path().join("Library");
        assert!(!library.join("Files/0.md").exists());
        let mut joined = String::new();
        let mut index = 1;
        while let Ok(part) = fs::read_to_string(library.join(format!("Files/0/{index}.txt"))) {
            assert!(part.len() <= 32000);
            joined.push_str(&part);
            index += 1;
        }
        assert_eq!(joined.len(), text.len());
        assert!(joined == text);
        assert!(fs::read_to_string(library.join("Index.md"))
            .unwrap()
            .contains("Lectures.md"));
    }
}

#[cfg(test)]
fn worksheet(pages: usize, padding: usize) -> Vec<u8> {
    let mut objects = vec![
        "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
        format!(
            "<< /Type /Pages /Kids [{}] /Count {pages} >>",
            (0..pages)
                .map(|i| format!("{} 0 R ", 4 + 2 * i))
                .collect::<String>()
        ),
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".into(),
    ];
    for i in 1..=pages {
        let text = if i == pages {
            "Final review: sketch y' = -4y + 137, initial value 7."
        } else {
            "Introduction to slope fields."
        };
        let stream = format!("BT /F1 18 Tf 50 700 Td (Differential equations course workbook) Tj 0 -40 Td (Practice problems for discussion in class) Tj 0 -40 Td (Use initial conditions to predict solution curves.) Tj 0 -100 Td ({text}) Tj ET");
        objects.push(format!("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {} 0 R >>",3+i*2));
        objects.push(format!(
            "<< /Length {} >>\nstream\n{stream}\nendstream",
            stream.len()
        ));
    }
    let mut pdf = format!("%PDF-1.4\n%{}\n", " ".repeat(padding));
    let count = objects.len() + 1;
    let mut entries = format!("xref\n0 {count}\n0000000000 65535 f \n");
    for (i, obj) in objects.iter().enumerate() {
        entries.push_str(&format!("{:010} 00000 n \n", pdf.len()));
        pdf.push_str(&format!("{} 0 obj\n{obj}\nendobj\n", i + 1));
    }
    pdf.push_str(&format!(
        "{entries}trailer\n<< /Size {count} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
        pdf.len()
    ));
    pdf.into_bytes()
}

#[cfg(test)]
#[test]
fn long_and_oversize_pdfs_are_addressable_by_original_page() {
    for (count, padding) in [(25, 0), (1, 6_000_000)] {
        let bytes = worksheet(count, padding);
        let (db, dir, data) = tests::course(&bytes, "Course notes.pdf");
        let work = tempfile::tempdir().unwrap();
        write_library(&db, "s", 2, work.path()).unwrap();
        let lib = work.path().join("Library");
        let index = std::fs::read_to_string(lib.join("Index.md")).unwrap();
        assert!(
            index.contains("Course notes.pdf") && index.contains("Guide.md"),
            "{index}"
        );
        assert!(!lib.join("Files/0.pdf").exists());
        for page in 1..=count {
            let image = std::fs::read(lib.join(format!("Files/0/{page}.jpg"))).unwrap();
            assert!(image.starts_with(&[255, 216]) && image.len() < 1_000_000);
        }
        let original = dir
            .path()
            .join(data["sources"][0]["disk"]["path"].as_str().unwrap());
        assert!(std::fs::read(original).unwrap() == bytes);
    }
}

#[cfg(test)]
#[test]
#[ignore = "manual signed CLI trial with a synthetic 121-page course workbook"]
fn live_large_notes() {
    use std::sync::atomic::AtomicBool;
    let cancel = AtomicBool::new(false);
    let mut harness = crate::antigravity::ready(Path::new("/"), "local", "gemini-4-neon-medium", &cancel).unwrap();
    let (db, _dir, mut data) = tests::course(&worksheet(121, 7_000_000), "Course notes.pdf");
    data["threads"][0]["draft"]=json!("Show me an interactive slope field for the final review equation on the last page of my notes. Use its exact initial value. Cite the original page number.");
    subjects::save(&db, 2, &data).unwrap();
    let approved = subjects::preview(
        &db,
        &json!({"id":"s","revision":3,"folder":true,"refs":[],"focus":""}),
    )
    .unwrap();
    harness.prepare_library(&db, "s", 3).unwrap();
    let raw = harness
        .ask(&approved, "gemini-4-neon-medium", &cancel)
        .unwrap();
    let reply: Value = serde_json::from_str(&raw).unwrap();
    eprintln!("{}", reply["text"]);
    assert_eq!(reply["tool"]["a"], -4);
    assert_eq!(reply["tool"]["b"], 137);
    assert_eq!(reply["tool"]["initial"], 7);
    assert!(reply["text"].as_str().unwrap().contains("121"));
}

#[cfg(test)]
fn scan() -> Vec<u8> {
    let (db, _dir, _) = tests::course(&worksheet(1, 2_000_000), "Worksheet.pdf");
    let work = tempfile::tempdir().unwrap();
    write_library(&db, "s", 2, work.path()).unwrap();
    let jpeg = std::fs::read(work.path().join("Library/Files/0/1.jpg")).unwrap();
    let mut pdf = b"%PDF-1.4\n".to_vec();
    let commands = "q 612 0 0 792 0 0 cm /Scan Do Q";
    let mut refs = String::from("xref\n0 6\n0000000000 65535 f \n");
    for (i,object) in [
        "<< /Type /Catalog /Pages 2 0 R >>".into(),
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>".into(),
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Scan 5 0 R >> >> /Contents 4 0 R >>".into(),
        format!("<< /Length {} >>\nstream\n{commands}\nendstream",commands.len()),
        format!("<< /Type /XObject /Subtype /Image /Width 1623 /Height 2100 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length {} >>\nstream",jpeg.len()),
    ].iter().enumerate(){
        refs.push_str(&format!("{:010} 00000 n \n",pdf.len()));
        pdf.extend_from_slice(format!("{} 0 obj\n{object}\n",i+1).as_bytes());
        if i==4 {
            pdf.extend_from_slice(&jpeg);
            pdf.extend_from_slice(b"\nendstream\n");
        }
        pdf.extend_from_slice(b"endobj\n");
    }
    pdf.resize(pdf.len() + 2_000_000, b' ');
    pdf.extend_from_slice(
        format!(
            "\n{refs}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
            pdf.len() + 1
        )
        .as_bytes(),
    );
    pdf
}

#[cfg(test)]
#[test]
fn image_only_pages_get_visual_navigation_and_a_clean_cache_on_reuse() {
    use std::sync::atomic::AtomicBool;
    let (db, _dir, _) = tests::course(&scan(), "Handout.pdf");
    let mut cache = Cache::default();
    let flag = AtomicBool::default();
    let view = tempfile::tempdir().unwrap();
    prepare(&db, "s", 2, view.path(), &mut cache, &flag).unwrap();
    let dir = view.path().join("Library/Files/0");
    assert!(dir.join("overview-1.jpg").is_file());
    assert!(!std::fs::read_to_string(dir.join("pages-1.md"))
        .unwrap()
        .contains("equation"));
    let before = std::fs::read(dir.join("1.jpg")).unwrap();
    std::fs::write(dir.join("1.jpg"), b"tampered").unwrap();
    let next = tempfile::tempdir().unwrap();
    prepare(&db, "s", 2, next.path(), &mut cache, &flag).unwrap();
    assert!(std::fs::read(next.path().join("Library/Files/0/1.jpg")).unwrap() == before);
    let cancelled = tempfile::tempdir().unwrap();
    assert!(prepare(
        &db,
        "s",
        2,
        cancelled.path(),
        &mut cache,
        &AtomicBool::new(true)
    )
    .is_err());
}

#[cfg(test)]
#[test]
fn office_parts_preserve_slide_numbers_and_ignore_unrelated_archive_paths() {
    let mut archive = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    for path in ["../escape", "ppt/slides/slide42.xml", "ppt/vbaProject.bin"] {
        archive
            .start_file(path, zip::write::SimpleFileOptions::default())
            .unwrap();
        archive.write_all(&"a".repeat(60000).into_bytes()).unwrap();
    }
    let bytes = archive.finish().unwrap().into_inner();
    let (db, _dir, _) = tests::course(&bytes, "Lecture.pptx");
    let work = tempfile::tempdir().unwrap();
    write_library(&db, "s", 2, work.path()).unwrap();
    let dir = work.path().join("Library/Files/0");
    let guide = std::fs::read_to_string(dir.join("parts-1.md")).unwrap();
    assert_eq!(guide.lines().count(), 2);
    assert!(guide.lines().all(|line| line.ends_with("slide42.xml")));
}

#[cfg(test)]
#[test]
#[ignore = "manual signed CLI trial with a synthetic image-only page"]
fn live_image_only() {
    use std::sync::atomic::AtomicBool;
    let cancel = AtomicBool::new(false);
    let mut harness = crate::antigravity::ready(Path::new("/"), "local", "gemini-4-neon-medium", &cancel).unwrap();
    let (db, _dir, mut data) = tests::course(&scan(), "Review.pdf");
    data["threads"][0]["draft"] =
        json!("Show me the slope field for the review exercise. Use the exact initial condition.");
    subjects::save(&db, 2, &data).unwrap();
    let approved = subjects::preview(
        &db,
        &json!({"id":"s","revision":3,"folder":true,"refs":[],"focus":""}),
    )
    .unwrap();
    harness.prepare_library(&db, "s", 3).unwrap();
    let raw = harness
        .ask(&approved, "gemini-4-neon-medium", &cancel)
        .unwrap();
    let reply: Value = serde_json::from_str(&raw).unwrap();
    eprintln!("{}", reply["text"]);
    assert_eq!(reply["tool"]["a"], -4);
    assert_eq!(reply["tool"]["b"], 137);
    assert_eq!(reply["tool"]["initial"], 7);
}
