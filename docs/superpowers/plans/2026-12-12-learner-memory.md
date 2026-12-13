# Learner Memory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give personal subjects an app-owned record of what the learner showed. Build the following from it:

- the subject overview;
- watch-for notes and parking;
- a path that moves without approval;
- a next-day opening;
- a learner profile shared across subjects;
- spoiler holds and hint levels;
- a compact brief for the teacher.

**Architecture:** The app owns the evidence. Portable TypeScript records it:

- in `learning`: deriving levels, stuck detection and the task hash;
- in `app`: recording, applying teacher interpretations, the brief and profile rules;
- in `teaching-tools`: spoiler matching.

The teacher proposes interpretations through new validated reply fields. Each is applied immediately with a local Undo. The Rust host gets one migration and two narrow profile commands, and adds the brief to the approved prompt.

**Tech Stack:** React 19, TypeScript 5.9, zod 4, Vitest, Tauri 2, Rust (rusqlite, serde_json).

**Spec:** [docs/superpowers/specs/2026-12-12-learner-memory-design.md](../specs/2026-12-12-learner-memory-design.md)

## Global Constraints

- Module edges are enforced by `node scripts/check-boundaries.mjs`. `learning` may import only `contracts`; `teaching-tools` only `contracts` and `workbench`; `app` anything except `adapters` and `ui`. Import through each module's `index.ts`. Portable modules use no `Date`, `crypto` or `setTimeout`: pass the clock and IDs in.
- The subject stays `version: 1`. Every new field is optional. Folders without the new fields open and save unchanged.
- The model never writes evidence. Every new reply field is validated with zod. An invalid field is dropped and usable text is kept.
- No extra model calls for: the opening offer, local path advance, **Stay on this**, Undo, dismissals, reveals and hint bookkeeping.
- No automatic retries, including after a spoiler hold.
- Use synthetic fixtures only. No real course notes or answers.
- Commit only when the user has authorized commits (AGENTS.md). Otherwise leave the changes staged-ready and report.

These limits are copied from the spec:

| Item | Limit |
| --- | --- |
| Evidence | ≤ 4,000 records, oldest dropped |
| Struggle text | ≤ 200 chars, ≤ 12 active |
| Profile notes | ≤ 24 notes, text ≤ 160 chars |
| Park reason | ≤ 160 chars |
| Brief | ≤ 4,000 chars |
| Hint levels | 1–3 |
| Stuck | ≥ 3 misses on one step since its last match, with ≥ 2 distinct help kinds |
| Retention | a second independent result on a different task, a different day, ≥ 24 h later |

## Review Focus

1. **A late reply after the learner moved on.** Evidence and parking from that reply attach to the board and step that were sent, not the current one. Tests are in Task 6.
2. **The learner explicitly asks for the answer.** Held text and walkthrough steps always offer **Show anyway**, which records a reveal. Nothing is irreversibly removed. Tests are in Tasks 4 and 10.
3. **Ordinary numbers that look like answers.** "Step 2", "n = 16" or a small-integer key such as 5 must not be held. Integer keys with |v| < 10 are skipped. Tests are in Task 4.
4. **Undo after something else changed.** An Undo chip reverts only its own change and disappears when the next teacher reply lands. Undoing a path change keeps the new reply's entries. Tests are in Tasks 6 and 11.
5. **The profile store is unavailable or fails to save.** The reply still lands, the chip says "Couldn't save to your profile", and lessons still send with no profile notes. Tests are in Tasks 8 and 11.

---

### Task 1: Contracts for memory, overview, profile and new reply fields

**Files:**
- Create: `apps/desktop/src/contracts/memory.ts`
- Modify: `apps/desktop/src/contracts/studio.ts` (walkthrough step, entry, subject, `TeacherReply`, `Share`, `StudioPort`)
- Modify: `apps/desktop/src/contracts/index.ts` (add `export * from './memory'`)
- Test: `apps/desktop/tests/memory.test.ts`

