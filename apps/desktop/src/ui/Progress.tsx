import { PathConnector } from './PathConnector'
import { SubjectPrint } from './SubjectPrint'
import { Library } from './Artifacts'
import { Activity, ArrowRight, BellRing, CalendarDays, Check, ChevronRight, List, ListTree, Map, Play, Radio } from 'lucide-react'
import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import { usePreference } from './usePreference'
import { SkillTrail, TrailLink } from './SkillTrail'
import { courseOverview, summarize, type Course, type Topic, type StudyCalendar } from '../app'
import { dateLabel, type CourseProps } from './courseNavigation'
import { TopicPage } from './TopicPage'
import { SurfaceBoundary } from './SurfaceBoundary'
import './course.css'

// The export sheet opens from one button; its form and print layout load on that click.
const ExportTask = lazy(() => import('./ExportTask').then((module) => ({ default: module.ExportTask })))

export const calendar: StudyCalendar = {
  dayOf: time => new Date(time).setHours(0, 0, 0, 0),
  addDays(time, days) {
    const date = new Date(time)
    return date.setDate(date.getDate() + days)
  },
}
export function ProgressLink({ draft, go }: Pick<CourseProps, 'draft' | 'go'>) {
  const { progress } = summarize(draft, Date.now(), calendar)
  return <TrailLink progress={progress} onClick={() => go('progress')} />
}

function workCount({ work, artifacts }: Topic) {
  return [
    work.length && (work.length === 1 ? '1 attempt' : work.length + ' attempts'),
    artifacts.length && (artifacts.length === 1 ? '1 artifact' : artifacts.length + ' artifacts'),
  ].filter(Boolean).join(' · ')
}

function TopicStatus({ topic }: { topic: Topic }) {
  const { result } = topic
  const label = result.freshCheck ? 'Review needed' : result.level === 'independent' ? 'Independent'
    : result.level === 'with help' ? 'With help' : topic.started ? 'In progress' : 'Not started'
  return <span className="topic-status" data-state={label}>{label}</span>
}

