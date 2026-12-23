import {
  attemptLimit, interviewSession, interviewSessionLimit, interviewSettings, interviewStory, leetCodeAttempt, storyLimit,
  type InterviewData, type InterviewRound, type InterviewSession, type InterviewStory, type LeetCodeAttempt, type Subject,
} from '../contracts'
import { addDays, activeSitting, type ReviewCandidate } from '../learning'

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

/** A round from the old timed form that holds something the learner wrote. */
export function oldRoundWork(round: InterviewRound): { label: string; text: string }[] {
  return ([
    ['Introduction', round.intro], ['Approach', round.approach ?? ''], ['Code', round.code], ['Tests', round.tests],
    ['Costs', round.costs], ['Behavioral answer', round.behavioral], ['Questions', round.questions],
  ] as const).filter(([, text]) => text.trim()).map(([label, text]) => ({ label, text }))
}

/** A short name from what the learner asked for, or from the first thing they said. */
export function interviewName(session: InterviewSession): string {
  const source = session.brief.trim() || session.messages.find(({ from }) => from === 'learner')?.text.trim()
  const line = source?.split('\n')[0]!.trim() ?? ''
  return line.length > 80 ? line.slice(0, 79).trimEnd() + '…' : line || 'Practice interview'
}

export function startInterview(data: Subject, id: string, brief: string, now: number): Subject | undefined {
  if (!canEdit(data)) return undefined
  const interview = interviewDataFor(data)
  const sessions = interview.sessions ?? []
  const parsed = interviewSession.safeParse({ id, brief: brief.trim(), messages: [], pad: '', draft: '', startedAt: now })
  if (!parsed.success || sessions.length >= interviewSessionLimit || sessions.some((item) => item.id === id)) return undefined
  return { ...data, interview: { ...interview, sessions: [...sessions, parsed.data] } }
}

function updateInterview(data: Subject, id: string, change: (session: InterviewSession) => InterviewSession | undefined) {
  if (!canEdit(data) || !data.interview?.sessions) return undefined
  const current = data.interview.sessions.find((session) => session.id === id)
  const next = current && change(current)
  if (!next || !interviewSession.safeParse(next).success) return undefined
  return {
    ...data,
    interview: { ...data.interview, sessions: data.interview.sessions.map((item) => item === current ? next : item) },
  }
}

/** Everything the learner can reshape while the interview runs. A timer only informs; it never ends anything. */
export function editInterview(
  data: Subject, id: string, change: Partial<Pick<InterviewSession, 'brief' | 'pad' | 'draft' | 'timer'>>,
) {
  return updateInterview(data, id, (session) => {
    const next = { ...session, ...change }
    if ('timer' in change && !change.timer) delete next.timer
    return next
  })
}

/** Adds what the learner said and clears their draft. Asking for help stays on the record. */
export function sayInInterview(data: Subject, id: string, text: string, now: number) {
  const said = text.trim()
  return updateInterview(data, id, (session) => said ? {
    ...session, draft: '', messages: [...session.messages, { from: 'learner', text: said, at: now }],
    ...(!session.ended && asksForInterviewHint(said) ? { helped: true as const } : {}),
  } : undefined)
}

const helpMark = '[help]'
/**
 * The interviewer opens a reply with [help] when it gives something away. The mark is recorded and
 * never shown, including while a reply is still arriving.
 */
export function readInterviewReply(raw: string): { text: string; helped: boolean } {
  const text = raw.trimStart()
  if (text.toLowerCase().startsWith(helpMark)) return { text: text.slice(helpMark.length).trim(), helped: true }
  return { text: text && helpMark.startsWith(text.toLowerCase()) ? '' : text.trim(), helped: false }
}

export function hearInterviewer(data: Subject, id: string, raw: string, now: number) {
  const { text, helped } = readInterviewReply(raw)
  return updateInterview(data, id, (session) => text ? {
    ...session, messages: [...session.messages, { from: 'interviewer', text: text.slice(0, 8000), at: now }],
    ...(helped && !session.ended ? { helped: true as const } : {}),
  } : undefined)
}

export function endInterview(data: Subject, id: string, now: number) {
  return updateInterview(data, id, (session) => session.ended
    ? undefined : { ...session, ended: { at: now, after: session.messages.length } })
}

