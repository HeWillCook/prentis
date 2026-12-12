# Teaching alongside an unfinished exercise

Approved for personal study · December 12, 2026

Implemented in Drafting Room. See the [Blueprint experience review](../../trials/adaptive-teaching.md) for verified behavior and outstanding checks.

## The first case to get right

A learner has a probability exercise open, with a partial answer they have kept private. They ask “Why does a bigger sample make this less spread out?” Today a text reply can pass every check. Changing the sample size also rescales the graph, so the bell curve appears just as wide.

The teacher should explain the relationship and show it using the current numbers, without waiting for “draw me a graph.” If the learner says “I see it getting narrower, but where does the square root come from?”, keep the useful example and work through that missing link. The learner can finish the original exercise at any point. Losing their draft, revealing the answer uninvited or moving them to a different exercise would defeat the purpose.

## Approaches

The learner chose **A and B together**.

- **A. Improve the teacher instructions.** This helps the teacher choose an explanation but leaves it unable to point at existing work.
- **B. Let the teacher demonstrate something on the workbench.** This requires validated actions and a way to return to the problem. Without A, the teacher may still wait for the learner to ask for a specific tool.
- **C. Build a long-term model of understanding.** Defer this. We can adapt to the learner's words and shared work now. Claims about what helped over time need evidence from later independent practice.

## How a conversation should unfold

Use the same teaching guidance on the first turn and on continued turns. Give the teacher a short description of each available action, what the learner will see, its limits and an example of when to choose it. Keep the instructions for lesson planning separate from help during practice.

1. Answer the question the learner asked. Use their example and the step they can see. Respect “just tell me,” “hint only,” “no graphs” and requests to explore quietly.
2. Choose the simplest explanation likely to resolve the confusion. A definition may take one sentence. For a change in behavior, show what varies and what stays fixed. For a missing calculation, expand just that step. When the problem is ambiguous, ask one focused question.
3. When a demonstration helps, include it in this reply. Say what to look at and why it matters. Invite a prediction before a consequential reveal when useful. Never make a learner pass a quiz to get an explanation.
4. Use the next message to update the explanation. Preserve what made sense, change what failed and connect back to the original decision. A repeated question is a reason to reconsider the explanation.

For example, with independent observations of mean 50 and standard deviation 10, compare samples of 25 and 100. Keep the same axes. The mean stays at 50 and the standard error falls from 2 to 1. If the learner asks why, explain that adding independent observations adds their variances, dividing the sum by n divides its variance by n², and taking the square root gives σ/√n. If computing that value is the unanswered exercise itself, use nearby numbers or withhold the result until requested.

## What the learner controls

Keep the original question, response and next action in place. Show one explanation beside the relevant control or immediately below the relevant step. A small marker and a text label connect it to the work. On a narrow screen keep it next to that step, with a direct route to the composer. A reply must never take keyboard focus from someone still working.

| Learner action | Result |
| --- | --- |
| Ask normally, including “that part helped, but…” | The teacher uses that distinction in its next reply. No ratings required. |
| **Adjust this** | Focus the composer with the explanation identified. The learner can say “keep the graph, use smaller numbers” or “slow down here.” |
| **Try another way** | Prepare an editable request for a different explanation. Change the representation or example meaningfully. Rephrasing the same paragraph is insufficient. |
| **Dismiss** | Close immediately, even offline. Restore focus to the relevant control if focus was inside the explanation. Send nothing and infer nothing about understanding. |
| **Show again** on the reply | Reopen the saved explanation locally. Keep earlier versions accessible after a revision. |

Keep **Try another way** available on a text-only answer too. If an explanation misses twice, use what the learner said to isolate a smaller obstacle. If the obstacle is still unclear, ask what stopped making sense before offering another example.

The shortcuts are optional. Ordinary language has the same effect. Preserve any existing composer draft and let the learner cancel a prepared request. Only Send or the existing explicit Steer action contacts the teacher. Never interrupt an in-flight turn because someone clicked a feedback control.