function NextMove({ course, now, go }: { course: Course; now: number; go: CourseProps['go'] }) {
  const { next, progress, interrupted } = course
  const isExport = next.exercise.route === 'export'
  const recall = progress.recallAfter
  const prompt = interrupted ? 'Your answer is saved. Retry feedback on the timeline.'
    : progress.freshCheck ? next.work.length ? 'Practice the event order before a fresh check.' : 'Try a fresh check of your reasoning.'
    : isExport && !next.work.length && recall && recall > now
      ? 'For Recall, try it unaided after ' + new Date(recall).toLocaleString(undefined,
        { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '.'
    : next.work.length ? 'Revisit your work and try a different event order.' : next.objective
  const label = next.started ? 'Resume' : 'Start'
  return <section className="next-move" aria-label="Next step">
    <Activity />
    <div>
      <h2>{next.title}</h2>
      <p>{prompt}</p>
    </div>
    <button className="primary" onClick={() => go(next.exercise.route)}>
      {label} {isExport ? 'photo export' : 'timeline'} <ArrowRight />
    </button>
  </section>
}

type PathView = 'map' | 'list'

function LearningPath({ course, go, view, setView }: {
  course: Course; go: CourseProps['go']; view: PathView; setView(view: PathView): void
}) {
  return <>
    <div className="path-title">
      <h2>Learning path</h2>
      <div className="tabs" role="group" aria-label="Path view">
        <button aria-pressed={view === 'map'} onClick={() => setView('map')}><Map />Map</button>
        <button aria-pressed={view === 'list'} onClick={() => setView('list')}><List />List</button>
      </div>
    </div>
    <ol className={'course-path path-' + view} aria-label="Learning path">
      {course.topics.map((item, index) => {
        const current = item.id === course.next.id
        const independent = !item.result.freshCheck && item.result.level === 'independent'
        const Icon = current ? Play : independent ? Check : item.exercise.route === 'wake' ? BellRing : Radio
        const style = current ? 'hot' : independent ? 'past' : ''
        return <li key={item.id} data-current={current} data-practiced={!!item.work.length}>
          {view === 'map' && index < course.topics.length - 1 &&
            <PathConnector />}
          {current && <span className="up-next">Up next</span>}
          <button className={'key path-key ' + style} aria-label={'Learn: ' + item.title}
            aria-current={current ? 'step' : undefined} title={'Learn: ' + item.title}
            onClick={() => go(item.exercise.route)}><Icon /></button>
          <button className="path-topic" aria-label={'Open topic: ' + item.title}
            title="Open topic history and artifacts" aria-describedby={'state-' + item.id}
            onClick={() => go('progress', { from: 'progress', topic: item.id })}>
            <span className="topic-name">{item.title}<ChevronRight /></span>
            <span id={'state-' + item.id}><TopicStatus topic={item} /></span>
          </button>
        </li>
      })}
    </ol>
  </>
}

export function Progress({ draft, edit, go, library, page = { from: 'progress' } }: CourseProps) {
  const [view, setView] = usePreference('pathView', ['map', 'list'])
  const heading = useRef<HTMLHeadingElement>(null)
  const now = Date.now()
  const course = courseOverview(draft, now, calendar)
  const { progress, review, context, topics, practiced } = course
  const { corrections, challenge } = draft
  const last = challenge.attempts.at(-1)
  const topic = topics.find(item => item.id === page.topic)
  const index = page.from === 'index'
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true })
    if (heading.current) heading.current.closest('main')!.scrollTop = 0
  }, [page.from, page.topic, draft.view])
  if (draft.view === 'export')
    return (
      <SurfaceBoundary close={() => go('progress')}>
        <Suspense fallback={<p className="viewer-loading" role="status">Opening export…</p>}>
          <ExportTask
            challenge={challenge}
            timelineFirst={draft.timelineFirst}
            chat={draft.exportChat}
            update={(exportChat) => edit({ exportChat })}
            create={library?.create}
            progress={progress}
            setTimelineFirst={(timelineFirst) => edit({ timelineFirst })}
            corrected={!!last && !!corrections[last.checkpoint.attemptId]}
            gap={context.gaps.length > 0}
            onChange={(challenge) => edit({ challenge })}
            onProgress={() => go('progress')}
          />
        </Suspense>
      </SurfaceBoundary>
    )

  if (page.from === 'artifacts' && library) return <Library draft={draft} {...library} topics={() => go('index')} />
  const revisit = review && (calendar.dayOf(review.at) <= calendar.dayOf(now)
    ? 'Review today' : 'Review ' + dateLabel(review.at))
  return <main className="study-view course-view">
    {(topic || index) && <div className="pane-head">
      <h1 tabIndex={-1} ref={heading}>{topic?.title ?? 'Topics'}</h1>
      <small>Operating Systems</small>
    </div>}
    <div className="course-body">
      {topic ? <TopicPage key={topic.id} draft={draft} go={go} edit={edit} page={page} topic={topic} library={library}
        reason={progress.latest?.task === topic.exercise.id ? review?.reason : undefined} /> : index ? <>
        <div className="path-title">
          <h2><ListTree />All topics</h2>
          <span>{practiced} of {topics.length} topics practiced</span>
        </div>
        <ol className="topic-index" aria-label="All topics">
          {topics.toSorted((a, b) => a.title.localeCompare(b.title)).map(item => <li key={item.id}>
            <button className="topic-link" aria-label={'Open topic: ' + item.title} aria-describedby={'state-' + item.id}
              onClick={() => go('index', { from: 'index', topic: item.id })}>
              <span className="topic-name">{item.title}</span>
              <span id={'state-' + item.id} className="topic-state"><TopicStatus topic={item} /></span>
              <small>{item.exercise.title}</small>
              <small className="work-count">{workCount(item)}</small>
              <ChevronRight />
            </button>
          </li>)}
        </ol>
      </> : <>
        <div className="course-intro">
          <SubjectPrint />
          <h1 tabIndex={-1} ref={heading}>Operating Systems</h1>
          <p>{practiced} of {topics.length} topics practiced</p>
        </div>
        <LearningPath course={course} go={go} view={view} setView={setView} />
        <NextMove course={course} now={now} go={go} />
        <SkillTrail progress={progress} />
        {revisit && <div className="review-date"><CalendarDays />{revisit}<span>{review?.reason}</span></div>}
      </>}
    </div>
  </main>
}
