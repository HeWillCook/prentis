import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { VisualCheckBench, parseVisualCheckContent } from '../src/ui/VisualCheck'
import type { ExampleLab } from '../src/ui/exampleLab'

// Feature regressions driven through each example inside the visual check runner, so Reset
// example is the runner's own. Ported from the first visual check's inline page tests.
const examples: Record<string, ExampleLab> = {
  sheet: { kind: 'sheet', mode: 'sheet' },
  'shell-access': { kind: 'access', mode: 'all' },
  'bank-formula-terms': { kind: 'bank', mode: 'formula' },
  'trial5-library-bank': { kind: 'library', mode: 'bank' },
  'trial5-quick-open-bank': { kind: 'library', mode: 'quick-open' },
  'trial5-save-rename': { kind: 'saving', mode: 'dialog' },
  'trial5-keep-undo': { kind: 'bank', mode: 'keep' },
  'trial5-year-picker': { kind: 'sitting', mode: 'contract' },
  'trial5-timed-clock': { kind: 'sitting', mode: 'questions' },
  'trial5-desk-drag': { kind: 'desk', mode: 'drag' },
  'trial5-sitting-setup': { kind: 'sitting', mode: 'setup' },
  'trial5-sitting-review': { kind: 'sitting', mode: 'review' },
  'trial6-retry': { kind: 'sitting', mode: 'practice' },
}

let run = 0
function page(name: string) {
  const noop = () => {}
  // A fresh check id per render keeps each test's example memory separate.
  const load = parseVisualCheckContent({
    version: 'test',
    title: 'Test',
    intro: 'Test run.',
    checks: [
      {
        id: `ported-${++run}`, rev: 1, area: 'Area', tag: 'new', title: name,
        why: 'w', when: 'w', steps: ['s'], expect: ['e'], example: examples[name]!,
      },
    ],
  })
  return render(<VisualCheckBench load={load} onRate={noop} onDone={noop} onOpen={noop} />)
}

test('resetting an inline sheet restores its picks without touching the seed', async () => {
  const user = userEvent.setup()
  page('sheet')
  const sheet = () => within(screen.getByRole('region', { name: 'Exam sheet' }))
  await user.click(sheet().getByRole('button', {name: 'Clear shown'}))
  expect(sheet().getByText('0 selected')).toBeVisible()
  await user.click(screen.getByRole('button', {name: 'Reset example'}))
  expect(sheet().getByText('7 selected')).toBeVisible()
})

test('a keyboard reader can turn on line focus inside the Beat', async () => {
  const user = userEvent.setup()
  page('shell-access')
  await user.click(screen.getByRole('checkbox', {name: 'Line focus'}))
  expect(screen.getByText(/A larger sample/)).toHaveAttribute('data-reading-block')
})

test('the fraction example actually marks the whole denominator', () => {
  const view = page('bank-formula-terms')
  expect(view.container.querySelector('.eq-stacked .mfrac')).toBeTruthy()
})

test('a cleared sheet stays empty after closing and reopening it in the Beat', async () => {
  const user = userEvent.setup()
  page('sheet')
  for (const name of ['Clear shown', 'Save sheet', 'Close', 'Reopen sheet']) {
    await user.click(screen.getByRole('button', {name}))
  }
  expect(screen.getByText('0 selected')).toBeVisible()
})

test('Library inline Bank expands the exact matching entry in place', async () => {
  const user = userEvent.setup()
  page('trial5-library-bank')
  const matches = await screen.findAllByRole('button', {
    name: 'Open Two-sided 100(1 - α)% CI on μ in Library',
  })
  expect(matches).toHaveLength(2)
  await user.click(matches[1]!)
  const revealed = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-working-ci"]')!
  const sibling = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-dup-ci"]')!
  expect(revealed.querySelector('button')).toHaveAttribute('aria-expanded', 'true')
  expect(within(revealed).getByText(/population standard deviation is unknown/)).toBeVisible()
  expect(sibling.querySelector('button')).toHaveAttribute('aria-expanded', 'false')
})

