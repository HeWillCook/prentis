import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import {
  addModule,
  answer,
  answerBlindReview,
  blindReviewItems,
  compareBlindReview,
  createActivityModule,
  flag,
  localEntry,
  newSubject,
  sittingMissReview,
  startSitting,
  subjectItems,
  submit,
  tagMiss,
  type Clock,
} from '../src/app'
import { beat, subject as subjectSchema, type Subject } from '../src/contracts'
import { SittingReview } from '../src/ui/SittingReview'

const now = Date.UTC(2026, 11, 14, 10)
const day = '2026-12-14'
let seq = 0
function clock(at = now): Clock {
  return { now: at, day, id: () => `source-test-${(seq += 1)}` }
}

const algebra = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Residuals',
  archetype: 'fluency',
  stages: [
    {
      id: 'solve',
      label: 'Solve',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: 'Find the residual for x = 2.',
          answerExpr: '1',
          why: 'Observed minus fitted.',
        },
      ],
    },
  ],
})

const geometry = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Areas',
  archetype: 'fluency',
  stages: [
    {
      id: 'run',
      label: 'Run',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'area',
          prompt: 'Compute the area.',
          check: { value: 9137, hint: 'Base times height.' },
          why: 'Area.',
        },
      ],
    },
  ],
})

function subject(): Subject {
  let data = newSubject('source-1', 'Source prep')
  data = addModule(
    data,
    createActivityModule('algebra-mod', algebra, 10, [], 'agent', 'algebra', 0, { role: 'primary' }),
  )
  data = addModule(
    data,
    createActivityModule('geometry-mod', geometry, 11, [], 'agent', 'geometry', 1, { role: 'primary' }),
  )
  return {
    ...data,
    topics: ['algebra', 'geometry'],
    contract: { exam: { date: '2026-12-20' } },
    threads: [
      {
        ...data.threads[0]!,
        entries: [
          { ...localEntry(algebra), topicId: 'algebra' },
          { ...localEntry(geometry), topicId: 'geometry' },
        ],
        current: 0,
      },
    ],
  }
}

function itemId(data: Subject, stem: string): string {
  const found = subjectItems(data).find((item) => item.stem === stem)
  if (!found) throw new Error('missing fixture item')
  return found.id
}

function submitted(patch: { flagArea?: boolean } = {}): Subject {
  const base = subject()
  const residualId = itemId(base, 'Find the residual for x = 2.')
  const areaId = itemId(base, 'Compute the area.')
  let live = startSitting(base, clock(), { itemIds: [residualId, areaId] }).data
  live = answer(live, residualId, '1', now + 1000).data
  live = answer(live, areaId, '5', now + 2000).data
  if (patch.flagArea !== false) live = flag(live, areaId, true, now + 2500).data
  return submit(live, clock(now + 3000), () => day).data
}

function alterAreas(data: Subject): Subject {
  return {
    ...data,
    threads: data.threads.map((thread, ti) =>
      ti !== 0
        ? thread
        : {
            ...thread,
            entries: thread.entries.map((entry) =>
              entry.tool?.kind === 'beat' && entry.tool.title === 'Areas'
                ? {
                    ...entry,
                    tool: {
                      ...entry.tool,
                      stages: entry.tool.stages.map((stage) => ({
                        ...stage,
                        blocks: stage.blocks.map((block) =>
                          block.kind === 'checkpoint'
                            ? {
                                ...block,
                                prompt: 'Altered prompt.',
                                check: { value: 4242, hint: 'Altered key.' },
                              }
                            : block,
                        ),
                      })),
                    },
                  }
                : entry,
            ),
          },
    ),
  }
}

function removeAreas(data: Subject): Subject {
  return {
    ...data,
    threads: data.threads.map((thread, ti) =>
      ti !== 0
        ? thread
        : {
            ...thread,
            entries: thread.entries.filter(
              (entry) => !(entry.tool?.kind === 'beat' && entry.tool.title === 'Areas'),
            ),
          },
    ),
  }
}

