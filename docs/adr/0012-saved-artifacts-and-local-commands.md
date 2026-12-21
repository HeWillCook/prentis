---
status: accepted
---

# Explicit saving, quick open and local commands

Since [ADR 11](0011-composable-beats-and-symbolic-checking.md), each teacher turn produces a Beat and minimizes the previous one into the tray. The Notebook collected every Beat automatically, and **Pin to desk** and **Keep on desk** were two more ways of keeping things. Learners had no single place to find "the sheet from Tuesday". They had to prompt the teacher to bring back a file or an old artifact, which took a full model turn for something the app could do itself.

## Decision

**Saving is an explicit learner act.** ⌘S, `/save` or **Save** in History copies the focused card's definition into `subject.saved` (at most 150 items) under a name the learner confirms. The copy keeps the tool, walkthrough or reference sections, the topic, and the privacy fields (`refs`, `library`, `sourceIds`). It never keeps work, answers, hints or revealed steps. Teacher replies cannot create, rename or remove saved items: `applyModuleUpdate` only changes the card's `title`, never the saved name. Uploads are not saved again; they are always reachable.

**Names are distinguishable, not unique.** A suggested name is the title and a kind label, such as "Logistic growth · repair beat" or "Trig identities · reference sheet". Only when that name is already taken does it add the topic, then the learner's day ("Dec 13"), then a number. Storage keys on IDs, so the learner can rename freely. Renaming also retitles that item's practice copies, so a reopened card shows the name the learner searches for. The lesson card it was saved from keeps its own title.

**Reopening a saved item gives a practice copy.** Reopening opens a fresh card with `savedId`. If a copy or the original is already on the desk, reopening focuses it; a closed copy with no work in it is brought back rather than duplicated. A practice copy is never the primary Beat: it does not minimize the lesson in progress. It records no evidence, never advances the path, and help asked from it (a walkthrough, demonstration or park) never lands on the lesson's board. Side examples follow the same rule ([ADR 11](0011-composable-beats-and-symbolic-checking.md)). The glossary rule that trying again does not undo having seen a solution still applies to the original attempt.

**The Notebook shows Saved by default; everything else is History.** The Saved view lists saved items and any page the learner wrote a note on, since a note is also an explicit act. History keeps every explanation, activity and closed card, as before, so nothing becomes unrecoverable. When nothing is saved yet, the Notebook opens on History. The earlier automatic `curated` view is gone.

**One list of commands backs ⌘K, ⌘O and `/`.** `app/palette.ts` lists each command with its slash name, shortcut and what it costs:

| Cost | Meaning | Commands |
| --- | --- | --- |
| `local` | Changes the desk or the saved list; sends nothing to the teacher and records no evidence, except the one reference flag a bank lookup read during an open checkpoint records (ADR 8) | `/open` ⌘O, `/save` ⌘S, `/f`, `/rename`, `/notebook`, `/close`, `/back`, `/help` ⌘K, `/settings` ⌘, |
| `teacher` | Sends exactly the same request as the matching Beat button | `/next`, `/similar` |
| `compose` | Only puts text in the message box | `/topic` |

No command sets progress or marks work done. A message that starts with `/` is intercepted at the top of `submit`, before steering, so a command typed during a reply never steers or cancels it; `/back`, `/next` and `/similar` wait until the reply finishes. Escape closes the panel or the suggestion list without interrupting a reply. An unknown or unavailable command is never sent; the note under the message box says why. Start with `//` to send a message that begins with a slash.

`/f [query]` (Find in your bank) is typed in the message box (or reached from ⌘K → Search everything instead) and opens the subject's one Bank module with the query already applied and its results visible. To read an entry beside an answer field, press ⌘K in that field instead, exactly as before; choosing an entry there leaves it as the bank answer card in the thread. Either route during an open checkpoint records the reference for that one checkpoint only ([ADR 8](0008-learner-memory.md)).

**Quick open covers the current subject only.** It lists cards on the desk (including the tray), saved items, uploads and Bank entries, each once. A Bank result opens by entry ID and stays local. Only cards, uploads and saved items can be mentioned with @. Closed cards stay in History. Search is loose word matching on name, kind and topic. "midterm p.7", "midterm page 7" and "midterm :7" open an upload at that page. A bare trailing number counts as a page only when the full text matches no name, so "week 3" still finds "Lecture notes week 3.pdf". Opening is local and makes no teacher request.

