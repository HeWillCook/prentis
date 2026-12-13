import { collectVars, evaluateAst, parseMath } from './symbolic'

export type PhasePointKind = 'stable' | 'unstable' | 'semi-stable'
export type PhaseLineAnalysis =
  | {
      ok: true
      // Bottom of the line to the top.
      points: { at: number; kind: PhasePointKind }[]
      // One more interval than points, bottom to top; sign of y' there.
      intervals: { sign: 1 | -1 }[]
    }
  | { ok: false; reason: 'unreadable' | 'not-equilibrium' | 'missed-equilibrium' }

const SAMPLES = 63

/**
 * Work out a phase line for the autonomous equation y' = f(y) from f itself.
 * The teacher declares the equilibria; this checks f is zero at each one and that
 * f keeps one sign between them (so none were missed), then reads the arrows and
 * each equilibrium's stability from those signs. A mismatch is refused, never drawn.
 */
export function analyzePhaseLine({ f, variable, points }: { f: string; variable: string; points: number[] }): PhaseLineAnalysis {
  const ast = parseMath(f)
  if (!ast || [...collectVars(ast)].some((v) => v !== variable)) return { ok: false, reason: 'unreadable' }
  const at = (y: number) => evaluateAst(ast, { [variable]: y })
  const sorted = [...new Set(points)].sort((a, b) => a - b)
  const lo = sorted[0] ?? 0
  const hi = sorted.at(-1) ?? 0
  // The window checked beyond the outer equilibria; one further away than this would go unnoticed.
  const reach = Math.max(10, (hi - lo) * 4)

  // Sample each open interval between equilibria (and a stretch beyond each end).
  const bounds = [lo - reach, ...sorted, hi + reach]
  const values: number[][] = []
  for (let i = 0; i + 1 < bounds.length; i++) {
    const a = bounds[i]!
    const b = bounds[i + 1]!
    const row: number[] = []
    for (let k = 1; k <= SAMPLES; k++) {
      const v = at(a + ((b - a) * k) / (SAMPLES + 1))
      if (v === undefined) return { ok: false, reason: 'unreadable' }
      row.push(v)
    }
    values.push(row)
  }
  const scale = Math.max(1, ...values.flat().map(Math.abs))
  for (const p of sorted) {
    const v = at(p)
    if (v === undefined) return { ok: false, reason: 'unreadable' }
    if (Math.abs(v) > 1e-9 * scale) return { ok: false, reason: 'not-equilibrium' }
  }
  const intervals: { sign: 1 | -1 }[] = []
  for (const row of values) {
    if (row.some((v) => Math.abs(v) <= 1e-12 * scale)) return { ok: false, reason: 'missed-equilibrium' }
    const sign = row[0]! > 0 ? 1 : -1
    if (row.some((v) => (v > 0 ? 1 : -1) !== sign)) return { ok: false, reason: 'missed-equilibrium' }
    intervals.push({ sign })
  }
  return {
    ok: true,
    points: sorted.map((p, i) => {
      const below = intervals[i]!.sign
      const above = intervals[i + 1]!.sign
      const kind: PhasePointKind = below > 0 && above < 0 ? 'stable' : below < 0 && above > 0 ? 'unstable' : 'semi-stable'
      return { at: p, kind }
    }),
    intervals,
  }
}
