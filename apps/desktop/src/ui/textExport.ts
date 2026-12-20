// Local copy and download for text the learner exports. Nothing is sent anywhere: copy puts
// the text on the clipboard and download hands a Blob to the webview. Callers render any
// preview as text, never as HTML or Markdown.

// Keep a browser-safe basename from an untrusted title: no path separators, control
// characters or hidden-file prefix, and a stable fallback when nothing usable remains.
export function exportFilename(title: string, extension: string, fallback: string): string {
  const base = title
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 80)
    .trim()
  return `${base || fallback}.${extension}`
}

export async function writeClipboard(text: string): Promise<boolean> {
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text)
      return true
    } catch {
      // Fall through to a temporary selection: some webviews refuse the async API.
    }
  }
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  area.style.pointerEvents = 'none'
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  document.body.appendChild(area)
  try {
    area.select()
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    area.remove()
    active?.focus({ preventScroll: true })
  }
}

export function canDownload(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  )
}

/** Hand the text to the webview as a download. Returns false if it could not start. */
export function downloadText(text: string, filename: string, mime: string): boolean {
  let url: string
  try {
    url = URL.createObjectURL(new Blob([text], { type: mime }))
  } catch {
    return false
  }
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.style.display = 'none'
  try {
    document.body.appendChild(link)
    link.click()
    return true
  } catch {
    return false
  } finally {
    link.remove()
    globalThis.setTimeout(() => {
      if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url)
    }, 0)
  }
}
