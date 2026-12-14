import { describe, expect, it } from 'vitest'
import { evaluateKey, slipLabel } from './check'

describe('named slips from the local checker', () => {
  it('names a sign flip for a number or an expression', () => {
    expect(evaluateKey('-5', { value: 5 })).toMatchObject({ matches: false, slip: 'sign' })
    expect(evaluateKey('-2x*exp(x^2)', { expr: '2*x*exp(x^2)' })).toMatchObject({ matches: false, slip: 'sign' })
  })

  it('names a missing constant of integration', () => {
    expect(evaluateKey('x^2/2', { expr: 'x^2/2 + C' })).toMatchObject({ matches: false, slip: 'constant-missing' })
  })

  it('names a constant factor only when it is a plausible factor', () => {
    expect(evaluateKey('x*exp(x^2)', { expr: '2*x*exp(x^2)' })).toMatchObject({ matches: false, slip: 'factor' })
    expect(evaluateKey('10', { value: 5 })).toMatchObject({ matches: false, slip: 'factor' })
  })

  it('names an inverted answer as reciprocal, for a number or an expression', () => {
    expect(evaluateKey('0.5', { value: 2 })).toMatchObject({ matches: false, slip: 'reciprocal' })
    expect(evaluateKey('1/(2x)', { expr: '2*x' })).toMatchObject({ matches: false, slip: 'reciprocal' })
  })

  it('names a unit the key states but the answer gets wrong', () => {
    expect(evaluateKey('5 m', { value: 5, hint: 'Force in N' })).toMatchObject({ matches: false, slip: 'unit' })
    expect(evaluateKey('9.81 m', { value: 9.81, hint: 'Acceleration in m/s^2' })).toMatchObject({
      matches: false,
      slip: 'unit',
    })
    // A unit the key never states still abstains, as it did before named slips.
    expect(evaluateKey('5 m', { value: 5 })).toBeUndefined()
    expect(evaluateKey('5 N', { value: 5, hint: 'Force in N' })).toBeUndefined()
  })

  it('names rounding too early', () => {
    expect(evaluateKey('3.14', { value: Math.PI })).toMatchObject({ matches: false, slip: 'rounding' })
    expect(evaluateKey('0.33', { value: 1 / 3 })).toMatchObject({ matches: false, slip: 'rounding' })
  })

  it('names an off-by-one only when the key itself states the count', () => {
    const hint = 'df: simple regression uses n−2'
    expect(evaluateKey('9', { value: 8, hint })).toMatchObject({ matches: false, slip: 'off-by-one' })
  })

  it('does not over-detect: a plain wrong number or another variable carries no slip', () => {
    expect(evaluateKey('7', { value: 5 })?.slip).toBeUndefined()
    expect(evaluateKey('3', { value: Math.PI })?.slip).toBeUndefined()
    expect(evaluateKey('9', { value: 8 })?.slip).toBeUndefined()
    expect(evaluateKey('5x', { value: 5 })).toBeUndefined()
    expect(evaluateKey('5 m', { value: 6 })).toBeUndefined()
  })

  it('never puts a slip on a match', () => {
    expect(evaluateKey('5', { value: 5 })?.slip).toBeUndefined()
    expect(evaluateKey('x^2/2 + C', { expr: 'x^2/2 + C' })?.slip).toBeUndefined()
  })

  it('shows one short line per slip class', () => {
    expect(slipLabel('sign')).toBe('Sign flipped')
    expect(slipLabel('off-by-one')).toBe('Off by one')
  })
})
