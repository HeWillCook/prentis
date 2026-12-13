# Tiled Multi-Module Workspace

Design · December 12, 2026 · [Product](../../../PRODUCT.md) · [Architecture](../../../ARCHITECTURE.md) · [ADR 0010](../../adr/0010-tiled-workspace.md)

## Why

Testing the free-floating 2-card canvas exposed two structural problems:

1. **Coupled state destroys the learner's desk.** `SpatialBoard` only held two slots (`problem` and `response`), and side modules were bound to the active step's exact `focus` hash (`fitsWork`). Advancing from Step 1 to Step 2 immediately hid a reference or demonstration the learner wanted to keep open across all steps, and replaced the teacher bubble.
2. **Learning content leaked into chat or disappeared into drawers.** Asking for Laplace transform formulas first created a hidden `insight` in the Notebook drawer, then dumped formulas into the chat bubble, and only produced a visible module when forced. Asking to see a PDF couldn't place the actual PDF onto the workspace at all.

The workspace should work like a calm tiled window desk, not a chat thread with a single sidecar and not an infinite pan/zoom canvas.

## Goals

1. **Fixed-viewport tiled windows, no free pan/zoom.** Modules appear as tiles in a binary split layout that fills the viewport. The learner can drag tiles to snap (left, right, top, bottom, or swap), resize split dividers, maximize a tile, and close tiles when done. On narrow windows (< 920 px), tiles stack vertically in order.
2. **Complete per-module isolation.** Every module owns its own state (step index, answers, slider values, PDF page and zoom, hints, anchored teacher replies). Interacting with Module A never hides, resets, or alters Module B or the global status.
3. **User controls appearance and removal.** New modules tile into open space rather than replacing existing ones. Modules stay open until the user closes them (`×`). Closing a tile is non-destructive: every created module stays accessible in History / Topics until the user explicitly deletes it from history.
4. **Modules are the teaching surface; global chat is status-only.**
   - New **`reference`** module: Markdown + LaTeX sheets divided into addressable sections (formula tables, identities, summaries, definitions) placed directly on the workspace.
   - New **`document`** module: renders an actual registered subject file (PDF canvas with page nav/zoom, Markdown, CSV, image) right inside a tile, strictly validated against `subject.sources`.
   - Existing interactive modules (`steps`, `canvas`, `plot`, `ode`, `quiz`, `cards`, `diagram`, `walkthrough`) all live as equal, independent tiles.
   - Global composer replies show a brief status line ("Placed Laplace transform formulas", "Opened FormulaSheet.pdf · Page 2", or a brief clarifying question)—never a wall of formulas or lecture prose.
5. **Dynamic, anchored in-module Q&A and in-place edits.** Asking a question inside a module sends that module's isolated state. The teacher sprite glides to the relevant target inside that module, highlights it, and leaves the reply anchored right where it applies—without interfering with inputs or other modules. When asked to change a module, the teacher can update it in place (with Undo).

## Non-goals

- Infinite 2D pan/zoom canvas (explicitly dropped in favor of snappable, resizable tiles).
- Arbitrary filesystem access from model output (`document` modules may only open registered `subject.sources`).
- Weakening spoiler holds, local-key independence rules, or single-use preview/recheck boundaries.

## Design

### 1. Data model (`contracts/studio.ts`)

Add an optional `workspace` field to `Subject` (schema `version: 1`, fully backwards-compatible with existing saved subjects):

- **`WorkspaceModule`** (up to 80 per subject):
  - `id`, `open: boolean`, `title`, `topicId?`, `createdAt`, `origin`, `refs`, `library?`, `sourceIds?`
  - Payload (one of):
    - `kind: 'activity'` — `{ tool: Activity, work: Work }`
    - `kind: 'walkthrough'` — `{ walkthrough: Walkthrough, part: number }`
    - `kind: 'reference'` — `{ sections: { id: string, heading?: string, body: string }[] }` (1–24 sections)
    - `kind: 'document'` — `{ sourceId: string, page: number, zoom: number }`
  - `notes: ModuleNote[]` (up to 16 per module): `{ id, question?, text, spoiler?, target?, mark?, move?, parkId?, createdAt, dismissed? }`
