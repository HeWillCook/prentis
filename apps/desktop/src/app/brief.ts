import { dayNumber, effectiveEvidence, helpKinds, isStuck, stepProgress } from '../learning'
import type { EvidenceRecord, KeyDispute, LearnerProfile, SlipClass, Subject } from '../contracts'
import { guidance, mainThread } from './guidance'
import { overviewOf, stepAt } from './memory'

const limit = 4000
const encoder = new TextEncoder()
const size = (text: string) => encoder.encode(text).length

// Whole days from one YYYY-MM-DD date to another, without a clock. The civil-date
// arithmetic lives with the review ladder, so both read a day the same way.
export function daysBetween(from: string, to: string) {
  return dayNumber(to) - dayNumber(from)
}

function helpList(record: EvidenceRecord) {
  const { help } = record
  return [
    ...(help.hint ? ['hint ' + help.hint] : []),
    ...(help.walkthrough ? ['walkthrough'] : []),
    ...(help.visual ? ['visual'] : []),
    ...(help.reference ? ['reference'] : []),
    ...(help.revealed ? ['saw answer'] : []),
  ]
}

const solved = (r: EvidenceRecord) => r.result === 'match' || r.result === 'continue'
const independent = (r: EvidenceRecord) => r.result === 'match' && r.keyed && !helpKinds(r.help) && !r.help.revealed

