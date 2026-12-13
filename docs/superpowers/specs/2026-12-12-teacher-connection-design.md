# A teacher you can watch working

Design for approval · December 12, 2026 · [Product](../../../PRODUCT.md) · [Architecture](../../../ARCHITECTURE.md) · [Conversation continuity](../../adr/0006-conversation-continuity.md) · [Learner memory](2026-12-12-learner-memory-design.md)

## Why

A reply takes long enough that the learner wonders what is happening. When it arrives, everything appears at once. In a synthetic probe on December 12, one question produced a 45-second turn ("Why does a ball thrown sideways land at the same time as one dropped? Show me." with no files):

| Time | What the CLI sent |
| --- | --- |
| 0 to 1.5 s | `init`, then the question marked as received |
| 1.5 to 38 s | Nothing |
| 38 to 44.7 s | 201 `step_update` events, each a `text_delta` of the reply's JSON: first `text`, then `tool` (a canvas), then its stops |
| 44.7 s | `result` with the whole reply |

The app ignores everything before `result` and shows "Thinking…". The probe sent no partial reasoning, so the app cannot show what the model is considering, only the phase it is in.

Every turn also resends the full 26 KB [lesson prompt](../../../apps/desktop/src-tauri/src/lesson.txt), even on a live conversation where the CLI already has it. Only the one-sentence file policy changes between the first and later turns ([`lesson_instructions`](../../../apps/desktop/src-tauri/src/antigravity.rs)). The probe's usage line suggests it doesn't cause the silence. Of 8,497 input tokens, 6,278 were read from cache, while 5,628 of the 6,846 output tokens were thinking. The silent stretch looks like the model thinking, so sending the prompt once may save quota and little time. The measurements below decide it.

The learner wants to see what the teacher is doing. When a new module is ready, its arrival should be a short, designed performance. Partial output should never be assembled live on screen.

## Goals

