import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { snapshotLesson, type LessonState, type Practice } from '../app'
import type { Draft } from '../contracts'

export function useJournal(practice: Practice | undefined, lesson: LessonState, details: Omit<Draft, 'lesson'>) {
  const [status, setStatus] = useState<'Saving…' | 'Saved locally' | 'Not saved'>('Saving…')
  const [closeFailed, setCloseFailed] = useState(false)
  const timer = useRef<number>(undefined)
  const initial = useRef(true)
  const flush = useCallback(async () => {
    if (!practice) return true
    window.clearTimeout(timer.current)
    try {
      await practice.journal.flush()
      setStatus('Saved locally')
      setCloseFailed(false)
      return true
    } catch {
      setStatus('Not saved')
      return false
    }
  }, [practice])

  useLayoutEffect(() => {
    if (!practice) return
    if (initial.current) {
      initial.current = false
      setStatus('Saved locally')
      return
    }
    practice.journal.stage({ ...details, lesson: snapshotLesson(lesson) })
    setStatus(previous => previous === 'Not saved' ? previous : 'Saving…')
    timer.current = window.setTimeout(flush, 250)
    return () => window.clearTimeout(timer.current)
  }, [practice, details, lesson, flush])

  useEffect(() => {
    if (!practice) return
    async function close() {
      if (await flush()) await practice?.store.finishClose()
      else setCloseFailed(true)
    }
    practice.store.watchClose(() => void close().catch(() => setCloseFailed(true)))
      .catch(() => setCloseFailed(true))
  }, [practice, flush])

  return { status, flush, closeFailed }
}
