import {
  explanation,
  filingPlan,
  activity,
  proposal,
  recall,
  type TeacherReply,
  type Activity,
  type Work,
} from '../contracts'

export function parseFiling(raw: string) {
  try {
    const reply = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''))
    return filingPlan.parse(reply.groups)
  } catch {
    return undefined
  }
}

export function parseLesson(raw: string, reportInvalidTool = false): TeacherReply {
  if (!raw.trim() || raw.length > 64000) throw Error('Invalid response')
  let data
  try {
    data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''))
  } catch {
    if (raw.length <= 16000) return { text: raw }
  }
  if (!data || typeof data.text !== 'string' || !data.text.trim() || data.text.length > 16000)
    throw Error('Invalid response')
  const tool = activity.safeParse(data.tool)
  const plan = proposal.safeParse(data.plan)
  const previous = recall.safeParse(data.recall)
  const reply: TeacherReply = { text: data.text }
  if (data.move === 'continue' || data.move === 'retry') reply.move = data.move
  if (data.explanation != null) {
    const action = explanation.safeParse(data.explanation)
    if (!action.success || data.tool != null || data.plan != null || data.recall != null)
      return { ...reply, visualUnavailable: true }
    return { ...reply, explanation: action.data }
  }
  if (data.plan != null && !plan.success)
    return reportInvalidTool ? { ...reply, visualUnavailable: true } : reply
  if (reportInvalidTool && data.tool != null && (!tool.success || tool.data.kind === 'path'))
    return { ...reply, visualUnavailable: true }
  if (tool.success && tool.data.kind !== 'path') reply.tool = tool.data
  if (plan.success && reply.tool) reply.plan = plan.data
  if (previous.success) reply.recall = previous.data
  return reply
}

export function shareFocus(tool: Activity | undefined, work: Work) {
  if (!tool) return undefined
  const { kind, title } = tool
  if (kind === 'steps' || kind === 'cards') {
    const list = kind === 'steps' ? tool.steps : tool.cards
    const item = list[work.index]
    return {
      kind,
      title,
      step: work.index + 1,
      ask: item?.ask,
      revealedExplanation: work.shown ? item?.why : undefined,
    }
  }
  if (kind === 'canvas')
    return {
      kind,
      title,
      control: tool.control,
      blocks: tool.blocks,
      value: work.value ?? tool.control.start,
      ask: tool.question?.ask,
      revealedExplanation: work.shown ? tool.question?.why : undefined,
    }
  if (kind === 'quiz')
    return { kind, title, choices: tool.choices, revealedExplanation: work.shown ? tool.why : undefined }
  if (kind === 'plot' || kind === 'ode')
    return {
      kind,
      title,
      family: kind === 'plot' ? tool.family : undefined,
      sample: kind === 'plot' && tool.family === 'normal' ? (work.sample ?? tool.sample ?? 1) : undefined,
      tail: kind === 'plot' ? (work.tail ?? tool.tail ?? 'left') : undefined,
      parameters: work.params ?? [tool.a, tool.b, kind === 'plot' ? tool.x : tool.initial],
    }
  if (kind === 'diagram') return { ...tool, selectedNode: work.node }
  return tool
}
