---
status: accepted
---

# Start live study with Antigravity

[ADR 4](0004-subject-folders.md) updates file access and storage for linked subjects.

On December 12 the learner selected Google Antigravity CLI for personal math study. This changes the provider order in [ADR 2](0002-local-provider-harnesses.md). Codex and Claude Code remain disconnected. On December 13 the learner asked for Claude and lower reasoning effort. The proposal [below](#teacher-models-and-reasoning-effort) serves both through the same Antigravity CLI.

Google’s [additional terms](https://antigravity.google/terms/) expressly allow third-party interfaces around the intact harness and [headless use](https://antigravity.google/docs/cli/headless/). Prentis sends one user event per approved turn over stdin to a [subject-scoped CLI process](0006-conversation-continuity.md). Google owns authentication, model access and the agent loop. Prentis accepts a final text reply and an optional bounded teaching activity, proposed path or reference to prior work. While the turn runs, the native host may read the CLI's interim events to choose one of a few fixed status labels, such as "Designing a drawing". No interim model text reaches the renderer ([teacher connection](../superpowers/specs/2026-12-12-teacher-connection-design.md)). Local visuals cannot run provider code. No automated model follow-ups or credential import.

## Costs and constraints

- Both installation choices use the same Google sign-in. Existing installs may update independently. For a managed install the host downloads the pinned macOS archive directly from Google, checks the release SHA-512 and verifies Google’s code signature. Update the version, both archive pins and the live checks together.
- Each request pays account-check latency. A new conversation also pays startup latency. Require Google OAuth, both positive Gemini quota windows and a compatible CLI. Clear inherited environment variables, use a fresh working directory per conversation and set [credit fallback](https://antigravity.google/docs/cli/credits/) off for the session. The host uses strict [tool permissions](https://antigravity.google/docs/cli/permissions/), denies file, URL, shell and MCP operations, and applies a macOS sandbox profile for lessons. The CLI can access its own runtime files and Keychain helper. The policy depends on macOS sandbox-exec and CLI behavior. It does not independently restrict every network destination.
- A new subject has one revision-checked SQLite snapshot capped at 12 MB. It stores file summaries, question drafts, threads and interactive work. Schema 4 moves previously embedded excerpts into rows keyed by subject, source and position in one transaction, preserving revision numbers and citations. Imports stage up to 128 excerpts per message in memory and commit each complete file with its subject revision. Completed files survive interruption of a batch. Local search reads from SQLite and the UI pages through 40 excerpts at a time. This spends memory on one import at a time and avoids rewriting a whole course on each keystroke. A substring search may scan the whole subject. Original bytes remain with the learner. The OS example retains its own database tables and evidence rules.
- The typed bridge exchanges scoped previews and final replies. A preview can be consumed once. A change to the approved context invalidates the turn. Stopping a turn discards its result. Enter or Send authorizes one direct chat turn using the scope shown in the composer. The native adapter still prepares and consumes a one-use preview internally. There is no per-message preview; [ADR 8](0008-learner-memory.md) replaces it with standing disclosure. Stop and Escape cancel the CLI and restore the question. New conversations offer the last three turns and artifact titles in the review. On a fresh process include up to three eligible turns from this visit by default. An existing conversation remembers its earlier messages. Earlier turns and titles require opt-in. The catalog lists up to 60 recent upload names and up to 24 activity titles, prioritizing the active thread. If necessary, trim the catalog to keep the review under the existing prompt budget. A teacher can invite review by key. Opening a reference sends nothing. Removing a document cannot remove text a learner already copied into a question, conversation or generated activity.
- The math tools are exploratory. Only local numerical calculations are checked. Course coverage, arbitrary prose, model answer keys, elapsed time and help requests never create mastery records.

## Teacher models and reasoning effort

Proposed December 13, 2026, awaiting the learner's confirmation. Antigravity 1.5.30 serves Claude models alongside Gemini. The learner picks a teacher (Gemini 4 Hydrogen, Neon or Carbon, or Claude Sonnet 5.5) and a reasoning effort (Quick, Balanced or Thorough = `low`, `medium`, `high`). Carbon has no Thorough. Each pair is one `--model` ID such as `claude-sonnet-5-5-low`. Saved replies keep the ID they were written with, so never remove one from `teacherModels`.

- **Same boundary.** Claude runs inside the same sandboxed, signed CLI, with the same settings, denied tools and one-use tickets. Prentis still sends every message to Google's harness. This is not the Claude Code harness in [ADR 2](0002-local-provider-harnesses.md), which stays deferred. Under clause 8 of [Antigravity's terms](https://antigravity.google/terms/), selecting a third-party model also binds the learner to that model's terms, which for Anthropic means its [commercial terms](https://www.anthropic.com/legal/commercial-terms). Setup says so when Claude is selected. Clause 5 requires 30-day provider retention and telemetry only for certain named models. Whether that covers Sonnet 5.5, and what Anthropic retains otherwise, is unverified. Check it before release.
- **Quota follows the model.** Gemini requires the `gemini-weekly` and `gemini-5h` windows in "Gemini Models". Claude requires `3p-weekly` and `3p-5h` in "Claude and GPT models". The setup check and every send verify the group for the selected model.
- **Checks keep the provider.** A keyed step check moves to Gemini 4 Hydrogen when Gemini teaches, and to Claude Sonnet 5.5 at low effort when Claude teaches.
- **Left out:** Opus, `xhigh` and Carbon at high effort. The Carbon high drawing ran past a 180 s limit. Settings that think longest (high effort, and Carbon at medium) get 240 s instead of 90 s.

Synthetic timings from one run per model unless noted ([`live_model_latency`](../../apps/desktop/src-tauri/src/antigravity.rs)). The first question was the 45 s probe from the [teacher connection design](../superpowers/specs/2026-12-12-teacher-connection-design.md), "Why does a ball thrown sideways land at the same time as one dropped? Show me.", on a fresh CLI with a canvas reply. The follow-up was one text sentence on the same conversation. Each send also pays a 2 to 3 s account and quota check before the CLI starts.

| Model | Drawing | Thinking tokens | Follow-up |
| --- | --- | --- | --- |
| Gemini 4 Neon, medium (previous default) | 43.4 s | 5,531 | 5.3 s |
| Gemini 4 Neon, low | 21.1 s, 22.7 s | 1,833 | 4.4 s |
| Gemini 4 Neon, high | 50.8 s | 7,096 | — |
| Gemini 4 Carbon, medium | 91.6 s | 8,773 | 8.1 s |
| Gemini 4 Carbon, high | over 180 s, did not finish | — | — |
| Gemini 4 Carbon, low | 13.6 s, 11.1 s | 0 | 4.0 s |
| Gemini 4 Hydrogen, medium | 15.1 s | 2,673 | 2.8 s |
| Gemini 4 Hydrogen, low | 7.9 s, 10.1 s | 1,108 | 3.2 s |
| Gemini 4 Hydrogen, high | 32.3 s | 6,575 | — |
| Claude Sonnet 5.5, low | 9.1 to 10.5 s (4 runs) | 0 | 2.0 s |
| Claude Sonnet 5.5, medium | 10.3 s, 9.5 s | 0 | 2.0 s |
| Claude Sonnet 5.5, high | 20.5 s, 23.2 s | 0 | 2.2 s |

A second run sent each drawing reply through the app's own `parseLesson`. Gemini Hydrogen, Neon and Carbon at low effort each returned a valid canvas. Claude at low and medium effort was quick, but none of three canvases passed the activity schema: the formula notation was malformed and a block carried `stops`. Those replies keep their text, walkthrough and insight, and the drawing shows as unavailable. Claude's canvas at high effort was valid. On Claude at low effort, a subject-folder turn read the worksheet and returned the exact equation through `Out/Next.json`. A keyed step check took 5.6 s. Two of six Claude replies also closed one object too many. `parseLesson` now accepts the first complete object when only stray closing brackets follow it. A reply that starts as JSON but cannot be read is now rejected instead of being shown as raw text.

Most of a slow turn is silent thinking before the first character. Lower effort removes most of it. Teaching quality per model is unjudged. These runs rank speed and whether replies survive validation, not how well the model teaches.
