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

**Single continuous teacher presence.** Only one teacher sprite exists on screen at any time, driven by an explicit presence state machine (`idle`, `thinking`, `performing`) and named perches (`home`, `module-socket`). It rests calmly at a permanent Home perch beside the floating composer (showing dismissible global status notices in place without moving), glides smoothly to a module's reserved bottom-left socket while thinking on that module (following the card as the layout moves it), stays at Home when a reply lands (amended 2026-12-13): a new card fades in and settles a short way into its slot, its opening message is already on its note slot, and an anchored note is simply there with a brief glow, with no carried bubble or typing. Persistent active-step and pointed-target highlighting belong to the module card itself so scrolling and re-layout never drift.

**Strict per-module isolation.** Each module (`activity`, `walkthrough`, `reference`, `document`) owns its own stable ID, normalized `frame`, `minimized` state, content state (`work`, `part`, `page`/`zoom`), and anchored teacher notes inside `subject.workspace.modules`. Actions inside one module never hide, reset, or alter another module or the floating teacher's global status.

**Minimize vs. non-destructive close vs. explicit deletion.**
- **Minimize** (`minimized: true`, `open: true`) briefly tucks the module into the bottom-right corner tray while preserving its exact window frame and state for instant one-click restoration.
- **Close** (`open: false`) removes the module from the active desk while preserving it and its state in History for later reopening (Library → History since the 2026-12-14 amendment to [ADR 12](0012-saved-artifacts-and-local-commands.md); the Notebook it replaced is gone).
- **Delete** removes the module permanently only when explicitly chosen in History (Library → History, amended 2026-12-14).

**Modules are the teaching surface; global chat is status-only.**
- **`reference`** modules render structured Markdown + LaTeX sections directly on the workspace for formulas, definitions, and summaries.
- **`document`** modules render an actual registered subject file (including PDF pages and zoom) inside a tile, strictly limited to `subject.sources` and existing host file checks.
- **Global composer replies** report brief status confirmations (or clarifying questions), never walls of teaching content.
- **In-module chat (amended 2026-12-13).** Each module carries a corner chat bubble (`ModuleChat`) backed by a dedicated fast-model streaming lane (`preview_chat` / `teach_chat` / `cancel_chat`) that runs alongside main lesson turns without touching the desk. Learner messages store only what the learner typed (`about` carries any pointed part separately, and module content travels as background `focus`). Chat history persists on `module.chat` and copies into `savedArtifact.chat` when saved. **Change the module instead** escalates a rewrite request to the main teacher lane (`updateModule` with Undo). Older anchored notes remain readable and dismissible.
- **Combined walkthrough + visual card (amended 2026-12-13).** A walkthrough paired with a visual tool or demonstration (`canvas`, `plot`, `ode`, `diagram`) embeds that visual as `companion` inside the single walkthrough card (leading with the explanation steps and syncing slider/spotlights in place) rather than opening two cramped tiles. Finishing a conceptual walkthrough closes the card (**Done**) instead of prompting for a practice problem.

**Amendment (2026-12-13): the desk lays itself out.** Free drag, 8-way resize and snapping are removed. In study use, hand-placed cards left gaps when one closed and the controls competed with the work. The layout is now derived from the open cards on every change (`autoFitFrames`):

- A lone card sits centred. A Beat takes about 76% of the width; wide visuals about 72%.
- When help cards join a `primary` Beat, the Beat moves to about 60% on the left and up to three help cards stack in one column on the right, in the order they arrived. A fourth tucks the oldest help card into the Shelf.
- With no Beat, two cards split the desk in halves and three or more follow the same main-plus-column shape.
- Closing or minimizing a card re-flows the rest so the space stays filled. Neighbours glide to their new slots, and a new card fades in and eases the last short way into its own slot rather than flying in from off-screen.
- Learners keep minimize, close, maximize and restore. Stored frames from older subjects are tidied into this layout when shown.

**Amendment (2026-12-14): Learner-sized splits.** The self-arranging desk gains resize handles on the divider between the primary column (about 60%) and the help/side column (about 38%), and between stacked cards in the side column. A divider is a focusable `role="separator"` with bounds and current value: pointer drag resizes live (coalesced into animation frames without re-rendering cards), arrow keys move it in 2% steps, Home/End jump to the minimum/maximum, and double-click resets that divider to its default. Chosen proportions persist per subject on the optional `workspace.split` field (`main` share plus normalized `sides` shares in stack order) and are reused when a card opens, closes or a Sidecar Detour arrives instead of snapping back to 60/38. A lone card still centres, and Maximize still fills the desk before restoring the learner's split. What did not change: learners still do not freely drag, move or snap individual cards; the desk still arranges itself and re-flows around what is open. Subjects without the field use the existing defaults.

**Amendment (2026-12-13): single close lifecycle, no Shelf or intro banners.** Minimize and the floating bottom-right Shelf tray are removed so Close (recoverable in History — Library → History since the 2026-12-14 amendment to [ADR 12](0012-saved-artifacts-and-local-commands.md) — with `⌘S` for explicit saving into `⌘O`) is the one way to put a card away and never crowds the per-module chat bubble. Overflow and Beat turnover close prior cards into History (preserving state) rather than tucking them to a tray. New cards omit dismissible `mod.intro` banners unless something spilled to History, and ordinary in-module replies append to `module.chat` rather than stacking dismissible `module.notes`.

## Consequences

- Learners can keep a formula sheet, a PDF, a walkthrough, and a multi-step problem side by side for an entire study session without losing any tile when advancing steps.
- `Subject` gains an optional `workspace` field (schema `version: 1` preserved); older subjects migrate lazily on open without losing thread history or evidence.
- Per-module frames are the only per-card layout state, alongside the learner's column and stack proportions on `workspace.split`; the app recomputes frames from both. The earlier split-tree `layout` is no longer produced or reconciled; the schema still accepts it from older subjects and it is dropped on the next save.
- A module update comes with Undo that restores just what the update changed. Whatever a reply adds, updates or points at is opened, restored from the tray and brought to the front, and a different maximized module steps aside, so the learner never has to look for what they asked for.
- Spoiler holds, local-key independence rules ([ADR 8](0008-learner-memory.md)), and subject-file sandboxing ([ADR 4](0004-subject-folders.md)) remain unchanged and apply per module.
