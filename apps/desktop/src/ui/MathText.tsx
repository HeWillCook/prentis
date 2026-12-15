import { Fragment, memo, useEffect, useRef, type ReactNode } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { marked, type Token } from 'marked'

function Equation({ source, display = false }: { source: string; display?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current!
    try {
      if (source.length > 2400) throw Error()
      katex.render(source, el, {
        trust: false,
        strict: 'ignore',
        maxSize: 10,
        maxExpand: 300,
        throwOnError: true,
        displayMode: display,
      })
    } catch {
      el.textContent = source
    }
  }, [source, display])
  return <span className="formula" ref={ref} />
}

// Keep an em dash with the word before it so it never wraps onto a line by itself. This
// happens only at render time; stored notes keep ordinary spaces.
function glueDashes(text: string) {
  return text.replace(/ —/g, '\u00a0—')
}

// Outside already-delimited math and code, a Bank entry's plain LaTeX such as
// z_{\alpha/2} or \bar{x} should still reach KaTeX. It is opt-in so prose elsewhere is
// never rewritten; wrapping runs in $...$ before the shared math pass.
const protectedMath = /(```[\s\S]*?```|`[^`\n]+`|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$|(?:^|\n)(?: {4}|\t)[^\n]*(?:\n(?: {4}|\t)[^\n]*)*)/g
const argCommands = new Set([
  '\\bar', '\\overline', '\\hat', '\\widehat', '\\tilde', '\\widetilde', '\\vec',
  '\\sqrt', '\\frac', '\\dfrac', '\\tfrac', '\\text', '\\mathrm', '\\operatorname',
  '\\mathbf', '\\mathbb', '\\mathcal', '\\left', '\\right',
])

function balancedEnd(text: string, start: number, open: string, close: string): number {
  let depth = 0
  for (let i = start; i < text.length; i++) {
    const ch = text[i]!
    if (ch === '\\') {
      i++
      continue
    }
    if (ch === open) depth++
    else if (ch === close && --depth === 0) return i + 1
  }
  return text.length
}

// A Windows-style path such as \Users\student is prose, not a chain of LaTeX commands.
// Uppercase Greek commands are genuine TeX even when followed by another command.
function isPathLike(text: string, start: number): boolean {
  const path = /^\\([A-Z][A-Za-z0-9]*)\\/.exec(text.slice(start))
  if (!path) return false
  return !/^\\(?:Delta|Gamma|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega)$/.test('\\' + path[1])
}

function bareMathEnd(text: string, start: number): number {
  let i = start
  let sawMath = false
  while (i < text.length) {
    const ch = text[i]!
    if (ch === '\\') {
      const command = /^\\[a-zA-Z]{2,}/.exec(text.slice(i))
      if (!command) break
      sawMath = true
      i += command[0].length
      if (argCommands.has(command[0])) {
        let j = i
        while (j < text.length && text[j] === ' ') j++
        if (text[j] === '{') i = balancedEnd(text, j, '{', '}')
        else if (j < text.length && /[A-Za-z]/.test(text[j]!)) i = j + 1
      }
      continue
    }
    if (ch === '{') {
      sawMath = true
      i = balancedEnd(text, i, '{', '}')
      continue
    }
    if (ch === '(') {
      const end = balancedEnd(text, i, '(', ')')
      // Parentheses do not protect prose: "alpha (which is a bound)" is not math.
      const inner = text.slice(i + 1, Math.max(i + 1, end - 1))
      if (/\s+[A-Za-z]/.test(inner)) break
      i = end
      continue
    }
    // Possessives, hyphenated prose, exclamation and multiplication marks end a run unless
    // they are inside braces, which the brace branch already skipped whole.
    if (ch === "'" || ch === '!' || ch === '*') break
    if (ch === '-') {
      if (/[A-Za-z]/.test(text[i + 1] ?? '')) break
      i++
      continue
    }
    if (/\s/.test(ch)) break
    if (/[A-Za-z0-9\u0370-\u03ff_^/+\-=<>|]/.test(ch)) {
      if (ch === '_' || ch === '^') sawMath = true
      i++
      continue
    }
    break
  }
  return sawMath ? i : start
}

function wrapPlainMath(text: string): string {
  let out = ''
  let i = 0
  let plainFrom = 0
  while (i < text.length) {
    const ch = text[i]!
    const prev = i > 0 ? text[i - 1]! : ''
    let start = -1
    if (ch === '\\' && !/[A-Za-z0-9_.:\\]/.test(prev)) {
      if (/^\\[a-zA-Z]{2,}/.test(text.slice(i)) && !isPathLike(text, i)) start = i
    } else if (
      /[A-Za-z\u0370-\u03ff]/.test(ch) &&
      (text[i + 1] === '_' || text[i + 1] === '^') &&
      text[i + 2] === '{' &&
      !/[A-Za-z0-9_\\]/.test(prev)
    ) {
      start = i
    }
    if (start < 0) {
      i++
      continue
    }
    const end = bareMathEnd(text, start)
    const after = text[end] ?? ''
    const next = text[end + 1] ?? ''
    // An apostrophe or a hyphen before a letter marks prose ("sigma's", "chi-squared"):
    // leave the whole run as typed rather than turning half a word into math.
    if (end <= start || text.slice(start, end).includes('$') || after === "'" || (after === '-' && /[A-Za-z]/.test(next))) {
      i++
      continue
    }
    out += text.slice(plainFrom, start) + '$' + text.slice(start, end) + '$'
    plainFrom = end
    i = end
  }
  return plainFrom === 0 ? text : out + text.slice(plainFrom)
}

function wrapBareMath(text: string): string {
  if (!text.includes('\\') && !/[_^]\{/.test(text)) return text
  const parts = text.split(protectedMath)
  return parts.map((part, index) => (index % 2 ? part : wrapPlainMath(part))).join('')
}

// Only React creates DOM. Markdown cannot supply attributes, links, images or raw HTML.
function formulasOf(text: string, bareMath = false) {
  const formulas: ReactNode[] = []
  const source = (bareMath ? wrapBareMath(text) : text).replace(/[\uE000\uE001]/g, '').replace(
    /(```[\s\S]*?```|`[^`\n]+`)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g,
    (_, code: string, a: string, b: string, c: string, d: string) => {
      if (code) return code
      const index = formulas.length
      formulas.push(<Equation key={index} source={a || b || c || d} display={!!(a || b)} />)
      return '\uE000' + index + '\uE001'
    },
  )
  return { source, formulas }
}

