import type { TeacherPort, Turn } from '../contracts'

export function fakeTeacher(answer: (turn: Turn) => { text: string; action?: unknown }, delay = 0): TeacherPort {
  return {
    async *stream(turn, signal) {
      if (signal.aborted) return
      try {
        const reply = answer(turn)
        const split = Math.ceil(reply.text.length / 2)
        for (const delta of [reply.text.slice(0, split), reply.text.slice(split)]) {
          if (delay) await new Promise(resolve => setTimeout(resolve, delay))
          if (signal.aborted) return
          yield { type: 'text', delta }
        }
        if (reply.action && !signal.aborted) yield { type: 'action', data: reply.action }
        if (!signal.aborted) yield { type: 'done' }
      } catch {
        if (!signal.aborted) yield { type: 'failure', message: 'Demo interrupted. Try again.' }
      }
    },
  }
}
