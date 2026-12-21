// One outstanding user event at a time. The CLI owns the conversation and
// stays alive between results. No external history files or resume tokens.
use super::phase::Phases;
use super::*;
use std::io::{BufRead, BufReader};
use std::process::Child;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, TryRecvError};

const LIMIT: usize = 4_000_000;

pub(super) struct Conversation {
    child: Child,
    events: Receiver<Vec<u8>>,
    input: Input,
}

/// How a user event reaches the CLI. Antigravity and Claude Code keep stdin open between
/// turns; `codex exec` reads one prompt to end of input and answers once (ADR 15).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(super) enum Input {
    Antigravity,
    Claude,
    Codex,
}
impl Input {
    fn encode(self, message: &Value) -> (Vec<u8>, bool) {
        let content = &message["message"]["content"];
        match self {
            Input::Antigravity => (format!("{message}\n").into_bytes(), false),
            Input::Claude => (
                format!("{}\n", json!({"type":"user","message":{"role":"user","content":content}})).into_bytes(),
                false,
            ),
            Input::Codex => (content.as_str().unwrap_or_default().as_bytes().to_vec(), true),
        }
    }
}

/// Turns another CLI's events into the Antigravity events the turn loop reads, so phases,
/// timing and `reply` stay one implementation. Anything unexpected becomes a failed result.
pub(super) trait Translate: Send {
    fn push(&mut self, event: Value) -> Vec<Value>;
}
pub(super) fn failed(status: &str) -> Value {
    json!({"event":"result","result":{"status":status}})
}

impl Conversation {
    pub fn start(command: &mut Command) -> Result<Self> {
        Self::start_as(command, Input::Antigravity, None)
    }

    pub fn start_as(command: &mut Command, input: Input, mut translate: Option<Box<dyn Translate>>) -> Result<Self> {
        let mut child = command
            .process_group(0)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| FAILED)?;
        let mut stdout = BufReader::new(child.stdout.take().unwrap());
        let (send, events) = mpsc::sync_channel(1);
        std::thread::spawn(move || loop {
            let mut line = Vec::new();
            match stdout
                .by_ref()
                .take(LIMIT as u64 + 1)
                .read_until(b'\n', &mut line)
            {
                Ok(n) if n <= LIMIT && line.last() == Some(&b'\n') => {
                    let lines = match translate.as_mut() {
                        None => vec![line],
                        Some(t) => match serde_json::from_slice::<Value>(&line) {
                            Ok(event) => t.push(event),
                            Err(_) => vec![failed("ERROR")],
                        }
                        .into_iter()
                        .map(|event| format!("{event}\n").into_bytes())
                        .collect(),
                    };
                    if lines.into_iter().any(|line| send.send(line).is_err()) {
                        break;
                    }
                }
                _ => break,
            }
        });
        Ok(Self { child, events, input })
    }

    #[cfg(test)]
    pub fn id(&self) -> u32 {
        self.child.id()
    }

    pub fn idle(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
            && matches!(self.events.try_recv(), Err(TryRecvError::Empty))
    }

    pub fn turn(
        &mut self,
        message: Value,
        cancel: &AtomicBool,
        seconds: u64,
        on_phase: &mut dyn FnMut(&'static str),
    ) -> Result<String> {
        self.turn_streaming(message, cancel, seconds, on_phase, &mut |_| ())
    }

    /// Like `turn`, also passing each piece of the reply text as it arrives.
    pub fn turn_streaming(
        &mut self,
        message: Value,
        cancel: &AtomicBool,
        seconds: u64,
        on_phase: &mut dyn FnMut(&'static str),
        on_text: &mut dyn FnMut(&str),
    ) -> Result<String> {
        if cancel.load(Ordering::SeqCst) || !self.idle() {
            return Err(FAILED);
        }
        let start = Instant::now();
        // A stalled child may stop reading a large prompt. Keep cancellation
        // independent of pipe capacity and recover stdin for the next turn.
        let mut pipe = self.child.stdin.take().ok_or(FAILED)?;
        let (tx, rx) = mpsc::channel();
        let (input, close) = self.input.encode(&message);
        std::thread::spawn(move || {
            // A one-shot CLI starts only once its input ends, so its pipe is dropped here.
            if pipe.write_all(&input).is_ok() && !close {
                let _ = tx.send(pipe);
            }
        });
        let mut bytes = Vec::new();
        let mut phases = Phases::new();
        let mut first_text = false;
        while !cancel.load(Ordering::SeqCst) && start.elapsed() < Duration::from_secs(seconds) {
            let line = match self.events.recv_timeout(Duration::from_millis(35)) {
                Err(RecvTimeoutError::Timeout) => continue,
                Err(_) => break,
                Ok(line) => line,
            };
            if bytes.len() + line.len() > LIMIT {
                break;
            }
            let event: Value = serde_json::from_slice(&line).map_err(|_| FAILED)?;
            bytes.extend_from_slice(&line);
            timing(&event, start, &mut first_text);
            let step = &event["step_update"];
            if step["step_type"] == "agent_response" {
                if let Some(delta) = step["text_delta"].as_str() {
                    on_text(delta);
                }
            }
            if let Some(phase) = phases.next(&event) {
                on_phase(phase.label());
            }
            if event["event"] == "result" {
                if !close {
                    self.child.stdin = Some(
                        rx.recv_timeout(Duration::from_secs(1))
                            .map_err(|_| FAILED)?,
                    );
                }
                if cancel.load(Ordering::SeqCst) {
                    break;
                }
                return reply(&bytes);
            }
        }
        Err(FAILED)
    }

    #[cfg(test)]
    pub fn turn_observed(
        &mut self,
        message: Value,
        cancel: &AtomicBool,
        seconds: u64,
    ) -> Result<(String, Vec<(u128, Value)>)> {
        if cancel.load(Ordering::SeqCst) || !self.idle() {
            return Err(FAILED);
        }
        let start = Instant::now();
        let mut pipe = self.child.stdin.take().ok_or(FAILED)?;
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            if writeln!(pipe, "{message}").is_ok() {
                let _ = tx.send(pipe);
            }
        });
        let mut bytes = Vec::new();
        let mut observed = Vec::new();
        while !cancel.load(Ordering::SeqCst) && start.elapsed() < Duration::from_secs(seconds) {
            let line = match self.events.recv_timeout(Duration::from_millis(35)) {
                Err(RecvTimeoutError::Timeout) => continue,
                Err(_) => break,
                Ok(line) => line,
            };
            if bytes.len() + line.len() > LIMIT {
                break;
            }
            let event: Value = serde_json::from_slice(&line).map_err(|_| FAILED)?;
            bytes.extend_from_slice(&line);
            observed.push((start.elapsed().as_millis(), event.clone()));
            if event["event"] == "result" {
                self.child.stdin = Some(
                    rx.recv_timeout(Duration::from_secs(1))
                        .map_err(|_| FAILED)?,
                );
                if cancel.load(Ordering::SeqCst) {
                    break;
                }
                return Ok((reply(&bytes)?, observed));
            }
        }
        Err(FAILED)
    }
}

