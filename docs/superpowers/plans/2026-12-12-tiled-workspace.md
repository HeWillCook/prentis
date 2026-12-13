# Tiled Multi-Module Workspace Implementation Plan

**Spec:** [2026-12-12-tiled-workspace-design.md](../specs/2026-12-12-tiled-workspace-design.md)

## Tasks

- [x] **1. Contracts & pure workspace engine.**
  - Add `referenceSection`, `moduleNote`, `workspaceModule`, `tileNode`, and `workspace` schemas to `contracts/studio.ts` (optional on `Subject`, version 1 preserved).
  - Add `app/workspace.ts`: pure binary split-tree operations (`insertTile`, `removeTile`, `snapTile`, `resizeSplit`, `leafIds`), module lifecycle (`ensureWorkspace`, `addModule`, `openModule`, `closeModule`, `deleteModule`, `updateModuleWork`, `addModuleNote`, `dismissModuleNote`, `applyModuleUpdate`), and target extraction for reference/document/walkthrough/activity modules.
  - Write thorough unit tests in `tests/workspace.test.ts` (isolation across modules, snap/split/resize invariants, non-destructive close vs explicit delete, legacy subject migration).
- [x] **2. Teacher protocol, spoiler holds, host phases & prompt.**
  - Extend `TeacherReply` and `parseLesson` (`agent/lesson.ts`) to parse and bound `reference`, `document`, `updateModule`, and `anchor`.
  - Extend `holdBackSpoilers` (`app/spoilers.ts`) so module-targeted replies, reference sections, and `updateModule` payloads are spoiler-checked against unfinished keys.
  - Extend `lessonContext` and `finishTurn` (or `applyWorkspaceTurn` in `app/workspaceTurn.ts`) to carry `openModules`, `targetModule`, and registered file list, and apply new modules, in-place `updateModule` (with Undo), and anchored `ModuleNote`s without disturbing other modules.
  - Update `apps/desktop/src-tauri/src/lesson.txt` (< 26,500 chars) and `apps/desktop/src-tauri/src/antigravity/phase.rs` (`Preparing a reference`, `Opening your file`).
  - Unit tests in TS and Rust.
- [x] **3. Tiled workspace UI & new module views.**
  - Add `ui/ReferenceView.tsx` (Markdown + LaTeX sections with per-section anchor targets, highlights, and anchored notes).
  - Add `ui/DocumentTile.tsx` (embedded `FileViewer` / PDF viewer with isolated page & zoom state inside a tile).
  - Add `ui/ModuleTile.tsx` (tile chrome, drag-to-snap source/target drop zones, maximize, close, inline per-module Ask bar, anchored notes + sprite target hooks).
  - Add `ui/TiledWorkspace.tsx` (binary split tree renderer, draggable & keyboard-accessible split sashes, responsive narrow stacking, teacher sprite glide/highlight + `assemble()` on new tiles).
  - Styles in `ui/whiteboard.css`.
- [x] **4. Wire `StudyRoom`, History/Artifacts reopen & delete, and status-only global chat.**
  - Replace `SpatialBoard` usage in `StudyRoom.tsx` with `TiledWorkspace` backed by `subject.workspace`.
  - Dock the global composer cleanly below the workspace with a compact status bar for global replies.
  - Wire per-module actions (Check step, Hint, Walk me through it, Ask about this module) directly to that module's isolated `work` and `notes`—advancing a step never hides or resets any other tile.
  - Add **Open on workspace** in Artifacts and a **Modules** list in Notebook/History with **Open** and explicit **Delete from history**.
- [x] **5. Docs, ADR 0010, and full verification.**
  - Update `PRODUCT.md` and write `docs/adr/0010-tiled-workspace.md`.
  - Update/add integration tests (`tests/workspace.test.ts`, `tests/arrival.test.tsx`, `tests/study-flow.test.tsx`, `tests/whiteboard.test.tsx`).
  - Run `tsc --noEmit`, `check-boundaries.mjs`, full `vitest run`, and `cargo test`.
