import { useEffect, useLayoutEffect, type RefObject } from 'react'

const RB = 'data-reading-block'
const RBS = '[data-reading-block]'
const RC = 'data-reading-current'
const RD = 'data-reading-dim'
const RF = 'data-reading-focus'
const RK = 'data-reading-keyboard'
const AH = 'aria-hidden'
const TRUE = 'true'
const DS = 'data-spacing'
const DM = 'data-measure'
const DT = 'data-text-size'
const PM = 'pointermove'
const PL = 'pointerleave'
const FI = 'focusin'
const FO = 'focusout'
const SC = 'scroll'
const RS = 'resize'
const UND = 'undefined'
const FN = 'function'
const TB = 'tabindex'
const ATTRS = 'attributes'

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
  RBS,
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

const NON_TEXT_SELECTOR = 'img, svg, canvas, video, iframe, object, embed'

type LineBox = { l: number; t: number; r: number; b: number }
type LineSegment = { n: Text; s: number; e: number }
type BlockCache = { ls: LineBox[]; sg: LineSegment[][] }
type MeasuredRun = { n: Text; s: number; e: number; rs: LineBox[] }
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
  if (typeof CSS === UND || typeof Highlight === UND) return null
  const registry = (CSS as unknown as { highlights?: HighlightRegistryLike }).highlights
  if (!registry || typeof registry.set !== FN || typeof registry.delete !== FN) return null
  return registry
}

function isExcluded(el: HTMLElement) {
  return !!el.closest(EXCLUDED_ANCESTOR) || !!el.closest(`[${AH}="${TRUE}"]`)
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
  if (el.getAttribute(AH) === TRUE && !el.classList.contains('katex-html') && !el.closest('.katex-html'))
    return true
  const view = el.ownerDocument?.defaultView ?? (typeof window !== UND ? window : null)
  const style = view?.getComputedStyle?.(el)
  if (style && (style.display === 'none' || style.visibility === 'hidden')) return true
  return false
}

/** Visible text nodes and non-text content boxes, skipping hidden/KaTeX MathML copies. */
function visibleContentOf(
  block: HTMLElement,
): [Text[], Array<{ left: number; top: number; right: number; bottom: number; width?: number; height?: number }>] {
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
        typeof el.getClientRects === FN
          ? Array.from(el.getClientRects())
          : typeof el.getBoundingClientRect === FN
            ? [el.getBoundingClientRect()]
            : []
      for (const rect of rects) extraRects.push(rect)
    }
    for (let child = el.firstChild; child; child = child.nextSibling) visit(child)
  }
  for (let child = block.firstChild; child; child = child.nextSibling) visit(child)
  return [textNodes, extraRects]
}

function mergeLineBoxes(rects: LineBox[]): LineBox[] {
  const boxes: LineBox[] = []
  for (const rect of rects) {
    if (!(rect.r > rect.l) || !(rect.b > rect.t)) continue
    const center = (rect.t + rect.b) / 2
    const match = boxes.find(
      (box) =>
        Math.abs((box.t + box.b) / 2 - center) <=
        Math.max(2, Math.min(box.b - box.t, rect.b - rect.t) * 0.4),
    )
    if (match) {
      match.l = Math.min(match.l, rect.l)
      match.t = Math.min(match.t, rect.t)
      match.r = Math.max(match.r, rect.r)
      match.b = Math.max(match.b, rect.b)
    } else {
      boxes.push({ l: rect.l, t: rect.t, r: rect.r, b: rect.b })
    }
  }
  boxes.sort((a, b) => a.t - b.t)
  return boxes
}

