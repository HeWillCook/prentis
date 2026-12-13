# Teacher Connection Implementation Plan

**Goal:** While the teacher works, show truthfully what it is doing. When a new module is ready, have the teacher sprite build it on the board. Send the full instructions once per conversation, but only if measurements support it.

**Architecture:**
- The Rust host reads the CLI's interim events and turns them into a fixed set of labels on the existing `progress` channel. The renderer never receives interim model text.
- The renderer tracks which new arrivals it has not yet shown. `SpatialBoard` plays a choreography from a new UI module, `ui/assembly.ts`, written in the same pattern as `ui/figureMotion.ts`.

**Spec:** [2026-12-12-teacher-connection-design.md](../specs/2026-12-12-teacher-connection-design.md)

## Global constraints

- Model text never reaches the status line. The renderer receives only the final reply, after the host's recheck.
- The reveal animates only `transform`, `opacity` and one SVG stroke. It never moves focus or blocks input, and a timer finishes it even if WebKit suspends animations.
- Live checks use synthetic data on the learner's quota. If quota runs out, report it; never switch models or billing.
- Commit after each task with the repository's attribution line. Do not push until asked.

## Tasks

- [x] **1. Host stages.**
  - Add `antigravity/phase.rs`: a pure classifier that takes CLI events and returns the next phase, moving only forward. It recognizes:
    - Writing, on the first `agent_response` `text_delta`;
    - Designing a drawing, for tool kind `canvas`, `plot`, `ode` or `diagram`, or a `demonstrate`/`compare` explanation;
    - Setting up practice, for `steps`, `quiz` or `cards`;
    - Preparing a walkthrough, for a `walkthrough` key;
    - Checking, on `result`.

    The scan is capped at 64 KB of deltas.
  - Give `Conversation::turn` an `on_phase` callback and have `Harness::ask` pass it through. `teach_lesson` forwards each phase on `progress`.
  - Tests:
    - recorded sequences, including a tool before its text, an unknown kind and an oversized delta;
    - phases never go backwards;
    - no delta text reaches the callback.
  - Add an ADR note to 0003.
- [x] **2. Status line.**
  - `TeacherStatus` shows elapsed time only from 5 s.
  - The phase text is the only live region, so the counter is never announced.
  - Tests use fake timers.
- [x] **3. Assembly motion.** Add `ui/assembly.ts`, exporting `assemble(card, { from, sprite, reduced })`, which returns `finish`. It:
  - finds the pieces;
  - flies a builder sprite, lays an outline sheet and places the pieces with a spark at each;
  - returns the sprite to its spot;
  - finishes on a 1.8 s deadline, on `visibilitychange`, on a reduced-motion change or on any pointer or key event;
  - falls back to a crossfade under reduced motion or when `animate` is missing;
  - adds CSS in `whiteboard.css`.

  Tests run in jsdom:
  - piece discovery;
  - `finish` restores every style and removes the overlays;
  - the reduced-motion and no-`animate` paths;
  - the deadline.
- [x] **4. Arrivals.**
  - When `finishTurn` lands a new tool, explanation or walkthrough, `StudyRoom` records an arrival key: a thread and entry for a board, or a thread and help index for a side card. The record lives in memory only.
  - `SpatialBoard` takes an `arrival` prop for the problem or response card. It plays `assemble` once, when the arriving card is on screen, then calls `consumed`.
  - One polite announcement carries the validated title.
  - Tests:
    - it plays once;
    - it doesn't play on reopen, Undo or the Notebook;
    - a reply that kept the learner's place plays when that board opens;
    - focus stays in the composer.
- [x] **5. Resume.**
  - Check what a reopened Learn board sends as `visibleWork`, then fix the gap.
  - Add a prompt sentence: resume at `learner.at` and keep the open exercise.
  - Add a regression test.
- [x] **6. Measurements, live, at most 15 calls.**
  - Time to first delta and total time on turns 2 to 4, comparing the full prompt with a short reminder.
  - The six memory cases sent as turns 4 to 9 with the reminder only.
  - One library-mode turn.

  Record the results in `docs/trials/teacher-connection.md`.
- [ ] **7. Instructions once per conversation, only if task 6 supports it.** *(Skipped per spec gate: latency did not shorten; see `docs/trials/teacher-connection.md`.)*
  - Change `turn_instructions` so that only the first turn of a process gets the full prompt; later turns get a reminder.
  - The full prompt returns on the next turn after a malformed result, after 10 turns, or when the renderer reports it rejected the last reply (a `refresh` flag on `Share`).
  - Replace `teaching_actions_are_available_on_every_turn` with the two guarantees in the spec.
- [x] **8. Review and docs.** *(ADR 0009 and automated checks done; native macOS WebKit experience review remains open for the desktop window.)*
  - Experience review at 1300 × 860 and 690 × 710, including reduced motion.
  - Write ADR 0009 on interim events and the reveal.
  - Run `pnpm check` and report what ran, what was simulated and what is unverified.
