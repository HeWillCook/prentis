import {
  attemptLimit, interviewRound, interviewSettings, interviewStory, leetCodeAttempt, problemId,
  roundLimit, roundWork, storyLimit,
  type InterviewData, type InterviewProblem, type InterviewRound, type InterviewStory, type LeetCodeAttempt,
  type RoundPhase, type RoundScore, type RoundWork, type Subject,
} from '../contracts'
import {
  addDays, activeSitting, asksForInterviewHint, interviewRubric, interviewStages, interviewTiming,
  type ReviewCandidate,
} from '../learning'
import { behavioralPrompts, mockProblem } from './interviewProblems'

export const amazonPrinciples = [
  'Customer Obsession', 'Ownership', 'Invent and Simplify', 'Are Right, A Lot', 'Learn and Be Curious',
  'Hire and Develop the Best', 'Insist on the Highest Standards', 'Think Big', 'Bias for Action',
  'Frugality', 'Earn Trust', 'Dive Deep', 'Have Backbone; Disagree and Commit', 'Deliver Results',
  'Strive to Be Earth’s Best Employer', 'Success and Scale Bring Broad Responsibility',
] as const

export function interviewEnabled(data: Pick<Subject, 'packs'>) {
  return data.packs?.includes('interview') === true
}

function canEdit(data: Subject) {
  return interviewEnabled(data) && !activeSitting(data)
}

export function interviewDataFor(data: Subject): InterviewData {
  return data.interview ?? {
    principles: [...amazonPrinciples], starTarget: 6, genaiTarget: 3, stories: [], attempts: [], rounds: [],
  }
}

export function interviewCoverage(data: InterviewData) {
  const covered = new Set(data.stories.flatMap((story) => story.principles))
  const star = data.stories.filter((story) => story.kind === 'star').length
  return {
    missing: data.principles.filter((name) => !covered.has(name)),
    star,
    genai: data.stories.length - star,
  }
}

export function saveInterviewSettings(data: Subject, settings: unknown): Subject | undefined {
  const parsed = interviewSettings.safeParse(settings)
  if (!canEdit(data) || !parsed.success) return undefined
  const interview = interviewDataFor(data)
  return {
    ...data,
    interview: { ...interview, ...parsed.data },
  }
}

export function saveStory(data: Subject, story: InterviewStory): Subject | undefined {
  const parsed = interviewStory.safeParse(story)
  if (!canEdit(data) || !parsed.success) return undefined
  const interview = interviewDataFor(data)
  const old = interview.stories.find((item) => item.id === story.id)
  if (parsed.data.principles.some((name) => !interview.principles.includes(name))) return undefined
  if (!old && interview.stories.length >= storyLimit) return undefined
  const stories = old
    ? interview.stories.map((item) => item === old ? parsed.data : item)
    : [...interview.stories, parsed.data]
  return { ...data, interview: { ...interview, stories } }
}

type InterviewClock = { now: number; day: string }

export function logAttempt(
  data: Subject, attempt: Omit<LeetCodeAttempt, 'at' | 'day'>, clock: InterviewClock,
): Subject | undefined {
  const parsed = leetCodeAttempt.safeParse({ ...attempt, at: clock.now, day: clock.day })
  if (!canEdit(data) || !parsed.success) return undefined
  const interview = interviewDataFor(data)
  if (interview.attempts.length >= attemptLimit || interview.attempts.some(({ id }) => id === attempt.id)) return undefined
  return { ...data, interview: { ...interview, attempts: [...interview.attempts, parsed.data] } }
}

export const interviewPhase = (round: InterviewRound, now: number) => interviewTiming(round, now).phase

export function startRound(
  data: Subject, id: string, now: number, { retryOf, problem }: { retryOf?: string; problem?: InterviewProblem } = {},
): Subject | undefined {
  if (!canEdit(data)) return undefined
  const interview = interviewDataFor(data)
  if (interview.rounds.some((round) => interviewPhase(round, now) !== 'finished' && interviewPhase(round, now) !== 'scoring')) return undefined
  if (interview.rounds.length >= roundLimit || interview.rounds.some((round) => round.id === id)) return undefined
  const retry = retryOf ? interview.rounds.find((round) => round.id === retryOf) : undefined
  if (retryOf && !interviewRetries(data).some(({ source, entry }) => source === 'mock' && entry === retryOf)) return undefined
  const fresh = interview.rounds.filter((round) => !round.retryOf)
  const builtInCount = fresh.filter((round) => typeof round.problem === 'string').length
  const parsed = interviewRound.safeParse({
    id, startedAt: now, stageAt: now, stage: 'intro',
    problem: retry?.problem ?? problem ?? problemId.options[builtInCount % problemId.options.length],
    behavioralPrompt: retry?.behavioralPrompt ?? fresh.length % behavioralPrompts.length,
    intro: '', code: '', tests: '', costs: '', behavioral: '', questions: '', ...(retryOf ? { retryOf } : {}),
  })
  if (!parsed.success) return undefined
  return { ...data, interview: { ...interview, rounds: [...interview.rounds, parsed.data] } }
}

function updateRound(data: Subject, id: string, change: (round: InterviewRound) => InterviewRound | undefined) {
  if (!canEdit(data) || !data.interview) return undefined
  const current = data.interview.rounds.find((round) => round.id === id)
  const next = current && change(current)
  if (!next) return undefined
  return {
    ...data,
    interview: { ...data.interview, rounds: data.interview.rounds.map((round) => round === current ? next : round) },
  }
}

