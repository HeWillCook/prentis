import { reasons, type Checkpoint } from '../contracts'
import { fakeTeacher } from './fake'
import replies from './branches.json'

function explain(question: string) {
  if (/buffer|save|remember/i.test(question)) return replies.buffer
  if (/queue/i.test(question)) return replies.queue
  if (/wait|register|list/i.test(question)) return replies.waitList
  if (/item/i.test(question)) return replies.queue
  if (/signal|notif/i.test(question)) return replies.signal
  return replies.fallback
}

function interpret({ response }: Checkpoint) {
  if (response.choice === reasons.other || response.explanation.trim()) return 'clarify'
  if (response.choice === reasons.registration && response.prediction === false) return 'construct-counterexample'
  if (response.choice === reasons.item && response.prediction === false) return 'clarify'
  return 'inspect-wait-list'
}

export function demoTeacher(delay = 280) {
  return fakeTeacher(({ checkpoint, requestId, text }) => {
    if (!checkpoint) return { text: explain(text) }
    if (checkpoint.kind !== 'answer') return { text: replies[checkpoint.kind] }
    const finding = interpret(checkpoint)
    return {
      text: 'Here’s how I read your answer.',
      action: {
        type: 'assess', version: 1, requestId, attemptId: checkpoint.attemptId,
        competencyId: 'missed-wakeup', finding, ...replies[finding],
      },
    }
  }, delay)
}
