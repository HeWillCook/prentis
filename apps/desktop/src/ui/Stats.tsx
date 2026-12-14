import { useEffect, useId, useState, type CSSProperties } from 'react'
import type { Canvas, Formula } from '../contracts'
import { calculate, normalArea, normalDensity } from '../teaching-tools'
import { useAccessScale } from './accessScale'
import { FigureLabel } from './FigureLabel'
import { HaloText } from './HaloText'
import { Illustration } from './Illustration'
import { MathText } from './MathText'
import {
  pigmentColor,
  pigmentFillColor,
  resolveShadePigments,
  shadeFillOpacity,
  type FigurePigment,
} from './figureColors'
import { fitSketchLabelRuns, sketchLabelWidth } from './sketchLabel'
import './stats.css'

type StatsBlock = Extract<Canvas['blocks'][number], { kind: 'stats' }>
type Coord = number | Formula
type StatsColor = 'mint' | 'gold' | 'clay' | 'violet' | 'ink' | 'sky'
type FigureColor = string

const W = 520
const LEFT = 54
const RIGHT = 466
const TOP_BASE = 18
const TOP_LABELED = 30
const PLOT_H = 154
const SHORT_PLOT_H = 34
const ROW_H = 32
const SHADE_PATTERNS = ['hatch', 'dots', 'cross'] as const
type ShadePattern = (typeof SHADE_PATTERNS)[number]
export type ShadeStyle = { pattern: ShadePattern; tone: number }

/** Pick each region's pattern by per-pigment occurrence and its tone by occurrence count. */
export function shadeStyles(pigments: FigurePigment[]): ShadeStyle[] {
  const perPigment = new Map<FigurePigment, { count: number; patterns: Set<ShadePattern> }>()
  const patternCounts = new Map<ShadePattern, number>()
  return pigments.map((pigment) => {
    const state = perPigment.get(pigment) ?? { count: 0, patterns: new Set<ShadePattern>() }
    const tone = state.count
    const unused = SHADE_PATTERNS.filter((pattern) => !state.patterns.has(pattern))
    const candidates = unused.length ? unused : SHADE_PATTERNS
    const pattern = candidates.reduce(
      (best, candidate) =>
        (patternCounts.get(candidate) ?? 0) < (patternCounts.get(best) ?? 0) ? candidate : best,
      candidates[0]!,
    )
    state.count = tone + 1
    state.patterns.add(pattern)
    perPigment.set(pigment, state)
    patternCounts.set(pattern, (patternCounts.get(pattern) ?? 0) + 1)
    return { pattern, tone }
  })
}

const SHADE_LABEL_FONT_SIZE = 10.5
const SHADE_LABEL_MAX_WIDTH = 180
// Auto domains stay within the contract's finite number range.
const DOMAIN_LIMIT = 10000

function pigment(color: StatsColor | undefined, fallback: StatsColor = 'mint'): FigureColor {
  return pigmentColor(color ?? fallback)
}

function coordinate(value: Coord, t: number): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  const result = calculate(value, t)
  return result !== undefined && Number.isFinite(result) ? result : undefined
}

function niceStep(span: number): number {
  const raw = span / 5
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const nice = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10
  return nice * mag
}

function niceTicks(min: number, max: number) {
  const step = niceStep(max - min)
  const start = Math.ceil((min - step * 1e-9) / step) * step
  const ticks: number[] = []
  for (let v = start; v <= max + step * 1e-9 && ticks.length < 12; v += step) {
    ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v)
  }
  return { step, ticks }
}

function tickText(n: number, step: number): string {
  const decimals = Math.max(0, Math.min(8, -Math.floor(Math.log10(step))))
  return String(+n.toFixed(decimals))
}

function shortNumber(n: number): string {
  return String(+n.toPrecision(5))
}

function endpointNumber(n: number): string {
  return String(+n.toPrecision(4))
}

function formatReadout(value: number | undefined, format: 'percent' | 'number'): string {
  if (value === undefined || !Number.isFinite(value)) return '—'
  if (format === 'percent') {
    const pct = value * 100
    if (!Number.isFinite(pct)) return '—'
    const rounded = pct.toFixed(2)
    if (pct !== 0 && Number(rounded) === 0) return pct > 0 ? '<0.01%' : '>−0.01%'
    return rounded + '%'
  }
  return String(+value.toPrecision(4))
}

