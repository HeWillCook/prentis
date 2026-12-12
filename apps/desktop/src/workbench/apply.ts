import { teacherCommand, type TeacherCommand } from '../contracts'

type Open = Extract<TeacherCommand, { type: 'open' }>
export type ActivityState = {
  requestId: string; activityId: string; competencyId: string; revision: number; activity?: Open
}
export type ApplyResult = { ok: boolean; state: ActivityState }

export function apply(state: ActivityState, input: unknown): ApplyResult {
  const reject = { ok: false, state }
  const command = teacherCommand.safeParse(input).data
  if (!command || command.type === 'assess' || command.requestId !== state.requestId
    || command.activityId !== state.activityId || state.revision >= 1_000_000) return reject
  const revision = state.revision + 1
  if (command.type === 'open') {
    if (state.activity || state.revision !== 0 || command.competencyId !== state.competencyId) return reject
    return { ok: true, state: { ...state, activity: command, revision } }
  }
  const { activity } = state
  if (command.baseRevision !== state.revision || activity?.tool !== 'stepper') return reject
  const config = { ...activity.config, buffered: command.operations[0]!.enabled }
  const updated = teacherCommand.safeParse({ ...activity, config }).data
  if (updated?.type !== 'open') return reject
  return { ok: true, state: { ...state, activity: updated, revision } }
}
