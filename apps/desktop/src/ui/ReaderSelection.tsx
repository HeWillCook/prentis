import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { bankReaderSelection, saveReaderClip } from '../app'
import type { Subject } from '../contracts'
import { localClock } from './clock'
import { ReaderClips } from './ReaderClips'

export type ReaderSelectionProps = {
  children: ReactNode
  data: Subject
  edit: (next: Subject) => void
  sourceId: string
  page: number
  onAsk: (text: string) => void
}

type ActiveSelection = { text: string; top: number; left: number }

// A modal <dialog> sits in the top layer and makes the rest of the page inert, so inside one
// the bar joins that dialog; everywhere else it joins the page body.
function floating(node: ReactNode, from: Element | null) {
  if (typeof document === 'undefined') return node
  return createPortal(node, from?.closest('dialog[open]') ?? document.body)
}

const barStyle = {
  position: 'fixed',
  zIndex: 40,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 6,
  padding: '6px 8px',
  borderRadius: 10,
  border: '1px solid var(--line, rgba(0, 0, 0, .18))',
  background: 'var(--surface, #fff)',
  color: 'var(--ink, inherit)',
  boxShadow: '0 6px 20px rgba(0, 0, 0, .16)',
} as const

const noteStyle = {
  position: 'fixed',
  left: 12,
  bottom: 12,
  zIndex: 41,
  margin: 0,
  padding: '6px 10px',
  borderRadius: 8,
  border: '1px solid var(--line, rgba(0, 0, 0, .18))',
  background: 'var(--surface, #fff)',
  color: 'var(--ink, inherit)',
  boxShadow: '0 6px 20px rgba(0, 0, 0, .16)',
} as const

