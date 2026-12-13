import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { assemble, assemblyTimes, piecesOf } from './assembly'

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

function board(rows: number) {
  document.body.innerHTML = `
    <div class="spatial-world">
      <span class="teacher-sprite alive"><svg></svg></span>
      <div class="spatial-card"><fieldset><section class="math-tool">
        ${Array.from({ length: rows }, (_, i) => `<div data-row="${i}">Row ${i}</div>`).join('')}
        <div hidden>Held back</div>
      </section></fieldset></div>
    </div>`
  return {
    card: document.querySelector<HTMLElement>('.spatial-card')!,
    home: document.querySelector<HTMLElement>('.teacher-sprite')!,
  }
}

test('pieces are the rows under the single-child wrappers, never hidden ones, at most eight hops', () => {
  const { card } = board(3)
  expect(piecesOf(card).map((g) => g.map((r) => r.dataset.row))).toEqual([['0'], ['1'], ['2']])
  const many = board(11).card
  const groups = piecesOf(many)
  expect(groups).toHaveLength(8)
  expect(groups.at(-1)!.map((r) => r.dataset.row)).toEqual(['7', '8', '9', '10'])
  document.body.innerHTML = '<div class="spatial-card"></div>'
  const empty = document.querySelector<HTMLElement>('.spatial-card')!
  expect(piecesOf(empty)).toEqual([[empty]])
})

test('a card with few rows opens them into their blocks, but never splits a line of text', () => {
  document.body.innerHTML = `
    <div class="spatial-card"><section>
      <header id="head"><h2>Title</h2><p>Lead</p></header>
      <div id="body"><figure>Fig</figure><p>Ask <span>x</span> <em>now</em></p><div>Inputs</div></div>
    </section></div>`
  const card = document.querySelector<HTMLElement>('.spatial-card')!
  expect(piecesOf(card).map((g) => g[0]!.tagName)).toEqual(['H2', 'P', 'FIGURE', 'P', 'DIV'])
})

test('the sprite flies from home, places each row in order with a spark, and returns', () => {
  const { card, home } = board(3)
  assemble(card, { home })
  const world = card.parentElement!
  const builder = world.querySelector('.builder-sprite')!
  expect(builder.getAttribute('aria-hidden')).toBe('true')
  expect(builder.querySelector('svg')).not.toBeNull()
  expect(world.querySelectorAll('.assembly-spark')).toHaveLength(3)
  expect(world.querySelector('.assembly-outline')).not.toBeNull()
  const delays = [0, 1, 2].map((i) => {
    const row = card.querySelector(`[data-row="${i}"]`)!
    return Number(runs.find((r) => r.target === row)!.options.delay)
  })
  expect(delays[0]).toBeGreaterThanOrEqual(assemblyTimes.fly + assemblyTimes.sheet)
  expect(delays).toEqual([...delays].sort((a, b) => a - b))
  const flight = runs.find((r) => r.target === builder)!
  const offsets = flight.frames.map((f) => f.offset as number)
  expect(offsets[0]).toBe(0)
  expect(offsets.at(-1)).toBe(1)
  expect(offsets).toEqual([...offsets].sort((a, b) => a - b))
  // Only opacity and transform animate on the real card and its rows.
  for (const run of runs.filter((r) => card.contains(r.target)))
    for (const frame of run.frames)
      expect(Object.keys(frame).filter((k) => !['opacity', 'transform', 'offset'].includes(k))).toEqual([])
})

test('finishing removes every overlay and cancels every run, once', () => {
  const { card, home } = board(2)
  const finish = assemble(card, { home })
  finish()
  finish()
  expect(card.parentElement!.querySelector('.builder-sprite, .assembly-spark, .assembly-outline')).toBeNull()
  for (const run of runs) expect(run.cancel).toHaveBeenCalledOnce()
})

test('a key, a pointer or the deadline finishes the performance', () => {
  for (const finishBy of [
    () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' })),
    () => document.dispatchEvent(new Event('pointerdown')),
    () => vi.advanceTimersByTime(assemblyTimes.deadline),
  ]) {
    const { card, home } = board(2)
    assemble(card, { home })
    expect(card.parentElement!.querySelector('.builder-sprite')).not.toBeNull()
    finishBy()
    expect(card.parentElement!.querySelector('.builder-sprite')).toBeNull()
  }
})

test('reduced motion is a short crossfade with no sprite', () => {
  reduced = true
  const { card, home } = board(2)
  assemble(card, { home })
  expect(runs).toHaveLength(1)
  expect(runs[0]!.target).toBe(card)
  expect(runs[0]!.options.duration).toBe(150)
  expect(document.querySelector('.builder-sprite')).toBeNull()
})

test('the stacked layout places rows without a flight, and a webview without animate shows the card as is', () => {
  const { card, home } = board(2)
  assemble(card, { home, fly: false })
  expect(document.querySelector('.builder-sprite, .assembly-spark')).toBeNull()
  expect(runs.some((r) => r.target === card.querySelector('[data-row="1"]'))).toBe(true)
  runs = []
  delete (Element.prototype as { animate?: unknown }).animate
  const again = board(2)
  assemble(again.card, { home: again.home })()
  expect(runs).toEqual([])
  expect(document.querySelector('.builder-sprite')).toBeNull()
})
