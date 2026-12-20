import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import {
  abandon,
  addModule,
  answer,
  applyWrapper,
  createActivityModule,
  flag,
  localEntry,
  newSubject,
  startSitting,
  subjectItems,
  submit,
  type Clock,
} from '../src/app'
import { beat, type Subject } from '../src/contracts'
import { localClock } from '../src/ui/clock'
import { SittingReview } from '../src/ui/SittingReview'

const now = Date.UTC(2026, 11, 14, 10)
const day = '2026-12-14'
let seq = 0
function clock(at = now): Clock {
  return { now: at, day, id: () => `review-test-${(seq += 1)}` }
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
  let data = newSubject('review-1', 'Review prep')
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

function submitted(patch: { flagArea?: boolean; areaAnswer?: string } = {}): Subject {
  const base = subject()
  const residualId = itemId(base, 'Find the residual for x = 2.')
  const areaId = itemId(base, 'Compute the area.')
  let live = startSitting(base, clock(), { itemIds: [residualId, areaId] }).data
  live = answer(live, residualId, '1', now + 1000).data
  live = answer(live, areaId, patch.areaAnswer ?? '5', now + 2000).data
  if (patch.flagArea !== false) live = flag(live, areaId, true, now + 2500).data
  return submit(live, clock(now + 3000), () => day).data
}

function Harness({
  initial,
  close = () => {},
  edit,
}: {
  initial: Subject
  close?: () => void
  edit?: (data: Subject) => void
}) {
  const [data, setData] = useState(initial)
  return (
    <SittingReview
      data={data}
      edit={(next) => {
        edit?.(next)
        setData(next)
      }}
      close={close}
    />
  )
}

test('renders nothing for a sitting that has not been submitted', () => {
  const base = subject()
  const [id] = subjectItems(base).map((item) => item.id)
  const active = startSitting(base, clock(), { itemIds: [id!] }).data
  const { container, rerender } = render(
    <SittingReview data={active} edit={() => {}} close={() => {}} />,
  )
  expect(container).toBeEmptyDOMElement()

  const abandoned = abandon(active, clock(now + 1000)).data
  rerender(<SittingReview data={abandoned} edit={() => {}} close={() => {}} />)
  expect(container).toBeEmptyDOMElement()
})

test('blind review saves a second answer without exposing the key until comparison is chosen', async () => {
  const user = userEvent.setup()
  const initial = submitted()
  const evidence = initial.evidence
  const edits: Subject[] = []
  const close = vi.fn()
  render(<Harness initial={initial} close={close} edit={(next) => edits.push(next)} />)

  const blind = screen.getByRole('region', { name: 'Blind review' })
  expect(within(blind).getByText('Compute the area.')).toBeVisible()
  expect(within(blind).queryByText('Find the residual for x = 2.')).not.toBeInTheDocument()
  expect(within(blind).queryByText(/9137/)).not.toBeInTheDocument()
  expect(screen.queryByText('9137')).not.toBeInTheDocument()

  const areaId = itemId(initial, 'Compute the area.')
  const answerField = within(blind).getByLabelText(/blind answer/i)
  await user.clear(answerField)
  await user.type(answerField, '9138')
  await user.click(within(blind).getByRole('button', { name: /save blind answer/i }))

  expect(edits.at(-1)?.sitting?.blind?.[areaId]?.input).toBe('9138')
  expect(edits.at(-1)?.evidence).toEqual(evidence)
  expect(screen.queryByText('9137')).not.toBeInTheDocument()

  await user.click(within(blind).getByRole('button', { name: /compare with the key/i }))
  expect(within(blind).getByText('9137')).toBeVisible()
  expect(within(blind).getByText('Compute the area.')).toBeVisible()
  expect(within(blind).getByText('Your answer changed')).toBeVisible()
  expect(edits.at(-1)?.evidence).toEqual(evidence)

  await user.click(within(blind).getByRole('button', { name: /hide comparison/i }))
  expect(screen.queryByText('9137')).not.toBeInTheDocument()

  await user.clear(answerField)
  await user.type(answerField, '9137')
  await user.click(within(blind).getByRole('button', { name: /save blind answer/i }))
  await user.click(within(blind).getByRole('button', { name: /compare with the key/i }))
  expect(within(blind).getAllByText('9137').length).toBeGreaterThanOrEqual(2)
  expect(within(blind).getByText('You improved')).toBeVisible()
  expect(edits.at(-1)?.evidence).toEqual(evidence)

  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(close).toHaveBeenCalledTimes(1)
})

test('tagging a judged miss records only its cause and keeps exam evidence untouched', async () => {
  const user = userEvent.setup()
  const initial = submitted({ flagArea: false })
  const evidence = initial.evidence
  const edits: Subject[] = []
  render(<Harness initial={initial} edit={(next) => edits.push(next)} />)

  const misses = screen.getByRole('region', { name: 'Tag misses' })
  expect(within(misses).getByText('Compute the area.')).toBeVisible()
  expect(within(misses).queryByText('Find the residual for x = 2.')).not.toBeInTheDocument()
  expect(within(misses).queryByText(/9137/)).not.toBeInTheDocument()

  await user.click(within(misses).getByRole('radio', { name: 'A slip' }))

  expect(edits.at(-1)?.sitting?.misses).toEqual([
    expect.objectContaining({
      itemId: itemId(initial, 'Compute the area.'),
      cause: 'slip',
      type: 'numeric',
    }),
  ])
  expect(edits.at(-1)?.evidence).toEqual(evidence)
  expect(within(misses).getByRole('radio', { name: 'A slip' })).toBeChecked()
})

test('the wrapper asks all three real questions, applies the plan and leaves evidence alone', async () => {
  const user = userEvent.setup()
  const initial = submitted()
  const evidence = initial.evidence
  const edits: Subject[] = []
  render(<Harness initial={initial} edit={(next) => edits.push(next)} />)

  const wrapper = screen.getByRole('region', { name: 'Wrapper' })
  expect(within(wrapper).getByText('How did the timing go?')).toBeVisible()
  expect(within(wrapper).getByText('What was the main source of your misses?')).toBeVisible()
  expect(within(wrapper).getByText('When should these ideas come back?')).toBeVisible()

  await user.click(within(wrapper).getByRole('radio', { name: 'I ran out of time' }))
  await user.click(within(wrapper).getByRole('radio', { name: 'Picked the wrong method' }))
  await user.click(within(wrapper).getByRole('radio', { name: 'In three days' }))
  await user.click(within(wrapper).getByRole('button', { name: /save wrapper/i }))

  const answers = { pace: 'ran-out' as const, focus: 'method-choice' as const, when: 'in-three-days' as const }
  expect(edits.at(-1)?.sitting?.wrapper).toEqual(answers)
  expect(edits.at(-1)?.evidence).toEqual(evidence)
  const plan = applyWrapper(initial, answers, localClock()).plan!
  expect(within(wrapper).getByText(plan.nextReview)).toBeVisible()
  expect(within(wrapper).getByText(/timed practice/i)).toBeVisible()
})

test('an empty wrapper save reports the real refusal instead of writing one', async () => {
  const user = userEvent.setup()
  const initial = submitted()
  const edit = vi.fn()
  render(<SittingReview data={initial} edit={edit} close={() => {}} />)

  const wrapper = screen.getByRole('region', { name: 'Wrapper' })
  await user.click(within(wrapper).getByRole('button', { name: /save wrapper/i }))

  expect(within(wrapper).getByRole('alert')).toHaveTextContent('Answer all three wrapper questions.')
  expect(edit).not.toHaveBeenCalled()
})
