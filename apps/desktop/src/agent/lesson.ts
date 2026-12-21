import { z } from 'zod'
import {
  bankKind,
  entryAppliesWhen,
  entryBody,
  entryTitle,
  sourceLabel,
  insight,
  walkthrough,
  explanation,
  filingPlan,
  activity,
  proposal,
  recall,
  overviewPatch,
  strugglePatch,
  profilePatch,
  parkRequest,
  referenceSheet,
  documentRef,
  moduleUpdate,
  moduleAnchor,
  type TeacherReply,
  type Activity,
  type BeatBlock,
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

// A teacher may propose at most three bank entries in one turn. The shape reuses the
// bank contract's own field limits because the model's reply is untrusted data: every
// field is parsed here, and the app assigns the id, status, clock, topic and provenance.
// `app/bank.ts` keeps every proposal unverified until the learner confirms it.
export const maxBankCandidates = 3

export const bankCandidateDraft = z.strictObject({
  kind: bankKind,
  title: entryTitle,
  body: entryBody,
  // The app takes the topic from the current topic; when the entry holds is the teacher's.
  appliesWhen: entryAppliesWhen.optional(),
  // Where it came from, in the learner's terms. The app turns it into a bank source:
  // an upload only when the label names one the subject has and the page is on it.
  source: z
    .strictObject({
      label: sourceLabel,
      page: z.int().positive().optional(),
    })
    .optional(),
})
export type BankCandidateDraft = z.infer<typeof bankCandidateDraft>

// What the reply proposed, and what the turn could not use. This is parse metadata, not
// model output, so it never joins the reply a conversation entry mirrors.
export type BankCandidates = {
  candidates: BankCandidateDraft[]
  // Proposals the schema refused.
  dropped: number
  // Valid proposals past the per-turn cap, counted apart from malformed ones.
  overCap: number
}

// The reply plus what the turn applies. Bank proposals are not part of the conversation
// entry: the turn reads them, then keeps only what the bank saved.
export type TeacherOutput = TeacherReply & { bank?: BankCandidates }

const colorAliases: Record<string, 'mint' | 'gold' | 'clay' | 'violet' | 'ink' | 'sky'> = {
  mint: 'mint',
  green: 'mint',
  teal: 'mint',
  emerald: 'mint',
  cyan: 'mint',
  gold: 'gold',
  amber: 'gold',
  yellow: 'gold',
  orange: 'gold',
  ochre: 'gold',
  clay: 'clay',
  red: 'clay',
  coral: 'clay',
  rose: 'clay',
  crimson: 'clay',
  pink: 'clay',
  violet: 'violet',
  sky: 'sky',
  azure: 'sky',
  purple: 'violet',
  indigo: 'violet',
  blue: 'violet',
  ink: 'ink',
  white: 'ink',
  black: 'ink',
  gray: 'ink',
  grey: 'ink',
  slate: 'ink',
  muted: 'ink',
}

function snapGrid(value: number, min: number, max: number, step: number) {
  const clamped = Math.min(max, Math.max(min, value))
  const idx = Math.round((clamped - min) / step)
  return Number(Math.min(max, Math.max(min, min + idx * step)).toPrecision(10))
}

function normalizeMark(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const m = raw as Record<string, unknown>
  const color = typeof m.color === 'string' ? colorAliases[m.color.toLowerCase().trim()] : undefined
  const label = typeof m.label === 'string' && m.label.trim() ? m.label.trim().slice(0, 120) : undefined
  const base: Record<string, unknown> = {
    kind: m.kind,
    x: m.x,
    y: m.y,
    ...(label !== undefined ? { label } : {}),
    ...(color !== undefined ? { color } : {}),
  }
  if (m.kind === 'dot') return { ...base, ...(m.radius !== undefined ? { radius: m.radius } : {}) }
  if (m.kind === 'ring') return { ...base, radius: m.radius }
  if (m.kind === 'box') return { ...base, width: m.width, height: m.height }
  if (m.kind === 'line' || m.kind === 'arrow') return { ...base, toX: m.toX, toY: m.toY }
  if (m.kind === 'quad') return { ...base, toX: m.toX, toY: m.toY, cx: m.cx, cy: m.cy }
  if (m.kind === 'text') return { ...base, label: label ?? 'Note' }
  return raw
}

function normalizeBlock(raw: unknown, control?: { min: number; max: number }): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const b = raw as Record<string, unknown>
  const lbl = typeof b.label === 'string' && b.label.trim() ? b.label.trim().slice(0, 120) : undefined
  if (b.kind === 'sketch') {
    const marks = Array.isArray(b.marks) ? b.marks.slice(0, 48).map(normalizeMark) : b.marks
    return { kind: 'sketch', label: lbl ?? 'Diagram', marks }
  }
  if (b.kind === 'note') {
    const text = typeof b.text === 'string' ? b.text.trim().slice(0, 1200) : b.text
    return { kind: 'note', text }
  }
  if (b.kind === 'value') return { kind: 'value', label: lbl ?? 'Value', formula: b.formula }
  if (b.kind === 'pulse') return { kind: 'pulse', area: b.area }
  if (b.kind === 'curve') {
    let x = b.x
    if (b.probe === true && control && Array.isArray(x) && x.length === 2 && typeof x[0] === 'number' && typeof x[1] === 'number') {
      x = [Math.min(x[0], control.min), Math.max(x[1], control.max)]
    }
    const compare =
      b.compare && typeof b.compare === 'object' && !Array.isArray(b.compare)
        ? {
            label:
              typeof (b.compare as Record<string, unknown>).label === 'string'
                ? ((b.compare as Record<string, unknown>).label as string).trim().slice(0, 120)
                : 'Comparison',
            formula: (b.compare as Record<string, unknown>).formula,
          }
        : undefined
    return {
      kind: 'curve',
      label: lbl ?? 'Curve',
      x,
      y: b.y,
      formula: b.formula,
      ...(compare ? { compare } : {}),
      ...(b.probe != null ? { probe: b.probe } : {}),
    }
  }
  if (b.kind === 'bars') {
    const items = Array.isArray(b.items)
      ? b.items.slice(0, 6).map((item) => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) return item
          const it = item as Record<string, unknown>
          return {
            label: typeof it.label === 'string' ? it.label.trim().slice(0, 120) : it.label,
            formula: it.formula,
          }
        })
      : b.items
    return { kind: 'bars', items }
  }
  if (b.kind === 'field') {
    return {
      kind: 'field',
      label: lbl ?? 'Vector field',
      a: b.a,
      b: b.b,
      c: b.c,
      d: b.d,
      ...(b.x !== undefined ? { x: b.x } : {}),
      ...(b.y !== undefined ? { y: b.y } : {}),
      ...(b.start !== undefined ? { start: b.start } : {}),
    }
  }
  if (b.kind === 'stats') {
    const obj = (v: unknown) =>
      v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined
    const text = (v: unknown, fallback: string) =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : fallback
    const color = (v: unknown) => (typeof v === 'string' ? colorAliases[v.toLowerCase().trim()] : undefined)
    // A present non-array list stays as-is so validation rejects it instead of silently emptying it.
    const list = (v: unknown, limit: number, map: (raw: unknown, i: number) => unknown) =>
      v === undefined ? undefined : Array.isArray(v) ? v.slice(0, limit).map(map) : v
    const curves = list(b.curves, 3, (raw, index) => {
      const c = obj(raw)
      if (!c) return raw
      const tone = color(c.color)
      return { label: text(c.label, 'Curve ' + (index + 1)), mean: c.mean, sd: c.sd, ...(tone ? { color: tone } : {}) }
    })
    const lines = list(b.lines, 4, (raw) => {
      const l = obj(raw)
      if (!l) return raw
      const tone = color(l.color)
      return { label: text(l.label, 'Reference'), at: l.at, ...(tone ? { color: tone } : {}) }
    })
    const shade = list(b.shade, 4, (raw) => {
      const s = obj(raw)
      if (!s) return raw
      const tone = color(s.color)
      return {
        curve: s.curve,
        from: s.from === undefined ? null : s.from,
        to: s.to === undefined ? null : s.to,
        label: text(s.label, 'Region'),
        ...(tone ? { color: tone } : {}),
      }
    })
    const intervals = list(b.intervals, 4, (raw) => {
      const i = obj(raw)
      if (!i) return raw
      const tone = color(i.color)
      return {
        label: text(i.label, 'Interval'),
        center: i.center,
        half: i.half,
        ...(tone ? { color: tone } : {}),
      }
    })
    const readouts = list(b.readouts, 4, (raw) => {
      const r = obj(raw)
      if (!r) return raw
      const tone = color(r.color)
      return {
        label: text(r.label, 'Readout'),
        of: r.of,
        ...(r.format !== undefined ? { format: r.format } : {}),
        ...(tone ? { color: tone } : {}),
      }
    })
    const rawX = obj(b.x)
    const xLabel = rawX && typeof rawX.label === 'string' && rawX.label.trim() ? rawX.label.trim().slice(0, 120) : undefined
    const x = rawX ? { min: rawX.min, max: rawX.max, ...(xLabel ? { label: xLabel } : {}) } : undefined
    return {
      kind: 'stats',
      label: lbl ?? 'Figure',
      ...(x !== undefined ? { x } : {}),
      ...(curves !== undefined ? { curves } : {}),
      ...(lines !== undefined ? { lines } : {}),
      ...(shade !== undefined ? { shade } : {}),
      ...(intervals !== undefined ? { intervals } : {}),
      ...(readouts !== undefined ? { readouts } : {}),
    }
  }
  return raw
}