Show what will accompany the question in plain language, for example “Step 2 · Graph included · Your answer is private.” **Include my work** copies only the chosen response into the editable message for review. Keep the existing explicit reasoning shortcut. Never automatically share typed answers, unrevealed steps, hidden keys, other drafts or a history of gestures.

## Workbench behavior

Use a single optional, versioned explanation in a teacher reply. The app binds it to the submitted exercise and visible step. A teacher may do one of the following.

- **Point.** Highlight an allowlisted visible field, diagram node or step. A short label explains what matters. Never rely on color alone.
- **Demonstrate.** Attach a temporary worked example, diagram, plot, slope field, card or practice question using the existing validated activities. A short sequence can unpack one step without advancing the exercise.
- **Compare.** Show a reversible variation of the current plot or slope field. Start with normal sample sizes and initial values for linear differential equations. Compute both series locally using shared axes, distinguish the lines by pattern and label, and provide numerical text equivalents. Keep all manipulation local.

To refine an explanation, return a complete validated revision for the same place. Retain relevant parameters and the learner's demonstrated settings unless the requested change requires different ones. To switch approaches, replace only the explanation. Keep the prior version on its original reply. Avoid nested exercises, stacked panels and silent resets of the learner's work.

The existing full activity remains available for starting a lesson or deliberately moving on. A plan still requires acceptance. Never interpret an invalid explanation as permission to switch the main activity. Plain text remains valid for a direct answer or an unsupported visualization.

## Implementation boundaries

Follow the [architecture](../../../ARCHITECTURE.md), [portable subjects](../../adr/0005-portable-subjects.md) and [conversation continuity](../../adr/0006-conversation-continuity.md) decisions.

- Portable TypeScript owns validation, the relationship to the original exercise, visible context and revision handling. React renders the result. The native adapter supplies the same teaching guidance throughout a conversation. Keep the existing provider, permissions, preview and one authorized request per send.
- Extend the existing visible-step projection with the visible explanation's kind, target and public settings when applicable. Include any learner-selected feedback in their message. Show this scope in preview. Bound the projection, respect source exclusions and omit hidden material. A fresh conversation must be able to handle “change this graph” without relying on provider memory.
- Save explanation versions and their separate local state with the replies. Store the active reference separately from the main activity pointer. Older subjects without explanations must still open. Validate links on restore and after folder edits. A temporary example should not appear as a new path step or standalone library activity.
- Check the initiating subject, thread, activity, step and explanation revision before displaying a reply in place. If the learner edits the workbench, dismisses help or moves on during generation, keep the result available on its message with the original context. Never reopen dismissed help automatically on a late response. A pending follow-up draft alone does not invalidate the explanation. Stop, Steer and recovery retain their current draft guarantees.
- For example, if a learner asks for a new graph at step 2, dismisses the old graph and advances to step 3, the reply says “When you asked · Step 2.” Opening it shows the saved example on its own. It cannot annotate step 3 or move the learner back.
- Reject unknown targets, malformed actions, incompatible comparisons and conflicting actions. Preserve usable text and show a brief recovery option if a requested visual failed. Distinguish plain text, rejected visuals and stale replies in local diagnostics without recording learner content. No generated scripts, extra model calls or automatic retries.
- Keep questions, demonstrations and feedback separate from assessment. Neither “that helped” nor a dismissal establishes independence, failure or a permanent preference.

## How we will know it works

Write the first failing example around a personal study question that receives a comparison while a private answer is in progress. Verify the original step, answer and reveal state survive refinement, a change of tool, dismissal and reopening. Verify the plotted widths actually change on common axes.

Cover an ordinary definition, a hint without spoilers, an explicit full answer, an unsupported graph, malformed output, a late reply after dismissal, a changed exercise, cancellation, a fresh session and offline reopening. Check that feedback preparation and local experimentation make zero provider calls.

Run focused checks and `pnpm check`. Follow the [experience review](../../../PRODUCT.md#experience-review) at both desktop widths. Separately evaluate the live teacher with synthetic prompts when authorized. Ask a learner to explain what changed, what the teacher saw, and to solve a related problem unaided. A high tool count is not a success criterion.
