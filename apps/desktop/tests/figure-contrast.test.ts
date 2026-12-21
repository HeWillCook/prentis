import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import {
  figureFillPalettes,
  figurePalettes,
  resolveShadePigments,
  SHADE_FILL_OPACITY,
  shadeFillOpacity,
  type FigurePigment,
  type FigureTheme,
} from '../src/ui/figureColors'

const here = new URL(import.meta.url)
const read = (file: string) => readFileSync(new URL('../src/ui/' + file, here), 'utf8')

const stocks = read('paper-stocks.css')
const beat = read('beat.css')
const stats = read('stats.css')
const whiteboard = read('whiteboard.css')
const draftingRoom = read('drafting-room.css')
const bankModule = read('bank-module.css')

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
function composite(fg: string, bg: string, opacity: number) {
  const f = rgb(fg)
  const b = rgb(bg)
  const channels = f.map((channel, index) => opacity * channel + (1 - opacity) * b[index]!)
  return '#' + channels.map((channel) => Math.round(channel * 255).toString(16).padStart(2, '0')).join('')
}
function mix(fg: string, bg: string, percent: number) {
  return composite(fg, bg, percent)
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

test('region fills and legend chips keep clay and gold apart on the real canvas at render opacity', () => {
  const baseChip = cssBody(stats, /\.stats-key\.is-shade i\s*\{([^}]*)\}/)
  const chipMix = /color-mix\(in srgb, var\(--swatch\) (\d+)%, transparent\)/.exec(decl(baseChip, 'background'))
  expect(chipMix, 'legend chip base tint').not.toBeNull()
  expect(Number(chipMix![1]) / 100, 'legend chip opacity').toBeCloseTo(SHADE_FILL_OPACITY, 5)
  for (const pattern of ['hatch', 'dots', 'cross']) {
    const body = cssBody(stats, new RegExp(`\\.stats-key\\.is-shade\\[data-pattern=${pattern}\\]\\s+i\\s*\\{([^}]*)\\}`))
    const mixes = [...decl(body, 'background').matchAll(/color-mix\(in srgb, var\(--swatch\) (\d+)%, transparent\)/g)]
    expect(mixes.length, `${pattern} legend chip`).toBeGreaterThan(0)
    expect(Number(mixes.at(-1)![1]) / 100, `${pattern} legend chip base opacity`).toBeCloseTo(SHADE_FILL_OPACITY, 5)
  }
  const pigments: FigurePigment[] = ['mint', 'gold', 'clay', 'violet', 'ink', 'sky']
  const fillVars: Record<FigurePigment, string> = {
    mint: 'mint-fill',
    gold: 'ochre-fill',
    clay: 'clay-fill',
    violet: 'violet-fill',
    ink: 'ink-fill',
    sky: 'sky-fill',
  }
  for (const [theme, vars] of Object.entries(themes)) {
    const fill = Object.fromEntries(pigments.map((name) => [name, vars[fillVars[name]]])) as Record<FigurePigment, string>
    for (const name of pigments) expect(fill[name], `${theme} ${fillVars[name]}`).toMatch(/^#[0-9a-f]{6}$/i)
    const opacities = [SHADE_FILL_OPACITY, shadeFillOpacity(1), shadeFillOpacity(2), Number(chipMix![1]) / 100]
    for (const opacity of opacities) {
      const shown = Object.fromEntries(
        pigments.map((name) => [name, composite(fill[name], vars.canvas!, opacity)]),
      ) as Record<FigurePigment, string>
      expect(deltaE(shown.clay, shown.gold), `${theme} clay/gold fill at ${opacity}`).toBeGreaterThanOrEqual(40)
      for (let i = 0; i < pigments.length; i++) {
        for (let j = i + 1; j < pigments.length; j++) {
          const a = pigments[i]!
          const b = pigments[j]!
          if ((a === 'clay' && b === 'gold') || (a === 'gold' && b === 'clay')) continue
          expect(deltaE(shown[a], shown[b]), `${theme} ${a}/${b} fill at ${opacity}`).toBeGreaterThanOrEqual(30)
        }
      }
    }
  }
})

test('the renderer palettes mirror the resolved theme tokens', () => {
  for (const [themeName, key] of [['Blueprint', 'blueprint'], ['Paper', 'paper']] as const) {
    const vars = themes[themeName]!
    const palette = figurePalettes[key as FigureTheme]
    const fillPalette = figureFillPalettes[key as FigureTheme]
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
    for (const [pigment, cssVar] of [
      ['mint', 'mint-fill'],
      ['gold', 'ochre-fill'],
      ['clay', 'clay-fill'],
      ['violet', 'violet-fill'],
      ['ink', 'ink-fill'],
      ['sky', 'sky-fill'],
    ] as const) {
      expect(vars[cssVar], `${themeName} --${cssVar}`).toMatch(/^#[0-9a-f]{6}$/i)
      expect(fillPalette[pigment as FigurePigment].toLowerCase(), `${themeName} ${pigment} fill`).toBe(vars[cssVar]!.toLowerCase())
    }
  }
  // Paper: dark amber text/line token, distinct brighter fill token.
  expect(themes.Paper!.ochre!.toLowerCase()).not.toBe(themes.Paper!['ochre-fill']!.toLowerCase())
  expect(contrast(themes.Paper!.ochre!, themes.Paper!.canvas!)).toBeGreaterThanOrEqual(6)
  expect(contrast(themes.Paper!.ochre!, themes.Paper!.nav!)).toBeGreaterThanOrEqual(6)
})

test('explicit pigments are never renamed; auto picks are distinct and reserve later explicit colours', () => {
  expect(resolveShadePigments(['clay', 'gold'])).toEqual(['clay', 'gold'])
  expect(resolveShadePigments(['gold', 'clay'])).toEqual(['gold', 'clay'])
  expect(resolveShadePigments(['clay', 'clay'])).toEqual(['clay', 'clay'])
  expect(resolveShadePigments(['clay', 'clay', 'gold'])).toEqual(['clay', 'clay', 'gold'])
  expect(resolveShadePigments(['clay', 'clay', 'sky'])).toEqual(['clay', 'clay', 'sky'])
  expect(resolveShadePigments(['sky'])).toEqual(['sky'])

  // Resolution is pure and deterministic, independent of the mounted document theme.
  const previousTheme = document.documentElement.dataset.theme
  try {
    for (const input of [
      { requested: [undefined, 'violet'] as (FigurePigment | undefined)[] },
      { requested: [undefined, undefined, undefined] as (FigurePigment | undefined)[], fallbacks: ['violet', 'violet', 'clay'] as FigurePigment[] },
      { requested: ['clay', undefined, 'gold', undefined] as (FigurePigment | undefined)[] },
    ]) {
      document.documentElement.dataset.theme = 'dark'
      const blueprint = resolveShadePigments(input.requested, input.fallbacks ?? [])
      document.documentElement.dataset.theme = 'light'
      const paper = resolveShadePigments(input.requested, input.fallbacks ?? [])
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
  } finally {
    if (previousTheme === undefined) delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = previousTheme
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
  // The term stays inline exactly as KaTeX set it; geometric hit-testing gives small symbols
  // a generous target without changing layout or overlapping neighbours.
  expect(decl(term, 'display')).toBe('')
  expect(decl(term, 'min-width')).toBe('')
  const position = decl(term, 'background-position')
  expect(position).toMatch(/^0 calc\(100% - ([\d.]+)em\)$/)
  const bottomOffsetEm = Number(/calc\(100% - ([\d.]+)em\)/.exec(position)?.[1] ?? NaN)
  const padding = decl(term, 'padding').split(/\s+/)
  const bottomPaddingEm = Number((padding[2] ?? '0').replace('em', ''))
  // The 2.5px band (and the 3.5px active band) must sit fully inside the bottom padding even
  // at a conservative 14px term font size, below the glyph box including descenders.
  expect(bottomPaddingEm * 14).toBeGreaterThanOrEqual(bottomOffsetEm * 14 + 3.5)
  const active = cssBody(beat, /\.eq-math \.eq-term\.active,\s*\.eq-math \.eq-term:hover\s*\{([^}]*)\}/)
  expect(decl(active, 'background-size')).toBe('100% 3.5px')
  expect(decl(active, 'background-color')).toBeTruthy()
  for (const name of ['mint', 'gold', 'clay', 'violet', 'ink', 'sky']) {
    expect(beat).toMatch(new RegExp(`\\.eq-term\\.pigment-${name}\\s*\\{\\s*--term-line:\\s*var\\(--underline-${name}\\)\\s*;?\\s*\\}`))
  }
  for (const [theme, vars] of Object.entries(themes)) {
    expect(deltaE(vars['underline-gold']!, vars['underline-clay']!), `${theme} underline gold/clay`).toBeGreaterThanOrEqual(25)
    expect(deltaE(vars['underline-mint']!, vars['underline-sky']!), `${theme} underline mint/sky`).toBeGreaterThanOrEqual(25)
  }
})

test('tinted control text stays legible in both themes', () => {
  const colorMix = (value: string) => {
    const match = /color-mix\(in srgb,\s*var\(--([\w-]+)\)\s+(\d+)%,\s*var\(--([\w-]+)\)\)/.exec(value)
    expect(match, value).not.toBeNull()
    return { fg: match![1]!, percent: Number(match![2]) / 100, bg: match![3]! }
  }
  const tuckHover = cssBody(whiteboard, /\.tile-ctrl\.ctrl-tuck:hover\s*\{([^}]*)\}/)
  const tuckBg = colorMix(decl(tuckHover, 'background'))
  const tuckColor = /^var\(--([\w-]+)\)$/.exec(decl(tuckHover, 'color'))
  expect(tuckColor, 'ctrl-tuck hover color').not.toBeNull()
  const undo = cssBody(whiteboard, /\.tile-undo-chip\s*\{([^}]*)\}/)
  const undoBg = colorMix(decl(undo, 'background'))
  const undoTarget = cssBody(whiteboard, /\.tile-undo-chip button\s*\{([^}]*)\}/)
  const undoColor = /^var\(--([\w-]+)\)$/.exec(decl(undoTarget, 'color'))
  expect(undoColor, 'tile-undo-chip button color').not.toBeNull()
  for (const [theme, vars] of Object.entries(themes)) {
    for (const [label, colorVar, mixSpec] of [
      ['ctrl-tuck hover', tuckColor![1]!, tuckBg],
      ['tile-undo-chip button', undoColor![1]!, undoBg],
    ] as const) {
      expect(vars[colorVar], `${theme} ${label} color`).toBeTruthy()
      expect(vars[mixSpec.bg], `${theme} ${label} background`).toBeTruthy()
      const tinted = mix(vars[colorVar]!, vars[mixSpec.bg]!, mixSpec.percent)
      expect(contrast(vars[colorVar]!, tinted), `${theme} ${label}`).toBeGreaterThanOrEqual(4.5)
    }
  }
})

