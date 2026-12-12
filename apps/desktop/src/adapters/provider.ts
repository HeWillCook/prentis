import type { TeacherPort } from '../contracts'

const recovery = {
  missing: 'Install Codex first.',
  incompatible: 'Check the supported Codex version.',
  'signed-out': 'Sign in through Codex.',
  'api-key': 'API billing is disabled. Check your Codex sign-in.',
  declined: 'Nothing else will be shared.',
  unknown: 'The subscription route could not be confirmed.',
  unverified: 'Live teaching is unavailable until access and isolation are verified.',
}

type Access = keyof typeof recovery | 'ready'

export function guardedTeacher(access: () => Access, port: TeacherPort): TeacherPort {
  function blocked() {
    const status = access()
    if (status !== 'ready') return { type: 'failure' as const, message: `${recovery[status]} Try the offline demo.` }
  }
  return {
    async *stream(turn, signal) {
      if (signal.aborted) return
      const denial = blocked()
      if (denial) { yield denial; return }
      const events = port.stream(turn, signal)[Symbol.asyncIterator]()
      try {
        while (!signal.aborted) {
          const revoked = blocked()
          if (revoked) { yield revoked; return }
          const event = await events.next()
          if (signal.aborted) return
          const changed = blocked()
          if (changed) { yield changed; return }
          if (event.done) return
          yield event.value
          if (event.value.type === 'failure' || event.value.type === 'done') return
        }
      } finally {
        await events.return?.()
      }
    },
  }
}
