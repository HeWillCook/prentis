import { expect, test } from 'vitest'
import { analyzePhaseLine } from '../src/teaching-tools/phaseLine'
import { activity } from '../src/contracts'

test('a phase line works out each equilibrium and the direction between them from the equation itself', () => {
  const out = analyzePhaseLine({ f: 'y*(y-2)', variable: 'y', points: [2, 0] })
  if (!out.ok) throw new Error(out.reason)
  expect(out.points.map((p) => [p.at, p.kind])).toEqual([
    [0, 'stable'],
    [2, 'unstable'],
  ])
  // Intervals run from the bottom of the line to the top.
  expect(out.intervals.map((i) => i.sign)).toEqual([1, -1, 1])
})

test('an equilibrium the solutions approach from one side only is semi-stable', () => {
  const out = analyzePhaseLine({ f: '(y-1)^2', variable: 'y', points: [1] })
  if (!out.ok) throw new Error(out.reason)
  expect(out.points[0]!.kind).toBe('semi-stable')
  expect(out.intervals.map((i) => i.sign)).toEqual([1, 1])
})

test('a phase line with no equilibria still shows the one direction', () => {
  const out = analyzePhaseLine({ f: '1 + y^2', variable: 'y', points: [] })
  if (!out.ok) throw new Error(out.reason)
  expect(out.intervals).toEqual([{ sign: 1 }])
})

test('a phase line that does not match its equation is refused rather than drawn wrong', () => {
  expect(analyzePhaseLine({ f: 'y*(y-2)', variable: 'y', points: [0, 1] })).toEqual({ ok: false, reason: 'not-equilibrium' })
  expect(analyzePhaseLine({ f: 'y*(y-2)', variable: 'y', points: [0] })).toEqual({ ok: false, reason: 'missed-equilibrium' })
  expect(analyzePhaseLine({ f: 'y*z', variable: 'y', points: [0] })).toEqual({ ok: false, reason: 'unreadable' })
  expect(analyzePhaseLine({ f: 'ln(y)', variable: 'y', points: [1] })).toEqual({ ok: false, reason: 'unreadable' })
})

test('a Beat accepts a phase-line block', () => {
  const tool = activity.parse({
    kind: 'beat',
    version: 1,
    title: 'Equilibria',
    archetype: 'intuition',
    stages: [
      {
        id: 's1',
        label: 'Phase line',
        blocks: [{ kind: 'phase-line', id: 'pl1', equation: "y' = y(y-2)", f: 'y*(y-2)', points: [0, 2], caption: 'Arrows show where $y$ heads.' }],
      },
    ],
  })
  expect(tool.kind).toBe('beat')
})

test('a teacher reply with a phase line in its Beat survives the reply parser', async () => {
  const { parseLesson } = await import('../src/agent')
  const reply = parseLesson(
    JSON.stringify({
      text: 'Here is where solutions head.',
      tool: {
        kind: 'beat',
        version: 1,
        title: 'Equilibria',
        archetype: 'intuition',
        stages: [{ id: 's1', label: 'Read the line', blocks: [{ kind: 'phase-line', equation: "y' = y(y-2)", f: 'y*(y-2)', points: [0, 2] }] }],
      },
    }),
    true,
  )
  const block = reply.tool?.kind === 'beat' ? reply.tool.stages[0]!.blocks[0] : undefined
  expect(block).toMatchObject({ kind: 'phase-line', points: [0, 2] })
})

test('equilibria written as rounded decimals are snapped to the true roots', () => {
  const third = analyzePhaseLine({ f: '3*y-1', variable: 'y', points: [0.333] })
  if (!third.ok) throw new Error(third.reason)
  expect(third.points[0]!.at).toBeCloseTo(1 / 3, 9)
  expect(third.points[0]!.kind).toBe('unstable')
  const roots = analyzePhaseLine({ f: 'y^2-2', variable: 'y', points: [-1.414, 1.414] })
  if (!roots.ok) throw new Error(roots.reason)
  expect(roots.points.map((p) => p.kind)).toEqual(['stable', 'unstable'])
  expect(roots.points[1]!.at).toBeCloseTo(Math.SQRT2, 9)
  // A point that is merely near something is still refused.
  expect(analyzePhaseLine({ f: 'y*(y-2)', variable: 'y', points: [0, 1.9] })).toEqual({ ok: false, reason: 'not-equilibrium' })
})

test('a phase line reads its variable from the equation when none is named', () => {
  const out = analyzePhaseLine({ f: 'x*(1-x)', points: [0, 1] })
  if (!out.ok) throw new Error(out.reason)
  expect(out.variable).toBe('x')
  expect(out.points.map((p) => p.kind)).toEqual(['unstable', 'stable'])
})

test('the teacher is told when a phase line it sent was held back', async () => {
  const { shareFocus } = await import('../src/agent')
  const { focusChecks } = await import('../src/app')
  const { blankWork } = await import('../src/contracts')
  const make = (points: number[]) =>
    activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Equilibria',
      archetype: 'intuition',
      stages: [{ id: 's1', label: 'Read', blocks: [{ kind: 'phase-line', equation: "y' = y(y-2)", f: 'y*(y-2)', points }] }],
    })
  const work = { ...blankWork, beat: { stage: 0 } }
  expect(JSON.stringify(shareFocus(make([0, 1]), work, focusChecks))).toContain('notDrawn')
  expect(JSON.stringify(shareFocus(make([0, 2]), work, focusChecks))).not.toContain('notDrawn')
})
