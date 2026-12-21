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
import { autoFitFrames, clampDeskMain, deskLayout, DESK, round4, sideShareFloor } from '../app'
import type { DeskSplit, ModuleFrame, WorkspaceModule } from '../contracts'
import {
  INITIAL_TEACHER_PRESENCE,
  reduceTeacherPresence,
  resolveTeacherLayout,
  type PixelRect,
  type TeacherBehavior,
} from './teacherPresence'
import { assemble, glideToTarget } from './assembly'
import { TeacherStatusBubble } from './TeacherStatus'

export type PulseTarget = {
  moduleId: string
  target?: string | number
  key: string
}

function frameToPixels(f: ModuleFrame, vw: number, vh: number): PixelRect {
  const width = Math.max(Math.min(vw - 24, 300), Math.round(f.w * vw))
  // Height is the frame's own share of the stage. A fixed floor made stacked side cards
  // overlap when three of them shared a short stage: the extra pixels had nowhere to go.
  const height = Math.round(f.h * vh)
  return {
    left: Math.max(8, Math.min(vw - width - 8, Math.round(f.x * vw))),
    top: Math.max(8, Math.min(vh - height - 8, Math.round(f.y * vh))),
    width,
    height,
  }
}

type Layout = NonNullable<ReturnType<typeof deskLayout>>

const asSplit = (layout: Layout, shares: number[], main = layout.main): DeskSplit => ({
  main,
  sides: [...shares],
})

const escapeCss = (value: string) =>
  typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value

const cardLabel = (mod?: WorkspaceModule) =>
  mod?.kind === 'activity' && mod.tool.kind === 'beat' ? 'Beat' : (mod?.title ?? 'Main')

const windowSize = () => ({
  w: typeof window !== 'undefined' ? window.innerWidth : 1280,
  h: typeof window !== 'undefined' ? Math.max(540, window.innerHeight - 110) : 720,
})

const u = (n: number) => n + 'px'

type DragHandle = {
  move: (event: { clientX: number; clientY: number }) => void
  end: (event?: { clientX: number; clientY: number }, commit?: boolean) => void
}

