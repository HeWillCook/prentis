import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { newSubject, addModule, createReferenceModule, saveSheet } from '../src/app'
import { teacherModels, type BankEntry, type StudioPort, type Subject } from '../src/contracts'
import { SheetPanel } from '../src/ui/SheetPanel'
import { StudyRoom } from '../src/ui/StudyRoom'

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'a',
    kind: 'formula',
    title: 'Integrating factor',
    body: '\\mu(x) = e^{\\int P(x)\\,dx}',
    topic: 'First-order ODEs',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

function data(over: Partial<Subject> = {}): Subject {
  return {
    ...newSubject('s1', 'Differential equations'),
    packs: ['math-stats'],
    bank: [
      entry(),
      entry({ id: 'b', kind: 'rule', title: 'Always state the interval', body: 'Give an interval of validity.' }),
      entry({ id: 'c', title: 'Maybe this', body: 'x = 1', status: 'unverified' }),
    ],
    ...over,
  }
}

// A desk card puts the room in a sending state, where a typed slash command runs.
function withDesk(subjectData: Subject): Subject {
  return addModule(subjectData, createReferenceModule('r1', { title: 'Notes', sections: [{ body: 'x' }] }, 1))
}

afterEach(() => vi.restoreAllMocks())

describe('the exam sheet panel', () => {
  test('shows the class rule, lists only confirmed entries and saves the picked order', async () => {
    const user = userEvent.setup()
    const save = vi.fn(() => undefined)
    const subjectData: Subject = {
      ...data(),
      contract: { exam: { sheet: 'One side, handwritten' } },
    }
    render(<SheetPanel data={subjectData} close={vi.fn()} save={save} />)
    expect(screen.getByText(/Your class allows:/)).toHaveTextContent('One side, handwritten')
    expect(screen.getByText('Your class wants it handwritten. Print this as a guide and copy it out.')).toBeVisible()

    const check = screen.getByRole('region', { name: 'Confirmed bank entries' })
    expect(within(check).getByText('Integrating factor')).toBeVisible()
    expect(within(check).queryByText('Maybe this')).not.toBeInTheDocument()
    expect(screen.getByText(/About \d+% of one side/)).toBeVisible()

    const preview = screen.getByRole('region', { name: 'Sheet preview' })
    expect(within(preview).getByText('Integrating factor')).toBeVisible()

    // Order is the learner's: move the rule above the formula.
    await user.click(screen.getByRole('button', { name: 'Move Always state the interval up' }))
    await user.click(screen.getByRole('button', { name: 'Save sheet' }))
    expect(save).toHaveBeenCalledWith(['b', 'a'])
    expect(screen.getByText('Sheet saved.')).toBeVisible()
  })

  test('says when a picked entry has dropped off, and does not save it again', async () => {
    const user = userEvent.setup()
    const save = vi.fn(() => undefined)
    const saved = saveSheet(data(), ['gone', 'a'], { now: 10, day: '2026-12-14', id: () => 'sheet-1' }).data
    render(<SheetPanel data={saved} close={vi.fn()} save={save} />)
    expect(
      screen.getByText('1 picked entry is no longer confirmed or in your bank, so it is not on the sheet.'),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save sheet' }))
    expect(save).toHaveBeenCalledWith(['a'])
  })

  test('prints the sheet through the platform, and takes the print-only class off again', async () => {
    const user = userEvent.setup()
    const print = vi.fn()
    vi.spyOn(window, 'print').mockImplementation(() => {
      // The page carries its print-only style while the system print runs.
      expect(document.body.classList.contains('sheet-printing')).toBe(true)
      print()
    })
    render(<SheetPanel data={data()} close={vi.fn()} save={vi.fn(() => undefined)} />)
    await user.click(screen.getByRole('button', { name: 'Print' }))
    expect(print).toHaveBeenCalledTimes(1)
    expect(document.body.classList.contains('sheet-printing')).toBe(false)
  })

  test('a topic opens on that topic’s confirmed entries', () => {
    const subjectData: Subject = {
      ...data(),
      bank: [
        entry(),
        entry({ id: 'p1', title: 'Saddle', topic: 'Phase portraits' }),
        entry({ id: 'p2', title: 'Lots of roots', topic: 'Repeated roots' }),
      ],
    }
    render(<SheetPanel data={subjectData} topic="phase" close={vi.fn()} save={vi.fn(() => undefined)} />)
    const preview = screen.getByRole('region', { name: 'Sheet preview' })
    expect(within(preview).getByText('Saddle')).toBeVisible()
    expect(within(preview).queryByText('Integrating factor')).not.toBeInTheDocument()
  })
})

// The room owns the sheet: /sheet opens it, saving applies the pick, announces it and
// keeps an Undo in History. Building a sheet is local, so the teacher is never contacted.
function room(subjectData: Subject) {
  let saved = subjectData
  const save = vi.fn(async (next: Subject, revision: number) => {
    saved = next
    return revision + 1
  })
  const teacher = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data: subjectData, revision: 0 })),
    save,
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview: teacher,
    teach: teacher,
    cancel: vi.fn(async () => {}),
  }
  render(
    <StudyRoom
      port={port}
      saves={new Map()}
      working={vi.fn()}
      visible
      notify={vi.fn()}
      initial={{ data: subjectData, revision: 0 }}
      model={teacherModels[0]}
      install="local"
      setup={vi.fn()}
      home={vi.fn()}
    />,
  )
  return { save, teacher, saved: () => saved }
}

test('/sheet opens the sheet, saves locally with Undo in History, and never asks the teacher', async () => {
  const user = userEvent.setup()
  const { teacher, saved } = room(withDesk(data()))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, '/sheet {Enter}')
  const dialog = await screen.findByRole('dialog', { name: 'Exam sheet' })
  const check = within(dialog).getByRole('region', { name: 'Confirmed bank entries' })
  await user.click(within(check).getByRole('checkbox', { name: /Always state the interval/ }))
  await user.click(within(dialog).getByRole('button', { name: 'Save sheet' }))
  await waitFor(() => expect(saved().sheet?.entryIds).toEqual(['a']))
  expect(await screen.findByText('Sheet saved. Undo is in History.')).toBeVisible()
  expect(teacher).not.toHaveBeenCalled()
})

test('/sheet on a writing-only subject stays out of the palette and is refused if typed', async () => {
  const user = userEvent.setup()
  const writing: Subject = withDesk({ ...newSubject('w1', 'Essay'), packs: ['writing'] })
  const { teacher } = room(writing)
  await user.keyboard('{Meta>}k{/Meta}')
  const palette = await screen.findByRole('dialog', { name: 'Commands' })
  expect(within(palette).queryByRole('option', { name: /Build the exam sheet/ })).not.toBeInTheDocument()
  await user.keyboard('{Escape}')
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, '/sheet')
  // The composer never suggests a command whose pack is off, and says why before Enter.
  expect(screen.queryByRole('listbox', { name: 'Commands' })).not.toBeInTheDocument()
  await user.type(box, '{Enter}')
  expect(
    await screen.findByText('That command belongs to a pack that is off for this subject. Turn it on in Settings (⌘,).'),
  ).toBeVisible()
  expect(teacher).not.toHaveBeenCalled()
})
