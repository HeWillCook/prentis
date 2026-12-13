import { TeacherHelp } from './TeacherHelp'
import { ChevronLeft, ChevronRight, Copy, RotateCcw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { TimelineArtifact } from '../contracts'
import { currentTrace, tools, type StepperState } from '../teaching-tools'
import { ExportFigure } from './ArtifactFigures'
import { TraceFigure } from './TraceFigure'
import type { FigurePart } from './figureReferences'
import { EventOrder } from './EventOrder'

export type ReplaySource = Pick<TimelineArtifact, 'order' | 'buffered' | 'activityId'> & { name: string; id?: string }

export function newArtifact(activityId: TimelineArtifact['activityId'], { order, buffered }: Pick<StepperState, 'order' | 'buffered'>): TimelineArtifact {
  return { id: crypto.randomUUID(), at: Date.now(), activityId, order: [...order], buffered, version: 1 }
}

export function Replay({ source, save, close }: {
  source: ReplaySource
  save(value: TimelineArtifact): void
  close(): void
}) {
  const [selected, select] = useState<FigurePart>()
  const identity = 'replay:' + source.activityId + ':' + (source.id ?? source.name)
  const worker = source.activityId === 'first-trace'
  const [trace, setTrace] = useState<StepperState>(() => tools.stepper.initial({
    order: source.order, buffered: source.buffered, goal: worker ? 'predict' : 'break',
  }))
  const { order, cursor, buffered } = trace
  const live = currentTrace(trace)
  const finished = cursor === order.length
  const outcome = worker ? live.blocked ? 'Worker asleep' : live.skipped ? 'Wait skipped' : 'Worker notified'
    : live.blocked ? 'Panel stalled' : 'Panel finished'
  const [saved, setSaved] = useState<string>()
  const signature = JSON.stringify([order, buffered])
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      const field = event.target instanceof Element && event.target.closest('input, textarea, select, dialog')
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !field) close()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [close])
  const playback = <div className="playback">
    <button className="icon" aria-label="Reset replay" onClick={() => setTrace(tools.stepper.reduce(trace, { type: 'reset' }))}><RotateCcw /></button>
    <button className="icon" aria-label="Previous step" disabled={!cursor}
      onClick={() => setTrace(tools.stepper.reduce(trace, { type: 'back' }))}><ChevronLeft /></button>
    <span aria-live="polite">Step {cursor} of {order.length}</span>
    <button className="icon" aria-label="Next step" disabled={finished}
      onClick={() => setTrace(tools.stepper.reduce(trace, { type: 'step' }))}><ChevronRight /></button>
    <strong role="status">{finished ? outcome : ''}</strong>
  </div>
  return <section className="replay-panel" aria-label="Practice copy">
    <div className="replay-head">
      <h2>{source.name}</h2>
      <button className="icon" aria-label="Close replay" autoFocus onClick={close}><X /></button>
    </div>
    <small>Practice copy · Save changes to keep them. Your answer stays intact.</small>
    {worker ? <div className="drawing-sheet">
      <TraceFigure identity={identity} trace={trace} controls={playback} selected={selected} onPick={select} />
    </div> : <ExportFigure identity={identity} trace={trace} controls={playback} />}
    <EventOrder order={order} worker={worker} editing cursor={cursor}
      move={(index, direction) => setTrace(tools.stepper.reduce(trace, { type: 'move', index, direction }))} />
    <div className="actions">
      {worker && <label><input type="checkbox" checked={buffered}
        onChange={() => setTrace({ ...trace, cursor: 0, buffered: !buffered })} /> Save signals for future waiters</label>}
      <button className="primary" disabled={saved === signature} onClick={() => {
        save(newArtifact(source.activityId, trace))
        setSaved(signature)
      }}><Copy />{saved === signature ? 'Copy added to artifacts' : 'Save a copy'}</button>
    </div>
    <TeacherHelp activity={source.activityId} artifact={{ id: 'replay', version: 1, at: 0, activityId: source.activityId, order, buffered }} />
  </section>
}