**Interfaces:**
- **Produces, in `contracts/memory.ts`:** zod schemas and their inferred types `EvidenceRecord`, `PendingHelp`, `Overview`, `OverviewPatch`, `Struggle`, `StrugglePatch`, `Parked`, `ProfileNote`, `LearnerProfile`, `ProfilePatch`, `ParkRequest`, plus `emptyProfile: LearnerProfile = { version: 1, notes: [] }`.
  - `evidenceRecord`:
    - `{ id, thread: id, at: int ≥0, day: /^\d{4}-\d{2}-\d{2}$/, topicId?: id, board: int 0..499, step: int 0..30, task: /^[0-9a-f]{16}$/`
    - `result: 'match'|'mismatch'|'continue'|'retry'|'revealed'|'parked', keyed: boolean`
    - `help: { hint: int 0..3, walkthrough: boolean, visual: boolean, revealed: boolean } }`
  - `pendingHelp`: `{ thread: id, board, step, hint: int 0..3, walkthrough: boolean, visual: boolean }`
  - `overview`:
    - `{ kind: 'exam'|'test'|'course'|'skill'|'interest', title: 1..120 chars`
    - `dates: {label 1..60, date YYYY-MM-DD}[] ≤6`
    - `measures: {label 1..60, target?: ≤20, best?: ≤20}[] ≤12`
    - `materials: {label 1..80, have: boolean}[] ≤16`
    - `notes?: ≤400 }`
  - `overviewPatch`: `overview.partial()`. A provided key replaces that key.
  - `struggle`: `{ id, text 1..200, topicId?: id, evidence: id[] 1..8, status: 'active'|'resolved'|'dismissed' }`
  - `strugglePatch`: `{ add?: {text, topicId?, evidence}[] ≤3, resolve?: id[] ≤12 }`
  - `parked`: `{ id, thread: id, board, step, topicId?: id, reason 1..160, returnBy: YYYY-MM-DD }`
  - `parkRequest`: `{ reason 1..160, returnBy: YYYY-MM-DD }`
  - `profileNote`: `{ id, text 1..160, kind: 'said'|'observed', basis?: 1..60, updated: int ≥0 }`
  - `learnerProfile`: `{ version: literal 1, notes: profileNote[] ≤24 }`
  - `profilePatch`: `{ add?: {text, kind, basis?}[] ≤3, remove?: id[] ≤24 }`
- **Produces, in `studio.ts`:**
  - walkthrough step gains `held: z.literal(true).optional()`;
  - entry gains `spoiler: z.string().max(16000).optional()` (original unredacted text) and `parkId: id.optional()`;
  - subject gains optional `evidence: evidenceRecord[] ≤4000`, `pendingHelp`, `overview`, `struggles: struggle[] ≤40`, `parked: parked[] ≤30`;
  - `TeacherReply` gains `overview?: OverviewPatch; struggle?: StrugglePatch; profile?: ProfilePatch; park?: ParkRequest; pathStep?: string; spoiler?: string`, and `move` widens to `'continue'|'retry'|'park'`;
  - `Share` gains `brief?: string`;
  - `StudioPort` gains optional `loadProfile?(): Promise<LearnerProfile>` and `saveProfile?(profile: LearnerProfile): Promise<void>`.

- [ ] **Step 1: Write the failing tests** in `tests/memory.test.ts`:
  - `old subjects parse unchanged`: `subject.parse(newSubject('a','Stats'))` succeeds. Round-tripping through `JSON.parse(JSON.stringify(...))` gives a deep-equal value.
  - `new fields validate their bounds`:
    - a subject with one valid `evidence`, `overview` (`kind:'test'`, measures `[{label:'Math',target:'30',best:'26'}]`), `struggles` and `parked` parses;
    - an evidence `task` of `'xyz'` fails;
    - a struggle with `evidence: []` fails;
    - a profile with 25 notes fails;
    - a park `returnBy` of `'Tuesday'` fails.
- [ ] **Step 2: Run** `pnpm --filter desktop exec vitest run tests/memory.test.ts`. Expected: FAIL, because the imports aren't found.
- [ ] **Step 3: Implement** the schemas and type additions listed under Interfaces. Reuse `id` from `./activity`.
- [ ] **Step 4: Run** the same command, then `pnpm typecheck`. Expected: PASS. If an existing `TeacherReply.move` consumer fails the type check, narrow it explicitly where it lives.
- [ ] **Step 5: Commit** (if authorized): `git commit -m "Add contracts for learner memory, overview and profile"`.

### Task 2: Deriving levels, stuck and the task hash (`learning`)

**Files:**
- Create: `apps/desktop/src/learning/steps.ts`
- Modify: `apps/desktop/src/learning/index.ts` (`export * from './steps'`)
- Test: `apps/desktop/src/learning/steps.test.ts`

**Interfaces:**
- **Consumes:** `EvidenceRecord` (Task 1).
- **Produces:**
  - `type StepLevel = 'not checked' | 'with help' | 'reviewed' | 'independent'`
  - `type TopicProgress = { level: StepLevel; retention: boolean; attempts: number; last?: EvidenceRecord }`
  - `stepProgress(records: EvidenceRecord[], now: number): Map<string, TopicProgress>`, keyed by `topicId`, where records without a topic use the key `''`
  - `isStuck(records: EvidenceRecord[], at: { thread: string; board: number; step: number }): boolean`
  - `taskHash(text: string): string`: 16 lowercase hex characters, FNV-1a 64-bit with BigInt
  - `helpKinds(help: EvidenceRecord['help']): number`: counts `hint>0`, `walkthrough`, `visual`

Level rules:
- Only records with `at <= now` count.
- A topic is `independent` if any `match` record is `keyed` with all help zero or false, and no earlier record on the same `task` has `result:'revealed'` or `help.revealed`.
- `reviewed` if any unkeyed `continue` has no help and the topic isn't independent.
- `with help` if any `match` or `continue` exists.
- Otherwise `not checked`.
- `retention` holds when two independent records have different `task`, different `day`, and are at least 86,400,000 ms apart.
- `isStuck` counts `mismatch`/`retry` on that exact thread, board and step after the last `match`/`continue` there. It needs the count ≥ 3 and the union of help kinds across those records ≥ 2.

