# Teacher prompt sections

The teacher prompt is assembled at compile time from these files by
`PROMPT_SECTIONS` in `../antigravity.rs`.

- `NN__core__label.txt` — sent to every subject.
- `NN__math-stats__label.txt` — sent only to a subject with the `math-stats` pack.

## Order is the prompt

Files are listed in filename order, so the number prefix is the only ordering
lever. With the packs field absent, every section is sent, so the concatenation
is the whole prompt (30,323 bytes, sha256 `768a2abb…`). The Rust test
`no_packs_assembles_todays_whole_prompt_byte_for_byte` holds the bytes and the
hash; `tests/prompt-budget.test.ts` holds the same length from the TypeScript
side. A pinned byte count moves only alongside a reviewed prompt change, in the
same commit, never to make a red test green: edit the prompt, then re-pin the
bytes and hash the review approved.

## Splits can land mid-sentence

A pack's vocabulary is moved out of a core sentence by cutting the file at the
exact byte where the pack's clause starts, so a joined prompt is unchanged. That
is why some files here begin or end mid-sentence, with a leading space or no
trailing newline. Keep the cut points: they are what keeps core from naming a
kind only a pack defines, while every full prompt stays identical.

## The Interview pack

`interview/interviewer.txt` runs a practice interview ([ADR 18](../../../../../docs/adr/0018-conversational-interview.md)).
`interview/interview.txt` holds the pack's two one-word lanes: the Story Bank
follow-up and the pack suggestion. Neither is part of the pinned lesson prompt.
