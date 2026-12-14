import { useEffect, type RefObject } from 'react'

// Readable blocks the line-focus setting can walk. This is an explicit allow-list of prose
// containers: Markdown paragraphs are scoped to them rather than matching every `.md-paragraph`
// (which would also catch equations and tooltips). Outer blocks win over their nested text
// spans so a step is one Tab stop, not one per Markdown span. Understanding questions, Beat
// prompts, equations, answers and status feedback are excluded on purpose: they stay visible.
export const READING_BLOCK_SELECTOR = [
  '.study-log article p',
  '.study-log article .md-paragraph',
  '.beat-explain-say',
  '.beat-milestone p',
  '.beat-walk-why',
  '.beat-block > p',
  '.bank-fact',
  '.bank-note',
  '.bank-answer-body',
  '.bank-answer-when',
  '.bank-lookup-body p',
  '.bank-lookup-body .md-paragraph',
  '.module-chat-text p',
  '.module-chat-text .math-copy',
  '.reference .math-copy',
  '.reference-section-body',
  '.reference-section-body .math-copy',
  '.module-note-content p',
  '.note-board > .math-copy',
  '.viewer-nb-md .math-copy',
  '.personal-note .math-copy',
  '.today-reason',
  '.today-offer p',
  '.practice-note',
  '.practice-item h3',
  '.viewer-prose p',
  '.viewer-prose .md-paragraph',
  '.reading p',
  '.reading .md-paragraph',
  '.beat-walk-how',
  '.beat-deriv-why',
  '.beat-solution p',
  '.method-how',
  '.method-why',
  '.past-why',
  '.explanation .help-label',
  '.figure-note',
  '[data-reading-block]',
].join(',')

const EXCLUDED_ANCESTOR = [
  "[role='status']",
  // A live region is status text, unless it marks itself as announced prose.
  '[aria-live]:not([data-reading-live])',
  'label',
  '.beat-explain-ask',
  '[data-answer-block]',
  '.beat-prompt',
  '.eq-annotated',
  '.eq-tip',
  '.eq-math',
  '.formula',
  '.katex',
  '.katex-display',
  '.beat-deriv-expr',
  '.beat-error-line',
  '.math-entry',
].join(',')

const INTERACTIVE_TARGET = 'a, button, input, textarea, select, [contenteditable]'

type LineBox = { left: number; top: number; right: number; bottom: number }

