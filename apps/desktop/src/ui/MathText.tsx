import { useEffect, useRef } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'

function Equation({ source }: { source: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current!
    try {
      katex.render(source, el, {
        trust: false,
        strict: 'error',
        maxSize: 10,
        maxExpand: 300,
        throwOnError: true,
      })
    } catch {
      el.textContent = source
    }
  }, [source])
  return <span className="formula" ref={ref} />
}
export function MathText({ children }: { children: string }) {
  return (
    <span className="math-copy">
      {children
        .split(/(\$\$?[^$]{1,1500}\$\$?)/g)
        .map((s, i) => (i % 2 ? <Equation key={i} source={s.replace(/^\$+|\$+$/g, '')} /> : s))}
    </span>
  )
}
