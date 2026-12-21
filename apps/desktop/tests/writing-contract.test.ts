import { expect, test } from 'vitest'
import {
  readerClip,
  subject,
  writingDraft,
  type ReaderClip,
  type WritingDraft,
} from '../src/contracts'
import { acceptProfileText, learnerBrief, lessonShare, newSubject } from '../src/app'

const writing: WritingDraft = {
  title: 'Synthetic essay',
  outline: '1. Claim\n2. Evidence\n3. Counterpoint',
  body: 'A synthetic draft that mentions no real learner.',
  stage: 'self-check',
  checked: ['Claim is arguable', 'Evidence is cited'],
  updatedAt: 1_763_000_000_000,
}

const clip: ReaderClip = {
  id: 'clip-1',
  sourceId: 'source-a',
  page: 3,
  text: 'A synthetic highlighted passage.',
  kind: 'highlight',
  createdAt: 1_763_000_000_001,
}

test('legacy subjects without writing or clips parse unchanged', () => {
  const old = newSubject('legacy', 'Legacy')
  expect('writing' in old).toBe(false)
  expect('clips' in old).toBe(false)
  const parsed = subject.parse(old)
  expect(parsed.writing).toBeUndefined()
  expect(parsed.clips).toBeUndefined()
  expect(subject.safeParse({ ...old, writing: undefined, clips: undefined }).data?.id).toBe('legacy')
})

test('a synthetic writing draft and reader clips round-trip strictly', () => {
  const data = { ...newSubject('synthetic', 'Writing'), writing, clips: [clip, { ...clip, id: 'clip-2', kind: 'quote' as const, page: 1 }] }
  const parsed = subject.parse(data)
  expect(parsed.writing).toEqual(writing)
  expect(parsed.clips).toEqual(data.clips)
  expect(subject.parse(parsed)).toEqual(parsed)
})

test('writing drafts are strict and bounded', () => {
  expect(writingDraft.safeParse(writing).success).toBe(true)
  for (const stage of ['outline', 'draft', 'self-check', 'coach']) {
    expect(writingDraft.safeParse({ ...writing, stage }).success).toBe(true)
  }
  expect(writingDraft.safeParse({ ...writing, title: 'x'.repeat(160) }).success).toBe(true)
  expect(writingDraft.safeParse({ ...writing, title: 'x'.repeat(161) }).success).toBe(false)
  expect(writingDraft.safeParse({ ...writing, outline: 'x'.repeat(12000) }).success).toBe(true)
  expect(writingDraft.safeParse({ ...writing, outline: 'x'.repeat(12001) }).success).toBe(false)
  expect(writingDraft.safeParse({ ...writing, body: 'x'.repeat(60000) }).success).toBe(true)
  expect(writingDraft.safeParse({ ...writing, body: 'x'.repeat(60001) }).success).toBe(false)
  expect(writingDraft.safeParse({ ...writing, checked: Array.from({ length: 50 }, () => 'ok') }).success).toBe(true)
  expect(writingDraft.safeParse({ ...writing, checked: Array.from({ length: 51 }, () => 'ok') }).success).toBe(false)
  expect(writingDraft.safeParse({ ...writing, checked: ['x'.repeat(200)] }).success).toBe(true)
  expect(writingDraft.safeParse({ ...writing, checked: ['x'.repeat(201)] }).success).toBe(false)
  expect(writingDraft.safeParse({ ...writing, checked: [1] }).success).toBe(false)
  expect(writingDraft.safeParse({ ...writing, stage: 'final' }).success).toBe(false)
  expect(writingDraft.safeParse({ ...writing, updatedAt: -1 }).success).toBe(false)
  expect(writingDraft.safeParse({ ...writing, extra: true }).success).toBe(false)
  expect(subject.safeParse({ ...newSubject('a', 'A'), writing: { ...writing, extra: true } }).success).toBe(false)
})

