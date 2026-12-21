import { useState } from 'react'
import { laneModels, parseConnected, parseTeacherChoice, type TeacherChoice } from '../app'
import type { Harness } from '../contracts'

const read = (key: string) => {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}
const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // The choice still holds for this session when storage is blocked.
  }
}

/** The learner's teacher, each feature's model and which plans last checked ready (ADR 15). */
export function useTeacherChoice() {
  const [choice, setChoice] = useState<TeacherChoice>(() =>
    parseTeacherChoice(
      read('prentis.teacher'),
      read('prentis.teacherModel') ?? read('manywise.teacherModel') ?? read('learn.teacherModel'),
    ),
  )
  const [connected, setConnected] = useState<Harness[]>(() => parseConnected(read('prentis.teacherConnected')))
  function change(next: TeacherChoice) {
    setChoice(next)
    write('prentis.teacher', JSON.stringify(next))
  }
  function markConnected(harness: Harness, ready: boolean) {
    setConnected((before) => {
      const next = ready ? [...new Set([...before, harness])] : before.filter((id) => id !== harness)
      write('prentis.teacherConnected', JSON.stringify(next))
      return next
    })
  }
  return { choice, change, lanes: laneModels(choice), connected, markConnected }
}
