import { expect, test } from 'vitest'
import {
  addBankEntry,
  confirmBankEntry,
  drillPrompt,
  drilledChange,
  recordDrillOutcome,
  recallResult,
  outsideSitting,
  startDrill,
  type Clock,
} from '../src/app'
import { bankEntry, type BankEntry, type Subject } from '../src/contracts'
import { newSubject } from '../src/app'

const clock = (now = 5_000): Clock => ({ now, day: '2026-12-14', id: () => 'made-up' })

// The drill's whole judgement, read directly: one result, never a verdict split from its note.
const check = (fact: BankEntry, answer: string) => recallResult(fact, answer, outsideSitting).outcome
const note = (fact: BankEntry, answer: string) => recallResult(fact, answer, outsideSitting).note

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
  const prompt = drillPrompt(fact, outsideSitting)!
  expect(prompt.title).toBe('Mean squared error')
  expect(prompt.ask).toBe('Write the formula.')
  expect(prompt.appliesWhen).toBe('Simple linear regression')
  expect(prompt.symbols).toEqual([{ symbol: 'n', meaning: 'sample size' }])
  expect(JSON.stringify(prompt)).not.toContain('SSE')
})

test('each drillable kind gets its own ask, and never the body', () => {
  const constant = drillPrompt(entry({ kind: 'constant', title: 'g', body: 'g = 9.8' }), outsideSitting)!
  expect(constant.ask).toBe('Give the value.')
  expect(JSON.stringify(constant)).not.toContain('9.8')

  const definition = drillPrompt(entry({ kind: 'definition', title: 'Power', body: 'The chance of rejecting a false null.' }), outsideSitting)!
  expect(definition.ask).toBe('Say what it means.')
  expect(JSON.stringify(definition)).not.toContain('false null')

  const rule = drillPrompt(entry({ kind: 'rule', title: 'Chain rule', body: "d/dx f(g(x)) = f'(g(x))g'(x)" }), outsideSitting)!
  expect(rule.ask).toBe('State the rule.')
  expect(JSON.stringify(rule)).not.toContain('f(g(x))')
})

// A symbol gloss can restate the fact it was meant to explain, which would put the answer
// on the prompt. That gloss is not shown.
test('a symbol whose meaning contains the fact is not shown in the prompt', () => {
  const fact = entry({
    body: 'MSE = SSE / (n - p)',
    symbols: [
      { symbol: 'n', meaning: 'sample size' },
      { symbol: 'SSE', meaning: 'the sum of squares in MSE = SSE / (n - p)' },
    ],
  })
  expect(drillPrompt(fact, outsideSitting)!.symbols).toEqual([{ symbol: 'n', meaning: 'sample size' }])
})

test('a captioned formula hides a gloss that restates it and still shows the other glosses', () => {
  const fact = entry({
    body: '$$MSE = SSE / (n - p)$$\n\nMean squared error.\n\n- **$n - p$ (degrees of freedom)**: the denominator.',
    symbols: [
      { symbol: 'n - p', meaning: 'residual degrees of freedom' },
      { symbol: 'SSE', meaning: 'the sum of squares in MSE = SSE / (n - p)' },
    ],
  })
  expect(drillPrompt(fact, outsideSitting)!.symbols).toEqual([{ symbol: 'n - p', meaning: 'residual degrees of freedom' }])
})

test('a table is not drilled, because reading rows back is not recall', () => {
  expect(drillPrompt(entry({ kind: 'table', title: 't-table', body: '| df | t |' }), outsideSitting)).toBeUndefined()
})

// Formulas

test('an algebraically equivalent formula is correct', () => {
  const fact = entry({ body: '(x + 1)^2' })
  expect(check(fact, 'x^2 + 2x + 1')).toBe('correct')
  expect(note(fact, 'x^2 + 2x + 1')).toBe('Same formula, written differently.')
  expect(check(fact, '(x + 1)^2')).toBe('correct')
  expect(note(fact, '(x + 1)^2')).toBeUndefined()
})

test('e^x and exp(x) are the same formula, as far as the engine reads them', () => {
  expect(check(entry({ body: 'e^{-2t}' }), 'exp(-2t)')).toBe('correct')
})

