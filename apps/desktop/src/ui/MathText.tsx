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

// Only React creates DOM. Markdown cannot supply attributes, links, images or raw HTML.
function formulasOf(text: string) {
  const formulas: ReactNode[] = []
  const source = text.replace(/[\uE000\uE001]/g, '').replace(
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
          <Fragment key={i}>{withFormulas(t.text, formulas)}</Fragment>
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
        return <Fragment key={i}>{t.text}</Fragment>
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

export const MathText = memo(function MathText({ children }: { children: string }) {
  if (/^\\(?:frac|sqrt|sum|int|begin|lim|left|delta|pi|alpha|theta|infty)\b/.test(children.trim()) && !children.includes('$'))
    return <Equation source={children} />
  if (!/[\\$*`~#|[\]<>]|\n|^[-+]\s|^\d+\.\s/.test(children)) return <span className="math-copy">{children}</span>
  try {
    const { source, formulas } = formulasOf(children)
    return <span className="math-copy">{inlineTokens(marked.lexer(source, { gfm: true, breaks: true }), formulas)}</span>
  } catch {
    return <span className="math-copy">{children}</span>
  }
})

// Block rendering for bank facts, reference sections and other Markdown bodies. Uses the same
// marked + KaTeX pipeline as MathText, but produces real tables, lists and paragraphs.
export const MarkdownText = memo(function MarkdownText({
  children,
  className,
}: {
  children: string
  className?: string
}) {
  try {
    const { source, formulas } = formulasOf(children)
    return (
      <div className={className ? `math-copy markdown-body ${className}` : 'math-copy markdown-body'}>
        {blockTokens(marked.lexer(source, { gfm: true, breaks: true }), formulas)}
      </div>
    )
  } catch {
    return <div className={className ? `math-copy markdown-body ${className}` : 'math-copy markdown-body'}>{children}</div>
  }
})
