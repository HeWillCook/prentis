import { TeacherHelp } from './TeacherHelp'
import type { LibraryActions } from './courseNavigation'
import { ArrowRight, Check, Image, Plus, X } from 'lucide-react'
import { checkExport, exportReasons, moveExport, type Course } from '../app'
import type { Draft } from '../contracts'
import { OpenDrawing, StudyPanes } from './StudyPanes'
import { useWorkbenchView } from './useWorkbenchView'
import { ExportFigure } from './ArtifactFigures'
import { EventOrder } from './EventOrder'
import { TrailLink } from './SkillTrail'

export function ExportTask({ challenge, timelineFirst, setTimelineFirst, gap, corrected, onChange, onProgress, progress, chat, update, create }: {
  chat: Draft['exportChat']
  update(chat: NonNullable<Draft['exportChat']>): void
  create?: LibraryActions['create']
  progress: Course['progress']
  challenge: Draft['challenge']
  timelineFirst: boolean
  setTimelineFirst(value: boolean): void
  gap: boolean
  corrected: boolean
  onChange(challenge: Draft['challenge']): void
  onProgress(): void
}) {
  const view = useWorkbenchView()
  const { order, reason, attempts } = challenge
  const editing = !attempts.length || !!challenge.editing
  const last = attempts.at(-1)
  const intro = <section className="brief">
    <ExportFigure />
    <h2>{gap ? 'Can a notification slip past the panel?' : 'Can you stall the progress panel?'}</h2>
    <p>The editor sets a permanent flag, then sends one event to current subscribers.
      The panel skips waiting if it sees the flag. Duplicate updates are safe.</p>
  </section>
  const timeline = <section>
    <h3>Plan A · Check twice</h3>
    <p>Move the events to make the panel wait forever.</p>
    <EventOrder order={order} editing={editing} move={(index, direction) => onChange(moveExport(challenge, index, direction))} />
  </section>
  return <StudyPanes className="export-session" view={view} chat={
    <aside className="export-teacher" hidden={!view.showChat}>
      <div className="pane-head"><h1>Event subscriptions</h1></div>
      <TeacherHelp activity="photo-export" chat={chat} update={update} create={create} />
      <OpenDrawing view={view} />
      {create && <button className="ask-local" onClick={() => create({ activity: 'photo-export' })}><Plus />Create artifact</button>}
    </aside>}>
    {view.showBench && <section className="study-view">
      <div className="pane-head"><h2><Image /> Photo export</h2>
        <label className="timeline-toggle"><input type="checkbox" checked={timelineFirst} onChange={event => setTimelineFirst(event.target.checked)} />Timeline first</label>
        {view.narrow && <button className="icon" ref={view.backToChat} aria-label="Back to chat"
          onClick={() => view.changePane(false)}><X /></button>}
      </div>
      <div className="reading">
        {timelineFirst ? <>{timeline}{intro}</> : <>{intro}{timeline}</>}
        <fieldset disabled={!editing}>
          <legend>Plan B · Why does this work?</legend>
          <div className="plan-order"><strong>Subscribe first</strong><ArrowRight />Check flag<ArrowRight />Wait if needed</div>
          {Object.values(exportReasons).map(option => <label key={option}>
            <input type="radio" name="reason" checked={reason === option} onChange={() => onChange({ ...challenge, reason: option })} />
            {option}
          </label>)}
        </fieldset>
        {editing ? <div className="actions">
          <small>Checks this order and explanation locally.</small>
          <button className="primary" disabled={!reason} onClick={() => {
            onChange({ ...challenge, editing: false, attempts: [...attempts, checkExport(challenge, Date.now())] })
          }}><Check /> Check my work</button>
        </div> : last && <section role="status">
          <h3>{last.correct ? 'Failing order verified' : 'The panel still finishes'}</h3>
          {corrected ? <p>Interpretation set aside. Check this reasoning again.</p> :
            <><p>{last.assessment?.rationale}</p><p>{last.assessment?.nextPrompt}</p></>}
          <button className="outline" onClick={() => onChange({ ...challenge, editing: true })}>Practice again</button>
          <TrailLink progress={progress} onClick={onProgress} />
        </section>}
      </div>
    </section>}
  </StudyPanes>
}
