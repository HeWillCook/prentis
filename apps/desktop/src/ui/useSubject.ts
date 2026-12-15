import { useEffect, useRef, useState } from 'react'
import type { DiskFile, StudioPort, Subject, FilingPlan } from '../contracts'

import { migrateBankModules, migrateLearnerBankEntries, registerFiles } from '../app'

export function useSubject(
  initial: { data: Subject; revision: number },
  port: StudioPort,
  saves: Map<string, () => Promise<number | null>>,
) {
  const [boot] = useState(() => migrateBankModules(migrateLearnerBankEntries(initial.data)))
  const [data, render] = useState(boot)
  const [status, setStatus] = useState('Saved locally')
  const [saveError, setSaveError] = useState('')
  const failed = useRef('')
  const state = useRef({
    revision: initial.revision,
    data: boot,
    saved: initial.data,
    writing: undefined as Promise<void> | undefined,
    timer: 0,
  })
  const journal = state.current
  function failureDetail(err: unknown) {
    if (typeof err === 'string') return err
    if (err instanceof Error) return err.message
    return ''
  }
  function markFailed(err: unknown) {
    const detail = failureDetail(err)
    if (detail) failed.current = detail
    if (!failed.current) failed.current = 'Save failed.'
    setSaveError(failed.current)
    setStatus('Not saved')
  }
  function markSaved() {
    failed.current = ''
    setSaveError('')
    setStatus('Saved locally')
  }
  async function drain() {
    while (journal.data !== journal.saved) {
      const next = journal.data
      const revision = await port.save(next, journal.revision)
      if (revision !== journal.revision + 1) throw Error('Save out of sync.')
      journal.revision = revision
      journal.saved = next
    }
  }
  async function flush() {
    window.clearTimeout(journal.timer)
    try {
      while (journal.writing || journal.data !== journal.saved) {
        journal.writing ??= drain().finally(() => {
          journal.writing = undefined
        })
        await journal.writing
      }
      markSaved()
      return journal.revision
    } catch (err) {
      markFailed(err)
      return null
    }
  }
  async function addFiles(files: DiskFile[]) {
    try {
      const revision = await flush()
      if (revision === null) throw Error()
      const next = {
        ...journal.data,
        sources: registerFiles(journal.data.sources, files, () => crypto.randomUUID()),
      }
      journal.writing = port
        .save(next, revision)
        .then((updated) => adoptFiling({ data: next, revision: updated }))
        .finally(() => {
          journal.writing = undefined
        })
      await journal.writing
      if (journal.data === journal.saved) markSaved()
    } catch (err) {
      markFailed(err)
      throw err
    }
  }
  function adoptFiling(row: { data: Subject; revision: number }) {
    if (row.data.id !== journal.data.id || row.revision !== journal.revision + 1) throw Error()
    // Only the source paths belong to this native operation. Never replace
    // newer answers or a follow-up typed while the filesystem was busy.
    const saved = { ...journal.saved, sources: row.data.sources }
    journal.data = journal.data === journal.saved ? saved : { ...journal.data, sources: row.data.sources }
    journal.saved = saved
    journal.revision = row.revision
    render(journal.data)
  }
  async function organize(groups: FilingPlan) {
    const file = port.folder?.organize
    if (!file) return
    try {
      if (journal.writing) await journal.writing
      journal.writing = file(journal.data.id, journal.revision, groups)
        .then(adoptFiling)
        .finally(() => {
          journal.writing = undefined
        })
      await journal.writing
      if (journal.data === journal.saved) markSaved()
    } catch (err) {
      markFailed(err)
      throw err
    }
  }
  function edit(patch: Partial<Subject>) {
    journal.data = { ...journal.data, ...patch }
    render(journal.data)
    // A failed save stays in view while the learner types; only a successful save clears it.
    setStatus(failed.current ? 'Not saved' : 'Saving…')
    window.clearTimeout(journal.timer)
    journal.timer = window.setTimeout(flush, 300)
  }
  useEffect(() => {
    saves.set(initial.data.id, flush)
    // A folded legacy bank migration is written back on the next autosave tick, so it
    // runs once and the next open finds the already-migrated desk.
    if (boot !== initial.data) {
      window.clearTimeout(journal.timer)
      journal.timer = window.setTimeout(flush, 0)
    }
    return () => {
      saves.delete(initial.data.id)
      window.clearTimeout(journal.timer)
    }
  }, [saves, initial.data.id])
  return { data, edit, flush, status, saveError, journal, addFiles, organize }
}