test('reader clips are strict, 1-based and bounded', () => {
  expect(readerClip.safeParse(clip).success).toBe(true)
  for (const kind of ['highlight', 'card', 'quote']) {
    expect(readerClip.safeParse({ ...clip, kind }).success).toBe(true)
  }
  expect(readerClip.safeParse({ ...clip, page: 1 }).success).toBe(true)
  expect(readerClip.safeParse({ ...clip, page: 0 }).success).toBe(false)
  expect(readerClip.safeParse({ ...clip, page: 1.5 }).success).toBe(false)
  expect(readerClip.safeParse({ ...clip, text: 'x'.repeat(2000) }).success).toBe(true)
  expect(readerClip.safeParse({ ...clip, text: 'x'.repeat(2001) }).success).toBe(false)
  expect(readerClip.safeParse({ ...clip, kind: 'note' }).success).toBe(false)
  expect(readerClip.safeParse({ ...clip, createdAt: -1 }).success).toBe(false)
  expect(readerClip.safeParse({ ...clip, extra: true }).success).toBe(false)
  const base = newSubject('a', 'A')
  expect(subject.safeParse({ ...base, clips: Array.from({ length: 200 }, (_, i) => ({ ...clip, id: 'c' + i })) }).success).toBe(true)
  expect(subject.safeParse({ ...base, clips: Array.from({ length: 201 }, (_, i) => ({ ...clip, id: 'c' + i })) }).success).toBe(false)
  expect(subject.safeParse({ ...base, clips: [{ ...clip, extra: true }] }).success).toBe(false)
  expect(subject.safeParse({ ...base, clips: [clip, { ...clip }] }).success).toBe(false)
})

test('a profile note cannot quote private writing or reader clips into another subject', () => {
  const data = {
    ...newSubject('exclude', 'Essay'),
    writing: {
      ...writing,
      title: 'PRIVATE_WRITING_TITLE',
      outline: 'PRIVATE_OUTLINE',
      body: 'PRIVATE_BODY with enough words to matter',
      checked: ['PRIVATE_CHECK'],
    },
    clips: [{ ...clip, text: 'PRIVATE_CLIP_TEXT' }],
  }
  expect(acceptProfileText('Likes short worked examples first', data)).toBe(true)
  expect(acceptProfileText('Remember PRIVATE_WRITING_TITLE from class', data)).toBe(false)
  expect(acceptProfileText('A note about PRIVATE_CLIP_TEXT here', data)).toBe(false)
  expect(acceptProfileText('Saw enough words to matter in the draft', data)).toBe(false)
})

test('a stored writing draft never reaches the teacher; a highlight travels only as a shared note', () => {
  const data = {
    ...newSubject('exclude', 'Essay'),
    sources: [{ id: 'source-a', name: 'Reading.pdf', count: 4, gaps: 0 }],
    writing: {
      ...writing,
      title: 'PRIVATE_WRITING_TITLE',
      outline: 'PRIVATE_OUTLINE',
      body: 'PRIVATE_BODY',
      checked: ['PRIVATE_CHECK'],
    },
    clips: [{ ...clip, text: 'SHARED_CLIP_TEXT' }],
  }
  const context = lessonShare(data, 1)
  const sent = JSON.stringify(context)
  const brief = learnerBrief(data, undefined, 100, '2026-12-15', 'lesson')
  for (const marker of ['PRIVATE_WRITING_TITLE', 'PRIVATE_OUTLINE', 'PRIVATE_BODY', 'PRIVATE_CHECK']) {
    expect(sent).not.toContain(marker)
    expect(brief).not.toContain(marker)
  }
  expect(sent).not.toMatch(/"(?:writing|clips)":/)
  expect(context.learnerNotes?.highlights?.[0]?.passage).toBe('SHARED_CLIP_TEXT')
  expect(brief).not.toContain('SHARED_CLIP_TEXT')
  expect(brief).not.toMatch(/"(?:writing|clips)":/)
})
