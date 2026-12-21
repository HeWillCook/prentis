---
status: accepted
---

# Practice exams: the teacher suggests the key, the learner marks it after

For the ISYE 3770 final (December 12–15), the learner prepared outside Prentis. The practice final was the backbone of that preparation: method choice, traps, and scored drills by block. Prentis held the file but could do nothing with it. Until now, items came only from Beat checkpoints and kept bank entries, never from a teacher turn.

## Decision

**The teacher reads one practice exam the learner picks.** `/exam` opens **Practice exams**. The learner chooses a file they added (a PDF, Markdown or text file) and presses **Read this exam**. The app reads that file's text the way the reader does: from disk for a folder subject, or from the saved page text otherwise. It sends the text on its own lane: `preview_exam` and `read_exam`, with the short instructions in `exam.txt`. Those instructions are outside the pinned lesson prompt, so the ADR 13 ceiling does not move. The host checks three things: the file must be one of the subject's own sources; at most 24 pages and 6,000 characters a page; and at most 40,000 bytes per read. It refuses anything else rather than trimming it. The prompt carries only the subject name, its topic titles, the file name and the pages. It carries no notes, brief, profile, draft, history or other files. A longer exam becomes several reads, so every page is read. The reply must be exactly `{questions, note?}`. Each question is checked against a closed shape (`stem`, `key`, `answer`: number, expression or written; optional `number`, `page`, `topic`, and `table`: z, t, chi-square or F). The app assigns the id, status, source and time, and skips a stem it already holds from that file.

**A suggested key is untrusted until the learner keeps or fixes it.** Exam questions are stored in `subject.examQuestions`, with at most 300, each `suggested` or `kept`. As with bank entries, the status is a rule. `checkItem` abstains on a suggested key. Suggested questions stay out of mixed sets and self-built sittings, and the list never shows their keys. Keeping or fixing a key is the learner's deliberate act, made while sitting is off. That counts as having seen the answer, so a later try is not a first try (`itemAnswerSeen`).

**Try first, mark after.** The learner chose this over checking every key up front, which would have spoiled every first try. In **Practise**, and in a sitting of the whole exam (**Sit it as an exam**), a question is answered with its key hidden. When marking, the suggested key appears beside the answer. The learner presses **The key is right** or **Fix the key**, and only then does the local checker compare. A number key accepts the precision it was written to, or half a percent, whichever is wider. An expression is compared by the symbolic checker, except where the parser would misread it. It reads juxtaposed letters as a product and `a/bc` as `(a/b)c`, so `Sxx/Sxy` and `Sxy/Sxx` compare equal. In those cases, and for written working, the learner marks the answer themselves. A wrong "right" is the failure to prevent.

**A sitting score only.** The learner chose to keep this slice small. Exam questions count in a sitting's results, blind review and miss tags. They write no topic evidence and never move the path. A sitting stores exam answers unjudged at submit; `markSittingExamQuestion` marks each one after its key is kept. The served-item hash for an exam question leaves out the key, since the key is checked at marking. Changing a practice exam during a sitting is refused, like the bank.

**Tables stay part of the question.** A question that needs a z, t, χ² or F table says so ("Uses the t table"), and the stem never gives the table value, so practice keeps the lookup step.

## Consequences

The learner can practise the paper they would otherwise take to an outside chat, and the teacher does the transcription. Wrong keys are the learner's to catch, which is also good exam practice. Marking takes a click per question.

The topic evidence that sittings give checkpoints is not earned from exam questions. A later decision can map exam questions to path topics once real use shows the keys and topics are reliable.

The new lane is another provider call. Claude Code and Codex carry it too (ADR 15): `exam_with` takes only the chosen harness's own models and reads with `exam.txt` in a fresh process, with no tools, that never joins the lesson conversation. It shares the lesson slot, so it cannot run beside a lesson turn, and Stop cancels it.

The glossary's **Item** entry no longer says items never come from a teacher turn. They now can, but only through this lane and only as suggestions.
