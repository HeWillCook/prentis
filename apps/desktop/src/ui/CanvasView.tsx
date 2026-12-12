import type { Canvas } from '../contracts'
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
    probe,
    label,
  } = block
  const px = (x: number) => 60 + (410 * (x - xmin)) / (xmax - xmin)
  const py = (y: number) => 172 - (150 * (y - ymin)) / (ymax - ymin)
  const inside = (y?: number): y is number => y !== undefined && y >= ymin && y <= ymax
  let path = '',
    connected = false
  for (let i = 0; i <= 240; i++) {
    const x = xmin + ((xmax - xmin) * i) / 240
    const y = calculate(formula, value, x)
    if (inside(y)) path += (connected ? 'L' : 'M') + px(x) + ' ' + py(y)
    connected = inside(y)
  }
  const y = calculate(formula, value, value)
  const readout = probe ? label + ' · f(' + fmt(value) + ') = ' + fmt(y) : label
  return (
    <div className="drawing-sheet math-graph">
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
        {path && (
          <g data-wash="">
            <path d={path} fill="none" stroke="var(--mint)" strokeWidth="3" />
          </g>
        )}
        {probe && inside(y) && (
          <g>
            <path
              d={`M${px(value)} 172V${py(y)}H60`}
              strokeDasharray="5 4"
              stroke="var(--clay)"
              strokeWidth="2"
              fill="none"
            />
            <circle
              cx={px(value)}
              cy={py(y)}
              r="6"
              fill="var(--clay)"
              stroke="var(--canvas)"
              strokeWidth="2"
            />
          </g>
        )}
      </Illustration>
      <small>
        {readout}
        {!path ? ' · No visible values in this range' : probe && !inside(y) ? ' · Outside the graph' : ''}
      </small>
    </div>
  )
}

function Bars({ block, value }: { block: Extract<Block, { kind: 'bars' }>; value: number }) {
  const rows = block.items.map((item) => ({ label: item.label, n: calculate(item.formula, value) }))
  const max = Math.max(...rows.map(({ n }) => Math.abs(n ?? 0))) || 1
  return (
    <div className="canvas-bars">
      {rows.map(({ label, n }, i) => (
        <div key={i}>
          {label} · {fmt(n)}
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

export function CanvasView({
  tool,
  identity,
  value,
  change,
  highlight,
}: Drawing & {
  tool: Canvas
  change: (value: number) => void
  highlight: boolean
}) {
  const c = tool.control
  const halve = tool.blocks.some((b) => b.kind === 'pulse')
  const aligned = Math.abs(Math.round((value / 2 - c.min) / c.step) - (value / 2 - c.min) / c.step) < 1e-7
  return (
    <div className="canvas-view">
      <div className="canvas-control">
        <label className={highlight ? 'teacher-point' : undefined}>
          {c.label} <strong>{fmt(value)}</strong>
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
      </div>
      {tool.blocks.map((block, i) => {
        const id = identity + ':block:' + i
        switch (block.kind) {
          case 'note':
            return (
              <p key={i}>
                <MathText>{block.text}</MathText>
              </p>
            )
          case 'value':
            return (
              <div key={i} className="canvas-values">
                {block.label} = {fmt(calculate(block.formula, value))}
              </div>
            )
          case 'curve':
            return <Curve key={i} identity={id} block={block} value={value} />
          case 'pulse':
            return <Pulse key={i} identity={id} value={value} area={block.area} control={c} />
          case 'bars':
            return <Bars key={i} block={block} value={value} />
        }
      })}
    </div>
  )
}
