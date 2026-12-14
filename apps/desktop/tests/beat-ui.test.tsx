import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, test, vi } from 'vitest'
import { addModule, beatBlockKey, beatMilestoneKey, createActivityModule, foldIntoBeat, newSubject } from '../src/app'
import { activity, bankEntry, blankWork, subject, type BankEntry, type Beat, type StudioPort, type Subject, type Work } from '../src/contracts'
import { BeatView } from '../src/ui/BeatView'
import { MathBench } from '../src/ui/MathBench'
import { isMac } from '../src/ui/platform'
import { StudyRoom } from '../src/ui/StudyRoom'

const diffEqBeat = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'Damped Harmonic Oscillators',
  archetype: 'intuition',
  control: { label: 'Damping c', min: 0, max: 6, start: 2, step: 0.5 },
  stages: [
    {
      id: 'explore',
      label: 'Formula & Regime',
      blocks: [
        {
          kind: 'formula',
          id: 'eq1',
          title: 'Spring-mass equation',
          latex: "m y'' + c y' + k y = 0",
          parts: [
            { symbol: 'c', label: 'Damping', role: 'Opposes velocity', color: 'gold', note: 'Controls decay vs oscillation.' },
          ],
          readout: { label: 'Discriminant', formula: ['t', 2, '^', 16, '-'] },
        },
        {
          kind: 'table',
          id: 'regimes',
          title: 'Damping regimes',
          columns: ['Regime', 'Condition'],
          rows: [
            { cells: ['Underdamped', 'c < 4'], activeWhen: { formula: ['t'], min: 0, max: 3.99 } },
            { cells: ['Critically damped', 'c = 4'], activeWhen: { formula: ['t'], min: 4, max: 4 } },
          ],
        },
      ],
    },
    {
      id: 'diagnose',
      label: 'Method & Error',
      blocks: [
        {
          kind: 'classify',
          id: 'cls1',
          prompt: 'Pick the right method.',
          categories: ['Separable', 'Characteristic eq'],
          items: [
            { id: 'i1', text: "y' = 2xy", category: 'Separable', cue: 'Variables separate cleanly.' },
          ],
        },
        {
          kind: 'spot-error',
          id: 'err1',
          prompt: 'Tap the broken line.',
          lines: [
            { expr: "x y' + 2y = x^3", label: 'Given' },
            { expr: 'P(x) = 2', label: 'Read P(x)' },
          ],
          errorLine: 2,
          explanation: 'Divide by x first so P(x) = 2/x.',
        },
      ],
    },
    {
      id: 'solve',
      label: 'Solve on Paper',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: "Solve $y'' + 4y' + 4y = 0, y(0)=1, y'(0)=0$.",
          answerExpr: '(1 + 2*t)*exp(-2*t)',
          hints: ['Write the characteristic equation r^2 + 4r + 4 = 0.'],
          traps: [
            { expr: 'exp(-2*t)', cue: 'Include the C_2 t e^{-2t} term for repeated roots.' },
          ],
          milestones: [
            {
              label: 'Repeated root',
              ask: 'What root solves r^2 + 4r + 4 = 0?',
              answerExpr: '-2',
              why: '(r+2)^2 = 0 gives r = -2.',
            },
          ],
          why: 'Repeated root r = -2 gives y(t) = (1 + 2t)e^{-2t}.',
          variants: [
            {
              prompt: "Solve $y'' + 6y' + 9y = 0, y(0)=1, y'(0)=0$.",
              answerExpr: '(1 + 3*t)*exp(-3*t)',
              why: 'Repeated root r = -3 gives y(t) = (1 + 3t)e^{-3t}.',
              milestones: [
                {
                  label: 'Repeated root',
                  ask: 'What root solves r^2 + 6r + 9 = 0?',
                  answerExpr: '-3',
                  why: 'NEW_VARIANT_WHY: (r+3)^2 = 0 gives r = -3.',
                },
              ],
            },
          ],
        },
      ],
    },
  ],
})

