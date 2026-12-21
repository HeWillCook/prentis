# Prentis

Prentis keeps a learner’s work and understanding together across conversations about a subject.

## Language

**Subject**:
The long-lived home for a learning goal, its sources, learning path, threads, and evidence. A subject can be a course, a professional skill, or a personal interest.
_Avoid_: Project, workspace

**Thread**:
A conversation within a subject, including the activities attempted along the way. Learn keeps one main thread per personal subject across days and changes of topic. Older threads remain available as history.
_Avoid_: Session, lesson

**Learning path**:
An editable set of competencies and their prerequisite relationships. Multiple next steps can be worthwhile at once.
_Avoid_: Fixed syllabus, checklist

**Pack**:
A discipline or practice workflow a subject switches on, such as Math & statistics, Languages or Interview. A pack selects which prompt sections, block kinds, Bank entry types, engines and commands the subject has; turning it off hides them and deletes nothing. The teacher proposes packs and the learner confirms them.
_Avoid_: Template, track

**Mock interview**:
A timed Practice surface in the Interview pack. One round has Introduction, Live coding, Behavioral and project follow-ups, Candidate questions and Scoring. The learner can choose a built-in problem or paste their own. Its interviewer lane returns free-text clarifications and neutral follow-ups through a guard. Asking for a hint marks the round With help. The score records four rubric judgments with cited work. The first gap becomes an Interview retry. Nothing in a mock writes mastery evidence. See [ADR 16](docs/adr/0016-interview-pack.md).

**Story Bank**:
The Interview pack’s searchable collection of the learner’s STAR and GenAI stories. Stories carry a situation, task, personal actions, a result with evidence, and one or more principles. The learner chooses the principles and targets. A teacher drill sends only the selected story and the learner’s rehearsal answer.

**LeetCode attempt log**:
The Interview pack’s record of work completed on LeetCode. Each attempt keeps the problem title and link, whether it was Unaided or Hinted, whether it was solved, minutes taken, first bug and next retry. A hinted or unsolved attempt adds an Interview retry. A later unaided solve for that problem clears the retry without changing mastery.

**Interview retry**:
A review item pointing to the first unresolved gap from a mock or a LeetCode attempt. It returns from the next day through Review and Today. Missing a day adds no new work. A further miss keeps the original order, and a successful retry closes the item.

**Class contract**:
How this class wants work written: its notation, constant values, rounding, essay frame, citation style and preferred methods. It is convention, not a claim about the learner, so it shapes hints and checks but never progress. It travels with each teacher request as its own bounded field, outside the brief, and is absent for a subject that has none.
_Avoid_: Preferences, style guide

**Competency**:
Something the learner can demonstrate, such as identifying an event order that loses a notification. A topic like “concurrency” may contain several competencies.

**Topic**:
A named part of a subject that groups related exercises, artifacts and past work. The learning path and the Topics list in Progress are two ways to reach it. Different topics can exercise the same competency.

**Activity**:
A particular opportunity to explore, practice, or demonstrate a competency with the teacher.

**Beat**:
A bounded, self-contained 3–8 minute learning module composed of declarative blocks (equation anatomy, linked visuals, classification, error-spotting, predictions, and paper-first checkpoints) that runs locally at zero latency and hands a compact evidence summary back to the teacher for adaptation.
_Avoid_: Course, chapter, static worksheet

**Artifact**:
A reusable piece of learning material, such as a simulation or annotated diagram. The same artifact can support many activities.

**Saved**:
An artifact the learner chose to keep and name with ⌘S. It keeps the definition, never the work done in it, so reopening gives a fresh practice copy. Only the learner saves, renames or removes it. Uploads are always available and are not saved again. Saved items appear in the Saved section of the Library; notes on lesson pages are Notes, not Saved.
_Avoid_: Bookmark, favorite, curated

**Library**:
One searchable destination for everything a subject keeps, with a single search box at the top and a tab for each kind: All · Files · Notes · Bank · Saved · History. `/library` opens it. Bank entries are findable there beside saved items without being duplicated into Saved. Selecting a Bank entry reveals that entry in the Bank, including a suggested entry while a checkpoint is open.
_Avoid_: Notebook, Artifacts, Bank drawer, "Your tools" (each is a section of the Library)

**Note**:
Anything the learner writes or marks for themselves, kept in one Notes list grouped by topic: a highlight (a passage selected in a file, with the page and an optional note) or a note on a lesson page. A highlight takes the topic of the lesson in front of the learner when it is saved and can be moved to another of the subject's topics. Notes are never evidence. The teacher reads them to spot gaps in understanding, except a note the learner keeps back with **Share with teacher**, and none are sent during a sitting, when the list is hidden ([ADR 14](docs/adr/0014-learning-not-office-tools.md)). Selecting text in a file offers Highlight, Add to bank and Ask; to quiz yourself on a line, add it to the bank, which review already serves. `/notes` opens the list.
_Avoid_: Clip, reading note, margin note, personal note, quote, tag (older names; quotes, recall cards and tags became highlights and note text on 2026-12-19)

