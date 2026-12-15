import type { Beat, BeatWork, Overview, StudyThread, Subject } from '../contracts'
import { rankToday, type TodayExam, type TodayInterrupted, type TodayPlan, type TodayStep } from '../learning'
import { isBeatComplete } from './beat'
import { guidance } from './guidance'
import { overviewOf, pathLevels } from './memory'
import { dueReview } from './review'
import { isPracticeCopy } from './saved'
import { slipDraftFor } from './slips'
import { ensureWorkspace } from './workspace'

// Today, as the app can see it: the path, the evidence, the parked steps, the review queue
// and the exam date, read from one subject and handed to the portable ranking in
// learning/today.ts. Everything is derived on the read — no field is written, and no teacher
// is asked. The ranking is loaded lazily when a room mounts, so this module is not part of
// the initial bundle; Progress's one-line "Today: …" reads the same plan after that load.

export type {
  TodayAction,
  TodayDue,
  TodayExam,
  TodayOffer,
  TodayPark,
  TodayPlan,
  TodayReturn,
  TodayStep,
} from '../learning'

// The soonest date the subject is working toward, labelled the way the learner wrote it.
// Every overview date counts, because a quiz, a midterm and a deadline all explain what is
// worth doing today; only the ranking decides which of them may outrank the queue. An exam
// already past goes quiet.
function nextExam(overview: Overview | undefined, day: string): TodayExam | undefined {
  const soonest = (overview?.dates ?? [])
    .filter((date) => date.date >= day)
    .toSorted((left, right) => left.date.localeCompare(right.date))[0]
  return soonest ? { day: soonest.date, label: soonest.label } : undefined
}

// A Beat is mid-way only when the learner has done something in it and it is not complete:
// reached a stage past the first (reading forward counts), or left a partial answer, input,
// hint, miss, classification, prediction, spot, revealed milestone, fresh variant or partial
// completed work. Opening a Beat, or only reading its explanations at the first stage, is not
// work yet. Legacy work without touchedAt still counts as mid-way here; the ranking decides
// it is stale whenever due review waits.
export function isBeatMidway(tool: Beat, bw: BeatWork): boolean {
  if (isBeatComplete(tool, bw)) return false
  const progressed = Math.max(bw.reached ?? 0, bw.stage) > 0
  const answered = Object.keys(bw.completed ?? {}).length > 0
  const typed = Object.values(bw.inputs ?? {}).some((value) => value.trim().length > 0)
  const hinted = Object.values(bw.hints ?? {}).some((count) => count > 0)
  const missed = Object.values(bw.misses ?? {}).some((miss) => miss.count > 0)
  const classified = Object.keys(bw.classifications ?? {}).length > 0
  const predicted = Object.keys(bw.predictions ?? {}).length > 0
  const spotted = Object.keys(bw.spotted ?? {}).length > 0
  const revealed = Object.keys(bw.milestoneRevealed ?? {}).length > 0
  const varied = Object.values(bw.variantIndex ?? {}).some((index) => index > 0)
  return progressed || answered || typed || hinted || missed || classified || predicted || spotted || revealed || varied
}

