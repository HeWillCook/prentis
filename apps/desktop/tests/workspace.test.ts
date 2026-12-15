import { expect, test } from 'vitest'
import {
  deskLayout,
  addModule,
  addModuleNote,
  applyModuleUpdate,
  changeMain,
  closeModule,
  createActivityModule,
  createReferenceModule,
  createWalkthroughModule,
  deleteModule,
  dismissModuleNote,
  ensureBankModule,
  ensureWorkspace,
  localEntry,
  minimizeModule,
  newSubject,
  openDocumentSource,
  openModule,
  resolveDocumentSource,
  restoreModule,
  revealModuleNoteSpoiler,
  setDeskSplit,
  updateModuleDocument,
  updateModulePart,
  updateModuleWork,
} from '../src/app'
import { activity, blankWork, deskSplit, subject, type Subject } from '../src/contracts'

const openIds = (d: Subject) => d.workspace!.modules.filter((m) => m.open && !m.minimized).map((m) => m.id)

const twoStep = activity.parse({
  kind: 'steps',
  title: 'Solve using Laplace transforms',
  steps: [
    { ask: 'Take the Laplace transform of $y\'\' + 4y = 0$.', why: 'Use $\\mathcal{L}\\{y\'\'\\} = s^2 Y - s y(0) - y\'(0)$.' },
    { ask: 'Solve for $Y(s)$.', why: 'Group $Y(s)$ terms and divide by $s^2 + 4$.' },
  ],
})

const laplaceSheet = {
  title: 'Laplace transform table',
  sections: [
    { id: 's1', heading: 'Basic transforms', body: '$\\mathcal{L}\\{1\\} = \\frac{1}{s}$, $\\mathcal{L}\\{e^{at}\\} = \\frac{1}{s-a}$' },
    { id: 's2', heading: 'Derivatives', body: '$\\mathcal{L}\\{y\'\\} = sY - y(0)$' },
  ],
}

function withPdf(): Subject {
  const base = newSubject('diffeq', 'Diff Eq')
  return {
    ...base,
    sources: [
      {
        id: 'pdf1',
        name: 'LaplaceFormulas.pdf',
        disk: { path: 'Uploads/LaplaceFormulas.pdf', size: 42000, stamp: '1000' },
      },
    ],
  }
}

test('advancing a step in one module never closes, hides, or changes any other module', () => {
  let data = withPdf()
  data = addModule(data, createActivityModule('prob-1', twoStep, 10))
  data = addModule(data, createReferenceModule('ref-1', laplaceSheet, 20))
  const opened = openDocumentSource(data, data.sources[0]!, 2, 30)
  data = opened.data

  // Advance prob-1 from step 0 -> step 1 and enter text
  const beforeRef = data.workspace!.modules.find((m) => m.id === 'ref-1')
  const beforeDoc = data.workspace!.modules.find((m) => m.id === opened.moduleId)
  data = updateModuleWork(data, 'prob-1', { ...blankWork, index: 1, input: 's/(s^2+4)' })

  // All three tiles remain open; ref-1 and doc are completely untouched
  expect(openIds(data)).toEqual(['prob-1', 'ref-1', opened.moduleId])
  expect(data.workspace!.modules.find((m) => m.id === 'ref-1')).toEqual(beforeRef)
  expect(data.workspace!.modules.find((m) => m.id === opened.moduleId)).toEqual(beforeDoc)
  const updatedProb = data.workspace!.modules.find((m) => m.id === 'prob-1')
  expect(updatedProb?.kind === 'activity' && updatedProb.work.index).toBe(1)
  expect(subject.safeParse(data).success).toBe(true)
})

