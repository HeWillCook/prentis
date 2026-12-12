import type { Checkpoint } from './activity'

export type Turn = {
  requestId: string
  subjectId: string
  threadId: string
  text: string
  checkpoint?: Checkpoint
}

export type TeacherEvent =
  | { type: 'text'; delta: string }
  | { type: 'action'; data: unknown }
  | { type: 'usage'; input: number; output: number }
  | { type: 'failure'; message: string }
  | { type: 'unsupported' }
  | { type: 'done' }

export interface TeacherPort {
  stream(turn: Turn, signal: AbortSignal): AsyncIterable<TeacherEvent>
}
