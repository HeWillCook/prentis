import { Channel, invoke } from '@tauri-apps/api/core'
import { snapshot, type StudyStore } from '../contracts'

const staged = new Map<string, string>()
export const studyStore: StudyStore = {
  async load() {
    return snapshot.parse(await invoke('load_study'))
  },
  stagePdf(id, encoded) {
    staged.set(id, encoded)
  },
  async readPdf(id) {
    return staged.get(id) ?? invoke<string>('load_pdf', { id })
  },
  async saveDraft(draft, revision) {
    const ids = draft.artifacts?.map((item) => item.id).filter((id) => staged.has(id)) ?? []
    const pdfs = Object.fromEntries(ids.map((id) => [id, staged.get(id)]))
    const next = await invoke<number>('save_study', { draft, revision, pdfs })
    for (const id of ids) staged.delete(id)
    return next
  },
  watchClose(onClose) {
    const channel = new Channel<void>()
    channel.onmessage = onClose
    return invoke('watch_study', { channel })
  },
  finishClose: () => invoke('finish_study'),
}

import { diskFile, folderReport, learnerProfile, parseSubjectForLoad, subject, reference, locatedPassage, type StudioPort } from '../contracts'
const unavailable = new Map<string, number>()
const folderWarnings = new Map<string, string>()
// A sitting that failed strict validation stays here until the learner writes a new valid one,
// so an unrelated autosave never silently deletes a corrupt or future-version sitting on disk.
const quarantinedSittings = new Map<string, unknown>()
function rememberQuarantinedSitting(id: string, sitting: unknown) {
  if (sitting !== undefined) quarantinedSittings.set(id, sitting)
  else quarantinedSittings.delete(id)
}
function projectRow(row: { data: unknown; revision: number } | null) {
  if (!row) return null
  const loaded = parseSubjectForLoad(row.data)
  rememberQuarantinedSitting(loaded.data.id, loaded.quarantined?.sitting)
  return { data: loaded.data, revision: row.revision }
}
// A cancelled native turn must release its ticket and child before a replacement starts.
let inFlight: Promise<string> | undefined
let stopping = Promise.resolve()
async function track(request: Promise<string>) {
  inFlight = request
  try {
    return await request
  } finally {
    if (inFlight === request) inFlight = undefined
  }
}
export const studioPort: StudioPort = {
  folder: {
    async create(data) {
      return projectRow(
        await invoke('subject_folder', { id: data.id, action: 'create', data: subject.parse(data) }),
      )
    },
    async open() {
      const candidate = await invoke('subject_folder', { id: '', action: 'open' })
      if (candidate === null) return null
      parseSubjectForLoad(candidate)
      return projectRow(await invoke('subject_folder', { id: '', action: 'adopt' }))
    },
    async organize(id, revision, groups) {
      const row = await invoke<{ data: unknown; revision: number }>('organize_uploads', {
        id,
        revision,
        groups,
      })
      return projectRow(row)!
    },
    status: (id) => invoke('subject_folder', { id, action: 'status' }),
    async manage(id, action) {
      const report = folderReport.nullable().parse(await invoke('subject_folder', { id, action }))
      if (report && !report.warnings.length) folderWarnings.delete(id)
      return report
    },
    async stage(offset, bytes) {
      // Offload base64 encoding from the JS thread to WebKit's native FileReader.
      const encoded = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : ''
          const comma = result.indexOf(',')
          if (comma < 0) reject(Error('Encoding failed'))
          else resolve(result.slice(comma + 1))
        }
        reader.onerror = () => reject(reader.error ?? Error('Encoding failed'))
        reader.readAsDataURL(new Blob([bytes]))
      })
      await invoke('stage_original', { offset, encoded })
    },
    async copy(id, name, size) {
      return diskFile.parse(await invoke('save_original', { id, name, size }))
    },
    async readFile(id, path) {
      const res = await invoke<{ data: string; size: number }>('read_subject_file', { id, path })
      return { data: String(res.data), size: Number(res.size) }
    },
    unavailable: (id) => unavailable.get(id) ?? 0,
    warning: (id) => folderWarnings.get(id),
  },
  list: () => invoke('list_subjects'),
  loadProfile: async () => learnerProfile.parse(await invoke('load_profile')),
  async saveProfile(profile) {
    await invoke('save_profile', { profile: learnerProfile.parse(profile) })
  },
  async load(id) {
    const row = await invoke<{ data: unknown; revision: number }>('load_subject', { id })
    const loaded = parseSubjectForLoad(row.data)
    rememberQuarantinedSitting(id, loaded.quarantined?.sitting)
    return { data: loaded.data, revision: row.revision }
  },
  async save(data, revision) {
    const snapshot = subject.parse(data)
    const keepQuarantinedSitting = snapshot.sitting === undefined && quarantinedSittings.has(data.id)
    const payload = keepQuarantinedSitting
      ? { ...snapshot, sitting: quarantinedSittings.get(data.id) }
      : snapshot
    const saved = await invoke<{ revision: number; warning: string | null }>('save_subject', {
      data: payload,
      revision,
    })
    if (snapshot.sitting !== undefined) quarantinedSittings.delete(data.id)
    if (saved.warning) folderWarnings.set(data.id, saved.warning)
    else folderWarnings.delete(data.id)
    return saved.revision
  },
  async findMaterials(id, query) {
    return reference.array().parse(await invoke('browse_materials', { request: { id, query } }))
  },
  async readMaterial(id, source, from, query) {
    return locatedPassage
      .array()
      .max(41)
      .parse(await invoke('browse_materials', { request: { id, source, from, query } }))
  },
  setup: (install, action) => invoke('setup_harness', { install, action }),
  async preview(share) {
    await stopping
    const approved = await track(invoke<string>('preview_lesson', { share }))
    const count = JSON.parse(approved).library?.unavailable
    unavailable.set(share.id, Number.isSafeInteger(count) ? count : 0)
    return approved
  },
  teach: (share, approved, onStatus) => {
    const progress = new Channel<string>()
    progress.onmessage = (stage) => onStatus?.(stage)
    return track(invoke<string>('teach_lesson', { share, approved, progress }))
  },
  previewChat: (share) => invoke<string>('preview_chat', { share }),
  previewExam: (share) => track(invoke<string>('preview_exam', { share })),
  readExam: (share, approved) => track(invoke<string>('read_exam', { share, approved })),
  exportSubject: (folder, files) => invoke<string | null>('export_subject', { folder, files }),
  cancelChat: () => invoke<void>('cancel_chat'),
  chat(share, approved, onText) {
    const text = new Channel<string>()
    let soFar = ''
    text.onmessage = (delta) => {
      soFar += delta
      onText?.(soFar)
    }
    return invoke<string>('teach_chat', { share, approved, text })
  },
  cancel() {
    const request = inFlight
    const cancelled = Promise.all([stopping, invoke<void>('cancel_lesson'), request?.catch(() => {})]).then(
      () => {},
    )
    stopping = cancelled.catch(() => {})
    return cancelled
  },
}
