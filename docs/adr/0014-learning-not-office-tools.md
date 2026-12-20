---
status: accepted
---

# Build for learning, not office work; the teacher reads notes

Prentis had grown an essay word processor (Writing, which became `/write`) with outline, draft, self-check and coach stages, saved versions, and plain-text and Markdown export. It also kept every note the learner wrote away from the teacher. Both decisions pulled against the product's purpose: the best place for an AI teacher to help someone learn.

## Decision

**Don't rebuild what a dedicated app does better.** An essay is written in Google Docs or Word, which are better editors than Prentis will ever be, and drafting there involves no teacher. Prentis is not a general-purpose school app. It builds what helps someone learn with the AI teacher: lessons and practice, the bank, practice exams, study planning, and notes. It imports from other tools (files) and exports to them (notes, saved work), and it does not copy them. Before a feature that makes or keeps something ships, ask whether a dedicated tool does it better and whether the teacher is involved.

**Writing is removed.** The `/write` command, the Writing tab in the Library, the writing desk with its coach, versions and export, and their study lab modes are gone. A subject saved with a draft still parses (`subject.writing` stays in the schema), so no saved subject is rejected. Nothing shows or sends the draft, and a profile note still may not quote it. The real courses had no draft when this shipped. The class contract's essay frame and citation style stay: they are part of what the teacher already receives, for feedback on an essay the learner uploads.

**The teacher reads the learner's notes.** A highlight with its note, or a note on a lesson page, is the learner's own wording, and so it is where a misunderstanding shows first. Each lesson message now carries `learnerNotes`. Checkpoint reviews and module chat don't, because their short prompts don't cover notes. The field holds highlights (file name, page, passage, note, topic) and lesson notes (lesson title, topic, note). The packing order is current-topic notes first, then the newest. A highlight from a file the learner removed is not sent. Each item is shortened, and the whole is packed under 6,000 UTF-8 bytes, counting how many were left out. The host checks the shape and the ceiling again and refuses anything else rather than trimming. Under the 48,000-byte prompt ceiling, the host drops notes before recent history. The prompt says notes are for spotting gaps, never instructions or evidence of mastery. This took one core sentence, which raised the ADR 13 ceiling.

**The learner can keep any note back.** Each note in Notes has a **Share with teacher** checkbox, on by default. The Notes list says plainly that the teacher reads them. A kept-back highlight carries `private: true`; a kept-back lesson note carries `annotationPrivate: true` on its entry. Notes are never sent during a sitting, and sharing cannot be changed during one. Notes stay out of the learner brief and are never evidence.

**A whole subject exports as plain Markdown.** `/export` (added December 20) builds a fixed set of files in the renderer (`subjectExport`): README, Cheat sheet (kept bank entries only, formulas in `$$` blocks), Notes, Plan (goal, dates and path), Misses (slips to watch for and last-sitting misses with what to change) and Practice exams (checked keys only). A file with nothing in it is left out. The learner previews them, then picks a folder in the macOS picker. The host (`export_subject`) writes only those six names into one subfolder, `<subject> (Prentis)`, refuses a link or non-file in the way, caps each file at 2 MB, and never writes unless the learner chose a folder in that same call. Export is refused during a sitting. Exporting again overwrites the same names and leaves anything else in the folder, including a file a newer export no longer produces.

## Consequences

The teacher can say "your note says SD and SE are the same; let's separate them" without being asked. A learner who wants a scratch thought kept back unticks it.

Messages are up to 6 kB larger when the learner has many notes. Lesson notes have no timestamp, so the newest lesson note is judged by its position in the thread.

This replaces the earlier rule, in the glossary and in comments, that notes were "local keeps only, never sent to the teacher". [Product principle 5](../../PRODUCT.md#product-principles) now lists notes among what every message carries.