test('closing a tile is non-destructive; deleting removes it permanently from history', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createReferenceModule('ref-1', laplaceSheet, 10))
  data = addModule(data, createWalkthroughModule('wt-1', { title: 'Step by step', steps: [{ how: 'Do A', why: 'Because A' }, { how: 'Do B', why: 'Because B' }] }, 20))
  data = updateModulePart(data, 'wt-1', 1)

  // Close wt-1: removed from the desk, but state preserved in modules history
  data = closeModule(data, 'wt-1')
  expect(openIds(data)).toEqual(['ref-1'])
  const closed = data.workspace!.modules.find((m) => m.id === 'wt-1')
  expect(closed?.open).toBe(false)
  expect(closed?.kind === 'walkthrough' && closed.part).toBe(1)

  // Reopen wt-1: back on desk with exact preserved part
  data = openModule(data, 'wt-1')
  expect(openIds(data)).toEqual(['ref-1', 'wt-1'])
  expect(data.workspace!.modules.find((m) => m.id === 'wt-1')?.open).toBe(true)

  // Explicit delete: gone from the desk and history
  data = deleteModule(data, 'wt-1')
  expect(openIds(data)).toEqual(['ref-1'])
  expect(data.workspace!.modules.find((m) => m.id === 'wt-1')).toBeUndefined()
  expect(subject.safeParse(data).success).toBe(true)
})

test('anchored notes and in-place module updates stay scoped to their module with Undo', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createReferenceModule('ref-1', laplaceSheet, 10))
  data = addModule(data, createActivityModule('prob-1', twoStep, 20))

  // Add anchored note to section 2 of ref-1
  data = addModuleNote(data, 'ref-1', {
    id: 'n1',
    question: 'What about second derivatives?',
    text: 'Apply the rule twice for $y\'\'$.',
    spoiler: 'Original full answer with 42.',
    target: 2,
    createdAt: 30,
  })
  expect(data.workspace!.modules.find((m) => m.id === 'prob-1')!.notes).toHaveLength(0)
  expect(data.workspace!.modules.find((m) => m.id === 'ref-1')!.notes).toHaveLength(1)

  // Reveal spoiler and dismiss note on ref-1
  data = revealModuleNoteSpoiler(data, 'ref-1', 'n1').data
  expect(data.workspace!.modules.find((m) => m.id === 'ref-1')!.notes[0]!.text).toBe('Original full answer with 42.')
  data = dismissModuleNote(data, 'ref-1', 'n1')
  expect(data.workspace!.modules.find((m) => m.id === 'ref-1')!.notes[0]!.dismissed).toBe(true)

  // Modify ref-1 in place (append a section) and undo
  const updated = applyModuleUpdate(data, {
    moduleId: 'ref-1',
    appendSections: [{ id: 's3', heading: 'Shifting', body: '$\\mathcal{L}\\{e^{at} f(t)\\} = F(s-a)$' }],
  })
  expect(updated.updated).toBe(true)
  const modAfter = updated.data.workspace!.modules.find((m) => m.id === 'ref-1')
  expect(modAfter?.kind === 'reference' && modAfter.sections).toHaveLength(3)
  expect(openIds(updated.data)).toEqual(['ref-1', 'prob-1'])

  const undone = updated.undo!(updated.data)
  const modUndone = undone.workspace!.modules.find((m) => m.id === 'ref-1')
  expect(modUndone?.kind === 'reference' && modUndone.sections).toHaveLength(2)
  expect(subject.safeParse(updated.data).success).toBe(true)
})

