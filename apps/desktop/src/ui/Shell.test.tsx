import { Thread } from './Thread'
import { reasons } from '../contracts'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { Shell } from './Shell'

afterEach(() => {
  vi.unstubAllGlobals()
})

async function openSettings(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard('{Meta>},{/Meta}')
  return screen.findByRole('dialog', { name: 'Settings' })
}

test('starts dark and remembers the choice without replacing an unfinished answer', async () => {
  const preferences = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => preferences.get(key) ?? null,
    setItem: (key: string, value: string) => preferences.set(key, value),
  })
  const user = userEvent.setup()
  const shell = render(<Shell mode="local"><input aria-label="Draft" /></Shell>)
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  const dialog = await openSettings(user)
  await user.click(within(dialog).getByRole('button', { name: 'Paper' }))
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  await user.click(screen.getByRole('button', { name: /try the demo/i }))
  const draft = screen.getByLabelText('Draft')
  await user.type(draft, 'Wait list')
  draft.focus()
  const again = await openSettings(user)
  await user.click(within(again).getByRole('button', { name: 'Blueprint' }))
  await user.keyboard('{Escape}')
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  expect(draft).toHaveFocus()
  expect(draft).toHaveValue('Wait list')
  await user.click(draft)
  const third = await openSettings(user)
  await user.click(within(third).getByRole('button', { name: 'Paper' }))
  await user.keyboard('{Escape}')
  shell.unmount()
  render(<Shell mode="demo" />)
  expect(document.documentElement).toHaveAttribute('data-theme', 'light')
})

test('theme switching works even if local storage is unavailable', async () => {
  vi.stubGlobal('localStorage', undefined)
  const user = userEvent.setup()
  render(<Shell mode="demo" />)
  const dialog = await openSettings(user)
  await user.click(within(dialog).getByRole('button', { name: 'Paper' }))
  expect(document.documentElement).toHaveAttribute('data-theme', 'light')
})

test('demo is unmistakable', () => {
  render(<Shell mode="demo" />)
  expect(screen.getByText('Demo · simulated teacher')).toBeVisible()
})

test('local opens empty until the learner opts into the example', async () => {
  render(<Shell mode="local" />)
  expect(screen.getByRole('heading', { name: 'Welcome to Prentis' })).toBeVisible()
  expect(screen.queryByText(/simulated teacher/i)).not.toBeInTheDocument()
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /try the demo/i }))
  expect(screen.getByText('Demo · simulated teacher')).toBeVisible()
  expect(screen.getByText('Prentis')).toBeVisible()
})

test('fresh installs start dark with raised keys and neither appearance control in the chrome', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  const user = userEvent.setup()
  render(<Shell mode="local" />)
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  expect(document.documentElement).toHaveAttribute('data-keys', 'raised')
  expect(screen.queryByRole('button', { name: 'Appearance' })).toBeNull()
  expect(screen.queryByText('Paper')).toBeNull()
  expect(screen.queryByText('Blueprint')).toBeNull()
  const dialog = await openSettings(user)
  expect(within(dialog).queryByRole('group', { name: 'Palette' })).toBeNull()
  expect(within(dialog).getByRole('button', { name: 'Blueprint' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(dialog).getByRole('button', { name: 'Raised' })).toHaveAttribute('aria-pressed', 'true')
})

test.each(['iris', 'harbor', 'carbon', 'mulberry', 'linen', 'drafting-room'])(
  'upgrading %s keeps the stock, key height and draft inside Drafting Room',
  async (palette) => {
    const preferences = new Map([['learn.theme', 'light'], ['manywise.palette', palette], ['manywise.keys', 'low']])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => preferences.get(key) ?? null,
      setItem: (key: string, value: string) => preferences.set(key, value),
    })
    const user = userEvent.setup()
    const root = document.documentElement
    const shell = render(<Shell mode="demo"><input aria-label="Draft" /></Shell>)
    expect(root).toHaveAttribute('data-theme', 'light')
    expect(root).toHaveAttribute('data-keys', 'low')
    await user.type(screen.getByLabelText('Draft'), 'Still thinking')
    const draft = screen.getByLabelText('Draft')
    draft.focus()
    const dialog = await openSettings(user)
    expect(within(dialog).queryByRole('group', { name: 'Palette' })).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Raised' }))
    await user.keyboard('{Escape}')
    expect(draft).toHaveFocus()
    const again = await openSettings(user)
    await user.click(within(again).getByRole('button', { name: 'Blueprint' }))
    await user.keyboard('{Escape}')
    expect(screen.getByLabelText('Draft')).toHaveValue('Still thinking')
    shell.unmount()
    render(<Shell mode="local" />)
    expect(preferences.get('prentis.theme')).toBe('dark')
    expect(preferences.get('learn.theme')).toBe('light')
    expect(root).toHaveAttribute('data-keys', 'raised')
    expect(root).toHaveAttribute('data-theme', 'dark')
  },
)

test('unsupported settings fall back and blocked writes still allow switching stocks and key height', async () => {
  vi.stubGlobal('localStorage', { getItem: () => 'unknown', setItem: () => { throw Error('unavailable') } })
  const user = userEvent.setup()
  render(<Shell mode="local" />)
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  const dialog = await openSettings(user)
  await user.click(within(dialog).getByRole('button', { name: 'Paper' }))
  await user.click(within(dialog).getByRole('button', { name: 'Low' }))
  expect(document.documentElement.dataset).toMatchObject({ theme: 'light', keys: 'low' })
})

test('switches paper stock without replacing the exercise', async () => {
  const prefs = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => prefs.get(key) ?? null,
    setItem: (key: string, value: string) => prefs.set(key, value),
  })
  const user = userEvent.setup()
  const shell = render(<Shell mode="demo"><Thread teacher={{ stream: vi.fn() }} /></Shell>)
  await user.selectOptions(screen.getByLabelText('Wakes at step'), '3')
  await user.selectOptions(screen.getByLabelText('My reasoning'), reasons.item)
  await user.type(screen.getByLabelText('Ask a question'), 'Why?')
  const separate = render(<Shell mode="local" />)
  separate.unmount()
  let dialog = await openSettings(user)
  await user.click(within(dialog).getByRole('button', { name: 'Low' }))
  await user.keyboard('{Escape}')
  dialog = await openSettings(user)
  await user.click(within(dialog).getByRole('button', { name: 'Paper' }))
  await user.keyboard('{Escape}')
  expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  dialog = await openSettings(user)
  await user.click(within(dialog).getByRole('button', { name: 'Blueprint' }))
  await user.keyboard('{Escape}')
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  expect(screen.getByLabelText('Wakes at step')).toHaveValue('3')
  expect(screen.getByLabelText('My reasoning')).toHaveValue(reasons.item)
  expect(screen.getByLabelText('Ask a question')).toHaveValue('Why?')
  shell.unmount()
  render(<Shell mode="demo" />)
  expect(document.documentElement.dataset).toMatchObject({ keys: 'low', theme: 'dark' })
})
