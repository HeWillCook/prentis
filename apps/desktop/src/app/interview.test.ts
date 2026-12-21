import { expect, test } from 'vitest'
import { newSubject } from './studio'
import { deferReview, dueReview } from './review'
import {
  advanceRound,
  editRound,
  firstInterviewGap,
  interviewCoverage,
  interviewEnabled,
  interviewPhase,
  interviewReply,
  interviewScore,
  logAttempt,
  saveStory,
  scoreRound,
  startRound,
} from './interview'

const clock = { now: 1000, day: '2026-12-01' }
const base = { ...newSubject('sample', 'Technical interviews'), packs: ['interview' as const] }

test('a legacy subject and a disabled pack expose no interview tools', () => {
  expect(interviewEnabled(newSubject('old', 'Study'))).toBe(false)
  expect(interviewEnabled({ ...base, packs: [] })).toBe(false)
})

test('a round changes stages on the 3 / 35 / 15 / 5 / 2 minute boundaries', () => {
  const round = startRound(base, 'round-1', clock.now)!.interview!.rounds[0]!
  const phases = [0, 3, 38, 53, 58, 60].map((minutes) => interviewPhase(round, clock.now + minutes * 60_000))
  expect(phases).toEqual(['intro', 'coding', 'behavioral', 'questions', 'scoring', 'finished'])
  const saved = startRound(base, 'round-1', clock.now)!
  expect(advanceRound(saved, 'round-1', 'intro', clock.now + 180_000)).toBeUndefined()
  expect(editRound(saved, 'round-1', 'code', 'return 0', clock.now + 38 * 60_000)).toBeUndefined()
})

test('interviewer output can select a fact or a neutral question but cannot display arbitrary text', () => {
  const round = startRound(base, 'round-1', clock.now)!.interview!.rounds[0]!
  expect(interviewReply('constraints', 'coding', round.problem)).toMatch(/input/i)
  expect(interviewReply('choice', 'coding', round.problem)).toBe('Why did you make that choice?')
  expect(interviewReply('choice\nUse a map.', 'coding', round.problem)).toBeUndefined()
  expect(interviewReply('approach', 'coding', round.problem)).toBeUndefined()
  expect(interviewReply('constraints', 'behavioral', round.problem)).toBeUndefined()
})

test('scoring needs grounded evidence and identifies the first no in rubric order', () => {
  const round = startRound(base, 'round-1', clock.now)!.interview!.rounds[0]!
  const work = { ...round, code: 'return a', tests: 'empty input', costs: 'O(1)', behavioral: 'I checked the sensor' }
  const raw = 'yes "return a"\nno "empty input"\nno "O(1)"\nyes "I checked the sensor"'
  const score = interviewScore(raw, work)
  expect(score?.map((item) => item.yes)).toEqual([true, false, false, true])
  expect(firstInterviewGap(score!)).toBe(1)
  expect(interviewScore(raw.replace('return a', 'return b'), work)).toBeUndefined()
  expect(interviewScore(raw + '\nIndependent', work)).toBeUndefined()
  expect(interviewScore(raw, { ...work, assisted: true })?.[0]?.yes).toBe(false)
})

test('story targets and uncovered principles come from the learner’s settings and saved stories', () => {
  const data = saveStory(base, {
    id: 'story-1', kind: 'star', title: 'Demo day', situation: 'The display flickered',
    task: 'Prepare a demo', actions: 'I swapped one cable at a time', result: 'It stayed on for the rehearsal',
    principles: ['Ownership'],
  })!
  expect(interviewCoverage({ ...data.interview!, principles: ['Ownership', 'Curiosity'], starTarget: 2, genaiTarget: 1 }))
    .toEqual({ missing: ['Curiosity'], star: 1, genai: 0 })
  expect(data.evidence).toBe(base.evidence)
})

test('hinted and failed attempts enter Today’s queue oldest first and a later unaided solve clears only its own retry', () => {
  const first = { id: 'try-a', title: 'Find Duplicate', url: 'https://leetcode.com/problems/find-duplicate/',
    help: 'hinted' as const, solved: true, minutes: 30, bug: 'Repeated input', retry: 'Trace repeated input' }
  const second = { ...first, id: 'try-b', title: 'Count Runs', url: 'https://leetcode.com/problems/count-runs/', help: 'unaided' as const, solved: false }
  const one = logAttempt(base, first, clock)!
  const two = logAttempt(one, second, { ...clock, now: 2000 })!
  const queue = (data: typeof one) => dueReview(data, 5000, '2026-12-06', () => clock.day)
  expect(queue(two).items.map((item) => item.title)).toEqual(['Find Duplicate', 'Count Runs'])
  const three = logAttempt(two, { ...first, id: 'try-c', url: first.url + 'description/?source=sample', help: 'unaided', bug: '', retry: '' }, { ...clock, now: 3000 })!
  expect(queue(three).items.map((item) => item.title)).toEqual(['Count Runs'])
  expect(queue({ ...two, packs: [] }).items).toEqual([])
  expect(three.evidence).toBe(base.evidence)
})


test('a scored mock gap is a normal deferrable review item and a successful retry closes it', () => {
  const began = startRound(base, 'initial', clock.now)!
  const score = 'no ""\nno ""\nno ""\nno ""'
  const scored = scoreRound(began, 'initial', score, { now: clock.now + 60 * 60_000, day: clock.day })!
  const opened = dueReview(scored, 10_000_000, '2026-12-02', () => clock.day)
  const item = opened.items[0]!
  expect(item.ref).toEqual({ kind: 'interview', source: 'mock', entry: 'initial' })
  const deferred = deferReview(scored, item.id, '2026-12-03',
    { day: '2026-12-02', now: 10_000_000, id: () => 'unused' }).data
  expect(dueReview(deferred, 10_000_000, '2026-12-02', () => clock.day).items).toEqual([])
  expect(dueReview(deferred, 10_000_000, '2026-12-04', () => clock.day).items[0]?.id).toBe(item.id)

  const retry = startRound(scored, 'second', 10_000_000, 'initial')!
  const practice = {
    ...retry,
    interview: { ...retry.interview!, rounds: retry.interview!.rounds.map((round) => round.id === 'second'
      ? { ...round, code: 'return item', tests: 'normal and empty', costs: 'linear time', behavioral: 'I traced the replay' }
      : round) },
  }
  const resolved = scoreRound(practice, 'second', 'yes "return item"\nyes "normal and empty"\nyes "linear time"\nyes "I traced the replay"',
    { now: 14_000_000, day: '2026-12-04' })!
  expect(dueReview(resolved, 14_000_000, '2026-12-07', () => clock.day).items).toEqual([])
  expect(resolved.evidence).toBe(base.evidence)
})
