# From lesson turns to a study system

*Accepted 2026-12-13. Its six working assumptions are decisions. Screen sketches: [study-system sketches](../../research/2026-12-13-study-system-sketches.html). Implementation status, actual phase order and acceptance checks: [exam practice plan (2026-12-15)](../plans/2026-12-15-exam-practice.md).*

*This spec shows how the [feature survey](../../research/2026-12-13-learning-tools-feature-survey.md) would change Prentis's basic workflow. It also shows how the 266 features the learner [kept](../../research/2026-12-13-kept-features.md) fit into the app without making the interface heavier. Feature IDs (X1, CO1, TP2…) refer to the survey. The baseline is `main` at `6fd83ce`, which includes ADR 12 (saved items and local commands) and the current Blueprint desk. Where this conflicts with an accepted decision, the conflict is listed in [Conflicts](#conflicts) and left unresolved.*

> **Working assumptions, accepted as decisions on 2026-12-13.** The six questions in [Decisions taken](#decisions-taken) were answered as below. Change any of them and the sections they touch change with it.
>
> 1. Opening a bank entry during an attempt counts as help, shown as "with reference". Entries on the exam's parity sheet are exempt.
> 2. On a formula or table block, ⌘S and the block's button both mean **Add to bank**, which pins the entry in the one Bank module.
> 3. The retention label is **Independent again after 7 days**.
> 4. A Sitting is the only state that locks the desk.
> 5. The teacher proposes a subject's packs and the learner confirms them.
> 6. Phases 1 and 2 ship together, so the bank has something to feed it.

## The change in one paragraph

Today, Prentis is a **teacher-turn engine**. Almost every new piece of learning starts when the learner asks and the teacher spends 15–90 seconds composing a Beat. Once the Beat is finished it goes into History. The survey's features move the centre of gravity to a **local study system the learner drives**. The teacher stops being on the critical path of every activity and becomes the *author and coach* of durable objects:

- formula bank entries
- question items with keys and fresh variants
- the class contract
- explanations of misses

The app then reuses those objects hundreds of times at 0 ms, offline, without spending a model turn. The test of success: **a 30-minute study session involves at most two teacher turns, and the learner never waits for the model to find, review or practise something the app already has.**

- **Learner-visible outcome:** opening a subject tells you what to do within ten seconds. Everything you learned this week is one keystroke away, and it comes back before you forget it.
- **Failure to prevent:** feature sprawl that turns the desk into a dashboard of competing actions, or a local loop that quietly counts as independence when it isn't.

<a id="experience-architecture"></a>
## Experience architecture: 266 features, the same app

The learner kept 266 of 274 features and asked how they fit without the app becoming bloated. The short answer: **most features are not surfaces.** A feature is something the app *does*. A surface is something the learner has to *look at and choose*. Bloat comes from surfaces. This section sets a surface budget, gives every kept feature one primary home, and defines the only four ways a feature can reach the learner.

### What the screen has today

From the current Blueprint desk, top to bottom:

| Element | Contents |
| --- | --- |
| Top bar | Prentis · ← Subjects · subject name · "Saved to folder" — right: Subject folder · Notebook · Paper/Blueprint · layers |
| Tab row | Progress · Learn · Topics · Artifacts — right: History · mode (Guided) · panel toggle |
| Desk | One centred card at a time (a Beat) with icon, title, chat, save, maximize, close in its header and a stage rail inside |
| Bottom centre | Sprite · composer pill with three controls (file count, model, Send) |
| Bottom right | Shelf tray of minimized cards |

> **Amended 2026-12-14:** the top bar now carries the subject name and **Learn · Progress · Library**, with save status only on failure. Topics is a section of Progress; Artifacts, Notebook and Bank are sections of Library; the files button at the bottom of the chat opens the subject folder; Paper/Blueprint, key height and Subject settings live in Settings (⌘,). See the 2026-12-14 amendment below, [PRODUCT](../../../PRODUCT.md) and the [ADR 12 amendment](../../adr/0012-saved-artifacts-and-local-commands.md). The table above records the original proposal.

### The surface budget

The budget is a promise about what the learner sees. Every phase is checked against it.

| Element | After all 266 features |
| --- | --- |
| Top bar | **Unchanged.** One menu item, *Subject settings*, goes into an existing menu (decided in phase 1), never a new button |
| Tab row | **Unchanged.** Still four destinations, History and the mode select. The mode select gains **Sitting** only while the subject has an exam date and items |
| Composer pill | **Unchanged.** Still three controls. Lookup-shaped messages are answered locally (CO1); the placeholder names the subject's likely asks |
| Sprite | **Unchanged.** It rests during a Sitting |
| Shelf | **Unchanged** |
| Card header | **Unchanged** on every card kind: icon, title, chat, save, maximize, close |
| Formula and table blocks | **Pin to desk** becomes **Add to bank**. It pins the entry in the one Bank module |
| Text selection | **New, appears only on selection:** one popover with four actions, *Highlight · Add to bank · Card · Ask*, plus a "More" overflow for pack actions |
| Primary cards | **Five new kinds**, all the same frame as a Beat (see below) |
| Settings | **New, one card**, opened with ⌘, or from ⌘K |

Nothing is added to the always-visible chrome. The new things a learner meets are five card kinds that look like a Beat, one popover that exists only while text is selected, and one settings card.

<a id="features-are-not-surfaces"></a>
### Every feature gets one primary home

Each kept feature has one **primary home**: the place a learner first meets it. Some also appear elsewhere (Today's plan also shows as a line on Progress, and a highlight made in the Reader card is also a selection action), but the primary home decides who owns the feature and what it may add.

| # | Slot | Count | Examples | What the learner sees |
| --- | --- | --- | --- | --- |
| 1 | Inside a Beat (the teacher composes it) | 109 | Pretest gate (X8), faded ladder (X9), regression explorer (MA10), "which test?" tree (MA22), paradigm drill (LA4) | A block inside a Beat, only when the topic needs it |
| 2 | Invisible behaviour | 35 | Units and sig figs (X4), honest typo forgiveness (CO14), line-by-line checker (MA13), anti-crutch chat (LX17) | Better feedback; no control |
| 3 | Artifacts → Bank and Items | 26 | Formula bank (X1), constants (PH4), quote bank (HU2), grammar tables (LA7), parity sheet (TP11) | A section in a destination that already exists |
| 4 | A primary card | 27 | Today (X16), review (X2), mixed set (X7), Sitting (TP1), draft (X15), reader (X12, LA1) | One of six card kinds |
| 5 | An action on a card or selection | 19 | Notes to cards (CO16), derivation on demand (MA24), sentence mining (LA2) | The selection popover, the card chat, or the card's own menu |
| 6 | A line on Progress | 13 | Backward plan (TP8), watch-for drafts (X3), coverage map (TP9), weekly review (LX22) | A line inside one of Progress's existing sections |
| 7 | ⌘K only | 16 | Search (CO2), cheat-sheet builder (MA4), stats calculators (MA7), focus timer (LX8) | Nothing until asked for |
| 8 | Settings card | 8 | Class contract (X5), accessibility (LX1, LX4, LX5, LX7), two-button review (CO15) | One card |
| 9 | Import or export | 13 | Syllabus import (CO8), Anki import (LS3), practice-test PDF (TP16), export (CO5) | The existing file drop, plus ⌘K `/export` |

**205 of 266 features (slots 1, 2, 3, 5 and 7) add no always-visible control.** The other 61 land in places the learner already visits: a card on the desk, a line on Progress, a section of Settings, the file drop.

### The four ways a feature reaches the learner

A feature may appear in only these ways. Anything that needs a fifth way is redesigned or cut.

1. **The teacher puts it in a Beat.** The 109 block kinds are vocabulary for the teacher, not a menu for the learner. A learner in Diff Eq never sees a journal-entry block because the teacher never composes one there.
2. **⌘K, scoped to the subject's packs.** The palette lists only commands from the subject's packs and the core. ISYE 3770's palette has `/calc` and `/sheet`; it doesn't have `/conjugate`.
3. **A one-time offer at a trigger.** Examples: the first exam date offers the exam kit, a syllabus upload offers import, and a third repeated slip offers a watch-for note. At most **one offer per session**. Each has *Not now* and *Don't offer again*. Offers appear on the Today card or in the teacher's bubble, never as a banner.
4. **A line on Progress.** Progress keeps PRODUCT's six sections. New information folds into them (see [destinations](#how-the-four-destinations-change)). Progress still leads with one next action.

### Packs decide what exists

A subject has a few **packs**: Math & statistics, Physics & engineering, Chemistry, Life sciences & medicine, Computing, Writing & humanities, Music, Languages, Economics, Accounting & finance, Law & government, or Business & social science. Packs are proposed by the teacher from the subject's files and goal, and the learner confirms them in Settings (assumption 5). A pack switches on four things together:

- the block kinds the teacher's prompt describes (which also keeps the prompt under budget)
- the Bank entry types (formula, drug card, case card, grammar table…)
- the engines and checkers (dimensions, journal entries, paradigms…)
- the ⌘K commands and selection "More" actions

Turning a pack off hides its commands and blocks. It deletes nothing.

The Interview pack adds Mock interview, Story Bank and the LeetCode attempt log. A Mock interview uses a scoped interviewer lane and adds rubric gaps to Review. See [ADR 16](../../adr/0016-interview-pack.md).

| Subject | Packs | What's different |
| --- | --- | --- |
| Diff Eq | Math & statistics | Phase-line and slope-field blocks, the manipulation checker, notation dictionary (μ(x)), `/sheet` |
| ISYE 3770 | Math & statistics | Regression explorer, "read the output" drills, stats calculators, "which test?" tree |
| A Spanish class | Languages + Writing & humanities | Reader with tap-to-gloss, mined sentences, paradigm drills, mark-don't-rewrite drafts |

The **exam kit** (32 features: Sittings, blind review, error log, backward plan, parity sheet…) belongs to the core and isn't a pack. It appears only while the subject has an exam date and goes quiet after the date passes.

### Six primary card kinds

The 27 primary-card features collapse into six kinds. All of them share the Beat's frame: the same header, the same stage rail, and the same Continue button. Learning one teaches all six.

| Card | Absorbs | Stage rail |
| --- | --- | --- |
| **Beat** (exists) | Every slot-1 block | As today |
| **Today** | Plan for today (X16), offers | No rail. It shows one lead action and one count: the full card when no card is open on the desk, and a slim one-line bar above open cards |
| **Practice** | Review queue (X2), mixed set (X7), timed set (MA25), exam-task trainers (LA25), mock interview (CS27) | Item 1 … n → Done |
| **Sitting** | Sitting runner (TP1), pacing (TP5), flags (TP20), blind review (TP2), error log (TP3), wrapper (TP17), routing rehearsal (TP25), accommodations (TP28), timer with rubric pacing (HU25), CPA simulation (SO24) | Answer → Blind review → Tag misses → Wrapper |
| **Draft** | Draft (X15), lab report (PH25), case brief (SO10), law outline (SO4) | Outline → Draft → Self-check → Coach |
| **Reader** | Annotated document (X12), tap-to-gloss reader (LA1), reading while listening (LA22) | Pages or sections |

The code card (CS1), the CSV lab (CS28) and test-driven exercises (CS17) would be a seventh kind. They wait for an ADR on running learner code.

### Keys that never fight typing

The earlier draft used bare letters (`R`, `D`, `H`, `B`, `?`…). Those collide with typing in an answer field and break WCAG 2.1.4 (character key shortcuts). The rules:

- **Global actions use ⌘ chords only:** ⌘K palette, ⌘O open, ⌘S save (routes by kind), ⌘, settings, ⌘⇧A add the focused formula, table or selection to the bank. No new chord takes a macOS system shortcut (⌘M minimizes, ⌘H hides, ⌘Q quits).
- **In an answer field, ⌘K opens the palette already scoped to the Bank**, so lookup is the same chord as everything else. The result appears beside the field (CO13), never inside it.
- **Single keys exist only inside Practice and Sitting cards, and only while focus is on the card, not a text field.** Examples: `Space` reveal, `1`–`4` choose an option, `F` flag. Each card lists its keys in its footer, and Settings can turn them off.
- **Everything else is a button with a name.** Defer is a button, start reviews is a button. Tab reaches all of them.

### Tests every feature must pass

A feature can ship only if:

1. it names its slot and one of the four ways it reaches the learner;
2. it adds nothing to the chrome in the surface budget;
3. it's hidden until its pack, the exam date or its trigger calls for it;
4. it has a ⌘K or Tab path and a text equivalent;
5. a person shown the screen can still point to the next decision within ten seconds (PRODUCT's experience review).

### Honest scope

At the survey's effort letters (S = 3, S–M = 5, M = 8, M–L = 14, L = 20 developer-days), the 266 kept features come to **about 1,850 developer-days**. These are the researchers' rough guesses, not estimates from this codebase, but the order of magnitude matters: building everything is years of work for one developer.

| Tier | Features | ~Dev-days | When |
| --- | --- | --- | --- |
| **Core** | 54 | 304 | Phases 1–4 |
| **Exam kit** | 32 | 151 | Phase 3 |
| **Math & statistics pack** (your two current subjects) | 19 | 129 | Phase 5, first pack |
| **Eleven other packs** | 151 | 1,131 | One pack at a time, each when a real subject needs it |
| **ADR first** | 10 | 135 | Only after its own decision |

**Phases 1 and 2** (bank, contract, local answers, Today, review, mistake ledger) come to about 60 developer-days plus phase 0. They deliver the request that started this: a formula bank that answers by name, plus everything coming back on schedule.

PRODUCT's [Evidence on Hand](../../../PRODUCT.md#evidence-on-hand) says to expand beyond the first lesson only after testing that the learner can apply it elsewhere and wants to return. So the recommendation is to build phases 0–2, use them for a few weeks in Diff Eq and ISYE 3770, and only then commit to the exam kit and the Math & statistics pack. Other packs wait until there is a real subject that needs them.

## A day in ISYE 3770

*Illustrative. Times and counts are invented to show the shape of a session.* Tuesday evening, a quiz on Thursday. Packs: Math & statistics. Exam kit on.

1. **Open the subject.** The desk is empty, so the **Today card** appears: "Review 7 items · ~6 min" as the lead action with "Due today — review now while they're fresh." underneath. Behind **Other options** sits the offer: "Your syllabus lists Quiz 3 on Thursday. Build a backward plan?" Press Enter.
2. **Practice card.** Seven items, each with fresh numbers. On item 2 (compute F₀ from an SS table) the learner can't recall the MSE denominator, presses ⌘K inside the answer field, types "mse", and the bank entry appears beside the field with its source ("Lecture 9 p.4"). The result is recorded *with reference*.
3. On item 5, a slope confidence interval, the learner uses `n−1` degrees of freedom. The checker names the slip: "df: simple regression uses n−2". It's the third time, so Progress gains a watch-for draft with the three attempts linked. Nothing pops up.
4. Done: "7 done · 1 with reference · next due Thu".
5. **Learn something new.** The learner taps "two-way ANOVA interaction" and the teacher builds a Beat (one turn, ~40 s). It includes an interaction plot block, a "read the output" drill on a two-way table (SO23) and two checkpoints. The formula block's **Add to bank** puts the interaction F into the verify queue and pins it in the one Bank module.
6. In the card chat: "what does a p of 0.03 here actually mean?" The fast lane answers in two sentences, pointing at the output block.
7. ⌘K `/calc F 2 24 3.9` gives the p-value with a one-line plain meaning (MA7). No teacher turn.
8. The Beat ends: "1 formula to confirm · 3 items added to review". Confirming takes one press in the bank's verify queue.
9. **Close.** ~~The session summary line: 1 entry confirmed, 3 items added, df slip seen 3×, next review Thursday morning.~~ Removed 2026-12-14 at the learner's request; leaving a subject shows no last-session line.

Teacher turns: **1**. New things on screen compared with today: the Today card, the Practice card, a lookup beside an answer field, *Add to bank* where *Pin to desk* was.

## A day in a Spanish class

*Illustrative.* Thursday afternoon, composition due Friday. Packs: Languages + Writing & humanities. No exam date, so no exam kit.

1. **Today card:** "Review 18 items · ~9 min" with "Due today — review now while they're fresh." underneath; the draft due Friday is a path step, explaining its why-now when it leads.
2. **Practice card.** Most items are the learner's own mined sentences, shown as clozes with audio (LA5, LA22). A conjugation miss names its axis: "tense right, person wrong" (LA4). A missing accent is marked but not failed (CO14).
3. **Reader card.** The professor's article. A badge says "94% known · 31 new words" (LA30). Tapping a word glosses it (LA1). Selecting a sentence shows the popover; in this subject **Card** means *mine this sentence* with its context (LA2).
4. A grammar question in the card chat ("why subjunctive after *es posible que*?") is answered by the fast lane, pointing at the pinned subjunctive-trigger table (LA29, LA7).
5. **Draft card.** The class contract says 250–300 words and *usted* forms. The coach stage marks errors by type and never rewrites them (LA12, HU7). The reverse outline (HU6) shows the second paragraph has no claim.
6. One teacher turn: a short role-play Beat ordering at a pharmacy (LA11 runs on the fast lane inside it).

Teacher turns: **1**. The shell, the composer, the card frames and the keys are identical to ISYE 3770. Only what's inside the cards, the Bank's entry types and the ⌘K list differ. **That is the whole simplicity strategy: one shell, many packs.**

## Today's workflow

The loop the app is built around now:

1. **Open a subject.** The Learn desk shows whatever was last open. Progress (the Overview) holds the goal, dates, path, watch-for notes and the parked steps under "Come back to". `openingOffer` can suggest where to start.
2. **Ask.** The learner types in the composer or presses a Beat button (`/next`, `/similar`).
3. **Wait for a teacher turn** (15–90 s). The teacher reads the brief (≤4,000 bytes), the subject's files and the visible work, and returns a Beat or a module update.
4. **Work the Beat locally.** Formula hover, explain steps, checkpoints with 0 ms keyed checks, 3-level hints, fresh-number variants. A card chat answers quick questions on the fast lane.
5. **Evidence is recorded** on key matches, misses, reveals and parks (ADR 8). The path advances when an exercise finishes.
6. **Move on.** The finished Beat closes into History. Pinned references and PDFs stay. ⌘S saves a definition, and ⌘O reopens it as a practice copy that earns no credit (ADR 12).
7. **Come back another day.** The brief tells the teacher where the learner left off. `suggestReview` proposes a single check 1 or 3 days out. Nothing is due, nothing is scheduled, and nothing waits for the learner.

What follows from that loop:

| Today | Consequence |
| --- | --- |
| The teacher starts every new activity | Every "give me another one like this" is a model turn |
| Facts live inside Beats | A formula you learned Monday sits in a closed card in History |
| Retrieval is reactive (⌘O, ⌘K) | You only get something back if you remember that it exists |
| No scheduled return | Evidence of independence is never re-tested after a delay; retention can't be shown |
| Exams are a date on the Overview | Practice under exam conditions means asking the teacher for problems |
| Uploads are teacher context | Reading a PDF doesn't produce anything the learner keeps |
| Writing isn't a desk object | Essays, lab reports and proofs happen elsewhere |
| Class conventions live in conversation | The checker doesn't know your class uses g = 9.8 or writes μ(x) |

## The shift, dimension by dimension

| Dimension | Today | Proposed |
| --- | --- | --- |
| Unit of teacher output | One Beat per turn, used once | A Beat **plus** durable objects (bank candidates, item templates with keys and variants, contract fields) used for weeks |
| How a session starts | The learner types a question | **Today** proposes one next step from local state: what's due, what's parked, what the exam needs |
| Between sessions | Nothing | A review queue schedules each item's return, and parked steps and errors carry return dates |
| Where facts live | Inside Beats | In the **Bank**, typed, sourced, searchable and drillable |
| Teacher's job | Produce each lesson | Teach new ideas, author reusable practice, coach writing and reasoning, review misses in batches |
| Fast lane's job | Card chat | Card chat, translation and role-play feedback, short grammar answers |
| Local engine's job | Check keyed answers | Check answers, units, dimensions, journal entries, circuits, paradigms; run allowlisted simulators; answer lookup-shaped questions |
| Evidence | Checkpoint results, help and reveals | Plus retention, exam conditions, named slips and reference consulted |
| Exams | A date | Sittings, blind review, error taxonomy, backward plan, reference-parity sheet |
| Sources | Context for the teacher | Readable and annotatable; highlights feed the bank, quotes and cards |
| Class fidelity | Prompt instruction | A **class contract** that both the teacher and the checker obey |

## New nouns

Each would need a [Glossary](../../../GLOSSARY.md) entry and a home module. Names are proposals.

| Noun | What it is | Owner (ARCHITECTURE modules) | Stored in |
| --- | --- | --- | --- |
| **Bank entry** (X1) | A typed fact: formula, constant, table, definition, rule, drug, case, grammar table. Each has a source, status (`unverified` / `confirmed`), "applies when", and the learner's own "mistake I made" line | schema in `contracts`; capture, search and confirm in `app/bank.ts`; dimension check in `teaching-tools` | Subject folder (Study.json or a sibling file) |
| **Class contract** (X5) | Notation, sign conventions, constant values, rounding, essay frame, citation style, preferred methods | `contracts`; read by `agent` (prompt) and `teaching-tools` (checker) | Subject folder |
| **Pack** | A named set of block kinds, bank entry types, engines and commands a subject turns on | `contracts` (pack ids); `agent` (prompt vocabulary); `teaching-tools` (engines); `app/palette.ts` (commands) | Subject folder (the subject's pack list) |
| **Review item** (X2) | An item from the learner's own material that can be served again with a fresh variant | `learning/review.ts` (scheduling is a learning rule; it extends today's `suggestReview`) | Schedule fields derived from evidence |
| **Slip** (X3) | A named mistake the checker diagnosed (sign flip, missing +C, unit dropped, wrong account side) | `teaching-tools` emits the slip class; `learning` aggregates and proposes watch-for drafts | Evidence record field |
| **Item** and **Sitting** (X11) | An item is a stem, key, per-distractor reasons and a type tag. A sitting is a timed run under exam rules | `contracts`; runner in `app`; sitting evidence rules in `learning` | Subject folder (items); evidence (sitting results) |
| **Annotation** (X12) | Highlight + tag + margin note on an upload page | `contracts`; `app/materials.ts`; drawn in `ui` | Subject folder, keyed to upload id and page |
| **Draft** (X15) | The learner's own writing, versioned | `contracts` + `app`; coach behaviour in `agent` | Subject folder |
| **Engine** (X10) | A shipped deterministic simulator or solver driven by declarative parameters | `teaching-tools` registry (follows "Adding a teaching tool") | Code, not data |
| **Today** (X16) | The one recommended next step, why now, about how long, plus what's due | `learning` (ranking, extending `openingOffer`) + `app` | Derived, never stored |

None of these lets the model set progress. The model can **propose** bank entries, items, contract fields, packs and watch-for drafts. The learner confirms them. The checker and `learning` decide what they mean.

## The new loops

Seven loops replace "ask, wait, work". Each one says what triggers it, where it happens on the desk, what stays local, what calls the teacher, and what evidence it writes.

### 1. Arrive: Today

- **Trigger:** opening a subject with no card open on the desk (no modules, or all of them closed or minimized), closing the last open card, or `/today`.
- **Where — full card:** when no card is open on the desk, one **Today card**, the same size as a lone Beat, stands on the desk exactly as on an empty desk. It leads with one large primary action naming a verb, the thing and roughly how long, e.g. "Review 4 items · ~6 min", "Continue: Prediction intervals · ~10 min", with one plain line of why now underneath. Everything else sits behind a small **Other options** disclosure, closed by default:
  - the due review when it is not the lead (first option when Continue leads), and anything still waiting for later days;
  - every returned park whose return date has passed, and any stale interrupted Beat, each reachable;
  - at most one offer;
  - *Ask for something new* (which focuses the composer).
- **Where — slim bar:** when cards are open on the desk, Today shows as one slim bar above the desk: the same lead button with its estimate, the why-now line when it fits on one line, an **Other options** control opening the same disclosure content in a small popover, and **Close**. The bar takes its own height in the desk column and never covers or moves cards more than its own height. It never takes focus on open, because the learner may already be typing; only `/today` focuses its lead. It never shows during a teacher turn, locked state, the Practice card or a brand-new subject's calibration. Starting an action or a message, or Close/`Esc`, hides Today for this visit.
- **Ranking:** a Beat interrupted mid-way (real work done, not complete, not a practice copy) leads as **Continue** and review is the first other option; the Beat the learner was focused on wins, otherwise the one touched most recently. When a due review waits, a Beat untouched for more than 2 local days no longer leads over it and appears behind Other options as Resume; legacy Beat work with no stored touched day is treated as stale whenever due review is waiting (so it can never lead forever), while with nothing due it may still lead. Returned parks keep the three return slots, soonest first, and a stale Beat follows them rather than crowding a park out; a stale Beat row says "left <day>" rather than a past "back" date. Due review leads whenever items are due within the daily ceiling. With nothing due, an assessment label (exam, midterm, final, quiz, test) within 3 days promotes the path's next unchecked step over a returned park; otherwise a returned park leads, then the next unchecked step, and any other upcoming date explains why now rather than changing the lead.
- **Keys:** on the full card the lead action's button has focus when the composer is empty, so `Enter` starts it; a saved draft keeps the composer. `Tab` reaches *Other options*; once opened (or expanded in the bar), Tab reaches its actions in order. `/today` shows the bar over open cards (or the card on an empty desk) and focuses its lead instead of routing to Progress; pressing `/today` again re-focuses the lead. `Esc` or Close dismisses Today for the visit. Progress keeps its own one-line Today lead.
- **Load failure:** if the ranking fails to load, the full card, the bar and Progress's line each say "Today couldn't load." with Retry; a throw inside the load callback is caught the same way.
- **Local:** all of it. The ranking reads evidence, return dates, due items and exam proximity. It is `openingOffer` grown up.
- **Teacher:** none, until the learner picks a step that needs a new Beat.
- **Evidence:** none.
- **Why it isn't a dashboard:** it shows one lead action and keeps every other choice behind *Other options*, and it disappears once work starts. PRODUCT's "lead with one useful next action" is exactly this.

### 2. Learn: the existing Beat loop, made to leave something behind

The Beat stays the centrepiece. What changes is what a Beat leaves behind:

- **Before:** a three-question **pretest gate** (X8) can open a Beat. "No idea" is a valid answer, and the copy says guesses aren't attempts.
- **During:**
  - The class contract shapes notation.
  - The checker names slips. Quantity answers check units and sig figs (X4).
  - Faded ladders replace one-off worked examples (X9).
  - Pack blocks appear when the topic needs them.
- **After:** the Beat's end row says what it produced: "3 formulas to confirm · 4 items added to review". Formulas go to the bank's verify queue, never straight in. Items are the Beat's checkpoints with their fresh-variant generators, scheduled for return.
- **Teacher:** one turn per Beat, as today. The teacher's output schema gains optional `bankCandidates[]` and `items[]` (each with its key and variant generator), so a single turn produces days of local practice.
- **Evidence:** as today, plus slip classes.

### 3. Look up: answers without the model

- **Trigger:** any of these:
  - `/f integrating factor` in the composer, or ⌘K then `f:`
  - ⌘K while an answer field is focused (opens already scoped to the Bank)
  - a lookup-shaped question in a card chat ("what's the formula for logistic growth?")
- **Where:** a **bank entry card** (the existing pinned `reference` role) or a line rendered *beside* the answer field, never inside it (CO13).
- **Local:** everything, including **CO1**. A message the local index can answer is answered there, labelled "From your bank · p.41 of Lecture 6", with an "Ask the teacher instead" link. A message that isn't clearly lookup-shaped always goes to the teacher. The router errs towards the teacher.
- **Teacher:** none.
- **Evidence:** consulting a bank entry during an open attempt is recorded as *reference consulted*, a lighter kind of help than a hint. Entries that the exam provides (the reference-parity sheet, TP11) are exempt (assumption 1).
- **Why it matters:** this is the feature that started the survey, and it removes the commonest reason for a 60-second wait.

### 4. Return: the review queue

- **Trigger:** *Review N items* on Today, `/review`, or the due count on Progress.
- **Where:** a **Practice card** takes the primary role. It serves 5–20 due items one at a time, each rendered in its own block type: a checkpoint is a checkpoint, a card is a card, a bank entry is a recall drill (LX15), a mined sentence is a cloze.
- **Fresh by default:** an item with a variant generator is always served **with new numbers**. That keeps review compatible with ADR 8's rule that a seen answer is never Independent. Items with no generator (definitions, rule statements) are served as recall prompts.
- **Load:**
  - A daily ceiling ("12 due · ~8 min") replaces streaks.
  - A *Later* button defers an item without penalty.
  - Overdue items stay counted in an honest backlog and are served a ceiling at a time, not hidden or piled into one day (the Anki "review hell" trap).
  - An optional two-button mode (CO15).
- **Local:** all of it. The scheduler starts as a fixed ladder built on `suggestReview`'s 1-day and 3-day logic, extended to 7, 16 and 35 days. FSRS fitting comes later.
- **Teacher:** none, unless the learner asks from a card chat.
- **Evidence:** a new **retention** kind: a clean key match on a fresh variant at least 7 days after the last success. It's labelled in the path as *Independent again after 7 days* (assumption 3; see [Conflicts](#conflicts)).

### 5. Practise like the exam: mixed sets and sittings

**Mixed set (X7).** `/mix` or a Today suggestion builds 6–10 items from at least 3 topics on the Practice card.
- No topic labels; you pick the method first.
- Runs under the normal Guided rules.
- Confusions go to a discrimination log.

**Sitting (X11, TP1).** A Sitting is a **mode** beside Guided, Independent and Explore, and the strictest one. It appears in the mode select only while the subject has an exam date and items. *Review* below isn't a mode the learner picks; it's the rule set the Practice card uses. The Guided, Independent and Explore columns are my reading of PRODUCT's one-line descriptions; ADR 7 doesn't spell out hint or lookup rules per mode, so confirm them before building.

| | Guided | Independent | Explore | Review (Practice card) | **Sitting** |
| --- | --- | --- | --- | --- | --- |
| Hints | ✓ | on request, recorded | ✓ | on request, recorded | **off** |
| Card chat / composer | ✓ | ✓ | ✓ | ✓ | **off until submit** |
| Bank lookup | ✓ | ✓ (recorded) | ✓ | ✓ (recorded) | **parity sheet only** |
| Clock | none | none | none | none | **per the exam's rules** (hidden by default, shown on request) |
| Spoiler holds | ✓ | ✓ | ✓ | ✓ | n/a, nothing reveals until submit |
| Evidence | per step | per step | none | retention | **sitting result per item, under exam conditions** |

- **Desk:** a sitting takes the whole desk. The sprite rests, other cards go to the Shelf, and the desk can't be rearranged until the sitting is submitted or abandoned. Abandoning keeps the work and records "incomplete sitting".
- **Afterwards, three local stages on the same card's stage rail:**
  1. **Blind review** (TP2): re-answer flagged items with the key still locked.
  2. **Tag misses** (TP3): each miss gets a type and a cause, e.g. misread / method choice / slip / timing / content gap.
  3. **Wrapper** (TP17): three questions, then the plan adjusts.
- **Teacher:** one batched turn at the end, reviewing the learner's reasoning on the misses (TP30). It is never a per-item stream.
- **Where items come from:** teacher-authored items, items saved from Beats, and the learner's own practice-test PDFs (TP16), which the teacher maps to items with an answer key the learner confirms. Commercial banks are never ingested.

### 6. Read and write: sources and drafts as desk objects

**Reading (X12).** A document worked on the desk becomes a **Reader card**.
- Selecting text shows the popover: *Highlight · Add to bank · Card · Ask*. "More" holds pack actions such as *Quote* (writing) and *Gloss* (languages). Every action is also in ⌘K, which acts on the current selection.
- Languages add tap-to-gloss and hover-parse.
- Highlights can resurface in review as light *re-encounter* items (CO17). They are kept separate from graded items.

**Writing (X15).** *Removed on 2026-12-19 ([ADR 14](../../adr/0014-learning-not-office-tools.md)): learners draft in a dedicated editor and upload the essay for teacher feedback against the class contract. The design below is kept for the record.* A **Draft card** is a primary card like a Beat, with stages *Outline → Draft → Self-check → Coach*. The coaches open as Sidecar Detours from the Coach stage:
- rubric checklist (HU4)
- reverse outline (HU6)
- cite-it-or-cut-it (HU8)
- the feedback-only coach (HU7)

A local guard blocks any coach reply that contains a run of six or more words not quoted from the draft. "Reviewed by teacher" is the highest label a draft can reach.

### 7. Set up the class, incrementally, never as a gate

Nothing here is onboarding. Each piece is a one-time offer when it would help, in the same "one missing item at a time" pattern Progress already uses:

- **Syllabus** (CO8): when the learner uploads one, the teacher proposes lecture → date → topic rows. Confirmed dates feed the backward plan (TP8).
- **Equation sheet or lecture formulas** (X1 import): entries go to the verify queue. The symbolic engine flags impossible transcriptions before the learner sees them.
- **Class contract** (X5): the teacher asks one question when it matters ("your notes write μ(x); use that?"), or the learner edits the contract in Settings.
- **Packs:** the teacher proposes them from the first files and the goal; the learner confirms in Settings.

### Leave and come back

- **Session summary** (LA28): removed 2026-12-14 at the learner's request. Leaving a subject no longer shows a line about what changed.
- **Weekly review** (LX22): three questions with the data beside each, as a Progress line once a week. No dashboard.
- **Return dates:** parked steps, sitting misses and slips each carry a return date chosen from forgetting, not "tomorrow".

## A week in the differential-equations class, before and after

An illustrative week: an ODE course, lecture PDFs uploaded, a midterm on Saturday. The dates, counts and lecture numbers are invented to show the shape of the week, not measured. The topics are the ones already in this subject: first-order linear (integrating factor), logistic growth, second-order with repeated roots, phase portraits.

### Before (today)

| Day | What happens | Teacher turns |
| --- | --- | --- |
| Mon | Upload Lecture 6. Ask "explain integrating factors". Wait. Work the Beat. `/similar` twice, waiting each time. | 4 |
| Tue | Ask the teacher to bring back Monday's formula (or remember to ⌘O it). Logistic growth Beat. A card-chat question. | 3 |
| Wed | Repeated roots Beat. Confused about y_p form; ask in the composer. Phase portrait Beat. | 4 |
| Thu | "Give me practice problems for the midterm." The teacher writes a quiz. Ask for another. | 4 |
| Fri | Ask "what's on my cheat sheet?". Copy formulas by hand from four closed Beats in History. | 3 |
| Sat | "Quiz me on everything." | 3 |
| Sun | More practice by request. | 3 |
| **Week** | Practice exists only when requested. Nothing from Monday is checked again after a delay. The cheat sheet is retyped by hand. | **~24** |

### After (proposed)

| Day | What happens | Teacher turns |
| --- | --- | --- |
| Mon | Upload the syllabus and the professor's equation sheet. Confirm 14 bank entries in about 3 minutes (one is flagged "dimensions don't match", so fix it). The contract learns μ(x) notation and "always state the interval". Integrating-factor Beat: pretest, explain, faded ladder, checkpoints. End row: "2 formulas to confirm · 4 items added". | 2 |
| Tue | Open the subject → Today leads "Review 6 items · ~5 min" (due today); once those are done, "Start: logistic growth" with its midterm why-now. Reviews come with new numbers. Missing +C is caught twice. Logistic Beat. Mid-checkpoint, ⌘K in the answer field → "logistic solution" appears beside it, recorded as reference consulted. | 1 |
| Wed | Today suggests repeated roots. During the Beat, the third missing-+C slip produces a watch-for draft with three linked attempts; keep it. `/mix` builds 8 items across 4 methods, with no labels. Method choice between undetermined coefficients and variation of parameters is confused twice, which is logged. | 1 |
| Thu | Import last year's midterm PDF. The teacher maps it to 9 items with a key; confirm it. A 50-minute **Sitting**. Blind review fixes 2 of 5 flagged items. Tag misses: 2 method choice, 1 slip, 1 misread, 1 content gap. One batched teacher turn reviews the reasoning on the 3 real misses. | 2 |
| Fri | `/sheet` builds the one-page sheet within the class's "one side, handwritten" rule. A rebuild-from-memory ladder. 12 reviews. A **faded ladder** for the content gap (phase portraits) that the sitting found. | 1 |
| Sat | Exam morning: the night-before sheet (pinned entries + top watch-fors + last misses). 5 reviews. No new material. | 0 |
| Sun | After the exam, the wrapper: return dates set for the parked phase-portrait step and two slip classes. | 0 |
| **Week** | Most practice minutes are local and instant. Every Monday fact came back at least twice on fresh numbers. The exam was rehearsed once under exam conditions. The sheet was built, not retyped. | **~7** |

The teacher does fewer turns, and each one leaves more behind: a Beat plus bank candidates plus items, or one batched review of reasoning instead of four "give me another" turns.

## How the desk changes

The desk still lays itself out (ADR 10); learners maximize or close cards, never drag them, and can resize the column divider between the primary and side columns and the dividers between stacked side cards. The new card kinds fit the existing roles:

| Role | Today | Proposed occupants |
| --- | --- | --- |
| **Primary** (~76% alone, ~60% with help) | Beat | Beat · **Today** · **Practice** · **Draft** · **Reader** |
| **Sidecar Detour** (~38%) | Explanation pulled in by a question | Explanation · bank entry opened from a lookup · writing coach · blind-review comparison |
| **Reference** (pinned) | `reference` cards, PDFs | Bank entries · reference-parity sheet · constants · periodic table |
| **Whole desk** | none | **Sitting**: the only state that locks the desk |

Rules that carry over unchanged:
- One primary at a time. Starting reviews moves the unfinished Beat to the Shelf with its state, as minimizing does today; a finished Beat still closes into History.
- Practice copies and review items never touch the lesson's board.
- Closing is always recoverable from History.

## How the four destinations change

PRODUCT rules out a dashboard and gives a subject four destinations. Everything fits into them, and no fifth destination is needed. Progress keeps its six sections; new information folds into the section it belongs to.

> **Amendment (2026-12-14, approved by the learner).** The subject now has three destinations in one top bar beside the subject name: **Learn**, **Progress** (with **Topics** as a section inside it) and **Library**. Artifacts, Notebook and Bank are sections of the Library (All · Files · Saved · History · Bank) under one search box. Paper/Blueprint and key height moved into Settings (⌘,). The table below records the original proposal; see [PRODUCT](../../../PRODUCT.md) and the [ADR 12 amendment](../../adr/0012-saved-artifacts-and-local-commands.md) for what shipped.

| Destination | Today | Adds |
| --- | --- | --- |
| **Progress** | Goal & dates · materials & scores · next exercise · watch-for · come back to · path | *Dates:* backward plan (TP8). *Scores:* sitting ledger (TP7, evidence, not a predicted score), coverage map (TP9). *Next:* the Today line. *Watch-for:* drafts from the mistake ledger (X3). *Come back to:* due count and ceiling, return dates. Weekly review once a week. Still led by one next action |
| **Learn** | The desk | The new card kinds above |
| **Topics** | A topic's history, exercises and artifacts | Its bank entries, items, slips and sitting misses, with its retention label |
| **Artifacts** | Uploads and Created | A **Bank** section (formulas, definitions, tables, constants, quotes…, typed by pack) with an *Unverified* filter and the verify queue · **Items** · **Drafts** · export (CO5) |

The **Notebook** drawer is now **Library → Saved** and **Library → History**, keeping Saved and History as ADR 12 defined them (amended 2026-12-14).

**⌘K becomes the one way in.** Its prefixes:

| Prefix | Searches |
| --- | --- |
| `f:` | Bank |
| `i:` | Items |
| `n:` | Notes |
| `all:` | Other subjects, when opted in per subject (CO2) |

## How the teacher's job changes

| Turn type | When | Produces |
| --- | --- | --- |
| **Teach** | A new idea, or a miss that local feedback didn't fix | A Beat + `bankCandidates[]` + `items[]` with keys and variant generators |
| **Author** | Importing a syllabus, an equation sheet or a practice test; "make me 10 items on X" | Proposed rows, entries or items for the learner to confirm |
| **Coach** | A draft, a teach-back, a sitting's misses | Comments that never rewrite the learner's work and never grade it |
| **Plan** | Exam date set, path drift, a parked step due | A path change with Undo (ADR 8), a backward plan, a pack proposal |

The **fast lane** takes everything short and anchored: card chat, explain-this-line in code (CS19), grammar answers via a table (LA29), role-play (LA11), and translation and writing marks (LA12).

**The local engine** takes everything checkable: keys, units, dimensions, slips, typos (CO14), engines, and lookup answers (CO1).

### Prompt and brief budgets

Both budgets are already full:

- **Teacher prompt:** `lesson.txt` is about 29.6k characters against a 29,000 budget.
- **Brief:** at most 4,000 bytes (ADR 8).

Dozens of new block kinds can't all be described to the teacher on every turn. Three proposals:

1. **Packs are prompt vocabularies.** The prompt includes only the block schemas of the subject's packs. The ODE class never pays for journal entries. Each pack gets a byte budget and a test.
2. **The bank isn't injected.** The brief carries only the ids and names of entries relevant to the current topic. The teacher can cite them but never receives the whole bank.
3. **The contract is a separate bounded field** (≤1,500 bytes) outside the brief, because it changes rarely and every turn needs it. That changes what every message carries (see [Conflicts](#conflicts)).

## How evidence changes

Existing labels stay: Not checked · With help · Reviewed by teacher · Independent · Parked. The additions:

| New evidence | Written when | Can it make a step Independent? |
| --- | --- | --- |
| **Retention** | A clean key match on a fresh variant ≥ 7 days after the last success | It *is* the retention claim GLOSSARY already separates from transfer: "Independent again after 7 days" |
| **Exam conditions** | A sitting item, answered with no help and timed | Yes, if it matches the key cleanly. Marked "under exam conditions" |
| **Slip class** | The checker names a mistake | No. It feeds watch-for drafts |
| **Reference consulted** | A bank entry was opened during an attempt | It is help: the result shows as "with reference" unless the entry is on the exam's parity sheet |
| **Disputed key** | The learner presses "I think the key is wrong" | It freezes the item's evidence until the teacher or learner corrects the key; corrections supersede |

**Storage pressure.** Review can add 20–50 records a day, so the current 4,000-record cap lasts about three months. ARCHITECTURE says summaries are recomputed from effective evidence, so the honest fix is per-competency **rollups** that can be recomputed from archived raw records in the subject folder, not a higher cap alone.

## Commands added

These extend ADR 12's palette with the same cost column. Pack commands appear only in subjects with that pack.

| Command | Cost | Pack | Does |
| --- | --- | --- | --- |
| `/today` | local | core | Today card or bar |
| `/f <name>` · ⌘K `f:` | local | core | Bank lookup; ⌘K in an answer field starts here |
| ⌘⇧A · `/bank` | local | core | Add the focused formula, table or selection to the bank's verify queue |
| ⌘, · `/settings` | local | core | Settings card (contract, packs, review, accessibility) |
| `/review` | local | core | Practice card with due items |
| `/mix [n]` | local | core | Practice card with a mixed set |
| `/errors` · `/watch` | local | core | Mistake ledger · watch-for drafts |
| `/export …` · `/share` | local | core | Export · bundle for a classmate |
| `/variant` | local | core | Fresh variant (needs the shared help/variant function ADR 12 deferred) |
| `/author <n> items on <topic>` | teacher | core | Author items for confirmation |
| `/sit <name>` · `/blind` | local | exam kit | Sitting · blind review |
| `/sheet [topic]` | local | Math & statistics | Cheat-sheet builder under the contract's rules |
| `/calc …` | local | Math & statistics | Stats calculator with a plain meaning |
| `/mine` | local | Languages | Mine the selected sentence (LA2; not ⌘M, which macOS uses to minimize) |
| `/imperial` | local | Physics & engineering | Unit-system variant |

<a id="conflicts"></a>
## Conflicts with accepted decisions

AGENTS.md asks for conflicts to be raised before building. None is resolved here.

| # | Accepted decision | What the survey wants | Proposed reconciliation |
| --- | --- | --- | --- |
| 1 | **ADR 8:** once an answer is seen, a later match isn't independent | Review that extends intervals only on Independent | Serve review **with fresh variants**; add a *retention* evidence kind. Items with no generator are recall prompts and are labelled so |
| 2 | **ADR 12:** saving is the one explicit keeping act; **PRODUCT:** formula and table blocks can be pinned to the desk | Review items, bank entries | Review items are scheduled attempts on fresh variants, not saved-item copies. The bank is a **second keeping act**: on a formula or table block, ⌘S and the block button mean "Add to bank", which pins the entry in the one Bank module (assumption 2) |
| 3 | **ADR 12:** `/hint` and `/fresh` deferred until a shared function exists in `app/beat.ts` | `/variant`, `/imperial`, fresh review variants, mixed sets | That refactor becomes **phase 0**, a prerequisite |
| 4 | **ADR 12:** quick open covers the current subject only | Cross-subject search (CO2) | Opt-in per subject, and the palette says which subjects are included |
| 5 | **ADR 8:** 4,000 evidence records; 4,000-byte brief | Review, sittings and slips add records; the contract adds context | Recomputable rollups; brief carries counts, not lists; the contract travels as its own bounded field |
| 6 | **ADR 12:** 150 saved items | A bank of hundreds of entries | The bank has its own cap (e.g. 2,000) and lives separately from `subject.saved` |
| 7 | **PRODUCT principle 5:** says plainly what every message carries | The contract and the cited bank ids ride along | Update the disclosure line; Settings shows the contract as "sent with every message" |
| 8 | **PRODUCT principle 5:** no background observation of typing | Hint dwell (LX10), per-item sitting timing (TP5) | Sittings are explicitly timed by the learner's choice. Dwell measures only between explicit presses, is shown to the learner and deletable, or is dropped |
| 9 | **PRODUCT:** avoid a dashboard of competing actions | Today, coverage map, sitting ledger, weekly review | The [surface budget](#experience-architecture): one lead action per screen, Progress keeps its six sections, everything else behind a count, a link or ⌘K |
| 10 | **ADR 10:** desk lays itself out; one primary Beat | Practice, Draft, Reader, Sitting as primaries | Same layout rules and the same frame for every primary, with the learner's resizable column and side-card dividers persisting on `workspace.split`. The Sitting is the only whole-desk lock, and it is explicit |
| 11 | **Teacher prompt budget** (~29k, already over) | Many new block kinds | Packs as prompt vocabularies, each with a byte budget |
| 12 | **ARCHITECTURE / rule 3:** no executing generated code | Learner-code runner (X14) | Needs its own ADR. Not part of this workflow's core |
| 13 | **PRODUCT:** tablet companion is out of scope | Phone review pairing (CO12) | Stays future. Listed only so the review queue's data shape doesn't block it |
| 14 | **ADR 8:** local keys decide independence | Keys now also drive scheduling, slips and sittings | A **dispute path** on every check, because a wrong teacher key would now mislead four systems instead of one |
| 15 | **PRODUCT, Evidence on Hand:** expand beyond the first lesson only after testing transfer and return | 266 features across twelve packs | Build phases 0–2, use them in real subjects, then decide on phase 3 onward. Packs ship only for a subject that needs them |
| 16 | **ADR 12:** one command list backs ⌘K, ⌘O and `/`; **PRODUCT:** ⌘K lists every command | ⌘K scoped by pack, and opening scoped to the Bank inside an answer field | Keep one list in `app/palette.ts`; add a pack field and a context filter. ⌘K's "all commands" view still lists everything, with off-pack commands marked |
| 17 | **ADR 7:** defines the practice modes | Sitting as a new, strictest mode | An ADR 7 amendment that also writes down the hint and lookup rules for the existing modes |

## Sequencing

Each phase names its learner-visible outcome, the failure it must prevent, and the proof. ~Days are the survey's rough estimates.

| Phase | Builds | ~Days | Outcome | Failure to prevent | Proof |
| --- | --- | --- | --- | --- | --- |
| **0 Prerequisites** *(in progress)* | Shared help/variant function (ADR 12 deferral) · pack ids and per-pack prompt vocabularies · evidence rollup design · key dispute path | not estimated | Nothing visible; unblocks everything | A second code path that skips help recording | Existing replay and zero-request tests pass; the prompt is under budget with one pack |
| **1 Keep what you learn** | X1 bank + verify queue · *Add to bank* · X5 contract · Settings card · CO1 local answers · CO4 provenance chip · CO13 beside-answer lookup · LX15 bank drill · MA4 `/sheet` | ~36 | Any class formula in under 2 s with no teacher | An unconfirmed entry used in a hint or a key | Fixture: an unverified entry never reaches a checker; a lookup-shaped question makes zero teacher requests |
| **2 Come back to it** | X2 Practice card with fresh variants · retention evidence · X3 ledger and watch-for drafts · Today (X16) · ~~session summary~~ (removed 2026-12-14) | ~24 | Open the subject and know what to do; Monday's material returns on new numbers | A seen answer counted as Independent; review debt that punishes | Fixture: a review of a seen item writes retention only on a fresh variant; deferral writes no negative evidence |
| **Trial gate** | Use phases 1–2 in Diff Eq and ISYE 3770 for a few weeks | — | Evidence that the bank and review are used and help | Building packs nobody opens | Record what was used and what was ignored before phase 3 |
| **3 Practise like the exam** | Exam kit: X7 mixed sets · Sitting card and mode · blind review · error taxonomy · parity sheet · faded ladders. [Actual order, gates and current status](../plans/2026-12-15-exam-practice.md) | ~165 | Rehearse the midterm once under its real rules | Hints, chat or lookups leaking into a sitting | Fixture: every help path is unreachable in a sitting; abandoning keeps the work |
| **4 Read and write** | X12 Reader card and selection popover · notes the teacher reads · teacher feedback on an uploaded essay using the class contract · CO5 export · the rest of the core | ~235 | Reading and writing leave something you keep | The teacher rewriting the learner's work | Guard tests on adversarial teacher output |
| **5 Packs, one at a time** | Math & statistics first, then each pack when a real subject needs it | ~20–190 per pack (Math ~120 after `/sheet`) | A subject gets the tools its discipline needs | Packs bloating the prompt or the desk | Per-pack budget test; the [feature tests](#experience-architecture); an experience review per pack |
| **6 Needs its own ADR** | Learner-code runner and code card · lecture capture · phone pairing · hint dwell · two language features (LA10, LA24) | ~135 | — | — | ADR first |

## What does not change

- The five product principles. The teacher still owns explanation and adaptation, and the learner still owns the work.
- Only a clean local key match is Independent. A question is not an attempt, a hint is not independence, and no model sets mastery.
- The desk arranges itself, and every action has a keyboard path.
- The chrome: top bar, tab row, composer pill, sprite and Shelf.
- No streaks, XP, currencies, predicted scores or learning-style labels.
- Local first: the bank, items, drafts and annotations live in the subject folder and travel with it.

## Risks

- **Sprawl.** 266 features is far more than a single developer can build or a learner can hold. The mitigations are the surface budget, the four ways in, pack gating, the trial gate, and the feature tests. If a phase can't pass the experience review ("point to the next decision"), stop and simplify.
- **Two ways to keep a formula.** Saved vs Bank (conflict 2). If ⌘S can't route cleanly by kind, learners will lose things.
- **Quiet local answers.** CO1 may hide that the teacher could have said more. The "Ask the teacher instead" link must be visible on every local answer.
- **Review burden.** A queue that grows faster than the learner studies recreates Anki's "review hell". The ceiling and re-spreading are not optional.
- **Pack drift.** A wrong pack proposal hides tools the learner needs. Packs are visible and editable in Settings, and ⌘K can say "this command is in the Chemistry pack, turn it on?".
- **Subject file growth.** Banks, items and annotations make Study.json heavier. A sibling file per object kind may be needed (an ADR 5 amendment).
- **Wrong keys spread further** (conflict 14).
- **Accessibility load.** Every new block needs a keyboard path, a text equivalent and spoken math. LX1 and LX2 should land no later than phase 2.

## What the sift removed

These were not kept, and this draft no longer relies on them:

- **X6** confidence before the check, and its calibration view. Its role as an evidence field is gone. SO14 keeps its refutation drill without the confidence step. TP14 and TP23 read sitting history (X11) instead.
- **CO3** quick-capture inbox and its ⌘⇧Space shortcut, and the Notebook Inbox.
- **CO7** study-group bank, **CO10** class-vs-book sheet diff, and **CO21** explain-this-line on anything. Explain-this-line remains only for code (CS19).
- **MA15** handwriting photos, **MA26** sonified graphs and **MA27** the TI-84 trainer.

## Decisions taken

These six were open in the draft. All were decided on 2026-12-13, with the answer in brackets.

1. Does opening a bank entry during an attempt count as help ("with reference")? [Yes, except for entries on the exam's parity sheet.]
2. Should ⌘S on a formula or table default to "Add to bank" (one gesture per kind) or stay "Save card"? [Add to bank, which pins the entry in the one Bank module.]
3. Is "Independent again after N days" the right retention label, and what is N? [Yes, 7 days.]
4. Is the Sitting the only mode allowed to lock the desk? [Yes.]
5. Should packs be chosen by the learner, or proposed by the teacher and confirmed? [Proposed and confirmed.]
6. Which phase first: 1 (bank) on its own, or 1 and 2 together so the bank has something to feed? [Together, then the trial gate.]
