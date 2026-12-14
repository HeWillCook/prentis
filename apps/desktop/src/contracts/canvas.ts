import { z } from 'zod'

const number = z.number().min(-10000).max(10000)
const label = z.string().trim().min(1).max(120)
const text = z.string().trim().min(1).max(1200)
const mathExpr = z.string().trim().min(1).max(400)

export const symbolicTrap = z.strictObject({
  expr: mathExpr,
  cue: z.string().trim().min(1).max(300),
})
export type SymbolicTrapContract = z.infer<typeof symbolicTrap>

export const propertyCheck = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('orthogonal'),
    vector: z.array(number).min(2).max(6),
    hint: label.optional(),
  }),
  z.strictObject({
    kind: z.literal('ode2'),
    a: number,
    b: number,
    c: number,
    rhs: mathExpr.optional(),
    variable: z.enum(['t', 'x']).optional(),
    nontrivial: z.boolean().optional(),
    hint: label.optional(),
  }),
  z.strictObject({
    kind: z.literal('derivativeAt'),
    variable: z.enum(['x', 't']),
    at: number,
    value: number,
    tolerance: z.number().min(0).max(10).optional(),
    hint: label.optional(),
  }),
])
export type PropertyCheck = z.infer<typeof propertyCheck>

export const answerCheck = z.union([
  z.strictObject({
    value: z.number(),
    tolerance: z.number().min(0).max(100).optional(),
    hint: label.optional(),
  }),
  z.strictObject({ rate: number, variable: z.enum(['t', 'x']), hint: label.optional() }),
  z.strictObject({
    expr: mathExpr,
    form: z.enum(['factored', 'expanded']).optional(),
    traps: z.array(symbolicTrap).max(6).optional(),
    tolerance: z.number().min(0).max(100).optional(),
    hint: label.optional(),
  }),
  z.strictObject({
    property: propertyCheck,
    hint: label.optional(),
  }),
])

// Short postfix expressions: no source strings, variable lookup, recursion or loops.
export const formula = z
  .array(z.union([number, z.enum(['t', 'x', '+', '-', '*', '/', '^', 'sin', 'cos', 'sqrt', 'abs', 'exp', 'ln'])]))
  .min(1)
  .max(48)
  .refine((tokens) => {
    let depth = 0
    for (const token of tokens) {
      if (typeof token === 'number' || token === 't' || token === 'x') depth++
      else if (['+', '-', '*', '/', '^'].includes(token)) depth--
      if (depth < 1) return false
    }
    return depth === 1
  })
