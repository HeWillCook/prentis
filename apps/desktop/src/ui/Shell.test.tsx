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
  await user.click(toggle)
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

test('Iris and raised keys are defaults, and appearance choices never replace the lesson', async () => {
  const preferences = new Map([['learn.theme', 'light']])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => preferences.get(key) ?? null,
    setItem: (key: string, value: string) => preferences.set(key, value),
  })
  const user = userEvent.setup()
  const root = document.documentElement
  const shell = render(<Shell mode="demo"><input aria-label="Draft" /></Shell>)
  expect(root).toHaveAttribute('data-palette', 'iris')
  expect(root).toHaveAttribute('data-keys', 'raised')
  await user.type(screen.getByLabelText('Draft'), 'Still thinking')
  const appearance = screen.getByRole('button', { name: 'Appearance' })
  await user.click(appearance)
  for (const name of ['Iris', 'Harbor', 'Carbon', 'Mulberry', 'Linen']) {
    const choice = screen.getByRole('button', { name })
    await user.click(choice)
    expect(choice).toHaveAttribute('aria-pressed', 'true')
    expect(root).toHaveAttribute('data-palette', name.toLowerCase())
    expect(root).toHaveAttribute('data-theme', 'light')
  }
  await user.click(screen.getByRole('button', { name: 'Low' }))
  await user.keyboard('{Escape}')
  expect(appearance).toHaveFocus()
  expect(screen.getByLabelText('Draft')).toHaveValue('Still thinking')
  await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }))
  shell.unmount()
  render(<Shell mode="local" />)
  expect(preferences.get('manywise.theme')).toBe('dark')
  expect(preferences.get('manywise.palette')).toBe('linen')
  expect(preferences.get('learn.theme')).toBe('light')
  expect(root).toHaveAttribute('data-palette', 'linen')
  expect(root).toHaveAttribute('data-keys', 'low')
  expect(root).toHaveAttribute('data-theme', 'dark')
})

test('unsupported saved choices fall back and blocked writes still allow switching palettes', async () => {
  vi.stubGlobal('localStorage', { getItem: () => 'unknown', setItem: () => { throw Error('unavailable') } })
  const user = userEvent.setup()
  render(<Shell mode="local" />)
  await user.click(screen.getByRole('button', { name: 'Appearance' }))
  expect(screen.getByRole('button', { name: 'Iris' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'Harbor' }))
  expect(document.documentElement).toHaveAttribute('data-palette', 'harbor')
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
  await click('Drafting Room')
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
  expect(document.documentElement.dataset).toMatchObject({ palette: 'drafting-room', keys: 'low', theme: 'dark' })
})