function makePort(teachImpl: StudioPort['teach'], onSave?: (s: Subject) => void): StudioPort {
  let rev = 1
  return {
    list: async () => [],
    load: async () => {
      throw new Error('unused')
    },
    save: async (s) => {
      onSave?.(s)
      return ++rev
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready',
    preview: async (_share) => JSON.stringify({ subject: 'Diff Eq', question: 'preview' }),
    teach: teachImpl,
    cancel: async () => {},
  }
}

function makeSubjectWithBeat(): Subject {
  let data = newSubject('ode-1', 'Differential Equations')
  const mod = createActivityModule('beat-1', diffEqBeat, 10, [], 'agent', undefined, 0, { role: 'primary' })
  data = addModule(data, mod)
  return data
}

describe('BeatView and Sidecar Detour UX inside StudyRoom', () => {
  it('runs a full multi-stage math Beat locally at 0ms, preserves hint != independence, and supports Pin-to-Desk + Sidecar Detour', async () => {
    const user = userEvent.setup()
    let lastSaved: Subject | undefined
    const teach = vi.fn(async (_share, approved) => {
      if (approved.includes('next adaptive Beat') || _share.check === undefined) {
        return JSON.stringify({
          text: 'Here is the next adaptive Beat.',
          tool: {
            kind: 'beat',
            version: 1,
            title: 'Overdamped Oscillators',
            archetype: 'fluency',
            stages: [
              {
                id: 's1',
                label: 'Formula',
                blocks: [{ kind: 'formula', id: 'f1', title: 'Overdamped', latex: 'y = C_1 e^{r_1 t} + C_2 e^{r_2 t}' }],
              },
            ],
          },
        })
      }
      return JSON.stringify({
        text: 'Try this quick repeated-root warm-up.',
        explanation: {
          kind: 'demonstrate',
          version: 1,
          label: 'Mini repeated root',
          tool: { kind: 'steps', title: 'Mini repeated root', steps: [{ ask: 'Solve r^2 + 2r + 1 = 0', why: 'r = -1' }] },
        },
      })
    })
    const port = makePort(teach, (s) => {
      lastSaved = s
    })
    const initial = makeSubjectWithBeat()
    const saves = new Map<string, () => Promise<number | null>>()

    render(
      <StudyRoom
        port={port}
        saves={saves}
        working={() => {}}
        visible
        notify={() => {}}
        initial={{ data: initial, revision: 1 }}
        model="gemini-4-neon-medium"
        install="local"
        setup={() => {}}
        home={() => {}}
      />,
    )

    // Stage 1: Formula anatomy term click & Add to bank (zero LLM calls)
    // The term in the equation itself explains what it is (no chip row).
    await user.click(document.querySelector<HTMLElement>('.eq-math [data-part="0"]')!)
    expect(document.querySelector('.eq-tip')?.textContent).toMatch(/Opposes velocity/i)

    const addButtons = screen.getAllByRole('button', { name: /Add to bank/i })
    await user.click(addButtons[0]!)
    expect(await screen.findByRole('article', { name: 'Spring-mass equation' })).toBeInTheDocument()

    // Navigate to Stage 2 via Beat Rail (0ms)
    const beatRail = screen.getByRole('navigation', { name: 'Beat stages' })
    await user.click(within(beatRail).getByRole('button', { name: /Method & Error/i }))
    await user.click(screen.getByRole('button', { name: 'Separable' }))
    expect(screen.getByText(/Variables separate cleanly/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Read P\(x\)/i }))
    expect(screen.getByText(/Line 2 is the break/i)).toBeInTheDocument()

    // Navigate to Stage 3: Paper-first checkpoint
    await user.click(within(beatRail).getByRole('button', { name: /Solve on Paper/i }))
    const answerBox = screen.getByLabelText('Final answer')

    // Trigger concept trap at 0ms
    await user.type(answerBox, 'exp(-2t)')
    await user.click(screen.getByRole('button', { name: /^Check$/i }))
    expect(screen.getByText(/Include the/i)).toBeInTheDocument()

    // Open 0ms Hint and intermediate milestone accordion
    await user.click(screen.getByRole('button', { name: /^Hint$/i }))
    expect(screen.getByText(/characteristic equation/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Check intermediate steps/i }))
    const msInput = screen.getByLabelText('Repeated root')
    const msItem = msInput.closest('li')!
    // Typing unparseable prose on a keyed milestone must NOT reveal why for free
    await user.type(msInput, 'no idea at all')
    await user.click(within(msItem).getByRole('button', { name: /^Check$/i }))
    expect(within(msItem).queryByText(/gives r = -2/i)).not.toBeInTheDocument()
    await user.clear(msInput)
    await user.type(msInput, '-2')
    await user.click(within(msItem).getByRole('button', { name: /^Check$/i }))
    expect(within(msItem).getByText(/Matches the key/i)).toBeInTheDocument()

    // Submit equivalent algebraic form after hint via Enter -> "With help" (never Independent!)
    await user.clear(answerBox)
    await user.type(answerBox, 'e^(-2t) + 2*t*e^(-2t){Enter}')
    expect(screen.getByText(/^With help$/i)).toBeInTheDocument()
    expect(screen.getByText(/Solved with help/i)).toBeInTheDocument()

    // Zero teacher turns were needed for the entire Beat so far!
    expect(teach).not.toHaveBeenCalled()

    // Try a fresh one unaided -> verify old milestone state and NEW_VARIANT_WHY do NOT leak!
    const freshBtns = screen.getAllByRole('button', { name: /Try a fresh one unaided/i })
    await user.click(freshBtns[0]!)
    await user.click(screen.getByRole('button', { name: /Check intermediate steps/i }))
    expect(screen.getByLabelText('Repeated root')).toHaveValue('')
    expect(screen.queryByText(/NEW_VARIANT_WHY/i)).not.toBeInTheDocument()

    // Solve Variant 1 cleanly -> "Unaided" and verify persisted evidence integrity
    const freshInput = screen.getByLabelText('Final answer')
    await user.type(freshInput, '(1 + 3t)e^(-3t){Enter}')
    expect(screen.getByText(/^Unaided$/i)).toBeInTheDocument()
    expect(screen.getByText(/Solved cleanly unaided/i)).toBeInTheDocument()
    expect(teach).not.toHaveBeenCalled()

    await saves.get(initial.id)?.()
    const stage2Matches = (lastSaved?.evidence ?? []).filter((r) => r.step === 2 && r.result === 'match')
    expect(stage2Matches).toHaveLength(2)
    expect(stage2Matches[0]!.help.hint).toBeGreaterThan(0)
    expect(stage2Matches[1]!.help.hint).toBe(0)
    expect(stage2Matches[1]!.task).not.toBe(stage2Matches[0]!.task)

    // Now test Point-to-Ask -> Sidecar Detour pull-in -> Done!
    const beatTile = screen.getByRole('article', { name: 'Damped Harmonic Oscillators' })
    const askBtns = within(beatTile).getAllByRole('button', { name: /Ask about/i })
    await user.click(askBtns[0]!)
    const inlineAsk = screen.getByLabelText('Question about Damped Harmonic Oscillators')
    expect(inlineAsk).toHaveValue('')
    await user.type(inlineAsk, 'Why do repeated roots need a t factor?')
    await user.click(screen.getByRole('button', { name: 'Send question' }))

    expect(teach).toHaveBeenCalledTimes(1)
    const detourTile = await screen.findByRole('article', { name: 'Mini repeated root' })
    expect(within(detourTile).getByText(/From Stage 3/i)).toBeInTheDocument()
    expect(within(detourTile).getByRole('button', { name: /^Done$/i })).toBeInTheDocument()

    // Interacting inside the detour must keep the saved Subject schema-valid (never corrupting entry.work)
    const detourInput = within(detourTile).getByLabelText(/Your reasoning/i)
    await user.type(detourInput, 'r = -1')
    await saves.get(initial.id)?.()
    expect(subject.safeParse(lastSaved).success).toBe(true)

    // Close the detour -> Beat stays intact with its completed state
    await user.click(within(detourTile).getByRole('button', { name: /^Done$/i }))
    expect(screen.queryByRole('article', { name: 'Mini repeated root' })).not.toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Damped Harmonic Oscillators' })).toBeInTheDocument()

    // Click Next beat -> spawns the new Beat on the desk (even a pure visual/formula Beat shows its wrap-up footer!)
    await user.click(screen.getByRole('button', { name: /Next beat/i }))
    const nextBeatTile = await screen.findByRole('article', { name: 'Overdamped Oscillators' })
    expect(within(nextBeatTile).getByText(/Ready for the next step/i)).toBeInTheDocument()
  }, 15_000)
})

