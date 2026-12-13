import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { assemble, assemblyTimes, chooseEntryEdge, glideTimes, glideToTarget } from './assembly'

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
  expect(chooseEntryEdge({ left: 24, top: 400, width: 580, height: 280 }, stage)).toBe('left')
  expect(chooseEntryEdge({ left: 660, top: 400, width: 580, height: 280 }, stage)).toBe('right')
})

test('the single real sprite fetches and smoothly pulls a new module in from off-screen, then returns Home', () => {
  const { stage, card, home } = board()
  const onFinish = vi.fn()
  const finish = assemble(card, { home, stage, onFinish })

  // Single-sprite invariant & no frantic outline/spark overlays.
  expect(stage.querySelectorAll('.teacher-sprite')).toHaveLength(1)
  expect(stage.querySelector('.builder-sprite, .assembly-outline, .assembly-spark')).toBeNull()
  expect(home.dataset.performing).toBe('true')

  const cardRun = runs.find((r) => r.target === card)!
  const spriteRun = runs.find((r) => r.target === home)!
  expect(cardRun.options.duration).toBe(assemblyTimes.fetch + assemblyTimes.pull)
  expect(spriteRun.options.duration).toBe(assemblyTimes.fetch + assemblyTimes.pull + assemblyTimes.returnHome)

  // Card enters from the right edge (positive X offset) and settles cleanly at (0, 0).
  expect(String(cardRun.frames[0]!.transform)).toMatch(/translate3d\(\d+px, 0px, 0\)/)
  expect(cardRun.frames.at(-1)!.transform).toBe('translate3d(0px, 0px, 0) scale(1)')
  expect(cardRun.frames.at(-1)!.opacity).toBe(1)

  // Sprite starts at Home (0,0), grabs the leading rim off-screen, pulls with the exact same easing, and returns Home.
  expect(spriteRun.frames[0]!.transform).toBe('translate3d(0px, 0px, 0)')
  expect(spriteRun.frames.at(-1)!.transform).toBe('translate3d(0px, 0px, 0)')
  expect(spriteRun.frames[1]!.easing).toBe(cardRun.frames[1]!.easing)

  // Only opacity and transform animate on the card.
  for (const frame of cardRun.frames) {
    expect(Object.keys(frame).filter((k) => !['opacity', 'transform', 'offset', 'easing'].includes(k))).toEqual([])
  }

  finish()
  expect(home.dataset.performing).toBeUndefined()
  expect(onFinish).toHaveBeenCalledOnce()
})

test('when a new module has an intro message, the sprite carries it in and drops it onto the module before returning Home', () => {
  const { stage, card, home } = board()
  const intro = document.createElement('aside')
  intro.className = 'module-note module-intro-note'
  intro.innerHTML = '<div class="module-note-content"><p>Here are your Laplace formulas.</p></div>'
  intro.getBoundingClientRect = () => rect(670, 72, 540, 56)
  card.prepend(intro)

  const finish = assemble(card, { home, stage })

  // Still only ONE sprite; transient carried message overlay exists while pulling & dropping.
  expect(stage.querySelectorAll('.teacher-sprite')).toHaveLength(1)
  const carried = stage.querySelector<HTMLElement>('.teacher-carried-bubble')
  expect(carried).not.toBeNull()
  expect(carried).toHaveTextContent('Here are your Laplace formulas.')
  expect(carried?.getAttribute('aria-hidden')).toBe('true')

  const spriteRun = runs.find((r) => r.target === home)!
  expect(spriteRun.options.duration).toBe(
    assemblyTimes.fetch +
      assemblyTimes.pull +
      assemblyTimes.place +
      assemblyTimes.write +
      assemblyTimes.settle +
      assemblyTimes.returnHome,
  )
  // Real intro note settles in and its text content writes out smoothly left-to-right.
  const introRun = runs.find((r) => r.target === intro)!
  expect(introRun.frames[0]!.opacity).toBe(0)
  expect(introRun.frames.at(-1)!.opacity).toBe(1)
  const contentEl = intro.querySelector('.module-note-content')!
  const writeRun = runs.find((r) => r.target === contentEl)!
  expect(writeRun.frames[0]!.clipPath).toBe('inset(0 100% 0 0)')
  expect(writeRun.frames.at(-1)!.clipPath).toBe('inset(0 0% 0 0)')

  finish()
  expect(stage.querySelector('.teacher-carried-bubble')).toBeNull()
  expect(home.dataset.performing).toBeUndefined()
})

