export type SketchLabelRun = {
  text: string
  /** Subscript or superscript text; rendered with an SVG tspan baseline offset. */
  script?: 'sub' | 'sup'
  /** A base glyph with a combining overline, rendered as explicit overline geometry. */
  overline?: boolean
}

const OVERLINE_MARKS = new Set(['\u0304', '\u0305'])
const SCRIPT_MARKS = new Set(['_', '^'])
const CHAR_WIDTH = 6.8
const SCRIPT_SCALE = 0.72
export const SKETCH_LABEL_FONT_SIZE = 12
/** Maximum estimated text width for one rendered sketch/figure label inside the sheet. */
export const SKETCH_LABEL_MAX_TEXT_WIDTH = 192

const COMMANDS: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  vartheta: 'ϑ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'φ',
  varphi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  cdot: '·',
  times: '×',
  pm: '±',
  mp: '∓',
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  ne: '≠',
  neq: '≠',
  approx: '≈',
  to: '→',
  rightarrow: '→',
  leftarrow: '←',
  infty: '∞',
  sum: '∑',
  prod: '∏',
  sqrt: '√',
  percent: '%',
}

function codePointLength(char: string): number {
  return char.codePointAt(0)! > 0xffff ? 2 : 1
}

function isWordChar(char: string): boolean {
  return /[\p{L}\p{N}\p{M}]/u.test(char)
}

function matchingGroupEnd(input: string, open: number): number {
  const opener = input[open]
  const closer = opener === '{' ? '}' : opener === '(' ? ')' : ''
  if (!closer) return open
  let depth = 0
  for (let i = open; i < input.length; i++) {
    if (input[i] === '\\') {
      i++
      continue
    }
    if (input[i] === opener) depth++
    else if (input[i] === closer && --depth === 0) return i + 1
  }
  return -1
}

function countingGroupEnd(input: string, open: number): number {
  return matchingGroupEnd(input, open)
}

/**
 * Turn a teacher-written sketch/figure label into plain runs, subscript/superscript runs
 * and overline runs. Labels are short plain text, but teachers and the visual check write
 * things like `x̄ = 100`, `X_{n+1}`, `X_(n+1)`, `t_{α/2}` and `$\beta$`. Parsing them here
 * keeps both halo layers structurally identical while letting SVG place real scripts and a
 * centred bar instead of relying on a font's combining-mark or text-decoration placement.
 */
