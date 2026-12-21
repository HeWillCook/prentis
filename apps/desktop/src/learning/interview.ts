import type { InterviewRound, RoundPhase } from '../contracts'

export const interviewStages = [
  { id: 'intro', label: 'Introduction', minutes: 3 },
  { id: 'coding', label: 'Live coding', minutes: 35 },
  { id: 'behavioral', label: 'Behavioral and project follow-ups', minutes: 15 },
  { id: 'questions', label: 'Candidate questions', minutes: 5 },
  { id: 'scoring', label: 'Scoring', minutes: 2 },
] as const

export function interviewTiming(round: InterviewRound, now: number): { phase: RoundPhase; deadline: number } {
  let deadline = round.stageAt
  if (!round.abandoned && !round.scored) {
    const start = interviewStages.findIndex(({ id }) => id === round.stage)
    if (start >= 0) {
      for (const stage of interviewStages.slice(start)) {
        deadline += stage.minutes * 60_000
        if (now < deadline) return { phase: stage.id, deadline }
      }
    }
  }
  return { phase: 'finished', deadline }
}

export const interviewRubric = [
  { label: 'Runnable unaided code', field: 'code', retry: 'Start from a blank editor and trace the first failing path.' },
  { label: 'A normal and a boundary test', field: 'tests', retry: 'Trace one normal input and one boundary input, with expected results.' },
  { label: 'Correct time and space costs', field: 'costs', retry: 'Explain the work and extra storage in terms of the input size.' },
  { label: 'Concrete personal action with evidence', field: 'behavioral', retry: 'Retell the story with a specific decision you made and evidence of its result.' },
] as const
