import { render, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { MarkdownText, MathText } from '../src/ui/MathText'
import { ReferenceView } from '../src/ui/ReferenceView'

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

test('MarkdownText renders delimited and Bank bare LaTeX inside list items', () => {
  const view = render(
    <MarkdownText bareMath>
      {'- Use \\(z_{\\alpha/2}\\) when known — otherwise $t$\n1. Then \\bar{x} = \\frac{1}{n}'}
    </MarkdownText>,
  )
  const items = [...view.container.querySelectorAll('.md-list li')]
  expect(items).toHaveLength(2)
  expect(items[0]!.querySelectorAll('.formula')).toHaveLength(2)
  expect(items[1]!.querySelectorAll('.formula').length).toBeGreaterThan(0)
  expect(items[0]!.textContent).toContain('known\u00a0— otherwise')
})

test('ReferenceView typesets bare LaTeX and keeps the bullet list in a legacy reference body', () => {
  const view = render(
    <ReferenceView
      sections={[
        {
          id: 's1',
          heading: 'Critical value',
          body:
            'Use $\\bar{x} \\pm z_{\\alpha/2}\\frac{s}{\\sqrt n}$ for the interval.\n\n' +
            '- z_{\\alpha/2} is the critical value\n' +
            '- \\bar{x} is the sample mean',
        },
      ]}
      notes={[]}
    />,
  )
  const body = view.container.querySelector<HTMLElement>('.reference-section-body')!
  expect(body.querySelectorAll('.formula')).toHaveLength(3)
  expect(body.querySelectorAll('.formula .katex')).toHaveLength(3)
  expect(body.querySelectorAll('.md-list li')).toHaveLength(2)
  expect(body.textContent).toContain('is the critical value')
  expect(body.textContent).toContain('is the sample mean')
  // The visible KaTeX layer has no raw LaTeX commands left.
  const html = [...body.querySelectorAll('.katex-html')].map((node) => node.textContent ?? '').join(' ')
  expect(html).not.toContain('\\')
})

test('ReferenceView typesets bare LaTeX in a section heading and anchored note', () => {
  const view = render(
    <ReferenceView
      sections={[
        {
          id: 's1',
          heading: 'Critical value z_{\\alpha/2}',
          body: 'Use the sample mean.',
        },
      ]}
      notes={[
        {
          id: 'n1',
          target: 's1',
          label: 'Check',
          createdAt: 1,
          text: 'The sample mean \\bar{x} sits under the critical value.',
        },
      ]}
    />,
  )
  const heading = view.container.querySelector<HTMLElement>('.reference-section-head h3')!
  expect(heading.querySelectorAll('.formula .katex')).toHaveLength(1)
  const visibleHeading = [...heading.querySelectorAll('.katex-html')].map((node) => node.textContent ?? '').join(' ')
  expect(visibleHeading).not.toContain('\\')
  const note = view.container.querySelector<HTMLElement>('.module-note-content p')!
  expect(note.querySelectorAll('.formula .katex')).toHaveLength(1)
  expect(note.textContent).toContain('The sample mean')
  expect(note.textContent).toContain('sits under the critical value.')
  const visibleNote = [...note.querySelectorAll('.katex-html')].map((node) => node.textContent ?? '').join(' ')
  expect(visibleNote).not.toContain('\\')
})

test('MathText renders a Bank bare LaTeX symbol or inline expression with bareMath', () => {
  const symbol = render(<MathText bareMath>{'z_{\\alpha/2}'}</MathText>)
  expect(symbol.container.querySelector('.formula')).toBeTruthy()
  symbol.unmount()
  const inline = render(<MathText bareMath>{'critical value z_{\\alpha/2} when known'}</MathText>)
  expect(inline.container.querySelector('.formula')).toBeTruthy()
  expect(inline.container.textContent).toContain('critical value')
  expect(inline.container.textContent).toContain('when known')
  inline.unmount()
  const bar = render(<MathText bareMath>{'\\bar{x}'}</MathText>)
  expect(bar.container.querySelector('.formula')).toBeTruthy()
})

const proseWithBackslashes = [
  'a \\chi-squared test',
  'the \\alpha-based bound',
  "what is \\sigma's unit?",
  '\\Users\\student',
]

test('default MathText and MarkdownText leave prose with backslashes unchanged', () => {
  for (const text of proseWithBackslashes) {
    const inline = render(<MathText>{text}</MathText>)
    expect(inline.container.querySelector('.formula')).toBeNull()
    expect(inline.container.textContent).toBe(text)
    inline.unmount()
    const block = render(<MarkdownText>{text}</MarkdownText>)
    expect(block.container.querySelector('.formula')).toBeNull()
    expect(block.container.textContent).toBe(text)
    block.unmount()
  }
  const indented = render(<MarkdownText>{'    \\Users\\student'}</MarkdownText>)
  expect(indented.container.querySelector('.formula')).toBeNull()
  expect(indented.container.querySelector('pre code')?.textContent).toBe('\\Users\\student')
  indented.unmount()
  const indentedInline = render(<MathText>{'    \\Users\\student'}</MathText>)
  expect(indentedInline.container.querySelector('.formula')).toBeNull()
  indentedInline.unmount()
  const indentedMath = render(<MathText bareMath>{'    \\Users\\student'}</MathText>)
  expect(indentedMath.container.querySelector('.formula')).toBeNull()
})

test('the Bank bareMath opt-in leaves the same prose unchanged', () => {
  for (const text of proseWithBackslashes) {
    const inline = render(<MathText bareMath>{text}</MathText>)
    expect(inline.container.querySelector('.formula')).toBeNull()
    expect(inline.container.textContent).toBe(text)
    inline.unmount()
    const block = render(<MarkdownText bareMath>{text}</MarkdownText>)
    expect(block.container.querySelector('.formula')).toBeNull()
    expect(block.container.textContent).toBe(text)
    block.unmount()
  }
  const indented = render(<MarkdownText bareMath>{'    \\Users\\student'}</MarkdownText>)
  expect(indented.container.querySelector('.formula')).toBeNull()
  expect(indented.container.querySelector('pre code')?.textContent).toBe('\\Users\\student')
})

test('MathText and MarkdownText render brace-only math consistently with the Bank opt-in', () => {
  for (const text of ['X_{n+1}', 'z_{1}']) {
    const inline = render(<MathText bareMath>{text}</MathText>)
    expect(inline.container.querySelector('.formula')).toBeTruthy()
    inline.unmount()
    const block = render(<MarkdownText bareMath>{text}</MarkdownText>)
    expect(block.container.querySelector('.formula')).toBeTruthy()
    block.unmount()
  }
  const plain = render(<MathText>{'X_{n+1}'}</MathText>)
  expect(plain.container.querySelector('.formula')).toBeNull()
  expect(plain.container.textContent).toBe('X_{n+1}')
  plain.unmount()
  const markdown = render(<MarkdownText>{'X_{n+1}'}</MarkdownText>)
  expect(markdown.container.querySelector('.formula')).toBeNull()
  expect(markdown.container.textContent).toBe('X_{n+1}')
})
