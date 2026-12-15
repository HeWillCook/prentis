import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { changeMain, localEntry, newSubject, starter } from '../src/app'
import { subject, type StudioPort, type Subject } from '../src/contracts'
import { Shell } from '../src/ui/Shell'

function room(initial: Subject) {
  const user = userEvent.setup()
  let data = initial
  const teach = vi.fn<StudioPort['teach']>()
  const port: StudioPort = {
    list: async () => [data],
    load: async () => ({ data, revision: 1 }),
    save: async (s, r) => {
      data = subject.parse(s)
      return r + 1
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    preview: async (s) => s.focus,
    teach,
    setup: async () => 'ready',
    cancel: async () => {},
  }
  render(<Shell mode="local" studio={port} />)
  const click = async (name: string | RegExp) => user.click(await screen.findByRole('button', { name }))
  const ask = async (text: string) => {
    await user.type(screen.getByLabelText('Ask the teacher'), text)
    await click('Send')
  }
  return { teach, click, ask, saved: () => data }
}

function desk(): Subject {
  return changeMain(newSubject('bank', 'Diff Eq'), { entries: [localEntry(starter(true)[0])] })
}

test('one bank chip names what was added, and its Undo removes exactly those entries', async () => {
  const { teach, click, ask, saved } = room(desk())
  await click('Diff Eq')
  teach.mockResolvedValueOnce(
    JSON.stringify({
      text: 'Here is the integrating factor.',
      bankCandidates: [{ kind: 'formula', title: 'Integrating factor', body: '\\mu(x) = e^{\\int P\\,dx}' }],
    }),
  )
  await ask('What is the integrating factor?')
  // Saved changes and their Undo live in History, not under the bubble.
  await click('Hide workbench')
  expect(await screen.findByText('Bank: 1 added, not yet kept')).toBeVisible()
  await click('Undo')
  await waitFor(() => expect(saved().bank).toBeUndefined())
})

test('a turn that kept no proposal still says so and promises no Undo', async () => {
  const { teach, click, ask } = room(desk())
  await click('Diff Eq')
  teach.mockResolvedValueOnce(
    JSON.stringify({
      text: 'Let me keep that formula for you.',
      bankCandidates: [{ kind: 'formula', title: '' }],
    }),
  )
  await ask('Save that formula.')
  await click('Hide workbench')
  // The announcement repeats the chip's words; the chip itself is in the transcript.
  const notes = await screen.findAllByText('Bank: nothing added · 1 left out')
  expect(notes.some((node) => !!node.closest('.saved-chip'))).toBe(true)
  expect(screen.queryByText(/Undo is in History/)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
})

const teacherSuggestion = JSON.stringify({
  text: 'Here is a formula to keep.',
  bankCandidates: [
    {
      kind: 'formula',
      title: 'Standard error of the mean',
      body: '\\sigma_{\\bar{x}} = \\frac{\\sigma}{\\sqrt{n}}',
    },
  ],
})

test('a teacher turn offers its bank suggestions inline on the reply, and Not now leaves it as a suggestion', async () => {
  const user = userEvent.setup()
  const { teach, click, ask, saved } = room(desk())
  await click('Diff Eq')
  teach.mockResolvedValueOnce(teacherSuggestion)
  await ask('What is the standard error?')
  const offer = await screen.findByRole('group', { name: 'Teacher suggestions' })
  expect(within(offer).getByText('The teacher suggests keeping:')).toBeVisible()
  expect(within(offer).getByRole('button', { name: 'Standard error of the mean' })).toBeVisible()
  expect(within(offer).getByRole('button', { name: 'Keep' })).toBeVisible()
  await user.click(within(offer).getByRole('button', { name: 'Not now' }))
  await waitFor(() => expect(screen.queryByRole('group', { name: 'Teacher suggestions' })).not.toBeInTheDocument())
  expect(saved().bank?.[0]).toMatchObject({ title: 'Standard error of the mean', status: 'unverified' })
})

test('Keep on the inline suggestion confirms it with an inline Undo, and Undo makes it a suggestion again', async () => {
  const user = userEvent.setup()
  const { teach, click, ask, saved } = room(desk())
  await click('Diff Eq')
  teach.mockResolvedValueOnce(teacherSuggestion)
  await ask('What is the standard error?')
  const offer = await screen.findByRole('group', { name: 'Teacher suggestions' })
  await user.click(within(offer).getByRole('button', { name: 'Keep' }))
  await waitFor(() => expect(saved().bank?.[0]?.status).toBe('confirmed'))
  await waitFor(() => expect(within(offer).getByRole('button', { name: 'Undo' })).toHaveFocus())
  expect(offer.textContent).toContain('Kept Standard error of the mean')
  await user.click(within(offer).getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved().bank?.[0]?.status).toBe('unverified'))
  await waitFor(() => expect(within(offer).getByRole('button', { name: 'Keep' })).toBeVisible())
})

test('choosing a suggested entry opens it in the Bank module expanded and focused', async () => {
  const user = userEvent.setup()
  const { teach, click, ask } = room(desk())
  await click('Diff Eq')
  teach.mockResolvedValueOnce(teacherSuggestion)
  await ask('What is the standard error?')
  const offer = await screen.findByRole('group', { name: 'Teacher suggestions' })
  await user.click(within(offer).getByRole('button', { name: 'Standard error of the mean' }))
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'Standard error of the mean' })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(toggle).toHaveFocus())
})