test('blind review refuses a changed flagged source item after submit and explains the skip', () => {
  const initial = submitted()
  const areaId = itemId(initial, 'Compute the area.')
  const changed = alterAreas(initial)
  expect(subjectSchema.safeParse(changed).success).toBe(true)

  const queue = blindReviewItems(changed)
  expect(queue).toEqual([])
  expect(queue.skipped).toEqual([
    expect.objectContaining({ itemId: areaId, question: 2 }),
  ])
  expect(queue.skipped[0]!.reason).toMatch(/changed/i)
  expect(JSON.stringify(queue)).not.toContain('Altered prompt.')
  expect(JSON.stringify(queue)).not.toContain('4242')
  expect(changed.evidence).toEqual(initial.evidence)
})

test('blind review refuses a missing flagged source item and explains the skip', () => {
  const initial = submitted()
  const areaId = itemId(initial, 'Compute the area.')
  const missing = removeAreas(initial)
  expect(subjectSchema.safeParse(missing).success).toBe(true)

  const queue = blindReviewItems(missing)
  expect(queue).toEqual([])
  expect(queue.skipped).toEqual([
    expect.objectContaining({ itemId: areaId, question: 2 }),
  ])
  expect(queue.skipped[0]!.reason).toMatch(/no longer/i)
  expect(missing.evidence).toEqual(initial.evidence)
})

test('a source changed before submit is skipped in blind review and cannot be re-answered', () => {
  const base = subject()
  const residualId = itemId(base, 'Find the residual for x = 2.')
  const areaId = itemId(base, 'Compute the area.')
  let live = startSitting(base, clock(), { itemIds: [residualId, areaId] }).data
  live = answer(live, residualId, '1', now + 1000).data
  live = answer(live, areaId, '5', now + 2000).data
  live = flag(live, areaId, true, now + 2500).data
  const done = submit(alterAreas(live), clock(now + 3000), () => day).data
  expect(done.sitting?.results?.[areaId]).toMatchObject({ changed: true, judged: false })

  const queue = blindReviewItems(done)
  expect(queue).toEqual([])
  expect(queue.skipped[0]).toMatchObject({ itemId: areaId, question: 2 })
  expect(queue.skipped[0]!.reason).toMatch(/changed/i)
  expect(JSON.stringify(queue)).not.toContain('Altered prompt.')

  const refused = answerBlindReview(done, areaId, '4242', clock(now + 4000))
  expect(refused.reason).toMatch(/changed/i)
  expect(refused.data).toBe(done)
  expect(refused.data.sitting?.blind?.[areaId]).toBeUndefined()
  expect(refused.data.evidence).toEqual(done.evidence)
})

test('compare refuses a changed or missing source item after submit and never releases a key', () => {
  const initial = submitted()
  const areaId = itemId(initial, 'Compute the area.')
  const questioned = answerBlindReview(initial, areaId, '9137', clock(now + 4000)).data
  for (const [label, mutate] of [
    ['changed', alterAreas],
    ['missing', removeAreas],
  ] as const) {
    const changed = mutate(questioned)
    const compared = compareBlindReview(changed)
    expect(compared, label).toEqual([])
    expect(compared.skipped, label).toEqual([
      expect.objectContaining({ itemId: areaId, question: 2 }),
    ])
    expect(compared.skipped![0]!.reason, label).toMatch(label === 'changed' ? /changed/i : /no longer/i)
    expect(JSON.stringify(compared), label).not.toContain('Altered prompt.')
    expect(JSON.stringify(compared), label).not.toContain('4242')
    expect(JSON.stringify(compared), label).not.toContain('9137')
    expect(changed.evidence, label).toEqual(initial.evidence)
  }
})

test('a missing source item is refused by blind-answer saving without touching evidence', () => {
  const initial = submitted()
  const areaId = itemId(initial, 'Compute the area.')
  const missing = removeAreas(initial)
  const refused = answerBlindReview(missing, areaId, '9137', clock(now + 4000))
  expect(refused.reason).toMatch(/no longer/i)
  expect(refused.data).toBe(missing)
  expect(missing.evidence).toEqual(initial.evidence)
})

