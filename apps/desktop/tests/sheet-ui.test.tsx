import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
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
      entry({ id: 'c', title: 'Maybe this', body: 'x = 1', status: 'unverified', by: 'teacher', source: { kind: 'teacher', label: 'From the teacher' } }),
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

    const check = screen.getByRole('region', { name: 'Your kept Bank entries' })
    expect(within(check).getByText('Integrating factor')).toBeVisible()
    expect(within(check).queryByText('Maybe this')).not.toBeInTheDocument()
    // With no saved sheet yet, every kept entry that fits starts ticked: the preview is the
    // sheet they could bring, and the learner untick anything they won't.
    expect(screen.getByText('Starting with your 2 kept entries. Untick any you won’t bring.')).toBeVisible()
    expect(within(check).getByRole('checkbox', { name: 'Integrating factor' })).toBeChecked()
    expect(within(check).getByRole('checkbox', { name: 'Always state the interval' })).toBeChecked()
    expect(screen.getByText(/Roughly a quarter of one side\./)).toBeVisible()

    const preview = screen.getByRole('region', { name: 'Sheet preview' })
    expect(within(preview).getByText('Integrating factor')).toBeVisible()

    // Order is the learner's: move the rule above the formula.
    await user.click(screen.getByRole('button', { name: 'Move Always state the interval up' }))
    await user.click(screen.getByRole('button', { name: 'Save sheet' }))
    expect(save).toHaveBeenCalledWith(['b', 'a'])
    expect(screen.getByText('Sheet saved.')).toBeVisible()
  })

  test('bare LaTeX in a kept entry renders as math on the sheet, as it does in the Bank', async () => {
    const user = userEvent.setup()
    const subjectData = data({ bank: [entry({ id: 'z', title: 'Critical value', body: 'Use z_{\\alpha/2} when σ is known' })] })
    render(<SheetPanel data={subjectData} close={vi.fn()} save={vi.fn(() => undefined)} />)
    const check = screen.getByRole('region', { name: 'Your kept Bank entries' })
    expect(within(check).getByRole('checkbox', { name: 'Critical value' })).toBeChecked()
    const preview = screen.getByRole('region', { name: 'Sheet preview' })
    expect(preview.querySelector('.katex')).toBeTruthy()
    // KaTeX keeps the source in a hidden annotation; the visible text outside it is typeset.
    const visible = preview.cloneNode(true) as HTMLElement
    visible.querySelectorAll('.katex').forEach((node) => node.remove())
    expect(visible.textContent).not.toContain('z_{')
  })

  test('a save that changes nothing says so instead of claiming a save', async () => {
    const user = userEvent.setup()
    const save = vi.fn(() => 'Nothing changed.')
    const saved = saveSheet(data(), ['a'], { now: 10, day: '2026-12-14', id: () => 'sheet-1' }).data
    render(<SheetPanel data={saved} close={vi.fn()} save={save} />)
    await user.click(screen.getByRole('button', { name: 'Save sheet' }))
    expect(save).toHaveBeenCalledWith(['a'])
    expect(screen.getByText('Nothing changed.')).toBeVisible()
    expect(screen.queryByText('Sheet saved.')).not.toBeInTheDocument()
  })

  test('says when a picked entry has dropped off, and does not save it again', async () => {
    const user = userEvent.setup()
    const save = vi.fn(() => undefined)
    const saved = saveSheet(data(), ['gone', 'a'], { now: 10, day: '2026-12-14', id: () => 'sheet-1' }).data
    render(<SheetPanel data={saved} close={vi.fn()} save={save} />)
    expect(
      screen.getByText('1 picked entry is no longer kept or in your bank, so it is not on the sheet.'),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save sheet' }))
    expect(save).toHaveBeenCalledWith(['a'])
  })

  test('prints the sheet through the platform, and lifts the print class on afterprint', async () => {
    const user = userEvent.setup()
    const print = vi.fn()
    vi.spyOn(window, 'print').mockImplementation(() => {
      // The page carries its print-only style until the system print finishes.
      expect(document.body.classList.contains('sheet-printing')).toBe(true)
      expect(document.body.classList.contains('sheet-checklist')).toBe(false)
      print()
    })
    render(<SheetPanel data={data()} close={vi.fn()} save={vi.fn(() => undefined)} />)
    await user.click(screen.getByRole('button', { name: 'Print the sheet' }))
    expect(print).toHaveBeenCalledTimes(1)
    expect(document.body.classList.contains('sheet-printing')).toBe(true)
    window.dispatchEvent(new Event('afterprint'))
    expect(document.body.classList.contains('sheet-printing')).toBe(false)
  })

  test('a handwritten rule offers a titles-only checklist print beside the sheet', async () => {
    const user = userEvent.setup()
    const print = vi.fn()
    vi.spyOn(window, 'print').mockImplementation(() => {
      // The checklist class is what hides the bodies when the page prints.
      expect(document.body.classList.contains('sheet-checklist')).toBe(true)
      print()
    })
    render(
      <SheetPanel
        data={{ ...data(), contract: { exam: { sheet: 'One side, handwritten' } } }}
        close={vi.fn()}
        save={vi.fn(() => undefined)}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Print a checklist' }))
    expect(print).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('afterprint'))
    expect(document.body.classList.contains('sheet-checklist')).toBe(false)
  })

  test('a topic filters the checklist and preview, and saving keeps the rest of the sheet', async () => {
    const user = userEvent.setup()
    const save = vi.fn(() => undefined)
    const subjectData: Subject = {
      ...data(),
      bank: [
        entry({ id: 'a', topic: 'Phase portraits' }),
        entry({ id: 'b', title: 'Lots of roots', topic: 'Repeated roots' }),
      ],
      sheet: { entryIds: ['b'], updatedAt: 1 },
    }
    render(<SheetPanel data={subjectData} topic="phase" close={vi.fn()} save={save} />)
    const check = screen.getByRole('region', { name: 'Your kept Bank entries' })
    // The topic narrows both views, but the saved pick outside it is still the learner's.
    expect(within(check).queryByText('Lots of roots')).not.toBeInTheDocument()
    expect(within(check).getByText('Integrating factor')).toBeVisible()
    expect(screen.getByText('Nothing under “phase” is on the sheet yet.')).toBeVisible()

    await user.click(within(check).getByRole('checkbox', { name: 'Integrating factor' }))
    await user.click(screen.getByRole('button', { name: 'Save sheet' }))
    expect(save).toHaveBeenCalledWith(['b', 'a'])
  })

  test('five kept entries with no topic, packs or exam contract are listed and start on the sheet', async () => {
    const kept = Array.from({ length: 5 }, (_, index) =>
      entry({
        id: 'kept-' + index,
        title: 'Kept fact ' + (index + 1),
        body: 'Formula ' + (index + 1) + ' = x',
        topic: undefined,
      }),
    )
    const legacy: Subject = {
      ...newSubject('legacy', 'Statistics'),
      bank: kept,
    }
    render(<SheetPanel data={legacy} close={vi.fn()} save={vi.fn(() => undefined)} />)
    const check = screen.getByRole('region', { name: 'Your kept Bank entries' })
    expect(within(check).getByRole('heading', { name: /Your kept Bank entries/ })).toBeVisible()
    expect(within(check).getByText('5 kept')).toBeVisible()
    for (let index = 1; index <= 5; index++) {
      const box = within(check).getByRole('checkbox', { name: 'Kept fact ' + index })
      expect(box).toBeVisible()
      expect(box).toBeChecked()
    }
    // No saved sheet yet: the preview is every kept entry that fits, so the learner sees
    // what they are bringing before they untick anything.
    expect(screen.getByText('Starting with your 5 kept entries. Untick any you won’t bring.')).toBeVisible()
    const preview = screen.getByRole('region', { name: 'Sheet preview' })
    for (let index = 1; index <= 5; index++) {
      expect(within(preview).getByText('Kept fact ' + index)).toBeVisible()
    }
  })

  test('a topic with no saved sheet still starts with that topic’s kept entries ticked', () => {
    const subjectData: Subject = {
      ...data(),
      bank: [entry({ id: 'p1', title: 'Saddle', topic: 'Phase portraits' }), entry({ id: 'p2', title: 'Lots of roots', topic: 'Repeated roots' })],
    }
    render(<SheetPanel data={subjectData} topic="phase" close={vi.fn()} save={vi.fn(() => undefined)} />)
    const check = screen.getByRole('region', { name: 'Your kept Bank entries' })
    expect(within(check).getByRole('checkbox', { name: 'Saddle' })).toBeChecked()
    expect(within(check).queryByText('Lots of roots')).not.toBeInTheDocument()
    const preview = screen.getByRole('region', { name: 'Sheet preview' })
    expect(within(preview).getByText('Saddle')).toBeVisible()
    expect(within(preview).queryByText('Lots of roots')).not.toBeInTheDocument()
  })

  test('a class that bans sheets shows the rule and offers nothing to build', () => {
    render(
      <SheetPanel
        data={{ ...data(), contract: { exam: { sheet: 'No sheet allowed.' } } }}
        close={vi.fn()}
        save={vi.fn(() => undefined)}
      />,
    )
    expect(screen.getByText('No sheet allowed.')).toBeVisible()
    expect(screen.getByText('Your class doesn’t allow a sheet.')).toBeVisible()
    expect(screen.queryByRole('meter')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Your kept Bank entries' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save sheet' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Print the sheet' })).not.toBeInTheDocument()
  })

  test('an unreadable rule is metered as one side, and the panel labels the assumption', () => {
    render(
      <SheetPanel
        data={{ ...data(), contract: { exam: { sheet: 'A4 paper, no calculator' } } }}
        close={vi.fn()}
        save={vi.fn(() => undefined)}
      />,
    )
    expect(screen.getByText('I couldn’t tell how much room your class allows. Check the rule.')).toBeVisible()
    expect(screen.getByRole('meter', { name: 'Sheet fill, assuming one side' })).toBeVisible()
    expect(screen.getByText(/Assuming one side\./)).toBeVisible()
  })

  test('an over sheet says how far over it is, and the meter shows it', async () => {
    const user = userEvent.setup()
    const big = entry({ id: 'big', title: 'One long fact', body: 'x'.repeat(4000) })
    render(<SheetPanel data={{ ...data(), bank: [big] }} close={vi.fn()} save={vi.fn(() => undefined)} />)
    expect(screen.getByRole('checkbox', { name: 'One long fact' })).toBeChecked()
    expect(screen.getByText(/^Over by roughly \d+ lines\. A rough guide: paper and handwriting vary\.$/)).toBeVisible()
    expect(screen.getByRole('meter', { name: 'Sheet fill' })).toHaveAttribute('aria-valuenow')
  })

  test('the 120 cap blocks a tick and says so; moving an entry clears the note', async () => {
    const user = userEvent.setup()
    const bank = Array.from({ length: 121 }, (_, index) => entry({ id: 'e' + index, title: 'Fact ' + index, body: 'x' }))
    const full: Subject = {
      ...data(),
      bank,
      sheet: { entryIds: bank.slice(0, 120).map((item) => item.id), updatedAt: 1 },
    }
    render(<SheetPanel data={full} close={vi.fn()} save={vi.fn(() => undefined)} />)
    await user.click(screen.getByRole('checkbox', { name: 'Fact 120' }))
    expect(screen.getByText('A sheet holds up to 120 entries.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Move Fact 1 down' }))
    expect(screen.queryByText('A sheet holds up to 120 entries.')).not.toBeInTheDocument()
  })

  test('with more than 120 kept entries, only 120 start ticked and the count line says 120', () => {
    const bank = Array.from({ length: 121 }, (_, index) =>
      entry({ id: 'e' + index, title: 'Fact ' + index, body: 'x = ' + index }),
    )
    render(<SheetPanel data={{ ...data(), bank }} close={vi.fn()} save={vi.fn(() => undefined)} />)
    const check = screen.getByRole('region', { name: 'Your kept Bank entries' })
    expect(within(check).getByText('121 kept')).toBeVisible()
    const boxes = within(check).getAllByRole('checkbox') as HTMLInputElement[]
    expect(boxes).toHaveLength(121)
    expect(boxes.filter((box) => box.checked)).toHaveLength(120)
    expect(screen.getByText('Starting with your 120 kept entries. Untick any you won’t bring.')).toBeVisible()
  })

  test('opening with an unsaved pre-ticked preview writes nothing', () => {
    const save = vi.fn(() => undefined)
    const subjectData = data()
    render(<SheetPanel data={subjectData} close={vi.fn()} save={save} />)
    const check = screen.getByRole('region', { name: 'Your kept Bank entries' })
    expect(within(check).getByRole('checkbox', { name: 'Integrating factor' })).toBeChecked()
    expect(save).not.toHaveBeenCalled()
    expect(subjectData.sheet).toBeUndefined()
  })

  test('an explicitly saved empty sheet reopens with nothing ticked and no pre-tick line', () => {
    const empty = { ...data(), sheet: { entryIds: [], updatedAt: 10 } }
    render(<SheetPanel data={empty} close={vi.fn()} save={vi.fn(() => undefined)} />)
    const check = screen.getByRole('region', { name: 'Your kept Bank entries' })
    const boxes = within(check).getAllByRole('checkbox') as HTMLInputElement[]
    expect(boxes.length).toBeGreaterThan(0)
    expect(boxes.every((box) => !box.checked)).toBe(true)
    expect(screen.queryByText(/Starting with your/)).not.toBeInTheDocument()
    expect(screen.getByText('Nothing on the sheet yet. Tick entries to add them.')).toBeVisible()
  })

  test('move and checkbox names are readable text, not raw LaTeX', () => {
    const latex = entry({ id: 'l', title: '\\mu(x)', body: 'y' })
    render(<SheetPanel data={{ ...data(), bank: [latex] }} close={vi.fn()} save={vi.fn(() => undefined)} />)
    expect(screen.getByRole('checkbox', { name: 'mu (x)' })).toBeVisible()
  })

  test('a rule or definition prints its “applies when” under it', async () => {
    const rule = entry({
      id: 'r',
      kind: 'rule',
      title: 'Check continuity',
      body: 'P and Q are continuous.',
      appliesWhen: 'Before dividing by y.',
    })
    render(<SheetPanel data={{ ...data(), bank: [rule] }} close={vi.fn()} save={vi.fn(() => undefined)} />)
    expect(screen.getByRole('checkbox', { name: 'Check continuity' })).toBeChecked()
    const preview = screen.getByRole('region', { name: 'Sheet preview' })
    expect(within(preview).getByText('Before dividing by y.')).toBeVisible()
  })

  test('inline print carries only the selected preview to a top-level print surface and cleans up after printing', async () => {
    const user = userEvent.setup()
    const print = vi.fn(() => {
      expect(document.body.classList.contains('sheet-printing')).toBe(true)
      expect(document.body.classList.contains('sheet-inline-printing')).toBe(true)
      const surface = Array.from(document.body.children).find((node) =>
        node.classList.contains('sheet-print-inline'),
      ) as HTMLElement | undefined
      expect(surface).toBeTruthy()
      const page = surface!.querySelector('.sheet-page') as HTMLElement
      expect(within(page).getByText('Always state the interval')).toBeVisible()
      expect(within(page).queryByText('Integrating factor')).not.toBeInTheDocument()
      expect(surface!.textContent).not.toContain('Your class')
      expect(surface!.textContent).not.toContain('Save sheet')
    })
    vi.spyOn(window, 'print').mockImplementation(print)
    render(
      <div className="beat-view">
        <SheetPanel inline data={data()} close={vi.fn()} save={vi.fn(() => undefined)} />
      </div>,
    )
    const check = screen.getByRole('region', { name: 'Your kept Bank entries' })
    await user.click(within(check).getByRole('checkbox', { name: 'Integrating factor' }))
    await user.click(screen.getByRole('button', { name: 'Print the sheet' }))
    expect(print).toHaveBeenCalledTimes(1)
    expect(document.body.classList.contains('sheet-printing')).toBe(true)
    window.dispatchEvent(new Event('afterprint'))
    expect(document.body.classList.contains('sheet-printing')).toBe(false)
    expect(document.body.classList.contains('sheet-inline-printing')).toBe(false)
    expect(document.querySelector('.sheet-print-inline')).toBeNull()
  })

  test('inline print styles escape Beat containment instead of clipping a fixed preview', () => {
    const here = new URL(import.meta.url)
    const css = readFileSync(new URL('../src/ui/sheet.css', here), 'utf8')
    expect(css).not.toMatch(/\.sheet-panel-inline \.sheet-page\s*\{[^}]*position:\s*fixed/)
    expect(css).toMatch(/body\.sheet-printing\.sheet-inline-printing\s*>\s*\*:not\(\.sheet-print-inline\)\s*\{[^}]*display:\s*none/)
    expect(css).toMatch(/\.sheet-print-inline/)
  })

  test('printing an empty preview says so instead of sending a blank sheet to the printer', async () => {
    const user = userEvent.setup()
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    const empty = { ...data(), sheet: { entryIds: [], updatedAt: 10 } }
    render(<SheetPanel data={empty} close={vi.fn()} save={vi.fn(() => undefined)} />)
    await user.click(screen.getByRole('button', { name: 'Print the sheet' }))
    expect(print).not.toHaveBeenCalled()
    expect(document.body.classList.contains('sheet-printing')).toBe(false)
    expect(screen.getByText('Nothing to print yet.')).toBeVisible()
  })

  test('bulk picks report what changed concisely and saving reports the result', async () => {
    const user = userEvent.setup()
    render(<SheetPanel data={data()} close={vi.fn()} save={vi.fn(() => undefined)} />)
    await user.click(screen.getByRole('button', { name: 'Clear shown' }))
    expect(screen.getByText('Removed 2 entries.')).toBeVisible()
    expect(screen.getByText('0 selected')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Select shown' }))
    expect(screen.getByText('Added 2 entries.')).toBeVisible()
    expect(screen.getByText('2 selected')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save sheet' }))
    expect(screen.getByText('Sheet saved.')).toBeVisible()
  })

  test('the dialog keeps its 1120px width and the sheet search wins the shared input rule', () => {
    // Not new URL('../src/ui/x', import.meta.url): vitest rewrites that pair to the server URL.
    const here = new URL(import.meta.url)
    const css = readFileSync(new URL('../src/ui/sheet.css', here), 'utf8')
    const panel = /\.study-modal\.sheet-panel\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    // studio.css caps every .study-modal at min(92vw, 600px); the sheet overrides that cap,
    // or its two-column layout collapses into one narrow strip.
    expect(panel).toMatch(/max-width:\s*min\(1120px, calc\(100vw - 32px\)\)/)
    expect(panel).toMatch(/width:\s*min\(1120px, calc\(100vw - 32px\)\)/)
    // studio.css sets .study-modal input[type=search] with more weight than a bare
    // .sheet-search input, so the sheet names the panel and the search together.
    expect(css).toMatch(/\.study-modal\.sheet-panel \.sheet-search input\s*\{/)
    expect(css).toMatch(/grid-template-columns:\s*minmax\(0, 0\.95fr\) minmax\(0, 1\.05fr\)/)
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
  const check = within(dialog).getByRole('region', { name: 'Your kept Bank entries' })
  // No saved sheet yet: both kept entries start on it. Untick the formula so only the rule is saved.
  expect(within(check).getByRole('checkbox', { name: /Integrating factor/ })).toBeChecked()
  await user.click(within(check).getByRole('checkbox', { name: /Integrating factor/ }))
  await user.click(within(dialog).getByRole('button', { name: 'Save sheet' }))
  await waitFor(() => expect(saved().sheet?.entryIds).toEqual(['b']))
  expect(await screen.findByText('Sheet saved. Undo is in History.')).toBeVisible()
  // Saving the same picks again is a no-op, and the panel says so rather than "Sheet saved."
  await user.click(within(dialog).getByRole('button', { name: 'Save sheet' }))
  expect(await within(dialog).findByText('Nothing changed.')).toBeVisible()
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


test('saving with nothing ticked stores an explicit empty sheet and it stays empty on reopen', async () => {
  const user = userEvent.setup()
  const { teacher, saved } = room(withDesk(data()))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, '/sheet {Enter}')
  let dialog = await screen.findByRole('dialog', { name: 'Exam sheet' })
  const check = within(dialog).getByRole('region', { name: 'Your kept Bank entries' })
  await user.click(within(check).getByRole('checkbox', { name: /Integrating factor/ }))
  await user.click(within(check).getByRole('checkbox', { name: 'Always state the interval' }))
  expect(within(check).queryAllByRole('checkbox').filter((node) => (node as HTMLInputElement).checked)).toHaveLength(0)
  await user.click(within(dialog).getByRole('button', { name: 'Save sheet' }))
  await waitFor(() => expect(saved().sheet).toEqual({ entryIds: [], updatedAt: expect.any(Number) }))
  expect(within(dialog).getByRole('button', { name: 'Save sheet' })).toBeVisible()
  await user.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!)

  await user.type(screen.getByLabelText('Ask the teacher'), '/sheet {Enter}')
  dialog = await screen.findByRole('dialog', { name: 'Exam sheet' })
  const reopened = within(dialog).getByRole('region', { name: 'Your kept Bank entries' })
  const boxes = within(reopened).getAllByRole('checkbox') as HTMLInputElement[]
  expect(boxes.every((node) => !node.checked)).toBe(true)
  expect(within(dialog).queryByText(/Starting with your/)).not.toBeInTheDocument()
  expect(teacher).not.toHaveBeenCalled()
})

test('bulk picks affect only visible results and stay drafts until saved', async () => {
  const user = userEvent.setup()
  const save = vi.fn()
  render(<SheetPanel data={data()} close={vi.fn()} save={save} />)
  await user.type(screen.getByRole('searchbox'), 'integrating')
  await user.click(screen.getByRole('button', {name: 'Clear shown'}))
  expect(screen.getByText('1 selected')).toBeVisible()
  expect(save).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', {name: 'Save sheet'}))
  expect(save).toHaveBeenCalledWith(['b'])
})