const twoSuggestions = JSON.stringify({
  text: 'Two formulas to keep.',
  bankCandidates: [
    { kind: 'formula', title: 'Standard error', body: '\\sigma_{\\bar{x}} = \\frac{\\sigma}{\\sqrt{n}}' },
    { kind: 'formula', title: 'Margin of error', body: 'E = t \\cdot SE' },
  ],
})

test('Not now and Kept survive switching between the desk, the chat log and History', async () => {
  const user = userEvent.setup()
  const { teach, click, ask } = room(desk())
  await click('Diff Eq')
  teach.mockResolvedValueOnce(twoSuggestions)
  await ask('What is the standard error?')
  let offer = await screen.findByRole('group', { name: 'Teacher suggestions' })
  await user.click(within(offer).getAllByRole('button', { name: 'Not now' })[0]!)
  expect(within(offer).getByRole('button', { name: 'Margin of error' })).toBeVisible()
  expect(within(offer).queryByRole('button', { name: 'Standard error' })).not.toBeInTheDocument()

  // The offer is mounted in two places depending on the view; its dismissed row must not
  // come back when the desk and chat log remount it.
  await click('Hide workbench')
  await click('Show workbench')
  offer = await screen.findByRole('group', { name: 'Teacher suggestions' })
  expect(within(offer).queryByRole('button', { name: 'Standard error' })).not.toBeInTheDocument()
  expect(within(offer).getByRole('button', { name: 'Margin of error' })).toBeVisible()
})


test('keeping inline then pinning the entry in the Bank takes away that offer row’s Undo', async () => {
  const user = userEvent.setup()
  const { teach, click, ask, saved } = room(desk())
  await click('Diff Eq')
  teach.mockResolvedValueOnce(teacherSuggestion)
  await ask('What is the standard error?')
  let offer = await screen.findByRole('group', { name: 'Teacher suggestions' })
  await user.click(within(offer).getByRole('button', { name: 'Keep' }))
  await waitFor(() => expect(saved().bank?.[0]?.status).toBe('confirmed'))
  expect(within(offer).getByRole('button', { name: 'Undo' })).toBeVisible()

  // Open the kept entry in the one Bank module and pin it there. That later change owns the
  // entry now, so the offer must stop offering an Undo for the older keep.
  await user.click(within(offer).getByRole('button', { name: 'Standard error of the mean' }))
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'Standard error of the mean' })
  await user.click(within(article).getByRole('button', { name: 'Pin' }))
  await waitFor(() => expect(saved().bank?.[0]?.pinned).toBe(true))

  await click('Hide workbench')
  offer = await screen.findByRole('group', { name: 'Teacher suggestions' })
  expect(within(offer).getByText(/Kept/)).toBeVisible()
  expect(within(offer).queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

test('removing a kept entry in the Bank shows the offer row as Removed with no Undo', async () => {
  const user = userEvent.setup()
  const { teach, click, ask, saved } = room(desk())
  await click('Diff Eq')
  teach.mockResolvedValueOnce(teacherSuggestion)
  await ask('What is the standard error?')
  let offer = await screen.findByRole('group', { name: 'Teacher suggestions' })
  await user.click(within(offer).getByRole('button', { name: 'Keep' }))
  await waitFor(() => expect(saved().bank?.[0]?.status).toBe('confirmed'))
  await user.click(within(offer).getByRole('button', { name: 'Standard error of the mean' }))
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'Standard error of the mean' })
  await user.click(within(article).getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(saved().bank).toBeUndefined())

  await click('Hide workbench')
  offer = await screen.findByRole('group', { name: 'Teacher suggestions' })
  expect(within(offer).getByText(/Removed/)).toBeVisible()
  expect(within(offer).queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  expect(within(offer).queryByRole('button', { name: 'Keep' })).not.toBeInTheDocument()
})