- [ ] **Step 1: Write the failing tests:**
  - `a clean keyed match is independent`.
  - `a hint-level-2 match is with help`.
  - `a reveal on the same task blocks independence on a later clean match`.
  - `an unkeyed continue without help is reviewed`.
  - `same-day second independent result is not retention, next-day different-task result is`.
  - `three misses with hint and walkthrough are stuck; three misses with only hints are not; a match resets`.
  - `taskHash is stable and 16 hex chars`, e.g. `taskHash('a')` equals itself across calls and matches `/^[0-9a-f]{16}$/`.
- [ ] **Step 2: Run** `pnpm --filter desktop exec vitest run src/learning/steps.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `steps.ts` per the rules above.
- [ ] **Step 4: Run** the same command and `pnpm check:architecture`. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 3: Recording evidence and applying teacher memory (`app/memory.ts`)

**Files:**
- Create: `apps/desktop/src/app/memory.ts`
- Modify: `apps/desktop/src/app/index.ts` (`export * from './memory'`)
- Test: `apps/desktop/tests/memory.test.ts` (extend)

**Interfaces:**
- **Consumes:** Task 1 types; `stepProgress`, `isStuck`, `taskHash` (Task 2); `mainThread`, `changeMain`, `guidance` from `./guidance`.
- **Produces:**
  - `type Clock = { now: number; day: string; id: () => string }`
  - `type StepAt = { thread: string; board: number; step: number }`
  - `type SavedChange = { kind: 'overview'|'struggle'|'park'|'path'|'profile'; label: string; undo?: (data: Subject) => Subject }`
  - `stepAt(data: Subject): StepAt | undefined`: the main thread's current board, if it has a tool, and `work.index`
  - `taskOf(data: Subject, at: StepAt): string`: `taskHash(tool.title + '\n' + promptOfStep)`, where the prompt is the step's `ask`, the quiz title, the card `ask`, or the canvas question `ask`
  - `noteHelp(data: Subject, at: StepAt, kind: 'hint'|'walkthrough'|'visual'): Subject`: increments `hint` (capped at 3) or sets the flag. Replaces `pendingHelp` if it was for a different step.
  - `recordStep(data: Subject, at: StepAt, result: EvidenceRecord['result'], keyed: boolean, clock: Clock): Subject`:
    - appends evidence with `help` from the matching `pendingHelp`, plus `revealed` when a prior record on the same task was a reveal;
    - clears `pendingHelp` on `match`/`continue`;
    - drops the oldest records beyond 4,000;
    - when the result is `match`/`continue` on the final step of the board, calls `advancePath`.
  - `advancePath(data: Subject, now: number): Subject`: sets `journey.next` to the first path step after the current `next` whose `stepProgress` level isn't `independent` and that has no `parked` item, wrapping to earlier unfinished steps. It's a no-op without a journey.
  - `overviewOf(data: Subject): Overview | undefined`: returns `data.overview`. Otherwise, when `data.deadline` is set, returns `{ kind:'exam', title: data.name, dates:[{label:'Deadline', date: data.deadline}], measures:[], materials:[] }`.
  - `applyOverview(data: Subject, patch: OverviewPatch): { data: Subject; saved?: SavedChange }`: merges onto `overviewOf(data)` (with defaults `kind:'course'`, `title:data.name`, `[]`). Undo restores the previous `overview` value exactly.
  - `applyStruggles(data: Subject, patch: StrugglePatch, clock: Clock): { data: Subject; saved?: SavedChange }`: adds only notes whose evidence IDs all exist in `data.evidence`, keeping ≤ 12 active and dropping extras. `resolve` sets the status to `resolved`.
  - `parkStep(data: Subject, at: StepAt, request: ParkRequest, clock: Clock): { data: Subject; parkId: string }`: appends `parked` and a `parked` evidence record.
  - `unpark(data: Subject, parkId: string): Subject`: removes the item and sets the main thread's `current` back to its board when that board still exists.
  - `openingOffer(data: Subject, today: string): { topicId?: string; text: string } | undefined`. It applies when the latest evidence on the current topic (or the last topic with evidence) has `result` in `revealed|parked`, or `help` non-zero, **and** its `day < today`. The text is `'Last time this took ' + describeHelp(help) + '. Try one fresh question first?'`, where `describeHelp` gives "a hint", "N hints", "a walkthrough", "a visual" or "seeing the answer", joined with " and ".

- [ ] **Step 1: Write the failing tests:**
  - `recordStep attaches pending help and clears it on a match`.
  - `evidence beyond 4000 drops the oldest`.
  - `a reveal is remembered on the same task`.
  - `overviewOf migrates a deadline-only subject`.
  - `applyOverview merges and Undo restores the earlier overview`.
  - `a struggle citing an unknown evidence id is dropped`.
  - `only 12 struggles stay active`.
  - `parkStep then unpark returns the board`.
  - `finishing the board's last step advances journey.next past independent and parked steps`.
  - `openingOffer appears the next day after assisted work and not the same day`.
