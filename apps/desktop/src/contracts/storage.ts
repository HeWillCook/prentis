import { z } from 'zod'
import { assessment, checkpointSchema, id, orderSchema, responseConfig, responseFields, traceConfig } from './activity'

export const snapshot = z.strictObject({ revision: z.int().nonnegative(), draft: z.unknown() })
export interface StudyStore {
  load(): Promise<z.infer<typeof snapshot>>
  saveDraft(draft: Draft, expectedRevision: number): Promise<number>
  watchClose(onClose: () => void): Promise<void>
  finishClose(): Promise<void>
  stagePdf?(id: string, encoded: string): void
  readPdf?(id: string): Promise<string>
}

const thread = z.enum(['wake', 'questions'])
const message = z.strictObject({
  author: z.enum(['learner', 'teacher']), text: z.string().max(8000),
  assessment: assessment.optional(), correct: z.boolean().optional(),
})
const submission = z.strictObject({
  checkpoint: checkpointSchema, correct: z.boolean(), at: z.int().nonnegative(), assessment: assessment.optional(),
}).refine(({ checkpoint, assessment }) => checkpoint.kind === 'answer'
  && (!assessment || (assessment.attemptId === checkpoint.attemptId && assessment.competencyId === 'missed-wakeup')))
const trace = z.strictObject({ ...traceConfig.shape, cursor: z.int().min(0).max(8) })
const question = z.string().max(1000)
const interruptedTurn = z.strictObject({
  subjectId: z.literal('os'), threadId: thread, requestId: id, text: z.string().max(3000),
  checkpoint: checkpointSchema.optional(),
}).refine(turn => !turn.checkpoint || (turn.threadId === 'wake' && turn.checkpoint.activityId === 'first-trace'
  && turn.requestId === turn.checkpoint.requestId))
const lesson = z.strictObject({
  threadId: thread, messages: z.strictObject({ wake: z.array(message), questions: z.array(message) }),
  revision: z.int().positive(), sequence: z.int().nonnegative(), trace, saved: trace.optional(),
  response: z.strictObject({ ...responseConfig.shape, ...responseFields }),
  hintsUsed: z.int().min(0).max(1000), solutionSeen: z.boolean(), submissions: z.array(submission),
  retry: interruptedTurn.optional(), paused: interruptedTurn.optional(),
  error: z.string().max(1000).optional(), next: assessment.shape.finding.optional(),
}).refine(state => (!state.retry || state.retry.threadId === state.threadId) && state.paused?.threadId !== state.threadId)
const artifactFields = {
  version: z.literal(1), id, at: z.int().nonnegative(),
  activityId: z.enum(['first-trace', 'photo-export']),
  origin: z.enum(['upload', 'teacher', 'learner']).optional(),
}
const timelineArtifact = z.strictObject({
  ...artifactFields, order: orderSchema, buffered: z.boolean(),
}).refine(({ activityId, order, buffered }) => {
  const observer = order.filter(event => event !== 'set' && event !== 'signal').join()
  return activityId === 'first-trace' ? observer === 'read,register,wait'
    : !buffered && observer === 'read,read,register,wait'
})
export type TimelineArtifact = z.infer<typeof timelineArtifact>
const title = z.string().trim().min(1).max(160)
export const artifactSchema = z.union([
  timelineArtifact,
  z.strictObject({ ...artifactFields, title, kind: z.literal('pdf') }),
  z.strictObject({ ...artifactFields, title, kind: z.enum(['note', 'flashcard', 'diagram']),
    body: z.string().trim().min(1).max(16000) }),
]).refine(item => item.origin !== 'upload' || ('kind' in item && (item.kind === 'pdf' || item.kind === 'note')))
export type Artifact = z.infer<typeof artifactSchema>
export type ActivityId = Artifact['activityId']

export const studyDraft = z.strictObject({
  version: z.literal(1), subjectId: z.literal('os'), lesson,
  drafts: z.strictObject({ wake: question, questions: question }),
  view: z.enum(['lesson', 'progress', 'export']),
  activeLesson: z.enum(['wake', 'export']).optional(),
  exportChat: z.strictObject({ draft: question, messages: z.array(message) }).optional(),
  challenge: z.strictObject({
    order: orderSchema, reason: z.string().max(120), attempts: z.array(submission), editing: z.boolean().optional(),
    explored: z.boolean().optional(),
  }),
  corrections: z.record(id, z.enum(['dismiss', 'unclear'])),
  timelineFirst: z.boolean(),
  textView: z.boolean().optional(),
  artifacts: z.array(artifactSchema).refine(items => new Set(items.map(item => item.id)).size === items.length).optional(),
})
export type Draft = z.infer<typeof studyDraft>
export type Submission = z.infer<typeof submission>