- **`TileNode`** (the only global workspace state):
  - `{ kind: 'leaf', moduleId: string }`
  - `{ kind: 'split', direction: 'row' | 'column', ratio: number, first: TileNode, second: TileNode }` (ratio clamped to `[0.22, 0.78]`)

Pure helpers in `app/workspace.ts` own all tree and module transitions:
- `ensureWorkspace(subject)` migrates legacy subjects cleanly without losing any thread entry or work.
- `insertTile`, `removeTile`, `snapTile(tree, movingId, targetId, zone)`, `resizeSplit(tree, path, ratio)`, `openModule`, `closeModule`, `deleteModule`.
- `updateModuleWork`, `addModuleNote`, `dismissModuleNote`, `applyModuleUpdate` (with Undo snapshot).

### 2. Teacher protocol & prompt (`agent/lesson.ts`, `lesson.txt`, `phase.rs`)

Add four bounded, validated fields to `TeacherReply`:
- `reference`: `{ title, sections: [{ id?, heading?, body }] }` → spawns a `reference` tile on the workspace (and `insight` alone when no other module is emitted also spawns a `reference` tile so requested info is never hidden).
- `document`: `{ sourceId?, file?, page? }` → resolved strictly against registered `subject.sources` (by `id`, exact registered name, or 0-based index); spawns a `document` tile at `page`. Invalid/unregistered targets are dropped.
- `updateModule`: `{ moduleId, title?, tool?, walkthrough?, sections?, appendSections?, page? }` → modifies an existing module in place (preserving its tile slot and unrelated state) with a one-click Undo chip.
- `anchor`: `{ moduleId?, target?, mark?, label? }` → anchors the reply as a `ModuleNote` inside the target module and highlights `target` (step number, reference section number, canvas block/mark, plot/ode parameter, or module header).

In `lesson.txt` (kept under 26,500 chars):
- Tell the teacher explicitly that workspace modules are its teaching surface: place formulas, summaries, and explanations into `reference` (or `walkthrough`/`canvas`), open registered files with `document`, modify modules in place with `updateModule`, and keep global `text` to a brief status confirmation.
- In `antigravity/phase.rs`, add `"Preparing a reference"` for `"reference"` and `"Opening your file"` for `"document"`.

### 3. Tiled UI & dynamic sprite delivery (`ui/TiledWorkspace.tsx`, `ui/ModuleTile.tsx`)

- **Fixed-viewport flex layout:** The tiled workspace sits above a docked bottom global composer + compact status bar (so the composer never covers tile controls at any width).
- **Snapping & resizing:** Each split renders a draggable, keyboard-accessible (`role="separator"`) divider. Dragging a tile header over another tile previews 5 drop zones (`left`, `right`, `top`, `bottom`, `swap`) and snaps on drop.
- **Per-module Q&A & sprite:** Each tile has a compact inline **Ask** button/composer. Replies scoped to a module appear as anchored callouts right next to the targeted step/section/block (or top of the tile when module-wide), with the teacher sprite gliding over to highlight the target and leaving the note there. Dismissing a note or advancing a step never affects any other tile.
- **History & Artifacts:** A **Modules / History** drawer lists every created module (open or closed) with **Open** and explicit **Delete** actions. Artifacts also offers **Open on workspace** for any registered file with zero model calls.

### 4. Preserved invariants

- Spoiler holds apply to every module note, walkthrough, reference, and update against unfinished step keys in the relevant module.
- Evidence recording (`learning` / ADR 0008) stays attached to each activity module's task key; questions and hints never count as failed attempts or independence.
- Registered-file isolation stays enforced in both TypeScript and Rust (`readFile` only serves registered `subject.sources`).
