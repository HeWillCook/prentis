import type { Access, Subject } from '../contracts'
import type { SavedChange } from './memory'
import { guardedUndo } from './change'

// The six choices this subject can make live in the contract. Absent fields mean the room as
// it was before accessibility existed: standard size, spacing and measure, no line focus, the
// system's motion preference, and clocks on.
export type { Access }

export const accessDefaults: Required<Access> = {
  textSize: 'standard',
  spacing: 'standard',
  measure: 'standard',
  lineFocus: false,
  motion: 'system',
  clock: true,
}

// Only what differs from today's behaviour is stored, so choosing every standard option
// again is the same choice as never having chosen, and Undo restores that absence.
export function accessChoice(access: Access | undefined): Access | undefined {
  if (!access) return undefined
  const kept: Access = {}
  if (access.textSize === 'large' || access.textSize === 'larger') kept.textSize = access.textSize
  if (access.spacing === 'roomy') kept.spacing = 'roomy'
  if (access.measure === 'narrow') kept.measure = 'narrow'
  if (access.lineFocus) kept.lineFocus = true
  if (access.motion === 'reduced') kept.motion = 'reduced'
  if (access.clock === false) kept.clock = false
  return Object.keys(kept).length ? kept : undefined
}

// The root text-size factor. Standard is 1 so an absent choice changes nothing; the theme
// scales the document root once, and every rem size across the app follows.
export function accessTypeScale(access: Access | undefined): number {
  const textSize = accessChoice(access)?.textSize
  return textSize === 'large' ? 1.08 : textSize === 'larger' ? 1.16 : 1
}

// The room root's data attributes. An absent or standard choice adds nothing at all.
export function accessData(access: Access | undefined): Record<string, string> {
  const chosen = accessChoice(access)
  const data: Record<string, string> = {}
  if (chosen?.textSize) data['data-text-size'] = chosen.textSize
  if (chosen?.spacing) data['data-spacing'] = chosen.spacing
  if (chosen?.measure) data['data-measure'] = chosen.measure
  if (chosen?.lineFocus) data['data-line-focus'] = 'on'
  if (chosen?.motion) data['data-motion'] = chosen.motion
  if (chosen?.clock === false) data['data-clock'] = 'off'
  return data
}

// Two choices are the same when both keep the same differences from today's desk. The panel
// and the saved change share this, so an unsaved tick is compared exactly as a save is.
export function sameChoice(a: Access | undefined, b: Access | undefined) {
  return JSON.stringify(accessChoice(a) ?? {}) === JSON.stringify(accessChoice(b) ?? {})
}

// Changing accessibility is a learner act like choosing packs: one saved change with Undo
// in History. It never touches the teacher payload and never records evidence.
export function setAccess(data: Subject, access: Access | undefined): { data: Subject; saved?: SavedChange } {
  const next = accessChoice(access)
  if (sameChoice(next, data.access)) return { data }
  const guarded = guardedUndo('access', next, (live) => ({ ...live, access: data.access }))
  return {
    data: { ...data, access: next },
    saved: {
      kind: 'access',
      label: next ? 'Accessibility changed' : 'Accessibility: standard',
      // Undo puts back exactly the earlier choice, including an absent one.
      ...guarded,
    },
  }
}
