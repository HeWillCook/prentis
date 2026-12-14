import { expect, test } from 'vitest'
import { subject as subjectSchema } from '../src/contracts'
import {
  buildVisualCheckSectionBeat,
  buildVisualCheckSubject,
  parseVisualCheckContent,
} from '../src/ui/visualCheckLogic'
import { visualCheckContent } from '../src/ui/VisualCheck'

test('every checked-in visual check page and section is valid', () => {
  const content = visualCheckContent
  const broken = content.sections.flatMap((section) =>
    section.pages.filter((page) => page.kind !== 'ok').map((page) => `${section.id}/${page.id}`),
  )
  expect(broken).toEqual([])
  for (const section of content.sections) {
    const beat = buildVisualCheckSectionBeat(section)
    expect(beat.stages.map((stage) => stage.id)).toEqual(section.pages.map((page) => page.id))
  }
  expect(subjectSchema.safeParse(buildVisualCheckSubject(content, 1)).success).toBe(true)
})

// Every page has to say what changed, why it helps, when you'd use it, how to try it and what
// right looks like: without the why and the when, the reviewer cannot judge a feature.
test('every checked-in page explains the change in five parts, in order', () => {
  const parts = ['**What changed:**', '**Why it helps:**', "**When you'd use it:**", '**Try it:**', '**Right looks like:**']
  const missing = visualCheckContent.sections.flatMap((section) =>
    section.pages.flatMap((page) => {
      const at = parts.map((part) => page.check.indexOf(part))
      const ordered = at.every((index, i) => index >= 0 && (i === 0 || index > at[i - 1]!))
      return ordered ? [] : [`${section.id}/${page.id}`]
    }),
  )
  expect(missing).toEqual([])
})

test('a section slider drives its Beat', () => {
  const control = { label: 'Sample size n', min: 4, max: 100, start: 16, step: 4 }
  const content = parseVisualCheckContent({
    version: '1',
    title: 'Check',
    sections: [
      {
        id: 'moving',
        title: 'Moving',
        control,
        pages: [
          {
            id: 'curve',
            title: 'Curve',
            check: 'Drag the slider.',
            blocks: [{ kind: 'value', label: 'n', formula: ['t'] }],
          },
        ],
      },
    ],
  })
  expect(content.sections[0]!.control).toEqual(control)
  expect(buildVisualCheckSectionBeat(content.sections[0]!).control).toEqual(control)
})
