// Claude Code, the learner's own signed binary on their Claude plan (ADR 15). It runs headless
// with stream-json in and out, keeps one live process per lane like Antigravity, and starts
// from Prentis's own CLAUDE_CONFIG_DIR, so no CLAUDE.md, memory, hooks, plugins, MCP servers
// or past sessions of the learner's are reachable.
use super::cli;
use super::conversation::{failed, Conversation, Input, Translate};
use super::*;

pub const MODELS: [&str; 3] = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"];
const PROFILE: &str = include_str!("../claude.sb");
const TESTED: [u64; 3] = [2, 1, 348];
const REQUIREMENT: &str = r#"-R=anchor apple generic and identifier "com.anthropic.claude-code" and certificate leaf[subject.OU] = "Q6L2SF6YDW""#;
pub(super) const UNSUPPORTED_CLAUDE: &str =
    "Use the signed Claude Code 2.1.348 or later, installed from Anthropic.";
/// The only tools a folder lesson gets, each limited to its own path by permission rules.
const LIBRARY_TOOLS: [&str; 2] = ["Read", "Write"];

pub(super) fn locate(home: &Path) -> Result<PathBuf> {
    for path in [
        home.join(".local/bin/claude"),
        PathBuf::from("/opt/homebrew/bin/claude"),
        PathBuf::from("/usr/local/bin/claude"),
    ] {
        if let Ok(bin) = path.canonicalize() {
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
    .map_err(|_| UNSUPPORTED_CLAUDE)?;
    Ok(())
}

pub(super) fn command(h: &Harness) -> Result<Command> {
    let work = h.work.path().canonicalize().map_err(|_| FAILED)?;
    let config = h.config.clone().ok_or(FAILED)?;
    let mut cmd = cli::sandboxed(
        h,
        PROFILE,
        &[("CLAUDE_CONFIG_DIR", &config), ("CLAUDE_CODE_TMPDIR", &work)],
    )?;
    // Keep the binary fixed during a session and skip telemetry and other optional traffic.
    cmd.env("DISABLE_AUTOUPDATER", "1")
        .env("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1");
    Ok(cmd)
}

/// Signed in with a Claude plan through Anthropic's own flow, never an API key or a cloud
/// provider (those would move billing). Returns the stable account fields to fingerprint.
fn plan_account(status: &[u8]) -> Option<Vec<u8>> {
    let data: Value = serde_json::from_slice(status).ok()?;
    (data["loggedIn"] == true && data["authMethod"] == "claude.ai" && data["apiProvider"] == "firstParty")
        .then(|| json!([data["orgId"], data["email"]]).to_string().into_bytes())
}

pub(super) fn check(h: &mut Harness, cancel: &AtomicBool) -> Result<&'static str> {
    verify(&h.bin, cancel)?;
    let (version, status, took) = cli::status(h, &["auth", "status"], cancel)?;
    if !cli::version_at_least(&version, TESTED) {
        return Err(UNSUPPORTED_CLAUDE);
    }
    let Some(status) = login_state(status, took, cancel)? else {
        return Ok("signedOut");
    };
    let Some(account) = plan_account(&status) else {
        return Ok("signedOut");
    };
    h.account = Sha256::digest(&account).into();
    // Claude reports plan limits per turn, so a turn that would need extra usage is refused.
    Ok("ready")
}

pub(super) fn setup(h: &mut Harness, action: &str, cancel: &AtomicBool) -> Result<&'static str> {
    if action == "login" {
        verify(&h.bin, cancel)?;
        let config = h.config.clone().ok_or(FAILED)?;
        cli::login(h, ("CLAUDE_CONFIG_DIR", &config), &["auth", "login", "--claudeai"], cancel)?;
    }
    match check(h, cancel) {
        Err(UNSUPPORTED_CLAUDE) => Ok("incompatible"),
        x => x,
    }
}

pub(super) fn start(h: &Harness, model: &str, library: bool, work: &Path) -> Result<Conversation> {
    let dir = work.to_str().ok_or(FAILED)?;
    let mut cmd = command(h)?;
    cmd.args([
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        "--model",
        model,
        "--safe-mode",
        "--strict-mcp-config",
        "--no-session-persistence",
        "--disable-slash-commands",
        "--permission-mode",
        "dontAsk",
        "--system-prompt",
        cli::SYSTEM,
        "--tools",
    ]);
    if library {
        cmd.arg(LIBRARY_TOOLS.join(","))
            .arg("--allowedTools")
            .arg(format!("Read(/{dir}/Library/**)"))
            .arg(format!("Write(/{dir}/Out/Next.json)"));
    } else {
        cmd.arg("");
    }
    let tools: &[&str] = if library { &LIBRARY_TOOLS } else { &[] };
    Conversation::start_as(&mut cmd, Input::Claude, Some(Box::new(Events::new(model, tools))))
}

