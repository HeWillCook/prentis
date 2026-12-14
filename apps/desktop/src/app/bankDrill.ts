import type { BankEntry, BankKind, BankSymbol } from '../contracts'
import { checkSymbolic, parseMath } from '../teaching-tools'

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
export function drillPrompt(entry: BankEntry): DrillPrompt | undefined {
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
    symbols: entry.symbols ?? [],
  }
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

// The entries whose last drill was missed come first, so the summary's promise is true;
// then never-drilled entries (the oldest of all), then entries recalled. Inside each group
// the least recently drilled comes first, then a random tie-break. Without an injected RNG
// ties keep the bank's own order.
export function startDrill(
  entries: BankEntry[],
  { topic, count = 10, random }: DrillOptions = {},
): BankEntry[] {
  const pool = drillableEntries(entries).filter((entry) => topic === undefined || entry.topic === topic)
  const picks = pool.map((entry) => ({
    entry,
    missed: entry.drill?.outcome === 'wrong' || entry.drill?.outcome === 'self-wrong' ? 0 : 1,
    at: entry.drill?.at ?? -1,
    tie: random ? random() : 0,
  }))
  picks.sort((a, b) => a.missed - b.missed || a.at - b.at || a.tie - b.tie)
  return picks.slice(0, Math.max(0, count)).map((pick) => pick.entry)
}

export type RecallResult = { outcome: Recall; note?: string }

// What the local checker can say about an answer. Anything it cannot parse or judge is
// 'unchecked': the learner marks themselves rather than the app guessing.
export function recallResult(entry: BankEntry, answer: string): RecallResult {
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
  const difference = Math.abs(stored.value - given.value)
  if (difference <= stored.tolerance) return { outcome: 'correct' }
  // A near miss is worth telling apart from a different value: the learner is close
  // enough that the next attempt is a small correction, not a relearn.
  const scale = Math.max(Math.abs(stored.value), Math.abs(given.value))
  if (scale > 0 && difference / scale <= 0.02) return { outcome: 'close', note: 'Check the digits.' }
  return { outcome: 'wrong' }
}

export function checkRecall(entry: BankEntry, answer: string): Recall {
  return recallResult(entry, answer).outcome
}

export function recallNote(entry: BankEntry, answer: string): string | undefined {
  return recallResult(entry, answer).note
}

// A formula is checked as stored. When the stored equation's left side is not a single
// variable the engine can pair up (a name like "MSE"), a right-hand-side answer is still
// the same recall, so the right side gets its own check before the engine abstains.
function formulaCheck(answer: string, body: string) {
  const direct = checkSymbolic(answer, body)
  if (direct) return direct
  const sides = splitTopLevel(body, '=')
  if (sides.length !== 2) return undefined
  const right = sides[1]!.trim()
  return right ? checkSymbolic(answer, right) : undefined
}

function splitTopLevel(input: string, separator: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const character of input) {
    if (character === '(' || character === '[' || character === '{') depth++
    else if (character === ')' || character === ']' || character === '}') depth = Math.max(0, depth - 1)
    if (character === separator && depth === 0) {
      parts.push(current.trim())
      current = ''
    } else current += character
  }
  parts.push(current.trim())
  return parts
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
  return clean(left) === clean(right)
}

type Numeric = { value: number; tolerance: number }

// The numeric part of a constant, written as a number with optional scientific notation
// or as an expression like \pi/4. Units are ignored: "9.81 m/s^2" recalls "9.81". The
// tolerance follows the stored value's own precision: half a unit in its last written
// place, so 9.8 accepts 9.81 while 8.314 does not accept 8.3 as equal.
function constantValue(input: string): Numeric | undefined {
  const sides = input.split('=')
  const side = (sides.length > 1 ? sides[sides.length - 1]! : input).trim()
  if (!side) return undefined
  const raw = side.replace(/^\$+|\$+$/g, '').trim()
  const ast = parseMath(raw)
  if (ast) {
    const value = evaluate(ast)
    if (value !== undefined && Number.isFinite(value)) {
      return written(raw, value) ?? { value, tolerance: Math.max(1e-12, Math.abs(value) * 0.005) }
    }
  }
  // The parser found free names, so the rest of the text is a unit: take the leading value.
  return leading(raw)
}

// A bare numeric literal, or that literal times a power of ten. This is the one case with
// visible significant figures to match.
function written(raw: string, value: number): Numeric | undefined {
  const match = fullLiteral(raw)
  return match ? numeric(match[1]!, value) : undefined
}

function numeric(mantissa: string, value: number): Numeric {
  if (value === 0) return { value, tolerance: 1e-12 }
  const [base = ''] = mantissa.split(/[eE]/)
  const digits = base.replace(/[^0-9]/g, '').replace(/^0+/, '')
  const significant = Math.max(1, digits.length)
  const magnitude = Math.floor(Math.log10(Math.abs(value)))
  return { value, tolerance: 0.5 * 10 ** (magnitude - significant + 1) }
}

// The number at the front of a value with units after it.
function leading(raw: string): Numeric | undefined {
  const match = prefixLiteral(raw)
  if (!match) return undefined
  const mantissa = match[1]!
  const power = match[2] ? Number(match[2]) : 0
  const value = Number(mantissa) * 10 ** power
  if (!Number.isFinite(value)) return undefined
  return numeric(mantissa, value)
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

function prefixLiteral(raw: string) {
  return /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(?:\s*\*\s*10\s*\^\s*\(?\s*([+-]?\d+)\s*\)?)?/.exec(
    plainText(raw),
  )
}

function fullLiteral(raw: string) {
  const text = plainText(raw)
  const match = prefixLiteral(raw)
  return match && match[0].length === text.length ? match : undefined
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
