import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { VisualLibraryLab } from '../src/ui/VisualLibraryLab'

test('in the Library, managing the bank uses the one Library search, shows Pinned, and a short edit form', async () => {
  const user = userEvent.setup()
  render(<VisualLibraryLab lab={{ kind: 'library', mode: 'manage' }} />)
  await user.click(screen.getByRole('button', { name: 'Manage entries' }))
  await screen.findByRole('combobox', { name: 'Filter by kind' })
  expect(screen.getAllByRole('searchbox')).toHaveLength(1)
  // The short list does not repeat under the manage view.
  expect(screen.queryByRole('button', { name: /^Open Residual in Library/ })).toBeNull()
  const pinned = screen.getByRole('region', { name: 'Pinned' })
  expect(within(pinned).getByText('My note')).toBeVisible()
  const search = screen.getByRole('searchbox', { name: 'Search library' })
  await user.type(search, 'residual')
  expect(screen.getByRole('heading', { name: 'Residual' })).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Pinned' })).toBeNull()
  await user.clear(search)
  const table = screen.getByRole('heading', { name: 'Common normal critical values' }).closest('article')!
  await user.click(within(table).getByRole('button', { name: 'Edit' }))
  const form = screen.getByText('More: symbols and when it applies').closest('details')!
  expect(form.open).toBe(false)
  for (const label of ['Kind', 'Title', 'The fact itself', 'My note', 'Topic']) expect(screen.getByLabelText(label)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  const ci = within(screen.getByRole('region', { name: 'Pinned' })).getAllByRole('article')[0]!
  await user.click(within(ci).getByRole('button', { name: 'Edit' }))
  expect(screen.getByText('More: symbols and when it applies').closest('details')!.open).toBe(true)
})
