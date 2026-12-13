// Interim CLI events become one of a few labels the app wrote. The reply is
// only scanned for its shape here: no model text leaves this module, and the
// renderer still receives nothing but the final, rechecked result.
use serde_json::Value;

const SCAN: usize = 64_000;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Phase {
    Thinking,
    Reading,
    Writing,
    Drawing,
    Practice,
    Walkthrough,
    Reference,
    Document,
    Checking,
}

impl Phase {
    pub fn label(self) -> &'static str {
        match self {
            Phase::Thinking => "Thinking",
            Phase::Reading => "Reading your files",
            Phase::Writing => "Writing",
            Phase::Drawing => "Designing a drawing",
            Phase::Practice => "Setting up practice",
            Phase::Walkthrough => "Preparing a walkthrough",
            Phase::Reference => "Preparing a reference",
            Phase::Document => "Opening your file",
            Phase::Checking => "Checking",
        }
    }
    fn rank(self) -> u8 {
        match self {
            Phase::Thinking => 0,
            Phase::Reading => 1,
            Phase::Writing => 2,
            Phase::Checking => 4,
            _ => 3,
        }
    }
}

pub struct Phases {
    phase: Phase,
    seen: String,
    full: bool,
}

impl Phases {
    pub fn new() -> Self {
        Self {
            phase: Phase::Thinking,
            seen: String::new(),
            full: false,
        }
    }

    /// The new phase when an event moves the turn on, otherwise nothing.
    /// A turn never returns to thinking or writing, and checking is final.
    pub fn next(&mut self, event: &Value) -> Option<Phase> {
        let found = match event["event"].as_str() {
            Some("result") => Phase::Checking,
            Some("step_update") => {
                let update = &event["step_update"];
                if update["step_type"] == "tool" {
                    let name = update["tool_name"]
                        .as_str()
                        .or_else(|| update["tool_info"]["name"].as_str());
                    if matches!(name, Some("read_file" | "view_file")) {
                        Phase::Reading
                    } else {
                        return None;
                    }
                } else {
                    let delta = update["text_delta"].as_str()?;
                    if update["step_type"] != "agent_response" {
                        return None;
                    }
                    // Past the cap the shape is no longer read; the label stays as it was.
                    self.full |= self.seen.len() + delta.len() > SCAN;
                    if !self.full {
                        self.seen.push_str(delta);
                    }
                    self.section().unwrap_or(Phase::Writing)
                }
            }
            _ => return None,
        };
        let moves = found.rank() > self.phase.rank()
            || (found.rank() == 3 && self.phase.rank() == 3 && found != self.phase);
        if !moves {
            return None;
        }
        self.phase = found;
        Some(found)
    }

    // The latest top-level section the reply has started, by key. Quotes inside
    // JSON strings are escaped, so `"tool":` only matches a key.
    fn section(&self) -> Option<Phase> {
        let mut best: Option<(usize, Phase)> = None;
        for (key, at) in [
            ("tool", values(&self.seen, "tool").last()),
            ("explanation", values(&self.seen, "explanation").last()),
            ("walkthrough", values(&self.seen, "walkthrough").last()),
            ("reference", values(&self.seen, "reference").last()),
            ("document", values(&self.seen, "document").last()),
        ] {
            let Some(at) = at else { continue };
            let phase = match key {
                "walkthrough" => Some(Phase::Walkthrough),
                "reference" => Some(Phase::Reference),
                "document" => Some(Phase::Document),
                _ => match kind_after(&self.seen[at..]) {
                    Some("canvas" | "plot" | "ode" | "diagram" | "demonstrate" | "compare") => {
                        Some(Phase::Drawing)
                    }
                    Some("beat" | "steps" | "quiz" | "cards") if key == "tool" => Some(Phase::Practice),
                    _ => None,
                },
            };
            if let Some(phase) = phase {
                if best.is_none_or(|(pos, _)| at > pos) {
                    best = Some((at, phase));
                }
            }
        }
        best.map(|(_, phase)| phase)
    }
}

// Where each `"key":` value starts, in order.
fn values<'a>(text: &'a str, key: &str) -> impl Iterator<Item = usize> + 'a {
    let quoted = format!("\"{key}\"");
    let mut from = 0;
    std::iter::from_fn(move || {
        while let Some(i) = text[from..].find(&quoted) {
            let end = from + i + quoted.len();
            from = end;
            let rest = &text[end..];
            let trimmed = rest.trim_start();
            if trimmed.starts_with(':') {
                return Some(end + (rest.len() - trimmed.len()) + 1);
            }
        }
        None
    })
}

