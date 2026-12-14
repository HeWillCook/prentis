import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { addModule, beatTaskKey, createActivityModule, newSubject, openKeyDispute, pathLevels } from '../src/app'
import {
  activity,
  blankWork,
  type Beat,
  type EvidenceRecord,
  type StudioPort,
  type Subject,
  type Work,
} from '../src/contracts'
import { taskHash } from '../src/learning'
import { BeatView } from '../src/ui/BeatView'
import { Overview } from '../src/ui/Overview'
import { StudyRoom } from '../src/ui/StudyRoom'

const prompt = 'What is $2 + 2$?'
const keyBeat = (() => {
  const parsed = activity.parse({
    kind: 'beat',
    version: 1,
    title: 'Key dispute practice',
    archetype: 'fluency',
    stages: [
      {
        id: 'solve',
        label: 'Solve',
        blocks: [{ kind: 'checkpoint', id: 'cp1', prompt, answerExpr: '4', why: '$2 + 2 = 4$.' }],
      },
    ],
  })
  if (parsed.kind !== 'beat') throw new Error('expected a beat')
  return parsed
})() as Beat

function makePort(onSave?: (subject: Subject) => void, onTeach?: () => void): StudioPort {
  let revision = 1
  return {
    list: async () => [],
    load: async () => {
      throw new Error('unused')
    },
    save: async (subject) => {
      onSave?.(subject)
      return ++revision
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready',
    preview: async () => JSON.stringify({ subject: 'Arithmetic', question: 'preview' }),
    teach: async () => {
      onTeach?.()
      throw new Error('unused')
    },
    cancel: async () => {},
  }
}

function seedRecord(task: string): EvidenceRecord {
  return {
    id: 'seed',
    thread: 'first',
    at: Date.now() - 60_000,
    day: '2026-12-12',
    topicId: 'original-0',
    board: 0,
    step: 0,
    task,
    result: 'match',
    keyed: true,
    help: { hint: 0, walkthrough: false, visual: false, revealed: false },
  }
}

function subjectWithSeed(): { data: Subject; task: string } {
  const task = taskHash(beatTaskKey(keyBeat, 0, 0, prompt))
  let data = newSubject('dispute-1', 'Arithmetic')
  data = { ...data, topics: ['Adding'], evidence: [seedRecord(task)] }
  data = addModule(
    data,
    createActivityModule('beat-1', keyBeat, 10, [], 'agent', 'original-0', 0, { role: 'primary' }),
  )
  return { data, task }
}

it('offers the key dispute only after a mismatched keyed answer, never before or after a match', async () => {
  const user = userEvent.setup()
  const mount = () => {
    let work: Work = { ...blankWork, beat: { stage: 0 } }
    const props = {
      identity: 'beat',
      tool: keyBeat,
      change: (patch: Partial<Work>) => {
        work = { ...work, ...patch }
      },
      ask: () => {},
      onAddToBank: () => 'refused' as const,
      onEvidence: () => {},
      onEscalate: () => {},
      disputeFor: () => undefined,
      onDisputeKey: vi.fn(() => undefined),
    }
    const view = render(<BeatView {...props} work={work} />)
    return {
      view,
      work: () => work,
      rerender: () => view.rerender(<BeatView {...props} work={work} />),
    }
  }
  const trigger = () => screen.queryByRole('button', { name: 'I think the key is wrong' })

  const matched = mount()
  expect(trigger()).toBeNull()
  await user.type(screen.getByLabelText('Final answer'), '4')
  matched.rerender()
  await user.click(screen.getByRole('button', { name: /^Check$/ }))
  matched.rerender()
  expect(matched.work().beat?.completed?.['0:0']).toBe('clean')
  expect(trigger()).toBeNull()
  matched.view.unmount()

  const missed = mount()
  await user.type(screen.getByLabelText('Final answer'), '5')
  missed.rerender()
  await user.click(screen.getByRole('button', { name: /^Check$/ }))
  missed.rerender()
  expect(missed.work().beat?.misses?.['0:0']?.lastKind).toBe('mismatch')
  expect(trigger()).toBeInTheDocument()
})

function asBeat(parsed: ReturnType<typeof activity.parse>): Beat {
  if (parsed.kind !== 'beat') throw new Error('expected a beat')
  return parsed
}

it('offers the same claim on a wrong classify pick and a wrong spot-the-error line', async () => {
  const user = userEvent.setup()
  const classifyBeat = asBeat(activity.parse({
    kind: 'beat',
    version: 1,
    title: 'Sort the rules',
    archetype: 'fluency',
    stages: [
      {
        id: 's1',
        label: 'Sort',
        blocks: [
          {
            kind: 'classify',
            id: 'c1',
            prompt: 'Which rule does each one follow?',
            categories: ['Sum', 'Product'],
            items: [{ id: 'a', text: '$2 + 2$', category: 'Sum', cue: 'Two things added.' }],
          },
        ],
      },
    ],
  }))
  const spotBeat = asBeat(activity.parse({
    kind: 'beat',
    version: 1,
    title: 'Find the slip',
    archetype: 'fluency',
    stages: [
      {
        id: 's1',
        label: 'Check',
        blocks: [
          {
            kind: 'spot-error',
            id: 'e1',
            prompt: 'Where does this go wrong?',
            lines: [{ expr: '2 + 2' }, { expr: '2 + 2 = 5' }],
            errorLine: 2,
            explanation: 'Two and two make four.',
            cue: 'That line follows.',
          },
        ],
      },
    ],
  }))
  const mount = (tool: Beat) => {
    let work: Work = { ...blankWork, beat: { stage: 0 } }
    const props = {
      identity: 'beat',
      tool,
      change: (patch: Partial<Work>) => {
        work = { ...work, ...patch }
      },
      ask: () => {},
      onAddToBank: () => 'refused' as const,
      onEvidence: () => {},
      onEscalate: () => {},
      disputeFor: () => undefined,
      onDisputeKey: vi.fn(() => undefined),
    }
    const view = render(<BeatView {...props} work={work} />)
    return {
      view,
      work: () => work,
      rerender: () => view.rerender(<BeatView {...props} work={work} />),
    }
  }
  const trigger = () => screen.queryByRole('button', { name: 'I think the key is wrong' })

  const sorted = mount(classifyBeat)
  expect(trigger()).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Product' }))
  sorted.rerender()
  expect(sorted.work().beat?.misses?.['0:0']?.lastKind).toBe('classify')
  expect(trigger()).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Sum' }))
  sorted.rerender()
  expect(sorted.work().beat?.completed?.['0:0']).toBe('assisted')
  expect(trigger()).toBeNull()
  sorted.view.unmount()

  const spotted = mount(spotBeat)
  expect(trigger()).toBeNull()
  await user.click(screen.getByRole('button', { name: /^Line 1/ }))
  spotted.rerender()
  expect(spotted.work().beat?.misses?.['0:0']?.lastKind).toBe('spot-error')
  expect(trigger()).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /^Line 2/ }))
  spotted.rerender()
  expect(spotted.work().beat?.completed?.['0:0']).toBe('assisted')
  expect(trigger()).toBeNull()
})

