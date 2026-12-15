import { readFileSync } from 'node:fs'
import { act, render } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { activity, blankWork, type WorkspaceModule } from '../contracts'
import { TiledWorkspace } from './TiledWorkspace'

const tool = activity.parse({
  kind: 'steps',
  title: 'Steps',
  steps: [{ ask: 'Step 1 prompt', why: 'Step 1 why' }],
})

function module(open: boolean): WorkspaceModule {
  return {
    id: 'm1',
    kind: 'activity',
    open,
    title: 'Steps',
    createdAt: 1,
    origin: 'local',
    refs: [],
    notes: [],
    tool,
    work: blankWork,
    frame: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 },
  }
}

function workspace(open: boolean) {
  const modules = [module(open)]
  return (
    <TiledWorkspace
      modules={modules}
      focusedId={open ? 'm1' : undefined}
      arrivals={[]}
      onArrivalConsumed={vi.fn()}
      teacherBusy={false}
      busyModuleId={null}
      teacherStage=""
      emptyState={<p>Desk is empty</p>}
      renderTile={(mod) => <div data-tile={mod.id}>{mod.title}</div>}
    />
  )
}

type MockResizeObserver = {
  callback: ResizeObserverCallback
}

function installResizeObserver() {
  const instances: MockResizeObserver[] = []
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')
  class FakeResizeObserver {
    callback: ResizeObserverCallback
    observe = vi.fn()
    unobserve = vi.fn()
    disconnect = vi.fn()
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
      instances.push(this as unknown as MockResizeObserver)
    }
  }
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: FakeResizeObserver,
  })
  return {
    instances,
    restore: () => {
      if (previous) Object.defineProperty(globalThis, 'ResizeObserver', previous)
      else delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver
    },
  }
}

function installManualFrames() {
  const previousRaf = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame')
  const previousCancel = Object.getOwnPropertyDescriptor(globalThis, 'cancelAnimationFrame')
  const queued = new Map<number, FrameRequestCallback>()
  let nextId = 1
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true,
    writable: true,
    value: (callback: FrameRequestCallback) => {
      const id = nextId++
      queued.set(id, callback)
      return id
    },
  })
  Object.defineProperty(globalThis, 'cancelAnimationFrame', {
    configurable: true,
    writable: true,
    value: (id: number) => {
      queued.delete(id)
    },
  })
  return {
    flush: () => {
      const callbacks = [...queued.values()]
      queued.clear()
      for (const callback of callbacks) callback(0)
    },
    restore: () => {
      if (previousRaf) Object.defineProperty(globalThis, 'requestAnimationFrame', previousRaf)
      else delete (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame
      if (previousCancel) Object.defineProperty(globalThis, 'cancelAnimationFrame', previousCancel)
      else delete (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame
    },
  }
}

test('a stage-size change applies no card position transition, from the observer or a window resize', () => {
  const resize = installResizeObserver()
  const frames = installManualFrames()
  try {
    render(workspace(true))
    const stage = document.querySelector<HTMLElement>('.desk-stage')!
    const windowCard = document.querySelector<HTMLElement>('.desk-window')
    expect(windowCard).not.toBeNull()
    expect(stage).not.toHaveAttribute('data-size-change')

    Object.defineProperty(stage, 'clientWidth', { configurable: true, value: 900 })
    Object.defineProperty(stage, 'clientHeight', { configurable: true, value: 600 })
    act(() => resize.instances[0]!.callback([], {} as ResizeObserver))
    expect(stage).toHaveAttribute('data-size-change')
    act(() => frames.flush())
    act(() => frames.flush())
    expect(stage).not.toHaveAttribute('data-size-change')

    // A window resize takes the same no-transition frame.
    Object.defineProperty(stage, 'clientWidth', { configurable: true, value: 860 })
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(stage).toHaveAttribute('data-size-change')
    act(() => frames.flush())
    act(() => frames.flush())
    expect(stage).not.toHaveAttribute('data-size-change')
  } finally {
    frames.restore()
    resize.restore()
  }
})

test('opening a card keeps the desk position transition', () => {
  const view = render(workspace(false))
  expect(document.querySelector('.desk-window')).toBeNull()
  view.rerender(workspace(true))
  const stage = document.querySelector<HTMLElement>('.desk-stage')!
  expect(document.querySelector('.desk-window')).not.toBeNull()
  expect(stage).not.toHaveAttribute('data-size-change')
  const sheet = readFileSync(new URL('whiteboard.css', new URL(import.meta.url)), 'utf8')
  expect(sheet).toMatch(/\.desk-window\{[^}]*transition:left \.42s/)
  expect(sheet).toMatch(/\.desk-stage\[data-size-change\]\s+\.desk-window\s*\{[^}]*transition:\s*none/)
})
