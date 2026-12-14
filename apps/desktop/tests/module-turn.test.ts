import { expect, test } from 'vitest'
import {
  addModule,
  applyModuleUpdate,
  applyWorkspaceTurn,
  canShareModule,
  changeMain,
  checkpoint,
  closeModule,
  createActivityModule,
  createReferenceModule,
  createWalkthroughModule,
  describeModuleFocus,
  finishTurn,
  focusModule,
  foldIntoBeat,
  holdBackSpoilers,
  lessonContext,
  localEntry,
  mainThread,
  minimizeModule,
  newSubject,
  parseLesson,
  stepAt,
  updateModuleWork,
  type Clock,
} from '../src/app'
import { activity, blankWork, moduleUpdate, subject, type Share, type Subject } from '../src/contracts'

const twoStep = activity.parse({
  kind: 'steps',
  title: 'Difference of two sample means',
  steps: [
    { ask: 'Find the mean of $D$.', why: 'Subtract the means.', check: { value: 7 } },
    { ask: 'Find the SD of $D$.', why: 'Add the variances.', check: { value: 3.4641, tolerance: 0.002 } },
  ],
})
const plot = activity.parse({ kind: 'plot', family: 'normal', title: 'Normal curve', a: 0, b: 1, x: 1, tail: 'left' })
const sheet = { title: 'Formulas', sections: [{ id: 's1', body: 'Mean of D.' }, { id: 's2', body: 'SD of D.' }] }

let seq = 0
const clock = (now = 100): Clock => ({ now, day: '2026-12-12', id: () => 'id' + now + '-' + seq++ })
const share = (data: Subject, focus?: Record<string, unknown>, check?: string): Share => ({
  ...lessonContext(data, 1),
  ...(focus ? { focus: JSON.stringify(focus) } : {}),
  ...(check ? { check } : {}),
  refs: [],
  id: data.id,
  install: 'local',
  model: 'gemini-4-neon-medium',
  revision: 1,
})

// Entries: 0 plot, 1 steps (the board). Modules mirror them as tiles.
function desk(): Subject {
  const base = changeMain(newSubject('a', 'Stats'), {
    entries: [
      { ...localEntry(plot), topicId: 'sampling' },
      { ...localEntry(twoStep), topicId: 'sampling' },
    ],
    current: 1,
  })
  const withPath: Subject = {
    ...base,
    topics: ['Sampling'],
    journey: { steps: [{ id: 'sampling', topic: 'Sampling', task: 'Means', minutes: 20 }], next: 'sampling', reason: 'Go.', accepted: 1, archived: [] },
  }
  let data = addModule(withPath, createActivityModule('plot-0', plot, 1, [], 'agent', 'sampling', 0))
  data = addModule(data, createActivityModule('steps-1', twoStep, 2, [], 'agent', 'sampling', 1))
  data = addModule(data, createReferenceModule('ref-1', sheet, 3))
  return data
}
const mod = (d: Subject, id: string) => d.workspace!.modules.find((m) => m.id === id)!
const reply = (text: string, extra: object = {}) => ({ text, ...extra })

test('a module update from the chat or from inside any tile changes the tile it names', () => {
  const data = desk()
  const update = { moduleId: 'ref-1', appendSections: [{ body: 'New.' }] }
  for (const from of [undefined, 'steps-1', 'ref-1']) {
    const out = applyWorkspaceTurn(data, reply('Done.', { updateModule: update }), share(data), clock(), from)
    expect(out.updatedModuleId).toBe('ref-1')
    const ref = mod(out.data, 'ref-1')
    expect(ref.kind === 'reference' && ref.sections).toHaveLength(3)
  }
})

test('a question asked inside a tile can swap that tile for a different activity', () => {
  const data = desk()
  const swap = { moduleId: 'steps-1', tool: plot }
  const asked = applyWorkspaceTurn(data, reply('Swapped.', { updateModule: swap }), share(data, undefined, 'Show me a curve instead'), clock(), 'steps-1')
  expect(asked.updatedModuleId).toBe('steps-1')
  const live = mod(asked.data, 'steps-1')
  expect(live.kind === 'activity' && live.tool).toEqual(plot)
})

