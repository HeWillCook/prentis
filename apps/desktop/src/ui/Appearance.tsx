import { useLayoutEffect } from 'react'
import { usePreference } from './usePreference'
import './settings.css'

const heights = ['raised', 'low'] as const
const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

// Theme and key height live on the document root so they apply to every screen, while the
// controls themselves live inside Settings (⌘,) rather than on the chrome.
export function useAppearanceRoot() {
  const [theme] = usePreference('theme', ['dark', 'light'])
  const [keys] = usePreference('keys', heights)
  useLayoutEffect(() => {
    Object.assign(document.documentElement.dataset, { theme, keys })
  }, [theme, keys])
}

export function Appearance() {
  const [theme, setTheme] = usePreference('theme', ['dark', 'light'])
  const [keys, setKeys] = usePreference('keys', heights)
  useLayoutEffect(() => {
    Object.assign(document.documentElement.dataset, { theme, keys })
  }, [theme, keys])
  return (
    <section className="appearance-settings" aria-label="Appearance">
      <div className="tool-title">
        Paper stock
        <div className="tabs stock" role="group" aria-label="Paper stock">
          {(['light', 'dark'] as const).map((stock) => (
            <button
              key={stock}
              type="button"
              aria-pressed={theme === stock}
              onClick={() => setTheme(stock)}
            >
              {stock === 'light' ? 'Paper' : 'Blueprint'}
            </button>
          ))}
        </div>
      </div>
      <div className="tool-title">
        Key height
        <div className="tabs" role="group" aria-label="Key height">
          {heights.map((height) => (
            <button
              key={height}
              type="button"
              aria-pressed={keys === height}
              onClick={() => setKeys(height)}
            >
              {title(height)}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
