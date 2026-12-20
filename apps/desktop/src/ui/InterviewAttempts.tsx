import { useState, type FormEvent } from 'react'
import { logAttempt } from '../app'
import type { InterviewData, LeetCodeAttempt } from '../contracts'
import { localDay } from './clock'
import type { InterviewEdit } from './interviewActions'
import { writeClipboard } from './textExport'

export function AttemptLog({ data, edit, retry }: { data: InterviewData; edit: InterviewEdit; retry?: LeetCodeAttempt }) {
  const [entry, setEntry] = useState({ title: retry?.title ?? '', url: retry?.url ?? '', bug: '', retry: '', minutes: '' })
  const [help, setHelp] = useState<LeetCodeAttempt['help']>('unaided')
  const [solved, setSolved] = useState(false)
  const [note, setNote] = useState('')
  const [activeRetry, setActiveRetry] = useState(retry)

  function save(event: FormEvent) {
    event.preventDefault()
    const now = Date.now()
    const saved = edit((live) => logAttempt(live, { ...entry, id: crypto.randomUUID(), minutes: Number(entry.minutes), help, solved },
      { now, day: localDay(new Date(now)) },
    ))
    if (!saved) {
      setNote('Use the LeetCode problem’s main URL and enter a next retry for a hinted or unsolved attempt.')
      return
    }
    setNote(solved && help === 'unaided' ? 'Attempt saved.' : 'Attempt saved. The retry goes to Review.')
    setActiveRetry(undefined)
    setEntry({ title: '', url: '', bug: '', retry: '', minutes: '' })
    setHelp('unaided')
    setSolved(false)
  }

  async function copy(url: string) {
    setNote(await writeClipboard(url) ? 'LeetCode link copied.' : url)
  }

  return (
    <section className="interview-section">
      <h3>LeetCode attempt log</h3>
      {activeRetry && (
        <div className="interview-retry">
          <strong>{activeRetry.title}</strong>
          <p>{activeRetry.retry}</p>
          <button type="button" onClick={() => void copy(activeRetry.url)}>Copy LeetCode link</button>
        </div>
      )}
      <form className="interview-form" onSubmit={save}>
        <label className="interview-field">Problem title
          <input maxLength={120} required value={entry.title} onChange={(event) => setEntry({ ...entry, title: event.target.value })} />
        </label>
        <label className="interview-field">LeetCode problem URL
          <input type="url" maxLength={240} required value={entry.url} onChange={(event) => setEntry({ ...entry, url: event.target.value })} />
        </label>
        <div className="interview-actions">
          <label className="interview-field">Help
            <select value={help} onChange={(event) => setHelp(event.target.value === 'hinted' ? 'hinted' : 'unaided')}>
              <option value="unaided">Unaided</option><option value="hinted">Hinted</option>
            </select>
          </label>
          <label className="interview-field">Minutes taken
            <input type="number" required min={1} max={600} value={entry.minutes} onChange={(event) => setEntry({ ...entry, minutes: event.target.value })} />
          </label>
          <label><input type="checkbox" checked={solved} onChange={(event) => setSolved(event.target.checked)} /> Solved</label>
        </div>
        <label className="interview-field">First bug
          <textarea rows={2} maxLength={500} value={entry.bug} onChange={(event) => setEntry({ ...entry, bug: event.target.value })} />
        </label>
        <label className="interview-field">Next retry
          <textarea rows={2} maxLength={500} required={!solved || help === 'hinted'} value={entry.retry}
            onChange={(event) => setEntry({ ...entry, retry: event.target.value })} />
        </label>
        <button className="primary" type="submit">Save attempt</button>
      </form>
      {note && <p role="status">{note}</p>}
      {data.attempts.length > 0 && (
        <ul className="interview-list" aria-label="Saved attempts">
          {data.attempts.slice().reverse().map((attempt) => (
            <li key={attempt.id}>
              <details>
                <summary>{attempt.title} · {attempt.help === 'hinted' ? 'Hinted' : 'Unaided'} · {attempt.solved ? 'Solved' : 'Unsolved'}
                  <span data-time> · {attempt.minutes} min</span>
                </summary>
                {attempt.bug && <p>First bug: {attempt.bug}</p>}
                {attempt.retry && <p>Next retry: {attempt.retry}</p>}
                <button type="button" onClick={() => void copy(attempt.url)}>Copy LeetCode link</button>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
