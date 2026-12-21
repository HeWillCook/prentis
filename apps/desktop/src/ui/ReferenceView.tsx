import { MessageSquare, Sparkles, X } from 'lucide-react'
import type { ModuleNote, ReferenceSection } from '../contracts'
import { MarkdownText, MathText } from './MathText'

export function ReferenceView({
  sections,
  notes,
  highlightedTarget,
  onAskSection,
  onDismissNote,
  onRevealSpoiler,
}: {
  sections: ReferenceSection[]
  notes: ModuleNote[]
  highlightedTarget?: string | number
  onAskSection?: (sectionIndex: number, heading?: string) => void
  onDismissNote?: (noteId: string) => void
  onRevealSpoiler?: (noteId: string) => void
}) {
  const activeNotes = notes.filter((n) => !n.dismissed)
  return (
    <div className="reference-view">
      {sections.map((section, i) => {
        const num = i + 1
        const sectionNotes = activeNotes.filter(
          (n) => n.target === num || (section.id !== undefined && n.target === section.id),
        )
        const spotlight =
          highlightedTarget === num ||
          (section.id !== undefined && highlightedTarget === section.id) ||
          sectionNotes.length > 0
        return (
          <section
            key={section.id ?? num}
            className={spotlight ? 'reference-section spotlight' : 'reference-section'}
            data-anchor-target={String(num)}
            data-anchor-id={section.id}
          >
            {(section.heading || onAskSection) && (
              <div className="reference-section-head">
                {section.heading ? (
                  <h3>
                    <MathText bareMath>{section.heading}</MathText>
                  </h3>
                ) : (
                  <span className="reference-section-num">Section {num}</span>
                )}
                {onAskSection && (
                  <button
                    type="button"
                    className="icon subtle-ask"
                    title="Ask about this section"
                    aria-label={'Ask about ' + (section.heading ?? 'section ' + num)}
                    onClick={() => onAskSection(num, section.heading)}
                  >
                    <MessageSquare />
                  </button>
                )}
              </div>
            )}
            <div className="reference-section-body">
              <MarkdownText bareMath>{section.body}</MarkdownText>
            </div>
            {sectionNotes.map((note) => (
              <aside key={note.id} className="module-note anchored-inline" role="note" data-note-id={note.id}>
                <span className="module-note-badge" aria-hidden="true">
                  <Sparkles />
                </span>
                <div className="module-note-content">
                  {note.label && <strong className="module-note-label">{note.label}</strong>}
                  <p>
                    <MathText bareMath>{note.text}</MathText>
                  </p>
                  {note.spoiler && onRevealSpoiler && (
                    <button type="button" className="suggestion" onClick={() => onRevealSpoiler(note.id)}>
                      Show anyway
                    </button>
                  )}
                </div>
                {onDismissNote && (
                  <button
                    type="button"
                    className="icon note-dismiss"
                    aria-label="Dismiss note"
                    onClick={() => onDismissNote(note.id)}
                  >
                    <X />
                  </button>
                )}
              </aside>
            ))}
          </section>
        )
      })}
    </div>
  )
}
