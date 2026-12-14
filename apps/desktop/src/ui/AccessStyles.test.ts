import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8')

function rule(cssText: string, selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(cssText)
  return match?.[1] ?? ''
}

test('figure notes keep their ruling on the relative line-height at every text size', () => {
  const note = rule(css('drafting-room.css'), '& .figure-note')
  expect(note).not.toBe('')
  expect(note).toMatch(/font:\s*1\.38rem\/1\.45\s/)
  expect(note).toMatch(/repeating-linear-gradient\(#fff3c8 0 1\.45em, #f3e6c0 1\.45em calc\(1\.45em \+ 1px\)\)/)
  expect(note).not.toMatch(/22px|23px/)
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