test('Quick Open Bank searches duplicate titles and opens the exact entry inline', async () => {
  const user = userEvent.setup()
  page('trial5-quick-open-bank')
  await user.click(screen.getByRole('button', { name: 'Quick Open' }))
  const dialog = await screen.findByRole('dialog', { name: 'Open' })
  await user.type(within(dialog).getByRole('combobox'), 'Two-sided 100')
  const matches = within(dialog).getAllByRole('option', {
    name: /Two-sided 100\(1 - α\)% CI on μ/,
  })
  expect(matches).toHaveLength(2)
  await user.click(matches[1]!)
  const opened = await waitFor(() => {
    const node = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-dup-ci"]')
    expect(node).toBeTruthy()
    return node!
  })
  expect(opened.querySelector('button.bank-module-toggle')).toHaveAttribute('aria-expanded', 'true')
  expect(opened).toHaveTextContent(/population standard deviation is known/)
})

test('save card check names the card, shows it in Saved and renames it there', async () => {
  const user = userEvent.setup()
  page('trial5-save-rename')
  await user.click(screen.getByRole('button', { name: 'Save Sampling notes' }))
  const dialog = await screen.findByRole('dialog', { name: 'Save to Library' })
  const name = within(dialog).getByLabelText('Name')
  await user.clear(name)
  await user.type(name, 'My sampling notes')
  await user.click(within(dialog).getByRole('button', { name: 'Save' }))
  const saved = screen.getByRole('region', { name: 'Saved' })
  expect(within(saved).getByText('My sampling notes')).toBeVisible()
  await user.click(within(saved).getByRole('button', { name: 'Rename My sampling notes' }))
  const rename = within(saved).getByLabelText('Rename My sampling notes')
  await user.clear(rename)
  await user.type(rename, 'Renamed copy{Enter}')
  expect(within(saved).getByText('Renamed copy')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Sampling notes' })).toBeVisible()
})

test('Keep shows Undo on the row and Undo returns the suggestion', async () => {
  const user = userEvent.setup()
  page('trial5-keep-undo')
  const suggested = () => screen.getByRole('region', { name: 'Suggested — keep or remove' })
  const keepsBefore = within(suggested()).getAllByRole('button', { name: 'Keep' }).length
  await user.click(within(suggested()).getAllByRole('button', { name: 'Keep' })[0]!)
  expect(within(suggested()).getAllByRole('button', { name: 'Keep' })).toHaveLength(keepsBefore - 1)
  await user.click(screen.getByRole('button', { name: /^Undo/ }))
  expect(within(suggested()).getAllByRole('button', { name: 'Keep' })).toHaveLength(keepsBefore)
})

test('year picker zooms through years and saves the chosen date', async () => {
  const user = userEvent.setup()
  page('trial5-year-picker')
  await user.click(screen.getByRole('button', { name: 'Open calendar' }))
  await user.click(screen.getByRole('button', { name: /^[A-Z][a-z]+ \d{4}$/ }))
  await user.click(screen.getByRole('button', { name: /^\d{4}$/ }))
  await user.click(screen.getByRole('button', { name: 'Next decade' }))
  const years = screen.getByRole('group', { name: /^Years / })
  const year = within(years).getAllByRole('button')[2]!
  const picked = year.textContent!.trim()
  await user.click(year)
  await user.click(screen.getByRole('button', { name: 'March' }))
  await user.click(screen.getByRole('button', { name: `14 March ${picked}` }))
  await user.click(screen.getByRole('button', { name: 'Save exam date' }))
  expect(screen.getByText(`Current exam date: ${picked}-03-14`)).toBeVisible()
})

test('timed questions show a ticking clock that can be hidden', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-15T09:00:00Z'))
  try {
    page('trial5-timed-clock')
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show clock' }))
    expect(screen.getByRole('timer')).toHaveTextContent('Time remaining 5:00')
    expect(screen.getByRole('timer')).toHaveTextContent('Elapsed 0:00')
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(screen.getByRole('timer')).toHaveTextContent('Time remaining 4:58')
    expect(screen.getByRole('timer')).toHaveTextContent('Elapsed 0:02')
    fireEvent.click(screen.getByRole('button', { name: 'Hide clock' }))
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

test('desk drag example resizes the split and reset restores it', async () => {
  page('trial5-desk-drag')
  const divider = await screen.findByRole('separator', { name: 'Resize columns' })
  expect(divider).toHaveAttribute('aria-valuenow', '61')
  fireEvent.keyDown(divider, { key: 'ArrowRight' })
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '63'))
  fireEvent.click(screen.getByRole('button', { name: 'Reset split' }))
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '61'))
})

