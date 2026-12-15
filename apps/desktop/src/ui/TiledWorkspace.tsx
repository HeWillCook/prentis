import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { Sparkles, X } from 'lucide-react'
import { autoFitFrames, clampDeskMain, deskLayout, DESK, round4 } from '../app'
import type { DeskSplit, ModuleFrame, WorkspaceModule } from '../contracts'
import { assemble, glideToTarget } from './assembly'
import {
  INITIAL_TEACHER_PRESENCE,
  reduceTeacherPresence,
  resolveTeacherLayout,
  type PixelRect,
  type TeacherBehavior,
} from './teacherPresence'
import { TeacherStatusBubble } from './TeacherStatus'

export type PulseTarget = {
  moduleId: string
  target?: string | number
  key: string
}

function frameToPixels(frame: ModuleFrame, vw: number, vh: number): PixelRect {
  const minW = Math.min(vw - 24, 300)
  const minH = Math.min(vh - 24, 210)
  const width = Math.max(minW, Math.round(frame.w * vw))
  const height = Math.max(minH, Math.round(frame.h * vh))
  const left = Math.max(8, Math.min(vw - width - 8, Math.round(frame.x * vw)))
  const top = Math.max(8, Math.min(vh - height - 8, Math.round(frame.y * vh)))
  return { left, top, width, height }
}

type Layout = NonNullable<ReturnType<typeof deskLayout>>

const asSplit = (layout: Layout, shares: number[], main = layout.main): DeskSplit => ({
  main,
  sides: [...shares],
})

type DragHandle = {
  move: (event: { clientX: number; clientY: number }) => void
  end: (event?: { clientX: number; clientY: number }, commit?: boolean) => void
}

