import { useLayoutEffect, useRef, useState } from 'react'
import { HaloText } from './HaloText'
import {
  fitSketchLabelRuns,
  measureSketchLabelBoxes,
  sketchLabelLayout,
  SKETCH_LABEL_FONT_SIZE,
  SKETCH_LABEL_MAX_TEXT_WIDTH,
  type FittedSketchLabel,
  type MeasurableTextElement,
  type MeasuredRunBox,
} from './sketchLabel'

type Props = {
  text: string
  x: number
  y: number
  fill: string
  textAnchor?: 'start' | 'middle' | 'end'
  /** Rendered font size in SVG user units: one metric source for overlines, width and placement. */
  fontSize?: number
  fontWeight?: number
  halo?: string
  haloWidth?: number
  className?: string
  extra?: Record<string, string | number | boolean | undefined>
  maxWidth?: number
  /** Already-fitted runs and lines; when present, render exactly this without fitting again. */
  fitted?: FittedSketchLabel
}

// SVG figure labels share one text path: overlines, subscripts/superscripts and simple
// `$…$` math commands are laid out as runs, and overlines are drawn as explicit geometry so
// both halo layers stay structurally identical. After mount the real run advances are
// measured; the estimate stays only as the fallback where metrics are unavailable.
export function FigureLabel({
  text,
  x,
  y,
  fill,
  textAnchor,
  fontSize = SKETCH_LABEL_FONT_SIZE,
  fontWeight,
  halo,
  haloWidth = 4,
  className,
  extra,
  maxWidth = SKETCH_LABEL_MAX_TEXT_WIDTH,
  fitted,
}: Props) {
  const fit = fitted ?? fitSketchLabelRuns(text, maxWidth, fontSize)
  const topRef = useRef<SVGTextElement>(null)
  const runsKey = fit.runs
    .map((run) => `${run.script ?? ''}${run.overline ? 'o' : ''}${run.bold ? 'b' : ''}:${run.text}`)
    .join('\u0001')
  const measurementKey = `${text}\u0000${runsKey}\u0000${maxWidth}\u0000${fontSize}\u0000${x}\u0000${y}\u0000${textAnchor ?? 'start'}`
  const [measured, setMeasured] = useState<{ key: string; boxes: MeasuredRunBox[] } | undefined>(undefined)

  useLayoutEffect(() => {
    const node = topRef.current
    if (!node) return
    const spans = [...node.querySelectorAll('tspan')]
    if (spans.length !== fit.runs.length) return
    const boxes = measureSketchLabelBoxes(spans as unknown as ArrayLike<MeasurableTextElement>, {
      x,
      textAnchor,
    })
    if (!boxes) {
      setMeasured((previous) => (previous ? undefined : previous))
      return
    }
    setMeasured((previous) => {
      if (
        previous?.key === measurementKey &&
        previous.boxes.length === boxes.length &&
        previous.boxes.every(
          (box, index) =>
            Math.abs(box.x - boxes[index]!.x) < 0.01 && Math.abs(box.width - boxes[index]!.width) < 0.01,
        )
      ) {
        return previous
      }
      return { key: measurementKey, boxes }
    })
  }, [measurementKey, fit.runs.length, x, textAnchor])

  const layout = sketchLabelLayout(fit.runs, {
    x,
    y,
    fontSize,
    textAnchor,
    measured: measured?.key === measurementKey ? measured.boxes : undefined,
  })
  const haloColor = halo ?? 'var(--label-halo, var(--canvas))'
  return (
    <HaloText
      x={x}
      y={y}
      fill={fill}
      halo={haloColor}
      haloWidth={haloWidth}
      className={className}
      textAnchor={textAnchor}
      fontSize={fontSize}
      fontWeight={fontWeight}
      extra={extra}
      topRef={topRef}
      decorations={(layer) =>
        layout.overlines.map((line, index) => (
          <line
            key={index}
            className="figure-overline"
            data-overline-line={layer === 'halo' ? 'halo' : 'top'}
            aria-hidden={layer === 'halo' ? 'true' : undefined}
            x1={line.x1}
            x2={line.x2}
            y1={line.y}
            y2={line.y}
            fill="none"
            stroke={layer === 'halo' ? haloColor : fill}
            strokeWidth={layer === 'halo' ? haloWidth : Math.max(1, line.fontSize * 0.085)}
            strokeLinecap="round"
          />
        ))
      }
    >
      {layout.runs.map((run, index) => (
        <tspan
          key={index}
          dy={run.dy}
          fontSize={run.script ? '0.72em' : undefined}
          fontWeight={run.bold ? 700 : undefined}
          data-script={run.script}
          data-overline={run.overline ? 'true' : undefined}
          data-run-x={run.x.toFixed(2)}
          data-run-width={run.width.toFixed(2)}
        >
          {run.text}
        </tspan>
      ))}
    </HaloText>
  )
}
