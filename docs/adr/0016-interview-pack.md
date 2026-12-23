---
status: accepted, partly superseded by [ADR 18](0018-conversational-interview.md)
---

# Give Mock interview its own interviewer lane

> The stages, reply guard, score and mock retries below were replaced by [ADR 18](0018-conversational-interview.md). The Story Bank, LeetCode log, pack confirmation and scoped lane still stand.

A Sitting blocks teacher and chat sends until submission. Technical interviews include clarifying questions and spoken follow-ups while the candidate still has work to do.

## Decision

**Mock interview** is a focused Practice surface in the Interview pack. It uses wall-clock stages of 3, 35, 15, 5 and 2 minutes. The learner can finish a stage early. The plain editor is local and the app never executes its contents. The learner can close the surface and return to the saved round while the clock continues.

The Interview pack uses the existing no-tools chat transport with a dedicated prompt and a subject-scoped preview. It sends the relevant problem, selected story or round work only on an explicit action. A mock can use any of the four built-in problems or a learner-pasted statement of up to 12,000 characters. The subject stores the statement with the round and a retry uses the same problem. Pasted text is untrusted study data.

The mock interviewer writes free text. The app buffers each reply and a portable guard admits grounded problem facts, neutral follow-ups, and questions about the approach or costs the learner already stated. Code, new approaches or costs, and unsupported wording are replaced with a neutral nudge. An explicit hint request records With help locally even though the interceptor supplies only the nudge. Ordinary clarification and held replies create no evidence. The Story Bank keeps its follow-up IDs. Scoring can quote evidence from the candidate's work and sets no learning evidence. An active Sitting refuses the interview lane too.

The teacher can propose the pack from Settings. The learner confirms it using the existing pack choice. The pack's scoped prompt has its own 2,500-byte ceiling. The existing lesson prompt and its hash stay pinned. Interview data lives in the subject and stays there when the pack is off.

The Story Bank stores learner-authored stories with a configurable principle set and targets. The LeetCode attempt log stores a link and the learner's own observations. Unresolved mock and LeetCode misses are review candidates in the existing queue, due the next local day. Repeated misses keep their original place; a successful unaided retry closes them without writing evidence or changing the review ladder.

## Consequences

The interviewer can choose its wording. The conservative guard may hold a legitimate paraphrase, especially when the pasted problem has an unusual format. If a detail is missing, the learner can state an assumption. A round can run offline and retain its draft. Teacher follow-ups and scores require a connected teacher. The score is a tracing judgment the learner can inspect against the submitted text.
