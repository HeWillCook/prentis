export type FigurePigment = 'mint' | 'gold' | 'clay' | 'violet' | 'ink' | 'sky'
export type FigureTheme = 'blueprint' | 'paper'

// Mirrors the semantic tokens in paper-stocks.css so shade colours can be compared on the
// resolved theme values rather than on their token names.
export const figurePalettes: Record<FigureTheme, Record<FigurePigment, string>> = {
  blueprint: {
    mint: '#74d9b4',
    gold: '#ffe066',
    clay: '#ff665c',
    violet: '#ccb5ff',
    ink: '#edf3fc',
    sky: '#4fc8ff',
  },
  paper: {
    mint: '#12745b',
    gold: '#806000',
    clay: '#b3261e',
    violet: '#6844ad',
    ink: '#122f5e',
    sky: '#00708f',
  },
}

const CSS_VARIABLE: Record<FigurePigment, string> = {
  mint: '--mint',
  gold: '--ochre',
  clay: '--clay',
  violet: '--violet',
  ink: '--ink',
  sky: '--sky',
}

// CIE76 ΔE below which two region fills read as the same colour on the same figure.
export const MIN_SHADE_DELTA_E = 40
const SUBSTITUTES: FigurePigment[] = ['sky', 'mint', 'violet', 'clay', 'gold', 'ink']
const THEMES: FigureTheme[] = ['blueprint', 'paper']

export function pigmentColor(color: FigurePigment | undefined, fallback: FigurePigment = 'mint'): string {
  return `var(${CSS_VARIABLE[color ?? fallback]})`
}

function rgb(hex: string): [number, number, number] {
  let value = hex.replace('#', '')
  if (value.length === 3) value = value.split('').map((c) => c + c).join('')
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255) as [number, number, number]
}

function linear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

function lab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(linear)
  const x = (r! * 0.4124 + g! * 0.3576 + b! * 0.1805) / 0.95047
  const y = r! * 0.2126 + g! * 0.7152 + b! * 0.0722
  const z = (r! * 0.0193 + g! * 0.1192 + b! * 0.9505) / 1.08883
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

export function pigmentDeltaE(a: FigurePigment, b: FigurePigment, theme: FigureTheme = 'blueprint'): number {
  const [l1, a1, b1] = lab(figurePalettes[theme][a])
  const [l2, a2, b2] = lab(figurePalettes[theme][b])
  return Math.hypot(l1! - l2!, a1! - a2!, b1! - b2!)
}

/** Smallest separation across both themes; used to resolve colours independently of the DOM theme. */
export function pigmentPairDeltaE(a: FigurePigment, b: FigurePigment): number {
  return Math.min(...THEMES.map((theme) => pigmentDeltaE(a, b, theme)))
}

function distinct(a: FigurePigment, b: FigurePigment): boolean {
  return a !== b && pigmentPairDeltaE(a, b) >= MIN_SHADE_DELTA_E
}

/**
 * Resolve the effective pigments for one figure's shade regions, in draw order.
 *
 * Explicit pigments are never renamed: a teacher's "gold region" stays gold, and duplicate
 * explicit pigments are separated by pattern (and a tone variant) in the renderer. Only
 * regions without an explicit colour are auto-picked, keeping them distinct from every other
 * region and leaving later explicitly requested colours reserved for their own regions.
 * The result depends only on the inputs, never on the displayed theme.
 */
export function resolveShadePigments(
  requested: (FigurePigment | undefined)[],
  fallbacks: (FigurePigment | undefined)[] = [],
  // Retained for callers that used to pass a theme; resolution is now theme-independent.
  _theme?: FigureTheme,
): FigurePigment[] {
  const resolved: FigurePigment[] = []
  requested.forEach((raw, index) => {
    if (raw) {
      resolved.push(raw)
      return
    }
    const laterExplicit = new Set(
      requested.slice(index + 1).filter((candidate): candidate is FigurePigment => candidate !== undefined),
    )
    const base = fallbacks[index] ?? 'mint'
    const fits = (candidate: FigurePigment) =>
      !resolved.includes(candidate) &&
      resolved.every((prior) => distinct(prior, candidate)) &&
      !laterExplicit.has(candidate) &&
      [...laterExplicit].every((future) => distinct(future, candidate))
    if (fits(base)) {
      resolved.push(base)
      return
    }
    const substitute = SUBSTITUTES.find(fits)
    if (substitute) {
      resolved.push(substitute)
      return
    }
    // With more regions than comfortably separated tokens, still avoid reusing a fill and
    // never spend a colour a later region explicitly asks for.
    const pool = SUBSTITUTES.filter((candidate) => !laterExplicit.has(candidate) && !resolved.includes(candidate))
    const choices = pool.length ? pool : SUBSTITUTES.filter((candidate) => !laterExplicit.has(candidate))
    const candidates = choices.length ? choices : SUBSTITUTES
    const best = candidates.reduce((a, b) => {
      const score = (candidate: FigurePigment) =>
        resolved.length
          ? Math.min(...resolved.map((prior) => pigmentPairDeltaE(prior, candidate)))
          : 0
      return score(b) > score(a) ? b : a
    })
    resolved.push(best)
  })
  return resolved
}