**History**:
The Library section holding closed cards and earlier explanations, plus the saved changes made since the subject was opened. Undo works until the learner closes the subject and is not persisted across restarts. Closed cards and earlier explanations reopen as continuation copies with a Return to my work banner.
_Avoid_: Log, archive, notebook history

**Bank entry**:
A typed fact a subject keeps — a formula, constant, table, definition or rule — with its source, symbols, when it applies and **My note**, the learner's own line on what to watch for. A kept entry can be **pinned** to stay at the top under Pinned. The edit form shows kind, title, the fact, My note and topic; symbols and when it applies sit under More. In the Library, the one Library search also filters the bank. An entry the learner adds is kept on adding; a teacher or an import may suggest one, which stays a suggestion until the learner keeps it. Only kept entries may be read by a checker, hint, answer key, the exam sheet or the drill. The bank records what the learner keeps; it never records evidence or moves the learning path.
_Avoid_: Flashcard, note, bookmark, working set, unverified (say Pinned and Suggested), "Mistake I made" (say My note)

**Sheet**:
The exam reference the learner builds from kept bank entries under the class's rule, such as one side and handwritten. The learner picks and orders its entries; saving keeps those picks, not new facts, and never records evidence. An entry removed, or no longer kept, drops off with a note.
_Avoid_: Cheat sheet, crib sheet

**Attempt**:
One try at a task, including the learner's work and any help received. Resuming a draft continues the same attempt. Trying again starts a new attempt, but does not undo having seen the solution.

**Checkpoint**:
A moment in an activity when the learner deliberately shares work with the teacher for feedback.

**Evidence**:
A record of what a learner demonstrated about a competency at a checkpoint, including the task and any help received.

**With reference**:
An evidence result where the learner read a kept bank entry during the attempt. It is help, never independence; only entries the exam's reference-parity sheet provides will be exempt.
_Avoid_: Cheating, open book, hint

**Retention**:
An evidence kind: a clean key match on a fresh variant at least seven days after the last keyed success on the same item, with no attempt on that item in between. It is still independence, labelled "Independent again after 7 days", and it is the delayed claim Mastery separates from transfer. A seen answer or a recall prompt with no fresh variant can never write it.
_Avoid_: Revision, repetition, mastery score

**Key dispute**:
The learner's claim that a keyed answer's key is wrong. The learner opens it or withdraws it; while it is open that task's evidence stops counting toward path levels. Only a key the teacher actually changed settles it as corrected, which clears that question's work so it can be answered again under the new key. Every change is undoable from History.
_Avoid_: Complaint, override

**Evidence rollup**:
A per-topic summary of older evidence that derives exactly the path levels and progress the raw records would. Storage does not use it yet; it is the route to keeping history past the 4,000-record cap without changing any derived result.
_Avoid_: Score, aggregate

**Review item**:
Something the learner has practised and will meet again: a Beat checkpoint, served on a fresh variant while one is left and as a recall prompt when none is, or a kept bank entry the drill can serve. It names where it lives, never a copy of the material. Its ladder comes from the last success and its ceiling from the day; **Later** moves when it returns and never what it counts for.
_Avoid_: Flashcard, card, repetition

**Practice card**:
The desk card that serves a day's review items one at a time, from `/review` or the count on Progress. A checkpoint is answered in the Beat's own field and checked by the same local checker, a bank entry as the recall drill, and **Later** puts one off until tomorrow without writing evidence. The learner's own "I had it" writes no evidence either — it holds the item for its current rung — while "I didn't" is a learner-reported miss. Its header is a stage rail, its end one line: what was done, what was right, what was self-marked, and the next day anything comes back. It never messages the teacher.
_Avoid_: Review session, quiz card, flashcard deck

**Item**:
One question the local study system can serve: a stem, key, optional per-distractor reasons and a type tag, pointing at where it lives — a keyed Beat checkpoint and its fresh variants, a kept bank entry as a recall prompt, or an **exam question** whose key the learner kept. Items come only from material the subject already holds; the one teacher-made kind is an exam question, and only through the practice-exam read ([ADR 17](docs/adr/0017-practice-exams.md)). Never from a commercial question bank.
_Avoid_: Question bank, flashcard, problem set

**Practice exam**:
A past or practice paper the learner added to the subject. From `/exam`, the teacher reads only that file and suggests each question with a key. The learner practises it or sits it as an exam, trying each question first and marking it after.
_Avoid_: Mock, test bank, quiz

**Exam question**:
One question from a practice exam: its stem, a key, how the answer is written (a number, an expression or written working), and any statistical table it needs. Its key is **suggested** until the learner keeps or fixes it while marking. Until then no checker reads it, and it is not served in mixed sets or self-built sittings. A kept key counts as seen. Exam questions count in a sitting's score, blind review and miss tags, never as topic evidence.
_Avoid_: Imported item, unverified key (say suggested key)

