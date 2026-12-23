import { z } from 'zod'
import { id } from './activity'
import { entryTitle } from './bank'

export const storyText = z.string().trim().min(1).max(1000)
export const principleName = z.string().trim().min(1).max(100)
export const interviewSettings = z.strictObject({
  principles: z.array(principleName).max(24).refine((names) => new Set(names).size === names.length),
  starTarget: z.int().min(0).max(30),
  genaiTarget: z.int().min(0).max(30),
})
const storyFields = {
  id,
  title: entryTitle,
  situation: storyText,
  task: storyText,
  actions: storyText,
  result: storyText,
  principles: z.array(principleName).min(1).max(24).refine((names) => new Set(names).size === names.length),
}
export const interviewStory = z.discriminatedUnion('kind', [
  z.strictObject({ ...storyFields, kind: z.literal('star') }),
  z.strictObject({
    ...storyFields, kind: z.literal('genai'), contribution: storyText, checks: storyText, change: storyText,
  }),
])
export type InterviewStory = z.infer<typeof interviewStory>

const leetCodeLink = z.string().trim().max(240).regex(
  /^https:\/\/(?:www\.)?leetcode\.com\/problems\/[a-z0-9][a-z0-9-]*(?:\/description)?\/?(?:[?#]\S*)?$/,
).transform((url) => 'https://leetcode.com/problems/' + url.split('/')[4]!.split(/[?#]/)[0] + '/')
const attemptWork = {
  id,
  title: entryTitle,
  url: leetCodeLink,
  help: z.enum(['unaided', 'hinted']),
  solved: z.boolean(),
  minutes: z.int().min(1).max(600),
  bug: z.string().trim().max(500),
  retry: z.string().trim().max(500),
}
export const attemptLimit = 300
export const leetCodeAttempt = z.strictObject({
  ...attemptWork, at: z.int().nonnegative(), day: z.iso.date(),
}).refine((a) => (a.solved && a.help === 'unaided') || !!a.retry)
export type LeetCodeAttempt = z.infer<typeof leetCodeAttempt>

const problemId = z.enum(['bulk-pickup', 'shortest-burst', 'alarm-windows', 'shared-station'])
const maxInterviewStatement = 12_000
const pastedInterviewProblem = z.strictObject({
  title: entryTitle,
  prompt: z.string().trim().min(1).max(maxInterviewStatement)
    .refine((text) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text)),
})
const interviewProblem = z.union([problemId, pastedInterviewProblem])
const roundPhase = z.enum(['intro', 'coding', 'behavioral', 'questions', 'scoring', 'finished'])
const roundWork = z.strictObject({
  intro: z.string().max(1000),
  code: z.string().max(4000),
  approach: z.string().max(1000).optional(),
  tests: z.string().max(1000),
  costs: z.string().max(600),
  behavioral: z.string().max(2200),
  questions: z.string().max(1000),
})
const roundScore = z.array(z.strictObject({ yes: z.boolean(), quote: z.string().max(300) })).length(4)
const roundLimit = 60
const interviewRound = roundWork.extend({
  id,
  problem: interviewProblem,
  stage: roundPhase,
  stageAt: z.int().nonnegative(),
  startedAt: z.int().nonnegative(),
  behavioralPrompt: z.int().min(0).max(3),
  retryOf: id.optional(),
  abandoned: z.boolean().optional(),
  assisted: z.boolean().optional(),
  hintRequested: z.literal(true).optional(),
  scored: z.strictObject({ items: roundScore, at: z.int().nonnegative(), day: z.iso.date() }).optional(),
})
export type InterviewRound = z.infer<typeof interviewRound>
export const storyLimit = 60

// One practice interview: a saved conversation beside a scratchpad. The learner says how it
// should run in `brief` and can change that, or anything else, at any point (ADR 18).
export const interviewMessage = z.strictObject({
  from: z.enum(['learner', 'interviewer']),
  text: z.string().min(1).max(8000),
  at: z.int().nonnegative(),
})
export type InterviewMessage = z.infer<typeof interviewMessage>
export const maxInterviewBrief = 12_000
export const maxInterviewPad = 12_000
export const interviewMessageLimit = 300
export const interviewSession = z.strictObject({
  id,
  brief: z.string().max(maxInterviewBrief),
  messages: z.array(interviewMessage).max(interviewMessageLimit),
  pad: z.string().max(maxInterviewPad),
  // The unsent message, so closing the window never loses it.
  draft: z.string().max(8000),
  startedAt: z.int().nonnegative(),
  timer: z.strictObject({ minutes: z.int().min(1).max(240), at: z.int().nonnegative() }).optional(),
  // Set when the learner ends the interview. `after` counts the messages before it, so the
  // feedback that follows can be told apart from the interview itself.
  ended: z.strictObject({ at: z.int().nonnegative(), after: z.int().nonnegative() }).optional(),
  // Sticky: the learner asked for help, or the interviewer said it gave some.
  helped: z.literal(true).optional(),
})
export type InterviewSession = z.infer<typeof interviewSession>
export const interviewSessionLimit = 60
export const interviewData = interviewSettings.extend({
  stories: z.array(interviewStory).max(storyLimit),
  attempts: z.array(leetCodeAttempt).max(attemptLimit),
  // Rounds from the timed form that ADR 18 replaced. Read-only: kept so no saved work is lost.
  rounds: z.array(interviewRound).max(roundLimit),
  sessions: z.array(interviewSession).max(interviewSessionLimit).optional(),
})
export type InterviewData = z.infer<typeof interviewData>