fn kind_after(text: &str) -> Option<&str> {
    let start = values(text, "kind").next()?;
    let rest = text[start..].trim_start().strip_prefix('"')?;
    Some(&rest[..rest.find('"')?])
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn delta(text: &str) -> Value {
        json!({"event":"step_update","step_update":{"step_index":1,"state":"ACTIVE","step_type":"agent_response","text_delta":text}})
    }

    fn run(events: &[Value]) -> Vec<&'static str> {
        let mut phases = Phases::new();
        events
            .iter()
            .filter_map(|e| phases.next(e))
            .map(Phase::label)
            .collect()
    }

    #[test]
    fn a_canvas_reply_moves_from_writing_to_drawing_to_checking() {
        let events = [
            json!({"event":"init","init":{"model":"m"}}),
            json!({"event":"step_update","step_update":{"state":"DONE","step_type":"user_input"}}),
            delta("{\"text\":\"Drag the slider"),
            delta(" and watch.\",\"tool\":{\"ki"),
            delta("nd\":\"canvas\",\"title\":\"Dropped"),
            delta(" vs. thrown\"}}"),
            json!({"event":"result","result":{"status":"SUCCESS","response":"{}"}}),
        ];
        assert_eq!(
            run(&events),
            ["Writing", "Designing a drawing", "Checking"]
        );
    }

    #[test]
    fn a_tool_before_its_text_and_a_walkthrough_after_it_are_both_named() {
        let events = [
            delta("{\"tool\":{\"kind\":\"steps\",\"title\":\"t\",\"steps\":[]},"),
            delta("\"walkthrough\":{\"parts\":[]},\"text\":\"Try it\"}"),
        ];
        assert_eq!(
            run(&events),
            ["Setting up practice", "Preparing a walkthrough"]
        );
    }

    #[test]
    fn an_unknown_kind_or_a_point_stays_writing() {
        assert_eq!(
            run(&[delta("{\"text\":\"x\",\"tool\":{\"kind\":\"hologram\"}}")]),
            ["Writing"]
        );
        assert_eq!(
            run(&[delta("{\"text\":\"x\",\"explanation\":{\"kind\":\"point\"}}")]),
            ["Writing"]
        );
    }

    #[test]
    fn a_key_quoted_inside_the_text_is_not_a_section() {
        assert_eq!(
            run(&[delta("{\"text\":\"Say \\\"tool\\\": {\\\"kind\\\":\\\"quiz\\\"}\"}")]),
            ["Writing"]
        );
    }

    #[test]
    fn phases_never_go_back_and_checking_is_final() {
        let events = [
            delta("{\"tool\":{\"kind\":\"quiz\"}"),
            delta(",\"text\":\"more writing\""),
            json!({"event":"result","result":{}}),
            delta("{\"tool\":{\"kind\":\"canvas\"}}"),
        ];
        assert_eq!(run(&events), ["Setting up practice", "Checking"]);
    }

    #[test]
    fn an_oversized_reply_stops_being_scanned_but_still_reads_as_writing() {
        let big = "x".repeat(SCAN + 1);
        assert_eq!(
            run(&[delta(&big), delta("\",\"tool\":{\"kind\":\"canvas\"}}")]),
            ["Writing"]
        );
        let mut phases = Phases::new();
        phases.seen = "y".repeat(SCAN);
        assert_eq!(phases.next(&delta("\"tool\":{\"kind\":\"canvas\"}")), Some(Phase::Writing));
    }

    #[test]
    fn other_events_and_other_steps_say_nothing() {
        assert!(run(&[
            json!({"event":"message","message":{"content":"hi"}}),
            json!({"event":"step_update","step_update":{"step_type":"tool_call","text_delta":"\"tool\":{\"kind\":\"canvas\"}"}}),
        ])
        .is_empty());
    }

    #[test]
    fn library_file_reads_report_reading_your_files_and_never_go_back() {
        let read = |path: &str| {
            json!({"event":"step_update","step_update":{"state":"ACTIVE","step_type":"tool","tool_name":"read_file","tool_info":{"name":"read_file","parameters":{"Path":path}}}})
        };
        let write = json!({"event":"step_update","step_update":{"state":"ACTIVE","step_type":"tool","tool_name":"write_file","tool_info":{"name":"write_file","parameters":{"Path":"/tmp/Out/Next.json"}}}});
        let events = [
            read("/tmp/Library/Index.md"),
            read("/tmp/Library/Files/0.md"),
            write,
            delta("{\"text\":\"Look at the slope field.\",\"tool\":{\"kind\":\"ode\"}}"),
            read("/tmp/Library/Files/1.md"),
            json!({"event":"result","result":{"status":"SUCCESS","response":"{}"}}),
        ];
        assert_eq!(
            run(&events),
            ["Reading your files", "Designing a drawing", "Checking"]
        );
    }

    #[test]
    fn reference_and_document_sections_get_their_own_labels() {
        assert_eq!(
            run(&[
                delta("{\"text\":\"Placed formulas.\",\"reference\":{\"title\":\"Laplace\",\"sections\":[]}}"),
                json!({"event":"result","result":{"status":"SUCCESS","response":"{}"}}),
            ]),
            ["Preparing a reference", "Checking"]
        );
        assert_eq!(
            run(&[
                delta("{\"text\":\"Opened PDF.\",\"document\":{\"file\":\"Sheet.pdf\",\"page\":2}}"),
                json!({"event":"result","result":{"status":"SUCCESS","response":"{}"}}),
            ]),
            ["Opening your file", "Checking"]
        );
    }

    #[test]
    fn only_app_labels_leave_the_classifier() {
        let labels = [
            Phase::Thinking,
            Phase::Reading,
            Phase::Writing,
            Phase::Drawing,
            Phase::Practice,
            Phase::Walkthrough,
            Phase::Reference,
            Phase::Document,
            Phase::Checking,
        ]
        .map(Phase::label);
        let secret = "ZEBRA-42";
        let events = [
            delta(&format!("{{\"text\":\"{secret}\",\"tool\":{{\"kind\":\"canvas\",\"title\":\"{secret}\"}}")),
            json!({"event":"result","result":{"response":secret}}),
        ];
        for label in run(&events) {
            assert!(labels.contains(&label) && !label.contains(secret));
        }
    }
}
