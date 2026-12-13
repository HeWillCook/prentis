import { expect, test, vi } from 'vitest'
import { newSubject, registerFiles } from '../src/app'
import { subject } from '../src/contracts'
import { copyOriginal } from '../src/ui/courseImport'

const disk = { path: 'Prentis/Uploads/Book.pdf', size: 700_000_000, stamp: 'a' }

test('even a large unreadable PDF is a file reference without extracted data', () => {
  const data = newSubject('s', 'Math')
  data.sources = registerFiles(data.sources, [disk], () => 'one')
  expect(subject.parse(data).sources).toEqual([{ id: 'one', name: 'Book.pdf', disk }])
  expect(subject.safeParse({ ...data, sources: [{ ...data.sources[0], pages: [] }] }).success).toBe(false)
})
test('copying does not decode documents, use a PDF worker or send a teacher turn', async () => {
  const bytes = Uint8Array.from([0, 255, 16, 1]).buffer
  const file = {
    name: 'Unreadable.pdf',
    size: 4,
    text: vi.fn(),
    arrayBuffer: vi.fn(),
    slice: () => ({ arrayBuffer: async () => bytes }),
  }
  const folder = { stage: vi.fn(), copy: vi.fn(async () => disk) }
  expect(
    await copyOriginal(folder, 's', file as unknown as File, new AbortController().signal, vi.fn()),
  ).toEqual(disk)
  expect(folder.stage).toHaveBeenCalledWith(0, bytes)
  expect(folder.copy).toHaveBeenCalledWith('s', file.name, 4)
  expect(file.text).not.toHaveBeenCalled()
  expect(file.arrayBuffer).not.toHaveBeenCalled()
})
test('cancelling a large copy stops before publishing a partial file', async () => {
  const task = new AbortController()
  const file = {
    name: 'Book.pdf',
    size: 700_000_000,
    slice: () => ({ arrayBuffer: async () => new ArrayBuffer(4_194_304) }),
  }
  const folder = { stage: vi.fn(async () => task.abort()), copy: vi.fn() }
  await expect(copyOriginal(folder, 's', file as File, task.signal, vi.fn())).rejects.toThrow()
  expect(folder.stage).toHaveBeenCalledOnce()
  expect(folder.copy).not.toHaveBeenCalled()
})
test('replacing a source invalidates the old teacher note and preserves other folders', () => {
  const original = registerFiles(
    [],
    [disk, { ...disk, path: 'Elsewhere/Book.pdf' }],
    vi.fn().mockReturnValueOnce('a').mockReturnValueOnce('b'),
  )
  const next = registerFiles(original, [{ ...disk, stamp: 'new' }], () => 'c')
  expect(next.map((s) => s.id)).toEqual(['b', 'c'])
  expect(registerFiles(next, [next[1]!.disk!], () => 'new')).toEqual(next)
})
test('a large legacy library and late-page citations are accepted by the subject schema', () => {
  const data = newSubject('s', 'Course')
  const sources = Array.from({ length: 350 }, (_, i) => ({
    id: 'doc-' + i,
    name: 'Notes ' + i,
    count: 32000,
    gaps: 0,
  }))
  data.threads[0]!.entries[0]!.refs = [{ id: 'doc-349', page: 31999 }]
  expect(subject.parse({ ...data, sources }).sources).toHaveLength(350)
})
