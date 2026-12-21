# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React and TypeScript in a Tauri 2 desktop shell, macOS first. The web interface runs inside the app. A future tablet companion should be able to join the same learning activity; it is not part of this proof.

## Users

Students preparing for an exam, professionals practicing a skill, and people exploring for pleasure. One person can be all three. The first learner already brings notes and practice tests to chat, values being able to ask basic questions privately, and loses momentum switching between explanations and outside tools.

## Product Purpose

Help someone do something tomorrow they needed help with today. A [subject](GLOSSARY.md) is the durable home for that goal. A thread is one way into it, not the boundary of the teacher's memory.

Prentis isn't a general-purpose school app. If a dedicated app does a job better, such as word processing, don't rebuild it: import from it and export to it. Build what helps someone learn with the AI teacher: lessons and practice, the bank, practice exams, study planning and notes ([ADR 14](docs/adr/0014-learning-not-office-tools.md)).

## Positioning

The teacher and learner work on the same object. The learner can point to an event, predict an outcome, test a change, and ask why. The teacher can use that work to decide whether to explain, challenge, or get out of the way. The learner keeps the work even if the model changes or disconnects.

## Product Principles

1. **Ask without penalty.** Answer the question that was asked. Keep the unfinished problem in place. Curiosity and time away are not negative evidence.
2. **Make the learner's reasoning matter.** Pause before a consequential reveal. Two different explanations of the same answer should be able to produce different follow-ups. Allow quiet exploration and direct answers too.
3. **Show what supports a judgment.** Prefer “You found the gap after a hint. Try a new example unaided” to “80% mastered.” Link the attempt, show help received, and allow correction. Keep transfer and retention distinct.
4. **Offer direction without taking control.** Move to one useful next step, say why now and roughly how long it takes, and make every move undoable. When the learner is stuck and the deadline makes other material worth more, set the step aside with a reason and a return date. Allow a shorter route, a different branch, or a break. Use goals, deadlines, explicit preferences and later performance. Describe how this learner learns only in revisable notes backed by what they said or what helped, never a permanent learning-style label.
5. **Respect attention and privacy.** Keep manipulation local. Say plainly what every message carries: the question, the visible work, the subject's included files, the learner's notes, a short summary of the learner's record and their learner profile. Let the learner exclude files, keep any note back from the teacher, and read, edit or remove any profile note. The profile describes how the learner learns, never what they studied. No background observation of typing, cameras, or other apps.

## Starting a subject

Connect a teacher, name a subject and choose a private folder. Open an existing folder to resume on another Mac. Begin in Learn with one open question. The teacher learns the desired outcome, prior experience, useful materials and constraints through conversation. A course code alone never selects the curriculum. As soon as there is enough direction, propose a revisable path and prepare its first activity together. Give the learner one clear action to start, with room to steer.

Each personal subject has one main conversation. Bring the workbench in when there is something to try. Let the teacher propose a change based on the learner’s reasoning or a new constraint. Keep the current activity available while discussing the change. Moving or removing a topic preserves its history. A prior artifact can become useful again without starting another conversation.

## Operating Context

| Moment | What should be obvious |
| --- | --- |
| Open a subject | What am I working toward? Why this suggestion? Where can I see the source or pick another route? |
| Work through a problem | What can I try before the answer appears? How do I ask for help, replay, or submit? |
| Receive feedback | Which step mattered? What was checked, what did the teacher infer, and how can I disagree? |
| Return later | Does the teacher know where I left off and what took help last time? Can I resume my exact draft, try one fresh question first, or start fresh without repeating my history or seeing the solution? |

