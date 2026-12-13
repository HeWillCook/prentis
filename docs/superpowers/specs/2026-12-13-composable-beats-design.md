# Composable Learning Beats & Local Symbolic Engine

## Problem
In personal study with a BYOS reasoning harness, every unkeyed algebraic answer, hint, and walkthrough triggers a 15–30 second synchronous model turn. That latency breaks working memory mid-problem, while single-purpose activity templates (`steps`, `quiz`, `canvas`, `ode`, `plot`) cause modules to repeat the same layout regardless of topic.

## Outcome & Non-Negotiable Constraints
- **Learner-visible outcome:** Learners move through topic-native, 3–8 minute **Learning Beats** at 0ms local latency (symbolic equivalence, automatic slip cues, 3-tier hints, equation anatomy, linked visuals, method classification, error-spotting, paper-first checkpoints), while being able to stop at any term or step to ask the teacher and receive either an anchored note or a temporary 60/38 Sidecar Detour without losing state.
- **Failures prevented:**
  1. Falling back to a 20s LLM turn on algebra equivalence, mechanical slips, hints, or stage transitions.
  2. Counting hinted or revealed local checkpoints as independent mastery.
  3. Letting a temporary detour or new Beat overwrite drafts, hide pinned references/PDFs, or break legacy activities.

## Architecture

### 1. Deterministic Symbolic Math Engine (`teaching-tools/symbolic.ts`)
Pure, portable TypeScript (zero external deps, zero `Math.random`, bounded length/tokens/AST depth):
- Parses natural math (`2x^2 + 1/3`, `sqrt(2)/2`, `pi/4`, `e^(2t)`, `exp(-3x)`) and common LaTeX (`\frac{1}{2}`, `\sqrt{2}`, `\pi`, `\sin(x)`, `e^{2t}`).
- Supports expressions, equations (`lhs = rhs`), vectors/tuples (`(3, -1)`), and unordered root sets (`-2, 3`).
- Verifies equivalence over deterministic irrational sample points (skipping singularities, requiring valid finite overlap) and supports central-difference numerical derivatives for calculus/ODE properties (`missing + C`, `orthogonal`, `ode2`, `derivativeAt`).
- Automatic local slip classifier:
  1. Exact equivalence (plus optional `form: 'factored' | 'expanded'` check)
  2. Teacher-authored concept `traps` (`{ expr, cue }`) matched symbolically
  3. Sign flip (`actual == -expected`)
  4. Missing constant of integration (`+ C`)
  5. Constant-factor / chain-rule slip (`actual / expected == const`)
  6. Unrecognized mismatch (tracks consecutive unrecognized misses so UI offers one-click teacher escalation after 2 misses)

### 2. Beat Contract (`contracts/beat.ts`)
Added as `kind: 'beat'` in `activity`:
- `version: 1`, `title`, `archetype: 'intuition' | 'fluency' | 'diagnosis' | 'repair' | 'synthesis'`
- Optional shared `control` slider (`label`, `min`, `max`, `start`, `step`) binding `t` across visual, formula readout, and table row blocks.
- `stages: 1..5`, each `{ id, label, blocks: 1..8 }`.
- Block vocabulary:
  - Visuals (shared with `canvas`): `sketch`, `curve`, `field`, `pulse`, `bars`, `value`, `note`
  - Structure: `formula` (display LaTeX + clickable color-coded `parts` + optional live `readout`), `table` (headers + rows with optional `activeWhen` range bound to `t`), `derivation` (aligned steps with clickable `rule` + `why`)
  - 0ms Interactions: `classify`, `spot-error`, `predict`, `checkpoint` (paper-first final answer + expandable `milestones`, pre-authored 3-tier `hints`, `traps`, analogous `walkthrough`, and optional `variants` for 0ms fresh-numbers unaided retries)
- Validation rejects Beats with zero interactive or visual blocks.

### 3. Beat State & Honest Evidence
`Work.beat` stores strictly validated per-module local state (`stage`, `completed`, `inputs`, `hints`, `misses`, `milestonesOpen`, `walkthroughOpen`, `classifications`, `predictions`, `spotted`, `variantIndex`).
- Opening a pre-authored hint or analogous walkthrough records help immediately (`noteHelp`) before a later match is recorded, preserving *hint != independence*.
- Switching to a fresh-numbers `variant` starts a clean attempt on a new task hash so an unaided solve earns genuine independence.
- `learnerBrief` includes recent Beat archetypes so the teacher deliberately varies module shapes.

### 4. Drafting Room Navigation & Sidecar Choreography
- **Beat Rail:** Compact stage strip under the `ModuleTile` header (`1. Formula ✓ — 2. Predict ✓ — 3. Solve`) for 0ms free navigation between stages while keeping completed stages uncluttered.
- **Point-to-Ask:** Formula terms, derivation lines, tables, and checkpoint steps offer a quiet `Ask` action that opens `ModuleTile`'s inline Ask bar pre-filled with that exact element's context.
- **Pin to Desk:** `formula` and `table` blocks offer a `Pin to desk` button that spawns an independent persistent `reference` card.
- **Primary / Sidecar Desk Roles:**
  - `role: 'primary'` opens centered at ~76% width when solo.
  - A `demonstrate` reply spawns `role: 'detour'` with `originModuleId` and `originLabel`, shifting the primary Beat to Left 60% and placing the detour at Right 38% with `Save to Notebook` and `Done — back to work`.
  - Closing the detour restores the lone primary Beat to its centerpiece frame.
  - Opening a new `primary` Beat automatically tucks the prior `primary` Beat into the minimized Shelf tray and closes its temporary detours while preserving pinned `reference` and `document` tiles.
- **Beat Wrap-Up Footer:** Appears locally inside the Beat card once interactive stages finish, summarizing honest evidence and offering `Next beat →` (or `Try a fresh one unaided` when hints were used), `Practice another like this`, or `Change topic`.
