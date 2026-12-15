import { expect, test } from 'vitest'
import type { BankEntry } from '../contracts'
import { localAnswer } from './localAnswer'
import { outsideSitting } from '../learning'

const answer = (question: string, entries: BankEntry[] = bank) => localAnswer(question, entries, outsideSitting).match

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'e1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'My notes' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 0,
    updatedAt: 0,
    ...over,
  }
}

const mse = entry()
const g = entry({ id: 'e2', kind: 'constant', title: 'g', body: '9.81 m/s²', symbols: [{ symbol: 'g', meaning: 'gravitational acceleration' }] })
const r = entry({ id: 'e3', kind: 'constant', title: 'Gas constant', body: '8.314 J/(mol·K)', symbols: [{ symbol: 'R', meaning: 'gas constant' }] })
const pValue = entry({ id: 'e4', kind: 'definition', title: 'p-value', body: 'The probability of a result at least this extreme when the null holds.' })
const mean = entry({ id: 'e5', kind: 'definition', title: 'Mean', body: 'The average value.', symbols: [{ symbol: 'μ(x)', meaning: 'mean of x' }] })
const integrating = entry({ id: 'e6', kind: 'formula', title: 'Integrating factor', body: 'e^{∫P dx}' })
const method = entry({ id: 'e7', kind: 'rule', title: 'Integrating factor method', body: 'Multiply by the integrating factor.' })
const standardError = entry({ id: 'e8', kind: 'formula', title: 'Standard error', body: 'SE = s / √n' })
const logistic = entry({ id: 'e9', kind: 'formula', title: 'Logistic growth', body: 'N(t) = K / (1 + e^{-rt})' })
const expectedValue = entry({ id: 'e10', kind: 'definition', title: 'Expected value', body: 'Σ x p(x)' })
const identityMatrix = entry({ id: 'e11', kind: 'definition', title: 'Identity matrix', body: 'A square matrix with ones on the diagonal.' })
const ruleOf72 = entry({ id: 'e12', kind: 'rule', title: 'Rule of 72', body: 'Doubling time ≈ 72 / r%' })
const continuity = entry({ id: 'e13', kind: 'formula', title: 'Continuity equation', body: '∇ · J + ∂ρ/∂t = 0' })

const bank = [mse, g, r, pValue, mean, integrating, method, standardError, logistic, expectedValue, identityMatrix, ruleOf72, continuity]

const answers = (question: string) => answer(question)?.entry.title

test.each([
  ["what's the formula for MSE", 'MSE'],
  ['what is the formula for MSE', 'MSE'],
  ['what is the value of MSE', 'MSE'],
  ['what is MSE', 'MSE'],
  ['what is m s e', 'MSE'],
  ['remind me of the MSE formula', 'MSE'],
  ['define MSE', 'MSE'],
  ['what is g', 'g'],
  ['value of g', 'g'],
  ['value of R', 'Gas constant'],
  ['what does R mean', 'Gas constant'],
  ['what is a p-value', 'p-value'],
  ['define p-value', 'p-value'],
  ['what does μ(x) mean', 'Mean'],
  ['what does \\mu(x) mean', 'Mean'],
  ['what is the integrating factor', 'Integrating factor'],
  ['remind me of the integrating factor formula', 'Integrating factor'],
  ['what is the standard error formula', 'Standard error'],
  ['formula for logistic growth', 'Logistic growth'],
  ['definition of the logistic growth', 'Logistic growth'],
])('answers the lookup %s', (question, title) => {
  expect(answers(question)).toBe(title)
})

// A name can end in a word the bank also uses to frame lookups ("constant", "value",
// "equation"). The whole name is tried before its framing word is taken off.
test.each([
  ['what is the gas constant', 'Gas constant'],
  ['what is the expected value', 'Expected value'],
  ['what is the identity matrix', 'Identity matrix'],
  ['what is the rule of 72', 'Rule of 72'],
  ['what is the continuity equation', 'Continuity equation'],
])('keeps a name that ends in a framing word: %s', (question, title) => {
  expect(answers(question)).toBe(title)
})

test('a name that starts a longer title still answers', () => {
  // "Integrating factor" is the start of "Integrating factor method", so it is a strong
  // name match; the body of another entry mentioning a phrase never counts.
  expect(answer('what is the integrating factor', [method])?.entry.title).toBe('Integrating factor method')
  const prose = entry({ id: 'e10', title: 'Separation of variables', body: 'Use the integrating factor when the equation is linear.' })
  expect(answer('what is the integrating factor', [prose])).toBeUndefined()
  expect(answer('what is the integrating factor', [entry({ id: 'e11', title: 'Linear ODE', mistake: 'I forgot the integrating factor.' })])).toBeUndefined()
})

test.each([
  ['why is the integrating factor e^∫P', 'why'],
  ['check my formula for MSE', 'check'],
  ['how do I find the integrating factor', 'how'],
  ['solve for R', 'solve'],
  ['explain the standard error', 'explain'],
  ['help me with the MSE formula', 'help'],
  ['derive the integrating factor formula', 'derive'],
  ['what is the formula for MSE and why does it work', 'why inside'],
  ['what is the formula for MSE? I got 12', 'working'],
  ['what is 2+2', 'arithmetic'],
  ['is my MSE formula right', 'my work'],
  ['what formula should I use for MSE', 'should'],
  ['what is MSE = SSE / (n - p)', 'an equation'],
  ['what is the formula for the thing we did in class last week', 'no name'],
  ['what is the variance of the sample mean', 'a longer phrase'],
  ['what is it', 'no fact'],
  ['what are the assumptions of the test', 'not a name'],
])('leaves %s to the teacher (%s)', (question) => {
  expect(answer(question, bank)).toBeUndefined()
})

test('an unconfirmed entry never answers', () => {
  expect(answer('what is MSE', [entry({ status: 'unverified' })])).toBeUndefined()
  expect(answer('what is g', [entry({ id: 'e2', title: 'g', status: 'unverified' })])).toBeUndefined()
})

test('one confirmed entry answers even when an unconfirmed one shares the name', () => {
  const confirmed = entry({ id: 'a' })
  const unconfirmed = entry({ id: 'b', status: 'unverified' })
  expect(answer('what is MSE', [confirmed, unconfirmed])?.entry.id).toBe('a')
})

test('two entries that answer the same name go to the teacher', () => {
  const first = entry({ id: 'a' })
  const second = entry({ id: 'b', body: 'MSE = SSE / (n - 1)' })
  expect(answer('what is MSE', [first, second])).toBeUndefined()
})

test('a symbol two confirmed entries carry goes to the teacher', () => {
  const ideal = entry({
    id: 'a',
    kind: 'constant',
    title: 'Ideal gas constant',
    body: 'R = 8.314 J/(mol·K)',
    symbols: [{ symbol: 'R', meaning: 'ideal gas constant' }],
  })
  const specific = entry({
    id: 'b',
    kind: 'constant',
    title: 'Specific gas constant',
    body: 'R = 287 J/(kg·K)',
    symbols: [{ symbol: 'R', meaning: 'specific gas constant' }],
  })
  expect(answer('value of R', [ideal, specific])).toBeUndefined()
})

test('an empty or overlong question never answers', () => {
  expect(answer('', bank)).toBeUndefined()
  expect(answer('   ', bank)).toBeUndefined()
  expect(answer('what is the formula for ' + 'x '.repeat(200), bank)).toBeUndefined()
})
