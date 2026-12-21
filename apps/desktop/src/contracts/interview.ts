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

export const problemId = z.enum(['bulk-pickup', 'shortest-burst', 'alarm-windows', 'shared-station'])
export type InterviewProblemId = z.infer<typeof problemId>
export const maxInterviewStatement = 12_000
const pastedInterviewProblem = z.strictObject({
  title: entryTitle,
  prompt: z.string().trim().min(1).max(maxInterviewStatement)
    .refine((text) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text)),
})
export const interviewProblem = z.union([problemId, pastedInterviewProblem])
export type InterviewProblem = z.infer<typeof interviewProblem>
export const roundPhase = z.enum(['intro', 'coding', 'behavioral', 'questions', 'scoring', 'finished'])
export type RoundPhase = z.infer<typeof roundPhase>
export const roundWork = z.strictObject({
  intro: z.string().max(1000),
  code: z.string().max(4000),
  approach: z.string().max(1000).optional(),
  tests: z.string().max(1000),
  costs: z.string().max(600),
  behavioral: z.string().max(2200),
  questions: z.string().max(1000),
})
export type RoundWork = z.infer<typeof roundWork>
export const roundScore = z.array(z.strictObject({ yes: z.boolean(), quote: z.string().max(300) })).length(4)
export type RoundScore = z.infer<typeof roundScore>
export const roundLimit = 60
export const interviewRound = roundWork.extend({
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
export const interviewData = interviewSettings.extend({
  stories: z.array(interviewStory).max(storyLimit),
  attempts: z.array(leetCodeAttempt).max(attemptLimit),
  rounds: z.array(interviewRound).max(roundLimit),
})
export type InterviewData = z.infer<typeof interviewData>
