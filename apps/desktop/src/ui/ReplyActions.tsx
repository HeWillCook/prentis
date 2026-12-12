import { Bookmark, SquareStack } from 'lucide-react'
import { studyExamples } from '../app'
import type { ActivityId } from '../contracts'
import type { LibraryActions } from './courseNavigation'

export function ReplyActions({ question, body, activity, create }: {
  question?: string
  body: string
  activity: ActivityId
  create: LibraryActions['create']
}) {
  const prefill = { title: question || studyExamples[activity].title, body }
  return <div className="reply-actions">
    <button title="Save reply" aria-label="Save reply" onClick={() => create({ activity, kind: 'note', prefill })}>
      <Bookmark />
    </button>
    {question && <button title="Make flashcard" aria-label="Make flashcard"
      onClick={() => create({ activity, kind: 'flashcard', prefill })}><SquareStack /></button>}
  </div>
}
