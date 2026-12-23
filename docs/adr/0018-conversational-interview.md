---
status: accepted
---

# Run a practice interview as a conversation the learner shapes

[ADR 16](0016-interview-pack.md) gave Mock interview fixed wall-clock stages, a form for each stage, a word-list guard over every reply and a four-line score. On first real use the learner called it staged and scripted. The guard was the main cause: run over 20 ordinary interviewer lines ("Sure, take your time", "No, the input isn't sorted"), it replaced 19 with the same nudge. The app was protecting the learner from a hint by removing the interviewer.

## Decision

**An interview is a saved conversation beside a scratchpad.** The learner says what they're practicing and how it should go, in their own words, or leaves it empty and is asked. `/interview backend role, go easy` fills that in. The interviewer speaks first. The learner can redirect it by saying so, edit **How this should go**, set or drop a timer, ask for a hint, or end it. Nothing advances by itself, and a timer only informs. There is no problem list, stage or score form. Several interviews can be open. Messages, the scratchpad and the unsent answer are saved as they're written, and the learner can delete an interview.

**Replies are not filtered.** The interviewer is told not to volunteer an approach, code or an answer, and to give help when asked. **Help is recorded, not blocked.** A request for a hint, or a reply the interviewer opens with `[help]`, marks the interview With help. The app strips the mark before showing the text. The label can only be added.

**Ending asks for feedback in prose,** quoting the learner's words or code, and the conversation can continue from there. It sets no score, evidence, mastery or review item. LeetCode retries still come back through Review and Today.

**It uses the lesson model.** An interview is main practice, not a quick question beside a card, so it takes the learner's Lessons choice instead of the lightest chat model ([ADR 15](0015-claude-code-codex-and-model-choice.md)). It stays on the same teacher and plan.

**The boundary is unchanged.** The interview still runs on the no-tools chat lane with a one-use approval. It carries only the brief, the conversation, the scratchpad and the time. No notes, files, profile or lesson history go with it. Pasted text is untrusted study data, and replies render as inert Markdown. An active Sitting refuses the lane. When a long interview passes the 48,000-character limit, the oldest messages are left out and the interviewer is told.

This replaces the Mock interview, guard and scoring parts of ADR 16. The Story Bank, LeetCode log and pack confirmation stand.

## Consequences

The interviewer can sometimes say too much. Its own mark and the hint check can both miss that, so With help is a floor, not a guarantee. Because an interview writes no evidence, a miss never becomes a false claim of independence.

Interviews use more of the learner's plan than before: a heavier model, with the conversation sent on each turn.

Old timed rounds stay in the subject and open read-only if they hold any writing. The new `interview.sessions` field is refused by builds from before this change, so a subject with a new interview needs this version or later.
