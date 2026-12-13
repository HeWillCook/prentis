import { expect, test } from 'vitest'
import {
  INITIAL_TEACHER_PRESENCE,
  SPRITE_SIZE,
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