- [ ] **Step 2: Run** `pnpm --filter desktop exec vitest run tests/memory.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `app/memory.ts`. Every function is pure and returns a new `Subject`.
- [ ] **Step 4: Run** the tests plus `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 4: Spoiler holds

**Files:**
- Create: `apps/desktop/src/teaching-tools/spoilers.ts`
- Modify: `apps/desktop/src/teaching-tools/index.ts` (`export * from './spoilers'`)
- Create: `apps/desktop/src/app/spoilers.ts` (composition over a reply), exported from `app/index.ts`
- Test: `apps/desktop/tests/spoilers.test.ts`

**Interfaces:**
- **Produces, in `teaching-tools/spoilers.ts`:**
  - `type AnswerKey = { step: number; value?: number; tolerance: number; text?: string }`
  - `answerKeys(tool: Activity, from: number): AnswerKey[]`: numeric `check.value` for steps or cards with index ≥ `from`, and for a canvas `question.check`. For a short-answer quiz (no choices), `text: answer` when it is ≤ 40 chars, plus its `numeric` value when parsable. Integer keys with |v| < 10 are omitted. `tolerance` is `check.tolerance ?? 1e-9 * max(1, |v|)`.
  - `findSpoiler(text: string, keys: AnswerKey[]): { start: number; end: number; step: number }[]`. Candidates are:
    - decimals and integers;
    - `\sqrt{n}` and `sqrt(n)` with numeric `n`;
    - `\frac{a}{b}`, `\dfrac{a}{b}` and `a/b` with numeric parts.

    A candidate with `d` decimal places matches when `|c−v| ≤ max(tolerance, 0.5·10^−d)` and either `d ≥ 1`, or the candidate is a root or fraction, or it equals an integer key exactly. Text keys match case-insensitively on word boundaries.
- **Produces, in `app/spoilers.ts`:** `holdBackSpoilers(reply: TeacherReply, board: { tool: Activity; work: Work } | undefined, checkpointStep?: number): { reply: TeacherReply; held: boolean }`.
  - **Where the keys come from:** if `reply.tool` exists, `answerKeys(reply.tool, 0)`. Otherwise, when `board` exists and `!board.work.shown`, `answerKeys(board.tool, checkpointStep !== undefined ? checkpointStep + 1 : board.work.index)`.
  - **Walkthrough steps:** each step whose `how` or `why` matches is marked `held: true`.
  - **Text:** if `reply.text` matches, store the original in `spoiler` and replace each match with `▢`.
  - **Demonstration:** an `explanation.kind === 'demonstrate'` whose JSON matches is dropped, setting `visualUnavailable: true`.
  - **Result:** `held` is true when anything was held. `TeacherReply` gains `spoiler?: string` (passed through `addReply` into the entry).

- [ ] **Step 1: Write the failing tests:**
  - `the ISYE case`:
    - a `steps` tool where step 2 has `check {value: 3.4641, tolerance: 0.002}` and step 1 has key 7;
    - a reply with that tool and a walkthrough step whose `how` contains `$\sqrt{12} \approx 3.4641$`;
    - expect that walkthrough step to be `held`, the others untouched, and `held === true`.
  - `a hint containing 3.46 is redacted with ▢ and keeps the original in spoiler`.
  - `"Step 2", "n_1 = 16" and a key of 7 are not held`.
  - `\frac{8}{3} matches key 2.6667 with tolerance 0.001`.
  - `a revealed board is not checked`.
  - `checkpoint feedback on step 2 may mention step 2's value but not step 3's`.
