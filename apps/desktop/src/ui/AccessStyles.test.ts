import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8')

function rule(cssText: string, selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(cssText)
  return match?.[1] ?? ''
}

test('figure notes keep 23px ruling parity at standard size and scale with the type factor', () => {
  const note = rule(css('drafting-room.css'), '& .figure-note')
  expect(note).not.toBe('')
  const line = /line-height:\s*([^;]+)/.exec(note)?.[1]?.trim()
  expect(line).toBe('calc(23px * var(--access-type, 1))')
  const background = /background:\s*([^;]+)/.exec(note)?.[1]?.trim()
  expect(background).toBe(
    'repeating-linear-gradient(#fff3c8 0 calc(22px * var(--access-type, 1)), #f3e6c0 calc(22px * var(--access-type, 1)) calc(23px * var(--access-type, 1)))',
  )
  const band = 'calc(22px * var(--access-type, 1))'
  const evaluate = (expression: string, factor: number) => {
    const value = expression.slice(5, -1)
    return value
      .split('*')
      .map((term) => term.trim())
      .reduce((product, term) => {
        if (term.endsWith('px')) return product * Number.parseFloat(term)
        if (term === 'var(--access-type, 1)') return product * factor
        throw new Error(`unexpected term: ${term}`)
      }, 1)
  }
  // Standard text size keeps the original 23px line with a 22px band + 1px rule.
  expect(evaluate(line!, 1)).toBe(23)
  expect(evaluate(band, 1)).toBe(22)
  // Larger text scales the line and the ruling together (× 1.16).
  expect(evaluate(line!, 1.16)).toBeCloseTo(26.68, 5)
  expect(evaluate(band, 1.16)).toBeCloseTo(25.52, 5)
  expect(note).not.toMatch(/font:\s*1\.38rem\/1\.45/)
})

test('math graph labels keep 13px parity at standard text size and still scale', () => {
  const sheet = css('studio-drafting.css')
  expect(sheet).toMatch(/\.math-graph text \{ font: calc\(13px \* var\(--access-type, 1\)\) var\(--mono\)/)
})

test('the maximized tile bottom reserve scales with the root text size', () => {
  const wrap = rule(css('whiteboard.css'), '.desk-maximized-wrap')
  expect(wrap).toMatch(/inset:\s*12px 14px 5\.2rem/)
  expect(wrap).not.toContain('78px')
})

test('standard text size keeps the previous 15px root default', () => {
  expect(css('theme.css')).toMatch(/:root \{[\s\S]*--access-type: 1;[\s\S]*font-size: calc\(15px \* var\(--access-type, 1\)\)/)
})
