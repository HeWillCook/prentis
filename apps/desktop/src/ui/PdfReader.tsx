import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { StudyStore } from '../contracts'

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

export function PdfReader({ id, store }: { id: string; store?: StudyStore }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [page, setPage] = useState(1)
  const [error, setError] = useState(false)
  const [text, setText] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let cancelled = false
    let loaded: PDFDocumentProxy | undefined
    setPdf(undefined)
    setPage(1)
    setError(false)
    async function read() {
      const source = await store?.readPdf?.(id)
      if (!source || source.length > 16000000) throw Error()
      loaded = await openPdf(Uint8Array.from(atob(source), (char) => char.charCodeAt(0)))
      if (cancelled) await loaded.loadingTask.destroy()
      else setPdf(loaded)
    }
    void read().catch(() => {
      if (!cancelled) setError(true)
    })
    return () => {
      cancelled = true
      void loaded?.loadingTask.destroy()
    }
  }, [store, id])
  useEffect(() => {
    if (!pdf) return
    let cancelled = false
    let stop: (() => void) | undefined
    setText('')
    setError(false)
    void pdf
      .getPage(page)
      .then(async (item) => {
        const element = canvas.current
        if (cancelled || !element) return
        const size = item.getViewport({ scale: 1 })
        const viewport = item.getViewport({ scale: Math.min(1450 / size.width, 2200 / size.height) })
        element.width = viewport.width
        element.height = viewport.height
        const render = item.render({ canvas: element, viewport })
        stop = () => render.cancel()
        await render.promise
        const content = await item.getTextContent()
        if (!cancelled) setText(content.items.map((part) => ('str' in part ? part.str : '')).join(' '))
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [pdf, page])
  if (error) return <p role="alert">This PDF couldn’t be displayed. Your original file is unchanged.</p>
  if (!pdf) return <p role="status">Opening PDF…</p>
  return (
    <div className="pdf-reader">
      <div className="playback">
        <button className="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        Page {page} of {pdf.numPages}
        <button className="outline" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </div>
      <canvas ref={canvas} aria-label={'PDF page ' + page} />
      {text && (
        <details>
          <summary>Page text</summary>
          <p>{text}</p>
        </details>
      )}
    </div>
  )
}
