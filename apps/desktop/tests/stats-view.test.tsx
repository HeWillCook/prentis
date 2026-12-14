import { fireEvent, render, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { expect, test } from 'vitest'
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
  expect(readout('Type I error')).toBe('5%')
  expect(readout('Type II error')).toBe('60.24%')
  expect(readout('Power')).toBe('39.76%')

  const slider = container.querySelector('input[type="range"]') as HTMLInputElement
  fireEvent.change(slider, { target: { value: '103' } })
  await waitFor(() => expect(readout('Type II error')).toBe('14.92%'))
  expect(readout('Power')).toBe('85.08%')
  expect(readout('Type I error')).toBe('5%')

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
  }
  for (const text of readable) {
    expect(text.style.stroke).toBe('none')
    expect(text.getAttribute('stroke')).toBe('none')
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
