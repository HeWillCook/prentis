---
status: accepted
---

# Replace the two-card free canvas with an isolated tiled window workspace

Real study use showed two core problems with the two-slot free-floating canvas ([PRODUCT](../../PRODUCT.md)):

1. **Cross-module coupling broke workflow.** Only one problem card and one side card could exist, and the side card was bound to the exact current step (`fitsWork`). Pressing Next on a problem immediately dismissed a reference or visual the learner wanted to keep beside every step.
2. **Learning content leaked into chat or hidden drawers.** Requests for formulas or PDFs had no workspace module kind, so formulas hid in the Notebook drawer or spilled into chat text, and PDFs lived only in the Artifacts tab.

Meanwhile, infinite 2D panning and zooming added spatial overhead without improving focus during study.

## Decision

**Fixed-viewport Drafting Room window workspace.** Learn preserves the Drafting Room visual surface (crisp blueprint/paper drafting grid, compact single-bordered cards, a single continuous teacher sprite, and the floating frosted composer bubble layered over the bottom) within a fixed viewport (no infinite 2D pan/zoom). Each open module has its own normalized viewport frame (`x`, `y`, `w`, `h`): the app lays every open card out itself (see the amendment below), and learners tuck cards into a bottom-right corner Shelf tray for one-click recall without closing. Below 900 px, open modules stack vertically in order.

**Single continuous teacher presence.** Only one teacher sprite exists on screen at any time, driven by an explicit presence state machine (`idle`, `thinking`, `performing`) and named perches (`home`, `module-socket`). It rests calmly at a permanent Home perch beside the floating composer (showing dismissible global status notices in place without moving), glides smoothly to a module's reserved bottom-left socket while thinking on that module (following the card 1:1 as the layout moves it), performs brief interruptible gestures to assemble newly arrived modules or point at anchored notes without cloning itself, and leaves persistent active-step and pointed-target highlighting to the module card itself so scrolling and re-layout never drift. A new module's opening message types out line by line in a bubble the sprite carries while the card settles in, pauses, and is set down on the module's note slot (measured at set-down, so auto-fit re-tiling never misplaces it). From then on it belongs to the module and never returns to the sprite. Anchored notes type out in place at the same readable pace.

**Strict per-module isolation.** Each module (`activity`, `walkthrough`, `reference`, `document`) owns its own stable ID, normalized `frame`, `minimized` state, content state (`work`, `part`, `page`/`zoom`), and anchored teacher notes inside `subject.workspace.modules`. Actions inside one module never hide, reset, or alter another module or the floating teacher's global status.

**Minimize vs. non-destructive close vs. explicit deletion.**
- **Minimize** (`minimized: true`, `open: true`) briefly tucks the module into the bottom-right corner tray while preserving its exact window frame and state for instant one-click restoration.
- **Close** (`open: false`) removes the module from the active desk while preserving it and its state in History/Notebook for later reopening.
- **Delete** removes the module permanently only when explicitly chosen in History/Notebook.

**Modules are the teaching surface; global chat is status-only.**
- **`reference`** modules render structured Markdown + LaTeX sections directly on the workspace for formulas, definitions, and summaries.
- **`document`** modules render an actual registered subject file (including PDF pages and zoom) inside a tile, strictly limited to `subject.sources` and existing host file checks.
- **Global composer replies** report brief status confirmations (or clarifying questions), never walls of teaching content.
- **In-module questions** carry that module's isolated state. Replies anchor directly to the relevant step, section, block, or card inside that module (highlighted by the teacher sprite), or modify that module in place via `updateModule` with Undo.

**Amendment (2026-12-13): the desk lays itself out.** Free drag, 8-way resize and snapping are removed. In study use, hand-placed cards left gaps when one closed and the controls competed with the work. The layout is now derived from the open cards on every change (`autoFitFrames`):

- A lone card sits centred. A Beat takes about 76% of the width; wide visuals about 72%.
- When help cards join a `primary` Beat, the Beat moves to about 60% on the left and up to three help cards stack in one column on the right, in the order they arrived. A fourth tucks the oldest help card into the Shelf.
- With no Beat, two cards split the desk in halves and three or more follow the same main-plus-column shape.
- Closing or minimizing a card re-flows the rest so the space stays filled. Neighbours glide to their new slots, and a new card fades in and eases the last short way into its own slot rather than flying in from off-screen.
- Learners keep minimize, close, maximize and restore. Stored frames from older subjects are tidied into this layout when shown.

## Consequences

- Learners can keep a formula sheet, a PDF, a walkthrough, and a multi-step problem side by side for an entire study session without losing any tile when advancing steps.
- `Subject` gains an optional `workspace` field (schema `version: 1` preserved); older subjects migrate lazily on open without losing thread history or evidence.
- Per-module frames are the only layout state, and the app recomputes them. The earlier split-tree `layout` is no longer produced or reconciled; the schema still accepts it from older subjects and it is dropped on the next save.
- A module update comes with Undo that restores just what the update changed. Whatever a reply adds, updates or points at is opened, restored from the tray and brought to the front, and a different maximized module steps aside, so the learner never has to look for what they asked for.
- Spoiler holds, local-key independence rules ([ADR 8](0008-learner-memory.md)), and subject-file sandboxing ([ADR 4](0004-subject-folders.md)) remain unchanged and apply per module.
