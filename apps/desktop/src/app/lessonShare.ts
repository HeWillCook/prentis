import type { TeacherNotes } from '../contracts'
import { lessonContext } from './guidance'
import { learnerNotesForTeacher } from './readerClips'

/**
 * What a lesson or module-chat message shares: the lesson context plus the learner's own
 * highlights and lesson notes, bounded, minus any they kept back, and none during a sitting
 * (ADR 0014). Kept apart from guidance so the notes code never joins its import graph.
 */
export function lessonShare(
  ...args: Parameters<typeof lessonContext>
): ReturnType<typeof lessonContext> & { learnerNotes?: TeacherNotes } {
  const context = lessonContext(...args)
  const learnerNotes = learnerNotesForTeacher(args[0])
  return learnerNotes ? { ...context, learnerNotes } : context
}
