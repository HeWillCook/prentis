import { expect, test } from 'vitest'
import {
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
  ensureWorkspace,
  insertTile,
  leafIds,
  localEntry,
  newSubject,
  openDocumentSource,
  openModule,
  removeTile,
  resizeSplit,
  resolveDocumentSource,
  revealModuleNoteSpoiler,
  snapTile,
  updateModuleDocument,
  updateModulePart,
  updateModuleWork,
} from '../src/app'
import { activity, blankWork, subject, type Subject } from '../src/contracts'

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

test('split tree auto-tiles, snaps in all 5 zones, resizes with bounds, and collapses on close', () => {
  let tree = insertTile(undefined, 'a')
  expect(leafIds(tree)).toEqual(['a'])

  tree = insertTile(tree, 'b')
  expect(tree).toEqual({ kind: 'split', direction: 'row', ratio: 0.5, first: { kind: 'leaf', moduleId: 'a' }, second: { kind: 'leaf', moduleId: 'b' } })

  tree = insertTile(tree, 'c')
  expect(leafIds(tree)).toEqual(['a', 'b', 'c'])
  // Right column splits vertically while keeping 'a' stable on the left.
  expect(tree.kind === 'split' && tree.second.kind === 'split' && tree.second.direction).toBe('column')

  // Swap 'a' and 'c'
  const swapped = snapTile(tree, 'a', 'c', 'swap')
  expect(leafIds(swapped)).toEqual(['c', 'b', 'a'])

  // Snap 'c' to the left of 'b'
  const snapped = snapTile(tree, 'c', 'b', 'left')
  expect(leafIds(snapped)).toEqual(['a', 'c', 'b'])

  // Resize clamps cleanly to [0.22, 0.78]
  const resized = resizeSplit(tree, [], 0.95)
  expect(resized?.kind === 'split' && resized.ratio).toBe(0.78)
  const resizedMin = resizeSplit(tree, [], 0.05)
  expect(resizedMin?.kind === 'split' && resizedMin.ratio).toBe(0.22)

  // Removing 'b' collapses its split cleanly
  const afterClose = removeTile(tree, 'b')
  expect(afterClose).toEqual({
    kind: 'split',
    direction: 'row',
    ratio: 0.5,
    first: { kind: 'leaf', moduleId: 'a' },
    second: { kind: 'leaf', moduleId: 'c' },
  })
})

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
  expect(leafIds(data.workspace!.layout)).toEqual(['prob-1', 'ref-1', opened.moduleId])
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

  // Close wt-1: removed from layout, but state preserved in modules history
  data = closeModule(data, 'wt-1')
  expect(leafIds(data.workspace!.layout)).toEqual(['ref-1'])
  const closed = data.workspace!.modules.find((m) => m.id === 'wt-1')
  expect(closed?.open).toBe(false)
  expect(closed?.kind === 'walkthrough' && closed.part).toBe(1)

  // Reopen wt-1: back on desk with exact preserved part
  data = openModule(data, 'wt-1')
  expect(leafIds(data.workspace!.layout)).toEqual(['ref-1', 'wt-1'])
  expect(data.workspace!.modules.find((m) => m.id === 'wt-1')?.open).toBe(true)

  // Explicit delete: gone from layout and history
  data = deleteModule(data, 'wt-1')
  expect(leafIds(data.workspace!.layout)).toEqual(['ref-1'])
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
  data = revealModuleNoteSpoiler(data, 'ref-1', 'n1')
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
  expect(leafIds(updated.data.workspace!.layout)).toEqual(['ref-1', 'prob-1'])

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
  expect(leafIds(ws.layout)).toEqual([ws.modules[0]!.id])
  expect(subject.safeParse({ ...legacy, workspace: ws }).success).toBe(true)
})
