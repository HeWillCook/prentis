# A teacher that remembers the learner · December 12, 2026

This change was checked with automated fixtures, then in the browser build with a synthetic in-memory store and scripted teacher replies, then with one live teacher call on personal Google quota. No private course or real learner data was used. Every subject, answer key and teacher reply below is synthetic. The ISYE case is a rewritten two-sample problem modelled on the failure that prompted this work, not the original course material. See the [decision](../adr/0008-learner-memory.md).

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

## Experience review

The web build ran against a temporary in-memory store with scripted teacher replies, so these checks cover layout, focus and saved state, not teaching quality. The synthetic subject had a two-step board on Sampling, a parked Intervals board, a Final six days out and yesterday's two-hint match.

- **At 1300 × 860.**
  - Opening the subject the next day offers "Last time this took 2 hints. Try one fresh question first?"
  - By keyboard, Hint, Another hint and Another hint send levels 1, 2 and 3. A later value in the level 3 hint shows as ▢, with **Show anyway** beside **Try another way**.
  - Show step, Next step, both keyed answers and Next exercise all work by keyboard. Next exercise sends `request: "next"` and places the new board.
  - Progress shows the overview. Editing Best saves locally with no request.
  - **Open** on the parked item unparks it and opens its board.
- **At 690 × 710.**
  - The overview, Come back to and the profile dialog fit.
  - The profile dialog opens with focus on Close.
  - On Learn, the composer covers the Hint row until the board scrolls. Scrolling clears it. This follows the existing board layout and is not changed here.

Fixed during the review, each with a test:

- After the third hint or Show step removed its button, focus fell to the page. It now moves to Show step or to the button that advances.
- Hint was still offered on a step already answered correctly. It is now hidden.
- The next-day offer fell back to another topic's attempt, so the parked Intervals board claimed "Last time this took 2 hints". It now uses only attempts on the board's own topic.
- Adjacent chips in the teacher bubble overlapped.
- The goal placeholder showed under a filled overview. The "Your profile" button stretched the full width.

## Live teacher check

`live_learner_memory` sends six synthetic cases through the real lesson prompt with a `learner` brief (`cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml live_learner_memory -- --ignored --nocapture`).

- **Ran.** A level 1 hint on "Find the mean of $D = X - Y$ when $E[X]=12$ and $E[Y]=5$" asked how the expected value of a difference relates to the two means. It didn't give 7 and placed no tool.
- **Not run.** The Gemini 5-hour quota was spent after that first call. The other five cases are still unverified:
  - the ACT overview gathered one item at a time;
  - park when stuck two days before the Final, with a control that isn't stuck;
  - a stated preference becoming a `said` profile note about teaching, not content;
  - resuming at `at`.

## Not yet reviewed

- Rerun `live_learner_memory` once quota resets and record the five remaining replies.
- No review used the native window, a real Google session from the app, or the next day on a real clock.
- The **Message preview** modal has had no entry point since the More menu was removed. Principle 5 now asks for plain disclosure of what each message carries, not a preview, so the modal is unused.
