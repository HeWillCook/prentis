import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { newSubject } from '../src/app'
import type { StudioPort, Subject } from '../src/contracts'
import { Studio } from '../src/ui/Studio'
import { VISUAL_CHECK_SUBJECT_ID, VISUAL_CHECK_SUBJECT_NAME } from '../src/ui/visualCheckLogic'

function port(rows: Subject[]): StudioPort {
  return {
    list: async () => rows.map((row) => ({ id: row.id, name: row.name })),
    load: async (id) => {
      const row = rows.find((candidate) => candidate.id === id)
      if (!row) throw Error('missing')
      return { data: row, revision: 1 }
    },
    save: async (_data, revision) => revision + 1,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready',
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  }
}

test('the dev subject does not count as a real subject for Studio onboarding', async () => {
  const dev = newSubject(VISUAL_CHECK_SUBJECT_ID, VISUAL_CHECK_SUBJECT_NAME)
  render(<Studio port={port([dev])} examples={null} />)
  expect(await screen.findByRole('heading', { name: 'Meet your teacher' })).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Your subjects' })).toBeNull()
})

test('Studio lists the dev subject last after real subjects with a Dev tag', async () => {
  const real = newSubject('real-1', 'Real subject')
  const dev = newSubject(VISUAL_CHECK_SUBJECT_ID, VISUAL_CHECK_SUBJECT_NAME)
  const view = render(<Studio port={port([real, dev])} examples={null} />)
  expect(await screen.findByRole('heading', { name: 'Your subjects' })).toBeVisible()
  const rows = view.container.querySelectorAll<HTMLElement>('.subject-row')
  await waitFor(() => expect(rows).toHaveLength(2))
  expect(rows[0]).toHaveAccessibleName('Real subject')
  expect(rows[1]).toHaveAccessibleName(VISUAL_CHECK_SUBJECT_NAME)
  expect(within(rows[1]!).getByText('Dev')).toBeVisible()
  expect(within(rows[0]!).queryByText('Dev')).toBeNull()
})

test('the dev subject is still listed last when it is the only row in the subject list', async () => {
  const user = userEvent.setup()
  const dev = newSubject(VISUAL_CHECK_SUBJECT_ID, VISUAL_CHECK_SUBJECT_NAME)
  const view = render(<Studio port={port([dev])} examples={null} />)
  await user.click(await screen.findByRole('button', { name: 'Start offline' }))
  expect(await screen.findByRole('heading', { name: 'What are you learning?' })).toBeVisible()
  const rows = view.container.querySelectorAll<HTMLElement>('.subject-row')
  await waitFor(() => expect(rows).toHaveLength(1))
  expect(rows[0]).toHaveAccessibleName(VISUAL_CHECK_SUBJECT_NAME)
  expect(within(rows[0]!).getByText('Dev')).toBeVisible()
})
