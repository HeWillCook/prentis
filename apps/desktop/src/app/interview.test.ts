import { expect, test } from 'vitest'
import { subject, type Subject } from '../contracts'
import { newSubject } from './studio'
import { deferReview, dueReview } from './review'
import {
  editInterview, endInterview, hearInterviewer, interviewCoverage, interviewDataFor, interviewEnabled, interviewFocus,
  interviewName, interviewTurnDue, logAttempt, oldRoundWork, readInterviewReply, removeInterview, saveStory,
  sayInInterview, startInterview,
} from './interview'

const clock = { now: 1000, day: '2026-12-01' }
const base = { ...newSubject('sample', 'Technical interviews'), packs: ['interview' as const] }

test('a legacy subject and a disabled pack expose no interview tools', () => {
  expect(interviewEnabled(newSubject('old', 'Study'))).toBe(false)
  expect(interviewEnabled({ ...base, packs: [] })).toBe(false)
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

const talk = (data: Subject | undefined) => data!.interview!.sessions![0]!
const start = (brief = 'Backend internship. Skip behavioral.'): Subject => startInterview(base, 'talk', brief, clock.now)!

test('ordinary interviewer talk reaches the learner word for word', () => {
  // Every one of these was replaced by a canned nudge before ADR 18.
  for (const line of [
    'Great, thanks. What drew you to backend work?',
    'No, the input isn’t sorted.',
    'Why a hash map rather than sorting first?',
    'Sure, take your time.',
  ]) {
    const heard = hearInterviewer(sayInInterview(start(), 'talk', 'Okay', 2000)!, 'talk', line, 3000)
    expect(talk(heard).messages.at(-1)).toEqual({ from: 'interviewer', text: line, at: 3000 })
    expect(talk(heard).helped).toBeUndefined()
  }
})

test('the interview owes an opening, then replies, then feedback, and a failed one stays due', () => {
  let data = start()
  expect(interviewTurnDue(talk(data))).toBe('open')
  data = hearInterviewer(data, 'talk', 'Hi. What are we practicing?', 2000)!
  expect(interviewTurnDue(talk(data))).toBeUndefined()
  data = sayInInterview(data, 'talk', 'Graphs please', 3000)!
  expect(interviewTurnDue(talk(data))).toBe('reply')
  data = endInterview(data, 'talk', 4000)!
  expect(interviewTurnDue(talk(data))).toBe('debrief')
  // Talking before the feedback arrived doesn't lose it.
  data = sayInInterview(data, 'talk', 'Be blunt', 5000)!
  expect(interviewTurnDue(talk(data))).toBe('debrief')
  data = hearInterviewer(data, 'talk', 'You rushed the edge cases.', 6000)!
  expect(interviewTurnDue(talk(data))).toBeUndefined()
  data = sayInInterview(data, 'talk', 'Which ones?', 7000)!
  expect(interviewTurnDue(talk(data))).toBe('reply')
  expect(endInterview(data, 'talk', 8000)).toBeUndefined()
  expect(subject.parse(JSON.parse(JSON.stringify(data)))).toEqual(data)
})

test('help is recorded when it is asked for or given, never for a question, and never becomes evidence', () => {
  const opened = hearInterviewer(start(), 'talk', 'Find the pair that adds to the target.', 2000)!
  expect(talk(sayInInterview(opened, 'talk', 'Can there be duplicates?', 3000)).helped).toBeUndefined()
  expect(talk(sayInInterview(opened, 'talk', 'Give me a hint', 3000)).helped).toBe(true)
  const given = hearInterviewer(opened, 'talk', '[help] Think about what to remember.', 4000)!
  expect(talk(given)).toMatchObject({ helped: true })
  expect(talk(given).messages.at(-1)!.text).toBe('Think about what to remember.')
  expect(given.evidence).toBe(base.evidence)
  // Feedback after the end explains answers, which says nothing about the interview itself.
  const ended = endInterview(opened, 'talk', 5000)!
  expect(talk(hearInterviewer(ended, 'talk', '[help] A map works.', 6000)).helped).toBeUndefined()
})

test('the help mark never flashes while a reply arrives', () => {
  expect(['[', '[he', '[help]', '[help] Try'].map((soFar) => readInterviewReply(soFar).text)).toEqual(['', '', '', 'Try'])
  expect(readInterviewReply('[2, 7] is one example.')).toEqual({ text: '[2, 7] is one example.', helped: false })
  expect(hearInterviewer(start(), 'talk', ' [help] ', 2000)).toBeUndefined()
})

test('the learner can reshape a running interview and every message carries the latest version', () => {
  let data = hearInterviewer(start(), 'talk', 'Hi there.', 2000)!
  data = editInterview(data, 'talk', { brief: 'Frontend now', pad: 'const a = 1', timer: { minutes: 30, at: 2000 } })!
  data = sayInInterview(data, 'talk', 'Ready', 3000)!
  expect(interviewFocus(talk(data), 'reply', 2000 + 40 * 60_000)).toMatchObject({
    scope: 'talk', event: 'reply', brief: 'Frontend now', scratchpad: 'const a = 1', timer: { minutes: 30, minutesLeft: -10 },
    messages: [{ from: 'interviewer', text: 'Hi there.' }, { from: 'learner', text: 'Ready' }],
  })
  expect(talk(editInterview(data, 'talk', { timer: undefined }))).not.toHaveProperty('timer')
  expect(removeInterview(data, 'talk')!.interview!.sessions).toEqual([])
})

test('a long interview drops only its oldest messages to fit, and says so', () => {
  let data = editInterview(start('b'.repeat(12_000)), 'talk', { pad: '"\n'.repeat(4000) })!
  for (let at = 0; at < 20; at++) data = sayInInterview(data, 'talk', at + ' ' + 'x'.repeat(4000), at)!
  const focus = interviewFocus(talk(data), 'reply', 100)
  expect(JSON.stringify(focus).length).toBeLessThanOrEqual(48_000)
  expect(focus.brief).toHaveLength(12_000)
  expect(focus.messages.at(-1)!.text).toMatch(/^19 /)
  expect(focus.earlierMessagesLeftOut).toBe(20 - focus.messages.length)
})

test('a subject saved with the old timed rounds still opens and keeps what was written', () => {
  const round = { id: 'old', problem: 'bulk-pickup', stage: 'intro', stageAt: 1, startedAt: 1, behavioralPrompt: 0,
    intro: 'I build APIs', code: '', tests: '', costs: '', behavioral: '', questions: '' }
  const saved = subject.parse({ ...base, interview: { ...interviewDataFor(base), rounds: [round] } })
  expect(oldRoundWork(saved.interview!.rounds[0]!)).toEqual([{ label: 'Introduction', text: 'I build APIs' }])
  expect(startInterview(saved, 'talk', '', 2)!.interview!.rounds).toHaveLength(1)
  expect(interviewName(startInterview(saved, 'talk', '', 2)!.interview!.sessions![0]!)).toBe('Practice interview')
})
