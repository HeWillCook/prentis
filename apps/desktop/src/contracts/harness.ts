import type { TeacherModel } from './studio'

// The official CLIs a learner can teach with, on their own plan and sign-in (ADR 2, ADR 15).
export const harnesses = ['antigravity', 'claude', 'codex'] as const
export type Harness = (typeof harnesses)[number]

// The app features that ask a model, each with its own lane in the host.
export const teacherLanes = ['lesson', 'library', 'check', 'chat'] as const
export type TeacherLane = (typeof teacherLanes)[number]

export const laneNames: Record<TeacherLane, string> = {
  lesson: 'Lessons',
  library: 'Folder lessons',
  check: 'Checkpoints',
  chat: 'Module chat',
}
export const laneNotes: Record<TeacherLane, string> = {
  lesson: 'Writes each lesson, Beat and plan.',
  library: 'Lessons that read your subject folder.',
  check: 'Reviews a submitted step in seconds.',
  chat: 'Quick questions beside a module.',
}

export type HarnessInfo = {
  name: string
  maker: string
  /** The plan the learner signs in with, in the provider's own words. */
  plan: string
  /** Lanes this harness can run with Prentis's isolation. */
  lanes: readonly TeacherLane[]
  /** Why a lane is missing, shown instead of a model. */
  unavailable?: Partial<Record<TeacherLane, string>>
  retention: string
}
export const harnessInfo: Record<Harness, HarnessInfo> = {
  antigravity: {
    name: 'Antigravity',
    maker: 'Google',
    plan: 'Google account with Gemini',
    lanes: teacherLanes,
    retention: 'Google may store and review interactions. AI credit fallback is off.',
  },
  claude: {
    name: 'Claude Code',
    maker: 'Anthropic',
    plan: 'Claude plan',
    lanes: teacherLanes,
    retention: 'Anthropic handles interactions under your Claude plan. Extra paid usage is refused.',
  },
  codex: {
    name: 'Codex',
    maker: 'OpenAI',
    plan: 'ChatGPT plan',
    lanes: ['lesson', 'check', 'chat'],
    unavailable: { library: 'Codex can’t read a subject folder without its shell, which Prentis keeps off.' },
    retention: 'OpenAI handles interactions under your ChatGPT plan. API billing is never used.',
  },
}

// Ordered lightest first within each harness. `fits` lists the features a model is
// recommended for; the learner may still pick any model of the harness.
export const modelInfo: Record<TeacherModel, { harness: Harness; note: string; fits: readonly TeacherLane[] }> = {
  'gemini-4-hydrogen-medium': { harness: 'antigravity', note: 'Fastest', fits: ['check', 'chat'] },
  'gemini-4-carbon-medium': { harness: 'antigravity', note: 'Lighter, untested for lessons', fits: ['check', 'chat'] },
  'gemini-4-neon-medium': { harness: 'antigravity', note: 'Tested for lessons', fits: teacherLanes },
  'claude-haiku-5-5': { harness: 'claude', note: 'Fastest', fits: ['check', 'chat'] },
  'claude-sonnet-5-5': { harness: 'claude', note: 'Balanced', fits: teacherLanes },
  'claude-opus-5-5': { harness: 'claude', note: 'Strongest, uses limits fastest', fits: teacherLanes },
  'gpt-6-luna': { harness: 'codex', note: 'Fastest', fits: ['check', 'chat'] },
  'gpt-6.2-sol': { harness: 'codex', note: 'Balanced', fits: teacherLanes },
  'gpt-6.3-astra': { harness: 'codex', note: 'Strongest, uses limits fastest', fits: teacherLanes },
}
const weight: TeacherModel[] = [
  'gemini-4-hydrogen-medium',
  'gemini-4-carbon-medium',
  'gemini-4-neon-medium',
  'claude-haiku-5-5',
  'claude-sonnet-5-5',
  'claude-opus-5-5',
  'gpt-6-luna',
  'gpt-6.2-sol',
  'gpt-6.3-astra',
]
export function harnessOf(model: TeacherModel): Harness {
  return modelInfo[model].harness
}
/** A harness's models, lightest first. */
export function harnessModels(harness: Harness): TeacherModel[] {
  return weight.filter((model) => modelInfo[model].harness === harness)
}
