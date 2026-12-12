import { z } from 'zod'

const number = z.number().min(-10000).max(10000)
const label = z.string().trim().min(1).max(120)
const text = z.string().trim().min(1).max(1200)
export const answerCheck = z.union([
  z.strictObject({
    value: z.number(),
    tolerance: z.number().min(0).max(100).optional(),
    hint: label.optional(),
  }),
  z.strictObject({ rate: number, variable: z.enum(['t', 'x']), hint: label.optional() }),
])

// Short postfix expressions: no source strings, variable lookup, recursion or loops.
const formula = z
  .array(z.union([number, z.enum(['t', 'x', '+', '-', '*', '/', 'sin', 'cos', 'sqrt', 'abs', 'exp'])]))
  .min(1)
  .max(32)
  .refine((tokens) => {
    let depth = 0
    for (const token of tokens) {
      if (typeof token === 'number' || token === 't' || token === 'x') depth++
      else if (['+', '-', '*', '/'].includes(token)) depth--
      if (depth < 1) return false
    }
    return depth === 1
  })
const scalar = formula.refine((tokens) => !tokens.includes('x'))
const bounds = z.tuple([number, number]).refine(([lo, hi]) => hi - lo >= 0.0001)
const block = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('note'), text }),
  z.strictObject({ kind: z.literal('value'), label, formula: scalar }),
  z.strictObject({ kind: z.literal('pulse'), area: z.number().positive().max(100) }),
  z.strictObject({
    kind: z.literal('curve'),
    label,
    x: bounds,
    y: bounds,
    formula,
    probe: z.boolean().optional(),
  }),
  z.strictObject({
    kind: z.literal('bars'),
    items: z
      .array(z.strictObject({ label, formula: scalar }))
      .min(2)
      .max(6),
  }),
])
export const canvas = z
  .strictObject({
    kind: z.literal('canvas'),
    version: z.literal(1),
    title: z.string().trim().min(1).max(300),
    control: z.strictObject({
      label,
      min: number,
      max: number,
      start: number,
      step: z.number().min(0.0001).max(10000),
    }),
    blocks: z.array(block).min(1).max(7),
    question: z.strictObject({ ask: text, why: text, check: answerCheck.optional() }).optional(),
  })
  .refine(({ control: c, blocks }) => {
    const aligned = (n: number) => Math.abs(n - Math.round(n)) < 1e-7
    return (
      c.min < c.max &&
      c.start >= c.min &&
      c.start <= c.max &&
      (c.max - c.min) / c.step <= 10000 &&
      aligned((c.max - c.min) / c.step) &&
      aligned((c.start - c.min) / c.step) &&
      blocks.some((b) => b.kind === 'pulse' || b.kind === 'curve' || b.kind === 'bars') &&
      blocks.every((b) =>
        b.kind === 'pulse'
          ? c.min > 0 && c.max / c.min <= 100
          : b.kind !== 'curve' || !b.probe || (c.min >= b.x[0] && c.max <= b.x[1]),
      ) &&
      JSON.stringify(blocks).length <= 6500
    )
  })
export type Canvas = z.infer<typeof canvas>
export type Formula = z.infer<typeof formula>
