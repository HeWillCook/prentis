import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { beforeEach, expect, test, vi } from 'vitest'
import { newSubject } from '../src/app'
import type { StudioPort, Subject } from '../src/contracts'
import { FileViewer } from '../src/ui/FileViewer'
import { ReaderSelection } from '../src/ui/ReaderSelection'

const appMocks = vi.hoisted(() => ({
  saveReaderClip: vi.fn(),
  bankReaderSelection: vi.fn(),
}))
vi.mock('../src/app', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/app')>()
  return { ...actual, ...appMocks }
})

const clipsMock = vi.hoisted(() => ({ render: vi.fn() }))
vi.mock('../src/ui/ReaderClips', () => ({
  ReaderClips: (props: { data: Subject; edit: (next: Subject) => void; sourceId: string; page: number }) => {
    clipsMock.render(props)
    return null
  },
}))

const pdfMocks = vi.hoisted(() => ({ openPdf: vi.fn() }))
vi.mock('../src/ui/PdfReader', () => ({ openPdf: pdfMocks.openPdf }))

function selectText(element: Element, start = 0, end?: number) {
  const node = element.firstChild
  if (!node) throw new Error('expected text content')
  const range = document.createRange()
  range.setStart(node, start)
  range.setEnd(node, end ?? (node.textContent ?? '').length)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  fireEvent.mouseUp(element)
  return range
}

function setup(overrides: Partial<{ sourceId: string; page: number }> = {}) {
  const data = newSubject('s1', 'Writing')
  const edit = vi.fn()
  const onAsk = vi.fn()
  const base = {
    data,
    edit,
    sourceId: overrides.sourceId ?? 'source-a',
    page: overrides.page ?? 2,
    onAsk,
  }
  const view = render(
    <ReaderSelection {...base}>
      <p>Alpha beta gamma.</p>
    </ReaderSelection>,
  )
  const updated: Subject = { ...data, name: 'Updated' }
  const rerender = (next: Partial<typeof base> = {}) =>
    view.rerender(
      <ReaderSelection {...base} {...next}>
        <p>Alpha beta gamma.</p>
      </ReaderSelection>,
    )
  return { data, edit, onAsk, updated, view, rerender }
}

beforeEach(() => {
  appMocks.saveReaderClip.mockReset()
  appMocks.bankReaderSelection.mockReset()
  clipsMock.render.mockReset()
  pdfMocks.openPdf.mockReset()
  window.getSelection()?.removeAllRanges()
})

test('selecting text inside the reader offers the actions and shows actor clips for this source and page', () => {
  const { data, view } = setup()
  expect(clipsMock.render).toHaveBeenLastCalledWith(
    expect.objectContaining({ data, sourceId: 'source-a', page: 2, edit: expect.any(Function) }),
  )
  expect(screen.queryByRole('toolbar', { name: /selection/i })).toBeNull()
  const paragraph = view.getByText('Alpha beta gamma.')
  selectText(paragraph, 6, 16)
  const toolbar = screen.getByRole('toolbar', { name: /selection/i })
  expect(Array.from(toolbar.querySelectorAll('button')).map((button) => button.textContent?.trim())).toEqual([
    'Highlight',
    'Add to bank',
    'Ask',
  ])
  expect(toolbar).toContainElement(screen.getByRole('button', { name: 'Highlight' }))
})

test('Highlight saves the selected text, clears the selection and opens its note field', async () => {
  const { data, edit, updated, rerender } = setup()
  const withClip = { ...updated, clips: [{ id: 'new-clip', sourceId: 'source-a', page: 2, text: 'beta gamma', kind: 'highlight' as const, createdAt: 1 }] }
  appMocks.saveReaderClip.mockReturnValue({ data: withClip })
  const paragraph = screen.getByText('Alpha beta gamma.')
  selectText(paragraph, 6, 16)
  await userEvent.click(screen.getByRole('button', { name: 'Highlight' }))
  expect(appMocks.saveReaderClip).toHaveBeenCalledTimes(1)
  expect(appMocks.saveReaderClip).toHaveBeenCalledWith(
    data,
    'source-a',
    2,
    'beta gamma',
    expect.objectContaining({ now: expect.any(Number), day: expect.any(String), id: expect.any(Function) }),
  )
  expect(edit).toHaveBeenCalledWith(withClip)
  expect(screen.queryByRole('toolbar', { name: /selection/i })).toBeNull()
  expect(window.getSelection()?.toString() ?? '').toBe('')
  expect(screen.getByRole('status')).toHaveTextContent('Highlighted. Add a note below if you like.')
  // The parent's new subject flows into the page's notes with the new highlight's editor open.
  rerender({ data: withClip })
  expect(clipsMock.render).toHaveBeenLastCalledWith(expect.objectContaining({ data: withClip, focusClipId: 'new-clip' }))
})

