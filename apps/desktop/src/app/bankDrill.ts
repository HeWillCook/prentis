import type { BankEntry, BankKind, BankSymbol } from '../contracts'
import { sittingAllows, type SittingContext } from '../learning'
import { checkSymbolic, parseMath, splitTopLevel } from '../teaching-tools'
import { formulaText } from './bank'

// A recall drill asks the learner to produce a kept fact from memory. It is local and
// fast: the symbolic engine judges formulas and constants, and everything it cannot
// judge is shown to the learner to mark themselves. A drill never counts as evidence.

export type Recall = 'correct' | 'close' | 'wrong' | 'unchecked'

export type DrillPrompt = {
  kind: BankKind
  title: string
  ask: string
  appliesWhen?: string
  symbols: BankSymbol[]
}

// A table is a lookup, not a recall item: its rows cannot be judged by the local engine,
// and reading them back is not a drill. Tables are skipped here and in `startDrill`.
export function drillPrompt(entry: BankEntry, subject?: SittingContext): DrillPrompt | undefined {
  if (subject && !sittingAllows(subject, 'lookup', { entryId: entry.id }).allowed) return undefined
  if (entry.kind === 'table') return undefined
  const ask =
    entry.kind === 'formula'
      ? 'Write the formula.'
      : entry.kind === 'constant'
        ? 'Give the value.'
        : entry.kind === 'definition'
          ? 'Say what it means.'
          : 'State the rule.'
  return {
    kind: entry.kind,
    title: entry.title,
    ask,
    ...(entry.appliesWhen ? { appliesWhen: entry.appliesWhen } : {}),
    // A gloss can restate the fact ("SSE/(n - p) is the residual sum of squares"), which
    // would hand the answer over before the learner has tried. Such a gloss is left out.
    symbols: (entry.symbols ?? []).filter((symbol) => !restates(symbol.meaning, entry)),
  }
}

// Does this text give the entry's fact away? Spacing and case are not what makes a fact
// recognisable, so they are ignored here too. Only the formula portion is the fact: the
// caption and part lines stored after it are prose, not the answer.
function restates(text: string, entry: Pick<BankEntry, 'kind' | 'body'>): boolean {
  const flat = (value: string) => value.toLowerCase().replace(/[$]/g, '').replace(/\s+/g, '')
  // A definition or rule is its whole body; only a formula or constant has prose to set aside.
  const isFormula = entry.kind === 'formula' || entry.kind === 'constant'
  const fact = flat(isFormula ? formulaText(entry.body) : entry.body)
  return !!fact && flat(text).includes(fact)
}

// Only a confirmed, non-table entry may be drilled: an unverified entry is untrusted data,
// the same rule that keeps it out of checkers and answer keys.
export function drillableEntries(entries: BankEntry[]): BankEntry[] {
  return entries.filter((entry) => entry.status === 'confirmed' && entry.kind !== 'table')
}

export type DrillOptions = {
  topic?: string
  count?: number
  // Injected so the UI's random choice and a test's pinned tie-break are both explicit:
  // portable code never reads Math.random itself.
  random?: () => number
}

export type DrillResult = { entries: BankEntry[]; reason?: string }

// The entries whose last drill was missed come first, so the summary's promise is true;
// then never-drilled entries (the oldest of all), then entries recalled. Inside each group
// the least recently drilled comes first, then a random tie-break. Without an injected RNG
// ties keep the bank's own order.
export function startDrill(entries: BankEntry[], sitting: SittingContext, options?: DrillOptions): DrillResult
export function startDrill(
  entries: BankEntry[],
  options: DrillOptions & { subject: SittingContext },
): DrillResult
export function startDrill(
  entries: BankEntry[],
  sitting: SittingContext | (DrillOptions & { subject: SittingContext }),
  options?: DrillOptions,
): DrillResult {
  const legacy = 'subject' in sitting && sitting.subject && !('sitting' in sitting) ? sitting : undefined
  const context = legacy ? legacy.subject : (sitting as SittingContext)
  const { topic, count = 10, random } = legacy ?? options ?? {}
  const permission = sittingAllows(context, 'bank-open')
  if (!permission.allowed) return { entries: [], reason: permission.refusal }
  const pool = drillableEntries(entries).filter((entry) => topic === undefined || entry.topic === topic)
  const picks = pool.map((entry) => ({
    entry,
    missed: entry.drill?.outcome === 'wrong' || entry.drill?.outcome === 'self-wrong' ? 0 : 1,
    at: entry.drill?.at ?? -1,
    tie: random ? random() : 0,
  }))
  picks.sort((a, b) => a.missed - b.missed || a.at - b.at || a.tie - b.tie)
  return { entries: picks.slice(0, Math.max(0, count)).map((pick) => pick.entry) }
}