function withFormulas(text: string, formulas: ReactNode[]) {
  return String(text)
    .split(/\uE000(\d+)\uE001/)
    .map((part, j) => (j % 2 ? formulas[Number(part)] : part))
}

// Use spans so math remains legal in headings, choices, labels and paragraph text.
function inlineTokens(list: Token[], formulas: ReactNode[], depth = 0): ReactNode {
  if (depth > 24) return list.map((t) => t.raw).join('')
  return list.map((t, i) => {
    const children = () => inlineTokens('tokens' in t ? t.tokens ?? [] : [], formulas, depth + 1)
    switch (t.type) {
      case 'space':
        return null
      case 'br':
        // Keep the newline as a text node beside the break so copy and text queries see
        // whitespace between the two lines, while the visual line still breaks.
        return (
          <Fragment key={i}>
            {'\n'}
            <br />
          </Fragment>
        )
      case 'strong':
        return <strong key={i}>{children()}</strong>
      case 'em':
        return <em key={i}>{children()}</em>
      case 'del':
        return <del key={i}>{children()}</del>
      case 'code':
      case 'codespan':
        return <code key={i}>{t.text}</code>
      case 'paragraph':
      case 'heading':
      case 'blockquote':
        return <span key={i} className={'md-' + t.type}>{children()}</span>
      case 'link':
        return <Fragment key={i}>{children()}</Fragment>
      case 'image':
        return t.text
      case 'list':
        return (
          <span key={i} className="md-list" role="list">
            {t.items.map((item: Token, j: number) => (
              <span key={j} role="listitem">
                {t.ordered ? Number(t.start) + j + '. ' : '• '}
                {inlineTokens('tokens' in item ? item.tokens ?? [] : [], formulas, depth + 1)}
              </span>
            ))}
          </span>
        )
      case 'table':
        return (
          <span key={i} className="md-table" role="table">
            {[t.header, ...t.rows].map((row, j) => (
              <span key={j} role="row">
                {row.map((cell: { tokens: Token[] }, n: number) => (
                  <span role={j ? 'cell' : 'columnheader'} key={n}>
                    {inlineTokens(cell.tokens, formulas, depth + 1)}
                  </span>
                ))}
              </span>
            ))}
          </span>
        )
      case 'text':
      case 'escape':
        return 'tokens' in t && t.tokens ? (
          <Fragment key={i}>{children()}</Fragment>
        ) : (
          <Fragment key={i}>{withFormulas(glueDashes(t.text), formulas)}</Fragment>
        )
      default:
        return t.raw
    }
  })
}

