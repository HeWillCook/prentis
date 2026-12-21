import { useMemo, useState } from 'react'
import {
  abandon as abandonSitting,
  activeSitting,
  answer as answerSitting,
  buildMixedSet,
  contractSummary,
  flag as flagSitting,
  localEntry,
  newSubject,
  sittingAllows,
  startSitting,
  subjectItems,
  submit as submitSitting,
  toggleSittingClock,
  updateContract,
  type Clock,
  type MixedSet,
  type SittingHelpKind,
} from '../app'
import { bankEntry, beat, isCalendarDay, type SittingTiming, type Subject } from '../contracts'
import { ExamDatePicker } from './ExamDatePicker'
import { MixedPractice } from './MixedPractice'
import { SittingReview } from './SittingReview'
import { SittingSetup } from './SittingSetup'
import { SittingSurface } from './SittingSurface'
import { Modal } from './StudySetup'
import type { ExampleLab as VisualCheckLab } from './exampleLab'
import { ExamMarkLab, ExamReadLab } from './VisualExamLab'

// Developer-only sitting labs for the visual check. Every mode runs the real app-layer
// sitting state machine over a synthetic subject: no live calls, no private data and no
// disk writes. Any simulated surface (the desk, the failed sitting, Settings) is labelled.

const LAB_NOW = Date.UTC(2026, 11, 14, 10)
const LAB_DAY = '2026-12-14'
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10)

const titles: Record<Extract<VisualCheckLab, {kind: 'sitting'}>['mode'], string> = {
  contract: 'Sitting: the class contract holds the exam date',
  takeover: 'Sitting: the sitting takes over the room',
  questions: 'Sitting: answering, flagging and the clock',
  gates: 'Sitting: help stays off',
  boundary: 'Sitting: a broken surface still allows Abandon',
  mixed: 'Sitting: portable items and mixed sets',
  setup: 'Sitting: set up and start under the exam rules',
  review: 'Sitting: blind review, miss tags and the wrapper',
  practice: 'Sitting: mixed practice across topics',
  'exam-read': 'Practice exam: read a file, then practise it',
  'exam-mark': 'Practice exam: mark answers after the sitting',
}

function labClock(): Clock {
  let serial = 0
  return { now: LAB_NOW, day: LAB_DAY, id: () => `sitting-lab-${(serial += 1)}` }
}

/** A clock that reads the real wall clock, so timed sittings tick and count down. */
function wallClock(): Clock {
  let serial = 0
  return {
    get now() {
      return Date.now()
    },
    get day() {
      return dayOf(Date.now())
    },
    id: () => `sitting-lab-${(serial += 1)}`,
  }
}

function labBeat(title: string, questions: readonly (readonly [string, string])[]) {
  return beat.parse({
    kind: 'beat',
    version: 1,
    title,
    archetype: 'fluency',
    stages: [
      {
        id: 'stage',
        label: 'Solve',
        blocks: questions.map(([prompt, answer], index) => ({
          kind: 'checkpoint',
          id: `q${index + 1}`,
          prompt,
          answerExpr: answer,
          why: 'A simulated reason for this lab only.',
        })),
      },
    ],
  })
}

function labBankEntry(
  id: string,
  title: string,
  body: string,
  patch: { kind?: 'definition' | 'table'; status?: 'unverified' | 'confirmed' } = {},
) {
  return bankEntry.parse({
    id,
    kind: patch.kind ?? 'definition',
    title,
    body,
    topic: 'arithmetic',
    source: { kind: 'learner', label: 'Simulated for this lab' },
    status: patch.status ?? 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
  })
}

function sittingSubject(): Subject {
  const base = newSubject('sitting-lab', 'Sitting lab')
  const tool = labBeat('Simulated sitting', [
    ['Simulated question: 2 + 3 = ?', '5'],
    ['Simulated question: 6 ÷ 2 = ?', '3'],
  ])
  return {
    ...base,
    contract: {
      rounding: { sigFigs: 3 },
      exam: { date: '2026-12-20', sheet: 'One A4 page', calculator: false },
    },
    threads: [
      { ...base.threads[0]!, entries: [{ ...localEntry(tool), topicId: 'arithmetic' }], current: 0 },
    ],
    bank: [
      labBankEntry(
        'lab-sheet-entry',
        'Simulated sheet definition',
        'A simulated definition kept on the exam sheet.',
      ),
      labBankEntry(
        'lab-off-sheet-entry',
        'Simulated off-sheet definition',
        'A simulated definition that is not on the exam sheet.',
      ),
    ],
    sheet: { entryIds: ['lab-sheet-entry'], updatedAt: 1 },
  }
}