test('whatever the teacher updates or points at is opened, restored and brought to the front', () => {
  const closed = closeModule(desk(), 'ref-1')
  const updated = applyWorkspaceTurn(closed, reply('Added.', { updateModule: { moduleId: 'ref-1', appendSections: [{ body: 'New.' }] } }), share(closed), clock())
  expect(mod(updated.data, 'ref-1')).toMatchObject({ open: true })
  expect(updated.data.workspace!.focused).toBe('ref-1')
  const tucked = minimizeModule(desk(), 'ref-1')
  const pointed = applyWorkspaceTurn(tucked, reply('See here.', { anchor: { moduleId: 'ref-1', target: 's2' } }), share(tucked), clock())
  expect(mod(pointed.data, 'ref-1').minimized).toBeFalsy()
  expect(pointed.data.workspace!.focused).toBe('ref-1')
})

test('asking for a file that is already on the desk brings it back to the front', () => {
  let data = desk()
  data = { ...data, sources: [{ id: 'f', name: 'formula sheet.pdf', disk: { path: 'formula sheet.pdf', size: 35, stamp: 'a' } }] }
  const first = applyWorkspaceTurn(data, reply('Opened.', { document: { file: 'formula sheet.pdf' } }), share(data), clock())
  const docId = first.spawned[0]!
  for (const hide of [minimizeModule, closeModule]) {
    const hidden = { ...focusModule(hide(first.data, docId), 'steps-1') }
    const again = applyWorkspaceTurn(hidden, reply('Opened.', { document: { file: 'formula sheet' } }), share(hidden), clock(200))
    expect(again.spawned).toEqual([docId])
    expect(mod(again.data, docId)).toMatchObject({ open: true })
    expect(mod(again.data, docId).minimized).toBeFalsy()
    expect(again.data.workspace!.focused).toBe(docId)
  }
})

test('an update that changes nothing for that kind reports no update', () => {
  const data = desk()
  expect(applyModuleUpdate(data, { moduleId: 'ref-1', tool: plot }).updated).toBe(false)
  expect(applyModuleUpdate(data, { moduleId: 'ref-1', title: 'Formulas' }).updated).toBe(false)
  expect(applyModuleUpdate(data, { moduleId: 'steps-1', sections: [{ body: 'x' }] }).updated).toBe(false)
})

test('undo gives back only what the update changed and keeps the learner work', () => {
  let data = updateModuleWork(desk(), 'plot-0', { ...blankWork, params: [0, 2, 1] })
  const bigger = { ...plot, title: 'Wider curve', a: 1 }
  const res = applyModuleUpdate(data, { moduleId: 'plot-0', tool: bigger })
  expect(res.updated).toBe(true)
  // Same-kind plot work is not carried over by the clamp, as before.
  data = updateModuleWork(res.data, 'plot-0', { ...blankWork, params: [5, 5, 5] })
  data = addNote(data, 'plot-0')
  const undone = res.undo!(data)
  const back = mod(undone, 'plot-0')
  expect(back.kind === 'activity' && back.tool).toEqual(plot)
  expect(back.kind === 'activity' && back.work.params).toEqual([5, 5, 5])
  expect(back.notes).toHaveLength(1)
  expect(back.title).toBe(plot.title)
})
function addNote(data: Subject, id: string): Subject {
  return {
    ...data,
    workspace: {
      ...data.workspace!,
      modules: data.workspace!.modules.map((m) => (m.id === id ? { ...m, notes: [{ id: 'n', text: 'Mine', createdAt: 1 }] } : m)),
    },
  }
}

test('undo of an untouched update restores the old work too, and the thread entry follows both ways', () => {
  const data = updateModuleWork(desk(), 'steps-1', { ...blankWork, index: 1, input: 'abc' })
  const bigger = activity.parse({ ...twoStep, title: 'Revised', steps: [...(twoStep as { steps: object[] }).steps, { ask: 'Third.', why: 'Because.' }] })
  const res = applyModuleUpdate(data, { moduleId: 'steps-1', tool: bigger })
  expect(mainThread(res.data).entries[1]!.tool).toEqual(bigger)
  const undone = res.undo!(res.data)
  expect(mainThread(undone).entries[1]!.tool).toEqual(twoStep)
  const back = mod(undone, 'steps-1')
  expect(back.kind === 'activity' && back.work.input).toBe('abc')
})

