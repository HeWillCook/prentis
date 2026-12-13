---
status: accepted
---

# Replace the two-card free canvas with an isolated tiled window workspace

Real study use showed two core problems with the two-slot free-floating canvas ([PRODUCT](../../PRODUCT.md)):

1. **Cross-module coupling broke workflow.** Only one problem card and one side card could exist, and the side card was bound to the exact current step (`fitsWork`). Pressing Next on a problem immediately dismissed a reference or visual the learner wanted to keep beside every step.
2. **Learning content leaked into chat or hidden drawers.** Requests for formulas or PDFs had no workspace module kind, so formulas hid in the Notebook drawer or spilled into chat text, and PDFs lived only in the Artifacts tab.

Meanwhile, infinite 2D panning and zooming added spatial overhead without improving focus during study.

## Decision

**Fixed-viewport tiled windows.** Learn renders a binary split tree of resizable, snappable tiles filling the viewport above a docked composer. The learner can snap tiles left, right, top, bottom, or swap them, drag or arrow-key split dividers, maximize a tile, and close tiles (`×`). Below 920 px, open tiles stack vertically in order. No infinite pan/zoom canvas.

**Strict per-module isolation.** Each module (`activity`, `walkthrough`, `reference`, `document`) owns its own stable ID, state (`work`, `part`, `page`/`zoom`), and anchored teacher notes inside `subject.workspace.modules`. The only global workspace state is the open-tile split tree (`subject.workspace.layout`). Actions inside one tile never hide, reset, or alter another tile or the global status.

**Non-destructive close with explicit deletion.** Closing a tile sets `open: false` and collapses its split slot while preserving the module and its state in the subject's history/topics for one-click reopening. A module is removed only when the learner explicitly deletes it from history.

**Modules are the teaching surface; global chat is status-only.**
- **`reference`** modules render structured Markdown + LaTeX sections directly on the workspace for formulas, definitions, and summaries.
- **`document`** modules render an actual registered subject file (including PDF pages and zoom) inside a tile, strictly limited to `subject.sources` and existing host file checks.
- **Global composer replies** report brief status confirmations (or clarifying questions), never walls of teaching content.
- **In-module questions** carry that module's isolated state. Replies anchor directly to the relevant step, section, block, or card inside that module (highlighted by the teacher sprite), or modify that module in place via `updateModule` with Undo.

## Consequences

- Learners can keep a formula sheet, a PDF, a walkthrough, and a multi-step problem side by side for an entire study session without losing any tile when advancing steps.
- `Subject` gains an optional `workspace` field (schema `version: 1` preserved); older subjects migrate lazily on open without losing thread history or evidence.
- Spoiler holds, local-key independence rules ([ADR 8](0008-learner-memory.md)), and subject-file sandboxing ([ADR 4](0004-subject-folders.md)) remain unchanged and apply per module.
