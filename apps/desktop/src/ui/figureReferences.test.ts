import { expect, test } from 'vitest'
import { formatQuestion, partForQuestion } from './figureReferences'

test('only known questions and exact labels can point into the figure', () => {
  expect(partForQuestion('What is a wait list?')).toBe('wait-list')
  expect(partForQuestion('Wait list · Who can join?')).toBe('wait-list')
  expect(partForQuestion('Unknown · Who can join?')).toBeUndefined()
  expect(partForQuestion('<b>Wait list</b> · Who?')).toBeUndefined()
  expect(partForQuestion('A signal?')).toBeUndefined()
  expect(formatQuestion('Who can join?', 'wait-list')).toBe('Wait list · Who can join?')
  expect(formatQuestion('Just text')).toBe('Just text')
})
