import { useEffect, type RefObject } from 'react'

// Readable blocks the line-focus setting can walk. Outer blocks win over their nested
// text spans so a step is one Tab stop, not one per Markdown span. Understanding
// questions, answers and status feedback are excluded on purpose: they stay fully visible.
export const READING_BLOCK_SELECTOR = [
  '.study-log article p',
  '.beat-explain-say',
  '.beat-milestone p',
  '.beat-walk-why',
  '.beat-block > p',
  '.md-paragraph',
  '.bank-fact',
  '.bank-note',
  '.bank-answer-body',
  '.bank-answer-when',
  '.bank-lookup-body p',
  '.module-chat-text p',
  '.module-chat-text .math-copy',
  '.reference .math-copy',
  '.personal-note .math-copy',
  '.today-reason',
  '.today-offer p',
  '.practice-note',
  '.practice-item h3',
  '.viewer-prose p',
  '.reading p',
  '.explanation .help-label',
  '.figure-note',
  '[data-reading-block]',
].join(',')

const EXCLUDED_ANCESTOR =
  "[role='status'], [aria-live], label, .beat-explain-ask, [data-answer-block]"

type LineBox = { left: number; top: number; right: number; bottom: number }

function isExcluded(el: HTMLElement) {
  return !!el.closest(EXCLUDED_ANCESTOR) || el.getAttribute('aria-hidden') === 'true'
}

/** The outermost uncounted reading blocks in `root`, in document order. */
export function readingBlocks(root: ParentNode): HTMLElement[] {
  const candidates = Array.from(root.querySelectorAll<HTMLElement>(READING_BLOCK_SELECTOR))
  return candidates.filter((el) => {
    if (isExcluded(el)) return false
    return !el.parentElement?.closest(READING_BLOCK_SELECTOR)
  })
}

function linesOf(block: HTMLElement): LineBox[] {
  const range = document.createRange()
  range.selectNodeContents(block)
  const rects =
    typeof range.getClientRects === 'function'
      ? Array.from(range.getClientRects())
      : []
  const boxes: LineBox[] = []
  for (const rect of rects) {
    if (rect.width <= 0 || rect.height <= 0) continue
    const center = (rect.top + rect.bottom) / 2
    const match = boxes.find(
      (box) => Math.abs((box.top + box.bottom) / 2 - center) <= Math.max(2, Math.min(box.bottom - box.top, rect.height) * 0.4),
    )
    if (match) {
      match.left = Math.min(match.left, rect.left)
      match.top = Math.min(match.top, rect.top)
      match.right = Math.max(match.right, rect.right)
      match.bottom = Math.max(match.bottom, rect.bottom)
    } else {
      boxes.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })
    }
  }
  boxes.sort((a, b) => a.top - b.top)
  if (!boxes.length) {
    const rect = block.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      boxes.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })
    }
  }
  return boxes
}

/**
 * Makes reading blocks keyboard reachable and tracks the line under the pointer or the
 * focused block. Listeners live only while `enabled` is true. Pointer movement is
 * coalesced into one rAF frame and only reads line rects for the hovered block; line
 * measurements are cached until the block, scroll position or viewport changes.
 */
