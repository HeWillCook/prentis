import { z } from 'zod'
import { id } from './activity'
import { slipClass } from './memory'
import { answerCheck, canvasBlock, scalar, sliderControl, symbolicTrap } from './canvas'

const shortLabel = z.string().trim().min(1).max(160)
const title = z.string().trim().min(1).max(300)
const prose = z.string().trim().min(1).max(2000)
const mathExpr = z.string().trim().min(1).max(400)
const pigment = z.enum(['mint', 'gold', 'clay', 'violet', 'ink', 'sky'])

export const beatArchetype = z.enum(['intuition', 'fluency', 'diagnosis', 'repair', 'synthesis'])
export type BeatArchetype = z.infer<typeof beatArchetype>

const formulaPart = z.strictObject({
  symbol: z.string().trim().min(1).max(80),
  label: shortLabel,
  role: z.string().trim().min(1).max(400),
  color: pigment.optional(),
  note: z.string().trim().min(1).max(400).optional(),
})

export const formulaBlock = z.strictObject({
  kind: z.literal('formula'),
  id: id.optional(),
  title: title.optional(),
  latex: z.string().trim().min(1).max(600),
  caption: z.string().trim().min(1).max(400).optional(),
  parts: z.array(formulaPart).min(1).max(8).optional(),
  readout: z.strictObject({ label: shortLabel, formula: scalar }).optional(),
})

const tableRow = z.strictObject({
  cells: z.array(z.string().trim().max(240)).min(2).max(6),
  activeWhen: z
    .strictObject({
      formula: scalar,
      min: z.number().min(-1e6).max(1e6).optional(),
      max: z.number().min(-1e6).max(1e6).optional(),
    })
    .optional(),
})

export const tableBlock = z
  .strictObject({
    kind: z.literal('table'),
    id: id.optional(),
    title: title.optional(),
    columns: z.array(shortLabel).min(2).max(6),
    rows: z.array(tableRow).min(1).max(12),
  })
  .refine((t) => t.rows.every((r) => r.cells.length === t.columns.length))

export const derivationBlock = z.strictObject({
  kind: z.literal('derivation'),
  id: id.optional(),
  title: title.optional(),
  lines: z
    .array(
      z.strictObject({
        expr: z.string().trim().min(1).max(600),
        rule: shortLabel,
        why: z.string().trim().min(1).max(600).optional(),
      }),
    )
    .min(1)
    .max(10),
})

export const classifyBlock = z
  .strictObject({
    kind: z.literal('classify'),
    id: id.optional(),
    prompt: prose,
    categories: z.array(shortLabel).min(2).max(6),
    items: z
      .array(
        z.strictObject({
          id,
          text: z.string().trim().min(1).max(400),
          category: shortLabel,
          cue: z.string().trim().min(1).max(400),
        }),
      )
      .min(1)
      .max(8),
  })
  .refine(
    (b) =>
      new Set(b.categories).size === b.categories.length &&
      new Set(b.items.map((i) => i.id)).size === b.items.length &&
      b.items.every((i) => b.categories.includes(i.category)),
  )

export const spotErrorBlock = z
  .strictObject({
    kind: z.literal('spot-error'),
    id: id.optional(),
    prompt: prose,
    lines: z
      .array(
        z.strictObject({
          expr: z.string().trim().min(1).max(500),
          label: shortLabel.optional(),
        }),
      )
      .min(2)
      .max(8),
    errorLine: z.int().min(1).max(8),
    explanation: prose,
    cue: z.string().trim().min(1).max(400).optional(),
  })
  .refine((b) => b.errorLine <= b.lines.length)

export const predictBlock = z
  .strictObject({
    kind: z.literal('predict'),
    id: id.optional(),
    prompt: prose,
    choices: z.array(shortLabel).min(2).max(6),
    answer: shortLabel,
    revealAt: z.number().min(-10000).max(10000).optional(),
    why: prose,
  })
  .refine((b) => new Set(b.choices).size === b.choices.length && b.choices.includes(b.answer))