test('a formula recalled as just its right-hand side still matches the stored equation', () => {
  expect(check(entry(), 'SSE / (n - p)')).toBe('correct')
})

test('a captioned formula with part lines is checked by its formula alone', () => {
  const fact = entry({
    body: '$$MSE = SSE / (n - p)$$\n\nMean squared error.\n\n- **$n - p$ (degrees of freedom)**: the denominator.',
  })
  expect(check(fact, 'MSE = SSE / (n - p)')).toBe('correct')
  expect(note(fact, 'MSE = SSE / (n - p)')).toBeUndefined()
  expect(check(fact, 'SSE / (n - p)')).toBe('correct')
  expect(check(fact, 'MSE = SSE / (n - p) + 1')).toBe('wrong')
})

// "4" is not "x^2 = 4": the equation is the kept fact, and an answer that drops its left
// side is a different recall. Only a stored equation that names a quantity ("MSE") reads
// as its own right-hand side.
test('an answer is only the right-hand side when the stored left side names the fact', () => {
  expect(check(entry({ body: 'x^2 = 4' }), '4')).toBe('unchecked')
  expect(check(entry({ body: 'y^2 = x' }), 'x')).toBe('unchecked')
  expect(check(entry({ body: 'MSE = SSE / (n - p)' }), 'SSE / (n - p)')).toBe('correct')
  expect(check(entry({ body: 'mu = sum(x) / n' }), 'sum(x) / n')).toBe('correct')
})

test('a different formula is wrong, and a sign slip is close', () => {
  const fact = entry({ body: '(x + 1)^2' })
  expect(check(fact, '(x + 1)^3')).toBe('wrong')
  expect(note(fact, '(x + 1)^3')).toBeUndefined()
  expect(check(fact, '-(x + 1)^2')).toBe('close')
  expect(note(fact, '-(x + 1)^2')).toBe('Check the overall sign.')
})

test('when the engine cannot parse either side the answer is unchecked, for the learner to mark', () => {
  expect(check(entry({ body: 'MSE = SSE / (n - p' }), 'SSE/(n-p)')).toBe('unchecked')
  expect(check(entry({ body: '(x + 1)^2' }), 'two x plus one, squared')).toBe('unchecked')
  expect(check(entry({ body: '(x + 1)^2' }), '   ')).toBe('unchecked')
  expect(check(entry({ kind: 'table', body: '| df | t |' }), 'anything')).toBe('unchecked')
})

test('definitions and rules are always self-marked', () => {
  expect(check(entry({ kind: 'definition', body: 'The chance of rejecting a false null.' }), 'anything')).toBe(
    'unchecked',
  )
  expect(check(entry({ kind: 'rule', body: 'If a series converges then its terms go to zero.' }), '')).toBe(
    'unchecked',
  )
})

// Constants

test('a constant compares numerically with the precision its stored value was written to', () => {
  const g = entry({ kind: 'constant', title: 'g', body: 'g = 9.8' })
  expect(check(g, '9.8')).toBe('correct')
  expect(check(g, '9.81')).toBe('correct')
  expect(check(g, '12')).toBe('wrong')
})

test('a constant keeps its own significant figures', () => {
  const gas = entry({ kind: 'constant', title: 'R', body: 'R = 8.314' })
  expect(check(gas, '8.314')).toBe('correct')
  expect(check(gas, '8.3140')).toBe('correct')
  // A tenth is a different value, not a rounding of 8.314.
  expect(check(gas, '8.3')).toBe('close')
  expect(check(gas, '7.9')).toBe('wrong')
})

test('a constant with scientific notation matches a plain number', () => {
  const boltzmann = entry({ kind: 'constant', title: 'Boltzmann', body: 'k_B = 1.38 \\times 10^{-23}' })
  expect(check(boltzmann, '1.38e-23')).toBe('correct')
  expect(check(boltzmann, '1.4e-23')).toBe('close')
  expect(check(boltzmann, '1.38e23')).toBe('wrong')
})