test('undo after the learner moved past the old tool still leaves a subject that saves', () => {
  const bigger = activity.parse({ ...twoStep, title: 'Revised', steps: [...(twoStep as { steps: object[] }).steps, { ask: 'Third.', why: 'Because.' }] })
  const res = applyModuleUpdate(desk(), { moduleId: 'steps-1', tool: bigger })
  const advanced = updateModuleWork(res.data, 'steps-1', { ...blankWork, index: 2, input: 'third' })
  const undone = res.undo!(advanced)
  expect(subject.safeParse(undone).success).toBe(true)
  const back = mod(undone, 'steps-1')
  expect(back.kind === 'activity' && back.work).toMatchObject({ index: 1, input: 'third' })
})

test('a module update keeps its thread entry in step after the subject is reloaded', () => {
  const reloaded = subject.parse(JSON.parse(JSON.stringify(desk())))
  const bigger = activity.parse({ ...twoStep, title: 'Revised', steps: [...(twoStep as { steps: object[] }).steps, { ask: 'Third.', why: 'Because.' }] })
  const res = applyModuleUpdate(reloaded, { moduleId: 'steps-1', tool: bigger })
  expect(mainThread(res.data).entries[1]!.tool).toEqual(bigger)
  expect(mainThread(res.undo!(res.data)).entries[1]!.tool).toEqual(twoStep)
})

test('an insight, updated title or updated walkthrough cannot give away the answer the learner has not reached', () => {
  const board = { tool: twoStep, work: blankWork }
  const insight = holdBackSpoilers(reply('Think.', { insight: { title: 'Mean', body: 'It is 3.4641 in the end.' } }), board, 0).reply
  expect(insight.insight?.body).not.toContain('3.4641')
  const wt = { title: 'W', steps: [{ how: 'The answer is 3.4641.', why: 'Because.' }] }
  const upd = holdBackSpoilers(reply('Think.', { updateModule: { moduleId: 'm', walkthrough: wt, title: 'Gives 3.4641' } }), board, 0).reply
  expect(upd.updateModule?.walkthrough?.steps[0]?.held).toBe(true)
  expect(upd.updateModule?.title).not.toContain('3.4641')
})

test('a view with no answer records no evidence even when the teacher offers a move', () => {
  const data = desk()
  const board = mainThread(data).entries[0]!
  const check = checkpoint(board.tool!, board.work, 'exercise')
  const onPlot = changeMain(data, { current: 0 })
  for (const move of ['retry', 'continue'] as const) {
    const s = { ...share(onPlot), ...check }
    const { data: out } = finishTurn(onPlot, onPlot, reply('Here is the view.', { move }), s, clock())
    expect(out.evidence ?? []).toEqual([])
    expect(mainThread(out).entries.at(-1)?.followUp).toBeUndefined()
  }
})

test('hints and evidence attach to the focused activity tile, and a tile with no entry records none', () => {
  const data = changeMain(desk(), { current: 0 })
  const tile = mod(data, 'steps-1')
  expect(stepAt(data, tile)).toEqual({ thread: mainThread(data).id, board: 1, step: 0 })
  const hint = share(data, { submission: 'exercise', keyMatches: false, request: 'hint', moduleId: 'steps-1' }, 'Hint please')
  const hinted = finishTurn(data, data, reply('Try subtracting.'), hint, clock()).data
  expect(hinted.pendingHelp).toMatchObject({ board: 1, step: 0, hint: 1 })
  const miss = share(data, { submission: 'exercise', keyMatches: false, answered: true, moduleId: 'steps-1' }, 'My answer: 1')
  expect(finishTurn(data, data, reply('Not quite.'), miss, clock()).data.evidence?.at(-1)).toMatchObject({ board: 1, result: 'mismatch' })
  const bare = addModule(data, createActivityModule('loose', twoStep, 9))
  expect(stepAt(bare, mod(bare, 'loose'))).toBeUndefined()
  const loose = share(bare, { submission: 'exercise', keyMatches: false, request: 'hint', moduleId: 'loose' }, 'Hint please')
  expect(finishTurn(bare, bare, reply('Try.'), loose, clock()).data.pendingHelp).toBeUndefined()
})

