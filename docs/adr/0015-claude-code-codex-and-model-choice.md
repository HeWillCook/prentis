---
status: proposed
---

# Teach with Claude Code or Codex, and recommend a model per feature

This amends [ADR 2](0002-local-provider-harnesses.md) and [ADR 3](0003-antigravity-study.md). ADR 3 kept Claude Code and Codex disconnected, and ADR 2 deferred Codex and asked for the Claude Code terms to be checked first. On December 20, 2026 the learner asked for both CLIs, simpler model selection with recommendations, and an offer to switch teachers when a plan runs out. The learner chose three things that day: **personal use on their own Mac**, a **separate sign-in owned by Prentis**, and **mid-tier models for lessons**. The status stays `proposed` until the terms question below is settled.

## Terms evidence

Checked December 20, 2026. Recheck before relying on this for anyone but the learner.

- **Claude Code.** The [legal and compliance](https://code.claude.com/docs/en/legal-and-compliance) page allows "an end user signing in to the unmodified Claude Code binary with their own Claude subscription". Sign-in must complete through Anthropic's own flow, and developers may not collect, store or intermediate credentials. The same page says Anthropic "does not permit third-party developers to … route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users". It does not say whether a desktop app starting the learner's own CLI counts.
- **Codex.** OpenAI's auth page offers ChatGPT sign-in for subscription access and points programmatic workflows such as CI at API keys. Neither Codex page says whether a third-party app may drive a ChatGPT plan.
- **What Prentis therefore does.** It runs only the learner's own signed, unmodified binary, behind each provider's own browser sign-in. It never reads, stores or forwards credentials. Each choice is labelled for the learner's own study, and whether the provider allows more is marked unverified. Wider use needs the provider's confirmation and a new decision.

## Decision

### Harnesses

| | Antigravity | Claude Code | Codex |
| --- | --- | --- | --- |
| Executable | Pinned 1.5.30 (unchanged) | Learner's install, Developer ID `Q6L2SF6YDW`, 2.1.348 or later | Learner's install, Developer ID `2DC432GLL2`, 0.177.3 or later. The native binary is used even when npm installed a Node launcher. |
| Sign-in | Google, through the CLI | `claude auth login --claudeai`, using Prentis's own `CLAUDE_CONFIG_DIR` | `codex login` (ChatGPT), using Prentis's own `CODEX_HOME` |
| Route check | Google OAuth, and both Gemini quota windows positive | `authMethod: claude.ai` and `apiProvider: firstParty`. A turn is refused if it reports `isUsingOverage` or `apiKeySource` is not `none`. | `Logged in using ChatGPT` only. An API key is refused. |
| Process | One live process per lane | One live process per lane (`-p`, stream-json in and out) | One `codex exec --json --ephemeral` per turn. It starts fresh and carries recent turns ([ADR 6](0006-conversation-continuity.md)). |
| Tools | Strict deny | `--tools ""`. Folder lessons get `Read` and `Write`, limited to `Library/**` and `Out/Next.json`, with `--permission-mode dontAsk`. | None can be switched off, so web search, shell, code-mode host, sub-agents, hooks, plugins and apps are disabled. The sandbox stops every other process. |
| Sandbox | `agy.sb` | `claude.sb`: only the binary, the Keychain helper, the turn folder and Prentis's config folder | `codex.sb`: only the binary, the turn folder and Prentis's `CODEX_HOME` |
| Folder lessons | Yes | Yes | **Unavailable.** Codex reads files only through its shell, which stays off. The picker says so. |

- **Same lesson prompt for every harness.** Every harness receives the same pinned lesson prompt (bytes and SHA-256 are checked in `antigravity.rs` and `prompt-budget.test.ts`) as the user message.
- **Claude Code's coding-agent prompt is replaced.** A 384-byte prompt pinned in `harness-system.txt` takes its place, so no working directory, git status or machine details reach the model.
- **Codex keeps its own system prompt and bundled system skills.** Neither can be removed. That is a known gap.
- **No ambient configuration loads.** A separate config folder per CLI means the learner's own instructions, memory, hooks, MCP servers, plugins and past sessions never load. An empty folder logs both CLIs out. The tests show the sandbox cannot read `~/.claude`, `~/.claude.json` or `~/.codex`.
- **Isolation is checked again on every session.** Claude must start with exactly the allowed tools, no MCP servers or skills, and the requested model, and every reply must come from that model.
- **Codex fails closed on outside activity.** A `web_search` or `mcp_tool_call` event ends the turn.
- **Version and protocol policy.** Both CLIs update themselves, so Prentis checks signing identity plus a minimum tested version instead of an exact pin. Fail-closed event checks catch protocol drift. Antigravity's exact pin is unchanged.

### One model per feature, lightest first

The features are Lessons, Folder lessons, Checkpoints and Module chat. Each starts on the lightest model of the chosen harness that is recommended for it. The learner can change any of them under one **Change models** disclosure and go back with **Use the recommendations**.

| Harness | Lessons and folder lessons | Checkpoints and module chat |
| --- | --- | --- |
| Antigravity | Gemini 4 Neon (tested live, unchanged) | Gemini 4 Hydrogen (unchanged) |
| Claude Code | Claude Sonnet 5.5 | Claude Haiku 5.5 |
| Codex | GPT-6.2 Sol | GPT-6 Luna |

- **The app owns the choice.** The rule and the catalog live in TypeScript (`contracts/harness.ts`, `app/teacherChoice.ts`), and each request names its lane's model. The host only checks that the model belongs to the harness. Before this ADR the host always swapped checkpoints and chat onto Hydrogen. Now the app sends Hydrogen as the recommendation, and an override is honoured.
- **Upgrading changes no one's teacher.** New model ids are appended, so the first id still labels old entries. A learner who never chose keeps Neon and Hydrogen. A model picked in the old single dropdown becomes their lesson choice.
- **Logos are Prentis's own neutral glyphs.** They are local SVG and always paired with the product name. The providers' marks are not embedded because their brand terms for an embedded app were not checked.

### When a plan runs out or signs out

- **The host names it.** It reports two fixed messages, `Out of quota: …` and `Signed out: …`. They come from the Antigravity check, a rejected Claude plan limit or a reported Codex usage limit, and never contain provider output.
- **A plan can run out mid-session.** A verified teacher is reused without a fresh check. So when a turn fails for no stated reason, the host runs the sign-in and quota check once before it reports. A stopped turn never starts that check.
- **The room says so in the turn.** A lesson question stays in the draft. A module chat question is already saved in its chat. Either way the room says that everything on the desk still works.
- **It may offer one switch.** The offer is a plan the learner already connected in Setup, with that feature's recommended model.
- **Switching is one click and is always the learner's.** It changes the teacher for future sends and resends nothing. The learner presses Send.
- **Nothing switches by itself.** A different harness is a different subscription, so Prentis never switches silently or automatically. That keeps ARCHITECTURE's no-automatic-paid-fallback rule.
- **Module chat gets the same offer.** It uses the chat model, and the learner asks again in the chat.

## Consequences

- Setup now asks for one choice of app, shows one plan of models, and keeps the Antigravity install options under their own disclosure.
- The connected list is a local convenience: the result of the last check per harness. It never authorizes a send. Each send still verifies sign-in.
- A learner with two plans can keep studying when one runs out without being moved onto the other.
- **Residual risks:**
  - The CLIs' built-in plugins and Codex's system skills can't be disabled.
  - A CLAUDE.md or AGENTS.md inside a learner's own course folder is still only data. Claude's `--safe-mode` keeps it out of the instructions, but the claim has not been tested.
  - The Codex account fingerprint can't tell two ChatGPT accounts apart. That is harmless with one process per turn.
- **Unverified:**
  - A live turn on either CLI from Prentis's own config folder. It needs the learner's browser sign-in.
  - Whether Claude Sonnet, Haiku, GPT Sol and GPT Luna handle the 30 KB lesson prompt and Beat JSON as well as Gemini Neon.
  - Startup latency for a fresh `codex exec` per turn.
  - What Antigravity itself sends when a plan runs out mid-turn. Prentis does not rely on it: the check after a failed turn reads the quota windows.
  - The browser sign-in for each CLI from Prentis's config folder. It runs outside the sandbox with a cleared environment, so the CLI can open the browser itself.
