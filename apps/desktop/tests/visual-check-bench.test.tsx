import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import proposedInterviewChecks from '../../../docs/superpowers/plans/interview-pack-checks.json?raw'
import type { Subject } from '../src/contracts'
import { VisualCheckBench } from '../src/ui/VisualCheck'
import { visualCheckLoad } from '../src/ui/visualCheckContent'
import {
  buildVisualCheckSubject,
  parseVisualCheckContent,
  parseVisualCheckJson,
  updateVisualCheckNote,
  type VisualCheckLoad,
} from '../src/ui/visualCheckLogic'

const shipped = visualCheckLoad.ok ? visualCheckLoad.content : undefined

function Harness({ load, initial, onOpen = vi.fn() }: { load: VisualCheckLoad; initial?: Subject; onOpen?: () => void }) {
  const [data, setData] = useState<Subject>(
    () => initial ?? buildVisualCheckSubject((load as Extract<VisualCheckLoad, { ok: true }>).content, 1),
  )
  return (
    <>
      <VisualCheckBench
        load={load}
        review={data.visualCheck}
        onRate={(check, patch) => setData((current) => updateVisualCheckNote(current, check, patch, 2))}
        onDone={() => setData((current) => ({ ...current, visualCheck: { ...current.visualCheck!, doneAt: 9 } }))}
        onOpen={onOpen}
      />
      <output data-testid="notes">{JSON.stringify(data.visualCheck?.notes ?? {})}</output>
    </>
  )
}

const notes = () => JSON.parse(screen.getByTestId('notes').textContent ?? '{}')

function small(extra: object[] = []): VisualCheckLoad {
  return parseVisualCheckContent({
    version: 'v',
    title: 'Visual check',
    intro: 'Test run.',
    checks: [
      { id: 'one', rev: 1, area: 'A', tag: 'new', title: 'First check', why: 'w', when: 'w', steps: ['Press **it**'], expect: ['e'] },
      { id: 'two', rev: 1, area: 'B', tag: 'fixed', title: 'Second check', youSaid: 'It broke', fix: 'Now it works', why: 'w', when: 'w', steps: ['s'], expect: ['e'] },
      { id: 'three', rev: 1, area: 'C', tag: 'changed', title: 'Third check', why: 'w', when: 'w', steps: ['s'], expect: ['e'] },
      ...extra,
    ],
  })
}

const strip = () => screen.getByRole('list', { name: 'Checks' })
const jump = async (user: ReturnType<typeof userEvent.setup>, title: string) =>
  user.click(within(strip()).getByRole('button', { name: new RegExp(`^\\d+\\. ${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} ·`) }))

test.each(shipped?.checks.filter((check) => check.example) ?? [])(
  'shipped check $id shows the things its steps name',
  async (check) => {
    const user = userEvent.setup()
    render(<Harness load={visualCheckLoad} />)
    await jump(user, check.title)
    expect(screen.getByRole('heading', { level: 2, name: check.title })).toBeVisible()
    const example = screen.getByLabelText('Live example')
    for (const target of check.targets ?? []) {
      expect(within(example).getAllByText(target, { exact: false }).length, `${check.id}: ${target}`).toBeGreaterThan(0)
    }
  },
)

test('the proposed interview checks load with their synthetic examples', async () => {
  const load = parseVisualCheckJson(proposedInterviewChecks)
  if (!load.ok) throw Error(load.issues.join('\n'))
  const user = userEvent.setup()
  render(<Harness load={load} />)
  for (const check of load.content.checks) {
    expect(shipped?.checks.find((item) => item.id === check.id)).toEqual(check)
    await jump(user, check.title)
    const example = within(screen.getByLabelText('Live example'))
    for (const target of check.targets ?? []) {
      expect(example.getByRole('button', { name: target })).toBeVisible()
    }
  }
})

test('every shipped check that embeds an example names at least one target', () => {
  for (const check of shipped?.checks ?? []) if (check.example) expect(check.targets?.length, check.id).toBeGreaterThan(0)
})

