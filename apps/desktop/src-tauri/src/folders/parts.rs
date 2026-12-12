// Size adaptation belongs at the harness boundary. No extracts in Study.json
// or SQLite. Cache only completed, immutable views outside the CLI workspace.
use super::*;
use std::{
    collections::HashMap,
    ffi::{c_char, c_void, CString},
    fs,
    os::unix::ffi::OsStrExt,
    sync::atomic::{AtomicBool, Ordering},
};
use tempfile::TempDir;

const TEXT: usize = 32_000;
const IMAGE: u64 = 1_000_000;
const CACHE_SIZE: u64 = 768 * 1024 * 1024;

#[derive(Default)]
pub struct Cache {
    entries: HashMap<String, TempDir>,
    bytes: u64,
}

fn check(cancel: &AtomicBool) -> Result<()> {
    if cancel.load(Ordering::Relaxed) {
        Err("Cancelled")
    } else {
        Ok(())
    }
}

unsafe extern "C" {
    fn mw_pages(
        source: *const c_char,
        dest: *const c_char,
        pdf: bool,
        large: bool,
        token: *const c_void,
        cancelled: extern "C" fn(*const c_void) -> bool,
    ) -> i32;
}
extern "C" fn cancelled(token: *const c_void) -> bool {
    // SAFETY: mw_pages only calls synchronously while the flag is borrowed.
    unsafe { &*token.cast::<AtomicBool>() }.load(Ordering::Relaxed)
}

fn render(source: &Path, dir: &Path, pdf: bool, large: bool, cancel: &AtomicBool) -> Result<i32> {
    let source = CString::new(source.as_os_str().as_bytes()).map_err(|_| IO)?;
    let dest = CString::new(dir.as_os_str().as_bytes()).map_err(|_| IO)?;
    // SAFETY: both strings and cancellation token outlive this synchronous call.
    let count = unsafe {
        mw_pages(
            source.as_ptr(),
            dest.as_ptr(),
            pdf,
            large,
            std::ptr::from_ref(cancel).cast(),
            cancelled,
        )
    };
    check(cancel)?;
    Ok(count)
}

struct Parts<'a> {
    dir: &'a Path,
    cancel: &'a AtomicBool,
    number: usize,
    guide: String,
}
impl Parts<'_> {
    // Never cut a Unicode scalar. Prefer complete lines, including CSV rows.
    fn text(&mut self, mut input: impl Read, label: &str) -> Result<()> {
        let mut buffer = Vec::with_capacity(TEXT);
        loop {
            check(self.cancel)?;
            let remaining = TEXT - buffer.len();
            input
                .by_ref()
                .take(remaining as u64)
                .read_to_end(&mut buffer)
                .map_err(|_| IO)?;
            if buffer.is_empty() {
                return Ok(());
            }
            let end = match std::str::from_utf8(&buffer) {
                Ok(_) => buffer.len(),
                Err(err) if err.error_len().is_none() && buffer.len() == TEXT => err.valid_up_to(),
                Err(_) => return Err("Unsupported text encoding"),
            };
            let cut = if buffer.len() == TEXT {
                buffer[..end]
                    .iter()
                    .rposition(|&x| x == b'\n')
                    .map(|n| n + 1)
                    .filter(|n| *n >= end / 2)
                    .unwrap_or(end)
            } else {
                end
            };
            self.number += 1;
            let file = format!("{}.txt", self.number);
            fs::write(self.dir.join(&file), &buffer[..cut]).map_err(|_| IO)?;
            if !label.is_empty() {
                self.guide.push_str(&format!("{file} — {label}\n"));
            } else {
                let hint = String::from_utf8_lossy(&buffer[..cut])
                    .chars()
                    .take(80)
                    .collect::<String>()
                    .replace(['\n', '\r'], " ");
                self.guide.push_str(&format!("{file} — {hint}\n"));
            }
            if self.number.is_multiple_of(100) {
                self.flush()?;
            }
            buffer.drain(..cut);
        }
    }
    fn flush(&mut self) -> Result<()> {
        if !self.guide.is_empty() {
            fs::write(
                self.dir
                    .join(format!("parts-{}.md", self.number.div_ceil(100))),
                self.guide.as_bytes(),
            )
            .map_err(|_| IO)?;
            self.guide.clear();
        }
        Ok(())
    }

    fn office(&mut self, file: File, ext: &str) -> Result<()> {
        // Read only package data, never unpack paths, resolve relationships or run macros.
        let mut zip = zip::ZipArchive::new(file).map_err(|_| IO)?;
        let mut remaining = 512_u64 * 1024 * 1024;
        for i in 0..zip.len() {
            check(self.cancel)?;
            let item = zip.by_index(i).map_err(|_| IO)?;
            let name = item.name().to_string();
            let numbered = |prefix: &str| {
                name.strip_prefix(prefix)
                    .and_then(|s| s.strip_suffix(".xml"))
                    .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
            };
            let include = match ext {
                "docx" => name == "word/document.xml" || name == "word/footnotes.xml",
                "pptx" => numbered("ppt/slides/slide") || numbered("ppt/notesSlides/notesSlide"),
                "xlsx" => {
                    numbered("xl/worksheets/sheet")
                        || name == "xl/sharedStrings.xml"
                        || name == "xl/workbook.xml"
                }
                _ => false,
            };
            if !include {
                continue;
            }
            let len = item.size();
            remaining = remaining.checked_sub(len).ok_or(IO)?;
            let mut limited = item.take(len + 1);
            self.text(&mut limited, &name)?;
            if limited.limit() != 1 {
                return Err(IO);
            }
        }
        if self.number == 0 {
            return Err(IO);
        }
        Ok(())
    }
}