function normalizeSlider(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const control = raw as Record<string, unknown>
  const min = Number(control.min)
  const maxRaw = Number(control.max)
  const step = Number(control.step)
  const startRaw = Number(control.start)
  if (!Number.isFinite(min) || !Number.isFinite(maxRaw) || !Number.isFinite(step) || step < 0.0001 || maxRaw <= min) {
    return undefined
  }
  const steps = Math.max(1, Math.min(10000, Math.round((maxRaw - min) / step)))
  const max = Number((min + steps * step).toPrecision(10))
  const start = snapGrid(Number.isFinite(startRaw) ? startRaw : min, min, max, step)
  return {
    bounds: { min, max, step },
    control: {
      label: typeof control.label === 'string' && control.label.trim() ? control.label.trim().slice(0, 120) : 'Control',
      min,
      max,
      start,
      step,
    },
  }
}

function safeId(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(raw.trim())) return raw.trim()
  return fallback
}

function trimCap(raw: unknown, max: number): string | undefined {
  if (typeof raw !== 'string') return undefined
  const t = raw.trim()
  return t ? t.slice(0, max) : undefined
}

function uniqueId(raw: unknown, fallbackPrefix: string, used: Set<string>): string {
  const base = safeId(raw, '')
  if (base && !used.has(base)) {
    used.add(base)
    return base
  }
  let n = 1
  while (used.has(`${fallbackPrefix}${n}`)) n++
  const id = `${fallbackPrefix}${n}`
  used.add(id)
  return id
}

