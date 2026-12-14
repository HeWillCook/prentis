import type { Activity, BeatMilestone, CheckpointBlock, SlipClass, Work } from '../contracts'
import { checkProperty, checkSymbolic, collectVars, hasBinaryAddSub, parseMath, type SymbolicResult, type SymbolicTrap } from './symbolic'

export type LocalCheckResult = {
  matches: boolean
  message: string
  kind?: SymbolicResult['kind']
  // Only set when the checker is confident about the named mistake, and only on a mismatch.
  slip?: SlipClass
}

// The one line a diagnosed slip shows. The map lives in contracts so the checker, the
// ledger and the checkpoint cannot drift apart.
export { slipLabel, slipLabels } from '../contracts'

// Only judge a response with an explicit key and an unambiguous notation.
// A unit, derivation or ambiguous expression needs a teacher, not a mismatch.
function numeric(input: string) {
  const power = /^(\d+(?:\.\d+)?)\^(?:\{(-?\d+)\}|(-?\d+))$/.exec(input.trim().replaceAll('−', '-'))
  if (power) {
    const base = Number(power[1]),
      exponent = Number(power[2] ?? power[3])
    if (!Number.isFinite(base) || Math.abs(exponent) > 100 || (!base && exponent <= 0)) return
    const value = base ** exponent
    if (Number.isFinite(value) && (value !== 0 || base === 0)) return value
    return
  }
  const parts = input
    .trim()
    .replaceAll('−', '-')
    .split('/')
    .map((s) => s.trim())
  if (parts.length > 2 || !parts.every((s) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s))) return
  if (!parts.every((part) => Number.isFinite(Number(part)))) return
  const n = Number(parts[0]) / Number(parts[1] ?? 1)
  if (Number.isFinite(n)) return n
}

type KeySpec =
  | { value: number; tolerance?: number; hint?: string }
  | { rate: number; variable: 't' | 'x'; hint?: string }
  | { expr: string; form?: 'factored' | 'expanded'; traps?: SymbolicTrap[]; tolerance?: number; hint?: string }
  | { property: Parameters<typeof checkProperty>[1]; hint?: string }

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))