**@mentions are visible text.** Choosing an item after `@`, or pressing Shift+Enter in quick open, inserts `@Name` into the message. On send, each mention still present in the text (at most three) is opened on the desk locally, and the first becomes the message's target card through the existing `targetModuleId` path. The teacher receives the same focus that asking inside that card would send, gated by `canShareModule`. Deleting the text removes the mention. This changes no protocol or native host code.

## Consequences

- Common retrieval (reopening a file, a formula sheet or an earlier Beat) takes zero model turns and works offline.
- A saved item can outlive the card it came from: the workspace evicts old closed cards at 80, but `subject.saved` is separate.
- The Notebook no longer surfaces Beats automatically. Learners who never press ⌘S see History, which still holds everything.
- `/hint` and `/fresh` are not commands yet. Beat hint advancing, milestone hints and fresh variants are now pure functions in `app/beat.ts`, used by `BeatView`, so the second path this decision warned about no longer bypasses help recording (amended 2026-12-13). The commands themselves are still to come.
- ⌘K, ⌘O, ⌘S, ⌘⇧A and ⌘, (Control on Windows and Linux; macOS keeps Control+K and Control+O for text editing) are taken from the web view's defaults while a subject is open. They do nothing when another dialog is open. Card commands (save, rename, minimize, close) apply only in Learn, where the card is visible.
- ⌘S routes by focus: inside a formula or table block it adds that block to the bank and pins it in the one Bank module; anywhere else it saves the focused card. ⌘⇧A is the same Add to bank from inside the block (amended 2026-12-14).
- Slash commands work in the main message box only, not in the question bar inside a card.

## Amendments

**2026-12-14. Learner adds are kept.** A learner who adds a formula, table, constant, definition or rule to the Bank has already made the deliberate act of keeping it, so the entry is confirmed on adding and is immediately usable by checkers, hints, answer keys, the exam sheet, the drill and reference lookups. A teacher turn or an import may still only suggest an entry: it stays unverified until the learner keeps it, since model and document output is untrusted data. Editing a kept entry no longer drops it back to unverified; editing a suggestion leaves it a suggestion. Subjects saved before this date migrate learner-added `unverified` entries to `confirmed` on load, leaving teacher and import entries and every other field untouched. The learner can remove any entry from the Bank with Undo in History. Trial feedback: having to confirm an entry the learner had just added made the Bank feel disconnected from `/f`, lookups and the drill, while model suggestions still needed a clear keep step.

**2026-12-14. Notebook and Artifacts are sections of one Library.** At the learner's request the subject chrome was simplified to one top bar carrying **Learn**, **Progress** and **Library** beside the subject name. Topics folded into Progress as a Topics list with each topic's history, exercises and artifacts. Artifacts, Bank and the Notebook became the sections of one searchable Library with section filters All · Files · Saved · History · Bank:

- Artifacts' uploads moved to **Library → Files**, with the native in-app viewer and the chat-bar file badge opening the subject folder and its files. The separate top-bar Subject folder button was removed.
- The Notebook's Saved view moved unchanged to **Library → Saved**: saved items (open as a fresh practice copy, rename, remove with confirm) and pages with the learner's own note.
- The Notebook's History view and the room's saved-change chips moved to **Library → History**, labelled "Everything you closed, removed or changed. Undo works until you close this subject." Teacher-turn saved changes go through the same log as other saved changes, and Undo in the chat chip and Undo in History are one operation, removing the change from both. Undo is not persisted across restarts. Closed cards still reopen as continuation copies with **Return to my work**.
- The Bank moved to **Library → Bank** and is searched by the same top search box beside files, saved items and History. Selecting a Bank result reveals that entry in the Bank by id, including a suggestion while a checkpoint is open (suggestions never count as help). Adding to the bank keeps the entry in the Bank; it is not copied into Saved. Keeping or editing a Bank entry does not save the card to the Notebook.
- Paper/Blueprint, key height and Subject settings moved into Settings (⌘,). The icons and paper-stock buttons left the screen chrome. The top bar shows a save status only when saving fails, with Retry save.

What did not change: ⌘S, `/save` and the Save action create an explicit saved item after the learner confirms its name; a saved item keeps the definition and never the work, answers, hints or revealed steps; the 150-item cap remains; reopening a saved item is a practice copy that earns no credit; History keeps every closed card, explanation and the saved changes made since the subject was opened (Undo until the subject closes), and `/notebook` still works (it now opens Library → Saved). The command list in `app/palette.ts` is unchanged apart from the command's title. The last-session line on the Subjects screen was also removed at the learner's request (2026-12-14).