function normalizeMilestone(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const m = raw as Record<string, unknown>
  const hints = Array.isArray(m.hints)
    ? m.hints
        .slice(0, 2)
        .map((h) => trimCap(h, 400))
        .filter((h): h is string => !!h)
    : undefined
  return {
    ...m,
    ...(trimCap(m.label, 120) ? { label: trimCap(m.label, 120) } : {}),
    ...(trimCap(m.ask, 600) ? { ask: trimCap(m.ask, 600) } : {}),
    ...(trimCap(m.answerExpr, 300) ? { answerExpr: trimCap(m.answerExpr, 300) } : {}),
    ...(hints?.length ? { hints } : {}),
    ...(trimCap(m.why, 600) ? { why: trimCap(m.why, 600) } : {}),
  }
}

function normalizeTrap(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const t = raw as Record<string, unknown>
  return {
    ...t,
    ...(trimCap(t.expr, 240) ? { expr: trimCap(t.expr, 240) } : {}),
    ...(trimCap(t.cue, 400) ? { cue: trimCap(t.cue, 400) } : {}),
  }
}

function normalizeVariant(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const v = raw as Record<string, unknown>
  const hints = Array.isArray(v.hints)
    ? v.hints
        .slice(0, 3)
        .map((h) => trimCap(h, 500))
        .filter((h): h is string => !!h)
    : undefined
  return {
    ...v,
    ...(trimCap(v.prompt, 2000) ? { prompt: trimCap(v.prompt, 2000) } : {}),
    ...(trimCap(v.answerExpr, 300) ? { answerExpr: trimCap(v.answerExpr, 300) } : {}),
    ...(Array.isArray(v.traps) ? { traps: v.traps.slice(0, 6).map(normalizeTrap) } : {}),
    ...(hints?.length ? { hints } : {}),
    ...(Array.isArray(v.milestones) ? { milestones: v.milestones.slice(0, 6).map(normalizeMilestone) } : {}),
    ...(trimCap(v.why, 2000) ? { why: trimCap(v.why, 2000) } : {}),
  }
}

