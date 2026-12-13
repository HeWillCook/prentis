import { useId } from 'react'
import { Sketch } from './Sketch'
import { Sparkles } from 'lucide-react'
import type { Canvas, Formula } from '../contracts'
import { calculate, pulse } from '../teaching-tools'
import { Illustration } from './Illustration'
import { MathText } from './MathText'

const fmt = (n?: number) => (n === undefined ? 'undefined' : String(+n.toPrecision(6)))
type Block = Canvas['blocks'][number]
type Drawing = { identity: string; value: number }

function Pulse({ identity, value, area, control }: Drawing & { area: number; control: Canvas['control'] }) {
  const { height } = pulse(area, value)
  const width = (360 * value) / control.max
  const rise = (152 * control.min) / value
  const left = 250 - width / 2
  const reference = (152 * control.min) / control.max
  return (
    <>
      <div className="canvas-values">
        <span>Width = {fmt(value)}</span>
        <span>Height = {fmt(height)}</span>
        <strong>Area = {fmt(area)}</strong>
      </div>
      <div className="drawing-sheet math-graph">
        <Illustration
          identity={identity}
          label={'Pulse of width ' + fmt(value) + ' and height ' + fmt(height) + '. Area ' + fmt(area)}
          viewBox="0 0 500 226"
        >
          <path d="M34 176H466M250 18V181" stroke="var(--guide)" fill="none" />
          <g data-wash="">
            <rect
              x={left}
              y={176 - rise}
              width={width}
              height={rise}
              stroke="var(--mint)"
              fill="var(--mint)"
              fillOpacity=".28"
              strokeWidth="2.5"
            />
          </g>
          <path
            d={`M70 176v-${reference}H430V176`}
            strokeDasharray="6 4"
            fill="none"
            stroke="var(--clay)"
            strokeWidth="2"
          />
          <text
            x={value / control.max > 0.65 ? 250 : left + width + 10}
            y={value / control.max > 0.65 ? Math.max(16, 166 - rise) : 188 - rise}
            textAnchor={value / control.max > 0.65 ? 'middle' : 'start'}
          >
            h = {fmt(height)}
          </text>
          <path d={`M${left} 185v8m0 -4h${width}m0 -4v8`} stroke="var(--mint)" fill="none" strokeWidth="2" />
          <text x="250" y="214" textAnchor="middle">
            width {fmt(value)}
          </text>
        </Illustration>
        <small>Dashed outline · widest pulse on the same scale</small>
      </div>
    </>
  )
}

function Curve({ identity, value, block }: Drawing & { block: Extract<Block, { kind: 'curve' }> }) {
  const {
    x: [xmin, xmax],
    y: [ymin, ymax],
    formula,
    compare,
    probe,
    label,
  } = block
  const px = (x: number) => 60 + (410 * (x - xmin)) / (xmax - xmin)
  const py = (y: number) => 172 - (150 * (y - ymin)) / (ymax - ymin)
  const inside = (y?: number): y is number => y !== undefined && y >= ymin && y <= ymax
  function trace(fn: typeof formula) {
    let path = '',
      connected = false
    for (let i = 0; i <= 240; i++) {
      const x = xmin + ((xmax - xmin) * i) / 240
      const y = calculate(fn, value, x)
      if (inside(y)) path += (connected ? 'L' : 'M') + px(x) + ' ' + py(y)
      connected = inside(y)
    }
    return path
  }
  const path = trace(formula)
  const overlay = compare ? trace(compare.formula) : ''
  const y = calculate(formula, value, value)
  const cy = compare ? calculate(compare.formula, value, value) : undefined
  const readout =
    (probe ? label + ' · ' + fmt(y) : label) +
    (compare ? '  vs  ' + (probe ? compare.label + ' · ' + fmt(cy) : compare.label) : '')
  return (
    <div className="drawing-sheet math-graph">
      {compare && (
        <div className="curve-compare-key">
          <span>
            <i className="swatch-primary" aria-hidden="true" />
            <MathText>{label}</MathText>
            {probe && inside(y) ? ' = ' + fmt(y) : ''}
          </span>
          <span>
            <i className="swatch-compare" aria-hidden="true" />
            <MathText>{compare.label}</MathText>
            {probe && inside(cy) ? ' = ' + fmt(cy) : ''}
          </span>
        </div>
      )}
      <Illustration identity={identity} label={readout} viewBox="0 0 500 210">
        <path d="M60 22V172H470" stroke="var(--guide)" fill="none" />
        {xmin < 0 && xmax > 0 && <path d={`M${px(0)} 22V172`} stroke="var(--guide)" />}
        {ymin < 0 && ymax > 0 && <path d={`M60 ${py(0)}H470`} stroke="var(--guide)" />}
        <text x="54" y="28" textAnchor="end">
          {fmt(ymax)}
        </text>
        <text x="54" y="172" textAnchor="end">
          {fmt(ymin)}
        </text>
        <text x="60" y="194">
          {fmt(xmin)}
        </text>
        <text x="470" y="194" textAnchor="end">
          {fmt(xmax)}
        </text>
        <text x="265" y="194" textAnchor="middle">
          x
        </text>
        {(path || overlay) && (
          <g data-wash="">
            {path && <path d={path} fill="none" stroke="var(--mint)" strokeWidth="3" />}
            {overlay && (
              <path
                d={overlay}
                fill="none"
                stroke="var(--clay)"
                strokeWidth="2.6"
                strokeDasharray="7 5"
              />
            )}
          </g>
        )}
        {probe && (inside(y) || inside(cy)) && (
          <g>
            {inside(y) && (
              <>
                <path
                  d={`M${px(value)} 172V${py(y)}H60`}
                  strokeDasharray="5 4"
                  stroke="var(--mint)"
                  strokeWidth="1.8"
                  fill="none"
                />
                <circle
                  cx={px(value)}
                  cy={py(y)}
                  r="6"
                  fill="var(--mint)"
                  stroke="var(--canvas)"
                  strokeWidth="2"
                />
              </>
            )}
            {inside(cy) && (
              <circle
                cx={px(value)}
                cy={py(cy)}
                r="5.5"
                fill="var(--clay)"
                stroke="var(--canvas)"
                strokeWidth="2"
              />
            )}
          </g>
        )}
      </Illustration>
      {(!compare || !path || (probe && !inside(y) && !inside(cy))) && (
        <small>
          {!compare && <MathText>{readout}</MathText>}
          {!path && !overlay
            ? (compare ? '' : ' · ') + 'No visible values in this range'
            : probe && !inside(y) && !inside(cy)
              ? (compare ? '' : ' · ') + 'Outside the graph'
              : ''}
        </small>
      )}
    </div>
  )
}