export function sketchLabelRuns(label: string): SketchLabelRun[] {
  const runs: SketchLabelRun[] = []
  const append = (
    list: SketchLabelRun[],
    text: string,
    extra: Omit<SketchLabelRun, 'text'> = {},
  ) => {
    if (!text) return
    const script = extra.script
    const overline = extra.overline === true
    const last = list[list.length - 1]
    if (last && last.script === script && (last.overline === true) === overline) {
      last.text += text
      return
    }
    const run: SketchLabelRun = { text }
    if (script) run.script = script
    if (overline) run.overline = true
    list.push(run)
  }
  const push = (text: string, extra: Omit<SketchLabelRun, 'text'> = {}) => append(runs, text, extra)

  function parse(input: string, math: boolean): SketchLabelRun[] {
    const innerRuns: SketchLabelRun[] = []
    const add = (text: string, extra: Omit<SketchLabelRun, 'text'> = {}) => append(innerRuns, text, extra)

    let i = 0
    while (i < input.length) {
      const ch = input[i]!
      if (ch === '$') {
        const double = input[i + 1] === '$'
        const opener = double ? '$$' : '$'
        let close = i + opener.length
        while (close < input.length) {
          if (input[close] === '\\') {
            close += 2
            continue
          }
          if (input.startsWith(opener, close)) break
          close++
        }
        if (close < input.length) {
          for (const run of parse(input.slice(i + opener.length, close), true)) {
            add(run.text, { script: run.script, overline: run.overline })
          }
          i = close + opener.length
          continue
        }
        add(ch)
        i++
        continue
      }
      if (ch === '\\') {
        const command = /^\\(bar|overline)\{/.exec(input.slice(i))
        if (command) {
          const open = i + command[0].length - 1
          const end = matchingGroupEnd(input, open)
          if (end > 0) {
            const content = input.slice(open + 1, end - 1)
            for (const run of parse(content, math)) {
              add(run.text, { ...run, overline: true })
            }
            i = end
            continue
          }
        }
        const fraction = /^\\frac\{/.exec(input.slice(i))
        if (math && fraction) {
          const firstOpen = i + fraction[0].length - 1
          const firstEnd = countingGroupEnd(input, firstOpen)
          if (firstEnd > 0 && input[firstEnd] === '{') {
            const secondEnd = matchingGroupEnd(input, firstEnd)
            if (secondEnd > 0) {
              for (const run of parse(input.slice(firstOpen + 1, firstEnd - 1), true)) {
                add(run.text, { script: run.script, overline: run.overline })
              }
              add('/')
              for (const run of parse(input.slice(firstEnd + 1, secondEnd - 1), true)) {
                add(run.text, { script: run.script, overline: run.overline })
              }
              i = secondEnd
              continue
            }
          }
        }
        const textCommand = /^\\(?:text|textrm|mathrm)\{/.exec(input.slice(i))
        if (textCommand) {
          const open = i + textCommand[0].length - 1
          const end = matchingGroupEnd(input, open)
          if (end > 0) {
            for (const run of parse(input.slice(open + 1, end - 1), false)) {
              add(run.text, { script: run.script, overline: run.overline })
            }
            i = end
            continue
          }
        }
        const word = /^\\([a-zA-Z]+)/.exec(input.slice(i))
        if (word) {
          if (word[1] === 'left' || word[1] === 'right') {
            i += word[0].length
            continue
          }
          const symbol = COMMANDS[word[1]!]
          if (symbol) {
            add(symbol)
            i += word[0].length
            continue
          }
          add('\\')
          i++
          continue
        }
        const next = input[i + 1]
        if (next !== undefined && /[_^\\{}()$,%#&~]/.test(next)) {
          add(next)
          i += 2
          continue
        }
        add('\\')
        i++
        continue
      }
      if (SCRIPT_MARKS.has(ch)) {
        const script = ch === '_' ? 'sub' : 'sup'
        const next = i + 1
        if (next >= input.length) {
          add(ch)
          i++
          continue
        }
        const opener = input[next]
        if (opener === '{' || opener === '(') {
          const end = matchingGroupEnd(input, next)
          if (end > 0) {
            const content = input.slice(next + 1, end - 1)
            for (const run of parse(content, math)) {
              add(run.text, { ...run, script })
            }
            i = end
            continue
          }
          // Malformed group: leave the marker literal instead of scripting `{` or `(`.
          add(ch)
          i++
          continue
        }
        const size = codePointLength(input.slice(next))
        const single = input.slice(next, next + size)
        const after = next + size
        const afterCode = input.codePointAt(after)
        const continuesWord = afterCode !== undefined && isWordChar(String.fromCodePoint(afterCode))
        if (!continuesWord) {
          add(single, { script })
          i = after
          continue
        }
        add(ch)
        i++
        continue
      }
      const size = codePointLength(input.slice(i))
      const base = input.slice(i, i + size)
      let j = i + size
      let overline = false
      while (j < input.length && OVERLINE_MARKS.has(input[j]!)) {
        overline = true
        j++
      }
      if (overline) {
        add(base, { overline: true })
        i = j
        continue
      }
      // Stop before a script marker or a base glyph that owns a combining overline.
      const nextSize = j < input.length ? codePointLength(input.slice(j)) : 0
      const nextHasOverline =
        j < input.length && j + nextSize < input.length && OVERLINE_MARKS.has(input[j + nextSize]!)
      if (j < input.length && (SCRIPT_MARKS.has(input[j]!) || nextHasOverline || input[j] === '\\' || input[j] === '$')) {
        add(base)
        i = j
        continue
      }
      add(base)
      i = j
    }
    return innerRuns
  }

  for (const run of parse(label, false)) push(run.text, { script: run.script, overline: run.overline })
  return runs
}

function runUnits(run: SketchLabelRun): number {
  const count = [...run.text].reduce((sum, char) => sum + (/^\p{M}$/u.test(char) ? 0 : 1), 0)
  return count * (run.script ? SCRIPT_SCALE : 1)
}

/** Width estimate in sketch units, weighting smaller script runs a bit narrower. */
export function sketchLabelWidth(label: string): number {
  const units = sketchLabelRuns(label).reduce((sum, run) => sum + runUnits(run), 0)
  return Math.min(200, Math.max(24, units * CHAR_WIDTH + 8))
}

export type FittedSketchLabel = {
  runs: SketchLabelRun[]
  truncated: boolean
  width: number
}

/** Fit a label into the sheet, truncating long labels with an ellipsis at a run boundary. */
export function fitSketchLabelRuns(
  label: string,
  maxWidth: number = SKETCH_LABEL_MAX_TEXT_WIDTH,
): FittedSketchLabel {
  const runs = sketchLabelRuns(label)
  const width = runs.reduce((sum, run) => sum + runUnits(run) * CHAR_WIDTH, 0)
  if (width <= maxWidth) return { runs, truncated: false, width }
  const ellipsisWidth = CHAR_WIDTH
  const budget = Math.max(0, maxWidth - ellipsisWidth)
  const fitted: SketchLabelRun[] = []
  let used = 0
  let done = false
  for (const run of runs) {
    if (done) break
    let text = ''
    for (const char of run.text) {
      const charWidth = (/^\p{M}$/u.test(char) ? 0 : CHAR_WIDTH * (run.script ? SCRIPT_SCALE : 1))
      if (used + charWidth > budget) {
        done = true
        break
      }
      text += char
      used += charWidth
    }
    if (text) fitted.push({ ...run, text })
  }
  fitted.push({ text: '…' })
  return { runs: fitted, truncated: true, width: used + ellipsisWidth }
}

export type SketchLabelLayout = {
  runs: (SketchLabelRun & { dy: number; x: number; y: number; width: number })[]
  overlines: { x1: number; x2: number; y: number; fontSize: number }[]
  width: number
}

/**
 * Place runs horizontally and vertically within an SVG <text>. Overlines are explicit
 * geometry (not CSS text-decoration, which WebKit does not place reliably on SVG tspans),
 * centred over their run and just above the x-height.
 */
export function sketchLabelLayout(
  runs: SketchLabelRun[],
  options: { x: number; y: number; fontSize?: number; textAnchor?: 'start' | 'middle' | 'end' },
): SketchLabelLayout {
  const fontSize = options.fontSize ?? SKETCH_LABEL_FONT_SIZE
  const anchor = options.textAnchor ?? 'start'
  const scale = fontSize / SKETCH_LABEL_FONT_SIZE
  const widths = runs.map((run) => runUnits(run) * CHAR_WIDTH * scale)
  const total = widths.reduce((sum, width) => sum + width, 0)
  let cursor = anchor === 'middle' ? options.x - total / 2 : anchor === 'end' ? options.x - total : options.x
  let baseline = 0
  const placed: SketchLabelLayout['runs'] = []
  const overlines: SketchLabelLayout['overlines'] = []
  runs.forEach((run, index) => {
    const shift = run.script === 'sub' ? fontSize * 0.25 : run.script === 'sup' ? -fontSize * (4 / 12) : 0
    const dy = shift - baseline
    baseline = shift
    const width = widths[index]!
    const runFontSize = run.script ? fontSize * SCRIPT_SCALE : fontSize
    if (run.overline) {
      overlines.push({
        x1: cursor,
        x2: cursor + width,
        y: options.y + shift - runFontSize * 0.68,
        fontSize: runFontSize,
      })
    }
    placed.push({ ...run, dy, x: cursor, y: options.y + shift, width })
    cursor += width
  })
  return { runs: placed, overlines, width: total }
}
