import { Component, lazy, Suspense, useId, type ReactNode } from 'react'
import { Sketch } from './Sketch'
import { Sparkles } from 'lucide-react'
import type { Canvas, Formula } from '../contracts'
import { analyzePortrait, calculate, familyStarts, portraitPath, pulse } from '../teaching-tools'
import { HaloText } from './HaloText'
import { Illustration } from './Illustration'
import { MathText } from './MathText'

const StatsFigure = lazy(() => import('./Stats').then((module) => ({ default: module.Stats })))

const fmt = (n?: number) => (n === undefined ? 'undefined' : String(+n.toPrecision(6)))
const tickFmt = (n?: number) => (n === undefined ? '' : String(+n.toPrecision(4)))
type Block = Canvas['blocks'][number]
type Drawing = { identity: string; value: number }

class StatsBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed) {
      return (
        <p role="alert" className="stats-loading">
          This figure couldn't load.
        </p>
      )
    }
    return this.props.children
  }
}

function StatsBlock({ block, identity, value }: Drawing & { block: Extract<Block, { kind: 'stats' }> }) {
  return (
    <StatsBoundary>
      <Suspense fallback={<p role="status" className="stats-loading">Loading figure…</p>}>
        <StatsFigure block={block} identity={identity} value={value} />
      </Suspense>
    </StatsBoundary>
  )
}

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
          hideRedraw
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
          <HaloText
            x={value / control.max > 0.65 ? 250 : left + width + 10}
            y={value / control.max > 0.65 ? Math.max(16, 166 - rise) : 188 - rise}
            textAnchor={value / control.max > 0.65 ? 'middle' : 'start'}
            fill="var(--muted)"
          >
            h = {fmt(height)}
          </HaloText>
          <path d={`M${left} 185v8m0 -4h${width}m0 -4v8`} stroke="var(--mint)" fill="none" strokeWidth="2" />
          <HaloText x={250} y={214} textAnchor="middle" fill="var(--muted)">
            width {fmt(value)}
          </HaloText>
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
      <Illustration identity={identity} label={readout} viewBox="0 0 500 210" hideRedraw>
        <path d="M60 22V172H470" stroke="var(--guide)" fill="none" />
        {xmin < 0 && xmax > 0 && <path d={`M${px(0)} 22V172`} stroke="var(--guide)" />}
        {ymin < 0 && ymax > 0 && <path d={`M60 ${py(0)}H470`} stroke="var(--guide)" />}
        <HaloText x={54} y={28} textAnchor="end" fill="var(--muted)">
          {tickFmt(ymax)}
        </HaloText>
        <HaloText x={54} y={172} textAnchor="end" fill="var(--muted)">
          {tickFmt(ymin)}
        </HaloText>
        <HaloText x={60} y={194} fill="var(--muted)">
          {tickFmt(xmin)}
        </HaloText>
        <HaloText x={470} y={194} textAnchor="end" fill="var(--muted)">
          {tickFmt(xmax)}
        </HaloText>
        <HaloText x={265} y={194} textAnchor="middle" fill="var(--muted)">
          x
        </HaloText>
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

const minus = (n: number) => fmt(n).replace(/^-/, '−')
const sentence = (s: string) => s[0]!.toUpperCase() + s.slice(1)

