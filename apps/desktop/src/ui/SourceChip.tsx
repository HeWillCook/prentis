import type { BankSource } from '../contracts'

// Where a fact came from, in the learner's own terms (CO4). An upload opens at its page
// in the existing viewer; a Beat opens its module only while that module is still on the
// desk. Learner and teacher sources are plain text: there is nothing to open.
export type SourceChipProps = {
  source: BankSource
  moduleExists(id: string): boolean
  uploadExists?(id: string): boolean
  openUpload(uploadId: string, page?: number): void
  openModule(moduleId: string): void
}

export function SourceChip({ source, moduleExists, uploadExists, openUpload, openModule }: SourceChipProps) {
  if (source.kind === 'upload') {
    const name = 'From ' + source.label + (source.page ? ' · p.' + source.page : '')
    if (uploadExists && !uploadExists(source.uploadId))
      return <span className="source-chip plain">{name} (no longer in your files)</span>
    return (
      <button
        type="button"
        className="source-chip"
        aria-label={'Open ' + source.label + (source.page ? ' at page ' + source.page : '')}
        onClick={() => openUpload(source.uploadId, source.page)}
      >
        {name}
      </button>
    )
  }
  if (source.kind === 'beat') {
    const name = 'From ' + source.label + ' · Beat'
    const moduleId = source.moduleId
    if (moduleId && moduleExists(moduleId))
      return (
        <button
          type="button"
          className="source-chip"
          aria-label={'Open the Beat ' + source.label}
          onClick={() => openModule(moduleId)}
        >
          {name}
        </button>
      )
    return <span className="source-chip plain">{name} (no longer on the desk)</span>
  }
  return <span className="source-chip plain">{source.kind === 'learner' ? 'You' : 'Teacher'}</span>
}
