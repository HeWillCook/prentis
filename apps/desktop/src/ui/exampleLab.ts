import { z } from 'zod'

// Which dev-only example a visual check embeds. Each kind is one Visual*Lab component that
// renders the real feature components with invented data; the mode picks the scenario.
export const exampleLab = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('bank'),
    mode: z.enum([
      'suggested', 'offer', 'remove', 'keep', 'stale', 'working', 'pin', 'focus', 'search',
      'formula', 'legend', 'symbols', 'math', 'recall', 'help',
    ]),
  }),
  z.strictObject({ kind: z.literal('interview'), mode: z.enum(['settings', 'mock', 'story', 'review']) }),
  z.strictObject({ kind: z.literal('sheet'), mode: z.enum(['sheet', 'topic', 'print']) }),
  z.strictObject({ kind: z.literal('access'), mode: z.enum(['all', 'line-focus']) }),
  z.strictObject({
    kind: z.literal('today'),
    mode: z.enum(['full', 'bar', 'options', 'escape', 'line-focus', 'progress', 'ending', 'timing']),
  }),
  z.strictObject({
    kind: z.literal('library'),
    mode: z.enum(['search', 'history', 'bank', 'quick-open', 'continue', 'notes', 'teacher', 'manage']),
  }),
  z.strictObject({ kind: z.literal('shell'), mode: z.enum(['tabs', 'lazy', 'continue']) }),
  z.strictObject({
    kind: z.literal('saving'),
    mode: z.enum(['queue', 'uploads', 'dialog', 'profile', 'corrupt', 'export']),
  }),
  z.strictObject({
    kind: z.literal('desk'),
    mode: z.enum(['drag', 'limits', 'motion', 'keyboard', 'reading', 'quiet']),
  }),
  z.strictObject({
    kind: z.literal('sitting'),
    mode: z.enum([
      'contract', 'takeover', 'questions', 'gates', 'boundary', 'mixed', 'setup', 'review', 'practice',
      'exam-read', 'exam-mark',
    ]),
  }),
  z.strictObject({
    kind: z.literal('study'),
    mode: z.enum([
      'fade', 'reader', 'cards', 'margin',
    ]),
  }),
])
export type ExampleLab = z.infer<typeof exampleLab>
