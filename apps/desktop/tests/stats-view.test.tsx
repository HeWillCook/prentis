import { fireEvent, render, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { activity, type Canvas } from '../src/contracts'
import { BeatView } from '../src/ui/BeatView'
import { CanvasView } from '../src/ui/CanvasView'
import { AccessScaleProvider } from '../src/ui/accessScale'
import { Stats, shadeStyles } from '../src/ui/Stats'

const typeTwo = {
  kind: 'canvas',
  version: 1,
  title: 'Visualizing Type II error',
  control: { label: 'True population mean', min: 100.5, max: 103, start: 101.7, step: 0.1 },
  blocks: [
    {
      kind: 'stats',
      label: 'Visualizing Type II error',
      curves: [
        { label: 'H0: μ = 100', mean: 100, sd: 1, color: 'violet' },
        { label: 'True μ', mean: ['t'], sd: 1, color: 'gold' },
      ],
      lines: [
        { label: 'Critical value', at: 98.04 },
        { label: 'Critical value', at: 101.96 },
      ],
      shade: [
        { curve: 0, from: null, to: 98.04, label: 'α/2', color: 'clay' },
        { curve: 0, from: 101.96, to: null, label: 'α/2', color: 'clay' },
        { curve: 1, from: 98.04, to: 101.96, label: 'β', color: 'gold' },
      ],
      readouts: [
        { label: 'Type I error', of: { shades: [0, 1] }, format: 'percent' },
        { label: 'Type II error', of: { shade: 2 }, format: 'percent' },
        { label: 'Power', of: { complement: 2 }, format: 'percent' },
      ],
    },
  ],
}

function Live({ tool }: { tool: Canvas }) {
  const [value, setValue] = useState(tool.control.start)
  return <CanvasView tool={tool} identity="stats" value={value} change={setValue} />
}

async function draw(tool: Canvas) {
  const view = render(<Live tool={tool} />)
  await waitFor(() => expect(view.container.querySelector('.stats-figure')).toBeTruthy())
  return view
}

test('stats figure draws numbered axis ticks, a legend, shaded regions and readouts that follow the slider', async () => {
  const tool = activity.parse(typeTwo)
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)

  const ticks = [...container.querySelectorAll('[data-tick]')].map((node) => node.textContent)
  expect(ticks.length).toBeGreaterThanOrEqual(4)
  expect(ticks).toContain('100')
  expect(ticks.every((tick) => /^-?\d+(\.\d+)?$/.test(tick ?? ''))).toBe(true)

  const legend = container.querySelector('.stats-legend')!
  expect(legend.textContent).toContain('H0: μ = 100')
  expect(legend.textContent).toContain('True μ')
  expect(legend.textContent).toContain('Critical value')

  expect(container.querySelectorAll('[data-curve]')).toHaveLength(2)
  expect(container.querySelectorAll('[data-shade]').length).toBeGreaterThanOrEqual(3)
  // The axis is painted after every fill, so a shaded region never tints it.
  const axis = [...container.querySelectorAll('path')].find((node) => node.getAttribute('stroke') === 'var(--line)')!
  const lastFill = [...container.querySelectorAll('[data-shade]')].at(-1)!
  expect(lastFill.compareDocumentPosition(axis) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect([...container.querySelectorAll('[data-line-value]')].map((node) => node.textContent)).toEqual(['98.04', '101.96'])

  const readout = (label: string) =>
    container.querySelector(`[data-readout="${label}"] dd`)?.textContent
  expect(readout('Type I error')).toBe('5.00%')
  expect(readout('Type II error')).toBe('60.24%')
  expect(readout('Power')).toBe('39.76%')

  const slider = container.querySelector('input[type="range"]') as HTMLInputElement
  fireEvent.change(slider, { target: { value: '103' } })
  await waitFor(() => expect(readout('Type II error')).toBe('14.92%'))
  expect(readout('Power')).toBe('85.08%')
  expect(readout('Type I error')).toBe('5.00%')

  const live = container.querySelector('[aria-live="polite"]')!
  await waitFor(() => expect(live.textContent).toContain('Type II error 14.92%'), { timeout: 2000 })
})

test('stats labels are drawn as an aria-hidden halo under readable text and nothing uses paint-order', async () => {
  const tool = activity.parse(typeTwo)
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)

  const texts = [...container.querySelectorAll<SVGTextElement>('svg text')]
  const halos = texts.filter((node) => node.getAttribute('aria-hidden') === 'true')
  const readable = texts.filter((node) => node.getAttribute('aria-hidden') !== 'true')
  expect(halos.length).toBeGreaterThan(0)
  expect(halos).toHaveLength(readable.length)
  for (const halo of halos) {
    expect(halo.getAttribute('fill')).toBe('none')
    expect(halo.getAttribute('stroke')).toBeTruthy()
    expect(halo.style.fill).toBe('none')
    expect(halo.style.pointerEvents).toBe('none')
    expect(halo.style.userSelect).toBe('none')
  }
  for (const text of readable) {
    expect(text.style.stroke).toBe('none')
    expect(text.getAttribute('stroke')).toBe('none')
    expect(text.style.fill).toBe('')
  }
  expect(container.innerHTML.toLowerCase()).not.toContain('paint-order')
})