function Field({ identity, value, block }: Drawing & { block: Extract<Block, { kind: 'field' }> }) {
  const arrowId = useId()
  const val = (v: number | Formula) => (typeof v === 'number' ? v : calculate(v, value))
  const a = val(block.a), b = val(block.b), c = val(block.c), d = val(block.d)
  const x0 = block.start ? val(block.start[0]) : 0.85
  const y0 = block.start ? val(block.start[1]) : 0.55
  if ([a, b, c, d, x0, y0].some((n) => n === undefined)) {
    return <p role="status">The phase portrait is undefined here. Try another setting.</p>
  }
  const [xmin, xmax] = block.x ?? [-2, 2]
  const [ymin, ymax] = block.y ?? [-2, 2]
  const px = (x: number) => 56 + (414 * (x - xmin)) / (xmax - xmin)
  const py = (y: number) => 192 - (168 * (y - ymin)) / (ymax - ymin)
  const inside = (x: number, y: number) => x >= xmin && x <= xmax && y >= ymin && y <= ymax
  const A = a!, B = b!, C = c!, D = d!, SX = x0!, SY = y0!
  const tr = A + D
  const det = A * D - B * C
  const disc = tr * tr - 4 * det
  const kind =
    Math.abs(det) < 1e-6
      ? 'Degenerate'
      : det < 0
        ? 'Saddle (unstable)'
        : disc < -1e-6
          ? Math.abs(tr) < 1e-6
            ? 'Center'
            : tr < 0
              ? 'Stable spiral'
              : 'Unstable spiral'
          : tr < 0
            ? 'Stable node'
            : 'Unstable node'

  // Integrate forward and backward with small bounded RK4 steps.
  function integrate(dir: 1 | -1) {
    const pts: [number, number][] = [[SX, SY]]
    let x = SX, y = SY
    const h = 0.035 * dir
    for (let step = 0; step < 180; step++) {
      const k1x = A * x + B * y, k1y = C * x + D * y
      const k2x = A * (x + (h * k1x) / 2) + B * (y + (h * k1y) / 2)
      const k2y = C * (x + (h * k1x) / 2) + D * (y + (h * k1y) / 2)
      const k3x = A * (x + (h * k2x) / 2) + B * (y + (h * k2y) / 2)
      const k3y = C * (x + (h * k2x) / 2) + D * (y + (h * k2y) / 2)
      const k4x = A * (x + h * k3x) + B * (y + h * k3y)
      const k4y = C * (x + h * k3x) + D * (y + h * k3y)
      x += (h * (k1x + 2 * k2x + 2 * k3x + k4x)) / 6
      y += (h * (k1y + 2 * k2y + 2 * k3y + k4y)) / 6
      if (!Number.isFinite(x) || !Number.isFinite(y) || !inside(x, y)) break
      pts.push([x, y])
      if (Math.hypot(x, y) < 0.03) break
    }
    return pts
  }
  const back = integrate(-1).reverse()
  const fwd = integrate(1)
  const orbit = [...back.slice(0, -1), ...fwd]
  const path = orbit.map(([x, y], i) => (i ? 'L' : 'M') + px(x).toFixed(1) + ' ' + py(y).toFixed(1)).join('')

  const arrows = []
  for (let ix = 0; ix < 11; ix++) {
    for (let iy = 0; iy < 7; iy++) {
      const x = xmin + ((xmax - xmin) * (ix + 0.5)) / 11
      const y = ymin + ((ymax - ymin) * (iy + 0.5)) / 7
      const vx = A * x + B * y
      const vy = C * x + D * y
      const sx = (vx * 414) / (xmax - xmin)
      const sy = (-vy * 168) / (ymax - ymin)
      const mag = Math.hypot(sx, sy)
      if (mag < 1e-6) continue
      const len = 11
      const dx = (sx / mag) * len
      const dy = (sy / mag) * len
      const cx = px(x), cy = py(y)
      arrows.push(
        <line
          key={ix + ':' + iy}
          x1={cx - dx * 0.45}
          y1={cy - dy * 0.45}
          x2={cx + dx * 0.55}
          y2={cy + dy * 0.55}
          stroke="var(--muted)"
          strokeWidth="1.5"
          opacity=".75"
          markerEnd={'url(#' + arrowId + ')'}
        />,
      )
    }
  }
  return (
    <>
      <div className="canvas-values">
        <strong>{kind}</strong>
        <span>tr = {fmt(tr)}</span>
        <span>det = {fmt(det)}</span>
      </div>
      <div className="drawing-sheet math-graph">
        <Illustration
          identity={identity}
          label={block.label + ' · ' + kind + ' · tr ' + fmt(tr) + ', det ' + fmt(det)}
          viewBox="0 0 500 222"
        >
          <defs>
            <marker id={arrowId} markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto">
              <path d="M0 0L5 2.5 0 5Z" fill="var(--muted)" />
            </marker>
          </defs>
          <path d="M56 24V192H470" stroke="var(--guide)" fill="none" />
          {xmin < 0 && xmax > 0 && <path d={`M${px(0)} 24V192`} stroke="var(--guide)" />}
          {ymin < 0 && ymax > 0 && <path d={`M56 ${py(0)}H470`} stroke="var(--guide)" />}
          {arrows}
          <g data-wash="">
            {path && <path d={path} fill="none" stroke="var(--mint)" strokeWidth="2.8" />}
            {inside(0, 0) && <circle cx={px(0)} cy={py(0)} r="5" fill="var(--ochre)" stroke="var(--canvas)" strokeWidth="1.5" />}
            {inside(SX, SY) && <circle cx={px(SX)} cy={py(SY)} r="6" fill="var(--clay)" stroke="var(--canvas)" strokeWidth="2" />}
          </g>
          <text x="50" y="30" textAnchor="end">{fmt(ymax)}</text>
          <text x="50" y="192" textAnchor="end">{fmt(ymin)}</text>
          <text x="56" y="212">{fmt(xmin)}</text>
          <text x="470" y="212" textAnchor="end">{fmt(xmax)}</text>
          <text x="263" y="212" textAnchor="middle">x</text>
        </Illustration>
        <small><MathText>{block.label}</MathText></small>
      </div>
    </>
  )
}

