import { activeExplanation, bindHelp, visibleLesson } from './explanation'
import { contractForTeacher } from './contract'
import { calibrationIntro } from './studio'
import { describeModuleFocus, describeOpenModules, ensureWorkspace } from './workspace'
import {
  blankWork,
  type Entry,
  type Reference,
  type Subject,
  type Share,
  type TeacherModel,
  type TeacherReply,
  type WorkspaceModule,
} from '../contracts'

export function mainThread(data: Subject) {
  return data.threads.find((t) => t.id === data.active)!
}

// Do not send an old explanation when even one of its possible sources was withdrawn.
export function canShareHelp(data: Subject, refs: Reference[]) {
  const active = activeExplanation(mainThread(data))
  if (!active) return false
  return canShareEntry(data, active.entry, refs)
}
export function canShareEntry(data: Subject, reply: Entry, refs: Reference[]) {
  const sources = reply.sourceIds ?? reply.help?.sourceIds
  const available = new Set(data.sources.filter((s) => s.disk).map((s) => s.id))
  return (
    (!reply.library || (!!sources?.length && sources.every((id) => available.has(id)))) &&
    reply.refs.every((r) => refs.some((s) => s.id === r.id && s.page === r.page))
  )
}

// The same rule as canShareEntry for a tile: library sources still on disk and excerpts still selected.
export function canShareModule(data: Subject, mod: WorkspaceModule, refs: Reference[]) {
  const available = new Set(data.sources.filter((s) => s.disk).map((s) => s.id))
  const needsSources = mod.library || mod.kind === 'document'
  return (
    (!needsSources || (!!mod.sourceIds?.length && mod.sourceIds.every((id) => available.has(id)))) &&
    mod.refs.every((r) => refs.some((s) => s.id === r.id && s.page === r.page))
  )
}

// Keep a missed step in view until it is revisited. This is a teaching
// cue only, never an assessment of the learner or an update to mastery.
export function retries(thread:Subject['threads'][number]){
 const step=thread.entries[thread.current]!.work.index
 let count=0
 for(const entry of thread.entries){
  if(entry.boardAt!==thread.current||entry.position?.index!==step)continue
  if(entry.followUp==='continue')count=0
  if(entry.followUp==='retry')count++
 }
 return count
}

export function currentMethod(thread:Subject['threads'][number]){
 const board=thread.entries[thread.current]!
 return thread.entries.findLast(e=>(e.walkthrough||e.requestedMethod)&&
  (e===board||(!e.tool&&!e.sentWork&&e.boardAt===thread.current&&e.position?.index===board.work.index)))
}

