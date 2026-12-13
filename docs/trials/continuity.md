# Return tomorrow · December 12, 2026

**Scope:** one local subject, a scripted teacher and two authored exercises. No real sources, provider connection or learner trial. The editable interpretation is separate from the submitted work. A free-text explanation is not graded.

## What ran

- Native SQLite tests: reopen after submission, repeat the write and assessment without duplicates, reject altered or foreign work and stale revisions, roll back an interrupted migration, leave a newer database alone.
- UI and application tests: recover drafts, stop before teacher delivery if a write fails, retry manually, retain interrupted feedback across thread changes and restore an unfinished second attempt. A fixed clock exercises two study days, review timing, transfer and retention. This is not evidence of a learning outcome.
- Packaged macOS trial with a separate application identifier and synthetic data: at 1140 × 820, closed with a partially completed prediction, reopened and recovered the selected answer, exact step and unsent question. Used the keyboard to review and submit. Verified the evidence and three-day suggestion. Chose timeline-first, rearranged a photo export event and quit. At 635 × 820, reopened into the reordered challenge with the preference intact. Submitted a non-failing order; the earlier independent result remained and the review moved to tomorrow. The trial database contained two submissions and two assessments.

- Progress map in the isolated macOS trial with synthetic answers. At 1140 × 820 in dark mode, setting aside an assessment changed the count from two milestones to zero. Undo restored both. At 572 × 820 in light and dark modes, the next action stayed visible. Closing the Recall tip returned focus to the marker. Return reopened it and Escape dismissed it.

- Subject roadmap in a separate macOS trial with a new synthetic database. At 1140 × 820 in dark mode, opened a topic, changed the worker timeline and saved it. Reopened it from the alphabetical index, moved registration after the signal, stepped through to a sleeping worker and saved a copy. After reopening at 550 × 820, both versions appeared under Missed wake-ups and neither appeared under Event subscriptions. Checked light and dark layouts. Fixed a lost Escape shortcut after saving and verified focus returned to the source artifact. The export exercise opened directly in replay from its topic with the prior explanation hidden.

## Artifact library

In an isolated 1140 × 820 macOS trial, created a teacher flashcard and imported a synthetic PDF from the file picker into Missed wake-ups. Both groups appeared on the topic and the library showed one item in each section. Confirmed local save. In a separate 565 × 820 trial with the same synthetic document seeded in SQLite, inspected the light layout and switched between sources. A blank PDF preview prompted a switch to the PDF.js compatibility build. Verified the page and its text in dark mode after the fix.

Component tests cover Markdown and text imports, cancellation with active filters, literal display of markup, source separation, search, sorting, review and returning to an unfinished lesson. Native tests cover saving PDF data and metadata together and loading bytes on demand. No live model or real documents were used.

## Keypress appearance

In a separate macOS trial at 1140 × 820, a new profile opened in dark Iris with raised keys. Switched to List, tried the five palettes, selected light Linen with low keys and opened Missed wake-ups. Marked step three, left a synthetic question unsent and checked the text equivalent. Escape returned focus to Hint after canceling the preview and to Appearance after closing the picker.

Reopened at 565 × 820. The appearance settings, marked step, unsent question and List preference survived. Switching to dark Mulberry with raised keys kept the topic in progress with zero submissions. The desktop inspection session reset during further keyboard navigation. Component tests also cover unavailable preference storage and returning from topic history. A learner has yet to try the new controls uncoached.

## Manywise rename

The 540 × 740 isolated Mac build showed the new mark, wordmark and both artifact sections without wrapping the source controls. In the 1300 × 860 main build, reopening saved practice showed the same progress, milestones and next exercise as before the rename. No answers were submitted during this check.

A native test reopens a synthetic interrupted draft at its original location, isolates trial builds and prefers an existing Manywise database. Separate storage tests cover PDF retrieval. A changed macOS bundle identifier can give the webview fresh appearance preferences. The UI reads older keys where available. Non-default preference carryover between bundle identifiers remains unverified.

## Prentis rename

Renamed the product, bundle identifier (`local.prentis.desktop`), crate (`prentis`), subject subfolder (`Prentis/`), UI strings, docs, and macOS/SVG icons to Prentis. Native tests verify that `local.prentis.desktop` falls back to `local.manywise.desktop` and `local.learn.desktop` without touching trial builds, and that existing `Manywise/` subject folders still open and serve uploads cleanly alongside new `Prentis/` folders. UI preference storage writes `prentis.*` while falling back to `manywise.*` and `learn.*`. Non-default preference carryover across bundle identifiers in a packaged macOS build remains unverified.

## Limits and next review

The store accepts only this subject and its predefined activities. A revision-checked snapshot and append-only records commit together so feedback cannot start ahead of its saved submission. The snapshot is capped at 4 MB. This approach trades a simple crash boundary for rewriting history on save. PDF bytes live separately and load on demand. Text artifacts still count toward the snapshot limit. Revisit that cost before expanding to many subjects. A failed save keeps the current window open and offers retry; explicitly quitting without saving loses only uncommitted edits.

The founder preferred a professional course path and a topic index after trying the illustrated map. No uncoached second-day observation yet. Ask a learner to find their previous work, explain why a review was suggested and try the second problem without seeing the old answer. Full keyboard and assistive technology coverage, zoom, reduced motion, live teaching and real-world transfer remain unverified. The two topics currently share one synchronization competency. Turning sources into a learner-editable path remains future work.
