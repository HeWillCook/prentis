type SubjectSnapshot = {
  goal: string
  evidence: { attemptId: string; artifact: string; gap: boolean; competencyId: string }[]
  openQuestions: string[]
}

export function threadContext(subject: SubjectSnapshot, competencyId: string) {
  const recent = subject.evidence.filter(record => record.competencyId === competencyId).slice(-4)
  return {
    goal: subject.goal,
    attempts: recent.map(record => record.attemptId),
    artifacts: [...new Set(recent.map(record => record.artifact))],
    gaps: recent.at(-1)?.gap ? ['signal-without-listeners'] : [],
    openQuestions: subject.openQuestions.slice(-3),
    next: recent.some(record => record.artifact === 'first-trace') ? 'photo-export' : 'first-trace',
  }
}