function swatchStyle(color: FigureColor): CSSProperties {
  return { '--swatch': color } as CSSProperties
}

// The `shades` readout sums the union of the listed intervals on one curve: overlaps are
// merged before integrating so two overlapping regions are never double-counted. A list
// spanning more than one curve has no single area and renders as "—" (`complement` is
// always 1 − one shade's area).
function unionArea(
  curve: { mean: number; sd: number },
  regions: { from: number | null; to: number | null }[],
): number | undefined {
  const sorted = [...regions].sort((a, b) => {
    const aStart = a.from === null ? -Infinity : a.from
    const bStart = b.from === null ? -Infinity : b.from
    return aStart - bStart
  })
  const merged: { from: number | null; to: number | null }[] = []
  for (const region of sorted) {
    const last = merged[merged.length - 1]
    if (!last) {
      merged.push({ from: region.from, to: region.to })
      continue
    }
    const start = region.from === null ? -Infinity : region.from
    const end = last.to === null ? Infinity : last.to
    if (last.to === null || start <= end) {
      if (last.to === null || region.to === null) last.to = null
      else last.to = Math.max(last.to, region.to)
    } else {
      merged.push({ from: region.from, to: region.to })
    }
  }
  let total = 0
  for (const interval of merged) {
    const area = normalArea(curve.mean, curve.sd, interval.from, interval.to)
    if (area === undefined) return undefined
    total += area
  }
  return Math.min(1, Math.max(0, total))
}

