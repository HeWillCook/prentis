// One PDF page's on-screen and backing-store sizes. A page is always fit to the
// available width by default (zoom 1) and every zoom scales both axes by the same
// factor, so the canvas is never stretched. The backing store multiplies the CSS
// size by the device pixel ratio so Retina displays stay crisp when zooming or
// resizing; the CSS size is what keeps the page's aspect ratio.
export type PdfPageLayout = {
  /** PDF units → CSS pixels (already includes fit-to-width and zoom). */
  scale: number
  cssWidth: number
  cssHeight: number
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
  return {
    scale,
    cssWidth,
    cssHeight,
    devicePixelRatio: dpr,
    backingWidth: Math.max(1, Math.round(cssWidth * dpr)),
    backingHeight: Math.max(1, Math.round(cssHeight * dpr)),
  }
}
