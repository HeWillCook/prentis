import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  List,
  ListTree,
  Map,
  Pause,
  Play,
  Upload,
} from 'lucide-react'
import {
  guidance,
  mainThread,
  overviewOf,
  pathLevels,
  slipLedgerOf,
  subjectHistory,
  type PathLevel,
  type SavedItem,
  type TodayPlan,
  type WatchForDraft,
} from '../app'
import { Overview, type DraftOffer } from './Overview'
import { useMaterialSearch } from './useMaterialSearch'
import type { BankActions } from './BankView'
import type { Reference, StoredMaterial, StudioPort, Subject } from '../contracts'
import { ActivityBadge, FileBadge, folderLabel, formatFileSize } from './FileBadge'
import { MathText } from './MathText'
import { PathConnector } from './PathConnector'
import { DraftingPrint } from './DraftingPrint'
import { SurfaceBoundary } from './SurfaceBoundary'
import { ProposalView } from './SubjectViews'
import type { Page } from './SubjectViews'
import { usePreference } from './usePreference'
import './course.css'

const BankView = lazy(() => import('./BankView').then((module) => ({ default: module.BankView })))
const FileViewer = lazy(() => import('./FileViewer').then((module) => ({ default: module.FileViewer })))
const MistakeLedger = lazy(() => import('./MistakeLedger').then((module) => ({ default: module.MistakeLedger })))

const levelNames: Record<PathLevel, string> = {
  'not checked': 'Not checked',
  'with help': 'With help',
  reviewed: 'Reviewed by teacher',
  independent: 'Independent',
  parked: 'Parked',
  retained: 'Independent again after 7 days',
}

type Props = {
  port: StudioPort
  data: Subject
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
  openExam?: (mode: 'mix' | 'sit' | 'blind') => void
  openReview?: () => void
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

export function SubjectProgress({
  port,
  data,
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
  openExam,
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
    if (key && map && view === 'map') map.scrollLeft = key.offsetLeft - (map.clientWidth - key.offsetWidth) / 2
  }, [view, topic, next?.id])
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
            <BankView {...bank} subject={data} />
          </Suspense>
        </SurfaceBoundary>
      ) : (
        <>
          <input
            type="search"
            placeholder="Search materials"
            aria-label="Search materials"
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

  if (activeFile && detail) {
    return (
      <section className="study-view course-view viewer-view" key={'progress:file:' + activeFile.id}>
        <SurfaceBoundary close={() => setActiveFile(undefined)}>
          <Suspense fallback={<p className="viewer-loading" role="status">Opening file…</p>}>
            <FileViewer
              subjectId={data.id}
              port={port}
              file={activeFile}
              backLabel={detail.name}
              close={() => setActiveFile(undefined)}
              ask={(q) => {
                setActiveFile(undefined)
                ask(q)
              }}
              reader={{ data, edit: (next) => edit(next), onAsk: ask }}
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

  const topicList = topics
    .filter(
      (t) => !t.id.startsWith('thread-') || t.items.some((i) => i.entry.tool || i.entry.question || i.draft),
    )
    .toSorted((a, b) => a.name.localeCompare(b.name))

  return (
    <section className="study-view course-view" key={'progress' + (topic ?? '')}>
      <div className="course-body">
        {detail ? (
          <>
            <button className="back-link" onClick={() => pick()}>
              <ArrowLeft /> Progress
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
            {openExam && (
              <div className="practice-actions" role="group" aria-label="Exam practice">
                <button onClick={() => openExam('mix')}>Mixed practice</button>
                <button onClick={() => openExam('sit')}>Exam sitting</button>
                {data.sitting?.status === 'submitted' && (
                  <button onClick={() => openExam('blind')}>Blind review</button>
                )}
              </div>
            )}
            {plan ? (
              <>
                <ProposalView
                  plan={plan}
                  start={start}
                  disabled={false}
                  revise={() => ask('I’d like to change ')}
                />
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
                          {current ? (
                            <Play />
                          ) : level === 'parked' ? (
                            <Pause />
                          ) : level === 'independent' || level === 'retained' ? (
                            <Check />
                          ) : (
                            <BookOpen />
                          )}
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
            <section className="topic-section progress-topics" aria-labelledby="progress-topics-heading">
              <div className="path-title">
                <h2 id="progress-topics-heading">
                  <ListTree /> Topics
                </h2>
                <span>
                  {steps.filter((s) => (levels.get(s.id) ?? 'not checked') !== 'not checked').length} of{' '}
                  {steps.length} topics practiced
                </span>
              </div>
              {!topicList.length ? (
                <p>Topics will appear as you plan and practice.</p>
              ) : (
                <ol className="topic-index" aria-label="All topics">
                  {topicList.map((t) => (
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
              )}
            </section>
          </>
        )}
      </div>
    </section>
  )
}