test('document resolution strictly accepts only registered subject sources', () => {
  const data = withPdf()
  expect(resolveDocumentSource(data, { sourceId: 'pdf1' })?.id).toBe('pdf1')
  expect(resolveDocumentSource(data, { file: 'LaplaceFormulas.pdf' })?.id).toBe('pdf1')
  expect(resolveDocumentSource(data, { file: 0 })?.id).toBe('pdf1')
  expect(resolveDocumentSource(data, { file: '/etc/passwd' })).toBeUndefined()
  expect(resolveDocumentSource(data, { sourceId: 'missing' })).toBeUndefined()

  const { data: opened, moduleId } = openDocumentSource(data, data.sources[0]!, 2, 50)
  const zoomed = updateModuleDocument(opened, moduleId, { page: 3, zoom: 1.25 })
  const mod = zoomed.workspace!.modules.find((m) => m.id === moduleId)
  expect(mod?.kind === 'document' && mod.page === 3 && mod.zoom === 1.25).toBe(true)
  expect(subject.safeParse(zoomed).success).toBe(true)

  // A page request is bounded whether the card is new or already on the desk.
  const reopened = openDocumentSource(zoomed, data.sources[0]!, 9999, 60)
  const reopenedMod = reopened.data.workspace!.modules.find((m) => m.id === reopened.moduleId)
  expect(reopenedMod?.kind === 'document' && reopenedMod.page === 2000).toBe(true)
  const first = openDocumentSource(data, data.sources[0]!, 0, 70)
  const firstMod = first.data.workspace!.modules.find((m) => m.id === first.moduleId)
  expect(firstMod?.kind === 'document' && firstMod.page === 1).toBe(true)
})

test('legacy subjects lazily migrate their active board into a valid tiled workspace', () => {
  const legacy = changeMain(newSubject('old', 'Calculus'), {
    entries: [localEntry(twoStep)],
    current: 0,
  })
  const ws = ensureWorkspace(legacy)
  expect(ws.modules).toHaveLength(1)
  expect(ws.modules[0]!.open).toBe(true)
  expect(ws.modules[0]!.kind).toBe('activity')
  expect(ws.modules.filter((m) => m.open).map((m) => m.id)).toEqual([ws.modules[0]!.id])
  expect(subject.safeParse({ ...legacy, workspace: ws }).success).toBe(true)
})

test('parseLesson accepts reference, document, updateModule, and anchor; finishTurn applies them cleanly', async () => {
  const { parseLesson, finishTurn, lessonContext } = await import('../src/app')
  const base = addModule(withPdf(), createActivityModule('prob-1', twoStep, 10))

  // 1. Global request returns a reference sheet + document tile
  const refReply = parseLesson(
    JSON.stringify({
      text: 'Placed the Laplace table and opened your formula PDF.',
      reference: laplaceSheet,
      document: { file: 'LaplaceFormulas.pdf', page: 2 },
    }),
    true,
  )
  expect(refReply.reference?.sections).toHaveLength(2)
  expect(refReply.document?.page).toBe(2)

  const ctxGlobal = lessonContext(base, 1, [])
  const globalShare = { ...ctxGlobal, id: base.id, revision: 1, install: 'local' as const, model: 'gemini-4-neon-medium' as const, refs: [] }
  let seq = 0
  const clk = (now: number) => ({ now, day: '2026-12-12', id: () => `id-${++seq}` })
  const t1 = finishTurn(base, base, refReply, globalShare, clk(100))
  expect(t1.workspaceResult?.spawned).toHaveLength(2)
  expect(openIds(t1.data)).toHaveLength(3)
  // A normal short confirmation does not stamp a dismissible intro banner on the new card or Home,
  // and keeps the reply safely in the first new card's chat so nothing is lost.
  const spawnedMod = t1.data.workspace!.modules.find((m) => m.id === t1.workspaceResult!.spawned[0])
  expect(spawnedMod?.intro).toBeUndefined()
  expect(spawnedMod?.chat?.at(-1)?.text).toBe('Placed the Laplace table and opened your formula PDF.')
  expect(t1.data.workspace!.status).toBeUndefined()

  // 2. Module-scoped question anchors its reply inside that module and updates it in place without changing global status
  const refId = t1.workspaceResult!.spawned[0]!
  const ctxMod = lessonContext(t1.data, 2, [], undefined, refId)
  const modShare = { ...ctxMod, id: t1.data.id, revision: 2, install: 'local' as const, model: 'gemini-4-neon-medium' as const, refs: [] }
  const modReply = parseLesson(
    JSON.stringify({
      text: 'Added the frequency-shifting rule to section 3.',
      anchor: { moduleId: refId, target: 3, label: 'New shifting rule' },
      updateModule: {
        moduleId: refId,
        appendSections: [{ id: 's3', heading: 'Shifting', body: '$\\mathcal{L}\\{e^{at} f(t)\\} = F(s-a)$' }],
      },
    }),
    true,
  )
  const t2 = finishTurn(t1.data, t1.data, modReply, modShare, clk(200))
  expect(t2.workspaceResult?.updatedModuleId).toBe(refId)
  expect(t2.workspaceResult?.anchored?.moduleId).toBe(refId)
  expect(t2.workspaceResult?.anchored?.target).toBe(3)
  // Global status stayed untouched by the module-scoped Q&A
  expect(t2.data.workspace!.status).toBe(t1.data.workspace!.status)
  const refMod = t2.data.workspace!.modules.find((m) => m.id === refId)
  expect(refMod?.kind === 'reference' && refMod.sections).toHaveLength(3)
  expect(refMod?.notes).toHaveLength(1)
  expect(refMod?.notes[0]!.target).toBe(3)
  expect(t2.saved.some((s) => s.kind === 'module' && typeof s.undo === 'function')).toBe(true)

  // 3. Standalone insight promotes onto the workspace as a reference tile instead of hiding in Notebook
  const insightReply = parseLesson(
    JSON.stringify({
      text: 'Added the convolution theorem.',
      insight: { title: 'Convolution theorem', body: '$\\mathcal{L}\\{f * g\\} = F(s)G(s)$' },
    }),
    true,
  )
  const t3 = finishTurn(t2.data, t2.data, insightReply, globalShare, clk(300))
  expect(t3.workspaceResult?.spawned).toHaveLength(1)
  const promoted = t3.data.workspace!.modules.find((m) => m.id === t3.workspaceResult!.spawned[0])
  expect(promoted?.kind).toBe('reference')
  expect(promoted?.open).toBe(true)
  expect(() => subject.parse(t3.data)).not.toThrow()
})

