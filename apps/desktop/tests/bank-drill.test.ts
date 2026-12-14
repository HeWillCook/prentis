import { expect, test } from 'vitest'
import {
  checkRecall,
  drillPrompt,
  drilledChange,
  recordDrillOutcome,
  recallNote,
  startDrill,
  type Clock,
} from '../src/app'
import { bankEntry, type BankEntry, type Subject } from '../src/contracts'
import { newSubject } from '../src/app'

const clock = (now = 5_000): Clock => ({ now, day: '2026-12-14', id: () => 'made-up' })

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'e1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

function withBank(bank: BankEntry[]): Subject {
  return { ...newSubject('s1', 'ISYE 3770'), bank }
}

// The prompt is what the learner sees before answering. It must never hand over the fact:
// a drill where the answer is already on screen is a drill in nothing.

test('a formula prompt names the entry without its body', () => {
  const fact = entry({
    title: 'Mean squared error',
    body: 'MSE = SSE / (n - p)',
    symbols: [{ symbol: 'n', meaning: 'sample size' }],
    appliesWhen: 'Simple linear regression',
  })
  const prompt = drillPrompt(fact)!
  expect(prompt.title).toBe('Mean squared error')
  expect(prompt.ask).toBe('Write the formula.')
  expect(prompt.appliesWhen).toBe('Simple linear regression')
  expect(prompt.symbols).toEqual([{ symbol: 'n', meaning: 'sample size' }])
  expect(JSON.stringify(prompt)).not.toContain('SSE')
})

test('each drillable kind gets its own ask, and never the body', () => {
  const constant = drillPrompt(entry({ kind: 'constant', title: 'g', body: 'g = 9.8' }))!
  expect(constant.ask).toBe('Give the value.')
  expect(JSON.stringify(constant)).not.toContain('9.8')

  const definition = drillPrompt(entry({ kind: 'definition', title: 'Power', body: 'The chance of rejecting a false null.' }))!
  expect(definition.ask).toBe('Say what it means.')
  expect(JSON.stringify(definition)).not.toContain('false null')

  const rule = drillPrompt(entry({ kind: 'rule', title: 'Chain rule', body: "d/dx f(g(x)) = f'(g(x))g'(x)" }))!
  expect(rule.ask).toBe('State the rule.')
  expect(JSON.stringify(rule)).not.toContain('f(g(x))')
})

test('a table is not drilled, because reading rows back is not recall', () => {
  expect(drillPrompt(entry({ kind: 'table', title: 't-table', body: '| df | t |' }))).toBeUndefined()
})

// Formulas

test('an algebraically equivalent formula is correct', () => {
  const fact = entry({ body: '(x + 1)^2' })
  expect(checkRecall(fact, 'x^2 + 2x + 1')).toBe('correct')
  expect(recallNote(fact, 'x^2 + 2x + 1')).toBe('Same formula, written differently.')
  expect(checkRecall(fact, '(x + 1)^2')).toBe('correct')
  expect(recallNote(fact, '(x + 1)^2')).toBeUndefined()
})

test('e^x and exp(x) are the same formula, as far as the engine reads them', () => {
  expect(checkRecall(entry({ body: 'e^{-2t}' }), 'exp(-2t)')).toBe('correct')
})

test('a formula recalled as just its right-hand side still matches the stored equation', () => {
  expect(checkRecall(entry(), 'SSE / (n - p)')).toBe('correct')
})

test('a different formula is wrong, and a sign slip is close', () => {
  const fact = entry({ body: '(x + 1)^2' })
  expect(checkRecall(fact, '(x + 1)^3')).toBe('wrong')
  expect(recallNote(fact, '(x + 1)^3')).toBeUndefined()
  expect(checkRecall(fact, '-(x + 1)^2')).toBe('close')
  expect(recallNote(fact, '-(x + 1)^2')).toBe('Check the overall sign.')
})

