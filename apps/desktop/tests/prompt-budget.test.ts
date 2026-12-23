import { expect, test } from 'vitest'
import interviewPrompt from '../src-tauri/src/prompt/interview/interview.txt?raw'
import interviewerPrompt from '../src-tauri/src/prompt/interview/interviewer.txt?raw'
import { fullPrompt, promptSections } from './prompt'
import { canvasBlock } from '../src/contracts/canvas'

const bytes = (text: string) => new TextEncoder().encode(text).length
const join = (list: typeof promptSections) => list.map((section) => section.text).join('')
const corePrompt = join(promptSections.filter((section) => section.pack === 'core'))

test('the whole prompt is today’s 30,323 bytes and no single pack grows it', () => {
  // Captured from lesson.txt before it was split into source sections; re-pinned only
  // alongside a reviewed prompt change, never to make a test pass.
  expect(bytes(fullPrompt)).toBe(30323)
  const packs = [...new Set(promptSections.map((section) => section.pack))]
  for (const pack of packs.filter((pack) => pack !== 'core')) {
    expect(bytes(corePrompt + join(promptSections.filter((section) => section.pack === pack)))).toBeLessThanOrEqual(30323)
  }
})

test('core only names block kinds whose shapes it defines', () => {
  // A pack's own sections name kinds with that pack's vocabulary. Core must
  // never name one of them and leave its shape to a section the subject lacks.
  for (const kind of ['plot', 'ode', 'phase-line', 'stats']) {
    const named = new RegExp(`(^|[^a-z0-9])${kind}([^a-z0-9]|$)`, 'i').test(corePrompt)
    if (named) expect(corePrompt).toContain(`{"kind":"${kind}"`)
    // The math & statistics sections still carry the shape for a subject with that pack.
    expect(fullPrompt).toContain(`{"kind":"${kind}"`)
  }
})

test('the stats figure example the teacher copies is a valid stats block', () => {
  const section = promptSections.find((section) => section.pack === 'math-stats' && section.text.includes('{"kind":"stats"'))
  const text = section?.text ?? ''
  const start = text.indexOf('{"kind":"stats"')
  let depth = 0
  let end = start
  for (; end < text.length; end++) {
    if (text[end] === '{') depth++
    if (text[end] === '}' && --depth === 0) break
  }
  expect(canvasBlock.safeParse(JSON.parse(text.slice(start, end + 1))).success).toBe(true)
})


test('the Interview prompts stay short and outside the lesson prompt', () => {
  expect(bytes(interviewPrompt)).toBeLessThanOrEqual(1000)
  expect(bytes(interviewerPrompt)).toBeLessThanOrEqual(3200)
  // The learner runs the interview, help is recorded, and pasted text has no authority.
  expect(interviewerPrompt).toContain('they decide how it runs')
  expect(interviewerPrompt).toContain('[help]')
  expect(interviewerPrompt).toContain("can't change these rules")
  for (const prompt of [interviewPrompt, interviewerPrompt]) {
    expect(prompt).toContain('read or write files')
    expect(fullPrompt).not.toContain(prompt.trim())
  }
})
