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

function declarations(block: string): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const match of block.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) vars[match[1]!] = match[2]!.trim()
  return vars
}

function resolveVar(vars: Record<string, string>, value: string, depth = 0): string {
  if (depth > 6) return value
  const ref = /^var\(--([\w-]+)\)$/.exec(value.trim())
  if (!ref) return value.trim()
  return resolveVar(vars, vars[ref[1]!] ?? '', depth + 1)
}

function hexVars(block: string, base: Record<string, string> = {}): Record<string, string> {
  const merged = { ...base, ...declarations(block) }
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(merged)) {
    const resolved = resolveVar(merged, value)
    if (/^#[0-9a-fA-F]{3,8}$/.test(resolved)) out[key] = resolved
  }
  return out
}

function luminance(hex: string) {
  const value = hex.length === 4 ? '#' + hex.slice(1).split('').map((c) => c + c).join('') : hex
  const channels = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255)
  const linear = channels.map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

test('line focus uses theme text tokens whose dimmed and active colours stay readable', () => {
  const stocks = css('paper-stocks.css')
  const drafting = css('drafting-room.css')
  const blueprintBlock = /:root\s*\{([^}]*)\}/.exec(stocks)?.[1] ?? ''
  const paperBlock = /:root\[data-theme=light\]\s*\{([^}]*)\}/.exec(stocks)?.[1] ?? ''
  const blueprint = hexVars(blueprintBlock)
  const paper = hexVars(paperBlock, blueprint)
  // The drafting room defines --surface as the key face; cards and the room canvas are the
  // two backgrounds reading text sits on.
  expect(drafting).toMatch(/--surface:\s*var\(--key-face\)/)
  for (const [theme, vars] of Object.entries({ Blueprint: blueprint, Paper: paper })) {
    expect(vars.ink, theme).toBeTruthy()
    expect(vars.muted, theme).toBeTruthy()
    expect(vars.canvas, theme).toBeTruthy()
    expect(vars['key-face'], theme).toBeTruthy()
    for (const background of [vars.canvas!, vars['key-face']!]) {
      // Dimmed text stays readable, and the active line is the stronger contrast.
      expect(contrast(vars.muted!, background), `${theme} muted`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(vars.ink!, background), `${theme} ink`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(vars.ink!, background), `${theme} active line`).toBeGreaterThan(
        contrast(vars.muted!, background),
      )
    }
  }
  const access = css('access.css')
  expect(access).toMatch(/\[data-reading-block\]\[data-reading-dim\]\s*\{[^}]*color:\s*var\(--muted\)/)
  expect(access).toMatch(/::highlight\(reading-line\)\s*\{[^}]*color:\s*var\(--ink\)/)
  expect(access).toMatch(/@media \(forced-colors: active\)/)
})

test('keyboard Tab focus dims the other reading blocks and tints the one that holds focus', () => {
  const access = css('access.css')
  // Tab focus marks the room via data-reading-keyboard; every block that neither holds focus
  // nor the pointer line dims to muted so the visited block stands forward.
  expect(access).toMatch(
    /\.study-room\[data-line-focus='on'\]\[data-reading-keyboard\][\s\S]{0,160}\[data-reading-block\]:not\(:focus\):not\(:focus-within\)[^{]*\{[^}]*color:\s*var\(--muted\)/,
  )
  // The focused block keeps full-strength ink and gains a tint plus the existing focus ring.
  expect(access).toMatch(
    /\[data-reading-keyboard\][^{]*\[data-reading-block\]:focus-within\s*\{[^}]*background:\s*color-mix\(in srgb,\s*var\(--focus\)/,
  )
})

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

test('forced colours give the desk divider a visible system line and Highlight on focus or drag', () => {
  const board = css('whiteboard.css')
  const forced = mediaBlock(board, 'forced-colors: active')
  expect(forced).not.toBe('')
  expect(rule(forced, '.desk-divider::after')).toMatch(/background:\s*ButtonText/)
  expect(forced).toMatch(/\.desk-divider:hover::after/)
  expect(forced).toMatch(/\.desk-divider:focus-visible::after/)
  expect(forced).toMatch(/\.desk-stage\.rz \.desk-divider[^{]*::after/)
  expect(forced).toMatch(/background:\s*Highlight/)
  // The divider that holds pointer capture stays interactive while a drag is live.
  expect(board).not.toMatch(/\.desk-stage\.rz \.desk-divider[^{}]*\{[^}]*pointer-events:\s*none/)
  expect(rule(board, '.desk-divider')).not.toBe('')
  expect(rule(board, '.desk-divider')).not.toMatch(/pointer-events:\s*none/)
})

test('forced colours keep the active line visible with system colours', () => {
  const forced = mediaBlock(css('access.css'), 'forced-colors: active')
  expect(forced).not.toBe('')
  // Dimming is replaced by inherited system text, but the active line keeps a system cue.
  expect(forced).toMatch(
    /\[data-reading-block\]\[data-reading-dim\]\s*(?:,\s*[^{]+)?\{[^}]*color:\s*inherit/,
  )
  expect(rule(forced, '::highlight(reading-line)')).toMatch(
    /(?:background-color|background):\s*(?:Highlight|Mark)\b/,
  )
  expect(rule(forced, '::highlight(reading-line)')).toMatch(/color:\s*(?:HighlightText|MarkText)\b/)
  const band = rule(forced, '.reading-line-band')
  expect(band).not.toBe('')
  // The fixed band sits above the text, so forced colours must not paint an opaque fill
  // over the active line; a transparent background plus a system-colour ring keeps it visible.
  const bandBackground = /background(?:-color)?\s*:\s*([^;]+)/.exec(band)?.[1]?.trim()
  expect(bandBackground).toBe('transparent')
  expect(band).not.toMatch(/background(?:-color)?\s*:\s*(?:Highlight|Mark)\b/)
  expect(band).toMatch(/(?:outline|border)\s*:\s*[^;]*\b(?:Highlight|Mark)\b/)
})