export function removeInterview(data: Subject, id: string) {
  if (!canEdit(data) || !data.interview?.sessions?.some((session) => session.id === id)) return undefined
  return { ...data, interview: { ...data.interview, sessions: data.interview.sessions.filter((session) => session.id !== id) } }
}

export type InterviewTurn = 'open' | 'reply' | 'debrief'
/** The reply the interviewer owes, if any. It is read from the conversation, so a failed one can be asked for again. */
export function interviewTurnDue(session: InterviewSession): InterviewTurn | undefined {
  const last = session.messages.at(-1)
  if (session.ended && !session.messages.slice(session.ended.after).some(({ from }) => from === 'interviewer')) return 'debrief'
  if (!last) return 'open'
  return last.from === 'learner' ? 'reply' : undefined
}

// The host accepts 48,000 characters of interview context. The brief and the scratchpad always
// go whole; the oldest messages go first, and the interviewer is told some are missing.
const maxInterviewFocus = 48_000
export function interviewFocus(session: InterviewSession, event: InterviewTurn, now: number) {
  const minutes = (since: number) => Math.max(0, Math.floor((now - since) / 60_000))
  const messages = session.messages.map(({ from, text }) => ({ from, text }))
  const focus = {
    scope: session.id, event, brief: session.brief, scratchpad: session.pad,
    minutesElapsed: minutes(session.startedAt),
    ...(session.timer && !session.ended
      ? { timer: { minutes: session.timer.minutes, minutesLeft: session.timer.minutes - minutes(session.timer.at) } } : {}),
    ...(session.ended ? { ended: true } : {}),
  }
  let size = JSON.stringify(focus).length + 100
  let from = messages.length
  while (from > 0 && size + JSON.stringify(messages[from - 1]).length + 1 <= maxInterviewFocus) {
    size += JSON.stringify(messages[--from]).length + 1
  }
  return { ...focus, messages: messages.slice(from), ...(from ? { earlierMessagesLeftOut: from } : {}) }
}

type Retry = {
  source: 'leetcode'; entry: string; title: string; next: string; day: string; at: number; attempt: LeetCodeAttempt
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
  return [...attempts.values()]
}

export function interviewReviewCandidates(data: Subject): ReviewCandidate[] {
  return interviewRetries(data).map(({ source, entry, title, day, at }) => ({
    id: `interview:${source}:${entry}`,
    ref: { kind: 'interview', source, entry },
    title, prompts: [title], tasks: [], variants: 0,
    retry: { day: addDays(day, 1), at },
  }))
}

export function asksForInterviewHint(question: string) {
  return question.normalize('NFKC').replace(/[‘’]/g, "'").toLowerCase().split(/\n+|(?<=[.!?])\s+/).map((line) => line.trim()).some((text) => {
    if (/\b(?:don.t|do not|never) (?:give|provide|offer|show|need|want|share|suggest)\b/.test(text)) return false
    return /^(?:please )?(?:a |one |any )?(?:hint|nudge)(?: please)?[.!?]*$/.test(text) ||
      /\b(?:give|offer|share|provide|show|send|write|suggest|need|want) (?:me )?(?:(?:a|an|the|one|some|another|quick|small) )*(?:hint|nudge|solution|algorithm|approach|pseudocode|code)\b/.test(text) ||
      /\b(?:can|could|may) i (?:have|get|see) (?:a |the |some )?(?:hint|nudge|solution)\b/.test(text) ||
      /\b(?:what|which) (?:algorithm|approach|data structure) (?:should i (?:use|try)|would you (?:use|try)|fits here)\b/.test(text) ||
      /\b(?:tell me how to solve|point me in the right direction|(?:solve|write (?:it|the code)) (?:it )?for me)\b/.test(text)
  })
}

const storyFollowUps = {
  choice: 'Why did you make that choice?',
  change: 'What would you change next time?',
  role: 'What did you personally do?',
  result: 'What evidence showed the result?',
  constraint: 'What constraint shaped your decision?',
  alternative: 'What alternative did you consider?',
  verify: 'What did you check yourself?',
} as const

export function storyOptions(genai: boolean): readonly string[] {
  return genai ? ['verify', 'result', 'change', 'choice'] : Object.keys(storyFollowUps)
}

export function storyReply(raw: string, genai: boolean) {
  const choice = raw.trim()
  return storyOptions(genai).includes(choice) ? storyFollowUps[choice as keyof typeof storyFollowUps] : undefined
}
