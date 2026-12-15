import { expect, test } from 'vitest'
import {
  addChatMessage as addChatMessageResult,
  chatAbout,
  chatFocus,
  createWalkthroughModule,
  describeModuleFocus,
  addModule,
  hasLearnerState,
  holdBackText,
  revealChatSpoiler as revealChatSpoilerResult,
  saveModule,
  openSaved,
  newSubject,
  ensureWorkspace,
} from '../src/app'
import { activity, blankWork, type ChatMessage, type Subject } from '../src/contracts'

const addChatMessage = (data: Subject, moduleId: string, message: ChatMessage) =>
  addChatMessageResult(data, moduleId, message).data
const revealChatSpoiler = (data: Subject, moduleId: string, index: number) =>
  revealChatSpoilerResult(data, moduleId, index).data

const walk = { title: 'Why it works', steps: [{ how: 'Multiply by the factor.', why: 'It makes one derivative.' }] }

test('an Ask prefix becomes a short label, never text in the learner message', () => {
  expect(chatAbout('About term $c$ (Damping): ')).toBe('term $c$ (Damping)')
  expect(chatAbout('About “Why it works” (part 2): ')).toBe('Why it works (part 2)')
  expect(chatAbout('  ')).toBeUndefined()
})

test('chat messages stay on the module and travel with its saved item', () => {
  let data = addModule(newSubject('s', 'ODE'), createWalkthroughModule('w1', walk, 1, [], 'agent'))
  data = addChatMessage(data, 'w1', { from: 'learner', text: 'Why multiply?', at: 2 })
  const saved = saveModule(data, 'w1', 3)
  if (saved.status !== 'saved') throw new Error(saved.status)
  data = addChatMessage(saved.data, 'w1', { from: 'teacher', text: 'So the left side is one derivative.', at: 4 })
  expect(ensureWorkspace(data).modules[0]!.chat).toHaveLength(2)
  expect(data.saved![0]!.chat).toHaveLength(2)
  const opened = openSaved({ ...data, workspace: { ...ensureWorkspace(data), modules: [] } }, saved.item.id, 5)!
  expect(ensureWorkspace(opened.data).modules.find((m) => m.id === opened.moduleId)!.chat).toHaveLength(2)
})

test('the chat context carries recent messages and the pointed part, within the host limit', () => {
  let data = addModule(newSubject('s', 'ODE'), createWalkthroughModule('w1', walk, 1, [], 'agent'))
  for (let i = 0; i < 30; i++) data = addChatMessage(data, 'w1', { from: i % 2 ? 'teacher' : 'learner', text: 'x'.repeat(1400), at: i })
  const mod = ensureWorkspace(data).modules[0]!
  const focus = JSON.parse(chatFocus({ moduleId: 'w1', title: 'Why it works' }, mod, 'part 1'))
  expect(focus.about).toBe('part 1')
  expect(focus.chat.length).toBeGreaterThan(0)
  expect(focus.chat.length).toBeLessThanOrEqual(10)
  expect(chatFocus({ moduleId: 'w1' }, mod).length).toBeLessThanOrEqual(12000)
})

test('a chat reply beside an unfinished question holds back its answer, even mid-stream', () => {
  const tool = activity.parse({ kind: 'steps', title: 'Root', steps: [{ ask: 'Find $\\sqrt{12}$.', why: 'Root.', check: { value: 3.4641, tolerance: 0.002 } }] })
  const board = { tool, work: blankWork }
  const done = holdBackText('It comes out to about 3.46 here.', board)
  expect(done.text).toBe('It comes out to about ▢ here.')
  expect(done.spoiler).toContain('3.46')
  expect(holdBackText('It comes out to about 3.4', board, true).text).toBe('It comes out to about ')
})

test('held walkthrough steps stay out of focus, chat counts as learner state, and spoiler reveals mirror to saved items', () => {
  const heldWalk = { title: 'Secret steps', steps: [{ how: 'Answer is 3.4641.', why: 'Square root of 12.', held: true as const }] }
  let data = addModule(newSubject('s', 'ODE'), createWalkthroughModule('w-held', heldWalk, 1, [], 'agent'))
  const focus = describeModuleFocus(ensureWorkspace(data).modules[0]!, data)
  expect(JSON.stringify(focus)).not.toContain('3.4641')
  expect(focus.walkthrough).toMatchObject({ held: true })

  data = addChatMessage(data, 'w-held', { from: 'teacher', text: 'Near ▢.', spoiler: 'Near 3.46.', at: 2 })
  expect(hasLearnerState(ensureWorkspace(data).modules[0]!)).toBe(true)
  const saved = saveModule(data, 'w-held', 3)
  if (saved.status !== 'saved') throw new Error(saved.status)
  data = revealChatSpoiler(saved.data, 'w-held', 0)
  expect(ensureWorkspace(data).modules[0]!.chat![0]!.text).toBe('Near 3.46.')
  expect(data.saved![0]!.chat![0]!.text).toBe('Near 3.46.')
  expect(data.saved![0]!.chat![0]!.spoiler).toBeUndefined()
})
