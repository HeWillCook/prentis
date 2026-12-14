import type { CSSProperties, ReactNode, Ref } from 'react'

type Props = {
  x: number
  y: number
  children: ReactNode
  fill?: string
  halo?: string
  haloWidth?: number
  className?: string
  textAnchor?: 'start' | 'middle' | 'end'
  fontSize?: number | string
  /** Opt in to multiplying a numeric size by the root --access-type; numeric sizes are authoritative otherwise. */
  scaleWithAccessType?: boolean
  fontWeight?: number
  /** Extra attributes for the readable top text only (for tests and data hooks). */
  extra?: Record<string, string | number | boolean | undefined>
  /** Decorative SVG geometry drawn beside each layer (e.g. an explicit overline). */
  decorations?: (layer: 'halo' | 'text') => ReactNode
  /** Ref to the readable top text element, for measuring rendered run geometry. */
  topRef?: Ref<SVGTextElement>
}

// Never rely on paint-order: WKWebView paints a thick SVG stroke over glyph interiors.
// Draw a stroke-only halo underneath (hidden from assistive tech) and clean text on top.
export function HaloText({
  x,
  y,
  children,
  fill = 'var(--ink)',
  halo = 'var(--label-halo, var(--canvas))',
  haloWidth = 4,
  className,
  textAnchor,
  fontSize,
  scaleWithAccessType = false,
  fontWeight,
  extra,
  decorations,
  topRef,
}: Props) {
  const layers = ['halo-layer', className].filter(Boolean).join(' ')
  const top = ['halo-text', className].filter(Boolean).join(' ')
  // The readable fill is a custom property + class rule, never an inline `fill`, so
  // `.snapshot .math-graph text { fill: var(--ink) }` can still force ink in snapshots.
  const fillVar = { '--halo-fill': fill, stroke: 'none' } as CSSProperties
  // Numeric sizes are authoritative rendered pixels unless a caller explicitly opts in to
  // the root --access-type multiplier (FigureLabel already receives scaled sizes).
  const sizeStyle: CSSProperties | undefined =
    typeof fontSize === 'number'
      ? { fontSize: scaleWithAccessType ? `calc(${fontSize}px * var(--access-type, 1))` : `${fontSize}px` }
      : undefined
  return (
    <>
      <text
        x={x}
        y={y}
        className={layers}
        textAnchor={textAnchor}
        fontSize={fontSize}
        fontWeight={fontWeight}
        aria-hidden="true"
        data-halo="true"
        fill="none"
        stroke={halo}
        strokeWidth={haloWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={{ fill: 'none', stroke: halo, pointerEvents: 'none', userSelect: 'none', ...sizeStyle }}
      >
        {children}
      </text>
      {decorations?.('halo')}
      <text
        {...extra}
        ref={topRef}
        x={x}
        y={y}
        className={top}
        textAnchor={textAnchor}
        fontSize={fontSize}
        fontWeight={fontWeight}
        fill={fill}
        stroke="none"
        style={{ ...fillVar, ...sizeStyle }}
      >
        {children}
      </text>
      {decorations?.('text')}
    </>
  )
}
