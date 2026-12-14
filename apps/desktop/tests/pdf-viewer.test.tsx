import { useRef } from 'react'
import { render, waitFor } from '@testing-library/react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { afterEach, expect, test, vi } from 'vitest'
import { newSubject } from '../src/app'
import type { StudioPort } from '../src/contracts'
import { FileViewer } from '../src/ui/FileViewer'
import { pdfPageLayout, type PdfPageLayout } from '../src/ui/pdfLayout'
import { usePdfCanvas } from '../src/ui/usePdfCanvas'

const mocks = vi.hoisted(() => ({ openPdf: vi.fn() }))
vi.mock('../src/ui/PdfReader', () => ({ openPdf: mocks.openPdf }))

const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')
const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia')

afterEach(() => {
  mocks.openPdf.mockReset()
  if (originalClientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
  if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr)
  else delete (window as unknown as Record<string, unknown>).devicePixelRatio
  if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia)
  else delete (window as unknown as Record<string, unknown>).matchMedia
})

function setDpr(value: number) {
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => value })
}

function mockStageWidth(width: number, selector: string) {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.matches(selector) ? width : 0
    },
  })
}

function fakePdf() {
  const viewportScales: number[] = []
  let rendered: { scale: number; canvasWidth: number; canvasHeight: number } | undefined
  const doc = {
    numPages: 1,
    loadingTask: { destroy: async () => {} },
    getPage: async () => ({
      getTextContent: async () => ({ items: [] }),
      getViewport: ({ scale }: { scale: number }) => {
        viewportScales.push(scale)
        return { scale, width: 612 * scale, height: 792 * scale }
      },
      render: ({ canvas, viewport }: { canvas: HTMLCanvasElement; viewport: { scale: number } }) => {
        rendered = { scale: viewport.scale, canvasWidth: canvas.width, canvasHeight: canvas.height }
        return { promise: Promise.resolve(), cancel: () => {} }
      },
    }),
  }
  return {
    doc: doc as unknown as PDFDocumentProxy,
    viewportScales,
    rendered: () => rendered,
  }
}

function pdfPort(): StudioPort {
  return {
    folder: {
      status: async () => null,
      manage: async () => null,
      stage: async () => {},
      copy: async () => ({ path: 'paper.pdf', size: 8, stamp: '1' }),
      readFile: async () => ({ data: btoa('%PDF-1.4'), size: 8 }),
      warning: () => undefined,
    },
    list: async () => [],
    load: async () => ({ revision: 0, data: newSubject('s1', 'Physics') }),
    save: async (_data, revision) => revision + 1,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready',
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  }
}

test.each([2, 3])('the PDF viewer applies the computed CSS and capped backing sizes to the canvas at DPR %i', async (dpr) => {
  setDpr(dpr)
  mockStageWidth(1400, '.viewer-pdf-stage')
  const pdf = fakePdf()
  mocks.openPdf.mockResolvedValue(pdf.doc)

  const view = render(
    <FileViewer
      subjectId="s1"
      port={pdfPort()}
      file={{ id: 'f1', name: 'paper.pdf', disk: { path: 'paper.pdf', size: 8, stamp: '1' } }}
      controlledZoom={2.5}
    />,
  )
  const layout = pdfPageLayout({
    pageWidth: 612,
    pageHeight: 792,
    viewportWidth: 1400,
    zoom: 2.5,
    devicePixelRatio: dpr,
  })
  await waitFor(() => {
    const canvas = view.container.querySelector('canvas')
    expect(canvas).not.toBeNull()
    expect(canvas!.style.width).toBe(layout.cssWidth + 'px')
    expect(canvas!.style.height).toBe(layout.cssHeight + 'px')
  })
  const canvas = view.container.querySelector('canvas')!
  expect(canvas.width).toBe(layout.backingWidth)
  expect(canvas.height).toBe(layout.backingHeight)
  expect(canvas.width).toBeLessThanOrEqual(4096)
  expect(canvas.height).toBeLessThanOrEqual(4096)
  expect(canvas.width * canvas.height).toBeLessThanOrEqual(16_000_000)
  expect(canvas.width / canvas.height).toBeCloseTo(612 / 792, 2)
  await waitFor(() => expect(pdf.rendered()?.scale).toBe(layout.renderScale))
  expect(pdf.rendered()).toEqual({
    scale: layout.renderScale,
    canvasWidth: layout.backingWidth,
    canvasHeight: layout.backingHeight,
  })
})

function CanvasHarness({
  pdf,
  zoom,
  onLayout,
}: {
  pdf: PDFDocumentProxy
  zoom: number
  onLayout: (layout: PdfPageLayout | undefined) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { layout } = usePdfCanvas({ pdf, page: 1, zoom, stageRef, canvasRef })
  onLayout(layout)
  return (
    <div>
      <div ref={stageRef} className="pdf-test-stage" />
      <canvas ref={canvasRef} />
    </div>
  )
}

test('the shared PDF hook detects DPR changes with a re-armed matchMedia listener', async () => {
  mockStageWidth(760, '.pdf-test-stage')
  setDpr(2)
  type Entry = { query: string; listeners: Set<() => void> }
  const entries: Entry[] = []
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => {
      const entry: Entry = { query, listeners: new Set() }
      entries.push(entry)
      return {
        matches: true,
        media: query,
        onchange: null,
        addEventListener: (_type: string, listener: () => void) => entry.listeners.add(listener),
        removeEventListener: (_type: string, listener: () => void) => entry.listeners.delete(listener),
        addListener: (listener: () => void) => entry.listeners.add(listener),
        removeListener: (listener: () => void) => entry.listeners.delete(listener),
        dispatchEvent: () => true,
      }
    },
  })

  const pdf = fakePdf()
  const layouts: Array<PdfPageLayout | undefined> = []
  const view = render(<CanvasHarness pdf={pdf.doc} zoom={2} onLayout={(layout) => layouts.push(layout)} />)
  const canvas = view.container.querySelector('canvas')!
  const at = (dpr: number) =>
    pdfPageLayout({ pageWidth: 612, pageHeight: 792, viewportWidth: 760, zoom: 2, devicePixelRatio: dpr })

  await waitFor(() => expect(canvas.width).toBe(at(2).backingWidth))
  expect(entries.map((entry) => entry.query)).toContain('(resolution: 2dppx)')
  const first = entries.find((entry) => entry.query === '(resolution: 2dppx)')!
  expect(first.listeners.size).toBe(1)

  setDpr(1.5)
  for (const listener of [...first.listeners]) listener()
  await waitFor(() => expect(canvas.width).toBe(at(1.5).backingWidth))
  expect(entries.map((entry) => entry.query)).toContain('(resolution: 1.5dppx)')
  expect(first.listeners.size).toBe(0)
  const second = entries.find((entry) => entry.query === '(resolution: 1.5dppx)')!
  expect(second.listeners.size).toBe(1)

  setDpr(3)
  for (const listener of [...second.listeners]) listener()
  await waitFor(() => expect(entries.map((entry) => entry.query)).toContain('(resolution: 3dppx)'))
  expect(second.listeners.size).toBe(0)
  const third = entries.find((entry) => entry.query === '(resolution: 3dppx)')!
  expect(third.listeners.size).toBe(1)

  view.unmount()
  expect(third.listeners.size).toBe(0)
})
