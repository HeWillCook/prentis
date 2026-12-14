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


test('MarkdownText renders inline math in bullets and keeps an em dash with its word', () => {
  const view = render(<MarkdownText>{'- Use $z_{\\alpha/2}$ when σ is known — otherwise $t$'}</MarkdownText>)
  const item = view.container.querySelector('.md-list li')!
  expect(item).toBeTruthy()
  expect(item.querySelectorAll('.formula')).toHaveLength(2)
  expect(item.textContent).toContain('known\u00a0— otherwise')
  expect(item.textContent).not.toContain('known — otherwise')
})

test('MarkdownText renders delimited and bare LaTeX inside list items', () => {
  const view = render(
    <MarkdownText>
      {'- Use \\(z_{\\alpha/2}\\) when known — otherwise $t$\n1. Then \\bar{x} = \\frac{1}{n}'}
    </MarkdownText>,
  )
  const items = [...view.container.querySelectorAll('.md-list li')]
  expect(items).toHaveLength(2)
  expect(items[0]!.querySelectorAll('.formula')).toHaveLength(2)
  expect(items[1]!.querySelectorAll('.formula').length).toBeGreaterThan(0)
  expect(items[0]!.textContent).toContain('known\u00a0— otherwise')
})

test('MathText renders a bare LaTeX symbol or inline expression without delimiters', () => {
  const symbol = render(<MathText>{'z_{\\alpha/2}'}</MathText>)
  expect(symbol.container.querySelector('.formula')).toBeTruthy()
  symbol.unmount()
  const inline = render(<MathText>{'critical value z_{\\alpha/2} when known'}</MathText>)
  expect(inline.container.querySelector('.formula')).toBeTruthy()
  expect(inline.container.textContent).toContain('critical value')
  expect(inline.container.textContent).toContain('when known')
})
