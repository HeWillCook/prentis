import type { Activity } from '../contracts'
import { checkSymbolic } from './symbolic'

// Hidden answers a reply must not show before the learner reaches them.
export type AnswerKey = { step: number; value?: number; tolerance: number; text?: string; expr?: string }

function decimals(text: string) {
  const [mantissa = '', exponent = '0'] = text.toLowerCase().split('e')
  return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent))
}

function numericKey(step: number, value: number | undefined, tolerance?: number): AnswerKey | undefined {
  if (value === undefined || !Number.isFinite(value)) return
  // A small whole number is too common in ordinary prose to hold back safely.
  if (Number.isInteger(value) && Math.abs(value) < 10) return
  return { step, value, tolerance: tolerance ?? 1e-9 * Math.max(1, Math.abs(value)) }
}

export function answerKeys(tool: Activity, from: number, beatCompleted?: Record<string, string>): AnswerKey[] {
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
  if (tool.kind === 'beat') {
    const pushExprKey = (step: number, expr: string | undefined, check?: { value?: number; tolerance?: number; expr?: string }) => {
      if (check && 'value' in check && typeof check.value === 'number') {
        keys.push(numericKey(step, check.value, check.tolerance))
      }
      const raw = check && 'expr' in check && check.expr ? check.expr : expr
      if (!raw || raw.length > 400) return
      const trimmed = raw.trim()
      const parsed = Number(trimmed)
      if (Number.isFinite(parsed)) {
        keys.push(numericKey(step, parsed))
        return
      }
      if (trimmed.length >= 3) {
        keys.push({ step, text: trimmed, expr: trimmed, tolerance: 0 })
        // Also hold compact LaTeX/natural equivalents (e.g. (1+2t)e^{-2t}, (1+2t)e^(-2t)).
        const compact = trimmed.replace(/\s+/g, '').replace(/\*/g, '')
        const forms = new Set<string>([trimmed])
        const addForm = (f: string) => {
          if (f.length >= 3 && !forms.has(f)) {
            forms.add(f)
            keys.push({ step, text: f, tolerance: 0 })
          }
        }
        addForm(compact)
        addForm(compact.replace(/exp\(([^()]+)\)/g, 'e^{$1}'))
        addForm(compact.replace(/exp\(([^()]+)\)/g, 'e^($1)'))
        addForm(compact.replace(/e\^\(([^()]+)\)/g, 'e^{$1}'))
        addForm(compact.replace(/e\^\{([^{}]+)\}/g, 'e^($1)'))
      }
    }
    tool.stages.forEach((stage, sIdx) => {
      if (!beatCompleted && sIdx < from) return
      stage.blocks.forEach((b, bIdx) => {
        if (b.kind === 'checkpoint') {
          if (beatCompleted && beatCompleted[`${sIdx}:${bIdx}`]) return
          pushExprKey(sIdx, b.answerExpr, b.check as { value?: number; tolerance?: number; expr?: string } | undefined)
          for (const m of b.milestones ?? []) {
            pushExprKey(sIdx, m.answerExpr, m.check as { value?: number; tolerance?: number; expr?: string } | undefined)
          }
          for (const v of b.variants ?? []) {
            pushExprKey(sIdx, v.answerExpr)
            for (const m of v.milestones ?? []) {
              pushExprKey(sIdx, m.answerExpr, m.check as { value?: number; tolerance?: number; expr?: string } | undefined)
            }
          }
        }
      })
    })
  }
  if (tool.kind === 'quiz' && !tool.choices) {
    if (tool.answer.length <= 40) keys.push({ step: 0, text: tool.answer, tolerance: 0 })
    const parsed = Number(tool.answer.trim())
    if (tool.answer.trim() && Number.isFinite(parsed)) keys.push(numericKey(0, parsed))
  }
  return keys.filter((k): k is AnswerKey => !!k)
}

type Candidate = { start: number; end: number; value: number; places?: number }
const number = String.raw`\d+(?:\.\d+)?`
const plain = String.raw`(?:\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:\.\d+)?)(?:[eE][+-]?\d+)?`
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
  for (const m of text.matchAll(new RegExp(String.raw`(?<![\w.])${plain}`, 'g'))) {
    const raw = m[0].replaceAll(',', '')
    found.push({ start: m.index!, end: m.index! + m[0].length, value: +raw, places: decimals(raw) })
    // "5,100,200" may be a list rather than one number, so each group is a candidate too.
    if (!m[0].includes(',')) continue
    for (const part of m[0].matchAll(new RegExp(number, 'g'))) {
      const start = m.index! + part.index!
      found.push({ start, end: start + part[0].length, value: +part[0], places: decimals(part[0]) })
    }
  }
  return found
}

