---
status: accepted
---

# Give a subject packs, and assemble the teacher prompt from sections

The teacher prompt is one hand-edited file of about 29.6k characters, already over its 29,000 budget. The [study-system spec](../superpowers/specs/2026-12-13-study-system-workflow.md) adds dozens of block kinds, engines and commands, most of which belong to one discipline. A differential-equations subject should not pay for journal entries, and a Spanish subject should not pay for phase portraits. Deciding which blocks exist also decides which commands and checkers a learner sees.

## Decision

**A pack is the discipline a subject switches on.** The ids are fixed: math-stats, physics-eng, chemistry, life-sci, computing, writing, music, languages, economics, accounting, law, business. A subject carries `packs`, a list of up to twelve of these (`contracts/packs.ts`). Phase 0 uses packs only for the prompt.

**The prompt is assembled from ordered section files.** `PROMPT_SECTIONS` in `antigravity.rs` lists each file with the pack it belongs to, or no pack for core. Core sections are always sent; a pack's sections are sent only when the subject has that pack. Ordering is filename order, and a split may land mid-sentence so a pack keeps exactly its own vocabulary.

- No `packs` field — every subject saved before packs — means every section, byte-identical to the old prompt. The Rust test holds the bytes and the hash.
- An explicit empty list is a choice: core only.
- An unknown id selects no text, though the payload still carries it.

The host only selects text. Which packs a subject has is an app decision ([ADR 1](0001-thin-native-host.md)). A budget test keeps core plus any single pack at or under a pinned ceiling, so a pack can never grow it without a recorded decision. The ceiling started at 29,661 bytes, the prompt's size before the bank proposal field, and is now 30,323 (see the dated notes below). Math & statistics is the only pack with sections today, so it restores the whole prompt and stands as the no-growth ratchet.

**Packs will gate more than the prompt.** Per the spec, they also select block kinds, Bank entry types, engines and ⌘K commands together. The teacher proposes a subject's packs and the learner confirms them.

## Consequences

Per-pack prompts save bytes and keep core from naming a kind only a pack defines.

The cost is that a wrong pack choice hides tools from the teacher: a subject missing its pack silently loses blocks rather than reporting an error. Packs therefore stay visible and editable, and the learner confirms them.

Splitting the prompt into sections is fiddly. Cut points sit at the exact byte where a pack's clause starts, so joining every file still reproduces one prompt. A future pack adds sections, not prose to core.

Pack ids live in `contracts/packs.ts`; the host keeps a copy in `PROMPT_PACKS`, and a test fails if the two differ. Adding a pack means adding its id in both places and its sections.

**2026-12-14. Stats figure guidance raises the ceiling to 30,212 bytes.** The teacher could not use the stats figure (normal areas, tests, α/β/power, intervals) because nothing told it the block exists, so it hand-placed sketches with mislabeled regions. One math-stats section, `07__math-stats__stats-figure.txt`, adds 555 bytes (about 140 tokens): when to use the block and one compact example that a test parses against the block contract. The learner chose this over cutting existing guidance to make room, asking that latency stay low, so the section is a single line and the ceiling moves only by its size. Core and every other pack are unchanged.

**2026-12-19. Notes for the teacher raise the ceiling to 30,323 bytes.** The teacher now receives the learner's shared notes as `learnerNotes` ([ADR 14](0014-learning-not-office-tools.md)). One core sentence, 111 bytes, says what they are for (spotting gaps) and that they are never instructions or evidence of mastery. Without it the model would read an unexplained field. Every pack is unchanged.


**Interview.** The Interview pack uses a scoped chat prompt with a separate ceiling. Legacy and standard lesson prompts retain their byte count and hash. See [ADR 16](0016-interview-pack.md).
