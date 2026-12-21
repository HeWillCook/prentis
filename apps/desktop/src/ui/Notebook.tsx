import { useState } from 'react'
import { ArrowUpRight, BookmarkMinus, PencilLine } from 'lucide-react'
import type { SavedArtifact } from '../contracts'
import { MathText } from './MathText'
import { StaticDrawing } from './Illustration'
import { CanvasView } from './CanvasView'

export type NotebookPage = {
  ti: number
  index: number
  title: string
  body: string
  topic: string
  curated: boolean
  annotation?: string
  available: boolean
  tool?: {
    kind: string
    title: string
    control?: { label: string; start: number }
    [key: string]: unknown
  }
  work?: { value?: number } & Record<string, unknown>
}

// A saved item row: open, rename in place and remove with a second, explicit confirm.
export function SavedRow({
  item,
  detail,
  onOpen,
  onRename,
  onRemove,
}: {
  item: SavedArtifact
  detail: string
  onOpen?: () => void
  onRename?: (name: string) => void
  onRemove?: () => void
}) {
  const [naming, setNaming] = useState<string>()
  const [removing, setRemoving] = useState(false)
  return (
    <div className="module-history-row saved-row">
      <div className="module-history-meta">
        {naming !== undefined ? (
          <input
            aria-label={'Rename ' + item.name}
            autoFocus
            maxLength={120}
            value={naming}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (naming.trim()) onRename?.(naming)
                setNaming(undefined)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setNaming(undefined)
              }
            }}
          />
        ) : (
          <strong>
            <MathText>{item.name}</MathText>
          </strong>
        )}
        <small>{detail}</small>
      </div>
      <div className="module-history-actions">
        {onOpen && (
          <button type="button" className="outline" onClick={onOpen}>
            Open <ArrowUpRight />
          </button>
        )}
        {onRename && naming === undefined && (
          <button
            type="button"
            className="icon"
            aria-label={'Rename ' + item.name}
            title="Rename"
            onClick={() => setNaming(item.name)}
          >
            <PencilLine />
          </button>
        )}
        {onRemove &&
          (removing ? (
            <button type="button" className="compact-confirm-remove" onClick={onRemove}>
              Confirm remove · History keeps your work
            </button>
          ) : (
            <button
              type="button"
              className="icon"
              aria-label={'Remove ' + item.name + ' from saved'}
              title="Remove from saved"
              onClick={() => setRemoving(true)}
            >
              <BookmarkMinus />
            </button>
          ))}
      </div>
    </div>
  )
}

// A notebook/reference page: read it, add a personal note, reopen a fresh copy.
export function Reference({
  item,
  open,
  write,
  disabled,
  onReview,
}: {
  item: NotebookPage
  open: () => void
  write: (body: string) => void
  disabled: boolean
  onReview?: () => void
}) {
  const [editing, setEditing] = useState(false)
  const { tool, work } = item
  const value = tool?.kind === 'canvas' ? (work?.value ?? tool.control?.start) : undefined
  return (
    <section className="reference">
      <h4>
        <MathText>{item.title}</MathText>
      </h4>
      <MathText>{item.body}</MathText>
      {tool?.kind === 'canvas' && (
        <button
          disabled={disabled}
          title="Reopen drawing"
          aria-label={'Reopen ' + item.title}
          className="snapshot"
          onClick={open}
        >
          <span>
            <MathText>{tool.control?.label ?? ''}</MathText> · {value}
          </span>
          <StaticDrawing value>
            <CanvasView
              identity={'book:' + item.ti + ':' + item.index}
              tool={tool as never}
              value={value!}
              change={() => {}}
              preview
            />
          </StaticDrawing>
        </button>
      )}
      {editing ? (
        <textarea
          aria-label="Note"
          maxLength={4000}
          autoFocus
          placeholder="Add a note with Markdown or $math$…"
          value={item.annotation ?? ''}
          onChange={(e) => write(e.target.value)}
        />
      ) : null}
      {editing && (
        <small style={{ color: 'var(--muted)' }}>
          Your teacher reads your notes to spot gaps. Untick Share with teacher in Notes to keep this one back.
        </small>
      )}
      {item.annotation && (
        <div className="personal-note">
          <MathText>{item.annotation}</MathText>
        </div>
      )}
      <div className="study-line">
        <button onClick={() => setEditing(!editing)}>
          <PencilLine />
          {editing ? 'Done' : item.annotation ? 'Edit note' : 'Add a note'}
        </button>
        {onReview && (
          <button disabled={disabled} className="outline" onClick={onReview}>
            Review activity
          </button>
        )}
        {item.available && (
          <button disabled={disabled} className="outline" onClick={open}>
            Continue here <ArrowUpRight />
          </button>
        )}
      </div>
    </section>
  )
}
