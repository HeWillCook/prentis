import type { ExamQuestion } from '../contracts'
import { evaluateKey, type LocalCheckResult } from '../teaching-tools'

// The one comparison an exam question's kept key allows. It is kept out of the app's public
// exports on purpose: callers go through `checkItem`, which also enforces the sitting gate.

// A number key accepts the precision the key was written to, or half a percent, whichever is
// wider, so a table value rounded one place differently still matches.
function numberTolerance(key: string, value: number): number {
  const decimals = /\.(\d+)/.exec(key.trim())?.[1]?.length ?? 0
  return Math.max(0.5 * 10 ** -decimals, 0.005 * Math.abs(value))
}

// The math parser reads juxtaposed letters as a product and `a/bc` as `(a/b)c`, so `Sxx/Sxy`
// and `Sxy/Sxx` compare equal. Exam keys come from real papers with names like these, so the
// checker abstains (the learner marks it) rather than risk calling a wrong answer right.
const knownNames = /\\?(sqrt|sin|cos|tan|exp|ln|log|pi|mu|sigma|theta|alpha|beta|lambda|rho|bar|hat|frac)/g
function ambiguousMath(text: string): boolean {
  const plain = text.replace(knownNames, ' ')
  return /[A-Za-z]{2,}/.test(plain) || /\/\s*(\d+(\.\d+)?\s*[A-Za-z(]|[A-Za-z]\s*[A-Za-z0-9(])/.test(plain)
}

/** The local checker's verdict for a kept number or expression key; undefined otherwise. */
export function checkExamAnswer(question: ExamQuestion, input: string): LocalCheckResult | undefined {
  if (question.status !== 'kept' || !input.trim()) return undefined
  if (question.answer === 'number') {
    const value = Number(question.key.replaceAll('−', '-').replace(/,/g, '').trim())
    if (!Number.isFinite(value)) return undefined
    return evaluateKey(input, { value, tolerance: numberTolerance(question.key, value) })
  }
  if (question.answer === 'expression') {
    if (ambiguousMath(question.key) || ambiguousMath(input)) return undefined
    try {
      return evaluateKey(input, { expr: question.key })
    } catch {
      return undefined
    }
  }
  return undefined
}
