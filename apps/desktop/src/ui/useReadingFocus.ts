import { useEffect, useLayoutEffect, type RefObject } from 'react'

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
const NON_TEXT_SELECTOR = 'img, svg, canvas, video, iframe, object, embed'

type LineBox = { left: number; top: number; right: number; bottom: number }
type LineSegment = { node: Text; start: number; end: number }
type BlockCache = { lines: LineBox[]; segments: LineSegment[][] }
type MeasuredRun = { node: Text; start: number; end: number; rects: LineBox[] }
type HighlightRegistryLike = {
  set(name: string, highlight: Highlight): void
  delete(name: string): void
  get?(name: string): Highlight | undefined
}

const HIGHLIGHT_NAME = 'reading-line'
const VISIBLE_GLYPH = /[^\s\u200b\u200c\u200d\u2060\ufeff]/
const WORD_PATTERN = /[^\s\u200b\u200c\u2060\ufeff]+/gu

// Chosen once per enabled session. The CSS custom highlight API paints the active line
// without a layout overlay; older webviews (and jsdom) keep the band fallback.
function findHighlightRegistry(): HighlightRegistryLike | null {
  if (typeof CSS === 'undefined' || typeof Highlight === 'undefined') return null
  const registry = (CSS as unknown as { highlights?: HighlightRegistryLike }).highlights
  if (!registry || typeof registry.set !== 'function' || typeof registry.delete !== 'function') return null
  return registry
}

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

function hasVisibleGlyph(text: string) {
  return VISIBLE_GLYPH.test(text)
}

function isHiddenElement(el: Element): boolean {
  const tag = el.tagName
  if (tag === 'ANNOTATION') return true
  if (el.classList.contains('katex-mathml')) return true
  if ((el as HTMLElement).hidden || el.hasAttribute('hidden')) return true
  if (el.getAttribute('aria-hidden') === 'true' && !el.classList.contains('katex-html') && !el.closest('.katex-html'))
    return true
  const view = el.ownerDocument?.defaultView ?? (typeof window !== 'undefined' ? window : null)
  const style = view?.getComputedStyle?.(el)
  if (style && (style.display === 'none' || style.visibility === 'hidden')) return true
  return false
}

/** Visible text nodes and non-text content boxes, skipping hidden/KaTeX MathML copies. */
function visibleContentOf(block: HTMLElement) {
  const textNodes: Text[] = []
  const extraRects: Array<{ left: number; top: number; right: number; bottom: number; width?: number; height?: number }> =
    []
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node as Text
      if (hasVisibleGlyph(text.data)) textNodes.push(text)
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as Element
    if (el !== block && isHiddenElement(el)) return
    if (el !== block && el.matches?.(NON_TEXT_SELECTOR)) {
      const rects =
        typeof el.getClientRects === 'function'
          ? Array.from(el.getClientRects())
          : typeof el.getBoundingClientRect === 'function'
            ? [el.getBoundingClientRect()]
            : []
      for (const rect of rects) extraRects.push(rect)
    }
    for (let child = el.firstChild; child; child = child.nextSibling) visit(child)
  }
  for (let child = block.firstChild; child; child = child.nextSibling) visit(child)
  return { textNodes, extraRects }
}