function blockTokens(list: Token[], formulas: ReactNode[], depth = 0): ReactNode {
  if (depth > 24) return list.map((t) => t.raw).join('')
  return list.map((t, i) => {
    const inline = () => inlineTokens('tokens' in t ? t.tokens ?? [] : [], formulas, depth + 1)
    switch (t.type) {
      case 'space':
        return null
      case 'hr':
        return <hr key={i} />
      case 'paragraph':
        return <p key={i} className="md-paragraph">{inline()}</p>
      case 'heading':
        return <h4 key={i} className="md-heading">{inline()}</h4>
      case 'blockquote':
        return <blockquote key={i} className="md-blockquote">{blockTokens(t.tokens ?? [], formulas, depth + 1)}</blockquote>
      case 'code':
        return <pre key={i} className="md-code"><code>{t.text}</code></pre>
      case 'list': {
        const items = t.items.map((item: Token, j: number) => (
          <li key={j}>{blockTokens('tokens' in item ? item.tokens ?? [] : [], formulas, depth + 1)}</li>
        ))
        return t.ordered ? (
          <ol key={i} className="md-list" start={Number(t.start) || 1}>{items}</ol>
        ) : (
          <ul key={i} className="md-list">{items}</ul>
        )
      }
      case 'table':
        return (
          <div key={i} className="md-table-scroll">
            <table>
              <thead>
                <tr>
                  {t.header.map((cell: { tokens: Token[] }, n: number) => (
                    <th key={n} scope="col">{inlineTokens(cell.tokens, formulas, depth + 1)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.map((row: { tokens: Token[] }[], j: number) => (
                  <tr key={j}>
                    {row.map((cell: { tokens: Token[] }, n: number) => (
                      <td key={n}>{inlineTokens(cell.tokens, formulas, depth + 1)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      case 'html':
        return <Fragment key={i}>{glueDashes(t.text)}</Fragment>
      case 'text':
      case 'escape':
      case 'br':
      case 'strong':
      case 'em':
      case 'del':
      case 'codespan':
      case 'link':
      case 'image':
      default:
        return <Fragment key={i}>{inlineTokens([t], formulas, depth + 1)}</Fragment>
    }
  })
}

export const MathText = memo(function MathText({
  children,
  bareMath = false,
}: {
  children: string
  // Bank text may contain plain LaTeX without delimiters; prose elsewhere never opts in.
  bareMath?: boolean
}) {
  if (/^\\(?:frac|sqrt|sum|int|begin|lim|left|delta|pi|alpha|theta|infty)\b/.test(children.trim()) && !children.includes('$'))
    return <Equation source={children} />
  if (
    !/[\\$*`~#|[\]<>]|\n|^[-+]\s|^\d+\.\s/.test(children) &&
    !(bareMath && /[_^]\{/.test(children))
  )
    return <span className="math-copy">{glueDashes(children)}</span>
  try {
    const { source, formulas } = formulasOf(children, bareMath)
    return <span className="math-copy">{inlineTokens(marked.lexer(source, { gfm: true, breaks: true }), formulas)}</span>
  } catch {
    return <span className="math-copy">{glueDashes(children)}</span>
  }
})

// Block rendering for bank facts, reference sections and other Markdown bodies. Uses the same
// marked + KaTeX pipeline as MathText, but produces real tables, lists and paragraphs.
export const MarkdownText = memo(function MarkdownText({
  children,
  className,
  bareMath = false,
}: {
  children: string
  className?: string
  // Bank bodies may carry undelimited LaTeX; ordinary Markdown does not opt in.
  bareMath?: boolean
}) {
  try {
    const { source, formulas } = formulasOf(children, bareMath)
    return (
      <div className={className ? `math-copy markdown-body ${className}` : 'math-copy markdown-body'}>
        {blockTokens(marked.lexer(source, { gfm: true, breaks: true }), formulas)}
      </div>
    )
  } catch {
    return <div className={className ? `math-copy markdown-body ${className}` : 'math-copy markdown-body'}>{glueDashes(children)}</div>
  }
})