test('a stats block renders inside a Beat stage with the shared slider and live value', async () => {
  const tool = activity.parse({
    kind: 'beat',
    version: 1,
    title: 'Type II error',
    archetype: 'intuition',
    control: typeTwo.control,
    stages: [{ id: 's1', label: 'Explore', blocks: typeTwo.blocks }],
  })
  if (tool.kind !== 'beat') throw new Error('expected beat')
  const { container } = render(
    <BeatView
      identity="beat-stats"
      tool={tool}
      work={{ index: 0, input: '', shown: false }}
      change={() => {}}
      ask={() => {}}
      onEvidence={() => {}}
      onEscalate={() => {}}
    />,
  )
  await waitFor(() => expect(container.querySelector('.stats-figure')).toBeTruthy())
  expect(container.textContent).toContain('True population mean')
  expect(container.textContent).toContain('101.7')
  expect(container.querySelector('[data-readout="Type II error"] dd')?.textContent).toBe('60.24%')
})

test('sketch labels use a two-layer halo and draggable marks show a subtle hover/focus ring instead of a large disc', async () => {
  const tool = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Moving point',
    control: { label: 't', min: 0, max: 2, start: 1, step: 1 },
    blocks: [
      {
        kind: 'sketch',
        label: 'A moving dot',
        marks: [{ kind: 'dot', x: ['t'], y: 100, label: 'Point A', color: 'mint' }],
      },
    ],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = render(<CanvasView tool={tool} identity="sketch" value={1} change={() => {}} />)

  const labelTexts = [...container.querySelectorAll<SVGTextElement>('.sketch-labels text')]
  const halos = labelTexts.filter((node) => node.getAttribute('aria-hidden') === 'true')
  const readable = labelTexts.filter((node) => node.getAttribute('aria-hidden') !== 'true')
  expect(halos).toHaveLength(1)
  expect(readable).toHaveLength(1)
  expect(readable[0]!.textContent).toBe('Point A')
  expect(halos[0]!.getAttribute('fill')).toBe('none')
  expect(readable[0]!.style.stroke).toBe('none')
  expect(container.innerHTML.toLowerCase()).not.toContain('paint-order')

  const hit = container.querySelector('.move-mark .move-hit')
  const ring = container.querySelector('.move-mark .move-ring')
  expect(hit).toBeTruthy()
  expect(hit!.getAttribute('r')).toBe('21')
  expect(ring).toBeTruthy()
  expect(ring!.getAttribute('r')).not.toBe('21')
})

test('Type II regions use distinct sky and clay fills with different hatching, direct labels and patterned legend keys', async () => {
  const skyTypeTwo = {
    ...typeTwo,
    blocks: [
      {
        ...typeTwo.blocks[0],
        shade: [
          { curve: 0, from: null, to: 98.04, label: 'α/2', color: 'clay' },
          { curve: 0, from: 101.96, to: null, label: 'α/2', color: 'clay' },
          { curve: 1, from: 98.04, to: 101.96, label: 'β', color: 'sky' },
        ],
        readouts: [
          { label: 'Type I error', of: { shades: [0, 1] }, format: 'percent', color: 'clay' },
          { label: 'Type II error', of: { shade: 2 }, format: 'percent', color: 'sky' },
          { label: 'Power', of: { complement: 2 }, format: 'percent', color: 'mint' },
        ],
      },
    ],
  }
  const tool = activity.parse(skyTypeTwo)
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)

  expect(container.querySelector('[data-shade="0"]')?.getAttribute('fill')).toBe('var(--clay-fill)')
  expect(container.querySelector('[data-shade="2"]')?.getAttribute('fill')).toBe('var(--sky-fill)')
  const hatches = [...container.querySelectorAll('[data-shade-hatch]')]
  expect(hatches).toHaveLength(3)
  expect(hatches.map((node) => node.getAttribute('data-shade-hatch'))).toEqual(['hatch', 'dots', 'cross'])
  expect(container.querySelectorAll('pattern[data-pattern]')).toHaveLength(3)

  const directLabels = [...container.querySelectorAll('[data-shade-label]')].map((node) => node.textContent)
  expect(directLabels.filter((label) => label === 'α/2')).toHaveLength(2)
  expect(directLabels).toContain('β')

  const betaKey = [...container.querySelectorAll('.stats-key.is-shade')].find((node) => node.textContent === 'β')!
  expect(betaKey.getAttribute('data-pattern')).toBe('cross')
  expect(betaKey.getAttribute('style')).toContain('--sky-fill')
  expect(betaKey.getAttribute('style')).not.toContain('--sky)')
  expect(container.querySelector('[data-readout="Type II error"]')?.getAttribute('style')).toContain('--sky')
})

