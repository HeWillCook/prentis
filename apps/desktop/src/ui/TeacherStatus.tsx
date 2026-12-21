import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'

// Elapsed time only on a long request, so a quick reply shows no counter.
export const showElapsedAfter = 5

// The phase is the only announcement. The counter is visible but never read out.
// `since` is when the request started (Date.now()), so the count survives the bubble being drawn again.
export function TeacherStatusBubble({ stage, since }: { stage: string; since?: number }) {
  const [start] = useState(() => since ?? Date.now())
  const from = since ?? start
  const [seconds, elapsed] = useState(() => Math.max(0, Math.floor((Date.now() - from) / 1000)))
  useEffect(() => {
    const tick = () => elapsed(Math.max(0, Math.floor((Date.now() - from) / 1000)))
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [from])
  return (
    <div className="teacher-bubble teacher-status">
      <span role="status">{stage}…</span>
      {seconds >= showElapsedAfter && <span data-time="" aria-hidden="true">{seconds} s</span>}
    </div>
  )
}

export function TeacherStatus({ stage, since }: { stage: string; since?: number }) {
  return (
    <div className="teacher-turn live-sprite">
      <span className="teacher-sprite alive thinking" aria-hidden="true">
        <Sparkles />
      </span>
      <TeacherStatusBubble stage={stage} since={since} />
    </div>
  )
}
