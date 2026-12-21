import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test } from 'vitest'
import { VisualStudyLab } from '../src/ui/VisualStudyLab'

// The embedded study labs for the faded example, reader, clips, writing and export
// checks. Every mode runs the real feature component over invented local Subject state:
// no course, no teacher request and no saved data.

function lab(mode: Parameters<typeof VisualStudyLab>[0]['mode']) {
  return render(<VisualStudyLab mode={mode} />)
}

function selectText(element: Element, start: number, end: number) {
  const node = element.firstChild
  if (!node) throw new Error('expected text content')
  const range = document.createRange()
  range.setStart(node, start)
  range.setEnd(node, end)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  fireEvent.mouseUp(element)
}

afterEach(() => {
  window.getSelection()?.removeAllRanges()
})

test('a study lab is labelled as a local simulation with its mode', () => {
  const view = lab('fade')
  const region = screen.getByRole('region', { name: 'Study lab' })
  expect(region).toHaveAttribute('data-lab-mode', 'fade')
  expect(within(region).getByText(/synthetic/i)).toBeVisible()
  expect(within(region).getByText(/no live calls/i)).toBeVisible()
  expect(screen.getByRole('region', { name: 'Faded worked example' })).toBeVisible()
  view.unmount()
})

test('fade runs a real faded ladder and a fresh mount resets the hidden steps', () => {
  const view = lab('fade')
  const faded = () => within(screen.getByRole('region', { name: 'Faded worked example' }))

  expect(faded().getByText(/standard error/i)).toBeVisible()
  fireEvent.click(faded().getByRole('button', { name: 'Hide last step' }))
  const attempt = faded().getByLabelText('Your attempt for step 3')
  fireEvent.change(attempt, { target: { value: '12 / 6 = 2' } })
  fireEvent.click(faded().getByRole('button', { name: 'Compare step 3' }))
  expect(faded().getByText('Evaluate √36 = 6, then divide: SE = 12 / 6 = 2.')).toBeVisible()
  expect(attempt).toHaveValue('12 / 6 = 2')

  view.unmount()
  lab('fade')
  expect(faded().getByRole('button', { name: 'Hide last step' })).toBeVisible()
  expect(faded().queryByRole('textbox')).not.toBeInTheDocument()
  expect(faded().queryByText('Compared')).not.toBeInTheDocument()
})

test('cards seeds three highlights in the real Notes list, kept until the lab remounts', async () => {
  const user = userEvent.setup()
  const view = lab('cards')
  const notes = () => within(screen.getByRole('region', { name: 'Notes' }))

  expect(notes().getByText('The sample mean adds the observations and divides by how many there are.')).toBeVisible()
  expect(notes().getByText('Quadrupling the sample size halves the standard error.')).toBeVisible()
  expect(notes().getByText('Standard error: how much the sample mean varies from sample to sample.')).toBeVisible()
  expect(notes().queryByRole('button', { name: /Reveal/ })).not.toBeInTheDocument()

  const quadruple = notes().getByText('Quadrupling the sample size halves the standard error.').closest('article')!
  await user.click(within(quadruple).getByRole('button', { name: /^Remove highlight/ }))
  expect(notes().queryByText('Quadrupling the sample size halves the standard error.')).not.toBeInTheDocument()

  view.unmount()
  lab('cards')
  expect(notes().getByText('Quadrupling the sample size halves the standard error.')).toBeVisible()
})

test('reader wraps the synthetic source, keeps Ask local and shows matching bank results inline', async () => {
  const user = userEvent.setup()
  lab('reader')

  expect(screen.getByRole('article', { name: 'Sampling notes.md · page 2' })).toBeVisible()
  expect(screen.getByRole('region', { name: 'Notes on this page' })).toBeVisible()
  const bank = screen.getByRole('region', { name: 'Bank results' })
  expect(within(bank).getByText('Standard error of the mean')).toBeVisible()

  const paragraph = screen.getByText(/^The sample mean adds the observations.*sample size n\./)
  const text = paragraph.textContent ?? ''
  const start = text.indexOf('standard error')
  selectText(paragraph, start, start + 'standard error'.length)
  const toolbar = screen.getByRole('toolbar', { name: 'Selection actions' })
  await user.click(within(toolbar).getByRole('button', { name: 'Ask' }))

  expect(screen.queryByRole('toolbar', { name: 'Selection actions' })).not.toBeInTheDocument()
  const local = screen.getByRole('region', { name: 'Local answer' })
  expect(within(local).getByRole('status')).toHaveTextContent('Local only · no teacher request')
  expect(local).toHaveTextContent('Selected: “standard error”')
  const matches = within(local).getByRole('list', { name: 'Matching bank entries' })
  expect(within(matches).getByText('Standard error of the mean')).toBeVisible()
})

test('reader Add to bank edits local state and lists the new unverified entry inline', async () => {
  const user = userEvent.setup()
  lab('reader')
  const paragraph = screen.getByText(/^The sample mean adds the observations.*sample size n\./)
  const passage = 'The sample mean adds the observations'
  selectText(paragraph, 0, passage.length)
  await user.click(screen.getByRole('button', { name: 'Add to bank' }))

  const bank = screen.getByRole('region', { name: 'Bank results' })
  expect(within(bank).getByText('Suggested')).toBeVisible()
  expect(within(bank).getByText(passage, { selector: 'strong' })).toBeVisible()
})