function statsCanvas(block: Record<string, unknown>, control = { label: 't', min: 0, max: 2, start: 0, step: 1 }) {
  return activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Stats test',
    control,
    blocks: [{ kind: 'stats', label: 'Figure', ...block }],
  })
}

test('a stats figure keeps hooks stable across an invalid sd=0 state, a valid state and back', async () => {
  const tool = statsCanvas(
    { curves: [{ label: 'Normal', mean: 0, sd: ['t'] }] },
    { label: 'Spread', min: 0, max: 2, start: 0, step: 1 },
  )
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const view = render(<Live tool={tool} />)
  expect(view.container.textContent).toContain('The figure is undefined here')
  const slider = view.container.querySelector('input[type="range"]') as HTMLInputElement
  fireEvent.change(slider, { target: { value: '1' } })
  await waitFor(() => expect(view.container.querySelector('.stats-figure')).toBeTruthy())
  fireEvent.change(slider, { target: { value: '0' } })
  await waitFor(() => expect(view.container.textContent).toContain('The figure is undefined here'))
  fireEvent.change(slider, { target: { value: '2' } })
  await waitFor(() => expect(view.container.querySelector('.stats-figure')).toBeTruthy())
})

test('shades readouts sum the union of same-curve intervals, refuse mixed curves and format percentages consistently', async () => {
  const tool = statsCanvas(
    {
      curves: [
        { label: 'A', mean: 0, sd: 1 },
        { label: 'B', mean: 0, sd: 1 },
      ],
      shade: [
        { curve: 0, from: 0, to: 2, label: 'right' },
        { curve: 0, from: 1, to: 3, label: 'overlap' },
        { curve: 1, from: 0, to: 1, label: 'other curve' },
        { curve: 0, from: 6, to: 7, label: 'tiny' },
      ],
      readouts: [
        { label: 'Union', of: { shades: [0, 1] } },
        { label: 'Mixed curves', of: { shades: [0, 2] } },
        { label: 'Complement', of: { complement: 0 } },
        { label: 'Tiny', of: { shade: 3 } },
      ],
    },
    { label: 't', min: 0, max: 1, start: 0, step: 1 },
  )
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)
  const readout = (label: string) => container.querySelector(`[data-readout="${label}"] dd`)?.textContent
  // Union of [0,2] and [1,3] on N(0,1) is [0,3] ≈ 0.49865, not the overlapping sum 0.81759.
  expect(readout('Union')).toMatch(/%$/)
  expect(readout('Union')).not.toBe('54.78%')
  expect(Number.parseFloat(readout('Union')!)).toBeGreaterThan(49)
  expect(Number.parseFloat(readout('Union')!)).toBeLessThan(50)
  expect(readout('Mixed curves')).toBe('—')
  expect(readout('Complement')).toBe('52.28%')
  expect(readout('Tiny')).toBe('<0.01%')
})