export function TiledWorkspace({
  modules,
  focusedId,
  maximizedId,
  split,
  onSplitChange,
  arrivals,
  onArrivalConsumed,
  pulse,
  teacherBusy,
  busyModuleId,
  teacherStage,
  teacherSince,
  teacherBubble,
  teacherAutoOpenKey,
  emptyState,
  renderTile,
}: {
  modules: WorkspaceModule[]
  focusedId?: string
  maximizedId?: string
  split?: DeskSplit
  onSplitChange?: (split: DeskSplit) => void
  arrivals: string[]
  onArrivalConsumed: (moduleId: string) => void
  pulse?: PulseTarget
  teacherBusy: boolean
  busyModuleId?: string | null
  teacherStage: string
  teacherSince?: number
  teacherBubble?: ReactNode
  teacherAutoOpenKey?: string
  emptyState: ReactNode
  renderTile: (
    mod: WorkspaceModule,
    opts: {
      freeMode: boolean
      tileRef: (el: HTMLElement | null) => void
    },
  ) => ReactNode
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const tileEls = useRef<Map<string, HTMLElement>>(new Map())
  const gestureSeq = useRef(0)
  const dragRef = useRef<DragHandle | undefined>(undefined)

  const [size, setSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? Math.max(540, window.innerHeight - 110) : 720,
  }))
  const [order, setOrder] = useState<string[]>([])
  const [noticeDismissed, setNoticeDismissed] = useState(false)
  const [presence, dispatchPresence] = useReducer(reduceTeacherPresence, INITIAL_TEACHER_PRESENCE)

  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const update = () => {
      const w = el.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280)
      const h = el.clientHeight || (typeof window !== 'undefined' ? Math.max(540, window.innerHeight - 110) : 720)
      if (w > 0 && h > 0) {
        setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
      }
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // The desk lays itself out from what is open, so subjects saved with hand-placed frames tidy up too.
  const visibleModules = autoFitFrames(modules, split).filter((m) => m.open && !m.minimized)
  const visibleIdsKey = visibleModules.map((m) => m.id).join(',')
  const freeMode = size.w >= 900
  const moduleMap = new Map(visibleModules.map((m) => [m.id, m]))
  const maximizedMod = maximizedId ? moduleMap.get(maximizedId) : undefined
  const layout = freeMode && !maximizedMod ? deskLayout(visibleModules, split) : undefined

  // Keep stacking order in sync with visible modules and promote focused module to front.
  useEffect(() => {
    setOrder((prev) => {
      const present = new Set(visibleModules.map((m) => m.id))
      const kept = prev.filter((id) => present.has(id))
      for (const m of visibleModules) {
        if (!kept.includes(m.id)) kept.push(m.id)
      }
      if (focusedId && present.has(focusedId) && kept[kept.length - 1] !== focusedId) {
        return [...kept.filter((id) => id !== focusedId), focusedId]
      }
      return kept
    })
  }, [visibleIdsKey, focusedId])

  // Show a new global notice at Home without moving the sprite.
  useEffect(() => {
    if (teacherAutoOpenKey) setNoticeDismissed(false)
  }, [teacherAutoOpenKey])

  // Drive the teacher presence state machine from turn status & module visibility.
  useEffect(() => {
    if (teacherBusy) {
      const scope = busyModuleId ? { moduleId: busyModuleId } : 'global'
      dispatchPresence({
        type: 'TURN_START',
        scope,
        stage: teacherStage || 'Thinking',
        moduleVisible: !busyModuleId || moduleMap.has(busyModuleId),
      })
    } else {
      dispatchPresence({ type: 'TURN_END' })
    }
  }, [teacherBusy, busyModuleId, visibleIdsKey])

  useEffect(() => {
    if (teacherBusy) {
      dispatchPresence({ type: 'TURN_STAGE', stage: teacherStage || 'Thinking' })
    }
  }, [teacherBusy, teacherStage])

  const activeBuilds = useRef<Map<string, () => void>>(new Map())
  const activeGlide = useRef<(() => void) | undefined>(undefined)
  const playedPulse = useRef<string | undefined>(undefined)

  const cancelTransientGestures = () => {
    for (const finish of activeBuilds.current.values()) finish()
    activeBuilds.current.clear()
    activeGlide.current?.()
    activeGlide.current = undefined
  }

  // Gestures run only once the turn is over, from wherever the sprite is now. The sprite's
  // wrapper jumps to Home underneath (no transition while performing), so a gesture's
  // transforms are measured against Home, never against a module socket that is about to move.
  const beginGesture = (behavior: TeacherBehavior) => {
    cancelTransientGestures()
    const seq = ++gestureSeq.current
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    dispatchPresence({ type: 'TURN_END' })
    dispatchPresence({ type: 'PERFORM_START', behavior, seq, dragging: false, reducedMotion })
    const stage = stageRef.current
    const home = resolveTeacherLayout(INITIAL_TEACHER_PRESENCE, size, new Map(), freeMode)
    const box = stage?.getBoundingClientRect()
    const origin = box ? { left: box.left + home.x, top: box.top + home.y } : undefined
    return { seq, origin }
  }

  // Settle each newly arrived card into its slot once. Its opening note is simply there.
  useLayoutEffect(() => {
    if (!arrivals.length || teacherBusy) return
    const ready = arrivals.flatMap((id) => {
      const el = tileEls.current.get(id)
      return el ? [{ id, el }] : []
    })
    if (!ready.length) return
    // A stacked desk can be taller than the window: bring the newest card into view.
    ready.at(-1)!.el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    const carrier = ready[0]!
    const { seq } = beginGesture({ kind: 'assemble', moduleId: carrier.id })
    for (const { id, el } of ready) {
      const carries = id === carrier.id
      let settled = false
      const finish = assemble(el, {
        stage: stageRef.current,
        onFinish: () => {
          settled = true
          activeBuilds.current.delete(id)
          if (carries) dispatchPresence({ type: 'PERFORM_FINISH', seq })
        },
      })
      if (!settled) activeBuilds.current.set(id, finish)
      onArrivalConsumed(id)
    }
  }, [arrivals.join(','), visibleIdsKey, teacherBusy])

  // Show the note a reply just anchored (or the module it updated) with a brief glow.
  useLayoutEffect(() => {
    if (!pulse || !stageRef.current || teacherBusy || playedPulse.current === pulse.key) return
    // A card from this same reply is still settling in: its note is already there, so leave it be.
    if (activeBuilds.current.size > 0) {
      playedPulse.current = pulse.key
      return
    }
    const tile = tileEls.current.get(pulse.moduleId)
    if (!tile) return
    playedPulse.current = pulse.key
    const esc = (value: string) => CSS.escape?.(value) ?? value
    tile.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    const target =
      tile.querySelector<HTMLElement>(`[data-note-id="${esc(pulse.key)}"]`) ??
      (pulse.target !== undefined
        ? tile.querySelector<HTMLElement>(
            `[data-anchor-target="${esc(String(pulse.target))}"], [data-anchor-id="${esc(String(pulse.target))}"]`,
          )
        : null) ??
      tile.querySelector<HTMLElement>('.tile-header') ??
      tile
    const { seq } = beginGesture({
      kind: 'point',
      moduleId: pulse.moduleId,
      target: pulse.target,
      key: pulse.key,
    })
    activeGlide.current = glideToTarget(target, () => {
      dispatchPresence({ type: 'PERFORM_FINISH', seq })
    })
  }, [pulse?.key, teacherBusy])

  useEffect(
    () => () => {
      cancelTransientGestures()
      dragRef.current?.end()
    },
    [],
  )

  const dividerKey = (event: ReactKeyboardEvent<HTMLDivElement>, kind: 'col' | 'row', index: number) => {
    if (!layout || !onSplitChange) return
    const key = event.key
    const col = kind === 'col'
    const dir = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : key === 'ArrowRight' || key === 'ArrowDown' ? 1 : 0
    const end = key === 'Home' ? -1 : key === 'End' ? 1 : 0
    if (!dir && !end) return
    if (col ? key === 'ArrowUp' || key === 'ArrowDown' : key === 'ArrowLeft' || key === 'ArrowRight') return
    event.preventDefault()
    if (col) {
      const main = end ? (end < 0 ? DESK.lo : DESK.hi) : clampDeskMain(layout.main + dir * DESK.st)
      if (main !== layout.main) onSplitChange({ ...layout.split, main })
      return
    }
    const shares = layout.shares
    const budget = shares[index]! + shares[index + 1]!
    const max = budget - DESK.s
    const upper = end
      ? end < 0
        ? DESK.s
        : max
      : round4(Math.min(max, Math.max(DESK.s, shares[index]! + dir * DESK.st)))
    if (upper === shares[index]) return
    const next = [...shares]
    next[index] = upper
    next[index + 1] = round4(budget - upper)
    onSplitChange(asSplit(layout, next))
  }

  const dividerReset = (kind: 'col' | 'row') => {
    if (!layout || !onSplitChange) return
    if (kind === 'col') {
      onSplitChange({ ...layout.split, main: layout.def })
      return
    }
    const count = layout.ids.length
    const equal = round4(1 / count)
    onSplitChange(
      asSplit(
        layout,
        layout.ids.map((_, i) => (i === count - 1 ? round4(1 - equal * i) : equal)),
      ),
    )
  }

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>, kind: 'col' | 'row', index: number) => {
    if (!layout || event.button !== 0) return
    const stage = stageRef.current
    if (!stage) return
    event.preventDefault()
    event.stopPropagation()
    const width = stage.clientWidth || size.w
    const height = stage.clientHeight || size.h
    const col = kind === 'col'
    const base = layout
    const span = col
      ? DESK.w * width
      : (DESK.h - DESK.gy * (base.ids.length - 1)) * height
    if (!(span > 0)) return
    const budget = col ? 1 : base.shares[index]! + base.shares[index + 1]!
    const rowNodes = col
      ? []
      : [base.ids[index], base.ids[index + 1]].map((id) =>
          stage.querySelector<HTMLElement>(`[data-id="${id}"]`),
        )
    const startX = event.clientX
    const startY = event.clientY
    const startShare = col ? base.main : base.shares[index]!
    const abort = new AbortController()
    let px = startX
    let py = startY
    let frame = 0
    const shareAt = (x: number, y: number) =>
      col
        ? clampDeskMain(base.main + (x - startX) / span)
        : round4(
            Math.min(
              budget - DESK.s,
              Math.max(DESK.s, startShare + (y - startY) / span),
            ),
          )
    const finish = (ev?: { clientX: number; clientY: number }, commit = false) => {
      dragRef.current = undefined
      abort.abort()
      if (frame) cancelAnimationFrame(frame)
      const share = shareAt(ev ? ev.clientX : px, ev ? ev.clientY : py)
      if (commit && share !== startShare) {
        if (col) onSplitChange?.(asSplit(base, base.shares, share))
        else {
          const shares = [...base.shares]
          shares[index] = share
          shares[index + 1] = round4(budget - share)
          onSplitChange?.(asSplit(base, shares))
        }
      }
      stage.classList.remove('rz', 'rz-x', 'rz-y')
      stage.style.removeProperty('--dz')
      rowNodes.forEach((node) => node?.removeAttribute('data-dr'))
    }
    dragRef.current = {
      move: (ev) => {
        px = ev.clientX
        py = ev.clientY
        if (frame) return
        frame = requestAnimationFrame(() => {
          frame = 0
          const share = shareAt(px, py)
          stage.style.setProperty('--dz', (share - startShare) * span + 'px')
        })
      },
      end: finish,
    }
    const options = { signal: abort.signal }
    window.addEventListener('pointermove', (ev) => dragRef.current?.move(ev), options)
    window.addEventListener('pointerup', (ev) => dragRef.current?.end(ev, true), options)
    window.addEventListener('pointercancel', () => dragRef.current?.end(), options)
    rowNodes.forEach((node, i) => node?.setAttribute('data-dr', i ? 'down' : 'up'))
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    stage.classList.add('rz', col ? 'rz-x' : 'rz-y')
  }


  const bindTileRef = (id: string) => (el: HTMLElement | null) => {
    if (el) tileEls.current.set(id, el)
    else tileEls.current.delete(id)
  }

  // Pixel rects for all visible modules (pure frame math, accounting for maximize).
  const moduleRects = new Map<string, PixelRect>()
  for (const mod of visibleModules) {
    if (maximizedId === mod.id) {
      moduleRects.set(mod.id, {
        left: 14,
        top: 12,
        width: Math.max(300, size.w - 28),
        height: Math.max(240, size.h - 90),
      })
    } else {
      moduleRects.set(mod.id, frameToPixels(mod.frame!, size.w, size.h))
    }
  }

  const teacherLayout = resolveTeacherLayout(presence, size, moduleRects, freeMode)
  const showGlobalNotice = !teacherBusy && !!teacherBubble && !noticeDismissed

  // Single continuous teacher actor: rests at Home, visits a module socket while working on it,
  // and performs brief bounded gestures without cloning or teleporting on click.
  const teacherPresence = (
    <div
      data-teacher-phase={presence.phase}
      data-teacher-perch={teacherLayout.perch.kind}
      className={
        'teacher-presence phase-' +
        presence.phase +
        ' perch-' +
        teacherLayout.perch.kind +
        ' placement-' +
        teacherLayout.bubblePlacement +
        (teacherBusy ? ' thinking' : '')
      }
      style={
        freeMode
          ? {
              transform: `translate3d(${Math.round(teacherLayout.x)}px, ${Math.round(teacherLayout.y)}px, 0)`,
            }
          : undefined
      }
    >
      <span className={'teacher-sprite alive' + (teacherBusy ? ' thinking' : '')} aria-hidden="true">
        <Sparkles />
      </span>

      {teacherBusy ? (
        <div
          className="teacher-presence-bubble teacher-status-card"
          style={freeMode ? { maxWidth: teacherLayout.bubbleMaxWidth + 'px' } : undefined}
        >
          <TeacherStatusBubble stage={teacherStage || 'Thinking'} since={teacherSince || undefined} />
        </div>
      ) : showGlobalNotice ? (
        <div
          className="teacher-presence-bubble teacher-notice-card"
          style={freeMode ? { maxWidth: teacherLayout.bubbleMaxWidth + 'px' } : undefined}
        >
          <div className="teacher-bubble">
            <button
              type="button"
              className="teacher-notice-dismiss"
              aria-label="Dismiss teacher notice"
              title="Dismiss notice"
              onClick={() => setNoticeDismissed(true)}
            >
              <X aria-hidden="true" />
            </button>
            {teacherBubble}
          </div>
        </div>
      ) : null}
    </div>
  )

  const leftFrame = layout ? moduleMap.get(layout.left)?.frame : undefined
  const sideFrames = layout ? layout.ids.map((id) => moduleMap.get(id)?.frame) : []
  const dividers: Array<{
    k: 'col' | 'row'
    i: number
    a: number
    b: number
    n: number
    s: CSSProperties
  }> = []
  if (layout) {
    if (leftFrame && sideFrames[0]) {
      dividers.push({
        k: 'col',
        i: 0,
        a: Math.round(DESK.lo * 100),
        b: Math.round(DESK.hi * 100),
        n: Math.round(layout.main * 100),
        s: {
          left: ((leftFrame.x + leftFrame.w + sideFrames[0].x) / 2) * size.w + 'px',
          top: leftFrame.y * size.h + 'px',
          height: leftFrame.h * size.h + 'px',
        },
      })
    }
    sideFrames.slice(0, -1).forEach((upper, index) => {
      const lower = sideFrames[index + 1]
      if (!upper || !lower) return
      const budget = layout.shares[index]! + layout.shares[index + 1]!
      dividers.push({
        k: 'row',
        i: index,
        a: Math.round(DESK.s * 100),
        b: Math.round((budget - DESK.s) * 100),
        n: Math.round(layout.shares[index]! * 100),
        s: {
          left: upper.x * size.w + 'px',
          top: ((upper.y + upper.h + lower.y) / 2) * size.h + 'px',
          width: upper.w * size.w + 'px',
        },
      })
    })
  }

  return (
    <div
      ref={stageRef}
      className={
        'study-board desk-stage' +
        (visibleModules.length === 0 ? ' empty' : '') +
        (freeMode ? ' free' : ' stacked')
      }
      tabIndex={-1}
    >
      {visibleModules.length === 0 ? (
        <div className="desk-empty-wrap">{emptyState}</div>
      ) : maximizedMod ? (
        <div className="desk-maximized-wrap">
          {renderTile(maximizedMod, { freeMode: false, tileRef: bindTileRef(maximizedMod.id) })}
        </div>
      ) : freeMode ? (
        <>
          {visibleModules.map((mod) => {
            const px = moduleRects.get(mod.id)!
            const zIndex = 2 + Math.max(0, order.indexOf(mod.id))
            return (
              <div
                key={mod.id}
                className="desk-window"
                data-id={mod.id}
                data-dc={layout ? (mod.id === layout.left ? 'left' : 'right') : undefined}
                style={
                  {
                    left: px.left + 'px',
                    top: px.top + 'px',
                    width: px.width + 'px',
                    height: px.height + 'px',
                    zIndex,
                    '--bx': px.left + 'px',
                    '--by': px.top + 'px',
                    '--bw': px.width + 'px',
                    '--bh': px.height + 'px',
                  } as CSSProperties
                }
              >
                {renderTile(mod, { freeMode: true, tileRef: bindTileRef(mod.id) })}
              </div>
            )
          })}
          {dividers.map((divider) => (
            <div
              key={divider.k + divider.i}
              className={'desk-divider ' + divider.k}
              role="separator"
              aria-orientation={divider.k === 'col' ? 'vertical' : 'horizontal'}
              aria-label={divider.k === 'col' ? 'Resize columns' : 'Resize side cards'}
              aria-valuemin={divider.a}
              aria-valuemax={divider.b}
              aria-valuenow={divider.n}
              tabIndex={0}
              style={divider.s}
              onPointerDown={(event) => startDrag(event, divider.k, divider.i)}
              onKeyDown={(event) => dividerKey(event, divider.k, divider.i)}
              onDoubleClick={() => dividerReset(divider.k)}
            />
          ))}
        </>
      ) : (
        <div className="desk-stack-list">
          {visibleModules.map((mod) => (
            <div key={mod.id} className="desk-stack-item">
              {renderTile(mod, { freeMode: false, tileRef: bindTileRef(mod.id) })}
            </div>
          ))}
        </div>
      )}

      {teacherPresence}
    </div>
  )
}
