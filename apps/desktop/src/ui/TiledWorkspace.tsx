import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { Sparkles, X } from 'lucide-react'
import { clampFrame, snapPresetFrame, type WindowSnapPreset } from '../app'
import type { ModuleFrame, WorkspaceModule } from '../contracts'
import { assemble, glideToTarget } from './assembly'
import { moduleKindIcon, type ResizeEdge } from './ModuleTile'
import {
  INITIAL_TEACHER_PRESENCE,
  detectEdgeSnapZone,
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

const SNAP_LABELS: Record<WindowSnapPreset, string> = {
  left: 'Snap Left Half',
  right: 'Snap Right Half',
  top: 'Snap Top Half',
  bottom: 'Snap Bottom Half',
  'top-left': 'Snap Top-Left Corner',
  'top-right': 'Snap Top-Right Corner',
  'bottom-left': 'Snap Bottom-Left Corner',
  'bottom-right': 'Snap Bottom-Right Corner',
  center: 'Compact View',
  full: 'Fill Desk',
}

// Fraction of the stage a frame may reach, as clampFrame enforces it, so a resize never makes clampFrame shift the opposite edge.
const WALLS = (() => {
  const lo = clampFrame({ x: -1, y: -1, w: 0, h: 0 })
  const hi = clampFrame({ x: 2, y: 2, w: 0, h: 0 })
  return { left: lo.x, top: lo.y, right: hi.x + hi.w, bottom: hi.y + hi.h }
})()
const DRAG_THRESHOLD = 4

function frameToPixels(frame: ModuleFrame, vw: number, vh: number): PixelRect {
  const minW = Math.min(vw - 24, 300)
  const minH = Math.min(vh - 24, 210)
  const width = Math.max(minW, Math.round(frame.w * vw))
  const height = Math.max(minH, Math.round(frame.h * vh))
  const left = Math.max(8, Math.min(vw - width - 8, Math.round(frame.x * vw)))
  const top = Math.max(8, Math.min(vh - height - 8, Math.round(frame.y * vh)))
  return { left, top, width, height }
}

export function TiledWorkspace({
  modules,
  focusedId,
  maximizedId,
  arrivals,
  onArrivalConsumed,
  pulse,
  teacherBusy,
  busyModuleId,
  teacherStage,
  teacherBubble,
  teacherAutoOpenKey,
  onMoveResize,
  onSnapPreset,
  onRestore,
  onCloseMinimized,
  emptyState,
  renderTile,
}: {
  modules: WorkspaceModule[]
  focusedId?: string
  maximizedId?: string
  arrivals: string[]
  onArrivalConsumed: (moduleId: string) => void
  pulse?: PulseTarget
  teacherBusy: boolean
  busyModuleId?: string | null
  teacherStage: string
  teacherBubble?: ReactNode
  teacherAutoOpenKey?: string
  onMoveResize: (moduleId: string, frame: ModuleFrame) => void
  onSnapPreset: (moduleId: string, preset: WindowSnapPreset) => void
  onRestore: (moduleId: string) => void
  onCloseMinimized: (moduleId: string) => void
  emptyState: ReactNode
  renderTile: (
    mod: WorkspaceModule,
    opts: {
      freeMode: boolean
      moving: boolean
      resizing: boolean
      onStartMove: (e: ReactPointerEvent<HTMLElement>) => void
      onStartResize: (edge: ResizeEdge, e: ReactPointerEvent<HTMLElement>) => void
      tileRef: (el: HTMLElement | null) => void
    },
  ) => ReactNode
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const spriteOrbRef = useRef<HTMLSpanElement>(null)
  const tileEls = useRef<Map<string, HTMLElement>>(new Map())
  const gestureSeq = useRef(0)

  const [size, setSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? Math.max(540, window.innerHeight - 110) : 720,
  }))
  const [order, setOrder] = useState<string[]>([])
  const [liveDrag, setLiveDrag] = useState<{
    kind: 'move' | 'resize'
    moduleId: string
    frame: ModuleFrame
    snap: WindowSnapPreset | null
  } | null>(null)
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

  const visibleModules = modules.filter((m) => m.open && !m.minimized)
  const minimizedModules = modules.filter((m) => m.open && m.minimized)
  const visibleIdsKey = visibleModules.map((m) => m.id).join(',')
  const freeMode = size.w >= 900
  const moduleMap = new Map(visibleModules.map((m) => [m.id, m]))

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
    dispatchPresence({ type: 'PERFORM_START', behavior, seq, dragging: !!liveDrag, reducedMotion })
    const stage = stageRef.current
    const home = resolveTeacherLayout(INITIAL_TEACHER_PRESENCE, size, new Map(), freeMode)
    const box = stage?.getBoundingClientRect()
    const origin = box ? { left: box.left + home.x, top: box.top + home.y } : undefined
    return { seq, origin }
  }

  // Play the module pull-in once per newly arrived card. There is one sprite, so it carries the
  // arrival with an opening message (or the first); any others glide in on their own.
  useLayoutEffect(() => {
    if (!arrivals.length || teacherBusy) return
    const ready = arrivals.flatMap((id) => {
      const el = tileEls.current.get(id)
      return el ? [{ id, el }] : []
    })
    if (!ready.length) return
    // A stacked desk can be taller than the window: bring the newest card into view.
    ready.at(-1)!.el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    const carrier = ready.find((a) => a.el.querySelector('.module-intro-note')) ?? ready[0]!
    const { seq, origin } = beginGesture({ kind: 'assemble', moduleId: carrier.id })
    for (const { id, el } of ready) {
      const carries = id === carrier.id
      let settled = false
      const finish = assemble(el, {
        home: carries ? spriteOrbRef.current : null,
        origin,
        stage: stageRef.current,
        fly: freeMode && !liveDrag,
        onFinish: () => {
          settled = true
          activeBuilds.current.delete(id)
          if (carries) dispatchPresence({ type: 'PERFORM_FINISH', seq })
        },
      })
      if (!settled) activeBuilds.current.set(id, finish)
      onArrivalConsumed(id)
    }
  }, [arrivals.join(','), visibleIdsKey, freeMode, teacherBusy])

  // Glide the single teacher sprite to the note a reply just anchored (or visit an updated module).
  useLayoutEffect(() => {
    if (!pulse || !stageRef.current || teacherBusy || playedPulse.current === pulse.key) return
    // The sprite is busy pulling a module in (usually from this same reply): the note is already on
    // the desk, so leave it there rather than cancel the pull-in or blank and retype the note afterwards.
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
    const { seq, origin } = beginGesture({
      kind: 'point',
      moduleId: pulse.moduleId,
      target: pulse.target,
      key: pulse.key,
    })
    activeGlide.current = glideToTarget(stageRef.current, target, spriteOrbRef.current, freeMode && !liveDrag, () => {
      dispatchPresence({ type: 'PERFORM_FINISH', seq })
    }, origin)
  }, [pulse?.key, teacherBusy])

  useEffect(() => () => cancelTransientGestures(), [])

  const bindTileRef = (id: string) => (el: HTMLElement | null) => {
    if (el) tileEls.current.set(id, el)
    else tileEls.current.delete(id)
  }

  const startMove = (mod: WorkspaceModule, e: ReactPointerEvent<HTMLElement>) => {
    const stage = stageRef.current
    if (!stage || !freeMode) return
    e.preventDefault()
    cancelTransientGestures()
    dispatchPresence({ type: 'USER_DRAG_START' })
    const rect = stage.getBoundingClientRect()
    const vw = Math.max(1, rect.width)
    const vh = Math.max(1, rect.height)
    const startFrame = mod.frame ?? snapPresetFrame('center')
    const startPx = frameToPixels(startFrame, vw, vh)
    const startX = e.clientX
    const startY = e.clientY
    let latestFrame = startFrame
    let latestSnap: WindowSnapPreset | null = null
    // A click on the header is not a drag: nothing moves or snaps until the pointer travels a few pixels.
    let started = false

    setOrder((prev) => [...prev.filter((id) => id !== mod.id), mod.id])
    setLiveDrag({ kind: 'move', moduleId: mod.id, frame: startFrame, snap: null })

    const onMove = (ev: PointerEvent) => {
      const dxPx = ev.clientX - startX
      const dyPx = ev.clientY - startY
      if (!started) {
        if (Math.hypot(dxPx, dyPx) < DRAG_THRESHOLD) return
        started = true
      }
      const rawLeft = startPx.left + dxPx
      const rawTop = startPx.top + dyPx
      const rawRight = rawLeft + startPx.width
      const rawBottom = rawTop + startPx.height

      latestFrame = clampFrame({
        x: startFrame.x + dxPx / vw,
        y: startFrame.y + dyPx / vh,
        w: startFrame.w,
        h: startFrame.h,
      })
      latestSnap = detectEdgeSnapZone(rawLeft, rawTop, rawRight, rawBottom, vw, vh, {
        left: startPx.left,
        top: startPx.top,
        right: startPx.left + startPx.width,
        bottom: startPx.top + startPx.height,
      })
      setLiveDrag({ kind: 'move', moduleId: mod.id, frame: latestFrame, snap: latestSnap })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      setLiveDrag(null)
      if (!started) return
      if (latestSnap) onSnapPreset(mod.id, latestSnap)
      else onMoveResize(mod.id, latestFrame)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const startResize = (mod: WorkspaceModule, edge: ResizeEdge, e: ReactPointerEvent<HTMLElement>) => {
    const stage = stageRef.current
    if (!stage || !freeMode) return
    e.preventDefault()
    cancelTransientGestures()
    dispatchPresence({ type: 'USER_DRAG_START' })
    const rect = stage.getBoundingClientRect()
    const vw = Math.max(1, rect.width)
    const vh = Math.max(1, rect.height)
    const startFrame = mod.frame ?? snapPresetFrame('center')
    const startX = e.clientX
    const startY = e.clientY
    const minW = Math.max(0.22, 300 / vw)
    const minH = Math.max(0.2, 210 / vh)
    let latestFrame = startFrame

    setOrder((prev) => [...prev.filter((id) => id !== mod.id), mod.id])
    setLiveDrag({ kind: 'resize', moduleId: mod.id, frame: startFrame, snap: null })

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / vw
      const dy = (ev.clientY - startY) / vh
      let { x, y, w, h } = startFrame
      if (edge.includes('e')) w = Math.max(minW, Math.min(WALLS.right - x, startFrame.w + dx))
      if (edge.includes('s')) h = Math.max(minH, Math.min(WALLS.bottom - y, startFrame.h + dy))
      if (edge.includes('w')) {
        const right = startFrame.x + startFrame.w
        const nextX = Math.max(WALLS.left, Math.min(right - minW, startFrame.x + dx))
        x = nextX
        w = right - nextX
      }
      if (edge.includes('n')) {
        const bottom = startFrame.y + startFrame.h
        const nextY = Math.max(WALLS.top, Math.min(bottom - minH, startFrame.y + dy))
        y = nextY
        h = bottom - nextY
      }
      latestFrame = clampFrame({ x, y, w, h })
      setLiveDrag({ kind: 'resize', moduleId: mod.id, frame: latestFrame, snap: null })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      setLiveDrag(null)
      onMoveResize(mod.id, latestFrame)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  // Live pixel rects for all visible modules (pure frame math, accounting for drag or maximize).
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
      const frame = liveDrag?.moduleId === mod.id ? liveDrag.frame : (mod.frame ?? snapPresetFrame('center'))
      moduleRects.set(mod.id, frameToPixels(frame, size.w, size.h))
    }
  }

  const teacherLayout = resolveTeacherLayout(presence, size, moduleRects, freeMode)
  const teacherTracksDrag = !!liveDrag && teacherLayout.tracksModuleId === liveDrag.moduleId
  const showGlobalNotice = !teacherBusy && !!teacherBubble && !noticeDismissed
  const snapGhostPixels = liveDrag?.snap ? frameToPixels(snapPresetFrame(liveDrag.snap), size.w, size.h) : null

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
        (teacherBusy ? ' thinking' : '') +
        (teacherTracksDrag ? ' tracking-drag' : '') +
        (liveDrag ? ' drag-passthrough' : '')
      }
      style={
        freeMode
          ? {
              transform: `translate3d(${Math.round(teacherLayout.x)}px, ${Math.round(teacherLayout.y)}px, 0)`,
            }
          : undefined
      }
    >
      <span
        ref={spriteOrbRef}
        className={'teacher-sprite alive' + (teacherBusy ? ' thinking' : '')}
        aria-hidden="true"
      >
        <Sparkles />
      </span>

      {teacherBusy ? (
        <div
          className="teacher-presence-bubble teacher-status-card"
          style={freeMode ? { maxWidth: teacherLayout.bubbleMaxWidth + 'px' } : undefined}
        >
          <TeacherStatusBubble stage={teacherStage || 'Thinking'} />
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

  const minimizedTray = minimizedModules.length > 0 && (
    <aside className="minimized-tray" aria-label="Minimized modules">
      <span className="minimized-tray-label" aria-hidden="true">
        <span className="minimized-dot" />
        Shelf ({minimizedModules.length})
      </span>
      <div className="minimized-tray-items">
        {minimizedModules.map((mod) => (
          <div key={mod.id} className={'minimized-chip kind-' + mod.kind}>
            <button
              type="button"
              className="minimized-chip-restore"
              title={'Restore ' + mod.title}
              aria-label={'Restore ' + mod.title}
              onClick={() => onRestore(mod.id)}
            >
              <span className="minimized-chip-icon">{moduleKindIcon(mod)}</span>
              <span className="minimized-chip-title">{mod.title}</span>
            </button>
            <button
              type="button"
              className="minimized-chip-close"
              aria-label={'Close minimized ' + mod.title}
              title="Close (kept in History)"
              onClick={() => onCloseMinimized(mod.id)}
            >
              <X aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </aside>
  )

  const maximizedMod = maximizedId ? moduleMap.get(maximizedId) : undefined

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
          {renderTile(maximizedMod, {
            freeMode: false,
            moving: false,
            resizing: false,
            onStartMove: () => {},
            onStartResize: () => {},
            tileRef: bindTileRef(maximizedMod.id),
          })}
        </div>
      ) : freeMode ? (
        <>
          {snapGhostPixels && liveDrag?.snap && (
            <div
              className="snap-ghost"
              aria-hidden="true"
              style={{
                left: snapGhostPixels.left + 'px',
                top: snapGhostPixels.top + 'px',
                width: snapGhostPixels.width + 'px',
                height: snapGhostPixels.height + 'px',
              }}
            >
              <span>{SNAP_LABELS[liveDrag.snap]}</span>
            </div>
          )}
          {visibleModules.map((mod) => {
            const isDragging = liveDrag?.moduleId === mod.id && liveDrag.kind === 'move'
            const isResizing = liveDrag?.moduleId === mod.id && liveDrag.kind === 'resize'
            const px = moduleRects.get(mod.id)!
            const stackIdx = order.indexOf(mod.id)
            const zIndex = isDragging || isResizing ? 14 : 2 + Math.max(0, stackIdx)
            return (
              <div
                key={mod.id}
                className={'desk-window' + (isDragging || isResizing ? ' active-drag' : '')}
                style={{
                  left: px.left + 'px',
                  top: px.top + 'px',
                  width: px.width + 'px',
                  height: px.height + 'px',
                  zIndex,
                }}
              >
                {renderTile(mod, {
                  freeMode: true,
                  moving: isDragging,
                  resizing: isResizing,
                  onStartMove: (e) => startMove(mod, e),
                  onStartResize: (edge, e) => startResize(mod, edge, e),
                  tileRef: bindTileRef(mod.id),
                })}
              </div>
            )
          })}
        </>
      ) : (
        <div className="desk-stack-list">
          {visibleModules.map((mod) => (
            <div key={mod.id} className="desk-stack-item">
              {renderTile(mod, {
                freeMode: false,
                moving: false,
                resizing: false,
                onStartMove: () => {},
                onStartResize: () => {},
                tileRef: bindTileRef(mod.id),
              })}
            </div>
          ))}
        </div>
      )}

      {teacherPresence}
      {minimizedTray}
    </div>
  )
}
