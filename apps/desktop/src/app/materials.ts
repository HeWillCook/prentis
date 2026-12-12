import type { ActivityId, Artifact, Draft, TimelineArtifact } from '../contracts'
import { inspectTrace } from '../teaching-tools'
import { coursePath } from './course'

export const kinds = { note: 'Note', flashcard: 'Flashcard', diagram: 'Diagram', simulation: 'Simulation', pdf: 'PDF' }
export type Kind = keyof typeof kinds

export function requestedKind(text: string): Kind | undefined {
  if (!/\b(make|create|build|draw|generate)\b/i.test(text)) return
  return (Object.keys(kinds) as Kind[]).find(kind => new RegExp('\\b' + kind + 's?\\b', 'i').test(text))
}

export function libraryEntries(draft: Pick<Draft, 'artifacts' | 'subjectId'>) {
  const counters = new Map<ActivityId, number>()
  return (draft.artifacts ?? []).map(artifact => {
    const topic = coursePath.find(item => item.exercise.id === artifact.activityId)!
    const number = (counters.get(artifact.activityId) ?? 0) + 1
    const kind: Kind = 'kind' in artifact ? artifact.kind : 'simulation'
    if (kind === 'simulation') counters.set(artifact.activityId, number)
    const name = 'title' in artifact ? artifact.title : topic.exercise.artifact + ' ' + number
    const origin = kind === 'pdf' ? 'upload' : artifact.origin ?? 'learner'
    return { name, kind, topic, artifact, origin }
  })
}
export type Entry = ReturnType<typeof libraryEntries>[number]

export function findArtifacts(items: Entry[], query: string, kind: string, activity: string, sort: string) {
  const words = query.toLowerCase().trim().split(/\s+/)
  return items.filter(item => {
    if ((kind && kind !== item.kind) || (activity && activity !== item.artifact.activityId)) return false
    const haystack = [item.name, item.topic.title, item.topic.exercise.title, item.kind,
      'body' in item.artifact ? item.artifact.body : ''].join(' ').toLowerCase()
    return words.every(word => haystack.includes(word))
  }).sort((left, right) => {
    if (sort === 'name') return left.name.localeCompare(right.name, undefined, { numeric: true })
    if (sort === 'type') return left.kind.localeCompare(right.kind) || left.name.localeCompare(right.name)
    if (sort === 'oldest') return left.artifact.at - right.artifact.at
    return right.artifact.at - left.artifact.at
  })
}

export const studyExamples = {
  'first-trace': {
    title: 'Wait lists and signals',
    note: 'The queue holds work. The wait list tracks which workers can receive a signal. A worker checks the queue only when it runs a check.',
    steps: ['Worker joins the wait list', 'Notifier adds an item', 'Notifier signals registered workers'],
    cards: [
      ['Who receives an unbuffered signal?', 'Only registered workers receive the signal at the moment it is sent.'],
      ['Does a queued item wake a sleeping worker?', 'No. The item stays available, but a sleeping worker needs a notification to run again.'],
    ],
  },
  'photo-export': {
    title: 'Export notifications',
    note: 'A flag records whether the export finished. A notification reaches the subscribers listening when it is published.',
    steps: ['Editor finishes export', 'Completion flag changes', 'Editor publishes the event'],
    cards: [
      ['What survives after a completion event?', 'The completion flag records that the export finished, even for late readers.'],
      ['What does subscribing to an event do?', 'It registers the panel for future notifications. It does not replay past events.'],
    ],
  },
} as const

export function exampleOrder(activity: ActivityId): TimelineArtifact['order'] {
  return activity === 'first-trace' ? ['read', 'register', 'set', 'signal', 'wait']
    : ['read', 'set', 'signal', 'read', 'register', 'wait']
}

export function studyReply(activity: ActivityId, question: string, artifact?: Artifact) {
  const guide = studyExamples[activity]
  if (artifact && 'order' in artifact && /why|happen|order|step|outcome|signal|event/i.test(question)) {
    const result = inspectTrace(artifact.order, artifact.buffered)
    const signal = artifact.order.indexOf('signal') + 1
    const join = artifact.order.indexOf('register') + 1
    const subject = activity === 'first-trace' ? 'worker' : 'panel'
    if (result.skipped) return 'A check sees the completed work, so the ' + subject + ' skips the wait. Which check saw it?'
    return 'Registration is step ' + join + ' and delivery is attempted at step ' + signal + '. ' +
      (result.blocked ? 'The ' + subject + ' missed the event. What could you move earlier?'
        : artifact.buffered && join > signal ? 'Buffering keeps the signal for a future waiter.'
          : 'The ' + subject + ' was registered in time. Try moving the event before registration.')
  }
  if (activity === 'photo-export' && /flag|finish|durable|status/i.test(question)) return guide.note
  if (/subscri|register|wait list/i.test(question)) return activity === 'photo-export'
    ? guide.cards[1][1] : guide.cards[0][1]
  if (/queue|sleep|item/i.test(question)) return studyExamples['first-trace'].cards[1][1]
  if (/buffer/i.test(question)) return 'A buffered signal stays available for a future waiter. Compare the same order with buffering off.'
  if (artifact && 'body' in artifact) {
    const terms = question.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []
    const line = artifact.body.split(/[\n.!?]+/).find(part => terms.some(term => part.toLowerCase().includes(term)))
    if (line) return 'From this ' + kinds[artifact.kind].toLowerCase() + ' — “' + line.trim().slice(0, 250) + '”. ' + guide.cards[1][0]
  }
  return guide.note + ' ' + guide.cards[0][0]
}