it('opens a claim from a mismatch, prepares a teacher check, and undoes it from History', async () => {
  const user = userEvent.setup()
  let saved: Subject | undefined
  let taught = 0
  const { data, task } = subjectWithSeed()
  expect(pathLevels(data, Date.now()).get('original-0')).toBe('independent')
  const saves = new Map<string, () => Promise<number | null>>()

  render(
    <StudyRoom
      port={makePort(
        (subject) => {
          saved = subject
        },
        () => {
          taught++
        },
      )}
      saves={saves}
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

  await user.click(screen.getByRole('button', { name: 'Learn' }))
  const tile = screen.getByRole('article', { name: 'Key dispute practice' })
  await user.type(within(tile).getByLabelText('Final answer'), '5')
  await user.click(within(tile).getByRole('button', { name: /^Check$/ }))

  // A mismatch opens the quiet claim; the whole claim is keyboard reachable.
  const trigger = within(tile).getByRole('button', { name: 'I think the key is wrong' })
  trigger.focus()
  await user.keyboard('{Enter}')
  const note = within(tile).getByLabelText('What looks wrong? (optional)')
  expect(note).toHaveFocus()
  await user.keyboard('The key says 5, not 4')
  await user.tab()
  expect(within(tile).getByRole('button', { name: /Send/ })).toHaveFocus()
  await user.keyboard('{Enter}')

  const status = within(tile).getByText(/^Disputed: this question won't count/)
  expect(status).toHaveAttribute('role', 'status')
  expect(status).toHaveAttribute('aria-live', 'polite')
  expect(status).toHaveFocus()
  expect(within(tile).getByRole('button', { name: 'The key was right' })).toBeInTheDocument()
  // The learner has no new key, so they cannot say the key was wrong.
  expect(within(tile).queryByRole('button', { name: 'The key was wrong' })).toBeNull()
  // Its Undo is in History, not on the tile.
  expect(within(tile).queryByRole('button', { name: 'Undo' })).toBeNull()
  expect(screen.getByText('Key dispute opened. Undo is in History.')).toBeInTheDocument()

  // Asking the teacher only prepares the message box; it sends nothing.
  await user.click(within(tile).getByRole('button', { name: 'Ask the teacher to check' }))
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue(
    'Please check the key for this question: "What is $2 + 2$?". ',
  )
  expect(taught).toBe(0)
  await saves.get(data.id)?.()
  expect(saved).toBeDefined()
  expect(saved!.evidence).toHaveLength(2)
  expect(saved!.keyDisputes).toHaveLength(1)
  expect(saved!.keyDisputes![0]!.task).toBe(task)
  expect(saved!.keyDisputes![0]!.task).toMatch(/^[0-9a-f]{16}$/)
  expect(saved!.keyDisputes![0]!.note).toBe('The key says 5, not 4')
  expect(pathLevels(saved!, Date.now()).get('original-0')).toBe('not checked')

  // The claim's Undo rides in History, like every other saved change.
  await user.click(screen.getByRole('button', { name: /Hide workbench|Back to chat/ }))
  const chip = screen.getByText('Key dispute opened').closest('.saved-chip')
  expect(chip).not.toBeNull()
  await user.click(within(chip as HTMLElement).getByRole('button', { name: 'Undo' }))
  expect(screen.queryByText('Key dispute opened')).toBeNull()
  await saves.get(data.id)?.()
  expect(saved!.keyDisputes ?? []).toHaveLength(0)
  expect(pathLevels(saved!, Date.now()).get('original-0')).toBe('independent')

  // Back on the desk the learner can still withdraw a fresh claim as standing.
  await user.click(screen.getByRole('button', { name: /Open workbench|Show workbench/ }))
  const board = screen.getByRole('article', { name: 'Key dispute practice' })
  await user.click(within(board).getByRole('button', { name: 'I think the key is wrong' }))
  await user.click(within(board).getByRole('button', { name: /Send/ }))
  await user.click(within(board).getByRole('button', { name: 'The key was right' }))
  expect(within(board).getByText(/^The key stands/)).toHaveAttribute('role', 'status')

  await saves.get(data.id)?.()
  expect(saved!.keyDisputes![0]!.resolution).toEqual({
    at: expect.any(Number),
    by: 'learner',
    outcome: 'key-stands',
  })
  expect(pathLevels(saved!, Date.now()).get('original-0')).toBe('independent')
})

it('offers no claim on a practice copy or detour', async () => {
  const user = userEvent.setup()
  let work: Work = { ...blankWork, beat: { stage: 0 } }
  const props = {
    identity: 'beat',
    tool: keyBeat,
    change: (patch: Partial<Work>) => {
      work = { ...work, ...patch }
    },
    ask: () => {},
    onAddToBank: () => 'refused' as const,
    onEvidence: () => {},
    onEscalate: () => {},
    temporary: true,
    disputeFor: () => undefined,
    onDisputeKey: vi.fn(() => undefined),
  }
  const view = render(<BeatView {...props} work={work} />)
  const rerender = () => view.rerender(<BeatView {...props} work={work} />)
  await user.type(screen.getByLabelText('Final answer'), '5')
  rerender()
  await user.click(screen.getByRole('button', { name: /^Check$/ }))
  rerender()
  expect(work.beat?.misses?.['0:0']?.lastKind).toBe('mismatch')
  // A practice copy never records evidence or freezes a key, so it offers no claim.
  expect(screen.queryByRole('button', { name: 'I think the key is wrong' })).toBeNull()
})

// A subject whose four newest claims each name a path topic, for the Progress list.
function claimsSubject() {
  const tasks = Array.from({ length: 4 }, (_, i) => taskHash('task-' + i))
  const data = {
    ...newSubject('claims-1', 'Arithmetic'),
    topics: ['Adding'],
    evidence: tasks.map((task, i) => ({ ...seedRecord(task), id: 'e' + i, at: i, task })),
    keyDisputes: tasks.map((task, i) => ({
      id: 'd' + i,
      task,
      at: i + 1,
      day: '2026-12-12',
      note: 'Claim ' + i + ' looks wrong',
    })),
  }
  return { data, tasks }
}

it('lists open claims under Progress, three at a time, with withdraw and a teacher check', async () => {
  const user = userEvent.setup()
  const { data, tasks } = claimsSubject()
  const withdraw = vi.fn()
  const ask = vi.fn()
  render(
    <Overview data={data} edit={() => {}} go={() => {}} openParked={() => {}} withdrawDispute={withdraw} ask={ask} />,
  )
  const region = screen.getByRole('region', { name: 'Overview' })
  expect(within(region).getByRole('heading', { name: 'Come back to' })).toBeInTheDocument()
  expect(within(region).getAllByRole('button', { name: 'The key was right' })).toHaveLength(3)
  expect(within(region).getByText(/Claim 3 looks wrong/)).toBeInTheDocument()
  expect(within(region).queryByText(/Claim 0 looks wrong/)).toBeNull()

  await user.click(within(region).getByRole('button', { name: 'and 1 more' }))
  expect(within(region).getAllByRole('button', { name: 'The key was right' })).toHaveLength(4)

  // Newest first, and the withdrawal is the caller's saved change, not a local edit.
  await user.click(within(region).getAllByRole('button', { name: 'The key was right' })[0]!)
  expect(withdraw).toHaveBeenCalledWith('d3')
  await user.click(within(region).getAllByRole('button', { name: 'Ask the teacher to check' })[0]!)
  expect(ask).toHaveBeenCalledWith(`Please check the key for this question: "Adding". `)

  const { data: settled } = claimsSubject()
  const open = settled.keyDisputes.find((d) => d.id === 'd3')!
  expect(open.task).toBe(tasks[3])
})

it('withdraws a claim from Progress with the same saved change and Undo', async () => {
  const user = userEvent.setup()
  let saved: Subject | undefined
  const { data, task } = subjectWithSeed()
  const opened = openKeyDispute(data, task, 'The key says 5, not 4', {
    now: Date.now(),
    day: '2026-12-12',
    id: () => 'open-1',
  })
  expect(opened.reason).toBeUndefined()
  const saves = new Map<string, () => Promise<number | null>>()

  render(
    <StudyRoom
      port={makePort((subject) => {
        saved = subject
      })}
      saves={saves}
      working={() => {}}
      visible
      notify={() => {}}
      initial={{ data: opened.data, revision: 1 }}
      model="gemini-4-neon-medium"
      install="local"
      setup={() => {}}
      home={() => {}}
    />,
  )

  await user.click(screen.getByRole('button', { name: 'Progress' }))
  const region = screen.getByRole('region', { name: 'Overview' })
  expect(within(region).getByText(/The key says 5, not 4/)).toBeInTheDocument()
  await user.click(within(region).getByRole('button', { name: 'The key was right' }))
  expect(screen.getByText('Key stands. Undo is in History.')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Overview' })).queryByText(/The key says 5, not 4/)).toBeNull()

  await saves.get(data.id)?.()
  expect(saved!.keyDisputes?.[0]?.resolution).toEqual({
    at: expect.any(Number),
    by: 'learner',
    outcome: 'key-stands',
  })

  // Its Undo is the same one the block offers, in History.
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  await user.click(screen.getByRole('button', { name: /Hide workbench|Back to chat/ }))
  const chip = screen.getByText('Key stands').closest('.saved-chip')
  expect(chip).not.toBeNull()
  await user.click(within(chip as HTMLElement).getByRole('button', { name: 'Undo' }))
  await saves.get(data.id)?.()
  expect(saved!.keyDisputes?.[0]?.resolution).toBeUndefined()
  // The claim is open again, so its evidence stops counting once more.
  expect(pathLevels(saved!, Date.now()).get('original-0')).toBe('not checked')
})
