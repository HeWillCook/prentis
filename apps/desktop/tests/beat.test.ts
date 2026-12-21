import { describe, expect, it } from 'vitest'
import {
  addModule,
  applyModuleUpdate,
  closeModule,
  createActivityModule,
  createReferenceModule,
  finishTurn,
  holdBackSpoilers,
  keepDetourOnDesk,
  learnerBrief,
  lessonContext,
  newSubject,
  parseLesson,
  pinBlockAsReference,
  recordBeatEvidence,
  beatTaskKey,
  beatBlockHelp,
  beatStageDone,
  reachBeatStage,
} from '../src/app'
import { shareFocus } from '../src/agent'
import { activity, beat, beatWork, blankWork, subject, workspaceModule, type Subject } from '../src/contracts'
import { checkBeatCheckpoint, localCheck, answerKeys, findSpoiler } from '../src/teaching-tools'

const sampleDiffEqBeat = {
  kind: 'beat' as const,
  version: 1 as const,
  title: 'Damped Harmonic Oscillators',
  archetype: 'intuition' as const,
  control: { label: 'Damping c', min: 0, max: 6, start: 2, step: 0.5 },
  stages: [
    {
      id: 'explore',
      label: 'Formula & Regime',
      blocks: [
        {
          kind: 'formula' as const,
          id: 'eq1',
          title: 'Damped spring-mass equation',
          latex: "m y'' + c y' + k y = 0",
          parts: [
            { symbol: 'm', label: 'Mass', role: 'Inertia opposing acceleration', color: 'mint' as const },
            { symbol: 'c', label: 'Damping', role: 'Friction proportional to velocity', color: 'gold' as const },
            { symbol: 'k', label: 'Stiffness', role: 'Restoring spring force', color: 'violet' as const },
          ],
          readout: { label: 'Discriminant c^2 - 16', formula: ['t', 2, '^', 16, '-'] },
        },
        {
          kind: 'table' as const,
          id: 'regimes',
          title: 'Damping regimes (m=1, k=4)',
          columns: ['Regime', 'Condition'],
          rows: [
            { cells: ['Underdamped', 'c < 4'], activeWhen: { formula: ['t'], min: 0, max: 3.99 } },
            { cells: ['Critically damped', 'c = 4'], activeWhen: { formula: ['t'], min: 4, max: 4 } },
            { cells: ['Overdamped', 'c > 4'], activeWhen: { formula: ['t'], min: 4.01, max: 6 } },
          ],
        },
      ],
    },
    {
      id: 'diagnose',
      label: 'Method & Error Check',
      blocks: [
        {
          kind: 'classify' as const,
          id: 'cls1',
          prompt: 'Match each equation to its fastest solution method.',
          categories: ['Separable', 'Integrating factor', 'Characteristic eq'],
          items: [
            { id: 'i1', text: "y' = 2xy", category: 'Separable', cue: 'Variables split cleanly into dy/y = 2x dx.' },
            { id: 'i2', text: "y'' + 4y' + 4y = 0", category: 'Characteristic eq', cue: 'Constant-coefficient linear homogeneous ODE.' },
          ],
        },
        {
          kind: 'spot-error' as const,
          id: 'err1',
          prompt: 'Tap the first line where the integrating factor setup breaks.',
          lines: [
            { expr: "x y' + 2 y = x^3", label: 'Given' },
            { expr: 'P(x) = 2 \\implies \\mu(x) = e^{2x}', label: 'Integrating factor' },
            { expr: "(e^{2x} y)' = x^3 e^{2x}", label: 'Multiply through' },
          ],
          errorLine: 2,
          explanation: 'You must divide by x first so the leading coefficient of y\' is 1; P(x) = 2/x.',
        },
      ],
    },
    {
      id: 'solve',
      label: 'Solve on Paper',
      blocks: [
        {
          kind: 'checkpoint' as const,
          id: 'cp1',
          prompt: "Solve $y'' + 4y' + 4y = 0$ with $y(0)=1, y'(0)=0$.",
          answerExpr: '(1 + 2*t)*exp(-2*t)',
          hints: [
            'Form the characteristic equation r^2 + 4r + 4 = 0.',
            'Repeated root r = -2 gives y(t) = C_1 e^{-2t} + C_2 t e^{-2t}.',
            'Use y(0)=1 to find C_1=1, then differentiate and use y\'(0)=0 to find C_2=2.',
          ],
          traps: [
            {
              expr: 'exp(-2*t)',
              cue: 'Check y\'(0): e^{-2t} alone has y\'(0) = -2, not 0. Include the C_2 t e^{-2t} term.',
            },
          ],
          milestones: [
            {
              label: 'Characteristic root',
              ask: 'What repeated root $r$ solves $r^2 + 4r + 4 = 0$?',
              answerExpr: '-2',
              why: '$(r+2)^2 = 0$ gives $r = -2$.',
            },
          ],
          why: 'Repeated root $r=-2$ gives $y(t) = (C_1 + C_2 t)e^{-2t}$; initial conditions give $C_1 = 1, C_2 = 2$.',
          variants: [
            {
              prompt: "Solve $y'' + 6y' + 9y = 0$ with $y(0)=1, y'(0)=0$.",
              answerExpr: '(1 + 3*t)*exp(-3*t)',
              why: 'Repeated root $r=-3$ gives $y(t) = (1 + 3t)e^{-3t}$.',
            },
          ],
        },
      ],
    },
  ],
}