**Mixed set**:
A Practice card run of 6–10 items drawn from at least three topics (the minimum cannot go below three), interleaved with no topic labels so the learner picks the method first. It prefers due or weak items and fresh variants; a bank item's due preference comes from its drill due date on the review ladder. It sends a confusion between methods to the discrimination log, which keeps the newest 500 records, and refuses to build or record during an active sitting.
_Avoid_: Quiz, worksheet, interleaved deck

**Sitting**:
The strictest practice mode, available only while the subject has an exam date and items (at most 200 items, with an explicit list over the cap refused). Starting one shelves every open card; while it is active the room shows only the sitting surface below the subject bar, and every other surface (desk, composer, chat, sheet, practice card, bank, palette, Today) is unmounted. App-layer functions still refuse help as a second line of defence: only a lookup of an entry on the learner's exam sheet is allowed, bank and sheet changes are frozen, and teacher and chat sends are refused before anything reaches the provider. On submit each answered, judged checkpoint item records ordinary evidence under exam conditions (the ladder, retention and progress treat it as any other evidence, and `retention: true` is set when earned as in review); an item whose checker spec changed or lacks a snapshot is refused as changed with no evidence, and a bank recall item or exam question keeps only its sitting result and writes no evidence; an exam answer is stored unjudged and marked after the sitting, once the learner keeps or fixes its key. A bank item's seen flag is reveal-only, coming only from a previous self-wrong drill. Abandoning keeps all work, marks the sitting incomplete and writes no evidence. Post-sitting stages are blind review, miss tags and the three-question wrapper.
_Avoid_: Mock exam score, proctored test, predicted score

**Discrimination log**:
The local record of method confusions met in mixed sets: which item exposed the confusion, which method was picked and which was right. It never writes evidence or moves the learning path.
_Avoid_: Error score, misconception score

**Miss tag**:
A post-sitting label on one judged miss: the item's closed type tag plus a cause from misread, method choice, slip, timing or content gap. It never changes evidence, a path level or mastery.
_Avoid_: Weakness, diagnosis, error score

**Overview**:
A subject's own page of what it's for: the kind of goal, dates, scores or materials that matter, and what's next. The teacher fills it through conversation, and the learner can edit it.
_Avoid_: Dashboard, settings

**Watch-for note**:
A short note about something the learner tends to trip on, citing the evidence that shows it. It can be resolved or dismissed and never changes evidence.
_Avoid_: Weakness, struggle label

**Slip**:
A named mistake the local checker was confident about, such as a sign flip, a missing + C or an off-by-one. It is recorded on the attempt, never changes a level, and a repeated class may propose a watch-for note the learner keeps or dismisses.
_Avoid_: Error score, weakness

**Today card**:
The one obvious next step when a subject opens with no card open on the desk (no modules, or all closed or minimized), when the last open card closes, or after `/today`: one large primary action naming a verb, the thing and roughly how long, with one plain line of why now. Over open cards it becomes a slim one-line **Today bar** above the desk with the same lead, why-now when it fits, the same **Other options** content in a small popover, and Close; the bar never takes focus on open and never covers cards or moves them more than its own height. Due review leads unless a Beat was interrupted mid-way, when Continue leads; a Beat untouched for more than 2 local days no longer leads over due review and returns as Resume behind Other options, and legacy Beat work with no `touchedAt` timestamp is treated as stale whenever due review waits (otherwise it may still lead). Returned parks keep the three return slots, soonest first; a stale Beat has no `returnBy` return date, so it follows them and says "left <day>" rather than "back"; Ask is the lead itself only when nothing else applies. Everything else — due review when it is not the lead, returned parks and stale Beats, and at most one offer — sits behind **Other options**, along with Ask when it is not the lead. It is derived on every read, writes no evidence and asks no teacher, and never shows during a teacher turn, locked state, the Practice card, or a brand-new subject's calibration. When cards are open it stays above them; Progress also keeps one line. A failed load says so on the card, bar and Progress line with Retry.
_Avoid_: Dashboard, daily plan, agenda

**Session summary** (removed 2026-12-14 at the learner's request):
The line on the Subjects screen after leaving a subject was removed with its wiring and helper; leaving no longer reports what changed in the visit.
_Avoid_: Report, scorecard, recap

**Parked step**:
A step set aside, with a reason and a return date, because the learner was stuck and other material was worth more before the deadline. It appears under Come back to, and **Stay on this** undoes it.
_Avoid_: Skipped, failed

**Learner profile**:
Up to 24 short notes on how this learner learns best, shared across subjects, never what they studied. Each note is something the learner said or something that helped before later unaided success.
_Avoid_: Learning style, personality

**Brief**:
The app's compact summary of the learner's record, sent with each teacher request so the teacher can resume and adapt without the history being retold.
_Avoid_: Memory dump, transcript

**Mastery**:
A revisable judgment about what the learner can do independently, supported by evidence. Applying a skill in an unfamiliar situation (transfer) and showing it again after a delay (retention) are distinct claims.