test('miss display and miss tagging refuse changed or missing source items while preserving evidence and tags', () => {
  const initial = submitted({ flagArea: false })
  const areaId = itemId(initial, 'Compute the area.')
  const tagged = tagMiss(initial, areaId, 'slip', clock(now + 4000)).data
  const originalTags = tagged.sitting?.misses

  for (const [label, mutate, pattern] of [
    ['changed', alterAreas, /changed/i],
    ['missing', removeAreas, /no longer/i],
  ] as const) {
    const changed = mutate(tagged)
    const review = sittingMissReview(changed)
    expect(review?.misses, label).toEqual([])
    expect(review?.skipped, label).toEqual([
      expect.objectContaining({ itemId: areaId, question: 2 }),
    ])
    expect(review?.skipped![0]!.reason, label).toMatch(pattern)
    expect(JSON.stringify(review), label).not.toContain('Altered prompt.')
    expect(JSON.stringify(review), label).not.toContain('4242')
    expect(changed.evidence, label).toEqual(initial.evidence)
    expect(changed.sitting?.misses, label).toEqual(originalTags)

    const refusal = tagMiss(changed, areaId, 'timing', clock(now + 5000))
    expect(refusal.reason, label).toMatch(pattern)
    expect(refusal.data, label).toBe(changed)
    expect(refusal.data.evidence, label).toEqual(initial.evidence)
    expect(refusal.data.sitting?.misses, label).toEqual(originalTags)
  }
})

test('the review panel skips changed or missing items and says why without showing altered content', () => {
  const initial = submitted()
  const areaId = itemId(initial, 'Compute the area.')
  const questioned = answerBlindReview(initial, areaId, '9137', clock(now + 4000)).data
  for (const [label, mutate, pattern] of [
    ['changed', alterAreas, /changed/i],
    ['missing', removeAreas, /no longer/i],
  ] as const) {
    const changed = mutate(questioned)
    const { unmount } = render(
      <SittingReview data={changed} edit={() => {}} close={() => {}} />,
    )
    const blind = screen.getByRole('region', { name: 'Blind review' })
    expect(within(blind).queryByText('Compute the area.'), label).not.toBeInTheDocument()
    expect(within(blind).queryByText('Altered prompt.'), label).not.toBeInTheDocument()
    expect(within(blind).queryByText('4242'), label).not.toBeInTheDocument()
    const blindSkip = within(blind).getByText(/skipped/i)
    expect(blindSkip, label).toHaveTextContent(/question 2/i)
    expect(blindSkip, label).toHaveTextContent(pattern)

    const misses = screen.getByRole('region', { name: 'Tag misses' })
    expect(within(misses).queryByText('Compute the area.'), label).not.toBeInTheDocument()
    expect(within(misses).queryByText('Altered prompt.'), label).not.toBeInTheDocument()
    expect(within(misses).queryByText('4242'), label).not.toBeInTheDocument()
    expect(within(misses).getByText(/skipped/i), label).toHaveTextContent(/question 2/i)
    expect(within(misses).getByText(/skipped/i), label).toHaveTextContent(pattern)
    expect(changed.evidence, label).toEqual(initial.evidence)
    unmount()
  }
})

test('a shown comparison disappears when its source changes after submit', async () => {
  const user = userEvent.setup()
  const initial = submitted()
  const areaId = itemId(initial, 'Compute the area.')
  const questioned = answerBlindReview(initial, areaId, '9137', clock(now + 4000)).data
  const edit = vi.fn()
  const { rerender } = render(
    <SittingReview data={questioned} edit={edit} close={() => {}} />,
  )
  const blind = screen.getByRole('region', { name: 'Blind review' })
  await user.click(within(blind).getByRole('button', { name: /compare with the key/i }))
  expect(within(blind).getAllByText('9137').length).toBeGreaterThanOrEqual(1)

  const changed = alterAreas(questioned)
  rerender(<SittingReview data={changed} edit={edit} close={() => {}} />)
  expect(screen.queryByText('Altered prompt.')).not.toBeInTheDocument()
  expect(screen.queryByText('4242')).not.toBeInTheDocument()
  expect(
    [...document.querySelectorAll('textarea')].some((field) => field.value === '9137'),
  ).toBe(false)
  expect(screen.queryByLabelText('Comparison for question 2')).not.toBeInTheDocument()
  expect(within(blind).getByText(/skipped/i)).toHaveTextContent(/changed/i)
  expect(edit).not.toHaveBeenCalled()
  expect(changed.evidence).toEqual(initial.evidence)
})
