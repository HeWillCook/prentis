import { useEffect, useRef, useState } from 'react'
import {
  accessData, accessTypeScale, addModule, createActivityModule, createReferenceModule,
  ensureWorkspace, loadToday, newSubject, setDeskSplit, todayLeadLabel, type Access, type TodayPlan,
} from '../app'
import { activity } from '../contracts'
import { Choice } from './AccessSettings'
import { TodayCard } from './TodayCard'
import { TiledWorkspace } from './TiledWorkspace'
import { useReadingFocus } from './useReadingFocus'
import type { ExampleLab as VisualCheckLab } from './exampleLab'

function sampleDesk(mode: string) {
  const beat = activity.parse({
    kind:'beat', version:1, title:'Sample means', archetype:'intuition',
    stages:[{id:'one', label:'Mean', blocks:[{kind:'formula', id:'se', title:'Error', latex:'SE = 1.5'}]}],
  })
  let data = addModule(newSubject('demo', 'Statistics'),
    createActivityModule('beat', beat, 1, [], 'local', undefined, 0, {role:'primary'}))
  const titles = mode === 'bar' ? [] : mode === 'limits' ? ['Formula','Example','Notes'] : ['Formula']
  for (const title of titles) data = addModule(data, createReferenceModule(title, {title, sections:[{body:title}]}, 2))
  return data
}

function Desk({mode}: {mode: string}) {
  const [data, setData] = useState(() => sampleDesk(mode))
  const [arrivals, arrive] = useState<string[]>([])
  const ws = ensureWorkspace(data)
  const [focus, select] = useState(ws.modules.at(-1)?.id)
  const [paper, theme] = useState(false)
  useEffect(() => {
    if (!paper) return
    const root = document.documentElement
    const before = root.dataset.theme
    root.dataset.theme = 'light'
    return () => {
      if (before === undefined) delete root.dataset.theme
      else root.dataset.theme = before
    }
  }, [paper])
  return <>
    {mode === 'drag' && <button onClick={() => setData(sampleDesk(mode))}>Reset split</button>}
    {mode === 'limits' && <button onClick={() => setData(setDeskSplit(data, {main: 2}))}>Load odd saved split</button>}
    {mode === 'quiet' && <>
      <button onClick={() => select(focus === 'beat' ? 'Formula' : 'beat')}>Focus the other card</button>
      <button onClick={() => theme(!paper)}>{paper ? 'Restore theme' : 'Paper'}</button>
    </>}
    {mode === 'motion' && ws.modules.length < 4 && <button onClick={() => {
      const title = 'Extra card ' + (ws.modules.length - 1)
      const id = 'extra-' + ws.modules.length
      setData(addModule(data, createReferenceModule(id, {title, sections:[{body:'Another example'}]}, 3)))
      arrive([id])
    }}>Add a card</button>}
    <span hidden data-testid="lab-split">{JSON.stringify(ws.split ?? null)}</span>
    <span hidden data-testid="lab-arrivals">{JSON.stringify(arrivals)}</span>
    <div className="sample-desk">
      <TiledWorkspace modules={ws.modules} focusedId={focus} split={ws.split}
        onSplitChange={split => setData(setDeskSplit(data, split))}
        arrivals={arrivals} onArrivalConsumed={() => arrive([])}
        teacherBusy={false} teacherStage="" emptyState={null}
        renderTile={(mod, {tileRef}) => <article ref={tileRef}
          className={'module-tile' + (focus === mod.id ? ' focused' : '')} data-tile-id={mod.id}>
          <button aria-pressed={focus === mod.id} onClick={() => select(mod.id)}>{mod.title}</button>
          <p>{mod.title === 'Formula' ? 'SE = σ / √n' : 'Sample size 64 · SE 1.5'}</p>
        </article>} />
    </div>
  </>
}

