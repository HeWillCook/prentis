import { Channel, invoke } from '@tauri-apps/api/core'
import { snapshot, type StudyStore } from '../contracts'

const staged = new Map<string, string>()
export const studyStore: StudyStore = {
  async load() {
    return snapshot.parse(await invoke('load_study'))
  },
  stagePdf(id, encoded) { staged.set(id, encoded) },
  async readPdf(id) {
    return staged.get(id) ?? invoke<string>('load_pdf', { id })
  },
  async saveDraft(draft, revision) {
    const ids = draft.artifacts?.map(item => item.id).filter(id => staged.has(id)) ?? []
    const pdfs = Object.fromEntries(ids.map(id => [id, staged.get(id)]))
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
