import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { newSubject } from '../src/app'
import type { Subject } from '../src/contracts'
import { ReaderSelection } from '../src/ui/ReaderSelection'

function Harness({ onAsk }: { onAsk: (text: string) => void }) {
  const [data, setData] = useState<Subject>({
    ...newSubject('synthetic-reader', 'Writing'),
    sources: [
      {
        id: 'source-a',
        name: 'Lecture notes',
        disk: { path: 'Lecture notes.pdf', size: 1200, stamp: '1' },
      },
    ],
  })
  return (
    <ReaderSelection data={data} edit={setData} sourceId="source-a" page={2} onAsk={onAsk}>
      <p>Alpha beta gamma.</p>
    </ReaderSelection>
  )
}

function select(paragraph: Element) {
  const range = document.createRange()
  range.setStart(paragraph.firstChild!, 6)
  range.setEnd(paragraph.firstChild!, 16)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  fireEvent.mouseUp(paragraph)
}

test('a saved highlight appears in the real notes for this source and page, with its note field open', async () => {
  const onAsk = vi.fn()
  render(<Harness onAsk={onAsk} />)
  select(screen.getByText('Alpha beta gamma.'))
  await userEvent.click(screen.getByRole('button', { name: 'Highlight' }))
  expect(screen.queryByRole('toolbar', { name: /selection/i })).toBeNull()
  const section = screen.getByRole('region', { name: 'Notes on this page' })
  const clip = within(section).getByRole('article', { name: 'Highlight from Lecture notes, page 2' })
  expect(within(clip).getByText('beta gamma')).toBeVisible()
  expect(within(clip).getByRole('textbox', { name: 'Note' })).toHaveFocus()

  select(screen.getByText('Alpha beta gamma.'))
  await userEvent.click(screen.getByRole('button', { name: 'Ask' }))
  expect(onAsk).toHaveBeenCalledWith('beta gamma')
  expect(within(section).getByRole('article', { name: 'Highlight from Lecture notes, page 2' })).toBeVisible()
})
