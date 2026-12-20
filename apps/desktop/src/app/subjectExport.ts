import type { BankEntry, MissCause, Subject } from '../contracts'
import { examDate, sittingAllows, slipWordings } from '../learning'
import { guidance } from './guidance'
import { pathLevels } from './memory'
import { notesExport } from './readerClips'
import { sittingMissReview } from './sitting'
import { slipLedgerOf } from './slips'

// A whole subject as a folder of plain Markdown with LaTeX math (ADR 0014: export to the tool
// that does the job). The learner's own notes folder is where the bank, a plan and
// per-topic notes live, so each file is one of those. Everything here is built locally from
// what the subject already keeps: kept bank entries only (a suggestion is untrusted), the
// learner's notes, the path, and misses with what to change. The host writes only these
// names, into a folder the learner picks, and only when they press Export.

export const exportFileNames = ['README.md', 'Bank.md', 'Notes.md', 'Plan.md', 'Misses.md', 'Practice exams.md'] as const
export type ExportFileName = (typeof exportFileNames)[number]
export type ExportFile = { name: ExportFileName; text: string }
export type SubjectExport = { folder: string; files: ExportFile[]; reason?: string }

const refusal = 'A subject cannot be exported during a sitting. Finish or abandon the sitting first.'

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()
const link = (name: string) => `[${name.replace(/\.md$/, '')}](${encodeURI(name)})`

/** A folder name safe on every desktop file system, from the subject's untrusted name. */
export function exportFolderName(name: string): string {
  const clean = name
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f-\u009f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+/, '')
  // Cut by code point so an emoji is never split into a broken half.
  const base = [...clean].slice(0, 60).join('').trim()
  return `${base || 'Subject'} (Prentis)`
}

function topicTitle(data: Subject, topicId: string | undefined): string | undefined {
  if (!topicId) return undefined
  return data.journey?.steps.find((step) => step.id === topicId)?.topic ?? data.journey?.archived.find((a) => a.id === topicId)?.name ?? topicId
}

function mathBlock(entry: BankEntry): string {
  const body = entry.body.trim()
  if ((entry.kind === 'formula' || entry.kind === 'constant') && !body.includes('$') && !body.includes('\n')) {
    return `$$\n${body}\n$$`
  }
  return body
}

function bankFile(data: Subject): { text: string; count: number } {
  const kept = (data.bank ?? []).filter((entry) => entry.status === 'confirmed')
  if (!kept.length) return { text: '', count: 0 }
  const groups = new Map<string, BankEntry[]>()
  for (const entry of kept) {
    const topic = entry.topic?.trim() || 'Other'
    groups.set(topic, [...(groups.get(topic) ?? []), entry])
  }
  const topics = [...groups.keys()].sort((a, b) => (a === 'Other' ? 1 : 0) - (b === 'Other' ? 1 : 0) || a.localeCompare(b))
  const parts = [`# Bank · ${oneLine(data.name)}`, '', 'Kept bank entries, pinned first. Suggestions you have not kept are left out.']
  for (const topic of topics) {
    parts.push('', `## ${oneLine(topic)}`)
    const entries = groups.get(topic)!.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || a.title.localeCompare(b.title))
    for (const entry of entries) {
      parts.push('', `### ${oneLine(entry.title)}`, '', mathBlock(entry))
      const lines: string[] = []
      if (entry.symbols?.length) {
        lines.push(`- **Symbols:** ${entry.symbols.map((s) => `$${s.symbol}$ ${oneLine(s.meaning)}`).join('; ')}`)
      }
      if (entry.appliesWhen) lines.push(`- **When it applies:** ${oneLine(entry.appliesWhen)}`)
      if (entry.mistake) lines.push(`- **My note:** ${oneLine(entry.mistake)}`)
      lines.push(`- Source: ${oneLine(entry.source.label)}`)
      parts.push('', ...lines)
    }
  }
  return { text: parts.join('\n') + '\n', count: kept.length }
}

const levelWords: Record<string, string> = {
  'not checked': 'not checked yet',
  'with help': 'done with help',
  reviewed: 'reviewed',
  independent: 'done on your own',
  parked: 'parked to come back to',
  retained: 'still right a week later',
}