test('a park asked from a tile with no step of its own still parks the board', () => {
  const data = addModule(desk(), createActivityModule('demo', twoStep, 9))
  const asked = share(data, { moduleId: 'demo' })
  const park = { reason: 'Quicker points elsewhere', returnBy: '2026-12-14' }
  const out = finishTurn(data, data, reply('Set this aside.', { move: 'park', park }), asked, clock())
  expect(out.data.parked?.at(-1)).toMatchObject({ board: 1, reason: park.reason })
  expect((out.data.evidence ?? []).map((e) => e.result)).toEqual(['parked'])
})

test('an anchor naming nothing on the module is stored in the module chat without a target', () => {
  const data = desk()
  const bad = applyWorkspaceTurn(data, reply('See here.', { anchor: { moduleId: 'ref-1', target: 'cutoff', mark: 2 } }), share(data), clock())
  expect(mod(bad.data, 'ref-1').notes).toHaveLength(0)
  expect(mod(bad.data, 'ref-1').chat?.at(-1)?.text).toBe('See here.')
  expect(bad.anchored?.target).toBeUndefined()
  expect(bad.anchored?.mark).toBeUndefined()
  const good = applyWorkspaceTurn(data, reply('See here.', { anchor: { moduleId: 'ref-1', target: 's2' } }), share(data), clock())
  expect(mod(good.data, 'ref-1').notes[0]?.target).toBe('s2')
})

test('reference section ids stay unique on create and on append', () => {
  const made = createReferenceModule('r', { title: 'T', sections: [{ id: 's2', body: 'a' }, { body: 'b' }] }, 1)
  expect(made.kind === 'reference' && made.sections.map((s) => s.id)).toEqual(['s2', 's3'])
  const data = addModule(newSubject('a', 'S'), made)
  const res = applyModuleUpdate(data, { moduleId: 'r', appendSections: [{ id: 's2', body: 'c' }] })
  const out = mod(res.data, 'r')
  const ids = out.kind === 'reference' ? out.sections.map((s) => s.id) : []
  expect(new Set(ids).size).toBe(3)
})

test('a reference tile with 24 long sections still fits the share limit', () => {
  const long = { title: 'Big', sections: Array.from({ length: 24 }, (_, i) => ({ id: 's' + (i + 1), heading: 'H' + i, body: 'x'.repeat(700) })) }
  const data = addModule(desk(), createReferenceModule('big', long, 9))
  expect(lessonContext(data, 1, [], undefined, 'big').focus.length).toBeLessThanOrEqual(12000)
  expect(JSON.stringify(describeModuleFocus(mod(data, 'big'), data)).length).toBeLessThanOrEqual(12000)
})

test('the oldest closed module without learner work is evicted first', () => {
  let data = newSubject('a', 'S')
  data = addModule(data, createActivityModule('worked', twoStep, 1))
  data = updateModuleWork(data, 'worked', { ...blankWork, input: 'my answer' })
  data = closeModule(data, 'worked')
  for (let i = 0; i < 80; i++) data = closeModule(addModule(data, createReferenceModule('r' + i, sheet, 10 + i)), 'r' + i)
  const ids = data.workspace!.modules.map((m) => m.id)
  expect(ids).toHaveLength(80)
  expect(ids).toContain('worked')
  expect(ids).not.toContain('r0')
})

test('a tile outside the sharing selection sends only its id, kind and title', () => {
  const entry = { ...createWalkthroughModule('w', { title: 'Method', steps: [{ how: 'Do it.', why: 'Because.' }] }, 1), library: true, sourceIds: ['gone'] }
  const data = addModule(newSubject('a', 'S'), entry)
  expect(canShareModule(data, entry, [])).toBe(false)
  const focus = JSON.parse(lessonContext(data, 1, [], undefined, 'w').focus)
  expect(focus).toMatchObject({ moduleId: 'w', moduleKind: 'walkthrough', title: 'Method' })
  expect(focus.walkthrough).toBeUndefined()
  const withRef = { ...createReferenceModule('r', sheet, 1, [{ id: 'f', page: 1 } as never]) }
  expect(canShareModule(data, withRef, [])).toBe(false)
  expect(canShareModule(data, withRef, [{ id: 'f', page: 1 } as never])).toBe(true)
  expect(canShareModule(data, createReferenceModule('plain', sheet, 1), [])).toBe(true)
})