export function useReadingFocus(rootRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const root = rootRef.current
    if (!root) return
    const host: HTMLElement = root
    const hasRaf = typeof requestAnimationFrame === 'function'
    const nextFrame = (cb: () => void) =>
      hasRaf ? requestAnimationFrame(() => cb()) : window.setTimeout(cb, 16)
    const cancelFrame = (id: number) => (hasRaf ? cancelAnimationFrame(id) : window.clearTimeout(id))

    const marked = new Map<HTMLElement, string | null>()
    let activeBlock: HTMLElement | null = null
    let activeLine = 0
    let lineBoxes: LineBox[] = []
    let cacheEpoch = 0
    let cachedBlock: HTMLElement | null = null
    let cachedEpoch = -1
    let cachedLines: LineBox[] = []
    let overlay: HTMLDivElement | null = null
    let lastOverlayKey = ''
    let pointerFrame = 0
    let pendingPoint: { x: number; y: number; target: EventTarget | null } | null = null
    let scanFrame = 0
    let scrollFrame = 0
    let focusTimer = 0

    function mark(block: HTMLElement) {
      if (marked.has(block)) return
      marked.set(block, block.getAttribute('tabindex'))
      block.dataset.readingBlock = ''
      block.tabIndex = 0
    }

    function scan() {
      for (const block of readingBlocks(host)) mark(block)
    }

    function getLines(block: HTMLElement, force = false) {
      if (!force && cachedBlock === block && cachedEpoch === cacheEpoch) return cachedLines
      cachedBlock = block
      cachedEpoch = cacheEpoch
      cachedLines = linesOf(block)
      return cachedLines
    }

    function ensureOverlay(container: HTMLElement) {
      if (!overlay) {
        overlay = document.createElement('div')
        overlay.className = 'reading-line-band'
        overlay.setAttribute('aria-hidden', 'true')
      }
      if (overlay.parentElement !== container) container.appendChild(overlay)
      return overlay
    }

    function hideOverlay() {
      if (overlay) overlay.style.display = 'none'
      lastOverlayKey = ''
    }

    function showLine(block: HTMLElement, index: number, lines: LineBox[]) {
      const clamped = lines.length ? Math.max(0, Math.min(index, lines.length - 1)) : 0
      if (block !== activeBlock) {
        activeBlock?.removeAttribute('data-reading-current')
        activeBlock = block
        block.setAttribute('data-reading-current', '')
      }
      activeLine = clamped
      lineBoxes = lines
      const rect = lines[clamped]
      if (!rect) {
        hideOverlay()
        return
      }
      const container = block.closest('dialog') ?? document.body
      const band = ensureOverlay(container)
      const key = [clamped, Math.round(rect.left), Math.round(rect.top), Math.round(rect.right - rect.left), Math.round(rect.bottom - rect.top)].join(':')
      if (key === lastOverlayKey && band.style.display === 'block') return
      lastOverlayKey = key
      band.style.display = 'block'
      band.style.left = rect.left + 'px'
      band.style.top = rect.top + 'px'
      band.style.width = rect.right - rect.left + 'px'
      band.style.height = rect.bottom - rect.top + 'px'
    }

    function clearActive(force = false) {
      if (!activeBlock) return
      if (!force && document.activeElement === activeBlock) return
      activeBlock.removeAttribute('data-reading-current')
      activeBlock = null
      activeLine = 0
      lineBoxes = []
      hideOverlay()
    }

    function pointerLine(block: HTMLElement, y: number, lines: LineBox[]) {
      let best = 0
      let bestDistance = Number.POSITIVE_INFINITY
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!
        if (y >= line.top - 2 && y <= line.bottom + 2) return i
        const distance = Math.abs(y - (line.top + line.bottom) / 2)
        if (distance < bestDistance) {
          bestDistance = distance
          best = i
        }
      }
      return best
    }

    function processPointer() {
      pointerFrame = 0
      const point = pendingPoint
      pendingPoint = null
      if (!point) return
      const target =
        point.target instanceof Element
          ? point.target
          : typeof document.elementFromPoint === 'function'
            ? document.elementFromPoint(point.x, point.y)
            : null
      const block = target instanceof Element ? target.closest<HTMLElement>('[data-reading-block]') : null
      if (!block || !host.contains(block)) {
        if (document.activeElement !== activeBlock) clearActive()
        return
      }
      const lines = getLines(block)
      showLine(block, pointerLine(block, point.y, lines), lines)
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType === 'touch') return
      pendingPoint = { x: event.clientX, y: event.clientY, target: event.target }
      if (!pointerFrame) pointerFrame = nextFrame(processPointer)
    }

    function onPointerLeave() {
      pendingPoint = null
      if (document.activeElement !== activeBlock) clearActive()
    }

    function onFocusIn(event: FocusEvent) {
      if (focusTimer) {
        window.clearTimeout(focusTimer)
        focusTimer = 0
      }
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const block = target.closest<HTMLElement>('[data-reading-block]')
      if (!block || !host.contains(block)) {
        if (activeBlock && !host.contains(document.activeElement)) clearActive(true)
        else if (activeBlock && document.activeElement !== activeBlock) clearActive(true)
        return
      }
      showLine(block, 0, getLines(block, true))
    }

    function onFocusOut() {
      // Let the next focusin decide which block holds focus.
      if (focusTimer) window.clearTimeout(focusTimer)
      focusTimer = window.setTimeout(() => {
        focusTimer = 0
        if (document.activeElement === activeBlock) return
        if (!document.activeElement || !document.activeElement.closest('[data-reading-block]')) clearActive(true)
      }, 0)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (!activeBlock || event.target !== activeBlock) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const lines = getLines(activeBlock)
      if (!lines.length) return
      let next = activeLine
      if (event.key === 'ArrowDown') next = Math.min(lines.length - 1, activeLine + 1)
      else if (event.key === 'ArrowUp') next = Math.max(0, activeLine - 1)
      else if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = lines.length - 1
      else return
      event.preventDefault()
      if (next === activeLine) return
      showLine(activeBlock, next, lines)
      const line = lines[next]!
      if (line.top < 8 || line.bottom > window.innerHeight - 8) {
        activeBlock.scrollIntoView?.({ block: 'nearest' })
      }
    }

    function onScroll() {
      cacheEpoch++
      if (!activeBlock || scrollFrame) return
      scrollFrame = nextFrame(() => {
        scrollFrame = 0
        if (!activeBlock) return
        showLine(activeBlock, activeLine, getLines(activeBlock, true))
      })
    }

    function onResize() {
      cacheEpoch++
      onScroll()
    }

    scan()
    const observer =
      typeof MutationObserver === 'undefined'
        ? undefined
        : new MutationObserver((records) => {
            // New or changed text invalidates cached line rects for the hovered block only.
            cacheEpoch++
            if (!records.some((record) => record.type === 'childList')) return
            if (scanFrame) return
            scanFrame = nextFrame(() => {
              scanFrame = 0
              scan()
            })
          })
    observer?.observe(host, { childList: true, subtree: true, characterData: true })
    host.addEventListener('pointermove', onPointerMove, { passive: true })
    host.addEventListener('pointerleave', onPointerLeave)
    host.addEventListener('focusin', onFocusIn, true)
    host.addEventListener('focusout', onFocusOut, true)
    host.addEventListener('keydown', onKeyDown)
    host.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)

    return () => {
      observer?.disconnect()
      if (pointerFrame) cancelFrame(pointerFrame)
      if (scanFrame) cancelFrame(scanFrame)
      if (scrollFrame) cancelFrame(scrollFrame)
      if (focusTimer) window.clearTimeout(focusTimer)
      host.removeEventListener('pointermove', onPointerMove)
      host.removeEventListener('pointerleave', onPointerLeave)
      host.removeEventListener('focusin', onFocusIn, true)
      host.removeEventListener('focusout', onFocusOut, true)
      host.removeEventListener('keydown', onKeyDown)
      host.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
      for (const [block, previous] of marked) {
        block.removeAttribute('data-reading-block')
        block.removeAttribute('data-reading-current')
        if (previous === null) block.removeAttribute('tabindex')
        else block.setAttribute('tabindex', previous)
      }
      overlay?.remove()
      overlay = null
    }
  }, [rootRef, enabled])
}
