import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { StudyStore } from '../contracts'
import { pdfPageLayout } from './pdfLayout'

export async function openPdf(data: Uint8Array) {
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdf.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdf.getDocument({
    data,
    useWasm: false,
    useWorkerFetch: false,
    enableXfa: false,
    useSystemFonts: true,
    maxImageSize: 16000000,
    stopAtErrors: true,
  })
  try {
    return await task.promise
  } catch (error) {
    await task.destroy()
    throw error
  }
}

export async function importPdf(file: File) {
  if (file.size > 12000000) throw Error('Choose a PDF under 12 MB.')
  const data = new Uint8Array(await file.arrayBuffer())
  const text = new TextDecoder()
  if (!text.decode(data.slice(0, 5)).startsWith('%PDF-') || !text.decode(data.slice(-1028)).includes('%%EOF')) {
    throw Error('Choose a complete PDF file.')
  }
  const doc = await openPdf(data.slice())
  try {
    await doc.getPage(1)
  } finally {
    await doc.loadingTask.destroy()
  }
  let binary = ''
  for (let start = 0; start < data.length; start += 16384) {
    binary += String.fromCharCode(...data.subarray(start, start + 16384))
  }
  return btoa(binary)
}

// A page request is held inside the document: the first page exists, and nothing past
// the last page does. The reader is the only place that knows how many pages there are.
export function pageWithin(page: number, total: number) {
  const last = Math.max(1, Math.round(total))
  const wanted = Number.isFinite(page) ? Math.round(page) : 1
  return Math.max(1, Math.min(wanted, last))
}

export function PdfReader({ id, store, page: requested = 1 }: { id: string; store?: StudyStore; page?: number }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [page, setPage] = useState(() => pageWithin(requested, Number.MAX_SAFE_INTEGER))
  const [error, setError] = useState(false)
  const [text, setText] = useState('')
  const [zoom, setZoom] = useState(1)
  const [metrics, setMetrics] = useState({ width: 0, dpr: typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1 })
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cancelled = false
    let loaded: PDFDocumentProxy | undefined
    setPdf(undefined)
    setPage(pageWithin(requested, Number.MAX_SAFE_INTEGER))
    setError(false)
    async function read() {
      const source = await store?.readPdf?.(id)
      if (!source || source.length > 16000000) throw Error()
      loaded = await openPdf(Uint8Array.from(atob(source), (char) => char.charCodeAt(0)))
      if (cancelled) await loaded.loadingTask.destroy()
      else {
        const opened = loaded
        setPdf(opened)
        // The page count is known only now, so a request for page 400 of a 12 page paper
        // lands on page 12 rather than rendering a page that does not exist.
        setPage((current) => pageWithin(current, opened.numPages))
      }
    }
    void read().catch(() => {
      if (!cancelled) setError(true)
    })
    return () => {
      cancelled = true
      void loaded?.loadingTask.destroy()
    }
  }, [store, id, requested])
  useEffect(() => {
    if (!pdf) return
    const element = stage.current
    if (!element) return
    const measure = () => {
      const width = element.clientWidth
      const dpr = window.devicePixelRatio || 1
      setMetrics((current) => (current.width === width && current.dpr === dpr ? current : { width, dpr }))
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(element)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [pdf])
  useEffect(() => {
    if (!pdf) return
    let cancelled = false
    let stop: (() => void) | undefined
    setText('')
    void pdf
      .getPage(page)
      .then(async (item) => {
        const content = await item.getTextContent()
        if (!cancelled) setText(content.items.map((part) => ('str' in part ? part.str : '')).join(' '))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [pdf, page])
  useEffect(() => {
    if (!pdf || metrics.width <= 0) return
    let cancelled = false
    let stop: (() => void) | undefined
    setError(false)
    void pdf
      .getPage(page)
      .then(async (item) => {
        const element = canvas.current
        if (cancelled || !element) return
        const base = item.getViewport({ scale: 1 })
        const layout = pdfPageLayout({
          pageWidth: base.width,
          pageHeight: base.height,
          viewportWidth: metrics.width,
          zoom,
          devicePixelRatio: metrics.dpr,
        })
        const viewport = item.getViewport({ scale: layout.scale * layout.devicePixelRatio })
        element.width = layout.backingWidth
        element.height = layout.backingHeight
        element.style.width = layout.cssWidth + 'px'
        element.style.height = layout.cssHeight + 'px'
        const render = item.render({ canvas: element, viewport })
        stop = () => render.cancel()
        await render.promise
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [pdf, page, zoom, metrics.width, metrics.dpr])
  if (!pdf) {
    return error ? (
      <p role="alert">This PDF couldn’t be displayed. Your original file is unchanged.</p>
    ) : (
      <p role="status">Opening PDF…</p>
    )
  }
  return (
    <div className="pdf-reader">
      {error && <p role="alert">This PDF couldn’t be displayed. Your original file is unchanged.</p>}
      <div className="playback">
        <button className="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        Page {page} of {pdf.numPages}
        <button className="outline" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </div>
      <div className="pdf-reader-zoom">
        <button className="outline" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}>
          −
        </button>
        <button className="outline" aria-label="Reset zoom" onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button className="outline" aria-label="Zoom in" disabled={zoom >= 2.5} onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}>
          +
        </button>
      </div>
      <div className="pdf-reader-stage" ref={stage}>
        <canvas ref={canvas} style={error ? { display: 'none' } : undefined} aria-label={'PDF page ' + page} />
      </div>
      {text && (
        <details>
          <summary>Page text</summary>
          <p>{text}</p>
        </details>
      )}
    </div>
  )
}
