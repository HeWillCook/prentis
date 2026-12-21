import { expect, test } from 'vitest'
import { pageWithin } from '../src/ui/PdfReader'

// The reader owns the page number, and a request from a source chip or a saved view
// cannot point past the document. PdfReader itself needs a real PDF and worker, so the
// bound is tested where it lives: the arithmetic the component uses.
test('a requested page is held inside the document it belongs to', () => {
  expect(pageWithin(41, 12)).toBe(12)
  expect(pageWithin(999, 3)).toBe(3)
  expect(pageWithin(0, 12)).toBe(1)
  expect(pageWithin(-5, 12)).toBe(1)
  expect(pageWithin(7.6, 12)).toBe(8)
  expect(pageWithin(2, 0)).toBe(1)
})
