// One PDF page's on-screen and backing-store sizes. A page is always fit to the
// available width by default (zoom 1) and every zoom scales both axes by the same
// factor, so the canvas is never stretched. The CSS size follows that zoom exactly.
// WebKit goes blank for oversized canvases, so the backing store is clamped separately
// (area, side and device pixel ratio) while keeping the page's shape.
export const PDF_MAX_BACKING_AREA = 16_000_000
export const PDF_MAX_BACKING_SIDE = 4096
export const PDF_MAX_DEVICE_PIXEL_RATIO = 2

export type PdfPageLayout = {
  /** PDF units → CSS pixels (already includes fit-to-width and zoom). */
  scale: number
  /** PDF units → backing-store pixels, clamped so the canvas stays inside the cap. */
  renderScale: number
  cssWidth: number
  cssHeight: number
  /** The effective device pixel ratio before the canvas cap is applied. */
  devicePixelRatio: number
  backingWidth: number
  backingHeight: number
}

export function pdfPageLayout({
  pageWidth,
  pageHeight,
  viewportWidth,
  zoom = 1,
  devicePixelRatio = 1,
}: {
  pageWidth: number
  pageHeight: number
  viewportWidth: number
  zoom?: number
  devicePixelRatio?: number
}): PdfPageLayout {
  const width = Number.isFinite(pageWidth) && pageWidth > 0 ? pageWidth : 1
  const height = Number.isFinite(pageHeight) && pageHeight > 0 ? pageHeight : 1
  const available = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : width
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  // Fit-to-width is the base scale; zoom is applied uniformly to both axes.
  const scale = (available / width) * safeZoom
  const cssWidth = width * scale
  const cssHeight = height * scale
  const effectiveDpr = Math.min(dpr, PDF_MAX_DEVICE_PIXEL_RATIO)
  const limit = Math.min(
    PDF_MAX_BACKING_SIDE / width,
    PDF_MAX_BACKING_SIDE / height,
    Math.sqrt(PDF_MAX_BACKING_AREA / (width * height)),
  )
  const wanted = scale * effectiveDpr
  const renderScale = Math.min(wanted, limit)
  const clamped = wanted >= limit
  // Near the cap, rounding both edges up can push the area over 16M; floor when that
  // would happen (or when already clamped) so the cap always holds.
  const roundedWidth = Math.max(1, Math.round(width * renderScale))
  const roundedHeight = Math.max(1, Math.round(height * renderScale))
  const overCap =
    roundedWidth > PDF_MAX_BACKING_SIDE ||
    roundedHeight > PDF_MAX_BACKING_SIDE ||
    roundedWidth * roundedHeight > PDF_MAX_BACKING_AREA
  const floor = clamped || overCap
  const backingWidth = Math.max(1, floor ? Math.floor(width * renderScale) : roundedWidth)
  const backingHeight = Math.max(1, floor ? Math.floor(height * renderScale) : roundedHeight)
  return {
    scale,
    renderScale,
    cssWidth,
    cssHeight,
    devicePixelRatio: effectiveDpr,
    backingWidth,
    backingHeight,
  }
}
