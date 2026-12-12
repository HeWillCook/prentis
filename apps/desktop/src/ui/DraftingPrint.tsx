// Course-neutral cover art. Nothing in the print implies a subject or a level of progress.
export function DraftingPrint() {
  return (
    <svg
      aria-hidden="true"
      className="subject-print"
      viewBox="0 0 300 210"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g opacity=".55" strokeDasharray="4 4">
        <circle cx="139" cy="105" r="90" />
        <path d="M0 105h300M139 0v210M40 22v165m216-165v165M12 180 260 20" />
      </g>
      <path d="M30 27h20M40 17v20m206 145h20m-10-10v20M84 6h12m-6-6v12" />
      <g stroke="var(--pen)" strokeWidth="2">
        <g transform="rotate(-13 138 108)">
          <rect x="53" y="47" width="171" height="124" rx="6" fill="var(--paint-violet)" />
          <rect x="53" y="40" width="171" height="124" rx="6" fill="var(--paint-lilac)" />
          <path d="M60 42q40-14 78 4 38-18 78-4v113q-45-10-78 5-33-15-78-5Z" fill="var(--paint-paper)" />
          <path d="M138 46v114m4-108v99M63 148q37-7 71 7m12 0q36-14 67-6" strokeWidth="1" />
          <path
            d="M73 56q25-4 51 3M73 64q25-4 51 3M73 72q25-4 39 1M73 136q24-3 51 4M154 128q27-7 51-4M154 136q27-7 51-4"
            strokeWidth="1.6"
          />
          <path d="m81 99 18-9 18 9v20l-18 9-18-9Z" fill="var(--paint-mint)" />
          <path d="m81 99 18 9 18-9m-18 9v20" />
          <path d="M154 53v61h50" strokeWidth="1.5" />
          <path d="M154 103q11-53 25-23t25-18" stroke="var(--pen)" strokeWidth="3" />
          <circle cx="179" cy="80" r="4" fill="var(--paint-clay)" />
        </g>
        <g transform="translate(241 48) rotate(26)">
          <path d="M-8 0h16v117l-8 23-8-23Z" fill="var(--paint-gold)" />
          <path d="M-8 0v-13q0-4 4-4h8q4 0 4 4V0Z" fill="var(--paint-clay)" />
          <path d="M-8 0H8v9H-8Z" fill="var(--paint-paper)" />
          <path d="M-8 117l5-2 6 2 5-2-8 25Z" fill="var(--paint-paper)" />
          <path d="M-3 132h6l-3 8Z" fill="var(--pen)" />
          <path d="M-3 10v105m7-105v105M-8 4H8" strokeWidth="1" />
        </g>
      </g>
    </svg>
  )
}
