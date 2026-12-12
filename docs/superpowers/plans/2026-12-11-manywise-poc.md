# Manywise: Two-Day Teaching Loop Implementation Plan

> **December 12 update.** The [Antigravity decision](../../adr/0003-antigravity-study.md) supersedes the Codex-first sequence below. The [live trial](../../trials/provider.md) records the portions of C exercised with personal subjects. Keep the Codex checks below as historical plans.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Use superpowers:subagent-driven-development only if the user explicitly requests delegation. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import real course material, coach a learner through a missed wake-up, then open a new thread on another day and test an unfamiliar application of the same idea without giving away the answer.

**Architecture:** One desktop app with portable TypeScript modules and a thin Rust host. Wire real and fake effects through the same interfaces. Prove the teaching interaction before building the library around it.

**Current file workflow.** [Portable subjects](../../adr/0005-portable-subjects.md) supersedes the passage extraction, text indexing and linked subject storage tasks below. Keep older passage data readable. New subjects live in folders and the provider harness chooses which raw documents to read.

**Tech Stack:** Tauri 2, React, strict TypeScript, Vite, Rust, SQLite, pnpm, Vitest, Testing Library, a TypeScript import-boundary checker, Zod, rusqlite and Cargo tests. Commit no changes without authorization.

**Spec:** [Agreed lesson, protocol and acceptance trials](../specs/2026-12-11-manywise-poc-design.md) · [Product](../../../PRODUCT.md) · [Architecture](../../../ARCHITECTURE.md) · [Vocabulary](../../../GLOSSARY.md)

## Global Constraints

