// Codex, the learner's own signed binary on their ChatGPT plan (ADR 15). `codex exec --json`
// answers one prompt per process with no saved session; each turn starts fresh and carries
// recent turns, as a fresh Antigravity process does (ADR 6). Its home is Prentis's own
// CODEX_HOME, so no AGENTS.md, config, skills, plugins, MCP servers or sessions of the
// learner's load. Its code-mode, shell and helper processes cannot start in the sandbox, and
// its web search is off; anything that still looks like browsing or an external tool fails.
use super::cli;
use super::conversation::{failed, Conversation, Input, Translate};
use super::*;

pub const MODELS: [&str; 3] = ["gpt-6-luna", "gpt-6.2-sol", "gpt-6.3-astra"];
const PROFILE: &str = include_str!("../codex.sb");
const TESTED: [u64; 3] = [0, 177, 3];
const REQUIREMENT: &str = r#"-R=anchor apple generic and identifier "codex" and certificate leaf[subject.OU] = "2DC432GLL2""#;
pub(super) const UNSUPPORTED_CODEX: &str =
    "Use the signed Codex CLI 0.177.3 or later, installed from OpenAI.";
const OFF: [&str; 12] = [
    "shell_tool",
    "unified_exec",
    "code_mode_host",
    "multi_agent",
    "hooks",
    "plugins",
    "image_generation",
    "apps",
    "browser_use",
    "computer_use",
    "view_image",
    "shell_snapshot",
];

/// The signed native binary. A Homebrew cask links it directly; the npm package links a Node
/// launcher, whose bundled native binary is used instead so Node never runs.
pub(super) fn locate() -> Result<PathBuf> {
    let (package, triple) = if cfg!(target_arch = "aarch64") {
        ("codex-darwin-arm64", "aarch64-apple-darwin")
    } else {
        ("codex-darwin-x64", "x86_64-apple-darwin")
    };
    for link in ["/opt/homebrew/bin/codex", "/usr/local/bin/codex"] {
        let Ok(found) = Path::new(link).canonicalize() else {
            continue;
        };
        let bin = if found.extension().is_some_and(|e| e == "js") {
            let Some(root) = found.parent().and_then(Path::parent) else {
                continue;
            };
            root.join("node_modules/@openai")
                .join(package)
                .join("vendor")
                .join(triple)
                .join("bin/codex")
        } else {
            found
        };
        if let Ok(bin) = bin.canonicalize() {
            if bin.is_file() {
                return Ok(bin);
            }
        }
    }
    Err("missing")
}

fn verify(bin: &Path, cancel: &AtomicBool) -> Result<()> {
    run(
        system("/usr/bin/codesign")
            .args(["--verify", "--strict", REQUIREMENT])
            .arg(bin),
        None,
        cancel,
        12,
    )
    .map_err(|_| UNSUPPORTED_CODEX)?;
    Ok(())
}

pub(super) fn command(h: &Harness) -> Result<Command> {
    let config = h.config.clone().ok_or(FAILED)?;
    cli::sandboxed(h, PROFILE, &[("CODEX_HOME", &config)])
}

/// Only a ChatGPT sign-in: an API key would move the learner onto API billing.
fn chatgpt(status: &[u8]) -> bool {
    String::from_utf8_lossy(status).trim() == "Logged in using ChatGPT"
}

pub(super) fn check(h: &mut Harness, cancel: &AtomicBool) -> Result<&'static str> {
    verify(&h.bin, cancel)?;
    let (version, status, took) = cli::status(h, &["login", "status"], cancel)?;
    if !cli::version_at_least(&version, TESTED) {
        return Err(UNSUPPORTED_CODEX);
    }
    match login_state(status, took, cancel)? {
        Some(status) if chatgpt(&status) => {
            h.account = Sha256::digest(&status).into();
            Ok("ready")
        }
        _ => Ok("signedOut"),
    }
}

pub(super) fn setup(h: &mut Harness, action: &str, cancel: &AtomicBool) -> Result<&'static str> {
    if action == "login" {
        verify(&h.bin, cancel)?;
        let config = h.config.clone().ok_or(FAILED)?;
        cli::login(h, ("CODEX_HOME", &config), &["login"], cancel)?;
    }
    match check(h, cancel) {
        Err(UNSUPPORTED_CODEX) => Ok("incompatible"),
        x => x,
    }
}

pub(super) fn args(model: &str) -> Vec<String> {
    let mut args: Vec<String> = [
        "exec",
        "--json",
        "--ephemeral",
        "--skip-git-repo-check",
        "--ignore-rules",
        "--color",
        "never",
        "--sandbox",
        "read-only",
        "-m",
        model,
        "-c",
        r#"web_search="disabled""#,
        "-c",
        r#"approval_policy="never""#,
    ]
    .map(String::from)
    .to_vec();
    for feature in OFF {
        args.extend(["--disable".into(), feature.into()]);
    }
    // The prompt arrives on stdin, never in argv.
    args.push("-".into());
    args
}