export function lessonContext(
  data: Subject,
  since: number,
  refs: Reference[] = [],
  request?: 'next' | 'recall',
  targetModuleId?: string,
) {
  const thread = mainThread(data)
  const previous = thread.entries.length > since
  const ws = data.workspace ? ensureWorkspace(data) : undefined
  const targetMod = targetModuleId ? ws?.modules.find((m) => m.id === targetModuleId) : undefined
  const openModules = ws ? describeOpenModules(data) : undefined
  const availableFiles =
    ws && data.sources.length
      ? data.sources.slice(0, 40).map((s) => ({ id: s.id, name: s.name }))
      : undefined
  const context = targetMod
    ? JSON.stringify(
        canShareModule(data, targetMod, refs)
          ? describeModuleFocus(targetMod, data)
          : { moduleId: targetMod.id, moduleKind: targetMod.kind, title: targetMod.title },
      )
    : canShareEntry(data, thread.entries[thread.current]!, refs)
      ? visibleLesson(thread, canShareHelp(data, refs))
      : ''
  const revisit=retries(thread)
  const method=currentMethod(thread)
  const viewing=!targetMod&&method?.walkthrough&&!method.methodClosed&&canShareEntry(data,method,refs)
  const stepIndex=viewing?Math.min(method.methodPart??0,method.walkthrough!.steps.length-1):0
  const displayed=viewing?method.walkthrough!.steps[stepIndex]:undefined
  const walkthroughInfo=viewing&&displayed?{
    view:'walkthrough' as const,
    part:stepIndex+1,
    walkthrough:{
      title:method.walkthrough!.title,
      part:stepIndex+1,
      total:method.walkthrough!.steps.length,
      how:displayed.how,
      why:displayed.why,
    }
  }:undefined
  const base=context?JSON.parse(context):undefined
  const desk =
    openModules?.length || availableFiles?.length
      ? {
          ...(openModules?.length ? { openModules } : {}),
          ...(availableFiles?.length ? { availableFiles } : {}),
        }
      : undefined
  const merged=base?{...base,revisit:revisit||undefined,...(walkthroughInfo??{}),...(desk??{})}:walkthroughInfo||desk?{...(walkthroughInfo??{}),...(desk??{})}:undefined
  const enhanced=merged?JSON.stringify(merged):''
  const compact=base&&walkthroughInfo?JSON.stringify({...base,revisit:revisit||undefined,view:'walkthrough',part:walkthroughInfo.part}):context
  const chosen=enhanced.length<=12000?enhanced:compact.length<=12000?compact:context
  // A structured request rides on the visible work so the teacher can't mistake it for chat.
  const focus=request?JSON.stringify({...(chosen?JSON.parse(chosen):{}),request}):chosen
  // Only what actually has a field: a contract holding just its timestamp sends nothing.
  const contract = data.contract ? contractForTeacher(data.contract).sent : undefined
  const classContract = contract && Object.keys(contract).length ? contract : undefined
  return {
    thread: thread.id,
    entryCount: thread.entries.length,
    catalog: !data.sources.length && since === 1,
    ...(data.sources.some((s) => s.disk) ? { folder: true } : {}),
    previous,
    proposal: guidance(data).pending >= 0,
    ...(previous ? { since } : {}),
    // The host selects prompt sections by pack. Absent packs keeps the whole
    // prompt; an empty list is a subject that chose none, so core only.
    ...(data.packs ? { packs: data.packs } : {}),
    // Its own bounded field, beside the brief rather than inside it: the contract
    // changes rarely and every turn needs it. An empty copy travels as nothing.
    ...(classContract ? { classContract } : {}),
    focus: focus.length<=12000?focus:chosen,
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
    : (steps.find((s) => s.id === data.journey?.next) ??
      steps.find((s) => s.topic === thread.name) ??
      steps[0])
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
      if(entry.continuation)return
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
  const thread = { ...mainThread(data), ...patch }
  if (thread.activeHelp !== undefined && !activeExplanation(thread)) delete thread.activeHelp
  return { ...data, threads: data.threads.map((t) => (t.id === data.active ? thread : t)) }
}
export function addReply(
  data: Subject,
  reply: TeacherReply,
  refs: Reference[],
  model?: TeacherModel,
  library?: boolean,
  sentWork?: string,
  original = mainThread(data),
  checkIn = false,
  followUp?:Entry['followUp'],
  requestedMethod=false,
): Subject {
  const thread = mainThread(data)
  // Memory fields are applied by finishTurn; only the conversation goes in the entry.
  const {
    explanation,
    move: _suggestion,
    layout: _layout,
    overview: _overview,
    struggle: _struggle,
    profile: _profile,
    park: _park,
    pathStep: _pathStep,
    reference: _reference,
    'document': _document,
    updateModule: _updateModule,
    anchor: _anchor,
    ...content
  } = reply
  const help = explanation && bindHelp(original, explanation)
  const sourceIds =
    library && (help || reply.tool || reply.insight||reply.walkthrough) ? data.sources.filter((s) => s.disk).map((s) => s.id) : undefined
  const board=original.entries[original.current]!
  const {index,value,node,params,sample,tail}=board.work
  const entry: Entry = {
    ...(checkIn?{checkIn:true as const,followUp}:{}),
    ...(requestedMethod?{requestedMethod:true as const}:{}),
    ...(reply.walkthrough&&!requestedMethod&&reply.tool&&thread.approach==='practice'?{methodClosed:true}:{}),
    ...(board.tool||board.continuation||board.walkthrough?{boardAt:original.current,position:{index,value,node,params,sample,tail}}:{}),
    ...content,
    ...(sourceIds ? { sourceIds } : {}),
    ...(help ? { help } : explanation ? { visualUnavailable: true as const } : {}),
    work: blankWork,
    origin: 'agent',
    ...(library ? { library } : {}),
    refs,
    question: thread.draft,
    ...(sentWork ? { sentWork } : {}),
    model,
    topicId: thread.returnTo ? board.topicId : guidance(data).next?.id,
  }
  return changeMain(data, {
    entries: [...thread.entries, entry],
    draft: '',
    current: (entry.tool || (!board.tool && entry.walkthrough)) && !entry.plan && !sentWork && !retries(thread) ? thread.entries.length : thread.current,
    ...(help && !sentWork ? { activeHelp: thread.entries.length } : {}),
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
    (!share.check && thread.draft !== original.draft) ||
    thread.entries.length >= 500 ||
    // A revised path makes the reply stale; moving along the same path doesn't.
    sent.journey?.steps !== live.journey?.steps
  )
    throw Error('Stale reply')
  const changed =
    original.current !== thread.current ||
    original.activeHelp !== thread.activeHelp ||
    (original.activeHelp !== undefined &&
      original.entries[original.activeHelp] !== thread.entries[original.activeHelp]) ||
    original.entries[original.current]?.work !== thread.entries[thread.current]?.work
  const sentWork = changed ? describeWork(original.entries[original.current]!) : undefined
  // A checkpoint can offer a hint, never change the activity or propose a path.
  // A scratch copy or nested example has no authority over the main drawing.
  if (share.check) {
    const focus=JSON.parse(share.focus)
    const method=focus.request==='walkthrough'
    // A hint or fresh-question request is help on the main step, not an attempt to check.
    const hint=focus.request==='hint'||focus.request==='recall'
    const main = focus.submission === 'exercise'||method||hint
    const followUp=main&&!method&&!hint&&!changed&&focus.answered!==false?(focus.keyMatches===false?'retry':(reply.move==='park'?undefined:reply.move)??(focus.keyMatches===true?'continue':undefined)):undefined
    const feedback: TeacherReply = { text: reply.text, insight:reply.insight,
      walkthrough:method?reply.walkthrough:undefined,
      explanation: main ? reply.explanation : undefined,
      ...(reply.spoiler?{spoiler:reply.spoiler}:{}),
      ...(main&&reply.visualUnavailable?{visualUnavailable:true as const}:{}) }
    const submitted = changeMain(live, { draft: share.check })
    const checked = addReply(
      submitted,
      feedback,
      share.refs,
      share.model,
      share.folder,
      main ? sentWork : undefined,
      original,
      !method&&!hint,
      followUp,
      method,
    )
    return changeMain(checked, {
      draft: thread.draft,
      nextDraft: thread.nextDraft,
      ...(changed ? { activeHelp: thread.activeHelp } : {}),
    })
  }
  const result = addReply(live, reply, share.refs, share.model, share.folder, sentWork, original)
  return changeMain(result, {
    draft: thread.nextDraft ?? '',
    nextDraft: undefined,
    ...(changed ? { current: thread.current, activeHelp: thread.activeHelp } : {}),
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
      ...(t === thread ? { activeHelp: undefined } : {}),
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

// Undo a path revision. The reply that proposed it stays in the conversation,
// and the plan is marked handled so it doesn't come back as pending.
export function revertPath(
  data: Subject,
  before: Pick<Subject, 'journey' | 'topics' | 'goal'>,
  planIndex: number,
): Subject {
  // An older subject had no journey: its plan goes back to waiting for Start.
  const journey = before.journey && { ...before.journey, accepted: Math.max(before.journey.accepted, planIndex) }
  return { ...data, topics: before.topics, goal: before.goal, journey }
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
