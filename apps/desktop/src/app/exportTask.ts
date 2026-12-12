import { type Draft, type Submission } from '../contracts'
import { tools, verify } from '../teaching-tools'

type Challenge = Draft['challenge']
export const initialExportOrder = ['read', 'read', 'register', 'wait', 'set', 'signal'] as const
export const exportReasons = {
  timing: 'The second read gives the export enough time to finish.',
  durable: 'A prior finish stays visible in the flag. A later finish reaches the subscription.',
  replay: 'The app replays every earlier event when the panel subscribes.',
}
const doubleRead = verify({ observer: ['read', 'read', 'register', 'wait'], buffered: false })
const registeredFirst = verify({ observer: ['register', 'read', 'wait'], buffered: false })

export function moveExport(challenge: Challenge, index: number, direction: 1 | -1) {
  const current = { order: challenge.order, cursor: 0, goal: 'break' as const, buffered: false }
  const { order } = tools.stepper.reduce(current, { type: 'move', index, direction })
  return { ...challenge, order }
}

export function checkExport({ order, reason, attempts, explored }: Challenge, at: number): Submission {
  if (!Object.values(exportReasons).includes(reason) || !registeredFirst.safe) throw new Error('Invalid challenge')
  const correct = doubleRead.missed.some(witness => witness.join() === order.join())
  const sound = correct && reason === exportReasons.durable
  const attemptId = 'export-' + (attempts.length + 1)
  const activityId = 'photo-export'
  return {
    correct, at,
    checkpoint: {
      type: 'checkpoint', version: 1, activityId, requestId: attemptId, attemptId, revision: attempts.length,
      kind: 'answer', response: { prediction: null, marker: null, choice: reason, explanation: '' },
      stateDelta: { order, cursor: order.length, buffered: false }, hintsUsed: 0, solutionSeen: !!explored || attempts.length > 0,
    },
    assessment: {
      type: 'assess', version: 1, requestId: attemptId, attemptId, competencyId: 'missed-wakeup',
      finding: sound ? 'reflect' : 'clarify',
      rationale: !correct ? 'This order still catches completion. Find a gap between the last check and subscription.'
        : sound ? 'Your order misses completion. Subscribing first covers later events and the durable flag covers earlier ones.'
          : 'You found a failing order. Explain what the flag remembers when the event has already passed.',
      nextPrompt: sound ? 'Why does it matter that handling a finish twice is safe?' : 'Try another order or explanation.',
    },
  }
}
