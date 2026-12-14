import { readFileSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

vi.mock('../src/ui/Stats', () => ({
  Stats: () => {
    throw new Error('The stats chunk failed to load.')
  },
}))

import { activity } from '../src/contracts'
import { CanvasView } from '../src/ui/CanvasView'

test('a stats figure that fails to load shows its own alert instead of taking down the canvas', async () => {
  const tool = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Stats failure',
    control: { label: 't', min: 0, max: 1, start: 0, step: 1 },
    blocks: [
      {
        kind: 'stats',
        label: 'Normal',
        curves: [{ label: 'N(0,1)', mean: 0, sd: 1 }],
      },
    ],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  render(<CanvasView tool={tool} identity="stats-failure" value={0} change={() => {}} />)
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent("This figure couldn't load.")
  expect(screen.getByLabelText('t')).toBeInTheDocument()
})

test('the stats loading fallback is reserved and styled in an eager stylesheet, not the lazy chunk', () => {
  // Not new URL('../src/ui/x', import.meta.url): vitest rewrites that pair to the test server's URL.
  const here = new URL(import.meta.url)
  const eager = ['studio.css', 'whiteboard.css'].map((name) =>
    readFileSync(new URL('../src/ui/' + name, here), 'utf8'),
  )
  const css = eager.join('\n')
  expect(css).toContain('.stats-loading')
  expect(css).toMatch(/\.stats-loading\s*\{[^}]*min-height/s)
  expect(css).toContain('.canvas-block.stats')
})
