# Adaptive teaching implementation plan

> **For agentic workers:** Use superpowers:executing-plans inline. Work in this checkout without commits or delegation.

**Goal:** Let a learner ask for help, revise an explanation and return to the exact same unfinished exercise.

**Architecture:** Parse a bounded explanation alongside teacher text, bind it locally to its originating exercise and store a separate working copy on each reply. Render it in Learn and project only visible settings into future questions.

**Tech Stack:** TypeScript, Zod, React, SVG, Vitest and the existing Rust Antigravity adapter.

**Spec:** [Teaching alongside an unfinished exercise](../specs/2026-12-12-adaptive-teaching-design.md)

## Global Constraints

One authorized turn per send. No extra provider calls, imported code, hidden answers, automatic grading or background sharing. Keep legacy activities and proposals usable.

## Review Focus

1. A late reply after dismissal must stay in chat.
2. A fresh conversation must see the visible comparison without a private draft.
3. A bad target or mixed reply must not open another exercise.
4. Two curves on a common scale must differ when the sample size changes.
5. Feedback controls must preserve unsent questions and keyboard focus.

---

Paths below are relative to apps/desktop. Run each focused TypeScript test with `pnpm --filter desktop exec vitest run tests/<file>` from the root.

### 1. Bind explanations to the work

- [x] Add tests/adaptive.test.ts for the first three review cases and saved state. Watch the comparison assertion fail.
- [x] Extend src/contracts/studio.ts and src/agent/lesson.ts with a versioned point, demonstrate or compare payload. Preserve text on rejection.
- [x] In src/app/guidance.ts bind at finishLesson, project active help through lessonContext and verify dismissal, editing and restoration. Run adaptive and guidance tests.

### 2. Teach across turns

- [x] Test initial and continued instruction assembly in src-tauri/src/antigravity.rs. Verify the shared guidance is missing initially.
- [x] Reuse the action vocabulary and selection examples from src-tauri/src/lesson.txt on every turn. Preserve file permissions and continuity. Run pnpm test:native.

### 3. Demonstrate and refine

- [x] Add tests/study-flow.test.tsx cases for a comparison, changing approaches, private answers, existing drafts and dismissal. Verify the explanation is missing before implementation.
- [x] Implement common plot coordinates in src/teaching-tools/math.ts and a comparison view using Drafting Room’s Illustration in src/ui/Explanation.tsx. Use MathBench.tsx to target controls and render temporary activities.
- [x] In src/ui/StudyRoom.tsx and src/ui/studio-drafting.css connect history, feedback, focus, preview, narrow layout and keyboard access. Run study-flow and studio tests.
- [x] Check the running interface with synthetic data. Record observations and remaining checks, update product guidance and run pnpm check.

See the [experience review](../../trials/adaptive-teaching.md) for the simulated teacher, screenshots and remaining learner and live checks.
