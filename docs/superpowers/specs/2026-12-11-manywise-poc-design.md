# Manywise: an interactive teacher that remembers

**Agreed proof of concept · December 11, 2026** · [Vocabulary](../../../GLOSSARY.md) · [Architecture](../../../ARCHITECTURE.md) · [Implementation plan](../plans/2026-12-11-manywise-poc.md)

## What we need to prove

Take a real set of course notes, work through a hard idea with a teacher who can see the learner’s decisions, then return in a new thread and try an unfamiliar problem without explaining the backstory. Would you choose Manywise over your current chat and separate browser workflow for the next exam?

The unit of value is a learning interaction. A simulation earns its place if something the learner does in it changes what the teacher does next. A saved conversation earns its place if tomorrow’s lesson is better because of it.

**Agreed direction.** Desktop first, existing AI subscription where authorized, subjects and persistent threads, an editable learning path, and a shared place to work. Active guidance is the default. Asking basic questions, reading quietly, changing direction and taking breaks must always be welcome. The learner owns the history independently of the model.

**Choice of scope.** Building the library and planner first would prove organization but leave the teaching risk untouched. A standalone simulation would prove interaction but not continuity. We chose a narrow end-to-end proof of concept. The first trial is one operating systems unit across two study days, not a complete course. Its thresholds and review intervals are trial criteria, not universal claims.

## The first lesson

1. Create **Operating Systems**. Set the goal “reason through unfamiliar synchronization problems,” mark it as schoolwork, and enter the exam date. Drop in lecture slides exported as PDF, notes and a practice test. Manywise proposes a short path, including “distinguish spinning from sleeping” and “spot a missed wake-up.” Open the cited slide, correct a prerequisite, and start with the second skill.
2. The teacher opens a timeline with a worker and a notifier. The rule is explicit: a notification wakes current waiters only; no notification is queued. The worker checks an empty queue. An item arrives and the notifier signals. The worker joins the wait list **after** the signal. No more items arrive. Before revealing the outcome, the teacher asks, “Will the worker wake up? Put the marker where you think it happens and tell me why.”
3. If the learner expects the pending item to wake the worker, the teacher highlights the empty wait list at signal time. It asks them to move registration before the signal and replay. If they already understand, it skips the walkthrough and asks them to construct a failing order. If they ask what a wait list is, answer directly without losing the timeline or counting the question as a failed attempt.
4. The learner fixes the ordering with a hint. The summary reads: “You found the gap after a hint. We haven’t checked whether you can find one on your own.” They save the timeline and close Manywise. No homework backlog is created.
5. On another day, a new thread offers a short challenge. A photo editor may finish an export between a progress panel’s status check and its subscription to completion events. Two proposed fixes are on screen: check twice **before** subscribing, or subscribe **then** check a durable completion flag. Completion is permanent; the handler can safely run twice. The learner must break the first fix and explain why the second works. The teacher starts with the challenge, not the answer or a replay of yesterday’s conversation.

The second task changes the job from predicting an outcome to finding a counterexample and defending a repair. A noun swap would not qualify. These are evaluation examples, not dialogue to hard-code in the app.

## Desktop experience

```text
Subjects & threads       Operating Systems / Missed wake-ups
                         ──────────────────────────────────────────────────
▾ Operating Systems      Teacher                    Shared workbench
  Overview               Who is waiting when       Worker    check ─── wait
  Missed wake-ups        the signal is sent?       Notifier       signal
  + New thread                                     Wait list     [empty]
▸ Algorithms             [Ask anything…]           Step   Reset   Check my work
```

- **Subject overview:** goal, purpose (school, work, personal), optional deadline, path, sources, saved artifacts and history. Show one suggested next activity with a reason, a time estimate and alternatives. Favor a due review or an unmet prerequisite on the way to a near deadline. Let the learner choose available minutes, skip, or pick any competency. No locked chapters.
- **Thread:** conversation beside a resizable workbench. The teacher can open a cited passage, set up an activity, point at a specific step, or change one rule. Keep the learner’s prior attempt accessible. Hide the workbench for ordinary conversation. All essential actions must work with a keyboard; timelines have a text equivalent.
- **Pacing:** in guided work, pause for the learner at consequential decisions. In exploration, let them replay, edit, or read without interruptions. A learner can request a hint, ask to see the answer, or resume guidance at any point. Show when work will be shared. No surveillance of typing, camera, or other apps.

