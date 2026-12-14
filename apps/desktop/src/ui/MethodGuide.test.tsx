import { render } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import type { Entry } from '../contracts'
import { MethodGuide } from './MethodGuide'

const method = (methodPart: number) =>
  ({
    methodPart,
    walkthrough: {
      title: 'Separate the variables',
      steps: [
        { how: 'Move every y to the left.', why: 'Each side then holds one variable.' },
        { how: 'Integrate both sides.', why: 'Equal differentials integrate to equal functions.' },
      ],
    },
  }) as unknown as Entry

const guide = (part: number, held?: { part: number }) => (
  <MethodGuide method={method(part)} retry={false} busy={false} shareable provider="local" request={vi.fn()} update={vi.fn()} {...(held ? { held } : {})} />
)

test('changing part announces the whole step: title, how and why, in one live region', () => {
  const view = render(guide(0))
  const live = () => view.container.querySelector('[aria-live="polite"]')!
  expect(view.container.querySelectorAll('[aria-live]')).toHaveLength(1)
  view.rerender(guide(1))
  expect(live()).toHaveTextContent('Separate the variables')
  expect(live()).toHaveTextContent('Integrate both sides.')
  expect(live()).toHaveTextContent('Equal differentials integrate to equal functions.')
})

test('a held part announces only that it is hidden, never its answer', () => {
  const steps = method(1)
  ;(steps.walkthrough!.steps[1] as { held?: boolean }).held = true
  const view = render(
    <MethodGuide method={steps} retry={false} busy={false} shareable provider="local" request={vi.fn()} update={vi.fn()} held={{ part: 1 }} />,
  )
  const live = view.container.querySelector('[aria-live="polite"]')!
  expect(live).toHaveTextContent('Hidden')
  expect(live).not.toHaveTextContent('Integrate both sides.')
})
