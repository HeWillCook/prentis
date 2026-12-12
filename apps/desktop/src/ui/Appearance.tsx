import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Moon, Palette, Sun } from 'lucide-react'
import { usePreference } from './usePreference'

const palettes = ['iris', 'harbor', 'carbon', 'mulberry', 'linen'] as const
const heights = ['raised', 'low'] as const
const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

export function Appearance() {
  const [theme, setTheme] = usePreference('theme', ['dark', 'light'])
  const [palette, setPalette] = usePreference('palette', palettes)
  const [keys, setKeys] = usePreference('keys', heights)
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const next = theme === 'dark' ? 'light' : 'dark'
  const label = `Switch to ${next} mode`

  useLayoutEffect(() => {
    Object.assign(document.documentElement.dataset, { theme, palette, keys })
  }, [theme, palette, keys])

  useEffect(() => {
    if (!open) return
    function dismiss(event: Event) {
      if (!panel.current?.contains(event.target as Node)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return <div className="appearance" ref={panel}>
    <button className="icon" aria-label={label} title={label} onClick={() => setTheme(next)}>
      {theme === 'dark' ? <Sun /> : <Moon />}
    </button>
    <button className="icon" aria-label="Appearance" title="Appearance" ref={trigger}
      aria-expanded={open} aria-controls="appearance-options" onClick={() => setOpen(!open)}>
      <Palette />
    </button>
    {open && <section id="appearance-options" aria-label="Appearance">
      <h2>Appearance</h2>
      <div role="group" aria-label="Palette" className="palettes">
        {palettes.map(name => <button key={name} aria-pressed={name === palette} onClick={() => setPalette(name)}>
          <span aria-hidden="true" className="swatch" data-palette={name}><i /><i /><i /></span>
          {title(name)}
        </button>)}
      </div>
      <div className="tool-title">
        Key height
        <div className="tabs" role="group" aria-label="Key height">
          {heights.map(height => <button key={height} aria-pressed={keys === height}
            onClick={() => setKeys(height)}>{title(height)}</button>)}
        </div>
      </div>
    </section>}
  </div>
}
