import { useEffect, useRef, useState } from 'react'
import { FilePlus2 } from 'lucide-react'
import {
  importLimits as limits,
  type DiskFile,
  type Reference,
  type StudioPort,
  type StoredMaterial,
  type LocatedPassage,
} from '../contracts'
import { Modal } from './StudySetup'
import { copyOriginal } from './courseImport'
import { useMaterialSearch } from './useMaterialSearch'

type Props = {
  subjectId: string
  port: StudioPort
  sources: StoredMaterial[]
  refs: Reference[]
  linked?: boolean
  chooseFolder: () => Promise<void>
  addFiles: (files: DiskFile[]) => Promise<void>
  save: (m: StoredMaterial[]) => void
  select: (r: Reference[]) => void
  close: () => void
  initial?: Reference
}

function LegacyPassages({
  subjectId,
  port,
  refs,
  select,
  source,
  query,
  first,
}: Pick<Props, 'subjectId' | 'port' | 'refs' | 'select'> & {
  source: StoredMaterial
  query: string
  first: number
}) {
  const [starts, setStarts] = useState([first])
  const [rows, setRows] = useState<LocatedPassage[]>()
  const [failure, fail] = useState(false)
  const from = starts.at(-1)!
  useEffect(() => {
    let current = true
    fail(false)
    setRows(undefined)
    void port.readMaterial(subjectId, source.id, from, query).then(
      (result) => {
        if (current) setRows(result)
      },
      () => {
        if (current) fail(true)
      },
    )
    return () => {
      current = false
    }
  }, [port, subjectId, source.id, query, from])
  if (failure) return <p role="alert">Couldn’t load excerpts. Close and reopen the file to retry.</p>
  if (!rows) return <p role="status">Loading excerpts…</p>
  const next = rows[40]
  return (
    <>
      {(from > 0 || next) && (
        <div className="study-line excerpt-controls">
          <button
            disabled={from === 0}
            onClick={() => setStarts(starts.length > 1 ? starts.slice(0, -1) : [Math.max(0, from - 40)])}
          >
            Previous
          </button>
          {!query ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const n = Number(new FormData(e.currentTarget).get('excerpt'))
                if (n >= 1 && n <= (source.count ?? 0)) setStarts([n - 1])
              }}
            >
              <label>
                Excerpt{' '}
                <input
                  type="number"
                  name="excerpt"
                  key={from}
                  defaultValue={from + 1}
                  required
                  min={1}
                  max={source.count}
                />
              </label>
              <button type="submit">Go</button>
            </form>
          ) : (
            <small>Matching excerpts</small>
          )}
          <button disabled={!next} onClick={() => next && setStarts([...starts, next.page])}>
            Next
          </button>
        </div>
      )}
      {rows.slice(0, 40).map(({ page, label, text }) => {
        const matches = (r: Reference) => r.id === source.id && r.page === page
        const checked = refs.some(matches)
        return (
          <div className="source-line" key={page}>
            <label>
              <input
                type="checkbox"
                disabled={!text || (!checked && refs.length >= 8)}
                checked={checked}
                onChange={() =>
                  select(checked ? refs.filter((r) => !matches(r)) : [...refs, { id: source.id, page, label }])
                }
              />{' '}
              {label}
            </label>
            {!text ? (
              <small>No readable text. Add a transcript to study this page.</small>
            ) : text.length <= 84 ? (
              <p>{text}</p>
            ) : (
              <details open={page === first && first > 0}>
                <summary>{text.slice(0, 84)}…</summary>
                <p>{text}</p>
              </details>
            )}
          </div>
        )
      })}
    </>
  )
}

function formatSize(size: number) {
  if (size < 1000) return size + ' B'
  if (size < 1e6) return Math.ceil(size / 1000) + ' KB'
  return (size / 1e6).toFixed(1) + ' MB'
}