function normalizeBeatBlock(
  raw: unknown,
  usedIds: Set<string>,
  bounds?: { min: number; max: number },
): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const b = raw as Record<string, unknown>
  if (
    b.kind === 'sketch' ||
    b.kind === 'note' ||
    b.kind === 'value' ||
    b.kind === 'pulse' ||
    b.kind === 'curve' ||
    b.kind === 'bars' ||
    b.kind === 'field' ||
    b.kind === 'stats'
  ) {
    return normalizeBlock(raw, bounds)
  }
  const bid = uniqueId(b.id, 'b', usedIds)
  if (b.kind === 'formula') {
    const parts = Array.isArray(b.parts)
      ? b.parts.slice(0, 8).map((p) => {
          if (!p || typeof p !== 'object' || Array.isArray(p)) return p
          const part = p as Record<string, unknown>
          const color = typeof part.color === 'string' ? colorAliases[part.color.toLowerCase().trim()] : undefined
          return {
            symbol: typeof part.symbol === 'string' ? part.symbol.trim().slice(0, 80) : part.symbol,
            label: typeof part.label === 'string' ? part.label.trim().slice(0, 160) : part.label,
            role: typeof part.role === 'string' ? part.role.trim().slice(0, 400) : part.role,
            ...(color ? { color } : {}),
            ...(typeof part.note === 'string' && part.note.trim() ? { note: part.note.trim().slice(0, 400) } : {}),
          }
        })
      : undefined
    return {
      kind: 'formula',
      id: bid,
      ...(trimCap(b.title, 300) ? { title: trimCap(b.title, 300) } : {}),
      latex: trimCap(b.latex, 600) ?? b.latex,
      ...(trimCap(b.caption, 400) ? { caption: trimCap(b.caption, 400) } : {}),
      ...(parts?.length ? { parts } : {}),
      ...(b.readout !== undefined ? { readout: b.readout } : {}),
    }
  }
  if (b.kind === 'classify') {
    const itemIds = new Set<string>()
    const items = Array.isArray(b.items)
      ? b.items.slice(0, 8).map((it) => {
          if (!it || typeof it !== 'object' || Array.isArray(it)) return it
          const item = it as Record<string, unknown>
          return {
            id: uniqueId(item.id, 'item', itemIds),
            text: trimCap(item.text, 400) ?? item.text,
            category: trimCap(item.category, 160) ?? item.category,
            cue: trimCap(item.cue, 400) ?? item.cue,
          }
        })
      : b.items
    return {
      kind: 'classify',
      id: bid,
      prompt: trimCap(b.prompt, 400) ?? b.prompt,
      categories: Array.isArray(b.categories) ? b.categories.slice(0, 5).map((c) => trimCap(c, 160) ?? c) : b.categories,
      items,
    }
  }
  if (b.kind === 'checkpoint') {
    const hints = Array.isArray(b.hints)
      ? b.hints
          .slice(0, 3)
          .map((h) => trimCap(h, 500))
          .filter((h): h is string => !!h)
      : undefined
    return {
      ...b,
      id: bid,
      ...(trimCap(b.prompt, 2000) ? { prompt: trimCap(b.prompt, 2000) } : {}),
      ...(trimCap(b.answerExpr, 300) ? { answerExpr: trimCap(b.answerExpr, 300) } : {}),
      ...(hints?.length ? { hints } : {}),
      ...(Array.isArray(b.traps) ? { traps: b.traps.slice(0, 6).map(normalizeTrap) } : {}),
      ...(Array.isArray(b.milestones) ? { milestones: b.milestones.slice(0, 6).map(normalizeMilestone) } : {}),
      ...(trimCap(b.why, 2000) ? { why: trimCap(b.why, 2000) } : {}),
      ...(Array.isArray(b.variants) ? { variants: b.variants.slice(0, 3).map(normalizeVariant) } : {}),
    }
  }
  if (b.kind === 'spot-error') {
    return {
      ...b,
      id: bid,
      ...(trimCap(b.prompt, 400) ? { prompt: trimCap(b.prompt, 400) } : {}),
      ...(trimCap(b.explanation, 800) ? { explanation: trimCap(b.explanation, 800) } : {}),
      ...(trimCap(b.cue, 400) ? { cue: trimCap(b.cue, 400) } : {}),
    }
  }
  if (b.kind === 'predict') {
    return {
      ...b,
      id: bid,
      ...(trimCap(b.prompt, 400) ? { prompt: trimCap(b.prompt, 400) } : {}),
      ...(trimCap(b.answer, 240) ? { answer: trimCap(b.answer, 240) } : {}),
      ...(trimCap(b.explanation, 800) ? { explanation: trimCap(b.explanation, 800) } : {}),
    }
  }
  if (b.kind === 'table' || b.kind === 'derivation' || b.kind === 'phase-line' || b.kind === 'explain') {
    return { ...b, id: bid }
  }
  return raw
}

