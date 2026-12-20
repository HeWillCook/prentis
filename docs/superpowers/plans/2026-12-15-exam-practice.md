# Phase 3–4 · Exam practice, reading and writing

[Study system roadmap](../specs/2026-12-13-study-system-workflow.md#sequencing) · [Trial decision](../../trials/2026-12-14-trial-gate.md) · [Practice rules](../../adr/0007-guided-practice.md)

The December 14 trial cleared the way for Phase 3. It did not establish a learning or retention outcome. This is local development work pending learner review.

## Current round

Phase 4 adds reading tools. Notes are the learner's highlights and lesson notes; the teacher reads them to spot gaps unless the learner keeps one back. The writing desk was removed on December 19 because a dedicated editor does that job better ([ADR 14](../../adr/0014-learning-not-office-tools.md)). Use the commands below or the Library's **Notes** tab.

| Feature | What to try | What should happen |
| --- | --- | --- |
| Notes | Select text in a file (text or PDF page text) and choose Highlight; the note field opens under the page. Or open `/notes`, or Library → Notes. | The bar offers Highlight, Add to bank and Ask. Highlights and lesson notes share one list, grouped by topic with a Topic filter. A new highlight takes the current lesson's topic. Export notes copies or downloads Markdown and follows the filter. Older quotes, recall cards and tags open as highlights, tags moved into the note. |
| Simpler bank | Library → Bank → Manage entries, then use the Library search; Edit an entry. | One search box drives the list, which isn't shown twice. Groups read Suggested and Pinned. The learner's line reads My note. The form shows kind, title, fact, My note and topic, with symbols and when it applies under More. |
| Notes for the teacher | Open Notes and untick **Share with teacher** on one note, then ask the teacher something. | The list says the teacher reads notes. The outgoing message shows `learnerNotes` with the shared notes and without the kept-back one. Nothing is sent during a sitting. |
| Faded example | Open a Beat walkthrough and choose Practise with fewer steps. | The last step hides first, your attempt can be compared with it, and a single-step walkthrough has nothing to fade. |
| Mixed practice retry | Miss a mixed practice item, then choose another method and edit the answer. | The answer stays editable, a retry adds no extra attempt to totals, and a wrong method is logged. |

## Phase 3 exam practice

Start in **Progress** or use the commands below. All three work locally.

| Feature | What to try | What should happen |
| --- | --- | --- |
| Mixed practice | Use `/mix 8` and choose a method before answering. | The set mixes at least three topics. A wrong method goes into the confusion log. Showing the answer earns no credit. |
| Exam sitting | Set the exam date in Subject settings. Use `/sit`, choose the question count and optionally set a time limit. | Starting shelves the desk and hides help. The clock starts hidden. Show it to see time tick. Only permitted sheet entries are available. |
| Finish or leave | Flag an answer, then submit or abandon. | Submit checks eligible answers. Abandon keeps work without recording evidence. Starting another sitting warns before replacing the last run. |
| Blind review | Use `/blind` after submitting. Retry a flagged question, save, then compare. | The key stays hidden until comparison. Tag misses and choose what to change next time. The original answers and evidence stay intact. |

## Review in the visual check

The dev-only **Prentis visual check** subject holds one card that walks through each change still waiting on a person. Each check names what changed, why it helps, when you'd use it, what to try and what right looks like. A live example with invented data sits under each check. Some checks also have a button that opens the real tool in the check subject.

- Rate with **1** Works, **2** Needs work, **3** Broken or **4** Can't test. **←** and **→** move between checks. Works moves to the next unrated check; the other ratings focus the note.
- Each check has a revision. Bumping `rev` in [the content file](../../../apps/desktop/review/visual-check.json) after a fix brings that check back as a retest and shows the earlier verdict. Every other rating stays. A new top-level `version` wipes all notes.
- Examples keep their state while you move between checks, until **Reset example**.
- Each example lists `targets`, the visible words its steps name. A test renders every example and fails if one is missing.
- `pnpm review:notes` prints flagged checks first with your notes, then retests, unrated and working ones.

The December 17 run (`bench-1`) passed all nine checks: both trial 6 fixes, the four writing checks, draft versions, clip notes and the runner itself. The December 18 run (`bench-2`) passed all three: the permitted exam sheet during a sitting, reading notes export and writing export. The December 19 run (`bench-3`) passed all four slice 1 checks: the three-button selection bar, the single Notes list, the Library tabs and the renamed commands. The next run (`bench-4`) checks the Writing removal, the Share with teacher toggle, what the outgoing message carries, and slice 3 (the simpler Bank).

## Remaining work

1. `bench-4` was reviewed on December 20: 5 Works, no save, exposure or evidence issues. `teacher-uses-notes` is Can't test because no teacher provider had usage left. Leave it open and retest once Claude Code or Codex is connected (the harness and model-picker branch `t3/harness-model-picker`). Simplification slice 2 (several essays per subject) was replaced by removing Writing ([ADR 14](../../adr/0014-learning-not-office-tools.md)). Slice 3 (a shorter Bank form, Pinned, Suggested, My note, one search in the Library) shipped in `bench-4`.
2. Phase 4 gaps. Notes take a note and a topic (`annotateReaderClip`) and reach the teacher as `learnerNotes` (ADR 14). `acceptProfileText` rejects text that repeats a highlight, a note or a stored draft. Export (CO5) covers notes as Markdown (Anki export was cut with recall cards on December 19); Whole-subject Markdown export shipped on December 20 (`/export`, ADR 14); PDF export is not started. Writing, its coach, versions and export were removed on December 19. Still open: publishing notes in folder views beyond the full `Study.json` snapshot.
3. Practice-test import shipped on December 20 ([ADR 17](../../adr/0017-practice-exams.md)): `/exam`, the teacher reads one file on its own lane, keys stay suggested until the learner keeps or fixes them while marking, and the result is a sitting score only, in `bench-5`. Markdown export of a whole subject followed the same day (`/export`), and `bench-6` adds its two checks to the five from `bench-5`. Still unprioritised: the sitting ledger, coverage and planning tools, and mapping exam questions to topic evidence.
4. Phase 5 expands discipline packs. Phase 6 requires separate architecture decisions for features such as code execution and lecture capture.