function buildStats(block: StatsBlock, value: number, accessScale = 1) {
  const scale = Number.isFinite(accessScale) && accessScale > 0 ? accessScale : 1
  const shadeFontSize = SHADE_LABEL_FONT_SIZE * scale
  const shadeMaxWidth = SHADE_LABEL_MAX_WIDTH * scale
  const curves = (block.curves ?? []).map((curve, index) => {
    const mean = coordinate(curve.mean, value)
    const sd = coordinate(curve.sd, value)
    if (mean === undefined || sd === undefined || !(sd > 0)) return undefined
    const tone = curve.color ?? (['violet', 'gold', 'clay'] as const)[index % 3]!
    return {
      index,
      label: curve.label,
      mean,
      sd,
      pigment: tone,
      color: pigment(tone),
    }
  })
  const shadeEntries = (block.shade ?? []).map((region, index) => {
    const curve = curves[region.curve]
    if (!curve) return undefined
    const from = region.from === null ? null : coordinate(region.from, value)
    const to = region.to === null ? null : coordinate(region.to, value)
    if (from === undefined || to === undefined) return undefined
    if (from !== null && to !== null && from >= to) return undefined
    const area = normalArea(curve.mean, curve.sd, from, to)
    if (area === undefined) return undefined
    return {
      index,
      curve,
      from,
      to,
      area,
      label: region.label,
      requested: region.color as FigurePigment | undefined,
      fallback: curve.pigment,
    }
  })
  const validShadeEntries = shadeEntries.filter((s): s is NonNullable<typeof s> => !!s)
  const effectiveShadePigments = resolveShadePigments(
    validShadeEntries.map((region) => region.requested),
    validShadeEntries.map((region) => region.fallback),
  )
  const styles = shadeStyles(effectiveShadePigments)
  const shades = validShadeEntries.map((region, i) => {
    const tone = effectiveShadePigments[i]!
    return {
      ...region,
      pigment: tone,
      color: pigment(tone),
      fillColor: pigmentFillColor(tone),
      ...styles[i]!,
    }
  })
  const lines = (block.lines ?? []).flatMap((line, index) => {
    const at = coordinate(line.at, value)
    if (at === undefined) return []
    return [{ index, at, label: line.label, color: pigment(line.color, 'ink') }]
  })
  const intervals = (block.intervals ?? []).flatMap((interval, index) => {
    const center = coordinate(interval.center, value)
    const half = coordinate(interval.half, value)
    if (center === undefined || half === undefined || half < 0) return []
    const from = center - half
    const to = center + half
    if (!Number.isFinite(from) || !Number.isFinite(to)) return []
    return [{
      index,
      label: interval.label,
      center,
      half,
      from,
      to,
      color: pigment(interval.color, (['mint', 'gold', 'violet', 'clay'] as const)[index % 4]!),
    }]
  })
  const validCurves = curves.filter((c): c is NonNullable<typeof c> => !!c)

  // Domain: explicit x, else the span of curves (±4 sd) plus any lines and intervals,
  // clamped to the finite range the contract allows so huge means or tiny spreads
  // cannot turn path coordinates into NaN/Infinity.
  let xmin: number
  let xmax: number
  if (block.x) {
    xmin = block.x.min
    xmax = block.x.max
    if (!Number.isFinite(xmin) || !Number.isFinite(xmax) || xmin >= xmax) {
      return { error: 'The figure is undefined here. Try another setting.' }
    }
  } else {
    let lo = Infinity
    let hi = -Infinity
    for (const curve of validCurves) {
      lo = Math.min(lo, curve.mean - 4 * curve.sd)
      hi = Math.max(hi, curve.mean + 4 * curve.sd)
    }
    for (const line of lines) {
      lo = Math.min(lo, line.at)
      hi = Math.max(hi, line.at)
    }
    for (const interval of intervals) {
      lo = Math.min(lo, interval.from)
      hi = Math.max(hi, interval.to)
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      return { error: 'The figure is undefined here. Try another setting.' }
    }
    lo = Math.max(-DOMAIN_LIMIT, Math.min(DOMAIN_LIMIT, lo))
    hi = Math.max(-DOMAIN_LIMIT, Math.min(DOMAIN_LIMIT, hi))
    if (hi - lo < 1e-9) {
      lo = Math.max(-DOMAIN_LIMIT, lo - 1)
      hi = Math.min(DOMAIN_LIMIT, hi + 1)
    }
    if (!(hi > lo)) return { error: 'The figure is undefined here. Try another setting.' }
    xmin = lo
    xmax = hi
  }
  const px = (x: number) => LEFT + ((x - xmin) / (xmax - xmin)) * (RIGHT - LEFT)

  const top = block.x?.label ? TOP_LABELED : TOP_BASE
  const plotH = validCurves.length ? PLOT_H : SHORT_PLOT_H
  const axisY = top + plotH
  const maxDensity = Math.max(
    0,
    ...validCurves.map((c) => {
      const density = normalDensity(c.mean, c.sd, c.mean)
      return density !== undefined && Number.isFinite(density) ? density : 0
    }),
  )
  const py = (density: number) => axisY - (maxDensity > 0 ? (density / maxDensity) * (plotH - 6) : 0)

  const curvePath = (mean: number, sd: number) => {
    const steps = 160
    let path = ''
    for (let i = 0; i <= steps; i++) {
      const x = xmin + ((xmax - xmin) * i) / steps
      const density = normalDensity(mean, sd, x) ?? 0
      const X = px(x)
      const Y = py(density)
      if (!Number.isFinite(X) || !Number.isFinite(Y)) return ''
      path += (i === 0 ? 'M' : 'L') + X.toFixed(2) + ' ' + Y.toFixed(2)
    }
    return path
  }

  const shadePath = (curve: NonNullable<(typeof curves)[number]>, from: number | null, to: number | null) => {
    const a = from === null ? xmin : Math.max(xmin, from)
    const b = to === null ? xmax : Math.min(xmax, to)
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return ''
    const steps = 96
    let path = `M${px(a).toFixed(2)} ${axisY}`
    for (let i = 0; i <= steps; i++) {
      const x = a + ((b - a) * i) / steps
      const density = normalDensity(curve.mean, curve.sd, x) ?? 0
      const X = px(x)
      const Y = py(density)
      if (!Number.isFinite(X) || !Number.isFinite(Y)) return ''
      path += `L${X.toFixed(2)} ${Y.toFixed(2)}`
    }
    path += `L${px(b).toFixed(2)} ${axisY}Z`
    return path
  }

  const visibleLines = lines.filter((line) => line.at >= xmin && line.at <= xmax)
  // Stagger axis values so two close critical lines do not overprint each other.
  const lineRows: { line: (typeof visibleLines)[number]; x: number; row: number }[] = []
  const lastX: number[] = []
  for (const line of visibleLines) {
    const x = px(line.at)
    let row = 0
    while (row < lastX.length && Math.abs(x - (lastX[row] ?? -Infinity)) < 42) row++
    lastX[row] = x
    lineRows.push({ line, x, row })
  }
  const maxLineRow = lineRows.reduce((max, item) => Math.max(max, item.row), 0)
  const tickBottom = axisY + 30
  const lineBottom = lineRows.length ? axisY + 38 + maxLineRow * 15 : tickBottom
  const visibleIntervals = intervals.filter((interval) => interval.to >= xmin && interval.from <= xmax)
  const intervalTop = visibleIntervals.length
    ? (lineRows.length ? lineBottom : axisY + 34) + 8
    : 0
  const height = visibleIntervals.length
    ? intervalTop + visibleIntervals.length * ROW_H + 4
    : Math.max(axisY + 34, lineBottom)
  const { step: tickStep, ticks } = niceTicks(xmin, xmax)

  const readoutRows = (block.readouts ?? []).map((readout, index) => {
    let raw: number | undefined
    let fallbackColor: FigureColor = 'var(--mint)'
    const of = readout.of
    if ('formula' in of) {
      raw = calculate(of.formula, value)
      if (raw !== undefined && !Number.isFinite(raw)) raw = undefined
    } else if ('shade' in of) {
      const region = shades.find((s) => s.index === of.shade)
      raw = region?.area
      if (region) fallbackColor = region.color
    } else if ('complement' in of) {
      const region = shades.find((s) => s.index === of.complement)
      raw = region ? 1 - region.area : undefined
      if (region) fallbackColor = region.color
    } else {
      const regions = of.shades.map((i) => shades.find((s) => s.index === i))
      if (regions.every((s) => !!s)) {
        const first = regions[0]!
        if (regions.every((region) => region!.curve.index === first.curve.index)) {
          raw = unionArea(first.curve, regions)
          fallbackColor = first.color
        }
      }
    }
    const format = readout.format ?? ('formula' in of ? 'number' : 'percent')
    const text = formatReadout(raw, format)
    return {
      index,
      label: readout.label,
      text,
      color: readout.color ? pigment(readout.color) : fallbackColor,
    }
  })

  // Direct labels sit at the densest visible part of each shaded band, clamped inside the
  // band. If every in-band slot collides, the label moves just outside the band with a short
  // leader line instead of being dropped.
  const placedShadeLabels: { l: number; r: number; t: number; b: number }[] = []
  const countCollisions = (box: { l: number; r: number; t: number; b: number }) =>
    placedShadeLabels.filter(
      (other) => box.l < other.r + 4 && box.r > other.l - 4 && box.t < other.b + 2 && box.b > other.t - 2,
    ).length
  const collidesWithPlaced = (box: { l: number; r: number; t: number; b: number }) => countCollisions(box) > 0
  const boxForLabel = (x: number, y: number, width: number) => ({
    l: x - width / 2,
    r: x + width / 2,
    t: y - 11,
    b: y + 3,
  })
  type ShadeLabel = {
    index: number
    x: number
    y: number
    color: FigureColor
    label: string
    maxWidth: number
    leader?: { x1: number; y1: number; x2: number; y2: number }
  }
  const shadeLabels: ShadeLabel[] = shades.flatMap((region): ShadeLabel[] => {
    const from = Math.max(xmin, region.from ?? xmin)
    const to = Math.min(xmax, region.to ?? xmax)
    if (!(to > from)) return []
    const x1 = px(from)
    const x2 = px(to)
    if (!Number.isFinite(x1) || !Number.isFinite(x2) || x2 - x1 < 14) return []
    let peakX = from
    let peakDensity = -Infinity
    const steps = 64
    for (let i = 0; i <= steps; i++) {
      const x = from + ((to - from) * i) / steps
      const density = normalDensity(region.curve.mean, region.curve.sd, x)
      if (density !== undefined && Number.isFinite(density) && density > peakDensity) {
        peakDensity = density
        peakX = x
      }
    }
    if (!Number.isFinite(peakDensity)) return []
    const peakY = py(peakDensity)
    if (!Number.isFinite(peakY)) return []
    const bandTop = Math.min(peakY, axisY)
    // Placement and truncation share this one clamped width at the rendered font size.
    const width = Math.min(shadeMaxWidth, sketchLabelWidth(region.label, SHADE_LABEL_FONT_SIZE) * scale)
    const left = px(from)
    const right = px(to)
    const clampX = (x: number) => {
      const min = left + width / 2
      const max = right - width / 2
      return min <= max ? Math.min(max, Math.max(min, x)) : (left + right) / 2
    }
    const minY = bandTop + 2
    const maxY = axisY - 3
    const baseY = minY <= maxY ? Math.min(maxY, Math.max(minY, bandTop + 12)) : (bandTop + axisY) / 2
    const baseX = clampX(px(peakX))
    const candidates: { x: number; y: number }[] = [{ x: baseX, y: baseY }]
    for (const dx of [width + 6, -(width + 6)]) candidates.push({ x: clampX(baseX + dx), y: baseY })
    if (maxY - minY >= 26) {
      for (const dy of [-14, 14]) {
        const y = Math.min(maxY, Math.max(minY, baseY + dy))
        candidates.push({ x: baseX, y })
      }
    }
    for (const candidate of candidates) {
      const box = boxForLabel(candidate.x, candidate.y, width)
      if (collidesWithPlaced(box)) continue
      placedShadeLabels.push(box)
      return [{
        index: region.index,
        x: candidate.x,
        y: candidate.y,
        color: region.color,
        label: region.label,
        maxWidth: width,
        leader: undefined,
      }]
    }

    const anchor = { x: px(peakX), y: peakY }
    const clampOutsideX = (center: number) => {
      const min = 6 + width / 2
      const max = W - 6 - width / 2
      return min <= max ? Math.min(max, Math.max(min, center)) : W / 2
    }
    const fallbackCandidates: { x: number; y: number }[] = [
      { x: clampOutsideX(left - width / 2 - 6), y: baseY },
      { x: clampOutsideX(right + width / 2 + 6), y: baseY },
      { x: clampX(baseX), y: Math.max(top + 11, bandTop - 6) },
      { x: clampOutsideX(left - width / 2 - 24), y: Math.max(top + 11, bandTop - 6) },
      { x: clampOutsideX(right + width / 2 + 24), y: Math.max(top + 11, bandTop - 6) },
    ]
    let chosen = fallbackCandidates[0]!
    let chosenBox = boxForLabel(chosen.x, chosen.y, width)
    let fewestCollisions = countCollisions(chosenBox)
    for (const candidate of fallbackCandidates.slice(1)) {
      const box = boxForLabel(candidate.x, candidate.y, width)
      if (!collidesWithPlaced(box)) {
        chosen = candidate
        chosenBox = box
        fewestCollisions = 0
        break
      }
      const collisions = countCollisions(box)
      if (collisions < fewestCollisions) {
        fewestCollisions = collisions
        chosen = candidate
        chosenBox = box
      }
    }
    placedShadeLabels.push(chosenBox)
    const lx = Math.max(chosenBox.l, Math.min(chosenBox.r, anchor.x))
    const ly = Math.max(chosenBox.t, Math.min(chosenBox.b, anchor.y))
    return [{
      index: region.index,
      x: chosen.x,
      y: chosen.y,
      color: region.color,
      label: region.label,
      maxWidth: width,
      leader: { x1: anchor.x, y1: anchor.y, x2: lx, y2: ly },
    }]
  })

  // Accessible text description, debounced so dragging the slider does not chatter.
  const description = [
    block.label,
    ...readoutRows.map((r) => r.label + ' ' + r.text),
    ...lines.map((line) => line.label + ' ' + shortNumber(line.at)),
  ].join('. ')

  const shadePattern = (regionIndex: number) => SHADE_PATTERNS[regionIndex % SHADE_PATTERNS.length]!
  const legendItems: {
    key: string
    label: string
    color: FigureColor
    kind: 'curve' | 'shade' | 'line' | 'interval'
    pattern?: (typeof SHADE_PATTERNS)[number]
  }[] = [
    ...validCurves.map((curve) => ({ key: `curve-${curve.index}`, label: curve.label, color: curve.color, kind: 'curve' as const, pattern: undefined })),
    ...shades.map((region) => ({
      key: `shade-${region.index}`,
      label: region.label,
      color: region.fillColor,
      kind: 'shade' as const,
      pattern: region.pattern,
    })),
    ...lines.map((line) => ({ key: `line-${line.index}`, label: line.label, color: line.color, kind: 'line' as const, pattern: undefined })),
    ...visibleIntervals.map((interval) => ({ key: `interval-${interval.index}`, label: interval.label, color: interval.color, kind: 'interval' as const, pattern: undefined })),
  ].filter(
    (item, index, all) =>
      all.findIndex(
        (other) =>
          other.kind === item.kind &&
          other.label === item.label &&
          other.color === item.color &&
          other.pattern === item.pattern,
      ) === index,
  )

  return {
    validCurves,
    shades,
    shadeLabels,
    lines,
    lineRows,
    visibleIntervals,
    intervalTop,
    curvePath,
    shadePath,
    height,
    top,
    axisY,
    px,
    py,
    ticks,
    tickStep,
    readoutRows,
    description,
    legendItems,
    blockLabel: block.label,
    shadeFontSize,
    xLabel: block.x?.label,
    xmin,
    xmax,
  }
}

