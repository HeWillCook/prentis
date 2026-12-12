import type { Kind, TopicId } from '../app'
import type { ActivityId, Artifact, Draft, StudyStore } from '../contracts'

export type Creation = {
  activity: ActivityId
  kind?: Kind
  prefill?: { title: string; body: string }
  upload?: boolean
  chooseTopic?: boolean
  onAdded?(): void
}
export type LibraryActions = { save(item: Artifact, pdf?: string): void; store?: StudyStore; create(request: Creation): void }

export const dateLabel = (time: number) => new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
export type CoursePage = { from: 'progress' | 'index' | 'artifacts'; topic?: TopicId }
export type CourseProps = {
  draft: Draft
  edit(change: Partial<Omit<Draft, 'lesson'>>): void
  go(view: 'wake' | 'export' | 'progress' | 'index' | 'artifacts', page?: CoursePage): void
  library?: LibraryActions
  page?: CoursePage
}