function matches(c: Candidate, key: AnswerKey) {
  const value = key.value!
  const gap = Math.abs(Math.abs(c.value) - Math.abs(value))
  if (c.places === undefined) return gap <= Math.max(key.tolerance, 0.5 * 10 ** -decimals(String(value)))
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
    // Allow optional spaces around operators/parens so "(1 + 2t)e^{-2t}" matches "(1+2t)e^{-2t}".
    const flex = key.text
      .trim()
      .replace(/\s+/g, ' ')
      .split(/(\s+|[+\-*/=^(),{}])/)
      .filter(Boolean)
      .map((tok) => (/^\s+$/.test(tok) ? String.raw`\s+` : /^[+\-*/=^(),{}]$/.test(tok) ? String.raw`\s*` + escape(tok) + String.raw`\s*` : escape(tok)))
      .join('')
    const pattern = new RegExp(String.raw`(?<!\w)${flex}(?!\w)`, 'gi')
    for (const m of text.matchAll(pattern)) hits.push({ start: m.index!, end: m.index! + m[0].length, step: key.step })
  }
  const exprKeys = keys.filter((k) => !!k.expr)
  if (exprKeys.length) {
    // Check symbolic equivalence on math spans ($...$, $$...$$, and RHS after "=" or math-like tokens)
    // so reordered algebraic forms like e^{-2t}(1+2t) are held back too.
    const mathSpans: { start: number; end: number; raw: string }[] = []
    for (const m of text.matchAll(/\$\$([^$]+)\$\$|\$([^$]+)\$/g)) {
      const inner = (m[1] ?? m[2] ?? '').trim()
      if (inner.length >= 2) mathSpans.push({ start: m.index!, end: m.index! + m[0].length, raw: inner })
    }
    // Markdown inline code / bold spans (e.g. **e^{-2t}(1+2t)** or `e^{-2t}(1+2t)`).
    for (const m of text.matchAll(/`([^`]+)`|\*\*([^*]+)\*\*/g)) {
      const inner = (m[1] ?? m[2] ?? '').trim()
      if (inner.length >= 3 && /[+\-*/^\\()]/.test(inner)) {
        mathSpans.push({ start: m.index!, end: m.index! + m[0].length, raw: inner })
      }
    }
    // Contiguous math runs inside prose sentences (handles spaces around +, -, and parens like "e^{-2t}(1 + 2t)" or "e^{-2t} + 2te^{-2t}").
    const isMathChunk = (tok: string) => {
      const clean = tok.replace(/^[*`]+|[*`.,;:!?]+$/g, '')
      if (!clean) return false
      if (/^[+\-*/=]$/.test(clean)) return true
      if (/[+\-*/^\\(){}[\]|]/.test(clean) && /[\da-zA-Z]/.test(clean)) return true
      if (/^\d+(?:\.\d+)?[a-zA-Z]?$/.test(clean)) return true
      return false
    }
    const wordMatches = [...text.matchAll(/\S+/g)]
    let wi = 0
    while (wi < wordMatches.length) {
      if (!isMathChunk(wordMatches[wi]![0]!)) {
        wi++
        continue
      }
      let wj = wi
      while (wj + 1 < wordMatches.length && isMathChunk(wordMatches[wj + 1]![0]!)) {
        wj++
      }
      const startTok = wordMatches[wi]!
      const endTok = wordMatches[wj]!
      const startIdx = startTok.index! + (startTok[0]!.match(/^[*`]+/)?.[0].length ?? 0)
      const endTrim = endTok[0]!.match(/[*`.,;:!?]+$/)?.[0].length ?? 0
      const endIdx = endTok.index! + endTok[0]!.length - endTrim
      if (endIdx > startIdx) {
        const raw = text.slice(startIdx, endIdx).trim()
        if (raw.length >= 3 && /[+\-*/^\\()]/.test(raw)) {
          mathSpans.push({ start: startIdx, end: endIdx, raw })
        }
      }
      wi = wj + 1
    }
    // Equation RHS spans after "=" (trimmed of trailing English prose words like "works" or "is correct").
    for (const m of text.matchAll(/=\s*([^,.;!?\n$]{3,160})/g)) {
      const rhsRaw = m[1]!.replace(/\s+[a-z]{3,}(?:\s+[a-z]{2,})*\s*$/i, '').trim()
      if (rhsRaw.length >= 3 && /[+\-*/^\\()]/.test(rhsRaw)) {
        const offset = m[0]!.indexOf(rhsRaw)
        if (offset >= 0) {
          mathSpans.push({ start: m.index! + offset, end: m.index! + offset + rhsRaw.length, raw: rhsRaw })
        }
      }
    }
    for (const span of mathSpans) {
      for (const key of exprKeys) {
        if (checkSymbolic(span.raw, key.expr!)?.matches) {
          hits.push({ start: span.start, end: span.end, step: key.step })
          break
        }
      }
    }
  }
  // Keep the widest non-overlapping spans so a fraction hides as one unit.
  hits.sort((a, b) => a.start - b.start || b.end - a.end)
  return hits.filter((h, i) => !hits.slice(0, i).some((o) => o.start <= h.start && o.end >= h.end))
}
