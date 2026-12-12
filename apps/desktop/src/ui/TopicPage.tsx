import { ArrowLeft, ChevronRight, FolderOpen, History, ListChecks, Play, Plus, RotateCcw, Upload } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { libraryEntries, type Topic } from '../app'
import { ArtifactDetail, ArtifactRows, useArtifactSelection } from './Artifacts'
import { TeacherHelp, ManualReview } from './TeacherHelp'
import type { Draft } from '../contracts'
import { Replay, type ReplaySource } from './Replay'
import { dateLabel, type CourseProps, type CoursePage } from './courseNavigation'

function attemptSource(topic: Topic, number: number): ReplaySource {
  const { order, buffered } = topic.work[number - 1]!.checkpoint.stateDelta
  return { activityId: topic.exercise.id, name: topic.exercise.title + ' · Attempt ' + number, order, buffered }
}

export function TopicPage({ draft, go, edit, page, topic, reason, library }: CourseProps & {
  topic: Topic; page: CoursePage; reason?: string
}) {
  const [source, setSource] = useState<ReplaySource>()
  const [reviewing, setReviewing] = useState(false)
  const { selected, open, close } = useArtifactSelection()
  const trigger = useRef<HTMLButtonElement>(null)
  function replay(value: ReplaySource, button: HTMLButtonElement) {
    trigger.current = button
    setSource(value)
  }
  useLayoutEffect(() => {
    if (!source && !reviewing) trigger.current?.focus()
  }, [source, reviewing])
  const { exercise, work, artifacts } = topic
  const items = libraryEntries({ subjectId: draft.subjectId, artifacts }).reverse()
  const action = topic.started ? 'Resume' : 'Start'
  return <>
    {source && <Replay source={source} close={() => setSource(undefined)}
      save={artifact => edit({ artifacts: [...(draft.artifacts ?? []), artifact] })} />}
    {reviewing && <ManualReview activity={exercise.id} close={() => setReviewing(false)} />}
    {selected && library && <ArtifactDetail entry={selected} close={close} {...library} />}
    <div hidden={!!source || reviewing || !!selected}>
      <div className="topic-tools">
        <button className="back-link" onClick={() => go(page.from)}><ArrowLeft />
          Back to {page.from === 'index' ? 'topics' : 'progress'}
        </button>
        <button className="outline" onClick={event => { trigger.current = event.currentTarget; setReviewing(true) }}>
          <RotateCcw />Start review
        </button>
      </div>
      <section className="topic-section">
        <h2><ListChecks />Exercises</h2>
        <div className="topic-exercise">
          <div><strong>{exercise.title}</strong><p>{topic.objective}</p></div>
          <div className="exercise-actions">
            {work.at(-1)?.assessment && <button className="outline"
              onClick={event => replay(attemptSource(topic, work.length), event.currentTarget)}>
              <Play />Replay last attempt
            </button>}
            <button className="primary" onClick={() => go(exercise.route)}>
              {action} {exercise.route === 'wake' ? 'timeline' : 'photo export'}
            </button>
          </div>
        </div>
        <TeacherHelp activity={exercise.id} />
      </section>
      <section className="topic-section">
        <div className="topic-tools"><h2><FolderOpen />Artifacts</h2>
          <div className="exercise-actions">
            <button className="outline" onClick={() => library?.create({ activity: exercise.id, upload: true })}><Upload />Upload</button>
            <button className="outline" onClick={() => library?.create({ activity: exercise.id })}><Plus />Create artifact</button>
          </div>
        </div>
        {!artifacts.length && <p className="empty-artifacts">No saved artifacts for this topic yet.</p>}
        {['Created in Manywise', 'Uploads'].map(label => {
          const grouped = items.filter(item => (item.origin === 'upload') === (label === 'Uploads'))
          return grouped.length > 0 && <div className="artifact-group" key={label}>
            <h3>{label}</h3><ArtifactRows items={grouped} open={open} />
          </div>
        })}
      </section>
      <AnswerHistory attempts={work} corrections={draft.corrections} edit={edit} support={topic.result.support}
        reason={reason} topic={topic} replay={replay} />
    </div>
  </>
}

function AnswerHistory({ attempts, corrections, edit, support, reason, replay, topic }: {
  attempts: Draft['lesson']['submissions']
  corrections: Draft['corrections']
  edit: CourseProps['edit']
  topic: Topic
  replay(source: ReplaySource, button: HTMLButtonElement): void
  support: string[]
  reason?: string
}) {
  const [open, setOpen] = useState(false)
  return <div className="progress-history">
    <button aria-expanded={open} aria-controls="attempt-list" onClick={() => setOpen(!open)}>
      <History /><span>Answer history</span>
      <small>{attempts.length} {attempts.length === 1 ? 'attempt' : 'attempts'}</small><ChevronRight />
    </button>
    <div id="attempt-list" hidden={!open}>
      {open && <>
        {reason && <p>{reason}</p>}
        {!attempts.length && <p>No answers submitted. Questions and exploration don’t count.</p>}
        {attempts.toReversed().map(({ checkpoint, at, correct, assessment }, index) => {
          const { attemptId, hintsUsed, solutionSeen, response } = checkpoint
          const correction = corrections[attemptId]
          const gap = assessment?.finding === 'inspect-wait-list'
          const number = attempts.length - index
          return <article key={attemptId}>
            <strong>{checkpoint.activityId === 'first-trace' ? 'Missed wake-ups' : 'Photo export'} · {dateLabel(at)}</strong>
            <small>{support.includes(attemptId) ? 'Supports current level' : correct ? 'Correct outcome' : 'Outcome did not match'}
              {hintsUsed > 0 && ' · Timeline hint'}{solutionSeen && ' · Prior exposure'}</small>
            <p>{response.prediction === null ? '' : response.prediction ? 'Step ' + response.marker + ' · ' : 'Stays asleep · '}
              {response.choice} {response.explanation}</p>
            {assessment ? <>
              <p>{correction ? 'Interpretation set aside. Check this reasoning again.' : assessment.rationale}</p>
              <button className="outline" onClick={event => replay(attemptSource(topic, number), event.currentTarget)}>
                <Play />Replay attempt {number}
              </button>
              {correction ? <button className="outline" onClick={() => {
                const next = { ...corrections }
                delete next[attemptId]
                edit({ corrections: next })
              }}>Undo correction</button> : <button className="outline" onClick={() =>
                edit({ corrections: { ...corrections, [attemptId]: gap ? 'dismiss' : 'unclear' } })}>
                {gap ? 'Dismiss possible gap' : checkpoint.activityId === 'photo-export' ? 'Recheck explanation' : 'Mark reasoning uncertain'}
              </button>}
            </> : <small>Waiting for feedback</small>}
          </article>
        })}
      </>}
    </div>
  </div>
}
