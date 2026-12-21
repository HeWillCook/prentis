import type { Harness } from '../contracts'

// Neutral marks drawn for Prentis, not the providers' logos: their brand terms weren't
// verified for an embedded app (ADR 15). Each pairs with the product name in text, so the
// mark is decoration and color is never the only cue.
export function HarnessMark({ harness, size = 28 }: { harness: Harness; size?: number }) {
  return (
    <svg
      className={'harness-mark harness-mark-' + harness}
      width={size}
      height={size}
      viewBox="0 0 28 28"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="1" y="1" width="26" height="26" rx="8" className="harness-mark-tile" />
      {harness === 'antigravity' ? (
        <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="14" cy="16" rx="8" ry="3.4" />
          <path d="M14 19V7M10 11l4-4 4 4" />
        </g>
      ) : harness === 'claude' ? (
        <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 10l4 4-4 4M13 19h5" />
          <path d="M20 6.5v4M18 8.5h4" strokeWidth="1.6" />
        </g>
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 8c-2 0-2.5 1-2.5 2.5v1.5c0 1-.8 2-2 2 1.2 0 2 1 2 2v1.5C8.5 19 9 20 11 20" />
          <path d="M17 8c2 0 2.5 1 2.5 2.5v1.5c0 1 .8 2 2 2-1.2 0-2 1-2 2v1.5C19.5 19 19 20 17 20" />
          <circle cx="14" cy="14" r="1.3" fill="currentColor" stroke="none" />
        </g>
      )}
    </svg>
  )
}
