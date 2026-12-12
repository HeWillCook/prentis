import type { ReactNode } from 'react'
import { Illustration, Leader } from './Illustration'
import { currentTrace, type StepperState } from '../teaching-tools'
import { figureParts, partLabel, parts, type FigurePart } from './figureReferences'

type Props = {
  trace: StepperState
  selected?: FigurePart
  onPick(part: FigurePart): void
  text?: boolean
  disabled?: boolean
  identity?: string
  controls?: ReactNode
}

const leaders = {
  queue: { x: 74, y: 52, line: 'H114L141 76' },
  'wait-list': { x: 444, y: 52, line: 'H395L360 77' },
  signal: { x: 74, y: 246, line: 'H117L152 223' },
  worker: { x: 446, y: 246, line: 'H400L364 223' },
}

function Drawing({ live }: { live: ReturnType<typeof currentTrace> }) {
  return <>
    <g className="guides" strokeWidth=".8" fill="none">
      <path strokeDasharray="5 4" d="M90 148H430M260 6V297M106 12V288M413 12V288"/>
      <circle cx="260" cy="151" r="136" strokeDasharray="3 4"/>
      <path d="M99 23h14m-7-7v14M406 23h14m-7-7v14M99 280h14m-7-7v14M406 280h14m-7-7v14M249 148h22"/>
    </g>
    <g stroke="var(--pen)" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
      <g data-wash="" fill="var(--paint-violet)">
        <path d="m113 79 68-36 65 32v24l-68 37-65-33Z"/>
        <path fill="var(--paint-lilac)" d="m113 79 68-36 65 32-68 37Z"/>
        <path fill="#7860bf" d="m126 79 55-29 52 25-55 29Z"/>
        <path fill="#b29dea" d="m137 85 44-23 40 19-43 23Z"/>
        <path fill="none" d="M181 50v12m-3 50v24m-60-50 54 27m-54-22 54 27m-54-22 54 27" strokeWidth="1"/>
        <path fill="var(--paint-paper)" d="m199 108 23-12v8l-23 12Z"/>
      </g>
      {live.item && <g data-wash="" fill="var(--paint-clay)">
        <path d="M149 52l31-17 32 16v32l-32 17-31-16Z"/>
        <path fill="#ffddaa" d="m149 52 31-17 32 16-32 17Z"/>
        <path fill="#ef885e" d="M180 68l32-17v32l-32 17Z"/>
        <path fill="#fff3c8" d="m160 46 9-5 32 16v12l-9 5V62Z"/>
        <path d="m154 74 11 6m-11-2 8 4" strokeWidth="1.2"/>
      </g>}
      <g data-wash="" transform="rotate(10 331 81)">
        <rect x="292" y="33" width="83" height="102" rx="7" fill="#4cad93"/>
        <rect x="289" y="29" width="83" height="102" rx="7" fill="var(--paint-mint)"/>
        <path d="M299 39h63v68l-14 14h-49Z" fill="var(--paint-paper)"/>
        <path d="m348 121 1-13 13-1" fill="#b5e6d8"/>
        <path d="M311 44V32h11a9 9 0 0 1 18 0h10v12Z" fill="#ffcb64"/>
        <circle cx="331" cy="31" r="3" fill="var(--paint-paper)"/>
        {[55, 73, 91].map(y => <path key={y} strokeWidth="1.2" fill="none" d={'M306 '+y+'h9v9h-9Zm15 5h33'}/>)}
        {live.registered && <path d="m306 58 5 5 7-11m4 5h26" fill="none" strokeWidth="3"/>}
      </g>
      <path d="M210 218h85" stroke="currentColor" strokeDasharray="4 5" strokeWidth="1.3"/>
      <g data-wash="" fill="var(--paint-gold)">
        <circle cx="176" cy="179" r="9" fill="#ef8a51"/>
        <circle cx="176" cy="248" r="11" fill="#ea8549"/>
        <path d="M132 243q-1-5 8-13c9-8 1-47 36-47s27 39 36 47q9 8 8 13Z"/>
        <rect x="130" y="241" width="92" height="8" rx="4" fill="#ffe1a0"/>
        <path d="M182 186c27 15 9 40 25 54h11q-13-11-13-24-4-26-23-30" fill="#f09a47" strokeWidth="1"/>
        <path d="M154 214q1-15 13-20" fill="none" stroke="#fff3c8" strokeWidth="5"/>
        <path d="m145 234 53 0m-43 10h28" strokeWidth="1"/>
      </g>
      {live.listeners !== null && <path d="M132 213q-6-13 4-24m-14 29q-9-24 7-37m91 32q6-13-4-24m14 29q9-24-7-37" stroke="currentColor" fill="none"/>}
      {live.delivered && <path d="M239 218h47l-8-6m8 6-8 6" fill="none" stroke="currentColor" strokeWidth="3"/>}
      <g data-wash="" fill="var(--paint-mint)">
        <path d="M319 256v17h-15v6h26v-23m20 0v17h14v6h-25v-23" fill="#a995ea"/>
        <rect x="307" y="217" width="53" height="47" rx="10"/>
        <path d="M305 229q-17 1-17 20h10q0-10 9-10m55-10q17 1 17 20h-10q0-10-9-10" fill="var(--paint-lilac)"/>
        <path d="M321 238h25v14h-25Z" fill="var(--paint-paper)"/>
        <path d="M326 243h14m-14 4h9M334 187v-17"/>
        <circle cx="334" cy="169" r="5" fill={live.delivered ? 'var(--paint-gold)' : '#ff9974'}/>
        <rect x="289" y="194" width="90" height="21" rx="6" fill="var(--paint-clay)"/>
        <rect x="295" y="181" width="78" height="48" rx="15" fill="#66bda7"/>
        <rect x="295" y="178" width="74" height="47" rx="14" fill="#a2ecd3"/>
        <rect x="302" y="189" width="60" height="26" rx="12" fill="#193b79"/>
        {live.blocked ? <path stroke="white" fill="none" d="M314 201q5 7 10 0m16 0q5 7 10 0"/> :
          <g fill="var(--paint-paper)" stroke="none"><rect x="317" y="196" width="6" height="12" rx="3"/><rect x="342" y="196" width="6" height="12" rx="3"/></g>}
      </g>
    </g>
  </>
}

