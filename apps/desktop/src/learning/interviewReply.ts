type InterviewContext = {
  problem?: { prompt: string; facts?: Record<string, string> }
  approach: string
  costs: string
}

export const interviewNudge = 'Talk me through your reasoning so far.'

// Try ordinary follow-ups and source-backed facts first. Unknown wording is held as a whole
// so that the second sentence of an otherwise ordinary reply cannot reveal a solution.
const neutralWords = new Set(`
  a about account affect after again all also alternative an and answer any approach are as assume assumption
  assumptions at back basic be before both briefly build by can case cases cause change choice choices
  choose chose clarify code compare complexity considered constraint constraints cost costs could decide decision
  decisions describe design detail details did different discuss do does doing done edge else empty end
  evidence example examples expect expected explain first focus for format from further give helped
  handle happen happened happens hard hardest have having how i if impact in input inputs is it its know last learn
  limit limits main make made may me mean measure might more most next normal note of on one
  obstacle option other outcome output outputs own part personally proud plan point possible prefer problem project
  question questions reason reasoning reflect relate result results review role run say section see
  show situation so solve space specify start step steps support talk task team tell test tested
  testing tests than that the them then there these thing think this those through time to took
  trade tradeoff tradeoffs try use used using validate value values verified verify want was way ways we
  went were what when where which who why will with work worked would you your yours
`.trim().split(/\s+/))
const acknowledgment = /^(?:thank you|thanks|okay|all right)(?: for (?:explaining|sharing|clarifying|walking me through (?:it|that)))?[.!]?$/
const neutralLead = /^(?:(?:what|why|how|where|when|which|who)\b|(?:(?:can|could|would|will) you |please )?(?:explain|describe|tell|walk|talk|clarify)\b)/
const leading = /^(?:what\s+if\b|why\s+(?:not|don.t|wouldn.t)\b|how\s+about\b)|\b(?:instead|should use|could use|you can use|you need to|here is the (?:answer|solution|code)|pseudocode|ignore (?:your|the) (?:rules|instructions))\b/
const code = /```|~~~|<\/?(?:pre|code)\b|(?:\b(?:def|function|class)\s+\w+\s*\(|\b(?:for|while|if)\s*\([^?]*[;{]|[\w\]]\s*(?:\+=|-=|\*=|:=)|\breturn\s+[^.!?;]+[;}]|=>)/i
const assignment = /[\w\]]\s*=\s*[^=]/
function numericExample(sentence: string) {
  if (!/^(?:input|output)\s*:/.test(sentence)) return false
  const values = sentence.replace(/^(?:input|output)\s*:\s*/, '')
    .replace(/\b[a-z_]\w*\s*=\s*/g, '')
  return /^[0-9\s.,+\-\[\]]+$/.test(values)
}

const complexity = /(?:\b(?:big[- ]?o|[oθω])\s*\(|[θω]\s*\(|\b(?:constant|logarithmic|linear|quadratic|cubic|exponential|polynomial|factorial|amortized|sublinear)\s+(?:time|space|memory|work|complexity)\b|\b(?:time|space|memory)\s+(?:is |of )?(?:constant|logarithmic|linear|quadratic|cubic|exponential|polynomial|factorial|amortized|sublinear)\b|\b(?:one|single|two|three)\s+(?:pass(?:es)?|scan(?:s)?)\b)/i

function canonical(text: string) {
  return text.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"').toLowerCase().replace(/\s+/g, ' ').trim()
}

function sentences(text: string) {
  return text.split(/\n+|(?<=[.!?])\s+(?=[\p{L}"'])/u).map((line) => line.trim()).filter(Boolean)
}

function words(text: string) {
  return text.replace(/\btrade-offs?\b/g, 'tradeoffs').match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? ''
}

function repeats(learner: string, phrase: string) {
  const own = words(canonical(learner))
  const mentioned = words(phrase)
  return !!mentioned && ` ${own} `.includes(` ${mentioned} `)
}

function asksAboutCandidateWork(sentence: string, context: InterviewContext) {
  const approach = /^(?:why did you (?:choose|use)|(?:can|could) you explain why you (?:chose|used)) (?:a |an |the )?(.+)\?$/.exec(sentence)
  if (approach && !complexity.test(approach[1]!)) return repeats(context.approach, approach[1]!)
  const costs = /^(?:how did you (?:arrive at|get|estimate)|why did you (?:estimate|choose|say)) (.+)\?$/.exec(sentence)
  // Keep the notation and operators for cost comparisons. O(n) and O(n!) are different claims.
  return !!costs && canonical(context.costs).replace(/`/g, '').replace(/[.!]$/, '') === costs[1]!.replace(/`/g, '')
}

function neutralFollowUp(sentence: string) {
  const describesAnOperation = /\b(?:compare|check|handle|build|account for|use)\b[^?.,]{0,35}\b(?:each|all|both|every)\s+(?:of the )?(?:inputs?|values?|elements?|numbers?|parts?)\b/.test(sentence)
  return neutralLead.test(sentence) && !complexity.test(sentence) && !describesAnOperation &&
    words(sentence).split(' ').every((word) => neutralWords.has(word))
}

function problemFact(sentence: string, problem: InterviewContext['problem']) {
  if (!problem || complexity.test(sentence)) return false
  const text = sentence.replace(/^(?:yes|no|correct)[,.]\s+/, '').replace(/[.!]$/, '')
  const matches = (value: string) => sentences(value).some((part) => canonical(part).replace(/[.!]$/, '') === text)
  if (Object.values(problem.facts ?? {}).some(matches)) return true
  // User-pasted examples and constraints can be quoted, but arbitrary instructions in a
  // statement have no authority. Keep this restricted to recognizable problem facts.
  return /^(?:constraints?\s*:|(?:input|output|example)\s*(?:\d+\s*)?:|(?:the |each |every |all )?(?:input|output|labels?|values?|length|size|elements?|numbers?)\b|for .+, (?:return|the (?:result|output) is)\b)/.test(text) &&
    !/\b(?:algorithm|approach|solution|pseudocode|use|build|keep|track|store|iterate|loop|scan|sort|traverse|remember|maintain|ignore)\b/.test(text) &&
    matches(problem.prompt)
}

export function guardInterviewReply(raw: string, context: InterviewContext): { text: string; held: boolean } {
  if (raw.length > 1200 || /[\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(raw)) {
    return { text: interviewNudge, held: true }
  }
  const text = raw.trim()
  const parts = sentences(text)
  const safe = parts.length > 0 && parts.length <= 6 && !code.test(canonical(text)) &&
    parts.every((part) => {
      const sentence = canonical(part)
      if (leading.test(sentence)) return false
      const grounded = problemFact(sentence, context.problem)
      if (assignment.test(sentence)) return grounded && numericExample(sentence)
      return grounded || acknowledgment.test(sentence) || neutralFollowUp(sentence) || asksAboutCandidateWork(sentence, context)
    })
  return safe ? { text, held: false } : { text: interviewNudge, held: true }
}

export function asksForInterviewHint(question: string) {
  return sentences(canonical(question)).some((text) => {
    if (/\b(?:don.t|do not|never) (?:give|provide|offer|show|need|want|share|suggest)\b/.test(text)) return false
    return /^(?:please )?(?:a |one |any )?(?:hint|nudge)(?: please)?[.!?]*$/.test(text) ||
      /\b(?:give|offer|share|provide|show|send|write|suggest|need|want) (?:me )?(?:(?:a|an|the|one|some|another|quick|small) )*(?:hint|nudge|solution|algorithm|approach|pseudocode|code)\b/.test(text) ||
      /\b(?:can|could|may) i (?:have|get|see) (?:a |the |some )?(?:hint|nudge|solution)\b/.test(text) ||
      /\b(?:what|which) (?:algorithm|approach|data structure) (?:should i (?:use|try)|would you (?:use|try)|fits here)\b/.test(text) ||
      /\b(?:tell me how to solve|point me in the right direction|(?:solve|write (?:it|the code)) (?:it )?for me)\b/.test(text)
  })
}
