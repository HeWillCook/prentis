import type { Activity, BeatMilestone, CheckpointBlock, SlipClass, Work } from '../contracts'
import { checkProperty, checkSymbolic, collectVars, hasBinaryAddSub, parseMath, type SymbolicResult, type SymbolicTrap } from './symbolic'

export type LocalCheckResult = {
  matches: boolean
  message: string
  kind?: SymbolicResult['kind']
  // Only set when the checker is confident about the named mistake.
  slip?: SlipClass
}

// The one line the checkpoint shows for a diagnosed slip.
export const slipLabels: Record<SlipClass, string> = {
  sign: 'Sign flipped',
  'constant-missing': 'Missing + C',
  factor: 'Off by a constant factor',
  reciprocal: 'Upside down',
  unit: 'Unit dropped or wrong',
  rounding: 'Rounded too early / wrong sig figs',
  'off-by-one': 'Off by one',
}
export function slipLabel(slip: SlipClass) {
  return slipLabels[slip]
}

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
// is the course variable, not a unit, so "5x" stays an unjudged expression.
function unitNumber(input: string) {
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s+([a-zA-Zµμ°][a-zA-Z0-9µμ°/*·.^() -]*)$/i.exec(
    input.trim().replaceAll('−', '-'),
  )
  if (!match) return
  const unit = match[2]!.trim()
  if (unit === 'x' || unit === 't') return
  const value = Number(match[1])
  return Number.isFinite(value) ? { value, unit: unit.toLowerCase() } : undefined
}

// The unit a key's hint states ("Force in N"). Without one, the checker keeps its old
// contract and abstains on a unit rather than calling it wrong.
function hintedUnit(hint?: string) {
  const match = hint ? /\b(?:in|units? of|as)\s+([a-zA-Zµμ°][a-zA-Z0-9µμ°/*·.^() -]*)/i.exec(hint) : undefined
  return match?.[1]?.trim().toLowerCase().replace(/[.,;:]+$/, '')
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
    // A unit the key itself names, but the answer disagrees with, is the one unit slip the
    // checker can name without guessing; an unstated unit still abstains.
    const measured = unitNumber(answer)
    const expectedUnit = hintedUnit(check.hint)
    if (measured && expectedUnit && near(measured.value, check.value) && measured.unit !== expectedUnit) {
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

export function checkBeatMilestone(milestone: BeatMilestone, input: string): LocalCheckResult | undefined {
  const answer = input.trim()
  if (!answer) return undefined
  if (milestone.check) return evaluateKey(answer, milestone.check)
  if (milestone.answerExpr) {
    return checkedSymbolic(answer, milestone.answerExpr, {
      traps: milestone.traps,
      hint: milestone.hints?.[0],
    })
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
