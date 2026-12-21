import { describe, expect, it } from 'vitest'
import type { BeatMilestone } from '../contracts'
import { checkBeatMilestone, evaluateKey, slipLabel } from './check'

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
    // The right unit, or an alias of it, is never called a slip.
    expect(evaluateKey('5 N', { value: 5, hint: 'Force in N' })).toBeUndefined()
    expect(evaluateKey('5 newtons', { value: 5, hint: 'Force in N' })).toBeUndefined()
    expect(evaluateKey('5 m', { value: 5, hint: 'Length in m' })).toBeUndefined()
    expect(evaluateKey('5 metres', { value: 5, hint: 'Length in m' })).toBeUndefined()
    expect(evaluateKey('5 meter', { value: 5, hint: 'Length in metres' })).toBeUndefined()
  })

  it('never turns prose in a hint into a unit', () => {
    expect(evaluateKey('5 m', { value: 5, hint: 'In this case, halve it.' })).toBeUndefined()
    expect(evaluateKey('5 m', { value: 5, hint: 'Check the units of your answer.' })).toBeUndefined()
    expect(evaluateKey('5 m', { value: 5, hint: 'Your answer is in joules of work' })).toMatchObject({
      matches: false,
      slip: 'unit',
    })
    // A unit outside the small known set abstains rather than guessing.
    expect(evaluateKey('5 g', { value: 5, hint: 'Mass in g' })).toBeUndefined()
    // A sentence-ending full stop does not hide the unit it follows.
    expect(evaluateKey('5 m', { value: 5, hint: 'Force in N.' })).toMatchObject({ matches: false, slip: 'unit' })
  })

  it('keeps every verdict the checker made before named slips existed', () => {
    // These are the parent checker's verdicts, verbatim. A slip may annotate a mismatch,
    // never change matches, the message or the kind.
    const cases: [string, Parameters<typeof evaluateKey>[1], { matches: boolean; message: string; kind?: string } | undefined][] = [
      ['5', { value: 5 }, { matches: true, kind: 'exact', message: 'Matches the key.' }],
      ['5 newtons', { value: 5, hint: 'Force in N' }, undefined],
      ['5 metres', { value: 5, hint: 'Length in m' }, undefined],
      ['5 N', { value: 5, hint: 'Force in N' }, undefined],
      ['5 m', { value: 5 }, undefined],
      ['5 m', { value: 5, hint: 'In this case, halve it.' }, undefined],
      ['5 m', { value: 5, hint: 'Check the units of your answer.' }, undefined],
      ['5 m', { value: 6 }, undefined],
      ['5', { value: 5, hint: 'Force in N' }, { matches: true, kind: 'exact', message: 'Matches the key.' }],
      ['9.81 m/s^2', { value: 9.81, hint: 'Acceleration in m/s^2' }, undefined],
      ['9.81 m·s^-2', { value: 9.81, hint: 'Acceleration in m/s^2' }, undefined],
      ['5 kg·m/s^2', { value: 5, hint: 'Force in N' }, undefined],
      ['5 N', { value: 5, hint: 'Force in kg·m/s^2' }, undefined],
      ['7', { value: 5 }, { matches: false, kind: 'mismatch', message: 'Try again. Check the numbers and signs.' }],
      ['5x', { value: 5 }, undefined],
      ['2 + 3', { value: 5 }, undefined],
      ['sqrt(2)/2', { value: 0.7071067811865476 }, { matches: true, kind: 'exact', message: 'Matches the key.' }],
      ['pi/4', { value: Math.PI / 4 }, { matches: true, kind: 'exact', message: 'Matches the key.' }],
      ['e^(2t)', { rate: 2, variable: 't' }, { matches: true, kind: 'exact', message: 'Matches the key.' }],
    ]
    for (const [answer, key, verdict] of cases) {
      const result = evaluateKey(answer, key)
      expect(result && { matches: result.matches, message: result.message, kind: result.kind }).toEqual(verdict)
    }
  })

  it('leaves milestone slips out: they write no evidence and show only the message', () => {
    const milestone: BeatMilestone = {
      label: 'Intermediate',
      ask: 'What is the force?',
      why: 'Because the key says so.',
      check: { value: 5, hint: 'Force in N' },
    }
    // The same answer names a slip through evaluateKey…
    expect(evaluateKey('5 m', milestone.check)).toMatchObject({ matches: false, slip: 'unit' })
    expect(checkBeatMilestone(milestone, '5 m')).toEqual({ matches: false, kind: 'mismatch', message: 'Try again. Force in N' })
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