test('Add to bank calls the bank action on the selected text', async () => {
  const { data, edit, updated } = setup()
  appMocks.bankReaderSelection.mockReturnValue({ data: updated })
  selectText(screen.getByText('Alpha beta gamma.'), 6, 16)
  await userEvent.click(screen.getByRole('button', { name: 'Add to bank' }))
  expect(appMocks.bankReaderSelection).toHaveBeenCalledWith(
    data,
    'source-a',
    2,
    'beta gamma',
    expect.objectContaining({ now: expect.any(Number), day: expect.any(String), id: expect.any(Function) }),
  )
  expect(edit).toHaveBeenCalledWith(updated)
  expect(appMocks.saveReaderClip).not.toHaveBeenCalled()
})

test('Ask hands the selected text to onAsk only and sends nothing', async () => {
  const { edit, onAsk } = setup()
  selectText(screen.getByText('Alpha beta gamma.'), 6, 16)
  await userEvent.click(screen.getByRole('button', { name: 'Ask' }))
  expect(onAsk).toHaveBeenCalledWith('beta gamma')
  expect(edit).not.toHaveBeenCalled()
  expect(appMocks.saveReaderClip).not.toHaveBeenCalled()
  expect(appMocks.bankReaderSelection).not.toHaveBeenCalled()
})

test('a refused save reports the reason and does not edit the subject', async () => {
  const { data, edit } = setup()
  appMocks.saveReaderClip.mockReturnValue({ data, reason: 'That selection is too long to save.' })
  selectText(screen.getByText('Alpha beta gamma.'), 6, 16)
  await userEvent.click(screen.getByRole('button', { name: 'Highlight' }))
  expect(screen.getByRole('alert')).toHaveTextContent('That selection is too long to save.')
  expect(edit).not.toHaveBeenCalled()
  expect(screen.getByRole('toolbar', { name: /selection/i })).toBeInTheDocument()
})

test('selections outside the reader or crossing its boundary are ignored', () => {
  const data = newSubject('s1', 'Writing')
  render(
    <>
      <p>Outside words.</p>
      <ReaderSelection data={data} edit={vi.fn()} sourceId="source-a" page={1} onAsk={vi.fn()}>
        <p>Inside words.</p>
      </ReaderSelection>
    </>,
  )
  selectText(screen.getByText('Outside words.'), 0, 7)
  expect(screen.queryByRole('toolbar', { name: /selection/i })).toBeNull()

  window.getSelection()?.removeAllRanges()
  const outside = screen.getByText('Outside words.').firstChild!
  const inside = screen.getByText('Inside words.').firstChild!
  const crossing = document.createRange()
  crossing.setStart(outside, 0)
  crossing.setEnd(inside, 6)
  const selection = window.getSelection()!
  selection.addRange(crossing)
  fireEvent.mouseUp(screen.getByText('Inside words.'))
  expect(screen.queryByRole('toolbar', { name: /selection/i })).toBeNull()
})

