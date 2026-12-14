import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const here = new URL(import.meta.url)
const read = (file: string) => readFileSync(new URL('../src/ui/' + file, here), 'utf8')

const stocks = read('paper-stocks.css')
const beat = read('beat.css')
const stats = read('stats.css')

function declarations(block: string): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const match of block.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    vars[match[1]!] = match[2]!.trim()
  }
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

const blueprintBlock = /:root\s*\{([^}]*)\}/.exec(stocks)?.[1] ?? ''
const blueprint = hexVars(blueprintBlock)
const paperBlock = /:root\[data-theme=light\]\s*\{([^}]*)\}/.exec(stocks)?.[1] ?? ''
const paper = hexVars(paperBlock, blueprint)

const themes = { Blueprint: blueprint, Paper: paper }

function rgb(hex: string): [number, number, number] {
  let value = hex.replace('#', '')
  if (value.length === 3) value = value.split('').map((c) => c + c).join('')
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255) as [number, number, number]
}
function linear(channel: number) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map(linear)
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}
function lab(hex: string) {
  const [r, g, b] = rgb(hex).map(linear)
  const x = (r! * 0.4124 + g! * 0.3576 + b! * 0.1805) / 0.95047
  const y = r! * 0.2126 + g! * 0.7152 + b! * 0.0722
  const z = (r! * 0.0193 + g! * 0.1192 + b! * 0.9505) / 1.08883
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}
function deltaE(a: string, b: string) {
  const [l1, a1, b1] = lab(a)
  const [l2, a2, b2] = lab(b)
  return Math.hypot(l1! - l2!, a1! - a2!, b1! - b2!)
}

test('Type II region colours are distinct from each other and the canvas in both themes, including colour-vision spacing', () => {
  for (const [theme, vars] of Object.entries(themes)) {
    expect(vars.canvas, theme).toBeTruthy()
    expect(vars.clay, theme).toBeTruthy()
    expect(vars.sky, theme).toBeTruthy()
    expect(contrast(vars.clay!, vars.canvas!), theme).toBeGreaterThanOrEqual(4.5)
    expect(contrast(vars.sky!, vars.canvas!), theme).toBeGreaterThanOrEqual(4.5)
    // CIE76 ΔE > 40 keeps the two regions apart even when hue is compressed by colour-vision deficiency.
    expect(deltaE(vars.clay!, vars.sky!), theme).toBeGreaterThan(40)
  }
  // Region fills also carry different patterns, direct labels and patterned legend keys.
  expect(stats).toContain('.stats-key.is-shade[data-pattern=hatch] i')
  expect(stats).toContain('.stats-key.is-shade[data-pattern=dots] i')
  expect(stats).toContain('.stats-sheet svg .stats-shade-label')
})

test('every formula term colour has an equally strong underline token in both themes and an obvious hover state', () => {
  for (const [theme, vars] of Object.entries(themes)) {
    for (const bg of ['canvas', 'nav']) {
      expect(vars[bg], `${theme} ${bg}`).toBeTruthy()
    }
    for (const name of ['mint', 'gold', 'clay', 'violet', 'ink']) {
      const token = vars[`underline-${name}`]
      expect(token, `${theme} ${name}`).toBeTruthy()
      expect(contrast(token!, vars.canvas!), `${theme} ${name} on canvas`).toBeGreaterThanOrEqual(6)
      expect(contrast(token!, vars.nav!), `${theme} ${name} on nav`).toBeGreaterThanOrEqual(6)
    }
  }
  const term = /\.eq-math \.eq-term\s*\{([^}]*)\}/.exec(beat)?.[1] ?? ''
  expect(term).toContain('cursor: pointer')
  expect(term).toContain('background-image: linear-gradient(var(--term-line, var(--term)), var(--term-line, var(--term)))')
  expect(term).toContain('background-size: 100% 2.5px')
  expect(term).toContain('background-position: 0 calc(100% - 0.1em)')
  const active = /\.eq-math \.eq-term\.active,\s*\.eq-math \.eq-term:hover\s*\{([^}]*)\}/.exec(beat)?.[1] ?? ''
  expect(active).toContain('background-size: 100% 3.5px')
  expect(active).toContain('background-color')
  for (const name of ['mint', 'gold', 'clay', 'violet', 'ink']) {
    expect(beat).toContain(`.eq-term.pigment-${name} { --term-line: var(--underline-${name}); }`)
  }
})
