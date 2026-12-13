# A teacher that remembers the learner · December 12, 2026

This change was checked with automated fixtures only. No running app was reviewed. No Google account, private course, quota or real learner data was used. Every subject, answer key and teacher reply below is synthetic. The ISYE case is a rewritten two-sample problem modelled on the failure that prompted this work, not the original course material. See the [decision](../adr/0008-learner-memory.md).

## What the fixtures established

- **Spoiler holds.**
  - A walkthrough that reaches √12 ≈ 3.4641 while the learner is on step 1 has that part hidden.
  - A hint naming 3.46 shows ▢ until **Show anyway**, which records a reveal against step 2.
  - "Step 2", "n₁ = 16", fractions that evaluate to small integers, and canvas coordinates are not held.
  - Checkpoint feedback on step 2 may name step 2's value but not step 3's.
- **Evidence.**
  - A local match or miss records once per distinct answer.
  - A Guided miss records once, when the check returns, even if the learner has moved on.
  - A reveal is recorded only when the learner chooses Show step, not when navigating back to a revealed step.
  - A later match on a revealed task is not independent.
- **Path movement.**
  - Finishing the last step moves the path locally.
  - A plan while learning applies at once, and Undo restores the path while keeping the reply.
  - A calibration plan still waits for Start.
  - A local advance no longer discards a reply already in flight.
  - Finishing an older board doesn't move the path. Unparking points the path back at the parked step.
  - A park or Next exercise takes the board even after misses. An auto-applied plan leaves the learner where they moved during the request.
- **Parking.** A park reply lists the step under Come back to. **Stay on this** and **Open** return to the board with no request.
- **Overview.** One-item updates from the teacher add to earlier dates, scores and materials, and update them by label. A deadline-only subject shows the date and days left. Editing a date saves without a request. Path keys read With help or Independent from evidence.
- **Hints.** Levels 1, 2 and 3 are sent in order, and the button disappears after the third. Hint requests use the full lesson prompt, not the short checkpoint prompt. That short prompt can't park, because it has no next exercise or date to give.
- **Profile.**
  - A note naming a path topic or containing math is refused.
  - A failed save shows "Couldn't save to your profile", and the reply still lands.
  - A patch is applied to the stored profile, so notes saved from another subject since this one opened are kept.
  - The profile page removes a note through the host.
  - The host rejects markup, overlong notes, unknown fields and more than 24 notes.
  - Older databases migrate to version 6.
- **Brief.**
  - With 4,000 evidence records, 12 watch-for notes and 24 long profile notes, the brief stays at or under 4,000 bytes and keeps `at` and the overview.
  - The host rejects an oversized brief or a non-object one.
- **Next day.** Reopening the next day after assisted work offers one fresh question. **Try one** sends `request: "recall"`. Editing the board, or the same day, shows no offer.

## Not yet reviewed

- The [experience review](../../PRODUCT.md#experience-review) has not run on the actual app at 1300 × 860 and 690 × 710. It covers:
  - the keyboard path through Hint ×3, Show step and Next exercise;
  - an overview edit;
  - a parked item;
  - next-day reopening with a shifted clock.
- No live teacher has been tested with the brief. A consented live check with synthetic prompts still needs to show that the teacher:
  - resumes at `at`;
  - fills the overview one item at a time;
  - keeps each hint level from giving away the result;
  - parks only when stuck near a deadline;
  - writes profile notes about how to teach rather than what was studied.
- The **Message preview** modal has had no entry point since the More menu was removed. Principle 5 now asks for plain disclosure of what each message carries, not a preview, so the modal is unused.