export function TraceFigure({ trace, selected, onPick, text, disabled, controls, identity = 'first-trace:worker-timeline' }: Props) {
  const live = currentTrace(trace)
  const values = {
    queue: live.item ? '1 item' : 'Empty',
    'wait-list': live.registered ? 'Worker' : 'Empty',
    signal: live.listeners === null ? 'Not sent' : live.delivered ? 'Delivered' : trace.buffered ? 'Buffered' : 'Missed',
    worker: live.skipped ? 'Skipped wait' : live.blocked ? 'Asleep' : live.delivered ? 'Notified' : 'Running',
  }
  const notes = {
    queue: live.item ? 'One item is waiting in the queue.' : 'There’s no item in the queue.',
    'wait-list': live.registered ? 'The worker is registered now.' : 'No worker is registered right now.',
    signal: live.listeners === null ? 'No signal has been sent yet.' : 'Signal at this step · ' + values.signal,
    worker: 'Worker at this step · ' + values.worker,
  }

  const labels = <div className="values" role="status">
    {figureParts.map(part => <button key={part} data-part={part} disabled={disabled}
      aria-label={partLabel(part) + ', ' + values[part]} aria-pressed={part === selected}
      onClick={() => onPick(part)}><span><b>{parts[part].letter}</b> {parts[part].name}</span>
      <strong>{values[part]}</strong></button>)}
  </div>
  if (text) return <div className="trace-text">{labels}
    {controls}
    {selected && <p>{notes[selected]}</p>}
  </div>
  return <div className="trace-figure">
    <Illustration identity={identity} controls={controls} viewBox="0 0 520 300" labels={labels}
      label={'Step ' + trace.cursor + ' · ' + figureParts.map(part => parts[part].name + ' ' + values[part]).join(', ')}
      note={selected ? notes[selected] : 'The queue holds work. The wait list holds names.'}>
      <Drawing live={live} />
      {figureParts.map(part => <Leader key={part} {...leaders[part]}
        letter={parts[part].letter} selected={selected === part} />)}
    </Illustration>
  </div>
}
