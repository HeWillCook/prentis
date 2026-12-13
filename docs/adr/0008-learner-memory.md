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

Each record carries the task, the day and the help that came before it: hint level, walkthrough, visual, and whether the answer had been seen. Teacher output never writes evidence. It can only cite record ids. A subject keeps at most 4,000 records.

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
