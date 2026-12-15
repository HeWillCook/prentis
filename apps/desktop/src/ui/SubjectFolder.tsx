import { useEffect, useState } from 'react'
import { FolderOpen, RefreshCw } from 'lucide-react'
import { applyFolderEdits } from '../app'
import {
  importLimits,
  type FolderPort,
  type FolderReport,
  type Reference,
  type StoredMaterial,
  type StudioPort,
  type Subject,
  type DiskFile,
} from '../contracts'
import { Modal } from './StudySetup'
import { MaterialsBody } from './Sources'

type Props = {
  data: Subject
  folder: FolderPort
  root: string | null
  setRoot: (path: string | null) => void
  flush: () => Promise<number | null>
  apply: (data: Subject) => Promise<void>
  addFiles: (files: DiskFile[]) => Promise<void>
  close: () => void
  port?: StudioPort
  materials?: {
    sources: StoredMaterial[]
    refs: Reference[]
    select: (refs: Reference[]) => void
    save: (sources: StoredMaterial[]) => void
    viewFile?: (file: StoredMaterial) => void
  }
}
export function SubjectFolder({ data, folder, root, setRoot, flush, apply, addFiles, close, port, materials }: Props) {
  const [report, show] = useState<FolderReport | null>(null)
  const [skip, exclude] = useState(new Set<string>())
  const [progress, update] = useState('')
  const [notice, notify] = useState('')
  const [errors, fail] = useState<string[]>([])
  const [materialsBusy, setMaterialsBusy] = useState(false)
  const busy = !!progress || materialsBusy
  const syncWarning = folder.warning?.(data.id)
  const files = report?.files ?? []
  const selected = files.filter((f) => !skip.has(f.path))
  const edits = report?.edits ?? []
  function error(reason: unknown) {
    fail((before) => [
      ...before,
      typeof reason === 'string' ? reason : 'Couldn’t sync this folder. Refresh to try again.',
    ])
  }
  async function manage(action: 'link' | 'refresh' | 'reveal') {
    update(action === 'link' ? 'Waiting for a folder…' : 'Checking folder…')
    fail([])
    notify('')
    try {
      if (!(await flush())) throw 'Save this subject before continuing.'
      const result = await folder.manage(data.id, action)
      if (action === 'reveal') return
      setRoot(result?.root ?? null)
      show(result)
      exclude(new Set())
    } catch (e) {
      if (action !== 'reveal') show(null)
      error(e)
      setRoot(await folder.status(data.id).catch(() => root))
    } finally {
      update('')
    }
  }
  useEffect(() => {
    if (root) void manage('refresh')
  }, [])
  async function addSelected() {
    update('Adding files…')
    fail([])
    notify('')
    try {
      const paths = new Set([...data.sources.map((s) => s.disk?.path ?? s.id), ...selected.map((f) => f.path)])
      if (paths.size > importLimits.files) throw 'This subject has reached its file limit.'
      await addFiles(selected)
      notify(selected.length + (selected.length === 1 ? ' file added' : ' files added'))
      exclude(new Set())
      try {
        show(await folder.manage(data.id, 'refresh'))
      } catch {
        show(null)
      }
    } catch (e) {
      error(e)
    } finally {
      update('')
    }
  }
  async function review() {
    update('Checking edits…')
    fail([])
    notify('')
    try {
      const fresh = await folder.manage(data.id, 'refresh')
      if (
        !fresh ||
        fresh.revision !== report?.revision ||
        JSON.stringify(fresh.edits) !== JSON.stringify(edits)
      ) {
        show(fresh)
        throw 'Files changed. Review the latest edits before applying.'
      }
      let next: Subject
      try {
        next = applyFolderEdits(data, edits)
      } catch (e) {
        throw e instanceof Error && e.message.startsWith('Check ')
          ? e.message
          : 'These edits don’t fit the subject. Check the file format and refresh.'
      }
      await apply(next)
    } catch (e) {
      error(e)
    } finally {
      update('')
    }
  }
  return (
    <Modal
      title="Subject folder"
      close={() => {
        if (!busy) close()
      }}
    >
      {syncWarning && (
        <p role="alert">
          Check sync: {syncWarning}
        </p>
      )}
      {!root ? (
        <>
          <p>Choose a folder for {data.name}. Your course files can stay where they are.</p>
          <small>
            Prentis creates a Prentis subfolder with your lessons, path, activities, materials and private
            drafts. Anyone with access to the folder can read them. Choose a private location.
          </small>
          <p>Your teacher can read the files you add whenever you send a message.</p>
          <button className="primary" disabled={busy} onClick={() => manage('link')}>
            <FolderOpen /> Choose folder
          </button>
        </>
      ) : (
        <>
          <p className="folder-location">{root}</p>
          <div className="study-line">
            <button disabled={busy} onClick={() => manage('reveal')}>
              <FolderOpen /> Open in Finder
            </button>
            <button disabled={busy} onClick={() => manage('refresh')}>
              <RefreshCw /> Refresh
            </button>
          </div>
          <p>
            Refresh to find new documents and edits. When you send a message, your teacher can consult the files
            you add. Google may retain and review shared content.
          </p>
          {report?.warnings.map((w) => (
            <p key={w} role="alert">
              {w}
            </p>
          ))}
          {edits.length > 0 && (
            <section className="folder-section">
              <strong>Review changes</strong>
              <small>Open each file to check it. Applying updates the subject and keeps your draft.</small>
              <div className="folder-list">
                {edits.map((e) => (
                  <details key={e.path}>
                    <summary>{e.path}</summary>
                    <pre>{e.body}</pre>
                  </details>
                ))}
              </div>
              <button disabled={busy} onClick={review}>
                Apply edits
              </button>
            </section>
          )}
          {!!files.length && (
            <section className="folder-section">
              <strong>New or changed documents</strong>
              <small>Add files in place. Updated files get fresh teacher notes.</small>
              <button
                disabled={busy}
                onClick={() => exclude(new Set(skip.size ? [] : files.map((f) => f.path)))}
              >
                {skip.size ? 'Select all' : 'Clear selection'}
              </button>
              <div className="folder-list">
                {files.map((file) => (
                  <label key={file.path}>
                    <input
                      type="checkbox"
                      checked={!skip.has(file.path)}
                      disabled={busy}
                      onChange={(e) => {
                        const next = new Set(skip)
                        if (e.target.checked) next.delete(file.path)
                        else next.add(file.path)
                        exclude(next)
                      }}
                    />{' '}
                    {file.path}
                  </label>
                ))}
              </div>
              <button className="primary" disabled={busy || !selected.length} onClick={addSelected}>
                Add {selected.length} {selected.length === 1 ? 'file' : 'files'}
              </button>
            </section>
          )}
          {report && !report.warnings.length && !edits.length && !files.length && !busy && (
            <p>
              Up to date · {data.sources.length} {data.sources.length === 1 ? 'file' : 'files'}
            </p>
          )}
        </>
      )}
      {progress && (
        <div className="study-line">
          <span role="status">{progress}</span>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {!!errors.length && (
        <ul role="alert">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      {port && materials && (
        <section className="folder-section">
          <strong>Course materials</strong>
          <small>Add files to this subject, or remove ones you no longer need. Originals stay in Prentis/Uploads.</small>
          <MaterialsBody
            embedded
            subjectId={data.id}
            linked={!!root || data.sources.some((source) => source.disk)}
            chooseFolder={async () => {}}
            port={port}
            sources={materials.sources}
            refs={materials.refs}
            addFiles={addFiles}
            save={materials.save}
            select={materials.select}
            viewFile={materials.viewFile}
            close={close}
            onBusy={setMaterialsBusy}
          />
        </section>
      )}
      {root && (
        <>
          <p>
            <small>
              Move or copy the entire folder to take this subject with you. Use Open folder on the home screen
              to resume. See Prentis/README.md for editing lessons and activities.
            </small>
          </p>
          <div className="study-line">
            <button disabled={busy} onClick={close}>
              Done
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
