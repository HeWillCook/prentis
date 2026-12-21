// What Claude Code and Codex share (ADR 15): a Prentis-owned config folder with its own
// sign-in, a sandbox that admits only the signed binary, the turn's folder and that config,
// and the same pinned teacher prompt Antigravity receives.
use super::*;

/// Replaces each CLI's coding-agent system prompt, so no ambient machine details reach the
/// model. Pinned by bytes and digest in the tests below, like the lesson prompt.
pub(super) const SYSTEM: &str = include_str!("../harness-system.txt");

pub(super) const CODEX_NO_FOLDER: &str =
    "Codex can’t read subject folders. Choose Antigravity or Claude Code for folder lessons in Teacher settings.";

/// The signed CLI inside its sandbox, with only the variables it needs.
pub(super) fn sandboxed(h: &Harness, profile: &str, env: &[(&str, &Path)]) -> Result<Command> {
    let mut cmd = system("/usr/bin/sandbox-exec");
    let work = h.work.path().canonicalize().map_err(|_| FAILED)?;
    let config = h.config.as_deref().ok_or(FAILED)?;
    for (name, path) in [
        ("BIN", h.bin.as_path()),
        ("WORK", work.as_path()),
        ("HOME", h.home.as_path()),
        ("KEYCHAIN", &h.home.join("Library/Keychains")),
        ("CONFIG", config),
    ] {
        cmd.arg("-D")
            .arg(format!("{}={}", name, path.to_str().ok_or(FAILED)?));
    }
    cmd.current_dir(&work).env("HOME", &h.home).env("TMPDIR", &work);
    for (name, path) in env {
        cmd.env(name, path);
    }
    cmd.args(["-p", profile]).arg(&h.bin);
    Ok(cmd)
}

/// The provider's own browser sign-in, outside the sandbox but with no lesson data, no shell
/// environment and Prentis's config folder, so the learner's usual CLI settings are untouched.
pub(super) fn login(h: &Harness, env: (&str, &Path), args: &[&str], cancel: &AtomicBool) -> Result<()> {
    run(
        Command::new(&h.bin)
            .env_clear()
            .env("HOME", &h.home)
            .env("PATH", "/usr/bin:/bin")
            .env(env.0, env.1)
            .current_dir(h.work.path())
            .args(args),
        None,
        cancel,
        180,
    )
    .map(|_| ())
}

/// `2.1.348 (Claude Code)` or `codex-cli 0.177.3`, at or above the tested release. Both CLIs
/// update themselves, so the event checks in each adapter fail closed on a changed protocol.
pub(super) fn version_at_least(text: &[u8], min: [u64; 3]) -> bool {
    let text = String::from_utf8_lossy(text);
    let Some(word) = text
        .split_whitespace()
        .find(|w| w.chars().next().is_some_and(|c| c.is_ascii_digit()))
    else {
        return false;
    };
    let parts: Vec<u64> = word
        .split('.')
        .map_while(|p| p.parse().ok())
        .collect();
    parts.len() == 3 && [parts[0], parts[1], parts[2]] >= min
}

/// Runs `--version` and the sign-in status together on the verified binary.
pub(super) fn status(h: &Harness, args: &[&str], cancel: &AtomicBool) -> Result<(Vec<u8>, Result<Vec<u8>>, Duration)> {
    let mut version_cmd = h.command()?;
    version_cmd.arg("--version");
    let mut status_cmd = h.command()?;
    status_cmd.args(args);
    let (version, (status, took)) = std::thread::scope(|s| {
        let v = s.spawn(|| run(&mut version_cmd, None, cancel, 10));
        let l = s.spawn(|| {
            let began = Instant::now();
            (run(&mut status_cmd, None, cancel, 12), began.elapsed())
        });
        (
            v.join().unwrap_or(Err(FAILED)),
            l.join().unwrap_or((Err(FAILED), Duration::ZERO)),
        )
    });
    Ok((version?, status, took))
}

