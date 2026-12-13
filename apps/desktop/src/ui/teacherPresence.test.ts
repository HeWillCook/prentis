import { expect, test } from 'vitest'
import {
  INITIAL_TEACHER_PRESENCE,
  SNAP_PUSH_PX,
  SPRITE_SIZE,
  detectEdgeSnapZone,
  reduceTeacherPresence,
  resolveTeacherLayout,
  type PixelRect,
} from './teacherPresence'

const viewport = { w: 1280, h: 760 }

test('idle sprite rests consistently at Home and does not move when modules open or change', () => {
  const empty = resolveTeacherLayout(INITIAL_TEACHER_PRESENCE, viewport, new Map(), true)
  const rects = new Map<string, PixelRect>([
    ['m1', { left: 24, top: 18, width: 580, height: 600 }],
    ['m2', { left: 640, top: 18, width: 580, height: 600 }],
  ])
  const withModules = resolveTeacherLayout(INITIAL_TEACHER_PRESENCE, viewport, rects, true)

  expect(empty.perch).toEqual({ kind: 'home' })
  expect(withModules).toEqual(empty)
  expect(empty.x).toBeGreaterThanOrEqual(16)
  expect(empty.x + SPRITE_SIZE).toBeLessThan(viewport.w)
  expect(empty.y).toBeGreaterThan(0)
  expect(empty.y + SPRITE_SIZE).toBeLessThan(viewport.h)
  expect(empty.tracksModuleId).toBeNull()
})

test('module-scoped thinking docks to the module socket and tracks it 1:1 during drag, then returns Home', () => {
  const thinking = reduceTeacherPresence(INITIAL_TEACHER_PRESENCE, {
    type: 'TURN_START',
    scope: { moduleId: 'm1' },
    stage: 'Thinking',
  })
  expect(thinking.phase).toBe('thinking')
  expect(thinking.perch).toEqual({ kind: 'module-socket', moduleId: 'm1' })

  const before = resolveTeacherLayout(
    thinking,
    viewport,
    new Map([['m1', { left: 100, top: 40, width: 520, height: 480 }]]),
    true,
  )
  const afterMove = resolveTeacherLayout(
    thinking,
    viewport,
    new Map([['m1', { left: 340, top: 120, width: 520, height: 480 }]]),
    true,
  )
  expect(before.tracksModuleId).toBe('m1')
  expect(afterMove.x - before.x).toBe(240)
  expect(afterMove.y - before.y).toBe(80)

  const done = reduceTeacherPresence(thinking, { type: 'TURN_END' })
  expect(done).toEqual(INITIAL_TEACHER_PRESENCE)
})

test('hiding a busy module cleanly falls back to Home without stranding the sprite', () => {
  const thinking = reduceTeacherPresence(INITIAL_TEACHER_PRESENCE, {
    type: 'TURN_START',
    scope: { moduleId: 'm1' },
    stage: 'Checking',
  })
  // Even if state still references m1, missing rect resolves safely to Home.
  const missingRect = resolveTeacherLayout(thinking, viewport, new Map(), true)
  expect(missingRect.perch).toEqual({ kind: 'home' })
  expect(missingRect.tracksModuleId).toBeNull()

  const hidden = reduceTeacherPresence(thinking, { type: 'MODULE_HIDDEN', moduleId: 'm1' })
  expect(hidden.perch).toEqual({ kind: 'home' })
})

test('user drags and reduced motion cancel or block transient gestures, and stale finish events are ignored', () => {
  const performing = reduceTeacherPresence(INITIAL_TEACHER_PRESENCE, {
    type: 'PERFORM_START',
    behavior: { kind: 'point', moduleId: 'm1', target: 2, key: 'n1' },
    seq: 4,
  })
  expect(performing.phase).toBe('performing')

  // Stale sequence finish does nothing.
  expect(reduceTeacherPresence(performing, { type: 'PERFORM_FINISH', seq: 3 })).toBe(performing)
  // Matching finish settles back to idle Home.
  expect(reduceTeacherPresence(performing, { type: 'PERFORM_FINISH', seq: 4 })).toEqual(INITIAL_TEACHER_PRESENCE)

  // Dragging immediately interrupts performing gestures.
  expect(reduceTeacherPresence(performing, { type: 'USER_DRAG_START' })).toEqual(INITIAL_TEACHER_PRESENCE)

  // Reduced motion or active drag prevents starting a flight.
  expect(
    reduceTeacherPresence(INITIAL_TEACHER_PRESENCE, {
      type: 'PERFORM_START',
      behavior: { kind: 'assemble', moduleId: 'm1' },
      seq: 5,
      reducedMotion: true,
    }),
  ).toEqual(INITIAL_TEACHER_PRESENCE)
  expect(
    reduceTeacherPresence(INITIAL_TEACHER_PRESENCE, {
      type: 'PERFORM_START',
      behavior: { kind: 'assemble', moduleId: 'm1' },
      seq: 6,
      dragging: true,
    }),
  ).toEqual(INITIAL_TEACHER_PRESENCE)
})