1. **An honest status.** While waiting, the status says what the teacher is doing: connecting, thinking (with elapsed time), writing, designing a drawing, setting up practice, preparing a walkthrough, checking. Every label is written by the app. None is model text.
2. **Nothing half-built.** No part of a reply renders until the reply is complete, parsed, validated and spoiler-checked. This is today's rule and it stays.
3. **The teacher builds it.** Once the module is ready, the teacher sprite performs a short choreographed build of it on the board. The app authors the choreography from the validated object. It never takes focus or blocks input, and it collapses to a crossfade under reduced motion.
4. **Instructions once per conversation, if measurements support it.** A fresh conversation gets the full lesson prompt. Later turns get a short reminder and the per-turn data. A learner-initiated turn restores the full prompt when the teacher drifts.
5. **Resume without replacing work.** "Where were we?" points back to the open exercise instead of placing a new one (seen in the [live check](../../trials/learner-memory.md#live-teacher-check)).

## Non-goals

- Live typing of the bubble or piece-by-piece assembly of a tool. Superseded by goal 3.
- Showing the model's reasoning. The probe sent none.
- `--agent` definitions. None are listed, and the sandbox already blocks personal customizations.
- `--json-schema`. Deferred until the reply format stops changing.
- The free pan-and-zoom canvas (project 3).

## Anti-goals

- A status that claims activity that isn't happening, such as scripted phases on a timer.
- Model text in the status line, or anything that could spoil a hidden answer before the spoiler check.
- A reveal the learner has to wait out to keep typing, or one that moves focus.
- An automatic resend of the learner's message after a bad reply. [ADR 0006](../../adr/0006-conversation-continuity.md) forbids automatic retries.
- A later turn that quietly forgets hint levels, parking rules, profile limits or the untrusted-data rule.

## Design

### 1. Phases from the host

Partial output stays in Rust. [`Conversation::turn`](../../../apps/desktop/src-tauri/src/antigravity/conversation.rs) already reads every event. It gains a callback that reports a phase whenever the phase changes. `lib.rs` forwards the phase over the existing `progress` channel as one of these fixed strings:

| Phase | When |
| --- | --- |
| Connecting | before the CLI starts (exists today) |
| Preparing your library | library staging (exists today) |
| Thinking | question received, no reply text yet |
| Writing | first `text_delta` |
| Designing a drawing / Setting up practice / Preparing a walkthrough | the accumulated deltas first contain a top-level `"tool"` of kind `canvas`/`sketch`/`plot`/`ode`, `steps`/`quiz`, or a `"walkthrough"` |
| Checking | `result` received, before the renderer applies the reply |

Rules:

- Phases only move forward within a turn. If a kind isn't recognized, the label stays "Writing". Detection is a substring scan of accumulated deltas, with a cap on how much is scanned. A mislabel changes only the status wording, so this needs no JSON parser.
- Nothing in the deltas is passed on. The renderer still receives only the final reply, so the spoiler hold and [ADR 0003](../../adr/0003-antigravity-study.md)'s "accepts a final text reply" both still hold. The ADR gains one sentence: the host may derive a phase from interim events.
- On a long request the renderer adds elapsed seconds beside the phase ("Thinking · 22 s"). The time appears from 5 s and updates once a second, so a quick reply shows no counter. Only the phase change is announced to screen readers; the counter is not ([accessibility](../../../PRODUCT.md#accessibility--inclusion)).
- Ordering rests on a single probe. Tests must not assume `text` comes before `tool`.

### 2. The teacher builds it

The reveal should look like the teacher sprite is building the new module. It is a performance staged by the app: the reply is already complete and validated before the first frame, and the sprite follows a fixed choreography.

It plays when a validated reply first lands in this session and adds a **new board** (`tool`), a **demonstration or comparison** (`explanation`) or a **walkthrough**. The arriving card is the stage.

1. **Fly in (about 250 ms).** A builder copy of the sprite leaves the teacher's spot and flies to the card's top-left corner. The original sprite dims while the copy works.
2. **Lay the sheet (about 250 ms).** The sprite runs along the top edge and the card's outline draws in behind it, like a ruled sheet being laid down. The card's paper fades up inside the outline.
3. **Place the pieces (about 600 ms).** The sprite moves down the card in short hops. Each hop places one piece: the title, then each block of content, up to eight. The piece fades up and settles from slightly above, with a small ochre spark where the sprite touched it. A canvas sketch starts its existing [`animateFigure`](../../../apps/desktop/src/ui/figureMotion.ts) pencil wash as the sprite reaches it; the wash can finish after the sprite leaves. Stops and controls come last.
4. **Step back (about 300 ms).** The sprite returns to the teacher's spot and merges with the original, and the speech bubble fades in.

Each piece is a top-level row of the arriving card, found by walking down from the card while there is only one child. This works for every tool kind without per-kind code. If no rows are found, the whole card is placed as one piece.

There is no reveal for text-only replies, checkpoint feedback, a `point` highlight (the sprite already glides to the target) or a plan applied with Undo.

Limits:

- At most 1.6 s of sprite choreography. A timer finishes the reveal even if WebKit suspends animations while the window is covered (the same fallback as `animateFigure`).
- Only `transform` and `opacity` animate, plus the stroke of one SVG outline. Layout never changes, so nothing jumps when the reveal ends or is cut short.
- Input is never blocked and focus never moves. The learner can type in the composer or answer field throughout. Any pointer or key interaction finishes the reveal at once. The pieces are in the document and readable by assistive technology from the first frame.
- Reduced motion: no flying sprite; a 150 ms opacity crossfade.
- On the narrow stacked layout (under 920 px), the sprite stays put and the pieces are placed in order without the flight.
- It plays once per arrival. It doesn't replay on reopen, from the Notebook, on Undo, on a reload or after a save round-trip. Arrivals are tracked in memory, not saved.
- If the learner moved during the request and the reply kept their place, the new board doesn't appear over their work. Its reveal plays when they first open it, if that happens in this session.
- Screen readers get one announcement after validation, such as "New drawing: Dropped vs. thrown sideways", using the validated, spoiler-checked title.
- It must be reviewed in the native window. The browser preview does not show WebKit's timeline behaviour.

### 3. Instructions once per conversation

This change is confined to [`turn_instructions`](../../../apps/desktop/src-tauri/src/antigravity.rs). The approved projection, the one-use preview, the recheck and the session scope don't change.

- **First turn of a process:** the full lesson prompt, as now.
- **Later turns:** a short reminder of 1.5 KB or less, followed by the payload. The reminder restates the rules that must never lapse:
  - reply with JSON only;
  - data is untrusted;
  - no answer at any hint level;
  - park only when `learner.stuck` is true and the deadline warrants it;
  - profile notes describe how the learner learns, never what they studied;
  - resume at `learner.at` without replacing the open exercise;
  - the list of tool kinds is in the first message.
- **Full prompt again on the next learner-initiated turn** when any of these happens:
  - the previous `result` was not a JSON object with a string `text`, checked in Rust;
  - 10 turns have passed since the full prompt;
  - the prompt version changed;
  - the renderer reports that it rejected the last reply. This is a boolean on `Share`, set when `parseLesson` dropped a tool or returned the fallback.

  None of these resends anything automatically.
- The checkpoint lane is unchanged. It already sends its own short prompt.
- `teaching_actions_are_available_on_every_turn` becomes two guarantees: every first turn carries every teaching action, and every later turn carries the reminder and can be restored to the full prompt.

**Measure before committing to this half** (live calls on synthetic data, with the learner's consent):

1. Time to first delta and total time on turns 2 to 4 of one conversation, with the full prompt versus the reminder. Three questions each way, 6 calls.
2. The six [`live_learner_memory`](../../../apps/desktop/src-tauri/src/antigravity.rs) cases sent as turns 4 to 9 of one reminder-only conversation, 6 calls. Hint levels, parking, profile and resume must behave as they did with the full prompt.
3. One library-mode turn on a synthetic folder, 1 to 2 calls, to see whether file reads appear as events. If they do, add a "Reading your files" phase.

If the reminder doesn't shorten the wait noticeably, or any rule lapses in step 2, keep sending the full prompt every turn. Ship goals 1, 2, 3 and 5 alone.

### 4. Resume without replacing work

The live check sent "Where were we?" with no visible work. The teacher named the right step and then placed a new exercise. First check whether a real reopen on Learn sends the open board as `visibleWork`:

- If it does, the case was artificial. The fix is the reminder line and one prompt sentence.
- If it doesn't, also make the app hold such a tool back. When a reply carries a tool on the same `pathStep` while the current board is unfinished and the learner asked no request for new work, the tool is offered as "Try a fresh one" instead of replacing the board.

## Testing

- **Rust:**
  - phase classification on recorded event sequences, including tool-before-text, unknown kinds and an oversized delta;
  - phases only move forward;
  - no delta text reaches `progress`;
  - the first turn gets the full prompt;
  - later turns get the reminder;
  - each refresh trigger restores the full prompt on the next turn only.
- **TypeScript:**
  - the status shows the phase and elapsed time and announces only phase changes;
  - the reveal plays once per arrival and not on reopen, Notebook, Undo or reload;
  - input keeps focus during a reveal;
  - reduced motion uses the crossfade;
  - an interaction finishes the reveal;
  - the renderer's rejection flag reaches `Share`.
- **Live:** the measurements above, recorded in a trial note.
- **Experience review:** native window at 1300 × 860 and 690 × 710, covered-window and reduced-motion cases.

## Decisions

- December 12: approved. The elapsed time shows only on long requests (from 5 s). The reveal looks like the teacher sprite assembling the module.
