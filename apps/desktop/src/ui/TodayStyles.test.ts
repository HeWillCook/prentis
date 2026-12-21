import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8')

function rule(cssText: string, selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(cssText)
  return match?.[1] ?? ''
}

function mediaBlock(cssText: string, query: string) {
  const start = cssText.indexOf(`@media (${query})`)
  if (start < 0) return ''
  const open = cssText.indexOf('{', start)
  let depth = 0
  for (let i = open; i < cssText.length; i++) {
    if (cssText[i] === '{') depth++
    if (cssText[i] === '}') {
      depth--
      if (depth === 0) return cssText.slice(open + 1, i)
    }
  }
  return ''
}

function declaration(block: string, property: string) {
  const match = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`).exec(block)
  return match?.[1]?.trim() ?? ''
}

test('the slim Today bar truncates the lead title with an ellipsis while keeping Other options and Close visible', () => {
  const sheet = css('today.css')
  const name = rule(sheet, '.today-bar-lead .today-lead-name')
  expect(declaration(name, 'min-width')).toBe('0')
  expect(declaration(name, 'overflow')).toBe('hidden')
  expect(declaration(name, 'white-space')).toBe('nowrap')
  expect(declaration(name, 'text-overflow')).toBe('ellipsis')

  const lead = rule(sheet, 'button.today-lead.today-bar-lead.primary')
  expect(declaration(lead, 'flex')).toBe('0 1 auto')
  expect(declaration(lead, 'flex-wrap')).toBe('nowrap')
  expect(declaration(lead, 'min-width')).toBe('0')
  expect(declaration(lead, 'overflow')).toBe('hidden')
  expect(declaration(rule(sheet, '.today-bar-lead [data-time]'), 'flex')).toBe('none')

  // The two controls never shrink away, and the why-now line is the first thing dropped.
  expect(declaration(rule(sheet, '.today-bar-more'), 'flex')).toBe('none')
  expect(declaration(rule(sheet, '.today-bar .today-close'), 'flex')).toBe('none')
  const narrow = mediaBlock(sheet, 'max-width: 640px')
  expect(declaration(rule(narrow, '.today-bar-reason'), 'display')).toBe('none')
})

test('the full Today card fills the desk up to its reading width so the lead stays prominent', () => {
  const sheet = css('today.css')
  const shell = rule(sheet, '.today-shell')
  expect(declaration(shell, 'width')).toBe('100%')
  expect(declaration(shell, 'min-width')).toBe('0')
  const card = rule(sheet, '.today-card')
  expect(declaration(card, 'width')).toBe('min(600px, 100%)')
  const lead = rule(sheet, 'button.today-lead.primary')
  expect(declaration(lead, 'width')).toBe('100%')
  expect(declaration(lead, 'min-height')).toBe('3.4rem')
  expect(declaration(lead, 'font-size')).toBe('1.14rem')
  // Other options stays a quiet disclosure beneath the one primary action.
  expect(declaration(rule(sheet, '.today-more > summary'), 'font-size')).toBe('0.84rem')
})

test('the loading Today bar slot reserves the slim bar’s final height', () => {
  const slot = rule(css('today.css'), '.today-bar-slot')
  expect(slot).not.toBe('')
  expect(declaration(slot, 'height')).toBe('45px')
  expect(declaration(slot, 'flex')).toBe('none')
})