function lineIndexForRect(rect: LineBox, lines: LineBox[]) {
  if (!lines.length) return -1
  const center = (rect.t + rect.b) / 2
  let best = -1
  let bestDistance = Number.POSITIVE_INFINITY
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (center < line.t - 2 || center > line.b + 2) continue
    const distance = Math.abs(center - (line.t + line.b) / 2)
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
    const distance = Math.abs(center - (line.t + line.b) / 2)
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
    typeof block.getBoundingClientRect === FN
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
      l: rect.left - originLeft,
      t: rect.top - originTop,
      r: rect.right - originLeft,
      b: rect.bottom - originTop,
    }
  }

  const range = document.createRange()
  const readRects = (node: Text, start: number, end: number): LineBox[] => {
    if (typeof range.getClientRects !== FN) return []
    range.setStart(node, start)
    range.setEnd(node, end)
    const boxes: LineBox[] = []
    for (const rect of Array.from(range.getClientRects())) {
      const box = toRelative(rect)
      if (box) boxes.push(box)
    }
    return boxes
  }

  const [textNodes, extraRects] = visibleContentOf(block)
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
      runs.push({ n: node, s: start, e: end, rs: rects })
      for (const rect of rects) allRects.push(rect)
    }
  }
  for (const rect of extraRects) {
    const box = toRelative(rect)
    if (box) allRects.push(box)
  }

  const lines = mergeLineBoxes(allRects)
  if (!lines.length && blockWidth > 0 && blockHeight > 0) {
    lines.push({ l: 0, t: 0, r: blockWidth, b: blockHeight })
  }

  const rawSegments: LineSegment[][] = lines.map(() => [])
  const push = (line: number, node: Text, start: number, end: number) => {
    if (line >= 0 && end > start) rawSegments[line]!.push({ n: node, s: start, e: end })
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
  for (const run of runs) assign(run.n, run.s, run.e, run.rs)

  // Coalesce each node's words on the same line, including the whitespace between them, so
  // a line highlight spans whole phrases rather than one Range per word.
  const perNode = new Map<Text, Map<number, Array<{ s: number; e: number }>>>()
  for (let line = 0; line < rawSegments.length; line++) {
    for (const segment of rawSegments[line]!) {
      let linesForNode = perNode.get(segment.n)
      if (!linesForNode) {
        linesForNode = new Map()
        perNode.set(segment.n, linesForNode)
      }
      let list = linesForNode.get(line)
      if (!list) {
        list = []
        linesForNode.set(line, list)
      }
      const previous = list[list.length - 1]
      if (previous && segment.s >= previous.s) {
        previous.e = Math.max(previous.e, segment.e)
      } else {
        list.push({ s: segment.s, e: segment.e })
      }
    }
  }

  const sg: LineSegment[][] = lines.map(() => [])
  for (const [node, linesForNode] of perNode) {
    const text = node.data
    let firstStart = Number.POSITIVE_INFINITY
    let lastEnd = -1
    for (const list of linesForNode.values()) {
      for (const span of list) {
        if (span.s < firstStart) firstStart = span.s
        if (span.e > lastEnd) lastEnd = span.e
      }
    }
    for (const [line, list] of linesForNode) {
      list.sort((a, b) => a.s - b.s)
      for (const span of list) {
        let start = span.s
        let end = span.e
        if (start === firstStart) {
          while (start > 0 && (text[start - 1] === ' ' || text[start - 1] === '\t')) start--
        }
        if (end === lastEnd) {
          while (end < text.length && (text[end] === ' ' || text[end] === '\t')) end++
        }
        sg[line]!.push({ n: node, s: start, e: end })
      }
    }
  }
  for (const lineSegments of sg) {
    lineSegments.sort(
      (a, b) => (nodeOrder.get(a.n) ?? 0) - (nodeOrder.get(b.n) ?? 0) || a.s - b.s,
    )
  }
  return { ls: lines, sg }
}

function rangesForLine(line: number, segments: LineSegment[][]): Range[] {
  const runs = segments[line] ?? []
  return runs.map(({ n, s, e }) => {
    const range = document.createRange()
    range.setStart(n, s)
    range.setEnd(n, e)
    return range
  })
}

/**
 * Makes reading blocks keyboard reachable and tracks the line under the pointer. A block
 * reached with the keyboard shows whole in full-strength text with no line highlight; moving
 * the pointer over text brings the line highlight back. Listeners live only while `enabled`
 * is true. Pointer movement is coalesced into one rAF frame and only reads line rects for the
 * hovered block; per-block measurements are cached in block-relative coordinates and
 * invalidated by scoped content, layout and resize changes.
 */
