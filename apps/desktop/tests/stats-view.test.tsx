import { fireEvent, render, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { activity, type Canvas } from '../src/contracts'
import { BeatView } from '../src/ui/BeatView'
import { CanvasView } from '../src/ui/CanvasView'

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

  expect(container.querySelector('[data-shade="0"]')?.getAttribute('fill')).toBe('var(--clay)')
  expect(container.querySelector('[data-shade="2"]')?.getAttribute('fill')).toBe('var(--sky)')
  const hatches = [...container.querySelectorAll('[data-shade-hatch]')]
  expect(hatches).toHaveLength(3)
  expect(new Set(hatches.map((node) => node.getAttribute('data-shade-hatch')))).toEqual(new Set(['hatch', 'dots']))
  expect(hatches[0]!.getAttribute('data-shade-hatch')).toBe(hatches[1]!.getAttribute('data-shade-hatch'))
  expect(hatches[2]!.getAttribute('data-shade-hatch')).toBe('dots')
  expect(container.querySelectorAll('pattern[data-pattern]')).toHaveLength(2)

  const directLabels = [...container.querySelectorAll('[data-shade-label]')].map((node) => node.textContent)
  expect(directLabels.filter((label) => label === 'α/2')).toHaveLength(2)
  expect(directLabels).toContain('β')

  const betaKey = [...container.querySelectorAll('.stats-key.is-shade')].find((node) => node.textContent === 'β')!
  expect(betaKey.getAttribute('data-pattern')).toBe('dots')
  expect(betaKey.getAttribute('style')).toContain('--sky')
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
