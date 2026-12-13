import type { WindowSnapPreset } from '../app'

export type PixelRect = {
  left: number
  top: number
  width: number
  height: number
}

export type ViewportSize = {
  w: number
  h: number
}

/**
 * Closed set of named perches the single teacher sprite may occupy.
 * Resting positions are derived purely from viewport + window-frame math,
 * never from scraping inner scrollable DOM elements.
 */
export type TeacherPerch =
  | { kind: 'home' }
  | { kind: 'module-socket'; moduleId: string }

/**
 * Extensible catalog of bounded, interruptible gestures the sprite can perform
 * before settling cleanly back onto its resting perch.
 */
export type TeacherBehavior =
  | { kind: 'assemble'; moduleId: string }
  | { kind: 'point'; moduleId: string; target?: string | number; key: string }
  | { kind: 'update'; moduleId: string; key: string }

export type TeacherPresenceState =
  | { phase: 'idle'; perch: { kind: 'home' } }
  | { phase: 'thinking'; scope: 'global' | { moduleId: string }; stage: string; perch: TeacherPerch }
  | { phase: 'performing'; behavior: TeacherBehavior; perch: TeacherPerch; seq: number }

export type TeacherPresenceEvent =
  | { type: 'TURN_START'; scope: 'global' | { moduleId: string }; stage: string; moduleVisible?: boolean }
  | { type: 'TURN_STAGE'; stage: string }
  | { type: 'TURN_END' }
  | { type: 'PERFORM_START'; behavior: TeacherBehavior; seq: number; dragging?: boolean; reducedMotion?: boolean }
  | { type: 'PERFORM_FINISH'; seq: number }
  | { type: 'USER_DRAG_START' }
  | { type: 'MODULE_HIDDEN'; moduleId: string }

export const INITIAL_TEACHER_PRESENCE: TeacherPresenceState = {
  phase: 'idle',
  perch: { kind: 'home' },
}

export function reduceTeacherPresence(
  state: TeacherPresenceState,
  event: TeacherPresenceEvent,
): TeacherPresenceState {
  switch (event.type) {
    case 'TURN_START': {
      const perch: TeacherPerch =
        event.scope !== 'global' && event.moduleVisible !== false
          ? { kind: 'module-socket', moduleId: event.scope.moduleId }
          : { kind: 'home' }
      return {
        phase: 'thinking',
        scope: event.scope,
        stage: event.stage,
        perch,
      }
    }
    case 'TURN_STAGE': {
      if (state.phase !== 'thinking') return state
      if (state.stage === event.stage) return state
      return { ...state, stage: event.stage }
    }
    case 'TURN_END': {
      if (state.phase !== 'thinking') return state
      return INITIAL_TEACHER_PRESENCE
    }
    case 'PERFORM_START': {
      // Thinking and active learner drags always take precedence over decorative gestures.
      if (state.phase === 'thinking' || event.dragging || event.reducedMotion) return state
      return {
        phase: 'performing',
        behavior: event.behavior,
        perch: { kind: 'home' },
        seq: event.seq,
      }
    }
    case 'PERFORM_FINISH': {
      if (state.phase !== 'performing' || state.seq !== event.seq) return state
      return INITIAL_TEACHER_PRESENCE
    }
    case 'USER_DRAG_START': {
      // Learner window drags cancel any transient gesture immediately,
      // while keeping a thinking sprite locked to its module socket.
      if (state.phase === 'performing') return INITIAL_TEACHER_PRESENCE
      return state
    }
    case 'MODULE_HIDDEN': {
      if (
        state.phase === 'thinking' &&
        state.perch.kind === 'module-socket' &&
        state.perch.moduleId === event.moduleId
      ) {
        return { ...state, perch: { kind: 'home' } }
      }
      if (state.phase === 'performing' && state.behavior.moduleId === event.moduleId) {
        return INITIAL_TEACHER_PRESENCE
      }
      return state
    }
  }
}

export type TeacherLayout = {
  /** Top-left coordinate of the sprite anchor box in stage pixels. */
  x: number
  y: number
  /** Perch actually resolved after fallback checks. */
  perch: TeacherPerch
  /** Module ID whose live drag/resize this sprite must track 1:1 with zero transition lag. */
  tracksModuleId: string | null
  /** Maximum width for any attached status/notice bubble anchored to the sprite. */
  bubbleMaxWidth: number
  /** Direction the notice/status bubble expands from the sprite orb. */
  bubblePlacement: 'above-right' | 'inline-right'
}

export const SPRITE_SIZE = 38
const HOME_COMPOSER_MAX_W = 704
const HOME_COMPOSER_GAP = 14
const HOME_BOTTOM_OFFSET = 58
const MODULE_SOCKET_PAD_X = 14
const MODULE_SOCKET_BOTTOM_OFFSET = 54

/**
 * Pure geometry resolver for the single teacher sprite.
 * Invariant: showing/hiding a global notice NEVER moves the sprite's Home `(x, y)`.
 */
