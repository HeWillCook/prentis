import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Files,
  GraduationCap,
  List,
  ListTree,
  Map,
  PanelLeft,
  Pause,
  Play,
  Route,
  Upload,
} from 'lucide-react'
import { guidance, mainThread, overviewOf, pathLevels, slipLedgerOf, subjectHistory, type PathLevel, type SavedItem, type TodayPlan, type WatchForDraft } from '../app'
import { Overview, type DraftOffer } from './Overview'
import { useMaterialSearch } from './useMaterialSearch'
import {
  type StoredMaterial,
  type StudioPort,
  blankWork,
  type Proposal,
  type Reference,
  type Subject,
  type Work,
} from '../contracts'
import { ActivityBadge, FileBadge, folderLabel, formatFileSize } from './FileBadge'
import type { BankActions } from './BankView'
import { PracticeMode } from './Practice'
import { MathBench, MathText } from './MathBench'
import { PathConnector } from './PathConnector'
import { DraftingPrint } from './DraftingPrint'
import { Modal } from './StudySetup'
import { SurfaceBoundary } from './SurfaceBoundary'
import { usePreference } from './usePreference'

// A whole Artifacts section, the bank, arrives only when the learner opens its tab. Its
// SourceChip and CSS move with it.
const BankView = lazy(() => import('./BankView').then((module) => ({ default: module.BankView })))
const FileViewer = lazy(() => import('./FileViewer').then((module) => ({ default: module.FileViewer })))
const MistakeLedger = lazy(() => import('./MistakeLedger').then((module) => ({ default: module.MistakeLedger })))

const levelNames: Record<PathLevel, string> = {
  'not checked': 'Not checked',
  'with help': 'With help',
  reviewed: 'Reviewed by teacher',
  independent: 'Independent',
  parked: 'Parked',
  // Still independent; the label names the delayed claim, not a different level.
  retained: 'Independent again after 7 days',
}

const pages = [
  ['Progress', Route],
  ['Learn', GraduationCap],
  ['Topics', ListTree],
  ['Artifacts', Files],
] as const
export type Page = (typeof pages)[number][0]

export function SubjectNav({
  data,
  page,
  go,
  children,
  disabled,
}: {
  data: Subject
  page: Page
  go: (page: Page) => void
  children?: React.ReactNode
  disabled: boolean
}) {
  const [mode, resize] = usePreference('subjectNav', ['expanded', 'collapsed'])
  const collapsed = mode === 'collapsed'
  return (
    <nav aria-label="Subject" className={collapsed ? 'folded' : ''}>
      <div className="nav-title">
        <button
          className="icon"
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
          onClick={() => resize(collapsed ? 'expanded' : 'collapsed')}
        >
          <PanelLeft />
        </button>
        <span>Subject</span>
      </div>
      <div className="subject" title={data.name}>
        <BookOpen />
        <span>{data.name}</span>
      </div>
      {pages.map(([name, Icon]) => (
        <button
          key={name}
          disabled={disabled}
          onClick={() => go(name)}
          title={name}
          aria-label={name}
          aria-current={name === page ? 'page' : undefined}
          className={page === name ? 'thread-link key' : 'thread-link'}
        >
          <Icon />
          <span>{name}</span>
        </button>
      ))}
      {children}
    </nav>
  )
}

export function ProposalView({
  plan,
  start,
  revise,
  disabled,
}: {
  plan: Proposal
  start: () => void
  revise: () => void
  disabled: boolean
}) {
  return (
    <section className="proposal">
      <small>Proposed path</small>
      <h2>
        <MathText>{plan.outcome}</MathText>
      </h2>
      <ol>
        {plan.steps.map((s, i) => (
          <li key={i} className={i + 1 === plan.next ? 'suggested' : ''}>
            <MathText>{s.topic}</MathText> <small data-time>{s.minutes} min</small>
          </li>
        ))}
      </ol>
      <strong>
        <MathText>{plan.steps[plan.next - 1]!.task}</MathText>
      </strong>
      <p>
        <MathText>{plan.reason}</MathText>
      </p>
      <div className="study-line">
        <button className="primary" onClick={start} disabled={disabled}>
          Start this step <ArrowRight />
        </button>
        <button disabled={disabled} onClick={revise}>
          Suggest a change
        </button>
      </div>
    </section>
  )
}

