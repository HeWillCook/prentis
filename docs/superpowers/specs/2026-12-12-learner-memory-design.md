# A teacher that remembers the learner

Design for approval · December 12, 2026 · [Product](../../../PRODUCT.md) · [Glossary](../../../GLOSSARY.md) · [Architecture](../../../ARCHITECTURE.md) · [First lesson spec](2026-12-11-manywise-poc-design.md#how-tomorrows-lesson-gets-better)

## Why

Manywise exists so that tomorrow's lesson is better because of today's. Personal subjects don't do that yet. The `learning` module (help vs. independence, retention, review timing) only runs in the scripted Operating Systems example. In a personal subject, Progress counts a topic as practiced when a tool was opened or something was typed ([SubjectViews.tsx](../../../apps/desktop/src/ui/SubjectViews.tsx)). A reopened subject sends the teacher the goal, path, current board and question, plus up to three earlier turns from the current visit only. The teacher can't know that the learner solved step 1 alone but needed two hints and a visual on step 2.

A real ISYE 3770 session showed three related failures:

- An "analogous" worked example reached the hidden answer to the learner's own step 2.
- "One hint" spelled out the full computation.
- The exercise was a practice-final problem copied word for word.

The path also never advances by itself. Only `acceptPlan` moves `journey.next`, so every finished exercise produced a new plan to approve.

The learner wants to reopen a subject and have the teacher already know:

- where they left off;
- what comes next;
- what they struggle with;
- what must be covered before the deadline;
- how they learn best, across subjects.

The teacher should take them straight back into the exercise.

## Goals

1. **Record what happened.** The app records every checked step: unaided, after which hint level, after a walkthrough or visual, or after a reveal. The model never writes this record.
2. **Overview.** Each subject has an overview of its goal: kind, dates, targets, expected materials. The teacher fills it in through conversation and asks for whatever that kind of goal still needs. It is shown on the Progress page.
3. **Watch for.** The teacher proposes struggle notes, each linked to the attempts that support it. The learner can see and dismiss them.
4. **Move on and come back.** The app detects when the learner is stuck. With the deadline in view, the teacher can park the step, say why in one line and move to a more valuable exercise. Parked steps appear under "Come back to" and return later.
5. **The path moves without an approval step.** Finishing an exercise advances the path locally. Teacher path revisions apply immediately with Undo and keep the history.
6. **Pick up tomorrow.** Reopening goes straight to the unfinished exercise. If the last step took help and a day has passed, the teacher first offers one optional fresh question on that idea.
7. **Learner profile.** One profile covers all subjects and records how the learner learns, never course content. It is visible, editable and revisable.
8. **No spoilers.** A local check holds back any walkthrough step, demonstration or hint that would reveal the current step's hidden answer. Hints escalate through three levels.
9. **A short brief.** The teacher receives a compact summary of all this, built locally, instead of old chat.

## Non-goals

- Prompt restructuring, streaming replies, the free pan-and-zoom canvas and the removed message preview. Those are separate projects.
- A spaced-repetition scheduler beyond the existing next-day and three-day defaults.
- Percent mastery, streaks or scores.
- Sharing course content between subjects.
- Sync between Macs for the profile. It stays on this Mac in this version.

## Anti-goals

The project fails, even if it works technically, if any of these happen:

- The model can set or override what the learner has demonstrated.
- A question, pause, dismissal or time away lowers anything.
- The profile turns into a fixed label such as "visual learner", or carries course content into another subject.
- Parking a step feels like being rushed past an unresolved mistake when time isn't actually short.
- The learner has to approve plans, notes or overview details before they can keep working.
- An existing subject fails to open or loses work.

## Approaches

The question was who decides what the learner has shown and what comes next.

- **A. The teacher keeps the memory.** Notes come back in replies and the app saves them. It is the fastest option, but the model would effectively set the learner's record, which breaks the rule that "a model cannot set mastery". It also forgets anything it doesn't write down.
- **B. The app records and the teacher interprets.** Chosen. Deterministic records come from the checker and the learner's actions. The teacher's notes, overview details and choices are validated, linked to evidence and reversible. This follows the existing architecture rule: "the checker decides objective correctness, the teacher proposes a rationale, and `learning` derives progress from evidence."
- **C. The app decides everything.** Rules pick the next exercise and when to park. It is predictable, but it can't make course-aware choices such as "intervals are quicker points right now", which the learner explicitly wants.

## Decisions made with the learner

- The learner profile carries across subjects and holds only how the learner learns.
- Setup is conversational. Each kind of goal asks for what it needs: a final asks for a date and materials, the ACT asks for target and best score per section. The overview stores what was gathered.
- When stuck with the deadline in view, the teacher should make the goal-serving call and move on, then come back later. While the learner is still making progress, the teacher stays on the mistake.
- The teacher picks the next exercise and the path updates without asking for approval. The learner can override with "stay on this" or by asking for something else.
- "How I learn best" comes from evidence and stated preferences, never a fixed style label.
- Simpler is better. Add as few visible controls as possible.

## Design

### 1. Step evidence (app-owned)

Add an optional `evidence` array to the subject (`contracts/studio.ts`), capped at 4,000 records, with the oldest dropped first. Each record:

| Field | Meaning |
| --- | --- |
| `id` | Stable local ID |
| `at`, `day` | Time and local calendar day, from the injected clock |
| `topicId` | Path step, if any |
| `board` | Index of the activity entry; `step` is the step index within it |
| `task` | Stable hash of the activity and step prompt, so a replay of the same task can be recognized |
| `result` | `match` or `mismatch` from the local key, `continue` or `retry` from the teacher, `revealed`, or `parked` |
| `help` | Highest hint level before submitting (0–3); flags for walkthrough opened, visual shown, and answer revealed earlier on this task |

The record is appended only by app code at these moments:

- a local key match (`recordLocal` in `StudyRoom`);
- a teacher checkpoint result (`finishLesson` with `share.check`);
- a reveal;
- a park.

A hint request updates the pending help level for the step. Asking a question writes nothing.

`learning` gets a new portable function, `stepProgress(evidence, now)`. For each topic it returns `not checked`, `with help` or `independent`, plus retention and a `stuck` signal. It reuses the existing rules:

- An answer counts as independent only if it was correct, needed no help, and the learner hadn't seen this task revealed.
- Retention requires a second independent result at least one day later.
- Corrections recompute from the effective evidence and never increment a stored score.

**Stuck** means three or more misses on the same step with at least two different kinds of help received, and no match since. The threshold is a trial default.

**Builder's call: what counts as independent.** Independence requires a local key match. When a step has no key (open reasoning) and the teacher replies `continue`, the result is recorded and the path advances. That step shows as "Reviewed by teacher" and does not count toward independence. This keeps "the checker decides correctness": the teacher's judgement can move you along but cannot certify you. The prompt already asks for checks on numeric steps.

The Progress map and list show the three levels with a label and icon, replacing today's "practiced" heuristic. The Operating Systems example keeps its existing evidence type.

### 2. Overview

Add an optional `overview` to the subject:

```ts
{
  kind: 'exam' | 'test' | 'course' | 'skill' | 'interest',
  title: string,                        // "ISYE 3770 final"
  dates: { label: string; date: string /* YYYY-MM-DD */ }[],
  measures: { label: string; target?: string; best?: string }[],   // "Math" / "30" / "26"
  materials: { label: string; have: boolean }[],                   // "Practice final" / true
  notes?: string                        // short; logistics only
}
```

All fields are bounded. The existing `deadline` migrates to `dates[0]` on load, labelled "Deadline". `deadline` stays readable so older folders keep opening.

The teacher sets these through a new optional reply field `overview`: a validated patch of set and remove operations on those fields. The app applies it immediately and shows "Saved to overview · Undo" in the teacher bubble.

Calibration guidance in the prompt names what each kind should gather:

- **exam or course:** date, materials;
- **test such as the ACT:** sections, target and best score per section, test date;
- **skill or interest:** what success looks like.

The teacher asks for one missing item at a time. Nothing is required to start.

The Progress page becomes the overview, under the same tab name:

```
ISYE 3770 final · Thu Dec 17 · 5 days
Materials  Practice final ✓  Review slides ✓  Formula sheet ✗
Up next    Problem 3 · step 2                          [Continue]
Watch for  Variances add even for a difference · 2 attempts
Come back  Rayleigh MLE · planned Tue
Path       ● Sampling  ◐ Intervals  ○ Testing  ○ Regression
```

Every overview line is editable in place: a date picker, text fields, and Remove for notes. The learner can also edit `Path.json` in the folder as today.

### 3. Watch for

Add an optional `struggles` array to the subject, with at most 12 active notes:

- `text`, up to 200 characters;
- `topicId`;
- `evidence`: one or more evidence IDs, required;
- `status`: `active`, `resolved` or `dismissed`.

The teacher proposes notes through a reply field `struggle` (add, update or resolve), and only for evidence IDs listed in the brief. The app rejects notes without supporting evidence.

When a later independent result lands on the same topic, the app marks the note as possibly resolved. The teacher confirms in the next brief, or the learner dismisses it. A dismissal never changes evidence.

### 4. Parking and coming back

The brief tells the teacher when the current step is `stuck` and how many days remain.

The teacher may reply with `move: "park"` and a `park` field holding a reason of up to 160 characters and a `returnBy` date. The app then:

- appends a `parked` evidence record;
- adds the step to a `parked` list (board, step, reason, returnBy);
- shows the teacher's one-line reason with a single **Stay on this** button.

Stay on this un-parks the step and makes no model call. The teacher's reply should already contain the next exercise, so the learner lands on it.

Parked steps appear under "Come back to" on the overview and are listed in the brief. When a parked step's `returnBy` date arrives, or the path runs out, the teacher works it back in. Opening a parked step from the overview takes the learner to that board.

The prompt says to park only when the learner is stuck and the deadline makes other material worth more. Otherwise the teacher changes representation and stays on the step.

### 5. Path movement without approval

- **Local advance.** When the last step of an exercise ends in `continue` or `match`, the path's `next` moves to the following path step that isn't independent or parked. No model call is made.
- **A new exercise.** If the teacher returns a new tool with an optional `pathStep` id, it is placed on the board and `next` moves to it.
- **Path revisions.** A teacher `plan` while learning applies immediately using the existing `acceptPlan` ID logic. Removed steps are archived and their history is kept. The bubble shows "Path updated · Undo". Undo restores the previous `journey`.
- **The first plan.** During calibration the first plan still shows **Start this step**. That button already starts the exercise and is the one deliberate step of onboarding.
- **"Plan my next step"** becomes **Next exercise**. It sends a structured request (`visibleWork.request: "next"`) instead of "adapt our path".

This changes PRODUCT.md's "ask before replacing the learning path". The change is recorded in the ADR below.

### 6. Picking up tomorrow

Reopening a subject opens Learn on the current board, as today, with the learner's work and draft restored and no model call.

The opening offer appears when both of these hold:

- the most recent evidence on the current or last topic was assisted, revealed or parked;
- its `day` is earlier than today.

In that case the teacher bubble shows a local message, e.g. "Yesterday σ of a difference took two hints. Try one fresh question first?", with one button, **Try one**. Pressing it sends a structured request (`visibleWork.request: "recall"`) for a fresh, different question on that idea. Ignoring it, or working on the board, dismisses it.

**Builder's call: where the question appears.** The fresh question opens in the side card as a temporary example, the same way demonstrations do, so it never replaces the unfinished exercise. Closing the card returns the learner to their board. A recall answer is recorded like any other step. It counts toward retention only if it is unaided and a day or more after the earlier evidence.

### 7. Learner profile (all subjects)

The profile is stored on this Mac in a new SQLite table, `learner_profile`, in the app's database: one row of validated JSON with up to 24 notes. Each note has:

- `id`;
- `text`, up to 160 characters;
- `kind`: `said` (the learner stated it) or `observed`;
- `basis`, for `observed` only: a count such as "4 attempts in 2 subjects". Subject names and content never appear.
- `updated`.

The host gets two narrow commands, load and save the profile, validated again in Rust. There is no path or SQL over the bridge.

The teacher proposes notes through a reply field `profile` (add, update or remove). The app saves them immediately with "Saved to your profile · Undo".

There are three guards against course content, because none of them alone is complete:

1. The prompt says notes describe how to teach, never what was studied.
2. The app rejects notes containing math markup (`$`, `\`), digits beyond simple counts, or any of the current subject's path topic names, source file names or overview title.
3. Every note stays visible and editable. The profile page is reached from Teacher setup and from a "Your profile" link on the overview.

The prompt also says to infer from what preceded later unaided success and from explicit requests, and never to assign a style label.

### 8. No spoilers and the hint ladder

Add a portable function, `holdBackSpoilers(tool, work, reply)`, in `teaching-tools`.

It collects the hidden answers from the current step onward: `check.value` for steps, cards and canvas questions; the quiz `answer`; the `rate` check. It then searches the reply's walkthrough steps, nested demonstration text, canvas notes and question text, and the reply `text` of hint and help replies, for any of these:

- the answer itself, as a number within its tolerance at common roundings (2–4 decimal places);
- simple forms that evaluate to it: `\sqrt{n}`, `\frac{a}{b}`, `a/b`, `sqrt(n)`;
- for short-answer quizzes, the exact answer text.

When something matches:

- **A walkthrough step** is replaced by "Hidden: this part would give away step 2", with **Show anyway**. Show anyway records a reveal on that step.
- **Text** has the matching expression replaced by "▢". A one-line note explains that part was held back.
- **A demonstration** is dropped and the reply shows "Couldn't show that example without revealing your answer. Your work is unchanged."

The check never retries the model, keeping the "no automatic retries" decision. Steps already completed are exempt.

The prompt adds two rules:

- Analogous examples must use numbers whose results differ from the learner's answers.
- Problems in practice exams should be written as new variants, with the originals kept back for the learner's own later self-test.

**Hint ladder.** **Give me a hint** sends `visibleWork.request: "hint"` with `hintLevel` 1, 2 or 3: nudge, method, then setup. The prompt defines each level; none of them gives the result. After the first hint the button reads **Another hint**. After level 3 it disappears and **Show step** (the existing reveal) remains. The help level is stored on the pending step and copied into its evidence.

The problem card's actions become fixed in place, never changing with state:

- the answer field, with Enter to check;
- **Hint**;
- **Walk me through it**;
- a quiet **Show step** link.

Today's state-dependent "Ask about my reasoning", "Plan my next step" and "Reveal step" swaps go away. **Next exercise** appears only after a step is complete.

### 9. The brief

`learning` builds a bounded brief of at most 4,000 characters for each lesson turn:

- overview facts and days remaining;
- the path with each step's level (not checked, with help, independent, parked);
- the current position;
- active watch-for notes with their evidence IDs;
- the parked list;
- a summary of the last session day (steps checked, unaided vs. assisted counts);
- the profile notes.

It is added to the share as a new `brief` field. Rust validates it again (size, string shape) and places it in the prompt next to `visibleWork`. It is visible in the preview payload like everything else that is sent. The brief replaces the need for `recent` turns on a fresh session; `recent` stays as is.

Checkpoint turns on the fast lane get only `profile` and `stuck`, to stay fast.

### Prompt changes

Update `lesson.txt` with:

- the new reply fields (`overview`, `struggle`, `park`, `pathStep`, `profile`);
- the hint levels and the spoiler rules;
- the park rule;
- calibration by goal kind;
- a short paragraph on using the brief.

`checkpoint.txt` may return `park`. Keep additions short: restructuring the prompt is project 2, and this project shouldn't make it worse.

## Constraints

- Follow the module boundaries in [ARCHITECTURE.md](../../../ARCHITECTURE.md). Records, progress, stuck detection, the brief and spoiler matching are portable TypeScript in `learning`, `teaching-tools` and `app`, with no React or Tauri. Rendering stays in `ui`. Only `adapters/tauri.ts` calls the new profile commands.
- Treat model output as untrusted. Every new reply field is validated with zod. An invalid field is dropped while usable text is kept, and the drop is counted in local diagnostics without learner content.
- The subject stays `version: 1`, with only optional additions. Older folders open unchanged. A subject written by the new app keeps loading in the new app after a round trip through Study.json and `Path.json` edits.
- Inject the clock and IDs. Calendar day uses the local timezone at record time.
- No extra model calls. The opening offer, local advance, Stay on this, Undo and dismissals are all local.
- Use synthetic fixtures only. No real course notes or answers go in tests.

## Records to update

- **New ADR `docs/adr/0008-learner-memory.md`.** It records:
  - app-owned evidence for personal subjects;
  - path changes without approval, with Undo, replacing "ask before replacing the learning path";
  - parking;
  - the cross-subject profile as a deliberate, bounded exception to subject isolation (how the learner learns, never content);
  - the move from "no learning-style label" to "evidence-based, revisable notes".
- **PRODUCT.md:** principle 4 wording, the parking behaviour, and Progress as the overview.
- **GLOSSARY.md:** Overview, Watch-for note, Parked step, Learner profile, Brief.
- **README.md:** remove the More menu, preview and offline-examples instructions that no longer exist, and describe the overview, hints and profile.

## How we'll know it works

Write the failing examples first:

1. **The ISYE case.** A synthetic two-sample problem with step 2 key 3.4641. A walkthrough using numbers that reach √12 is held back on that step. A hint containing "3.46" has it replaced. Step 1 is unaffected.
2. **Record and derive.** A match, a mismatch, a hint-level-2 match and a reveal produce the right levels. A same-day retry is not retention; a next-day unaided match is.
3. **Stuck and park.** Three misses with a hint and a walkthrough set `stuck` in the brief. A park reply lists the step under "Come back to". **Stay on this** restores it without a request.
4. **The path advances.** Finishing the last step moves `next` locally with zero teacher requests. A teacher `plan` while learning applies, and Undo restores the previous journey and topic history.
5. **The next day.** Reopen with a clock one day later. Learn shows the exact board and draft. The opening offer appears and **Try one** sends `request: "recall"`.
6. **Overview by kind.** Synthetic exam and ACT conversations fill the right fields. Undo removes a saved field. An old subject with only `deadline` shows it as a date.
7. **Profile guards.** A note containing a topic name, `$x$` or "3.4641" is rejected. A note from subject A is included in subject B's brief. Neither subject's content appears in the other's prompt.
8. **Old data.** The real-shaped ISYE and Diff Eq Study.json structures, rebuilt as synthetic fixtures, open and save unchanged except for the new optional fields.

Then run `pnpm check` and do the [experience review](../../../PRODUCT.md#experience-review) at wide and narrow widths on a synthetic subject. Separately, with permission and synthetic prompts, check that the live teacher fills the overview, respects hint levels, and parks only when stuck near a deadline. A passing fixture run doesn't prove the teacher uses the brief well.

## Left to the builder

- Exact zod shapes and limits within the bounds above.
- How the stable task hash is computed.
- The CSS and layout of the overview, consistent with Drafting Room.
- Where the "Saved · Undo" chips sit in the teacher bubble.
- How brief fields are trimmed when over 4,000 characters. Drop the oldest session summary first, never the current position or overview.
- Splitting `StudyRoom.tsx` where the new behaviour lands, if it makes the change clearer. Don't attempt a broad refactor here.
