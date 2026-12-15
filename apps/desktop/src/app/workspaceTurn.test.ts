import { describe, expect, test } from 'vitest'
import { beat, blankWork, type Beat, type Share, type Subject } from '../contracts'
import { changeMain } from './guidance'
import { localEntry, newSubject } from './studio'
import { ensureWorkspace } from './workspace'
import { applyWorkspaceTurn } from './workspaceTurn'

// A teacher's anchored continue on an unkeyed Beat checkpoint is real work on the Beat and
// stamps touchedAt with the turn's clock.

function tool(): Beat {
  return beat.parse({
    kind: 'beat',
    version: 1,
    title: 'Residuals',
    archetype: 'fluency',
    stages: [
      {
        id: 'solve',
        label: 'Solve',
        blocks: [
          { kind: 'checkpoint', id: 'cp1', prompt: 'Explain the residual.', why: 'Observed minus fitted.' },
        ],
      },
    ],
  })
}

function subject(): Subject {
  const base = newSubject('s1', 'Differential equations')
  const changed = changeMain(base, {
    entries: [{ ...localEntry(tool()), topicId: 'first-order', work: { ...blankWork, beat: { stage: 0 } } }],
    current: 0,
  })
  return { ...changed, workspace: ensureWorkspace(changed) }
}

describe('workspace turn Beat stamping', () => {
  test('a teacher continue stamps the module and board with clock.now', () => {
    const data = subject()
    const mod = data.workspace!.modules[0]!
    const clock = { now: 1_765_700_000_000, day: '2026-12-14', id: () => 'change-1' }
    const share = {
      thread: data.active,
      check: 'Check my answer',
      focus: JSON.stringify({ moduleId: mod.id, beatBlockKey: '0:0' }),
    } as Share
    const result = applyWorkspaceTurn(
      data,
      { text: 'Continue.', move: 'continue' },
      share,
      clock,
      mod.id,
    )
    const updated = result.data.workspace!.modules.find((candidate) => candidate.id === mod.id)
    expect(updated?.kind).toBe('activity')
    if (updated?.kind !== 'activity') throw new Error('expected an activity')
    expect(updated.work.beat).toMatchObject({
      touchedAt: clock.now,
      completed: { '0:0': 'assisted' },
    })
    const board = result.data.threads[0]!.entries[0]!
    expect(board.work.beat).toMatchObject({
      touchedAt: clock.now,
      completed: { '0:0': 'assisted' },
    })
  })
})
