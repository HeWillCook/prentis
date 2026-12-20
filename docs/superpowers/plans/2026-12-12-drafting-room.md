# Manywise Drafting Room implementation plan

> **For agentic workers** · Use superpowers:executing-plans to work through the checkboxes inline. Follow the repository’s AGENTS.md. Leave commits, branches and delegation to explicit user instructions.

**Goal** — Let a learner ask about a specific part of a working drawing, see the teacher point back, and resume their unfinished answer on the same sheet.

**Architecture** — Extend the React desktop UI around the current lesson reducer, stepper and journal. The existing trace drives the picture. Keep visual focus, pane visibility and animation local to the UI. The first delivery runs offline with the current simulated teacher.

**Tech stack** — Tauri 2 on macOS, React 19, strict TypeScript, CSS, local SVG, Web Animations, Vitest and Testing Library. Use the installed dependencies.

**Spec** — [Design and acceptance](../specs/2026-12-12-drafting-room.md) · [Interactive chat](../../design/drafting-room.html#chat) · [Product](../../../PRODUCT.md) · [First lesson](../specs/2026-12-11-manywise-poc-design.md#the-first-lesson) · [Architecture](../../../ARCHITECTURE.md) · [Glossary](../../../GLOSSARY.md)

## Start here

Implement Tasks 1–4 first and demonstrate the complete **Wait list** exchange in the running app. Tasks 5–7 complete the app-wide pass. This work can proceed independently of source import and provider access in the [two-day plan](2026-12-11-manywise-poc.md#working-map).

Open the HTML study directly with `#chat`. Inspect `renderChat`, `showThread`, `updatePin`, `showTube` and `illustrate`. Compare the initial view, one selected part, the cutaway, chat alone and a second subject. Then open the real demo. The study supplies the look and behavior. The desktop app owns the lesson, tool actions, storage and truth about what the teacher knows.

Paths below are relative to `apps/desktop/` unless prefixed with `docs/` or described as root files. Run commands from the repository root. Use `pnpm` 10.34.10 or substitute `npx --yes pnpm@10.34.10` if pnpm is unavailable. First run `pnpm check` and record any pre-existing failures. Run the focused command for each task after adding its test and again after the implementation. Check that the first failure is the intended missing behavior.

## Global constraints

- Keep the current four saved-practice destinations. Chat and workbench are views inside Learn. The demo’s Missed wake-ups and Questions routes remain available. The standalone prototype’s navigation, fixtures and global script stay out of the desktop bundle.
- Preserve the existing lesson, checkpoint preview, `TeacherPort`, `useJournal`, strict draft schema and save failures. No new permissions, storage migration, remote assets, model calls on gestures or executable model output.
- Only deliberate answer submission can produce evidence. Never derive mastery from a question, a highlight, elapsed time or a replay. Preserve assistance, solution exposure, correction and retry semantics.
- Only change presentation defaults after a product decision. Scope the new look to Drafting Room. Keep the other palettes usable. Have one set of functional controls across appearances.
- Use synthetic examples. Keep demo work temporary and saved practice local. Keep the simulated teacher label and save status visible.

## Review focus

| Failure to catch | Proof |
| --- | --- |
| Changing palette or pane remounts the exercise or loses a draft | Tasks 1–2, preserve both text fields, marker, step and focus |
| A late reply points at a different thread or changed trace | Task 3, stale or unsupported references remain readable and inert |
| Pointing reveals a result, accidentally predicts an event or sends hidden state | Tasks 3–4, inspect the turn and compare state before and after |
| Replaying the paint animation restarts the exercise or hides keyboard controls | Task 4, independent redraw and reduced-motion checks |
| Saving a reply overwrites an answer, loses a long question or mislabels its author | Task 5, cancel, validate, save once and reopen |

---

## Task 1 · Make the real workspace look like the study

**Files** — Modify `Appearance.tsx`, `palettes.css`, `theme.css`, `Shell.tsx` and `Thread.tsx` under `src/ui/`. Create `src/ui/drafting-room.css`. Test in `src/ui/Shell.test.tsx`.

**Interface** — Extend the existing `palettes` choices with `'drafting-room'` and the visible name **Drafting Room**. Reuse `usePreference` and root `data-palette`, `data-theme` and `data-keys`. Show **Paper** and **Blueprint** as the visible names for light and dark within this palette. Preserve accessible mode-switch names.

- [ ] Add `switches paper stock without replacing the exercise`. Enter a prediction, reasoning and unfinished question, choose Drafting Room, toggle both modes and key heights, then remount against the same preference store. Assert the lesson values survive the toggles and appearance survives remount. Keep the Iris/default and blocked-storage tests.
- [ ] Run `pnpm --filter desktop test src/ui/Shell.test.tsx`. Expect the new palette lookup to fail.
- [ ] Map the study’s colors to existing semantic palette variables in both modes. Import the scoped stylesheet from `theme.css`. Build the warm sheet, edge shadow, cobalt line work, folder strip and pressed keys. Use the actual Operating Systems label and ochre strip. Keep the subject rail collapsible. Show the real save warning above all sheets.
- [ ] Rerun the test. In `pnpm dev:demo`, compare both stocks with the study and switch back to Iris. Verify that text, key height and keyboard focus remain legible in all three views.

## Task 2 · Put the conversation and workbench on one sheet

**Files** — Under `src/ui/`, modify `Thread.tsx`, `Workbench.tsx` and `drafting-room.css`. Extract `src/ui/QuestionComposer.tsx`. Extend `tests/lesson.test.tsx` and `tests/course.test.tsx`.

**Interface** — Keep `Thread` in charge of `reduceLesson`, `switchThread`, `ask`, `review`, pending turns and drafts. Give the composer controlled props `value: string`, `onChange(text: string): void`, `onSend(): void`, `onStop(): void`, `pending: boolean` and a textarea ref. Leave hint, solution and artifact actions with their current owners.

- [ ] Add `hiding the workbench keeps the same conversation and prediction`. Set step 1, marker 3, reasoning and a multiline draft. Collapse, reopen, resize by keyboard and visit Topics → Learn. Assert the same text, marker and step. Test the independent Questions draft separately. Add `Enter sends once, Shift+Enter inserts a line, composition Enter does nothing`.
- [ ] Run `pnpm --filter desktop test tests/lesson.test.tsx tests/course.test.tsx`. Expect the missing same-thread hide control and multiline behavior to fail.
- [ ] Style the transcript, byline, slips, suggested question, ruled composer and send/stop key. Retain the 1,000-character limit and **Ask a question** name. Sending a suggestion leaves typed text alone. Only clear a submitted draft once accepted. A streamed response must not move focus, announce each token or drag a reader away from older messages.
- [ ] Keep a resizable divider and use the existing 30–55% bounds and two-point keyboard steps. Start near 50% for Drafting Room. **Hide workbench** changes only the view of `wake`. **Questions** still switches threads. In narrow layouts show one pane and an **Open drawing** strip with a named return action. Use available pane width, starting with the study’s 624 px breakpoint. Switch earlier if either pane clips. Pause playback while hidden. Opening a review must make its preview and confirmation reachable.
- [ ] Repeat the focused tests, including Stop → Retry, Escape from review, navigation with unsaved changes and returning to Photo export. Confirm no duplicated workbench or offscreen tab stops.

## Task 3 · Point from chat to the work and back

**Files** — Create `src/ui/figureReferences.ts` and `src/ui/figureReferences.test.ts`. Modify `Thread.tsx`, `QuestionComposer.tsx`, `Workbench.tsx` and `drafting-room.css` in that directory. Add integration cases to `tests/lesson.test.tsx`.

**Interface** — Define `type FigurePart = 'queue' | 'wait-list' | 'signal' | 'worker'`. Associate A–D with **Queue**, **Wait list**, **Signal**, **Worker** in that order. Expose `partForQuestion(text: string): FigurePart | undefined` and `formatQuestion(text: string, part?: FigurePart): string`. Store an optional UI selection with its thread, activity and revision. Use the existing plain-text `ask` path.

- [ ] Add `a reference focuses a value without selecting a prediction` and `only the displayed label and question leave the composer`. Pin B, type “Who can join?”, remove, re-pin and send. Assert exactly one call with `text === 'Wait list · Who can join?'`, no checkpoint or private reasoning, unchanged trace, response, hint count and submissions. Test a combined length of 1,001, stale revision, a thread switch and an unknown label.
- [ ] Run `pnpm --filter desktop test src/ui/figureReferences.test.ts tests/lesson.test.tsx`. Expect missing references.
- [ ] For this offline example, map the known suggested questions to an allowlist of parts. Show a link alongside the completed direct reply for a recognized question. Link to a **concept**, never a historical numeric value. Keep arbitrary text escaped and unlinked. No markup parsing or new teacher action. Use the existing `demoTeacher` wait-list reply. For example, recognize “What is a wait list?” and questions with the explicit “Wait list · ” prefix. Use the same **B · Wait list** action for both.
- [ ] Give each live value a labeled button, distinct from the prediction buttons. Activating the reply link reveals and focuses its matching value. Activating a value pins it above the composer and returns to chat on a narrow screen. Provide a named remove button. Show the exact outgoing prefix and count it against 1,000. Block overflow with an explanation, preserving all input. Clear stale pins on revision or thread change. A pin is temporary and never silently attaches to a restored draft.
- [ ] Rerun the tests. Use a stream spy for 100 highlights, resizes and removals with zero requests. Deliver a late response after switching threads. Confirm it cannot select anything or alter either draft.

## Task 4 · Let the drawing explain the next step

**Files** — Create `src/ui/TraceFigure.tsx`, `src/ui/figureMotion.ts` and `src/ui/TraceFigure.test.tsx`. Modify `src/ui/Workbench.tsx`, `drafting-room.css` and `tests/lesson.test.tsx`.

**Interface** — `TraceFigure` consumes `trace: StepperState`, `selected?: FigurePart` and `onPick(part: FigurePart): void`. Use `currentTrace(trace)` from the public teaching-tools entry point. Keep the existing event list, response, transport and Text view. `animateFigure(svg: SVGSVGElement): () => void` returns an immediate finish/cleanup function.

- [ ] Add `the figure cannot reveal the outcome before prediction`. At cursor 2 assert the queue has one item and the signal is unsent. Focus the wait list, then redraw. Assert no step, prediction, reveal, new turn or assessment. After an actual answer, move registration earlier, replay and compare diagram values with Text view. Test missing animation APIs and reduced motion.
- [ ] Run `pnpm --filter desktop test src/ui/TraceFigure.test.tsx tests/lesson.test.tsx`. Expect the shared figure to be missing.
- [ ] Turn the existing values into one labeled SVG and accessible HTML controls on the gridded workbench. Draw a queue tray, registration list, signal path and worker using the shared pigments. Show only current state. A selected part gets a leader and a short factual note. Use the same values for text and visual views. No second simulation.
- [ ] Give the existing **B · Wait list** action the accessible name **B · Wait list — Inspect wait list**. Emphasize registration at the current step. After the existing feedback permits exploration, link to the existing reorder/replay controls. Preserve `predictionPause`, assistance previews and the original submitted trace. Different explanations must retain their existing different follow-ups.
- [ ] Reuse the study’s contour and per-shape stroke technique with component-local SVG IDs. Track first appearance by activity and figure identity in the mounted workspace. A resize, theme switch, streamed token, cursor change or return from Topics must not restart it. Finish on pointer or keyboard interaction, clean up on unmount, and show final art if motion is unavailable. **Redraw** affects graphics only.
- [ ] Rerun focused tests and `pnpm check`. Show the first complete exchange in demo and saved practice before proceeding. Compare the gridded sheet with the study at the same width. Record any unresolved visual or input issue.

## Task 5 · Keep useful answers in Artifacts

**Files** — Modify `src/ui/courseNavigation.ts`, `src/ui/Thread.tsx`, `src/ui/Artifacts.tsx` and `tests/course.test.tsx`.

**Interface** — Extend UI-only `Creation` with `prefill?: { title: string, body: string }`. Use `kind: 'note' | 'flashcard'` for these actions. Keep `ArtifactComposer`, `artifactSchema`, `saveArtifact` and current origin rules as the save path.

- [ ] Add `saving a reply is explicit and preserves both drafts`. Cancel a bookmark, then save once and reload. Assert correct activity, text, origin, one library entry and no new evidence. Cover a 161-character question, an edited answer and missing prior question.
- [ ] Run `pnpm --filter desktop test tests/course.test.tsx`. Expect the reply actions to be missing.
- [ ] In saved practice, offer **Save reply** on completed teacher explanations and **Make flashcard** on paired questions and answers. Prefill an editable note or question and answer. Do not replace the prefill with the topic template on mount. Respect 160-character titles and 16,000-character bodies. Request an edit for overflow without silently cutting text. Keep unpaired replies note-only. Omit durable save actions in the temporary demo.
- [ ] Rerun the test. Check cancel returns focus, an edited card is attributed correctly and a failed journal flush still shows the existing retry route.

## Task 6 · Carry the identity across the app

**Files** — Under `src/ui/`, update `Shell.tsx`, `Progress.tsx`, `SkillTrail.tsx`, `TopicPage.tsx`, `Artifacts.tsx`, `Replay.tsx`, `ExportTask.tsx`, `TeacherHelp.tsx` and `drafting-room.css` where needed. Test in `tests/course.test.tsx`, `tests/history.test.tsx` and `tests/milestones.test.tsx`.

- [ ] Add `paper and blueprint preserve course and artifact context`. In Drafting Room change Map → List, open the same topic, search Uploads, cancel import, return to Learn and reopen a replay. Assert identical topic IDs, suggested step, search state on cancel, saved answer and active draft. Check the local help composer separately from the streamed teacher.
- [ ] Run `pnpm --filter desktop test tests/course.test.tsx tests/history.test.tsx tests/milestones.test.tsx`. Verify the missing themed surfaces against the study in the running app.
- [ ] Give Welcome a real subject folder, Progress a connected ink path with labeled evidence, Topics a readable index, and Artifacts distinct covers with visible origin. Use the same composer styling in TeacherHelp and Photo export while keeping their local reply and storage paths. Scope the treatment to the app chrome around imported pages. Leave document content and PDF colors intact.
- [ ] Rerun focused tests. Compare both stocks on empty, populated, unavailable and error states. Exercise keyboard replay, correction and saving a copy. Check for mock subject tabs, fictional progress or inert controls and remove any found.

## Task 7 · Verify and hand back

- [ ] Run `pnpm check`, `pnpm --filter desktop build:web` and `git diff --check`. Expect type, boundary, Vitest, native, production bundle and whitespace checks to pass. Record blocked checks honestly.
- [ ] Run `pnpm dev:demo` and `pnpm dev` separately. Review 1300 × 860 and 540 × 520, enlarged text, 200% zoom, reduced motion, visible keyboard focus and both stocks. Check the divider, preview cancellation, delayed reply, interrupted turn, failed save recovery and restoration after restart using synthetic data.
- [ ] Follow [Experience Review](../../../PRODUCT.md#experience-review) and [continuity checks](../../trials/continuity.md). Ask a learner to point out the next action and what the teacher saw. Record observed answers or explicitly mark the human trial outstanding. Do not infer learning effectiveness from test results.
- [ ] Update root `README.md` with the shipped entry point and add `docs/trials/drafting-room.md` with the build, screenshots or recordings, observations, test results and remaining gaps. Keep offline simulation, live access and human evidence separate.

## After this delivery

Use the [lily cutaway](../../design/drafting-room.html#chat) as the next independent test of the drawing pattern. Bring it into an isolated offline example with the same composer, labels and motion before generalizing. A real multi-subject shelf, arbitrary threads and model-authored diagrams require their own storage and trust decisions. Keep the prototype available for those explorations.
