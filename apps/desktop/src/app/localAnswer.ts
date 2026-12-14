import type { BankEntry } from '../contracts'
import { usableBankEntries } from './bank'

// A lookup the bank can answer without the teacher. `matched` names why the entry
// counts as the answer: a lookup must name the fact, not merely share a word with it.
export type BankAnswer = { entry: BankEntry; matched: 'title' | 'symbol' }

// The same normalisation the bank's search uses, kept local because bank.ts keeps it
// private. "MSE", "M S E" and "mse" must meet, and LaTeX must meet the typed symbol.
const greek: Record<string, string> = {
  α: 'alpha',
  β: 'beta',
  γ: 'gamma',
  δ: 'delta',
  ε: 'epsilon',
  ζ: 'zeta',
  η: 'eta',
  θ: 'theta',
  ι: 'iota',
  κ: 'kappa',
  λ: 'lambda',
  μ: 'mu',
  ν: 'nu',
  ξ: 'xi',
  ο: 'omicron',
  π: 'pi',
  ρ: 'rho',
  σ: 'sigma',
  τ: 'tau',
  υ: 'upsilon',
  φ: 'phi',
  χ: 'chi',
  ψ: 'psi',
  ω: 'omega',
}

type Canon = { words: string[]; flat: string }

function canon(text: string): Canon {
  const words = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[α-ω]/g, (letter) => ` ${greek[letter] ?? letter} `)
    .replace(/\\[a-zA-Z]+/g, (command) => ` ${command.slice(1)} `)
    .replace(/[_^{}$\\|~]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
  return { words, flat: words.join('') }
}

// Entry objects are replaced, never mutated, so caching by identity is safe and keeps
// a lookup over a full 2,000-entry bank well inside its budget after the first pass.
type Names = {
  // The first three characters of each name's canonical form. A name whose own opening
  // cannot share the question's cannot be the answer, so most entries cost a few chars.
  startTitle: string
  startSymbols: string[]
  title?: Canon
  symbols?: Canon[]
}
const names = new WeakMap<BankEntry, Names>()

// The first canonical characters, without parsing the whole name. It follows canon:
// punctuation is skipped, a Greek letter names itself (μ → mu), and a LaTeX command
// contributes its name (\mu(x) → mux). Anything else may normalise into a letter, so
// an unknown opening is '' and rules nothing out.
const opening = 3
function start(text: string): string {
  let out = ''
  for (let at = 0; at < text.length && out.length < opening; at++) {
    const code = text.charCodeAt(at)
    if (code >= 128) {
      const letter = String.fromCharCode(code)
      if (code < 0x3b1 || code > 0x3c9) return ''
      out += greek[letter] ?? ''
      continue
    }
    const lower = code >= 65 && code <= 90 ? code + 32 : code
    if ((lower >= 97 && lower <= 122) || (lower >= 48 && lower <= 57)) {
      out += String.fromCharCode(lower)
      continue
    }
    if (code === 92) {
      let end = at + 1
      while (end < text.length && /[a-zA-Z]/.test(text.charAt(end))) end++
      if (end > at + 1) out += text.slice(at + 1, end).toLowerCase()
      at = end - 1
    }
  }
  return out.slice(0, opening)
}

function namesOf(entry: BankEntry): Names {
  const cached = names.get(entry)
  if (cached) return cached
  const built: Names = {
    startTitle: start(entry.title),
    startSymbols: (entry.symbols ?? []).map((symbol) => start(symbol.symbol)),
  }
  names.set(entry, built)
  return built
}

function canonOf(entry: BankEntry, known: Names): { title: Canon; symbols: Canon[] } {
  known.title ??= canon(entry.title)
  known.symbols ??= (entry.symbols ?? []).map((symbol) => canon(symbol.symbol))
  return { title: known.title, symbols: known.symbols }
}

// Asking for a reason, a check, or including working is never a lookup: answering it
// locally would steal the turn from the teacher, who may need to say much more.
const asksMore =
  /\b(why|how|explain|solve|check|help|derive|prove|show|calculate|compute|evaluate|steps?|working|attempt|apply|compare|difference|should|could|would)\b|==|[<>]|\d\s*[-+*/^]\s*\d|\b(i|we)\s+(got|get|tried|try|wrote|write|think|thought|used|did)\b|\bmy\s+(answer|work|working|result|solution|attempt)\b/