test('keyboard selection, ⌘K access, arrow navigation and Escape work on the actions', async () => {
  const { rerender } = setup()
  const paragraph = screen.getByText('Alpha beta gamma.')
  selectText(paragraph, 6, 16)
  expect(screen.getByRole('toolbar', { name: /selection/i })).toBeInTheDocument()

  expect(fireEvent.keyDown(window, { key: 'k', metaKey: true })).toBe(false)
  const highlight = screen.getByRole('button', { name: 'Highlight' })
  await waitFor(() => expect(highlight).toHaveFocus())

  await userEvent.keyboard('{ArrowRight}')
  expect(screen.getByRole('button', { name: 'Add to bank' })).toHaveFocus()
  await userEvent.keyboard('{End}')
  expect(screen.getByRole('button', { name: 'Ask' })).toHaveFocus()
  await userEvent.keyboard('{Home}')
  expect(highlight).toHaveFocus()

  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('toolbar', { name: /selection/i })).toBeNull()

  // A programmatic selection update (as a screen reader or keyboard selection makes) also surfaces actions.
  selectText(paragraph, 0, 5)
  expect(screen.getByRole('toolbar', { name: /selection/i })).toBeInTheDocument()

  // Changing file or page clears a stale selection.
  rerender({ page: 3 })
  expect(screen.queryByRole('toolbar', { name: /selection/i })).toBeNull()
  expect(window.getSelection()?.toString() ?? '').toBe('')
  selectText(paragraph, 6, 16)
  expect(screen.getByRole('toolbar', { name: /selection/i })).toBeInTheDocument()
  rerender({ sourceId: 'source-b' })
  expect(screen.queryByRole('toolbar', { name: /selection/i })).toBeNull()
})

test('a selectionchange from an assistive or keyboard selection also surfaces actions', () => {
  const data = newSubject('s1', 'Writing')
  render(
    <ReaderSelection data={data} edit={vi.fn()} sourceId="source-a" page={1} onAsk={vi.fn()}>
      <p>Keyboard selected words.</p>
    </ReaderSelection>,
  )
  const paragraph = screen.getByText('Keyboard selected words.')
  const range = document.createRange()
  range.setStart(paragraph.firstChild!, 0)
  range.setEnd(paragraph.firstChild!, 8)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  act(() => {
    document.dispatchEvent(new Event('selectionchange'))
  })
  expect(screen.getByRole('toolbar', { name: /selection/i })).toBeInTheDocument()
  const chord = fireEvent.keyDown(window, { key: 'k', metaKey: true })
  expect(chord).toBe(false)
})

test('FileViewer wires text files through ReaderSelection only when the reader prop is given', async () => {
  const text = 'Alpha beta gamma.'
  const basePort = {
    folder: {
      status: async () => null,
      manage: async () => null,
      stage: async () => {},
      copy: async () => ({ path: 'notes.txt', size: text.length, stamp: '1' }),
      readFile: async () => ({ data: btoa(text), size: text.length }),
      warning: () => undefined,
    },
    list: async () => [],
    load: async () => ({ revision: 0, data: newSubject('s1', 'Writing') }),
    save: async (_data: Subject, revision: number) => revision + 1,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready' as const,
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  } satisfies StudioPort
  const file = { id: 'file-1', name: 'notes.txt', disk: { path: 'notes.txt', size: text.length, stamp: '1' } }
  const data = newSubject('s1', 'Writing')
  const edit = vi.fn()
  const onAsk = vi.fn()
  const updated: Subject = { ...data, name: 'Updated' }
  appMocks.saveReaderClip.mockReturnValue({ data: updated })

  const plain = render(<FileViewer subjectId="s1" port={basePort} file={file} />)
  await waitFor(() => expect(plain.container.querySelector('.viewer-code')).toHaveTextContent(text))
  expect(clipsMock.render).not.toHaveBeenCalled()
  selectText(plain.container.querySelector('.viewer-code')!, 6, 16)
  expect(screen.queryByRole('toolbar', { name: /selection/i })).toBeNull()
  plain.unmount()
  window.getSelection()?.removeAllRanges()

  const withReader = render(
    <FileViewer
      subjectId="s1"
      port={basePort}
      file={file}
      reader={{ data, edit, onAsk }}
    />,
  )
  await waitFor(() => expect(withReader.container.querySelector('.viewer-code')).toHaveTextContent(text))
  expect(clipsMock.render).toHaveBeenLastCalledWith(
    expect.objectContaining({ data, sourceId: 'file-1', page: 1, edit }),
  )
  selectText(withReader.container.querySelector('.viewer-code')!, 6, 16)
  await userEvent.click(screen.getByRole('button', { name: 'Highlight' }))
  expect(appMocks.saveReaderClip).toHaveBeenCalledWith(
    data,
    'file-1',
    1,
    'beta gamma',
    expect.anything(),
  )
  expect(edit).toHaveBeenCalledWith(updated)
})