test('when the engine cannot parse either side the answer is unchecked, for the learner to mark', () => {
  expect(checkRecall(entry({ body: 'MSE = SSE / (n - p' }), 'SSE/(n-p)')).toBe('unchecked')
  expect(checkRecall(entry({ body: '(x + 1)^2' }), 'two x plus one, squared')).toBe('unchecked')
  expect(checkRecall(entry({ body: '(x + 1)^2' }), '   ')).toBe('unchecked')
  expect(checkRecall(entry({ kind: 'table', body: '| df | t |' }), 'anything')).toBe('unchecked')
})

test('definitions and rules are always self-marked', () => {
  expect(checkRecall(entry({ kind: 'definition', body: 'The chance of rejecting a false null.' }), 'anything')).toBe(
    'unchecked',
  )
  expect(checkRecall(entry({ kind: 'rule', body: 'If a series converges then its terms go to zero.' }), '')).toBe(
    'unchecked',
  )
})

// Constants

test('a constant compares numerically with the precision its stored value was written to', () => {
  const g = entry({ kind: 'constant', title: 'g', body: 'g = 9.8' })
  expect(checkRecall(g, '9.8')).toBe('correct')
  expect(checkRecall(g, '9.81')).toBe('correct')
  expect(checkRecall(g, '12')).toBe('wrong')
})

test('a constant keeps its own significant figures', () => {
  const gas = entry({ kind: 'constant', title: 'R', body: 'R = 8.314' })
  expect(checkRecall(gas, '8.314')).toBe('correct')
  expect(checkRecall(gas, '8.3140')).toBe('correct')
  // A tenth is a different value, not a rounding of 8.314.
  expect(checkRecall(gas, '8.3')).toBe('close')
  expect(checkRecall(gas, '7.9')).toBe('wrong')
})

test('a constant with scientific notation matches a plain number', () => {
  const boltzmann = entry({ kind: 'constant', title: 'Boltzmann', body: 'k_B = 1.38 \\times 10^{-23}' })
  expect(checkRecall(boltzmann, '1.38e-23')).toBe('correct')
  expect(checkRecall(boltzmann, '1.4e-23')).toBe('close')
  expect(checkRecall(boltzmann, '1.38e23')).toBe('wrong')
})

test('units are optional on a constant answer', () => {
  const g = entry({ kind: 'constant', title: 'g', body: 'g = 9.8' })
  expect(checkRecall(g, '9.81 m/s^2')).toBe('correct')
  expect(checkRecall(g, '9.81 N')).toBe('correct')
})

test('a constant stored as an expression still checks numerically', () => {
  const quarter = entry({ kind: 'constant', title: 'sin(pi/4)', body: '\\frac{\\pi}{4}' })
  expect(checkRecall(quarter, '0.7854')).toBe('correct')
})

test('a constant written from constants and a power of ten checks as one value', () => {
  const vacuum = entry({ kind: 'constant', title: 'Vacuum permeability', body: '\\mu_0 = 4\\pi \\times 10^{-7}' })
  expect(checkRecall(vacuum, '1.26e-6')).toBe('correct')
  expect(checkRecall(vacuum, '1.26e6')).toBe('wrong')
})

// Sessions

test('only confirmed, non-table entries are drilled', () => {
  const entries = [
    entry(),
    entry({ id: 'e2', status: 'unverified' }),
    entry({ id: 'e3', kind: 'table', body: '| df | t |' }),
    entry({ id: 'e4', kind: 'definition', body: 'The chance of rejecting a false null.' }),
  ]
  const picked = startDrill(entries, { count: 10, random: () => 0.5 })
  expect(picked.map((item) => item.id)).toEqual(['e1', 'e4'])
})

