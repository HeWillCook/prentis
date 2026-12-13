import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  assemble,
  assemblyTimes,
  chooseEntryEdge,
  glideTimes,
  glideToTarget,
  typeKeyframes,
  typingDuration,
  typingPace,
} from './assembly'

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

test('the single real sprite fetches a new module and eases it the last short way into its slot, then returns Home', () => {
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

  // Card glides a short way in from its right side (no screen-crossing flight) and settles at (0, 0).
  const [, startX] = /translate3d\((\d+)px, 0px, 0\)/.exec(String(cardRun.frames[0]!.transform))!
  expect(Number(startX)).toBeGreaterThan(0)
  expect(Number(startX)).toBeLessThanOrEqual(64)
  // It stays invisible until the sprite reaches it, so the neighbours finish sliding first.
  expect(cardRun.frames[0]!.opacity).toBe(0)
  expect(cardRun.frames[1]!.opacity).toBe(0)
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

test('when a new module has an intro message, the sprite types it out in a carried bubble, sets it down on the module, and returns Home', () => {
  const { stage, card, home } = board()
  const intro = document.createElement('aside')
  intro.className = 'module-note module-intro-note'
  intro.innerHTML = '<div class="module-note-content"><p>Here are your Laplace formulas.</p></div>'
  intro.getBoundingClientRect = () => rect(670, 72, 540, 56)
  const content = intro.querySelector<HTMLElement>('.module-note-content')!
  content.getBoundingClientRect = () => rect(715, 82, 450, 40)
  card.prepend(intro)

  const finish = assemble(card, { home, stage })

  // Still only ONE sprite; the carried message is a transient, hidden overlay.
  expect(stage.querySelectorAll('.teacher-sprite')).toHaveLength(1)
  const carried = stage.querySelector<HTMLElement>('.teacher-carried-bubble')!
  expect(carried).toHaveTextContent('Here are your Laplace formulas.')
  expect(carried.getAttribute('aria-hidden')).toBe('true')

  // The bubble's text column matches the note's, so the set-down hands off line for line.
  const carriedBody = carried.querySelector<HTMLElement>('.module-note-content')!
  expect(carriedBody.style.width).toBe('450px')

  // The message types out inside the carried bubble after the fetch, at a readable pace.
  const typing = typingDuration('Here are your Laplace formulas.')
  const typeRun = runs.find((r) => r.target === carriedBody)!
  expect(typeRun.options.delay).toBe(assemblyTimes.fetch + assemblyTimes.typeLead)
  expect(typeRun.options.duration).toBe(typing)
  expect(typeRun.options.duration).toBeGreaterThanOrEqual(typingPace.min)

  // Stage one (fetch, pull, type, linger) waits for typing to finish when it outlasts the pull.
  const { fetch, pull, typeLead, linger, place, hold, handoff, settle, returnHome } = assemblyTimes
  const setDown = Math.max(fetch + pull, fetch + typeLead + typing) + linger
  const carrying = runs.find((r) => r.target === home)!
  expect(carrying.options.duration).toBe(setDown)
  expect(carrying.frames[0]!.transform).toBe('translate3d(0px, 0px, 0)')
  expect(runs.find((r) => r.target === carried)!.options.duration).toBe(setDown)
  // The real note stays hidden while the message is being typed.
  expect(runs.find((r) => r.target === intro)!.frames.every((f) => f.opacity === 0)).toBe(true)

  // Auto-fit re-tiles the desk mid-pull: the module (and its note) move left, and Home moves too.
  content.getBoundingClientRect = () => rect(380, 82, 450, 40)
  home.getBoundingClientRect = () => rect(300, 702, 38, 38)
  carried.getBoundingClientRect = () => rect(120, 300, 478, 62)
  carrying.onfinish!()

  // Stage two lands the bubble on the note's text column as it is NOW (content box minus bubble padding).
  const dropTotal = place + hold + handoff
  const drop = runs.filter((r) => r.target === carried).at(-1)!
  expect(drop.options.duration).toBe(dropTotal)
  expect(drop.frames[0]).toMatchObject({ transform: 'translate3d(120px, 300px, 0) scale(1)', opacity: 1 })
  const slot = 'translate3d(366px, 71px, 0) scale(1)'
  expect(drop.frames.at(-2)).toMatchObject({ transform: slot, opacity: 1 })
  expect(drop.frames.at(-1)).toMatchObject({ transform: slot, opacity: 0 })

  // The sprite glides from where it is to the note, then home, measured against its current Home.
  const homeward = runs.filter((r) => r.target === home).at(-1)!
  expect(homeward.options.duration).toBe(place + hold + handoff + settle + returnHome)
  expect(homeward.frames.at(-1)!.transform).toBe('translate3d(0px, 0px, 0)')

  // The real note appears underneath only as the bubble lifts away, and its text is never retyped.
  const reveal = runs.filter((r) => r.target === intro).at(-1)!
  expect(reveal.frames[0]!.opacity).toBe(0)
  expect(reveal.frames.at(-1)!.opacity).toBe(1)
  expect(reveal.options.duration).toBe(dropTotal)
  expect(runs.find((r) => r.target === content)).toBeUndefined()

  // The gesture ends when the sprite is home.
  expect(homeward.onfinish).toBeTypeOf('function')
  // The deadline follows the message instead of cutting the set-down short.
  vi.advanceTimersByTime(assemblyTimes.deadline)
  expect(home.dataset.performing).toBe('true')

  finish()
  expect(stage.querySelector('.teacher-carried-bubble')).toBeNull()
  expect(home.dataset.performing).toBeUndefined()
})

test('typing pace scales with the message and stays readable', () => {
  expect(typingDuration('Hi')).toBe(typingPace.min)
  expect(typingDuration('x'.repeat(60))).toBe(60 * typingPace.perChar)
  expect(typingDuration('x'.repeat(2000))).toBe(typingPace.max)
})

test('typed text reveals one line at a time, left to right, in discrete ticks', () => {
  const frames = typeKeyframes(2, 80)
  expect(frames).toHaveLength(4)
  expect(frames.map((f) => f.offset)).toEqual([0, 0.5, 0.5, 1])
  // Nothing shows at the start; line one completes before line two begins.
  expect(frames[0]!.clipPath).toBe('polygon(0% 0%, 100% 0%, 100% 0%, 0% 0%, 0% 50%, 0% 50%)')
  expect(frames[1]!.clipPath).toBe('polygon(0% 0%, 100% 0%, 100% 0%, 100% 0%, 100% 50%, 0% 50%)')
  expect(frames[2]!.clipPath).toBe('polygon(0% 0%, 100% 0%, 100% 50%, 0% 50%, 0% 100%, 0% 100%)')
  expect(frames[3]!.clipPath).toBe('polygon(0% 0%, 100% 0%, 100% 50%, 100% 50%, 100% 100%, 0% 100%)')
  expect(frames[0]!.easing).toBe('steps(40, end)')
  // Every frame keeps the same vertex count so the browser can interpolate between them.
  for (const f of frames) expect(String(f.clipPath).split(',')).toHaveLength(6)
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

test('glideToTarget approaches an anchored note, types it out at a readable pace, and returns Home without cloning', () => {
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
  const typing = typingDuration('Check the sign on the second term.')
  expect(flight.options.duration).toBe(glideTimes.approach + typing + glideTimes.settle + glideTimes.returnHome)
  expect(flight.frames[0]!.transform).toBe('translate3d(0px, 0px, 0)')
  expect(flight.frames.at(-1)!.transform).toBe('translate3d(0px, 0px, 0)')
  const writeRun = runs.find((r) => r.target === note.querySelector('.module-note-content'))!
  expect(writeRun.options.delay).toBe(glideTimes.approach)
  expect(writeRun.options.duration).toBe(typing)
  expect(String(writeRun.frames[0]!.clipPath)).toMatch(/^polygon\(/)
  expect(String(writeRun.frames.at(-1)!.clipPath)).toBe('polygon(0% 0%, 100% 0%, 100% 0%, 100% 0%, 100% 100%, 0% 100%)')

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
