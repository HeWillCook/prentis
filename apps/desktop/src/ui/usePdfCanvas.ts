import { useEffect, useState, type RefObject } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { pdfPageLayout, type PdfPageLayout } from './pdfLayout'

export type PdfCanvasMetrics = { width: number; dpr: number }

export type PdfCanvasState = {
  metrics: PdfCanvasMetrics
  layout?: PdfPageLayout
  failed: boolean
}

function initialDpr() {
  return typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
}

/**
 * One PDF page's measure, layout and render lifecycle, shared by FileViewer and
 * PdfReader. Measures the stage width (ResizeObserver/resize), watches DPR changes with
 * a re-armed matchMedia listener, and draws the page inside pdfPageLayout's backing cap.
 */
export function usePdfCanvas({
  pdf,
  page,
  zoom,
  stageRef,
  canvasRef,
}: {
  pdf?: PDFDocumentProxy
  page: number
  zoom: number
  stageRef: RefObject<HTMLDivElement | null>
  canvasRef: RefObject<HTMLCanvasElement | null>
}): PdfCanvasState {
  const [metrics, setMetrics] = useState<PdfCanvasMetrics>({ width: 0, dpr: initialDpr() })
  const [layout, setLayout] = useState<PdfPageLayout>()
  const [failed, setFailed] = useState(false)
  const active = !!pdf

  useEffect(() => {
    if (!active) return
    const element = stageRef.current
    if (!element) return
    const host: HTMLDivElement = element
    let disposed = false
    let query: MediaQueryList | null = null
    let onResolutionChange: (() => void) | null = null

    function measure() {
      const width = host.clientWidth
      const dpr = window.devicePixelRatio || 1
      setMetrics((current) => (current.width === width && current.dpr === dpr ? current : { width, dpr }))
    }

    function disarm() {
      if (!query || !onResolutionChange) return
      if (typeof query.removeEventListener === 'function') query.removeEventListener('change', onResolutionChange)
      else query.removeListener?.(onResolutionChange)
      query = null
      onResolutionChange = null
    }

    function arm() {
      if (disposed || typeof window.matchMedia !== 'function') return
      let next: MediaQueryList
      try {
        next = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
      } catch {
        return
      }
      const listener = () => {
        if (disposed) return
        disarm()
        measure()
        arm()
      }
      query = next
      onResolutionChange = listener
      if (typeof next.addEventListener === 'function') next.addEventListener('change', listener)
      else next.addListener?.(listener)
    }

    measure()
    arm()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(host)
    window.addEventListener('resize', measure)
    return () => {
      disposed = true
      disarm()
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [active, stageRef])

  useEffect(() => {
    if (!pdf || metrics.width <= 0) return
    const element = canvasRef.current
    if (!element) return
    let cancelled = false
    let task: { cancel: () => void } | undefined
    setFailed(false)
    const safePage = Math.max(1, Math.min(page, pdf.numPages))
    void pdf
      .getPage(safePage)
      .then(async (item) => {
        if (cancelled) return
        const base = item.getViewport({ scale: 1 })
        const next = pdfPageLayout({
          pageWidth: base.width,
          pageHeight: base.height,
          viewportWidth: metrics.width,
          zoom,
          devicePixelRatio: metrics.dpr,
        })
        const viewport = item.getViewport({ scale: next.renderScale })
        if (cancelled) return
        element.width = next.backingWidth
        element.height = next.backingHeight
        element.style.width = next.cssWidth + 'px'
        element.style.height = next.cssHeight + 'px'
        setLayout(next)
        const render = item.render({ canvas: element, viewport })
        task = render
        await render.promise
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [pdf, page, zoom, metrics.width, metrics.dpr, canvasRef])

  return { metrics, layout, failed }
}