impl Cache {
    pub fn prepare(
        &mut self,
        file: &mut File,
        ext: &str,
        files: &File,
        i: usize,
        cancel: &AtomicBool,
    ) -> Result<String> {
        check(cancel)?;
        let meta = file.metadata().map_err(|_| IO)?;
        let size = meta.len();
        let key = format!(
            "{}-{}-{}-{}-{}-{ext}",
            meta.dev(),
            meta.ino(),
            meta.ctime(),
            meta.ctime_nsec(),
            size
        );
        let raw = || format!("Library/Files/{i}.{ext}");
        let path = format!("Library/Files/{i}/Guide.md");
        let image = matches!(ext, "png" | "jpg" | "jpeg" | "webp" | "gif" | "heic");
        let office = matches!(ext, "docx" | "pptx" | "xlsx");
        let original = |file: &mut File| {
            file.rewind().map_err(|_| IO)?;
            library::stage(
                file.try_clone().map_err(|_| IO)?,
                files,
                &format!("{i}.{ext}"),
            )?;
            Ok(raw())
        };
        if ext != "pdf"
            && !office
            && size <= if image { IMAGE } else { TEXT as u64 }
            && ext != "heic"
        {
            return original(file);
        }
        let mut temp = None;
        let source = if let Some(cached) = self.entries.get(&key) {
            cached.path()
        } else {
            let made = tempfile::tempdir().map_err(|_| IO)?;
            let dir = made.path();
            let guide = if image || ext == "pdf" {
                let snapshot = tempfile::tempdir().map_err(|_| IO)?;
                let name = format!("input.{ext}");
                library::stage(
                    file.try_clone().map_err(|_| IO)?,
                    &root(snapshot.path())?,
                    &name,
                )?;
                let count = render(
                    &snapshot.path().join(name),
                    dir,
                    ext == "pdf",
                    size > IMAGE,
                    cancel,
                )?;
                if count <= 0 {
                    return original(file);
                }
                if image {
                    "1.jpg is the resized first image.".to_owned()
                } else {
                    format!("Original PDF pages 1 through {count}. Read N.jpg for original page N, including handwritten annotations. See pages-1.md for navigation hints for pages 1–100, pages-2.md for 101–200, etc. Last guide is pages-{}.md. For scans and handwriting, skim overview-1.jpg for pages 1–12, overview-2.jpg for 13–24, etc. Each sheet has 3 columns and 4 rows in reading order. Inspect the actual page for detail.",(count as usize).div_ceil(100))
                }
            } else {
                let mut parts = Parts {
                    dir,
                    cancel,
                    number: 0,
                    guide: String::new(),
                };
                let result = if office {
                    parts.office(file.try_clone().map_err(|_| IO)?, ext)
                } else {
                    parts.text(&mut *file, "")
                };
                check(cancel)?;
                if result.is_err() {
                    return original(file);
                }
                parts.flush()?;
                format!("{} sequential UTF-8 parts from the original {ext}. See parts-1.md for 1–100, parts-2.md for 101–200, etc. Read N.txt for part N. {}",
                    parts.number, if office {"Office parts are document XML. Embedded media and layout may be missing."}else{"Join adjacent parts for context."})
            };
            fs::write(dir.join("Guide.md"), guide).map_err(|_| IO)?;
            let size = fs::read_dir(dir)
                .map_err(|_| IO)?
                .try_fold(0u64, |sum, e| {
                    Ok::<_, std::io::Error>(sum + e?.metadata()?.len())
                })
                .map_err(|_| IO)?;
            if size <= CACHE_SIZE {
                if self.bytes + size > CACHE_SIZE {
                    self.entries.clear();
                    self.bytes = 0;
                }
                self.bytes += size;
                self.entries.entry(key).or_insert(made).path()
            } else {
                temp.insert(made).path()
            }
        };
        let target = make(files, &i.to_string())?;
        let base = root(source)?;
        for item in fs::read_dir(source).map_err(|_| IO)? {
            check(cancel)?;
            let name = item
                .map_err(|_| IO)?
                .file_name()
                .into_string()
                .map_err(|_| IO)?;
            library::stage(regular(&base, &name)?.ok_or(IO)?, &target, &name)?;
        }
        Ok(path)
    }
}
