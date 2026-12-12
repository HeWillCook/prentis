// Cover art for Operating Systems. It carries no progress or exercise state.
export function SubjectPrint() {
  return <svg className="subject-print" aria-hidden="true" viewBox="0 0 300 220" fill="none"
    stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round">
    <g strokeWidth=".8">
      <path opacity=".6" strokeDasharray="4 4" d="M150 0v220M51 55v114m198-114v114M20 93l251 123M30 210 282 86M35 102 216 10M82 10l186 91"/>
      <path d="M34 158 136 209M30 163l8-10m94 60 8-10M261 91h18m-18 61h18m-9-66v72m-4-64 8-7m-8 69 8-8M143 9h14m-7-6v12"/>
    </g>
    <g stroke="var(--pen)">
      <path d="m50 141 100-50 100 50v8l-100 50-100-50Z" fill="var(--paint-violet)"/>
      <path d="m50 141 100-50 100 50-100 50Z" fill="var(--paint-mint)"/>
      {Array.from({ length: 13 }, (_, i) => <path key={i} stroke="currentColor" strokeWidth="2"
        d={'M' + (60 + i * 15) + ' ' + (155 + Math.min(i, 12 - i) * 7.5) + 'v9'} />)}
      {[1, -1].map(side => <g key={side} transform={'translate(150 141) scale(' + side + ' 1)'}>
        {[0,1,2,3,4,5,6,7].map(i => <g key={i} transform={'translate(' + i * 8 + ' ' + -i * 4 + ')'}>
          <path d="M-16 5 2 14v5l15 7" strokeWidth="1"/>
          <circle cx="17" cy="26" r="1.8" fill="var(--pen)"/>
        </g>)}
        <ellipse cx="83" cy="0" rx="5" ry="2.6" fill="var(--paint-gold)"/>
      </g>)}
      <path d="m107 141 43-22 43 22-43 22Z" fill="var(--paint-mint)" stroke="var(--paint-paper)"/>
      <path d="m70 101 80-40 80 40v8l-80 40-80-40Z" fill="var(--paint-clay)"/>
      <path d="m70 101 80-40 80 40-80 40Z" fill="var(--paint-gold)"/>
      {Array.from({ length: 12 }, (_, i) => <path key={i} strokeWidth=".75"
        d={'M' + (81 + i * 6) + ' ' + (101 - i * 3) + 'l68 34'} />)}
      <path d="m108 101 42-21 42 21v6l-42 21-42-21Z" fill="var(--paint-paper)"/>
      <path d="m85 60 65-33 65 33v11l-65 33-65-33Z" fill="#7899df"/>
      <path d="m85 60 65-33 65 33-65 33Z" fill="var(--pen)"/>
      <g stroke="var(--paint-paper)">
        <path d="m94 60 56-28 56 28-56 28Z" strokeWidth=".75"/>
        <path d="m121 60 18-10 11 12 11-12 18 10" strokeWidth="4"/>
      </g>
    </g>
  </svg>
}
