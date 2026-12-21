import { z } from 'zod'

// A pack is the discipline a subject switches on. It owns prompt vocabulary,
// bank entry types, engines and commands together; phase 0 only uses the prompt
// sections. A subject with no packs keeps the whole prompt, as it always was.
export const packId = z.enum([
  'math-stats',
  'physics-eng',
  'chemistry',
  'life-sci',
  'computing',
  'writing',
  'music',
  'languages',
  'economics',
  'accounting',
  'law',
  'business',
  'interview',
])
export type PackId = z.infer<typeof packId>
export const packLabels: Record<PackId, string> = {
  'math-stats': 'Math & statistics',
  'physics-eng': 'Physics & engineering',
  chemistry: 'Chemistry',
  'life-sci': 'Life sciences & medicine',
  computing: 'Computing',
  writing: 'Writing & humanities',
  music: 'Music',
  languages: 'Languages',
  economics: 'Economics',
  accounting: 'Accounting & finance',
  law: 'Law & government',
  business: 'Business & social science',
  interview: 'Interview',
}
