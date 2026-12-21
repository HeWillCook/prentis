// A card owns the keys pressed inside it, except when the key belongs to a dialog opened from
// it. MathEntry's Symbols dialog is a DOM child of the Practice card and of the drill, so
// Enter there inserts a symbol and Escape closes only that dialog. Both must never reach the
// card behind it: Enter would settle a stale answer, Esc would close the whole card.
export function nestedDialogOwns(event: {
  defaultPrevented: boolean
  target: EventTarget | null
  currentTarget: EventTarget | null
}): boolean {
  if (event.defaultPrevented) return true
  const target = event.target
  const owner = event.currentTarget
  if (!(target instanceof Element) || !(owner instanceof Element)) return false
  const dialog = target.closest('dialog, [role="dialog"]')
  return !!dialog && dialog !== owner && owner.contains(dialog)
}