test('minimizing a module tucks it away with its state intact, and restoring puts it back in the same place', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('prob-1', twoStep, 10))
  data = addModule(data, createReferenceModule('ref-1', laplaceSheet, 20))
  data = updateModuleWork(data, 'prob-1', { ...blankWork, index: 1, input: 's/(s^2+4)' })

  // Minimize prob-1: stays open (in active session), marked minimized, keeps its step work
  const savedFrame = data.workspace!.modules.find((m) => m.id === 'prob-1')!.frame
  data = minimizeModule(data, 'prob-1')
  const minProb = data.workspace!.modules.find((m) => m.id === 'prob-1')!
  expect(minProb.open).toBe(true)
  expect(minProb.minimized).toBe(true)
  expect(minProb.kind === 'activity' && minProb.work.index === 1 && minProb.work.input === 's/(s^2+4)').toBe(true)
  // Focus moves to the remaining visible module
  expect(data.workspace!.focused).toBe('ref-1')

  // Restore prob-1: the desk lays out the same way again and focuses it
  data = restoreModule(data, 'prob-1')
  const restored = data.workspace!.modules.find((m) => m.id === 'prob-1')!
  expect(restored.open).toBe(true)
  expect(restored.minimized).toBeUndefined()
  expect(restored.frame).toEqual(savedFrame)
  expect(data.workspace!.focused).toBe('prob-1')
  expect(subject.safeParse(data).success).toBe(true)
})

test('ensuring the Bank module returns the same object when nothing changed', () => {
  const source = createReferenceModule(
    'src',
    laplaceSheet,
    30,
    [{ id: 'r1', page: 0, label: 'Ch 1' }],
    'local',
    'topic-1',
  )
  const created = ensureBankModule(newSubject('s', 'Stats'), 10, source)
  const settled = ensureBankModule(created.data, 20, source)
  const again = ensureBankModule(settled.data, 30)
  expect(again.data).toBe(settled.data)
  expect(settled.data).toBe(created.data)
  expect(again.moduleId).toBe(created.moduleId)
})