function plan(data: Subject, now: number): { text: string; steps: number } {
  const parts = [`# Plan · ${oneLine(data.name)}`]
  if (data.goal.trim()) parts.push('', `**Goal:** ${oneLine(data.goal)}`)
  const dates = [
    ...(examDate(data) ? [`Exam: ${examDate(data)}`] : data.deadline ? [`Exam: ${data.deadline}`] : []),
    ...(data.overview?.dates ?? []).map((d) => `${oneLine(d.label)}: ${d.date}`),
  ]
  if (dates.length) parts.push('', ...dates.map((d) => `- ${d}`))
  const journey = data.journey
  if (journey) {
    const levels = pathLevels(data, now)
    parts.push('', '## Path', '')
    // The same next step the app's path shows (none while calibrating).
    const nextId = guidance(data).next?.id
    journey.steps.forEach((step, at) => {
      const level = levels.get(step.id)
      const done = level === 'independent' || level === 'retained'
      const next = step.id === nextId ? ' **← next**' : ''
      parts.push(`${at + 1}. [${done ? 'x' : ' '}] **${oneLine(step.topic)}** — ${oneLine(step.task)} (${step.minutes} min)${level ? ` · ${levelWords[level] ?? level}` : ''}${next}`)
    })
    if (journey.reason.trim()) parts.push('', `Why this order: ${oneLine(journey.reason)}`)
    return { text: parts.join('\n') + '\n', steps: journey.steps.length }
  }
  if (data.topics.length) {
    parts.push('', '## Topics', '', ...data.topics.map((topic) => `- [ ] ${oneLine(topic)}`))
    return { text: parts.join('\n') + '\n', steps: data.topics.length }
  }
  return { text: dates.length || data.goal.trim() ? parts.join('\n') + '\n' : '', steps: 0 }
}

export const missChanges: Record<MissCause, string> = {
  misread: 'Next time, mark what is asked and every given before you start.',
  'method-choice': 'Next time, name the method and why it fits before you solve.',
  slip: 'Next time, recheck signs, factors and units line by line.',
  timing: 'Next time, give each question a time and move on when it runs out.',
  'content-gap': 'Relearn this topic before the next sitting.',
}

function misses(data: Subject): { text: string; count: number } {
  const parts = [`# Misses · ${oneLine(data.name)}`, '', 'What went wrong, and what to change next time.']
  let count = 0
  const watch = (data.struggles ?? []).filter((s) => s.status === 'active')
  if (watch.length) {
    parts.push('', '## Watch for', '')
    for (const s of watch) {
      const topic = topicTitle(data, s.topicId)
      parts.push(`- ${oneLine(s.text)}${topic ? ` (${oneLine(topic)})` : ''}`)
    }
    count += watch.length
  }
  const slips = slipLedgerOf(data).totals
  if (slips.length) {
    parts.push('', '## Slips', '')
    for (const total of slips) parts.push(`- ${slipWordings[total.slip]} — ${total.count} time${total.count === 1 ? '' : 's'}`)
    count += slips.length
  }
  const review = sittingMissReview(data)
  if (review?.misses.length) {
    parts.push('', '## Last sitting', '')
    review.misses.forEach((miss, at) => {
      parts.push(`${at + 1}. ${oneLine(miss.stem)}`, `   - Your answer: ${oneLine(miss.input) || '(blank)'}`, `   - Key: ${oneLine(miss.key)}`)
      parts.push(`   - ${miss.cause ? missChanges[miss.cause] : 'Tag why you missed it in the sitting review.'}`)
    })
    count += review.misses.length
  }
  const mixups = new Map<string, number>()
  for (const record of data.discrimination ?? []) {
    const key = `Picked ${oneLine(record.picked)} when it was ${oneLine(record.correct)}`
    mixups.set(key, (mixups.get(key) ?? 0) + 1)
  }
  if (mixups.size) {
    parts.push('', '## Method mix-ups', '')
    for (const [line, times] of mixups) parts.push(`- ${line}${times > 1 ? ` (${times} times)` : ''}`)
    count += mixups.size
  }
  const mine = (data.bank ?? []).filter((entry) => entry.status === 'confirmed' && entry.mistake)
  if (mine.length) {
    parts.push('', '## My notes in the bank', '')
    for (const entry of mine) parts.push(`- **${oneLine(entry.title)}:** ${oneLine(entry.mistake!)}`)
    count += mine.length
  }
  return count ? { text: parts.join('\n') + '\n', count } : { text: '', count: 0 }
}