impl Drop for Conversation {
    fn drop(&mut self) {
        if matches!(self.child.try_wait(), Ok(None)) {
            // SAFETY: process_group(0) made this unreaped child its group leader.
            unsafe {
                libc::kill(-(self.child.id() as i32), libc::SIGKILL);
            }
            let _ = self.child.wait();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn one_result_per_turn_and_stop_discards_output() {
        let mut cli = Conversation::start(Command::new("/bin/sh").args([
            "-c",
            r#"
            while read line; do
                echo '{"event":"step_update"}'
                echo '{"event":"result","result":{"status":"SUCCESS","response":"ok"}}'
            done"#,
        ]))
        .unwrap();
        let cancel = AtomicBool::default();
        let mut phases = Vec::new();
        for i in 0..3 {
            assert_eq!(
                cli.turn(json!(i), &cancel, 2, &mut |p| phases.push(p)).unwrap(),
                "ok"
            )
        }
        // Each turn starts thinking again, so each result reports checking.
        assert_eq!(phases, ["Checking"; 3]);
        cancel.store(true, Ordering::SeqCst);
        assert!(cli.turn(json!(4), &cancel, 2, &mut |_| ()).is_err());
    }

    struct Echo;
    impl Translate for Echo {
        fn push(&mut self, event: Value) -> Vec<Value> {
            vec![json!({"event":"result","result":{"status":"SUCCESS","response":event["said"]}})]
        }
    }
    #[test]
    fn a_one_shot_cli_gets_only_the_text_and_answers_after_its_input_ends() {
        // `cat` returns only at end of input, so this hangs unless the pipe is closed.
        let mut cli = Conversation::start_as(
            Command::new("/bin/sh").args(["-c", r#"text=$(cat); printf '{"said":"%s"}\n' "$text""#]),
            Input::Codex,
            Some(Box::new(Echo)),
        )
        .unwrap();
        let message = json!({"event":"user","message":{"content":"hello"}});
        assert_eq!(cli.turn(message, &AtomicBool::default(), 5, &mut |_| ()).unwrap(), "hello");
    }

    #[test]
    fn claude_gets_a_user_message_and_malformed_output_fails() {
        let (bytes, close) = Input::Claude.encode(&json!({"event":"user","message":{"content":"hi"}}));
        assert!(!close);
        assert_eq!(
            serde_json::from_slice::<Value>(&bytes).unwrap(),
            json!({"type":"user","message":{"role":"user","content":"hi"}})
        );
        let mut cli = Conversation::start_as(
            Command::new("/bin/sh").args(["-c", "read line; echo not-json; sleep 5"]),
            Input::Claude,
            Some(Box::new(Echo)),
        )
        .unwrap();
        let message = json!({"event":"user","message":{"content":"hi"}});
        assert!(cli.turn(message, &AtomicBool::default(), 3, &mut |_| ()).is_err());
    }
}

// Development builds log where a teacher turn's time goes: tool calls by name,
// the first reply text and the end. Never paths, arguments or content.
fn timing(event: &Value, start: Instant, first_text: &mut bool) {
    if !cfg!(debug_assertions) {
        return;
    }
    let ms = start.elapsed().as_millis();
    let step = &event["step_update"];
    if step["step_type"] == "tool" && step["state"] == "ACTIVE" {
        if let Some(tool) = step["tool_name"].as_str().filter(|t| t.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')) {
            eprintln!("[teacher-timing] {ms} ms tool {tool}");
        }
    } else if step["step_type"] == "agent_response" && step["text_delta"].is_string() && !*first_text {
        *first_text = true;
        eprintln!("[teacher-timing] {ms} ms first reply text");
    } else if event["event"] == "result" {
        eprintln!("[teacher-timing] {ms} ms done");
    }
}