// A selection layer over one readable source. It only takes text from its own subtree,
// keeps the action bar out of the flow (fixed, so the viewer's layout and scroll stay put),
// and renders the saved clips for the same source and page beside the text.
export function ReaderSelection({ children, data, edit, sourceId, page, onAsk }: ReaderSelectionProps) {
  const scopeRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const pickedRef = useRef<ActiveSelection | undefined>(undefined)
  const pendingFocusRef = useRef(false)
  const suppressReleaseRef = useRef(false)
  const [picked, setPickedState] = useState<ActiveSelection>()
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState('')
  const [justSaved, setJustSaved] = useState<string>()

  const setPicked = useCallback((next: ActiveSelection | undefined) => {
    pickedRef.current = next
    setPickedState(next)
  }, [])

  const selectionInScope = useCallback((): ActiveSelection | undefined => {
    const scope = scopeRef.current
    if (!scope || typeof window === 'undefined' || typeof window.getSelection !== 'function') return undefined
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return undefined
    let range: Range
    try {
      range = selection.getRangeAt(0)
    } catch {
      return undefined
    }
    if (!range || range.collapsed) return undefined
    const start = range.startContainer
    const end = range.endContainer
    if (!start || !end || !scope.contains(start) || !scope.contains(end)) return undefined
    const text = selection.toString().trim()
    if (!text) return undefined
    let top = 48
    let left = 12
    try {
      const rect = range.getBoundingClientRect()
      if (rect && (rect.width || rect.height || rect.top || rect.left)) {
        top = rect.bottom + 8
        left = rect.left
      }
    } catch {
      // jsdom and detached ranges have no layout; the fixed fallback position is enough.
    }
    return { text, top, left }
  }, [])

  const clearBrowserSelection = useCallback(() => {
    const scope = scopeRef.current
    if (!scope || typeof window === 'undefined' || typeof window.getSelection !== 'function') return
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return
    try {
      const range = selection.getRangeAt(0)
      if (scope.contains(range.startContainer) || scope.contains(range.endContainer)) selection.removeAllRanges()
    } catch {
      // A browser without removable ranges simply keeps its visual selection.
    }
  }, [])

  const close = useCallback(() => {
    setPicked(undefined)
    setProblem('')
    clearBrowserSelection()
  }, [clearBrowserSelection, setPicked])

  const focusFirst = useCallback(() => {
    const button = toolbarRef.current?.querySelector<HTMLButtonElement>('button')
    if (!button) return false
    button.focus()
    return true
  }, [])

  const capture = useCallback(() => {
    const next = selectionInScope()
    if (!next) return
    setProblem('')
    setPicked(next)
  }, [selectionInScope, setPicked])

  useEffect(() => {
    const onSelectionChange = () => {
      const next = selectionInScope()
      if (next) {
        const current = pickedRef.current
        if (!current || current.text !== next.text || current.top !== next.top || current.left !== next.left) {
          setPicked(next)
        }
        return
      }
      // A non-empty selection outside this scope replaces any action bar we were showing.
      const selection = window.getSelection?.()
      if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return
      if (!selection.toString().trim()) {
        setPicked(undefined)
        return
      }
      const scope = scopeRef.current
      if (!scope) return
      try {
        const range = selection.getRangeAt(0)
        const start = range.startContainer
        const end = range.endContainer
        if (!start || !end || !scope.contains(start) || !scope.contains(end)) setPicked(undefined)
      } catch {
        // Ignore a transient selection while the document is changing.
      }
    }
    const onPointerDown = (event: Event) => {
      const target = event.target
      if (target instanceof Node && toolbarRef.current?.contains(target)) return
      const scope = scopeRef.current
      if (!(target instanceof Node) || !scope?.contains(target)) suppressReleaseRef.current = true
      setPicked(undefined)
    }
    const onRelease = () => {
      if (suppressReleaseRef.current) {
        suppressReleaseRef.current = false
        return
      }
      const next = selectionInScope()
      if (!next) return
      setProblem('')
      setPicked(next)
    }
    document.addEventListener('selectionchange', onSelectionChange)
    document.addEventListener('mouseup', onRelease)
    document.addEventListener('keyup', onRelease)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('mousedown', onPointerDown, true)
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange)
      document.removeEventListener('mouseup', onRelease)
      document.removeEventListener('keyup', onRelease)
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('mousedown', onPointerDown, true)
    }
  }, [selectionInScope, setPicked])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (event.key === 'Escape' && pickedRef.current) {
        event.preventDefault()
        event.stopPropagation()
        event.stopImmediatePropagation()
        close()
        return
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      if (event.key.toLowerCase() !== 'k') return
      const current = selectionInScope()
      const active = current ?? pickedRef.current
      if (!active) return
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      setProblem('')
      if (current) setPicked(current)
      if (!focusFirst()) pendingFocusRef.current = true
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [close, focusFirst, selectionInScope, setPicked])

  useLayoutEffect(() => {
    if (!picked || !pendingFocusRef.current) return
    pendingFocusRef.current = false
    focusFirst()
  }, [focusFirst, picked])

  // A different file or page starts with no carried-over selection from the old view.
  useEffect(() => {
    setPicked(undefined)
    setProblem('')
    setNotice('')
    setJustSaved(undefined)
    clearBrowserSelection()
  }, [clearBrowserSelection, page, setPicked, sourceId])

  const highlight = useCallback(() => {
    const active = pickedRef.current
    if (!active) return
    setProblem('')
    setNotice('')
    let result: { data: Subject; reason?: string }
    try {
      result = saveReaderClip(data, sourceId, page, active.text, localClock())
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That selection could not be saved.')
      return
    }
    if (result.reason) {
      setProblem(result.reason)
      return
    }
    edit(result.data)
    // The note field opens on the new highlight below the page, so a note is one step away.
    setJustSaved(result.data.clips?.at(-1)?.id)
    setNotice('Highlighted. Add a note below if you like.')
    setPicked(undefined)
    clearBrowserSelection()
  }, [clearBrowserSelection, data, edit, page, setPicked, sourceId])

  const addToBank = useCallback(() => {
    const active = pickedRef.current
    if (!active) return
    setProblem('')
    setNotice('')
    let result: { data: Subject; reason?: string }
    try {
      result = bankReaderSelection(data, sourceId, page, active.text, localClock())
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That selection could not be added to your bank.')
      return
    }
    if (result.reason) {
      setProblem(result.reason)
      return
    }
    edit(result.data)
    setNotice('Added to your bank.')
    setPicked(undefined)
    clearBrowserSelection()
  }, [clearBrowserSelection, data, edit, page, setPicked, sourceId])

  const ask = useCallback(() => {
    const active = pickedRef.current
    if (!active) return
    onAsk(active.text)
    setProblem('')
    setNotice('')
    setPicked(undefined)
    clearBrowserSelection()
  }, [clearBrowserSelection, onAsk, setPicked])

  const onToolbarKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(toolbarRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
    if (!buttons.length) return
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault()
      buttons[index < 0 ? 0 : (index + 1) % buttons.length]?.focus()
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault()
      buttons[index < 0 ? buttons.length - 1 : (index - 1 + buttons.length) % buttons.length]?.focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      buttons[0]?.focus()
    } else if (event.key === 'End') {
      event.preventDefault()
      buttons[buttons.length - 1]?.focus()
    }
  }

  return (
    <>
      <div
        ref={scopeRef}
        className="reader-selection-scope"
        style={{ display: 'contents' }}
        onMouseUp={capture}
        onKeyUp={(event) => {
          if (event.shiftKey || event.key.startsWith('Arrow') || event.metaKey) capture()
        }}
      >
        {children}
      </div>
      {/* Portaled to the page: container-type, transform or contain on any ancestor (the study
          board, a Beat example) would otherwise turn position: fixed into a box-relative spot. */}
      {picked && floating(
        <div
          ref={toolbarRef}
          role="toolbar"
          aria-label="Selection actions"
          className="reader-selection-actions"
          onKeyDown={onToolbarKeyDown}
          onMouseDown={(event) => event.preventDefault()}
          style={{
            ...barStyle,
            top: Math.max(8, Math.round(picked.top)),
            left: Math.max(8, Math.round(picked.left)),
          }}
        >
          <button type="button" onClick={highlight}>
            Highlight
          </button>
          <button type="button" onClick={addToBank}>
            Add to bank
          </button>
          <button type="button" onClick={ask}>
            Ask
          </button>
        </div>,
        scopeRef.current,
      )}
      {problem &&
        floating(
          <p role="alert" className="reader-selection-problem" style={noteStyle}>
            {problem}
          </p>,
          scopeRef.current,
        )}
      {notice &&
        !problem &&
        floating(
          <p role="status" className="reader-selection-notice" style={noteStyle}>
            {notice}
          </p>,
          scopeRef.current,
        )}
      <ReaderClips data={data} edit={edit} sourceId={sourceId} page={page} focusClipId={justSaved} />
    </>
  )
}