describe('Beat text', () => {
  it('renders math in block titles, step tags and choices, and keeps a read-through stage marked after going back', async () => {
    const tool = activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Separable IVPs',
      archetype: 'intuition',
      stages: [
        {
          id: 'worked',
          label: 'Worked example',
          blocks: [
            {
              kind: 'derivation',
              id: 'd1',
              title: 'Solve $\\frac{dy}{dt} = -3ty^2$',
              lines: [{ expr: 'y^{-2}\\,dy = -3t\\,dt', rule: 'Apply $y(0) = \\frac{1}{2}$', why: 'Divide by $y^2$.' }],
            },
          ],
        },
        {
          id: 'try',
          label: 'Your turn',
          blocks: [
            {
              kind: 'classify',
              id: 'c1',
              prompt: 'Which kind?',
              categories: ['$y = 0$ equilibrium', 'Separable'],
              items: [{ id: 'i1', text: "y' = ty", category: 'Separable', cue: 'It splits.' }],
            },
          ],
        },
      ],
    })
    if (tool.kind !== 'beat') throw new Error('expected a beat')
    let work: Work = { ...blankWork, beat: { stage: 0 } }
    const props = {
      identity: 'b',
      tool,
      change: (next: Partial<Work>) => {
        work = { ...work, ...next }
      },
      ask: () => {},
      onAddToBank: () => 'refused' as const,
      onEvidence: () => {},
      onEscalate: () => {},
    }
    const view = render(<BeatView {...props} work={work} />)
    const title = screen.getByText((_, el) => el?.classList.contains('beat-block-tag') ?? false)
    expect(title.querySelector('.formula')).not.toBeNull()
    expect(title.textContent).not.toContain('$')
    const rule = view.container.querySelector('.beat-rule-tag')!
    expect(rule.querySelector('.formula')).not.toBeNull()
    expect(rule.textContent).not.toContain('$')
    const stage = (n: number) => view.container.querySelector(`.beat-rail-step[aria-label^="Stage ${n}:"]`)!

    await userEvent.setup().click(stage(2))
    view.rerender(<BeatView {...props} work={work} />)
    expect(stage(1).getAttribute('aria-label')).toBe('Stage 1: Worked example (completed)')
    expect(view.container.querySelector('.beat-cat-chip .formula')).not.toBeNull()
    await userEvent.setup().click(stage(1))
    view.rerender(<BeatView {...props} work={work} />)
    expect(work.beat?.stage).toBe(0)
    expect(stage(1).getAttribute('aria-label')).toBe('Stage 1: Worked example (completed)')
  })
})

describe('Beat explanations', () => {
  const renderBeat = (blocks: unknown[]) => {
    const tool = activity.parse({ kind: 'beat', version: 1, title: 'Equilibria', archetype: 'intuition', stages: [{ id: 's1', label: 'Look', blocks }] })
    if (tool.kind !== 'beat') throw new Error('expected a beat')
    const work: Work = { ...blankWork, beat: { stage: 0 } }
    return render(
      <BeatView
        identity="b"
        tool={tool}
        work={work}
        change={() => {}}
        ask={() => {}}
        onAddToBank={() => 'refused' as const}
        onEvidence={() => {}}
        onEscalate={() => {}}
      />,
    )
  }

  test('a sheet folded into a Beat renders its Markdown and display math, not raw markup', () => {
    const tool = foldIntoBeat(
      activity.parse({ kind: 'beat', version: 1, title: 'T', archetype: 'intuition', stages: [{ id: 's1', label: 'Look', blocks: [{ kind: 'formula', id: 'f', latex: 'y' }] }] }) as Beat,
      { reference: { title: 'Cheat sheet', sections: [{ heading: 'Rules', body: '**Separate** first.\n\n- one\n- two\n\n$$\\int y\\,dy$$' }] } },
    ).tool
    const view = render(
      <BeatView identity="b" tool={tool} work={{ ...blankWork, beat: { stage: 1 } }} change={() => {}} ask={() => {}} onAddToBank={() => 'refused' as const} onEvidence={() => {}} onEscalate={() => {}} />,
    )
    const note = view.container.querySelector('.beat-visual.kind-note')!
    expect(note.querySelector('strong')?.textContent).toBe('Separate')
    expect(note.querySelectorAll('[role="listitem"]')).toHaveLength(2)
    expect(note.querySelector('.formula')).not.toBeNull()
    expect(note.textContent).not.toMatch(/\*\*|\$\$/)
  })

  test('each derivation line shows its reason without a click', () => {
    const view = renderBeat([{ kind: 'derivation', id: 'd1', lines: [{ expr: 'dy/y = 2\\,dt', rule: 'Separate', why: 'Each side integrates on its own.' }] }])
    expect(view.container.querySelector('.beat-deriv-why')?.textContent).toContain('Each side integrates on its own.')
  })

  test('a phase line draws its arrows and names each equilibrium from the equation', () => {
    const view = renderBeat([{ kind: 'phase-line', id: 'pl1', equation: "y' = y(y-2)", f: 'y*(y-2)', points: [0, 2] }])
    const items = [...view.container.querySelectorAll('.beat-phase li')].map((li) => li.getAttribute('data-kind'))
    // Top of the line (largest y) first.
    expect(items).toEqual(['up', 'unstable', 'down', 'stable', 'up'])
    expect(view.container.querySelector('.beat-phase')?.textContent).toMatch(/unstable/)
  })

  test('a phase line that contradicts its equation is held back with a note, never drawn wrong', () => {
    const view = renderBeat([{ kind: 'phase-line', id: 'pl1', equation: "y' = y(y-2)", f: 'y*(y-2)', points: [0, 1] }])
    expect(view.container.querySelector('.beat-phase')).toBeNull()
    expect(view.container.querySelector('.beat-phase-unavailable')).not.toBeNull()
  })
})

