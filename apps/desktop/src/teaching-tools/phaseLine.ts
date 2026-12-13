import { collectVars, evaluateAst, parseMath } from './symbolic'

export type PhasePointKind = 'stable' | 'unstable' | 'semi-stable'
export type PhaseLineAnalysis =
  | {
      ok: true
      variable: string
      // Bottom of the line to the top, at the true roots.
      points: { at: number; kind: PhasePointKind }[]
      // One more interval than points, bottom to top; sign of y' there.
      intervals: { sign: 1 | -1 }[]
    }
  | { ok: false; reason: 'unreadable' | 'not-equilibrium' | 'missed-equilibrium' }

const SAMPLES = 63
// How far a declared equilibrium may sit from the true root (relative), so rounded decimals still count.
const SNAP = 1e-2
const SNAP_GRID = 200

/**
 * Work out a phase line for the autonomous equation y' = f(y) from f itself.
 * The teacher declares the equilibria (rounded decimals are fine); each is snapped
 * to the nearby root of f, then f must keep one sign between them (so none were
 * missed) across a window past the outer ones. The arrows and each equilibrium's
 * stability come from those signs. A mismatch is refused, never drawn.
 */
export function analyzePhaseLine({
  f,
  variable,
  points,
}: {
  f: string
  variable?: string
  points: number[]
}): PhaseLineAnalysis {
  const ast = parseMath(f)
  if (!ast) return { ok: false, reason: 'unreadable' }
  const vars = [...collectVars(ast)]
  const name = variable ?? (vars.length === 1 ? vars[0]! : 'y')
  if (vars.some((v) => v !== name)) return { ok: false, reason: 'unreadable' }
  const at = (y: number) => evaluateAst(ast, { [name]: y })

  const declared = [...new Set(points)].sort((a, b) => a - b)
  const lo = declared[0] ?? 0
  const hi = declared.at(-1) ?? 0
  // The window checked beyond the outer equilibria; one further away than this would go unnoticed.
  const reach = Math.max(10, (hi - lo) * 4)
  const bounds = [lo - reach, hi + reach]
  let scale = 1
  for (let k = 0; k <= SAMPLES * 4; k++) {
    const v = at(bounds[0]! + ((bounds[1]! - bounds[0]!) * k) / (SAMPLES * 4))
    if (v === undefined) return { ok: false, reason: 'unreadable' }
    scale = Math.max(scale, Math.abs(v))
  }

  const roots: number[] = []
  for (const p of declared) {
    const root = snapToRoot(at, p, scale)
    if (root === 'unreadable') return { ok: false, reason: 'unreadable' }
    if (root === undefined) return { ok: false, reason: 'not-equilibrium' }
    if (!roots.some((r) => Math.abs(r - root) <= 1e-9 * Math.max(1, Math.abs(r)))) roots.push(root)
  }
  roots.sort((a, b) => a - b)

  const edges = [lo - reach, ...roots, hi + reach]
  const intervals: { sign: 1 | -1 }[] = []
  for (let i = 0; i + 1 < edges.length; i++) {
    const a = edges[i]!
    const b = edges[i + 1]!
    let sign: 1 | -1 | undefined
    for (let k = 1; k <= SAMPLES; k++) {
      const v = at(a + ((b - a) * k) / (SAMPLES + 1))
      if (v === undefined) return { ok: false, reason: 'unreadable' }
      if (Math.abs(v) <= 1e-12 * scale) return { ok: false, reason: 'missed-equilibrium' }
      const s = v > 0 ? 1 : -1
      if (sign !== undefined && s !== sign) return { ok: false, reason: 'missed-equilibrium' }
      sign = s
    }
    intervals.push({ sign: sign! })
  }
  return {
    ok: true,
    variable: name,
    points: roots.map((r, i) => {
      const below = intervals[i]!.sign
      const above = intervals[i + 1]!.sign
      const kind: PhasePointKind = below > 0 && above < 0 ? 'stable' : below < 0 && above > 0 ? 'unstable' : 'semi-stable'
      return { at: r, kind }
    }),
    intervals,
  }
}

function snapToRoot(at: (y: number) => number | undefined, p: number, scale: number): number | 'unreadable' | undefined {
  const v = at(p)
  if (v === undefined) return 'unreadable'
  if (Math.abs(v) <= 1e-12 * scale) return p
  const r = SNAP * Math.max(1, Math.abs(p))
  let a = p - r
  let b = p + r
  let fa = at(a)
  const fb = at(b)
  if (fa === undefined || fb === undefined) return 'unreadable'
  // A crossing root: narrow in on it.
  if (fa * fb < 0) {
    for (let i = 0; i < 80; i++) {
      const m = (a + b) / 2
      const fm = at(m)
      if (fm === undefined) return 'unreadable'
      if (fm === 0) return m
      if (fa * fm < 0) b = m
      else {
        a = m
        fa = fm
      }
    }
    return (a + b) / 2
  }
  // A touching root (f keeps its sign): the smallest |f| nearby must be essentially zero.
  let best = p
  let bestV = Math.abs(v)
  for (let k = 0; k <= SNAP_GRID; k++) {
    const y = p - r + (2 * r * k) / SNAP_GRID
    const fy = at(y)
    if (fy === undefined) return 'unreadable'
    if (Math.abs(fy) < bestV) {
      best = y
      bestV = Math.abs(fy)
    }
  }
  return bestV <= 1e-6 * scale ? best : undefined
}