function practiceExams(data: Subject): { text: string; count: number } {
  const questions = data.examQuestions ?? []
  if (!questions.length) return { text: '', count: 0 }
  const parts = [`# Practice exams · ${oneLine(data.name)}`, '', 'Keys you checked are included. A suggested key you have not checked is left out.']
  for (const source of data.sources) {
    const own = questions.filter((q) => q.source.uploadId === source.id)
    if (!own.length) continue
    parts.push('', `## ${oneLine(source.name)}`, '')
    own.forEach((q, at) => {
      parts.push(`${at + 1}. ${q.number ? `**${oneLine(q.number)}.** ` : ''}${oneLine(q.stem)}`)
      if (q.table) parts.push(`   - Uses the ${q.table === 'chi-square' ? 'χ²' : q.table} table`)
      parts.push(`   - ${q.status === 'kept' ? `Key: ${oneLine(q.key)}` : 'Key not checked yet'}`)
    })
  }
  return { text: parts.join('\n') + '\n', count: questions.length }
}

/** Every file a subject exports, in a fixed order. Refused during a sitting. */
export function subjectExport(data: Subject, now: number, day: string): SubjectExport {
  const folder = exportFolderName(data.name)
  if (!sittingAllows(data, 'reveal').allowed) return { folder, files: [], reason: refusal }
  const sheet = bankFile(data)
  const notes = notesExport(data)
  const path = plan(data, now)
  const missed = misses(data)
  const exams = practiceExams(data)
  const files: ExportFile[] = []
  const index: string[] = []
  if (sheet.count) {
    files.push({ name: 'Bank.md', text: sheet.text })
    index.push(`- ${link('Bank.md')}: ${sheet.count} kept bank entr${sheet.count === 1 ? 'y' : 'ies'}`)
  }
  if (notes.count) {
    files.push({ name: 'Notes.md', text: notes.text.endsWith('\n') ? notes.text : notes.text + '\n' })
    index.push(`- ${link('Notes.md')}: ${notes.count} note${notes.count === 1 ? '' : 's'}`)
  }
  if (path.text) {
    files.push({ name: 'Plan.md', text: path.text })
    index.push(`- ${link('Plan.md')}: ${path.steps ? `${path.steps} step${path.steps === 1 ? '' : 's'}` : 'goal and dates'}`)
  }
  if (missed.count) {
    files.push({ name: 'Misses.md', text: missed.text })
    index.push(`- ${link('Misses.md')}: what went wrong and what to change`)
  }
  if (exams.count) {
    files.push({ name: 'Practice exams.md', text: exams.text })
    index.push(`- ${link('Practice exams.md')}: ${exams.count} question${exams.count === 1 ? '' : 's'}`)
  }
  const suggested = (data.bank ?? []).filter((entry) => entry.status !== 'confirmed').length
  const readme = [
    `# ${oneLine(data.name) || 'Subject'}`,
    ...(data.goal.trim() ? ['', oneLine(data.goal)] : []),
    '',
    `Exported from Prentis on ${day}. Plain Markdown; math is LaTeX between $ signs.`,
    '',
    ...(index.length ? index : ['Nothing kept yet: no kept bank entries, notes, plan or misses.']),
    ...(suggested ? ['', `${suggested} suggested bank entr${suggested === 1 ? 'y is' : 'ies are'} left out until you keep ${suggested === 1 ? 'it' : 'them'} in the Bank.`] : []),
  ].join('\n')
  return { folder, files: [{ name: 'README.md', text: readme + '\n' }, ...files] }
}