test('finishing cancels every run and notifies once', () => {
  const { stage, card, home } = board()
  const onFinish = vi.fn()
  const finish = assemble(card, { home, stage, onFinish })
  finish()
  finish()
  expect(onFinish).toHaveBeenCalledOnce()
  for (const run of runs) expect(run.cancel).toHaveBeenCalledOnce()
})

test('a key, a pointer or the deadline settles the pull-in immediately', () => {
  for (const finishBy of [
    () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' })),
    () => document.dispatchEvent(new Event('pointerdown')),
    () => vi.advanceTimersByTime(assemblyTimes.deadline),
  ]) {
    const { stage, card, home } = board()
    assemble(card, { home, stage })
    expect(home.dataset.performing).toBe('true')
    finishBy()
    expect(home.dataset.performing).toBeUndefined()
  }
})

test('glideToTarget smoothly approaches an anchored note, writes it out, and returns Home without cloning', () => {
  const { stage, card, home } = board()
  const note = document.createElement('aside')
  note.className = 'module-note'
  note.innerHTML = '<div class="module-note-content"><p>Check the sign on the second term.</p></div>'
  note.getBoundingClientRect = () => rect(670, 140, 520, 64)
  card.append(note)

  const onFinish = vi.fn()
  const finish = glideToTarget(stage, note, home, true, onFinish)

  expect(stage.querySelectorAll('.teacher-sprite')).toHaveLength(1)
  expect(home.dataset.performing).toBe('true')
  expect(stage.querySelectorAll('.assembly-spark')).toHaveLength(1)
  const flight = runs.find((r) => r.target === home)!
  expect(flight.options.duration).toBe(
    glideTimes.approach + glideTimes.write + glideTimes.settle + glideTimes.returnHome,
  )
  expect(flight.frames[0]!.transform).toBe('translate3d(0px, 0px, 0)')
  expect(flight.frames.at(-1)!.transform).toBe('translate3d(0px, 0px, 0)')
  const writeRun = runs.find((r) => r.target === note.querySelector('.module-note-content'))!
  expect(writeRun.frames[0]!.clipPath).toBe('inset(0 100% 0 0)')
  expect(writeRun.frames.at(-1)!.clipPath).toBe('inset(0 0% 0 0)')

  finish()
  expect(home.dataset.performing).toBeUndefined()
  expect(stage.querySelector('.assembly-spark')).toBeNull()
  expect(onFinish).toHaveBeenCalledOnce()
})

test('reduced motion is a short crossfade with no sprite flight', () => {
  reduced = true
  const { stage, card, home } = board()
  assemble(card, { home, stage })
  expect(runs).toHaveLength(1)
  expect(runs[0]!.target).toBe(card)
  expect(runs[0]!.options.duration).toBe(150)
  expect(home.dataset.performing).toBeUndefined()
})

test('stacked layout glides the card in softly without sprite flight, and webviews without animate stay static', () => {
  const { stage, card, home } = board()
  assemble(card, { home, stage, fly: false })
  expect(home.dataset.performing).toBeUndefined()
  expect(runs).toHaveLength(1)
  expect(runs[0]!.target).toBe(card)

  runs = []
  delete (Element.prototype as { animate?: unknown }).animate
  const again = board()
  assemble(again.card, { home: again.home, stage: again.stage })()
  expect(runs).toEqual([])
})
