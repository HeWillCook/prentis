import { newSubject, searchBank } from '../app'
import { bankEntry, type Subject } from '../contracts'
import { FadedExample } from './FadedExample'
import { ReaderClips } from './ReaderClips'
import { ReaderSelection } from './ReaderSelection'
import { useExampleState } from './exampleState'

export type StudyLabMode =
  | 'fade'
  | 'reader'
  | 'cards'
  | 'margin'

const SOURCE_ID = 'study-source-sampling'
const SOURCE_NAME = 'Sampling notes.md'
const SOURCE_PAGE = 2
const SEED_TIME = 1_763_000_000_000

const fadedSteps = [
  {
    how: 'Write the standard error formula: SE = s / √n.',
    why: 'The sample mean varies less when the sample is larger.',
  },
  {
    how: 'Substitute s = 12 and n = 36: SE = 12 / √36.',
    why: 'Put each value where the formula names it.',
  },
  {
    how: 'Evaluate √36 = 6, then divide: SE = 12 / 6 = 2.',
    why: 'Simplify the denominator before dividing.',
  },
] as const

const readerText =
  'The sample mean adds the observations and divides by how many there are. ' +
  'Its standard error measures how much the sample mean varies from sample to sample. ' +
  'To estimate it, divide the sample standard deviation s by the square root of the sample size n. ' +
  'Quadrupling the sample size halves the standard error.'

function sampleStudy(mode: StudyLabMode): Subject {
  const base = newSubject('study-lab', 'Sampling')
  const entries = [
    bankEntry.parse({
      id: 'study-bank-se',
      kind: 'formula',
      title: 'Standard error of the mean',
      body: 'For a sample of size n, the standard error is s / √n.',
      topic: 'Sampling',
      source: { kind: 'upload', label: SOURCE_NAME, uploadId: SOURCE_ID, page: SOURCE_PAGE },
      status: 'confirmed',
      by: 'learner',
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    }),
    bankEntry.parse({
      id: 'study-bank-precision',
      kind: 'definition',
      title: 'Precision and sample size',
      body: 'Quadrupling the sample size makes √n twice as large, so the standard error halves.',
      topic: 'Sampling',
      source: { kind: 'upload', label: SOURCE_NAME, uploadId: SOURCE_ID, page: SOURCE_PAGE },
      status: 'confirmed',
      by: 'learner',
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    }),
  ]
  const clips: NonNullable<Subject['clips']> = [
    {
      id: 'study-clip-highlight',
      sourceId: SOURCE_ID,
      page: SOURCE_PAGE,
      text: 'The sample mean adds the observations and divides by how many there are.',
      kind: 'highlight',
      createdAt: SEED_TIME,
    },
    {
      id: 'study-clip-card',
      sourceId: SOURCE_ID,
      page: SOURCE_PAGE,
      text: 'Standard error: how much the sample mean varies from sample to sample.',
      kind: 'highlight',
      createdAt: SEED_TIME + 1,
    },
    {
      id: 'study-clip-quote',
      sourceId: SOURCE_ID,
      page: SOURCE_PAGE,
      text: 'Quadrupling the sample size halves the standard error.',
      kind: 'highlight',
      createdAt: SEED_TIME + 2,
    },
  ]
  return {
    ...base,
    topics: ['Sampling', 'Standard error'],
    sources: [{ id: SOURCE_ID, name: SOURCE_NAME, count: 3, gaps: 0 }],
    contract: {
      essay: { frame: 'Claim · Evidence · Explanation', citationStyle: 'Course author–date' },
      updatedAt: SEED_TIME,
    },
    bank: entries,
    clips: mode === 'margin' ? clips.map((clip, index) => ({ ...clip, topic: index === 0 ? 'Sampling' : 'Standard error' })) : clips,
  }
}

function BankResults({ data }: { data: Subject }) {
  const entries = data.bank ?? []
  return (
    <section
      aria-label="Bank results"
      style={{ display: 'grid', gap: 6, padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 7 }}
    >
      <strong>Bank results</strong>
      {entries.length ? (
        <ul aria-label="Bank entries" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
          {entries.map((entry) => (
            <li key={entry.id} data-bank-entry-id={entry.id}>
              <strong>{entry.title}</strong> <small>{entry.status === 'unverified' ? 'Suggested' : 'Kept'}</small>
              <p style={{ margin: '2px 0 0' }}>{entry.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p style={{ margin: 0 }}>No bank entries yet.</p>
      )}
    </section>
  )
}

function ReaderLab() {
  const [data, edit] = useExampleState('data', () => sampleStudy('reader'))
  const [asked, setAsked] = useExampleState('asked', () => '')
  const matches = asked
    ? searchBank(data.bank ?? [], asked, { subject: data, limit: 3 }).map((match) => match.entry)
    : []
  return (
    <>
      <article
        aria-label={`${SOURCE_NAME} · page ${SOURCE_PAGE}`}
        style={{ display: 'grid', gap: 8, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 7 }}
      >
        <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 }}>
          <strong>{SOURCE_NAME}</strong>
          <small style={{ color: 'var(--muted)' }}>Page {SOURCE_PAGE}</small>
        </header>
        <ReaderSelection
          data={data}
          edit={edit}
          sourceId={SOURCE_ID}
          page={SOURCE_PAGE}
          onAsk={setAsked}
        >
          <p style={{ margin: 0, lineHeight: 1.55 }}>{readerText}</p>
        </ReaderSelection>
      </article>
      {asked && (
        <section
          aria-label="Local answer"
          style={{ display: 'grid', gap: 6, padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 7 }}
        >
          <p role="status" style={{ margin: 0 }}>
            Local only · no teacher request
          </p>
          <p style={{ margin: 0 }}>Selected: “{asked}”</p>
          {matches.length ? (
            <ul aria-label="Matching bank entries" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
              {matches.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.title}</strong>
                  <p style={{ margin: '2px 0 0' }}>{entry.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p style={{ margin: 0 }}>No matching bank entry.</p>
          )}
        </section>
      )}
      <BankResults data={data} />
    </>
  )
}

function ClipsLab({ mode }: { mode: 'cards' | 'margin' }) {
  const [data, edit] = useExampleState('data', () => sampleStudy(mode))
  return <ReaderClips data={data} edit={edit} />
}

function LabBody({ mode }: { mode: StudyLabMode }) {
  if (mode === 'fade') return <FadedExample steps={fadedSteps} />
  if (mode === 'reader') return <ReaderLab />
  return <ClipsLab mode={mode} />
}

export function VisualStudyLab({ mode }: { mode: StudyLabMode }) {
  return (
    <section
      className="visual-study-lab"
      aria-label="Study lab"
      data-lab-mode={mode}
      style={{ display: 'grid', gap: 10 }}
    >
      <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.8rem' }}>
        Simulation · synthetic source and local exercise only · no live calls.
      </p>
      <LabBody key={mode} mode={mode} />
    </section>
  )
}