function mergeLineBoxes(rects: LineBox[]): LineBox[] {
  const boxes: LineBox[] = []
  for (const rect of rects) {
    if (!(rect.right > rect.left) || !(rect.bottom > rect.top)) continue
    const center = (rect.top + rect.bottom) / 2
    const match = boxes.find(
      (box) =>
        Math.abs((box.top + box.bottom) / 2 - center) <=
        Math.max(2, Math.min(box.bottom - box.top, rect.bottom - rect.top) * 0.4),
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
  return boxes
}

function lineIndexForRect(rect: LineBox, lines: LineBox[]) {
  if (!lines.length) return -1
  const center = (rect.top + rect.bottom) / 2
  let best = -1
  let bestDistance = Number.POSITIVE_INFINITY
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (center < line.top - 2 || center > line.bottom + 2) continue
    const distance = Math.abs(center - (line.top + line.bottom) / 2)
    if (distance < bestDistance) {
      bestDistance = distance
      best = i
    }
  }
  if (best >= 0) return best
  // A rect inside the block should match a line, but fall back to the closest centre.
  let nearest = 0
  let nearestDistance = Number.POSITIVE_INFINITY
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const distance = Math.abs(center - (line.top + line.bottom) / 2)
    if (distance < nearestDistance) {
      nearestDistance = distance
      nearest = i
    }
  }
  return nearest
}

/**
 * Measures visible word runs into block-relative line boxes and a character-to-line map.
 * Line boxes are stored relative to the block so scrolling never invalidates them, and each
 * word costs one range measurement instead of one per character.
 */
function measureBlock(block: HTMLElement): BlockCache {
  const blockRect =
    typeof block.getBoundingClientRect === 'function'
      ? block.getBoundingClientRect()
      : ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } as DOMRect)
  const originLeft = blockRect.left
  const originTop = blockRect.top
  const blockWidth = blockRect.width ?? blockRect.right - blockRect.left
  const blockHeight = blockRect.height ?? blockRect.bottom - blockRect.top
  const toRelative = (rect: {
    left: number
    top: number
    right: number
    bottom: number
    width?: number
    height?: number
  }): LineBox | null => {
    const width = rect.width ?? rect.right - rect.left
    const height = rect.height ?? rect.bottom - rect.top
    if (!(width > 0) || !(height > 0)) return null
    return {
      left: rect.left - originLeft,
      top: rect.top - originTop,
      right: rect.right - originLeft,
      bottom: rect.bottom - originTop,
    }
  }

  const range = document.createRange()
  const readRects = (node: Text, start: number, end: number): LineBox[] => {
    if (typeof range.getClientRects !== 'function') return []
    range.setStart(node, start)
    range.setEnd(node, end)
    const boxes: LineBox[] = []
    for (const rect of Array.from(range.getClientRects())) {
      const box = toRelative(rect)
      if (box) boxes.push(box)
    }
    return boxes
  }

  const { textNodes, extraRects } = visibleContentOf(block)
  const nodeOrder = new Map<Text, number>()
  textNodes.forEach((node, index) => nodeOrder.set(node, index))
  const runs: MeasuredRun[] = []
  const allRects: LineBox[] = []
  for (const node of textNodes) {
    const text = node.data
    const pattern = new RegExp(WORD_PATTERN.source, 'gu')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(text))) {
      if (!hasVisibleGlyph(match[0])) continue
      const start = match.index
      const end = start + match[0].length
      const rects = readRects(node, start, end)
      if (!rects.length) continue
      runs.push({ node, start, end, rects })
      for (const rect of rects) allRects.push(rect)
    }
  }
  for (const rect of extraRects) {
    const box = toRelative(rect)
    if (box) allRects.push(box)
  }

  const lines = mergeLineBoxes(allRects)
  if (!lines.length && blockWidth > 0 && blockHeight > 0) {
    lines.push({ left: 0, top: 0, right: blockWidth, bottom: blockHeight })
  }

  const rawSegments: LineSegment[][] = lines.map(() => [])
  const push = (line: number, node: Text, start: number, end: number) => {
    if (line >= 0 && end > start) rawSegments[line]!.push({ node, start, end })
  }
  const assign = (node: Text, start: number, end: number, measured?: LineBox[]) => {
    const rects = measured ?? readRects(node, start, end)
    if (!rects.length) return
    const hit = new Set<number>()
    for (const rect of rects) {
      const index = lineIndexForRect(rect, lines)
      if (index >= 0) hit.add(index)
    }
    if (hit.size <= 1) {
      const line = hit.size === 1 ? [...hit][0]! : -1
      if (line >= 0) push(line, node, start, end)
      return
    }
    if (end - start <= 1) {
      push(lineIndexForRect(rects[0]!, lines), node, start, end)
      return
    }
    let mid = start + Math.floor((end - start) / 2)
    if (mid <= start) mid = start + 1
    if (mid >= end) mid = end - 1
    // Do not split a surrogate pair when binary-searching a wrapped word.
    const before = node.data.charCodeAt(mid - 1)
    if (before >= 0xd800 && before <= 0xdbff && mid < end) mid++
    if (mid <= start || mid >= end) {
      push(lineIndexForRect(rects[0]!, lines), node, start, end)
      return
    }
    assign(node, start, mid)
    assign(node, mid, end)
  }
  for (const run of runs) assign(run.node, run.start, run.end, run.rects)

  // Coalesce each node's words on the same line, including the whitespace between them, so
  // a line highlight spans whole phrases rather than one Range per word.
  const perNode = new Map<Text, Map<number, Array<{ start: number; end: number }>>>()
  for (let line = 0; line < rawSegments.length; line++) {
    for (const segment of rawSegments[line]!) {
      let linesForNode = perNode.get(segment.node)
      if (!linesForNode) {
        linesForNode = new Map()
        perNode.set(segment.node, linesForNode)
      }
      let list = linesForNode.get(line)
      if (!list) {
        list = []
        linesForNode.set(line, list)
      }
      const previous = list[list.length - 1]
      if (previous && segment.start >= previous.start) {
        previous.end = Math.max(previous.end, segment.end)
      } else {
        list.push({ start: segment.start, end: segment.end })
      }
    }
  }

  const segments: LineSegment[][] = lines.map(() => [])
  for (const [node, linesForNode] of perNode) {
    const text = node.data
    let firstStart = Number.POSITIVE_INFINITY
    let lastEnd = -1
    for (const list of linesForNode.values()) {
      for (const span of list) {
        if (span.start < firstStart) firstStart = span.start
        if (span.end > lastEnd) lastEnd = span.end
      }
    }
    for (const [line, list] of linesForNode) {
      list.sort((a, b) => a.start - b.start)
      for (const span of list) {
        let start = span.start
        let end = span.end
        if (start === firstStart) {
          while (start > 0 && (text[start - 1] === ' ' || text[start - 1] === '\t')) start--
        }
        if (end === lastEnd) {
          while (end < text.length && (text[end] === ' ' || text[end] === '\t')) end++
        }
        segments[line]!.push({ node, start, end })
      }
    }
  }
  for (const lineSegments of segments) {
    lineSegments.sort(
      (a, b) => (nodeOrder.get(a.node) ?? 0) - (nodeOrder.get(b.node) ?? 0) || a.start - b.start,
    )
  }
  return { lines, segments }
}

