import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Layers } from 'lucide-react'
import { usePreference } from './usePreference'

const heights = ['raised', 'low'] as const
const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

export function Appearance() {
  const [theme, setTheme] = usePreference('theme', ['dark', 'light'])
  const [keys, setKeys] = usePreference('keys', heights)
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const next = theme === 'dark' ? 'light' : 'dark'
  const label = `Switch to ${next} mode`

  useLayoutEffect(() => {
    Object.assign(document.documentElement.dataset, { theme, keys })
  }, [theme, keys])

  useEffect(() => {
    if (!open) return
    function dismiss(event: Event) {
      if (!panel.current?.contains(event.target as Node)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.stopPropagation()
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
    <div className="tabs stock" role="group" aria-label="Paper stock">
      {(['light', 'dark'] as const).map(stock => <button key={stock} aria-pressed={theme === stock}
        aria-label={theme === stock ? undefined : label} onClick={() => setTheme(stock)}>
        {stock === 'light' ? 'Paper' : 'Blueprint'}
      </button>)}
    </div>
    <button className="icon" aria-label="Appearance" title="Appearance · Key height" ref={trigger}
      aria-expanded={open} aria-controls="appearance-options" onClick={() => setOpen(!open)}>
      <Layers />
    </button>
    {open && <section id="appearance-options" aria-label="Appearance">
      <h2>Drafting Room</h2>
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