const mixedQuestions: Record<string, readonly (readonly [string, string])[]> = {
  algebra: [
    ['Simulated question: solve 2x = 6 for x.', '3'],
    ['Simulated question: solve x + 4 = 9 for x.', '5'],
    ['Simulated question: solve 3x = 12 for x.', '4'],
  ],
  calculus: [
    ['Simulated question: what is the derivative of x² at x = 3?', '6'],
    ['Simulated question: what is the derivative of 5x?', '5'],
    ['Simulated question: integrate the constant 2 from 0 to 3.', '6'],
  ],
  geometry: [
    ['Simulated question: area of a 3 by 4 rectangle?', '12'],
    ['Simulated question: perimeter of a 3 by 4 rectangle?', '14'],
    ['Simulated question: area of a triangle with base 6 and height 4?', '12'],
  ],
  statistics: [
    ['Simulated question: mean of 2, 4 and 6?', '4'],
    ['Simulated question: range of 2, 4 and 9?', '7'],
    ['Simulated question: median of 1, 3 and 9?', '3'],
  ],
}

function mixedSubject(): Subject {
  const topics = ['algebra', 'calculus', 'geometry', 'statistics']
  const entries = topics.flatMap((topic) =>
    mixedQuestions[topic]!.map(([prompt, answer], index) => ({
      ...localEntry(labBeat(`${topic} beat ${index + 1}`, [[prompt, answer]])),
      topicId: topic,
    })),
  )
  const base = newSubject('mixed-lab', 'Mixed lab')
  return {
    ...base,
    topics,
    contract: { exam: { date: '2026-12-20' } },
    threads: [{ ...base.threads[0]!, entries, current: 0 }],
    bank: [
      labBankEntry('lab-table-entry', 'Simulated table entry', '| a | b |\n| --- | --- |', {
        kind: 'table',
      }),
      labBankEntry('lab-unverified-entry', 'Simulated suggested entry', 'Not confirmed yet.', {
        status: 'unverified',
      }),
    ],
  }
}

function checkpointIds(data: Subject): string[] {
  return subjectItems(data)
    .filter((item) => item.ref.kind === 'checkpoint')
    .map((item) => item.id)
}

function startLabSitting(
  data: Subject,
  clock: Clock = labClock(),
  timing?: SittingTiming,
): Subject {
  const ids = checkpointIds(data)
  if (!ids.length) return data
  return startSitting(data, clock, { itemIds: ids, ...(timing ? { timing } : {}) }).data
}

/** The real sitting surface, wired to the lab's local subject state and clock. */
function SittingLabSurface({
  data,
  setData,
  clock,
}: {
  data: Subject
  setData: (next: Subject) => void
  clock: Clock
}) {
  const sitting = activeSitting(data)
  if (!sitting) return null
  return (
    <SittingSurface
      data={data}
      sitting={sitting}
      answer={(itemId, input) => setData(answerSitting(data, itemId, input, clock.now).data)}
      flag={(itemId, flagged = true) => setData(flagSitting(data, itemId, flagged, clock.now).data)}
      toggleClock={() => setData(toggleSittingClock(data).data)}
      onSubmit={() => setData(submitSitting(data, clock, dayOf).data)}
      onAbandon={() => setData(abandonSitting(data, clock).data)}
      now={() => clock.now}
    />
  )
}

function ContractLab() {
  const clock = useMemo(labClock, [])
  const [data, setData] = useState<Subject>(() => ({
    ...newSubject('contract-lab', 'Contract lab'),
    contract: { rounding: { sigFigs: 3 }, exam: { sheet: 'One A4 page', calculator: false } },
  }))
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string>()
  const date = data.contract?.exam?.date

  function save() {
    const value = draft.trim()
    if (value && !isCalendarDay(value)) {
      setProblem('Use a real date like 2026-12-20.')
      return
    }
    const result = updateContract(
      data,
      value ? { exam: { date: value } } : { exam: { date: undefined } },
      clock,
      'learner',
    )
    if (result.reason) {
      setProblem(result.reason)
      return
    }
    setData(result.data)
    setProblem(undefined)
  }

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <p style={{ margin: 0 }}>Current exam date: {date ?? 'none'}</p>
      <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.85rem' }}>
        Also kept: {contractSummary(data.contract) || 'nothing else'}
      </p>
      <div style={{ maxWidth: 260 }}>
        <ExamDatePicker value={draft} onChange={setDraft} />
      </div>
      <div>
        <button type="button" className="primary" onClick={save}>
          Save exam date
        </button>
      </div>
      {problem && <p role="alert">{problem}</p>}
    </div>
  )
}