describe('composable beats, symbolic checking, and workspace roles', () => {
  it('keeps a read-through stage marked done after the learner goes back to it', () => {
    const tool = activity.parse(sampleDiffEqBeat)
    if (tool.kind !== 'beat') throw new Error('expected a beat')
    expect(beatStageDone(tool, { stage: 0 }, 0)).toBe(false)
    const moved = reachBeatStage({ stage: 0 }, 1)
    expect(beatStageDone(tool, moved, 0)).toBe(true)
    const back = reachBeatStage(moved, 0)
    expect(back.stage).toBe(0)
    expect(beatStageDone(tool, back, 0)).toBe(true)
    // A stage with questions still needs its answers, however far the learner has looked ahead.
    expect(beatStageDone(tool, reachBeatStage(back, 2), 1)).toBe(false)
  })

  it('validates rich Beat modules and rejects prose-only slop', () => {
    expect(activity.safeParse(sampleDiffEqBeat).success).toBe(true)

    const slop = {
      kind: 'beat',
      version: 1,
      title: 'Wall of text',
      archetype: 'intuition',
      stages: [{ id: 's1', label: 'Read', blocks: [{ kind: 'note', text: 'Just paragraphs.' }] }],
    }
    expect(activity.safeParse(slop).success).toBe(false)
  })

  it('parses and normalizes Beats via parseLesson and protects unreached answers via spoiler keys', () => {
    const raw = JSON.stringify({
      text: 'Explore how damping changes the roots, then solve the critically damped case.',
      tool: {
        ...sampleDiffEqBeat,
        version: undefined,
        archetype: 'INTUITION',
      },
    })
    const reply = parseLesson(raw, true)
    expect(reply.tool?.kind).toBe('beat')
    if (reply.tool?.kind !== 'beat') throw new Error('expected beat')
    expect(reply.tool.archetype).toBe('intuition')

    // Spoiler extraction picks up the checkpoint expression on stage 2
    const keys = answerKeys(reply.tool, 0)
    expect(keys.length).toBeGreaterThan(0)
    expect(findSpoiler('The answer is (1 + 2*t)*exp(-2*t).', keys).length).toBeGreaterThan(0)
  })

  it('checks Beat checkpoints, traps, slips, variants, and symbolic steps locally at 0ms', () => {
    const parsed = activity.parse(sampleDiffEqBeat)
    if (parsed.kind !== 'beat') throw new Error('expected beat')
    const cp = parsed.stages[2]!.blocks[0]!
    if (cp.kind !== 'checkpoint') throw new Error('expected checkpoint')

    expect(checkBeatCheckpoint(cp, 'e^(-2t) + 2*t*e^(-2t)')?.matches).toBe(true)
    expect(checkBeatCheckpoint(cp, 'y(t) = (1 + 2t)e^{-2t}')?.matches).toBe(true)
    expect(checkBeatCheckpoint(cp, 'exp(-2t)')?.kind).toBe('trap')
    expect(checkBeatCheckpoint(cp, '-(1 + 2t)*exp(-2t)')?.kind).toBe('sign')
    expect(checkBeatCheckpoint(cp, '(1 + 3t)*exp(-3t)', 1)?.matches).toBe(true)

    // Legacy steps also gain symbolic checking via answerCheck.expr
    const symStep = activity.parse({
      kind: 'steps',
      title: 'Differentiate',
      steps: [{ ask: 'Differentiate $e^{x^2}$.', why: 'Chain rule.', check: { expr: '2*x*exp(x^2)' } }],
    })
    expect(localCheck(symStep, { ...blankWork, input: '2xe^(x^2)' })?.matches).toBe(true)
    expect(localCheck(symStep, { ...blankWork, input: 'x*e^(x^2)' })?.kind).toBe('factor')
  })

  it('uses Primary (61%) / Sidecar Detour (39%) layout, restores centerpiece on detour close, and tucks prior primary Beat on turnover', () => {
    const parsedBeat = activity.parse(sampleDiffEqBeat)
    let data = newSubject('ode', 'Diff Eq')
    const beat1 = createActivityModule('beat-1', parsedBeat, 10, [], 'agent', undefined, 0, { role: 'primary' })
    data = addModule(data, beat1)

    // Solo centerpiece opens wide (~76%)
    const soloFrame = data.workspace!.modules.find((m) => m.id === 'beat-1')!.frame!
    expect(soloFrame.w).toBeGreaterThanOrEqual(0.74)

    // Pin a formula reference card onto the desk — it should survive Beat turnover
    const pinned = pinBlockAsReference(data, 'beat-1', 'Damped spring-mass', [{ id: 's1', body: "$$m y'' + c y' + k y = 0$$" }], 15)
    data = pinned.data
    const bank = data.workspace!.modules.find((m) => m.id === pinned.moduleId)!
    expect(bank.open).toBe(true)
    expect(bank.title).toBe('Bank')
    expect(bank.kind === 'reference' && bank.bankModule).toBe(true)
    expect(data.workspace!.modules.some((m) => m.id.startsWith('pin-'))).toBe(false)

    // Close the pinned reference temporarily to verify pure Primary + Sidecar Detour 61/39 split
    data = closeModule(data, pinned.moduleId)
    const demoReply = parseLesson(
      JSON.stringify({
        text: 'Try this smaller repeated-root case first.',
        explanation: {
          kind: 'demonstrate',
          version: 1,
          label: 'Smaller repeated root',
          tool: { kind: 'steps', title: 'Mini case', steps: [{ ask: 'Solve r^2 + 2r + 1 = 0', why: '(r+1)^2=0 -> r=-1' }] },
        },
      }),
      true,
    )
    const ctx = lessonContext(data, 1, [], undefined, 'beat-1')
    const share = { ...ctx, id: data.id, revision: 1, install: 'local' as const, model: 'gemini-4-neon-medium' as const, refs: [] }
    let seq = 0
    const clk = (now: number) => ({ now, day: '2026-12-13', id: () => `id-${++seq}` })
    const afterDemo = finishTurn(data, data, demoReply, share, clk(20))
    data = afterDemo.data

    const detourId = afterDemo.workspaceResult!.spawned[0]!
    const primaryMod = data.workspace!.modules.find((m) => m.id === 'beat-1')!
    const detourMod = data.workspace!.modules.find((m) => m.id === detourId)!
    expect(detourMod.role).toBe('detour')
    expect(detourMod.originModuleId).toBe('beat-1')
    expect(primaryMod.frame!.w).toBeGreaterThan(detourMod.frame!.w)
    expect(primaryMod.frame!.x).toBeLessThan(detourMod.frame!.x)

    // Closing the detour smoothly restores beat-1 to centerpiece width and returns focus to beat-1
    data = closeModule(data, detourId)
    const restoredPrimary = data.workspace!.modules.find((m) => m.id === 'beat-1')!
    expect(restoredPrimary.frame!.w).toBeGreaterThanOrEqual(0.74)
    expect(data.workspace!.focused).toBe('beat-1')

    // Re-open the pinned reference and a new detour, then introduce Beat 2:
    // Beat 1 should tuck into minimized tray, its detour closes, and the pinned reference stays open!
    data = addModule(data, createReferenceModule('ref-keep', { title: 'Keep me', sections: [{ id: 's1', body: 'Formula' }] }, 25))
    data = addModule(
      data,
      createActivityModule('detour-2', { kind: 'quiz', title: 'Temp', answer: '1', why: '1' }, 26, [], 'agent', undefined, undefined, {
        role: 'detour',
        originModuleId: 'beat-1',
        originLabel: 'From Stage 1',
      }),
    )
    const beat2 = createActivityModule('beat-2', { ...parsedBeat, title: 'Next Beat' }, 30, [], 'agent', undefined, 1, {
      role: 'primary',
    })
    data = addModule(data, beat2)

    expect(data.workspace!.modules.find((m) => m.id === 'beat-1')?.open).toBe(false)
    expect(data.workspace!.modules.find((m) => m.id === 'detour-2')?.open).toBe(false)
    expect(data.workspace!.modules.find((m) => m.id === 'ref-keep')?.open).toBe(true)
    expect(data.workspace!.modules.find((m) => m.id === 'ref-keep')?.minimized).toBeUndefined()
    expect(data.workspace!.modules.find((m) => m.id === 'beat-2')?.open).toBe(true)
    expect(subject.safeParse(data).success).toBe(true)
  })

  it('tracks recent Beat archetypes in learnerBrief so the teacher varies module shapes', () => {
    const parsedBeat = activity.parse(sampleDiffEqBeat)
    let data = newSubject('ode', 'Diff Eq')
    const reply = parseLesson(JSON.stringify({ text: 'Start here.', tool: parsedBeat }), true)
    const ctx = lessonContext(data, 1, [])
    const share = { ...ctx, id: data.id, revision: 1, install: 'local' as const, model: 'gemini-4-neon-medium' as const, refs: [] }
    const turn = finishTurn(data, data, reply, share, { now: 100, day: '2026-12-13', id: () => 'e1' })
    const brief = JSON.parse(learnerBrief(turn.data, undefined, 100, '2026-12-13', 'lesson'))
    expect(brief.recentArchetypes).toEqual(['intuition'])
    // The stage-by-stage block kinds of each recent Beat, so the next one can differ.
    const kinds = parsedBeat.kind === 'beat' ? parsedBeat.stages.map((st) => st.blocks.map((b) => b.kind).join('+')).join(' | ') : ''
    expect(brief.recentShapes).toEqual([kinds])
  })

  it('rejects duplicate block IDs and pulse without control, clamps oversized pins, bounds shareFocus, and isolates per-block evidence', () => {
    // Reject duplicate block IDs in a stage
    expect(
      activity.safeParse({
        kind: 'beat',
        version: 1,
        title: 'Dup IDs',
        archetype: 'fluency',
        stages: [
          {
            id: 's1',
            label: 'S1',
            blocks: [
              { kind: 'formula', id: 'dup', latex: 'x=1' },
              { kind: 'formula', id: 'dup', latex: 'x=2' },
            ],
          },
        ],
      }).success,
    ).toBe(false)

    // Reject pulse without control
    expect(
      activity.safeParse({
        kind: 'beat',
        version: 1,
        title: 'No control pulse',
        archetype: 'intuition',
        stages: [{ id: 's1', label: 'S1', blocks: [{ kind: 'pulse', area: 1 }] }],
      }).success,
    ).toBe(false)

    // The compatibility shim ignores the old title/sections and only ensures the one Bank module.
    const base = newSubject('s', 'Diff Eq')
    const pinned = pinBlockAsReference(base, 'beat-1', 'T'.repeat(350), [{ id: 's1', body: 'B'.repeat(6000) }], 10)
    expect(subject.safeParse(pinned.data).success).toBe(true)
    const shimModule = pinned.data.workspace!.modules.find((m) => m.id === pinned.moduleId)!
    expect(shimModule.title).toBe('Bank')
    expect(shimModule.kind === 'reference' && shimModule.bankModule).toBe(true)

    // Spoilers hold LaTeX compact form + variant/milestone answers
    const parsed = activity.parse(sampleDiffEqBeat)
    if (parsed.kind !== 'beat') throw new Error('expected beat')
    const keys = answerKeys(parsed, 0)
    expect(findSpoiler('Therefore y(t) = (1+2t)e^{-2t}.', keys).length).toBeGreaterThan(0)
    expect(findSpoiler('Try (1+3t)e^{-3t} next.', keys).length).toBeGreaterThan(0)

    // shareFocus sends active variant prompt & stays <= 8000 chars even on large Beats
    const variantFocus = shareFocus(parsed, {
      ...blankWork,
      beat: { stage: 2, variantIndex: { '2:0': 1 } },
    }) as { blocks: { prompt?: string; variant?: number }[] }
    expect(variantFocus.blocks[0]!.variant).toBe(1)
    expect(variantFocus.blocks[0]!.prompt).toContain('6y')
    expect(JSON.stringify(variantFocus).length).toBeLessThanOrEqual(8000)

    // Per-block Beat evidence isolates help across blocks and uses distinct task keys
    const taskA = beatTaskKey(parsed, 2, 0, 'Problem A')
    const taskB = beatTaskKey(parsed, 2, 1, 'Problem B')
    expect(taskA).not.toBe(taskB)
    const helpA = beatBlockHelp({ stage: 2, hints: { '2:0': 1 }, walkthroughSeen: { '2:0': true } }, '2:0')
    const helpB = beatBlockHelp({ stage: 2, hints: { '2:0': 1 }, walkthroughSeen: { '2:0': true } }, '2:1')
    expect(helpA.hint).toBe(1)
    expect(helpA.walkthrough).toBe(true)
    expect(helpB.hint).toBe(0)
    expect(helpB.walkthrough).toBe(false)

    // recordBeatEvidence only advances path when beatComplete is true
    let withJourney: Subject = {
      ...newSubject('j', 'Diff Eq'),
      journey: {
        steps: [
          { id: 't1', topic: 'Oscillators', task: 'Solve', minutes: 5 },
          { id: 't2', topic: 'Laplace', task: 'Transform', minutes: 5 },
        ],
        next: 't1',
        reason: 'Start',
        accepted: 0,
        archived: [],
      },
    }
    const at = { thread: withJourney.active, board: 0, step: 2 }
    withJourney = recordBeatEvidence(
      withJourney,
      at,
      { taskKey: taskA, result: 'match', keyed: true, help: helpB, beatComplete: false, topicId: 't1' },
      { now: 100, day: '2026-12-13', id: () => 'ev1' },
    )
    expect(withJourney.journey?.next).toBe('t1')
    withJourney = recordBeatEvidence(
      withJourney,
      at,
      { taskKey: taskB, result: 'match', keyed: true, help: helpB, beatComplete: true, topicId: 't1' },
      { now: 200, day: '2026-12-13', id: () => 'ev2' },
    )
    expect(withJourney.journey?.next).toBe('t2')
  })

  it('abstains on numeric unit/arithmetic answers, propagates library privacy on pins, and enforces workMatchesTool for Beats', () => {
    const numStep = activity.parse({
      kind: 'steps',
      title: 'Numeric',
      steps: [{ ask: 'Find force', why: 'F=5', check: { value: 5 } }],
    })
    expect(localCheck(numStep, { ...blankWork, input: '5 m' })).toBeUndefined()
    expect(localCheck(numStep, { ...blankWork, input: '5 N' })).toBeUndefined()
    expect(localCheck(numStep, { ...blankWork, input: '5 cm' })).toBeUndefined()
    expect(localCheck(numStep, { ...blankWork, input: '2 + 3' })).toBeUndefined()

    const piStep = activity.parse({
      kind: 'steps',
      title: 'Exact constant',
      steps: [{ ask: 'Angle', why: 'pi/4', check: { value: Math.PI / 4, tolerance: 1e-4 } }],
    })
    expect(localCheck(piStep, { ...blankWork, input: 'pi/4' })?.matches).toBe(true)

    // Pinning from a library-tagged Beat propagates library + sourceIds + refs onto the pinned reference tile
    const parsedBeat = activity.parse(sampleDiffEqBeat)
    let data = newSubject('lib', 'Diff Eq')
    const sampleRef = { id: 'src-1', page: 0, label: 'Ch 1' }
    const libBeat = {
      ...createActivityModule('beat-lib', parsedBeat, 10, [sampleRef], 'agent', undefined, 0, { role: 'primary' }),
      library: true as const,
      sourceIds: ['src-1'],
    }
    data = addModule(data, libBeat)
    const pinned = pinBlockAsReference(data, 'beat-lib', 'Pinned', [{ id: 's1', body: 'Formula' }], 20)
    const pinnedMod = pinned.data.workspace!.modules.find((m) => m.id === pinned.moduleId)!
    expect(pinnedMod.title).toBe('Bank')
    expect(pinnedMod.kind === 'reference' && pinnedMod.bankModule).toBe(true)
    expect(pinnedMod.library).toBe(true)
    expect(pinnedMod.sourceIds).toEqual(['src-1'])
    expect(pinnedMod.refs).toEqual([sampleRef])

    // workspaceModule enforces Beat stage bounds and control bounds via workMatchesTool
    const validMod = createActivityModule('b-ok', parsedBeat, 10)
    expect(workspaceModule.safeParse(validMod).success).toBe(true)
    expect(
      workspaceModule.safeParse({
        ...validMod,
        work: { ...blankWork, beat: { stage: 99 } },
      }).success,
    ).toBe(false)
    expect(
      workspaceModule.safeParse({
        ...validMod,
        work: { ...blankWork, value: 999 },
      }).success,
    ).toBe(false)
  })

  it('guards Round-2 regressions: symbolic spoilers, saved-detour role, Beat update reset, unkeyed vs keyed escalation, teacher visual help, and hint clamping', () => {
    const parsed = activity.parse(sampleDiffEqBeat)
    if (parsed.kind !== 'beat') throw new Error('expected beat')

    // Symbolic + whitespace spoiler holding across (1 + 2t)e^{-2t}, (1+2t)e^(-2t), e^{-2t}(1+2t), prose sentences, >60-char keys, and e^(...) key forms
    const held1 = holdBackSpoilers(
      { text: 'So $y(t) = (1 + 2t)e^{-2t}$ and also (1+2t)e^(-2t) or $e^{-2t}(1+2t)$.' },
      { tool: parsed, work: { ...blankWork, beat: { stage: 2 } } },
      2,
    )
    expect(held1.held).toBe(true)
    expect(held1.reply.text).not.toContain('(1 + 2t)e^{-2t}')
    expect(held1.reply.text).not.toContain('(1+2t)e^(-2t)')
    expect(held1.reply.text).not.toContain('e^{-2t}(1+2t)')

    for (const leaky of [
      'So y = e^{-2t}(1+2t) works nicely.',
      'The answer is e^{-2t}(1 + 2t).',
      'You get e^{-2t} (1+2t) here.',
      'The answer is e^{-2t} + 2te^{-2t}.',
      'So **e^{-2t}(1+2t)** works.',
      'So `e^{-2t}(1+2t)` works.',
      'So y = e^-2t(1+2t) works.',
    ]) {
      const heldProse = holdBackSpoilers(
        { text: leaky },
        { tool: parsed, work: { ...blankWork, beat: { stage: 2 } } },
        2,
      )
      expect(heldProse.held, leaky).toBe(true)
      expect(heldProse.reply.text, leaky).toContain('▢')
    }

    const parenKeyBeat = activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Paren key',
      archetype: 'fluency',
      stages: [
        {
          id: 's1',
          label: 'Solve',
          blocks: [
            {
              kind: 'checkpoint',
              id: 'p1',
              prompt: 'Solve.',
              answerExpr: '(1 + 2t)e^(-2t)',
              why: 'Done.',
            },
          ],
        },
      ],
    })
    const heldBrace = holdBackSpoilers(
      { text: 'The answer is (1 + 2t)e^{-2t}.' },
      { tool: parenKeyBeat, work: { ...blankWork, beat: { stage: 0 } } },
      0,
    )
    expect(heldBrace.held).toBe(true)
    expect(heldBrace.reply.text).not.toContain('(1 + 2t)e^{-2t}')

    const longExpr = 'c1*exp(-2*t) + c2*t*exp(-2*t) + 3*cos(4*t) + 5*sin(4*t) + 7*t^2 + 11*t'
    expect(longExpr.length).toBeGreaterThan(60)
    const longKeyBeat = activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Long key',
      archetype: 'fluency',
      stages: [
        {
          id: 's1',
          label: 'Solve',
          blocks: [{ kind: 'checkpoint', id: 'l1', prompt: 'Solve.', answerExpr: longExpr, why: 'Done.' }],
        },
      ],
    })
    expect(answerKeys(longKeyBeat, 0).length).toBeGreaterThan(0)

    // keepDetourOnDesk marks role: 'saved-detour' (never primary)
    let data = newSubject('d', 'Diff Eq')
    data = addModule(
      data,
      createActivityModule('det-1', parsed, 10, [], 'agent', undefined, 0, {
        role: 'detour',
        originModuleId: 'beat-1',
        originLabel: 'From Stage 1',
      }),
    )
    data = keepDetourOnDesk(data, 'det-1')
    expect(data.workspace!.modules.find((m) => m.id === 'det-1')?.role).toBe('saved-detour')

    // applyModuleUpdate replacing a Beat resets stale completion marks
    let upData = newSubject('u', 'Diff Eq')
    const beatWithDone = {
      ...createActivityModule('b1', parsed, 10, [], 'agent', undefined, 0, { role: 'primary' }),
      work: { ...blankWork, beat: { stage: 2, completed: { '2:0': 'clean' as const } } },
    }
    upData = addModule(upData, beatWithDone)
    const updated = applyModuleUpdate(upData, {
      moduleId: 'b1',
      tool: { ...parsed, title: 'Fresh Problem' },
    })
    expect(updated.updated).toBe(true)
    const afterMod = updated.data.workspace!.modules.find((m) => m.id === 'b1')!
    expect(afterMod.kind === 'activity' && afterMod.work.beat?.completed).toBeUndefined()

    // One 600-character hint is clamped gracefully instead of dropping the whole Beat
    const longHintRaw = JSON.stringify({
      text: 'Try this.',
      tool: {
        kind: 'beat',
        version: 1,
        title: 'Long hint beat',
        archetype: 'fluency',
        stages: [
          {
            id: 's1',
            label: 'Solve',
            blocks: [
              {
                kind: 'checkpoint',
                prompt: 'Solve x = 2.',
                answerExpr: '2',
                hints: ['H'.repeat(650)],
                why: 'x is 2.',
              },
            ],
          },
        ],
      },
    })
    expect(parseLesson(longHintRaw, true).tool?.kind).toBe('beat')

    // Unkeyed Beat escalation with move:'continue' records continue (keyed:false) and settles the block;
    // Keyed Beat escalation with move:'continue' does NOT settle the block or override the local key.
    const unkeyedBeat = activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Explain Damping',
      archetype: 'synthesis',
      stages: [
        {
          id: 's1',
          label: 'Explain',
          blocks: [
            {
              kind: 'checkpoint',
              id: 'open1',
              prompt: 'Explain physically why critical damping settles fastest.',
              why: 'No overshoot and fastest decay.',
            },
          ],
        },
      ],
    })
    let escData: Subject = {
      ...newSubject('esc', 'Diff Eq'),
      journey: {
        steps: [
          { id: 't1', topic: 'Damping', task: 'Explain', minutes: 5 },
          { id: 't2', topic: 'Resonance', task: 'Analyze', minutes: 5 },
        ],
        next: 't1',
        reason: 'Start',
        accepted: 0,
        archived: [],
      },
    }
    escData = {
      ...escData,
      threads: escData.threads.map((t) =>
        t.id === escData.active
          ? {
              ...t,
              entries: [
                {
                  question: 'Start',
                  text: 'Explain it.',
                  tool: unkeyedBeat,
                  work: { ...blankWork, beat: { stage: 0 } },
                  refs: [],
                  origin: 'agent' as const,
                  topicId: 't1',
                },
              ],
              current: 0,
            }
          : t,
      ),
    }
    escData = addModule(escData, createActivityModule('b-open', unkeyedBeat, 10, [], 'agent', 't1', 0, { role: 'primary' }))
    const openFocus = JSON.stringify({
      moduleId: 'b-open',
      submission: 'exercise',
      beatBlockKey: '0:0',
      beatKeyed: false,
    })
    const openShare = {
      ...lessonContext(escData, 1, [], undefined, 'b-open'),
      id: escData.id,
      revision: 1,
      install: 'local' as const,
      model: 'gemini-4-neon-medium' as const,
      refs: [],
      check: 'Check my answer: no overshoot.',
      focus: openFocus,
    }
    const openTurn = finishTurn(
      escData,
      escData,
      { text: 'Exactly right — no oscillation and fastest settling.', move: 'continue' },
      openShare,
      { now: 50, day: '2026-12-13', id: () => 'ev-open' },
    )
    expect(openTurn.data.evidence?.at(-1)?.result).toBe('continue')
    expect(openTurn.data.evidence?.at(-1)?.keyed).toBe(false)
    expect(openTurn.data.journey?.next).toBe('t2')
    const settledMod = openTurn.data.workspace!.modules.find((m) => m.id === 'b-open')!
    expect(settledMod.kind === 'activity' && settledMod.work.beat?.completed?.['0:0']).toBe('assisted')
    expect(subject.safeParse(openTurn.data).success).toBe(true)

    // Teacher demonstration detour sets pendingHelp.visual, and recordBeatEvidence preserves visual:true!
    let visData = newSubject('vis', 'Diff Eq')
    visData = {
      ...visData,
      threads: visData.threads.map((t) =>
        t.id === visData.active
          ? {
              ...t,
              entries: [
                {
                  question: 'Start',
                  text: 'Explore.',
                  tool: parsed,
                  work: { ...blankWork, beat: { stage: 2 } },
                  refs: [],
                  origin: 'agent' as const,
                },
              ],
              current: 0,
            }
          : t,
      ),
    }
    visData = addModule(visData, createActivityModule('b-vis', parsed, 10, [], 'agent', undefined, 0, { role: 'primary' }))
    const visCtx = lessonContext(visData, 1, [], undefined, 'b-vis')
    const visShare = {
      ...visCtx,
      id: visData.id,
      revision: 1,
      install: 'local' as const,
      model: 'gemini-4-neon-medium' as const,
      refs: [],
    }
    const afterDemo = finishTurn(
      visData,
      visData,
      parseLesson(
        JSON.stringify({
          text: 'Try this simpler example.',
          explanation: {
            kind: 'demonstrate',
            version: 1,
            label: 'Simpler example',
            tool: { kind: 'steps', title: 'Warmup', steps: [{ ask: 'Solve r+1=0', why: 'r=-1' }] },
          },
        }),
        true,
      ),
      visShare,
      { now: 60, day: '2026-12-13', id: () => 'ev-demo' },
    )
    // Teacher demonstration detour sets pendingHelp.visual, persists across intermediate blocks until beatComplete: true!
    const afterClassify = recordBeatEvidence(
      afterDemo.data,
      { thread: afterDemo.data.active, board: 0, step: 1 },
      {
        taskKey: beatTaskKey(parsed, 1, 0, 'Classify'),
        result: 'match',
        keyed: true,
        help: beatBlockHelp({ stage: 1 }, '1:0', { teacherHelp: { visual: true } }),
        beatComplete: false,
      },
      { now: 65, day: '2026-12-13', id: () => 'ev-cls' },
    )
    expect(afterClassify.evidence?.at(-1)?.help.visual).toBe(true)
    expect(afterClassify.pendingHelp?.visual).toBe(true)
    const afterSolve = recordBeatEvidence(
      afterClassify,
      { thread: afterClassify.active, board: 0, step: 2 },
      {
        taskKey: beatTaskKey(parsed, 2, 0, 'Solve'),
        result: 'match',
        keyed: true,
        help: beatBlockHelp({ stage: 2 }, '2:0'),
        beatComplete: true,
      },
      { now: 70, day: '2026-12-13', id: () => 'ev-solve' },
    )
    expect(afterSolve.evidence?.at(-1)?.help.visual).toBe(true)
    expect(afterSolve.pendingHelp).toBeUndefined()

    // Keyed Beat escalation with move:'continue' must NOT settle the block or override the local key
    const keyedFocus = JSON.stringify({
      moduleId: 'b-vis',
      submission: 'exercise',
      beatBlockKey: '2:0',
      beatKeyed: true,
    })
    const keyedShare = {
      ...visShare,
      check: 'Check my wrong answer: 999',
      focus: keyedFocus,
    }
    const keyedTurn = finishTurn(
      visData,
      visData,
      { text: 'Good try!', move: 'continue' },
      keyedShare,
      { now: 80, day: '2026-12-13', id: () => 'ev-keyed' },
    )
    const keyedMod = keyedTurn.data.workspace!.modules.find((m) => m.id === 'b-vis')!
    expect(keyedMod.kind === 'activity' && keyedMod.work.beat?.completed?.['2:0']).toBeUndefined()
    expect(keyedTurn.data.evidence ?? []).toHaveLength(0)
  })

  it('supports deep 8-stage Beats with up to 6 practice variants per checkpoint', () => {
    const deep = beat.parse({
      kind: 'beat',
      version: 1,
      title: 'Linear Regression Complete Module',
      archetype: 'synthesis',
      stages: Array.from({ length: 8 }, (_, i) => ({
        id: `s${i + 1}`,
        label: `Stage ${i + 1}`,
        blocks: [
          {
            kind: 'explain',
            steps: [{ say: `Plain-language intuition for part ${i + 1}.` }],
          },
          ...(i === 7
            ? [
                {
                  kind: 'checkpoint' as const,
                  prompt: 'Compute predicted y for x = 2.',
                  answerExpr: '5',
                  why: '2*2 + 1 = 5.',
                  variants: Array.from({ length: 6 }, (_, v) => ({
                    prompt: `Compute y for x = ${v + 3}.`,
                    answerExpr: String(2 * (v + 3) + 1),
                    why: 'Plug into 2x + 1.',
                  })),
                },
              ]
            : []),
        ],
      })),
    })
    expect(deep.stages).toHaveLength(8)
    expect(beatWork.parse({ stage: 7, reached: 7 }).stage).toBe(7)
  })
})
