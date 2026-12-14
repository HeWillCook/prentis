import { expect, test } from 'vitest'
import { newSubject } from '../app'
import { accessChoice, accessData, accessTypeScale, setAccess, type Access } from '../app/access'
import { subject, type Subject } from '../contracts'

function withAccess(access: Access): Subject {
  return { ...newSubject('s1', 'Physics'), access }
}

test('an absent choice adds no room attributes, so today’s desk is unchanged', () => {
  expect(accessData(undefined)).toEqual({})
  expect(accessData({})).toEqual({})
})

test('standard values are the same as absent and add no attributes', () => {
  expect(accessChoice({ textSize: 'standard', spacing: 'standard', measure: 'standard', motion: 'system', clock: true })).toBe(
    undefined,
  )
  expect(accessData({ textSize: 'standard', spacing: 'standard', measure: 'standard', lineFocus: false })).toEqual({})
})

test('each option names the attribute the room reads', () => {
  expect(accessData({ textSize: 'large' })).toEqual({ 'data-text-size': 'large' })
  expect(accessData({ textSize: 'larger' })).toEqual({ 'data-text-size': 'larger' })
  expect(accessData({ spacing: 'roomy' })).toEqual({ 'data-spacing': 'roomy' })
  expect(accessData({ measure: 'narrow' })).toEqual({ 'data-measure': 'narrow' })
  expect(accessData({ lineFocus: true })).toEqual({ 'data-line-focus': 'on' })
  expect(accessData({ lineFocus: false })).toEqual({})
  expect(accessData({ motion: 'reduced' })).toEqual({ 'data-motion': 'reduced' })
  expect(accessData({ clock: false })).toEqual({ 'data-clock': 'off' })
  expect(accessData({ clock: true })).toEqual({})
})

test('the root text-size factor is one for absent or standard choices', () => {
  expect(accessTypeScale(undefined)).toBe(1)
  expect(accessTypeScale({ textSize: 'standard' })).toBe(1)
  expect(accessTypeScale({ textSize: 'large' })).toBe(1.08)
  expect(accessTypeScale({ textSize: 'larger' })).toBe(1.16)
})

test('saving access is one change whose Undo restores an absent choice', () => {
  const before = newSubject('s1', 'Physics')
  const access: Access = { textSize: 'large', lineFocus: true, clock: false }
  const result = setAccess(before, access)
  expect(result.data.access).toEqual(access)
  expect(result.saved?.label).toBe('Accessibility changed')
  expect(result.saved?.undo).toBeTypeOf('function')
  const undone = result.saved!.undo!(result.data)
  expect(undone.access).toBeUndefined()
})

test('clearing every option is saved as absent, not an empty object', () => {
  const result = setAccess(withAccess({ textSize: 'large' }), { textSize: 'standard' })
  expect(result.data.access).toBeUndefined()
  expect(result.saved?.undo?.(result.data).access).toEqual({ textSize: 'large' })
})

test('an unchanged choice is not a saved change, and clearing restores absence', () => {
  const data = withAccess({ measure: 'narrow' })
  expect(setAccess(data, { measure: 'narrow' }).saved).toBeUndefined()
  const cleared = setAccess(data, undefined)
  expect(cleared.data.access).toBeUndefined()
  expect(cleared.saved?.undo?.(cleared.data).access).toEqual({ measure: 'narrow' })
})

test('subjects saved before accessibility parse, and a stored choice round-trips', () => {
  const old = subject.parse(newSubject('s1', 'Physics'))
  expect(old.access).toBeUndefined()
  const stored = subject.parse(withAccess({ textSize: 'larger', motion: 'reduced' }))
  expect(stored.access).toEqual({ textSize: 'larger', motion: 'reduced' })
})