test('Works rates and moves to the next unrated check; the other verdicts put the cursor in the note', async () => {
  const user = userEvent.setup()
  render(<Harness load={small()} />)
  expect(screen.getByRole('heading', { level: 2, name: 'First check' })).toBeVisible()
  expect(screen.getByText('3 left to test')).toBeVisible()
  await user.click(screen.getByRole('button', { name: /^Works/ }))
  expect(notes().one).toMatchObject({ status: 'looks-right', rev: 1 })
  expect(screen.getByRole('heading', { level: 2, name: 'Second check' })).toBeVisible()
  expect(screen.getByText(/It broke/)).toBeVisible()
  expect(screen.getByText('Fixed after your note')).toBeVisible()
  await user.click(screen.getByRole('button', { name: /^Broken/ }))
  expect(screen.getByRole('textbox', { name: 'Note for Claude' })).toHaveFocus()
  await user.type(screen.getByRole('textbox', { name: 'Note for Claude' }), 'Still 1 off')
  // Typing a digit in the note never rates.
  expect(notes().two).toMatchObject({ status: 'broken', text: 'Still 1 off' })
  expect(screen.getByRole('heading', { level: 2, name: 'Second check' })).toBeVisible()
})

test('number keys rate, arrows move, and finishing offers Mark done', async () => {
  const user = userEvent.setup()
  render(<Harness load={small()} />)
  await user.keyboard('{ArrowRight}')
  expect(screen.getByRole('heading', { level: 2, name: 'Second check' })).toBeVisible()
  await user.keyboard('{ArrowLeft}')
  expect(screen.getByRole('heading', { level: 2, name: 'First check' })).toBeVisible()
  await user.keyboard('1')
  expect(screen.getByRole('heading', { level: 2, name: 'Second check' })).toBeVisible()
  await user.keyboard('1')
  await user.keyboard('4')
  expect(notes().three.status).toBe('cant-test')
  expect(screen.getByText('All tested')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Finish' }))
  expect(screen.getByRole('heading', { name: 'Every check has a verdict' })).toBeVisible()
  expect(screen.getByText(/2 work · 1 flagged for Claude/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Mark done' }))
  expect(screen.getByRole('button', { name: 'Marked done' })).toBeDisabled()
})

test('pressing the same verdict again clears it', async () => {
  const user = userEvent.setup()
  render(<Harness load={small()} />)
  await user.click(screen.getByRole('button', { name: /^Needs work/ }))
  expect(screen.getByRole('button', { name: /^Needs work/ })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: /^Needs work/ }))
  expect(notes().one).toBeUndefined()
})

test('a check bumped after rating comes back with the earlier verdict shown', async () => {
  const first = small()
  if (!first.ok) throw new Error('bad fixture')
  let data = buildVisualCheckSubject(first.content, 1)
  data = updateVisualCheckNote(data, first.content.checks[0]!, { status: 'needs-work', text: 'too small' }, 2)
  data = updateVisualCheckNote(data, first.content.checks[1]!, { status: 'looks-right' }, 2)
  const bumped = parseVisualCheckContent({
    ...first.content,
    checks: first.content.checks.map((check) => (check.id === 'one' ? { ...check, rev: 2 } : check)),
  })
  render(<Harness load={bumped} initial={data} />)
  expect(screen.getByRole('heading', { level: 2, name: 'First check' })).toBeVisible()
  expect(screen.getByText('Changed since you rated it')).toBeVisible()
  expect(screen.getByText(/Earlier you said: Needs work · “too small”/)).toBeVisible()
  expect(screen.getByText('2 left to test')).toBeVisible()
})

test('an example keeps your edits when you step away and back, until Reset example', async () => {
  const user = userEvent.setup()
  const load = small([
    {
      id: 'notes-stay', rev: 1, area: 'Notes', tag: 'fixed', title: 'Notes stay', youSaid: 'gone', fix: 'kept',
      why: 'w', when: 'w', steps: ['Add a note in **Notes**'], expect: ['e'],
      example: { kind: 'study', mode: 'cards' }, targets: ['Notes'],
    },
  ])
  render(<Harness load={load} />)
  await jump(user, 'Notes stay')
  const example = () => within(screen.getByLabelText('Live example'))
  await user.click(example().getAllByRole('button', { name: /^Add a note to/ })[0]!)
  await user.type(example().getByRole('textbox', { name: 'Note' }), 'My own line')
  await user.click(example().getByRole('button', { name: 'Save note' }))
  await user.click(screen.getByRole('button', { name: /^Next/ }))
  expect(screen.getByRole('heading', { level: 2, name: 'First check' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: /Previous/ }))
  expect(example().getByText('My own line')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Reset example' }))
  expect(example().queryByText('My own line')).toBeNull()
})

test('keys typed inside the example never rate the check', async () => {
  const user = userEvent.setup()
  const load = small([
    {
      id: 'typing', rev: 1, area: 'Notes', tag: 'new', title: 'Typing check',
      why: 'w', when: 'w', steps: ['Type'], expect: ['e'],
      example: { kind: 'study', mode: 'cards' }, targets: ['Notes'],
    },
  ])
  render(<Harness load={load} />)
  await jump(user, 'Typing check')
  const example = screen.getByLabelText('Live example')
  await user.click(within(example).getAllByRole('button', { name: /^Add a note to/ })[0]!)
  await user.type(within(example).getByRole('textbox', { name: 'Note' }), '1')
  expect(notes().typing).toBeUndefined()
})

test('the open button runs the real command', async () => {
  const user = userEvent.setup()
  const onOpen = vi.fn()
  const load = small([
    { id: 'real', rev: 1, area: 'Notes', tag: 'new', title: 'Real notes', why: 'w', when: 'w', steps: ['s'], expect: ['e'], open: { command: 'clips', label: 'Open your real Notes' } },
  ])
  render(<Harness load={load} onOpen={onOpen} />)
  await jump(user, 'Real notes')
  await user.click(screen.getByRole('button', { name: 'Open your real Notes' }))
  expect(onOpen).toHaveBeenCalledWith('clips', '')
})

test('invalid content shows what is wrong instead of a blank card', () => {
  render(<VisualCheckBench load={{ ok: false, issues: ['checks.0.id: duplicate id a'] }} onRate={vi.fn()} onDone={vi.fn()} onOpen={vi.fn()} />)
  expect(screen.getByRole('alert')).toHaveTextContent('checks.0.id: duplicate id a')
})

test('the reader example opens its action bar on the page, outside the contained example box', async () => {
  const user = userEvent.setup()
  const load = small([
    {
      id: 'reader-portal', rev: 1, area: 'Reader', tag: 'new', title: 'Reader portal',
      why: 'w', when: 'w', steps: ['Select a sentence in **Sampling notes.md**'], expect: ['e'],
      example: { kind: 'study', mode: 'reader' }, targets: ['Sampling notes.md'],
    },
  ])
  render(<Harness load={load} />)
  await jump(user, 'Reader portal')
  const example = screen.getByLabelText('Live example')
  const text = within(example).getByText(/Its standard error measures/)
  const node = text.firstChild!
  const range = document.createRange()
  range.setStart(node, 0)
  range.setEnd(node, 20)
  act(() => {
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
  })
  await act(async () => {
    text.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  })
  const bar = screen.getByRole('toolbar', { name: 'Selection actions' })
  expect(example.contains(bar)).toBe(false)
  for (const name of ['Highlight', 'Add to bank', 'Ask']) {
    expect(within(bar).getByRole('button', { name })).toBeVisible()
  }
  window.getSelection()!.removeAllRanges()
})

test('after a Reset, new edits still survive leaving the subject and coming back', async () => {
  const user = userEvent.setup()
  const load = small([
    {
      id: 'notes-remount', rev: 1, area: 'Notes', tag: 'new', title: 'Notes remount',
      why: 'w', when: 'w', steps: ['Add a note in **Notes**'], expect: ['e'],
      example: { kind: 'study', mode: 'cards' }, targets: ['Notes'],
    },
  ])
  const note = async (text: string) => {
    const example = within(screen.getByLabelText('Live example'))
    await user.click(example.getAllByRole('button', { name: /^(Add a note to|Edit note on) highlight/ })[0]!)
    const box = example.getByRole('textbox', { name: 'Note' })
    await user.clear(box)
    await user.type(box, text)
    await user.click(example.getByRole('button', { name: 'Save note' }))
  }
  const first = render(<Harness load={load} />)
  await jump(user, 'Notes remount')
  await note('before reset')
  await user.click(screen.getByRole('button', { name: 'Reset example' }))
  await note('after reset')
  first.unmount()
  render(<Harness load={load} />)
  await jump(user, 'Notes remount')
  const example = within(screen.getByLabelText('Live example'))
  expect(example.getByText('after reset')).toBeVisible()
  expect(example.queryByText('before reset')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Reset example' }))
})
