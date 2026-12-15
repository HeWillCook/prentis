import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, test } from 'vitest'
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

test('keyboard resizing stacked side cards updates their stored proportions within bounds', async () => {
  render(<DeskHarness initial={desk()} />)
  const divider = await screen.findByRole('separator', { name: /Resize side cards/i })
  expect(divider).toHaveAttribute('aria-orientation', 'horizontal')
  expect(divider).toHaveAttribute('aria-valuenow', '50')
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
