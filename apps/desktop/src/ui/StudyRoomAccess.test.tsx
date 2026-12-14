import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import { newSubject, type Access } from '../app'
import { teacherModels, type StudioPort, type Subject } from '../contracts'
import { ProposalView } from './SubjectViews'
import { StudyRoom } from './StudyRoom'

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
// The room reads the platform on every keystroke to choose ⌘ or Control.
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
  return port
}

const root = () => document.querySelector('main.study-room')!

function withAccess(access: Access) {
  return { ...newSubject('s1', 'Physics'), access }
}

test('a subject with no accessibility choice renders today’s room with no extra attributes', () => {
  room(newSubject('s1', 'Physics'))
  for (const name of ['data-text-size', 'data-spacing', 'data-measure', 'data-line-focus', 'data-motion', 'data-clock']) {
    expect(root()).not.toHaveAttribute(name)
  }
})

test('every saved option names the attribute the room reads', () => {
  room(
    withAccess({
      textSize: 'larger',
      spacing: 'roomy',
      measure: 'narrow',
      lineFocus: true,
      motion: 'reduced',
      clock: false,
    }),
  )
  expect(root()).toHaveAttribute('data-text-size', 'larger')
  expect(root()).toHaveAttribute('data-spacing', 'roomy')
  expect(root()).toHaveAttribute('data-measure', 'narrow')
  expect(root()).toHaveAttribute('data-line-focus', 'on')
  expect(root()).toHaveAttribute('data-motion', 'reduced')
  expect(root()).toHaveAttribute('data-clock', 'off')
})

test('line focus gives reading paragraphs a keyboard stop, never the answer field', async () => {
  room(withAccess({ lineFocus: true }))
  await waitFor(() => {
    const paragraphs = document.querySelectorAll<HTMLElement>('.study-log article p')
    expect(paragraphs.length).toBeGreaterThan(0)
    for (const paragraph of paragraphs) expect(paragraph.tabIndex).toBe(0)
  })
  expect(screen.getByLabelText('Ask the teacher')).not.toHaveAttribute('tabindex')
})

test('line focus off leaves paragraphs out of the tab order', () => {
  room(newSubject('s1', 'Physics'))
  for (const paragraph of document.querySelectorAll<HTMLElement>('.study-log article p')) {
    expect(paragraph).not.toHaveAttribute('tabindex')
  }
})

test('reduced motion is a room-wide gate, not one card’s animation', () => {
  room(withAccess({ motion: 'reduced' }))
  // jsdom applies no stylesheet, so the gate is asserted where the stylesheet reads it:
  // access.css turns off animation and transition on the root and every descendant,
  // including beat.css's current explain step and studio.css's thinking sprite.
  expect(root()).toHaveAttribute('data-motion', 'reduced')
})

test('clock off is a room gate and every estimate carries the shared data-time hook', () => {
  room(withAccess({ clock: false }))
  expect(root()).toHaveAttribute('data-clock', 'off')
  render(
    <div data-clock="off">
      <ProposalView
        plan={{
          outcome: 'Integrate by parts',
          reason: 'Start with the product rule in reverse.',
          next: 1,
          steps: [
            { topic: 'Product rule', task: 'Spot the parts', minutes: 20 },
            { topic: 'Chain rule', task: 'Work an example', minutes: 15 },
          ],
        }}
        start={vi.fn()}
        revise={vi.fn()}
        disabled={false}
      />
    </div>,
  )
  expect(screen.getByText('20 min')).toHaveAttribute('data-time')
})

test('saving accessibility changes this room and one Undo restores the absent choice', async () => {
  const user = userEvent.setup()
  const port = room(newSubject('s1', 'Physics'))
  await user.keyboard('{Meta>},{/Meta}')
  const dialog = screen.getByRole('dialog', { name: 'Subject settings' })
  await user.click(within(dialog).getByRole('radio', { name: 'Larger' }))
  await user.click(within(dialog).getByRole('button', { name: 'Save accessibility' }))
  await waitFor(() => expect(port.save).toHaveBeenLastCalledWith(expect.objectContaining({ access: { textSize: 'larger' } }), expect.any(Number)))
  expect(root()).toHaveAttribute('data-text-size', 'larger')
  expect(within(dialog).getByRole('status')).toHaveTextContent('Accessibility saved. Undo is in History.')
  await user.click(within(dialog).getByRole('button', { name: 'Done' }))
  expect(screen.getByText('Accessibility changed')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(port.save).toHaveBeenLastCalledWith(expect.objectContaining({ access: undefined }), expect.any(Number)))
  expect(root()).not.toHaveAttribute('data-text-size')
  expect(port.preview).not.toHaveBeenCalled()
  expect(port.teach).not.toHaveBeenCalled()
})