function TakeoverLab() {
  const clock = useMemo(labClock, [])
  const [data, setData] = useState<Subject>(sittingSubject)
  const sitting = activeSitting(data)
  if (sitting) return <SittingLabSurface data={data} setData={setData} clock={clock} />
  return (
    <div aria-label="Simulated desk" style={{ display: 'grid', gap: 8 }}>
      <p style={{ margin: 0 }}>
        Simulated desk: the composer, chat, Library, Bank and Today are open here. A sitting
        replaces all of them.
      </p>
      <div>
        <button
          type="button"
          className="primary"
          onClick={() => setData(startLabSitting(sittingSubject()))}
        >
          Start sitting
        </button>
      </div>
      {data.sitting && <p style={{ margin: 0 }}>Last sitting: {data.sitting.status}</p>}
    </div>
  )
}

const QUESTION_LIMIT: SittingTiming = { mode: 'timed', minutes: 5 }

function QuestionsLab() {
  const clock = useMemo(wallClock, [])
  const [data, setData] = useState<Subject>(() =>
    startLabSitting(sittingSubject(), clock, QUESTION_LIMIT),
  )
  const sitting = activeSitting(data)
  if (sitting) return <SittingLabSurface data={data} setData={setData} clock={clock} />
  const finished = data.sitting
  const results = finished?.results ?? {}
  const answered = Object.values(results).filter((result) => result.answered).length
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <p style={{ margin: 0 }}>Sitting {finished?.status ?? 'could not start'}.</p>
      {finished && (
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.85rem' }}>
          {answered} of {finished.itemIds.length} answered.
        </p>
      )}
      <div>
        <button
          type="button"
          className="outline"
          onClick={() => setData(startLabSitting(sittingSubject(), clock, QUESTION_LIMIT))}
        >
          Start another sitting
        </button>
      </div>
    </div>
  )
}

const gateRows: readonly { kind: SittingHelpKind; label: string }[] = [
  { kind: 'hint', label: 'Hint' },
  { kind: 'walkthrough', label: 'Walkthrough' },
  { kind: 'visual', label: 'Visual help' },
  { kind: 'chat', label: 'Chat' },
  { kind: 'bank-edit', label: 'Bank edit' },
  { kind: 'teacher-check', label: 'Teacher check' },
  { kind: 'evidence', label: 'Evidence' },
  { kind: 'review', label: 'Review' },
]

function GatesLab() {
  const [data] = useState<Subject>(() => startLabSitting(sittingSubject()))
  const [looked, setLooked] = useState<Record<string, string>>({})
  const [settings, setSettings] = useState(false)
  const entries = data.bank ?? []

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <ul aria-label="Help paths" style={{ display: 'grid', gap: 4, margin: 0, paddingLeft: 18 }}>
        {gateRows.map(({ kind, label }) => {
          const permission = sittingAllows(data, kind)
          return (
            <li key={kind}>
              <span>{label}</span>{' '}
              <small style={{ color: 'var(--muted)' }}>
                {permission.allowed ? 'Allowed' : permission.refusal}
              </small>
            </li>
          )
        })}
      </ul>
      <ul aria-label="Bank lookups" style={{ display: 'grid', gap: 6, margin: 0, paddingLeft: 18 }}>
        {entries.map((entry) => {
          const permission = sittingAllows(data, 'lookup', { entryId: entry.id })
          return (
            <li key={entry.id}>
              <span>{entry.title}</span>{' '}
              <button
                type="button"
                className="outline"
                aria-label={`Look up ${entry.title}`}
                onClick={() =>
                  setLooked((current) => ({
                    ...current,
                    [entry.id]: permission.allowed
                      ? entry.body
                      : (permission.refusal ?? 'Not available during a sitting.'),
                  }))
                }
              >
                Look up
              </button>
              {looked[entry.id] && <p style={{ margin: '4px 0 0' }}>{looked[entry.id]}</p>}
            </li>
          )
        })}
      </ul>
      <div>
        <button type="button" className="outline" onClick={() => setSettings(true)}>
          Open Settings
        </button>
      </div>
      {settings && (
        <Modal title="Subject settings" close={() => setSettings(false)}>
          <p>Settings still opens during a sitting. This panel is simulated for the lab.</p>
          <button type="button" onClick={() => setSettings(false)}>
            Close
          </button>
        </Modal>
      )}
    </div>
  )
}

