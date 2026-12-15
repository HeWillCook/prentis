import { expect, test } from 'vitest'
import { changeMain, ensureWorkspace, loadToday, localEntry, newSubject } from '../app'
import { beat, blankWork, type BankEntry, type Subject } from '../contracts'
import { localDay } from './clock'

// The 2-local-day stale rule reads local calendar days, so a Beat worked at 23:59 and Today
// opened just after midnight two days later is stale even though under 48 hours passed.

test('the 2-local-day stale rule counts local calendar days near midnight', async () => {
  const { today } = await loadToday()
  const at = (month: number, day: number, hour: number, minute: number) =>
    new Date(2026, month - 1, day, hour, minute).getTime()
  const tool = beat.parse({
    kind: 'beat',
    version: 1,
    title: 'Residuals',
    archetype: 'fluency',
    stages: [
      {
        id: 'solve',
        label: 'Solve',
        blocks: [{ kind: 'checkpoint', id: 'cp1', prompt: 'Find the residual.', answerExpr: '1', why: 'Subtract.' }],
      },
    ],
  })
  const base = {
    ...newSubject('s1', 'Differential equations'),
    journey: {
      steps: [{ id: 'first-order', topic: 'First-order linear', task: 'Solve one.', minutes: 12 }],
      next: 'first-order',
      reason: 'Work in order.',
      accepted: 0,
      archived: [],
    },
  }
  const confirmed: BankEntry = {
    id: 'b1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
  }
  const changed = changeMain(base, {
    entries: [
      {
        ...localEntry(tool),
        topicId: 'first-order',
        work: { ...blankWork, beat: { stage: 0, inputs: { '0:0': '1' }, touchedAt: at(12, 11, 23, 59) } },
      },
    ],
    current: 0,
  })
  const data: Subject = { ...changed, workspace: ensureWorkspace(changed), bank: [confirmed] }
  const now = at(12, 14, 0, 1)
  const plan = today(data, now, localDay(new Date(now)), (stamp) => localDay(new Date(stamp)))
  expect(plan.lead.kind).toBe('reviews')
  expect(plan.returns).toContainEqual(expect.objectContaining({ leftDay: '2026-12-11' }))
  const freshNow = at(12, 13, 23, 59)
  const freshData: Subject = {
    ...data,
    workspace: {
      ...data.workspace!,
      modules: data.workspace!.modules.map((mod) =>
        mod.kind === 'activity'
          ? { ...mod, work: { ...mod.work, beat: { ...mod.work.beat!, touchedAt: at(12, 11, 0, 1) } } }
          : mod,
      ),
    },
  }
  expect(today(freshData, freshNow, localDay(new Date(freshNow)), (stamp) => localDay(new Date(stamp))).lead.kind).toBe(
    'continue',
  )
})
