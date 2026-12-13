import katex from 'katex'

// Commands whose braced argument is text, not math: their letters are never separate symbols.
const TEXTLIKE = new Set(['\\text', '\\operatorname', '\\mathrm', '\\textrm', '\\mbox', '\\textbf', '\\textit', '\\textsf'])

type Token = { start: number; end: number; key: string }

function braceEnd(src: string, open: number): number {
  let depth = 0
  for (let i = open; i < src.length; i++) {
    if (src[i] === '\\') {
      i++
      continue
    }
    if (src[i] === '{') depth++
    else if (src[i] === '}' && --depth === 0) return i + 1
  }
  return -1
}

function tokenize(src: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]!
    if (/\s/.test(ch)) {
      i++
      continue
    }
    let end = i + 1
    if (ch === '\\') {
      const word = /^\\[a-zA-Z]+/.exec(src.slice(i))
      end = word ? i + word[0].length : Math.min(src.length, i + 2)
      if (word && TEXTLIKE.has(word[0])) {
        let j = end
        while (j < src.length && /\s/.test(src[j]!)) j++
        if (src[j] === '{') {
          const close = braceEnd(src, j)
          if (close > 0) end = close
        }
      }
    }
    out.push({ start: i, end, key: src.slice(i, end).replace(/\s+/g, '') })
    i = end
  }
  return out
}

/**
 * Wrap each named term where it stands in the equation as `\htmlData{part=N}{…}`, so the
 * rendered symbol itself can explain what it is. Matching is by whole LaTeX tokens (so `c`
 * never matches inside `\cos`), longest terms first, each token used once. Terms that are not
 * found are reported so they stay reachable another way. Model-written HTML commands, or a
 * marked equation that no longer renders, switch marking off.
 */
export function markEquationParts(latex: string, symbols: string[]): { latex: string; found: boolean[] } {
  const none = { latex, found: symbols.map(() => false) }
  if (/\\html|\\href|\\url|\\includegraphics/.test(latex)) return none
  const tokens = tokenize(latex)
  const used = new Set<number>()
  const ranges: { from: number; to: number; part: number }[] = []
  const found = symbols.map(() => false)
  const order = symbols
    .map((symbol, part) => ({ part, keys: tokenize(symbol).map((t) => t.key) }))
    .filter((s) => s.keys.length > 0)
    .sort((a, b) => b.keys.length - a.keys.length)
  for (const { part, keys } of order) {
    for (let i = 0; i + keys.length <= tokens.length; i++) {
      let hit = true
      for (let k = 0; k < keys.length && hit; k++) hit = !used.has(i + k) && tokens[i + k]!.key === keys[k]
      if (!hit) continue
      for (let k = 0; k < keys.length; k++) used.add(i + k)
      ranges.push({ from: tokens[i]!.start, to: tokens[i + keys.length - 1]!.end, part })
      found[part] = true
      i += keys.length - 1
    }
  }
  if (!ranges.length) return none
  ranges.sort((a, b) => a.from - b.from)
  let out = ''
  let at = 0
  for (const r of ranges) {
    out += latex.slice(at, r.from) + `\\htmlData{part=${r.part}}{${latex.slice(r.from, r.to)}}`
    at = r.to
  }
  out += latex.slice(at)
  try {
    katex.renderToString(out, { trust: trustPartData, strict: 'ignore', throwOnError: true, displayMode: true })
  } catch {
    return none
  }
  return { latex: out, found }
}

/** KaTeX trust: only the app's own part marker, nothing a model could use for links or markup. */
export function trustPartData(context: { command: string; attributes?: Record<string, string> }): boolean {
  return (
    context.command === '\\htmlData' &&
    !!context.attributes &&
    Object.keys(context.attributes).every((k) => k === 'data-part') &&
    /^\d+$/.test(context.attributes['data-part'] ?? '')
  )
}