export function editRound(data: Subject, id: string, field: keyof RoundWork, text: string, now: number) {
  const fields = { approach: 'coding', intro: 'intro', code: 'coding', tests: 'coding', costs: 'coding', behavioral: 'behavioral', questions: 'questions' }
  return updateRound(data, id, (round) => {
    if (interviewPhase(round, now) !== fields[field] || !roundWork.shape[field].safeParse(text).success) return undefined
    return { ...round, [field]: text }
  })
}

export function markRoundAssisted(data: Subject, id: string, assisted: boolean, now: number) {
  return updateRound(data, id, (round) => {
    const phase = interviewPhase(round, now)
    return round.scored || round.abandoned || phase === 'intro' ? undefined : { ...round, assisted }
  })
}

export function recordInterviewQuestion(data: Subject, id: string, question: string, now: number) {
  if (!canEdit(data)) return undefined
  const round = data.interview?.rounds.find((candidate) => candidate.id === id)
  if (!round || interviewPhase(round, now) !== 'coding') return undefined
  if (round.hintRequested || !asksForInterviewHint(question)) return data
  return updateRound(data, id, (current) => ({ ...current, hintRequested: true }))
}

export function advanceRound(data: Subject, id: string, phase: RoundPhase, now: number) {
  return updateRound(data, id, (round) => {
    if (phase !== interviewPhase(round, now)) return undefined
    const index = interviewStages.findIndex((stage) => stage.id === phase)
    return index < 0 ? undefined : { ...round, stage: interviewStages[index + 1]?.id ?? 'finished', stageAt: now }
  })
}

export function abandonRound(data: Subject, id: string, now: number) {
  return updateRound(data, id, (round) =>
    interviewPhase(round, now) === 'finished' ? undefined : { ...round, abandoned: true },
  )
}

export function interviewScore(raw: string, round: InterviewRound): RoundScore | undefined {
  const normalized = raw.trim().split(/\r?\n/)
  if (normalized.length !== interviewRubric.length) return undefined
  const results: RoundScore = []
  for (const [index, rule] of interviewRubric.entries()) {
    const matched = /^(yes|no) ("(?:[^"\\]|\\.)*")$/.exec(normalized[index]!)
    if (!matched) return undefined
    let quote: string
    try {
      quote = JSON.parse(matched[2]!) as string
    } catch {
      return undefined
    }
    const yes = matched[1] === 'yes'
    if ((yes && !quote.trim()) || quote.length > 300 || (quote && !round[rule.field].includes(quote))) return undefined
    results.push({ yes: index === 0 && (round.assisted || round.hintRequested) ? false : yes, quote })
  }
  return results
}

export function firstInterviewGap(score: RoundScore) {
  return score.findIndex(({ yes }) => !yes)
}

export function scoreRound(data: Subject, id: string, raw: string, clock: InterviewClock) {
  return updateRound(data, id, (round) => {
    const phase = interviewPhase(round, clock.now)
    if (round.abandoned || round.scored || (phase !== 'scoring' && phase !== 'finished')) return undefined
    const items = interviewScore(raw, round)
    return items && { ...round, stage: 'finished', stageAt: clock.now, scored: { items, at: clock.now, day: clock.day } }
  })
}

type Retry = {
  source: 'mock' | 'leetcode'; entry: string; title: string; next: string; day: string; at: number
  attempt?: LeetCodeAttempt
}

export function interviewRetries(data: Subject): Retry[] {
  if (!interviewEnabled(data) || !data.interview) return []
  const attempts = new Map<string, Retry>()
  for (const attempt of data.interview.attempts) {
    if (attempt.solved && attempt.help === 'unaided') {
      attempts.delete(attempt.url)
      continue
    }
    const first = attempts.get(attempt.url)
    attempts.set(attempt.url, {
      source: 'leetcode', entry: first?.entry ?? attempt.id, title: attempt.title, next: attempt.retry,
      day: first?.day ?? attempt.day, at: first?.at ?? attempt.at, attempt,
    })
  }
  const mocks = new Map<string, Retry>()
  const rounds = data.interview.rounds.filter((round) => round.scored)
    .sort((left, right) => left.scored!.at - right.scored!.at)
  for (const { id, problem, retryOf, scored } of rounds) {
    const root = retryOf ?? id
    const first = mocks.get(root)
    const gap = firstInterviewGap(scored!.items)
    if (gap < 0) mocks.delete(root)
    else mocks.set(root, {
      source: 'mock', entry: root, title: mockProblem(problem).title,
      next: interviewRubric[gap]!.retry, day: first?.day ?? scored!.day, at: first?.at ?? scored!.at,
    })
  }
  return [...attempts.values(), ...mocks.values()]
}

export function interviewReviewCandidates(data: Subject): ReviewCandidate[] {
  return interviewRetries(data).map(({ source, entry, title, day, at }) => ({
    id: `interview:${source}:${entry}`,
    ref: { kind: 'interview', source, entry },
    title, prompts: [title], tasks: [], variants: 0,
    retry: { day: addDays(day, 1), at },
  }))
}

export { asksForInterviewHint, guardInterviewReply, interviewNudge, interviewRubric, interviewStages, interviewTiming } from '../learning'
