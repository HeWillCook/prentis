import { readFileSync } from 'node:fs'
import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import {
  addModule,
  createActivityModule,
  createReferenceModule,
  ensureWorkspace,
  newSubject,
  setDeskSplit,
} from '../src/app'
import { activity, subject, type Subject } from '../src/contracts'
import { TiledWorkspace } from '../src/ui/TiledWorkspace'

const beatTool = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'Separable IVPs',
  archetype: 'intuition',
  stages: [{ id: 's1', label: 'Read', blocks: [{ kind: 'formula', id: 'f1', title: 'Form', latex: "y' = g(t)h(y)" }] }],
})

const sheet = {
  title: 'Laplace transform table',
  sections: [{ id: 's1', heading: 'Basics', body: '$\\mathcal{L}\\{1\\} = 1/s$' }],
}

function desk(): Subject {
  let data = addModule(
    newSubject('s', 'Diff Eq'),
    createActivityModule('beat', beatTool, 1, [], 'agent', undefined, 0, { role: 'primary' }),
  )
  data = addModule(data, createReferenceModule('r1', sheet, 2))
  data = addModule(data, createReferenceModule('r2', { ...sheet, title: 'Two' }, 3))
  return data
}

function DeskHarness({ initial }: { initial: Subject }) {
  const [data, setData] = useState(initial)
  const [maximizedId, setMaximizedId] = useState<string>()
  const ws = ensureWorkspace(data)
  return (
    <>
      <output data-testid="split">{JSON.stringify(ws.split ?? null)}</output>
      <button
        type="button"
        onClick={() => setData((current) => addModule(current, createReferenceModule('extra', { ...sheet, title: 'Extra' }, 99)))}
      >
        Add extra card
      </button>
      <TiledWorkspace
        modules={ws.modules}
        focusedId={ws.focused}
        maximizedId={maximizedId}
        split={ws.split}
        onSplitChange={(split) => setData((current) => setDeskSplit(current, split))}
        arrivals={[]}
        onArrivalConsumed={() => {}}
        teacherBusy={false}
        teacherStage=""
        emptyState={<div>empty</div>}
        renderTile={(mod, { tileRef }) => (
          <article ref={tileRef} data-tile-id={mod.id} className="module-tile">
            <header className="tile-header">
              <strong>{mod.title}</strong>
              <button
                type="button"
                onClick={() => setMaximizedId((current) => (current === mod.id ? undefined : mod.id))}
              >
                {maximizedId === mod.id ? 'Restore' : 'Maximize'} {mod.title}
              </button>
            </header>
            <div>{mod.title} body</div>
          </article>
        )}
      />
    </>
  )
}

const splitOf = () => JSON.parse(screen.getByTestId('split').textContent || 'null') as { main: number; sides?: number[] }
const widthOf = (id: string) => document.querySelector<HTMLElement>(`[data-id="${id}"]`)!.style.width

test('keyboard resizing the column divider updates and persists the split, with Home/End bounds and double-click reset', async () => {
  render(<DeskHarness initial={desk()} />)
  const divider = await screen.findByRole('separator', { name: /resize columns/i })
  expect(divider).toHaveAttribute('aria-orientation', 'vertical')
  expect(divider).toHaveAttribute('aria-valuemin', '35')
  expect(divider).toHaveAttribute('aria-valuemax', '65')
  expect(divider).toHaveAttribute('aria-valuenow', '61')
  expect(divider).toHaveAttribute('aria-valuetext', 'Beat 61%, side 39%')
  const initialWidth = widthOf('beat')

  divider.focus()
  fireEvent.keyDown(divider, { key: 'ArrowRight' })
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '63'))
  expect(splitOf().main).toBe(0.63)
  expect(subject.safeParse({ ...desk(), workspace: { ...ensureWorkspace(desk()), split: splitOf() } }).success).toBe(true)
  expect(parseFloat(widthOf('beat'))).toBeGreaterThan(parseFloat(initialWidth))

  fireEvent.keyDown(divider, { key: 'ArrowLeft' })
  fireEvent.keyDown(divider, { key: 'ArrowLeft' })
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '59'))
  expect(splitOf().main).toBe(0.59)

  fireEvent.keyDown(divider, { key: 'Home' })
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '35'))
  expect(splitOf().main).toBe(0.35)
  fireEvent.keyDown(divider, { key: 'ArrowLeft' })
  expect(splitOf().main).toBe(0.35)

  fireEvent.keyDown(divider, { key: 'End' })
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '65'))
  expect(splitOf().main).toBe(0.65)
  fireEvent.keyDown(divider, { key: 'ArrowRight' })
  expect(splitOf().main).toBe(0.65)

  fireEvent.doubleClick(divider)
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '61'))
  expect(splitOf().main).toBe(0.61)
})

