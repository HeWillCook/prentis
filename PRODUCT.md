# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React and TypeScript in a Tauri 2 desktop shell, macOS first. The web interface runs inside the app. A future tablet companion should be able to join the same learning activity; it is not part of this proof.

## Users

Students preparing for an exam, professionals practicing a skill, and people exploring for pleasure. One person can be all three. The first learner already brings notes and practice tests to chat, values being able to ask basic questions privately, and loses momentum switching between explanations and outside tools.

## Product Purpose

Help someone do something tomorrow they needed help with today. A [subject](GLOSSARY.md) is the durable home for that goal. A thread is one way into it, not the boundary of the teacher's memory.

## Positioning

The teacher and learner work on the same object. The learner can point to an event, predict an outcome, test a change, and ask why. The teacher can use that work to decide whether to explain, challenge, or get out of the way. The learner keeps the work even if the model changes or disconnects.

## Product Principles

1. **Ask without penalty.** Answer the question that was asked. Keep the unfinished problem in place. Curiosity and time away are not negative evidence.
2. **Make the learner's reasoning matter.** Pause before a consequential reveal. Two different explanations of the same answer should be able to produce different follow-ups. Allow quiet exploration and direct answers too.
3. **Show what supports a judgment.** Prefer “You found the gap after a hint. Try a new example unaided” to “80% mastered.” Link the attempt, show help received, and allow correction. Keep transfer and retention distinct.
4. **Offer direction without taking control.** Suggest one useful next step, why now, and roughly how long it takes. Allow a shorter route, a different branch, or a break. Use goals, deadlines, explicit preferences and later performance, not a permanent learning-style label.
5. **Respect attention and privacy.** Keep manipulation local. Show what will be sent and let the learner exclude material. No background observation of typing, cameras, or other apps.

## Starting a subject

Connect a teacher, name a subject and choose a private folder. Open an existing folder to resume on another Mac. Begin in Learn with one open question. The teacher learns the desired outcome, prior experience, useful materials and constraints through conversation. A course code alone never selects the curriculum. As soon as there is enough direction, propose a revisable path and prepare its first activity together. Give the learner one clear action to start, with room to steer.

Each personal subject has one main conversation. Bring the workbench in when there is something to try. Let the teacher propose a change based on the learner’s reasoning or a new constraint. Keep the current activity available while discussing the change. Moving or removing a topic preserves its history. A prior artifact can become useful again without starting another conversation.

## Operating Context

| Moment | What should be obvious |
| --- | --- |
| Open a subject | What am I working toward? Why this suggestion? Where can I see the source or pick another route? |
| Work through a problem | What can I try before the answer appears? How do I ask for help, replay, or submit? |
| Receive feedback | Which step mattered? What was checked, what did the teacher infer, and how can I disagree? |
| Return later | Can I resume my exact draft or start fresh without repeating my history or seeing the solution? |

Keep navigation secondary and collapsible. In a thread, let the conversation and resizable workbench share focus; hide the workbench for ordinary conversation. Keep the prompt, relevant state and next action together. A hint should point to the work, not bury it in a new transcript. Use shared typography, spacing, focus and control patterns across tools. Avoid a dashboard of competing actions or a wall of decorative progress indicators.

In the personal study chat composer, Enter sends the message with the context shown. Shift+Enter adds a line. Adding a file makes it available to the teacher on each message in this subject, including after reopening. Show the file count and provider. Keep preview under More. Let the learner remove files. Uploading alone starts no turn. When there are files and no question or plan yet, offer to plan a first lesson. Check the available materials before asking the learner for details. Handle large documents automatically and cite original pages. Show the outgoing message immediately and keep progress and Stop reachable during a turn. Keep the teacher connected to this subject across messages. Let learners navigate, practice and write while waiting. Preserve their place, work and unsent text when a reply arrives. Escape interrupts and restores the draft. Steer interrupts and sends the original question with the new direction. A learner who just types has shared nothing new. A teacher may change the active example to address the learner’s question. Keep earlier attempts accessible and ask before replacing the learning path.

In [Drafting Room](docs/superpowers/specs/2026-12-12-drafting-room.md), let the teacher point to a named part of the current drawing. Selecting the reference focuses that part. Choosing a label in the drawing attaches a removable, visible prefix to the next question. Keep that gesture separate from predicting an answer. Redraw repeats the artwork and Replay runs the exercise. Use the M/W book mark on both Paper and Blueprint.