function normalizeBeat(t: Record<string, unknown>): unknown {
  const slider = t.control !== undefined ? normalizeSlider(t.control) : undefined
  const validArchetypes = new Set(['intuition', 'fluency', 'diagnosis', 'repair', 'synthesis'])
  const archetype =
    typeof t.archetype === 'string' && validArchetypes.has(t.archetype.toLowerCase().trim())
      ? t.archetype.toLowerCase().trim()
      : 'fluency'
  const usedStageIds = new Set<string>()
  const usedBlockIds = new Set<string>()
  const stages = Array.isArray(t.stages)
    ? t.stages.slice(0, 5).map((st, sIdx) => {
        if (!st || typeof st !== 'object' || Array.isArray(st)) return st
        const stage = st as Record<string, unknown>
        const blocks = Array.isArray(stage.blocks)
          ? stage.blocks.slice(0, 8).map((blk) => normalizeBeatBlock(blk, usedBlockIds, slider?.bounds))
          : stage.blocks
        return {
          id: uniqueId(stage.id, 'stage', usedStageIds),
          label: trimCap(stage.label, 160) ?? `Stage ${sIdx + 1}`,
          blocks,
        }
      })
    : t.stages
  return {
    kind: 'beat',
    version: t.version === undefined ? 1 : t.version,
    title: trimCap(t.title, 300) ?? 'Learning beat',
    archetype,
    ...(slider ? { control: slider.control } : {}),
    stages,
  }
}

function normalizeTool(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const t = raw as Record<string, unknown>
  if (t.kind === 'beat') return normalizeBeat(t)
  if (t.kind !== 'canvas') return raw
  const slider = normalizeSlider(t.control)
  const control = slider ? slider.control : t.control
  const bounds = slider?.bounds
  const blocks = Array.isArray(t.blocks) ? t.blocks.slice(0, 7).map((b) => normalizeBlock(b, bounds)) : t.blocks
  let stops: unknown = undefined
  if (Array.isArray(t.stops) && bounds) {
    const seen = new Set<number>()
    const cleaned = []
    for (const item of t.stops.slice(0, 5)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const s = item as Record<string, unknown>
      const atNum = Number(s.at)
      if (!Number.isFinite(atNum)) {
        cleaned.push(item)
        continue
      }
      const at =
        atNum >= bounds.min && atNum <= bounds.max
          ? snapGrid(atNum, bounds.min, bounds.max, bounds.step)
          : atNum
      if (seen.has(at)) {
        cleaned.push(item)
        continue
      }
      seen.add(at)
      const cue = typeof s.cue === 'string' && s.cue.trim() ? s.cue.trim().slice(0, 120) : s.cue
      const notice = typeof s.notice === 'string' && s.notice.trim() ? s.notice.trim().slice(0, 240) : undefined
      cleaned.push({
        at,
        cue,
        ...(s.target !== undefined ? { target: s.target } : {}),
        ...(s.mark !== undefined ? { mark: s.mark } : {}),
        ...(notice !== undefined ? { notice } : {}),
      })
    }
    if (cleaned.length) stops = cleaned
  }
  return {
    ...t,
    kind: 'canvas',
    version: t.version === undefined ? 1 : t.version,
    title: typeof t.title === 'string' && t.title.trim() ? t.title.trim().slice(0, 300) : 'Interactive model',
    control,
    ...(stops ? { stops } : {}),
    blocks,
    ...(t.question !== undefined ? { question: t.question } : {}),
  }
}

