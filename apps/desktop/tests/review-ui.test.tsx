import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { newSubject, openDocumentSource } from '../src/app'
import type { LearnerProfile, StudioPort, TraceEvent } from '../src/contracts'
import { EventOrder } from '../src/ui/EventOrder'
import { animateFigure } from '../src/ui/figureMotion'
import { formatMath } from '../src/ui/MathEntry'
import { SubjectLibrary } from '../src/ui/SubjectLibrary'
import { ProfileView } from '../src/ui/ProfileView'

test('formatMath leaves prose and identifiers alone but still formats math', () => {
  for (const prose of ['and/or', 'I/O', 'TCP/IP', 'wait_list']) expect(formatMath(prose)).toBe(prose)
  expect(formatMath('1/2')).toBe('$\\frac{1}{2}$')
  expect(formatMath('x^2')).toBe('$x^{2}$')
  expect(formatMath('(a+b)/c')).toBe('$\\frac{(a+b)}{c}$')
  expect(formatMath('x_1')).toBe('$x_1$')
})

test('animating a sketch inside a .sketch wrapper leaves the live drawing alone', () => {
  const animate = vi.fn(() => ({ cancel: vi.fn() }))
  Object.defineProperties(SVGElement.prototype, {
    animate: { configurable: true, value: animate },
    getTotalLength: { configurable: true, value: () => 50 },
  })
  const { container } = render(
    <div className="sketch">
      <svg id="a">
        <g data-wash="">
          <path id="live" d="M0 0h20v10Z" />
        </g>
      </svg>
    </div>,
  )
  const svg = container.querySelector('svg')!
  const live = svg.querySelector('#live')!
  try {
    const finish = animateFigure(svg)
    const animated = animate.mock.contexts as unknown as Element[]
    expect(animated.length).toBeGreaterThan(0)
    expect(animated).not.toContain(live)
    finish()
  } finally {
    Reflect.deleteProperty(SVGElement.prototype, 'animate')
    Reflect.deleteProperty(SVGElement.prototype, 'getTotalLength')
  }
})

test('repeated events get unique keys and accessible names', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const order = ['read', 'read', 'set', 'signal', 'register', 'read'] as TraceEvent[]
  for (const worker of [true, false]) {
    const { unmount } = render(<EventOrder order={order} editing worker={worker} move={vi.fn()} />)
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    expect(new Set(names).size).toBe(names.length)
    unmount()
  }
  expect(error).not.toHaveBeenCalled()
  error.mockRestore()
})

const profile: LearnerProfile = {
  version: 1,
  notes: [
    { id: 'a', text: 'Likes diagrams', kind: 'observed', updated: 1 },
    { id: 'b', text: 'Prefers short steps', kind: 'observed', updated: 1 },
  ],
}

test('profile edits and removals made before a save resolves do not overwrite each other', async () => {
  const saved: LearnerProfile[] = []
  const release: (() => void)[] = []
  const port = {
    loadProfile: async () => profile,
    saveProfile: (next: LearnerProfile) => {
      saved.push(next)
      return new Promise<void>((done) => release.push(done))
    },
  } as unknown as StudioPort
  render(<ProfileView port={port} close={vi.fn()} />)
  const inputs = await screen.findAllByLabelText('Profile note')
  fireEvent.change(inputs[0]!, { target: { value: 'Likes worked examples' } })
  fireEvent.blur(inputs[0]!)
  fireEvent.click(screen.getAllByText('Remove')[1]!)
  expect(saved).toHaveLength(2)
  const last = saved[1]!
  expect(last.notes.map((n) => n.text)).toEqual(['Likes worked examples'])
  release.forEach((done) => done())
})

test('a profile note with $ or a backslash is reverted with an explanation', async () => {
  const saveProfile = vi.fn()
  render(<ProfileView port={{ loadProfile: async () => profile, saveProfile } as unknown as StudioPort} close={vi.fn()} />)
  const [input] = await screen.findAllByLabelText('Profile note')
  fireEvent.change(input!, { target: { value: 'costs $5' } })
  fireEvent.blur(input!)
  expect((input as HTMLInputElement).value).toBe('Likes diagrams')
  expect(await screen.findByRole('alert')).toHaveTextContent('can’t contain')
  expect(saveProfile).not.toHaveBeenCalled()
})

test('deleting a workspace module from Library History needs a second click', async () => {
  const base = newSubject('s', 'Course')
  const { data } = openDocumentSource(base, { id: 'x', name: 'Book.pdf' } as never)
  const remove = vi.fn()
  render(
    <SubjectLibrary
      port={{ findMaterials: async () => [], readMaterial: async () => [] } as never}
      data={data}
      busy={false}
      section="history"
      onSection={vi.fn()}
      changes={[]}
      onUndoChange={vi.fn()}
      onRevealBankEntry={vi.fn()}
      onOpenSaved={vi.fn()}
      onRenameSaved={vi.fn()}
      onRemoveSaved={vi.fn()}
      onOpenModule={vi.fn()}
      onDeleteModule={remove}
      onSaveModule={vi.fn()}
      onOpenPage={vi.fn()}
      onReviewPage={vi.fn()}
      onWriteAnnotation={vi.fn()}
    />,
  )
  fireEvent.click(screen.getByLabelText('Delete Book.pdf'))
  expect(remove).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText(/Confirm delete/))
  await waitFor(() => expect(remove).toHaveBeenCalledTimes(1))
})
