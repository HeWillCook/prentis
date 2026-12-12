import { z } from 'zod'
import {
  activity,
  blankWork,
  proposal,
  subject,
  type DiskFile,
  type FolderEdit,
  type Subject,
} from '../contracts'
import { guidance, mainThread } from './guidance'

const lesson = z.strictObject({
  text: z.string().min(1).max(16000),
  tool: activity.optional(),
  plan: proposal.optional(),
})
const pathData = z.strictObject({
  goal: subject.shape.goal,
  deadline: subject.shape.deadline,
  topics: subject.shape.topics.optional(),
  journey: subject.shape.journey.nullable(),
})

// Work on a validated deep copy. A malformed edit must never partially update a subject.
export function applyFolderEdits(data: Subject, edits: FolderEdit[]): Subject {
  const next = subject.parse(data)
  for (const { path, body, key } of edits) {
    try {
      if (path === 'Path.json') {
        const change = pathData.parse(JSON.parse(body))
        const model = change.journey
        const before = next.journey
        if (model && before) {
          if (
            change.topics ||
            model.accepted !== before.accepted ||
            JSON.stringify(model.archived) !== JSON.stringify(before.archived) ||
            before.steps.some((s) => !model.steps.some((t) => s.id === t.id)) ||
            model.steps.some((s) => before.archived.some((a) => a.id === s.id))
          )
            throw Error()
          next.journey = model
          next.topics = model.steps.map((s) => s.topic)
        } else if (model || before) throw Error()
        else if (change.topics) next.topics = change.topics
        else throw Error()
        next.goal = change.goal
        next.deadline = change.deadline
        continue
      }
      if (/^Inbox\/[^./\\][^/\\]*\.json$/.test(path)) {
        const incoming = lesson.parse(JSON.parse(body))
        if (!incoming.text.trim() || incoming.tool?.kind === 'path' || (incoming.plan && !incoming.tool))
          throw Error()
        const thread = mainThread(next)
        if (key && thread.entries.some((e) => e.folderKey === key)) continue
        if (incoming.tool && !incoming.plan) {
          thread.current = thread.entries.length
          delete thread.activeHelp
        }
        thread.entries.push({
          ...incoming,
          origin: 'folder',
          question: '',
          work: blankWork,
          refs: [],
          folderKey: key,
          topicId: guidance(next).next?.id,
        })
        continue
      }
      const match = /^(Lessons|Artifacts)\/(\d+)-(\d+)\.(md|json)$/.exec(path)
      if (!match) throw Error()
      const thread = next.threads[Number(match[2])]
      const item = thread?.entries[Number(match[3])]
      if (!item || !thread) throw Error()
      if (match[1] === 'Lessons' && match[4] === 'md' && body.trim() && body.length <= 16000) item.text = body
      else if (match[1] === 'Artifacts' && match[4] === 'json' && item.tool) {
        const tool = activity.parse(JSON.parse(body))
        if (
          JSON.stringify({ ...item.tool, title: '' }) !== JSON.stringify({ ...tool, title: '' }) &&
          JSON.stringify(item.work) !== JSON.stringify(blankWork)
        ) {
          thread.entries.push({
            text: 'Previous activity',
            origin: 'local',
            question: '',
            tool: item.tool,
            work: item.work,
            refs: item.refs,
            topicId: item.topicId,
          })
          item.work = blankWork
        }
        if (thread.current === Number(match[3])) delete thread.activeHelp
        item.tool = tool
      } else throw Error()
      item.origin = 'folder'
      delete item.model
    } catch {
      throw Error('Check ' + path + ' and refresh. No edits applied.')
    }
  }
  return subject.parse(next)
}

// A changed file gets a new identity. Existing citations and teacher
// notes must never silently refer to the replacement.
export function registerFiles(current: Subject['sources'], files: DiskFile[], newId: () => string) {
  const incoming = new Map(files.map((file) => [file.path, file]))
  const keep = current.filter(({ disk }) => {
    if (!disk) return true
    const replacement = incoming.get(disk.path)
    if (!replacement) return true
    if (replacement.stamp !== disk.stamp || replacement.size !== disk.size) return false
    incoming.delete(disk.path)
    return true
  })
  return [
    ...keep,
    ...Array.from(incoming.values(), (disk) => ({ disk, id: newId(), name: disk.path.split('/').at(-1)! })),
  ]
}
