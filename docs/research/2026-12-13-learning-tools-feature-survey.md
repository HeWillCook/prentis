# Learning-tools feature survey — candidate modules, blocks, desk tools and commands

*2026-12-13. Research input for sifting — nothing here is accepted. Where an idea touches an accepted decision it is flagged, not resolved.*

**Sift result:** 266 of 274 kept; see [kept features](2026-12-13-kept-features.md). X6, MA15, MA26, MA27, CO3, CO7, CO10 and CO21 were cut. Bare-letter keys in Part D are superseded by the [key rules](../superpowers/specs/2026-12-13-study-system-workflow.md#experience-architecture) in the workflow spec (⌘ chords globally, single keys only inside Practice and Sitting cards).

**Baseline:** the `t3/searchable-artifact-shortcuts` branch (ADR 12: ⌘S save-with-name, ⌘O quick open, ⌘K palette, slash commands, Notebook, per-card mini chat, self-arranging desk) on top of ADR 11 Beats and the local symbolic engine.

**How this was made.** Ten research slices, each run by an `opencode-go/deepseek-v4.1-flash` agent (variant `high`) with web search and fetch, working from a shared brief of the product rules. ~300 raw proposals came back, including a teardown of 20 study products and a sweep of student forums. I merged duplicates across slices, checked the load-bearing studies myself (see [Evidence ledger](#evidence-ledger)), cut or flagged anything that breaks a product rule, and grouped the rest. Reddit and some publishers blocked fetches, so some "student demand" evidence is from search excerpts.

**Legend**

| Tag | Meaning |
| --- | --- |
| **Cost** | `local` = 0 ms, no model · `fast` = per-card fast-model chat · `teacher` = full teacher turn (15–90 s) · `mixed` |
| **Check** | ✓ fully local key/rule check · ◐ partly local · ✗ not locally checkable (never counts as Independent) |
| **Effort** | S ≈ days · M ≈ 1–2 weeks · L ≈ multi-week / needs an engine |
| ★ | My pick: high leverage, strong evidence or asked for directly, low rule risk |
| ⚠ | Touches a product rule or accepted decision — read the note before keeping |

IDs (e.g. `X1`, `MA4`) are stable so you can sift by ID.

---

## Contents

1. [Start here — the twelve I would build first](#start-here)
2. [Part A — Cross-cutting primitives (build once, every subject uses them)](#part-a)
3. [Part B — Subject modules](#part-b)
   - [Math & statistics](#math) · [Physics, chemistry, engineering](#physics) · [Life sciences & medicine](#life) · [Computing](#computing) · [Humanities & writing](#humanities) · [Languages](#languages) · [Social science, economics, business, law](#social) · [Standardized tests & exam prep](#tests)
4. [Part C — Learning-science & accessibility layer](#part-c)
5. [Part D — Commands & shortcuts catalogue](#part-d)
6. [Part E — Competitor teardown](#part-e)
7. [Decisions these features force](#decisions)
8. [Consolidated cut list](#cuts)
9. [Evidence ledger](#evidence-ledger)

---

<a id="start-here"></a>
## 1. Start here — the twelve I would build first

These recur across many slices and turn most later features into small additions:

1. **X1 Reference Bank** (the formula bank, generalized): your requested feature. It also covers constants, grammar tables, drug cards, rule statements and definitions. `/f <name>` lookup, confirmation-gated capture, each entry linked to its source page.
2. **X2 Review queue:** spaced retrieval over cards, checkpoints *and* bank entries. Workload ceiling, no streaks.
3. **X3 Mistake ledger → watch-for suggestions:** diagnosed slips accumulate; repeats propose a note with evidence attached.
4. **X4 Quantity-aware answer box:** checks units, dimensions and sig figs locally. Every quantitative subject benefits.
5. **X5 Class contract** ("how my professor wants it"): notation, sign conventions, constant values, essay format and citation style. Both the teacher and the checker obey it. This directly answers your "teach it like my class did".
6. **X6 Confidence-before-check + calibration view:** one keystroke. It yields the "confidently wrong" signal, which is the clearest non-mastery evidence.
7. **X7 Mixed set (interleaving):** assembled from existing checkpoints, with no topic labels; you pick the method first.
8. **X9 Faded worked-example ladder:** fades from the last step. It appears in five slices.
9. **X12 Annotation layer on `document`:** highlight → tag → margin note → bank/quote/card.
10. **X11 Item + Sitting:** a timed, exam-faithful runner plus blind review. All test prep hangs off it.
11. **X10 Local engine allowlist:** shipped simulators and solvers (circuits, springs, titration, DFA, morphology). It is the Rule-3-safe route to rich interactivity.
12. **LX1 Accessibility panel + spoken math:** rule 6 requires it, and no slice found an existing equivalent in the product docs.

**Close behind, promoted by the competitor and demand research ([Part E](#part-e)):** CO1 answer lookup-shaped questions with no model, CO2 search across everything, and CO5 export to Anki, Markdown and PDF. Students abandon study tools over lock-in, wasted setup time, and review debt more than over missing features.

---

<a id="part-a"></a>
## 2. Part A — Cross-cutting primitives

These are infrastructure-shaped. Most were proposed independently by several slices; the ones that came from a single slice are still here because other features depend on them.

### X1 ★ Reference Bank — formulas, constants, tables, definitions, rules (the formula bank)

**Asked for by:** you. Independently proposed by the math, physics, languages ("pinnable grammar tables"), life sciences ("condensed reference", drug cards), social/law ("rule-and-formula bank") and test-prep ("reference parity sheet") slices.

- **Entry shape** (one local record per entry, portable with the subject folder):
  - name + aliases
  - body: LaTeX / table / rule text
  - symbols → meaning + units
  - **applies when / does not apply when**
  - **source** (uploaded file + page/equation number, or the Beat it came from)
  - "the mistake I made with this" (learner-written line, searchable)
  - related entries; practice link
  - status: `verified by me` / `draft, unverified`
- **Lookup:**
  - `/f atwood`, `/f NPV`, `/f integrating factor`
  - `⌘K` with a `f:` prefix
  - search by name, alias, symbol, or "when does this apply" words
  - pin to desk; hover symbols (reuses the `formula` block)
- **Capture:**
  - `⌘⇧A` on any `formula`/`table` block in a Beat
  - *equation-sheet import*: the teacher proposes entries from an uploaded page into a **verify queue**; one key confirms or edits. The symbolic engine flags dimensionally impossible or malformed transcriptions first.
  - rejected candidates are remembered so they aren't re-proposed
- **Variants by subject (same primitive):**
  - constants with per-course values
  - grammar/paradigm tables
  - drug cards
  - legal elements + rule statements
  - pKa/E° tables
  - notation dictionary
  - SCOTUS cases
  - CFA/AICPA standards
- **Built on top:**
  - recall drill: name→formula, formula→name, blank the meaningful symbol (LX15)
  - "which formula?" discrimination drill (MA3)
  - cheat-sheet builder under your exam's rules (MA4)
  - "rebuild the sheet from memory" ladder (MA5)
  - reference-parity sheet: "provided on test day" vs "must memorize" (TP11)
- **Cost/Check:** teacher only for extraction; local for everything else. ◐ local check (dimension and syntax checks; applicability is a human judgement). **Effort M.**
- ⚠ **Rule 3:** extracted or model-written entries are untrusted data. Unsourced entries render as `draft, unverified` and are **excluded from hints and from checker keys** until confirmed.
- **Evidence:**
  - The AP physics equation sheets list equations with almost no applicability guidance, which is why misuse persists ([AP Physics 1 sheet](https://apcentral.collegeboard.org/media/pdf/ap-physics-1-equations-sheet.pdf)).
  - Retrieval beats re-reading a sheet ([Dunlosky 2013](https://www.aft.org/ae/fall2013/dunlosky)).

### X2 ★ Review queue (spaced retrieval over everything gradable)

- **What it is:** one local scheduling record per gradable object (card, checkpoint, bank entry, error-log item, mined sentence). A queue card pulls 5–20 due items and renders each **in its own module type**.
- **Rules:**
  - Only an Independent result (clean local key match, no hint) extends the interval. ⚠ Under ADR 8, once an answer is seen it can never again be Independent, and ADR 12 practice copies record no evidence. Review therefore needs fresh variants or a new *retention* evidence kind; see the workflow spec.
  - A daily **workload ceiling** replaces streaks: "12 due, ~8 min".
  - Deferral is one key and accumulates no "review debt".
- **Scheduler:** start with a fixed ladder; fit FSRS only once history exists.
- **Imports:** Anki `.apkg` with review history kept (LS3). Card templates are **never** executed.
- **Cost:** local. **Check:** ✓. **Effort M** (L with FSRS fitting).
- **Evidence:**
  - [Dunlosky 2013](https://www.aft.org/ae/fall2013/dunlosky) rates practice testing and distributed practice the only *high-utility* techniques.
  - Medicine: double-spaced 62.2% vs 51.8% among 26,258 physicians ([Price 2025](https://pubmed.ncbi.nlm.nih.gov/39250798/)).
  - Languages: a meta-analysis finds expanding vs equal spacing roughly equal, so a simple scheduler is fine ([Language Learning meta-analysis](https://onlinelibrary.wiley.com/doi/10.1111/lang.12479)).
  - FSRS predicts recall better than SM-2 ([benchmark](https://expertium.github.io/Benchmark.html)). Its "20–30% fewer reviews" figure is **simulation only — don't quote it**.

### X3 ★ Mistake ledger → suggested watch-for notes

- **What it is:** every diagnosed slip goes to a local ledger. A slip is a sign flip, missing +C, unit dropped, account on the wrong side, wrong person/tense axis, a distractor chosen, or a third-law pair on one body. Each ledger row stores `{slipClass, item, topic, date, hintDepth}`.
- **Threshold:** at ≥3 occurrences, the Notebook shows a **draft** note with the evidence rows linked, e.g. "dropped units on 6 of 9 torque problems". The learner keeps, edits or dismisses it.
- **Other uses:** the ledger seeds mixed sets and review, and can pre-seed "watch-fors for the *next* topic" from a misconception library.
- **Cost:** local. **Check:** ✓ as bookkeeping. **Effort S–M.**
- ⚠ **Rule 4:** wording must describe the work, never the learner. Counts are learner-owned and dismissible. No "error score".
- **Evidence:** elaborated, task-focused feedback beats verification ([Shute 2008](https://journals.sagepub.com/doi/full/10.3102/0034654307313795)). Misconception clusters persist through conventional instruction ([Hestenes 1992](https://gwern.net/doc/science/physics/1992-hestenes.pdf)).

### X4 ★ Quantity-aware answer box

- **What it accepts:** `4.2 m/s^2`, `8.314 J/(mol*K)`.
- **What it checks locally:**
  - the dimension vector
  - unit conversion
  - the class's sig-fig rule
  - constant values from X5
- **Feedback is specific:** "dimensions are N·m², torque needs N·m".
- **Input:** `Tab` opens a fuzzy unit picker; a plain number still works.
- **Storage:** each attempt stores its unit and sig-fig state, which feeds X3.
- **Fresh-number variants** gain an axis for SI / imperial / cgs and gauge / absolute (PH29).
- **Cost:** local. **Check:** ✓. **Effort M.**
- **Evidence:**
  - Pearson Mastering separates "unit not recognised" and "sig figs" from "incorrect" ([docs](https://help.pearsoncmg.com/mastering/student/standalone/TopicsStudent/answer_feedback.htm)).
  - In a PER survey of 53 students, up to half did not see that equations adapt across unit systems ([PER-Central](https://www.per-central.org/items/detail.cfm?ID=15453)).

### X5 ★ Class contract ("how my professor wants it")

- **Contents:** one short per-subject form, fillable by the teacher from uploads and confirmed by the learner:
  - notation
  - sign conventions (e.g. W = −∫P dV vs +)
  - which constant values (g = 9.8 vs 9.81)
  - rounding / sig-fig rule
  - essay frame (IRAC vs CREAC, PEEL)
  - citation style
  - preferred methods and pet phrases
- **Who reads it:** both the teacher prompt **and the local checker**. An answer that is right under the other convention is diagnosed as "right physics, other convention" instead of wrong.
- **Cost:** mixed. **Check:** ✓ for the checker side. **Effort S.**
- **Proposed by:** physics, social/law and math ("notation dictionary that follows your class").
- ⚠ The contract is convention, not cognition. Never infer a learner trait from it (rule 4).

### X6 ★ Confidence before the check + calibration view

- **Commit before the field unlocks:** `1` guessing · `2` fairly sure · `3` certain.
- **Storage:** confidence is stored beside the outcome and **never merged into mastery**.
- **Calibration view:** a plain table of confidence × outcome with three named patterns: "sure and wrong (7, all series solutions)", "unsure and right", "no pattern yet". No composite score.
- **Cost:** local. **Check:** ✓. **Effort S.**
- **Evidence:** visible-answer study inflates judgments of learning ([Koriat & Bjork 2005](https://bjorklab.psych.ucla.edu/wp-content/uploads/sites/13/2016/07/Koriat_RBjork_2005.pdf)). Learners rely on fluency cues ([Bjork, Dunlosky & Kornell 2013](https://www.annualreviews.org/content/journals/10.1146/annurev-psych-113011-143823)).
- Test prep adds an *answer-change ledger* (TP14) and *speed × accuracy matrix* (TP23) on the same data.

### X7 ★ Mixed set (interleaved practice)

- **What it is:** a `mixed` card of 6–10 items drawn from at least 3 topics in the subject's own checkpoints.
  - No two consecutive items share a method.
  - **No topic labels.** The learner picks the method first (`classify`, keys `1`–`5`), then solves.
  - A discrimination log records which pairs get confused.
- **Cost:** local. **Check:** ✓. **Effort M.**
- **Evidence:** cluster RCT with 54 classes and 787 students: interleaved 61% vs blocked 38% on a delayed test, *d* = 0.83, meets WWC standards without reservations ([WWC](https://ies.ed.gov/ncee/wwc/Study/88770)).
- **Proposed by:** math, life sciences, computing and learning science.

### X8 Pretest / predict-first gate

- **What it is:** three questions before a lesson that you are *not* expected to get, with commit-then-reveal. "No idea" is a valid answer.
- **Cost:** teacher for items; the gate is local. **Check:** ✓. **Effort S.**
- ⚠ **Rule 2** is the design: the copy must say "a guess is not an attempt".
- **Evidence:** failed retrieval attempts before reading improved later recall, *d* ≈ 1.1 vs extended study ([Richland, Kornell & Kao 2009](https://psycnet.apa.org/fulltext/2009-14440-005.html)). A later review puts the pretesting effect at *d* ≈ 1.0 for tested content and ≈ 0.2 for untested content (secondhand). Same family as `predict`, PRIMM in computing, and the prelab card (PH31).

### X9 ★ Faded worked-example ladder

- **What it is:** one problem rendered 3–4 times: fully worked → last step hidden → last two hidden → setup only.
  - Hidden steps become locally checked inputs.
  - Subgoal labels are visible (computing).
  - "More help" is never locked.
- **Cost:** local check; the teacher authors once. **Check:** ✓ per step. **Effort M.**
- **Evidence:** backward fading improves transfer ([ED566953](https://files.eric.ed.gov/fulltext/ED566953.pdf)). Guidance should fade with expertise ([Kalyuga](https://www.uky.edu/~gmswan3/EDC608/Kalyuga2007_Article_ExpertiseReversalEffectAndItsI.pdf)).
- **Proposed by:** math, physics, computing, social (accounting cycle) and learning science.

### X10 ★ Local engine allowlist (the Rule-3-safe route to rich interactivity)

- **Principle:** the app ships a fixed set of deterministic engines. The teacher only emits **declarative parameters**. No generated code, HTML or scripts are ever run.
- **Candidate engines, all cited below:**
  - mass-spring / projectile with drag / collision
  - RC/RL and DC circuit solver
  - ideal-gas piston, titration curve, thin-lens bench
  - ICE / equilibrium solver, equation balancer
  - enzyme kinetics
  - Punnett / pedigree
  - supply-demand / AD-AS / IS-LM / cost curves, TVM / NPV
  - DFA/NFA, regex, truth table, recursion tree, git graph
  - morphology / paradigm tables
  - stats calculators, regression
  - matrix transform, function families
- **Gating:** each engine gets a `predict` gate before reveal. PhET's research says students won't explore usefully without a reason to ([PhET](https://phet.colorado.edu/en/research)).
- **Effort:** each engine S–L; the framework M.

### X11 Item & Sitting (timed practice objects)

- **Objects:**
  - **Item:** stem, choices, key, per-distractor rationale, type tag, source.
  - **Sitting:** a timed, test-day-faithful run with section rules, allowed tools and reference sheet.
- **Uses:** they underpin the question bank, blind review, the pacing report and MBE/CPA/AP/SAT practice.
- **Cost:** local. **Check:** ✓. **Effort M.** Detailed in [test prep](#tests).
- ⚠ **Copyright:** never ingest commercial banks. Only the learner's own uploads and teacher-drafted items are allowed.

### X12 ★ Annotation layer on `document`

- **What it is:** highlight → tag → margin note on uploaded PDFs/texts. Any highlight can become a bank entry (X1), a quote (HU2), a card, a law-outline line or a mined sentence (LA2).
- **Supporting views:** tap-to-gloss and hover-parse (languages), and image occlusion on figures (life sciences).
- **Cost:** local. **Check:** — (not graded). **Effort M.**
- **Proposed by:** humanities, languages, life sciences and law.

### X13 Item-level "explain the distractor" feedback

- **What it is:** every authored wrong option carries the named reason it's wrong, e.g. "B fails the reliance element". The reason shows instantly on selection, and the choice feeds X3.
- **Cost:** teacher authors; display is local. **Check:** ✓. **Effort S.**
- **Evidence:** elaborated feedback beats verification-only ([Shute 2008](https://journals.sagepub.com/doi/full/10.3102/0034654307313795)); a Van der Kleij et al. meta-analysis puts it at *d* ≈ 0.49 (secondhand). Precedent: the Quimbee and UWorld explanation model.

### X14 Learner-code runner (decision needed)

- **What it is:** a Pyodide (and SQLite) Web Worker that runs **the learner's own code only**, with no network, no JS bridge and a time cap.
- **What it unlocks:** CS1/CS2, data labs and the stats code that intro courses expect.
- ⚠ **Rule 3 strain:** it is not model code, but it is still execution. **Needs its own ADR** before anything in [Computing](#computing) that depends on it.
- **Effort:** L. **Precedent:** PyodideU reached 10k students ([SIGCSE 2024](https://dl.acm.org/doi/10.1145/3626252.3630913)).

### X15 `draft` card (learner writing as a first-class desk object)

- **What it is:** the learner's own essay, lab report, brief, proof or translation, versioned locally.
- **Coaches attach:**
  - rubric checklist
  - reverse outline
  - cite-it-or-cut-it audit
  - **feedback-only** coach with a local ghostwriting guard: the coach may not emit any run of 6+ words that isn't a quote from the learner's draft
- **Cost:** mixed. **Check:** ◐ structure only. **Effort M.**
- **Proposed by:** humanities, law, science labs and languages ("mark, don't rewrite").

### X16 Plan for today / backward plan / return dates

- **Overview section:** one recommended next step, why now, about how long, plus a break or "set aside" option.
- **Backward plan:** built from an exam date, holding the last block for full sittings.
- **Return dates:** parked steps and errors return on forgetting-based dates, not a review debt you can fail.
- **Cost:** local. **Check:** — (not graded). **Effort M.**
- ⚠ **Rule 4:** no guilt lines and no streaks.
- **Evidence:** IES practice guide Recommendation 6, evidence rated *low* ([IES 2007](https://ies.ed.gov/ncee/wwc/Docs/practiceguide/20072004.pdf)). Implement it as structure, not as a claim.

---

<a id="part-b"></a>
## 3. Part B — Subject modules

Items already covered in Part A are not repeated; each table starts with a line naming what was merged there. Raw reports: see the end of the [Evidence ledger](#evidence-ledger).

<a id="math"></a>
### Math & statistics (HS algebra → calc → linear algebra → proofs → intro/AP stats)

*Merged into Part A: MA1–2 → X1 · MA6 → X9 · MA18 → X3 · MA19 → X4 · MA20 → X7.*

| ID | Feature | What it does | Shape · Cost · Check · Effort | Evidence / note |
| --- | --- | --- | --- | --- |
| MA3 ★ | "Which formula/method?" drill | A problem shows; you pick the method or bank entry before solving; confusions are logged | `classify` ext · local · ✓ · S | Discrimination is the skill interleaving trains ([WWC](https://ies.ed.gov/ncee/wwc/Study/88770)) |
| MA4 | Cheat-sheet builder under *your* exam's rules | Page/side limit, allowed contents; assembled from the bank; print/PDF | desk tool · local · — · M | Building the sheet is itself retrieval if done from memory first |
| MA5 | Rebuild-the-sheet ladder | Reproduce your sheet from blank → first-letter → cloze; diff against the bank | bank drill · local · ✓ · S | Retrieval > re-reading ([Dunlosky](https://www.aft.org/ae/fall2013/dunlosky)) |
| MA7 | Stats calculators that say what the number *is* | t/z/χ² tests, CIs, power; each output has a one-line plain meaning + what it does *not* license | desk tool · local · ✓ · M | p-value misreadings are near-universal (see SO14) |
| MA8 | Simulation sandbox with predict gate | Sampling distributions, CLT, bootstrap, coin/dice; commit a prediction first | X10 engine · local · ✓ · M | PhET guidance finding ([PhET](https://phet.colorado.edu/en/research)) |
| MA9 | CI / p-value intuition tools | "100 intervals, how many capture μ?" live; misconception statements to refute | engine + `spot-error` · local · ✓ · S | See SO14 |
| MA10 | Regression explorer | Drag points; residuals, leverage, influence, R² update live | `curve` ext · local · ✓ · M | — |
| MA11 | Function-family explorer | Sliders for a, b, h, k; detected landmarks (roots, asymptotes, extrema) labelled | `curve` ext · local · ✓ · M | Desmos precedent |
| MA12 | Matrix-as-transformation card | A grid deforms under the matrix; eigenvectors stay on their line; det = area | new visual · local · ✓ · M | 3Blue1Brown-style precedent |
| MA13 ★ | Line-by-line manipulation checker | Each algebra line is checked for equivalence with the previous one; illegal moves are *named* ("divided by x, may be 0") | `derivation` ext · local · ✓ · M | Uses the existing symbolic engine |
| MA14 ★ | Math entry without LaTeX | Typed `sqrt(x)/2` → live render; palette; keyboard templates | input · local · — · M | Barrier for most HS learners |
| MA15 | Handwriting / page photo, checked locally first | Pen/tablet input recognised on-device; sent to the model only on request | input · local/fast · ◐ · L | ⚠ Rule 5: never auto-upload; camera is explicit |
| MA16 | Proof scaffold | Claim → definitions → strategy (direct / contrapositive / induction / contradiction) → lines | new module · teacher · ◐ · M | — |
| MA17 | Proof-structure checker | Flags unused hypotheses, an induction with no base case, circular steps | `MA16` ext · local · ◐ · L | — |
| MA21 | Fresh-number variants per problem family | The local engine regenerates numbers and recomputes the key; "same problem, new numbers" is one key | `checkpoint` ext · local · ✓ · S | Extends the existing fresh-number variants to every family |
| MA22 | "Which test / which theorem?" live tree | Decision tree (stats tests, convergence tests, integration techniques); you walk it per problem | `classify` + diagram · local · ✓ · M | — |
| MA23 | Notation dictionary for your class | The professor's symbols ↔ the textbook's; feeds X5 | bank variant · mixed · — · S | — |
| MA24 | Derivation on demand | Any bank entry → "why is this true?" opens a `derivation` Beat | teacher behavior · teacher · ◐ · S | — |
| MA25 | Timed set under the real exam's sheet rules | Uses X11 with *your* sheet visible or hidden as the exam allows | X11 · local · ✓ · S | — |
| MA26 | Graphs you can hear | Sonified curves + spoken math (see LX2) | a11y · local · — · M | Required by rule 6 |
| MA27 | Graphing-calculator emulation (TI-84 keystrokes) | Teaches the exact keystrokes for AP/SAT; replays your sequence | `steps` + keypad · local · ✓ · M | My addition; same pattern as SO2 (BA II Plus) |

<a id="physics"></a>
### Physics, chemistry, engineering

*Merged into Part A: PH1 → X4 · PH2, PH26, PH28 → X1 · PH9 → X9 · PH20 → X5 · PH30 → X3.*

| ID | Feature | What it does | Shape · Cost · Check · Effort | Evidence / note |
| --- | --- | --- | --- | --- |
| PH3 ★ | Free-body diagram builder that tracks the *agent* | Every force needs an agent (Earth, rope, surface…); flags "force of motion", third-law pairs on one body, a net force that disagrees with *a* | `sketch` ext · local · ◐ · L | [Hestenes FCI](https://gwern.net/doc/science/physics/1992-hestenes.pdf) |
| PH4 | Constants card | g, R, k, N_A, h…; per-course value toggle read by X4 | bank variant · local · ✓ · S | [AP sheet](https://apcentral.collegeboard.org/media/pdf/ap-physics-2-equations-sheet.pdf) |
| PH5 ★ | Schematic builder + local circuit solver | Keyboard-drawn DC/RC/RL circuits; live meters; "check my KCL" names the node that disagrees | new module · local · ✓ · L | PhET CCK, Falstad. No op-amps/AC at v1 |
| PH6 | Property tables with *visible* interpolation | Steam, materials, atmosphere; shows the bracketing cells and the formula; gauge vs absolute explicit | desk tool · local · ✓ · M | Students build their own interpolators (r/EngineeringStudents) |
| PH7 | Stoichiometry & ICE-table workspace | Change row derived from coefficients; quadratic solve; small-x validity flagged | new module · local · ✓ · M | [ChemEdX](https://www.chemedx.org/blog/rethinking-stoichiometry) |
| PH8 ★ | Sanity-check gauntlet | After an answer: units / sign / magnitude / limiting cases (m→∞, θ→0); records which you skipped | Beat block · local · ✓ · M | [PRPER solution-evaluation study](https://link.aps.org/doi/10.1103/rsh8-1ftk) (abstract only) |
| PH10 | Multi-representation translation | Words / graph / equation / diagram with one hidden; you fill it; the slider links all panes | Beat block · local · ✓ · L | [PRST-PER 2006](https://link.aps.org/doi/10.1103/PhysRevSTPER.2.010106) |
| PH11 | Misconception probes | Freshly authored forced-choice items mapped to known clusters; a distractor choice → watch-for | `quiz` variant · teacher · ✓ · M | ⚠ The FCI itself is faculty-licensed — [PhysPort](https://www.physport.org/assessments/FCI). Probe ≠ grade |
| PH12 ★ | Simulation block on allowlisted engines | Spring, RC, projectile+drag, piston, titration, lens, collision; predict gate | X10 · local · ✓ · L | [PhET research](https://phet.colorado.edu/en/research) |
| PH13 | pKa / E° / Ksp lookups | Value + solvent + source; compare two acids → predict direction | bank variant · local · ✓ · S | [Reich tables](https://organicchemistrydata.org/hansreich/resources/pka/) |
| PH14 | Equation balancer + redox half-reactions | Integer solve; names the unbalanced element if you entered coefficients | desk tool · local · ✓ · S | — |
| PH15 | Uncertainty budget | Type A/B table → root-sum-square; contribution chart ("the stopwatch is 78%") | desk tool · local · ✓ · M | [Deardorff dissertation](https://users.physics.unc.edu/~deardorf/uncertainty/dissertation.pdf) |
| PH16 | Ray-diagram builder | Three principal rays checked; drawn image vs lens-equation image | `sketch` ext · local · ✓ · M | — |
| PH17 | VSEPR trainer | Assemble bonds and lone pairs → domains → geometry/angle; rotatable | Beat block · local · ✓ · M | — |
| PH18 ★ | Arrow-pushing trainer | Curved arrows by keyboard; local electron/charge/valence bookkeeping marks the bad atom | new module · mixed · ◐ · L | Reddit: "how do I check arrow pushing without a human?"; ochemfun precedent |
| PH19 | Fit with uncertainty + residuals | (x, y, σ) → slope ± SE, residual panel, through-origin test | `curve` ext · local · ✓ · M | — |
| PH21 | Diagram spot-error | Tap the impossible arrow, branch, ray or over-valent atom | `spot-error` ext · local · ✓ · S | — |
| PH22 | Energy bar charts with conservation check | K, U_g, U_s, E_th columns; totals must match | `bars` ext · local · ✓ · S | Modeling Instruction (cite unverified) |
| PH23 | Periodic table in ⌘K | `Na molar mass`; trends plotted across a period/group | bank + command · local · ✓ · S | ptable precedent |
| PH24 | GRASS / IDEA problem spine | Given / Required / Analyze (commit the principle) / Solve / Sanity check | `steps` ext · local · ◐ · M | — |
| PH25 | Lab-report scaffold | Claim–evidence spine linked to PH15; "reviewed by teacher", never Independent | X15 variant · teacher · ◐ · M | — |
| PH27 | Build the formula from dimensions | Propose exponents; exact dimensional check; shows what units can't fix | Beat block · local · ✓ · M | [IJMEST 2025](https://www.tandfonline.com/doi/full/10.1080/0020739X.2025.2590521) |
| PH29 | Unit-system & gauge/absolute variants | The same problem in SI / imperial / cgs or gauge / absolute; key recomputed locally (`/imperial`) | X4 + variants · local · ✓ · S | Up to half of students miss unit adaptability ([PER-Central](https://www.per-central.org/items/detail.cfm?ID=15453)) |
| PH31 | Prelab prediction card | Commit what/roughly how much/least reliable reading; compared later with your own data | `predict` · teacher · ◐ · S | — |
| PH32 | Statics / truss solver | Method of joints/sections with a local equilibrium check per joint | X10 engine · local · ✓ · L | Engineering core; my addition |

<a id="life"></a>
### Life sciences & medicine (bio, AP Bio, anatomy, biochem, genetics, nursing, pre-med/MCAT, USMLE)

*Merged into Part A: LS4 → X2 · LS15 → X7 · LS30 → X13.*

| ID | Feature | What it does | Shape · Cost · Check · Effort | Evidence / note |
| --- | --- | --- | --- | --- |
| LS1 ★ | Image-occlusion drill on *your* figures | Mask labels on an uploaded diagram; recall each; due in X2 | `cards` ext · local · ✓ · M | Anki Image Occlusion is a top med-student add-on |
| LS2 | Point-to-the-structure | Name shown → click the region (no typing) | Beat block · local · ✓ · M | Keyboard path: region list |
| LS3 ★ | Anki `.apkg` import with history | Keep intervals; never run card templates/JS | import · local · ✓ · M | ⚠ Rule 3: render fields as text only |
| LS5 | Pathway / cycle builder | Order the steps, then add regulators; edges are checked | new module · local · ✓ · M | Krebs, glycolysis, signalling |
| LS6 | Enzyme kinetics bench | Km/Vmax; inhibitor types on Michaelis-Menten + Lineweaver-Burk | X10 engine · local · ✓ · M | — |
| LS7 | Staged clinical vignette | History → commit a differential → labs drop → revise | new module · teacher · ◐ · M | Mirrors USMLE/NCLEX case structure |
| LS8 | Drug cards with hold parameters | Class, mechanism, *hold if…*, key interactions, monitoring | bank variant · mixed · ◐ · S | Nursing demand |
| LS9 | Lab-value desk tool | Reference ranges + units (SI/US) + what high/low suggests | bank variant · local · ✓ · S | — |
| LS10 | Fill-in comparison matrix | Mitosis vs meiosis, drug classes; empty cells are recall; "you haven't filled X" | `table` ext · local · ✓ · S | Same as HU27 |
| LS11 | Three-level condensed reference | One-liner → exam level → full detail, per topic | `reference` ext · teacher · — · M | — |
| LS12 | Q-bank misses → cards | A missed item becomes a card + marks the reference section | X11 + X2 · local · ✓ · S | UWorld→Anki workflow is standard |
| LS13 | Punnett workspace with traps | Gamete formation checked; sex-linked and independent-assortment traps | X10 · local · ✓ · S | — |
| LS14 | Pedigree analyser | Infer the mode of inheritance, then compute probabilities | X10 · local · ✓ · M | — |
| LS16 | Experimental-reasoning block | Passage/figure → IV/DV/control → which conclusion is supported (MCAT CARS/BBLS style) | Beat block · teacher · ✓ · M | Same family as SO9 |
| LS17 | Differential-diagnosis tree | Discriminating features as branches; walk it for a vignette | diagram + `classify` · teacher · ✓ · M | — |
| LS18 | Concept map with typed links | Nodes + typed edges (causes / inhibits / part-of); checked against a key map | new module · mixed · ◐ · L | — |
| LS19 | Mnemonic bank with provenance | Your and the teacher's mnemonics, with the limits of each mnemonic noted | bank variant · local · — · S | ⚠ Keyword mnemonics rated low utility (Dunlosky); keep optional |
| LS20 | Dose & unit-math calculator | mg/kg, drip rates, dimensional analysis with visible steps | X4 ext · local · ✓ · S | Nursing dosage-calc exams |
| LS21 | Procedure sequences with a "check before you act" gate | Ordered steps; safety checks must be committed | `steps` ext · local · ✓ · S | — |
| LS22 | Trace-the-block | "Enzyme X is inhibited — what accumulates?" on a pathway | LS5 ext · local · ✓ · S | — |
| LS23 | Explain the mechanism before the answer appears | Type or pick the mechanism first; the answer unlocks after | `predict` ext · teacher · ◐ · S | Same family as X8 / LX11 |
| LS24 | Detail on demand, tied to the exam date | The reference collapses to exam-level detail as the exam approaches; expand anytime | LS11 ext · local · — · S | — |
| LS25 | System map on the learning path | Organ system as a navigable `diagram` | `diagram` ext · local · — · M | — |
| LS26 | Night-before sheet | Composed from pinned items + top watch-fors + last misses | desk tool · local · — · S | — |
| LS28 | Watch-fors that point at the picture | A watch-for note links to the exact region of a figure, not just text | X3 + LS1 · local · — · S | — |
| LS29 | Fresh-figure variants | Genetics crosses and kinetics plots with new numbers/figures, key recomputed | X10 · local · ✓ · S | — |
| LS27 | Taxonomy tree | Organisms/drug classes as a collapsible tree with recall | `diagram` ext · local · ✓ · S | — |

<a id="computing"></a>
### Computing (CS1/CS2, AP CSA/CSP, data structures & algorithms, theory, systems, interviews)

*Merged into Part A: CS7 → X9. CS1 depends on X14.*

| ID | Feature | What it does | Shape · Cost · Check · Effort | Evidence / note |
| --- | --- | --- | --- | --- |
| CS1 | `code` card + local runner | Learner code only (X14) | new module · local · ✓ · L | ⚠ Needs an ADR |
| CS2 ★ | Trace table | Fill variable values per line; locally checked | Beat block · local · ✓ · M | Tracing + explaining ≈ 46% of the variance in code writing ([Lopez 2008](https://dl.acm.org/doi/10.1145/1404520.1404531)) |
| CS3 ★ | Predict the output | Commit, then see a stored trace (no execution needed) | `predict` ext · local · ✓ · S | PRIMM, 493 students ([CSE 2019](https://www.tandfonline.com/doi/full/10.1080/08993408.2019.1608781)) |
| CS4 ★ | Parsons problems (+ faded) | Reorder lines with distractors | Beat block · local · ✓ · M | Faded Parsons beat writing and tracing ([CHI 2021](https://dl.acm.org/doi/10.1145/3411764.3445228)); replication thin |
| CS5 | Stored-trace stepper | Stack/heap visualization over a pre-computed trace | new visual · local · — · M | Python Tutor, 10M+ users |
| CS6 | Two-stage find-the-bug | Pick the line, then pick or type the fix | `spot-error` ext · local · ✓ · S | — |
| CS8 | Pattern catalogue + "which pattern?" | `/patterns`; sliding window, two pointers, BFS…; classify drill | bank + `classify` · local · ✓ · M | NeetCode precedent |
| CS9 | Problem log with clean-solve replay | Only an Independent re-solve extends the interval | X2 variant · local · ✓ · M | Strong r/leetcode demand |
| CS10 | DP table filler | Each next cell is checked against the recurrence | `table` ext · local · ✓ · M | VisuAlgo |
| CS11 | Algorithm animation with prediction gates | Sorting/graph search; predict the next state before it animates | `sketch` ext · local · ✓ · M | Engagement > animation ([Hundhausen](https://www.sciencedirect.com/science/article/abs/pii/S1045926X02902375)) |
| CS12 | Big-O drill with a growth table | Classify snippets; see n = 10…10⁶ growth | `classify` · local · ✓ · S | — |
| CS13 | Recursion tree / call stack, grown by prediction | — | new visual · local · ✓ · M | — |
| CS14 | Pointer / memory diagram | Aliasing detected by rule | new visual · local · ✓ · M | — |
| CS15 | DFA/NFA builder with counterexamples | Bounded-corpus diff shows a string your automaton gets wrong | new module · local · ✓ · L | Automata Tutor ([TOCHI](https://dl.acm.org/doi/10.1145/2723163)) |
| CS16 | SQL sandbox | Seeded in-memory SQLite; checked by row-set equality | new module · local · ✓ · M | ⚠ Smaller Rule-3 strain (SQL only) |
| CS17 | Test-driven exercises | Tests revealed one at a time | CS1 ext · local · ✓ · M | Exercism precedent |
| CS18 | Code completion fill-in | Blank in a snippet; exact or equivalent match | `checkpoint` ext · local · ✓ · S | — |
| CS19 | Explain-this-line | Keyword rubric locally, fast chat as fallback; never Independent | Beat block · mixed · ◐ · S | — |
| CS20 ★ | Duck mode in card chat | Questions only; code blocks structurally rejected; "Reveal" marks the item as seen | chat mode · fast · — · S | CS50 Duck ([paper](https://cs.harvard.edu/malan/publications/fp0627-liu.pdf)) |
| CS21 | Concurrency interleaving explorer | Schedule threads to break an invariant | X10 · local · ✓ · L | Deadlock Empire |
| CS22 | Truth table with Compare | — | `table` ext · local · ✓ · S | — |
| CS23 | Regex tester + counterexample | Explained match; bounded counterexample | desk tool · local · ✓ · S | — |
| CS24 | Git graph you drive | Predict where HEAD/branches move | X10 · local · ✓ · M | Learn Git Branching |
| CS25 | Language-quirk watch-fors | A note only after two trips | X3 variant · local · ✓ · S | [26 recurring mistakes](https://dl.acm.org/doi/10.1145/2401796.2401799) |
| CS26 | Paper trace worksheet export | PDF + answer key; type the grid back to check | export · local · ✓ · S | For paper-based exams (AP CSA FRQ) |
| CS27 | No-run mock interview | Pausable clock; you talk through, then compare | X11 variant · mixed · ◐ · S | — |
| CS28 | CSV data lab | Answer key derived from *your* CSV via the runner | CS1 ext · local · ✓ · L | Depends on X14 |

<a id="humanities"></a>
### Humanities & writing (English/lit, history, philosophy, art history, music theory, AP Lang/Lit/History)

*Merged into Part A: HU1 → X12 · HU3 → X15.*

| ID | Feature | What it does | Shape · Cost · Check · Effort | Evidence / note |
| --- | --- | --- | --- | --- |
| HU2 ★ | Quote bank with fidelity check | Quotes anchored to the source location; a local diff flags misquotes | bank variant · local · ✓ · S | — |
| HU4 ★ | AP DBQ/LEQ/SAQ rubric checklist | Live point-by-point (thesis, context, evidence, sourcing, complexity) over your draft | X15 coach · mixed · ◐ · M | College Board rubrics are public |
| HU5 | Argument map (Toulmin / pro-con) | Claim–ground–warrant–rebuttal; structure checks (orphan claims, no rebuttal) | new module · local · ◐ · M | — |
| HU6 | Reverse outline of the draft | One line per paragraph; spot drift and duplication | X15 view · mixed · ◐ · S | — |
| HU7 ★ | Feedback-only writing coach | Comments and questions only; local guard blocks 6+-word runs not quoted from your draft | teacher behavior · teacher · — · M | ⚠ The guard is the point; Graham & Perin: strategy instruction 0.82 vs grammar −0.32 |
| HU8 | Cite-it-or-cut-it audit | Every claim sentence → a source or a flag; paraphrase-overlap meter | X15 coach · local · ◐ · S | — |
| HU9 | Citation formatter + Zotero by file | MLA/APA/Chicago; import/export RIS/BibTeX files (no live Zotero) | desk tool · local · ✓ · M | — |
| HU10 | DBQ document packet | Bucket the docs; HIPP exactly two; the checklist counts | new module · local · ✓ · M | — |
| HU11 | Timeline & periodization | Events on a scale; "which period is this?" recall | new visual · local · ✓ · M | — |
| HU12 | Source-analysis frame | SOAPSTone / HIPP / OPCVL as a guided ladder | `steps` ext · teacher · ◐ · S | — |
| HU13 | Thesis workshop | Three candidate theses; choose one with reasons | Beat block · teacher · ◐ · S | — |
| HU14 | PEEL / quote-sandwich builder | Slots for point, evidence, explain, link | X15 coach · local · ◐ · S | — |
| HU15 | Device spotter | Tap the trope in a real line | `spot-error` ext · local · ✓ · S | — |
| HU16 ★ | Quote memorizer | Cloze → first-letter ladder → bare prompt; due in X2 | bank drill · local · ✓ · S | Closed-book lit exams |
| HU17 | Device & critical-vocabulary bank | Definitions + your own example; retrieval, not rereading | bank variant · local · ✓ · S | — |
| HU18 | Argument reconstruction & validity | Premises/conclusion; checks formal validity locally (propositional) | new module · local · ◐ · M | Philosophy |
| HU19 | Thought-experiment explorer | Vary the case parameters; record your intuition per variant | Beat block · teacher · — · S | — |
| HU20 | Artwork card | Image, zoom, formal-element tags, side-by-side compare | new module · local · ◐ · M | AP Art History |
| HU21 | Ear training | Intervals and chords, played locally; identify | X10 · local · ✓ · M | Music theory |
| HU22 | Roman-numeral & figured-bass checker | Voice-leading rules checked (parallels, spacing) | X10 · local · ✓ · L | — |
| HU23 | Rhythm & meter drills | Tap the rhythm; scansion | X10 · local · ✓ · M | — |
| HU24 | Prosody helper | Stress marks, meter detection for poetry | desk tool · local · ◐ · M | — |
| HU25 | Exam-mode timer with rubric pacing | "Thesis by minute 5" cadence | X11 variant · local · — · S | — |
| HU26 | Historiography comparison | Two historians on one event; claims side by side | Beat block · teacher · — · S | — |
| HU27 | Comparison matrix that knows what's missing | Same as LS10 | `table` ext · local · ✓ · S | — |
| HU28 | Cause-and-effect chain | Gap and cycle detection | diagram ext · local · ◐ · M | — |
| HU29 | Descriptive readability readout | Sentence length, passive %, repetition; descriptive only | X15 view · local · — · S | — |
| HU30 | Peer review by file exchange | Export draft + rubric; reviewer must fill the rubric; re-import comments | import/export · local · — · M | ⚠ Rule 5: explicit file only |
| HU31 | Rubric self-assessment before the teacher | You score yourself first; then compare | X15 · local · — · S | — |
| HU32 | Writing watch-fors | "Summarizes where it should analyze", with linked paragraphs | X3 variant · mixed · — · S | — |
| HU33 | Commonplace book | Reading notes across sources, tagged, searchable | bank variant · local · — · S | — |

<a id="languages"></a>
### Languages (Spanish/French/German/Japanese/Chinese/…, AP, IB, DELE, JLPT, TOEFL/IELTS)

*Merged into Part A: LA3 → X2 · LA26 → X3 · LA27 (motivation without streaks) → X2/X16.*

| ID | Feature | What it does | Shape · Cost · Check · Effort | Evidence / note |
| --- | --- | --- | --- | --- |
| LA1 ★ | Tap-to-gloss reader | Uploaded text; tap a word → gloss (cached); coverage counted locally | new `reader` module · mixed · — · L | 95–98% coverage threshold ([Nation 2006](https://www.lextutor.ca/cover/papers/nation%5F2006.pdf)); weaker 2023 replication |
| LA2 | Sentence mining (⌘M) | Sentence → card with the target word clozed | `cards` ext · local · ✓ · M | Refold precedent; Webb 2007 caveat |
| LA4 ★ | Paradigm drill with axis diagnosis | Conjugation/declension; says *which* axis is wrong (person/tense/stem/accent) | X10 morphology · local · ✓ · L | Strong student demand |
| LA5 | Cloze on your own sentences | 3-step hint ladder | Beat block · local · ✓ · M | Clozemaster |
| LA6 | Hover-parse | Lemma, person, tense on any inflected word | `document` ext · local · ✓ · M | — |
| LA7 ★ | Pinnable grammar tables | The language formula bank (X1 variant); ⌘K lookup | bank variant · local · — · S | — |
| LA8 | Listening card | Transcript, J/K/L, 0.6–1.0× speed, blur toggle | new module · local · — · M | Language Reactor |
| LA9 | Dictation with word-level diff | — | Beat block · local · ✓ · M | Function words 54% vs content words 76% ([ERIC](https://files.eric.ed.gov/fulltext/EJ1164373.pdf)) |
| LA10 | Shadowing with your own recording | Press to record; A/B playback; no score | new module · local · — · M | ⚠ Mic is press-to-record only (rule 4/5) |
| LA11 | Role-play with the fast model | Scenario cards (order food, office hours) | chat mode · fast · ✗ · M | Anxiety reduction ([C&E:AI 2024](https://www.sciencedirect.com/science/article/pii/S2666920X24000316)) |
| LA12 ★ | Mark-don't-rewrite correction | Errors marked and explained; feeds X3 | X15 coach · fast · ✗ · M | WCF moderate, durable ([LTR](https://journals.sagepub.com/doi/10.1177/13621688221147374)) |
| LA13 | Two-way translation block | Acceptable-answer key set | Beat block · local · ◐ · M | — |
| LA14 | Character module | Radicals, mnemonics, writing pad; **don't grade stroke order** | new module · local · ◐ · L | Stroke-order grading shows no effect or interference |
| LA15 | Script primer | Kana, Cyrillic, Arabic forms, hangul | Beat · local · ✓ · M | — |
| LA16 | Coverage meter / known-word estimate | — | Overview · local · ✓ · M | LingQ |
| LA17 | Frequency-list / deck import | Seeded with a 100-item known-word check | import · local · ✓ · S | — |
| LA18 | False-friend trap | Commit, then reveal | `predict` · local · ✓ · S | False cognates learned 13% vs 25% ([SSLA](https://doi.org/10.1017/s0272263126101831)) |
| LA19 | Part-of-speech & grammar-tag booster decks | `⌘K` → "verbs of motion" / "subjunctive triggers" → a deck from your own material | `cards` ext · local · ✓ · S | — |
| LA20 | Same sentence, new form | Local paradigm substitution variants | X10 · local · ✓ · M | — |
| LA21 | Graded rewriter | The teacher simplifies a text, shown side by side | teacher behavior · teacher · — · M | Simplified texts > authentic for L2 ([Lang Teaching](https://www.cambridge.org/core/services/aop-cambridge-core/content/view/S0261444822000507)) |
| LA22 | Reading while listening | Current sentence highlighted | `reader` ext · local · — · S | — |
| LA23 | "How do I say…" phrasebook | Reverse lookup with register labels | bank variant · local · — · S | AP email needs formal register |
| LA24 | Minimal pairs, "the system heard X" | ASR heard-as, never a score | Beat · local · ◐ · M | ASR training *g* = 0.69; ASR is unreliable on mispronunciations ([ReCALL](https://www.cambridge.org/core/journals/recall/article/effectiveness-of-automatic-speech-recognition-in-eslefl-pronunciation-a-metaanalysis/A915444CF252B61D14961D2FE733822D)) |
| LA25 | Exam-task trainers | AP email (15 min), conversation (20 s turns), TOEFL/IELTS tasks with real rubrics | X11 variant · mixed · ◐ · M | AP moves to Bluebook in May 2027 |
| LA28 | Session summary | What changed this session, from local grading events (new words, axes fixed, items due) | Overview · local · ✓ · S | — |
| LA29 | Grammar answers via the table | Fast chat ≤80 words that cites a table row | chat behavior · fast · — · S | — |
| LA30 | Text difficulty badge | "96% known, 24 new words" before opening | `reader` ext · local · ✓ · S | — |

<a id="social"></a>
### Social science, economics, business, accounting, finance, law

*Merged into Part A: SO20 → X1 · SO27 → X3 · SO28 → TP5 · SO30 → X5.*

| ID | Feature | What it does | Shape · Cost · Check · Effort | Evidence / note |
| --- | --- | --- | --- | --- |
| SO1 ★ | Journal-entry checker | Dr = Cr; each account on its normal side for this transaction type; names the wrong side | Beat block · local · ✓ · M | Dominant errors are account choice and imbalance ([SSRN](https://doi.org/10.2139/ssrn.6112686), abstract) |
| SO2 | Financial-calculator keystroke trainer | BA II Plus / HP 12C keypad; replays your keys against register state | desk tool · local · ✓ · M | CFA allows only these two calculators ([policy](https://www.cfainstitute.org/about/governance/policies/cfa-calculator-policy)) |
| SO3 ★ | Curve-shift prediction | Drag the curve, commit P/Q direction, then reveal | `curve` ext · local · ✓ · L | Students reason from one side of the market ([JEE 2020](https://www.tandfonline.com/doi/full/10.1080/00220485.2020.1804500)) |
| SO4 | Law outline builder | Skeleton from syllabus/TOC → full outline fed by briefs → one-page attack sheet | new module · mixed · ◐ · L | ⚠ Every rule statement attributed to your materials or flagged |
| SO5 | MBE-style bank with per-option diagnostics | X11 + X13 for bar prep | X11 · local · ✓ · M | ⚠ No commercial items |
| SO6 | Elements checklist + rule-statement drill | Tick elements the facts satisfy (point at the fact); type the rule | Beat block · local · ◐ · M | — |
| SO7 | TVM timeline | Cash-flow arrows; r/n re-solve live; derivation underneath | `curve` ext · local · ✓ · M | Exponential-growth bias ([Stango & Zinman](https://onlinelibrary.wiley.com/doi/abs/10.1111/j.1540-6261.2009.01518.x)) |
| SO8 | Shift vs move-along classifier | Rapid cause → shift S/D or move along | `classify` · local · ✓ · S | Most-flagged AP Micro FRQ point |
| SO9 | Research-design lab | Tag IV, DV, controls, confound spans in a study description | Beat block · local · ✓ · M | Control-of-variables: direct instruction 77% vs discovery 23% ([Klahr & Nigam](https://pubmed.ncbi.nlm.nih.gov/15447636/)) |
| SO10 | Case-brief card | Fixed fields; checks the issue is a yes/no question; feeds SO4 | new module · local · ◐ · M | Quimbee guidance |
| SO11 | Issue-spotting hypotheticals | Highlight facts → issues; shows *unused facts* | new module · mixed · ◐ · L | [CALI lesson](https://www.cali.org/lesson/18169) |
| SO12 | Financial-statement linker | Statements wired; a wrong drop says which tie breaks | new module · local · ✓ · L | Articulation (Yale open accounting) |
| SO13 | SCOTUS case cards + clause lookup | Four faces drilled in any direction; versioned to the CED year | bank variant · local · ✓ · M | AP Gov "SCOTUS application" skill |
| SO14 ★ | p-value refutation module | Six misreadings → rate true/false + confidence → refutation → spot-the-wrong-conclusion | `spot-error` + `note` · local · ✓ · S | Refutation-text experiment with 157 psychology students ([Sci Rep 2026](https://pub.uni-bielefeld.de/record/3016945)); the researcher reports 98.1% made ≥1 error and *d* = 2.34 (not confirmed by me) |
| SO15 | IRAC/CREAC essay scaffold | Slots + a local rubric for what's checkable; professor's variant from X5 | X15 coach · mixed · ◐ · M | Individualised feedback ≈ ⅓ SD across 1L courses ([Schwarcz & Farganis](https://jle.aals.org/cgi/viewcontent.cgi?article=1533&context=home)) |
| SO16 | Ratio lab on a real 10-K | Ratios computed; your job is interpretation | `document` + `table` · mixed · ◐ · M | — |
| SO17 | NPV/IRR disagreement tool | NPV profile; drag the rate across the crossover | `curve` ext · local · ✓ · M | — |
| SO18 | T-account companion | Entries animate onto T-accounts; closing entries | `table` ext · local · ✓ · S | — |
| SO19 | Chart & table reading drills | Distractors built from misreadings (axis swap, rate vs absolute) | `quiz` variant · local · ✓ · M | Students read bar graphs better than tables ([Sharma 2006](https://link.springer.com/article/10.1007/s10763-005-9005-8)) |
| SO21 | Accounting cycle, one transaction end to end | — | `walkthrough` ext · local · ✓ · M | — |
| SO22 | Framework coach (SWOT→TOWS, five forces) | Forces prioritization and a decision, not a bare four-box | `steps` · teacher · ◐ · M | "SWOT: time for a product recall" (Hill & Westbrook 1997) |
| SO23 | "Read the output" drills | Regression/ANOVA output → direction, significance, what it does *not* license | `steps` · local · ◐ · S | — |
| SO24 | CPA task-based simulation builder | Document set + grid; a wrong cell points to the source document | new module · local · ✓ · L | TBS = 50% of most sections ([AICPA](https://aicpa.org/resources/article/learn-more-about-cpa-exam-scoring-and-pass-rates)) |
| SO25 | AD/AS & IS-LM shock simulator | Two linked panels; predict which curve, which sign | X10 · local · ✓ · L | — |
| SO26 | Cost curves × market structure | Morph demand across structures; MR detaches from P | X10 · local · ✓ · M | EconGraphs precedent |
| SO29 | Syllabus/casebook → outline skeleton | Structure-only import; nothing summarized | import · local · — · M | — |
| SO31 | Ethics/standards cards | CFA Standards, AICPA Code; classify a novel scenario | bank + `classify` · local · ✓ · S | ⚠ Source from the learner's own curriculum version |
| SO32 | Psych/sociology study-design & stats glossary drills | AP Psych research methods, sampling, ethics | bank + `classify` · local · ✓ · S | My addition (gap in slice) |

<a id="tests"></a>
### Standardized tests & exam prep (SAT/ACT/AP/GRE/GMAT/LSAT/MCAT/USMLE/NCLEX/bar/CPA/CFA, finals)

*Merged into Part A: TP12 → X1/LX15 · TP19 → X16 · TP22 → X6.*

| ID | Feature | What it does | Shape · Cost · Check · Effort | Evidence / note |
| --- | --- | --- | --- | --- |
| TP1 ★ | Sitting runner | Timed, section rules, allowed tools, provided sheet, break schedule | X11 · local · ✓ · M | — |
| TP2 ★ | Two-pass blind review | After a sitting, re-answer flagged/unsure items with the key locked; compare | X11 · local · ✓ · S | 7Sage/LSAT community standard |
| TP3 ★ | Error log tagged by type × cause | Cause = content gap / misread / careless / timing / trap | X3 variant · local · ✓ · S | — |
| TP4 | Question bank with honest filters | Unseen / incorrect / flagged / by type / by difficulty | X11 · local · ✓ · M | — |
| TP5 | Pacing checkpoints + per-item timing | "Q10 by 12:00"; shown after, not during, by default | X11 · local · ✓ · S | — |
| TP6 | Answer-key intake | Paste or scan a key once → every later check is instant | import · local · ✓ · S | — |
| TP7 | Score evidence ledger, not a predictor | Sittings listed with conditions; no projected score | Overview · local · ✓ · S | ⚠ Rule 2: no "predicted 1480" |
| TP8 | Backward plan from the exam date | Last block held for full sittings | X16 · local · — · M | — |
| TP9 | Coverage map | Exam blueprint vs what you've actually practised | Overview · local · ✓ · M | — |
| TP10 | Cumulative final-review generator | From your own pinned items, misses and watch-fors | teacher behavior · teacher · — · M | — |
| TP11 | Reference parity sheet | "Provided on test day" vs "must memorize" | X1 view · local · — · S | — |
| TP13 | Strategy drills as a method | Backsolve, plug in numbers, process of elimination | `classify`/`steps` · local · ✓ · M | — |
| TP14 | Answer-change ledger | Your own wrong→right vs right→wrong counts, from sitting answer history | X11 view · local · ✓ · S | Changing answers helps more often than it hurts (Kruger 2005; cite the direction only) |
| TP15 | Question-type taxonomy per exam | Cross-vendor mapping (Khan, UWorld, official) | data · local · — · M | — |
| TP16 | Practice-test PDF import | Map items to topics and types | import · mixed · ◐ · M | ⚠ The learner's own copies only |
| TP17 | Post-sitting wrapper | Three questions, then the plan changes | X16 · local · — · S | Exam wrappers |
| TP18 | Timed ladder | Untimed → per-item target → half section → full section → full test | X11 · local · ✓ · S | — |
| TP20 | Flag with a reason | Unsure / skipped / revisit; review in the right order | X11 · local · — · S | — |
| TP21 | Assistance audit | Every result shows hints/chat used | X11 · local · ✓ · S | Reinforces rule 2 |
| TP23 | Speed × accuracy matrix by question type | Per-type time against accuracy, from sitting timings | X11 view · local · ✓ · S | — |
| TP24 | Test-day rules card | What's allowed, when, in what order | bank variant · local · — · S | — |
| TP25 | Adaptive routing rehearsal | The second module adapts (digital SAT/GRE) without pretending to score | X11 · local · ✓ · M | ⚠ Never claim a score |
| TP26 | Same item as a fresh variant | So the error tag measures transfer | `checkpoint` variants · local · ✓ · S | — |
| TP27 | Pre-sitting routine + anxiety exposure log | — | Overview · local · — · S | Retrieval practice reduced self-reported nervousness for 72% ([Agarwal 2014](https://www.retrievalpractice.org/strategies/reduce-anxiety); self-report) |
| TP28 | Accommodation rehearsal | Extended time, screen-reader navigation | X11 · local · — · S | — |
| TP29 | One-command loop | `/sit`, `/review`, `/errors`, `/drill <type>` | commands · local · — · S | — |
| TP30 | Teacher reviews the reasoning | Asks for your reasoning on misses, not just the answer | teacher behavior · teacher · ✗ · S | — |

---

<a id="part-c"></a>
## 4. Part C — Learning-science & accessibility layer

These are behaviors and settings that apply across every subject. *Merged into Part A: review queue → X2 · confidence and calibration → X6 · plan for today and return dates → X16 · faded examples → X9 · mixed set → X7 · pretest → X8 · mistake ledger → X3.*

| ID | Feature | What it does | Cost · Check · Effort | Evidence / note |
| --- | --- | --- | --- | --- |
| LX1 ★ | Accessibility panel, per subject | `⌘,`: size, line height, letter/word spacing, measure, contrast, focus ring, reduced motion, captions, read-aloud voice; live preview | local · — · M | [CAST UDL 3.0](https://udlguidelines.cast.org/) |
| LX2 ★ | Spoken math | Semantic MathML + speech rules (ClearSpeak/MathSpeak); arrow keys walk into numerator/exponent | local · — · M–L | [MathJax a11y](https://docs.mathjax.org/en/latest/basic/a11y-extensions.html). ⚠ Generated by the app, never executed from model output |
| LX3 | Read-aloud with synchronized highlight | `⌘⇧R`; sentence highlight; Space/←/→ | local · — · M | ⚠ OS voices only unless a cloud voice is explicitly opted in |
| LX4 ★ | Spacing, measure, line focus (not "dyslexia fonts") | Spacing and line length are what show an effect; offer fonts as plain preference | local · — · S | Dyslexia fonts *g* = −0.04 across 15 studies ([Azzarello 2026, Annals of Dyslexia](https://strathprints.strath.ac.uk/97732/)) |
| LX5 | Reduced motion / calm mode | Honors the OS setting; also stills the sprite and instant reveals | local · — · S | — |
| LX6 ★ | Focus mode | `⌘⇧F`: one card, one action line ("Checkpoint 3 of 5 · ~4 min"); restores exactly | local · — · M | ADHD co-design study: hard to start and to estimate duration |
| LX7 | No-clock mode | Hides elapsed time and countdowns everywhere | local · — · S | ⚠ The researcher proposed "default on for anxious learners". That's a label (rule 4); make it a plain setting |
| LX8 | Honest focus timer | Optional, unbadged, break-first; states that no interval is evidence-based | local · — · S | Three RCTs: no advantage for 25/5 Pomodoro |
| LX9 ★ | Elaborated miss feedback from the local diagnosis | The first diverging line, the named slip, and why it's tempting | local · ✓ · S–M | [Shute 2008](https://journals.sagepub.com/doi/full/10.3102/0034654307313795) |
| LX10 | Hint depth & dwell as evidence | "Hint 1, read 22 s, then revised your setup"; private, deletable | local · ✓ · S | Adaptive help-seeking predicts learning ([Aleven](https://link.springer.com/article/10.1007/s40593-015-0089-1)). ⚠ No keystroke logging |
| LX11 | Self-explain block | A focused "why does this line follow?" stem; stored, never auto-graded | teacher · ✗ · M | Self-explanation *g* = 0.55 ([EPR 2018](https://link.springer.com/article/10.1007/s10648-018-9434-x)) |
| LX12 | Teach-back | Explain to "a classmate who missed Tuesday", then compare with the source | mixed · ✗ · M | Learning by teaching is the largest of Fiorella & Mayer's eight generative strategies (d ≈ 0.77, secondhand) ([EPR 2016](https://link.springer.com/doi/10.1007/s10648-015-9348-9)) |
| LX13 | Elaborative "why" prompts on tables/derivations | Key-press options + an optional clause | teacher · ◐ · S | IES Rec. 7, strong evidence |
| LX14 | Abstract ↔ concrete ↔ visual in one `formula` | Hovering a symbol highlights it in the instance and the visual | mixed · — · M | IES Recs. 3–4, moderate evidence |
| LX15 ★ | Bank recall drill | name→formula, formula→name, blank the key symbol | local · ✓ · S | — |
| LX16 | Proactive partial step when stuck | After two misses and no hint asked, the first setup line appears greyed in *your* field; labelled "with help" | local · ✓ · M | Unsolicited partial steps help low-prior learners ([IJAIED 2020](https://link.springer.com/article/10.1007/s40593-020-00213-3)) |
| LX17 ★ | Anti-crutch chat policy | The card chat nudges before revealing; "just tell me" always works, and the item is then marked "seen" | fast · — · M | GPT Base: +48% in practice, −17% on the exam; guarded tutor ≈ control ([PNAS 2025](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/)). Counter-risk: when Khanmigo refused and asked questions instead, students largely stopped using it ([KQED](https://www.kqed.org/mindshift/66662/students-didnt-get-answers-from-khanmigo-they-didnt-want-its-questions-either)), so the escape hatch is required, not optional |
| LX18 | Coherence & segmenting rules for the teacher | Schema: one idea per stage, a concrete example beside every abstraction, sentence caps | teacher · ✓ (schema) · M | Mayer: coherence *d* = 0.70, segmenting 0.70 ([JCAL 2017](https://onlinelibrary.wiley.com/doi/full/10.1111/jcal.12197)) |
| LX19 | "This will feel harder, and that's the point" | A one-time line on mixed sets and pretests | local · — · S | Desirable difficulties |
| LX20 | Start from prior knowledge, not "learning style" | 5–8 item local placement diagnostic sets the worked-example rung | mixed · ✓ · M | No evidence for learning styles ([Pashler 2008](https://pubmed.ncbi.nlm.nih.gov/26162104/)); expertise reversal ([Kalyuga](https://www.uky.edu/~gmswan3/EDC608/Kalyuga2007_Article_ExpertiseReversalEffectAndItsI.pdf)) |
| LX21 | If-then plan | "If after dinner at my desk, then one review sprint" | local · — · S | Implementation intentions *d* = 0.65 (Gollwitzer & Sheeran 2006) |
| LX22 | Weekly three-question review | What you planned, what you did, one thing to change; data beside each | local · — · S | ⚠ No dashboard or score |
| LX23 | Explain-like-my-class toggle on any card | "Re-teach this the way my notes do", grounded in X5 and uploads | teacher · — · S | My addition, from your feedback in the shortcuts thread |
| LX24 | Worked-example ↔ problem alternation default | Beats alternate a studied example with a similar practice item | teacher · ✓ · S | My addition; IES Rec. 2, moderate evidence |

---

<a id="part-d"></a>
## 5. Part D — Commands & shortcuts catalogue

These are new commands proposed across slices. They extend ADR 12's palette, and none needs a model.

| Command / key | Does |
| --- | --- |
| `/f <name>` · `⌘K f:` | Open a bank entry (formula, constant, table, rule, drug, case) |
| `⌘⇧A` | Add the focused formula/table/highlight to the bank (goes to the verify queue) |
| `/bank` | Open the bank; filter `unverified`, `mine`, by source |
| `/sheet` | Cheat-sheet builder (MA4) / reference-parity sheet (TP11) |
| `/review` | Open the due queue (X2) |
| `/mix [n]` | Build a mixed set from this subject (X7) |
| `/errors` · `/watch` | Mistake ledger / watch-for drafts (X3) |
| `/sit <exam> [section]` | Start a Sitting (TP1); `/blind` starts the blind review (TP2) |
| `/drill <type>` | Drill one question type or slip class |
| `/today` | Plan-for-today panel (X16) |
| `/contract` | Edit the class contract (X5) |
| `/patterns` | Computing pattern catalogue (CS8) |
| `/const g` · `/pt Na` · `/pka acetic` | Constants, periodic table, pKa lookup |
| `/units` | Unit converter backed by X4 |
| `/cite` | Citation formatter (HU9) |
| `/quote <text>` | Search the quote bank (HU2) |
| `⌘M` | Mine the sentence under the cursor (LA2) |
| `1` `2` `3` before answering | Confidence commit (X6) |
| `⌘⇧F` · `⌘⇧R` · `⌘,` | Focus mode · read aloud · accessibility panel |
| `/explain-like-class` | LX23 |
| `/variant` · `/imperial` | Fresh-number variant, or the same problem in another unit system (PH29) |
| `⌘⇧Space` | Quick capture from anywhere (CO3) |
| `/export [anki\|md\|pdf\|subject]` | Export (CO5) |
| `/share` | Bundle a module or bank subset for a classmate (CO6) |
| `/diff book` | Class sheet vs book sheet (CO10) |

---

<a id="part-e"></a>
## 6. Part E — Competitor teardown

24 products were examined with sources: Anki, RemNote, Obsidian, Notion, Quizlet, Khan/Khanmigo, NotebookLM, ChatGPT Study Mode, Gemini Guided Learning, Desmos, Wolfram Alpha, Photomath, Symbolab, MarginNote, LiquidText, Readwise, Zotero, GoodNotes/Notability, Duolingo, StudyFetch, Knowt, Revisely, Mochi and Traverse. Student forums were swept as well. Brilliant, GeoGebra and Coursera were not sourced, so they are left out.

### What the category treats as table stakes (and where Prentis stands)

| Table stake | Who sets the bar | Prentis today → proposal |
| --- | --- | --- |
| Reader for your own files; annotations keep a page link | Zotero, MarginNote, Readwise | `document` exists → **X12** |
| Generation from your own material | Knowt, NotebookLM, StudyFetch | Beats from uploads ✓ |
| Answers grounded in sources with clickable citations | NotebookLM | Partly → **CO4 provenance chip** |
| Every step names its rule | Symbolab | `derivation` reasons ✓ → **MA13** names illegal moves |
| Review queue with no interval maths | everyone | Missing → **X2** |
| Parametric visual (slider) | Desmos | Shared slider ✓ |
| Export to Anki / Markdown / PDF | Readwise, MarginNote, Mochi, Obsidian | Missing → **CO5** |
| No onboarding: open and start | Mochi, r/GetStudying favourites | Keep it that way; a gate on class-contract setup (X5) or syllabus import (CO8) would break it |
| Search across PDFs, notes and handwriting | GoodNotes, Readwise | ⌘O quick open ✓ → **CO2** |

### Differentiators the teardown says are open ground

1. **Grounding in *this class's* notation and definitions.** Khan reports Khanmigo is more accurate when it can reference human-written exercises, hints and solutions, and it added a calculator so the model stops doing arithmetic ([Khan blog](https://blog.khanacademy.org/khanmigo-math-computation-and-tutoring-updates/)). Nobody grounds on a specific class, so **X5** + **X1** are the differentiator.
2. **Notes and cards as one object.** RemNote's `==`, Obsidian's `Q::A` and MarginNote's excerpt-as-card all say the same thing: "creating the card is the study session." → **CO16**
3. **Your own past work resurfacing**, not a new deck. Readwise's daily highlight review is the feature reviewers can't find elsewhere. → **CO17**
4. **Local-first you can verify.** Zotero's local library with optional sync, and Mochi's no-account offline use, show students will choose ownership over features.
5. **Paper-shaped output.** Cheat sheets under real page limits; no software serves it well. → **MA4**
6. **Fewer decisions on the review screen.** "I just want a 'right' and 'wrong' button" ([Anki forum](https://forums.ankiweb.net/t/i-just-want-a-right-and-wrong-buttons/66902)). → **CO15**

### Traps (things competitors shipped that cost learning or trust)

- **Leaking the answer on a near-miss.** A teacher pilot found students could submit a wrong answer and get "that's close, but the answer is actually ___" ([Khan community post](https://support.khanacademy.org/hc/en-us/community/posts/35712490372877), secondhand). → LX17 must hold: the checkpoint answer never appears in chat until after a reveal.
- **A tutor that only asks questions.** Students stop using it ([KQED](https://www.kqed.org/mindshift/66662/students-didnt-get-answers-from-khanmigo-they-didnt-want-its-questions-either)). They also "didn't know what they didn't know" well enough to ask good questions. → offer suggested next questions, and keep the "just tell me" escape hatch.
- **Pre-made maps and decks.** *Constructing* concept maps *g* = 0.72 vs *studying* them *g* = 0.43 ([Schroeder et al.](https://link.springer.com/doi/10.1007/s10648-017-9403-9), verified). → LS18 makes the learner build the map; the model only scaffolds.
- **Audio overviews and summaries counted as learning.** Spoken summaries drop equations and tables. → cut.
- **Typo punishment.** Quizlet marks a correct answer wrong for a keystroke, and the escape hatch is tiny. → **CO14**
- **Review debt as punishment.** "Anki review hell", "convinced I can't learn anything". → X2's workload ceiling and deferral.
- **Copy-paste fluency.** The MIT "Your brain on ChatGPT" preprint (54 people; the viral 47% figure is a misreading) points the same way as PNAS 2025. Cite the direction only.
- **Tinkering as procrastination** (plugin sprawl in Obsidian, setup in Notion). → no configuration screens before first use.

### Why students abandon a tool (in the order the report gives)

1. The core loop got paywalled (Quizlet Learn, Photomath steps, RemNote PDF annotation).
2. Data loss or sync that strands work (LiquidText, MarginNote).
3. Lock-in: "there aren't any really good importers".
4. Clutter and gamification on the study screen.
5. Setup cost before the first value.
6. Review debt.
7. The tool doesn't fit the subject (Anki for math is the repeat case).
8. Mobile is second-class.
9. Ads inside the loop.

### What students hand-build today

Summary → retype into their own template → Anki. Obsidian `Q::A` → SRS plugin. RemNote in lecture → Anki for years. MarginNote excerpt → card → `.apkg`. Kindle → Readwise → Obsidian. A typical student runs 4–6 apps (NotebookLM, a focus timer, Anki, Notion, ChatGPT, Quizlet). **The through-line: students pay, in hours, for the gap between reading something and being able to recall it, and they bridge that gap by hand twice.** One quote is the clearest argument for X1 capture: "I just need some sort of pipe into an SRS… almost no standalone tools dedicated to creating flashcards easily from existing programs" ([HN](https://news.ycombinator.com/item?id=44020591)).

### New features from this slice

*Merged elsewhere: #1, #3, #4 → X1 · #5 → X5 · #6 → X3 · #7 → X3/X7 · #8 → X16/TP8 · #9, #29 → MA4 and `/sheet` · #10 → LS18 · #21 → X1 (glossary variant) · #24 → LX15 · #27 → X3/LX22 · #28 → MA15 · #30 → X4 · #33 → LS3/LA17 + CO5. CO14–CO18 are my derivations from the teardown, not researcher proposals.*

| ID | Feature | What it does | Shape · Cost · Check · Effort | Evidence / note |
| --- | --- | --- | --- | --- |
| CO1 ★ | Answer small questions with no model | The card chat or composer detects lookup-shaped questions (a bank or glossary name, an arithmetic or unit expression) and answers from the local index or calculator in one line, with a source chip and an "ask the teacher properly" link | routing rule · local · ✓ · M | Rule 1 at its strongest. ⚠ Must never disclose a checkpoint's own answer |
| CO2 ★ | Search across everything | `⌘K` spans subjects, uploads (with page hits), saved items, bank entries, error log, Notebook; each row shows its subject; a PDF hit opens at the page | `⌘K` ext · local · — · M | "I know I read something about this." ⚠ Rule 5: per-subject opt-in for cross-subject search |
| CO3 | Quick-capture inbox | `⌘⇧Space` captures one line + optional @file/formula from anywhere; a weekly pass files each capture as a bank entry, note, error or question | command · local · — · S | Standard student advice ("one place for quick capture") |
| CO4 ★ | Provenance chip on every fact | Every formula, definition and derivation line shows `file p.41` / `from my notes` / `teacher, unchecked`; clicking opens the source page | `reference` + X1 ext · local · — · S | NotebookLM's trust mechanism. Model content can't carry a source chip without a real file and page |
| CO5 ★ | Export: Anki `.apkg`/CSV, Markdown, PDF, whole subject | LaTeX preserved; the dialog previews what will lose formatting; whole-subject export = Markdown folder + manifest | export · local · — · S–M | Lock-in is a named abandonment reason |
| CO6 | Share one module with a classmate | A file bundle (AirDrop, USB…) with an item preview; never carries history, profile, watch-fors or evidence | export · local · — · M | AnkiCollab precedent. ⚠ Rule 5: explicit per-bundle action |
| CO7 | Study-group bank by file handoff | Export entries with provenance; merge screen shows new, changed and conflicting entries side by side; "checked by N" increments only when a local symbolic check passes | X1 + import · local · ◐ · M | ⚠ Rule 4: plain count, no ranking or badge |
| CO8 | Course import from a syllabus | The teacher proposes lecture → date → topic rows with page citations; the learner confirms; dates feed the backward plan (X16) | import · mixed · — · M | Generalizes SO29. ⚠ Rule 3: render as a table, never markup |
| CO9 | Prerequisite check before a Beat | If prerequisites have no clean local evidence, three choices: try anyway / 5-minute check / park with a reason | path ext · local · ✓ · M | ⚠ Rule 2: routes attention, never "you are weak at" |
| CO10 | Class sheet vs book sheet diff | Side-by-side structural diff of shared bank entries; each difference becomes a question for the teacher | X1 + X5 · mixed · ◐ · M | Directly serves "teach it like my class" |
| CO11 | Lecture capture, on device | Drop audio or a transcript (SRT/VTT); local transcription; the teacher builds notes from timestamped text only on an explicit send | import · mixed · — · L | ⚠ Rule 5 + FERPA: consent line, one-click delete. See [Decisions](#decisions) |
| CO12 | Phone/tablet review-only pairing | Local-network pairing; the phone gets today's reviews, bank and pinned cards; answers checked on the phone, merged later | sync · local · ✓ · L | Mobile parity is an abandonment reason. ⚠ PRODUCT.md scopes the tablet as future work; needs an ADR |
| CO13 | Lookup beside the answer, not into it | Inserting from `⌘K` renders the formula *beside* the answer field, never into it, so it can be read but not pasted as working | X1 detail · local · — · S | Keeps lookup from becoming answer-copying |
| CO14 | Typo forgiveness that stays honest | Near-miss string answers (edit distance 1 on non-key tokens) get "accept as typo?"; accepting records "self-corrected typo", which still counts toward Independent only if the key token was right | `checkpoint` ext · local · ✓ · S | My addition; Quizlet typo complaints. ⚠ Rule 2: the rule must be written down |
| CO15 | Two-button review option | Right/wrong instead of 4 grades; scheduler infers difficulty from history only | X2 setting · local · ✓ · S | My addition; Anki forum demand. ⚠ No latency or timing signal (rule 5, no observation) |
| CO16 | Notes become cards inline | In a Notebook note, `term == definition` or `{{cloze}}` creates a card in place, with no second pass | Notebook ext · local · ✓ · S | My addition; RemNote and Obsidian precedent |
| CO17 | Your highlights come back | X12 highlights join the review queue as "re-encounter" items (lighter than recall); optional | X2 + X12 · local · — · S | My addition; Readwise. ⚠ Lower evidence than active recall; keep it separate from graded items |
| CO18 | Output in my template | The learner supplies a note or sheet template; the teacher fills it rather than inventing a format | X5 ext · teacher · — · S | My addition; "Its formatting output is abysmal… I still have to copy and paste" (r/GetStudying) |
| CO19 | Printable worksheet from exercises | From a topic, `steps` module or error-log group: choose count and difficulty spread; key on a separate last page | export · local · ✓ · S | Generalizes CS26 to every subject (paper exams) |
| CO20 | Notebook notes link to the bank | `[[` in a note resolves to a bank entry or glossary term; the entry lists "mentioned in 4 notes" | Notebook + X1 · local · — · S | Obsidian/RemNote precedent |
| CO21 | "Explain this line" on anything | `E` on any `derivation`, `steps` or `walkthrough` line opens a sidecar explanation anchored to it, in the class's notation, rule named first | card chat ext · fast · ✗ · S | Generalizes CS19; Symbolab step-rule labels |

**Loved tools to learn from:** Desmos (the slider, with equation, table and graph shown together), Symbolab (step-rule labels), Zotero (local-first trust model), Readwise (resurfacing and export templates), MarginNote (excerpt = node = card), Mochi (sane-UI Anki), Knowt (free core loop, two-click Quizlet import).

---

<a id="decisions"></a>
## 7. Decisions these features force

Each of these needs an explicit call, and probably an ADR, before related features are built:

1. **Learner-code execution (X14).** Allowing a sandboxed runner for learner-authored code is a new exception to "never execute". It unlocks most of Computing and the data labs.
2. **Local engine allowlist (X10).** Mostly settled already: ARCHITECTURE's "Adding a teaching tool" says the model chooses configuration, never code. What's open is which engines to admit first, and how the teacher prompt (already at its ~29k budget) learns about them. The likely answer is per-subject block vocabularies.
3. **Bank trust levels (X1).** `draft, unverified` vs `verified by me`. Can an unverified entry ever be used in a hint or a key? The proposal is no.
4. **Microphone, camera and lecture audio.** Shadowing, minimal pairs, handwriting photos and lecture capture (CO11) need press-to-use capture. Does that fit the "no background monitoring" rule? The proposal: explicit press-to-record only, on-device transcription, never stored unless saved. Recordings of classmates also raise FERPA/consent questions.
5. **Imports from other tools.** Anki `.apkg`, RIS/BibTeX and practice-test PDFs. Which formats are allowed, and the rule that templates and scripts in imports are never run.
6. **Confidence, hint dwell and timing as evidence.** Where they are stored, who sees them, and the guarantee that they never feed mastery.
7. **Writing-coach guard (HU7).** Is the 6-word non-quoted-run limit the product's definition of "not ghostwriting"?
8. **Sittings and scores.** Confirm that the app never shows a predicted score (TP7, TP25).
9. **Phone/tablet companion (CO12).** PRODUCT.md scopes it as future work. A local-network, review-only pairing is the smallest version, but it is still a new surface and sync model.
10. **Typo acceptance (CO14).** When may a near-miss string still count as Independent? The rule needs to be written down so it can't drift.
11. **Sharing and exchange (CO6, CO7, HU30).** What may leave the machine in a bundle (items, never evidence or profile), and how imported bundles are labelled as untrusted.

Conflicts with accepted ADRs (evidence caps, the brief size, practice copies earning no evidence, quick open scoped to one subject, deferred `/hint` and `/fresh`) are set out in the [workflow redesign spec](../superpowers/specs/2026-12-13-study-system-workflow.md#conflicts).

---

<a id="cuts"></a>
## 8. Consolidated cut list (proposed and rejected by researchers, with reasons)

| Cut | Why |
| --- | --- |
| Streaks, XP, leagues, badges, "study aura", hint leaderboards | Rule 4. Gamification effects on motivation are small and inconsistent; 54% of surveyed language learners lost motivation after a streak broke ([ACM paper](https://dl.acm.org/doi/full/10.1145/3773077.3806127), researcher's figure) |
| Learning-style quiz / "visual learner" adaptation | Rule 4; no evidence ([Pashler](https://pubmed.ncbi.nlm.nih.gov/26162104/)). Replaced by LX20 |
| "Dyslexia font" as the headline accessibility fix | *g* = −0.04; spacing is what matters (LX4) |
| Pomodoro 25/5 as the default | No RCT advantage; opt-in only (LX8) |
| Mastery % from concept inventories, AI-graded essays, AI grade numbers | Rule 2 |
| Auto-grading self-explanations / teach-backs / translations by model | Rule 2 |
| Confidence as a mastery input | Calibration is diagnostic, not independence |
| Predicted exam score | Rule 2; TP7 shows evidence instead |
| Model-authored simulations, generated canvas/JS, iframing external sims | Rule 3; use X10 |
| Running Anki card templates | Rule 3 |
| Shipping FCI/CSEM or commercial question banks; a 47k case-brief library | Licensing/copyright |
| Essay generators, AI rewrites of learner code or essays | Undermines learning (PNAS 2025); HU7/LA12 instead |
| AI-writing detection | Unreliable; adversarial to the learner |
| Pronunciation score out of 100; grading stroke order | ASR is unreliable on mispronunciations; stroke-order grading interferes |
| Tolerant 5% numeric grader | Hides the unit and sig-fig errors X4 exists to teach |
| Live Zotero / Bloomberg / network integrations | Rule 5; file import/export only |
| Full multi-language judge, full IDE, op-amp/AC solver at v1 | Scope; later if demand appears |
| Cold-call voice simulator | Mic + anxiety + accessibility; low value per cost |
| Virtual stock portfolio | Engagement without transfer |
| Keyword-mnemonic generators | Low utility (Dunlosky); mnemonic bank (LS19) stays optional |
| Calibration dashboard with a composite "learning score" | Rule 3/4 spirit; X6 uses named patterns instead |
| AI audio overview of your notes | Passive; drops equations and tables; "counting summaries as learning" |
| AI-generated mind map to browse | Constructing a map *g* = 0.72 vs studying one 0.43; LS18 has the learner build it |
| Global knowledge graph across subjects | Obsidian users call it decoration; CO2 search meets the real need |
| Ink/handwriting canvas on the desk | Large keyboard-parity and accessibility cost; revisit with the tablet companion |
| Social feed of classmates' activity | Rule 4; league evidence says comparison demotivates as often as it motivates |
| A second "study buddy" chat in the composer | Duplicates the card chat and the teacher; competes for the same job |

---

<a id="evidence-ledger"></a>
## 9. Evidence ledger

**Checked by me against the primary source or its abstract:**

| Claim | Status | Source |
| --- | --- | --- |
| Practice testing & distributed practice = high utility; highlighting/rereading low | ✓ verified | [Dunlosky 2013](https://www.aft.org/ae/fall2013/dunlosky) |
| GPT Base +48% practice / −17% exam; GPT Tutor ≈ control on exam | ✓ verified | [Bastani et al., PNAS 2025](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/) |
| AI tutor > in-class active learning, 194 students, one institution | ✓ verified; single-site | [Kestin, Sci Rep 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/) |
| No evidence for learning styles | ✓ verified | [Pashler 2008](https://pubmed.ncbi.nlm.nih.gov/26162104/) |
| Interleaving RCT *d* = 0.83, WWC "without reservations" | ✓ verified | [WWC](https://ies.ed.gov/ncee/wwc/Study/88770) |
| Expertise reversal; asymmetric in meta-analysis | ✓ verified | [Kalyuga 2007](https://www.uky.edu/~gmswan3/EDC608/Kalyuga2007_Article_ExpertiseReversalEffectAndItsI.pdf) |
| 72% less nervous with retrieval practice | ✓ verified; **self-report only** | [Agarwal 2014](https://www.retrievalpractice.org/strategies/reduce-anxiety) |
| FSRS > SM-2 at predicting recall | ✓ verified; **efficiency gains are simulation only** | [Benchmark](https://expertium.github.io/Benchmark.html) |
| Double-spaced 62.24% vs 51.83%, 26,258 physicians | ✓ verified | [Price 2025](https://pubmed.ncbi.nlm.nih.gov/39250798/) |
| Dyslexia fonts: 15 studies, 91 effects, no reliable benefit | ✓ verified (abstract) | [Azzarello 2026](https://strathprints.strath.ac.uk/97732/) |
| Concept maps: constructing *g* = 0.72 vs studying 0.43 (moderator estimates; overall *g* = 0.58), 142 effects | ✓ verified (abstract) | [Schroeder et al., EPR](https://link.springer.com/doi/10.1007/s10648-017-9403-9) |
| Khanmigo more accurate with human-written exercises and hints; separate calculator | ✓ verified; **self-reported by Khan** | [Khan blog](https://blog.khanacademy.org/khanmigo-math-computation-and-tutoring-updates/) |
| Students stopped using Khanmigo when it refused and asked questions instead | ✓ found in reporting (not the underlying study) | [KQED MindShift](https://www.kqed.org/mindshift/66662/students-didnt-get-answers-from-khanmigo-they-didnt-want-its-questions-either) |
| p-value refutation: 157 students, Sci Rep 2026 | ✓ the study exists; **the *d* = 2.34 is the researcher's figure, not confirmed by me** | [Bielefeld record](https://pub.uni-bielefeld.de/record/3016945) |

**Secondhand (the researcher read it; I did not confirm):**
- Graham & Perin writing meta-analysis: grammar instruction −0.32, strategy instruction 0.82. Matches my recall, but I didn't re-open it.
- Medical spaced-repetition meta-analysis, SMD 0.78. Found only via a blog ([iatrox](https://www.iatrox.com/blog/does-spaced-repetition-work-medical-exams-2026-evidence)).
- Teaching *d* = 0.77 in Fiorella & Mayer. The paper exists ([EPR 2016](https://link.springer.com/doi/10.1007/s10648-015-9348-9)), but the number is from their book's table.
- Test-prep "first instinct" exact percentages. Cite the direction only.
- Several PER abstracts read only via search (rsh8-1ftk), and a few Reddit demand threads read as search snippets.
- Khanmigo "wrong answer leaks the right one" teacher pilot (a community post) and the MIT "Your brain on ChatGPT" preprint (54 people; cite the direction only).
- Competitor complaints and quotes come from Reddit, app-store reviews and review sites. They are anecdotes that show a need, not prevalence.
- Items marked `[unverified]` in the raw reports: the ray-diagram conflation claim, the energy-bar-chart citation, the work-sign divergence across textbooks, and the prelab-specific evidence.

**Caveats that apply to the whole list**
- Effect sizes come from controlled studies with specific populations. None of this proves a learning outcome in Prentis. Each feature still needs its own failing example and experience review.
- "Student demand" from Reddit and forums shows a need exists. It doesn't show the need is widespread.
- The researchers were one model family (DeepSeek 4.1 Flash). I vetted the load-bearing claims, not every citation.

**Raw slice reports.** Full text for math, life sciences, humanities, social/law, test prep, learning science and competitors; condensed notes for physics, computing and languages (their full text lives in the researcher threads). They sit in the session scratchpad, which is temporary; ask me to copy them into the repo if you want them kept:
`/private/tmp/claude-501/-Users-willcook--t3-worktrees-manywise-t3-ada6a1d9-cf462f5aa848316c/20c85fb4-0ff3-4d87-bbd0-100cfae4b2fd/scratchpad/research/`