test('spawning multiple modules auto-fits them into non-overlapping frames across the viewport', () => {
  const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('m1', twoStep, 1))
  data = addModule(data, createReferenceModule('m2', laplaceSheet, 2))
  data = addModule(data, createReferenceModule('m3', { ...laplaceSheet, title: 'Notes 3' }, 3))
  data = addModule(data, createReferenceModule('m4', { ...laplaceSheet, title: 'Notes 4' }, 4))

  const visible = data.workspace!.modules.filter((m) => m.open && !m.minimized)
  expect(visible).toHaveLength(4)
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      expect(overlap(visible[i]!.frame!, visible[j]!.frame!)).toBe(0)
    }
  }
})

const beatTool = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'Separable IVPs',
  archetype: 'intuition',
  stages: [{ id: 's1', label: 'Read', blocks: [{ kind: 'formula', id: 'f1', title: 'Form', latex: "y' = g(t)h(y)" }] }],
})
const frameOf = (d: Subject, id: string) => d.workspace!.modules.find((m) => m.id === id)!.frame!

test('the desk lays itself out: a lone Beat in the centre, then the Beat on the left and help stacked on the right', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }))
  const alone = frameOf(data, 'beat')
  expect(alone.w).toBeGreaterThanOrEqual(0.74)
  expect(Math.abs(alone.x + alone.w / 2 - 0.5)).toBeLessThan(0.01)

  data = addModule(data, createReferenceModule('r1', laplaceSheet, 2))
  data = addModule(data, createReferenceModule('r2', { ...laplaceSheet, title: 'Two' }, 3))
  data = addModule(data, createReferenceModule('r3', { ...laplaceSheet, title: 'Three' }, 4))
  const beat = frameOf(data, 'beat')
  expect(beat.x).toBeLessThan(0.05)
  expect(beat.w).toBeGreaterThan(0.55)
  expect(beat.w).toBeLessThan(0.65)
  const sides = ['r1', 'r2', 'r3'].map((id) => frameOf(data, id))
  // One column on the right, top to bottom in the order they arrived.
  expect(new Set(sides.map((f) => f.x)).size).toBe(1)
  expect(sides[0]!.x).toBeGreaterThan(beat.x + beat.w)
  expect(sides[0]!.y).toBeLessThan(sides[1]!.y)
  expect(sides[1]!.y).toBeLessThan(sides[2]!.y)
})

test('closing or minimizing any card re-flows the rest so the desk never has gaps', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }))
  data = addModule(data, createReferenceModule('r1', laplaceSheet, 2))
  data = addModule(data, createReferenceModule('r2', { ...laplaceSheet, title: 'Two' }, 3))
  const before = frameOf(data, 'r2')

  data = closeModule(data, 'r1')
  const after = frameOf(data, 'r2')
  expect(after.y).toBeLessThan(before.y)
  expect(after.h).toBeGreaterThan(before.h)

  data = minimizeModule(data, 'r2')
  const centred = frameOf(data, 'beat')
  expect(Math.abs(centred.x + centred.w / 2 - 0.5)).toBeLessThan(0.01)

  // Without a Beat, two cards share the desk and the survivor fills it after a close.
  let plain = addModule(newSubject('p', 'Notes'), createActivityModule('m1', twoStep, 1))
  plain = addModule(plain, createReferenceModule('m2', laplaceSheet, 2))
  expect(frameOf(plain, 'm1').w).toBeLessThan(0.5)
  plain = closeModule(plain, 'm1')
  expect(frameOf(plain, 'm2').w).toBeGreaterThan(0.6)
})