Keep navigation secondary and collapsible. In personal Learn, fill the viewport with a fixed-viewport Drafting Room desk (no infinite pan/zoom) with the frosted composer bubble floating cleanly at the bottom on top of the surface and the living teacher sprite floating freely over the desk ([ADR 10](docs/adr/0010-tiled-workspace.md)). Every module (`beat`, `steps`, `canvas`, `plot`, `ode`, `quiz`, `cards`, `diagram`, `walkthrough`, `reference` formula/note sheets, and registered `document`/PDF viewers) lives in its own color-coded, single-bordered Drafting Room window card with strictly isolated state. Composable **Beat** modules ([ADR 11](docs/adr/0011-composable-beats-and-symbolic-checking.md)) act as the centerpiece task (~76% solo width) and hold their own explanation, so a new Beat arrives alone with an internal stage rail, live-linked equation anatomy (`formula`: hover or focus a symbol to see what it is), guided `explain` steps that reveal one idea at a time and move the visual with them, lookup/regime `table`, annotated `derivation` (each line's reason in view), a locally checked `phase-line`, `classify`, `spot-error`, `predict`, visual blocks, and paper-first symbolic `checkpoint` blocks (final answer upfront + expandable intermediate milestones, 0ms 3-tier hints, concept traps, analogous walkthroughs, and fresh-numbers variants). Any `formula` or `table` block can be pinned out to the desk as a persistent `reference` card. Asking a question inside a Beat either anchors a note directly to that block/term or shifts the Beat to a 60% primary split while pulling in a temporary 38% Sidecar Detour card (`Done — back to work` restores the centerpiece without losing state). Advancing to a new primary Beat closes the finished Beat cleanly into History (preserving its state) while keeping pinned references and PDFs open. The desk arranges itself: a lone Beat sits centred, help cards stack on the right beside a ~60% Beat, and closing a card re-flows the rest so the space stays filled. Learners can drag or keyboard-adjust the divider between the primary and help columns and between stacked help cards (arrow keys in 2% steps, Home/End for min/max, double-click to reset), and those proportions persist per subject when cards open, close or a Sidecar Detour arrives; they don't freely drag, move or snap individual cards. They can maximize a card or close it non-destructively (recoverable in Library → History until explicitly deleted, or saved with `⌘S` for quick open via `⌘O`). Advancing a step or interacting inside one module never closes, hides, or alters another module. Modules are the teacher's surface for learning content: global composer replies remain brief status confirmations only when no card took them, while questions asked inside a module live in that module's own chat (with optional in-place updates with Undo) rather than piling up dismissible sticky notes on the card. Every module carries its own corner chat bubble for quick clarifying questions: answers stream in from a fast model without changing the desk, the input stays clean (only what the learner typed, with any pointed part shown as a removable label and module content sent in the background), and the chat history saves and reopens with the module. A walkthrough paired with a visual demonstration opens as one combined card rather than splitting the desk in two, and finishing a conceptual walkthrough ends with **Done** to close the card rather than prompting for practice. Use shared typography, spacing, focus and control patterns across tools. Avoid a dashboard of competing actions or a wall of decorative progress indicators.

In the personal study composer bubble, Enter sends the message with the subject context. Shift+Enter adds a line. A message that starts with `/` runs a command instead: local commands (`/open`, `/save`, `/library`, `/notes`, `/back` and others) never contact the teacher, `/exam` opens Practice exams, where the teacher reads only the one file the learner picks ([ADR 17](docs/adr/0017-practice-exams.md)), `/export` writes the subject as plain Markdown into a folder the learner picks ([ADR 14](docs/adr/0014-learning-not-office-tools.md)), `/next` and `/similar` send the same request as their Beat buttons, and an unknown command is never sent (`//` sends a literal slash). Typing `@` names a file or saved item; on send it opens on the desk and the message points at it. Adding a file makes it available to the teacher on each message in this subject, including after reopening. Keep the floating composer bubble minimal with only the file count, model picker, and circular Send/Stop action. Let the learner remove files. Uploading alone starts no turn. When there are files and no question or plan yet, offer to plan a first lesson. Check the available materials before asking the learner for details. Handle large documents automatically and cite original pages. Show the outgoing message immediately and keep progress and Stop reachable during a turn. Keep the single teacher sprite anchored calmly at its Home perch beside the composer (flying out only while thinking on a module; new cards and notes simply appear, with persistent step highlights owned by the card itself). Keep the teacher connected to this subject across messages. Let learners navigate, practice and write while waiting. Preserve their place, work and unsent text when a reply arrives. Escape interrupts and restores the draft. Steer interrupts and sends the original question with the new direction. A learner who just types has shared nothing new. A teacher may change the active example to address the learner’s question. Keep earlier attempts accessible. A path change while learning applies at once and names itself with Undo on that reply in History ([learner memory](docs/adr/0008-learner-memory.md)). After a turn the teacher's bubble on the desk stays empty unless the reply has no card to live on.

In [Drafting Room](docs/superpowers/specs/2026-12-12-drafting-room.md), let the teacher point to a named part of the current drawing. Selecting the reference focuses that part. Choosing a label in the drawing attaches a removable, visible prefix to the next question. Keep that gesture separate from predicting an answer. Redraw repeats the artwork and Replay runs the exercise. Use the M/W book mark on both Paper and Blueprint.

## Help during practice

In personal study, answer the question in the context of the unfinished step. Lead with an interactive step-by-step walkthrough (showing how and why one part at a time, with direct inquiry on any part) rather than a wall-of-text dump or premature drilling. Let the learner request **Walk me through it** at any time without losing their draft, and make calibration explicit (**Explain first** vs **Start with practice**). When seeing a relationship would help, show it in the same reply via an interactive canvas rather than decorative numbered boxes. Keep a quick definition short. Respect requests for a hint, an answer or quiet practice.

Let the learner keep multiple reference sheets, PDFs, walkthroughs, visuals, and exercises tiled side by side until they close them. Preserve each tile's answer, reveal state, page, and place independently. Use what the learner asks inside a tile to anchor an explanation or update that tile in place with Undo. Each exercise tile keeps a fixed, short set of actions:
- the answer field;
- **Hint**, which becomes **Another hint** and stops after three levels (a nudge, then the method, then the setup, never the result);
- **Walk me through it**;
- a quiet **Show step** link;
- **Next exercise**, once the last step is done or shown.

Complete prompt buttons (**Hint**, **Next exercise**, **Try another way**) send immediately while preserving any unsent draft; open-ended buttons (**Adjust this**, **Ask about this part**, **Suggest a change**) open the module chat with a removable label (leaving the input empty) or prepare the composer without prefilling context into learner messages. A dismissal sends nothing and says nothing about understanding. Keep earlier explanations with their replies. A late reply must never take over new work. A searchable **Library** brings the subject's materials together with one search box and the filters **All · Files · Saved · History · Bank**. **Saved** lists what the learner saved with ⌘S (named by them, never renamed by the teacher) and pages they wrote a personal Markdown/LaTeX note on; **History** keeps every insight, walkthrough, drawing and closed card, plus the saved changes made since the subject was opened, including teacher-turn changes; its one-line description reads "Everything you closed, removed or changed. Undo works until you close this subject."; **Bank** entries are findable through the same Library search without being duplicated into Saved. Reopening a saved item opens a fresh practice copy that earns no credit ([ADR 12](docs/adr/0012-saved-artifacts-and-local-commands.md)). Reopening a History entry uses a separate continuation copy and shows a clear **Return to my work** banner that restores the learner's exact step, answer, scroll position and unsent question.

Before a reply is shown, hold back anything that would give away an answer the learner hasn't reached: a number becomes ▢, a walkthrough part is hidden, a demonstration is dropped. **Show anyway** reveals it and counts as seeing the answer. Show whether the active explanation is included in the next message. Leave typed answers out unless the learner chooses to share them. A temporary exercise has its own answers and earns no credit toward independence. See the [Blueprint experience review](docs/trials/adaptive-teaching.md).

## Guided practice

A learner can submit the current step before finishing a problem. In Guided, check each deliberate submission in place without double-confirmation dialogs; exact local key matches confirm and persist immediately without calling the teacher, while mismatches and open reasoning route quietly to a dedicated fast-model checkpoint lane (with no file access) while persisting missed steps until revisited rather than rushing past them for time estimates. Multi-step problems stack completed steps above the active step so prior work stays visible and the teacher can highlight an earlier step when explaining an error. Enter submits an answer, Shift+Enter adds a line. In Independent, use the local key where possible. In Explore, let the learner write and experiment quietly. Use the same gestures in examples and scratch copies. A teacher may offer a cue or invite the next step, or slide the working problem beside a live visual explanation with an Expand / Side by side toggle. Keep the answer editable and let the learner choose when to advance. Handling one error well matters more than completing a worksheet.

When an explanation misses, change how the learner can investigate the idea. A shared slider can link a drawing, a number and an optional prediction. Keep axes stable when comparing quantities. The [guided practice review](docs/trials/guided-practice.md) uses two different questions about one distribution to illustrate this.

## Accessibility & Inclusion

Every essential action needs a keyboard path, visible focus, and an understandable name. Offer text equivalents and move controls for timelines, not just dragging, motion or color. Respect reduced motion. Announce meaningful changes without reading every streaming token aloud. Narrow panes and larger text must not hide the question or submission controls.

## Motivation

Progress belongs to the whole subject. Lead with one useful next action and a connected path through the real topics. Use color, labels and icons to distinguish the suggested step, work in progress and demonstrated independence. Keep the visual language professional and functional. Leave out scenery, currencies and decorative badges.

Use three destinations within a subject: **Learn**, **Progress** and **Library**. The one top bar carries the subject name, these destinations, and a save failure only when saving fails. **Learn** is the working desk. **Progress** is the subject's overview:
- what it's for, with dates and days left;
- the scores or materials that matter for this kind of goal;
- the next exercise;
- what to watch for;
- what to come back to;
- the path;
- and **Topics**, a list opening each topic's history, exercises and artifacts without leaving the place in Learn.

The teacher fills the overview through conversation, one missing item at a time. The learner can edit it directly. A link opens the learner's cross-subject profile. Learn keeps the active session available during review. **Library** collects the subject's files, saved items (formerly Notebook Saved), History and Bank entries under one search box, with section filters **All · Files · Saved · History · Bank**. **History** is a clearly labelled Library section holding closed cards, earlier explanations and the saved changes made since the subject was opened, explained in one line: "Everything you closed, removed or changed. Undo works until you close this subject." Selecting a Bank result reveals that entry in the Bank by id, including a suggestion while a checkpoint is open (suggestions never count as help). Adding to the Bank keeps the entry in the Bank rather than duplicating it into Saved; it is found through the same Library search.

Use the same topic order, suggested exercise and evidence in Map and List. A raised key opens the exercise. Its topic name opens the history. Use depth sparingly for actions, selected navigation and timeline steps. Pair color with a label or symbol. Use Drafting Room throughout Prentis. Start with Blueprint and raised keys. Paper/Blueprint and key height live in Settings (⌘,), not on the screen chrome; let learners switch between Paper and Blueprint or change key height there without leaving their work. Preserve those choices across upgrades.

Separate Files from created work and individual topics so origin stays visible even when an imported note and a generated note share a title. Display files compactly with extension-coded icons across the app and let learners view uploaded files natively inside Library → Files. The file badge in the chat bar is the one way to reach the subject folder and files, where they can add, view or remove them. Let the learner search across Files, Saved, History and Bank, switch section filters without retyping, and cancel an upload without losing their place. ⌘O opens any upload, saved item or card on the desk in the current subject without asking the teacher ("midterm p.7" opens a page). ⌘K lists every command with its shortcut.

The path and the alphabetical topic index open the same topic page. Keep exercises, reusable artifacts, past answers and corrections there. Let the learner replay a checked exercise without seeing the old reasoning first. Changes to a practice copy only persist when explicitly saved as a new artifact.

Label each path step from its evidence: Not checked, With help, Reviewed by teacher, Independent or Parked. Only a clean local key match is independent. Derive skill milestones from the evidence across related topics. An explanation with help can earn recognition while independence still needs a separate demonstration. Never take away progress for missing a day or asking a question.

## Experience Review

For every changed flow, demonstrate it with realistic content in a narrow and a wide desktop window. Review the actual running app, not only component snapshots.

- Walk the happy path and a wrong turn using only the keyboard. Check focus after a hint, resize, cancellation and return. Check contrast, zoom, reduced motion and the text equivalent.
- Exercise relevant empty, loading, offline, error and unsupported states. Show what still works, what was saved, and one safe recovery action. Never silently replace a draft.
- Ask a person to point out the next decision and what the teacher saw. If they cannot, revise the flow even when all tests pass. Record the observation and remaining issues with the change.

## Evidence on Hand

The [first lesson and trial](docs/superpowers/specs/2026-12-11-manywise-poc-design.md) are a design based on the founder's workflow, not measured results. The visual identity, provider eligibility and effectiveness are unproven. Expand beyond this lesson only after testing whether the learner can apply it elsewhere and wants to return.
