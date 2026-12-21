import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { lazy, Suspense } from 'react'
import { afterAll, expect, test, vi } from 'vitest'
import { newSubject } from '../src/app'
import { teacherModels, type StudioPort, type Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'
import { SurfaceBoundary } from '../src/ui/SurfaceBoundary'

// A lazy surface that throws on render must not unmount the room. The Today chunk is the
// example: it is fetched on the click that asks for it, so a failed chunk is the moment the
// learner's draft is most at risk. This mock fails that fetch's component on purpose.
vi.mock('../src/ui/TodayCard', () => ({
  TodayCard: () => {
    throw new Error('The Today chunk failed to render.')
  },
}))

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

function room(data: Subject) {
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision: 0 })),
    save: vi.fn(async (_data: Subject, revision: number) => revision + 1),
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview: vi.fn(async () => {
      throw Error('The teacher must not be contacted.')
    }),
    teach: vi.fn(async () => {
      throw Error('The teacher must not be contacted.')
    }),
    cancel: vi.fn(async () => {}),
  }
  render(
    <StudyRoom
      port={port}
      saves={new Map()}
      working={vi.fn()}
      visible
      notify={vi.fn()}
      initial={{ data, revision: 0 }}
      model={teacherModels[0]}
      install="local"
      setup={vi.fn()}
      home={vi.fn()}
    />,
  )
}

test('a lazy surface that throws shows the calm fallback, and the room keeps the draft', async () => {
  const user = userEvent.setup()
  const base = {
    ...newSubject('s1', 'Differential equations'),
    journey: {
      steps: [{ id: 'first-order', topic: 'First-order linear', task: 'Solve a first-order linear equation', minutes: 12 }],
      next: 'first-order',
      reason: 'Work through the course in order.',
      accepted: 0,
      archived: [],
    },
  }
  const draft = 'What is a repeated root?'
  room({
    ...base,
    threads: base.threads.map((thread) => ({ ...thread, draft })),
  })
  const composer = await screen.findByLabelText('Ask the teacher')
  await waitFor(() => expect(composer).toHaveValue(draft))

  // Ask for Today from the composer: this is the surface whose chunk now fails.
  await user.click(composer)
  await user.keyboard('{Meta>}k{/Meta}')
  await screen.findByRole('dialog', { name: 'Commands' })
  await user.keyboard('today')
  await user.keyboard('{Enter}')

  const fallback = await screen.findByRole('alert')
  expect(fallback).toHaveTextContent('This panel couldn’t open. Your work is saved.')
  // The room and the unsent message survived the failed surface.
  expect(composer).toHaveValue(draft)
  expect(screen.getByRole('button', { name: 'Learn' })).toBeVisible()

  // Close runs the surface's own close: the fallback leaves and the draft is still here.
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  expect(composer).toHaveValue(draft)
})

test('a lazy chunk that never loads shows the same calm fallback', async () => {
  const user = userEvent.setup()
  const close = vi.fn()
  const Broken = lazy(() => Promise.reject(new Error('The chunk did not load.')))
  render(
    <SurfaceBoundary close={close}>
      <Suspense fallback={<p role="status">Opening…</p>}>
        <Broken />
      </Suspense>
    </SurfaceBoundary>,
  )
  const fallback = await screen.findByRole('alert')
  expect(fallback).toHaveTextContent('This panel couldn’t open. Your work is saved.')
  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(close).toHaveBeenCalledTimes(1)
})

test('a render error offers a way out and Try again at most once', async () => {
  const user = userEvent.setup()
  const close = vi.fn()
  function Broken(): never {
    throw new Error('The panel failed to render.')
  }
  render(
    <SurfaceBoundary close={close} closeLabel="Back to subjects" retry={() => {}}>
      <Broken />
    </SurfaceBoundary>,
  )
  expect(await screen.findByRole('alert')).toHaveTextContent('This panel couldn’t open. Your work is saved.')
  expect(screen.getByRole('button', { name: 'Back to subjects' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Back to subjects' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Back to subjects' }))
  expect(close).toHaveBeenCalledTimes(1)
})

test('a successful import retry does not use up the one render-error retry', async () => {
  const user = userEvent.setup()
  let mode: 'import' | 'render' | 'ok' = 'import'
  function Child() {
    if (mode === 'import') throw new Error('Failed to fetch dynamically imported module: chunk')
    if (mode === 'render') throw new Error('The panel failed to render.')
    return <p>Ready</p>
  }
  const { rerender } = render(
    <SurfaceBoundary retry={() => {}}>
      <Child />
    </SurfaceBoundary>,
  )
  expect(await screen.findByRole('alert')).toHaveTextContent('This panel couldn’t open. Your work is saved.')
  mode = 'ok'
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Ready')).toBeVisible()
  mode = 'render'
  rerender(
    <SurfaceBoundary retry={() => {}}>
      <Child />
    </SurfaceBoundary>,
  )
  expect(await screen.findByRole('alert')).toHaveTextContent('This panel couldn’t open. Your work is saved.')
  expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
})
