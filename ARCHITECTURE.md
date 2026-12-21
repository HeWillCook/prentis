# Prentis architecture

**Accepted direction, not an inventory of implemented code.** Prentis is a platform-independent TypeScript application with a lightweight Rust host. [Decision and alternatives](docs/adr/0001-thin-native-host.md). Build one modular application, not services or a plugin platform.

## Design rules

| Principle | Consequence | Planned proof |
| --- | --- | --- |
| Local first | The learner owns sources, history, drafts and evidence. | Restart disconnected and resume the exact problem. |
| Model independent | Provider formats stop at an adapter. No provider owns memory. | Run the same teacher protocol with a deterministic fake and an authorized provider. |
| Interaction first | Local actions update immediately. Share meaningful decisions, not a stream of gestures. | Replay 100 manipulations with zero harness turns. |
| Modular by design | A business rule has one owner; effects cross named interfaces. | Reject forbidden imports and cycles, including through re-exports. |
| Agent friendly | One public entry per module, small examples, executable contracts. | Add a second tool using the first as a guide without editing the teacher or mastery rules. |

## Allowed dependencies

Start with directories under `apps/desktop/src/`. The table lists **allowed direct internal imports**, not required dependencies. Import through each module's `index.ts`, not private files. Tests use the same rules except for cross-module integration tests outside `src/`. Do not create unused modules or packages. Extract a package when a second consumer needs it.

| Module | Owns | May import |
| --- | --- | --- |
| `contracts` | Versioned schemas, identifiers and interfaces for external effects | None |
| `learning` | Evidence interpretation, review suggestions, path rules and Today's local ranking | `contracts` |
| `workbench` | Generic tool interface, revisions, action validation and replay | `contracts` |
| `teaching-tools` | Built-in tools, checkers, declarative scene vocabulary and registry | `contracts`, `workbench` |
| `agent` | Context selection, turn budget, teacher protocol and cancellation | `contracts` |
| `adapters` | Typed native bridge and fake implementations of effect interfaces | `contracts` |
| `app` | Use cases joining the rules, tools, teacher and injected effects | All above except `adapters` |
| `ui` | React views, accessible controls and presentation state | `app`, `contracts`, `workbench`, `teaching-tools` |
| `main.tsx` | Select adapters, assemble the application, mount the UI | `app`, `adapters`, `ui` |

Only `ui` and `main.tsx` use React. Only `adapters/tauri.ts` imports Tauri. Portable modules must run in tests without React, browser globals, Node, Tauri, a database or a model. Pass a clock and IDs into rules rather than reading global time or randomness. Prefer plain functions and explicit arguments over a dependency injection framework, generic event bus or global store.

## Ownership and trust