// The Beat the learner was just in: the focused unfinished Beat with real work when there is
// one, otherwise the unfinished Beat touched most recently. Missing timestamps sort oldest and
// ties fall back to module order; practice and detour copies never count. Legacy subjects with
// no stored workspace use the same derived modules ensureWorkspace would show, without writing.
function interruptedBeat(
  data: Subject,
  steps: readonly TodayStep[],
  dayOf: (at: number) => string,
): TodayInterrupted | undefined {
  const workspace = ensureWorkspace(data)
  const active = data.threads.find((thread) => thread.id === data.active)
  const candidates = workspace.modules.flatMap((mod, index) =>
    mod.kind === 'activity' &&
    mod.tool.kind === 'beat' &&
    !isPracticeCopy(mod) &&
    !!mod.work.beat &&
    isBeatMidway(mod.tool, mod.work.beat)
      ? [{ mod, index, work: mod.work.beat }]
      : [],
  )
  if (!candidates.length) return undefined
  const focused = candidates.find(
    ({ mod }) => mod.id === workspace.focused && mod.open && !mod.minimized,
  )
  const chosen =
    focused ??
    candidates.reduce((best, candidate) => {
      const bestAt = best.work.touchedAt ?? -Infinity
      const candidateAt = candidate.work.touchedAt ?? -Infinity
      if (candidateAt > bestAt) return candidate
      if (candidateAt === bestAt && candidate.index > best.index) return candidate
      return best
    })
  const { mod, work } = chosen
  const entry = active?.entries[mod.entryIndex ?? active.current]
  const step = steps.find((candidate) => candidate.id === (mod.topicId ?? entry?.topicId))
  const touchedDay =
    typeof work.touchedAt === 'number' && Number.isFinite(work.touchedAt) ? dayOf(work.touchedAt) : undefined
  return {
    title: step?.topic ?? mod.title,
    ...(step ? { stepId: step.id, task: step.task, minutes: step.minutes } : {}),
    moduleId: mod.id,
    ...(touchedDay ? { touchedDay } : {}),
  }
}

// Opening a subject, or asking for /today: one lead action, one due count, the parked steps
// whose day has come, and at most the one watch-for draft still pending. The caller decides
// whether this session may show the offer yet; the plan itself is always the whole answer.
export function today(
  data: Subject,
  now: number,
  day: string,
  dayOf: (at: number) => string,
): TodayPlan {
  const { steps, next } = guidance(data)
  const due = dueReview(data, now, day, dayOf)
  const exam = nextExam(overviewOf(data), day)
  const interrupted = interruptedBeat(data, steps, dayOf)
  const plan = rankToday(
    {
      steps,
      ...(next ? { next: next.id } : {}),
      levels: pathLevels(data, now),
      parked: data.parked ?? [],
      due: {
        dueToday: due.dueToday,
        backlog: due.backlog,
        estimateMinutes: due.estimateMinutes,
      },
      ...(exam ? { exam } : {}),
      ...(interrupted ? { interrupted } : {}),
    },
    day,
  )
  // The watch-for draft is this slice's only offer type. It is still an offer even when the
  // lead is something else; the card shows it under its one lead action.
  const draft = slipDraftFor(data)
  return draft ? { ...plan, offer: { kind: 'watch-for', draft } } : plan
}

// Whether two readings of the same subject would rank the same day. Today reads the path,
// the evidence, the parked steps, the queue, the deadline, the overview, the bank and the
// boards; it never reads the composer's draft, which every keystroke writes into the same
// journal. The room checks this before ranking again, so typing a message cannot re-rank the
// whole day.
export function sameTodayInputs(left: Subject, right: Subject): boolean {
  return (
    left === right ||
    (left.evidence === right.evidence &&
      left.keyDisputes === right.keyDisputes &&
      left.journey === right.journey &&
      left.topics === right.topics &&
      left.calibrating === right.calibrating &&
      left.parked === right.parked &&
      left.review === right.review &&
      left.deadline === right.deadline &&
      left.overview === right.overview &&
      left.bank === right.bank &&
      left.workspace === right.workspace &&
      left.struggles === right.struggles &&
      left.slipDismissals === right.slipDismissals &&
      left.active === right.active &&
      sameThreads(left.threads, right.threads))
  )
}

// A thread's identity as the ranking sees it: everything but the two fields the composer
// writes — `draft` and `nextDraft`. Everything else is compared by reference, so an edit
// elsewhere in the journal (a saved change, a new card) still counts as a change.
function sameThreads(left: readonly StudyThread[], right: readonly StudyThread[]): boolean {
  if (left === right) return true
  if (left.length !== right.length) return false
  return left.every((thread, index) => {
    const other = right[index]
    return (
      !!other &&
      thread.id === other.id &&
      thread.name === other.name &&
      thread.entries === other.entries &&
      thread.approach === other.approach &&
      thread.returnTo === other.returnTo &&
      thread.activeHelp === other.activeHelp &&
      thread.current === other.current
    )
  })
}

// The lead's words live in app/todayLabels.ts so the lazy card and eager Progress line can
// keep them without pulling the ranking into the initial bundle.