export const beatMilestone = z.strictObject({
  label: shortLabel,
  ask: prose,
  answerExpr: mathExpr.optional(),
  check: answerCheck.optional(),
  why: prose,
  hints: z.array(z.string().trim().min(1).max(500)).min(1).max(3).optional(),
  traps: z.array(symbolicTrap).max(6).optional(),
})
export type BeatMilestone = z.infer<typeof beatMilestone>

const beatWalkthrough = z.strictObject({
  title,
  steps: z
    .array(
      z.strictObject({
        how: z.string().trim().min(1).max(900),
        why: z.string().trim().min(1).max(900),
      }),
    )
    .min(1)
    .max(6),
})

export const beatVariant = z.strictObject({
  prompt: prose,
  answerExpr: mathExpr,
  why: prose,
  hints: z.array(z.string().trim().min(1).max(500)).min(1).max(3).optional(),
  traps: z.array(symbolicTrap).max(6).optional(),
  milestones: z.array(beatMilestone).min(1).max(6).optional(),
})
export type BeatVariant = z.infer<typeof beatVariant>

export const checkpointBlock = z.strictObject({
  kind: z.literal('checkpoint'),
  id: id.optional(),
  prompt: prose,
  answerExpr: mathExpr.optional(),
  check: answerCheck.optional(),
  form: z.enum(['factored', 'expanded']).optional(),
  hints: z.array(z.string().trim().min(1).max(500)).min(1).max(3).optional(),
  traps: z.array(symbolicTrap).max(6).optional(),
  milestones: z.array(beatMilestone).min(1).max(6).optional(),
  why: prose,
  walkthrough: beatWalkthrough.optional(),
  variants: z.array(beatVariant).min(1).max(6).optional(),
})
export type CheckpointBlock = z.infer<typeof checkpointBlock>

// A guided explanation: one idea at a time, each a few sentences of real explanation, optionally
// moving the shared slider, spotlighting a block in the same stage, and asking a quick tap question
// before the next idea. Taps are a check on understanding, never evidence.
export const explainBlock = z.strictObject({
  kind: z.literal('explain'),
  id: id.optional(),
  title: title.optional(),
  steps: z
    .array(
      z.strictObject({
        say: z.string().trim().min(1).max(2000),
        at: z.number().min(-10000).max(10000).optional(),
        target: z.int().min(1).max(10).optional(),
        ask: z
          .strictObject({
            prompt: z.string().trim().min(1).max(400),
            choices: z.array(shortLabel).min(2).max(4),
            answer: shortLabel,
            why: z.string().trim().min(1).max(600),
          })
          .refine((a) => a.choices.includes(a.answer))
          .optional(),
      }),
    )
    .min(1)
    .max(10),
})

// The phase line for an autonomous equation y' = f(y). The teacher names f and its
// equilibria; the app checks them and draws the arrows itself (teaching-tools/phaseLine).
export const phaseLineBlock = z.strictObject({
  kind: z.literal('phase-line'),
  id: id.optional(),
  title: title.optional(),
  equation: z.string().trim().min(1).max(300),
  f: z.string().trim().min(1).max(300),
  variable: z.string().trim().regex(/^[a-zA-Z]$/).optional(),
  points: z.array(z.number().min(-1e4).max(1e4)).max(6),
  caption: z.string().trim().min(1).max(600).optional(),
})

export const beatBlock = z.union([
  canvasBlock,
  formulaBlock,
  tableBlock,
  derivationBlock,
  classifyBlock,
  spotErrorBlock,
  predictBlock,
  checkpointBlock,
  phaseLineBlock,
  explainBlock,
])
export type BeatBlock = z.infer<typeof beatBlock>

