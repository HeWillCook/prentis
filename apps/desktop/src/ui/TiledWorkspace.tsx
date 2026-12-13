import {
  useEffect,
  useLayoutEffect,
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
import { TeacherStatus } from './TeacherStatus'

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

// Snap triggers when the pointer itself reaches the workspace sides or corners.
function detectEdgeSnapZone(
  rawLeft: number,
  rawTop: number,
  rawRight: number,
  rawBottom: number,
  vw: number,
  vh: number,
): WindowSnapPreset | null {
  const edge = 20
  const bottomWall = vh - 86
  const hitLeft = rawLeft <= edge
  const hitRight = rawRight >= vw - edge
  const hitTop = rawTop <= edge
  const hitBottom = rawBottom >= bottomWall

  if (hitLeft && hitTop) return 'top-left'
  if (hitRight && hitTop) return 'top-right'
  if (hitLeft && hitBottom) return 'bottom-left'
  if (hitRight && hitBottom) return 'bottom-right'
  if (hitLeft) return 'left'
  if (hitRight) return 'right'
  if (hitTop) return 'top'
  if (hitBottom) return 'bottom'
  return null
}

// Fraction of the stage a frame may reach, as clampFrame enforces it, so a resize never makes clampFrame shift the opposite edge.
const WALLS = (() => {
  const lo = clampFrame({ x: -1, y: -1, w: 0, h: 0 })
  const hi = clampFrame({ x: 2, y: 2, w: 0, h: 0 })
  return { left: lo.x, top: lo.y, right: hi.x + hi.w, bottom: hi.y + hi.h }
})()
const DRAG_THRESHOLD = 4

function frameToPixels(frame: ModuleFrame, vw: number, vh: number) {
  const minW = Math.min(vw - 24, 300)
  const minH = Math.min(vh - 24, 210)
  const width = Math.max(minW, Math.round(frame.w * vw))
  const height = Math.max(minH, Math.round(frame.h * vh))
  const left = Math.max(8, Math.min(vw - width - 8, Math.round(frame.x * vw)))
  const top = Math.max(8, Math.min(vh - height - 8, Math.round(frame.y * vh)))
  return { left, top, width, height }
}

type BeaconAnchor = {
  hostModuleId: string
  offsetX: number
  offsetY: number
  label: string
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
  const teacherRef = useRef<HTMLDivElement>(null)
  const tileEls = useRef<Map<string, HTMLElement>>(new Map())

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
  const [teacherCollapsed, setTeacherCollapsed] = useState(false)
  const [beaconAnchor, setBeaconAnchor] = useState<BeaconAnchor | null>(null)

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

  // Auto-open the floating status dialog when a new global notice or thinking state starts.
  useEffect(() => {
    if (teacherBusy || teacherAutoOpenKey) setTeacherCollapsed(false)
  }, [teacherBusy, teacherAutoOpenKey])

  const freeMode = size.w >= 900
  const moduleMap = new Map(visibleModules.map((m) => [m.id, m]))
  const focusedMod = (focusedId ? moduleMap.get(focusedId) : undefined) ?? visibleModules[0]
  const busyHostMod = teacherBusy && busyModuleId ? moduleMap.get(busyModuleId) : undefined
  const activeStepSig = focusedMod
    ? [
        focusedMod.id,
        focusedMod.kind === 'activity' ? focusedMod.work.index : focusedMod.kind === 'walkthrough' ? focusedMod.part : 0,
        focusedMod.notes.filter((n) => !n.dismissed).length,
        focusedMod.intro && !focusedMod.intro.dismissed ? 'i' : '',
        focusedMod.frame ? `${focusedMod.frame.x},${focusedMod.frame.y},${focusedMod.frame.w},${focusedMod.frame.h}` : '',
        pulse?.key ?? '',
      ].join(':')
    : ''

  // Measure the next action item or teacher note inside the focused module ONLY when settled (never mid-drag).
  useLayoutEffect(() => {
    if (!freeMode || liveDrag || !focusedMod) {
      if (!focusedMod) setBeaconAnchor(null)
      return
    }
    const card = tileEls.current.get(focusedMod.id)
    if (!card) return
    const cardRect = card.getBoundingClientRect()
    if (cardRect.width <= 0 || cardRect.height <= 0) return

    const pointed = card.querySelector<HTMLElement>('.teacher-point')
    const activeNote = card.querySelector<HTMLElement>('[data-teacher-beacon]')
    const actionItem = card.querySelector<HTMLElement>('.active-step-prompt, .math-entry, .canvas-control')

    if (pointed) {
      const r = pointed.getBoundingClientRect()
      const offsetY = Math.max(46, Math.min(cardRect.height - 44, Math.round(r.top - cardRect.top - 4)))
      setBeaconAnchor({
        hostModuleId: focusedMod.id,
        offsetX: -16,
        offsetY,
        label: 'Teacher is highlighting this step',
      })
      return
    }
    if (activeNote) {
      const r = activeNote.getBoundingClientRect()
      const offsetY = Math.max(46, Math.min(cardRect.height - 44, Math.round(r.top - cardRect.top - 8)))
      setBeaconAnchor({
        hostModuleId: focusedMod.id,
        offsetX: -16,
        offsetY,
        label: 'Teacher note in this module',
      })
      return
    }
    if (actionItem) {
      const r = actionItem.getBoundingClientRect()
      const offsetY = Math.max(46, Math.min(cardRect.height - 44, Math.round(r.top - cardRect.top - 4)))
      setBeaconAnchor({
        hostModuleId: focusedMod.id,
        offsetX: -16,
        offsetY,
        label: 'Your next step',
      })
      return
    }
    setBeaconAnchor({
      hostModuleId: focusedMod.id,
      offsetX: cardRect.width - 20,
      offsetY: -16,
      label: 'Teacher ready',
    })
  }, [freeMode, !!liveDrag, activeStepSig, size.w, size.h, maximizedId])

  const getTeacherSprite = () =>
    teacherRef.current?.querySelector<HTMLElement>('.teacher-sprite.alive') ??
    teacherRef.current?.querySelector<HTMLElement>('.teacher-sprite') ??
    null

  // Play the teacher sprite's module-building reveal once per newly arrived card.
  const activeBuilds = useRef<Map<string, () => void>>(new Map())
  useLayoutEffect(() => {
    if (!arrivals.length) return
    for (const id of arrivals) {
      const el = tileEls.current.get(id)
      if (!el) continue
      // A stacked desk can be taller than the window: bring the new card into view.
      el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      activeBuilds.current.get(id)?.()
      const finish = assemble(el, {
        content: el.querySelector<HTMLElement>('.tile-body'),
        home: getTeacherSprite(),
        fly: freeMode,
      })
      activeBuilds.current.set(id, finish)
      onArrivalConsumed(id)
    }
  }, [arrivals.join(','), visibleIdsKey, freeMode])

  useEffect(
    () => () => {
      for (const finish of activeBuilds.current.values()) finish()
      activeBuilds.current.clear()
    },
    [],
  )

  // Glide the teacher sprite to an anchored target inside a module when a note or in-place update arrives.
  const activeGlide = useRef<() => void>(undefined)
  useLayoutEffect(() => {
    if (!pulse || !stageRef.current) return
    const tile = tileEls.current.get(pulse.moduleId)
    if (!tile) return
    tile.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    const target =
      (pulse.target !== undefined
        ? tile.querySelector<HTMLElement>(
            `[data-anchor-target="${CSS.escape?.(String(pulse.target)) ?? String(pulse.target)}"], [data-anchor-id="${CSS.escape?.(String(pulse.target)) ?? String(pulse.target)}"]`,
          )
        : null) ??
      tile.querySelector<HTMLElement>('[data-teacher-beacon]') ??
      tile.querySelector<HTMLElement>('.tile-header') ??
      tile
    activeGlide.current?.()
    activeGlide.current = glideToTarget(stageRef.current, target, getTeacherSprite(), freeMode)
  }, [pulse?.key])

  useEffect(() => () => activeGlide.current?.(), [])

  const bindTileRef = (id: string) => (el: HTMLElement | null) => {
    if (el) tileEls.current.set(id, el)
    else tileEls.current.delete(id)
  }

  const startMove = (mod: WorkspaceModule, e: ReactPointerEvent<HTMLElement>) => {
    const stage = stageRef.current
    if (!stage || !freeMode) return
    e.preventDefault()
    const rect = stage.getBoundingClientRect()
    const vw = Math.max(1, rect.width)
    const vh = Math.max(1, rect.height)
    const startFrame = mod.frame ?? snapPresetFrame('center')
    const startX = e.clientX
    const startY = e.clientY
    let latestFrame = startFrame
    let latestSnap: WindowSnapPreset | null = null
    let started = false

    const onMove = (ev: PointerEvent) => {
      const dxPx = ev.clientX - startX
      const dyPx = ev.clientY - startY
      if (!started) {
        if (Math.hypot(dxPx, dyPx) < DRAG_THRESHOLD) return
        started = true
        setOrder((prev) => [...prev.filter((id) => id !== mod.id), mod.id])
      }
      latestFrame = clampFrame({
        x: startFrame.x + dxPx / vw,
        y: startFrame.y + dyPx / vh,
        w: startFrame.w,
        h: startFrame.h,
      })
      const pointerX = ev.clientX - rect.left
      const pointerY = ev.clientY - rect.top
      latestSnap = detectEdgeSnapZone(pointerX, pointerY, pointerX, pointerY, vw, vh)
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

  // Helper to get a module's live pixel rect (accounting for active drag or maximized mode).
  const rectOf = (mod: WorkspaceModule) => {
    if (maximizedId === mod.id) {
      return { left: 14, top: 12, width: Math.max(300, size.w - 28), height: Math.max(240, size.h - 90) }
    }
    const frame = liveDrag?.moduleId === mod.id ? liveDrag.frame : (mod.frame ?? snapPresetFrame('center'))
    return frameToPixels(frame, size.w, size.h)
  }

  // Compute continuous position for the ONE single teacher sprite across all states.
  const showGlobalDialog = !teacherBusy && !!teacherBubble && !teacherCollapsed
  const teacherDockMode: 'module-busy' | 'global-busy' | 'global-dialog' | 'beacon' =
    teacherBusy && busyHostMod
      ? 'module-busy'
      : teacherBusy
        ? 'global-busy'
        : showGlobalDialog
          ? 'global-dialog'
          : 'beacon'

  const teacherTracksDrag =
    !!liveDrag &&
    ((teacherDockMode === 'module-busy' && busyHostMod?.id === liveDrag.moduleId) ||
      (teacherDockMode === 'beacon' && beaconAnchor?.hostModuleId === liveDrag.moduleId))

  const teacherPos = (() => {
    if (!freeMode) return { x: 16, y: 12, w: undefined as number | undefined }
    if (teacherDockMode === 'module-busy' && busyHostMod) {
      const px = rectOf(busyHostMod)
      return {
        x: Math.max(14, px.left + 14),
        y: Math.max(16, px.top + px.height - 54),
        w: Math.min(340, Math.max(220, px.width - 28)),
      }
    }
    if (teacherDockMode === 'global-busy') {
      const w = Math.min(320, size.w - 36)
      return {
        x: Math.max(16, Math.round((size.w - w) / 2)),
        y: Math.max(20, size.h - 126),
        w,
      }
    }
    if (teacherDockMode === 'global-dialog') {
      const w = Math.min(480, size.w - 36)
      return {
        x: Math.max(16, Math.round((size.w - w) / 2)),
        y: Math.max(20, size.h - 148),
        w,
      }
    }
    // Idle beacon: smoothly perches on the active action item / teacher note of the focused module.
    if (beaconAnchor) {
      const host = moduleMap.get(beaconAnchor.hostModuleId)
      if (host) {
        const px = rectOf(host)
        const rawX = px.left + beaconAnchor.offsetX
        const rawY = px.top + beaconAnchor.offsetY
        return {
          x: Math.max(6, Math.min(size.w - 44, rawX)),
          y: Math.max(6, Math.min(size.h - 108, rawY)),
          w: undefined,
        }
      }
    }
    return {
      x: Math.max(16, Math.round(size.w / 2 - 19)),
      y: Math.max(20, Math.round(size.h * 0.24)),
      w: undefined,
    }
  })()

  const snapGhostPixels = liveDrag?.snap ? frameToPixels(snapPresetFrame(liveDrag.snap), size.w, size.h) : null

  const roamingTeacher = (
    <div
      ref={teacherRef}
      data-spatial-card="teacher"
      data-teacher-mode={teacherDockMode}
      className={
        'roaming-teacher mode-' +
        teacherDockMode +
        (teacherBusy ? ' thinking' : '') +
        (teacherDockMode === 'beacon' ? ' collapsed' : '') +
        (teacherTracksDrag ? ' tracking-drag' : '') +
        (liveDrag ? ' drag-passthrough' : '')
      }
      style={
        freeMode
          ? {
              width: teacherPos.w ? teacherPos.w + 'px' : 'auto',
              transform: `translate3d(${Math.round(teacherPos.x)}px, ${Math.round(teacherPos.y)}px, 0)`,
            }
          : undefined
      }
    >
      {teacherBusy ? (
        <div className="roaming-shell">
          <TeacherStatus stage={teacherStage} />
        </div>
      ) : showGlobalDialog ? (
        <div className="roaming-shell roaming-global-pill">
          <div className="roaming-actions">
            <button
              type="button"
              className="roaming-hide"
              aria-label="Hide teacher notice"
              title="Dismiss notice"
              onClick={() => setTeacherCollapsed(true)}
            >
              <X />
            </button>
          </div>
          <div className="teacher-turn live-sprite">
            <span className="teacher-sprite alive" aria-hidden="true">
              <Sparkles />
            </span>
            <div className="teacher-bubble">{teacherBubble}</div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="teacher-sprite alive sprite-toggle beacon-orb"
          aria-label={teacherBubble ? 'Show teacher notice' : (beaconAnchor?.label ?? 'Teacher ready')}
          title={teacherBubble ? 'Show teacher notice' : (beaconAnchor?.label ?? 'Teacher ready')}
          onClick={() => {
            if (teacherBubble) setTeacherCollapsed(false)
          }}
        >
          <Sparkles />
        </button>
      )}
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
            const activeFrame =
              liveDrag?.moduleId === mod.id ? liveDrag.frame : (mod.frame ?? snapPresetFrame('center'))
            const px = frameToPixels(activeFrame, size.w, size.h)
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

      {roamingTeacher}
      {minimizedTray}
    </div>
  )
}