describe('Guided explanation', () => {
  test('unfolds one idea at a time, waits for a quick tap, and moves the slider and spotlight with it', async () => {
    const tool = activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Doubling',
      archetype: 'intuition',
      control: { label: 'Time', min: 0, max: 4, start: 0, step: 1 },
      stages: [
        {
          id: 's1',
          label: 'Why it doubles',
          blocks: [
            {
              kind: 'explain',
              id: 'x1',
              steps: [
                { say: 'Each hour the population **doubles**, so growth feeds on itself.', at: 1 },
                { say: 'Look at the curve at $t=3$.', at: 3, target: 2, ask: { prompt: 'How many at $t=3$?', choices: ['6', '8'], answer: '8', why: '$2^3 = 8$.' } },
                { say: 'That is exponential growth.' },
              ],
            },
            { kind: 'curve', label: 'Population', x: [0, 4], y: [0, 16], formula: [2, 'x', '^'] },
          ],
        },
      ],
    })
    if (tool.kind !== 'beat') throw new Error('expected a beat')
    let work: Work = { ...blankWork, beat: { stage: 0 } }
    const props = {
      identity: 'b',
      tool,
      change: (next: Partial<Work>) => {
        work = { ...work, ...next }
      },
      ask: () => {},
      onAddToBank: () => 'refused' as const,
      onEvidence: vi.fn(),
      onEscalate: () => {},
    }
    const view = render(<BeatView {...props} work={work} />)
    const user = userEvent.setup()
    const steps = () => view.container.querySelectorAll('.beat-explain-steps li')
    expect(steps()).toHaveLength(1)
    expect(view.container.querySelector('.beat-explain-say strong')?.textContent).toBe('doubles')
    expect(work.value).toBe(1)

    await user.click(view.container.querySelector<HTMLElement>('.beat-explain-next')!)
    view.rerender(<BeatView {...props} work={work} />)
    expect(steps()).toHaveLength(2)
    expect(work.value).toBe(3)
    // The curve the step talks about is spotlit.
    expect(view.container.querySelectorAll('.beat-block')[1]!.classList.contains('teacher-point')).toBe(true)
    // The next idea waits for an answer; a wrong tap shows why and still moves on, with no evidence.
    expect(view.container.querySelector<HTMLButtonElement>('.beat-explain-next')!.disabled).toBe(true)
    await user.click([...view.container.querySelectorAll<HTMLElement>('.beat-explain-choice')].find((b) => b.textContent === '6')!)
    view.rerender(<BeatView {...props} work={work} />)
    expect(view.container.querySelector('.beat-explain-why')?.textContent).toContain('Not quite.')
    expect(props.onEvidence).not.toHaveBeenCalled()
    await user.click(view.container.querySelector<HTMLElement>('.beat-explain-next')!)
    view.rerender(<BeatView {...props} work={work} />)
    expect(steps()).toHaveLength(3)
    expect(view.container.querySelector('.beat-explain-done')).not.toBeNull()
    expect(work.beat).toMatchObject({ explained: { '0:0': 2 }, taps: { '0:0:1': '6' } })
  })
})