export function resolveTeacherLayout(
  state: TeacherPresenceState,
  viewport: ViewportSize,
  moduleRects: ReadonlyMap<string, PixelRect>,
  freeMode: boolean,
): TeacherLayout {
  const vw = Math.max(320, viewport.w)
  const vh = Math.max(320, viewport.h)

  if (!freeMode) {
    return {
      x: 14,
      y: 12,
      perch: { kind: 'home' },
      tracksModuleId: null,
      bubbleMaxWidth: Math.max(220, vw - 84),
      bubblePlacement: 'inline-right',
    }
  }

  // Module-scoped thinking perches cleanly inside the module's reserved bottom-left busy dock.
  if (state.phase === 'thinking' && state.perch.kind === 'module-socket') {
    const rect = moduleRects.get(state.perch.moduleId)
    if (rect) {
      const x = Math.max(14, Math.min(vw - 234, rect.left + MODULE_SOCKET_PAD_X))
      const y = Math.max(16, Math.min(vh - 104, rect.top + rect.height - MODULE_SOCKET_BOTTOM_OFFSET))
      return {
        x,
        y,
        perch: state.perch,
        tracksModuleId: state.perch.moduleId,
        bubbleMaxWidth: Math.min(340, Math.max(200, rect.width - 70)),
        bubblePlacement: 'inline-right',
      }
    }
  }

  // Permanent Home perch: sits calmly immediately to the left of the floating composer pill,
  // vertically aligned with it, clear of module windows and the bottom-right minimized tray.
  const composerW = Math.min(HOME_COMPOSER_MAX_W, Math.max(360, vw - 148))
  const composerLeft = Math.round((vw - composerW) / 2)
  const x = Math.max(16, composerLeft - SPRITE_SIZE - HOME_COMPOSER_GAP)
  const y = Math.max(16, vh - HOME_BOTTOM_OFFSET)

  return {
    x,
    y,
    perch: { kind: 'home' },
    tracksModuleId: null,
    bubbleMaxWidth: Math.min(460, Math.max(240, vw - x - 32)),
    bubblePlacement: 'above-right',
  }
}

/**
 * Overshoot-based edge snapping: touching a desk wall never snaps by itself.
 * The learner must push past the resting wall by `SNAP_PUSH_PX` before a snap activates.
 */
export const SNAP_PUSH_PX = 28
export const SNAP_CORNER_SECONDARY_PX = 12

export function detectEdgeSnapZone(
  rawLeft: number,
  rawTop: number,
  rawRight: number,
  rawBottom: number,
  vw: number,
  vh: number,
  // Where the card started the drag. A card already resting past a wall (short desks, low frames)
  // only counts what the learner pushes beyond that, so a sideways push never reads as a corner.
  start?: { left: number; top: number; right: number; bottom: number },
): WindowSnapPreset | null {
  // Match clampFrame's resting walls (PAD_X = 0.018, PAD_TOP = 0.02, composer wall = vh - 86).
  const leftWall = Math.max(8, Math.round(0.018 * vw))
  const rightWall = vw - leftWall
  const topWall = Math.max(8, Math.round(0.02 * vh))
  const bottomWall = Math.max(topWall + 120, vh - 86)

  const overLeft = Math.min(leftWall, start?.left ?? leftWall) - rawLeft
  const overRight = rawRight - Math.max(rightWall, start?.right ?? rightWall)
  const overTop = Math.min(topWall, start?.top ?? topWall) - rawTop
  const overBottom = rawBottom - Math.max(bottomWall, start?.bottom ?? bottomWall)

  const pushLeft = overLeft >= SNAP_PUSH_PX
  const pushRight = overRight >= SNAP_PUSH_PX
  const pushTop = overTop >= SNAP_PUSH_PX
  const pushBottom = overBottom >= SNAP_PUSH_PX

  if ((pushLeft && overTop >= SNAP_CORNER_SECONDARY_PX) || (pushTop && overLeft >= SNAP_CORNER_SECONDARY_PX)) {
    return 'top-left'
  }
  if ((pushRight && overTop >= SNAP_CORNER_SECONDARY_PX) || (pushTop && overRight >= SNAP_CORNER_SECONDARY_PX)) {
    return 'top-right'
  }
  if ((pushLeft && overBottom >= SNAP_CORNER_SECONDARY_PX) || (pushBottom && overLeft >= SNAP_CORNER_SECONDARY_PX)) {
    return 'bottom-left'
  }
  if ((pushRight && overBottom >= SNAP_CORNER_SECONDARY_PX) || (pushBottom && overRight >= SNAP_CORNER_SECONDARY_PX)) {
    return 'bottom-right'
  }

  if (pushLeft) return 'left'
  if (pushRight) return 'right'
  if (pushTop) return 'top'
  if (pushBottom) return 'bottom'
  return null
}
