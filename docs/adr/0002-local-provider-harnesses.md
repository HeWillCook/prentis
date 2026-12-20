---
status: accepted
---

# Connect to the learner’s local agent

[ADR 4](0004-subject-folders.md) updates file access and storage for linked subjects.

**Decision:** Prentis is a desktop client of an official, unmodified agent runtime (a harness). The learner installs and signs in to it. Start with [Antigravity](0003-antigravity-study.md). Do not build a Prentis sign-in flow, collect API keys, or proxy inference through a Prentis server. This accepts an architecture, not a claim that every plan or distribution qualifies.

For example, when a learner submits a timeline, Prentis shares the approved trace and explanation with Codex. Codex can propose highlighting the empty wait list. Prentis validates the proposal and draws the highlight locally. Replaying the trace needs neither Codex nor a connection.

## Responsibilities

- **Prentis** owns subjects, threads, evidence, the workbench and the decision to ask for help. The example uses `TeacherPort`. Personal subjects use the scoped operations in `StudioPort`. TypeScript prepares the approved context and validates replies. Local checkers, not the harness, determine objective correctness.
- **The native adapter** starts and stops the local process, checks compatibility and connection state, and translates its protocol into bounded teacher events. No general process launcher or raw protocol access from the webview.
- **The harness** runs its own agent loop, sign-in, credential storage and provider communication. Prentis never reads auth files, receives session tokens, adopts an unrelated coding session or switches to another billing route. A provider may retain data independently of Prentis.

## What a connection must prove

1. Verify the supported interface, intended teaching use, account mode and distribution terms. Identify Prentis honestly. If the installation, version, subscription route or permissions cannot be verified, explain why live teaching is unavailable. Preserve drafts and offline tools.
2. Before sending learner content, use a trusted executable and an isolated empty working directory. Verify that the agent cannot read learner files, execute commands, browse, or load ambient instructions, memory, hooks, extensions or external tools. An empty directory or a read-only filesystem alone is insufficient. Deny privileged requests; only the harness’s authorized service connection is needed. If isolation cannot be enforced, keep live teaching off.
3. Start an isolated conversation for each subject. [ADR 6](0006-conversation-continuity.md) permits reuse within the same scope. Supply only the approved projection. Recheck permissions on every follow-up. Cancel and discard the session on scope or consent changes, reject late output and rebuild from local state. Explain what was already shared; cancellation cannot retract it.
4. Show the selected harness, what Prentis shares and known retention limits before first use. Test interruption and recovery without changing the learner’s global settings. Record Prentis-initiated turns, context size, startup latency and reported usage separately. A harness turn may involve more than one inference.

## Integration evidence

Reference points checked December 11, 2026. Recheck before enabling each adapter. T3’s source illustrates protocol choices, not permission to use a plan.

| Harness | T3 reference | Prentis decision and provider guidance |
| --- | --- | --- |
| Codex | [App Server adapter](https://github.com/pingdotgg/t3code/blob/3cc5aa270d81899ec1b9820df9de7791886d0f6f/apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts) | Deferred. [App Server](https://developers.openai.com/codex/app-server/) over stdio with [Codex-managed ChatGPT sign-in](https://developers.openai.com/codex/auth/), not externally supplied tokens. Verify the active route, not just the presence of a login. |
| Claude Code | [Agent SDK adapter](https://github.com/pingdotgg/t3code/blob/3cc5aa270d81899ec1b9820df9de7791886d0f6f/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts) | Later: evaluate the [conditions for running the unmodified binary](https://code.claude.com/docs/en/legal-and-compliance), including commercial terms and preserving its auth options. End-user sign-in there is distinct from offering Claude.ai login or plan limits in a third-party [Agent SDK product](https://code.claude.com/docs/en/agent-sdk/overview). Do not assume SDK permission. Claude Sonnet already reaches learners through Antigravity ([ADR 3](0003-antigravity-study.md#teacher-models-and-reasoning-effort)). That does not settle this row. |
| Antigravity | [ACP adapter](https://github.com/pingdotgg/t3code/blob/3cc5aa270d81899ec1b9820df9de7791886d0f6f/apps/server/src/orchestration-v2/Adapters/AntigravityAdapterV2.ts) | First trial uses [headless mode](https://antigravity.google/docs/cli/headless/). [Google’s terms](https://antigravity.google/terms/) permit supported UI wrappers around the intact harness, not a raw model proxy for Prentis’s own agent loop. |

## Trade-off

Direct APIs would give Prentis more control over inference and metering but require a separate billing and credential design. Local harnesses introduce installation, version, isolation and startup costs. Test those costs in the first live slice, not at release. If an adapter fails the checks, leave it unavailable rather than silently changing the product or the funding source.
