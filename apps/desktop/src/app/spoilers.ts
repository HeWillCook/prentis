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
  const keys = reply.tool
    ? answerKeys(reply.tool, 0)
    : board && !board.work.shown
      ? answerKeys(board.tool, checkpointStep !== undefined ? checkpointStep + 1 : board.work.index)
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
  if (reply.walkthrough) {
    const steps = reply.walkthrough.steps.map((step) => {
      if (!findSpoiler(step.how + '\n' + step.why, keys).length) return step
      held = true
      return { ...step, held: true as const }
    })
    out.walkthrough = { ...reply.walkthrough, steps }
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
    out.updateModule = {
      ...reply.updateModule,
      ...(reply.updateModule.sections ? { sections: redactSections(reply.updateModule.sections) } : {}),
      ...(reply.updateModule.appendSections ? { appendSections: redactSections(reply.updateModule.appendSections) } : {}),
    }
  }
  return { reply: out, held }
}