function Today({mode}: {mode: string}) {
  const [days, away] = useState(1)
  const [notice, show] = useState('')
  const [hidden, hide] = useState(false)
  const [failed, fail] = useState(false)
  const [offer, keep] = useState(mode === 'options')
  const [finished, finish] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const [ranking, ready] = useState<Awaited<ReturnType<typeof loadToday>>>()
  useEffect(() => { if (mode === 'timing') void loadToday().then(ready) }, [mode])
  const title = mode === 'line-focus' ? 'Two-sided t-interval' : 'First-order linear equations'
  const plan: TodayPlan = mode === 'timing' ? ranking?.rankToday({
    steps: [], levels: new Map(), parked: [], due: {dueToday: 3, backlog: 3, estimateMinutes: 3},
    interrupted: {title: 'Separable equations', moduleId:'ode', touchedDay: '2026-12-15'},
  }, '2026-12-' + (15+days)) ?? {
    lead: {kind:'continue', title:'Separable equations', reason:'In progress'}, returns:[],
  } : {
    lead: {kind:'step', stepId:'ode', title, reason:'Not checked · midterm in 5 days', task:'Solve', minutes:12},
    due:{dueToday:4, backlog:9, estimateMinutes:3},
    returns:[
      {id:'pi', title:'Prediction intervals', reason:'Practice', returnBy:'2026-12-14'},
      {id:'ci', title:'Confidence intervals', reason:'In progress', moduleId:'ci', leftDay:'2026-12-10'},
    ],
  }
  const start = () => show('Started: ' + todayLeadLabel(plan).replace(/^Start: /, ''))
  const retry = () => fail(false)
  if (mode === 'ending') return <><small>Simulated ending</small>
    {!finished ? <button onClick={() => finish(true)}>Finish the Beat</button> :
      <button onClick={() => show('Reviewing 3 due')}>Review 3 due</button>}
    <button onClick={() => show('Teacher reply received')}>Send a teacher reply</button>
    <button onClick={() => {finish(false); show('What do you want to learn?')}}>Start a new subject</button>
    <p role="status">{notice}</p></>
  return <>
    {mode === 'timing' && <>
      <label>Days away · {days}<input type="range" min="0" max="5"
        value={days} onChange={event => away(Number(event.target.value))} /></label>
      <span className="lab-worked">Last worked Dec 15</span>
      <button onClick={() => show('Reading · Separable equations')}>Re-read the old Beat</button>
      <button onClick={() => {away(4); show('Four days later')}}>Finish the lead</button>
    </>}
    {mode === 'progress' && <section aria-label="Progress">
      <label><input type="checkbox" checked={failed} onChange={() => fail(!failed)} />Simulate ranking failure</label>
      {failed ? <><p>Today couldn't load.</p><button onClick={retry}>Retry</button></> :
        <>{todayLeadLabel(plan)} <button onClick={start}>Start</button></>}
    </section>}
    {hidden ? <button onClick={() => hide(false)}>Show Today</button> :
      <TodayCard plan={plan} variant={['bar','escape','line-focus'].includes(mode) ? 'bar' : 'card'}
        offer={offer ? {text:'Check the units', count:1} : undefined}
        onKeepOffer={() => {keep(false); show('Kept')}} onNever={() => keep(false)} onNotNow={() => keep(false)}
        focusLead={mode === 'full'} failed={failed} retry={retry}
        onLead={start} onReviews={() => show('Review started')}
        onResume={item => show('Resume: ' + item.title)} onDismiss={() => {hide(true); input.current?.focus()}}
        onAsk={() => input.current?.focus()} />}
    {mode === 'bar' && <Desk mode="bar" />}
    <input aria-label="Ask the teacher" placeholder="Sample draft · stays here" ref={input} />
    {notice && <p role="status">{notice}</p>}
  </>
}

export function VisualDeskLab({lab}: {lab: VisualCheckLab}) {
  const root = useRef<HTMLDivElement>(null)
  const [access, set] = useState<Access>({lineFocus:lab.mode === 'keyboard' || (lab.kind === 'today' && lab.mode === 'line-focus')})
  const [contrast, darken] = useState(false)
  useReadingFocus(root, !!access.lineFocus)
  if (!['desk','access','today'].includes(lab.kind)) return null
  const all = lab.mode === 'all'
  const reading = lab.kind === 'access' || ['keyboard','reading','line-focus'].includes(lab.mode)
  return <div ref={root} className="study-room sample-reading" {...accessData(access)}
    data-contrast={contrast ? 'high' : undefined}>
    {reading && <>
      <label><input type="checkbox" checked={!!access.lineFocus}
        onChange={() => set({...access,lineFocus:!access.lineFocus})} />Line focus</label>
      {(all || lab.mode === 'reading') && <Choice legend="Text size" value={access.textSize ?? 'standard'}
        set={textSize => set({...access,textSize})} options={[['standard','Standard'],['larger','Larger']]} />}
      {all && <>
        <Choice legend="Spacing" value={access.spacing ?? 'standard'} set={spacing => set({...access,spacing})}
          options={[['standard','Standard'],['roomy','Roomier']]} />
        <Choice legend="Line length" value={access.measure ?? 'standard'} set={measure => set({...access,measure})}
          options={[['standard','Standard'],['narrow','Narrow']]} />
        <Choice legend="Motion" value={access.motion ?? 'system'} set={motion => set({...access,motion})}
          options={[['system','System'],['reduced','Reduce motion']]} />
        <label><input type="checkbox" checked={contrast} onChange={() => darken(!contrast)} />High contrast</label>
        <button onClick={() => {set({}); darken(false)}}>Use standard settings</button>
      </>}
      <div className="reading beat-block" style={{fontSize:accessTypeScale(access)+'rem', maxWidth:access.measure === 'narrow' ? '30ch' : '48ch'}}>
        <p>A larger sample usually gives a more precise estimate. Each observation contributes a little less to the average.</p>
        <p>Quadruple the sample size and the standard error falls by half. Try comparing 16 observations with 64.</p>
      </div>
    </>}
    {lab.mode === 'motion' && <label><input type="checkbox" checked={access.motion === 'reduced'}
      onChange={e => set({motion:e.target.checked ? 'reduced' : 'system'})} />Reduce motion</label>}
    {lab.kind === 'today' && <Today mode={lab.mode} />}
    {lab.kind === 'desk' && !reading && <Desk mode={lab.mode} />}
  </div>
}
