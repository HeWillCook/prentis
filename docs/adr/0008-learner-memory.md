---
status: accepted
---

# The app records what the learner did; the teacher interprets it

A teacher that restarts every day can't say "yesterday this took two hints; try one fresh question". It can't see that a step has eaten twenty minutes with a final in six days, and it can't learn how this learner is best taught. Before this decision, personal subjects kept no evidence. "Practiced" meant an activity existed. The path moved only when the learner approved a new plan. See the [design](../superpowers/specs/2026-12-12-learner-memory-design.md).

## Decision

**App-owned evidence for personal subjects.** The app appends an evidence record when one of these happens:

- a local key match or miss;
- a teacher checkpoint result on an unkeyed step;
- a reveal (Show step, or **Show anyway** on held material);
- a park.

Each record carries the task, the day and the help that came before it: hint level, walkthrough, visual, a bank reference read during the attempt, and whether the answer had been seen. Teacher output never writes evidence. It can only cite record ids. A subject keeps at most 4,000 records.

**Independence requires a local key match.** A clean keyed match is the only route to "Independent". An unkeyed step that the teacher accepts shows as "Reviewed by teacher". It can move the path, but it never certifies the learner. Once a task's answer has been seen, a later match on it isn't independent.

**Path changes apply with Undo.** This replaces "ask before replacing the learning path".
- Finishing an exercise's last step moves the path to the next step that isn't independent or parked. No model call is made.
- A teacher plan while learning applies at once, with **Path updated · Undo** on that reply in History (amended 2026-12-13: the teacher's bubble on the desk stays empty after a turn, and the change is announced to assistive technology).
- A new exercise can name its path step.
- The first plan during calibration still waits for **Start this step**, which is the one deliberate step of onboarding.

**Parking.** When the app reports `stuck`, and the deadline makes other material worth more, the teacher may park the step:
- it gives one sentence of reason and a return date;
- the step appears under **Come back to**;
- **Stay on this**, on that reply in History, undoes the park without a request and brings its board back.

`stuck` means three misses since the last success, with at least two kinds of help.

**A cross-subject profile, bounded.** This is the only learner data that crosses subject isolation. It holds at most 24 notes of 160 characters each and records how this learner learns, never what was studied.
- Notes containing math markup or numbers, or naming a path topic, file or overview title, are rejected.
- The learner can read, edit and remove every note.
- It is stored in the app database, not in any subject folder.

**Revisable notes, not learning-style labels.** A profile note is either something the learner said or something observed: help that preceded later unaided success. Watch-for notes cite evidence ids. A later independent result marks a note "maybe resolved" for the teacher to confirm. Both kinds can be removed. This replaces the blanket "no learning-style label" rule while keeping its intent: no permanent type, only claims backed by what happened.

**Spoiler holds.** Before a reply is shown, the app compares it with answer keys the learner hasn't reached yet.
- Matching numbers in the text become ▢, with the original kept behind **Show anyway**.
- Matching walkthrough parts are hidden.
- A demonstration that contains the answer is dropped.
- Showing held material counts as a reveal for the step it would give away.

**Disclosure instead of a per-message preview.** The learner profile is worth sending on every turn, so the product states once and plainly what every message carries, and keeps the profile readable, editable and removable. It no longer promises a preview of each message. [PRODUCT](../../PRODUCT.md) principle 5 records this.

**The brief.** Each request carries a compact learner brief of at most 4,000 bytes. It holds the overview, path levels, where the learner is, `stuck`, watch-for notes, parked steps, recent evidence, the last study day and profile notes. A keyed checkpoint gets only `stuck` and the profile. The host checks that the brief is a JSON object and within the limit.

## Consequences

The teacher can resume, adapt and move on with a reason the learner can see and undo. The price is a little more context per request.

Local keys decide independence. A wrong teacher-authored key now misjudges both feedback and the record, and nothing but the learner's attention catches it. Unkeyed reasoning never reaches "Independent".

Automatic path movement can surprise the learner. Undo, and History naming every saved change on the reply that made it, are the mitigation. Since the desk bubble no longer shows them, a learner who never opens History may not notice a change; the screen-reader announcement covers assistive technology only.

Spoiler holds are numeric and textual. They can miss an answer phrased in words. They can also hold an innocent number that happens to equal a later key, which is why **Show anyway** is always available.

The profile is the first data shared across subjects. Its content checks are heuristic, so the learner-facing page is the real control.

No live run has yet shown that the teacher uses the brief well, respects hint levels or parks only when it should.

## Amendments

**2026-12-13. Key disputes.** A learner can say a keyed answer's key is wrong. The learner opens the claim or withdraws it (**The key was right**); they have no new key of their own, so a learner can never mark a key corrected. While a dispute on a task is open, that task's evidence stops counting toward path levels, so a level can drop. Only a key the teacher actually changed settles it as corrected: a former module update that replaces the block at the same stage and position with a different keyed answer resolves the claim as `key-corrected` by the teacher and clears that block's work (completed status, input, misses, hints and reveal), so the learner can answer again under the new key. A correction rides on the teacher's module update, and that one saved change's Undo restores the old key and the open claim together. An update that leaves the key unchanged leaves the claim open. Opening and withdrawing each put a History chip, an announcement and one Undo that only touches that claim, so undoing one problem's claim never touches another's. Open disputes also stay listed under Progress's **Come back to**, where the learner can withdraw one or ask the teacher to check it. A subject keeps at most 200 disputes: to make room it drops the oldest standing key, then the oldest correction with the records it superseded, so no open claim is ever dropped and no derived result changes. The brief uses the same effective evidence and lists up to 3 open disputes with the learner's note; a full brief drops the shape of recent Beats and the profile, then the parked steps and watch-for notes, before it gives up the newest claim, and it always keeps `disputeCount`.

The Consequences above say nothing but the learner's attention catches a wrong teacher key. The dispute path gives that attention somewhere to go: the learner can put the record on hold instead of living with it.

**2026-12-13. Evidence rollups.** A rollup is a per-topic summary of older evidence that derives exactly the same path levels and progress as the raw records, which property tests check. Storage does not use one yet. It is the route to keeping history past the 4,000-record cap without changing any derived result.

**2026-12-14. Bank lookups.** Reading a confirmed bank entry in a checkpoint's answer field records `reference` help on that attempt only: the flag is scoped to the block whose field read it, so a later checkpoint in the same Beat stays independent, and it is spent when that attempt is settled or a fresh variant starts. The attempt shows as "with reference" and never as independent; the exam's reference-parity sheet will be its one exemption. A lookup-shaped question the composer answers from the bank is the same act: while a checkpoint is open it records the reference for that checkpoint alone and its card says so, while a practice copy or an already checked checkpoint records nothing.

**2026-12-14. Named slips.** A local key mismatch may record one slip class from a small closed set; it never changes a level, and three effective slips of a class propose a watch-for draft the learner can keep or dismiss. Disputed tasks never count toward that threshold.

**2026-12-14. The review queue and retention.** A local queue now decides what comes back, from the evidence the app already keeps. No teacher is involved and no new store is added.

- **Retention is an evidence kind, not a level.** A record carries `retention: true` only for a clean key match — no hint, walkthrough, visual or reference, and an answer not seen — made on a fresh variant at least seven days after the item's last keyed success and with no attempt on the item in between. The record is still independence; the path label is what changes. A recall prompt has no fresh variant, so it can never write retention, and confirming a seen answer is still never Independent. `stepProgress` keeps the newest clean success's flag; a rollup carries it on its independent pairs; the brief carries the count of steps resting on it, never a list. A key dispute freezes a retention record like any other. Loaded data keeps the flag only on a clean match; a stray one is dropped, never the subject.
- **The ladder.** An item's next day is 1, 3, 7, 16 or 35 days after its last success. Only a clean keyed success steps up a rung, and retention is such a success. A success with help (including a reference) holds its rung rather than climbing. A miss, or seeing the answer, returns the item to one day. A park is a pause, not a failure, so it leaves the schedule untouched and hides its step's items until the return day. A bank entry has its own bounded rung, `drill.step` 0–4: a clean right climbs one, a miss of any kind — the checker's, the learner's own "I didn't", or showing the answer — returns it to zero, a self-marked right holds, and the entry is scheduled from that rung. Old drills parse as rung 0. A confirmed entry never drilled is due the day after it was confirmed, not all at once on the day it was kept.
- **A day has a ceiling.** Twelve items are served a day, by default, with a deliberately rough estimate of about forty seconds each. Beat items come first by due date; bank entries fill at most half the ceiling unless no Beat items are waiting, and a bank entry missed last time comes before one recalled. Everything due beyond the ceiling stays counted in the backlog instead of disappearing, so the queue can say how much is really waiting.
- **Fresh means an unused variant.** Review derives which fresh variants are spent from the evidence itself: any attempt on a variant, even one where the answer was seen, uses it. The next cycle serves the first unused variant, and once every variant is used the item is a labeled recall prompt that can never claim retention. A stale card whose variant has gone is refused rather than re-asking the original prompt.
- **The learner's own day.** Day arithmetic uses the learner's local calendar day throughout. A drill stores only a time, so the app passes the same local-day function it writes into `today`; a drill just after local midnight is due on the day the learner would call tomorrow, not the UTC one.
- **Later writes nothing.** Deferring an item stores `{ item, until }` in the subject's own `review.deferred` list (at most 200). It writes no evidence and moves no rung, so the item returns where it left off; a History chip records the deferral and offers no Undo. Only an item still in the queue can be put off, and deferrals whose item has gone or whose day has passed are pruned before the cap.

**2026-12-14. Self-marks, retention anchors and slip tasks.** A self-mark inside review is not evidence. "I had it" writes no record at all — an unkeyed `continue` read as "Reviewed by teacher" and was counted as unaided in the brief — and instead holds the item where it was by deferring it for its current rung's interval; the Done line counts it as self-marked. "I didn't" writes an unkeyed `mismatch`, a learner-reported miss with no named slip, which returns the item to one day. Retention's week is measured from the item's last keyed success, whatever help that success had, and only over a quiet week: any later attempt of any result on any variant of the item, a miss included, means the item is not being shown again after a week of nothing. Slips count distinct tasks, not records, so three Check presses on one unchanged answer propose no watch-for draft, and the brief counts each task once while the draft links the latest attempt per task. A review item's id comes from its block's own id rather than its position, so inserting a block neither drops a deferral nor reads as an item added to review.
