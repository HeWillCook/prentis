import { expect, test } from 'vitest'
import { analyzePortrait, familyStarts, portraitPath } from '../src/teaching-tools/phasePortrait'

test('the portrait type, eigenvalues and straight-line solutions come from the matrix', () => {
  const saddle = analyzePortrait(1, 0, 0, -2)
  expect(saddle.kind).toBe('saddle')
  if (!saddle.eigen.real) throw new Error('expected real eigenvalues')
  expect(saddle.eigen.values).toEqual([-2, 1])
  expect(saddle.eigen.vectors.map((e) => e.v)).toEqual([[0, 1], [1, 0]])

  const node = analyzePortrait(-2, 1, 1, -2)
  expect(node.kind).toBe('stable node')
  if (!node.eigen.real) throw new Error('expected real eigenvalues')
  const slow = node.eigen.vectors.find((e) => e.value === -1)!
  expect(Math.abs(slow.v[0] - slow.v[1])).toBeLessThan(1e-9)
})

test('spirals and centers report their rotation; repeated roots are degenerate nodes or stars', () => {
  const spiral = analyzePortrait(-1, -2, 2, -1)
  expect(spiral).toMatchObject({ kind: 'stable spiral', rotation: 'counterclockwise', eigen: { real: false, alpha: -1, beta: 2 } })
  expect(analyzePortrait(0, 1, -1, 0)).toMatchObject({ kind: 'center', rotation: 'clockwise' })
  expect(analyzePortrait(-1, 1, 0, -1).kind).toBe('stable degenerate node')
  expect(analyzePortrait(2, 0, 0, 2).kind).toBe('unstable star')
  expect(analyzePortrait(1, 2, 2, 4).kind).toBe('degenerate')
})

test('trajectories stay in the window and head the way time runs', () => {
  const bounds = { x: [-2, 2] as [number, number], y: [-2, 2] as [number, number] }
  const { forward } = portraitPath(-1, 0, 0, -1, [1.5, 1.5], bounds)
  const end = forward.at(-1)!
  expect(Math.hypot(end[0], end[1])).toBeLessThan(Math.hypot(1.5, 1.5))
  expect(forward.every(([x, y]) => Math.abs(x) <= 2 && Math.abs(y) <= 2)).toBe(true)
  expect(familyStarts(bounds)).toHaveLength(12)
})