// The ways a learner names one fact. Each frame yields the words that name it.
const formulaWord = 'formula|equation|expression|definition|value|constant|rule|identity|notation'
const frames = [
  new RegExp(`^what(?:'s|s| is| are)? (?:the )?(?:${formulaWord}) (?:for|of) (.+)$`),
  new RegExp(`^(?:the )?(?:${formulaWord}) (?:for|of) (.+)$`),
  /^(?:the )?value of (.+)$/,
  /^(?:the )?definition of (.+)$/,
  /^define (.+)$/,
  /^what does (.+) mean$/,
  /^remind me (?:of|what) (?:the )?(.+)$/,
  new RegExp(`^what(?:'s|s| is| are)? (?:the )?(.+?) (?:${formulaWord})$`),
  /^what(?:'s|s| is| are)? (?:the )?(.+)$/,
]

// Words that frame a lookup rather than name a fact. They are stripped from the ends,
// so "the integrating factor formula" names "integrating factor".
const framing = new Set([
  'the',
  'a',
  'an',
  'this',
  'that',
  'our',
  'my',
  'please',
  'again',
  'formula',
  'equation',
  'expression',
  'definition',
  'value',
  'constant',
  'rule',
  'identity',
  'notation',
  'term',
])

// A fact's name is short. A long phrase is a question about a situation, not a lookup.
const maxNameWords = 6
// Anything longer is working, not a lookup. The long width leaves room for a symbol.
const maxQuestionLength = 240

// A target that still asks something is not a name.
const asksInTarget =
  /\b(why|how|explain|solve|check|help|derive|prove|show|calculate|compute|evaluate|is|are|was|were|does|do|did|should|could|would|if|when|what|which|who|i|we)\b/

function named(raw: string): string | undefined {
  const parts = raw.split(/\s+/).filter(Boolean)
  while (parts.length && framing.has(parts[0]!)) parts.shift()
  while (parts.length && framing.has(parts[parts.length - 1]!)) parts.pop()
  if (!parts.length || parts.length > maxNameWords) return
  const target = parts.join(' ')
  return asksInTarget.test(target) ? undefined : target
}

// A strong match: the same name, or the start of a longer one ("integrating factor" for
// "Integrating factor method"). A one-word target must be the whole name. Nothing here
// looks at the body, so a passing mention in prose can never answer.
function namesIt(target: Canon, name: Canon): boolean {
  if (!target.flat || !name.flat) return false
  if (target.flat === name.flat) return true
  return (
    target.words.length >= 2 &&
    name.words.length > target.words.length &&
    target.words.every((word, at) => name.words[at] === word)
  )
}

// The answer to a clearly lookup-shaped question, from confirmed bank entries only.
// Undefined when the question asks more than a fact, when no entry names it, or when
// two entries answer: the router errs towards the teacher.
export function localAnswer(question: string, entries: BankEntry[]): BankAnswer | undefined {
  const ask = question
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[?!.]+$/, '')
  if (!ask || ask.length > maxQuestionLength) return
  if (asksMore.test(ask)) return
  let raw: string | undefined
  for (const frame of frames) {
    const found = frame.exec(ask)
    if (found) {
      raw = found[1]!
      break
    }
  }
  if (raw === undefined) return
  const phrase = named(raw)
  if (!phrase) return
  const wanted = canon(phrase)
  if (!wanted.words.length) return
  // The whole name beats the start of a longer one: a bank holding both "Integrating
  // factor" and "Integrating factor method" still answers the exact name. Two entries
  // at the same strength answer nothing: the learner should say which.
  const lead = wanted.flat.slice(0, opening)
  const exact: BankAnswer[] = []
  const partial: BankAnswer[] = []
  for (const entry of usableBankEntries(entries)) {
    const known = namesOf(entry)
    // Most entries are dismissed on a few characters: a name that opens differently can
    // neither equal the question's name nor start a longer one that does.
    const near = (text: string) => text === '' || text.startsWith(lead)
    if (!near(known.startTitle) && !known.startSymbols.some(near)) continue
    const name = canonOf(entry, known)
    if (wanted.flat === name.title.flat || name.symbols.some((symbol) => wanted.flat === symbol.flat)) {
      exact.push({ entry, matched: wanted.flat === name.title.flat ? 'title' : 'symbol' })
    } else if (namesIt(wanted, name.title)) partial.push({ entry, matched: 'title' })
  }
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) return
  if (partial.length === 1) return partial[0]
  return
}