type Props = {
  port: StudioPort
  data: Subject
  page: Page
  topic?: string
  pick: (id?: string) => void
  go: (p: Page) => void
  ask: (text: string) => void
  open: (item: SavedItem) => void
  calibrate: () => void
  edit: (patch: Partial<Subject>) => void
  openParked: (parkId: string) => void
  withdrawDispute?: (disputeId: string) => void
  showProfile?: () => void
  focus?: { kind: 'ledger' | 'watch'; nonce: number }
  keepDraft?: (draft: WatchForDraft) => void
  draftOffer?: DraftOffer
  /** Opens the Practice card from the Progress due line. */
  openReview?: () => void
  /** Today's derived plan, so Progress can name its lead in one line and start it. */
  today?: TodayPlan
  startToday?: () => void
  todayLoadFailed?: boolean
  retryToday?: () => void
  materials: (r: Reference | null) => void
  start: () => void
  viewingFile?: StoredMaterial
  onViewFile?: (file?: StoredMaterial) => void
  onOpenDocument?: (file: StoredMaterial) => void
  bank?: BankActions
}
export function SubjectViews({
  port,
  data,
  page,
  topic,
  pick,
  go,
  ask,
  open,
  materials,
  start,
  calibrate,
  edit,
  openParked,
  withdrawDispute,
  showProfile,
  focus,
  keepDraft,
  draftOffer,
  openReview,
  today,
  startToday,
  todayLoadFailed,
  retryToday,
  viewingFile,
  onViewFile,
  onOpenDocument,
  bank,
}: Props) {
  const [view, setView] = usePreference('pathView', ['map', 'list'])
  const [section, setSection] = useState<'Created in Prentis' | 'Uploads' | 'Bank'>('Created in Prentis')
  const [search, query] = useState('')
  const [localFile, setLocalFile] = useState<StoredMaterial>()
  const activeFile = viewingFile ?? localFile
  const setActiveFile = (f?: StoredMaterial) => {
    setLocalFile(f)
    onViewFile?.(f)
  }
  const { steps, next, pending } = guidance(data)
  const levels = pathLevels(data, Date.now())
  const currentKey = useRef<HTMLLIElement>(null)
  useEffect(() => {
    const key = currentKey.current
    const map = key?.parentElement
    if (key && map && view === 'map')
      map.scrollLeft = key.offsetLeft - (map.clientWidth - key.offsetWidth) / 2
  }, [view, page, topic, next?.id])
  const topics = subjectHistory(data)
  const detail = topics.find((t) => t.id === topic)
  const items = (detail ? [detail] : topics).flatMap((t) => t.items)
  const plan = mainThread(data).entries[pending]?.plan
  const matches = (s: string) => s.toLowerCase().includes(search.trim().toLowerCase())
  const created = items.filter(
    (i) => i.entry.tool && matches(i.entry.tool.title + ' ' + i.topic + ' ' + i.entry.tool.kind),
  )
  const result = useMaterialSearch(port, data.id, data.sources, section === 'Uploads' ? search : '')
  const files = result.files.filter(
    (f) => !detail || items.some((i) => i.entry.refs.some((r) => r.id === f.id)),
  )
  const sectionList = (
    <section className="guide-library">
      <div className="path-title">
        <div className="tabs">
          {(['Created in Prentis', 'Uploads'] as const).map((name) => (
            <button key={name} aria-pressed={section === name} onClick={() => setSection(name)}>
              {name}
            </button>
          ))}
          {bank && (
            <button aria-pressed={section === 'Bank'} onClick={() => setSection('Bank')}>
              Bank{bank.entries.length ? ' · ' + bank.entries.length : ''}
            </button>
          )}
        </div>
        {section !== 'Bank' && (
          <button onClick={() => materials(null)}>
            <Upload /> Add files
          </button>
        )}
      </div>
      {section === 'Bank' && bank ? (
        <SurfaceBoundary close={() => setSection('Created in Prentis')}>
          <Suspense fallback={<p className="viewer-loading" role="status">Opening bank…</p>}>
            <BankView {...bank} />
          </Suspense>
        </SurfaceBoundary>
      ) : (
        <>
          <input
            type="search"
            placeholder="Search materials"
            aria-label="Search artifacts"
            maxLength={300}
            value={search}
            onChange={(e) => query(e.target.value)}
          />
          {result.status && <small role="status">{result.status}</small>}
          {section === 'Uploads' ? (
            files.length ? (
              <div className="artifact-compact-list">
                {files.map((f) => (
                  <button
                    key={f.id}
                    className="artifact-row compact"
                    title={f.disk ? f.name + ' · ' + f.disk.path : f.name}
                    onClick={() => {
                      if (f.disk && port.folder?.readFile) {
                        setActiveFile(f)
                      } else {
                        materials({ id: f.id, page: result.hits?.get(f.id) ?? 0 })
                      }
                    }}
                  >
                    <FileBadge name={f.name} compact />
                    <span className="artifact-row-text">
                      <span className="artifact-row-name">{f.name}</span>
                      <small>
                        {f.disk ? formatFileSize(f.disk.size) + ' · ' + folderLabel(f.disk.path) : 'Saved text'}
                      </small>
                    </span>
                    <ChevronRight />
                  </button>
                ))}
              </div>
            ) : (
              <p>{search ? 'No matching files.' : 'No uploads here yet.'}</p>
            )
          ) : created.length ? (
            <div className="artifact-compact-list">
              {created
                .toSorted(
                  (a, b) =>
                    Number(b.threadId === data.active) - Number(a.threadId === data.active) || b.index - a.index,
                )
                .map((item) => (
                  <button className="artifact-row compact" key={item.key} onClick={() => open(item)}>
                    <ActivityBadge kind={item.entry.tool!.kind} />
                    <span className="artifact-row-text">
                      <span className="artifact-row-name">
                        <MathText>{item.entry.tool!.title}</MathText>
                      </span>
                      <small>
                        <MathText>{item.topic}</MathText> ·{' '}
                        {item.entry.origin === 'agent'
                          ? 'Teacher'
                          : item.entry.origin === 'folder'
                            ? 'Subject folder'
                            : 'Prentis'}{' '}
                        · {item.entry.tool!.kind}
                      </small>
                    </span>
                    <ChevronRight />
                  </button>
                ))}
            </div>
          ) : (
            <p>{search ? 'No matching activities.' : 'Activities your teacher makes will appear here.'}</p>
          )}
        </>
      )}
    </section>
  )
  if (activeFile && (page === 'Artifacts' || detail)) {
    return (
      <section className="study-view course-view viewer-view" key={page + ':file:' + activeFile.id}>
        <SurfaceBoundary close={() => setActiveFile(undefined)}>
          <Suspense fallback={<p className="viewer-loading" role="status">Opening file…</p>}>
            <FileViewer
              subjectId={data.id}
              port={port}
              file={activeFile}
              backLabel={detail ? detail.name : 'Artifacts'}
              close={() => setActiveFile(undefined)}
              ask={(q) => {
                setActiveFile(undefined)
                ask(q)
              }}
            />
          </Suspense>
        </SurfaceBoundary>
        {onOpenDocument && (
          <div style={{ padding: '8px 16px' }}>
            <button
              className="primary"
              onClick={() => {
                onOpenDocument(activeFile)
                setActiveFile(undefined)
                go('Learn')
              }}
            >
              Open on workspace
            </button>
          </div>
        )}
      </section>
    )
  }
  return (
    <section className="study-view course-view" key={page + topic}>
      <div className="course-body">
        {detail ? (
          <>
            <button className="back-link" onClick={() => pick()}>
              <ArrowLeft /> {page}
            </button>
            <div className="course-intro">
              <h1>
                <MathText>{detail.name}</MathText>
              </h1>
              <p>
                <MathText>{steps.find((s) => s.id === detail.id)?.task ?? ''}</MathText>
              </p>
            </div>
            {sectionList}
            <section className="topic-section">
              <h2>History</h2>
              {!items.length && <p>No work here yet.</p>}
              {items.map((item) => (
                <details className="history-record" key={item.key}>
                  <summary>
                    <MathText>{item.entry.question || item.entry.tool?.title || 'Introduction'}</MathText>
                  </summary>
                  <p>
                    <MathText>{item.entry.text}</MathText>
                  </p>
                  {item.draft && <p>Unsent draft · {item.draft}</p>}
                  {Object.entries(item.entry.work.responses ?? {}).map(([step, response]) =>
                    Number(step) !== item.entry.work.index && response.input ? (
                      <p key={step}>
                        Step {Number(step) + 1} · {response.input}
                      </p>
                    ) : null,
                  )}
                  {item.entry.work.input && <p>Your reasoning · {item.entry.work.input}</p>}
                  {item.entry.tool && <button onClick={() => open(item)}>Review activity</button>}
                </details>
              ))}
            </section>
          </>
        ) : page === 'Topics' ? (
          <>
            <div className="course-intro">
              <h1>Topics</h1>
              <p>Review a topic without leaving your place in Learn.</p>
            </div>
            {!steps.length && !items.some((i) => i.entry.tool || i.entry.question) && (
              <p>Topics will appear as you plan and practice.</p>
            )}
            <ol className="topic-index">
              {topics
                .filter(
                  (t) =>
                    !t.id.startsWith('thread-') ||
                    t.items.some((i) => i.entry.tool || i.entry.question || i.draft),
                )
                .toSorted((a, b) => a.name.localeCompare(b.name))
                .map((t) => (
                  <li key={t.id}>
                    <button className="topic-link" onClick={() => pick(t.id)}>
                      <span className="topic-name">
                        <MathText>{t.name}</MathText>
                      </span>
                      <small>
                        {t.items.length === 1
                          ? '1 entry'
                          : t.items.length
                            ? t.items.length + ' entries'
                            : 'Not started'}
                      </small>
                      <ChevronRight />
                    </button>
                  </li>
                ))}
            </ol>
          </>
        ) : page === 'Artifacts' ? (
          <>
            <div className="course-intro">
              <h1>Artifacts</h1>
              <p>{data.name}</p>
            </div>
            {sectionList}
          </>
        ) : (
          <>
            <div className="course-intro">
              <DraftingPrint />
              <h1>{data.name}</h1>
              {(data.goal || !overviewOf(data)) && (
                <p>
                  <MathText>{data.goal || 'Set a goal with your teacher.'}</MathText>
                </p>
              )}
            </div>
            {plan ? (
              <>
                <ProposalView
                  plan={plan}
                  start={start}
                  disabled={false}
                  revise={() => ask('I’d like to change ')}
                />
                {/* /errors still lands on the ledger while a plan waits for its answer. */}
                {focus?.kind === 'ledger' && (
                  <SurfaceBoundary close={() => go('Progress')}>
                    <Suspense fallback={null}>
                      <MistakeLedger ledger={slipLedgerOf(data)} steps={steps} />
                    </Suspense>
                  </SurfaceBoundary>
                )}
              </>
            ) : (
              <Overview
                data={data}
                edit={edit}
                go={go}
                openParked={openParked}
                withdrawDispute={withdrawDispute}
                ask={ask}
                showProfile={showProfile}
                focus={focus}
                keepDraft={keepDraft}
                draftOffer={draftOffer}
                openReview={openReview}
                today={today}
                startToday={startToday}
                todayLoadFailed={todayLoadFailed}
                retryToday={retryToday}
              />
            )}
            {!!steps.length && !data.calibrating && (
              <>
                <div className="path-title">
                  <h2>Learning path</h2>
                  <div className="tabs">
                    {(['map', 'list'] as const).map((v) => (
                      <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>
                        {v === 'map' ? (
                          <>
                            <Map /> Map
                          </>
                        ) : (
                          <>
                            <List /> List
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
                <ol className={'course-path path-' + view}>
                  {steps.map((s, index) => {
                    const current = next === s
                    const topicEntries = topics.find((t) => t.id === s.id)?.items ?? []
                    const old = topicEntries.findLast((i) => i.entry.tool)
                    const level = levels.get(s.id) ?? 'not checked'
                    const practiced = level !== 'not checked'
                    return (
                      <li key={s.id} ref={current ? currentKey : null} data-current={current} data-practiced={practiced}>
                        {view === 'map' && index < steps.length - 1 && <PathConnector />}
                        {current && <span className="up-next">Up next</span>}
                        <button
                          aria-label={'Learn: ' + s.topic}
                          className={'key path-key' + (current ? ' hot' : practiced ? ' past' : '')}
                          onClick={() =>
                            current
                              ? go('Learn')
                              : old
                                ? open(old)
                                : ask(
                                    'Can we work on ' +
                                      s.task +
                                      ' next? Adjust our path and give me a first activity.',
                                  )
                          }
                        >
                          {current ? <Play /> : level === 'parked' ? <Pause /> : level === 'independent' || level === 'retained' ? <Check /> : <BookOpen />}
                        </button>
                        <button className="path-topic" onClick={() => pick(s.id)}>
                          <span className="topic-name">
                            <MathText>{s.topic}</MathText>
                            <ChevronRight />
                          </span>
                          <span className="topic-status">
                            {current ? (
                              <>
                                Up next · {levelNames[level]}
                                <span data-time> · {s.minutes} min</span>
                              </>
                            ) : (
                              levelNames[level]
                            )}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ol>
                {data.journey ? (
                  <button
                    className="suggestion"
                    onClick={() => ask('Let’s revisit our plan. I want to change ')}
                  >
                    Revisit the plan
                  </button>
                ) : (
                  <button
                    className="suggestion"
                    disabled={mainThread(data).entries.length >= 500}
                    onClick={calibrate}
                  >
                    Plan with my teacher
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </section>
  )
}

export function ReviewItem({
  subjectId,
  item,
  close,
  reuse,
}: {
  subjectId: string
  item: SavedItem
  close: () => void
  reuse?: () => void
}) {
  const [work, change] = useState<Work>(blankWork)
  return (
    <Modal title="Review activity" close={close}>
      <small>Practice copy · your saved work stays in Learn.</small>
      <PracticeMode />
      <MathBench
        review
        identity={'review:' + subjectId + ':' + item.key}
        tool={item.entry.tool!}
        work={work}
        change={(patch) => change({ ...work, ...patch })}
      />
      {reuse && (
        <button className="outline" onClick={reuse}>
          Use in Learn
        </button>
      )}
    </Modal>
  )
}