## Help during practice

In personal study, answer the question in the context of the unfinished step. When seeing a relationship would help, show it in the same reply. Point to a visible detail, work through a smaller example or compare two cases on shared axes. Keep a quick definition short. Respect requests for a hint, an answer or quiet practice.

Keep one explanation on the workbench. Preserve the learner’s answer, reveal state and place. Use what they say and the settings they share to revise the example or change the approach. **Adjust this** and **Try another way** prepare editable questions. A dismissal sends nothing and says nothing about understanding. Keep earlier explanations with their replies. A late reply must never take over new work.

Show whether the active explanation is included in the next message. Leave typed answers out unless the learner chooses to share them. A temporary exercise has its own answers and earns no credit toward independence. See the [Blueprint experience review](docs/trials/adaptive-teaching.md).

## Guided practice

A learner can submit the current step before finishing a problem. In Guided, explain the scope on first use and check each deliberate submission in place. Enter submits an answer, Shift+Enter adds a line. In Independent, use the local key where possible. In Explore, let the learner write and experiment quietly. Use the same gestures in examples and scratch copies. A teacher may offer a cue or invite the next step. Keep the answer editable and let the learner choose when to advance. Handling one error well matters more than completing a worksheet.

When an explanation misses, change how the learner can investigate the idea. A shared slider can link a drawing, a number and an optional prediction. Keep axes stable when comparing quantities. The [guided practice review](docs/trials/guided-practice.md) uses two different questions about one distribution to illustrate this.

## Accessibility & Inclusion

Every essential action needs a keyboard path, visible focus, and an understandable name. Offer text equivalents and move controls for timelines, not just dragging, motion or color. Respect reduced motion. Announce meaningful changes without reading every streaming token aloud. Narrow panes and larger text must not hide the question or submission controls.

## Motivation

Progress belongs to the whole subject. Lead with one useful next action and a connected path through the real topics. Use color, labels and icons to distinguish the suggested step, work in progress and demonstrated independence. Keep the visual language professional and functional. Leave out scenery, currencies and decorative badges.

Use four destinations within a subject. Progress shows the path. Learn keeps the active session available during review. Topics opens the history of each topic. Artifacts collects the subject’s materials.

Use the same topic order, suggested exercise and evidence in Map and List. A raised key opens the exercise. Its topic name opens the history. Use depth sparingly for actions, selected navigation and timeline steps. Pair color with a label or symbol. Use Drafting Room throughout Manywise. Start with Blueprint and raised keys. Let learners switch between Paper and Blueprint or change key height without leaving their work. Preserve those choices across upgrades.

Separate Uploads from Created in Manywise in both the library and individual topics. Keep origin visible even when an imported note and a generated note share a title. Let the learner search across topics, switch sections without retyping, and cancel an upload without losing their place.

The path and the alphabetical topic index open the same topic page. Keep exercises, reusable artifacts, past answers and corrections there. Let the learner replay a checked exercise without seeing the old reasoning first. Changes to a practice copy only persist when explicitly saved as a new artifact.

Count a topic as practiced after an answer submission. Derive skill milestones from the evidence across related topics. An explanation with help can earn recognition while independence still needs a separate demonstration. Never take away progress for missing a day or asking a question.

## Experience Review

For every changed flow, demonstrate it with realistic content in a narrow and a wide desktop window. Review the actual running app, not only component snapshots.

- Walk the happy path and a wrong turn using only the keyboard. Check focus after a hint, resize, cancellation and return. Check contrast, zoom, reduced motion and the text equivalent.
- Exercise relevant empty, loading, offline, error and unsupported states. Show what still works, what was saved, and one safe recovery action. Never silently replace a draft.
- Ask a person to point out the next decision and what the teacher saw. If they cannot, revise the flow even when all tests pass. Record the observation and remaining issues with the change.

## Evidence on Hand

The [first lesson and trial](docs/superpowers/specs/2026-12-11-manywise-poc-design.md) are a design based on the founder's workflow, not measured results. The visual identity, provider eligibility and effectiveness are unproven. Expand beyond this lesson only after testing whether the learner can apply it elsewhere and wants to return.
