import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import type { StudioPort } from '../src/contracts'
import { Setup } from '../src/ui/TeacherSetup'

const port = {
  list: async () => [],
  load: async () => {
    throw new Error('not used')
  },
  save: async () => 1,
  findMaterials: async () => [],
  readMaterial: async () => [],
  setup: async () => 'ready' as const,
  preview: async () => '',
  teach: async () => '',
  cancel: async () => {},
} satisfies StudioPort

function setup(contract?: Parameters<typeof Setup>[0]['contract']) {
  return render(
    <Setup
      port={port}
      install="local"
      choose={() => {}}
      choice={{ harness: 'antigravity', models: {} }}
      changeChoice={() => {}}
      connectedTeachers={[]}
      markConnected={() => {}}
      connected={() => {}}
      offline={() => {}}
      close={() => {}}
      contract={contract}
    />,
  )
}

test('the disclosure names the class contract when the subject has one', () => {
  setup({ notation: [{ ours: 'μ(x)', means: 'chemical potential' }], rounding: { sigFigs: 3 } })
  const small = screen.getByText(/Each message includes/)
  expect(small).toHaveTextContent(/your question/)
  expect(small).toHaveTextContent(/your class contract/)
  expect(small).toHaveTextContent(/profile notes, and your class contract/)
  expect(small).toHaveTextContent(/Notation μ\(x\); 3 significant figures/)
})

test('the disclosure keeps its old words when there is no contract', () => {
  setup()
  const small = screen.getByText(/Each message includes/)
  expect(small).not.toHaveTextContent(/class contract/)
})

test('the disclosure names what is actually sent, and says when some was left out', () => {
  setup({
    constants: Array.from({ length: 24 }, (_, i) => ({ name: 'c' + i, value: '9.8', unit: 'm/s²' })),
    avoid: Array.from({ length: 12 }, (_, i) => 'avoid '.repeat(9) + i),
  })
  const small = screen.getByText(/Each message includes/)
  expect(small).toHaveTextContent(
    'and your class contract: c0 = 9.8 m/s², c1 = 9.8 m/s², c2 = 9.8 m/s² (some of it was left out to fit)',
  )
  // Under pressure the avoid list was dropped, so the disclosure never claims it travels.
  expect(small).not.toHaveTextContent(/Avoids/)
})

test('the disclosure says nothing was left out when the whole contract fits', () => {
  setup({ notation: [{ ours: 'μ(x)', means: 'chemical potential' }], rounding: { sigFigs: 3 } })
  const small = screen.getByText(/Each message includes/)
  expect(small).toHaveTextContent('and your class contract: Notation μ(x); 3 significant figures')
  expect(small).not.toHaveTextContent(/left out/)
})
