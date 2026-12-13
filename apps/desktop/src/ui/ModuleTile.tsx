import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import {
  BookOpen,
  Bookmark,
  Check,
  Compass,
  File,
  FileText,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  Minimize2,
  PanelBottomClose,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import type { WindowSnapPreset } from '../app'
import type { ModuleNote, WorkspaceModule } from '../contracts'
import { MathText } from './MathText'

export type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const SNAP_PRESETS: { preset: WindowSnapPreset; label: string; glyph: string }[] = [
  { preset: 'left', label: 'Left half', glyph: '◧' },
  { preset: 'right', label: 'Right half', glyph: '◨' },
  { preset: 'top', label: 'Top half', glyph: '⬒' },
  { preset: 'bottom', label: 'Bottom half', glyph: '⬓' },
  { preset: 'top-left', label: 'Top-left', glyph: '⌜' },
  { preset: 'top-right', label: 'Top-right', glyph: '⌝' },
  { preset: 'bottom-left', label: 'Bottom-left', glyph: '⌞' },
  { preset: 'bottom-right', label: 'Bottom-right', glyph: '⌟' },
  { preset: 'center', label: 'Compact', glyph: '▣' },
  { preset: 'full', label: 'Fill desk', glyph: '▢' },
]

export function moduleKindIcon(mod: WorkspaceModule) {
  if (mod.kind === 'reference') return <FileText aria-hidden="true" />
  if (mod.kind === 'document') return <File aria-hidden="true" />
  if (mod.kind === 'walkthrough') return <BookOpen aria-hidden="true" />
  return <Compass aria-hidden="true" />
}

export function ModuleTile({
  mod,
  focused,
  maximized,
  freeMode,
  moving,
  resizing,
  busy,
  locked,
  askDisabled,
  undoChip,
  body,
  sectionTargetedNoteIds,
  askDraft,
  askOpen,
  onToggleAsk,
  onAskDraftChange,
  onAskSubmit,
  onFocus,
  onMinimize,
  onClose,
  onToggleMaximize,
  onStartMove,
  onStartResize,
  onSnapPreset,
  onDismissIntro,
  onRevealIntroSpoiler,
  onDismissNote,
  onRevealSpoiler,
  onUnpark,
  onSaveDetour,
  detourSaved,
  tileRef,
}: {
  mod: WorkspaceModule
  focused: boolean
  maximized: boolean
  freeMode: boolean
  moving: boolean
  resizing: boolean
  busy: boolean
  locked: boolean
  askDisabled: boolean
  undoChip?: { label: string; undo: () => void }
  body: ReactNode
  sectionTargetedNoteIds?: Set<string>
  askDraft: string
  askOpen: boolean
  onToggleAsk: () => void
  onAskDraftChange: (value: string) => void
  onAskSubmit: (question: string) => void
  onFocus: () => void
  onMinimize: () => void
  onClose: () => void
  onToggleMaximize: () => void
  onStartMove?: (e: ReactPointerEvent<HTMLElement>) => void
  onStartResize?: (edge: ResizeEdge, e: ReactPointerEvent<HTMLElement>) => void
  onSnapPreset: (preset: WindowSnapPreset) => void
  onDismissIntro?: () => void
  onRevealIntroSpoiler?: () => void
  onDismissNote: (noteId: string) => void
  onRevealSpoiler: (noteId: string) => void
  onUnpark?: (parkId: string) => void
  onSaveDetour?: () => void
  detourSaved?: boolean
  tileRef?: (el: HTMLElement | null) => void
}) {
  const [snapMenuOpen, setSnapMenuOpen] = useState(false)
  const askInputRef = useRef<HTMLInputElement>(null)
  const snapMenuRef = useRef<HTMLDivElement>(null)
  const snapTriggerRef = useRef<HTMLButtonElement>(null)
  const askTriggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (askOpen) askInputRef.current?.focus()
  }, [askOpen])

  useEffect(() => {
    if (snapMenuOpen) snapMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [snapMenuOpen])

  useEffect(() => {
    if (!snapMenuOpen) return
    const onDown = (e: PointerEvent) => {
      if (snapMenuRef.current && !snapMenuRef.current.contains(e.target as Node)) {
        setSnapMenuOpen(false)
      }
    }
    // Capture and mark the Escape handled so closing the menu never also stops a running reply.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setSnapMenuOpen(false)
      snapTriggerRef.current?.focus()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [snapMenuOpen])

  const notes: ModuleNote[] = mod.notes.filter(
    (n) => !n.dismissed && (!sectionTargetedNoteIds || !sectionTargetedNoteIds.has(n.id)),
  )
  const showIntro = !!mod.intro && !mod.intro.dismissed && !!mod.intro.text.trim()

  const submitAsk = () => {
    const q = askDraft.trim()
    if (!q || locked || askDisabled) return
    onAskSubmit(q)
  }

  const handleHeaderPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (!freeMode || maximized || !onStartMove || e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('button, input, textarea, select, a, .tile-snap-popover')) return
    onStartMove(e)
  }

  return (
    <article
      ref={tileRef}
      data-tile-id={mod.id}
      data-tile-kind={mod.kind}
      data-tile-busy={busy ? 'true' : undefined}
      className={
        'module-tile kind-' +
        mod.kind +
        (mod.role ? ' role-' + mod.role : '') +
        (focused ? ' focused front' : '') +
        (maximized ? ' maximized' : '') +
        (moving ? ' dragging' : '') +
        (resizing ? ' resizing' : '') +
        (busy ? ' busy-host' : '')
      }
      onPointerDownCapture={onFocus}
      onFocusCapture={onFocus}
      aria-label={mod.title}
    >
      <header
        className={'tile-header' + (freeMode && !maximized ? ' draggable' : '')}
        onPointerDown={handleHeaderPointerDown}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button, input, .tile-snap-popover')) return
          onToggleMaximize()
        }}
      >
        <div className="tile-title">
          <span className="tile-kind-badge">{moduleKindIcon(mod)}</span>
          {mod.role === 'detour' && (
            <span className="tile-detour-pill">{mod.originLabel ?? 'Temporary example'}</span>
          )}
          <strong title={mod.title}>
            <MathText>{mod.title}</MathText>
          </strong>
        </div>

        <div className="tile-actions">
          {undoChip && (
            <span className="tile-undo-chip" role="status">
              <span>{undoChip.label}</span>
              {' · '}
              <button type="button" disabled={locked} onClick={undoChip.undo}>
                Undo
              </button>
            </span>
          )}
          <button
            type="button"
            ref={askTriggerRef}
            className={askOpen ? 'tile-ctrl ctrl-ask active' : 'tile-ctrl ctrl-ask'}
            aria-label={'Ask about ' + mod.title}
            aria-expanded={askOpen}
            title="Ask or modify this module"
            onClick={onToggleAsk}
          >
            <MessageSquare aria-hidden="true" />
          </button>
          <div className="tile-snap-wrap" ref={snapMenuRef}>
            <button
              type="button"
              ref={snapTriggerRef}
              className={snapMenuOpen ? 'tile-ctrl ctrl-snap active' : 'tile-ctrl ctrl-snap'}
              aria-label={'Snap ' + mod.title}
              aria-expanded={snapMenuOpen}
              aria-haspopup="menu"
              title="Snap to side, corner, or compact"
              onClick={() => setSnapMenuOpen((open) => !open)}
            >
              <LayoutGrid aria-hidden="true" />
            </button>
            {snapMenuOpen && (
              <div
                className="tile-snap-popover"
                role="menu"
                aria-label={'Snap positions for ' + mod.title}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
                  e.preventDefault()
                  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')]
                  const at = items.indexOf(document.activeElement as HTMLElement)
                  const step = e.key === 'ArrowDown' ? 1 : -1
                  items[(at + step + items.length) % items.length]?.focus()
                }}
              >
                {SNAP_PRESETS.map((item) => (
                  <button
                    key={item.preset}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSnapMenuOpen(false)
                      snapTriggerRef.current?.focus()
                      onSnapPreset(item.preset)
                    }}
                  >
                    <span className="snap-glyph" aria-hidden="true">
                      {item.glyph}
                    </span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <span className="tile-actions-divider" aria-hidden="true" />
          <button
            type="button"
            className="tile-ctrl ctrl-tuck"
            aria-label={'Minimize ' + mod.title}
            title="Tuck to corner tray"
            onClick={onMinimize}
          >
            <PanelBottomClose aria-hidden="true" />
          </button>
          <button
            type="button"
            className="tile-ctrl ctrl-expand"
            aria-label={maximized ? 'Restore ' + mod.title : 'Maximize ' + mod.title}
            title={maximized ? 'Restore size' : 'Fill desk'}
            onClick={onToggleMaximize}
          >
            {maximized ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="tile-ctrl ctrl-close"
            aria-label={'Close ' + mod.title}
            title="Close (kept in History)"
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      </header>

      {askOpen && (
        <div className="tile-ask-bar">
          <input
            ref={askInputRef}
            type="text"
            value={askDraft}
            maxLength={4000}
            disabled={locked || askDisabled}
            aria-label={'Question for ' + mod.title}
            placeholder="Ask about or update this module…"
            onChange={(e) => onAskDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submitAsk()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                onToggleAsk()
                askTriggerRef.current?.focus()
              }
            }}
          />
          <button
            type="button"
            className="icon primary"
            aria-label="Send module question"
            disabled={locked || askDisabled || !askDraft.trim()}
            onClick={submitAsk}
          >
            <Send />
          </button>
        </div>
      )}

      <div className={'tile-body' + (busy ? ' has-busy-dock' : '')}>
        {showIntro && mod.intro && (
          <aside className="module-note module-intro-note" role="note" data-teacher-beacon="intro">
            <span className="module-note-badge" aria-hidden="true">
              <Sparkles />
            </span>
            <div className="module-note-content">
              <p>
                <MathText>{mod.intro.text}</MathText>
              </p>
              {mod.intro.spoiler && onRevealIntroSpoiler && (
                <div className="module-note-actions">
                  <button type="button" className="suggestion" onClick={onRevealIntroSpoiler}>
                    Show anyway
                  </button>
                </div>
              )}
            </div>
            {onDismissIntro && (
              <button
                type="button"
                className="icon note-dismiss"
                aria-label="Dismiss teacher note"
                onClick={onDismissIntro}
              >
                <X />
              </button>
            )}
          </aside>
        )}

        {notes.length > 0 && (
          <div className="tile-notes" aria-label="Teacher notes for this module">
            {notes.map((note) => (
              <aside key={note.id} className="module-note" role="note" data-teacher-beacon="note" data-note-id={note.id}>
                <span className="module-note-badge" aria-hidden="true">
                  <Sparkles />
                </span>
                <div className="module-note-content">
                  {(note.label || note.target !== undefined) && (
                    <strong className="module-note-label">
                      {note.label ?? (typeof note.target === 'number' ? 'Part ' + note.target : String(note.target))}
                    </strong>
                  )}
                  <p>
                    <MathText>{note.text}</MathText>
                  </p>
                  <div className="module-note-actions">
                    {note.spoiler && (
                      <button type="button" className="suggestion" onClick={() => onRevealSpoiler(note.id)}>
                        Show anyway
                      </button>
                    )}
                    {note.parkId && onUnpark && (
                      <button type="button" className="suggestion" onClick={() => onUnpark(note.parkId!)}>
                        Stay on this
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon note-dismiss"
                  aria-label="Dismiss note"
                  onClick={() => onDismissNote(note.id)}
                >
                  <X />
                </button>
              </aside>
            ))}
          </div>
        )}
        {body}
      </div>

      {mod.role === 'detour' && (
        <div className="tile-detour-footer">
          {onSaveDetour ? (
            <button
              type="button"
              className="suggestion"
              disabled={locked || detourSaved}
              onClick={onSaveDetour}
            >
              {detourSaved ? <Check aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
              {detourSaved ? 'Pinned on desk' : 'Keep on desk'}
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="primary" disabled={locked} onClick={onClose}>
            Done — back to work
          </button>
        </div>
      )}

      {freeMode && !maximized && onStartResize && (
        <>
          {(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as ResizeEdge[]).map((edge) => (
            <div
              key={edge}
              className={'tile-resize-handle edge-' + edge}
              aria-hidden="true"
              onPointerDown={(e) => {
                if (e.button !== 0) return
                e.stopPropagation()
                onStartResize(edge, e)
              }}
            />
          ))}
        </>
      )}
    </article>
  )
}