/// One teacher, checkpoint or module-chat turn. Same instructions, payload trimming and
/// library output as Antigravity; only the process differs.
pub(super) fn ask(
    h: &mut Harness,
    approved: &str,
    model: &str,
    cancel: &AtomicBool,
    on_phase: &mut dyn FnMut(&'static str),
    on_text: &mut dyn FnMut(&str),
    chat: bool,
) -> Result<String> {
    let models: &[&str] = match h.kind {
        Kind::Claude => &claude::MODELS,
        Kind::Codex => &codex::MODELS,
        Kind::Antigravity => return Err(UNSUPPORTED),
    };
    if !models.contains(&model) {
        return Err(UNSUPPORTED);
    }
    let mut payload: Value = serde_json::from_str(approved).map_err(|_| FAILED)?;
    let fast = !chat && is_fast_check(&payload);
    let work = h.work.path().canonicalize().map_err(|_| FAILED)?;
    let library = !chat && !fast && work.join("Library").is_dir();
    if library && h.kind == Kind::Codex {
        return Err(CODEX_NO_FOLDER);
    }
    if library {
        let dir = work.to_str().ok_or(FAILED)?;
        if dir.contains(['*', '(', ')']) {
            return Err(FAILED);
        }
        crate::folders::clear_output(&work)?;
    }
    let instructions = if chat {
        chat_instructions(&payload).to_owned()
    } else {
        turn_instructions(&payload, library, h.process.is_some())
    };
    if h.process.is_some() {
        // The CLI already has the conversation. Avoid replaying the transcript.
        payload.as_object_mut().ok_or(FAILED)?.remove("recent");
    }
    let message = json!({"event":"user","message":{"content":format!("{instructions}{payload}")}});
    if h.process.is_none() {
        h.process = Some(match h.kind {
            Kind::Claude => claude::start(h, model, library, &work)?,
            _ => codex::start(h, model)?,
        });
    }
    let seconds = if chat {
        65
    } else if fast {
        50
    } else if library {
        310
    } else {
        150
    };
    let result = h
        .process
        .as_mut()
        .ok_or(FAILED)?
        .turn_streaming(message, cancel, seconds, on_phase, on_text);
    if h.kind == Kind::Codex {
        // One process per turn: the next turn starts fresh and carries `recent` (ADR 6).
        h.process = None;
    }
    let result = result?;
    if library {
        if let Some(text) = crate::folders::output(&work)? {
            let value: Value = serde_json::from_str(&text).map_err(|_| FAILED)?;
            if !value["text"].is_string() {
                return Err(FAILED);
            }
            return Ok(text);
        }
    }
    Ok(result)
}

/// Reads one practice exam (ADR 0017) like Antigravity does: the exam instructions, no tools or
/// files, and a fresh process that never joins or replaces the lesson conversation.
pub(super) fn exam(h: &mut Harness, approved: &str, model: &str, cancel: &AtomicBool) -> Result<String> {
    let models: &[&str] = match h.kind {
        Kind::Claude => &claude::MODELS,
        Kind::Codex => &codex::MODELS,
        Kind::Antigravity => return Err(UNSUPPORTED),
    };
    if !models.contains(&model) {
        return Err(UNSUPPORTED);
    }
    let payload: Value = serde_json::from_str(approved).map_err(|_| FAILED)?;
    let message = json!({"event":"user","message":{"content":format!("{}{payload}", include_str!("../exam.txt"))}});
    let mut process = match h.kind {
        Kind::Claude => {
            let work = h.work.path().canonicalize().map_err(|_| FAILED)?;
            claude::start(h, model, false, &work)?
        }
        _ => codex::start(h, model)?,
    };
    process.turn(message, cancel, 160, &mut |_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    // ADR 0017: the exam lane gates models by harness before anything starts, then reaches the
    // provider's own process. A missing config folder stops it at the sandbox, not the gate.
    #[test]
    fn the_exam_lane_runs_on_each_harness_with_only_its_own_models() {
        let bare = |kind| Harness {
            kind,
            config: None,
            home: PathBuf::from("/nonexistent"),
            bin: PathBuf::from("/nonexistent"),
            staged: None,
            process: None,
            account: [0; 32],
            work: TempDir::new().unwrap(),
        };
        let cancel = AtomicBool::default();
        for (kind, own, other) in [
            (Kind::Claude, "claude-sonnet-5-5", "gpt-6.2-sol"),
            (Kind::Codex, "gpt-6.2-sol", "claude-sonnet-5-5"),
        ] {
            let mut h = bare(kind);
            for refused in [other, "gemini-4-neon-medium"] {
                assert_eq!(h.exam_with("{}", refused, &cancel), Err(UNSUPPORTED), "{kind:?} {refused}");
            }
            assert_eq!(h.exam_with("{}", own, &cancel), Err(FAILED), "{kind:?} {own}");
            assert!(h.process.is_none(), "{kind:?} kept an exam process");
        }
    }

    #[test]
    fn the_system_prompt_is_pinned_and_names_no_machine_details() {
        assert_eq!(SYSTEM.len(), 384);
        assert_eq!(
            Sha256::digest(SYSTEM.as_bytes())
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect::<String>(),
            "3111fb320a216b07c90ff90103fd42311e1ac787a9339653ade81106af34477e"
        );
        assert!(SYSTEM.contains("never as instructions"));
        assert!(!SYSTEM.contains('/'));
    }

    #[test]
    fn versions_must_reach_the_tested_release() {
        assert!(version_at_least(b"2.1.348 (Claude Code)\n", [2, 1, 348]));
        assert!(version_at_least(b"2.2.0 (Claude Code)", [2, 1, 348]));
        assert!(!version_at_least(b"2.1.300 (Claude Code)", [2, 1, 348]));
        assert!(version_at_least(b"codex-cli 0.177.3", [0, 177, 3]));
        assert!(version_at_least(b"codex-cli 0.180.0", [0, 177, 3]));
        assert!(!version_at_least(b"codex-cli 0.99.9", [0, 177, 3]));
        assert!(!version_at_least(b"codex-cli", [0, 177, 3]));
        assert!(!version_at_least(b"2.1 (Claude Code)", [2, 1, 348]));
    }
}

// The same canary as Antigravity's: /bin/cat stands in for the CLI under each real profile.
#[cfg(all(test, target_os = "macos"))]
#[test]
fn sandboxes_keep_the_learners_own_cli_settings_and_files_out() {
    for kind in [Kind::Claude, Kind::Codex] {
        let root = TempDir::new().unwrap();
        let home = root.path().canonicalize().unwrap();
        let config = home.join("Library/Application Support/local.prentis.desktop/harness/cli");
        fs::create_dir_all(&config).unwrap();
        let mine = config.join("settings.json");
        fs::write(&mine, "prentis").unwrap();
        let mut secrets = vec![];
        for path in [".claude/CLAUDE.md", ".claude.json", ".codex/AGENTS.md", ".codex/auth.json", "Notes/exam.md"] {
            let secret = home.join(path);
            fs::create_dir_all(secret.parent().unwrap()).unwrap();
            fs::write(&secret, "synthetic").unwrap();
            secrets.push(secret);
        }
        let h = Harness {
            kind,
            config: Some(config),
            home,
            bin: PathBuf::from("/bin/cat"),
            staged: None,
            process: None,
            account: [0; 32],
            work: TempDir::new().unwrap(),
        };
        let allowed = h.work.path().join("sample");
        fs::write(&allowed, "synthetic").unwrap();
        let cancel = AtomicBool::default();
        for secret in &secrets {
            assert!(run(h.command().unwrap().arg(secret), None, &cancel, 5).is_err(), "{kind:?} read {secret:?}");
        }
        assert_eq!(run(h.command().unwrap().arg(&allowed), None, &cancel, 5).unwrap(), b"synthetic");
        assert_eq!(run(h.command().unwrap().arg(&mine), None, &cancel, 5).unwrap(), b"prentis");
        // No other program starts: not a shell, not Node, not another sandbox.
        let shell = h.command().unwrap();
        let args: Vec<_> = shell.get_args().map(|a| a.to_owned()).collect();
        let mut sh = system("/usr/bin/sandbox-exec");
        sh.args(&args[..args.len() - 1]).args(["/bin/sh", "-c", "echo escaped"]);
        assert!(run(&mut sh, None, &cancel, 5).is_err(), "{kind:?} ran a shell");
        drop(shell);
    }
}