function normalizeExplanation(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const e = raw as Record<string, unknown>
  const version = e.version === undefined ? 1 : e.version
  if (e.kind === 'demonstrate') {
    const tool = normalizeTool(e.tool)
    const fallbackTitle =
      tool && typeof tool === 'object' && typeof (tool as Record<string, unknown>).title === 'string'
        ? ((tool as Record<string, unknown>).title as string)
        : 'Visual explanation'
    const label = typeof e.label === 'string' && e.label.trim() ? e.label.trim().slice(0, 300) : fallbackTitle
    return { version, kind: 'demonstrate', label, tool }
  }
  if (e.kind === 'point') {
    const label = typeof e.label === 'string' && e.label.trim() ? e.label.trim().slice(0, 300) : 'Look here'
    return { version, kind: 'point', label, target: e.target, ...(e.mark !== undefined ? { mark: e.mark } : {}) }
  }
  if (e.kind === 'compare') {
    const label = typeof e.label === 'string' && e.label.trim() ? e.label.trim().slice(0, 300) : 'Compare'
    if ('sample' in e && !('initial' in e)) return { version, kind: 'compare', label, sample: e.sample }
    if ('initial' in e && !('sample' in e)) return { version, kind: 'compare', label, initial: e.initial }
  }
  return raw
}

function normalizeReference(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const r = raw as Record<string, unknown>
  if (typeof r.body === 'string' && !Array.isArray(r.sections)) {
    return { title: r.title, sections: [{ id: 's1', body: r.body }] }
  }
  return raw
}

function normalizeModuleUpdate(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const u = raw as Record<string, unknown>
  return {
    ...u,
    ...(u.tool !== undefined ? { tool: normalizeTool(u.tool) } : {}),
    ...(Array.isArray(u.blocks)
      ? {
          blocks: u.blocks.slice(0, 4).map((b) =>
            b && typeof b === 'object' && !Array.isArray(b)
              ? { ...(b as Record<string, unknown>), with: normalizeBeatBlock((b as Record<string, unknown>).with, new Set()) }
              : b,
          ),
        }
      : {}),
  }
}

