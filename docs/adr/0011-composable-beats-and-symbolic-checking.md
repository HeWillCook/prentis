---
status: accepted
---

# Composable Learning Beats, local symbolic checking, and Primary/Sidecar desk roles

Using a bring-your-own-subscription (BYOS) reasoning model behind a local agent harness makes per-step conversational feedback take 15–30 seconds. In math and STEM practice, that wait interrupts working memory on every algebraic step, every hint, and every routine slip. Meanwhile, rigid single-purpose activity templates (`steps`, `quiz`, `canvas`, `ode`, `plot`) make modules feel repetitive and unable to pair distinct equation anatomy, live visuals, method classification, and paper-friendly checkpoints in one cohesive task.

## Decision

**Bounded Composable Beats (`activity.kind = "beat"`).** Instead of chatting through one step at a time or pre-building a rigid multi-lesson syllabus, the teacher compiles one self-contained **Beat** (roughly 3–8 minutes of local work) composed of 1–5 stages and safe, declarative blocks:

- **Structure & math blocks:** `formula` (color-coded equation anatomy with optional live parameter readout), `table` (structured lookup or live regime grid), `derivation` (annotated worked lines; each line's one-sentence reason shows beside it without a click), `phase-line` (see below), and `note`.
- **Visual blocks:** the existing safe `canvas` blocks (`curve`, `field`, `sketch`, `pulse`, `bars`, `value`) bound to an optional shared `control` slider across stages.
- **Zero-latency interaction blocks:** paper-first `checkpoint` (final answer upfront + expandable intermediate milestones, pre-authored 3-tier hints, concept traps, analogous walkthrough, and optional fresh-numbers variants), `classify` (method recognition), `spot-error` (tap-the-broken-line debugging), and `predict` (commit before visual reveal).

**Phase lines are computed, not drawn by the model (added 2026-12-13).** A `phase-line` block names an autonomous equation $y' = f(y)$ as a plain expression (`"f":"y*(y-2)"`) and lists its equilibria. The local symbolic engine snaps each listed point to the root of $f$ within 1% of it, so rounded decimals such as `1.414` count. It then checks that $f$ keeps one sign between them across a window that extends past the outer points. It then draws the arrows and labels each equilibrium stable, unstable or semi-stable from those signs. A phase line that does not match its equation is held back with a note rather than drawn wrong. The check samples the line, so an even-multiplicity equilibrium that was not listed, or one far outside the window, can go unnoticed. An $f$ that is undefined somewhere in the window, such as $\ln y$, is always held back. When a phase line is held back, the teacher is told on its next turn so it can redraw it.

**Beat shape (added 2026-12-13).** The prompt asks the teacher to teach before asking: recognise when the method applies, a worked example with a reason on every line, how to check the answer, traps and variations with one takeaway each, then varied exam-style practice. Each stage opens with a short note on what it is for, and any graph, phase line, table or formula that a prompt refers to must be on screen in that stage or earlier. This is prompt guidance only; the app does not enforce it.

Every Beat must contain at least one non-note block (interactive, visual, or structured); prose-only Beats are rejected by schema validation. Model output remains strictly untrusted declarative data—no generated code or HTML.

**Deterministic local symbolic math engine.** `teaching-tools/` provides a zero-dependency, pure TypeScript symbolic expression parser and deterministic multi-point equivalence checker (fixed irrational sample points, bounded tokens/depth, zero `eval` or `Math.random`). It verifies algebraic equivalence across natural keyboard and LaTeX notation, equations, tuples/vectors, unordered root sets, and calculus/ODE properties—and diagnoses mechanical slips locally (sign flip, constant factor, missing `+ C`, unsimplified form) alongside teacher-authored concept traps. The BYOS teacher is reserved for conceptual questions, novel cache misses, and adaptive Beat transitions.

**Paper-first checkpoints and honest evidence.** Math checkpoints default to a single Final Answer input with collapsible intermediate milestone checkpoints so learners can work on paper and only inspect intermediate steps when debugging a mistake. Pre-authored hints, analogous walkthroughs, and local slip cues run at 0ms while recording help locally under [ADR 8](0008-learner-memory.md): a hint or reveal still prevents an attempt from counting as Independent.

**Primary / Sidecar desk roles and clean Beat turnover.** Extending [ADR 10](0010-tiled-workspace.md), workspace modules carry optional `role: "primary" | "detour"` and `originModuleId`:

- A lone `primary` Beat opens at a comfortable centerpiece width (~76%).
- A new `primary` Beat is self-contained (amended 2026-12-13). A walkthrough sent with it becomes its opening stage, with each move's reason in view, and a reference sheet becomes its closing stage, so it arrives alone in the centre. With no stage to spare, the walkthrough goes at the top of the first stage and the sheet at the end of the last. Whatever still does not fit the Beat's limits (five stages, eight blocks per stage, 1,200 characters per note, 32,000 characters overall) waits closed in History, and the Beat's opening note names it. The same applies to a demonstration sent with a new Beat. A walkthrough with a step held back as a spoiler is never folded, since its text would show. Side cards are for help the learner asks for mid-Beat. The thread entry records the folded Beat, so the tile and the lesson record agree.
- Stopping mid-Beat to ask a question either pins an anchored note beside the pointed block/term or pulls in a temporary `detour` Sidecar card in a 60% / 38% Primary/Sidecar split—without resetting or hiding the learner's Beat. Dismissing the detour smoothly restores the centerpiece width. The desk applies this split automatically; learners do not move or resize cards ([ADR 10 amendment](0010-tiled-workspace.md#decision)).
- Any `formula` or `table` block inside a Beat can be pinned out to the desk as a persistent `reference` card.
- Advancing to the next `primary` Beat automatically tucks the finished Beat into the minimized Shelf tray and closes its temporary detours while preserving pinned `reference` and `document` cards.

## Consequences

- Routine math checks, mechanical slip cues, 3-tier hints, method classification, error-spotting, and analogous walkthroughs drop from ~20s to <5ms with zero extra BYOS quota.
- Existing `steps`, `canvas`, `ode`, `plot`, `quiz`, and `cards` activities remain supported for backward compatibility, and `localCheck` automatically gains symbolic equivalence wherever `check.expr` or `check.property` is supplied (while Beat checkpoints also support shorthand `answerExpr` via `checkBeatCheckpoint`).
- The teacher's brief carries recent Beat archetypes so lessons vary naturally across `intuition`, `fluency`, `diagnosis`, `repair`, and `synthesis`.
- Numeric/symbolic multi-point checking cannot grade open-ended prose proofs; those still escalate cleanly to the teacher.