export function useReadingFocus(rootRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useLayoutEffect(() => {
    if (!enabled || typeof window === UND) return
    const host = rootRef.current
    if (!host) return
    host.dataset.readingFocus = findHighlightRegistry() ? 'highlight' : 'band'
    return () => {
      host.removeAttribute(RF)
    }
  }, [rootRef, enabled])

  useEffect(() => {
    if (!enabled || typeof window === UND) return
    const root = rootRef.current
    if (!root) return
    const host: HTMLElement = root
    const hasRaf = typeof requestAnimationFrame === FN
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
    // True while the last focus change came from the Tab key, so the room can dim the blocks
    // the learner is not on. A pointer movement or click hands the highlight back to the line.
    let keyboardIntent = false
    let keyboardMode = false

    function setKeyboardMode(on: boolean) {
      if (keyboardMode === on) return
      keyboardMode = on
      if (on) host.setAttribute(RK, '')
      else host.removeAttribute(RK)
    }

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
      typeof ResizeObserver === UND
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
      marked.set(block, block.getAttribute(TB))
      block.dataset.readingBlock = ''
      block.tabIndex = 0
    }

    function unmark(block: HTMLElement) {
      const previous = marked.get(block)
      if (previous === undefined) return
      marked.delete(block)
      releaseBlock(block)
      block.removeAttribute(RB)
      block.removeAttribute(RC)
      block.removeAttribute(RD)
      if (previous === null) block.removeAttribute(TB)
      else block.setAttribute(TB, previous)
      if (activeBlock === block) {
        activeBlock = null
        activeLine = 0
        if (usesHighlight) clearHighlight()
        hideOverlay()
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
        const current = registry.get?.(HIGHLIGHT_NAME) ?? ownedHighlight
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
        overlay.setAttribute(AH, TRUE)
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
        if (!host.contains(activeBlock) || !activeBlock.hasAttribute(RB)) return
        const cache = getBlockCache(activeBlock)
        showLine(activeBlock, activeLine, cache.ls)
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
          activeBlock.removeAttribute(RC)
          activeBlock.removeAttribute(RD)
        }
        activeBlock = block
        block.setAttribute(RC, '')
      }
      activeLine = clamped
      if (usesHighlight) {
        if (!lines.length) {
          block.removeAttribute(RD)
          clearHighlight()
          return
        }
        const cache = getBlockCache(block)
        if (highlightBlock === block && highlightLine === clamped && highlightCache === cache) {
          block.setAttribute(RD, '')
          return
        }
        const ranges = rangesForLine(clamped, cache.sg)
        const highlight = new Highlight(...ranges)
        registry!.set(HIGHLIGHT_NAME, highlight)
        ownedHighlight = highlight
        block.setAttribute(RD, '')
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
      const left = relative.l + blockRect.left
      const top = relative.t + blockRect.top
      const width = relative.r - relative.l
      const height = relative.b - relative.t
      const container = block.closest('dialog') ?? document.body
      const band = ensureOverlay(container)
      const key = [clamped, Math.round(left), Math.round(top), Math.round(width), Math.round(height)].join(':')
      if (key === lastOverlayKey && band.style.display === 'block') return
      lastOverlayKey = key
      band.style.display = 'block'
      band.style.left = left + 'px'
      band.style.top = top + 'px'
      band.style.width = width + 'px'
      band.style.height = height + 'px'
    }

    function activeElementBlock(): HTMLElement | null {
      const active = document.activeElement
      if (!(active instanceof Element)) return null
      const block = active.closest<HTMLElement>(RBS)
      return block && host.contains(block) ? block : null
    }

    function clearActive() {
      if (!activeBlock) return
      activeBlock.removeAttribute(RC)
      activeBlock.removeAttribute(RD)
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
        if (relativeY >= line.t - 2 && relativeY <= line.b + 2) return i
        const distance = Math.abs(relativeY - (line.t + line.b) / 2)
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
          : typeof document.elementFromPoint === FN
            ? document.elementFromPoint(point.x, point.y)
            : null
      const block = target instanceof Element ? target.closest<HTMLElement>(RBS) : null
      if (!block || !host.contains(block)) {
        hoveredBlock = null
        clearActive()
        return
      }
      hoveredBlock = block
      const lines = getBlockCache(block).ls
      showLine(block, pointerLine(block, point.y, lines), lines)
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType === 'touch') return
      // The pointer is in charge again: drop the keyboard-only dimming and let the line
      // highlight follow it, even while a block keeps DOM focus from an earlier Tab.
      keyboardIntent = false
      setKeyboardMode(false)
      pendingPoint = { x: event.clientX, y: event.clientY, target: event.target }
      if (!pointerFrame) pointerFrame = nextFrame(processPointer)
    }

    function onPointerLeave() {
      pendingPoint = null
      hoveredBlock = null
      clearActive()
    }

    function onPointerDown() {
      // A click focuses the block it lands on; that is not keyboard reading.
      keyboardIntent = false
      setKeyboardMode(false)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Tab') keyboardIntent = true
    }

    function onFocusIn(event: FocusEvent) {
      if (focusTimer) {
        window.clearTimeout(focusTimer)
        focusTimer = 0
      }
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const fromKeyboard = keyboardIntent
      keyboardIntent = false
      const block = target.closest<HTMLElement>(RBS)
      if (!block || !host.contains(block)) {
        setKeyboardMode(false)
        if (hoveredBlock) return
        clearActive()
        return
      }
      // Keyboard focus shows the whole block in full strength and dims the rest of the room;
      // no line highlight until the pointer moves over text.
      hoveredBlock = null
      clearActive()
      setKeyboardMode(fromKeyboard)
    }

    function onFocusOut() {
      // Let the next focusin decide whether another block holds focus.
      if (focusTimer) window.clearTimeout(focusTimer)
      focusTimer = window.setTimeout(() => {
        focusTimer = 0
        if (activeElementBlock()) return
        setKeyboardMode(false)
        if (hoveredBlock) return
        clearActive()
      }, 0)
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
      if (record.type !== ATTRS) return true
      const target = record.target
      if (!(target instanceof Element)) return true
      return target.matches(READING_BLOCK_SELECTOR) || !!target.querySelector(READING_BLOCK_SELECTOR)
    }
    // A divider drag writes --dz on the desk stage every frame; that preview is not a new
    // reading structure, so it must not trigger a full rescan per frame.
    const isLayoutAttribute = (record: MutationRecord) => {
      if (record.type !== ATTRS || record.target !== host) return false
      const name = record.attributeName
      return name === DS || name === DM || name === DT || name === 'style'
    }
    const blockTouchedBy = (record: MutationRecord, block: HTMLElement) => {
      const target = record.target
      if (record.type === 'childList' || record.type === 'characterData') return block.contains(target)
      if (record.type === ATTRS) {
        if (block.contains(target)) return true
        return target instanceof Element && target.contains(block)
      }
      return false
    }
    const observer =
      typeof MutationObserver === UND
        ? undefined
        : new MutationObserver((records) => {
            let structural = false
            const touched = new Set<HTMLElement>()
            const stale = new Set<HTMLElement>()
            const candidates = new Set<HTMLElement>(caches.keys())
            if (activeBlock) candidates.add(activeBlock)
            if (highlightBlock) candidates.add(highlightBlock)
            for (const record of records) {
              if (
                record.type === ATTRS &&
                record.target instanceof Element &&
                record.target.matches('.desk-stage.rz')
              )
                continue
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
      attributeFilter: ['class', 'role', 'aria-live', AH, 'hidden', DS, DM, DT, 'style'],
    })
    // Text size is a custom property on the document root; observe it so a change repaints
    // the active line on the next frame without waiting for a pointer or key event. Other
    // root style writes must not invalidate every measured block.
    const rootAccessType = () => document.documentElement?.style?.getPropertyValue('--access-type') ?? ''
    let lastAccessType = rootAccessType()
    const documentObserver =
      typeof MutationObserver === UND || !document.documentElement
        ? undefined
        : new MutationObserver(() => {
            const nextAccessType = rootAccessType()
            if (nextAccessType === lastAccessType) return
            lastAccessType = nextAccessType
            invalidateAllBlocks()
          })
    documentObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
    host.addEventListener(PM, onPointerMove, { passive: true })
    host.addEventListener(PL, onPointerLeave)
    host.addEventListener('pointerdown', onPointerDown, true)
    host.addEventListener(FI, onFocusIn, true)
    host.addEventListener(FO, onFocusOut, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener(SC, onScroll, true)
    window.addEventListener(RS, onResize)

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
      host.removeEventListener(PM, onPointerMove)
      host.removeEventListener(PL, onPointerLeave)
      host.removeEventListener('pointerdown', onPointerDown, true)
      host.removeEventListener(FI, onFocusIn, true)
      host.removeEventListener(FO, onFocusOut, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener(SC, onScroll, true)
      window.removeEventListener(RS, onResize)
      for (const [block, previous] of marked) {
        block.removeAttribute(RB)
        block.removeAttribute(RC)
        block.removeAttribute(RD)
        if (previous === null) block.removeAttribute(TB)
        else block.setAttribute(TB, previous)
      }
      clearHighlight()
      host.removeAttribute(RF)
      host.removeAttribute(RK)
      overlay?.remove()
      overlay = null
    }
  }, [rootRef, enabled])
}
