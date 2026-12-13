import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import {
  BookOpen,
  Compass,
  File,
  FileText,
  GripVertical,
  Maximize2,
  MessageSquare,
  Minimize2,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import type { SnapZone } from '../app'
import type { ModuleNote, WorkspaceModule } from '../contracts'
import { MathText } from './MathText'
import { TeacherStatus } from './TeacherStatus'

function kindIcon(mod: WorkspaceModule) {
  if (mod.kind === 'reference') return <FileText aria-hidden="true" />
  if (mod.kind === 'document') return <File aria-hidden="true" />
  if (mod.kind === 'walkthrough') return <BookOpen aria-hidden="true" />
  return <Compass aria-hidden="true" />
}

function zoneForPointer(e: DragEvent<HTMLElement>): SnapZone {
  const rect = e.currentTarget.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return 'swap'
  const rx = (e.clientX - rect.left) / rect.width
  const ry = (e.clientY - rect.top) / rect.height
  if (rx < 0.26) return 'left'
  if (rx > 0.74) return 'right'
  if (ry < 0.26) return 'top'
  if (ry > 0.74) return 'bottom'
  return 'swap'
}

export function ModuleTile({
  mod,
  focused,
  maximized,
  canDrag,
  draggingId,
  busy,
  stage,
  locked,
  undoChip,
  body,
  sectionTargetedNoteIds,
  askDraft,
  askOpen,
  onToggleAsk,
  onAskDraftChange,
  onAskSubmit,
  onFocus,
  onClose,
  onToggleMaximize,
  onDragStart,
  onDragEnd,
  onSnap,
  onDismissNote,
  onRevealSpoiler,
  onUnpark,
  tileRef,
}: {
  mod: WorkspaceModule
  focused: boolean
  maximized: boolean
  canDrag: boolean
  draggingId: string | null
  busy: boolean
  stage: string
  locked: boolean
  undoChip?: { label: string; undo: () => void }
  body: ReactNode
  sectionTargetedNoteIds?: Set<string>
  askDraft: string
  askOpen: boolean
  onToggleAsk: () => void
  onAskDraftChange: (value: string) => void
  onAskSubmit: (question: string) => void
  onFocus: () => void
  onClose: () => void
  onToggleMaximize: () => void
  onDragStart: () => void
  onDragEnd: () => void
  onSnap: (movingId: string, targetId: string, zone: SnapZone) => void
  onDismissNote: (noteId: string) => void
  onRevealSpoiler: (noteId: string) => void
  onUnpark?: (parkId: string) => void
  tileRef?: (el: HTMLElement | null) => void
}) {
  const [dropZone, setDropZone] = useState<SnapZone | null>(null)
  const askInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (askOpen) askInputRef.current?.focus()
  }, [askOpen])

  const notes: ModuleNote[] = mod.notes.filter(
    (n) => !n.dismissed && (!sectionTargetedNoteIds || !sectionTargetedNoteIds.has(n.id)),
  )

  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    if (!canDrag || !draggingId || draggingId === mod.id) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDropZone(zoneForPointer(e))
  }

  const handleDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDropZone(null)
    }
  }

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault()
    const movingId = draggingId || e.dataTransfer.getData('text/manywise-tile')
    const zone = dropZone ?? zoneForPointer(e)
    setDropZone(null)
    if (movingId && movingId !== mod.id) {
      onSnap(movingId, mod.id, zone)
    }
  }

  const submitAsk = () => {
    const q = askDraft.trim()
    if (!q || locked) return
    onAskSubmit(q)
  }

  return (
    <article
      ref={tileRef}
      data-tile-id={mod.id}
      data-tile-kind={mod.kind}
      className={
        'module-tile' +
        (focused ? ' focused' : '') +
        (maximized ? ' maximized' : '') +
        (draggingId === mod.id ? ' dragging' : '')
      }
      onPointerDown={onFocus}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      aria-label={mod.title}
    >
      <header
        className="tile-header"
        draggable={canDrag}
        onDragStart={(e) => {
          if (!canDrag) return
          e.dataTransfer.setData('text/manywise-tile', mod.id)
          e.dataTransfer.effectAllowed = 'move'
          onDragStart()
        }}
        onDragEnd={() => {
          setDropZone(null)
          onDragEnd()
        }}
      >
        <div className="tile-title">
          {canDrag && <GripVertical className="tile-grip" aria-hidden="true" />}
          <span className="tile-kind-icon">{kindIcon(mod)}</span>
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
            className={askOpen ? 'icon active' : 'icon'}
            aria-label={'Ask about ' + mod.title}
            aria-expanded={askOpen}
            title="Ask or modify this module"
            onClick={onToggleAsk}
          >
            <MessageSquare />
          </button>
          <button
            type="button"
            className="icon"
            aria-label={maximized ? 'Restore tile layout' : 'Maximize ' + mod.title}
            title={maximized ? 'Restore layout' : 'Maximize'}
            onClick={onToggleMaximize}
          >
            {maximized ? <Minimize2 /> : <Maximize2 />}
          </button>
          <button
            type="button"
            className="icon tile-close"
            aria-label={'Close ' + mod.title}
            title="Close tile (kept in History)"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
      </header>

      {askOpen && (
        <div className="tile-ask-bar">
          <input
            ref={askInputRef}
            type="text"
            value={askDraft}
            disabled={locked}
            aria-label={'Question for ' + mod.title}
            placeholder="Ask about or update this module…"
            onChange={(e) => onAskDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submitAsk()
              } else if (e.key === 'Escape') {
                onToggleAsk()
              }
            }}
          />
          <button
            type="button"
            className="icon primary"
            aria-label="Send module question"
            disabled={locked || !askDraft.trim()}
            onClick={submitAsk}
          >
            <Send />
          </button>
        </div>
      )}

      <div className="tile-body">
        {notes.length > 0 && (
          <div className="tile-notes" aria-label="Teacher notes for this module">
            {notes.map((note) => (
              <aside key={note.id} className="module-note" role="note">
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

      {busy && (
        <div className="tile-status-foot">
          <TeacherStatus stage={stage} />
        </div>
      )}

      {dropZone && (
        <div className={'tile-drop-overlay zone-' + dropZone} aria-hidden="true">
          <span>{dropZone === 'swap' ? 'Swap' : 'Snap ' + dropZone}</span>
        </div>
      )}
    </article>
  )
}