- [ ] **Step 2: Run** `pnpm --filter desktop exec vitest run tests/spoilers.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both files.
- [ ] **Step 4: Run** the tests and `pnpm check:architecture`. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 5: Parse the new reply fields

**Files:**
- Modify: `apps/desktop/src/agent/lesson.ts` (`parseLesson`)
- Test: `apps/desktop/tests/memory.test.ts` (extend)

**Interfaces:**
- **Consumes:** `overviewPatch`, `strugglePatch`, `profilePatch`, `parkRequest` (Task 1).
- **Produces:** `parseLesson` sets the following on the returned reply:
  - `overview`, `struggle`, `profile` and `park` when each one `safeParse`s;
  - `pathStep` when it is a string of ≤ 96 chars;
  - `move: 'park'` only when `park` parsed.

  An invalid field is dropped and never makes the reply invalid or sets `visualUnavailable`.

- [ ] **Step 1: Write the failing tests:**
  - `valid memory fields survive parsing`.
  - `an invalid overview date is dropped while text, tool and plan remain`.
  - `move park without a park object becomes no move`.
- [ ] **Step 2: Run** the file. Expected: FAIL.
- [ ] **Step 3: Implement** in `parseLesson`, before the `explanation` early return, so that memory fields survive alongside an explanation.
- [ ] **Step 4: Run** the file, plus `tests/adaptive.test.ts` and `tests/whiteboard.test.tsx`. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 6: `finishTurn`: evidence, spoilers, parking and path movement on each reply

**Files:**
- Create: `apps/desktop/src/app/turn.ts`, exported from `app/index.ts`
- Modify: `apps/desktop/src/app/guidance.ts`:
  - `addReply` passes `spoiler` and `parkId` into the entry;
  - add `revertPath`;
  - the check branch of `finishLesson` treats `focus.request === 'hint'` like a walkthrough request (main, no `checkIn`, no `followUp`).
- Test: `apps/desktop/tests/memory.test.ts` (extend)

**Interfaces:**
- **Consumes:** Tasks 3–5, including `advancePath` from Task 3; the existing `finishLesson`, `acceptPlan` and `guidance`.
- **Produces:**
  - `revertPath(data: Subject, before: Pick<Subject,'journey'|'topics'|'goal'>, planIndex: number): Subject`: restores the three fields and sets `journey.accepted = max(before accepted, planIndex)` so the plan doesn't reappear as pending.
  - `finishTurn(sent: Subject, live: Subject, reply: TeacherReply, share: Share, clock: Clock): { data: Subject; saved: SavedChange[]; profile?: ProfilePatch }`, in order:
    1. **Hold spoilers.** Take the board from `mainThread(sent)`'s current entry. When `share.check` is set, pass `checkpointStep` = the board's `work.index`.
    2. **Finish the lesson.** `finishLesson(sent, live, held.reply, share)`.
    3. **Record a checkpoint.** If `share.check` with `focus.submission === 'exercise'` and the reply produced a `followUp`, call `recordStep` at the **sent** step. The result is `mismatch` when `focus.keyMatches === false`, otherwise `followUp`. `keyed = typeof focus.keyMatches === 'boolean'`. For `focus.request === 'hint'`, call `noteHelp(…,'hint')` instead. For `'walkthrough'`, call `noteHelp(…,'walkthrough')`.
    4. **Note visuals.** If the new entry has `help` of kind `demonstrate`/`compare` at the sent step, call `noteHelp(…,'visual')`.
    5. **Park.** If `reply.park`, call `parkStep` at the sent step and set the new entry's `parkId`. Saved `{kind:'park', label:'Come back to: ' + topic}`.
    6. **Apply overview and struggles.** Apply `reply.overview` and `reply.struggle`, collecting `saved`.
    7. **Update the path while learning.** When `guidance(live).phase === 'learning'`:
       - `reply.plan` with a tool: run `acceptPlan` on the new entry index. Saved `{kind:'path', label:'Path updated', undo: d => revertPath(d, before, index)}`.
       - `reply.pathStep` naming an existing step: set `journey.next` to it.
    8. **Return the profile patch.** `profile: reply.profile` is returned for the UI to apply (Task 8).

- [ ] **Step 1: Write the failing tests:**
  - `a keyed mismatch checkpoint records mismatch with the hint level pending`.
  - `a late checkpoint reply records against the sent step after the learner moved to step 3`.
  - `a learning-phase plan applies immediately and Undo restores the journey while keeping the reply entry`.
  - `finishing the last step advances journey.next locally with zero teach calls` (call `recordStep` directly).
  - `park reply parks the sent step and the entry carries parkId`.
  - `a calibration-phase plan still waits for Start`.
- [ ] **Step 2: Run** the file. Expected: FAIL.
- [ ] **Step 3: Implement** `turn.ts` and the `guidance.ts` additions.
- [ ] **Step 4: Run** the file and `tests/guidance.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 7: The brief, and the host adding it to the prompt

**Files:**
- Create: `apps/desktop/src/app/brief.ts`, exported from `app/index.ts`
- Modify: `apps/desktop/src-tauri/src/subjects.rs` (`preview`): read `share["brief"]`
- Test: `apps/desktop/tests/memory.test.ts` (extend), plus a Rust unit test in `subjects.rs`

**Interfaces:**
- **Consumes:** Tasks 2–3; `LearnerProfile`.
- **Produces:** `learnerBrief(data: Subject, profile: LearnerProfile | undefined, now: number, today: string, mode: 'lesson'|'check'): string`. It returns compact JSON of ≤ 4,000 chars.
  - **Lesson mode** keys:
    - `today`;
    - `overview` (from `overviewOf`, plus `daysLeft` for each date ≥ today);
    - `path: {id, topic, level, parked}[]`;
    - `at: {topicId, title, step}`;
    - `stuck`;
    - `watchFor: {id, text, evidence, maybeResolved}[]` (active only; `maybeResolved` is true when the note's topic has an independent record newer than the note's newest evidence);
    - `comeBack: {id, topic, reason, returnBy}[]`;
    - `recent: {id, topicId, step, result, help}[]` (last 8 evidence records);
    - `lastDay: {day, checked, unaided, assisted}`, for the most recent `day` before today;
    - `profile: string[]`.
  - **Check mode:** `{ stuck, profile }` only.
  - **Trimming over the limit:** drop `lastDay`, then `recent` from oldest, then `comeBack`, then `watchFor` from oldest. Never drop `at` or `overview`.