- A and B are runnable offline. See [continuity checks](../../trials/continuity.md) and the [blocked live trial](../../trials/provider.md). C and D remain planned. Keep blocked checks separate from passing ones.
- macOS first, local data, one live harness at most: the learner’s installed Codex. No Manywise account, sync, background surveillance, generated scripts, paid fallback or plugin platform.
- No real sources in fixtures, diagnostic logs or CI. No live network in automated tests. Local gestures never start a harness turn. Manywise initiates at most two follow-ups per learner turn, only for approved teaching interactions.
- Only deliberate answer submissions may support mastery. Never count an unverified task, a preview, a help request or a replay of a revealed solution as independent evidence.
- Follow the [experience review](../../../PRODUCT.md#experience-review) as each visible slice lands. Keep live, simulated and human-reviewed results distinct.

## Review Focus

1. A response arrives after the learner changes threads or edits the trace. Neither draft should be overwritten (Task 4).
2. A crash after saving an answer but before receiving feedback must not double-count a retry (Task 5).
3. The learner reveals a solution, then reopens the artifact in another thread. A fresh attempt must not erase that exposure (Task 6).
4. Two subjects have identically named files, or a source is excluded after preview. Only currently authorized excerpts may leave the device (Tasks 7–8).
5. The teacher proposes a repair that works for the displayed order but fails for a different legal order. Never present it as verified (Task 3).

---

## Working map

Run commands at the repository root. Paths under **TS** are relative to `apps/desktop/src/`; **Rust** means `apps/desktop/src-tauri/`. Create each module's public `index.ts` with its first consumer. Types in signatures belong in the named module unless shared across a boundary, in which case define them in `contracts`. Use strings for stable IDs, integer revisions, UTC timestamps and an injected clock with the learner's local calendar for due dates.

| Milestone | Tasks | What the learner can actually try |
| --- | --- | --- |
| A. First teaching interaction | 1–4 | Open a clearly labeled offline example, make a prediction, see the teacher respond to the reasoning, ask a question and continue. |
| B. Return tomorrow | 5–6 | Quit, recover a draft and revisit a gap in a fresh thread without losing or inflating progress. |
| C. Real course, real teacher | 7–9 | Steer a cited path, run a live lesson if eligible, and try a different representation safely. |
| D. Decide whether to continue | 10 | Compare unaided transfer and willingness to return against the current workflow. |

Task 2 gates **live** work only. If blocked, continue locally with labeled fixtures, keep the live branch disabled and report that the product hypothesis remains partly untested. Do not defer the first hands-on review until Task 10.

## A. First teaching interaction

### Task 1: Launch a constrained desktop shell

**Files:** Root `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.gitignore`, `scripts/check-boundaries.mjs`, `tests/boundaries/`, `.github/workflows/check.yml`, `README.md`; `apps/desktop/{package.json,tsconfig.json,vite.config.ts,index.html}`; TS `main.tsx`, `ui/Shell.tsx`, `ui/Shell.test.tsx`; Rust `Cargo.toml`, `Cargo.lock`, `build.rs`, `tauri.conf.json`, `capabilities/main.json`, `src/{main,lib}.rs`.

**Interfaces:** Produces `Shell({mode}: {mode: 'demo' | 'local'})` and the root commands used below. No database or credentials required to launch.

- [x] Check `node -v`, `rustc -V`, `cargo -V`, `xcode-select -p` and `pnpm -v`. Provision missing prerequisites, including pnpm if absent. Pin the selected package manager and toolchains and record setup in `README.md`.
- [x] Set up the minimal workspace and test runner. Add `demo is unmistakable`: `expect(screen.getByText('Demo · simulated teacher')).toBeVisible()`. Run `pnpm test Shell`; expect missing shell or label.
- [x] Implement the shell with an empty local state and a demo entry. Use an explicit demo mode with separate data and no provider access. Start with a minimal native capability allowlist and restrictive content policy. Wire `pnpm dev`, `pnpm dev:demo` and `pnpm build` to desktop launch, demo launch and a release build.
- [x] Add synthetic forbidden edges for `learning → ui`, `ui → adapters`, a private deep import, a re-export cycle and a Tauri import outside its adapter. Run `pnpm check:architecture` with an intentionally permissive configuration; expect the negative controls to fail because they were allowed.
- [x] Enforce the [import table](../../../ARCHITECTURE.md#allowed-dependencies), including aliases and re-exports. Require the checker to reject each negative fixture for the expected reason, accept a legal fixture and pass real source. Disallow browser, Node and framework dependencies in portable code.
- [x] Run `pnpm check` locally and configure the same macOS CI job: frozen install, `pnpm typecheck`, `pnpm check:architecture`, `pnpm test` and `pnpm test:native` (Cargo tests). Expect all green. Launch both modes; only demo shows the label. Update the planning-only status in the contributor guide and README as commands become real.

### Task 2: Connect the learner’s installed Codex safely

**Files:** `docs/trials/provider.md`; TS `contracts/teacher.ts`, `adapters/{tauri,fake}.ts`, `adapters/provider.test.ts`; Rust `src/{lib,provider,provider/codex}.rs`, `tests/provider.rs`, `capabilities/main.json`; `tests/fixtures/teacher/`.

**Interfaces:** Produce `TeacherPort.stream(turn: Turn, signal: AbortSignal): AsyncIterable<TeacherEvent>`. `Turn` contains a request ID, subject/thread scope, text and permitted context; events carry text deltas, complete action data, usage or a terminal outcome. No credential fields. Extend with the spec's action schemas in Task 3.

- [x] Check [harness eligibility](../../adr/0002-local-provider-harnesses.md) for this teaching workflow. Record date, official sources, version, plan mode, data handling and eligible/blocked/unknown separately for a personal trial and distribution. Unknown is not a pass. Do not change licensing or publish the repo.
- [x] Write `decline and cancel stop delivery` and `revocation preserves local work`: `expect(sentAfterDecline).toBe(0)`, `expect(eventsAfterCancel).toEqual([])`, `expect(billedFallbacks).toBe(0)`. Missing installation, incompatible version, signed out, API-key mode and unknown route must each prevent lesson delivery and explain recovery. Run `pnpm test provider`; expect missing port or adapter.
- [x] Implement the fixture stream and tests for partial text, one complete action, cancellation and a terminal failure. Run `pnpm test provider`; expect green with networking disabled.
- [ ] **If eligible**, test the native boundary against a stub process first. Reject invalid callers, oversized frames, ambient project instructions, inherited paid routes and privileged tool requests. Simulate a hang, crash, revocation and late events after cancellation. Assert no orphan process, leaked content in diagnostics or automatic retry. Run `pnpm test:native`; expect missing adapter.
- [ ] **Only if eligible:** launch `codex app-server` over stdio from Rust on demand. Identify Manywise, initialize, check capabilities and `account/read` without requesting tokens. Require the [isolation checks](../../adr/0002-local-provider-harnesses.md#what-a-connection-must-prove) before sharing. Map thread start, turn start, streamed events and interrupt to the portable contract; stop the child on timeout or exit. Run `pnpm test:native` again; expect all stub cases green.
- [ ] With consent, verify an existing Codex sign-in, a synthetic checkpoint, streamed guidance, one harmless local result returned to Codex and cancellation. Reconnect after a learner-controlled sign-out or revocation; never sign the learner out of other apps. Record observations, not raw content. Missing isolation or an incomplete round trip blocks live use, not the offline lesson.

### Task 3: Verify the activity before teaching it

**Files:** TS `contracts/activity.ts`, `workbench/{tool,apply,conformance.test}.ts`, `teaching-tools/stepper/{tool,wakeup,wakeup.test}.ts`, `teaching-tools/response/tool.ts`, `teaching-tools/registry.ts`; `tests/fixtures/activities/`.

**Interfaces:** Produce `Tool<Config, State, Action>` with `parse`, `initial`, `reduce`, `describe`, `project` and versioned `restore`; `apply(state: ActivityState, command: TeacherCommand): ApplyResult`; `verify(problem: WakeupProblem): Verification` returning legal order count, a failing witness if one exists and repair verdict. `ApplyResult` is either a new revision or a rejection with unchanged state.

- [x] Encode `open`, `change`, `checkpoint` and `assess` with the [specified fields and directions](../specs/2026-12-11-manywise-poc-design.md#what-the-teacher-can-do). Add envelope version, request ID and bounded payloads. Test unknown tools, fields, IDs, invalid operations, overflow and stale revisions: `expect(rejected.state).toEqual(before)`.
- [x] Write `two reads can still miss completion`: for producer `[set, signal]`, observer `[read, read, register, wait]`, assert `expect(result.orderCount).toBe(15)` and a missed order `[read, read, set, signal, register, wait]`. For `[register, read, wait]`, assert `expect(result.orderCount).toBe(10)` and `expect(result.missed).toHaveLength(0)`. Reject nine steps; accept a valid eight-step trace. Run `pnpm test wakeup`; expect missing verifier.
- [x] Implement `verify` by enumerating all merges preserving each participant's order. A true read skips waiting; a registered observer remembers delivery until wait. Test unbuffered versus buffered delivery and a safe-looking order with an unsafe alternate. Reject malformed, ambiguous and unsolvable graded challenges. Keep witnesses out of learner-facing prompts.
- [x] Implement the stepper and response panel as composable tools with text descriptions, prediction, choice and explanation states. Add the shared suite for deterministic replay, draft round trip, invalid config, incompatible version and unchanged state on rejection. Run `pnpm test wakeup conformance`; expect all cases green for both tools where applicable.

### Task 4: Make a teacher react to the learner's reasoning

**Files:** TS `app/lesson.ts`, `agent/turn.ts`, `adapters/{fake.ts,demo.ts,branches.json}`, `ui/{Shell,Thread,Workbench}.tsx`, `ui/theme.css`, `main.tsx`; `apps/desktop/tests/lesson.test.tsx`.

**Interfaces:** Consume `TeacherPort`, `Tool` and `apply`. Produce `reduceLesson(state: LessonState, action: LearnerAction): LessonState`, `preview(state: LessonState): Checkpoint` and `runTurn(port: TeacherPort, turn: Turn, signal: AbortSignal): AsyncIterable<TeacherEvent>`.

- [x] Add `same prediction, different reasoning`: hold the choice fixed, vary the explanation. Assert `expect(confused.next).toBe('inspect-wait-list')` and `expect(sound.next).toBe('construct-counterexample')`. Test a correct guess with contradictory reasoning prompts clarification rather than independence. Run `pnpm test lesson`; expect missing flow.
- [x] Wire the fake stream to synthetic examples, not hard-coded production dialogue. Pause before the outcome. Support local step, move, replay, reset and exploration; show the checkpoint preview and send only on confirmation. Make hints, direct answers and side questions explicit; preserve prior work when a rule changes.
- [x] Implement the resizable thread and workbench, collapsible navigation, ordinary chat without a workbench, keyboard movement and text view. Keep the same visible step when returning from a question. Use shared typography, spacing, controls and focus states. Honor reduced motion, preserve focus and announce complete feedback rather than individual tokens.
- [x] Test `late edit after switch or local revision`: `expect([original, current]).toEqual(savedDrafts)` after delivery. Bind events to the initiating scope and revision. Cap follow-ups, reject partial actions, stop on failure, and make retry manual. Unsupported tools fall back to conversation.
- [ ] Run `pnpm test lesson`; expect `expect(harnessTurnsAfter100LocalActions).toBe(0)`, `expect(maxHarnessTurnsPerLearnerTurn).toBe(3)` for a looping fake, and no evidence from a side question. Run `pnpm dev:demo`; demonstrate both branches, interrupt one, then resume with the keyboard.
- [ ] **First product review:** watch a learner try the example without coaching them through the UI. Record where they hesitated, whether the teacher's response made sense, and whether the webview kept up during replay. If they cannot explain why the signal was lost or what to try next, revise the interaction before adding more features.

## B. Return tomorrow

### Task 5: Persist the exact work and isolate subjects

**Files:** TS `contracts/storage.ts`, `adapters/tauri.ts`, `app/{lesson,history}.ts`, `ui/Thread.tsx`; Rust `src/{lib,storage}.rs`, `migrations/001_initial.sql`, `tests/storage.rs`; `tests/fixtures/storage/`, `apps/desktop/tests/history.test.ts`.

**Implemented interface:** `StudyStore.load()` returns the fixed subject’s revision and draft. `saveDraft(draft, expectedRevision)` atomically stores the snapshot and any new submissions, assessments and help records; its revision is the receipt. Identical re-delivery is idempotent. `watchClose` and `finishClose` protect unsaved edits. Subject selection belongs to Task 7.

- [x] Add `retry after crash`: persist a submission, drop the connection, reopen the temporary database and retry. Assert `assert_eq!(submission_count, 1)` and `assert_eq!(assessment_count, 1)` after duplicate delivery. Reject reuse of an ID with altered content. Run `pnpm test:native`; expect missing store or failed uniqueness.
- [x] Implement subject-scoped SQLite tables and transactional operations for subjects, threads, turns, versioned artifacts, drafts, submissions, help and assessments. Save the submission before requesting feedback. Persist task version, time, work, objective result and teacher rationale separately. Enforce ownership and revision checks in Rust using shared valid/invalid fixtures.
- [x] Coalesce local draft writes, flush before switching or quitting, and surface failed saves without losing in-memory work. Restore exact step, edits, explanation and pending feedback offline. Never auto-send pending work on restart. Artifact reuse creates a new attempt, not a mutated original.
- [x] Run `pnpm test:native` and `pnpm test history`. Expect cross-subject IDs and stale writes rejected, interrupted migration rolled back, unknown newer data preserved, and offline reopen equal to the last saved snapshot. Confirm quit/relaunch in the desktop app.

### Task 6: Turn evidence into an honest next suggestion

**Files:** TS `learning/{progress,review,progress.test}.ts`, `app/history.ts`, `agent/context.ts`, `ui/{Progress,Thread}.tsx`; Rust `src/storage.rs`, `tests/storage.rs`; `apps/desktop/tests/continuity.test.ts`.

**Interfaces:** Produce `deriveProgress(records: Evidence[], now: number): Progress`, `suggestReview(progress: Progress, calendar: Calendar): Review | null` and `threadContext(subject: SubjectSnapshot, competencyId: string): Context`. `Progress` includes level, supporting attempt IDs, transfer, retention and any need for a fresh check.

- [x] Add `supported is not independent`: `expect(hinted.level).toBe('with help')`, `expect(unaided.level).toBe('independent')`, `expect(guess.level).toBe('not checked')`. Test that reading, skipping, asking and elapsed time alone don't change the level. Run `pnpm test progress`; expect missing rules.
- [x] Implement the [progress and revisit rules](../specs/2026-12-11-manywise-poc-design.md#how-tomorrows-lesson-gets-better). Require correct work and sound reasoning together. Preserve exposure by task identity across attempts. Assert no independence on revealed replay, no transfer on a noun swap and no retention on same-day or under-24-hour retries. Test a distinct independent task after a full day.
- [x] Show the supporting attempt and reason. Allow correction and dismissal of a suspected misconception; supersede the interpretation and recompute both views. Prompt for another check on conflict. Test tomorrow versus three days, shortened by an intervening exam, using a fixed clock.
- [x] Assemble new-thread context from goal, relevant evidence, open questions and artifact references. Put a solution sentinel inside a prior rationale and artifact state. Assert `expect(JSON.stringify(context)).not.toContain(hiddenSolution)` and `expect(context.gaps).toContain('signal-without-listeners')`. Send the gap, not raw prior answers or full history. The original thread still restores its draft.
- [x] Store an explicit preference such as “show the timeline first” separately from evidence. Record the kind of explanation used with assisted attempts so later independent outcomes can be compared. Test that a preference can be cleared and that changing it never changes progress.
- [x] Run `pnpm test progress continuity` and `pnpm test:native`. Expect the hinted gap to prompt the photo-editor challenge, not a transcript, with no cross-subject content. Walk the two-day demo with an injected test clock; do not count it as a human retention trial.

## C. Real course, real teacher

### Task 7: Import sources and let the learner steer

**Files:** Rust `src/{lib,sources,storage}.rs`, `migrations/002_sources_path.sql`, `tests/sources.rs`; TS `contracts/sources.ts`, `documents/passages.ts`, `learning/path.ts`, `app/subject.ts`, `adapters/tauri.ts`, `ui/{Subject,Shell}.tsx`; `tests/fixtures/sources/`, `apps/desktop/tests/subject.test.tsx`.

**Interfaces:** Produce `passages(source: ExtractedSource): Passage[]`, `validatePath(proposal: PathProposal): PathResult` and `suggest(subject: SubjectSnapshot, minutes: number, now: number): Suggestion[]`. A passage carries subject, source, page or heading and text; a suggestion carries a reason and estimated minutes.

- [ ] Create synthetic text PDF pages with distinct markers, an image-only page, Markdown headings and plain notes. Test `expect(citedPages).toEqual([1, 2])`, `expect(gaps).toEqual([3])` and two identically named files in different subjects. Run `pnpm test subject`; expect missing import flow.
- [ ] Add host-mediated selection/drop and scoped managed copies. Select a local PDF extractor that passes the page fixtures without executing embedded content. Preserve page boundaries, index headings/text, report unreadable pages and reject oversized or unsupported input without losing prior imports. Test exclusion and deletion: remove copy and index, retain original, mark old links unavailable.
- [ ] Implement subject creation, school/work/personal purpose, optional deadline, available minutes, history and saved artifacts. Show a cited path proposal from headings and approved excerpts; mark inferences. Preview before applying, reject cycles, preserve IDs on rename/reorder and archive removed nodes without moving evidence.
- [ ] Test deadline, due review, prerequisite and time-fit suggestions with alternatives. Allow manual choice or skip even with unmet prerequisites. Save edits; restart and open both references offline. Run `pnpm test subject` and `pnpm test:native`; expect the edited graph, evidence links and subject isolation intact.

### Task 8: Run bounded live teaching and generate new problems

**Files:** TS `agent/{context,turn,practice}.ts`, `app/{lesson,subject}.ts`, `adapters/tauri.ts`, `ui/SharePreview.tsx`; Rust `src/provider.rs`, `tests/provider.rs`; `apps/desktop/tests/teacher.test.ts`, `tests/fixtures/teacher/ten-checkpoints.json`.

**Interfaces:** Use `threadContext`, `passages`, `verify` and `runTurn`. Produce `prepareTurn(input: TurnInput, budget: InputBudget): Turn` and `validatePractice(candidate: unknown): PracticeResult`. The latter returns a verified task, an explicitly exploratory task or a rejection.

- [ ] Write `exclude after preview`: mark a passage with a unique sentinel, preview, exclude it, then confirm the old preview. Assert `expect(requests).toHaveLength(0)` and absence of the sentinel after rebuilding. Repeat with deletion, a foreign subject ID and embedded instructions. Run `pnpm test teacher`; expect missing enforcement.
- [ ] Bound the current task, state delta, recent turns, evidence, and permitted excerpts by an explicit input budget. Preserve the target gap before older chat. Keep static tool definitions local. Show what leaves, require first-use consent, and recheck scope, source permissions and preview revision in the host immediately before sending. Never silently truncate learner work. If a turn is too large, ask the learner to narrow it.
- [ ] Test a previously cited excerpt nested in a prior tool result. Use source references rather than copying the result into the next request; re-resolve references under current permissions. Assert `expect(JSON.stringify(sentTurn)).not.toContain(excludedText)` and that the harness cannot resume the old context after exclusion, a thread switch or restart.
- [ ] Use the same provider port for a cited path proposal and for coaching. Generate practice from a skill and suspected error, not the source test or held-out problems. Require a change of task, constraint or representation. Verify counterexamples and all legal repairs locally before grading. For an uncheckable idea, offer exploration without a mastery claim.
- [ ] Count Manywise-initiated harness turns per activity. Replay ten identical synthetic checkpoints with bounded and full-history inputs including tool payloads using the same counting method. Assert `expect(boundedInput / baselineInput).toBeLessThanOrEqual(0.5)` for Manywise-supplied context and preservation of the misconception. Report harness usage separately; missing usage is unknown, not zero. Run `pnpm test teacher lesson` and `pnpm test:native`; expect all privacy, budget and cancellation cases green.
- [ ] **If Task 2 passed:** run the lesson on an eligible plan with approved materials. Decline once and verify intact local work. Then show different actions for different reasoning, ask a side question and reconnect after an interruption. With separate consent, compare reported total input for both ten-checkpoint synthetic runs on the same harness and model against the 50% target. Record live results or missing measurements in `docs/trials/provider.md`; do not substitute fake success.

### Task 9: Prove the workbench extends safely

**Files:** TS `teaching-tools/{registry,scene}.ts`, `workbench/conformance.test.ts`, `ui/{Workbench,Scene}.tsx`; `apps/desktop/scene/{index.html,render.ts}`, `apps/desktop/tests/scene.test.tsx`, `tests/fixtures/activities/algorithm.json`; Rust `tauri.conf.json`, `capabilities/main.json`.

**Interfaces:** Consume `Tool` and the existing registry. Produce `parseScene(input: unknown): SceneDefinition` and `acceptSceneMessage(message: unknown, binding: SceneBinding): SceneAction | null`. No additional native permission.

- [ ] Run an algorithm trace through the existing stepper and response panel without changing the agent or progress logic. Test text parity, keyboard controls, saving and replay. Add hostile scene fixtures: scripts, external URLs, unsupported controls, oversized trees and wrong-window messages. Run `pnpm test scene`; expect missing renderer or rejection logic.
- [ ] Implement only approved shapes, labels, highlights and controls. Validate size, message sender, scene identity and revision. Use an isolated renderer with no privileged bridge, external navigation, remote resources or arbitrary scripts. Persist validated definition and state. Provide a text fallback and retain the prior valid scene on failure.
- [ ] Run `pnpm test scene conformance` and `pnpm build`. Verify denial of native access, navigation and network from the isolated surface in the actual macOS build. If isolation fails, disable custom scenes and record the gap. A passing schema test alone is insufficient.

## D. Decide whether to continue

### Task 10: Run the acceptance trials

**Files:** Create `docs/trials/poc.md` for anonymized observations, commands, build ID, pass/fail/blocked results and the decision. Keep personal materials and held-out answers outside the repository and model context.

**Interfaces:** Consume the release build and [six acceptance rows plus the personal product test](../specs/2026-12-11-manywise-poc-design.md#acceptance-and-decision-to-expand). No new runtime interface.

- [ ] Run `pnpm check` and `pnpm build`; expect clean exits. On a clean profile, exercise import, citations, alternate path, both feedback branches, mid-draft quit, offline restore, fresh thread, correction, and subject isolation. Record one result per acceptance row with evidence, not one overall green check.
- [ ] Review empty, busy, offline, error and populated screens at narrow and wide widths with long content. Complete the [experience review](../../../PRODUCT.md#experience-review). Measure the [provisional targets](../../../ARCHITECTURE.md#performance-decisions) on a release build. Distinguish local response time from provider latency.
- [ ] Have a human compare five generated problems with course examples. Record what reasoning changes in each. Require at least four genuine variations out of five and local verification for every graded task. Withhold the separate human-written final problems from generation and retrieval.
- [ ] Study two comparable weak skills for equal time, one in Manywise and one in the existing chat workflow. On the next day, attempt unseen problems unaided before requesting hints. Record correctness of reasoning, hints, context switches, model usage and which environment the learner would reopen. Repeat with assignments reversed on fresh skills.
- [ ] Decide whether to continue. Report blocked live access or missing human observations as unproven. If continuity works but transfer fails, improve feedback and tasks first. If the teaching loop earns repeat use, test a non-CS subject before expanding the platform. Do not infer general efficacy from this trial.
