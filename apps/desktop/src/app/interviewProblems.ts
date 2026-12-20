import type { InterviewProblemId, RoundPhase } from '../contracts'

export const interviewProblems: Record<InterviewProblemId, { title: string; prompt: string; facts: Record<string, string> }> = {
  'bulk-pickup': {
    title: 'Bulk pickup',
    prompt: 'A loading bay can pick two different packages in one trip if their weights add to the limit exactly. Given the package weights and the limit, return the two original indices or report that no pair exists.',
    facts: {
      constraints: 'The input has 0 to 100,000 packages. Each weight and the limit are positive integers at most one billion.',
      example: 'For weights [6, 2, 8] and a limit of 10, return [1, 2].',
      format: 'Use zero-based indices in either order. Any valid pair is fine. Equal weights can occur. Report no pair however you choose.',
    },
  },
  'shortest-burst': {
    title: 'Shortest burst',
    prompt: 'A sensor logs a sequence of nonnegative readings. Return the length of the shortest nonempty contiguous stretch whose total is at least a given threshold, or zero if none exists.',
    facts: {
      constraints: 'The input has 0 to 100,000 readings, each between zero and one million. The threshold is a positive integer.',
      example: 'For readings [2, 1, 4, 3] and threshold 6, return 2.',
      format: 'Return a length only. The original order matters and the threshold can exceed the sum of the readings.',
    },
  },
  'alarm-windows': {
    title: 'Alarm windows',
    prompt: 'A device reports intervals during which its alarm was on. Given the start and end times, return the total number of seconds for which at least one alarm was on.',
    facts: {
      constraints: 'The input has 0 to 100,000 intervals in any order. Times are integers between zero and one billion.',
      example: 'For intervals [1, 4), [3, 7) and [9, 11), return 8 seconds.',
      format: 'Start is inclusive and end is exclusive. An interval can have zero duration. Return zero for empty input.',
    },
  },
  'shared-station': {
    title: 'Shared station',
    prompt: 'Two teams list tools in the order they will collect them. Return the first tool in the first team’s list that also appears in the second list. Report no match if the lists share no tool.',
    facts: {
      constraints: 'Each input list has 0 to 100,000 entries. Tool IDs are integers from 1 to one billion.',
      example: 'For [8, 3, 7] and [7, 3], return 3.',
      format: 'Return the tool ID. Repeated IDs are allowed and a match is based on exact equality.',
    },
  },
}

export const behavioralPrompts = [
  'Tell me about a time you owned a difficult problem. Explain a decision you made on the project.',
  'Walk me through a project where you debugged a difficult issue. Explain what you did and how you checked it.',
  'Tell me about a time a resource constraint changed a project. Explain the choice you made and what happened.',
  'Tell me about a disagreement on a project. Explain your contribution to the decision and the result.',
] as const

const followUps: Record<string, string> = {
  choice: 'Why did you make that choice?',
  complexity: 'What are the time and space costs?',
  change: 'What would you change next time?',
  tests: 'How would you test your code?',
  role: 'What did you personally do?',
  result: 'What evidence showed the result?',
  constraint: 'What constraint shaped your decision?',
  alternative: 'What alternative did you consider?',
  verify: 'What did you check yourself?',
  intro: 'What draws you to this role?',
  questions: 'What would you like to know about the team or the work?',
  assumption: 'State a reasonable assumption and continue.',
}

const phaseOptions: Partial<Record<RoundPhase, readonly string[]>> = {
  intro: ['intro'],
  coding: ['constraints', 'example', 'format', 'choice', 'complexity', 'tests', 'assumption'],
  behavioral: ['choice', 'change', 'role', 'result', 'constraint', 'alternative', 'verify'],
  questions: ['questions'],
}
export function interviewOptions(phase: RoundPhase) {
  return phaseOptions[phase] ?? []
}

export function interviewReply(raw: string, phase: RoundPhase, problem: InterviewProblemId) {
  const choice = raw.trim()
  if (!interviewOptions(phase).includes(choice)) return undefined
  return interviewProblems[problem].facts[choice] ?? followUps[choice]
}

export function storyOptions(genai: boolean) {
  return genai ? ['verify', 'result', 'change', 'choice'] : interviewOptions('behavioral')
}

export function storyReply(raw: string, genai: boolean) {
  const choice = raw.trim()
  return storyOptions(genai).includes(choice) ? followUps[choice] : undefined
}
