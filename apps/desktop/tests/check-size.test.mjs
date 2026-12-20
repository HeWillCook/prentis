import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { assertDevOnlyAbsent, devOnlyStrings } from '../../../scripts/check-size.mjs'

const dirs = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

test('assertDevOnlyAbsent rejects visual check panel copy in a built file', () => {
  for (const needle of ['Note for Claude', 'VisualCheckBench', 'Every check has a verdict']) {
    expect(devOnlyStrings).toContain(needle)
    const dir = mkdtempSync(join(tmpdir(), 'prentis-check-size-'))
    dirs.push(dir)
    writeFileSync(join(dir, 'app.js'), `const label = ${JSON.stringify(needle)}`)
    expect(() => assertDevOnlyAbsent(dir)).toThrow(/dev-only visual check leaked/)
  }
})

test('assertDevOnlyAbsent passes a clean build directory', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prentis-check-size-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'app.js'), 'export const ok = true')
  expect(() => assertDevOnlyAbsent(dir)).not.toThrow()
})