function BoundaryLab() {
  const clock = useMemo(labClock, [])
  const [data, setData] = useState<Subject>(() => startLabSitting(sittingSubject()))
  const [broken, setBroken] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const sitting = activeSitting(data)

  function abandonNow() {
    setData(abandonSitting(data, clock).data)
    setConfirming(false)
    setBroken(false)
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.9rem' }}>
        <input
          type="checkbox"
          checked={broken}
          onChange={(event) => setBroken(event.target.checked)}
        />
        <span>Simulate a sitting surface failure</span>
      </label>
      {sitting ? (
        broken ? (
          <div
            role="alert"
            style={{ display: 'grid', gap: 8, padding: '8px 10px', borderLeft: '2px solid var(--clay)' }}
          >
            <strong>The sitting couldn’t open. Your work is kept in this window.</strong>
            <p style={{ margin: 0 }}>
              The questions failed to render, so they are unavailable. Abandoning keeps your saved
              work.
            </p>
            <div>
              <button type="button" className="primary" onClick={() => setConfirming(true)}>
                Abandon
              </button>
            </div>
          </div>
        ) : (
          <SittingLabSurface data={data} setData={setData} clock={clock} />
        )
      ) : (
        <p style={{ margin: 0 }}>Sitting abandoned. Your work is kept.</p>
      )}
      {confirming && (
        <Modal title="Abandon the sitting?" close={() => setConfirming(false)}>
          <p>This sitting will be marked incomplete. Your work is kept.</p>
          <div className="study-line">
            <button type="button" onClick={() => setConfirming(false)}>
              Keep working
            </button>
            <button type="button" className="primary" onClick={abandonNow}>
              Abandon sitting
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function mixedDuringSitting(source: Subject): MixedSet | undefined {
  const [first] = checkpointIds(source)
  if (!first) return undefined
  const started = startSitting(source, labClock(), { itemIds: [first] })
  if (!started.sitting) return undefined
  return buildMixedSet(started.data, { size: 8, minTopics: 3, seed: 7, day: LAB_DAY, dayOf })
}

function MixedLab() {
  const [source] = useState(mixedSubject)
  const [size, setSize] = useState(8)
  const [built, setBuilt] = useState<MixedSet>()
  const [pretend, setPretend] = useState(false)
  const topics = useMemo(() => {
    const map = new Map<string, string | undefined>()
    for (const item of subjectItems(source)) map.set(item.id, item.topic)
    return map
  }, [source])
  const during = pretend ? mixedDuringSitting(source) : undefined
  const hidden = (built?.items ?? []).map((item) => topics.get(item.id))
  const neighbours = hidden.filter((topic, index) => index > 0 && topic === hidden[index - 1])

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>Set size</span>
          <select
            aria-label="Set size"
            value={size}
            onChange={(event) => {
              setSize(Number(event.target.value))
              setBuilt(undefined)
            }}
          >
            {[6, 7, 8, 9, 10].map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="primary"
          onClick={() =>
            setBuilt(buildMixedSet(source, { size, minTopics: 3, seed: 7, day: LAB_DAY, dayOf }))
          }
        >
          Build mixed set
        </button>
      </div>
      {built?.reason && <p role="alert">{built.reason}</p>}
      {built && !built.reason && (
        <>
          <p style={{ margin: 0 }}>{built.items.length} items from at least three topics.</p>
          <ol aria-label="Mixed set items" style={{ display: 'grid', gap: 4, margin: 0, paddingLeft: 18 }}>
            {built.items.map((item) => (
              <li key={item.id} data-topic={topics.get(item.id) ?? 'none'}>
                <span>{item.stem}</span>{' '}
                <small style={{ color: 'var(--muted)' }}>
                  topic shown for the lab only: {topics.get(item.id) ?? 'none'}
                </small>
              </li>
            ))}
          </ol>
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.85rem' }}>
            Neighbouring items share a topic: {neighbours.length ? neighbours.join(', ') : 'none'}.
          </p>
        </>
      )}
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.9rem' }}>
        <input
          type="checkbox"
          checked={pretend}
          onChange={(event) => setPretend(event.target.checked)}
        />
        <span>Pretend a sitting is in progress</span>
      </label>
      {during && (
        <p role="status" style={{ margin: 0 }}>
          {during.reason ?? `${during.items.length} items would be built.`}
        </p>
      )}
    </div>
  )
}

function LabDesk({
  message,
  action,
  onAction,
}: {
  message: string
  action: string
  onAction: () => void
}) {
  return (
    <div aria-label="Simulated desk" style={{ display: 'grid', gap: 8 }}>
      <p style={{ margin: 0 }}>{message}</p>
      <div>
        <button type="button" className="outline" onClick={onAction}>
          {action}
        </button>
      </div>
    </div>
  )
}

function SetupLab() {
  const clock = useMemo(wallClock, [])
  const [data, setData] = useState<Subject>(sittingSubject)
  const [closed, setClosed] = useState(false)
  const sitting = activeSitting(data)
  if (sitting) return <SittingLabSurface data={data} setData={setData} clock={clock} />
  if (closed) {
    const status = data.sitting?.status
    return (
      <LabDesk
        message={
          status && status !== 'active'
            ? `Simulated desk: last sitting ${status}.`
            : 'Simulated desk: sitting setup closed.'
        }
        action="Open sitting setup"
        onAction={() => setClosed(false)}
      />
    )
  }
  return <SittingSetup data={data} edit={setData} close={() => setClosed(true)} />
}

/** A finished sitting with one flagged miss and one correct answer, so all review stages have content. */
function reviewSubject(): Subject {
  const clock = labClock()
  const base = sittingSubject()
  const ids = checkpointIds(base)
  const started = startSitting(base, clock, { itemIds: ids })
  if (!started.sitting) return base
  let data = started.data
  const [first, second] = ids
  if (first) {
    data = answerSitting(data, first, '7', clock.now).data
    data = flagSitting(data, first, true, clock.now).data
  }
  if (second) data = answerSitting(data, second, '3', clock.now).data
  return submitSitting(data, clock, dayOf).data
}

function ReviewLab() {
  const [data, setData] = useState<Subject>(reviewSubject)
  const [closed, setClosed] = useState(false)
  if (closed) {
    return (
      <LabDesk
        message="Simulated desk: sitting review closed."
        action="Open sitting review"
        onAction={() => setClosed(false)}
      />
    )
  }
  return <SittingReview data={data} edit={setData} close={() => setClosed(true)} />
}

function PracticeLab() {
  const [data, setData] = useState<Subject>(mixedSubject)
  const [closed, setClosed] = useState(false)
  if (closed) {
    return (
      <LabDesk
        message="Simulated desk: mixed practice closed."
        action="Open mixed practice"
        onAction={() => setClosed(false)}
      />
    )
  }
  return <MixedPractice data={data} edit={setData} close={() => setClosed(true)} />
}

function LabBody({ mode }: { mode: VisualCheckLab['mode'] }) {
  switch (mode) {
    case 'contract':
      return <ContractLab />
    case 'takeover':
      return <TakeoverLab />
    case 'questions':
      return <QuestionsLab />
    case 'gates':
      return <GatesLab />
    case 'boundary':
      return <BoundaryLab />
    case 'mixed':
      return <MixedLab />
    case 'setup':
      return <SetupLab />
    case 'review':
      return <ReviewLab />
    case 'practice':
      return <PracticeLab />
    case 'exam-read':
      return <ExamReadLab />
    case 'exam-mark':
      return <ExamMarkLab />
    default:
      return null
  }
}

export function VisualSittingLab({ lab }: { lab: VisualCheckLab }) {
  if (lab.kind !== 'sitting') return null
  return (
    <section
      className="visual-sitting-lab"
      aria-label="Sitting lab"
      data-lab-mode={lab.mode}
      style={{ display: 'grid', gap: 10, padding: '10px 12px', border: '1px dashed var(--border)', borderRadius: 7 }}
    >
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 }}>
        <span
          style={{
            padding: '1px 8px',
            border: '1px solid var(--ochre)',
            borderRadius: 999,
            color: 'var(--ochre)',
            fontSize: '0.74rem',
            whiteSpace: 'nowrap',
          }}
        >
          Simulation
        </span>
        <strong>{titles[lab.mode]}</strong>
      </header>
      <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.8rem' }}>
        Sample questions only. No live calls.
      </p>
      <LabBody mode={lab.mode} />
    </section>
  )
}