type DeskDivider = {
  k: 'col' | 'row'
  i: number
  a: number
  b: number
  n: number
  l: string
  t: string
  s: CSSProperties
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

  const [size, setSize] = useState(windowSize)
  const lastSize = useRef(size)
  // True for one painted frame after a stage-size change: cards jump to their new pixels
  // instead of sliding, because the desk layout did not change. Opening or closing a card
  // still animates, since that changes the layout key rather than the stage size alone.
  const [sizeOnly, setSizeOnly] = useState(false)
  const [order, setOrder] = useState<string[]>([])
  const [noticeDismissed, setNoticeDismissed] = useState(false)
  const [presence, dispatchPresence] = useReducer(reduceTeacherPresence, INITIAL_TEACHER_PRESENCE)

  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const update = () => {
      const fallback = windowSize()
      const w = el.clientWidth || fallback.w
      const h = el.clientHeight || fallback.h
      if (!(w > 0 && h > 0)) return
      const prev = lastSize.current
      if (prev.w === w && prev.h === h) return
      lastSize.current = { w, h }
      setSizeOnly(true)
      setSize({ w, h })
    }
    update()
    const ro = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    ro?.observe(el)
    window.addEventListener('resize', update)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])

  useEffect(() => {
    if (!sizeOnly) return
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setSizeOnly(false))
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [sizeOnly, size])

  // The desk lays itself out from what is open, so subjects saved with hand-placed frames tidy up too.
  const visibleModules = autoFitFrames(modules, split).filter((m) => m.open && !m.minimized)
  const visibleIdsKey = visibleModules.map((m) => m.id).join(',')
  const freeMode = size.w >= 900
  const moduleMap = new Map(visibleModules.map((m) => [m.id, m]))
  const maximizedMod = maximizedId ? moduleMap.get(maximizedId) : undefined
  const layout = freeMode && !maximizedMod ? deskLayout(visibleModules, split) : undefined
  const layoutKey = JSON.stringify(layout)

  // A drag previews a shape for the layout it began in; if cards open or close, the desk
  // maximizes, or the breakpoint flips mid-drag, end it without committing.
  useLayoutEffect(() => {
    dragRef.current?.end()
  }, [layoutKey, freeMode, maximizedId])

  // Keep stacking order in sync with visible modules and promote focused module to front.
  useEffect(() => {
    setOrder((prev) => {
      const ids = visibleModules.map((m) => m.id)
      const kept = prev.filter((id) => ids.includes(id))
      for (const id of ids) if (!kept.includes(id)) kept.push(id)
      return focusedId && ids.includes(focusedId) && kept.at(-1) !== focusedId
        ? [...kept.filter((id) => id !== focusedId), focusedId]
        : kept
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
    tile.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    const target =
      tile.querySelector<HTMLElement>(`[data-note-id="${escapeCss(pulse.key)}"]`) ??
      (pulse.target !== undefined
        ? tile.querySelector<HTMLElement>(
            `[data-anchor-target="${escapeCss(String(pulse.target))}"], [data-anchor-id="${escapeCss(String(pulse.target))}"]`,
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
    const key = event.key
    const col = kind === 'col'
    const dir = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : key === 'ArrowRight' || key === 'ArrowDown' ? 1 : 0
    const end = key === 'Home' ? -1 : key === 'End' ? 1 : 0
    if ((!dir && !end) || (col ? key === 'ArrowUp' || key === 'ArrowDown' : key === 'ArrowLeft' || key === 'ArrowRight')) return
    if (!layout || !onSplitChange) return
    event.preventDefault()
    if (col) {
      const main = end ? (end < 0 ? DESK.lo : DESK.hi) : clampDeskMain(layout.main + dir * DESK.st)
      if (main !== layout.main) onSplitChange({ ...layout.split, main })
      return
    }
    const shares = layout.shares
    const budget = shares[index]! + shares[index + 1]!
    const floor = sideShareFloor(layout.ids.length)
    const max = budget - floor
    const upper = round4(end ? (end < 0 ? floor : max) : Math.min(max, Math.max(floor, shares[index]! + dir * DESK.st)))
    if (upper === shares[index]) return
    const next = [...shares]
    next[index] = upper
    next[index + 1] = round4(budget - upper)
    onSplitChange(asSplit(layout, next))
  }

  const dividerReset = (kind: 'col' | 'row') => {
    if (!layout || !onSplitChange) return
    if (kind === 'col') return onSplitChange({ ...layout.split, main: layout.def })
    const count = layout.ids.length
    const equal = round4(1 / count)
    onSplitChange(asSplit(layout, layout.ids.map((_, i) => (i === count - 1 ? round4(1 - equal * i) : equal))))
  }

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>, kind: 'col' | 'row', index: number) => {
    const stage = stageRef.current
    if (!layout || event.button !== 0 || dragRef.current || !stage) return
    event.preventDefault()
    event.stopPropagation()
    const handle = event.currentTarget
    const width = stage.clientWidth || size.w
    const height = stage.clientHeight || size.h
    const col = kind === 'col'
    const base = layout
    const span = col ? DESK.w * width : (DESK.h - DESK.gy * (base.ids.length - 1)) * height
    if (!(span > 0)) return
    const floor = col ? 0 : sideShareFloor(base.ids.length)
    const budget = col ? 1 : base.shares[index]! + base.shares[index + 1]!
    const rowNodes = col
      ? []
      : base.ids
          .slice(index, index + 2)
          .map((id) => stage.querySelector<HTMLElement>(`[data-id="${escapeCss(id)}"]`))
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
        : round4(Math.min(budget - floor, Math.max(floor, startShare + (y - startY) / span)))
    const finish = (ev?: { clientX?: number; clientY?: number }, commit = false) => {
      dragRef.current = undefined
      abort.abort()
      if (frame) cancelAnimationFrame(frame)
      if (commit) {
        const share = shareAt(ev?.clientX ?? px, ev?.clientY ?? py)
        if (share !== startShare) {
          if (col) onSplitChange?.(asSplit(base, base.shares, share))
          else {
            const shares = [...base.shares]
            shares[index] = share
            shares[index + 1] = round4(budget - share)
            onSplitChange?.(asSplit(base, shares))
          }
        }
      }
      stage.classList.remove('rz', 'rz-x', 'rz-y')
      stage.style.removeProperty('--dz')
      handle.removeAttribute('data-dragging')
      for (const node of stage.querySelectorAll('[data-dr]')) node.removeAttribute('data-dr')
    }
    const move = (ev: { clientX: number; clientY: number }) => {
      px = ev.clientX
      py = ev.clientY
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const share = shareAt(px, py)
        stage.style.setProperty('--dz', u((share - startShare) * span))
      })
    }
    dragRef.current = { move, end: finish }
    handle.setAttribute('data-dragging', '')
    const options = { signal: abort.signal }
    const cancel = () => finish()
    window.addEventListener('pointermove', move, options)
    window.addEventListener('pointerup', (ev) => finish(ev, true), options)
    window.addEventListener('pointercancel', cancel, options)
    window.addEventListener('blur', cancel, options)
    handle.addEventListener('lostpointercapture', cancel, options)
    rowNodes.forEach((node, i) => node?.setAttribute('data-dr', i ? 'down' : 'up'))
    handle.focus()
    handle.setPointerCapture?.(event.pointerId)
    stage.classList.add('rz', col ? 'rz-x' : 'rz-y')
  }

  const bindTileRef = (id: string) => (el: HTMLElement | null) => {
    el ? tileEls.current.set(id, el) : tileEls.current.delete(id)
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
  const { perch, bubblePlacement, bubbleMaxWidth, x, y } = teacherLayout
  const showGlobalNotice = !teacherBusy && !!teacherBubble && !noticeDismissed
  const thinking = teacherBusy ? ' thinking' : ''
  const bubbleStyle = freeMode ? { maxWidth: u(bubbleMaxWidth) } : undefined

  // Single continuous teacher actor: rests at Home, visits a module socket while working on it,
  // and performs brief bounded gestures without cloning or teleporting on click.
  const teacherPresence = (
    <div
      data-teacher-phase={presence.phase}
      data-teacher-perch={perch.kind}
      className={
        'teacher-presence phase-' +
        presence.phase +
        ' perch-' +
        perch.kind +
        ' placement-' +
        bubblePlacement +
        thinking
      }
      style={freeMode ? { transform: `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)` } : undefined}
    >
      <span className={'teacher-sprite alive' + thinking} aria-hidden="true">
        <Sparkles />
      </span>

      {teacherBusy ? (
        <div className="teacher-presence-bubble teacher-status-card" style={bubbleStyle}>
          <TeacherStatusBubble stage={teacherStage || 'Thinking'} since={teacherSince || undefined} />
        </div>
      ) : showGlobalNotice ? (
        <div className="teacher-presence-bubble teacher-notice-card" style={bubbleStyle}>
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

  const leftMod = layout && moduleMap.get(layout.left)
  const sideMods = layout ? layout.ids.map((id) => moduleMap.get(id)!) : []
  const dividers: DeskDivider[] = []
  if (layout) {
    const leftRect = leftMod ? moduleRects.get(leftMod.id) : undefined
    const firstSideRect = sideMods[0] ? moduleRects.get(sideMods[0].id) : undefined
    if (leftMod && leftRect && firstSideRect) {
      const main = Math.round(layout.main * 100)
      dividers.push({
        k: 'col',
        i: 0,
        a: Math.round(DESK.lo * 100),
        b: Math.round(DESK.hi * 100),
        n: main,
        l: 'Resize columns',
        t: `${cardLabel(leftMod)} ${main}%, side ${100 - main}%`,
        // The handle sits on the live pixels the cards occupy, half way across the gap, so
        // it lines up with the edges even when a narrow stage clamps a card's width.
        s: {
          left: u(Math.round((leftRect.left + leftRect.width + firstSideRect.left) / 2)),
          top: u(leftRect.top),
          height: u(leftRect.height),
        },
      })
    }
    const floor = sideShareFloor(layout.ids.length)
    sideMods.slice(0, -1).forEach((upperMod, index) => {
      const upperRect = moduleRects.get(upperMod.id)
      const lowerMod = sideMods[index + 1]
      const lowerRect = lowerMod ? moduleRects.get(lowerMod.id) : undefined
      if (!upperRect || !lowerRect) return
      const budget = layout.shares[index]! + layout.shares[index + 1]!
      const named = (at: number) => {
        const title = sideMods[at]!.title
        return sideMods.filter((mod) => mod.title === title).length > 1 ? `${title} (${at + 1})` : title
      }
      const a = named(index)
      const b = named(index + 1)
      const upperShare = Math.round(layout.shares[index]! * 100)
      const lowerShare = Math.round(layout.shares[index + 1]! * 100)
      dividers.push({
        k: 'row',
        i: index,
        a: Math.round(floor * 100),
        b: Math.round((budget - floor) * 100),
        n: upperShare,
        l: `Resize between ${a} and ${b}`,
        t: `${a} ${upperShare}%, ${b} ${lowerShare}%`,
        s: {
          left: u(upperRect.left),
          top: u(Math.round((upperRect.top + upperRect.height + lowerRect.top) / 2)),
          width: u(upperRect.width),
        },
      })
    })
  }

  const renderDeskWindow = (mod: WorkspaceModule) => {
    const px = moduleRects.get(mod.id)!
    const left = px.left + 'px'
    const top = px.top + 'px'
    const width = px.width + 'px'
    const height = px.height + 'px'
    return (
      <div
        key={mod.id}
        className="desk-window"
        data-id={mod.id}
        data-dc={layout && (mod.id === layout.left ? 'left' : 'right')}
        style={
          {
            left,
            top,
            width,
            height,
            zIndex: 2 + Math.max(0, order.indexOf(mod.id)),
            '--bx': left,
            '--by': top,
            '--bw': width,
            '--bh': height,
          } as CSSProperties
        }
      >
        {renderTile(mod, { freeMode: true, tileRef: bindTileRef(mod.id) })}
      </div>
    )
  }

  const renderDivider = (divider: DeskDivider) => (
    <div
      key={divider.k + divider.i}
      className={'desk-divider ' + divider.k}
      role="separator"
      aria-orientation={divider.k === 'col' ? 'vertical' : 'horizontal'}
      aria-label={divider.l}
      aria-valuemin={divider.a}
      aria-valuemax={divider.b}
      aria-valuenow={divider.n}
      aria-valuetext={divider.t}
      tabIndex={0}
      style={divider.s}
      onPointerDown={(event) => startDrag(event, divider.k, divider.i)}
      onKeyDown={(event) => dividerKey(event, divider.k, divider.i)}
      onDoubleClick={() => dividerReset(divider.k)}
    />
  )

  const deskOrder =
    layout && leftMod
      ? [
          renderDeskWindow(leftMod),
          ...dividers.filter((divider) => divider.k === 'col').map(renderDivider),
          ...sideMods.flatMap((mod, index) => {
            const row = dividers.find((divider) => divider.k === 'row' && divider.i === index)
            return row ? [renderDeskWindow(mod), renderDivider(row)] : [renderDeskWindow(mod)]
          }),
        ]
      : null

  return (
    <div
      ref={stageRef}
      className={
        'study-board desk-stage' +
        (visibleModules.length === 0 ? ' empty' : '') +
        (freeMode ? ' free' : ' stacked')
      }
      data-size-change={sizeOnly ? '' : undefined}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !dragRef.current) return
        event.preventDefault()
        event.stopPropagation()
        dragRef.current.end()
      }}
    >
      {visibleModules.length === 0 ? (
        <div className="desk-empty-wrap">{emptyState}</div>
      ) : maximizedMod ? (
        <div className="desk-maximized-wrap">
          {renderTile(maximizedMod, { freeMode: false, tileRef: bindTileRef(maximizedMod.id) })}
        </div>
      ) : freeMode ? (
        deskOrder ?? visibleModules.map(renderDeskWindow)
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