test('edge snapping ignores touching the wall and triggers only after pushing past it', () => {
  const vw = 1280
  const vh = 760
  const leftWall = Math.round(0.018 * vw) // 23
  const rightWall = vw - leftWall // 1257
  const topWall = Math.round(0.02 * vh) // 15
  const bottomWall = vh - 86 // 674

  // Touching the left edge exactly -> NO snap
  expect(detectEdgeSnapZone(leftWall, 100, leftWall + 500, 500, vw, vh)).toBeNull()
  // Pushing slightly (10px) past the left edge -> still NO snap
  expect(detectEdgeSnapZone(leftWall - 10, 100, leftWall - 10 + 500, 500, vw, vh)).toBeNull()
  // Pushing past threshold -> snaps left half
  expect(detectEdgeSnapZone(leftWall - SNAP_PUSH_PX, 100, leftWall - SNAP_PUSH_PX + 500, 500, vw, vh)).toBe('left')

  // Right edge: touching does not snap, pushing past snaps right half
  expect(detectEdgeSnapZone(rightWall - 500, 100, rightWall, 500, vw, vh)).toBeNull()
  expect(detectEdgeSnapZone(rightWall - 500 + SNAP_PUSH_PX, 100, rightWall + SNAP_PUSH_PX, 500, vw, vh)).toBe('right')

  // Top & bottom edges require push past wall
  expect(detectEdgeSnapZone(200, topWall, 700, topWall + 400, vw, vh)).toBeNull()
  expect(detectEdgeSnapZone(200, topWall - SNAP_PUSH_PX, 700, topWall - SNAP_PUSH_PX + 400, vw, vh)).toBe('top')
  expect(detectEdgeSnapZone(200, bottomWall - 400, 700, bottomWall, vw, vh)).toBeNull()
  expect(detectEdgeSnapZone(200, bottomWall - 400 + SNAP_PUSH_PX, 700, bottomWall + SNAP_PUSH_PX, vw, vh)).toBe('bottom')

  // Corners require pushing past one wall and nudging past the adjacent wall
  expect(
    detectEdgeSnapZone(leftWall - SNAP_PUSH_PX, topWall - 14, leftWall - SNAP_PUSH_PX + 500, topWall - 14 + 400, vw, vh),
  ).toBe('top-left')
  expect(
    detectEdgeSnapZone(
      rightWall - 500 + SNAP_PUSH_PX,
      bottomWall - 400 + 14,
      rightWall + SNAP_PUSH_PX,
      bottomWall + 14,
      vw,
      vh,
    ),
  ).toBe('bottom-right')
})

test('a card already resting past the bottom wall on a short desk snaps only by what the learner pushes', () => {
  const vw = 1280
  const vh = 600
  const leftWall = Math.round(0.018 * vw)
  const bottomWall = vh - 86 // 514
  // A left-half card whose bottom already rests 20px past the bottom wall.
  const start = { left: leftWall, top: 12, right: leftWall + 600, bottom: bottomWall + 20 }

  // A small downward drag is not a push past the desk edge.
  expect(detectEdgeSnapZone(leftWall, 17, leftWall + 600, bottomWall + 25, vw, vh, start)).toBeNull()
  // A sideways push to the left reads as left, not bottom-left.
  expect(
    detectEdgeSnapZone(leftWall - SNAP_PUSH_PX, 12, leftWall - SNAP_PUSH_PX + 600, bottomWall + 20, vw, vh, start),
  ).toBe('left')
  // Without the starting position, that same resting overshoot used to read as a corner.
  expect(
    detectEdgeSnapZone(leftWall - SNAP_PUSH_PX, 12, leftWall - SNAP_PUSH_PX + 600, bottomWall + 20, vw, vh),
  ).toBe('bottom-left')
  // Pushing further down past where it rested still snaps the bottom.
  expect(detectEdgeSnapZone(leftWall, 40, leftWall + 600, bottomWall + 20 + SNAP_PUSH_PX, vw, vh, start)).toBe(
    'bottom',
  )
})