/// Claude's stream-json events as Antigravity events. The session must start with exactly the
/// tools Prentis allowed, no MCP servers or skills, no API key and the requested model, and
/// every reply must come from that model. Extra paid usage fails the turn.
pub(super) struct Events {
    model: String,
    tools: Vec<String>,
    // The process starts once and answers many turns: init is checked once, a failure ends it.
    checked: bool,
    over: bool,
}
impl Events {
    pub fn new(model: &str, tools: &[&str]) -> Self {
        Self {
            model: model.to_owned(),
            tools: tools.iter().map(|t| t.to_string()).collect(),
            checked: false,
            over: false,
        }
    }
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
        match event["type"].as_str() {
            Some("system") if event["subtype"] == "init" => {
                let mut tools: Vec<String> = event["tools"]
                    .as_array()
                    .map(|t| t.iter().filter_map(|n| n.as_str().map(String::from)).collect())
                    .unwrap_or_else(|| vec!["?".into()]);
                tools.sort();
                let mut wanted = self.tools.clone();
                wanted.sort();
                let empty = |key: &str| event[key].as_array().is_some_and(|a| a.is_empty());
                if tools != wanted
                    || !empty("mcp_servers")
                    || !empty("skills")
                    || event["apiKeySource"] != "none"
                    || event["model"] != self.model.as_str()
                {
                    return self.fail("ERROR");
                }
                self.checked = true;
                vec![json!({"event":"init"})]
            }
            Some("rate_limit_event") => {
                let info = &event["rate_limit_info"];
                if info["isUsingOverage"] == true {
                    return self.fail("ERROR");
                }
                if info["status"] == "rejected" {
                    return self.fail("QUOTA");
                }
                vec![]
            }
            Some("stream_event") => {
                let inner = &event["event"];
                match inner["type"].as_str() {
                    Some("content_block_delta") if inner["delta"]["type"] == "text_delta" => inner["delta"]["text"]
                        .as_str()
                        .map(|text| vec![json!({"event":"step_update","step_update":{"step_type":"agent_response","text_delta":text}})])
                        .unwrap_or_default(),
                    Some("content_block_start") if inner["content_block"]["type"] == "tool_use" => {
                        let name = match inner["content_block"]["name"].as_str() {
                            Some("Read") => "read_file",
                            Some("Write") => "write_file",
                            _ => "other",
                        };
                        vec![json!({"event":"step_update","step_update":{"step_type":"tool","state":"ACTIVE","tool_name":name}})]
                    }
                    _ => vec![],
                }
            }
            // A signed-out or failed call answers as model "<synthetic>", which fails here.
            Some("assistant") if event["message"]["model"] != self.model.as_str() => self.fail("ERROR"),
            Some("result") => match event["result"].as_str() {
                // No reply counts before the session proved its tools, model and route.
                Some(text) if self.checked && event["subtype"] == "success" && event["is_error"] != true => {
                    vec![json!({"event":"result","result":{"status":"SUCCESS","response":text}})]
                }
                _ => self.fail("ERROR"),
            },
            _ => vec![],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(events: &mut Events, lines: &[Value]) -> Vec<Value> {
        lines.iter().flat_map(|e| events.push(e.clone())).collect()
    }
    fn init(tools: Value, model: &str) -> Value {
        json!({"type":"system","subtype":"init","tools":tools,"mcp_servers":[],"skills":[],"apiKeySource":"none","model":model})
    }
    fn result_of(out: &[Value]) -> Result<String> {
        reply(
            out.iter()
                .map(|e| format!("{e}\n"))
                .collect::<String>()
                .as_bytes(),
        )
    }

    #[test]
    fn a_clean_turn_streams_text_and_ends_with_one_reply() {
        let mut events = Events::new("claude-haiku-5-5", &[]);
        let out = run(
            &mut events,
            &[
                init(json!([]), "claude-haiku-5-5"),
                json!({"type":"rate_limit_event","rate_limit_info":{"status":"allowed","isUsingOverage":false}}),
                json!({"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"o"}}}),
                json!({"type":"assistant","message":{"model":"claude-haiku-5-5"}}),
                json!({"type":"result","subtype":"success","is_error":false,"result":"ok"}),
            ],
        );
        assert_eq!(out[1]["step_update"]["text_delta"], "o");
        assert_eq!(result_of(&out), Ok("ok".into()));
    }

    #[test]
    fn ambient_tools_extra_usage_api_keys_or_another_model_fail_closed() {
        for bad in [
            init(json!(["Bash"]), "claude-haiku-5-5"),
            json!({"type":"system","subtype":"init","tools":[],"mcp_servers":["x"],"skills":[],"apiKeySource":"none","model":"claude-haiku-5-5"}),
            json!({"type":"system","subtype":"init","tools":[],"mcp_servers":[],"skills":[],"apiKeySource":"ANTHROPIC_API_KEY","model":"claude-haiku-5-5"}),
            init(json!([]), "claude-opus-5-5"),
            json!({"type":"rate_limit_event","rate_limit_info":{"status":"allowed","isUsingOverage":true}}),
            json!({"type":"assistant","message":{"model":"<synthetic>"}}),
            json!({"type":"result","subtype":"error_during_execution","is_error":true}),
        ] {
            let mut events = Events::new("claude-haiku-5-5", &[]);
            let out = run(
                &mut events,
                &[bad.clone(), json!({"type":"result","subtype":"success","result":"late"})],
            );
            assert!(result_of(&out).is_err(), "{bad}");
        }
    }

    #[test]
    fn one_process_answers_many_turns_but_never_before_its_init() {
        let mut events = Events::new("claude-haiku-5-5", &[]);
        let ok = json!({"type":"result","subtype":"success","is_error":false,"result":"ok"});
        assert_eq!(result_of(&run(&mut events, &[init(json!([]), "claude-haiku-5-5"), ok.clone()])), Ok("ok".into()));
        assert_eq!(result_of(&run(&mut events, &[ok.clone()])), Ok("ok".into()));
        let mut fresh = Events::new("claude-haiku-5-5", &[]);
        assert!(result_of(&run(&mut fresh, &[ok])).is_err());
    }

    #[test]
    fn a_rejected_plan_limit_reports_out_of_quota() {
        let mut events = Events::new("claude-sonnet-5-5", &[]);
        let out = run(
            &mut events,
            &[json!({"type":"rate_limit_event","rate_limit_info":{"status":"rejected","isUsingOverage":false}})],
        );
        assert_eq!(result_of(&out), Err(OUT_OF_QUOTA));
    }

    #[test]
    fn a_folder_lesson_starts_with_exactly_read_and_write() {
        let mut events = Events::new("claude-sonnet-5-5", &LIBRARY_TOOLS);
        let out = run(&mut events, &[init(json!(["Write", "Read"]), "claude-sonnet-5-5")]);
        assert_eq!(out, vec![json!({"event":"init"})]);
        let mut events = Events::new("claude-sonnet-5-5", &LIBRARY_TOOLS);
        assert!(result_of(&run(&mut events, &[init(json!(["Read", "Write", "Glob"]), "claude-sonnet-5-5")])).is_err());
    }

    #[test]
    fn only_a_claude_plan_sign_in_counts() {
        assert!(plan_account(br#"{"loggedIn":true,"authMethod":"claude.ai","apiProvider":"firstParty","orgId":"o","email":"e"}"#).is_some());
        for other in [
            r#"{"loggedIn":false,"authMethod":"none","apiProvider":"firstParty"}"#,
            r#"{"loggedIn":true,"authMethod":"console","apiProvider":"firstParty"}"#,
            r#"{"loggedIn":true,"authMethod":"claude.ai","apiProvider":"bedrock"}"#,
            "not json",
        ] {
            assert!(plan_account(other.as_bytes()).is_none(), "{other}");
        }
    }

    #[test]
    fn the_sandbox_admits_only_the_binary_config_and_turn_folder() {
        assert!(PROFILE.contains(r#"(deny process-exec (require-not (literal (param "BIN"))))"#));
        assert!(PROFILE.contains(r#"(allow file-read-data file-write* (subpath (param "WORK")) (subpath (param "CONFIG")))"#));
        let mut found: Vec<&str> = PROFILE
            .split("(subpath \"")
            .skip(1)
            .filter_map(|part| part.split('"').next())
            .collect();
        found.sort();
        let mut roots = DENIED_ROOTS.to_vec();
        roots.sort();
        assert_eq!(found, roots);
    }
}
