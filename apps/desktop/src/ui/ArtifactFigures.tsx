import { useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { currentTrace, type StepperState } from '../teaching-tools'
import { Illustration } from './Illustration'

// Keep arbitrary-length text in HTML. One sheet has room for four numbered nodes.
export function DiagramFigure({ id, title, body }: { id: string; title: string; body: string }) {
  return <SequenceFigure id={id} title={title} steps={body.split('\n').filter(line => line.trim())} />
}

export function SequenceFigure({ id, title, steps, highlight, selected, select }: { selected?:number;select?:(node?:number)=>void;highlight?: number; id: string; title: string; steps: ReactNode[] }) {
  const [first, setFirst] = useState(() => 4 * Math.floor(((highlight ?? selected ?? 1) - 1) / 4))
  useEffect(() => {
    if (highlight) setFirst(4 * Math.floor((highlight - 1) / 4))
  }, [highlight])
  const visible = steps.slice(first, first + 4)
  const more = first + visible.length < steps.length
  const controls = steps.length > 4 && <>
    <button className="outline" disabled={!first} onClick={() => setFirst(first - 4)}><ArrowLeft />Previous</button>
    <button className="outline" disabled={!more} onClick={() => setFirst(first + 4)}>Next<ArrowRight /></button>
  </>
  return <div className="drawing-sheet">
    <Illustration identity={'diagram:' + id + ':' + first} label={title + ' · ' + steps.length + ' steps'}
      viewBox={'0 0 ' + visible.length * 114 + ' 92'} controls={controls}>
      {visible.map((_, i) => <g key={first + i} transform={'translate(' + (i * 114 + 57) + ' 43)'}>
        {i > 0 && <path d="M-76 0h36l-8-6m8 6-8 6" fill="none" stroke="currentColor" strokeWidth="2" />}
        <g data-wash="" stroke="var(--pen)" strokeWidth="2" strokeLinejoin="round">
          <path d="M-36-20 0-34 36-20V21L0 35-36 21Z" fill="var(--paint-paper)"/>
          <path d="M-36-20 0-34 36-20V12L0 26-36 12Z" fill={['var(--paint-mint)', 'var(--paint-clay)', 'var(--paint-lilac)', 'var(--paint-gold)'][i]} />
          <path d="M0 26v9m-28-51 28-11 28 11" fill="none" strokeWidth="1"/>
        </g>
        <text y="7" textAnchor="middle" fontFamily="Menlo, monospace" style={{ fontSize: 'calc(20px * var(--access-type, 1))' }} fill="var(--pen)">{first + i + 1}</text>
      </g>)}
    </Illustration>
    <ol className="diagram-steps" start={first + 1}>
      {visible.map((step, i) => {
        const node = first + i + 1
        return <li key={node} tabIndex={node === highlight ? -1 : undefined} className={node === highlight ? 'teacher-point' : undefined}>
          {select ? <button className="node-choice" aria-pressed={selected === node}
            onClick={() => select(selected === node ? undefined : node)}>{step}</button> : step}
        </li>
      })}
    </ol>
  </div>
}

export function ExportFigure({ trace, controls, identity = 'photo-export:overview' }: {
  trace?: StepperState; controls?: ReactNode; identity?: string
}) {
  const live = trace && currentTrace(trace)
  const caption = live ? [
    live.item ? 'Flag set' : 'Flag unset',
    live.listeners === null ? 'Event not published' : 'Event published',
    live.registered ? 'Panel subscribed' : live.delivered ? 'Panel notified' : live.skipped ? 'Wait skipped' : 'Panel not subscribed',
  ] : ['Photo editor', 'Completion flag', 'Progress panel']
  return <div className="drawing-sheet export-figure">
    <Illustration identity={identity} controls={controls} viewBox="0 0 500 132" label={caption.join(' · ')}
      labels={<div className="export-labels">{caption.map(label => <span key={label}>{label}</span>)}</div>}>
      <path d="M20 66H480M83 9V123M250 9V123M417 9V123" stroke="currentColor" opacity=".6" strokeDasharray="5 4"/>
      <g stroke="var(--pen)" strokeWidth="2" strokeLinejoin="round">
        <g data-wash="" transform="rotate(-8 83 66)">
          <rect x="27" y="24" width="110" height="90" rx="5" fill="var(--paint-clay)"/>
          <rect x="32" y="18" width="110" height="90" rx="5" fill="var(--paint-paper)"/>
          <path d="M40 26h94v66H40Z" fill="var(--paint-lilac)"/>
          <circle cx="110" cy="44" r="10" fill="var(--paint-gold)"/>
          <path d="m40 79 30-33 40 46H40Z" fill="var(--paint-mint)"/>
          <path d="m78 92 32-30 24 20v10Z" fill="#56b098"/>
        </g>
        <g data-wash="">
          <ellipse cx="220" cy="110" rx="18" ry="6" fill="var(--paint-violet)"/>
          <rect x="217" y="20" width="6" height="90" rx="3" fill="var(--paint-paper)"/>
          <circle cx="220" cy="19" r="6" fill="var(--paint-gold)"/>
          <path d="M223 30c23-18 47 14 70-2v42c-23 16-47-16-70 2Z" fill={live && !live.item ? 'var(--paint-paper)' : 'var(--paint-clay)'}/>
          <path d="M230 36c18-9 38 14 57 2M230 60c18-9 38 14 57 2" strokeWidth="1" fill="none"/>
        </g>
        <g data-wash="">
          <path d="M404 85h26l5 24h-36Z" fill="var(--paint-lilac)"/>
          <rect x="387" y="108" width="60" height="6" rx="2" fill="var(--paint-violet)"/>
          <rect x="357" y="24" width="120" height="72" rx="8" fill="var(--paint-mint)"/>
          <rect x="364" y="31" width="106" height="53" rx="3" fill="var(--paint-paper)"/>
          <rect x="376" y="52" width="82" height="12" rx="5" fill="var(--paint-lilac)"/>
          <path d="M371 38h6m3 0h4m3 0h4M413 90h8"/>
        </g>
      </g>
    </Illustration>
  </div>
}