export type RecallResult = { outcome: Recall; note?: string }

// What the local checker can say about an answer. Anything it cannot parse or judge is
// 'unchecked': the learner marks themselves rather than the app guessing.
export function recallResult(entry: BankEntry, answer: string, subject?: SittingContext): RecallResult {
  if (subject) {
    const permission = sittingAllows(subject, 'lookup', { entryId: entry.id })
    if (!permission.allowed) return { outcome: 'unchecked', note: permission.refusal }
  }
  const trimmed = answer.trim()
  if (entry.kind === 'definition' || entry.kind === 'rule' || entry.kind === 'table') {
    return { outcome: 'unchecked' }
  }
  if (!trimmed) return { outcome: 'unchecked' }
  if (entry.kind === 'formula') {
    const result = formulaCheck(trimmed, entry.body)
    if (!result) return { outcome: 'unchecked' }
    if (result.matches) {
      return {
        outcome: 'correct',
        ...(sameText(trimmed, entry.body) ? {} : { note: 'Same formula, written differently.' }),
      }
    }
    if (result.kind === 'sign') return { outcome: 'close', note: 'Check the overall sign.' }
    if (result.kind === 'factor') return { outcome: 'close', note: 'Check the constant factor.' }
    if (result.kind === 'constant_c') return { outcome: 'close', note: 'It matches up to a constant.' }
    return { outcome: 'wrong' }
  }
  const stored = constantValue(entry.body)
  if (!stored) return { outcome: 'unchecked' }
  const given = constantValue(trimmed)
  if (!given) return { outcome: 'unchecked' }
  // The local checker compares numbers, not dimensions. When the answer carries a unit the
  // stored value does not, or a different one, a verdict would be a guess: 9.81 N is a
  // force, not g. The learner marks that one.
  if (given.unit && unitKey(given.unit) !== unitKey(stored.unit ?? '')) {
    return { outcome: 'unchecked', note: 'Checked without units.' }
  }
  const difference = Math.abs(stored.value - given.value)
  if (difference <= stored.tolerance) return { outcome: 'correct' }
  // A near miss is worth telling apart from a different value: the learner is close
  // enough that the next attempt is a small correction, not a relearn.
  const scale = Math.max(Math.abs(stored.value), Math.abs(given.value))
  if (scale > 0 && difference / scale <= 0.02) return { outcome: 'close', note: 'Check the digits.' }
  return { outcome: 'wrong' }
}

function unitKey(unit: string): string {
  return unit.replace(/\s+/g, '').toLowerCase()
}

// A formula is checked as stored. The engine already reads a bare right-hand side against
// a single-variable equation ("x = 4"), but it abstains when the left side is more than a
// name. A right-hand-side answer is still the same recall only when the stored left side
// names the fact ("MSE", "mu"): with "x^2 = 4" the equation is the fact, and "4" alone is
// not it.
const namedLeft = /^[A-Za-z][A-Za-z0-9_]{1,}$/

function formulaCheck(answer: string, body: string) {
  const fact = formulaText(body)
  const direct = checkSymbolic(answer, fact)
  if (direct) return direct
  const sides = splitTopLevel(fact, '=')
  if (sides.length !== 2) return undefined
  if (!namedLeft.test(sides[0]!)) return undefined
  const right = sides[1]!
  return right ? checkSymbolic(answer, right) : undefined
}

// "Written differently" is about the text the learner typed, not the value: the engine
// already proved those equal.
function sameText(left: string, right: string): boolean {
  const clean = (text: string) =>
    text
      .trim()
      .replace(/^\$+|\$+$/g, '')
      .replace(/\s+/g, '')
      .toLowerCase()
  return clean(left) === clean(formulaText(right))
}

type Numeric = { value: number; tolerance: number; unit?: string }

// The numeric part of a constant, written as a number with optional scientific notation
// or as an expression like \pi/4, with an optional unit after it. The tolerance follows
// the stored value's own precision: half a unit in its last written place, so 9.8 accepts
// 9.81 while 8.314 does not accept 8.3 as equal.
function constantValue(input: string): Numeric | undefined {
  const fact = formulaText(input)
  const sides = splitTopLevel(fact, '=')
  const side = (sides.length > 1 ? sides[sides.length - 1]! : fact).trim()
  if (!side) return undefined
  const raw = powerOfTen(side.replace(/^\$+|\$+$/g, '').trim())
  const literal = literalValue(raw)
  if (literal) return literal
  // A side written as a number times a power of ten has to be read whole: reading only
  // its mantissa would turn 6.626 x 10^-34 into 6.626 and call the answer right.
  if (scientific(raw)) return undefined
  const ast = parseMath(raw)
  if (!ast) return undefined
  const value = evaluate(ast)
  if (value === undefined || !Number.isFinite(value)) return undefined
  return { value, tolerance: Math.max(1e-12, Math.abs(value) * 0.005) }
}