test('a topic narrows the session to that topic', () => {
  const entries = [
    entry({ topic: 'Regression' }),
    entry({ id: 'e2', title: 'Integrating factor', body: '\\mu(x) = e^{\\int P dx}', topic: 'First-order ODEs' }),
  ]
  expect(startDrill(entries, { topic: 'First-order ODEs' }).map((item) => item.id)).toEqual(['e2'])
  expect(startDrill(entries, { topic: 'Regression' }).map((item) => item.id)).toEqual(['e1'])
})

test('the least recently drilled comes first, then a random tie-break', () => {
  const entries = [
    entry({ id: 'e1', drill: { at: 300, outcome: 'correct' } }),
    entry({ id: 'e2', drill: { at: 100, outcome: 'wrong' } }),
    entry({ id: 'e3', drill: { at: 200, outcome: 'self-correct' } }),
  ]
  expect(startDrill(entries, { random: () => 0.5 }).map((item) => item.id)).toEqual(['e2', 'e3', 'e1'])
  // Never drilled is older than any drill, but a miss still comes first.
  const fresh = [...entries, entry({ id: 'e4' })]
  expect(startDrill(fresh, { count: 3, random: () => 0.5 }).map((item) => item.id)).toEqual(['e2', 'e4', 'e3'])
})

test('an entry missed last time comes before one recalled, even if the miss is newer', () => {
  const entries = [
    entry({ id: 'old', drill: { at: 100, outcome: 'correct' } }),
    entry({ id: 'miss', drill: { at: 900, outcome: 'wrong' } }),
    entry({ id: 'self', drill: { at: 800, outcome: 'self-wrong' } }),
  ]
  expect(startDrill(entries, { random: () => 0.5 }).map((item) => item.id)).toEqual(['self', 'miss', 'old'])
})

test('the session stops at the requested count and randomises ties with the injected RNG', () => {
  const entries = [entry({ id: 'e1' }), entry({ id: 'e2' }), entry({ id: 'e3' })]
  const values = [0.9, 0.1, 0.5]
  const picked = startDrill(entries, { count: 2, random: () => values.shift()! })
  expect(picked.map((item) => item.id)).toEqual(['e2', 'e3'])
})

test('recording an outcome keeps the last drill on the entry and changes nothing else', () => {
  const before = withBank([entry()])
  const result = recordDrillOutcome(before, 'e1', 'wrong', clock(9_000))
  expect(result.data.bank?.[0]?.drill).toEqual({ at: 9_000, outcome: 'wrong' })
  expect(result.data.bank?.[0]?.status).toBe('confirmed')
  expect(result.data.bank?.[0]?.updatedAt).toBe(1)
  // A drill is not evidence, and it never moves the path.
  expect(result.data.evidence).toBe(before.evidence)
  expect(result.data.journey).toBe(before.journey)
  expect(result.saved?.kind).toBe('drill')
  expect(result.saved?.undo).toBeUndefined()
})

test('a drill record is a tiny optional field: old data parses unchanged', () => {
  const old = entry()
  expect('drill' in old).toBe(false)
  expect(bankEntry.parse(old)).toEqual(old)

  const drilled = { ...old, drill: { at: 10, outcome: 'self-wrong' as const } }
  expect(bankEntry.parse(drilled)).toEqual(drilled)
  expect(bankEntry.safeParse({ ...old, drill: { at: 10, outcome: 'guessed' } }).success).toBe(false)
})

test('the session chip says how many entries were drilled and promises no Undo', () => {
  const change = drilledChange(8)
  expect(change.kind).toBe('drill')
  expect(change.label).toBe('Drilled 8 entries')
  expect(change.undo).toBeUndefined()
  expect(drilledChange(1).label).toBe('Drilled 1 entry')
})

test('recording against an entry that is gone refuses and saves nothing', () => {
  const before = withBank([entry()])
  const result = recordDrillOutcome(before, 'missing', 'correct', clock())
  expect(result.data).toBe(before)
  expect(result.saved).toBeUndefined()
  expect(result.reason).toMatch(/no longer in the bank/)
})