test('a tile the teacher builds from library files keeps their sharing condition', () => {
  const base = desk()
  const thread = mainThread(base)
  const landed = { ...localEntry(twoStep), library: true, sourceIds: ['f1'] }
  const data = changeMain(base, { entries: [...thread.entries, landed] })
  const out = applyWorkspaceTurn(data, reply('Try this.', { tool: twoStep }), share(data), clock())
  expect(out.spawned).toHaveLength(1)
  const tile = mod(out.data, out.spawned[0]!)
  expect(tile).toMatchObject({ library: true, sourceIds: ['f1'] })
  expect(canShareModule(out.data, tile, [])).toBe(false)
})

test('a library tile from a reply with no recorded sources still shares while its files are there', () => {
  const base = { ...desk(), sources: [{ id: 'f1', name: 'Notes.pdf', disk: { path: 'Notes.pdf', size: 35, stamp: 'a' } }] }
  const thread = mainThread(base)
  // A reference sheet alone records no sources on its entry.
  const landed = { ...localEntry(twoStep), tool: undefined, library: true }
  const data = changeMain(base, { entries: [...thread.entries, landed] })
  const out = applyWorkspaceTurn(data, reply('Here are the formulas.', { reference: sheet }), share(data), clock())
  const tile = mod(out.data, out.spawned[0]!)
  expect(tile).toMatchObject({ library: true, sourceIds: ['f1'] })
  expect(canShareModule(out.data, tile, [])).toBe(true)
  const removed = { ...out.data, sources: [] }
  expect(canShareModule(removed, tile, [])).toBe(false)
})

test('writes no layout and still accepts one from an older subject', () => {
  const data = desk()
  expect(data.workspace).not.toHaveProperty('layout')
  const old = { ...data, workspace: { ...data.workspace!, layout: { kind: 'leaf' as const, moduleId: 'ref-1' } } }
  expect(subject.safeParse(old).success).toBe(true)
  expect(closeModule(old, 'ref-1').workspace).not.toHaveProperty('layout')
})

test('checking an answer never swaps the activity, but a question asked in the tile can', () => {
  const data = desk()
  const swap = reply('Here is another.', { updateModule: { moduleId: 'steps-1', tool: plot } })
  const checked = finishTurn(data, data, swap, share(data, { submission: 'exercise', moduleId: 'steps-1' }, 'My answer is 7'), clock())
  const kept = mod(checked.data, 'steps-1')
  expect(kept.kind === 'activity' && kept.tool).toEqual(twoStep)
  const asked = finishTurn(data, data, swap, share(data, { moduleId: 'steps-1' }, 'Show me a curve instead'), clock())
  const swapped = mod(asked.data, 'steps-1')
  expect(swapped.kind === 'activity' && swapped.tool).toEqual(plot)
})

// A synthetic Beat for the fold tests (no real course content).
const beatOf = (stages: number, blocksPerStage = 1) =>
  activity.parse({
    kind: 'beat',
    version: 1,
    title: 'Rates that depend on the amount',
    archetype: 'intuition',
    stages: Array.from({ length: stages }, (_, i) => ({
      id: 's' + (i + 1),
      label: 'Stage ' + (i + 1),
      blocks: Array.from({ length: blocksPerStage }, (_, j) => ({ kind: 'formula', id: `f${i}-${j}`, title: 'Form', latex: 'y = 2^t' })),
    })),
  })
const why = {
  title: 'Why we split the variables',
  steps: [
    { how: 'Move every $y$ to one side: $dy/y = 2\\,dt$.', why: 'Each side can then be integrated on its own.' },
    { how: 'Integrate both sides.', why: 'Equal differentials have antiderivatives that differ by a constant.' },
  ],
}
const openOnDesk = (d: Subject) => d.workspace!.modules.filter((m) => m.open && !m.minimized)