export const scalar = formula.refine((tokens) => !tokens.includes('x'))
const bounds = z.tuple([number, number]).refine(([lo, hi]) => hi - lo >= 0.0001)
export const sliderControl = z.strictObject({
  label,
  min: number,
  max: number,
  start: number,
  step: z.number().min(0.0001).max(10000),
})
// A drawing is a bounded set of native marks on a 480 × 260 sheet.
// Coordinates are scalar expressions in the single shared control.
const coordinate = z.union([number,scalar])
const mark = {
  x: coordinate, y: coordinate, label: label.optional(),
  color: z.enum(['mint','gold','clay','violet','ink','sky']).optional(),
}
const line = { ...mark, toX:coordinate, toY:coordinate }
const sketch = z.strictObject({
  kind:z.literal('sketch'),label,
  marks:z.array(z.discriminatedUnion('kind',[
    z.strictObject({...mark,kind:z.literal('dot'),radius:coordinate.optional()}),
    z.strictObject({...mark,kind:z.literal('ring'),radius:coordinate}),
    z.strictObject({...mark,kind:z.literal('box'),width:coordinate,height:coordinate}),
    z.strictObject({...line,kind:z.literal('line')}),
    z.strictObject({...line,kind:z.literal('arrow')}),
    z.strictObject({...line,kind:z.literal('quad'),cx:coordinate,cy:coordinate}),
    z.strictObject({...mark,kind:z.literal('text'),label}),
  ])).min(1).max(48),
})
const stop=z.strictObject({at:number,cue:label,target:z.int().positive().max(7).optional(),mark:z.int().positive().max(48).optional(),notice:z.string().trim().min(1).max(240).optional()})
// Parametrized statistics figure: the teacher supplies numbers and formulas in t; the app
// draws axes, normal curves, shaded normal areas, critical lines, intervals and readouts.
const pigment = z.enum(['mint','gold','clay','violet','ink','sky'])
const statsCurve = z.strictObject({
  label, mean: coordinate, sd: coordinate, color: pigment.optional(),
}).refine((c) => typeof c.sd !== 'number' || c.sd > 0)
const statsLine = z.strictObject({ label, at: coordinate, color: pigment.optional() })
const statsShade = z.strictObject({
  curve: z.int().min(0).max(2), from: coordinate.nullable(), to: coordinate.nullable(), label, color: pigment.optional(),
}).refine((s) => typeof s.from !== 'number' || typeof s.to !== 'number' || s.from < s.to)
const statsInterval = z.strictObject({
  label, center: coordinate, half: coordinate, color: pigment.optional(),
}).refine((i) => typeof i.half !== 'number' || i.half >= 0)
// `shades` indices are distinct and must name shades on one curve; the app sums the union
// of their intervals, and a list spanning different curves has no single area (renders "—").
const statsReadout = z.strictObject({
  label,
  of: z.union([
    z.strictObject({ shade: z.int().min(0).max(3) }),
    z.strictObject({
      shades: z.array(z.int().min(0).max(3)).min(1).max(4).refine((list) => new Set(list).size === list.length),
    }),
    z.strictObject({ complement: z.int().min(0).max(3) }),
    z.strictObject({ formula: scalar }),
  ]),
  format: z.enum(['percent','number']).optional(),
  color: pigment.optional(),
})
const stats = z.strictObject({
  kind: z.literal('stats'),
  label,
  x: z.strictObject({ label: label.optional(), min: number, max: number }).refine((b) => b.min < b.max).optional(),
  curves: z.array(statsCurve).max(3).optional(),
  lines: z.array(statsLine).max(4).optional(),
  shade: z.array(statsShade).max(4).optional(),
  intervals: z.array(statsInterval).max(4).optional(),
  readouts: z.array(statsReadout).max(4).optional(),
}).refine((b) => {
  const curves = b.curves ?? []
  const shades = b.shade ?? []
  if (!(curves.length || b.lines?.length || shades.length || b.intervals?.length)) return false
  if (!shades.every((s) => s.curve < curves.length)) return false
  return (b.readouts ?? []).every((r) => {
    if ('shade' in r.of) return r.of.shade < shades.length
    if ('complement' in r.of) return r.of.complement < shades.length
    if ('shades' in r.of) return r.of.shades.every((i) => i < shades.length)
    return true
  })
})
export const canvasBlock = z.discriminatedUnion('kind', [
  sketch,
  stats,
  z.strictObject({ kind: z.literal('note'), text }),
  z.strictObject({ kind: z.literal('value'), label, formula: scalar }),
  z.strictObject({ kind: z.literal('pulse'), area: z.number().positive().max(100) }),
  z.strictObject({
    kind: z.literal('curve'),
    label,
    x: bounds,
    y: bounds,
    formula,
    compare: z.strictObject({ label, formula }).optional(),
    probe: z.boolean().optional(),
  }),
  z.strictObject({
    kind: z.literal('bars'),
    items: z
      .array(z.strictObject({ label, formula: scalar }))
      .min(2)
      .max(6),
  }),
  z.strictObject({
    kind: z.literal('field'),
    label,
    a: coordinate,
    b: coordinate,
    c: coordinate,
    d: coordinate,
    x: bounds.optional(),
    y: bounds.optional(),
    start: z.tuple([coordinate, coordinate]).optional(),
  }),
])
export type CanvasBlock = z.infer<typeof canvasBlock>
export const canvas = z
  .strictObject({
    kind: z.literal('canvas'),
    version: z.literal(1),
    title: z.string().trim().min(1).max(300),
    control: sliderControl,
    stops:z.array(stop).min(1).max(5).optional(),
    blocks: z.array(canvasBlock).min(1).max(7),
    question: z.strictObject({ ask: text, why: text, check: answerCheck.optional() }).optional(),
  })
  .refine(({ control: c, blocks, stops }) => {
    const aligned = (n: number) => Math.abs(n - Math.round(n)) < 1e-7
    return (
      c.min < c.max &&
      c.start >= c.min &&
      c.start <= c.max &&
      (c.max - c.min) / c.step <= 10000 &&
      aligned((c.max - c.min) / c.step) &&
      aligned((c.start - c.min) / c.step) &&
      (!stops || (new Set(stops.map(s=>s.at)).size===stops.length &&
       stops.every(s=>{
         const block=s.target?blocks[s.target-1]:undefined
         return s.at>=c.min && s.at<=c.max && aligned((s.at-c.min)/c.step) && (!s.target||!!block)&&
         (!s.mark||block?.kind==='sketch'&&s.mark<=block.marks.length)
       }))) &&
      blocks.some((b) => b.kind === 'sketch' || b.kind === 'pulse' || b.kind === 'curve' || b.kind === 'bars' || b.kind === 'field' || b.kind === 'stats') &&
      blocks.every((b) =>
        b.kind === 'pulse'
          ? c.min > 0 && c.max / c.min <= 100
          : b.kind !== 'curve' || !b.probe || (c.min >= b.x[0] && c.max <= b.x[1]),
      ) &&
      JSON.stringify(blocks).length <= 16000 && (!stops||JSON.stringify({blocks,stops}).length<=18000)
    )
  })
export type Canvas = z.infer<typeof canvas>
export type Formula = z.infer<typeof formula>
