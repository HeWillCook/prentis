/**
 * The command key on Apple platforms, Control everywhere else. Call it while rendering:
 * a module-level constant would freeze whichever platform first loaded the bundle.
 */
export function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
}
