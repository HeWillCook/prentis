export type SketchLabelRun = {
  text: string
  /** Subscript or superscript text; rendered with an SVG tspan baseline offset. */
  script?: 'sub' | 'sup'
  /** A base glyph with a combining overline, rendered as a centred text-decoration overline. */
  overline?: boolean
}

const OVERLINE_MARKS = new Set(['\u0304', '\u0305'])
const SCRIPT_MARKS = new Set(['_', '^'])

function codePointLength(char: string): number {
  return char.codePointAt(0)! > 0xffff ? 2 : 1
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
 * Turn a teacher-written sketch label into plain runs, subscript/superscript runs and
 * overline runs. Labels are short plain text, but teachers and the visual check write
 * things like `x̄ = 100`, `X_{n+1}`, `X_(n+1)` and `t_{α/2}`. Parsing them here keeps
 * both halo layers structurally identical while letting SVG place real scripts and a
 * centred bar instead of relying on a font's combining-mark placement.
 */
export function sketchLabelRuns(label: string): SketchLabelRun[] {
  const runs: SketchLabelRun[] = []
  const push = (text: string, extra: Omit<SketchLabelRun, 'text'> = {}) => {
    if (!text) return
    const last = runs[runs.length - 1]
    if (last && last.script === extra.script && last.overline === extra.overline) last.text += text
    else runs.push({ text, ...extra })
  }

  let i = 0
  while (i < label.length) {
    const ch = label[i]!
    if (ch === '\\') {
      const command = /^\\(bar|overline)\{/.exec(label.slice(i))
      if (command) {
        const open = i + command[0].length - 1
        const end = matchingGroupEnd(label, open)
        if (end > 0) {
          const content = label.slice(open + 1, end - 1)
          const inner = sketchLabelRuns(content)
          for (const run of inner) push(run.text, { ...run, overline: true })
          i = end
          continue
        }
      }
    }
    if (SCRIPT_MARKS.has(ch)) {
      const script = ch === '_' ? 'sub' : 'sup'
      const next = i + 1
      if (next >= label.length) {
        push(ch)
        i++
        continue
      }
      const opener = label[next]
      if (opener === '{' || opener === '(') {
        const end = matchingGroupEnd(label, next)
        if (end > 0) {
          const content = label.slice(next + 1, end - 1)
          const inner = sketchLabelRuns(content)
          for (const run of inner) push(run.text, { ...run, script })
          i = end
          continue
        }
      }
      const size = codePointLength(label.slice(next))
      push(label.slice(next, next + size), { script })
      i = next + size
      continue
    }
    const size = codePointLength(label.slice(i))
    const base = label.slice(i, i + size)
    let j = i + size
    let overline = false
    while (j < label.length && OVERLINE_MARKS.has(label[j]!)) {
      overline = true
      j++
    }
    if (overline) {
      push(base, { overline: true })
      i = j
      continue
    }
    // Stop before a script marker or a base glyph that owns a combining overline.
    const next = j < label.length ? codePointLength(label.slice(j)) : 0
    const nextHasOverline =
      j < label.length && j + next < label.length && OVERLINE_MARKS.has(label[j + next]!)
    if (j < label.length && (SCRIPT_MARKS.has(label[j]!) || nextHasOverline || label[j] === '\\')) {
      push(base)
      i = j
      continue
    }
    push(base)
    i = j
  }
  return runs
}

/** Width estimate in sketch units, weighting smaller script runs a bit narrower. */
export function sketchLabelWidth(label: string): number {
  const units = sketchLabelRuns(label).reduce(
    (sum, run) => sum + [...run.text].length * (run.script ? 0.72 : 1),
    0,
  )
  return Math.min(200, Math.max(24, units * 6.8 + 8))
}
