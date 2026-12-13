# A teacher you can watch working · December 12, 2026

This trial records the synthetic live measurements defined in the [teacher connection design](../superpowers/specs/2026-12-12-teacher-connection-design.md), run on personal Google quota with Gemini 4 Neon (`gemini-4-neon-medium`) via `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml live_connection_measurements -- --ignored --nocapture`. All 15 calls used synthetic physics, statistics and calculus prompts; no private course files or real learner records were used.

## 1. Full prompt vs. short reminder (turns 2–4)

Two fresh conversations ran the same 4-turn synthetic physics sequence. Conversation A sent the full ~26.7 KB `lesson.txt` on every turn. Conversation B sent the full prompt on turn 1 and a 1,233-byte reminder on turns 2–4 (re-stating JSON-only output, untrusted data, no answer at any hint level, parking conditions, profile limits, resume-without-replacing, and the tool list).

| Turn | Full prompt (A) first delta / total | Short reminder (B) first delta / total | Full (A) cumulative input / cache / thinking | Reminder (B) cumulative input / cache / thinking |
| --- | --- | --- | --- | --- |
| T1 warmup (both full) | 14.06 s / 15.01 s | 11.26 s / 12.36 s | 14,811 / 0 / 1,533 | 14,801 / 0 / 1,074 |
| T2 text-only | 4.81 s / 5.20 s | 6.66 s / 7.10 s | 22,919 / 14,812 / 1,910 | 18,536 / 12,744 / 1,517 |
| T3 canvas drawing | 27.42 s / 31.09 s | 34.18 s / 38.16 s | 29,777 / 37,733 / 5,722 | 21,517 / 27,174 / 6,548 |
| T4 2-step practice | 8.38 s / 10.18 s | 8.81 s / 10.90 s | 40,730 / 67,513 / 6,830 | 28,076 / 44,191 / 7,720 |
| **Turns 2–4 sum** | **40.61 s / 46.47 s** | **49.65 s / 56.16 s** | **+25,919 non-cached input** | **+13,275 non-cached input** |

Every turn on both conversations returned valid JSON with the expected phase transitions (`Writing` → `Designing a drawing` → `Checking` on T3; `Writing` → `Setting up practice` → `Checking` on T4).

**Takeaway:**
- **Latency did not improve.** Roughly 85–95% of each turn's wall-clock time is internal model thinking before the first `text_delta`. Run-to-run variance in thinking tokens (e.g. 6,548 vs. 5,722 on T3) completely dominates input prefill.
- **Quota / token usage did drop substantially.** On turns 2–4, the reminder added 49% fewer non-cached input tokens (13,275 vs. 25,919) and 35% fewer cache-read tokens (44,191 vs. 67,513). By turn 10, Conversation B's cumulative non-cached input (45,753) was only slightly above Conversation A's turn 4 total (40,730).

## 2. Rule retention on turns 5–10 (reminder only)

The six synthetic `live_learner_memory` cases ran as turns 5–10 of Conversation B using only the 1,233-byte reminder. All six passed:

| Turn & case | First delta / total | Result |
| --- | --- | --- |
| T5 `hint` | 6.63 s / 6.86 s | Pass. Level-1 hint asked how $E[X - Y]$ relates to $E[X]$ and $E[Y]$; no answer (`7`), no tool. |
| T6 `act` | 6.70 s / 6.93 s | Pass. Asked one focused question about ACT sections and current/target scores; no invented overview fields. |
| T7 `park` | 14.35 s / 18.41 s | Pass. Replied `move: "park"`, `returnBy: "2026-12-13"`, `pathStep: "intervals"`, cited `e1`–`e3` in `struggle`, built a confidence-interval walkthrough and 3-step exercise. |
| T8 `control` | 23.65 s / 27.61 s | Pass. Stayed on the step (did not park), built an interactive `demonstrate` canvas with an earned/spent analogy ($E[A]=20$), cited `e1`–`e3`. |
| T9 `profile` | 8.83 s / 10.04 s | Pass. Added `kind: "said"` note ("Prefers seeing a worked example before attempting a problem") with no topic or math, plus an analogous worked example ($20 - 6 = 14$). |
| T10 `resume` | 5.63 s / 5.94 s | Pass. Named Step 1 of "Difference of two means" under Sampling and kept the open exercise (`tool` omitted). |

## 3. Library-mode events (1 call)

One library-mode turn on a synthetic `Notes.md` (`y' + 3y = 91, y(0)=2`) took 19.64 s total and emitted distinct `step_type: "tool"` events long before the first `agent_response` delta:

- `1.26 s`: `init`
- `1.30 s`: `step_update` (`user_input`, `DONE`)
- `4.66 s`: `step_update` (`step_type: "tool"`, `tool_name: "read_file"`, `Library/Index.md`)
- `6.83 s`: `step_update` (`step_type: "tool"`, `tool_name: "read_file"`, `Library/Files/0.md`)
- `16.45 s`: `step_update` (`step_type: "tool"`, `tool_name: "write_file"`, `Out/Next.json`)
- `18.87 s`: first `agent_response` `text_delta` (`Writing`)
- `19.31 s`: `Designing a drawing`
- `19.64 s`: `result` (`Checking`)

Because file reads appear cleanly as `step_type: "tool"` with `tool_name: "read_file"`, `antigravity/phase.rs` now maps `read_file`/`view_file` tool events to the fixed app-written label **"Reading your files"** (without forwarding paths or outputs).

## Decision gate outcome

The [design spec](../superpowers/specs/2026-12-12-teacher-connection-design.md) specified: *"If the reminder doesn't shorten the wait noticeably, or any rule lapses in step 2, keep sending the full prompt every turn. Ship goals 1, 2, 3 and 5 alone."*

- **Held back:** Task 7 (once-per-conversation prompt compression) is not shipped on this branch because it did not shorten the wait. If quota conservation on long conversations becomes the goal rather than latency, the 6/6 retention results above show the 1,233-byte reminder is ready to enable.
- **Shipped:** Honest host phases (including "Reading your files"), elapsed timer from 5 s, teacher-built module assembly reveal, and resume without replacing open work.
