import { teacherCommand, unsupportedTool, type TeacherEvent, type TeacherPort, type Turn } from '../contracts'

export async function* runTurn(port: TeacherPort, initial: Turn, signal: AbortSignal,
  followUp?: (turn: Turn) => Turn | undefined): AsyncIterable<TeacherEvent> {
  let turn = initial
  let length = 0
  let actions = 0
  try {
    for (let index = 0; index < 3 && !signal.aborted; index++) {
      let completed = false
      for await (const event of port.stream(turn, signal)) {
        if (signal.aborted) return
        if (event.type === 'done') { completed = true; break }
        if (event.type === 'failure') { yield event; return }
        if (event.type === 'text') {
          length += event.delta.length
          if (length > 8000) throw new Error()
        }
        if (event.type === 'action') {
          const command = teacherCommand.safeParse(event.data).data
          if (!command && !initial.checkpoint && !actions && unsupportedTool.safeParse(event.data).data?.requestId === initial.requestId) {
            yield { type: 'unsupported' }
            return
          }
          if (!command || command.requestId !== initial.requestId || ++actions > 1) throw new Error()
          yield { type: 'action', data: command }
        } else yield event
      }
      if (signal.aborted) return
      if (!completed) throw new Error()
      const next = index < 2 ? followUp?.(turn) : undefined
      if (!next) { yield { type: 'done' }; return }
      if (next.subjectId !== initial.subjectId || next.threadId !== initial.threadId || next.requestId !== initial.requestId) throw new Error()
      turn = next
    }
  } catch {
    if (!signal.aborted) yield { type: 'failure', message: 'Incomplete reply. Your work is unchanged.' }
  }
}
