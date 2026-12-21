---
status: accepted
---

# Give Mock interview its own interviewer lane

A Sitting blocks teacher and chat sends until submission. Technical interviews include clarifying questions and spoken follow-ups while the candidate still has work to do.

## Decision

**Mock interview** is a focused Practice surface in the Interview pack. It uses wall-clock stages of 3, 35, 15, 5 and 2 minutes. The learner can finish a stage early. The plain editor is local and the app never executes its contents. The learner can close the surface and return to the saved round while the clock continues.

The Interview pack uses the existing no-tools chat transport with a dedicated prompt and a subject-scoped preview. It sends the relevant problem, selected story or round work only on an explicit action. In-round responses select a locally authored fact or a neutral follow-up by ID; the app buffers and validates the complete response before displaying any text. Scoring can quote evidence from the candidate's work and sets no learning evidence. An active Sitting refuses the interview lane too.

The teacher can propose the pack from Settings. The learner confirms it using the existing pack choice. The pack's scoped prompt has its own 2,500-byte ceiling. The existing lesson prompt and its hash stay pinned. Interview data lives in the subject and stays there when the pack is off.

The Story Bank stores learner-authored stories with a configurable principle set and targets. The LeetCode attempt log stores a link and the learner's own observations. Unresolved mock and LeetCode misses are review candidates in the existing queue, due the next local day. Repeated misses keep their original place; a successful unaided retry closes them without writing evidence or changing the review ladder.

## Consequences

The interviewer can adapt which question to ask while its phrasing and facts come from a small local set. It cannot clarify an unsupported detail; the learner can state an assumption. A round can run offline and retain its draft. Teacher follow-ups and scores require a connected teacher. The score is a tracing judgment the learner can inspect against the submitted text.
