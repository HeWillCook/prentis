// The geometry of a 2x2 linear system X' = [[a, b], [c, d]] X, worked out locally so the
// drawn phase portrait always matches the matrix: type, eigenvalues, straight-line
// (eigenvector) solutions, rotation sense and a family of trajectories.

export type PortraitKind =
  | 'saddle'
  | 'stable node'
  | 'unstable node'
  | 'stable spiral'
  | 'unstable spiral'
  | 'center'
  | 'stable degenerate node'
  | 'unstable degenerate node'
  | 'stable star'
  | 'unstable star'
  | 'degenerate'

export type Eigen =
  | { real: true; values: [number, number]; vectors: { value: number; v: [number, number] }[] }
  | { real: false; alpha: number; beta: number }

export type Portrait = {
  kind: PortraitKind
  trace: number
  det: number
  eigen: Eigen
  // Sense of rotation for spirals and centers, as seen on the usual x-y axes.
  rotation?: 'counterclockwise' | 'clockwise'
}

const EPS = 1e-9

function unit(x: number, y: number): [number, number] {
  const n = Math.hypot(x, y) || 1
  return [x / n, y / n]
}

export function analyzePortrait(a: number, b: number, c: number, d: number): Portrait {
  const trace = a + d
  const det = a * d - b * c
  const disc = trace * trace - 4 * det
  const scale = Math.max(1, Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d))
  if (Math.abs(det) < EPS * scale * scale) {
    return { kind: 'degenerate', trace, det, eigen: { real: true, values: [0, trace], vectors: eigenvectors(a, b, c, d, [0, trace]) } }
  }
  if (disc < -EPS * scale * scale) {
    const alpha = trace / 2
    const beta = Math.sqrt(-disc) / 2
    // At (1, 0) the velocity is (a, c): c > 0 turns the point upward, i.e. counterclockwise.
    const rotation = c > 0 ? 'counterclockwise' : 'clockwise'
    const kind: PortraitKind = Math.abs(alpha) < EPS * scale ? 'center' : alpha < 0 ? 'stable spiral' : 'unstable spiral'
    return { kind, trace, det, eigen: { real: false, alpha, beta }, rotation }
  }
  const root = Math.sqrt(Math.max(0, disc))
  const values: [number, number] = [(trace - root) / 2, (trace + root) / 2]
  const eigen: Eigen = { real: true, values, vectors: eigenvectors(a, b, c, d, values) }
  if (det < 0) return { kind: 'saddle', trace, det, eigen }
  const stable = trace < 0
  if (root < 1e-7 * scale) {
    const star = Math.abs(b) < EPS * scale && Math.abs(c) < EPS * scale
    return { kind: star ? (stable ? 'stable star' : 'unstable star') : stable ? 'stable degenerate node' : 'unstable degenerate node', trace, det, eigen }
  }
  return { kind: stable ? 'stable node' : 'unstable node', trace, det, eigen }
}

function eigenvectors(a: number, b: number, c: number, d: number, values: [number, number]) {
  const out: { value: number; v: [number, number] }[] = []
  for (const value of values) {
    let v: [number, number]
    if (Math.abs(b) > EPS) v = unit(b, value - a)
    else if (Math.abs(c) > EPS) v = unit(value - d, c)
    else v = Math.abs(value - a) < Math.abs(value - d) ? [1, 0] : [0, 1]
    if (!out.some((o) => Math.abs(o.v[0] * v[1] - o.v[1] * v[0]) < 1e-9)) out.push({ value, v })
  }
  return out
}

/** RK4 trajectory from (x0, y0), forward and backward in time, stopping at the window or the origin. */
export function portraitPath(
  a: number,
  b: number,
  c: number,
  d: number,
  start: [number, number],
  bounds: { x: [number, number]; y: [number, number] },
): { back: [number, number][]; forward: [number, number][] } {
  const span = Math.max(bounds.x[1] - bounds.x[0], bounds.y[1] - bounds.y[0])
  const inside = (x: number, y: number) =>
    x >= bounds.x[0] - 1e-9 && x <= bounds.x[1] + 1e-9 && y >= bounds.y[0] - 1e-9 && y <= bounds.y[1] + 1e-9
  const run = (dir: 1 | -1) => {
    const pts: [number, number][] = [start]
    let [x, y] = start
    for (let step = 0; step < 900; step++) {
      // Step size adapts to speed so slow and fast regions are both traced smoothly.
      const speed = Math.hypot(a * x + b * y, c * x + d * y) || 1
      const h = (dir * Math.min(0.05, (0.012 * span) / speed))
      const f = (px: number, py: number): [number, number] => [a * px + b * py, c * px + d * py]
      const k1 = f(x, y)
      const k2 = f(x + (h * k1[0]) / 2, y + (h * k1[1]) / 2)
      const k3 = f(x + (h * k2[0]) / 2, y + (h * k2[1]) / 2)
      const k4 = f(x + h * k3[0], y + h * k3[1])
      x += (h * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0])) / 6
      y += (h * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])) / 6
      if (!Number.isFinite(x) || !Number.isFinite(y) || !inside(x, y)) break
      pts.push([x, y])
      if (Math.hypot(x, y) < span * 0.004) break
      // A closed orbit (center) is complete once it comes back to where it began.
      if (step > 40 && Math.hypot(x - start[0], y - start[1]) < span * 0.004) break
    }
    return pts
  }
  return { back: run(-1), forward: run(1) }
}

/** Starting points for a representative family of trajectories, spread around the window. */
export function familyStarts(bounds: { x: [number, number]; y: [number, number] }, count = 12): [number, number][] {
  const cx = (bounds.x[0] + bounds.x[1]) / 2
  const cy = (bounds.y[0] + bounds.y[1]) / 2
  const rx = ((bounds.x[1] - bounds.x[0]) / 2) * 0.82
  const ry = ((bounds.y[1] - bounds.y[0]) / 2) * 0.82
  return Array.from({ length: count }, (_, i) => {
    const t = (2 * Math.PI * (i + 0.5)) / count
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] as [number, number]
  })
}