test('a fourth help card closes the oldest one into History instead of shrinking everything', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }))
  for (const [i, id] of ['r1', 'r2', 'r3', 'r4'].entries())
    data = addModule(data, createReferenceModule(id, { ...laplaceSheet, title: 'Sheet ' + id }, 2 + i))
  expect(openIds(data)).toEqual(['beat', 'r2', 'r3', 'r4'])
  expect(data.workspace!.modules.find((m) => m.id === 'r1')!.open).toBe(false)

  // Bringing the closed card back closes the next-oldest, never the one just asked for.
  data = openModule(data, 'r1')
  expect(openIds(data).sort()).toEqual(['beat', 'r1', 'r3', 'r4'])
  expect(data.workspace!.modules.find((m) => m.id === 'r2')!.open).toBe(false)
})

test('old subjects without a split field parse and use the default ~60/38 columns', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }))
  data = addModule(data, createReferenceModule('r1', laplaceSheet, 2))
  expect(data.workspace!.split).toBeUndefined()
  expect(subject.safeParse(data).success).toBe(true)
  expect(frameOf(data, 'beat').w).toBe(0.5771)
  expect(frameOf(data, 'r1').w).toBe(0.3689)
})

test('saved desk proportions persist, survive new cards and are clamped to usable bounds', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }))
  data = addModule(data, createReferenceModule('r1', laplaceSheet, 2))
  data = setDeskSplit(data, { main: 0.52, sides: [1] })
  expect(data.workspace!.split!.main).toBe(0.52)
  expect(frameOf(data, 'beat').w).toBe(0.4919)
  expect(frameOf(data, 'r1').w).toBe(0.4541)

  // A new side card or a Sidecar Detour arrival keeps the learner's split instead of snapping to 60/38.
  data = addModule(data, createReferenceModule('r2', { ...laplaceSheet, title: 'Two' }, 3))
  expect(data.workspace!.split!.main).toBe(0.52)
  expect(frameOf(data, 'beat').w).toBe(0.4919)
  data = addModule(
    data,
    createWalkthroughModule('detour', { title: 'Detour', steps: [{ how: 'Do A', why: 'Because A' }] }, 4, [], 'agent', undefined, undefined, {
      role: 'detour',
      originModuleId: 'beat',
    }),
  )
  expect(frameOf(data, 'beat').w).toBe(0.4919)

  // Closing and reopening a card reuses the stored proportions too.
  data = closeModule(data, 'detour')
  data = openModule(data, 'detour')
  expect(frameOf(data, 'beat').w).toBe(0.4919)

  // Upper and lower bounds clamp rather than letting a column disappear.
  const high = setDeskSplit(data, { main: 0.99 })
  expect(high.workspace!.split!.main).toBe(0.65)
  expect(frameOf(high, 'beat').w).toBe(0.6149)
  const low = setDeskSplit(data, { main: 0.01 })
  expect(low.workspace!.split!.main).toBe(0.35)
  expect(frameOf(low, 'beat').w).toBe(0.3311)
  expect(subject.safeParse(high).success).toBe(true)
  expect(subject.safeParse(low).success).toBe(true)
})

test('an unusable stored split is dropped, and the subject still opens', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }))
  data = addModule(data, createReferenceModule('r1', laplaceSheet, 2))
  const ws = ensureWorkspace(data)
  const withSplit = (split: unknown) => ({ ...data, workspace: { ...ws, split } })

  const split = (value: unknown) => {
    const opened = subject.safeParse(withSplit(value))
    expect(opened.success).toBe(true)
    return opened.data!.workspace!.split
  }
  for (const bad of [
    { main: 1.2 },
    { main: 2, sides: [0, -1, 1e9] },
    { main: Number.POSITIVE_INFINITY },
    { main: Number.NaN },
    { main: 0.5, sides: Array.from({ length: 9 }, () => 0.1) },
    { main: 0.5, extra: 1 },
    'wide',
  ])
    expect(split(bad)).toBeUndefined()
  expect(split({ main: 0, sides: [0, 1] })).toEqual({ main: 0, sides: [0, 1] })
  expect(split({ main: 1, sides: Array.from({ length: 8 }, () => 0.125) })).toBeDefined()
})

