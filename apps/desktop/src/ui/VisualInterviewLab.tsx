import { useState } from 'react'
import { addDays, deferReview, logAttempt, newSubject } from '../app'
import type { Subject } from '../contracts'
import type { InterviewEdit, InterviewRetryRef, InterviewSend } from './interviewActions'
import { InterviewPack } from './InterviewPack'
import { PracticeCard } from './PracticeCard'
import { SubjectSettings } from './SubjectSettings'
import { localClock, localDay } from './clock'

type Mode = 'settings' | 'mock' | 'story' | 'review'

const openLabels: Record<Mode, string> = {
  settings: 'Open synthetic Settings',
  mock: 'Open synthetic Interview',
  story: 'Open synthetic Story Bank',
  review: 'Open synthetic Review',
}

function sample(mode: Mode) {
  const base = newSubject('interview-lab', 'Synthetic interview practice', 'Practice timed technical interviews')
  if (mode === 'settings') return base
  const data: Subject = { ...base, packs: ['interview'] }
  if (mode !== 'review') return data
  const { now, day } = localClock()
  return logAttempt(data, {
    id: 'queue-try', title: 'Synthetic queue', url: 'https://leetcode.com/problems/sample-queue/',
    help: 'hinted', solved: true, minutes: 12, bug: 'One-element input', retry: 'Trace the one-element case cold.',
  }, { now: now - 86_400_000, day: addDays(day, -2) }) ?? data
}

export function VisualInterviewLab({ mode }: { mode: Mode }) {
  const [data, setData] = useState(() => sample(mode))
  const [surface, open] = useState<'settings' | 'interview' | 'review'>()
  const [retry, setRetry] = useState<InterviewRetryRef>()
  const [mockTurns, count] = useState(0)
  const edit: InterviewEdit = (change) => {
    const next = change(data)
    if (next) setData(next)
    return !!next
  }
  const send: InterviewSend = async (lane) => {
    if (lane === 'proposal') return 'interview'
    if (lane === 'story') return 'verify'
    if (lane === 'score') return 'yes "return 0"\nno ""\nno ""\nno ""'
    count((turns) => turns + 1)
    return [
      'The input has 0 to 100,000 packages. How would you test your approach?',
      'Start with a map of weights to indices.',
      'Here is the code: `return []`.',
    ][mockTurns % 3]!
  }
  return (
    <div>
      <p>Simulated teacher · synthetic subject</p>
      <button type="button" onClick={() => {
        setRetry(undefined)
        open(mode === 'settings' ? 'settings' : mode === 'review' ? 'review' : 'interview')
      }}>{openLabels[mode]}</button>
      {mode === 'settings' && data.packs?.includes('interview') && (
        <button type="button" onClick={() => open('interview')}>Interview</button>
      )}
      {surface === 'settings' && <SubjectSettings data={data} close={() => open(undefined)}
        save={(packs) => setData({ ...data, packs })}
        askInterview={(signal) => send('proposal', { scope: 'lab' }, signal)} />}
      {surface === 'interview' && <InterviewPack data={data} edit={edit} send={send} close={() => open(undefined)} retry={retry} />}
      {surface === 'review' && (
        <PracticeCard data={data} now={Date.now()} day={localDay()} dayOf={(at) => localDay(new Date(at))}
          record={() => ({})} defer={(item) => {
            const clock = localClock()
            const result = deferReview(data, item.id, addDays(clock.day, 1), clock)
            setData(result.data)
            return result
          }}
          hold={() => ({})} close={() => open(undefined)} closeLookup={() => {}}
          openInterviewRetry={(ref) => { setRetry(ref); open('interview') }} />
      )}
    </div>
  )
}
