import { answerKeys, findSpoiler, type AnswerKey } from '../teaching-tools'
import type { Activity, TeacherReply, Work } from '../contracts'

// The words and checked values a learner would see, not coordinates or ids.
function visibleText(value: unknown, inCheck = false): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap((v) => visibleText(v, inCheck))
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([k, v]) =>
    inCheck && k === 'value' && typeof v === 'number' ? [String(v)] : visibleText(v, k === 'check'),
  )
}

function redact(text: string, keys: AnswerKey[]) {
  const hits = findSpoiler(text, keys)
  if (!hits.length) return
  let out = ''
  let at = 0
  for (const hit of hits) {
    out += text.slice(at, hit.start) + '▢'
    at = hit.end
  }
  return out + text.slice(at)
}

// Hold back anything that would give away an answer the learner hasn't reached.
// Nothing is lost: the original text and held steps stay available behind
// Show anyway, which the learner chooses.
export function holdBackSpoilers(
  reply: TeacherReply,
  board: { tool: Activity; work: Work } | undefined,
  checkpointStep?: number,
): { reply: TeacherReply; held: boolean } {
  const fresh = reply.tool ?? reply.updateModule?.tool
  const keys = fresh
    ? answerKeys(fresh, 0)
    : board && !board.work.shown
      ? board.tool.kind === 'beat'
        ? answerKeys(board.tool, 0, board.work.beat?.completed ?? {})
        : answerKeys(board.tool, checkpointStep !== undefined ? checkpointStep + 1 : board.work.index)
      : []
  if (!keys.length) return { reply, held: false }
  let held = false
  const out: TeacherReply = { ...reply }
  const text = redact(reply.text, keys)
  if (text !== undefined) {
    out.spoiler = reply.text
    out.text = text
    held = true
  }
  const holdSteps = <T extends { steps: { how: string; why: string; held?: true }[] }>(wt: T): T => ({
    ...wt,
    steps: wt.steps.map((step) => {
      if (!findSpoiler(step.how + '\n' + step.why, keys).length) return step
      held = true
      return { ...step, held: true as const }
    }),
  })
  if (reply.walkthrough) out.walkthrough = holdSteps(reply.walkthrough)
  if (reply.insight) {
    const body = redact(reply.insight.body, keys)
    const title = redact(reply.insight.title, keys)
    if (body !== undefined || title !== undefined) {
      held = true
      out.insight = { ...reply.insight, body: body ?? reply.insight.body, title: title ?? reply.insight.title }
    }
  }
  if (reply.explanation?.kind === 'demonstrate' && findSpoiler(visibleText(reply.explanation.tool).join('\n'), keys).length) {
    delete out.explanation
    out.visualUnavailable = true
    held = true
  }
  if (reply.reference) {
    const sections = reply.reference.sections.map((section) => {
      const redactedBody = redact(section.body, keys)
      if (redactedBody === undefined) return section
      held = true
      return { ...section, body: redactedBody }
    })
    out.reference = { ...reply.reference, sections }
  }
  if (reply.updateModule) {
    const redactSections = (list: typeof reply.updateModule.sections) =>
      list?.map((section) => {
        const redactedBody = redact(section.body, keys)
        if (redactedBody === undefined) return section
        held = true
        return { ...section, body: redactedBody }
      })
    const title = reply.updateModule.title === undefined ? undefined : redact(reply.updateModule.title, keys)
    if (title !== undefined) held = true
    out.updateModule = {
      ...reply.updateModule,
      ...(title !== undefined ? { title } : {}),
      ...(reply.updateModule.walkthrough ? { walkthrough: holdSteps(reply.updateModule.walkthrough) } : {}),
      ...(reply.updateModule.sections ? { sections: redactSections(reply.updateModule.sections) } : {}),
      ...(reply.updateModule.appendSections ? { appendSections: redactSections(reply.updateModule.appendSections) } : {}),
    }
  }
  return { reply: out, held }
}

// The same hold-back for a plain chat reply about one module. Streamed text is shown only up
// to its last complete word, so a number never shows half-typed before it can be recognised.
export function holdBackText(
  text: string,
  board: { tool: Activity; work: Work } | undefined,
  streaming = false,
): { text: string; spoiler?: string } {
  const shown = streaming ? text.slice(0, Math.max(text.lastIndexOf(' '), text.lastIndexOf('\n')) + 1) : text
  const keys =
    board && !board.work.shown
      ? board.tool.kind === 'beat'
        ? answerKeys(board.tool, 0, board.work.beat?.completed ?? {})
        : answerKeys(board.tool, board.work.index)
      : []
  const held = keys.length ? redact(shown, keys) : undefined
  return held === undefined ? { text: shown } : { text: held, spoiler: text }
}