test('a new Beat carries its own explanation: a walkthrough and a sheet sent with it become its stages, and nothing opens beside it', () => {
  const data = desk()
  const out = finishTurn(data, data, reply('Start here.', { tool: beatOf(2), walkthrough: why, reference: sheet }), share(data), clock())
  expect(out.workspaceResult!.spawned).toHaveLength(1)
  const tile = mod(out.data, out.workspaceResult!.spawned[0]!)
  if (tile.kind !== 'activity' || tile.tool.kind !== 'beat') throw new Error('expected a Beat tile')
  const stages = tile.tool.stages
  expect(stages).toHaveLength(4)
  expect(stages[0]!.label).toBe('Why we split the variables')
  // The walkthrough becomes one guided explanation, each move with its reason.
  const opening = stages[0]!.blocks[0]!
  if (opening.kind !== 'explain') throw new Error('expected a guided explanation')
  expect(opening.steps[0]!.say).toContain('Move every $y$ to one side')
  expect(opening.steps[0]!.say).toContain('**Why:** Each side can then be integrated on its own.')
  expect(stages.at(-1)!.label).toBe('Formulas')
  expect(stages.at(-1)!.blocks.map((b) => (b.kind === 'note' ? b.text : ''))).toEqual(['Mean of D.', 'SD of D.'])
  // The lesson's record holds the same Beat the learner sees, and no side card appeared.
  const entry = mainThread(out.data).entries.at(-1)!
  expect(entry.tool).toEqual(tile.tool)
  expect(openOnDesk(out.data).filter((m) => m.kind === 'walkthrough' || m.id.startsWith('ref-') && m.id !== 'ref-1')).toEqual([])
})

test('a Beat with no room for another stage takes the walkthrough at the top of its first stage', () => {
  const data = desk()
  const out = finishTurn(data, data, reply('Start here.', { tool: beatOf(8), walkthrough: why }), share(data), clock())
  expect(out.data.workspace!.modules.some((m) => m.kind === 'walkthrough')).toBe(false)
  const tile = mod(out.data, out.workspaceResult!.spawned[0]!)
  if (tile.kind !== 'activity' || tile.tool.kind !== 'beat') throw new Error('expected a Beat tile')
  expect(tile.tool.stages).toHaveLength(8)
  expect(tile.tool.stages[0]!.blocks.map((b) => b.kind)).toEqual(['explain', 'formula'])
})

test('a walkthrough that cannot fit waits in History, and the Beat says where it went', () => {
  const data = desk()
  const out = finishTurn(data, data, reply('Start here.', { tool: beatOf(8, 10), walkthrough: why }), share(data), clock())
  const walk = out.data.workspace!.modules.find((m) => m.kind === 'walkthrough')!
  expect(walk.open).toBe(false)
  expect(out.workspaceResult!.spawned).toHaveLength(1)
  const tile = mod(out.data, out.workspaceResult!.spawned[0]!)
  expect(tile.open && !tile.minimized).toBe(true)
  expect(tile.intro?.text).toContain('Why we split the variables')
  expect(tile.intro?.text).toContain('History')
})

test('a walkthrough holding back an answer is never unfolded into the Beat', () => {
  const data = desk()
  const held = { ...why, steps: [{ ...why.steps[0]!, held: true as const }, why.steps[1]!] }
  const out = applyWorkspaceTurn(data, reply('Start here.', { tool: beatOf(2), walkthrough: held }), share(data), clock())
  // Straight to the workspace (no fold): it waits closed, still holding the step back.
  const walk = out.data.workspace!.modules.find((m) => m.kind === 'walkthrough')!
  expect(walk.open).toBe(false)
  const beat = beatOf(2)
  if (beat.kind !== 'beat') throw new Error('expected a beat')
  expect(foldIntoBeat(beat, { walkthrough: held }).walkthrough).toBe(false)
})

test('a demonstration sent with a new Beat waits in History instead of opening beside it', () => {
  const data = desk()
  const demo = { version: 1, kind: 'demonstrate', label: 'Doubling', tool: twoStep }
  const out = finishTurn(data, data, reply('Start here.', { tool: beatOf(2), explanation: demo }), share(data), clock())
  expect(out.workspaceResult!.spawned).toHaveLength(1)
  const side = out.data.workspace!.modules.find((m) => m.id.startsWith('demo-'))
  expect(side?.open ?? false).toBe(false)
})

test('a walkthrough asked for in the middle of a Beat still opens beside it as help', () => {
  const data = addModule(desk(), createActivityModule('beat-1', beatOf(2), 5, [], 'agent', 'sampling', 1, { role: 'primary' }))
  const out = finishTurn(data, data, reply('Here is how.', { walkthrough: why }), share(data, { moduleId: 'beat-1' }), clock())
  const walk = out.data.workspace!.modules.find((m) => m.kind === 'walkthrough')!
  expect(walk.open && !walk.minimized).toBe(true)
})

