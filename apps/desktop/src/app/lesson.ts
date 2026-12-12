import {
  assessment, checkpointSchema, reasons, type Assessment, type Checkpoint, type TeacherEvent, type Turn, type Submission,
} from '../contracts'
import { apply } from '../workbench'
import {
  inspectTrace, tools, type ResponseAction, type ResponseState, type StepperAction, type StepperState,
} from '../teaching-tools'

const subjectId = 'os'
const competencyId = 'missed-wakeup'
const activityId = 'first-trace'
export const predictionPause = 2
const responseTool = tools.response
const stepper = tools.stepper

function firstTrace(): StepperState {
  const scope = { requestId: 'start', activityId, competencyId }
  const result = apply({ ...scope, revision: 0 }, {
    ...scope, type: 'open', version: 1, tool: 'stepper', checkpoints: [predictionPause],
    config: { order: ['read', 'set', 'signal', 'register', 'wait'], buffered: false, goal: 'predict' },
  })
  const activity = result.state.activity
  if (activity?.tool !== 'stepper') throw new Error('Invalid example')
  return { ...stepper.initial(activity.config), cursor: predictionPause }
}

type ThreadId = 'wake' | 'questions'
type Message = { author: 'learner' | 'teacher'; text: string; assessment?: Assessment; correct?: boolean }
type Delivery = { turn: Turn; revision: number; text: string; assessment?: Assessment }
export type LessonState = {
  threadId: ThreadId
  messages: Record<ThreadId, Message[]>
  revision: number
  sequence: number
  trace: StepperState
  saved?: StepperState
  response: ResponseState
  hintsUsed: number
  solutionSeen: boolean
  submissions: Submission[]
  pending?: Delivery
  retry?: Turn
  paused?: Turn
  error?: string
  next?: Assessment['finding']
}

export function createLesson(): LessonState {
  return {
    threadId: 'wake', messages: { wake: [], questions: [] }, revision: 1, sequence: 0,
    trace: firstTrace(), response: responseTool.initial({ choices: Object.values(reasons) }),
    hintsUsed: 0, solutionSeen: false, submissions: [],
  }
}

export type LearnerAction = StepperAction | ResponseAction
  | { type: 'switch'; threadId: ThreadId }
  | { type: 'ask'; text: string }
  | { type: 'send'; checkpoint: Checkpoint; at?: number }
  | { type: 'event'; turn: Turn; event: TeacherEvent }
  | { type: 'exposed' } | { type: 'cancel' } | { type: 'retry' } | { type: 'explore' } | { type: 'resume' } | { type: 'buffer' }

function selectedResponse(response: ResponseState) {
  return response.choice === reasons.other ? response : { ...response, explanation: '' }
}

export function preview(state: LessonState, kind: Checkpoint['kind'] = 'answer'): Checkpoint {
  return checkpointSchema.parse({
    type: 'checkpoint', version: 1, requestId: `request-${state.sequence + 1}`, activityId,
    attemptId: `attempt-${state.submissions.length + 1}`, revision: state.revision, kind,
    response: responseTool.project(selectedResponse(state.response)), stateDelta: stepper.project(state.trace),
    hintsUsed: state.hintsUsed, solutionSeen: state.solutionSeen,
  })
}

export function canSubmit(state: LessonState) {
  const { prediction, choice, explanation } = state.response
  return !state.saved && prediction !== null && !!choice && (choice !== reasons.other || !!explanation.trim())
}

function append(state: LessonState, message: Message) {
  const { threadId, messages } = state
  return { ...messages, [threadId]: [...messages[threadId], message] }
}

function begin(state: LessonState, text: string, checkpoint?: Checkpoint, at = 0): LessonState {
  const sequence = state.sequence + 1
  const turn = { subjectId, threadId: state.threadId, requestId: `request-${sequence}`, text, checkpoint }
  const result = { ...state, sequence, messages: append(state, { author: 'learner', text }),
    pending: { turn, revision: state.revision, text: '' }, error: undefined, retry: undefined }
  if (checkpoint?.kind !== 'answer') return result
  const outcome = inspectTrace(state.trace.order, state.trace.buffered)
  const correct = checkpoint.response.prediction === !outcome.blocked
  return { ...result, submissions: [...state.submissions, { checkpoint, correct, at }] }
}

function interrupt(state: LessonState, error: string): LessonState {
  return { ...state, pending: undefined, retry: state.pending?.turn, error }
}