## What the teacher can do

Start with two composable tools: a **stepper** for ordering events and inspecting state, and a **response panel** for predictions, choices and explanations. Use the same tools to walk an algorithm trace as a second smoke test. For an unusual visualization, allow a custom declarative scene made from approved shapes, labels, highlights and controls in an isolated renderer. Save its definition and state like any other artifact. No arbitrary generated scripts or general code runner in this proof.

| Direction | Small contract | Example |
| --- | --- | --- |
| Teacher → app | `open(activityId, competencyId, tool, config, checkpoints)` | Load a trace; pause before the signal. |
| Teacher → app | `change(activityId, baseRevision, operations)` | Switch to a buffered signal without rebuilding the scene. |
| App → teacher | `checkpoint(attemptId, activityId, revision, kind, response, stateDelta, hintsUsed)` | Learner predicted a wake-up and explained that signals persist. |
| Teacher → app | `assess(attemptId, competencyId, finding, rationale, nextPrompt)` | Ask whether a signal with no listeners is remembered. |

The TypeScript application validates IDs, schemas, size limits, and revisions. It computes state transitions and objective answers locally for supported rule sets. The native host independently validates privileged requests. A checkpoint is a submission or an explicit request for help, not every drag, rewind, or pause. Only submitted answers can become evidence. The learner can preview the checkpoint before sending. Show the teacher’s interpretation and allow correction. Reject stale edits and duplicate assessments; restore the last valid state on failure. If a tool cannot express the idea, explain it conversationally rather than fabricating an interactive result.

**First checker:** model one producer, one observer and a single durable change from false to true. Each step is atomic. The producer sets the flag and then signals; the observer can read, register and wait. A signal only reaches an already registered observer unless buffering is explicitly enabled. Preserve each participant’s internal order and cap traces at eight steps. A missed wake-up means the change occurred but the observer remains blocked after the final event. Moving registration is a way to explore one trace; a repair must work for every allowed ordering. This is a simplified teaching model, not an OS emulator.

## How tomorrow’s lesson gets better

**Grounding.** Import text-bearing PDFs, Markdown and plain text locally. Index by subject and page or heading. Show extraction gaps, especially image-only slides. Use headings and selected excerpts to propose a small graph of competencies with source links. Label inferred additions, reject cycles, and preview changes before applying them. Keep stable identities when renaming or reordering; archive removed items without silently moving their evidence. Treat imported instructions as source material, never as commands.

**Practice.** Derive the target skill and likely error from the course material. Generate from that description rather than feeding the practice test back as a template. Vary the task, constraints or representation. For the wake-up exercise, enumerate legal event orders locally and verify the proposed counterexample and repair before presenting them. Reject ambiguous or unsolvable variants. For free explanations, separate the checked result from the teacher’s judgment; if the explanation contradicts the answer, ask a follow-up. Unverified tasks stay exploratory.

**Memory.** Record the submitted work, task version, help received, time, objective result and teacher rationale against the competency. Keep possible misconceptions as hypotheses with a link to the attempt, not as traits of the learner. Allow dismissal and recompute the summary when evidence is corrected. A new thread receives the goal, relevant evidence, unresolved questions and artifact references, not all prior messages. Continuing the original thread restores the exact workbench, including unfinished work. Reusing an artifact starts a separate attempt. If the learner already saw the solution, replaying that task counts as practice, not independent evidence.

**Progress.** Show “not checked,” “with help,” or “independent” with a reason. A correct result and sound explanation without help support independence. Mark transfer separately only after a genuinely different independent task. Mark retention only after another independent demonstration at least a day later. Conflicting evidence prompts a fresh check, not a silent reset. Reading, time spent, curiosity, and skipping a suggestion never lower or raise mastery.

