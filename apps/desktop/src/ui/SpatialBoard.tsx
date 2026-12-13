import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { ChevronDown, GripHorizontal, History, RotateCcw, Sparkles, X } from 'lucide-react'
import { assemble } from './assembly'
import type { Arrival } from './arrival'

type CardId = 'problem' | 'response' | 'teacher'
type Offset = { dx: number; dy: number }
type Rect = { x: number; y: number; w: number }

const zero: Offset = { dx: 0, dy: 0 }

export function SpatialBoard({
  boardKey,
  boardRef,
  hasIntrinsicFigure,
  problem,
  response,
  responseTitle,
  expanded,
  busy,
  pointing,
  pointKey,
  teacherContent,
  teacherHistory,
  messageCount = 0,
  hasTeacherContent,
  returnStrip,
  arrival,
  arrived,
}: {
  boardKey: string
  boardRef: RefObject<HTMLDivElement | null>
  hasIntrinsicFigure: boolean
  problem: ReactNode
  response?: ReactNode
  responseTitle?: string
  expanded?: boolean
  busy: boolean
  pointing?: boolean
  pointKey?: string | number
  teacherContent?: ReactNode
  teacherHistory?: ReactNode
  messageCount?: number
  hasTeacherContent: boolean
  returnStrip?: ReactNode
  // A finished module on one of the cards, for the teacher sprite to build once.
  arrival?: Arrival
  arrived?: (key: string) => void
}) {
  const [vw, setVw] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1280))
  const [heights, setHeights] = useState<Record<CardId, number>>({ problem: 420, response: 380, teacher: 92 })
  const [offsets, setOffsets] = useState<Record<CardId, Offset>>({ problem: zero, response: zero, teacher: zero })
  const [topCard, setTopCard] = useState<CardId>('problem')
  const [dragging, setDragging] = useState<CardId | 'pan' | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [chatExpanded, setChatExpanded] = useState(false)
  const [pointY, setPointY] = useState<number | null>(null)

  const worldRef = useRef<HTMLDivElement>(null)
  const problemRef = useRef<HTMLDivElement>(null)
  const responseRef = useRef<HTMLDivElement>(null)
  const teacherRef = useRef<HTMLDivElement>(null)
  const historyScrollRef = useRef<HTMLDivElement>(null)
  const dragState = useRef<{
    kind: CardId | 'pan'
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)

  // Reset manual drag offsets and collapse history when switching to a different board/entry.
  useEffect(() => {
    setOffsets({ problem: zero, response: zero, teacher: zero })
    setChatExpanded(false)
  }, [boardKey])

  // Auto-open the teacher bubble whenever a new reply, pointer, or thinking state starts.
  useEffect(() => {
    if (busy || pointing) setCollapsed(false)
  }, [busy, pointing, pointKey])

  // Scroll the expanded past-chat panel to the latest message on open or new messages.
  useEffect(() => {
    if (chatExpanded && historyScrollRef.current) {
      historyScrollRef.current.scrollTop = historyScrollRef.current.scrollHeight
    }
  }, [chatExpanded, messageCount, busy])

  // Track viewport width and card heights so cards never collide when animated.
  useLayoutEffect(() => {
    const vp = boardRef.current
    if (!vp) return
    const updateWidth = () => {
      const next = vp.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280)
      if (next > 0) setVw(next)
    }
    updateWidth()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(updateWidth)
    ro.observe(vp)
    return () => ro.disconnect()
  }, [boardRef])

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const entries: [CardId, HTMLDivElement | null][] = [
      ['problem', problemRef.current],
      ['response', responseRef.current],
      ['teacher', teacherRef.current],
    ]
    const ro = new ResizeObserver(() => {
      setHeights((prev) => {
        const p = problemRef.current?.offsetHeight || prev.problem
        const r = responseRef.current?.offsetHeight || prev.response
        const t = teacherRef.current?.offsetHeight || prev.teacher
        if (p === prev.problem && r === prev.response && t === prev.teacher) return prev
        return { problem: p, response: r, teacher: t }
      })
    })
    for (const [, el] of entries) {
      if (el) ro.observe(el)
    }
    return () => ro.disconnect()
  }, [!!response, hasTeacherContent, collapsed, chatExpanded, busy])

  // Measure the highlighted element inside the Problem Card so the teacher sprite glides right beside it.
  useLayoutEffect(() => {
    if (!pointing || !problemRef.current || !worldRef.current) {
      setPointY(null)
      return
    }
    const target = problemRef.current.querySelector<HTMLElement>('.teacher-point')
    if (!target) {
      setPointY(null)
      return
    }
    const worldTop = worldRef.current.getBoundingClientRect().top
    const targetTop = target.getBoundingClientRect().top
    const relative = Math.round(targetTop - worldTop)
    if (Number.isFinite(relative) && relative >= 0) setPointY(relative)
  }, [pointing, pointKey, heights.problem, vw, offsets.problem.dy])

  const freeMode = vw >= 920

  // The teacher builds the arriving card once. Running the board-change cleanup
  // in useLayoutEffect *before* the arrival effect ensures switching to a newly
  // arrived board cancels any prior build without cutting the new one short.
  const building = useRef<() => void>(undefined)
  useLayoutEffect(
    () => () => {
      building.current?.()
      building.current = undefined
    },
    [boardKey],
  )
  useLayoutEffect(() => {
    if (!arrival) return
    const card = arrival.card === 'problem' ? problemRef.current : responseRef.current
    if (!card) return
    building.current?.()
    const teacher = teacherRef.current
    building.current = assemble(card, {
      content: arrival.card === 'response' ? card.querySelector<HTMLElement>('.spatial-card-body') : undefined,
      home: teacher?.querySelector<HTMLElement>('.teacher-sprite.alive') ?? teacher?.querySelector<HTMLElement>('.teacher-sprite'),
      fly: freeMode,
    })
    arrived?.(arrival.key)
  }, [arrival?.key])
  const hasResponse = !!response
  const teacherOpen = hasTeacherContent && !collapsed
  const pad = 32
  const gap = 26
  const topY = returnStrip ? 72 : 28

  // Compute automatic spatial choreography for all canvas elements.
  const layout: Record<CardId, Rect> = (() => {
    if (hasResponse) {
      if (expanded) {
        const respW = Math.min(940, vw - pad * 2)
        const respX = Math.max(pad, Math.round((vw - respW) / 2))
        const teacherW = Math.min(580, respW)
        const respY = teacherOpen ? topY + heights.teacher + 16 : topY
        const probW = Math.min(720, vw - pad * 2)
        const probX = Math.max(pad, Math.round((vw - probW) / 2))
        return {
          teacher: { x: respX, y: topY, w: teacherW },
          response: { x: respX, y: respY, w: respW },
          problem: { x: probX, y: respY + heights.response + 28, w: probW },
        }
      }
      const colW = Math.min(580, Math.floor((vw - pad * 2 - gap) / 2))
      const startX = Math.max(pad, Math.floor((vw - (colW * 2 + gap)) / 2))
      const rightX = startX + colW + gap
      const respY = teacherOpen ? topY + heights.teacher + 16 : topY
      return {
        problem: { x: startX, y: topY, w: colW },
        teacher: { x: rightX, y: topY, w: colW },
        response: { x: rightX, y: respY, w: colW },
      }
    }
    if (busy) {
      const colW = Math.min(580, Math.floor((vw - pad * 2 - gap) / 2))
      const startX = Math.max(pad, Math.floor((vw - (colW * 2 + gap)) / 2))
      return {
        problem: { x: startX, y: topY, w: colW },
        teacher: { x: startX + colW + gap, y: topY + 10, w: Math.min(480, colW) },
        response: { x: startX + colW + gap, y: topY, w: colW },
      }
    }
    if (teacherOpen) {
      const teacherW = chatExpanded
        ? Math.min(440, Math.max(320, Math.floor(vw * 0.34)))
        : Math.min(350, Math.max(270, Math.floor(vw * 0.28)))
      const maxProb = hasIntrinsicFigure ? 760 : 620
      const probW = Math.min(maxProb, Math.max(460, vw - teacherW - pad * 2 - gap))
      const startX = Math.max(pad, Math.floor((vw - (probW + gap + teacherW)) / 2))
      const teacherY = !chatExpanded && pointing && pointY !== null ? Math.max(topY, pointY - 12) : topY + 8
      return {
        problem: { x: startX, y: topY, w: probW },
        teacher: { x: startX + probW + gap, y: teacherY, w: teacherW },
        response: { x: startX + probW + gap, y: topY, w: teacherW },
      }
    }
    const probW = Math.min(hasIntrinsicFigure ? 920 : 680, vw - pad * 2)
    const startX = Math.max(pad, Math.floor((vw - probW) / 2))
    return {
      problem: { x: startX, y: topY, w: probW },
      teacher: { x: Math.min(vw - 64, startX + probW + 18), y: topY + 6, w: 46 },
      response: { x: startX + probW + gap, y: topY, w: 480 },
    }
  })()

  const pos = (id: CardId) => ({
    x: Math.max(12, layout[id].x + offsets[id].dx),
    y: Math.max(12, layout[id].y + offsets[id].dy),
    w: layout[id].w,
  })

  const pPos = pos('problem')
  const rPos = pos('response')
  const tPos = pos('teacher')

  const hasCustomOffsets =
    offsets.problem.dx !== 0 ||
    offsets.problem.dy !== 0 ||
    offsets.response.dx !== 0 ||
    offsets.response.dy !== 0 ||
    offsets.teacher.dx !== 0 ||
    offsets.teacher.dy !== 0

  const worldW = freeMode
    ? Math.max(
        vw,
        pPos.x + pPos.w + pad,
        hasResponse ? rPos.x + rPos.w + pad : 0,
        hasTeacherContent ? tPos.x + tPos.w + pad : 0,
      )
    : vw
  const worldH = freeMode
    ? Math.max(
        640,
        pPos.y + heights.problem + 168,
        hasResponse ? rPos.y + heights.response + 168 : 0,
        hasTeacherContent ? tPos.y + heights.teacher + 168 : 0,
      )
    : undefined

  function startCardDrag(card: CardId, e: ReactPointerEvent<HTMLElement>) {
    if (!freeMode || e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('button, input, textarea, select, a, summary')) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setTopCard(card)
    setDragging(card)
    dragState.current = {
      kind: card,
      startX: e.clientX,
      startY: e.clientY,
      originX: offsets[card].dx,
      originY: offsets[card].dy,
    }
  }

  function startPan(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('.spatial-card, .roaming-teacher, .return-strip, .spatial-controls, button, input, textarea, select'))
      return
    const vp = boardRef.current
    if (!vp) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setDragging('pan')
    dragState.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      originX: vp.scrollLeft,
      originY: vp.scrollTop,
    }
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const state = dragState.current
    if (!state) return
    const dx = e.clientX - state.startX
    const dy = e.clientY - state.startY
    if (state.kind === 'pan') {
      const vp = boardRef.current
      if (vp) {
        vp.scrollLeft = state.originX - dx
        vp.scrollTop = state.originY - dy
      }
      return
    }
    const card = state.kind
    setOffsets((prev) => ({
      ...prev,
      [card]: { dx: state.originX + dx, dy: state.originY + dy },
    }))
  }

  function endDrag() {
    dragState.current = null
    setDragging(null)
  }

  return (
    <div
      className={'study-board spatial-viewport' + (dragging === 'pan' ? ' panning' : '')}
      ref={boardRef}
      tabIndex={-1}
      onPointerDown={startPan}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {returnStrip}
      {freeMode && hasCustomOffsets && (
        <div className="spatial-controls">
          <button
            type="button"
            className="spatial-reset"
            onClick={() => setOffsets({ problem: zero, response: zero, teacher: zero })}
          >
            <RotateCcw aria-hidden="true" /> Reset layout
          </button>
        </div>
      )}
      <div
        ref={worldRef}
        className={
          'spatial-world' +
          (freeMode ? ' free' : ' stacked') +
          (expanded ? ' figure-expanded' : '')
        }
        style={freeMode ? { minWidth: worldW + 'px', minHeight: worldH + 'px' } : undefined}
      >
        {/* Card 1: Self-contained Problem / Activity Card */}
        <div
          ref={problemRef}
          data-spatial-card="problem"
          className={
            'spatial-card problem-card' +
            (dragging === 'problem' ? ' dragging' : '') +
            (topCard === 'problem' ? ' front' : '')
          }
          style={
            freeMode
              ? {
                  width: pPos.w + 'px',
                  transform: `translate3d(${pPos.x}px, ${pPos.y}px, 0)`,
                }
              : undefined
          }
          onPointerDownCapture={(e) => {
            if (freeMode) setTopCard('problem')
            const handle = (e.target as HTMLElement).closest('[data-card-drag="problem"]')
            if (handle) startCardDrag('problem', e)
          }}
        >
          {problem}
        </div>

        {/* Card 2: Separate Response Card (Visual / Comparison / Walkthrough) */}
        {hasResponse && (
          <div
            ref={responseRef}
            data-spatial-card="response"
            className={
              'spatial-card response-card' +
              (dragging === 'response' ? ' dragging' : '') +
              (topCard === 'response' ? ' front' : '')
            }
            style={
              freeMode
                ? {
                    width: rPos.w + 'px',
                    transform: `translate3d(${rPos.x}px, ${rPos.y}px, 0)`,
                  }
                : undefined
            }
            onPointerDownCapture={() => {
              if (freeMode) setTopCard('response')
            }}
          >
            <div
              className="spatial-card-bar"
              data-card-drag="response"
              onPointerDown={(e) => startCardDrag('response', e)}
            >
              <GripHorizontal className="card-grip" aria-hidden="true" />
              <small>{responseTitle ?? 'Teacher board'}</small>
            </div>
            <div className="spatial-card-body">{response}</div>
          </div>
        )}

        {/* Free-Roaming Living Teacher Sprite + Speech Bubble (click to scroll past chats) */}
        {hasTeacherContent && (
          <div
            ref={teacherRef}
            data-spatial-card="teacher"
            className={
              'roaming-teacher' +
              (collapsed ? ' collapsed' : '') +
              (chatExpanded ? ' chat-expanded' : '') +
              (pointing ? ' pointing' : '') +
              (busy ? ' thinking' : '') +
              (dragging === 'teacher' ? ' dragging' : '') +
              (topCard === 'teacher' ? ' front' : '')
            }
            style={
              freeMode
                ? {
                    width: collapsed ? 'auto' : tPos.w + 'px',
                    transform: `translate3d(${tPos.x}px, ${tPos.y}px, 0)`,
                  }
                : undefined
            }
            onPointerDownCapture={(e) => {
              if (freeMode) setTopCard('teacher')
              if ((e.target as HTMLElement).closest('[data-card-drag="teacher"]')) {
                startCardDrag('teacher', e)
              }
            }}
          >
            {collapsed ? (
              <button
                type="button"
                className="teacher-sprite alive sprite-toggle"
                aria-label="Show teacher message"
                title="Show teacher message"
                onClick={() => setCollapsed(false)}
              >
                <Sparkles />
              </button>
            ) : chatExpanded && teacherHistory ? (
              <div className="roaming-chat-panel" role="region" aria-label="Teacher chat history">
                <div className="roaming-chat-head" data-card-drag="teacher">
                  <GripHorizontal className="card-grip" aria-hidden="true" />
                  <span className="teacher-sprite alive mini" aria-hidden="true">
                    <Sparkles />
                  </span>
                  <strong>Teacher chat</strong>
                  <button
                    type="button"
                    className="roaming-collapse-chat"
                    onClick={() => setChatExpanded(false)}
                  >
                    <ChevronDown aria-hidden="true" /> Latest only
                  </button>
                  {!busy && (
                    <button
                      type="button"
                      className="icon roaming-hide"
                      aria-label="Hide teacher message"
                      title="Minimize to sprite"
                      onClick={() => {
                        setChatExpanded(false)
                        setCollapsed(true)
                      }}
                    >
                      <X />
                    </button>
                  )}
                </div>
                <div className="roaming-chat-scroll" ref={historyScrollRef}>
                  {teacherHistory}
                </div>
              </div>
            ) : (
              <div
                className={'roaming-shell' + (teacherHistory && messageCount > 1 ? ' expandable' : '')}
                onClick={(e) => {
                  if (!teacherHistory || messageCount <= 1) return
                  const target = e.target as HTMLElement
                  if (target.closest('button, a, input, textarea, select, [data-card-drag="teacher"]')) return
                  setChatExpanded(true)
                }}
              >
                <div className="roaming-actions" data-card-drag="teacher" title="Drag teacher bubble">
                  <GripHorizontal className="card-grip" aria-hidden="true" />
                  {teacherHistory && messageCount > 1 && (
                    <button
                      type="button"
                      className="roaming-history-btn"
                      aria-label="Open past chats"
                      title="Scroll past chats"
                      onClick={() => setChatExpanded(true)}
                    >
                      <History aria-hidden="true" /> {messageCount}
                    </button>
                  )}
                  {!busy && (
                    <button
                      type="button"
                      className="icon roaming-hide"
                      aria-label="Hide teacher message"
                      title="Minimize to sprite"
                      onClick={() => setCollapsed(true)}
                    >
                      <X />
                    </button>
                  )}
                </div>
                {teacherContent}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
