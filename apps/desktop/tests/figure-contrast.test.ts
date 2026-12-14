import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { figurePalettes, resolveShadePigments, type FigurePigment, type FigureTheme } from '../src/ui/figureColors'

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

test('Type II region colours are distinct from each other and the canvas in both themes', () => {
  for (const [theme, vars] of Object.entries(themes)) {
    expect(vars.canvas, theme).toBeTruthy()
    expect(vars.clay, theme).toBeTruthy()
    expect(vars.ochre, theme).toBeTruthy()
    expect(vars.sky, theme).toBeTruthy()
    expect(contrast(vars.clay!, vars.canvas!), theme).toBeGreaterThanOrEqual(4.5)
    expect(contrast(vars.sky!, vars.canvas!), theme).toBeGreaterThanOrEqual(4.5)
    // CIE76 ΔE > 40 keeps the two token values far apart in perceptual colour space.
    expect(deltaE(vars.clay!, vars.sky!), theme).toBeGreaterThan(40)
    expect(deltaE(vars.clay!, vars.ochre!), theme).toBeGreaterThanOrEqual(40)
    for (const name of ['mint', 'ochre', 'clay', 'violet', 'ink', 'sky']) {
      expect(contrast(vars[name]!, vars.canvas!), `${theme} ${name}`).toBeGreaterThanOrEqual(3)
    }
  }
  // Region fills also carry different patterns, direct labels and patterned legend keys.
  for (const pattern of ['hatch', 'dots', 'cross']) {
    expect(stats).toMatch(new RegExp(`\\.stats-key\\.is-shade\\[data-pattern=${pattern}\\]\\s+i`))
  }
  expect(stats).toMatch(/\.stats-sheet\s+svg\s+\.stats-shade-label/)
})

test('the renderer palettes mirror the resolved theme tokens', () => {
  for (const [themeName, key] of [['Blueprint', 'blueprint'], ['Paper', 'paper']] as const) {
    const vars = themes[themeName]!
    const palette = figurePalettes[key as FigureTheme]
    for (const [pigment, cssVar] of [
      ['mint', 'mint'],
      ['gold', 'ochre'],
      ['clay', 'clay'],
      ['violet', 'violet'],
      ['ink', 'ink'],
      ['sky', 'sky'],
    ] as const) {
      expect(palette[pigment as FigurePigment].toLowerCase(), `${themeName} ${pigment}`).toBe(vars[cssVar]!.toLowerCase())
    }
  }
})

test('explicit pigments are never renamed; auto picks are distinct and reserve later explicit colours', () => {
  expect(resolveShadePigments(['clay', 'gold'])).toEqual(['clay', 'gold'])
  expect(resolveShadePigments(['gold', 'clay'])).toEqual(['gold', 'clay'])
  expect(resolveShadePigments(['clay', 'clay'])).toEqual(['clay', 'clay'])
  expect(resolveShadePigments(['clay', 'clay', 'gold'])).toEqual(['clay', 'clay', 'gold'])
  expect(resolveShadePigments(['clay', 'clay', 'sky'])).toEqual(['clay', 'clay', 'sky'])
  expect(resolveShadePigments(['sky'])).toEqual(['sky'])

  // Resolution is pure and deterministic, with identical names regardless of theme.
  for (const input of [
    { requested: [undefined, 'violet'] as (FigurePigment | undefined)[] },
    { requested: [undefined, undefined, undefined] as (FigurePigment | undefined)[], fallbacks: ['violet', 'violet', 'clay'] as FigurePigment[] },
    { requested: ['clay', undefined, 'gold', undefined] as (FigurePigment | undefined)[] },
  ]) {
    const blueprint = resolveShadePigments(input.requested, input.fallbacks ?? [], 'blueprint')
    const paper = resolveShadePigments(input.requested, input.fallbacks ?? [], 'paper')
    expect(paper).toEqual(blueprint)
    if (input.requested.includes('violet')) {
      const index = input.requested.indexOf('violet')
      expect(blueprint[index]).toBe('violet')
      for (let i = 0; i < index; i++) expect(blueprint[i]).not.toBe('violet')
    }
    // Every auto-picked pigment is separated from its neighbours in both palettes.
    for (let i = 0; i < blueprint.length; i++) {
      if (input.requested[i]) continue
      for (let j = 0; j < blueprint.length; j++) {
        if (i === j) continue
        for (const theme of ['blueprint', 'paper'] as const) {
          expect(
            deltaE(figurePalettes[theme][blueprint[i]!], figurePalettes[theme][blueprint[j]!]),
            `${theme} ${blueprint[i]} vs ${blueprint[j]}`,
          ).toBeGreaterThanOrEqual(40)
        }
      }
    }
  }
  const auto = resolveShadePigments([undefined, undefined], ['violet', 'violet'])
  expect(new Set(auto).size).toBe(2)
  for (const theme of ['blueprint', 'paper'] as const) {
    expect(deltaE(figurePalettes[theme][auto[0]!], figurePalettes[theme][auto[1]!])).toBeGreaterThanOrEqual(40)
  }
})

