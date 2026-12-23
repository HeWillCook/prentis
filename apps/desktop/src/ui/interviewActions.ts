import type { ReviewItem } from '../app'
import type { Share, Subject } from '../contracts'

export type InterviewSend = (
  lane: NonNullable<Share['interview']>, focus: { scope: string }, signal: AbortSignal,
  onText?: (soFar: string) => void,
) => Promise<string>

export type InterviewEdit = (change: (live: Subject) => Subject | undefined) => boolean
export type InterviewRetryRef = Extract<ReviewItem['ref'], { kind: 'interview' }>
