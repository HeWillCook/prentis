---
status: accepted
---

# Show truthful work phases and stage finished modules after validation

Waiting on a silent spinner for 15–45 seconds leaves the learner guessing whether the teacher is working, and having an entire board appear at once feels abrupt. Streaming raw partial output onto the workbench would violate spoiler holds, render unvalidated JSON shapes, and risk half-built cards if generation fails or is stopped. See the [design](../superpowers/specs/2026-12-12-teacher-connection-design.md) and [trial](../trials/teacher-connection.md).

## Decision

**Host-classified phases, zero model text.** `Conversation::turn` reads the headless CLI's interim `step_update` and `result` events in Rust and passes them through a pure forward-only classifier (`antigravity/phase.rs`) to emit fixed app-written labels on the existing `progress` channel:

- `Thinking` (while waiting for the first file read or text delta)
- `Reading your files` (when `step_type: "tool"` invokes `read_file` or `view_file`)
- `Writing` (first `agent_response` `text_delta`)
- `Designing a drawing`, `Setting up practice`, or `Preparing a walkthrough` (top-level `"tool"`, `"explanation"`, or `"walkthrough"` section detected within a 64 KB scan cap)
- `Preparing a reference` or `Opening your file` (top-level `"reference"` or `"document"` section, same scan cap)
- `Checking` (`result` received, before final validation and spoiler checks)

No delta text, file path, or tool output leaves the host. The renderer still receives only the final, rechecked reply. This refines [ADR 3](0003-antigravity-study.md) without weakening [ADR 6](0006-conversation-continuity.md): stopping a turn still discards its result, and failed turns never retry automatically.

**Quiet elapsed timer.** `TeacherStatus` shows elapsed seconds only on long requests (from 5 s onward). Only phase changes live in an `aria-live="polite"` region so screen readers never read a ticking counter.

**Choreographed reveal after validation.** No module enters the DOM until the final reply passes schema validation and spoiler checks. When a new board (`tool`, excluding plans applied with Undo), demonstration/comparison (`explanation`), or walkthrough first lands in memory:

- On wide layouts (≥ 920 px), a builder copy of the teacher sprite flies from the teacher's spot to the arriving card, traces its outline, places up to 8 content rows in order with a spark at each, and returns while the speech bubble settles.
- On narrow stacked layouts (< 920 px), the sprite stays put and the pieces settle in order without flight.
- Under `prefers-reduced-motion: reduce` (or when Web Animations are unavailable), the choreography collapses to a 150 ms opacity crossfade.
- Only `transform`, `opacity`, and one SVG stroke animate. Focus never moves, input is never blocked, any pointer or key event finishes the reveal immediately, and a 1.8 s deadline plus `visibilitychange` guard guarantees completion even if WebKit suspends animations.
- Arrivals are tracked in memory only (`ui/arrival.ts`), so they play once per arrival and never replay on navigation, Notebook, Undo, or reopen. Replies that kept the learner's place build when that board is first opened. Screen readers receive one polite announcement using the validated, spoiler-checked title.

**Keep full instructions per turn for now.** Live synthetic measurements on December 12 showed a 1.2 KB reminder preserved all 6 learner-memory rules at turns 5–10 and cut incremental non-cached input tokens by 49%, but did not reduce wait time because internal thinking tokens account for ~85–95% of wall-clock latency. Per the design's pre-committed gate, `turn_instructions` continues sending the full lesson prompt every turn unless quota conservation is explicitly prioritized later.

## Consequences

- Learners see truthful progress (including file reads in library mode) without fake timer-scripted stages and without risking spoiler leaks or half-built visuals.
- Because the CLI emits no reasoning tokens during thinking, the long silent stretch still reads `Thinking · N s`.
- Native WebKit timeline behavior for `assembly.ts` must be verified in the macOS desktop window, since jsdom and headless web tests do not exercise WebKit animation suspension or native compositor timing.