test('units are optional on a constant answer, but an unverifiable unit is no verdict', () => {
  const g = entry({ kind: 'constant', title: 'g', body: 'g = 9.8 m/s^2' })
  // Leaving the stored unit off is still the value.
  expect(check(g, '9.81')).toBe('correct')
  // The same unit is the same value.
  expect(check(g, '9.81 m/s^2')).toBe('correct')
  // A different unit is not checked: 9.81 N is a force, not g.
  expect(check(g, '9.81 N')).toBe('unchecked')
  expect(note(g, '9.81 N')).toBe('Checked without units.')
  // Neither is a unit the stored entry never carried.
  const bare = entry({ kind: 'constant', title: 'g', body: 'g = 9.8' })
  expect(check(bare, '9.81 m/s^2')).toBe('unchecked')
  expect(note(bare, '9.81 m/s^2')).toBe('Checked without units.')
})

// A number followed by more than a unit is not the stored value. Reading only the first
// number called all of these g = 9.8.
test('a value with an operator after the number is not a value', () => {
  const g = entry({ kind: 'constant', title: 'g', body: 'g = 9.8' })
  expect(check(g, '9.8/2 m/s^2')).toBe('unchecked')
  expect(check(g, '9.8 x 2')).toBe('unchecked')
  expect(check(g, '9.8 + 1000 m')).toBe('unchecked')
  expect(check(g, '9.81 m/s^2')).toBe('unchecked')
  expect(check(g, '9.8')).toBe('correct')
  expect(check(g, '9.8 m/s^2')).toBe('unchecked')
  expect(check(entry({ kind: 'constant', title: 'g', body: 'g = 9.8 m/s^2' }), '9.8 m/s^2')).toBe('correct')
})

test('a number times a power of ten is read whole on both sides', () => {
  const planck = entry({ kind: 'constant', title: 'Planck', body: 'h = 6.626 x 10^-34' })
  expect(check(planck, '6.626e-34')).toBe('correct')
  expect(check(planck, '6.626×10^{-34}')).toBe('correct')
  expect(check(planck, '6.626 x 10^-34')).toBe('correct')
  expect(check(planck, '6.626e-33')).toBe('wrong')
  // Only the literal plus its unit may follow: a second factor is not the value.
  expect(check(planck, '6.626 x 10^-34 x 2')).toBe('unchecked')
  const light = entry({ kind: 'constant', title: 'c', body: 'c = 3 x 10^8' })
  expect(check(light, '3e8')).toBe('correct')
  expect(check(light, '3 x 10^8')).toBe('correct')
})

test('a constant stored as an expression still checks numerically', () => {
  const quarter = entry({ kind: 'constant', title: 'sin(pi/4)', body: '\\frac{\\pi}{4}' })
  expect(check(quarter, '0.7854')).toBe('correct')
})

test('a captioned constant is checked by its value portion', () => {
  const g = entry({ kind: 'constant', title: 'g', body: '$$g = 9.8$$\n\nStandard gravity.' })
  expect(check(g, '9.8')).toBe('correct')
})

test('a constant written from constants and a power of ten checks as one value', () => {
  const vacuum = entry({ kind: 'constant', title: 'Vacuum permeability', body: '\\mu_0 = 4\\pi \\times 10^{-7}' })
  expect(check(vacuum, '1.26e-6')).toBe('correct')
  expect(check(vacuum, '1.26e6')).toBe('wrong')
})

// Sessions

test('only confirmed, non-table entries are drilled', () => {
  const entries = [
    entry(),
    entry({ id: 'e2', status: 'unverified' }),
    entry({ id: 'e3', kind: 'table', body: '| df | t |' }),
    entry({ id: 'e4', kind: 'definition', body: 'The chance of rejecting a false null.' }),
  ]
  const picked = startDrill(entries, outsideSitting, { count: 10, random: () => 0.5 }).entries
  expect(picked.map((item) => item.id)).toEqual(['e1', 'e4'])
})

test('a topic narrows the session to that topic', () => {
  const entries = [
    entry({ topic: 'Regression' }),
    entry({ id: 'e2', title: 'Integrating factor', body: '\\mu(x) = e^{\\int P dx}', topic: 'First-order ODEs' }),
  ]
  expect(startDrill(entries, outsideSitting, { topic: 'First-order ODEs' }).entries.map((item) => item.id)).toEqual(['e2'])
  expect(startDrill(entries, outsideSitting, { topic: 'Regression' }).entries.map((item) => item.id)).toEqual(['e1'])
})