test('sitting setup starts only on click and opens the sitting with the clock hidden', async () => {
  const user = userEvent.setup()
  page('trial5-sitting-setup')
  expect(screen.getByRole('region', { name: 'Sitting setup' })).toBeVisible()
  await user.click(screen.getByRole('radio', { name: 'Timed' }))
  expect(screen.getByLabelText('Time limit (minutes)')).toHaveValue(50)
  await user.click(screen.getByRole('button', { name: 'Start sitting' }))
  expect(screen.getByRole('heading', { name: 'Exam sitting' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Show clock' })).toBeVisible()
  expect(screen.queryByRole('timer')).not.toBeInTheDocument()
})

test('sitting review runs blind retry, miss tagging and the wrapper', async () => {
  const user = userEvent.setup()
  page('trial5-sitting-review')
  expect(screen.getByRole('heading', { name: 'Blind review' })).toBeVisible()
  const blind = screen.getByLabelText('Blind answer for question 1')
  await user.type(blind, '5')
  await user.click(screen.getByRole('button', { name: 'Save blind answer' }))
  expect(screen.getByText(/key hidden until you compare/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Compare with the key' }))
  expect(screen.getByLabelText('Comparison for question 1')).toHaveTextContent('You improved')
  const misses = screen.getByRole('heading', { name: 'Tag misses' }).closest('section')!
  await user.click(within(misses).getByRole('radio', { name: 'A slip' }))
  expect(screen.getByText('Miss tagged: A slip.')).toBeVisible()
  const wrapper = screen.getByRole('heading', { name: 'Wrapper' }).closest('section')!
  await user.click(within(wrapper).getByRole('radio', { name: 'I ran out of time' }))
  await user.click(within(wrapper).getByRole('radio', { name: 'Timing' }))
  await user.click(within(wrapper).getByRole('radio', { name: 'Tomorrow' }))
  await user.click(within(wrapper).getByRole('button', { name: 'Save wrapper' }))
  expect(within(wrapper).getByText('Timed practice is suggested.')).toBeVisible()
})

test('mixed practice starts method first and reveals the answer field after a choice', async () => {
  const user = userEvent.setup()
  page('trial6-retry')
  expect(screen.getByText('Method first')).toBeVisible()
  expect(screen.queryByLabelText('Final answer')).not.toBeInTheDocument()
  const choices = screen.getByRole('group', { name: 'Choose the method' })
  const buttons = within(choices).getAllByRole('button')
  expect(buttons.length).toBeGreaterThan(1)
  for (const button of buttons) {
    await user.click(button)
    if (screen.queryByLabelText('Final answer')) break
  }
  const answer = screen.getByLabelText('Final answer')
  await user.type(answer, '999')
  await user.click(screen.getByRole('button', {name:'Check'}))
  expect(answer).toHaveFocus()
  await user.clear(answer)
  await user.type(answer, '998{Enter}')
  expect(answer).toHaveValue('998')
  expect(screen.getByText('Item 1 of 8')).toBeVisible()
  expect(screen.getByRole('button', {name:'Check'})).toBeEnabled()
})