describe('Add to bank from a formula or table block', () => {
  function bankSubject(role: 'primary' | 'detour' = 'primary'): Subject {
    const data = addModule(
      newSubject('ode-1', 'Differential Equations'),
      createActivityModule('beat-1', diffEqBeat, 10, [], 'agent', 't1', 0, { role }),
    )
    return {
      ...data,
      journey: {
        steps: [{ id: 't1', topic: 'Damped oscillations', task: 'Explain damping', minutes: 10 }],
        next: 't1',
        reason: 'Start with the oscillator.',
        accepted: 0,
        archived: [],
      },
    }
  }

  function drawRoom(data: Subject) {
    let lastSaved: Subject | undefined
    let saveCount = 0
    const teach = vi.fn(async () => {
      throw new Error('The teacher must not be contacted.')
    })
    const port = makePort(teach, (s) => {
      lastSaved = s
      saveCount++
    })
    render(
      <StudyRoom
        port={port}
        saves={new Map()}
        working={() => {}}
        visible
        notify={() => {}}
        initial={{ data, revision: 1 }}
        model="gemini-4-neon-medium"
        install="local"
        setup={() => {}}
        home={() => {}}
      />,
    )
    return { teach, port, saved: () => lastSaved, saveCount: () => saveCount }
  }

  // Add to bank pins the entry in the subject's one Bank module rather than a card per block.
  // A test asking whether a block was pinned must name the entry and see its pinned flag,
  // not merely find that some Bank module exists.
  const bankModule = (data: Subject | undefined) =>
    (data?.workspace?.modules ?? []).find((m) => m.kind === 'reference' && m.bankModule)
  const pinnedReference = (data: Subject | undefined, title: string) =>
    !!bankModule(data) &&
    (data?.bank ?? []).some((entry) => entry.title === title && entry.pinned === true)
  const pinnedReferences = (data: Subject | undefined, title: string) => {
    const mod = bankModule(data)
    const entries = (data?.bank ?? []).filter((entry) => entry.title === title && entry.pinned === true)
    return mod && entries.length ? entries : []
  }

  function benchSubject(tool: Beat, bank?: Subject['bank']): Subject {
    const data = addModule(
      newSubject('ode-2', 'Differential Equations'),
      createActivityModule('beat-2', tool, 10, [], 'agent', 't1', 0),
    )
    return {
      ...data,
      ...(bank ? { bank } : {}),
      journey: {
        steps: [{ id: 't1', topic: 'Damped oscillations', task: 'Explain damping', minutes: 10 }],
        next: 't1',
        reason: 'Start with the oscillator.',
        accepted: 0,
        archived: [],
      },
    }
  }

  function formulaBench(latex: string, title?: string, other = 'z = y + 1'): Beat {
    const tool = activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Operator bench',
      archetype: 'intuition',
      stages: [
        {
          id: 's1',
          label: 'Two formulas',
          blocks: [
            { kind: 'formula', id: 'f1', latex, ...(title ? { title } : {}) },
            { kind: 'formula', id: 'f2', latex: other },
          ],
        },
      ],
    })
    if (tool.kind !== 'beat') throw new Error('expected a beat')
    return tool
  }

  // Find a bank button by its own label. Role-name matching in jsdom walks every button's
  // accessible name, which trips over some long card text; the label is the contract here.
  const bankButton = (name: string) =>
    screen.getAllByRole('button').find((button) => button.getAttribute('aria-label') === name)

  const storedEntry = (over: Partial<BankEntry> = {}) =>
    bankEntry.parse({
      id: 'b1',
      kind: 'formula',
      title: 'Earlier wording',
      body: 'a = b + c',
      source: { kind: 'learner', label: 'Learner' },
      status: 'confirmed',
      by: 'learner',
      createdAt: 1,
      updatedAt: 1,
      ...over,
    })

  it('reads Add to bank, keeps one unverified formula from the page, and pins the card', async () => {
    const user = userEvent.setup()
    const data = bankSubject()
    const { teach, saved } = drawRoom(data)
    const button = screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' })
    expect(button).toHaveTextContent('Add to bank')

    await user.click(button)
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    const entry = saved()!.bank![0]!
    expect(entry).toMatchObject({
      kind: 'formula',
      title: 'Spring-mass equation',
      body:
        "$$m y'' + c y' + k y = 0$$\n\n" +
        '- **$c$ (Damping)**: Opposes velocity — Controls decay vs oscillation.',
      symbols: [{ symbol: 'c', meaning: 'Damping' }],
      topic: 'Damped oscillations',
      source: { kind: 'beat', label: 'Damped Harmonic Oscillators', moduleId: 'beat-1' },
      status: 'unverified',
      by: 'learner',
      pinned: true,
    })
    expect(pinnedReference(saved(), 'Spring-mass equation')).toBe(true)
    // The card is kept either way; nothing here is evidence or progress.
    expect(saved()!.evidence).toEqual(data.evidence)
    expect(saved()!.journey?.next).toBe(data.journey?.next)
    expect(teach).not.toHaveBeenCalled()

    expect(screen.getByRole('button', { name: 'In your bank: Spring-mass equation' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    // Its one chip lives in History, not on the block.
    await user.click(screen.getByRole('button', { name: /Hide workbench|Back to chat/ }))
    expect(screen.getByText('Added to bank: Spring-mass equation')).toBeInTheDocument()
    expect(screen.getByText('Added to bank: Spring-mass equation. Undo is in History.')).toBeInTheDocument()
  })

  it('keeps a reference table as a table entry with its stored markdown', async () => {
    const user = userEvent.setup()
    const data = bankSubject()
    const { saved } = drawRoom(data)
    await user.click(screen.getByRole('button', { name: 'Add to bank: Damping regimes' }))
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    expect(saved()!.bank![0]).toMatchObject({
      kind: 'table',
      title: 'Damping regimes',
      body: ['| Regime | Condition |', '| --- | --- |', '| Underdamped | c < 4 |', '| Critically damped | c = 4 |'].join('\n'),
      source: { kind: 'beat', label: 'Damped Harmonic Oscillators', moduleId: 'beat-1' },
      status: 'unverified',
    })
    expect(pinnedReference(saved(), 'Damping regimes')).toBe(true)
  })

  it('says it is already in the bank, keeps the one entry, and still pins', async () => {
    const user = userEvent.setup()
    const existing = storedEntry({
      title: 'Earlier wording',
      body: "m y'' + c y' + k y = 0",
    })
    const data = { ...bankSubject(), bank: [existing] }
    const { saved } = drawRoom(data)
    await user.click(screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' }))
    expect(await screen.findByText('Already in your bank.')).toBeInTheDocument()
    await waitFor(() => expect(saved()).toBeDefined())
    expect(saved()!.bank).toHaveLength(1)
    expect(saved()!.bank![0]).toMatchObject({ ...existing, pinned: true })
    expect(pinnedReference(saved(), 'Earlier wording')).toBe(true)
  })

  it('Undo in History removes the entry and leaves the Bank module on the desk', async () => {
    const user = userEvent.setup()
    const { saved } = drawRoom(bankSubject())
    await user.click(screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' }))
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: /Hide workbench|Back to chat/ }))
    const chip = screen.getByText('Added to bank: Spring-mass equation').closest('.saved-chip') as HTMLElement
    await user.click(within(chip).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(saved()?.bank).toBeUndefined())
    expect(saved()?.bank?.some((entry) => entry.pinned)).toBeFalsy()
    expect(bankModule(saved())).toBeTruthy()
  })

  it('keeps two untitled blocks as two entries when their formulas differ', async () => {
    const user = userEvent.setup()
    const tool = formulaBench('a = b + c', undefined, 'a = b - c')
    const { saved } = drawRoom(benchSubject(tool))
    const label = 'Add to bank: Operator bench · Formula'
    await user.click(screen.getAllByRole('button', { name: label })[0]!)
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: label }))
    await waitFor(() => expect(saved()?.bank).toHaveLength(2))
    expect(saved()!.bank!.map((e) => e.body)).toEqual(['$$a = b + c$$', '$$a = b - c$$'])
  })

  it('matches an authored title spelled with spaces', async () => {
    const user = userEvent.setup()
    const tool = formulaBench('a = b + c', 'M S E')
    const existing = storedEntry({ title: 'MSE', body: 'y = x' })
    const { saved } = drawRoom(benchSubject(tool, [existing]))
    expect(bankButton('Add to bank: M S E')).toBeDefined()
    await user.click(bankButton('Add to bank: M S E')!)
    expect(await screen.findByText('Already in your bank.')).toBeInTheDocument()
    await waitFor(() => expect(saved()).toBeDefined())
    expect(saved()!.bank).toHaveLength(1)
  })

  it('starts In your bank for an entry saved before this session', () => {
    drawRoom({ ...bankSubject(), bank: [storedEntry({ title: 'Spring-mass equation', body: "$$m y'' + c y' + k y = 0$$" })] })
    const button = screen.getByRole('button', { name: 'In your bank: Spring-mass equation' })
    expect(button).toHaveTextContent('In your bank')
    expect(button).toHaveAttribute('aria-disabled', 'true')
  })

  it('still offers Add to bank when the saved entry has different content', () => {
    drawRoom({ ...bankSubject(), bank: [storedEntry({ title: 'Other formula', body: 'z = y + 1' })] })
    expect(screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' })).toBeEnabled()
  })

  it('returns to Add to bank after Undo in History', async () => {
    const user = userEvent.setup()
    const { saved } = drawRoom(bankSubject())
    await user.click(screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' }))
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: /Hide workbench|Back to chat/ }))
    const chip = screen.getByText('Added to bank: Spring-mass equation').closest('.saved-chip') as HTMLElement
    await user.click(within(chip).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(saved()?.bank).toBeUndefined())
    // Back on the bench, the block asks again: the button reads the live bank, not a memory.
    await user.click(screen.getByRole('button', { name: /Show workbench/ }))
    expect(screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' })).toBeEnabled()
  })

  it('lets ⌘S save the card when the focused block is already in the bank', async () => {
    const user = userEvent.setup()
    const existing = storedEntry({ title: 'Spring-mass equation', body: "$$m y'' + c y' + k y = 0$$" })
    const { saved } = drawRoom({ ...bankSubject(), bank: [existing] })
    const block = screen.getByRole('group', { name: 'Spring-mass equation' })
    await user.click(block)
    expect(block).toHaveFocus()
    await user.keyboard('{Meta>}s{/Meta}')
    expect(await screen.findByRole('dialog', { name: 'Save to Notebook' })).toBeVisible()
    expect(saved()?.bank ?? [existing]).toEqual([existing])
  })

  it('keeps one Bank module when a full bank is retried', async () => {
    const user = userEvent.setup()
    const full = Array.from({ length: 2000 }, (_, i) =>
      storedEntry({ id: 'b' + i, kind: 'rule', title: 'Rule ' + (i + 1), body: 'Body ' + (i + 1) }),
    )
    const { saved, saveCount } = drawRoom({ ...bankSubject(), bank: full })
    const button = screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' })
    await user.click(button)
    await waitFor(() => expect(saveCount()).toBeGreaterThan(0))
    expect(saved()).toBeDefined()
    expect(bankModule(saved())).toBeTruthy()
    expect((saved()?.workspace?.modules ?? []).filter((m) => m.kind === 'reference' && m.bankModule)).toHaveLength(1)
    const beforeRetry = saveCount()
    await user.click(button)
    await waitFor(() => expect(saveCount()).toBeGreaterThan(beforeRetry))
    expect((saved()?.workspace?.modules ?? []).filter((m) => m.kind === 'reference' && m.bankModule)).toHaveLength(1)
    expect(saved()!.bank).toHaveLength(2000)
    expect(saved()!.bank!.some((entry) => entry.title === 'Spring-mass equation')).toBe(false)
  })

  it('says In your bank for a bare block matching an existing captioned entry', () => {
    const tool = formulaBench('a = b + c', 'Operator bench')
    const existing = storedEntry({
      title: 'Operator bench',
      body: '$$a = b + c$$\n\nA caption.\n\n- **$b$ (b)**: a part line.',
    })
    drawRoom(benchSubject(tool, [existing]))
    expect(screen.getByRole('button', { name: 'In your bank: Operator bench' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('says In your bank for a captioned block matching an existing bare entry', () => {
    const tool = activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Operator bench',
      archetype: 'intuition',
      stages: [
        {
          id: 's1',
          label: 'One formula',
          blocks: [
            {
              kind: 'formula',
              id: 'f1',
              title: 'Operator bench',
              latex: 'a = b + c',
              caption: 'A caption.',
            },
          ],
        },
      ],
    })
    if (tool.kind !== 'beat') throw new Error('expected a beat')
    const existing = storedEntry({ title: 'Operator bench', body: 'a = b + c' })
    drawRoom(benchSubject(tool, [existing]))
    expect(screen.getByRole('button', { name: 'In your bank: Operator bench' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('keeps the block in the tab order when the teacher points at it', () => {
    if (diffEqBeat.kind !== 'beat') throw new Error('expected a beat')
    render(
      <BeatView
        identity="b"
        tool={diffEqBeat}
        work={{ ...blankWork, beat: { stage: 0 } }}
        point={1}
        change={() => {}}
        ask={() => {}}
        onAddToBank={() => 'refused'}
        onEvidence={() => {}}
        onEscalate={() => {}}
      />,
    )
    const block = screen.getByRole('group', { name: 'Spring-mass equation' })
    expect(block).toHaveAttribute('tabindex', '0')
    expect(block).toHaveAttribute(
      'aria-keyshortcuts',
      isMac() ? 'Meta+S Meta+Shift+A' : 'Control+S Control+Shift+A',
    )
  })

  it('hides Add to bank where there is no bank to add to', () => {
    if (diffEqBeat.kind !== 'beat') throw new Error('expected a beat')
    render(
      <MathBench
        identity="m"
        tool={diffEqBeat}
        work={{ ...blankWork, beat: { stage: 0 } }}
        change={() => {}}
      />,
    )
    expect(screen.queryByRole('button', { name: /Add to bank|In your bank/i })).not.toBeInTheDocument()
  })

  it('stores the part label itself as the meaning instead of merging the role into it', async () => {
    const user = userEvent.setup()
    const label =
      'Coefficient of damping that opposes the velocity of the system and must stay positive under all conditions so it keeps'
    const tool = activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Operator bench',
      archetype: 'intuition',
      stages: [
        {
          id: 's1',
          label: 'One formula',
          blocks: [
            {
              kind: 'formula',
              id: 'f1',
              title: 'Long label',
              latex: 'm y = 0',
              parts: [
                {
                  symbol: 'c',
                  label,
                  role: 'Opposes velocity in every regime, including the ones with heavy damping and slow decay',
                  color: 'gold',
                },
              ],
            },
          ],
        },
      ],
    })
    if (tool.kind !== 'beat') throw new Error('expected a beat')
    const { saved } = drawRoom(benchSubject(tool))
    expect(bankButton('Add to bank: Long label')).toBeDefined()
    await user.click(bankButton('Add to bank: Long label')!)
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    const meaning = saved()!.bank![0]!.symbols![0]!.meaning
    // The whole label survives: nothing is welded on and sliced mid-word.
    expect(meaning).toBe(label)
    expect(meaning).not.toContain('Opposes velocity')
  })

  it('announces a full bank verbatim and still opens the Bank module', async () => {
    const user = userEvent.setup()
    const full = Array.from({ length: 2000 }, (_, i) =>
      bankEntry.parse({
        id: 'b' + i,
        kind: 'rule',
        title: 'Rule ' + (i + 1),
        body: 'Body ' + (i + 1),
        source: { kind: 'learner', label: 'Learner' },
        status: 'confirmed',
        by: 'learner',
        createdAt: 1,
        updatedAt: 1,
      }),
    )
    const { saved } = drawRoom({ ...bankSubject(), bank: full })
    await user.click(screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' }))
    expect(
      await screen.findByText('The bank holds at most 2,000 entries. Remove one before adding another.'),
    ).toBeInTheDocument()
    await waitFor(() => expect(saved()).toBeDefined())
    expect(saved()!.bank).toHaveLength(2000)
    expect(bankModule(saved())).toBeTruthy()
    expect(saved()!.bank!.some((entry) => entry.title === 'Spring-mass equation')).toBe(false)
    expect(screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' })).toBeEnabled()
  })

  it('⌘S on the focused formula block adds it instead of saving the card', async () => {
    const user = userEvent.setup()
    const { saved } = drawRoom(bankSubject())
    const block = screen.getByRole('group', { name: 'Spring-mass equation' })
    await user.click(block)
    expect(block).toHaveFocus()
    await user.keyboard('{Meta>}s{/Meta}')
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    expect(saved()!.bank![0]!.kind).toBe('formula')
    expect(screen.queryByRole('dialog', { name: 'Save to Notebook' })).not.toBeInTheDocument()
  })

  it('⌘S in the message box still saves the card and adds nothing to the bank', async () => {
    const user = userEvent.setup()
    const { saved } = drawRoom(bankSubject())
    await user.click(screen.getByLabelText('Ask the teacher'))
    await user.keyboard('{Meta>}s{/Meta}')
    expect(await screen.findByRole('dialog', { name: 'Save to Notebook' })).toBeVisible()
    expect(saved()?.bank).toBeUndefined()
  })

  it('⌘⇧A on the focused table block adds it', async () => {
    const user = userEvent.setup()
    const { saved } = drawRoom(bankSubject())
    const block = screen.getByRole('group', { name: 'Damping regimes' })
    await user.click(block)
    await user.keyboard('{Meta>}{Shift>}a{/Shift}{/Meta}')
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    expect(saved()!.bank![0]!.kind).toBe('table')
  })

  it('a practice detour can add to the bank without recording evidence or moving the path', async () => {
    const user = userEvent.setup()
    const data = bankSubject('detour')
    const { saved } = drawRoom(data)
    await user.click(screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' }))
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    expect(saved()!.evidence).toEqual(data.evidence)
    expect(saved()!.journey?.next).toBe('t1')
    expect(pinnedReference(saved(), 'Spring-mass equation')).toBe(true)
  })

  it('keeps the caption and part lines in a formula bank entry body', async () => {
    const user = userEvent.setup()
    const tool = activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Operator bench',
      archetype: 'intuition',
      stages: [
        {
          id: 's1',
          label: 'One formula',
          blocks: [
            {
              kind: 'formula',
              id: 'f1',
              title: 'Damped spring',
              latex: "m y'' + c y' + k y = 0",
              caption: 'Mass, damping and stiffness set the decay.',
              parts: [
                {
                  symbol: 'c',
                  label: 'Damping',
                  role: 'Opposes velocity',
                  note: 'Controls decay vs oscillation.',
                  color: 'gold',
                },
              ],
            },
          ],
        },
      ],
    })
    if (tool.kind !== 'beat') throw new Error('expected a beat')
    const { saved } = drawRoom(benchSubject(tool))
    await user.click(bankButton('Add to bank: Damped spring')!)
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    const entry = saved()!.bank![0]!
    expect(entry.title).toBe('Damped spring')
    expect(entry.pinned).toBe(true)
    expect(entry.body).toContain("$$m y'' + c y' + k y = 0$$")
    expect(entry.body).toContain('Mass, damping and stiffness set the decay.')
    expect(entry.body).toContain('- **$c$ (Damping)**: Opposes velocity — Controls decay vs oscillation.')
    expect(entry.body.split('\n\n')).toHaveLength(3)
  })

  it('Add to bank merges the source module refs, library, sourceIds and topicId into a new Bank module', async () => {
    const user = userEvent.setup()
    const ref = { id: 'src-1', page: 0, label: 'Ch 1' }
    const base = bankSubject()
    const data: Subject = {
      ...base,
      workspace: {
        ...base.workspace!,
        modules: base.workspace!.modules.map((m) =>
          m.id === 'beat-1' ? { ...m, refs: [ref], library: true, sourceIds: ['src-1'] } : m,
        ),
      },
    }
    const { saved } = drawRoom(data)
    await user.click(screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' }))
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    const bank = bankModule(saved())!
    expect(bank).toMatchObject({ refs: [ref], library: true, sourceIds: ['src-1'], topicId: 't1' })
  })

  it('Add to bank merges source metadata into an existing Bank module', async () => {
    const user = userEvent.setup()
    const ref = { id: 'src-1', page: 0, label: 'Ch 1' }
    const base = bankSubject()
    let data: Subject = {
      ...base,
      workspace: {
        ...base.workspace!,
        modules: base.workspace!.modules.map((m) =>
          m.id === 'beat-1' ? { ...m, refs: [ref], library: true, sourceIds: ['src-1'] } : m,
        ),
      },
    }
    data = addModule(data, {
      id: 'bank',
      kind: 'reference',
      open: false,
      title: 'Bank',
      createdAt: 1,
      origin: 'local',
      refs: [],
      sections: [{ id: 's1', body: 'Formulas, tables, definitions and rules you keep with Add to bank.' }],
      notes: [],
      bankModule: true,
    })
    const { saved } = drawRoom(data)
    await user.click(screen.getByRole('button', { name: 'Add to bank: Spring-mass equation' }))
    await waitFor(() => expect(saved()?.bank).toHaveLength(1))
    const bank = bankModule(saved())!
    expect(bank).toMatchObject({ refs: [ref], library: true, sourceIds: ['src-1'], topicId: 't1' })
  })
})

describe('Beat milestone hints', () => {
  test('a milestone hint link goes once that step is shown, and Show records no further hint', async () => {
    const tool = activity.parse({
      kind: 'beat',
      version: 1,
      title: 'Repeated roots',
      archetype: 'intuition',
      stages: [
        {
          id: 's1',
          label: 'Your turn',
          blocks: [
            {
              kind: 'checkpoint',
              id: 'cp1',
              prompt: "Solve $y'' + 4y' + 4y = 0$.",
              answerExpr: '(1 + 2*t)*exp(-2*t)',
              why: 'Repeated root r = -2 gives $y(t) = (1 + 2t)e^{-2t}$.',
              milestones: [
                {
                  label: 'Repeated root',
                  ask: 'What root solves $r^2 + 4r + 4 = 0$?',
                  answerExpr: '-2',
                  why: '(r+2)^2 = 0 gives r = -2.',
                  hints: ['Look at the discriminant.', 'The root repeats.'],
                },
              ],
            },
          ],
        },
      ],
    })
    if (tool.kind !== 'beat') throw new Error('expected a beat')
    let work: Work = { ...blankWork, beat: { stage: 0 } }
    const props = {
      identity: 'b',
      tool,
      change: (next: Partial<Work>) => {
        work = { ...work, ...next }
      },
      ask: () => {},
      onAddToBank: () => 'refused' as const,
      onEvidence: () => {},
      onEscalate: () => {},
    }
    const view = render(<BeatView {...props} work={work} />)
    const user = userEvent.setup()
    const milestoneKey = beatMilestoneKey(beatBlockKey(0, 0), 0, 0)
    const step = () => within(screen.getByLabelText('Repeated root').closest('li') as HTMLElement)

    await user.click(screen.getByRole('button', { name: /Check intermediate steps/i }))
    expect(step().getByRole('button', { name: 'Hint' })).toBeInTheDocument()

    await user.click(step().getByRole('button', { name: 'Hint' }))
    view.rerender(<BeatView {...props} work={work} />)
    expect(work.beat?.hints?.[milestoneKey]).toBe(1)
    expect(step().getByText(/discriminant/i)).toBeInTheDocument()
    // A second hint is still offered while the step is open.
    expect(step().getByRole('button', { name: 'Hint' })).toBeInTheDocument()

    await user.click(step().getByRole('button', { name: 'Show' }))
    view.rerender(<BeatView {...props} work={work} />)
    expect(step().queryByRole('button', { name: 'Hint' })).not.toBeInTheDocument()
    expect(work.beat?.hints?.[milestoneKey]).toBe(1)
    expect(step().getByText(/gives r = -2/i)).toBeInTheDocument()
  })
})