test('every formula term colour has an equally strong underline token in both themes and an obvious hover state', () => {
  for (const [theme, vars] of Object.entries(themes)) {
    for (const bg of ['canvas', 'nav']) {
      expect(vars[bg], `${theme} ${bg}`).toBeTruthy()
    }
    for (const name of ['mint', 'gold', 'clay', 'violet', 'ink', 'sky']) {
      const token = vars[`underline-${name}`]
      expect(token, `${theme} ${name}`).toBeTruthy()
      expect(contrast(token!, vars.canvas!), `${theme} ${name} on canvas`).toBeGreaterThanOrEqual(6)
      expect(contrast(token!, vars.nav!), `${theme} ${name} on nav`).toBeGreaterThanOrEqual(6)
    }
  }
  const term = cssBody(beat, /\.eq-math \.eq-term\s*\{([^}]*)\}/)
  expect(decl(term, 'cursor')).toBe('pointer')
  expect(decl(term, 'background-image')).toContain('linear-gradient(var(--term-line, var(--term)), var(--term-line, var(--term)))')
  expect(decl(term, 'background-size')).toBe('100% 2.5px')
  const position = decl(term, 'background-position')
  expect(position).toMatch(/^0 calc\(100% - ([\d.]+)em\)$/)
  const bottomOffsetEm = Number(/calc\(100% - ([\d.]+)em\)/.exec(position)?.[1] ?? NaN)
  const padding = decl(term, 'padding').split(/\s+/)
  const bottomPaddingEm = Number((padding[2] ?? '0').replace('em', ''))
  // The 2.5px band (and the 3.5px active band) must sit fully inside the bottom padding even
  // at a conservative 14px term font size.
  expect(bottomPaddingEm * 14).toBeGreaterThanOrEqual(bottomOffsetEm * 14 + 3.5)
  const active = cssBody(beat, /\.eq-math \.eq-term\.active,\s*\.eq-math \.eq-term:hover\s*\{([^}]*)\}/)
  expect(decl(active, 'background-size')).toBe('100% 3.5px')
  expect(decl(active, 'background-color')).toBeTruthy()
  for (const name of ['mint', 'gold', 'clay', 'violet', 'ink', 'sky']) {
    expect(beat).toMatch(new RegExp(`\\.eq-term\\.pigment-${name}\\s*\\{\\s*--term-line:\\s*var\\(--underline-${name}\\)\\s*;?\\s*\\}`))
  }
})

function cssBody(css: string, selector: RegExp): Record<string, string> {
  const body = (selector.exec(css)?.[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '')
  const props: Record<string, string> = {}
  for (const match of body.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) props[match[1]!] = match[2]!.trim()
  return props
}

function decl(props: Record<string, string>, name: string): string {
  return props[name] ?? ''
}
