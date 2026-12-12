---
status: accepted
---

# Submit individual steps and compose explanations from local tools

A learner should be able to catch a sign error before carrying it into the next calculation. They also need a way to change representations when a walkthrough misses a conceptual question.

## Decision

Use the same practice controls across personal activities. A guided submission is an explicit user event under [conversation continuity](0006-conversation-continuity.md). Submitting a step checks any explicit local key first: an exact local match confirms immediately and records completion locally without calling the teacher, while a mismatch or open-ended step sends directly to the teacher without an extra confirmation modal. The teacher gets the submitted step (plus prior completed steps on multi-step problems) or chosen view, including the settings needed to interpret it and the normal subject context. Never send other answer drafts or hidden keys. Each teacher send gets one ticket and may use quota. There is no background observation of typing or continuous provider stream.

Keep the chosen answer separate from both chat drafts. Save the question and reply in the subject conversation. Attach feedback only to the submitted version. Only a submission from the main exercise can attach a teacher explanation there. Scratch copies and temporary examples receive inline feedback without taking over the workbench. A move suggestion offers navigation. It never unlocks a grade or changes mastery.

Use a versioned canvas as another personal activity. The teacher chooses the order of built-in blocks, the relationship to one parameter, visible labels and an optional check. Fixed local drawing components and bounded arithmetic define the behavior. Unknown operators and malformed activities are rejected. Undefined numeric results stay undefined.

## Consequences

The teacher can create new combinations without arbitrary HTML or generated programs. More complicated simulations require an extension to the drawing vocabulary. Local checks cover only explicit and unambiguous cases. A teacher-authored key can be wrong. A general derivation still needs review. Guided feedback depends on provider availability, latency and quota. The offline examples and local checking remain usable without a connection.