test('a split never stores more side shares than it can hold', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }))
  data = addModule(data, createReferenceModule('r0', laplaceSheet, 2))
  const ws = ensureWorkspace(data)
  const card = ws.modules.find((m) => m.id === 'r0')!
  const crowded = {
    ...data,
    workspace: {
      ...ws,
      modules: [
        ...ws.modules.map((m) => ({ ...m, open: true, minimized: false })),
        ...Array.from({ length: 10 }, (_, i) => ({ ...card, id: `extra${i}`, open: true, minimized: false })),
      ],
    },
  }
  expect(deskLayout(crowded.workspace.modules)!.ids).toHaveLength(11)
  const resized = setDeskSplit(crowded, { main: 0.5 })
  expect(resized.workspace!.split!.main).toBe(0.5)
  expect(resized.workspace!.split!.sides!.length).toBeLessThanOrEqual(8)
  expect(deskSplit.parse(resized.workspace!.split)).toEqual(resized.workspace!.split)
})

test('side shares always fill the stack: a stored zero means the minimum, and all zeros mean equal', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }))
  data = addModule(data, createReferenceModule('r1', laplaceSheet, 2))
  data = addModule(data, createReferenceModule('r2', { ...laplaceSheet, title: 'Two' }, 3))
  const modules = ensureWorkspace(data).modules
  const shares = (sides?: number[]) => deskLayout(modules, { sides })!.shares
  expect(shares([0, 1])).toEqual([0.22, 0.78])
  expect(shares([0, 0])).toEqual([0.5, 0.5])
  data = addModule(data, createReferenceModule('r3', { ...laplaceSheet, title: 'Three' }, 4))
  const three = deskLayout(ensureWorkspace(data).modules)!.shares
  expect(three.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 9)
})

test('extreme stored side proportions rebalance so no share falls below the minimum', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }))
  data = addModule(data, createReferenceModule('r1', laplaceSheet, 2))
  data = addModule(data, createReferenceModule('r2', { ...laplaceSheet, title: 'Two' }, 3))
  data = addModule(data, createReferenceModule('r3', { ...laplaceSheet, title: 'Three' }, 4))
  for (const sides of [
    [0.98, 0.01, 0.01],
    [100, 0.0001, 1],
    [0, -1, 1e9],
  ]) {
    const next = setDeskSplit(data, { main: 0.6, sides })
    const shares = next.workspace!.split!.sides!
    expect(shares).toHaveLength(3)
    expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 3)
    for (const share of shares) expect(share).toBeGreaterThanOrEqual(0.22 - 1e-9)
  }
})

test('stacked side proportions persist and each side card keeps a usable minimum height', () => {
  let data = addModule(newSubject('s', 'Diff Eq'), createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }))
  data = addModule(data, createReferenceModule('r1', laplaceSheet, 2))
  data = addModule(data, createReferenceModule('r2', { ...laplaceSheet, title: 'Two' }, 3))
  data = addModule(data, createReferenceModule('r3', { ...laplaceSheet, title: 'Three' }, 4))
  data = setDeskSplit(data, { main: 0.6, sides: [0.5, 0.3, 0.2] })
  const shares = data.workspace!.split!.sides!
  expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 3)
  expect(shares[2]).toBeGreaterThanOrEqual(0.22)
  const frames = ['r1', 'r2', 'r3'].map((id) => frameOf(data, id))
  expect(frames.every((frame) => frame.h >= 0.18)).toBe(true)
  expect(frames[0]!.y + frames[0]!.h).toBeLessThan(frames[1]!.y)
  expect(frames[1]!.y + frames[1]!.h).toBeLessThan(frames[2]!.y)

  // Adding a fourth side closes the oldest card into History but keeps the stored split.
  data = addModule(data, createReferenceModule('r4', { ...laplaceSheet, title: 'Four' }, 5))
  expect(data.workspace!.split!.main).toBe(0.6)
  expect(data.workspace!.split!.sides![0]).toBeCloseTo(shares[0]!, 4)
})