pub(super) fn start(h: &Harness, model: &str) -> Result<Conversation> {
    let mut cmd = command(h)?;
    cmd.args(args(model));
    Conversation::start_as(&mut cmd, Input::Codex, Some(Box::new(Events::default())))
}

/// `codex exec --json` events as Antigravity events. The final agent message is the reply.
#[derive(Default)]
pub(super) struct Events {
    last: Option<String>,
    over: bool,
}
impl Events {
    fn fail(&mut self, status: &str) -> Vec<Value> {
        self.over = true;
        vec![failed(status)]
    }
}
impl Translate for Events {
    fn push(&mut self, event: Value) -> Vec<Value> {
        if self.over {
            return vec![];
        }
        let item = &event["item"];
        match event["type"].as_str() {
            Some("thread.started") => vec![json!({"event":"init"})],
            Some("item.started" | "item.updated" | "item.completed") => match item["type"].as_str() {
                // Browsing or an outside tool means isolation did not hold.
                Some("web_search" | "mcp_tool_call") => self.fail("ERROR"),
                Some("agent_message") if event["type"] == "item.completed" => {
                    let Some(text) = item["text"].as_str() else {
                        return self.fail("ERROR");
                    };
                    self.last = Some(text.to_owned());
                    vec![json!({"event":"step_update","step_update":{"step_type":"agent_response","text_delta":text}})]
                }
                _ => vec![],
            },
            Some("turn.completed") => {
                self.over = true;
                match self.last.take() {
                    Some(text) => vec![json!({"event":"result","result":{"status":"SUCCESS","response":text}})],
                    None => vec![failed("ERROR")],
                }
            }
            Some("turn.failed" | "error") => {
                let message = event["error"]["message"]
                    .as_str()
                    .or_else(|| event["message"].as_str())
                    .unwrap_or_default()
                    .to_ascii_lowercase();
                // Only a reported plan limit names quota; Prentis never reads other output.
                if message.contains("usage limit") || message.contains("rate limit") {
                    self.fail("QUOTA")
                } else {
                    self.fail("ERROR")
                }
            }
            _ => vec![],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn result_of(lines: &[Value]) -> Result<String> {
        let mut events = Events::default();
        let out: String = lines
            .iter()
            .flat_map(|e| events.push(e.clone()))
            .map(|e| format!("{e}\n"))
            .collect();
        reply(out.as_bytes())
    }

    #[test]
    fn the_final_agent_message_is_the_reply() {
        assert_eq!(
            result_of(&[
                json!({"type":"thread.started","thread_id":"t"}),
                json!({"type":"turn.started"}),
                json!({"type":"item.completed","item":{"type":"reasoning","text":"…"}}),
                json!({"type":"item.completed","item":{"type":"agent_message","text":"draft"}}),
                json!({"type":"item.completed","item":{"type":"agent_message","text":"ok"}}),
                json!({"type":"turn.completed","usage":{}}),
            ]),
            Ok("ok".into())
        );
    }

    #[test]
    fn browsing_outside_tools_failures_and_silence_fail_closed() {
        for bad in [
            json!({"type":"item.started","item":{"type":"web_search","query":"x"}}),
            json!({"type":"item.started","item":{"type":"mcp_tool_call"}}),
            json!({"type":"turn.failed","error":{"message":"boom"}}),
            json!({"type":"error","message":"stream closed"}),
        ] {
            assert_eq!(
                result_of(&[
                    json!({"type":"item.completed","item":{"type":"agent_message","text":"early"}}),
                    bad.clone(),
                    json!({"type":"turn.completed"}),
                ]),
                Err(FAILED),
                "{bad}"
            );
        }
        assert_eq!(result_of(&[json!({"type":"turn.completed"})]), Err(FAILED));
    }

    #[test]
    fn a_reported_usage_limit_is_out_of_quota() {
        assert_eq!(
            result_of(&[json!({"type":"turn.failed","error":{"message":"You've hit your usage limit."}})]),
            Err(OUT_OF_QUOTA)
        );
    }

    #[test]
    fn only_a_chatgpt_sign_in_counts() {
        assert!(chatgpt(b"Logged in using ChatGPT\n"));
        assert!(!chatgpt(b"Logged in using an API key - sk-..."));
        assert!(!chatgpt(b"Not logged in"));
    }

    #[test]
    fn web_search_tools_and_helpers_are_off_and_the_prompt_stays_out_of_argv() {
        let args = args("gpt-6-luna");
        assert!(args.windows(2).any(|w| w == ["-c", r#"web_search="disabled""#]));
        assert!(args.windows(2).any(|w| w == ["--sandbox", "read-only"]));
        assert!(args.contains(&"--ephemeral".to_string()));
        for feature in ["shell_tool", "code_mode_host", "multi_agent", "hooks", "plugins", "apps"] {
            assert!(args.windows(2).any(|w| w == ["--disable", feature]), "{feature}");
        }
        assert_eq!(args.last().map(String::as_str), Some("-"));
        assert!(PROFILE.contains(r#"(deny process-exec (require-not (literal (param "BIN"))))"#));
        assert!(!PROFILE.contains("allow process-exec"));
    }
}