test('two side cards with the same title get separators that can be told apart', async () => {
  let data = desk()
  data = addModule(data, createReferenceModule('twin', { ...sheet }, 9))
  render(<DeskHarness initial={data} />)
  await screen.findAllByRole('separator')
  const names = screen.getAllByRole('separator').map((node) => node.getAttribute('aria-label'))
  expect(new Set(names).size).toBe(names.length)
  expect(names.some((name) => /\(\d\)/.test(name!))).toBe(true)
})

test('keyboard resizing stacked side cards updates their stored proportions within bounds', async () => {
  render(<DeskHarness initial={desk()} />)
  const divider = await screen.findByRole('separator', {
    name: 'Resize between Laplace transform table and Two',
  })
  expect(divider).toHaveAttribute('aria-orientation', 'horizontal')
  expect(divider).toHaveAttribute('aria-valuenow', '50')
  expect(divider).toHaveAttribute('aria-valuetext', 'Laplace transform table 50%, Two 50%')
  divider.focus()
  fireEvent.keyDown(divider, { key: 'ArrowDown' })
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '52'))
  expect(splitOf().sides![0]).toBeCloseTo(0.52, 4)
  expect(splitOf().sides![1]).toBeCloseTo(0.48, 4)
  fireEvent.keyDown(divider, { key: 'End' })
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '78'))
  expect(splitOf().sides![0]).toBeCloseTo(0.78, 4)
  expect(splitOf().sides![1]).toBeCloseTo(0.22, 4)
  fireEvent.keyDown(divider, { key: 'ArrowDown' })
  expect(splitOf().sides![0]).toBeCloseTo(0.78, 4)
  fireEvent.keyDown(divider, { key: 'Home' })
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '22'))
  expect(splitOf().sides![0]).toBeCloseTo(0.22, 4)
  fireEvent.doubleClick(divider)
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '50'))
})

test('pointer dragging resizes the desk live through CSS variables and commits on release', async () => {
  render(<DeskHarness initial={desk()} />)
  const divider = await screen.findByRole('separator', { name: /resize columns/i })
  const stage = document.querySelector<HTMLElement>('.desk-stage')!
  fireEvent.pointerDown(divider, { button: 0, clientX: 400, clientY: 100, pointerId: 1 })
  expect(stage.classList.contains('rz')).toBe(true)
  expect(stage.classList.contains('rz-x')).toBe(true)

  fireEvent.pointerMove(window, { clientX: 420, clientY: 100, pointerId: 1 })
  await waitFor(() => expect(stage.style.getPropertyValue('--dz')).not.toBe(''))
  // Live preview does not commit workspace state or re-render cards per move.
  expect(splitOf()).toBeNull()
  expect(divider).toHaveAttribute('aria-valuenow', '61')

  fireEvent.pointerUp(window, { clientX: 420, clientY: 100, pointerId: 1 })
  await waitFor(() => expect(splitOf().main).toBeGreaterThan(0.61))
  expect(splitOf().main).toBeLessThanOrEqual(0.65)
  expect(stage.classList.contains('rz')).toBe(false)
  expect(stage.style.getPropertyValue('--dz')).toBe('')
})

