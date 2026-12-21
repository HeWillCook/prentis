import { readFileSync } from 'node:fs'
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
  const { port, element } = roomParts(data)
  const view = render(element(true))
  return { port, unmount: view.unmount, rerender: (visible: boolean) => view.rerender(element(visible)) }
}

function roomParts(data: Subject) {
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
  const saves = new Map()
  const element = (visible: boolean) => (
    <StudyRoom
      port={port}
      saves={saves}
      working={vi.fn()}
      visible={visible}
      notify={vi.fn()}
      initial={{ data, revision: 0 }}
      model={teacherModels[0]}
      install="local"
      setup={vi.fn()}
      home={vi.fn()}
    />
  )
  return { port, element }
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

test('line focus is off by default: readable blocks stay out of the Tab order', () => {
  room(newSubject('s1', 'Physics'))
  expect(root()).not.toHaveAttribute('data-line-focus')
  for (const paragraph of root().querySelectorAll<HTMLElement>('.study-log article p, .md-paragraph')) {
    expect(paragraph).not.toHaveAttribute('data-reading-block')
    expect(paragraph).not.toHaveAttribute('tabindex')
  }
})

test('line focus puts readable blocks in the Tab order and shows a focused block whole', async () => {
  room(withAccess({ lineFocus: true }))
  await waitFor(() => {
    expect(document.querySelector('.study-log article p[data-reading-block]')).not.toBeNull()
  })
  const blocks = [
    ...root().querySelectorAll<HTMLElement>('.study-log article p[data-reading-block], .md-paragraph[data-reading-block]'),
  ]
  expect(blocks.length).toBeGreaterThan(0)
  // The block's own buttons and inputs remain keyboard paths; the reading block itself
  // is one extra stop only while line focus is on.
  for (const block of blocks) expect(block).toHaveAttribute('tabindex', '0')
  const block = blocks[0]!
  block.focus()
  expect(block).not.toHaveAttribute('data-reading-dim')
  expect(block).not.toHaveAttribute('data-reading-current')
  expect(document.querySelector('.reading-line-band')).toBeNull()
  expect(screen.getByLabelText('Ask the teacher')).not.toHaveAttribute('tabindex')
})

test('saved text size sets the document root factor that scales rem across the room', () => {
  const { unmount } = room(withAccess({ textSize: 'larger' }))
  expect(document.documentElement.style.getPropertyValue('--access-type')).toBe('1.16')
  unmount()
  expect(document.documentElement.style.getPropertyValue('--access-type')).toBe('')
})

test('standard text size leaves the document root at its default factor', () => {
  room(newSubject('s1', 'Physics'))
  expect(document.documentElement.style.getPropertyValue('--access-type')).toBe('')
})

test('reduced motion is a room-wide gate, not one card’s animation', () => {
  room(withAccess({ motion: 'reduced' }))
  // jsdom applies no stylesheet, so the gate is asserted where the stylesheet reads it:
  // access.css turns off animation and transition on the root and every descendant,
  // including beat.css's current explain step and studio.css's thinking sprite.
  expect(root()).toHaveAttribute('data-motion', 'reduced')
})

test('the stylesheets carry the gates, root type factor and reading-focus rules', () => {
  // jsdom applies no CSS, so the honest guard is to read the rules as text: this proves the
  // rules exist and still name the room attributes, not how a browser paints them.
  // Not new URL('./x', import.meta.url): vitest rewrites that pair to the test server's URL.
  const here = new URL(import.meta.url)
  const read = (name: string) => readFileSync(new URL(name, here), 'utf8')
  const css = read('access.css')
  // Reduced motion stills the root and every descendant.
  expect(css).toMatch(/\.study-room\[data-motion='reduced'\][\s\S]*?animation: none !important/)
  expect(css).toMatch(/\.study-room\[data-motion='reduced'\] \*::after \{[\s\S]*?transition: none !important/)
  // Clock off hides every [data-time] hook, and the dot before a time lives inside the hook.
  expect(css).toMatch(/\.study-room\[data-clock='off'\] \[data-time\] \{\s*display: none !important/)
  // Text size is one factor on the document root. theme.css turns it into the root font
  // size, so every rem-based surface in the room follows it without multiplying twice.
  expect(read('theme.css')).toMatch(/:root \{[\s\S]*--access-type: 1;[\s\S]*font-size: calc\(15px \* var\(--access-type, 1\)\)/)
  expect(css).not.toMatch(/calc\([^)]*rem\s*\*\s*var\(--access-type/)
  for (const name of ['theme.css', 'studio-drafting.css', 'beat.css', 'today.css', 'practice.css', 'bank.css', 'module-chat.css']) {
    expect(read(name)).not.toMatch(/calc\([^)]*rem\s*\*\s*var\(--access-type/)
  }
  // Key reading surfaces are rem-sized so the root factor reaches them: explanations,
  // Beats, the bank, chat, the notebook and figure labels.
  expect(read('studio-drafting.css')).toMatch(/\.study-log article p \{[^}]*font-size: 1\.04rem/)
  expect(read('beat.css')).toMatch(/\.beat-explain-say \{ font-size: 1rem;/)
  expect(read('bank.css')).toMatch(/\.bank-fact \{ font-size: \.95rem;/)
  expect(read('module-chat.css')).toMatch(/\.module-chat-text \{[^}]*font-size: \.95rem;/)
  expect(read('whiteboard.css')).toMatch(/\.reference h4\{font:600 1\.24rem/)
  expect(read('studio.css')).toMatch(/\.math-graph text \{[^}]*font-size:\.8rem;/)
  expect(read('studio-drafting.css')).toMatch(/\.math-graph text \{ font: calc\(13px \* var\(--access-type, 1\)\) var\(--mono\)/)
  // New shell chrome (top bar, destinations, panel toggle, Library search) is rem-sized so
  // the one root text-size factor scales it with the rest of the room.
  const shellCss = read('studio.css')
  const courseCss = read('course.css')
  expect(shellCss).toMatch(/\.study-top nav\.subject-tabs \.thread-link \{[^}]*font-size: \.86rem/)
  expect(shellCss).toMatch(/\.save-failure \{[^}]*font-size: \.82rem/)
  expect(shellCss).toMatch(/\.tile-ctrl\.ctrl-save \.tile-save-label \{[^}]*font-size: \.74rem/)
  expect(courseCss).toMatch(/\.subject-library \.library-search input \{[^}]*font-size: 1rem/)
  expect(courseCss).toMatch(/\.subject-library \.library-note \{[^}]*font-size: \.9rem/)
  // Stats SVG labels are CSS pixels, so they keep the factor directly.
  expect(read('stats.css')).toMatch(/\.stats-sheet svg text \{[\s\S]*?font-size: calc\(11px \* var\(--access-type, 1\)\)/)
  // Line focus dims the active block with the muted text token, paints the current line ink
  // via a CSS custom highlight, and keeps the band plus opacity dimming only as fallback.
  expect(css).toMatch(/\[data-reading-block\]\[data-reading-dim\] \{[\s\S]*?color: var\(--muted\)/)
  expect(css).toMatch(/::highlight\(reading-line\) \{[\s\S]*?color: var\(--ink\)/)
  expect(css).toMatch(/\[data-reading-focus='band'\] \[data-reading-block\] \{[\s\S]*?opacity: 0\.45/)
  expect(css).toMatch(/@media \(forced-colors: active\)/)
  expect(css).toMatch(/\.reading-line-band \{[\s\S]*?pointer-events: none/)
  expect(css).toMatch(/\.reading-line-band \{[\s\S]*?transition: none !important/)
  expect(css).not.toMatch(/tabindex/i)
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
  const { port } = room(newSubject('s1', 'Physics'))
  await user.keyboard('{Meta>},{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Subject settings' })
  await user.click(within(dialog).getByRole('radio', { name: 'Larger' }))
  await user.click(within(dialog).getByRole('button', { name: 'Save accessibility' }))
  await waitFor(() => expect(port.save).toHaveBeenLastCalledWith(expect.objectContaining({ access: { textSize: 'larger' } }), expect.any(Number)))
  expect(root()).toHaveAttribute('data-text-size', 'larger')
  expect(document.documentElement.style.getPropertyValue('--access-type')).toBe('1.16')
  expect(within(dialog).getByRole('status')).toHaveTextContent('Accessibility saved. Undo is in History.')
  await user.click(within(dialog).getByRole('button', { name: 'Done' }))
  expect(screen.getByText('Accessibility changed')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(port.save).toHaveBeenLastCalledWith(expect.objectContaining({ access: undefined }), expect.any(Number)))
  expect(root()).not.toHaveAttribute('data-text-size')
  expect(document.documentElement.style.getPropertyValue('--access-type')).toBe('')
  expect(port.preview).not.toHaveBeenCalled()
  expect(port.teach).not.toHaveBeenCalled()
})

test('only the visible room owns the text size, and it claims it again when shown', () => {
  const view = room(withAccess({ textSize: 'larger' }))
  const factor = () => document.documentElement.style.getPropertyValue('--access-type')
  expect(factor()).toBe('1.16')
  view.rerender(false)
  expect(factor()).toBe('')
  view.rerender(true)
  expect(factor()).toBe('1.16')
  view.unmount()
})

test('switching rooms in one commit leaves the root at the shown room’s size', () => {
  const larger = roomParts({ ...withAccess({ textSize: 'larger' }), id: 'a' })
  const standard = roomParts({ ...newSubject('b', 'Chemistry') })
  const both = (shown: 'a' | 'b') => (
    <>
      {larger.element(shown === 'a')}
      {standard.element(shown === 'b')}
    </>
  )
  const factor = () => document.documentElement.style.getPropertyValue('--access-type')
  const view = render(both('a'))
  expect(factor()).toBe('1.16')
  // A hides and B shows in the same commit: A's cleanup must not leave its size behind,
  // and B (standard) leaves the root at its default.
  view.rerender(both('b'))
  expect(factor()).toBe('')
  view.rerender(both('a'))
  expect(factor()).toBe('1.16')
  view.unmount()
})

test('line focus binds to the room each time it is shown again', async () => {
  const view = room(withAccess({ lineFocus: true }))
  await waitFor(() => expect(document.querySelector('[data-reading-block]')).not.toBeNull())
  view.rerender(false)
  expect(document.querySelector('[data-reading-block]')).toBeNull()
  view.rerender(true)
  await waitFor(() => expect(document.querySelector('main.study-room [data-reading-block]')).not.toBeNull())
  view.unmount()
})
