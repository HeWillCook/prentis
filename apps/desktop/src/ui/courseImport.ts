import type { FolderPort } from '../contracts'

// Keep binary IPC bounded regardless of document size or format.
export async function copyOriginal(
  folder: Pick<FolderPort, 'stage' | 'copy'>,
  id: string,
  file: File,
  signal: AbortSignal,
  progress: (percent: number) => void,
) {
  if (!file.size) throw Error('The file is empty.')
  const chunk = 4_194_304
  for (let offset = 0; offset < file.size; offset += chunk) {
    signal.throwIfAborted()
    progress(Math.floor((offset / file.size) * 100))
    const bytes = await file.slice(offset, offset + chunk).arrayBuffer()
    signal.throwIfAborted()
    await folder.stage(offset, bytes)
  }
  signal.throwIfAborted()
  return folder.copy(id, file.name, file.size)
}