// A number with a physical unit after it: "5 m", "9.81 m/s^2", "3 meters". A bare x or t
// is the course variable, not a unit, so "5x" stays an unjudged expression. The unit has to
// canonicalise, so a prose tail ("5 metres of rope") is not a measurement we can judge.
function unitNumber(input: string) {
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s+([a-zA-Zµμ°%℃][a-zA-Z0-9µμ°%℃/*·.^() -]*)$/i.exec(
    input.trim().replaceAll('−', '-'),
  )
  if (!match) return
  const unit = canonicalUnit(match[2]!)
  if (!unit) return
  const value = Number(match[1])
  return Number.isFinite(value) ? { value, unit } : undefined
}

// The units the checker may name on its own. The key type carries no unit field, so a key's
// unit is only ever a short token its hint states; everything else abstains.
const unitAliases: Record<string, string> = {
  m: 'm',
  meter: 'm',
  meters: 'm',
  metre: 'm',
  metres: 'm',
  s: 's',
  sec: 's',
  secs: 's',
  second: 's',
  seconds: 's',
  n: 'N',
  newton: 'N',
  newtons: 'N',
  kg: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  j: 'J',
  joule: 'J',
  joules: 'J',
  w: 'W',
  watt: 'W',
  watts: 'W',
  pa: 'Pa',
  pascal: 'Pa',
  pascals: 'Pa',
  mol: 'mol',
  mole: 'mol',
  moles: 'mol',
  k: 'K',
  kelvin: 'K',
  '°c': '°C',
  '℃': '°C',
  celsius: '°C',
  '%': '%',
}

// A symbol, its common aliases, or a compound of them (m/s^2, N·m, kg*m). Anything else
// (prose, an unknown symbol, a course variable) has no canonical form.
function canonicalUnit(token: string): string | undefined {
  const text = token.trim().toLowerCase()
  if (!text || text.length > 24) return undefined
  const parts: string[] = []
  for (const raw of text.split(/([/·*])/)) {
    if (raw === '/' || raw === '·' || raw === '*') {
      parts.push(raw === '/' ? '/' : '·')
      continue
    }
    const term = /^([a-zµμ°%℃]+)(?:\^(-?\d+))?$/.exec(raw.trim())
    const symbol = term ? unitAliases[term[1]!] : undefined
    if (!term || !symbol) return undefined
    parts.push(term[2] ? symbol + '^' + term[2] : symbol)
  }
  return parts.join('')
}

const compound = (unit: string) => /[/·^]/.test(unit)
const derived = new Set(['N', 'J', 'W', 'Pa'])
function unitsDiffer(a: string, b: string) {
  if (compound(a) && compound(b)) return false
  if ((compound(a) && derived.has(b)) || (compound(b) && derived.has(a))) return false
  return true
}

// The unit a key's hint states ("Force in N", "Acceleration in m/s^2"). The token is captured
// without running into prose, and it must canonicalise: "In this case, halve it." and
// "Check the units of your answer." state no unit, so the checker abstains.
function hintedUnit(hint?: string) {
  const match = hint ? /(?:\bin|\bunits? of|\bas)\s+([a-zµμ°%℃][a-z0-9µμ°%℃/*·^.-]{0,15})/i.exec(hint) : undefined
  return match?.[1] ? canonicalUnit(match[1].replace(/[.,;:]+$/, '')) : undefined
}

// The key rounded to fewer significant figures than it carries. Only a match on the
// rounded value counts as rounding too early; a different simple number never does.
function roundedTooEarly(actual: number, value: number) {
  if (!value || !Number.isFinite(value)) return false
  for (let digits = 2; digits <= 4; digits++) {
    const power = digits - Math.ceil(Math.log10(Math.abs(value)))
    const rounded = Math.round(value * 10 ** power) / 10 ** power
    if (rounded !== value && near(actual, rounded)) return true
  }
  return false
}

const simpleFactors = [2, 3, 4, 10, 100, 0.5, 1 / 3, 0.25, 0.1, 0.01]

// A missing or extra constant factor, but only for factors a learner plausibly drops
// (a doubled chain-rule factor, a stray 10) rather than every wrong number.
function factorOff(actual: number, value: number) {
  if (!value) return false
  return simpleFactors.some((factor) => near(actual, value * factor))
}

function offByOne(actual: number, value: number, hint?: string) {
  if (!Number.isInteger(value) || value === 0) return false
  // The key has to name the count (the spec's df n−1 vs n−2) for this to be confident.
  if (!hint || !/\b(df|d\.f\.)\b|degrees?\s+of\s+freedom/i.test(hint)) return false
  return near(actual, value + 1) || near(actual, value - 1)
}

function numericSlip(actual: number, value: number, hint?: string): SlipClass | undefined {
  if (value !== 0 && near(actual, -value)) return 'sign'
  if (value !== 0 && near(actual, 1 / value)) return 'reciprocal'
  if (roundedTooEarly(actual, value)) return 'rounding'
  if (offByOne(actual, value, hint)) return 'off-by-one'
  if (factorOff(actual, value)) return 'factor'
}

// The symbolic checker already names sign, missing + C and constant factor. Reciprocal
// is its own geometry: the learner inverted the whole expression.
function symbolicSlip(result: SymbolicResult, answer: string, expected: string, tolerance?: number): SlipClass | undefined {
  if (result.matches) return
  if (result.kind === 'sign') return 'sign'
  if (result.kind === 'constant_c') return 'constant-missing'
  if (result.kind === 'factor') return 'factor'
  if (result.kind !== 'mismatch') return
  // Only plain expressions can be inverted; a tuple, set or equation cannot.
  if (!parseMath(expected)) return
  return checkSymbolic(answer, `1/(${expected})`, { tolerance })?.matches ? 'reciprocal' : undefined
}

function checkedSymbolic(
  answer: string,
  expected: string,
  options: { tolerance?: number; form?: 'factored' | 'expanded'; traps?: SymbolicTrap[]; hint?: string },
): LocalCheckResult | undefined {
  const result = checkSymbolic(answer, expected, options)
  if (!result) return undefined
  const slip = symbolicSlip(result, answer, expected, options.tolerance)
  return slip ? { ...result, slip } : result
}

function mismatch(message: string, slip: SlipClass | undefined): LocalCheckResult {
  return { matches: false, kind: 'mismatch', message, ...(slip ? { slip } : {}) }
}

export function evaluateKey(answer: string, check: KeySpec | undefined): LocalCheckResult | undefined {
  if (!answer.trim() || !check) return undefined
  if ('expr' in check) {
    return checkedSymbolic(answer, check.expr, {
      tolerance: check.tolerance,
      form: check.form,
      traps: check.traps,
      hint: check.hint,
    })
  }
  if ('property' in check) {
    return checkProperty(answer, check.hint ? { ...check.property, hint: check.property.hint ?? check.hint } : check.property)
  }
  if ('rate' in check) {
    const simple = answer.replaceAll('−', '-').replace(/\s+/g, '')
    const exponent = /^(?:exp\(([^()]+)\)|e\^(?:\(([^()]+)\)|\{([^{}]+)\}|([^(){}]+)))$/.exec(simple)
    const body = exponent?.slice(1).find(Boolean)
    const term = /^([+-]?)(?:(\d+(?:\.\d+)?)\*?)?([tx])$/.exec(body ?? '')
    if (!term || term[3] !== check.variable) return
    const rate = Number(term[1] + (term[2] ?? '1'))
    if (rate === check.rate) return { matches: true, kind: 'exact', message: 'Matches the key.' }
    const slip = check.rate !== 0 && rate === -check.rate ? 'sign' : undefined
    return mismatch('Try again. ' + (check.hint ?? 'Check the exponent against the equation.'), slip)
  }
  const actual = numeric(answer)
  if (actual === undefined) {
    // A unit the key names but the answer gets wrong is the one unit slip the checker can
    // name without guessing: the number agrees with the key and only the unit differs, both
    // canonically known. A bare number still matches, because the key carries no unit field
    // and a slip may never turn a match into a miss. Every other unparsed answer abstains.
    const measured = unitNumber(answer)
    const expectedUnit = hintedUnit(check.hint)
    // Two compound units ("m/s^2", "m·s^-2") can be one unit written two ways, and so can a
    // derived unit and its base form ("N", "kg·m/s^2"). The checker can't tell those apart,
    // so it names a unit slip only when no such rewriting could make the answer right.
    if (
      measured &&
      expectedUnit &&
      near(measured.value, check.value) &&
      measured.unit !== expectedUnit &&
      unitsDiffer(measured.unit, expectedUnit)
    ) {
      return mismatch('Try again. ' + (check.hint ?? 'Keep the unit the key asks for.'), 'unit')
    }
    // Only allow pure variable-free exact constants (like pi/4, sqrt(2)/2) against numeric keys.
    // Abstain on units ("5 m", "5 N") and restated arithmetic ("2 + 3").
    const ast = parseMath(answer)
    if (!ast || collectVars(ast).size > 0 || hasBinaryAddSub(ast)) return undefined
    return checkedSymbolic(answer, String(check.value), { tolerance: check.tolerance, hint: check.hint })
  }
  const tolerance = check.tolerance ?? 8 * Number.EPSILON * Math.max(Math.abs(check.value), Math.abs(actual))
  if (Math.abs(check.value - actual) <= tolerance) return { matches: true, kind: 'exact', message: 'Matches the key.' }
  return mismatch(
    'Try again. ' + (check.hint ?? 'Check the numbers and signs.'),
    numericSlip(actual, check.value, check.hint),
  )
}

export function checkBeatCheckpoint(
  block: CheckpointBlock,
  input: string,
  variantIndex = 0,
): LocalCheckResult | undefined {
  const answer = input.trim()
  if (!answer) return undefined
  if (variantIndex > 0 && block.variants?.[variantIndex - 1]) {
    const v = block.variants[variantIndex - 1]!
    return checkedSymbolic(answer, v.answerExpr, {
      form: block.form,
      traps: v.traps ?? block.traps,
      hint: v.hints?.[0],
    })
  }
  if (block.check) return evaluateKey(answer, block.check)
  if (block.answerExpr) {
    return checkedSymbolic(answer, block.answerExpr, {
      form: block.form,
      traps: block.traps,
      hint: block.hints?.[0],
    })
  }
  return undefined
}

// A milestone writes no evidence and shows only its message, so a slip named there would
// never reach the ledger or a draft: the verdict travels, the slip does not.
function withoutSlip(result: LocalCheckResult | undefined): LocalCheckResult | undefined {
  if (!result?.slip) return result
  return { matches: result.matches, message: result.message, ...(result.kind ? { kind: result.kind } : {}) }
}

export function checkBeatMilestone(milestone: BeatMilestone, input: string): LocalCheckResult | undefined {
  const answer = input.trim()
  if (!answer) return undefined
  if (milestone.check) return withoutSlip(evaluateKey(answer, milestone.check))
  if (milestone.answerExpr) {
    return withoutSlip(
      checkedSymbolic(answer, milestone.answerExpr, {
        traps: milestone.traps,
        hint: milestone.hints?.[0],
      }),
    )
  }
  return undefined
}

export function localCheck(tool: Activity, work: Work): LocalCheckResult | undefined {
  if (!work.input.trim() || work.shown) return
  const answer = work.input.trim()
  const check =
    tool.kind === 'steps'
      ? tool.steps[work.index]?.check
      : tool.kind === 'cards'
        ? tool.cards[work.index]?.check
        : tool.kind === 'canvas'
          ? tool.question?.check
          : undefined
  if (tool.kind === 'quiz' && tool.choices)
    return answer === tool.answer
      ? { matches: true, kind: 'exact', message: 'Matches the key.' }
      : { matches: false, kind: 'mismatch', message: 'Try again. Compare the choices before revealing.' }
  if (check) return evaluateKey(answer, check)
  if (tool.kind === 'quiz') {
    const expected = numeric(tool.answer)
    const actual = numeric(answer)
    if (actual === undefined || expected === undefined) return
    const tolerance = 8 * Number.EPSILON * Math.max(Math.abs(expected), Math.abs(actual))
    return Math.abs(expected - actual) <= tolerance
      ? { matches: true, kind: 'exact', message: 'Matches the key.' }
      : mismatch('Try again. Check the numbers and signs.', numericSlip(actual, expected))
  }
  return undefined
}
