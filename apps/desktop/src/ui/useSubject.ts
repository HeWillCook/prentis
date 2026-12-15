import { useEffect, useRef, useState } from 'react'
import type { DiskFile, StudioPort, Subject, FilingPlan } from '../contracts'

import { migrateBankModules, migrateLearnerBankEntries, registerFiles } from '../app'

type PendingOp =
  | { kind: 'addFiles'; files: DiskFile[] }
  | { kind: 'organize'; groups: FilingPlan }

export function useSubject(
  initial: { data: Subject; revision: number },
  port: StudioPort,
  saves: Map<string, () => Promise<number | null>>,
) {
  const [boot] = useState(() => migrateBankModules(migrateLearnerBankEntries(initial.data)))
  const [data, render] = useState(boot)
  const [status, setStatus] = useState('Saved locally')
  const [saveError, setSaveError] = useState('')
  const state = useRef({
    revision: initial.revision,
    data: boot,
    saved: initial.data,
    ops: [] as PendingOp[],
    // One worker drains every write, one at a time. A failure stops it with the failed
    // operation and pending data still here, so the next flush or Retry performs it.
    running: undefined as Promise<boolean> | undefined,
    error: undefined as unknown,
    timer: 0,
  })
  const journal = state.current
  function failureDetail(err: unknown) {
    if (typeof err === 'string') return err
    if (err instanceof Error) return err.message
    return ''
  }
  function markFailed(err: unknown) {
    // Always replace the detail: an empty newer failure must not show an older message.
    const detail = failureDetail(err) || 'Save failed.'
    journal.error = err instanceof Error ? err : typeof err === 'string' && err ? err : Error(detail)
    setSaveError(detail)
    setStatus('Not saved')
  }
  function markSaved() {
    journal.error = undefined
    setSaveError('')
    setStatus('Saved locally')
  }
  function adoptFiling(row: { data: Subject; revision: number }) {
    if (row.data.id !== journal.data.id || row.revision !== journal.revision + 1) throw Error()
    // Only the source paths belong to this native operation. Never replace newer answers
    // or a follow-up typed while the filesystem was busy.
    const saved = { ...journal.saved, sources: row.data.sources }
    journal.data = journal.data === journal.saved ? saved : { ...journal.data, sources: row.data.sources }
    journal.saved = saved
    journal.revision = row.revision
    render(journal.data)
  }
  async function drain() {
    while (true) {
      const op = journal.ops[0]
      if (op?.kind === 'organize') {
        const file = port.folder?.organize
        if (file) await runOrganize(file, op.groups)
        journal.ops.shift()
        continue
      }
      if (op?.kind === 'addFiles') {
        journal.ops.shift()
        const sources = registerFiles(journal.data.sources, op.files, () => crypto.randomUUID())
        journal.data = { ...journal.data, sources }
        render(journal.data)
        setStatus(journal.error === undefined ? 'Saving…' : 'Not saved')
        continue
      }
      if (journal.data !== journal.saved) {
        const next = journal.data
        const revision = await port.save(next, journal.revision)
        if (revision !== journal.revision + 1) throw Error('Save out of sync.')
        journal.revision = revision
        journal.saved = next
        continue
      }
      return
    }
  }
  async function runOrganize(file: NonNullable<StudioPort['folder']>['organize'], groups: FilingPlan) {
    if (!file) return
    const row = await file(journal.data.id, journal.revision, groups)
    adoptFiling(row)
  }
  function run(): Promise<boolean> {
    window.clearTimeout(journal.timer)
    if (!journal.running) {
      journal.running = (async () => {
        try {
          await drain()
          markSaved()
          return true
        } catch (err) {
          markFailed(err)
          return false
        } finally {
          journal.running = undefined
        }
      })()
    }
    return journal.running
  }
  async function flush() {
    const saved = await run()
    return saved ? journal.revision : null
  }
  async function addFiles(files: DiskFile[]) {
    journal.ops.push({ kind: 'addFiles', files })
    const saved = await run()
    if (!saved) throw journal.error ?? Error('Save failed.')
  }
  function edit(patch: Partial<Subject>) {
    journal.data = { ...journal.data, ...patch }
    render(journal.data)
    // A failed save stays in view while the learner types; only a successful save clears it.
    setStatus(journal.error === undefined ? 'Saving…' : 'Not saved')
    window.clearTimeout(journal.timer)
    journal.timer = window.setTimeout(() => void flush(), 300)
  }
  async function organize(groups: FilingPlan) {
    if (!port.folder?.organize) return
    journal.ops.push({ kind: 'organize', groups })
    const saved = await run()
    if (!saved) throw journal.error ?? Error('Save failed.')
  }
  useEffect(() => {
    saves.set(initial.data.id, flush)
    // A folded legacy bank migration is written back on the next autosave tick, so it
    // runs once and the next open finds the already-migrated desk.
    if (boot !== initial.data) {
      window.clearTimeout(journal.timer)
      journal.timer = window.setTimeout(() => void flush(), 0)
    }
    return () => {
      saves.delete(initial.data.id)
      window.clearTimeout(journal.timer)
    }
  }, [saves, initial.data.id])
  return { data, edit, flush, status, saveError, journal, addFiles, organize }
}