- **Host:** in `preview`, when `share["brief"]` is a string:
  - reject it if longer than 4,000 bytes or not a JSON object (`INVALID`);
  - otherwise set `prompt["learner"]` to the parsed value.

  Its absence is allowed.

- [ ] **Step 1: Write the failing tests:**
  - **TS:**
    - `brief lists path levels, watch-for with evidence ids, come-back and days left`.
    - `brief stays under 4000 chars with 4000 evidence records and keeps at and overview`.
    - `check mode includes only stuck and profile`.
  - **Rust:** `preview_includes_a_bounded_learner_brief` asserts that:
    - a share with `"brief":"{\"today\":\"2026-12-12\"}"` yields a preview containing `"learner"`;
    - a 4,001-byte brief errors;
    - `"brief":"[1]"` errors.
- [ ] **Step 2: Run** `pnpm --filter desktop exec vitest run tests/memory.test.ts` and `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml learner_brief`. Expected: FAIL.
- [ ] **Step 3: Implement** both sides.
- [ ] **Step 4: Run** both commands. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 8: Learner profile storage and rules

**Files:**
- Create: `apps/desktop/src-tauri/migrations/006_profile.sql`: `CREATE TABLE learner_profile(id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL);` plus `PRAGMA user_version = 6`, following how 005 sets the version.
- Modify: `apps/desktop/src-tauri/src/storage.rs`: accept version `0..=6`, apply 006 when below 6; add `load_profile(db) -> Result<Value>` (default `{"version":1,"notes":[]}`) and `save_profile(db, &Value) -> Result<()>`.
- Modify: `apps/desktop/src-tauri/src/lib.rs`: `Operation::Profile` and `Operation::WriteProfile(Value)`; commands `load_profile` and `save_profile`, registered in `generate_handler!`.
- Modify: `apps/desktop/src/adapters/tauri.ts`: `loadProfile` and `saveProfile` on `studioPort`, parsing with `learnerProfile`.
- Create: `apps/desktop/src/app/profile.ts`, exported from `app/index.ts`
- Test: `apps/desktop/tests/memory.test.ts` (extend), plus Rust tests in `storage.rs`

