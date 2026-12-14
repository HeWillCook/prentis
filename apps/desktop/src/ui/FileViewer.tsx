import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Loader2,
  MessageSquare,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { StoredMaterial, StudioPort } from '../contracts'
import { FileBadge, fileExtension, folderLabel, formatFileSize } from './FileBadge'
import { MathText } from './MathText'
import { openPdf } from './PdfReader'
import { pdfPageLayout } from './pdfLayout'

function decodeBase64Bytes(encoded: string) {
  const binary = atob(encoded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

function decodeUtf8(encoded: string) {
  return new TextDecoder('utf-8', { fatal: false }).decode(decodeBase64Bytes(encoded))
}

function parseDelimited(text: string, sep: ',' | '\t', maxRows = 500) {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let truncated = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        cell += ch
      }
      continue
    }
    if (ch === '"') {
      quoted = true
    } else if (ch === sep) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      if (row.some((c) => c.length > 0)) rows.push(row)
      row = []
      cell = ''
      if (rows.length >= maxRows) {
        truncated = i < text.length - 1
        break
      }
    } else {
      cell += ch
    }
  }
  if (!truncated && (cell.length > 0 || row.length > 0)) {
    row.push(cell)
    rows.push(row)
  }
  return { rows, truncated }
}

type NotebookCell = {
  cell_type?: string
  execution_count?: number | null
  source?: string | string[]
}

function parseNotebook(text: string): NotebookCell[] | null {
  try {
    const parsed = JSON.parse(text)
    if (!Array.isArray(parsed?.cells)) return null
    return parsed.cells
  } catch {
    return null
  }
}

function imageMime(ext: string) {
  if (ext === 'png') return 'image/png'
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg'
  if (ext === 'webp') return 'image/webp'
  if (ext === 'gif') return 'image/gif'
  return undefined
}