function receive(state: LessonState, turn: Turn, event: TeacherEvent): LessonState {
  const { pending } = state
  if (!pending || turn.requestId !== pending.turn.requestId || pending.revision !== state.revision
    || turn.threadId !== state.threadId || turn.subjectId !== subjectId) return state
  const checkpoint = pending.turn.checkpoint
  if (event.type === 'unsupported') {
    return { ...state, pending: undefined, messages: append(state, {
      author: 'teacher', text: 'That tool isn’t available. Ask me to explain it in text instead.',
    }) }
  }
  if (event.type === 'failure') return interrupt(state, event.message)
  if (event.type === 'usage') return state
  if (event.type === 'text') return { ...state, pending: { ...pending, text: pending.text + event.delta } }
  if (event.type === 'action') {
    const result = assessment.safeParse(event.data).data
    if (checkpoint?.kind !== 'answer' || !result || pending.assessment || result.requestId !== turn.requestId
      || result.competencyId !== competencyId || result.attemptId !== checkpoint.attemptId) {
      return interrupt(state, 'I can’t apply that feedback. Your timeline is unchanged.')
    }
    return { ...state, pending: { ...pending, assessment: result } }
  }
  const feedback = pending.assessment
  if (checkpoint?.kind === 'answer' && !feedback) return interrupt(state, 'No assessment arrived. Try again.')
  const complete = {
    ...state, pending: undefined,
    messages: append(state, { author: 'teacher', text: pending.text, assessment: feedback,
      correct: feedback && state.submissions.at(-1)?.correct }),
  }
  if (!feedback) {
    return { ...complete, hintsUsed: Math.min(1000, state.hintsUsed + (checkpoint?.kind === 'hint' ? 1 : 0)),
      solutionSeen: state.solutionSeen || checkpoint?.kind === 'solution' }
  }
  const submissions = state.submissions.map(submission => submission.checkpoint.attemptId === feedback.attemptId
    ? { ...submission, assessment: feedback } : submission)
  const next = feedback.finding
  const assessed = { ...complete, submissions, next, solutionSeen: true, revision: state.revision + 1 }
  if (next === 'clarify' || next === 'reflect') return assessed
  const trace = next === 'construct-counterexample'
    ? stepper.reduce(state.trace, { type: 'move', index: 3, direction: -1 })
    : { ...state.trace, cursor: 3 }
  return { ...assessed, trace, saved: state.trace }
}

export function reduceLesson(state: LessonState, action: LearnerAction): LessonState {
  if (action.type === 'exposed') return state.solutionSeen ? state : { ...state, solutionSeen: true }
  if (action.type === 'event') return receive(state, action.turn, action.event)
  if (action.type === 'cancel') return state.pending ? interrupt(state, 'Reply stopped. Your work is still here.') : state
  if (action.type === 'retry') {
    if (!state.retry || state.pending) return state
    const sequence = state.sequence + 1
    const requestId = `request-${sequence}`
    const checkpoint = state.retry.checkpoint && { ...state.retry.checkpoint, requestId }
    const turn = { ...state.retry, requestId, checkpoint }
    return { ...state, sequence, pending: { turn, revision: state.revision, text: '' }, error: undefined, retry: undefined }
  }
  if (action.type === 'ask') {
    const text = action.text.trim()
    return !state.pending && text && text.length <= 1000 ? begin(state, text) : state
  }
  if (action.type === 'send') {
    if (state.pending || state.threadId !== 'wake') return state
    const checkpoint = checkpointSchema.safeParse(action.checkpoint).data
    if (!checkpoint || JSON.stringify(checkpoint) !== JSON.stringify(preview(state, checkpoint.kind))) return state
    if (checkpoint.kind === 'answer' && !canSubmit(state)) return state
    const text = checkpoint.kind === 'answer' ? responseTool.describe(selectedResponse(state.response))
      : checkpoint.kind === 'hint' ? 'Give me a hint.' : 'Show me the answer.'
    return begin(state, text, checkpoint, action.at)
  }
  const changed = { ...state, revision: state.revision + 1, pending: undefined, retry: undefined, error: undefined }
  if (action.type === 'switch') {
    if (action.threadId === state.threadId) return state
    return {
      ...changed, threadId: action.threadId, retry: state.paused, paused: state.pending?.turn ?? state.retry,
      error: state.paused ? 'Reply interrupted. Retry when ready.' : undefined,
    }
  }
  if (state.threadId !== 'wake') return state
  if (action.type === 'explore') return state.saved ? state : { ...changed, saved: state.trace, solutionSeen: true }
  if (action.type === 'resume') return state.saved ? { ...changed, trace: state.saved, saved: undefined, next: undefined } : state
  if (action.type === 'buffer') return state.saved ? { ...changed, trace: { ...state.trace, cursor: 0, buffered: !state.trace.buffered } } : state
  if (action.type === 'predict' || action.type === 'choose' || action.type === 'explain') {
    if (state.saved || (action.type === 'predict' && (action.marker ?? 0) > state.trace.order.length)) return state
    const response = responseTool.reduce(state.response, action)
    return response === state.response ? state : { ...changed, response, next: undefined }
  }
  if (!state.saved && action.type === 'move') return state
  const trace = stepper.reduce(state.trace, action)
  return trace === state.trace || (!state.saved && trace.cursor > predictionPause) ? state : { ...changed, trace }
}
