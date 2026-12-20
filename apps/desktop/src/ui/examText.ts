import type { ExamPage } from '../app'
import type { StoredMaterial, StudioPort } from '../contracts'
import { openPdf } from './PdfReader'

// The text of one practice exam, page by page, read the way the reader reads it: from the
// file on disk for a folder subject, or from the saved page text otherwise. Nothing here
// contacts the teacher; the host bounds every page again before anything is sent.

const maxPages = 200

function bytesOf(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let at = 0; at < binary.length; at++) bytes[at] = binary.charCodeAt(at)
  return bytes
}

async function pdfPages(base64: string): Promise<ExamPage[]> {
  const doc = await openPdf(bytesOf(base64))
  try {
    const pages: ExamPage[] = []
    for (let page = 1; page <= Math.min(doc.numPages, maxPages); page++) {
      const content = await (await doc.getPage(page)).getTextContent()
      const text = content.items
        .map((part) => ('str' in part ? part.str + (part.hasEOL ? '\n' : ' ') : ''))
        .join('')
      pages.push({ page, text })
    }
    return pages
  } finally {
    await doc.loadingTask.destroy()
  }
}

// Plain text or Markdown is cut into page-sized pieces on blank lines.
function textPages(text: string): ExamPage[] {
  const pages: ExamPage[] = []
  let current = ''
  for (const block of text.split(/\n{2,}/)) {
    if (current && current.length + block.length > 4000) {
      pages.push({ page: pages.length + 1, text: current })
      current = ''
    }
    current += (current ? '\n\n' : '') + block
  }
  if (current.trim()) pages.push({ page: pages.length + 1, text: current })
  return pages
}

export async function examPages(subjectId: string, source: StoredMaterial, port: StudioPort): Promise<ExamPage[]> {
  if (source.disk) {
    if (!port.folder?.readFile) throw new Error('This file can’t be read in this mode.')
    const file = await port.folder.readFile(subjectId, source.disk.path)
    if (/\.pdf$/i.test(source.name) || /\.pdf$/i.test(source.disk.path)) return pdfPages(file.data)
    if (/\.(md|markdown|txt)$/i.test(source.disk.path)) {
      return textPages(new TextDecoder().decode(bytesOf(file.data)))
    }
    throw new Error('Choose a PDF, Markdown or text file.')
  }
  if (source.count) {
    const pages: ExamPage[] = []
    for (let from = 0; from < Math.min(source.count, maxPages); ) {
      const batch = await port.readMaterial(subjectId, source.id, from, '')
      if (!batch.length) break
      for (const passage of batch) pages.push({ page: passage.page + 1, text: passage.text })
      from = batch[batch.length - 1]!.page + 1
    }
    return pages.sort((left, right) => left.page - right.page)
  }
  throw new Error('This file has no text the teacher can read.')
}