export function parseLesson(raw: string, reportInvalidTool = false): TeacherOutput {
  if (!raw.trim() || raw.length > 64000) throw Error('Invalid response')
  let data
  try {
    data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''))
  } catch {
    if (raw.length <= 16000) return { text: raw }
  }
  if (!data || typeof data.text !== 'string' || !data.text.trim() || data.text.length > 16000)
    throw Error('Invalid response')
  const tool = activity.safeParse(normalizeTool(data.tool))
  const plan = proposal.safeParse(data.plan)
  const previous = recall.safeParse(data.recall)
  const reply: TeacherReply = { text: data.text }
  // Bank proposals are optional extras too: each malformed one is dropped on its own,
  // never the reply. Valid ones past the per-turn cap are counted apart, so a full
  // fourth proposal is never called malformed.
  const drafts: unknown[] = Array.isArray(data.bankCandidates) ? data.bankCandidates : []
  const valid: BankCandidateDraft[] = []
  let dropped = 0
  for (const draft of drafts) {
    const parsed = bankCandidateDraft.safeParse(draft)
    if (parsed.success) valid.push(parsed.data)
    else dropped += 1
  }
  const bank: BankCandidates | undefined = drafts.length
    ? { candidates: valid.slice(0, maxBankCandidates), dropped, overCap: Math.max(0, valid.length - maxBankCandidates) }
    : undefined
  const method=walkthrough.safeParse(data.walkthrough)
  if(method.success)reply.walkthrough=method.data
  const note=insight.safeParse(data.insight)
  if(note.success)reply.insight=note.data
  const ref = referenceSheet.safeParse(normalizeReference(data.reference))
  if (ref.success) reply.reference = ref.data
  const doc = documentRef.safeParse(data.document)
  if (doc.success) reply.document = doc.data
  const modUpdate = moduleUpdate.safeParse(normalizeModuleUpdate(data.updateModule))
  if (modUpdate.success) reply.updateModule = modUpdate.data
  const anchor = moduleAnchor.safeParse(data.anchor)
  if (anchor.success) reply.anchor = anchor.data
  if (data.move === 'continue' || data.move === 'retry') reply.move = data.move
  // Memory fields are optional extras: a bad one is dropped, never the reply.
  const overview = overviewPatch.safeParse(data.overview)
  if (overview.success) reply.overview = overview.data
  const struggle = strugglePatch.safeParse(data.struggle)
  if (struggle.success) reply.struggle = struggle.data
  const profile = profilePatch.safeParse(data.profile)
  if (profile.success) reply.profile = profile.data
  const park = parkRequest.safeParse(data.park)
  if (park.success) reply.park = park.data
  if (park.success && data.move === 'park') reply.move = 'park'
  if (typeof data.pathStep === 'string' && data.pathStep.trim() && data.pathStep.length <= 96)
    reply.pathStep = data.pathStep.trim()
  if (data.layout === 'center' || data.layout === 'split' || data.layout === 'visual-focus') reply.layout = data.layout
  // A teaching action that cannot be shown is dropped as a whole, with its tool and plan.
  // One exit attaches the bank once, so the reply and its proposals are assembled here.
  let blocked = false
  if (data.explanation != null) {
    const action = explanation.safeParse(normalizeExplanation(data.explanation))
    if (!action.success || data.tool != null || data.plan != null || data.recall != null) {
      reply.visualUnavailable = true
      blocked = true
    } else reply.explanation = action.data
  } else if (data.plan != null && !plan.success) {
    if (reportInvalidTool) reply.visualUnavailable = true
    blocked = true
  } else if (reportInvalidTool && data.tool != null && (!tool.success || tool.data.kind === 'path')) {
    reply.visualUnavailable = true
    blocked = true
  }
  if (!blocked) {
    if (tool.success && tool.data.kind !== 'path') reply.tool = tool.data
    if (plan.success && reply.tool) reply.plan = plan.data
    if (previous.success) reply.recall = previous.data
  }
  return bank ? { ...reply, bank } : reply
}

// Checks the agent layer cannot run itself (they need the local math engine); the app passes them in.
export type FocusChecks = { phaseLineDrawn?: (block: Extract<BeatBlock, { kind: 'phase-line' }>) => boolean }

