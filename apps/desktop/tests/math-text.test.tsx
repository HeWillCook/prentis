import { render, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { MarkdownText, MathText } from '../src/ui/MathText'

test('MathText keeps single newlines as line breaks', () => {
  const view = render(<MathText>{'Step 1\nStep 2\nStep 3'}</MathText>)
  expect(view.container.querySelectorAll('br')).toHaveLength(2)
  const text = view.container.textContent ?? ''
  expect(text).toContain('Step 1')
  expect(text).toContain('Step 2')
  expect(text).toContain('Step 3')
})

test('MarkdownText keeps single newlines as line breaks and still renders GFM tables', () => {
  const view = render(<MarkdownText>{'Step 1\nStep 2\nStep 3'}</MarkdownText>)
  expect(view.container.querySelectorAll('br')).toHaveLength(2)

  const table = render(
    <MarkdownText>{['| A | B |', '| --- | --- |', '| 1 | 2 |'].join('\n')}</MarkdownText>,
  )
  const element = within(table.container).getByRole('table')
  expect(within(element).getByRole('columnheader', { name: 'A' })).toBeVisible()
  expect(within(element).getByRole('cell', { name: '2' })).toBeVisible()
})
