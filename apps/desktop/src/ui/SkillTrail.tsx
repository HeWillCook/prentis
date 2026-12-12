import { useRef, useState } from 'react'
import { ChartNoAxesColumn, Check, ChevronRight, Circle, X } from 'lucide-react'
import type { summarize } from '../app'

type Progress = ReturnType<typeof summarize>['progress']

const milestones = [
  { name: 'Explain', tip: 'Get the outcome and the reason right. Hints are welcome.' },
  { name: 'Solo', tip: 'Explain a correct answer without a hint or a previous reveal.' },
  { name: 'Apply', tip: 'Use the idea independently on a different kind of problem.' },
  { name: 'Recall', tip: 'Solve another task independently at least 24 hours after your first solo solve.' },
]

const levels = { independent: 'Independent', 'with help': 'With help', 'not checked': 'Not checked' } as const

function trailState(progress: Progress) {
  const earned = [progress.level !== 'not checked', progress.level === 'independent', progress.transfer, progress.retention]
  return { earned, label: earned.filter(Boolean).length + ' of ' + milestones.length + ' milestones' }
}

export function TrailLink({ progress, onClick }: { progress: Progress; onClick(): void }) {
  const { label } = trailState(progress)
  return <button className="trail-link" onClick={onClick} aria-label={'View progress: ' + label}>
    <ChartNoAxesColumn />View progress<ChevronRight />
  </button>
}

export function SkillTrail({ progress }: { progress: Progress }) {
  const [selected, setSelected] = useState<number>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  function dismiss() {
    setSelected(undefined)
    trigger.current?.focus()
  }
  const { earned, label } = trailState(progress)
  const detail = selected === undefined ? undefined : milestones[selected]

  return <section className="trail" aria-label="Skill milestones" onKeyDown={event => {
    if (event.key === 'Escape' && selected !== undefined) dismiss()
  }}>
    <div className="skill-summary" aria-live="polite">
      <h3>Synchronization</h3>
      <span>{levels[progress.level]}</span>
      {progress.transfer && <span>Transfer demonstrated</span>}
      {progress.retention && <span>Delayed recall</span>}
      <small>{label}</small>
    </div>
    <div className="skill-checks">
      {milestones.map(({ name }, index) => <button type="button" key={name}
        data-earned={earned[index]} aria-label={name + (earned[index] ? ', earned' : ', not earned')}
        aria-pressed={index === selected} aria-controls="milestone-tip"
        onClick={event => {
          trigger.current = event.currentTarget
          setSelected(selected === index ? undefined : index)
        }}>
        {earned[index] ? <Check /> : <Circle />}{name}
      </button>)}
    </div>
    <div id="milestone-tip" aria-live="polite">
      {detail && selected !== undefined && <div className="trail-tip">
        <span><strong>{detail.name}</strong> · {detail.tip}</span>
        <button className="icon" aria-label="Close milestone details" onClick={dismiss}><X /></button>
      </div>}
    </div>
  </section>
}
