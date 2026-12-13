import type { Activity, BeatMilestone, CheckpointBlock, Work } from '../contracts'
import { checkProperty, checkSymbolic, collectVars, hasBinaryAddSub, parseMath, type SymbolicResult, type SymbolicTrap } from './symbolic'

export type LocalCheckResult = {
  matches: boolean
  message: string
  kind?: SymbolicResult['kind']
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

export function evaluateKey(answer: string, check: KeySpec | undefined): LocalCheckResult | undefined {
  if (!answer.trim() || !check) return undefined
  if ('expr' in check) {
    return checkSymbolic(answer, check.expr, {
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
    return rate === check.rate
      ? { matches: true, kind: 'exact', message: 'Matches the key.' }
      : {
          matches: false,
          kind: 'mismatch',
          message: 'Try again. ' + (check.hint ?? 'Check the exponent against the equation.'),
        }
  }
  const actual = numeric(answer)
  if (actual === undefined) {
    // Only allow pure variable-free exact constants (like pi/4, sqrt(2)/2) against numeric keys.
    // Abstain on units ("5 m", "5 N") and restated arithmetic ("2 + 3").
    const ast = parseMath(answer)
    if (!ast || collectVars(ast).size > 0 || hasBinaryAddSub(ast)) return undefined
    return checkSymbolic(answer, String(check.value), { tolerance: check.tolerance, hint: check.hint })
  }
  const tolerance = check.tolerance ?? 8 * Number.EPSILON * Math.max(Math.abs(check.value), Math.abs(actual))
  return Math.abs(check.value - actual) <= tolerance
    ? { matches: true, kind: 'exact', message: 'Matches the key.' }
    : { matches: false, kind: 'mismatch', message: 'Try again. ' + (check.hint ?? 'Check the numbers and signs.') }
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
    return checkSymbolic(answer, v.answerExpr, {
      form: block.form,
      traps: v.traps ?? block.traps,
      hint: v.hints?.[0],
    })
  }
  if (block.check) return evaluateKey(answer, block.check)
  if (block.answerExpr) {
    return checkSymbolic(answer, block.answerExpr, {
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
    return checkSymbolic(answer, milestone.answerExpr, {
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
      : { matches: false, kind: 'mismatch', message: 'Try again. Check the numbers and signs.' }
  }
  return undefined
}
