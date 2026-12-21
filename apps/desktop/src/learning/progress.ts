const recallDelay = 86_400_000

export type Evidence = {
  attemptId: string
  task: string
  skill: 'predict' | 'defend'
  at: number
  day: number
  correct: boolean
  reasoning: 'sound' | 'gap' | 'unclear'
  assisted: boolean
  revealed: boolean
}

export function deriveProgress(records: Evidence[], now: number) {
  const exposed = new Set<string>()
  const supported: Evidence[] = []
  const independent: Evidence[] = []
  let transfer = false
  let retention = false
  let freshCheck = false
  let latest: Evidence | undefined
  for (const record of records.filter(item => item.at <= now).sort((left, right) => left.at - right.at)) {
    latest = record
    if (record.revealed) exposed.add(record.task)
    if (!record.correct || record.reasoning !== 'sound') {
      freshCheck = true
      continue
    }
    if (!record.assisted && !exposed.has(record.task)) {
      transfer ||= supported.some(prior => prior.task !== record.task && prior.skill !== record.skill)
      retention ||= independent.some(prior => prior.task !== record.task && prior.day !== record.day
        && record.at - prior.at >= recallDelay)
      independent.push(record)
      freshCheck = false
    }
    supported.push(record)
  }
  const level: 'independent' | 'with help' | 'not checked' =
    independent.length ? 'independent' : supported.length ? 'with help' : 'not checked'
  const support = (independent.length ? independent : supported).map(record => record.attemptId)
  const recallAfter = independent[0] && independent[0].at + recallDelay
  return { level, support, transfer, retention, freshCheck, latest, recallAfter }
}
export type Progress = ReturnType<typeof deriveProgress>

// What the evidence says about a path step, in the words the learner sees. Derived here so
// the ranking (Today) and the surviving path view share one vocabulary rather than two.
export type PathLevel = 'not checked' | 'with help' | 'reviewed' | 'independent' | 'parked' | 'retained'
