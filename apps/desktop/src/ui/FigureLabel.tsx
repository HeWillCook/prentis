import { HaloText } from './HaloText'
import {
  fitSketchLabelRuns,
  sketchLabelLayout,
  SKETCH_LABEL_FONT_SIZE,
  SKETCH_LABEL_MAX_TEXT_WIDTH,
} from './sketchLabel'

type Props = {
  text: string
  x: number
  y: number
  fill: string
  textAnchor?: 'start' | 'middle' | 'end'
  fontSize?: number | string
  /** Font size used for geometric estimates when the rendered size comes from CSS. */
  metricFontSize?: number
  fontWeight?: number
  halo?: string
  haloWidth?: number
  className?: string
  extra?: Record<string, string | number | boolean | undefined>
  maxWidth?: number
}

// SVG figure labels share one text path: overlines, subscripts/superscripts and simple
// `$…$` math commands are laid out as runs, and overlines are drawn as explicit geometry so
// both halo layers stay structurally identical.
export function FigureLabel({
  text,
  x,
  y,
  fill,
  textAnchor,
  fontSize = SKETCH_LABEL_FONT_SIZE,
  metricFontSize,
  fontWeight,
  halo,
  haloWidth = 4,
  className,
  extra,
  maxWidth = SKETCH_LABEL_MAX_TEXT_WIDTH,
}: Props) {
  const fit = fitSketchLabelRuns(text, maxWidth)
  const layout = sketchLabelLayout(fit.runs, {
    x,
    y,
    fontSize: metricFontSize ?? (typeof fontSize === 'number' ? fontSize : SKETCH_LABEL_FONT_SIZE),
    textAnchor,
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