export function Stats({
  block,
  value,
  identity,
}: {
  block: StatsBlock
  value: number
  identity: string
}) {
  const scale = useAccessScale()
  const prepared = buildStats(block, value, scale)
  const description = 'error' in prepared ? block.label : prepared.description
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const [announced, setAnnounced] = useState(description)
  useEffect(() => {
    if (announced === description) return
    const timer = window.setTimeout(() => setAnnounced(description), 400)
    return () => window.clearTimeout(timer)
  }, [announced, description])

  if ('error' in prepared) return <p role="status">{prepared.error}</p>
  const {
    validCurves,
    shades,
    shadeLabels,
    lineRows,
    visibleIntervals,
    intervalTop,
    curvePath,
    shadePath,
    height,
    top,
    axisY,
    px,
    py,
    ticks,
    tickStep,
    readoutRows,
    legendItems,
    blockLabel,
    shadeFontSize,
    xLabel,
    xmin,
    xmax,
  } = prepared

  const patternFor = (region: { index: number; pattern: ShadePattern }) => ({
    id: `${uid}-shade-${region.index}`,
    kind: region.pattern,
  })

  return (
    <div className="stats-figure" data-stats="">
      <div className="stats-title">
        <MathText>{blockLabel}</MathText>
      </div>
      {legendItems.length > 0 && (
        <div className="stats-legend" role="group" aria-label="Legend">
          {legendItems.map((item) => (
            <span
              key={item.key}
              className={'stats-key is-' + item.kind}
              data-pattern={item.kind === 'shade' ? item.pattern : undefined}
              style={swatchStyle(item.color)}
            >
              <i aria-hidden="true" />
              <MathText>{item.label}</MathText>
            </span>
          ))}
        </div>
      )}
      <div className="drawing-sheet math-graph stats-sheet">
        <Illustration identity={identity} label={description} viewBox={`0 0 ${W} ${height}`} hideRedraw>
          <defs>
            {shades.map((region) => {
              const pattern = patternFor(region)
              return (
                <pattern
                  key={region.index}
                  id={pattern.id}
                  data-pattern={pattern.kind}
                  width="6"
                  height="6"
                  patternUnits="userSpaceOnUse"
                >
                  {pattern.kind === 'dots' ? (
                    <circle cx="2" cy="2" r="1.15" fill={region.fillColor} fillOpacity={region.tone ? '.95' : '.85'} />
                  ) : (
                    <path
                      d={pattern.kind === 'cross' ? 'M0 0H6M0 0V6' : 'M-1 5L5 -1M1 7L7 1'}
                      fill="none"
                      stroke={region.fillColor}
                      strokeWidth="1.25"
                      strokeOpacity={region.tone ? '.95' : '.8'}
                    />
                  )}
                </pattern>
              )
            })}
          </defs>
          {/* Axes and ticks */}
          <path d={`M${LEFT} ${axisY}H${RIGHT}`} stroke="var(--line)" fill="none" strokeWidth="1.3" />
          <path d={`M${LEFT} ${top}V${axisY}`} stroke="var(--line)" fill="none" strokeWidth="1.1" />
          {xLabel && (
            <HaloText x={(LEFT + RIGHT) / 2} y={top - 12} textAnchor="middle" fill="var(--muted)" className="stats-axis-title">
              {xLabel}
            </HaloText>
          )}
          {ticks.map((tick) => {
            const x = px(tick)
            return (
              <g key={tick}>
                <line x1={x} y1={axisY} x2={x} y2={axisY + 5} stroke="var(--line)" strokeWidth="1" />
                <HaloText
                  x={x}
                  y={axisY + 19}
                  textAnchor="middle"
                  fill="var(--muted)"
                  className="stats-tick"
                  extra={{ 'data-tick': '' }}
                >
                  {tickText(tick, tickStep)}
                </HaloText>
              </g>
            )
          })}
          {/* Shaded normal regions */}
          <g data-wash="">
            {shades.map((region) => {
              const path = shadePath(region.curve, region.from, region.to)
              if (!path) return null
              const pattern = patternFor(region)
              return (
                <g key={region.index}>
                  <path
                    data-shade={region.index}
                    data-tone={region.tone}
                    d={path}
                    fill={region.fillColor}
                    fillOpacity={shadeFillOpacity(region.tone)}
                    stroke="none"
                  />
                  <path
                    data-shade-hatch={pattern.kind}
                    d={path}
                    fill={`url(#${pattern.id})`}
                    stroke="none"
                    pointerEvents="none"
                  />
                </g>
              )
            })}
            {validCurves.map((curve) => {
              const path = curvePath(curve.mean, curve.sd)
              if (!path) return null
              return (
                <path
                  key={curve.index}
                  data-curve={curve.index}
                  d={path}
                  fill="none"
                  stroke={curve.color}
                  strokeWidth="2.3"
                />
              )
            })}
          </g>
          {/* Dashed vertical critical lines */}
          {lineRows.map(({ line, x }) => (
            <line
              key={line.index}
              data-line={line.index}
              x1={x}
              y1={top}
              x2={x}
              y2={axisY}
              stroke={line.color}
              strokeWidth="1.6"
              strokeDasharray="5 4"
              fill="none"
            />
          ))}
          {lineRows.map(({ line, x, row }) => (
            <HaloText
              key={line.index}
              x={Math.min(RIGHT - 2, Math.max(LEFT + 2, x))}
              y={axisY + 35 + row * 15}
              textAnchor="middle"
              fill={line.color}
              className="stats-line-value"
              extra={{ 'data-line-value': '' }}
            >
              {shortNumber(line.at)}
            </HaloText>
          ))}
          {/* Direct labels inside each shaded region so colour is never the only cue. */}
          {shadeLabels.map((label) => (
            <g key={label.index}>
              {fitSketchLabelRuns(label.label, label.maxWidth, shadeFontSize).truncated && <title>{label.label}</title>}
              {label.leader && (
                <line
                  className="stats-shade-leader"
                  data-shade-leader={label.index}
                  x1={label.leader.x1}
                  y1={label.leader.y1}
                  x2={label.leader.x2}
                  y2={label.leader.y2}
                  stroke={label.color}
                  strokeWidth="1"
                  strokeOpacity=".6"
                  strokeDasharray="3 2"
                />
              )}
              <FigureLabel
                text={label.label}
                x={label.x}
                y={label.y}
                textAnchor="middle"
                fill={label.color}
                fontSize={shadeFontSize}
                maxWidth={label.maxWidth}
                className="stats-shade-label"
                extra={{ 'data-shade-label': label.index }}
              />
            </g>
          ))}
          {/* Horizontal interval bars on the same real x axis */}
          {visibleIntervals.map((interval, index) => {
            const rowY = intervalTop + index * ROW_H
            const barY = rowY + 12
            const x1 = px(Math.max(xmin, interval.from))
            const x2 = px(Math.min(xmax, interval.to))
            return (
              <g key={interval.index} data-interval={interval.index}>
                <HaloText x={LEFT} y={rowY} fill={interval.color} className="stats-interval-label">
                  {interval.label}
                </HaloText>
                <line x1={x1} y1={barY} x2={x2} y2={barY} stroke={interval.color} strokeWidth="5" strokeLinecap="round" />
                <line x1={x1} y1={barY - 7} x2={x1} y2={barY + 7} stroke={interval.color} strokeWidth="2" />
                <line x1={x2} y1={barY - 7} x2={x2} y2={barY + 7} stroke={interval.color} strokeWidth="2" />
                <HaloText
                  x={Math.max(LEFT + 4, x1 - 5)}
                  y={barY + 3.5}
                  textAnchor="end"
                  fill={interval.color}
                  className="stats-endpoint"
                >
                  {endpointNumber(interval.from)}
                </HaloText>
                <HaloText
                  x={Math.min(RIGHT - 4, x2 + 5)}
                  y={barY + 3.5}
                  textAnchor="start"
                  fill={interval.color}
                  className="stats-endpoint"
                >
                  {endpointNumber(interval.to)}
                </HaloText>
              </g>
            )
          })}
        </Illustration>
      </div>
      {readoutRows.length > 0 && (
        <dl className="stats-readouts">
          {readoutRows.map((row) => (
            <div key={row.index} className="stats-readout" data-readout={row.label} style={swatchStyle(row.color)}>
              <dt><MathText>{row.label}</MathText></dt>
              <dd>{row.text}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="stats-live" role="status" aria-live="polite">{announced}</p>
    </div>
  )
}
