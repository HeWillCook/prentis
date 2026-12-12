import { Thread } from './Thread'
import { reasons } from '../contracts'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { Shell } from './Shell'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('starts dark and remembers the choice without replacing an unfinished answer', async () => {
  const preferences = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => preferences.get(key) ?? null,
    setItem: (key: string, value: string) => preferences.set(key, value),
  })
  const user = userEvent.setup()
  const shell = render(<Shell mode="local"><input aria-label="Draft" /></Shell>)
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  await user.click(screen.getByRole('button', { name: 'Switch to light mode' }))
  await user.click(screen.getByRole('button', { name: /try the demo/i }))
  expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  await user.type(screen.getByLabelText('Draft'), 'Wait list')
  const toggle = screen.getByRole('button', { name: 'Switch to dark mode' })
  toggle.focus()
  await user.keyboard('{Enter}')
  expect(toggle).toHaveFocus()
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  expect(screen.getByLabelText('Draft')).toHaveValue('Wait list')
  await user.click(screen.getByRole('button', { name: 'Switch to light mode' }))
  shell.unmount()
  render(<Shell mode="demo" />)
  expect(document.documentElement).toHaveAttribute('data-theme', 'light')
})

test('theme switching works even if local storage is unavailable', async () => {
  vi.stubGlobal('localStorage', undefined)
  render(<Shell mode="demo" />)
  await userEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }))
  expect(document.documentElement).toHaveAttribute('data-theme', 'light')
})

test('demo is unmistakable', () => {
  render(<Shell mode="demo" />)
  expect(screen.getByText('Demo · simulated teacher')).toBeVisible()
})

test('local opens empty until the learner opts into the example', async () => {
  render(<Shell mode="local" />)
  expect(screen.getByRole('heading', { name: 'Welcome to Manywise' })).toBeVisible()
  expect(screen.queryByText(/simulated teacher/i)).not.toBeInTheDocument()
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /try the demo/i }))
  expect(screen.getByText('Demo · simulated teacher')).toBeVisible()
  expect(screen.getByText('Manywise')).toBeVisible()
})

test('fresh installs start on Blueprint with raised keys and no palette selector', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  render(<Shell mode="local" />)
  expect(screen.getByText('Blueprint')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('Paper')).toHaveAttribute('aria-pressed', 'false')
  expect(document.documentElement).toHaveAttribute('data-keys', 'raised')
  await userEvent.click(screen.getByRole('button', { name: 'Appearance' }))
  expect(screen.queryByRole('group', { name: 'Palette' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Raised' })).toHaveAttribute('aria-pressed', 'true')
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
    expect(screen.getByText('Paper')).toHaveAttribute('aria-pressed', 'true')
    expect(root).toHaveAttribute('data-keys', 'low')
    await user.type(screen.getByLabelText('Draft'), 'Still thinking')
    const appearance = screen.getByRole('button', { name: 'Appearance' })
    await user.click(appearance)
    expect(screen.queryByRole('group', { name: 'Palette' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Raised' }))
    await user.keyboard('{Escape}')
    expect(appearance).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }))
    expect(screen.getByLabelText('Draft')).toHaveValue('Still thinking')
    shell.unmount()
    render(<Shell mode="local" />)
    expect(preferences.get('manywise.theme')).toBe('dark')
    expect(preferences.get('learn.theme')).toBe('light')
    expect(root).toHaveAttribute('data-keys', 'raised')
    expect(screen.getByText('Blueprint')).toHaveAttribute('aria-pressed', 'true')
  },
)

test('unsupported settings fall back and blocked writes still allow switching stocks and key height', async () => {
  vi.stubGlobal('localStorage', { getItem: () => 'unknown', setItem: () => { throw Error('unavailable') } })
  const user = userEvent.setup()
  render(<Shell mode="local" />)
  expect(screen.getByText('Blueprint')).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByText('Paper'))
  await user.click(screen.getByRole('button', { name: 'Appearance' }))
  await user.click(screen.getByRole('button', { name: 'Low' }))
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
  const click = (name: string) => user.click(screen.getByRole('button', { name }))
  await user.selectOptions(screen.getByLabelText('Wakes at step'), '3')
  await user.selectOptions(screen.getByLabelText('My reasoning'), reasons.item)
  await user.type(screen.getByLabelText('Ask a question'), 'Why?')
  await click('Appearance')
  await click('Low')
  await user.keyboard('{Escape}')
  await click('Switch to light mode')
  expect(screen.getByText('Paper')).toHaveAttribute('aria-pressed', 'true')
  await click('Switch to dark mode')
  expect(screen.getByText('Blueprint')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText('Wakes at step')).toHaveValue('3')
  expect(screen.getByLabelText('My reasoning')).toHaveValue(reasons.item)
  expect(screen.getByLabelText('Ask a question')).toHaveValue('Why?')
  shell.unmount()
  render(<Shell mode="demo" />)
  expect(document.documentElement.dataset).toMatchObject({ keys: 'low', theme: 'dark' })
})