function isExcluded(el: HTMLElement) {
  return !!el.closest(EXCLUDED_ANCESTOR) || !!el.closest('[aria-hidden="true"]')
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

function scrollContainerFor(block: HTMLElement): HTMLElement | null {
  for (let node = block.parentElement; node; node = node.parentElement) {
    if (node === document.body || node === document.documentElement) break
    const overflow = window.getComputedStyle?.(node).overflowY || node.style.overflowY
    if ((overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay') && node.scrollHeight > node.clientHeight) {
      return node
    }
  }
  return null
}

const SCROLL_MARGIN = 8

function ensureLineVisible(block: HTMLElement, line: LineBox) {
  const scroller = scrollContainerFor(block)
  const top = scroller ? scroller.getBoundingClientRect().top : 0
  const bottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight
  let delta = 0
  if (line.top < top + SCROLL_MARGIN) delta = line.top - (top + SCROLL_MARGIN)
  else if (line.bottom > bottom - SCROLL_MARGIN) delta = line.bottom - (bottom - SCROLL_MARGIN)
  if (!delta) return
  if (scroller) {
    scroller.scrollTop += delta
    return
  }
  const root = document.scrollingElement
  if (root) root.scrollTop += delta
  else if (typeof window.scrollBy === 'function') window.scrollBy(0, delta)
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
    let focusedBlock: HTMLElement | null = null
    let focusedLine = 0
    let hoveredBlock: HTMLElement | null = null
    let activeBlock: HTMLElement | null = null
    let activeLine = 0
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

    function unmark(block: HTMLElement) {
      const previous = marked.get(block)
      if (previous === undefined) return
      marked.delete(block)
      block.removeAttribute('data-reading-block')
      block.removeAttribute('data-reading-current')
      if (previous === null) block.removeAttribute('tabindex')
      else block.setAttribute('tabindex', previous)
      if (activeBlock === block) {
        activeBlock = null
        activeLine = 0
        hideOverlay()
      }
      if (focusedBlock === block) {
        focusedBlock = null
        focusedLine = 0
      }
      if (hoveredBlock === block) hoveredBlock = null
    }

    function scan() {
      const blocks = new Set(readingBlocks(host))
      for (const block of Array.from(marked.keys())) {
        if (blocks.has(block) && host.contains(block) && !isExcluded(block)) continue
        unmark(block)
      }
      for (const block of blocks) {
        if (isExcluded(block)) unmark(block)
        else mark(block)
      }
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

    function activeElementBlock(): HTMLElement | null {
      const active = document.activeElement
      if (!(active instanceof Element)) return null
      const block = active.closest<HTMLElement>('[data-reading-block]')
      return block && host.contains(block) ? block : null
    }

    function fallbackBlock(): HTMLElement | null {
      const active = activeElementBlock()
      if (active) return active
      return focusedBlock && host.contains(focusedBlock) ? focusedBlock : null
    }

    function clearActive() {
      if (!activeBlock) return
      activeBlock.removeAttribute('data-reading-current')
      activeBlock = null
      activeLine = 0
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

    function restoreFocused() {
      const block = fallbackBlock()
      if (!block) {
        clearActive()
        return
      }
      const line = block === focusedBlock ? focusedLine : 0
      showLine(block, line, getLines(block))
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
        hoveredBlock = null
        restoreFocused()
        return
      }
      hoveredBlock = block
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
      hoveredBlock = null
      restoreFocused()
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
        focusedBlock = null
        focusedLine = 0
        if (hoveredBlock) return
        restoreFocused()
        return
      }
      focusedBlock = block
      focusedLine = 0
      hoveredBlock = null
      showLine(block, 0, getLines(block, true))
    }

    function onFocusOut() {
      // Let the next focusin decide which block holds focus.
      if (focusTimer) window.clearTimeout(focusTimer)
      focusTimer = window.setTimeout(() => {
        focusTimer = 0
        if (activeElementBlock()) return
        focusedBlock = null
        focusedLine = 0
        if (hoveredBlock) return
        restoreFocused()
      }, 0)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target
      if (target instanceof Element && target.closest(INTERACTIVE_TARGET)) return
      const block = target instanceof Element ? target.closest<HTMLElement>('[data-reading-block]') : null
      if (!block || !host.contains(block)) return
      const lines = getLines(block)
      if (!lines.length) return
      const currentLine = focusedBlock === block ? focusedLine : activeBlock === block ? activeLine : 0
      let next = currentLine
      if (event.key === 'ArrowDown') next = Math.min(lines.length - 1, currentLine + 1)
      else if (event.key === 'ArrowUp') next = Math.max(0, currentLine - 1)
      else if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = lines.length - 1
      else return
      event.preventDefault()
      if (next === currentLine) {
        if (activeBlock !== block) showLine(block, next, lines)
        return
      }
      focusedBlock = block
      focusedLine = next
      hoveredBlock = null
      showLine(block, next, lines)
      ensureLineVisible(block, lines[next]!)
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
    // Class and ARIA changes only matter when the changed node is (or contains) a reading
    // candidate; unrelated class churn must not schedule a full scan.
    const affectsBlocks = (record: MutationRecord) => {
      if (record.type !== 'attributes') return true
      const target = record.target
      if (!(target instanceof Element)) return true
      return target.matches(READING_BLOCK_SELECTOR) || !!target.querySelector(READING_BLOCK_SELECTOR)
    }
    const observer =
      typeof MutationObserver === 'undefined'
        ? undefined
        : new MutationObserver((records) => {
            // New or changed text invalidates cached line rects for the hovered block only.
            cacheEpoch++
            const structural = records.some(affectsBlocks)
            if (!structural || scanFrame) return
            scanFrame = nextFrame(() => {
              scanFrame = 0
              scan()
            })
          })
    observer?.observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'role', 'aria-live', 'aria-hidden'],
    })
    host.addEventListener('pointermove', onPointerMove, { passive: true })
    host.addEventListener('pointerleave', onPointerLeave)
    host.addEventListener('focusin', onFocusIn, true)
    host.addEventListener('focusout', onFocusOut, true)
    host.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, true)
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
      window.removeEventListener('scroll', onScroll, true)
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
