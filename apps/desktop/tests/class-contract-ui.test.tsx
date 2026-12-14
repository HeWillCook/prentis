import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import type { StudioPort } from '../src/contracts'
import { Setup } from '../src/ui/StudySetup'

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
      model="gemini-4-neon-medium"
      changeModel={() => {}}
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
