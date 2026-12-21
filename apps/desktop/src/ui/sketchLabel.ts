export type SketchLabelRun = {
  text: string
  /** Subscript or superscript text; rendered with an SVG tspan baseline offset. */
  script?: 'sub' | 'sup'
  /** A base glyph with a combining overline, rendered as explicit overline geometry. */
  overline?: boolean
  /** A bold run (e.g. from \mathbf). */
  bold?: boolean
}

const OVERLINE_MARKS = new Set(['\u0304', '\u0305'])
const SCRIPT_MARKS = new Set(['_', '^'])
const CHAR_WIDTH = 6.8
const SCRIPT_SCALE = 0.72
const OVERLINE_X_HEIGHT = 0.68
const OVERLINE_CAP_HEIGHT = 0.84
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
  cdots: '⋯',
  ldots: '…',
  dots: '…',
  div: '÷',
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
  partial: '∂',
  nabla: '∇',
  sum: '∑',
  prod: '∏',
  in: '∈',
  notin: '∉',
  subset: '⊂',
  subseteq: '⊆',
  cup: '∪',
  cap: '∩',
  forall: '∀',
  exists: '∃',
  empty: '∅',
  mid: '|',
  sqrt: '√',
  percent: '%',
  degree: '°',
}

const ACCENTS: Record<string, string> = {
  hat: '\u0302',
  widehat: '\u0302',
  tilde: '\u0303',
  widetilde: '\u0303',
  vec: '\u20d7',
  dot: '\u0307',
  ddot: '\u0308',
  acute: '\u0301',
  grave: '\u0300',
  check: '\u030c',
}

const TEXT_COMMANDS = new Set(['text', 'textrm', 'mathrm', 'operatorname'])
const BOLD_COMMANDS = new Set(['mathbf', 'textbf', 'boldsymbol'])
const ITALIC_COMMANDS = new Set(['mathit', 'textit'])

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

/**
 * Turn a teacher-written sketch/figure label into plain runs, subscript/superscript runs
 * and overline runs. Labels are short plain text, but teachers and the visual check write
 * things like `x̄ = 100`, `X_{n+1}`, `X_(n+1)`, `t_{α/2}`, `$\beta$`, `$\hat{p}$` and
 * `X_12`. Parsing them here keeps both halo layers structurally identical while letting SVG
 * place real scripts, accents and a centred bar instead of relying on a font's
 * combining-mark or text-decoration placement. Unknown commands and malformed braces
 * degrade to readable text without leaking raw LaTeX syntax.
 */
export type SketchLabelWord = {
  text: string
  runs: SketchLabelRun[]
}

function appendRun(
  list: SketchLabelRun[],
  text: string,
  extra: Omit<SketchLabelRun, 'text'> = {},
) {
  if (!text) return
  const script = extra.script
  const overline = extra.overline === true
  const bold = extra.bold === true
  const last = list[list.length - 1]
  if (last && last.script === script && (last.overline === true) === overline && (last.bold === true) === bold) {
    last.text += text
    return
  }
  const run: SketchLabelRun = { text }
  if (script) run.script = script
  if (overline) run.overline = true
  if (bold) run.bold = true
  list.push(run)
}

function copyRun(run: SketchLabelRun, extra: Omit<SketchLabelRun, 'text'> = {}): Omit<SketchLabelRun, 'text'> {
  return {
    script: extra.script ?? run.script,
    overline: extra.overline ?? run.overline,
    bold: extra.bold ?? run.bold,
  }
}