test('document and PDF accents use a non-error accent token in both themes', () => {
  const documentTile = /\.module-tile\.kind-document\s*\{([^}]*)\}/.exec(whiteboard)?.[1] ?? ''
  expect(/--mod-accent\s*:\s*([^;}]+)/.exec(documentTile)?.[1]?.trim()).toBe('var(--document-accent)')
  expect(documentTile).not.toContain('--clay')
  const pdfSymbol = /&\s*\.file-symbol\.pdf\s*\{([^}]*)\}/.exec(draftingRoom)?.[1] ?? ''
  expect(pdfSymbol).toContain('var(--document-accent)')
  expect(pdfSymbol).not.toContain('--clay')
  for (const [theme, vars] of Object.entries(themes)) {
    expect(vars['document-accent'], `${theme} document accent`).toBeTruthy()
    expect(vars['document-accent'], `${theme} document accent differs from clay`).not.toBe(vars.clay)
    expect(contrast(vars['document-accent']!, vars.canvas!), `${theme} document accent on canvas`).toBeGreaterThanOrEqual(3)
  }
})

test('formula legend cards use normal ink text, a pigment outline and the term-over-definition layout', () => {
  const bank = read('bank-common.css')
  const practice = read('practice.css')
  const formulaCard = cssBody(bankModule, /\.bank-formula-symbol\s*\{([^}]*)\}/)
  expect(decl(formulaCard, 'color')).toBe('var(--ink)')
  expect(decl(formulaCard, 'border')).toContain('var(--term')
  expect(decl(formulaCard, 'flex-direction')).toBe('column')
  const plainCard = cssBody(bank, /\.bank-symbols \.symbol-card\s*\{([^}]*)\}/)
  expect(decl(plainCard, 'color')).toBe('var(--ink)')
  expect(decl(plainCard, 'flex-direction')).toBe('column')
  expect(decl(plainCard, 'border')).toContain('var(--term')
  const detail = cssBody(bank, /\.symbol-meaning small\s*\{([^}]*)\}/)
  expect(decl(detail, 'display')).toBe('block')
  const practiceCard = cssBody(practice, /\.practice-symbols \.symbol-card\s*\{([^}]*)\}/)
  expect(decl(practiceCard, 'color')).toBe('var(--ink)')
  expect(decl(practiceCard, 'flex-direction')).toBe('column')
  expect(decl(practiceCard, 'border')).toContain('var(--term')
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


