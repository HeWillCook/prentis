import type { Activity } from '../contracts'

// Hidden answers a reply must not show before the learner reaches them.
export type AnswerKey = { step: number; value?: number; tolerance: number; text?: string }

function decimals(value: number) {
  const text = String(value)
  return text.includes('.') ? text.split('.')[1]!.length : 0
}

function numericKey(step: number, value: number | undefined, tolerance?: number): AnswerKey | undefined {
  if (value === undefined || !Number.isFinite(value)) return
  // A small whole number is too common in ordinary prose to hold back safely.
  if (Number.isInteger(value) && Math.abs(value) < 10) return
  return { step, value, tolerance: tolerance ?? 1e-9 * Math.max(1, Math.abs(value)) }
}

export function answerKeys(tool: Activity, from: number): AnswerKey[] {
  const keys: (AnswerKey | undefined)[] = []
  if (tool.kind === 'steps' || tool.kind === 'cards') {
    const list = tool.kind === 'steps' ? tool.steps : tool.cards
    list.forEach((item, step) => {
      if (step < from || !item.check || !('value' in item.check)) return
      keys.push(numericKey(step, item.check.value, item.check.tolerance))
    })
  }
  if (tool.kind === 'canvas' && tool.question?.check && 'value' in tool.question.check)
    keys.push(numericKey(0, tool.question.check.value, tool.question.check.tolerance))
  if (tool.kind === 'quiz' && !tool.choices) {
    if (tool.answer.length <= 40) keys.push({ step: 0, text: tool.answer, tolerance: 0 })
    const parsed = Number(tool.answer.trim())
    if (tool.answer.trim() && Number.isFinite(parsed)) keys.push(numericKey(0, parsed))
  }
  return keys.filter((k): k is AnswerKey => !!k)
}

type Candidate = { start: number; end: number; value: number; places?: number }
const number = String.raw`\d+(?:\.\d+)?`
const patterns: [RegExp, (m: RegExpExecArray) => number][] = [
  [new RegExp(String.raw`\\[dt]?frac\{\s*(${number})\s*\}\{\s*(${number})\s*\}`, 'g'), (m) => +m[1]! / +m[2]!],
  [new RegExp(String.raw`\\sqrt\{\s*(${number})\s*\}`, 'g'), (m) => Math.sqrt(+m[1]!)],
  [new RegExp(String.raw`(?<![\w.\\])sqrt\(\s*(${number})\s*\)`, 'g'), (m) => Math.sqrt(+m[1]!)],
  [new RegExp(String.raw`(?<![\w.])(${number})\s*\/\s*(${number})(?![\w.])`, 'g'), (m) => +m[1]! / +m[2]!],
]

function candidates(text: string): Candidate[] {
  const found: Candidate[] = []
  for (const [pattern, evaluate] of patterns) {
    for (const m of text.matchAll(pattern)) {
      const value = evaluate(m)
      if (Number.isFinite(value)) found.push({ start: m.index!, end: m.index! + m[0].length, value })
    }
  }
  for (const m of text.matchAll(new RegExp(String.raw`(?<![\w.])${number}`, 'g'))) {
    found.push({ start: m.index!, end: m.index! + m[0].length, value: +m[0], places: m[0].includes('.') ? m[0].split('.')[1]!.length : 0 })
  }
  return found
}

function matches(c: Candidate, key: AnswerKey) {
  const value = key.value!
  const gap = Math.abs(Math.abs(c.value) - Math.abs(value))
  if (c.places === undefined) return gap <= Math.max(key.tolerance, 0.5 * 10 ** -decimals(value))
  if (c.places === 0) return Number.isInteger(value) && gap === 0
  return gap <= Math.max(key.tolerance, 0.5 * 10 ** -c.places)
}

function escape(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function findSpoiler(text: string, keys: AnswerKey[]): { start: number; end: number; step: number }[] {
  const hits: { start: number; end: number; step: number }[] = []
  const numeric = keys.filter((k) => k.value !== undefined)
  if (numeric.length) {
    for (const c of candidates(text)) {
      const key = numeric.find((k) => matches(c, k))
      if (key) hits.push({ start: c.start, end: c.end, step: key.step })
    }
  }
  for (const key of keys) {
    if (!key.text) continue
    const pattern = new RegExp(String.raw`(?<!\w)${escape(key.text)}(?!\w)`, 'gi')
    for (const m of text.matchAll(pattern)) hits.push({ start: m.index!, end: m.index! + m[0].length, step: key.step })
  }
  // Keep the widest non-overlapping spans so a fraction hides as one unit.
  hits.sort((a, b) => a.start - b.start || b.end - a.end)
  return hits.filter((h, i) => !hits.slice(0, i).some((o) => o.start <= h.start && o.end >= h.end))
}