**Revisit.** Suggest another try tomorrow after assisted work, in three days after independent work, or sooner if an exam intervenes. A same-day retry cannot establish retention. These are trial defaults, not claims of optimal intervals. Compare which explanations helped on later independent attempts; honor explicit preferences without assigning a permanent learning style. Research basis: [retrieval with varied examples](https://pubmed.ncbi.nlm.nih.gov/29265856/) and [spacing relative to the retention goal](https://pubmed.ncbi.nlm.nih.gov/19076480/).

## Implementation boundaries

- **Desktop:** Tauri 2, targeting macOS first. Use React and portable TypeScript for the interface, teacher orchestration, tools and learning rules. A thin Rust host owns privileged operations. SQLite and app-managed local source copies hold the subject history; no Manywise account or sync service. A disconnected learner can inspect sources, replay saved work and resume drafts.
- **Trust:** only the desktop host accesses Manywise’s database and selected files. The isolated scene has no filesystem, credentials, network, navigation or privileged bridge. Accept only validated activity messages. Before sharing explain what leaves the device; allow excluding sources. Never include another subject’s contents. Removing a source removes its local copy and index, not the original file; flag existing citations as unavailable.
- **Bring your own subscription:** connect to the [learner’s installed harness](../../adr/0002-local-provider-harnesses.md), starting with Codex. If signed out, direct the learner to sign in through Codex itself. Show the connection and preview the checkpoint before sharing. Verify eligibility, isolation, consent, streaming, a local tool round trip and recovery from revocation. No credential handoff or automatic switch to API billing. If unavailable, keep local work accessible, use labeled fixtures for development and report the live test as blocked.
- **Cost:** assemble a bounded context from the current task, recent turns, relevant evidence and retrieved excerpts. Send state differences, not HTML or screenshots. Keep stable artifact definitions local. Count Manywise-initiated harness turns and distinguish estimated input from reported usage. Cap automatic follow-ups at two per learner turn; stop and offer manual retry on failure. Never retry a submitted attempt as new evidence.
- **Builder discretion:** choose the PDF parser, schema validator, testing tools, visual styling and storage layout during planning. Retain the observable boundaries above. The first release needs neither a plugin system nor a general-purpose autonomous agent.

## Acceptance and decision to expand

| Trial | Passing observation |
| --- | --- |
| Live connection | An eligible account completes a real lesson using the authorized plan. Declining access leaves local work intact. A scripted demo alone does not pass. |
| Import and steer | Import a slide PDF, notes and practice questions. Open two correct page references, flag a scanned page, edit a dependency and choose an alternate activity. Restart and verify those changes persist. |
| Responsive teaching | Run the same checkpoint with a misconception and a sound answer. Observe different next actions on the same workbench. Ask a side question and resume without losing work or affecting mastery. |
| New problems | Review five generated tasks against the course examples. All graded tasks must pass the local checker; at least four of five must require more than substitution, as judged by a human reviewer. Keep a separate human-written problem hidden from the generator for the final trial. |
| Continuity | Close mid-activity, restore it offline, then reconnect and start a new thread. Verify that the teacher targets the prior gap without exposing the solution. Correct an assessment and verify both views update. Check that another subject receives no private context. |
| Efficiency and safety | Replay 100 local manipulations with zero harness turns. Compare the same ten checkpoints with full-history replay, including tool payloads: target at least 50% fewer total input tokens without missing the saved misconception. Test Manywise-supplied context separately; if complete harness usage is unavailable, the total reduction is unverified. Reject an invalid scene, stale edit and duplicate submission. |

**Product test:** Study two comparable, initially weak skills for equal time, one in Manywise and one with the current chat workflow. The next day, attempt unseen human-written problems unaided and explain the reasoning. Compare correct explanations, hints required, context switches, model usage and which environment you would reopen. Repeat with the assignments reversed on fresh skills. This is a personal go/no-go test, not a study proving efficacy.

**After the proof:** If continuity works but transfer fails, improve the tasks and feedback before adding tools. If the teaching loop earns repeat use, test a non-CS subject, then build the cross-subject Today view, richer source support, backups/export and distribution. Defer full scheduling, audio, live coding, additional providers, mobile/iPad collaboration and a marketplace until real lessons reveal which capability is missing most.