// What the teacher needs to know about this learner right now, as data the
// app recorded. The teacher interprets it; it never sets mastery from it.
export function learnerBrief(
  data: Subject,
  profile: LearnerProfile | undefined,
  now: number,
  today: string,
  mode: 'lesson' | 'check',
): string {
  // The teacher sees what the learner sees: disputed records stop counting here too.
  const evidence = effectiveEvidence(data.evidence ?? [], data.keyDisputes)
  const at = stepAt(data)
  const stuck = !!at && isStuck(evidence, at)
  const notes = (profile?.notes ?? []).map((n) => n.text)
  if (mode === 'check') return fit({ stuck, profile: notes }, [['profile', 'list']])

  const overview = overviewOf(data)
  const progress = stepProgress(evidence, now)
  const parkedTopics = new Set((data.parked ?? []).map((p) => p.topicId).filter(Boolean))
  const steps = guidance(data).steps
  const topicName = (id?: string) => steps.find((s) => s.id === id)?.topic
  const byId = new Map(evidence.map((r) => [r.id, r]))
  const board = at ? mainThread(data).entries[at.board] : undefined
  // How many path steps rest on a retention claim. A count, not a list: the brief stays
  // bounded, and each step's own level is already in `path`.
  const retention = [...progress.values()].filter((topic) => topic.retained).length
  const before = evidence.filter((r) => r.day < today).at(-1)?.day
  const thatDay = before ? evidence.filter((r) => r.day === before) : []
  const recentBeats = mainThread(data)
    .entries.flatMap((e) => (e.tool?.kind === 'beat' ? [e.tool] : []))
    .slice(-3)
  const recentArchetypes = recentBeats.map((b) => b.archetype)
  // The shape of each recent Beat, stage by stage, so the teacher can avoid repeating itself.
  const recentShapes = recentBeats.map((b) => b.stages.map((st) => st.blocks.map((bl) => bl.kind).join('+')).join(' | '))

  // Open disputes are the learner's claims about a key they were marked wrong on. The
  // teacher needs the claim to answer it, so a few recent ones are worth more than all.
  // Records stay raw here: a disputed record is exactly how the step is found again.
  const openDisputes = (data.keyDisputes ?? []).filter((d) => !d.resolution).sort((a, b) => b.at - a.at)
  // Counts only, never a list of attempts: the teacher can see a repeated slip without
  // carrying the ledger's rows in every request. One task with a slip counts once, however
  // many times Check was pressed on the same wrong answer.
  const slipTasks = new Map<SlipClass, Set<string>>()
  for (const record of evidence) {
    if (!record.slip) continue
    const tasks = slipTasks.get(record.slip) ?? new Set<string>()
    tasks.add(record.task)
    slipTasks.set(record.slip, tasks)
  }
  const slipCounts = [...slipTasks].map(([slip, tasks]) => [slip, tasks.size] as const)
  const disputeEntry = (dispute: KeyDispute) => {
    const last = (data.evidence ?? []).findLast((r) => r.task === dispute.task)
    const topic = last ? (topicName(last.topicId) ?? mainThread(data).entries[last.board]?.tool?.title) : undefined
    return {
      ...(topic ? { topic } : {}),
      ...(last ? { step: last.step + 1 } : { task: dispute.task }),
      day: dispute.day,
      ...(dispute.note ? { note: dispute.note.slice(0, 120) } : {}),
    }
  }

  const brief = {
    today,
    ...(overview
      ? {
          overview: {
            ...overview,
            dates: overview.dates.map((d) =>
              d.date >= today ? { ...d, daysLeft: daysBetween(today, d.date) } : d,
            ),
          },
        }
      : {}),
    path: steps.map((s) => ({
      id: s.id,
      topic: s.topic,
      level: progress.get(s.id)?.level ?? 'not checked',
      ...(parkedTopics.has(s.id) ? { parked: true } : {}),
    })),
    ...(at && board?.tool
      ? { at: { ...(board.topicId ? { topicId: board.topicId } : {}), title: board.tool.title, step: at.step + 1 } }
      : {}),
    stuck,
    ...(retention ? { retention } : {}),
    ...(openDisputes.length
      ? { disputes: openDisputes.slice(0, 3).map(disputeEntry), disputeCount: openDisputes.length }
      : {}),
    ...(slipCounts.length
      ? { slips: slipCounts.map(([slip, count]) => ({ slip, count })).sort((a, b) => b.count - a.count) }
      : {}),
    watchFor: (data.struggles ?? [])
      .filter((s) => s.status === 'active')
      .map((s) => {
        const newest = Math.max(...s.evidence.map((id) => byId.get(id)?.at ?? 0))
        const maybeResolved =
          !!s.topicId && evidence.some((r) => r.topicId === s.topicId && r.at > newest && independent(r))
        return { id: s.id, text: s.text, evidence: s.evidence, maybeResolved }
      }),
    comeBack: (data.parked ?? []).map((p) => ({
      id: p.id,
      topic: topicName(p.topicId) ?? mainThread(data).entries[p.board]?.tool?.title ?? 'Step ' + (p.step + 1),
      reason: p.reason,
      returnBy: p.returnBy,
    })),
    recent: evidence.slice(-8).map((r) => ({
      id: r.id,
      ...(r.topicId ? { topicId: r.topicId } : {}),
      step: r.step + 1,
      result: r.result,
      help: helpList(r),
      ...(r.conditions ? { conditions: r.conditions } : {}),
    })),
    ...(before
      ? {
          lastDay: {
            day: before,
            checked: thatDay.filter((r) => r.result !== 'parked' && r.result !== 'revealed').length,
            unaided: thatDay.filter((r) => solved(r) && !helpKinds(r.help) && !r.help.revealed).length,
            assisted: thatDay.filter((r) => helpKinds(r.help) > 0 || r.help.revealed || r.result === 'revealed').length,
          },
        }
      : {}),
    ...(recentArchetypes.length ? { recentArchetypes, recentShapes } : {}),
    profile: notes,
  }
  return fit(brief, [
    // The shape of a Beat is the shallowest thing here, so it gives way first.
    ['recentShapes', 'all'],
    ['recentArchetypes', 'all'],
    ['lastDay', 'all'],
    ['recent', 'list'],
    ['profile', 'list'],
    // A claim is the one thing the teacher cannot see anywhere else, so it shrinks to the
    // newest one and a short note before the parked steps and watch-for notes give way.
    ['disputes', 'claims'],
    ['comeBack', 'all'],
    ['watchFor', 'list'],
    // Bounded to seven classes, so counts ride along until the path itself gives way.
    ['slips', 'all'],
    // disputeCount always stays, even when no claim itself fits.
    ['disputes', 'list'],
    ['path', 'all'],
  ])
}

type Claim = { note?: string }

const isClaim = (value: unknown): value is Claim => typeof value === 'object' && value !== null

// Drop optional parts in priority order until the brief fits. `at` and
// `overview` are never dropped; both are bounded by their schemas.
function fit(brief: Record<string, unknown>, order: [string, 'all' | 'list' | 'claims'][]) {
  let text = JSON.stringify(brief)
  for (const [key, how] of order) {
    if (how === 'claims') {
      if (size(text) <= limit) continue
      const value = Array.isArray(brief[key]) ? (brief[key] as unknown[]) : []
      const newest = value[0]
      if (value.length > 1 || (isClaim(newest) && (newest.note?.length ?? 0) > 60)) {
        if (isClaim(newest)) brief[key] = [{ ...newest, ...(newest.note ? { note: newest.note.slice(0, 60) } : {}) }]
        else brief[key] = [newest]
        text = JSON.stringify(brief)
      }
      // Trimming a claim is as far as this step goes; a claim is only dropped later.
      continue
    }
    while (size(text) > limit && brief[key] !== undefined) {
      const value = brief[key]
      if (how === 'list' && Array.isArray(value) && value.length) brief[key] = value.slice(1)
      else delete brief[key]
      text = JSON.stringify(brief)
    }
  }
  return text
}
