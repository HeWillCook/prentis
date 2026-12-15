import type { BankEntry } from '../contracts'
import { sittingAllows, sittingEntries, type SittingContext } from '../learning'
import { normalize, usableBankEntries } from './bank'

// A lookup the bank can answer without the teacher. `matched` names why the entry
// counts as the answer: a lookup must name the fact, not merely share a word with it.
export type BankLookupMatch = { entry: BankEntry; matched: 'title' | 'symbol' }

// The same words the bank's own search compares.
type Canon = { words: string[]; flat: string }

function canon(text: string): Canon {
  const words = normalize(text).split(' ').filter(Boolean)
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

// The first canonical characters of a name. Most names open with three plain letters or
// digits, which cannot normalise differently, so only the others pay for the full
// normaliser; the result is the same either way.
const opening = 3
function start(text: string): string {
  for (let at = 0; at < text.length && at < opening; at++) {
    const code = text.charCodeAt(at)
    const lower = code | 32
    if (!((lower >= 97 && lower <= 122) || (code >= 48 && code <= 57))) {
      return normalize(text).replace(/ /g, '').slice(0, opening)
    }
  }
  return text.slice(0, opening).toLowerCase()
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

// A leading article is how a question wraps a name, not part of it.
const articles = new Set(['the', 'a', 'an'])

// A fact's name is short. A long phrase is a question about a situation, not a lookup.
const maxNameWords = 6
// Anything longer is working, not a lookup. The long width leaves room for a symbol.
const maxQuestionLength = 240

// A target that still asks something is not a name.
const asksInTarget =
  /\b(why|how|explain|solve|check|help|derive|prove|show|calculate|compute|evaluate|is|are|was|were|does|do|did|should|could|would|if|when|what|which|who|i|we)\b/

// The names a frame's words can be, in the order worth trying. The whole phrase is a name
// in its own right ("gas constant", "rule of 72"), so it is tried before the framing word
// at its end is taken off ("gas" for "gas constant formula").
function named(raw: string): string[] {
  const parts = raw.split(/\s+/).filter(Boolean)
  const candidates: string[] = []
  const offer = (words: string[]) => {
    if (!words.length || words.length > maxNameWords) return
    const target = words.join(' ')
    if (asksInTarget.test(target) || candidates.includes(target)) return
    candidates.push(target)
  }
  while (parts.length && articles.has(parts[0]!)) parts.shift()
  offer(parts)
  const stripped = [...parts]
  while (stripped.length && framing.has(stripped[0]!)) stripped.shift()
  while (stripped.length && framing.has(stripped[stripped.length - 1]!)) stripped.pop()
  offer(stripped)
  return candidates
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

// The one entry the bank names, nothing when no entry does, or the fact that two do.
// The whole name beats the start of a longer one: a bank holding both "Integrating
// factor" and "Integrating factor method" still answers the exact name.
type Lookup = { match?: BankLookupMatch; ambiguous?: true }

function answerFor(phrase: string, entries: BankEntry[]): Lookup {
  const wanted = canon(phrase)
  if (!wanted.words.length) return {}
  const lead = wanted.flat.slice(0, opening)
  const exact: BankLookupMatch[] = []
  const partial: BankLookupMatch[] = []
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
  const found = exact.length ? exact : partial
  if (!found.length) return {}
  // Two entries at the same strength answer nothing: the learner should say which.
  return found.length === 1 ? { match: found[0] } : { ambiguous: true }
}

// The answer to a clearly lookup-shaped question, from confirmed bank entries only.
// Undefined when the question asks more than a fact, when no entry names it, or when
// two entries answer: the router errs towards the teacher.
export type LocalAnswerResult = { match?: BankLookupMatch; reason?: string }

export function localAnswer(
  question: string,
  entries: BankEntry[],
  subject: SittingContext,
): LocalAnswerResult {
  const ask = question
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[?!.]+$/, '')
  if (!ask || ask.length > maxQuestionLength) return {}
  if (asksMore.test(ask)) return {}
  // During an active sitting only entries on the exam's reference-parity sheet are
  // reachable; the one gate decides whether the matched entry may be served.
  const pool = sittingEntries(subject, entries)
  let match: BankLookupMatch | undefined
  // Frames are tried in order and the first one that names anything decides. A later,
  // plainer frame can be the right one: "what is the rule of 72" matches the "rule of"
  // frame as "72", which names nothing, but the whole question names "rule of 72".
  for (const frame of frames) {
    const found = frame.exec(ask)
    if (!found) continue
    for (const phrase of named(found[1]!)) {
      const lookup = answerFor(phrase, pool)
      if (lookup.ambiguous) return {}
      if (lookup.match) {
        match = lookup.match
        break
      }
    }
    if (match) break
  }
  const permission = sittingAllows(subject, 'local-answer', match ? { entryId: match.entry.id } : {})
  if (!permission.allowed) return { reason: permission.refusal }
  return match ? { match } : {}
}
