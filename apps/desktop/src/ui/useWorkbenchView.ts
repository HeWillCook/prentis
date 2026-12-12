import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { DraftingRoom } from './Appearance'

// Pane state belongs to the mounted workspace, never to a journal revision.
export function useWorkbenchView({ inLesson = true, guided = true, reviewing = false }: {
  inLesson?: boolean; guided?: boolean; reviewing?: boolean
} = {}) {
  const drafting = useContext(DraftingRoom)
  const [width, setSplit] = useState<number>()
  const split = width ?? (drafting ? 50 : 38)
  const [hidden, setHidden] = useState(false)
  const [narrow, setNarrow] = useState<boolean | undefined>(
    typeof ResizeObserver === 'undefined' ? false : undefined)
  const [drawing, setDrawing] = useState(false)
  const panes = useRef<HTMLElement>(null)
  const openDrawing = useRef<HTMLButtonElement>(null)
  const backToChat = useRef<HTMLButtonElement>(null)
  const focus = useRef<'open' | 'back' | 'reorder'>(undefined)
  const showBench = guided && narrow !== undefined && (reviewing || (narrow ? drawing : !hidden))
  const showChat = !narrow || !showBench

  useLayoutEffect(() => {
    const node = panes.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setNarrow(entry.contentRect.width <= 680)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [inLesson])

  function focusReorder() {
    const node = panes.current
    const move = node?.querySelector<HTMLButtonElement>('.row-end button:enabled, .text-order button:enabled')
    const target = move ?? node?.querySelector<HTMLButtonElement>('.playback button:enabled')
    target?.focus()
  }

  // Move focus in the same commit that reveals the destination, before the next keystroke.
  useLayoutEffect(() => {
    if (focus.current === 'back') backToChat.current?.focus()
    if (focus.current === 'open') openDrawing.current?.focus()
    if (focus.current === 'reorder') focusReorder()
    focus.current = undefined
  })

  function changePane(open: boolean) {
    if (narrow) {
      setDrawing(open)
      focus.current = open ? 'back' : 'open'
    } else setHidden(!open)
  }
  function reveal(reorder = false) {
    setHidden(false)
    setDrawing(true)
    if (!reorder) return
    if (showBench) focusReorder()
    else focus.current = 'reorder'
  }
  function resize(percent: number) {
    setSplit(Math.max(30, Math.min(55, Math.round(percent))))
  }
  return { split, resize, panes, hidden, narrow, setDrawing, openDrawing, backToChat, showBench, showChat, changePane, reveal }
}
