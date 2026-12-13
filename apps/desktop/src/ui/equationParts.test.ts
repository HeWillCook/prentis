import katex from 'katex'
import { expect, test } from 'vitest'
import { markEquationParts, trustPartData } from './equationParts'

const renders = (latex: string) => katex.renderToString(latex, { trust: trustPartData, strict: 'ignore', throwOnError: true })

test('each term is wrapped where it stands as a whole symbol, never inside a longer command', () => {
  const { latex, found } = markEquationParts("y''+c\\,y'+\\cos(c t)=0", ['c'])
  expect(latex).toBe("y''+\\htmlData{part=0}{c}\\,y'+\\cos(\\htmlData{part=0}{c} t)=0")
  expect(found).toEqual([true])
  expect(renders(latex)).toContain('data-part="0"')
})

test('multi-token symbols match as a unit, longest first, and text commands stay whole', () => {
  const { latex, found } = markEquationParts(
    '\\mathbf{X}(t)=c_1e^{\\alpha t}(\\mathbf{p}\\cos\\beta t) \\quad \\operatorname{tr}A',
    ['\\mathbf{p}', '\\alpha', 'p', '\\operatorname{tr} A', 'r'],
  )
  expect(found).toEqual([true, true, false, true, false])
  expect(latex).toContain('\\htmlData{part=0}{\\mathbf{p}}')
  expect(latex).toContain('\\htmlData{part=1}{\\alpha}')
  expect(latex).toContain('\\htmlData{part=3}{\\operatorname{tr}A}')
  expect(renders(latex)).toContain('data-part="3"')
})

test('a symbol that cannot be found is reported, and model-written HTML commands switch marking off', () => {
  expect(markEquationParts('x^2', ['\\lambda']).found).toEqual([false])
  const raw = '\\htmlData{part=9}{x}+c'
  expect(markEquationParts(raw, ['c'])).toEqual({ latex: raw, found: [false] })
})

test('only the part marker is trusted', () => {
  expect(trustPartData({ command: '\\htmlData', attributes: { 'data-part': '0' } })).toBe(true)
  expect(trustPartData({ command: '\\htmlData', attributes: { 'data-x': '0' } })).toBe(false)
  expect(trustPartData({ command: '\\href' })).toBe(false)
})
