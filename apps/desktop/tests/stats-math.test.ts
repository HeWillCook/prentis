import { expect, test } from 'vitest'
import { normal, normalArea, normalDensity } from '../src/teaching-tools'

test('normal CDF areas give the two-sided Type II error and power for μ0=100, μ=101.7, σ=1', () => {
  expect(normal(0)).toBeCloseTo(0.5, 6)
  const low = 98.04
  const high = 101.96
  const beta = normalArea(101.7, 1, low, high)
  expect(beta).toBeDefined()
  expect(Math.abs(beta! - 0.6024)).toBeLessThan(0.001)
  const power = 1 - beta!
  expect(Math.abs(power - 0.3976)).toBeLessThan(0.001)
  const alpha = normalArea(100, 1, null, low)! + normalArea(100, 1, high, null)!
  expect(alpha).toBeCloseTo(0.05, 3)
})

test('normal helpers reject non-finite or non-positive spreads', () => {
  expect(normalArea(0, 0, null, null)).toBeUndefined()
  expect(normalArea(0, 1, Number.NaN, null)).toBeUndefined()
  expect(normalArea(0, 1, null, Number.POSITIVE_INFINITY)).toBeUndefined()
  expect(normalArea(0, 1, null, null)).toBeCloseTo(1, 10)
  expect(normalArea(0, 1, 1, -1)).toBeUndefined()
  expect(normalArea(0, 1, 0, 0)).toBe(0)
  expect(normalDensity(0, 1, 0)).toBeCloseTo(1 / Math.sqrt(2 * Math.PI), 8)
  expect(normalDensity(0, -1, 0)).toBeUndefined()
})