test('each theme owns a search tint token, not only the Paper override', () => {
  expect(declarations(blueprintBlock)['search-tint']).toContain('sky-fill')
  expect(declarations(paperBlock)['search-tint']).toContain('sky-fill')
})

test('bank search marks are clearly visible in both themes and keep normal ink readable over them', () => {
  const mark = cssBody(bankModule, /\.bank-module mark\s*\{([^}]*)\}/)
  expect(decl(mark, 'color')).toBe('inherit')
  expect(decl(mark, 'background')).toBe('var(--search-tint)')
  expect(decl(mark, 'box-shadow')).toContain('var(--accent)')
  const rawBlueprint = declarations(blueprintBlock)
  const rawPaper = declarations(paperBlock)
  for (const [theme, vars, raw] of [
    ['Blueprint', themes.Blueprint!, rawBlueprint],
    ['Paper', themes.Paper!, { ...rawBlueprint, ...rawPaper }],
  ] as const) {
    const tint = /color-mix\(in srgb,\s*var\(--([\w-]+)\)\s+(\d+)%,\s*transparent\)/.exec(raw['search-tint'] ?? '')
    expect(tint, `${theme} search tint`).not.toBeNull()
    expect(tint![1], `${theme} tint token`).toBe('sky-fill')
    const fill = vars[tint![1]!]
    expect(fill, `${theme} sky-fill`).toBeTruthy()
    const entryBg = mix(vars.canvas!, vars.nav!, 0.94)
    const marked = composite(fill!, entryBg, Number(tint![2]) / 100)
    expect(contrast(vars.ink!, marked), `${theme} search mark`).toBeGreaterThanOrEqual(4.5)
    // The mark must stand apart from the entry background at a glance, not merely tint it.
    const [light, dark] = [luminance(marked), luminance(entryBg)].sort((a, b) => b - a)
    const visibleRatio = (light! + 0.05) / (dark! + 0.05)
    expect(
      visibleRatio >= 1.3 || deltaE(marked, entryBg) >= 10,
      `${theme} search mark visible against entry background (ratio ${visibleRatio.toFixed(2)}, ΔE ${deltaE(marked, entryBg).toFixed(1)})`,
    ).toBe(true)
  }
})
