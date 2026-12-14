import { expect, test } from 'vitest'
import { pdfPageLayout } from '../src/ui/pdfLayout'

test('fit-to-width keeps the page aspect ratio and fills the available width', () => {
  const layout = pdfPageLayout({
    pageWidth: 612,
    pageHeight: 792,
    viewportWidth: 800,
    zoom: 1,
    devicePixelRatio: 1,
  })
  expect(layout.cssWidth).toBeCloseTo(800, 6)
  expect(layout.cssWidth / layout.cssHeight).toBeCloseTo(612 / 792, 10)
  expect(layout.backingWidth).toBe(800)
  expect(layout.backingHeight).toBe(Math.round((800 * 792) / 612))
})

test('the backing store scales with device pixel ratio and never stretches', () => {
  const layout = pdfPageLayout({
    pageWidth: 612,
    pageHeight: 792,
    viewportWidth: 760,
    zoom: 1,
    devicePixelRatio: 2,
  })
  expect(layout.cssWidth).toBeCloseTo(760, 6)
  expect(layout.cssHeight).toBeCloseTo((760 * 792) / 612, 6)
  expect(layout.backingWidth).toBe(Math.round(layout.cssWidth * 2))
  expect(layout.backingHeight).toBe(Math.round(layout.cssHeight * 2))
  expect(layout.backingWidth / layout.backingHeight).toBeCloseTo(612 / 792, 2)

  const threeX = pdfPageLayout({
    pageWidth: 612,
    pageHeight: 792,
    viewportWidth: 760,
    zoom: 1,
    devicePixelRatio: 3,
  })
  // Very high DPR is clamped to 2 so the backing store stays inside WebKit's canvas cap.
  expect(threeX.devicePixelRatio).toBe(2)
  expect(threeX.backingWidth).toBe(Math.round(threeX.cssWidth * 2))
  expect(threeX.backingHeight).toBe(Math.round(threeX.cssHeight * 2))
})

test('a wide stage zoomed to 250% keeps the backing store inside the canvas cap and its aspect ratio at DPR 2 and 3', () => {
  for (const devicePixelRatio of [2, 3]) {
    const layout = pdfPageLayout({
      pageWidth: 612,
      pageHeight: 792,
      viewportWidth: 1400,
      zoom: 2.5,
      devicePixelRatio,
    })
    expect(layout.cssWidth).toBeCloseTo(3500, 6)
    expect(layout.cssHeight).toBeCloseTo((3500 * 792) / 612, 6)
    expect(layout.cssWidth / layout.cssHeight).toBeCloseTo(612 / 792, 10)
    expect(layout.backingWidth).toBeLessThanOrEqual(4096)
    expect(layout.backingHeight).toBeLessThanOrEqual(4096)
    expect(layout.backingWidth * layout.backingHeight).toBeLessThanOrEqual(16_000_000)
    expect(layout.backingWidth / layout.backingHeight).toBeCloseTo(612 / 792, 2)
    expect(layout.renderScale).toBeLessThan(layout.scale * layout.devicePixelRatio)
    expect(layout.backingHeight).toBeLessThanOrEqual(Math.round(792 * layout.renderScale))
  }
})

test('zooming scales both axes uniformly and grows the backing store for a crisp render', () => {
  const fit = pdfPageLayout({ pageWidth: 612, pageHeight: 792, viewportWidth: 500, zoom: 1, devicePixelRatio: 2 })
  const zoomed = pdfPageLayout({ pageWidth: 612, pageHeight: 792, viewportWidth: 500, zoom: 2, devicePixelRatio: 2 })
  expect(zoomed.cssWidth).toBeCloseTo(fit.cssWidth * 2, 6)
  expect(zoomed.cssHeight).toBeCloseTo(fit.cssHeight * 2, 6)
  expect(zoomed.cssWidth / zoomed.cssHeight).toBeCloseTo(612 / 792, 10)
  expect(zoomed.backingWidth).toBe(Math.round(zoomed.cssWidth * 2))
  expect(zoomed.backingHeight).toBe(Math.round(zoomed.cssHeight * 2))
  expect(zoomed.backingWidth).toBeCloseTo(fit.backingWidth * 2, 0)
})

test('landscape and narrow pages keep their own shape at any width', () => {
  const landscape = pdfPageLayout({ pageWidth: 1000, pageHeight: 500, viewportWidth: 500, zoom: 1, devicePixelRatio: 2 })
  expect(landscape.cssWidth).toBeCloseTo(500, 6)
  expect(landscape.cssHeight).toBeCloseTo(250, 6)
  expect(landscape.backingWidth).toBe(1000)
  expect(landscape.backingHeight).toBe(500)

  const narrow = pdfPageLayout({ pageWidth: 400, pageHeight: 800, viewportWidth: 300, zoom: 1.25, devicePixelRatio: 1.5 })
  expect(narrow.cssWidth / narrow.cssHeight).toBeCloseTo(0.5, 10)
  expect(narrow.backingWidth).toBe(Math.round(narrow.cssWidth * 1.5))
  expect(narrow.backingHeight).toBe(Math.round(narrow.cssHeight * 1.5))
})

test('rounding near the 16M area cap floors the backing store so the area never exceeds the cap', () => {
  const layout = pdfPageLayout({
    pageWidth: 600,
    pageHeight: 608,
    viewportWidth: 1986.798,
    zoom: 1,
    devicePixelRatio: 2,
  })
  expect(layout.backingWidth * layout.backingHeight).toBeLessThanOrEqual(16_000_000)
  expect(layout.backingWidth).toBeLessThanOrEqual(4096)
  expect(layout.backingHeight).toBeLessThanOrEqual(4096)
  expect(layout.backingWidth).toBe(Math.floor(600 * layout.renderScale))
  expect(layout.backingHeight).toBe(Math.floor(608 * layout.renderScale))
})

test('invalid inputs fall back to a sane default instead of producing NaN sizes', () => {
  const layout = pdfPageLayout({
    pageWidth: 0,
    pageHeight: -1,
    viewportWidth: 0,
    zoom: Number.NaN,
    devicePixelRatio: 0,
  })
  expect(layout.cssWidth).toBe(1)
  expect(layout.cssHeight).toBe(1)
  expect(layout.backingWidth).toBe(1)
  expect(layout.backingHeight).toBe(1)
})
