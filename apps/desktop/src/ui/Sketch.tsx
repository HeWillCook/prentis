import { useId, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { Canvas, Formula } from '../contracts'
import { calculate } from '../teaching-tools'
import { useAccessScale } from './accessScale'
import { FigureLabel } from './FigureLabel'
import { SKETCH_LABEL_FONT_SIZE, SKETCH_LABEL_LINE_HEIGHT } from './sketchLabel'
import { Illustration } from './Illustration'
import { MathText } from './MathText'
import { placeSketchLabels, type LabelRequest, type SketchBox } from './sketchLayout'

type SketchBlock = Extract<Canvas['blocks'][number], { kind: 'sketch' }>
type Handle = { value: number; x: number; y: number }

type Props = {
  block: SketchBlock
  value: number
  identity: string
  ask?: (text: string) => void
  highlighted?: number
  control: Canvas['control']
  change?: (value: number) => void
}

type PreparedMark = {
  index: number
  mark: SketchBlock['marks'][number]
  color: string
  x: number
  y: number
  a: number
  b: number
  cx: number
  cy: number
  handle: boolean
  motion: 'fixed' | 'horizontal' | 'vertical' | 'free'
  labelIdx?: number
}

export function Sketch({ block, value, identity, ask, control, change, highlighted }: Props) {
  const arrow = useId()
  const scale = useAccessScale()
  const drag = useRef<{ start: DOMPoint; dx: number; dy: number; points: Handle[] } | undefined>(undefined)
  const count = Math.round((control.max - control.min) / control.step)
  const local = (event: PointerEvent<SVGGElement>) => {
    const transform = event.currentTarget.getScreenCTM()
    if (transform) return new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse())
  }
  const coord = (v: number | Formula, t = value) => (typeof v === 'number' ? v : (calculate(v, t) ?? NaN))

  // Project onto reachable positions only. The range input is the keyboard
  // equivalent and is always available, including for dense functions.
  function begin(event: PointerEvent<SVGGElement>, m: SketchBlock['marks'][number], x: number, y: number) {
    const start = local(event)
    if (!start || event.button !== 0) return
    const points: Handle[] = []
    for (let i = 0; i <= count; i++) {
      const t = i === count ? control.max : +(control.min + i * control.step).toFixed(10)
      const px = coord(m.x, t),
        py = coord(m.y, t)
      if (Number.isFinite(px) && Number.isFinite(py)) points.push({ x: px, y: py, value: t })
    }
    drag.current = { start, dx: x, dy: y, points }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<SVGGElement>) {
    if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const p = local(event)
    if (!p) return
    const { start, dx, dy, points } = drag.current
    const distance = (q: Handle) => Math.hypot(p.x - start.x + dx - q.x, p.y - start.y + dy - q.y)
    const best = points.reduce((a, b) => (distance(a) <= distance(b) ? a : b))
    if (best.value !== value) change?.(best.value)
  }
  function nudge(event: KeyboardEvent<SVGGElement>) {
    if (!change || count > 256) return
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : 0
    if (!step) return
    event.preventDefault()
    event.stopPropagation()
    const index = Math.round((value - control.min) / control.step)
    const next = Math.min(count, Math.max(0, index + step))
    const nextValue = next === count ? control.max : +(control.min + next * control.step).toFixed(10)
    if (nextValue !== value) change(nextValue)
  }

  let movable = false
  const labels = new Set<string>()
  const positions: string[] = []
  const obstacles: SketchBox[] = []
  const labelRequests: LabelRequest[] = []
  const prepared: (PreparedMark | null)[] = block.marks.map((mark, i) => {
    const color = 'var(--' + (mark.color === 'gold' ? 'ochre' : (mark.color ?? 'ink')) + ')'
    const x = coord(mark.x),
      y = coord(mark.y)
    const a =
      mark.kind === 'dot'
        ? coord(mark.radius ?? 7)
        : mark.kind === 'ring'
          ? coord(mark.radius)
          : mark.kind === 'box'
            ? coord(mark.width)
            : mark.kind === 'text'
              ? 0
              : coord(mark.toX)
    const b =
      mark.kind === 'dot' || mark.kind === 'ring'
        ? a
        : mark.kind === 'box'
          ? coord(mark.height)
          : mark.kind === 'text'
            ? 0
            : coord(mark.toY)
    const cx = mark.kind === 'quad' ? coord(mark.cx) : 0
    const cy = mark.kind === 'quad' ? coord(mark.cy) : 0
    if (
      ![x, y, a, b, cx, cy].every((n) => Math.abs(n) <= 10000) ||
      ((mark.kind === 'dot' || mark.kind === 'ring' || mark.kind === 'box') && Math.min(a, b) < 0)
    ) {
      return null
    }
    if (mark.kind === 'dot') {
      obstacles.push({ l: x - a, r: x + a, t: y - a, b: y + a })
    }
    const handle =
      mark.kind !== 'text' && !!change && count <= 256 && [mark.x, mark.y].some((v) => Array.isArray(v) && v.includes('t'))
    if (handle) movable = true
    const movesX = Array.isArray(mark.x) && mark.x.includes('t')
    const movesY = Array.isArray(mark.y) && mark.y.includes('t')
    const motion = movesX && movesY ? ('free' as const) : movesX ? ('horizontal' as const) : movesY ? ('vertical' as const) : ('fixed' as const)

    let labelIdx: number | undefined
    if (mark.label) {
      if (mark.kind !== 'text') labels.add(mark.label)
      const pt = (px: number, py: number) => '(' + +px.toFixed(2) + ', ' + +py.toFixed(2) + ')'
      positions.push(
        mark.label +
          ' ' +
          pt(x, y) +
          (mark.kind === 'dot' || mark.kind === 'ring'
            ? ' radius ' + +a.toFixed(2)
            : mark.kind === 'box'
              ? ' size ' + pt(a, b)
              : mark.kind === 'text'
                ? ''
                : mark.kind === 'quad'
                  ? ' via ' + pt(cx, cy) + ' to ' + pt(a, b)
                  : ' to ' + pt(a, b)),
      )
      // Anchor each label near the visual center of its mark rather than always at (x, y).
      const ax =
        mark.kind === 'box'
          ? x + a / 2
          : mark.kind === 'line'
            ? (x + a) / 2
            : mark.kind === 'arrow'
              ? x + (a - x) * 0.6
              : mark.kind === 'quad'
                ? 0.25 * x + 0.5 * cx + 0.25 * a
                : x
      const ay =
        mark.kind === 'box'
          ? y + b / 2
          : mark.kind === 'line'
            ? (y + b) / 2
            : mark.kind === 'arrow'
              ? y + (b - y) * 0.6
              : mark.kind === 'quad'
                ? 0.25 * y + 0.5 * cy + 0.25 * b
                : y
      const pad =
        mark.kind === 'ring'
          ? a + 6
          : mark.kind === 'box'
            ? b / 2 + 4
            : mark.kind === 'dot'
              ? a + 5
              : 8
      labelIdx = labelRequests.length
      labelRequests.push({ ax, ay, pad, text: mark.label, isText: mark.kind === 'text' })
    }
    return { index: i, mark, color, x, y, a, b, cx, cy, handle, motion, labelIdx }
  })

  if (prepared.some((m) => m === null)) return <p role="status">The drawing is undefined here. Try another setting.</p>
  const valid = prepared as PreparedMark[]
  const placedLabels = placeSketchLabels(labelRequests, obstacles, scale)

  const ariaLabel = positions.length > 0 ? block.label + ' — ' + positions.join('; ') : block.label

  return (
    <div className="drawing-sheet sketch">
      <Illustration identity={identity} label={ariaLabel} viewBox="-8 -8 496 276" hideRedraw interactive={movable}>
        <defs>
          {block.marks.map(
            (m, i) =>
              m.kind === 'arrow' && (
                <marker key={i} id={arrow + i} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                  <path d="M0 0L6 3 0 6Z" fill={'var(--' + (m.color === 'gold' ? 'ochre' : (m.color ?? 'ink')) + ')'} />
                </marker>
              ),
          )}
        </defs>
        <g data-wash="">
          {valid.map(({ index: i, mark, color, x, y, a, b, cx, cy }) => (
            <g key={i} stroke={color} fill={color} strokeWidth="2.2" strokeLinejoin="round">
              {highlighted === i + 1 && (
                <circle
                  data-pointed=""
                  cx={x}
                  cy={y}
                  r={mark.kind === 'dot' || mark.kind === 'ring' ? a + 9 : 18}
                  stroke="var(--ochre)"
                  strokeDasharray="5 4"
                  fill="none"
                />
              )}
              {mark.kind === 'dot' ? (
                <circle cx={x} cy={y} r={a} fillOpacity=".75" />
              ) : mark.kind === 'ring' ? (
                <circle cx={x} cy={y} r={a} fillOpacity=".08" strokeDasharray="6 4" />
              ) : mark.kind === 'box' ? (
                <rect x={x} y={y} width={a} height={b} rx={4} fillOpacity=".2" />
              ) : mark.kind === 'quad' ? (
                <path d={`M${x} ${y}Q${cx} ${cy} ${a} ${b}`} fill="none" />
              ) : mark.kind === 'text' ? null : (
                <line x1={x} y1={y} x2={a} y2={b} markerEnd={mark.kind === 'arrow' ? 'url(#' + arrow + i + ')' : undefined} />
              )}
            </g>
          ))}
        </g>
        <g className="sketch-labels" pointerEvents="none">
          {valid.map(({ index: i, mark, color, labelIdx }) => {
            if (!mark.label || labelIdx === undefined) return null
            const pos = placedLabels[labelIdx]!
            const labelFontSize = SKETCH_LABEL_FONT_SIZE * scale
            const { plan } = pos
            return (
              <g key={i}>
                {plan.truncated && (
                  <rect
                    className="sketch-label-tooltip"
                    x={pos.box.l}
                    y={pos.box.t}
                    width={Math.max(0, pos.box.r - pos.box.l)}
                    height={Math.max(0, pos.box.b - pos.box.t)}
                    fill="transparent"
                    stroke="none"
                    pointerEvents="all"
                  >
                    <title>{mark.label}</title>
                  </rect>
                )}
                {pos.leader && (
                  <line
                    x1={pos.leader.x1}
                    y1={pos.leader.y1}
                    x2={pos.leader.x2}
                    y2={pos.leader.y2}
                    stroke={color}
                    strokeWidth="1"
                    strokeOpacity=".45"
                    strokeDasharray="3 2"
                  />
                )}
                {plan.lines.map((line, lineIndex) => (
                  <FigureLabel
                    key={lineIndex}
                    text={line}
                    fitted={plan.fitted[lineIndex]}
                    x={pos.x}
                    y={pos.y + lineIndex * SKETCH_LABEL_LINE_HEIGHT * scale}
                    fill={color}
                    haloWidth={4.5}
                    textAnchor={pos.anchor}
                    fontSize={labelFontSize}
                    maxWidth={pos.maxWidth}
                    fontWeight={550}
                  />
                ))}
              </g>
            )
          })}
        </g>
        <g className="sketch-handles">
          {valid.map(({ index: i, mark, color, x, y, a, b, cx, cy, handle, motion }) =>
            handle ? (
              <g
                key={i}
                className="move-mark"
                data-motion={motion}
                tabIndex={0}
                role="slider"
                aria-label={(mark.label ?? 'Draggable part') + ' — drag, arrow keys, or use the slider'}
                aria-valuemin={control.min}
                aria-valuemax={control.max}
                aria-valuenow={value}
                aria-valuetext={(mark.label ?? 'Draggable part') + ' at ' + String(+value.toPrecision(4))}
                onPointerDown={(e) => begin(e, mark, x, y)}
                onPointerMove={move}
                onKeyDown={nudge}
                onLostPointerCapture={() => {
                  drag.current = undefined
                }}
              >
                <circle className="move-hit" cx={x} cy={y} r="21" fill="transparent" stroke="none" pointerEvents="all" />
                <circle
                  className="move-ring"
                  cx={x}
                  cy={y}
                  r="13"
                  fill="none"
                  stroke={color}
                  strokeWidth="1.8"
                  strokeDasharray="3 3"
                  pointerEvents="none"
                />
                <g className="move-grip" aria-hidden="true" pointerEvents="none">
                  <circle cx={x} cy={y} r="9" fill="var(--canvas)" stroke={color} strokeWidth="1.6" />
                  <path
                    d={`M${x - 3} ${y}h0.01M${x + 3} ${y}h0.01M${x} ${y - 3}h0.01M${x} ${y + 3}h0.01`}
                    fill="none"
                    stroke={color}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </g>
                {mark.kind === 'dot' && (
                  <circle className="move-body" cx={x} cy={y} r={a} fill="transparent" stroke="none" pointerEvents="all" />
                )}
                {mark.kind === 'ring' && (
                  <circle
                    className="move-body"
                    cx={x}
                    cy={y}
                    r={a}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="20"
                    pointerEvents="stroke"
                  />
                )}
                {mark.kind === 'box' && (
                  <rect
                    className="move-body"
                    x={x}
                    y={y}
                    width={a}
                    height={b}
                    rx={4}
                    fill="transparent"
                    stroke="none"
                    pointerEvents="all"
                  />
                )}
                {mark.kind === 'quad' && (
                  <path
                    className="move-body"
                    d={`M${x} ${y}Q${cx} ${cy} ${a} ${b}`}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="20"
                    pointerEvents="stroke"
                  />
                )}
                {(mark.kind === 'line' || mark.kind === 'arrow') && (
                  <line
                    className="move-body"
                    x1={x}
                    y1={y}
                    x2={a}
                    y2={b}
                    stroke="transparent"
                    strokeWidth="20"
                    pointerEvents="stroke"
                  />
                )}
              </g>
            ) : null,
          )}
        </g>
      </Illustration>
      <small>
        <MathText>{block.label}</MathText>
        {movable ? ' · Drag a moving part, use the slider, or press arrow keys' : ''}
      </small>
    </div>
  )
}