export const beatStage = z.strictObject({
  id,
  label: shortLabel,
  blocks: z.array(beatBlock).min(1).max(10),
})
export type BeatStage = z.infer<typeof beatStage>

export const beat = z
  .strictObject({
    kind: z.literal('beat'),
    version: z.literal(1),
    title,
    archetype: beatArchetype,
    control: sliderControl.optional(),
    stages: z.array(beatStage).min(1).max(8),
  })
  .refine(({ control: c, stages }) => {
    if (new Set(stages.map((s) => s.id)).size !== stages.length) return false
    for (const s of stages) {
      const ids = s.blocks.map((b) => ('id' in b ? b.id : undefined)).filter((x): x is string => !!x)
      if (new Set(ids).size !== ids.length) return false
    }
    const allBlocks = stages.flatMap((s) => s.blocks)
    // Anti-slop: a Beat must contain at least one non-note block.
    if (!allBlocks.some((b) => b.kind !== 'note')) return false
    // Pulse divides by control value; require a positive control when pulse is used.
    if (allBlocks.some((b) => b.kind === 'pulse') && !c) return false
    if (c) {
      const aligned = (n: number) => Math.abs(n - Math.round(n)) < 1e-7
      if (
        !(
          c.min < c.max &&
          c.start >= c.min &&
          c.start <= c.max &&
          (c.max - c.min) / c.step <= 10000 &&
          aligned((c.max - c.min) / c.step) &&
          aligned((c.start - c.min) / c.step)
        )
      ) {
        return false
      }
      for (const b of allBlocks) {
        if (b.kind === 'pulse' && !(c.min > 0 && c.max / c.min <= 100)) return false
        if (b.kind === 'curve' && b.probe && !(c.min >= b.x[0] && c.max <= b.x[1])) return false
      }
    }
    return JSON.stringify(stages).length <= 48000
  })
export type Beat = z.infer<typeof beat>

export const beatWork = z.strictObject({
  stage: z.int().min(0).max(7),
  // The furthest stage the learner has opened, so a read-through stage stays done after going back.
  reached: z.int().min(0).max(7).optional(),
  completed: z.record(z.string().max(64), z.enum(['clean', 'assisted', 'revealed'])).optional(),
  inputs: z.record(z.string().max(64), z.string().max(2000)).optional(),
  hints: z.record(z.string().max(64), z.int().min(0).max(3)).optional(),
  misses: z
    .record(
      z.string().max(64),
      z.strictObject({
        count: z.int().min(0).max(50),
        unrecognized: z.int().min(0).max(50).optional(),
        lastKind: z.string().max(32).optional(),
        lastMessage: z.string().max(400).optional(),
        slip: slipClass.optional(),
      }),
    )
    .optional(),
  milestonesOpen: z.record(z.string().max(64), z.boolean()).optional(),
  milestoneRevealed: z.record(z.string().max(64), z.boolean()).optional(),
  walkthroughOpen: z.record(z.string().max(64), z.int().min(0).max(5)).optional(),
  walkthroughSeen: z.record(z.string().max(64), z.boolean()).optional(),
  classifications: z.record(z.string().max(64), z.record(z.string().max(64), z.string().max(160))).optional(),
  predictions: z.record(z.string().max(64), z.string().max(160)).optional(),
  spotted: z.record(z.string().max(64), z.int().min(1).max(8)).optional(),
  variantIndex: z.record(z.string().max(64), z.int().min(0).max(6)).optional(),
  // How far through each guided explanation the learner is, and the tap they chose at a step.
  explained: z.record(z.string().max(64), z.int().min(0).max(8)).optional(),
  taps: z.record(z.string().max(64), z.string().max(160)).optional(),
  // When the learner last changed this work, in ms since the epoch. Absent on older work,
  // which reads as the oldest Beat when Today picks one to continue.
  touchedAt: z.int().min(0).optional(),
})
export type BeatWork = z.infer<typeof beatWork>
