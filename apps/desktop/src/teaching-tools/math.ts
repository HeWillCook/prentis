import type { Activity, Work } from '../contracts'
type Family = Extract<Activity, { kind: 'plot' }>['family']

// Abramowitz & Stegun 26.2.17. Absolute error below 7.5e-8.
export function normal(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const tail =
    (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) *
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return z < 0 ? tail : 1 - tail
}
// Normal density and the area of a normal interval (null is an infinite end).
export function normalDensity(mean: number, sd: number, x: number): number | undefined {
  if (!(sd > 0) || !Number.isFinite(mean) || !Number.isFinite(sd) || !Number.isFinite(x)) return undefined
  const z = (x - mean) / sd
  const density = Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI))
  return Number.isFinite(density) ? density : undefined
}
export function normalArea(mean: number, sd: number, from: number | null, to: number | null): number | undefined {
  if (!(sd > 0) || !Number.isFinite(mean) || !Number.isFinite(sd)) return undefined
  if ((from !== null && !Number.isFinite(from)) || (to !== null && !Number.isFinite(to))) return undefined
  if (from !== null && to !== null && from > to) return undefined
  const low = from === null ? 0 : normal((from - mean) / sd)
  const high = to === null ? 1 : normal((to - mean) / sd)
  return Math.min(1, Math.max(0, high - low))
}
// Walk the pmf from the lighter tail so the starting mass cannot underflow when p is near 1.
function binomialMass(n: number, p: number): number[] {
  if (p > 0.5) return binomialMass(n, 1 - p).reverse()
  let mass = (1 - p) ** n
  return Array.from({ length: n + 1 }, (_, k) => {
    if (k) mass *= (((n - k + 1) / k) * p) / (1 - p)
    return mass
  })
}
export function distribution(family: Family, a: number, b: number, x: number) {
  const discrete = family === 'binomial' || family === 'poisson'
  const min = family === 'normal' ? a - 4 * b : 0
  const max =
    family === 'normal'
      ? a + 4 * b
      : family === 'binomial'
        ? a
        : family === 'poisson'
          ? Math.ceil(a + 5 * Math.sqrt(a) + 4)
          : 6 / a
  const n = discrete ? max : 200
  const pmf = family === 'binomial' ? binomialMass(a, b) : []
  let mass = Math.exp(-a)
  const points = Array.from({ length: n + 1 }, (_, k) => {
    const value = discrete ? k : min + (k * (max - min)) / n
    if (family === 'poisson' && k) mass *= a / k
    const y =
      family === 'normal'
        ? Math.exp(-0.5 * ((value - a) / b) ** 2) / (b * Math.sqrt(2 * Math.PI))
        : family === 'exponential'
          ? a * Math.exp(-a * value)
          : family === 'binomial'
            ? pmf[k]!
            : mass
    return { x: value, y }
  })
  let area =
    family === 'normal'
      ? normal((x - a) / b)
      : family === 'exponential'
        ? -Math.expm1(-a * Math.max(0, x))
        : points.reduce((sum, p) => sum + (p.x <= x ? p.y : 0), 0)
  if (family === 'poisson' && x > max) {
    for (let k = max + 1; k <= x && mass > 1e-18; k++) {
      mass *= a / k
      area += mass
    }
  }
  return { points, min, max, discrete, area: Math.min(1, area) }
}

// Exact IVP solution y' = ay + b, y(0) = initial.
export function trajectory(a: number, b: number, initial: number, t: number) {
  return a === 0 ? initial + b * t : initial + ((a * initial + b) * Math.expm1(a * t)) / a
}

export function plotValues(tool: Extract<Activity, { kind: 'plot' }>, work: Work) {
  const [a, b, x] = work.params ?? [tool.a, tool.b, tool.x]
  const sample = tool.family === 'normal' ? (work.sample ?? tool.sample ?? 1) : 1
  const tail = work.tail ?? tool.tail ?? 'left'
  const spread = b / Math.sqrt(sample)
  const stats = distribution(tool.family, a, spread, x)
  const upper =
    tool.family === 'normal'
      ? normal((a - x) / spread)
      : tool.family === 'exponential'
        ? Math.exp(-a * Math.max(0, x))
        : 1 - stats.area
  return { ...stats, a, b, x, sample, spread, tail, area: tail === 'left' ? stats.area : upper }
}

export function navigateWork(work: Work, index: number): Work {
  const responses: NonNullable<Work['responses']> = {
    ...work.responses,
    [work.index]: { input: work.input, shown: work.shown },
  }
  return { index, responses, input: responses[index]?.input ?? '', shown: responses[index]?.shown ?? false }
}

type Baseline = NonNullable<import('../contracts').SavedHelp['base']>
type Curve = { value: number; points: { x: number; y: number }[]; spread?: number; slope?: number }

// Give both curves one coordinate system. Sample each normal curve across
// its own support so even a much narrower peak is represented.
export function comparison(base: Baseline, variation: number) {
  function curve(value: number): Curve {
    if (base.kind === 'normal') {
      const spread = base.sd / Math.sqrt(value)
      return { value, spread, points: distribution('normal', base.mean, spread, base.mean).points }
    }
    const { a, b } = base
    const end = Math.min(5, 3 / Math.max(0.001, Math.abs(a)))
    const points = Array.from({ length: 101 }, (_, i) => {
      const x = (i * end) / 100
      return { x, y: trajectory(a, b, value, x) }
    })
    return { value, points, slope: a * value + b }
  }
  const series: [Curve, Curve] = [
    curve(base.kind === 'normal' ? base.sample : base.initial),
    curve(variation),
  ]
  const points = series.flatMap((s) => s.points)
  const low = base.kind === 'normal' ? 0 : Math.min(...points.map((p) => p.y))
  const high = Math.max(...points.map((p) => p.y))
  const pad = base.kind === 'normal' ? 0 : Math.max((high - low) * 0.08, 0.001)
  return {
    series,
    low: low - pad,
    high: high + pad,
    min: Math.min(...points.map((p) => p.x)),
    max: Math.max(...points.map((p) => p.x)),
  }
}
