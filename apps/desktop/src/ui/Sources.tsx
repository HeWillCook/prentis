import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronRight, Eye, FilePlus2, Loader2, Trash2 } from 'lucide-react'
import {
  importLimits as limits,
  type DiskFile,
  type Reference,
  type StudioPort,
  type StoredMaterial,
  type LocatedPassage,
} from '../contracts'
import { FileBadge, folderLabel, formatFileSize } from './FileBadge'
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
  viewFile?: (file: StoredMaterial) => void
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

export function MaterialsBody({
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
  viewFile,
  initial,
  embedded = false,
  onBusy,
}: Props & { embedded?: boolean; onBusy?: (busy: boolean) => void }) {
  const [filter, search] = useState('')
  const [progress, report] = useState('')
  const [notice, setNotice] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [remove, confirm] = useState('')
  const [opened, open] = useState(
    initial?.id ?? (sources.length === 1 && !sources[0]?.disk ? sources[0]?.id : undefined),
  )
  const controller = useRef<AbortController | undefined>(undefined)
  const mounted = useRef(true)
  const activeFile = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (opened && opened === initial?.id) activeFile.current?.scrollIntoView?.({ block: 'start' })
  }, [opened, initial?.id])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      controller.current?.abort()
    }
  }, [])
  const busy = !!progress
  useEffect(() => {
    onBusy?.(busy)
  }, [busy, onBusy])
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
      const label = files.length === 1 ? 'Uploading 1 file…' : 'Uploading ' + files.length + ' files…'
      report(label)
      for (const [index, file] of files.entries()) {
        if (task.signal.aborted) break
        if (sources.length + copied.length >= limits.files) {
          failed.push('This subject already has ' + limits.files + ' files.')
          break
        }
        if (files.length > 1) report('Uploading ' + (index + 1) + ' of ' + files.length + ' files…')
        try {
          if (!port.folder || !linked) throw Error()
          const copiedFile = await copyOriginal(port.folder, subjectId, file, task.signal, () => {})
          if (task.signal.aborted || !mounted.current) break
          copied.push(copiedFile)
        } catch {
          if (task.signal.aborted || !mounted.current) break
          failed.push(file.name + ' — Couldn’t copy. Check the file type, folder and available space.')
        }
      }
      if (!mounted.current) return
      if (copied.length) {
        try {
          await addFiles(copied)
        } catch {
          failed.push('Copies are in Uploads. Open the files button at the bottom of the chat and refresh to add them.')
        }
      }
      if (!mounted.current) return
      setNotice(
        (task.signal.aborted ? 'Stopped. ' : '') + copied.length + ' of ' + files.length + ' saved in Uploads.',
      )
      setErrors(failed)
    } finally {
      controller.current = undefined
      if (mounted.current) report('')
    }
  }
  return (
    <>
      {!linked ? (
        embedded ? null : (
        <section className="folder-section">
          <strong>Choose a home for your materials</strong>
          <p>
            Choose an empty, private folder for a fresh start. Prentis will keep uploaded originals, lessons,
            activities and private drafts in a Prentis subfolder. Existing files stay where they are.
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
                  typeof e === 'string' ? e : 'Couldn’t link the folder. Open the files button at the bottom of the chat and try again.',
                ])
              } finally {
                report('')
              }
            }}
          >
            Choose folder
          </button>
        </section>
        )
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
          <small>Add PDFs, notes, images, slides or data. Originals stay in Prentis/Uploads.</small>
        </>
      )}
      {busy && (
        <div className="study-line upload-status">
          <span role="status">
            <Loader2 className="spin" aria-hidden="true" /> {progress}
          </span>
          {controller.current && <button onClick={() => controller.current?.abort()}>Stop copying</button>}
        </div>
      )}
      {notice && (
        <p className="upload-done" role="status">
          <CheckCircle2 aria-hidden="true" /> {notice}
        </p>
      )}
      {errors.length > 0 && (
        <ul role="alert">
          {errors.map((message, i) => (
            <li key={i}>{message}</li>
          ))}
        </ul>
      )}
      {notice && !busy && !errors.length && !embedded && (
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
          {!embedded && (
            <button className="primary" disabled={busy} onClick={close}>
              Done · {refs.length} selected
            </button>
          )}
        </div>
      )}
      {!!files.length && (
        <ul className="compact-file-list">
          {files.map((source) => {
            const legacy = !!source.count && !source.disk
            const expanded = legacy && opened === source.id
            const query = source.name.toLowerCase().includes(filter.trim().toLowerCase()) ? '' : filter.trim()
            const confirming = remove === source.id
            const canView = !!source.disk && !!port.folder?.readFile && !!viewFile
            return (
              <li
                className={'compact-file-item' + (expanded ? ' expanded' : '')}
                key={source.id}
                ref={expanded ? activeFile : null}
              >
                <div className="compact-file-row">
                  <button
                    className="compact-file-main"
                    title={source.disk ? source.name + ' · ' + source.disk.path : source.name}
                    onClick={() => {
                      if (canView) {
                        viewFile(source)
                      } else if (legacy) {
                        open(expanded ? undefined : source.id)
                        confirm('')
                      }
                    }}
                  >
                    <FileBadge name={source.name} compact />
                    <span className="compact-file-info">
                      <span className="compact-file-name">{source.name}</span>
                      <small className="compact-file-meta">
                        {source.disk
                          ? formatFileSize(source.disk.size) + ' · ' + folderLabel(source.disk.path)
                          : 'Saved text'}
                      </small>
                    </span>
                    {legacy && (expanded ? <ChevronDown className="compact-caret" /> : <ChevronRight className="compact-caret" />)}
                  </button>
                  <div className="compact-file-actions">
                    {canView && (
                      <button
                        className="icon"
                        aria-label={'View ' + source.name}
                        title="Open in app"
                        disabled={busy}
                        onClick={() => viewFile(source)}
                      >
                        <Eye />
                      </button>
                    )}
                    {confirming ? (
                      <button
                        className="compact-confirm-remove"
                        disabled={busy}
                        onClick={() => {
                          save(sources.filter((s) => s.id !== source.id))
                          select(refs.filter((r) => r.id !== source.id))
                          confirm('')
                          setNotice('')
                        }}
                      >
                        {linked ? 'Remove from app · keep disk files' : 'Confirm removal of local text'}
                      </button>
                    ) : (
                      <button
                        className="icon"
                        aria-label={'Remove ' + source.name}
                        title="Remove from subject"
                        disabled={busy}
                        onClick={() => confirm(source.id)}
                      >
                        <Trash2 />
                      </button>
                    )}
                  </div>
                </div>
                {expanded && (
                  <div className="compact-file-passages">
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
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

export function Sources(props: Props) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal
      title="Course materials"
      className="sources-modal"
      close={() => {
        if (!busy) props.close()
      }}
    >
      <MaterialsBody {...props} onBusy={setBusy} />
    </Modal>
  )
}
