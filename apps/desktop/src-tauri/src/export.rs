// Writes a subject's Markdown export into a folder the learner picked (ADR 0014: export to the
// tool that does the job). The renderer builds the text; the host decides where it may go.
// Only the fixed file names are written, inside one subfolder of the chosen folder, and an
// existing link or non-file in the way is refused rather than followed or replaced.
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

type Result<T> = std::result::Result<T, &'static str>;

const NAMES: [&str; 6] = ["README.md", "Cheat sheet.md", "Notes.md", "Plan.md", "Misses.md", "Practice exams.md"];
const MAX_FILE_BYTES: usize = 2_000_000;
const INVALID: &str = "That export could not be written.";

fn folder_name(name: &str) -> Result<&str> {
    let ok = !name.is_empty()
        && name.chars().count() <= 80
        && name.ends_with(" (Prentis)")
        && !name.starts_with('.')
        && !name.chars().any(|c| c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'));
    if ok {
        Ok(name)
    } else {
        Err(INVALID)
    }
}

pub fn write_export(dir: &Path, folder: &str, files: &Value) -> Result<PathBuf> {
    let folder = folder_name(folder)?;
    let files = files.as_array().filter(|f| !f.is_empty() && f.len() <= NAMES.len()).ok_or(INVALID)?;
    let mut checked = Vec::with_capacity(files.len());
    for file in files {
        let fields = file.as_object().ok_or(INVALID)?;
        if fields.keys().any(|k| k != "name" && k != "text") {
            return Err(INVALID);
        }
        let name = file["name"].as_str().filter(|n| NAMES.contains(n)).ok_or(INVALID)?;
        let text = file["text"].as_str().filter(|t| t.len() <= MAX_FILE_BYTES).ok_or(INVALID)?;
        if checked.iter().any(|(seen, _)| *seen == name) {
            return Err(INVALID);
        }
        checked.push((name, text));
    }
    let dir = dir.canonicalize().map_err(|_| "Couldn’t open that folder.")?;
    if !dir.is_dir() {
        return Err("Couldn’t open that folder.");
    }
    let target = dir.join(folder);
    match fs::symlink_metadata(&target) {
        Ok(meta) if meta.file_type().is_dir() => {}
        Ok(_) => return Err("Something that isn’t a folder is in the way. Choose another place."),
        Err(_) => fs::create_dir(&target).map_err(|_| "Couldn’t create the export folder.")?,
    }
    for (name, text) in checked {
        let path = target.join(name);
        if let Ok(meta) = fs::symlink_metadata(&path) {
            if !meta.file_type().is_file() {
                return Err("Something that isn’t a file is in the way. Choose another place.");
            }
        }
        fs::write(&path, text).map_err(|_| "Couldn’t write the export. Check the folder’s permissions.")?;
    }
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn writes_only_the_fixed_names_inside_one_new_subfolder() {
        let dir = tempfile::tempdir().unwrap();
        let files = json!([{"name":"README.md","text":"# Stats\n"},{"name":"Cheat sheet.md","text":"$$x$$\n"}]);
        let target = write_export(dir.path(), "Stats (Prentis)", &files).unwrap();
        assert_eq!(target, dir.path().canonicalize().unwrap().join("Stats (Prentis)"));
        assert_eq!(fs::read_to_string(target.join("README.md")).unwrap(), "# Stats\n");
        // Exporting again overwrites the same files and leaves anything else alone.
        fs::write(target.join("mine.txt"), "keep").unwrap();
        write_export(dir.path(), "Stats (Prentis)", &json!([{"name":"README.md","text":"# Again\n"}])).unwrap();
        assert_eq!(fs::read_to_string(target.join("README.md")).unwrap(), "# Again\n");
        assert_eq!(fs::read_to_string(target.join("mine.txt")).unwrap(), "keep");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn refuses_other_names_paths_links_and_oversized_text() {
        let dir = tempfile::tempdir().unwrap();
        let ok = json!([{"name":"README.md","text":"x"}]);
        for folder in ["../Stats (Prentis)", "Stats", ".hidden (Prentis)", "a/b (Prentis)", ""] {
            assert!(write_export(dir.path(), folder, &ok).is_err(), "{folder}");
        }
        for files in [
            json!([]),
            json!([{"name":"../escape.md","text":"x"}]),
            json!([{"name":"notes.sh","text":"x"}]),
            json!([{"name":"README.md","text":"x","mode":"755"}]),
            json!([{"name":"README.md","text":"x"},{"name":"README.md","text":"y"}]),
            json!([{"name":"README.md","text":"x".repeat(MAX_FILE_BYTES + 1)}]),
        ] {
            assert!(write_export(dir.path(), "Stats (Prentis)", &files).is_err());
        }
        #[cfg(unix)]
        {
            let elsewhere = tempfile::tempdir().unwrap();
            std::os::unix::fs::symlink(elsewhere.path(), dir.path().join("Linked (Prentis)")).unwrap();
            assert!(write_export(dir.path(), "Linked (Prentis)", &ok).is_err());
            fs::create_dir(dir.path().join("Files (Prentis)")).unwrap();
            std::os::unix::fs::symlink(elsewhere.path().join("x"), dir.path().join("Files (Prentis)/README.md")).unwrap();
            assert!(write_export(dir.path(), "Files (Prentis)", &ok).is_err());
            assert_eq!(fs::read_dir(elsewhere.path()).unwrap().count(), 0);
        }
    }
}
