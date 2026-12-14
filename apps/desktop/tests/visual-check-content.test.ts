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