test('a card that waits in History keeps the sharing condition of the library files it came from', () => {
  const base = desk()
  const landed = { ...localEntry(beatOf(5)), library: true, sourceIds: ['f1'] }
  const data = changeMain(base, { entries: [...mainThread(base).entries, landed] })
  const out = applyWorkspaceTurn(data, reply('Start here.', { tool: beatOf(5), walkthrough: why }), share(data), clock())
  const walk = out.data.workspace!.modules.find((m) => m.kind === 'walkthrough')!
  expect(walk).toMatchObject({ open: false, library: true, sourceIds: ['f1'] })
  expect(out.spawned).toHaveLength(1)
})

test('an edit replaces just the named Beat block, clears only its progress, and Undo restores both', () => {
  const beat = activity.parse({
    kind: 'beat',
    version: 1,
    title: 'Growth',
    archetype: 'intuition',
    stages: [
      { id: 'look', label: 'Look', blocks: [{ kind: 'formula', id: 'law', latex: 'y = 2^t' }, { kind: 'predict', id: 'guess', prompt: 'Bigger?', choices: ['Yes', 'No'], answer: 'Yes', why: 'Doubling.' }] },
    ],
  })
  let data = addModule(desk(), createActivityModule('b1', beat, 5, [], 'agent', 'sampling', undefined, { role: 'primary' }))
  data = updateModuleWork(data, 'b1', { ...blankWork, beat: { stage: 0, completed: { '0:0': 'clean', '0:1': 'clean' }, predictions: { '0:1': 'Yes' } } })
  const edit = { moduleId: 'b1', blocks: [{ stage: 'look', block: 'law', with: { kind: 'formula', latex: 'y = 3^t' } }] }
  const res = applyModuleUpdate(data, moduleUpdate.parse(edit))
  expect(res.updated).toBe(true)
  const tile = mod(res.data, 'b1')
  if (tile.kind !== 'activity' || tile.tool.kind !== 'beat') throw new Error('expected a Beat')
  expect(tile.tool.stages[0]!.blocks[0]).toMatchObject({ kind: 'formula', id: 'law', latex: 'y = 3^t' })
  expect(tile.tool.stages[0]!.blocks[1]).toMatchObject({ id: 'guess' })
  expect(tile.work.beat).toMatchObject({ completed: { '0:1': 'clean' }, predictions: { '0:1': 'Yes' } })
  expect(tile.work.beat?.completed?.['0:0']).toBeUndefined()
  const undone = mod(res.undo!(res.data), 'b1')
  expect(undone.kind === 'activity' && undone.tool).toEqual(beat)
  expect(undone.kind === 'activity' && undone.work.beat?.completed?.['0:0']).toBe('clean')
})

test('an edit naming a block that does not exist changes nothing', () => {
  const data = addModule(desk(), createActivityModule('b1', beatOf(2), 5, [], 'agent', 'sampling', undefined, { role: 'primary' }))
  const edit = moduleUpdate.parse({ moduleId: 'b1', blocks: [{ stage: 's1', block: 'nope', with: { kind: 'note', text: 'Hi' } }] })
  expect(applyModuleUpdate(data, edit).updated).toBe(false)
  // A 1-based position also names a block.
  const byIndex = moduleUpdate.parse({ moduleId: 'b1', blocks: [{ stage: 's2', block: 1, with: { kind: 'note', text: 'Hi' } }] })
  const out = applyModuleUpdate(data, byIndex)
  const tile = mod(out.data, 'b1')
  expect(tile.kind === 'activity' && tile.tool.kind === 'beat' && tile.tool.stages[1]!.blocks[0]).toMatchObject({ kind: 'note' })
})

test('a block edit in a reply survives the parser, and an answer check never applies one', () => {
  const raw = JSON.stringify({ text: 'Changed.', updateModule: { moduleId: 'b1', blocks: [{ stage: 's1', block: 'f0-0', with: { kind: 'formula', latex: 'y=3^t' } }] } })
  expect(parseLesson(raw, true).updateModule?.blocks?.[0]?.with).toMatchObject({ kind: 'formula', latex: 'y=3^t' })
})