test('the column divider comes before the side cards in tab order and row dividers have distinct names', async () => {
  render(<DeskHarness initial={desk()} />)
  const column = await screen.findByRole('separator', { name: 'Resize columns' })
  const row = screen.getByRole('separator', { name: 'Resize between Laplace transform table and Two' })
  expect(column.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  const firstSideAction = screen.getByRole('button', { name: 'Maximize Laplace transform table' })
  const lastSideAction = screen.getByRole('button', { name: 'Maximize Two' })
  const leftAction = screen.getByRole('button', { name: 'Maximize Separable IVPs' })
  expect(leftAction.compareDocumentPosition(column) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(column.compareDocumentPosition(firstSideAction) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(column.compareDocumentPosition(lastSideAction) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(row.compareDocumentPosition(lastSideAction) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('narrow layout shows stacked cards with no resize dividers', async () => {
  const original = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 700 })
  try {
    const view = render(<DeskHarness initial={desk()} />)
    expect(document.querySelector('.desk-stack-list')).not.toBeNull()
    expect(screen.queryAllByRole('separator')).toHaveLength(0)
    view.unmount()
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: original })
  }
})

test('extreme stored side proportions never show an inverted divider range', async () => {
  let data = addModule(desk(), createReferenceModule('r3', { ...sheet, title: 'Three' }, 4))
  data = setDeskSplit(data, { main: 0.6, sides: [0.98, 0.01, 0.01] })
  render(<DeskHarness initial={data} />)
  const separators = await screen.findAllByRole('separator')
  const rows = separators.filter((separator) => separator.getAttribute('aria-orientation') === 'horizontal')
  expect(rows).toHaveLength(2)
  for (const separator of separators) {
    expect(Number(separator.getAttribute('aria-valuemin'))).toBeLessThanOrEqual(
      Number(separator.getAttribute('aria-valuemax')),
    )
    expect(Number(separator.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(
      Number(separator.getAttribute('aria-valuemin')),
    )
    expect(Number(separator.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(
      Number(separator.getAttribute('aria-valuemax')),
    )
  }
})

test.each([
  ['Escape', (divider: HTMLElement) => fireEvent.keyDown(divider, { key: 'Escape' })],
  ['window blur', () => fireEvent.blur(window)],
  ['lost pointer capture', (divider: HTMLElement) => divider.dispatchEvent(new Event('lostpointercapture', { bubbles: true }))],
])('a drag cancelled by %s clears the preview and does not commit', async (_name, cancel) => {
  const roomKeys = vi.fn()
  window.addEventListener('keydown', roomKeys)
  try {
    render(<DeskHarness initial={desk()} />)
    const divider = await screen.findByRole('separator', { name: 'Resize columns' })
    const stage = document.querySelector<HTMLElement>('.desk-stage')!
    fireEvent.pointerDown(divider, { button: 0, clientX: 400, clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(window, { clientX: 450, clientY: 100, pointerId: 1 })
    await waitFor(() => expect(stage.style.getPropertyValue('--dz')).not.toBe(''))

    cancel(divider)
    expect(roomKeys).not.toHaveBeenCalled()
    expect(splitOf()).toBeNull()
    expect(stage.classList.contains('rz')).toBe(false)
    expect(stage.style.getPropertyValue('--dz')).toBe('')

    // The cancelled pointer stream is detached and a plain click does not commit the stale size.
    fireEvent.pointerMove(window, { clientX: 460, clientY: 100, pointerId: 1 })
    fireEvent.pointerUp(window, { clientX: 460, clientY: 100, pointerId: 1 })
    expect(splitOf()).toBeNull()
    expect(stage.style.getPropertyValue('--dz')).toBe('')
    fireEvent.pointerDown(divider, { button: 0, clientX: 400, clientY: 100, pointerId: 2 })
    fireEvent.pointerUp(window, { clientX: 400, clientY: 100, pointerId: 2 })
    expect(splitOf()).toBeNull()
  } finally {
    window.removeEventListener('keydown', roomKeys)
  }
})

test('a second pointerdown during a drag is ignored', async () => {
  render(<DeskHarness initial={desk()} />)
  const divider = await screen.findByRole('separator', { name: 'Resize columns' })
  const stage = document.querySelector<HTMLElement>('.desk-stage')!
  fireEvent.pointerDown(divider, { button: 0, clientX: 400, clientY: 100, pointerId: 1 })
  fireEvent.pointerDown(divider, { button: 0, clientX: 700, clientY: 100, pointerId: 2 })
  fireEvent.pointerMove(window, { clientX: 420, clientY: 100, pointerId: 1 })
  await waitFor(() => expect(stage.style.getPropertyValue('--dz')).not.toBe(''))
  fireEvent.pointerUp(window, { clientX: 420, clientY: 100, pointerId: 1 })
  await waitFor(() => expect(splitOf().main).toBeGreaterThan(0.61))
  expect(splitOf().main).toBeLessThanOrEqual(0.65)
})

test('a card opening mid-drag cancels the drag and clears drag markers', async () => {
  render(<DeskHarness initial={desk()} />)
  const divider = await screen.findByRole('separator', {
    name: 'Resize between Laplace transform table and Two',
  })
  const stage = document.querySelector<HTMLElement>('.desk-stage')!
  fireEvent.pointerDown(divider, { button: 0, clientX: 400, clientY: 200, pointerId: 1 })
  fireEvent.pointerMove(window, { clientX: 400, clientY: 240, pointerId: 1 })
  await waitFor(() => expect(stage.style.getPropertyValue('--dz')).not.toBe(''))
  expect(document.querySelectorAll('[data-dr]').length).toBeGreaterThan(0)

  fireEvent.click(screen.getByRole('button', { name: 'Add extra card' }))
  await waitFor(() => expect(stage.classList.contains('rz')).toBe(false))
  expect(splitOf()).toBeNull()
  expect(stage.style.getPropertyValue('--dz')).toBe('')
  expect(document.querySelectorAll('[data-dr]')).toHaveLength(0)

  fireEvent.pointerUp(window, { clientX: 400, clientY: 240, pointerId: 1 })
  expect(splitOf()).toBeNull()
})

test('maximize and restore keep the learner-sized split', async () => {
  let data = desk()
  data = setDeskSplit(data, { main: 0.52, sides: [0.5, 0.5] })
  render(<DeskHarness initial={data} />)
  const divider = await screen.findByRole('separator', { name: /resize columns/i })
  expect(divider).toHaveAttribute('aria-valuenow', '52')
  const savedWidth = widthOf('beat')
  expect(splitOf().main).toBe(0.52)

  fireEvent.click(screen.getByRole('button', { name: 'Maximize Separable IVPs' }))
  expect(document.querySelector('.desk-maximized-wrap')).not.toBeNull()
  expect(screen.queryByRole('separator')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Restore Separable IVPs' }))
  expect(document.querySelector('.desk-maximized-wrap')).toBeNull()
  const restored = await screen.findByRole('separator', { name: /resize columns/i })
  expect(restored).toHaveAttribute('aria-valuenow', '52')
  expect(splitOf().main).toBe(0.52)
  expect(widthOf('beat')).toBe(savedWidth)
})

test('three stacked side cards keep even, non-overlapping gaps', async () => {
  let data = desk()
  data = addModule(data, createReferenceModule('r3', { ...sheet, title: 'Three' }, 4))
  render(<DeskHarness initial={data} />)
  await screen.findByRole('separator', { name: /resize columns/i })
  const card = (id: string) => {
    const el = document.querySelector<HTMLElement>(`[data-id="${id}"]`)!
    return { top: Number.parseFloat(el.style.top), height: Number.parseFloat(el.style.height) }
  }
  const cards = ['r1', 'r2', 'r3'].map(card)
  const gaps = cards.slice(1).map((next, index) => next.top - (cards[index]!.top + cards[index]!.height))
  for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(0)
  expect(Math.abs(gaps[0]! - gaps[1]!)).toBeLessThanOrEqual(1)
})

test('the divider being dragged follows the pointer and drops its glow transition', async () => {
  render(<DeskHarness initial={desk()} />)
  const divider = await screen.findByRole('separator', { name: 'Resize columns' })
  fireEvent.pointerDown(divider, { button: 0, clientX: 400, clientY: 100, pointerId: 1 })
  expect(divider).toHaveAttribute('data-dragging')
  fireEvent.pointerUp(window, { clientX: 400, clientY: 100, pointerId: 1 })
  expect(divider).not.toHaveAttribute('data-dragging')

  const sheet = readFileSync(new URL('../src/ui/whiteboard.css', new URL(import.meta.url)), 'utf8')
  // The captured handle moves with the live resize delta instead of staying where the drag
  // started, and its glow does not lag behind the pointer on a transition.
  expect(sheet).toMatch(
    /\.desk-stage\.rz-x \.desk-divider\.col\[data-dragging\]\s*\{[^}]*translateX\(calc\(-50% \+ var\(--dz, 0px\)\)\)/,
  )
  expect(sheet).toMatch(
    /\.desk-stage\.rz-y \.desk-divider\.row\[data-dragging\]\s*\{[^}]*translateY\(calc\(-50% \+ var\(--dz, 0px\)\)\)/,
  )
  expect(sheet).toMatch(/\.desk-stage\.rz \.desk-divider\[data-dragging\]::after\s*\{[^}]*transition:\s*none/)
})