export function shareFocus(tool: Activity | undefined, work: Work, checks: FocusChecks = {}) {
  if (!tool) return undefined
  const { kind, title } = tool
  if (kind === 'steps' || kind === 'cards') {
    const list = kind === 'steps' ? tool.steps : tool.cards
    const item = list[work.index]
    const priorSteps =
      kind === 'steps' && work.index > 0
        ? tool.steps.slice(0, work.index).map((s, i) => ({
            step: i + 1,
            ask: s.ask,
            revealedExplanation: work.responses?.[String(i)]?.shown ? s.why : undefined,
          }))
        : undefined
    return {
      kind,
      title,
      step: work.index + 1,
      ask: item?.ask,
      revealedExplanation: work.shown ? item?.why : undefined,
      ...(priorSteps ? { priorSteps } : {}),
    }
  }
  if (kind === 'canvas')
    return {
      kind,
      title,
      control: tool.control,
      blocks: tool.blocks,
      stops:tool.stops,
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
  if (kind === 'beat') {
    const bw = work.beat
    const stageIdx = Math.min(bw?.stage ?? 0, tool.stages.length - 1)
    const stage = tool.stages[stageIdx]!
    // Summarize visible stage blocks + local evidence without exposing unrevealed keys/answers.
    const summarizeBlocks = (compact: boolean) =>
      stage.blocks.map((b, i) => {
        const key = `${stageIdx}:${i}`
        if (b.kind === 'formula') {
          return {
            kind: 'formula',
            id: b.id,
            title: b.title,
            latex: b.latex.slice(0, 300),
            ...(!compact && b.parts ? { parts: b.parts.map((p) => ({ symbol: p.symbol, label: p.label })) } : {}),
          }
        }
        if (b.kind === 'table') {
          return {
            kind: 'table',
            id: b.id,
            title: b.title,
            columns: b.columns,
            ...(!compact ? { rows: b.rows.slice(0, 6).map((r) => r.cells.map((c) => c.slice(0, 60))) } : {}),
          }
        }
        if (b.kind === 'derivation') {
          return {
            kind: 'derivation',
            id: b.id,
            title: b.title,
            lines: b.lines.slice(0, compact ? 4 : 8).map((l) => l.expr.slice(0, 120)),
          }
        }
        if (b.kind === 'explain') {
          // Only the step the learner is on: what they are reading now, not the whole script.
          const at = Math.min(bw?.explained?.[key] ?? 0, b.steps.length - 1)
          const step = b.steps[at]!
          return {
            kind: 'explain',
            id: b.id,
            title: b.title,
            step: at + 1,
            of: b.steps.length,
            say: step.say.slice(0, compact ? 300 : 800),
            ...(step.ask ? { ask: step.ask.prompt.slice(0, 200), tapped: bw?.taps?.[`${key}:${at}`] } : {}),
          }
        }
        if (b.kind === 'phase-line') {
          const drawn = checks.phaseLineDrawn?.(b)
          return {
            kind: 'phase-line',
            id: b.id,
            equation: b.equation.slice(0, 200),
            points: b.points,
            ...(drawn === false ? { notDrawn: 'Its points do not match f, so the learner sees no phase line. Redraw it.' } : {}),
          }
        }
        if (b.kind === 'classify') {
          return {
            kind: 'classify',
            id: b.id,
            prompt: b.prompt.slice(0, 300),
            categories: b.categories,
            ...(!compact ? { items: b.items.map((it) => it.text.slice(0, 100)) } : {}),
            status: bw?.completed?.[key] ?? 'in_progress',
          }
        }
        if (b.kind === 'spot-error') {
          return {
            kind: 'spot-error',
            id: b.id,
            prompt: b.prompt.slice(0, 300),
            lines: b.lines.map((l) => l.expr.slice(0, 120)),
            status: bw?.completed?.[key] ?? 'in_progress',
          }
        }
        if (b.kind === 'predict') {
          return {
            kind: 'predict',
            id: b.id,
            prompt: b.prompt.slice(0, 300),
            choices: b.choices,
            picked: bw?.predictions?.[key],
            status: bw?.completed?.[key] ?? 'in_progress',
          }
        }
        if (b.kind === 'checkpoint') {
          const vIdx = bw?.variantIndex?.[key] ?? 0
          const variant = vIdx > 0 ? b.variants?.[vIdx - 1] : undefined
          const activePrompt = variant?.prompt ?? b.prompt
          const activeWhy = variant?.why ?? b.why
          const revealed = bw?.completed?.[key] === 'revealed'
          return {
            kind: 'checkpoint',
            id: b.id,
            ...(vIdx > 0 ? { variant: vIdx } : {}),
            prompt: activePrompt.slice(0, 500),
            status: bw?.completed?.[key] ?? 'in_progress',
            hintsUsed: bw?.hints?.[key] ?? 0,
            misses: bw?.misses?.[key]?.count ?? 0,
            lastSlip: bw?.misses?.[key]?.lastKind,
            ...(revealed ? { revealedExplanation: activeWhy.slice(0, 400) } : {}),
          }
        }
        if (compact) {
          return { kind: b.kind, ...('label' in b ? { label: b.label } : {}) }
        }
        return b
      })
    const makeFocus = (compact: boolean) => ({
      kind: 'beat' as const,
      title,
      archetype: tool.archetype,
      stage: stageIdx + 1,
      totalStages: tool.stages.length,
      stageLabel: stage.label,
      stageId: stage.id,
      ...(tool.control ? { control: tool.control, value: work.value ?? tool.control.start } : {}),
      blocks: summarizeBlocks(compact),
      ...(bw?.completed ? { beatProgress: bw.completed } : {}),
    })
    const full = makeFocus(false)
    if (JSON.stringify(full).length <= 8000) return full
    const compact = makeFocus(true)
    if (JSON.stringify(compact).length <= 8000) return compact
    return {
      kind: 'beat' as const,
      title,
      archetype: tool.archetype,
      stage: stageIdx + 1,
      totalStages: tool.stages.length,
      stageLabel: stage.label,
      stageId: stage.id,
    }
  }
  if (kind === 'diagram') return { ...tool, selectedNode: work.node }
  return tool
}