test('the least recently drilled comes first, then a random tie-break', () => {
  const entries = [
    entry({ id: 'e1', drill: { at: 300, outcome: 'correct' } }),
    entry({ id: 'e2', drill: { at: 100, outcome: 'wrong' } }),
    entry({ id: 'e3', drill: { at: 200, outcome: 'self-correct' } }),
  ]
  expect(startDrill(entries, outsideSitting, { random: () => 0.5 }).entries.map((item) => item.id)).toEqual(['e2', 'e3', 'e1'])
  // Never drilled is older than any drill, but a miss still comes first.
  const fresh = [...entries, entry({ id: 'e4' })]
  expect(startDrill(fresh, outsideSitting, { count: 3, random: () => 0.5 }).entries.map((item) => item.id)).toEqual(['e2', 'e4', 'e3'])
})

test('an entry missed last time comes before one recalled, even if the miss is newer', () => {
  const entries = [
    entry({ id: 'old', drill: { at: 100, outcome: 'correct' } }),
    entry({ id: 'miss', drill: { at: 900, outcome: 'wrong' } }),
    entry({ id: 'self', drill: { at: 800, outcome: 'self-wrong' } }),
  ]
  expect(startDrill(entries, outsideSitting, { random: () => 0.5 }).entries.map((item) => item.id)).toEqual(['self', 'miss', 'old'])
})

test('the session stops at the requested count and randomises ties with the injected RNG', () => {
  const entries = [entry({ id: 'e1' }), entry({ id: 'e2' }), entry({ id: 'e3' })]
  const values = [0.9, 0.1, 0.5]
  const picked = startDrill(entries, outsideSitting, { count: 2, random: () => values.shift()! }).entries
  expect(picked.map((item) => item.id)).toEqual(['e2', 'e3'])
})

test('recording an outcome keeps the last drill on the entry and changes nothing else', () => {
  const before = withBank([entry()])
  const result = recordDrillOutcome(before, 'e1', 'wrong', clock(9_000))
  expect(result.data.bank?.[0]?.drill).toEqual({ at: 9_000, outcome: 'wrong', step: 0 })
  expect(result.data.bank?.[0]?.status).toBe('confirmed')
  expect(result.data.bank?.[0]?.updatedAt).toBe(1)
  // A drill is not evidence, and it never moves the path.
  expect(result.data.evidence).toBe(before.evidence)
  expect(result.data.journey).toBe(before.journey)
  expect(result.saved?.kind).toBe('drill')
  expect(result.saved?.undo).toBeUndefined()
})

test('a clean drill climbs the bank ladder, a self-marked right holds, and a miss resets it', () => {
  let data = withBank([entry()])
  data = recordDrillOutcome(data, 'e1', 'correct', clock(1_000)).data
  expect(data.bank?.[0]?.drill).toEqual({ at: 1_000, outcome: 'correct', step: 1 })
  data = recordDrillOutcome(data, 'e1', 'correct', clock(2_000)).data
  expect(data.bank?.[0]?.drill).toMatchObject({ outcome: 'correct', step: 2 })
  // The learner's own right is not a clean right, so it holds the rung it already reached.
  data = recordDrillOutcome(data, 'e1', 'self-correct', clock(3_000)).data
  expect(data.bank?.[0]?.drill).toMatchObject({ outcome: 'self-correct', step: 2 })
  // "I didn't" and "Show it" are both self-marked misses, so they return to the first rung
  // exactly as a checked miss does.
  data = recordDrillOutcome(data, 'e1', 'self-wrong', clock(4_000)).data
  expect(data.bank?.[0]?.drill).toMatchObject({ outcome: 'self-wrong', step: 0 })
  data = recordDrillOutcome(data, 'e1', 'correct', clock(5_000)).data
  data = recordDrillOutcome(data, 'e1', 'wrong', clock(6_000)).data
  expect(data.bank?.[0]?.drill).toMatchObject({ outcome: 'wrong', step: 0 })
  // The top rung holds rather than growing past the ladder.
  const top = withBank([entry({ drill: { at: 1, outcome: 'correct', step: 4 } })])
  expect(recordDrillOutcome(top, 'e1', 'correct', clock()).data.bank?.[0]?.drill).toMatchObject({ step: 4 })
})

