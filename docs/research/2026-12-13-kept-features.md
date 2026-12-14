# Kept features

Sift result, 2026-12-13. The learner kept 266 of the 274 features in the [feature survey](2026-12-13-learning-tools-feature-survey.md) and asked for a design that keeps the app simple. That design is in the [study-system workflow spec](../superpowers/specs/2026-12-13-study-system-workflow.md#experience-architecture). The learner said the domain-specific picks were "trusting that you know what's best", so this list is a mandate to plan. It is not a commitment to build every row.

**Not kept (8):** X6 Confidence before the check + calibration view, MA15 Handwriting / page photo, checked locally first, MA26 Graphs you can hear, MA27 Graphing-calculator emulation (TI-84 keystrokes), CO3 Quick-capture inbox, CO7 Study-group bank by file handoff, CO10 Class sheet vs book sheet diff, CO21 "Explain this line" on anything.

TP14 and TP23 were shown as depending on X6. That was a labelling error: both read sitting history (X11), and the survey now says so.

**Columns.** *Where it lives* is the one place a learner meets the feature (see the spec's [slot table](../superpowers/specs/2026-12-13-study-system-workflow.md#features-are-not-surfaces)). *Days* uses the survey's effort letter at S = 3, S–M = 5, M = 8, M–L = 14 and L = 20 developer-days. These are rough estimates, not a schedule.

| Tier | Items | Days |
| --- | --- | --- |
| Core | 54 | 304 |
| Exam kit (core, appears with an exam date) | 32 | 151 |
| Pack: Accounting & finance | 10 | 94 |
| Pack: Business & social science | 3 | 19 |
| Pack: Chemistry | 6 | 45 |
| Pack: Computing | 22 | 150 |
| Pack: Economics | 4 | 51 |
| Pack: Languages | 23 | 180 |
| Pack: Law & government | 8 | 88 |
| Pack: Life sciences & medicine | 27 | 153 |
| Pack: Math & statistics | 19 | 129 |
| Pack: Music | 3 | 36 |
| Pack: Physics & engineering | 19 | 187 |
| Pack: Writing & humanities | 26 | 128 |
| ADR first | 10 | 135 |
| **Total** | **266** | **1850** |

## Core

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| X1 | Reference Bank — formulas, constants, tables, definitions, rules (the formula bank) | Bank / Items | M |
| X2 | Review queue (spaced retrieval over everything gradable) | Primary card | M |
| X3 | Mistake ledger → suggested watch-for notes | Progress line | S–M |
| X4 | Quantity-aware answer box | Invisible | M |
| X5 | Class contract ("how my professor wants it") | Settings | S |
| X7 | Mixed set (interleaved practice) | Primary card | M |
| X8 | Pretest / predict-first gate | In a Beat | S |
| X9 | Faded worked-example ladder | In a Beat | M |
| X10 | Local engine allowlist (the Rule-3-safe route to rich interactivity) | In a Beat | M |
| X12 | Annotation layer on document | Primary card | M |
| X13 | Item-level "explain the distractor" feedback | Invisible | S |
| X15 | draft card (learner writing as a first-class desk object) | Primary card | M |
| X16 | Plan for today / backward plan / return dates | Primary card | M |
| CO1 | Answer small questions with no model | Invisible | M |
| CO2 | Search across everything | ⌘K only | M |
| CO4 | Provenance chip on every fact | Card or selection action | S |
| CO5 | Export: Anki .apkg/CSV, Markdown, PDF, whole subject | Import / export | S–M |
| CO6 | Share one module with a classmate | Import / export | M |
| CO8 | Course import from a syllabus | Import / export | M |
| CO9 | Prerequisite check before a Beat | Progress line | M |
| CO13 | Lookup beside the answer, not into it | Bank / Items | S |
| CO14 | Typo forgiveness that stays honest | Invisible | S |
| CO15 | Two-button review option | Settings | S |
| CO16 | Notes become cards inline | Card or selection action | S |
| CO17 | Your highlights come back | Invisible | S |
| CO18 | Output in my template | Settings | S |
| CO19 | Printable worksheet from exercises | Import / export | S |
| CO20 | Notebook notes link to the bank | Card or selection action | S |
| MA21 | Fresh-number variants per problem family | Invisible | S |
| HU7 | Feedback-only writing coach | Invisible | M |
| LA28 | Session summary | Progress line | S |
| LX1 | Accessibility panel, per subject | Settings | M |
| LX2 | Spoken math | Invisible | M–L |
| LX3 | Read-aloud with synchronized highlight | ⌘K only | M |
| LX4 | Spacing, measure, line focus (not "dyslexia fonts") | Settings | S |
| LX5 | Reduced motion / calm mode | Settings | S |
| LX6 | Focus mode | ⌘K only | M |
| LX7 | No-clock mode | Settings | S |
| LX8 | Honest focus timer | ⌘K only | S |
| LX9 | Elaborated miss feedback from the local diagnosis | Invisible | S–M |
| LX11 | Self-explain block | In a Beat | M |
| LX12 | Teach-back | In a Beat | M |
| LX13 | Elaborative "why" prompts on tables/derivations | In a Beat | S |
| LX14 | Abstract ↔ concrete ↔ visual in one formula | In a Beat | M |
| LX15 | Bank recall drill | Bank / Items | S |
| LX16 | Proactive partial step when stuck | Invisible | M |
| LX17 | Anti-crutch chat policy | Invisible | M |
| LX18 | Coherence & segmenting rules for the teacher | Invisible | M |
| LX19 | "This will feel harder, and that's the point" | Invisible | S |
| LX20 | Start from prior knowledge, not "learning style" | Invisible | M |
| LX21 | If-then plan | Progress line | S |
| LX22 | Weekly three-question review | Progress line | S |
| LX23 | Explain-like-my-class toggle on any card | Card or selection action | S |
| LX24 | Worked-example ↔ problem alternation default | Invisible | S |

## Exam kit (core, appears with an exam date)

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| X11 | Item & Sitting (timed practice objects) | Primary card | M |
| MA25 | Timed set under the real exam's sheet rules | Primary card | S |
| CS27 | No-run mock interview | Primary card | S |
| HU25 | Exam-mode timer with rubric pacing | Primary card | S |
| LA25 | Exam-task trainers | Primary card | M |
| TP1 | Sitting runner | Primary card | M |
| TP2 | Two-pass blind review | Primary card | S |
| TP3 | Error log tagged by type × cause | Primary card | S |
| TP4 | Question bank with honest filters | Bank / Items | M |
| TP5 | Pacing checkpoints + per-item timing | Primary card | S |
| TP6 | Answer-key intake | Import / export | S |
| TP7 | Score evidence ledger, not a predictor | Progress line | S |
| TP8 | Backward plan from the exam date | Progress line | M |
| TP9 | Coverage map | Progress line | M |
| TP10 | Cumulative final-review generator | ⌘K only | M |
| TP11 | Reference parity sheet | Bank / Items | S |
| TP13 | Strategy drills as a method | In a Beat | M |
| TP14 | Answer-change ledger | Progress line | S |
| TP15 | Question-type taxonomy per exam | Invisible | M |
| TP16 | Practice-test PDF import | Import / export | M |
| TP17 | Post-sitting wrapper | Primary card | S |
| TP18 | Timed ladder | Invisible | S |
| TP20 | Flag with a reason | Primary card | S |
| TP21 | Assistance audit | Invisible | S |
| TP23 | Speed × accuracy matrix by question type | Progress line | S |
| TP24 | Test-day rules card | Bank / Items | S |
| TP25 | Adaptive routing rehearsal | Primary card | M |
| TP26 | Same item as a fresh variant | Invisible | S |
| TP27 | Pre-sitting routine + anxiety exposure log | Progress line | S |
| TP28 | Accommodation rehearsal | Primary card | S |
| TP29 | One-command loop | ⌘K only | S |
| TP30 | Teacher reviews the reasoning | Invisible | S |

## Pack: Accounting & finance

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| SO1 | Journal-entry checker | In a Beat | M |
| SO2 | Financial-calculator keystroke trainer | ⌘K only | M |
| SO7 | TVM timeline | In a Beat | M |
| SO12 | Financial-statement linker | In a Beat | L |
| SO16 | Ratio lab on a real 10-K | In a Beat | M |
| SO17 | NPV/IRR disagreement tool | In a Beat | M |
| SO18 | T-account companion | In a Beat | S |
| SO21 | Accounting cycle, one transaction end to end | In a Beat | M |
| SO24 | CPA task-based simulation builder | Primary card | L |
| SO31 | Ethics/standards cards | Bank / Items | S |

## Pack: Business & social science

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| SO9 | Research-design lab | In a Beat | M |
| SO22 | Framework coach (SWOT→TOWS, five forces) | In a Beat | M |
| SO32 | Psych/sociology study-design & stats glossary drills | In a Beat | S |

## Pack: Chemistry

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| PH7 | Stoichiometry & ICE-table workspace | In a Beat | M |
| PH13 | pKa / E° / Ksp lookups | Bank / Items | S |
| PH14 | Equation balancer + redox half-reactions | ⌘K only | S |
| PH17 | VSEPR trainer | In a Beat | M |
| PH18 | Arrow-pushing trainer | In a Beat | L |
| PH23 | Periodic table in ⌘K | Bank / Items | S |

## Pack: Computing

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| CS2 | Trace table | In a Beat | M |
| CS3 | Predict the output | In a Beat | S |
| CS4 | Parsons problems (+ faded) | In a Beat | M |
| CS5 | Stored-trace stepper | In a Beat | M |
| CS6 | Two-stage find-the-bug | In a Beat | S |
| CS8 | Pattern catalogue + "which pattern?" | Bank / Items | M |
| CS9 | Problem log with clean-solve replay | Invisible | M |
| CS10 | DP table filler | In a Beat | M |
| CS11 | Algorithm animation with prediction gates | In a Beat | M |
| CS12 | Big-O drill with a growth table | In a Beat | S |
| CS13 | Recursion tree / call stack, grown by prediction | In a Beat | M |
| CS14 | Pointer / memory diagram | In a Beat | M |
| CS15 | DFA/NFA builder with counterexamples | In a Beat | L |
| CS18 | Code completion fill-in | In a Beat | S |
| CS19 | Explain-this-line | Card or selection action | S |
| CS20 | Duck mode in card chat | Card or selection action | S |
| CS21 | Concurrency interleaving explorer | In a Beat | L |
| CS22 | Truth table with Compare | In a Beat | S |
| CS23 | Regex tester + counterexample | ⌘K only | S |
| CS24 | Git graph you drive | In a Beat | M |
| CS25 | Language-quirk watch-fors | Invisible | S |
| CS26 | Paper trace worksheet export | Import / export | S |

## Pack: Economics

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| SO3 | Curve-shift prediction | In a Beat | L |
| SO8 | Shift vs move-along classifier | In a Beat | S |
| SO25 | AD/AS & IS-LM shock simulator | In a Beat | L |
| SO26 | Cost curves × market structure | In a Beat | M |

## Pack: Languages

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| LA1 | Tap-to-gloss reader | Primary card | L |
| LA2 | Sentence mining (⌘M) | Card or selection action | M |
| LA4 | Paradigm drill with axis diagnosis | In a Beat | L |
| LA5 | Cloze on your own sentences | In a Beat | M |
| LA6 | Hover-parse | Card or selection action | M |
| LA7 | Pinnable grammar tables | Bank / Items | S |
| LA8 | Listening card | In a Beat | M |
| LA9 | Dictation with word-level diff | In a Beat | M |
| LA11 | Role-play with the fast model | Card or selection action | M |
| LA12 | Mark-don't-rewrite correction | Invisible | M |
| LA13 | Two-way translation block | In a Beat | M |
| LA14 | Character module | In a Beat | L |
| LA15 | Script primer | In a Beat | M |
| LA16 | Coverage meter / known-word estimate | Progress line | M |
| LA17 | Frequency-list / deck import | Import / export | S |
| LA18 | False-friend trap | In a Beat | S |
| LA19 | Part-of-speech & grammar-tag booster decks | ⌘K only | S |
| LA20 | Same sentence, new form | Invisible | M |
| LA21 | Graded rewriter | Card or selection action | M |
| LA22 | Reading while listening | Card or selection action | S |
| LA23 | "How do I say…" phrasebook | Bank / Items | S |
| LA29 | Grammar answers via the table | Invisible | S |
| LA30 | Text difficulty badge | Invisible | S |

## Pack: Law & government

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| SO4 | Law outline builder | Primary card | L |
| SO5 | MBE-style bank with per-option diagnostics | Bank / Items | M |
| SO6 | Elements checklist + rule-statement drill | In a Beat | M |
| SO10 | Case-brief card | Primary card | M |
| SO11 | Issue-spotting hypotheticals | In a Beat | L |
| SO13 | SCOTUS case cards + clause lookup | Bank / Items | M |
| SO15 | IRAC/CREAC essay scaffold | Card or selection action | M |
| SO29 | Syllabus/casebook → outline skeleton | Import / export | M |

## Pack: Life sciences & medicine

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| LS1 | Image-occlusion drill on *your* figures | Card or selection action | M |
| LS2 | Point-to-the-structure | In a Beat | M |
| LS3 | Anki .apkg import with history | Import / export | M |
| LS5 | Pathway / cycle builder | In a Beat | M |
| LS6 | Enzyme kinetics bench | In a Beat | M |
| LS7 | Staged clinical vignette | In a Beat | M |
| LS8 | Drug cards with hold parameters | Bank / Items | S |
| LS9 | Lab-value desk tool | Bank / Items | S |
| LS10 | Fill-in comparison matrix | In a Beat | S |
| LS11 | Three-level condensed reference | Bank / Items | M |
| LS12 | Q-bank misses → cards | Invisible | S |
| LS13 | Punnett workspace with traps | In a Beat | S |
| LS14 | Pedigree analyser | In a Beat | M |
| LS16 | Experimental-reasoning block | In a Beat | M |
| LS17 | Differential-diagnosis tree | In a Beat | M |
| LS18 | Concept map with typed links | In a Beat | L |
| LS19 | Mnemonic bank with provenance | Bank / Items | S |
| LS20 | Dose & unit-math calculator | ⌘K only | S |
| LS21 | Procedure sequences with a "check before you act" gate | In a Beat | S |
| LS22 | Trace-the-block | In a Beat | S |
| LS23 | Explain the mechanism before the answer appears | In a Beat | S |
| LS24 | Detail on demand, tied to the exam date | Bank / Items | S |
| LS25 | System map on the learning path | Progress line | M |
| LS26 | Night-before sheet | ⌘K only | S |
| LS28 | Watch-fors that point at the picture | Invisible | S |
| LS29 | Fresh-figure variants | Invisible | S |
| LS27 | Taxonomy tree | In a Beat | S |

## Pack: Math & statistics

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| MA3 | "Which formula/method?" drill | In a Beat | S |
| MA4 | Cheat-sheet builder under *your* exam's rules | ⌘K only | M |
| MA5 | Rebuild-the-sheet ladder | Bank / Items | S |
| MA7 | Stats calculators that say what the number *is* | ⌘K only | M |
| MA8 | Simulation sandbox with predict gate | In a Beat | M |
| MA9 | CI / p-value intuition tools | In a Beat | S |
| MA10 | Regression explorer | In a Beat | M |
| MA11 | Function-family explorer | In a Beat | M |
| MA12 | Matrix-as-transformation card | In a Beat | M |
| MA13 | Line-by-line manipulation checker | Invisible | M |
| MA14 | Math entry without LaTeX | Invisible | M |
| MA16 | Proof scaffold | In a Beat | M |
| MA17 | Proof-structure checker | Invisible | L |
| MA22 | "Which test / which theorem?" live tree | In a Beat | M |
| MA23 | Notation dictionary for your class | Settings | S |
| MA24 | Derivation on demand | Card or selection action | S |
| SO14 | p-value refutation module | In a Beat | S |
| SO19 | Chart & table reading drills | In a Beat | M |
| SO23 | "Read the output" drills | In a Beat | S |

## Pack: Music

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| HU21 | Ear training | In a Beat | M |
| HU22 | Roman-numeral & figured-bass checker | In a Beat | L |
| HU23 | Rhythm & meter drills | In a Beat | M |

## Pack: Physics & engineering

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| PH3 | Free-body diagram builder that tracks the *agent* | In a Beat | L |
| PH4 | Constants card | Bank / Items | S |
| PH5 | Schematic builder + local circuit solver | In a Beat | L |
| PH6 | Property tables with *visible* interpolation | Bank / Items | M |
| PH8 | Sanity-check gauntlet | In a Beat | M |
| PH10 | Multi-representation translation | In a Beat | L |
| PH11 | Misconception probes | In a Beat | M |
| PH12 | Simulation block on allowlisted engines | In a Beat | L |
| PH15 | Uncertainty budget | ⌘K only | M |
| PH16 | Ray-diagram builder | In a Beat | M |
| PH19 | Fit with uncertainty + residuals | In a Beat | M |
| PH21 | Diagram spot-error | In a Beat | S |
| PH22 | Energy bar charts with conservation check | In a Beat | S |
| PH24 | GRASS / IDEA problem spine | In a Beat | M |
| PH25 | Lab-report scaffold | Primary card | M |
| PH27 | Build the formula from dimensions | In a Beat | M |
| PH29 | Unit-system & gauge/absolute variants | Invisible | S |
| PH31 | Prelab prediction card | In a Beat | S |
| PH32 | Statics / truss solver | In a Beat | L |

## Pack: Writing & humanities

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| HU2 | Quote bank with fidelity check | Bank / Items | S |
| HU4 | AP DBQ/LEQ/SAQ rubric checklist | Card or selection action | M |
| HU5 | Argument map (Toulmin / pro-con) | In a Beat | M |
| HU6 | Reverse outline of the draft | Card or selection action | S |
| HU8 | Cite-it-or-cut-it audit | Card or selection action | S |
| HU9 | Citation formatter + Zotero by file | ⌘K only | M |
| HU10 | DBQ document packet | In a Beat | M |
| HU11 | Timeline & periodization | In a Beat | M |
| HU12 | Source-analysis frame | In a Beat | S |
| HU13 | Thesis workshop | In a Beat | S |
| HU14 | PEEL / quote-sandwich builder | In a Beat | S |
| HU15 | Device spotter | In a Beat | S |
| HU16 | Quote memorizer | Bank / Items | S |
| HU17 | Device & critical-vocabulary bank | Bank / Items | S |
| HU18 | Argument reconstruction & validity | In a Beat | M |
| HU19 | Thought-experiment explorer | In a Beat | S |
| HU20 | Artwork card | In a Beat | M |
| HU24 | Prosody helper | In a Beat | M |
| HU26 | Historiography comparison | In a Beat | S |
| HU27 | Comparison matrix that knows what's missing | In a Beat | S |
| HU28 | Cause-and-effect chain | In a Beat | M |
| HU29 | Descriptive readability readout | Card or selection action | S |
| HU30 | Peer review by file exchange | Import / export | M |
| HU31 | Rubric self-assessment before the teacher | Card or selection action | S |
| HU32 | Writing watch-fors | Invisible | S |
| HU33 | Commonplace book | Bank / Items | S |

## ADR first

| ID | Feature | Where it lives | Effort |
| --- | --- | --- | --- |
| X14 | Learner-code runner (decision needed) | Primary card | L |
| CO11 | Lecture capture, on device | Import / export | L |
| CO12 | Phone/tablet review-only pairing | Import / export | L |
| CS1 | code card + local runner | Primary card | L |
| CS16 | SQL sandbox | In a Beat | M |
| CS17 | Test-driven exercises | Primary card | M |
| CS28 | CSV data lab | Primary card | L |
| LA10 | Shadowing with your own recording | In a Beat | M |
| LA24 | Minimal pairs, "the system heard X" | In a Beat | M |
| LX10 | Hint depth & dwell as evidence | Invisible | S |