function Field({ identity, value, block }: Drawing & { block: Extract<Block, { kind: 'field' }> }) {
  const slopeId = useId()
  const val = (v: number | Formula) => (typeof v === 'number' ? v : calculate(v, value))
  const a = val(block.a), b = val(block.b), c = val(block.c), d = val(block.d)
  const x0 = block.start ? val(block.start[0]) : undefined
  const y0 = block.start ? val(block.start[1]) : undefined
  if ([a, b, c, d].some((n) => n === undefined) || (block.start && (x0 === undefined || y0 === undefined))) {
    return <p role="status">The phase portrait is undefined here. Try another setting.</p>
  }
  const A = a!, B = b!, C = c!, D = d!
  const bounds = { x: block.x ?? ([-2, 2] as [number, number]), y: block.y ?? ([-2, 2] as [number, number]) }
  const [xmin, xmax] = bounds.x
  const [ymin, ymax] = bounds.y
  // One unit is the same length on both axes, so angles and eigenvector slopes look true.
  const scale = 300 / Math.max(xmax - xmin, ymax - ymin)
  const W = (xmax - xmin) * scale, H = (ymax - ymin) * scale
  const left = 50 + (300 - W) / 2, top = 16 + (300 - H) / 2
  const px = (x: number) => left + (x - xmin) * scale
  const py = (y: number) => top + H - (y - ymin) * scale
  const inside = (x: number, y: number) => x >= xmin && x <= xmax && y >= ymin && y <= ymax
  const portrait = analyzePortrait(A, B, C, D)
  const { eigen, kind } = portrait
  const turning = kind.includes('spiral') || kind === 'center'

  const line = (pts: [number, number][]) => pts.map(([x, y], i) => (i ? 'L' : 'M') + px(x).toFixed(1) + ' ' + py(y).toFixed(1)).join('')
  // An arrowhead partway along a path, pointing the way time runs.
  function timeArrow(pts: [number, number][], at: number, key: string, color: string) {
    if (pts.length < 3) return null
    // Place by length along the drawn curve, so arrows don't bunch where the flow slows down.
    const screen = pts.map(([x, y]) => [px(x), py(y)] as const)
    let total = 0
    for (let k = 1; k < screen.length; k++) total += Math.hypot(screen[k]![0] - screen[k - 1]![0], screen[k]![1] - screen[k - 1]![1])
    if (total < 12) return null
    let i = 0, run = 0
    while (i < screen.length - 2) {
      const step = Math.hypot(screen[i + 1]![0] - screen[i]![0], screen[i + 1]![1] - screen[i]![1])
      if (run + step > total * at) break
      run += step
      i++
    }
    const [x1, y1] = screen[i]!
    let j = i + 1
    while (j < screen.length - 1 && Math.hypot(screen[j]![0] - x1, screen[j]![1] - y1) < 3) j++
    const [x2, y2] = screen[j]!
    const n = Math.hypot(x2 - x1, y2 - y1)
    if (n < 0.5) return null
    const ux = (x2 - x1) / n, uy = (y2 - y1) / n
    const tip = [x1 + ux * 5, y1 + uy * 5]
    const base = [x1 - ux * 4, y1 - uy * 4]
    const d = `M${tip[0]!.toFixed(1)} ${tip[1]!.toFixed(1)}L${(base[0]! - uy * 4).toFixed(1)} ${(base[1]! + ux * 4).toFixed(1)}L${(base[0]! + uy * 4).toFixed(1)} ${(base[1]! - ux * 4).toFixed(1)}Z`
    return <path key={key} data-time-arrow="" d={d} fill={color} />
  }

  function orbit(start: [number, number]) {
    const { back, forward } = portraitPath(A, B, C, D, start, bounds)
    // A closed orbit is already complete going forward.
    return kind === 'center' ? forward : [...back.reverse().slice(0, -1), ...forward]
  }
  const half = Math.min(xmax - xmin, ymax - ymin) / 2
  const cx = (xmin + xmax) / 2, cy = (ymin + ymax) / 2
  // A center gets nested closed orbits that fit the window; everything else gets starts spread around it.
  const closed = (pts: [number, number][], from: [number, number]) =>
    pts.length > 20 && Math.hypot(pts.at(-1)![0] - from[0], pts.at(-1)![1] - from[1]) < half * 0.05
  const seeds: [number, number][] =
    kind === 'center'
      ? (() => {
          // Use the axis whose largest closed orbit still fits, then nest smaller ones evenly inside it.
          const fits = (axis: 0 | 1) =>
            [0.95, 0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25].find((r) => {
              const p: [number, number] = axis ? [cx, cy + r * half] : [cx + r * half, cy]
              return closed(portraitPath(A, B, C, D, p, bounds).forward, p)
            }) ?? 0
          const axis = fits(1) > fits(0) ? 1 : 0
          const r = fits(axis) || 0.5
          return [1, 0.72, 0.46, 0.22].map((f) => (axis ? [cx, cy + f * r * half] : [cx + f * r * half, cy]) as [number, number])
        })()
      : familyStarts(bounds, turning ? 4 : 12)
  const family = seeds.map(orbit).filter((p) => p.length > 2)

  const eigenLines =
    // Straight-line solutions pass through the origin, so draw them only when it is inside the window.
    eigen.real && kind !== 'degenerate' && !kind.includes('star') && xmin < 0 && xmax > 0 && ymin < 0 && ymax > 0
      ? eigen.vectors.map(({ value: lambda, v }) => {
          // Reach the window edge in both directions along the eigenvector.
          const reach = Math.min(
            ...[0, 1].map((k) => {
              const dir = v[k]!, lo = k ? ymin : xmin, hi = k ? ymax : xmax
              return Math.abs(dir) < 1e-9 ? Infinity : Math.min(Math.abs(hi / dir), Math.abs(lo / dir))
            }),
          )
          const end: [number, number] = [v[0] * reach, v[1] * reach]
          const pts: [number, number][] = [[-end[0], -end[1]], [0, 0], end]
          // Several points per arm so the arrowhead finds a direction; arrows run toward the origin when λ < 0.
          const arm = (sx: 1 | -1): [number, number][] =>
            Array.from({ length: 9 }, (_, k) => {
              const t = lambda < 0 ? 0.95 - k * 0.11 : 0.07 + k * 0.11
              return [sx * end[0] * t, sx * end[1] * t] as [number, number]
            })
          // Label the upper arm, nudged off the line, away from the curves along it.
          const s = v[1] > 1e-9 || (Math.abs(v[1]) <= 1e-9 && v[0] > 0) ? 1 : -1
          const placeOnArm = (dirSign: 1 | -1) => {
            const ux = dirSign * v[0], uy = -dirSign * v[1]
            const [nx, ny] = -ux <= 0 ? [uy, -ux] : [-uy, ux]
            return {
              lx: Math.min(left + W - 30, Math.max(left + 30, px(dirSign * end[0] * 0.72) + nx * 14)),
              ly: Math.min(top + H - 6, Math.max(top + 14, py(dirSign * end[1] * 0.72) + ny * 14 + 4)),
            }
          }
          const primary = placeOnArm(s)
          const alt = placeOnArm((s === 1 ? -1 : 1) as 1 | -1)
          const label = 'λ = ' + minus(lambda)
          return {
            label,
            primary,
            alt,
            line: (
              <g key={label} data-eigenline-path="">
                <path d={line(pts)} fill="none" stroke="var(--clay)" strokeWidth="2" strokeDasharray="7 5" />
                {timeArrow(arm(1), 0.5, 'a', 'var(--clay)')}
                {timeArrow(arm(-1), 0.5, 'b', 'var(--clay)')}
              </g>
            ),
          }
        })
      : []
  // Keep two close eigenvector labels from colliding by flipping the second to its opposite arm.
  const eigenLabels = eigenLines.map((e, idx) => {
    const pos =
      idx > 0 &&
      Math.abs(e.primary.lx - eigenLines[0]!.primary.lx) < 66 &&
      Math.abs(e.primary.ly - eigenLines[0]!.primary.ly) < 18
        ? e.alt
        : e.primary
    return (
      <HaloText
        key={e.label}
        x={pos.lx}
        y={pos.ly}
        textAnchor="middle"
        className="eigen-label"
        fill="var(--clay)"
        haloWidth={4}
        fontWeight={600}
        extra={{ 'data-eigenline': '' }}
      >
        {e.label}
      </HaloText>
    )
  })

  const slopes = []
  for (let ix = 0; ix < 13; ix++) {
    for (let iy = 0; iy < 13; iy++) {
      const x = xmin + ((xmax - xmin) * (ix + 0.5)) / 13
      const y = ymin + ((ymax - ymin) * (iy + 0.5)) / 13
      const vx = A * x + B * y, vy = -(C * x + D * y)
      const mag = Math.hypot(vx, vy)
      if (mag < 1e-9) continue
      const dx = (vx / mag) * 6, dy = (vy / mag) * 6
      slopes.push(`M${(px(x) - dx).toFixed(1)} ${(py(y) - dy).toFixed(1)}l${(2 * dx).toFixed(1)} ${(2 * dy).toFixed(1)}`)
    }
  }

  const start: [number, number] | undefined = block.start ? [x0!, y0!] : undefined
  const chosen = start && inside(...start) ? orbit(start) : undefined
  const values = eigen.real
    ? 'λ = ' + (Math.abs(eigen.values[0] - eigen.values[1]) < 1e-9 ? minus(eigen.values[0]) + ' (repeated)' : eigen.values.map(minus).join(', '))
    : 'λ = ' + minus(eigen.alpha) + ' ± ' + (Math.abs(eigen.beta - 1) < 1e-9 ? '' : fmt(eigen.beta)) + 'i'
  const summary = [sentence(kind), values, turning ? 'turns ' + portrait.rotation : '', 'tr ' + fmt(portrait.trace) + ', det ' + fmt(portrait.det)].filter(Boolean)
  return (
    <>
      <div className="canvas-values">
        <strong>{sentence(kind)}</strong>
        <span>{values}</span>
        {turning && <span>{portrait.rotation}</span>}
        <span>tr = {fmt(portrait.trace)}</span>
        <span>det = {fmt(portrait.det)}</span>
      </div>
      <div className="drawing-sheet math-graph phase-portrait">
        <Illustration identity={identity} label={block.label + ' · ' + summary.join(' · ')} viewBox="0 0 380 360" hideRedraw>
          <defs>
            <clipPath id={slopeId}>
              <rect x={left} y={top} width={W} height={H} />
            </clipPath>
          </defs>
          <rect x={left} y={top} width={W} height={H} fill="none" stroke="var(--guide)" />
          {xmin < 0 && xmax > 0 && <path d={`M${px(0)} ${top}V${top + H}`} stroke="var(--guide)" />}
          {ymin < 0 && ymax > 0 && <path d={`M${left} ${py(0)}H${left + W}`} stroke="var(--guide)" />}
          <path d={slopes.join('')} stroke="var(--muted)" strokeWidth="1" opacity=".35" fill="none" />
          <g clipPath={`url(#${slopeId})`}>
            {family.map((pts, i) => (
              <g key={i} data-trajectory="">
                <path d={line(pts)} fill="none" stroke="var(--ink, currentColor)" strokeWidth="1.3" opacity=".55" />
                {timeArrow(pts, kind === 'center' ? 0.25 : 0.45, 'a', 'var(--ink, currentColor)')}
                {kind === 'center' && timeArrow(pts, 0.75, 'b', 'var(--ink, currentColor)')}
              </g>
            ))}
            {eigenLines.map((e) => e.line)}
          </g>
          {eigenLabels}
          <g data-wash="">
            {chosen && (
              <g data-trajectory="" data-chosen="">
                <path d={line(chosen)} fill="none" stroke="var(--mint)" strokeWidth="2.8" />
                {timeArrow(chosen, 0.55, 'a', 'var(--mint)')}
              </g>
            )}
            {inside(0, 0) && <circle cx={px(0)} cy={py(0)} r="4.5" fill="var(--ochre)" stroke="var(--canvas)" strokeWidth="1.5" />}
            {chosen && <circle cx={px(start![0])} cy={py(start![1])} r="5.5" fill="var(--mint)" stroke="var(--canvas)" strokeWidth="2" />}
          </g>
          <HaloText x={left - 6} y={top + 10} textAnchor="end" fill="var(--muted)">{fmt(ymax)}</HaloText>
          <HaloText x={left - 6} y={top + H} textAnchor="end" fill="var(--muted)">{fmt(ymin)}</HaloText>
          <HaloText x={left} y={top + H + 18} fill="var(--muted)">{fmt(xmin)}</HaloText>
          <HaloText x={left + W} y={top + H + 18} textAnchor="end" fill="var(--muted)">{fmt(xmax)}</HaloText>
          <HaloText x={left + W / 2} y={top + H + 18} textAnchor="middle" fill="var(--muted)">x</HaloText>
          <HaloText x={left - 6} y={top + H / 2} textAnchor="end" fill="var(--muted)">y</HaloText>
        </Illustration>
        <small>
          <MathText>{block.label}</MathText>
          {' · Arrows point the way time runs'}
          {eigenLines.length > 0 && ' · Dashed lines are the straight-line solutions along each eigenvector'}
          {chosen && ' · Green is the solution from your starting point'}
        </small>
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
    case 'stats':
      return <StatsBlock identity={identity} block={block} value={value} />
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
          case 'stats':
            return <StatsBlock key={i} identity={id} block={block} value={value} />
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
