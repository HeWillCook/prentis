import { expect, test } from 'vitest'
import { parseLesson } from '../src/app'

function formulaBeat(colors: (string | undefined)[]) {
  return JSON.stringify({
    text: 'Look at the formula terms.',
    tool: {
      kind: 'beat',
      version: 1,
      title: 'Formula colours',
      archetype: 'fluency',
      stages: [
        {
          id: 's1',
          label: 'Explore',
          blocks: [
            {
              kind: 'formula',
              id: 'f1',
              latex: 'a+b+c+d',
              parts: colors.map((color, index) => ({
                symbol: 'abcd'[index]!,
                label: 'Part ' + (index + 1),
                role: 'A term in the formula.',
                ...(color !== undefined ? { color } : {}),
              })),
            },
          ],
        },
      ],
    },
  })
}

test('formula parts with sky, azure or an unknown colour still validate the whole Beat', () => {
  const sky = parseLesson(formulaBeat(['sky']), true)
  expect(sky.visualUnavailable).toBeUndefined()
  expect(sky.tool?.kind).toBe('beat')
  if (sky.tool?.kind !== 'beat') throw new Error('expected beat')
  const skyBlock = sky.tool.stages[0]!.blocks[0]!
  if (skyBlock.kind !== 'formula') throw new Error('expected formula')
  expect(skyBlock.parts?.[0]?.color).toBe('sky')

  const azure = parseLesson(formulaBeat(['azure']), true)
  expect(azure.visualUnavailable).toBeUndefined()
  expect(azure.tool?.kind).toBe('beat')
  if (azure.tool?.kind !== 'beat') throw new Error('expected beat')
  const azureBlock = azure.tool.stages[0]!.blocks[0]!
  if (azureBlock.kind !== 'formula') throw new Error('expected formula')
  expect(azureBlock.parts?.[0]?.color).toBe('sky')

  const unknown = parseLesson(formulaBeat(['chartreuse']), true)
  expect(unknown.visualUnavailable).toBeUndefined()
  expect(unknown.tool?.kind).toBe('beat')
  if (unknown.tool?.kind !== 'beat') throw new Error('expected beat')
  const unknownBlock = unknown.tool.stages[0]!.blocks[0]!
  if (unknownBlock.kind !== 'formula') throw new Error('expected formula')
  expect(unknownBlock.parts?.[0]).not.toHaveProperty('color')
})