function PdfCanvasViewer({
  data,
  page,
  zoom,
  onPages,
}: {
  data: string
  page: number
  zoom: number
  onPages: (total: number) => void
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [metrics, setMetrics] = useState({ width: 0, dpr: typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1 })
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = stageRef.current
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
  }, [])

  useEffect(() => {
    let cancelled = false
    let loaded: PDFDocumentProxy | undefined
    setError('')
    setPdf(undefined)
    void openPdf(decodeBase64Bytes(data))
      .then((doc) => {
        if (cancelled) {
          void doc.loadingTask.destroy()
          return
        }
        loaded = doc
        setPdf(doc)
        onPages(doc.numPages)
      })
      .catch(() => {
        if (!cancelled) setError('This PDF couldn’t be rendered in-app. Your original file is unchanged.')
      })
    return () => {
      cancelled = true
      void loaded?.loadingTask.destroy()
    }
  }, [data, onPages])

  useEffect(() => {
    if (!pdf) return
    let cancelled = false
    setText('')
    const safePage = Math.max(1, Math.min(page, pdf.numPages))
    void pdf
      .getPage(safePage)
      .then(async (item) => {
        const content = await item.getTextContent()
        if (!cancelled) {
          setText(content.items.map((part) => ('str' in part ? part.str : '')).join(' '))
        }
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
    setError('')
    const safePage = Math.max(1, Math.min(page, pdf.numPages))
    void pdf
      .getPage(safePage)
      .then(async (item) => {
        const element = canvasRef.current
        if (cancelled || !element) return
        const base = item.getViewport({ scale: 1 })
        const layout = pdfPageLayout({
          pageWidth: base.width,
          pageHeight: base.height,
          viewportWidth: metrics.width,
          zoom,
          devicePixelRatio: metrics.dpr,
        })
        const renderViewport = item.getViewport({ scale: layout.scale * layout.devicePixelRatio })
        element.width = layout.backingWidth
        element.height = layout.backingHeight
        element.style.width = layout.cssWidth + 'px'
        element.style.height = layout.cssHeight + 'px'
        const task = item.render({ canvas: element, viewport: renderViewport })
        stop = () => task.cancel()
        await task.promise
      })
      .catch(() => {
        if (!cancelled) setError('Could not render page ' + safePage + '.')
      })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [pdf, page, zoom, metrics.width, metrics.dpr])

  return (
    <div className="viewer-pdf-stage" ref={stageRef}>
      {error && <p role="alert">{error}</p>}
      {!pdf && !error && (
        <p className="viewer-loading" role="status">
          <Loader2 className="spin" aria-hidden="true" /> Rendering PDF…
        </p>
      )}
      {pdf && (
        <>
          <canvas
            ref={canvasRef}
            style={error ? { display: 'none' } : undefined}
            aria-label={'PDF page ' + page + ' of ' + pdf.numPages}
          />
          {text && (
            <details className="viewer-page-text">
              <summary>Page {page} text</summary>
              <p>{text}</p>
            </details>
          )}
        </>
      )}
    </div>
  )
}

export function FileViewer({
  subjectId,
  port,
  file,
  initialPage,
  backLabel = 'Artifacts',
  close,
  ask,
  embedded = false,
  controlledPage,
  controlledZoom,
  onViewChange,
}: {
  subjectId: string
  port: StudioPort
  file: StoredMaterial
  initialPage?: number
  backLabel?: string
  close?: () => void
  ask?: (question: string) => void
  embedded?: boolean
  controlledPage?: number
  controlledZoom?: number
  onViewChange?: (patch: { page?: number; zoom?: number }) => void
}) {
  const [payload, setPayload] = useState<{ data: string; size: number }>()
  const [error, setError] = useState('')
  const [localPage, setLocalPage] = useState(controlledPage ?? Math.max(1, (initialPage ?? 0) + 1))
  const [totalPages, setTotalPages] = useState(0)
  const [localZoom, setLocalZoom] = useState(controlledZoom ?? 1)
  const [rawView, setRawView] = useState(false)
  const page = controlledPage ?? localPage
  const zoom = controlledZoom ?? localZoom
  const setPage = (next: number | ((p: number) => number)) => {
    const val = typeof next === 'function' ? next(page) : next
    setLocalPage(val)
    onViewChange?.({ page: val })
  }
  const setZoom = (next: number | ((z: number) => number)) => {
    const val = typeof next === 'function' ? next(zoom) : next
    setLocalZoom(val)
    onViewChange?.({ zoom: val })
  }
  const ext = fileExtension(file.name)
  const mime = imageMime(ext)
  const isPdf = ext === 'pdf'
  const isMarkdown = ext === 'md' || ext === 'markdown'
  const isTable = ext === 'csv' || ext === 'tsv'
  const isNotebook = ext === 'ipynb'
  const isText = isMarkdown || isTable || isNotebook || ['txt', 'tex', 'json', 'rtf'].includes(ext)
  const canReveal = !!port.folder?.manage

  useEffect(() => {
    let active = true
    setPayload(undefined)
    setError('')
    if (controlledPage === undefined) setLocalPage(Math.max(1, (initialPage ?? 0) + 1))
    setTotalPages(0)
    if (controlledZoom === undefined) setLocalZoom(1)
    setRawView(false)
    if (!file.disk) {
      setError('This file is stored as saved text rather than a disk file.')
      return
    }
    if (!port.folder?.readFile) {
      setError('In-app file viewing is unavailable in this mode.')
      return
    }
    if (!isPdf && !mime && !isText) {
      setPayload({ data: '', size: file.disk.size })
      return
    }
    void port.folder.readFile(subjectId, file.disk.path).then(
      (res) => {
        if (active) setPayload(res)
      },
      (err) => {
        if (active) setError(typeof err === 'string' ? err : 'Couldn’t open this file.')
      },
    )
    return () => {
      active = false
    }
  }, [subjectId, port, file.id, file.disk, initialPage, isPdf, mime, isText])

  useEffect(() => {
    if (embedded || !isPdf || totalPages <= 1) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (e.key === 'ArrowLeft') setPage((p) => Math.max(1, p - 1))
      else if (e.key === 'ArrowRight') setPage((p) => Math.min(totalPages, p + 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [embedded, isPdf, totalPages, page])

  const decodedText = useMemo(() => {
    if (!payload?.data || !isText) return ''
    const raw = decodeUtf8(payload.data)
    if (ext === 'json') {
      try {
        return JSON.stringify(JSON.parse(raw), null, 2)
      } catch {
        return raw
      }
    }
    return raw
  }, [payload?.data, isText, ext])

  const table = useMemo(() => {
    if (!isTable || !decodedText) return undefined
    return parseDelimited(decodedText, ext === 'tsv' ? '\t' : ',')
  }, [isTable, decodedText, ext])

  const notebookCells = useMemo(() => {
    if (!isNotebook || !decodedText) return null
    return parseNotebook(decodedText)
  }, [isNotebook, decodedText])

  return (
    <section className={embedded ? 'file-viewer embedded' : 'file-viewer'} aria-label={'Viewing ' + file.name}>
      <header className="file-viewer-bar">
        {!embedded && (
          <div className="file-viewer-title">
            {close && (
              <button className="back-link" onClick={close}>
                <ArrowLeft /> {backLabel}
              </button>
            )}
            <FileBadge name={file.name} compact />
            <div className="file-viewer-meta">
              <strong title={file.name}>{file.name}</strong>
              <small>
                {file.disk ? formatFileSize(file.disk.size) + ' · ' + folderLabel(file.disk.path) : 'Saved text'}
              </small>
            </div>
          </div>
        )}
        <div className="file-viewer-controls">
          {isPdf && totalPages > 0 && (
            <div className="viewer-pager">
              <button
                className="icon"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft />
              </button>
              <label className="viewer-page-jump">
                <input
                  type="number"
                  aria-label="Page number"
                  min={1}
                  max={totalPages}
                  value={page}
                  onChange={(e) => {
                    const next = Number(e.target.value)
                    if (Number.isInteger(next) && next >= 1 && next <= totalPages) setPage(next)
                  }}
                />
                <span>/ {totalPages}</span>
              </label>
              <button
                className="icon"
                aria-label="Next page"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight />
              </button>
            </div>
          )}
          {(isPdf || mime) && (
            <div className="viewer-zoom">
              <button
                className="icon"
                aria-label="Zoom out"
                disabled={zoom <= 0.5}
                onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
              >
                <ZoomOut />
              </button>
              <button className="zoom-reset" onClick={() => setZoom(1)}>
                {Math.round(zoom * 100)}%
              </button>
              <button
                className="icon"
                aria-label="Zoom in"
                disabled={zoom >= 2.5}
                onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
              >
                <ZoomIn />
              </button>
            </div>
          )}
          {(isMarkdown || isTable || (isNotebook && notebookCells)) && (
            <button onClick={() => setRawView((v) => !v)}>{rawView ? 'Formatted' : 'Raw'}</button>
          )}
          {canReveal && (
            <button
              title="Reveal in Finder"
              onClick={() => void port.folder?.manage(subjectId, 'reveal')}
            >
              <FolderOpen /> Finder
            </button>
          )}
          {ask && (
            <button
              className="primary"
              onClick={() =>
                ask(
                  isPdf && totalPages > 0
                    ? 'In ' + file.name + ' (page ' + page + '), '
                    : 'In ' + file.name + ', ',
                )
              }
            >
              <MessageSquare /> Ask teacher
            </button>
          )}
        </div>
      </header>
      <div className="file-viewer-body">
        {error ? (
          <div className="viewer-fallback">
            <p role="alert">{error}</p>
            {canReveal && (
              <button onClick={() => void port.folder?.manage(subjectId, 'reveal')}>
                <FolderOpen /> Reveal in Finder
              </button>
            )}
          </div>
        ) : !payload ? (
          <p className="viewer-loading" role="status">
            <Loader2 className="spin" aria-hidden="true" /> Loading {file.name}…
          </p>
        ) : isPdf ? (
          <PdfCanvasViewer data={payload.data} page={page} zoom={zoom} onPages={setTotalPages} />
        ) : mime ? (
          <div className="viewer-image-stage">
            <img
              src={'data:' + mime + ';base64,' + payload.data}
              alt={file.name}
              style={{ transform: zoom === 1 ? undefined : 'scale(' + zoom + ')', transformOrigin: 'top center' }}
            />
          </div>
        ) : isMarkdown && !rawView ? (
          <article className="viewer-prose">
            <MathText>{decodedText}</MathText>
          </article>
        ) : isNotebook && notebookCells && !rawView ? (
          <div className="viewer-notebook">
            {notebookCells.map((cell, i) => {
              const src = Array.isArray(cell.source) ? cell.source.join('') : (cell.source ?? '')
              if (cell.cell_type === 'markdown') {
                return (
                  <article key={i} className="viewer-nb-md">
                    <MathText>{src}</MathText>
                  </article>
                )
              }
              return (
                <div key={i} className="viewer-nb-code">
                  <small>In [{cell.execution_count ?? i + 1}]</small>
                  <pre>{src}</pre>
                </div>
              )
            })}
          </div>
        ) : isTable && table && !rawView ? (
          <div className="viewer-table-wrap">
            {table.truncated && <small>Showing first 500 rows. Switch to Raw or open in Finder for all rows.</small>}
            <table className="viewer-table">
              {table.rows[0] && (
                <thead>
                  <tr>
                    {table.rows[0].map((cell, i) => (
                      <th key={i}>{cell}</th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {table.rows.slice(1).map((r, ri) => (
                  <tr key={ri}>
                    {r.map((cell, ci) => (
                      <td key={ci}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : isText ? (
          <pre className="viewer-code">{decodedText}</pre>
        ) : (
          <div className="viewer-fallback">
            <FileBadge name={file.name} />
            <h3>{file.name}</h3>
            <p>
              {ext ? '.' + ext.toUpperCase() : 'This'} files open in macOS apps rather than inside the canvas. Your
              teacher can still read this file when you ask a question.
            </p>
            <div className="study-line">
              {canReveal && (
                <button className="primary" onClick={() => void port.folder?.manage(subjectId, 'reveal')}>
                  <FolderOpen /> Reveal in Finder
                </button>
              )}
              {ask && (
                <button onClick={() => ask('In ' + file.name + ', ')}>
                  <MessageSquare /> Ask teacher about it
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
