import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ENTRY_TRAVEL, arrivalTimes, assemble, chooseEntryEdge, glideToTarget } from './assembly'

type Run = { target: Element; frames: Keyframe[]; options: KeyframeAnimationOptions; cancel: () => void; onfinish: (() => void) | null }
let runs: Run[] = []
let reduced = false

beforeEach(() => {
  runs = []
  reduced = false
  vi.useFakeTimers()
  const animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const run: Run = {
      target: this,
      frames,
      options,
      cancel: vi.fn(),
      onfinish: null,
    }
    Object.assign(run, {
      effect: { getComputedTiming: () => ({ endTime: Number(options.delay ?? 0) + Number(options.duration ?? 0) }) },
    })
    runs.push(run)
    return run as unknown as Animation
  }
  Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animate })
  window.matchMedia = ((query: string) => ({
    matches: reduced && query.includes('reduce'),
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  vi.useRealTimers()
  delete (Element.prototype as { animate?: unknown }).animate
  document.body.innerHTML = ''
})

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }
}

function board() {
  document.body.innerHTML = `
    <div class="desk-stage">
      <span class="teacher-sprite alive"><svg></svg></span>
      <div class="desk-window">
        <div class="module-tile"><fieldset><section class="math-tool">
          <div data-row="0">Row 0</div>
          <div data-row="1">Row 1</div>
        </section></fieldset></div>
      </div>
    </div>`
  const stage = document.querySelector<HTMLElement>('.desk-stage')!
  const card = document.querySelector<HTMLElement>('.module-tile')!
  const home = document.querySelector<HTMLElement>('.teacher-sprite')!
  stage.getBoundingClientRect = () => rect(0, 0, 1280, 760)
  card.getBoundingClientRect = () => rect(650, 20, 600, 640)
  home.getBoundingClientRect = () => rect(236, 702, 38, 38)
  return { stage, card, home }
}

test('chooseEntryEdge selects left, right, or top based on where the module sits on the desk', () => {
  const stage = { left: 0, top: 0, width: 1280, height: 760 }
  expect(chooseEntryEdge({ left: 24, top: 20, width: 580, height: 640 }, stage)).toBe('left')
  expect(chooseEntryEdge({ left: 660, top: 20, width: 580, height: 640 }, stage)).toBe('right')
  expect(chooseEntryEdge({ left: 240, top: 24, width: 800, height: 580 }, stage)).toBe('top')
})

test('a new card fades in and settles a short way into its slot; the sprite stays Home', () => {
  const { stage, card, home } = board()
  const onFinish = vi.fn()
  assemble(card, { stage, onFinish })
  expect(runs).toHaveLength(1)
  const run = runs[0]!
  expect(run.target).toBe(card)
  expect(run.frames[0]).toMatchObject({ opacity: 0, transform: `translate3d(${ENTRY_TRAVEL}px, 0px, 0) scale(0.985)` })
  expect(run.frames.at(-1)).toMatchObject({ opacity: 1, transform: 'translate3d(0px, 0px, 0) scale(1)' })
  expect(run.options).toMatchObject({ delay: arrivalTimes.delay, duration: arrivalTimes.settle })
  expect(home.dataset.performing).toBeUndefined()
  expect(stage.querySelector('.teacher-carried-bubble')).toBeNull()
  run.onfinish!()
  expect(onFinish).toHaveBeenCalledOnce()
})

test('an opening note is simply there: nothing types it out or hides it', () => {
  const { stage, card } = board()
  const intro = document.createElement('aside')
  intro.className = 'module-note module-intro-note'
  intro.innerHTML = '<div class="module-note-content"><p>Here are your formulas.</p></div>'
  card.prepend(intro)
  assemble(card, { stage })
  expect(runs.map((r) => r.target)).toEqual([card])
})

test('finishing early cancels the motion and notifies once', () => {
  const { stage, card } = board()
  const onFinish = vi.fn()
  const finish = assemble(card, { stage, onFinish })
  finish()
  finish()
  expect(runs[0]!.cancel).toHaveBeenCalled()
  expect(onFinish).toHaveBeenCalledOnce()
})

test('a note the teacher points at gets a brief glow and no typing', () => {
  const { card } = board()
  const note = document.createElement('aside')
  note.className = 'module-note'
  note.innerHTML = '<div class="module-note-content"><p>Look at the sign.</p></div>'
  card.append(note)
  const onFinish = vi.fn()
  glideToTarget(note, onFinish)
  expect(runs).toHaveLength(1)
  expect(runs[0]!.target).toBe(note)
  expect(runs[0]!.options.duration).toBe(arrivalTimes.glow)
  runs[0]!.onfinish!()
  expect(onFinish).toHaveBeenCalledOnce()
})

test('reduced motion is a short crossfade, and webviews without animate stay static', () => {
  reduced = true
  const { stage, card } = board()
  assemble(card, { stage })
  expect(runs).toHaveLength(1)
  expect(runs[0]!.options.duration).toBe(150)

  runs = []
  delete (Element.prototype as { animate?: unknown }).animate
  const again = board()
  const onFinish = vi.fn()
  assemble(again.card, { stage: again.stage, onFinish })
  expect(runs).toEqual([])
  expect(onFinish).toHaveBeenCalledOnce()
})