test('a drill record is a tiny optional field: old data parses unchanged', () => {
  const old = entry()
  expect('drill' in old).toBe(false)
  expect(bankEntry.parse(old)).toEqual(old)

  const drilled = { ...old, drill: { at: 10, outcome: 'self-wrong' as const } }
  expect(bankEntry.parse(drilled)).toEqual(drilled)
  expect(bankEntry.safeParse({ ...old, drill: { at: 10, outcome: 'guessed' } }).success).toBe(false)
  expect(bankEntry.safeParse({ ...old, drill: { at: 10, outcome: 'correct', step: 5 } }).success).toBe(false)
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

// The drill's pool already leaves these out; the write refuses them too, because a chip
// that says "Drilled 1 entry" must never stand for an unverified or tabular fact.
test('recording a drill on an unconfirmed or tabular entry refuses and saves nothing', () => {
  const unverified = withBank([entry({ status: 'unverified' })])
  const unconfirmed = recordDrillOutcome(unverified, 'e1', 'correct', clock())
  expect(unconfirmed.data).toBe(unverified)
  expect(unconfirmed.saved).toBeUndefined()
  expect(unconfirmed.reason).toMatch(/kept/)

  const table = withBank([entry({ kind: 'table', title: 't-table', body: '| df | t |' })])
  const skipped = recordDrillOutcome(table, 'e1', 'correct', clock())
  expect(skipped.data).toBe(table)
  expect(skipped.saved).toBeUndefined()
  expect(skipped.reason).toMatch(/table/i)
})

test('a drill record that cannot be written says so, not that the entry is gone', () => {
  const before = withBank([entry()])
  const result = recordDrillOutcome(before, 'e1', 'correct', clock(-1))
  expect(result.data).toBe(before)
  expect(result.saved).toBeUndefined()
  expect(result.reason).not.toMatch(/no longer in the bank/)
  expect(result.reason).toMatch(/could not be recorded/)
})

// Undo belongs to the change that made the entry. Drilling it afterwards is not an edit
// to the fact, so it must not turn Undo away.
test('drilling an entry does not stop Undo from taking back its confirmation', () => {
  const before = withBank([entry({ status: 'unverified' })])
  const confirmed = confirmBankEntry(before, 'e1', clock(2_000))
  const drilled = recordDrillOutcome(confirmed.data, 'e1', 'correct', clock(3_000))
  expect(drilled.data.bank?.[0]?.drill).toEqual({ at: 3_000, outcome: 'correct', step: 1 })
  expect(confirmed.saved?.refusal?.(drilled.data)).toBeUndefined()
  const undone = confirmed.saved!.undo!(drilled.data)
  expect(undone.bank?.[0]?.status).toBe('unverified')
})

test('drilling a just-added entry does not stop Undo from removing it', () => {
  const added = addBankEntry(
    withBank([]),
    {
      kind: 'formula',
      title: 'MSE',
      body: 'MSE = SSE / (n - p)',
      source: { kind: 'learner', label: 'Typed it in' },
      by: 'learner',
    },
    clock(1_000),
    true,
  )
  const drilled = recordDrillOutcome(added.data, 'made-up', 'correct', clock(2_000))
  expect(added.saved?.refusal?.(drilled.data)).toBeUndefined()
  expect(added.saved!.undo!(drilled.data).bank ?? []).toEqual([])
})

test('a definition keeps a gloss that only shares its first line, because its whole body is the fact', () => {
  const power = entry({
    kind: 'definition',
    title: 'Power',
    body: 'Power\n\nThe probability of rejecting the null when it is false.',
    symbols: [{ symbol: '1 - β', meaning: 'Power of the test' }],
  })
  expect(drillPrompt(power, outsideSitting)!.symbols).toEqual([{ symbol: '1 - β', meaning: 'Power of the test' }])
})

test('a formula body with two display blocks is checked whole, not by its first equation', () => {
  const system = entry({ title: 'System', body: '$$x + y = 1$$\n\n$$x - y = 3$$' })
  expect(check(system, 'x + y = 1')).not.toBe('correct')
})
