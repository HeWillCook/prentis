import { useMemo, useState } from 'react'
import { subjectExport } from '../app'
import type { StudioPort, Subject } from '../contracts'
import { localDay } from './clock'

// Export a whole subject as a folder of plain Markdown with LaTeX (ADR 0014). The files are
// built here from what the subject keeps; nothing is written until the learner presses Export
// and picks a folder, and the host writes only these names into one subfolder there.

export function SubjectExport({ data, port, close }: { data: Subject; port: StudioPort; close: () => void }) {
  const built = useMemo(() => subjectExport(data, Date.now(), localDay()), [data])
  const [shown, setShown] = useState(built.files[1]?.name ?? built.files[0]?.name)
  const [status, setStatus] = useState('')
  const [problem, setProblem] = useState('')
  const [writing, setWriting] = useState(false)
  const preview = built.files.find((file) => file.name === shown)

  async function save() {
    if (!port.exportSubject || writing || built.reason) return
    setProblem('')
    setStatus('')
    setWriting(true)
    try {
      const folder = await port.exportSubject(built.folder, built.files)
      setStatus(folder ? `Exported ${built.files.length} file${built.files.length === 1 ? '' : 's'} to ${folder}.` : 'Export cancelled. Nothing was written.')
    } catch (error) {
      setProblem(typeof error === 'string' ? error : 'The export could not be written.')
    } finally {
      setWriting(false)
    }
  }

  return (
    <section aria-label="Export this subject" style={{ display: 'grid', gap: 10 }}>
      <p style={{ margin: 0 }}>
        Plain Markdown with LaTeX math, for your own notes folder. You choose where it goes; Prentis writes one folder
        there, <strong>{built.folder}</strong>, and nothing else.
      </p>
      {built.reason ? (
        <p role="alert" style={{ margin: 0 }}>
          {built.reason}
        </p>
      ) : (
        <>
          <ul aria-label="Files in the export" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: 0, padding: 0, listStyle: 'none' }}>
            {built.files.map((file) => (
              <li key={file.name}>
                <button type="button" className={file.name === shown ? 'primary' : 'outline'} aria-pressed={file.name === shown} onClick={() => setShown(file.name)}>
                  {file.name}
                </button>
              </li>
            ))}
          </ul>
          {preview && (
            <pre
              aria-label={'Preview of ' + preview.name}
              style={{ margin: 0, maxHeight: 280, overflow: 'auto', padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 7, whiteSpace: 'pre-wrap', fontSize: '0.8rem' }}
            >
              {preview.text}
            </pre>
          )}
        </>
      )}
      {!port.exportSubject && <p style={{ margin: 0, color: 'var(--muted)' }}>Exporting needs the desktop app.</p>}
      {status && (
        <p role="status" aria-live="polite" style={{ margin: 0 }}>
          {status}
        </p>
      )}
      {problem && (
        <p role="alert" style={{ margin: 0 }}>
          {problem}
        </p>
      )}
      <div className="study-line" style={{ justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="outline" onClick={close}>
          Close
        </button>
        <button type="button" className="primary" onClick={() => void save()} disabled={!port.exportSubject || writing || !!built.reason}>
          {writing ? 'Exporting…' : 'Choose a folder and export'}
        </button>
      </div>
    </section>
  )
}