// "6.626 x 10^-34" and "6.626×10^{-34}" are how constants get printed; the number reader
// below only knows a bare power, so both sides meet here first. The coefficient keeps its
// own digits: a leading word boundary would miss "2.5 x 10", whose digit follows a digit.
function powerOfTen(raw: string): string {
  return raw
    .replace(/10\^\{([+-]?\d+)\}/g, '10^($1)')
    .replace(/(\d)\s*[xX×·]\s*10\b/g, '$1*10')
}

function scientific(raw: string): boolean {
  return /\d(?:\.\d+)?\s*[eE][+-]?\d+|\d\s*\*\s*10\s*\^/.test(raw)
}

// A bare numeric literal, or that literal times a power of ten, plus an optional unit.
function literalValue(raw: string): Numeric | undefined {
  const text = plainText(raw)
  const match = prefixLiteral(text)
  if (!match) return undefined
  const unit = unitAfter(text.slice(match[0].length))
  if (unit === undefined) return undefined
  const mantissa = match[1]!
  const power = match[2] ? Number(match[2]) : 0
  const value = Number(mantissa) * 10 ** power
  if (!Number.isFinite(value)) return undefined
  return { ...numeric(mantissa, value), ...(unit ? { unit } : {}) }
}

function numeric(mantissa: string, value: number): Numeric {
  if (value === 0) return { value, tolerance: 1e-12 }
  const [base = ''] = mantissa.split(/[eE]/)
  const digits = base.replace(/[^0-9]/g, '').replace(/^0+/, '')
  const significant = Math.max(1, digits.length)
  const magnitude = Math.floor(Math.log10(Math.abs(value)))
  return { value, tolerance: 0.5 * 10 ** (magnitude - significant + 1) }
}

// After the number only a unit may follow: letters (with μ and °), a power of ten's own
// digits, `/`, `·`, parentheses and rounding. A unit never starts with `*`, `x` or `/`, and
// no operator may stand before another number, so "9.8/2 m/s^2", "9.8 x 2" and
// "9.8 + 1000 m" are not the value 9.8: they are left for the learner to mark.
function unitAfter(rest: string): string | undefined {
  const text = rest.trim()
  if (!text) return ''
  if (!/^[A-Za-zμ°·(]/.test(text)) return undefined
  if (!/^[A-Za-zμ°\d\s/^*().·²³]+$/.test(text)) return undefined
  const bare = text.replace(/\^\(?\s*[+-]?\d+\s*\)?/g, '')
  if (/\^/.test(bare)) return undefined
  if (/[-+*/xX·]\s*\d/.test(bare)) return undefined
  return text
}

function plainText(raw: string): string {
  return raw
    .replace(/\\left|\\right/g, ' ')
    .replace(/\\times|\\cdot/g, '*')
    .replace(/[×·]/g, '*')
    .replace(/[−–—]/g, '-')
    .replace(/\\text\{([^{}]*)\}/g, ' ')
    .replace(/\\mathrm\{([^{}]*)\}/g, ' ')
    .replace(/[{}$]/g, ' ')
    .trim()
}

function prefixLiteral(text: string) {
  return /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(?:\s*\*\s*10\s*\^\s*\(?\s*([+-]?\d+)\s*\)?)?/.exec(
    text,
  )
}

type Ast = NonNullable<ReturnType<typeof parseMath>>

// A small evaluator over the parser's own tree, only for variable-free constants.
function evaluate(node: Ast): number | undefined {
  if (node.kind === 'num') return node.value
  if (node.kind === 'unary') {
    const value = evaluate(node.arg)
    if (value === undefined) return undefined
    return node.op === '-' ? -value : value
  }
  if (node.kind === 'binary') {
    const left = evaluate(node.left)
    const right = evaluate(node.right)
    if (left === undefined || right === undefined) return undefined
    switch (node.op) {
      case '+':
        return left + right
      case '-':
        return left - right
      case '*':
        return left * right
      case '/':
        return Math.abs(right) < 1e-12 ? undefined : left / right
      case '^':
        return left ** right
    }
  }
  if (node.kind === 'call') {
    const value = evaluate(node.arg)
    if (value === undefined) return undefined
    switch (node.fn) {
      case 'sqrt':
        return value < 0 ? undefined : Math.sqrt(value)
      case 'abs':
        return Math.abs(value)
      case 'exp':
        return Math.exp(value)
      case 'ln':
        return value <= 0 ? undefined : Math.log(value)
      case 'log':
        return value <= 0 ? undefined : Math.log10(value)
      default:
        return undefined
    }
  }
  // A free variable is not a constant.
  return undefined
}
