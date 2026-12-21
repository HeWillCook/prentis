import {
  harnessInfo,
  harnessModels,
  harnessOf,
  harnesses,
  modelInfo,
  teacherLanes,
  teacherModels,
  type Harness,
  type Install,
  type TeacherLane,
  type TeacherModel,
} from '../contracts'

// Which harness teaches, and any feature the learner moved off its recommendation (ADR 15).
export type TeacherChoice = { harness: Harness; models: Partial<Record<TeacherLane, TeacherModel>> }
export type LaneModels = Record<TeacherLane, TeacherModel>

const isModel = (value: unknown): value is TeacherModel =>
  typeof value === 'string' && (teacherModels as readonly string[]).includes(value)

/** The lightest model on this harness recommended for the feature, if the harness can run it. */
export function recommendedModel(harness: Harness, lane: TeacherLane): TeacherModel | undefined {
  if (!harnessInfo[harness].lanes.includes(lane)) return undefined
  return harnessModels(harness).find((model) => modelInfo[model].fits.includes(lane))
}

/**
 * The model each feature uses. A feature the harness cannot run borrows the lesson model so the
 * request still names a valid model; the host then refuses it with the reason (Codex folders).
 */
export function laneModels(choice: TeacherChoice): LaneModels {
  const pick = (lane: TeacherLane) => {
    const chosen = choice.models[lane]
    if (chosen && harnessOf(chosen) === choice.harness && harnessInfo[choice.harness].lanes.includes(lane)) return chosen
    return recommendedModel(choice.harness, lane)
  }
  const lesson = pick('lesson')!
  return Object.fromEntries(teacherLanes.map((lane) => [lane, pick(lane) ?? lesson])) as LaneModels
}

/**
 * Reads a stored choice without trusting it. `legacy` is the one model the old Setup saved: it
 * carries over as the lesson choice, so nobody's teacher changes silently on upgrade.
 */
export function parseTeacherChoice(raw: unknown, legacy?: string | null): TeacherChoice {
  let value = raw
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      value = undefined
    }
  }
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const harness = harnesses.find((id) => id === record.harness)
  if (!harness) {
    const models: TeacherChoice['models'] = {}
    if (isModel(legacy) && harnessOf(legacy) === 'antigravity' && legacy !== recommendedModel('antigravity', 'lesson'))
      models.lesson = legacy
    return { harness: 'antigravity', models }
  }
  const stored = record.models && typeof record.models === 'object' ? (record.models as Record<string, unknown>) : {}
  const models: TeacherChoice['models'] = {}
  for (const lane of teacherLanes) {
    const model = stored[lane]
    if (isModel(model) && harnessOf(model) === harness) models[lane] = model
  }
  return { harness, models }
}

/** The feature a request belongs to. A checkpoint wins over a folder: it never reads files. */
export function laneFor(request: { check?: boolean; chat?: boolean; folder?: boolean }): TeacherLane {
  return request.check ? 'check' : request.chat ? 'chat' : request.folder ? 'library' : 'lesson'
}

/** The executable the host starts. Antigravity keeps the learner's install choice. */
export function harnessInstall(harness: Harness, antigravity: 'local' | 'managed'): Install {
  return harness === 'antigravity' ? antigravity : harness
}

// The host reports these two plan states with fixed prefixes (antigravity.rs OUT_OF_QUOTA and
// SIGNED_OUT), so the app can name them without reading provider output.
export type ProviderIssue = 'quota' | 'signedOut'
export function providerIssue(message: unknown): ProviderIssue | undefined {
  if (typeof message !== 'string') return undefined
  if (message.startsWith('Out of quota:')) return 'quota'
  if (message.startsWith('Signed out:')) return 'signedOut'
  return undefined
}

/**
 * Another plan the learner already connected that can run this feature, with its recommended
 * model. A different harness is a different subscription, so this is only ever an offer.
 */
export function switchOffer(
  choice: TeacherChoice,
  connected: readonly Harness[],
  lane: TeacherLane,
): { harness: Harness; model: TeacherModel } | undefined {
  for (const harness of harnesses) {
    if (harness === choice.harness || !connected.includes(harness)) continue
    const model = recommendedModel(harness, lane)
    if (model) return { harness, model }
  }
  return undefined
}

/** The learner's choice after picking another harness: its recommendations, no stale overrides. */
export function switchTo(choice: TeacherChoice, harness: Harness): TeacherChoice {
  return harness === choice.harness ? choice : { harness, models: {} }
}

/** The harnesses whose last connection check was ready, read without trusting storage. */
export function parseConnected(raw: unknown): Harness[] {
  let value = raw
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return []
    }
  }
  return Array.isArray(value) ? harnesses.filter((id) => value.includes(id)) : []
}
