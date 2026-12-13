import { describe, expect, it } from 'vitest'
import { checkSymbolic, checkProperty, parseMath } from './symbolic'
import { evaluateKey } from './check'

describe('symbolic math engine', () => {
  it('verifies algebraic equivalence across natural keyboard and LaTeX notation', () => {
    expect(checkSymbolic('x^2 + 2x + 1', '(x + 1)^2')?.matches).toBe(true)
    expect(checkSymbolic('(x+1)(x+1)', 'x^2 + 2*x + 1')?.matches).toBe(true)
    expect(checkSymbolic('1/sqrt(2)', '\\frac{\\sqrt{2}}{2}')?.matches).toBe(true)
    expect(checkSymbolic('sin(x)/cos(x)', '\\tan(x)')?.matches).toBe(true)
    expect(checkSymbolic('sin^2(x) + cos^2(x)', '1')?.matches).toBe(true)
    expect(checkSymbolic('\\sin^{2}(x) + \\cos^{2}(x)', '1')?.matches).toBe(true)
    expect(checkSymbolic('y(t) = e^(-2t) + 2*t*e^(-2t)', '(1 + 2t)*exp(-2t)')?.matches).toBe(true)
    expect(checkSymbolic('0.5*(exp(2t) - 1)', '\\frac{1}{2}e^{2t} - \\frac{1}{2}')?.matches).toBe(true)
    expect(checkSymbolic('pi/4', '\\frac{\\pi}{4}')?.matches).toBe(true)
    expect(checkSymbolic('te^(-2t)', 't*exp(-2*t)')?.matches).toBe(true)
    expect(checkSymbolic('c_1 e^{-2t} + c_2 t e^{-2t}', 'c_1*exp(-2*t) + c_2*t*exp(-2*t)')?.matches).toBe(true)
  })

  it('handles equations, vectors, and unordered root sets', () => {
    expect(checkSymbolic('2x - y = -1', 'y = 2x + 1')?.matches).toBe(true)
    expect(checkSymbolic('2x + 1', 'y = 2x + 1')?.matches).toBe(true)
    expect(checkSymbolic('(3, -1)', '(3, -1)')?.matches).toBe(true)
    expect(checkSymbolic('(3, 1)', '(3, -1)')?.matches).toBe(false)
    expect(checkSymbolic('3, -2', '-2, 3')?.matches).toBe(true)
    expect(checkSymbolic('x = 3, -2', '-2, 3')?.matches).toBe(true)
  })

  it('diagnoses mechanical slips automatically without extra prompts', () => {
    const sign = checkSymbolic('-2x*exp(x^2)', '2*x*exp(x^2)')
    expect(sign?.matches).toBe(false)
    expect(sign?.kind).toBe('sign')

    const factor = checkSymbolic('x*exp(x^2)', '2*x*exp(x^2)')
    expect(factor?.matches).toBe(false)
    expect(factor?.kind).toBe('factor')

    const missingC = checkSymbolic('x^2/2', 'x^2/2 + C')
    expect(missingC?.matches).toBe(false)
    expect(missingC?.kind).toBe('constant_c')

    expect(checkSymbolic('x^2/2 + C', 'x^2/2 + C')?.matches).toBe(true)
    expect(checkSymbolic('x^2/2 + c', 'x^2/2 + C')?.matches).toBe(true)
  })

  it('enforces structural form when requested', () => {
    const unfactored = checkSymbolic('x^2 - 4', '(x - 2)(x + 2)', { form: 'factored' })
    expect(unfactored?.matches).toBe(false)
    expect(unfactored?.kind).toBe('form')

    const factored = checkSymbolic('(x + 2)(x - 2)', '(x - 2)(x + 2)', { form: 'factored' })
    expect(factored?.matches).toBe(true)

    const unexpanded = checkSymbolic('(x + 1)^2', 'x^2 + 2x + 1', { form: 'expanded' })
    expect(unexpanded?.matches).toBe(false)
    expect(unexpanded?.kind).toBe('form')
  })

  it('matches concept-specific traps before generic slip messages', () => {
    const res = checkSymbolic('C_1*exp(-2*t) + C_2*exp(-2*t)', 'C_1*exp(-2*t) + C_2*t*exp(-2*t)', {
      traps: [
        {
          expr: 'C_1*exp(-2*t) + C_2*exp(-2*t)',
          cue: 'Repeated roots need a t factor on the second term for linear independence.',
        },
      ],
    })
    expect(res?.matches).toBe(false)
    expect(res?.kind).toBe('trap')
    expect(res?.message).toContain('linear independence')
  })

  it('verifies open-ended math properties (orthogonal vectors, ODE solutions, derivatives)', () => {
    expect(checkProperty('(1, 2)', { kind: 'orthogonal', vector: [2, -1] })?.matches).toBe(true)
    expect(checkProperty('(0, 0)', { kind: 'orthogonal', vector: [2, -1] })?.matches).toBe(false)
    expect(checkProperty('(1, 1)', { kind: 'orthogonal', vector: [2, -1] })?.matches).toBe(false)

    // y'' + y = 0 -> sin(t), cos(t), 3*cos(t) - 2*sin(t) all satisfy it!
    expect(checkProperty('sin(t)', { kind: 'ode2', a: 1, b: 0, c: 1, variable: 't', nontrivial: true })?.matches).toBe(true)
    expect(checkProperty('3*cos(t) - 2*sin(t)', { kind: 'ode2', a: 1, b: 0, c: 1, variable: 't', nontrivial: true })?.matches).toBe(true)
    expect(checkProperty('0', { kind: 'ode2', a: 1, b: 0, c: 1, variable: 't', nontrivial: true })?.matches).toBe(false)
    expect(checkProperty('exp(t)', { kind: 'ode2', a: 1, b: 0, c: 1, variable: 't', nontrivial: true })?.matches).toBe(false)

    // f'(0) = 3 -> 3x + 5, 3*sin(x), e^(3x) all satisfy it!
    expect(checkProperty('3*x + 5', { kind: 'derivativeAt', variable: 'x', at: 0, value: 3 })?.matches).toBe(true)
    expect(checkProperty('exp(3*x)', { kind: 'derivativeAt', variable: 'x', at: 0, value: 3 })?.matches).toBe(true)
    expect(checkProperty('x^2', { kind: 'derivativeAt', variable: 'x', at: 0, value: 3 })?.matches).toBe(false)
  })

  it('safely abstains on malformed, prose, or oversized untrusted inputs without throwing', () => {
    expect(parseMath('because the slope decreases')).toBeUndefined()
    expect(parseMath('('.repeat(80) + 'x' + ')'.repeat(80))).toBeUndefined()
    expect(parseMath('x + '.repeat(150) + '1')).toBeUndefined()
    expect(checkSymbolic('I think it diverges', '2x + 1')).toBeUndefined()
  })

  it('handles Sonnet review math edge cases: bare trig/exp, units, domains, +C families, swapped C1/C2, ode2 & cusps', () => {
    // Bare trig / compact exponents / √ / xsin(x)
    expect(checkSymbolic('sin 2x', 'sin(2*x)')?.matches).toBe(true)
    expect(checkSymbolic('e^2x', 'exp(2*x)')?.matches).toBe(true)
    expect(checkSymbolic('e^-2t', 'exp(-2*t)')?.matches).toBe(true)
    expect(checkSymbolic('xsin(x)', 'x*sin(x)')?.matches).toBe(true)
    expect(checkSymbolic('√2/2', '1/sqrt(2)')?.matches).toBe(true)

    // y(t) = ... against y = ... equation key
    expect(checkSymbolic('y(t) = 2t + 1', 'y = 2t + 1')?.matches).toBe(true)

    // Indefinite integrals differing by a constant (+C, +K) and swapped C1/C2
    expect(checkSymbolic('ln|2x| + C', 'ln|x| + C')?.matches).toBe(true)
    expect(checkSymbolic('-cos^2(x)/2 + K', 'sin^2(x)/2 + C')?.matches).toBe(true)
    expect(checkSymbolic('c_2*exp(t) + c_1*exp(-t)', 'c_1*exp(t) + c_2*exp(-t)')?.matches).toBe(true)

    // Domain mismatch & wider range: ln(x) != ln|x|, abs(x-4) != 4-x
    expect(checkSymbolic('ln(x)', 'ln|x|')?.matches).toBe(false)
    expect(checkSymbolic('abs(x - 4)', '4 - x')?.matches).toBe(false)

    // Zero must NOT match tiny nonzero values, and wrong constant 7 vs 5 is mismatch (not factor slip)
    expect(checkSymbolic('0', '1e-7')?.matches).toBe(false)
    expect(checkSymbolic('7', '5')?.kind).toBe('mismatch')

    // Numeric keys must abstain on units and restated arithmetic, while still accepting exact constants like pi/4
    expect(evaluateKey('5 m', { value: 5 })).toBeUndefined()
    expect(evaluateKey('5 N', { value: 5 })).toBeUndefined()
    expect(evaluateKey('2 + 3', { value: 5 })).toBeUndefined()
    expect(evaluateKey('pi/4', { value: Math.PI / 4, tolerance: 1e-4 })?.matches).toBe(true)

    // Traps work on equations, sets, and tuples
    expect(
      checkSymbolic('y = x^2', 'y = x^2 + C', {
        traps: [{ expr: 'y = x^2', cue: 'Missing integration constant.' }],
      })?.kind,
    ).toBe('trap')

    // ode2 handles C1/C2 general solutions and rejects close-but-wrong frequencies
    expect(
      checkProperty('C_1*cos(t) + C_2*sin(t)', { kind: 'ode2', a: 1, b: 0, c: 1, variable: 't', nontrivial: true })?.matches,
    ).toBe(true)
    expect(
      checkProperty('sin(1.0001*t)', { kind: 'ode2', a: 1, b: 0, c: 1, variable: 't', nontrivial: true })?.matches,
    ).toBe(false)

    // derivativeAt rejects cusps (abs(x)) and singularities (1/x^2) at 0, and accepts f(x) = 3x
    expect(checkProperty('abs(x)', { kind: 'derivativeAt', variable: 'x', at: 0, value: 0 })?.matches).toBe(false)
    expect(checkProperty('1/x^2', { kind: 'derivativeAt', variable: 'x', at: 0, value: 0 })?.matches).toBe(false)
    expect(checkProperty('f(x) = 3x', { kind: 'derivativeAt', variable: 'x', at: 0, value: 3 })?.matches).toBe(true)

    // Round-2 & Round-3 regression guards: polynomial products, compact e^-2t with leading factors, restricted constant swap, precision, ode2 stray vars, x=2, x=3 sets
    expect(checkSymbolic('t^2e^(-2t)', 't^2 * exp(-2*t)')?.matches).toBe(true)
    expect(checkSymbolic('t^2e^-2t', 't^2 * exp(-2*t)')?.matches).toBe(true)
    expect(checkSymbolic('2e^-2t', '2 * exp(-2*t)')?.matches).toBe(true)
    expect(checkSymbolic('te^-2t', 't * exp(-2*t)')?.matches).toBe(true)
    expect(checkSymbolic('2e^2x', '2 * exp(2*x)')?.matches).toBe(true)
    expect(checkSymbolic('C1e^-2t + C2te^-2t', 'C1*exp(-2*t) + C2*t*exp(-2*t)')?.matches).toBe(true)
    expect(checkSymbolic('e^-2t(1+2t)', '(1 + 2*t)*exp(-2*t)')?.matches).toBe(true)
    expect(checkSymbolic('e^-2tcos(3t)', 'exp(-2*t)*cos(3*t)')?.matches).toBe(true)
    expect(checkSymbolic('x^2e^x', 'x^2 * exp(x)')?.matches).toBe(true)
    expect(checkSymbolic('3x^2y', '3 * x^2 * y')?.matches).toBe(true)
    expect(checkSymbolic('x^2y^3', 'x^2 * y^3')?.matches).toBe(true)

    expect(checkSymbolic('B - A', 'A - B')?.matches).toBe(false)
    expect(checkSymbolic('B / A', 'A / B')?.matches).toBe(false)
    expect(checkSymbolic('C1 / (C1 + C2)', 'C2 / (C1 + C2)')?.matches).toBe(false)
    expect(checkSymbolic('1000001', '1000000')?.matches).toBe(false)

    expect(checkProperty('q', { kind: 'ode2', a: 1, b: 0, c: 0, variable: 't', nontrivial: true })?.matches).toBe(false)
    expect(checkSymbolic('x = 2, x = 3', '2, 3')?.matches).toBe(true)
  })
})
