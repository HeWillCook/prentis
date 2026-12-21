import { useMemo, useState } from 'react'
import { answer, examItems, newSubject, proposeExamQuestions, startSitting, submit, type Clock } from '../app'
import type { ExamShare, StudioPort, Subject } from '../contracts'
import { PracticeExam } from './PracticeExam'
import { SittingReview } from './SittingReview'
import { SittingSetup } from './SittingSetup'

// Developer-only practice-exam labs (ADR 0017). The teacher is simulated: it returns a fixed,
// invented reply after a short pause. Every question, key and file name is made up.

const LAB_NOW = Date.UTC(2026, 11, 14, 10)
const LAB_DAY = '2026-12-14'

function labClock(): Clock {
  let serial = 0
  return { now: LAB_NOW, day: LAB_DAY, id: () => `exam-lab-${(serial += 1)}` }
}

const questions = [
  { number: '1a', page: 1, stem: 'Bulbs last $\\mu=800$ hours with $\\sigma=40$. Find $P(X<760)$ to four places.', key: '0.1587', answer: 'number', table: 'z', topic: 'Normal distribution' },
  { number: '1b', page: 1, stem: 'Write the standardised value $z$ for an observation $x$ in terms of $\\mu$ and $\\sigma$.', key: '(x-mu)/sigma', answer: 'expression', topic: 'Normal distribution' },
  { number: '2', page: 2, stem: 'A sample of $n=16$ has $\\bar x=52$ and $s=8$. Find the half-width of the 95% confidence interval for $\\mu$.', key: '4.263', answer: 'number', table: 't', topic: 'Confidence intervals' },
  { number: '3', page: 2, stem: 'With $p=0.03$ against $\\alpha=0.05$, state the conclusion of the test in words.', key: 'Reject H0: there is evidence the mean is not 50.', answer: 'written', topic: 'Hypothesis tests' },
]

function examSubject(): Subject {
  const data = newSubject('exam-lab', 'Sample statistics')
  return {
    ...data,
    topics: ['Normal distribution', 'Confidence intervals', 'Hypothesis tests'],
    contract: { exam: { date: '2026-12-20' } },
    sources: [
      { id: 'sample-final', name: 'Sample practice final.pdf', count: 2, gaps: 0 },
      { id: 'sample-slides', name: 'Sample lecture slides.pdf', count: 1, gaps: 0 },
    ],
  }
}

const simulatedTeacher: Partial<StudioPort> = {
  previewExam: async (share: ExamShare) => JSON.stringify(share.exam),
  readExam: () =>
    new Promise((resolve) => setTimeout(() => resolve(JSON.stringify({ questions, note: 'Page 3 was the formula sheet, so it was skipped.' })), 700)),
  cancel: async () => {},
}

const samplePages = async () => [
  { page: 1, text: '1. Bulbs last 800 hours on average with standard deviation 40. (a) Find P(X < 760). (b) Write z.' },
  { page: 2, text: '2. A sample of 16 has mean 52 and s = 8. Find the 95% CI half-width. 3. With p = 0.03, state the conclusion.' },
]

/** Read a sample exam with a simulated teacher, then practise it or set up a sitting. */
export function ExamReadLab() {
  const [data, setData] = useState<Subject>(examSubject)
  const [sitting, setSitting] = useState<string[]>()
  if (sitting) {
    return (
      <>
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.8rem' }}>Simulated: sitting setup for the sample exam.</p>
        <SittingSetup data={data} edit={setData} close={() => setSitting(undefined)} itemIds={sitting} />
      </>
    )
  }
  return (
    <PracticeExam
      data={data}
      edit={setData}
      close={() => {}}
      port={simulatedTeacher as StudioPort}
      install="managed"
      model="gemini-4-neon-medium"
      flush={async () => 1}
      readPages={samplePages}
      sit={(sourceId) => setSitting(examItems(data, sourceId).map((item) => item.id))}
    />
  )
}

/** A submitted sitting of the sample exam, with every answer waiting to be marked. */
export function ExamMarkLab() {
  const initial = useMemo(() => {
    const clock = labClock()
    let data = proposeExamQuestions(examSubject(), 'sample-final', questions, clock).data
    const ids = examItems(data, 'sample-final').map((item) => item.id)
    data = startSitting(data, clock, { itemIds: ids }).data
    const answers = ['0.1587', '(x-mu)/sigma', '4.5', 'Reject H0']
    ids.forEach((id, at) => {
      data = answer(data, id, answers[at]!, LAB_NOW + at + 1).data
    })
    return submit(data, { ...clock, now: LAB_NOW + 60_000 }, () => LAB_DAY).data
  }, [])
  const [data, setData] = useState<Subject>(initial)
  return <SittingReview data={data} edit={setData} close={() => {}} />
}
