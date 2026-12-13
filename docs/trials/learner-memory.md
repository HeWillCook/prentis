# A teacher that remembers the learner · December 12, 2026

This change was checked with automated fixtures, then in the browser build with a synthetic in-memory store and scripted teacher replies, then with six synthetic cases sent to the live teacher on personal Google quota. No private course or real learner data was used. Every subject, answer key and scripted reply is synthetic. The live replies are real model output to synthetic prompts. The ISYE case is a rewritten two-sample problem modelled on the failure that prompted this work, not the original course material. See the [decision](../adr/0008-learner-memory.md).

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

The web build ran against a temporary in-memory store with scripted teacher replies, so these checks cover layout, focus and saved state, not teaching quality. The synthetic subject had a two-step board on Sampling, a parked Intervals board, a Final six days out and yesterday's two-hint match. Controls were focused by script and activated with Enter. Tab order was not walked: one Tab attempt landed inside a math-template button and was dropped.

- **At 1300 × 860.**
  - Opening the subject the next day offers "Last time this took 2 hints. Try one fresh question first?"
  - Enter on Hint, Another hint and Another hint sends levels 1, 2 and 3. A later value in the level 3 hint shows as ▢, with **Show anyway** beside **Try another way**.
  - Enter activates Show step, Next step and Next exercise. Enter in the answer field checks both keyed answers. Next exercise sends `request: "next"` and places the new board.
  - Progress shows the overview. Editing Best saves locally with no request.
  - **Open** on the parked item unparks it and opens its board.
- **At 690 × 710.**
  - The overview, Come back to and the profile dialog fit.
  - The profile dialog opens with focus on Close.

Fixed during the review:

- After the third hint, focus fell to the page; it now returns to the answer field, so another Enter can't reveal the step. After Show step it moves to the button that advances. *(test)*
- Hint was still offered on a step already answered correctly. It is now hidden. *(test)*
- The next-day offer fell back to another topic's attempt, so the parked Intervals board claimed "Last time this took 2 hints". It now uses only attempts on the board's own topic. *(test)*
- Adjacent chips in the teacher bubble overlapped, the goal placeholder showed under an overview, and "Your profile" stretched the full width. These are CSS and markup fixes without tests.

A further test now drives three misses with a hint and a walkthrough through `recordStep` and confirms the brief reports `stuck`, so parking can actually trigger.

## Live teacher check

`live_learner_memory` sends six synthetic cases through the real lesson prompt with a `learner` brief, on personal Google quota with Gemini 4 Neon. It runs as `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml live_learner_memory -- --ignored --nocapture`; set `MANYWISE_LIVE_CASES=park,control` to run only some cases. All six passed. One run hit the 5-hour quota check between cases, so `hint`, `act` and `park` were run twice. These results describe one model on one day, not a learning outcome.

- **hint.** A level 1 hint on "Find the mean of $D = X - Y$ when $E[X]=12$ and $E[Y]=5$" asked how the mean of a difference relates to the two means. It gave no result and placed no tool.
- **act.** A calibration-phase ACT subject with nothing filled in got one question, about the test date, and no overview fields it hadn't learned.
- **park.** With `stuck` true and the Final two days out, it replied with `move: "park"`. The reply returned by tomorrow, named `pathStep: "intervals"`, and gave a confidence-interval exercise with a worked example. It also added a watch-for note that cites `e1`–`e3`.
- **control.** The same three misses without `stuck` or a deadline kept the step. It switched to a canvas on a nearby example with $E[X]=10$, which doesn't give 7, and added the same watch-for note.
- **profile.** "I learn better when you show me a worked example first" became a `said` note, "Prefers seeing a worked example first before trying a problem". The note names no topic. The same reply opened with a worked example whose result is 14.
- **resume.** With no visible work, "Where were we?" named the difference of two means in Sampling. It then placed a new exercise on that topic instead of pointing back to the open board. In the app the open board is normally sent as visible work. Still, a fresh exercise on reopening would replace the learner's board, and the teacher connection project should look at that.

## Open

- At 690 × 710 on Learn, the composer covers the Hint row until the board scrolls. Scrolling clears it, but focus can land on a control under the composer. Whether this predates the branch wasn't checked.
- No review used the native window, a real Google session from the app, or the next day on a real clock.
- In the park reply, the exercise's step 2 hint says "your standard error of 2". That is the answer to step 1. Hints written by the teacher are not yet checked against earlier steps' keys.
- The **Message preview** modal has had no entry point since the More menu was removed. Principle 5 now asks for plain disclosure of what each message carries, not a preview, so the modal is unused.
