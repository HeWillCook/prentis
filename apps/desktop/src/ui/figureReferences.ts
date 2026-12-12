export const figureParts = ['queue', 'wait-list', 'signal', 'worker'] as const
export type FigurePart = typeof figureParts[number]
export const parts = {
  queue: { letter: 'A', name: 'Queue' },
  'wait-list': { letter: 'B', name: 'Wait list' },
  signal: { letter: 'C', name: 'Signal' },
  worker: { letter: 'D', name: 'Worker' },
}

export function partLabel(part: FigurePart) {
  return parts[part].letter + ' · ' + parts[part].name
}

export function formatQuestion(text: string, part?: FigurePart): string {
  return part ? parts[part].name + ' · ' + text : text
}

export function partForQuestion(text: string): FigurePart | undefined {
  if (text === 'What is a wait list?') return 'wait-list'
  return figureParts.find(part => text.startsWith(formatQuestion('', part)))
}