function rangesForLine(line: number, segments: LineSegment[][]): Range[] {
  const runs = segments[line] ?? []
  return runs.map(({ node, start, end }) => {
    const range = document.createRange()
    range.setStart(node, start)
    range.setEnd(node, end)
    return range
  })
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
  const blockRect = block.getBoundingClientRect()
  const lineTop = line.top + blockRect.top
  const lineBottom = line.bottom + blockRect.top
  const top = scroller ? scroller.getBoundingClientRect().top : 0
  const bottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight
  let delta = 0
  if (lineTop < top + SCROLL_MARGIN) delta = lineTop - (top + SCROLL_MARGIN)
  else if (lineBottom > bottom - SCROLL_MARGIN) delta = lineBottom - (bottom - SCROLL_MARGIN)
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
 * coalesced into one rAF frame and only reads line rects for the hovered block; per-block
 * measurements are cached in block-relative coordinates and invalidated by scoped content,
 * layout and resize changes.
 */
export function useReadingFocus(rootRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useLayoutEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const host = rootRef.current
    if (!host) return
    host.dataset.readingFocus = findHighlightRegistry() ? 'highlight' : 'band'
    return () => {
      host.removeAttribute('data-reading-focus')
    }
  }, [rootRef, enabled])

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const root = rootRef.current
    if (!root) return
    const host: HTMLElement = root
    const hasRaf = typeof requestAnimationFrame === 'function'
    const nextFrame = (cb: () => void) =>
      hasRaf ? requestAnimationFrame(() => cb()) : window.setTimeout(cb, 16)
    const cancelFrame = (id: number) => (hasRaf ? cancelAnimationFrame(id) : window.clearTimeout(id))

    const registry = findHighlightRegistry()
    const usesHighlight = registry !== null
    host.dataset.readingFocus = usesHighlight ? 'highlight' : 'band'

    const marked = new Map<HTMLElement, string | null>()
    const caches = new Map<HTMLElement, BlockCache>()
    const observedBlocks = new Set<HTMLElement>()
    const observedSizes = new Map<HTMLElement, string>()
    let focusedBlock: HTMLElement | null = null
    let focusedLine = 0
    let hoveredBlock: HTMLElement | null = null
    let activeBlock: HTMLElement | null = null
    let activeLine = 0
    let ownedHighlight: Highlight | null = null
    let highlightBlock: HTMLElement | null = null
    let highlightLine = -1
    let highlightCache: BlockCache | null = null
    let overlay: HTMLDivElement | null = null
    let lastOverlayKey = ''
    let pointerFrame = 0
    let pendingPoint: { x: number; y: number; target: EventTarget | null } | null = null
    let scanFrame = 0
    let refreshFrame = 0
    let focusTimer = 0

    const observedSize = (entry: ResizeObserverEntry): string => {
      const rect = entry.contentRect as DOMRectReadOnly | undefined
      if (rect && typeof rect.width === 'number' && typeof rect.height === 'number') {
        return `${rect.width}x${rect.height}`
      }
      const box = entry.borderBoxSize?.[0]
      if (box) return `${box.inlineSize}x${box.blockSize}`
      const target = entry.target as HTMLElement
      return `${target.clientWidth}x${target.clientHeight}`
    }

    const resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver((entries) => {
            for (const entry of entries) {
              const target = entry.target
              if (!(target instanceof HTMLElement)) continue
              const size = observedSize(entry)
              const previous = observedSizes.get(target)
              observedSizes.set(target, size)
              // Each newly observed block gets an initial notification for its current size;
              // that size is already the measured one. Only a later size change is a layout
              // invalidation.
              if (previous === undefined || previous === size) continue
              invalidateBlock(target)
            }
          })

    function observeBlock(block: HTMLElement) {
      if (!resizeObserver || observedBlocks.has(block)) return
      observedBlocks.add(block)
      observedSizes.delete(block)
      resizeObserver.observe(block)
    }

    function releaseBlock(block: HTMLElement) {
      caches.delete(block)
      observedSizes.delete(block)
      if (observedBlocks.delete(block)) resizeObserver?.unobserve(block)
    }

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
      releaseBlock(block)
      block.removeAttribute('data-reading-block')
      block.removeAttribute('data-reading-current')
      block.removeAttribute('data-reading-dim')
      if (previous === null) block.removeAttribute('tabindex')
      else block.setAttribute('tabindex', previous)
      if (activeBlock === block) {
        activeBlock = null
        activeLine = 0
        if (usesHighlight) clearHighlight()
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

    function getBlockCache(block: HTMLElement, force = false): BlockCache {
      if (force) caches.delete(block)
      const existing = caches.get(block)
      if (existing) return existing
      const cache = measureBlock(block)
      caches.set(block, cache)
      observeBlock(block)
      return cache
    }

    function clearHighlight() {
      if (registry && ownedHighlight) {
        const current =
          typeof registry.get === 'function' ? registry.get(HIGHLIGHT_NAME) : ownedHighlight
        if (current === ownedHighlight) registry.delete(HIGHLIGHT_NAME)
      }
      ownedHighlight = null
      highlightBlock = null
      highlightLine = -1
      highlightCache = null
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

    function scheduleRefresh() {
      if (!activeBlock || refreshFrame) return
      refreshFrame = nextFrame(() => {
        refreshFrame = 0
        if (!activeBlock) return
        if (!host.contains(activeBlock) || !activeBlock.hasAttribute('data-reading-block')) return
        const cache = getBlockCache(activeBlock)
        showLine(activeBlock, activeLine, cache.lines)
      })
    }

    function invalidateBlock(block: HTMLElement, clearActive = false) {
      if (!caches.delete(block)) {
        // Still refresh an active block whose cached measurement was already dropped.
        if (block !== activeBlock) return
      }
      if (block === activeBlock) {
        // Layout invalidation keeps the previous highlight or band until the scheduled next
        // frame replaces it atomically, so resizes never blink to an unhighlighted block.
        // Content removal or replacement makes the old Ranges stale and must clear at once.
        if (clearActive) {
          if (usesHighlight) {
            if (highlightBlock === block) clearHighlight()
          } else {
            hideOverlay()
          }
        }
        scheduleRefresh()
      }
    }

    function invalidateAllBlocks() {
      const blocks = new Set(caches.keys())
      if (activeBlock) blocks.add(activeBlock)
      if (highlightBlock) blocks.add(highlightBlock)
      for (const block of blocks) invalidateBlock(block)
    }

    function showLine(block: HTMLElement, index: number, lines: LineBox[]) {
      const clamped = lines.length ? Math.max(0, Math.min(index, lines.length - 1)) : 0
      if (block !== activeBlock) {
        if (activeBlock) {
          activeBlock.removeAttribute('data-reading-current')
          activeBlock.removeAttribute('data-reading-dim')
        }
        activeBlock = block
        block.setAttribute('data-reading-current', '')
      }
      activeLine = clamped
      if (usesHighlight) {
        if (!lines.length) {
          block.removeAttribute('data-reading-dim')
          clearHighlight()
          return
        }
        const cache = getBlockCache(block)
        if (highlightBlock === block && highlightLine === clamped && highlightCache === cache) {
          block.setAttribute('data-reading-dim', '')
          return
        }
        const ranges = rangesForLine(clamped, cache.segments)
        const highlight = new Highlight(...ranges)
        registry!.set(HIGHLIGHT_NAME, highlight)
        ownedHighlight = highlight
        block.setAttribute('data-reading-dim', '')
        highlightBlock = block
        highlightLine = clamped
        highlightCache = cache
        return
      }
      const relative = lines[clamped]
      if (!relative) {
        hideOverlay()
        return
      }
      const blockRect = block.getBoundingClientRect()
      const rect = {
        left: relative.left + blockRect.left,
        top: relative.top + blockRect.top,
        right: relative.right + blockRect.left,
        bottom: relative.bottom + blockRect.top,
      }
      const container = block.closest('dialog') ?? document.body
      const band = ensureOverlay(container)
      const key = [
        clamped,
        Math.round(rect.left),
        Math.round(rect.top),
        Math.round(rect.right - rect.left),
        Math.round(rect.bottom - rect.top),
      ].join(':')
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
      activeBlock.removeAttribute('data-reading-dim')
      activeBlock = null
      activeLine = 0
      if (usesHighlight) clearHighlight()
      hideOverlay()
    }

    function pointerLine(block: HTMLElement, y: number, lines: LineBox[]) {
      const blockRect = block.getBoundingClientRect()
      const relativeY = y - blockRect.top
      let best = 0
      let bestDistance = Number.POSITIVE_INFINITY
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!
        if (relativeY >= line.top - 2 && relativeY <= line.bottom + 2) return i
        const distance = Math.abs(relativeY - (line.top + line.bottom) / 2)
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
      showLine(block, line, getBlockCache(block).lines)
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
      const lines = getBlockCache(block).lines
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
      showLine(block, 0, getBlockCache(block, true).lines)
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
      const lines = getBlockCache(block).lines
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
      // Highlights are anchored to text ranges, so scrolling needs no work. The band fallback
      // repositions from the cached block-relative lines without remeasuring.
      if (usesHighlight) return
      scheduleRefresh()
    }

    function onResize() {
      invalidateAllBlocks()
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
    const isLayoutAttribute = (record: MutationRecord) => {
      if (record.type !== 'attributes' || record.target !== host) return false
      const name = record.attributeName
      return name === 'data-spacing' || name === 'data-measure' || name === 'data-text-size' || name === 'style'
    }
    const blockTouchedBy = (record: MutationRecord, block: HTMLElement) => {
      const target = record.target
      if (record.type === 'childList' || record.type === 'characterData') return block.contains(target)
      if (record.type === 'attributes') {
        if (block.contains(target)) return true
        return target instanceof Element && target.contains(block)
      }
      return false
    }
    const observer =
      typeof MutationObserver === 'undefined'
        ? undefined
        : new MutationObserver((records) => {
            let structural = false
            const touched = new Set<HTMLElement>()
            const stale = new Set<HTMLElement>()
            const candidates = new Set<HTMLElement>(caches.keys())
            if (activeBlock) candidates.add(activeBlock)
            if (highlightBlock) candidates.add(highlightBlock)
            for (const record of records) {
              if (isLayoutAttribute(record)) {
                invalidateAllBlocks()
                continue
              }
              if (affectsBlocks(record)) structural = true
              const removesContent = record.type === 'childList' || record.type === 'characterData'
              for (const block of candidates) {
                if (!blockTouchedBy(record, block)) continue
                touched.add(block)
                if (removesContent) stale.add(block)
              }
            }
            for (const block of touched) invalidateBlock(block, stale.has(block))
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
      attributeFilter: ['class', 'role', 'aria-live', 'aria-hidden', 'hidden', 'data-spacing', 'data-measure', 'data-text-size', 'style'],
    })
    // Text size is a custom property on the document root; observe it so a change repaints
    // the active line on the next frame without waiting for a pointer or key event. Other
    // root style writes must not invalidate every measured block.
    const rootAccessType = () => document.documentElement?.style?.getPropertyValue('--access-type') ?? ''
    let lastAccessType = rootAccessType()
    const documentObserver =
      typeof MutationObserver === 'undefined' || !document.documentElement
        ? undefined
        : new MutationObserver(() => {
            const nextAccessType = rootAccessType()
            if (nextAccessType === lastAccessType) return
            lastAccessType = nextAccessType
            invalidateAllBlocks()
          })
    documentObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
    host.addEventListener('pointermove', onPointerMove, { passive: true })
    host.addEventListener('pointerleave', onPointerLeave)
    host.addEventListener('focusin', onFocusIn, true)
    host.addEventListener('focusout', onFocusOut, true)
    host.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)

    return () => {
      observer?.disconnect()
      documentObserver?.disconnect()
      resizeObserver?.disconnect()
      observedBlocks.clear()
      observedSizes.clear()
      caches.clear()
      if (pointerFrame) cancelFrame(pointerFrame)
      if (scanFrame) cancelFrame(scanFrame)
      if (refreshFrame) cancelFrame(refreshFrame)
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
        block.removeAttribute('data-reading-dim')
        if (previous === null) block.removeAttribute('tabindex')
        else block.setAttribute('tabindex', previous)
      }
      clearHighlight()
      host.removeAttribute('data-reading-focus')
      overlay?.remove()
      overlay = null
    }
  }, [rootRef, enabled])
}