test('percent readouts always show two decimals and keep a finite guard after multiplying', async () => {
  const tool = statsCanvas({
    curves: [{ label: 'A', mean: 0, sd: 1 }],
    shade: [{ curve: 0, from: 0, to: 250, label: 'half' }],
    readouts: [
      { label: 'Half', of: { shade: 0 } },
      { label: 'Overflow', of: { formula: [10000, 10000, '^'] }, format: 'percent' },
    ],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)
  expect(container.querySelector('[data-readout="Half"] dd')?.textContent).toBe('50.00%')
  expect(container.querySelector('[data-readout="Overflow"] dd')?.textContent).toBe('—')
  expect(container.textContent).not.toMatch(/NaN|Infinity/)
})

test('a stats figure clamps extreme auto domains and never emits non-finite SVG path coordinates', async () => {
  const tool = statsCanvas({
    curves: [
      { label: 'Huge mean', mean: [10000, 10000, '*', 10000, '*'], sd: 1 },
      { label: 'Tiny sd', mean: 0, sd: [5e-324] },
    ],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)
  for (const node of container.querySelectorAll('[d]')) {
    expect(node.getAttribute('d')).not.toMatch(/NaN|Infinity/)
  }
})

test('draggable sketch marks are sliders with aria values, stop arrow propagation and mention arrow keys in the caption', async () => {
  const tool = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Moving point',
    control: { label: 't', min: 0, max: 2, start: 1, step: 1 },
    blocks: [{ kind: 'sketch', label: 'A moving dot', marks: [{ kind: 'dot', x: ['t'], y: 100, label: 'Point A' }] }],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const outerKey = vi.fn()
  const change = vi.fn()
  const { container } = render(
    <div onKeyDown={outerKey}>
      <CanvasView tool={tool} identity="sketch" value={1} change={change} />
    </div>,
  )
  const mark = container.querySelector('.move-mark')!
  expect(mark.getAttribute('role')).toBe('slider')
  expect(mark.getAttribute('aria-valuemin')).toBe('0')
  expect(mark.getAttribute('aria-valuemax')).toBe('2')
  expect(mark.getAttribute('aria-valuenow')).toBe('1')
  expect(mark.getAttribute('aria-valuetext')).toBeTruthy()
  fireEvent.keyDown(mark, { key: 'ArrowRight' })
  expect(change).toHaveBeenCalledWith(2)
  expect(outerKey).not.toHaveBeenCalled()
  expect(container.textContent).toContain('arrow keys')
})

test('the old teacher-style Type II fixture keeps explicit clay alpha and gold beta and separates duplicates by pattern', async () => {
  const tool = activity.parse(typeTwo)
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)

  const fills = [...container.querySelectorAll<SVGElement>('[data-shade]')].map((node) => node.getAttribute('fill'))
  expect(fills).toEqual(['var(--clay-fill)', 'var(--clay-fill)', 'var(--ochre-fill)'])
  const hatches = [...container.querySelectorAll('[data-shade-hatch]')].map((node) => node.getAttribute('data-shade-hatch'))
  expect(hatches).toEqual(['hatch', 'dots', 'cross'])

  const betaLabel = container.querySelector('[data-shade-label="2"]')
  expect(betaLabel?.getAttribute('fill')).toBe('var(--ochre)')
  const betaKey = [...container.querySelectorAll('.stats-key.is-shade')].find((node) => node.textContent === 'β')!
  expect(betaKey.getAttribute('style')).toContain('--ochre-fill')
  const readoutStyle = container.querySelector('[data-readout="Type II error"]')?.getAttribute('style') ?? ''
  expect(readoutStyle).toContain('--ochre')
  expect(readoutStyle).not.toContain('--ochre-fill')
  // Direct labels for matching pigments also use the resolved region colour.
  const alphaLabel = container.querySelector('[data-shade-label="0"]')
  expect(alphaLabel?.getAttribute('fill')).toBe('var(--clay)')
})

test('duplicate explicit pigments keep their hue and use distinct patterns while uncoloured shades get distinct auto fills', async () => {
  const duplicate = statsCanvas({
    curves: [{ label: 'A', mean: 0, sd: 1, color: 'violet' }],
    shade: [
      { curve: 0, from: null, to: 0, label: 'left', color: 'clay' },
      { curve: 0, from: 0, to: null, label: 'right', color: 'clay' },
      { curve: 0, from: null, to: null, label: 'all', color: 'gold' },
    ],
  })
  if (duplicate.kind !== 'canvas') throw new Error('expected canvas')
  const first = await draw(duplicate)
  const fills = [...first.container.querySelectorAll<SVGElement>('[data-shade]')].map((n) => n.getAttribute('fill'))
  expect(fills).toEqual(['var(--clay-fill)', 'var(--clay-fill)', 'var(--ochre-fill)'])
  const patterns = [...first.container.querySelectorAll('[data-shade-hatch]')].map((n) => n.getAttribute('data-shade-hatch'))
  expect(patterns).toEqual(['hatch', 'dots', 'cross'])
  expect(new Set(patterns).size).toBe(3)

  const none = statsCanvas({
    curves: [{ label: 'A', mean: 0, sd: 1 }],
    shade: [
      { curve: 0, from: null, to: 0, label: 'left' },
      { curve: 0, from: 0, to: null, label: 'right' },
    ],
  })
  if (none.kind !== 'canvas') throw new Error('expected canvas')
  const second = await draw(none)
  const noneFills = [...second.container.querySelectorAll<SVGElement>('[data-shade]')].map((n) => n.getAttribute('fill'))
  expect(new Set(noneFills).size).toBe(2)
  const nonePatterns = [...second.container.querySelectorAll('[data-shade-hatch]')].map((n) =>
    n.getAttribute('data-shade-hatch'),
  )
  expect(new Set(nonePatterns).size).toBe(2)
})

test('an explicit sky shade keeps its sky token even beside earlier clay regions', async () => {
  const tool = statsCanvas({
    curves: [{ label: 'A', mean: 0, sd: 1 }],
    shade: [
      { curve: 0, from: null, to: -1, label: 'a', color: 'clay' },
      { curve: 0, from: -1, to: 1, label: 'b', color: 'clay' },
      { curve: 0, from: 1, to: null, label: 'c', color: 'sky' },
    ],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)
  const fills = [...container.querySelectorAll<SVGElement>('[data-shade]')].map((n) => n.getAttribute('fill'))
  expect(fills).toEqual(['var(--clay-fill)', 'var(--clay-fill)', 'var(--sky-fill)'])
  const patterns = [...container.querySelectorAll('[data-shade-hatch]')].map((n) => n.getAttribute('data-shade-hatch'))
  expect(new Set(patterns).size).toBe(3)
})

test('direct region labels anchor at the densest point inside a thin tail, stay in the band, and render math', async () => {
  const tool = statsCanvas({
    curves: [{ label: 'Normal', mean: 0, sd: 1, color: 'mint' }],
    x: { label: 'x', min: -4, max: 4 },
    shade: [{ curve: 0, from: 3.5, to: null, label: '$\\beta$', color: 'sky' }],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)
  const label = container.querySelector('[data-shade-label="0"]')!
  expect(label.textContent).toBe('β')
  const x = Number(label.getAttribute('x'))
  const y = Number(label.getAttribute('y'))
  const px = (value: number) => 54 + ((value + 4) / 8) * (466 - 54)
  // The visible part of the tail is [3.5, 4]; its maximum density is at 3.5 and the
  // centred label is clamped so its box stays inside that visible region.
  expect(x).toBeGreaterThanOrEqual(px(3.5))
  expect(x).toBeLessThanOrEqual(px(4))
  expect(x - px(3.5)).toBeLessThanOrEqual(60)
  // Top axis is TOP_LABELED=30, plotH=154 -> axisY=184. A thin tail's label must stay
  // down in the band, not float above it.
  expect(y).toBeGreaterThan(178)
  expect(y).toBeLessThanOrEqual(184)
})

test('long shade labels truncate at the placement width and colliding labels keep a leader fallback', async () => {
  const tool = statsCanvas({
    curves: [{ label: 'Normal', mean: 0, sd: 1, color: 'mint' }],
    x: { label: 'x', min: -4, max: 4 },
    shade: [
      { curve: 0, from: 3.5, to: null, label: 'A very long region label that must truncate inside the tail', color: 'clay' },
      { curve: 0, from: 3.5, to: null, label: 'Another long region label that collides with the first', color: 'gold' },
    ],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)
  const labels = [...container.querySelectorAll('[data-shade-label]')]
  expect(labels).toHaveLength(2)
  for (const label of labels) {
    expect(label.textContent).toMatch(/…$/)
    const widths = [...label.querySelectorAll<SVGElement>('[data-run-width]')].map((run) =>
      Number(run.getAttribute('data-run-width')),
    )
    expect(widths.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(180)
  }
  expect(container.querySelectorAll('.stats-shade-leader').length).toBeGreaterThan(0)
})


test('duplicate pigments at region indices 0/3 and 2/5 never share a pattern and tone', async () => {
  // The contract allows four shades; duplicate indices 0/3 fit a real figure.
  const tool = statsCanvas({
    curves: [{ label: 'A', mean: 0, sd: 1, color: 'mint' }],
    x: { label: 'x', min: -3, max: 3 },
    shade: [
      { curve: 0, from: null, to: -1, label: 'r0', color: 'clay' },
      { curve: 0, from: -1, to: 0, label: 'r1', color: 'sky' },
      { curve: 0, from: 0, to: 1, label: 'r2', color: 'gold' },
      { curve: 0, from: 1, to: null, label: 'r3', color: 'clay' },
    ],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = await draw(tool)
  const region = (index: number) => {
    const fill = container.querySelector(`[data-shade="${index}"]`)!
    const hatch = fill.parentElement!.querySelector('[data-shade-hatch]')!
    return {
      pigment: fill.getAttribute('fill'),
      tone: fill.getAttribute('data-tone'),
      pattern: hatch.getAttribute('data-shade-hatch'),
    }
  }
  const first = region(0)
  const fourth = region(3)
  expect(first.pigment).toBe(fourth.pigment)
  expect(first.pattern).not.toBe(fourth.pattern)
  expect(`${first.pattern}:${first.tone}`).not.toBe(`${fourth.pattern}:${fourth.tone}`)

  // The same rule generalises past index 3: duplicates at 0/3 and 2/5 stay distinct.
  const pigments = ['clay', 'sky', 'gold', 'clay', 'violet', 'gold'] as const
  const six = shadeStyles([...pigments])
  for (const [a, b] of [[0, 3], [2, 5]] as const) {
    expect(six[a]!.pattern, `${a}/${b} pattern`).not.toBe(six[b]!.pattern)
    expect(`${six[a]!.pattern}:${six[a]!.tone}`, `${a}/${b} pattern+tone`).not.toBe(
      `${six[b]!.pattern}:${six[b]!.tone}`,
    )
  }
  for (let i = 0; i < six.length; i++) {
    for (let j = i + 1; j < six.length; j++) {
      if (pigments[i] !== pigments[j]) continue
      expect(`${six[i]!.pattern}:${six[i]!.tone}`, `${i}/${j} duplicate pigment`).not.toBe(
        `${six[j]!.pattern}:${six[j]!.tone}`,
      )
    }
  }
})

test('long shade labels truncate and place using the scaled access size', async () => {
  const tool = statsCanvas({
    curves: [{ label: 'Normal', mean: 0, sd: 1, color: 'mint' }],
    x: { label: 'x', min: -4, max: 4 },
    shade: [
      { curve: 0, from: 3.5, to: null, label: 'A very long region label that must truncate inside the tail', color: 'clay' },
      { curve: 0, from: 3.5, to: null, label: 'Another long region label that collides with the first', color: 'gold' },
    ],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const block = tool.blocks[0]
  if (!block || block.kind !== 'stats') throw new Error('expected stats')
  const viewAt = (scale: number) =>
    render(
      <AccessScaleProvider scale={scale}>
        <Stats block={block} value={tool.control.start} identity="stats-scale" />
      </AccessScaleProvider>,
    )
  const metrics = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-shade-label]')].map((label) => ({
      text: label.textContent ?? '',
      fontSize: label.getAttribute('font-size'),
      styleFontSize: (label as SVGTextElement).style.fontSize,
      x: Number(label.getAttribute('x')),
      y: Number(label.getAttribute('y')),
      width: [...label.querySelectorAll<SVGElement>('[data-run-width]')].reduce(
        (sum, run) => sum + Number(run.getAttribute('data-run-width')),
        0,
      ),
    }))
  const normalView = viewAt(1)
  const normal = metrics(normalView.container)
  normalView.unmount()
  const scaledView = viewAt(1.16)
  const scaled = metrics(scaledView.container)
  expect(scaled).toHaveLength(2)
  for (const label of scaled) {
    expect(label.text).toMatch(/…$/)
    expect(Number(label.fontSize)).toBeCloseTo(10.5 * 1.16, 5)
    expect(label.styleFontSize).toBe(`${10.5 * 1.16}px`)
    expect(label.width).toBeLessThanOrEqual(180 * 1.16)
    expect(label.width).toBeGreaterThan(180)
  }
  expect(scaled[0]!.width).toBeCloseTo(normal[0]!.width * 1.16, 1)
  expect(scaled[1]!.width).toBeCloseTo(normal[1]!.width * 1.16, 1)
  expect(scaled.map((label) => [label.x, label.y])).not.toEqual(normal.map((label) => [label.x, label.y]))
  const titles = [...scaledView.container.querySelectorAll('svg title')].map((node) => node.textContent)
  expect(titles).toContain('A very long region label that must truncate inside the tail')
  expect(titles).toContain('Another long region label that collides with the first')
  expect(scaledView.container.innerHTML).not.toContain('--access-type')
})