function pdfPort(data: string): StudioPort {
  return {
    folder: {
      status: async () => null,
      manage: async () => null,
      stage: async () => {},
      copy: async () => ({ path: 'paper.pdf', size: data.length, stamp: '1' }),
      readFile: async () => ({ data, size: data.length }),
      warning: () => undefined,
    },
    list: async () => [],
    load: async () => ({ revision: 0, data: newSubject('s1', 'Physics') }),
    save: async (_data: Subject, revision: number) => revision + 1,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready' as const,
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  }
}

function pdfDocument() {
  const doc = {
    numPages: 2,
    loadingTask: { destroy: async () => {} },
    getPage: async (pageNumber: number) => ({
      getTextContent: async () => ({
        items: [{ str: 'Page ' + pageNumber + ' marker.' }, { str: 'Second phrase.' }],
      }),
      getViewport: ({ scale }: { scale: number }) => ({ scale, width: 612 * scale, height: 792 * scale }),
      render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
    }),
  }
  return doc as unknown as PDFDocumentProxy
}

test('FileViewer wires PDF page text through ReaderSelection and clears it when the page changes', async () => {
  const bytes = btoa('%PDF-1.4')
  pdfMocks.openPdf.mockResolvedValue(pdfDocument())
  const data = newSubject('s1', 'Physics')
  const edit = vi.fn()
  const onAsk = vi.fn()
  const updated: Subject = { ...data, name: 'Updated' }
  appMocks.bankReaderSelection.mockReturnValue({ data: updated })

  render(
    <FileViewer
      subjectId="s1"
      port={pdfPort(bytes)}
      file={{ id: 'paper-1', name: 'paper.pdf', disk: { path: 'paper.pdf', size: bytes.length, stamp: '1' } }}
      reader={{ data, edit, onAsk }}
    />,
  )
  const summary = await screen.findByText('Page 1 text')
  const details = summary.closest('details')!
  details.open = true
  const paragraph = await screen.findByText('Page 1 marker. Second phrase.')
  expect(clipsMock.render).toHaveBeenLastCalledWith(
    expect.objectContaining({ data, sourceId: 'paper-1', page: 1, edit }),
  )
  selectText(paragraph, 5, 11)
  await userEvent.click(screen.getByRole('button', { name: 'Add to bank' }))
  expect(appMocks.bankReaderSelection).toHaveBeenCalledWith(
    data,
    'paper-1',
    1,
    '1 mark',
    expect.objectContaining({ now: expect.any(Number) }),
  )
  expect(edit).toHaveBeenCalledWith(updated)

  selectText(paragraph, 5, 11)
  expect(screen.getByRole('toolbar', { name: /selection/i })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(screen.queryByRole('toolbar', { name: /selection/i })).toBeNull()
  await waitFor(() =>
    expect(clipsMock.render).toHaveBeenLastCalledWith(
      expect.objectContaining({ sourceId: 'paper-1', page: 2 }),
    ),
  )
  expect(await screen.findByText('Page 2 marker. Second phrase.')).toBeInTheDocument()
})

test('the action bar and notices render at the page level so a contained ancestor cannot push them off-screen', () => {
  // container-type, transform or contain on any ancestor turns position: fixed into a box-relative
  // position; the Beat example and the study board both set container-type, which hid the bar.
  const data = newSubject('s1', 'Writing')
  render(
    <div data-testid="contained" style={{ containerType: 'inline-size' }}>
      <ReaderSelection data={data} edit={vi.fn()} sourceId="source-a" page={2} onAsk={vi.fn()}>
        <p>Alpha beta gamma.</p>
      </ReaderSelection>
    </div>,
  )
  selectText(screen.getByText('Alpha beta gamma.'))
  const bar = screen.getByRole('toolbar', { name: 'Selection actions' })
  expect(screen.getByTestId('contained').contains(bar)).toBe(false)
  expect(bar.parentElement).toBe(document.body)
})

test('inside an open modal dialog the action bar joins the dialog, not the inert page behind it', () => {
  const data = newSubject('s1', 'Writing')
  render(
    <dialog open data-testid="modal">
      <ReaderSelection data={data} edit={vi.fn()} sourceId="source-a" page={2} onAsk={vi.fn()}>
        <p>Alpha beta gamma.</p>
      </ReaderSelection>
    </dialog>,
  )
  selectText(screen.getByText('Alpha beta gamma.'))
  const bar = screen.getByRole('toolbar', { name: 'Selection actions' })
  expect(bar.parentElement).toBe(screen.getByTestId('modal'))
})