/** Parse a label once into its rendered runs and its top-level source words. */
function parseSketchLabel(label: string): { runs: SketchLabelRun[]; words: SketchLabelWord[] } {
  const runs: SketchLabelRun[] = []
  const append = appendRun
  const push = (text: string, extra: Omit<SketchLabelRun, 'text'> = {}) => append(runs, text, extra)
  let parsedWords: SketchLabelWord[] = []

  function parse(input: string, splitWords = false): SketchLabelRun[] {
    let innerRuns: SketchLabelRun[] = []
    const fullRuns: SketchLabelRun[] | undefined = splitWords ? [] : undefined
    const words: SketchLabelWord[] | undefined = splitWords ? [] : undefined
    let wordStart = -1
    const add = (text: string, extra: Omit<SketchLabelRun, 'text'> = {}) => {
      append(innerRuns, text, extra)
      if (fullRuns) append(fullRuns, text, extra)
    }
    const addParsed = (parsed: SketchLabelRun[], extra: Omit<SketchLabelRun, 'text'> = {}) => {
      for (const run of parsed) add(run.text, copyRun(run, extra))
    }
    const finishWord = (end: number) => {
      if (!words) return
      if (innerRuns.length > 0) {
        words.push({ text: input.slice(wordStart, end), runs: innerRuns })
        innerRuns = []
      }
      wordStart = -1
    }

    function readArgument(start: number): { content: string; next: number } | undefined {
      let j = start
      while (j < input.length && input[j] === ' ') j++
      if (j >= input.length) return undefined
      const opener = input[j]
      if (opener === '{' || opener === '(') {
        const end = matchingGroupEnd(input, j)
        if (end > 0) return { content: input.slice(j + 1, end - 1), next: end }
        // Malformed/unclosed group: keep its contents readable and drop the opener.
        return { content: input.slice(j + 1), next: input.length }
      }
      const size = codePointLength(input.slice(j))
      return { content: input.slice(j, j + size), next: j + size }
    }

    let i = 0
    while (i < input.length) {
      const ch = input[i]!
      if (splitWords && wordStart < 0 && !/\s/.test(ch)) wordStart = i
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
          addParsed(parse(input.slice(i + opener.length, close)))
          i = close + opener.length
          continue
        }
        add(ch)
        i++
        continue
      }
      if (ch === '\\') {
        const next = input[i + 1]
        if (next === undefined) {
          i++
          continue
        }
        const word = /^\\([a-zA-Z]+)/.exec(input.slice(i))
        if (!word) {
          if (next === '{' || next === '}') {
            i += 2
            continue
          }
          if (/[_^$(),%#&~]/.test(next)) {
            add(next)
            i += 2
            continue
          }
          if (next === '\\') {
            i += 2
            continue
          }
          if (next === ' ') {
            add(' ')
            i += 2
            continue
          }
          // Unknown control symbol: drop the backslash but keep its visible character.
          add(next)
          i += 2
          continue
        }
        const name = word[1]!
        const afterWord = i + word[0].length
        if (name === 'bar' || name === 'overline' || ACCENTS[name]) {
          const arg = readArgument(afterWord)
          if (arg) {
            const parsed = parse(arg.content)
            if (name === 'bar' || name === 'overline') {
              addParsed(parsed, { overline: true })
            } else if (parsed.length) {
              const last = parsed[parsed.length - 1]!
              last.text += ACCENTS[name]!
              addParsed(parsed)
            }
            i = arg.next
            continue
          }
          i = afterWord
          continue
        }
        if (name === 'frac') {
          const first = readArgument(afterWord)
          const second = first ? readArgument(first.next) : undefined
          if (first && second) {
            addParsed(parse(first.content))
            add('/')
            addParsed(parse(second.content))
            i = second.next
            continue
          }
          i = afterWord
          continue
        }
        if (TEXT_COMMANDS.has(name)) {
          const arg = readArgument(afterWord)
          if (arg) {
            addParsed(parse(arg.content))
            i = arg.next
            continue
          }
          i = afterWord
          continue
        }
        if (BOLD_COMMANDS.has(name)) {
          const arg = readArgument(afterWord)
          if (arg) {
            addParsed(parse(arg.content), { bold: true })
            i = arg.next
            continue
          }
          i = afterWord
          continue
        }
        if (ITALIC_COMMANDS.has(name)) {
          const arg = readArgument(afterWord)
          if (arg) {
            addParsed(parse(arg.content))
            i = arg.next
            continue
          }
          i = afterWord
          continue
        }
        if (name === 'left' || name === 'right') {
          i = afterWord
          continue
        }
        const symbol = COMMANDS[name]
        if (symbol) {
          add(symbol)
          i = afterWord
          continue
        }
        // Unknown command: drop the backslash and command word, keeping a braced
        // argument's readable contents or the command word itself.
        let j = afterWord
        while (j < input.length && input[j] === ' ') j++
        if (j < input.length && (input[j] === '{' || input[j] === '(')) {
          const end = matchingGroupEnd(input, j)
          const content = end > 0 ? input.slice(j + 1, end - 1) : input.slice(j + 1)
          const nextIndex = end > 0 ? end : input.length
          addParsed(parse(content))
          i = nextIndex
          continue
        }
        add(name)
        i = afterWord
        continue
      }
      if (ch === '{') {
        const end = matchingGroupEnd(input, i)
        if (end > 0) {
          addParsed(parse(input.slice(i + 1, end - 1)))
          i = end
        } else {
          addParsed(parse(input.slice(i + 1)))
          i = input.length
        }
        continue
      }
      if (ch === '}') {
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
        if (ch === '_' && /[0-9]/.test(input[next]!)) {
          const before = i > 0 ? [...input.slice(0, i)].at(-1) : undefined
          if (before && /\p{L}/u.test(before)) {
            let end = next
            while (end < input.length && /[0-9]/.test(input[end]!)) end++
            add(input.slice(next, end), { script: 'sub' })
            i = end
            continue
          }
        }
        const opener = input[next]
        if (opener === '{' || opener === '(') {
          const end = matchingGroupEnd(input, next)
          if (end > 0) {
            const content = input.slice(next + 1, end - 1)
            addParsed(parse(content), { script })
            i = end
          } else {
            addParsed(parse(input.slice(next + 1)), { script })
            i = input.length
          }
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
      if (splitWords && /\s/.test(ch)) {
        finishWord(i)
        if (fullRuns) append(fullRuns, base)
        i += size
        continue
      }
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
    if (splitWords) {
      finishWord(input.length)
      parsedWords = words ?? []
      return fullRuns ?? []
    }
    return innerRuns
  }

  const parsedRuns = parse(label, true)
  for (const run of parsedRuns) push(run.text, copyRun(run))
  return { runs, words: parsedWords }
}

export function sketchLabelRuns(label: string): SketchLabelRun[] {
  return parseSketchLabel(label).runs
}

function safeFontScale(fontSize: number): number {
  return Number.isFinite(fontSize) && fontSize > 0 ? fontSize / SKETCH_LABEL_FONT_SIZE : 1
}

function runUnits(run: SketchLabelRun): number {
  const count = [...run.text].reduce((sum, char) => sum + (/^\p{M}$/u.test(char) ? 0 : 1), 0)
  return count * (run.script ? SCRIPT_SCALE : 1)
}

/** Width estimate in sketch units, weighted by the rendered font size. */
export function sketchLabelWidth(label: string, fontSize: number = SKETCH_LABEL_FONT_SIZE): number {
  const units = sketchLabelRuns(label).reduce((sum, run) => sum + runUnits(run), 0)
  const scale = safeFontScale(fontSize)
  return Math.min(200, Math.max(24, units * CHAR_WIDTH * scale + 8))
}

export type FittedSketchLabel = {
  runs: SketchLabelRun[]
  truncated: boolean
  width: number
}

/** Vertical advance between wrapped label lines in sketch units at the base font size. */
export const SKETCH_LABEL_LINE_HEIGHT = 16

function runsWidth(runs: SketchLabelRun[], scale: number): number {
  return runs.reduce((sum, run) => sum + runUnits(run) * CHAR_WIDTH * scale, 0)
}

function fitRuns(runs: SketchLabelRun[], width: number, scale: number, maxWidth: number): FittedSketchLabel {
  if (width <= maxWidth) return { runs, truncated: false, width }
  const ellipsisWidth = CHAR_WIDTH * scale
  const budget = Math.max(0, maxWidth - ellipsisWidth)
  const fitted: SketchLabelRun[] = []
  let used = 0
  let done = false
  for (const run of runs) {
    if (done) break
    let text = ''
    for (const char of run.text) {
      const charWidth = /^\p{M}$/u.test(char) ? 0 : CHAR_WIDTH * scale * (run.script ? SCRIPT_SCALE : 1)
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

/** Fit a label into the sheet, truncating long labels with an ellipsis at a run boundary. */
export function fitSketchLabelRuns(
  label: string,
  maxWidth: number = SKETCH_LABEL_MAX_TEXT_WIDTH,
  fontSize: number = SKETCH_LABEL_FONT_SIZE,
): FittedSketchLabel {
  const scale = safeFontScale(fontSize)
  const runs = sketchLabelRuns(label)
  return fitRuns(runs, runsWidth(runs, scale), scale, maxWidth)
}

export type SketchLabelPlan = {
  /** Source text for each rendered line (wrapped lines are split at top-level spaces). */
  lines: string[]
  fitted: FittedSketchLabel[]
  truncated: boolean
  /** Width of the widest rendered line in sketch units. */
  width: number
}

type PreparedWord = SketchLabelWord & { width: number }

export type SketchLabelPlanner = {
  plan: (maxWidth?: number, options?: { wrap?: boolean }) => SketchLabelPlan
}

function lineRuns(words: PreparedWord[]): SketchLabelRun[] {
  const runs: SketchLabelRun[] = []
  words.forEach((word, index) => {
    if (index > 0) appendRun(runs, ' ')
    for (const run of word.runs) appendRun(runs, run.text, run)
  })
  return runs
}

/**
 * Parse a label once and return a planner that can be asked for plans at several widths
 * (e.g. each label-placement candidate) without reparsing the label or its words.
 */
export function prepareSketchLabel(
  label: string,
  fontSize: number = SKETCH_LABEL_FONT_SIZE,
): SketchLabelPlanner {
  const scale = safeFontScale(fontSize)
  const parsed = parseSketchLabel(label)
  const { runs } = parsed
  const width = runsWidth(runs, scale)
  let words: PreparedWord[] | undefined
  const getWords = () =>
    (words ??= parsed.words.map((word) => ({ ...word, width: runsWidth(word.runs, scale) })))
  const cache = new Map<string, SketchLabelPlan>()

  function compute(maxWidth: number, wrap: boolean): SketchLabelPlan {
    if (width <= maxWidth) {
      return { lines: [label], fitted: [{ runs, truncated: false, width }], truncated: false, width }
    }
    if (wrap) {
      const list = getWords()
      if (list.length > 1) {
        const spaceWidth = CHAR_WIDTH * scale
        const sumWords = list.reduce((sum, word) => sum + word.width, 0)
        const twoLineTotal = sumWords + Math.max(0, list.length - 2) * spaceWidth
        const widestWord = list.reduce((max, word) => Math.max(max, word.width), 0)
        // If even two lines cannot hold the content, a third line would be needed: truncate instead.
        if (widestWord <= maxWidth && twoLineTotal <= 2 * maxWidth) {
          let prefix = 0
          let best: { index: number; longer: number; difference: number } | undefined
          for (let index = 1; index < list.length; index++) {
            prefix += list[index - 1]!.width + (index > 1 ? spaceWidth : 0)
            if (prefix > maxWidth) break
            const suffix = twoLineTotal - prefix
            if (suffix > maxWidth) continue
            const longer = Math.max(prefix, suffix)
            const difference = Math.abs(prefix - suffix)
            if (
              !best ||
              longer < best.longer - 1e-9 ||
              (Math.abs(longer - best.longer) <= 1e-9 && difference < best.difference - 1e-9)
            ) {
              best = { index, longer, difference }
            }
          }
          if (best) {
            const first = list.slice(0, best.index)
            const second = list.slice(best.index)
            const firstRuns = lineRuns(first)
            const secondRuns = lineRuns(second)
            const firstWidth = runsWidth(firstRuns, scale)
            const secondWidth = runsWidth(secondRuns, scale)
            if (firstWidth <= maxWidth && secondWidth <= maxWidth) {
              return {
                lines: [first.map((word) => word.text).join(' '), second.map((word) => word.text).join(' ')],
                fitted: [
                  { runs: firstRuns, truncated: false, width: firstWidth },
                  { runs: secondRuns, truncated: false, width: secondWidth },
                ],
                truncated: false,
                width: Math.max(firstWidth, secondWidth),
              }
            }
          }
        }
      }
    }
    const fitted = fitRuns(runs, width, scale, maxWidth)
    return { lines: [label], fitted: [fitted], truncated: fitted.truncated, width: fitted.width }
  }

  return {
    plan(maxWidth = SKETCH_LABEL_MAX_TEXT_WIDTH, options = {}) {
      const wrap = options.wrap === true
      const key = maxWidth + '|' + (wrap ? '1' : '0')
      const cached = cache.get(key)
      if (cached) return cached
      const result = compute(maxWidth, wrap)
      cache.set(key, result)
      return result
    },
  }
}

/**
 * Plan a sketch label for rendering. When `wrap` is enabled, a label that would overflow
 * balances its words over at most two lines (choosing the break that minimises the longer
 * line); if two lines cannot hold it (or a single unbreakable token is too long), fall back
 * to one line truncated with an ellipsis. Standalone captions pass `wrap: false` and use
 * the full sheet room instead.
 */
export function planSketchLabel(
  label: string,
  maxWidth: number = SKETCH_LABEL_MAX_TEXT_WIDTH,
  fontSize: number = SKETCH_LABEL_FONT_SIZE,
  options: { wrap?: boolean } = {},
): SketchLabelPlan {
  return prepareSketchLabel(label, fontSize).plan(maxWidth, options)
}

export type MeasuredRunBox = { x: number; width: number }

export type MeasurableTextElement = {
  textContent?: string | null
  getNumberOfChars?: () => number
  getStartPositionOfChar?: (charNum: number) => { x: number; y: number }
  getEndPositionOfChar?: (charNum: number) => { x: number; y: number }
  getComputedTextLength?: () => number
}

/**
 * Measure each rendered run's horizontal box from the mounted SVG tspans. Returns
 * undefined when the environment cannot measure text (e.g. jsdom), leaving the caller
 * to fall back to the deterministic estimate.
 */
export function measureSketchLabelBoxes(
  elements: ArrayLike<MeasurableTextElement>,
  options: { x: number; textAnchor?: 'start' | 'middle' | 'end' },
): MeasuredRunBox[] | undefined {
  const count = elements.length
  if (!count) return undefined
  const measured: { startX?: number; width: number }[] = []
  for (let index = 0; index < count; index++) {
    const element = elements[index]!
    const textLength = Array.from(element.textContent ?? '').length
    let startX: number | undefined
    let width: number | undefined
    try {
      if (typeof element.getStartPositionOfChar === 'function') {
        const start = element.getStartPositionOfChar(0)
        if (Number.isFinite(start?.x)) startX = start.x
      }
    } catch {
      startX = undefined
    }
    try {
      if (
        typeof element.getStartPositionOfChar === 'function' &&
        typeof element.getEndPositionOfChar === 'function' &&
        textLength > 0
      ) {
        const chars = typeof element.getNumberOfChars === 'function' ? element.getNumberOfChars() : textLength
        if (chars > 0) {
          const start = element.getStartPositionOfChar(0)
          const end = element.getEndPositionOfChar(chars - 1)
          if (Number.isFinite(start?.x) && Number.isFinite(end?.x) && end.x > start.x) {
            startX = start.x
            width = end.x - start.x
          }
        }
      }
    } catch {
      width = undefined
    }
    if (width === undefined) {
      try {
        if (typeof element.getComputedTextLength === 'function') {
          const computed = element.getComputedTextLength()
          if (Number.isFinite(computed) && (textLength === 0 || computed > 0)) width = computed
        }
      } catch {
        width = undefined
      }
    }
    if (width === undefined) return undefined
    measured.push({ startX, width })
  }

  const total = measured.reduce((sum, box) => sum + box.width, 0)
  const anchor = options.textAnchor ?? 'start'
  let cursor = anchor === 'middle' ? options.x - total / 2 : anchor === 'end' ? options.x - total : options.x
  const allPositioned = measured.every((box) => typeof box.startX === 'number')
  if (!allPositioned) {
    // Mixed/environment without char positions: position runs cumulatively from the anchor.
    cursor = anchor === 'middle' ? options.x - total / 2 : anchor === 'end' ? options.x - total : options.x
  }
  const boxes: MeasuredRunBox[] = []
  for (const box of measured) {
    const x = allPositioned ? box.startX! : cursor
    boxes.push({ x, width: box.width })
    cursor = x + box.width
  }
  return boxes
}

export type SketchLabelLayout = {
  runs: (SketchLabelRun & { dy: number; x: number; y: number; width: number })[]
  overlines: { x1: number; x2: number; y: number; fontSize: number }[]
  width: number
}

function isUppercaseBase(run: SketchLabelRun): boolean {
  const letter = [...run.text].find((char) => /\p{L}/u.test(char))
  if (!letter) return false
  return letter !== letter.toLowerCase() && letter === letter.toUpperCase()
}

/**
 * Place runs horizontally and vertically within an SVG <text>. Overlines are explicit
 * geometry (not CSS text-decoration, which WebKit does not place reliably on SVG tspans),
 * centred over their run and above cap height for uppercase bases (`\bar{X}`) or x-height
 * for lowercase ones. Measured run boxes from the mounted SVG are used when available.
 */
export function sketchLabelLayout(
  runs: SketchLabelRun[],
  options: {
    x: number
    y: number
    fontSize?: number
    textAnchor?: 'start' | 'middle' | 'end'
    measured?: (MeasuredRunBox | undefined)[]
  },
): SketchLabelLayout {
  const fontSize = options.fontSize ?? SKETCH_LABEL_FONT_SIZE
  const anchor = options.textAnchor ?? 'start'
  const scale = safeFontScale(fontSize)
  const measured =
    options.measured &&
    options.measured.length === runs.length &&
    options.measured.every(
      (box): box is MeasuredRunBox => !!box && Number.isFinite(box.x) && Number.isFinite(box.width) && box.width >= 0,
    )
      ? options.measured
      : undefined
  const estimatedWidths = runs.map((run) => runUnits(run) * CHAR_WIDTH * scale)
  const total = estimatedWidths.reduce((sum, width) => sum + width, 0)
  let cursor = anchor === 'middle' ? options.x - total / 2 : anchor === 'end' ? options.x - total : options.x
  let baseline = 0
  const placed: SketchLabelLayout['runs'] = []
  const overlines: SketchLabelLayout['overlines'] = []
  let minX = Infinity
  let maxX = -Infinity
  runs.forEach((run, index) => {
    const shift = run.script === 'sub' ? fontSize * 0.25 : run.script === 'sup' ? -fontSize * (4 / 12) : 0
    const dy = shift - baseline
    baseline = shift
    const box = measured ? measured[index] : undefined
    const x = box ? box.x : cursor
    const width = box ? box.width : estimatedWidths[index]!
    const runFontSize = run.script ? fontSize * SCRIPT_SCALE : fontSize
    if (run.overline) {
      const ratio = isUppercaseBase(run) ? OVERLINE_CAP_HEIGHT : OVERLINE_X_HEIGHT
      overlines.push({
        x1: x,
        x2: x + width,
        y: options.y + shift - runFontSize * ratio,
        fontSize: runFontSize,
      })
    }
    placed.push({ ...run, dy, x, y: options.y + shift, width })
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x + width)
    cursor += width
  })
  return { runs: placed, overlines, width: runs.length ? maxX - minX : 0 }
}
