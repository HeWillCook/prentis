import type { ReactNode } from 'react'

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
  fontWeight?: number
  /** Extra attributes for the readable top text only (for tests and data hooks). */
  extra?: Record<string, string | number | boolean | undefined>
}

// Never rely on paint-order: WKWebView paints a thick SVG stroke over glyph interiors.
// Draw a stroke-only halo underneath (hidden from assistive tech) and clean text on top.
export function HaloText({
  x,
  y,
  children,
  fill = 'var(--ink)',
  halo = 'var(--canvas)',
  haloWidth = 4,
  className,
  textAnchor,
  fontSize,
  fontWeight,
  extra,
}: Props) {
  return (
    <>
      <text
        x={x}
        y={y}
        className={className}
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
        style={{ fill: 'none', stroke: halo }}
      >
        {children}
      </text>
      <text
        {...extra}
        x={x}
        y={y}
        className={className}
        textAnchor={textAnchor}
        fontSize={fontSize}
        fontWeight={fontWeight}
        fill={fill}
        stroke="none"
        style={{ fill, stroke: 'none' }}
      >
        {children}
      </text>
    </>
  )
}