**Interfaces:**
- **Produces:**
  - `acceptProfileText(text: string, data: Subject): boolean`. It rejects text containing:
    - `$` or `\`;
    - `/\d\.\d|\d{2,}/`;
    - case-insensitively, any path topic, source file name (without extension) or overview title that is ≥ 4 chars.
  - `applyProfile(profile: LearnerProfile, patch: ProfilePatch, data: Subject, now: number, id: () => string): { profile: LearnerProfile; added: number; rejected: number }`. It removes the IDs in `remove`, appends accepted `add` notes, and drops the oldest `observed` notes, then the oldest `said` notes, to keep ≤ 24.
- **Rust `save_profile` rejects:** `version != 1`; more than 24 notes; any text over 160 chars or containing `$` or `\`; and unknown keys on a note.

- [ ] **Step 1: Write the failing tests:**
  - **TS:**
    - `a note naming the topic, containing $x$ or 3.4641 is rejected`.
    - `a said note is kept over an older observed note at the 24 limit`.
  - **Rust:**
    - `profile_round_trips_and_defaults_empty`.
    - `profile_rejects_markup_and_overlong_notes`.
    - `older_databases_migrate_to_version_6`: open a version-5 fixture DB and get the table.
- [ ] **Step 2: Run** the TS tests and `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml profile`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** both commands, plus `pnpm test:native`. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 9: Prompt updates

**Files:**
- Modify: `apps/desktop/src-tauri/src/lesson.txt`
- Modify: `apps/desktop/src-tauri/src/checkpoint.txt`
- Modify: `apps/desktop/src-tauri/src/library.txt` (practice-exam rule)
- Test: `apps/desktop/tests/whiteboard.test.tsx` (it already imports `lesson.txt?raw`), plus the existing Rust test in `antigravity.rs` (`teaching_actions_are_available_on_every_turn`)

Add short paragraphs, under about 1,800 chars in total for `lesson.txt`:

- **Using `learner`:** resume at `at`; use `watchFor`/`comeBack`/`profile`; never restate history.
- **Overview gathering by kind:**
  - exam or course: date, materials;
  - test: sections with target and best score, date;
  - skill or interest: what success looks like.

  Ask for one missing item at a time, and return `"overview"` with only the fields learned.
- **`"struggle"`:** cite only `recent`/`watchFor` evidence IDs.
- **`"profile"`:** how to teach this learner, never what was studied; no topic names, numbers or math; `said` for stated preferences; `observed` only from what preceded later unaided success; never a style label.
- **`"park"`:** only when `learner.stuck` is true and the deadline makes other material worth more. Include one sentence of reason, a `returnBy` date, and the next `tool` with `pathStep`. Otherwise change representation and stay.
- **`visibleWork.request`:**
  - `"hint"` with `hintLevel`: 1 is a nudge toward the relevant relationship; 2 names the method; 3 sets up the computation without finishing it. No level gives the result.
  - `"next"`: choose the next exercise and set `pathStep`.
  - `"recall"`: one fresh, different question on the struggled idea, as `explanation.kind:"demonstrate"` when an exercise is open, otherwise as a `tool`.
- **Spoilers:** analogous examples must use numbers whose results differ from the learner's answers. A plan revision while learning applies immediately, so propose it only when it changes what's next.

`checkpoint.txt` gains: `"move":"park"` with `"park"` is allowed when `stuck`. `library.txt` gains: write new variants of practice-exam problems and keep the originals unseen for the learner's later self-test.

- [ ] **Step 1: Write the failing tests.** In `whiteboard.test.tsx`, `the lesson prompt documents memory fields` expects `lessonPrompt` to contain each of `"overview"`, `"struggle"`, `"profile"`, `"park"`, `"pathStep"`, `hintLevel`, `"recall"`, and to be under 26,500 chars. In the Rust test, assert that `checkpoint.txt` contains `"park"`.
- [ ] **Step 2: Run** both. Expected: FAIL.
- [ ] **Step 3: Edit** the three prompt files.
- [ ] **Step 4: Run** both. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 10: Problem card: fixed actions, hint levels, reveals and spoiler display

**Files:**
- Modify: `apps/desktop/src/ui/MathBench.tsx`: the action rows at lines 586–660
- Modify: `apps/desktop/src/ui/Practice.tsx`: `recordLocal` is called for local matches **and** mismatches in Guided and Independent modes, never in Explore
- Modify: `apps/desktop/src/ui/MethodGuide.tsx`: render a `held` step as "Hidden: this part would give away step N" with **Show anyway**
- Modify: `apps/desktop/src/ui/StudyRoom.tsx`:
  - add `requestHint()`, modelled on `requestWalkthrough()`;
  - `submit` calls `finishTurn` with a `Clock` built from `Date.now()`, the local `YYYY-MM-DD` and `crypto.randomUUID`;
  - `share.brief = learnerBrief(...)`;
  - board `change` records a reveal when `shown` flips to true;
  - `recordLocal` uses `recordStep`;
  - reply text with `spoiler` shows **Show anyway**.
- Modify: `apps/desktop/src/app/guidance.ts`: `lessonContext(data, since, refs, request?: 'next'|'recall')` merges `request` into the focus.
- Test: `apps/desktop/tests/study-flow.test.tsx` and `apps/desktop/tests/whiteboard.test.tsx` (extend and update existing button-name assertions)

**The problem card's actions:**
- the answer field, with Enter to check (existing);
- **Hint**, which reads **Another hint** once `pendingHelp.hint ≥ 1`, and disappears at 3;
- **Walk me through it** (existing MethodGuide button, rendered in the same row);
- a text-styled **Show step** link (the reveal);
- **Next exercise**, only after the board's last step is matched or continued, sending `request:'next'`.

Remove "Ask about my reasoning", both "Plan my next step" buttons, "Reveal step", "Compare answer" and "Flip card" from the step row. A quiz uses **Show step**; a card keeps "Flip card" because flipping is its interaction. Hint requests send the check text `'Give me a level N hint (of 3) for this step without revealing the answer.'` with focus `{...visible, request:'hint', hintLevel:N}` and location `'walkthrough'`.

- [ ] **Step 1: Write the failing tests** (`study-flow.test.tsx`):
  - `hint levels escalate and the third hides Hint`: click Hint three times with a fake `teach`. Expect each share's focus `hintLevel` to be 1, 2 and 3, and no Hint button afterwards.
  - `Show step records a reveal and later independence is blocked`: check `saved.evidence`.
  - `an Independent-mode local mismatch is recorded without calling teach`.
  - `a held walkthrough step offers Show anyway, which records a reveal`.
  - `redacted hint text shows ▢ and Show anyway reveals the original`.
  - `Next exercise appears only after the last step and sends request next`.
- [ ] **Step 2: Run** `pnpm --filter desktop exec vitest run tests/study-flow.test.tsx tests/whiteboard.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the UI changes. Update existing tests that click the removed buttons to use the new names.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 11: Teacher bubble: saved chips, Stay on this, next-day offer, profile application

**Files:**
- Modify: `apps/desktop/src/ui/StudyRoom.tsx`:
  - `saved` state from `finishTurn`, cleared on the next reply;
  - load the profile with `port.loadProfile?.()` on mount;
  - apply `profile` patches through `applyProfile` and `port.saveProfile`;
  - `offer = openingOffer(data, today)`, dismissed for the session after any board edit, send or **Try one**.
