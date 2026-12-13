import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { leafIds, type SnapZone, type SplitPath } from '../app'
import type { TileNode, WorkspaceModule } from '../contracts'
import { assemble, glideToTarget } from './assembly'

export type PulseTarget = {
  moduleId: string
  target?: string | number
  key: string
}

export function TiledWorkspace({
  layout,
  modules,
  maximizedId,
  arrivals,
  onArrivalConsumed,
  pulse,
  teacherHomeRef,
  onResize,
  emptyState,
  renderTile,
}: {
  layout: TileNode | undefined
  modules: WorkspaceModule[]
  maximizedId?: string
  arrivals: string[]
  onArrivalConsumed: (moduleId: string) => void
  pulse?: PulseTarget
  teacherHomeRef?: RefObject<HTMLElement | null>
  onResize: (path: SplitPath, ratio: number) => void
  emptyState: ReactNode
  renderTile: (
    mod: WorkspaceModule,
    opts: {
      canDrag: boolean
      tileRef: (el: HTMLElement | null) => void
    },
  ) => ReactNode
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const tileEls = useRef<Map<string, HTMLElement>>(new Map())
  const [vw, setVw] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1280))

  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const update = () => {
      const next = el.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280)
      if (next > 0) setVw(next)
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const wide = vw >= 920
  const moduleMap = new Map(modules.map((m) => [m.id, m]))
  const orderedIds = leafIds(layout)
  const openCount = orderedIds.length

  // Play the teacher sprite's module-building reveal once per newly arrived tile.
  const activeBuilds = useRef<Map<string, () => void>>(new Map())
  useLayoutEffect(() => {
    if (!arrivals.length) return
    for (const id of arrivals) {
      const el = tileEls.current.get(id)
      if (!el) continue
      activeBuilds.current.get(id)?.()
      const finish = assemble(el, {
        content: el.querySelector<HTMLElement>('.tile-body'),
        home: teacherHomeRef?.current ?? undefined,
        fly: wide,
      })
      activeBuilds.current.set(id, finish)
      onArrivalConsumed(id)
    }
  }, [arrivals.join(','), openCount, wide])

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
    const target =
      (pulse.target !== undefined
        ? tile.querySelector<HTMLElement>(
            `[data-anchor-target="${CSS.escape?.(String(pulse.target)) ?? String(pulse.target)}"], [data-anchor-id="${CSS.escape?.(String(pulse.target)) ?? String(pulse.target)}"]`,
          )
        : null) ??
      tile.querySelector<HTMLElement>('.module-note') ??
      tile.querySelector<HTMLElement>('.tile-header') ??
      tile
    activeGlide.current?.()
    activeGlide.current = glideToTarget(stageRef.current, target, teacherHomeRef?.current, wide)
  }, [pulse?.key])

  useEffect(() => () => activeGlide.current?.(), [])

  const bindTileRef = (id: string) => (el: HTMLElement | null) => {
    if (el) tileEls.current.set(id, el)
    else tileEls.current.delete(id)
  }

  if (!layout || openCount === 0) {
    return (
      <div ref={stageRef} className="tiled-workspace empty">
        {emptyState}
      </div>
    )
  }

  if (maximizedId && moduleMap.has(maximizedId)) {
    const mod = moduleMap.get(maximizedId)!
    return (
      <div ref={stageRef} className="tiled-workspace maximized-mode">
        {renderTile(mod, { canDrag: false, tileRef: bindTileRef(mod.id) })}
      </div>
    )
  }

  if (!wide) {
    return (
      <div ref={stageRef} className="tiled-workspace stacked">
        {orderedIds.map((id) => {
          const mod = moduleMap.get(id)
          if (!mod) return null
          return (
            <div key={mod.id} className="tile-stack-item">
              {renderTile(mod, { canDrag: false, tileRef: bindTileRef(mod.id) })}
            </div>
          )
        })}
      </div>
    )
  }

  function renderNode(node: TileNode, path: SplitPath): ReactNode {
    if (node.kind === 'leaf') {
      const mod = moduleMap.get(node.moduleId)
      if (!mod) return null
      return (
        <div key={mod.id} className="tile-leaf">
          {renderTile(mod, { canDrag: openCount > 1, tileRef: bindTileRef(mod.id) })}
        </div>
      )
    }

    const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      const container = e.currentTarget.parentElement
      if (!container) return
      e.preventDefault()
      const rect = container.getBoundingClientRect()
      const handle = e.currentTarget
      handle.setPointerCapture?.(e.pointerId)
      const onMove = (ev: PointerEvent) => {
        const nextRatio =
          node.direction === 'row'
            ? (ev.clientX - rect.left) / Math.max(1, rect.width)
            : (ev.clientY - rect.top) / Math.max(1, rect.height)
        onResize(path, nextRatio)
      }
      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    }

    return (
      <div
        key={path.join('-') || 'root'}
        className={'tile-split tile-split-' + node.direction}
      >
        <div className="tile-branch" style={{ flex: `${node.ratio} 1 0` }}>
          {renderNode(node.first, [...path, 'first'])}
        </div>
        <div
          className={'tile-sash tile-sash-' + node.direction}
          role="separator"
          tabIndex={0}
          aria-orientation={node.direction === 'row' ? 'vertical' : 'horizontal'}
          aria-label="Resize tiles"
          aria-valuemin={22}
          aria-valuemax={78}
          aria-valuenow={Math.round(node.ratio * 100)}
          onPointerDown={startResize}
          onKeyDown={(e) => {
            const dec = node.direction === 'row' ? 'ArrowLeft' : 'ArrowUp'
            const inc = node.direction === 'row' ? 'ArrowRight' : 'ArrowDown'
            if (e.key === dec) {
              e.preventDefault()
              onResize(path, node.ratio - 0.04)
            } else if (e.key === inc) {
              e.preventDefault()
              onResize(path, node.ratio + 0.04)
            }
          }}
        />
        <div className="tile-branch" style={{ flex: `${1 - node.ratio} 1 0` }}>
          {renderNode(node.second, [...path, 'second'])}
        </div>
      </div>
    )
  }

  return (
    <div ref={stageRef} className="tiled-workspace">
      {renderNode(layout, [])}
    </div>
  )
}
