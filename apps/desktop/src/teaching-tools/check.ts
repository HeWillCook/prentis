import type { Activity, Work } from '../contracts'

// Only judge a response with an explicit key and an unambiguous notation.
// A unit, derivation or ambiguous expression needs a teacher, not a mismatch.
function numeric(input: string) {
  const power = /^(\d+(?:\.\d+)?)\^(?:\{(-?\d+)\}|(-?\d+))$/.exec(input.trim().replaceAll('−','-'))
  if(power){
    const base=Number(power[1]), exponent=Number(power[2]??power[3])
    if (!Number.isFinite(base)||Math.abs(exponent)>100||(!base&&exponent<=0))return
    const value=base**exponent
    if(Number.isFinite(value)&&(value!==0||base===0))return value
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

export function localCheck(tool: Activity, work: Work) {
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
      ? { matches: true, message: 'Matches the key.' }
      : { matches: false, message: 'Try again. Compare the choices before revealing.' }
  if (check && 'rate' in check) {
    const simple = answer.replaceAll('−', '-').replace(/\s+/g, '')
    const exponent = /^(?:exp\(([^()]+)\)|e\^(?:\(([^()]+)\)|\{([^{}]+)\}|([^(){}]+)))$/.exec(simple)
    const body = exponent?.slice(1).find(Boolean)
    const term = /^([+-]?)(?:(\d+(?:\.\d+)?)\*?)?([tx])$/.exec(body ?? '')
    if (!term || term[3] !== check.variable) return
    const rate = Number(term[1] + (term[2] ?? '1'))
    return rate === check.rate
      ? { matches: true, message: 'Matches the key.' }
      : {
          matches: false,
          message: 'Try again. ' + (check.hint ?? 'Check the exponent against the equation.'),
        }
  }
  const expected = check?.value ?? (tool.kind === 'quiz' ? numeric(tool.answer) : undefined)
  const actual = numeric(answer)
  if (actual === undefined || expected === undefined) return
  const tolerance = check?.tolerance ?? 8 * Number.EPSILON * Math.max(Math.abs(expected), Math.abs(actual))
  return Math.abs(expected - actual) <= tolerance
    ? { matches: true, message: 'Matches the key.' }
    : { matches: false, message: 'Try again. ' + (check?.hint ?? 'Check the numbers and signs.') }
}