- Modify: `apps/desktop/src/ui/SpatialBoard.tsx`: render a `chips` slot under the latest teacher message.
- Modify: `apps/desktop/src/ui/whiteboard.css`: styles for `.saved-chip`
- Test: `apps/desktop/tests/whiteboard.test.tsx` (extend)

**Chip copy:**
- "Saved to overview · Undo"
- "Path updated · Undo"
- "Saved to your profile · Undo"
- "Couldn't save to your profile"
- park: the reply text plus a **Stay on this** button

Profile Undo restores the previous profile and saves it again. **Try one** sends `request:'recall'` with the check text `'Give me one fresh question on what I needed help with last time.'`.

- [ ] **Step 1: Write the failing tests:**
  - `an overview reply shows a chip and Undo removes the field`.
  - `Path updated Undo keeps the reply visible`.
  - `Stay on this returns to the parked board with zero teach calls`.
  - `reopening the next day shows the offer; Try one sends request recall; editing the board hides it`. Use a fake clock via `vi.setSystemTime`.
  - `a profile reply saves through the port; a rejected note shows no chip; a failing saveProfile shows the failure chip and the reply still lands`.
- [ ] **Step 2: Run** `pnpm --filter desktop exec vitest run tests/whiteboard.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 12: The Progress page becomes the overview, plus the profile page

**Files:**
- Create: `apps/desktop/src/ui/Overview.tsx`: the header line (title, first date, days left), materials, Up next with **Continue**, Watch for (Dismiss), Come back to (Open, which unparks and goes to Learn), and a "Your profile" link
- Create: `apps/desktop/src/ui/ProfileView.tsx`: a modal listing notes with kind and basis, inline edit and Remove, saved through `port.saveProfile`
- Modify: `apps/desktop/src/ui/SubjectViews.tsx`:
  - render `Overview` above the path;
  - path key status comes from `stepProgress` levels (icon plus label: "Not checked", "With help", "Reviewed", "Independent", "Parked") instead of the `practiced` heuristic at line 449;
  - the existing next-move section is replaced by Overview's Up next.
- Modify: `apps/desktop/src/ui/StudySetup.tsx` (Teacher setup): add a "Your profile" button
- Modify: `apps/desktop/src/ui/course.css` or `studio-drafting.css` for overview styles, consistent with Drafting Room
- Test: `apps/desktop/tests/study-flow.test.tsx` (extend)

**Editing:** dates use `<input type="date">`; measures and materials use text fields with a checkbox. Each edit goes through `applyOverview` with no model call.

- [ ] **Step 1: Write the failing tests:**
  - `overview shows the exam date and days left from a deadline-only subject`.
  - `editing a date in the overview saves without calling teach`.
  - `path keys show With help and Independent from evidence`.
  - `Open on a come-back item unparks and opens its board in Learn`.
  - `the profile modal removes a note through saveProfile`.
- [ ] **Step 2: Run** `pnpm --filter desktop exec vitest run tests/study-flow.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized).

### Task 13: Records, full checks and experience review

**Files:**
- Create: `docs/adr/0008-learner-memory.md`, `status: accepted`. Record each of these as a decision:
  - app-owned evidence for personal subjects;
  - path changes with Undo, replacing "ask before replacing the learning path";
  - parking;
  - the cross-subject profile as a bounded exception to subject isolation;
  - evidence-based, revisable notes in place of "no learning-style label";
  - "independent requires a local key match".
- Modify: `PRODUCT.md`:
  - principle 4 wording;
  - Help during practice (hint levels, fixed card actions, spoiler holds);
  - Motivation (the Progress page is the overview; parking);
  - the Operating Context "Return later" row.
- Modify: `GLOSSARY.md`: add Overview, Watch-for note, Parked step, Learner profile, Brief.
- Modify: `README.md`:
  - remove the More menu, "Preview message", "Offline math examples" and "Guided starts with a sharing review" instructions;
  - describe the overview, hints, Show step, Next exercise, parking and the profile.
- Modify: `docs/trials/adaptive-teaching.md`, or add `docs/trials/learner-memory.md`, with what was observed.

- [ ] **Step 1: Run** `pnpm check`. Expected: TypeScript, architecture, Vitest and Rust all pass. Paste the counts.
- [ ] **Step 2: Experience review** per `PRODUCT.md#experience-review`, on a synthetic subject at about 1300×860 and about 690×710:
  1. Keyboard path through Hint ×3, Show step, Next exercise.
  2. The overview edit.
  3. A parked item.
  4. Next-day reopening with a shifted clock.

  Record what was simulated.
- [ ] **Step 3: Update** the docs listed above.
- [ ] **Step 4: Run** `pnpm check` again. Expected: PASS.
- [ ] **Step 5: Commit** (if authorized). Report what ran, what was simulated, and what is unverified: the live teacher's use of the brief, overview gathering, hint levels and park judgment all need a consented live check with synthetic prompts.