function Bars({ block, value }: { block: Extract<Block, { kind: 'bars' }>; value: number }) {
  const rows = block.items.map((item) => ({ label: item.label, n: calculate(item.formula, value) }))
  const max = Math.max(...rows.map(({ n }) => Math.abs(n ?? 0))) || 1
  return (
    <div className="canvas-bars">
      {rows.map(({ label, n }, i) => (
        <div key={i}>
          <MathText>{label}</MathText> · {fmt(n)}
          <div className="bar-track">
            <span
              style={{
                width: (Math.abs(n ?? 0) / max) * 50 + '%',
                left: 50 + Math.min(0, (n ?? 0) / max) * 50 + '%',
              }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

export function CanvasBlockView({
  block,
  identity,
  value,
  control,
  highlighted,
  change,
  ask,
}: {
  block: Block
  identity: string
  value: number
  control?: Canvas['control']
  highlighted?: number
  change?: (value: number) => void
  ask?: (text: string) => void
}) {
  const c = control ?? { label: 't', min: 0, max: 10, start: value, step: 1 }
  switch (block.kind) {
    case 'note':
      return (
        <div className="canvas-block note">
          <p><MathText>{block.text}</MathText></p>
        </div>
      )
    case 'sketch':
      return <Sketch highlighted={highlighted} control={c} change={change} block={block} identity={identity} value={value} ask={ask} />
    case 'value':
      return (
        <div className="canvas-values">
          <MathText>{block.label}</MathText> = {fmt(calculate(block.formula, value))}
        </div>
      )
    case 'curve':
      return <Curve identity={identity} block={block} value={value} />
    case 'pulse':
      return <Pulse identity={identity} value={value} area={block.area} control={c} />
    case 'bars':
      return <Bars block={block} value={value} />
    case 'field':
      return <Field identity={identity} block={block} value={value} />
  }
}

export function CanvasView({
  tool,
  identity,
  value,
  change,
  point,mark,ask,preview,
}: Drawing & {
  tool: Canvas
  change: (value: number) => void
  point?:string|number
  mark?:number
  preview?:boolean
  ask?:(text:string)=>void
}) {
  const c = tool.control
  const stop=tool.stops?.find(s=>Math.abs(s.at-value)<1e-8)
  const target=preview?undefined:point??stop?.target
  const spotlight=point===undefined?stop?.mark:mark
  const halve = tool.blocks.some((b) => b.kind === 'pulse')
  const aligned = Math.abs(Math.round((value / 2 - c.min) / c.step) - (value / 2 - c.min) / c.step) < 1e-7
  return (
    <div className="canvas-view">
      {!preview&&<div className="canvas-control">
        <label className={point==='control' ? 'teacher-point' : undefined}>
          <MathText>{c.label}</MathText> <strong>{fmt(value)}</strong>
          <input
            type="range"
            data-practice-field=""
            aria-label={c.label}
            min={c.min}
            max={c.max}
            step={c.step}
            value={value}
            onChange={(e) => change(e.currentTarget.valueAsNumber)}
          />
        </label>
        {halve && (
          <button
            className="outline"
            disabled={!aligned || value / 2 < c.min}
            onClick={() => change(value / 2)}
          >
            Halve width
          </button>
        )}
      </div>}
      {tool.blocks.map((block, i) => {
        if(block.kind==='note')return null
        const id=identity+':block:'+i
        return <div key={id} className={'canvas-block '+block.kind+(target===i+1?' teacher-point':'')} tabIndex={target===i+1?-1:undefined}>
         {target===i+1&&!spotlight&&<Sparkles className="pointer-star" aria-hidden="true"/>}{renderBlock(block,i)}
        </div>
      })}
    </div>
  )
  function renderBlock(block:Block,i:number){
        const id = identity + ':block:' + i
        switch (block.kind) {
          case 'sketch':return <Sketch highlighted={target===i+1?spotlight:undefined} control={c} change={preview?undefined:change} block={block} identity={id} value={value} ask={ask}/>
          case 'value':
            return (
              <div key={i} className="canvas-values">
                <MathText>{block.label}</MathText> = {fmt(calculate(block.formula, value))}
              </div>
            )
          case 'curve':
            return <Curve key={i} identity={id} block={block} value={value} />
          case 'pulse':
            return <Pulse key={i} identity={id} value={value} area={block.area} control={c} />
          case 'bars':
            return <Bars key={i} block={block} value={value} />
          case 'field':
            return <Field key={i} identity={id} block={block} value={value} />
        }
  }
}

export function CanvasGuide({tool,workValue,change,point,cue,hideStops}:{tool:Canvas;workValue?:number;change:(value:number)=>void;point?:string|number;cue?:string;hideStops?:boolean}){
 const value=workValue??tool.control.start
 const stop=tool.stops?.find(s=>Math.abs(s.at-value)<1e-8)
 const target=point??stop?.target
 return <div className="canvas-guide">
 {tool.blocks.map((block,i)=>{
  if(block.kind!=='note'||block.text===cue&&target!==i+1)return null
  return <div key={i} className={'canvas-block note'+(target===i+1?' teacher-point':'')} tabIndex={target===i+1?-1:undefined}>
  {target===i+1&&<Sparkles className="pointer-star" aria-hidden="true"/>}<p><MathText>{block.text}</MathText></p>
  </div>
 })}
       {!hideStops&&tool.stops&&<div className="cue-list">{tool.stops.map(s=><button key={s.at} aria-pressed={s===stop} onClick={()=>change(s.at)}><Sparkles/><MathText>{s.cue}</MathText></button>)}</div>}
      {stop?.notice&&<div className="observation" role="status"><Sparkles/><MathText>{stop.notice}</MathText></div>}

 </div>
}