export function Sources({
  subjectId,
  linked,
  chooseFolder,
  port,
  sources,
  refs,
  addFiles,
  save,
  select,
  close,
  initial,
}: Props) {
  const [filter, search] = useState('')
  const [progress, report] = useState('')
  const [notice, setNotice] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [remove, confirm] = useState('')
  const [opened, open] = useState(
    initial?.id ?? (sources.length === 1 && !sources[0]?.disk ? sources[0]?.id : undefined),
  )
  const controller = useRef<AbortController | undefined>(undefined)
  const activeFile = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (opened && opened === initial?.id) activeFile.current?.scrollIntoView?.({ block: 'start' })
  }, [opened, initial?.id])
  const busy = !!progress
  const { files, status } = useMaterialSearch(port, subjectId, sources, filter)
  async function add(files: File[]) {
    if (!files.length || controller.current) return
    const task = new AbortController()
    controller.current = task
    setNotice('')
    setErrors([])
    search('')
    confirm('')
    const failed: string[] = []
    const copied: DiskFile[] = []
    try {
      for (const [index, file] of files.entries()) {
        if (task.signal.aborted) break
        if (sources.length + copied.length >= limits.files) {
          failed.push('This subject already has ' + limits.files + ' files.')
          break
        }
        const prefix = index + 1 + ' of ' + files.length + ' · ' + file.name
        try {
          if (!port.folder || !linked) throw Error()
          copied.push(
            await copyOriginal(port.folder, subjectId, file, task.signal, (percent) =>
              report(prefix + ' · ' + percent + '%'),
            ),
          )
        } catch {
          if (task.signal.aborted) break
          failed.push(file.name + ' — Couldn’t copy. Check the file type, folder and available space.')
        }
      }
      if (copied.length) {
        try {
          await addFiles(copied)
        } catch {
          failed.push('Copies are in Uploads. Refresh Subject folder to add them.')
        }
      }
      setNotice(
        (task.signal.aborted ? 'Stopped. ' : '') + copied.length + ' of ' + files.length + ' saved in Uploads.',
      )
      setErrors(failed)
    } finally {
      controller.current = undefined
      report('')
    }
  }
  return (
    <Modal
      title="Course materials"
      close={() => {
        if (!busy) close()
      }}
    >
      {!linked ? (
        <section className="folder-section">
          <strong>Choose a home for your materials</strong>
          <p>
            Choose an empty, private folder for a fresh start. Manywise will keep uploaded originals, lessons,
            activities and private drafts in a Manywise subfolder. Existing files stay where they are.
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={async () => {
              report('Waiting for a folder…')
              setErrors([])
              try {
                await chooseFolder()
              } catch (e) {
                setErrors([
                  typeof e === 'string' ? e : 'Couldn’t link the folder. Check Subject folder and try again.',
                ])
              } finally {
                report('')
              }
            }}
          >
            Choose folder
          </button>
        </section>
      ) : (
        <>
          <p>
            When you send a message, your teacher can read this subject’s files and organize new uploads. Google
            may retain and review shared content.
          </p>
          <label
            className="file-drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void add(Array.from(e.dataTransfer.files))
            }}
          >
            <FilePlus2 /> Drop files here or choose files
            <input
              type="file"
              multiple
              accept=".pdf,.md,.txt,.markdown,.png,.jpg,.jpeg,.webp,.csv,.tsv,.tex,.docx,.pptx,.xlsx,.ipynb,.json,.rtf,.heic,.gif"
              disabled={busy}
              onChange={(e) => {
                void add(Array.from(e.target.files ?? []))
                e.target.value = ''
              }}
            />
          </label>
          <small>Add PDFs, notes, images, slides or data. Originals stay in Manywise/Uploads.</small>
        </>
      )}
      {busy && (
        <div className="study-line">
          <span role="status">{progress}</span>
          {controller.current && <button onClick={() => controller.current?.abort()}>Stop copying</button>}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {errors.length > 0 && (
        <ul role="alert">
          {errors.map((message, i) => (
            <li key={i}>{message}</li>
          ))}
        </ul>
      )}
      {notice && !busy && !errors.length && (
        <button className="primary" onClick={close}>
          Done
        </button>
      )}
      {!!sources.length && (
        <input
          type="search"
          maxLength={300}
          aria-label="Search materials"
          placeholder="Search by filename or folder"
          value={filter}
          onChange={(e) => {
            search(e.target.value)
            open(undefined)
          }}
        />
      )}
      {status ? (
        <small role="status">{status}</small>
      ) : (
        filter && !files.length && <p>No matching materials.</p>
      )}
      {!!refs.length && (
        <div className="study-line material-selection">
          <button onClick={() => select([])} disabled={!refs.length}>
            Clear selection
          </button>
          <button className="primary" disabled={busy} onClick={close}>
            Done · {refs.length} selected
          </button>
        </div>
      )}
      {files.map((source) => {
        const expanded = opened === source.id
        const query = source.name.toLowerCase().includes(filter.trim().toLowerCase()) ? '' : filter.trim()
        return (
          <details className="source-file" key={source.id} ref={expanded ? activeFile : null} open={expanded}>
            <summary
              onClick={(e) => {
                e.preventDefault()
                open(expanded ? undefined : source.id)
                confirm('')
              }}
            >
              {source.name} · {source.disk ? formatSize(source.disk.size) : 'Saved text'}
            </summary>
            {expanded && (
              <>
                {source.disk && <small>{source.disk.path}</small>}
                <button
                  disabled={busy}
                  onClick={() => {
                    if (remove !== source.id) {
                      confirm(source.id)
                      return
                    }
                    save(sources.filter((s) => s.id !== source.id))
                    select(refs.filter((r) => r.id !== source.id))
                    setNotice('')
                  }}
                >
                  {remove === source.id
                    ? linked
                      ? 'Remove from app · keep disk files'
                      : 'Confirm removal of local text'
                    : 'Remove source'}
                </button>
                {source.count && !source.disk && (
                  <LegacyPassages
                    key={query}
                    port={port}
                    subjectId={subjectId}
                    source={source}
                    refs={refs}
                    select={select}
                    query={query}
                    first={!filter && initial?.id === source.id ? initial.page : 0}
                  />
                )}
              </>
            )}
          </details>
        )
      })}
    </Modal>
  )
}