- **Learner → app:** the app selects subject, thread, activity and attempt IDs. A local edit updates workbench state and saves a draft. A deliberate submission freezes the response, revision, task version and assistance history. Retries reuse the attempt ID. Asking for help records assistance, never a grade.
- **Teacher → app:** parse complete [teacher actions](docs/superpowers/specs/2026-12-11-manywise-poc-design.md#what-the-teacher-can-do) as bounded, versioned data. Validate against the initiating turn and current scope before applying. Stream text as text; never execute partial actions. Reject stale results without overwriting work. The checker decides objective correctness, the teacher proposes a rationale, and `learning` derives progress from evidence. No `setMastery` tool.
- **App → host:** Rust in `apps/desktop/src-tauri/` owns selected files, managed copies, SQLite transactions and migrations, and the lifecycle of approved local harness processes. Expose specific operations, never arbitrary paths, SQL, URLs, shell commands or credentials. Validate inputs again in Rust, including caller, scope, ownership, consent, limits and expected revisions. Test both sides with shared valid and invalid payloads. Keep the native allowlist minimal; don't rely on UI visibility for security.
- **Host → [local provider harness](docs/adr/0002-local-provider-harnesses.md):** The scripted example uses `TeacherPort`. Personal subjects use `StudioPort` and a native adapter for [headless Antigravity](docs/adr/0003-antigravity-study.md), or the learner's own Claude Code or Codex ([ADR 15](docs/adr/0015-claude-code-codex-and-model-choice.md), proposed). The harness owns authentication and its agent loop; Prentis owns lesson state and teaching tools. Never use a coding workspace as the learner’s context. Require verified isolation and plan access before sending work. [Conversation continuity](docs/adr/0006-conversation-continuity.md) keeps live CLI handles in native memory. Each send still requires a fresh one-use ticket. A pending subject keeps its own journal when the learner navigates away. Append the reply to the latest compatible revision and keep edits made after submission private.
- **Artifacts and imports:** documents and generated configurations are data, not instructions to the host. Render custom scenes in an isolated surface with no native commands, navigation, network or dynamic code. Accept only validated messages bound to the intended scene. If isolation cannot be demonstrated, disable the scene. Do not give it the surrounding conversation.
- **[Portable subjects](docs/adr/0005-portable-subjects.md)** — The picker binds a private course directory. The host owns the authoritative Study.json snapshot, editable views and raw uploads. SQLite keeps local shortcuts and compatibility with older data. TypeScript validates subjects, reviews edits and assigns new source identities. Every learner message includes registered subject files and associated teacher notes. The native host prepares an isolated view for the official CLI. Large sources get temporary numbered reading copies with original page references. The model chooses what to consult. The host validates proposed filing groups and writes optional per-source Markdown notes. Intake keeps originals unchanged and creates no passage index.
- **Personal learning path** — [guidance](apps/desktop/src/app/guidance.ts) derives calibration, the pending proposal and the current step from a subject snapshot. A new teacher plan requires a bounded proposal paired with a valid activity. Reviewed file edits can revise the existing path. Acceptance assigns stable local topic IDs and retains earlier activities, including ones removed from the path. The original active thread remains the only writable conversation. The native host projects the current path, approved recent turns, selected excerpts and optional artifact titles. A recall key opens a local review. It never grants the harness file access.
- **Context:** build a subject-scoped projection, not a transcript dump. Verify permitted file versions at send time and before accepting the reply, then invalidate pending previews when consent changes. Never send excluded material, hidden solutions or another subject's data. Store counts and durations for diagnostics, not learner text, provider payloads or secrets. No automatic paid fallback.

## Durable state

Persist stable identities, not display names or array positions. Keep artifact definitions and versions separate from per-attempt state and drafts. Commit related writes together with uniqueness constraints on submissions and assessments. Corrections supersede earlier interpretations; recompute summaries from the effective evidence rather than incrementing a score. Restore old state through explicit migrations or open read-only with a recovery explanation. Never reset a learner's database on failure.

## Adding a teaching tool

The first worked example is `teaching-tools/stepper/`. A contributor should need the `workbench` interface, that example and one registry entry. For a new tool:

1. Describe the learner decision and how two responses change the teacher's next move. Reuse a configuration if existing tools suffice.
2. Declare a stable ID, version, bounded configuration, local action and state schemas, text representation and checkpoint projection. The model chooses configuration, never implementation code.
3. Implement deterministic transitions, save/restore and a checker if objective verification is possible. Without verification, label the task exploratory. Keep React rendering in `ui`; use shared controls or extend the view there when necessary.
4. Pass the common replay, malformed input, compatibility, keyboard and zero-request tests. Register once. A new permission or protocol change requires separate review, not a workaround in the tool.

## Adding a drawing to an artifact

Start with [DiagramFigure and ExportFigure](apps/desktop/src/ui/ArtifactFigures.tsx) for a saved sequence or [TraceFigure](apps/desktop/src/ui/TraceFigure.tsx) for an interactive example. A drawing belongs in `ui`. It reads the same validated data as the text view. For example, the worker, queue and wait list all read `currentTrace(trace)`. The stepper owns which step is visible, and the lesson owns when a learner may explore.

[Illustration](apps/desktop/src/ui/Illustration.tsx) supplies the SVG surface, optional HTML labels, control row, Redraw and a short takeaway. A minimal static figure can use the same drawing behavior as a replay.

```tsx
<div className="drawing-sheet">
  <Illustration identity={`diagram:${artifact.id}:overview`}
    viewBox="0 0 240 96" label={artifact.title}>
    <g data-wash="" stroke="var(--pen)" strokeWidth="2">
      <rect x="68" y="16" width="104" height="64" rx="6" fill="var(--paint-mint)" />
      <path d="M80 36h80M80 52h46" fill="none" />
    </g>
  </Illustration>
  <p>{artifact.body}</p>
</div>
```

1. **Choose a stable identity.** Include the activity or artifact ID and figure or page. Keep the cursor, selection, theme and current reply out of it. Mount the figure when visible. One `DrawingSession` surrounds the workspace, so returning from Topics shows the finished drawing. React supplies separate instance IDs for SVG masks.
2. **Draw the finished state first.** Use local SVG elements, [shared pigments](apps/desktop/src/ui/illustration.css) and one non-nested `data-wash` group per painted object. Put static guides outside the groups. [Motion](apps/desktop/src/ui/figureMotion.ts) sketches the contours and masks the paint, then removes its temporary elements. Interaction, reduced motion and missing browser APIs leave the finished state available. Keep author text in React text nodes. Never inject document or teacher markup into the SVG.
3. **Keep controls usable without the picture.** Supply HTML buttons through `labels`, transport or paging through `controls`, and an optional short `note`. Use `Leader` to match a key to a shape on narrow sheets. Keep long text in HTML. Scope interactive references to the current activity, thread and revision. The [worker example](apps/desktop/src/ui/figureReferences.ts) only recognizes known labels. Pointing stays local until the learner sends the visible prefix.
4. **Test the boundary.** Check text and image agreement before and after replay, keyboard focus, both stocks, narrow layouts and reduced motion. Verify that Redraw, selecting a key and switching views produce zero teacher requests or evidence. [Illustration tests](apps/desktop/src/ui/Illustration.test.tsx) cover identity and cleanup. [Lesson tests](apps/desktop/tests/lesson.test.tsx) cover pointing, privacy and the prediction pause.

When an exercise pairs a drawing with conversation, use [StudyPanes](apps/desktop/src/ui/StudyPanes.tsx) and [useWorkbenchView](apps/desktop/src/ui/useWorkbenchView.ts) for the divider, narrow layout and focus handoff. Keep drafts and teacher delivery with the exercise. The worker timeline, Photo export and [personal subjects](apps/desktop/src/ui/StudyRoom.tsx) use the same panes. Personal subjects keep their own folder permissions (disclosure instead of a per-message preview, [ADR 8](docs/adr/0008-learner-memory.md)), 4,000-character composer and interruptible teacher session. Pointing in the scripted example never changes that sharing contract.

For a personal activity, follow [MathBench](apps/desktop/src/ui/MathBench.tsx). The plot and slope field derive marks and numeric descriptions from the same values. A sequence can pass an array of text or safely rendered math to `SequenceFigure` for numbering, connectors and paging. The same component handles scratch review with separate work and a separate drawing identity. Keep new appearances in the [shared sheet styles](apps/desktop/src/ui/drafting-room.css) and [personal subject styles](apps/desktop/src/ui/studio-drafting.css). Folder color follows the subject ID without adding a storage field. Any time estimate or timer in the room carries `data-time`, the shared hook the subject's clock-off accessibility choice hides, so new Today and Practice cards should mark theirs the same way.

Use the existing artifact reader and save path for a new presentation of existing data. A new persisted kind needs a validated storage contract. A new learner decision or checker belongs in a [teaching tool](#adding-a-teaching-tool).

## Personal practice checkpoints and canvases

[Checkpoints](apps/desktop/src/app/checkpoint.ts) capture a single submitted step or view. The [practice session](apps/desktop/src/ui/Practice.tsx) handles the sharing review and keyboard gestures across Learn, temporary demonstrations and scratch copies. The native projection takes the explicit check question in place of the chat draft. This uses the existing one-use teacher ticket. Keyed step checks and per-module quick chats ([moduleChat.ts](apps/desktop/src/app/moduleChat.ts), [ModuleChat](apps/desktop/src/ui/ModuleChat.tsx)) run on dedicated fast-model lanes (the lightest model of the chosen harness, such as `Gemini 4 Hydrogen`, picked per feature by [teacherChoice.ts](apps/desktop/src/app/teacherChoice.ts) under [ADR 15](docs/adr/0015-claude-code-codex-and-model-choice.md); strict deny on files/tools) in [antigravity.rs](apps/desktop/src-tauri/src/antigravity.rs) with their own warm session slots so quick questions stream plain Markdown/LaTeX answers beside a running lesson turn without touching the desk or the main subject conversation. Results for edited work stay in the conversation. The local [checker](apps/desktop/src/teaching-tools/check.ts) can abstain. A suggested move has no authority over progress.

The [canvas schema](apps/desktop/src/contracts/canvas.ts) describes bounded combinations of built-in drawings and controls: `pulse`, `bars`, `value`, `note`, `curve` (with optional `compare` overlay on shared axes), 2D linear `field` phase portraits (type, eigenvalues, eigenvector lines and trajectories computed in [phasePortrait.ts](apps/desktop/src/teaching-tools/phasePortrait.ts)), `stats` (normal curves, shaded areas, critical lines, intervals and computed readouts), and `sketch` (`dot`, `ring`, `box`, `line`, `arrow`, `quad`, `text` with greedy 2D label layout and leader lines in [sketchLayout.ts](apps/desktop/src/ui/sketchLayout.ts) and draggable `t`-dependent handles). The [beat schema](apps/desktop/src/contracts/beat.ts) extends this composable block model into multi-stage **Learning Beats** ([ADR 11](docs/adr/0011-composable-beats-and-symbolic-checking.md)) combining those visual blocks with `formula` ([AnnotatedEquation](apps/desktop/src/ui/AnnotatedEquation.tsx) marks each named symbol for hover), guided `explain` ([ExplainBlock](apps/desktop/src/ui/ExplainBlock.tsx)), `table`, `derivation`, `classify`, `spot-error`, `predict`, locally computed [`phase-line`](apps/desktop/src/teaching-tools/phaseLine.ts), and paper-first `checkpoint` blocks, rendered inside `ModuleTile` via [BeatView](apps/desktop/src/ui/BeatView.tsx) with Primary (60%) / Sidecar Detour (38%) desk roles laid out automatically. The local [symbolic engine](apps/desktop/src/teaching-tools/symbolic.ts) and [checker](apps/desktop/src/teaching-tools/check.ts) verify algebraic equivalence, equations, vectors, sets, calculus/ODE properties, concept traps, and mechanical slips deterministically in pure TypeScript with bounded depth and zero `eval` or randomness. The [calculator](apps/desktop/src/teaching-tools/canvas.ts) operates only on validated numbers and a fixed vocabulary of arithmetic operations (`+ - * / ^ sin cos sqrt abs exp ln`). [CanvasView](apps/desktop/src/ui/CanvasView.tsx) and [Sketch](apps/desktop/src/ui/Sketch.tsx) draw native illustrations from these values. [MethodGuide](apps/desktop/src/ui/MethodGuide.tsx) renders step-by-step walkthroughs (with any paired visual companion embedded inside the same card) that synchronize canvas `at`/`target`/`mark` states, and [notebook.ts](apps/desktop/src/app/notebook.ts) + [Notebook](apps/desktop/src/ui/Notebook.tsx) provide topic-grouped study references with isolated continuation copies and exact state return. There is no model-supplied executable scene, HTML, network access or bridge. The activity format works for main exercises, scratch copies and demonstrations. See [the interaction decision](docs/adr/0007-guided-practice.md).

## Saved items and local commands

[saved.ts](apps/desktop/src/app/saved.ts) owns `subject.saved`: learner-named definitions with no work, and fresh practice copies (`savedId`) that record no evidence. [bank.ts](apps/desktop/src/app/bank.ts) owns `subject.bank`: formulas, constants, tables, definitions and rules the learner keeps, each with where it came from and whether the learner has confirmed it, and it never records evidence. [packs.ts](apps/desktop/src/app/packs.ts) owns `subject.packs` and its saved change: an absent list keeps every tool, an empty list is core only, and each choice records one Undo. [palette.ts](apps/desktop/src/app/palette.ts) is the one list of commands behind ⌘K, ⌘O and `/`, plus quick-open search and @mention matching. Each command declares whether it is `local`, `teacher` or `compose`. A new command adds one entry there and one case in the study room's `runCommand`; a `teacher` command must reuse the same request as its button. See [ADR 12](docs/adr/0012-saved-artifacts-and-local-commands.md).

## Performance decisions

Keep pointer movement, animation and replay off the model and native round-trip paths. Coalesce draft saves and flush on navigation. Measure before adding workers, indexes or Rust processing.

Provisional targets, **not measured results or release guarantees**: cold launch to usable <1 s; switching loaded subjects <50 ms; opening a prior thread and performing a text search each <100 ms; smooth 60 fps simulation; idle CPU <1% and memory <150 MB. Record hardware, OS, release build, fixture sizes, timing boundaries, sample counts and process accounting including webview processes. Review misses against actual learner friction before promoting targets to hard checks.

## Performance budget

`pnpm check` holds the app to size and runtime budgets, so growth fails the check instead of quietly slowing the learner's desk. [check-size.mjs](scripts/check-size.mjs) builds the frontend into a temporary directory and fails when initial JS (every chunk the entry HTML loads eagerly, including modulepreloads) exceeds 1,250 kB minified, any single lazily loaded chunk exceeds 1,500 kB, CSS totals more than 250 kB, or the whole frontend output passes 8 MB; it prints the measured table on success too. [performance.test.ts](apps/desktop/tests/performance.test.ts) builds a synthetic subject at its stored limits — 4,000 evidence records over 40 topics, 200 key disputes, 150 saved items — and fails at 50 ms for path derivation or the teacher brief, 20 ms for effective evidence, 100 ms for a 4,000-record rollup, or 150 ms to parse and serialise the subject. The baseline build is about 4.2 MB of output with a 1,147 kB main chunk and a 1,328 kB PDF worker.

Discipline packs and heavy engines must load through a dynamic import, so a subject pays only for its packs (today packs select prompt text only, and `pdfjs` is the one lazy engine); a pack that cannot fit its own lazy chunk is redesigned or deferred, never added to the initial bundle.

Surfaces a learner opens on purpose — subject settings, the command palette and save dialog, the bank and its lookup card, Notebook, sources, the subject folder, file viewers, method guides, the mistake ledger, the export sheet, the subject export and the profile form — are their own lazy chunks. The first paint carries only the desk, and a chunk that a keystroke opens (⌘K, ⌘,) is warmed while the desk is idle so its first field still paints in the frame of the keypress.
 The installed app should stay well under 100 MB for normal features (the macOS .app is about 14 MB because Tauri uses the system webview). The hard ceiling the learner set is 1–2 GB, reserved for future on-device models such as lecture transcription, and any feature that needs it must bring its own ADR.
