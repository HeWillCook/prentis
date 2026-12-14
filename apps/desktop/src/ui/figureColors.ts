export type FigurePigment = 'mint' | 'gold' | 'clay' | 'violet' | 'ink' | 'sky'
export type FigureTheme = 'blueprint' | 'paper'

// Mirrors the semantic tokens in paper-stocks.css so shade colours can be compared on the
// resolved theme values rather than on their token names.
export const figurePalettes: Record<FigureTheme, Record<FigurePigment, string>> = {
  blueprint: {
    mint: '#82ddbd',
    gold: '#ffcf83',
    clay: '#ffae84',
    violet: '#ccb5ff',
    ink: '#edf3fc',
    sky: '#7cc8ff',
  },
  paper: {
    mint: '#12745b',
    gold: '#895117',
    clay: '#a94719',
    violet: '#6844ad',
    ink: '#122f5e',
    sky: '#0b6e99',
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

export function pigmentColor(color: FigurePigment | undefined, fallback: FigurePigment = 'mint'): string {
  return `var(${CSS_VARIABLE[color ?? fallback]})`
}

export function currentFigureTheme(): FigureTheme {
  if (typeof document === 'undefined') return 'blueprint'
  return document.documentElement?.dataset?.theme === 'light' ? 'paper' : 'blueprint'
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

export function pigmentDeltaE(a: FigurePigment, b: FigurePigment, theme: FigureTheme = currentFigureTheme()): number {
  const [l1, a1, b1] = lab(figurePalettes[theme][a])
  const [l2, a2, b2] = lab(figurePalettes[theme][b])
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2)
}

/**
 * Resolve the effective pigments for one figure's shade regions, in draw order. The first
 * region keeps its requested pigment; a later identical or too-close pigment is replaced by
 * another token that stays visually distinct from every region already assigned.
 */
export function resolveShadePigments(
  requested: (FigurePigment | undefined)[],
  fallbacks: (FigurePigment | undefined)[] = [],
  theme: FigureTheme = currentFigureTheme(),
): FigurePigment[] {
  const resolved: FigurePigment[] = []
  requested.forEach((raw, index) => {
    const base = raw ?? fallbacks[index] ?? 'mint'
    const used = new Set(resolved)
    const distinctFromPrior = (candidate: FigurePigment) =>
      !used.has(candidate) &&
      resolved.every((prior) => pigmentDeltaE(prior, candidate, theme) >= MIN_SHADE_DELTA_E)
    // Keep an explicit pigment the teacher asked for later in the figure (e.g. sky for the
    // beta region) available for that region instead of spending it on an earlier duplicate.
    const reserved = new Set(
      requested.slice(index + 1).filter((candidate): candidate is FigurePigment => candidate !== undefined),
    )
    const fits = (candidate: FigurePigment) =>
      distinctFromPrior(candidate) &&
      !reserved.has(candidate) &&
      [...reserved].every((future) => pigmentDeltaE(future, candidate, theme) >= MIN_SHADE_DELTA_E)
    if (distinctFromPrior(base)) {
      resolved.push(base)
      return
    }
    const substitute = SUBSTITUTES.find(fits)
    if (substitute) {
      resolved.push(substitute)
      return
    }
    // With more regions than comfortably separated tokens, still avoid reusing a fill.
    const pool = SUBSTITUTES.filter((candidate) => !used.has(candidate))
    const choices = pool.length ? pool : SUBSTITUTES
    const best = choices.reduce((a, b) => {
      const score = (candidate: FigurePigment) =>
        resolved.length
          ? Math.min(...resolved.map((prior) => pigmentDeltaE(prior, candidate, theme)))
          : Infinity
      return score(b) > score(a) ? b : a
    })
    resolved.push(best)
  })
  return resolved
}
