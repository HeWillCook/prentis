import { expect, test } from 'vitest'
import { fullPrompt, promptSections } from './prompt'

const bytes = (text: string) => new TextEncoder().encode(text).length
const join = (list: typeof promptSections) => list.map((section) => section.text).join('')
const corePrompt = join(promptSections.filter((section) => section.pack === 'core'))

test('the whole prompt is today’s 29,694 bytes and no single pack grows it', () => {
  // Captured from lesson.txt before it was split into source sections; raised once,
  // deliberately, when the teacher gained the bankCandidates proposal instruction.
  expect(bytes(fullPrompt)).toBe(29694)
  const packs = [...new Set(promptSections.map((section) => section.pack))]
  for (const pack of packs.filter((pack) => pack !== 'core')) {
    expect(bytes(corePrompt + join(promptSections.filter((section) => section.pack === pack)))).toBeLessThanOrEqual(29700)
  }
})

test('core only names block kinds whose shapes it defines', () => {
  // A pack's own sections name kinds with that pack's vocabulary. Core must
  // never name one of them and leave its shape to a section the subject lacks.
  for (const kind of ['plot', 'ode', 'phase-line']) {
    const named = new RegExp(`(^|[^a-z0-9])${kind}([^a-z0-9]|$)`, 'i').test(corePrompt)
    if (named) expect(corePrompt).toContain(`{"kind":"${kind}"`)
    // The math & statistics sections still carry the shape for a subject with that pack.
    expect(fullPrompt).toContain(`{"kind":"${kind}"`)
  }
})
