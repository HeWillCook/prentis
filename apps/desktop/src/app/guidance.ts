import { calibrationIntro, shareFocus } from './studio'
import {
  blankWork,
  type Entry,
  type Reference,
  type Subject,
  type Share,
  type TeacherModel,
  type TeacherReply,
} from '../contracts'

export function mainThread(data: Subject) {
  return data.threads.find((t) => t.id === data.active)!
}

// A message always follows the saved subject, even while its folder label is loading.
export function lessonContext(data: Subject, since: number) {
  const thread = mainThread(data)
  const entry = thread.entries[thread.current]!
  const previous = thread.entries.length > since
  return {
    thread: thread.id,
    entryCount: thread.entries.length,
    catalog: !data.sources.length && since === 1,
    ...(data.sources.some((s) => s.disk) ? { folder: true } : {}),
    previous,
    proposal: guidance(data).pending >= 0,
    ...(previous ? { since } : {}),
    focus: JSON.stringify(shareFocus(entry.tool, entry.work)) ?? '',
  }
}

export const firstLessonRequest =
  'Use my course materials to plan my first lesson and give me one activity to start.'

// Older subjects keep every draft. Their previously active conversation becomes Learn.
export function guidance(data: Subject) {
  const thread = mainThread(data)
  const steps =
    data.journey?.steps ??
    data.topics.map((topic, i) => ({
      id: 'original-' + i,
      topic,
      task: 'Practice ' + topic,
      minutes: 5,
    }))
  const next = data.calibrating
    ? undefined
    : (steps.find((s) => s.id === data.journey?.next) ?? steps.find((s) => s.topic === thread.name) ?? steps[0])
  const pending = thread.entries.findLastIndex((e) => !!e.plan)
  return {
    steps,
    next,
    phase: next ? 'learning' : 'calibration',
    pending: pending > (data.journey?.accepted ?? -1) ? pending : -1,
  }
}
export type SavedItem = {
  key: string
  entry: Entry
  threadId: string
  index: number
  topic: string
  draft?: string
}
export function subjectHistory(data: Subject) {
  const { steps } = guidance(data)
  const topics = [...steps.map((s) => ({ id: s.id, name: s.topic })), ...(data.journey?.archived ?? [])].map(
    (t) => ({ ...t, items: [] as SavedItem[] }),
  )
  data.threads.forEach((thread, ti) => {
    const fallback = topics.find((t) => t.name === thread.name) ?? {
      id: 'thread-' + thread.id,
      name: thread.name,
      items: [] as SavedItem[],
    }
    thread.entries.forEach((entry, index) => {
      const topic = topics.find((t) => t.id === entry.topicId) ?? fallback
      if (!topics.includes(topic)) topics.push(topic)
      topic.items.push({
        key: 'activity-' + ti + '-' + index,
        entry,
        index,
        topic: topic.name,
        threadId: thread.id,
        draft: index === thread.current && thread.id !== data.active ? thread.draft : undefined,
      })
    })
  })
  return topics
}
export function changeMain(data: Subject, patch: Partial<Subject['threads'][number]>): Subject {
  return { ...data, threads: data.threads.map((t) => (t.id === data.active ? { ...t, ...patch } : t)) }
}
export function addReply(
  data: Subject,
  reply: TeacherReply,
  refs: Reference[],
  model?: TeacherModel,
  library?: boolean,
  sentWork?: string,
): Subject {
  const thread = mainThread(data)
  const entry: Entry = {
    ...reply,
    work: blankWork,
    origin: 'agent',
    ...(library ? { library } : {}),
    refs,
    question: thread.draft,
    ...(sentWork ? { sentWork } : {}),
    model,
    topicId: guidance(data).next?.id,
  }
  return changeMain(data, {
    entries: [...thread.entries, entry],
    draft: '',
    current: entry.tool && !entry.plan ? thread.entries.length : thread.current,
  })
}
function describeWork({ tool, work }: Entry) {
  if (!tool) return
  if (tool.kind === 'steps') return 'Step ' + (work.index + 1)
  if (tool.kind === 'cards') return 'Card ' + (work.index + 1)
  if (tool.kind === 'ode') {
    const [a, b, y] = work.params ?? [tool.a, tool.b, tool.initial]
    return 'Slope field · a = ' + a + ', b = ' + b + ', y(0) = ' + y
  }
  if (tool.kind === 'plot') {
    const [, , x] = work.params ?? [tool.a, tool.b, tool.x]
    return tool.family + ' distribution · x = ' + x
  }
  return tool.title
}

// Append against live work. A replacement tool stays in chat if the learner
// moved on or changed the workbench while the teacher was answering.
export function finishLesson(sent: Subject, live: Subject, reply: TeacherReply, share: Share) {
  const original = mainThread(sent)
  const thread = mainThread(live)
  if (
    sent.id !== live.id ||
    original.id !== thread.id ||
    thread.draft !== original.draft ||
    thread.entries.length >= 500 ||
    sent.journey !== live.journey
  )
    throw Error('Stale reply')
  const changed =
    original.current !== thread.current ||
    original.entries[original.current]?.work !== thread.entries[thread.current]?.work
  const sentWork = changed ? describeWork(original.entries[original.current]!) : undefined
  const result = addReply(live, reply, share.refs, share.model, share.folder, sentWork)
  return changeMain(result, {
    draft: thread.nextDraft ?? '',
    nextDraft: undefined,
    ...(changed ? { current: thread.current } : {}),
  })
}

export function steerQuestion(question: string, direction: string) {
  return question + '\n\n' + direction.trim()
}

export function acceptPlan(data: Subject, index: number): Subject {
  const thread = mainThread(data)
  const { steps: before, pending } = guidance(data)
  const plan = thread.entries[index]?.plan
  if (!plan || pending !== index) return data
  const used = new Set<string>()
  const steps = plan.steps.map((s, i) => {
    const existing =
      before.find((old) => old.id === s.id) ??
      before.find((old) => old.topic.toLowerCase() === s.topic.toLowerCase())
    const id = existing && !used.has(existing.id) ? existing.id : 'plan-' + index + '-' + i
    used.add(id)
    return { ...s, id }
  })
  const next = steps[plan.next - 1]!
  const archived = [
    ...(data.journey?.archived ?? []),
    ...before.filter((s) => !used.has(s.id)).map((s) => ({ id: s.id, name: s.topic })),
  ]
  // Bind older name-based histories once, before a rename can sever the link.
  const threads = data.threads.map((t) => {
    const original = before.find((s) => s.topic === t.name)?.id
    return {
      ...t,
      current: t === thread ? index : t.current,
      entries: t.entries.map((e, i) => {
        if (t === thread && i === index) return { ...e, topicId: next.id }
        return original && !e.topicId ? { ...e, topicId: original } : e
      }),
    }
  })
  const result = { ...data, threads }
  return {
    ...result,
    topics: steps.map((s) => s.topic),
    calibrating: undefined,
    goal: plan.outcome,
    journey: { steps, next: next.id, reason: plan.reason, accepted: index, archived },
  }
}

export function planOlderSubject(data: Subject): Subject {
  const thread = mainThread(data)
  if (data.calibrating || data.journey || !data.topics.length || thread.entries.length >= 500) return data
  const next = changeMain(data, {
    entries: [...thread.entries, calibrationIntro()],
    current: thread.entries.length,
  })
  return { ...next, calibrating: true }
}
